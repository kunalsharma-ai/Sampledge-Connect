import { io, type Socket } from 'socket.io-client';
import {
  socketTarget,
  SOCKET_READY_TIMEOUT_MS,
  SOCKET_RENEW_INTERVAL_MS,
  type InboxChangedEvent,
  ERROR_CODES,
  closedBySwitch,
  type Ack,
  type ScheduledMessage,
  type Call,
  type CallRingingEvent,
  type Approval,
  type Board,
  type WorkComment,
  type Task,
  type Meeting,
  type MeetingReminderEvent,
  type AckReceiptRequest,
  type ApiError,
  type ClientToServerEvents,
  type Conversation,
  type Message,
  type Notification,
  type Receipt,
  type SendMessageAck,
  type SendMessageRequest,
  type SetReactionRequest,
  type ServerToClientEvents,
  type SyncRequest,
  type SyncResponse,
  type MeetingsArea,
  type TenantArea,
  type AiProposal,
  type Reminder,
  type TypingActivity,
  type TypingEvent,
} from '@sampledge/contracts';
import type {
  GifPrefs,
  JourneyChangedEvent,
  KhChangedEvent,
  KhCursorEvent,
  KhPresenceEvent,
  CelebrationChangedEvent,
  NetworkChangedEvent,
  PlatformChangedEvent,
  BusinessChangedEvent,
  SystemChangedEvent,
  VoiceChangedEvent,
  HubChangedEvent,
  LiveChange,
  LiveInputMessage,
  LiveReaction,
  LiveSnap,
  LiveView,
  ComplianceChangedEvent,
  MatchFinder,
  RoomView,
  Stroke,
} from '@sampledge/contracts';
import type {
  NotificationPrefs,
  OnlineAlertEvent,
  PresenceActivity,
  PresenceSettings,
  PresenceView,
} from '@sampledge/contracts';

/** Raised for transport-level failures (no response). Always retryable. */
export class NetworkError extends Error {
  readonly retryable = true;
}

/** Raised when the server answered with an ApiError. */
export class ServerError extends Error {
  constructor(readonly error: ApiError) {
    super(error.message);
  }
}

export interface RealtimeHandlers {
  /** `updated`: an edit, deletion or other change to a message that already existed. */
  onMessage(m: Message, updated?: boolean): void;
  onReceipt(r: Receipt): void;
  onTyping(e: TypingEvent): void;
  onPresence(e: PresenceView): void;
  /** You changed your presence privacy or Away delay on another device (optional). */
  onPresenceSettings?(s: PresenceSettings): void;
  onConversation(c: Conversation): void;
  onRevoked(conversationId: string): void;
  /** A public channel deleted for everyone came back: resync the conversation list (optional). */
  onRestored?(conversationId: string): void;
  onConnectionChange(connected: boolean): void;
  onSessionExpired(): void;
  /** In-app notification events for the signed-in user (optional for transports that lack them). */
  onNotification?(e: NotificationEvent): void;
  /** Call lifecycle events (optional for transports that lack them). */
  onCall?(e: CallEvent): void;
  /** Meeting invites/changes and reminders (optional for transports that lack them). */
  onMeeting?(e: MeetingEvent): void;
  /** A Client Inbox conversation the user can see changed (optional). */
  onInbox?(e: InboxChangedEvent): void;
  /** One of the caller's scheduled messages changed. */
  onScheduled?(s: ScheduledMessage): void;
  /** Task and approval changes for the signed-in user (optional). */
  onWork?(e: WorkEvent): void;
  /** SampConnect Network changes (requests, follows, statuses, communities) for the signed-in user. */
  onNetwork?(e: NetworkChangedEvent): void;
  /** A picture of the live game that is open, 20 times a second (docs/games-live.md). */
  onLiveGame?(s: LiveSnap): void;
  /** Saved messages, people, organization settings and projects changed (optional). */
  onChange?(e: ChangeEvent): void;
}

/**
 * Something changed that the app keeps outside the message store. Screens refetch the
 * affected data. `reconnected` means live events may have been missed: refetch everything shown.
 */
