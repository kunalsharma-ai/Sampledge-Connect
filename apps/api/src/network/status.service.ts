import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import type { z } from 'zod';
import { MongoServerError } from 'mongodb';
import {
  CreateStatusCommentSchema,
  CreateStatusListSchema,
  CreateStatusSchema,
  DEFAULT_STATUS_ALERTS,
  DEFAULT_STATUS_HOURS,
  PANEL_STATUS_MAX_BYTES,
  PANEL_STATUS_MAX_MS,
  type SafetyScreen,
  EditStatusSchema,
  STATUS_DISCOVERY_PAGE,
  STATUS_EXPIRING_SOON_MIN_LIFE_MS,
  STATUS_EXPIRING_SOON_MS,
  SetStatusExpirySchema,
  StatusAlertsSchema,
  checkStatusExpiryChange,
  resolveStatusExpiry,
  formatStatusCountdown,
  type StatusAlerts,
  MAX_STATUS_LISTS,
  MAX_STATUS_MEDIA_MS,
  ShareStatusSchema,
  StatusMediaUploadSchema,
  StatusReactionSchema,
  StatusReplySchema,
  UpdateStatusListSchema,
  isPrivateAudience,
  sortStatusPeople,
  statusRingKind,
  studioDesignUses,
  studioPlainText,
  uuidv7,
  type StudioDesign,
  type NetworkStatus,
  type SendMessageAck,
  type ShareStatusResult,
  type StatusComment,
  type StatusDiscovery,
  type StatusFeed,
  type StatusFeedPerson,
  type StatusKind,
  type StatusList,
  type StatusViewerEntry,
  type UploadTicket,
  avatarStickerText,
} from '@sampledge/contracts';
import { PanelAccess } from '../panel-network/panel-access.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import type {
  AttachmentDoc,
  NetworkProfileDoc,
  NetworkStatusCommentDoc,
  NetworkStatusDoc,
  NetworkStatusListDoc,
} from '../database/documents.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { newId } from '../database/tenant-db.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RateLimitService } from '../redis/redis.module.js';
import { InsightsService } from '../insights/insights.service.js';
import { StreaksService } from '../streaks/streaks.service.js';
import * as insight from '../insights/insight-events.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { NetworkPolicyService } from './network-policy.service.js';
import { MediaScreener } from '../safety/media/media-screener.service.js';
import { SafetyService } from '../safety/safety.service.js';
import { NetworkService, toPerson } from './network.service.js';
import { runJob } from '../health/jobs.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { STRANGER, seenBy } from './discovery-index.js';
import { AuditService } from '../audit/audit.service.js';

/** How often the expiry sweep runs (each pass is a couple of index-served queries). */
const EXPIRY_SWEEP_MS = 30_000;
/** Statuses handled per sweep pass (the rest wait for the next pass). */
/** `reporterId` of what the automatic check holds. */
export const AUTO_REPORTER = 'automatic-check';
/** So many people reporting a panel member's status hide it for everybody. */
const REPORTS_TO_HIDE = 2;
const EXPIRY_BATCH = 200;

interface Viewer {
  userId: string | null;
  connected: Set<string>;
  following: Set<string>;
  hidden: Set<string>;
  /** Authors with a private account: their public statuses reach only approved followers and connections. */
  privateAuthors?: Set<string>;
  /** A member of MADP's panels: public statuses, and of the others only those of connections. */
  connectedOnly?: boolean;
}

/** Per-status numbers and the viewer's own like/reaction, loaded in one go for a list. */
interface Extras {
  views: Map<string, number>;
  likes: Map<string, number>;
  reactions: Map<string, { emoji: string; count: number }[]>;
  comments: Map<string, number>;
  mine: Map<string, { liked: boolean; reaction: string | null }>;
  lists: Map<string, string>;
  /** Signed media links, fetched for all statuses in one go (keyed by attachment id). */
  media: Map<string, { url: string; expiresAt: string; mimeType: string }>;
  /** Who is looking, so authors show the photo and name this person may see. */
  viewer?: Viewer;
}

const MIME_FOR: Record<Exclude<StatusKind, 'text'>, RegExp> = {
  image: /^image\//,
  video: /^video\//,
  audio: /^audio\//,
};
const KIND_WORD: Record<StatusKind, string> = {
  text: 'text',
  image: 'photo',
  video: 'video',
  audio: 'voice recording',
};

