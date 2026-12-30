import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { MongoServerError, type Filter } from 'mongodb';
import {
  ACHIEVEMENT_REACTIONS,
  CommentAchievementSchema,
  CreateDuelSchema,
  DUEL_BADGE,
  DecideAchievementReportSchema,
  OVERALL,
  ReactAchievementSchema,
  ReportAchievementSchema,
  SphereQuerySchema,
  addDays,
  challengeWindow,
  consistencyScore,
  duelResult,
  finishedActivities,
  localDayHour,
  periodKey,
  rankFor,
  showcaseOf,
  streakInfo,
  streakName,
  tierFor,
  weekOf,
  xpForLevel,
  type AchievementCategory,
  type AchievementComment,
  type AchievementCompare,
  type AchievementPeriod,
  type AchievementPerson,
  type AchievementPost,
  type AchievementProfile,
  type AchievementReaction,
  type AchievementReport,
  type AchievementStats,
  type ChallengePeople,
  type EarnedBadge,
  type EngagementConfig,
  type SimilarPerson,
  type SphereHighlight,
  type SphereHighlights,
  type SpherePage,
  type StreakDuel,
  type StreakId,
  type StreakKind,
} from '@sampledge/contracts';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  AchievementCommentDoc,
  AchievementDuelDoc,
  AchievementPostDoc,
  StreakDoc,
} from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { isMaskId } from '../games-hub/match-mask.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { RateLimitService, REDIS } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { EngagementService } from './engagement.service.js';
import {
  StreakPeople,
  ownerFrom,
  ownerKey,
  type Owner,
  type PersonCard,
  type Viewer,
} from './people.service.js';
import {
  StreaksService,
  zonedInstant,
  type Achievement,
  type SphereHooks,
} from './streaks.service.js';

const DAY_MS = 86_400_000;
const isId = (s: string) => /^[a-f0-9]{24}$/.test(s);
/** People told about one achievement, at most. */
const MAX_TOLD = 500;
/** News about others as it happens, per person and day; the rest waits for the summary. */
const INSTANT_A_DAY = 5;
const MAX_OPEN_DUELS = 5;
const MAX_TRACKED = 500;
const DUEL_ANSWER_DAYS = 7;
/** Points in the week before somebody can be announced in the top 10. */
const TOP10_MIN = 100;
const HEAT_DAYS = 182;
const HEAT_COMMENT = 2;
const DUE = 'sdig:due';

/**
 * StreakSphere (docs/streaks.md → StreakSphere): the achievement feed with its reactions and
 * comments, achievement profiles, comparing, tracking and streak challenges between two people.
 * Achievements are only ever written here by the streak engine. Who may see one is decided when
 * it is read (StreakPeople), so changing a setting works at once, also for older ones.
 */
