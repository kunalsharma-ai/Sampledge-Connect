import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  AVATAR_CODE,
  AvatarSpecSchema,
  CharacterSchema,
  DEFAULT_CHARACTER,
  GALLERY_PAGE,
  GalleryQuerySchema,
  SHOWCASE_MAX,
  SHOWN_AVATARS_MAX,
  ShowAvatarSchema,
  UpdateShownAvatarSchema,
  type AvatarParts,
  type GalleryPage,
  type MyShownAvatar,
  type PublicShownAvatar,
  type ShownAvatar,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { ShownAvatarDoc } from '../database/documents.js';
import { TenantDb, newId, type ScopedDb } from '../database/tenant-db.js';
import { NetworkService } from '../network/network.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { AvatarStudioService } from './avatar-studio.service.js';

const ID = /^[a-f0-9]{24}$/;
const newCode = () => randomBytes(12).toString('base64url');
/** The parts that belong to one kind; a part added later gets its default. */
const partsOf = (d: ShownAvatarDoc): AvatarParts =>
  d.kind === '2d'
    ? { kind: '2d', look: CharacterSchema.parse({ ...DEFAULT_CHARACTER, ...d.look }) }
    : { kind: '3d', spec: AvatarSpecSchema.parse(d.spec) };

/**
 * Avatars people show to others: on their profile, in the community gallery and behind a link
 * (docs/avatar-cover-studio.md → Showing your avatars).
 */
@Injectable()
export class ShownAvatarsService {
  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkService,
    private readonly studio: AvatarStudioService,
    private readonly rateLimit: RateLimitService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  private t(ctx: TenantContext) {
    return this.db.for(ctx.tenantId);
  }

  // ─── yours ──────────────────────────────────────────────────────────────────

