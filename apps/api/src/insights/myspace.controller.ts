import { Controller, Get, Header, Inject, Injectable, UseGuards } from '@nestjs/common';
import type { Db } from 'mongodb';
import type { Redis } from 'ioredis';
import {
  memoryWhen,
  type MemoryItem,
  type MySpacePerson,
  type MySpaceSummary,
  RADAR_PEOPLE_MAX,
  type RadarBlip,
  type RadarCommunity,
  type RadarPerson,
  type RadarRelation,
  type SocialEventItem,
} from '@sampledge/contracts';
import type { TenantContext } from '../common/tenant-context.js';
import { AuthGuard, Ctx } from '../auth/auth.guard.js';
import type { ScopedDb } from '../database/tenant-db.js';
import type { NetworkProfileDoc, PostDoc } from '../database/documents.js';
import { REDIS } from '../redis/redis.module.js';
import { MONGO_DB } from '../database/database.module.js';
import { StatusService } from '../network/status.service.js';
import { PostsService } from '../posts/posts.service.js';
import { InsightsService } from './insights.service.js';

const DAY = 86_400_000;
/** Everyone's trending tags and busiest communities: shared, so cached for a few minutes. */
const GLOBAL_KEY = 'myspace:global:v1';
const GLOBAL_TTL_S = 300;

const RELATIONS = ['friend', 'colleague', 'following', 'follower'] as const;
type Circle = Record<RadarRelation, Set<string>>;

type Global = Pick<MySpaceSummary, 'trending'> & {
  communities: (MySpaceSummary['communities'][number] & { slug: string })[];
};

/**
 * MySpace's extras in one call (docs/home.md → MySpace): the activity radar, Memory Lane,
 * upcoming events and what's trending. Everything else on MySpace comes from the endpoints
 * its widgets already use (statuses, posts, streaks, games, avatar), loaded only when a
 * widget is on screen. Personal parts are small indexed reads; shared parts come from Redis.
 */
@Injectable()
export class MySpaceService {
  constructor(
    private readonly insights: InsightsService,
    private readonly statuses: StatusService,
    private readonly posts: PostsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(MONGO_DB) mongo: Db,
  ) {
    // Per database: deployments or test runs that share one Redis must not see each other's
    // trending tags (same rule as storage quotas).
    this.globalKey = `${GLOBAL_KEY}:${mongo.databaseName}`;
  }
  private readonly globalKey: string;

  async summary(ctx: TenantContext, now = new Date()): Promise<MySpaceSummary> {
    const { net, ownerId } = await this.insights.ownerFor(ctx);
    const hidden = await this.hidden(net, ownerId);
    const [connections, following, followedBy, colleagueRows, memberships] = await Promise.all([
      net.network_connections.find({ userId: ownerId }, { limit: 5000 }).toArray(),
      net.network_follows
        .find({ followerId: ownerId, targetType: 'user' }, { limit: 5000 })
        .toArray(),
      net.network_follows
        .find(
          { targetType: 'user', targetId: ownerId },
          { projection: { followerId: 1 }, limit: 5000 },
        )
        .toArray(),
      this.colleagues(net, ownerId),
      net.community_members.find({ userId: ownerId, status: 'active' }, { limit: 500 }).toArray(),
    ]);
    // Closed and suspended people are in nobody's circle, so they don't count on the radar either.
    const known = [
      ...connections.map((c) => c.otherUserId),
      ...following.map((f) => f.targetId),
      ...followedBy.map((f) => f.followerId),
      ...colleagueRows,
    ];
    const closed = known.length
      ? await net.network_profiles
          .find({ userId: { $in: [...new Set(known)] }, suspendedAt: { $type: 'date' } } as never, {
            projection: { userId: 1 },
          })
          .toArray()
      : [];
    for (const c of closed) hidden.add(c.userId);
    const visible = (ids: string[]) =>
      new Set(ids.filter((id) => id !== ownerId && !hidden.has(id)));
    const friends = visible(connections.map((c) => c.otherUserId));
    const follows = visible(following.map((f) => f.targetId));
    const circle: Circle = {
      friend: friends,
      colleague: visible(colleagueRows),
      following: follows,
      follower: visible(followedBy.map((f) => f.followerId)),
    };
    const myCommunities = new Set(memberships.map((m) => m.communityId));

    const [radar, memories, events, global] = await Promise.all([
      this.radar(net, ownerId, circle, hidden, myCommunities, now).catch(() => ({
        blips: [],
        communities: [],
        people: [],
        totals: { all: 0, active: 0, friend: 0, colleague: 0, following: 0, follower: 0 },
      })),
      this.memories(net, ownerId, connections, memberships, hidden, now).catch(() => []),
      this.events(net, ownerId, friends, follows, now).catch(() => []),
      this.global(net).catch(() => ({ trending: [], communities: [] })),
    ]);
    return {
      radar,
      memories,
      events,
      trending: global.trending,
      communities: global.communities
        .filter((c) => !myCommunities.has(c.communityId))
        .slice(0, 6)
        .map(({ slug: _slug, ...c }) => c),
      generatedAt: now.toISOString(),
    };
  }