export type ChangeEvent =
  | { type: 'bookmark'; messageId: string; conversationId: string; saved: boolean }
  | { type: 'pollVote'; messageId: string; optionIds: string[] }
  /** Your recent searches changed on one of your devices. */
  | { type: 'searchRecent'; recent: string[]; saving?: boolean }
  | { type: 'icons' }
  | { type: 'chatTheme'; themeId: string | null; refetch?: boolean }
  | {
      type: 'appearance';
      appearance: ({ palette: string; mode: string } & Record<string, unknown>) | null;
    }
  /** Your saved zone themes changed on one of your devices (docs/trinity-themes.md). */
  | { type: 'zoneThemes' }
  /** Your keyboard shortcuts changed on one of your devices (docs/shortcuts.md). */
  | { type: 'shortcuts'; prefs: unknown }
  /** Your translation preferences changed on one of your devices (docs/translation.md). */
  | { type: 'translation'; prefs: unknown }
  /** Your notification settings changed on one of your devices (docs/notifications.md). */
  | { type: 'notificationPrefs'; prefs: NotificationPrefs }
  /** "X is online now" pop-up (Team status, docs/team-status.md). */
  | { type: 'onlineAlert'; alert: OnlineAlertEvent }
  /** You starred or unstarred someone in Team status on one of your devices. */
  | { type: 'teamFavourites'; favourites: string[] }
  /** Scan Profile: your card, the cards you scanned, or your card insights changed. */
  | { type: 'scanProfile'; area: 'card' | 'scanned' | 'insights' }
  /** Your storage use or share changed (docs/storage-quotas.md). */
  | { type: 'storage'; usedBytes: number; limitBytes: number | null }
  /** Your app language changed on one of your devices (null: follow each device). */
  | { type: 'language'; language: string | null }
  /** Chat settings (archive, filter chips) changed on one of your devices. */
  | { type: 'chatPrefs'; keepArchived: boolean; showFilters?: boolean }
  /** One of your "Remind me" reminders was set, moved, cancelled or fired. */
  | { type: 'reminder'; reminder: Reminder }
  | { type: 'directory'; userId: string }
  | { type: 'tenant'; area: TenantArea }
  | { type: 'project'; projectId: string }
  /** One of my AI drafts was created, sent or dismissed (on any of my devices). */
  | { type: 'aiProposal'; proposal: AiProposal }
  /** I dismissed or restored a suggested task (on any of my devices). */
  | { type: 'aiSuggestion'; suggestionId: string; dismissed: boolean }
  | { type: 'meetings'; area: MeetingsArea }
  | { type: 'calendar'; area: 'blocks' | 'prefs' | 'sync' }
  | { type: 'recording'; recordingId: string; conversationId: string; deleted: boolean }
  /** Call Recordings & Transcripts: a record, its recording, transcript or a note changed. */
  | { type: 'callRecord'; recordId: string; callId: string; noteId?: string; deleted?: boolean }
  /** Your call history changed (a call you're in, or Calls opened/removed/cleared on a device). */
  | {
      type: 'callLog';
      reason: 'call' | 'seen' | 'removed' | 'cleared';
      callIds: string[];
      missedUnseen?: number;
    }
  /** Your Contacts changed on one of your devices (a favourite, your number's privacy). */
  | { type: 'contacts'; scope: 'favourites' | 'me' | 'list' | 'removed' }
  /** Minutes of a call in this conversation were made, edited, shared or deleted. */
  | {
      type: 'minutes';
      minutesId: string;
      callId: string;
      conversationId: string;
      revision: number;
      deleted: boolean;
    }
  /** A transcript finished, was translated, corrected or checked. */
  | { type: 'transcript'; attachmentId: string; conversationId: string; revision: number }
  /** A module record in this conversation was linked or updated, or a record action ran. */
  | {
      type: 'records';
      conversationId: string;
      linkId: string;
      reason: 'linked' | 'updated' | 'action';
    }
  /** Platform operators: the SampConnect Network report queue or suspensions changed. */
  | { type: 'moderation'; scope: 'reports' | 'suspensions' }
  /** Console Admins: an area of the SampConnect Console changed (`me`: your own role). */
  | { type: 'platform'; area: PlatformChangedEvent['area']; tenantId?: string }
  /** Platform safety (docs/safety.md): your standing changed, or someone asked for help. */
  | ({ type: 'safety' } & import('@sampledge/contracts').SafetyChangedEvent)
  /** A held file or link was decided, or the security queue changed (docs/security.md). */
  | { type: 'security'; event: import('@sampledge/contracts').SecurityChangedEvent }
  /** Maintenance or announcements changed (docs/maintenance.md). */
  | ({ type: 'system' } & SystemChangedEvent)
  /** Your plan, its features or your usage changed: refetch GET /v1/me/entitlements. */
  | { type: 'entitlements'; reason: 'plan' | 'catalogue' | 'override' | 'usage' }
  /** Business (docs/business.md): access, profile or CRM records changed. */
  | { type: 'business'; area: BusinessChangedEvent['area']; id?: string }
  /** A Help center query you asked or handle changed (any device, admins, support). */
  | { type: 'support'; queryId: string }
  /** The Samp apps' names, logos or colours changed: refetch GET /v1/me/samp-apps (docs/app-chats.md). */
  | { type: 'sampApps' }
  /** Public ideas or a team's Your Voice settings changed (docs/your-voice.md). */
  | ({ type: 'voice' } & VoiceChangedEvent)
  /** Community Hub: a post, channel or the hub's settings changed (docs/community-hub.md). */
  | ({ type: 'hub' } & HubChangedEvent)
  /** Security & Compliance changed (people with compliance access; docs/compliance.md). */
  | { type: 'compliance'; area: ComplianceChangedEvent['area'] }
  /** Birthdays, wishes, achievements or celebration settings changed (docs/celebrations.md). */
  | { type: 'celebration'; scope: CelebrationChangedEvent['scope']; userId?: string }
  /** A game room you're in changed (docs/games-hub.md). */
  | { type: 'gameRoom'; room: RoomView }
  /** Finding an opponent moved on (docs/multiplayer.md). */
  | { type: 'gameMatch'; finder: MatchFinder }
  /** Somebody waits for an opponent in the game you are playing alone. */
  | { type: 'gameWaiting'; game: string | null; name?: string; key?: string; roomId?: string }
  | { type: 'gameLobby' }
  | { type: 'gameChallenges'; mine: import('@sampledge/contracts').MyChallenges }
  | { type: 'gameParty'; mine: import('@sampledge/contracts').MyParty }
  | { type: 'gameWatch'; news: import('@sampledge/contracts').WatchNews }
  /** Sketch and guess: new strokes for a room you're in. */
  | { type: 'gameDraw'; roomId: string; round: number; strokes: Stroke[]; clear?: boolean }
  /** Your games (scores, saved puzzles, prefs) or the workspace's game settings changed. */
  | {
      type: 'games';
      scope: 'me' | 'settings' | 'competition' | 'names' | 'brain' | 'teams' | 'tournaments';
    }
  /** Company game leaderboards may have moved (throttled per workspace). */
  | { type: 'gameRanks' }
  | { type: 'streaks'; scope: 'me' | 'friends' }
  | { type: 'avatar'; scope: 'me' }
  /** Something in your Creative Studio was saved or deleted (docs/creative-studio.md). */
  | { type: 'creative'; scope?: 'library' }
  /** Your GIF favourites, recents or searches changed on another device (docs/gifs.md). */
  | { type: 'gifs'; prefs: GifPrefs }
  | { type: 'studio'; scope: 'designs' | 'prefs' }
  | ({ type: 'knowledge' } & KhChangedEvent)
  /** Who has a note open, and where their caret is (docs/knowledge-hub.md → Working together). */
  | ({ type: 'knowledgePresence' } & KhPresenceEvent)
  | ({ type: 'knowledgeCursor' } & KhCursorEvent)
  /** My Calendar events or settings, or the occasion theme rules (docs/my-calendy.md). */
  /** Learning Hub: the console changed its look or its articles. */
  | { type: 'learning' }
  | { type: 'calendy'; scope: 'events' | 'prefs' | 'seasons' | 'world'; eventId?: string }
  /** My Journey (docs/my-journey.md): your own records, or what is shared with you. */
  | ({ type: 'journey' } & JourneyChangedEvent)
  /** Your Vault changed (docs/vault.md): files, folders or the backup reminder. */
  | { type: 'vault'; scope: 'files' | 'folders' | 'prefs' }
  /** A notification is no longer active (an invite was accepted, declined or the game ended). */
  | { type: 'notificationDone'; messageId: string; doneLabel: string }
  /** Social publishing: your connected accounts or a publishing job changed (docs/social-publishing.md). */
  | { type: 'social'; scope: 'accounts' | 'posts' | 'library'; postId?: string; company?: boolean }
  /** VibeLive (docs/vibelive.md): the broadcast this device has open, or who is live. */
  | ({ type: 'live' } & LiveChange)
  | { type: 'reconnected' }
  | { type: 'action'; key: string; ok: boolean; result?: unknown; error?: ApiError };

