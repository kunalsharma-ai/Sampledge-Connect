import { randomBytes } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import {
  CreateLiveSchema,
  LIVE_AUDIENCE_IDS,
  LIVE_COVER_MAX_BYTES,
  LIVE_STARTING_MINUTES,
  LIVE_THUMB_MAX_BYTES,
  LiveListQuerySchema,
  LiveViewerActionSchema,
  UpdateLiveSchema,
  liveQualitiesUpTo,
  type LiveComment,
  type LiveEndReason,
  type LiveJoin,
  type LiveMinePage,
  type LivePage,
  type LiveSettings,
  type LiveSetup,
  type LiveStatus,
  type LiveSummary,
  type LiveView,
  type LiveViewer,
  type Relationship,
} from '@sampledge/contracts';
import type { Redis } from 'ioredis';
import { MongoServerError } from 'mongodb';
import { FILE_STORAGE, type FileStorage } from '../attachments/file-storage.js';
import { CallsService } from '../calls/calls.service.js';
import type { LiveKitClient, LiveKitWebhookEvent } from '../calls/livekit.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type {
  LiveCommentDoc,
  LiveSessionDoc,
  LiveViewerDoc,
  NetworkProfileDoc,
} from '../database/documents.js';
import { TenantDb, newId, type ScopedDb } from '../database/tenant-db.js';
import { sniffImage } from '../directory/rich-profile.controller.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { runJob } from '../health/jobs.js';
import { NetworkService, toPerson } from '../network/network.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { REDIS, RateLimitService } from '../redis/redis.module.js';
import { SafetyService } from '../safety/safety.service.js';
import { LiveSettingsService } from './live-settings.service.js';

const SWEEP_MS = 10_000;
const TOKEN_SECONDS = 600;
/** Rooms get a little more than the limit: people reconnecting are in twice for a moment. */
const SPARE_PLACES = 10;
/** Most people told about one broadcast. */
const ANNOUNCE_MAX = 2_000;
const VIEWERS_EMIT_MS = 1_000;
const THUMB_TTL_SECONDS = 180;
export const FOREVER = new Date('9999-12-31T00:00:00Z');

/** The groups people are in on the Connect side: work groups' social chats and communities'. */
const GROUPS = {
  kind: { $in: ['group', 'channel_public', 'channel_private'] },
  archivedAt: null,
  deletedAt: null,
  gameId: null,
  gameRoomId: null,
};
const thumbKey = (id: string) => `live:thumb:${id}`;
const viewerOf = (identity: string) => identity.split('~')[0]!;
export const mutedOut = (d: Date | null | undefined): string | 'forever' | null =>
  !d || d <= new Date() ? null : d >= FOREVER ? 'forever' : d.toISOString();

/** What decides whether somebody may watch. */
interface Eyes {
  userId: string;
  connected: Set<string>;
  following: Set<string>;
  hidden: Set<string>;
  groups: Set<string>;
  homeTenantId: string | null;
}

/**
 * VibeLive (docs/vibelive.md): a broadcast from going live to its summary, who may watch it, and
 * who is watching. The media server is the truth for connections: its webhooks count people at
 * once, and a sweep every ten seconds compares with who is really there. Apps never report
 * numbers.
 */
