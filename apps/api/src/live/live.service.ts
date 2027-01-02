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
  LIVE_DOOR_AUDIENCES,
  LIVE_PICTURE_MAX_BYTES,
  LIVE_STARTING_MINUTES,
  LIVE_THUMB_MAX_BYTES,
  LiveListQuerySchema,
  LiveViewerActionSchema,
  UpdateLiveSchema,
  liveAlertWanted,
  liveQualitiesUpTo,
  type LiveComment,
  type LiveDoor,
  type LiveListName,
  type LiveReactionCounts,
  type LiveEndReason,
  type LiveJoin,
  type LiveMe,
  type LiveModRight,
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
import { PanelAccess } from '../panel-network/panel-access.js';
import { AppError, forbidden, notFound, parse } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type {
  LiveCommentDoc,
  LivePictureDoc,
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
import { NO_EXTRAS, extrasOf, meOf, rightsOf, type StatusExtras } from './live-present.js';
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
/** The server recorder joins the room too; it is nobody. */
const isRecorder = (identity: string) => identity.startsWith('EG_');
/** A guest who dropped has this long to come back to their place on screen. */
const GUEST_GRACE_MS = 30_000;
const STATUS_EVERY_MS = 700;
const NOBODY: LiveMe = {
  rights: [],
  cohost: false,
  guest: 'none',
  spotlightSeconds: null,
  poll: null,
  battle: null,
  consentAsked: false,
  registerFor: null,
};
export const mutedOut = (d: Date | null | undefined): string | 'forever' | null =>
  !d || d <= new Date() ? null : d >= FOREVER ? 'forever' : d.toISOString();

/** Not those who only knocked. */
const WAS_HERE = {
  $or: [{ joins: { $gt: 0 } }, { removed: true }, { door: { $exists: false } }],
};
export const countReacts = (r: Record<string, string> | undefined): LiveReactionCounts => {
  const n: LiveReactionCounts = {};
  for (const k of Object.values(r ?? {})) n[k] = (n[k] ?? 0) + 1;
  return n;
};

/** What decides whether somebody may watch. */
export interface Eyes {
  userId: string;
  connected: Set<string>;
  following: Set<string>;
  hidden: Set<string>;
  groups: Set<string>;
  homeTenantId: string | null;
  /** A member of MADP's panels: sees the broadcasts of the hosts MADP names, and only those. */
  panel: boolean;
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
  private readonly statusTimers = new Map<string, NodeJS.Timeout>();
  /** What the other VibeLive services do at these moments (they depend on this one). */
  readonly hooks: {
    /** May this broadcast belong to that plan or room, and what comes with it? */
    plan?(
      net: ScopedDb,
      userId: string,
      req: { eventId: string | null; roomId: string | null },
    ): Promise<Partial<LiveSessionDoc>>;
    started?(net: ScopedDb, l: LiveSessionDoc): Promise<string[]>;
    ended?(net: ScopedDb, l: LiveSessionDoc): Promise<void>;
    /** Every few seconds while on air: timers of polls, battles and spotlights. */
    tick?(net: ScopedDb, liveId: string, now: Date): Promise<void>;
    offStage?(net: ScopedDb, l: LiveSessionDoc, userId: string): Promise<void>;
    sweep?(net: ScopedDb, now: Date): Promise<void>;
    erase?(net: ScopedDb, l: LiveSessionDoc): Promise<void>;
    forget?(net: ScopedDb, userId: string): Promise<void>;
    recorder?(): Promise<boolean>;
  } = {};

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
    private readonly panel: PanelAccess,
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
    for (const t of [...this.countTimers.values(), ...this.statusTimers.values()]) clearTimeout(t);
  }

  onBeforeEnd(fn: (liveId: string) => Promise<void>) {
    this.beforeEnd.add(fn);
  }

  // ─── who may do what ──────────────────────────────────────────────────────

  /** For updates of many rows; always give the tenant. */
  get raw() {
    return this.db.raw;
  }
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
  async enterSection(ctx: TenantContext) {
    const net = await this.network.assertNetwork(ctx);
    const me = await this.network.requireProfile(ctx.userId);
    if (!(await this.allowed(ctx, me, 'live.hub')))
      throw forbidden('Vibe Live is switched off for your account');
    this.graceMs = (await this.settings.get()).hostGraceSeconds * 1000;
    return { net, me };
  }

  async eyes(net: ScopedDb, me: NetworkProfileDoc): Promise<Eyes> {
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
      panel: !!me.panel,
    };
  }

  /** The same rule for broadcasts, planned ones, rooms and replays. */
  mayWatch(
    l: Pick<LiveSessionDoc, 'hostId' | 'audience' | 'groupId' | 'invitedUserIds' | 'homeTenantId'>,
    host: NetworkProfileDoc | undefined,
    e: Eyes,
  ): boolean {
    if (l.hostId === e.userId) return true;
    if (!host || e.hidden.has(l.hostId)) return false;
    // The hosts MADP names broadcast to members of its panels, everybody else to everybody else.
    if (e.panel !== !!host.panel) return false;
    // Asked by the host: a guest, a moderator, or invited to a private one.
    if (l.invitedUserIds.includes(e.userId)) return true;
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
      default:
        return false;
    }
  }

  /** Not for them, but the host lets people like them see its title and ask. */
  mayKnock(l: LiveSessionDoc, host: NetworkProfileDoc | undefined, e: Eyes): boolean {
    return (
      l.state === 'live' &&
      !!host &&
      !host.suspendedAt &&
      e.panel === !!host.panel &&
      l.allow.watchRequests === true &&
      (LIVE_DOOR_AUDIENCES as readonly string[]).includes(l.audience) &&
      !e.hidden.has(l.hostId) &&
      !this.mayWatch(l, host, e)
    );
  }
  toDoor(l: LiveSessionDoc, host: NetworkProfileDoc, mine: LiveViewerDoc | null): LiveDoor {
    const state = mine?.door;
    return {
      liveId: l._id,
      host: toPerson(host),
      title: l.title,
      category: l.category,
      startedAt: l.startedAt!.toISOString(),
      state: state === 'asked' || state === 'declined' ? state : 'none',
    };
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
    return { net, me, live, host, isHost, mine, rights: rightsOf(live, ctx.userId) };
  }
  /** On air, and this person may manage that part of it. */
  async managing(ctx: TenantContext, liveId: string, right: LiveModRight) {
    const a = await this.access(ctx, liveId);
    if (!a.rights.includes(right)) throw forbidden('The host didn’t give you this');
    if (a.live.state === 'ended') throw new AppError('CONFLICT', 'This broadcast has ended');
    return a;
  }
  /** On air, for the host and co-hosts. */
  async running(ctx: TenantContext, liveId: string) {
    const a = await this.access(ctx, liveId);
    if (!a.isHost && !a.live.stage.some((s) => s.userId === ctx.userId && s.cohost))
      throw forbidden('Only the host can do this');
    if (a.live.state !== 'live') throw new AppError('CONFLICT', 'This broadcast isn’t on air');
    return a;
  }

  async asHost(ctx: TenantContext, liveId: string) {
    const net = await this.network.assertNetwork(ctx);
    const live = await net.live_sessions.findOne({ _id: liveId, hostId: ctx.userId });
    if (!live) throw notFound('Broadcast');
    return { net, live };
  }
  async asHostOnAir(ctx: TenantContext, liveId: string) {
    const r = await this.asHost(ctx, liveId);
    if (r.live.state === 'ended') throw new AppError('CONFLICT', 'This broadcast has ended');
    return r;
  }

  /** Media server of the Connect side, or null while calls aren't set up. */
  async media(): Promise<LiveKitClient | null> {
    return (await this.calls.sfu(await this.tenantId()))?.client ?? null;
  }
  async requireMedia(): Promise<LiveKitClient> {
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

  async audiencesFor(ctx: TenantContext, me: NetworkProfileDoc, s: LiveSettings) {
    const pub = s.publicAllowed && (await this.allowed(ctx, me, 'live.public'));
    return LIVE_AUDIENCE_IDS.filter(
      (a) => (a !== 'public' || pub) && (a !== 'colleagues' || !!me.homeTenantId),
    );
  }

  async setup(ctx: TenantContext): Promise<LiveSetup> {
    const { net, me } = await this.enterSection(ctx);
    const s = await this.settings.get();
    const [
      reason,
      audiences,
      comments,
      reactions,
      guests,
      screen,
      plans,
      record,
      open,
      last,
      memberships,
    ] = await Promise.all([
      this.refusal(ctx, net, me, s),
      this.audiencesFor(ctx, me, s),
      this.allowed(ctx, me, 'live.comments'),
      this.allowed(ctx, me, 'live.reactions'),
      this.allowed(ctx, me, 'live.guests'),
      this.allowed(ctx, me, 'live.screen'),
      this.allowed(ctx, me, 'live.schedule'),
      this.mayRecord(ctx, me, s),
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
      maxGuests: guests ? s.maxGuests : 0,
      screenShare: s.screenShare && screen,
      scheduling: s.scheduling && plans,
      rooms: s.rooms && plans,
      recording: record,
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

  async mayRecord(ctx: TenantContext, me: NetworkProfileDoc, s: LiveSettings): Promise<boolean> {
    return (
      s.recording &&
      !!(await this.hooks.recorder?.()) &&
      (await this.allowed(ctx, me, 'live.record'))
    );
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
    const plan = await this.hooks.plan?.(net, ctx.userId, req);
    const maxGuests = (await this.allowed(ctx, me, 'live.guests')) ? s.maxGuests : 0;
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
        moderators: [],
        maxGuests,
        stage: [],
        layout: 'auto',
        focusUserId: null,
        questionId: null,
        pollId: null,
        battle: null,
        recording: null,
        eventId: null,
        roomId: null,
        registeredOnly: false,
        questions: 0,
        timeline: [],
        battles: [],
        ...plan,
        // The host of a planned broadcast may still change who it is for.
        invitedUserIds: [...new Set([...invited, ...(plan?.invitedUserIds ?? [])])],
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

  async assertGroup(net: ScopedDb, userId: string, groupId: string) {
    const [m, c] = await Promise.all([
      net.conversation_members.findOne({ conversationId: groupId, userId }),
      net.conversations.findOne({ ...GROUPS, _id: groupId } as never),
    ]);
    if (!m || !c) throw notFound('Group');
  }

  /** Only people the host already has something to do with can be invited, never strangers. */
  async invitable(net: ScopedDb, hostId: string, ids: string[]): Promise<string[]> {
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
    const near = await this.panel.besides(hostId, ok);
    if (near.length !== want.length || !near.length)
      throw new AppError(
        'VALIDATION_FAILED',
        'You can invite your connections, followers and colleagues',
      );
    return near;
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
    const me = await this.network.requireProfile(ctx.userId);
    const screen =
      (await this.settings.get()).screenShare && (await this.allowed(ctx, me, 'live.screen'));
    const t = await lk.token({
      identity: live.hostId,
      ttlSeconds: TOKEN_SECONDS,
      grant: {
        room: live.room,
        roomJoin: true,
        canPublish: true,
        // Hears and sees the guests; viewers send nothing.
        canSubscribe: true,
        canPublishData: false,
        canPublishSources: [
          'camera',
          'microphone',
          ...(screen ? (['screen_share', 'screen_share_audio'] as const) : []),
        ],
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
  async circle(
    net: ScopedDb,
    l: Pick<
      LiveSessionDoc,
      'tenantId' | 'hostId' | 'audience' | 'groupId' | 'invitedUserIds' | 'homeTenantId'
    >,
  ): Promise<string[]> {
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
    const [circle, host, planned] = await Promise.all([
      this.circle(net, l),
      this.network.requireProfile(l.hostId),
      // Registered for it, or following the room.
      this.hooks.started?.(net, l),
    ]);
    const asked = new Set([
      ...(planned ?? []),
      ...(l.audience === 'private' ? circle : []),
      ...l.invitedUserIds,
    ]);
    const people = await this.wantToKnow(net, l, host, circle, asked);
    for (const id of [l.hostId, ...people])
      this.realtime.toUser(l.tenantId, id, 'live:feed', { liveId: l._id });
    await this.tellLiveStart(l, host, people, l.audience === 'private');
  }

  /** People the host asked while on air. */
  async tellLiveInvite(l: LiveSessionDoc, to: string[]) {
    await this.tellLiveStart(l, await this.network.requireProfile(l.hostId), to, true);
    for (const id of to) this.realtime.toUser(l.tenantId, id, 'live:feed', { liveId: l._id });
  }
  private async tellLiveStart(
    l: LiveSessionDoc,
    host: NetworkProfileDoc,
    to: string[],
    invited: boolean,
  ) {
    const kind = invited ? 'live_invite' : 'live_started';
    await this.notifications.notifyEvent(l.tenantId, to, {
      kind,
      key: `live:${l._id}`,
      actorId: l.hostId,
      actorName: host.displayName,
      actorAvatarUrl: host.avatarUrl ?? null,
      liveId: l._id,
      preview: l.title,
      push: {
        title: invited ? `🔴 ${host.displayName} invited you` : `🔴 ${host.displayName} is live`,
        body: l.title,
        data: { type: 'network', kind, liveId: l._id, actorId: l.hostId },
      },
    });
  }

  /**
   * Everyone who should hear that this broadcast started: the people the host knows, for a public
   * one also colleagues and whoever asked to hear about it, each by their own choice (Explore →
   * My choices, and the bell of one broadcaster).
   */
  private async wantToKnow(
    net: ScopedDb,
    l: LiveSessionDoc,
    host: NetworkProfileDoc,
    circle: string[],
    asked: ReadonlySet<string>,
  ): Promise<string[]> {
    const open = l.audience === 'public' && !host.privacy.privateAccount;
    const known = new Set([...circle, ...asked]);
    if (open && l.homeTenantId)
      for (const p of await net.network_profiles
        .find(
          { homeTenantId: l.homeTenantId, colleaguesOnly: { $ne: true } },
          { projection: { userId: 1 }, limit: ANNOUNCE_MAX },
        )
        .toArray())
        known.add(p.userId);
    const rows = await net.live_creators
      .find(
        {
          $or: [
            { userId: { $in: [...known] } },
            ...(open ? [{ 'prefs.alerts': 'everyone' }, { [`bells.${l.hostId}`]: 'on' }] : []),
          ],
        } as never,
        { limit: 2 * ANNOUNCE_MAX },
      )
      .toArray();
    const choice = new Map(rows.map((r) => [r.userId, r]));
    const hidden = await this.network.hiddenFor(l.hostId);
    const want = [...new Set([...known, ...choice.keys()])].filter((id) => {
      if (id === l.hostId || hidden.has(id)) return false;
      const c = choice.get(id);
      return liveAlertWanted(
        { alerts: c?.prefs?.alerts ?? 'known', bell: c?.bells?.[l.hostId] ?? 'default' },
        { known: known.has(id), asked: asked.has(id) },
      );
    });
    const near = await this.panel.besides(l.hostId, want);
    return [...(await this.entitlements.withFeature(l.tenantId, near, 'live.hub'))].slice(
      0,
      ANNOUNCE_MAX,
    );
  }

  /** Tells people about a broadcast, a plan, a room or a replay: `about._id` is what opens. */
  async notify(
    about: { tenantId: string; _id: string; title: string },
    to: string[],
    from: string,
    kind:
      | 'live_guest_invite'
      | 'live_guest_request'
      | 'live_moderator'
      | 'live_watch_request'
      | 'live_watch_accepted'
      | 'live_event'
      | 'live_reminder'
      | 'live_replay',
    text: string,
  ) {
    if (!to.length) return;
    const p = await this.network.requireProfile(from);
    await this.notifications.notifyEvent(about.tenantId, to, {
      kind,
      // One line for each person and broadcast, however often it is asked.
      key: `${kind}:${about._id}:${from}`,
      actorId: from,
      actorName: p.displayName,
      actorAvatarUrl: p.avatarUrl ?? null,
      liveId: about._id,
      preview: about.title,
      push: {
        title: p.displayName,
        body: `${text}: ${about.title}`,
        data: { type: 'network', kind, liveId: about._id, actorId: from },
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
    if (!rows.length) return { items: [], total: 0, doors: [] };
    const [hosts, eyes, been] = await Promise.all([
      net.network_profiles.find({ userId: { $in: rows.map((r) => r.hostId) } }).toArray(),
      this.eyes(net, me),
      net.live_viewers
        .find({ userId: ctx.userId, liveId: { $in: rows.map((r) => r._id) } })
        .toArray(),
    ]);
    const host = new Map(hosts.map((h) => [h.userId, h]));
    const mine = new Map(been.map((r) => [r.liveId, r]));
    const out = new Set(been.filter((r) => r.removed).map((r) => r.liveId));
    const seen = rows.filter((r) => !out.has(r._id) && this.mayWatch(r, host.get(r.hostId), eyes));
    const words = q.q.toLowerCase().split(/\s+/).filter(Boolean);
    const known = (l: LiveSessionDoc) =>
      Number(eyes.following.has(l.hostId) || eyes.connected.has(l.hostId));
    const matches = (l: LiveSessionDoc) => {
      if (q.category && l.category !== q.category) return false;
      const h = host.get(l.hostId)!;
      const hay = `${l.title} ${l.description} ${h.displayName} ${h.handle}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    };
    const items = seen
      .filter(matches)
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
        this.card(l, host.get(l.hostId)!, ctx.userId, rel.get(l.hostId) ?? null),
      ),
      total: seen.length,
      doors: rows
        .filter((l) => !out.has(l._id) && this.mayKnock(l, host.get(l.hostId), eyes) && matches(l))
        .slice(0, 30)
        .map((l) => this.toDoor(l, host.get(l.hostId)!, mine.get(l._id) ?? null)),
    };
  }

  /** On a live card: without what only matters inside. */
  card(l: LiveSessionDoc, host: NetworkProfileDoc, meId: string, rel: Relationship | null) {
    return this.toView(l, host, meId, rel, null, NO_EXTRAS, [], NOBODY, {
      screen: false,
      record: false,
    });
  }

  async view(ctx: TenantContext, liveId: string): Promise<LiveView> {
    const { net, me, live, host, isHost, mine } = await this.access(ctx, liveId);
    const s = await this.settings.get();
    const [rel, extras, blocked, mineToo, screen, record, own] = await Promise.all([
      isHost ? null : this.network.relationships(ctx.userId, [host]),
      this.extras(net, live),
      net.network_blocks
        .find({ userId: ctx.userId }, { projection: { blockedUserId: 1 }, limit: 1000 })
        .toArray(),
      meOf(net, live, ctx.userId, mine),
      s.screenShare && this.allowed(ctx, me, 'live.screen'),
      isHost && this.mayRecord(ctx, me, s),
      isHost ? null : net.live_creators.findOne({ userId: ctx.userId }),
    ]);
    const view = this.toView(
      live,
      host,
      ctx.userId,
      rel?.get(host.userId) ?? null,
      mine,
      extras,
      blocked.map((b) => b.blockedUserId),
      mineToo,
      { screen, record },
    );
    return isHost ? view : { ...view, bell: own?.bells?.[live.hostId] ?? 'default' };
  }

  async join(ctx: TenantContext, liveId: string): Promise<LiveJoin> {
    const { net, live, isHost, mine } = await this.access(ctx, liveId);
    if (isHost) return this.hostJoin(ctx, live);
    if (live.state !== 'live') throw new AppError('CONFLICT', 'This broadcast has ended');
    const eventId = (await meOf(net, live, ctx.userId, mine)).registerFor;
    if (eventId && !live.invitedUserIds.includes(ctx.userId))
      throw new AppError('FORBIDDEN', 'Register for this broadcast first', { eventId });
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

  /** `meId`: with that person's own reactions. */
  async toComments(net: ScopedDb, live: LiveSessionDoc, rows: LiveCommentDoc[], meId?: string) {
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
              media: r.media ?? null,
              replyTo: r.replyTo,
              reacts: countReacts(r.reacts),
              ...(meId ? { myReact: r.reacts?.[meId] ?? null } : {}),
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
  private async extras(net: ScopedDb, l: LiveSessionDoc): Promise<StatusExtras> {
    return extrasOf(net, l, await this.pinned(net, l));
  }

  private toStatus(l: LiveSessionDoc, extras: StatusExtras): LiveStatus {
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
      // Broadcasts from before these switches existed.
      allow: { ...l.allow, media: l.allow.media ?? true, watchRequests: !!l.allow.watchRequests },
      slowModeSeconds: l.slowModeSeconds,
      ...extras,
      maxGuests: l.maxGuests,
      layout: l.layout,
      focusUserId: l.focusUserId,
      moderatorIds: l.moderators.map((m) => m.userId),
    };
  }

  private toView(
    l: LiveSessionDoc,
    host: NetworkProfileDoc,
    meId: string,
    relationship: Relationship | null,
    mine: LiveViewerDoc | null,
    extras: StatusExtras,
    hiddenUserIds: string[],
    me: LiveMe,
    can: LiveView['can'],
  ): LiveView {
    const isHost = l.hostId === meId;
    return {
      ...this.toStatus(l, extras),
      graceSeconds: this.graceMs / 1000,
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
      me,
      can,
      roomId: l.roomId,
      eventId: l.eventId,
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
      this.toStatus(l, await this.extras(net, l)),
    );
  }
  /** Votes and the like: gathered, so a rush of them is one or two messages a second. */
  statusSoon(net: ScopedDb, liveId: string) {
    if (this.statusTimers.has(liveId)) return;
    const t = setTimeout(() => {
      this.statusTimers.delete(liveId);
      void this.tellStatus(net, liveId).catch((e) => this.log.warn(`status: ${String(e)}`));
    }, STATUS_EVERY_MS);
    t.unref();
    this.statusTimers.set(liveId, t);
  }
  /** Tells one person, on all their devices, what changed for them. */
  async tellMe(net: ScopedDb, liveId: string, userId: string): Promise<void> {
    const [l, mine] = await Promise.all([
      net.live_sessions.findOne({ _id: liveId }),
      net.live_viewers.findOne({ liveId, userId }),
    ]);
    if (l)
      this.realtime.toUser(l.tenantId, userId, 'live:you', {
        liveId,
        what: 'me',
        mutedUntil: mutedOut(mine?.mutedUntil),
        me: await meOf(net, l, userId, mine),
      });
  }
  /** The host, co-hosts and moderators: a list they manage changed. */
  tellLists(l: LiveSessionDoc, list: LiveListName) {
    if (list === 'questions')
      return this.realtime.toLive(l.tenantId, l._id, 'live:lists', { liveId: l._id, list });
    for (const id of new Set([
      l.hostId,
      ...l.moderators.map((m) => m.userId),
      ...l.stage.filter((x) => x.cohost).map((x) => x.userId),
    ]))
      this.realtime.toUser(l.tenantId, id, 'live:lists', { liveId: l._id, list });
  }

  // ─── host controls ────────────────────────────────────────────────────────

  async update(ctx: TenantContext, liveId: string, body: unknown): Promise<LiveView> {
    const req = parse(UpdateLiveSchema, body);
    // Moderators may pin; everything else is the host's.
    const { net, live } =
      Object.keys(req).join() === 'pinnedCommentId'
        ? await this.managing(ctx, liveId, 'comments')
        : await this.asHostOnAir(ctx, liveId);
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
    return done ? (await this.summaries(net, [done]))[0]! : null;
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
        stage: [],
        questionId: null,
        eraseCommentsAt: new Date(now.getTime() + s.keepCommentsDays * 86_400_000),
      },
      $unset: { open: '' },
    } as never);
    if (!r.modifiedCount) return false;
    // First, because the summary is opened the moment people hear that it ended.
    await this.addUp(net, live, now).catch((e) =>
      this.log.error(`numbers of ${liveId}: ${String(e)}`),
    );
    // Before the room closes: a recording has to be told to finish.
    await this.hooks
      .ended?.(net, live)
      .catch((e) => this.log.warn(`after ${liveId}: ${String(e)}`));
    await this.tellStatus(net, liveId);
    this.realtime.leaveLive(live.tenantId, liveId);
    await this.closeRoom(live);
    await this.redis.del(thumbKey(liveId)).catch(() => undefined);
    // "Is live" would be wrong from now on: the alert stays in the list as something that was.
    await this.notifications
      .markGameDone(live.tenantId, `live:${liveId}`, null, 'Ended')
      .catch((e) => this.log.warn(`alerts of ${liveId}: ${String(e)}`));
    for (const id of [live.hostId, ...(await this.circle(net, live))])
      this.realtime.toUser(live.tenantId, id, 'live:feed', { liveId });
    return true;
  }

  /** The final numbers of a broadcast that ended just now. */
  private async addUp(net: ScopedDb, live: LiveSessionDoc, now: Date) {
    const liveId = live._id;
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
    const [watch, commenters, newFollowers, guests, pollVoters] = await Promise.all([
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
      net.live_viewers.countDocuments({ liveId, wasGuest: true }),
      net.live_votes
        .aggregate<{ n: number }>([
          { $match: { liveId, 'choices.0': { $exists: true } } },
          { $group: { _id: '$userId' } },
          { $count: 'n' },
        ])
        .toArray(),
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
            guests,
            pollVoters: pollVoters[0]?.n ?? 0,
          },
        },
      },
    );
  }

  private async closeRoom(live: LiveSessionDoc) {
    const lk = await this.media().catch(() => null);
    await lk
      ?.deleteRoom(live.room)
      .catch((e) => this.log.warn(`room of ${live._id} not closed: ${String(e)}`));
  }

  async viewers(ctx: TenantContext, liveId: string): Promise<{ viewers: LiveViewer[] }> {
    const { net, live, isHost: own, rights } = await this.access(ctx, liveId);
    const isHost = own || rights.includes('viewers') || rights.includes('comments');
    if (!isHost && (!live.allow.audienceList || live.state !== 'live'))
      throw forbidden('The host doesn’t share who is watching');
    const rows = await net.live_viewers
      .find(
        (isHost ? { liveId, ...WAS_HERE } : { liveId, online: true, removed: false }) as never,
        {
          sort: { online: -1, lastAt: -1 },
          limit: 500,
        },
      )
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
    const req = parse(LiveViewerActionSchema, body);
    const { net, live, isHost } = await this.managing(
      ctx,
      liveId,
      req.action === 'mute' || req.action === 'unmute' ? 'comments' : 'viewers',
    );
    if (userId === ctx.userId) throw new AppError('VALIDATION_FAILED', 'That’s you');
    // Blocking is about the host's own account, and helpers can't act on each other.
    if (
      !isHost &&
      (req.action === 'block' || userId === live.hostId || rightsOf(live, userId).length)
    )
      throw forbidden('Only the host can do this');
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

  newViewer(now: Date, except: object = {}) {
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
    await this.offStage(net, live, userId);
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

  /** Leaves the screen: their own wish, the host's, or their connection is gone. */
  async offStage(net: ScopedDb, live: LiveSessionDoc, userId: string): Promise<boolean> {
    const r = await net.live_sessions.updateOne(
      { _id: live._id, 'stage.userId': userId } as never,
      { $pull: { stage: { userId } } } as never,
    );
    await net.live_sessions.updateOne(
      { _id: live._id, 'recording.refused': userId } as never,
      { $pull: { 'recording.refused': userId } } as never,
    );
    await net.live_viewers.updateOne(
      { liveId: live._id, userId },
      { $set: { guest: 'none', spotlightSeconds: null } },
    );
    if (!r.modifiedCount) return false;
    await net.live_sessions.updateOne(
      { _id: live._id, focusUserId: userId },
      { $set: { focusUserId: null, layout: 'auto' } },
    );
    await this.hooks.offStage?.(net, live, userId);
    await this.media()
      .then((lk) => lk?.removeParticipant(live.room, userId))
      .catch((e) => this.log.warn(`guest not removed from ${live._id}: ${String(e)}`));
    await this.tellStatus(net, live._id);
    await this.tellMe(net, live._id, userId);
    this.countSoon(net, live._id);
    return true;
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
  countSoon(net: ScopedDb, liveId: string) {
    if (this.countTimers.has(liveId)) return;
    const t = setTimeout(() => {
      this.countTimers.delete(liveId);
      void this.count(net, liveId).catch((e) => this.log.warn(`count ${liveId}: ${String(e)}`));
    }, VIEWERS_EMIT_MS);
    t.unref();
    this.countTimers.set(liveId, t);
  }

  async count(net: ScopedDb, liveId: string): Promise<void> {
    const before = await net.live_sessions.findOne({ _id: liveId, state: 'live' });
    if (!before) return;
    // People on screen are part of the show, not of the audience.
    const viewers = await net.live_viewers.countDocuments({
      liveId,
      online: true,
      userId: { $nin: before.stage.map((s) => s.userId) },
    });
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
    if (!live || live.state === 'ended' || isRecorder(who.identity)) return;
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
      // Seen by everyone, so only while the host has them on screen.
      if (!who.identity.includes('~') && !live.stage.some((s) => s.userId === userId))
        return void (await (await this.media())?.removeParticipant(live.room, who.identity));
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

  /** SampConnect, or live video as a whole, was switched off in the Master Console. */
  async endAll(): Promise<void> {
    const net = await this.network.net();
    for (const l of await net.live_sessions.find({ open: true }).toArray())
      await this.finish(net, l._id, 'moderator').catch((e) =>
        this.log.warn(`${l._id} not ended: ${String(e)}`),
      );
  }

  async sweep(now = new Date()): Promise<void> {
    const net = await this.network.net();
    await this.eraseComments(net, now);
    await this.hooks.sweep?.(net, now).catch((e) => this.log.warn(`plans: ${String(e)}`));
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
    await this.hooks.tick?.(net, live._id, now);
    const host = await this.network.profileOf(live.hostId);
    if (!host || host.suspendedAt) return void (await this.finish(net, live._id, 'moderator'));
    if (!lk) return;
    // Not reachable: nobody is counted out and nothing ends because of us.
    const there = (await lk.participants(live.room)).filter((p) => !isRecorder(p.identity));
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
    for (const p of there)
      if (
        p.identity !== live.hostId &&
        !p.identity.includes('~') &&
        !live.stage.some((g) => g.userId === p.identity)
      )
        await lk.removeParticipant(live.room, p.identity);
    for (const g of live.stage)
      if (
        !there.some((p) => p.identity === g.userId) &&
        now.getTime() - Math.max(g.at.getTime(), row.get(g.userId)?.lastAt.getTime() ?? 0) >
          GUEST_GRACE_MS
      )
        await this.offStage(net, live, g.userId);
    await this.count(net, live._id);
    const minute = Math.floor((now.getTime() - live.startedAt!.getTime()) / 60_000);
    if (minute >= 0 && live.timeline.length <= minute) {
      const l = await net.live_sessions.findOne({ _id: live._id }, { projection: { viewers: 1 } });
      // A minute the server missed gets the number of the next one.
      const missing = Array.from({ length: minute + 1 - live.timeline.length }, () => l!.viewers);
      await net.live_sessions.updateOne({ _id: live._id }, {
        $push: { timeline: { $each: missing } },
      } as never);
    }
  }

  private async eraseComments(net: ScopedDb, now: Date) {
    for (const l of await net.live_sessions
      .find({ eraseCommentsAt: { $lte: now, $gt: new Date(0) } }, { limit: 20 })
      .toArray()) {
      await net.live_comments.deleteMany({ liveId: l._id });
      await this.dropPictures(net, { liveId: l._id });
      await net.live_questions.deleteMany({ liveId: l._id });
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
    return this.readPicture(live.coverKey);
  }
  async readPicture(key: string | null | undefined) {
    if (!key) throw notFound('Picture');
    const chunks: Buffer[] = [];
    for await (const c of this.storage.get(key) as AsyncIterable<Buffer>) chunks.push(c);
    const data = Buffer.concat(chunks);
    return { data, type: sniffImage(data) ?? 'image/jpeg' };
  }
  fileKey(tenantId: string, name: string) {
    return this.storage.primary === 'disk'
      ? `fs:${tenantId}/VibeLive/${name}`
      : `${tenantId}/vibelive/${name}`;
  }
  async savePicture(tenantId: string, id: string, data: Buffer): Promise<string> {
    const contentType = sniffImage(data);
    if (!contentType || data.length > LIVE_COVER_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'Use a PNG, JPEG or WebP picture up to 600 KB');
    const key = this.fileKey(tenantId, `${id}-${randomBytes(4).toString('hex')}`);
    await this.storage.put(key, Readable.from(data), { tenantId, contentType });
    return key;
  }

  async setCover(ctx: TenantContext, liveId: string, data: Buffer): Promise<LiveView> {
    const { net, live } = await this.asHostOnAir(ctx, liveId);
    const key = await this.savePicture(live.tenantId, live._id, data);
    await net.live_sessions.updateOne({ _id: liveId }, { $set: { coverKey: key } });
    await this.dropCover(live);
    return this.view(ctx, liveId);
  }

  /** For a comment somebody is about to send. */
  async addPicture(ctx: TenantContext, liveId: string, data: Buffer) {
    const { net, me, live, isHost, mine } = await this.access(ctx, liveId);
    if (live.state !== 'live') throw new AppError('CONFLICT', 'This broadcast isn’t on air');
    if (!isHost && (!live.allow.comments || live.allow.media === false))
      throw forbidden('The host doesn’t allow pictures in comments');
    if (!(await this.allowed(ctx, me, 'live.comments')))
      throw forbidden('Live comments aren’t included for your account');
    if (mutedOut(mine?.mutedUntil)) throw forbidden('The host stopped your comments for now');
    await this.rateLimit.consume('live_picture', ctx.userId);
    if (data.length > LIVE_PICTURE_MAX_BYTES)
      throw new AppError('VALIDATION_FAILED', 'Use a picture up to 600 KB');
    const _id = newId();
    const key = await this.savePicture(live.tenantId, `${liveId}-c-${_id}`, data);
    await net.live_pictures.insertOne({
      _id,
      liveId,
      userId: ctx.userId,
      key,
      commentId: null,
      at: new Date(),
    } as never);
    return { pictureId: _id };
  }
  /** Only while its comment is there; the person who sent it also sees it before. */
  async commentPicture(ctx: TenantContext, liveId: string, pictureId: string) {
    const { net } = await this.access(ctx, liveId);
    const p = await net.live_pictures.findOne({ _id: pictureId, liveId });
    if (!p || (!p.commentId && p.userId !== ctx.userId)) throw notFound('Picture');
    return this.readPicture(p.key);
  }
  async dropPictures(net: ScopedDb, of: Partial<LivePictureDoc>) {
    const rows = await net.live_pictures.find(of).toArray();
    for (const p of rows) await this.storage.delete(p.key).catch(() => undefined);
    if (rows.length) await net.live_pictures.deleteMany(of);
  }

  async dropCover(live: { coverKey?: string | null }) {
    if (live.coverKey) await this.storage.delete(live.coverKey).catch(() => undefined);
  }

  // ─── afterwards ───────────────────────────────────────────────────────────

  toSummary(l: LiveSessionDoc): LiveSummary {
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
      questions: l.questions,
      guests: l.totals?.guests ?? 0,
      pollVoters: l.totals?.pollVoters ?? 0,
      replayViews: 0,
      replayId: null,
    };
  }

  async summary(ctx: TenantContext, liveId: string): Promise<LiveSummary> {
    const { net, live } = await this.asHost(ctx, liveId);
    if (live.state !== 'ended') throw new AppError('CONFLICT', 'This broadcast is still on');
    return (await this.summaries(net, [live]))[0]!;
  }
  /** With their replays. */
  async summaries(net: ScopedDb, rows: LiveSessionDoc[]): Promise<LiveSummary[]> {
    const replays = await net.live_replays
      .find({ liveId: { $in: rows.map((r) => r._id) }, state: { $ne: 'failed' } })
      .toArray();
    return rows.map((l) => {
      const own = replays.filter((r) => r.liveId === l._id);
      return {
        ...this.toSummary(l),
        replayId: own.at(-1)?._id ?? null,
        replayViews: own.reduce((n, r) => n + r.views, 0),
      };
    });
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
      items: await this.summaries(net, rows.slice(0, 20)),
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
    await this.hooks.erase?.(net, live);
    await net.live_comments.deleteMany({ liveId: live._id });
    await this.dropPictures(net, { liveId: live._id });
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
    await this.dropPictures(net, { userId });
    await this.hooks.forget?.(net, userId);
  }

  /** Reports (docs/network.md → Moderation): the broadcast as the reporter may see it. */
  async visibleTo(ctx: TenantContext, liveId: string): Promise<LiveSessionDoc> {
    return (await this.access(ctx, liveId)).live;
  }
}
