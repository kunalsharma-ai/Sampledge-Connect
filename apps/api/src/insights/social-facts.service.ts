import { Injectable } from '@nestjs/common';
import {
  ENGAGEMENT_KINDS,
  insightFormatLabel as formatName,
  type HubContentRow,
  type HubMetricId,
  type HubMetricValue,
  type HubStoryRow,
  type HubStoryRun,
  type HubTopic,
  type InsightContent,
  type InsightCount,
  type InsightTotals,
  type InsightsDashboard,
} from '@sampledge/contracts';
import type { ScopedDb } from '../database/tenant-db.js';
import { visibleCard } from '../network/discovery-index.js';
import {
  COMMENT_KINDS,
  InsightsService,
  REACTION_KINDS,
  REPLY_KINDS,
  SHARE_KINDS,
} from './insights.service.js';
import { localTime, only, ratio, share, Tally, weekdayOf } from './day-math.js';
import type { Fact, Span } from './hub-types.js';

const MAX_MS = 10_000;
/** A visit counts as coming from a post seen this long before, a follow this long. */
const VISIT_MS = 30 * 60_000;
const FOLLOW_MS = 86_400_000;
/** Groups of fewer followers than this are never shown on their own. */
const SMALLEST_GROUP = 3;
const MAX_STORIES = 60;

/**
 * Everything around a SampConnect Network profile: audience, networking, posts and stories
 * (docs/insights.md). Built on InsightsService.compute, which stays the one place events are
 * counted; this adds what the older dashboard did not have.
 */
@Injectable()
export class SocialFactsService {
  constructor(private readonly insights: InsightsService) {}

