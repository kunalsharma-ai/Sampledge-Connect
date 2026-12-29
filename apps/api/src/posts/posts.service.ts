import { EntitlementsService } from '../entitlements/entitlements.service.js';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Readable } from 'node:stream';
import { MongoServerError } from 'mongodb';
import {
  BulkPostsSchema,
  CalendarQuerySchema,
  ContentQuerySchema,
  CreateCommentSchema,
  CreatePostSchema,
  EditCommentSchema,
  EditPostSchema,
  FeedQuerySchema,
  HashtagSetSchema,
  MAX_PINNED_POSTS,
  MAX_POST_HASHTAGS,
  checkPostFile,
  checkPostPolicy,
  durationLabel,
  maxPlayedMs,
  type ContentPolicy,
  type PostingRules,
  POST_CONTENT_TABS,
  POST_FORMATS,
  POST_FORMAT_LABEL,
  POST_MEDIA_TYPES,
  POST_REACTION_META,
  PostUploadSchema,
  ReactPostSchema,
  VotePollSchema,
  cleanHashtag,
  hashtagsOf,
  mediaLookMatrix,
  playedMs,
  tabFormats,
  DISCUSSION_FORMATS,
  mentionHandlesOf,
  uuidv7,
  type CalendarEntry,
  type CommentPage,
  type ContentPage,
  type EngageWho,
  type FeedItem,
  type FeedPage,
  type HashtagSet,
  type MediaLook,
  type MediaTrim,
  type NetworkPerson,
  type Post,
  type PostAbilities,
  type PostComment,
  type PostContentTab,
  type PostFormat,
  type PostNotificationKind,
  type PostReactionEntry,
  type ProfilePeopleList,
  type ProfilePostsPage,
  type UploadTicket,
  avatarStickerText,
} from '@sampledge/contracts';
import { PanelAccess } from '../panel-network/panel-access.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import { NetworkPolicyService } from '../network/network-policy.service.js';
import { ContentPolicyService } from './content-policy.service.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type {
  NetworkProfileDoc,
  PostCommentDoc,
  PostDoc,
  PostRepostDoc,
} from '../database/documents.js';
import { TenantDb, newId, type ScopedDb } from '../database/tenant-db.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { InsightsService } from '../insights/insights.service.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { seenBy } from '../network/discovery-index.js';
import { closedReason } from '../network/network-gate.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { StatusService } from '../network/status.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StreaksService } from '../streaks/streaks.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { SafetyService } from '../safety/safety.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { runJob } from '../health/jobs.js';

interface Viewer {
  userId: string;
  connected: Set<string>;
  following: Set<string>;
  hidden: Set<string>;
}

/** Who is acting: the network identity behind this session (work sessions use their link). */
interface Me {
  net: ScopedDb;
  profile: NetworkProfileDoc;
  userId: string;
  /** A context in the network tenant, for uploads. */
  netCtx: TenantContext;
}

type ParsedPost = ReturnType<typeof CreatePostSchema.parse>;
type Body = Pick<
  PostDoc,
  | 'format'
  | 'title'
  | 'text'
  | 'media'
  | 'coverId'
  | 'link'
  | 'cta'
  | 'location'
  | 'hashtags'
  | 'extraHashtags'
  | 'story'
  | 'mentionIds'
  | 'poll'
  | 'event'
  | 'celebration'
  | 'audience'
  | 'userIds'
  | 'controls'
  | 'quoteOf'
>;
type Audienced = Pick<PostDoc, 'authorId' | 'audience' | 'userIds' | 'status' | 'archivedAt'>;

const isPrivate = (p: NetworkProfileDoc | undefined) =>
  !!(p?.privacy as { privateAccount?: boolean } | undefined)?.privateAccount;

const ZERO_COUNTS = { reactions: 0, comments: 0, reposts: 0, quotes: 0, saves: 0 };
const NEW_POST_FANOUT = 500;
const SWEEP_MS = 20_000;
/** Retention (admin controls) runs at most this often. */
const RETENTION_MS = 60 * 60_000;
const DAY_MS = 86_400_000;
const clip = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isDup = (e: unknown) => e instanceof MongoServerError && e.code === 11000;
/** Formats whose files are photos or videos (shown in grids). */
const VISUAL: PostFormat[] = ['photo', 'carousel', 'video', 'reel'];

/**
 * Posts and the Content Studio (docs/posts.md): text, photo, carousel, video, reel, audio,
 * document, link, article, poll, event and celebration posts; drafts and scheduled posts;
 * reactions, comments and replies, reposts and quotes, saves, poll votes; the feed, hashtags,
 * people's grids, the publishing calendar and your Content manager.
 *
 * - Everything lives in the network tenant and belongs to network identities. A work session
 *   acts as the network profile it is linked to, so posts are the same in both accounts.
 * - Visibility (audience, private accounts, blocks and suspensions either way) and each
 *   post's controls (who may comment and react, reposts, sharing, downloads, hidden counts)
 *   are checked here on every read and write, never only in the apps.
 * - Live: every change sends `network:changed { scope: 'posts', id }` to everyone who can see
 *   the post, on their network devices and the work account linked to it.
 * - Every like, comment, reply, repost, quote and mention notifies (bell, pop-up, push) and is
 *   recorded for Analytics & Insights.
 */
