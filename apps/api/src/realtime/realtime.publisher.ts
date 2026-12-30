import { Injectable, Logger } from '@nestjs/common';
import type { Server } from 'socket.io';
import {
  hiddenInApp,
  partnerApps,
  type AppChatRef,
  type Call,
  type Conversation,
  type LiveInputMessage,
  type LiveSnap,
  type PartnerProduct,
  type ServerToClientEvents,
} from '@sampledge/contracts';
import {
  conversationRoom,
  knowledgeRoom,
  liveRoom,
  moderatorsRoom,
  platformRoom,
  tenantRoom,
  userRoom,
  viaRoom,
} from './rooms.js';

type Events = ServerToClientEvents;
type LiveInputListener = (
  tenantId: string,
  userId: string,
  m: LiveInputMessage,
  forwarded: boolean,
) => void;
/** Between API processes only. */
const LIVE_IN = 'gl:in';

/** The Samp apps that leave this chat out when SampConnect is open inside them (docs/app-chats.md). */
export const appsHiding = (c: AppChatRef): PartnerProduct[] =>
  c.kind === 'dm'
    ? partnerApps()
        .map((a) => a.key)
        .filter((p) => hiddenInApp(p, c))
    : [];

/**
 * Thin facade over the Socket.IO server used by domain services.
 * Emitting is best-effort: clients recover anything missed via cursor sync,
 * so a failed emit never fails the request that caused it.
 */
@Injectable()
export class RealtimePublisher {
  private readonly logger = new Logger('RealtimePublisher');
  private server: Server<Record<string, never>, Events> | null = null;
  private readonly callListeners = new Set<(tenantId: string, call: Call) => void>();

  /** Hear about every call change sent to clients (presence shows "In a call" from it). */
  onCallChange(fn: (tenantId: string, call: Call) => void): () => void {
    this.callListeners.add(fn);
    return () => this.callListeners.delete(fn);
  }

  /** Live games: what the players' hands do, on whichever process they are connected to. */
  private readonly liveInput = new Set<LiveInputListener>();
  onLiveInput(fn: LiveInputListener): () => void {
    this.liveInput.add(fn);
    return () => this.liveInput.delete(fn);
  }
  gotLiveInput(tenantId: string, userId: string, m: LiveInputMessage, forwarded = false) {
    for (const fn of this.liveInput) this.safe(() => fn(tenantId, userId, m, forwarded));
  }
  /** To the other API processes: one of them runs this game. */
  forwardLiveInput(tenantId: string, userId: string, m: LiveInputMessage) {
    this.safe(() =>
      (this.server as unknown as Server)?.serverSideEmit(LIVE_IN, tenantId, userId, m),
    );
  }

  attach(server: Server) {
    this.server = server as unknown as Server<Record<string, never>, Events>;
    server.on(LIVE_IN, (tenantId: string, userId: string, m: LiveInputMessage) =>
      this.gotLiveInput(tenantId, userId, m, true),
    );
  }

  toConversation<E extends keyof Events>(
    tenantId: string,
    conversationId: string,
    event: E,
    ...args: Parameters<Events[E]>
  ) {
    this.safe(() =>
      this.server?.to(conversationRoom(tenantId, conversationId)).emit(event, ...args),
    );
    if (event === 'call:updated' || event === 'call:ended')
      for (const fn of this.callListeners) this.safe(() => fn(tenantId, args[0] as Call));
  }

  toUser<E extends keyof Events>(
    tenantId: string,
    userId: string,
    event: E,
    ...args: Parameters<Events[E]>
  ) {
    const hidden =
      event === 'conversation:upsert' ? appsHiding(args[0] as unknown as Conversation) : [];
    this.safe(() =>
      this.server
        ?.to(userRoom(tenantId, userId))
        .except(hidden.map((p) => viaRoom(tenantId, p)))
        .emit(event, ...args),
    );
  }

  /** Several people's devices at once (one emit, deduplicated by socket.io). */
  toUsers<E extends keyof Events>(
    tenantId: string,
    userIds: string[],
    event: E,
    ...args: Parameters<Events[E]>
  ) {
    if (userIds.length === 0) return;
    this.safe(() =>
      this.server?.to(userIds.map((id) => userRoom(tenantId, id))).emit(event, ...args),
    );
  }

  /** Pictures of a live game: one that can't go out now is dropped, the next one is better. */
  toPlayers(tenantId: string, userIds: string[], snap: LiveSnap) {
    this.safe(() =>
      this.server
        ?.to(userIds.map((id) => userRoom(tenantId, id)))
        .volatile.emit('game-live:state', snap),
    );
  }

  /** Everyone with these notes open, and these people's other devices (each device once). */
  toKnowledge<E extends keyof Events>(
    tenantId: string,
    itemIds: string[],
    userIds: string[],
    event: E,
    ...args: Parameters<Events[E]>
  ) {
    const rooms = [
      ...itemIds.map((id) => knowledgeRoom(tenantId, id)),
      ...userIds.map((id) => userRoom(tenantId, id)),
    ];
    if (rooms.length) this.safe(() => this.server?.to(rooms).emit(event, ...args));
  }

  /** Access changed: nobody hears about these notes until their app asks again (and may). */
  closeKnowledge(tenantId: string, itemIds: string[]) {
    const rooms = itemIds.map((id) => knowledgeRoom(tenantId, id));
    if (rooms.length) this.safe(() => this.server?.in(rooms).socketsLeave(rooms));
  }

