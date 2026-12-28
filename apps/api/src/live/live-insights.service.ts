import { Injectable } from '@nestjs/common';
import {
  LIVE_ANALYTICS_DAYS,
  LIVE_BADGE_MIN_SECONDS,
  LIVE_CATEGORY_IDS,
  LivePrefsSchema,
  earnedLiveBadges,
  liveBadges,
  type LiveAnalytics,
  type LiveCategory,
  type LiveCreator,
  type LiveCreatorCard,
  type LiveExplore,
  type LiveOpen,
  type LivePrefs,
  type LivePulse,
  type LiveReport,
  type LiveSummary,
  type LiveTotals,
} from '@sampledge/contracts';
import { notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { LiveSessionDoc, NetworkProfileDoc } from '../database/documents.js';
import type { ScopedDb } from '../database/tenant-db.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { LiveEventsService } from './live-events.service.js';
import { LiveRecordingsService } from './live-recordings.service.js';
import { LiveRoomsService } from './live-rooms.service.js';
import { LiveSettingsService } from './live-settings.service.js';
import { LiveService, type Eyes } from './live.service.js';

const DAY = 86_400_000;
const MAX_SESSIONS = 60;
const DEFAULT_PREFS: LivePrefs = LivePrefsSchema.parse({});

function totalsOf(list: LiveSummary[]): LiveTotals {
  const sum = (f: (s: LiveSummary) => number) => list.reduce((n, s) => n + f(s), 0);
  const viewers = sum((s) => s.uniqueViewers);
  const watchSeconds = sum((s) => s.watchSeconds);
  return {
    broadcasts: list.length,
    viewers,
    peak: Math.max(0, ...list.map((s) => s.peakViewers)),
    watchSeconds,
    averageWatchSeconds: viewers ? Math.round(watchSeconds / viewers) : 0,
    liveSeconds: sum((s) => s.durationSeconds),
    comments: sum((s) => s.comments),
    questions: sum((s) => s.questions),
    reactions: sum((s) => s.reactionTotal),
    newFollowers: sum((s) => s.newFollowers),
    guests: sum((s) => s.guests),
    pollVoters: sum((s) => s.pollVoters),
    replayViews: sum((s) => s.replayViews),
  };
}

/** Explore, creator pages and the numbers of a host: all counted from what really happened. */
@Injectable()
export class LiveInsightsService {
  constructor(
    private readonly live: LiveService,
    private readonly events: LiveEventsService,
    private readonly rooms: LiveRoomsService,
    private readonly recordings: LiveRecordingsService,
    private readonly network: NetworkService,
    private readonly settings: LiveSettingsService,
  ) {}

  // ─── the host's numbers ───────────────────────────────────────────────────

  async analytics(ctx: TenantContext, days: number): Promise<LiveAnalytics> {
    const net = await this.network.assertNetwork(ctx);
    const span = (LIVE_ANALYTICS_DAYS as readonly number[]).includes(days) ? days : 30;
    const now = Date.now();
    const rows = await net.live_sessions
      .find(
        {
          hostId: ctx.userId,
          state: 'ended',
          startedAt: { $gte: new Date(now - 2 * span * DAY) },
        },
        { sort: { startedAt: 1 }, projection: { timeline: 0 } },
      )
      .toArray();
    const all = await this.live.summaries(net, rows);
    const from = new Date(now - span * DAY).toISOString();
    const inside = all.filter((s) => s.startedAt >= from);
    const ids = [...new Set(inside.map((s) => s.category))];
    return {
      days: span,
      now: totalsOf(inside),
      before: totalsOf(all.filter((s) => s.startedAt < from)),
      sessions: inside.slice(-MAX_SESSIONS),
      categories: ids
        .map((id) => {
          const own = inside.filter((s) => s.category === id);
          return {
            id,
            broadcasts: own.length,
            viewers: own.reduce((n, s) => n + s.uniqueViewers, 0),
          };
        })
        .sort((a, b) => b.viewers - a.viewers),
    };
  }

  /** The numbers while on air, for the host's own panel. */
  async pulse(ctx: TenantContext, liveId: string): Promise<LivePulse> {
    const { net, live } = await this.live.asHost(ctx, liveId);
    if (live.state !== 'live' || !live.startedAt) throw notFound('Broadcast');
    const now = Date.now();
    const [viewers, commenters, newFollowers] = await Promise.all([
      net.live_viewers
        .find(
          { liveId, joins: { $gt: 0 } },
          { projection: { userId: 1, watchMs: 1, online: 1, since: 1, taps: 1 } },
        )
        .toArray(),
      net.live_comments
        .aggregate<{ _id: string; n: number }>([
          { $match: { liveId, deletedAt: null, userId: { $ne: live.hostId } } },
          { $group: { _id: '$userId', n: { $sum: 1 } } },
        ])
        .toArray(),
      net.network_follows.countDocuments({
        targetType: 'user',
        targetId: live.hostId,
        createdAt: { $gte: live.startedAt },
      }),
    ]);
    const watchMs = viewers.reduce(
      (n, v) => n + v.watchMs + (v.online && v.since ? now - v.since.getTime() : 0),
      0,
    );
    const said = new Map(commenters.map((c) => [c._id, c.n]));
    const taps = new Map(viewers.map((v) => [v.userId, v.taps ?? 0]));
    // A comment takes more than a tap.
    const score = (id: string) => (said.get(id) ?? 0) * 5 + (taps.get(id) ?? 0);
    const top = [...new Set([...said.keys(), ...taps.keys()])]
      .filter((id) => score(id) > 0)
      .sort((a, b) => score(b) - score(a) || (a < b ? -1 : 1))
      .slice(0, 5);
    const people = new Map(
      (await net.network_profiles.find({ userId: { $in: top } }).toArray()).map((p) => [
        p.userId,
        toPerson(p),
      ]),
    );
    return {
      liveId,
      viewers: live.viewers,
      peakViewers: live.peakViewers,
      uniqueViewers: viewers.length,
      watchSeconds: Math.round(watchMs / 1000),
      averageWatchSeconds: viewers.length ? Math.round(watchMs / viewers.length / 1000) : 0,
      comments: live.comments,
      commenters: commenters.length,
      questions: live.questions,
      reactionTotal: Object.values(live.reactions).reduce((a, b) => a + (b ?? 0), 0),
      reactions: live.reactions,
      newFollowers,
      invited: live.invitedUserIds.length,
      timeline: [...live.timeline.slice(-60), live.viewers],
      fans: top.flatMap((id) => {
        const person = people.get(id);
        return person ? [{ person, comments: said.get(id) ?? 0, taps: taps.get(id) ?? 0 }] : [];
      }),
    };
  }

  async report(ctx: TenantContext, liveId: string): Promise<LiveReport> {
    const { net, live } = await this.live.asHost(ctx, liveId);
    if (live.state !== 'ended' || !live.startedAt) throw notFound('Broadcast');
    const length = live.endedAt!.getTime() - live.startedAt.getTime();
    const [summary, viewers, polls, questions, before] = await Promise.all([
      this.live.summaries(net, [live]),
      net.live_viewers
        .find({ liveId, joins: { $gt: 0 } }, { projection: { watchMs: 1 } })
        .toArray(),
      net.live_polls.find({ liveId }, { sort: { _id: 1 }, limit: 100 }).toArray(),
      net.live_questions
        .find({ liveId, state: { $ne: 'hidden' } }, { sort: { votes: -1 }, limit: 50 })
        .toArray(),
      net.live_sessions.countDocuments(
        { hostId: ctx.userId, state: 'ended', startedAt: { $lt: live.startedAt } },
        { limit: 1 },
      ),
    ]);
    return {
      summary: summary[0]!,
      first: !before,
      timeline: live.timeline.map((n, minute) => ({ minute, viewers: n })),
      retention: viewers.length
        ? Array.from({ length: 11 }, (_, i) =>
            Math.round(
              (viewers.filter((v) => v.watchMs >= (length * i) / 10).length / viewers.length) * 100,
            ),
          )
        : [],
      polls: polls.map((p) => ({
        question: p.question,
        kind: p.kind,
        voters: p.voters,
        options: p.options.map((o, i) => ({ ...o, correct: p.correct === i })),
      })),
      questions: questions.map((q) => ({
        text: q.text,
        votes: q.votes,
        answered: q.state === 'answered' || q.state === 'answering',
      })),
      battles: live.battles,
    };
  }

  // ─── creators ─────────────────────────────────────────────────────────────

  private async badges(net: ScopedDb, userId: string) {
    const s = await this.settings.get();
    const since = new Date(Date.now() - 30 * DAY);
    const [rows, rooms, row] = await Promise.all([
      net.live_sessions
        .find({ hostId: userId, state: 'ended', 'totals.uniqueViewers': { $gt: 0 } } as never, {
          projection: { startedAt: 1, endedAt: 1, category: 1, totals: 1 },
        })
        .toArray(),
      net.live_rooms.find({ ownerId: userId }, { projection: { followers: 1 } }).toArray(),
      net.live_creators.findOne({ userId }),
    ]);
    // Short tries don't count towards a badge.
    const real = rows.filter(
      (l) =>
        l.startedAt &&
        l.endedAt!.getTime() - l.startedAt.getTime() >= LIVE_BADGE_MIN_SECONDS * 1000,
    );
    const recent = real.filter((l) => l.startedAt! >= since);
    const have = earnedLiveBadges(
      {
        recent: recent.length,
        educational: real.filter((l) => l.category === 'educational').length,
        gaming: real.filter((l) => l.category === 'gaming').length,
        roomFollowers: Math.max(0, ...rooms.map((r) => r.followers)),
        recentViewers: recent.reduce((n, l) => n + (l.totals?.uniqueViewers ?? 0), 0),
        featured: !!row?.featured,
      },
      s.badges,
    );
    return liveBadges(s.badges).filter((b) => have.includes(b.id));
  }

  async creator(ctx: TenantContext, who: string): Promise<LiveCreator> {
    const { net, me } = await this.live.enterSection(ctx);
    const userId = who === 'me' ? ctx.userId : who;
    const [p, eyes] = await Promise.all([this.network.profileOf(userId), this.live.eyes(net, me)]);
    if (!p || p.suspendedAt || eyes.hidden.has(userId)) throw notFound('Person');
    const [live, past, events, replays, rooms, rel, followers, following, badges, own] =
      await Promise.all([
        net.live_sessions.findOne({ hostId: userId, state: 'live' }),
        net.live_sessions
          .find(
            { hostId: userId, state: 'ended', startedAt: { $ne: null } },
            { sort: { startedAt: -1 }, limit: 100 },
          )
          .toArray(),
        this.events.upcoming(net, eyes, { hostId: userId }),
        net.live_replays
          .find({ hostId: userId, state: 'ready' }, { sort: { recordedAt: -1 }, limit: 50 })
          .toArray(),
        net.live_rooms.find({ ownerId: userId }).toArray(),
        userId === ctx.userId ? null : this.network.relationships(ctx.userId, [p]),
        net.network_follows.countDocuments({ targetId: userId, targetType: 'user' }),
        net.network_follows.countDocuments({ followerId: userId, targetType: 'user' }),
        this.badges(net, userId),
        net.live_creators.findOne({ userId: ctx.userId }),
      ]);
    // Only what this person could have watched, so nothing private shows, not even as a number.
    const recent = await this.rooms.pastSeen(net, past, eyes);
    const r = rel?.get(userId) ?? null;
    return {
      person: toPerson(p),
      relationship: r,
      bell: own?.bells?.[userId] ?? 'default',
      bio:
        p.privacy.privateAccount && !r?.following && userId !== ctx.userId ? null : (p.bio ?? null),
      followers,
      following,
      broadcasts: recent.length,
      badges,
      categories: [...new Set(recent.map((x) => x.category))].slice(0, 5),
      live:
        live && this.live.mayWatch(live, p, eyes) ? this.live.card(live, p, ctx.userId, r) : null,
      upcoming: events.filter((e) => e.state === 'scheduled').slice(0, 10),
      recent: recent.slice(0, 12),
      replays: await this.recordings.seen(net, replays, eyes),
      rooms: await this.rooms.seen(net, rooms, eyes),
    };
  }

  // ─── explore ──────────────────────────────────────────────────────────────

  private async prefsOf(net: ScopedDb, userId: string): Promise<LivePrefs> {
    const row = await net.live_creators.findOne({ userId });
    return { ...DEFAULT_PREFS, ...row?.prefs };
  }
  async myPrefs(ctx: TenantContext): Promise<LivePrefs> {
    const { net } = await this.live.enterSection(ctx);
    return this.prefsOf(net, ctx.userId);
  }
  async setPrefs(ctx: TenantContext, body: unknown): Promise<LivePrefs> {
    const { net } = await this.live.enterSection(ctx);
    // An app that doesn't know a choice yet doesn't reset it.
    const prefs = parse(LivePrefsSchema, {
      ...(await this.prefsOf(net, ctx.userId)),
      ...(body as object),
    });
    await net.live_creators.updateOne(
      { userId: ctx.userId },
      { $set: { prefs } },
      { upsert: true },
    );
    return prefs;
  }

  /** People who broadcast to everybody lately, most followed first; featured ones on top. */
  private async creators(net: ScopedDb, eyes: Eyes): Promise<LiveCreatorCard[]> {
    const [hosts, featured] = await Promise.all([
      net.live_sessions
        .aggregate<{ _id: string; n: number; live: string | null }>([
          {
            $match: {
              audience: 'public',
              state: { $in: ['live', 'ended'] },
              startedAt: { $gte: new Date(Date.now() - 90 * DAY) },
            },
          },
          {
            $group: {
              _id: '$hostId',
              n: { $sum: 1 },
              live: { $max: { $cond: [{ $eq: ['$state', 'live'] }, '$_id', null] } },
            },
          },
          { $sort: { n: -1 } },
          { $limit: 200 },
        ])
        .toArray(),
      net.live_creators.find({ featured: true }).toArray(),
    ]);
    const star = new Set(featured.map((f) => f.userId));
    const ids = [...new Set([...star, ...hosts.map((h) => h._id)])];
    if (!ids.length) return [];
    const [people, counts] = await Promise.all([
      net.network_profiles.find({ userId: { $in: ids } }).toArray(),
      net.network_follows
        .aggregate<{ _id: string; n: number }>([
          { $match: { targetType: 'user', targetId: { $in: ids } } },
          { $group: { _id: '$targetId', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const ok = (p: NetworkProfileDoc) =>
      p.userId !== eyes.userId &&
      !p.suspendedAt &&
      !eyes.hidden.has(p.userId) &&
      (!p.privacy.privateAccount || eyes.connected.has(p.userId) || eyes.following.has(p.userId));
    return people
      .filter(ok)
      .map((p) => {
        const h = hosts.find((x) => x._id === p.userId);
        return {
          person: toPerson(p),
          followers: counts.find((c) => c._id === p.userId)?.n ?? 0,
          broadcasts: h?.n ?? 0,
          liveId: h?.live ?? null,
        };
      })
      .sort(
        (a, b) =>
          Number(star.has(b.person.userId)) - Number(star.has(a.person.userId)) ||
          b.followers - a.followers ||
          b.broadcasts - a.broadcasts,
      )
      .slice(0, 12);
  }

  async explore(ctx: TenantContext): Promise<LiveExplore> {
    const { net, me } = await this.live.enterSection(ctx);
    const [prefs, eyes, page] = await Promise.all([
      this.prefsOf(net, ctx.userId),
      this.live.eyes(net, me),
      this.live.list(ctx, { filter: 'popular' }),
    ]);
    const [upcoming, rooms, replayRows, seenRows, creators] = await Promise.all([
      this.events.upcoming(net, eyes, { state: 'scheduled' }),
      this.rooms.list(ctx),
      net.live_replays
        .find(
          { state: 'ready', audience: { $ne: 'private' } },
          { sort: { recordedAt: -1 }, limit: 100 },
        )
        .toArray(),
      prefs.history || prefs.personal
        ? net.live_viewers
            .find(
              { userId: ctx.userId, joins: { $gt: 0 }, removed: false },
              { sort: { _id: -1 }, limit: 30 },
            )
            .toArray()
        : [],
      this.creators(net, eyes),
    ]);
    const watched = seenRows.length
      ? await net.live_sessions
          .find({ _id: { $in: seenRows.map((v) => v.liveId) } }, { projection: { timeline: 0 } })
          .toArray()
      : [];
    const order = new Map(seenRows.map((v, i) => [v.liveId, i]));
    const past = watched
      .filter((l) => l.state === 'ended')
      .sort((a, b) => order.get(a._id)! - order.get(b._id)!);
    // What they chose, and with their agreement what they watched most.
    const liked = new Set<LiveCategory>(prefs.categories);
    if (prefs.personal) for (const c of often(watched)) liked.add(c);
    const others = page.items.filter((l) => !l.isHost);
    return {
      prefs,
      doors: page.doors ?? [],
      trending: [...page.items].sort((a, b) => heat(b) - heat(a)).slice(0, 12),
      following: others.filter((l) => eyes.following.has(l.host.userId)).slice(0, 12),
      forYou: others
        .filter(
          (l) => liked.has(l.category) || (prefs.personal && eyes.connected.has(l.host.userId)),
        )
        .slice(0, 12),
      upcoming: upcoming.filter((e) => Date.parse(e.startsAt) > Date.now()).slice(0, 12),
      creators,
      categories: LIVE_CATEGORY_IDS.map((id) => ({
        id,
        live: page.items.filter((l) => l.category === id).length,
        upcoming: upcoming.filter((e) => e.category === id).length,
      })),
      rooms: rooms.rooms.slice(0, 12),
      replays: (await this.recordings.seen(net, replayRows, eyes))
        .filter((r) => !r.isHost)
        .slice(0, 12),
      watched: prefs.history ? (await this.rooms.pastSeen(net, past, eyes)).slice(0, 12) : [],
    };
  }

  /** What an id in a link or a notification is. Whether it may be opened is asked there. */
  async open(ctx: TenantContext, id: string): Promise<LiveOpen> {
    const { net } = await this.live.enterSection(ctx);
    const only = { projection: { _id: 1 } } as const;
    const [event, replay, room] = await Promise.all([
      net.live_events.findOne({ _id: id }, { projection: { _id: 1, liveId: 1, state: 1 } }),
      net.live_replays.findOne({ _id: id }, only),
      net.live_rooms.findOne({ _id: id }, only),
    ]);
    if (event)
      return event.state === 'live' && event.liveId
        ? { what: 'live', id: event.liveId }
        : { what: 'event', id };
    if (replay) return { what: 'replay', id };
    if (room) return { what: 'room', id };
    return { what: 'live', id };
  }
}

/** People there now count most, then how new it is: ten minutes weigh as much as one person. */
const heat = (l: { viewers: number; startedAt: string | null }) =>
  l.viewers - (Date.now() - Date.parse(l.startedAt ?? '')) / 600_000;

function often(list: Pick<LiveSessionDoc, 'category'>[]): LiveCategory[] {
  const n = new Map<LiveCategory, number>();
  for (const l of list) n.set(l.category, (n.get(l.category) ?? 0) + 1);
  return [...n]
    .filter(([, c]) => c > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([c]) => c);
}
