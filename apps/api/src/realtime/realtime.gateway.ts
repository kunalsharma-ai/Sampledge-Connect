import { Inject, Logger, type BeforeApplicationShutdown } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
  type OnGatewayInit,
} from '@nestjs/websockets';
import type { Redis } from 'ioredis';
import type { Server, Socket } from 'socket.io';
import {
  PRESENCE_ACTIVITIES,
  platformCan,
  TYPING_TTL_MS,
  typingActivityOf,
  type TypingActivity,
  type Ack,
  type ClientToServerEvents,
  type LiveInputMessage,
  type PresenceActivity,
  type ServerToClientEvents,
  LiveReactSchema,
} from '@sampledge/contracts';
import { AppError, toApiError } from '../common/errors.js';
import type { TenantContext } from '../common/tenant-context.js';
import { SessionService } from '../auth/session.service.js';
import { twoStepRequired } from '../auth/auth.guard.js';
import { TenantDb } from '../database/tenant-db.js';
import { MessagesService } from '../messages/messages.service.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { REDIS } from '../redis/redis.module.js';
import { RealtimePublisher } from './realtime.publisher.js';
import {
  conversationRoom,
  knowledgeRoom,
  liveRoom,
  tenantRoom,
  userRoom,
  viaRoom,
  moderatorsRoom,
  platformRoom,
} from './rooms.js';
import { SecurityGate } from '../security/security-gate.service.js';
import { PlanExpiryService } from '../plan-expiry/plan-expiry.service.js';
import { MaintenanceService } from '../system/maintenance.service.js';
import { Metrics } from '../health/metrics.js';
import { NetworkGate } from '../network/network-gate.js';
import { PlatformAdmins } from '../common/platform-admins.js';
import { NetworkTenant } from '../network/network-tenant.js';
import { EntitlementsService } from '../entitlements/entitlements.service.js';
import { PresenceService } from '../presence/presence.service.js';
import { LiveChatService } from '../live/live-chat.service.js';
import { KnowledgeSharingService } from '../knowledge/knowledge-sharing.service.js';
import { AppSwitches } from '../system/app-switches.service.js';

interface SocketData {
  ctx: TenantContext;
  token: string;
  timer?: NodeJS.Timeout;
  /** Live games: how much came in this second. */
  hands?: { second: number; n: number };
  /** Chats this connection is showing typing dots in, cleared if it drops. */
  typingIn?: Set<string>;
  /** Knowledge Hub notes this connection has open, and who they are to the others. */
  notes?: Set<string>;
  me?: { name: string; avatarUrl: string | null };
}
type AppSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

/** How often an open connection's session and token are checked again (tests may shorten it). */
const recheckMs = () => Number(process.env.SOCKET_RECHECK_MS) || 60_000;

async function wrap<T>(fn: () => Promise<T>): Promise<Ack<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    return { ok: false, error: toApiError(e) };
  }
}