@Injectable()
export class PostsService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Posts');
  private timer: NodeJS.Timeout | null = null;
  private retentionAt = 0;

  constructor(
    private readonly network: NetworkService,
    private readonly tenant: NetworkTenant,
    private readonly attachments: AttachmentsService,
    private readonly notifications: NotificationsService,
    private readonly insights: InsightsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    private readonly db: TenantDb,
    private readonly statuses: StatusService,
    private readonly contentPolicy: ContentPolicyService,
    private readonly orgPolicy: NetworkPolicyService,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
    private readonly streaks: StreaksService,
    private readonly safety: SafetyService,
    private readonly entitlements: EntitlementsService,
    private readonly panel: PanelAccess,
  ) {
    this.insights.registerSubject('post', {
      load: async (ids, viewerId) => {
        const net = await this.network.net();
        const [posts, v] = await Promise.all([
          net.posts.find({ _id: { $in: ids } }).toArray(),
          this.viewer(viewerId),
        ]);
        const authors = await this.profiles(posts.map((p) => p.authorId));
        return new Map(
          posts.map((p) => [
            p._id,
            {
              ownerId: p.authorId,
              visible: this.canView(p, v, authors.get(p.authorId)),
              format: p.format,
              text: p.title || p.text,
              createdAt: p.publishAt ?? p.createdAt,
              deleted: false,
            },
          ]),
        );
      },
    });
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call publishDue() directly
    this.timer = setInterval(() => {
      void runJob('posts.publishDue', () => this.publishDue());
      if (Date.now() - this.retentionAt > RETENTION_MS) {
        this.retentionAt = Date.now();
        void runJob('posts.applyRetention', () => this.applyRetention());
      }
    }, SWEEP_MS);
    this.timer.unref();
  }
  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  // ─── identity and visibility ──────────────────────────────────────────────

  async me(ctx: TenantContext): Promise<Me> {
    const net = await this.network.net();
    const { tenantId, workspaceId } = await this.tenant.get();
    const profile =
      ctx.tenantId === tenantId
        ? await net.network_profiles.findOne({ userId: ctx.userId })
        : await net.network_profiles.findOne({
            homeTenantId: ctx.tenantId,
            homeUserId: ctx.userId,
          });
    if (!profile)
      throw new AppError(
        'FORBIDDEN',
        'Join SampConnect Network from your work account to post and see posts',
        { reason: 'not_linked' },
      );
    const closed = closedReason(profile);
    if (closed) throw forbidden(closed);
    return {
      net,
      profile,
      userId: profile.userId,
      netCtx:
        ctx.tenantId === tenantId
          ? ctx
          : { ...ctx, tenantId, workspaceId, userId: profile.userId, role: 'guest' },
    };
  }

  private async viewer(userId: string): Promise<Viewer> {
    const net = await this.network.net();
    const [conns, follows, hidden] = await Promise.all([
      net.network_connections.find({ userId }, { projection: { otherUserId: 1 } }).toArray(),
      net.network_follows
        .find({ followerId: userId, targetType: 'user' }, { projection: { targetId: 1 } })
        .toArray(),
      this.network.hiddenFor(userId),
    ]);
    return {
      userId,
      connected: new Set(conns.map((c) => c.otherUserId)),
      following: new Set(follows.map((f) => f.targetId)),
      hidden,
    };
  }

  /** Published, not archived, audience rules, private accounts, blocks and suspensions. */
  canView(p: PostDoc, v: Viewer, author: NetworkProfileDoc | undefined): boolean {
    if (p.authorId === v.userId) return true;
    if (p.status !== 'published' || p.archivedAt) return false;
    if (!author || author.suspendedAt || v.hidden.has(p.authorId)) return false;
    const connected = v.connected.has(p.authorId);
    const follows = v.following.has(p.authorId);
    // A private account shows posts only to approved followers and connections.
    if (isPrivate(author) && !connected && !follows) return false;
    switch (p.audience) {
      case 'public':
        return true;
      case 'followers':
        return connected || follows;
      case 'connections':
        return connected;
      case 'selected':
        return p.userIds.includes(v.userId);
      case 'only_me':
        return false;
    }
  }

  private allowed(who: EngageWho, userIds: string[], p: PostDoc, v: Viewer): boolean {
    switch (who) {
      case 'everyone':
        return true;
      case 'followers':
        return v.connected.has(p.authorId) || v.following.has(p.authorId);
      case 'connections':
        return v.connected.has(p.authorId);
      case 'selected':
        return userIds.includes(v.userId);
      case 'off':
        return false;
    }
  }

  /** What this viewer may do with a post they can see (the post's controls, enforced here). */
  abilities(p: PostDoc, v: Viewer): PostAbilities {
    const mine = p.authorId === v.userId;
    const live = p.status === 'published' && !p.archivedAt;
    const c = p.controls;
    return {
      comment: live && (mine || this.allowed(c.comments, c.commentUserIds, p, v)),
      react: live && (mine ? c.reactions !== 'off' : this.allowed(c.reactions, [], p, v)),
      repost: live && c.reposts && p.audience !== 'only_me' && p.audience !== 'selected',
      share: live && (mine || c.sharing),
      download: mine || c.downloads,
      embed: live && c.embedding && p.audience === 'public',
    };
  }

  private async profiles(ids: string[]): Promise<Map<string, NetworkProfileDoc>> {
    if (!ids.length) return new Map();
    const net = await this.network.net();
    const rows = await net.network_profiles.find({ userId: { $in: [...new Set(ids)] } }).toArray();
    return new Map(rows.map((p) => [p.userId, p]));
  }

  private async loadVisible(me: Me, postId: string): Promise<{ post: PostDoc; v: Viewer }> {
    const post = await me.net.posts.findOne({ _id: postId });
    const v = await this.viewer(me.userId);
    if (!post) throw notFound('Post');
    const author = (await this.profiles([post.authorId])).get(post.authorId);
    if (!this.canView(post, v, author)) throw notFound('Post');
    return { post, v };
  }

  /** Everyone whose screens show this post: author, connections, followers or the chosen few. */
  private async audienceOf(p: Audienced): Promise<string[]> {
    const net = await this.network.net();
    if (p.audience === 'only_me' || p.status !== 'published' || p.archivedAt) return [p.authorId];
    if (p.audience === 'selected') return [p.authorId, ...p.userIds];
    const [conns, followers] = await Promise.all([
      net.network_connections
        .find({ userId: p.authorId }, { projection: { otherUserId: 1 } })
        .toArray(),
      p.audience === 'connections'
        ? Promise.resolve([])
        : net.network_follows
            .find({ targetType: 'user', targetId: p.authorId }, { projection: { followerId: 1 } })
            .toArray(),
    ]);
    return [p.authorId, ...conns.map((c) => c.otherUserId), ...followers.map((f) => f.followerId)];
  }

  /** Live refresh for these people on every device, network space and linked work account. */
  private async emit(userIds: string[], postId: string) {
    const ids = [...new Set(userIds)];
    await this.network.changed(ids, { scope: 'posts', id: postId });
    const net = await this.network.net();
    const linked = await net.network_profiles
      .find({ userId: { $in: ids }, homeTenantId: { $ne: null } } as never, {
        projection: { homeTenantId: 1, homeUserId: 1 },
      })
      .toArray();
    for (const p of linked)
      if (p.homeTenantId && p.homeUserId)
        this.realtime.toUser(p.homeTenantId, p.homeUserId, 'network:changed', {
          scope: 'posts',
          id: postId,
        });
  }

  private async emitPost(p: PostDoc, extra: string[] = []) {
    await this.emit([...(await this.audienceOf(p)), ...extra], p._id);
  }

  /**
   * Bell, pop-up and push for one person, in the network space and in the work account
   * linked to it. `targetId` (the reaction, comment or repost) keeps it to one notification.
   */
  private async notify(
    userId: string,
    kind: PostNotificationKind,
    actor: NetworkProfileDoc,
    targetId: string,
    postId: string,
    preview: string,
  ) {
    const own = kind === 'post_published' || kind === 'post_failed';
    if (userId === actor.userId && !own) return;
    const push: Record<PostNotificationKind, string> = {
      post_new: preview ? `New post: ${clip(preview, 80)}` : 'Shared a new post',
      post_reaction: `Reacted ${preview} to your post`,
      post_comment: `Commented: ${clip(preview, 80)}`,
      comment_reply: `Replied to your comment: ${clip(preview, 80)}`,
      comment_reaction: 'Liked your comment',
      post_repost: 'Reposted your post',
      post_quote: preview ? `Quoted your post: ${clip(preview, 80)}` : 'Quoted your post',
      post_mention: `Mentioned you: ${clip(preview, 80)}`,
      post_published: `Your scheduled post is live: ${clip(preview, 80)}`,
      post_failed: `Your scheduled post couldn’t be published: ${clip(preview, 80)}`,
    };
    const target = await this.network.profileOf(userId);
    if (!target || target.suspendedAt) return;
    const actorRef = {
      userId: actor.userId,
      displayName: actor.displayName,
      avatarUrl: actor.avatarUrl ?? null,
    };
    const tasks = [
      this.notifications.notifyNetwork(
        await this.tenant.id(),
        userId,
        kind,
        actorRef,
        targetId,
        preview,
        push[kind],
        { postId, self: own },
      ),
    ];
    if (target.homeTenantId && target.homeUserId)
      tasks.push(
        this.notifications.notifyNetwork(
          target.homeTenantId,
          target.homeUserId,
          kind,
          actorRef,
          targetId,
          preview,
          push[kind],
          { postId, self: own },
        ),
      );
    await Promise.all(tasks).catch((e) => this.log.warn(`notify failed: ${String(e)}`));
  }

  /** Takes back the notifications about something that was undone or deleted. */
  private async unnotify(filter: { messageId?: string | { $regex: string }; postId?: string }) {
    const net = await this.network.net();
    const rows = await net.notifications
      .find(filter as never, { projection: { userId: 1 } })
      .toArray();
    if (!rows.length) return;
    await net.notifications.deleteMany(filter as never);
    const linked = await net.network_profiles
      .find({ userId: { $in: rows.map((r) => r.userId) } }, { projection: { homeTenantId: 1 } })
      .toArray();
    const homes = new Set(linked.flatMap((p) => (p.homeTenantId ? [p.homeTenantId] : [])));
    for (const t of homes) await this.db.for(t).notifications.deleteMany(filter as never);
  }

  // ─── DTOs ─────────────────────────────────────────────────────────────────

  private async toDtos(posts: PostDoc[], me: Me, v: Viewer, depth = 0): Promise<Post[]> {
    if (!posts.length) return [];
    const net = me.net;
    const ids = posts.map((p) => p._id);
    const quoteIds = depth === 0 ? posts.flatMap((p) => (p.quoteOf ? [p.quoteOf] : [])) : [];
    const fileIds = posts.flatMap((p) => [
      ...p.media.map((m) => m.attachmentId),
      ...(p.coverId ? [p.coverId] : []),
    ]);
    const [people, reactions, saves, reposts, votes, atts, quoted] = await Promise.all([
      this.profiles(posts.flatMap((p) => [p.authorId, ...p.mentionIds])),
      net.post_reactions.find({ postId: { $in: ids }, userId: me.userId }).toArray(),
      net.post_saves.find({ postId: { $in: ids }, userId: me.userId }).toArray(),
      net.post_reposts.find({ postId: { $in: ids }, userId: me.userId }).toArray(),
      net.post_poll_votes.find({ postId: { $in: ids }, userId: me.userId }).toArray(),
      fileIds.length ? net.attachments.find({ _id: { $in: fileIds } }).toArray() : [],
      quoteIds.length ? net.posts.find({ _id: { $in: quoteIds } }).toArray() : [],
    ]);
    const quoteAuthors = await this.profiles(quoted.map((q) => q.authorId));
    const visibleQuotes = quoted.filter((q) => this.canView(q, v, quoteAuthors.get(q.authorId)));
    const quoteDtos = new Map(
      (await this.toDtos(visibleQuotes, me, v, depth + 1)).map((d) => [d.postId, d]),
    );
    const myReaction = new Map(reactions.map((r) => [r.postId, r.reaction]));
    const saved = new Set(saves.map((s) => s.postId));
    const reposted = new Set(reposts.map((r) => r.postId));
    const myVotes = new Map(votes.map((x) => [x.postId, x.options]));
    const attById = new Map(atts.map((a) => [a._id, a]));
    // Stable links (5-minute steps, at least 10 minutes): every viewer and every refresh within
    // a step gets the same link, so browsers and phones reuse what they already downloaded
    // (issue #199: a feed left open no longer shows broken photos to other people).
    const urls = await this.attachments.stableSignedUrls(
      me.netCtx.tenantId,
      atts.map((a) => a._id),
    );
    const mediaOf = (m: {
      attachmentId: string;
      alt: string;
      caption: string;
      look?: MediaLook | null;
      trim?: MediaTrim | null;
    }) => {
      const a = attById.get(m.attachmentId);
      const u = urls.get(m.attachmentId);
      if (!a || !u) return null;
      return {
        attachmentId: m.attachmentId,
        mimeType: a.mimeType,
        fileName: a.fileName,
        sizeBytes: a.sizeBytes,
        width: a.width,
        height: a.height,
        durationMs: a.durationMs ?? null,
        alt: m.alt,
        caption: m.caption,
        look: m.look ?? null,
        trim: m.trim ?? null,
        url: u.url,
        expiresAt: u.expiresAt,
      };
    };
    const now = Date.now();
    const out: Post[] = [];
    for (const p of posts) {
      const author = people.get(p.authorId);
      if (!author) continue;
      const mine = p.authorId === me.userId;
      const hide = p.controls.hideCounts && !mine;
      let domain = '';
      if (p.link)
        try {
          domain = new URL(p.link).hostname.replace(/^www\./, '');
        } catch {
          domain = p.link;
        }
      let poll: Post['poll'] = null;
      if (p.poll) {
        const voted = myVotes.get(p._id) ?? [];
        const closed = !!p.poll.closesAt && p.poll.closesAt.getTime() <= now;
        const show = mine || closed || voted.length > 0;
        const closesAt = p.poll.closesAt ?? new Date(now + p.poll.durationHours * 3_600_000);
        poll = {
          options: p.poll.options.map((text, i) => ({
            text,
            votes: show ? (p.poll!.votes[i] ?? 0) : null,
          })),
          multiple: p.poll.multiple,
          closesAt: closesAt.toISOString(),
          closed,
          totalVotes: show ? p.poll.voters : null,
          myVotes: voted,
        };
      }
      out.push({
        postId: p._id,
        clientPostId: p.clientPostId,
        author: seenBy(v, author),
        format: p.format,
        status: p.status,
        title: p.title,
        text: p.text,
        media: p.media.flatMap((m) => mediaOf(m) ?? []),
        cover: p.coverId ? mediaOf({ attachmentId: p.coverId, alt: '', caption: '' }) : null,
        link: p.link ? { url: p.link, domain } : null,
        cta: p.cta,
        location: p.location,
        hashtags: p.hashtags,
        mentions: p.mentionIds.flatMap((id) => {
          const m = people.get(id);
          return m && !v.hidden.has(id) ? [seenBy(v, m)] : [];
        }),
        poll,
        event: p.event
          ? {
              startsAt: p.event.startsAt.toISOString(),
              endsAt: p.event.endsAt?.toISOString() ?? null,
              where: p.event.where,
              url: p.event.url,
            }
          : null,
        celebration: p.celebration,
        audience: p.audience,
        userIds: mine ? p.userIds : [],
        controls: mine ? p.controls : { ...p.controls, commentUserIds: [] },
        can: this.abilities(p, v),
        pinned: !!p.pinnedAt,
        archived: !!p.archivedAt,
        pinnedCommentId: p.pinnedCommentId,
        publishAt: p.publishAt?.toISOString() ?? null,
        publishTimeZone: mine ? p.publishTimeZone : null,
        failure: mine ? p.failure : null,
        createdAt: p.createdAt.toISOString(),
        editedAt: p.editedAt?.toISOString() ?? null,
        counts: {
          reactions: hide ? null : p.counts.reactions,
          byReaction: hide
            ? {}
            : Object.fromEntries(Object.entries(p.reactionCounts ?? {}).filter(([, n]) => n > 0)),
          comments: p.counts.comments,
          reposts: p.counts.reposts,
          quotes: p.counts.quotes,
          saves: mine ? p.counts.saves : null,
        },
        myReaction: myReaction.get(p._id) ?? null,
        savedByMe: saved.has(p._id),
        repostedByMe: reposted.has(p._id),
        quote: p.quoteOf ? (quoteDtos.get(p.quoteOf) ?? null) : null,
        quoteUnavailable: !!p.quoteOf && !quoteDtos.has(p.quoteOf),
        mine,
        story: mine ? !!p.story : false,
        storyStatusId: mine ? (p.storyStatusId ?? null) : null,
      });
    }
    return out;
  }

  private async one(me: Me, p: PostDoc, v?: Viewer): Promise<Post> {
    return (await this.toDtos([p], me, v ?? (await this.viewer(me.userId))))[0]!;
  }

  async get(ctx: TenantContext, postId: string): Promise<Post> {
    const me = await this.me(ctx);
    const { post, v } = await this.loadVisible(me, postId);
    return this.one(me, post, v);
  }

  // ─── admin controls (docs/posts.md → Admin controls) ─────────────────────

  /** GET /v1/network/posts/policy: the rules the studio follows for you. */
  async rules(ctx: TenantContext): Promise<PostingRules> {
    const me = await this.me(ctx);
    const reason = await this.cannotPost(me.profile);
    return { policy: await this.contentPolicy.get(), canPost: !reason, reason };
  }

  /** Why this person may not publish right now (their organization's Network rules). */
  private async cannotPost(profile: NetworkProfileDoc): Promise<string | null> {
    if (!profile.homeTenantId) return null;
    const p = await this.orgPolicy.get(profile.homeTenantId);
    if (!p.enabled) return 'Your organization turned off SampConnect Network';
    if (!p.allowPosts) return 'Your organization turned off posting';
    return null;
  }

  /** Policy checks on a post body; `skip` leaves out checks by field (published edits). */
  private checkPolicy(
    policy: ContentPolicy,
    p: Parameters<typeof checkPostPolicy>[1],
    skip: string[] = [],
  ) {
    const problems: string[] = [];
    checkPostPolicy(policy, p, (path, m) => {
      if (!skip.includes(path)) problems.push(m);
    });
    if (problems.length) throw new AppError('VALIDATION_FAILED', problems[0]!);
  }

  /**
   * Removes drafts left untouched and archived posts past the admin's retention window.
   * Runs hourly with the scheduler; tests call it directly.
   */
  async applyRetention(now = new Date()): Promise<number> {
    const { retention } = await this.contentPolicy.get();
    if (!retention.drafts && !retention.archived) return 0;
    const net = await this.network.net();
    const or: Record<string, unknown>[] = [];
    if (retention.drafts)
      or.push({
        status: { $in: ['draft', 'failed'] },
        updatedAt: { $lt: new Date(now.getTime() - retention.drafts * DAY_MS) },
      });
    if (retention.archived)
      or.push({ archivedAt: { $lt: new Date(now.getTime() - retention.archived * DAY_MS) } });
    let n = 0;
    for (;;) {
      const batch = await net.posts.find({ $or: or } as never, { limit: 100 }).toArray();
      if (!batch.length) break;
      for (const p of batch) {
        await this.erase(p, p.authorId);
        n++;
      }
    }
    if (n) this.log.log(`Retention removed ${n} posts`);
    return n;
  }

  // ─── uploads ──────────────────────────────────────────────────────────────

  async createUpload(ctx: TenantContext, input: unknown): Promise<UploadTicket> {
    const me = await this.me(ctx);
    const req = parse(PostUploadSchema, input);
    const bad = checkPostFile(await this.contentPolicy.get(), req);
    if (bad) throw new AppError('VALIDATION_FAILED', bad);
    const t = await this.attachments.createScopedUpload(me.netCtx, `post:${me.userId}`, req);
    // Through the posts routes, so a work session can upload for its network profile too.
    return { ...t, uploadUrl: `/v1/network/posts/uploads/${t.uploadId}/content` };
  }

  async putUpload(ctx: TenantContext, uploadId: string, body: Readable) {
    const me = await this.me(ctx);
    return this.attachments.putContent(me.netCtx, uploadId, body);
  }

  async completeUpload(ctx: TenantContext, uploadId: string) {
    const me = await this.me(ctx);
    return this.attachments.complete(me.netCtx, uploadId);
  }

  // ─── create, edit, publish ────────────────────────────────────────────────

  private async resolveMentions(me: Me, text: string, v: Viewer): Promise<string[]> {
    const handles = mentionHandlesOf(text);
    if (!handles.length) return [];
    const rows = await me.net.network_profiles
      .find({ handle: { $in: handles } }, { projection: { userId: 1, suspendedAt: 1 } })
      .toArray();
    return rows
      .filter((r) => !r.suspendedAt && !v.hidden.has(r.userId) && r.userId !== me.userId)
      .map((r) => r.userId);
  }

  /** Files: yours, uploaded for posts, finished, and the right kind for the format. */
  private async checkFiles(
    net: ScopedDb,
    userId: string,
    format: PostFormat,
    mediaIn: { attachmentId: string; trim?: MediaTrim | null }[],
    coverId: string | null,
  ) {
    const media = mediaIn.map((m) => m.attachmentId);
    const trims = new Map(mediaIn.map((m) => [m.attachmentId, m.trim ?? null]));
    const ids = [...media, ...(coverId ? [coverId] : [])];
    if (!ids.length) return;
    if (new Set(ids).size !== ids.length)
      throw new AppError('VALIDATION_FAILED', 'The same file is in the post twice');
    const atts = await net.attachments.find({ _id: { $in: ids } }).toArray();
    const allowed = POST_MEDIA_TYPES[format];
    const policy = await this.contentPolicy.get();
    for (const id of ids) {
      const a = atts.find((x) => x._id === id);
      if (
        !a ||
        a.uploaderId !== userId ||
        a.conversationId !== `post:${userId}` ||
        a.status !== 'ready' ||
        a.deletedAt
      )
        throw new AppError('VALIDATION_FAILED', 'Upload the files first');
      const isCover = id === coverId;
      if (isCover ? !/^image\//i.test(a.mimeType) : !allowed?.test(a.mimeType))
        throw new AppError(
          'VALIDATION_FAILED',
          isCover
            ? 'The cover must be a photo'
            : `${a.fileName} can’t go in a ${POST_FORMAT_LABEL[format].one.toLowerCase()} post`,
        );
      const bad = checkPostFile(policy, a);
      if (bad) throw new AppError('VALIDATION_FAILED', bad);
      const trim = isCover ? null : (trims.get(id) ?? null);
      if (trim) {
        if (!/^video\//i.test(a.mimeType))
          throw new AppError('VALIDATION_FAILED', 'Only videos can be trimmed');
        if (a.durationMs && trim.startMs >= a.durationMs)
          throw new AppError('VALIDATION_FAILED', 'The trim starts after the video ends');
      }
      const played = playedMs(a.durationMs ?? null, trim);
      const limit = isCover ? null : maxPlayedMs(policy, format, a.mimeType);
      if (limit && played && played > limit + 1000) {
        const len = durationLabel(limit / 1000);
        throw new AppError(
          'VALIDATION_FAILED',
          format === 'reel'
            ? `Reels are up to ${len}. Trim it to fit.`
            : /^audio\//i.test(a.mimeType)
              ? `Audio is up to ${len} long`
              : `Videos are up to ${len}. Trim it to fit.`,
        );
      }
    }
  }

  private checkSchedule(at: string, policy: ContentPolicy): Date {
    const days = policy.scheduling.maxDaysAhead;
    const d = new Date(at);
    const lead = d.getTime() - Date.now();
    if (lead < 60_000)
      throw new AppError('VALIDATION_FAILED', 'Pick a time at least a minute from now');
    if (lead > days * DAY_MS)
      throw new AppError('VALIDATION_FAILED', `You can schedule up to ${days} days ahead`);
    return d;
  }

  private async checkScheduledCount(me: Me, policy: ContentPolicy) {
    const max = policy.scheduling.maxScheduled;
    const n = await me.net.posts.countDocuments({ authorId: me.userId, status: 'scheduled' });
    if (n >= max)
      throw new AppError('VALIDATION_FAILED', `You can have up to ${max} scheduled posts`);
  }

  /** The stored body from a validated request. */
  private async bodyOf(me: Me, req: ParsedPost, v: Viewer): Promise<Body> {
    const extra = [...new Set(req.hashtags.map(cleanHashtag))].filter((t): t is string => !!t);
    const words = `${req.title}\n${req.text}`;
    return {
      format: req.format,
      title: req.title,
      text: req.text,
      media: req.media.map((m) => ({
        attachmentId: m.attachmentId,
        alt: m.alt,
        caption: m.caption,
        look: m.look && mediaLookMatrix(m.look) ? m.look : null,
        trim: m.trim,
      })),
      coverId: ['video', 'reel', 'audio'].includes(req.format) ? req.coverId : null,
      link: req.link,
      cta: req.cta,
      location: req.location,
      extraHashtags: extra,
      hashtags: [...new Set([...hashtagsOf(words), ...extra])].slice(0, MAX_POST_HASHTAGS),
      mentionIds: await this.resolveMentions(me, words, v),
      poll:
        req.format === 'poll' && req.poll
          ? {
              options: req.poll.options,
              votes: req.poll.options.map(() => 0),
              voters: 0,
              multiple: req.poll.multiple,
              closesAt: null,
              durationHours: req.poll.durationHours,
            }
          : null,
      event:
        req.format === 'event' && req.event
          ? {
              startsAt: new Date(req.event.startsAt),
              endsAt: req.event.endsAt ? new Date(req.event.endsAt) : null,
              where: req.event.where,
              url: req.event.url,
            }
          : null,
      celebration: req.format === 'celebration' ? req.celebration : null,
      audience: req.audience,
      userIds: req.audience === 'selected' ? [...new Set(req.userIds)] : [],
      controls: {
        ...req.controls,
        commentUserIds:
          req.controls.comments === 'selected' ? [...new Set(req.controls.commentUserIds)] : [],
      },
      quoteOf: req.quoteOf,
      story: req.story,
    };
  }

  /** Platform safety (docs/safety.md): every piece of text a post carries, checked on the server. */
  private async safetyCheck(
    ctx: TenantContext,
    req: {
      story?: boolean;
      title?: string;
      text?: string;
      location?: string;
      hashtags?: string[];
      cta?: { label: string; url: string } | null;
      link?: string | null;
      media?: { alt: string }[];
      poll?: { options: string[] } | null;
      event?: { where: string; url: string | null } | null;
    },
    id: string | null = null,
  ) {
    await this.safety.check(ctx, {
      surface: req.story ? 'status' : 'post',
      texts: [
        req.title,
        req.text,
        req.location,
        (req.hashtags ?? []).join(' '),
        req.cta?.label,
        req.cta?.url,
        req.link,
        ...(req.media ?? []).map((m) => m.alt),
        ...(req.poll?.options ?? []),
        req.event?.where,
        req.event?.url,
      ],
      mentions: (req.text ?? '').includes('@'),
      target: id ? { type: 'submission', id } : undefined,
    });
  }

  async create(ctx: TenantContext, input: unknown): Promise<Post> {
    const me = await this.me(ctx);
    const req = parse(CreatePostSchema, input);
    const net = me.net;
    const v = await this.viewer(me.userId);
    const existing = await net.posts.findOne({ clientPostId: req.clientPostId });
    if (existing) {
      if (existing.authorId !== me.userId) throw new AppError('CONFLICT', 'Duplicate post id');
      return this.one(me, existing, v);
    }
    const policy = await this.contentPolicy.get();
    if (req.publish.mode !== 'draft') {
      const no = await this.cannotPost(me.profile);
      if (no) throw forbidden(no);
    }
    this.checkPolicy(policy, req);
    await this.rateLimit.consume('network_post', `post:${me.userId}`);
    await this.safetyCheck(ctx, req);
    await this.checkFiles(net, me.userId, req.format, req.media, req.coverId);
    if (req.quoteOf) {
      const { post: q } = await this.loadVisible(me, req.quoteOf);
      if (!this.abilities(q, v).repost) throw forbidden('This post can’t be quoted');
    }
    const body = await this.bodyOf(me, req, v);
    const now = new Date();
    let publishAt: Date | null = null;
    if (req.publish.mode === 'schedule') {
      publishAt = this.checkSchedule(req.publish.at, policy);
      await this.checkScheduledCount(me, policy);
    }
    let doc: PostDoc;
    try {
      doc = await net.posts.insertOne({
        ...body,
        authorId: me.userId,
        clientPostId: req.clientPostId,
        status: req.publish.mode === 'schedule' ? 'scheduled' : 'draft',
        pinnedAt: null,
        archivedAt: null,
        pinnedCommentId: null,
        publishAt,
        publishTimeZone: req.publish.mode === 'schedule' ? req.publish.timeZone : null,
        failure: null,
        feedKey: null,
        counts: { ...ZERO_COUNTS },
        reactionCounts: {},
        createdAt: now,
        updatedAt: now,
        editedAt: null,
      });
    } catch (e) {
      if (isDup(e)) {
        const raced = await net.posts.findOne({ clientPostId: req.clientPostId });
        if (raced && raced.authorId === me.userId) return this.one(me, raced, v);
      }
      throw e;
    }
    if (req.publish.mode === 'now') doc = await this.goLive(doc, me.profile, false);
    else {
      await this.network.auditBoth(
        me.profile,
        `post.${doc.status}`,
        { type: 'post', id: doc._id },
        { format: doc.format },
      );
      await this.emit([me.userId], doc._id);
    }
    return this.one(me, doc, v);
  }

  /**
   * Publishes a draft or scheduled post: it goes into feeds at this moment, polls start
   * their clock, and mentions, quotes and close connections are told.
   */
  private async goLive(
    p: PostDoc,
    author: NetworkProfileDoc,
    scheduled: boolean,
  ): Promise<PostDoc> {
    const net = await this.network.net();
    const now = new Date();
    const live = (await net.posts.findOneAndUpdate(
      { _id: p._id, status: { $in: ['draft', 'scheduled', 'failed'] } } as never,
      {
        $set: {
          status: 'published',
          publishAt: now,
          publishTimeZone: scheduled ? p.publishTimeZone : null,
          feedKey: newId(),
          failure: null,
          updatedAt: now,
          ...(p.poll
            ? { 'poll.closesAt': new Date(now.getTime() + p.poll.durationHours * 3_600_000) }
            : {}),
        } as never,
      },
      { returnDocument: 'after' },
    )) as PostDoc | null;
    if (!live) return (await net.posts.findOne({ _id: p._id })) ?? p;
    const withStory = await this.shareToStory(live);
    // Creator streak (docs/streaks.md).
    void this.streaks.trackContent(live.tenantId, live.authorId, live._id).catch(() => undefined);

    void this.insights
      .upsertSubject({
        subjectType: 'post',
        subjectId: live._id,
        ownerId: live.authorId,
        format: live.format,
        text: live.title || live.text,
        createdAt: now,
      })
      .catch(() => undefined);
    void this.insights.record({
      kind: 'post.published',
      ownerId: live.authorId,
      actorId: live.authorId,
      subjectType: 'post',
      subjectId: live._id,
      key: `post:${live._id}`,
      meta: { format: live.format },
      at: now,
    });
    await this.network.auditBoth(
      author,
      'post.published',
      { type: 'post', id: live._id },
      { format: live.format, scheduled },
    );

    if (live.quoteOf) {
      const quoted = await net.posts.findOne({ _id: live.quoteOf });
      if (quoted && (await this.canSee(quoted, live.authorId))) {
        await net.posts.updateOne({ _id: quoted._id }, { $inc: { 'counts.quotes': 1 } });
        void this.insights.record({
          kind: 'post.quote',
          ownerId: quoted.authorId,
          actorId: live.authorId,
          subjectType: 'post',
          subjectId: quoted._id,
          key: `quote:${live._id}`,
        });
        await this.notify(quoted.authorId, 'post_quote', author, live._id, quoted._id, live.text);
        await this.emitPost(quoted);
      }
    }

    const audience = await this.audienceOf(live);
    const fresh = await this.viewersAmong(live, audience);
    const words = live.title || live.text;
    for (const id of live.mentionIds)
      if (fresh.has(id) || (await this.canSee(live, id)))
        await this.notify(id, 'post_mention', author, `m:${live._id}:${id}`, live._id, words);
    if (live.audience !== 'only_me') {
      const tell = [...fresh]
        .filter((id) => id !== live.authorId && !live.mentionIds.includes(id))
        .slice(0, NEW_POST_FANOUT);
      void (async () => {
        for (const id of tell)
          await this.notify(id, 'post_new', author, `n:${live._id}`, live._id, words);
      })().catch(() => undefined);
    }
    if (scheduled)
      await this.notify(
        live.authorId,
        'post_published',
        author,
        `pub:${live._id}`,
        live._id,
        words || POST_FORMAT_LABEL[live.format].one,
      );
    await this.emit(audience, live._id);
    return withStory;
  }

  /** "Also share to my story": the first photo or video (or the words) as a 24-hour status. */
  private async shareToStory(p: PostDoc): Promise<PostDoc> {
    if (!p.story || p.storyStatusId || p.audience === 'only_me' || p.quoteOf) return p;
    if (!(await this.contentPolicy.get()).storiesFromPosts) return p;
    const first = p.media[0];
    const net = await this.network.net();
    const att = first ? await net.attachments.findOne({ _id: first.attachmentId }) : null;
    const statusId = await this.statuses.fromPost(p.authorId, {
      text: [p.title, p.text].filter(Boolean).join('\n'),
      attachmentId: first?.attachmentId ?? null,
      durationMs: att ? playedMs(att.durationMs ?? null, first?.trim ?? null) : null,
      audience: p.audience,
      userIds: p.userIds,
    });
    if (!statusId) return p;
    await net.posts.updateOne({ _id: p._id }, { $set: { storyStatusId: statusId } });
    return { ...p, storyStatusId: statusId };
  }

  /** Which of these people can see the post. */
  private async viewersAmong(p: PostDoc, ids: string[]): Promise<Set<string>> {
    const author = (await this.profiles([p.authorId])).get(p.authorId);
    const out = new Set<string>();
    for (const id of new Set(ids)) {
      if (id === p.authorId) continue;
      if (this.canView(p, await this.viewer(id), author)) out.add(id);
    }
    return out;
  }

  private async canSee(p: PostDoc, userId: string): Promise<boolean> {
    const author = (await this.profiles([p.authorId])).get(p.authorId);
    return this.canView(p, await this.viewer(userId), author);
  }

  /** The scheduler: publishes posts whose time has come (every 20 s; tests call it directly). */
  async publishDue(now = new Date()): Promise<number> {
    const net = await this.network.net();
    let done = 0;
    for (;;) {
      // Claim one at a time, so two API instances never publish the same post twice.
      const p = (await net.posts.findOneAndUpdate(
        { status: 'scheduled', publishAt: { $lte: now } } as never,
        { $set: { status: 'draft', updatedAt: new Date() } },
        { sort: { publishAt: 1 }, returnDocument: 'before' },
      )) as PostDoc | null;
      if (!p) break;
      const author = await net.network_profiles.findOne({ userId: p.authorId });
      let failure: string | null = null;
      if (!author || author.suspendedAt) failure = 'Your account is suspended';
      else failure = await this.cannotPost(author);
      if (author && !failure) {
        if (!(await this.contentPolicy.get()).formats.includes(p.format))
          failure = `${POST_FORMAT_LABEL[p.format].many} are turned off by your administrator`;
        else
          try {
            await this.checkFiles(net, p.authorId, p.format, p.media, p.coverId);
          } catch (e) {
            failure = e instanceof AppError ? e.message : 'Its files are no longer available';
          }
      }
      if (failure || !author) {
        await net.posts.updateOne({ _id: p._id }, { $set: { status: 'failed', failure } });
        if (author)
          await this.notify(
            p.authorId,
            'post_failed',
            author,
            `fail:${p._id}:${Date.now()}`,
            p._id,
            failure ?? '',
          );
        await this.emit([p.authorId], p._id);
        continue;
      }
      await this.goLive({ ...p, status: 'draft' }, author, true);
      done++;
    }
    return done;
  }

  async edit(ctx: TenantContext, postId: string, input: unknown): Promise<Post> {
    const me = await this.me(ctx);
    const req = parse(EditPostSchema, input);
    const net = me.net;
    const p = await net.posts.findOne({ _id: postId, authorId: me.userId });
    if (!p) throw notFound('Post');
    await this.safetyCheck(ctx, req, p._id);
    const v = await this.viewer(me.userId);
    const published = p.status === 'published';
    const now = new Date();

    // Only what the request named (the schema fills defaults for the rest).
    const named = new Set(Object.keys((input ?? {}) as object));
    if (published) {
      const fixed = ['format', 'media', 'coverId', 'poll', 'quoteOf', 'publish'].filter((k) =>
        named.has(k),
      );
      if (fixed.length)
        throw new AppError(
          'VALIDATION_FAILED',
          'A published post keeps its type, files and poll. Duplicate it to change those.',
        );
    }

    // Merge into the full shape and validate it like a new post.
    const current = {
      format: p.format,
      title: p.title,
      text: p.text,
      media: p.media,
      coverId: p.coverId,
      link: p.link,
      cta: p.cta,
      location: p.location,
      hashtags: p.extraHashtags,
      poll: p.poll
        ? {
            options: p.poll.options,
            durationHours: p.poll.durationHours,
            multiple: p.poll.multiple,
          }
        : null,
      event: p.event
        ? {
            startsAt: p.event.startsAt.toISOString(),
            endsAt: p.event.endsAt?.toISOString() ?? null,
            where: p.event.where,
            url: p.event.url,
          }
        : null,
      celebration: p.celebration,
      audience: p.audience,
      userIds: p.userIds,
      controls: p.controls,
      quoteOf: p.quoteOf,
      story: !!p.story,
    };
    const { pinned: pinnedIn, publish: publishIn, ...parsed } = req;
    const pinned = named.has('pinned') ? pinnedIn : undefined;
    const publish = named.has('publish') ? publishIn : undefined;
    const rest = Object.fromEntries(
      Object.entries(parsed).filter(([k, x]) => named.has(k) && x !== undefined),
    ) as Partial<typeof parsed>;
    if (named.has('controls'))
      rest.controls = {
        ...p.controls,
        ...((input as { controls?: Record<string, unknown> }).controls ?? {}),
      } as typeof p.controls;
    const strict = published || p.status === 'scheduled' || (publish && publish.mode !== 'draft');
    const merged = parse(CreatePostSchema, {
      ...current,
      ...rest,
      clientPostId: p.clientPostId,
      publish: strict ? { mode: 'now' } : { mode: 'draft' },
    });
    const policy = await this.contentPolicy.get();
    if (publish && publish.mode !== 'draft') {
      const no = await this.cannotPost(me.profile);
      if (no) throw forbidden(no);
    }
    // A published post keeps its format and story, even if those were turned off since.
    this.checkPolicy(
      policy,
      { ...merged, publish: publish ?? undefined },
      published ? ['format', 'story', 'media'] : [],
    );
    if (!published)
      await this.checkFiles(net, me.userId, merged.format, merged.media, merged.coverId);
    const body = await this.bodyOf(me, merged, v);
    const set: Partial<PostDoc> = { ...body, updatedAt: now };
    if (published) {
      delete set.poll; // keeps its votes
      delete set.story; // it already went (or didn't go) to the story
      if (body.text !== p.text || body.title !== p.title) set.editedAt = now;
    }
    if (pinned !== undefined && pinned !== !!p.pinnedAt) {
      if (pinned) {
        if (!published || p.archivedAt)
          throw new AppError('VALIDATION_FAILED', 'Only published posts can be pinned');
        const n = await net.posts.countDocuments({
          authorId: me.userId,
          pinnedAt: { $ne: null },
        } as never);
        if (n >= MAX_PINNED_POSTS)
          throw new AppError(
            'VALIDATION_FAILED',
            `You can pin up to ${MAX_PINNED_POSTS} posts. Unpin one first.`,
          );
      }
      set.pinnedAt = pinned ? now : null;
    }
    // Drafts and scheduled posts: reschedule, unschedule, or publish now.
    let goLive = false;
    if (!published && publish) {
      if (publish.mode === 'schedule') {
        set.publishAt = this.checkSchedule(publish.at, policy);
        set.publishTimeZone = publish.timeZone;
        if (p.status !== 'scheduled') await this.checkScheduledCount(me, policy);
        set.status = 'scheduled';
        set.failure = null;
      } else if (publish.mode === 'draft') {
        set.status = 'draft';
        set.publishAt = null;
        set.publishTimeZone = null;
      } else goLive = true;
    }
    const before = await this.audienceOf(p);
    let updated = (await net.posts.findOneAndUpdate(
      { _id: postId },
      { $set: set },
      { returnDocument: 'after' },
    ))!;
    if (goLive) updated = await this.goLive(updated, me.profile, false);
    else if (published) {
      for (const id of updated.mentionIds.filter((x) => !p.mentionIds.includes(x)))
        if (await this.canSee(updated, id))
          await this.notify(
            id,
            'post_mention',
            me.profile,
            `m:${postId}:${id}`,
            postId,
            updated.text,
          );
      void this.insights
        .upsertSubject({
          subjectType: 'post',
          subjectId: postId,
          ownerId: me.userId,
          format: updated.format,
          text: updated.title || updated.text,
          createdAt: updated.publishAt ?? updated.createdAt,
        })
        .catch(() => undefined);
    }
    await this.emit([...before, ...(await this.audienceOf(updated))], postId);
    return this.one(me, updated, v);
  }

  /** A new draft with the same content and files (Content manager → Duplicate). */
  async duplicate(ctx: TenantContext, postId: string): Promise<Post> {
    const me = await this.me(ctx);
    const p = await me.net.posts.findOne({ _id: postId, authorId: me.userId });
    if (!p) throw notFound('Post');
    const now = new Date();
    const copy = await me.net.posts.insertOne({
      authorId: me.userId,
      clientPostId: uuidv7(),
      format: p.format,
      status: 'draft',
      title: p.title,
      text: p.text,
      media: p.media,
      coverId: p.coverId,
      link: p.link,
      cta: p.cta,
      location: p.location,
      hashtags: p.hashtags,
      extraHashtags: p.extraHashtags,
      mentionIds: p.mentionIds,
      poll: p.poll
        ? { ...p.poll, votes: p.poll.options.map(() => 0), voters: 0, closesAt: null }
        : null,
      event: p.event,
      celebration: p.celebration,
      audience: p.audience,
      userIds: p.userIds,
      controls: p.controls,
      quoteOf: p.quoteOf,
      pinnedAt: null,
      archivedAt: null,
      pinnedCommentId: null,
      publishAt: null,
      publishTimeZone: null,
      failure: null,
      feedKey: null,
      counts: { ...ZERO_COUNTS },
      reactionCounts: {},
      createdAt: now,
      updatedAt: now,
      editedAt: null,
    });
    await this.emit([me.userId], copy._id);
    return this.one(me, copy);
  }

  async remove(ctx: TenantContext, postId: string): Promise<void> {
    const me = await this.me(ctx);
    const p = await me.net.posts.findOne({ _id: postId, authorId: me.userId });
    if (!p) return; // already gone: idempotent
    await this.erase(p, me.userId);
    await this.network.auditBoth(
      me.profile,
      'post.deleted',
      { type: 'post', id: postId },
      { format: p.format },
    );
  }

  async bulk(ctx: TenantContext, input: unknown): Promise<{ done: number }> {
    const me = await this.me(ctx);
    const req = parse(BulkPostsSchema, input);
    const posts = await me.net.posts
      .find({ _id: { $in: req.postIds }, authorId: me.userId })
      .toArray();
    const now = new Date();
    for (const p of posts) {
      if (req.action === 'delete') {
        await this.erase(p, me.userId);
        continue;
      }
      const sets: Record<Exclude<typeof req.action, 'delete'>, Record<string, unknown>> = {
        archive: { archivedAt: p.archivedAt ?? now, pinnedAt: null },
        unarchive: { archivedAt: null },
        comments_off: { 'controls.comments': 'off' },
        comments_on: { 'controls.comments': 'everyone' },
        reactions_off: { 'controls.reactions': 'off' },
        reactions_on: { 'controls.reactions': 'everyone' },
        reposts_off: { 'controls.reposts': false },
        reposts_on: { 'controls.reposts': true },
      };
      const before = await this.audienceOf(p);
      const updated = (await me.net.posts.findOneAndUpdate(
        { _id: p._id },
        { $set: { ...sets[req.action], updatedAt: now } as never },
        { returnDocument: 'after' },
      ))!;
      await this.emit([...before, ...(await this.audienceOf(updated))], p._id);
    }
    if (req.action === 'delete' || req.action === 'archive')
      await this.network.auditBoth(me.profile, `post.bulk_${req.action}`, null, {
        count: posts.length,
      });
    return { done: posts.length };
  }

  /** Moderation: a platform operator removes a reported post. False when it's gone. */
  async removeAsModerator(postId: string, byUserId: string): Promise<boolean> {
    const net = await this.network.net();
    const p = await net.posts.findOne({ _id: postId });
    if (!p) return false;
    await this.erase(p, byUserId);
    return true;
  }

  async removeCommentAsModerator(commentId: string): Promise<boolean> {
    const net = await this.network.net();
    const c = await net.post_comments.findOne({ _id: commentId });
    if (!c) return false;
    await this.eraseComment(c);
    return true;
  }

  /** Whether this person may see the post now (Home's "new posts"). */
  async canSeePost(p: PostDoc, userId: string): Promise<boolean> {
    // Members of MADP's panels have no posts (docs/panel-network.md).
    return !(await this.panel.isMember(userId)) && (await this.canSee(p, userId));
  }

  /** For reports: the post if this person can see it now. */
  async visibleTo(userId: string, postId: string): Promise<PostDoc | null> {
    const net = await this.network.net();
    const p = await net.posts.findOne({ _id: postId });
    return p && (await this.canSee(p, userId)) ? p : null;
  }

  async commentVisibleTo(userId: string, commentId: string): Promise<PostCommentDoc | null> {
    const net = await this.network.net();
    const c = await net.post_comments.findOne({ _id: commentId });
    if (!c || (await this.network.hiddenFor(userId)).has(c.authorId)) return null;
    return (await this.visibleTo(userId, c.postId)) ? c : null;
  }

  private async erase(p: PostDoc, byUserId: string) {
    const net = await this.network.net();
    const audience = await this.audienceOf(p);
    const reposters = await net.post_reposts.find({ postId: p._id }).toArray();
    await net.posts.deleteMany({ _id: p._id });
    await Promise.all([
      net.post_reactions.deleteMany({ postId: p._id }),
      net.post_comments.deleteMany({ postId: p._id }),
      net.post_comment_likes.deleteMany({ postId: p._id }),
      net.post_reposts.deleteMany({ postId: p._id }),
      net.post_saves.deleteMany({ postId: p._id }),
      net.post_poll_votes.deleteMany({ postId: p._id }),
    ]);
    // Files go too, unless a duplicate of this post still uses them.
    const files = [...p.media.map((m) => m.attachmentId), ...(p.coverId ? [p.coverId] : [])];
    if (files.length) {
      const still = await net.posts
        .find(
          { $or: [{ 'media.attachmentId': { $in: files } }, { coverId: { $in: files } }] } as never,
          { projection: { media: 1, coverId: 1 } },
        )
        .toArray();
      const used = new Set(
        still.flatMap((s) => [...s.media.map((m) => m.attachmentId), s.coverId]),
      );
      const gone = files.filter((f) => !used.has(f));
      if (gone.length)
        await net.attachments.updateMany(
          { _id: { $in: gone } },
          { $set: { deletedAt: new Date(), deletedBy: byUserId } },
        );
    }
    if (p.quoteOf && p.status === 'published')
      await net.posts.updateOne({ _id: p.quoteOf, 'counts.quotes': { $gt: 0 } } as never, {
        $inc: { 'counts.quotes': -1 },
      });
    await this.unnotify({ postId: p._id });
    if (p.storyStatusId)
      await this.statuses.removeForPost(p.authorId, p.storyStatusId).catch(() => undefined);
    void this.insights.markSubjectDeleted('post', p._id).catch(() => undefined);
    await this.emit([...audience, ...reposters.map((r) => r.userId)], p._id);
  }

  // ─── feed, hashtags, people, content manager, calendar ────────────────────

  /** Merge posts (by feedKey) and reposts (by id) newest first, skipping what you can't see. */
  private async page(
    me: Me,
    v: Viewer,
    posts: PostDoc[],
    reposts: PostRepostDoc[],
    limit: number,
    take: number,
    /** Keep the given order (trending) instead of newest first. */
    keepOrder = false,
  ): Promise<FeedPage> {
    const net = me.net;
    const repostPosts = reposts.length
      ? await net.posts.find({ _id: { $in: reposts.map((r) => r.postId) } }).toArray()
      : [];
    const byId = new Map([...posts, ...repostPosts].map((p) => [p._id, p]));
    const authors = await this.profiles([...byId.values()].map((p) => p.authorId));
    type Row = { sort: string; post: PostDoc; repost: PostRepostDoc | null };
    const rows: Row[] = [
      ...posts.map((p) => ({ sort: p.feedKey ?? p._id, post: p, repost: null })),
      ...reposts.flatMap((r) => {
        const p = byId.get(r.postId);
        return p ? [{ sort: r._id, post: p, repost: r }] : [];
      }),
    ];
    if (!keepOrder) rows.sort((a, b) => b.sort.localeCompare(a.sort));
    const seen = new Set<string>();
    const picked: Row[] = [];
    let last: string | null = null;
    let more = false;
    for (const r of rows) {
      if (picked.length >= limit) {
        more = true;
        break;
      }
      last = r.sort;
      if (seen.has(r.post._id)) continue;
      if (r.post.status !== 'published' || r.post.archivedAt) continue;
      if (!this.canView(r.post, v, authors.get(r.post.authorId))) continue;
      if (r.repost && v.hidden.has(r.repost.userId)) continue;
      seen.add(r.post._id);
      picked.push(r);
    }
    const dtos = new Map(
      (
        await this.toDtos(
          picked.map((r) => r.post),
          me,
          v,
        )
      ).map((d) => [d.postId, d]),
    );
    const reposters = await this.profiles(
      picked.flatMap((r) => (r.repost ? [r.repost.userId] : [])),
    );
    const items: FeedItem[] = picked.flatMap((r) => {
      const post = dtos.get(r.post._id);
      if (!post) return [];
      const by = r.repost ? reposters.get(r.repost.userId) : undefined;
      return [
        {
          key: r.repost ? `r:${r.repost._id}` : post.postId,
          post,
          repostedBy: by ? seenBy(v, by) : null,
          repostedAt: r.repost?.createdAt.toISOString() ?? null,
        },
      ];
    });
    const exhausted = posts.length < take && reposts.length < take;
    return { items, nextBefore: more || !exhausted ? last : null };
  }

  async feed(ctx: TenantContext, input: unknown, scope: 'following' | 'discover' = 'following') {
    const me = await this.me(ctx);
    const q = parse(FeedQuerySchema, input);
    const v = await this.viewer(me.userId);
    const live = { status: 'published', archivedAt: null };
    const fk = q.before ? { feedKey: { $lt: q.before } } : {};
    const group = q.format
      ? [q.format]
      : (tabFormats(q.tab) ?? (q.mix === 'discussions' ? DISCUSSION_FORMATS : null));
    const fmt = group ? { format: { $in: [...group] } } : {};
    const take = q.limit * 3;
    if (scope === 'discover' && q.sort === 'trending') {
      // Most engaged public posts of the last week, one page (MySpace → Trending).
      const since = new Date(Date.now() - 7 * 86_400_000);
      const posts = await me.net.posts
        .find(
          {
            ...live,
            audience: 'public',
            authorId: { $nin: [...v.hidden] },
            publishAt: { $gte: since },
            ...fmt,
          } as never,
          {
            sort: { 'counts.reactions': -1, 'counts.comments': -1, feedKey: -1 },
            limit: take,
            maxTimeMS: 5_000,
          },
        )
        .toArray();
      const page = await this.page(me, v, posts, [], q.limit, take, true);
      return { ...page, nextBefore: null };
    }
    if (scope === 'discover') {
      const posts = await me.net.posts
        .find(
          {
            ...live,
            audience: 'public',
            authorId: { $nin: [...v.hidden] },
            ...fk,
            ...fmt,
          } as never,
          { sort: { feedKey: -1 }, limit: take },
        )
        .toArray();
      return this.page(me, v, posts, [], q.limit, take);
    }
    const people =
      q.who === 'friends'
        ? [...v.connected]
        : q.who === 'following'
          ? [...v.following]
          : [...v.connected, ...v.following];
    const authors = [
      ...(q.who && q.who !== 'all' ? [] : [me.userId]),
      ...people.filter((id) => !v.hidden.has(id)),
    ];
    const [posts, reposts] = await Promise.all([
      me.net.posts
        .find({ ...live, authorId: { $in: authors }, ...fk, ...fmt } as never, {
          sort: { feedKey: -1 },
          limit: take,
        })
        .toArray(),
      group
        ? Promise.resolve([])
        : me.net.post_reposts
            .find(
              {
                userId: { $in: authors },
                ...(q.before ? { _id: { $lt: q.before } } : {}),
              } as never,
              { sort: { _id: -1 }, limit: take },
            )
            .toArray(),
    ]);
    return this.page(me, v, posts, reposts, q.limit, take);
  }

  async tag(ctx: TenantContext, tag: string, input: unknown): Promise<FeedPage> {
    const me = await this.me(ctx);
    const q = parse(FeedQuerySchema, input);
    const v = await this.viewer(me.userId);
    const t = cleanHashtag(tag) ?? '';
    const take = q.limit * 3;
    const posts = await me.net.posts
      .find(
        {
          status: 'published',
          archivedAt: null,
          hashtags: t,
          ...(q.before ? { feedKey: { $lt: q.before } } : {}),
        } as never,
        { sort: { feedKey: -1 }, limit: take },
      )
      .toArray();
    return this.page(me, v, posts, [], q.limit, take);
  }

  async byPerson(ctx: TenantContext, userId: string, input: unknown): Promise<ProfilePostsPage> {
    const me = await this.me(ctx);
    const q = parse(FeedQuerySchema, input);
    const v = await this.viewer(me.userId);
    const person = await me.net.network_profiles.findOne({ userId });
    if (!person || (userId !== me.userId && (v.hidden.has(userId) || person.suspendedAt)))
      throw notFound('Person');
    const all = (await me.net.posts
      .find({ authorId: userId, status: 'published', archivedAt: null } as never, {
        sort: { feedKey: -1 },
        limit: 5000,
        projection: {
          format: 1,
          audience: 1,
          userIds: 1,
          authorId: 1,
          pinnedAt: 1,
          feedKey: 1,
          status: 1,
          archivedAt: 1,
        },
      })
      .toArray()) as PostDoc[];
    const visible = all.filter((p) => this.canView(p, v, person));
    const counts: ProfilePostsPage['counts'] = { all: visible.length };
    for (const p of visible) counts[p.format] = (counts[p.format] ?? 0) + 1;
    const group = q.format ? [q.format] : tabFormats(q.tab);
    let ids = visible.filter((p) => !group || group.includes(p.format));
    if (!q.before)
      ids = [
        ...ids.filter((p) => p.pinnedAt).sort((a, b) => +b.pinnedAt! - +a.pinnedAt!),
        ...ids.filter((p) => !p.pinnedAt),
      ];
    else ids = ids.filter((p) => !p.pinnedAt && (p.feedKey ?? '') < q.before!);
    const slice = ids.slice(0, q.limit);
    const docs = await me.net.posts.find({ _id: { $in: slice.map((p) => p._id) } }).toArray();
    const order = new Map(slice.map((p, i) => [p._id, i]));
    docs.sort((a, b) => order.get(a._id)! - order.get(b._id)!);
    const last = slice.filter((p) => !p.pinnedAt).at(-1);
    return {
      person: toPerson(person),
      counts,
      items: await this.toDtos(docs, me, v),
      nextBefore: ids.length > q.limit && last ? last.feedKey : null,
      canSee:
        userId === me.userId ||
        !isPrivate(person) ||
        v.connected.has(userId) ||
        v.following.has(userId),
    };
  }

  /** Your Content manager: everything you made, by status and type, with counts and totals. */
  async content(ctx: TenantContext, input: unknown): Promise<ContentPage> {
    const me = await this.me(ctx);
    const q = parse(ContentQuerySchema, input);
    const v = await this.viewer(me.userId);
    const net = me.net;
    const mine = await net.posts
      .find(
        { authorId: me.userId },
        {
          projection: { format: 1, audience: 1, counts: 1, status: 1, archivedAt: 1 },
          limit: 20_000,
        },
      )
      .toArray();
    const counts = Object.fromEntries(POST_CONTENT_TABS.map((t) => [t, 0])) as Record<
      PostContentTab,
      number
    >;
    const totals = { reactions: 0, comments: 0, reposts: 0, saves: 0 };
    for (const p of mine) {
      totals.reactions += p.counts?.reactions ?? 0;
      totals.comments += p.counts?.comments ?? 0;
      totals.reposts += (p.counts?.reposts ?? 0) + (p.counts?.quotes ?? 0);
      totals.saves += p.counts?.saves ?? 0;
      if (p.archivedAt) {
        counts.archived++;
        continue;
      }
      counts.all++;
      counts[p.format]++;
      if (p.status === 'published') counts.published++;
      if (p.status === 'scheduled' || p.status === 'failed') counts.scheduled++;
      if (p.status === 'draft') counts.drafts++;
      if (p.audience === 'only_me') counts.private++;
    }
    const [reposts, saves, mentions] = await Promise.all([
      net.post_reposts.countDocuments({ userId: me.userId }),
      net.post_saves.countDocuments({ userId: me.userId }),
      net.posts.countDocuments({ mentionIds: me.userId, status: 'published' }),
    ]);
    counts.reposts = reposts;
    counts.saved = saves;
    counts.mentions = mentions;

    const before = q.before && q.sort !== 'top' ? q.before : undefined;
    const cursor = before ? { _id: { [q.sort === 'oldest' ? '$gt' : '$lt']: before } } : {};
    const dir = q.sort === 'oldest' ? 1 : -1;
    const search = q.q
      ? {
          $or: [
            { text: { $regex: escapeRe(q.q), $options: 'i' } },
            { title: { $regex: escapeRe(q.q), $options: 'i' } },
            { hashtags: q.q.replace(/^#/, '').toLowerCase() },
          ],
        }
      : {};
    let page: FeedPage;
    if (q.tab === 'reposts' || q.tab === 'saved') {
      const col = q.tab === 'reposts' ? net.post_reposts : net.post_saves;
      const rows = await col
        .find({ userId: me.userId, ...cursor } as never, {
          sort: { _id: dir },
          limit: q.limit + 1,
        })
        .toArray();
      const posts = await net.posts
        .find({ _id: { $in: rows.map((r) => r.postId) }, ...search } as never)
        .toArray();
      const authors = await this.profiles(posts.map((p) => p.authorId));
      const byId = new Map(posts.map((p) => [p._id, p]));
      const visible = rows.slice(0, q.limit).flatMap((r) => {
        const p = byId.get(r.postId);
        return p && this.canView(p, v, authors.get(p.authorId)) ? [{ r, p }] : [];
      });
      const dtos = new Map(
        (
          await this.toDtos(
            visible.map((x) => x.p),
            me,
            v,
          )
        ).map((d) => [d.postId, d]),
      );
      page = {
        items: visible.flatMap(({ r, p }) => {
          const post = dtos.get(p._id);
          return post
            ? [
                {
                  key: `${q.tab === 'reposts' ? 'r' : 's'}:${r._id}`,
                  post,
                  repostedBy: q.tab === 'reposts' ? toPerson(me.profile) : null,
                  repostedAt: q.tab === 'reposts' ? r.createdAt.toISOString() : null,
                },
              ]
            : [];
        }),
        nextBefore: rows.length > q.limit ? rows[q.limit - 1]!._id : null,
      };
    } else {
      const own = { authorId: me.userId, archivedAt: null };
      const byTab: Record<string, Record<string, unknown>> = {
        mentions: { mentionIds: me.userId, status: 'published', archivedAt: null },
        archived: { authorId: me.userId, archivedAt: { $ne: null } },
        published: { ...own, status: 'published' },
        scheduled: { ...own, status: { $in: ['scheduled', 'failed'] } },
        drafts: { ...own, status: 'draft' },
        private: { ...own, audience: 'only_me' },
        all: own,
      };
      const filter =
        byTab[q.tab] ??
        ((POST_FORMATS as readonly string[]).includes(q.tab) ? { ...own, format: q.tab } : own);
      const scheduledTab = q.tab === 'scheduled';
      const sort =
        q.sort === 'top'
          ? { 'counts.reactions': -1, 'counts.comments': -1, _id: -1 }
          : scheduledTab
            ? { publishAt: 1, _id: 1 }
            : { _id: dir };
      const rows = await net.posts
        .find({ ...filter, ...search, ...(scheduledTab ? {} : cursor) } as never, {
          sort: sort as never,
          limit: scheduledTab ? 500 : q.limit + 1,
        })
        .toArray();
      const authors = await this.profiles(rows.map((p) => p.authorId));
      const visible = rows
        .slice(0, scheduledTab ? 500 : q.limit)
        .filter((p) => this.canView(p, v, authors.get(p.authorId)));
      page = {
        items: (await this.toDtos(visible, me, v)).map((post) => ({
          key: post.postId,
          post,
          repostedBy: null,
          repostedAt: null,
        })),
        nextBefore:
          q.sort !== 'top' && !scheduledTab && rows.length > q.limit
            ? rows[q.limit - 1]!._id
            : null,
      };
    }
    return { counts, totals, ...page };
  }

  /** The publishing calendar: what you scheduled, published, drafted or failed in a range. */
  async calendar(ctx: TenantContext, input: unknown): Promise<CalendarEntry[]> {
    const me = await this.me(ctx);
    const q = parse(CalendarQuerySchema, input);
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (to.getTime() - from.getTime() > 62 * 86_400_000)
      throw new AppError('VALIDATION_FAILED', 'Ask for up to two months at a time');
    const rows = await me.net.posts
      .find(
        {
          authorId: me.userId,
          $or: [
            { publishAt: { $gte: from, $lt: to } },
            { status: 'draft', updatedAt: { $gte: from, $lt: to } },
          ],
        } as never,
        { sort: { publishAt: 1 }, limit: 1000 },
      )
      .toArray();
    const thumbs = rows.flatMap((p) => {
      const id = p.coverId ?? (VISUAL.includes(p.format) ? p.media[0]?.attachmentId : undefined);
      return id ? [[p._id, id] as const] : [];
    });
    const atts = thumbs.length
      ? await me.net.attachments
          .find({ _id: { $in: thumbs.map((t) => t[1]) } }, { projection: { mimeType: 1 } })
          .toArray()
      : [];
    const images = new Set(atts.filter((a) => a.mimeType.startsWith('image/')).map((a) => a._id));
    const tenantId = await this.tenant.id();
    const urls = new Map(
      await Promise.all(
        thumbs
          .filter((t) => images.has(t[1]))
          .map(
            async ([pid, aid]) =>
              [
                pid,
                (await this.attachments.signedUrlUnchecked(tenantId, aid))?.url ?? null,
              ] as const,
          ),
      ),
    );
    return rows.map((p) => ({
      postId: p._id,
      format: p.format,
      status: p.status,
      title: p.title,
      text: clip(p.text, 140),
      at: (p.publishAt ?? p.updatedAt).toISOString(),
      thumbUrl: urls.get(p._id) ?? null,
    }));
  }

  // ─── reactions, polls, reposts, saves, shares ─────────────────────────────

  async react(ctx: TenantContext, postId: string, input: unknown): Promise<Post> {
    const me = await this.me(ctx);
    const { reaction } = parse(ReactPostSchema, input);
    const { post, v } = await this.loadVisible(me, postId);
    if (!this.abilities(post, v).react) throw forbidden('Reactions are turned off for this post');
    await this.rateLimit.consume('post_engage', me.userId);
    const net = me.net;
    const prior = await net.post_reactions.findOne({ postId, userId: me.userId });
    if (prior?.reaction === reaction) return this.one(me, post, v);
    if (prior) {
      await net.post_reactions.updateOne({ _id: prior._id }, { $set: { reaction } });
      await net.posts.updateOne(
        { _id: postId },
        { $inc: { [`reactionCounts.${prior.reaction}`]: -1, [`reactionCounts.${reaction}`]: 1 } },
      );
    } else {
      const now = new Date();
      let id: string;
      try {
        id = (
          await net.post_reactions.insertOne({
            postId,
            userId: me.userId,
            authorId: post.authorId,
            reaction,
            createdAt: now,
          })
        )._id;
      } catch (e) {
        if (isDup(e)) return this.react(ctx, postId, input);
        throw e;
      }
      await net.posts.updateOne(
        { _id: postId },
        { $inc: { 'counts.reactions': 1, [`reactionCounts.${reaction}`]: 1 } },
      );
      void this.insights.record({
        kind: 'post.reaction',
        ownerId: post.authorId,
        actorId: me.userId,
        subjectType: 'post',
        subjectId: postId,
        key: `react:${id}`,
        meta: { reaction },
        at: now,
      });
      await this.notify(
        post.authorId,
        'post_reaction',
        me.profile,
        id,
        postId,
        POST_REACTION_META[reaction].emoji,
      );
    }
    await this.emitPost(post);
    return this.one(me, (await net.posts.findOne({ _id: postId }))!, v);
  }

  async unreact(ctx: TenantContext, postId: string): Promise<void> {
    const me = await this.me(ctx);
    const net = me.net;
    const prior = await net.post_reactions.findOne({ postId, userId: me.userId });
    if (!prior) return;
    const res = await net.post_reactions.deleteMany({ _id: prior._id });
    if (!res.deletedCount) return;
    await net.posts.updateOne(
      { _id: postId },
      { $inc: { 'counts.reactions': -1, [`reactionCounts.${prior.reaction}`]: -1 } },
    );
    void this.insights.record({
      kind: 'post.reaction',
      ownerId: prior.authorId,
      actorId: me.userId,
      subjectType: 'post',
      subjectId: postId,
      key: `unreact:${prior._id}`,
      value: -1,
    });
    await this.unnotify({ messageId: prior._id });
    const post = await net.posts.findOne({ _id: postId });
    if (post) await this.emitPost(post);
  }

  /** Who reacted. Only the author sees the list when counts are hidden. */
  async reactions(ctx: TenantContext, postId: string): Promise<PostReactionEntry[]> {
    const me = await this.me(ctx);
    const { post, v } = await this.loadVisible(me, postId);
    if (post.controls.hideCounts && post.authorId !== me.userId) return [];
    const rows = await me.net.post_reactions
      .find({ postId }, { sort: { createdAt: -1 }, limit: 1000 })
      .toArray();
    const people = await this.profiles(rows.map((r) => r.userId));
    return rows.flatMap((r) => {
      const p = people.get(r.userId);
      return p && !p.suspendedAt && !v.hidden.has(r.userId)
        ? [{ person: toPerson(p), reaction: r.reaction, at: r.createdAt.toISOString() }]
        : [];
    });
  }

  async reposters(ctx: TenantContext, postId: string): Promise<NetworkPerson[]> {
    const me = await this.me(ctx);
    const { v } = await this.loadVisible(me, postId);
    const rows = await me.net.post_reposts
      .find({ postId }, { sort: { _id: -1 }, limit: 1000 })
      .toArray();
    const people = await this.profiles(rows.map((r) => r.userId));
    return rows.flatMap((r) => {
      const p = people.get(r.userId);
      return p && !p.suspendedAt && !v.hidden.has(r.userId) ? [seenBy(v, p)] : [];
    });
  }

  async vote(ctx: TenantContext, postId: string, input: unknown): Promise<Post> {
    const me = await this.me(ctx);
    const { options } = parse(VotePollSchema, input);
    const { post, v } = await this.loadVisible(me, postId);
    const poll = post.poll;
    if (!poll || post.status !== 'published') throw new AppError('VALIDATION_FAILED', 'Not a poll');
    if (poll.closesAt && poll.closesAt.getTime() <= Date.now())
      throw new AppError('VALIDATION_FAILED', 'This poll has closed');
    const picked = [...new Set(options)];
    if (picked.some((i) => i >= poll.options.length))
      throw new AppError('VALIDATION_FAILED', 'Pick one of the choices');
    if (!poll.multiple && picked.length > 1)
      throw new AppError('VALIDATION_FAILED', 'Pick one choice');
    await this.rateLimit.consume('post_engage', me.userId);
    const prior = await me.net.post_poll_votes.findOne({ postId, userId: me.userId });
    const inc: Record<string, number> = {};
    for (const i of prior?.options ?? [])
      inc[`poll.votes.${i}`] = (inc[`poll.votes.${i}`] ?? 0) - 1;
    for (const i of picked) inc[`poll.votes.${i}`] = (inc[`poll.votes.${i}`] ?? 0) + 1;
    if (prior)
      await me.net.post_poll_votes.updateOne({ _id: prior._id }, { $set: { options: picked } });
    else {
      try {
        await me.net.post_poll_votes.insertOne({
          postId,
          userId: me.userId,
          options: picked,
          createdAt: new Date(),
        });
      } catch (e) {
        if (isDup(e)) return this.vote(ctx, postId, input);
        throw e;
      }
      inc['poll.voters'] = 1;
    }
    await me.net.posts.updateOne({ _id: postId }, { $inc: inc });
    await this.emitPost(post);
    return this.one(me, (await me.net.posts.findOne({ _id: postId }))!, v);
  }

  async unvote(ctx: TenantContext, postId: string): Promise<void> {
    const me = await this.me(ctx);
    const { post } = await this.loadVisible(me, postId);
    if (post.poll?.closesAt && post.poll.closesAt.getTime() <= Date.now())
      throw new AppError('VALIDATION_FAILED', 'This poll has closed');
    const prior = await me.net.post_poll_votes.findOne({ postId, userId: me.userId });
    if (!prior) return;
    const res = await me.net.post_poll_votes.deleteMany({ _id: prior._id });
    if (!res.deletedCount) return;
    const inc: Record<string, number> = { 'poll.voters': -1 };
    for (const i of prior.options) inc[`poll.votes.${i}`] = -1;
    await me.net.posts.updateOne({ _id: postId }, { $inc: inc });
    await this.emitPost(post);
  }

  async repost(ctx: TenantContext, postId: string): Promise<Post> {
    const me = await this.me(ctx);
    const { post, v } = await this.loadVisible(me, postId);
    if (!this.abilities(post, v).repost) throw forbidden('Reposting is turned off for this post');
    await this.rateLimit.consume('post_engage', me.userId);
    const net = me.net;
    const now = new Date();
    try {
      const r = await net.post_reposts.insertOne({
        postId,
        postAuthorId: post.authorId,
        userId: me.userId,
        createdAt: now,
      });
      await net.posts.updateOne({ _id: postId }, { $inc: { 'counts.reposts': 1 } });
      void this.insights.record({
        kind: 'post.repost',
        ownerId: post.authorId,
        actorId: me.userId,
        subjectType: 'post',
        subjectId: postId,
        key: `repost:${r._id}`,
        at: now,
      });
      await this.notify(post.authorId, 'post_repost', me.profile, r._id, postId, post.text);
    } catch (e) {
      if (!isDup(e)) throw e;
    }
    // Your followers see your repost in their feed.
    const mine = await this.audienceOf({
      authorId: me.userId,
      audience: 'followers',
      userIds: [],
      status: 'published',
      archivedAt: null,
    });
    await this.emit([...(await this.audienceOf(post)), ...mine], postId);
    return this.one(me, (await net.posts.findOne({ _id: postId }))!, v);
  }

  async unrepost(ctx: TenantContext, postId: string): Promise<void> {
    const me = await this.me(ctx);
    const net = me.net;
    const r = await net.post_reposts.findOne({ postId, userId: me.userId });
    if (!r) return;
    const res = await net.post_reposts.deleteMany({ _id: r._id });
    if (!res.deletedCount) return;
    await net.posts.updateOne({ _id: postId }, { $inc: { 'counts.reposts': -1 } });
    void this.insights.record({
      kind: 'post.repost',
      ownerId: r.postAuthorId,
      actorId: me.userId,
      subjectType: 'post',
      subjectId: postId,
      key: `unrepost:${r._id}`,
      value: -1,
    });
    await this.unnotify({ messageId: r._id });
    const post = await net.posts.findOne({ _id: postId });
    const mine = await this.audienceOf({
      authorId: me.userId,
      audience: 'followers',
      userIds: [],
      status: 'published',
      archivedAt: null,
    });
    await this.emit([...(post ? await this.audienceOf(post) : []), ...mine], postId);
  }

  async save(ctx: TenantContext, postId: string, on: boolean): Promise<void> {
    const me = await this.me(ctx);
    const net = me.net;
    if (on) {
      const { post } = await this.loadVisible(me, postId);
      try {
        const s = await net.post_saves.insertOne({
          postId,
          userId: me.userId,
          createdAt: new Date(),
        });
        await net.posts.updateOne({ _id: postId }, { $inc: { 'counts.saves': 1 } });
        void this.insights.record({
          kind: 'post.save',
          ownerId: post.authorId,
          actorId: me.userId,
          subjectType: 'post',
          subjectId: postId,
          key: `save:${s._id}`,
        });
        await this.emit([me.userId, post.authorId], postId);
      } catch (e) {
        if (!isDup(e)) throw e;
      }
      return;
    }
    const s = await net.post_saves.findOne({ postId, userId: me.userId });
    if (!s) return;
    const res = await net.post_saves.deleteMany({ _id: s._id });
    if (!res.deletedCount) return;
    const post = await net.posts.findOne({ _id: postId });
    if (post) {
      await net.posts.updateOne({ _id: postId }, { $inc: { 'counts.saves': -1 } });
      void this.insights.record({
        kind: 'post.save',
        ownerId: post.authorId,
        actorId: me.userId,
        subjectType: 'post',
        subjectId: postId,
        key: `unsave:${s._id}`,
        value: -1,
      });
    }
    await this.emit([me.userId, ...(post ? [post.authorId] : [])], postId);
  }

  /** A share (to a chat, copy link, share sheet): allowed by the post, recorded for insights. */
  async shared(ctx: TenantContext, postId: string, network: string): Promise<void> {
    const me = await this.me(ctx);
    const { post, v } = await this.loadVisible(me, postId);
    if (!this.abilities(post, v).share) throw forbidden('Sharing is turned off for this post');
    void this.insights.record({
      kind: 'post.share',
      ownerId: post.authorId,
      actorId: me.userId,
      subjectType: 'post',
      subjectId: postId,
      key: `share:${postId}:${me.userId}:${Date.now()}`,
      meta: { network: String(network || 'link').slice(0, 30) },
    });
  }

  /** A download link for one file, only when the post allows downloads. */
  async download(ctx: TenantContext, postId: string, attachmentId: string) {
    const me = await this.me(ctx);
    const { post, v } = await this.loadVisible(me, postId);
    if (!this.abilities(post, v).download)
      throw forbidden('Downloads are turned off for this post');
    if (!post.media.some((m) => m.attachmentId === attachmentId)) throw notFound('File');
    const u = await this.attachments.signedUrlUnchecked(await this.tenant.id(), attachmentId);
    if (!u) throw notFound('File');
    return { url: `${u.url}&download=1`, expiresAt: u.expiresAt };
  }

  // ─── comments ─────────────────────────────────────────────────────────────

  private async commentDtos(
    rows: PostCommentDoc[],
    me: Me,
    post: PostDoc,
    v: Viewer,
  ): Promise<PostComment[]> {
    if (!rows.length) return [];
    const [people, likes] = await Promise.all([
      this.profiles(rows.flatMap((c) => [c.authorId, ...c.mentionIds])),
      me.net.post_comment_likes
        .find({ commentId: { $in: rows.map((c) => c._id) }, userId: me.userId })
        .toArray(),
    ]);
    const liked = new Set(likes.map((l) => l.commentId));
    return rows.flatMap((c) => {
      const a = people.get(c.authorId);
      if (!a || a.suspendedAt || v.hidden.has(c.authorId)) return [];
      return [
        {
          commentId: c._id,
          clientCommentId: c.clientCommentId,
          postId: c.postId,
          parentId: c.parentId,
          author: seenBy(v, a),
          text: c.text,
          avatarSticker: c.avatarSticker ?? null,
          mentions: c.mentionIds.flatMap((id) => {
            const m = people.get(id);
            return m && !v.hidden.has(id) ? [seenBy(v, m)] : [];
          }),
          createdAt: c.createdAt.toISOString(),
          editedAt: c.editedAt?.toISOString() ?? null,
          likeCount: c.likeCount,
          likedByMe: liked.has(c._id),
          replyCount: c.replyCount,
          pinned: post.pinnedCommentId === c._id,
          mine: c.authorId === me.userId,
          canDelete: c.authorId === me.userId || post.authorId === me.userId,
        },
      ];
    });
  }

  /** Top-level comments newest first (the pinned one apart), or replies oldest first. */
  async comments(
    ctx: TenantContext,
    postId: string,
    q: { parentId?: string; before?: string; limit?: string },
  ): Promise<CommentPage> {
    const me = await this.me(ctx);
    const { post, v } = await this.loadVisible(me, postId);
    const limit = Math.min(Math.max(Number(q.limit) || 20, 1), 100);
    const replies = !!q.parentId;
    const pinnedId = replies ? null : post.pinnedCommentId;
    const idFilter: Record<string, string> = {};
    if (pinnedId) idFilter.$ne = pinnedId;
    if (q.before) idFilter[replies ? '$gt' : '$lt'] = q.before;
    const rows = await me.net.post_comments
      .find(
        {
          postId,
          parentId: q.parentId ?? null,
          ...(Object.keys(idFilter).length ? { _id: idFilter } : {}),
        } as never,
        { sort: { _id: replies ? 1 : -1 }, limit: limit + 1 },
      )
      .toArray();
    const page = rows.slice(0, limit);
    const pinnedDoc =
      pinnedId && !q.before ? await me.net.post_comments.findOne({ _id: pinnedId }) : null;
    return {
      items: await this.commentDtos(page, me, post, v),
      pinned: pinnedDoc ? ((await this.commentDtos([pinnedDoc], me, post, v))[0] ?? null) : null,
      nextBefore: rows.length > limit ? page.at(-1)!._id : null,
    };
  }

  async comment(ctx: TenantContext, postId: string, input: unknown): Promise<PostComment> {
    const me = await this.me(ctx);
    const req = parse(CreateCommentSchema, input);
    // A sticker's text is always its caption, so notifications and search read it.
    if (req.avatarSticker) {
      req.text = avatarStickerText(req.avatarSticker.sticker, req.avatarSticker.words);
      await this.entitlements.checkAvatarSticker(ctx, req.avatarSticker.sticker);
    }
    const { post, v } = await this.loadVisible(me, postId);
    const net = me.net;
    const existing = await net.post_comments.findOne({ clientCommentId: req.clientCommentId });
    if (existing) {
      if (existing.authorId !== me.userId) throw new AppError('CONFLICT', 'Duplicate comment id');
      return (await this.commentDtos([existing], me, post, v))[0]!;
    }
    if (!this.abilities(post, v).comment)
      throw forbidden(
        post.controls.comments === 'off'
          ? 'Comments are turned off for this post'
          : 'Only some people can comment on this post',
      );
    await this.rateLimit.consume('post_engage', me.userId);
    let parent: PostCommentDoc | null = null;
    let answered: string | null = null;
    if (req.parentId) {
      parent = await net.post_comments.findOne({ _id: req.parentId, postId });
      answered = parent?.authorId ?? null;
      // One level of replies: a reply to a reply joins the same thread.
      if (parent?.parentId) parent = await net.post_comments.findOne({ _id: parent.parentId });
      if (!parent) throw notFound('Comment');
    }
    await this.safety.check(ctx, {
      surface: 'comment',
      texts: [req.text],
      mentions: req.text.includes('@'),
      to: [answered ?? post.authorId],
    });
    const now = new Date();
    let c: PostCommentDoc;
    try {
      c = await net.post_comments.insertOne({
        postId,
        postAuthorId: post.authorId,
        clientCommentId: req.clientCommentId,
        parentId: parent?._id ?? null,
        authorId: me.userId,
        text: req.text,
        ...(req.avatarSticker ? { avatarSticker: req.avatarSticker } : {}),
        mentionIds: req.avatarSticker ? [] : await this.resolveMentions(me, req.text, v),
        likeCount: 0,
        replyCount: 0,
        createdAt: now,
        editedAt: null,
      });
    } catch (e) {
      if (isDup(e)) return this.comment(ctx, postId, input);
      throw e;
    }
    await net.posts.updateOne({ _id: postId }, { $inc: { 'counts.comments': 1 } });
    if (parent) await net.post_comments.updateOne({ _id: parent._id }, { $inc: { replyCount: 1 } });
    void this.insights.record({
      kind: parent ? 'post.reply' : 'post.comment',
      ownerId: post.authorId,
      actorId: me.userId,
      subjectType: 'post',
      subjectId: postId,
      key: `comment:${c._id}`,
      at: now,
    });
    await this.notify(post.authorId, 'post_comment', me.profile, c._id, postId, c.text);
    if (parent && parent.authorId !== post.authorId)
      await this.notify(parent.authorId, 'comment_reply', me.profile, `${c._id}:r`, postId, c.text);
    for (const id of c.mentionIds)
      if (id !== post.authorId && id !== parent?.authorId && (await this.canSee(post, id)))
        await this.notify(id, 'post_mention', me.profile, `${c._id}:m:${id}`, postId, c.text);
    await this.emitPost(post);
    return (await this.commentDtos([c], me, post, v))[0]!;
  }

  async editComment(ctx: TenantContext, commentId: string, input: unknown): Promise<PostComment> {
    const me = await this.me(ctx);
    const { text } = parse(EditCommentSchema, input);
    const c = await me.net.post_comments.findOne({ _id: commentId, authorId: me.userId });
    if (!c) throw notFound('Comment');
    if (c.avatarSticker) throw new AppError('VALIDATION_FAILED', "Stickers can't be edited");
    if (text !== c.text)
      await this.safety.check(ctx, {
        surface: 'comment',
        texts: [text],
        mentions: text.includes('@'),
        target: { type: 'submission', id: c._id },
      });
    const { post, v } = await this.loadVisible(me, c.postId);
    const updated = (await me.net.post_comments.findOneAndUpdate(
      { _id: commentId },
      {
        $set: {
          text,
          editedAt: new Date(),
          mentionIds: await this.resolveMentions(me, text, v),
        },
      },
      { returnDocument: 'after' },
    ))!;
    await this.emitPost(post);
    return (await this.commentDtos([updated], me, post, v))[0]!;
  }

  async deleteComment(ctx: TenantContext, commentId: string): Promise<void> {
    const me = await this.me(ctx);
    const c = await me.net.post_comments.findOne({ _id: commentId });
    if (!c) return;
    if (c.authorId !== me.userId && c.postAuthorId !== me.userId) throw forbidden();
    await this.eraseComment(c);
  }

  /** The author pins one top-level comment above the others (null unpins). */
  async pinComment(ctx: TenantContext, postId: string, commentId: string | null): Promise<void> {
    const me = await this.me(ctx);
    const p = await me.net.posts.findOne({ _id: postId, authorId: me.userId });
    if (!p) throw notFound('Post');
    if (commentId) {
      const c = await me.net.post_comments.findOne({
        _id: commentId,
        postId,
        parentId: null,
      } as never);
      if (!c) throw notFound('Comment');
    }
    await me.net.posts.updateOne({ _id: postId }, { $set: { pinnedCommentId: commentId } });
    await this.emitPost(p);
  }

  private async eraseComment(c: PostCommentDoc) {
    const net = await this.network.net();
    const replies = c.parentId
      ? []
      : await net.post_comments.find({ parentId: c._id }, { projection: { _id: 1 } }).toArray();
    const ids = [c._id, ...replies.map((r) => r._id)];
    const res = await net.post_comments.deleteMany({ _id: { $in: ids } });
    await net.post_comment_likes.deleteMany({ commentId: { $in: ids } });
    if (res.deletedCount)
      await net.posts.updateOne(
        { _id: c.postId },
        { $inc: { 'counts.comments': -res.deletedCount } },
      );
    if (c.parentId)
      await net.post_comments.updateOne({ _id: c.parentId }, { $inc: { replyCount: -1 } });
    await net.posts.updateOne({ _id: c.postId, pinnedCommentId: c._id } as never, {
      $set: { pinnedCommentId: null },
    });
    for (const id of ids) await this.unnotify({ messageId: { $regex: `^${id}(:|$)` } });
    void this.insights.record(
      ids.map((id) => ({
        kind: id === c._id && !c.parentId ? ('post.comment' as const) : ('post.reply' as const),
        ownerId: c.postAuthorId,
        actorId: c.authorId,
        subjectType: 'post' as const,
        subjectId: c.postId,
        key: `uncomment:${id}`,
        value: -1,
      })),
    );
    const post = await net.posts.findOne({ _id: c.postId });
    if (post) await this.emitPost(post);
  }

  async likeComment(ctx: TenantContext, commentId: string, on: boolean): Promise<void> {
    const me = await this.me(ctx);
    const net = me.net;
    const c = await net.post_comments.findOne({ _id: commentId });
    if (!c) throw notFound('Comment');
    const { post, v } = await this.loadVisible(me, c.postId);
    if (v.hidden.has(c.authorId)) throw notFound('Comment');
    if (on) {
      try {
        await net.post_comment_likes.insertOne({
          commentId,
          postId: c.postId,
          userId: me.userId,
          createdAt: new Date(),
        });
      } catch (e) {
        if (isDup(e)) return;
        throw e;
      }
      await net.post_comments.updateOne({ _id: commentId }, { $inc: { likeCount: 1 } });
      await this.notify(
        c.authorId,
        'comment_reaction',
        me.profile,
        `${commentId}:like:${me.userId}`,
        c.postId,
        c.text,
      );
    } else {
      const res = await net.post_comment_likes.deleteMany({ commentId, userId: me.userId });
      if (!res.deletedCount) return;
      await net.post_comments.updateOne({ _id: commentId }, { $inc: { likeCount: -1 } });
      await this.unnotify({ messageId: `${commentId}:like:${me.userId}` });
    }
    await this.emitPost(post);
  }

  // ─── hashtags ─────────────────────────────────────────────────────────────

  /** Hashtags trending in public posts over two weeks, for the feed sidebar. */
  async trending(ctx: TenantContext): Promise<{ tag: string; posts: number }[]> {
    const me = await this.me(ctx);
    const since = new Date(Date.now() - 14 * 86_400_000);
    const rows = await me.net.posts
      .aggregate<{ _id: string; n: number }>([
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
      ])
      .toArray();
    return rows.map((r) => ({ tag: r._id, posts: r.n }));
  }

  /** Hashtags you used most, for suggestions in the composer. */
  /** Your posting identity (the network profile, also from a work session). */
  async whoami(ctx: TenantContext): Promise<NetworkPerson> {
    return toPerson((await this.me(ctx)).profile);
  }

  /**
   * Fresh links for post files whose link ran out while a feed stayed open (issue #199). Only
   * files of posts you may see; anything else is left out.
   */
  async mediaLinks(
    ctx: TenantContext,
    body: unknown,
  ): Promise<{ links: Record<string, { url: string; expiresAt: string }> }> {
    const raw = (body as { attachmentIds?: unknown } | null)?.attachmentIds;
    const ids = [
      ...new Set(
        (Array.isArray(raw) ? raw : []).filter(
          (x): x is string => typeof x === 'string' && x.length <= 64,
        ),
      ),
    ].slice(0, 100);
    if (!ids.length) return { links: {} };
    const me = await this.me(ctx);
    const [posts, v] = await Promise.all([
      me.net.posts
        .find({
          $or: [{ 'media.attachmentId': { $in: ids } }, { coverId: { $in: ids } }],
        } as never)
        .toArray(),
      this.viewer(me.userId),
    ]);
    const authors = await this.profiles(posts.map((p) => p.authorId));
    const wanted = new Set(ids);
    const allowed = new Set<string>();
    for (const p of posts) {
      if (!this.canView(p, v, authors.get(p.authorId))) continue;
      for (const id of [...p.media.map((m) => m.attachmentId), p.coverId])
        if (id && wanted.has(id)) allowed.add(id);
    }
    const urls = await this.attachments.stableSignedUrls(me.netCtx.tenantId, [...allowed]);
    return {
      links: Object.fromEntries(
        [...urls].map(([id, u]) => [id, { url: u.url, expiresAt: u.expiresAt }]),
      ),
    };
  }

  /**
   * Your followers or the people you follow (Feed side panel, issue #199). Same list and order
   * as your profile's Followers / Following, reached from a work session too.
   */
  async myPeople(ctx: TenantContext, kind: string, q: string): Promise<ProfilePeopleList> {
    if (kind !== 'followers' && kind !== 'following')
      throw new AppError('VALIDATION_FAILED', 'kind must be followers or following');
    const me = await this.me(ctx);
    return this.network.peopleOf(me.netCtx, me.userId, kind, q.slice(0, 80));
  }

  /**
   * People you can pick for "Close connections" audiences, comment lists and mentions:
   * your connections, then the people who follow you (works from a work session too).
   */
  async pickable(ctx: TenantContext): Promise<(NetworkPerson & { connected: boolean })[]> {
    const me = await this.me(ctx);
    const [conns, followers, v] = await Promise.all([
      me.net.network_connections
        .find({ userId: me.userId }, { projection: { otherUserId: 1 }, limit: 2000 })
        .toArray(),
      me.net.network_follows
        .find(
          { targetType: 'user', targetId: me.userId },
          { projection: { followerId: 1 }, limit: 2000 },
        )
        .toArray(),
      this.viewer(me.userId),
    ]);
    const connected = new Set(conns.map((c) => c.otherUserId));
    const ids = [...connected, ...followers.map((f) => f.followerId)].filter(
      (id) => !v.hidden.has(id),
    );
    const people = await this.profiles(ids);
    return [...new Set(ids)]
      .flatMap((id) => {
        const p = people.get(id);
        return p && !p.suspendedAt ? [{ ...seenBy(v, p), connected: connected.has(id) }] : [];
      })
      .sort(
        (a, b) =>
          Number(b.connected) - Number(a.connected) || a.displayName.localeCompare(b.displayName),
      );
  }

  async myTopHashtags(ctx: TenantContext): Promise<string[]> {
    const me = await this.me(ctx);
    const rows = await me.net.posts
      .aggregate<{ _id: string }>([
        { $match: { authorId: me.userId, hashtags: { $ne: [] } } },
        { $sort: { _id: -1 } },
        { $limit: 200 },
        { $unwind: '$hashtags' },
        { $group: { _id: '$hashtags', n: { $sum: 1 } } },
        { $sort: { n: -1, _id: 1 } },
        { $limit: 20 },
      ])
      .toArray();
    return rows.map((r) => r._id);
  }

  async hashtagSets(ctx: TenantContext): Promise<HashtagSet[]> {
    const me = await this.me(ctx);
    const rows = await me.net.post_hashtag_sets
      .find({ userId: me.userId }, { sort: { category: 1, name: 1 }, limit: 200 })
      .toArray();
    return rows.map((r) => ({
      setId: r._id,
      name: r.name,
      category: r.category,
      tags: r.tags,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async saveHashtagSet(
    ctx: TenantContext,
    setId: string | null,
    input: unknown,
  ): Promise<HashtagSet> {
    const me = await this.me(ctx);
    const req = parse(HashtagSetSchema, input);
    const now = new Date();
    let doc;
    try {
      if (setId) {
        doc = await me.net.post_hashtag_sets.findOneAndUpdate(
          { _id: setId, userId: me.userId },
          { $set: { ...req, updatedAt: now } },
          { returnDocument: 'after' },
        );
        if (!doc) throw notFound('Hashtag set');
      } else {
        if ((await me.net.post_hashtag_sets.countDocuments({ userId: me.userId })) >= 200)
          throw new AppError('VALIDATION_FAILED', 'You can keep up to 200 hashtag sets');
        doc = await me.net.post_hashtag_sets.insertOne({
          userId: me.userId,
          ...req,
          updatedAt: now,
        });
      }
    } catch (e) {
      if (isDup(e)) throw new AppError('CONFLICT', 'You already have a set with that name');
      throw e;
    }
    await this.emit([me.userId], 'hashtag-sets');
    return {
      setId: doc._id,
      name: doc.name,
      category: doc.category,
      tags: doc.tags,
      updatedAt: doc.updatedAt.toISOString(),
    };
  }

  async deleteHashtagSet(ctx: TenantContext, setId: string): Promise<void> {
    const me = await this.me(ctx);
    await me.net.post_hashtag_sets.deleteMany({ _id: setId, userId: me.userId });
    await this.emit([me.userId], 'hashtag-sets');
  }
}