  async social(net: ScopedDb, owner: string, s: Span): Promise<Fact> {
    const r = s.range;
    const [{ dashboard: d, byDay, content }, links, audience, network, posts, stories] =
      await Promise.all([
        this.insights.compute(net, owner, s.tz, r),
        this.fromPosts(net, owner, s),
        this.audience(net, owner, s),
        this.networking(net, owner, s),
        this.posts(net, owner, s),
        this.stories(net, owner, s),
      ]);

    const tally = (kinds: readonly string[]): HubMetricValue => {
      const t = new Tally(r);
      for (const [day, m] of byDay)
        t.add(
          day,
          kinds.reduce((n, k) => n + (m.get(k) ?? 0), 0),
        );
      return t.value();
    };
    // Figures that exist only as a whole (unique people, rates) come from the dashboard's totals.
    const whole = (k: keyof InsightTotals): HubMetricValue =>
      only(d.totals[k] as number | null, d.previous[k] as number | null);
    const followers: HubMetricValue = {
      value: d.totals.followers,
      previous: d.previous.followers,
      series: d.daily.map((x) => x.followers),
      previousSeries: d.previousDaily.map((x) => x.followers),
    };
    const gained = tally(['follower.gained']);
    const lost = tally(['follower.lost']);
    const minus = (a: HubMetricValue, b: HubMetricValue): HubMetricValue => ({
      value: a.value! - b.value!,
      previous: a.previous! - b.previous!,
      series: a.series!.map((v, i) => v - b.series![i]!),
      previousSeries: a.previousSeries!.map((v, i) => v - b.previousSeries![i]!),
    });
    const startFollowers = [d.daily, d.previousDaily].map((days) =>
      days[0] ? days[0].followers - days[0].followersGained + days[0].followersLost : 0,
    );
    const items = content.filter((c) => c.subjectType === 'post');
    const storyInteractions = tally([
      'status.reaction',
      'status.comment',
      'status.reply',
      'status.share',
    ]);

    const metrics: Fact['metrics'] = {
      followers,
      followersGained: gained,
      followersLost: lost,
      netFollowers: minus(gained, lost),
      audienceGrowth: whole('audienceGrowthPct'),
      audienceRetention: only(
        share(startFollowers[0]! - audience.lostOld[0]!, startFollowers[0]!),
        share(startFollowers[1]! - audience.lostOld[1]!, startFollowers[1]!),
      ),
      audienceEngaged: audience.engaged,
      profileVisitors: whole('uniqueProfileVisitors'),
      returningVisitors: audience.returning,
      connectionsGained: tally(['connection.gained']),
      connectionsLost: tally(['connection.lost']),
      connections: network.connections(
        minus(tally(['connection.gained']), tally(['connection.lost'])),
      ),
      requestsReceived: tally(['connection.request_received']),
      ...network.metrics,
      profileVisits: tally(['profile.visit']),
      searchAppearances: tally(['profile.impression']),
      profileClicks: tally(['profile.link_click']),
      visitConversion: whole('followerConversion'),
      postsPublished: tally(['post.published']),
      ...posts.metrics,
      postImpressions: tally(['post.impression']),
      postReach: whole('postReach'),
      reach: whole('reach'),
      impressions: tally(['post.impression', 'status.view']),
      engagements: tally(ENGAGEMENT_KINDS),
      engagementRate: whole('engagementRate'),
      reachEngagementRate: whole('reachEngagementRate'),
      engagementPerPost: only(
        ratio(
          items.reduce((n, c) => n + c.engagements, 0),
          items.length,
        ),
      ),
      reactions: tally(REACTION_KINDS),
      comments: tally(COMMENT_KINDS),
      replies: tally(REPLY_KINDS),
      shares: tally(SHARE_KINDS),
      reposts: tally(['post.repost', 'post.quote']),
      saves: tally(['post.save']),
      linkClicks: tally(['post.link_click']),
      videoWatch: tally(['post.video_watch']),
      visitsFromPosts: links.visits,
      followsFromPosts: links.follows,
      storiesPublished: tally(['status.published']),
      storyViews: tally(['status.view']),
      storyViewers: whole('uniqueStatusViewers'),
      storyReplies: tally(['status.reply', 'status.comment']),
      storyReactions: tally(['status.reaction']),
      storyShares: tally(['status.share']),
      storyInteractions,
      storyEngagementRate: only(
        share(storyInteractions.value!, d.totals.statusViews),
        share(storyInteractions.previous!, d.previous.statusViews),
      ),
      storyCompletion: stories.completion,
      storiesLive: only(stories.live),
    };

    const rows: HubContentRow[] = content.map((c) => ({
      ...c,
      follows: links.followsBy.get(c.subjectId) ?? 0,
    }));
    return {
      metrics,
      breakdowns: {
        ...this.breakdowns(d, content),
        ...audience.breakdowns,
        circles: network.circles,
      },
      heatmaps: {
        audience: {
          title: 'When people interact with you',
          noun: 'interactions',
          grid: d.audience.activeHours,
        },
        publishing: this.publishingGrid(posts.published),
      },
      content: rows,
      topics: this.topics(content, posts.tags),
      publishing: posts.published.map((p) => {
        const c = content.find((x) => x.subjectId === p.id);
        return {
          weekday: p.weekday,
          hour: p.hour,
          impressions: c?.impressions ?? 0,
          engagements: c?.engagements ?? 0,
        };
      }),
      stories: this.storyRows(content, stories),
      storyRuns: stories.runs,
    };
  }