export type WorkEvent =
  | { type: 'task'; task: Task }
  | { type: 'approval'; approval: Approval }
  | { type: 'board'; board: Board }
  | { type: 'board_removed'; boardId: string }
  | { type: 'comment'; comment: WorkComment };

export type MeetingEvent =
  { type: 'upsert'; meeting: Meeting } | { type: 'reminder'; reminder: MeetingReminderEvent };

export type CallEvent =
  | { type: 'ringing'; ringing: CallRingingEvent }
  | { type: 'updated'; call: Call }
  | { type: 'ended'; call: Call }
  /** You declined on another device (while hiding declines): stop ringing here. */
  | { type: 'ring-stop'; callId: string };

export type NotificationEvent =
  | { type: 'new'; notification: Notification }
  | { type: 'read'; unreadCount: number }
  /** Deleted on another device (docs/delete-controls.md): drop them, or all of them. */
  | { type: 'deleted'; notificationIds: string[] | 'all' };

/** What the engine needs from the network. Implemented over Socket.IO + fetch, and faked in tests. */
export interface Transport {
  send(req: SendMessageRequest): Promise<SendMessageAck>;
  sync(req: SyncRequest): Promise<SyncResponse>;
  ackReceipt(req: AckReceiptRequest): Promise<Receipt>;
  react?(req: SetReactionRequest): Promise<Message>;
  setTyping?(conversationId: string, typing: boolean, activity?: TypingActivity): void;
  /** Tell the server whether this app is being used (presence; docs/presence.md). */
  setActivity?(state: PresenceActivity): void;
  /** Knowledge Hub: this device has a note open. Null when there is no live connection. */
  openNote?(itemId: string, editing: boolean): Promise<(KhPresenceEvent & { key: string }) | null>;
  closeNote?(itemId: string): void;
  noteCursor?(itemId: string, anchor: number | null, head: number | null): void;
  /** VibeLive: this device has a broadcast open. Null when there is no live connection. */
  enterLive?(liveId: string): Promise<LiveView | null>;
  leaveLive?(liveId: string): void;
  reactLive?(liveId: string, kind: LiveReaction, n: number): void;
  /** A live game: what this player's hands do. Dropped when there is no connection. */
  playLive?(m: LiveInputMessage): void;
  /** Any authenticated REST call (used by the action queue). */
  request?<T>(method: string, path: string, body?: unknown): Promise<T>;
  connect?(handlers: RealtimeHandlers): void;
  disconnect?(): void;
  readonly connected?: boolean;
  /**
   * Asks the server to answer within `timeoutMs`. False when it doesn't: the link is dead
   * (typically after the device slept) and has been closed, so a reconnect can start at once.
   */
  checkLink?(timeoutMs: number): Promise<boolean>;
}

