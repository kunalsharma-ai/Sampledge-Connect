import { Dexie } from 'dexie';
import {
  backoffDelay,
  deriveConfirmedStatus,
  isMaintenanceError,
  isRetryable,
  isExpired,
  shouldDropLocally,
  uuidv7,
  type ApiError,
  type Attachment,
  type InboxChangedEvent,
  type Conversation,
  type Message,
  type MessageStatus,
  type Reaction,
  type Receipt,
  type ScheduledMessage,
  type SyncResponse,
  type ForwardedSnapshot,
  type GreetingCard,
  type AvatarStickerMessage,
  type StickerMessage,
  type CreativeMessage,
  type GifMessageInput,
  TYPING_TTL_MS,
  type TemporaryOptions,
  pendingTemporaryInfo,
  loopRecordFromDraft,
  publicLoop,
  type LoopDraft,
  type LoopView,
  type LiveInputMessage,
  type LiveReaction,
  type LiveSnap,
  type TypingActivity,
  type TypingEvent,
} from '@sampledge/contracts';
import type { NetworkChangedEvent } from '@sampledge/contracts';
import type { PresenceActivity, PresenceSettings, PresenceView } from '@sampledge/contracts';

export type PresenceEvent =
  { type: 'view'; view: PresenceView } | { type: 'settings'; settings: PresenceSettings };
import type {
  ConnectDb,
  LocalMessage,
  MessageIntent,
  OutboxItem,
  PendingAction,
  PendingReaction,
} from './db.js';
import {
  NetworkError,
  ServerError,
  type CallEvent,
  type ChangeEvent,
  type MeetingEvent,
  type WorkEvent,
  type NotificationEvent,
  type Transport,
} from './transport.js';

export type ConnectivityState = 'offline' | 'connecting' | 'syncing' | 'online';

export interface EngineState {
  connectivity: ConnectivityState;
  /**
   * Whether the server can be used right now: `online` or `syncing`. Screens gate requests and
   * buttons on this, not on `connectivity === 'online'`: a cursor sync runs after every incoming
   * message, and reading `syncing` as offline made every screen refetch on each one (and greyed
   * buttons out while it ran). Stays steady through a sync pass.
   */
  online: boolean;
  /** Messages waiting locally (queued or sending). */
  queued: number;
  failed: number;
  /** Other changes (edits, pins, votes, settings, …) waiting to be sent, and ones refused. */
  pendingActions: number;
  failedActions: number;
  lastSyncAt: number | null;
  /** Paused because the session must be refreshed or re-established. */
  authPaused: boolean;
}

export interface EngineOptions {
  db: ConnectDb;
  transport: Transport;
  tenantId: string;
  userId: string;
  /** Attempts before a retryable failure surfaces as `failed` (with manual retry). */
  maxAttempts?: number;
  backoff?: { baseMs?: number; capMs?: number; floorMs?: number };
  /** Debounce for realtime-triggered sync (gap recovery and cursor advance). */
  syncDebounceMs?: number;
  /** Called when the server says the session expired; host should refresh tokens then call resume(). */
  onSessionExpired?: () => void;
  random?: () => number;
  now?: () => number;
}

type Listener = (s: EngineState) => void;

/** Asked again this often (up to twice as long) while SampConnect is being updated. */
const MAINTENANCE_RETRY_MS = 15_000;
/** Away at least this long: check the open connection still answers before trusting it. */
export const WAKE_CHECK_AFTER_MS = 20_000;
/** How long that check waits for the server. */
export const WAKE_CHECK_TIMEOUT_MS = 5_000;
/** Away at least this long: screens refetch what they show (live events may have been missed). */
export const WAKE_RESYNC_AFTER_MS = 5 * 60_000;

/** Messages stored per transaction while syncing: short enough that screens can read in between. */
const APPLY_BATCH = 400;
/** Delivery receipts sent at the same time after a sync. */
const ACK_LANES = 4;

/** Same content, whatever order the keys are in at the top level. */
function sameJson(a: object | undefined, b: object): boolean {
  if (!a) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)]))
    if (x[k] !== y[k] && JSON.stringify(x[k]) !== JSON.stringify(y[k])) return false;
  return true;
}

const toError = (e: unknown): ApiError =>
  e instanceof ServerError
    ? e.error
    : e instanceof NetworkError
      ? { code: 'UNAVAILABLE', message: 'Network unavailable' }
      : { code: 'INTERNAL', message: (e as Error)?.message ?? 'Unknown error' };

/**
 * The offline-first engine. Invariants:
 *  - compose() persists to IndexedDB before any network attempt.
 *  - Nothing is marked `sent` without a server ack (or the message coming back from sync).
 *  - Outbox items are sent oldest first, one at a time per conversation.
 *  - Cursors only advance from sync responses, so missed realtime events are always recovered.
 */
export class SyncEngine {
  private readonly db: ConnectDb;
  private readonly transport: Transport;
  private readonly maxAttempts: number;
  private readonly now: () => number;
  private readonly random: () => number;
  private state: EngineState = {
    connectivity: 'offline',
    online: false,
    queued: 0,
    pendingActions: 0,
    failedActions: 0,
    failed: 0,
    lastSyncAt: null,
    authPaused: false,
  };
  private listeners = new Set<Listener>();
  private notificationListeners = new Set<(e: NotificationEvent) => void>();
  private incomingListeners = new Set<(m: Message) => void>();
  private callListeners = new Set<(e: CallEvent) => void>();
  private meetingListeners = new Set<(e: MeetingEvent) => void>();
  private inboxListeners = new Set<(e: InboxChangedEvent) => void>();
  private scheduledListeners = new Set<(s: ScheduledMessage) => void>();
  private workListeners = new Set<(e: WorkEvent) => void>();
  private networkListeners = new Set<(e: NetworkChangedEvent) => void>();
  private readonly liveGameListeners = new Set<(s: LiveSnap) => void>();
  private changeListeners = new Set<(e: ChangeEvent) => void>();
  private wasConnected = false;
  private networkAvailable = false;
  private flushing: Promise<void> | null = null;
  private flushAgain = false;
  private syncing: Promise<void> | null = null;
  private syncAgain = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private stopped = false;
  readonly typing = new Map<string, Map<string, number>>();
  private typingActivities = new Map<string, TypingActivity | undefined>();
  private typingListeners = new Set<() => void>();
  /** Live presence as pushed by the server (already filtered by each person's privacy). */
  readonly presence = new Map<string, PresenceView>();
  private presenceListeners = new Set<(e: PresenceEvent) => void>();
  private activity: PresenceActivity = 'active';

  constructor(private readonly opts: EngineOptions) {
    this.db = opts.db;
    this.transport = opts.transport;
    this.maxAttempts = opts.maxAttempts ?? 8;
    this.now = opts.now ?? Date.now;
    this.random = opts.random ?? Math.random;
  }

  // ---------- state ----------

