import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import {
  HUB_DAILY,
  HubInsightsFileSchema,
  HubInsightsQuerySchema,
  addDays,
  dayDiff,
  isValidZone,
  resolvePeriod,
  startOfDayIn,
  todayIn,
  type HubDaily,
  type HubFigure,
  type HubFigureId,
  type HubInsights,
  type HubPostKind,
  type ResolvedPeriod,
} from '@sampledge/contracts';
import type { Filter } from 'mongodb';
import { AuditService } from '../audit/audit.service.js';
import { AppError, forbidden, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { HubPostDoc } from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { runJob } from '../health/jobs.js';
import { RateLimitService } from '../redis/redis.module.js';
import { CompanySocialService } from './company-social.service.js';
import { HubChannelsService, isHubManager, type Chan } from './hub-channels.service.js';
import { hubInsightsFile } from './hub-insights-report.js';

const SYNC_MS = 3_600_000;
const TOP_POSTS = 10;
const MAX_ROWS_MS = 15_000;

/** What one person did in one channel on one day. */
interface Did {
  channelId: string;
  userId: string;
  day: string;
  n: number;
}
type PostRow = Pick<
  HubPostDoc,
  '_id' | 'channelId' | 'authorId' | 'kind' | 'publishedAt' | 'repostOf'
>;
interface Followers {
  start: Set<string>;
  end: Set<string>;
  /** Nothing is known before this moment. */
  since: Date;
}
type Change = { channelId: string; userId: string; on: boolean; at: Date };

/** How many of these the others don't have. */
const missing = (a: Set<string>, b: Set<string>) => [...a].filter((id) => !b.has(id)).length;
const percent = (part: number, whole: number) =>
  whole ? Math.round((part / whole) * 1000) / 10 : null;

/**
 * Channel analytics (docs/community-hub.md → Analytics). Everything is counted from the rows
 * people really left. Followers can only be counted now, so every channel keeps who followed it
 * when it was last looked at and a line for each change since; earlier history doesn't exist and
 * is shown as unavailable.
 */
@Injectable()
export class HubInsightsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: TenantDb,
    private readonly channels: HubChannelsService,
    private readonly company: CompanySocialService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call syncFollowers() directly
    this.timer = setInterval(() => void runJob('hub.followers', () => this.syncAll()), SYNC_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // ─── follower history ────────────────────────────────────────────────────

  /** Every workspace that uses the hub. */
  async syncAll(): Promise<void> {
    const tenants = await this.db.raw.collection('hub_posts').distinct('tenantId');
    for (const id of tenants as string[]) await this.syncFollowers(id);
  }

  /** Writes down who started or stopped following since the last time. */
  async syncFollowers(tenantId: string, only?: Pick<Chan, 'c' | 'page'>[]): Promise<void> {
    const t = this.db.for(tenantId);
    const chans = only ?? (await this.channels.allOf(tenantId));
    if (!chans.length) return;
    const ids = chans.map((x) => x.c._id);
    // The first look at a workspace is where its history starts. Channels made after that
    // start empty, so their first followers count as new.
    const [first, sets, now] = await Promise.all([
      t.hub_follower_sets.findOne({}, { sort: { since: 1 } }),
      t.hub_follower_sets.find({ channelId: { $in: ids } }).toArray(),
      this.channels.followersOf(tenantId, chans),
    ]);
    const known = new Map(sets.map((s) => [s.channelId, s]));
    const at = new Date();
    for (const x of chans) {
      const channelId = x.c._id;
      const userIds = [...now.get(channelId)!.followers];
      const had = known.get(channelId);
      const fresh = !had && !!first && x.c.createdAt > first.since;
      const before = new Set(had?.userIds ?? (fresh ? [] : userIds));
      const after = new Set(userIds);
      const changes = [
        ...userIds.filter((id) => !before.has(id)).map((userId) => ({ userId, on: true })),
        ...[...before].filter((id) => !after.has(id)).map((userId) => ({ userId, on: false })),
      ];
      if (had && !changes.length) continue;
      // Two servers at once: only the one that moves `rev` on writes the changes down.
      const saved = had
        ? (
            await t.hub_follower_sets.updateOne(
              { channelId, rev: had.rev },
              { $set: { userIds, at }, $inc: { rev: 1 } },
            )
          ).modifiedCount
        : (
            await t.hub_follower_sets
              .updateOne(
                { channelId },
                {
                  $setOnInsert: {
                    channelId,
                    userIds,
                    rev: 1,
                    since: fresh ? x.c.createdAt : at,
                    at,
                  } as never,
                },
                { upsert: true },
              )
              .catch(() => ({ upsertedCount: 0 }))
          ).upsertedCount;
      if (saved && changes.length)
        await t.hub_follow_log.insertMany(changes.map((c) => ({ channelId, ...c, at })));
    }
  }

  /** Who followed each channel at these two moments, going back from now through the changes. */
  private followersAt(
    sets: { channelId: string; userIds: string[]; since: Date }[],
    changes: Change[],
    from: Date,
    to: Date,
  ): Map<string, Followers> {
    const by = Map.groupBy(changes, (c) => c.channelId);
    return new Map(
      sets.map((s) => {
        const back = (set: Set<string>, after: Date, until?: Date) => {
          for (const c of (by.get(s.channelId) ?? []).toReversed())
            if (c.at >= after && (!until || c.at < until))
              if (c.on) set.delete(c.userId);
              else set.add(c.userId);
          return set;
        };
        const end = back(new Set(s.userIds), to);
        return [s.channelId, { end, start: back(new Set(end), from, to), since: s.since }];
      }),
    );
  }

  // ─── reading ─────────────────────────────────────────────────────────────

  private async place(ctx: TenantContext, channelId?: string) {
    if (channelId) {
      const x = await this.channels.managed(ctx, channelId);
      return { scope: new Map([[x.c._id, x]]), one: x };
    }
    const scope = await this.channels.scope(ctx);
    const runs = new Map([...scope].filter(([, x]) => x.admin && !x.c.archivedAt));
    if (!runs.size && !isHubManager(ctx)) throw forbidden();
    return { scope: runs, one: null };
  }

  async read(ctx: TenantContext, q: unknown): Promise<HubInsights> {
    const f = parse(HubInsightsQuerySchema, q ?? {});
    if (!isValidZone(f.tz)) throw new AppError('VALIDATION_FAILED', 'Unknown time zone');
    if (f.period === 'custom' && !(f.from && f.to))
      throw new AppError('VALIDATION_FAILED', 'Choose the first and the last day');
    const { scope, one } = await this.place(ctx, f.channelId);
    await this.rateLimit.consume('hub_insights', `${ctx.tenantId}:${ctx.userId}`);
    const range = resolvePeriod(f, todayIn(f.tz));
    const chans = [...scope.values()];
    await this.syncFollowers(ctx.tenantId, chans);
    return this.count(ctx, range, f.tz, chans, one);
  }

  private async count(
    ctx: TenantContext,
    range: ResolvedPeriod,
    tz: string,
    chans: Chan[],
    one: Chan | null,
  ): Promise<HubInsights> {
    const t = this.db.for(ctx.tenantId);
    const ids = chans.map((x) => x.c._id);
    const moment = (day: string) => startOfDayIn(day, tz);
    const from = moment(range.from);
    const to = moment(addDays(range.to, 1));
    const cFrom = moment(range.compareFrom);
    const cTo = moment(addDays(range.compareTo, 1));
    const here = { channelId: { $in: ids } };
    const dayOf = (at: Date) => todayIn(tz, at);
    const did = (
      col: Pick<typeof t.hub_views, 'aggregate'>,
      field: string,
      who: string,
      also: object = {},
    ) =>
      col
        .aggregate<{ _id: { c: string; u: string; d: string }; n: number }>(
          [
            { $match: { ...here, [field]: { $gte: cFrom, $lt: to }, ...also } },
            {
              $group: {
                _id: {
                  c: '$channelId',
                  u: `$${who}`,
                  d: { $dateToString: { date: `$${field}`, format: '%Y-%m-%d', timezone: tz } },
                },
                n: { $sum: 1 },
              },
            },
          ],
          { maxTimeMS: MAX_ROWS_MS },
        )
        .toArray()
        .then((rows) =>
          rows.map((r): Did => ({ channelId: r._id.c, userId: r._id.u, day: r._id.d, n: r.n })),
        );
    const [views, reactions, votes, comments, posts, shared, sets, changes, now, teams] =
      await Promise.all([
        did(t.hub_views, 'at', 'userId'),
        did(t.hub_reactions as never, 'at', 'userId'),
        did(t.hub_votes as never, 'at', 'userId'),
        did(t.hub_comments as never, 'createdAt', 'authorId', { goneAt: null }),
        t.hub_posts
          .find(
            { ...here, status: 'published', publishedAt: { $gte: cFrom, $lt: to } },
            {
              projection: {
                channelId: 1,
                authorId: 1,
                kind: 1,
                publishedAt: 1,
                repostOf: 1,
              },
            },
          )
          .toArray() as Promise<PostRow[]>,
        this.sharesOf(ctx, ids, cFrom, to, tz),
        t.hub_follower_sets.find(here).toArray(),
        t.hub_follow_log
          .find({ ...here, at: { $gte: cFrom } }, { sort: { at: 1, _id: 1 } })
          .toArray(),
        this.channels.followersOf(ctx.tenantId, chans),
        t.member_groups.find({}, { sort: { name: 1 } }).toArray(),
      ]);
    const wrote = posts.map((p): Did => ({
      channelId: p.channelId,
      userId: p.authorId,
      day: dayOf(p.publishedAt!),
      n: 1,
    }));
    const actions = [views, reactions, votes, comments, wrote];
    const starts = sets.map((s) => s.since.getTime());
    const since = starts.length ? new Date(Math.min(...starts)) : null;

    /** The figures of one stretch of days. */
    const stretch = (first: string, last: string, a: Date, b: Date) => {
      const within = <T extends { day: string }>(rows: T[]) =>
        rows.filter((r) => r.day >= first && r.day <= last);
      const sum = (rows: Did[]) => within(rows).reduce((n, r) => n + r.n, 0);
      const took = within(actions.flat());
      const people = this.followersAt(sets, changes, a, b);
      // Before the history starts nothing is known, so it is unavailable and not 0.
      const known = !!since && since < b;
      const all = known ? [...people.values()].filter((p) => p.since < b) : [];
      const gained = all.reduce((n, p) => n + missing(p.end, p.start), 0);
      const lost = all.reduce((n, p) => n + missing(p.start, p.end), 0);
      const followed = all.reduce((n, p) => n + p.start.size, 0);
      const everyone = new Set(all.flatMap((p) => [...p.end]));
      const following = new Set(
        took
          .filter((r) => (people.get(r.channelId)?.end ?? new Set()).has(r.userId))
          .map((r) => r.userId),
      );
      const n = {
        posts: sum(wrote),
        views: sum(views),
        reactions: sum(reactions),
        comments: sum(comments),
        shares: sum(shared),
      };
      return {
        people,
        took,
        within,
        values: {
          followers: known ? everyone.size : null,
          gained: known ? gained : null,
          lost: known ? lost : null,
          growth: known ? percent(gained - lost, followed) : null,
          retention: known ? percent(followed - lost, followed) : null,
          active: known ? following.size : null,
          channels: null,
          activeChannels: new Set(
            took.filter((r) => ids.includes(r.channelId)).map((r) => r.channelId),
          ).size,
          members: null,
          ...n,
          rate: percent(n.reactions + n.comments + n.shares, n.views),
        } satisfies Record<HubFigureId, number | null>,
      };
    };
    const cur = stretch(range.from, range.to, from, to);
    const old = stretch(range.compareFrom, range.compareTo, cFrom, cTo);
    const figures = Object.fromEntries(
      (Object.keys(cur.values) as HubFigureId[]).map((id): [HubFigureId, HubFigure] => [
        id,
        { value: cur.values[id], previous: old.values[id] },
      ]),
    ) as Record<HubFigureId, HubFigure>;
    // Known for today only.
    figures.channels.value = chans.length;
    figures.members.value = new Set([...now.values()].flatMap((x) => [...x.members.keys()])).size;

    const daily = Object.fromEntries(
      HUB_DAILY.map((k) => [k, Array.from({ length: range.days }, () => 0)]),
    ) as Record<HubDaily, number[]>;
    const at = (day: string) => dayDiff(range.from, day);
    for (const [k, rows] of [
      ['posts', wrote],
      ['views', views],
      ['reactions', reactions],
      ['comments', comments],
    ] as const)
      for (const r of cur.within(rows)) daily[k][at(r.day)]! += r.n;
    for (const [day, rows] of Map.groupBy(cur.took, (r) => r.day))
      daily.active[at(day)] = new Set(rows.map((r) => r.userId)).size;
    for (const c of changes)
      if (c.at >= from && c.at < to) daily[c.on ? 'gained' : 'lost'][at(dayOf(c.at))]! += 1;

    return {
      range,
      tz,
      generatedAt: new Date().toISOString(),
      channel: one ? this.channels.brief(one) : null,
      followersSince: since?.toISOString() ?? null,
      figures,
      daily,
      followersDaily: this.followersDaily(range, sets, changes, since, moment),
      channels: chans
        .map((x) => {
          const id = x.c._id;
          const sum = (rows: Did[]) =>
            cur.within(rows).reduce((n, r) => n + (r.channelId === id ? r.n : 0), 0);
          const p = cur.people.get(id);
          const known = p && p.since < to ? p : null;
          const gained = known && missing(known.end, known.start);
          const lost = known && missing(known.start, known.end);
          return {
            channel: this.channels.brief(x),
            followers: known && known.end.size,
            gained,
            lost,
            growth: known && percent(gained! - lost!, known.start.size),
            active: new Set(
              cur.took
                .filter((r) => r.channelId === id && known?.end.has(r.userId))
                .map((r) => r.userId),
            ).size,
            posts: sum(wrote),
            views: sum(views),
            engagement: sum(reactions) + sum(comments) + sum(shared),
          };
        })
        .sort((a, b) => b.engagement - a.engagement || b.views - a.views),
      topPosts: await this.topPosts(ctx, chans, from, to),
      departments: await this.departments(ctx, teams, {
        took: cur.took,
        posts: cur.within(wrote),
        comments: cur.within(comments),
        reactions: cur.within(reactions),
      }),
      kinds: [
        ...Map.groupBy(
          posts.filter((p) => p.publishedAt! >= from),
          (p) => p.kind,
        ),
      ]
        .map(([kind, rows]: [HubPostKind, PostRow[]]) => ({ kind, posts: rows.length }))
        .sort((a, b) => b.posts - a.posts),
    };
  }

  private followersDaily(
    range: ResolvedPeriod,
    sets: { channelId: string; userIds: string[]; since: Date }[],
    changes: Change[],
    since: Date | null,
    moment: (day: string) => Date,
  ): (number | null)[] {
    // How many channels each person follows, taken back one day at a time.
    const holds = new Map<string, number>();
    const move = (id: string, by: number) => {
      const n = (holds.get(id) ?? 0) + by;
      if (n > 0) holds.set(id, n);
      else holds.delete(id);
    };
    for (const s of sets) for (const id of s.userIds) move(id, 1);
    const left = [...changes];
    return Array.from({ length: range.days }, (_, i) => addDays(range.to, -i))
      .map((day) => {
        const end = moment(addDays(day, 1));
        while (left.length && left.at(-1)!.at >= end) {
          const c = left.pop()!;
          move(c.userId, c.on ? -1 : 1);
        }
        return since && since < end ? holds.size : null;
      })
      .toReversed();
  }

  /** Posts of these channels that were shared into another one, counted where they came from. */
  private async sharesOf(
    ctx: TenantContext,
    ids: string[],
    from: Date,
    to: Date,
    tz: string,
  ): Promise<Did[]> {
    const t = this.db.for(ctx.tenantId);
    const rows = await t.hub_posts
      .find(
        {
          status: 'published',
          repostOf: { $gt: '' },
          publishedAt: { $gte: from, $lt: to },
        } as never,
        { projection: { repostOf: 1, authorId: 1, publishedAt: 1 } },
      )
      .toArray();
    if (!rows.length) return [];
    const originals = new Map(
      (
        await t.hub_posts
          .find(
            { _id: { $in: rows.map((r) => r.repostOf!) }, channelId: { $in: ids } },
            { projection: { channelId: 1 } },
          )
          .toArray()
      ).map((p) => [p._id, p.channelId]),
    );
    return rows.flatMap((r) => {
      const channelId = originals.get(r.repostOf!);
      return channelId
        ? [{ channelId, userId: r.authorId, day: todayIn(tz, r.publishedAt!), n: 1 }]
        : [];
    });
  }

  private async topPosts(
    ctx: TenantContext,
    chans: Chan[],
    from: Date,
    to: Date,
  ): Promise<HubInsights['topPosts']> {
    const by = new Map(chans.map((x) => [x.c._id, x]));
    const rows = await this.db
      .for(ctx.tenantId)
      .hub_posts.find(
        {
          channelId: { $in: [...by.keys()] },
          status: 'published',
          publishedAt: { $gte: from, $lt: to },
          // A post nobody took part in isn't a top post.
          $or: ['reactions', 'comments', 'reposts'].map((k) => ({ [`counts.${k}`]: { $gt: 0 } })),
        } as Filter<HubPostDoc>,
        { sort: { score: -1, 'counts.views': -1, publishedAt: -1 }, limit: TOP_POSTS },
      )
      .toArray();
    const person = await this.channels.people(
      ctx,
      rows.map((p) => p.authorId),
    );
    return rows.map((p) => ({
      postId: p._id,
      text: (p.title || p.text).replace(/\s+/g, ' ').slice(0, 160),
      kind: p.kind,
      channel: this.channels.brief(by.get(p.channelId)!),
      author: person(p.authorId),
      publishedAt: p.publishedAt!.toISOString(),
      views: p.counts.views,
      reactions: p.counts.reactions,
      comments: p.counts.comments,
      shares: p.counts.reposts,
    }));
  }

  private async departments(
    ctx: TenantContext,
    teams: { _id: string; name: string; memberIds: string[] }[],
    d: { took: Did[]; posts: Did[]; comments: Did[]; reactions: Did[] },
  ): Promise<HubInsights['departments']> {
    if (!teams.length) return [];
    const active = new Set(
      (
        await this.db
          .for(ctx.tenantId)
          .users.find(
            { _id: { $in: [...new Set(teams.flatMap((g) => g.memberIds))] }, status: 'active' },
            { projection: { _id: 1 } },
          )
          .toArray()
      ).map((u) => u._id),
    );
    const took = new Set(d.took.map((r) => r.userId));
    return teams.map((g) => {
      const people = new Set(g.memberIds.filter((id) => active.has(id)));
      const sum = (rows: Did[]) => rows.reduce((n, r) => n + (people.has(r.userId) ? r.n : 0), 0);
      return {
        departmentId: g._id,
        name: g.name,
        people: people.size,
        active: people.size - missing(people, took),
        posts: sum(d.posts),
        comments: sum(d.comments),
        reactions: sum(d.reactions),
      };
    });
  }

  // ─── a file of it ────────────────────────────────────────────────────────

  /** The same numbers as an Excel or PDF file; social media in its own sheet, for publishers. */
  async file(ctx: TenantContext, q: unknown): Promise<{ name: string; body: Buffer }> {
    const { format, ...query } = parse(HubInsightsFileSchema, q ?? {});
    const d = await this.read(ctx, query);
    const [company, social] = await Promise.all([
      this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { name: 1 } }),
      d.channel ? null : this.company.numbers(ctx, d.range.days),
    ]);
    const file = await hubInsightsFile(format, company?.name ?? '', d, social);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.analytics_exported',
      metadata: { format, from: d.range.from, to: d.range.to, channelId: d.channel?.channelId },
    });
    return file;
  }
}
