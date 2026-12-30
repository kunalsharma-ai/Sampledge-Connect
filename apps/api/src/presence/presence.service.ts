import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import {
  DEFAULT_NETWORK_PRESENCE_SETTINGS,
  DEFAULT_PRESENCE_SETTINGS,
  effectiveStatus,
  inDndSchedule,
  type Call,
  type PresenceActivity,
  type PresenceAudience,
  type PresenceSettings,
  type PresenceStatus,
  type PresenceView,
} from '@sampledge/contracts';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import type { TenantContext } from '../common/tenant-context.js';
import { TenantDb } from '../database/tenant-db.js';
import type { UserDoc } from '../database/documents.js';
import { REDIS } from '../redis/redis.module.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { statusOf } from '../auth/auth.service.js';
import { runJob } from '../health/jobs.js';

/** A device that stops heart-beating drops out after this (the gateway refreshes it every 60s). */
export const PRESENCE_TTL_S = 90;
/** A last-seen time is kept in Redis this long, in case an API node dies before persisting it. */
const SEEN_TTL_S = 30 * 24 * 3600;
/** Coming back from Away only counts as "online now" after being away at least this long. */
export const BACK_AFTER_AWAY_MS = 10 * 60_000;
/** How long the last published state is remembered (to tell "came online" from a repeat). */
const PUB_TTL_S = 24 * 3600;
/** How often expired manual statuses ("Busy for 1 hour") are cleared and republished. */
const SWEEP_MS = 30_000;

const socketsKey = (t: string, u: string) => `presence:${t}:${u}`;
/** Everybody with an open connection, by when it was last heard of. */
const onlineKey = (t: string) => `presence-online:${t}`;
/** Whose last device went, and when: who is "recently active" in LIVE NOW (docs/live-now.md). */
const leftKey = (t: string) => `presence-left:${t}`;
const LEFT_TTL_S = 3600;
const seenKey = (t: string, u: string) => `presence:seen:${t}:${u}`;
const pubKey = (t: string, u: string) => `presence:pub:${t}:${u}`;
/** Set while the last device is gone but the offline grace period hasn't run out (a reload). */
/** The state last pushed to everyone (see `refresh`), or null. */
function publishedOf(raw: unknown): {
  status: PresenceBase['status'];
  inCall: boolean;
  activeAt: number | null;
} | null {
  if (typeof raw !== 'string') return null;
  try {
    const v = JSON.parse(raw) as {
      status?: PresenceBase['status'];
      inCall?: boolean;
      activeAt?: number | null;
    };
    return v.status ? { status: v.status, inCall: !!v.inCall, activeAt: v.activeAt ?? null } : null;
  } catch {
    return null;
  }
}
/** How long a typing audience is reused (settings changes also clear it at once). */
const TYPING_AUDIENCE_CACHE_MS = 10_000;
const graceKey = (t: string, u: string) => `presence:grace:${t}:${u}`;

/** What is true about someone, before privacy is applied for a particular viewer. */
export interface PresenceBase {
  userId: string;
  status: PresenceStatus;
  inCall: boolean;
  /** Offline: when they were last active. */
  lastSeenAt: Date | null;
  /** Online: when they last used the app; null = using it now. */
  activeAt: Date | null;
  settings: PresenceSettings;
}

/** How a viewer relates to a person, for the privacy rules. */
interface Relation {
  self: boolean;
  blocked: boolean;
  connection: boolean;
  contact: boolean;
}

/** What a viewer's (or an owner's) relationships are, loaded once per request or fan-out. */
interface Circle {
  isNetwork: boolean;
  /** People they share a direct chat with. */
  contacts: Set<string>;
  /** Network only: their connections. */
  connections: Set<string>;
  /** Network only: blocked either way. */
  blocked: Set<string>;
  /** Organization only: guest accounts in the organization. */
  guests: Set<string>;
}

const allowed = (aud: PresenceAudience, r: Relation): boolean => {
  if (r.self) return true;
  if (r.blocked) return false;
  switch (aud) {
    case 'everyone':
      return true;
    case 'connections':
      return r.connection;
    case 'contacts':
      return r.contact;
    case 'nobody':
      return false;
  }
};