  getState(): EngineState {
    return this.state;
  }
  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }
  /** Live in-app notification events (the inbox itself is fetched over REST by the app). */
  onNotification(fn: (e: NotificationEvent) => void): () => void {
    this.notificationListeners.add(fn);
    return () => this.notificationListeners.delete(fn);
  }
  /**
   * Messages arriving live over the socket (not ones replayed by sync), after they are stored.
   * The app uses it for new-message banners and sounds.
   */
  onIncomingMessage(fn: (m: Message) => void): () => void {
    this.incomingListeners.add(fn);
    return () => this.incomingListeners.delete(fn);
  }
  /** Live call events (ringing, participant changes, ended). Call state itself is fetched over REST. */
  onCall(fn: (e: CallEvent) => void): () => void {
    this.callListeners.add(fn);
    return () => this.callListeners.delete(fn);
  }
  /** Client Inbox changes (new client message, delivery, assignment). The inbox is fetched over REST. */
  onInbox(fn: (e: InboxChangedEvent) => void): () => void {
    this.inboxListeners.add(fn);
    return () => this.inboxListeners.delete(fn);
  }
  /** Live meeting events (invites, changes, RSVPs, reminders). */
  /** Live updates to the caller's scheduled messages (the list itself is fetched over REST). */
  onScheduled(fn: (s: ScheduledMessage) => void): () => void {
    this.scheduledListeners.add(fn);
    return () => this.scheduledListeners.delete(fn);
  }
  onMeeting(fn: (e: MeetingEvent) => void): () => void {
    this.meetingListeners.add(fn);
    return () => this.meetingListeners.delete(fn);
  }
  /** Live task and approval changes (lists are fetched over REST by the app). */
  onWork(fn: (e: WorkEvent) => void): () => void {
    this.workListeners.add(fn);
    return () => this.workListeners.delete(fn);
  }
  /** Pictures of the live game this device has open (docs/games-live.md). */
  onLiveGame(fn: (s: LiveSnap) => void): () => void {
    this.liveGameListeners.add(fn);
    return () => this.liveGameListeners.delete(fn);
  }
  playLive(m: LiveInputMessage) {
    this.transport.playLive?.(m);
  }
  /** Live SampConnect Network changes; the app refetches the named scope. */
  onNetwork(fn: (e: NetworkChangedEvent) => void): () => void {
    this.networkListeners.add(fn);
    return () => this.networkListeners.delete(fn);
  }
  /**
   * Saved messages, people, organization settings, projects, queued action results, and
   * `reconnected` (refetch what you show: live events may have been missed while away).
   */
  /** Someone's presence changed, or your own presence settings changed on another device. */
  onPresence(fn: (e: PresenceEvent) => void): () => void {
    this.presenceListeners.add(fn);
    return () => this.presenceListeners.delete(fn);
  }
  private emitPresence(e: PresenceEvent) {
    if (e.type === 'view') this.presence.set(e.view.userId, e.view);
    for (const l of this.presenceListeners) l(e);
  }
  /**
   * Whether this app is being used right now. Sent on change only, and again after every
   * reconnect (the server assumes a fresh connection is in use).
   */
  setActivity(state: PresenceActivity) {
    if (state === this.activity) return;
    this.activity = state;
    this.transport.setActivity?.(state);
  }

  /** Knowledge Hub: say this device has a note open; answers who else does (null when offline). */
  openNote(itemId: string, editing: boolean) {
    return this.transport.openNote?.(itemId, editing) ?? Promise.resolve(null);
  }
  closeNote(itemId: string) {
    this.transport.closeNote?.(itemId);
  }
  noteCursor(itemId: string, anchor: number | null, head: number | null) {
    this.transport.noteCursor?.(itemId, anchor, head);
  }

  enterLive(liveId: string) {
    return this.transport.enterLive?.(liveId) ?? Promise.resolve(null);
  }
  leaveLive(liveId: string) {
    this.transport.leaveLive?.(liveId);
  }
  reactLive(liveId: string, kind: LiveReaction, n: number) {
    this.transport.reactLive?.(liveId, kind, n);
  }

  onChange(fn: (e: ChangeEvent) => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }
  private emitChange(e: ChangeEvent) {
    for (const l of this.changeListeners) l(e);
  }
  private patch(p: Partial<EngineState>) {
    const next = { ...this.state, ...p };
    next.online = next.connectivity === 'online' || next.connectivity === 'syncing';
    // Nothing changed: don't re-render every screen (sync passes patch often).
    const keys = Object.keys(next) as (keyof EngineState)[];
    if (keys.every((k) => next[k] === this.state[k])) return;
    this.state = next;
    for (const l of this.listeners) l(this.state);
  }
  private async refreshCounts() {
    const [queued, failed] = await Promise.all([
      this.db.outbox.where('state').anyOf('queued', 'sending').count(),
      this.db.outbox.where('state').equals('failed').count(),
    ]).catch(() => [this.state.queued, this.state.failed]);
    const [pendingActions, failedActions] = await Promise.all([
      this.db.actions.where('state').equals('queued').count(),
      this.db.actions.where('state').equals('failed').count(),
    ]).catch(() => [this.state.pendingActions, this.state.failedActions]);
    this.patch({ queued, failed, pendingActions, failedActions });
  }

  // ---------- lifecycle ----------

  /**
   * Startup recovery: anything left `sending` (tab closed mid-request) goes back to
   * `queued` (idempotency makes the resend safe), and every outbox item is guaranteed
   * a visible local message row.
   */
  async start(): Promise<void> {
    this.stopped = false;
    await this.db.transaction('rw', this.db.outbox, this.db.messages, async () => {
      const items = await this.db.outbox.toArray();
      for (const it of items) {
        if (it.state === 'sending')
          await this.db.outbox.update(it.clientMessageId, { state: 'queued' });
        const existing = await this.db.messages.get(it.clientMessageId);
        if (!existing)
          await this.db.messages.put(
            this.localFromOutbox(it, it.state === 'failed' ? 'failed' : 'queued'),
          );
        else if (existing.status === 'sending')
          await this.db.messages.update(it.clientMessageId, { status: 'queued' });
      }
    });
    const last = await this.db.meta.get('lastSyncAt');
    this.patch({ lastSyncAt: (last?.value as number | undefined) ?? null });
    await this.refreshCounts();
  }

  stop() {
    this.stopped = true;
    for (const t of [this.flushTimer, this.syncTimer, this.reconnectTimer]) if (t) clearTimeout(t);
    this.transport.disconnect?.();
  }

  /** Host wires this to `online`/`offline` events and navigator.onLine. */
  setNetworkAvailable(available: boolean) {
    this.networkAvailable = available;
    if (!available) {
      this.patch({ connectivity: 'offline' });
      return;
    }
    this.patch({ connectivity: this.transport.connected ? 'online' : 'connecting' });
    this.reconnectAttempt = 0;
    this.ensureConnected();
    void this.syncNow();
    void this.flush();
  }

  /**
   * The app came back on screen (tab shown, window focused, page restored, device woke).
   * Never waits out a reconnect backoff that grew while the device slept: reconnects now.
   * After a longer absence it also checks the open link really answers (a sleeping laptop
   * keeps a dead socket that looks connected for ~40 s) and asks screens to refetch
   * (`reconnected`), since events may have been missed. Messages always catch up by cursor.
   */
  wake(opts: { awayMs?: number } = {}) {
    if (this.stopped || !this.networkAvailable || this.state.authPaused) return;
    const away = opts.awayMs ?? 0;
    if (!this.transport.connect) {
      void this.syncNow();
      return;
    }
    if (!this.transport.connected) {
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
      this.reconnectAttempt = 0;
      this.ensureConnected(); // its `connect` syncs and tells screens `reconnected`
      return;
    }
    void this.syncNow();
    void this.flush();
    if (away < WAKE_CHECK_AFTER_MS || !this.transport.checkLink) return;
    void this.transport.checkLink(WAKE_CHECK_TIMEOUT_MS).then((alive) => {
      if (this.stopped) return;
      if (!alive) {
        // The dead link was closed; reconnect straight away (that resyncs screens too).
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
        this.reconnectAttempt = 0;
        this.ensureConnected();
        return;
      }
      if (away >= WAKE_RESYNC_AFTER_MS) this.emitChange({ type: 'reconnected' });
    });
  }

  /** After the host refreshed the session. */
  resume() {
    this.patch({ authPaused: false });
    this.ensureConnected();
    void this.syncNow();
    void this.flush();
  }

  private handleSessionExpired() {
    if (this.state.authPaused) return;
    this.patch({ authPaused: true });
    this.opts.onSessionExpired?.();
  }

  private onSocketChange(connected: boolean) {
    if (connected) {
      this.reconnectAttempt = 0;
      this.patch({ connectivity: 'online' });
      if (this.activity !== 'active') this.transport.setActivity?.(this.activity);
      void this.syncNow();
      void this.flush();
      // The first connection loads screens normally; later ones may follow missed events.
      if (this.wasConnected) this.emitChange({ type: 'reconnected' });
      this.wasConnected = true;
    } else {
      if (!this.networkAvailable) return this.patch({ connectivity: 'offline' });
      this.patch({ connectivity: 'connecting' });
      this.scheduleReconnect();
    }
  }

  private ensureConnected() {
    if (
      !this.transport.connect ||
      this.transport.connected ||
      this.stopped ||
      this.state.authPaused
    )
      return;
    this.transport.connect({
      onMessage: (m, updated) => void this.applyRealtimeMessage(m, updated),
      onReceipt: (r) => void this.db.receipts.put(r),
      onTyping: (e) => this.applyTyping(e),
      onPresence: (view) => this.emitPresence({ type: 'view', view }),
      onPresenceSettings: (settings) => this.emitPresence({ type: 'settings', settings }),
      onConversation: (c) =>
        void this.db
          .transaction(
            'rw',
            [this.db.messages, this.db.conversations, this.db.cursors],
            async () => {
              await this.reconcileCleared([c]);
              await this.db.conversations.put(c);
            },
          )
          .then(() => this.refreshCounts())
          .then(() => this.scheduleSync(0)),
      onRevoked: (id) => void this.purgeConversation(id),
      onRestored: () => this.scheduleSync(0),
      onConnectionChange: (c) => this.onSocketChange(c),
      onSessionExpired: () => this.handleSessionExpired(),
      onNotification: (e) => {
        for (const l of this.notificationListeners) l(e);
      },
      onCall: (e) => {
        for (const l of this.callListeners) l(e);
      },
      onScheduled: (x) => {
        for (const l of this.scheduledListeners) l(x);
      },
      onMeeting: (e) => {
        for (const l of this.meetingListeners) l(e);
      },
      onInbox: (e) => {
        for (const l of this.inboxListeners) l(e);
      },
      onWork: (e) => {
        for (const l of this.workListeners) l(e);
      },
      onNetwork: (e) => {
        for (const l of this.networkListeners) l(e);
      },
      onLiveGame: (x) => {
        for (const l of this.liveGameListeners) l(x);
      },
      onChange: (e) => this.emitChange(e),
    });
  }

  private scheduleReconnect() {
    if (this.reconnectTimer || this.stopped || !this.networkAvailable || this.state.authPaused)
      return;
    const delay = backoffDelay(this.reconnectAttempt++, {
      ...this.opts.backoff,
      random: this.random,
    });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.ensureConnected();
    }, delay);
  }

  // ---------- compose & outbox ----------

  /** Persist first, render immediately (optimistic), then try to send. */
  async compose(
    conversationId: string,
    text: string,
    opts: {
      mentions?: string[];
      replyToMessageId?: string | null;
      attachments?: Attachment[];
      forwardOf?: string;
      forwarded?: ForwardedSnapshot;
      /** Send as a greeting card; the text is the card's message. */
      greeting?: GreetingCard;
      /** Send as an avatar sticker; the text is its caption (docs/avatar-studio.md). */
      avatarSticker?: AvatarStickerMessage;
      /** Send as a built-in sticker; the text is its caption (docs/messaging.md → Stickers). */
      sticker?: StickerMessage;
      /** Send from the Creative Studio (docs/creative-studio.md); the text is the plain version. */
      creative?: CreativeMessage;
      /** Send as a GIF; the text is an optional caption (docs/gifs.md). */
      gif?: GifMessageInput;
      /** Send as a temporary message (docs/temporary-messages.md). */
      temporary?: TemporaryOptions;
      /** Send as a Loop component (docs/loop-components.md); the text can be empty. */
      loop?: LoopDraft;
      /** Reply inside a thread (needs replyToMessageId); stays out of the main chat unless alsoInChat. */
      thread?: { alsoInChat: boolean };
    } = {},
  ): Promise<LocalMessage> {
    const now = this.now();
    const item: OutboxItem = {
      clientMessageId: uuidv7(now),
      conversationId,
      kind: 'send',
      payload: {
        text,
        mentions: opts.mentions ?? [],
        replyToMessageId: opts.replyToMessageId ?? null,
        composedAt: new Date(now).toISOString(),
        attachments: opts.attachments ?? [],
        ...(opts.forwardOf ? { forwardOf: opts.forwardOf, forwarded: opts.forwarded } : {}),
        ...(opts.greeting ? { greeting: opts.greeting } : {}),
        ...(opts.avatarSticker ? { avatarSticker: opts.avatarSticker } : {}),
        ...(opts.sticker ? { sticker: opts.sticker } : {}),
        ...(opts.creative ? { creative: opts.creative } : {}),
        ...(opts.gif ? { gif: opts.gif } : {}),
        ...(opts.temporary ? { temporary: opts.temporary } : {}),
        ...(opts.loop ? { loop: opts.loop } : {}),
        ...(opts.thread && opts.replyToMessageId ? { thread: opts.thread } : {}),
      },
      state: 'queued',
      attempts: 0,
      nextAttemptAt: now,
      createdAt: now,
      lastError: null,
    };
    const local = this.localFromOutbox(item, 'queued');
    await this.db.transaction('rw', this.db.outbox, this.db.messages, async () => {
      await this.db.outbox.add(item);
      await this.db.messages.add(local);
    });
    await this.refreshCounts();
    void this.flush();
    return local;
  }

  private localFromOutbox(it: OutboxItem, status: MessageStatus): LocalMessage {
    return {
      clientMessageId: it.clientMessageId,
      messageId: null,
      tenantId: this.opts.tenantId,
      conversationId: it.conversationId,
      senderId: this.opts.userId,
      messageType: 'text',
      content: { text: it.payload.text, mentions: it.payload.mentions },
      attachmentIds: (it.payload.attachments ?? []).map((a) => a.attachmentId),
      attachments: it.payload.attachments ?? [],
      replyToMessageId: it.payload.replyToMessageId,
      serverSequence: null,
      changeSequence: null,
      createdAt: it.payload.composedAt,
      editedAt: null,
      deletedAt: null,
      metadata: {
        ...(it.payload.forwarded ? { forwarded: it.payload.forwarded } : {}),
        ...(it.payload.greeting ? { greeting: it.payload.greeting } : {}),
        ...(it.payload.avatarSticker ? { avatarSticker: it.payload.avatarSticker } : {}),
        ...(it.payload.sticker ? { sticker: it.payload.sticker } : {}),
        ...(it.payload.creative ? { creative: it.payload.creative } : {}),
        ...(it.payload.loop ? { loop: pendingLoopView(it, this.opts.userId) } : {}),
        ...(it.payload.gif ? { gif: it.payload.gif } : {}),
        ...(it.payload.thread && it.payload.replyToMessageId
          ? {
              // The server sets the real root; the parent is close enough until it confirms.
              thread: { rootId: it.payload.replyToMessageId, ...it.payload.thread },
            }
          : {}),
        ...(it.payload.temporary
          ? {
              temporary: pendingTemporaryInfo(
                it.payload.temporary,
                it.payload.text,
                it.payload.attachments ?? [],
              ),
            }
          : {}),
      },
      reactions: [],
      pinned: null,
      status,
      localCreatedAt: it.createdAt,
      error: it.lastError,
    };
  }

  /** Manual retry of a failed message. */
  async retry(clientMessageId: string) {
    await this.db.transaction('rw', this.db.outbox, this.db.messages, async () => {
      await this.db.outbox.update(clientMessageId, {
        state: 'queued',
        attempts: 0,
        nextAttemptAt: this.now(),
        lastError: null,
      });
      await this.db.messages.update(clientMessageId, { status: 'queued', error: null });
    });
    await this.refreshCounts();
    void this.flush();
  }

  /** Discard a failed or queued message that was never confirmed. */
  async discard(clientMessageId: string) {
    await this.db.transaction('rw', this.db.outbox, this.db.messages, async () => {
      const m = await this.db.messages.get(clientMessageId);
      if (m && m.messageId) return; // already on the server; cannot discard locally
      await this.db.outbox.delete(clientMessageId);
      await this.db.messages.delete(clientMessageId);
    });
    await this.refreshCounts();
  }

  /** Send everything due. Re-entrant calls coalesce into one more pass. */
  flush(): Promise<void> {
    if (this.flushing) {
      this.flushAgain = true;
      return this.flushing;
    }
    this.flushing = (async () => {
      try {
        do {
          this.flushAgain = false;
          await this.flushOnce();
        } while (this.flushAgain);
      } finally {
        this.flushing = null;
      }
    })();
    return this.flushing;
  }

  private async flushOnce() {
    if (!this.networkAvailable || this.state.authPaused || this.stopped) return;
    const a = await this.flushMessages();
    if (a === 'paused') return;
    const b = await this.flushReactions();
    const c = await this.flushActions();
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    const at = Math.min(a, b, c);
    if (at !== Infinity) {
      this.flushTimer = setTimeout(
        () => {
          this.flushTimer = null;
          void this.flush();
        },
        Math.max(0, at - this.now()),
      );
    }
  }

  /** Sends due messages; returns when the next one is due (or 'paused'). */
  private async flushMessages(): Promise<number | 'paused'> {
    const pending = await this.db.outbox.where('state').equals('queued').sortBy('createdAt');
    const blocked = new Set<string>();
    let nextWake = Infinity;
    for (const item of pending) {
      if (blocked.has(item.conversationId)) continue;
      if (item.nextAttemptAt > this.now()) {
        // Keep per-conversation order: later messages wait for this one.
        blocked.add(item.conversationId);
        nextWake = Math.min(nextWake, item.nextAttemptAt);
        continue;
      }
      const outcome = await this.sendOne(item);
      if (outcome === 'paused') return 'paused';
      if (outcome === 'retry') {
        blocked.add(item.conversationId);
        const updated = await this.db.outbox.get(item.clientMessageId);
        if (updated) nextWake = Math.min(nextWake, updated.nextAttemptAt);
      }
    }
    return nextWake;
  }

  // ---------- reactions ----------

  /**
   * Toggle a reaction on a confirmed message. Saved locally first (the UI overlays
   * pending changes), then sent; works offline and coalesces repeated toggles.
   */
  async react(
    message: { messageId: string; conversationId: string },
    emoji: string,
    op: 'add' | 'remove',
  ) {
    const now = this.now();
    await this.db.reactionQueue.put({
      key: `${message.messageId}|${emoji}`,
      messageId: message.messageId,
      conversationId: message.conversationId,
      emoji,
      op,
      createdAt: now,
      attempts: 0,
      nextAttemptAt: now,
    });
    void this.flush();
  }

  /** Sends due reaction changes; returns when the next one is due. */
  private async flushReactions(): Promise<number> {
    const due = await this.db.reactionQueue
      .where('nextAttemptAt')
      .belowOrEqual(this.now())
      .toArray();
    let nextWake = Infinity;
    for (const r of due) {
      if (!this.transport.react) return Infinity;
      try {
        const msg = await this.transport.react({
          messageId: r.messageId,
          emoji: r.emoji,
          op: r.op,
        });
        await this.db.transaction(
          'rw',
          this.db.reactionQueue,
          this.db.messages,
          this.db.outbox,
          async () => {
            // Only clear the intent we sent; a newer toggle made meanwhile stays queued.
            const cur = await this.db.reactionQueue.get(r.key);
            if (cur && cur.createdAt === r.createdAt) await this.db.reactionQueue.delete(r.key);
            await this.upsertServerMessage(msg);
          },
        );
      } catch (e) {
        const error = toError(e);
        if (error.code === 'SESSION_EXPIRED' || error.code === 'UNAUTHENTICATED') {
          this.handleSessionExpired();
          return Infinity;
        }
        const { attempts, ...retry } = this.retryPlan(e, error, r.attempts);
        if (retry.again) {
          const at = this.now() + retry.delay;
          await this.db.reactionQueue.update(r.key, { attempts, nextAttemptAt: at });
          nextWake = Math.min(nextWake, at);
          if (e instanceof NetworkError || isMaintenanceError(error)) break;
        } else {
          // Rejected (message deleted, no permission): drop the intent; the server state wins.
          await this.db.reactionQueue.delete(r.key);
        }
      }
    }
    const later = await this.db.reactionQueue.orderBy('nextAttemptAt').first();
    if (later) nextWake = Math.min(nextWake, later.nextAttemptAt);
    return nextWake;
  }

  // ---------- other actions ----------

  /**
   * Queue any change for the server. Saved locally first, so it survives reloads and works
   * offline; sent in order when connected, retried with backoff, and coalesced by `key`.
   * Use `intent` for message changes so `overlayMessage` shows them right away.
   */
  async queueAction(
    a: Omit<
      PendingAction,
      'state' | 'createdAt' | 'revision' | 'attempts' | 'nextAttemptAt' | 'lastError'
    >,
  ) {
    const now = this.now();
    // Keep the original position when replacing a queued change, so order is preserved.
    // A new change always lands after the last one, even within the same millisecond.
    const prev = await this.db.actions.get(a.key);
    const last = await this.db.actions.orderBy('createdAt').last();
    const position =
      prev?.state === 'queued' ? prev.createdAt : Math.max(now, (last?.createdAt ?? 0) + 1e-3);
    await this.db.actions.put({
      ...a,
      state: 'queued',
      createdAt: position,
      revision: (prev?.revision ?? 0) + 1,
      attempts: 0,
      nextAttemptAt: now,
      lastError: null,
    });
    await this.refreshCounts();
    void this.flush();
  }

  /** Queued and refused actions, oldest first (Sync Center). */
  listActions(): Promise<PendingAction[]> {
    return this.db.actions.orderBy('createdAt').toArray();
  }

  async retryAction(key: string) {
    await this.db.actions.update(key, {
      state: 'queued',
      attempts: 0,
      nextAttemptAt: this.now(),
      lastError: null,
    });
    await this.refreshCounts();
    void this.flush();
  }

  async discardAction(key: string) {
    await this.db.actions.delete(key);
    await this.refreshCounts();
    this.emitChange({ type: 'action', key, ok: false });
  }

  /** Sends due actions oldest first; returns when the next one is due. */
  private async flushActions(): Promise<number> {
    if (!this.transport.request) return Infinity;
    const queued = await this.db.actions.where('state').equals('queued').sortBy('createdAt');
    let nextWake = Infinity;
    for (const a of queued) {
      if (a.nextAttemptAt > this.now()) {
        // Later actions may depend on this one (edit after pin, vote after unvote): wait.
        nextWake = Math.min(nextWake, a.nextAttemptAt);
        break;
      }
      try {
        const result = await this.transport.request<unknown>(a.method, a.path, a.body);
        await this.db.transaction(
          'rw',
          this.db.actions,
          this.db.messages,
          this.db.outbox,
          async () => {
            const cur = await this.db.actions.get(a.key);
            if (cur && cur.createdAt === a.createdAt && cur.revision === a.revision)
              await this.db.actions.delete(a.key);
            if (isMessage(result)) await this.upsertServerMessage(result);
          },
        );
        this.emitChange({ type: 'action', key: a.key, ok: true, result });
      } catch (e) {
        const error = toError(e);
        if (error.code === 'SESSION_EXPIRED' || error.code === 'UNAUTHENTICATED') {
          this.handleSessionExpired();
          return Infinity;
        }
        const { attempts, ...retry } = this.retryPlan(e, error, a.attempts);
        if (retry.again) {
          const at = this.now() + retry.delay;
          await this.db.actions.update(a.key, { attempts, nextAttemptAt: at, lastError: error });
          nextWake = Math.min(nextWake, at);
          break;
        }
        // Refused (no permission, message gone, poll closed): keep it visible for a decision.
        await this.db.actions.update(a.key, { state: 'failed', attempts, lastError: error });
        this.emitChange({ type: 'action', key: a.key, ok: false, error });
      }
    }
    await this.refreshCounts();
    return nextWake;
  }

  /**
   * Whether and when a failed change is tried again. Maintenance (docs/maintenance.md) is like
   * being offline for everyone: it waits as long as it takes, without using up attempts.
   */
  private retryPlan(e: unknown, error: ApiError, before: number) {
    if (isMaintenanceError(error))
      return {
        attempts: before,
        again: true,
        delay: MAINTENANCE_RETRY_MS * (1 + this.random()),
      };
    const attempts = before + 1;
    return {
      attempts,
      again: (e instanceof NetworkError || isRetryable(error.code)) && attempts < this.maxAttempts,
      delay: Math.max(
        error.retryAfterMs ?? 0,
        backoffDelay(attempts - 1, { ...this.opts.backoff, random: this.random }),
      ),
    };
  }

  private async sendOne(item: OutboxItem): Promise<'sent' | 'retry' | 'failed' | 'paused'> {
    await this.db.transaction('rw', this.db.outbox, this.db.messages, async () => {
      await this.db.outbox.update(item.clientMessageId, { state: 'sending' });
      await this.db.messages.update(item.clientMessageId, { status: 'sending' });
    });
    try {
      const ack = await this.transport.send({
        conversationId: item.conversationId,
        clientMessageId: item.clientMessageId,
        messageType: 'text',
        content: { text: item.payload.text, mentions: item.payload.mentions },
        replyToMessageId: item.payload.replyToMessageId,
        composedAt: item.payload.composedAt,
        attachmentIds: (item.payload.attachments ?? []).map((a) => a.attachmentId),
        ...(item.payload.forwardOf ? { forwardOf: item.payload.forwardOf } : {}),
        ...(item.payload.greeting ? { greeting: item.payload.greeting } : {}),
        ...(item.payload.avatarSticker ? { avatarSticker: item.payload.avatarSticker } : {}),
        ...(item.payload.sticker ? { sticker: item.payload.sticker } : {}),
        ...(item.payload.creative ? { creative: item.payload.creative } : {}),
        ...(item.payload.gif ? { gif: item.payload.gif } : {}),
        ...(item.payload.temporary ? { temporary: item.payload.temporary } : {}),
        ...(item.payload.loop ? { loop: item.payload.loop } : {}),
        ...(item.payload.thread ? { thread: item.payload.thread } : {}),
      });
      await this.db.transaction('rw', this.db.outbox, this.db.messages, async () => {
        await this.db.outbox.delete(item.clientMessageId);
        await this.upsertServerMessage(ack.message);
      });
      await this.refreshCounts();
      return 'sent';
    } catch (e) {
      const error = toError(e);
      // Confirmed meanwhile (e.g. sync returned it): nothing more to do for this item.
      if (!(await this.db.outbox.get(item.clientMessageId))) return 'sent';
      if (error.code === 'SESSION_EXPIRED' || error.code === 'UNAUTHENTICATED') {
        // Not the message's fault: put it back without spending an attempt.
        await this.db.transaction('rw', this.db.outbox, this.db.messages, async () => {
          await this.db.outbox.update(item.clientMessageId, { state: 'queued' });
          await this.db.messages.update(item.clientMessageId, { status: 'queued' });
        });
        this.handleSessionExpired();
        return 'paused';
      }
      const { attempts, again, delay } = this.retryPlan(e, error, item.attempts);
      if (again) {
        await this.db.transaction('rw', this.db.outbox, this.db.messages, async () => {
          await this.db.outbox.update(item.clientMessageId, {
            state: 'queued',
            attempts,
            nextAttemptAt: this.now() + delay,
            lastError: error,
          });
          await this.db.messages.update(item.clientMessageId, { status: 'queued', error });
        });
        if (e instanceof NetworkError && this.networkAvailable)
          this.patch({ connectivity: 'connecting' });
        return 'retry';
      }
      await this.db.transaction('rw', this.db.outbox, this.db.messages, async () => {
        await this.db.outbox.update(item.clientMessageId, {
          state: 'failed',
          attempts,
          lastError: error,
        });
        await this.db.messages.update(item.clientMessageId, { status: 'failed', error });
      });
      await this.refreshCounts();
      return 'failed';
    }
  }

  // ---------- inbound ----------

  /** Idempotent merge keyed by clientMessageId; never regresses to an older change. */
  private async upsertServerMessage(m: Message) {
    await this.upsertServerMessages([m]);
  }

  /** Reads and writes in bulk: one round trip to the database, however many messages. */
  private async upsertServerMessages(list: Message[]) {
    if (!list.length) return;
    // The same message twice (sent, then edited): the newest change wins.
    const newest = new Map<string, Message>();
    for (const m of list) {
      const seen = newest.get(m.clientMessageId);
      if (!seen || m.changeSequence > seen.changeSequence) newest.set(m.clientMessageId, m);
    }
    const all = [...newest.values()];
    const known = await this.db.messages.bulkGet(all.map((m) => m.clientMessageId));
    const now = this.now();
    const put: LocalMessage[] = [];
    const drop: string[] = [];
    const confirmed: string[] = [];
    all.forEach((m, i) => {
      const existing = known[i];
      if (existing?.changeSequence && existing.changeSequence >= m.changeSequence) return;
      // If this device had it queued (e.g. ack lost, then seen via sync), it is now confirmed.
      confirmed.push(m.clientMessageId);
      // Deleted for me, or a disappearing message whose time is up: keep nothing on this device.
      if (shouldDropLocally(m, now)) drop.push(m.clientMessageId);
      else
        put.push({
          ...m,
          status: 'sent',
          localCreatedAt: existing?.localCreatedAt ?? Date.parse(m.createdAt),
          error: null,
        });
    });
    if (put.length) await this.db.messages.bulkPut(put);
    if (drop.length) await this.db.messages.bulkDelete(drop);
    if (confirmed.length) await this.db.outbox.bulkDelete(confirmed);
  }

  /**
   * Fetches the page of messages before the oldest one kept on this device. A new device starts
   * with the latest messages of each chat only, so scrolling up asks for the rest. The sync
   * cursor doesn't move: it is about what is new, not what is old. False = nothing older.
   */
  async loadOlder(conversationId: string, limit = 60): Promise<boolean> {
    const oldest = await this.db.messages
      .where('[conversationId+serverSequence]')
      .between([conversationId, Dexie.minKey], [conversationId, Dexie.maxKey])
      .first();
    const before = oldest?.serverSequence;
    if (!before || before <= 1 || !this.transport.request) return false;
    const page = await this.transport.request<Message[]>(
      'GET',
      `/v1/conversations/${encodeURIComponent(conversationId)}/messages?before=${before}&limit=${limit}`,
    );
    if (!page.length) return false;
    await this.db.transaction('rw', this.db.messages, this.db.outbox, () =>
      this.upsertServerMessages(page),
    );
    return true;
  }

  /**
   * Stores a message the server just returned from a direct request (for example a game move),
   * so the screen updates before the realtime echo arrives. Same rules as a realtime update.
   */
  async applyServerMessage(m: Message): Promise<void> {
    await this.applyRealtimeMessage(m, true);
  }

  private async applyRealtimeMessage(m: Message, updated = false) {
    // Their message arrived: they've stopped typing it (no wait for the "stopped" ping).
    if (!updated && m.senderId && this.typing.get(m.conversationId)?.delete(m.senderId))
      this.emitTyping();
    await this.db.transaction('rw', this.db.messages, this.db.outbox, () =>
      this.upsertServerMessage(m),
    );
    await this.refreshCounts();
    if (!updated)
      for (const fn of this.incomingListeners) {
        try {
          fn(m);
        } catch {
          /* a listener's problem is not the engine's */
        }
      }
    // Cursor advance and gap recovery happen through a (debounced) sync.
    this.scheduleSync(this.opts.syncDebounceMs ?? 1500);
  }

  private applyTyping(e: TypingEvent) {
    const m = this.typing.get(e.conversationId) ?? new Map<string, number>();
    if (e.typing) m.set(e.userId, this.now() + TYPING_TTL_MS);
    else m.delete(e.userId);
    this.typing.set(e.conversationId, m);
    const who = `${e.conversationId}:${e.userId}`;
    if (e.typing) this.typingActivities.set(who, e.activity);
    else this.typingActivities.delete(who);
    this.emitTyping();
    // A "stopped" that never arrives: look again once this entry has run out.
    if (e.typing) setTimeout(() => this.emitTyping(), TYPING_TTL_MS + 20);
  }

  private emitTyping() {
    for (const fn of this.typingListeners) fn();
  }

  /**
   * Called when who is typing may have changed (someone started, stopped, or ran out). Screens
   * listen to this instead of redrawing on a timer.
   */
  onTyping(fn: () => void): () => void {
    this.typingListeners.add(fn);
    return () => this.typingListeners.delete(fn);
  }

  private scheduleSync(ms: number) {
    if (this.syncTimer) return;
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      void this.syncNow();
    }, ms);
  }

  /** Cursor sync until nothing is left. Coalesces concurrent calls. */
  syncNow(): Promise<void> {
    if (this.syncing) {
      this.syncAgain = true;
      return this.syncing;
    }
    this.syncing = (async () => {
      try {
        do {
          this.syncAgain = false;
          await this.syncPass();
        } while (this.syncAgain);
      } finally {
        this.syncing = null;
      }
    })();
    return this.syncing;
  }

  private async syncPass() {
    if (!this.networkAvailable || this.state.authPaused || this.stopped) return;
    const prev = this.state.connectivity;
    this.patch({ connectivity: 'syncing' });
    try {
      for (let page = 0; page < 50; page++) {
        const cursors = await this.db.cursors.toArray();
        const res = await this.transport.sync({ cursors, limitPerConversation: 200 });
        const more = await this.applySync(res);
        if (!more) break;
      }
      const at = this.now();
      await this.db.meta.put({ key: 'lastSyncAt', value: at });
      this.patch({
        lastSyncAt: at,
        connectivity: this.transport.connect
          ? this.transport.connected
            ? 'online'
            : 'connecting'
          : 'online',
      });
    } catch (e) {
      const err = toError(e);
      if (err.code === 'SESSION_EXPIRED' || err.code === 'UNAUTHENTICATED')
        this.handleSessionExpired();
      this.patch({
        connectivity:
          e instanceof NetworkError ? 'connecting' : prev === 'syncing' ? 'online' : prev,
      });
      if (isMaintenanceError(err)) this.scheduleSync(MAINTENANCE_RETRY_MS * (1 + this.random()));
      if (e instanceof NetworkError)
        this.scheduleSync(backoffDelay(1, { ...this.opts.backoff, random: this.random }));
    }
  }

  /**
   * Stores one page of a sync. The chat list goes in first, then the messages in small
   * transactions (APPLY_BATCH messages each). A first sign-in or a long absence brings thousands
   * of messages; one transaction for all of them locked the database for many seconds, and every
   * screen that reads it waited. A chat's cursor is saved in the same transaction as its
   * messages, so closing the app half-way only means the rest is fetched again.
   */
  private async applySync(res: SyncResponse): Promise<boolean> {
    await this.db.transaction(
      'rw',
      [this.db.messages, this.db.conversations, this.db.cursors],
      async () => {
        const known = await this.db.conversations.bulkGet(
          res.conversations.map((c) => c.conversationId),
        );
        // Only what changed: writing the same chats again would redraw every screen listing them.
        const changed = res.conversations.filter((c, i) => !sameJson(known[i], c));
        await this.reconcileCleared(changed);
        await this.db.conversations.bulkPut(changed);
      },
    );
    let batch: SyncResponse['results'] = [];
    let size = 0;
    const write = async () => {
      if (batch.length) await this.applyResults(batch);
      batch = [];
      size = 0;
    };
    for (const r of res.results) {
      batch.push(r);
      size += r.changes.length;
      if (size >= APPLY_BATCH) {
        await write();
        if (this.stopped) return false;
      }
    }
    await write();
    for (const id of res.revokedConversationIds) await this.purgeConversation(id);
    await this.refreshCounts();
    // Acknowledge delivery of everything received from others, a few at a time.
    const acks = res.results
      .map((r) => ({
        id: r.conversationId,
        top: r.changes.reduce(
          (top, m) =>
            m.senderId !== this.opts.userId && m.serverSequence > top ? m.serverSequence : top,
          0,
        ),
      }))
      .filter((a) => a.top > 0);
    void Promise.all(
      Array.from({ length: Math.min(ACK_LANES, acks.length) }, async () => {
        for (let a = acks.shift(); a && !this.stopped; a = acks.shift())
          await this.markDelivered(a.id, a.top);
      }),
    );
    return res.results.some((r) => r.hasMore);
  }

  /** Messages, receipts and cursors of a few chats, in one short transaction. */
  private async applyResults(results: SyncResponse['results']) {
    await this.db.transaction(
      'rw',
      [this.db.messages, this.db.outbox, this.db.cursors, this.db.receipts],
      async () => {
        await this.upsertServerMessages(results.flatMap((r) => r.changes));
        await this.putReceipts(results.flatMap((r) => r.receipts));
        const cursors = await this.db.cursors.bulkGet(results.map((r) => r.conversationId));
        await this.db.cursors.bulkPut(
          results
            .filter((r, i) => !cursors[i] || r.nextCursor > cursors[i].afterChangeSequence)
            .map((r) => ({
              conversationId: r.conversationId,
              afterChangeSequence: r.nextCursor,
            })),
        );
      },
    );
  }

  /** Only receipts that say something new, so an unchanged one doesn't redraw the chat. */
  private async putReceipts(rows: Receipt[]) {
    if (!rows.length) return;
    const known = await this.db.receipts.bulkGet(rows.map((r) => [r.conversationId, r.userId]));
    const changed = rows.filter((r, i) => !sameJson(known[i], r));
    if (changed.length) await this.db.receipts.bulkPut(changed);
  }

  /**
   * Delete chat (for me): drop local messages up to the cleared mark. When the mark goes back
   * (restored from Recently Deleted), forget the cursor so the next sync fetches the history again.
   * Runs inside a transaction over messages, conversations and cursors.
   */
  private async reconcileCleared(list: Conversation[]) {
    for (const c of list) {
      const prev = await this.db.conversations.get(c.conversationId);
      const before = prev?.myClearedThrough ?? 0;
      const now = c.myClearedThrough ?? 0;
      if (now > before) {
        const rows = await this.db.messages
          .where('[conversationId+localCreatedAt]')
          .between([c.conversationId, Dexie.minKey], [c.conversationId, Dexie.maxKey])
          .toArray();
        await this.db.messages.bulkDelete(
          rows
            .filter((m) => m.serverSequence != null && m.serverSequence <= now)
            .map((m) => m.clientMessageId),
        );
      } else if (prev && now < before) {
        await this.db.cursors.delete(c.conversationId);
      }
    }
  }

  /** Lost access: remove the cached copy. Unsent local drafts are marked failed, not silently dropped. */
  private async purgeConversation(conversationId: string) {
    await this.db.transaction(
      'rw',
      [this.db.messages, this.db.outbox, this.db.conversations, this.db.cursors, this.db.receipts],
      async () => {
        const pending = await this.db.outbox
          .where('conversationId')
          .equals(conversationId)
          .toArray();
        const error: ApiError = {
          code: 'FORBIDDEN',
          message: 'You no longer have access to this conversation',
        };
        for (const p of pending) {
          await this.db.outbox.update(p.clientMessageId, { state: 'failed', lastError: error });
          await this.db.messages.update(p.clientMessageId, { status: 'failed', error });
        }
        const keep = new Set(pending.map((p) => p.clientMessageId));
        const all = await this.db.messages
          .where('[conversationId+localCreatedAt]')
          .between([conversationId, Dexie.minKey], [conversationId, Dexie.maxKey])
          .primaryKeys();
        await this.db.messages.bulkDelete(all.filter((k) => !keep.has(k)));
        await this.db.conversations.delete(conversationId);
        await this.db.cursors.delete(conversationId);
        await this.db.receipts.where('conversationId').equals(conversationId).delete();
      },
    );
    await this.refreshCounts();
  }

  // ---------- receipts & typing ----------

  async markRead(conversationId: string, upToSequence: number) {
    if (upToSequence < 1) return;
    try {
      const r = await this.transport.ackReceipt({ conversationId, kind: 'read', upToSequence });
      await this.db.receipts.put(r);
    } catch {
      /* best effort; next read ack covers it */
    }
  }

  async markDelivered(conversationId: string, upToSequence: number) {
    if (upToSequence < 1) return;
    try {
      await this.transport.ackReceipt({ conversationId, kind: 'delivered', upToSequence });
    } catch {
      /* best effort */
    }
  }

  setTyping(conversationId: string, typing: boolean, activity?: TypingActivity) {
    this.transport.setTyping?.(conversationId, typing, activity);
  }

  /** What someone in `typingIn` is doing when it isn't writing (recording, uploading). */
  typingActivity(conversationId: string, userId: string): TypingActivity | undefined {
    return this.typingActivities.get(`${conversationId}:${userId}`);
  }

  typingIn(conversationId: string): string[] {
    const m = this.typing.get(conversationId);
    if (!m) return [];
    const now = this.now();
    return [...m.entries()].filter(([, exp]) => exp > now).map(([id]) => id);
  }

  // ---------- quota ----------

  /**
   * Evicts the oldest confirmed messages beyond `keepPerConversation` when storage
   * usage exceeds `threshold`. Never touches unsent messages or the outbox.
   */
  async enforceQuota(
    opts: {
      estimate?: () => Promise<{ usage?: number; quota?: number }>;
      threshold?: number;
      keepPerConversation?: number;
    } = {},
  ) {
    const estimate =
      opts.estimate ??
      (() =>
        (globalThis.navigator?.storage?.estimate?.() ?? Promise.resolve({})) as Promise<{
          usage?: number;
          quota?: number;
        }>);
    const { usage, quota } = await estimate();
    if (!usage || !quota || usage / quota < (opts.threshold ?? 0.8)) return 0;
    const keep = opts.keepPerConversation ?? 500;
    let evicted = 0;
    for (const c of await this.db.conversations.toArray()) {
      const confirmed = await this.db.messages
        .where('[conversationId+serverSequence]')
        .between([c.conversationId, Dexie.minKey], [c.conversationId, Dexie.maxKey])
        .primaryKeys();
      if (confirmed.length > keep) {
        const drop = confirmed.slice(0, confirmed.length - keep);
        await this.db.messages.bulkDelete(drop);
        evicted += drop.length;
      }
    }
    return evicted;
  }
}