  /** Everyone watching a broadcast, the host included. */
  toLive<E extends keyof Events>(
    tenantId: string,
    liveId: string,
    event: E,
    ...args: Parameters<Events[E]>
  ) {
    this.safe(() => this.server?.to(liveRoom(tenantId, liveId)).emit(event, ...args));
  }

  /** Nothing more of this broadcast reaches one person, or anyone once it is over. */
  leaveLive(tenantId: string, liveId: string, userId?: string) {
    const room = liveRoom(tenantId, liveId);
    this.safe(() => this.server?.in(userId ? userRoom(tenantId, userId) : room).socketsLeave(room));
  }

  /** Everyone signed in to the organization (all users, all devices). */
  toTenant<E extends keyof Events>(tenantId: string, event: E, ...args: Parameters<Events[E]>) {
    this.safe(() => this.server?.to(tenantRoom(tenantId)).emit(event, ...args));
  }

  /** Every signed-in device of every organization (plan catalogue changes). */
  toEveryone<E extends keyof Events>(event: E, ...args: Parameters<Events[E]>) {
    this.safe(() => this.server?.emit(event, ...args));
  }

  /** Platform operators signed in anywhere (the SampConnect Network moderation queue). */
  toModerators<E extends keyof Events>(event: E, ...args: Parameters<Events[E]>) {
    this.safe(() => this.server?.to(moderatorsRoom()).emit(event, ...args));
  }

  /** Every Console Admin signed in anywhere (the SampConnect Console). */
  toPlatform<E extends keyof Events>(event: E, ...args: Parameters<Events[E]>) {
    this.safe(() => this.server?.to(platformRoom()).emit(event, ...args));
  }

  /** After a platform role change: the person's sockets join or leave the console rooms. */
  setPlatformRooms(
    tenantId: string,
    userId: string,
    rooms: { platform: boolean; moderators: boolean },
  ) {
    this.safe(async () => {
      const s = this.server?.in(userRoom(tenantId, userId));
      if (!s) return;
      if (rooms.platform) s.socketsJoin(platformRoom());
      else s.socketsLeave(platformRoom());
      if (rooms.moderators) s.socketsJoin(moderatorsRoom());
      else s.socketsLeave(moderatorsRoom());
    });
  }

  /** An organization was suspended: sign every device out of it now (on every node). */
  disconnectTenant(tenantId: string) {
    this.safe(async () => {
      this.server?.to(tenantRoom(tenantId)).emit('session:expired', { reason: 'revoked' });
      this.server?.in(tenantRoom(tenantId)).disconnectSockets(true);
    });
  }

  /** Make all of a user's sockets (on every node) join / leave a conversation room. */
  joinConversation(
    tenantId: string,
    userId: string,
    conversationId: string,
    /** Apps whose sessions must not follow it (`appsHiding`). */
    hidden: PartnerProduct[] = [],
  ) {
    this.safe(() =>
      this.server
        ?.in(userRoom(tenantId, userId))
        .except(hidden.map((p) => viaRoom(tenantId, p)))
        .socketsJoin(conversationRoom(tenantId, conversationId)),
    );
  }
  leaveConversation(tenantId: string, userId: string, conversationId: string) {
    this.safe(() =>
      this.server
        ?.in(userRoom(tenantId, userId))
        .socketsLeave(conversationRoom(tenantId, conversationId)),
    );
  }
  /** Signs a person out of every live connection (platform safety ban or suspension). */
  disconnectUser(tenantId: string, userId: string) {
    this.safe(async () => {
      this.server?.to(userRoom(tenantId, userId)).emit('session:expired', { reason: 'revoked' });
      this.server?.in(userRoom(tenantId, userId)).disconnectSockets(true);
    });
  }

  disconnectSession(tenantId: string, userId: string, sessionId: string) {
    this.safe(async () => {
      const sockets = await this.server?.in(userRoom(tenantId, userId)).fetchSockets();
      for (const s of sockets ?? []) {
        if ((s.data as { ctx?: { sessionId: string } }).ctx?.sessionId === sessionId) {
          s.emit('session:expired', { reason: 'revoked' });
          s.disconnect(true);
        }
      }
    });
  }

  /**
   * Session ids with a connected socket for this user (on any node). socket.io drops a
   * socket that misses its ping timeout, so a backgrounded app stops counting quickly.
   */
  async liveSessions(tenantId: string, userId: string): Promise<Set<string>> {
    try {
      const sockets = (await this.server?.in(userRoom(tenantId, userId)).fetchSockets()) ?? [];
      return new Set(
        sockets
          // An app that said it went to the background can't show banners itself.
          .filter((s) => (s.data as { activity?: string }).activity !== 'background')
          .map((s) => (s.data as { ctx?: { sessionId: string } }).ctx?.sessionId)
          .filter((id): id is string => !!id),
      );
    } catch {
      return new Set(); // Unknown: prefer sending a push over silently dropping it.
    }
  }

  private safe(fn: () => unknown) {
    try {
      const r = fn();
      if (r instanceof Promise)
        r.catch((e: Error) => this.logger.warn(`emit failed: ${e.message}`));
    } catch (e) {
      this.logger.warn(`emit failed: ${(e as Error).message}`);
    }
  }
}
