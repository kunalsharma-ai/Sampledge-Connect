import { MessagesService } from '../messages/messages.service.js';
import { LegalHoldsService } from '../compliance/holds.service.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { Injectable } from '@nestjs/common';
import {
  AvatarSpecSchema,
  DEFAULT_AVATAR_PRIVACY,
  MAX_AVATAR_LOOKS,
  MAX_AVATAR_VERSIONS,
  SaveAvatarLookSchema,
  SaveAvatarSchema,
  UpdateAvatarLookSchema,
  UpdateAvatarPrivacySchema,
  expressionForMood,
  SetAvatarStatusSchema,
  type AvatarStatusChoice,
  sameAvatar,
  type AvatarAudience,
  type AvatarPrivacy,
  type AvatarSpec,
  type AvatarStudioState,
  type PublicAvatar,
  AvatarLookupSchema,
  AVATAR_TRENDING_DEFAULT,
  avatarSticker,
} from '@sampledge/contracts';

const AVATAR_TRENDING_MAX = 18;
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { AvatarStudioDoc } from '../database/documents.js';
import { TenantDb, newId } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const ID = /^[a-f0-9]{24}$/;

/**
 * App versions from before 3D avatars send a recipe without `body3d`. Leaving it out keeps the
 * 3D person that is already there; taking it off is an explicit null.
 */
function keep3d(body: unknown, stored: AvatarSpec | null | undefined) {
  const spec = (body as { spec?: unknown } | null)?.spec;
  if (!stored?.body3d || !spec || typeof spec !== 'object' || 'body3d' in spec) return body;
  return { ...(body as object), spec: { ...spec, body3d: stored.body3d } };
}

/**
 * Avatar Studio (docs/avatar-studio.md). The avatar is a recipe drawn on the device, so the
 * server only keeps small JSON: one document per person with the avatar, up to 20 saved looks
 * and the last 30 versions. Works in work and personal accounts alike. Changes reach every
 * device of the person through `avatar:changed`.
 */
@Injectable()
export class AvatarStudioService {
  constructor(
    private readonly db: TenantDb,
    private readonly networkTenant: NetworkTenant,
    private readonly realtime: RealtimePublisher,
    private readonly entitlements: EntitlementsService,
    private readonly messages: MessagesService,
    private readonly holds: LegalHoldsService,
  ) {}

  /**
   * Making or changing an avatar follows the workspace's Avatar Studio rule. Reading, privacy,
   * export, reset and delete always work, so people can still take their data out or remove it.
   */
  private allowEdit(ctx: TenantContext) {
    return this.entitlements.check(ctx, 'avatar.studio');
  }

  private col(ctx: { tenantId: string }) {
    return this.db.for(ctx.tenantId).avatar_studios;
  }

  private async load(ctx: TenantContext): Promise<AvatarStudioDoc | null> {
    return this.col(ctx).findOne({ userId: ctx.userId });
  }

