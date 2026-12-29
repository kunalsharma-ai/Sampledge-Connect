import { Injectable, Logger } from '@nestjs/common';
import { MongoServerError, type Filter } from 'mongodb';
import {
  CreateHubChannelSchema,
  DEFAULT_HUB_SETTINGS,
  HubFollowSchema,
  HubMemberSchema,
  HubPeopleQuerySchema,
  HubRecommendSchema,
  HubSettingsSchema,
  UpdateHubChannelSchema,
  hubAllows,
  hubDefaultRules,
  hubMenu,
  hubTypeFits,
  hubTypeOfKind,
  isGroupAdmin,
  tenantCan,
  type CommunitySectionId,
  type CommunitySide,
  type ConversationRole,
  type GroupIcon,
  type HubChangedEvent,
  type HubChannel,
  type HubChannelBrief,
  type HubChannelCan,
  type HubChannelPage,
  type HubChannelPerson,
  type HubHome,
  type HubLevel,
  type HubMyLimit,
  type HubListPage,
  type HubPerson,
  type HubPower,
  type HubSettings,
  type NotificationKind,
} from '@sampledge/contracts';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { AuditService } from '../audit/audit.service.js';
import { WorldEventsService } from '../calendy/world-events.service.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { GroupsService } from '../conversations/groups.service.js';
import type {
  ConversationDoc,
  HubChannelDoc,
  HubFollowDoc,
  HubPostDoc,
  UserDoc,
} from '../database/documents.js';
import { TenantDb } from '../database/tenant-db.js';
import { WorkStore } from '../integrations/collections.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { nameOf, photoOf } from '../common/shown-user.js';

const PEOPLE_PAGE = 50;
const DAY = 86_400_000;

type Page = Omit<HubChannelDoc, '_id' | 'tenantId' | 'createdBy' | 'clientId' | 'updatedAt'>;

/** A channel as one person sees it: its conversation, its page and their own place in it. */
export interface Chan {
  c: ConversationDoc;
  page: Page;
  role: ConversationRole | null;
  joinedAt: Date | null;
  follow: HubFollowDoc | null;
  /** What a moderator doesn't let them do here; never set for people who run it. */
  limited: HubMyLimit | null;
  /** Runs the channel: its admins, and hub managers for channels everyone can open or they are in. */
  admin: boolean;
  /** What running it includes here (Hub settings → Who may do what). */
  powers: { announce: boolean; urgent: boolean; pin: boolean };
}

const iconOf = (c: ConversationDoc): GroupIcon | null =>
  !c.icon || c.icon.kind === 'emoji'
    ? ((c.icon as GroupIcon | null | undefined) ?? null)
    : { kind: 'image', url: `/v1/avatars/${c.tenantId}/${c.icon.key}` };

export const isHubManager = (ctx: TenantContext) => tenantCan(ctx, 'community.manage');

/** What a notification from the hub says and opens. */
export interface HubNotice {
  kind: NotificationKind;
  key: string;
  preview: string;
  title: string;
  body: string;
  channelId?: string;
  postId?: string;
  commentId?: string;
  /** Reports: the row is about this person, titled with the channel, and never names who reported. */
  aboutId?: string;
  /** From SampConnect itself, so it also reaches the person who caused it. */
  system?: boolean;
  /** An urgent announcement: also sounds during do not disturb. */
  urgent?: boolean;
}

/** Who an announcement is for, when that is not everyone in its channel. */
type Targeted = Pick<HubPostDoc, 'target' | 'authorId'>;

/**
 * Channels of the community hub (docs/community-hub.md): the conversation decides who can read
 * (ConversationsService), the page in `hub_channels` holds everything around it, and following is
 * a row per person. Every read and change starts from `scope` or `one`, so a channel someone
 * can't read doesn't exist for them.
 */
@Injectable()
export class HubChannelsService {
  private readonly log = new Logger('CommunityHub');

  constructor(
    private readonly db: TenantDb,
    private readonly work: WorkStore,
    private readonly conversations: ConversationsService,
    private readonly groups: GroupsService,
    private readonly attachments: AttachmentsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly safety: SafetyService,
    private readonly rateLimit: RateLimitService,
    private readonly audit: AuditService,
    private readonly world: WorldEventsService,
  ) {}

  // ─── what a person can see ───────────────────────────────────────────────

  /** Every channel the caller can read. Game rooms and community chats aren't hub channels. */
  async scope(ctx: TenantContext): Promise<Map<string, Chan>> {
    const mine = await this.db
      .for(ctx.tenantId)
      .conversation_members.find({ userId: ctx.userId }, { projection: { conversationId: 1 } })
      .toArray();
    const ids = mine.map((m) => m.conversationId);
    return this.load(ctx, {
      $or: [
        { _id: { $in: ids }, kind: { $in: ['channel_public', 'channel_private'] } },
        ...(ctx.role === 'guest'
          ? []
          : [{ kind: 'channel_public' as const, workspaceId: ctx.workspaceId }]),
      ],
    });
  }

  async one(ctx: TenantContext, id: string): Promise<Chan> {
    const { conversation: c } = await this.conversations.authorize(ctx, id, 'conversation.read');
    const chan = (await this.load(ctx, { _id: c._id })).get(c._id);
    if (!chan) throw notFound('Channel');
    return chan;
  }

