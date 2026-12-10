import { Controller, Get, Header, Injectable, UseGuards } from '@nestjs/common';
import {
  ENGAGEMENT_KINDS,
  type HomePerson,
  type HomeSummary,
  type HomeUpdateGroup,
  type HomeUpdates,
} from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { ScopedDb } from '../database/tenant-db.js';
import type { NetworkProfileDoc } from '../database/documents.js';
import { NetworkService } from '../network/network.service.js';
import { StatusService } from '../network/status.service.js';
import { PostsService } from '../posts/posts.service.js';
import { InsightsService } from './insights.service.js';

const DAY = 86_400_000;

/**
 * The Home dashboard's social overview (docs/home.md): your network profile and photo,
 * connections/followers/following, what is waiting for you, and a 7-day growth teaser.
 * Works in the personal space and in a work space linked to its network profile, so both
 * accounts show the same numbers. Cheap counts only; the full report is Analytics & Insights.
 */
@Injectable()
export class HomeSummaryService {
  constructor(
    private readonly insights: InsightsService,
    private readonly network: NetworkService,
    private readonly statuses: StatusService,
    private readonly posts: PostsService,
  ) {}

  async summary(ctx: TenantContext, now = new Date()): Promise<HomeSummary> {
    const generatedAt = now.toISOString();
    const link = await this.network.linkStatus(ctx);
    if (!link.linked)
      return {
        linked: false,
        allowed: link.allowed,
        profile: null,
        counts: null,
        growth: null,
        updates: null,
        generatedAt,
      };
    const { net, ownerId } = await this.insights.ownerFor(ctx);
    const me = await net.network_profiles.findOne({ userId: ownerId });
    if (!me)
      return {
        linked: false,
        allowed: true,
        profile: null,
        counts: null,
        growth: null,
        updates: null,
        generatedAt,
      };

    const weekAgo = new Date(now.getTime() - 7 * DAY);
    const twoWeeksAgo = new Date(now.getTime() - 14 * DAY);
    const hidden = await this.hidden(net, ownerId);
    const notHidden = (field: string) => ({ [field]: { $nin: [...hidden] } });

    const [base, pendingConnections, pendingFollows, newFollowers, postsThisWeek, events] =
      await Promise.all([
        this.network.counts(ownerId),
        net.network_requests.countDocuments({
          toUserId: ownerId,
          status: 'pending',
          ...notHidden('fromUserId'),
        }),
        net.network_follow_requests.countDocuments({
          targetId: ownerId,
          ...notHidden('followerId'),
        }),
        net.network_follows.countDocuments({
          targetType: 'user',
          targetId: ownerId,
          createdAt: { $gte: weekAgo },
          ...notHidden('followerId'),
        }),
        net.posts.countDocuments({
          authorId: ownerId,
          status: 'published',
          publishAt: { $gte: weekAgo, $lte: now },
        }),
        net.insight_events
          .aggregate<{ _id: { k: string; d: number }; v: number }>(
            [
              {
                $match: {
                  ownerId,
                  at: { $gte: twoWeeksAgo, $lt: now },
                  kind: { $in: ['follower.gained', 'profile.visit', ...ENGAGEMENT_KINDS] },
                },
              },
              {
                $group: {
                  _id: {
                    k: '$kind',
                    // Whole days back from now: 0 = the last 24 hours … 13.
                    d: {
                      $floor: { $divide: [{ $subtract: [now, '$at'] }, DAY] },
                    },
                  },
                  v: { $sum: '$value' },
                },
              },
            ],
            { maxTimeMS: 5_000 },
          )
          .toArray()
          .catch(() => []),
      ]);

    const engagement = new Set<string>(ENGAGEMENT_KINDS);
    const daily = Array.from({ length: 7 }, () => 0);
    let followersGained = 0;
    let followersGainedBefore = 0;
    let profileViews = 0;
    let profileViewsBefore = 0;
    let engagements = 0;
    let engagementsBefore = 0;
    for (const r of events) {
      const recent = r._id.d < 7;
      if (r._id.k === 'follower.gained') {
        if (recent) {
          followersGained += r.v;
          daily[6 - r._id.d] = (daily[6 - r._id.d] ?? 0) + r.v;
        } else followersGainedBefore += r.v;
      } else if (r._id.k === 'profile.visit') {
        if (recent) profileViews += r.v;
        else profileViewsBefore += r.v;
      } else if (engagement.has(r._id.k)) {
        if (recent) engagements += r.v;
        else engagementsBefore += r.v;
      }
    }
    const any = events.length > 0;
    const updates = await this.updates(net, ownerId, hidden, now).catch(() => null);

    return {
      linked: true,
      allowed: true,
      profile: {
        userId: me.userId,
        displayName: me.displayName,
        handle: me.handle,
        headline: me.headline || null,
        avatarUrl: me.avatarUrl ?? null,
      },
      counts: {
        ...base,
        pendingConnections,
        pendingFollows,
        newFollowers,
        profileViews: Math.max(0, profileViews),
        postsThisWeek,
      },
      growth: any
        ? {
            followersGained: Math.max(0, followersGained),
            followersGainedBefore: Math.max(0, followersGainedBefore),
            profileViews: Math.max(0, profileViews),
            profileViewsBefore: Math.max(0, profileViewsBefore),
            engagements: Math.max(0, engagements),
            engagementsBefore: Math.max(0, engagementsBefore),
            daily: daily.map((n) => Math.max(0, n)),
          }
        : null,
      updates,
      generatedAt,
    };
  }

