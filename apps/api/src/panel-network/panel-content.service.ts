import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ObjectId, type Collection, type Db, type Filter } from 'mongodb';
import {
  ConnectCommunitySchema,
  ConnectPostQuerySchema,
  ConnectPostSchema,
  ConnectReactionSchema,
  ConnectVoteSchema,
  PANEL_MAX_FILE_BYTES,
  SetVibeSchema,
  UpdateConnectPostSchema,
  connectPostProblem,
  type AdminConnectCommunity,
  type AdminConnectPost,
  type ConnectCommunity,
  type ConnectPlace,
  type ConnectPost,
  type ConnectPostPage,
  type ConnectReaction,
  type ConnectSection,
  type ConnectVibe,
  type VibeMoodId,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { AuditService } from '../audit/audit.service.js';
import { MONGO_DB } from '../database/database.module.js';
import { sniffImage } from '../directory/rich-profile.controller.js';
import { toPerson } from '../network/network.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RateLimitService } from '../redis/redis.module.js';
import { PanelAccess, sectionsFor, type PanelMember } from './panel-access.js';

interface PostDoc {
  _id: string;
  place: ConnectPlace;
  communityId: string | null;
  title: string;
  body: string;
  mediaIds: string[];
  options: string[];
  audience: { adults: boolean; teens: boolean; groups: string[] };
  status: 'draft' | 'published' | 'removed';
  /** From when it shows. In the future: scheduled. */
  liveAt: Date | null;
  pinned: boolean;
  reactions: Partial<Record<ConnectReaction, number>>;
  votes: number[];
  saves: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  editedAt: Date | null;
}
/** What one person did with one post. The id is `<post>:<user>`. */
interface MarkDoc {
  _id: string;
  postId: string;
  userId: string;
  reaction: ConnectReaction | null;
  vote: number | null;
  saved: boolean;
  savedAt: Date | null;
  reactedAt?: Date | null;
}
interface MediaDoc {
  _id: string;
  key: string;
  mimeType: string;
  bytes: Buffer;
  createdBy: string;
  createdAt: Date;
}
interface CommunityDoc {
  _id: string;
  name: string;
  description: string;
  emoji: string;
  groups: string[];
  open: boolean;
  members: number;
  createdAt: Date;
}
interface MoodDoc {
  _id: string;
  userId: string;
  day: string;
  mood: VibeMoodId;
  seenBy: 'connections' | 'me';
  cheers: Record<string, ConnectReaction>;
  at: Date;
}

const PLACE_SECTION: Record<ConnectPlace, ConnectSection> = {
  publish: 'publish',
  vibe: 'vibe',
  community: 'communities',
};
const newId = () => new ObjectId().toHexString();
const today = (now = new Date()) => now.toISOString().slice(0, 10);
/** An MP4 or MOV file names its kind right after the first length. */
const isMp4 = (b: Buffer) => b.length > 12 && b.subarray(4, 8).toString('latin1') === 'ftyp';

/**
 * Official posts, communities and Vibe (docs/panel-network.md → Official content). Only MADP
 * writes; a member's actions are choices from fixed lists, so nothing they do can become a public
 * message.
 */
@Injectable()
export class PanelContentService {
  private readonly posts: Collection<PostDoc>;
  private readonly marks: Collection<MarkDoc>;
  private readonly media: Collection<MediaDoc>;
  private readonly communities: Collection<CommunityDoc>;
  private readonly members: Collection<{ _id: string; communityId: string; userId: string }>;
  private readonly moods: Collection<MoodDoc>;

  constructor(
    @Inject(MONGO_DB) db: Db,
    private readonly access: PanelAccess,
    private readonly network: NetworkTenant,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
  ) {
    this.posts = db.collection('connect_posts');
    this.marks = db.collection('connect_post_marks');
    this.media = db.collection('connect_media');
    this.communities = db.collection('connect_communities');
    this.members = db.collection('connect_community_members');
    this.moods = db.collection('connect_moods');
  }

  private async record(by: string, action: string, type: string, id: string, metadata = {}) {
    await this.audit.record({
      tenantId: await this.network.id(),
      actorId: null,
      action: `panel_network.${action}`,
      target: { type, id },
      metadata: { ...metadata, by },
    });
  }

  // ─── MADP writes ────────────────────────────────────────────────────────────

  /** A picture (PNG, JPEG, WEBP) or a short MP4, 1 MB at most, already through the security check. */
  async addMedia(bytes: Buffer, by: string): Promise<{ mediaId: string; url: string }> {
    if (!bytes.length || bytes.length > PANEL_MAX_FILE_BYTES)
      throw new AppError('VALIDATION_FAILED', 'Files can be up to 1 MB');
    // What the bytes are, not what the sender says they are.
    const mimeType = sniffImage(bytes) ?? (isMp4(bytes) ? 'video/mp4' : null);
    if (!mimeType)
      throw new AppError('VALIDATION_FAILED', 'Use a PNG, JPEG or WEBP picture, or an MP4 video');
    const doc: MediaDoc = {
      _id: newId(),
      key: randomBytes(24).toString('base64url'),
      mimeType,
      bytes,
      createdBy: by,
      createdAt: new Date(),
    };
    await this.media.insertOne(doc);
    return { mediaId: doc._id, url: `/v1/connect/media/${doc.key}` };
  }

  async openMedia(key: string): Promise<{ mimeType: string; bytes: Buffer }> {
    const m = this.access.on ? await this.media.findOne({ key }) : null;
    if (!m) throw notFound('File');
    const bytes = m.bytes as Buffer | { buffer: Uint8Array };
    return {
      mimeType: m.mimeType,
      bytes: Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes.buffer),
    };
  }

  private async assertMedia(ids: string[]) {
    if (
      ids.length &&
      (await this.media.countDocuments({ _id: { $in: ids } })) !== new Set(ids).size
    )
      throw new AppError('VALIDATION_FAILED', 'One of the files is not there any more');
  }

  async createPost(body: unknown, by: string): Promise<AdminConnectPost> {
    const p = parse(ConnectPostSchema, body);
    const problem = connectPostProblem(p);
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
    if (p.communityId && !(await this.communities.findOne({ _id: p.communityId })))
      throw notFound('Community');
    await this.assertMedia(p.mediaIds);
    const now = new Date();
    const doc: PostDoc = {
      _id: newId(),
      place: p.place,
      communityId: p.communityId,
      title: p.title,
      body: p.body,
      mediaIds: p.mediaIds,
      options: p.options,
      audience: p.audience,
      status: p.status,
      liveAt: p.publishAt ? new Date(p.publishAt) : p.status === 'published' ? now : null,
      pinned: p.pinned,
      reactions: {},
      votes: p.options.map(() => 0),
      saves: 0,
      createdBy: by,
      createdAt: now,
      updatedAt: now,
      editedAt: null,
    };
    await this.posts.insertOne(doc);
    await this.record(by, 'post_created', 'post', doc._id, { status: doc.status });
    return (await this.adminDtos([doc]))[0]!;
  }

  async updatePost(id: string, body: unknown, by: string): Promise<AdminConnectPost> {
    const patch = parse(UpdateConnectPostSchema, body);
    const post = await this.posts.findOne({ _id: id });
    if (!post) throw notFound('Post');
    const { publishAt, status, ...rest } = patch;
    const next = { ...post, ...rest };
    const problem = connectPostProblem({ ...next, status: 'draft', publishAt: null });
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
    if (patch.mediaIds) await this.assertMedia(patch.mediaIds);
    const newOptions = patch.options && patch.options.join('\n') !== post.options.join('\n');
    if (newOptions && post.votes.some((v) => v > 0))
      throw new AppError('CONFLICT', 'People already voted, so the answers can’t change any more');
    const now = new Date();
    const state = status ?? post.status;
    const liveAt =
      publishAt !== undefined
        ? publishAt
          ? new Date(publishAt)
          : state === 'published'
            ? now
            : null
        : state === 'published'
          ? (post.liveAt ?? now)
          : post.liveAt;
    const wasLive = post.status === 'published' && !!post.liveAt && post.liveAt <= now;
    const words = ['title', 'body', 'mediaIds', 'options'].some((k) => k in patch);
    const doc = (await this.posts.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          ...rest,
          status: state,
          liveAt,
          updatedAt: now,
          ...(newOptions ? { votes: patch.options!.map(() => 0) } : {}),
          ...(wasLive && words ? { editedAt: now } : {}),
        },
      },
      { returnDocument: 'after' },
    ))!;
    await this.record(by, state === 'removed' ? 'post_removed' : 'post_updated', 'post', id, {
      changed: Object.keys(patch),
    });
    return (await this.adminDtos([doc]))[0]!;
  }

  async adminPosts(query: { place?: string; before?: string }): Promise<{
    items: AdminConnectPost[];
    next: string | null;
  }> {
    const filter: Filter<PostDoc> = {};
    if (query.place && query.place in PLACE_SECTION) filter.place = query.place as ConnectPlace;
    if (query.before && ObjectId.isValid(query.before)) filter._id = { $lt: query.before };
    const rows = await this.posts.find(filter, { sort: { _id: -1 }, limit: 31 }).toArray();
    return {
      items: await this.adminDtos(rows.slice(0, 30)),
      next: rows.length > 30 ? rows[29]!._id : null,
    };
  }

  private async mediaOf(rows: PostDoc[]) {
    const ids = rows.flatMap((r) => r.mediaIds);
    const found = ids.length
      ? await this.media
          .find({ _id: { $in: ids } }, { projection: { key: 1, mimeType: 1 } })
          .toArray()
      : [];
    const by = new Map(found.map((m) => [m._id, m]));
    return (p: PostDoc) =>
      p.mediaIds.flatMap((id) => {
        const m = by.get(id);
        return m
          ? [
              {
                mediaId: id,
                url: `/v1/connect/media/${m.key}`,
                kind: m.mimeType.startsWith('video/') ? ('video' as const) : ('image' as const),
              },
            ]
          : [];
      });
  }

  private async adminDtos(rows: PostDoc[]): Promise<AdminConnectPost[]> {
    const media = await this.mediaOf(rows);
    const now = new Date();
    return rows.map((p) => ({
      postId: p._id,
      place: p.place,
      communityId: p.communityId,
      title: p.title,
      body: p.body,
      media: media(p),
      pinned: p.pinned,
      publishedAt: (p.liveAt ?? p.createdAt).toISOString(),
      edited: !!p.editedAt,
      reactions: p.reactions,
      options: p.options.map((text, id) => ({ id, text, votes: p.votes[id] ?? 0 })),
      status: p.status === 'published' && p.liveAt && p.liveAt > now ? 'scheduled' : p.status,
      publishAt: p.liveAt?.toISOString() ?? null,
      audience: p.audience,
      saves: p.saves,
      createdBy: p.createdBy,
      updatedAt: p.updatedAt.toISOString(),
    }));
  }

  // ─── members read ───────────────────────────────────────────────────────────

  private async viewer(ctx: TenantContext) {
    const [settings, member] = await Promise.all([
      this.access.settings(),
      this.access.member(ctx.userId),
    ]);
    if (!member) throw forbidden();
    return { member, sections: sectionsFor(settings, member) };
  }

  /** Live now, and meant for this person. */
  private visible(m: PanelMember, now = new Date()): Filter<PostDoc> {
    return {
      status: 'published',
      liveAt: { $lte: now },
      [m.audience === 'teen' ? 'audience.teens' : 'audience.adults']: true,
      $or: [{ 'audience.groups': { $size: 0 } }, { 'audience.groups': { $in: m.groups } }],
    } as Filter<PostDoc>;
  }

  async feed(
    ctx: TenantContext,
    place: ConnectPlace,
    query: unknown,
    communityId: string | null = null,
  ): Promise<ConnectPostPage> {
    const q = parse(ConnectPostQuerySchema, query);
    const { member } = await this.viewer(ctx);
    if (communityId) {
      await this.communityFor(member, communityId);
      if (!(await this.members.findOne({ _id: `${communityId}:${ctx.userId}` })))
        throw forbidden('Join this community to see its posts');
    }
    const and: Filter<PostDoc>[] = [this.visible(member), { place, communityId }];
    if (q.saved) {
      const mine = await this.marks
        .find({ userId: ctx.userId, saved: true }, { projection: { postId: 1 }, limit: 500 })
        .toArray();
      and.push({ _id: { $in: mine.map((m) => m.postId) } });
    }
    // Pinned first, then the newest: the cursor is the last row's three sort values.
    const c = q.cursor?.match(/^([01])\.(\d{1,15})\.([a-f0-9]{24})$/);
    if (q.cursor && !c) throw new AppError('VALIDATION_FAILED', 'Start again from the first page');
    if (c) {
      const pinned = c[1] === '1';
      const at = new Date(Number(c[2]));
      const older = [{ liveAt: { $lt: at } }, { liveAt: at, _id: { $lt: c[3]! } }];
      and.push({
        $or: [...older.map((o) => ({ pinned, ...o })), ...(pinned ? [{ pinned: false }] : [])],
      } as Filter<PostDoc>);
    }
    const rows = await this.posts
      .find({ $and: and }, { sort: { pinned: -1, liveAt: -1, _id: -1 }, limit: q.limit + 1 })
      .toArray();
    const page = rows.slice(0, q.limit);
    const last = page.at(-1);
    return {
      items: await this.dtos(ctx.userId, page),
      next:
        rows.length > q.limit && last
          ? `${last.pinned ? 1 : 0}.${last.liveAt!.getTime()}.${last._id}`
          : null,
    };
  }

  private async dtos(userId: string, rows: PostDoc[]): Promise<ConnectPost[]> {
    const [media, marks] = await Promise.all([
      this.mediaOf(rows),
      this.marks.find({ _id: { $in: rows.map((r) => `${r._id}:${userId}`) } }).toArray(),
    ]);
    const mine = new Map(marks.map((m) => [m.postId, m]));
    return rows.map((p) => {
      const m = mine.get(p._id);
      const voted = m?.vote ?? null;
      return {
        postId: p._id,
        place: p.place,
        communityId: p.communityId,
        title: p.title,
        body: p.body,
        media: media(p),
        pinned: p.pinned,
        publishedAt: p.liveAt!.toISOString(),
        edited: !!p.editedAt,
        reactions: p.reactions,
        myReaction: m?.reaction ?? null,
        saved: !!m?.saved,
        options: p.options.map((text, id) => ({
          id,
          text,
          votes: voted === null ? null : (p.votes[id] ?? 0),
        })),
        myVote: voted,
      };
    });
  }

  /** A post this person can see right now, in a section they have. Anything else does not exist. */
  private async postFor(ctx: TenantContext, id: string): Promise<PostDoc> {
    const { member, sections } = await this.viewer(ctx);
    const post = await this.posts.findOne({ $and: [{ _id: id }, this.visible(member)] });
    if (!post || !sections.includes(PLACE_SECTION[post.place])) throw notFound('Post');
    if (
      post.communityId &&
      !(await this.members.findOne({ _id: `${post.communityId}:${ctx.userId}` }))
    )
      throw notFound('Post');
    return post;
  }

  private async one(ctx: TenantContext, id: string): Promise<ConnectPost> {
    return (await this.dtos(ctx.userId, [(await this.posts.findOne({ _id: id }))!]))[0]!;
  }

  /** Changes this person's mark and returns what it was, so counters move exactly once. */
  private async mark(ctx: TenantContext, postId: string, set: Partial<MarkDoc>) {
    await this.rateLimit.consume('reaction', `${ctx.tenantId}:${ctx.userId}`);
    const _id = `${postId}:${ctx.userId}`;
    const base = {
      postId,
      userId: ctx.userId,
      reaction: null,
      vote: null,
      saved: false,
      savedAt: null,
    };
    const fresh = Object.fromEntries(Object.entries(base).filter(([k]) => !(k in set)));
    const run = () =>
      this.marks.findOneAndUpdate(
        { _id },
        { $set: set, $setOnInsert: fresh },
        { upsert: true, returnDocument: 'before' },
      );
    // Two taps at the same moment can both try to make the row; the second then finds it.
    return run().catch((e: { code?: number }) => {
      if (e.code === 11000) return run();
      throw e;
    });
  }

  async react(ctx: TenantContext, id: string, body: unknown): Promise<ConnectPost> {
    const emoji = body === null ? null : parse(ConnectReactionSchema, body).emoji;
    await this.postFor(ctx, id);
    const before =
      (await this.mark(ctx, id, { reaction: emoji, reactedAt: emoji ? new Date() : null }))
        ?.reaction ?? null;
    if (before !== emoji)
      await this.posts.updateOne(
        { _id: id },
        {
          $inc: {
            ...(before ? { [`reactions.${before}`]: -1 } : {}),
            ...(emoji ? { [`reactions.${emoji}`]: 1 } : {}),
          },
        },
      );
    return this.one(ctx, id);
  }

  async vote(ctx: TenantContext, id: string, body: unknown): Promise<ConnectPost> {
    const { option } = parse(ConnectVoteSchema, body);
    const post = await this.postFor(ctx, id);
    if (option >= post.options.length) throw new AppError('VALIDATION_FAILED', 'No such answer');
    const before = (await this.mark(ctx, id, { vote: option }))?.vote ?? null;
    if (before !== option)
      await this.posts.updateOne(
        { _id: id },
        {
          $inc: { [`votes.${option}`]: 1, ...(before !== null ? { [`votes.${before}`]: -1 } : {}) },
        },
      );
    return this.one(ctx, id);
  }

  async save(ctx: TenantContext, id: string, saved: boolean): Promise<ConnectPost> {
    await this.postFor(ctx, id);
    const before = !!(await this.mark(ctx, id, { saved, savedAt: saved ? new Date() : null }))
      ?.saved;
    if (before !== saved)
      await this.posts.updateOne({ _id: id }, { $inc: { saves: saved ? 1 : -1 } });
    return this.one(ctx, id);
  }

  // ─── communities ────────────────────────────────────────────────────────────

  async createCommunity(body: unknown, by: string): Promise<AdminConnectCommunity> {
    const c = parse(ConnectCommunitySchema, body);
    const doc: CommunityDoc = { _id: newId(), ...c, members: 0, createdAt: new Date() };
    await this.communities.insertOne(doc);
    await this.record(by, 'community_created', 'community', doc._id);
    return this.adminCommunity(doc);
  }
  async updateCommunity(id: string, body: unknown, by: string): Promise<AdminConnectCommunity> {
    const c = parse(ConnectCommunitySchema, body);
    const doc = await this.communities.findOneAndUpdate(
      { _id: id },
      { $set: c },
      { returnDocument: 'after' },
    );
    if (!doc) throw notFound('Community');
    await this.record(by, 'community_updated', 'community', id);
    return this.adminCommunity(doc);
  }
  async adminCommunities(): Promise<AdminConnectCommunity[]> {
    const rows = await this.communities.find({}, { sort: { name: 1 }, limit: 200 }).toArray();
    return rows.map((c) => this.adminCommunity(c));
  }
  private adminCommunity(c: CommunityDoc): AdminConnectCommunity {
    return {
      communityId: c._id,
      name: c.name,
      description: c.description,
      emoji: c.emoji,
      members: c.members,
      groups: c.groups,
      open: c.open,
      createdAt: c.createdAt.toISOString(),
    };
  }

  private mayJoin(m: PanelMember): Filter<CommunityDoc> {
    return {
      open: true,
      $or: [{ groups: { $size: 0 } }, { groups: { $in: m.groups } }],
    } as Filter<CommunityDoc>;
  }
  private async communityFor(m: PanelMember, id: string): Promise<CommunityDoc> {
    const c = await this.communities.findOne({ $and: [{ _id: id }, this.mayJoin(m)] });
    if (!c) throw notFound('Community');
    return c;
  }

  async listCommunities(ctx: TenantContext): Promise<{ items: ConnectCommunity[] }> {
    const { member } = await this.viewer(ctx);
    const [rows, mine] = await Promise.all([
      this.communities.find(this.mayJoin(member), { sort: { name: 1 }, limit: 100 }).toArray(),
      this.members.find({ userId: ctx.userId }).toArray(),
    ]);
    const joined = new Set(mine.map((m) => m.communityId));
    return {
      items: rows.map((c) => ({
        communityId: c._id,
        name: c.name,
        description: c.description,
        emoji: c.emoji,
        members: c.members,
        joined: joined.has(c._id),
      })),
    };
  }

  async setJoined(ctx: TenantContext, id: string, join: boolean): Promise<{ joined: boolean }> {
    const { member } = await this.viewer(ctx);
    if (join) await this.communityFor(member, id);
    const _id = `${id}:${ctx.userId}`;
    const changed = join
      ? (
          await this.members.updateOne(
            { _id },
            { $setOnInsert: { communityId: id, userId: ctx.userId } },
            { upsert: true },
          )
        ).upsertedCount
      : (await this.members.deleteOne({ _id })).deletedCount;
    if (changed)
      await this.communities.updateOne({ _id: id }, { $inc: { members: join ? 1 : -1 } });
    return { joined: join };
  }

  // ─── Vibe ───────────────────────────────────────────────────────────────────

  async vibe(ctx: TenantContext): Promise<ConnectVibe> {
    const net = await this.network.scoped();
    const conns = await net.network_connections
      .find({ userId: ctx.userId }, { projection: { otherUserId: 1 }, limit: 5000 })
      .toArray();
    const day = today();
    const [mine, rows] = await Promise.all([
      this.moods.findOne({ _id: `${day}:${ctx.userId}` }),
      this.moods
        .find(
          { day, userId: { $in: conns.map((c) => c.otherUserId) }, seenBy: 'connections' },
          { sort: { at: -1 }, limit: 60 },
        )
        .toArray(),
    ]);
    const people = await net.network_profiles
      .find({ userId: { $in: rows.map((r) => r.userId) }, 'panel.state': 'listed' } as never)
      .toArray();
    const by = new Map(people.filter((p) => !p.suspendedAt).map((p) => [p.userId, p]));
    return {
      mine: mine
        ? { mood: mine.mood, seenBy: mine.seenBy, cheers: Object.keys(mine.cheers).length }
        : null,
      people: rows.flatMap((r) => {
        const p = by.get(r.userId);
        return p
          ? [{ person: toPerson(p), mood: r.mood, myCheer: r.cheers[ctx.userId] ?? null }]
          : [];
      }),
    };
  }

  async setMood(ctx: TenantContext, body: unknown): Promise<ConnectVibe> {
    const { mood, seenBy } = parse(SetVibeSchema, body);
    await this.rateLimit.consume('reaction', `${ctx.tenantId}:${ctx.userId}`);
    const day = today();
    await this.moods.updateOne(
      { _id: `${day}:${ctx.userId}` },
      {
        $set: { mood, seenBy, at: new Date() },
        $setOnInsert: { userId: ctx.userId, day, cheers: {} },
      },
      { upsert: true },
    );
    return this.vibe(ctx);
  }
  async clearMood(ctx: TenantContext): Promise<ConnectVibe> {
    await this.moods.deleteOne({ _id: `${today()}:${ctx.userId}` });
    return this.vibe(ctx);
  }

  /** One emoji on a connection's mood. That you are connected was checked with the route. */
  async cheer(ctx: TenantContext, userId: string, body: unknown): Promise<ConnectVibe> {
    const { emoji } = parse(ConnectReactionSchema, body);
    if (!/^[a-f0-9]{24}$/.test(userId) || userId === ctx.userId) throw notFound('Person');
    await this.rateLimit.consume('reaction', `${ctx.tenantId}:${ctx.userId}`);
    const r = await this.moods.updateOne(
      { _id: `${today()}:${userId}`, seenBy: 'connections' },
      { $set: { [`cheers.${ctx.userId}`]: emoji } },
    );
    if (!r.matchedCount) throw notFound('Mood');
    return this.vibe(ctx);
  }
}