/** Ordered view of a conversation: confirmed by serverSequence, then unsent by local time. */
export async function listConversationMessages(
  db: ConnectDb,
  conversationId: string,
): Promise<LocalMessage[]> {
  const rows = await db.messages
    .where('[conversationId+localCreatedAt]')
    .between([conversationId, Dexie.minKey], [conversationId, Dexie.maxKey])
    .toArray();
  // Disappearing messages vanish on time even while this device is offline.
  const now = Date.now();
  return sortMessages(rows.filter((m) => !m.hiddenForMe && !isExpired(m, now)));
}

export function sortMessages(rows: LocalMessage[]): LocalMessage[] {
  return [...rows].sort((a, b) => {
    if (a.serverSequence != null && b.serverSequence != null)
      return a.serverSequence - b.serverSequence;
    if (a.serverSequence != null) return -1;
    if (b.serverSequence != null) return 1;
    return a.localCreatedAt - b.localCreatedAt;
  });
}

/** Sender-visible status, combining local state with receipt watermarks. */
export function displayStatus(
  m: LocalMessage,
  conversation: Pick<Conversation, 'memberIds'> | undefined,
  receipts: Receipt[],
): MessageStatus {
  if (m.status !== 'sent' || m.serverSequence == null || !conversation) return m.status;
  return deriveConfirmedStatus({
    serverSequence: m.serverSequence,
    senderId: m.senderId,
    memberIds: conversation.memberIds,
    receipts,
  });
}