  async teamsOf(ctx: TenantContext): Promise<string[]> {
    const rows = await this.db
      .for(ctx.tenantId)
      .member_groups.find({ memberIds: ctx.userId }, { projection: { _id: 1 } })
      .toArray();
    return rows.map((g) => g._id);
  }

  /** Posts for everyone, and announcements to some teams or people when the caller is one of them. */
  async forMe(ctx: TenantContext, scope: Map<string, Chan>): Promise<Filter<HubPostDoc>> {
    const runs = [...scope.values()].filter((x) => x.admin).map((x) => x.c._id);
    return {
      $or: [
        { target: null },
        { authorId: ctx.userId },
        { 'target.userIds': ctx.userId },
        { 'target.groupIds': { $in: await this.teamsOf(ctx) } },
        ...(runs.length ? [{ channelId: { $in: runs } }] : []),
      ],
    } as Filter<HubPostDoc>;
  }

  /** Announcements that ask the caller to confirm, and still wait for it. */
  async waiting(ctx: TenantContext, scope: Map<string, Chan>): Promise<string[]> {
    const t = this.db.for(ctx.tenantId);
    const followed = [...scope.values()].filter((x) => this.following(ctx, x)).map((x) => x.c._id);
    const rows = await t.hub_posts
      .find(
        {
          kind: 'notice',
          status: 'published',
          'announcement.mustAck': true,
          authorId: { $ne: ctx.userId },
          channelId: { $in: [...scope.keys()] },
          $and: [
            {
              $or: [
                { target: null, channelId: { $in: followed } },
                { 'target.userIds': ctx.userId },
                { 'target.groupIds': { $in: await this.teamsOf(ctx) } },
              ],
            },
            {
              $or: [
                { 'announcement.expiresAt': null },
                { 'announcement.expiresAt': { $gt: new Date() } },
              ],
            },
          ],
        } as Filter<HubPostDoc>,
        { projection: { _id: 1 }, sort: { publishedAt: -1 }, limit: 500 },
      )
      .toArray();
    if (!rows.length) return [];
    const ids = rows.map((r) => r._id);
    const done = new Set(
      (await t.hub_acks.find({ userId: ctx.userId, postId: { $in: ids } }).toArray()).map(
        (a) => a.postId,
      ),
    );
    return ids.filter((id) => !done.has(id));
  }

  /** A channel the caller runs. */
  async managed(ctx: TenantContext, id: string): Promise<Chan> {
    const chan = await this.one(ctx, id);
    if (!chan.admin) throw forbidden('Only the people who run this channel can do that');
    return chan;
  }

  /** The channels of a workspace with their pages, for work nobody in particular asked for. */
  async allOf(tenantId: string): Promise<Pick<Chan, 'c' | 'page'>[]> {
    const rows = await this.conversationsOf(tenantId, { archivedAt: null });
    const page = await this.pagesOf(tenantId, rows);
    return rows.map((c) => ({ c, page: page(c) }));
  }

  private conversationsOf(tenantId: string, filter: Filter<ConversationDoc>) {
    return this.db
      .for(tenantId)
      .conversations.find(
        {
          $and: [
            filter,
            {
              kind: { $in: ['channel_public', 'channel_private'] },
              deletedAt: null,
              gameId: null,
              gameRoomId: null,
              communityId: null,
            },
          ],
        } as Filter<ConversationDoc>,
        { sort: { name: 1 }, limit: 1000 },
      )
      .toArray();
  }

  /** What each of these channels has around it; one made in the chat has the usual page. */
  private async pagesOf(tenantId: string, rows: ConversationDoc[]) {
    const ids = rows.map((c) => c._id);
    const [pages, projects] = await Promise.all([
      this.db
        .for(tenantId)
        .hub_channels.find({ _id: { $in: ids } })
        .toArray(),
      this.work
        .for(tenantId)
        .projects.find({ conversationId: { $in: ids } }, { projection: { conversationId: 1 } })
        .toArray(),
    ]);
    const pageOf = new Map(pages.map((p) => [p._id, p]));
    const ofProject = new Set(projects.map((p) => p.conversationId));
    return (c: ConversationDoc): Page => {
      const type = ofProject.has(c._id) ? 'project' : hubTypeOfKind(c.kind);
      return (
        pageOf.get(c._id) ?? {
          type,
          category: 'other',
          tags: [],
          cover: 'indigo',
          coverImageId: null,
          departmentId: null,
          rules: hubDefaultRules(type),
          featured: false,
        }
      );
    };
  }