  private breakdowns(d: InsightsDashboard, content: InsightContent[]): Fact['breakdowns'] {
    const byFormat = new Map<string, number>();
    for (const c of content) {
      const k = c.subjectType === 'status' ? `story-${c.format}` : c.format;
      byFormat.set(k, (byFormat.get(k) ?? 0) + c.engagements);
    }
    const name = (f: string) =>
      f.startsWith('story-') ? `Story: ${formatName(f.slice(6)).toLowerCase()}` : formatName(f);
    return {
      engagementMix: { title: 'Interactions by type', items: d.engagementMix },
      reactionTypes: { title: 'Reactions', items: d.reactionTypes },
      profileLinks: { title: 'Clicks on your profile', items: d.profileLinks },
      engagementByFormat: {
        title: 'Interactions by content type',
        items: [...byFormat]
          .filter(([, n]) => n > 0)
          .map(([key, count]) => ({ key, label: name(key), count }))
          .sort((a, b) => b.count - a.count),
      },
      formatAverage: {
        title: 'Average interactions per post, by format',
        items: d.formats
          .map((f) => ({ key: f.format, label: formatName(f.format), count: f.avgEngagements }))
          .sort((a, b) => b.count - a.count),
        note: d.formats
          .map((f) => `${formatName(f.format)}: ${f.items} ${f.items === 1 ? 'post' : 'posts'}`)
          .join(' · '),
      },
      formatReach: {
        title: 'Impressions by format',
        items: d.formats
          .filter((f) => f.impressions > 0)
          .map((f) => ({ key: f.format, label: formatName(f.format), count: f.impressions }))
          .sort((a, b) => b.count - a.count),
      },
      countries: {
        title: 'Countries',
        items: d.audience.countries,
        note: `From the ${d.audience.withLocation} of ${d.audience.followers} followers who show their location to everyone.`,
      },
      cities: {
        title: 'Cities',
        items: d.audience.cities,
        note: 'Cities with fewer than 3 followers are counted under Other.',
      },
      segments: {
        title: 'Who interacts: people',
        items: d.audience.segments.map(({ key, label, count }) => ({ key, label, count })),
        note: 'By how people are related to you now.',
      },
      segmentInteractions: {
        title: 'Who interacts: how often',
        items: d.audience.segments.map((x) => ({
          key: x.key,
          label: x.label,
          count: x.interactions,
        })),
      },
    };
  }

  // ─── what a post led to ───────────────────────────────────────────────────

  /** Visits and follows by people who had just seen a post (the latest one gets the credit). */
  private async fromPosts(net: ScopedDb, owner: string, s: Span) {
    const acts = await net.insight_events
      .find(
        {
          ownerId: owner,
          at: { $gte: s.start, $lt: s.end },
          kind: { $in: ['profile.visit', 'follower.gained'] },
          actorId: { $ne: null },
        } as never,
        { projection: { kind: 1, actorId: 1, at: 1 }, sort: { at: 1 }, limit: 20_000 },
      )
      .toArray();
    const visits = new Tally(s.range);
    const follows = new Tally(s.range);
    const followsBy = new Map<string, number>();
    const who = [...new Set(acts.map((a) => a.actorId!))];
    if (who.length) {
      const seen = await net.insight_events
        .find(
          {
            ownerId: owner,
            at: { $gte: new Date(s.start.getTime() - FOLLOW_MS), $lt: s.end },
            kind: { $in: ['post.impression', 'post.view'] },
            actorId: { $in: who },
          } as never,
          {
            projection: { actorId: 1, subjectId: 1, at: 1 },
            sort: { at: 1 },
            limit: 100_000,
            maxTimeMS: MAX_MS,
          },
        )
        .toArray();
      const by = Map.groupBy(seen, (x) => x.actorId!);
      for (const a of acts) {
        const last = (by.get(a.actorId!) ?? []).findLast((x) => x.at <= a.at);
        if (!last) continue;
        const gap = a.at.getTime() - last.at.getTime();
        const day = localTime(a.at, s.tz).day;
        if (a.kind === 'profile.visit') {
          if (gap <= VISIT_MS) visits.add(day);
        } else if (gap <= FOLLOW_MS) {
          follows.add(day);
          if (a.at >= s.current)
            followsBy.set(last.subjectId, (followsBy.get(last.subjectId) ?? 0) + 1);
        }
      }
    }
    return { visits: visits.value(), follows: follows.value(), followsBy };
  }

  // ─── audience ─────────────────────────────────────────────────────────────