/** Apply someone's privacy settings for one viewer. */
export function viewFor(b: PresenceBase, r: Relation): PresenceView {
  const showOnline = allowed(b.settings.showOnline, r);
  const status = showOnline ? b.status : null;
  const offline = b.status === 'offline';
  return {
    userId: b.userId,
    status,
    inCall: status !== null && b.inCall,
    lastSeenAt:
      offline && b.lastSeenAt && allowed(b.settings.showLastSeen, r)
        ? b.lastSeenAt.toISOString()
        : null,
    activeAt:
      !offline && status !== null && b.activeAt && allowed(b.settings.showActive, r)
        ? b.activeAt.toISOString()
        : null,
  };
}

/** One device's state as stored in Redis: 'active', 'idle:<ms>' or 'background:<ms>'. */
function parseDevice(v: string): { state: PresenceActivity; since: number | null } {
  if (v === 'online' || v === 'active') return { state: 'active', since: null };
  const [s, at] = v.split(':');
  const state: PresenceActivity = s === 'background' ? 'background' : 'idle';
  return { state, since: at ? Number(at) : null };
}

/**
 * Presence: the badge on everyone's photo and "last seen" (docs/presence.md).
 *
 * Live state is in Redis (one hash per person, one field per connected device) so activity
 * never writes to MongoDB. Only the last-seen time is persisted, once, when the last device
 * has really gone (after a grace period that absorbs network blips and page reloads).
 * Every change is pushed to exactly the people allowed to see it, already filtered.
 */
