import { Injectable } from '@nestjs/common';
import {
  DEFAULT_SOCIAL_PRIVACY,
  HighlightInputSchema,
  HighlightOrderSchema,
  HighlightPatchSchema,
  SOCIAL_SECTIONS,
  SocialActivityQuerySchema,
  UpdateSocialSphereSchema,
  audienceSees,
  hubGameTitle,
  type Highlight,
  type HighlightItem,
  type SocialAchievement,
  type SocialActivityItem,
  type SocialActivityKind,
  type SocialActivityPage,
  type SocialAudience,
  type SocialCommunity,
  type SocialPerson,
  type SocialSection,
  type SocialSphere,
  type SocialStats,
} from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AppError, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type { SocialHighlightDoc, SocialSphereDoc } from '../database/documents.js';
import { TenantDb, newId, type ScopedDb } from '../database/tenant-db.js';
import { toPerson } from '../network/discovery-index.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { EngagementService } from '../streaks/engagement.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

/** A person as SocialSphere sees them: their home account and their Network identity. */
interface Owner {
  /** The account the request is about (the viewer's tenant). */
  tenantId: string;
  userId: string;
  /** Their SampConnect Network id (social data lives there), or null when not linked. */
  netId: string | null;
}

const PEOPLE_SAMPLE = 12;

/**
 * SocialSphere (docs/identity.md → SocialSphere): friends, communities, interests, highlights,
 * social achievements, private stats and the activity history. Kept apart from CareerSpace: no
 * job, education or skills here. Every part has its own audience.
 */