/** Wipes the identity's local data (logout, device revoked). */
/**
 * Server reactions with this device's pending changes applied on top, so a
 * reaction shows instantly (and offline) and never flickers back during sync.
 */
export function overlayReactions(
  reactions: Reaction[],
  pending: Pick<PendingReaction, 'emoji' | 'op'>[],
  me: string,
): (Reaction & { mine: boolean; pending: boolean })[] {
  const out = reactions.map((r) => ({
    ...r,
    userIds: [...r.userIds],
    mine: r.userIds.includes(me),
    pending: false,
  }));
  for (const p of pending) {
    let r = out.find((x) => x.emoji === p.emoji);
    if (p.op === 'add') {
      if (!r) {
        r = { emoji: p.emoji, userIds: [], count: 0, mine: false, pending: true };
        out.push(r);
      }
      if (!r.mine) {
        r.mine = true;
        r.count += 1;
        r.userIds.push(me);
        r.pending = true;
      }
    } else if (r?.mine) {
      r.mine = false;
      r.count -= 1;
      r.userIds = r.userIds.filter((u) => u !== me);
      r.pending = true;
    }
  }
  return out.filter((r) => r.count > 0);
}

const isMessage = (x: unknown): x is Message =>
  !!x &&
  typeof x === 'object' &&
  typeof (x as Message).messageId === 'string' &&
  typeof (x as Message).serverSequence === 'number' &&
  typeof (x as Message).conversationId === 'string';