  /**
   * Everyone around you (friends, colleagues, people you follow, followers; blocked people
   * left out) plus what the active ones did in the last day: `blips` is the activity list,
   * `people` places everyone on the radar, active first.
   */
  private async radar(
    net: ScopedDb,
    me: string,
    circle: Circle,
    hidden: Set<string>,
    myCommunities: Set<string>,
    now: Date,
  ): Promise<MySpaceSummary['radar']> {
    const { friend: friends, following: follows } = circle;
    const since = new Date(now.getTime() - DAY);
    const around = [...new Set([...friends, ...follows, ...circle.colleague])];
    const [feed, posts, followers, newConnections, groups] = await Promise.all([
      this.statuses.feedFor(me).catch(() => ({ mine: [], people: [] })),
      around.length
        ? net.posts
            .find(
              {
                authorId: { $in: around },
                status: 'published',
                archivedAt: null,
                publishAt: { $gte: since, $lte: now },
              } as never,
              { sort: { publishAt: -1 }, limit: 60 },
            )
            .toArray()
        : Promise.resolve([] as PostDoc[]),
      net.network_follows
        .find(
          { targetType: 'user', targetId: me, createdAt: { $gte: since } },
          { sort: { createdAt: -1 }, limit: 30 },
        )
        .toArray(),
      net.network_connections
        .find(
          { userId: me, connectedAt: { $gte: since } },
          { sort: { connectedAt: -1 }, limit: 30 },
        )
        .toArray(),
      myCommunities.size
        ? net.conversations
            .find(
              {
                communityId: { $in: [...myCommunities] },
                lastMessageAt: { $gte: since },
              } as never,
              { projection: { communityId: 1, lastMessageAt: 1 }, limit: 300 },
            )
            .toArray()
        : Promise.resolve([]),
    ]);

    const ring = (id: string): 1 | 2 | 3 =>
      friends.has(id) ? 1 : follows.has(id) || circle.colleague.has(id) ? 2 : 3;
    const raw: { id: string; what: RadarBlip['what']; at: Date }[] = [];
    for (const p of feed.people)
      if (!hidden.has(p.person.userId))
        raw.push({ id: p.person.userId, what: 'status', at: new Date(p.latestAt) });
    for (const p of posts)
      if (await this.posts.canSeePost(p, me))
        raw.push({ id: p.authorId, what: 'post', at: p.publishAt ?? now });
    for (const f of followers)
      if (!hidden.has(f.followerId))
        raw.push({ id: f.followerId, what: 'follow', at: f.createdAt });
    for (const c of newConnections)
      if (!hidden.has(c.otherUserId))
        raw.push({ id: c.otherUserId, what: 'connect', at: c.connectedAt });
    raw.sort((a, b) => b.at.getTime() - a.at.getTime());
    // One blip per person (their newest), at most 16.
    const seen = new Set<string>();
    const picked = raw.filter((r) => r.id !== me && !seen.has(r.id) && (seen.add(r.id), true));
    // Everyone: active people first (newest), then closest ring, then by name.
    const rels = new Map<string, RadarRelation[]>();
    for (const rel of RELATIONS)
      for (const id of circle[rel]) rels.set(id, [...(rels.get(id) ?? []), rel]);
    const activeAt = new Map(picked.map((r) => [r.id, r]));
    const everyoneIds = [...rels.keys()]
      .sort(
        (a, b) =>
          (activeAt.get(b)?.at.getTime() ?? 0) - (activeAt.get(a)?.at.getTime() ?? 0) ||
          ring(a) - ring(b),
      )
      .slice(0, RADAR_PEOPLE_MAX);
    const people = await this.people(net, [
      ...picked.slice(0, 16).map((r) => r.id),
      ...everyoneIds,
    ]);
    const everyone = everyoneIds
      .flatMap((id) => {
        const person = people.get(id);
        const act = activeAt.get(id);
        return person
          ? [
              {
                person,
                rels: rels.get(id)!,
                ring: ring(id),
                active: act ? { what: act.what, at: act.at.toISOString() } : null,
              } satisfies RadarPerson,
            ]
          : [];
      })
      .sort(
        (a, b) =>
          (b.active?.at ?? '').localeCompare(a.active?.at ?? '') ||
          a.ring - b.ring ||
          a.person.displayName.localeCompare(b.person.displayName),
      );
    const totals = {
      all: rels.size,
      active: [...rels.keys()].filter((id) => activeAt.has(id)).length,
      friend: circle.friend.size,
      colleague: circle.colleague.size,
      following: circle.following.size,
      follower: circle.follower.size,
    };
    const blips = picked.slice(0, 16).flatMap((r) => {
      const person = people.get(r.id);
      return person
        ? [{ person, what: r.what, at: r.at.toISOString(), ring: ring(r.id) } satisfies RadarBlip]
        : [];
    });

    const busy = new Map<string, { n: number; last: Date }>();
    for (const g of groups as { communityId?: string | null; lastMessageAt: Date | null }[]) {
      if (!g.communityId || !g.lastMessageAt) continue;
      const b = busy.get(g.communityId) ?? { n: 0, last: g.lastMessageAt };
      b.n += 1;
      if (g.lastMessageAt > b.last) b.last = g.lastMessageAt;
      busy.set(g.communityId, b);
    }
    const docs = busy.size
      ? await net.communities
          .find({
            _id: { $in: [...busy.keys()] },
            suspendedAt: { $in: [null, undefined] },
          } as never)
          .toArray()
      : [];
    const communities = docs
      .map((c) => ({
        communityId: c._id,
        name: c.name,
        avatarColor: c.avatarColor,
        activeGroups: busy.get(c._id)!.n,
        lastAt: busy.get(c._id)!.last.toISOString(),
      }))
      .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
      .slice(0, 6);
    return { blips, communities, people: everyone, totals };
  }