  private async load(ctx: TenantContext, filter: Filter<ConversationDoc>) {
    const t = this.db.for(ctx.tenantId);
    const rows = await this.conversationsOf(ctx.tenantId, filter);
    const ids = rows.map((c) => c._id);
    const [page, settings, members, follows, limits] = await Promise.all([
      this.pagesOf(ctx.tenantId, rows),
      this.settings(ctx),
      t.conversation_members.find({ userId: ctx.userId, conversationId: { $in: ids } }).toArray(),
      t.hub_follows.find({ userId: ctx.userId, channelId: { $in: ids } }).toArray(),
      t.hub_limits
        .find({
          userId: ctx.userId,
          channelId: { $in: ['', ...ids] },
          $or: [{ until: null }, { until: { $gt: new Date() } }],
        })
        .toArray(),
    ]);
    const memberOf = new Map(members.map((m) => [m.conversationId, m]));
    const followOf = new Map(follows.map((f) => [f.channelId, f]));
    const manager = isHubManager(ctx);
    return new Map(
      rows.map((c): [string, Chan] => {
        const m = memberOf.get(c._id) ?? null;
        const admin = isGroupAdmin(m?.role) || (manager && (c.kind === 'channel_public' || !!m));
        const here = limits.filter((l) => l.channelId === '' || l.channelId === c._id);
        const limit = here.find((l) => l.limit === 'all') ?? here[0];
        const may = (p: HubPower) => admin && (manager || settings.powers[p] === 'admins');
        return [
          c._id,
          {
            c,
            page: page(c),
            role: m?.role ?? null,
            joinedAt: m?.joinedAt ?? null,
            follow: followOf.get(c._id) ?? null,
            limited:
              limit && !admin
                ? {
                    limit: limit.limit,
                    until: limit.until?.toISOString() ?? null,
                    reason: limit.reason,
                  }
                : null,
            admin,
            powers: { announce: may('announce'), urgent: may('urgent'), pin: may('pin') },
          },
        ];
      }),
    );
  }

  following(ctx: TenantContext, x: Chan): boolean {
    return x.follow?.on ?? (!!x.role || (x.page.type === 'company' && ctx.role !== 'guest'));
  }

  can(ctx: TenantContext, x: Chan): HubChannelCan {
    const me = {
      member: !!x.role,
      admin: x.admin,
      manager: false,
      guest: ctx.role === 'guest',
    };
    const live = !x.c.archivedAt;
    const free = x.limited?.limit !== 'all';
    return {
      post: live && !x.limited && hubAllows(x.page.rules.post, me),
      comment: live && free && hubAllows(x.page.rules.comment, me),
      react: live && free,
      manage: x.admin,
      announce: live && x.powers.announce,
      urgent: live && x.powers.announce && x.powers.urgent,
      pin: live && x.powers.pin,
      feature: isHubManager(ctx) && x.c.kind === 'channel_public',
      join:
        live && !x.role && x.c.kind === 'channel_public' && tenantCan(ctx, 'channel.public.join'),
      leave: !!x.role,
    };
  }

  // ─── people ───────────────────────────────────────────────────────────────

  toPerson(u: UserDoc): HubPerson {
    return {
      userId: u._id,
      name: nameOf(u),
      title: u.title,
      avatarUrl: photoOf(u, u.tenantId),
    };
  }

  async people(ctx: Pick<TenantContext, 'tenantId'>, ids: Iterable<string>) {
    const wanted = [...new Set(ids)];
    const rows = wanted.length
      ? await this.db
          .for(ctx.tenantId)
          .users.find(
            { _id: { $in: wanted } },
            {
              projection: {
                tenantId: 1,
                displayName: 1,
                title: 1,
                avatarKey: 1,
                linkedAvatarUrl: 1,
                shown: 1,
              },
            },
          )
          .toArray()
      : [];
    const by = new Map(rows.map((u) => [u._id, this.toPerson(u)]));
    return (id: string): HubPerson =>
      by.get(id) ?? { userId: id, name: 'Someone', title: null, avatarUrl: null };
  }

  /** Active people who aren't outside guests, and the guests apart. */
  async activePeople(tenantId: string) {
    const t = this.db.for(tenantId);
    const [users, guests] = await Promise.all([
      t.users.find({ status: 'active' }, { projection: { _id: 1 } }).toArray(),
      t.memberships.find({ role: 'guest' }, { projection: { userId: 1 } }).toArray(),
    ]);
    const guest = new Set(guests.map((g) => g.userId));
    const all = new Set(users.map((u) => u._id));
    return { all, staff: new Set([...all].filter((id) => !guest.has(id))) };
  }

  /** Who follows each channel: members and whoever chose to, never someone who can't read it. */
  async followersOf(tenantId: string, chans: Pick<Chan, 'c' | 'page'>[]) {
    const t = this.db.for(tenantId);
    const ids = chans.map((x) => x.c._id);
    const [people, members, rows] = await Promise.all([
      this.activePeople(tenantId),
      t.conversation_members
        .find(
          { conversationId: { $in: ids } },
          { projection: { conversationId: 1, userId: 1, role: 1 } },
        )
        .toArray(),
      t.hub_follows.find({ channelId: { $in: ids } }).toArray(),
    ]);
    const out = new Map<
      string,
      {
        members: Map<string, ConversationRole>;
        followers: Set<string>;
        levels: Map<string, HubLevel>;
      }
    >(ids.map((id) => [id, { members: new Map(), followers: new Set(), levels: new Map() }]));
    for (const m of members)
      if (people.all.has(m.userId)) {
        const x = out.get(m.conversationId)!;
        x.members.set(m.userId, m.role);
        x.followers.add(m.userId);
      }
    const open = new Set(chans.filter((x) => x.c.kind === 'channel_public').map((x) => x.c._id));
    for (const x of chans)
      if (x.page.type === 'company' && open.has(x.c._id)) {
        const f = out.get(x.c._id)!.followers;
        for (const id of people.staff) f.add(id);
      }
    for (const r of rows) {
      const x = out.get(r.channelId)!;
      if (r.level) x.levels.set(r.userId, r.level);
      if (r.on === false) x.followers.delete(r.userId);
      else if (r.on && open.has(r.channelId) && people.staff.has(r.userId))
        x.followers.add(r.userId);
    }
    return out;
  }

