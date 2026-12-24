import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  ClientInsightBatchSchema,
  ENGAGEMENT_KINDS,
  INSIGHT_DAY_METRICS,
  INSIGHT_SESSION_MINUTES,
  InsightsQuerySchema,
  addDays,
  dayRange,
  isValidZone,
  resolvePeriod,
  startOfDayIn,
  todayIn,
  type InsightAchievement,
  type InsightContent,
  type InsightContentDetail,
  type InsightCount,
  type InsightDay,
  type InsightEventKind,
  type InsightFormatStat,
  type InsightSubjectType,
  type InsightTotals,
  type InsightsDashboard,
  type ResolvedPeriod,
} from '@sampledge/contracts';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { InsightEventDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { countryOf } from './countries.js';

/** What emitters send. `key` makes it idempotent: the same key is stored once. */
export interface InsightEventInput {
  kind: InsightEventKind;
  ownerId: string;
  actorId: string | null;
  subjectType: InsightSubjectType;
  subjectId: string;
  key: string;
  value?: number;
  meta?: InsightEventDoc['meta'];
  at?: Date;
  source?: InsightEventDoc['source'];
}

/** What a feature tells insights about one of its items (posts register one). */
export interface InsightSubjectInfo {
  ownerId: string;
  /** Can this viewer see it (exists, not removed, audience allows, no block either way)? */
  visible: boolean;
  format: string;
  text: string;
  createdAt: Date;
  deleted: boolean;
}

export interface InsightSubjectResolver {
  load(ids: string[], viewerId: string): Promise<Map<string, InsightSubjectInfo>>;
}

const MAX_MS = 8000;
const EMIT_EVERY_MS = 3000;
const SESSION_MS = INSIGHT_SESSION_MINUTES * 60_000;
/** Kinds counted once per person per 30 minutes, whatever key the emitter sends. */
const SESSION_KINDS = new Set<InsightEventKind>([
  'post.impression',
  'post.view',
  'status.view',
  'status.complete',
  'profile.visit',
]);

const FOLLOWER_MILESTONES: [number, InsightAchievement['tier']][] = [
  [1, 'bronze'],
  [10, 'bronze'],
  [50, 'bronze'],
  [100, 'silver'],
  [250, 'silver'],
  [500, 'silver'],
  [1000, 'gold'],
  [2500, 'gold'],
  [5000, 'gold'],
  [10_000, 'platinum'],
  [50_000, 'platinum'],
  [100_000, 'platinum'],
];

export const r1 = (n: number) => Math.round(n * 10) / 10;
export const pct = (a: number, b: number) => (b > 0 ? r1((a / b) * 100) : null);

export type KindSums = Map<string, number>;
export const sum = (m: KindSums, kinds: readonly string[]) =>
  kinds.reduce((t, k) => t + (m.get(k) ?? 0), 0);

export const SHARE_KINDS = ['post.share', 'post.repost', 'post.quote', 'status.share'];
export const REACTION_KINDS = ['post.reaction', 'status.reaction'];
export const COMMENT_KINDS = ['post.comment', 'status.comment'];
export const REPLY_KINDS = ['post.reply', 'status.reply'];

/**
 * Analytics & Insights: records what happens to each person's profile and content, and
 * computes their dashboard from those records (docs/insights.md).
 *
 * - One pipeline: every feature calls `record()`; clients report what only a screen can see
 *   (impressions, views, watch time, link clicks) through `recordClient()`.
 * - Dedupe: every event has a unique key, and impressions, views and visits by the same person
 *   count once per 30 minutes.
 * - Live: the owner's devices get `network:changed { scope: 'insights' }`, at most every 3 s.
 */
@Injectable()
export class InsightsService implements OnModuleDestroy {
  private readonly log = new Logger('Insights');
  private readonly resolvers = new Map<InsightSubjectType, InsightSubjectResolver>();
  private readonly pendingEmit = new Map<string, NodeJS.Timeout>();
  private readonly listeners: ((events: InsightEventInput[]) => void)[] = [];

  /** Other features hear about recorded events (Streaks counts comments and replies). */
  onRecorded(fn: (events: InsightEventInput[]) => void) {
    this.listeners.push(fn);
  }

  private readonly changed: ((ownerId: string) => void)[] = [];
  /** Told (at most every few seconds per owner) that someone's numbers changed: caches drop. */
  onChanged(fn: (ownerId: string) => void) {
    this.changed.push(fn);
  }

  /** Shutting down: drop pending live pings (Redis may already be closed). */
  onModuleDestroy() {
    for (const t of this.pendingEmit.values()) clearTimeout(t);
    this.pendingEmit.clear();
  }

  constructor(
    private readonly network: NetworkTenant,
    private readonly realtime: RealtimePublisher,
  ) {}

  /** Features that own a kind of content register how to look it up (posts, statuses). */
  registerSubject(type: InsightSubjectType, resolver: InsightSubjectResolver) {
    this.resolvers.set(type, resolver);
  }

  /** Remember a post or status so its insights outlive expiry and deletion. */
  async upsertSubject(s: {
    subjectType: 'post' | 'status';
    subjectId: string;
    ownerId: string;
    format: string;
    text: string;
    createdAt: Date;
  }) {
    try {
      const net = await this.network.scoped();
      await net.insight_subjects.updateOne(
        { subjectType: s.subjectType, subjectId: s.subjectId },
        {
          $set: { format: s.format, text: s.text.slice(0, 140) },
          $setOnInsert: {
            subjectType: s.subjectType,
            subjectId: s.subjectId,
            ownerId: s.ownerId,
            createdAt: s.createdAt,
            deletedAt: null,
          },
        },
        { upsert: true },
      );
    } catch (e) {
      this.log.warn(`upsertSubject failed: ${(e as Error).message}`);
    }
  }

  /** The owner deleted it: keep the numbers, forget the words. */
  async markSubjectDeleted(subjectType: 'post' | 'status', subjectId: string) {
    try {
      const net = await this.network.scoped();
      await net.insight_subjects.updateOne(
        { subjectType, subjectId },
        { $set: { deletedAt: new Date(), text: '' } },
      );
      this.ping((await net.insight_subjects.findOne({ subjectType, subjectId }))?.ownerId);
    } catch (e) {
      this.log.warn(`markSubjectDeleted failed: ${(e as Error).message}`);
    }
  }

  /**
   * Store events. Never throws: insights must not break the action that caused them.
   * Returns how many were new.
   */
  async record(input: InsightEventInput | InsightEventInput[]): Promise<number> {
    const list = (Array.isArray(input) ? input : [input]).filter(
      (e) => e.ownerId && e.subjectId && e.key,
    );
    if (!list.length) return 0;
    try {
      const net = await this.network.scoped();
      const docs = list.map((e) => {
        const at = e.at ?? new Date();
        const key = SESSION_KINDS.has(e.kind)
          ? `${e.kind}:${e.subjectId}:${e.actorId ?? e.key}:${Math.floor(at.getTime() / SESSION_MS)}`
          : e.key;
        return {
          ownerId: e.ownerId,
          kind: e.kind,
          subjectType: e.subjectType,
          subjectId: e.subjectId,
          actorId: e.actorId,
          value: e.value ?? 1,
          meta: e.meta ?? null,
          at,
          key,
          source: e.source ?? 'live',
        };
      });
      let inserted = 0;
      try {
        inserted = (await net.insight_events.insertMany(docs, { ordered: false })).length;
      } catch (err) {
        // Duplicate keys are expected (dedupe); count what went in.
        const e = err as {
          code?: number;
          insertedCount?: number;
          result?: { insertedCount?: number };
        };
        if (e.code !== 11000 && !String((err as Error).message).includes('E11000')) throw err;
        inserted = e.insertedCount ?? e.result?.insertedCount ?? 0;
      }
      for (const owner of new Set(docs.map((d) => d.ownerId))) this.ping(owner);
      if (inserted > 0)
        for (const fn of this.listeners) {
          try {
            fn(list);
          } catch {
            // a listener must never break recording
          }
        }
      return inserted;
    } catch (e) {
      this.log.warn(`record failed: ${(e as Error).message}`);
      return 0;
    }
  }

  /** Tell the owner's devices, at most once every few seconds. */
  private ping(ownerId: string | undefined) {
    if (!ownerId || this.pendingEmit.has(ownerId)) return;
    const t = setTimeout(() => {
      this.pendingEmit.delete(ownerId);
      void (async () => {
        const tenantId = await this.network.id();
        for (const fn of this.changed) fn(ownerId);
        const e = { scope: 'insights' as const };
        this.realtime.toUser(tenantId, ownerId, 'network:changed', e);
        // The same person signed in with their linked work account sees it live too.
        const net = await this.network.scoped();
        const p = await net.network_profiles.findOne(
          { userId: ownerId },
          { projection: { homeTenantId: 1, homeUserId: 1 } },
        );
        if (p?.homeTenantId && p.homeUserId)
          this.realtime.toUser(p.homeTenantId, p.homeUserId, 'network:changed', e);
      })().catch(() => undefined);
    }, EMIT_EVERY_MS);
    t.unref?.();
    this.pendingEmit.set(ownerId, t);
  }

  /**
   * Insights belong to the person's SampConnect Network identity. A personal (network)
   * session is that identity; a work session uses the network profile it is linked to,
   * so the same numbers show in both accounts.
   */
  async ownerFor(ctx: TenantContext): Promise<{ net: ScopedDb; ownerId: string }> {
    const net = await this.network.scoped();
    if (await this.network.isNetwork(ctx.tenantId)) return { net, ownerId: ctx.userId };
    const linked = await net.network_profiles.findOne(
      { homeTenantId: ctx.tenantId, homeUserId: ctx.userId },
      { projection: { userId: 1, suspendedAt: 1 } },
    );
    if (!linked || linked.suspendedAt)
      throw new AppError(
        'FORBIDDEN',
        'Join SampConnect Network from your work account to see your insights',
        { reason: 'not_linked' },
      );
    return { net, ownerId: linked.userId };
  }

  /** People blocked either way, and suspended people. */
  private async hiddenFor(net: ScopedDb, meId: string): Promise<Set<string>> {
    const [rows, suspended] = await Promise.all([
      net.network_blocks.find({ $or: [{ userId: meId }, { blockedUserId: meId }] }).toArray(),
      net.network_profiles
        .find({ suspendedAt: { $type: 'date' } } as never, { projection: { userId: 1 } })
        .toArray(),
    ]);
    const out = new Set(rows.map((r) => (r.userId === meId ? r.blockedUserId : r.userId)));
    for (const p of suspended) if (p.userId !== meId) out.add(p.userId);
    return out;
  }

  // ─── client-reported events ───────────────────────────────────────────────

  async recordClient(
    ctx: TenantContext,
    input: unknown,
  ): Promise<{ accepted: number; ignored: number }> {
    const { net, ownerId: meId } = await this.ownerFor(ctx);
    const { events } = parse(ClientInsightBatchSchema, input);
    const now = Date.now();
    const hidden = await this.hiddenFor(net, meId);
    const owners = new Map<string, { ownerId: string; visible: boolean } | null>();

    // Resolve each subject once.
    const byType = new Map<InsightSubjectType, Set<string>>();
    for (const e of events) {
      if (!byType.has(e.subjectType)) byType.set(e.subjectType, new Set());
      byType.get(e.subjectType)!.add(e.subjectId);
    }
    for (const [type, idSet] of byType) {
      const ids = [...idSet];
      if (type === 'profile') {
        const rows = await net.network_profiles
          .find({ userId: { $in: ids } }, { projection: { userId: 1, suspendedAt: 1 } })
          .toArray();
        for (const p of rows)
          owners.set(`profile:${p.userId}`, {
            ownerId: p.userId,
            visible: !hidden.has(p.userId) && !p.suspendedAt,
          });
        continue;
      }
      const resolver = this.resolvers.get(type);
      if (!resolver) continue;
      const found = await resolver.load(ids, meId);
      for (const [id, info] of found)
        owners.set(`${type}:${id}`, {
          ownerId: info.ownerId,
          visible: info.visible && !info.deleted && !hidden.has(info.ownerId),
        });
    }

    const out: InsightEventInput[] = [];
    let ignored = 0;
    for (const e of events) {
      const o = owners.get(`${e.subjectType}:${e.subjectId}`);
      const kindFits =
        (e.kind.startsWith('post.') && e.subjectType === 'post') ||
        (e.kind.startsWith('status.') && e.subjectType === 'status') ||
        (e.kind.startsWith('profile.') && e.subjectType === 'profile');
      // Your own views of your own things don't count.
      if (!o || !o.visible || !kindFits || o.ownerId === meId) {
        ignored++;
        continue;
      }
      const at = e.at ? Date.parse(e.at) : now;
      const clamped = new Date(Math.min(now, Math.max(now - 7 * 86_400_000, at)));
      out.push({
        kind: e.kind,
        ownerId: o.ownerId,
        actorId: meId,
        subjectType: e.subjectType,
        subjectId: e.subjectId,
        key: `c:${meId}:${e.clientEventId}`,
        value: e.kind === 'post.video_watch' ? Math.round(e.value ?? 0) : 1,
        meta: e.link ? { link: e.link, ...(e.network ? { network: e.network } : {}) } : null,
        at: clamped,
        source: 'client',
      });
    }
    const accepted = await this.record(out);
    return { accepted, ignored: ignored + (out.length - accepted) };
  }

  // ─── dashboard ────────────────────────────────────────────────────────────

  query(input: unknown) {
    const q = parse(InsightsQuerySchema, input);
    if (!isValidZone(q.tz)) throw new AppError('VALIDATION_FAILED', 'Unknown time zone');
    let range;
    try {
      range = resolvePeriod(q, todayIn(q.tz));
    } catch (e) {
      throw new AppError('VALIDATION_FAILED', (e as Error).message);
    }
    return { q, range };
  }

  async dashboard(ctx: TenantContext, input: unknown): Promise<InsightsDashboard> {
    const { net, ownerId } = await this.ownerFor(ctx);
    const { q, range } = this.query(input);
    return (await this.compute(net, ownerId, q.tz, range)).dashboard;
  }

  /**
   * The dashboard plus what the hub's sections build on (docs/insights.md): every event kind per
   * day, and all content with activity in the period, not only the top of it.
   */
  async compute(
    net: ScopedDb,
    owner: string,
    tz: string,
    range: ResolvedPeriod,
  ): Promise<{
    dashboard: InsightsDashboard;
    byDay: Map<string, KindSums>;
    content: InsightContent[];
  }> {
    const spanStart = startOfDayIn(range.compareFrom, tz);
    const curStart = startOfDayIn(range.from, tz);
    const end = startOfDayIn(addDays(range.to, 1), tz);
    const opts = { maxTimeMS: MAX_MS };
    const tzDay = { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: tz } };
    const inCur = { $gte: ['$at', curStart] };

    const [facet] = await net.insight_events
      .aggregate<{
        daily: { _id: { d: string; k: string }; v: number }[];
        reactions: { _id: string | null; v: number }[];
        links: { _id: { l: string | null; n: string | null }; v: number }[];
        uniques: { _id: { p: string; c: string }; n: number }[];
        heat: { _id: { w: number; h: number }; n: number }[];
        content: { _id: { s: string; t: string; k: string }; v: number }[];
        contentReach: { _id: string; n: number }[];
        actors: { _id: string; n: number }[];
      }>(
        [
          { $match: { ownerId: owner, at: { $gte: spanStart, $lt: end } } },
          {
            $facet: {
              daily: [{ $group: { _id: { d: tzDay, k: '$kind' }, v: { $sum: '$value' } } }],
              reactions: [
                { $match: { at: { $gte: curStart }, kind: { $in: REACTION_KINDS } } },
                { $group: { _id: '$meta.reaction', v: { $sum: '$value' } } },
              ],
              links: [
                { $match: { at: { $gte: curStart }, kind: 'profile.link_click' } },
                {
                  $group: {
                    _id: { l: '$meta.link', n: '$meta.network' },
                    v: { $sum: '$value' },
                  },
                },
              ],
              uniques: [
                { $match: { actorId: { $ne: null } } },
                {
                  $project: {
                    actorId: 1,
                    p: { $cond: [inCur, 'cur', 'prev'] },
                    c: {
                      $switch: {
                        branches: [
                          { case: { $eq: ['$kind', 'profile.visit'] }, then: ['visitors'] },
                          {
                            case: { $in: ['$kind', ['post.impression', 'post.view']] },
                            then: ['postReach', 'reach'],
                          },
                          {
                            case: { $eq: ['$kind', 'status.view'] },
                            then: ['statusViewers', 'reach'],
                          },
                        ],
                        default: [],
                      },
                    },
                  },
                },
                { $unwind: '$c' },
                { $group: { _id: { p: '$p', c: '$c', a: '$actorId' } } },
                { $group: { _id: { p: '$_id.p', c: '$_id.c' }, n: { $sum: 1 } } },
              ],
              heat: [
                {
                  $match: {
                    at: { $gte: curStart },
                    actorId: { $ne: null },
                    kind: { $nin: ['follower.lost', 'connection.lost', 'profile.impression'] },
                  },
                },
                {
                  $group: {
                    _id: {
                      w: { $dayOfWeek: { date: '$at', timezone: tz } },
                      h: { $hour: { date: '$at', timezone: tz } },
                    },
                    n: { $sum: 1 },
                  },
                },
              ],
              content: [
                { $match: { at: { $gte: curStart }, subjectType: { $in: ['post', 'status'] } } },
                {
                  $group: {
                    _id: { s: '$subjectId', t: '$subjectType', k: '$kind' },
                    v: { $sum: '$value' },
                  },
                },
              ],
              contentReach: [
                {
                  $match: {
                    at: { $gte: curStart },
                    actorId: { $ne: null },
                    kind: { $in: ['post.impression', 'post.view', 'status.view'] },
                  },
                },
                { $group: { _id: { s: '$subjectId', a: '$actorId' } } },
                { $group: { _id: '$_id.s', n: { $sum: 1 } } },
              ],
              actors: [
                {
                  $match: {
                    at: { $gte: curStart },
                    actorId: { $nin: [null, owner] },
                    kind: {
                      $in: [...ENGAGEMENT_KINDS, 'post.view', 'status.view', 'profile.visit'],
                    },
                  },
                },
                { $group: { _id: '$actorId', n: { $sum: 1 } } },
                { $sort: { n: -1 } },
                { $limit: 5000 },
              ],
            },
          },
        ],
        opts,
      )
      .toArray();

    // Followers now, and the net change since the start of the span (to rebuild history).
    const [followersNow, sinceSpan, firstEvent] = await Promise.all([
      net.network_follows.countDocuments({ targetType: 'user', targetId: owner }),
      net.insight_events
        .aggregate<{ _id: string; v: number }>(
          [
            {
              $match: {
                ownerId: owner,
                kind: { $in: ['follower.gained', 'follower.lost'] },
                at: { $gte: spanStart },
              },
            },
            { $group: { _id: '$kind', v: { $sum: '$value' } } },
          ],
          opts,
        )
        .toArray(),
      net.insight_events.findOne({ ownerId: owner }, { sort: { at: 1 }, projection: { at: 1 } }),
    ]);
    const netSince =
      (sinceSpan.find((r) => r._id === 'follower.gained')?.v ?? 0) -
      (sinceSpan.find((r) => r._id === 'follower.lost')?.v ?? 0);

    // Day × kind sums.
    const byDay = new Map<string, KindSums>();
    for (const r of facet!.daily) {
      if (!byDay.has(r._id.d)) byDay.set(r._id.d, new Map());
      byDay.get(r._id.d)!.set(r._id.k, r.v);
    }
    const allDays = dayRange(range.compareFrom, range.to);
    let running = followersNow - netSince;
    const rows = new Map<string, InsightDay>();
    for (const d of allDays) {
      const m = byDay.get(d) ?? new Map();
      running += (m.get('follower.gained') ?? 0) - (m.get('follower.lost') ?? 0);
      rows.set(d, dayRow(d, m, Math.max(0, running)));
    }
    const pick = (from: string, to: string) => dayRange(from, to).map((d) => rows.get(d)!);
    const daily = pick(range.from, range.to);
    const previousDaily = pick(range.compareFrom, range.compareTo);

    const sumsFor = (days: string[]) => {
      const m: KindSums = new Map();
      for (const d of days) for (const [k, v] of byDay.get(d) ?? []) m.set(k, (m.get(k) ?? 0) + v);
      return m;
    };
    const uniq = (p: string, c: string) =>
      facet!.uniques.find((u) => u._id.p === p && u._id.c === c)?.n ?? 0;
    const startFollowers = (days: InsightDay[]) =>
      days.length ? days[0]!.followers - days[0]!.followersGained + days[0]!.followersLost : 0;

    const totals = totalsOf(
      sumsFor(dayRange(range.from, range.to)),
      daily.at(-1)?.followers ?? followersNow,
      startFollowers(daily),
      (c) => uniq('cur', c),
    );
    const previous = totalsOf(
      sumsFor(dayRange(range.compareFrom, range.compareTo)),
      previousDaily.at(-1)?.followers ?? 0,
      startFollowers(previousDaily),
      (c) => uniq('prev', c),
    );

    const cur = sumsFor(dayRange(range.from, range.to));
    const engagementMix: InsightCount[] = [
      { key: 'reactions', label: 'Likes & reactions', count: sum(cur, REACTION_KINDS) },
      { key: 'comments', label: 'Comments', count: sum(cur, COMMENT_KINDS) },
      { key: 'replies', label: 'Replies', count: sum(cur, REPLY_KINDS) },
      { key: 'shares', label: 'Shares & reposts', count: sum(cur, SHARE_KINDS) },
      { key: 'saves', label: 'Saves', count: sum(cur, ['post.save']) },
      { key: 'clicks', label: 'Link clicks', count: sum(cur, ['post.link_click']) },
    ].filter((x) => x.count > 0);

    const reactionTypes = facet!.reactions
      .filter((r) => r.v > 0)
      .map((r) => ({ key: r._id ?? 'like', label: r._id ?? 'like', count: r.v }))
      .sort((a, b) => b.count - a.count);
    const profileLinks = facet!.links
      .filter((r) => r.v > 0)
      .map((r) => {
        const key = r._id.n ? `${r._id.l}:${r._id.n}` : (r._id.l ?? 'other');
        return { key, label: linkLabel(r._id.l, r._id.n), count: r.v };
      })
      .sort((a, b) => b.count - a.count);

    // Content.
    const contentMap = new Map<string, { t: 'post' | 'status'; m: KindSums }>();
    for (const r of facet!.content) {
      const k = r._id.s;
      if (!contentMap.has(k)) contentMap.set(k, { t: r._id.t as 'post' | 'status', m: new Map() });
      contentMap.get(k)!.m.set(r._id.k, r.v);
    }
    const reachOf = new Map(facet!.contentReach.map((r) => [r._id, r.n]));
    const subjects = await net.insight_subjects
      .find({ ownerId: owner, subjectId: { $in: [...contentMap.keys()] } })
      .toArray();
    const subjectOf = new Map(subjects.map((s) => [s.subjectId, s]));
    const content: InsightContent[] = [];
    for (const [id, { t, m }] of contentMap) {
      const s = subjectOf.get(id);
      content.push(contentOf(t, id, m, reachOf.get(id) ?? 0, s));
    }
    const statuses = content.filter((c) => c.subjectType === 'status');
    const posts = content.filter((c) => c.subjectType === 'post');
    const by = (list: InsightContent[], f: (c: InsightContent) => number) =>
      [...list].filter((c) => f(c) > 0).sort((a, b) => f(b) - f(a));
    const rank = (c: InsightContent) => c.engagements * 10 + c.impressions;
    const formats = formatStats(posts.length ? posts : []);

    // Audience.
    const audience = await this.audience(net, owner, followersNow, facet!.heat, facet!.actors);

    // Achievements and records (all time).
    const { achievements, records } = await this.achievements(
      net,
      owner,
      tz,
      followersNow,
      curStart,
      end,
    );

    const dashboard: InsightsDashboard = {
      tz,
      range,
      generatedAt: new Date().toISOString(),
      dataSince: firstEvent?.at.toISOString() ?? null,
      totals,
      previous,
      daily,
      previousDaily,
      engagementMix,
      reactionTypes,
      profileLinks,
      topStatuses: by(statuses, rank).slice(0, 10),
      topPosts: by(posts, rank).slice(0, 10),
      formats,
      highlights: {
        mostLikedPost: by(posts, (c) => c.reactions)[0] ?? null,
        mostViewedPost: by(posts, (c) => c.views || c.impressions)[0] ?? null,
        mostCommentedPost: by(posts, (c) => c.comments)[0] ?? null,
        mostSharedPost: by(posts, (c) => c.shares)[0] ?? null,
        highestImpressionPost: by(posts, (c) => c.impressions)[0] ?? null,
        bestVideo:
          by(
            posts.filter((p) => p.format === 'video'),
            (c) => c.videoWatchSeconds + c.views + c.engagements,
          )[0] ?? null,
        bestStatus: by(statuses, (c) => c.engagements * 10 + c.views)[0] ?? null,
        bestFormat:
          [...formats]
            .filter((f) => f.engagements > 0)
            .sort((a, b) => b.avgEngagements - a.avgEngagements)[0] ?? null,
      },
      audience,
      achievements,
      records,
    };
    return { dashboard, byDay, content };
  }

  private async audience(
    net: ScopedDb,
    owner: string,
    followers: number,
    heat: { _id: { w: number; h: number }; n: number }[],
    actors: { _id: string; n: number }[],
  ): Promise<InsightsDashboard['audience']> {
    const activeHours = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    for (const h of heat) activeHours[h._id.w - 1]![h._id.h] = h.n;

    // Locations: only what followers show to everyone on their own profile.
    const followerIds = (
      await net.network_follows
        .find(
          { targetType: 'user', targetId: owner },
          { projection: { followerId: 1 }, limit: 20_000 },
        )
        .toArray()
    ).map((f) => f.followerId);
    const users = followerIds.length
      ? await net.users
          .find({ _id: { $in: followerIds } } as never, {
            projection: { location: 1, profilePrivacy: 1 },
          })
          .toArray()
      : [];
    const countries = new Map<string, InsightCount>();
    const cities = new Map<string, number>();
    let withLocation = 0;
    for (const u of users as {
      location?: string | null;
      profilePrivacy?: { location?: string };
    }[]) {
      const loc = u.location?.trim();
      if (!loc || (u.profilePrivacy?.location ?? 'everyone') !== 'everyone') continue;
      const c = countryOf(loc);
      if (!c) continue;
      withLocation++;
      const row = countries.get(c.code) ?? { key: c.code, label: c.name, count: 0 };
      row.count++;
      countries.set(c.code, row);
      if (c.city) cities.set(`${c.city}, ${c.code}`, (cities.get(`${c.city}, ${c.code}`) ?? 0) + 1);
    }
    // Small groups of people are not shown on their own (k = 3).
    let other = 0;
    const cityRows: InsightCount[] = [];
    for (const [k, n] of cities) {
      if (n >= 3) cityRows.push({ key: k, label: k, count: n });
      else other += n;
    }
    cityRows.sort((a, b) => b.count - a.count);
    if (other) cityRows.push({ key: 'other', label: 'Other', count: other });

    // Segments: who interacted, by how they're related to you now.
    const ids = actors.map((a) => a._id);
    const [conns, follows] = ids.length
      ? await Promise.all([
          net.network_connections
            .find(
              { userId: owner, otherUserId: { $in: ids } },
              { projection: { otherUserId: 1, circle: 1 } },
            )
            .toArray(),
          net.network_follows
            .find(
              { targetType: 'user', targetId: owner, followerId: { $in: ids } },
              { projection: { followerId: 1 } },
            )
            .toArray(),
        ])
      : [[], []];
    const circle = new Map(conns.map((c) => [c.otherUserId, c.circle]));
    const follower = new Set(follows.map((f) => f.followerId));
    const seg = new Map<string, InsightCount & { interactions: number }>(
      (
        [
          ['business', 'Business connections'],
          ['friends', 'Friends'],
          ['followers', 'Followers'],
          ['others', 'Everyone else'],
        ] as const
      ).map(([key, label]) => [key, { key, label, count: 0, interactions: 0 }]),
    );
    for (const a of actors) {
      const key = circle.get(a._id) ?? (follower.has(a._id) ? 'followers' : 'others');
      const s = seg.get(key)!;
      s.count++;
      s.interactions += a.n;
    }

    return {
      followers,
      withLocation,
      countries: [...countries.values()].sort((a, b) => b.count - a.count),
      cities: cityRows.slice(0, 15),
      activeHours,
      segments: [...seg.values()],
    };
  }

  private async achievements(
    net: ScopedDb,
    owner: string,
    tz: string,
    followersNow: number,
    curStart: Date,
    end: Date,
  ): Promise<Pick<InsightsDashboard, 'achievements' | 'records'>> {
    const opts = { maxTimeMS: MAX_MS };
    const [months, followerDays, bestStatus, bestPost, visits] = await Promise.all([
      net.insight_events
        .aggregate<{ _id: { m: string; k: string }; v: number }>(
          [
            { $match: { ownerId: owner } },
            {
              $group: {
                _id: {
                  m: { $dateToString: { format: '%Y-%m', date: '$at', timezone: tz } },
                  k: '$kind',
                },
                v: { $sum: '$value' },
              },
            },
          ],
          opts,
        )
        .toArray(),
      net.insight_events
        .aggregate<{ _id: string; g: number; l: number }>(
          [
            { $match: { ownerId: owner, kind: { $in: ['follower.gained', 'follower.lost'] } } },
            {
              $group: {
                _id: { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: tz } },
                g: { $sum: { $cond: [{ $eq: ['$kind', 'follower.gained'] }, '$value', 0] } },
                l: { $sum: { $cond: [{ $eq: ['$kind', 'follower.lost'] }, '$value', 0] } },
              },
            },
            { $sort: { _id: 1 } },
          ],
          opts,
        )
        .toArray(),
      this.bestSubject(net, owner, 'status.view'),
      this.bestSubject(net, owner, 'post.impression'),
      net.insight_events
        .aggregate<{ _id: null; v: number; first100: Date | null }>(
          [
            { $match: { ownerId: owner, kind: 'profile.visit' } },
            { $sort: { at: 1 } },
            { $group: { _id: null, v: { $sum: 1 }, ats: { $push: '$at' } } },
            { $project: { v: 1, first100: { $arrayElemAt: ['$ats', 99] } } },
          ],
          opts,
        )
        .toArray(),
    ]);

    const out: InsightAchievement[] = [];
    const inPeriod = (d: Date | null) => !!d && d >= curStart && d < end;
    const dayStart = (d: string) => startOfDayIn(d, tz);

    // Follower milestones, dated from the day the running total first reached them.
    const totalNet = followerDays.reduce((t, d) => t + d.g - d.l, 0);
    let runningF = followersNow - totalNet;
    const reached = new Map<number, Date>();
    for (const d of followerDays) {
      runningF += d.g - d.l;
      for (const [m] of FOLLOWER_MILESTONES)
        if (runningF >= m && !reached.has(m)) reached.set(m, dayStart(d._id));
    }
    let lockedShown = false;
    for (const [m, tier] of FOLLOWER_MILESTONES) {
      const at = reached.get(m) ?? null;
      const earned = !!at && followersNow >= m;
      if (!earned && (lockedShown || m > Math.max(10, followersNow * 10))) continue;
      out.push({
        id: `followers.${m}`,
        title:
          m === 1
            ? 'First follower'
            : m === 100
              ? 'First 100 followers'
              : `${m.toLocaleString('en')} followers`,
        description:
          m === 1
            ? 'Someone followed you for the first time.'
            : `Your audience reached ${m.toLocaleString('en')} followers.`,
        kind: 'followers',
        tier,
        earnedAt: earned ? at!.toISOString() : null,
        progress: earned ? null : { current: followersNow, target: m },
        inPeriod: earned && inPeriod(at),
      });
      if (!earned) lockedShown = true;
    }

    // Monthly records.
    const monthly = new Map<string, KindSums>();
    for (const r of months) {
      if (!monthly.has(r._id.m)) monthly.set(r._id.m, new Map());
      monthly.get(r._id.m)!.set(r._id.k, r.v);
    }
    const best = <T extends string>(f: (m: KindSums) => number, field: T) => {
      let top: { month: string; v: number } | null = null;
      for (const [month, m] of monthly) {
        const v = f(m);
        if (v > 0 && (!top || v > top.v)) top = { month, v };
      }
      return top
        ? ({ month: top.month, [field]: top.v } as { month: string } & Record<T, number>)
        : null;
    };
    const records = {
      bestMonth: best((m) => sum(m, ENGAGEMENT_KINDS), 'engagements'),
      bestFollowerMonth: best((m) => m.get('follower.gained') ?? 0, 'gained'),
      bestImpressionMonth: best((m) => sum(m, ['post.impression', 'status.view']), 'impressions'),
    };
    const monthDate = (m: string) => dayStart(`${m}-01`);
    if (records.bestMonth && monthly.size > 1)
      out.push({
        id: 'record.engagement_month',
        title: 'Highest monthly engagement',
        description: `${records.bestMonth.engagements.toLocaleString('en')} engagements in ${monthName(records.bestMonth.month)}, your best month yet.`,
        kind: 'record',
        tier: 'gold',
        earnedAt: monthDate(records.bestMonth.month).toISOString(),
        progress: null,
        inPeriod: inPeriod(monthDate(records.bestMonth.month)),
      });
    if (records.bestFollowerMonth && monthly.size > 1)
      out.push({
        id: 'record.follower_month',
        title: 'Highest follower growth',
        description: `${records.bestFollowerMonth.gained.toLocaleString('en')} new followers in ${monthName(records.bestFollowerMonth.month)}.`,
        kind: 'record',
        tier: 'silver',
        earnedAt: monthDate(records.bestFollowerMonth.month).toISOString(),
        progress: null,
        inPeriod: inPeriod(monthDate(records.bestFollowerMonth.month)),
      });
    if (records.bestImpressionMonth && monthly.size > 1)
      out.push({
        id: 'record.impression_month',
        title: 'Record-breaking impressions',
        description: `${records.bestImpressionMonth.impressions.toLocaleString('en')} impressions in ${monthName(records.bestImpressionMonth.month)}.`,
        kind: 'record',
        tier: 'gold',
        earnedAt: monthDate(records.bestImpressionMonth.month).toISOString(),
        progress: null,
        inPeriod: inPeriod(monthDate(records.bestImpressionMonth.month)),
      });

    const ladder = (
      idBase: string,
      kind: InsightAchievement['kind'],
      steps: [number, InsightAchievement['tier']][],
      current: number,
      title: (n: number) => string,
      description: (n: number) => string,
      earnedAt: Date | null,
    ) => {
      let lockedOnce = false;
      for (const [n, tier] of steps) {
        const earned = current >= n;
        if (!earned && lockedOnce) break;
        out.push({
          id: `${idBase}.${n}`,
          title: title(n),
          description: description(n),
          kind,
          tier,
          earnedAt: earned && earnedAt ? earnedAt.toISOString() : null,
          progress: earned ? null : { current, target: n },
          inPeriod: earned && inPeriod(earnedAt),
        });
        if (!earned) lockedOnce = true;
      }
    };
    const totalVisits = visits[0]?.v ?? 0;
    if (totalVisits)
      ladder(
        'profile.visits',
        'profile',
        [
          [100, 'bronze'],
          [1000, 'silver'],
          [10_000, 'gold'],
        ],
        totalVisits,
        (n) => `${n.toLocaleString('en')} profile visits`,
        (n) => `People opened your profile ${n.toLocaleString('en')} times.`,
        visits[0]?.first100 ?? null,
      );
    if (bestStatus)
      ladder(
        'status.views',
        'status',
        [
          [10, 'bronze'],
          [100, 'silver'],
          [1000, 'gold'],
        ],
        bestStatus.n,
        (n) => `Status seen ${n.toLocaleString('en')} times`,
        (n) => `One of your statuses reached ${n.toLocaleString('en')} views.`,
        bestStatus.at,
      );
    if (bestPost)
      ladder(
        'post.impressions',
        'views',
        [
          [100, 'bronze'],
          [1000, 'silver'],
          [10_000, 'gold'],
          [100_000, 'platinum'],
        ],
        bestPost.n,
        (n) => `Post seen ${n.toLocaleString('en')} times`,
        (n) => `One of your posts reached ${n.toLocaleString('en')} impressions.`,
        bestPost.at,
      );
    const allEng = [...monthly.values()].reduce((t, m) => t + sum(m, ENGAGEMENT_KINDS), 0);
    if (allEng)
      ladder(
        'engagements',
        'engagement',
        [
          [100, 'bronze'],
          [1000, 'silver'],
          [10_000, 'gold'],
          [100_000, 'platinum'],
        ],
        allEng,
        (n) => `${n.toLocaleString('en')} engagements`,
        (n) => `People interacted with your content ${n.toLocaleString('en')} times.`,
        null,
      );

    out.sort((a, b) => {
      if (!!a.earnedAt !== !!b.earnedAt) return a.earnedAt ? -1 : 1;
      return (b.earnedAt ?? '').localeCompare(a.earnedAt ?? '');
    });
    return { achievements: out, records };
  }

  /** The item with most events of a kind, all time, and when it got there. */
  private async bestSubject(net: ScopedDb, owner: string, kind: InsightEventKind) {
    const [r] = await net.insight_events
      .aggregate<{ _id: string; n: number; at: Date }>(
        [
          { $match: { ownerId: owner, kind } },
          { $group: { _id: '$subjectId', n: { $sum: '$value' }, at: { $max: '$at' } } },
          { $sort: { n: -1 } },
          { $limit: 1 },
        ],
        { maxTimeMS: MAX_MS },
      )
      .toArray();
    return r ?? null;
  }

  // ─── one post or status ───────────────────────────────────────────────────

  async content(
    ctx: TenantContext,
    subjectType: string,
    subjectId: string,
    input: unknown,
  ): Promise<InsightContentDetail> {
    const { net, ownerId: meId } = await this.ownerFor(ctx);
    if (subjectType !== 'post' && subjectType !== 'status') throw notFound('Content');
    const { q } = this.query(input);
    const tz = q.tz;
    const s = await net.insight_subjects.findOne({ subjectType, subjectId });
    // Only the owner sees an item's insights.
    if (!s || s.ownerId !== meId) throw notFound('Content');
    const opts = { maxTimeMS: MAX_MS };
    const match = { ownerId: meId, subjectId };
    // Statuses live a day or a few: always by hour. Posts: by hour while new, then by day.
    const hourly = subjectType === 'status' || Date.now() - s.createdAt.getTime() < 3 * 86_400_000;
    const fmt = hourly ? '%Y-%m-%dT%H:00' : '%Y-%m-%d';
    const [kinds, timeline, reach, reactions, actors] = await Promise.all([
      net.insight_events
        .aggregate<{ _id: string; v: number }>(
          [{ $match: match }, { $group: { _id: '$kind', v: { $sum: '$value' } } }],
          opts,
        )
        .toArray(),
      net.insight_events
        .aggregate<{ _id: { t: string; k: string }; v: number }>(
          [
            { $match: match },
            {
              $group: {
                _id: {
                  t: { $dateToString: { format: fmt, date: '$at', timezone: tz } },
                  k: '$kind',
                },
                v: { $sum: '$value' },
              },
            },
            { $sort: { '_id.t': 1 } },
          ],
          opts,
        )
        .toArray(),
      net.insight_events
        .aggregate<{ n: number }>(
          [
            {
              $match: {
                ...match,
                actorId: { $ne: null },
                kind: { $in: ['post.impression', 'post.view', 'status.view'] },
              },
            },
            { $group: { _id: '$actorId' } },
            { $count: 'n' },
          ],
          opts,
        )
        .toArray(),
      net.insight_events
        .aggregate<{ _id: string | null; v: number }>(
          [
            { $match: { ...match, kind: { $in: REACTION_KINDS } } },
            { $group: { _id: '$meta.reaction', v: { $sum: '$value' } } },
          ],
          opts,
        )
        .toArray(),
      net.insight_events
        .aggregate<{ _id: string; n: number }>(
          [
            {
              $match: {
                ...match,
                actorId: { $nin: [null, meId] },
                kind: { $in: [...ENGAGEMENT_KINDS, 'post.view', 'status.view'] },
              },
            },
            { $group: { _id: '$actorId', n: { $sum: 1 } } },
            { $limit: 5000 },
          ],
          opts,
        )
        .toArray(),
    ]);
    const m: KindSums = new Map(kinds.map((k) => [k._id, k.v]));
    const content = contentOf(subjectType, subjectId, m, reach[0]?.n ?? 0, s);
    const points = new Map<string, { impressions: number; views: number; engagements: number }>();
    for (const r of timeline) {
      const p = points.get(r._id.t) ?? { impressions: 0, views: 0, engagements: 0 };
      if (r._id.k === 'post.impression' || r._id.k === 'status.view') p.impressions += r.v;
      if (r._id.k === 'post.view' || r._id.k === 'status.view') p.views += r.v;
      if ((ENGAGEMENT_KINDS as string[]).includes(r._id.k)) p.engagements += r.v;
      points.set(r._id.t, p);
    }
    const seg = await this.audience(net, meId, 0, [], actors);
    return {
      tz,
      generatedAt: new Date().toISOString(),
      content,
      timeline: [...points].map(([at, p]) => ({ at, ...p })),
      reactionTypes: reactions
        .filter((r) => r.v > 0)
        .map((r) => ({ key: r._id ?? 'like', label: r._id ?? 'like', count: r.v })),
      segments: seg.segments,
    };
  }
}