/** "📷 Photo · caption": what a notification or reply says about a status, never the media. */
export function statusLabel(s: Pick<NetworkStatusDoc, 'kind' | 'text'>): string {
  const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n)}…` : t);
  if (s.kind === 'text') return `“${cut(s.text, 120)}”`;
  const head = s.kind === 'image' ? '📷 Photo' : s.kind === 'video' ? '🎥 Video' : '🎙️ Voice';
  return s.text ? `${head} · ${cut(s.text, 100)}` : head;
}

/**
 * Status updates: text, photo, video or voice; expire after 24 hours by default. Who can see
 * one is checked on every read — the feed, a single status, its media link (only handed out
 * after the check, and refused once the status is gone), engagement and notifications.
 * Likes and emoji reactions live on the viewer's view record; comments are visible to everyone
 * who can see the status; replies go privately to the author's direct messages.
 */
@Injectable()
export class StatusService implements OnModuleInit, OnApplicationShutdown {
  private sweepTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly network: NetworkService,
    private readonly policy: NetworkPolicyService,
    private readonly attachments: AttachmentsService,
    private readonly conversations: ConversationsService,
    private readonly messages: MessagesService,
    private readonly notifications: NotificationsService,
    private readonly rateLimit: RateLimitService,
    private readonly insights: InsightsService,
    private readonly streaks: StreaksService,
    private readonly safety: SafetyService,
    private readonly entitlements: EntitlementsService,
    private readonly audit: AuditService,
    private readonly panel: PanelAccess,
    private readonly screener: MediaScreener,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {
    screener.onScreen((a, state) => this.screened(a, state));
    // Insights can check a status's owner and visibility (for shares reported by clients).
    insights.registerSubject('status', {
      load: async (ids, viewerId) => {
        const net = await this.network.net();
        const rows = await net.network_statuses.find({ _id: { $in: ids } }).toArray();
        const v = await this.viewer(
          viewerId,
          rows.map((r) => r.authorId),
        );
        return new Map(
          rows.map((r) => [
            r._id,
            {
              ownerId: r.authorId,
              visible: r.expiresAt > new Date() && StatusService.canView(r, v),
              format: r.kind,
              text: r.text,
              createdAt: r.createdAt,
              deleted: false,
            },
          ]),
        );
      },
    });
  }

  onModuleInit() {
    if (this.cfg.NODE_ENV === 'test') return; // tests call sweepExpiry() directly
    this.sweepTimer = setInterval(
      () => void runJob('status.expirySweep', () => this.sweepExpiry()),
      EXPIRY_SWEEP_MS,
    );
    this.sweepTimer.unref();
  }
  onApplicationShutdown() {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
  }

  /** The sweep and reminder fields for a status that ends at `expiresAt`. */
  private static expiryFields(createdAt: Date, expiresAt: Date, now = new Date()) {
    const soon = expiresAt.getTime() - STATUS_EXPIRING_SOON_MS;
    const longEnough =
      expiresAt.getTime() - createdAt.getTime() >= STATUS_EXPIRING_SOON_MIN_LIFE_MS;
    return {
      sweepAt: expiresAt,
      soonAt: longEnough && soon > now.getTime() ? new Date(soon) : null,
    };
  }

  /**
   * One pass of the expiry sweep (every 30 s, index-served, at most EXPIRY_BATCH each):
   * 1. statuses that just ended are marked expired (once, even with several API instances),
   *    their "new status" notifications leave everyone's inbox, every device in the audience
   *    drops them live, and the author hears about it if they asked to;
   * 2. statuses ending in 30 minutes remind their author (if they asked to), once.
   * Reads never depend on this: every query already filters on expiresAt.
   */
  async sweepExpiry(now = new Date()): Promise<{ expired: number; reminded: number }> {
    const net = await this.network.net();
    let expired = 0;
    let reminded = 0;
    const due = await net.network_statuses
      .find({ sweepAt: { $type: 'date', $lte: now } } as never, {
        limit: EXPIRY_BATCH,
        sort: { sweepAt: 1 },
      })
      .toArray();
    for (const d of due) {
      // Claim it: only the instance that flips it does the rest.
      const s = await net.network_statuses.findOneAndUpdate(
        { _id: d._id, sweepAt: { $lte: now }, expiresAt: { $lte: now } } as never,
        { $set: { expiredAt: now, sweepAt: null, soonAt: null } },
        { returnDocument: 'after' },
      );
      if (!s) {
        // Moved later after it was read: sweep it again at its new end.
        if (d.expiresAt > now)
          await net.network_statuses.updateOne({ _id: d._id, sweepAt: d.sweepAt } as never, {
            $set: { sweepAt: d.expiresAt },
          });
        continue;
      }
      expired++;
      const audience = await this.audienceOf(s);
      await this.notifications
        .removeStatusNotifications({ statusId: s._id, kind: 'status' })
        .catch(() => undefined);
      await this.network.changed([s.authorId, ...audience], { scope: 'statuses', id: s._id });
      if ((await this.alertsOf(s.authorId)).expired)
        await this.notifyOwner(s, 'status_expired', 'Your status has ended', statusLabel(s));
    }
    const soon = await net.network_statuses
      .find({ soonAt: { $type: 'date', $lte: now } } as never, {
        limit: EXPIRY_BATCH,
        sort: { soonAt: 1 },
      })
      .toArray();
    for (const d of soon) {
      const s = await net.network_statuses.findOneAndUpdate(
        { _id: d._id, soonAt: d.soonAt } as never,
        { $set: { soonAt: null } },
        { returnDocument: 'after' },
      );
      if (!s || s.expiresAt <= now) continue;
      if (!(await this.alertsOf(s.authorId)).expiringSoon) continue;
      reminded++;
      const mins = Math.max(1, Math.round((s.expiresAt.getTime() - now.getTime()) / 60_000));
      await this.notifyOwner(
        s,
        'status_expiring',
        `Your status ends in ${mins} minutes`,
        `${statusLabel(s)} · extend it from My status`,
      );
    }
    return { expired, reminded };
  }

  private async notifyOwner(
    s: NetworkStatusDoc,
    kind: 'status_expiring' | 'status_expired' | 'status_duration' | 'status_removed',
    title: string,
    preview: string,
  ) {
    const me = await this.network.profileOf(s.authorId).catch(() => null);
    if (!me) return;
    await this.notifications
      .notifyStatusOwner(s.authorId, kind, toPerson(me), s._id, title, preview)
      .catch(() => undefined);
  }

  // ─── duration ────────────────────────────────────────────────────────────────

  /** The org maximum for this author (168 hours unless their organization set less). */
  private async maxHoursFor(profile: Pick<NetworkProfileDoc, 'homeTenantId'>): Promise<number> {
    if (!profile.homeTenantId) return 168;
    return (await this.policy.get(profile.homeTenantId)).maxStatusHours ?? 168;
  }

  /** PUT /v1/network/statuses/:id/expiry — the author extends or shortens their status. */
  async setExpiry(ctx: TenantContext, statusId: string, input: unknown): Promise<NetworkStatus> {
    const net = await this.network.assertNetwork(ctx);
    const req = parse(SetStatusExpirySchema, input);
    const s = await net.network_statuses.findOne({ _id: statusId });
    // Someone else's (or gone): the same answer, so ids can't be probed.
    if (!s || s.authorId !== ctx.userId) throw notFound('Status');
    await this.rateLimit.consume('status_expiry', ctx.userId);
    const me = await this.network.requireProfile(ctx.userId);
    const updated = await this.moveExpiry(s, req.expiresAt, ctx.userId, {
      maxHours: await this.maxHoursFor(me),
      reduceOnly: false,
    });
    return this.toDto(updated, me, ctx.userId, true);
  }

  /**
   * A platform moderator (SampConnect Console, moderation permission) shortens someone's status.
   * Never longer; audited; the author is told (if they keep that reminder on).
   */
  async setExpiryAsModerator(
    statusId: string,
    actor: { tenantId: string; userId: string },
    input: unknown,
  ): Promise<{ statusId: string; expiresAt: string }> {
    const req = parse(SetStatusExpirySchema, input);
    const net = await this.network.net();
    const s = await net.network_statuses.findOne({ _id: statusId });
    if (!s) throw notFound('Status');
    const before = s.expiresAt.toISOString();
    const updated = await this.moveExpiry(s, req.expiresAt, actor.userId, {
      maxHours: 168,
      reduceOnly: true,
    });
    await this.audit.record({
      tenantId: actor.tenantId,
      actorId: actor.userId,
      action: 'network.status_expiry_changed',
      target: { type: 'status', id: statusId },
      metadata: { before, after: updated.expiresAt.toISOString(), authorId: s.authorId },
    });
    if ((await this.alertsOf(s.authorId)).durationUpdated)
      await this.notifyOwner(
        updated,
        'status_duration',
        'A moderator shortened your status',
        `${statusLabel(updated)} · now ends in ${formatStatusCountdown(updated.expiresAt.getTime() - Date.now())}`,
      );
    return { statusId, expiresAt: updated.expiresAt.toISOString() };
  }

  private async moveExpiry(
    s: NetworkStatusDoc,
    expiresAt: string,
    byUserId: string,
    rule: { maxHours: number; reduceOnly: boolean },
  ): Promise<NetworkStatusDoc> {
    const net = await this.network.net();
    const now = new Date();
    const target = Date.parse(expiresAt);
    const problem = checkStatusExpiryChange({
      nowMs: now.getTime(),
      createdAtMs: s.createdAt.getTime(),
      currentMs: s.expiresAt.getTime(),
      targetMs: target,
      maxHours: rule.maxHours,
      reduceOnly: rule.reduceOnly,
    });
    if (problem) {
      // Ended (or about to be swept): never bring it back silently.
      if (s.expiresAt <= now) throw new AppError('GONE', problem);
      throw new AppError('VALIDATION_FAILED', problem);
    }
    const next = new Date(target);
    if (next.getTime() === s.expiresAt.getTime()) return s;
    const updated = await net.network_statuses.findOneAndUpdate(
      // Still live at the moment of writing (a sweep in between wins).
      { _id: s._id, expiresAt: { $gt: now } },
      {
        $set: {
          expiresAt: next,
          ...StatusService.expiryFields(s.createdAt, next, now),
          expiryUpdatedAt: now,
          expiryUpdatedBy: byUserId,
        },
      },
      { returnDocument: 'after' },
    );
    if (!updated)
      throw new AppError('GONE', 'This status has already ended. Post it again to share it.');
    // Comments live and go with their status.
    await net.network_status_comments.updateMany(
      { statusId: s._id },
      { $set: { expiresAt: next } },
    );
    await this.network.changed([s.authorId, ...(await this.audienceOf(updated))], {
      scope: 'statuses',
      id: s._id,
    });
    return updated;
  }

  /** GET /v1/network/status-settings */
  async alerts(ctx: TenantContext): Promise<StatusAlerts> {
    await this.network.assertNetwork(ctx);
    return this.alertsOf(ctx.userId);
  }

  /** PUT /v1/network/status-settings — synced to your other devices. */
  async setAlerts(ctx: TenantContext, input: unknown): Promise<StatusAlerts> {
    const net = await this.network.assertNetwork(ctx);
    const next = parse(StatusAlertsSchema, {
      ...(await this.alertsOf(ctx.userId)),
      ...(input as object),
    });
    await net.network_profiles.updateOne({ userId: ctx.userId }, { $set: { statusAlerts: next } });
    await this.network.changed([ctx.userId], { scope: 'statuses', id: 'settings' });
    return next;
  }

  private async alertsOf(userId: string): Promise<StatusAlerts> {
    const net = await this.network.net();
    const p = await net.network_profiles.findOne({ userId }, { projection: { statusAlerts: 1 } });
    return { ...DEFAULT_STATUS_ALERTS, ...(p?.statusAlerts ?? {}) };
  }

  static canView(s: NetworkStatusDoc, v: Viewer): boolean {
    if (s.authorId === v.userId) return true;
    if (v.hidden.has(s.authorId) || s.held) return false;
    if (v.userId && s.hiddenFrom?.includes(v.userId)) return false;
    if (v.connectedOnly && s.audience !== 'public' && !v.connected.has(s.authorId)) return false;
    switch (s.audience) {
      case 'public':
        // A private account's "public" means its approved followers (and connections).
        if (v.privateAuthors?.has(s.authorId))
          return v.connected.has(s.authorId) || v.following.has(s.authorId);
        return true;
      case 'followers':
        return v.connected.has(s.authorId) || v.following.has(s.authorId);
      case 'connections':
        return v.connected.has(s.authorId);
      case 'except':
        return (
          v.connected.has(s.authorId) && !!v.userId && !(s.exceptUserIds ?? []).includes(v.userId)
        );
      case 'selected':
      case 'lists':
        return !!v.userId && s.userIds.includes(v.userId);
      default:
        return false;
    }
  }

  private async viewer(userId: string, authorIds: string[] = []): Promise<Viewer> {
    const net = await this.network.net();
    const [conns, follows, hidden, privateAuthors, connectedOnly] = await Promise.all([
      net.network_connections.find({ userId }, { projection: { otherUserId: 1 } }).toArray(),
      net.network_follows
        .find({ followerId: userId, targetType: 'user' }, { projection: { targetId: 1 } })
        .toArray(),
      this.network.hiddenFor(userId),
      this.privateOf(authorIds),
      this.panel.isMember(userId),
    ]);
    return {
      userId,
      connected: new Set(conns.map((c) => c.otherUserId)),
      following: new Set(follows.map((f) => f.targetId)),
      hidden,
      privateAuthors,
      connectedOnly,
    };
  }

  /** Which of these people have a private account. */
  private async privateOf(ids: string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const net = await this.network.net();
    const rows = await net.network_profiles
      .find({ userId: { $in: [...new Set(ids)] }, 'privacy.privateAccount': true } as never, {
        projection: { userId: 1 },
      })
      .toArray();
    return new Set(rows.map((r) => r.userId));
  }

  private async extras(
    list: NetworkStatusDoc[],
    viewerId: string | null,
    viewer?: Viewer,
  ): Promise<Extras> {
    const net = await this.network.net();
    const ids = list.map((s) => s._id);
    const own = list.filter((s) => s.authorId === viewerId).map((s) => s._id);
    const out: Extras = {
      viewer,
      views: new Map(),
      likes: new Map(),
      reactions: new Map(),
      comments: new Map(),
      mine: new Map(),
      lists: new Map(),
      media: new Map(),
    };
    if (ids.length === 0) return out;
    const byTenant = new Map<string, string[]>();
    for (const s of list)
      if (s.attachmentId)
        byTenant.set(s.tenantId, [...(byTenant.get(s.tenantId) ?? []), s.attachmentId]);
    const media = Promise.all(
      [...byTenant].map(([tenantId, aIds]) => this.attachments.stableSignedUrls(tenantId, aIds)),
    ).then((maps) => {
      for (const m of maps) for (const [k, v] of m) out.media.set(k, v);
    });
    const [stats, reactions, comments, mine, lists] = await Promise.all([
      own.length
        ? net.network_status_views
            .aggregate<{ _id: string; views: number; likes: number }>([
              { $match: { statusId: { $in: own } } },
              {
                $group: {
                  _id: '$statusId',
                  views: { $sum: 1 },
                  likes: { $sum: { $cond: [{ $eq: ['$liked', true] }, 1, 0] } },
                },
              },
            ])
            .toArray()
        : [],
      own.length
        ? net.network_status_views
            .aggregate<{ _id: { s: string; e: string }; n: number }>([
              { $match: { statusId: { $in: own }, reaction: { $type: 'string' } } },
              { $group: { _id: { s: '$statusId', e: '$reaction' }, n: { $sum: 1 } } },
            ])
            .toArray()
        : [],
      net.network_status_comments
        .aggregate<{ _id: string; n: number }>([
          { $match: { statusId: { $in: ids } } },
          { $group: { _id: '$statusId', n: { $sum: 1 } } },
        ])
        .toArray(),
      viewerId
        ? net.network_status_views
            .find(
              { viewerId, statusId: { $in: ids } },
              { projection: { statusId: 1, liked: 1, reaction: 1 } },
            )
            .toArray()
        : [],
      own.length
        ? net.network_status_lists
            .find(
              { _id: { $in: [...new Set(list.flatMap((s) => s.listIds ?? []))] } },
              { projection: { name: 1 } },
            )
            .toArray()
        : [],
    ]);
    for (const r of stats) {
      out.views.set(r._id, r.views);
      out.likes.set(r._id, r.likes);
    }
    for (const r of reactions) {
      const arr = out.reactions.get(r._id.s) ?? [];
      arr.push({ emoji: r._id.e, count: r.n });
      out.reactions.set(r._id.s, arr);
    }
    for (const arr of out.reactions.values()) arr.sort((a, b) => b.count - a.count);
    for (const r of comments) out.comments.set(r._id, r.n);
    for (const v of mine)
      out.mine.set(v.statusId, { liked: !!v.liked, reaction: v.reaction ?? null });
    for (const l of lists) out.lists.set(l._id, l.name);
    await media;
    return out;
  }

  /** Extras for one status, reusing what the caller already loaded. */
  private async extrasFor(
    s: NetworkStatusDoc,
    viewerId: string | null,
    pre?: Extras,
  ): Promise<Extras> {
    if (!pre) return this.extras([s], viewerId);
    if (!s.attachmentId) return pre;
    const m = await this.attachments.stableSignedUrls(s.tenantId, [s.attachmentId]);
    return { ...pre, media: new Map([...pre.media, ...m]) };
  }

  async toDto(
    s: NetworkStatusDoc,
    author: NetworkProfileDoc,
    viewerId: string | null,
    viewed: boolean,
    pre?: Extras,
  ): Promise<NetworkStatus> {
    const x = pre?.media.has(s.attachmentId ?? '') ? pre : await this.extrasFor(s, viewerId, pre);
    let media: NetworkStatus['media'] = null;
    const u = s.attachmentId ? x.media.get(s.attachmentId) : undefined;
    if (s.attachmentId && u)
      media = {
        attachmentId: s.attachmentId,
        mimeType: u.mimeType,
        url: u.url,
        expiresAt: u.expiresAt,
        durationMs: s.durationMs ?? null,
      };
    const own = s.authorId === viewerId;
    const me = x.mine.get(s._id);
    return {
      statusId: s._id,
      clientStatusId: s.clientStatusId,
      author: x.viewer
        ? seenBy(x.viewer, author)
        : toPerson(author, { ...STRANGER, self: own, signedIn: !!viewerId }, viewerId),
      kind: s.kind,
      text: s.text,
      background: s.background as NetworkStatus['background'],
      font: (s.font ?? 'sans') as NetworkStatus['font'],
      design: (s.design as StudioDesign | null | undefined) ?? null,
      held: own ? (s.held ?? null) : null,
      media,
      audience: s.audience,
      private: isPrivateAudience(s.audience),
      audienceDetail: own
        ? {
            listNames: (s.listIds ?? [])
              .map((id) => x.lists.get(id))
              .filter((n) => !!n) as string[],
            userCount: s.audience === 'selected' || s.audience === 'lists' ? s.userIds.length : 0,
            exceptCount: s.audience === 'except' ? (s.exceptUserIds ?? []).length : 0,
          }
        : null,
      // A reply is a message, and members of the panels write only to people they are connected with.
      allowReplies:
        s.allowReplies &&
        (own ||
          !(x.viewer?.connectedOnly || author.panel) ||
          !!x.viewer?.connected.has(s.authorId)),
      // Members of the panels neither comment nor share, whoever posted it.
      allowComments: !x.viewer?.connectedOnly && (s.allowComments ?? true),
      allowSharing: !x.viewer?.connectedOnly && (s.allowSharing ?? true),
      createdAt: s.createdAt.toISOString(),
      editedAt: s.editedAt?.toISOString() ?? null,
      expiresAt: s.expiresAt.toISOString(),
      durationMinutes: Math.round((s.expiresAt.getTime() - s.createdAt.getTime()) / 60_000),
      expiryUpdatedAt: s.expiryUpdatedAt?.toISOString() ?? null,
      // Your own: seen once you've opened it yourself (green until then, issue #141).
      viewedByMe: own ? !!s.authorViewedAt : viewed,
      viewCount: own ? (x.views.get(s._id) ?? 0) : null,
      likeCount: own ? (x.likes.get(s._id) ?? 0) : null,
      reactions: own ? (x.reactions.get(s._id) ?? []) : null,
      commentCount: x.comments.get(s._id) ?? 0,
      likedByMe: me?.liked ?? false,
      myReaction: me?.reaction ?? null,
    };
  }

  async mediaUpload(ctx: TenantContext, input: unknown): Promise<UploadTicket> {
    await this.network.assertNetwork(ctx);
    const req = parse(StatusMediaUploadSchema, input);
    if (await this.panel.isMember(ctx.userId)) {
      if (/^audio/i.test(req.mimeType))
        throw new AppError('VALIDATION_FAILED', 'A status is text, a photo or a video');
      if (req.sizeBytes > PANEL_STATUS_MAX_BYTES)
        throw new AppError(
          'VALIDATION_FAILED',
          `A photo or video can be up to ${PANEL_STATUS_MAX_BYTES / 1024 / 1024} MB`,
        );
    }
    return this.attachments.createStatusUpload(ctx, req);
  }

  async create(ctx: TenantContext, input: unknown): Promise<NetworkStatus> {
    await this.network.assertNetwork(ctx);
    const req = parse(CreateStatusSchema, input);
    if (await this.panel.isMember(ctx.userId)) StatusService.asPanelMember(req);
    if (req.design) await this.checkDesign(ctx, req.design);
    await this.safety.check(ctx, {
      surface: 'status',
      texts: [req.text, req.design ? studioPlainText(req.design) : ''],
    });
    return this.createFor(ctx.userId, req, true);
  }

  /**
   * Members of MADP's panels (docs/panel-network.md → Status): text, a photo or a short video,
   * for 24 hours. Private (the usual choice) is for accepted connections, public for everybody who
   * is signed in to SampConnect. Nobody can comment or pass it on.
   */
  private static asPanelMember(req: z.infer<typeof CreateStatusSchema>) {
    const no = (why: string) => new AppError('VALIDATION_FAILED', why);
    if (req.kind === 'audio' || req.design) throw no('A status is text, a photo or a video');
    if (req.audience !== 'connections' && req.audience !== 'public')
      throw no('A status is private (your connections) or public');
    if (req.expiresInHours !== DEFAULT_STATUS_HOURS || req.expiresAt)
      throw no('A status stays for 24 hours');
    if (req.kind === 'video' && !(req.durationMs && req.durationMs <= PANEL_STATUS_MAX_MS))
      throw no(`A video can be up to ${PANEL_STATUS_MAX_MS / 1000} seconds`);
    req.allowComments = false;
    req.allowSharing = false;
  }

  /**
   * A studio design may only use the studio, fonts and animations the poster's plan (and their
   * workspace's restrictions) allow: console admins narrow these per plan or workspace.
   */
  private async checkDesign(ctx: TenantContext, design: StudioDesign) {
    await this.entitlements.check(ctx, 'creative.studio');
    const uses = studioDesignUses(design);
    for (const font of uses.fonts)
      await this.entitlements.check(ctx, 'creative.fonts', { choice: font });
    for (const id of uses.animations)
      await this.entitlements.check(ctx, 'creative.animations', { choice: id });
  }

  /**
   * "Also share to my story" from the Content Studio: when a post goes live, its first photo or
   * video (or its words) becomes a 24-hour status with the same audience. The file is shared,
   * not copied (a row with copyOf, like a forwarded attachment). Returns the status id, or null
   * when statuses are off for this person or the post has nothing a status can show.
   */
  async fromPost(
    authorId: string,
    post: {
      text: string;
      attachmentId: string | null;
      durationMs: number | null;
      audience: 'public' | 'followers' | 'connections' | 'selected';
      userIds: string[];
    },
  ): Promise<string | null> {
    const net = await this.network.net();
    let attachmentId: string | null = null;
    let kind: 'text' | 'image' | 'video' = 'text';
    if (post.attachmentId) {
      const o = await net.attachments.findOne({ _id: post.attachmentId, deletedAt: null } as never);
      if (!o || o.status !== 'ready') return null;
      kind = /^image\//i.test(o.mimeType)
        ? 'image'
        : /^video\//i.test(o.mimeType)
          ? 'video'
          : 'text';
      if (kind === 'text') return null;
      const { _id, tenantId: _t, ...rest } = o;
      attachmentId = newId();
      await net.attachments.insertOne({
        ...rest,
        _id: attachmentId,
        conversationId: `status:${authorId}`,
        uploaderId: authorId,
        messageId: null,
        createdAt: new Date(),
        copyOf: o.copyOf ?? _id,
        callId: null,
      } as never);
    }
    const text = post.text.trim().slice(0, 700);
    if (kind === 'text' && !text) return null;
    const req = CreateStatusSchema.safeParse({
      clientStatusId: randomUUID(),
      kind,
      text,
      attachmentId,
      durationMs:
        kind === 'video' && post.durationMs ? Math.min(post.durationMs, MAX_STATUS_MEDIA_MS) : null,
      audience: post.audience,
      userIds: post.audience === 'selected' ? post.userIds : [],
    });
    if (!req.success) return null;
    try {
      return (await this.createFor(authorId, req.data, false)).statusId;
    } catch {
      return null;
    }
  }

  /** Removes a story a post made (the post was deleted). */
  async removeForPost(authorId: string, statusId: string): Promise<void> {
    const net = await this.network.net();
    const s = await net.network_statuses.findOne({ _id: statusId, authorId });
    if (s) await this.erase(s, authorId);
  }

  private async createFor(
    userId: string,
    req: z.infer<typeof CreateStatusSchema>,
    limit: boolean,
  ): Promise<NetworkStatus> {
    const net = await this.network.net();
    const me = await this.network.requireProfile(userId);
    const existing = await net.network_statuses.findOne({ clientStatusId: req.clientStatusId });
    if (existing) {
      if (existing.authorId !== userId) throw new AppError('CONFLICT', 'Duplicate status id');
      return this.toDto(existing, me, userId, true);
    }
    const orgPolicy = me.homeTenantId ? await this.policy.get(me.homeTenantId) : null;
    if (orgPolicy && !orgPolicy.allowStatus)
      throw forbidden('Your organization turned off status updates');
    // When it ends: 24 hours unless chosen otherwise, within the organization's maximum.
    const maxHours = orgPolicy?.maxStatusHours ?? 168;
    const now = new Date();
    const ends = resolveStatusExpiry(
      now.getTime(),
      {
        // The 24-hour default never fails: under a shorter organization maximum it is that maximum.
        expiresInHours:
          req.expiresInHours === DEFAULT_STATUS_HOURS
            ? Math.min(DEFAULT_STATUS_HOURS, maxHours)
            : req.expiresInHours,
        expiresAt: req.expiresAt,
      },
      maxHours,
    );
    if (!ends.ok) throw new AppError('VALIDATION_FAILED', ends.error);
    if (limit) await this.rateLimit.consume('network_post', `status:${userId}`);
    // A studio design's words are its text (search, notifications, screen readers).
    if (req.design) req = { ...req, text: req.text.trim() || studioPlainText(req.design) || ' ' };
    let held: NetworkStatusDoc['held'] = null;
    const bgPicture = req.kind === 'text' && !!req.design && !!req.attachmentId;
    if (req.kind !== 'text' || bgPicture) {
      const a = req.attachmentId ? await net.attachments.findOne({ _id: req.attachmentId }) : null;
      if (
        !a ||
        a.uploaderId !== userId ||
        a.conversationId !== `status:${userId}` ||
        a.status !== 'ready'
      )
        throw new AppError('VALIDATION_FAILED', 'Upload the file first');
      const want = bgPicture ? 'image' : (req.kind as Exclude<StatusKind, 'text'>);
      if (!MIME_FOR[want].test(a.mimeType))
        throw new AppError('VALIDATION_FAILED', `That file is not a ${KIND_WORD[want]}`);
      if (a.screen?.status === 'blocked')
        throw new AppError(
          'VALIDATION_FAILED',
          `This ${KIND_WORD[want]} can’t be shared: something in it goes against SampConnect’s rules.`,
          { reason: 'screen' },
        );
      if (a.screen) held = 'check';
    }
    // Custom groups: everyone in them now can see it; later changes to a group don't widen it.
    let userIds: string[] = [];
    if (req.audience === 'selected') userIds = [...new Set(req.userIds)];
    if (req.audience === 'lists') {
      const lists = await net.network_status_lists
        .find({ _id: { $in: req.listIds }, ownerId: userId })
        .toArray();
      if (lists.length !== new Set(req.listIds).size)
        throw new AppError('VALIDATION_FAILED', 'One of those groups no longer exists');
      userIds = [...new Set(lists.flatMap((l) => l.userIds))];
      if (userIds.length === 0)
        throw new AppError('VALIDATION_FAILED', 'Those groups have nobody in them yet');
    }
    let doc: NetworkStatusDoc;
    try {
      doc = await net.network_statuses.insertOne({
        authorId: userId,
        clientStatusId: req.clientStatusId,
        kind: req.kind,
        text: req.text,
        background: req.background,
        font: req.font,
        design: req.design ?? null,
        attachmentId: req.kind === 'text' && !bgPicture ? null : req.attachmentId,
        durationMs: req.kind === 'audio' || req.kind === 'video' ? req.durationMs : null,
        audience: req.audience,
        userIds,
        listIds: req.audience === 'lists' ? [...new Set(req.listIds)] : [],
        exceptUserIds: req.audience === 'except' ? [...new Set(req.exceptUserIds)] : [],
        allowReplies: req.allowReplies,
        allowComments: req.allowComments,
        allowSharing: req.allowSharing,
        createdAt: now,
        expiresAt: new Date(ends.at),
        expiredAt: null,
        held,
        ...StatusService.expiryFields(now, new Date(ends.at), now),
        expiryUpdatedAt: null,
        expiryUpdatedBy: null,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const raced = await net.network_statuses.findOne({ clientStatusId: req.clientStatusId });
        if (raced) return this.toDto(raced, me, userId, true);
      }
      throw e;
    }
    void this.insights
      .upsertSubject({
        subjectType: 'status',
        subjectId: doc._id,
        ownerId: doc.authorId,
        format: doc.kind,
        text: doc.text,
        createdAt: doc.createdAt,
      })
      .then(() => this.insights.record(insight.statusPublished(doc)));
    if (held) {
      // The check may have ended while it was being saved.
      const a = await net.attachments.findOne({ _id: doc.attachmentId! });
      if (a?.screen?.status !== 'checking') await this.screened(a!, a?.screen?.status ?? null);
    }
    // Status streak (docs/streaks.md): counted by the server, never throws.
    void this.streaks.trackStatus(doc.tenantId, userId, doc).catch(() => undefined);
    const audience = await this.audienceOf(doc);
    await this.network.changed([userId, ...audience], { scope: 'statuses', id: doc._id });
    // Only people allowed to see it hear about it, and the notification never carries media.
    if (!held)
      void this.notifications
        .notifyStatus(
          audience,
          'status',
          toPerson(me),
          doc._id,
          doc._id,
          statusLabel(doc),
          `posted a new ${KIND_WORD[doc.kind]} status`,
        )
        .catch(() => undefined);
    return this.toDto(doc, me, userId, true);
  }

  /**
   * Everyone (but the author) allowed to see this status and who has it in their feed:
   * connections, plus followers for public/follower statuses, narrowed to the chosen people
   * for private ones, minus anyone left out or blocked either way.
   */
  private async audienceOf(s: NetworkStatusDoc): Promise<string[]> {
    const net = await this.network.net();
    const [conns, followers, hidden] = await Promise.all([
      net.network_connections
        .find({ userId: s.authorId }, { projection: { otherUserId: 1 } })
        .toArray(),
      net.network_follows
        .find({ targetType: 'user', targetId: s.authorId }, { projection: { followerId: 1 } })
        .toArray(),
      this.network.hiddenFor(s.authorId),
    ]);
    const connected = new Set(conns.map((c) => c.otherUserId));
    const following = new Set(followers.map((f) => f.followerId));
    const people = new Set([...connected, ...following]);
    return [...people].filter(
      (id) =>
        id !== s.authorId &&
        StatusService.canView(
          { ...s, held: null, hiddenFrom: [] },
          {
            userId: id,
            connected: connected.has(id) ? new Set([s.authorId]) : new Set(),
            following: following.has(id) ? new Set([s.authorId]) : new Set(),
            hidden,
          },
        ),
    );
  }

  async feed(ctx: TenantContext): Promise<StatusFeed> {
    await this.network.assertNetwork(ctx);
    return this.feedFor(ctx.userId);
  }

  /** The status feed of a network user (Home uses it for a linked work account too). */
  async feedFor(userId: string): Promise<StatusFeed> {
    const net = await this.network.net();
    const ctx = { userId };
    const v = await this.viewer(ctx.userId);
    const authors = [...new Set([...v.connected, ...v.following])].filter(
      (id) => !v.hidden.has(id),
    );
    const now = new Date();
    const [mine, theirs] = await Promise.all([
      net.network_statuses
        .find({ authorId: ctx.userId, expiresAt: { $gt: now } }, { sort: { createdAt: 1 } })
        .toArray(),
      net.network_statuses
        .find(
          { authorId: { $in: authors }, expiresAt: { $gt: now } },
          { sort: { createdAt: 1 }, limit: 2000 },
        )
        .toArray(),
    ]);
    v.privateAuthors = await this.privateOf(theirs.map((s) => s.authorId));
    const visible = theirs.filter((s) => StatusService.canView(s, v));
    const [x, profiles] = await Promise.all([
      this.extras([...mine, ...visible], ctx.userId, v),
      net.network_profiles
        .find({ userId: { $in: [ctx.userId, ...visible.map((s) => s.authorId)] } })
        .toArray(),
    ]);
    const seen = new Set(x.mine.keys());
    const byId = new Map(profiles.map((p) => [p.userId, p]));
    const me = byId.get(ctx.userId)!;
    const grouped = new Map<string, NetworkStatusDoc[]>();
    for (const s of visible) grouped.set(s.authorId, [...(grouped.get(s.authorId) ?? []), s]);
    const people: StatusFeedPerson[] = await Promise.all(
      [...grouped.entries()]
        .filter(([id]) => byId.has(id))
        .map(async ([id, list]) => {
          const statuses = await Promise.all(
            list.map((s) => this.toDto(s, byId.get(id)!, ctx.userId, seen.has(s._id), x)),
          );
          return {
            person: seenBy(v, byId.get(id)!),
            statuses,
            unseen: statuses.filter((s) => !s.viewedByMe).length,
            latestAt: statuses.at(-1)!.createdAt,
            ring: statusRingKind(statuses)!,
          };
        }),
    );
    return {
      mine: await Promise.all(mine.map((s) => this.toDto(s, me, ctx.userId, true, x))),
      people: sortStatusPeople(people),
      serverTime: new Date().toISOString(),
    };
  }

  /**
   * Public statuses of people you have nothing to do with yet (docs/network.md → Public statuses),
   * newest person first. People you follow or are connected with are in your feed.
   */
  async discover(ctx: TenantContext, before?: string): Promise<StatusDiscovery> {
    const net = await this.network.assertNetwork(ctx);
    const v = await this.viewer(ctx.userId);
    const now = new Date();
    const at = before ? new Date(before) : null;
    if (at && Number.isNaN(at.getTime()))
      throw new AppError('VALIDATION_FAILED', 'before is a time');
    const open = { audience: 'public' as const, held: null, expiresAt: { $gt: now } };
    const known = [ctx.userId, ...v.connected, ...v.following, ...v.hidden];
    const people: StatusFeedPerson[] = [];
    let from = at;
    // People who left, are private or were suspended drop out below, so a page may need a refill.
    for (let round = 0; round < 5 && people.length < STATUS_DISCOVERY_PAGE; round++) {
      const authors = await net.network_statuses
        .aggregate<{ _id: string; at: Date }>([
          { $match: { ...open, authorId: { $nin: known }, hiddenFrom: { $ne: ctx.userId } } },
          { $group: { _id: '$authorId', at: { $max: '$createdAt' } } },
          ...(from ? [{ $match: { at: { $lt: from } } }] : []),
          { $sort: { at: -1, _id: 1 } },
          { $limit: STATUS_DISCOVERY_PAGE },
        ])
        .toArray();
      if (!authors.length) return { people, next: null };
      const last = authors.length === STATUS_DISCOVERY_PAGE ? authors.at(-1)!.at : null;
      const ids = authors.map((a) => a._id);
      const profiles = await net.network_profiles
        .find({
          userId: { $in: ids },
          suspendedAt: null,
          accountOff: { $ne: true },
          colleaguesOnly: { $ne: true },
          'privacy.privateAccount': { $ne: true },
        } as never)
        .toArray();
      const rows = (
        await net.network_statuses
          .find({ ...open, authorId: { $in: profiles.map((p) => p.userId) } } as never, {
            sort: { createdAt: 1 },
            limit: 1000,
          })
          .toArray()
      ).filter((s) => StatusService.canView(s, v));
      const x = await this.extras(rows, ctx.userId, v);
      const byId = new Map(profiles.map((p) => [p.userId, p]));
      for (const id of ids) {
        const p = byId.get(id);
        const list = rows.filter((s) => s.authorId === id);
        if (!p || !list.length) continue;
        const statuses = await Promise.all(
          list.map((s) => this.toDto(s, p, ctx.userId, x.mine.has(s._id), x)),
        );
        people.push({
          person: seenBy(v, p),
          statuses,
          unseen: statuses.filter((s) => !s.viewedByMe).length,
          latestAt: statuses.at(-1)!.createdAt,
          ring: statusRingKind(statuses)!,
        });
      }
      if (!last) return { people, next: null };
      from = last;
    }
    return { people, next: from?.toISOString() ?? null };
  }

  /** Public statuses of a person, for their public page (no account needed). */
  async publicOf(profile: NetworkProfileDoc): Promise<NetworkStatus[]> {
    if (profile.privacy?.privateAccount) return [];
    const net = await this.network.net();
    const rows = await net.network_statuses
      .find(
        {
          authorId: profile.userId,
          audience: 'public',
          held: null,
          expiresAt: { $gt: new Date() },
        },
        { sort: { createdAt: -1 }, limit: 20 },
      )
      .toArray();
    const x = await this.extras(rows, null);
    return Promise.all(rows.map((s) => this.toDto(s, profile, null, false, x)));
  }

  private async loadVisible(ctx: TenantContext, statusId: string) {
    const net = await this.network.assertNetwork(ctx);
    const s = await net.network_statuses.findOne({ _id: statusId, expiresAt: { $gt: new Date() } });
    if (!s || !StatusService.canView(s, await this.viewer(ctx.userId, [s.authorId])))
      throw notFound('Status');
    return s;
  }

  /** GET /v1/network/statuses/:id — one status, if you may see it (for links and notifications). */
  async one(ctx: TenantContext, statusId: string): Promise<NetworkStatus> {
    const s = await this.loadVisible(ctx, statusId);
    const net = await this.network.net();
    const author = await net.network_profiles.findOne({ userId: s.authorId });
    if (!author) throw notFound('Status');
    const x = await this.extras([s], ctx.userId, await this.viewer(ctx.userId));
    return this.toDto(s, author, ctx.userId, x.mine.has(s._id), x);
  }

  async view(ctx: TenantContext, statusId: string): Promise<void> {
    const s = await this.loadVisible(ctx, statusId);
    const net = await this.network.net();
    if (s.authorId === ctx.userId) {
      // Your own status turns from new to seen once you've looked at it, on every device.
      const r = await net.network_statuses.updateOne(
        { _id: statusId, authorViewedAt: null },
        { $set: { authorViewedAt: new Date() } },
      );
      if (r.modifiedCount)
        await this.network.changed([ctx.userId], { scope: 'statuses', id: statusId });
      return;
    }
    const res = await this.markViewed(s, ctx.userId);
    // Every view counts for insights (the same person within 30 minutes counts once).
    void this.insights.record(insight.statusView(s, ctx.userId));
    if (res) {
      // Your other devices mark it seen (it moves behind the new ones); the author's count goes up.
      await this.network.changed([ctx.userId, s.authorId], { scope: 'statuses', id: statusId });
    }
  }

  /** Records a view once. True when this was the first time. */
  private async markViewed(s: NetworkStatusDoc, viewerId: string): Promise<boolean> {
    const net = await this.network.net();
    const res = await net.network_status_views.updateOne(
      { statusId: s._id, viewerId },
      {
        $setOnInsert: {
          statusId: s._id,
          authorId: s.authorId,
          viewerId,
          viewedAt: new Date(),
          liked: false,
          reaction: null,
        } as never,
      },
      { upsert: true },
    );
    return res.upsertedCount > 0;
  }

  /**
   * Who viewed your status, newest first, with each person's like and reaction. People who keep
   * their views to themselves count in the number and are not named, unless they liked it.
   */
  async viewers(ctx: TenantContext, statusId: string): Promise<StatusViewerEntry[]> {
    const net = await this.network.assertNetwork(ctx);
    const s = await net.network_statuses.findOne({ _id: statusId, authorId: ctx.userId });
    if (!s) throw notFound('Status');
    const [views, v] = await Promise.all([
      net.network_status_views
        .find({ statusId }, { sort: { viewedAt: -1 }, limit: 1000 })
        .toArray(),
      this.viewer(ctx.userId),
    ]);
    const ps = await net.network_profiles
      .find({ userId: { $in: views.map((x) => x.viewerId) } })
      .toArray();
    const byId = new Map(ps.map((p) => [p.userId, p]));
    return views
      .filter((x) => {
        const p = byId.get(x.viewerId);
        if (!p || v.hidden.has(x.viewerId)) return false;
        return p.statusAlerts?.showViews !== false || !!x.liked || !!x.reaction;
      })
      .map((x) => ({
        person: seenBy(v, byId.get(x.viewerId)!),
        viewedAt: x.viewedAt.toISOString(),
        liked: !!x.liked,
        reaction: x.reaction ?? null,
      }));
  }

  // ─── likes and reactions ────────────────────────────────────────────────────

  /** Like (true) or unlike (false) someone's status. Liking also counts as viewing it. */
  async like(ctx: TenantContext, statusId: string, liked: boolean): Promise<NetworkStatus> {
    const s = await this.loadVisible(ctx, statusId);
    if (s.authorId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', "You can't like your own status");
    await this.markViewed(s, ctx.userId);
    const net = await this.network.net();
    const before = await net.network_status_views.findOne({ statusId, viewerId: ctx.userId });
    await net.network_status_views.updateOne(
      { statusId, viewerId: ctx.userId },
      { $set: { liked } },
    );
    void this.insights.record(
      insight.statusReactionChange(
        s,
        ctx.userId,
        before?.liked ? 'like' : null,
        liked ? 'like' : null,
      ),
    );
    await this.afterEngagement(ctx, s);
    return this.one(ctx, statusId);
  }

  /** React with one emoji (replacing an earlier one), or take it back with null. */
  async react(ctx: TenantContext, statusId: string, input: unknown | null): Promise<NetworkStatus> {
    const emoji = input === null ? null : parse(StatusReactionSchema, input).emoji;
    const s = await this.loadVisible(ctx, statusId);
    if (s.authorId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', "You can't react to your own status");
    await this.markViewed(s, ctx.userId);
    const net = await this.network.net();
    const before = await net.network_status_views.findOne({ statusId, viewerId: ctx.userId });
    await net.network_status_views.updateOne(
      { statusId, viewerId: ctx.userId },
      { $set: { reaction: emoji, reactedAt: emoji ? new Date() : null } },
    );
    void this.insights.record(
      insight.statusReactionChange(s, ctx.userId, before?.reaction ?? null, emoji),
    );
    await this.afterEngagement(ctx, s);
    return this.one(ctx, statusId);
  }

  /** Tells the author (bell, pop-up, push) and refreshes both people's devices. */
  private async afterEngagement(ctx: TenantContext, s: NetworkStatusDoc) {
    const net = await this.network.net();
    const v = await net.network_status_views.findOne({ statusId: s._id, viewerId: ctx.userId });
    const key = `sl.${s._id}.${ctx.userId}`;
    if (v?.reaction || v?.liked) {
      const me = await this.network.requireProfile(ctx.userId);
      const what = v.reaction ? `reacted ${v.reaction} to your status` : 'liked your status';
      await this.notifications.notifyStatus(
        [s.authorId],
        'status_like',
        toPerson(me),
        s._id,
        key,
        `${v.reaction ? `${v.reaction} ` : '❤️ '}${statusLabel(s)}`,
        what,
      );
    } else {
      await this.notifications.removeStatusNotifications({ messageId: key });
    }
    await this.network.changed([ctx.userId, s.authorId], { scope: 'statuses', id: s._id });
  }

  // ─── comments ────────────────────────────────────────────────────────────────

  private async commentDto(
    c: NetworkStatusCommentDoc,
    byId: Map<string, NetworkProfileDoc>,
    viewerId: string,
  ): Promise<StatusComment | null> {
    const p = byId.get(c.userId);
    if (!p) return null;
    return {
      commentId: c._id,
      clientCommentId: c.clientCommentId,
      statusId: c.statusId,
      author: toPerson(p),
      text: c.text,
      avatarSticker: c.avatarSticker ?? null,
      createdAt: c.createdAt.toISOString(),
      canDelete: c.userId === viewerId || c.authorId === viewerId,
    };
  }

  /** Comments on a status you can see, oldest first; people blocked either way are left out. */
  async comments(ctx: TenantContext, statusId: string): Promise<StatusComment[]> {
    await this.loadVisible(ctx, statusId);
    const net = await this.network.net();
    const [rows, hidden] = await Promise.all([
      net.network_status_comments
        .find({ statusId }, { sort: { createdAt: 1 }, limit: 500 })
        .toArray(),
      this.network.hiddenFor(ctx.userId),
    ]);
    const visible = rows.filter((c) => !hidden.has(c.userId));
    const ps = await net.network_profiles
      .find({ userId: { $in: [...new Set(visible.map((c) => c.userId))] } })
      .toArray();
    const byId = new Map(ps.map((p) => [p.userId, p]));
    const out = await Promise.all(visible.map((c) => this.commentDto(c, byId, ctx.userId)));
    return out.filter((c): c is StatusComment => !!c);
  }

  async comment(ctx: TenantContext, statusId: string, input: unknown): Promise<StatusComment> {
    const req = parse(CreateStatusCommentSchema, input);
    if (req.avatarSticker) {
      req.text = avatarStickerText(req.avatarSticker.sticker, req.avatarSticker.words);
      await this.entitlements.checkAvatarSticker(ctx, req.avatarSticker.sticker);
    }
    const s = await this.loadVisible(ctx, statusId);
    const net = await this.network.net();
    const me = await this.network.requireProfile(ctx.userId);
    const byId = new Map([[me.userId, me]]);
    const prior = await net.network_status_comments.findOne({
      userId: ctx.userId,
      clientCommentId: req.clientCommentId,
    });
    if (prior) return (await this.commentDto(prior, byId, ctx.userId))!;
    if (s.allowComments === false) throw forbidden('Comments are turned off for this status');
    await this.rateLimit.consume('network_post', `status-comment:${ctx.userId}`);
    await this.safety.check(ctx, {
      surface: 'comment',
      texts: [req.text],
      to: [s.authorId],
      mentions: req.text.includes('@'),
    });
    let c: NetworkStatusCommentDoc;
    try {
      c = await net.network_status_comments.insertOne({
        statusId,
        authorId: s.authorId,
        userId: ctx.userId,
        clientCommentId: req.clientCommentId,
        text: req.text,
        ...(req.avatarSticker ? { avatarSticker: req.avatarSticker } : {}),
        createdAt: new Date(),
        expiresAt: s.expiresAt,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const raced = await net.network_status_comments.findOne({
          userId: ctx.userId,
          clientCommentId: req.clientCommentId,
        });
        if (raced) return (await this.commentDto(raced, byId, ctx.userId))!;
      }
      throw e;
    }
    if (s.authorId !== ctx.userId) {
      await this.markViewed(s, ctx.userId);
      void this.insights.record(insight.statusComment(s, ctx.userId, c._id));
    }
    // The author hears about it; so does everyone else who commented, when the author answers.
    const others =
      s.authorId === ctx.userId
        ? [
            ...new Set(
              (
                await net.network_status_comments
                  .find({ statusId }, { projection: { userId: 1 } })
                  .toArray()
              ).map((x) => x.userId),
            ),
          ]
        : [s.authorId];
    await this.notifications.notifyStatus(
      others.filter((id) => id !== ctx.userId),
      'status_comment',
      toPerson(me),
      s._id,
      `sc.${c._id}`,
      `💬 ${req.text}`,
      s.authorId === ctx.userId ? 'answered on their status' : 'commented on your status',
    );
    await this.network.changed([ctx.userId, s.authorId, ...(await this.audienceOf(s))], {
      scope: 'statuses',
      id: s._id,
    });
    return (await this.commentDto(c, byId, ctx.userId))!;
  }

  /** You can delete your own comments, and any comment on your own status. */
  async deleteComment(ctx: TenantContext, statusId: string, commentId: string): Promise<void> {
    const net = await this.network.assertNetwork(ctx);
    const c = await net.network_status_comments.findOne({ _id: commentId, statusId });
    if (!c) return;
    if (c.userId !== ctx.userId && c.authorId !== ctx.userId)
      throw forbidden('You can only delete your own comments');
    await net.network_status_comments.deleteMany({ _id: commentId });
    await this.notifications.removeStatusNotifications({ messageId: `sc.${commentId}` });
    const s = await net.network_statuses.findOne({ _id: statusId });
    const audience = s ? await this.audienceOf(s) : [];
    await this.network.changed([ctx.userId, c.authorId, c.userId, ...audience], {
      scope: 'statuses',
      id: statusId,
    });
  }

  // ─── sharing ──────────────────────────────────────────────────────────────────

  /**
   * Sends the status to people's direct messages. Only to people who may see it themselves:
   * sharing never widens a status's audience. The author can turn sharing off.
   */
  async share(ctx: TenantContext, statusId: string, input: unknown): Promise<ShareStatusResult> {
    const req = parse(ShareStatusSchema, input);
    const s = await this.loadVisible(ctx, statusId);
    if (s.authorId !== ctx.userId && s.allowSharing === false)
      throw forbidden('Sharing is turned off for this status');
    return this.network.once(ctx, req.clientActionId, async () => {
      const net = await this.network.net();
      const author = await net.network_profiles.findOne({ userId: s.authorId });
      const sent: string[] = [];
      const skipped: string[] = [];
      for (const userId of [...new Set(req.userIds)]) {
        if (
          userId === ctx.userId ||
          !StatusService.canView(s, await this.viewer(userId, [s.authorId]))
        ) {
          skipped.push(userId);
          continue;
        }
        try {
          const dm = await this.conversations.create(ctx, { kind: 'dm', memberIds: [userId] });
          const whose = s.authorId === ctx.userId ? 'my' : `${author?.displayName ?? 'a'}’s`;
          await this.messages.send(ctx, {
            conversationId: dm.conversationId,
            clientMessageId: uuidv7(),
            content: {
              text: `> Shared ${whose} status: ${statusLabel(s)}${req.note ? `\n\n${req.note}` : ''}`,
              mentions: [],
            },
          });
          sent.push(userId);
        } catch {
          skipped.push(userId);
        }
      }
      if (sent.length && s.authorId !== ctx.userId)
        void this.insights.record(
          insight.statusShare(s, ctx.userId, req.clientActionId, sent.length),
        );
      return { sent, skipped };
    });
  }

  // ─── edit and delete ─────────────────────────────────────────────────────────

  /** The author fixes a status: words, look, what viewers may do. Everyone sees it live. */
  async edit(ctx: TenantContext, statusId: string, input: unknown): Promise<NetworkStatus> {
    const net = await this.network.assertNetwork(ctx);
    let req = parse(EditStatusSchema, input);
    // Nobody comments on a panel member's status or passes it on (asPanelMember above).
    if (await this.panel.isMember(ctx.userId))
      req = {
        ...(req.text !== undefined && { text: req.text }),
        ...(req.background && { background: req.background }),
        ...(req.font && { font: req.font }),
        ...(req.allowReplies !== undefined && { allowReplies: req.allowReplies }),
      };
    if (req.design) await this.checkDesign(ctx, req.design);
    const me = await this.network.requireProfile(ctx.userId);
    const s = await net.network_statuses.findOne({
      _id: statusId,
      authorId: ctx.userId,
      expiresAt: { $gt: new Date() },
    });
    if (!s) throw notFound('Status');
    if (req.design !== undefined && s.kind !== 'text')
      throw new AppError('VALIDATION_FAILED', 'Only text statuses carry a studio design');
    if (req.design && req.text === undefined)
      req = { ...req, text: studioPlainText(req.design) || s.text };
    if (req.text !== undefined && req.text !== s.text)
      await this.safety.check(ctx, {
        surface: 'status',
        texts: [req.text],
        target: { type: 'submission', id: s._id },
      });
    const next = { ...s, ...req };
    if (next.kind === 'text' && !next.text)
      throw new AppError('VALIDATION_FAILED', 'A text status needs some words');
    const updated = (await net.network_statuses.findOneAndUpdate(
      { _id: statusId },
      { $set: { ...req, editedAt: new Date() } },
      { returnDocument: 'after' },
    ))!;
    await this.network.changed([ctx.userId, ...(await this.audienceOf(updated))], {
      scope: 'statuses',
      id: statusId,
    });
    return this.toDto(updated, me, ctx.userId, true);
  }

  async remove(ctx: TenantContext, statusId: string): Promise<void> {
    const net = await this.network.assertNetwork(ctx);
    const s = await net.network_statuses.findOne({ _id: statusId, authorId: ctx.userId });
    if (!s) return;
    await this.erase(s, ctx.userId);
  }

  /** Moderation: a platform operator removes a reported status. Returns false when it's gone. */
  async removeAsModerator(statusId: string, byUserId: string): Promise<boolean> {
    const net = await this.network.net();
    const s = await net.network_statuses.findOne({ _id: statusId });
    if (!s) return false;
    await this.erase(s, byUserId);
    return true;
  }

  // ─── checking a status (docs/network.md → Checking a status) ─────────────────

  /**
   * The check of a photo or video ended (docs/safety.md → Pictures and videos). Fine: everybody
   * in the audience gets the status now. Blocked: it goes at once. Held: a person decides, in the
   * same queue as reports.
   */
  private async screened(a: AttachmentDoc, state: SafetyScreen | null): Promise<void> {
    if (!a.conversationId.startsWith('status:')) return;
    const net = await this.network.net();
    const s = await net.network_statuses.findOne({ attachmentId: a._id });
    if (!s) return;
    if (state === 'blocked') return this.takeDown(s, a.uploaderId);
    if (state === 'held') {
      await net.network_statuses.updateOne({ _id: s._id }, { $set: { held: 'check' } });
      const known = { targetType: 'status' as const, targetId: s._id, reporterId: AUTO_REPORTER };
      if (await net.network_reports.findOne(known)) return;
      await net.network_reports.insertOne({
        ...known,
        reason: 'inappropriate',
        details: 'The automatic check was not sure about this photo or video. Nobody sees it yet.',
        status: 'open',
        createdAt: new Date(),
        subjectUserId: s.authorId,
        communityId: null,
        snapshot: `[${s.kind === 'video' ? 'Video' : 'Photo'}] ${s.text}`.trim(),
        resolution: null,
      });
      return;
    }
    if (state === null && s.held === 'check') await this.release(s);
  }

  /** Shown to its audience again (or for the first time). */
  private async release(s: NetworkStatusDoc) {
    const net = await this.network.net();
    await net.network_statuses.updateOne({ _id: s._id }, { $set: { held: null } });
    await this.network.changed([s.authorId, ...(await this.audienceOf(s))], {
      scope: 'statuses',
      id: s._id,
    });
  }

  /** Taken down for good; the author is told politely, and never by whom. */
  private async takeDown(s: NetworkStatusDoc, byUserId: string) {
    await this.erase(s, byUserId);
    await this.notifyOwner(
      s,
      'status_removed',
      'Your status was taken down',
      'It goes against the community rules. If you think this is a mistake, please write to support.',
    );
  }

  /**
   * Somebody reported it: gone for them at once. A status of a panel's member is hidden from
   * everybody after one report about indecent content, or two reports of any kind, until a
   * person has looked at it.
   */
  async reported(statusId: string, reporterId: string, reason: string): Promise<void> {
    const net = await this.network.net();
    const s = await net.network_statuses.findOneAndUpdate(
      { _id: statusId },
      { $addToSet: { hiddenFrom: reporterId } } as never,
      { returnDocument: 'after' },
    );
    if (!s) return;
    const strict = await this.panel.isMember(s.authorId);
    const hide =
      strict &&
      !s.held &&
      (reason === 'inappropriate' || (s.hiddenFrom?.length ?? 0) >= REPORTS_TO_HIDE);
    if (hide) await net.network_statuses.updateOne({ _id: s._id }, { $set: { held: 'reports' } });
    await this.network.changed(hide ? [s.authorId, ...(await this.audienceOf(s))] : [reporterId], {
      scope: 'statuses',
      id: s._id,
    });
  }

  /** A moderator decided about a reported or held status. False when it is gone already. */
  async decide(statusId: string, fine: boolean, by: { userId: string; name: string }) {
    const net = await this.network.net();
    const s = await net.network_statuses.findOne({ _id: statusId });
    if (!s) return false;
    if (fine) {
      if (s.held) await this.release(s);
    } else await this.takeDown(s, by.userId);
    const a = s.attachmentId ? await net.attachments.findOne({ _id: s.attachmentId }) : null;
    // The file's own case closes with it, and a bad picture is recognised when it comes back.
    if (a?.screen?.caseNo && a.screen.status === 'held')
      await this.safety.decideHeldFile(a.screen.caseNo, fine, by.name);
    return true;
  }

  /** The photo or video behind a report, for the moderator who decides. */
  async reviewMedia(statusIds: string[]): Promise<Map<string, { url: string; mimeType: string }>> {
    const net = await this.network.net();
    const { tenantId } = await this.network.ids();
    const rows = await net.network_statuses
      .find({ _id: { $in: statusIds }, attachmentId: { $type: 'string' } } as never)
      .toArray();
    const urls = await this.attachments.stableSignedUrls(
      tenantId,
      rows.map((r) => r.attachmentId!),
      { held: true },
    );
    return new Map(
      rows.flatMap((r) => {
        const u = urls.get(r.attachmentId!);
        return u ? [[r._id, { url: u.url, mimeType: u.mimeType }] as const] : [];
      }),
    );
  }

  /** Can this person see the status right now (for reports)? */
  async visibleTo(userId: string, statusId: string): Promise<NetworkStatusDoc | null> {
    const net = await this.network.net();
    const s = await net.network_statuses.findOne({ _id: statusId, expiresAt: { $gt: new Date() } });
    return s && StatusService.canView(s, await this.viewer(userId, [s.authorId])) ? s : null;
  }

  private async erase(s: NetworkStatusDoc, byUserId: string) {
    const net = await this.network.net();
    const audience = await this.audienceOf(s);
    await net.network_statuses.deleteMany({ _id: s._id });
    await net.network_status_views.deleteMany({ statusId: s._id });
    void this.insights.markSubjectDeleted('status', s._id);
    await net.network_status_comments.deleteMany({ statusId: s._id });
    if (s.attachmentId)
      await net.attachments.updateOne(
        { _id: s.attachmentId },
        { $set: { deletedAt: new Date(), deletedBy: byUserId } },
      );
    await this.notifications.removeStatusNotifications({ statusId: s._id });
    await this.network.changed([s.authorId, ...audience], { scope: 'statuses', id: s._id });
  }

  /** A private reply: lands in your direct message with the author, quoting the status. */
  async reply(ctx: TenantContext, statusId: string, input: unknown): Promise<SendMessageAck> {
    const req = parse(StatusReplySchema, input);
    const s = await this.loadVisible(ctx, statusId);
    if (s.authorId === ctx.userId)
      throw new AppError('VALIDATION_FAILED', "You can't reply to your own status");
    if (!s.allowReplies) throw forbidden('Replies are turned off for this status');
    const dm = await this.conversations.create(ctx, { kind: 'dm', memberIds: [s.authorId] });
    const ack = await this.messages.send(ctx, {
      conversationId: dm.conversationId,
      clientMessageId: req.clientMessageId,
      content: {
        text: `> Replying to your status: ${statusLabel(s)}\n\n${req.text}`,
        mentions: [],
      },
    });
    void this.insights.record(insight.statusReply(s, ctx.userId, req.clientMessageId));
    return ack;
  }

  // ─── custom groups ("Close friends") ──────────────────────────────────────────

  /** People you may put in a group: your connections and followers, not blocked. */
  private async eligibleMembers(userId: string): Promise<Set<string>> {
    const net = await this.network.net();
    const [conns, followers, hidden] = await Promise.all([
      net.network_connections.find({ userId }, { projection: { otherUserId: 1 } }).toArray(),
      net.network_follows
        .find({ targetType: 'user', targetId: userId }, { projection: { followerId: 1 } })
        .toArray(),
      this.network.hiddenFor(userId),
    ]);
    return new Set(
      [...conns.map((c) => c.otherUserId), ...followers.map((f) => f.followerId)].filter(
        (id) => !hidden.has(id),
      ),
    );
  }

  private async listDtos(lists: NetworkStatusListDoc[], ownerId: string): Promise<StatusList[]> {
    const net = await this.network.net();
    const ok = await this.eligibleMembers(ownerId);
    const ps = await net.network_profiles
      .find({ userId: { $in: [...new Set(lists.flatMap((l) => l.userIds))] } })
      .toArray();
    const byId = new Map(ps.map((p) => [p.userId, p]));
    return lists.map((l) => ({
      listId: l._id,
      clientListId: l.clientListId,
      name: l.name,
      emoji: l.emoji,
      members: l.userIds
        .filter((id) => ok.has(id) && byId.has(id))
        .map((id) => toPerson(byId.get(id)!)),
      createdAt: l.createdAt.toISOString(),
    }));
  }

  async lists(ctx: TenantContext): Promise<StatusList[]> {
    const net = await this.network.assertNetwork(ctx);
    const rows = await net.network_status_lists
      .find({ ownerId: ctx.userId }, { sort: { createdAt: 1 } })
      .toArray();
    return this.listDtos(rows, ctx.userId);
  }

  async createList(ctx: TenantContext, input: unknown): Promise<StatusList> {
    const net = await this.network.assertNetwork(ctx);
    const req = parse(CreateStatusListSchema, input);
    const prior = await net.network_status_lists.findOne({
      ownerId: ctx.userId,
      clientListId: req.clientListId,
    });
    if (prior) return (await this.listDtos([prior], ctx.userId))[0]!;
    if (
      (await net.network_status_lists.countDocuments({ ownerId: ctx.userId })) >= MAX_STATUS_LISTS
    )
      throw new AppError('VALIDATION_FAILED', `You can have up to ${MAX_STATUS_LISTS} groups`);
    const ok = await this.eligibleMembers(ctx.userId);
    const now = new Date();
    let doc: NetworkStatusListDoc;
    try {
      doc = await net.network_status_lists.insertOne({
        ownerId: ctx.userId,
        clientListId: req.clientListId,
        name: req.name,
        emoji: req.emoji,
        userIds: [...new Set(req.userIds)].filter((id) => ok.has(id)),
        createdAt: now,
        updatedAt: now,
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === 11000) {
        const raced = await net.network_status_lists.findOne({
          ownerId: ctx.userId,
          clientListId: req.clientListId,
        });
        if (raced) return (await this.listDtos([raced], ctx.userId))[0]!;
      }
      throw e;
    }
    await this.network.changed([ctx.userId], { scope: 'statusLists', id: doc._id });
    return (await this.listDtos([doc], ctx.userId))[0]!;
  }

  async updateList(ctx: TenantContext, listId: string, input: unknown): Promise<StatusList> {
    const net = await this.network.assertNetwork(ctx);
    const req = parse(UpdateStatusListSchema, input);
    const set: Partial<NetworkStatusListDoc> = { updatedAt: new Date() };
    if (req.name !== undefined) set.name = req.name;
    if (req.emoji !== undefined) set.emoji = req.emoji;
    if (req.userIds !== undefined) {
      const ok = await this.eligibleMembers(ctx.userId);
      set.userIds = [...new Set(req.userIds)].filter((id) => ok.has(id));
    }
    const doc = await net.network_status_lists.findOneAndUpdate(
      { _id: listId, ownerId: ctx.userId },
      { $set: set },
      { returnDocument: 'after' },
    );
    if (!doc) throw notFound('Group');
    await this.network.changed([ctx.userId], { scope: 'statusLists', id: listId });
    return (await this.listDtos([doc], ctx.userId))[0]!;
  }

  async deleteList(ctx: TenantContext, listId: string): Promise<void> {
    const net = await this.network.assertNetwork(ctx);
    const r = await net.network_status_lists.deleteMany({ _id: listId, ownerId: ctx.userId });
    if (r.deletedCount)
      await this.network.changed([ctx.userId], { scope: 'statusLists', id: listId });
  }
}