  private async audience(net: ScopedDb, owner: string, s: Span) {
    const opts = { maxTimeMS: MAX_MS };
    const day = { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: s.tz } };
    const inside = (from: Date, to: Date) => ({
      $and: [{ $gte: ['$at', from] }, { $lt: ['$at', to] }],
    });
    const [visitors, engaged, lostRows, followers] = await Promise.all([
      net.insight_events
        .aggregate<{ now: number; before: number }>(
          [
            {
              $match: {
                ownerId: owner,
                at: { $lt: s.end },
                kind: 'profile.visit',
                actorId: { $ne: null },
              },
            },
            {
              $group: {
                _id: '$actorId',
                first: { $min: day },
                now: { $max: { $cond: [inside(s.current, s.end), day, null] } },
                before: { $max: { $cond: [inside(s.start, s.current), day, null] } },
              },
            },
            {
              $group: {
                _id: null,
                now: { $sum: { $cond: [{ $gt: ['$now', '$first'] }, 1, 0] } },
                before: { $sum: { $cond: [{ $gt: ['$before', '$first'] }, 1, 0] } },
              },
            },
          ],
          opts,
        )
        .toArray(),
      net.insight_events
        .aggregate<{ _id: boolean; n: number }>(
          [
            {
              $match: {
                ownerId: owner,
                at: { $gte: s.start, $lt: s.end },
                kind: { $in: [...ENGAGEMENT_KINDS] },
                actorId: { $nin: [null, owner] },
              },
            },
            {
              $group: {
                _id: { a: '$actorId', p: { $gte: ['$at', s.current] } },
                v: { $sum: '$value' },
              },
            },
            // Undone likes don't count.
            { $match: { v: { $gt: 0 } } },
            { $group: { _id: '$_id.p', n: { $sum: 1 } } },
          ],
          opts,
        )
        .toArray(),
      // The key of an unfollow holds when that follow began (insight-events.ts).
      net.insight_events
        .find(
          { ownerId: owner, kind: 'follower.lost', at: { $gte: s.start, $lt: s.end } },
          { projection: { key: 1, at: 1 }, limit: 50_000 },
        )
        .toArray(),
      net.network_follows
        .find(
          { targetType: 'user', targetId: owner },
          { projection: { followerId: 1 }, limit: 20_000 },
        )
        .toArray(),
    ]);
    const lostOld = [0, 0];
    for (const l of lostRows) {
      const began = Number(l.key.split(':').at(-1));
      const now = l.at >= s.current;
      if (began < (now ? s.current : s.start).getTime()) lostOld[now ? 0 : 1]!++;
    }