@Injectable()
export class PresenceService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('PresenceService');
  private readonly offlineTimers = new Map<string, NodeJS.Timeout>();
  private sweepTimer: NodeJS.Timeout | null = null;
  private stopCallListener: (() => void) | null = null;
  private readonly onlineListeners = new Set<OnlineListener>();
  private readonly typingCache = new Map<string, { until: number; value: 'all' | Set<string> }>();
  /** Grace before a vanished device counts as offline. */
  readonly offlineGraceMs: number;

  constructor(
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly realtime: RealtimePublisher,
    private readonly network: NetworkTenant,
    @Inject(APP_CONFIG) cfg: AppConfig,
    private readonly entitlements: EntitlementsService,
  ) {
    this.offlineGraceMs = cfg.NODE_ENV === 'test' ? 300 : 15_000;
  }

  onModuleInit() {
    // Joining or leaving a call turns "In a call" (Busy) on or off for the people in it.
    this.stopCallListener = this.realtime.onCallChange((tenantId, call) => {
      for (const p of call.participants)
        if (p.state === 'joined' || p.state === 'left' || call.status === 'ended')
          void this.refresh(tenantId, p.userId);
    });
    this.sweepTimer = setInterval(
      () => void runJob('presence.sweepExpired', () => this.sweepExpired()),
      SWEEP_MS,
    );
    this.sweepTimer.unref();
  }

  onApplicationShutdown() {
    this.stopCallListener?.();
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    for (const t of this.offlineTimers.values()) clearTimeout(t);
    this.offlineTimers.clear();
  }

  /** Called when someone signs in or comes back after a long Away (see `cameOnline`). */
  onCameOnline(fn: OnlineListener): () => void {
    this.onlineListeners.add(fn);
    return () => this.onlineListeners.delete(fn);
  }

  /** May `viewerId` see `userId`'s badge? (Blocks and showOnline applied.) */
  async canSeeOnline(tenantId: string, userId: string, viewerIds: string[]): Promise<Set<string>> {
    const isNetwork = await this.network.isNetwork(tenantId);
    const u = await this.db.for(tenantId).users.findOne({ _id: userId });
    const out = new Set<string>();
    if (!u) return out;
    const settings = this.settingsOf(u, isNetwork);
    const circle = await this.circle(tenantId, userId, isNetwork, u.restrictedIds);
    for (const id of viewerIds)
      if (allowed(settings.showOnline, this.relation(circle, userId, id))) out.add(id);
    return out;
  }

  /**
   * Who in a chat may see `userId` typing (their `showTyping` setting, blocks applied):
   * 'all' when nobody is hidden (the usual case, so the gateway can emit to the chat room),
   * otherwise the allowed member ids. Typing pings repeat every few seconds while someone
   * writes, so the answer is cached for a short while per chat.
   */
  async typingAudience(
    tenantId: string,
    userId: string,
    conversationId: string,
    memberIds: () => Promise<string[]>,
  ): Promise<'all' | Set<string>> {
    const key = `${tenantId}:${conversationId}:${userId}`;
    const hit = this.typingCache.get(key);
    if (hit && hit.until > Date.now()) return hit.value;
    const isNetwork = await this.network.isNetwork(tenantId);
    const u = await this.db
      .for(tenantId)
      .users.findOne({ _id: userId }, { projection: { presenceSettings: 1, restrictedIds: 1 } });
    let value: 'all' | Set<string>;
    if (!u) value = new Set();
    else {
      // Typing dots are part of Read receipts and typing (docs/feature-control.md).
      const aud = (await this.entitlements.canUser(tenantId, userId, 'messaging.read_receipts'))
        ? this.settingsOf(u, isNetwork).showTyping
        : 'nobody';
      if (aud === 'everyone' && !isNetwork) value = 'all';
      else if (aud === 'nobody') value = new Set();
      else {
        const circle = await this.circle(tenantId, userId, isNetwork, u.restrictedIds);
        const ids = await memberIds();
        value = new Set(
          ids.filter((id) => id !== userId && allowed(aud, this.relation(circle, userId, id))),
        );
        if (aud === 'everyone' && value.size === ids.filter((id) => id !== userId).length)
          value = 'all';
      }
    }
    if (this.typingCache.size > 5000) this.typingCache.clear();
    this.typingCache.set(key, { until: Date.now() + TYPING_AUDIENCE_CACHE_MS, value });
    return value;
  }

  /** Who may see this person changed: everybody is told again, each what they may see. */
  async privacyChanged(tenantId: string, userId: string): Promise<void> {
    this.forgetTypingAudience(tenantId, userId);
    await this.refresh(tenantId, userId, { force: true });
  }

  /** Forget cached typing audiences after someone changes their privacy settings. */
  forgetTypingAudience(tenantId: string, userId: string) {
    for (const k of this.typingCache.keys())
      if (k.startsWith(`${tenantId}:`) && k.endsWith(`:${userId}`)) this.typingCache.delete(k);
  }

  // ---------- device signals (from the realtime gateway) ----------

  async deviceConnected(ctx: TenantContext, socketId: string) {
    const { tenantId, userId } = ctx;
    const k = `${tenantId}:${userId}`;
    clearTimeout(this.offlineTimers.get(k));
    this.offlineTimers.delete(k);
    await this.redis
      .multi()
      // NX: an 'idle' the app sent while the connection was still being set up wins.
      .hsetnx(socketsKey(tenantId, userId), socketId, 'active')
      .expire(socketsKey(tenantId, userId), PRESENCE_TTL_S)
      .zadd(onlineKey(tenantId), Date.now(), userId)
      .zrem(leftKey(tenantId), userId)
      .del(graceKey(tenantId, userId))
      .set(seenKey(tenantId, userId), String(Date.now()), 'EX', SEEN_TTL_S)
      .exec();
    await this.refresh(tenantId, userId);
  }

  /** A device reports its own activity. Repeats are ignored. */
  async deviceActivity(ctx: TenantContext, socketId: string, state: PresenceActivity) {
    const { tenantId, userId } = ctx;
    const key = socketsKey(tenantId, userId);
    const prev = await this.redis.hget(key, socketId);
    // null: the connection is still being set up (deviceConnected won't overwrite this).
    if (prev !== null && parseDevice(prev).state === state) return;
    const now = Date.now();
    let since = now;
    if (state === 'idle') {
      // The app reports idle after the Away delay without input: the last real use was then.
      const u = await this.db
        .for(tenantId)
        .users.findOne({ _id: userId }, { projection: { presenceSettings: 1, restrictedIds: 1 } });
      since = now - (u?.presenceSettings?.awayAfterMinutes ?? 5) * 60_000;
    }
    const m = this.redis.multi();
    m.hset(key, socketId, state === 'active' ? 'active' : `${state}:${since}`);
    m.expire(key, PRESENCE_TTL_S);
    if (state === 'active' || prev === null || parseDevice(prev).state === 'active')
      m.set(seenKey(tenantId, userId), String(state === 'active' ? now : since), 'EX', SEEN_TTL_S);
    await m.exec();
    await this.refresh(tenantId, userId);
  }

  async heartbeat(tenantId: string, userId: string) {
    await this.redis
      .multi()
      .expire(socketsKey(tenantId, userId), PRESENCE_TTL_S)
      .zadd(onlineKey(tenantId), Date.now(), userId)
      .exec();
  }

  async deviceDisconnected(ctx: TenantContext, socketId: string) {
    const { tenantId, userId } = ctx;
    const key = socketsKey(tenantId, userId);
    const prev = await this.redis.hget(key, socketId);
    // Everything at once: at no moment is somebody neither here, nor in the grace period, nor gone.
    // The marker and the time they left say nothing while another device is connected. Last device
    // gone: we wait out the grace period before saying "offline", so a reload or a flaky network
    // doesn't flash grey or move the last-seen time. The marker makes every replica answer lookups
    // with the last published state meanwhile: a page that reloads reads presence before its new
    // connection is registered, and no push corrects it later because the published state never
    // changed.
    const m = this.redis
      .multi()
      .hdel(key, socketId)
      .set(graceKey(tenantId, userId), '1', 'PX', this.offlineGraceMs + 5000)
      .zadd(leftKey(tenantId), Date.now(), userId)
      .zremrangebyscore(leftKey(tenantId), '-inf', Date.now() - LEFT_TTL_S * 1000)
      .expire(leftKey(tenantId), LEFT_TTL_S);
    if (prev && parseDevice(prev).state === 'active')
      m.set(seenKey(tenantId, userId), String(Date.now()), 'EX', SEEN_TTL_S);
    await m.exec();
    if ((await this.redis.hlen(key)) > 0) return void (await this.refresh(tenantId, userId));
    await this.redis.zrem(onlineKey(tenantId), userId);
    const k = `${tenantId}:${userId}`;
    clearTimeout(this.offlineTimers.get(k));
    const t = setTimeout(() => {
      this.offlineTimers.delete(k);
      void this.confirmOffline(tenantId, userId).catch((e: Error) =>
        this.logger.debug(`offline check skipped: ${e.message}`),
      );
    }, this.offlineGraceMs);
    t.unref();
    this.offlineTimers.set(k, t);
  }

  private async confirmOffline(tenantId: string, userId: string) {
    if ((await this.redis.hlen(socketsKey(tenantId, userId))) > 0) return;
    await this.redis.del(graceKey(tenantId, userId));
    const t = this.db.for(tenantId);
    const u = await t.users.findOne(
      { _id: userId },
      { projection: { userStatus: 1, lastSeenAt: 1 } },
    );
    if (!u) return;
    // Appearing offline froze the last-seen time when it was switched on: keep it frozen.
    if (effectiveStatus(statusOf(u), new Date()).availability !== 'offline') {
      const seen = Number(await this.redis.get(seenKey(tenantId, userId))) || Date.now();
      await t.users.updateOne({ _id: userId }, { $set: { lastSeenAt: new Date(seen) } });
    }
    await this.refresh(tenantId, userId);
  }

  /** "Appear offline" was just switched on: others now see you went offline at this moment. */
  async frozeLastSeen(tenantId: string, userId: string) {
    if ((await this.redis.hlen(socketsKey(tenantId, userId))) === 0) return;
    await this.db
      .for(tenantId)
      .users.updateOne({ _id: userId }, { $set: { lastSeenAt: new Date() } });
  }

  /** The people with the app open here, the latest first. Who may see it is up to the caller. */
  async onlineIds(tenantId: string, limit: number): Promise<string[]> {
    const key = onlineKey(tenantId);
    await this.redis.zremrangebyscore(key, '-inf', Date.now() - PRESENCE_TTL_S * 1000);
    const ids = await this.redis.zrevrange(key, 0, Math.min(limit, 1_000_000) - 1);
    const open = await this.connected(tenantId, ids);
    return ids.filter((u) => open.has(u));
  }

  /** Who closed their last device since then, and when. Who may know it is up to the caller. */
  async leftSince(tenantId: string, since: number): Promise<Map<string, number>> {
    const rows = await this.redis.zrangebyscore(leftKey(tenantId), since, '+inf', 'WITHSCORES');
    const out = new Map<string, number>();
    for (let i = 0; i < rows.length; i += 2) out.set(rows[i]!, Number(rows[i + 1]));
    return out;
  }

  /** Which of these people have a connection open now, on any device. */
  async connected(tenantId: string, userIds: string[]): Promise<Set<string>> {
    if (!userIds.length) return new Set();
    const p = this.redis.pipeline();
    for (const id of userIds) p.hlen(socketsKey(tenantId, id));
    const rows = await p.exec();
    return new Set(userIds.filter((_, i) => Number(rows?.[i]?.[1]) > 0));
  }

  // ---------- state ----------

  settingsOf(u: Pick<UserDoc, 'presenceSettings'>, isNetwork: boolean): PresenceSettings {
    return {
      ...(isNetwork ? DEFAULT_NETWORK_PRESENCE_SETTINGS : DEFAULT_PRESENCE_SETTINGS),
      ...(u.presenceSettings ?? {}),
    };
  }

  /** The true presence of several people (no privacy applied). */
  async bases(tenantId: string, users: UserDoc[], isNetwork?: boolean): Promise<PresenceBase[]> {
    if (users.length === 0) return [];
    const network = isNetwork ?? (await this.network.isNetwork(tenantId));
    const ids = users.map((u) => u._id);
    const pipe = this.redis.pipeline();
    for (const id of ids) pipe.hgetall(socketsKey(tenantId, id));
    const held = this.redis.pipeline();
    for (const id of ids) held.get(graceKey(tenantId, id)).get(pubKey(tenantId, id));
    const [devices, graces, seen, calls] = await Promise.all([
      pipe.exec(),
      held.exec(),
      this.redis.mget(ids.map((id) => seenKey(tenantId, id))),
      this.db
        .for(tenantId)
        .calls.find(
          {
            status: 'live',
            participants: { $elemMatch: { userId: { $in: ids }, state: 'joined' } },
          },
          { projection: { participants: 1 } },
        )
        .toArray(),
    ]);
    const inCall = new Set(
      calls.flatMap((c) => c.participants.filter((p) => p.state === 'joined').map((p) => p.userId)),
    );
    // Without the Online and last seen feature nobody sees someone's status.
    const shown = await this.entitlements.withFeature(tenantId, ids, 'messaging.presence');
    const now = new Date();
    return users.map((u, i) => {
      const devs = Object.values((devices?.[i]?.[1] as Record<string, string> | null) ?? {}).map(
        parseDevice,
      );
      const settings: PresenceSettings = shown.has(u._id)
        ? this.settingsOf(u, network)
        : {
            ...this.settingsOf(u, network),
            showOnline: 'nobody',
            showLastSeen: 'nobody',
            showActive: 'nobody',
          };
      const manual = effectiveStatus(statusOf(u, now), now).availability;
      const redisSeen = Number(seen[i]) || 0;
      const storedSeen = u.lastSeenAt?.getTime() ?? 0;
      const base: PresenceBase = {
        userId: u._id,
        status: 'offline',
        inCall: false,
        lastSeenAt: null,
        activeAt: null,
        settings,
      };
      if (devs.length === 0 && manual !== 'offline' && graces?.[i * 2]?.[1]) {
        // Reloading (grace period): keep what everyone was last told.
        const last = publishedOf(graces[i * 2 + 1]?.[1]);
        if (last && last.status !== 'offline') {
          base.status = last.status;
          base.inCall = last.inCall;
          base.activeAt = last.activeAt === null ? null : new Date(last.activeAt);
          return base;
        }
      }
      if (devs.length === 0 || manual === 'offline') {
        // Hidden while "appearing offline": only the frozen time counts, never live activity.
        const at = manual === 'offline' ? storedSeen : Math.max(storedSeen, redisSeen);
        base.lastSeenAt = at ? new Date(at) : null;
        return base;
      }
      const active = devs.some((d) => d.state === 'active');
      base.activeAt = active
        ? null
        : new Date(Math.max(redisSeen, ...devs.map((d) => d.since ?? 0)) || now.getTime());
      base.inCall = inCall.has(u._id);
      if (manual !== 'auto') base.status = manual;
      else if (u.dndSchedule && inDndSchedule(u.dndSchedule, now)) base.status = 'dnd';
      else if (base.inCall) base.status = 'busy';
      else base.status = active ? 'available' : 'away';
      return base;
    });
  }

  /** Who `personId` is connected to / chats with, for privacy checks. */
  private async circle(
    tenantId: string,
    personId: string,
    isNetwork: boolean,
    /** When others look at this person: who they restricted. */
    restricted: readonly string[] = [],
  ): Promise<Circle> {
    const t = this.db.for(tenantId);
    const mine = await t.conversation_members
      .find({ userId: personId }, { projection: { conversationId: 1 } })
      .toArray();
    const dms = mine.length
      ? await t.conversations
          .find(
            { _id: { $in: mine.map((m) => m.conversationId) }, kind: 'dm' },
            { projection: { dmKey: 1 } },
          )
          .toArray()
      : [];
    const contacts = new Set(
      dms.flatMap((c) => (c.dmKey ?? '').split(':').filter((id) => id && id !== personId)),
    );
    if (isNetwork) {
      const [conns, blocks] = await Promise.all([
        t.network_connections
          .find({ userId: personId }, { projection: { otherUserId: 1 }, limit: 5000 })
          .toArray(),
        t.network_blocks
          .find(
            { $or: [{ userId: personId }, { blockedUserId: personId }] },
            { projection: { userId: 1, blockedUserId: 1 } },
          )
          .toArray(),
      ]);
      return {
        isNetwork,
        contacts,
        connections: new Set(conns.map((c) => c.otherUserId)),
        blocked: new Set([
          ...blocks.map((b) => (b.userId === personId ? b.blockedUserId : b.userId)),
          ...restricted,
        ]),
        guests: new Set(),
      };
    }
    const guests = await t.memberships
      .find({ role: 'guest' }, { projection: { userId: 1 } })
      .toArray();
    return {
      isNetwork,
      contacts,
      connections: new Set(),
      blocked: new Set(),
      guests: new Set(guests.map((g) => g.userId)),
    };
  }

  /** Relationships are symmetric, so one person's circle answers "how is X related to them". */
  private relation(c: Circle, personId: string, otherId: string): Relation {
    if (personId === otherId)
      return { self: true, blocked: false, connection: true, contact: true };
    return {
      self: false,
      blocked: c.blocked.has(otherId),
      contact: c.contacts.has(otherId),
      // In an organization your colleagues are your connections; guests are not.
      connection: c.isNetwork
        ? c.connections.has(otherId)
        : !c.guests.has(otherId) && !c.guests.has(personId),
    };
  }

  /** Presence of these people as the caller may see it (REST: directory, profiles, lookups). */
  async viewsFor(ctx: TenantContext, userIds: string[]): Promise<Map<string, PresenceView>> {
    const ids = [...new Set(userIds)];
    const out = new Map<string, PresenceView>();
    if (ids.length === 0) return out;
    const isNetwork = await this.network.isNetwork(ctx.tenantId);
    const users = await this.db
      .for(ctx.tenantId)
      .users.find({ _id: { $in: ids }, status: 'active' })
      .toArray();
    const [bases, circle] = await Promise.all([
      this.bases(ctx.tenantId, users, isNetwork),
      this.circle(ctx.tenantId, ctx.userId, isNetwork),
    ]);
    for (const b of bases)
      out.set(b.userId, viewFor(b, this.relation(circle, ctx.userId, b.userId)));
    // Whoever restricted the caller looks as if they had blocked them.
    for (const [i, b] of bases.entries())
      if (users[i]?.restrictedIds?.includes(ctx.userId))
        out.set(b.userId, viewFor(b, { ...openRelation, blocked: true }));
    return out;
  }

  /**
   * Push someone's presence to everyone allowed to see it, each getting only what they may.
   * Skips when nothing changed since the last push (duplicate events).
   */
  async refresh(tenantId: string, userId: string, opts: { force?: boolean } = {}) {
    try {
      const isNetwork = await this.network.isNetwork(tenantId);
      const t = this.db.for(tenantId);
      const u = await t.users.findOne({ _id: userId });
      if (!u) return;
      const [base] = await this.bases(tenantId, [u], isNetwork);
      if (!base) return;
      const sig = JSON.stringify({
        ...base,
        lastSeenAt: base.lastSeenAt?.getTime() ?? null,
        activeAt: base.activeAt?.getTime() ?? null,
      });
      const prev = await this.redis.set(pubKey(tenantId, userId), sig, 'EX', PUB_TTL_S, 'GET');
      if (prev === sig && !opts.force) return;
      // No record (expired after a day offline): someone with a last seen was offline.
      const before = prev ?? (u.lastSeenAt ? JSON.stringify({ status: 'offline' }) : null);
      const reason = prev === sig ? null : cameOnline(before, base);
      if (reason && this.onlineListeners.size) {
        for (const fn of this.onlineListeners)
          void Promise.resolve(fn(tenantId, u, base, reason)).catch((e: Error) =>
            this.logger.debug(`online listener failed: ${e.message}`),
          );
      }

      const s = base.settings;
      const open =
        s.showOnline === 'everyone' && s.showLastSeen === 'everyone' && s.showActive === 'everyone';
      if (!isNetwork && open) {
        this.realtime.toTenant(tenantId, 'presence:update', viewFor(base, openRelation));
        return;
      }
      const circle = await this.circle(tenantId, userId, isNetwork, u.restrictedIds);
      // Organization: every member hears about it (those not allowed get `status: null`, so a
      // badge disappears when the person tightens their settings). Network: connections and
      // contacts only; strangers never get presence pushed to them.
      const candidates = isNetwork
        ? new Set([...circle.connections, ...circle.contacts])
        : new Set(
            (
              await t.users
                .find({ status: 'active' }, { projection: { _id: 1 }, limit: 20000 })
                .toArray()
            ).map((x) => x._id),
          );
      candidates.delete(userId);
      const groups = new Map<string, { view: PresenceView; ids: string[] }>();
      for (const id of candidates) {
        const view = viewFor(base, this.relation(circle, userId, id));
        const key = JSON.stringify(view);
        const g = groups.get(key);
        if (g) g.ids.push(id);
        else groups.set(key, { view, ids: [id] });
      }
      for (const g of groups.values())
        this.realtime.toUsers(tenantId, g.ids, 'presence:update', g.view);
      this.realtime.toUser(tenantId, userId, 'presence:update', viewFor(base, selfRelation));
    } catch (e) {
      // Shutdown or a Redis blip: the next change or a REST read corrects it.
      this.logger.debug(`presence refresh skipped: ${(e as Error).message}`);
    }
  }

  /** Clear manual statuses whose time is up ("Busy for 1 hour") and tell everyone. */
  async sweepExpired() {
    const now = new Date();
    const due = await this.db.raw
      .collection<UserDoc>('users')
      .find(
        { 'userStatus.expiresAt': { $lte: now } },
        { projection: { _id: 1, tenantId: 1 }, limit: 500 },
      )
      .toArray();
    for (const d of due) {
      const r = await this.db
        .for(d.tenantId)
        .users.updateOne(
          { _id: d._id, 'userStatus.expiresAt': { $lte: now } },
          { $set: { userStatus: null } },
        );
      if (r.modifiedCount === 0) continue; // another node got it
      this.realtime.toTenant(d.tenantId, 'directory:updated', { userId: d._id });
      await this.refresh(d.tenantId, d._id);
    }
  }
}

/**
 * Did this change make someone newly reachable? Signed in (from offline) or back after a long
 * Away. Not after a call or Busy, and not when there's no record of the previous state.
 */
export function cameOnline(
  prevSig: string | null,
  next: PresenceBase,
  now = Date.now(),
): 'login' | 'back' | null {
  if (!prevSig || next.status !== 'available' || next.inCall) return null;
  let prev: { status?: string; activeAt?: number | null };
  try {
    prev = JSON.parse(prevSig) as typeof prev;
  } catch {
    return null;
  }
  if (prev.status === 'offline') return 'login';
  if ((prev.status === 'away' || prev.status === 'brb') && prev.activeAt)
    return now - prev.activeAt >= BACK_AFTER_AWAY_MS ? 'back' : null;
  return null;
}

/** Listener for "someone just became available" (Team status online alerts). */
export type OnlineListener = (
  tenantId: string,
  user: UserDoc,
  base: PresenceBase,
  reason: 'login' | 'back',
) => void | Promise<void>;

const openRelation: Relation = { self: false, blocked: false, connection: true, contact: true };
const selfRelation: Relation = { self: true, blocked: false, connection: true, contact: true };