// ─── pure helpers ──────────────────────────────────────────────────────────

function dayRow(date: string, m: KindSums, followers: number): InsightDay {
  const row = { date } as InsightDay;
  for (const k of INSIGHT_DAY_METRICS) row[k] = 0;
  row.followers = followers;
  row.followersGained = m.get('follower.gained') ?? 0;
  row.followersLost = m.get('follower.lost') ?? 0;
  row.profileVisits = m.get('profile.visit') ?? 0;
  row.profileImpressions = m.get('profile.impression') ?? 0;
  row.postImpressions = m.get('post.impression') ?? 0;
  row.statusViews = m.get('status.view') ?? 0;
  row.impressions = row.postImpressions + row.statusViews;
  row.postViews = m.get('post.view') ?? 0;
  row.engagements = sum(m, ENGAGEMENT_KINDS);
  row.reactions = sum(m, REACTION_KINDS);
  row.comments = sum(m, [...COMMENT_KINDS, ...REPLY_KINDS]);
  row.shares = sum(m, SHARE_KINDS);
  row.saves = m.get('post.save') ?? 0;
  return row;
}

function totalsOf(
  m: KindSums,
  followersEnd: number,
  followersStart: number,
  uniq: (c: string) => number,
): InsightTotals {
  const gained = m.get('follower.gained') ?? 0;
  const lost = m.get('follower.lost') ?? 0;
  const visits = m.get('profile.visit') ?? 0;
  const postImpressions = m.get('post.impression') ?? 0;
  const statusViews = m.get('status.view') ?? 0;
  const engagements = sum(m, ENGAGEMENT_KINDS);
  const impressions = postImpressions + statusViews;
  const reach = uniq('reach');
  return {
    followers: followersEnd,
    followersGained: gained,
    followersLost: lost,
    netFollowers: gained - lost,
    audienceGrowthPct: pct(gained - lost, followersStart),
    connectionsGained: m.get('connection.gained') ?? 0,
    connectionRequests: m.get('connection.request_received') ?? 0,
    profileVisits: visits,
    uniqueProfileVisitors: uniq('visitors'),
    profileImpressions: m.get('profile.impression') ?? 0,
    profileLinkClicks: m.get('profile.link_click') ?? 0,
    followerConversion: pct(gained, visits),
    postsPublished: m.get('post.published') ?? 0,
    postImpressions,
    postReach: uniq('postReach'),
    postViews: m.get('post.view') ?? 0,
    videoWatchSeconds: m.get('post.video_watch') ?? 0,
    statusesPublished: m.get('status.published') ?? 0,
    statusViews,
    uniqueStatusViewers: uniq('statusViewers'),
    statusInteractions: sum(m, [
      'status.reaction',
      'status.comment',
      'status.reply',
      'status.share',
    ]),
    reactions: sum(m, REACTION_KINDS),
    comments: sum(m, COMMENT_KINDS),
    replies: sum(m, REPLY_KINDS),
    commentsAndReplies: sum(m, [...COMMENT_KINDS, ...REPLY_KINDS]),
    shares: sum(m, SHARE_KINDS),
    reposts: sum(m, ['post.repost', 'post.quote']),
    saves: m.get('post.save') ?? 0,
    linkClicks: m.get('post.link_click') ?? 0,
    engagements,
    impressions,
    reach,
    contentViews: (m.get('post.view') ?? 0) + statusViews,
    engagementRate: pct(engagements, impressions),
    reachEngagementRate: pct(engagements, reach),
  };
}