  /**
   * The people of one channel for notifications: who can read it, who follows, how loud. With an
   * announcement to some teams or people, those take the followers' place.
   */
  async audience(tenantId: string, x: Pick<Chan, 'c' | 'page'>, post?: Targeted) {
    const target = post?.target;
    const [f, people, teams] = await Promise.all([
      this.followersOf(tenantId, [x]),
      this.activePeople(tenantId),
      target?.groupIds.length
        ? this.db
            .for(tenantId)
            .member_groups.find({ _id: { $in: target.groupIds } }, { projection: { memberIds: 1 } })
            .toArray()
        : [],
    ]);
    const { members, followers, levels } = f.get(x.c._id)!;
    const inChannel = (id: string) =>
      members.has(id) || (x.c.kind === 'channel_public' && people.staff.has(id));
    const admins = [...members].filter(([, role]) => isGroupAdmin(role)).map(([id]) => id);
    const chosen =
      target &&
      new Set([...target.userIds, ...teams.flatMap((g) => g.memberIds)].filter(inChannel));
    const also = new Set([...admins, post?.authorId]);
    return {
      followers: chosen ?? followers,
      canRead: (id: string) => inChannel(id) && (!chosen || chosen.has(id) || also.has(id)),
      level: (id: string): HubLevel => levels.get(id) ?? 'all',
      admins,
    };
  }

  // ─── channels as the apps show them ──────────────────────────────────────

  async toChannels(ctx: TenantContext, chans: Chan[]): Promise<HubChannel[]> {
    if (!chans.length) return [];
    const forMe = await this.forMe(ctx, new Map(chans.map((x) => [x.c._id, x])));
    const t = this.db.for(ctx.tenantId);
    const ids = chans.map((x) => x.c._id);
    const user = await t.users.findOne({ _id: ctx.userId }, { projection: { createdAt: 1 } });
    const since = (x: Chan) =>
      x.follow?.seenAt ?? x.joinedAt ?? x.follow?.at ?? user?.createdAt ?? new Date();
    const followed = chans.filter((x) => this.following(ctx, x));
    const [follow, posts, unseen, covers, teams] = await Promise.all([
      this.followersOf(ctx.tenantId, chans),
      t.hub_posts
        .aggregate<{ _id: string; n: number; last: Date }>([
          { $match: { channelId: { $in: ids }, status: 'published', ...forMe } },
          { $group: { _id: '$channelId', n: { $sum: 1 }, last: { $max: '$publishedAt' } } },
        ])
        .toArray(),
      followed.length
        ? t.hub_posts
            .aggregate<{ _id: string; n: number }>([
              {
                $match: {
                  status: 'published',
                  authorId: { $ne: ctx.userId },
                  $and: [
                    forMe,
                    {
                      $or: followed.map((x) => ({
                        channelId: x.c._id,
                        publishedAt: { $gt: since(x) },
                      })),
                    },
                  ],
                },
              },
              { $group: { _id: '$channelId', n: { $sum: 1 } } },
            ])
            .toArray()
        : [],
      this.attachments.stableSignedUrls(
        ctx.tenantId,
        chans.flatMap((x) => x.page.coverImageId ?? []),
      ),
      this.departments(ctx),
    ]);
    const postsOf = new Map(posts.map((p) => [p._id, p]));
    const unseenOf = new Map(unseen.map((p) => [p._id, p.n]));
    const teamName = new Map(teams.map((d) => [d.departmentId, d.name]));
    return chans.map((x): HubChannel => {
      const f = follow.get(x.c._id)!;
      const p = postsOf.get(x.c._id);
      const team = x.page.departmentId;
      return {
        channelId: x.c._id,
        name: x.c.name ?? 'Channel',
        type: x.page.type,
        visibility: x.c.kind === 'channel_public' ? 'open' : 'invite',
        about: x.c.topic ?? '',
        category: x.page.category,
        tags: x.page.tags,
        icon: iconOf(x.c),
        cover: x.page.cover,
        coverUrl: (x.page.coverImageId && covers.get(x.page.coverImageId)?.url) || null,
        departmentId: team && teamName.has(team) ? team : null,
        departmentName: (team && teamName.get(team)) || null,
        featured: x.page.featured,
        archived: !!x.c.archivedAt,
        members: f.members.size,
        followers: f.followers.size,
        posts: p?.n ?? 0,
        lastPostAt: p?.last.toISOString() ?? null,
        createdAt: x.c.createdAt.toISOString(),
        me: {
          role: x.role,
          following: this.following(ctx, x),
          level: x.follow?.level ?? 'all',
          unseen: unseenOf.get(x.c._id) ?? 0,
          limited: x.limited,
        },
        can: this.can(ctx, x),
      };
    });
  }

  async departments(ctx: Pick<TenantContext, 'tenantId'>) {
    const rows = await this.db
      .for(ctx.tenantId)
      .member_groups.find({}, { sort: { name: 1 }, projection: { name: 1 } })
      .toArray();
    return rows.map((g) => ({ departmentId: g._id, name: g.name }));
  }