    // Work and languages of followers: only what they show to everyone, never a small group.
    const ids = followers.map((f) => f.followerId);
    const industries = new Map<string, number>();
    const titles = new Map<string, number>();
    const regions = new Map<string, number>();
    const languages = new Map<string, number>();
    if (ids.length) {
      const [profiles, users] = await Promise.all([
        net.network_profiles
          .find({ userId: { $in: ids }, suspendedAt: null } as never, {
            projection: { userId: 1, privacy: 1, discovery: 1 },
            maxTimeMS: MAX_MS,
          })
          .toArray(),
        net.users
          .find({ _id: { $in: ids }, 'profileSections.languages.0': { $exists: true } } as never, {
            projection: { 'profileSections.languages.name': 1, 'profilePrivacy.languages': 1 },
            maxTimeMS: MAX_MS,
          })
          .toArray(),
      ]);
      const stranger = { self: false, connection: false, following: false };
      const bump = (m: Map<string, number>, k: string | null | undefined) => {
        const v = k?.trim();
        if (v) m.set(v, (m.get(v) ?? 0) + 1);
      };
      const open = new Set<string>();
      for (const p of profiles) {
        const card = visibleCard(p, owner, stranger);
        if (!p.privacy.privateAccount && p.discovery?.vis !== 'connections') open.add(p.userId);
        bump(industries, card.industry);
        bump(titles, card.title);
        bump(regions, card.region);
      }
      for (const u of users) {
        if ((u.profilePrivacy?.languages ?? 'everyone') !== 'everyone' || !open.has(u._id))
          continue;
        const list = (u.profileSections as { languages?: { name: string }[] } | undefined)
          ?.languages;
        for (const n of new Set((list ?? []).map((l) => l.name.trim()))) bump(languages, n);
      }
    }
    const note = 'Only what followers show to everyone. Groups smaller than 3 are left out.';
    const group = (title: string, m: Map<string, number>) => ({
      title,
      items: [...m]
        .filter(([, n]) => n >= SMALLEST_GROUP)
        .map(([label, count]): InsightCount => ({ key: label.toLowerCase(), label, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 12),
      note,
    });
    const v = visitors[0];
    return {
      returning: only(v?.now ?? 0, v?.before ?? 0),
      engaged: only(engaged.find((x) => x._id)?.n ?? 0, engaged.find((x) => !x._id)?.n ?? 0),
      lostOld,
      breakdowns: {
        industries: group('Industries', industries),
        professions: group('Professions', titles),
        regions: group('Regions', regions),
        languages: group('Languages', languages),
      } as Fact['breakdowns'],
    };
  }

  // ─── networking ───────────────────────────────────────────────────────────

  private async networking(net: ScopedDb, owner: string, s: Span) {
    const [now, since, sent, pending, circles] = await Promise.all([
      net.network_connections.countDocuments({ userId: owner }),
      net.insight_events
        .aggregate<{ _id: string; v: number }>([
          {
            $match: {
              ownerId: owner,
              kind: { $in: ['connection.gained', 'connection.lost'] },
              at: { $gte: s.end },
            },
          },
          { $group: { _id: '$kind', v: { $sum: '$value' } } },
        ])
        .toArray(),
      net.network_requests
        .find(
          { fromUserId: owner, createdAt: { $gte: s.start, $lt: s.end } },
          { projection: { status: 1, createdAt: 1 }, limit: 20_000 },
        )
        .toArray(),
      net.network_requests.countDocuments({ toUserId: owner, status: 'pending' }),
      net.network_connections
        .aggregate<{ _id: string; n: number }>([
          { $match: { userId: owner } },
          { $group: { _id: '$circle', n: { $sum: 1 } } },
        ])
        .toArray(),
    ]);
    const later =
      (since.find((x) => x._id === 'connection.gained')?.v ?? 0) -
      (since.find((x) => x._id === 'connection.lost')?.v ?? 0);
    const out = new Tally(s.range);
    const yes = [0, 0];
    const all = [0, 0];
    for (const r of sent) {
      out.add(localTime(r.createdAt, s.tz).day);
      const i = r.createdAt >= s.current ? 0 : 1;
      all[i]!++;
      if (r.status === 'accepted') yes[i]!++;
    }
    return {
      metrics: {
        requestsSent: out.value(),
        requestsPending: only(pending),
        requestAcceptRate: only(share(yes[0]!, all[0]!), share(yes[1]!, all[1]!)),
      } as Partial<Record<HubMetricId, HubMetricValue>>,
      circles: {
        title: 'Your connections',
        items: circles
          .map((c) => ({
            key: c._id,
            label: c._id === 'friends' ? 'Friends' : 'Business',
            count: c.n,
          }))
          .sort((a, b) => b.count - a.count),
        note: 'As they are now.',
      },
      /** The running total, rebuilt backwards from the number there is now. */
      connections: (change: HubMetricValue): HubMetricValue => {
        const back = (end: number, xs: number[]) => {
          const series = Array<number>(xs.length);
          let v = end;
          for (let i = xs.length - 1; i >= 0; i--) {
            series[i] = Math.max(0, v);
            v -= xs[i]!;
          }
          return { series, before: Math.max(0, v) };
        };
        const cur = back(now - later, change.series!);
        const prev = back(cur.before, change.previousSeries!);
        return {
          value: Math.max(0, now - later),
          previous: cur.before,
          series: cur.series,
          previousSeries: prev.series,
        };
      },
    };
  }

  // ─── posts ────────────────────────────────────────────────────────────────

  private async posts(net: ScopedDb, owner: string, s: Span) {
    const [scheduled, draft, mentions, published] = await Promise.all([
      net.posts.countDocuments({ authorId: owner, status: 'scheduled' }),
      net.posts.countDocuments({ authorId: owner, status: 'draft' }),
      net.posts
        .find(
          {
            mentionIds: owner,
            authorId: { $ne: owner },
            status: 'published',
            // A post you can't open is not counted either.
            $or: [
              { audience: { $in: ['public', 'followers', 'connections'] } },
              { audience: 'selected', userIds: owner },
            ],
            createdAt: { $gte: s.start, $lt: s.end },
          } as never,
          { projection: { createdAt: 1 }, limit: 20_000 },
        )
        .toArray(),
      net.insight_subjects
        .find(
          {
            ownerId: owner,
            subjectType: 'post',
            createdAt: { $gte: s.current, $lt: s.end },
            deletedAt: null,
          },
          { projection: { subjectId: 1, createdAt: 1 }, limit: 5000 },
        )
        .toArray(),
    ]);
    const m = new Tally(s.range);
    for (const x of mentions) m.add(localTime(x.createdAt, s.tz).day);
    const tags = await net.posts
      .find({ authorId: owner, 'hashtags.0': { $exists: true } } as never, {
        projection: { hashtags: 1 },
        sort: { _id: -1 },
        limit: 5000,
      })
      .toArray();
    return {
      metrics: {
        postsScheduled: only(scheduled),
        postsDraft: only(draft),
        mentions: m.value(),
      } as Partial<Record<HubMetricId, HubMetricValue>>,
      published: published.map((p) => {
        const at = localTime(p.createdAt, s.tz);
        return { id: p.subjectId, weekday: weekdayOf(at.day), hour: at.hour };
      }),
      tags: new Map(tags.map((p) => [p._id, p.hashtags])),
    };
  }

  private publishingGrid(published: { weekday: number; hour: number }[]) {
    const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    for (const p of published) grid[p.weekday]![p.hour]!++;
    return { title: 'When you publish', noun: 'posts', grid };
  }

  private topics(content: InsightContent[], tags: Map<string, string[]>): HubTopic[] {
    const by = new Map<string, { posts: number; engagements: number }>();
    for (const c of content) {
      if (c.subjectType !== 'post' || c.deleted) continue;
      for (const t of new Set(tags.get(c.subjectId) ?? [])) {
        const x = by.get(t) ?? { posts: 0, engagements: 0 };
        x.posts++;
        x.engagements += c.engagements;
        by.set(t, x);
      }
    }
    return [...by]
      .map(([tag, x]) => ({ tag, ...x, avgEngagements: ratio(x.engagements, x.posts) ?? 0 }))
      .sort((a, b) => b.engagements - a.engagements || b.posts - a.posts)
      .slice(0, 20);
  }

  // ─── stories ──────────────────────────────────────────────────────────────

  private async stories(net: ScopedDb, owner: string, s: Span) {
    const [live, rows, subjects, statuses] = await Promise.all([
      net.network_statuses.countDocuments({
        authorId: owner,
        expiresAt: { $gt: new Date() },
        expiredAt: null,
      } as never),
      net.insight_events
        .aggregate<{ _id: { s: string; p: boolean }; viewers: number; done: number }>(
          [
            {
              $match: {
                ownerId: owner,
                at: { $gte: s.start, $lt: s.end },
                kind: { $in: ['status.view', 'status.complete'] },
                actorId: { $ne: null },
              },
            },
            {
              $group: {
                _id: { s: '$subjectId', a: '$actorId', p: { $gte: ['$at', s.current] } },
                done: { $max: { $cond: [{ $eq: ['$kind', 'status.complete'] }, 1, 0] } },
              },
            },
            {
              $group: {
                _id: { s: '$_id.s', p: '$_id.p' },
                viewers: { $sum: 1 },
                done: { $sum: '$done' },
              },
            },
          ],
          { maxTimeMS: MAX_MS },
        )
        .toArray(),
      net.insight_subjects
        .find(
          {
            ownerId: owner,
            subjectType: 'status',
            createdAt: { $gte: s.current, $lt: s.end },
          },
          { sort: { createdAt: -1 }, limit: MAX_STORIES },
        )
        .toArray(),
      net.network_statuses
        .find(
          { authorId: owner },
          { projection: { expiresAt: 1 }, sort: { createdAt: -1 }, limit: 200 },
        )
        .toArray(),
    ]);
    // Completion exists from the first viewer who was seen reaching the end.
    const rate = (now: boolean) => {
      const m = rows.filter((x) => x._id.p === now && x.done > 0);
      return share(
        m.reduce((n, x) => n + x.done, 0),
        m.reduce((n, x) => n + x.viewers, 0),
      );
    };
    const ids = subjects.map((x) => x.subjectId);
    const views = ids.length
      ? await net.insight_events
          .aggregate<{ _id: { s: string; a: string } }>(
            [
              {
                $match: {
                  ownerId: owner,
                  subjectId: { $in: ids },
                  kind: 'status.view',
                  actorId: { $ne: null },
                },
              },
              { $group: { _id: { s: '$subjectId', a: '$actorId' } } },
              { $limit: 100_000 },
            ],
            { maxTimeMS: MAX_MS },
          )
          .toArray()
      : [];
    const who = new Map<string, Set<string>>();
    for (const v of views) {
      if (!who.has(v._id.s)) who.set(v._id.s, new Set());
      who.get(v._id.s)!.add(v._id.a);
    }
    const byDay = Map.groupBy(subjects.toReversed(), (x) => localTime(x.createdAt, s.tz).day);
    const frameOf = new Map<string, number>();
    const runs: HubStoryRun[] = [];
    for (const [day, list] of byDay) {
      list.forEach((x, i) => frameOf.set(x.subjectId, i + 1));
      if (list.length < 2) continue;
      const first = who.get(list[0]!.subjectId) ?? new Set<string>();
      runs.push({
        day,
        frames: list.map((x) => {
          const v = who.get(x.subjectId) ?? new Set<string>();
          return {
            subjectId: x.subjectId,
            viewers: v.size,
            retained: share([...v].filter((a) => first.has(a)).length, first.size),
          };
        }),
      });
    }
    return {
      live,
      completion: only(rate(true), rate(false)),
      rates: new Map(
        rows
          .filter((x) => x._id.p && x.done > 0)
          .map((x) => [x._id.s, share(x.done, x.viewers)] as const),
      ),
      frameOf,
      runs: runs.reverse().slice(0, 14),
      expires: new Map(statuses.map((x) => [x._id, x.expiresAt.toISOString()])),
    };
  }

  private storyRows(
    content: InsightContent[],
    st: Awaited<ReturnType<SocialFactsService['stories']>>,
  ): HubStoryRow[] {
    return content
      .filter((c) => c.subjectType === 'status')
      .map((c) => ({
        ...c,
        completionRate: st.rates.get(c.subjectId) ?? null,
        frame: st.frameOf.get(c.subjectId) ?? 1,
        expiresAt: st.expires.get(c.subjectId) ?? null,
      }))
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
      .slice(0, MAX_STORIES);
  }

  /** One item's extra figures for its detail view. */
  async itemExtras(net: ScopedDb, owner: string, type: 'post' | 'status', id: string) {
    const seen = await net.insight_events
      .find(
        {
          ownerId: owner,
          subjectId: id,
          kind: { $in: ['post.impression', 'post.view', 'status.view', 'status.complete'] },
          actorId: { $ne: null },
        } as never,
        { projection: { actorId: 1, at: 1, kind: 1 }, sort: { at: 1 }, limit: 20_000 },
      )
      .toArray();
    const viewers = new Set(seen.map((x) => x.actorId!));
    const done = new Set(seen.filter((x) => x.kind === 'status.complete').map((x) => x.actorId));
    let follows = 0;
    let visits = 0;
    if (type === 'post' && seen.length) {
      const first = seen[0]!.at;
      const acts = await net.insight_events
        .find(
          {
            ownerId: owner,
            at: { $gte: first },
            kind: { $in: ['profile.visit', 'follower.gained'] },
            actorId: { $in: [...viewers] },
          } as never,
          { projection: { actorId: 1, at: 1, kind: 1 }, limit: 20_000 },
        )
        .toArray();
      const by = Map.groupBy(seen, (x) => x.actorId!);
      for (const a of acts) {
        const last = by.get(a.actorId!)!.findLast((x) => x.at <= a.at);
        if (!last) continue;
        const gap = a.at.getTime() - last.at.getTime();
        if (a.kind === 'profile.visit') visits += gap <= VISIT_MS ? 1 : 0;
        else follows += gap <= FOLLOW_MS ? 1 : 0;
      }
    }
    return {
      follows,
      profileVisits: visits,
      completionRate: done.size ? share(done.size, viewers.size) : null,
    };
  }
}