  /**
   * Your organisation's people who also joined SampConnect Network (same home workspace). Members of
   * MADP's panels have no colleagues here: it would tell who shares a panel.
   */
  private async colleagues(net: ScopedDb, me: string): Promise<string[]> {
    const mine = await net.network_profiles.findOne(
      { userId: me },
      { projection: { homeTenantId: 1, panel: 1 } },
    );
    if (!mine?.homeTenantId || mine.panel) return [];
    const rows = await net.network_profiles
      .find({ homeTenantId: mine.homeTenantId, userId: { $ne: me } } as never, {
        projection: { userId: 1 },
        limit: 2000,
      })
      .toArray();
    return rows.map((r) => r.userId);
  }

  /** Your posts, friendships and communities from this day a week, a month or years ago. */
  private async memories(
    net: ScopedDb,
    me: string,
    connections: { otherUserId: string; connectedAt: Date }[],
    memberships: { communityId: string; joinedAt: Date }[],
    hidden: Set<string>,
    now: Date,
  ): Promise<MemoryItem[]> {
    // Only posts from a matching day can match: ask for those days.
    const days: { $gte: Date; $lt: Date }[] = [];
    const start = (d: Date) =>
      new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const push = (d: Date) => {
      const s = start(d);
      days.push({ $gte: s, $lt: new Date(s.getTime() + DAY) });
    };
    push(new Date(now.getTime() - 7 * DAY));
    const m = new Date(now);
    m.setUTCMonth(now.getUTCMonth() - 1);
    push(m);
    for (let y = 1; y <= 10; y++) {
      const d = new Date(now);
      d.setUTCFullYear(now.getUTCFullYear() - y);
      push(d);
    }
    const mine = await net.posts
      .find(
        {
          authorId: me,
          status: 'published',
          archivedAt: null,
          $or: days.map((r) => ({ publishAt: r })),
        } as never,
        { sort: { publishAt: -1 }, limit: 12 },
      )
      .toArray();
    const out: MemoryItem[] = [];
    for (const p of mine) {
      const when = p.publishAt ? memoryWhen(p.publishAt, now) : null;
      if (!when) continue;
      out.push({
        key: `post:${p._id}`,
        kind: 'post',
        when,
        title: p.title || firstLine(p.text) || 'Your post',
        refId: p._id,
        person: null,
        at: p.publishAt!.toISOString(),
      });
    }
    const friendDays = connections
      .filter((c) => !hidden.has(c.otherUserId))
      .map((c) => ({ c, when: memoryWhen(c.connectedAt, now) }))
      .filter((x): x is { c: (typeof connections)[number]; when: string } => !!x.when)
      .slice(0, 8);
    const people = await this.people(
      net,
      friendDays.map((x) => x.c.otherUserId),
    );
    for (const { c, when } of friendDays) {
      const person = people.get(c.otherUserId);
      if (!person) continue;
      out.push({
        key: `connection:${c.otherUserId}`,
        kind: 'connection',
        when,
        title: `You and ${person.displayName} connected`,
        refId: c.otherUserId,
        person,
        at: c.connectedAt.toISOString(),
      });
    }
    const joined = memberships
      .map((m) => ({ m, when: memoryWhen(m.joinedAt, now) }))
      .filter((x): x is { m: (typeof memberships)[number]; when: string } => !!x.when)
      .slice(0, 4);
    if (joined.length) {
      const docs = await net.communities
        .find({ _id: { $in: joined.map((x) => x.m.communityId) } } as never)
        .toArray();
      for (const { m, when } of joined) {
        const c = docs.find((d) => d._id === m.communityId);
        if (!c || c.suspendedAt) continue;
        out.push({
          key: `community:${c._id}`,
          kind: 'community',
          when,
          title: `You joined ${c.name}`,
          refId: c._id,
          person: null,
          at: m.joinedAt.toISOString(),
        });
      }
    }
    return out.slice(0, 10);
  }

