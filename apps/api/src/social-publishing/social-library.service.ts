import { Injectable } from '@nestjs/common';
import { MongoServerError } from 'mongodb';
import {
  CreateSocialLibrarySchema,
  SOCIAL_LIBRARY_KINDS,
  SOCIAL_LIBRARY_MAX,
  UpdateSocialLibrarySchema,
  type SocialLibrary,
  type SocialLibraryItem,
  type SocialReviewer,
} from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { SocialLibraryDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { SocialPublishingService, type SocialSpace } from './social-publishing.service.js';

type Space = SocialSpace | null;

/**
 * Files, captions and hashtags kept for later posts (docs/social-publishing.md → Library): a
 * person's own, or the company's, which everyone who publishes for it shares.
 */
@Injectable()
export class SocialLibraryService {
  constructor(
    private readonly db: TenantDb,
    private readonly social: SocialPublishingService,
    private readonly attachments: AttachmentsService,
  ) {}

  async list(
    ctx: TenantContext,
    q: Record<string, string | undefined>,
    sp: Space = null,
  ): Promise<SocialLibrary> {
    const kind = SOCIAL_LIBRARY_KINDS.find((k) => k === q.kind);
    const rows = await this.db
      .for(ctx.tenantId)
      .social_library.find(
        { ...this.social.of(ctx, sp), ...(kind ? { kind } : {}) },
        { sort: { updatedAt: -1 }, limit: SOCIAL_LIBRARY_MAX },
      )
      .toArray();
    return { items: await this.views(ctx, rows, sp) };
  }

  async create(ctx: TenantContext, body: unknown, sp: Space = null): Promise<SocialLibraryItem> {
    const b = parse(CreateSocialLibrarySchema, body);
    const t = this.db.for(ctx.tenantId);
    const sent = () => t.social_library.findOne({ userId: ctx.userId, clientId: b.clientId });
    const same = await sent();
    if (same) return this.view(ctx, same, sp);
    if ((await t.social_library.countDocuments(this.social.of(ctx, sp))) >= SOCIAL_LIBRARY_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        `The library holds up to ${SOCIAL_LIBRARY_MAX} things. Remove some first.`,
      );
    if (b.media) {
      const a = await t.attachments.findOne({ _id: b.media.attachmentId });
      if (
        a?.status !== 'ready' ||
        a.deletedAt ||
        a.uploaderId !== ctx.userId ||
        a.conversationId !== `social:${ctx.userId}`
      )
        throw new AppError('VALIDATION_FAILED', 'That file isn’t uploaded yet (or isn’t yours)');
    }
    const now = new Date();
    try {
      const d = await t.social_library.insertOne({
        userId: ctx.userId,
        ...(sp ? { company: true } : {}),
        clientId: b.clientId,
        kind: b.kind,
        name: b.name,
        text: b.kind === 'caption' ? b.text : '',
        hashtags: b.kind === 'media' ? [] : b.hashtags,
        media: b.kind === 'media' ? b.media : null,
        category: b.category || null,
        uses: 0,
        createdAt: now,
        updatedAt: now,
      });
      this.changed(d);
      return this.view(ctx, d, sp);
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      return this.view(ctx, (await sent())!, sp);
    }
  }

  async update(ctx: TenantContext, id: string, body: unknown, sp: Space = null) {
    const { used, ...set } = parse(UpdateSocialLibrarySchema, body);
    const d = await this.one(ctx, id, sp);
    const changes = Object.keys(set).length > 0;
    if (changes && !this.mine(ctx, d, sp)) throw forbidden('Only who added it can change it');
    if (
      (d.kind === 'caption' && set.text === '') ||
      (d.kind === 'hashtags' && !(set.hashtags ?? d.hashtags).length)
    )
      throw new AppError('VALIDATION_FAILED', 'It can’t be empty');
    await this.db.for(ctx.tenantId).social_library.updateOne(
      { _id: id },
      {
        $set: { ...set, updatedAt: new Date() },
        ...(used ? { $inc: { uses: 1 } } : {}),
      },
    );
    this.changed(d);
    return this.view(ctx, await this.one(ctx, id, sp), sp);
  }

  async remove(ctx: TenantContext, id: string, sp: Space = null) {
    const d = await this.one(ctx, id, sp);
    if (!this.mine(ctx, d, sp)) throw forbidden('Only who added it can remove it');
    const t = this.db.for(ctx.tenantId);
    await t.social_library.deleteMany({ _id: id });
    if (d.media) await this.dropFile(ctx, d.media.attachmentId);
    this.changed(d);
    return { ok: true as const };
  }

  /** People who can be asked to look at a post first, by name. */
  async reviewers(ctx: TenantContext, q: string): Promise<{ items: SocialReviewer[] }> {
    const ids = await this.social.reviewerIdsOf(ctx);
    const words = q.trim().slice(0, 80);
    const rows = await this.db
      .for(ctx.tenantId)
      .users.find(
        {
          _id: { $in: ids },
          ...(words
            ? {
                displayName: {
                  $regex: words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
                  $options: 'i',
                },
              }
            : {}),
        },
        { sort: { displayName: 1 }, limit: 20 },
      )
      .toArray();
    return {
      items: rows.map((u) => ({
        userId: u._id,
        name: u.displayName,
        avatarUrl: u.avatarKey
          ? `/v1/avatars/${u.tenantId}/${u.avatarKey}`
          : (u.linkedAvatarUrl ?? null),
      })),
    };
  }

  /** Gone for good, unless a post still shows it. */
  private async dropFile(ctx: TenantContext, attachmentId: string) {
    const t = this.db.for(ctx.tenantId);
    const [a, inPost, kept, inHub] = await Promise.all([
      t.attachments.findOne({ _id: attachmentId }),
      t.social_posts.countDocuments({
        $or: [
          { 'media.attachmentId': attachmentId },
          { 'targets.variant.media.attachmentId': attachmentId },
          { thumbnailId: attachmentId },
          { 'targets.variant.thumbnailId': attachmentId },
        ],
      } as never),
      t.social_library.countDocuments({ 'media.attachmentId': attachmentId } as never),
      t.hub_posts.countDocuments({ 'media.attachmentId': attachmentId } as never),
    ]);
    if (a && !a.deletedAt && !inPost && !kept && !inHub)
      await this.attachments.erase(ctx.tenantId, a, ctx.userId);
  }

  private async one(ctx: TenantContext, id: string, sp: Space): Promise<SocialLibraryDoc> {
    const d = await this.db
      .for(ctx.tenantId)
      .social_library.findOne({ _id: id, ...this.social.of(ctx, sp) });
    if (!d) throw notFound('Library item');
    return d;
  }

  private mine(ctx: TenantContext, d: SocialLibraryDoc, sp: Space) {
    return d.userId === ctx.userId || !!sp?.manager;
  }

  private changed(d: SocialLibraryDoc) {
    this.social.tell(d, { scope: 'library' });
  }

  private async view(ctx: TenantContext, d: SocialLibraryDoc, sp: Space) {
    return (await this.views(ctx, [d], sp))[0]!;
  }

  private async views(ctx: TenantContext, rows: SocialLibraryDoc[], sp: Space) {
    const [urls, person] = await Promise.all([
      this.attachments.stableSignedUrls(
        ctx.tenantId,
        rows.flatMap((d) => d.media?.attachmentId ?? []),
      ),
      sp && rows.length
        ? this.social.hooks?.people(
            ctx.tenantId,
            rows.map((d) => d.userId),
          )
        : null,
    ]);
    return rows.map((d): SocialLibraryItem => ({
      id: d._id,
      kind: d.kind,
      name: d.name,
      text: d.text,
      hashtags: d.hashtags,
      media: d.media && { ...d.media, url: urls.get(d.media.attachmentId)?.url ?? null },
      category: d.category,
      uses: d.uses,
      byName: person?.(d.userId).name ?? null,
      createdAt: d.createdAt.toISOString(),
      can: { edit: this.mine(ctx, d, sp) },
    }));
  }
}
