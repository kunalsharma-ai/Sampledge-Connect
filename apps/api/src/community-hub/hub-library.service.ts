import { Injectable } from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  CreateHubLibrarySchema,
  HubLibraryQuerySchema,
  UpdateHubLibrarySchema,
  searchTerms,
  type CreateHubLibraryRequest,
  type HubLibraryItem,
  type HubLibraryKind,
  type HubLibraryPage,
  type HubLibraryRecording,
} from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { CallRecordsService } from '../call-records/call-records.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { CallRecordDoc, HubLibraryDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { allTerms } from '../search/terms.js';
import { HubChannelsService, type Chan } from './hub-channels.service.js';
import { HubGuardService } from './hub-guard.service.js';
import { HubPostsService } from './hub-posts.service.js';

const PAGE = 24;
const PINS_MAX = 12;
const PLAYABLE = ['ready', 'partial'];

/**
 * Each channel's library (docs/community-hub.md → Library): what is worth finding again. It
 * keeps where a thing is, never a copy: files belong to the attachments, recordings to Calls with
 * their own rules about who may open them.
 */
@Injectable()
export class HubLibraryService {
  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly posts: HubPostsService,
    private readonly guard: HubGuardService,
    private readonly attachments: AttachmentsService,
    private readonly recordings: CallRecordsService,
    private readonly safety: SafetyService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  async list(ctx: TenantContext, q: unknown): Promise<HubLibraryPage> {
    const f = parse(HubLibraryQuerySchema, q ?? {});
    const scope = await this.channels.scope(ctx);
    if (f.channelId && !scope.has(f.channelId)) throw notFound('Channel');
    const here = { channelId: { $in: f.channelId ? [f.channelId] : [...scope.keys()] } };
    const t = this.db.for(ctx.tenantId);
    const offset = Number(f.cursor) || 0;
    const [rows, kinds] = await Promise.all([
      t.hub_library
        .find(
          {
            $and: [
              here,
              ...(f.kind ? [{ kind: f.kind }] : []),
              ...(f.tag ? [{ tags: f.tag.replace(/^#/, '').toLowerCase() }] : []),
              ...(f.pinned === 'true' ? [{ pinnedAt: { $ne: null } }] : []),
              ...(f.q ? [this.matching(searchTerms(f.q))] : []),
            ],
          } as Filter<HubLibraryDoc>,
          // Newest pin first; without a pin the newest item. No pin sorts below any date.
          { sort: { pinnedAt: -1, createdAt: -1, _id: -1 }, skip: offset, limit: PAGE + 1 },
        )
        .toArray(),
      t.hub_library
        .aggregate<{ _id: HubLibraryKind; n: number }>([
          { $match: here },
          { $group: { _id: '$kind', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    return {
      items: await this.views(ctx, rows.slice(0, PAGE), scope),
      next: rows.length > PAGE ? String(offset + PAGE) : null,
      kinds: Object.fromEntries(kinds.map((k) => [k._id, k.n])),
    };
  }

  /** The words a search looks at; Teams & Channels search uses the same. */
  matching(terms: string[]): Filter<HubLibraryDoc> {
    return allTerms<HubLibraryDoc>(terms, [
      'title',
      'note',
      'tags',
      'source.fileName',
      'source.url',
    ]);
  }

  /** Calls held in this channel whose recording the caller may open. */
  async recordingsOf(ctx: TenantContext, channelId: unknown): Promise<HubLibraryRecording[]> {
    if (typeof channelId !== 'string') throw new AppError('VALIDATION_FAILED', 'Choose a channel');
    await this.channels.one(ctx, channelId);
    const t = this.db.for(ctx.tenantId);
    const [rows, have] = await Promise.all([
      t.call_records
        .find(
          {
            conversationId: channelId,
            deletedAt: null,
            files: { $elemMatch: { hidden: false, status: { $in: PLAYABLE } } },
          } as Filter<CallRecordDoc>,
          { sort: { callStartedAt: -1 }, limit: 50 },
        )
        .toArray(),
      t.hub_library
        .find({ channelId, 'source.type': 'recording' } as Filter<HubLibraryDoc>)
        .toArray(),
    ]);
    const added = new Set(have.map((h) => h.source.type === 'recording' && h.source.recordId));
    const open = await this.opens(
      ctx,
      rows.filter((r) => !added.has(r._id)).map((r) => r._id),
    );
    return rows
      .filter((r) => open.has(r._id))
      .map((r) => ({ recordId: r._id, title: r.title, at: r.callStartedAt.toISOString() }));
  }

  /** The recordings the caller may open, by the rules of Calls. */
  private async opens(ctx: TenantContext, ids: string[]): Promise<Map<string, CallRecordDoc>> {
    const found = await Promise.all(
      [...new Set(ids)].map((id) => this.recordings.loadRecord(ctx, id).catch(() => null)),
    );
    return new Map(found.flatMap((r) => (r ? [[r._id, r] as const] : [])));
  }

  async create(ctx: TenantContext, body: unknown): Promise<HubLibraryItem> {
    const b = parse(CreateHubLibrarySchema, body);
    const t = this.db.for(ctx.tenantId);
    // Sent twice (an offline retry, a double tap): the first one stands.
    const sent = () => t.hub_library.findOne({ addedBy: ctx.userId, clientId: b.clientId });
    const same = await sent();
    if (same) return this.get(ctx, same._id);
    const x = await this.channels.one(ctx, b.channelId);
    if (!this.channels.can(ctx, x).post) throw forbidden('You can’t add to this library');
    await this.rateLimit.consume('hub_library', `${ctx.tenantId}:${ctx.userId}`);
    const source = await this.sourceOf(ctx, x, b.source);
    const id = newId();
    await this.words(ctx, id, [
      b.title,
      b.note,
      ...b.tags,
      ...(source.type === 'link' ? [source.url] : []),
    ]);
    const now = new Date();
    try {
      await t.hub_library.insertOne({
        _id: id,
        clientId: b.clientId,
        channelId: b.channelId,
        addedBy: ctx.userId,
        kind: b.kind,
        title: b.title,
        note: b.note,
        tags: b.tags,
        source,
        pinnedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      return this.get(ctx, (await sent())!._id);
    }
    this.changed(x);
    return this.get(ctx, id);
  }

  private async sourceOf(
    ctx: TenantContext,
    x: Chan,
    s: CreateHubLibraryRequest['source'],
  ): Promise<HubLibraryDoc['source']> {
    if (s.type === 'link') return { type: 'link', url: s.url };
    if (s.type === 'recording') {
      const r = await this.recordings.loadRecord(ctx, s.recordId);
      if (r.conversationId !== x.c._id)
        throw new AppError('VALIDATION_FAILED', 'This recording is from another chat');
      return { type: 'recording', recordId: r._id };
    }
    if (!s.postId) {
      const [file] = await this.posts.claim(ctx, [{ attachmentId: s.attachmentId, alt: '' }]);
      return { type: 'file', postId: null, ...file! };
    }
    const { post } = await this.posts.live(ctx, s.postId);
    if (post.channelId !== x.c._id || post.target)
      throw new AppError(
        'VALIDATION_FAILED',
        'Only files everyone in this channel can see fit here',
      );
    const file = post.media.find((m) => m.attachmentId === s.attachmentId);
    if (!file) throw notFound('File');
    return { type: 'file', postId: post._id, ...file };
  }

  private async words(ctx: TenantContext, id: string, texts: string[]) {
    await this.safety.check(ctx, { surface: 'post', texts, target: { type: 'submission', id } });
    await this.guard.check(ctx, texts);
  }

  private async one(ctx: TenantContext, id: string) {
    const item = await this.db.for(ctx.tenantId).hub_library.findOne({ _id: id });
    if (!item) throw notFound('Item');
    const x = await this.channels.one(ctx, item.channelId).catch(() => {
      throw notFound('Item');
    });
    return { item, x };
  }

  async get(ctx: TenantContext, id: string): Promise<HubLibraryItem> {
    const { item, x } = await this.one(ctx, id);
    return (await this.views(ctx, [item], new Map([[x.c._id, x]])))[0]!;
  }

  private may(ctx: TenantContext, item: HubLibraryDoc, x: Chan) {
    const live = !x.c.archivedAt;
    return {
      edit: live && (x.admin || (item.addedBy === ctx.userId && !x.limited)),
      pin: live && x.admin,
    };
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<HubLibraryItem> {
    const { pinned, ...b } = parse(UpdateHubLibrarySchema, body);
    const { item, x } = await this.one(ctx, id);
    const can = this.may(ctx, item, x);
    if (pinned !== undefined && !can.pin)
      throw forbidden('Only the people who run this channel can do that');
    if (Object.keys(b).length && !can.edit)
      throw forbidden('Only who added it and the people who run this channel can change it');
    const t = this.db.for(ctx.tenantId);
    if (pinned && !item.pinnedAt) {
      const n = await t.hub_library.countDocuments({
        channelId: item.channelId,
        pinnedAt: { $ne: null },
      });
      if (n >= PINS_MAX)
        throw new AppError(
          'VALIDATION_FAILED',
          `A library can have ${PINS_MAX} pinned items. Unpin one first.`,
        );
    }
    const texts = [b.title, b.note, ...(b.tags ?? [])].flatMap((s) => s || []);
    if (texts.length) await this.words(ctx, id, texts);
    await t.hub_library.updateOne(
      { _id: id },
      {
        $set: {
          ...b,
          ...(pinned === undefined
            ? {}
            : { pinnedAt: pinned ? (item.pinnedAt ?? new Date()) : null }),
          updatedAt: new Date(),
        },
      },
    );
    this.changed(x);
    return this.get(ctx, id);
  }

  async remove(ctx: TenantContext, id: string): Promise<void> {
    const { item, x } = await this.one(ctx, id);
    if (!this.may(ctx, item, x).edit)
      throw forbidden('Only who added it and the people who run this channel can remove it');
    await this.db.for(ctx.tenantId).hub_library.deleteMany({ _id: id });
    // An uploaded file goes with it; one from a post stays with that post.
    if (item.source.type === 'file') await this.posts.dropFile(ctx, item.source.attachmentId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.library_removed',
      target: { type: 'hub_library', id },
      metadata: { channelId: item.channelId, title: item.title },
    });
    this.changed(x);
  }

  private changed(x: Chan) {
    this.channels.changed(x, { area: 'library', channelId: x.c._id, list: true });
  }

  async views(
    ctx: TenantContext,
    rows: HubLibraryDoc[],
    scope: Map<string, Chan>,
  ): Promise<HubLibraryItem[]> {
    const [person, urls, open] = await Promise.all([
      this.channels.people(
        ctx,
        rows.map((r) => r.addedBy),
      ),
      this.attachments.stableSignedUrls(
        ctx.tenantId,
        rows.flatMap((r) => (r.source.type === 'file' ? r.source.attachmentId : [])),
      ),
      this.opens(
        ctx,
        rows.flatMap((r) => (r.source.type === 'recording' ? r.source.recordId : [])),
      ),
    ]);
    return rows.map((r): HubLibraryItem => {
      const x = scope.get(r.channelId)!;
      const s = r.source;
      let source: HubLibraryItem['source'];
      if (s.type === 'link') source = s;
      else if (s.type === 'recording') {
        const rec = open.get(s.recordId);
        source = {
          type: 'recording',
          recordId: s.recordId,
          at: rec?.callStartedAt.toISOString() ?? null,
          open: !!rec,
        };
      } else {
        const { type: _, postId, ...file } = s;
        source = {
          type: 'file',
          postId,
          file: { ...file, url: urls.get(s.attachmentId)?.url ?? null },
        };
      }
      return {
        itemId: r._id,
        channel: this.channels.brief(x),
        kind: r.kind,
        title: r.title,
        note: r.note,
        tags: r.tags,
        pinned: !!r.pinnedAt,
        source,
        addedBy: person(r.addedBy),
        at: r.createdAt.toISOString(),
        can: this.may(ctx, r, x),
      };
    });
  }
}