@Injectable()
export class LiveService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('VibeLive');
  private sweepTimer: NodeJS.Timeout | null = null;
  private readonly countTimers = new Map<string, NodeJS.Timeout>();
  private stopListening: () => void = () => undefined;
  /** Reactions still waiting to be saved are saved before the totals are made. */
  private readonly beforeEnd = new Set<(liveId: string) => Promise<void>>();

  constructor(
    private readonly db: TenantDb,
    private readonly network: NetworkService,
    private readonly calls: CallsService,
    private readonly settings: LiveSettingsService,
    private readonly entitlements: EntitlementsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimePublisher,
    private readonly rateLimit: RateLimitService,
    private readonly safety: SafetyService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(APP_CONFIG) private readonly cfg: AppConfig,
  ) {}

  onModuleInit() {
    this.stopListening = this.calls.onLiveRoomEvent((e) => this.onRoomEvent(e));
    if (this.cfg.NODE_ENV === 'test') return; // tests drive sweep() directly
    this.sweepTimer = setInterval(
      () => void runJob('live.sweep', () => this.sweepOnce()),
      SWEEP_MS,
    );
    this.sweepTimer.unref();
  }
  onApplicationShutdown() {
    this.stopListening();
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    for (const t of this.countTimers.values()) clearTimeout(t);
  }

  onBeforeEnd(fn: (liveId: string) => Promise<void>) {
    this.beforeEnd.add(fn);
  }

  // ─── who may do what ──────────────────────────────────────────────────────

  async tenantId(): Promise<string> {
    return (await this.network.ids()).tenantId;
  }

  /** A rule on the person's workspace counts on the Connect side too. */
  async allowed(ctx: TenantContext, me: NetworkProfileDoc, key: string): Promise<boolean> {
    if (!(await this.entitlements.can(ctx, key))) return false;
    if (me.kind === 'personal' || !me.homeTenantId || !me.homeUserId) return true;
    return this.entitlements.canUser(me.homeTenantId, me.homeUserId, key);
  }

  /** Signed in on the Connect side, with VibeLive on for them. */
  private async enterSection(ctx: TenantContext) {
    const net = await this.network.assertNetwork(ctx);
    const me = await this.network.requireProfile(ctx.userId);
    if (!(await this.allowed(ctx, me, 'live.hub')))
      throw forbidden('VibeLive is switched off for your account');
    this.graceMs = (await this.settings.get()).hostGraceSeconds * 1000;
    return { net, me };
  }

  private async eyes(net: ScopedDb, me: NetworkProfileDoc): Promise<Eyes> {
    const [conns, follows, hidden, groups] = await Promise.all([
      net.network_connections
        .find({ userId: me.userId }, { projection: { otherUserId: 1 } })
        .toArray(),
      net.network_follows
        .find({ followerId: me.userId, targetType: 'user' }, { projection: { targetId: 1 } })
        .toArray(),
      this.network.hiddenFor(me.userId),
      net.conversation_members
        .find({ userId: me.userId }, { projection: { conversationId: 1 } })
        .toArray(),
    ]);
    return {
      userId: me.userId,
      connected: new Set(conns.map((c) => c.otherUserId)),
      following: new Set(follows.map((f) => f.targetId)),
      hidden,
      groups: new Set(groups.map((g) => g.conversationId)),
      homeTenantId: me.homeTenantId,
    };
  }

  private mayWatch(l: LiveSessionDoc, host: NetworkProfileDoc | undefined, e: Eyes): boolean {
    if (l.hostId === e.userId) return true;
    if (!host || e.hidden.has(l.hostId)) return false;
    const knows = e.connected.has(l.hostId) || e.following.has(l.hostId);
    switch (l.audience) {
      case 'public':
        // A private account's "public" means the people it let in, like its status and posts.
        return host.privacy.privateAccount ? knows : true;
      case 'followers':
        return knows;
      case 'connections':
        return e.connected.has(l.hostId);
      case 'colleagues':
        return !!l.homeTenantId && l.homeTenantId === e.homeTenantId;
      case 'group':
        return !!l.groupId && e.groups.has(l.groupId);
      case 'private':
        return l.invitedUserIds.includes(e.userId);
      default:
        return false;
    }
  }

  /**
   * The broadcast, if this person may see it. Anything they may not know about is "not found",
   * so a private broadcast can't be discovered by trying links.
   */
  async access(ctx: TenantContext, liveId: string) {
    const { net, me } = await this.enterSection(ctx);
    const live = await net.live_sessions.findOne({ _id: liveId });
    if (!live) throw notFound('Broadcast');
    const isHost = live.hostId === ctx.userId;
    const host = isHost ? me : await this.network.profileOf(live.hostId);
    if (!host) throw notFound('Broadcast');
    const mine = isHost
      ? null
      : await net.live_viewers.findOne({ liveId: live._id, userId: ctx.userId });
    if (!isHost) {
      if (live.state === 'starting' || !this.mayWatch(live, host, await this.eyes(net, me)))
        throw notFound('Broadcast');
      if (mine?.removed) throw forbidden('The host removed you from this broadcast');
    }
    return { net, me, live, host, isHost, mine };
  }

  private async asHost(ctx: TenantContext, liveId: string) {
    const net = await this.network.assertNetwork(ctx);
    const live = await net.live_sessions.findOne({ _id: liveId, hostId: ctx.userId });
    if (!live) throw notFound('Broadcast');
    return { net, live };
  }
  private async asHostOnAir(ctx: TenantContext, liveId: string) {
    const r = await this.asHost(ctx, liveId);
    if (r.live.state === 'ended') throw new AppError('CONFLICT', 'This broadcast has ended');
    return r;
  }

  /** Media server of the Connect side, or null while calls aren't set up. */
  async media(): Promise<LiveKitClient | null> {
    return (await this.calls.sfu(await this.tenantId()))?.client ?? null;
  }
  private async requireMedia(): Promise<LiveKitClient> {
    const lk = await this.media();
    if (!lk) throw new AppError('UNAVAILABLE', 'Live video isn’t set up on this server yet');
    return lk;
  }

  // ─── before going live ────────────────────────────────────────────────────

  private async refusal(
    ctx: TenantContext,
    net: ScopedDb,
    me: NetworkProfileDoc,
    s: LiveSettings,
  ): Promise<string | null> {
    if (!s.enabled) return 'Going live is switched off for now';
    const stop = await net.live_suspensions.findOne({ userId: me.userId });
    if (stop)
      return `The SampConnect team stopped you from going live${stop.reason ? `: ${stop.reason}` : ''}`;
    if (!(await this.allowed(ctx, me, 'live.broadcast')))
      return 'Going live isn’t included for your account';
    if (!(await this.media())) return 'Live video isn’t set up on this server yet';
    return null;
  }

  private async audiencesFor(ctx: TenantContext, me: NetworkProfileDoc, s: LiveSettings) {
    const pub = s.publicAllowed && (await this.allowed(ctx, me, 'live.public'));
    return LIVE_AUDIENCE_IDS.filter(
      (a) => (a !== 'public' || pub) && (a !== 'colleagues' || !!me.homeTenantId),
    );
  }

  async setup(ctx: TenantContext): Promise<LiveSetup> {
    const { net, me } = await this.enterSection(ctx);
    const s = await this.settings.get();
    const [reason, audiences, comments, reactions, open, last, memberships] = await Promise.all([
      this.refusal(ctx, net, me, s),
      this.audiencesFor(ctx, me, s),
      this.allowed(ctx, me, 'live.comments'),
      this.allowed(ctx, me, 'live.reactions'),
      net.live_sessions.findOne({ hostId: ctx.userId, open: true }),
      net.live_sessions.findOne(
        { hostId: ctx.userId, state: 'ended' },
        { sort: { startedAt: -1 } },
      ),
      net.conversation_members
        .find({ userId: ctx.userId }, { projection: { conversationId: 1 } })
        .toArray(),
    ]);
    const groups = await net.conversations
      .find({ ...GROUPS, _id: { $in: memberships.map((m) => m.conversationId) } } as never, {
        projection: { name: 1, communityId: 1 },
        sort: { lastMessageAt: -1 },
        limit: 100,
      })
      .toArray();
    const communities = new Map(
      (
        await net.communities
          .find(
            { _id: { $in: groups.flatMap((g) => g.communityId ?? []) } },
            { projection: { name: 1 } },
          )
          .toArray()
      ).map((c) => [c._id, c.name]),
    );
    const sizes = await net.conversation_members
      .aggregate<{ _id: string; n: number }>([
        { $match: { conversationId: { $in: groups.map((g) => g._id) } } },
        { $group: { _id: '$conversationId', n: { $sum: 1 } } },
      ])
      .toArray();
    const size = new Map(sizes.map((x) => [x._id, x.n]));
    return {
      canGoLive: !reason,
      reason,
      qualities: liveQualitiesUpTo(s.maxQuality),
      audiences,
      comments,
      reactions,
      maxViewers: s.maxViewers,
      maxMinutes: s.maxMinutes,
      groups: groups.map((g) => ({
        groupId: g._id,
        name: [communities.get(g.communityId ?? ''), g.name || 'Group'].filter(Boolean).join(' · '),
        members: size.get(g._id) ?? 0,
      })),
      current: open ? { liveId: open._id, title: open.title, state: open.state } : null,
      last: last
        ? {
            category: last.category,
            language: last.language,
            quality: last.quality,
            orientation: last.orientation,
          }
        : null,
    };
  }

  // ─── going live ───────────────────────────────────────────────────────────

  /** Reserves the place and lets the host connect. Nobody else sees it until `start`. */
  async create(ctx: TenantContext, body: unknown): Promise<LiveJoin> {
    const { net, me } = await this.enterSection(ctx);
    const req = parse(CreateLiveSchema, body);
    const again = await net.live_sessions.findOne({
      hostId: ctx.userId,
      clientLiveId: req.clientLiveId,
    });
    if (again) return this.hostJoin(ctx, again);
    await this.rateLimit.consume('live_start', ctx.userId);
    const s = await this.settings.get();
    const no = await this.refusal(ctx, net, me, s);
    if (no) throw forbidden(no);
    if (!(await this.audiencesFor(ctx, me, s)).includes(req.audience))
      throw forbidden('You can’t broadcast to this audience');
    if (!liveQualitiesUpTo(s.maxQuality).includes(req.quality))
      throw new AppError('VALIDATION_FAILED', `The best quality here is ${s.maxQuality}`);
    if (req.audience === 'group') await this.assertGroup(net, ctx.userId, req.groupId!);
    const invited =
      req.audience === 'private' ? await this.invitable(net, ctx.userId, req.invitedUserIds) : [];
    await this.safety.check(ctx, { surface: 'post', texts: [req.title, req.description] });
    const lk = await this.requireMedia();

    const now = new Date();
    const _id = newId();
    let live: LiveSessionDoc;
    try {
      live = await net.live_sessions.insertOne({
        _id,
        hostId: ctx.userId,
        clientLiveId: req.clientLiveId,
        open: true,
        state: 'starting',
        title: req.title,
        description: req.description,
        category: req.category,
        language: req.language,
        audience: req.audience,
        groupId: req.audience === 'group' ? req.groupId : null,
        invitedUserIds: invited,
        homeTenantId: me.homeTenantId,
        quality: req.quality,
        orientation: req.orientation,
        allow: req.allow,
        slowModeSeconds: req.slowModeSeconds,
        blockedWords: req.blockedWords,
        room: `sc_${ctx.tenantId}_live-${_id}`,
        maxViewers: s.maxViewers,
        endsAt: null,
        paused: false,
        hostAwayAt: null,
        pinnedCommentId: null,
        coverKey: null,
        thumbAt: null,
        viewers: 0,
        peakViewers: 0,
        comments: 0,
        reactions: {},
        createdAt: now,
        startedAt: null,
        endedAt: null,
        endReason: null,
      } as never);
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
      const open = await net.live_sessions.findOne({ hostId: ctx.userId, open: true });
      if (open?.clientLiveId === req.clientLiveId) return this.hostJoin(ctx, open);
      throw new AppError('CONFLICT', 'You already have a broadcast open', {
        liveId: open?._id ?? null,
      });
    }
    // Counted with this one in, so two people pressing at once can't both get the last place.
    if ((await net.live_sessions.countDocuments({ open: true })) > s.maxConcurrent) {
      await net.live_sessions.deleteMany({ _id });
      throw new AppError(
        'CONFLICT',
        'All live places are taken right now. Try again in a few minutes.',
      );
    }
    try {
      await this.openRoom(lk, live);
    } catch (e) {
      await net.live_sessions.deleteMany({ _id });
      this.log.warn(`room not created: ${String(e)}`);
      throw new AppError(
        'UNAVAILABLE',
        'The video server can’t be reached. Try again in a moment.',
      );
    }
    return this.hostJoin(ctx, live);
  }

  private async assertGroup(net: ScopedDb, userId: string, groupId: string) {
    const [m, c] = await Promise.all([
      net.conversation_members.findOne({ conversationId: groupId, userId }),
      net.conversations.findOne({ ...GROUPS, _id: groupId } as never),
    ]);
    if (!m || !c) throw notFound('Group');
  }

  /** Only people the host already has something to do with can be invited, never strangers. */
  private async invitable(net: ScopedDb, hostId: string, ids: string[]): Promise<string[]> {
    const want = [...new Set(ids)].filter((id) => id !== hostId);
    const hidden = await this.network.hiddenFor(hostId);
    const people = await net.network_profiles.find({ userId: { $in: want } }).toArray();
    const rel = await this.network.relationships(hostId, people);
    const ok = want.filter((id) => {
      const r = rel.get(id);
      return (
        !!r && !hidden.has(id) && (r.connection === 'connected' || r.followsYou || r.colleague)
      );
    });
    if (ok.length !== want.length || !ok.length)
      throw new AppError(
        'VALIDATION_FAILED',
        'You can invite your connections, followers and colleagues',
      );
    return ok;
  }

  private async openRoom(lk: LiveKitClient, live: LiveSessionDoc) {
    await lk.createRoom(live.room, {
      emptyTimeoutSeconds: LIVE_STARTING_MINUTES * 60,
      maxParticipants: live.maxViewers + SPARE_PLACES,
    });
  }

  private async hostJoin(ctx: TenantContext, live: LiveSessionDoc): Promise<LiveJoin> {
    if (live.state === 'ended') throw new AppError('CONFLICT', 'This broadcast has ended');
    const lk = await this.requireMedia();
    // The media server closes an empty room soon after the host's connection drops.
    await this.openRoom(lk, live);
    const t = await lk.token({
      identity: live.hostId,
      ttlSeconds: TOKEN_SECONDS,
      grant: {
        room: live.room,
        roomJoin: true,
        canPublish: true,
        canSubscribe: false,
        canPublishData: false,
        canPublishSources: ['camera', 'microphone'],
        canUpdateOwnMetadata: false,
      },
    });
    return {
      live: await this.view(ctx, live._id),
      join: {
        url: lk.settings.publicUrl,
        token: t.token,
        expiresAt: t.expiresAt.toISOString(),
      },
    };
  }

  /** On air, once the media server has the host's picture or voice. */
  async start(ctx: TenantContext, liveId: string): Promise<LiveView> {
    const { net, live } = await this.asHostOnAir(ctx, liveId);
    if (live.state === 'live') return this.view(ctx, liveId);
    const lk = await this.requireMedia();
    const tracks = await lk.participantTracks(live.room, live.hostId).catch(() => []);
    if (!tracks.length)
      throw new AppError(
        'CONFLICT',
        'Your camera or microphone hasn’t reached the server yet. Try again.',
      );
    const s = await this.settings.get();
    const now = new Date();
    const r = await net.live_sessions.updateOne(
      { _id: liveId, state: 'starting' },
      {
        $set: {
          state: 'live',
          startedAt: now,
          endsAt: new Date(now.getTime() + s.maxMinutes * 60_000),
          hostAwayAt: null,
        },
      },
    );
    if (r.modifiedCount)
      void this.announce(net, { ...live, state: 'live', startedAt: now }).catch((e) =>
        this.log.warn(`announcing ${liveId}: ${String(e)}`),
      );
    return this.view(ctx, liveId);
  }

  /** The people a broadcast is for that the host knows: they hear about it. */
  private async circle(net: ScopedDb, l: LiveSessionDoc): Promise<string[]> {
    const ids = new Set<string>();
    if (l.audience === 'private') for (const id of l.invitedUserIds) ids.add(id);
    if (l.audience === 'group')
      for (const m of await net.conversation_members
        .find({ conversationId: l.groupId! }, { projection: { userId: 1 }, limit: ANNOUNCE_MAX })
        .toArray())
        ids.add(m.userId);
    if (l.audience === 'colleagues' && l.homeTenantId)
      for (const p of await net.network_profiles
        .find(
          { homeTenantId: l.homeTenantId, colleaguesOnly: { $ne: true } },
          { projection: { userId: 1 }, limit: ANNOUNCE_MAX },
        )
        .toArray())
        ids.add(p.userId);
    if (['public', 'followers', 'connections'].includes(l.audience))
      for (const c of await net.network_connections
        .find({ userId: l.hostId }, { projection: { otherUserId: 1 }, limit: ANNOUNCE_MAX })
        .toArray())
        ids.add(c.otherUserId);
    if (['public', 'followers'].includes(l.audience))
      for (const f of await net.network_follows
        .find(
          { targetId: l.hostId, targetType: 'user' },
          { projection: { followerId: 1 }, limit: ANNOUNCE_MAX },
        )
        .toArray())
        ids.add(f.followerId);
    ids.delete(l.hostId);
    for (const id of await this.network.hiddenFor(l.hostId)) ids.delete(id);
    return [...(await this.entitlements.withFeature(l.tenantId, [...ids], 'live.hub'))].slice(
      0,
      ANNOUNCE_MAX,
    );
  }

  private async announce(net: ScopedDb, l: LiveSessionDoc) {
    const [people, host] = await Promise.all([
      this.circle(net, l),
      this.network.requireProfile(l.hostId),
    ]);
    for (const id of [l.hostId, ...people])
      this.realtime.toUser(l.tenantId, id, 'live:feed', { liveId: l._id });
    const kind = l.audience === 'private' ? 'live_invite' : 'live_started';
    await this.notifications.notifyEvent(l.tenantId, people, {
      kind,
      key: `live:${l._id}`,
      actorId: l.hostId,
      actorName: host.displayName,
      actorAvatarUrl: host.avatarUrl ?? null,
      liveId: l._id,
      preview: l.title,
      push: {
        title: host.displayName,
        body:
          kind === 'live_invite' ? `Invited you to watch live: ${l.title}` : `Is live: ${l.title}`,
        data: { type: 'network', kind, liveId: l._id, actorId: l.hostId },
      },
    });
  }

  // ─── finding and watching ─────────────────────────────────────────────────

  async list(ctx: TenantContext, query: unknown): Promise<LivePage> {
    const { net, me } = await this.enterSection(ctx);
    const q = parse(LiveListQuerySchema, query);
    // Never more than the Console's cap (at most 100), so all of them are looked at.
    const rows = await net.live_sessions
      .find({ state: 'live' }, { sort: { startedAt: -1 }, limit: 200 })
      .toArray();
    if (!rows.length) return { items: [], total: 0 };
    const [hosts, eyes, removed] = await Promise.all([
      net.network_profiles.find({ userId: { $in: rows.map((r) => r.hostId) } }).toArray(),
      this.eyes(net, me),
      net.live_viewers
        .find({ userId: ctx.userId, liveId: { $in: rows.map((r) => r._id) }, removed: true })
        .toArray(),
    ]);
    const host = new Map(hosts.map((h) => [h.userId, h]));
    const out = new Set(removed.map((r) => r.liveId));
    const seen = rows.filter((r) => !out.has(r._id) && this.mayWatch(r, host.get(r.hostId), eyes));
    const words = q.q.toLowerCase().split(/\s+/).filter(Boolean);
    const known = (l: LiveSessionDoc) =>
      Number(eyes.following.has(l.hostId) || eyes.connected.has(l.hostId));
    const items = seen
      .filter((l) => !q.category || l.category === q.category)
      .filter((l) => {
        const h = host.get(l.hostId)!;
        const hay = `${l.title} ${l.description} ${h.displayName} ${h.handle}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .filter((l) => {
        switch (q.filter) {
          case 'following':
            return eyes.following.has(l.hostId);
          case 'friends':
            return eyes.connected.has(l.hostId);
          case 'colleagues':
            return !!me.homeTenantId && host.get(l.hostId)!.homeTenantId === me.homeTenantId;
          case 'public':
            return l.audience === 'public';
          default:
            return true;
        }
      })
      .sort((a, b) => {
        const fresh = b.startedAt!.getTime() - a.startedAt!.getTime();
        if (q.filter === 'recent') return fresh;
        const most = b.viewers - a.viewers || fresh;
        return q.filter === 'popular' ? most : known(b) - known(a) || most;
      })
      .slice(0, 100);
    const rel = await this.network.relationships(
      ctx.userId,
      items.map((l) => host.get(l.hostId)!),
    );
    return {
      items: items.map((l) =>
        this.toView(l, host.get(l.hostId)!, ctx.userId, rel.get(l.hostId) ?? null, null, null, []),
      ),
      total: seen.length,
    };
  }

  async view(ctx: TenantContext, liveId: string): Promise<LiveView> {
    const { net, live, host, isHost, mine } = await this.access(ctx, liveId);
    const [rel, pinned, blocked] = await Promise.all([
      isHost ? null : this.network.relationships(ctx.userId, [host]),
      this.pinned(net, live),
      net.network_blocks
        .find({ userId: ctx.userId }, { projection: { blockedUserId: 1 }, limit: 1000 })
        .toArray(),
    ]);
    return this.toView(
      live,
      host,
      ctx.userId,
      rel?.get(host.userId) ?? null,
      mine,
      pinned,
      blocked.map((b) => b.blockedUserId),
    );
  }

  async join(ctx: TenantContext, liveId: string): Promise<LiveJoin> {
    const { net, live, isHost } = await this.access(ctx, liveId);
    if (isHost) return this.hostJoin(ctx, live);
    if (live.state !== 'live') throw new AppError('CONFLICT', 'This broadcast has ended');
    await this.rateLimit.consume('live_join', ctx.userId);
    const others = await net.live_viewers.countDocuments({
      liveId,
      online: true,
      userId: { $ne: ctx.userId },
    });
    if (others >= live.maxViewers)
      throw new AppError('CONFLICT', 'This broadcast is full. Try again in a moment.');
    const lk = await this.requireMedia();
    const t = await lk.token({
      identity: `${ctx.userId}~${randomBytes(4).toString('hex')}`,
      ttlSeconds: TOKEN_SECONDS,
      grant: {
        room: live.room,
        roomJoin: true,
        hidden: true,
        canPublish: false,
        canPublishData: false,
        canSubscribe: true,
        canUpdateOwnMetadata: false,
      },
    });
    return {
      live: await this.view(ctx, liveId),
      join: { url: lk.settings.publicUrl, token: t.token, expiresAt: t.expiresAt.toISOString() },
    };
  }

  // ─── what people see ──────────────────────────────────────────────────────

  async toComments(net: ScopedDb, live: LiveSessionDoc, rows: LiveCommentDoc[]) {
    if (!rows.length) return [];
    const people = new Map(
      (
        await net.network_profiles
          .find({ userId: { $in: [...new Set(rows.map((r) => r.userId))] } })
          .toArray()
      ).map((p) => [p.userId, p]),
    );
    return rows.flatMap((r): LiveComment[] => {
      const p = people.get(r.userId);
      return p
        ? [
            {
              commentId: r._id,
              clientCommentId: r.clientCommentId,
              liveId: r.liveId,
              author: toPerson(p),
              isHost: r.userId === live.hostId,
              text: r.text,
              replyTo: r.replyTo
                ? { commentId: r.replyTo.commentId, name: r.replyTo.name, text: r.replyTo.text }
                : null,
              createdAt: r.createdAt.toISOString(),
            },
          ]
        : [];
    });
  }

  private async pinned(net: ScopedDb, live: LiveSessionDoc): Promise<LiveComment | null> {
    if (!live.pinnedCommentId) return null;
    const c = await net.live_comments.findOne({ _id: live.pinnedCommentId, deletedAt: null });
    return c ? ((await this.toComments(net, live, [c]))[0] ?? null) : null;
  }

  private graceMs = 90_000;
  private toStatus(l: LiveSessionDoc, pinned: LiveComment | null): LiveStatus {
    return {
      liveId: l._id,
      state: l.state,
      title: l.title,
      description: l.description,
      startedAt: l.startedAt?.toISOString() ?? null,
      endedAt: l.endedAt?.toISOString() ?? null,
      endReason: l.endReason,
      viewers: l.state === 'live' ? l.viewers : 0,
      paused: l.paused,
      hostAwayUntil:
        l.state === 'live' && l.hostAwayAt
          ? new Date(l.hostAwayAt.getTime() + this.graceMs).toISOString()
          : null,
      endsAt: l.endsAt?.toISOString() ?? null,
      allow: l.allow,
      slowModeSeconds: l.slowModeSeconds,
      pinned,
    };
  }

  private toView(
    l: LiveSessionDoc,
    host: NetworkProfileDoc,
    meId: string,
    relationship: Relationship | null,
    mine: LiveViewerDoc | null,
    pinned: LiveComment | null,
    hiddenUserIds: string[],
  ): LiveView {
    const isHost = l.hostId === meId;
    return {
      ...this.toStatus(l, pinned),
      host: toPerson(host),
      category: l.category,
      language: l.language,
      audience: l.audience,
      orientation: l.orientation,
      quality: l.quality,
      hasCover: !!l.coverKey,
      thumbAt: l.thumbAt?.toISOString() ?? null,
      isHost,
      relationship,
      mutedUntil: mutedOut(mine?.mutedUntil),
      hiddenUserIds,
      ...(isHost ? { blockedWords: l.blockedWords } : {}),
    };
  }

  async tellStatus(net: ScopedDb, liveId: string): Promise<void> {
    this.graceMs = (await this.settings.get()).hostGraceSeconds * 1000;
    const l = await net.live_sessions.findOne({ _id: liveId });
    if (!l) return;
    this.realtime.toLive(
      l.tenantId,
      liveId,
      'live:status',
      this.toStatus(l, await this.pinned(net, l)),
    );
  }

  // ─── host controls ────────────────────────────────────────────────────────

  async update(ctx: TenantContext, liveId: string, body: unknown): Promise<LiveView> {
    const { net, live } = await this.asHostOnAir(ctx, liveId);
    const req = parse(UpdateLiveSchema, body);
    if (req.title !== undefined || req.description !== undefined)
      await this.safety.check(ctx, {
        surface: 'post',
        texts: [req.title ?? '', req.description ?? ''],
      });
    if (
      req.pinnedCommentId &&
      !(await net.live_comments.findOne({ _id: req.pinnedCommentId, liveId, deletedAt: null }))
    )
      throw notFound('Comment');
    const { allow, ...rest } = req;
    const set: Record<string, unknown> = Object.fromEntries(
      Object.entries(rest).filter(([, v]) => v !== undefined),
    );
    for (const [k, v] of Object.entries(allow ?? {})) if (v !== undefined) set[`allow.${k}`] = v;
    if (Object.keys(set).length) {
      await net.live_sessions.updateOne({ _id: live._id }, { $set: set } as never);
      await this.tellStatus(net, liveId);
    }
    return this.view(ctx, liveId);
  }

  async end(ctx: TenantContext, liveId: string): Promise<LiveSummary | null> {
    const { net } = await this.asHost(ctx, liveId);
    await this.finish(net, liveId, 'host');
    const done = await net.live_sessions.findOne({ _id: liveId });
    return done ? this.toSummary(done) : null;
  }

  /**
   * Ends it once, whoever asks: the host, a limit, the sweep or the Console. A broadcast that
   * never went on air leaves nothing behind.
   */
  async finish(net: ScopedDb, liveId: string, reason: LiveEndReason): Promise<boolean> {
    const live = await net.live_sessions.findOne({ _id: liveId });
    if (!live || live.state === 'ended') return false;
    if (live.state === 'starting') {
      const gone = await net.live_sessions.deleteMany({ _id: liveId, state: 'starting' });
      if (!gone.deletedCount) return this.finish(net, liveId, reason);
      await this.dropCover(live);
      await this.closeRoom(live);
      return true;
    }
    await Promise.all([...this.beforeEnd].map((fn) => fn(liveId).catch(() => undefined)));
    const now = new Date();
    const s = await this.settings.get();
    const r = await net.live_sessions.updateOne({ _id: liveId, state: 'live' }, {
      $set: {
        state: 'ended',
        endedAt: now,
        endReason: reason,
        viewers: 0,
        hostAwayAt: null,
        eraseCommentsAt: new Date(now.getTime() + s.keepCommentsDays * 86_400_000),
      },
      $unset: { open: '' },
    } as never);
    if (!r.modifiedCount) return false;
    await this.tellStatus(net, liveId);
    this.realtime.leaveLive(live.tenantId, liveId);
    await this.closeRoom(live);
    await this.redis.del(thumbKey(liveId)).catch(() => undefined);
    // Everyone still there watched until now.
    await this.db.raw
      .collection('live_viewers')
      .updateMany({ tenantId: live.tenantId, liveId, online: true }, [
        {
          $set: {
            watchMs: { $add: ['$watchMs', { $subtract: [now, { $ifNull: ['$since', now] }] }] },
            online: false,
            conns: [],
            since: null,
            lastAt: now,
          },
        },
      ]);
    const [watch, commenters, newFollowers] = await Promise.all([
      net.live_viewers
        .aggregate<{ n: number; ms: number }>([
          { $match: { liveId, joins: { $gt: 0 } } },
          { $group: { _id: null, n: { $sum: 1 }, ms: { $sum: '$watchMs' } } },
        ])
        .toArray(),
      net.live_comments
        .aggregate<{ n: number }>([
          { $match: { liveId, userId: { $ne: live.hostId } } },
          { $group: { _id: '$userId' } },
          { $count: 'n' },
        ])
        .toArray(),
      net.network_follows.countDocuments({
        targetType: 'user',
        targetId: live.hostId,
        createdAt: { $gte: live.startedAt!, $lte: now },
      }),
    ]);
    await net.live_sessions.updateOne(
      { _id: liveId },
      {
        $set: {
          totals: {
            uniqueViewers: watch[0]?.n ?? 0,
            watchSeconds: Math.round((watch[0]?.ms ?? 0) / 1000),
            commenters: commenters[0]?.n ?? 0,
            newFollowers,
          },
        },
      },
    );
    for (const id of [live.hostId, ...(await this.circle(net, live))])
      this.realtime.toUser(live.tenantId, id, 'live:feed', { liveId });
    return true;
  }

  private async closeRoom(live: LiveSessionDoc) {
    const lk = await this.media().catch(() => null);
    await lk
      ?.deleteRoom(live.room)
      .catch((e) => this.log.warn(`room of ${live._id} not closed: ${String(e)}`));
  }

  async viewers(ctx: TenantContext, liveId: string): Promise<{ viewers: LiveViewer[] }> {
    const { net, live, isHost } = await this.access(ctx, liveId);
    if (!isHost && (!live.allow.audienceList || live.state !== 'live'))
      throw forbidden('The host doesn’t share who is watching');
    const rows = await net.live_viewers
      .find(isHost ? { liveId } : { liveId, online: true, removed: false }, {
        sort: { online: -1, lastAt: -1 },
        limit: 500,
      })
      .toArray();
    const hidden = await this.network.hiddenFor(ctx.userId);
    const people = new Map(
      (
        await net.network_profiles.find({ userId: { $in: rows.map((r) => r.userId) } }).toArray()
      ).map((p) => [p.userId, p]),
    );
    return {
      viewers: rows.flatMap((r) => {
        const p = people.get(r.userId);
        if (!p || (!isHost && hidden.has(r.userId))) return [];
        return [
          {
            person: toPerson(p),
            online: r.online,
            joinedAt: r.firstAt.toISOString(),
            mutedUntil: isHost ? mutedOut(r.mutedUntil) : null,
            removed: r.removed,
          },
        ];
      }),
    };
  }

  async viewerAction(ctx: TenantContext, liveId: string, userId: string, body: unknown) {
    const { net, live } = await this.asHostOnAir(ctx, liveId);
    const req = parse(LiveViewerActionSchema, body);
    if (userId === live.hostId) throw new AppError('VALIDATION_FAILED', 'That’s you');
    await this.network.requireProfile(userId);
    // Only people who were here: watching, or in the comments.
    if (
      !(await net.live_viewers.findOne({ liveId, userId })) &&
      !(await net.live_comments.findOne({ liveId, userId }))
    )
      throw notFound('Viewer');
    const now = new Date();
    const mutedUntil =
      req.action === 'mute'
        ? req.minutes
          ? new Date(now.getTime() + req.minutes * 60_000)
          : FOREVER
        : null;
    const set: Partial<LiveViewerDoc> =
      req.action === 'mute' || req.action === 'unmute'
        ? { mutedUntil }
        : { removed: req.action !== 'let_back' };
    await net.live_viewers.updateOne(
      { liveId, userId },
      { $set: set, $setOnInsert: this.newViewer(now, set) } as never,
      { upsert: true },
    );
    if (req.action === 'block') await this.network.block(ctx, userId);
    if (set.removed) await this.putOut(net, live, userId);
    else if (req.action !== 'let_back')
      this.realtime.toUser(live.tenantId, userId, 'live:you', {
        liveId,
        what: mutedUntil ? 'muted' : 'unmuted',
        mutedUntil: mutedOut(mutedUntil),
      });
    return this.viewers(ctx, liveId);
  }

  private newViewer(now: Date, except: object = {}) {
    const all = {
      conns: [],
      online: false,
      since: null,
      watchMs: 0,
      joins: 0,
      firstAt: now,
      lastAt: now,
      removed: false,
      mutedUntil: null,
    };
    return Object.fromEntries(Object.entries(all).filter(([k]) => !(k in except)));
  }

  /** Off the video and off the comments, on every device. */
  private async putOut(net: ScopedDb, live: LiveSessionDoc, userId: string) {
    this.realtime.toUser(live.tenantId, userId, 'live:you', {
      liveId: live._id,
      what: 'removed',
      mutedUntil: null,
    });
    this.realtime.leaveLive(live.tenantId, live._id, userId);
    try {
      const lk = await this.requireMedia();
      for (const p of await lk.participants(live.room))
        if (p.identity !== live.hostId && viewerOf(p.identity) === userId)
          await lk.removeParticipant(live.room, p.identity);
    } catch (e) {
      // The sweep tries again.
      this.log.warn(`viewer not removed from ${live._id}: ${String(e)}`);
    }
    await this.gone(net, live._id, userId, null);
    this.countSoon(net, live._id);
  }

  // ─── who is there ─────────────────────────────────────────────────────────

  private async came(net: ScopedDb, liveId: string, userId: string, sid: string) {
    const now = new Date();
    const r = await net.live_viewers.updateOne({ liveId, userId, conns: { $ne: sid } }, {
      $push: { conns: sid },
      $inc: { joins: 1 },
      $set: { lastAt: now },
    } as never);
    if (!r.matchedCount)
      await net.live_viewers
        .updateOne(
          { liveId, userId },
          {
            $setOnInsert: {
              ...this.newViewer(now),
              conns: [sid],
              joins: 1,
            },
          } as never,
          { upsert: true },
        )
        .catch((e: unknown) => {
          if (!(e instanceof MongoServerError && e.code === 11000)) throw e;
        });
    await net.live_viewers.updateOne(
      { liveId, userId, online: false },
      { $set: { online: true, since: now } },
    );
  }

  /** `sid` null: all their connections. */
  private async gone(net: ScopedDb, liveId: string, userId: string, sid: string | null) {
    await net.live_viewers.updateOne(
      { liveId, userId },
      (sid ? { $pull: { conns: sid } } : { $set: { conns: [] } }) as never,
    );
    const now = new Date();
    const row = await net.live_viewers.findOne({ liveId, userId, online: true });
    if (!row || row.conns.length) return;
    await net.live_viewers.updateOne(
      { _id: row._id, online: true, conns: { $size: 0 } } as never,
      {
        $set: { online: false, since: null, lastAt: now },
        $inc: { watchMs: Math.max(0, now.getTime() - (row.since ?? now).getTime()) },
      } as never,
    );
  }

  /** The number everyone sees, at most once a second however many come and go. */
  private countSoon(net: ScopedDb, liveId: string) {
    if (this.countTimers.has(liveId)) return;
    const t = setTimeout(() => {
      this.countTimers.delete(liveId);
      void this.count(net, liveId).catch((e) => this.log.warn(`count ${liveId}: ${String(e)}`));
    }, VIEWERS_EMIT_MS);
    t.unref();
    this.countTimers.set(liveId, t);
  }

  async count(net: ScopedDb, liveId: string): Promise<void> {
    const viewers = await net.live_viewers.countDocuments({ liveId, online: true });
    const before = await net.live_sessions.findOne({ _id: liveId, state: 'live' });
    if (!before) return;
    await net.live_sessions.updateOne({ _id: liveId, state: 'live' }, {
      $set: { viewers },
      $max: { peakViewers: viewers },
    } as never);
    if (before.viewers !== viewers)
      this.realtime.toLive(before.tenantId, liveId, 'live:viewers', { liveId, viewers });
  }

  /** A verified webhook of the media server about one of our rooms. */
  async onRoomEvent(e: LiveKitWebhookEvent): Promise<void> {
    const who = e.participant;
    if (!who?.sid || !['participant_joined', 'participant_left'].includes(e.event)) return;
    const net = await this.network.net();
    const live = await net.live_sessions.findOne({ room: e.room!.name });
    if (!live || live.state === 'ended') return;
    const joined = e.event === 'participant_joined';
    if (who.identity === live.hostId) {
      if (live.state === 'live')
        await this.hostSeen(net, live, joined || (await this.hostIn(live)));
      return;
    }
    const userId = viewerOf(who.identity);
    if (!joined) await this.gone(net, live._id, userId, who.sid);
    else {
      const row = await net.live_viewers.findOne({ liveId: live._id, userId });
      // An old ticket still opens the door for a few minutes after being removed.
      if (row?.removed) return this.putOut(net, live, userId);
      await this.came(net, live._id, userId, who.sid);
    }
    this.countSoon(net, live._id);
  }

  /** Opening it on another device replaces the first connection: one leaves, one stays. */
  private async hostIn(live: LiveSessionDoc): Promise<boolean> {
    const lk = await this.media();
    if (!lk) return true;
    return lk
      .listParticipants(live.room)
      .then((ids) => ids.includes(live.hostId))
      .catch(() => true);
  }

  private async hostSeen(net: ScopedDb, live: LiveSessionDoc, here: boolean) {
    const r = await net.live_sessions.updateOne(
      here
        ? ({ _id: live._id, state: 'live', hostAwayAt: { $ne: null } } as never)
        : { _id: live._id, state: 'live', hostAwayAt: null },
      { $set: { hostAwayAt: here ? null : new Date() } },
    );
    if (r.modifiedCount) await this.tellStatus(net, live._id);
  }

  // ─── sweep ────────────────────────────────────────────────────────────────

  /** One API instance at a time. */
  private async sweepOnce() {
    if (await this.redis.set('live:sweep', '1', 'PX', SWEEP_MS - 1_000, 'NX')) await this.sweep();
  }

  async sweep(now = new Date()): Promise<void> {
    const net = await this.network.net();
    await this.eraseComments(net, now);
    const open = await net.live_sessions.find({ open: true }).toArray();
    if (!open.length) return;
    const [s, lk] = await Promise.all([this.settings.get(), this.media()]);
    for (const live of open)
      try {
        await this.sweepOneLive(net, live, s, lk, now);
      } catch (e) {
        this.log.warn(`sweep of ${live._id}: ${String(e)}`);
      }
  }

  private async sweepOneLive(
    net: ScopedDb,
    live: LiveSessionDoc,
    s: LiveSettings,
    lk: LiveKitClient | null,
    now: Date,
  ) {
    if (live.state === 'starting') {
      if (now.getTime() - live.createdAt.getTime() > LIVE_STARTING_MINUTES * 60_000)
        await this.finish(net, live._id, 'host_lost');
      return;
    }
    if (live.endsAt && live.endsAt <= now)
      return void (await this.finish(net, live._id, 'time_limit'));
    const host = await this.network.profileOf(live.hostId);
    if (!host || host.suspendedAt) return void (await this.finish(net, live._id, 'moderator'));
    if (!lk) return;
    // Not reachable: nobody is counted out and nothing ends because of us.
    const there = await lk.participants(live.room);
    const here = there.some((p) => p.identity === live.hostId);
    if (
      !here &&
      live.hostAwayAt &&
      now.getTime() - live.hostAwayAt.getTime() > s.hostGraceSeconds * 1000
    )
      return void (await this.finish(net, live._id, 'host_lost'));
    await this.hostSeen(net, live, here);

    const conns = new Map<string, string[]>();
    for (const p of there)
      if (p.identity !== live.hostId)
        conns.set(viewerOf(p.identity), [...(conns.get(viewerOf(p.identity)) ?? []), p.sid]);
    const [rows, hidden] = await Promise.all([
      net.live_viewers
        .find({ liveId: live._id, $or: [{ online: true }, { userId: { $in: [...conns.keys()] } }] })
        .toArray(),
      this.network.hiddenFor(live.hostId),
    ]);
    const row = new Map(rows.map((r) => [r.userId, r]));
    for (const [userId, sids] of conns) {
      if (row.get(userId)?.removed || hidden.has(userId)) {
        await this.putOut(net, live, userId);
        continue;
      }
      for (const sid of sids)
        if (!row.get(userId)?.conns.includes(sid) || !row.get(userId)?.online)
          await this.came(net, live._id, userId, sid);
      for (const sid of row.get(userId)?.conns ?? [])
        if (!sids.includes(sid)) await this.gone(net, live._id, userId, sid);
    }
    for (const r of rows)
      if (r.online && !conns.has(r.userId)) await this.gone(net, live._id, r.userId, null);
    await this.count(net, live._id);
  }

  private async eraseComments(net: ScopedDb, now: Date) {
    for (const l of await net.live_sessions
      .find({ eraseCommentsAt: { $lte: now, $gt: new Date(0) } }, { limit: 20 })
      .toArray()) {
      await net.live_comments.deleteMany({ liveId: l._id });
      await net.live_sessions.updateOne({ _id: l._id }, {
        $unset: { eraseCommentsAt: '' },
        $set: { pinnedCommentId: null },
      } as never);
    }
  }

  // ─── pictures ─────────────────────────────────────────────────────────────

  async setThumb(ctx: TenantContext, liveId: string, data: Buffer): Promise<void> {
    const { net } = await this.asHostOnAir(ctx, liveId);
    if (!data.length || data.length > LIVE_THUMB_MAX_BYTES || !sniffImage(data))
      throw new AppError('VALIDATION_FAILED', 'Send a small PNG, JPEG or WebP picture');
    await this.redis.set(thumbKey(liveId), data, 'EX', THUMB_TTL_SECONDS);
    await net.live_sessions.updateOne({ _id: liveId }, { $set: { thumbAt: new Date() } });
  }

  /** The newest moment while live, else the cover. */
  async picture(ctx: TenantContext, liveId: string, which: 'thumb' | 'cover') {
    const { live } = await this.access(ctx, liveId);
    if (which === 'thumb') {
      const b = await this.redis.getBuffer(thumbKey(liveId));
      if (!b) throw notFound('Picture');
      return { data: b, type: sniffImage(b) ?? 'image/jpeg' };
    }
    if (!live.coverKey) throw notFound('Picture');
    const chunks: Buffer[] = [];
    for await (const c of this.storage.get(live.coverKey) as AsyncIterable<Buffer>) chunks.push(c);
    const data = Buffer.concat(chunks);
    return { data, type: sniffImage(data) ?? 'image/jpeg' };
  }

  async setCover(ctx: TenantContext, liveId: string, data: Buffer): Promise<LiveView> {
    const { net, live } = await this.asHostOnAir(ctx, liveId);
    const contentType = sniffImage(data);
    if (!contentType || data.length > LIVE_COVER_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'Use a PNG, JPEG or WebP picture up to 600 KB');
    const name = `${live._id}-${randomBytes(4).toString('hex')}`;
    const key =
      this.storage.primary === 'disk'
        ? `fs:${live.tenantId}/VibeLive/${name}`
        : `${live.tenantId}/vibelive/${name}`;
    await this.storage.put(key, Readable.from(data), { tenantId: live.tenantId, contentType });
    await net.live_sessions.updateOne({ _id: liveId }, { $set: { coverKey: key } });
    await this.dropCover(live);
    return this.view(ctx, liveId);
  }

  private async dropCover(live: LiveSessionDoc) {
    if (live.coverKey) await this.storage.delete(live.coverKey).catch(() => undefined);
  }

  // ─── afterwards ───────────────────────────────────────────────────────────

  private toSummary(l: LiveSessionDoc): LiveSummary {
    const end = l.endedAt ?? new Date();
    const start = l.startedAt ?? l.createdAt;
    const unique = l.totals?.uniqueViewers ?? 0;
    return {
      liveId: l._id,
      title: l.title,
      category: l.category,
      audience: l.audience,
      hasCover: !!l.coverKey,
      startedAt: start.toISOString(),
      endedAt: l.endedAt?.toISOString() ?? null,
      endReason: l.endReason,
      durationSeconds: Math.round((end.getTime() - start.getTime()) / 1000),
      uniqueViewers: unique,
      peakViewers: l.peakViewers,
      watchSeconds: l.totals?.watchSeconds ?? 0,
      averageWatchSeconds: unique ? Math.round((l.totals?.watchSeconds ?? 0) / unique) : 0,
      comments: l.comments,
      commenters: l.totals?.commenters ?? 0,
      reactions: l.reactions,
      reactionTotal: Object.values(l.reactions).reduce((a, b) => a + (b ?? 0), 0),
      newFollowers: l.totals?.newFollowers ?? 0,
    };
  }

  async summary(ctx: TenantContext, liveId: string): Promise<LiveSummary> {
    const { live } = await this.asHost(ctx, liveId);
    if (live.state !== 'ended') throw new AppError('CONFLICT', 'This broadcast is still on');
    return this.toSummary(live);
  }

  async mine(ctx: TenantContext, before?: string): Promise<LiveMinePage> {
    const net = await this.network.assertNetwork(ctx);
    const at = before ? new Date(before) : null;
    const rows = await net.live_sessions
      .find(
        {
          hostId: ctx.userId,
          state: 'ended',
          ...(at && !Number.isNaN(at.getTime()) ? { startedAt: { $lt: at } } : {}),
        },
        { sort: { startedAt: -1 }, limit: 21 },
      )
      .toArray();
    return {
      items: rows.slice(0, 20).map((r) => this.toSummary(r)),
      next: rows.length > 20 ? rows[19]!.startedAt!.toISOString() : null,
    };
  }

  /** From the host's history, with its comments and who watched. */
  async remove(ctx: TenantContext, liveId: string): Promise<void> {
    const { net, live } = await this.asHost(ctx, liveId);
    if (live.state !== 'ended') throw new AppError('CONFLICT', 'End the broadcast first');
    await this.erase(net, live);
  }
  private async erase(net: ScopedDb, live: LiveSessionDoc) {
    await this.dropCover(live);
    await net.live_comments.deleteMany({ liveId: live._id });
    await net.live_viewers.deleteMany({ liveId: live._id });
    await net.live_sessions.deleteMany({ _id: live._id });
  }

  /** The account is being erased for good (docs/account-management.md). */
  async forget(userId: string): Promise<void> {
    const net = await this.network.net();
    for (const l of await net.live_sessions.find({ hostId: userId }).toArray()) {
      if (l.state !== 'ended') await this.finish(net, l._id, 'moderator');
      await this.erase(net, l);
    }
  }

  /** Reports (docs/network.md → Moderation): the broadcast as the reporter may see it. */
  async visibleTo(ctx: TenantContext, liveId: string): Promise<LiveSessionDoc> {
    return (await this.access(ctx, liveId)).live;
  }
}