  async home(
    ctx: TenantContext,
    social: {
      publisher: boolean;
      toApprove: number;
      insights: boolean;
      off: CommunitySectionId[];
    },
  ): Promise<HubHome> {
    const t = this.db.for(ctx.tenantId);
    const scope = await this.scope(ctx);
    const chans = [...scope.values()];
    const manager = isHubManager(ctx);
    const runs = chans.filter((x) => x.admin).map((x) => x.c._id);
    const guest = ctx.role === 'guest';
    const [channels, settings, tenant, person, departments, reported, waiting] = await Promise.all([
      this.toChannels(ctx, chans),
      this.settings(ctx),
      this.db.tenants.findOne({ _id: ctx.tenantId }, { projection: { name: 1 } }),
      this.people(ctx, [ctx.userId]),
      guest ? [] : this.departments(ctx),
      runs.length
        ? t.hub_reports.distinct('targetId', { channelId: { $in: runs }, status: 'open' })
        : [],
      this.waiting(ctx, scope),
    ]);
    const moderator = manager || runs.length > 0;
    const may = manager || settings.createChannels === 'everyone';
    const open = may && tenantCan(ctx, 'channel.public.create');
    const closed = may && tenantCan(ctx, 'channel.private.create');
    return {
      me: person(ctx.userId),
      company: { name: tenant?.name ?? '' },
      channels,
      menu: hubMenu(settings, {
        manager,
        moderator,
        publisher: social.publisher,
        insights: social.insights,
        off: social.off,
      }),
      settings,
      manager,
      moderator,
      create: {
        types: [
          ...(manager && open ? (['company'] as const) : []),
          ...(open || closed ? (['department', 'project'] as const) : []),
          ...(open ? (['community'] as const) : []),
          ...(closed ? (['private'] as const) : []),
        ],
      },
      departments,
      waiting: waiting.length,
      reported: reported.length,
      toApprove: social.toApprove,
    };
  }

  async page(ctx: TenantContext, id: string): Promise<HubChannelPage> {
    const x = await this.one(ctx, id);
    const [[channel], admins, member] = await Promise.all([
      this.toChannels(ctx, [x]),
      this.conversations.adminIds(ctx.tenantId, id),
      this.db
        .for(ctx.tenantId)
        .conversation_members.findOne({ conversationId: id, userId: ctx.userId }),
    ]);
    const person = await this.people(ctx, admins);
    const manages = !!channel!.can.manage;
    const owner = await this.db
      .for(ctx.tenantId)
      .conversation_members.findOne({ conversationId: id, role: 'owner' });
    return {
      ...channel!,
      // Who runs a channel is for those who run it (docs/role-privacy.md).
      owner: owner && manages ? person(owner.userId) : null,
      admins: manages ? admins.map(person) : [],
      rules: x.page.rules,
      chatNotify: member ? (member.notifyLevel ?? 'all') : null,
    };
  }