  /** Event posts from you, friends and people you follow in the next 30 days. */
  private async events(
    net: ScopedDb,
    me: string,
    friends: Set<string>,
    follows: Set<string>,
    now: Date,
  ): Promise<SocialEventItem[]> {
    const authors = [me, ...friends, ...follows];
    const rows = await net.posts
      .find(
        {
          authorId: { $in: authors },
          format: 'event',
          status: 'published',
          archivedAt: null,
          'event.startsAt': {
            $gte: new Date(now.getTime() - 2 * 3_600_000),
            $lte: new Date(now.getTime() + 30 * DAY),
          },
        } as never,
        { sort: { 'event.startsAt': 1 }, limit: 30 },
      )
      .toArray();
    const seen: PostDoc[] = [];
    for (const p of rows) if (p.event && (await this.posts.canSeePost(p, me))) seen.push(p);
    const hosts = await this.people(
      net,
      seen.map((p) => p.authorId),
    );
    return seen.slice(0, 10).flatMap((p) => {
      const host = hosts.get(p.authorId);
      if (!host || !p.event) return [];
      return [
        {
          key: `event:${p._id}`,
          kind: 'event' as const,
          title: p.title || firstLine(p.text) || 'Event',
          where: p.event.where,
          startsAt: p.event.startsAt.toISOString(),
          postId: p._id,
          host,
        },
      ];
    });
  }

