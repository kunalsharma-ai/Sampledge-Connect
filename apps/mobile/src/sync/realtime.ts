import { reportSafety } from '../lib/safetyLock';
import { reportMaintenance } from '../lib/systemNotices';
import { withAbsoluteMedia } from './transport';
import { io, type Socket } from 'socket.io-client';
import {
  apiBaseFor,
  socketTarget,
  SOCKET_READY_TIMEOUT_MS,
  SOCKET_RENEW_INTERVAL_MS,
  type Appearance,
  type MatchFinder,
  type LanguageCode,
  type NotificationPrefs,
  type TranslationPrefs,
  type OnlineAlertEvent,
  type SupportChangedEvent,
  type VoiceChangedEvent,
  type LiveChange,
  type LiveInputMessage,
  type LiveReaction,
  type LiveSnap,
  type LiveView,
  type RoomView,
  type Stroke,
  type TypingActivity,
  type TypingEvent,
} from '@sampledge/contracts';
import type { GifPrefs } from '@sampledge/contracts';
import type {
  CallLogChangedEvent,
  CallRecordChangedEvent,
  InboxChangedEvent,
  MinutesChangedEvent,
  TranscriptChangedEvent,
  ModerationChangedEvent,
  PlatformChangedEvent,
  SafetyChangedEvent,
  SecurityChangedEvent,
  SystemChangedEvent,
  ComplianceChangedEvent,
  NetworkChangedEvent,
  CalendyChangedEvent,
  HubChangedEvent,
  JourneyChangedEvent,
  CelebrationChangedEvent,
  ContactsChangedEvent,
  Ack,
  ApiError,
  AckReceiptRequest,
  Call,
  CallRingingEvent,
  MeetingReminderEvent,
  ClientToServerEvents,
  Message,
  PresenceView,
  PresenceSettings,
  PresenceActivity,
  Receipt,
  SendMessageAck,
  SendMessageRequest,
  ServerToClientEvents,
  SetReactionRequest,
  ScheduledMessage,
  Task,
  Approval,
  TenantArea,
  BookingPage,
  BookingProfile,
  ChatThemeId,
  MeetingsArea,
  BusinessChangedEvent,
} from '@sampledge/contracts';
import type { LocalStore } from '../db/store';
import { Emitter } from '../lib/emitter';
import type { ServerNotification } from './notificationTypes';
import { TransportError, failureKind } from './transport';

export type SocketState = 'disconnected' | 'connecting' | 'connected';