  private changed(ctx: TenantContext) {
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'avatar:changed', { scope: 'me' });
  }

  private view(doc: AvatarStudioDoc | null): AvatarStudioState {
    // Stored recipes are re-read through the schema so older documents gain new defaults.
    const spec = (s: AvatarSpec) => AvatarSpecSchema.parse(s);
    return {
      avatar: doc?.avatar ? spec(doc.avatar) : null,
      usedAsPhoto: !!doc?.usedAsPhoto,
      looks: (doc?.looks ?? []).map((l) => ({
        id: l.id,
        name: l.name,
        spec: spec(l.spec),
        createdAt: l.createdAt.toISOString(),
        updatedAt: l.updatedAt.toISOString(),
      })),
      versions: (doc?.versions ?? []).map((v) => ({
        id: v.id,
        spec: spec(v.spec),
        note: v.note,
        createdAt: v.createdAt.toISOString(),
      })),
      privacy: { ...DEFAULT_AVATAR_PRIVACY, ...(doc?.privacy ?? {}) },
      status: activeStatus(doc),
      updatedAt: doc?.updatedAt.toISOString() ?? null,
    };
  }

  private async ensure(ctx: TenantContext): Promise<AvatarStudioDoc> {
    const now = new Date();
    await this.col(ctx).updateOne(
      { userId: ctx.userId },
      {
        $setOnInsert: {
          _id: newId(),
          userId: ctx.userId,
          avatar: null,
          usedAsPhoto: false,
          looks: [],
          versions: [],
          privacy: {},
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    return (await this.load(ctx))!;
  }

  async me(ctx: TenantContext) {
    return this.view(await this.load(ctx));
  }

  /** Saves the avatar and adds a version (skipped when nothing changed since the last one). */
  async save(ctx: TenantContext, body: unknown) {
    await this.allowEdit(ctx);
    const doc = await this.ensure(ctx);
    const req = parse(SaveAvatarSchema, keep3d(body, doc.avatar));
    const now = new Date();
    const latest = doc.versions[0];
    const versions = sameAvatar(latest?.spec, req.spec)
      ? doc.versions
      : [
          { id: newId(), spec: req.spec, note: req.note ?? null, createdAt: now },
          ...doc.versions,
        ].slice(0, MAX_AVATAR_VERSIONS);
    await this.col(ctx).updateOne(
      { _id: doc._id },
      {
        $set: {
          avatar: req.spec,
          versions,
          updatedAt: now,
          ...(req.usedAsPhoto !== undefined ? { usedAsPhoto: req.usedAsPhoto } : {}),
        },
      },
    );
    this.changed(ctx);
    return this.me(ctx);
  }

  /** Marks whether the profile picture currently comes from the avatar. */
  async setUsedAsPhoto(ctx: TenantContext, used: boolean) {
    if (used) await this.allowEdit(ctx);
    await this.col(ctx).updateOne({ userId: ctx.userId }, { $set: { usedAsPhoto: used } });
    this.changed(ctx);
    return this.me(ctx);
  }

  /**
   * Reset: removes the avatar, looks and history. Privacy choices stay. With `removeSent`, your
   * avatar also leaves the stickers you sent in chats, post comments and status replies: each
   * becomes its plain caption. Chats under a legal hold keep theirs (`stickersKept`).
   */
  async reset(ctx: TenantContext, opts: { removeSent?: boolean } = {}) {
    let stickers: { removed: number; kept: number } | null = null;
    if (opts.removeSent) {
      const held = new Set<string>();
      const convs = await this.db.for(ctx.tenantId).messages.distinct('conversationId', {
        senderId: ctx.userId,
        'metadata.avatarSticker': { $exists: true },
        deletedAt: null,
      });
      for (const id of convs) if (await this.holds.isHeld(ctx.tenantId, id)) held.add(id);
      stickers = await this.messages.forgetAvatarStickers(ctx, held);
      // Comments live in the SampConnect Network, under your network profile.
      const net = await this.networkTenant.scoped();
      const { tenantId } = await this.networkTenant.get();
      const profile =
        ctx.tenantId === tenantId
          ? await net.network_profiles.findOne({ userId: ctx.userId })
          : await net.network_profiles.findOne({
              homeTenantId: ctx.tenantId,
              homeUserId: ctx.userId,
            });
      if (profile) {
        const q = { authorId: profile.userId, avatarSticker: { $ne: null } };
        const [a, b] = await Promise.all([
          net.post_comments.updateMany(q, { $set: { avatarSticker: null } }),
          net.network_status_comments.updateMany(q, { $set: { avatarSticker: null } }),
        ]);
        stickers.removed += a.modifiedCount + b.modifiedCount;
      }
    }
    await this.col(ctx).updateOne(
      { userId: ctx.userId },
      {
        $set: {
          avatar: null,
          looks: [],
          versions: [],
          usedAsPhoto: false,
          status: null,
          updatedAt: new Date(),
        },
      },
    );
    this.changed(ctx);
    const state = await this.me(ctx);
    return stickers
      ? { ...state, stickersRemoved: stickers.removed, stickersKept: stickers.kept }
      : state;
  }

  async addLook(ctx: TenantContext, body: unknown) {
    await this.allowEdit(ctx);
    const req = parse(SaveAvatarLookSchema, body);
    const doc = await this.ensure(ctx);
    if (doc.looks.length >= MAX_AVATAR_LOOKS)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can keep up to ${MAX_AVATAR_LOOKS} looks. Delete one first.`,
      );
    const now = new Date();
    const look = { id: newId(), name: req.name, spec: req.spec, createdAt: now, updatedAt: now };
    // Guarded on the count so two devices saving at once can't pass the limit.
    const r = await this.col(ctx).updateOne(
      { _id: doc._id, [`looks.${MAX_AVATAR_LOOKS - 1}`]: { $exists: false } } as never,
      { $push: { looks: look }, $set: { updatedAt: now } } as never,
    );
    if (r.modifiedCount === 0)
      throw new AppError(
        'VALIDATION_FAILED',
        `You can keep up to ${MAX_AVATAR_LOOKS} looks. Delete one first.`,
      );
    this.changed(ctx);
    return this.me(ctx);
  }

  async updateLook(ctx: TenantContext, id: string, body: unknown) {
    await this.allowEdit(ctx);
    if (!ID.test(id)) throw notFound('Look');
    const old = (await this.load(ctx))?.looks.find((l) => l.id === id);
    const req = parse(UpdateAvatarLookSchema, keep3d(body, old?.spec));
    const set: Record<string, unknown> = { 'looks.$.updatedAt': new Date(), updatedAt: new Date() };
    if (req.name !== undefined) set['looks.$.name'] = req.name;
    if (req.spec !== undefined) set['looks.$.spec'] = req.spec;
    const r = await this.col(ctx).updateOne(
      { userId: ctx.userId, 'looks.id': id } as never,
      { $set: set } as never,
    );
    if (r.matchedCount === 0) throw notFound('Look');
    this.changed(ctx);
    return this.me(ctx);
  }

  async deleteLook(ctx: TenantContext, id: string) {
    await this.col(ctx).updateOne({ userId: ctx.userId }, {
      $pull: { looks: { id } },
      $set: { updatedAt: new Date() },
    } as never);
    this.changed(ctx);
    return this.me(ctx);
  }

  /** Wear a saved look: it becomes the avatar (and a new version). */
  async wearLook(ctx: TenantContext, id: string) {
    await this.allowEdit(ctx);
    const doc = await this.load(ctx);
    const look = doc?.looks.find((l) => l.id === id);
    if (!look) throw notFound('Look');
    return this.save(ctx, { spec: look.spec, note: `Wore “${look.name}”` });
  }

  async restoreVersion(ctx: TenantContext, id: string) {
    await this.allowEdit(ctx);
    const doc = await this.load(ctx);
    const v = doc?.versions.find((x) => x.id === id);
    if (!v) throw notFound('Version');
    return this.save(ctx, { spec: v.spec, note: 'Restored an earlier version' });
  }

  async deleteVersion(ctx: TenantContext, id: string) {
    await this.col(ctx).updateOne({ userId: ctx.userId }, { $pull: { versions: { id } } } as never);
    this.changed(ctx);
    return this.me(ctx);
  }

  async clearVersions(ctx: TenantContext) {
    await this.col(ctx).updateOne({ userId: ctx.userId }, { $set: { versions: [] } });
    this.changed(ctx);
    return this.me(ctx);
  }

  async setPrivacy(ctx: TenantContext, body: unknown) {
    const patch = parse(UpdateAvatarPrivacySchema, body);
    const doc = await this.ensure(ctx);
    const privacy: AvatarPrivacy = { ...DEFAULT_AVATAR_PRIVACY, ...doc.privacy, ...patch };
    await this.col(ctx).updateOne({ _id: doc._id }, { $set: { privacy, updatedAt: new Date() } });
    this.changed(ctx);
    return this.me(ctx);
  }

  /** Picks (or clears) your status avatar. It shows only to the audience in your privacy. */
  async setStatus(ctx: TenantContext, body: unknown) {
    const req = parse(SetAvatarStatusSchema, body);
    if (req.status) await this.allowEdit(ctx);
    const until = req.status && req.until ? new Date(req.until) : null;
    if (until && (until.getTime() <= Date.now() || until.getTime() > Date.now() + 31 * 86_400_000))
      throw new AppError('VALIDATION_FAILED', 'Pick a time within the next month.');
    const doc = await this.ensure(ctx);
    await this.col(ctx).updateOne(
      { _id: doc._id },
      {
        $set: {
          status: req.status ? { id: req.status, until } : null,
          updatedAt: new Date(),
        },
      },
    );
    this.changed(ctx);
    return this.me(ctx);
  }

  /** Everything we keep about your avatar, as JSON (Privacy → Export). */
  async export(ctx: TenantContext) {
    const s = await this.me(ctx);
    return { exportedAt: new Date().toISOString(), format: 'sampconnect-avatar/1', ...s };
  }

  /**
   * Viewer → owners: connection in the Network, full member in a workspace; blocks either way.
   * One query per kind however many people are asked about.
   */
  private async relations(ctx: TenantContext, ownerIds: string[]) {
    const t = this.db.for(ctx.tenantId);
    const out = new Map<string, { connection: boolean; blocked: boolean }>();
    if (await this.networkTenant.isNetwork(ctx.tenantId)) {
      const [conns, blocks] = await Promise.all([
        t.network_connections
          .find(
            { userId: { $in: ownerIds }, otherUserId: ctx.userId },
            { projection: { userId: 1 } },
          )
          .toArray(),
        t.network_blocks
          .find(
            {
              $or: [
                { userId: { $in: ownerIds }, blockedUserId: ctx.userId },
                { userId: ctx.userId, blockedUserId: { $in: ownerIds } },
              ],
            },
            { projection: { userId: 1, blockedUserId: 1 } },
          )
          .toArray(),
      ]);
      const connected = new Set(conns.map((c) => c.userId));
      const blocked = new Set(blocks.flatMap((b) => [b.userId, b.blockedUserId]));
      for (const id of ownerIds)
        out.set(id, { connection: connected.has(id), blocked: blocked.has(id) });
      return out;
    }
    const m = await t.memberships.findOne({ userId: ctx.userId }, { projection: { role: 1 } });
    for (const id of ownerIds)
      out.set(id, { connection: !!m && m.role !== 'guest', blocked: false });
    return out;
  }

  private publicView(
    ctx: TenantContext,
    userId: string,
    doc: AvatarStudioDoc | null,
    mood: { emoji: string; text: string | null } | null,
    rel: { connection: boolean; blocked: boolean },
  ): PublicAvatar {
    const empty: PublicAvatar = {
      userId,
      avatar: null,
      moodExpression: null,
      status: null,
      statusFromPresence: false,
      inLists: false,
    };
    if (!doc?.avatar) return empty;
    const privacy = { ...DEFAULT_AVATAR_PRIVACY, ...doc.privacy };
    const self = userId === ctx.userId;
    const allows = (a: AvatarAudience) =>
      self || (!rel.blocked && (a === 'everyone' || (a === 'connections' && rel.connection)));
    if (!allows(privacy.visibility)) return empty;
    const moodExpression =
      privacy.moodAvatar && allows(privacy.moodAudience) ? expressionForMood(mood) : null;
    const statusOk = allows(privacy.statusAudience);
    return {
      userId,
      avatar: AvatarSpecSchema.parse(doc.avatar),
      moodExpression,
      status: statusOk ? (activeStatus(doc)?.id ?? null) : null,
      statusFromPresence: statusOk && privacy.statusFromPresence,
      inLists: privacy.showInLists,
    };
  }

  /** Whether this person's avatars may be seen by the viewer (Privacy → who sees my avatar). */
  async mayShow(ctx: TenantContext, userId: string): Promise<boolean> {
    if (userId === ctx.userId) return true;
    if (!ID.test(userId)) return false;
    const [doc, rels] = await Promise.all([
      this.col(ctx).findOne({ userId }, { projection: { privacy: 1 } }),
      this.relations(ctx, [userId]),
    ]);
    const rel = rels.get(userId)!;
    const who = { ...DEFAULT_AVATAR_PRIVACY, ...doc?.privacy }.visibility;
    return !rel.blocked && (who === 'everyone' || (who === 'connections' && rel.connection));
  }

  /** Someone's avatar card, with their privacy applied. */
  async forUser(ctx: TenantContext, userId: string): Promise<PublicAvatar> {
    if (!ID.test(userId)) throw notFound('Person');
    const t = this.db.for(ctx.tenantId);
    const [doc, user] = await Promise.all([
      this.col(ctx).findOne({ userId }),
      t.users.findOne({ _id: userId }, { projection: { mood: 1 } }),
    ]);
    if (!user) throw notFound('Person');
    const self = userId === ctx.userId;
    const rel = self
      ? { connection: true, blocked: false }
      : (await this.relations(ctx, [userId])).get(userId)!;
    return this.publicView(ctx, userId, doc, user.mood ?? null, rel);
  }

  /** Several people's avatars at once (leaderboards, lists); unknown ids are left out. */
  /**
   * Trending avatar reactions in this workspace over the last 7 days, topped up with a
   * built-in list so the tab is never empty. Ids only: everyone sees them on their own avatar.
   */
  async trending(ctx: TenantContext): Promise<{ stickers: string[] }> {
    const since = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
    const rows = await this.db
      .for(ctx.tenantId)
      .avatar_sticker_stats.aggregate<{ _id: string; n: number }>([
        { $match: { day: { $gte: since } } },
        { $group: { _id: '$sticker', n: { $sum: '$n' } } },
        { $sort: { n: -1, _id: 1 } },
        { $limit: AVATAR_TRENDING_MAX },
      ])
      .toArray();
    const ids = rows.map((r) => r._id).filter((id) => avatarSticker(id));
    for (const id of AVATAR_TRENDING_DEFAULT)
      if (ids.length < AVATAR_TRENDING_MAX && !ids.includes(id)) ids.push(id);
    return { stickers: ids };
  }

  async lookup(ctx: TenantContext, body: unknown): Promise<PublicAvatar[]> {
    const ids = [...new Set(parse(AvatarLookupSchema, body).userIds.filter((id) => ID.test(id)))];
    if (!ids.length) return [];
    const t = this.db.for(ctx.tenantId);
    const [docs, users, rels] = await Promise.all([
      this.col(ctx)
        .find({ userId: { $in: ids }, avatar: { $ne: null } })
        .toArray(),
      t.users.find({ _id: { $in: ids } }, { projection: { mood: 1 } }).toArray(),
      this.relations(ctx, ids),
    ]);
    const byUser = new Map(docs.map((d) => [d.userId, d]));
    return users.map((u) =>
      this.publicView(
        ctx,
        u._id,
        byUser.get(u._id) ?? null,
        u.mood ?? null,
        u._id === ctx.userId ? { connection: true, blocked: false } : rels.get(u._id)!,
      ),
    );
  }
}

/** The picked status, unless it has run out. */
function activeStatus(doc: AvatarStudioDoc | null): AvatarStatusChoice | null {
  const st = doc?.status;
  if (!st) return null;
  if (st.until && st.until.getTime() <= Date.now()) return null;
  return { id: st.id, until: st.until?.toISOString() ?? null };
}