/**
 * A message with this device's queued edits, deletes and pins applied, so changes show
 * immediately (and offline) and don't flicker back while they're on their way.
 */
export function overlayMessage<
  M extends Pick<LocalMessage, 'content' | 'editedAt' | 'deletedAt' | 'pinned' | 'hiddenForMe'>,
>(
  m: M,
  pending: Pick<PendingAction, 'intent' | 'createdAt' | 'state'>[],
  me: string,
): M & { pendingChange: boolean } {
  let out = { ...m, pendingChange: false };
  for (const p of [...pending].sort((a, b) => a.createdAt - b.createdAt)) {
    if (!p.intent || p.state !== 'queued') continue;
    const at = new Date(p.createdAt).toISOString();
    const i: MessageIntent = p.intent;
    if (i.kind === 'edit')
      out = {
        ...out,
        content: { ...out.content, text: i.text },
        editedAt: at,
        pendingChange: true,
      };
    else if (i.kind === 'delete') out = { ...out, deletedAt: at, pendingChange: true };
    else if (i.kind === 'hide') out = { ...out, hiddenForMe: true, pendingChange: true };
    else
      out = {
        ...out,
        pinned: i.pinned ? (out.pinned ?? { pinnedBy: me, pinnedAt: at }) : null,
        pendingChange: true,
      };
  }
  return out;
}

export async function wipeLocalData(db: ConnectDb) {
  db.close();
  await Dexie.delete(db.name);
}

/** What a component waiting to be sent looks like (the server stamps the real one). */
function pendingLoopView(it: OutboxItem, userId: string): LoopView | null {
  try {
    return publicLoop(
      loopRecordFromDraft(it.payload.loop!, {
        componentId: it.clientMessageId,
        userId,
        now: new Date(it.createdAt),
      }),
    );
  } catch {
    return null;
  }
}