type RealtimeEvents = {
  state: SocketState;
  typing: TypingEvent;
  /** Someone's presence as you may see it (docs/presence.md). */
  presence: PresenceView;
  /** You changed your presence privacy or Away delay on another device. */
  presenceSettings: PresenceSettings;
  /** Server says the token is no longer valid. */
  sessionExpired: undefined;
  /** Something arrived that the cursor sync should confirm (missed-event recovery). */
  needsSync: undefined;
  /** A mention or reply for you (also sent to your other devices). */
  notification: ServerNotification;
  /** Another of your devices marked notifications read. */
  notificationsRead: { unreadCount: number };
  /** Deleted on another device (docs/delete-controls.md). */
  notificationsDeleted: { notificationIds: string[] | 'all' };
  callRinging: CallRingingEvent;
  /** A call changed or ended (sent to the conversation's members). */
  callUpdated: Call;
  callRingStop: { callId: string };
  /** Your call history changed (a call you're in, or Calls opened/removed/cleared on a device). */
  callLog: CallLogChangedEvent;
  callRecord: CallRecordChangedEvent;
  /** A meeting you attend starts soon. */
  meetingReminder: MeetingReminderEvent;
  /** One of your scheduled messages changed (sent, failed, edited on another device). */
  scheduledUpdated: ScheduledMessage;
  /** A task or approval you are involved in was created or changed. */
  work: { kind: 'task'; task: Task } | { kind: 'approval'; approval: Approval };
  /** A board, or the comments of a task or approval, changed (Tasks & Approvals hub). */
  workHub: { kind: 'board' | 'comment' };
  /** You saved or unsaved a message (on this or another of your devices). */
  bookmark: { messageId: string; conversationId: string; saved: boolean };
  /** Your own choice in a poll changed (the only live source of it in anonymous polls). */
  myVote: { messageId: string; optionIds: string[] };
  /** Someone in the organization joined, changed role or status, or edited their profile. */
  directory: { userId: string };
  /** An organization-wide setting changed (branding, billing, integrations, AI, recordings). */
  tenant: { area: TenantArea };
  /** A project was created or changed. */
  project: { projectId: string };
  /** A booking page you host was created, changed or deleted (page is null when deleted). */
  booking: { bookingPageId: string; page: BookingPage | null };
  bookingProfile: { profile: BookingProfile };
  /** You picked a chat theme on one of your devices. */
  chatTheme: { themeId: string | null; refetch?: boolean };
  /** Your saved panel themes changed on one of your devices (docs/trinity-themes.md). */
  zoneThemes: null;
  /** Your icon collections or uploads changed (docs/iconverse.md). */
  icons: Record<string, never>;
  /** Archived Chats setting or one of your reminders changed (docs/chat-spaces.md). */
  chatSpaces: { area: 'prefs' | 'reminders' };
  /** You picked an app palette or light/dark mode on one of your devices. */
  appearance: { appearance: Appearance | null };
  notificationPrefs: { prefs: NotificationPrefs };
  /** "X is online now" pop-up (docs/team-status.md). */
  onlineAlert: OnlineAlertEvent;
  /** You starred or unstarred someone in Team status on one of your devices. */
  teamFavourites: { favourites: string[] };
  /** Scan Profile: your card, the cards you scanned or your card's insights changed. */
  scanProfile: { area: 'card' | 'scanned' | 'insights' };
  storage: { usedBytes: number; limitBytes: number | null };
  /** Business access, profile or CRM changed (docs/business.md). */
  business: BusinessChangedEvent;
  /** You picked an app language on one of your devices (null: follow each device). */
  language: { language: LanguageCode | null };
  translationPrefs: { prefs: TranslationPrefs };
  /** Your recent searches changed on one of your devices. */
  searchRecent: { recent: string[]; saving?: boolean };
  /** GIF favourites, recents or searches changed on one of your devices (docs/gifs.md). */
  gifPrefs: { prefs: GifPrefs };
  /** Something in your Creative Studio was saved or deleted (docs/creative-studio.md). */
  creative: { scope?: 'library' };
  /** Your booking pages or working hours changed (on any of your devices). */
  meetingsChanged: { area: MeetingsArea };
  /** Calendar blocks, calendar preferences or SampForce sync state changed. */
  calendar: { area: 'blocks' | 'prefs' | 'sync' };
  /** A meeting you can see was created or changed. */
  meetingUpsert: { meetingId: string };
  /** Minutes of a call in one of your conversations were made, edited, shared or deleted. */
  minutes: MinutesChangedEvent;
  /** A recording transcript was corrected, checked or translated. */
  transcript: TranscriptChangedEvent;
  /** Something in your SampConnect Network changed (on any device, or by someone else). */
  network: NetworkChangedEvent;
  celebration: CelebrationChangedEvent;
  /** My Calendar events or settings, or the occasion theme rules (docs/my-calendy.md). */
  calendy: CalendyChangedEvent;
  /** The console changed the Learning Hub (docs/learning-hub.md). */
  learning: undefined;
  /** My Journey: yours, or something shared with you (docs/my-journey.md). */
  journey: JourneyChangedEvent;
  /** Your Contacts changed on one of your devices (favourites, your number). */
  contacts: ContactsChangedEvent;
  /** Platform operators: the SampConnect Network report queue or suspensions changed. */
  moderation: ModerationChangedEvent;
  /** Console Admins: an area of the SampConnect Console changed (`me`: your own role). */
  platform: PlatformChangedEvent;
  /** Platform safety (docs/safety.md): your standing changed, or support to show. */
  safety: SafetyChangedEvent;
  /** A held file or link was decided, or the queue changed (docs/security.md). */
  security: SecurityChangedEvent;
  /** Maintenance or announcements changed (docs/maintenance.md). */
  system: SystemChangedEvent;
  /** Your plan, its features or your usage changed (docs/entitlements.md). */
  entitlements: { reason: 'plan' | 'catalogue' | 'override' | 'usage' };
  compliance: ComplianceChangedEvent;
  /** A Client Inbox conversation you can see changed (or you read it on another device). */
  inbox: InboxChangedEvent;
  /** A Your Voice submission you sent or handle changed. */
  support: SupportChangedEvent;
  /** The Samp apps' names, logos or colours changed (docs/app-chats.md). */
  sampApps: undefined;
  /** Community Hub (docs/community-hub.md): a channel, post, comment or setting changed. */
  hub: HubChangedEvent;
  /** Your Voice: an idea or its settings changed. */
  voice: VoiceChangedEvent;
  /** VibeLive (docs/vibelive.md): the broadcast open on this phone, or who is live. */
  live: LiveChange;
  /** Games hub (docs/games-hub.md): a room you're in, sketch strokes, your games or the rules. */
  gameRoom: RoomView;
  /** Where everything is in the live game that is open (docs/games-live.md). */
  gameLive: LiveSnap;
  gameDraw: { roomId: string; round: number; strokes: Stroke[]; clear?: boolean };
  games: { scope: 'me' | 'settings' | 'competition' | 'names' | 'brain' | 'teams' | 'tournaments' };
  gameRanks: { at: number };
  /** Find an Opponent (docs/multiplayer.md): your search, and somebody waiting for your game. */
  gameMatch: MatchFinder;
  gameWaiting: { game: string | null; name?: string; key?: string; roomId?: string };
  gameLobby: { at: number };
  gameChallenges: import('@sampledge/contracts').MyChallenges;
  gameParty: import('@sampledge/contracts').MyParty;
  gameWatch: import('@sampledge/contracts').WatchNews;
  streaks: { scope: 'me' | 'friends' };
  avatar: { scope: 'me' };
  studio: { scope: 'designs' | 'prefs' };
  knowledge: import('@sampledge/contracts').KhChangedEvent;
  vault: import('@sampledge/contracts').VaultChangedEvent;
  /** Social publishing: your accounts or posts changed (docs/social-publishing.md). */
  social: { scope: 'accounts' | 'posts' | 'library'; postId?: string; company?: boolean };
};