export interface HttpSocketTransportOptions {
  baseUrl: string;
  /** Returns a currently valid access token (refreshing if needed), or null if signed out. */
  getAccessToken(): Promise<string | null>;
  fetch?: typeof fetch;
  /** Something the person did was refused by the server (never for reads). */
  onRefused?(e: ApiError): void;
  /** SampConnect was switched off for everybody or for this person (docs/master-console.md → Switches). */
  onClosed?(message: string): void;
  /** Request timeout; a hung request is treated as a network failure. */
  timeoutMs?: number;
}

/**
 * Production transport: Socket.IO for sends and live events when connected,
 * REST fallback for sends, REST for sync. Socket reconnection is driven by the
 * engine (exponential backoff with jitter), not by socket.io's own retry loop.
 */
export class HttpSocketTransport implements Transport {
  private socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  private handlers: RealtimeHandlers | null = null;

  constructor(private readonly opts: HttpSocketTransportOptions) {}

  get connected(): boolean {
    return this.socket?.connected ?? false;
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let token: string | null;
    try {
      token = await this.opts.getAccessToken();
    } catch (e) {
      // Could not refresh because the network is down: that's a network failure, not an auth one.
      throw new NetworkError((e as Error).message);
    }
    if (!token) throw new ServerError({ code: 'SESSION_EXPIRED', message: 'Not signed in' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.opts.timeoutMs ?? 15_000);
    let res: Response;
    try {
      res = await (this.opts.fetch ?? fetch)(this.opts.baseUrl + path, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (e) {
      throw new NetworkError((e as Error).message);
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text().catch(() => '');
    let json: unknown;
    try {
      json = text ? (JSON.parse(text) as unknown) : undefined;
    } catch {
      // A proxy or gateway page (HTML) instead of the API's JSON.
      json = undefined;
    }
    if (!res.ok) {
      const err = (json as { error?: ApiError } | undefined)?.error;
      if (err && err.code in ERROR_CODES) {
        this.noticeClosed(err);
        if (method !== 'GET') this.opts.onRefused?.(err);
        throw new ServerError(err);
      }
      throw new ServerError({
        code: res.status >= 500 ? 'UNAVAILABLE' : 'INTERNAL',
        message: `HTTP ${res.status}`,
      });
    }
    return json as T;
  }

  private async emit<T>(
    event:
      | 'message:send'
      | 'receipt:ack'
      | 'reaction:set'
      | 'session:renew'
      | 'link:check'
      | 'knowledge:open'
      | 'live:enter',
    payload: unknown,
    timeoutMs = this.opts.timeoutMs ?? 15_000,
  ): Promise<T> {
    const s = this.socket!;
    let ack: Ack<T>;
    try {
      const emitter = s.timeout(timeoutMs) as unknown as {
        emitWithAck(ev: string, p: unknown): Promise<Ack<T>>;
      };
      ack = await emitter.emitWithAck(event, payload);
    } catch (e) {
      throw new NetworkError((e as Error).message);
    }
    if (!ack.ok) {
      this.noticeClosed(ack.error);
      this.opts.onRefused?.(ack.error);
      throw new ServerError(ack.error);
    }
    return ack.data;
  }

  send(req: SendMessageRequest): Promise<SendMessageAck> {
    if (this.connected) return this.emit('message:send', req);
    return this.request(
      'POST',
      `/v1/conversations/${encodeURIComponent(req.conversationId)}/messages`,
      req,
    );
  }

  sync(req: SyncRequest): Promise<SyncResponse> {
    return this.request('POST', '/v1/sync', req);
  }

  ackReceipt(req: AckReceiptRequest): Promise<Receipt> {
    if (this.connected) return this.emit('receipt:ack', req);
    return this.request('POST', '/v1/messages/receipts', req);
  }

  react(req: SetReactionRequest): Promise<Message> {
    if (this.connected) return this.emit('reaction:set', req);
    return this.request(
      req.op === 'add' ? 'PUT' : 'DELETE',
      `/v1/messages/${encodeURIComponent(req.messageId)}/reactions/${encodeURIComponent(req.emoji)}`,
    );
  }

  setTyping(conversationId: string, typing: boolean, activity?: TypingActivity) {
    this.socket?.emit('typing:set', { conversationId, typing, activity });
  }

  setActivity(state: PresenceActivity) {
    if (this.socket?.connected) this.socket.emit('presence:activity', { state });
  }

  async openNote(itemId: string, editing: boolean) {
    return this.connected
      ? this.emit<KhPresenceEvent & { key: string }>('knowledge:open', { itemId, editing })
      : null;
  }
  closeNote(itemId: string) {
    this.socket?.emit('knowledge:close', { itemId });
  }
  noteCursor(itemId: string, anchor: number | null, head: number | null) {
    if (this.socket?.connected) this.socket.emit('knowledge:cursor', { itemId, anchor, head });
  }

  async enterLive(liveId: string) {
    return this.connected ? this.emit<LiveView>('live:enter', { liveId }) : null;
  }
  leaveLive(liveId: string) {
    this.socket?.emit('live:leave', { liveId });
  }
  reactLive(liveId: string, kind: LiveReaction, n: number) {
    if (this.socket?.connected) this.socket.emit('live:react', { liveId, kind, n });
  }
  playLive(m: LiveInputMessage) {
    if (this.socket?.connected) this.socket.volatile.emit('game-live:input', m);
  }

  /**
   * The connection is "up" for the engine only once the server has joined its rooms
   * (`session:ready`), so the catch-up sync can't miss an event sent in between.
   */
  private ready = false;
  private readyTimer: ReturnType<typeof setTimeout> | null = null;
  private renewTimer: ReturnType<typeof setInterval> | null = null;
  /** The access token the server holds for this connection. */
  private tokenInUse: string | null = null;

  private markReady() {
    if (this.readyTimer) clearTimeout(this.readyTimer);
    this.readyTimer = null;
    if (this.ready || !this.socket?.connected) return;
    this.ready = true;
    if (this.renewTimer) clearInterval(this.renewTimer);
    this.renewTimer = setInterval(() => void this.renewToken(), SOCKET_RENEW_INTERVAL_MS);
    this.handlers?.onConnectionChange(true);
  }

  private markDown() {
    if (this.readyTimer) clearTimeout(this.readyTimer);
    if (this.renewTimer) clearInterval(this.renewTimer);
    this.readyTimer = null;
    this.renewTimer = null;
    this.ready = false;
  }

  /**
   * Gives the server the newest access token for this session, so the connection isn't cut
   * off with `session:expired` when the one it connected with runs out (it was dropped and
   * rebuilt every 15 minutes before, and every screen refetched each time).
   */
  async renewToken(): Promise<void> {
    if (!this.socket?.connected) return;
    let token: string | null;
    try {
      token = await this.opts.getAccessToken();
    } catch {
      return; // no network to refresh with: the server's recheck decides
    }
    if (!token || token === this.tokenInUse || !this.socket?.connected) return;
    try {
      await this.emit('session:renew', { token }, 10_000);
      this.tokenInUse = token;
    } catch {
      /* older server or refused: the old behaviour (expire, then reconnect) still applies */
    }
  }

  async checkLink(timeoutMs: number): Promise<boolean> {
    if (!this.socket?.connected) return false;
    try {
      await this.emit('link:check', {}, timeoutMs);
      return true;
    } catch (e) {
      // No answer in time: the link is dead (the server answers at once). Close it so the
      // engine reconnects now instead of waiting ~40 s for socket.io's ping timeout.
      if (e instanceof NetworkError && this.socket?.connected) this.socket.disconnect();
      return false;
    }
  }

  private noticeClosed(e: ApiError | undefined) {
    if (e && closedBySwitch(e.details)) this.opts.onClosed?.(e.message);
  }

  connect(handlers: RealtimeHandlers) {
    this.handlers = handlers;
    if (this.socket) {
      if (!this.socket.connected) this.socket.connect();
      return;
    }
    // The API base may be a path on this site (`/api`); socket.io needs origin + engine path.
    const t = socketTarget(this.opts.baseUrl, globalThis.location?.origin);
    const s: Socket<ServerToClientEvents, ClientToServerEvents> = io(t.url, {
      path: t.path,
      transports: ['websocket'],
      reconnection: false,
      autoConnect: false,
      auth: (cb) => {
        this.opts.getAccessToken().then(
          (token) => {
            this.tokenInUse = token;
            cb({ token });
          },
          () => cb({ token: null }),
        );
      },
    });
    s.on('connect', () => {
      this.markDown();
      this.readyTimer = setTimeout(() => this.markReady(), SOCKET_READY_TIMEOUT_MS);
    });
    s.on('session:ready', () => this.markReady());
    s.on('disconnect', () => {
      this.markDown();
      this.handlers?.onConnectionChange(false);
    });
    s.on('connect_error', (err) => {
      const { data } = err as Error & { data?: ApiError };
      // An open page that nobody touches hears it here: the live connection is refused.
      this.noticeClosed(data);
      const code = data?.code;
      if (code === 'SESSION_EXPIRED' || code === 'UNAUTHENTICATED')
        this.handlers?.onSessionExpired();
      this.handlers?.onConnectionChange(false);
    });
    s.on('message:new', (m) => this.handlers?.onMessage(m));
    s.on('message:updated', (m) => this.handlers?.onMessage(m, true));
    s.on('receipt:updated', (r) => this.handlers?.onReceipt(r));
    s.on('typing:update', (e) => this.handlers?.onTyping(e));
    s.on('presence:update', (e) => this.handlers?.onPresence(e));
    s.on('presence:settings', (e) => this.handlers?.onPresenceSettings?.(e));
    s.on('conversation:upsert', (c) => this.handlers?.onConversation(c));
    s.on('conversation:revoked', (e) => this.handlers?.onRevoked(e.conversationId));
    s.on('conversation:restored', (e) => this.handlers?.onRestored?.(e.conversationId));
    s.on('session:expired', () => this.handlers?.onSessionExpired());
    s.on('notification:new', (n) =>
      this.handlers?.onNotification?.({ type: 'new', notification: n }),
    );
    s.on('notification:read', (e) =>
      this.handlers?.onNotification?.({ type: 'read', unreadCount: e.unreadCount }),
    );
    s.on('notification:deleted', (e) =>
      this.handlers?.onNotification?.({
        type: 'deleted',
        notificationIds: 'all' in e ? 'all' : e.notificationIds,
      }),
    );
    s.on('call:ringing', (e) => this.handlers?.onCall?.({ type: 'ringing', ringing: e }));
    s.on('call:updated', (call) => this.handlers?.onCall?.({ type: 'updated', call }));
    s.on('call:ended', (call) => this.handlers?.onCall?.({ type: 'ended', call }));
    s.on('call:ring-stop', (e) => this.handlers?.onCall?.({ type: 'ring-stop', callId: e.callId }));
    s.on('meeting:upsert', (meeting) => this.handlers?.onMeeting?.({ type: 'upsert', meeting }));
    s.on('meeting:reminder', (r) => this.handlers?.onMeeting?.({ type: 'reminder', reminder: r }));
    s.on('inbox:changed', (e) => this.handlers?.onInbox?.(e));
    s.on('scheduled:updated', (x) => this.handlers?.onScheduled?.(x));
    s.on('task:upsert', (task) => this.handlers?.onWork?.({ type: 'task', task }));
    s.on('approval:upsert', (approval) => this.handlers?.onWork?.({ type: 'approval', approval }));
    s.on('board:upsert', (board) => this.handlers?.onWork?.({ type: 'board', board }));
    s.on('board:removed', (e) =>
      this.handlers?.onWork?.({ type: 'board_removed', boardId: e.boardId }),
    );
    s.on('work:comment', (comment) => this.handlers?.onWork?.({ type: 'comment', comment }));
    s.on('network:changed', (e) => this.handlers?.onNetwork?.(e));
    s.on('moderation:changed', (e) => this.handlers?.onChange?.({ type: 'moderation', ...e }));
    s.on('platform:changed', (e) => this.handlers?.onChange?.({ type: 'platform', ...e }));
    s.on('system:changed', (e) => this.handlers?.onChange?.({ type: 'system', ...e }));
    s.on('safety:changed', (e) => this.handlers?.onChange?.({ type: 'safety', ...e }));
    s.on('security:changed', (event) => this.handlers?.onChange?.({ type: 'security', event }));
    s.on('game-room:updated', (room) => this.handlers?.onChange?.({ type: 'gameRoom', room }));
    s.on('game-match:updated', (finder) =>
      this.handlers?.onChange?.({ type: 'gameMatch', finder }),
    );
    s.on('game-match:waiting', (e) => this.handlers?.onChange?.({ type: 'gameWaiting', ...e }));
    s.on('game-match:lobby', () => this.handlers?.onChange?.({ type: 'gameLobby' }));
    s.on('game-match:challenges', (mine) =>
      this.handlers?.onChange?.({ type: 'gameChallenges', mine }),
    );
    s.on('game-match:party', (mine) => this.handlers?.onChange?.({ type: 'gameParty', mine }));
    s.on('game-match:watch', (news) => this.handlers?.onChange?.({ type: 'gameWatch', news }));
    s.on('game-room:draw', (e) => this.handlers?.onChange?.({ type: 'gameDraw', ...e }));
    s.on('game-live:state', (snap) => this.handlers?.onLiveGame?.(snap));
    s.on('games:changed', (e) => this.handlers?.onChange?.({ type: 'games', scope: e.scope }));
    s.on('games:ranks', () => this.handlers?.onChange?.({ type: 'gameRanks' }));
    s.on('streaks:changed', (e) => this.handlers?.onChange?.({ type: 'streaks', scope: e.scope }));
    s.on('avatar:changed', (e) => this.handlers?.onChange?.({ type: 'avatar', scope: e.scope }));
    s.on('creative:changed', (e) => this.handlers?.onChange?.({ type: 'creative', ...e }));
    s.on('gifs:changed', (e) => this.handlers?.onChange?.({ type: 'gifs', prefs: e.prefs }));
    s.on('studio:changed', (e) => this.handlers?.onChange?.({ type: 'studio', scope: e.scope }));
    s.on('learning:changed', () => this.handlers?.onChange?.({ type: 'learning' }));
    s.on('calendy:changed', (e) => this.handlers?.onChange?.({ type: 'calendy', ...e }));
    s.on('journey:changed', (e) => this.handlers?.onChange?.({ type: 'journey', ...e }));
    s.on('knowledge:changed', (e) => this.handlers?.onChange?.({ type: 'knowledge', ...e }));
    s.on('knowledge:presence', (e) =>
      this.handlers?.onChange?.({ type: 'knowledgePresence', ...e }),
    );
    s.on('knowledge:cursor', (e) => this.handlers?.onChange?.({ type: 'knowledgeCursor', ...e }));
    s.on('vault:changed', (e) => this.handlers?.onChange?.({ type: 'vault', ...e }));
    s.on('social:changed', (e) => this.handlers?.onChange?.({ type: 'social', ...e }));
    s.on('notification:done', (e) => this.handlers?.onChange?.({ type: 'notificationDone', ...e }));
    s.on('business:changed', (e) => this.handlers?.onChange?.({ type: 'business', ...e }));
    s.on('entitlements:changed', (e) =>
      this.handlers?.onChange?.({ type: 'entitlements', reason: e.reason }),
    );
    s.on('compliance:changed', (e) => this.handlers?.onChange?.({ type: 'compliance', ...e }));
    s.on('live:feed', (e) => this.handlers?.onChange?.({ type: 'live', what: 'feed', ...e }));
    s.on('live:status', (status) =>
      this.handlers?.onChange?.({ type: 'live', what: 'status', liveId: status.liveId, status }),
    );
    s.on('live:viewers', (e) => this.handlers?.onChange?.({ type: 'live', what: 'viewers', ...e }));
    s.on('live:comments', (e) =>
      this.handlers?.onChange?.({ type: 'live', what: 'comments', ...e }),
    );
    s.on('live:comment_removed', (e) =>
      this.handlers?.onChange?.({ type: 'live', what: 'removed', ...e }),
    );
    s.on('live:reactions', (e) =>
      this.handlers?.onChange?.({ type: 'live', what: 'reactions', ...e }),
    );
    s.on('live:comment_reacts', (e) =>
      this.handlers?.onChange?.({ type: 'live', what: 'reacts', ...e }),
    );
    s.on('live:lists', (e) => this.handlers?.onChange?.({ type: 'live', what: 'lists', ...e }));
    s.on('live:you', (you) =>
      this.handlers?.onChange?.({ type: 'live', what: 'you', liveId: you.liveId, you }),
    );
    s.on('samp-apps:changed', () => this.handlers?.onChange?.({ type: 'sampApps' }));
    s.on('hub:changed', (e) => this.handlers?.onChange?.({ type: 'hub', ...e }));
    s.on('voice:changed', (e) => this.handlers?.onChange?.({ type: 'voice', ...e }));
    s.on('support:changed', (e) =>
      this.handlers?.onChange?.({ type: 'support', queryId: e.queryId }),
    );
    s.on('bookmark:updated', (e) => this.handlers?.onChange?.({ type: 'bookmark', ...e }));
    s.on('search:recent', (e) => this.handlers?.onChange?.({ type: 'searchRecent', ...e }));
    s.on('chat-theme:changed', (e) => this.handlers?.onChange?.({ type: 'chatTheme', ...e }));
    s.on('icons:changed', () => this.handlers?.onChange?.({ type: 'icons' }));
    s.on('chat-prefs:changed', (e) => this.handlers?.onChange?.({ type: 'chatPrefs', ...e }));
    s.on('reminder:updated', (reminder) =>
      this.handlers?.onChange?.({ type: 'reminder', reminder }),
    );
    s.on('zone-themes:changed', () => this.handlers?.onChange?.({ type: 'zoneThemes' }));
    s.on('appearance:changed', (e) => this.handlers?.onChange?.({ type: 'appearance', ...e }));
    s.on('notification-prefs:changed', (e) =>
      this.handlers?.onChange?.({ type: 'notificationPrefs', prefs: e.prefs }),
    );
    s.on('presence:online', (alert) => this.handlers?.onChange?.({ type: 'onlineAlert', alert }));
    s.on('team-status:favourites', (e) =>
      this.handlers?.onChange?.({ type: 'teamFavourites', favourites: e.favourites }),
    );
    s.on('scan-profile:changed', (e) =>
      this.handlers?.onChange?.({ type: 'scanProfile', area: e.area }),
    );
    s.on('storage:changed', (e) => this.handlers?.onChange?.({ type: 'storage', ...e }));
    s.on('shortcuts:changed', (e) =>
      this.handlers?.onChange?.({ type: 'shortcuts', prefs: e.prefs }),
    );
    s.on('translation:changed', (e) =>
      this.handlers?.onChange?.({ type: 'translation', prefs: e.prefs }),
    );
    s.on('language:changed', (e) => this.handlers?.onChange?.({ type: 'language', ...e }));
    s.on('poll:myVote', (e) => this.handlers?.onChange?.({ type: 'pollVote', ...e }));
    s.on('directory:updated', (e) => this.handlers?.onChange?.({ type: 'directory', ...e }));
    s.on('tenant:updated', (e) => this.handlers?.onChange?.({ type: 'tenant', ...e }));
    s.on('celebration:changed', (e) => this.handlers?.onChange?.({ type: 'celebration', ...e }));
    s.on('project:changed', (e) => this.handlers?.onChange?.({ type: 'project', ...e }));
    s.on('ai:proposal', (proposal) => this.handlers?.onChange?.({ type: 'aiProposal', proposal }));
    s.on('ai:suggestion', (e) => this.handlers?.onChange?.({ type: 'aiSuggestion', ...e }));
    s.on('meetings:changed', (e) => this.handlers?.onChange?.({ type: 'meetings', ...e }));
    s.on('calendar:changed', (e) => this.handlers?.onChange?.({ type: 'calendar', ...e }));
    s.on('recording:changed', (e) => this.handlers?.onChange?.({ type: 'recording', ...e }));
    s.on('calllog:changed', (e) => this.handlers?.onChange?.({ type: 'callLog', ...e }));
    s.on('callrecord:changed', (e) => this.handlers?.onChange?.({ type: 'callRecord', ...e }));
    s.on('contacts:changed', (e) => this.handlers?.onChange?.({ type: 'contacts', ...e }));
    s.on('record:changed', (e) => this.handlers?.onChange?.({ type: 'records', ...e }));
    s.on('minutes:changed', (e) => this.handlers?.onChange?.({ type: 'minutes', ...e }));
    s.on('transcript:changed', (e) => this.handlers?.onChange?.({ type: 'transcript', ...e }));
    this.socket = s;
    s.connect();
  }

  disconnect() {
    this.markDown();
    this.socket?.disconnect();
  }
}