  async mine(ctx: TenantContext): Promise<{ items: MyShownAvatar[] }> {
    const rows = await this.t(ctx)
      .shown_avatars.find({ userId: ctx.userId }, { sort: { createdAt: -1 } })
      .limit(SHOWN_AVATARS_MAX)
      .toArray();
    const seen = await this.view(ctx, rows);
    const base = (this.cfg.PUBLIC_WEB_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
    return {
      items: seen.map((v, i) => {
        const d = rows[i]!;
        return {
          ...v,
          showcase: d.showcase,
          gallery: d.gallery,
          credit: d.credit,
          url: d.code ? `${base}/avatar/${d.code}` : null,
          removed: !!d.removedAt,
        };
      }),
    };
  }

  async create(ctx: TenantContext, body: unknown) {
    const { link, ...v } = parse(ShowAvatarSchema, body);
    await this.rateLimit.consume('avatar_show', `${ctx.tenantId}:${ctx.userId}`);
    const col = this.t(ctx).shown_avatars;
    if ((await col.countDocuments({ userId: ctx.userId })) >= SHOWN_AVATARS_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can share up to ${SHOWN_AVATARS_MAX} avatars. Remove one first.`,
      );
    await this.room(ctx, v.showcase);
    if (v.gallery) await this.network.assertNetwork(ctx);
    await col.insertOne({
      _id: newId(),
      userId: ctx.userId,
      ...v,
      code: link ? newCode() : null,
      likes: 0,
      createdAt: new Date(),
    } as never);
    return this.mine(ctx);
  }

  async update(ctx: TenantContext, id: string, body: unknown) {
    const { link, ...set } = parse(UpdateShownAvatarSchema, body);
    const col = this.t(ctx).shown_avatars;
    const d = ID.test(id) ? await col.findOne({ _id: id, userId: ctx.userId }) : null;
    if (!d) throw notFound('Avatar');
    if (set.showcase && !d.showcase) await this.room(ctx, true);
    if (d.removedAt && (set.gallery || set.showcase || link))
      throw new AppError(
        'VALIDATION_FAILED',
        'Our team removed this avatar, so it cannot be shown again.',
      );
    if (set.gallery) await this.network.assertNetwork(ctx);
    // Off and on again is a new address: an old one that got around stays closed.
    const code = link === undefined ? d.code : link ? (d.code ?? newCode()) : null;
    await col.updateOne({ _id: id }, { $set: { ...set, code } });
    return this.mine(ctx);
  }

  async remove(ctx: TenantContext, id: string) {
    const t = this.t(ctx);
    if (
      ID.test(id) &&
      (await t.shown_avatars.deleteMany({ _id: id, userId: ctx.userId })).deletedCount
    )
      // prettier-ignore
      await t.shown_avatar_likes.deleteMany({ avatarId: id });
    else throw notFound('Avatar');
    return this.mine(ctx);
  }

  private async room(ctx: TenantContext, showcase: boolean) {
    if (!showcase) return;
    const n = await this.t(ctx).shown_avatars.countDocuments({ userId: ctx.userId, showcase: true }); // prettier-ignore
    if (n >= SHOWCASE_MAX)
      throw new AppError(
        'VALIDATION_FAILED',
        `Your profile shows up to ${SHOWCASE_MAX} avatars. Take one off first.`,
      );
  }

  // ─── other people's ─────────────────────────────────────────────────────────

  /** What somebody put on their profile, for whoever may see their avatar. */
  async showcase(ctx: TenantContext, userId: string): Promise<{ items: ShownAvatar[] }> {
    if (!(await this.studio.mayShow(ctx, userId))) return { items: [] };
    const rows = await this.t(ctx)
      .shown_avatars.find({ userId, showcase: true }, { sort: { createdAt: -1 } })
      .limit(SHOWCASE_MAX)
      .toArray();
    return { items: await this.view(ctx, rows) };
  }

  async gallery(ctx: TenantContext, query: unknown): Promise<GalleryPage> {
    const q = parse(GalleryQuerySchema, query);
    const net = await this.network.assertNetwork(ctx);
    const hidden = [...(await this.network.hiddenFor(ctx.userId))];
    const liked = q.liked
      ? await net.shown_avatar_likes
          .find({ userId: ctx.userId }, { sort: { createdAt: -1 }, limit: 500 })
          .toArray()
      : null;
    const rows = await net.shown_avatars
      .find(
        {
          gallery: true,
          ...(hidden.length ? { userId: { $nin: hidden } } : null),
          ...(q.kind ? { kind: q.kind } : null),
          ...(liked ? { _id: { $in: liked.map((l) => l.avatarId) } } : null),
        } as never,
        { sort: q.sort === 'liked' ? { likes: -1, createdAt: -1 } : { createdAt: -1 } },
      )
      .skip(q.page * GALLERY_PAGE)
      .limit(GALLERY_PAGE + 1)
      .toArray();
    return {
      items: await this.view(ctx, rows.slice(0, GALLERY_PAGE)),
      more: rows.length > GALLERY_PAGE,
    };
  }

  /** In the gallery and not by somebody hidden from you, or on a profile you may see. */
  private async seen(ctx: TenantContext, id: string): Promise<ShownAvatarDoc> {
    const d = ID.test(id) ? await this.t(ctx).shown_avatars.findOne({ _id: id }) : null;
    const ok =
      d &&
      (d.userId === ctx.userId ||
        (d.gallery && !(await this.network.hiddenFor(ctx.userId)).has(d.userId)) ||
        (d.showcase && (await this.studio.mayShow(ctx, d.userId))));
    if (!ok) throw notFound('Avatar');
    return d;
  }

  async like(ctx: TenantContext, id: string, on: boolean): Promise<{ likes: number }> {
    const d = await this.seen(ctx, id);
    const t = this.t(ctx);
    let step = 0;
    if (on) {
      const r = await t.shown_avatar_likes.updateOne(
        { avatarId: id, userId: ctx.userId },
        { $setOnInsert: { _id: newId(), createdAt: new Date() } } as never,
        { upsert: true },
      );
      step = r.upsertedCount;
    } else step = -(await t.shown_avatar_likes.deleteMany({ avatarId: id, userId: ctx.userId })).deletedCount; // prettier-ignore
    if (step) await t.shown_avatars.updateOne({ _id: id }, { $inc: { likes: step } });
    return { likes: Math.max(0, d.likes + step) };
  }

  private async view(ctx: TenantContext, rows: ShownAvatarDoc[]): Promise<ShownAvatar[]> {
    if (!rows.length) return [];
    const t = this.t(ctx);
    const [people, likes] = await Promise.all([
      this.names(t, rows.filter((r) => r.credit).map((r) => r.userId)), // prettier-ignore
      t.shown_avatar_likes
        .find({ userId: ctx.userId, avatarId: { $in: rows.map((r) => r._id) } })
        .toArray(),
    ]);
    const liked = new Set(likes.map((l) => l.avatarId));
    return rows.map((d) => ({
      id: d._id,
      name: d.name,
      by: d.credit && people.has(d.userId) ? { userId: d.userId, name: people.get(d.userId)! } : null, // prettier-ignore
      sound: d.sound,
      remix: d.remix,
      likes: Math.max(0, d.likes),
      liked: liked.has(d._id),
      mine: d.userId === ctx.userId,
      ...partsOf(d),
    }));
  }
  /** The names people go by where this is seen: in the Network that is their Network name. */
  private async names(t: ScopedDb, ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const [net, users] = await Promise.all([
      t.network_profiles.find({ userId: { $in: ids } }).toArray(),
      t.users.find({ _id: { $in: ids } }, { projection: { displayName: 1 } }).toArray(),
    ]);
    const out = new Map(users.map((u) => [u._id, u.displayName]));
    for (const p of net) out.set(p.userId, p.displayName);
    return out;
  }

  // ─── the public page, reports, and an account that goes ─────────────────────

  async open(code: string): Promise<PublicShownAvatar> {
    const d = AVATAR_CODE.test(code) ? await this.db.shownAvatarByCode(code) : null;
    if (!d) throw notFound('Avatar');
    const by = d.credit
      ? (await this.names(this.db.for(d.tenantId), [d.userId])).get(d.userId)?.split(' ')[0]
      : null;
    return { name: d.name, by: by || null, ...partsOf(d) };
  }
  async reported(ctx: TenantContext, id: string) {
    const d = await this.seen(ctx, id);
    return { subjectUserId: d.userId, snapshot: `[${d.kind.toUpperCase()} avatar] ${d.name}` };
  }
  async alive(net: ScopedDb, ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await net.shown_avatars
      .find({ _id: { $in: ids }, removedAt: null } as never, { projection: { _id: 1 } })
      .toArray();
    return new Set(rows.map((r) => r._id));
  }
  /** Out of the gallery, off the profile, link closed. Its owner keeps it and sees why. */
  async takeDown(net: ScopedDb, id: string) {
    await net.shown_avatars.updateOne(
      { _id: id },
      { $set: { gallery: false, showcase: false, code: null, removedAt: new Date() } },
    );
  }
  async forget(net: ScopedDb, userId: string): Promise<void> {
    const mine = await net.shown_avatars.find({ userId }, { projection: { _id: 1 } }).toArray();
    await net.shown_avatar_likes.deleteMany({ avatarId: { $in: mine.map((m) => m._id) } });
    await net.shown_avatars.deleteMany({ userId });
    for (const l of await net.shown_avatar_likes.find({ userId }).toArray())
      if ((await net.shown_avatar_likes.deleteMany({ _id: l._id })).deletedCount)
        await net.shown_avatars.updateOne({ _id: l.avatarId }, { $inc: { likes: -1 } });
  }
}