@WebSocketGateway()
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, BeforeApplicationShutdown
{
  private readonly logger = new Logger('RealtimeGateway');
  private server!: Server;
  private shuttingDown = false;

  constructor(
    private readonly sessions: SessionService,
    private readonly messages: MessagesService,
    private readonly conversations: ConversationsService,
    private readonly publisher: RealtimePublisher,
    private readonly db: TenantDb,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly networkGate: NetworkGate,
    private readonly network: NetworkTenant,
    private readonly platformAdmins: PlatformAdmins,
    private readonly presence: PresenceService,
    private readonly knowledge: KnowledgeSharingService,
    private readonly live: LiveChatService,
    private readonly entitlements: EntitlementsService,
    private readonly metrics: Metrics,
    private readonly maintenance: MaintenanceService,
    private readonly planExpiry: PlanExpiryService,
    private readonly security: SecurityGate,
    private readonly switches: AppSwitches,
  ) {}

  /** Counts a chat action over the live connection like a request (docs/monitoring.md). */
  private async counted<T>(socket: AppSocket, fn: () => Promise<T>): Promise<Ack<T>> {
    const paused = await wrap(() => this.maintenance.assertOpen(socket.data.ctx.tenantId));
    if (!paused.ok) return paused;
    const t0 = performance.now();
    const ack = await wrap(fn);
    this.metrics.tally(
      'chat',
      (performance.now() - t0) / 1000,
      !ack.ok && ack.error.code === 'INTERNAL',
    );
    return ack;
  }

  afterInit(server: Server) {
    this.server = server;
    this.publisher.attach(server);
    // A switch of the Master Console reaches open connections at once, on every server.
    this.switches.onChange(() => void this.sweep());
    // Authenticate during the handshake; unauthenticated sockets never connect.
    server.use((socket, next) => {
      const token = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
      if (typeof token !== 'string')
        return next(
          Object.assign(new Error('UNAUTHENTICATED'), { data: { code: 'UNAUTHENTICATED' } }),
        );
      this.sessions
        .resolve(token)
        .then(async (ctx) => {
          if (ctx.preview) throw new AppError('FORBIDDEN', 'A preview has no live updates');
          if (ctx.app) await this.assertAppAllowed(ctx);
          await this.networkGate.assertAccess(ctx);
          if (await this.sessions.needsTwoStep(ctx)) throw twoStepRequired();
          (socket.data as SocketData) = { ctx, token };
          next();
        })
        .catch((e) => {
          const err = toApiError(e);
          next(Object.assign(new Error(err.code), { data: err }));
        });
    });
  }

  /** The phone or desktop app switched off (docs/console-control.md → Apps). */
  private assertAppAllowed(ctx: TenantContext) {
    return this.entitlements.check(ctx, `apps.${ctx.app}`);
  }

  async handleConnection(socket: AppSocket) {
    if (this.shuttingDown) return void socket.disconnect(true);
    const { ctx } = socket.data;
    const isNetwork = await this.network.isNetwork(ctx.tenantId);
    await socket.join(
      isNetwork
        ? [userRoom(ctx.tenantId, ctx.userId)]
        : [userRoom(ctx.tenantId, ctx.userId), tenantRoom(ctx.tenantId)],
    );
    if (ctx.viaApp) await socket.join(viaRoom(ctx.tenantId, ctx.viaApp));
    if (!isNetwork) {
      const role = await this.platformAdmins.roleOf(ctx).catch(() => null);
      if (role) await socket.join(platformRoom());
      if (platformCan(role, 'moderation')) await socket.join(moderatorsRoom());
    }
    // Join only conversations the user is a member of (public channels they haven't joined sync via REST).
    const mine = await this.db
      .for(ctx.tenantId)
      .conversation_members.find({ userId: ctx.userId }, { projection: { conversationId: 1 } })
      .toArray();
    // Inside a Samp app: only the chats it shows (docs/app-chats.md).
    const shown = ctx.viaApp
      ? new Set((await this.conversations.listReadable(ctx)).map((c) => c.conversationId))
      : null;
    const rooms = shown ? mine.filter((m) => shown.has(m.conversationId)) : mine;
    if (rooms.length)
      await socket.join(rooms.map((m) => conversationRoom(ctx.tenantId, m.conversationId)));
    await this.presence.deviceConnected(ctx, socket.id);
    // Every room is joined: the client may start catching up now (nothing sent from here on
    // can slip between its sync and its rooms).
    socket.emit('session:ready', {});
    // Re-validate periodically: revoked sessions and expired tokens are cut off.
    socket.data.timer = setInterval(() => void this.recheck(socket), recheckMs());
  }

  /** Open Socket.IO connections on this instance (for /health/metrics). */
  connectedSockets(): number {
    return this.server?.engine?.clientsCount ?? 0;
  }

  /**
   * Drop sockets before Redis/Mongo close, so disconnect handlers don't hit closed connections.
   * Only this process's own (`local`): without it Redis tells every other process to drop theirs too.
   */
  beforeApplicationShutdown() {
    this.shuttingDown = true;
    this.server?.local.disconnectSockets(true);
  }

  async handleDisconnect(socket: AppSocket) {
    if (!socket.data?.ctx) return;
    clearInterval(socket.data.timer);
    if (this.shuttingDown) return;
    // A closed tab or lost connection must not leave "typing…" on anyone's screen.
    for (const id of [...(socket.data.typingIn ?? [])])
      await this.publishTyping(socket, id, false).catch(() => undefined);
    for (const id of [...(socket.data.notes ?? [])])
      await this.closeNote(socket, id).catch(() => undefined);
    try {
      await this.presence.deviceDisconnected(socket.data.ctx, socket.id);
    } catch (e) {
      // During shutdown Redis may already be closed; presence keys expire on their own (TTL).
      this.logger.debug(`presence cleanup skipped: ${(e as Error).message}`);
    }
  }

  private async sweep() {
    for (const s of this.server?.local.fetchSockets ? await this.server.local.fetchSockets() : [])
      if (await this.stopped((s.data as SocketData).ctx)) s.disconnect(true);
  }
  private stopped(ctx: TenantContext | undefined): Promise<boolean> {
    if (!ctx) return Promise.resolve(false);
    return this.sessions.assertSwitchedOn(ctx.tenantId, ctx.userId).then(
      () => false,
      (e) => toApiError(e).code === 'UNAVAILABLE',
    );
  }

  private async recheck(socket: AppSocket) {
    try {
      socket.data.ctx = await this.sessions.resolve(socket.data.token);
      await this.networkGate.assertAccess(socket.data.ctx);
      // The two-step rule began to apply, or the app was switched off: live updates stop, the
      // sign-in itself stays valid.
      const { app } = socket.data.ctx;
      if (app && !(await this.entitlements.can(socket.data.ctx, `apps.${app}`)))
        return void socket.disconnect(true);
      if (await this.sessions.needsTwoStep(socket.data.ctx)) return void socket.disconnect(true);
      await this.presence.heartbeat(socket.data.ctx.tenantId, socket.data.ctx.userId);
    } catch (e) {
      const code = toApiError(e).code;
      // Switched off in the Master Console: the sign-in itself stays for when it is on again.
      if (code === 'UNAVAILABLE') return void socket.disconnect(true);
      socket.emit('session:expired', {
        reason: code === 'SESSION_EXPIRED' ? 'token_expired' : 'revoked',
      });
      socket.disconnect(true);
    }
  }

  /**
   * A newer access token for this connection's own session: later rechecks use it, so a
   * connection that keeps renewing is never dropped for an expired token (docs/sync-coverage.md → Staying live).
   */
  @SubscribeMessage('session:renew')
  onRenew(@ConnectedSocket() socket: AppSocket, @MessageBody() body: { token?: unknown }) {
    return wrap(async () => {
      if (typeof body?.token !== 'string')
        throw new AppError('VALIDATION_FAILED', 'token is required');
      const ctx = await this.sessions.resolve(body.token);
      const cur = socket.data.ctx;
      if (
        ctx.tenantId !== cur.tenantId ||
        ctx.userId !== cur.userId ||
        ctx.sessionId !== cur.sessionId
      )
        throw new AppError('FORBIDDEN', 'That token belongs to another session');
      await this.networkGate.assertAccess(ctx);
      socket.data.ctx = ctx;
      socket.data.token = body.token;
      return { ok: true as const };
    });
  }

  /** Answers straight away: the client checks the link is alive after sleep. */
  @SubscribeMessage('link:check')
  onLinkCheck() {
    return { ok: true, data: { ok: true as const } };
  }

  @SubscribeMessage('message:send')
  onSend(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown) {
    // The same rule as the REST route: the live connection is no way around a plan.
    const feature = (body as { loop?: unknown } | null)?.loop ? 'messaging.loop' : 'messaging.chat';
    return this.counted(socket, async () => {
      // A plan that ended pauses new messages, except in a support chat (docs/plan-expiry.md).
      await this.planExpiry.assertCanSend(
        socket.data.ctx,
        (body as { conversationId?: unknown } | null)?.conversationId,
      );
      // What the interceptor does for requests: a dangerous link is taken out, the rest goes.
      const b = (body ?? {}) as { conversationId?: unknown; clientMessageId?: unknown };
      await this.security.clean(socket.data.ctx, body, {
        surface: 'chat_direct',
        conversationId: typeof b.conversationId === 'string' ? b.conversationId : null,
        messageRef: typeof b.clientMessageId === 'string' ? b.clientMessageId.slice(0, 64) : null,
      });
      return this.entitlements.use(socket.data.ctx, [feature], () =>
        this.messages.send(socket.data.ctx, body),
      );
    });
  }

  @SubscribeMessage('reaction:set')
  onReaction(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown) {
    // Taking a reaction back is always possible.
    const features =
      (body as { op?: unknown } | null)?.op === 'remove' ? [] : ['messaging.reactions'];
    return this.counted(socket, () =>
      this.entitlements.use(socket.data.ctx, features, () =>
        this.messages.react(socket.data.ctx, body),
      ),
    );
  }

  @SubscribeMessage('receipt:ack')
  onReceipt(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown) {
    return wrap(async () => {
      await this.maintenance.assertOpen(socket.data.ctx.tenantId);
      return this.messages.ackReceipt(socket.data.ctx, body);
    });
  }

  /**
   * Typing dots (docs/presence.md → Typing). Never a push notification: only people with the
   * chat open see it. Apps repeat `typing: true` every TYPING_REFRESH_MS while someone writes
   * and it lapses after TYPING_TTL_MS, so a dropped "stopped" can't leave dots stuck. Who sees
   * it follows the typer's `showTyping` privacy setting; blocked people never do.
   */
  @SubscribeMessage('typing:set')
  async onTyping(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: { conversationId?: unknown; typing?: unknown; activity?: unknown },
  ) {
    const { ctx } = socket.data;
    const conversationId = body?.conversationId;
    if (typeof conversationId !== 'string' || conversationId.length > 100) return;
    const typing = body.typing === true;
    const open = (socket.data.typingIn ??= new Set<string>());
    if (!typing && !open.has(conversationId)) return;
    if (typing) {
      try {
        await this.conversations.authorize(ctx, conversationId, 'message.send');
      } catch {
        return;
      }
    }
    await this.publishTyping(socket, conversationId, typing, typingActivityOf(body.activity));
  }

  private async publishTyping(
    socket: AppSocket,
    conversationId: string,
    typing: boolean,
    activity?: TypingActivity,
  ) {
    const { ctx } = socket.data;
    const open = (socket.data.typingIn ??= new Set<string>());
    const key = `typing:${ctx.tenantId}:${conversationId}:${ctx.userId}`;
    const event = {
      conversationId,
      userId: ctx.userId,
      typing,
      ...(typing && activity ? { activity } : {}),
    };
    if (!typing) {
      open.delete(conversationId);
      await this.redis.del(key);
      // "Stopped" reveals nothing, so it goes to the whole chat (clears dots everywhere).
      socket.to(conversationRoom(ctx.tenantId, conversationId)).emit('typing:update', event);
      return;
    }
    open.add(conversationId);
    await this.redis.set(key, '1', 'PX', TYPING_TTL_MS);
    const audience = await this.presence.typingAudience(
      ctx.tenantId,
      ctx.userId,
      conversationId,
      () => this.conversations.memberIds(ctx.tenantId, conversationId),
    );
    if (audience === 'all') {
      socket.to(conversationRoom(ctx.tenantId, conversationId)).emit('typing:update', event);
      return;
    }
    if (audience.size === 0) return;
    this.server
      .to([...audience].map((id) => userRoom(ctx.tenantId, id)))
      .emit('typing:update', event);
  }

  // ── Knowledge Hub: who has a note open, and where their cursors are ──

  @SubscribeMessage('knowledge:open')
  onNoteOpen(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: { itemId?: unknown; editing?: unknown },
  ) {
    return wrap(async () => {
      const itemId = String(body?.itemId ?? '');
      const open = (socket.data.notes ??= new Set<string>());
      if (!open.has(itemId) && open.size >= 20)
        throw new AppError('CONFLICT', 'Too many notes are open on this device');
      const { ctx } = socket.data;
      const room = knowledgeRoom(ctx.tenantId, itemId);
      let r: Awaited<ReturnType<KnowledgeSharingService['opened']>>;
      try {
        r = await this.knowledge.opened(
          ctx,
          itemId,
          socket.id,
          body?.editing === true,
          socket.data.me,
        );
      } catch (e) {
        // Access was taken away while it was open.
        if (open.has(itemId)) await this.closeNote(socket, itemId);
        throw e;
      }
      socket.data.me = r.me;
      open.add(itemId);
      await socket.join(room);
      if (r.changed) this.server.to(room).emit('knowledge:presence', r.event);
      return { ...r.event, key: socket.id };
    });
  }

  @SubscribeMessage('knowledge:close')
  async onNoteClose(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: { itemId?: unknown },
  ) {
    if (typeof body?.itemId === 'string') await this.closeNote(socket, body.itemId);
  }

  private async closeNote(socket: AppSocket, itemId: string) {
    if (!socket.data.notes?.delete(itemId)) return;
    const { tenantId } = socket.data.ctx;
    const room = knowledgeRoom(tenantId, itemId);
    await socket.leave(room);
    this.server
      .to(room)
      .emit('knowledge:presence', await this.knowledge.closed(tenantId, itemId, socket.id));
  }

  @SubscribeMessage('knowledge:cursor')
  onNoteCursor(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: { itemId?: unknown; anchor?: unknown; head?: unknown },
  ) {
    const { ctx, me } = socket.data;
    if (typeof body?.itemId !== 'string') return;
    const room = knowledgeRoom(ctx.tenantId, body.itemId);
    // In the room = allowed to read it (checked again every time the app says it is open).
    if (!socket.rooms.has(room)) return;
    const at = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : null);
    socket.to(room).emit('knowledge:cursor', {
      itemId: body.itemId,
      key: socket.id,
      userId: ctx.userId,
      name: me?.name ?? 'Someone',
      anchor: at(body.anchor),
      head: at(body.head),
    });
  }

  /** VibeLive: the comments, reactions and numbers of a broadcast you may watch. */
  @SubscribeMessage('live:enter')
  onLiveEnter(@ConnectedSocket() socket: AppSocket, @MessageBody() body: { liveId?: unknown }) {
    return this.counted(socket, async () => {
      const { ctx } = socket.data;
      const room = liveRoom(ctx.tenantId, String(body?.liveId ?? ''));
      // One at a time on each device.
      for (const r of socket.rooms)
        if (r !== room && r.startsWith(liveRoom(ctx.tenantId, ''))) await socket.leave(r);
      try {
        const view = await this.live.enter(ctx, String(body?.liveId ?? ''));
        if (view.state !== 'ended') await socket.join(room);
        return view;
      } catch (e) {
        await socket.leave(room);
        throw e;
      }
    });
  }

  @SubscribeMessage('live:leave')
  async onLiveLeave(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: { liveId?: unknown },
  ) {
    await socket.leave(liveRoom(socket.data.ctx.tenantId, String(body?.liveId ?? '')));
  }

  @SubscribeMessage('live:react')
  async onLiveReact(@ConnectedSocket() socket: AppSocket, @MessageBody() body: unknown) {
    const r = LiveReactSchema.safeParse(body);
    const { ctx } = socket.data;
    // In the room = allowed to watch it; being removed takes them out of the room.
    if (!r.success || !socket.rooms.has(liveRoom(ctx.tenantId, r.data.liveId))) return;
    await this.live.react(ctx, r.data.liveId, r.data.kind, r.data.n).catch(() => undefined);
  }

  /** Live games (docs/games-live.md). Whether they sit in that room is checked by who runs it. */
  @SubscribeMessage('game-live:input')
  onLiveInput(@ConnectedSocket() socket: AppSocket, @MessageBody() m: LiveInputMessage) {
    if (typeof m?.roomId !== 'string' || m.roomId.length > 64 || !Number.isSafeInteger(m.n)) return;
    // Far more than a hand needs: whatever is above that is dropped.
    const d = socket.data;
    const second = Math.floor(Date.now() / 1000);
    if (d.hands?.second !== second) d.hands = { second, n: 0 };
    if ((d.hands.n += 1) > 90) return;
    const { tenantId, userId } = d.ctx;
    this.publisher.gotLiveInput(tenantId, userId, {
      roomId: m.roomId,
      n: m.n,
      x: m.x,
      y: m.y,
      b: m.b,
    });
  }

  /** This device is in use / idle / in the background (see contracts presence.ts). */
  @SubscribeMessage('presence:activity')
  async onActivity(@ConnectedSocket() socket: AppSocket, @MessageBody() body: { state?: unknown }) {
    if (!(PRESENCE_ACTIVITIES as readonly unknown[]).includes(body?.state)) return;
    // A phone app in the background can't show its own banners: pushes go to it again.
    (socket.data as { activity?: string }).activity = body.state as string;
    await this.presence.deviceActivity(socket.data.ctx, socket.id, body.state as PresenceActivity);
  }

  /** Older apps: 'online' = in use, 'away' = idle. */
  @SubscribeMessage('presence:set')
  async onLegacyPresence(
    @ConnectedSocket() socket: AppSocket,
    @MessageBody() body: { status?: unknown },
  ) {
    if (body?.status === 'online')
      await this.presence.deviceActivity(socket.data.ctx, socket.id, 'active');
    else if (body?.status === 'away')
      await this.presence.deviceActivity(socket.data.ctx, socket.id, 'idle');
  }
}