@Injectable()
export class SocialSphereService {
  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkTenant,
    private readonly attachments: AttachmentsService,
    private readonly realtime: RealtimePublisher,
    private readonly engagement: EngagementService,
  ) {}

  /** Your other devices reload your profile (full sync rule). */
  private touched(ctx: TenantContext) {
    this.realtime.toUser(ctx.tenantId, ctx.userId, 'directory:updated', { userId: ctx.userId });
  }

  // ─── who is who ─────────────────────────────────────────────────────────────

  private async ownerOf(tenantId: string, userId: string): Promise<Owner> {
    if (await this.network.isNetwork(tenantId)) {
      const net = await this.network.scoped();
      const p = await net.network_profiles.findOne(
        { userId },
        { projection: { userId: 1, suspendedAt: 1 } },
      );
      return { tenantId, userId, netId: p && !p.suspendedAt ? p.userId : null };
    }
    const net = await this.network.scoped();
    const p = await net.network_profiles.findOne(
      { homeTenantId: tenantId, homeUserId: userId },
      { projection: { userId: 1, suspendedAt: 1 } },
    );
    return { tenantId, userId, netId: p && !p.suspendedAt ? p.userId : null };
  }

  /** The profile must exist in your account (a member of your workspace, or a Network person). */
  private async assertPerson(ctx: TenantContext, userId: string) {
    if (!/^[a-f0-9]{24}$/.test(userId)) throw notFound('Person');
    const u = await this.db
      .for(ctx.tenantId)
      .users.findOne({ _id: userId, status: 'active' }, { projection: { _id: 1 } });
    if (!u) throw notFound('Person');
  }

  /** Viewer → owner: self, connection (colleagues count), blocked either way. */
  private async relation(ctx: TenantContext, me: Owner, them: Owner, preview = false) {
    const self = me.userId === them.userId;
    // "Preview as visitor": you, seen as someone with no tie to you.
    if (self && preview) return { self: false, connection: false, blocked: false };
    if (self) return { self, connection: true, blocked: false };
    const net = await this.network.scoped();
    let blocked = false;
    let connection = !(await this.network.isNetwork(ctx.tenantId)); // colleagues
    if (me.netId && them.netId) {
      const [b, c] = await Promise.all([
        net.network_blocks.findOne({
          $or: [
            { userId: me.netId, blockedUserId: them.netId },
            { userId: them.netId, blockedUserId: me.netId },
          ],
        }),
        net.network_connections.findOne({ userId: me.netId, otherUserId: them.netId }),
      ]);
      blocked = !!b;
      connection = connection || !!c;
    }
    return { self, connection, blocked };
  }

  private allows(aud: SocialAudience, rel: { self: boolean; connection: boolean }) {
    if (rel.self) return true;
    if (aud === 'only_me') return false;
    if (aud === 'connections') return rel.connection;
    return true;
  }

  private async prefsDoc(net: ScopedDb, netId: string): Promise<SocialSphereDoc | null> {
    return net.social_spheres.findOne({ userId: netId });
  }

  private privacyOf(doc: SocialSphereDoc | null): Record<SocialSection, SocialAudience> {
    return { ...DEFAULT_SOCIAL_PRIVACY, ...(doc?.privacy ?? {}) };
  }

  // ─── summary ────────────────────────────────────────────────────────────────

  async summary(ctx: TenantContext, userId: string, preview = false): Promise<SocialSphere> {
    const id = userId === 'me' ? ctx.userId : userId;
    await this.assertPerson(ctx, id);
    const [me, them] = await Promise.all([
      this.ownerOf(ctx.tenantId, ctx.userId),
      this.ownerOf(ctx.tenantId, id),
    ]);
    const rel = await this.relation(ctx, me, them, preview);
    if (rel.blocked) throw notFound('Person');
    const empty: SocialSphere = {
      userId: id,
      linked: false,
      isSelf: rel.self,
      privacy: rel.self ? { ...DEFAULT_SOCIAL_PRIVACY } : null,
      hidden: [],
      followers: 0,
      following: 0,
      friends: { count: 0, people: [] },
      mutual: { count: 0, people: [] },
      activeStories: 0,
      communities: [],
      interests: [],
      hobbies: [],
      topics: [],
      highlights: [],
      achievements: await this.gameAchievements(ctx, them),
      stats: null,
    };
    if (!them.netId) return empty;
    const net = await this.network.scoped();
    const doc = await this.prefsDoc(net, them.netId);
    const privacy = this.privacyOf(doc);
    // Who may see the list of connections, and links between two people, is one choice for the
    // whole of SampConnect (docs/network.md → Privacy): it holds here too.
    const ids = [them.netId, me.netId].filter((x): x is string => !!x);
    const looks = await net.network_profiles
      .find({ userId: { $in: ids } }, { projection: { userId: 1, privacy: 1 } })
      .toArray();
    const theirs = looks.find((x) => x.userId === them.netId)?.privacy;
    const mineToo = looks.find((x) => x.userId === me.netId)?.privacy;
    const listed = audienceSees(theirs?.connectionList ?? 'everyone', rel);
    const follows = audienceSees(theirs?.followLists ?? 'everyone', rel);
    const linked =
      audienceSees(theirs?.mutualConnections ?? 'everyone', rel) &&
      audienceSees(mineToo?.mutualConnections ?? 'everyone', rel);
    const can = (s: SocialSection) =>
      this.allows(privacy[s], rel) && (s !== 'connections' || listed);
    const hidden = SOCIAL_SECTIONS.filter((s) => !can(s));

    const [followers, following, friendIds, activeStories] = await Promise.all([
      net.network_follows.countDocuments({ targetType: 'user', targetId: them.netId }),
      net.network_follows.countDocuments({ followerId: them.netId, targetType: 'user' }),
      can('connections') ? this.friendIds(net, them.netId) : Promise.resolve([] as string[]),
      net.network_statuses.countDocuments({
        authorId: them.netId,
        expiresAt: { $gt: new Date() },
        ...(rel.self ? {} : { audience: { $in: ['public', 'followers', 'connections'] } }),
      } as never),
    ]);
    let mutualIds: string[] = [];
    if (
      !rel.self &&
      me.userId !== them.userId &&
      me.netId &&
      linked &&
      this.allows(privacy.connections, rel)
    ) {
      const [mine, all] = await Promise.all([
        this.friendIds(net, me.netId),
        listed ? friendIds : this.friendIds(net, them.netId),
      ]);
      const known = new Set(mine);
      mutualIds = await this.connectors(
        net,
        all.filter((f) => known.has(f)),
      );
    }
    const [friendPeople, mutualPeople, communities, highlights, achievements, stats] =
      await Promise.all([
        this.people(ctx, net, me.netId, friendIds.slice(0, PEOPLE_SAMPLE)),
        this.people(ctx, net, me.netId, mutualIds.slice(0, PEOPLE_SAMPLE)),
        can('communities') ? this.communities(net, them.netId, rel.self) : Promise.resolve([]),
        can('highlights') ? this.highlights(net, them.netId, doc, rel) : Promise.resolve([]),
        this.achievements(ctx, net, them, can('connections')),
        can('stats') ? this.stats(ctx, net, them) : Promise.resolve(null),
      ]);
    return {
      ...empty,
      linked: true,
      privacy: rel.self ? privacy : null,
      hidden,
      followers: follows ? followers : 0,
      following: follows ? following : 0,
      friends: { count: friendIds.length, people: friendPeople },
      mutual: { count: mutualIds.length, people: mutualPeople },
      activeStories,
      communities,
      interests: can('interests') ? (doc?.interests ?? []) : [],
      hobbies: can('interests') ? (doc?.hobbies ?? []) : [],
      topics: can('interests') ? (doc?.topics ?? []) : [],
      highlights,
      achievements,
      stats,
    };
  }

  /** Friends: connections plus people you follow who follow you back. */
  private async friendIds(net: ScopedDb, netId: string): Promise<string[]> {
    const [conns, following] = await Promise.all([
      net.network_connections
        .find({ userId: netId }, { projection: { otherUserId: 1, connectedAt: 1 } })
        .sort({ connectedAt: -1 })
        .limit(2000)
        .toArray(),
      net.network_follows
        .find({ followerId: netId, targetType: 'user' }, { projection: { targetId: 1 } })
        .limit(2000)
        .toArray(),
    ]);
    const back = following.length
      ? await net.network_follows
          .find(
            {
              followerId: { $in: following.map((f) => f.targetId) },
              targetType: 'user',
              targetId: netId,
            },
            { projection: { followerId: 1 } },
          )
          .toArray()
      : [];
    const out = new Set(conns.map((c) => c.otherUserId));
    for (const b of back) out.add(b.followerId);
    return [...out];
  }

  /** Without the people who never want to appear as a link between two others. */
  private async connectors(net: ScopedDb, ids: string[]): Promise<string[]> {
    if (!ids.length) return ids;
    const off = await net.network_profiles
      .find(
        {
          userId: { $in: ids },
          'privacy.mutualConnections': { $in: ['nobody', 'hidden'] },
        } as never,
        { projection: { userId: 1 } },
      )
      .toArray();
    const skip = new Set(off.map((x) => x.userId));
    return ids.filter((id) => !skip.has(id));
  }

  /** Each of them the way this viewer may see them, without anybody blocked either way. */
  private async people(
    ctx: TenantContext,
    net: ScopedDb,
    viewerId: string | null,
    ids: string[],
  ): Promise<SocialPerson[]> {
    if (!ids.length) return [];
    const inNet = await this.network.isNetwork(ctx.tenantId);
    const [rows, ties, blocks] = await Promise.all([
      net.network_profiles.find({ userId: { $in: ids }, suspendedAt: null } as never).toArray(),
      viewerId
        ? net.network_connections
            .find(
              { userId: viewerId, otherUserId: { $in: ids } },
              { projection: { otherUserId: 1 } },
            )
            .toArray()
        : [],
      viewerId
        ? net.network_blocks
            .find({
              $or: [
                { userId: viewerId, blockedUserId: { $in: ids } },
                { userId: { $in: ids }, blockedUserId: viewerId },
              ],
            })
            .toArray()
        : [],
    ]);
    const by = new Map(rows.map((r) => [r.userId, r]));
    for (const b of blocks) by.delete(b.userId === viewerId ? b.blockedUserId : b.userId);
    const mine = new Set(ties.map((t) => t.otherUserId));
    return ids
      .map((id) => by.get(id))
      .filter((r): r is NonNullable<typeof r> => !!r)
      .map((r) => {
        const seen = toPerson(r, {
          self: r.userId === viewerId,
          connection: mine.has(r.userId),
          following: false,
        });
        return {
          userId: r.userId,
          openId: inNet
            ? r.userId
            : r.homeTenantId === ctx.tenantId
              ? (r.homeUserId ?? null)
              : null,
          displayName: seen.displayName,
          handle: seen.handle ?? null,
          avatarUrl: seen.avatarUrl ?? null,
          avatarColor: seen.avatarColor ?? null,
        };
      });
  }

  private async communities(
    net: ScopedDb,
    netId: string,
    self: boolean,
  ): Promise<SocialCommunity[]> {
    const mem = await net.community_members
      .find({ userId: netId, status: 'active' })
      .limit(60)
      .toArray();
    if (!mem.length) return [];
    const cs = await net.communities
      .find({ _id: { $in: mem.map((m) => m.communityId) }, suspendedAt: null } as never)
      .toArray();
    const counts = await net.community_members
      .aggregate<{ _id: string; n: number }>([
        { $match: { communityId: { $in: cs.map((c) => c._id) }, status: 'active' } },
        { $group: { _id: '$communityId', n: { $sum: 1 } } },
      ])
      .toArray();
    const n = new Map(counts.map((c) => [c._id, c.n]));
    const role = new Map(mem.map((m) => [m.communityId, m.role]));
    return cs
      .filter((c) => self || c.visibility === 'public')
      .map((c) => ({
        id: c._id,
        slug: c.slug,
        name: c.name,
        avatarColor: c.avatarColor,
        role: self ? (role.get(c._id) ?? 'member') : ('member' as const),
        members: n.get(c._id) ?? 0,
      }))
      .sort((a, b) => b.members - a.members);
  }

  private async highlights(
    net: ScopedDb,
    netId: string,
    doc: SocialSphereDoc | null,
    rel: { self: boolean; connection: boolean },
  ): Promise<Highlight[]> {
    const rows = await net.social_highlights.find({ ownerId: netId }).limit(50).toArray();
    const order = doc?.highlightOrder ?? [];
    const visible = rows
      .filter((h) => this.allows(h.audience, rel))
      .sort((a, b) => {
        const ia = order.indexOf(a._id);
        const ib = order.indexOf(b._id);
        if (ia !== ib) return (ia < 0 ? 1e6 : ia) - (ib < 0 ? 1e6 : ib);
        return +b.createdAt - +a.createdAt;
      });
    const ids = [...new Set(visible.flatMap((h) => h.items.map((i) => i.attachmentId)))];
    const urls = ids.length
      ? await this.attachments.stableSignedUrls(await this.network.id(), ids)
      : new Map();
    return visible.map((h) => this.toHighlight(h, urls));
  }

  private toHighlight(
    h: SocialHighlightDoc,
    urls: Map<string, { url: string; mimeType: string }>,
  ): Highlight {
    return {
      id: h._id,
      title: h.title,
      kind: h.kind,
      emoji: h.emoji,
      color: h.color as Highlight['color'],
      coverIndex: Math.min(h.coverIndex, Math.max(0, h.items.length - 1)),
      audience: h.audience,
      items: h.items.map((i) => ({
        ...i,
        url: urls.get(i.attachmentId)?.url ?? null,
        mimeType: urls.get(i.attachmentId)?.mimeType ?? null,
      })),
      createdAt: h.createdAt.toISOString(),
      updatedAt: h.updatedAt.toISOString(),
    };
  }

  /** Games achievements earned in the account you see them in (and their Network one). */
  private async gameAchievements(ctx: TenantContext, them: Owner): Promise<SocialAchievement[]> {
    const where: { tenantId: string; userId: string }[] = [
      { tenantId: ctx.tenantId, userId: them.userId },
    ];
    if (them.netId && !(await this.network.isNetwork(ctx.tenantId)))
      where.push({ tenantId: await this.network.id(), userId: them.netId });
    const rows = (
      await Promise.all(
        where.map((w) =>
          this.db.for(w.tenantId).game_achievements.find({ userId: w.userId }).limit(100).toArray(),
        ),
      )
    ).flat();
    const seen = new Set<string>();
    const out: SocialAchievement[] = [];
    for (const r of rows.sort((a, b) => +b.at - +a.at)) {
      if (seen.has(r.achievementId)) continue;
      seen.add(r.achievementId);
      const a = this.engagement.achievement(r.achievementId);
      if (a)
        out.push({
          id: `game:${a.id}`,
          source: 'games',
          title: a.title,
          emoji: a.emoji,
          description: a.description,
          at: r.at.toISOString(),
        });
    }
    return out;
  }

  /** Social milestones from real counts (never made up): content, friends, communities, games. */
  private async achievements(
    ctx: TenantContext,
    net: ScopedDb,
    them: Owner,
    friendsShown: boolean,
  ): Promise<SocialAchievement[]> {
    const netId = them.netId!;
    const [games, posts, friends, communities, comments] = await Promise.all([
      this.gameAchievements(ctx, them),
      net.posts.countDocuments({ authorId: netId, status: 'published' }),
      friendsShown ? this.friendIds(net, netId).then((f) => f.length) : 0,
      net.community_members.countDocuments({ userId: netId, status: 'active' }),
      net.post_comments.countDocuments({ authorId: netId }),
    ]);
    const tiers = (
      n: number,
      steps: number[],
      make: (s: number) => Omit<SocialAchievement, 'id' | 'at'> & { key: string },
    ) =>
      steps
        .filter((s) => n >= s)
        .map((s) => {
          const m = make(s);
          return {
            id: `${m.key}:${s}`,
            source: m.source,
            title: m.title,
            emoji: m.emoji,
            description: m.description,
            at: null,
          };
        });
    return [
      ...tiers(posts, [1, 10, 50, 100], (s) => ({
        key: 'posts',
        source: 'content',
        title: s === 1 ? 'First post' : `${s} posts`,
        emoji: s >= 50 ? '🌟' : '📝',
        description: s === 1 ? 'Shared a first post' : `Shared ${s} posts`,
      })),
      ...tiers(friends, [1, 10, 50, 100], (s) => ({
        key: 'friends',
        source: 'friends',
        title: s === 1 ? 'First friend' : `${s} friends`,
        emoji: '🫶',
        description: s === 1 ? 'Made a first friend' : `Has ${s} friends on SampConnect`,
      })),
      ...tiers(communities, [1, 5], (s) => ({
        key: 'communities',
        source: 'community',
        title: s === 1 ? 'Community member' : 'Community explorer',
        emoji: '🤝',
        description: s === 1 ? 'Joined a community' : `Joined ${s} communities`,
      })),
      ...tiers(comments, [10, 100], (s) => ({
        key: 'comments',
        source: 'community',
        title: s >= 100 ? 'Conversation starter' : 'Joining in',
        emoji: '💬',
        description: `Left ${s} comments`,
      })),
      ...games,
    ];
  }

  private async stats(ctx: TenantContext, net: ScopedDb, them: Owner): Promise<SocialStats> {
    const netId = them.netId!;
    const [formats, received, stories, comments, reactions, reposts, communities, games] =
      await Promise.all([
        net.posts
          .aggregate<{ _id: string; n: number }>([
            { $match: { authorId: netId, status: 'published' } },
            { $group: { _id: '$format', n: { $sum: 1 } } },
          ])
          .toArray(),
        net.posts
          .aggregate<{ r: number; c: number }>([
            { $match: { authorId: netId, status: 'published' } },
            {
              $group: {
                _id: null,
                r: { $sum: '$counts.reactions' },
                c: { $sum: '$counts.comments' },
              },
            },
          ])
          .toArray(),
        net.insight_events.countDocuments({ ownerId: netId, kind: 'status.published' }),
        net.post_comments.countDocuments({ authorId: netId }),
        net.post_reactions.countDocuments({ userId: netId }),
        net.post_reposts.countDocuments({ userId: netId }),
        net.community_members.countDocuments({ userId: netId, status: 'active' }),
        this.gameCounts(ctx, them),
      ]);
    const f = new Map(formats.map((x) => [x._id, x.n]));
    const sum = (...k: string[]) => k.reduce((a, x) => a + (f.get(x) ?? 0), 0);
    return {
      posts: [...f.values()].reduce((a, b) => a + b, 0),
      photos: sum('photo', 'carousel'),
      videos: sum('video', 'reel'),
      stories,
      comments,
      reactions,
      reposts,
      polls: sum('poll'),
      communities,
      gamesPlayed: games.played,
      gamesWon: games.won,
      reactionsReceived: received[0]?.r ?? 0,
      commentsReceived: received[0]?.c ?? 0,
    };
  }

  private async gameCounts(ctx: TenantContext, them: Owner) {
    const where: { tenantId: string; userId: string }[] = [
      { tenantId: ctx.tenantId, userId: them.userId },
    ];
    if (them.netId && !(await this.network.isNetwork(ctx.tenantId)))
      where.push({ tenantId: await this.network.id(), userId: them.netId });
    let played = 0;
    let won = 0;
    for (const w of where) {
      const t = this.db.for(w.tenantId);
      const [p, x] = await Promise.all([
        t.game_scores.countDocuments({ userId: w.userId }),
        t.game_scores.countDocuments({ userId: w.userId, won: true }),
      ]);
      played += p;
      won += x;
    }
    return { played, won };
  }

  // ─── activity ───────────────────────────────────────────────────────────────

  async activity(
    ctx: TenantContext,
    userId: string,
    input: unknown,
    preview = false,
  ): Promise<SocialActivityPage> {
    const q = parse(SocialActivityQuerySchema, input);
    const id = userId === 'me' ? ctx.userId : userId;
    await this.assertPerson(ctx, id);
    const [me, them] = await Promise.all([
      this.ownerOf(ctx.tenantId, ctx.userId),
      this.ownerOf(ctx.tenantId, id),
    ]);
    const rel = await this.relation(ctx, me, them, preview);
    if (rel.blocked) throw notFound('Person');
    const net = await this.network.scoped();
    const doc = them.netId ? await this.prefsDoc(net, them.netId) : null;
    if (!this.allows(this.privacyOf(doc).activity, rel))
      throw new AppError('FORBIDDEN', 'This activity is private');
    const before = q.before ? new Date(q.before) : new Date(Date.now() + 60_000);
    const since = q.since ? new Date(`${q.since}T00:00:00Z`) : null;
    const at = (field: string) => ({
      [field]: { $lt: before, ...(since ? { $gte: since } : {}) },
    });
    const n = q.limit + 1;
    const want = (k: SocialActivityKind) => !q.kind || q.kind === k;
    const items: SocialActivityItem[] = [];
    const netId = them.netId;

    if (netId) {
      const postKinds: SocialActivityKind[] = ['post', 'photo', 'video', 'poll'];
      const kindOf = (format: string): SocialActivityKind =>
        format === 'photo' || format === 'carousel'
          ? 'photo'
          : format === 'video' || format === 'reel'
            ? 'video'
            : format === 'poll'
              ? 'poll'
              : 'post';
      if (postKinds.some(want)) {
        const formats =
          q.kind === 'photo'
            ? ['photo', 'carousel']
            : q.kind === 'video'
              ? ['video', 'reel']
              : q.kind === 'poll'
                ? ['poll']
                : null;
        const posts = await net.posts
          .find({
            authorId: netId,
            status: 'published',
            ...(rel.self ? {} : { audience: 'public' }),
            ...(formats ? { format: { $in: formats } } : {}),
            ...at('createdAt'),
          } as never)
          .sort({ createdAt: -1 })
          .limit(n)
          .toArray();
        for (const p of posts) {
          const k = kindOf(p.format);
          if (q.kind === 'post' && k !== 'post') continue;
          items.push({
            id: `post:${p._id}`,
            kind: k,
            at: p.createdAt.toISOString(),
            text:
              k === 'photo'
                ? 'Shared photos'
                : k === 'video'
                  ? 'Shared a video'
                  : k === 'poll'
                    ? 'Started a poll'
                    : 'Published a post',
            detail: (p.title || p.text || '').slice(0, 140) || null,
            target: { type: 'post', id: p._id },
          });
        }
      }
      if (want('story') && rel.self) {
        const ev = await net.insight_events
          .find({ ownerId: netId, kind: 'status.published', ...at('at') } as never)
          .sort({ at: -1 })
          .limit(n)
          .toArray();
        for (const e of ev)
          items.push({
            id: `story:${e._id}`,
            kind: 'story',
            at: e.at.toISOString(),
            text: 'Shared a story',
            detail: null,
            target: null,
          });
      }
      // Things done on other people's posts: shown to visitors only when the post is public.
      const onPosts = async (
        kind: SocialActivityKind,
        rows: { _id: string; postId: string; createdAt: Date; extra?: string | null }[],
        text: string,
      ) => {
        if (!rows.length) return;
        const posts = await net.posts
          .find(
            { _id: { $in: [...new Set(rows.map((r) => r.postId))] } },
            { projection: { audience: 1, status: 1, title: 1, text: 1, authorId: 1 } },
          )
          .toArray();
        const by = new Map(posts.map((p) => [p._id, p]));
        for (const r of rows) {
          const p = by.get(r.postId);
          if (!p || p.status !== 'published') continue;
          if (!rel.self && p.audience !== 'public') continue;
          items.push({
            id: `${kind}:${r._id}`,
            kind,
            at: r.createdAt.toISOString(),
            text,
            detail: r.extra ?? ((p.title || p.text || '').slice(0, 140) || null),
            target: { type: 'post', id: p._id },
          });
        }
      };
      if (want('comment')) {
        const rows = await net.post_comments
          .find({ authorId: netId, ...at('createdAt') } as never)
          .sort({ createdAt: -1 })
          .limit(n)
          .toArray();
        await onPosts(
          'comment',
          rows.map((r) => ({ ...r, extra: `“${r.text.slice(0, 120)}”` })),
          'Commented on a post',
        );
      }
      if (want('reaction')) {
        const rows = await net.post_reactions
          .find({ userId: netId, ...at('createdAt') } as never)
          .sort({ createdAt: -1 })
          .limit(n)
          .toArray();
        await onPosts('reaction', rows, 'Reacted to a post');
      }
      if (want('repost')) {
        const rows = await net.post_reposts
          .find({ userId: netId, ...at('createdAt') } as never)
          .sort({ createdAt: -1 })
          .limit(n)
          .toArray();
        await onPosts('repost', rows, 'Reposted');
      }
      if (want('vote')) {
        const rows = await net.post_poll_votes
          .find({ userId: netId, ...at('createdAt') } as never)
          .sort({ createdAt: -1 })
          .limit(n)
          .toArray();
        await onPosts('vote', rows, 'Voted in a poll');
      }
      if (want('community')) {
        const rows = await net.community_members
          .find({ userId: netId, status: 'active', ...at('joinedAt') } as never)
          .sort({ joinedAt: -1 })
          .limit(n)
          .toArray();
        const cs = rows.length
          ? await net.communities.find({ _id: { $in: rows.map((r) => r.communityId) } }).toArray()
          : [];
        const by = new Map(cs.map((c) => [c._id, c]));
        for (const r of rows) {
          const c = by.get(r.communityId);
          if (!c || (!rel.self && c.visibility !== 'public')) continue;
          items.push({
            id: `community:${r._id}`,
            kind: 'community',
            at: r.joinedAt.toISOString(),
            text: r.role === 'owner' ? `Created ${c.name}` : `Joined ${c.name}`,
            detail: null,
            target: { type: 'community', id: c._id },
          });
        }
      }
    }
    if (want('game')) {
      const where: { tenantId: string; userId: string }[] = [
        { tenantId: ctx.tenantId, userId: them.userId },
      ];
      if (netId && !(await this.network.isNetwork(ctx.tenantId)))
        where.push({ tenantId: await this.network.id(), userId: netId });
      for (const w of where) {
        const rows = await this.db
          .for(w.tenantId)
          .game_scores.find({ userId: w.userId, ...at('at') } as never)
          .sort({ at: -1 })
          .limit(n)
          .toArray();
        for (const r of rows)
          items.push({
            id: `game:${r._id}`,
            kind: 'game',
            at: r.at.toISOString(),
            text: `${r.won ? 'Won' : r.draw ? 'Drew' : 'Played'} ${hubGameTitle(r.game)}`,
            detail: r.summary || null,
            target: { type: 'game', id: r.game },
          });
      }
    }
    items.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const page = items.slice(0, q.limit);
    return { items: page, next: items.length > q.limit ? page.at(-1)!.at : null };
  }

  // ─── your settings and highlights ─────────────────────────────────────────

  private async mine(ctx: TenantContext): Promise<{ net: ScopedDb; netId: string }> {
    const me = await this.ownerOf(ctx.tenantId, ctx.userId);
    if (!me.netId)
      throw new AppError('FORBIDDEN', 'Join SampConnect Network to set up your SocialSphere', {
        reason: 'not_linked',
      });
    return { net: await this.network.scoped(), netId: me.netId };
  }

  private async upsert(net: ScopedDb, netId: string, set: Partial<SocialSphereDoc>) {
    await net.social_spheres.updateOne(
      { userId: netId },
      {
        $set: { ...set, updatedAt: new Date() },
        $setOnInsert: {
          _id: newId(),
          userId: netId,
          ...('privacy' in set ? {} : { privacy: {} }),
          ...('interests' in set ? {} : { interests: [] }),
          ...('hobbies' in set ? {} : { hobbies: [] }),
          ...('topics' in set ? {} : { topics: [] }),
          ...('highlightOrder' in set ? {} : { highlightOrder: [] }),
        },
      } as never,
      { upsert: true },
    );
  }

  async update(ctx: TenantContext, input: unknown): Promise<SocialSphere> {
    const req = parse(UpdateSocialSphereSchema, input);
    const { net, netId } = await this.mine(ctx);
    const cur = await this.prefsDoc(net, netId);
    const set: Partial<SocialSphereDoc> = {};
    if (req.privacy) set.privacy = { ...(cur?.privacy ?? {}), ...req.privacy };
    if (req.interests) set.interests = req.interests;
    if (req.hobbies) set.hobbies = req.hobbies;
    if (req.topics) set.topics = req.topics;
    await this.upsert(net, netId, set);
    this.touched(ctx);
    return this.summary(ctx, 'me');
  }

  /** New files must be your own finished post uploads (POST /v1/network/posts/uploads). */
  private async checkFiles(net: ScopedDb, netId: string, items: HighlightItem[], had: string[]) {
    const added = [...new Set(items.map((i) => i.attachmentId))].filter((id) => !had.includes(id));
    if (!added.length) return;
    const ok = await net.attachments.countDocuments({
      _id: { $in: added },
      uploaderId: netId,
      conversationId: `post:${netId}`,
      status: 'ready',
      deletedAt: null,
    });
    if (ok !== added.length)
      throw new AppError('VALIDATION_FAILED', 'A highlight file is missing. Upload it again.');
  }

  /** Files no highlight and no post uses any more are erased (frees storage). */
  private async eraseUnused(net: ScopedDb, netId: string, ids: string[]) {
    if (!ids.length) return;
    const tenantId = await this.network.id();
    for (const id of ids) {
      const [inHighlight, inPost] = await Promise.all([
        net.social_highlights.findOne({ ownerId: netId, 'items.attachmentId': id }),
        net.posts.findOne({ authorId: netId, 'media.attachmentId': id }),
      ]);
      if (inHighlight || inPost) continue;
      const a = await net.attachments.findOne({ _id: id, uploaderId: netId });
      if (a) await this.attachments.erase(tenantId, a, netId);
    }
  }

  async createHighlight(ctx: TenantContext, input: unknown): Promise<Highlight> {
    const req = parse(HighlightInputSchema, input);
    const { net, netId } = await this.mine(ctx);
    if ((await net.social_highlights.countDocuments({ ownerId: netId })) >= 50)
      throw new AppError('VALIDATION_FAILED', 'You can have up to 50 highlights');
    await this.checkFiles(net, netId, req.items, []);
    const now = new Date();
    const doc = {
      _id: newId(),
      ownerId: netId,
      ...req,
      coverIndex: Math.min(req.coverIndex, req.items.length - 1),
      createdAt: now,
      updatedAt: now,
    } as SocialHighlightDoc;
    await net.social_highlights.insertOne(doc);
    const cur = await this.prefsDoc(net, netId);
    await this.upsert(net, netId, { highlightOrder: [doc._id, ...(cur?.highlightOrder ?? [])] });
    this.touched(ctx);
    return this.oneHighlight(net, doc);
  }

  async updateHighlight(ctx: TenantContext, id: string, input: unknown): Promise<Highlight> {
    const req = parse(HighlightPatchSchema, input);
    const { net, netId } = await this.mine(ctx);
    const cur = await net.social_highlights.findOne({ _id: id, ownerId: netId });
    if (!cur) throw notFound('Highlight');
    const had = cur.items.map((i) => i.attachmentId);
    if (req.items) await this.checkFiles(net, netId, req.items, had);
    const items = req.items ?? cur.items;
    await net.social_highlights.updateOne(
      { _id: id, ownerId: netId },
      {
        $set: {
          ...req,
          coverIndex: Math.min(req.coverIndex ?? cur.coverIndex, items.length - 1),
          updatedAt: new Date(),
        },
      },
    );
    if (req.items) {
      const keep = new Set(req.items.map((i) => i.attachmentId));
      await this.eraseUnused(
        net,
        netId,
        had.filter((x) => !keep.has(x)),
      );
    }
    const doc = await net.social_highlights.findOne({ _id: id });
    this.touched(ctx);
    return this.oneHighlight(net, doc!);
  }

  async deleteHighlight(ctx: TenantContext, id: string): Promise<{ ok: true }> {
    const { net, netId } = await this.mine(ctx);
    const cur = await net.social_highlights.findOne({ _id: id, ownerId: netId });
    if (!cur) throw notFound('Highlight');
    await net.social_highlights.deleteMany({ _id: id, ownerId: netId });
    await this.eraseUnused(
      net,
      netId,
      cur.items.map((i) => i.attachmentId),
    );
    const prefs = await this.prefsDoc(net, netId);
    if (prefs)
      await this.upsert(net, netId, {
        highlightOrder: prefs.highlightOrder.filter((x) => x !== id),
      });
    this.touched(ctx);
    return { ok: true };
  }

  async orderHighlights(ctx: TenantContext, input: unknown): Promise<SocialSphere> {
    const { ids } = parse(HighlightOrderSchema, input);
    const { net, netId } = await this.mine(ctx);
    const own = new Set(
      (
        await net.social_highlights.find({ ownerId: netId }, { projection: { _id: 1 } }).toArray()
      ).map((h) => h._id),
    );
    await this.upsert(net, netId, { highlightOrder: ids.filter((x) => own.has(x)) });
    this.touched(ctx);
    return this.summary(ctx, 'me');
  }

  private async oneHighlight(net: ScopedDb, doc: SocialHighlightDoc): Promise<Highlight> {
    void net;
    const urls = await this.attachments.stableSignedUrls(
      await this.network.id(),
      doc.items.map((i) => i.attachmentId),
    );
    return this.toHighlight(doc, urls);
  }
}