  /** Trending hashtags and the busiest public communities, shared by everyone. */
  private async global(net: ScopedDb): Promise<Global> {
    const cached = await this.redis.get(this.globalKey).catch(() => null);
    if (cached) {
      try {
        return JSON.parse(cached) as Global;
      } catch {
        // rebuild below
      }
    }
    const since = new Date(Date.now() - 14 * DAY);
    const [tags, communities] = await Promise.all([
      net.posts
        .aggregate<{ _id: string; n: number }>(
          [
            {
              $match: {
                status: 'published',
                archivedAt: null,
                audience: 'public',
                publishAt: { $gte: since },
                hashtags: { $ne: [] },
              },
            },
            { $unwind: '$hashtags' },
            { $group: { _id: '$hashtags', n: { $sum: 1 } } },
            { $sort: { n: -1, _id: 1 } },
            { $limit: 10 },
          ],
          { maxTimeMS: 5_000 },
        )
        .toArray(),
      net.community_members
        .aggregate<{ _id: string; n: number }>(
          [
            { $match: { status: 'active' } },
            { $group: { _id: '$communityId', n: { $sum: 1 } } },
            { $sort: { n: -1 } },
            { $limit: 60 },
          ],
          { maxTimeMS: 5_000 },
        )
        .toArray(),
    ]);
    const docs = communities.length
      ? await net.communities
          .find({
            _id: { $in: communities.map((c) => c._id) },
            visibility: 'public',
          } as never)
          .toArray()
      : [];
    const count = new Map(communities.map((c) => [c._id, c.n]));
    const value: Global = {
      trending: tags.map((t) => ({ tag: t._id, posts: t.n })),
      communities: docs
        .filter((c) => !c.suspendedAt)
        .map((c) => ({
          communityId: c._id,
          slug: c.slug,
          name: c.name,
          description: c.description.slice(0, 140),
          avatarColor: c.avatarColor,
          memberCount: count.get(c._id) ?? 0,
        }))
        .sort((a, b) => b.memberCount - a.memberCount)
        .slice(0, 30),
    };
    await this.redis.set(this.globalKey, JSON.stringify(value), 'EX', GLOBAL_TTL_S).catch(() => {});
    return value;
  }

  private async people(net: ScopedDb, ids: string[]): Promise<Map<string, MySpacePerson>> {
    if (!ids.length) return new Map();
    const rows = await net.network_profiles.find({ userId: { $in: [...new Set(ids)] } }).toArray();
    return new Map(
      rows
        .filter((p: NetworkProfileDoc) => !p.suspendedAt)
        .map((p) => [
          p.userId,
          {
            userId: p.userId,
            displayName: p.displayName,
            handle: p.handle,
            avatarUrl: p.avatarUrl ?? null,
          },
        ]),
    );
  }

  /** People blocked either way (never shown), as Home does. */
  private async hidden(net: ScopedDb, me: string): Promise<Set<string>> {
    const rows = await net.network_blocks
      .find({ $or: [{ userId: me }, { blockedUserId: me }] }, { limit: 5000 })
      .toArray();
    return new Set(rows.map((r) => (r.userId === me ? r.blockedUserId : r.userId)));
  }
}

function firstLine(text: string | null | undefined): string {
  return (text ?? '').split('\n')[0]!.trim().slice(0, 120);
}

@Controller('v1/network/myspace')
@UseGuards(AuthGuard)
export class MySpaceController {
  constructor(private readonly myspace: MySpaceService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  summary(@Ctx() ctx: TenantContext) {
    return this.myspace.summary(ctx);
  }
}