  async listPeople(
    ctx: TenantContext,
    id: string,
    q: unknown,
  ): Promise<HubListPage<HubChannelPerson>> {
    const f = parse(HubPeopleQuerySchema, q ?? {});
    const x = await this.one(ctx, id);
    // Guests only see the people of channels they are in, as in the chat itself.
    if (ctx.role === 'guest' && f.list === 'followers') throw forbidden();
    const { members, followers } = (await this.followersOf(ctx.tenantId, [x])).get(id)!;
    const manages = this.can(ctx, x).manage;
    const ids = f.list === 'members' ? [...members.keys()] : [...followers];
    const offset = Number(f.cursor) || 0;
    const rows = await this.db
      .for(ctx.tenantId)
      .users.find(
        {
          _id: { $in: ids },
          ...(f.q
            ? { displayName: { $regex: f.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }
            : {}),
        },
        { sort: { displayName: 1, _id: 1 }, skip: offset, limit: PEOPLE_PAGE + 1 },
      )
      .toArray();
    return {
      items: rows.slice(0, PEOPLE_PAGE).map((u) => {
        const role = members.get(u._id) ?? null;
        return {
          ...this.toPerson(u),
          role: role && u._id !== ctx.userId && !manages ? ('member' as const) : role,
        };
      }),
      next: rows.length > PEOPLE_PAGE ? String(offset + PEOPLE_PAGE) : null,
    };
  }

  /** The right-hand panel: only from channels the caller can read. */
  async side(ctx: TenantContext): Promise<Omit<CommunitySide, 'campaigns'>> {
    const t = this.db.for(ctx.tenantId);
    const scope = await this.scope(ctx);
    const ids = [...scope.keys()];
    const forMe = await this.forMe(ctx, scope);
    const [active, tags, myTeams, events] = await Promise.all([
      t.hub_posts
        .aggregate<{ _id: string; n: number }>([
          {
            $match: {
              channelId: { $in: ids },
              status: 'published',
              publishedAt: { $gt: new Date(Date.now() - 14 * DAY) },
              ...forMe,
            },
          },
          { $group: { _id: '$channelId', n: { $sum: { $add: [1, '$score'] } } } },
          { $sort: { n: -1, _id: 1 } },
        ])
        .toArray(),
      t.hub_posts
        .aggregate<{ _id: string; n: number }>([
          {
            $match: {
              channelId: { $in: ids },
              status: 'published',
              publishedAt: { $gt: new Date(Date.now() - 30 * DAY) },
              ...forMe,
            },
          },
          { $unwind: '$hashtags' },
          { $group: { _id: '$hashtags', n: { $sum: 1 } } },
          { $sort: { n: -1, _id: 1 } },
          { $limit: 8 },
        ])
        .toArray(),
      this.teamsOf(ctx),
      this.world.discover(ctx, { list: 'work', limit: 3 }).catch(() => ({ items: [] })),
    ]);
    const open = (x: Chan | undefined): x is Chan =>
      !!x && x.c.kind === 'channel_public' && !x.c.archivedAt;
    const trending = active
      .map((a) => scope.get(a._id))
      .filter(open)
      .slice(0, 5);
    const mine = [...scope.values()].filter((x) => this.following(ctx, x));
    const likes = new Set(mine.flatMap((x) => [`c:${x.page.category}`, ...x.page.tags]));
    const team = new Set(myTeams);
    const busy = new Map(active.map((a) => [a._id, a.n]));
    // Your team's channels first, then ones like those you follow, then what's lively.
    const worth = (x: Chan) =>
      (x.page.departmentId && team.has(x.page.departmentId) ? 10 : 0) +
      (x.page.featured ? 4 : 0) +
      (x.page.category !== 'other' && likes.has(`c:${x.page.category}`) ? 2 : 0) +
      x.page.tags.filter((g) => likes.has(g)).length * 2 +
      Math.log10(1 + (busy.get(x.c._id) ?? 0));
    const recommended = [...scope.values()]
      .filter((x) => open(x) && !this.following(ctx, x) && x.follow?.on !== false)
      .sort((a, b) => worth(b) - worth(a))
      .slice(0, 5);
    const all = await this.toChannels(ctx, [...new Set([...trending, ...recommended])]);
    const by = new Map(all.map((c) => [c.channelId, c]));
    return {
      trendingChannels: trending.map((x) => by.get(x.c._id)!),
      recommended: recommended.map((x) => by.get(x.c._id)!),
      events: events.items,
      hashtags: tags.map((g) => ({ tag: g._id, posts: g.n })),
    };
  }

  // ─── making and changing channels ────────────────────────────────────────

  async create(ctx: TenantContext, body: unknown): Promise<HubChannelPage> {
    const b = parse(CreateHubChannelSchema, body);
    const t = this.db.for(ctx.tenantId);
    // Sent twice (an offline retry, a double tap): the first one stands.
    const same = await t.hub_channels.findOne({ createdBy: ctx.userId, clientId: b.clientId });
    if (same) return this.page(ctx, same._id);
    if (b.type === 'company' && !isHubManager(ctx))
      throw forbidden('Only people who run Community Hub can make a company channel');
    const { coverImageId, team } = await this.checkFields(ctx, b);
    const c = await this.groups.create(ctx, {
      kind: b.visibility === 'open' ? 'channel_public' : 'channel_private',
      name: b.name,
      topic: b.about,
      memberIds: [
        ...new Set([
          ...b.memberIds,
          ...(b.includeTeam && team ? await this.activeOf(ctx, team) : []),
        ]),
      ],
    });
    const id = c.conversationId;
    try {
      await t.hub_channels.insertOne({
        _id: id,
        type: b.type,
        category: b.category,
        tags: b.tags,
        cover: b.cover,
        coverImageId,
        departmentId: b.departmentId,
        rules: b.rules ?? hubDefaultRules(b.type),
        featured: false,
        createdBy: ctx.userId,
        clientId: b.clientId,
        updatedAt: new Date(),
      });
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
    }
    if (b.icon) await this.groups.setIcon(ctx, id, b.icon);
    const x = await this.one(ctx, id);
    this.changed(x, { area: 'channel', channelId: id, list: true });
    return this.page(ctx, id);
  }

  private async activeOf(ctx: TenantContext, team: { memberIds: string[] }) {
    const rows = await this.db
      .for(ctx.tenantId)
      .users.find({ _id: { $in: team.memberIds }, status: 'active' }, { projection: { _id: 1 } })
      .toArray();
    return rows.map((u) => u._id);
  }

  private async checkFields(
    ctx: TenantContext,
    b: { coverImageId?: string | null; departmentId?: string | null; tags?: string[] },
  ) {
    const t = this.db.for(ctx.tenantId);
    const team = b.departmentId ? await t.member_groups.findOne({ _id: b.departmentId }) : null;
    if (b.departmentId && !team)
      throw new AppError('VALIDATION_FAILED', 'That team no longer exists');
    if (b.coverImageId) await this.coverFile(ctx, b.coverImageId);
    if (b.tags?.length) await this.safety.check(ctx, { surface: 'group_info', texts: b.tags });
    return { coverImageId: b.coverImageId ?? null, team };
  }

  async update(ctx: TenantContext, id: string, body: unknown): Promise<HubChannelPage> {
    const b = parse(UpdateHubChannelSchema, body);
    const x = await this.managed(ctx, id);
    const manager = isHubManager(ctx);
    if (b.featured !== undefined && !this.can(ctx, x).feature)
      throw forbidden('Only people who run Community Hub can feature an open channel');
    if (b.type && b.type !== x.page.type) {
      if (!manager && (b.type === 'company' || x.page.type === 'company'))
        throw forbidden('Only people who run Community Hub can change a company channel');
      if (!hubTypeFits(b.type, x.c.kind))
        throw new AppError(
          'VALIDATION_FAILED',
          'That kind of channel can’t have this channel’s access',
        );
    }
    const newCover = b.coverImageId && b.coverImageId !== x.page.coverImageId;
    await this.checkFields(ctx, { ...b, coverImageId: newCover ? b.coverImageId : null });
    const t = this.db.for(ctx.tenantId);
    const { about, ...fields } = b;
    if (about !== undefined && about !== (x.c.topic ?? '')) {
      await this.safety.check(ctx, { surface: 'group_info', texts: [about] });
      const c = await t.conversations.findOneAndUpdate(
        { _id: id },
        { $set: { topic: about || null } },
        { returnDocument: 'after' },
      );
      await this.conversations.announce(
        ctx,
        c!,
        await this.conversations.memberIds(ctx.tenantId, id),
      );
    }
    const page = { ...x.page, ...fields };
    await t.hub_channels.updateOne(
      { _id: id },
      {
        $set: {
          type: page.type,
          category: page.category,
          tags: page.tags,
          cover: page.cover,
          coverImageId: page.coverImageId,
          departmentId: page.departmentId,
          rules: page.rules,
          featured: page.featured,
          updatedAt: new Date(),
        },
        $setOnInsert: { _id: id, createdBy: x.c.createdBy },
      },
      { upsert: true },
    );
    if (newCover || b.coverImageId === null) await this.dropCover(ctx, x.page.coverImageId);
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.channel_updated',
      target: { type: 'conversation', id },
      metadata: { fields: Object.keys(b) },
    });
    this.changed(x, { area: 'channel', channelId: id, list: true });
    return this.page(ctx, id);
  }

  /** A cover is a picture the caller has just uploaded. */
  async coverFile(ctx: TenantContext, id: string) {
    const a = await this.db.for(ctx.tenantId).attachments.findOne({
      _id: id,
      uploaderId: ctx.userId,
      conversationId: `hub:${ctx.userId}`,
      status: 'ready',
      deletedAt: null,
    });
    if (!a || !/^image\//i.test(a.mimeType))
      throw new AppError('VALIDATION_FAILED', 'Upload the cover picture again');
  }

  async dropCover(ctx: TenantContext, attachmentId: string | null) {
    if (!attachmentId) return;
    const a = await this.db.for(ctx.tenantId).attachments.findOne({ _id: attachmentId });
    if (a && !a.deletedAt) await this.attachments.erase(ctx.tenantId, a, ctx.userId);
  }

  // ─── a person's place in a channel ───────────────────────────────────────

  async follow(ctx: TenantContext, id: string, body: unknown): Promise<HubChannelPage> {
    const b = parse(HubFollowSchema, body);
    const x = await this.one(ctx, id);
    await this.rateLimit.consume('hub_engage', `${ctx.tenantId}:${ctx.userId}`);
    const was = this.following(ctx, x);
    await this.place(ctx, id, {
      ...(b.follow === undefined ? {} : { on: b.follow }),
      ...(b.level === undefined ? {} : { level: b.level }),
      ...(b.follow && !was ? { at: new Date() } : {}),
    });
    if (b.follow && !was) void this.tellFollowed(ctx, x);
    return this.moved(ctx, x);
  }

  async member(ctx: TenantContext, id: string, body: unknown): Promise<HubChannelPage | null> {
    const { member } = parse(HubMemberSchema, body);
    const x = await this.one(ctx, id);
    if (member !== !!x.role) {
      if (member) await this.conversations.join(ctx, id);
      else await this.groups.removeMember(ctx, id, ctx.userId);
    }
    // Joining follows; leaving stops, unless the person follows on purpose afterwards.
    if (member && x.follow?.on === false) await this.place(ctx, id, { on: true });
    if (!member && x.c.kind === 'channel_private') {
      this.changedForMe(ctx, { area: 'channel', channelId: id, list: true });
      this.changed(x, { area: 'channel', channelId: id });
      return null;
    }
    return this.moved(ctx, x);
  }

  private async moved(ctx: TenantContext, x: Chan) {
    this.changedForMe(ctx, { area: 'channel', channelId: x.c._id, list: true });
    this.changed(x, { area: 'channel', channelId: x.c._id });
    return this.page(ctx, x.c._id);
  }

  private place(ctx: TenantContext, channelId: string, set: Partial<HubFollowDoc>) {
    return this.db
      .for(ctx.tenantId)
      .hub_follows.updateOne(
        { channelId, userId: ctx.userId },
        { $set: set, ...(set.at ? {} : { $setOnInsert: { at: new Date() } as never }) },
        { upsert: true },
      );
  }

  /** The channel's posts are on screen: nothing in it is new any more. */
  async opened(ctx: TenantContext, id: string): Promise<void> {
    await this.one(ctx, id);
    await this.place(ctx, id, { seenAt: new Date() });
    this.changedForMe(ctx, { area: 'channel', channelId: id });
  }

  private async tellFollowed(ctx: TenantContext, x: Chan) {
    const [a, person] = await Promise.all([
      this.audience(ctx.tenantId, x),
      this.people(ctx, [ctx.userId]),
    ]);
    await this.tell(
      ctx,
      a.admins.filter((id) => a.level(id) !== 'muted'),
      {
        kind: 'hub_follow',
        key: `hub:follow:${x.c._id}:${ctx.userId}`,
        preview: x.c.name ?? '',
        title: person(ctx.userId).name,
        body: `Follows ${x.c.name}`,
        channelId: x.c._id,
      },
    );
  }

  async recommend(ctx: TenantContext, id: string, body: unknown): Promise<{ sent: number }> {
    const b = parse(HubRecommendSchema, body);
    const x = await this.one(ctx, id);
    if (x.c.kind !== 'channel_public')
      throw new AppError(
        'VALIDATION_FAILED',
        'This channel is private. Its admins can add people instead.',
      );
    if (ctx.role === 'guest') throw forbidden();
    await this.rateLimit.consume('hub_recommend', `${ctx.tenantId}:${ctx.userId}`);
    if (b.note) await this.safety.check(ctx, { surface: 'chat_direct', texts: [b.note] });
    const [a, person] = await Promise.all([
      this.audience(ctx.tenantId, x),
      this.people(ctx, [ctx.userId]),
    ]);
    const to = [...new Set(b.userIds)].filter((u) => u !== ctx.userId && a.canRead(u));
    await this.tell(ctx, to, {
      kind: 'hub_recommend',
      key: `hub:rec:${id}:${ctx.userId}`,
      preview: b.note ? `${x.c.name}: ${b.note}` : (x.c.name ?? ''),
      title: person(ctx.userId).name,
      body: `Suggests the channel ${x.c.name}`,
      channelId: id,
    });
    return { sent: to.length };
  }

  // ─── settings ────────────────────────────────────────────────────────────

  async settings(ctx: Pick<TenantContext, 'tenantId'>): Promise<HubSettings> {
    const doc = await this.db.for(ctx.tenantId).hub_settings.findOne({});
    return { ...DEFAULT_HUB_SETTINGS, ...doc?.value };
  }

  async setSettings(ctx: TenantContext, body: unknown): Promise<HubSettings> {
    if (!isHubManager(ctx)) throw forbidden();
    const given = (body ?? {}) as Partial<HubSettings>;
    // An app from before the powers doesn't send them: they stay as they are.
    const value = parse(HubSettingsSchema, {
      ...given,
      powers: given.powers ?? (await this.settings(ctx)).powers,
    });
    await this.db
      .for(ctx.tenantId)
      .hub_settings.updateOne(
        {},
        { $set: { value, updatedBy: ctx.userId, updatedAt: new Date() } },
        { upsert: true },
      );
    await this.audit.record({
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action: 'community.settings_updated',
    });
    this.realtime.toTenant(ctx.tenantId, 'hub:changed', { area: 'settings', list: true });
    return value;
  }

  // ─── shared with posts and comments ──────────────────────────────────────

  /** Live, to people who can read the channel: ids only, the apps read again what they show. */
  changed(x: Pick<Chan, 'c'>, e: HubChangedEvent) {
    if (x.c.kind === 'channel_public') this.realtime.toTenant(x.c.tenantId, 'hub:changed', e);
    else this.realtime.toConversation(x.c.tenantId, x.c._id, 'hub:changed', e);
  }

  /** Live, to everyone in the workspace. */
  changedAll(tenantId: string, e: HubChangedEvent) {
    this.realtime.toTenant(tenantId, 'hub:changed', e);
  }

  /** Live, on the caller's own devices only. */
  changedForMe(ctx: TenantContext, e: HubChangedEvent) {
    this.changedFor(ctx.tenantId, ctx.userId, e);
  }

  changedFor(tenantId: string, userId: string, e: HubChangedEvent) {
    this.realtime.toUser(tenantId, userId, 'hub:changed', e);
  }

  /** In the bell and pushed. Never holds up or fails what caused it. */
  async tell(ctx: TenantContext, userIds: string[], n: HubNotice): Promise<void> {
    const to = n.system ? userIds : userIds.filter((id) => id !== ctx.userId);
    if (!to.length) return;
    const ids = {
      ...(n.channelId ? { hubChannelId: n.channelId } : {}),
      ...(n.postId ? { hubPostId: n.postId } : {}),
      ...(n.commentId ? { hubCommentId: n.commentId } : {}),
    };
    try {
      const me = (await this.people(ctx, [ctx.userId]))(ctx.userId);
      await this.notifications.notifyEvent(ctx.tenantId, to, {
        kind: n.kind,
        key: n.key,
        actorId: n.aboutId ?? ctx.userId,
        actorName: n.aboutId || n.system ? n.title : me.name,
        actorAvatarUrl: n.aboutId || n.system ? null : me.avatarUrl,
        ...ids,
        preview: n.preview,
        urgent: n.urgent,
        push: {
          title: n.title,
          body: n.body,
          data: {
            type: 'work',
            kind: n.kind,
            actorId: n.aboutId ?? ctx.userId,
            ...ids,
          },
        },
      });
    } catch (e) {
      this.log.warn(`${n.kind} not sent: ${String(e)}`);
    }
  }

  /** Posts that quote a channel need only these. */
  brief(x: Chan): HubChannelBrief {
    return {
      channelId: x.c._id,
      name: x.c.name ?? 'Channel',
      type: x.page.type,
      visibility: x.c.kind === 'channel_public' ? 'open' : 'invite',
      icon: iconOf(x.c),
      cover: x.page.cover,
    };
  }
}