/**
 * Socket.IO link for low-latency delivery. Every event it receives is also recoverable
 * through cursor sync, which runs after each (re)connect, so a dropped event is never lost.
 */
export class RealtimeClient {
  readonly events = new Emitter<RealtimeEvents>();
  private socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  private _state: SocketState = 'disconnected';

  constructor(
    private readonly url: string,
    private readonly store: LocalStore,
    private readonly getToken: () => Promise<string | undefined>,
    /** Any news from the server, before it is handled. */
    private readonly onNews: () => void = () => undefined,
  ) {}

  get state(): SocketState {
    return this._state;
  }

  connect(): void {
    if (this.socket) {
      this.expired = null;
      if (!this.socket.connected) this.socket.connect();
      return;
    }
    // The API, and its socket, live under /api on the server address.
    const target = socketTarget(apiBaseFor(this.url));
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(target.url, {
      path: target.path,
      transports: ['websocket'],
      // Called on every (re)connect attempt so a refreshed token is always used.
      auth: (cb) =>
        void this.getToken().then(
          (token) => {
            this.tokenInUse = token;
            cb({ token });
          },
          // Without an answer the attempt would hang forever; refused, it is tried again.
          () => cb({}),
        ),
      reconnection: true,
      reconnectionDelay: 1_000,
      // Short enough that a phone back online rings for a call already under way.
      reconnectionDelayMax: 8_000,
      randomizationFactor: 0.5, // jitter
    });
    this.socket = socket;
    this.setState('connecting');
    // "Connected" (and the catch-up sync) only once the server has joined this connection's
    // rooms (`session:ready`), so nothing sent in between is missed (docs/sync-coverage.md → Staying live).
    let readyTimer: ReturnType<typeof setTimeout> | null = null;
    const ready = () => {
      if (readyTimer) clearTimeout(readyTimer);
      readyTimer = null;
      if (!socket.connected || this._state === 'connected') return;
      // The server assumes a new connection is in use; correct it if this phone isn't.
      if (this.activity !== 'active') socket.emit('presence:activity', { state: this.activity });
      this.refusals = 0;
      this.setState('connected');
      this.startRenewing();
      this.events.emit('needsSync', undefined);
    };
    socket.onAny(() => this.onNews());
    socket.on('connect', () => {
      if (readyTimer) clearTimeout(readyTimer);
      readyTimer = setTimeout(ready, SOCKET_READY_TIMEOUT_MS);
    });
    socket.on('session:ready', ready);
    socket.on('disconnect', (reason) => {
      if (readyTimer) clearTimeout(readyTimer);
      readyTimer = null;
      this.stopRenewing();
      this.setState('disconnected');
      if (reason === 'io server disconnect') this.retryRefused(socket);
    });
    socket.io.on('reconnect_attempt', () => this.setState('connecting'));
    socket.on('connect_error', (err) => {
      // Switched off or under maintenance: an open app hears it here first.
      const { data } = err as Error & { data?: ApiError };
      if (data) reportMaintenance(data.details, data.message);
      this.setState('disconnected');
      if (!socket.active) this.retryRefused(socket);
    });

    socket.on('message:new', (m) => void this.store.applyServerMessages([m]));
    socket.on('message:updated', (m) => void this.store.applyServerMessages([m]));
    socket.on('receipt:updated', (r) => void this.store.applyReceipts([r]));
    socket.on('conversation:upsert', (c) => {
      void this.store.upsertConversations([c]);
      this.events.emit('needsSync', undefined);
    });
    socket.on(
      'conversation:revoked',
      ({ conversationId }) => void this.store.purgeConversations([conversationId]),
    );
    socket.on('typing:update', (t) => this.events.emit('typing', t));
    socket.on('presence:update', (v) => this.events.emit('presence', v));
    socket.on('presence:settings', (v) => this.events.emit('presenceSettings', v));
    socket.on('notification:new', (n) =>
      this.events.emit('notification', withAbsoluteMedia(n, apiBaseFor(this.url))),
    );
    socket.on('notification:read', (r) => this.events.emit('notificationsRead', r));
    socket.on('notification:deleted', (e) =>
      this.events.emit('notificationsDeleted', {
        notificationIds: 'all' in e ? 'all' : e.notificationIds,
      }),
    );
    // A public channel deleted for everyone came back: the next sync lists it again.
    socket.on('conversation:restored', () => this.events.emit('needsSync', undefined));
    socket.on('call:ringing', (e) => this.events.emit('callRinging', e));
    socket.on('call:updated', (c) => this.events.emit('callUpdated', c));
    socket.on('call:ended', (c) => this.events.emit('callUpdated', c));
    socket.on('call:ring-stop', (e) => this.events.emit('callRingStop', e));
    socket.on('calllog:changed', (e) => this.events.emit('callLog', e));
    socket.on('callrecord:changed', (e) => this.events.emit('callRecord', e));
    socket.on('meeting:upsert', (m) => {
      void this.store.upsertMeetings([m]);
      this.events.emit('meetingUpsert', { meetingId: m.meetingId });
    });
    socket.on('meeting:reminder', (e) => {
      void this.store.upsertMeetings([e.meeting]);
      this.events.emit('meetingReminder', e);
    });
    socket.on('scheduled:updated', (m) => this.events.emit('scheduledUpdated', m));
    socket.on('task:upsert', (task) => this.events.emit('work', { kind: 'task', task }));
    socket.on('approval:upsert', (approval) =>
      this.events.emit('work', { kind: 'approval', approval }),
    );
    socket.on('board:upsert', () => this.events.emit('workHub', { kind: 'board' }));
    socket.on('board:removed', () => this.events.emit('workHub', { kind: 'board' }));
    socket.on('work:comment', () => this.events.emit('workHub', { kind: 'comment' }));
    socket.on('bookmark:updated', (e) => this.events.emit('bookmark', e));
    socket.on('poll:myVote', (e) => this.events.emit('myVote', e));
    socket.on('directory:updated', (e) => this.events.emit('directory', e));
    socket.on('tenant:updated', (e) => this.events.emit('tenant', e));
    socket.on('project:changed', (e) => this.events.emit('project', e));
    socket.on('booking:changed', (e) => this.events.emit('booking', e));
    socket.on('booking:profile', (e) => this.events.emit('bookingProfile', e));
    socket.on('search:recent', (e) => this.events.emit('searchRecent', e));
    socket.on('creative:changed', (e) => this.events.emit('creative', e));
    socket.on('gifs:changed', (e) => this.events.emit('gifPrefs', e));
    socket.on('chat-theme:changed', (e) => this.events.emit('chatTheme', e));
    socket.on('zone-themes:changed', () => this.events.emit('zoneThemes', null));
    socket.on('icons:changed', () => this.events.emit('icons', {}));
    socket.on('chat-prefs:changed', () => this.events.emit('chatSpaces', { area: 'prefs' }));
    socket.on('reminder:updated', () => this.events.emit('chatSpaces', { area: 'reminders' }));
    socket.on('appearance:changed', (e) => this.events.emit('appearance', e));
    socket.on('notification-prefs:changed', (e) => this.events.emit('notificationPrefs', e));
    socket.on('presence:online', (e) => this.events.emit('onlineAlert', e));
    socket.on('team-status:favourites', (e) => this.events.emit('teamFavourites', e));
    socket.on('scan-profile:changed', (e) => this.events.emit('scanProfile', e));
    socket.on('storage:changed', (e) => this.events.emit('storage', e));
    socket.on('business:changed', (e) => this.events.emit('business', e));
    socket.on('language:changed', (e) => this.events.emit('language', e));
    socket.on('translation:changed', (e) => this.events.emit('translationPrefs', e));
    socket.on('meetings:changed', (e) => this.events.emit('meetingsChanged', e));
    socket.on('calendar:changed', (e) => this.events.emit('calendar', e));
    socket.on('minutes:changed', (e) => this.events.emit('minutes', e));
    socket.on('transcript:changed', (e) => this.events.emit('transcript', e));
    socket.on('network:changed', (e) => this.events.emit('network', e));
    socket.on('celebration:changed', (e) => this.events.emit('celebration', e));
    socket.on('learning:changed', () => this.events.emit('learning', undefined));
    socket.on('calendy:changed', (e) => this.events.emit('calendy', e));
    socket.on('journey:changed', (e) => this.events.emit('journey', e));
    socket.on('contacts:changed', (e) => this.events.emit('contacts', e));
    socket.on('moderation:changed', (e) => this.events.emit('moderation', e));
    socket.on('platform:changed', (e) => this.events.emit('platform', e));
    socket.on('system:changed', (e) => this.events.emit('system', e));
    socket.on('security:changed', (e) => this.events.emit('security', e));
    socket.on('safety:changed', (e) => this.events.emit('safety', e));
    socket.on('entitlements:changed', (e) => this.events.emit('entitlements', e));
    socket.on('game-room:updated', (r) => this.events.emit('gameRoom', r));
    socket.on('game-live:state', (s) => this.events.emit('gameLive', s));
    socket.on('game-room:draw', (e) => this.events.emit('gameDraw', e));
    socket.on('games:changed', (e) => this.events.emit('games', e));
    socket.on('game-match:updated', (e) => this.events.emit('gameMatch', e));
    socket.on('game-match:waiting', (e) => this.events.emit('gameWaiting', e));
    socket.on('game-match:lobby', (e) => this.events.emit('gameLobby', e));
    socket.on('game-match:challenges', (e) => this.events.emit('gameChallenges', e));
    socket.on('game-match:party', (e) => this.events.emit('gameParty', e));
    socket.on('game-match:watch', (e) => this.events.emit('gameWatch', e));
    socket.on('games:ranks', (e) => this.events.emit('gameRanks', e));
    socket.on('streaks:changed', (e) => this.events.emit('streaks', e));
    socket.on('avatar:changed', (e) => this.events.emit('avatar', e));
    socket.on('studio:changed', (e) => this.events.emit('studio', e));
    socket.on('knowledge:changed', (e) => this.events.emit('knowledge', e));
    socket.on('vault:changed', (e) => this.events.emit('vault', e));
    socket.on('social:changed', (e) => this.events.emit('social', e));
    socket.on('compliance:changed', (e) => this.events.emit('compliance', e));
    socket.on('inbox:changed', (e) => this.events.emit('inbox', e));
    socket.on('support:changed', (e) => this.events.emit('support', e));
    socket.on('samp-apps:changed', () => this.events.emit('sampApps', undefined));
    socket.on('hub:changed', (e) => this.events.emit('hub', e));
    socket.on('voice:changed', (e) => this.events.emit('voice', e));
    const live = (e: LiveChange) => this.events.emit('live', e);
    socket.on('live:feed', (e) => live({ what: 'feed', ...e }));
    socket.on('live:status', (status) => live({ what: 'status', liveId: status.liveId, status }));
    socket.on('live:viewers', (e) => live({ what: 'viewers', ...e }));
    socket.on('live:comments', (e) => live({ what: 'comments', ...e }));
    socket.on('live:comment_removed', (e) => live({ what: 'removed', ...e }));
    socket.on('live:reactions', (e) => live({ what: 'reactions', ...e }));
    socket.on('live:comment_reacts', (e) => live({ what: 'reacts', ...e }));
    socket.on('live:lists', (e) => live({ what: 'lists', ...e }));
    socket.on('live:you', (you) => live({ what: 'you', liveId: you.liveId, you }));
    socket.on('session:expired', () => {
      this.stopRetry();
      this.expired = socket;
      socket.disconnect();
      this.events.emit('sessionExpired', undefined);
    });
  }

  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private refusals = 0;
  /** The connection whose session ended: signing in again opens the next one. */
  private expired: unknown = null;
  /**
   * The server closed or refused the connection (it restarted, or was busy). socket.io only
   * retries lost networks by itself, so without this the phone would stay silent, and miss
   * every call, until the app is opened again.
   */
  private retryRefused(socket: Socket<ServerToClientEvents, ClientToServerEvents>) {
    if (this.retryTimer || this.socket !== socket || this.expired === socket) return;
    const wait = Math.min(30_000, 1_000 * 2 ** this.refusals++) * (0.75 + Math.random() / 2);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.socket !== socket || socket.connected) return;
      this.setState('connecting');
      socket.connect();
    }, wait);
  }
  private stopRetry() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private tokenInUse: string | undefined;
  private renewTimer: ReturnType<typeof setInterval> | null = null;
  private startRenewing() {
    this.stopRenewing();
    this.renewTimer = setInterval(() => void this.renewToken(), SOCKET_RENEW_INTERVAL_MS);
  }
  private stopRenewing() {
    if (this.renewTimer) clearInterval(this.renewTimer);
    this.renewTimer = null;
  }
  /**
   * Hands the open connection the newest access token for this session, so the server doesn't
   * cut it off with `session:expired` when the token it connected with runs out.
   */
  async renewToken(): Promise<void> {
    if (!this.socket?.connected) return;
    let token: string | undefined;
    try {
      token = await this.getToken();
    } catch {
      return;
    }
    if (!token || token === this.tokenInUse) return;
    try {
      const ack = await this.emitWithAck<{ ok: true }>('session:renew', { token });
      if (ack.ok) this.tokenInUse = token;
    } catch {
      /* the server's own expiry then reconnects with a fresh token, as before */
    }
  }

  /** Reconnect with a fresh token (after a refresh). */
  reconnect(): void {
    this.expired = null;
    this.socket?.disconnect();
    this.socket?.connect();
  }

  disconnect(): void {
    this.stopRenewing();
    this.stopRetry();
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.setState('disconnected');
  }

  async sendMessage(req: SendMessageRequest): Promise<SendMessageAck> {
    return unwrap(await this.emitWithAck('message:send', req));
  }

  async ackReceipt(req: AckReceiptRequest): Promise<Receipt> {
    return unwrap(await this.emitWithAck('receipt:ack', req));
  }

  async setReaction(req: SetReactionRequest): Promise<Message> {
    return unwrap(await this.emitWithAck('reaction:set', req));
  }

  private activity: PresenceActivity = 'active';
  /** Whether this phone is being used (presence). Sent on change and after each reconnect. */
  setActivity(state: PresenceActivity): void {
    if (state === this.activity) return;
    this.activity = state;
    if (this.socket?.connected) this.socket.emit('presence:activity', { state });
  }

  setTyping(conversationId: string, typing: boolean, activity?: TypingActivity): void {
    if (this.socket?.connected)
      this.socket.emit('typing:set', { conversationId, typing, activity });
  }

  /** VibeLive: this phone has a broadcast open. */
  async enterLive(liveId: string): Promise<LiveView> {
    return unwrap(await this.emitWithAck('live:enter', { liveId }));
  }
  leaveLive(liveId: string): void {
    this.socket?.emit('live:leave', { liveId });
  }
  reactLive(liveId: string, kind: LiveReaction, n: number): void {
    if (this.socket?.connected) this.socket.emit('live:react', { liveId, kind, n });
  }
  playLive(m: LiveInputMessage): void {
    if (this.socket?.connected) this.socket.volatile.emit('game-live:input', m);
  }

  private async emitWithAck<T>(
    event: 'message:send' | 'receipt:ack' | 'reaction:set' | 'session:renew' | 'live:enter',
    payload: unknown,
  ): Promise<Ack<T>> {
    const socket = this.socket;
    if (!socket?.connected) throw new TransportError('Realtime link is offline', 'network');
    try {
      return (await (
        socket.timeout(10_000) as unknown as {
          emitWithAck: (e: string, p: unknown) => Promise<Ack<T>>;
        }
      ).emitWithAck(event, payload)) as Ack<T>;
    } catch {
      throw new TransportError('Timed out waiting for the server', 'network');
    }
  }

  private setState(s: SocketState): void {
    if (s === this._state) return;
    this._state = s;
    this.events.emit('state', s);
  }
}

function unwrap<T>(ack: Ack<T>): T {
  if (ack.ok) return ack.data;
  const { message, code, retryAfterMs, details } = ack.error;
  reportSafety(details, true);
  throw new TransportError(message, failureKind(details, message), code, retryAfterMs, details);
}