@Injectable()
export class StreakSocialService implements SphereHooks {
  private readonly log = new Logger('StreakSphere');

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly safety: SafetyService,
    private readonly rateLimit: RateLimitService,
    private readonly engagement: EngagementService,
    private readonly people: StreakPeople,
    private readonly streaks: StreaksService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    this.streaks.sphere = this;
  }

  private async viewer(ctx: TenantContext): Promise<Viewer> {
    return this.people.viewer(ctx, await this.streaks.ownerOf(ctx.tenantId, ctx.userId));
  }

  /** The rules, or a clear answer when the Console switched this part off. */
  private async on(part: 'feed' | 'reactions' | 'comments' | 'duels' | 'compare' | 'tracking') {
    const cfg = await this.engagement.config();
    if (!cfg.enabled || !cfg.social.visible || !cfg.social[part])
      throw forbidden('This is switched off on SampConnect right now');
    return cfg;
  }

  /** Someone whose achievements this viewer may see. The same answer for private and unknown. */
  private async visible(ctx: TenantContext, v: Viewer, id: string): Promise<PersonCard> {
    const card = await this.people.card(await this.streaks.resolve(ctx, v.owner, id));
    if (!card || !this.people.maySee(v, card)) throw notFound('Person');
    if (!isMaskId(id)) v.named.add(card.key);
    return card;
  }

  // ─── writing achievements (called by the streak engine) ─────────────────────

  private categoryFor(cfg: EngagementConfig, streak: StreakId | undefined) {
    return streak
      ? (cfg.categories.find((c) => c.enabled && c.sources.includes(streak)) ?? null)
      : null;
  }

  async achieved(o: Owner, a: Achievement): Promise<void> {
    const cfg = await this.engagement.config();
    if (!cfg.enabled || !cfg.social.feed || !cfg.social.visible) return;
    const card = await this.people.card(o);
    if (!card || card.gone || card.reward?.suspended) return;
    if (!card.prefs.feed || card.prefs.visibility === 'only_me') return;
    let post: AchievementPostDoc;
    try {
      post = await this.db.for(o.tenantId).achievement_posts.insertOne({
        userId: o.userId,
        homeTenantId: card.home?.tenantId ?? null,
        key: a.key,
        type: a.type,
        title: a.title,
        body: a.body,
        emoji: a.emoji,
        color: a.color,
        categoryId: a.categoryId ?? this.categoryFor(cfg, a.streak)?.id ?? null,
        days: a.days ?? null,
        points: a.points ?? 0,
        badge: a.badge
          ? {
              title: a.badge.title,
              emoji: a.badge.emoji,
              color: a.badge.color,
              rarity: a.badge.rarity,
            }
          : null,
        communityId: a.communityId ?? null,
        major: !!a.major,
        counts: {},
        comments: 0,
        heat: 0,
        hidden: null,
        removedAt: null,
        at: new Date(),
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) return; // already there
      throw e;
    }
    if (a.major && cfg.social.news) await this.tell(card, post);
  }

  async extended(o: Owner, days: number): Promise<void> {
    // Only what people who track someone asked for, and only in their summary.
    if (days < 3 || !this.engagement.current().social.tracking) return;
    const trackers = await this.trackersOf(ownerKey(o));
    if (!trackers.length) return;
    const card = await this.people.card(o);
    if (!card || card.reward?.suspended) return;
    const may = await this.people.audience(card, trackers);
    await this.toDigest(card, may, (name) => `${name} is on day ${days} 🔥`);
  }

  private async trackersOf(target: string): Promise<string[]> {
    const rows = await this.db.achievements.tracks
      .find({ target }, { projection: { tenantId: 1, userId: 1 } })
      .limit(MAX_TOLD)
      .toArray();
    return rows.map(ownerKey);
  }

  /** Tell connections and trackers about a major achievement, each as they chose. */
  private async tell(card: PersonCard, post: AchievementPostDoc) {
    const netId = await this.network.id();
    const connections =
      card.owner.tenantId === netId
        ? await this.db
            .for(netId)
            .network_connections.find(
              { userId: card.owner.userId },
              { projection: { otherUserId: 1 }, limit: MAX_TOLD },
            )
            .toArray()
        : [];
    const all = [
      ...new Set([
        ...connections.map((c) => `${netId}:${c.otherUserId}`),
        ...(await this.trackersOf(card.key)),
      ]),
    ]
      .filter((k) => k !== card.key)
      .slice(0, MAX_TOLD);
    const may = await this.people.audience(card, all);
    if (!may.length) return;
    const cards = await this.people.cards(may);
    const later: string[] = [];
    const day = periodKey('day');
    for (const k of may) {
      const to = cards.get(k);
      if (!to || to.gone) continue;
      const how = to.prefs.friendNews;
      if (how === 'off') continue;
      const gate = `sfn:${k}:${day}`;
      const n = how === 'instant' ? await this.redis.incr(gate) : INSTANT_A_DAY + 1;
      if (n === 1) await this.redis.expire(gate, 2 * 86_400);
      if (n > INSTANT_A_DAY) {
        later.push(k);
        continue;
      }
      await this.notifications.notifyNetwork(
        to.owner.tenantId,
        to.owner.userId,
        'streak_friend',
        await this.people.asSeenBy(card, to.owner),
        `post:${post._id}`,
        `${post.title} ${post.emoji}`,
        `${post.title} ${post.emoji}`,
      );
    }
    await this.toDigest(card, later, (name) => `${name}: ${post.title} ${post.emoji}`, cards);
  }

  /** Keep a line for people's summary, sent at their reminder hour. */
  private async toDigest(
    about: PersonCard,
    keys: string[],
    line: (name: string) => string,
    known?: Map<string, PersonCard>,
  ) {
    if (!keys.length) return;
    const cards = known ?? (await this.people.cards(keys));
    const now = new Date();
    const m = this.redis.multi();
    for (const k of keys) {
      const c = cards.get(k);
      if (!c || c.gone || c.prefs.friendNews === 'off') continue;
      const tz = c.reward?.tz ?? 'UTC';
      const today = localDayHour(now, tz).day;
      const day = c.prefs.friendNews === 'weekly' ? addDays(weekOf(today), 7) : today;
      let due = zonedInstant(day, c.prefs.reminderHour, tz);
      if (due <= now) due = zonedInstant(addDays(today, 1), c.prefs.reminderHour, tz);
      m.rpush(`sdig:${k}`, line((await this.people.asSeenBy(about, c.owner)).displayName));
      m.ltrim(`sdig:${k}`, -30, -1);
      m.expire(`sdig:${k}`, 10 * 86_400);
      m.zadd(DUE, 'NX', due.getTime(), k);
    }
    await m.exec();
  }

  private async sendDigests(now: Date) {
    const due = await this.redis.zrangebyscore(DUE, 0, now.getTime(), 'LIMIT', 0, 300);
    if (!due.length) return;
    const cards = await this.people.cards(due);
    for (const k of due) {
      const res = await this.redis
        .multi()
        .lrange(`sdig:${k}`, 0, -1)
        .del(`sdig:${k}`)
        .zrem(DUE, k)
        .exec();
      const lines = [...new Set((res?.[0]?.[1] as string[] | undefined) ?? [])];
      const c = cards.get(k);
      if (!lines.length || !c || c.gone || c.prefs.friendNews === 'off') continue;
      await this.streaks.notify(
        c.owner,
        'streak_digest',
        `digest:${periodKey('day', now)}`,
        lines.length === 1 ? 'News from your network' : `${lines.length} updates from your network`,
        lines.slice(-3).reverse().join(' · '),
        'streaks',
      );
    }
  }

  /** The first look today: announce community challenges that weren't there before. */
  async opened(o: Owner, ctx: TenantContext): Promise<void> {
    const cfg = await this.engagement.config();
    const company = await this.engagement.companyOf(ctx.tenantId);
    const p = await this.streaks.profile(o);
    const { day } = localDayHour(new Date(), p.tz);
    const live = [
      ...cfg.challenges.map((c) => ({ c, id: c.id })),
      ...company.challenges.map((c) => ({ c, id: `${ctx.tenantId}-${c.id}` })),
    ].filter((x) => challengeWindow(x.c, day));
    const known = new Set(p.knownChallenges ?? []);
    const fresh = live.filter((x) => !known.has(x.id));
    if (!fresh.length && p.knownChallenges) return;
    await this.db
      .for(o.tenantId)
      .reward_profiles.updateOne(
        { userId: o.userId },
        { $set: { knownChallenges: [...known, ...fresh.map((x) => x.id)].slice(-200) } },
      );
    // The very first time, everything is new: nothing to announce.
    if (!p.knownChallenges || this.people.prefsOf(p).friendNews === 'off') return;
    const { c, id } = fresh[0]!;
    await this.streaks.notify(
      o,
      'reward_new_challenge',
      `newchallenge:${id}`,
      `New challenge: ${c.title} ${c.emoji}`,
      fresh.length > 1 ? `${c.description} And ${fresh.length - 1} more.` : c.description,
      'achievements',
    );
  }

  async sweep(now: Date): Promise<void> {
    await this.sendDigests(now);
    await this.settleDuels(now);
  }

  /** From the middle of the week: people who made it into this week's top 10. */
  async daily(now: Date): Promise<void> {
    const cfg = await this.engagement.config();
    const weekday = now.getUTCDay();
    if (!cfg.boards.enabled || !cfg.boards.everyone || !cfg.social.visible) return;
    if (weekday === 1 || weekday === 2) return;
    const week = periodKey('week', now);
    const flat = await this.redis.zrevrange(`slb:xp:${week}`, 0, 49, 'WITHSCORES');
    const keys = flat.filter((_, i) => i % 2 === 0);
    const cards = await this.people.cards(keys);
    let place = 0;
    for (const [i, k] of keys.entries()) {
      const c = cards.get(k);
      if (!c || c.gone || c.reward?.suspended || !c.outside || c.privateAccount) continue;
      if (c.prefs.visibility !== 'everyone' || c.prefs.leaderboard !== 'everyone') continue;
      if (++place > 10 || Number(flat[i * 2 + 1]) < TOP10_MIN) break;
      if ((await this.redis.set(`stop10:${k}:${week}`, '1', 'EX', 8 * 86_400, 'NX')) !== 'OK')
        continue;
      await this.achieved(c.owner, {
        key: `top10:${week}`,
        type: 'top10',
        title: 'Entered this week’s top 10',
        body: `Number ${place} among everyone on SampConnect this week.`,
        emoji: '🏆',
        color: '#f59e0b',
        major: true,
      });
      if (c.prefs.boardAlerts)
        await this.streaks.notify(
          c.owner,
          'reward_top10',
          `top10:${week}`,
          'You are in this week’s top 10 🏆',
          `Number ${place} among everyone on SampConnect. Keep going!`,
          'achievements',
        );
    }
  }

  // ─── reading the feed ────────────────────────────────────────────────────────

  async feed(ctx: TenantContext, query: unknown): Promise<SpherePage> {
    const q = parse(SphereQuerySchema, query);
    const cfg = await this.on('feed');
    const v = await this.viewer(ctx);
    const base: Filter<AchievementPostDoc>[] = [{ hidden: null, removedAt: null }];
    if (q.category) base.push({ categoryId: q.category });
    if (q.person) {
      const card = await this.visible(ctx, v, q.person);
      base.push({ tenantId: card.owner.tenantId, userId: card.owner.userId });
    }
    const netId = await this.network.id();
    if (q.filter === 'network') {
      const tracked = (
        await this.db
          .for(v.owner.tenantId)
          .achievement_tracks.find({ userId: v.owner.userId })
          .toArray()
      ).map((t) => ownerFrom(t.target).userId);
      const ids = [...new Set([...tracked, ...[...v.connected].slice(-1000)])];
      base.push({
        $or: [
          {
            tenantId: { $in: [netId, v.owner.tenantId] },
            userId: { $in: [...ids, v.owner.userId] },
          },
          ...(v.home ? [{ homeTenantId: v.home }] : []),
        ],
      });
    }
    if (q.filter === 'milestones') base.push({ type: { $in: ['milestone', 'rank', 'points'] } });
    if (q.filter === 'top') {
      const top = await this.streaks.ranked(v, `slb:xp:${periodKey('week')}`, {
        want: 20,
        min: cfg.boards.minScore,
      });
      base.push({ userId: { $in: top.slice(0, 20).map((t) => t.card.owner.userId) } });
    }
    const trending = q.filter === 'trending';
    if (trending) base.push({ heat: { $gt: 0 }, at: { $gte: new Date(Date.now() - 7 * DAY_MS) } });

    const items: AchievementPost[] = [];
    let after = cursorIn(q.before);
    let more = true;
    // Private achievements are skipped, so read on until the page is full.
    for (let round = 0; round < 8 && more && items.length < q.limit; round++) {
      const rows = await this.db.achievements.posts
        .find({
          $and: [
            ...base,
            ...(after
              ? [
                  trending
                    ? {
                        $or: [
                          { heat: { $lt: after.heat } },
                          { heat: after.heat, at: { $lt: after.at } },
                          { heat: after.heat, at: after.at, _id: { $lt: after.id } },
                        ],
                      }
                    : {
                        $or: [{ at: { $lt: after.at } }, { at: after.at, _id: { $lt: after.id } }],
                      },
                ]
              : []),
          ],
        } as Filter<AchievementPostDoc>)
        .sort(trending ? { heat: -1, at: -1, _id: -1 } : { at: -1, _id: -1 })
        .limit(50)
        .toArray();
      more = rows.length === 50;
      const shown = new Map((await this.posts(v, rows, cfg)).map((p) => [p.id, p]));
      for (const r of rows) {
        after = { at: r.at, id: r._id, heat: r.heat };
        const p = shown.get(r._id);
        if (p) items.push(p);
        if (items.length >= q.limit) {
          more ||= r !== rows.at(-1);
          break;
        }
      }
    }
    return { items, next: more && after ? cursorOut(after) : null };
  }

  /** Posts as this viewer may see them; the ones they may not see are left out. */
  private async posts(
    v: Viewer,
    rows: AchievementPostDoc[],
    cfg: EngagementConfig,
  ): Promise<AchievementPost[]> {
    if (!rows.length) return [];
    const teams = [...new Set(rows.map((r) => r.communityId).filter((x): x is string => !!x))];
    const net = await this.network.scoped();
    const [cards, mine, communities, memberOf] = await Promise.all([
      this.people.cards(rows.map(ownerKey)),
      this.db
        .for(v.owner.tenantId)
        .achievement_reactions.find({
          userId: v.owner.userId,
          postId: { $in: rows.map((r) => r._id) },
        })
        .toArray(),
      teams.length
        ? net.communities
            .find(
              { _id: { $in: teams } },
              { projection: { name: 1, visibility: 1, suspendedAt: 1 } },
            )
            .toArray()
        : [],
      teams.length
        ? net.community_members
            .find({ communityId: { $in: teams }, userId: v.owner.userId, status: 'active' })
            .toArray()
        : [],
    ]);
    const my = new Map(mine.map((r) => [r.postId, r.reaction]));
    const community = new Map(communities.map((c) => [c._id, c]));
    const member = new Set(memberOf.map((m) => m.communityId));
    const out: AchievementPost[] = [];
    for (const r of rows) {
      const card = cards.get(ownerKey(r));
      if (!card || !this.people.maySee(v, card)) continue;
      const me = card.key === v.key;
      if (!me && (!card.prefs.feed || card.reward?.suspended)) continue;
      const team = r.communityId ? community.get(r.communityId) : null;
      if (r.communityId && (!team || team.suspendedAt)) continue;
      if (team && team.visibility !== 'public' && !member.has(team._id)) continue;
      const cat = cfg.categories.find((c) => c.id === r.categoryId) ?? null;
      const may = me || this.people.mayInteract(v, card);
      const counts = ACHIEVEMENT_REACTIONS.map((x) => ({
        id: x.id,
        count: r.counts[x.id] ?? 0,
      })).filter((x) => x.count > 0);
      out.push({
        id: r._id,
        type: r.type,
        person: this.people.person(v, card),
        team: team?.name ?? null,
        title: r.title,
        body: r.body,
        emoji: r.emoji,
        color: r.color,
        category: cat && catOut(cat),
        days: r.days,
        points: r.points,
        badge: card.prefs.showBadges || me ? r.badge : null,
        at: r.at.toISOString(),
        streakNow: card.streak.current,
        reactions: counts.sort((a, b) => b.count - a.count),
        reactionCount: counts.reduce((n, x) => n + x.count, 0),
        commentCount: r.comments,
        myReaction: my.get(r._id) ?? null,
        can: {
          react: !me && may && cfg.social.reactions,
          comment: may && cfg.social.comments,
          remove: me,
          report: !me,
        },
      });
    }
    return out;
  }

  private async load(
    v: Viewer,
    id: string,
    cfg: EngagementConfig,
  ): Promise<{ doc: AchievementPostDoc; post: AchievementPost }> {
    const doc = isId(id)
      ? await this.db.achievements.posts.findOne({ _id: id, hidden: null, removedAt: null })
      : null;
    const [post] = doc ? await this.posts(v, [doc], cfg) : [];
    if (!doc || !post) throw notFound('Achievement');
    return { doc, post };
  }

  async post(ctx: TenantContext, id: string): Promise<AchievementPost> {
    const cfg = await this.on('feed');
    return (await this.load(await this.viewer(ctx), id, cfg)).post;
  }

  /** Take your own achievement off StreakSphere. The achievement itself stays yours. */
  async remove(ctx: TenantContext, id: string) {
    const v = await this.viewer(ctx);
    const res = isId(id)
      ? await this.db
          .for(v.owner.tenantId)
          .achievement_posts.updateOne(
            { _id: id, userId: v.owner.userId, removedAt: null },
            { $set: { removedAt: new Date() } },
          )
      : null;
    if (res?.modifiedCount !== 1) throw notFound('Achievement');
    return { ok: true };
  }

  // ─── reactions and comments ─────────────────────────────────────────────────

  async react(ctx: TenantContext, id: string, body: unknown): Promise<AchievementPost> {
    const { reaction } = parse(ReactAchievementSchema, body);
    const cfg = await this.on('reactions');
    const v = await this.viewer(ctx);
    const { doc, post } = await this.load(v, id, cfg);
    if (!post.can.react) throw forbidden('You can’t react to this achievement');
    await this.rateLimit.consume('post_engage', v.owner.userId);
    const before = await this.db
      .for(v.owner.tenantId)
      .achievement_reactions.findOneAndUpdate(
        { postId: id, userId: v.owner.userId },
        { $set: { reaction, at: new Date() } },
        { upsert: true, returnDocument: 'before' },
      );
    if (before?.reaction !== reaction) {
      await this.count(id, reaction, before?.reaction ?? null);
      if (!before) await this.tellOwner(doc, v, 'reward_reaction', reaction);
    }
    return this.post(ctx, id);
  }

  async unreact(ctx: TenantContext, id: string): Promise<AchievementPost> {
    const v = await this.viewer(ctx);
    if (!isId(id)) throw notFound('Achievement');
    const mine = await this.db
      .for(v.owner.tenantId)
      .achievement_reactions.findOne({ postId: id, userId: v.owner.userId });
    if (mine) {
      const res = await this.db.achievements.reactions.deleteOne({
        _id: mine._id,
        reaction: mine.reaction,
      });
      if (res.deletedCount) await this.count(id, null, mine.reaction);
    }
    return this.post(ctx, id);
  }

  private async count(
    id: string,
    add: AchievementReaction | null,
    drop: AchievementReaction | null,
  ) {
    const inc: Record<string, number> = {};
    if (add) inc[`counts.${add}`] = 1;
    if (drop) inc[`counts.${drop}`] = -1;
    const heat = (add ? 1 : 0) - (drop ? 1 : 0);
    if (heat) inc.heat = heat;
    await this.db.achievements.posts.updateOne({ _id: id }, { $inc: inc } as never);
  }

  /** One notification per achievement for all its reactions, with the latest person on top. */
  private async tellOwner(
    post: AchievementPostDoc,
    v: Viewer,
    kind: 'reward_reaction' | 'reward_comment',
    what: string,
    commentId?: string,
  ) {
    const to = ownerKey(post);
    if (to === v.key) return;
    const me = await this.people.card(v.owner);
    if (!me) return;
    const subject =
      kind === 'reward_reaction' ? `post:${post._id}.reactions` : `post:${post._id}.${commentId}`;
    const t = this.db.for(post.tenantId);
    if (kind === 'reward_reaction')
      await t.notifications.deleteMany({ userId: post.userId, messageId: subject });
    const r = ACHIEVEMENT_REACTIONS.find((x) => x.id === what);
    const text = r ? `${r.emoji} ${r.label}: ${post.title}` : what;
    await this.notifications.notifyNetwork(
      post.tenantId,
      post.userId,
      kind,
      await this.people.asSeenBy(me, post),
      subject,
      text,
      r ? `${r.emoji} ${r.label} for your achievement` : `Commented: ${what}`.slice(0, 140),
    );
  }

  async reactions(
    ctx: TenantContext,
    id: string,
  ): Promise<{ person: AchievementPerson; reaction: AchievementReaction }[]> {
    const cfg = await this.on('feed');
    const v = await this.viewer(ctx);
    await this.load(v, id, cfg);
    const rows = await this.db.achievements.reactions
      .find({ postId: id })
      .sort({ at: -1 })
      .limit(100)
      .toArray();
    const cards = await this.people.cards(rows.map(ownerKey));
    return rows.flatMap((r) => {
      const c = cards.get(ownerKey(r));
      return c && !this.away(v, c)
        ? [{ person: this.people.person(v, c), reaction: r.reaction }]
        : [];
    });
  }

  /** Blocked either way, or their account is gone: not shown among reactions and comments. */
  private away(v: Viewer, c: PersonCard) {
    return this.people.facts(v, c).blocked && v.key !== c.key;
  }

  async comments(ctx: TenantContext, id: string): Promise<AchievementComment[]> {
    const cfg = await this.on('feed');
    const v = await this.viewer(ctx);
    const { doc } = await this.load(v, id, cfg);
    const rows = await this.db.achievements.comments
      .find({ postId: id, hidden: null })
      .sort({ at: -1 })
      .limit(100)
      .toArray();
    return this.commentsOut(v, doc, rows.reverse());
  }

  private async commentsOut(v: Viewer, post: AchievementPostDoc, rows: AchievementCommentDoc[]) {
    const cards = await this.people.cards(rows.map(ownerKey));
    return rows.flatMap((r): AchievementComment[] => {
      const c = cards.get(ownerKey(r));
      if (!c || this.away(v, c)) return [];
      return [
        {
          id: r._id,
          person: this.people.person(v, c),
          text: r.text,
          at: r.at.toISOString(),
          canDelete: c.key === v.key || ownerKey(post) === v.key,
        },
      ];
    });
  }

  async comment(ctx: TenantContext, id: string, body: unknown): Promise<AchievementComment> {
    const req = parse(CommentAchievementSchema, body);
    const cfg = await this.on('comments');
    const v = await this.viewer(ctx);
    const { doc, post } = await this.load(v, id, cfg);
    if (!post.can.comment) throw forbidden('You can’t comment on this achievement');
    const t = this.db.for(v.owner.tenantId);
    const mine = { userId: v.owner.userId, clientId: req.clientId };
    let row = await t.achievement_comments.findOne(mine);
    if (!row) {
      await this.rateLimit.consume('achievement_comment', v.owner.userId);
      await this.safety.check(ctx, { surface: 'comment', texts: [req.text] });
      try {
        row = await t.achievement_comments.insertOne({
          ...mine,
          postId: id,
          text: req.text,
          hidden: null,
          at: new Date(),
        });
        await this.db.achievements.posts.updateOne(
          { _id: id },
          { $inc: { comments: 1, heat: HEAT_COMMENT } },
        );
        await this.tellOwner(doc, v, 'reward_comment', req.text, row._id);
      } catch (e) {
        // The same comment sent twice at once: the first one counts.
        if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        row = await t.achievement_comments.findOne(mine);
      }
    }
    if (row?.postId !== id) throw new AppError('CONFLICT', 'Duplicate comment id');
    return (await this.commentsOut(v, doc, [row]))[0]!;
  }

  /** Your own comment, or any comment on your achievement. */
  async removeComment(ctx: TenantContext, id: string) {
    const v = await this.viewer(ctx);
    const c = isId(id) ? await this.db.achievements.comments.findOne({ _id: id }) : null;
    const post = c && (await this.db.achievements.posts.findOne({ _id: c.postId }));
    if (!c || !post || (ownerKey(c) !== v.key && ownerKey(post) !== v.key))
      throw notFound('Comment');
    await this.dropComment(c);
    return { ok: true };
  }

  private async dropComment(c: AchievementCommentDoc) {
    const res = await this.db.achievements.comments.deleteOne({ _id: c._id });
    if (res.deletedCount === 1 && !c.hidden)
      await this.db.achievements.posts.updateOne(
        { _id: c.postId },
        { $inc: { comments: -1, heat: -HEAT_COMMENT } },
      );
  }

  async report(ctx: TenantContext, target: 'post' | 'comment', id: string, body: unknown) {
    const req = parse(ReportAchievementSchema, body);
    const cfg = await this.on('feed');
    const v = await this.viewer(ctx);
    const comment =
      target === 'comment' && isId(id)
        ? await this.db.achievements.comments.findOne({ _id: id, hidden: null })
        : null;
    if (target === 'comment' && !comment) throw notFound('Comment');
    const { doc } = await this.load(v, comment?.postId ?? id, cfg);
    if (ownerKey(comment ?? doc) === v.key) throw forbidden('This one is your own');
    await this.rateLimit.consume('achievement_report', v.owner.userId);
    await this.db.for(v.owner.tenantId).achievement_reports.updateOne(
      { target, targetId: id, userId: v.owner.userId },
      {
        $set: { reason: req.reason, note: req.note ?? null },
        $setOnInsert: { status: 'open', at: new Date() },
      },
      { upsert: true },
    );
    this.realtime.toPlatform('platform:changed', { area: 'engagement' });
    return { ok: true };
  }

  // ─── achievement profiles and comparing ─────────────────────────────────────

  private async facts(c: PersonCard, cfg: EngagementConfig) {
    const t = this.db.for(c.owner.tenantId);
    const tz = c.reward?.tz ?? 'UTC';
    const today = localDayHour(new Date(), tz).day;
    const yearAgo = addDays(today, -364);
    const [streaks, days, milestones] = await Promise.all([
      t.streaks.find({ userId: c.owner.userId }).toArray(),
      t.activity_days
        .find(
          { userId: c.owner.userId, day: { $gte: yearAgo } },
          { projection: { day: 1, xp: 1, counts: 1 } },
        )
        .toArray(),
      t.streak_events.countDocuments({
        userId: c.owner.userId,
        type: { $in: ['milestone', 'rank'] },
      }),
    ]);
    // Streaks somebody switched off are theirs alone.
    const shown = streaks
      .filter((d) => d.kind === OVERALL || !c.prefs.off.includes(d.kind as StreakKind))
      .map((d) => ({ d, now: this.people.live(d, c.reward).current }));
    const active = days.filter((d) => finishedActivities(cfg, d.counts) >= cfg.overallNeeds);
    const recent = active.filter((d) => d.day > addDays(today, -30)).length;
    const from: Record<AchievementPeriod['period'], string> = {
      day: today,
      week: weekOf(today),
      month: `${today.slice(0, 7)}-01`,
      year: yearAgo,
    };
    const periods = (['day', 'week', 'month', 'year'] as const).map((period) => ({
      period,
      points: days.reduce((n, d) => n + (d.day >= from[period] ? d.xp : 0), 0),
      activeDays: active.filter((d) => d.day >= from[period]).length,
    }));
    const stats: AchievementStats = {
      ...c.streak,
      activeStreaks: shown.filter((s) => s.now > 0).length,
      streaksBuilt: shown.reduce(
        (n, s) => n + s.d.completedRuns + (s.d.current >= 3 && s.now > 0 ? 1 : 0),
        0,
      ),
      points: c.reward?.xp ?? 0,
      level: c.reward?.level ?? 1,
      badges: c.prefs.showBadges ? (c.reward?.badges.length ?? 0) : 0,
      milestones,
      consistency: consistencyScore(recent),
    };
    return { today, shown, days, periods, stats };
  }

  private categoryRuns(
    cfg: EngagementConfig,
    shown: { d: StreakDoc; now: number }[],
  ): { c: AchievementCategory; current: number; longest: number }[] {
    return cfg.categories
      .filter((c) => c.enabled)
      .map((c) => {
        const of = shown.filter((s) => c.sources.includes(s.d.kind));
        return {
          c,
          current: Math.max(0, ...of.map((s) => s.now)),
          longest: Math.max(0, ...of.map((s) => s.d.longest)),
        };
      });
  }

  async profile(ctx: TenantContext, id: string): Promise<AchievementProfile> {
    const cfg = await this.engagement.config();
    const v = await this.viewer(ctx);
    const card = await this.people.card(await this.streaks.resolve(ctx, v.owner, id));
    // Blocked or gone looks exactly like somebody who doesn't exist.
    if (!card || this.away(v, card)) throw notFound('Person');
    if (!isMaskId(id)) v.named.add(card.key);
    const person = this.people.person(v, card);
    const no = { react: false, duel: false, compare: false, track: false };
    if (!this.people.maySee(v, card))
      return {
        person,
        visible: false,
        stats: null,
        tier: null,
        rank: null,
        levelProgress: null,
        categories: [],
        periods: [],
        showcase: [],
        recent: [],
        challenges: [],
        history: [],
        heat: [],
        can: no,
        tracking: false,
        trackers: 0,
      };
    const me = v.key === card.key;
    const o = card.owner;
    const t = this.db.for(o.tenantId);
    const f = await this.facts(card, cfg);
    const platform = cfg.challenges
      .map((c) => ({ c, win: challengeWindow(c, f.today) }))
      .filter((x) => !!x.win);
    const [events, running, tracking, trackers] = await Promise.all([
      t.streak_events
        .find(
          { userId: o.userId, type: { $in: ['milestone', 'rank'] } },
          { sort: { at: -1 }, limit: 20 },
        )
        .toArray(),
      t.streak_challenges
        .find({
          userId: o.userId,
          challengeId: { $in: platform.map((x) => x.c.id) },
          completedAt: null,
          progress: { $gt: 0 },
        })
        .toArray(),
      this.db
        .for(v.owner.tenantId)
        .achievement_tracks.findOne({ userId: v.owner.userId, target: card.key }),
      this.db.achievements.tracks.countDocuments({ target: card.key }),
    ]);
    const badges =
      card.reward && (card.prefs.showBadges || me) ? this.streaks.badgesOf(card.reward) : [];
    const may = this.people.mayInteract(v, card);
    const xp = new Map(f.days.map((d) => [d.day, d.xp]));
    const s = cfg.social;
    const level = f.stats.level;
    return {
      person,
      visible: true,
      stats: f.stats,
      tier: tierFor(level, cfg.levels),
      rank: rankFor(cfg.ranks, card.streak.longest),
      levelProgress: {
        from: xpForLevel(level),
        to: xpForLevel(level + 1) > xpForLevel(level) ? xpForLevel(level + 1) : null,
      },
      categories: this.categoryRuns(cfg, f.shown).map(({ c, current, longest }) => ({
        ...catOut(c),
        area: c.area,
        current,
        longest,
        badgeDays: c.badgeDays,
        earnedAt: badges.find((b) => b.id === `cat-${c.id}`)?.earnedAt ?? null,
      })),
      periods: f.periods,
      showcase: showcaseOf<EarnedBadge>(badges, card.prefs.showcase, 6),
      recent: badges.slice(0, 6),
      challenges: platform.flatMap(({ c, win }) => {
        const row = running.find((r) => r.challengeId === c.id && r.round === win!.key);
        return row
          ? [
              {
                id: c.id,
                title: c.title,
                emoji: c.emoji,
                color: c.color,
                pct: Math.min(100, Math.round((row.progress / Math.max(1, row.goal)) * 100)),
              },
            ]
          : [];
      }),
      history: events
        .filter((e) => e.streak === OVERALL || !card.prefs.off.includes(e.streak as StreakKind))
        .map((e) => {
          const i = streakInfo(e.streak);
          const rank = e.type === 'rank' ? cfg.ranks.find((r) => r.days === e.length) : null;
          return {
            id: e._id,
            title: rank
              ? `${rank.title}: ${e.length} days in a row`
              : `${e.length}-day ${streakName(i.title)}`,
            emoji: rank?.emoji ?? i.emoji,
            color: rank?.color ?? i.color,
            at: e.at.toISOString(),
          };
        }),
      heat: Array.from({ length: HEAT_DAYS }, (_, i) => {
        const day = addDays(f.today, i - HEAT_DAYS + 1);
        const n = xp.get(day);
        return { day, level: n === undefined ? 0 : n < 20 ? 1 : n < 60 ? 2 : n < 120 ? 3 : 4 };
      }),
      can: me
        ? no
        : {
            react: may && s.reactions,
            duel: may && s.duels,
            compare: s.compare,
            track: s.tracking,
          },
      tracking: !!tracking,
      trackers,
    };
  }

  /** You and someone else, counted by exactly the same rules from the same records. */
  async compare(ctx: TenantContext, id: string): Promise<AchievementCompare> {
    const cfg = await this.on('compare');
    const v = await this.viewer(ctx);
    const them = await this.visible(ctx, v, id);
    await this.streaks.profile(v.owner);
    const me = await this.people.card(v.owner);
    if (!me) throw notFound('Person');
    if (me.key === them.key) throw new AppError('CONFLICT', 'Pick someone else to compare with');
    const [a, b] = await Promise.all([this.facts(me, cfg), this.facts(them, cfg)]);
    const [ca, cb] = [this.categoryRuns(cfg, a.shown), this.categoryRuns(cfg, b.shown)];
    return {
      me: { person: this.people.person(v, me), stats: a.stats },
      them: { person: this.people.person(v, them), stats: b.stats },
      periods: a.periods.map((p, i) => ({ period: p.period, me: p, them: b.periods[i]! })),
      categories: ca.map((x, i) => ({ ...catOut(x.c), me: x.longest, them: cb[i]!.longest })),
    };
  }

  async track(ctx: TenantContext, id: string, on: boolean) {
    const v = await this.viewer(ctx);
    const t = this.db.for(v.owner.tenantId);
    if (!on) {
      // Also possible after they became private.
      const target = ownerKey(await this.streaks.resolve(ctx, v.owner, id));
      await t.achievement_tracks.deleteMany({ userId: v.owner.userId, target });
      return { tracking: false };
    }
    await this.on('tracking');
    const card = await this.visible(ctx, v, id);
    if (card.key === v.key) throw new AppError('CONFLICT', 'That is you');
    if ((await t.achievement_tracks.countDocuments({ userId: v.owner.userId })) >= MAX_TRACKED)
      throw new AppError('CONFLICT', `You can track up to ${MAX_TRACKED} people`);
    await this.rateLimit.consume('post_engage', v.owner.userId);
    await t.achievement_tracks.updateOne(
      { userId: v.owner.userId, target: card.key },
      { $setOnInsert: { at: new Date() } },
      { upsert: true },
    );
    return { tracking: true };
  }

  // ─── discovery ───────────────────────────────────────────────────────────────

  /** Headlines on top of StreakSphere, from the same boards everybody can open. */
  async highlights(ctx: TenantContext): Promise<SphereHighlights> {
    const cfg = await this.engagement.config();
    const out: SphereHighlights = { highlights: [], latest: null, champions: [] };
    if (!cfg.social.visible) return out;
    const v = await this.viewer(ctx);
    if (cfg.boards.enabled && cfg.boards.everyone) {
      const month = periodKey('month');
      const cats = cfg.categories.filter((c) => c.enabled);
      const keys = [
        'slb:streak:all',
        `slb:consistent:${month}`,
        'slb:badges:all',
        ...(await Promise.all(cats.map((c) => this.streaks.categoryBoard(c, 'month')))),
      ];
      const m = this.redis.multi();
      for (const k of keys) m.zrevrange(k, 0, 24, 'WITHSCORES');
      const res = (await m.exec()) ?? [];
      const boards = res.map(([, flat]) => {
        const list = (flat ?? []) as string[];
        return list.flatMap((k, i) => (i % 2 ? [] : [{ k, score: Number(list[i + 1]) }]));
      });
      const cards = await this.people.cards(boards.flat().map((x) => x.k));
      const best = (i: number) => {
        for (const x of boards[i] ?? []) {
          const c = cards.get(x.k);
          if (c && x.score >= Math.max(1, cfg.boards.minScore) && this.people.listed(v, c, true))
            return { person: this.people.person(v, c), value: x.score };
        }
        return null;
      };
      const head: [SphereHighlight['id'], string, string, string][] = [
        ['streak', 'Highest streak', '🔥', 'days'],
        ['consistent', 'Most consistent this month', '🎯', 'active days'],
        ['badges', 'Most badges', '🏅', 'badges'],
      ];
      head.forEach(([id, title, emoji, unit], i) => {
        const b = best(i);
        if (b)
          out.highlights.push({
            id,
            title,
            emoji,
            unit: b.value === 1 ? unit.replace(/s$/, '') : unit,
            ...b,
          });
      });
      cats.forEach((c, i) => {
        const b = best(i + head.length);
        if (b) out.champions.push({ category: catOut(c), ...b });
      });
    }
    if (!cfg.social.feed) return out;
    const [hot] = (await this.feed(ctx, { filter: 'trending', limit: 1 })).items;
    if (hot)
      out.highlights.push({
        id: 'trending',
        title: 'Trending now',
        emoji: '📈',
        person: hot.person,
        value: hot.reactionCount + hot.commentCount,
        unit: hot.reactionCount + hot.commentCount === 1 ? 'cheer' : 'cheers',
      });
    const major = await this.db.achievements.posts
      .find({
        major: true,
        hidden: null,
        removedAt: null,
        at: { $gte: new Date(Date.now() - 30 * DAY_MS) },
      })
      .sort({ at: -1 })
      .limit(20)
      .toArray();
    out.latest = (await this.posts(v, major, cfg)).find((p) => !p.person.me) ?? null;
    return out;
  }

  /** People active this month in the same categories as you. */
  async similar(ctx: TenantContext): Promise<SimilarPerson[]> {
    const cfg = await this.engagement.config();
    if (!cfg.social.visible || !cfg.boards.enabled || !cfg.boards.everyone) return [];
    const v = await this.viewer(ctx);
    const cats = cfg.categories.filter((c) => c.enabled && !c.sources.includes(OVERALL));
    const keys = await Promise.all(cats.map((c) => this.streaks.categoryBoard(c, 'month')));
    if (!keys.length) return [];
    const m = this.redis.multi();
    for (const k of keys) m.zscore(k, v.key).zrevrange(k, 0, 59);
    const res = (await m.exec()) ?? [];
    const shared = new Map<string, AchievementCategory[]>();
    cats.forEach((c, i) => {
      if (!Number(res[i * 2]?.[1] ?? 0)) return;
      for (const k of (res[i * 2 + 1]?.[1] ?? []) as string[])
        if (k !== v.key) shared.set(k, [...(shared.get(k) ?? []), c]);
    });
    const best = [...shared].sort((a, b) => b[1].length - a[1].length).slice(0, 80);
    const cards = await this.people.cards(best.map(([k]) => k));
    return best
      .flatMap(([k, list]): SimilarPerson[] => {
        const c = cards.get(k);
        if (!c || !this.people.listed(v, c, true)) return [];
        return [
          {
            person: this.people.person(v, c),
            current: c.streak.current,
            level: c.reward?.level ?? 1,
            shared: list.map((x) => ({ id: x.id, label: x.label, emoji: x.emoji })),
          },
        ];
      })
      .slice(0, 12);
  }

  /** Who else is on a community challenge this round. */
  async challengePeople(ctx: TenantContext, id: string): Promise<ChallengePeople> {
    const cfg = await this.engagement.config();
    const v = await this.viewer(ctx);
    // A company's own challenge has the company's id in front; only its members see it.
    const [org, own] = /^[a-f0-9]{24}-/.test(id) ? [id.slice(0, 24), id.slice(25)] : [null, id];
    if (org && org !== v.home) throw notFound('Challenge');
    const list = org ? (await this.engagement.companyOf(org)).challenges : cfg.challenges;
    const c = list.find((x) => x.id === own);
    const day = localDayHour(new Date(), (await this.streaks.profile(v.owner)).tz).day;
    const win = c && challengeWindow(c, day);
    if (!c || !win) throw notFound('Challenge');
    const at = { challengeId: id, round: win.key, progress: { $gt: 0 } };
    const due = this.db.streaksDue.streak_challenges;
    const [joined, completed, rows] = await Promise.all([
      due.countDocuments(at),
      due.countDocuments({ ...at, completedAt: { $type: 'date' } }),
      due.find(at).sort({ progress: -1 }).limit(100).toArray(),
    ]);
    const cards = await this.people.cards(rows.map(ownerKey));
    return {
      id,
      joined,
      completed,
      people: rows
        .flatMap((r) => {
          const p = cards.get(ownerKey(r));
          if (!p || !this.people.listed(v, p, !org)) return [];
          return [
            {
              person: this.people.person(v, p),
              progress: r.progress,
              pct: Math.min(100, Math.round((r.progress / Math.max(1, r.goal)) * 100)),
              done: !!r.completedAt,
            },
          ];
        })
        .slice(0, 20),
    };
  }

  // ─── challenges between two people ──────────────────────────────────────────

  private duelStreaks(cfg: EngagementConfig, id: StreakId) {
    return id === OVERALL || cfg.activities[id].enabled;
  }

  async createDuel(ctx: TenantContext, body: unknown): Promise<StreakDuel> {
    const req = parse(CreateDuelSchema, body);
    const cfg = await this.on('duels');
    const v = await this.viewer(ctx);
    if (!this.duelStreaks(cfg, req.streak)) throw notFound('Streak');
    const them = await this.visible(ctx, v, req.userId);
    if (!this.people.mayInteract(v, them))
      throw forbidden(`${this.people.person(v, them).name} doesn’t take challenges from you`);
    const open = { status: { $in: ['pending', 'active'] as AchievementDuelDoc['status'][] } };
    const duels = this.db.achievements.duels;
    if (await duels.findOne({ people: { $all: [v.key, them.key] }, ...open }))
      throw new AppError(
        'CONFLICT',
        `You already have a challenge with ${this.people.person(v, them).name}`,
      );
    if ((await duels.countDocuments({ people: v.key, ...open })) >= MAX_OPEN_DUELS)
      throw new AppError('CONFLICT', `Finish one of your ${MAX_OPEN_DUELS} challenges first`);
    await this.rateLimit.consume('streak_duel', v.owner.userId);
    const d = await this.db.for(v.owner.tenantId).achievement_duels.insertOne({
      userId: v.owner.userId,
      people: [v.key, them.key],
      streak: req.streak,
      days: req.days,
      status: 'pending',
      start: null,
      end: null,
      done: null,
      createdAt: new Date(),
      dueAt: new Date(Date.now() + DUEL_ANSWER_DAYS * DAY_MS),
    });
    await this.tellDuel(
      d,
      v.key,
      `Challenges you: keep a ${streakName(streakInfo(d.streak).title)} for ${d.days} days ⚔️`,
    );
    return (await this.duelsOut(v, [d], cfg))[0]!;
  }

  /** Tell the other one of the two. */
  private async tellDuel(d: AchievementDuelDoc, from: string, text: string) {
    const to = ownerFrom(d.people.find((k) => k !== from)!);
    const by = await this.people.card(ownerFrom(from));
    if (!by) return;
    const subject = `duel:${d._id}`;
    await this.db
      .for(to.tenantId)
      .notifications.deleteMany({ userId: to.userId, messageId: subject });
    await this.notifications.notifyNetwork(
      to.tenantId,
      to.userId,
      'streak_duel',
      await this.people.asSeenBy(by, to),
      subject,
      text,
      text,
    );
    await this.streaks.ping(to);
  }

  async duels(ctx: TenantContext): Promise<StreakDuel[]> {
    const cfg = await this.engagement.config();
    const v = await this.viewer(ctx);
    const rows = await this.db.achievements.duels
      .find({ people: v.key })
      .sort({ createdAt: -1 })
      .limit(40)
      .toArray();
    return this.duelsOut(v, rows, cfg);
  }

  async answerDuel(ctx: TenantContext, id: string, answer: string): Promise<StreakDuel> {
    const to = { accept: 'active', decline: 'declined', cancel: 'cancelled' }[answer] as
      'active' | 'declined' | 'cancelled' | undefined;
    if (!to || !isId(id)) throw notFound('Challenge');
    const cfg = to === 'active' ? await this.on('duels') : await this.engagement.config();
    const v = await this.viewer(ctx);
    const d = await this.db.achievements.duels.findOne({ _id: id, people: v.key });
    if (!d) throw notFound('Challenge');
    const mine = d.people[0] === v.key;
    // The challenged person answers; either of them can stop it.
    if (to !== 'cancelled' && mine) throw forbidden('They have to answer this one');
    const from = to === 'cancelled' ? ['pending', 'active'] : ['pending'];
    let set: Partial<AchievementDuelDoc> = { status: to, dueAt: null };
    if (to === 'active') {
      // Tomorrow, so both get the same number of whole days.
      const tz = (await this.streaks.profile(v.owner)).tz;
      const start = addDays(localDayHour(new Date(), tz).day, 1);
      const end = addDays(start, d.days - 1);
      set = { status: to, start, end, dueAt: endOf(end) };
    }
    const res = await this.db.achievements.duels.findOneAndUpdate(
      { _id: id, status: { $in: from as AchievementDuelDoc['status'][] } },
      { $set: set },
      { returnDocument: 'after' },
    );
    if (!res) throw new AppError('CONFLICT', 'This challenge is already over');
    if (to === 'active')
      await this.tellDuel(res, v.key, 'Accepted your challenge. It starts tomorrow! ⚔️');
    if (to === 'cancelled') await this.tellDuel(res, v.key, 'Ended your streak challenge');
    if (to === 'declined') await this.tellDuel(res, v.key, 'Can’t take your challenge this time');
    return (await this.duelsOut(v, [res], cfg))[0]!;
  }

  /** The verified days of both, from the same daily records and the same rule. */
  private async duelDays(
    d: AchievementDuelDoc,
    cfg: EngagementConfig,
  ): Promise<[string[], string[]]> {
    if (d.done) return d.done;
    if (!d.start || !d.end) return [[], []];
    const of = async (k: string) => {
      const o = ownerFrom(k);
      const rows = await this.db
        .for(o.tenantId)
        .activity_days.find(
          { userId: o.userId, day: { $gte: d.start!, $lte: d.end! } },
          { projection: { day: 1, counts: 1 } },
        )
        .toArray();
      return rows
        .filter((r) =>
          d.streak === OVERALL
            ? finishedActivities(cfg, r.counts) >= cfg.overallNeeds
            : ((r.counts as Record<string, number>)[d.streak] ?? 0) >=
              cfg.activities[d.streak].perDay,
        )
        .map((r) => r.day)
        .sort();
    };
    return Promise.all([of(d.people[0]), of(d.people[1])]);
  }

  private async duelsOut(
    v: Viewer,
    rows: AchievementDuelDoc[],
    cfg: EngagementConfig,
  ): Promise<StreakDuel[]> {
    const cards = await this.people.cards(rows.flatMap((d) => d.people));
    const out = await Promise.all(
      rows.map(async (d): Promise<StreakDuel | null> => {
        const i = d.people[0] === v.key ? 0 : 1;
        const [me, them] = [cards.get(d.people[i]!), cards.get(d.people[1 - i]!)];
        if (!me || !them || this.away(v, them)) return null;
        const days = await this.duelDays(d, cfg);
        const info = streakInfo(d.streak);
        return {
          id: d._id,
          status: d.status,
          streak: d.streak,
          title: info.title,
          emoji: info.emoji,
          days: d.days,
          mine: i === 0,
          start: d.start,
          end: d.end,
          me: { person: this.people.person(v, me), days: days[i]! },
          them: { person: this.people.person(v, them), days: days[1 - i]! },
          result:
            d.status === 'done' ? duelResult(days[i]!.length, days[1 - i]!.length, d.days) : null,
          createdAt: d.createdAt.toISOString(),
        };
      }),
    );
    return out.filter((d) => d !== null);
  }

  /** Challenges nobody answered expire; finished ones are counted and both are told. */
  private async settleDuels(now: Date) {
    const cfg = this.engagement.current();
    const duels = this.db.achievements.duels;
    const due = await duels
      .find({ dueAt: { $type: 'date', $lte: now } } as Filter<AchievementDuelDoc>)
      .limit(200)
      .toArray();
    for (const d of due) {
      if (d.status !== 'active') {
        await duels.updateOne(
          { _id: d._id, status: 'pending' },
          { $set: { status: 'expired', dueAt: null } },
        );
        continue;
      }
      const done = await this.duelDays(d, cfg);
      const res = await duels.updateOne(
        { _id: d._id, status: 'active' },
        { $set: { status: 'done', done, dueAt: null } },
      );
      if (res.modifiedCount !== 1) continue;
      const name = streakName(streakInfo(d.streak).title);
      for (const i of [0, 1] as const) {
        const o = ownerFrom(d.people[i]);
        const [mine, theirs] = [done[i].length, done[1 - i]!.length];
        const r = duelResult(mine, theirs, d.days);
        if (mine >= d.days) {
          await this.streaks.award(o, DUEL_BADGE.id, DUEL_BADGE, true);
          await this.achieved(o, {
            key: `duel:${d._id}`,
            type: 'duel',
            title: `Kept a ${name} for all ${d.days} days of a challenge`,
            body:
              r === 'both' ? 'Both of them made it, every single day.' : 'Not one day was missed.',
            emoji: '⚔️',
            color: '#f97316',
            streak: d.streak,
            days: d.days,
          });
        }
        await this.streaks.notify(
          o,
          'streak_duel',
          `duel:${d._id}`,
          r === 'both'
            ? 'You both made it! 🎉'
            : r === 'won'
              ? 'You won the challenge 🏆'
              : r === 'tie'
                ? 'Your challenge ended in a tie'
                : 'Your challenge is over',
          `${mine} of ${d.days} days for you, ${theirs} for them.`,
          'streaks',
        );
      }
    }
  }

  // ─── moderation (Console) ───────────────────────────────────────────────────

  /** Reported achievements and comments, newest first, with what was reported. */
  async reported(): Promise<AchievementReport[]> {
    const a = this.db.achievements;
    // Waiting ones first, then what was hidden, so a wrong decision can be taken back.
    const newest = (status: 'open' | 'hidden', n: number) =>
      a.reports.find({ status }).sort({ at: -1 }).limit(n).toArray();
    const open = (await Promise.all([newest('open', 200), newest('hidden', 50)])).flat();
    const ids = (t: 'post' | 'comment') =>
      open.filter((r) => r.target === t).map((r) => r.targetId);
    const [posts, comments] = await Promise.all([
      a.posts.find({ _id: { $in: ids('post') } }).toArray(),
      a.comments.find({ _id: { $in: ids('comment') } }).toArray(),
    ]);
    const cards = await this.people.cards([...posts, ...comments].map(ownerKey));
    const out = new Map<string, AchievementReport>();
    for (const r of open) {
      const doc = (r.target === 'post' ? posts : comments).find((d) => d._id === r.targetId);
      const c = doc && cards.get(ownerKey(doc));
      if (!doc || !c) continue;
      const line = { reason: r.reason, note: r.note, at: r.at.toISOString() };
      const have = out.get(r.targetId);
      if (have) have.reports.push(line);
      else
        out.set(r.targetId, {
          id: r.targetId,
          target: r.target,
          person: {
            name: c.name,
            avatarUrl: c.avatarUrl,
            detail: c.handle ? `@${c.handle}` : 'Work account',
          },
          text: 'text' in doc ? doc.text : `${doc.title}. ${doc.body}`,
          reports: [line],
          hidden: !!doc.hidden,
          at: doc.at.toISOString(),
        });
    }
    return [...out.values()];
  }

  async decide(id: string, body: unknown, by: string) {
    const req = parse(DecideAchievementReportSchema, body);
    if (!isId(id)) throw notFound('Report');
    const a = this.db.achievements;
    const hidden = req.action === 'hide' ? { at: new Date(), by } : null;
    if (req.target === 'post') {
      const res = await a.posts.updateOne({ _id: id }, { $set: { hidden } });
      if (!res.matchedCount) throw notFound('Achievement');
    } else {
      const was = await a.comments.findOneAndUpdate(
        { _id: id },
        { $set: { hidden } },
        { returnDocument: 'before' },
      );
      if (!was) throw notFound('Comment');
      const n = Number(!!was.hidden) - Number(!!hidden);
      if (n)
        await a.posts.updateOne(
          { _id: was.postId },
          { $inc: { comments: n, heat: n * HEAT_COMMENT } },
        );
    }
    await a.reports.updateMany(
      { target: req.target, targetId: id, status: { $in: ['open', 'hidden'] } },
      { $set: { status: hidden ? 'hidden' : 'done' } },
    );
    return req;
  }
}

// ─── helpers ──────────────────────────────────────────────────────────────────

const catOut = (c: AchievementCategory) => ({
  id: c.id,
  label: c.label,
  emoji: c.emoji,
  color: c.color,
});

/** A day is over everywhere (and its grace hours with it). */
const endOf = (day: string) =>
  new Date(Date.parse(`${addDays(day, 1)}T00:00:00Z`) + 16 * 3_600_000);

interface Cursor {
  at: Date;
  id: string;
  heat: number;
}
const cursorOut = (c: Cursor) => `${c.at.getTime()}_${c.id}_${c.heat}`;
function cursorIn(s: string | undefined): Cursor | null {
  const m = /^(\d{1,15})_([a-f0-9]{24})_(-?\d{1,9})$/.exec(s ?? '');
  return m ? { at: new Date(Number(m[1])), id: m[2]!, heat: Number(m[3]) } : null;
}