  /** What's new for you, with the newest people behind each update. */
  private async updates(
    net: ScopedDb,
    me: string,
    hidden: Set<string>,
    now: Date,
  ): Promise<HomeUpdates> {
    const weekAgo = new Date(now.getTime() - 7 * DAY);
    const dayAgo = new Date(now.getTime() - DAY);
    const nin = { $nin: [...hidden] };
    const [follows, connections, requests, followRequests, myConnections, myFollowing, feed] =
      await Promise.all([
        net.network_follows
          .find(
            { targetType: 'user', targetId: me, createdAt: { $gte: weekAgo }, followerId: nin },
            { sort: { createdAt: -1 }, limit: 200 },
          )
          .toArray(),
        net.network_connections
          .find(
            { userId: me, connectedAt: { $gte: weekAgo }, otherUserId: nin },
            { sort: { connectedAt: -1 }, limit: 200 },
          )
          .toArray(),
        net.network_requests
          .find(
            { toUserId: me, status: 'pending', fromUserId: nin },
            { sort: { createdAt: -1 }, limit: 200 },
          )
          .toArray(),
        net.network_follow_requests
          .find({ targetId: me, followerId: nin }, { sort: { createdAt: -1 }, limit: 200 })
          .toArray(),
        net.network_connections.find({ userId: me }, { limit: 5000 }).toArray(),
        net.network_follows.find({ followerId: me, targetType: 'user' }, { limit: 5000 }).toArray(),
        this.statuses.feedFor(me).catch(() => ({ mine: [], people: [] })),
      ]);

    // Others' posts in the last day that you may see.
    const authors = [
      ...new Set([
        ...myConnections.map((c) => c.otherUserId),
        ...myFollowing.map((f) => f.targetId),
      ]),
    ].filter((id) => !hidden.has(id) && id !== me);
    const recent = authors.length
      ? await net.posts
          .find(
            {
              authorId: { $in: authors },
              status: 'published',
              archivedAt: null,
              publishAt: { $gte: dayAgo, $lte: now },
            },
            { sort: { publishAt: -1 }, limit: 100 },
          )
          .toArray()
      : [];
    const seenPosts = [];
    for (const p of recent) if (await this.posts.canSeePost(p, me)) seenPosts.push(p);

    type Row = { id: string; at: Date };
    const asks: Row[] = [
      ...requests.map((r) => ({ id: r.fromUserId, at: r.createdAt })),
      ...followRequests.map((r) => ({ id: r.followerId, at: r.createdAt })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime());
    const groups: Record<'followers' | 'connections' | 'requests' | 'posts', Row[]> = {
      followers: follows.map((f) => ({ id: f.followerId, at: f.createdAt })),
      connections: connections.map((c) => ({ id: c.otherUserId, at: c.connectedAt })),
      requests: asks,
      posts: seenPosts.map((p) => ({ id: p.authorId, at: p.publishAt ?? now })),
    };
    const ids = new Set<string>();
    for (const rows of Object.values(groups)) for (const r of first(rows)) ids.add(r.id);
    const profiles = ids.size
      ? await net.network_profiles.find({ userId: { $in: [...ids] } }).toArray()
      : [];
    const byId = new Map(profiles.map((p) => [p.userId, p]));
    const group = (rows: Row[], count = rows.length): HomeUpdateGroup => ({
      count,
      people: first(rows)
        .map((r) => person(byId.get(r.id), r.at))
        .filter((p): p is HomePerson => !!p),
    });

    const statusPeople = feed.people.filter((p) => !hidden.has(p.person.userId));
    return {
      newFollowers: group(groups.followers),
      newConnections: group(groups.connections),
      requests: group(groups.requests),
      posts: {
        count: seenPosts.length,
        // One bubble per author.
        people: group(uniqueBy(groups.posts)).people,
      },
      statuses: {
        count: statusPeople.length,
        unseen: statusPeople.reduce((n, p) => n + p.unseen, 0),
        mine: feed.mine.length,
        people: statusPeople.slice(0, 8).map((p) => ({
          userId: p.person.userId,
          displayName: p.person.displayName,
          avatarUrl: p.person.avatarUrl ?? null,
          avatarColor: p.person.avatarColor,
          at: p.latestAt,
          unseen: p.unseen,
        })),
      },
    };
  }

  /** People blocked either way: never counted in your requests or new followers. */
  private async hidden(net: ScopedDb, me: string): Promise<Set<string>> {
    const rows = await net.network_blocks
      .find({ $or: [{ userId: me }, { blockedUserId: me }] }, { limit: 5000 })
      .toArray();
    return new Set(rows.map((r) => (r.userId === me ? r.blockedUserId : r.userId)));
  }
}

/** The newest few, one per person. */
function first<T extends { id: string }>(rows: T[]): T[] {
  return uniqueBy(rows).slice(0, 8);
}

function uniqueBy<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

function person(p: NetworkProfileDoc | undefined, at: Date): HomePerson | null {
  if (!p) return null;
  return {
    userId: p.userId,
    displayName: p.displayName,
    avatarUrl: p.avatarUrl ?? null,
    avatarColor: p.avatarColor,
    at: at.toISOString(),
  };
}

@Controller('v1/network/home')
@UseGuards(AuthGuard)
export class HomeSummaryController {
  constructor(private readonly home: HomeSummaryService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  summary(@Ctx() ctx: TenantContext) {
    return this.home.summary(ctx);
  }
}