export function contentOf(
  t: 'post' | 'status',
  id: string,
  m: KindSums,
  reach: number,
  s: { format: string; text: string; createdAt: Date; deletedAt: Date | null } | undefined | null,
): InsightContent {
  const impressions =
    t === 'status' ? (m.get('status.view') ?? 0) : (m.get('post.impression') ?? 0);
  const engagements = sum(m, ENGAGEMENT_KINDS);
  return {
    subjectType: t,
    subjectId: id,
    format: s?.format ?? 'text',
    text: s?.deletedAt ? '' : (s?.text ?? ''),
    createdAt: s?.createdAt.toISOString() ?? null,
    deleted: !!s?.deletedAt,
    impressions,
    reach,
    views: t === 'status' ? (m.get('status.view') ?? 0) : (m.get('post.view') ?? 0),
    reactions: sum(m, REACTION_KINDS),
    comments: sum(m, [...COMMENT_KINDS, ...REPLY_KINDS]),
    shares: sum(m, SHARE_KINDS),
    saves: m.get('post.save') ?? 0,
    linkClicks: m.get('post.link_click') ?? 0,
    videoWatchSeconds: m.get('post.video_watch') ?? 0,
    engagements,
    engagementRate: pct(engagements, impressions),
  };
}

function formatStats(posts: InsightContent[]): InsightFormatStat[] {
  const by = new Map<string, InsightFormatStat>();
  for (const p of posts) {
    const f = by.get(p.format) ?? {
      format: p.format,
      items: 0,
      impressions: 0,
      engagements: 0,
      avgEngagements: 0,
      engagementRate: null,
    };
    f.items++;
    f.impressions += p.impressions;
    f.engagements += p.engagements;
    by.set(p.format, f);
  }
  return [...by.values()].map((f) => ({
    ...f,
    avgEngagements: r1(f.engagements / f.items),
    engagementRate: pct(f.engagements, f.impressions),
  }));
}

function linkLabel(link: string | null, network: string | null): string {
  if (link === 'social' && network) return network[0]!.toUpperCase() + network.slice(1);
  const names: Record<string, string> = {
    website: 'Website',
    email: 'Email',
    phone: 'Phone',
    message: 'Message button',
    connect: 'Connect button',
    social: 'Social links',
  };
  return names[link ?? ''] ?? 'Other';
}

function monthName(m: string) {
  return new Date(`${m}-15T00:00:00Z`).toLocaleDateString('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
