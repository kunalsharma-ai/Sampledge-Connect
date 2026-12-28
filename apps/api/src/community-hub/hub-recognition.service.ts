import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  HUB_BOARD_PERIODS,
  HUB_BOARD_ROWS,
  HubBoardMeSchema,
  HubBoardQuerySchema,
  HubGiveBadgeSchema,
  addDays,
  hubDayPoints,
  isValidZone,
  noHubPoints,
  startOfDayIn,
  todayIn,
  type HubBadgeDef,
  type HubBoard,
  type HubBoardRow,
  type HubEarnedBadge,
  type HubHighlights,
  type HubPointCounts,
  type HubPointId,
} from '@sampledge/contracts';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { HubPostDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { runJob } from '../health/jobs.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { HubChannelsService, isHubManager, type Chan } from './hub-channels.service.js';
import { HubPostsService } from './hub-posts.service.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Opening the leaderboard looks for new badges too, at most this often. */
const SYNC_EVERY_MS = 5 * 60_000;
const MAX_MS = 15_000;

/** What people did, per person and day. */
type Did = Map<string, Map<string, HubPointCounts>>;

/**
 * The leaderboard, badges and the week's highlights (docs/community-hub.md → Leaderboard).
 * Points are never stored: they are counted from the posts, comments, reactions and votes that
 * exist now, so something a moderator removed stops counting and nothing can count twice.
 */
@Injectable()
export class HubRecognitionService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private readonly synced = new Map<string, number>();

  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly posts: HubPostsService,
    private readonly safety: SafetyService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call syncBadges() directly
    this.timer = setInterval(() => void runJob('hub.badges', () => this.syncAll()), HOUR);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // ─── counting ────────────────────────────────────────────────────────────

  private async count(
    tenantId: string,
    channelIds: string[],
    from: Date,
    to: Date,
    tz: string,
  ): Promise<Did> {
    const t = this.db.for(tenantId);
    const here = { channelId: { $in: channelIds } };
    const day = (field: string) => ({
      $dateToString: { date: `$${field}`, format: '%Y-%m-%d', timezone: tz },
    });
    type Row = { _id: { u: string; d: string }; n: number };
    /** Rows on a post, with the post's author; what people do on their own posts never counts. */
    const onPosts = (field: string, who: string, by: 'actor' | 'author', also: object = {}) => [
      { $match: { ...here, [field]: { $gte: from, $lt: to }, ...also } },
      {
        $lookup: {
          from: 'hub_posts',
          localField: 'postId',
          foreignField: '_id',
          pipeline: [
            { $match: { status: 'published' } },
            { $project: { authorId: 1, tenantId: 1 } },
          ],
          as: 'post',
        },
      },
      { $unwind: '$post' },
      { $match: { $expr: { $ne: ['$post.authorId', `$${who}`] } } },
      {
        $group: {
          _id: { u: by === 'author' ? '$post.authorId' : `$${who}`, d: day(field) },
          n: { $sum: 1 },
        },
      },
    ];
    const out = { maxTimeMS: MAX_MS };
    // A like on a comment is a reaction too, but not one to the post.
    const toPost = { $expr: { $eq: ['$targetId', '$postId'] } };
    const own = { ...here, status: 'published', publishedAt: { $gte: from, $lt: to } };
    const written = (idea: boolean) =>
      t.hub_posts
        .aggregate<Row>(
          [
            { $match: { ...own, kind: idea ? 'idea' : { $ne: 'idea' } } },
            { $group: { _id: { u: '$authorId', d: day('publishedAt') }, n: { $sum: 1 } } },
          ],
          out,
        )
        .toArray();
    const rows: [HubPointId, Promise<Row[]>][] = [
      ['post', written(false)],
      ['idea', written(true)],
      [
        'comment',
        t.hub_comments
          .aggregate<Row>(onPosts('createdAt', 'authorId', 'actor', { goneAt: null }), out)
          .toArray(),
      ],
      [
        'answered',
        t.hub_comments
          .aggregate<Row>(onPosts('createdAt', 'authorId', 'author', { goneAt: null }), out)
          .toArray(),
      ],
      [
        'reaction',
        t.hub_reactions.aggregate<Row>(onPosts('at', 'userId', 'actor', toPost), out).toArray(),
      ],
      [
        'received',
        t.hub_reactions.aggregate<Row>(onPosts('at', 'userId', 'author', toPost), out).toArray(),
      ],
      ['vote', t.hub_votes.aggregate<Row>(onPosts('at', 'userId', 'actor'), out).toArray()],
      [
        'thanked',
        t.hub_posts
          .aggregate<Row>(
            [
              { $match: { ...own, kind: 'appreciation' } },
              { $unwind: '$peopleIds' },
              { $match: { $expr: { $ne: ['$peopleIds', '$authorId'] } } },
              { $group: { _id: { u: '$peopleIds', d: day('publishedAt') }, n: { $sum: 1 } } },
            ],
            out,
          )
          .toArray(),
      ],
    ];
    const did: Did = new Map();
    for (const [id, found] of rows)
      for (const r of await found) {
        const days = did.get(r._id.u) ?? did.set(r._id.u, new Map()).get(r._id.u)!;
        const counts = days.get(r._id.d) ?? days.set(r._id.d, noHubPoints()).get(r._id.d)!;
        counts[id] += r.n;
      }
    return did;
  }

  private total(days: Map<string, HubPointCounts> | undefined): HubPointCounts {
    const sum = noHubPoints();
    for (const d of days?.values() ?? [])
      for (const id of Object.keys(sum) as HubPointId[]) sum[id] += d[id];
    return sum;
  }

  /** Company-wide counting looks at open channels only, so nobody learns of a private one. */
  private async openChannels(tenantId: string): Promise<string[]> {
    return (await this.channels.allOf(tenantId))
      .filter((x) => x.c.kind === 'channel_public')
      .map((x) => x.c._id);
  }

  // ─── the leaderboard ─────────────────────────────────────────────────────

  private staffOnly(ctx: TenantContext) {
    if (ctx.role === 'guest') throw forbidden('The leaderboard is for colleagues');
  }

  async board(ctx: TenantContext, q: unknown): Promise<HubBoard> {
    this.staffOnly(ctx);
    const f = parse(HubBoardQuerySchema, q ?? {});
    if (!isValidZone(f.tz)) throw new AppError('VALIDATION_FAILED', 'Unknown time zone');
    await this.rateLimit.consume('hub_board', `${ctx.tenantId}:${ctx.userId}`);
    const one = f.channelId ? await this.channels.one(ctx, f.channelId) : null;
    if (Date.now() - (this.synced.get(ctx.tenantId) ?? 0) > SYNC_EVERY_MS)
      await this.syncBadges(ctx.tenantId);
    const t = this.db.for(ctx.tenantId);
    const today = todayIn(f.tz);
    const first = addDays(today, 1 - HUB_BOARD_PERIODS.find((p) => p.id === f.period)!.days);
    const [did, people, choices, settings, scope] = await Promise.all([
      this.count(
        ctx.tenantId,
        one ? [one.c._id] : await this.openChannels(ctx.tenantId),
        startOfDayIn(first, f.tz),
        startOfDayIn(addDays(today, 1), f.tz),
        f.tz,
      ),
      this.channels.activePeople(ctx.tenantId),
      t.hub_people.find({ hidden: true }).toArray(),
      this.channels.settings(ctx),
      this.channels.scope(ctx),
    ]);
    const r = settings.recognition;
    const hidden = new Set(choices.map((c) => c.userId));
    const scored = [...did]
      .filter(([id]) => people.staff.has(id))
      .map(([id, days]) => ({
        id,
        points: [...days.values()].reduce((n, d) => n + hubDayPoints(d, r), 0),
      }))
      .filter((p) => p.points > 0);
    const shown = scored.filter((p) => !hidden.has(p.id)).sort((a, b) => b.points - a.points);
    const rankOf = (points: number) => 1 + shown.filter((p) => p.points > points).length;
    const top = shown.slice(0, HUB_BOARD_ROWS);
    const ids = [...top.map((p) => p.id), ctx.userId];
    const [person, badges] = await Promise.all([
      this.channels.people(ctx, ids),
      this.badgesOf(ctx, ids, r.badges),
    ]);
    const mine = scored.find((p) => p.id === ctx.userId);
    const row = (id: string, points: number, rank: number): HubBoardRow => ({
      person: person(id),
      rank,
      points,
      did: this.total(did.get(id)),
      badges: badges.get(id) ?? [],
    });
    const rows = top.map((p) => row(p.id, p.points, rankOf(p.points)));
    rows.sort((a, b) => a.rank - b.rank || a.person.name.localeCompare(b.person.name));
    return {
      from: first,
      to: today,
      rows,
      people: shown.length,
      me: row(
        ctx.userId,
        mine?.points ?? 0,
        mine && !hidden.has(ctx.userId) ? rankOf(mine.points) : 0,
      ),
      hidden: hidden.has(ctx.userId),
      points: r.points,
      dailyMax: r.dailyMax,
      badges: r.badges,
      canGive: this.mayGive(ctx, scope),
    };
  }

  async setMe(ctx: TenantContext, body: unknown): Promise<void> {
    this.staffOnly(ctx);
    const { hidden } = parse(HubBoardMeSchema, body);
    await this.db
      .for(ctx.tenantId)
      .hub_people.updateOne({ userId: ctx.userId }, { $set: { hidden } }, { upsert: true });
    this.channels.changedForMe(ctx, { area: 'badges' });
  }

  // ─── badges ──────────────────────────────────────────────────────────────

  /** What these people have, of the badges that still exist. */
  private async badgesOf(ctx: TenantContext, ids: string[], defs: HubBadgeDef[]) {
    const rows = await this.db
      .for(ctx.tenantId)
      .hub_badges.find({ userId: { $in: ids } }, { sort: { at: -1 } })
      .toArray();
    const by = await this.channels.people(
      ctx,
      rows.flatMap((b) => b.byId || []),
    );
    const out = new Map<string, HubEarnedBadge[]>();
    for (const b of rows) {
      const def = defs.find((d) => d.id === b.badgeId);
      if (!def) continue;
      out.set(b.userId, [
        ...(out.get(b.userId) ?? []),
        {
          badgeId: def.id,
          name: def.name,
          emoji: def.emoji,
          about: def.about,
          at: b.at.toISOString(),
          byName: b.byId ? by(b.byId).name : null,
          note: b.note,
        },
      ]);
    }
    return out;
  }

  private mayGive(ctx: TenantContext, scope: Map<string, Chan>): boolean {
    return isHubManager(ctx) || [...scope.values()].some((x) => x.admin && !x.c.archivedAt);
  }

  async give(ctx: TenantContext, body: unknown): Promise<void> {
    this.staffOnly(ctx);
    const b = parse(HubGiveBadgeSchema, body);
    if (!this.mayGive(ctx, await this.channels.scope(ctx)))
      throw forbidden('Only people who run a channel can give badges');
    const def = (await this.channels.settings(ctx)).recognition.badges.find(
      (d) => d.id === b.badgeId,
    );
    if (!def) throw notFound('Badge');
    if (def.metric)
      throw new AppError('VALIDATION_FAILED', 'This badge comes by itself and can’t be given');
    if (b.userId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', 'You can’t give a badge to yourself');
    if (!(await this.channels.activePeople(ctx.tenantId)).staff.has(b.userId))
      throw notFound('Person');
    await this.rateLimit.consume('hub_recommend', `${ctx.tenantId}:${ctx.userId}`);
    if (b.note) await this.safety.check(ctx, { surface: 'comment', texts: [b.note] });
    try {
      await this.db.for(ctx.tenantId).hub_badges.insertOne({
        userId: b.userId,
        badgeId: def.id,
        byId: ctx.userId,
        note: b.note,
        at: new Date(),
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      throw new AppError('CONFLICT', 'They already have this badge');
    }
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.badge_given',
      target: { type: 'user', id: b.userId },
      metadata: { badge: def.name },
    });
    this.channels.changedAll(ctx.tenantId, { area: 'badges' });
    void this.channels.tell(ctx, [b.userId], {
      kind: 'hub_badge',
      key: `hub:badge:${def.id}:${b.userId}`,
      preview: `${def.emoji} ${def.name}`,
      title: `You got a badge: ${def.emoji} ${def.name}`,
      body: b.note || def.about,
    });
  }

  /** The giver, or someone who manages the hub, takes a given badge back. */
  async takeBack(ctx: TenantContext, userId: string, badgeId: string): Promise<void> {
    const t = this.db.for(ctx.tenantId);
    const row = await t.hub_badges.findOne({ userId, badgeId });
    if (!row?.byId) throw notFound('Badge');
    if (row.byId !== ctx.userId && !isHubManager(ctx)) throw forbidden();
    await t.hub_badges.deleteMany({ userId, badgeId });
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.badge_taken_back',
      target: { type: 'user', id: userId },
      metadata: { badgeId },
    });
    this.channels.changedAll(ctx.tenantId, { area: 'badges' });
  }

  async syncAll(): Promise<void> {
    const tenants = await this.db.raw.collection('hub_posts').distinct('tenantId');
    for (const id of tenants as string[]) await this.syncBadges(id);
  }

  /** Badges that come by themselves. Earned once, they stay, also when a post is deleted later. */
  async syncBadges(tenantId: string): Promise<void> {
    this.synced.set(tenantId, Date.now());
    const { badges } = (await this.channels.settings({ tenantId })).recognition;
    const auto = badges.filter((b) => b.metric);
    if (!auto.length) return;
    const t = this.db.for(tenantId);
    const [did, people, had] = await Promise.all([
      this.count(tenantId, await this.openChannels(tenantId), new Date(0), new Date(), 'UTC'),
      this.channels.activePeople(tenantId),
      t.hub_badges.find({}).toArray(),
    ]);
    const has = new Set(had.map((b) => `${b.userId}:${b.badgeId}`));
    for (const [userId, days] of did) {
      if (!people.staff.has(userId)) continue;
      const sum = this.total(days);
      const fresh = auto.filter((b) => sum[b.metric!] >= b.count && !has.has(`${userId}:${b.id}`));
      if (
        !fresh.length ||
        !(await this.entitlements.canUser(tenantId, userId, 'community.recognition'))
      )
        continue;
      const got: HubBadgeDef[] = [];
      for (const b of fresh) {
        // Two servers at once: the one that writes the row is the one that tells.
        const r = await t.hub_badges
          .updateOne(
            { userId, badgeId: b.id },
            { $setOnInsert: { byId: '', note: '', at: new Date() } },
            { upsert: true },
          )
          .catch(() => null);
        if (r?.upsertedCount) got.push(b);
      }
      if (!got.length) continue;
      this.channels.changedFor(tenantId, userId, { area: 'badges' });
      // One message, however many came at once.
      const names = got.map((b) => `${b.emoji} ${b.name}`).join(', ');
      await this.channels.tell({ tenantId, userId } as TenantContext, [userId], {
        kind: 'hub_badge',
        key: `hub:badge:${got[0]!.id}:${userId}`,
        preview: names,
        title: got.length === 1 ? `You earned a badge: ${names}` : 'You earned new badges',
        body: got.length === 1 ? got[0]!.about : names,
        system: true,
      });
    }
  }

  // ─── the week ────────────────────────────────────────────────────────────

  /** The last seven days in channels the caller can open. */
  async highlights(ctx: TenantContext): Promise<HubHighlights> {
    await this.rateLimit.consume('hub_board', `${ctx.tenantId}:${ctx.userId}`);
    const t = this.db.for(ctx.tenantId);
    const to = new Date();
    const from = new Date(to.getTime() - 7 * DAY);
    const all = await this.channels.scope(ctx);
    const scope = new Map([...all].filter(([, x]) => !x.c.archivedAt));
    const here = { channelId: { $in: [...scope.keys()] } };
    const mine = {
      $and: [
        { ...here, status: 'published', publishedAt: { $gte: from } },
        await this.channels.forMe(ctx, scope),
      ],
    } as Filter<HubPostDoc>;
    const [posts, comments, reactions, votes, top] = await Promise.all([
      t.hub_posts.find(mine, { projection: { authorId: 1, channelId: 1 } }).toArray(),
      t.hub_comments
        .find(
          { ...here, goneAt: null, createdAt: { $gte: from } },
          { projection: { authorId: 1, channelId: 1 } },
        )
        .toArray(),
      t.hub_reactions
        .find({ ...here, at: { $gte: from } }, { projection: { userId: 1, channelId: 1 } })
        .toArray(),
      t.hub_votes
        .find({ ...here, at: { $gte: from } }, { projection: { userId: 1, channelId: 1 } })
        .toArray(),
      t.hub_posts
        .find({ $and: [mine, { score: { $gt: 0 } }] } as Filter<HubPostDoc>, {
          sort: { score: -1, publishedAt: -1 },
          limit: 3,
        })
        .toArray(),
    ]);
    const n = (rows: { channelId: string }[], id: string) =>
      rows.filter((r) => r.channelId === id).length;
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      posts: posts.length,
      comments: comments.length,
      reactions: reactions.length,
      people: new Set([
        ...posts.map((p) => p.authorId),
        ...comments.map((c) => c.authorId),
        ...reactions.map((r) => r.userId),
        ...votes.map((v) => v.userId),
      ]).size,
      topPosts: await this.posts.views(ctx, top, all),
      channels: [...scope.values()]
        .map((x) => ({
          channel: this.channels.brief(x),
          posts: n(posts, x.c._id),
          engagement: n(comments, x.c._id) + n(reactions, x.c._id) + n(votes, x.c._id),
        }))
        .filter((c) => c.posts + c.engagement > 0)
        .sort((a, b) => b.posts + b.engagement - (a.posts + a.engagement))
        .slice(0, 3),
    };
  }
}
