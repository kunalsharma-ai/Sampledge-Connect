import type { LiveChange, LiveReaction, LiveView } from '@sampledge/contracts';
import type {
  CalendyFile,
  JourneyFile,
  HubChangedEvent,
  JourneyChangedEvent,
  OnlineAlertEvent,
  PresenceActivity,
  PresenceSettings,
  TeamStatusResponse,
  BookingProfile,
  UpdateBookingProfileRequest,
  GameActionRequest,
  GameKind,
  GameStanding,
  RoomView,
  Stroke,
  BusinessChangedEvent,
  GroupInvitePreview,
  GroupSettings,
  MessageSeenBy,
  MessageReactors,
  SetGroupIconRequest,
  Conversation,
  SetMyChatViewRequest,
  LoopChange,
  LoopConflict,
  LoopDraft,
  LoopOp,
  LoopResponse,
  TypingActivity,
  TypingEvent,
} from '@sampledge/contracts';
import { securityGate, securityNoticeOf } from '../lib/securityGate';
import { noteServerTime } from '../lib/server-clock';
import {
  TYPING_REFRESH_MS,
  applyGifChanges,
  EMPTY_GIF_PREFS,
  type GifMessageInput,
  type CreativeItem,
  type CreativeItemInput,
  type CreativeLibrary,
  creativeLibrary,
  setCreativeLibrary,
  type GifPrefs,
  type GifPrefsChange,
  liveKept,
  liveKeptKey,
  newKhId,
} from '@sampledge/contracts';
import { PresenceStore } from './presence';
import {
  type CallLogEntry,
  type CallLogFilter,
  type CallLogPage,
  effectiveStatus,
  CallSoundPrefsSchema,
  DEFAULT_VOICE_EFFECT_PREFS,
  VoiceEffectPrefsSchema,
  DEFAULT_CALL_SOUND_PREFS,
  type CallSoundPrefs,
  type VoiceEffectPrefs,
  type NotificationPrefs,
  type MessageTranslation,
  type TranslationPrefs,
  type TranslationStatus,
  TranslationPrefsSchema,
  DEFAULT_TRANSLATION_PREFS,
  type NotificationPrefsPatch,
  mergeNotificationPrefs,
  readNotificationPrefs,
  type UserStatus,
  type DndSchedule,
  type PresenceInfo,
  MAX_FORWARD_TARGETS,
  uuidv7,
  type VaultUploadRequest,
  backoffDelay,
  type CreateConversationRequest,
  type CreateMeetingRequest,
  type FindTimesRequest,
  type FindTimesResponse,
  type Meeting,
  type MeetingReminderEvent,
  type RsvpResponse,
  type SeriesScope,
  MAX_RECENT_SEARCHES,
  type RecentSearches,
  type SearchResponse,
  type UpdateMeetingRequest,
  type MyWorkingHours,
  type WorkingHours,
  applyChatThemeChange,
  type IconStudioState,
  type SaveIconCollection,
  chatThemeImagePath,
  EMPTY_ZONE_THEME_STATE,
  applyZoneThemeChange,
  type ZoneThemeChange,
  type ZoneThemeState,
  resolveChatThemeChoice,
  type ChatThemeChange,
  type ChatThemeChoice,
  type ChatThemeImageUpload,
  type ChatThemeId,
  type ChatThemePolicy,
  type ChatThemeState,
  type Appearance,
  type LanguageCode,
  DEFAULT_MESSAGE_EDITING_STATE,
  type EditPollRequest,
  type UpdateApprovalRequest,
  type UpdateConversationRequest,
  type MessageEditHistory,
  type MessageEditingPolicy,
  type MessageEditingState,
  type CallAppearance,
  type FaceFilterId,
  type CallBackgroundChoice,
  type CallBackgroundPolicyInput,
  type CallBackgroundState,
  type CallMinutesResponse,
  type InboxConversationDetail,
  type UpdateInboxConversationRequest,
  type InboxSettings,
  type ChatExportAccess,
  type ChatExportRequest,
  type MeetingMinutes,
  type MinutesConfig,
  type MinutesDocumentQuery,
  type MinutesChangedEvent,
  documentFileName,
  type Message,
  type NotifyLevel,
  type PushStatus,
  type SendMessageAck,
  type SendMessageRequest,
  type SetReactionRequest,
  type RecordingList,
  type FileList,
  type DeleteFilesResult,
  type ListFilesQuery,
  type IntegrationTestResult,
  type IntegrationValues,
  type IntegrationView,
  type ModerationActionKind,
  type ModerationQueue,
  type NetworkAdminView,
  type NetworkSuspensions,
  type ReportStatus,
  type CreatePollRequest,
  type Poll,
  type PostingPolicy,
  type ScheduledMessage,
  type Task,
  type BookingPage,
  type CreateBookingPageRequest,
  type UpdateBookingPageRequest,
  type UpdateProfileRequest,
  type MyRichProfile,
  type UploadTicket,
  type ProfileMode,
  type SkillEndorsement,
  type SocialSphere,
  type SocialActivityKind,
  type SocialActivityPage,
  type UpdateSocialSphere,
  type Highlight,
  type HighlightInput,
  type ProfilePeopleKind,
  type ProfilePeopleList,
  type RichProfile,
  type LinkPreview,
  type UpdateRichProfile,
  type CardInsights,
  type InsightRange,
  type ReportConfig,
  type ReportFormat,
  type ReportRun,
  type MyCard,
  type PublicCard,
  type ScannedCard,
  type ShareChannel,
  type UpdateCardSettings,
  type Approval,
  type AdminOverview,
  type AuditPage,
  type AuditQuery,
  type InviteMemberRequest,
  InvitedMember,
  type UserSummary,
  type BrandingInput,
  type BrandingView,
  type AiAskRequest,
  type AiAskResponse,
  type AiDigest,
  type AiDigestRequest,
  type AiMeetingSummary,
  type AiProposal,
  type AiSearchRequest,
  type AiSearchResponse,
  type AiStatus,
  type AiSuggestedReplies,
  type AiSummary,
  type AiTranscript,
  type AiTranslation,
  type ConfirmAiProposalRequest,
  type SummaryRange,
  type CreateTaskRequest,
  type UpdateTaskRequest,
  type CreateApprovalRequest,
  type DecideApprovalRequest,
  SCHEDULE_MIN_LEAD_MS,
  type TenantArea,
  type PlatformChangedEvent,
  type SafetyChangedEvent,
  type SecurityChangedEvent,
  type SystemChangedEvent,
  type ComplianceChangedEvent,
  DEFAULT_GREETING_POLICY,
  DEFAULT_FILE_SHARING_POLICY,
  FileSharingPolicySchema,
  type FileSharingPolicy,
  GreetingPolicySchema,
  type GreetingCard,
  type AvatarStickerMessage,
  type StickerMessage,
  type CreativeMessage,
  type TemporaryOptions,
  type GreetingPolicy,
  type ChatBackgroundAdjust,
  DEFAULT_CHAT_PREFS,
  MAX_ARCHIVE_BATCH,
  MAX_PINNED_CHATS,
  normalizeLabels,
  type ChatPrefs,
  type MessageHit,
  type PersonalFilter,
  type Reminder,
  type SetSharedChatTheme,
  DEFAULT_COVER_FRAMING,
  type CoverFraming,
  MAX_CONTACT_MATCH,
  type ContactsList,
  type ContactsMatchResult,
  type ContactsSearchResult,
  type RemovedContactsList,
  isMaintenanceError,
} from '@sampledge/contracts';
import { isNetworkTenant } from '../auth/session';
import { NETWORK_SCOPES, pathInScopes, type NetworkScope } from '../lib/networkSpace';
import type { PendingInbox } from '../lib/inbox';
import { withLinkTail } from '../lib/booking';
import type { SessionManager } from '../auth/session';
import type {
  LocalChatView,
  LocalMessage,
  LocalNotification,
  LocalSearch,
  LocalFile,
  LocalFilesQuery,
  LocalStore,
  PendingFileInput,
} from '../db/store';
import {
  approvalMatches,
  isLocalId,
  LOCAL_PREFIX,
  taskMatches,
  type ActionInput,
  type ActionKind,
  type LocalApproval,
  type LocalBookingPage,
  type LocalBookmark,
  type LocalKind,
  type LocalScheduled,
  type LocalTask,
  type PendingVoice,
  type QueuedAction,
  type MinutesPatch,
  type TranscriptPatch,
} from '../db/work';
import {
  transcriptRequest,
  withPendingTranscript,
  type TranscriptionSettings,
} from '../lib/transcript';
import { Emitter } from '../lib/emitter';
import { forwardSnapshot } from '../lib/forward';
import type {
  ListNotificationsQuery,
  MarkNotificationsReadRequest,
} from '../sync/notificationTypes';
import { deleteLocalFile, pruneLocalFiles } from '../lib/localFiles';
import { OutboxProcessor } from '../sync/outbox';
import { CallController } from './calls';
import type { RealtimeClient, SocketState } from '../sync/realtime';
import { SyncEngine } from '../sync/syncEngine';
import { applyRichPatch } from '../lib/richProfile';
import {
  isLocalUpload,
  localUploadUri,
  UNKNOWN_CALL_BACKGROUND,
  withPendingCallBackground,
} from '../lib/callBackground';
import {
  type NetworkMethod,
  TransportError,
  type ApiTransport,
  type DeviceSession,
  type DirectoryUser,
  type ApprovalQuery,
  type RecordingsQuery,
  type TaskQuery,
  type SearchParams,
  type UploadFile,
  type VoiceUploadFile,
} from '../sync/transport';

/** What the connectivity indicator shows. */
export type Connectivity =
  | 'online' // network up, realtime connected
  | 'connecting' // network up, realtime (re)connecting; REST still used
  | 'offline' // no network: reading the cache, queueing writes
  | 'sessionExpired' // signed out by the server; queue paused
  | 'noServer'; // local demo workspace

export interface EngineState {
  connectivity: Connectivity;
  networkUp: boolean;
  socket: SocketState;
  pending: number;
  syncing: boolean;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  /** Why the notification feed could not be loaded (null when it is current or not tried yet). */
  notificationsError: string | null;
}

/**
 * Wires the local store, outbox, cursor sync and realtime link together and reacts
 * to connectivity, app foregrounding and session changes.
 */
/** Settings key for the server's copy of your recent searches. */
const HOURS_KEY = 'workingHours';
/** Settings key for the server's copy of your chat theme and the organization's rules. */
const THEME_KEY = 'chatTheme';
const ZONE_THEMES_KEY = 'zoneThemes';
const ICONS_KEY = 'iconverse';
/** Settings key for the server's copy of your app palette and light/dark mode. */
const APPEARANCE_KEY = 'appearance';
const LANGUAGE_KEY = 'language';
const CHAT_PREFS_KEY = 'chat.prefs';
const REMINDERS_KEY = 'chat.reminders';

/** GET /v1/personal-space/items (docs/chat-spaces.md). */
export interface PersonalItemsPage {
  conversationId: string;
  items: Message[];
  nextCursor: number | null;
  labels: { label: string; count: number }[];
}
/** Settings key for the organization's message editing rules (docs/editing.md). */
const EDITING_KEY = 'messageEditing';
const CREATIVE_ITEMS_KEY = 'creative.items';
const CREATIVE_LIBRARY_KEY = 'creative.library';
const GREETING_KEY = 'greetingPolicy';
const FILE_SHARING_KEY = 'fileSharingPolicy';
const RECENT_KEY = 'search.recent';
const SAVING_KEY = 'search.saving';
/** Settings key for the server's copy of your GIF favourites, recents and searches. */
const GIF_PREFS_KEY = 'gifs.prefs';
/** Settings key for the server's copy of your call background, the rules and the branding. */
const CALL_BG_KEY = 'callBackground';
const CALL_SOUNDS_KEY = 'callSounds';
const VOICE_FX_KEY = 'voiceEffects';
const VOICE_FX_PENDING_KEY = 'voiceEffects.pending';
const NOTIFY_PREFS_KEY = 'notificationPrefs';
const TRANSLATION_KEY = 'translationPrefs';
const TRANSLATION_STATUS_KEY = 'translationStatus';
/** Settings keys for minutes: the organization's options, and the minutes of each call. */
const MINUTES_CONFIG_KEY = 'minutes.config';
const TRANSCRIPTION_KEY = 'ai.transcription';
const transcriptKey = (attachmentId: string) => `transcript.${attachmentId}`;
const NET_PREFIX = 'net:';
/** Settings keys for Help center questions, by their API path. */
const supportKey = (path: string) => `support:${path}`;
const hubKey = (path: string) => `hub:${path}`;
const CONTACTS_KEY = 'contacts:list';
const CELEBR_PREFIX = 'celebr:';
const celebrKey = (path: string) => `${CELEBR_PREFIX}${path}`;
const CALENDY_PREFIX = 'calendy:';
const JOURNEY_PREFIX = 'journey:';
const KH_PREFIX = 'kh:';
const khKey = (path: string) => `${KH_PREFIX}${path}`;
const netKey = (path: string) => `${NET_PREFIX}${path}`;
const minutesKey = (callId: string) => `minutes.call.${callId}`;
const minutesListKey = (conversationId: string) => `minutes.list.${conversationId}`;
/** Settings keys for the Client Inbox: each list and conversation read, by its API path. */
const INBOX_PREFIX = 'inbox:';
const inboxKey = (path: string) => `${INBOX_PREFIX}${path}`;
const inboxDetailPath = (id: string) => `/v1/inbox/conversations/${encodeURIComponent(id)}`;

const CALL_LOG_CACHE = 'calllog.all';
const TEAM_STATUS_KEY = 'team.status';

function applyFavourite(r: TeamStatusResponse, userId: string, favourite: boolean) {
  r.favourites = favourite
    ? [...new Set([...r.favourites, userId])]
    : r.favourites.filter((x) => x !== userId);
  r.members = r.members.map((m) => (m.userId === userId ? { ...m, favourite } : m));
}
const CALL_LOG_MISSED = 'calllog.missed';
const CALL_LOG_SEEN_PENDING = 'calllog.seenPending';

export class ConnectEngine {
  readonly events = new Emitter<{
    state: EngineState;
    /** A new unread notification arrived live (drives the in-app banner). */
    notification: LocalNotification;
    /** A meeting you attend starts soon (drives the reminder banner). */
    meetingReminder: MeetingReminderEvent;
    /** The set of messages you saved for later changed. */
    bookmarks: ReadonlySet<string>;
    /** One of your scheduled messages changed here, on another device or by being sent. */
    scheduled: ScheduledMessage | null;
    /** A task or approval you are involved in was created or changed (here or live). */
    work: { kind: 'task' | 'approval' | 'board' | 'comment' } | null;
    /** The server refused a change made on this device (shown briefly; server state wins). */
    actionRefused: { kind: ActionKind; reason: string; label?: string };
    /** A Loop component edit met someone else's newer change (the card offers Use mine). */
    loopConflict: { messageId: string };
    /**
     * SampConnect Network data changed (`scope` from the server, or null for a change queued or
     * read here): screens re-read what they show.
     */
    network: { scope: NetworkScope | null };
    /** Platform operators: the report queue or suspensions changed (live, or after a reconnect). */
    moderation: { scope: 'reports' | 'suspensions' | null };
    /** Console Admins: a console area changed (live), or null after a reconnect: reload. */
    platform: { area: PlatformChangedEvent['area'] | null; tenantId?: string };
    safety: SafetyChangedEvent;
    security: SecurityChangedEvent;
    /** Maintenance or announcements changed (docs/maintenance.md). */
    system: SystemChangedEvent;
    /** Your plan or usage changed (live), or null after a reconnect: re-read entitlements. */
    entitlements: { reason: string | null };
    /** Games hub (docs/games-hub.md). `games` null = re-read after a reconnect. */
    gameRoom: RoomView;
    gameDraw: { roomId: string; round: number; strokes: Stroke[]; clear?: boolean };
    games: {
      scope: 'me' | 'settings' | 'competition' | 'names' | 'brain' | 'teams' | 'tournaments' | null;
    };
    /** Company game leaderboards may have moved (throttled per workspace). */
    gameRanks: { at: number };
    streaks: { scope: 'me' | 'friends' | null };
    /** Your avatar, looks or avatar privacy changed on some device. */
    avatar: { scope: 'me' };
    social: { scope: 'accounts' | 'posts' | 'library' | null; postId?: string; company?: boolean };
    compliance: { area: ComplianceChangedEvent['area'] | null };
    branding: BrandingView;
    /** An admin added or changed a member on this device (other devices see it on sync). */
    members: UserSummary;
    /** An admin changed an organization setting elsewhere; screens showing it reload. */
    tenant: { area: TenantArea };
    /** A project changed (for the projects screen when it ships on mobile). */
    project: { projectId: string };
    /** A booking page you host changed here, on another device or by a co-host. */
    booking: { bookingPageId: string } | null;
    /** Your personal booking link (handle, intro, meeting types, on/off) changed anywhere. */
    bookingProfile: BookingProfile;
    /** Your own profile changed on this phone, or a change of it reached the server. */
    profile: null;
    /** Scan Profile: your card, scanned cards or insights changed (null: re-read everything). */
    scanProfile: { area: 'card' | 'scanned' | 'insights' | null };
    /** Storage use or share changed (docs/storage-quotas.md); null after a reconnect. */
    storage: { usedBytes: number; limitBytes: number | null } | null;
    /** Business access, profile or CRM changed (docs/business.md); null after a reconnect. */
    business: { area: BusinessChangedEvent['area'] } | null;
    /** Your recent searches changed here or on another of your devices. */
    recentSearches: string[];
    searchSaving: boolean;
    /** GIF favourites/recents/searches changed here or on another device (docs/gifs.md). */
    gifPrefs: GifPrefs;
    creative: { scope?: 'library' };
    /** Your working hours changed here or on another device. */
    workingHours: MyWorkingHours;
    /** Your chat theme or the organization's rules changed, here or elsewhere. */
    chatTheme: ChatThemeState;
    /** Saved panel themes, or the organization's, changed (docs/trinity-themes.md). */
    zoneThemes: ZoneThemeState;
    /** Icon rules, workspace icons, your collections or uploads changed. */
    icons: IconStudioState;
    /** Your app palette or light/dark mode changed here or on another device. */
    appearance: Appearance | null;
    /**
     * The account's app language: `live` when picked on another device just now (null there
     * means "follow each device"); otherwise the saved copy read at sign-in or reconnect.
     */
    language: { language: LanguageCode | null; live: boolean };
    /** The organization's message editing rules, or what your role may do, changed. */
    messageEditing: MessageEditingState;
    /** The organization's greeting card rules changed. */
    greetingPolicy: GreetingPolicy;
    /** The workspace's file sharing rules changed (docs/file-sharing.md). */
    fileSharing: FileSharingPolicy;
    /** Your call background, the organization's rules or the branding changed, here or elsewhere. */
    callBackground: CallBackgroundState;
    /** Your ringtones or call sound settings changed, here or on another device. */
    callSounds: CallSoundPrefs;
    voiceEffects: VoiceEffectPrefs;
    /** Your notification settings changed, here or on another device. */
    notificationPrefs: NotificationPrefs;
    /** Your translation preferences or the server's translation status changed. */
    translation: { prefs: TranslationPrefs; status: TranslationStatus | null };
    /** "X is online now" pop-up (docs/team-status.md). */
    onlineAlert: OnlineAlertEvent;
    /** Team status list or your favourites changed (re-read with getTeamStatus). */
    teamStatus: TeamStatusResponse | null;
    /** Minutes of a call changed here, on another device or by someone else. */
    minutes: { callId: string; conversationId: string };
    /** A recording transcript was corrected, checked or translated. */
    transcript: { attachmentId: string };
    /**
     * The Client Inbox changed (a conversation, or null for "re-read everything"): here, on
     * another of your devices or by another agent. Screens re-read the cache.
     */
    inbox: { conversationId: string | null };
    /** Your Voice changed (here, on another device, or by a team): open screens read again. */
    support: { queryId: string | null };
    /** Community Hub: what changed; null = read again (back online, or a queued change went). */
    hub: HubChangedEvent | null;
    /** VibeLive changed; null after a reconnect (docs/vibelive.md). */
    live: LiveChange | null;
    /**
     * Call history changed (a call you're in, or Calls opened, removed or cleared on any of
     * your devices). `missedUnseen` is the badge.
     */
    callLog: { missedUnseen: number };
    /**
     * A call recording, its transcript or notes changed (docs/call-records.md); null after a
     * reconnect (re-read everything open).
     */
    callRecord: { recordId: string; callId: string; noteId?: string; deleted?: boolean } | null;
    /**
     * The calendar changed (blocks, preferences, sync, or any meeting): here, on another device,
     * from SampForce or after a reconnect. Calendar screens re-read.
     */
    calendar: { area: 'blocks' | 'prefs' | 'sync' | 'meetings' };
    /** Birthdays, wishes or achievements changed (here, on another device or by someone else). */
    celebration: { scope: string | null; userId: string | null };
    /** My Calendar or the occasion theme rules changed; the cached copies are fresh already. */
    calendy: null;
    /** My Journey: null = this phone's copy or queue changed; a scope = the server's did. */
    journey: JourneyChangedEvent | null;
    /** The Samp apps' names, logos or colours changed (docs/app-chats.md). */
    sampApps: undefined;
    /** Shared events changed (docs/global-calendar.md): open screens read them again. */
    calendyWorld: null;
    /** Knowledge Hub items or rules changed (here, on another device, or after a reconnect). */
    knowledge: { itemIds: string[] | null };
    /** The console changed the Learning Hub's look or articles. */
    learning: null;
    /** The Vault changed here or on another device, or after a reconnect. */
    vault: null;
    /** Contacts changed: a star here or on another device, someone's number or privacy, or your
     * connections and follows. The Contacts screen re-reads its cached copy. */
    contacts: null;
    /** Archived Chats setting, your reminders or saved items changed (docs/chat-spaces.md). */
    chatSpaces: { area: 'prefs' | 'reminders' | 'items' };
  }>();
  private readonly outbox: OutboxProcessor;
  /** Call signalling (live calls, ringing, the call you are in). */
  readonly calls: CallController;
  private readonly sync: SyncEngine;
  private _state: EngineState = {
    connectivity: 'offline',
    networkUp: false,
    socket: 'disconnected',
    pending: 0,
    syncing: false,
    lastSyncAt: null,
    lastSyncError: null,
    notificationsError: null,
  };
  private unsubs: (() => void)[] = [];
  private syncAttempt = 0;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  private notificationsRun: Promise<void> | null = null;
  private notificationsAgain = false;
  private levelsRun: Promise<void> | null = null;
  private flagsRun: Promise<void> | null = null;
  private rsvpRun: Promise<void> | null = null;
  private meetingsRun: Promise<void> | null = null;
  private workRun: Promise<void> | null = null;
  /** Live presence badges and last seen (docs/presence.md). */
  readonly presence: PresenceStore;

  constructor(
    readonly store: LocalStore,
    private readonly api: ApiTransport,
    private readonly session: SessionManager,
    private readonly realtime: RealtimeClient | null,
  ) {
    this.sync = new SyncEngine(store, api, { overlay: (users) => this.overlayProfile(users) });
    this.presence = new PresenceStore((ids) => this.api.lookupPresence(ids));
    // The directory carries everyone's presence when it was fetched.
    const seed = () =>
      void store.getSetting('directory').then((raw) => {
        if (!raw) return;
        this.presence.setMany(
          (JSON.parse(raw) as DirectoryUser[]).map((u) =>
            u.presence && typeof u.presence === 'object' ? u.presence : null,
          ),
        );
      });
    seed();
    store.events.on('settings', ({ key }) => key === 'directory' && seed());
    this.calls = new CallController(api, store.selfUserId);
    this.outbox = new OutboxProcessor({
      store,
      send: (req) => this.sendOne(req),
      edit: (id, text, mentions) => api.editMessage(id, { content: { text, mentions } }),
      remove: (id, scope) => api.deleteMessage(id, scope),
      react: (req) => this.reactOne(req),
      upload: async (f, conversationId) => {
        const done = this.showActivity(conversationId, 'uploading');
        try {
          const up = await api.uploadFile(
            {
              conversationId,
              fileName: f.fileName,
              mimeType: f.mimeType,
              sizeBytes: f.sizeBytes,
              ...(f.width ? { width: f.width } : {}),
              ...(f.height ? { height: f.height } : {}),
              ...(f.recording ? { recording: f.recording } : {}),
              ...(f.recording && f.durationMs ? { durationMs: Math.round(f.durationMs) } : {}),
            },
            f.localUri,
            true,
          );
          return up.attachmentId;
        } finally {
          done();
        }
      },
      onSecurity: (clientId, details) =>
        void this.refusedBySecurity(clientId, details).catch(() => undefined),
      runAction: (a) => this.runAction(a),
      refuseAction: (a, err) => this.refuseAction(a, err),
      canSend: () => this._state.networkUp && session.state === 'active',
      onAuthError: (err) => void this.handleAuthError(err),
    });
  }

  get state(): EngineState {
    return this._state;
  }

  async start(): Promise<void> {
    await this.store.requeueInflight();
    await this.store.work.requeueInflight();
    // Copies of files whose message was discarded or evicted.
    const live = await this.store.liveFileUris();
    for (const p of await this.store.work.pendingCallBackground())
      if (p.kind === 'callbg.image') live.add(p.localUri);
    for (const p of await this.store.work.pendingNetwork()) if (p.media) live.add(p.media.localUri);
    pruneLocalFiles(live);
    this.patch({ lastSyncAt: (await this.store.getSetting('sync.lastSuccessAt')) ?? null });
    await this.refreshPending();
    this.unsubs.push(
      this.store.events.on('outbox', () => void this.refreshPending()),
      this.session.events.on('state', (s) => {
        if (s === 'active') {
          this.realtime?.reconnect();
          void this.resume();
        }
        this.recompute();
      }),
    );
    if (this.realtime) {
      this.calls.attach(this.realtime);
      this.unsubs.push(
        this.realtime.events.on('state', (socket) => this.patch({ socket })),
        this.realtime.events.on('presence', (v) => this.presence.set(v)),
        this.realtime.events.on('onlineAlert', (a) => this.events.emit('onlineAlert', a)),
        this.realtime.events.on(
          'teamFavourites',
          (e) => void this.receiveTeamFavourites(e.favourites),
        ),
        this.realtime.events.on('presenceSettings', (v) => {
          this.presence.setSettings(v);
          void this.store.setSetting('presence.settings', JSON.stringify(v));
        }),
        this.realtime.events.on('state', (s) => {
          if (s !== 'connected') return;
          this.presence.refetchKnown();
          void this.loadPresenceSettings();
        }),
        this.realtime.events.on('needsSync', () => void this.resume()),
        this.realtime.events.on('state', (s) => s === 'connected' && void this.calls.refresh()),
        this.realtime.events.on('notification', (n) => void this.receiveNotification(n)),
        this.realtime.events.on('scheduledUpdated', (m) => {
          void this.store.work
            .upsert('scheduled', [m])
            .then(() => this.events.emit('scheduled', m));
        }),
        this.realtime.events.on('work', (w) => {
          void (
            w.kind === 'task'
              ? this.store.work.upsert('task', [w.task])
              : this.store.work.upsert('approval', [w.approval])
          ).then(() => this.events.emit('work', { kind: w.kind }));
        }),
        this.realtime.events.on('workHub', (w) => this.events.emit('work', { kind: w.kind })),
        this.realtime.events.on('bookmark', (b) => void this.receiveBookmark(b)),
        // Names and the people picker follow profile and membership changes made anywhere.
        this.realtime.events.on('directory', () => void this.sync.refreshDirectory()),
        this.realtime.events.on('tenant', (e) => void this.receiveTenant(e.area)),
        this.realtime.events.on('project', (e) => this.events.emit('project', e)),
        this.realtime.events.on('booking', (e) => void this.receiveBooking(e)),
        this.realtime.events.on(
          'bookingProfile',
          (e) => void this.receiveBookingProfile(e.profile),
        ),
        this.realtime.events.on('searchRecent', (e) => void this.receiveRecent(e)),
        this.realtime.events.on('creative', (e) => this.events.emit('creative', e)),
        this.realtime.events.on('gifPrefs', (e) => void this.receiveGifPrefs(e.prefs)),
        this.realtime.events.on('scanProfile', (e) => this.events.emit('scanProfile', e)),
        this.realtime.events.on('storage', (e) => this.events.emit('storage', e)),
        this.realtime.events.on('business', (e) => this.events.emit('business', { area: e.area })),
        this.realtime.events.on('state', (st) => {
          if (st !== 'connected') return;
          this.events.emit('scanProfile', { area: null });
          this.events.emit('business', null);
        }),
        this.realtime.events.on(
          'chatTheme',
          () => void this.refreshChatTheme().catch(() => undefined),
        ),
        this.realtime.events.on(
          'zoneThemes',
          () => void this.refreshZoneThemes().catch(() => undefined),
        ),
        this.realtime.events.on('icons', () => void this.refreshIcons().catch(() => undefined)),
        this.realtime.events.on('appearance', (e) => void this.receiveAppearance(e.appearance)),
        this.realtime.events.on('notificationPrefs', (e) => {
          void this.store
            .setSetting(NOTIFY_PREFS_KEY, JSON.stringify(e.prefs))
            .then(() => this.getNotificationPrefs())
            .then((p) => this.events.emit('notificationPrefs', p));
        }),
        this.realtime.events.on('language', (e) => void this.receiveLanguage(e.language, true)),
        this.realtime.events.on('translationPrefs', (e) => {
          void this.store
            .setSetting(TRANSLATION_KEY, JSON.stringify(e.prefs))
            .then(() => this.emitTranslation());
        }),
        this.realtime.events.on('meetingsChanged', (e) => {
          if (e.area === 'working_hours') void this.refreshWorkingHours().catch(() => undefined);
          if (e.area === 'call_background')
            void this.refreshCallBackground().catch(() => undefined);
          if (e.area === 'call_sounds') void this.refreshCallSounds().catch(() => undefined);
          if (e.area === 'voice_effects') void this.refreshVoiceEffects().catch(() => undefined);
        }),
        this.realtime.events.on('chatSpaces', (e) =>
          e.area === 'prefs'
            ? void this.refreshChatPrefs()
            : void this.refreshReminders().then(() =>
                this.events.emit('chatSpaces', { area: 'items' }),
              ),
        ),
        this.realtime.events.on('minutes', (e) => void this.receiveMinutes(e)),
        this.realtime.events.on('transcript', (e) => void this.receiveTranscript(e.attachmentId)),
        this.realtime.events.on('network', (e) => void this.refreshNetwork([e.scope], e.scope)),
        this.realtime.events.on('moderation', (e) => this.events.emit('moderation', e)),
        this.realtime.events.on(
          'state',
          (s) => s === 'connected' && this.events.emit('moderation', { scope: null }),
        ),
        this.realtime.events.on('platform', (e) => this.events.emit('platform', e)),
        this.realtime.events.on('system', (e) => this.events.emit('system', e)),
        this.realtime.events.on('safety', (e) => this.events.emit('safety', e)),
        this.realtime.events.on('security', (e) => this.events.emit('security', e)),
        this.realtime.events.on('entitlements', (e) => this.events.emit('entitlements', e)),
        this.realtime.events.on('gameRoom', (r) => this.events.emit('gameRoom', r)),
        this.realtime.events.on('gameDraw', (e) => this.events.emit('gameDraw', e)),
        this.realtime.events.on('games', (e) => this.events.emit('games', e)),
        this.realtime.events.on('gameRanks', (e) => this.events.emit('gameRanks', e)),
        this.realtime.events.on('streaks', (e) => this.events.emit('streaks', e)),
        this.realtime.events.on('avatar', (e) => this.events.emit('avatar', e)),
        this.realtime.events.on('social', (e) => this.events.emit('social', e)),
        this.realtime.events.on(
          'state',
          (s) => s === 'connected' && this.events.emit('social', { scope: null }),
        ),
        this.realtime.events.on(
          'state',
          (s) => s === 'connected' && this.events.emit('games', { scope: null }),
        ),
        this.realtime.events.on(
          'state',
          (s) => s === 'connected' && this.events.emit('entitlements', { reason: null }),
        ),
        this.realtime.events.on('compliance', (e) => this.events.emit('compliance', e)),
        this.realtime.events.on(
          'state',
          (s) => s === 'connected' && this.events.emit('compliance', { area: null }),
        ),
        this.realtime.events.on('support', (e) => this.refreshSupport(e.queryId)),
        this.realtime.events.on('hub', (e) => this.events.emit('hub', e)),
        this.realtime.events.on('state', (s) => s === 'connected' && this.events.emit('hub', null)),
        this.realtime.events.on('sampApps', () => this.events.emit('sampApps', undefined)),
        this.realtime.events.on('voice', () => this.refreshSupport()),
        this.realtime.events.on('live', (e) => this.events.emit('live', e)),
        this.realtime.events.on(
          'state',
          (s) => s === 'connected' && this.events.emit('live', null),
        ),
        this.realtime.events.on('callRecord', (e) => this.events.emit('callRecord', e)),
        this.realtime.events.on(
          'state',
          (s) => s === 'connected' && this.events.emit('callRecord', null),
        ),
        this.realtime.events.on('callLog', (e) => {
          if (typeof e.missedUnseen === 'number') void this.setMissedCalls(e.missedUnseen);
          else void this.refreshMissedCalls();
        }),
        this.realtime.events.on('state', (s) => {
          if (s !== 'connected') return;
          // Calls opened while offline: clear the badge everywhere now; then re-read it.
          void this.store
            .getSetting(CALL_LOG_SEEN_PENDING)
            .then((pending) =>
              pending === '1' ? this.markCallsSeen() : this.refreshMissedCalls(),
            );
        }),
        this.realtime.events.on('calendar', (e) => this.events.emit('calendar', e)),
        this.realtime.events.on('meetingUpsert', () =>
          this.events.emit('calendar', { area: 'meetings' }),
        ),
        this.realtime.events.on(
          'state',
          (s) => s === 'connected' && this.events.emit('calendar', { area: 'meetings' }),
        ),
        this.realtime.events.on(
          'celebration',
          (e) => void this.refreshCelebrations(e.scope, e.userId ?? null),
        ),
        this.realtime.events.on('calendy', (e) => {
          if (e?.scope === 'world') this.events.emit('calendyWorld', null);
          else void this.refreshCalendy();
        }),
        this.realtime.events.on('journey', (e) => {
          // The kept copy first, so a change just sent never jumps back for a moment.
          if (e.scope === 'me')
            void this.refreshJourney().then(() => this.events.emit('journey', e));
          else this.events.emit('journey', e);
        }),
        this.realtime.events.on('knowledge', (e) => void this.refreshKnowledge(e.itemIds ?? null)),
        this.realtime.events.on('learning', () => this.events.emit('learning', null)),
        this.realtime.events.on('vault', () => this.events.emit('vault', null)),
        this.realtime.events.on('contacts', () => void this.refreshContacts()),
        this.realtime.events.on('directory', () => void this.refreshContacts()),
        this.realtime.events.on(
          'network',
          (e) =>
            ['connections', 'follows', 'blocks', 'profile', 'requests'].includes(e.scope) &&
            void this.refreshContacts(),
        ),
        this.realtime.events.on('state', (s) => s === 'connected' && void this.refreshContacts()),
        this.realtime.events.on(
          'state',
          (s) => s === 'connected' && this.events.emit('platform', { area: null }),
        ),
        this.realtime.events.on('inbox', (e) => void this.refreshInbox(e.conversationId)),
        this.realtime.events.on('myVote', (v) => {
          void this.store.work.setVote(v.messageId, v.optionIds).then(async () => {
            const m = await this.store.getMessageByServerId(v.messageId);
            if (m) this.store.notifyMessages(m.conversationId);
          });
        }),
        this.realtime.events.on('meetingReminder', (e) => {
          const mine = e.meeting.attendees.find((a) => a.userId === this.store.selfUserId);
          if (e.meeting.status === 'scheduled' && mine?.response !== 'declined')
            this.events.emit('meetingReminder', e);
        }),
        this.realtime.events.on('notificationsRead', ({ unreadCount }) => {
          void this.store.setNotificationUnread(unreadCount);
          void this.refreshNotifications();
        }),
        this.realtime.events.on('notificationsDeleted', ({ notificationIds }) => {
          void this.store.deleteNotificationsLocally(notificationIds, { queue: false });
        }),
        this.realtime.events.on(
          'sessionExpired',
          () => void this.handleAuthError(new TransportError('expired', 'api', 'SESSION_EXPIRED')),
        ),
      );
    }
    this.recompute();
  }

  stop(): void {
    this.calls.stop();
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.outbox.stop();
    this.realtime?.disconnect();
    if (this.syncTimer) clearTimeout(this.syncTimer);
    if (this.authTimer) clearTimeout(this.authTimer);
    this.authTimer = null;
  }

  /** Feed from NetInfo. */
  setNetworkUp(up: boolean): void {
    if (up === this._state.networkUp) return;
    this.patch({ networkUp: up });
    if (up) {
      if (this.session.state === 'active') this.realtime?.connect();
      void this.resume();
    }
  }

  /**
   * The app left or returned to the foreground. In the background the realtime link is closed
   * so the server treats this device as away (and can push to it); it reopens on return.
   */
  setForeground(foreground: boolean): void {
    if (!foreground) return this.realtime?.disconnect();
    if (this._state.networkUp && this.session.state === 'active') this.realtime?.connect();
    void this.resume();
  }

  /** App returned to the foreground or the user pulled to refresh. */
  async resume(): Promise<void> {
    if (!this._state.networkUp || this.session.state !== 'active') return;
    if (this.inNetwork) {
      // SampConnect Network has chat, calls and its own lists, but no meetings or work items.
      await Promise.all([
        this.outbox
          .kick()
          .then(() =>
            Promise.all([
              this.refreshWork(),
              this.refreshNetwork(),
              this.refreshSupport(),
              this.refreshCelebrations(null, null),
              this.refreshCalendy(),
              this.refreshJourney(),
              this.refreshKnowledge(null),
            ]),
          ),
        this.runSync(),
        this.refreshNotifications(),
        this.flushNotifyLevels(),
        this.flushFlags(),
        this.refreshChatSpaces(),
        this.calls.refresh(),
      ]);
      return;
    }
    await Promise.all([
      // Queued changes go first, then the lists are re-read so they reflect them.
      this.outbox
        .kick()
        .then(() =>
          Promise.all([
            this.refreshWork(),
            this.refreshSupport(),
            this.refreshCelebrations(null, null),
            this.refreshCalendy(),
            this.refreshJourney(),
            this.refreshKnowledge(null),
          ]),
        ),
      this.runSync(),
      this.refreshNotifications(),
      this.flushNotifyLevels(),
      this.flushFlags(),
      this.refreshChatSpaces(),
      this.calls.refresh(),
      this.flushRsvps().then(() => this.refreshMeetings()),
    ]);
  }

  /**
   * Marks notifications read on this device right away; the mark is queued and sent when
   * online, so read state matches your other devices. Opening a conversation calls this.
   */
  async markNotificationsRead(target: MarkNotificationsReadRequest): Promise<void> {
    const changed = await this.store.markNotificationsReadLocally(target, {
      queue: this.session.state !== 'demo',
    });
    if (changed > 0 || !('conversationId' in target)) void this.refreshNotifications();
  }

  /** Mark as unread again (works offline, like the read mark). */
  async markNotificationsUnread(ids: string[]): Promise<void> {
    const queue = this.session.state !== 'demo';
    await this.store.markNotificationsUnreadLocally(ids, { queue });
    if (queue) await this.refreshNotifications();
  }

  /** Archive notifications, or bring them back (works offline). */
  async archiveNotifications(ids: string[], archived = true): Promise<void> {
    const queue = this.session.state !== 'demo';
    await this.store.archiveNotificationsLocally(ids, archived, { queue });
    if (queue) await this.refreshNotifications();
  }

  /** One page of a filtered view (read, archived, one topic), straight from the server. */
  notificationView(q: ListNotificationsQuery) {
    return this.api.listNotifications({ limit: 50, ...q });
  }

  /**
   * You dealt with these notifications (or cleared them): they leave Home here at once, and on
   * your other devices once the queued mark reaches the server.
   */
  async markNotificationsDone(ids: string[]): Promise<void> {
    const changed = await this.store.markNotificationsDoneLocally(ids, {
      queue: this.session.state !== 'demo',
    });
    if (changed > 0) void this.refreshNotifications();
  }

  /**
   * Delete notifications, some or all (docs/delete-controls.md). Gone here at once; queued for
   * the server (works offline); your other devices drop them through `notification:deleted`.
   */
  async deleteNotifications(ids: string[] | 'all'): Promise<void> {
    const queue = this.session.state !== 'demo';
    await this.store.deleteNotificationsLocally(ids, { queue });
    if (queue) void this.refreshNotifications();
  }

  /** Several chats, for you only (Chat management → Select). Online only. */
  async deleteChats(conversationIds: string[]) {
    const r = await this.serverAction(() => this.api.deleteChats!(conversationIds));
    void this.runSync();
    return r;
  }

  previewDeleteForEveryone(conversationId: string) {
    return this.serverAction(() => this.api.previewDeleteForEveryone!(conversationId));
  }

  /** Deletes a group or channel for everyone; it waits in Deleted groups and channels. */
  async deleteForEveryone(conversationId: string) {
    const r = await this.serverAction(() => this.api.deleteForEveryone!(conversationId));
    await this.store.purgeConversations([conversationId]);
    void this.runSync();
    return r;
  }

  listDeletedConversations() {
    return this.serverAction(() => this.api.listDeletedConversations!());
  }

  listPersonChats(userId: string) {
    return this.serverAction(() => this.api.listPersonChats!(userId));
  }

  /** Admin: deletes a person's one-to-one chats for both people; their account is untouched. */
  async deletePersonChats(userId: string, conversationIds: string[], reason = '') {
    const r = await this.serverAction(() =>
      this.api.deletePersonChats!(userId, { conversationIds, reason }),
    );
    // Any of them that were mine leave this phone too; the server tells the other devices.
    if (r.deleted.length) await this.store.purgeConversations(r.deleted);
    void this.runSync();
    return r;
  }

  async restoreDeletedConversation(conversationId: string) {
    const c = await this.serverAction(() => this.api.restoreDeletedConversation!(conversationId));
    await this.store.upsertConversations([c]);
    void this.runSync();
    return c;
  }

  purgeDeletedConversations(conversationIds: string[]) {
    return this.serverAction(() => this.api.purgeDeletedConversations!(conversationIds));
  }

  /** Server push availability and whether this device session has a token (null without a server). */
  async pushStatus(): Promise<PushStatus | null> {
    if (this.session.state !== 'active' || !this._state.networkUp) return null;
    return this.api.pushStatus();
  }

  /**
   * Ties this install's push token to the signed-in device session. Repeating it is harmless;
   * the server moves a token that another session held (re-login on the same phone).
   */
  async registerPush(token: string, platform: 'ios' | 'android'): Promise<PushStatus | null> {
    if (this.session.state !== 'active' || !this._state.networkUp) return null;
    try {
      return await this.api.registerPushToken({ provider: 'expo', token, platform });
    } catch {
      return null; // tried again on the next foreground
    }
  }

  /** Changes what notifies you in a conversation; works offline and is sent when possible. */
  async setNotifyLevel(conversationId: string, level: NotifyLevel): Promise<void> {
    if (this.session.state === 'demo') {
      // No server: the local choice is the final one.
      return this.store.upsertLocalNotifyLevel(conversationId, level);
    }
    await this.store.setNotifyLevelLocally(conversationId, level);
    await this.flushNotifyLevels();
  }

  /** One flush at a time; a call during a flush waits for it and then runs again. */
  private flushNotifyLevels(): Promise<void> {
    const run = (this.levelsRun ?? Promise.resolve()).then(() => this.sendNotifyLevels());
    const tracked = run.finally(() => {
      if (this.levelsRun === tracked) this.levelsRun = null;
    });
    this.levelsRun = tracked;
    return tracked;
  }

  private async sendNotifyLevels(): Promise<void> {
    if (!this._state.networkUp || this.session.state !== 'active') return;
    for (const { conversationId, level } of await this.store.pendingNotifyLevels()) {
      try {
        await this.store.upsertConversations([
          await this.api.setNotifyLevel(conversationId, level),
        ]);
      } catch (err) {
        if (!(err instanceof TransportError) || err.kind === 'network') return;
        if (err.isAuth) return void this.handleAuthError(err);
        if (err.retryable) return;
        // Refused for good (e.g. no longer a member): fall back to the server's level.
      }
      await this.store.settleNotifyLevel(conversationId, level);
    }
  }

  /**
   * Sends queued read marks, then reloads the newest page of the feed. A call made while a
   * refresh is running waits for it, and that refresh runs once more to pick up the change.
   */
  refreshNotifications(): Promise<void> {
    if (!this._state.networkUp || this.session.state !== 'active') return Promise.resolve();
    if (this.notificationsRun) {
      this.notificationsAgain = true;
      return this.notificationsRun;
    }
    this.notificationsRun = this.runNotifications().finally(() => {
      this.notificationsRun = null;
    });
    return this.notificationsRun;
  }

  private async runNotifications(): Promise<void> {
    try {
      do {
        this.notificationsAgain = false;
        if (!(await this.flushNotificationReads())) return;
        const page = await this.api.listNotifications({ limit: 50 });
        // A read mark made while the request was in flight is sent (and reloaded) next pass.
        if ((await this.store.pendingNotificationReads()) === 0)
          await this.store.replaceNotifications(page);
        else this.notificationsAgain = true;
        this.patch({ notificationsError: null });
      } while (this.notificationsAgain);
    } catch (err) {
      const e = err instanceof TransportError ? err : new TransportError(String(err), 'network');
      this.patch({
        notificationsError:
          e.code === 'NOT_FOUND' ? 'This server does not provide notifications yet.' : e.message,
      });
      if (e.isAuth) void this.handleAuthError(e);
    }
  }

  /** Returns true once nothing is left to send. */
  private async flushNotificationReads(): Promise<boolean> {
    for (;;) {
      const next = await this.store.nextNotificationRead();
      if (!next) return true;
      try {
        const body = next.body;
        const { unreadCount } =
          'deleted' in body
            ? this.api.deleteNotifications
              ? await this.api.deleteNotifications(
                  'all' in body ? { all: true } : { notificationIds: body.notificationIds },
                )
              : { unreadCount: await this.store.notificationUnread() }
            : 'done' in body
              ? this.api.markNotificationsDone
                ? await this.api.markNotificationsDone({ notificationIds: body.notificationIds })
                : { unreadCount: await this.store.notificationUnread() }
              : 'unread' in body
                ? this.api.markNotificationsUnread
                  ? await this.api.markNotificationsUnread({
                      notificationIds: body.notificationIds,
                    })
                  : { unreadCount: await this.store.notificationUnread() }
                : 'archived' in body
                  ? this.api.archiveNotifications
                    ? await this.api.archiveNotifications(body)
                    : { unreadCount: await this.store.notificationUnread() }
                  : await this.api.markNotificationsRead(body);
        await this.store.settleNotificationRead(next.id);
        if ((await this.store.pendingNotificationReads()) === 0)
          await this.store.setNotificationUnread(unreadCount);
      } catch (err) {
        if (!(err instanceof TransportError)) throw err;
        if (err.kind === 'network' || err.isAuth) throw err;
        if (err.retryable && next.attempts + 1 < 8) {
          await this.store.retryNotificationRead(next.id);
          throw err;
        }
        // Rejected for good (e.g. a conversation you were removed from): the next reload corrects it.
        await this.store.settleNotificationRead(next.id);
      }
    }
  }

  /** An admin changed an organization setting on another device: pick it up here. */
  private async receiveTenant(area: TenantArea): Promise<void> {
    if (area === 'chat_themes') void this.refreshChatTheme().catch(() => undefined);
    if (area === 'zone_themes') void this.refreshZoneThemes().catch(() => undefined);
    if (area === 'icons') void this.refreshIcons().catch(() => undefined);
    if (area === 'messages') void this.refreshMessageEditing().catch(() => undefined);
    if (area === 'greetings') void this.refreshGreetingPolicy().catch(() => undefined);
    if (area === 'files') void this.refreshFileSharing().catch(() => undefined);
    if (area === 'minutes') void this.refreshMinutesConfig().catch(() => undefined);
    if (area === 'inbox') void this.refreshInboxAdmin();
    if (area === 'knowledge') void this.refreshKnowledge(null);
    if (area === 'ai' || area === 'integrations') this.transcriptionCheckedAt = 0;
    if (area === 'calls' || area === 'branding')
      void this.refreshCallBackground().catch(() => undefined);
    if (area === 'branding' && this.online) {
      try {
        this.events.emit('branding', await this.api.getBranding());
      } catch {
        // keep the current look; the next start reloads it
      }
    }
    this.events.emit('tenant', { area });
  }

  /** A save or unsave from another of your devices (or the echo of one made here). */
  private async receiveBookmark(b: {
    messageId: string;
    conversationId: string;
    saved: boolean;
  }): Promise<void> {
    if (!b.saved) await this.store.work.removeBookmark(b.messageId);
    else if (!(await this.store.work.hasBookmark(b.messageId))) {
      const message = await this.localServerMessage(b.messageId);
      if (message)
        await this.store.work.upsert('bookmark', [
          {
            messageId: b.messageId,
            conversationId: b.conversationId,
            createdAt: new Date().toISOString(),
            message,
          },
        ]);
      else void this.listBookmarks().catch(() => undefined);
    }
    await this.emitSaved();
  }

  private async receiveNotification(n: LocalNotification): Promise<void> {
    if ((await this.store.addNotification(n)) && !n.readAt) this.events.emit('notification', n);
  }

  // ------------------------------------------------------------ conversations and members
  //
  // These change who is in a conversation, so the server has to decide them: they need a
  // connection and fail with a readable message instead of being queued.

  /** Why a server-only action cannot run right now, or null when it can. */
  serverActionBlocker(): string | null {
    if (this.session.state === 'demo')
      return 'The demo workspace has no server. Sign in to a server to do this.';
    if (this.session.state !== 'active') return 'Sign in again to do this.';
    if (!this._state.networkUp) return 'You are offline. This needs a connection.';
    return null;
  }

  /** Recordings library (needs a connection: recordings are streamed, not cached). */
  /** The Files screen from the server. Offline, the screen uses {@link filesOnPhone}. */
  listFiles(q: ListFilesQuery): Promise<FileList> {
    return this.serverAction(() => this.api.listFiles(q));
  }

  /**
   * Deletes files from the Files screen (docs/storage.md). The messages then say "This file was
   * deleted" through the usual message sync; Manage storage refreshes its meter.
   */
  async deleteFiles(attachmentIds: string[], dryRun: boolean): Promise<DeleteFilesResult> {
    if (!this.online) throw new Error('You’re offline. Deleting files needs a connection.');
    const r = await this.serverAction(() => this.api.deleteFiles(attachmentIds, dryRun));
    if (!dryRun && r.deleted.length) this.events.emit('storage', null);
    return r;
  }

  /** Files in the messages saved on this phone, including ones still waiting to upload. */
  filesOnPhone(q: LocalFilesQuery): Promise<LocalFile[]> {
    return this.store.filesOnPhone(q);
  }

  listRecordings(q: RecordingsQuery): Promise<RecordingList> {
    return this.serverAction(() => this.api.listRecordings(q));
  }

  /** Deletes a recording for everyone; its message then shows "Recording deleted". */
  deleteRecording(recordingId: string): Promise<void> {
    return this.serverAction(() => this.api.deleteRecording(recordingId));
  }

  /** The guest's personal join link (organizer only), to share when email isn't set up. */
  guestLink(meetingId: string, guestId: string): Promise<string> {
    return this.serverAction(async () => (await this.api.guestLink(meetingId, guestId)).url);
  }

  /** Emails the invitation again (organizer). The server explains when email isn't set up. */
  resendGuestInvite(meetingId: string, guestId: string): Promise<void> {
    return this.serverAction(async () => {
      await this.api.resendGuestInvite(meetingId, guestId);
      await this.store.upsertMeetings([await this.api.getMeeting(meetingId)]);
    });
  }

  // ------------------------------------------------ queued actions (work offline, sync everywhere)
  //
  // Pins, saved messages, polls, scheduled messages, tasks and approvals are written to the
  // device first and queued (db/work.ts), then sent in order when a connection allows. Lists are
  // cached so they open offline, refreshed from the server on reconnect, and updated live from
  // your other devices. The server's copy wins once a change is confirmed or refused.

  /** Why a queued action cannot even be recorded (only the demo workspace, which has no server). */
  queueBlocker(): string | null {
    return this.session.state === 'demo'
      ? 'The demo workspace has no server. Sign in to a server to do this.'
      : null;
  }

  private async queue(input: ActionInput): Promise<void> {
    const blocked = this.queueBlocker();
    if (blocked) throw new Error(blocked);
    const r = await this.store.work.enqueue(input);
    if (r.sendNow)
      await this.store.enqueueSend({
        conversationId: r.sendNow.conversationId,
        text: r.sendNow.content.text,
        mentions: r.sendNow.content.mentions ?? [],
        replyTo: r.sendNow.replyToMessageId ?? null,
      });
    if ('conversationId' in input && input.conversationId)
      this.store.notifyMessages(input.conversationId);
    void this.outbox.kick();
  }

  private get online(): boolean {
    return this._state.networkUp && this.session.state === 'active';
  }

  /** Runs a read against the server when online; network trouble keeps the cached copy. */
  private async refreshFrom(run: () => Promise<void>, fresh = true): Promise<void> {
    if (!fresh || !this.online) return;
    try {
      await run();
    } catch (err) {
      if (err instanceof TransportError) {
        if (err.isAuth) void this.handleAuthError(err);
        if (err.kind === 'network' || err.retryable) return;
        if (err.code === 'NOT_FOUND') return;
      }
      throw err;
    }
  }

  /** Pins or unpins for everyone. Works offline; other devices see it through sync. */
  async pinMessage(messageId: string, pinned: boolean): Promise<void> {
    const m = await this.store.getMessageByServerId(messageId);
    if (!m) throw new Error('This message is not on this device.');
    await this.queue({ kind: 'pin', messageId, conversationId: m.conversationId, pinned });
  }

  /** Saved messages, newest first: the cached list, refreshed from the server when online. */
  async listBookmarks(opts: { fresh?: boolean } = {}): Promise<LocalBookmark[]> {
    await this.refreshFrom(async () => {
      const list = await this.api.listBookmarks();
      await this.store.work.replace('bookmark', list, () => true);
      void this.emitSaved();
    }, opts.fresh ?? true);
    return this.store.work.listBookmarks((id) => this.localServerMessage(id));
  }

  /** Message ids you saved, as far as this device knows (queued changes included). */
  savedIds(): Promise<Set<string>> {
    return this.store.work.savedIds();
  }

  private async emitSaved(): Promise<void> {
    this.events.emit('bookmarks', await this.store.work.savedIds());
  }

  setBookmark(messageId: string, saved: boolean): Promise<void> {
    return (async () => {
      const m = await this.store.getMessageByServerId(messageId);
      if (!m) throw new Error('This message is not on this device.');
      await this.queue({ kind: 'bookmark', messageId, conversationId: m.conversationId, saved });
    })();
  }

  /** A server-shaped copy of a message on this device (for a message saved offline). */
  private async localServerMessage(messageId: string): Promise<Message | undefined> {
    const m = await this.store.getMessageByServerId(messageId);
    if (!m?.messageId) return undefined;
    return {
      messageId: m.messageId,
      clientMessageId: m.clientId,
      tenantId: this.session.current?.tenant.tenantId ?? '',
      conversationId: m.conversationId,
      senderId: m.senderId,
      messageType: m.messageType as Message['messageType'],
      content: { text: m.text, mentions: m.mentions },
      attachmentIds: [],
      attachments: [],
      replyToMessageId: m.replyTo,
      serverSequence: m.serverSeq ?? 1,
      changeSequence: m.changeSeq ?? 1,
      createdAt: m.createdAt,
      editedAt: m.editedAt,
      deletedAt: m.deletedAt,
      metadata: m.metadata,
      reactions: [],
      pinned: m.pinned,
      poll: m.poll,
    };
  }

  /** Posts a poll. Shows at once and is posted when possible (idempotent on its client id). */
  async createPoll(
    conversationId: string,
    poll: Omit<CreatePollRequest, 'clientMessageId'>,
  ): Promise<void> {
    const blocked = this.queueBlocker();
    if (blocked) throw new Error(blocked);
    await this.store.enqueuePoll(conversationId, { ...poll, clientMessageId: uuidv7() });
    void this.outbox.kick();
  }

  /** Your current choice in a poll: queued, else cached, else asked once (anonymous polls). */
  async myPollVote(messageId: string, poll: Poll): Promise<string[] | null> {
    const pending = await this.store.work.pendingVote(messageId);
    if (pending) return pending;
    if (!poll.anonymous) {
      const self = this.store.selfUserId;
      return poll.options.filter((o) => o.voterIds.includes(self)).map((o) => o.optionId);
    }
    const cached = await this.store.work.cachedVote(messageId);
    if (cached) return cached;
    if (!this.online) return null;
    try {
      const v = await this.api.myPollVote(messageId);
      await this.store.work.setVote(messageId, v.optionIds);
      return v.optionIds;
    } catch {
      return null;
    }
  }

  async votePoll(messageId: string, optionIds: string[]): Promise<void> {
    const m = await this.store.getMessageByServerId(messageId);
    if (!m) throw new Error('This poll is not on this device.');
    if (m.poll?.anonymous && !(await this.store.work.cachedVote(messageId))) {
      // Remember what the server counted for you so the queued change adjusts counts correctly.
      const before = await this.myPollVote(messageId, m.poll);
      if (before) await this.store.work.setVote(messageId, before);
    }
    await this.queue({ kind: 'poll.vote', messageId, conversationId: m.conversationId, optionIds });
  }

  /** Change a poll nobody has voted on yet. Queued; the server refuses once someone votes. */
  async editPoll(messageId: string, request: EditPollRequest): Promise<void> {
    const m = await this.store.getMessageByServerId(messageId);
    if (!m) throw new Error('This poll is not on this device.');
    await this.queue({ kind: 'poll.edit', messageId, conversationId: m.conversationId, request });
  }

  /** Rename a group or channel, or change its description. Queued, so it works offline. */
  async updateConversation(
    conversationId: string,
    patch: UpdateConversationRequest,
  ): Promise<void> {
    await this.queue({ kind: 'conversation.update', conversationId, patch });
  }

  async closePoll(messageId: string): Promise<void> {
    const m = await this.store.getMessageByServerId(messageId);
    if (!m) throw new Error('This poll is not on this device.');
    await this.queue({ kind: 'poll.close', messageId, conversationId: m.conversationId });
  }

  /** Your scheduled messages (scheduled and failed), soonest first: cached, refreshed online. */
  async listScheduled(
    conversationId?: string,
    opts: { fresh?: boolean } = {},
  ): Promise<LocalScheduled[]> {
    await this.refreshFrom(async () => {
      const list = await this.api.listScheduled(conversationId);
      await this.store.work.replace<ScheduledMessage>(
        'scheduled',
        list,
        (s) =>
          (!conversationId || s.conversationId === conversationId) &&
          (s.status === 'scheduled' || s.status === 'failed'),
      );
    }, opts.fresh ?? true);
    return this.store.work.listScheduled(conversationId);
  }

  /**
   * The server holds it and sends it as you at `sendAt`, even with this phone off. Scheduling
   * works offline too: it reaches the server when you reconnect (sent at once if the time passed).
   */
  async scheduleMessage(
    conversationId: string,
    text: string,
    sendAt: Date,
    opts: { mentions?: string[]; replyTo?: string | null; creative?: CreativeMessage } = {},
  ): Promise<LocalScheduled> {
    const clientMessageId = uuidv7();
    const localId = `${LOCAL_PREFIX}${clientMessageId}`;
    await this.queue({
      kind: 'scheduled.create',
      localId,
      conversationId,
      request: {
        clientMessageId,
        content: { text, mentions: opts.mentions ?? [] },
        replyToMessageId: opts.replyTo ?? null,
        sendAt: sendAt.toISOString(),
        ...(opts.creative ? { creative: opts.creative } : {}),
      },
    });
    this.events.emit('scheduled', null);
    return (await this.store.work.listScheduled(conversationId)).find(
      (s) => s.scheduledId === localId,
    )!;
  }

  async rescheduleMessage(id: string, sendAt: Date): Promise<void> {
    await this.queue({ kind: 'scheduled.update', scheduledId: id, sendAt: sendAt.toISOString() });
    this.events.emit('scheduled', null);
  }

  async cancelScheduled(id: string): Promise<void> {
    await this.queue({ kind: 'scheduled.cancel', scheduledId: id });
    this.events.emit('scheduled', null);
  }

  async sendScheduledNow(id: string): Promise<void> {
    await this.queue({ kind: 'scheduled.sendNow', scheduledId: id });
    this.events.emit('scheduled', null);
  }

  // ------------------------------------------------ tasks and approvals (cached, queued offline)

  async listTasks(q: TaskQuery, opts: { fresh?: boolean } = {}): Promise<LocalTask[]> {
    await this.refreshFrom(async () => {
      const list = await this.api.listTasks(q);
      await this.store.work.replace<Task>('task', list, (t) =>
        taskMatches(t, q, this.store.selfUserId),
      );
    }, opts.fresh ?? true);
    return this.store.work.listTasks(q);
  }

  async getTask(taskId: string, opts: { fresh?: boolean } = {}): Promise<LocalTask> {
    const id = await this.store.work.resolveId(taskId);
    if (id && !isLocalId(id))
      await this.refreshFrom(
        async () => this.store.work.upsert('task', [await this.api.getTask(id)]),
        opts.fresh ?? true,
      );
    const t = await this.store.work.getTask(taskId);
    if (!t)
      throw new Error(this.online ? 'Task not found.' : 'This task is not on this device yet.');
    return t;
  }

  /** Creates a task (its card is posted in the conversation). Works offline; retry-safe. */
  async createTask(req: Omit<CreateTaskRequest, 'clientRequestId'>): Promise<LocalTask> {
    const clientRequestId = uuidv7();
    const localId = `${LOCAL_PREFIX}${clientRequestId}`;
    await this.queue({ kind: 'task.create', localId, request: { ...req, clientRequestId } });
    this.events.emit('work', { kind: 'task' });
    return (await this.store.work.getTask(localId))!;
  }

  /** The same with a connection, for whoever needs the task's own id at once (My Journey). */
  async createTaskNow(req: Omit<CreateTaskRequest, 'clientRequestId'>): Promise<Task> {
    const t = await this.serverAction(() =>
      this.api.createTask({ ...req, clientRequestId: uuidv7() }),
    );
    this.events.emit('work', { kind: 'task' });
    return t;
  }

  async updateTask(taskId: string, req: UpdateTaskRequest): Promise<LocalTask | undefined> {
    await this.queue({ kind: 'task.update', taskId, patch: req });
    this.events.emit('work', { kind: 'task' });
    return this.store.work.getTask(taskId);
  }

  async listApprovals(q: ApprovalQuery, opts: { fresh?: boolean } = {}): Promise<LocalApproval[]> {
    await this.refreshFrom(async () => {
      const list = await this.api.listApprovals(q);
      await this.store.work.replace<Approval>('approval', list, (a) =>
        approvalMatches(a, q, this.store.selfUserId),
      );
    }, opts.fresh ?? true);
    return this.store.work.listApprovals(q);
  }

  async getApproval(approvalId: string, opts: { fresh?: boolean } = {}): Promise<LocalApproval> {
    const id = await this.store.work.resolveId(approvalId);
    if (id && !isLocalId(id))
      await this.refreshFrom(
        async () => this.store.work.upsert('approval', [await this.api.getApproval(id)]),
        opts.fresh ?? true,
      );
    const a = await this.store.work.getApproval(approvalId);
    if (!a)
      throw new Error(
        this.online ? 'Approval not found.' : 'This approval is not on this device yet.',
      );
    return a;
  }

  async createApproval(
    req: Omit<CreateApprovalRequest, 'clientRequestId'>,
  ): Promise<LocalApproval> {
    const clientRequestId = uuidv7();
    const localId = `${LOCAL_PREFIX}${clientRequestId}`;
    await this.queue({ kind: 'approval.create', localId, request: { ...req, clientRequestId } });
    this.events.emit('work', { kind: 'approval' });
    return (await this.store.work.getApproval(localId))!;
  }

  async decideApproval(approvalId: string, req: DecideApprovalRequest): Promise<void> {
    await this.queue({ kind: 'approval.decide', approvalId, request: req });
    this.events.emit('work', { kind: 'approval' });
  }

  /** Fix your request before anyone decides (queued; shows at once). */
  async updateApproval(approvalId: string, patch: UpdateApprovalRequest): Promise<void> {
    await this.queue({ kind: 'approval.update', approvalId, patch });
    this.events.emit('work', { kind: 'approval' });
  }

  async cancelApproval(approvalId: string): Promise<void> {
    await this.queue({ kind: 'approval.cancel', approvalId });
    this.events.emit('work', { kind: 'approval' });
  }

  // ------------------------------------------------ booking pages (cached, queued offline)

  /** Booking pages you host: the copy on this phone, refreshed when online. */
  async listBookingPages(opts: { fresh?: boolean } = {}): Promise<LocalBookingPage[]> {
    await this.refreshFrom(async () => {
      const list = await this.api.listBookingPages();
      await this.store.work.replace<BookingPage>('booking', list, () => true);
    }, opts.fresh ?? true);
    return this.store.work.listBookingPages();
  }

  async getBookingPage(id: string): Promise<LocalBookingPage> {
    const p = await this.store.work.getBookingPage(id);
    if (!p) throw new Error('This booking page is not on this phone.');
    return p;
  }

  /** Creates a booking page (you are always a host). Works offline. */
  async createBookingPage(req: CreateBookingPageRequest): Promise<LocalBookingPage> {
    const localId = `${LOCAL_PREFIX}${uuidv7()}`;
    // The random tail is added here so the link stays the same across offline retries.
    const request: CreateBookingPageRequest =
      req.secureTail === false
        ? req
        : { ...req, slug: withLinkTail(req.slug ?? ''), secureTail: false };
    await this.queue({ kind: 'booking.create', localId, request });
    this.events.emit('booking', { bookingPageId: localId });
    return (await this.store.work.getBookingPage(localId))!;
  }

  async updateBookingPage(id: string, patch: UpdateBookingPageRequest): Promise<void> {
    await this.queue({ kind: 'booking.update', bookingPageId: id, patch });
    this.events.emit('booking', { bookingPageId: id });
  }

  async deleteBookingPage(id: string): Promise<void> {
    await this.queue({ kind: 'booking.delete', bookingPageId: id });
    this.events.emit('booking', { bookingPageId: id });
  }

  private async receiveBooking(e: { bookingPageId: string; page: BookingPage | null }) {
    if (e.page && e.page.hostIds.includes(this.store.selfUserId))
      await this.store.work.upsert('booking', [e.page]);
    else await this.store.work.removeBooking(e.bookingPageId);
    this.events.emit('booking', { bookingPageId: e.bookingPageId });
  }

  // ------------------------------------------------ your profile (queued offline, last write wins)

  /** Your profile as everyone will see it, with changes made on this phone applied. */
  async myProfile(): Promise<DirectoryUser | null> {
    const raw = await this.store.getSetting('directory');
    const self = raw
      ? ((JSON.parse(raw) as DirectoryUser[]).find((u) => u.userId === this.store.selfUserId) ??
        null)
      : null;
    if (self) return self;
    const u = this.session.current?.user;
    if (!u) return null;
    const [mine] = await this.overlayProfile([
      { ...u, title: u.title ?? null, status: 'active', role: u.role } as DirectoryUser,
    ]);
    return mine ?? null;
  }

  /**
   * Edits your name, title, department, phone, about and time zone. Works offline: shown at once
   * on this phone and sent when you reconnect; the newest value of each field wins.
   */
  async updateProfile(patch: UpdateProfileRequest): Promise<void> {
    if (!Object.keys(patch).length) return;
    await this.queue({ kind: 'profile.update', patch });
    await this.sync.rederiveDirectory();
    this.events.emit('profile', null);
  }

  /**
   * Your availability and custom status (emoji, text, when it clears). Works offline: shown at
   * once on this phone and sent when you reconnect; every device and teammate then updates.
   */
  async setStatus(status: UserStatus): Promise<void> {
    await this.queue({ kind: 'status.set', status });
    await this.sync.rederiveDirectory();
    this.events.emit('profile', null);
  }

  /** Whether this phone is being used right now (foreground and touched recently). */
  setActivity(state: PresenceActivity): void {
    this.realtime?.setActivity(state);
  }

  /** Your presence privacy and Away delay: cached here, refreshed from the server. */
  async loadPresenceSettings(): Promise<PresenceSettings> {
    const raw = await this.store.getSetting('presence.settings');
    if (raw) this.presence.setSettings(JSON.parse(raw) as PresenceSettings);
    try {
      const s = await this.api.getPresenceSettings();
      this.presence.setSettings(s);
      await this.store.setSetting('presence.settings', JSON.stringify(s));
    } catch {
      /* offline: keep the cached copy */
    }
    return this.presence.settings;
  }

  // ---------- Team status (docs/team-status.md) ----------

  /** The cached Team status (shown at once and offline), or null before the first load. */
  async cachedTeamStatus(): Promise<TeamStatusResponse | null> {
    const raw = await this.store.getSetting(TEAM_STATUS_KEY);
    return raw ? (JSON.parse(raw) as TeamStatusResponse) : null;
  }

  /** Loads Team status from the server, caches it and seeds live presence. */
  async refreshTeamStatus(): Promise<TeamStatusResponse | null> {
    try {
      const r = await this.api.getTeamStatus();
      // Stars still waiting to be sent win over the server's older copy.
      for (const a of await this.store.work.pendingTeamFavourites())
        applyFavourite(r, a.userId, a.favourite);
      this.presence.setMany(r.members.map((m) => m.presence));
      await this.store.setSetting(TEAM_STATUS_KEY, JSON.stringify(r));
      this.events.emit('teamStatus', r);
      return r;
    } catch {
      return this.cachedTeamStatus();
    }
  }

  /** Star or unstar someone. Shows at once; queued while offline; synced to your devices. */
  async setTeamFavourite(userId: string, favourite: boolean): Promise<void> {
    const cur = await this.cachedTeamStatus();
    if (cur) {
      applyFavourite(cur, userId, favourite);
      await this.store.setSetting(TEAM_STATUS_KEY, JSON.stringify(cur));
      this.events.emit('teamStatus', cur);
    }
    await this.queue({ kind: 'team.favourite', userId, favourite });
  }

  private async receiveTeamFavourites(favourites: string[]) {
    const cur = await this.cachedTeamStatus();
    if (!cur) return;
    const fav = new Set(favourites);
    cur.favourites = favourites;
    cur.members = cur.members.map((m) => ({ ...m, favourite: fav.has(m.userId) }));
    await this.store.setSetting(TEAM_STATUS_KEY, JSON.stringify(cur));
    this.events.emit('teamStatus', cur);
  }

  /** Who sees your badge, last seen and activity. Shows at once; queued while offline. */
  async setPresenceSettings(settings: PresenceSettings): Promise<void> {
    this.presence.setSettings(settings);
    await this.store.setSetting('presence.settings', JSON.stringify(settings));
    await this.queue({ kind: 'presence.settings', settings });
  }

  /** Recurring quiet hours (no push notifications). Works offline like {@link setStatus}. */
  async setDndSchedule(schedule: DndSchedule): Promise<void> {
    await this.queue({ kind: 'dnd.set', schedule });
    await this.sync.rederiveDirectory();
    this.events.emit('profile', null);
  }

  /**
   * Sets the profile photo now (online only), for Avatar Studio's "Use as profile picture",
   * which must mark the photo as the avatar's right after the upload (docs/avatar-studio.md).
   */
  async setAvatarNow(image: string): Promise<void> {
    const u = await this.serverAction(() => this.api.setAvatar(image));
    await this.receiveSelf(u);
    this.events.emit('profile', null);
  }

  /** A new photo (already cropped and compressed to a data URL). Works offline. */
  async setAvatar(image: string): Promise<void> {
    await this.queue({ kind: 'avatar.set', image });
    await this.sync.rederiveDirectory();
    this.events.emit('profile', null);
  }

  // ------------------------------------------------ rich profiles (banner, mood, birthday, socials)

  /**
   * Followers, following or connections of a profile ('me' for yours): the server's list when
   * online (cached), the cached copy offline. undefined when never loaded.
   */
  async profilePeople(
    userId: string,
    kind: ProfilePeopleKind,
    opts: { cachedOnly?: boolean } = {},
  ): Promise<ProfilePeopleList | undefined> {
    const self = userId === 'me' || userId === this.store.selfUserId;
    const key = `profilepeople:${self ? 'me' : userId}:${kind}`;
    if (!opts.cachedOnly && this.online)
      try {
        const list = await this.api.profilePeople(self ? 'me' : userId, kind);
        await this.store.setSetting(key, JSON.stringify(list));
        return list;
      } catch {
        /* offline or refused: use the cached copy */
      }
    const raw = await this.store.getSetting(key);
    return raw ? (JSON.parse(raw) as ProfilePeopleList) : undefined;
  }

  /**
   * Someone's rich profile ('me' or your own id: yours, with privacy settings and the edits this
   * phone has not sent yet). Cached per person so it opens offline; refreshed when online.
   */
  /**
   * A link's preview card: kept on this device for a day (so chats open offline), one request
   * per link at a time.
   */
  async linkPreview(url: string): Promise<LinkPreview | null> {
    const key = `linkpv:${url}`;
    const raw = await this.store.getSetting(key);
    if (raw) {
      const v = JSON.parse(raw) as { at: number; p: LinkPreview | null };
      if (Date.now() - v.at < 24 * 3600 * 1000) return v.p;
    }
    if (!this.api.linkPreview) return null;
    let job = this.linkPreviewJobs.get(url);
    if (!job) {
      job = this.api
        .linkPreview(url)
        .then(async (p) => {
          await this.store.setSetting(key, JSON.stringify({ at: Date.now(), p }));
          return p;
        })
        .finally(() => this.linkPreviewJobs.delete(url));
      this.linkPreviewJobs.set(url, job);
    }
    return job;
  }
  private readonly linkPreviewJobs = new Map<string, Promise<LinkPreview | null>>();

  async richProfile(
    userId: string,
    opts: { cachedOnly?: boolean } = {},
  ): Promise<RichProfile | null> {
    const self = userId === 'me' || userId === this.store.selfUserId;
    const key = `richprofile:${self ? 'me' : userId}`;
    let p: RichProfile | null = null;
    if (!opts.cachedOnly)
      try {
        p = await this.api.richProfile(self ? 'me' : userId);
        await this.store.setSetting(key, JSON.stringify(p));
      } catch {
        /* offline or refused: use the cached copy */
      }
    if (!p) {
      const raw = await this.store.getSetting(key);
      p = raw ? (JSON.parse(raw) as RichProfile) : null;
    }
    if (p && self) {
      const pending = await this.store.work.pendingRichProfile();
      p = applyRichPatch(p as MyRichProfile, pending.patch);
      if (pending.banner !== undefined)
        p = {
          ...p,
          bannerUrl: pending.banner,
          bannerFraming: pending.banner ? (pending.bannerInfo ?? p.bannerFraming) : null,
        };
    }
    return p;
  }

  /** Edit your rich profile. Works offline: shown at once here, sent when you reconnect. */
  async updateRichProfile(patch: UpdateRichProfile): Promise<void> {
    if (!Object.keys(patch).length) return;
    await this.queue({ kind: 'richprofile.update', patch });
    if (patch.displayName !== undefined || patch.phone !== undefined || patch.mood !== undefined)
      await this.sync.rederiveDirectory();
    this.events.emit('profile', null);
  }

  /** A new cover photo (cropped and compressed data URL). Works offline. */
  async setBanner(image: string): Promise<void> {
    await this.queue({ kind: 'banner.set', image });
    this.events.emit('profile', null);
  }

  /**
   * A new cover: the whole picture as a local JPEG (already shrunk) with its framing. Works
   * offline; uploaded raw when you reconnect.
   */
  async setCover(
    uri: string,
    size: { width: number; height: number },
    framing: CoverFraming,
  ): Promise<void> {
    await this.queue({ kind: 'banner.set', image: uri, framing, size });
    this.events.emit('profile', null);
  }

  /** Reframe your current cover (point in view, zoom, fill or whole picture). */
  async frameCover(framing: CoverFraming): Promise<void> {
    await this.updateRichProfile({ bannerFraming: framing });
  }

  async removeBanner(): Promise<void> {
    await this.queue({ kind: 'banner.remove' });
    this.events.emit('profile', null);
  }

  // ---- CareerSpace + SocialSphere (docs/identity.md); these need a connection.

  /** Endorse (or take back) one of someone's skills; answers their endorsement list. */
  async endorseSkill(userId: string, skill: string, on: boolean): Promise<SkillEndorsement[]> {
    return on
      ? this.api.identity<SkillEndorsement[]>('PUT', `/v1/me/endorsements/${userId}`, { skill })
      : this.api.identity<SkillEndorsement[]>(
          'DELETE',
          `/v1/me/endorsements/${userId}/${encodeURIComponent(skill)}`,
        );
  }

  /** A photo just for CareerSpace or SocialSphere (local JPEG), or null for the main photo. */
  async setModePhoto(mode: ProfileMode, uri: string | null): Promise<void> {
    if (uri) await this.api.identityPutFile(`/v1/me/mode-photo/${mode}`, uri, 'image/jpeg');
    else await this.api.identity('DELETE', `/v1/me/mode-photo/${mode}`);
    await this.richProfile('me');
    this.events.emit('profile', null);
  }

  /** A cover just for CareerSpace or SocialSphere (local JPEG + framing), or null for the main one. */
  async setModeBanner(mode: ProfileMode, uri: string | null, f?: CoverFraming): Promise<void> {
    if (uri) {
      const fr = f ?? { x: 0.5, y: 0.5, zoom: 1, fit: 'cover' as const };
      await this.api.identityPutFile(
        `/v1/me/mode-banner/${mode}?x=${fr.x}&y=${fr.y}&zoom=${fr.zoom}&fit=${fr.fit}`,
        uri,
        'image/jpeg',
      );
    } else await this.api.identity('DELETE', `/v1/me/mode-banner/${mode}`);
    await this.richProfile('me');
    this.events.emit('profile', null);
  }

  /** Uploads a portfolio file or company logo; answers its attachment id. */
  async uploadProfileFile(f: {
    uri: string;
    name: string;
    mimeType: string;
    size: number;
  }): Promise<string> {
    const t = await this.api.identity<UploadTicket>('POST', '/v1/me/profile/uploads', {
      fileName: f.name,
      mimeType: f.mimeType,
      sizeBytes: f.size,
    });
    await this.api.identityPutFile(t.uploadUrl, f.uri, f.mimeType);
    await this.api.identity('POST', `/v1/uploads/${t.uploadId}/complete`);
    return t.uploadId;
  }

  /** SocialSphere (docs/identity.md → SocialSphere); `preview` = you as a visitor sees you. */
  async socialSphere(userId: string | 'me', preview = false): Promise<SocialSphere> {
    return this.api.identity<SocialSphere>(
      'GET',
      `/v1/profiles/${userId}/social${preview ? '?preview=1' : ''}`,
    );
  }

  async socialActivity(
    userId: string | 'me',
    q: { kind?: SocialActivityKind | null; before?: string | null; preview?: boolean },
  ): Promise<SocialActivityPage> {
    const sp = new URLSearchParams();
    if (q.kind) sp.set('kind', q.kind);
    if (q.before) sp.set('before', q.before);
    if (q.preview) sp.set('preview', '1');
    const qs = sp.toString();
    return this.api.identity<SocialActivityPage>(
      'GET',
      `/v1/profiles/${userId}/social/activity${qs ? `?${qs}` : ''}`,
    );
  }

  async updateSocialSphere(body: UpdateSocialSphere): Promise<SocialSphere> {
    return this.api.identity<SocialSphere>('PATCH', '/v1/me/social', body);
  }

  async saveHighlight(id: string | null, body: HighlightInput): Promise<Highlight> {
    return id
      ? this.api.identity<Highlight>('PATCH', `/v1/me/social/highlights/${id}`, body)
      : this.api.identity<Highlight>('POST', '/v1/me/social/highlights', body);
  }

  async deleteHighlight(id: string): Promise<void> {
    await this.api.identity('DELETE', `/v1/me/social/highlights/${id}`);
  }

  async orderHighlights(ids: string[]): Promise<SocialSphere> {
    return this.api.identity<SocialSphere>('PUT', '/v1/me/social/highlights/order', { ids });
  }

  /** A highlight photo or video, uploaded like a post file; answers its attachment id. */
  async uploadHighlightFile(f: { uri: string; mimeType: string; size: number }): Promise<string> {
    const t = await this.api.identity<UploadTicket>('POST', '/v1/network/posts/uploads', {
      fileName: f.mimeType.startsWith('video/') ? 'video.mp4' : 'photo.jpg',
      mimeType: f.mimeType,
      sizeBytes: f.size,
    });
    await this.api.identityPutFile(t.uploadUrl, f.uri, f.mimeType);
    await this.api.identity('POST', `/v1/network/posts/uploads/${t.uploadId}/complete`);
    return t.uploadId;
  }

  /** AI polish for the CareerSpace About (null without an AI model). */
  async polishProfileText(text: string): Promise<string | null> {
    const r = await this.api.identity<{ text: string | null }>('POST', '/v1/ai/profile-writer', {
      kind: 'career_about',
      text,
    });
    return r.text;
  }

  /** Whether "Polish with AI" can work here (a workspace model you may use). */
  async canPolishProfile(): Promise<boolean> {
    try {
      const s = await this.api.identity<{ enabled: boolean; engine: string }>(
        'GET',
        '/v1/ai/status',
      );
      return s.enabled && s.engine === 'model';
    } catch {
      return false;
    }
  }

  /** Change your sign-in email. Needs a connection (and your password). */
  async changeEmail(email: string, currentPassword: string): Promise<void> {
    const p = await this.api.changeEmail(email, currentPassword);
    await this.store.setSetting('richprofile:me', JSON.stringify(p));
    this.events.emit('profile', null);
  }

  // ------------------------------------------------ Scan Profile (QR card, scanned cards, insights)

  /** Your card: cached so it opens offline, with edits this phone has not sent yet applied. */
  async scanCard(opts: { cachedOnly?: boolean } = {}): Promise<MyCard | null> {
    let c: MyCard | null = null;
    if (!opts.cachedOnly && this.online)
      try {
        c = await this.api.scan<MyCard>('GET', '/v1/me/scan-card');
        await this.store.setSetting('scancard:me', JSON.stringify(c));
      } catch {
        /* offline: cached copy */
      }
    if (!c) {
      const raw = await this.store.getSetting('scancard:me');
      c = raw ? (JSON.parse(raw) as MyCard) : null;
    }
    if (c) {
      const p = await this.store.work.pendingScanCard();
      const { show, ...rest } = p;
      c = {
        ...c,
        settings: {
          ...c.settings,
          ...(rest as Partial<MyCard['settings']>),
          show: { ...c.settings.show, ...show },
        },
      };
    }
    return c;
  }

  /** Change your card. Works offline: shown at once, sent when you reconnect. */
  async updateScanCard(patch: UpdateCardSettings): Promise<void> {
    await this.queue({ kind: 'scancard.update', patch });
    this.events.emit('scanProfile', { area: 'card' });
  }

  /** A new link and QR code (the old ones stop working). Needs a connection. */
  async newScanLink(): Promise<MyCard> {
    const c = await this.api.scan<MyCard>('POST', '/v1/me/scan-card/link');
    await this.store.setSetting('scancard:me', JSON.stringify(c));
    this.events.emit('scanProfile', { area: 'card' });
    return c;
  }

  async logScanShare(channel: ShareChannel): Promise<void> {
    await this.queue({ kind: 'scancard.share', channel });
  }

  async scanInsights(range: InsightRange): Promise<CardInsights | null> {
    const key = `scaninsights:${range}`;
    if (this.online)
      try {
        const v = await this.api.scan<CardInsights>(
          'GET',
          `/v1/me/scan-card/insights?range=${range}`,
        );
        await this.store.setSetting(key, JSON.stringify(v));
        return v;
      } catch {
        /* cached */
      }
    const raw = await this.store.getSetting(key);
    return raw ? (JSON.parse(raw) as CardInsights) : null;
  }

  async clearScanInsights(): Promise<void> {
    await this.api.scan('DELETE', '/v1/me/scan-card/insights');
    this.events.emit('scanProfile', { area: 'insights' });
  }

  /** Cards you scanned (bookmarked first), with this phone's unsent changes applied. */
  async scannedCards(): Promise<ScannedCard[]> {
    let items: ScannedCard[] | null = null;
    if (this.online)
      try {
        items = (await this.api.scan<{ items: ScannedCard[] }>('GET', '/v1/me/scanned')).items;
        await this.store.setSetting('scanned:list', JSON.stringify(items));
      } catch {
        /* cached */
      }
    if (!items) {
      const raw = await this.store.getSetting('scanned:list');
      items = raw ? (JSON.parse(raw) as ScannedCard[]) : [];
    }
    const pending = await this.store.work.pendingScanned();
    return items
      .filter((i) => pending.get(i.code) !== 'forget')
      .map((i) => {
        const p = pending.get(i.code);
        return typeof p === 'boolean' ? { ...i, saved: p } : i;
      })
      .sort((a, b) => Number(b.saved) - Number(a.saved) || b.scannedAt.localeCompare(a.scannedAt));
  }

  async setScannedSaved(code: string, saved: boolean): Promise<void> {
    await this.queue({ kind: 'scanned.save', code, saved });
    this.events.emit('scanProfile', { area: 'scanned' });
  }

  async forgetScanned(code: string): Promise<void> {
    await this.queue({ kind: 'scanned.forget', code });
    this.events.emit('scanProfile', { area: 'scanned' });
  }

  /** Open someone's card (scanner, link or history). Needs a connection. */
  async viewScanCard(code: string): Promise<PublicCard> {
    const c = await this.api.scan<PublicCard>('GET', `/v1/scan/cards/${code}`);
    this.events.emit('scanProfile', { area: 'scanned' });
    return c;
  }

  scanVcard(code: string): Promise<string> {
    return this.api.scanVcard(code);
  }

  async removeAvatar(): Promise<void> {
    await this.queue({ kind: 'avatar.remove' });
    await this.sync.rederiveDirectory();
    this.events.emit('profile', null);
  }

  // ------------------------------------------------------------ Universal Search

  /**
   * Everything you may open that matches, from the server (needs a connection). Offline, the
   * search screen uses {@link searchOnPhone} instead.
   */
  search(q: SearchParams): Promise<SearchResponse> {
    return this.serverAction(() => this.api.search(q));
  }

  /** Messages saved on this phone that match, including ones not sent yet. */
  searchOnPhone(q: LocalSearch): Promise<LocalMessage[]> {
    return this.store.searchMessagesBy(q);
  }

  /** Your recent searches, newest first: your unsent change, else the server's last copy. */
  async recentSearches(): Promise<string[]> {
    const pending = await this.store.work.pendingRecentSearches();
    if (pending) return pending.recent;
    const raw = await this.store.getSetting(RECENT_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  }

  /** Whether new searches are remembered: your unsent choice, else the server's last answer. */
  async searchSaving(): Promise<boolean> {
    const pending = await this.store.work.pendingRecentSearches();
    if (pending?.saving !== undefined) return pending.saving;
    return (await this.store.getSetting(SAVING_KEY)) !== 'off';
  }

  /** Turns remembering on or off on all your devices; the list itself stays until cleared. */
  async setSearchSaving(on: boolean): Promise<void> {
    await this.saveRecent(await this.recentSearches(), on);
  }

  /** Puts a search at the top of your recent ones (on every device; works offline). */
  async rememberSearch(query: string): Promise<void> {
    const q = query.trim();
    if (!q || !(await this.searchSaving())) return;
    const now = await this.recentSearches();
    const next = [q, ...now.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(
      0,
      MAX_RECENT_SEARCHES,
    );
    if (next.join('\n') === now.join('\n')) return;
    await this.saveRecent(next);
  }

  async forgetSearch(query: string): Promise<void> {
    await this.saveRecent((await this.recentSearches()).filter((x) => x !== query));
  }

  async clearRecentSearches(): Promise<void> {
    await this.saveRecent([]);
  }

  private async saveRecent(recent: string[], switched?: boolean): Promise<void> {
    if (this.session.state === 'demo') await this.storeRecent({ recent, saving: switched });
    else {
      // One change waits at a time, so an unsent on/off choice travels with the newer list.
      const saving = switched ?? (await this.store.work.pendingRecentSearches())?.saving;
      await this.queue({
        kind: 'search.recent',
        recent,
        ...(saving === undefined ? {} : { saving }),
      });
    }
    this.events.emit('recentSearches', recent);
    if (switched !== undefined) this.events.emit('searchSaving', switched);
  }

  private async storeRecent(r: RecentSearches): Promise<void> {
    await this.store.setSetting(RECENT_KEY, JSON.stringify(r.recent));
    if (r.saving !== undefined) await this.store.setSetting(SAVING_KEY, r.saving ? 'on' : 'off');
  }

  private async receiveRecent(r: RecentSearches): Promise<void> {
    await this.storeRecent(r);
    await this.emitRecent();
  }

  private async emitRecent(): Promise<void> {
    this.events.emit('recentSearches', await this.recentSearches());
    this.events.emit('searchSaving', await this.searchSaving());
  }

  private async refreshRecentSearches(): Promise<void> {
    await this.receiveRecent(await this.api.getRecentSearches());
  }

  /** Lays your unsent profile changes over the server's directory. */
  private async overlayProfile(users: DirectoryUser[]): Promise<DirectoryUser[]> {
    const { patch, avatar, status, dndSchedule } = await this.store.work.pendingProfile();
    if (!Object.keys(patch).length && avatar === undefined && !status && !dndSchedule) return users;
    const clean = (v: string | null | undefined) =>
      v === undefined ? undefined : v?.trim() || null;
    return users.map((u) => {
      if (u.userId !== this.store.selfUserId) return u;
      const next: DirectoryUser = { ...u };
      if (patch.displayName?.trim()) next.displayName = patch.displayName.trim();
      for (const k of ['title', 'department', 'phone', 'bio', 'timeZone'] as const) {
        const v = clean(patch[k]);
        if (v !== undefined) next[k] = v;
      }
      if (avatar !== undefined) next.avatarUrl = avatar;
      if (status) next.userStatus = status;
      if (dndSchedule) next.dndSchedule = dndSchedule;
      return next;
    });
  }

  private async receivePresence(p: PresenceInfo): Promise<void> {
    const raw = await this.store.getSetting('directory.server');
    const list = raw ? (JSON.parse(raw) as DirectoryUser[]) : [];
    const self = this.store.selfUserId;
    await this.store.setSetting(
      'directory.server',
      JSON.stringify(
        list.map((u) =>
          u.userId === self ? { ...u, userStatus: p.status, dndSchedule: p.dndSchedule } : u,
        ),
      ),
    );
  }

  /** The server answered a profile change: keep its copy of you, then re-apply what is left. */
  private async receiveSelf(u: DirectoryUser): Promise<void> {
    const raw = await this.store.getSetting('directory.server');
    const list = raw ? (JSON.parse(raw) as DirectoryUser[]) : [];
    const next = list.some((x) => x.userId === u.userId)
      ? list.map((x) => (x.userId === u.userId ? { ...x, ...u } : x))
      : [...list, u];
    await this.store.setSetting('directory.server', JSON.stringify(next));
  }

  /** Try again something created here that the server refused. */
  async retryLocal(kind: LocalKind, localId: string): Promise<void> {
    await this.store.work.retry(localId, kind);
    void this.outbox.kick();
  }

  /** Forget something created here that the server refused. */
  async discardLocal(kind: LocalKind, localId: string): Promise<void> {
    await this.store.work.discard(localId, kind);
    if (kind === 'booking') this.events.emit('booking', null);
    else this.events.emit(kind === 'scheduled' ? 'scheduled' : 'work', null as never);
  }

  /** Sends one queued action and applies the server's answer (called by the outbox). */
  private async runAction(a: QueuedAction): Promise<void> {
    const w = this.store.work;
    const i = a.input;
    const need = async (id: string): Promise<string> => {
      const r = await w.resolveId(id);
      if (!r) throw new TransportError('Waiting for it to be created', 'api', 'CONFLICT');
      return r;
    };
    switch (i.kind) {
      case 'pin':
        await this.store.applyServerMessages([await this.api.pinMessage(i.messageId, i.pinned)]);
        break;
      case 'bookmark':
        await this.api.setBookmark(i.messageId, i.saved);
        if (!i.saved) await w.removeBookmark(i.messageId);
        else if (!(await w.hasBookmark(i.messageId))) {
          const message = await this.localServerMessage(i.messageId);
          if (message)
            await w.upsert('bookmark', [
              {
                messageId: i.messageId,
                conversationId: i.conversationId,
                createdAt: new Date(a.enqueuedAt).toISOString(),
                message,
              },
            ]);
        }
        break;
      case 'poll.create': {
        const m = await this.api.createPoll(i.conversationId, i.request);
        await w.setVote(m.messageId, []);
        await w.complete(a);
        await this.store.applyServerMessages([m]);
        return;
      }
      case 'poll.vote': {
        const m = await this.api.votePoll(i.messageId, i.optionIds);
        await w.setVote(i.messageId, i.optionIds);
        await w.complete(a);
        await this.store.applyServerMessages([m]);
        return;
      }
      case 'poll.close':
        await this.store.applyServerMessages([await this.api.closePoll(i.messageId)]);
        break;
      case 'loop.ops':
        await this.store.applyServerMessages([
          await this.api.loop<Message>(
            'POST',
            `/v1/messages/${encodeURIComponent(i.messageId)}/loop`,
            i.request,
          ),
        ]);
        break;
      case 'poll.edit':
        await this.store.applyServerMessages([await this.api.editPoll(i.messageId, i.request)]);
        break;
      case 'conversation.update':
        await this.store.upsertConversations([
          await this.api.updateConversation(i.conversationId, i.patch),
        ]);
        break;
      case 'task.create':
        await w.settleCreate(a, { kind: 'task', data: await this.api.createTask(i.request) });
        this.events.emit('work', { kind: 'task' });
        return;
      case 'task.update':
        await w.upsert('task', [await this.api.updateTask(await need(i.taskId), i.patch)]);
        break;
      case 'approval.create':
        await w.settleCreate(a, {
          kind: 'approval',
          data: await this.api.createApproval(i.request),
        });
        this.events.emit('work', { kind: 'approval' });
        return;
      case 'approval.decide':
        await w.upsert('approval', [
          await this.api.decideApproval(await need(i.approvalId), i.request),
        ]);
        break;
      case 'approval.cancel':
        await w.upsert('approval', [await this.api.cancelApproval(await need(i.approvalId))]);
        break;
      case 'approval.update':
        await w.upsert('approval', [
          await this.api.updateApproval(await need(i.approvalId), i.patch),
        ]);
        break;
      case 'scheduled.create':
        try {
          const m = await this.api.scheduleMessage(i.conversationId, i.request);
          await w.settleCreate(a, { kind: 'scheduled', data: m });
        } catch (err) {
          // Made offline and the time passed before it reached the server: send it now instead.
          if (
            err instanceof TransportError &&
            err.code === 'VALIDATION_FAILED' &&
            Date.parse(i.request.sendAt) < Date.now() + SCHEDULE_MIN_LEAD_MS
          ) {
            await w.discard(i.localId, 'scheduled');
            await this.store.enqueueSend({
              conversationId: i.conversationId,
              text: i.request.content.text,
              mentions: i.request.content.mentions ?? [],
              replyTo: i.request.replyToMessageId ?? null,
              creative: i.request.creative as CreativeMessage | undefined,
            });
          } else throw err;
        }
        this.events.emit('scheduled', null);
        return;
      case 'scheduled.update':
        await w.upsert('scheduled', [
          await this.api.updateScheduled(await need(i.scheduledId), { sendAt: i.sendAt }),
        ]);
        break;
      case 'scheduled.cancel':
        await w.upsert('scheduled', [await this.api.cancelScheduled(await need(i.scheduledId))]);
        break;
      case 'scheduled.sendNow':
        await w.upsert('scheduled', [await this.api.sendScheduledNow(await need(i.scheduledId))]);
        void this.runSync();
        break;
      case 'booking.create': {
        let page: BookingPage;
        try {
          page = await this.api.createBookingPage(i.request);
        } catch (err) {
          // The link is the page's identity: if the first try reached the server but its answer
          // was lost, the retry finds our own page under that link.
          const slug = (i.request.slug ?? '').trim().toLowerCase();
          const own =
            err instanceof TransportError && err.code === 'CONFLICT'
              ? (await this.api.listBookingPages()).find(
                  (p) => p.slug === slug && p.createdBy === this.store.selfUserId,
                )
              : undefined;
          if (!own) throw err;
          page = own;
        }
        await w.settleCreate(a, { kind: 'booking', data: page });
        this.events.emit('booking', { bookingPageId: page.bookingPageId });
        return;
      }
      case 'booking.update': {
        const page = await this.api.updateBookingPage(await need(i.bookingPageId), i.patch);
        if (page.hostIds.includes(this.store.selfUserId)) await w.upsert('booking', [page]);
        else await w.removeBooking(page.bookingPageId);
        break;
      }
      case 'profile.update':
        await this.receiveSelf(await this.api.updateProfile(i.patch));
        break;
      case 'avatar.set':
        await this.receiveSelf(await this.api.setAvatar(i.image));
        break;
      case 'avatar.remove':
        await this.receiveSelf(await this.api.removeAvatar());
        break;
      case 'richprofile.update':
        await this.store.setSetting(
          'richprofile:me',
          JSON.stringify(await this.api.updateRichProfile(i.patch)),
        );
        break;
      case 'banner.set':
        await this.store.setSetting(
          'richprofile:me',
          JSON.stringify(
            i.image.startsWith('data:')
              ? await this.api.setBanner(i.image)
              : await this.api.uploadCover(i.image, i.framing ?? DEFAULT_COVER_FRAMING),
          ),
        );
        break;
      case 'scancard.update':
        await this.store.setSetting(
          'scancard:me',
          JSON.stringify(await this.api.scan<MyCard>('PATCH', '/v1/me/scan-card', i.patch)),
        );
        break;
      case 'scancard.share':
        await this.api.scan('POST', '/v1/me/scan-card/shares', { channel: i.channel });
        break;
      case 'scanned.save':
        await this.api
          .scan('PUT', `/v1/me/scanned/${i.code}`, { saved: i.saved })
          .catch((e: unknown) => {
            // Forgotten on another device: nothing left to save.
            if (!(e instanceof TransportError && e.code === 'NOT_FOUND')) throw e;
          });
        break;
      case 'scanned.forget':
        await this.api.scan('DELETE', `/v1/me/scanned/${i.code}`);
        break;
      case 'banner.remove':
        await this.store.setSetting(
          'richprofile:me',
          JSON.stringify(await this.api.removeBanner()),
        );
        break;
      case 'status.set': {
        // Queued while offline long enough to have expired: it has cleared itself by now.
        const s = effectiveStatus(i.status, new Date());
        await this.receivePresence(await this.api.setStatus(s));
        break;
      }
      case 'dnd.set':
        await this.receivePresence(await this.api.setDndSchedule(i.schedule));
        break;
      case 'appearance.set':
        await this.store.setSetting(
          APPEARANCE_KEY,
          JSON.stringify((await this.api.setAppearance(i.appearance)).appearance),
        );
        break;
      case 'team.favourite':
        await this.receiveTeamFavourites(
          (await this.api.setTeamFavourite(i.userId, i.favourite)).favourites,
        );
        break;
      case 'presence.settings': {
        const saved = await this.api.setPresenceSettings(i.settings);
        this.presence.setSettings(saved);
        await this.store.setSetting('presence.settings', JSON.stringify(saved));
        break;
      }
      case 'language.set':
        await this.store.setSetting(
          LANGUAGE_KEY,
          JSON.stringify((await this.api.setLanguage(i.language)).language),
        );
        break;
      case 'theme.set':
        await this.store.setSetting(
          THEME_KEY,
          JSON.stringify(await this.api.setChatTheme(i.themeId as ChatThemeId | null)),
        );
        break;
      case 'chatTheme.change':
        await this.store.setSetting(
          THEME_KEY,
          JSON.stringify(await this.api.changeChatTheme(i.change)),
        );
        break;
      case 'zoneTheme.change':
        await this.store.setSetting(
          ZONE_THEMES_KEY,
          JSON.stringify(await this.api.changeZoneThemes(i.change)),
        );
        break;
      case 'transcript.update':
        await this.saveTranscript(
          await this.api.updateTranscript(
            i.attachmentId,
            transcriptRequest(i.language, i.baseRevision, i.patch),
          ),
        );
        break;
      case 'minutes.update': {
        const m = await this.api.updateMinutes(i.minutesId, {
          baseRevision: i.baseRevision,
          ...i.patch,
        });
        await this.saveMinutes(m);
        break;
      }
      case 'callbg.set':
        await this.saveCallBackground(await this.api.setCallBackground(i.choice));
        break;
      case 'callbg.image':
        await this.saveCallBackground(await this.api.uploadCallBackground(i.localUri, i.name));
        deleteLocalFile(i.localUri);
        break;
      case 'callbg.imageRemove':
        await this.saveCallBackground(await this.api.removeCallBackgroundImage(i.imageId));
        break;
      case 'callbg.appearance':
        await this.saveCallBackground(await this.api.setCallAppearance(i.appearance));
        break;
      case 'callbg.filters':
        await this.saveCallBackground(await this.api.setFilterFavourites(i.favourites));
        break;
      case 'callsounds.set':
        await this.store.setSetting(
          CALL_SOUNDS_KEY,
          JSON.stringify(await this.api.setCallSounds(i.prefs)),
        );
        break;
      case 'translation.set':
        await this.store.setSetting(
          TRANSLATION_KEY,
          JSON.stringify((await this.api.setTranslationPrefs(i.prefs)).prefs),
        );
        break;
      case 'notifyprefs.set':
        await this.store.setSetting(
          NOTIFY_PREFS_KEY,
          JSON.stringify((await this.api.setNotificationPrefs(i.prefs)).prefs),
        );
        break;
      case 'hours.set':
        await this.store.setSetting(
          HOURS_KEY,
          JSON.stringify(await this.api.setWorkingHours(i.hours)),
        );
        break;
      case 'inbox.reply':
        await this.api.inbox('POST', `${inboxDetailPath(i.inboxId)}/replies`, {
          clientMessageId: i.clientMessageId,
          text: i.text,
          ...(i.templateId ? { templateId: i.templateId } : {}),
        });
        // The timeline has it before the waiting copy goes, so it never blinks out.
        await this.inboxLoad(inboxDetailPath(i.inboxId)).catch(() => undefined);
        break;
      case 'inbox.note':
        await this.api.inbox('POST', `${inboxDetailPath(i.inboxId)}/notes`, {
          clientNoteId: i.clientNoteId,
          text: i.text,
          mentions: i.mentions,
        });
        await this.inboxLoad(inboxDetailPath(i.inboxId)).catch(() => undefined);
        break;
      case 'inbox.update':
        await this.store.setSetting(
          inboxKey(inboxDetailPath(i.inboxId)),
          JSON.stringify(await this.api.inbox('PATCH', inboxDetailPath(i.inboxId), i.patch)),
        );
        break;
      case 'inbox.read':
        await this.api.inbox('PUT', `${inboxDetailPath(i.inboxId)}/read`);
        break;
      case 'inbox.settings':
        await this.store.setSetting(
          inboxKey('/v1/inbox/settings'),
          JSON.stringify(await this.api.inbox('PUT', '/v1/inbox/settings', i.settings)),
        );
        break;
      case 'support.act':
        await this.api.support(i.method, i.path, i.body);
        break;
      case 'hub.act':
        await this.api.hub(i.method, i.path, i.body);
        break;
      case 'celebrations.act':
        await this.api.celebrations(i.method, i.path, i.body);
        break;
      case 'journey.act':
        await this.api.journey(i.method, i.path, i.body);
        break;
      case 'calendy.act':
        await this.api.calendy(i.method, i.path, i.body);
        break;
      case 'kh.act':
        await this.api.knowledge(i.method, i.path, i.body);
        break;
      case 'contacts.act':
        await this.api.contacts(i.method, i.path, i.body);
        break;
      case 'chat.act':
        await this.runChatAct(i);
        break;
      case 'net.act': {
        let body = i.body;
        if (i.media) {
          const { localUri, ...meta } = i.media;
          const attachmentId = await this.api.uploadStatusMedia(meta, localUri);
          body = { ...(body as object), attachmentId };
        }
        if (i.postMedia?.length || i.postCover) {
          const b = { ...(body as { media?: unknown[] }) };
          const uploaded = [];
          for (const m of i.postMedia ?? []) {
            const { localUri, alt, caption, look, trim, ...meta } = m;
            uploaded.push({
              attachmentId: await this.api.uploadPostMedia(meta, localUri),
              alt: alt ?? '',
              caption: caption ?? '',
              look: look ?? null,
              trim: trim ?? null,
            });
          }
          b.media = [...(b.media ?? []), ...uploaded];
          if (i.postCover) {
            const { localUri, alt: _a, caption: _c, look: _l, trim: _t, ...meta } = i.postCover;
            (b as { coverId?: string }).coverId = await this.api.uploadPostMedia(meta, localUri);
          }
          body = b;
        }
        await this.api.network(i.method, i.path, body);
        if (i.media) deleteLocalFile(i.media.localUri);
        for (const m of [...(i.postMedia ?? []), ...(i.postCover ? [i.postCover] : [])])
          deleteLocalFile(m.localUri);
        break;
      }
      case 'gifs.change': {
        const prefs = await this.api.gifs!<GifPrefs>('POST', '/v1/me/gifs/changes', {
          changes: i.changes,
        });
        await this.store.setSetting(GIF_PREFS_KEY, JSON.stringify(prefs));
        break;
      }
      case 'search.recent':
        await this.storeRecent(await this.api.setRecentSearches(i.recent, i.saving));
        break;
      case 'booking.delete':
        try {
          await this.api.deleteBookingPage(await need(i.bookingPageId));
        } catch (err) {
          // Already gone (deleted by a co-host): that is what we wanted.
          if (!(err instanceof TransportError && err.code === 'NOT_FOUND')) throw err;
        }
        await w.removeBooking((await w.resolveId(i.bookingPageId)) ?? i.bookingPageId);
        break;
    }
    await w.complete(a);
    this.afterAction(a);
  }

  /**
   * The server refused an action for good. Creates stay, marked as not sent, so nothing you
   * wrote is lost; other changes are dropped and the server's copy shows again.
   */
  private async refuseAction(a: QueuedAction, err: TransportError): Promise<void> {
    const reason =
      err.code === 'FORBIDDEN' ? 'You do not have permission to do that.' : err.message;
    const i = a.input;
    if (i.kind === 'support.act') {
      // A question is kept (Retry or Discard) so nothing written is lost; a status change drops.
      if (i.method === 'POST') await this.store.work.fail(a, reason);
      else await this.store.work.complete(a);
      this.afterAction(a);
      this.events.emit('actionRefused', { kind: i.kind, reason, label: i.label });
      return;
    }
    if (i.kind === 'contacts.act' || i.kind === 'hub.act') {
      // The server's copy shows again (they left, blocked you...).
      await this.store.work.complete(a);
      this.afterAction(a);
      this.events.emit('actionRefused', { kind: i.kind, reason, label: i.label });
      return;
    }
    if (i.kind === 'kh.act') {
      // The server's copy shows again (locked, turned off, limit reached...). Text written here is
      // never dropped: the Knowledge Hub offers to keep it as a new note.
      const text = !!(i.body as { content?: unknown } | undefined)?.content;
      if (text) await this.store.work.fail(a, reason);
      else await this.store.work.complete(a);
      this.afterAction(a);
      this.events.emit('actionRefused', { kind: i.kind, reason, label: i.label });
      return;
    }
    if (i.kind === 'journey.act') {
      // The server's copy shows again (a day too long ago, a plan limit, a deleted habit...).
      await this.store.work.complete(a);
      this.afterAction(a);
      this.events.emit('actionRefused', { kind: i.kind, reason, label: i.label });
      return;
    }
    if (i.kind === 'calendy.act') {
      // The server's copy shows again (cancelled by its owner, guests no longer allowed...).
      await this.store.work.complete(a);
      this.afterAction(a);
      this.events.emit('actionRefused', { kind: i.kind, reason, label: i.label });
      return;
    }
    if (i.kind === 'celebrations.act') {
      // The server's copy shows again (wishes closed, too many wishes, removed...).
      await this.store.work.complete(a);
      this.afterAction(a);
      this.events.emit('actionRefused', { kind: i.kind, reason, label: i.label });
      return;
    }
    if (i.kind === 'chat.act') {
      // The server's copy shows again (the message was deleted, the time has passed...).
      await this.store.work.complete(a);
      this.afterAction(a);
      this.events.emit('actionRefused', { kind: i.kind, reason, label: i.label });
      return;
    }
    if (i.kind === 'net.act') {
      // The server's copy shows again (they blocked you, the request was already answered...).
      await this.store.work.complete(a);
      this.afterAction(a);
      this.events.emit('actionRefused', { kind: i.kind, reason: err.message, label: i.label });
      return;
    }
    if (i.kind === 'inbox.reply' || i.kind === 'inbox.note') {
      // Kept with the reason, so nothing written to a client is lost (Retry or Discard).
      await this.store.work.fail(a, reason);
      this.afterAction(a);
      this.events.emit('actionRefused', { kind: i.kind, reason });
      return;
    }
    if (i.kind === 'inbox.update' || i.kind === 'inbox.read' || i.kind === 'inbox.settings') {
      // The server's copy shows again (no longer yours to change, closed elsewhere...).
      await this.store.work.complete(a);
      this.afterAction(a);
      this.events.emit('actionRefused', { kind: i.kind, reason });
      return;
    }
    if (i.kind === 'loop.ops') {
      // The server's copy shows again. Text that met someone else's newer change is kept so
      // the card can offer "Use mine" (docs/loop-components.md).
      await this.store.work.complete(a);
      this.afterAction(a);
      const conflict = (err.details as { loopConflict?: LoopConflict } | undefined)?.loopConflict;
      if (conflict) {
        const list = this.loopConflictList.get(i.messageId) ?? [];
        list.push({ id: a.id, ops: i.request.ops as LoopOp[], conflict, message: err.message });
        this.loopConflictList.set(i.messageId, list.slice(-10));
        this.events.emit('loopConflict', { messageId: i.messageId });
      } else this.events.emit('actionRefused', { kind: i.kind, reason, label: i.label });
      return;
    }
    if (i.kind === 'poll.create') {
      await this.store.work.fail(a, reason);
      await this.store.markPollFailed(i.request.clientMessageId, reason);
    } else if (i.kind.endsWith('.create')) await this.store.work.fail(a, reason);
    else {
      await this.store.work.complete(a);
      // Re-read what the server has now (cancelled, decided elsewhere, no longer allowed...).
      void this.refreshWork().catch(() => undefined);
    }
    this.afterAction(a);
    this.events.emit('actionRefused', { kind: i.kind, reason });
  }

  private afterAction(a: QueuedAction): void {
    const i = a.input;
    if ('conversationId' in i && i.conversationId) this.store.notifyMessages(i.conversationId);
    if (i.kind === 'bookmark') void this.emitSaved();
    if (i.kind === 'support.act') this.refreshSupport();
    if (i.kind === 'hub.act') this.events.emit('hub', null);
    if (i.kind === 'celebrations.act') void this.refreshCelebrations(null, null);
    if (i.kind === 'calendy.act') {
      if (i.path.startsWith('/v1/calendy/world/')) this.events.emit('calendyWorld', null);
      else void this.refreshCalendy();
    }
    if (i.kind === 'journey.act') void this.refreshJourney();
    if (i.kind === 'kh.act') void this.refreshKnowledge(i.itemId ? [i.itemId] : null);
    if (i.kind === 'contacts.act') void this.refreshContacts();
    if (i.kind === 'chat.act') void this.refreshChatSpaces();
    if (i.kind === 'net.act') {
      this.events.emit('network', { scope: null });
      void this.refreshNetwork(i.scopes);
    }
    if (i.kind.startsWith('inbox.') && 'inboxId' in i) void this.refreshInbox(i.inboxId);
    if (i.kind === 'inbox.settings') void this.refreshInboxAdmin();
    if (i.kind.startsWith('scheduled.')) this.events.emit('scheduled', null);
    if (i.kind.startsWith('task.')) this.events.emit('work', { kind: 'task' });
    if (i.kind.startsWith('approval.')) this.events.emit('work', { kind: 'approval' });
    if (i.kind.startsWith('booking.')) this.events.emit('booking', null);
    if (i.kind === 'search.recent') void this.emitRecent();
    if (i.kind === 'gifs.change') void this.gifPrefs().then((p) => this.events.emit('gifPrefs', p));
    if (i.kind === 'theme.set' || i.kind === 'chatTheme.change') void this.emitChatTheme();
    if (i.kind === 'zoneTheme.change') void this.emitZoneThemes();
    if (i.kind === 'appearance.set') void this.emitAppearance();
    if (i.kind.startsWith('callbg.')) void this.emitCallBackground();
    if (i.kind === 'callsounds.set')
      void this.getCallSounds().then((p) => this.events.emit('callSounds', p));
    if (i.kind === 'translation.set') void this.emitTranslation();
    if (i.kind === 'notifyprefs.set')
      void this.getNotificationPrefs().then((p) => this.events.emit('notificationPrefs', p));
    if (i.kind === 'transcript.update')
      // Saved or refused (someone corrected the same line): show the server's copy either way.
      void this.refreshTranscript(i.attachmentId).catch(() =>
        this.events.emit('transcript', { attachmentId: i.attachmentId }),
      );
    if (i.kind === 'minutes.update')
      // Saved or refused (someone changed the same part): show the server's copy either way.
      void this.refreshCallMinutes(i.callId).catch(() => this.emitMinutesFor(i.callId));
    if (i.kind === 'hours.set')
      void this.getWorkingHours()
        .then((h) => this.events.emit('workingHours', h))
        .catch(() => undefined);
    if (i.kind === 'richprofile.update' || i.kind.startsWith('banner.'))
      void this.sync.rederiveDirectory().then(() => this.events.emit('profile', null));
    if (i.kind === 'scancard.update') this.events.emit('scanProfile', { area: 'card' });
    if (i.kind.startsWith('scanned.')) this.events.emit('scanProfile', { area: 'scanned' });
    if (
      i.kind === 'profile.update' ||
      i.kind.startsWith('avatar.') ||
      i.kind === 'status.set' ||
      i.kind === 'dnd.set'
    )
      void this.sync.rederiveDirectory().then(() => this.events.emit('profile', null));
  }

  /**
   * Reconciles the cached lists with the server after a reconnect, once queued changes are
   * sent, so a phone that was offline shows what changed elsewhere. One run at a time.
   */
  refreshWork(): Promise<void> {
    if (!this.online) return Promise.resolve();
    void this.refreshAppearance().catch(() => undefined);
    void this.refreshZoneThemes().catch(() => undefined);
    void this.refreshIcons().catch(() => undefined);
    void this.refreshLanguage().catch(() => undefined);
    if (this.inNetwork)
      // Saved messages, chat themes and the delete rules exist in the network too; the rest is
      // organization-only.
      return Promise.allSettled([
        this.listBookmarks(),
        this.refreshChatTheme(),
        this.refreshMessageEditing(),
      ]).then(() => undefined);
    this.workRun ??= (async () => {
      try {
        await Promise.allSettled([
          this.listTasks({ scope: 'mine', status: 'active' }),
          this.listTasks({ scope: 'created', status: 'active' }),
          this.listApprovals({ scope: 'to_decide', status: 'pending' }),
          this.listApprovals({ scope: 'requested', status: 'pending' }),
          this.listScheduled(),
          this.listBookmarks(),
          this.listBookingPages(),
          this.refreshRecentSearches(),
          this.refreshWorkingHours(),
          this.refreshChatTheme(),
          this.refreshMessageEditing(),
          this.refreshGreetingPolicy(),
          this.refreshFileSharing(),
          this.refreshCallBackground(),
          this.refreshCallSounds(),
          this.refreshVoiceEffects(),
          this.refreshNotificationPrefs(),
          this.refreshTranslation(),
          this.refreshInbox(null),
        ]);
        this.events.emit('work', { kind: 'task' });
        this.events.emit('work', { kind: 'approval' });
        this.events.emit('scheduled', null);
        this.events.emit('booking', null);
      } finally {
        this.workRun = null;
      }
    })();
    return this.workRun;
  }

  // ------------------------------------------------------------------ Client Inbox
  //
  // Lists and conversations are cached by API path so the inbox opens offline. Replies, notes,
  // field changes and read marks are saved here first and sent in order (db/work.ts); the
  // server's copy wins once they land. `inbox:changed` and reconnects re-read what is cached.

  /** The cached copy of an inbox list or conversation (shown at once, and offline). */
  async inboxCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(inboxKey(path));
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /**
   * Tasks & Approvals hub reads (boards, comments, history, reports): from the server when
   * online, cached on this phone for offline viewing. Throws when the server refuses.
   */
  async workLoad<T>(path: string): Promise<T | undefined> {
    const key = `work.hub:${path}`;
    if (this.online) {
      try {
        const value = await this.api.work<T>('GET', path);
        await this.store.setSetting(key, JSON.stringify(value));
        return value;
      } catch (err) {
        if (err instanceof TransportError) {
          if (err.isAuth) void this.handleAuthError(err);
          if (err.kind !== 'network' && !err.retryable) throw err;
        }
      }
    }
    const raw = await this.store.getSetting(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /**
   * A hub change that needs a connection (comments, boards, hand on, remind, resubmit, files).
   * A task or approval it returns replaces the copy on this phone, so every screen updates.
   */
  workServer<T>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    return this.serverAction(async () => {
      const r = await this.api.work<T>(method, path, body);
      const o = r as unknown as Record<string, unknown> | null;
      if (o && typeof o === 'object') {
        if (typeof o.taskId === 'string' && typeof o.title === 'string') {
          await this.store.work.upsert('task', [o as unknown as Task]);
          this.events.emit('work', { kind: 'task' });
        } else if (typeof o.approvalId === 'string' && typeof o.title === 'string') {
          await this.store.work.upsert('approval', [o as unknown as Approval]);
          this.events.emit('work', { kind: 'approval' });
        }
      }
      return r;
    });
  }

  /**
   * Reads an inbox path from the server and caches it; offline it keeps the cached copy.
   * Throws when the server refuses (no access, gone), so the screen can say why.
   */
  async inboxLoad<T>(path: string): Promise<T | undefined> {
    // Searches are not kept: every query would leave a copy behind.
    const keep = !/[?&]q=/.test(path);
    if (this.online) {
      try {
        const value = await this.api.inbox<T>('GET', path);
        if (!keep) return value;
        await this.store.setSetting(inboxKey(path), JSON.stringify(value));
      } catch (err) {
        if (err instanceof TransportError) {
          if (err.isAuth) void this.handleAuthError(err);
          if (err.code === 'NOT_FOUND' || err.code === 'FORBIDDEN')
            await this.store.deleteSetting(inboxKey(path));
          if (err.kind !== 'network' && !err.retryable) throw err;
        }
      }
    }
    return keep ? this.inboxCached<T>(path) : undefined;
  }

  /** Inbox changes made here that have not reached the server yet (refused posts too). */
  inboxPending(): Promise<PendingInbox> {
    return this.store.work.pendingInbox();
  }

  private async inboxQueue(input: ActionInput & { inboxId: string }): Promise<void> {
    await this.queue(input);
    this.events.emit('inbox', { conversationId: input.inboxId });
  }

  /** A reply to the client. Saved here first; the server sends it on through the channel. */
  inboxReply(inboxId: string, text: string, templateId?: string): Promise<void> {
    return this.inboxQueue({
      kind: 'inbox.reply',
      inboxId,
      clientMessageId: uuidv7(),
      text: text.trim(),
      ...(templateId ? { templateId } : {}),
    });
  }

  /** An internal note: only agents see it, and it is never sent to the client. */
  inboxNote(inboxId: string, text: string, mentions: string[] = []): Promise<void> {
    return this.inboxQueue({
      kind: 'inbox.note',
      inboxId,
      clientNoteId: uuidv7(),
      text: text.trim(),
      mentions,
    });
  }

  /** Status, priority, assignee, team, tags, subject or snooze; the latest choice wins. */
  inboxUpdate(inboxId: string, patch: UpdateInboxConversationRequest): Promise<void> {
    return this.inboxQueue({ kind: 'inbox.update', inboxId, patch });
  }

  /** Marks it read for you on all your devices (personal to each agent). */
  inboxMarkRead(inboxId: string): Promise<void> {
    if (this.session.state === 'demo') return Promise.resolve();
    return this.inboxQueue({ kind: 'inbox.read', inboxId });
  }

  async inboxRetry(actionId: string): Promise<void> {
    await this.store.work.retryAction(actionId);
    this.events.emit('inbox', { conversationId: null });
    void this.outbox.kick();
  }

  async inboxDiscard(actionId: string): Promise<void> {
    await this.store.work.discardAction(actionId);
    this.events.emit('inbox', { conversationId: null });
  }

  /**
   * Inbox changes the server has to decide on the spot (escalate, link a record, log a
   * handoff message, start a handoff conversation, retry a delivery, channel admin). They need
   * a connection; everyone who can see the conversation gets `inbox:changed`.
   */
  inboxServer<T>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    inboxId: string | null = null,
  ): Promise<T> {
    return this.serverAction(async () => {
      const r = await this.api.inbox<T>(method, path, body);
      const d = r as unknown as InboxConversationDetail | undefined;
      const id = inboxId ?? d?.conversation?.conversationId ?? null;
      if (id && d?.conversation?.conversationId === id)
        await this.store.setSetting(inboxKey(inboxDetailPath(id)), JSON.stringify(d));
      await this.refreshInbox(id);
      return r;
    });
  }

  /**
   * Inbox settings as saved on this phone: the server's copy, or the one waiting to be sent.
   * Owners and admins can change them offline; the latest save wins.
   */
  async inboxSettings(): Promise<InboxSettings | undefined> {
    return (
      (await this.store.work.pendingInboxSettings()) ??
      (await this.inboxCached<InboxSettings>('/v1/inbox/settings'))
    );
  }

  async saveInboxSettings(settings: InboxSettings): Promise<void> {
    await this.queue({ kind: 'inbox.settings', settings });
    this.events.emit('inbox', { conversationId: null });
  }

  /**
   * Channels, templates and settings changed (here, on another device or by another admin):
   * re-read the ones on this phone, then tell the screens.
   */
  async refreshInboxAdmin(): Promise<void> {
    if (this.inNetwork) return;
    if (this.online) {
      const keys = (await this.store.settingKeys(INBOX_PREFIX))
        .map((k) => k.slice(INBOX_PREFIX.length))
        .filter((p) => !p.startsWith('/v1/inbox/conversations'));
      await Promise.allSettled(keys.map((p) => this.inboxLoad(p)));
    }
    this.events.emit('inbox', { conversationId: null });
  }

  /**
   * Re-reads the cached inbox lists and this conversation (every cached one when null), then
   * tells the screens. Runs on `inbox:changed`, after each queued change and on reconnect.
   */
  async refreshInbox(conversationId: string | null = null): Promise<void> {
    if (this.inNetwork) return;
    if (this.online) {
      const keys = (await this.store.settingKeys(INBOX_PREFIX)).map((k) =>
        k.slice(INBOX_PREFIX.length),
      );
      const detail = conversationId ? inboxDetailPath(conversationId) : null;
      await Promise.allSettled(
        keys
          .filter(
            (p) =>
              !detail ||
              p === detail ||
              p === '/v1/inbox/conversations' ||
              p.startsWith('/v1/inbox/conversations?'),
          )
          .map((p) => this.inboxLoad(p)),
      );
    }
    this.events.emit('inbox', { conversationId });
  }

  // ------------------------------------------------------------------ SampConnect Network

  // ------------------------------------------------------------ Calendar & Meetings

  /** The cached copy of a calendar read (shown at once, and offline). */
  async scheduleCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(`schedule:${path}`);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /** Reads a calendar path and caches it; offline it keeps the cached copy. */
  async scheduleLoad<T>(path: string): Promise<T | undefined> {
    if (this.online) {
      const value = await this.api.schedule<T>('GET', path);
      await this.store.setSetting(`schedule:${path}`, JSON.stringify(value));
      return value;
    }
    return this.scheduleCached<T>(path);
  }

  /**
   * A calendar change (status, notes, blocks, preferences). These need a connection: the screen
   * shows "needs connection" offline. Other devices hear about it through socket events.
   */
  async scheduleAct<T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) {
    if (!this.online) throw new Error('You’re offline. Calendar changes need a connection.');
    const r = await this.api.schedule<T>(method, path, body);
    this.events.emit('calendar', { area: 'meetings' });
    void this.refreshMeetings().catch(() => undefined);
    return r;
  }

  // ------------------------------------------------------------ Console Admins + integrations hub

  /** Reads a workspace admin path (access, Console Admins, hub, groups, My integrations) and
   * caches it; offline it shows the cached copy. */
  async adminLoad<T>(path: string): Promise<T | undefined> {
    if (this.online) {
      const value = await this.api.workspaceAdmin<T>('GET', path);
      await this.store.setSetting(`wsadmin:${path}`, JSON.stringify(value));
      return value;
    }
    const raw = await this.store.getSetting(`wsadmin:${path}`);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /** A Console Admin / integration access change. Needs a connection; every device follows live
   * through `tenant:updated` (area `access` or `integrations`). */
  async adminAct<T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown) {
    if (!this.online) throw new Error('You’re offline. Admin changes need a connection.');
    const r = await this.api.workspaceAdmin<T>(method, path, body);
    this.events.emit('tenant', { area: 'access' });
    return r;
  }

  // ------------------------------------------------------------ Storage (docs/storage-quotas.md)

  /** Manage storage reads (cached for offline viewing) and admin storage. */
  async storageLoad<T>(path: string): Promise<T | undefined> {
    if (this.online) {
      const value = await this.api.storage<T>('GET', path);
      await this.store.setSetting(`storage:${path}`, JSON.stringify(value));
      return value;
    }
    const raw = await this.store.getSetting(`storage:${path}`);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  async storageAct<T>(method: 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
    if (!this.online) throw new Error('You’re offline. Freeing up space needs a connection.');
    const r = await this.api.storage<T>(method, path, body);
    this.events.emit('storage', null);
    return r;
  }

  // ------------------------------------------------------------ Vault (docs/vault.md)

  /** The Vault list this phone saw last (shown at once, and offline). */
  async vaultCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(`vault:${path}`);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  async vaultLoad<T>(path: string): Promise<T | undefined> {
    if (!this.online) return this.vaultCached<T>(path);
    const value = await this.serverAction(() => this.api.vault<T>('GET', path));
    // Searches aren't kept: only the lists someone comes back to.
    if (!/[?&]q=/.test(path)) await this.store.setSetting(`vault:${path}`, JSON.stringify(value));
    return value;
  }

  /** A Vault change (or a read that needs the server); every open Vault list then re-reads. */
  async vault<T = unknown>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const r = await this.serverAction(() => this.api.vault<T>(method, path, body));
    if (method !== 'GET') this.events.emit('vault', null);
    return r;
  }

  async vaultUpload(req: VaultUploadRequest, localUri: string): Promise<void> {
    await this.serverAction(() => this.api.vaultUpload(req, localUri));
    this.events.emit('vault', null);
    this.events.emit('storage', null);
  }

  /** Sends a Vault file to a chat; the message then arrives like any other. */
  vaultSend(attachmentId: string, conversationId: string): Promise<void> {
    return this.serverAction(async () => {
      const copy = await this.api.vault<{ attachmentId: string }>(
        'POST',
        `/v1/vault/files/${encodeURIComponent(attachmentId)}/share`,
        { conversationId },
      );
      await this.api.sendMessage({
        conversationId,
        clientMessageId: uuidv7(),
        content: { text: '' },
        attachmentIds: [copy.attachmentId],
      });
    });
  }

  // ------------------------------------------------------------ Business (docs/business.md)

  /** Business reads (access, profile, CRM), cached so they show offline. */
  async businessLoad<T>(path: string): Promise<T | undefined> {
    if (this.online) {
      const value = await this.api.business<T>('GET', path);
      await this.store.setSetting(`business:${path}`, JSON.stringify(value));
      return value;
    }
    const raw = await this.store.getSetting(`business:${path}`);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /** A Business change. Needs a connection; every device follows through `business:changed`. */
  async businessAct<T>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    if (!this.online) throw new Error('You’re offline. Business changes need a connection.');
    return this.api.business<T>(method, path, body);
  }

  /** An export link made absolute for this server. */
  absoluteUrl(path: string): string {
    return this.api.absoluteUrl(path);
  }

  // ------------------------------------------------------------ Personal booking link

  /** Your personal booking link: the cached copy at once, refreshed from the server online. */
  async bookingProfile(): Promise<BookingProfile | undefined> {
    return this.scheduleLoad<BookingProfile>('/v1/booking-profile');
  }

  /** The cached copy of your personal booking link (shown at once, and offline). */
  bookingProfileCached(): Promise<BookingProfile | undefined> {
    return this.scheduleCached<BookingProfile>('/v1/booking-profile');
  }

  /** Changes your personal booking link. Needs a connection; other devices follow live. */
  async updateBookingProfile(req: UpdateBookingProfileRequest): Promise<BookingProfile> {
    if (!this.online) throw new Error('You’re offline. Changing your link needs a connection.');
    const p = await this.api.schedule<BookingProfile>('PUT', '/v1/booking-profile', req);
    await this.receiveBookingProfile(p);
    return p;
  }

  private async receiveBookingProfile(p: BookingProfile) {
    await this.store.setSetting('schedule:/v1/booking-profile', JSON.stringify(p));
    this.events.emit('bookingProfile', p);
  }

  // ------------------------------------------------------------ Your Voice (docs/your-voice.md)

  /** The copy of a Your Voice page this phone saw last (shown at once, and offline). */
  async supportCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(supportKey(path));
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /** Reads a Your Voice path and keeps a copy (searches aside); offline it answers that copy. */
  async supportLoad<T>(path: string): Promise<T | undefined> {
    if (this.online) {
      try {
        const value = await this.api.support<T>('GET', path);
        if (/[?&](q|cursor)=/.test(path)) return value;
        await this.store.setSetting(supportKey(path), JSON.stringify(value));
      } catch (err) {
        if (err instanceof TransportError && (err.code === 'NOT_FOUND' || err.code === 'FORBIDDEN'))
          await this.store.deleteSetting(supportKey(path));
      }
    }
    return this.supportCached<T>(path);
  }

  /** Queues a submission, reply, vote or rating; it sends in order when possible. */
  async supportAct(input: Omit<Extract<ActionInput, { kind: 'support.act' }>, 'kind'>) {
    await this.queue({ kind: 'support.act', ...input });
    this.events.emit('support', { queryId: null });
  }

  supportPending(): Promise<PendingVoice[]> {
    return this.store.work.pendingSupport();
  }

  /** The desk's own changes: asked directly, because the answer (or refusal) matters right away. */
  async voiceNow<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown) {
    const r = await this.api.support<T>(method, path, body);
    if (method !== 'GET') this.refreshSupport();
    return r;
  }

  voiceUpload(base: '/v1/voice' | '/v1/voice-desk', file: VoiceUploadFile): Promise<string> {
    if (!this.online) throw new Error('You’re offline. Files need a connection.');
    return this.api.voiceUpload(base, file);
  }

  /** Tells open Your Voice screens to read again (a live change, a send or a reconnect). */
  refreshSupport(queryId: string | null = null): void {
    this.events.emit('support', { queryId });
  }

  // ------------------------------------------ Community Hub (docs/community-hub.md)

  async hubCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(hubKey(path));
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /** Reads and keeps a copy (searches aside); offline it answers that copy. */
  async hubLoad<T>(path: string): Promise<T | undefined> {
    if (this.online) {
      try {
        const value = await this.api.hub<T>('GET', path);
        if (!/[?&](q|cursor)=/.test(path))
          await this.store.setSetting(hubKey(path), JSON.stringify(value));
        return value;
      } catch (err) {
        if (err instanceof TransportError && (err.code === 'NOT_FOUND' || err.code === 'FORBIDDEN'))
          await this.store.deleteSetting(hubKey(path));
      }
    }
    return this.hubCached<T>(path);
  }

  hubSource(path: string) {
    return this.serverAction(() => this.api.hubSource(path));
  }

  hubNow<T>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    return this.serverAction(() => this.api.hub<T>(method, path, body));
  }

  /** Sends now, so a refusal is seen; without a connection it waits and answers null. */
  async hubSend<T>(input: Omit<Extract<ActionInput, { kind: 'hub.act' }>, 'kind'>) {
    if (this.online) {
      try {
        return await this.api.hub<T>(input.method, input.path, input.body);
      } catch (err) {
        if (!(err instanceof TransportError) || err.kind !== 'network') throw err;
      }
    }
    await this.queue({ kind: 'hub.act', ...input });
    return null;
  }

  hubUpload(file: UploadFile): Promise<string> {
    return this.serverAction(() => this.api.hubUpload(file));
  }

  // ------------------------------------------------------------ VibeLive (docs/vibelive.md)

  /** Nothing here is queued: a broadcast is now or not at all. */
  live<T>(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path = '', body?: unknown) {
    return this.api.live<T>(method, path, body);
  }
  livePicture(path: string) {
    return this.api.livePicture(path);
  }
  /** Plans, rooms and your own numbers, kept on this phone (docs/vibelive.md → Weak networks). */
  async liveCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(liveKeptKey(path));
    return raw ? (JSON.parse(raw) as T) : undefined;
  }
  async keepLive(path: string, data: unknown): Promise<void> {
    for (const [p, value] of liveKept(path, data))
      await this.store.setSetting(liveKeptKey(p), JSON.stringify(value));
  }
  forgetLive(path: string): Promise<void> {
    return this.store.deleteSetting(liveKeptKey(path));
  }
  /**
   * A VibeLive change that can wait: sent now when possible, otherwise kept in order and sent when
   * the connection is back (then null). Refusals are thrown.
   */
  async liveLater<T>(
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    path: string,
    label: string,
    body?: unknown,
  ): Promise<T | null> {
    const full = `/v1/network/live${path}`;
    // Not past an earlier change that still waits: follow, then unfollow.
    const waits = (await this.netPending()).some((a) => a.path.startsWith('/v1/network/live'));
    if (this.online && !waits)
      try {
        return await this.api.live<T>(method, path, body);
      } catch (e) {
        if (!(e instanceof TransportError) || e.kind !== 'network') throw e;
      }
    await this.netAct({ method, path: full, body, label, scopes: [] });
    return null;
  }
  liveCover(liveId: string, uri: string) {
    return this.api.liveCover(liveId, uri);
  }
  liveAddPicture(liveId: string, uri: string) {
    return this.api.liveAddPicture(liveId, uri);
  }
  /** Follow a broadcast's comments, counts and reactions; null without a live connection. */
  async enterLive(liveId: string): Promise<LiveView | null> {
    return this.realtime ? this.realtime.enterLive(liveId) : null;
  }
  leaveLive(liveId: string): void {
    this.realtime?.leaveLive(liveId);
  }
  reactLive(liveId: string, kind: LiveReaction, n: number): void {
    this.realtime?.reactLive(liveId, kind, n);
  }

  // ------------------------------------------------------------ Contacts (docs/contacts.md)

  /** The Contacts list this phone saw last (shown at once, and offline). */
  async contactsCached(): Promise<ContactsList | undefined> {
    const raw = await this.store.getSetting(CONTACTS_KEY);
    return raw ? (JSON.parse(raw) as ContactsList) : undefined;
  }

  /** Reads Contacts from the server and caches them; offline it keeps the cached copy. */
  async contactsLoad(): Promise<ContactsList | undefined> {
    if (this.online && this.session.state !== 'demo') {
      try {
        const v = await this.api.contacts<ContactsList>('GET', '/v1/contacts');
        await this.store.setSetting(CONTACTS_KEY, JSON.stringify(v));
      } catch {
        // Kept as it was; the next reconnect tries again.
      }
    }
    return this.contactsCached();
  }

  /** Re-reads Contacts (live change, a sent star, a reconnect), then tells the screen. */
  async refreshContacts(): Promise<void> {
    if (!(await this.store.getSetting(CONTACTS_KEY)))
      return void this.events.emit('contacts', null);
    await this.contactsLoad();
    this.events.emit('contacts', null);
  }

  /** Star or unstar someone: shown at once, queued offline, every device updates once sent. */
  async setContactFavourite(userId: string, name: string, favourite: boolean): Promise<void> {
    await this.queue({
      kind: 'contacts.act',
      method: 'PUT',
      path: `/v1/contacts/favourites/${userId}`,
      body: { favourite },
      label: favourite ? `Add ${name} to favourites` : `Remove ${name} from favourites`,
    });
    this.events.emit('contacts', null);
  }

  /**
   * Remove people from your Contacts (docs/delete-controls.md): gone from this phone at once,
   * queued offline, and every device updates once sent. Only your own list changes.
   */
  async removeContacts(people: { userId: string; displayName: string }[]): Promise<void> {
    if (!people.length) return;
    const ids = people.map((p) => p.userId);
    const cached = await this.contactsCached();
    if (cached)
      await this.store.setSetting(
        CONTACTS_KEY,
        JSON.stringify({
          ...cached,
          contacts: cached.contacts.filter((x) => !ids.includes(x.userId)),
        }),
      );
    for (let at = 0; at < ids.length; at += 500)
      await this.queue({
        kind: 'contacts.act',
        method: 'POST',
        path: '/v1/contacts/remove',
        body: { userIds: ids.slice(at, at + 500) },
        label:
          people.length === 1
            ? `Remove ${people[0]!.displayName} from Contacts`
            : `Remove ${people.length} contacts`,
      });
    this.events.emit('contacts', null);
  }

  /** Put removed people back in your Contacts. */
  async restoreContacts(userIds: string[]): Promise<void> {
    await this.queue({
      kind: 'contacts.act',
      method: 'POST',
      path: '/v1/contacts/restore',
      body: { userIds },
      label: userIds.length === 1 ? 'Restore a contact' : `Restore ${userIds.length} contacts`,
    });
    this.events.emit('contacts', null);
  }

  /** The people you removed from Contacts (needs the server). */
  removedContacts(): Promise<RemovedContactsList> {
    return this.serverAction(() =>
      this.api.contacts<RemovedContactsList>('GET', '/v1/contacts/removed'),
    );
  }

  contactsPending(): Promise<Extract<ActionInput, { kind: 'contacts.act' }>[]> {
    return this.store.work.pendingContacts();
  }

  /** People outside your Contacts (needs the server: people choose who can find them). */
  searchContacts(q: string, country?: string | null): Promise<ContactsSearchResult> {
    const qs = new URLSearchParams({ q: q.trim() });
    if (country) qs.set('country', country);
    return this.serverAction(() =>
      this.api.contacts<ContactsSearchResult>('GET', `/v1/contacts/search?${qs}`),
    );
  }

  /** Which numbers from your address book are on SampConnect (sent in pages, never stored). */
  async matchAddressBook(phones: string[], country?: string | null): Promise<ContactsMatchResult> {
    const out: ContactsMatchResult = { matches: [], checked: 0 };
    for (let at = 0; at < phones.length; at += MAX_CONTACT_MATCH) {
      const page = await this.serverAction(() =>
        this.api.contacts<ContactsMatchResult>('POST', '/v1/contacts/match', {
          phones: phones.slice(at, at + MAX_CONTACT_MATCH),
          ...(country ? { country } : {}),
        }),
      );
      out.matches.push(...page.matches);
      out.checked += page.checked;
    }
    return out;
  }

  // ------------------------------------------------------------ Knowledge Hub

  /** The cached copy of a Knowledge Hub path (shown at once, and offline). */
  async khCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(khKey(path));
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /** Shows a change made here at once (the server's answer replaces it when it lands). */
  async khSetCached<T>(path: string, value: T): Promise<void> {
    await this.store.setSetting(khKey(path), JSON.stringify(value));
  }

  /** Reads a Knowledge Hub path and caches it; offline (or refused) it keeps the cached copy. */
  async khLoad<T>(path: string): Promise<T | undefined> {
    if (this.online) {
      try {
        const value = await this.api.knowledge<T>('GET', path);
        await this.store.setSetting(khKey(path), JSON.stringify(value));
      } catch (err) {
        if (err instanceof TransportError) {
          if (err.isAuth) void this.handleAuthError(err);
          // Deleted for good: forget the copy. Not in your plan: say so on the screen.
          if (err.code === 'NOT_FOUND') await this.store.deleteSetting(khKey(path));
          if (err.code === 'FORBIDDEN') throw err;
        }
      }
    }
    return this.khCached<T>(path);
  }

  /** A Knowledge Hub read that needs the server (search, file links). */
  khServer<T>(path: string): Promise<T> {
    return this.serverAction(() => this.api.knowledge<T>('GET', path));
  }

  /** Queues a Knowledge Hub change; it sends in order, offline too. */
  async khAct(input: Omit<Extract<ActionInput, { kind: 'kh.act' }>, 'kind'>): Promise<void> {
    await this.queue({ kind: 'kh.act', ...input });
    this.events.emit('knowledge', { itemIds: input.itemId ? [input.itemId] : null });
  }

  /** A change that needs the server's answer (sharing, comments). */
  khSend<T>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    return this.serverAction(() => this.api.knowledge<T>(method, path, body));
  }

  khRefused() {
    return this.store.work.refusedKnowledge();
  }
  /** Keeps refused text as a new note of your own, or lets it go. */
  async khSettle(id: string, keep: 'note' | 'retry' | 'discard'): Promise<void> {
    const r = (await this.khRefused()).find((x) => x.id === id);
    if (!r) return;
    if (keep === 'retry') {
      await this.store.work.retryAction(id);
      this.events.emit('knowledge', { itemIds: null });
      return;
    }
    if (keep === 'note') {
      const b = r.input.body as { title?: string; content: unknown };
      const old = r.input.itemId
        ? await this.khCached<{ title?: string }>(`/v1/knowledge/items/${r.input.itemId}`)
        : undefined;
      const itemId = newKhId();
      const title = `${b.title ?? old?.title ?? 'Untitled'} (my copy)`.slice(0, 200);
      await this.khAct({
        method: 'PUT',
        path: `/v1/knowledge/items/${itemId}`,
        body: { kind: 'note', title, content: b.content, create: true },
        label: `New note: ${title}`,
        itemId,
      });
    }
    await this.store.work.discardAction(id);
    this.events.emit('knowledge', { itemIds: null });
  }

  khPending(): Promise<Extract<ActionInput, { kind: 'kh.act' }>[]> {
    return this.store.work.pendingKnowledge();
  }

  /**
   * Re-reads the cached Knowledge Hub lists (and the items a live change names), then tells the
   * screens. Items not in the change keep their copy until opened again.
   */
  async refreshKnowledge(itemIds: string[] | null): Promise<void> {
    const keys = (await this.store.settingKeys(KH_PREFIX))
      .map((k) => k.slice(KH_PREFIX.length))
      // Not the text being written here (`draft|...`).
      .filter((k) => k.startsWith('/'));
    const touched = (p: string) => {
      const m = /^\/v1\/knowledge\/items\/([0-9a-f]{24})$/.exec(p);
      return !m || !itemIds || itemIds.includes(m[1]!);
    };
    await Promise.allSettled(keys.filter(touched).map((p) => this.khLoad(p)));
    this.events.emit('knowledge', { itemIds });
  }

  // ------------------------------------------------------------ birthdays and achievements

  /** The cached copy of a celebrations path (shown at once, and offline). */
  async celebrCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(celebrKey(path));
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /** Reads a celebrations path from the server and caches it; offline it keeps the cached copy. */
  async celebrLoad<T>(path: string): Promise<T | undefined> {
    if (this.online) {
      try {
        const value = await this.api.celebrations<T>('GET', path);
        await this.store.setSetting(celebrKey(path), JSON.stringify(value));
      } catch (err) {
        if (err instanceof TransportError && (err.code === 'NOT_FOUND' || err.code === 'FORBIDDEN'))
          await this.store.deleteSetting(celebrKey(path));
      }
    }
    return this.celebrCached<T>(path);
  }

  /** Queues a wish, reaction, reminder or achievement change; it sends in order when possible. */
  async celebrAct(input: Omit<Extract<ActionInput, { kind: 'celebrations.act' }>, 'kind'>) {
    await this.queue({ kind: 'celebrations.act', ...input });
    this.events.emit('celebration', { scope: null, userId: null });
  }

  celebrPending(): Promise<Extract<ActionInput, { kind: 'celebrations.act' }>[]> {
    return this.store.work.pendingCelebrations();
  }

  /**
   * Re-reads the cached celebrations paths (all after a send or reconnect; else the ones a live
   * change touches), then tells the screens.
   */
  async refreshCelebrations(scope: string | null, userId: string | null): Promise<void> {
    const keys = (await this.store.settingKeys(CELEBR_PREFIX)).map((k) =>
      k.slice(CELEBR_PREFIX.length),
    );
    const touched = (p: string) =>
      !scope ||
      (scope === 'achievements'
        ? p.includes('/achievements')
        : scope === 'policy' || scope === 'prefs'
          ? true
          : !p.includes('/achievements') || (!!userId && p.includes(userId)));
    await Promise.allSettled(keys.filter(touched).map((p) => this.celebrLoad(p)));
    this.events.emit('celebration', { scope, userId });
  }

  // ------------------------------------------------------------ My Calendar

  /** The cached copy of a My Calendar path (shown at once, and offline). */
  async calendyCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(`${CALENDY_PREFIX}${path}`);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /** Reads a My Calendar path from the server and caches it; offline it keeps the cached copy. */
  async calendyLoad<T>(path: string): Promise<T | undefined> {
    if (this.online) {
      const value = await this.api.calendy<T>('GET', path).catch(() => undefined);
      if (value) await this.store.setSetting(`${CALENDY_PREFIX}${path}`, JSON.stringify(value));
    }
    return this.calendyCached<T>(path);
  }

  /** A read or change that needs the server now, with its answer (shared events, uploads). */
  calendyNow<T>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    return this.serverAction(() => this.api.calendy<T>(method, path, body));
  }

  calendyUpload(name: string, mimeType: string, localUri: string): Promise<CalendyFile> {
    return this.serverAction(() => this.api.calendyUpload(name, mimeType, localUri));
  }

  calendyFile(fileId: string) {
    return this.serverAction(() => this.api.calendyFile(fileId));
  }

  /** The shared events last seen on the calendar: one copy, whatever month it was. */
  async worldFeed<T>(path?: string): Promise<T | undefined> {
    if (path && this.online) {
      const value = await this.api.calendy<T>('GET', path).catch(() => undefined);
      if (value) await this.store.setSetting('calendar-world', JSON.stringify(value));
    }
    const raw = await this.store.getSetting('calendar-world');
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /** Queues a change; it shows at once and sends in order when possible. */
  async calendyAct(input: Omit<Extract<ActionInput, { kind: 'calendy.act' }>, 'kind'>) {
    await this.queue({ kind: 'calendy.act', ...input });
    this.events.emit('calendy', null);
  }

  calendyPending(): Promise<Extract<ActionInput, { kind: 'calendy.act' }>[]> {
    return this.store.work.pendingCalendy();
  }

  /** Re-reads the cached paths (after a send, a live change or a reconnect), then tells screens. */
  async refreshCalendy(): Promise<void> {
    const keys = await this.store.settingKeys(CALENDY_PREFIX);
    await Promise.allSettled(keys.map((k) => this.calendyLoad(k.slice(CALENDY_PREFIX.length))));
    this.events.emit('calendy', null);
    this.events.emit('calendyWorld', null);
  }

  // ── My Journey (docs/my-journey.md) ──

  async journeyCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(`${JOURNEY_PREFIX}${path}`);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  /** Reads the state from the server and keeps it; offline the kept copy stays. */
  async journeyLoad<T>(path: string): Promise<T | undefined> {
    if (this.online) {
      const value = await this.api.journey<T>('GET', path).catch(() => undefined);
      if (value) await this.store.setSetting(`${JOURNEY_PREFIX}${path}`, JSON.stringify(value));
    }
    return this.journeyCached<T>(path);
  }

  /** A read or change that needs the server's answer (sharing, focus timer, reports, files). */
  journeyNow<T>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    return this.serverAction(() => this.api.journey<T>(method, path, body));
  }

  journeyUpload(name: string, mimeType: string, localUri: string): Promise<JourneyFile> {
    return this.serverAction(() => this.api.journeyUpload(name, mimeType, localUri));
  }

  journeySource(path: string) {
    return this.serverAction(() => this.api.journeySource(path));
  }

  /** Makes a change here at once and sends it when there is a connection. */
  async journeyAct(input: Omit<Extract<ActionInput, { kind: 'journey.act' }>, 'kind'>) {
    await this.queue({ kind: 'journey.act', ...input });
    this.events.emit('journey', null);
  }

  journeyPending(): Promise<Extract<ActionInput, { kind: 'journey.act' }>[]> {
    return this.store.work.pendingJourney();
  }

  /** Several reasons at once (a send and its live event) make one read. */
  refreshJourney(): Promise<void> {
    this.journeyRead ??= (async () => {
      await new Promise((r) => setTimeout(r, 120));
      this.journeyRead = null;
      const keys = await this.store.settingKeys(JOURNEY_PREFIX);
      await Promise.allSettled(keys.map((k) => this.journeyLoad(k.slice(JOURNEY_PREFIX.length))));
      this.events.emit('journey', null);
    })();
    return this.journeyRead;
  }
  private journeyRead: Promise<void> | null = null;

  /** True when this workspace is SampConnect Network (a personal account, or the linked space). */
  get inNetwork(): boolean {
    return isNetworkTenant(this.session.current);
  }

  /** The cached copy of a network list or profile (shown at once, and offline). */
  async netCached<T>(path: string): Promise<T | undefined> {
    const raw = await this.store.getSetting(netKey(path));
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  private readonly netLoads = new Map<string, { run: Promise<void>; next?: Promise<void> }>();

  /**
   * Reads a network path from the server and caches it; offline (or refused) it keeps the
   * cached copy. Returns what is cached afterwards.
   */
  async netLoad<T>(path: string): Promise<T | undefined> {
    // Every card asks for the settings: one request for all, and one more when somebody asked
    // while it was on its way.
    const now = this.netLoads.get(path);
    if (now) await (now.next ??= now.run.then(() => this.netFetch(path)));
    else await this.netFetch(path);
    return this.netCached<T>(path);
  }

  private netFetch(path: string): Promise<void> {
    const run = this.netFetchNow(path).finally(() => this.netLoads.delete(path));
    this.netLoads.set(path, { run });
    return run;
  }

  private async netFetchNow(path: string): Promise<void> {
    if (this.online) {
      try {
        const sentAt = Date.now();
        const value = await this.api.network<unknown>('GET', path);
        // The status feed carries the server clock: countdowns use it (lib/server-clock.ts).
        const serverTime = (value as { serverTime?: unknown } | null)?.serverTime;
        if (typeof serverTime === 'string') noteServerTime(serverTime, sentAt, Date.now());
        await this.store.setSetting(netKey(path), JSON.stringify(value));
      } catch (err) {
        if (err instanceof TransportError && err.code === 'NOT_FOUND')
          await this.store.deleteSetting(netKey(path));
      }
    }
  }

  /** Search needs the server (people choose who can find them); it is not cached. */
  netSearch<T>(q: string): Promise<T> {
    return this.serverAction(() =>
      this.api.network<T>('GET', `/v1/network/search?q=${encodeURIComponent(q.trim())}`),
    );
  }

  /** People search with filters (docs/discovery.md): needs the server, not cached. */
  netDiscover<T>(query: string): Promise<T> {
    return this.serverAction(() => this.api.network<T>('GET', `/v1/network/discover?${query}`));
  }

  /** Everybody in the Network, page by page (docs/discovery.md → Everyone). */
  netPeople<T>(query: string): Promise<T> {
    return this.serverAction(() => this.api.network<T>('GET', `/v1/connect/people?${query}`));
  }

  /** A further page of a Network list (not kept offline). */
  netPage<T>(path: string): Promise<T> {
    return this.serverAction(() => this.api.network<T>('GET', path));
  }

  /**
   * One Network change with its answer: a refusal keeps its reason (docs/network.md → Asking to
   * connect). Without a connection it waits in the queue like every other change: 'queued'.
   */
  async netSend(
    input: Omit<Extract<ActionInput, { kind: 'net.act' }>, 'kind'>,
  ): Promise<'sent' | 'queued'> {
    if (this.online) {
      try {
        await this.api.network(input.method, input.path, input.body);
        void this.refreshNetwork(input.scopes);
        return 'sent';
      } catch (err) {
        if (!(err instanceof TransportError)) throw err;
        if (err.isAuth) void this.handleAuthError(err);
        // The server may have it already: the queue sends the same clientActionId again.
        if (err.kind !== 'network') throw err;
      }
    }
    await this.netAct(input);
    return 'queued';
  }

  profilePreview(as: 'public' | 'member' | 'connection') {
    return this.serverAction(() => this.api.profilePreview!(as));
  }

  /** The People search bar's suggestions as you type (docs/discovery.md → Search bar). */
  netTypeahead<T>(q: string): Promise<T> {
    return this.serverAction(() =>
      this.api.network<T>(
        'GET',
        `/v1/network/discover/typeahead?q=${encodeURIComponent(q.trim())}`,
      ),
    );
  }

  /**
   * A network change whose answer the screen needs right away (an invite link to share, a new
   * personal link). Online only; everything else goes through netAct.
   */
  netNow<T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
    return this.serverAction(() => this.api.network<T>(method, path, body));
  }

  /**
   * Queues a network change and sends it when possible, in the order made. Every device and
   * the other person see it through `network:changed` once it lands.
   */
  async netAct(input: Omit<Extract<ActionInput, { kind: 'net.act' }>, 'kind'>): Promise<void> {
    await this.queue({ kind: 'net.act', ...input });
    this.events.emit('network', { scope: null });
  }

  // ------------------------------------------------- Archived Chats, Favourites, Personal Space

  /** Archive or restore chats for you only (offline-safe; others are not told). */
  setMyArchived(ids: readonly string[], archived: boolean): Promise<void> {
    return this.setFlag(ids, 'archive', archived);
  }

  /** Adds chats to or removes them from your Favourites (offline-safe). */
  setMyFavourite(ids: readonly string[], favourite: boolean): Promise<void> {
    return this.setFlag(ids, 'favourite', favourite);
  }

  /** Pins chats to the top of your list, or unpins them (offline-safe, up to 5). */
  setMyPinned(ids: readonly string[], pinned: boolean): Promise<void> {
    return this.setFlag(ids, 'pin', pinned);
  }

  private async setFlag(
    ids: readonly string[],
    flag: 'archive' | 'favourite' | 'pin',
    on: boolean,
  ) {
    if (this.session.state === 'demo') return this.store.applyFlagLocally(ids, flag, on);
    await this.store.setFlagLocally(ids, flag, on);
    await this.flushFlags();
  }

  private flushFlags(): Promise<void> {
    const run = (this.flagsRun ?? Promise.resolve()).then(() => this.sendFlags());
    const tracked = run.finally(() => {
      if (this.flagsRun === tracked) this.flagsRun = null;
    });
    this.flagsRun = tracked;
    return tracked;
  }

  private async sendFlags(): Promise<void> {
    if (!this.online) return;
    const groups = new Map<
      string,
      { flag: 'archive' | 'favourite' | 'pin'; on: boolean; ids: string[] }
    >();
    for (const p of await this.store.pendingFlags()) {
      const key = `${p.flag}:${p.on}`;
      const g = groups.get(key) ?? { flag: p.flag, on: p.on, ids: [] };
      g.ids.push(p.conversationId);
      groups.set(key, g);
    }
    for (const g of groups.values()) {
      const batch = g.flag === 'pin' ? MAX_PINNED_CHATS : MAX_ARCHIVE_BATCH;
      for (let at = 0; at < g.ids.length; at += batch) {
        const ids = g.ids.slice(at, at + batch);
        try {
          const res = await this.api.chatSpaces<{
            conversations: Parameters<LocalStore['upsertConversations']>[0];
          }>(
            'POST',
            g.flag === 'archive'
              ? '/v1/conversations/my-archive'
              : g.flag === 'pin'
                ? '/v1/conversations/my-pins'
                : '/v1/conversations/my-favourites',
            g.flag === 'archive'
              ? { conversationIds: ids, archived: g.on }
              : g.flag === 'pin'
                ? { conversationIds: ids, pinned: g.on }
                : { conversationIds: ids, favourite: g.on },
          );
          await this.store.upsertConversations(res.conversations);
        } catch (err) {
          if (!(err instanceof TransportError) || err.kind === 'network') return;
          if (err.isAuth) return void this.handleAuthError(err);
          if (err.retryable) return;
          // Refused for good (left the chat...): the server's state shows again.
          this.events.emit('actionRefused', { kind: 'chat.act', reason: err.message });
        }
        for (const id of ids) await this.store.settleFlag(id, g.flag, g.on);
      }
    }
  }

  /**
   * Your own view of a chat (docs/messaging.md → Your chat list): mark unread, hide until the
   * next message, your own name for it, your own section. Shows at once, works offline.
   */
  async setChatView(conversationId: string, patch: SetMyChatViewRequest): Promise<void> {
    const now = new Date().toISOString();
    const local: LocalChatView = {};
    if (patch.markedUnread !== undefined) local.myMarkedUnreadAt = patch.markedUnread ? now : null;
    // Mark as read also clears a "Mark as unread" on a message (docs/read-unread.md).
    if (patch.markedUnread === false && patch.unreadFrom === undefined) local.myUnreadFrom = null;
    if (patch.unreadFrom !== undefined) local.myUnreadFrom = patch.unreadFrom || null;
    if (patch.hidden !== undefined) local.myHiddenAt = patch.hidden ? now : null;
    if (patch.nickname !== undefined) local.myNickname = patch.nickname?.trim() || null;
    if (patch.section !== undefined) local.mySection = patch.section?.trim() || null;
    await this.store.setChatViewLocally(conversationId, local);
    if (this.session.state === 'demo') return;
    await this.queue({
      kind: 'chat.act',
      method: 'PUT',
      path: `/v1/conversations/${conversationId}/my-view`,
      body: patch,
      label: 'Chat list change',
      conversationId,
    });
  }

  /** Chat settings: "Keep chats archived" (default) and the filter chips (hidden by default). */
  async getChatPrefs(): Promise<ChatPrefs> {
    const raw = await this.store.getSetting(CHAT_PREFS_KEY);
    return { ...DEFAULT_CHAT_PREFS, ...(raw ? (JSON.parse(raw) as ChatPrefs) : {}) };
  }

  async setChatPrefs(prefs: ChatPrefs): Promise<void> {
    await this.store.setSetting(CHAT_PREFS_KEY, JSON.stringify(prefs));
    this.events.emit('chatSpaces', { area: 'prefs' });
    if (this.session.state === 'demo') return;
    await this.queue({
      kind: 'chat.act',
      method: 'PUT',
      path: '/v1/me/chat-prefs',
      body: prefs,
      label: 'Chat settings',
    });
  }

  private async refreshChatPrefs(): Promise<void> {
    await this.refreshFrom(async () => {
      if (await this.chatActsPending('/v1/me/chat-prefs')) return;
      const p = await this.api.chatSpaces<ChatPrefs>('GET', '/v1/me/chat-prefs');
      await this.store.setSetting(CHAT_PREFS_KEY, JSON.stringify(p));
    });
    this.events.emit('chatSpaces', { area: 'prefs' });
  }

  private refreshChatSpaces(): Promise<void> {
    // Never holds up a resume: the cached copies stay until the next try.
    return Promise.all([this.refreshChatPrefs(), this.refreshReminders()]).then(
      () => undefined,
      () => undefined,
    );
  }

  /** Your reminders still to come (cached; includes ones set offline). */
  async reminders(): Promise<Reminder[]> {
    const raw = await this.store.getSetting(REMINDERS_KEY);
    return raw ? (JSON.parse(raw) as Reminder[]) : [];
  }

  private async saveReminders(list: Reminder[]): Promise<void> {
    list.sort((a, b) => a.remindAt.localeCompare(b.remindAt));
    await this.store.setSetting(REMINDERS_KEY, JSON.stringify(list));
    this.events.emit('chatSpaces', { area: 'reminders' });
  }

  private async refreshReminders(): Promise<void> {
    await this.refreshFrom(async () => {
      // Changes made here still on their way stay as shown until they land.
      if (await this.chatActsPending('/v1/reminders')) return;
      const { items } = await this.api.chatSpaces<{ items: Reminder[] }>(
        'GET',
        '/v1/reminders?status=scheduled',
      );
      await this.saveReminders(items);
    });
  }

  private async chatActsPending(prefix: string): Promise<boolean> {
    return (await this.store.work.pendingChatActs()).some((a) => a.path.startsWith(prefix));
  }

  /** "Remind me" on a message (it is delivered in your Personal Space and notifies you). */
  async createReminder(input: {
    message: LocalMessage;
    remindAt: Date;
    note?: string | null;
  }): Promise<void> {
    const { message } = input;
    if (!message.messageId) throw new Error('Wait until the message is sent.');
    const clientReminderId = uuidv7();
    const now = new Date().toISOString();
    const local: Reminder = {
      reminderId: `local:${clientReminderId}`,
      clientReminderId,
      messageId: message.messageId,
      conversationId: message.conversationId,
      remindAt: input.remindAt.toISOString(),
      note: input.note ?? null,
      preview:
        message.text.slice(0, 140) ||
        (message.attachments.length
          ? `${message.attachments.length} attachment${message.attachments.length > 1 ? 's' : ''}`
          : 'Message'),
      status: 'scheduled',
      firedAt: null,
      cardMessageId: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.queue({
      kind: 'chat.act',
      method: 'POST',
      path: '/v1/reminders',
      body: {
        clientReminderId,
        messageId: message.messageId,
        remindAt: local.remindAt,
        note: local.note,
      },
      label: 'Reminder',
      conversationId: message.conversationId,
    });
    await this.saveReminders([...(await this.reminders()), local]);
  }

  async cancelReminder(reminderId: string): Promise<void> {
    await this.saveReminders((await this.reminders()).filter((r) => r.reminderId !== reminderId));
    await this.queue({
      kind: 'chat.act',
      method: 'DELETE',
      path: `/v1/reminders/${reminderId}`,
      label: 'Cancelling the reminder',
    });
  }

  /** Moves a reminder (or snoozes one that went off). */
  async moveReminder(reminderId: string, remindAt: Date): Promise<void> {
    const at = remindAt.toISOString();
    const list = await this.reminders();
    const found = list.find((r) => r.reminderId === reminderId);
    await this.saveReminders(
      found
        ? list.map((r) =>
            r.reminderId === reminderId ? { ...r, remindAt: at, status: 'scheduled' as const } : r,
          )
        : list,
    );
    await this.queue({
      kind: 'chat.act',
      method: 'PATCH',
      path: `/v1/reminders/${reminderId}`,
      body: { remindAt: at },
      label: 'Snooze',
    });
  }

  /** Labels on a message in your Personal Space (shown at once, sent when online). */
  async setLabels(message: LocalMessage, labels: string[]): Promise<void> {
    if (!message.messageId) throw new Error('Wait until the message is sent.');
    const clean = normalizeLabels(labels);
    await this.store.patchMessageMetadata(message.messageId, { labels: clean });
    await this.queue({
      kind: 'chat.act',
      method: 'PUT',
      path: `/v1/messages/${message.messageId}/labels`,
      body: { labels: clean },
      label: 'Labels',
      conversationId: message.conversationId,
    });
  }

  /** Saved items in My Personal Space by type, label or text (cached for offline). */
  async personalItems(query: {
    filter?: PersonalFilter;
    q?: string;
    label?: string;
    order?: 'newest' | 'oldest';
  }): Promise<PersonalItemsPage> {
    const qs = new URLSearchParams();
    if (query.filter && query.filter !== 'all') qs.set('filter', query.filter);
    if (query.q?.trim()) qs.set('q', query.q.trim());
    if (query.label) qs.set('label', query.label);
    if (query.order === 'oldest') qs.set('order', 'oldest');
    qs.set('limit', '100');
    const path = `/v1/personal-space/items?${qs.toString()}`;
    const key = `chat.items:${path}`;
    if (this.online) {
      try {
        const page = await this.api.chatSpaces<PersonalItemsPage>('GET', path);
        await this.store.setSetting(key, JSON.stringify(page));
        return page;
      } catch (err) {
        if (err instanceof TransportError && err.isAuth) void this.handleAuthError(err);
      }
    }
    const raw = await this.store.getSetting(key);
    if (raw) return JSON.parse(raw) as PersonalItemsPage;
    throw new Error('Saved items load when you are online.');
  }

  /** Message text in your archived chats (needs the server; names are searched on the phone). */
  archivedSearch(q: string): Promise<MessageHit[]> {
    return this.serverAction(async () => {
      const r = await this.api.chatSpaces<SearchResponse>(
        'GET',
        `/v1/conversations/my-archive/search?q=${encodeURIComponent(q.trim())}`,
      );
      return r.messages.items;
    });
  }

  private async runChatAct(i: Extract<ActionInput, { kind: 'chat.act' }>): Promise<void> {
    let path = i.path;
    // A reminder set offline and then changed: use the id the server gave it.
    const local = /\/v1\/reminders\/local:([^/?]+)/.exec(path);
    if (local) {
      const r = (await this.reminders()).find((x) => x.clientReminderId === local[1]);
      if (!r || r.reminderId.startsWith('local:')) {
        if (i.method === 'DELETE') return; // never reached the server
        throw new TransportError('That reminder was not set.', 'api', 'NOT_FOUND');
      }
      path = path.replace(`local:${local[1]}`, r.reminderId);
    }
    const res = await this.api.chatSpaces(i.method, path, i.body);
    if (/\/my-view$/.test(path) && res && typeof res === 'object' && 'conversationId' in res)
      await this.store.upsertConversations([res as Conversation]);
    if (i.method === 'POST' && path === '/v1/reminders' && res && typeof res === 'object') {
      const saved = res as Reminder;
      const list = await this.reminders();
      const has = list.some((r) => r.clientReminderId === saved.clientReminderId);
      // Cancelled here before it reached the server: cancel it there too.
      if (!has && saved.status === 'scheduled')
        await this.api.chatSpaces('DELETE', `/v1/reminders/${saved.reminderId}`);
      else
        await this.saveReminders(
          list.map((r) => (r.clientReminderId === saved.clientReminderId ? saved : r)),
        );
    }
  }

  /** Network changes made here that have not reached the server yet. */
  netPending(): Promise<Extract<ActionInput, { kind: 'net.act' }>[]> {
    return this.store.work.pendingNetwork();
  }

  /**
   * Re-reads the cached network paths of these scopes (all of them after a reconnect), then
   * tells the screens. `scope` is what the server said changed.
   */
  async refreshNetwork(
    scopes: readonly NetworkScope[] = NETWORK_SCOPES,
    scope: NetworkScope | null = null,
  ): Promise<void> {
    // Posts and insights also show in the work space (they belong to the linked network profile).
    const here = this.inNetwork ? scopes : scopes.filter((s) => s === 'posts' || s === 'insights');
    if (!here.length) return;
    const keys = await this.store.settingKeys(NET_PREFIX);
    await Promise.allSettled(
      keys
        .map((k) => k.slice(NET_PREFIX.length))
        .filter((p) => pathInScopes(p, here))
        .map((p) => this.netLoad(p)),
    );
    // Screens re-read the cache (and load what they show that was never cached).
    this.events.emit('network', { scope });
  }

  // ------------------------------------------------------------ administration (owners, admins)

  /** Everyone in the organization with role and status (fresh from the server). */
  listMembers(): Promise<DirectoryUser[]> {
    return this.serverAction(() => this.api.listUsers());
  }

  adminOverview(): Promise<AdminOverview> {
    return this.serverAction(() => this.api.adminOverview());
  }

  auditLog(q: AuditQuery): Promise<AuditPage> {
    return this.serverAction(() => this.api.auditLog(q));
  }

  /** Adds a member; the organization's user places can refuse it (409 with the reason). */
  inviteMember(req: InviteMemberRequest): Promise<InvitedMember> {
    return this.serverAction(async () => {
      const u = await this.api.inviteMember(req);
      this.events.emit('members', u);
      void this.runSync();
      return u;
    });
  }

  /** People who were invited and haven't activated their account (docs/email.md). */
  invitations() {
    return this.serverAction(() => this.api.invitations());
  }

  invitationAction(userId: string, action: 'resend' | 'revoke') {
    return this.serverAction(async () => {
      const r = await this.api.invitationAction(userId, action);
      void this.runSync();
      return r;
    });
  }

  resetMemberMfa(userId: string): Promise<void> {
    return this.serverAction(() => this.api.resetMemberMfa(userId));
  }

  resetMemberPassword(userId: string, temporaryPassword: string) {
    return this.serverAction(() => this.api.resetMemberPassword(userId, temporaryPassword));
  }

  /**
   * Your own sign-in security (/v1/auth/*): two-step status and setup, recovery codes, sign-in
   * history, signing out other devices, and the owner's sign-in rules. Online only.
   */
  mfa<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
    return this.serverAction(() => this.api.mfa<T>(method, path, body));
  }

  changePassword(currentPassword: string, newPassword: string) {
    return this.serverAction(() => this.api.changePassword(currentPassword, newPassword));
  }

  listAllDevices(): Promise<DeviceSession[]> {
    return this.serverAction(() => this.api.listAllDevices());
  }

  /** Sign any device out (admins); the server checks. */
  revokeAnyDevice(sessionId: string): Promise<void> {
    return this.serverAction(() => this.api.revokeDevice(sessionId));
  }

  // ------------------------------------------------------------ white-label branding

  getBranding(): Promise<BrandingView> {
    return this.serverAction(() => this.api.getBranding());
  }

  /** Owners only; the server checks. Emits `branding` so the theme updates at once. */
  saveBranding(input: BrandingInput): Promise<BrandingView> {
    return this.serverAction(async () => {
      const v = await this.api.saveBranding(input);
      this.events.emit('branding', v);
      return v;
    });
  }

  // ------------------------------------------------------------ private AI assistant
  // Kept on the server and optional: failures stay in the screen that asked (docs/ai.md).

  aiStatus(): Promise<AiStatus> {
    return this.serverAction(() => this.api.aiStatus());
  }

  setAiEnabled(enabled: boolean): Promise<AiStatus> {
    return this.serverAction(() => this.api.setAiEnabled(enabled));
  }

  aiSummarize(conversationId: string, range: SummaryRange): Promise<AiSummary> {
    return this.serverAction(() => this.api.aiSummarize(conversationId, range));
  }

  aiSummarizeMeeting(meetingId: string): Promise<AiMeetingSummary> {
    return this.serverAction(() => this.api.aiSummarizeMeeting(meetingId));
  }

  aiReplies(conversationId: string): Promise<AiSuggestedReplies> {
    return this.serverAction(() => this.api.aiReplies(conversationId));
  }

  aiSearch(req: AiSearchRequest): Promise<AiSearchResponse> {
    return this.serverAction(() => this.api.aiSearch(req));
  }

  aiAsk(req: AiAskRequest): Promise<AiAskResponse> {
    return this.serverAction(() => this.api.aiAsk(req));
  }

  aiTranslate(messageId: string, targetLanguage: string): Promise<AiTranslation> {
    return this.serverAction(() => this.api.aiTranslate(messageId, targetLanguage));
  }

  aiDigest(req: AiDigestRequest): Promise<AiDigest> {
    return this.serverAction(() => this.api.aiDigest(req));
  }

  /**
   * Share AI text in a conversation: the server drafts it, and it is sent only when the person
   * confirms (sensitive drafts need `acknowledgeRisk`). The message arrives through sync.
   */
  aiPropose(conversationId: string, text: string): Promise<AiProposal> {
    return this.serverAction(() => this.api.aiPropose(conversationId, text));
  }

  aiConfirm(proposalId: string, req: ConfirmAiProposalRequest): Promise<AiProposal> {
    return this.serverAction(async () => {
      const p = await this.api.aiConfirm(proposalId, req);
      void this.runSync();
      return p;
    });
  }

  aiDismiss(proposalId: string): Promise<AiProposal> {
    return this.serverAction(() => this.api.aiDismiss(proposalId));
  }

  aiTranscript(attachmentId: string, queue = false): Promise<AiTranscript> {
    return this.serverAction(() => this.api.aiTranscript(attachmentId, queue));
  }

  /** Forwarding out of a private channel or group on or off (owners and moderators). */
  setForwarding(conversationId: string, allowed: boolean): Promise<void> {
    return this.serverAction(async () => {
      await this.store.upsertConversations([await this.api.setForwarding(conversationId, allowed)]);
    });
  }

  /**
   * The chat picture everyone in the conversation sees (issue #142). With a file, uploads it to
   * the conversation first; with only `adjust`, keeps the current picture and updates its
   * edits; null removes it. Needs a connection, like other settings changes.
   */
  setChatBackground(
    conversationId: string,
    change:
      | {
          file: { uri: string; sizeBytes: number; width: number; height: number };
          adjust: ChatBackgroundAdjust;
        }
      | { attachmentId: string; adjust: ChatBackgroundAdjust }
      | null,
  ): Promise<void> {
    return this.serverAction(async () => {
      let body: { attachmentId: string; adjust: ChatBackgroundAdjust } | null = null;
      if (change && 'file' in change) {
        const a = await this.api.uploadFile(
          {
            conversationId,
            fileName: 'chat-background.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: change.file.sizeBytes,
            width: change.file.width,
            height: change.file.height,
          },
          change.file.uri,
        );
        body = { attachmentId: a.attachmentId, adjust: change.adjust };
      } else if (change) body = change;
      await this.store.upsertConversations([
        await this.api.setConversationBackground(conversationId, body),
      ]);
    });
  }

  // ---------------------------------------------------------------- group chats (docs/groups.md)

  private groupCall(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) {
    return this.serverAction(async () => {
      const c = await this.api.groups<Conversation>(method, path, body);
      if (c && typeof c === 'object' && 'conversationId' in c)
        await this.store.upsertConversations([c]);
      return c;
    });
  }

  /** A photo/picture (data URL) or an emoji on a colour as the group icon; null removes it. */
  setGroupIcon(conversationId: string, icon: SetGroupIconRequest | null): Promise<Conversation> {
    const path = `/v1/conversations/${encodeURIComponent(conversationId)}/icon`;
    return icon ? this.groupCall('PUT', path, icon) : this.groupCall('DELETE', path);
  }

  /** Who may edit info, add people and send messages (group admins). */
  setGroupSettings(conversationId: string, settings: Partial<GroupSettings>) {
    return this.groupCall(
      'PUT',
      `/v1/conversations/${encodeURIComponent(conversationId)}/group-settings`,
      settings,
    );
  }

  /** Make someone a group admin, or dismiss them. */
  setGroupAdmin(conversationId: string, userId: string, admin: boolean) {
    return this.groupCall(
      'PUT',
      `/v1/conversations/${encodeURIComponent(conversationId)}/members/${encodeURIComponent(userId)}/role`,
      { role: admin ? 'moderator' : 'member' },
    );
  }

  /** Create (or with `reset`, replace) the invite link. */
  createGroupInvite(conversationId: string, reset = false) {
    return this.groupCall(
      'POST',
      `/v1/conversations/${encodeURIComponent(conversationId)}/invite`,
      {
        reset,
      },
    );
  }

  revokeGroupInvite(conversationId: string) {
    return this.groupCall(
      'DELETE',
      `/v1/conversations/${encodeURIComponent(conversationId)}/invite`,
    );
  }

  previewGroupInvite(code: string): Promise<GroupInvitePreview> {
    return this.serverAction(() =>
      this.api.groups<GroupInvitePreview>('GET', `/v1/group-invites/${encodeURIComponent(code)}`),
    );
  }

  joinGroupInvite(code: string) {
    return this.groupCall('POST', `/v1/group-invites/${encodeURIComponent(code)}/join`);
  }

  /** Message info: who has seen your message and when. */
  messageSeenBy(messageId: string): Promise<MessageSeenBy> {
    return this.serverAction(() =>
      this.api.groups<MessageSeenBy>('GET', `/v1/messages/${encodeURIComponent(messageId)}/seen`),
    );
  }

  /** Everyone who reacted to a message, per emoji (docs/messaging.md → Reactions). */
  messageReactors(messageId: string): Promise<MessageReactors> {
    return this.serverAction(() =>
      this.api.groups<MessageReactors>(
        'GET',
        `/v1/messages/${encodeURIComponent(messageId)}/reactions`,
      ),
    );
  }

  /** Announcement channel on or off (channel owners and moderators). */
  setPostingPolicy(conversationId: string, policy: PostingPolicy): Promise<void> {
    return this.serverAction(async () => {
      await this.store.upsertConversations([
        await this.api.setPostingPolicy(conversationId, policy),
      ]);
    });
  }

  /** Administration → SampConnect Network: the policy view, with `canModerate` for operators. */
  networkAdmin(): Promise<NetworkAdminView> {
    return this.serverAction(() => this.api.networkAdmin());
  }

  /** Platform operators: review reports and suspensions. Each action needs the server. */
  moderationQueue(status: ReportStatus): Promise<ModerationQueue> {
    return this.serverAction(() => this.api.moderationQueue(status));
  }

  moderationAct(reportId: string, action: ModerationActionKind, note: string) {
    return this.serverAction(() =>
      this.api.moderationAct(reportId, { clientActionId: uuidv7(), action, note }),
    );
  }

  /** Console Admin area: needs the server (idempotent where it matters), never queued. */
  platform<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    return this.serverAction(() => this.api.platformRequest<T>(method, path, body));
  }

  /** Maintenance and announcements (docs/maintenance.md). */
  systemNotices() {
    return this.api.systemNotices();
  }
  dismissAnnouncement(id: string) {
    return this.api.dismissAnnouncement(id);
  }

  /** Platform safety (docs/safety.md): standing, reports and appeals. Needs the server. */
  safety<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    return this.serverAction(() => this.api.safetyRequest<T>(method, path, body));
  }

  /** Threat protection (docs/security.md): links to open, own incidents, decisions. */
  security<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    return this.serverAction(() => this.api.securityRequest<T>(method, path, body));
  }

  /** The gate refused a queued message: explain it, and send it when the person says it is fine. */
  private async refusedBySecurity(clientId: string, details: unknown): Promise<void> {
    const notice = securityNoticeOf(details);
    if (!notice) return;
    if (!notice.ackToken) return securityGate.show(notice);
    if (!(await securityGate.ask(notice))) return;
    await this.api.securityRequest('POST', '/v1/security/acknowledge', { token: notice.ackToken });
    await this.retry(clientId);
  }

  /** Security & Compliance: needs the server, never queued (holds and approvals are audited). */
  compliance<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    return this.serverAction(() => this.api.complianceRequest<T>(method, path, body));
  }

  /** Call recordings, transcripts and notes: need the server (files stream from it). */
  callRecords<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    return this.serverAction(() => this.api.callRecordsRequest<T>(method, path, body));
  }

  networkSuspensions(): Promise<NetworkSuspensions> {
    return this.serverAction(() => this.api.networkSuspensions());
  }

  restoreSuspension(kind: 'users' | 'communities', id: string): Promise<void> {
    return this.serverAction(() => this.api.restoreSuspension(kind, id));
  }

  /** Administration, Integrations. All need a connection; secrets never come back. */
  listIntegrations(): Promise<IntegrationView[]> {
    return this.serverAction(() => this.api.listIntegrations());
  }

  saveIntegration(
    id: string,
    enabled: boolean,
    values: IntegrationValues,
  ): Promise<IntegrationView> {
    return this.serverAction(() => this.api.saveIntegration(id, enabled, values));
  }

  testIntegration(id: string, values?: IntegrationValues): Promise<IntegrationTestResult> {
    return this.serverAction(() => this.api.testIntegration(id, values));
  }

  resetIntegration(id: string): Promise<IntegrationView> {
    return this.serverAction(() => this.api.resetIntegration(id));
  }

  // ---------- call history ("Calls") ----------

  /** Your call log from the server. The first page of "All" is kept for offline viewing. */
  async callLog(filter: CallLogFilter, before?: string): Promise<CallLogPage> {
    const page = await this.serverAction(() => this.api.callLog({ filter, before, limit: 40 }));
    if (!before && filter === 'all') {
      await this.store.setSetting(CALL_LOG_CACHE, JSON.stringify(page.items));
    }
    await this.setMissedCalls(page.missedUnseen, false);
    return page;
  }

  /** The call log this phone saw last (offline), or null. */
  async cachedCallLog(): Promise<CallLogEntry[] | null> {
    const raw = await this.store.getSetting(CALL_LOG_CACHE);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as CallLogEntry[];
    } catch {
      return null;
    }
  }

  /** Missed calls since Calls was last opened on any device (the tab badge). */
  async missedCalls(): Promise<number> {
    return Number((await this.store.getSetting(CALL_LOG_MISSED)) ?? 0);
  }

  async refreshMissedCalls(): Promise<void> {
    if (this.serverActionBlocker()) return;
    try {
      const s = await this.api.callLogSummary();
      await this.setMissedCalls(s.missedUnseen);
    } catch {
      // Kept as it was; the next reconnect tries again.
    }
  }

  /** Calls was opened: the badge clears here at once and on every device once online. */
  async markCallsSeen(): Promise<void> {
    await this.setMissedCalls(0);
    if (this.serverActionBlocker()) {
      await this.store.setSetting(CALL_LOG_SEEN_PENDING, '1');
      return;
    }
    try {
      await this.api.callLogSeen();
      await this.store.setSetting(CALL_LOG_SEEN_PENDING, '0');
    } catch {
      await this.store.setSetting(CALL_LOG_SEEN_PENDING, '1');
    }
  }

  /** Takes calls off your own log (everyone else keeps theirs). */
  async removeCalls(callIds: string[]): Promise<void> {
    const s = await this.serverAction(() => this.api.callLogRemove(callIds));
    await this.setMissedCalls(s.missedUnseen);
  }

  /** Empties your call log on every device. */
  async clearCallLog(): Promise<void> {
    await this.serverAction(() => this.api.callLogClear());
    await this.store.setSetting(CALL_LOG_CACHE, '[]');
    await this.setMissedCalls(0);
  }

  private async setMissedCalls(n: number, emit = true): Promise<void> {
    const before = await this.missedCalls();
    await this.store.setSetting(CALL_LOG_MISSED, String(Math.max(0, n)));
    if (emit || before !== n) this.events.emit('callLog', { missedUnseen: n });
  }

  private async serverAction<T>(run: () => Promise<T>): Promise<T> {
    const blocked = this.serverActionBlocker();
    if (blocked) throw new Error(blocked);
    try {
      return await run();
    } catch (err) {
      if (err instanceof TransportError) {
        if (err.isAuth) void this.handleAuthError(err);
        if (isMaintenanceError(err)) throw new Error(err.message);
        if (err.kind === 'network') throw new Error('Could not reach the server. Try again.');
        if (err.code === 'FORBIDDEN') throw new Error('You do not have permission to do that.');
      }
      throw err;
    }
  }

  /** Starts a DM, group or channel and returns its id (an existing DM is reused). */
  createConversation(req: CreateConversationRequest): Promise<string> {
    return this.serverAction(async () => {
      const c = await this.api.createConversation(req);
      // The server adds your open sockets to its room, so live events start at once.
      await this.store.upsertConversations([c]);
      return c.conversationId;
    });
  }

  /**
   * Makes sure a conversation you were just added to elsewhere (a community group) is on the
   * phone before it opens. False when it is not here yet and there is no connection.
   */
  async ensureConversation(conversationId: string): Promise<boolean> {
    if (await this.store.getConversation(conversationId)) return true;
    if (!this.online) return false;
    try {
      await this.store.upsertConversations([await this.api.getConversation(conversationId)]);
      return true;
    } catch {
      return false;
    }
  }

  /** Joins a public channel you could already read. */
  joinChannel(conversationId: string): Promise<void> {
    return this.serverAction(async () => {
      await this.store.upsertConversations([await this.api.joinConversation(conversationId)]);
      void this.resume();
    });
  }

  addMembers(conversationId: string, userIds: readonly string[]): Promise<void> {
    return this.serverAction(async () => {
      await this.store.upsertConversations([await this.api.addMembers(conversationId, userIds)]);
    });
  }

  /** Removes someone, or leaves when it is you (the local copy is then removed). */
  removeMember(conversationId: string, userId: string): Promise<void> {
    return this.serverAction(async () => {
      await this.api.removeMember(conversationId, userId);
      if (userId === this.store.selfUserId) {
        await this.store.purgeConversations([conversationId]);
        void this.resume(); // a public channel comes back as readable, not joined
      } else {
        await this.store.upsertConversations([await this.api.getConversation(conversationId)]);
      }
    });
  }

  setArchived(conversationId: string, archived: boolean): Promise<void> {
    return this.serverAction(async () => {
      await this.store.upsertConversations([await this.api.setArchived(conversationId, archived)]);
    });
  }

  listDevices(): Promise<DeviceSession[]> {
    return this.serverAction(() => this.api.listDevices());
  }

  revokeDevice(sessionId: string): Promise<void> {
    return this.serverAction(() => this.api.revokeDevice(sessionId));
  }

  /**
   * Ends this device session on the server before local data is wiped, so the refresh token
   * and push token stop working. Best effort: offline, the session simply expires.
   */
  async logoutServer(): Promise<void> {
    if (this.session.state !== 'active' || !this._state.networkUp) return;
    await this.calls.hangUpForSignOut();
    try {
      await this.api.logout();
    } catch {
      // already revoked or unreachable
    }
  }

  // ------------------------------------------------------------------------- meetings

  /** The window kept on the phone: the last week and the next eight. */
  static meetingWindow(now = Date.now()): { from: string; to: string } {
    return {
      from: new Date(now - 7 * 86_400_000).toISOString(),
      to: new Date(now + 55 * 86_400_000).toISOString(),
    };
  }

  /** Reloads your meetings for the cached window. One run at a time. */
  refreshMeetings(): Promise<void> {
    if (!this._state.networkUp || this.session.state !== 'active') return Promise.resolve();
    this.meetingsRun ??= (async () => {
      try {
        const { from, to } = ConnectEngine.meetingWindow();
        await this.store.replaceMeetings(from, to, await this.api.listMeetings(from, to));
      } catch (err) {
        if (err instanceof TransportError && err.isAuth) void this.handleAuthError(err);
        // Otherwise keep the cached copy; the next resume tries again.
      } finally {
        this.meetingsRun = null;
      }
    })();
    return this.meetingsRun;
  }

  /** Answers an invitation. Works offline: the answer shows at once and is sent when possible. */
  async rsvp(
    meetingId: string,
    response: Exclude<RsvpResponse, 'pending'>,
    scope: SeriesScope = 'occurrence',
  ): Promise<void> {
    if (this.session.state === 'demo') return this.store.applyLocalRsvp(meetingId, response, scope);
    await this.store.setRsvpLocally(meetingId, response, scope);
    await this.flushRsvps();
  }

  private flushRsvps(): Promise<void> {
    const run = (this.rsvpRun ?? Promise.resolve()).then(() => this.sendRsvps());
    const tracked = run.finally(() => {
      if (this.rsvpRun === tracked) this.rsvpRun = null;
    });
    this.rsvpRun = tracked;
    return tracked;
  }

  private async sendRsvps(): Promise<void> {
    if (!this._state.networkUp || this.session.state !== 'active') return;
    for (const p of await this.store.pendingRsvps()) {
      try {
        await this.store.upsertMeetings([await this.api.rsvp(p.meetingId, p.response, p.scope)]);
        // The other meetings of the series changed on the server too.
        if (p.scope === 'series') {
          await this.store.settleRsvp(p);
          void this.refreshMeetings();
          continue;
        }
      } catch (err) {
        if (!(err instanceof TransportError) || err.kind === 'network') return;
        if (err.isAuth) return void this.handleAuthError(err);
        if (err.retryable) return;
        // Refused for good (cancelled, or no longer invited): fall back to the server's copy.
      }
      await this.store.settleRsvp(p);
    }
  }

  /** Schedules a meeting. Needs the server: it creates the meeting chat and invites people. */
  createMeeting(req: CreateMeetingRequest): Promise<Meeting> {
    return this.serverAction(async () => {
      const m = await this.api.createMeeting(req);
      await this.store.upsertMeetings([m]);
      void this.resume(); // a new meeting chat syncs in
      return m;
    });
  }

  /** Organizer only. Moving the time resets everyone's answers. */
  updateMeeting(meetingId: string, req: UpdateMeetingRequest): Promise<Meeting> {
    return this.serverAction(async () => {
      const m = await this.api.updateMeeting(meetingId, req);
      await this.store.upsertMeetings([m]);
      // A series change recreates or edits the other upcoming meetings too.
      if (req.scope === 'series') void this.refreshMeetings();
      return m;
    });
  }

  /** `scope: 'series'` cancels this and every later meeting of a recurring series. */
  cancelMeeting(meetingId: string, scope: SeriesScope = 'occurrence'): Promise<void> {
    return this.serverAction(async () => {
      await this.store.upsertMeetings([await this.api.cancelMeeting(meetingId, scope)]);
      if (scope === 'series') void this.refreshMeetings();
    });
  }

  /** Slots where everyone is in working hours and free (busy times come without titles). */
  findTimes(req: FindTimesRequest): Promise<FindTimesResponse> {
    return this.serverAction(() => this.api.findTimes(req));
  }

  /**
   * Your working hours: your unsent change, else the copy on this phone, else the server's.
   * Kept on the phone so the screen opens offline; follows changes made on other devices.
   */
  async getWorkingHours(): Promise<MyWorkingHours> {
    const pending = await this.store.work.pendingWorkingHours();
    if (pending) return pending;
    const raw = await this.store.getSetting(HOURS_KEY);
    if (raw) return JSON.parse(raw) as MyWorkingHours;
    return this.serverAction(() => this.refreshWorkingHours());
  }

  /** Saves your working hours. Works offline: shown at once, sent when you reconnect. */
  async setWorkingHours(hours: WorkingHours): Promise<WorkingHours> {
    if (this.session.state === 'demo')
      await this.store.setSetting(HOURS_KEY, JSON.stringify(hours));
    else await this.queue({ kind: 'hours.set', hours });
    this.events.emit('workingHours', hours);
    return hours;
  }

  private async refreshWorkingHours(): Promise<MyWorkingHours> {
    const hours = await this.api.getWorkingHours();
    await this.store.setSetting(HOURS_KEY, JSON.stringify(hours));
    this.events.emit('workingHours', (await this.store.work.pendingWorkingHours()) ?? hours);
    return hours;
  }

  /**
   * Your chat themes: the server's copy on this phone with your unsent changes laid over it (the
   * same reducer the server follows), so conversations look right offline. Null before the first
   * load with no connection.
   */
  async getChatTheme(): Promise<ChatThemeState | null> {
    const raw = await this.store.getSetting(THEME_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<ChatThemeState>) : null;
    const pending = await this.store.work.pendingChatThemeChanges();
    if (!saved && !pending.length) return null;
    const policy: ChatThemePolicy = saved?.policy ?? { defaultThemeId: 'default', allowed: null };
    let s: ChatThemeState = {
      themeId: saved?.themeId ?? null,
      policy,
      effective: saved?.effective ?? policy.defaultThemeId,
      perChat: saved?.perChat ?? {},
      mine: saved?.mine ?? [],
      favourites: saved?.favourites ?? [],
    };
    for (const c of pending) s = applyChatThemeChange(s, c);
    return { ...s, effective: resolveChatThemeChoice(s) };
  }

  /** Picks a chat theme for all chats (null: the organization default). Works offline. */
  async setChatTheme(themeId: ChatThemeChoice | null): Promise<void> {
    await this.changeChatTheme({ op: 'all', themeId });
  }

  /**
   * Any change to your chat themes: all chats, one chat (personal, nobody else sees it), reset,
   * your own themes and favourites. Works offline and follows you to every device.
   */
  async changeChatTheme(change: ChatThemeChange): Promise<void> {
    if (this.session.state === 'demo') {
      const cur = await this.getChatTheme();
      const policy = cur?.policy ?? { defaultThemeId: 'default', allowed: null };
      const next = applyChatThemeChange(
        cur ?? {
          themeId: null,
          policy,
          effective: policy.defaultThemeId,
          perChat: {},
          mine: [],
          favourites: [],
        },
        change,
      );
      await this.store.setSetting(
        THEME_KEY,
        JSON.stringify({ ...next, effective: resolveChatThemeChoice(next) }),
      );
    } else await this.queue({ kind: 'chatTheme.change', change });
    await this.emitChatTheme();
  }

  /** Trinity Theme Studio's library on this phone, with your unsent changes over it. */
  async getZoneThemes(): Promise<ZoneThemeState> {
    const raw = await this.store.getSetting(ZONE_THEMES_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<ZoneThemeState>) : null;
    const pending = await this.store.work.pendingZoneThemeChanges();
    return pending.reduce(applyZoneThemeChange, { ...EMPTY_ZONE_THEME_STATE, ...saved });
  }

  /** Saves or deletes one of your panel themes, or changes favourites. Works offline. */
  async changeZoneThemes(change: ZoneThemeChange): Promise<void> {
    if (this.session.state === 'demo')
      await this.store.setSetting(
        ZONE_THEMES_KEY,
        JSON.stringify(applyZoneThemeChange(await this.getZoneThemes(), change)),
      );
    else await this.queue({ kind: 'zoneTheme.change', change });
    await this.emitZoneThemes();
  }

  private zoneThemesRead: Promise<void> | null = null;
  private zoneThemesChanged = false;

  /**
   * One read at a time. A change that arrives during a read is read again afterwards: the answer
   * on its way may be from before that change.
   */
  private refreshZoneThemes(): Promise<void> {
    this.zoneThemesChanged = true;
    this.zoneThemesRead ??= this.readZoneThemes();
    return this.zoneThemesRead;
  }

  private async readZoneThemes(): Promise<void> {
    try {
      while (this.zoneThemesChanged) {
        this.zoneThemesChanged = false;
        const s = await this.api.getZoneThemes();
        await this.store.setSetting(ZONE_THEMES_KEY, JSON.stringify(s));
        await this.emitZoneThemes();
      }
    } finally {
      this.zoneThemesRead = null;
    }
  }

  private async emitZoneThemes(): Promise<void> {
    this.events.emit('zoneThemes', await this.getZoneThemes());
  }

  /** Uploads a prepared picture for one of your own themes (needs a connection). */
  async uploadChatThemeImage(localUri: string): Promise<ChatThemeImageUpload> {
    return this.serverAction(() => this.api.uploadChatThemeImage(localUri));
  }

  /** The address of a picture in one of your own themes. */
  chatThemeImageUrl(imageId: string): string | null {
    const tenantId = this.session.current?.tenant.tenantId;
    return tenantId ? this.api.mediaUrl(chatThemeImagePath(tenantId, imageId)) : null;
  }

  /** Owners and admins: the organization default and which themes people may choose. */
  async setChatThemePolicy(policy: ChatThemePolicy): Promise<void> {
    const state = await this.serverAction(() => this.api.setChatThemePolicy(policy));
    await this.store.setSetting(THEME_KEY, JSON.stringify(state));
    await this.emitChatTheme();
  }

  // ------------------------------------------------------------ message editing rules

  /**
   * The organization's editing rules as last seen (kept on the phone so Edit shows or hides
   * correctly offline). The server checks them again when a queued edit is sent.
   */
  async getMessageEditing(): Promise<MessageEditingState> {
    const raw = await this.store.getSetting(EDITING_KEY);
    return raw ? (JSON.parse(raw) as MessageEditingState) : DEFAULT_MESSAGE_EDITING_STATE;
  }

  /** Owners and admins: turn editing on or off, set a time limit, choose who sees history. */
  async setMessageEditing(policy: MessageEditingPolicy): Promise<void> {
    const state = await this.serverAction(() => this.api.setMessageEditing(policy));
    await this.store.setSetting(EDITING_KEY, JSON.stringify(state));
    this.events.emit('messageEditing', state);
  }

  /** Every version of an edited message (needs a connection). */
  messageHistory(messageId: string): Promise<MessageEditHistory> {
    return this.serverAction(() => this.api.messageHistory(messageId));
  }

  private async refreshMessageEditing(): Promise<void> {
    if (this.session.state === 'demo') return;
    const state = await this.api.getMessageEditing();
    await this.store.setSetting(EDITING_KEY, JSON.stringify(state));
    this.events.emit('messageEditing', state);
  }

  // ---------- Loop components (docs/loop-components.md) ----------

  private readonly loopConflictList = new Map<
    string,
    { id: string; ops: LoopOp[]; conflict: LoopConflict; message: string }[]
  >();

  /** Queue edits to a Loop component: shown at once, sent in order, work offline. */
  async loopOps(messageId: string, ops: LoopOp[], label?: string): Promise<void> {
    if (!ops.length) return;
    const m = await this.store.getMessageByServerId(messageId);
    if (!m) throw new Error('This component is not on this device.');
    await this.queue({
      kind: 'loop.ops',
      messageId,
      conversationId: m.conversationId,
      request: { opId: uuidv7(), ops },
      ...(label ? { label } : {}),
    });
  }

  /** Edits the server refused because someone else changed the same text first. */
  loopConflicts(messageId: string) {
    return this.loopConflictList.get(messageId) ?? [];
  }

  /** Use mine (send it again over theirs) or keep theirs (drop it). */
  async resolveLoopConflict(messageId: string, id: string, useMine: boolean): Promise<void> {
    const list = this.loopConflictList.get(messageId) ?? [];
    const hit = list.find((c) => c.id === id);
    this.loopConflictList.set(
      messageId,
      list.filter((c) => c.id !== id),
    );
    this.events.emit('loopConflict', { messageId });
    if (hit && useMine)
      await this.loopOps(
        messageId,
        hit.ops.map((o) => (o.op === 'set' || o.op === 'title' ? { ...o, base: undefined } : o)),
      );
  }

  /** Who changed what, newest first (needs a connection). */
  loopHistory(messageId: string, before?: number) {
    return this.serverAction(() =>
      this.api.loop<{
        revisions: { version: number; userId: string; at: string; changes: LoopChange[] }[];
      }>(
        'GET',
        `/v1/messages/${encodeURIComponent(messageId)}/loop/history${before ? `?before=${before}` : ''}`,
      ),
    );
  }

  /** Your own vote (anonymous voting) and form answers (needs a connection). */
  loopMine(messageId: string) {
    return this.serverAction(() =>
      this.api.loop<{ vote: string[]; answers: Record<string, string> | null }>(
        'GET',
        `/v1/messages/${encodeURIComponent(messageId)}/loop/mine`,
      ),
    );
  }

  /** A form's answers, for its creator (needs a connection). */
  loopResponses(messageId: string) {
    return this.serverAction(() =>
      this.api.loop<{ responses: LoopResponse[] }>(
        'GET',
        `/v1/messages/${encodeURIComponent(messageId)}/loop/responses`,
      ),
    );
  }

  // ---------- games in chats (docs/games.md) ----------

  /** Invite the chat (or chosen people) to a game. Needs a connection. */
  async createGame(
    conversationId: string,
    kind: GameKind,
    opts: { opponents?: string[]; rematchOf?: string | null } = {},
  ): Promise<Message> {
    const m = await this.serverAction(() =>
      this.api.games<Message>(
        'POST',
        `/v1/conversations/${encodeURIComponent(conversationId)}/games`,
        {
          clientMessageId: uuidv7(),
          kind,
          ...opts,
        },
      ),
    );
    await this.store.applyServerMessages([m]);
    return m;
  }

  /** Join, decline, start, cancel, move or resign. The board updates at once. */
  async gameAction(messageId: string, body: GameActionRequest): Promise<Message> {
    const m = await this.serverAction(() =>
      this.api.games<Message>('POST', `/v1/messages/${encodeURIComponent(messageId)}/game`, body),
    );
    await this.store.applyServerMessages([m]);
    return m;
  }

  /** Games hub REST call (docs/games-hub.md); online only, like chat games. */
  gamesHub<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    return this.serverAction(() => this.api.games<T>(method, path, body));
  }

  /** Learning Hub REST call (docs/learning-hub.md); online only. */
  learning<T>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    return this.serverAction(() => this.api.games<T>(method, path, body));
  }

  /** Brain Performance Center REST call (docs/brain-performance.md); online only. */
  brainPerformance<T>(method: 'GET' | 'PUT', path: string, body?: unknown): Promise<T> {
    const api = this.api;
    if (!api.brainPerformance) return Promise.reject(new Error('Not available here'));
    return this.serverAction(() => api.brainPerformance!<T>(method, path, body));
  }

  /** GIF REST call (docs/gifs.md): search, trending, config; online only. */
  gifs<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const api = this.api;
    if (!api.gifs) return Promise.reject(new Error('GIFs are not available'));
    return this.serverAction(() => api.gifs!<T>(method, path, body));
  }

  /**
   * Stickers you made (docs/creative-studio.md). The last list stays on the phone, so they can
   * be sent offline; making or deleting one needs a connection.
   */
  async creativeItems(): Promise<CreativeItem[]> {
    try {
      const r = await this.api.creative!<{ items: CreativeItem[] }>('GET', 'items');
      await this.store.setSetting(CREATIVE_ITEMS_KEY, JSON.stringify(r.items));
      return r.items;
    } catch {
      const kept = await this.store.getSetting(CREATIVE_ITEMS_KEY);
      return kept ? (JSON.parse(kept) as CreativeItem[]) : [];
    }
  }
  /** What the Console added to the studio's library; the last list stays for offline. */
  async loadCreativeLibrary(): Promise<void> {
    const kept = creativeLibrary().version
      ? null
      : await this.store.getSetting(CREATIVE_LIBRARY_KEY);
    if (kept) setCreativeLibrary(JSON.parse(kept) as CreativeLibrary);
    try {
      const now = await this.api.creative!<CreativeLibrary>('GET', 'library');
      if (now.version === creativeLibrary().version) return;
      setCreativeLibrary(now);
      await this.store.setSetting(CREATIVE_LIBRARY_KEY, JSON.stringify(now));
    } catch {
      // Offline: what was there last time stays.
    }
  }
  async saveCreativeItem(item: CreativeItemInput, id?: string): Promise<void> {
    await this.serverAction(() =>
      this.api.creative!(id ? 'PUT' : 'POST', id ? `items/${id}` : 'items', item),
    );
    this.events.emit('creative', {});
  }
  async deleteCreativeItem(id: string): Promise<void> {
    await this.serverAction(() => this.api.creative!('DELETE', `items/${id}`));
    this.events.emit('creative', {});
  }
  /** Links, emails, sent cards and the company strip of the Creative Studio; online only. */
  async creativeCall<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    if (!this.api.creative) throw new Error('This needs a connection');
    const r = await this.serverAction(() => this.api.creative!<T>(method, path, body));
    if (method !== 'GET') this.events.emit('creative', {});
    return r;
  }
  uploadCreative(
    meta: { fileName: string; mimeType: string; sizeBytes: number },
    localUri: string,
  ): Promise<string> {
    return this.serverAction(() => this.api.uploadCreative!(meta, localUri));
  }

  /** Your GIF favourites, recents and searches, with changes not on the server yet laid over. */
  async gifPrefs(): Promise<GifPrefs> {
    const raw = await this.store.getSetting(GIF_PREFS_KEY);
    let prefs = EMPTY_GIF_PREFS;
    try {
      if (raw) prefs = JSON.parse(raw) as GifPrefs;
    } catch {
      // A broken copy is replaced on the next refresh.
    }
    const pending = await this.store.work.pendingGifChanges();
    return pending.length ? applyGifChanges(prefs, pending, new Date()) : prefs;
  }

  /** Favourite, unfavourite, record a use or a search: shows at once, synced when online. */
  async changeGifs(changes: GifPrefsChange[]): Promise<void> {
    if (!changes.length) return;
    if (this.session.state === 'demo') {
      const next = applyGifChanges(await this.gifPrefs(), changes, new Date());
      await this.store.setSetting(GIF_PREFS_KEY, JSON.stringify(next));
    } else await this.queue({ kind: 'gifs.change', changes });
    this.events.emit('gifPrefs', await this.gifPrefs());
  }

  /** Re-reads your GIF lists from the server (fresh media links for uploaded ones). */
  async refreshGifPrefs(): Promise<GifPrefs> {
    await this.receiveGifPrefs(await this.gifs<GifPrefs>('GET', '/v1/me/gifs'));
    return this.gifPrefs();
  }

  private async receiveGifPrefs(prefs: GifPrefs): Promise<void> {
    await this.store.setSetting(GIF_PREFS_KEY, JSON.stringify(prefs));
    this.events.emit('gifPrefs', await this.gifPrefs());
  }

  /** Avatar Studio REST call (docs/avatar-studio.md); online only. */
  avatarStudio<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const api = this.api;
    if (!api.avatarStudio) return Promise.reject(new Error('3D Avatar Studio is not available'));
    return this.serverAction(() => api.avatarStudio!<T>(method, path, body));
  }

  /**
   * Temporary messages (docs/temporary-messages.md): opening counts a view on the server, which
   * answers the content with links that work only while the viewer is open. Online only.
   */
  temporary<T>(messageId: string, action: 'view' | 'view/close' | 'keep'): Promise<T> {
    const api = this.api;
    if (!api.temporary) return Promise.reject(new Error('Temporary messages are not available'));
    return this.serverAction(() => api.temporary!<T>(messageId, action));
  }

  /** Streaks, XP and rewards REST call (docs/streaks.md); online only. */
  streaks<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const api = this.api;
    if (!api.streaks) return Promise.reject(new Error('Streaks are not available'));
    return this.serverAction(() => api.streaks!<T>(method, path, body));
  }

  /** Social publishing REST call (docs/social-publishing.md); online only. */
  social<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const api = this.api;
    if (!api.social) return Promise.reject(new Error('Publishing is not available'));
    return this.serverAction(() => api.social!<T>(method, path, body));
  }

  /** Upload a photo or video for social publishing (streamed from the file, never read whole). */
  uploadSocialMedia(
    meta: {
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      width?: number | null;
      height?: number | null;
      durationMs?: number | null;
    },
    localUri: string,
    base?: string,
  ): Promise<string> {
    const api = this.api;
    if (!api.uploadSocialMedia) return Promise.reject(new Error('Publishing is not available'));
    return this.serverAction(() => api.uploadSocialMedia!(meta, localUri, base));
  }

  /** The chat's games and leaderboard. */
  listGames(conversationId: string): Promise<{ games: Message[]; standings: GameStanding[] }> {
    return this.serverAction(() =>
      this.api.games('GET', `/v1/conversations/${encodeURIComponent(conversationId)}/games`),
    );
  }

  /** Greeting card rules as last seen (cached for offline use). */
  async getGreetingPolicy(): Promise<GreetingPolicy> {
    const raw = await this.store.getSetting(GREETING_KEY);
    const r = GreetingPolicySchema.safeParse(raw ? JSON.parse(raw) : {});
    return r.success ? r.data : DEFAULT_GREETING_POLICY;
  }

  /** Owners and admins: turn greeting cards on or off, or hide categories. Needs a connection. */
  async setGreetingPolicy(policy: GreetingPolicy): Promise<void> {
    const r = await this.serverAction(() => this.api.setGreetingPolicy(policy));
    await this.store.setSetting(GREETING_KEY, JSON.stringify(r.policy));
    this.events.emit('greetingPolicy', r.policy);
  }

  /** File sharing rules as last seen (cached, so the picker can warn offline too). */
  async getFileSharing(): Promise<FileSharingPolicy> {
    const raw = await this.store.getSetting(FILE_SHARING_KEY);
    const r = FileSharingPolicySchema.safeParse(raw ? JSON.parse(raw) : {});
    return r.success ? r.data : DEFAULT_FILE_SHARING_POLICY;
  }

  private async refreshFileSharing(): Promise<void> {
    if (!this.api.getFileSharing) return;
    const r = await this.api.getFileSharing();
    await this.store.setSetting(FILE_SHARING_KEY, JSON.stringify(r.policy));
    this.events.emit('fileSharing', r.policy);
  }

  private async refreshGreetingPolicy(): Promise<void> {
    const r = await this.api.getGreetingPolicy();
    await this.store.setSetting(GREETING_KEY, JSON.stringify(r.policy));
    this.events.emit('greetingPolicy', r.policy);
  }

  /** Your app palette and mode: what you picked here and haven't sent yet wins. */
  async getAppearance(): Promise<Appearance | null> {
    const pending = await this.store.work.pendingAppearance();
    if (pending) return pending;
    const raw = await this.store.getSetting(APPEARANCE_KEY);
    try {
      return raw ? (JSON.parse(raw) as Appearance | null) : null;
    } catch {
      return null;
    }
  }

  /** Picks a palette and light/dark mode. Works offline; follows you to every device. */
  async setAppearance(appearance: Appearance): Promise<void> {
    if (this.session.state === 'demo')
      await this.store.setSetting(APPEARANCE_KEY, JSON.stringify(appearance));
    else await this.queue({ kind: 'appearance.set', appearance });
    await this.emitAppearance();
  }

  private async refreshAppearance(): Promise<void> {
    const r = await this.api.getAppearance();
    await this.receiveAppearance(r.appearance);
  }

  private async receiveAppearance(appearance: Appearance | null): Promise<void> {
    await this.store.setSetting(APPEARANCE_KEY, JSON.stringify(appearance));
    await this.emitAppearance();
  }

  private async emitAppearance(): Promise<void> {
    this.events.emit('appearance', await this.getAppearance());
  }

  /**
   * Your app language on the account: what you picked here and haven't sent yet wins.
   * undefined = never chosen on the account (null = chosen to follow each device).
   */
  async getLanguage(): Promise<LanguageCode | null | undefined> {
    const pending = await this.store.work.pendingLanguage();
    if (pending) return pending.language;
    const raw = await this.store.getSetting(LANGUAGE_KEY);
    try {
      return raw ? (JSON.parse(raw) as LanguageCode | null) : undefined;
    } catch {
      return undefined;
    }
  }

  /** Saves a language to the account. Works offline; follows you to every device. */
  async setLanguage(language: LanguageCode | null): Promise<void> {
    if (this.session.state === 'demo')
      await this.store.setSetting(LANGUAGE_KEY, JSON.stringify(language));
    else await this.queue({ kind: 'language.set', language });
  }

  private async refreshLanguage(): Promise<void> {
    if (await this.store.work.pendingLanguage()) return;
    const r = await this.api.getLanguage();
    await this.receiveLanguage(r.language, false);
  }

  private async receiveLanguage(language: LanguageCode | null, live: boolean): Promise<void> {
    await this.store.setSetting(LANGUAGE_KEY, JSON.stringify(language));
    this.events.emit('language', { language, live });
  }

  /** What the server keeps beside your icons: rules, workspace icons, collections, uploads. */
  async getIcons(): Promise<IconStudioState | null> {
    const raw = await this.store.getSetting(ICONS_KEY);
    return raw ? (JSON.parse(raw) as IconStudioState) : null;
  }

  private async refreshIcons(): Promise<void> {
    await this.receiveIcons(await this.api.getIcons());
  }

  private async receiveIcons(state: IconStudioState): Promise<void> {
    await this.store.setSetting(ICONS_KEY, JSON.stringify(state));
    this.events.emit('icons', state);
  }

  async saveIconCollection(id: string, c: SaveIconCollection): Promise<void> {
    await this.receiveIcons(await this.serverAction(() => this.api.saveIconCollection(id, c)));
  }

  async deleteIconCollection(id: string): Promise<void> {
    await this.receiveIcons(await this.serverAction(() => this.api.deleteIconCollection(id)));
  }

  private async refreshChatTheme(): Promise<void> {
    const state = await this.api.getChatTheme();
    await this.store.setSetting(THEME_KEY, JSON.stringify(state));
    await this.emitChatTheme();
  }

  // ------------------------------------------------------------ minutes of meeting

  /** What the apps should offer (templates, languages, export rule). Cached for offline use. */
  async minutesConfig(): Promise<MinutesConfig | null> {
    if (this.online) await this.refreshMinutesConfig().catch(() => undefined);
    const raw = await this.store.getSetting(MINUTES_CONFIG_KEY);
    return raw ? (JSON.parse(raw) as MinutesConfig) : null;
  }

  private async refreshMinutesConfig(): Promise<void> {
    await this.store.setSetting(MINUTES_CONFIG_KEY, JSON.stringify(await this.api.minutesConfig()));
  }

  /**
   * The minutes of a call as last seen on this phone, with edits not sent yet laid over them.
   * Null when this phone has never loaded them.
   */
  async getCallMinutes(callId: string): Promise<CallMinutesResponse | null> {
    const raw = await this.store.getSetting(minutesKey(callId));
    if (!raw) return null;
    const r = JSON.parse(raw) as CallMinutesResponse;
    if (!r.minutes) return r;
    const pending = await this.store.work.pendingMinutes(r.minutes.minutesId);
    return pending ? { ...r, minutes: { ...r.minutes, ...pending } } : r;
  }

  /** Fetches the minutes of a call when online and emits `minutes`. */
  async reloadCallMinutes(callId: string): Promise<void> {
    if (this.online) await this.refreshCallMinutes(callId);
  }

  private async refreshCallMinutes(callId: string): Promise<void> {
    const r = await this.api.callMinutes(callId);
    await this.store.setSetting(minutesKey(callId), JSON.stringify(r));
    if (r.minutes) await this.rememberInList(r.minutes);
    await this.emitMinutesFor(callId);
  }

  /** Minutes made for calls in a conversation (newest first); cached for offline reading. */
  async listMinutes(conversationId: string): Promise<MeetingMinutes[]> {
    if (this.online) {
      try {
        const items = await this.api.listMinutes(conversationId);
        await this.store.setSetting(minutesListKey(conversationId), JSON.stringify(items));
        return items;
      } catch {
        // fall back to the copy on this phone
      }
    }
    const raw = await this.store.getSetting(minutesListKey(conversationId));
    return raw ? (JSON.parse(raw) as MeetingMinutes[]) : [];
  }

  /** Makes the draft (or writes it again from the sources). Needs a connection. */
  async generateMinutes(callId: string, language: string, regenerate = false): Promise<void> {
    const m = await this.serverAction(() =>
      this.api.generateMinutes(callId, { language, regenerate }),
    );
    await this.saveMinutes(m);
  }

  /**
   * Edits fields of the minutes. Shows at once and works offline; edits merge per field, and a
   * field someone else changed meanwhile is refused with their version shown.
   */
  async editMinutes(m: MeetingMinutes, patch: MinutesPatch): Promise<void> {
    const raw = await this.store.getSetting(minutesKey(m.callId));
    const base = raw ? (JSON.parse(raw) as CallMinutesResponse).minutes : null;
    await this.queue({
      kind: 'minutes.update',
      minutesId: m.minutesId,
      callId: m.callId,
      baseRevision: base?.revision ?? m.revision,
      patch,
    });
    await this.emitMinutesFor(m.callId);
  }

  async shareMinutes(m: MeetingMinutes): Promise<void> {
    await this.saveMinutes(await this.serverAction(() => this.api.shareMinutes(m.minutesId)));
  }

  async deleteMinutes(m: MeetingMinutes): Promise<void> {
    await this.serverAction(() => this.api.deleteMinutes(m.minutesId));
    await this.refreshCallMinutes(m.callId).catch(() => undefined);
    await this.dropFromList(m);
  }

  /** Downloads the minutes as PDF or Word; returns the file on this device. */
  downloadMinutes(m: MeetingMinutes, q: MinutesDocumentQuery): Promise<string> {
    const ext = q.format === 'docx' ? 'docx' : 'pdf';
    const name = documentFileName('Minutes', m.title, new Date(m.startedAt), ext);
    return this.serverAction(() => this.api.downloadMinutes(m.minutesId, q, name));
  }

  chatExportAccess(conversationId: string): Promise<ChatExportAccess> {
    return this.serverAction(() => this.api.chatExportAccess(conversationId));
  }

  /** Analytics & Insights changes and reports (`/v1/network/insights/hub/...`): online only. */
  insightsHub<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    return this.serverAction(() =>
      this.api.network<T>(method, `/v1/network/insights/hub/${path}`, body),
    );
  }

  /** Makes a report on the server, waits for it, and returns the file on this device. */
  async makeInsightsReport(
    config: ReportConfig,
    format: ReportFormat,
    title: string,
  ): Promise<string> {
    let run = await this.insightsHub<ReportRun>('POST', 'runs', { config, format, title });
    for (let i = 0; run.status === 'working'; i++) {
      if (i > 90) throw new Error('This report is taking too long. Try a shorter period.');
      await new Promise((r) => setTimeout(r, Math.min(2000, 400 + i * 100)));
      run = await this.insightsHub<ReportRun>('GET', `runs/${run.runId}`);
    }
    if (run.status === 'failed') throw new Error(run.error ?? 'Couldn’t make the report');
    return this.serverAction(() =>
      this.api.insightsReportFile(run.runId, run.fileName ?? `analytics-report.${format}`),
    );
  }

  /** Sends what the screen saw (impressions, link clicks...) to Analytics & Insights. */
  sendInsightEvents(events: unknown[]): Promise<unknown> {
    return this.api.network('POST', '/v1/network/insights/events', { events });
  }

  /** Downloads the conversation as PDF, Word or text; returns the file on this device. */
  exportChat(conversationId: string, title: string, req: ChatExportRequest): Promise<string> {
    const name = documentFileName('Chat', title, new Date(), req.format ?? 'pdf');
    return this.serverAction(() => this.api.exportChat(conversationId, req, name));
  }

  private async receiveMinutes(e: MinutesChangedEvent): Promise<void> {
    if (await this.store.getSetting(minutesKey(e.callId)))
      await this.refreshCallMinutes(e.callId).catch(() => undefined);
    else this.events.emit('minutes', { callId: e.callId, conversationId: e.conversationId });
  }

  private async saveMinutes(m: MeetingMinutes): Promise<void> {
    const raw = await this.store.getSetting(minutesKey(m.callId));
    const prev = raw ? (JSON.parse(raw) as CallMinutesResponse) : null;
    await this.store.setSetting(
      minutesKey(m.callId),
      JSON.stringify({ canCreate: prev?.canCreate ?? true, blockedReason: null, minutes: m }),
    );
    await this.rememberInList(m);
    await this.emitMinutesFor(m.callId);
  }

  private async rememberInList(m: MeetingMinutes): Promise<void> {
    const key = minutesListKey(m.conversationId);
    const raw = await this.store.getSetting(key);
    const list = raw ? (JSON.parse(raw) as MeetingMinutes[]) : [];
    const next = [m, ...list.filter((x) => x.minutesId !== m.minutesId)].sort((a, b) =>
      b.startedAt.localeCompare(a.startedAt),
    );
    await this.store.setSetting(key, JSON.stringify(next));
  }

  private async dropFromList(m: MeetingMinutes): Promise<void> {
    const key = minutesListKey(m.conversationId);
    const raw = await this.store.getSetting(key);
    if (!raw) return;
    const list = (JSON.parse(raw) as MeetingMinutes[]).filter((x) => x.minutesId !== m.minutesId);
    await this.store.setSetting(key, JSON.stringify(list));
    this.events.emit('minutes', { callId: m.callId, conversationId: m.conversationId });
  }

  private async emitMinutesFor(callId: string): Promise<void> {
    const r = await this.getCallMinutes(callId);
    this.events.emit('minutes', { callId, conversationId: r?.minutes?.conversationId ?? '' });
  }

  // ------------------------------------------------------------ recording transcripts

  /**
   * The organization's speech-to-text setup (null: never loaded). Refreshed when online and kept
   * for offline use, so the Transcript button shows on clips you can already read offline.
   */
  async transcriptionSettings(): Promise<TranscriptionSettings | null> {
    // Every clip on screen asks, so ask the server at most once a minute.
    if (this.online && Date.now() - this.transcriptionCheckedAt > 60_000) {
      this.transcriptionCheckedAt = Date.now();
      this.transcriptionFetch = this.api
        .aiStatus()
        .then((s) =>
          this.store.setSetting(
            TRANSCRIPTION_KEY,
            JSON.stringify(s.enabled ? s.transcription : { ...s.transcription, configured: false }),
          ),
        )
        .catch(() => undefined); // keep the copy on this phone
    }
    await this.transcriptionFetch;
    const raw = await this.store.getSetting(TRANSCRIPTION_KEY);
    return raw ? (JSON.parse(raw) as TranscriptionSettings) : null;
  }

  private transcriptionCheckedAt = 0;
  private transcriptionFetch: Promise<void> = Promise.resolve();

  /** A transcript as last seen on this phone, with corrections not sent yet laid over it. */
  async getTranscript(attachmentId: string): Promise<AiTranscript | null> {
    const raw = await this.store.getSetting(transcriptKey(attachmentId));
    if (!raw) return null;
    const t = JSON.parse(raw) as AiTranscript;
    const original = await this.store.work.pendingTranscript(attachmentId, null);
    const translations: Record<string, TranscriptPatch> = {};
    for (const x of t.translations) {
      const p = await this.store.work.pendingTranscript(attachmentId, x.language);
      if (p) translations[x.language] = p;
    }
    if (!original && !Object.keys(translations).length) return t;
    return withPendingTranscript(
      t,
      { original, translations },
      this.store.selfUserId,
      new Date().toISOString(),
    );
  }

  /**
   * Fetches the transcript when online (and asks for one when `request` and there is none yet
   * or the last try failed), then returns what this phone has.
   */
  async loadTranscript(attachmentId: string, request = false): Promise<AiTranscript | null> {
    if (this.online) {
      let t = await this.api.aiTranscript(attachmentId);
      if (request && (t.status === 'none' || t.status === 'failed'))
        t = await this.api.aiTranscript(attachmentId, true);
      await this.saveTranscript(t);
    }
    return this.getTranscript(attachmentId);
  }

  /**
   * Corrects lines of the transcript (`language` null) or a translation, or marks it checked.
   * Shows at once and waits in the queue when offline; a line someone else corrected meanwhile
   * is refused and their version shown.
   */
  async correctTranscript(
    attachmentId: string,
    language: string | null,
    patch: TranscriptPatch,
  ): Promise<void> {
    const raw = await this.store.getSetting(transcriptKey(attachmentId));
    const base = raw ? (JSON.parse(raw) as AiTranscript).revision : 0;
    await this.queue({
      kind: 'transcript.update',
      attachmentId,
      language,
      baseRevision: base,
      patch,
    });
    this.events.emit('transcript', { attachmentId });
  }

  /** Asks for a translation (or a new one). Needs a connection. */
  async translateTranscript(attachmentId: string, language: string): Promise<void> {
    await this.saveTranscript(
      await this.serverAction(() => this.api.translateTranscript(attachmentId, language)),
    );
  }

  private async refreshTranscript(attachmentId: string): Promise<void> {
    await this.saveTranscript(await this.api.aiTranscript(attachmentId));
  }

  private async receiveTranscript(attachmentId: string): Promise<void> {
    // Only transcripts this phone has opened are kept; others load when opened.
    if (await this.store.getSetting(transcriptKey(attachmentId)))
      await this.refreshTranscript(attachmentId).catch(() => undefined);
    else this.events.emit('transcript', { attachmentId });
  }

  private async saveTranscript(t: AiTranscript): Promise<void> {
    await this.store.setSetting(transcriptKey(t.attachmentId), JSON.stringify(t));
    this.events.emit('transcript', { attachmentId: t.attachmentId });
  }

  // ------------------------------------------------------------ call sounds

  /** My ringtones and call sound settings: the saved copy with changes not sent yet on top. */
  async getCallSounds(): Promise<CallSoundPrefs> {
    const pending = await this.store.work.pendingCallSounds();
    if (pending) return pending;
    const raw = await this.store.getSetting(CALL_SOUNDS_KEY);
    const ok = raw ? CallSoundPrefsSchema.safeParse(JSON.parse(raw)) : null;
    return ok?.success ? ok.data : DEFAULT_CALL_SOUND_PREFS;
  }

  /** Saves my call sounds. Works offline and follows me to every device. */
  async setCallSounds(prefs: CallSoundPrefs): Promise<void> {
    if (this.session.state === 'demo')
      await this.store.setSetting(CALL_SOUNDS_KEY, JSON.stringify(prefs));
    else await this.queue({ kind: 'callsounds.set', prefs });
    this.events.emit('callSounds', await this.getCallSounds());
  }

  // ------------------------------------------------------------ message translation

  /** My translation preferences: the saved copy with a change not sent yet on top. */
  async getTranslationPrefs(): Promise<TranslationPrefs> {
    const pending = await this.store.work.pendingTranslationPrefs();
    if (pending) return pending;
    const raw = await this.store.getSetting(TRANSLATION_KEY);
    const r = raw ? TranslationPrefsSchema.safeParse(JSON.parse(raw)) : null;
    return r?.success ? r.data : DEFAULT_TRANSLATION_PREFS;
  }

  /** Whether an admin set up translation (last known; null: never checked). */
  async getTranslationStatus(): Promise<TranslationStatus | null> {
    const raw = await this.store.getSetting(TRANSLATION_STATUS_KEY);
    return raw ? (JSON.parse(raw) as TranslationStatus) : null;
  }

  /** Changes my translation preferences. Works offline and follows me to every device. */
  async setTranslationPrefs(prefs: TranslationPrefs): Promise<void> {
    if (this.session.state === 'demo')
      await this.store.setSetting(TRANSLATION_KEY, JSON.stringify(prefs));
    else await this.queue({ kind: 'translation.set', prefs });
    await this.emitTranslation();
  }

  /**
   * One message into one language (docs/translation.md). A view for me only: never stored as a
   * message. Needs a connection; the server caches, so asking again is cheap.
   */
  translateMessage(messageId: string, targetLanguage: string): Promise<MessageTranslation> {
    return this.api.translateMessage(messageId, targetLanguage);
  }

  private async emitTranslation(): Promise<void> {
    this.events.emit('translation', {
      prefs: await this.getTranslationPrefs(),
      status: await this.getTranslationStatus(),
    });
  }

  private async refreshTranslation(): Promise<void> {
    const status = await this.api.translationStatus().catch(() => null);
    if (status) await this.store.setSetting(TRANSLATION_STATUS_KEY, JSON.stringify(status));
    if (!(await this.store.work.pendingTranslationPrefs())) {
      const r = await this.api.getTranslationPrefs();
      await this.store.setSetting(TRANSLATION_KEY, JSON.stringify(r.prefs));
    }
    await this.emitTranslation();
  }

  // ------------------------------------------------------------ notification settings

  /** My notification settings: the saved copy with changes not sent yet on top. */
  async getNotificationPrefs(): Promise<NotificationPrefs> {
    const pending = await this.store.work.pendingNotificationPrefs();
    if (pending) return pending;
    const raw = await this.store.getSetting(NOTIFY_PREFS_KEY);
    return readNotificationPrefs(raw ? JSON.parse(raw) : null);
  }

  /** Changes my notification settings. Works offline and follows me to every device. */
  async setNotificationPrefs(patch: NotificationPrefsPatch): Promise<void> {
    const next = mergeNotificationPrefs(await this.getNotificationPrefs(), patch);
    if (this.session.state === 'demo')
      await this.store.setSetting(NOTIFY_PREFS_KEY, JSON.stringify(next));
    else await this.queue({ kind: 'notifyprefs.set', prefs: next });
    this.events.emit('notificationPrefs', await this.getNotificationPrefs());
  }

  /** "Send a test notification" to this phone (needs a connection), now or after a delay. */
  testNotification(category: string, delaySeconds = 0) {
    return this.api.testNotification(category, false, delaySeconds);
  }

  /** Server side of Settings → Notifications health (needs a connection). */
  notificationHealth() {
    return this.api.notificationHealth();
  }

  /** Notification studio: upload a tone of your own (needs a connection). */
  async uploadNotificationTone(localUri: string, mimeType: string, name: string, fallback: string) {
    const r = await this.serverAction(() =>
      this.api.uploadNotificationTone(localUri, mimeType, name, fallback),
    );
    await this.store.setSetting(NOTIFY_PREFS_KEY, JSON.stringify(r.prefs));
    this.events.emit('notificationPrefs', await this.getNotificationPrefs());
  }

  async deleteNotificationTone(id: string) {
    const r = await this.serverAction(() => this.api.deleteNotificationTone(id));
    await this.store.setSetting(NOTIFY_PREFS_KEY, JSON.stringify(r.prefs));
    this.events.emit('notificationPrefs', await this.getNotificationPrefs());
  }

  /** Full address of a path on the server (an uploaded tone). */
  serverUrl(path: string): string {
    return this.api.mediaUrl(path);
  }

  /** A file of the web app itself (not under /api), such as a voice preview clip. */
  siteUrl(path: string): string {
    return this.api.mediaUrl('/').replace(/\/api\/$/, '') + path;
  }

  private async refreshNotificationPrefs(): Promise<void> {
    const r = await this.api.getNotificationPrefs();
    await this.store.setSetting(NOTIFY_PREFS_KEY, JSON.stringify(r.prefs));
    this.events.emit('notificationPrefs', await this.getNotificationPrefs());
  }

  /** "Test calls": the server's checks of the call setup (needs a connection). */
  callDiagnostics() {
    return this.api.callDiagnostics();
  }

  /** A private test room on the call server, for the connection test from this phone. */
  callDiagnosticSession() {
    return this.api.callDiagnosticSession();
  }

  // ------------------------------------------------------------ voice changer presets

  /** My own voice presets, favourite and recent effects (saved copy, unsent changes on top). */
  async getVoiceEffects(): Promise<VoiceEffectPrefs> {
    const raw =
      (await this.store.getSetting(VOICE_FX_PENDING_KEY)) ??
      (await this.store.getSetting(VOICE_FX_KEY));
    const ok = raw ? VoiceEffectPrefsSchema.safeParse(JSON.parse(raw)) : null;
    return ok?.success ? ok.data : DEFAULT_VOICE_EFFECT_PREFS;
  }

  /** Saves them on this phone at once and on my account when online (sent on reconnect). */
  async setVoiceEffects(prefs: VoiceEffectPrefs): Promise<void> {
    const ok = VoiceEffectPrefsSchema.safeParse(prefs);
    if (!ok.success) return;
    const json = JSON.stringify(ok.data);
    await this.store.setSetting(VOICE_FX_KEY, json);
    if (this.session.state !== 'demo') await this.store.setSetting(VOICE_FX_PENDING_KEY, json);
    this.events.emit('voiceEffects', ok.data);
    if (this.session.state !== 'demo') void this.refreshVoiceEffects().catch(() => undefined);
  }

  private async refreshVoiceEffects(): Promise<void> {
    const pending = await this.store.getSetting(VOICE_FX_PENDING_KEY);
    if (pending) {
      await this.api.setVoiceEffects(JSON.parse(pending) as VoiceEffectPrefs);
      await this.store.deleteSetting(VOICE_FX_PENDING_KEY);
    }
    await this.store.setSetting(VOICE_FX_KEY, JSON.stringify(await this.api.getVoiceEffects()));
    this.events.emit('voiceEffects', await this.getVoiceEffects());
  }

  private async refreshCallSounds(): Promise<void> {
    await this.store.setSetting(CALL_SOUNDS_KEY, JSON.stringify(await this.api.getCallSounds()));
    this.events.emit('callSounds', await this.getCallSounds());
  }

  // ------------------------------------------------------------ call background

  /**
   * Your background in calls: the server's copy on this phone with changes not sent yet laid
   * over it, so the picker shows your pick at once, on or offline.
   */
  async getCallBackground(): Promise<CallBackgroundState> {
    const raw = await this.store.getSetting(CALL_BG_KEY);
    const saved = raw ? (JSON.parse(raw) as CallBackgroundState) : UNKNOWN_CALL_BACKGROUND;
    const favourites = await this.store.work.pendingFilterFavourites();
    return {
      ...withPendingCallBackground(
        saved,
        await this.store.work.pendingCallBackground(),
        await this.store.work.pendingCallAppearance(),
      ),
      // A copy saved before the app had filters, or from an older server, has none.
      filterFavourites: favourites ?? saved.filterFavourites ?? [],
    };
  }

  /** Picks a background. Works offline and follows you to every device. */
  async setCallBackground(choice: CallBackgroundChoice): Promise<void> {
    // An image still on its way is selected by its upload; nothing to send for it.
    if (choice.kind === 'upload' && isLocalUpload(choice.imageId)) return;
    if (this.session.state === 'demo')
      await this.saveCallBackground(
        withPendingCallBackground(await this.getCallBackground(), [{ kind: 'callbg.set', choice }]),
      );
    else await this.queue({ kind: 'callbg.set', choice });
    await this.emitCallBackground();
  }

  /**
   * Adds one of your own backgrounds (a JPEG already in app storage, see prepareCallBackground)
   * and selects it. Works offline: it uploads when you are back online.
   */
  async addCallBackgroundImage(localUri: string, name?: string): Promise<void> {
    const input = { kind: 'callbg.image' as const, localUri, ...(name ? { name } : {}) };
    if (this.session.state === 'demo')
      await this.saveCallBackground(
        withPendingCallBackground(await this.getCallBackground(), [input]),
      );
    else await this.queue(input);
    await this.emitCallBackground();
  }

  /** Removes one of your backgrounds (one picked offline that hasn't uploaded is just dropped). */
  async removeCallBackgroundImage(imageId: string): Promise<void> {
    if (isLocalUpload(imageId)) {
      const uri = localUploadUri(imageId);
      if (await this.store.work.dropPendingCallBackgroundImage(uri)) deleteLocalFile(uri);
      await this.emitCallBackground();
      return;
    }
    const input = { kind: 'callbg.imageRemove' as const, imageId };
    if (this.session.state === 'demo')
      await this.saveCallBackground(
        withPendingCallBackground(await this.getCallBackground(), [input]),
      );
    else await this.queue(input);
    await this.emitCallBackground();
  }

  /** How you look on camera. Works offline and follows you to every device. */
  async setCallAppearance(appearance: CallAppearance): Promise<void> {
    if (this.session.state === 'demo')
      await this.saveCallBackground({ ...(await this.getCallBackground()), appearance });
    else await this.queue({ kind: 'callbg.appearance', appearance });
    await this.emitCallBackground();
  }

  /** My favourite face filters. Works offline and follows you to every device. */
  async setFilterFavourites(favourites: FaceFilterId[]): Promise<void> {
    if (this.session.state === 'demo')
      await this.saveCallBackground({
        ...(await this.getCallBackground()),
        filterFavourites: favourites,
      });
    else await this.queue({ kind: 'callbg.filters', favourites });
    await this.emitCallBackground();
  }

  /** Owners and admins: adds a background everyone can pick. Needs a connection. */
  async addOrganizationCallBackground(localUri: string, name?: string): Promise<void> {
    try {
      await this.saveCallBackground(
        await this.serverAction(() => this.api.addOrganizationCallBackground(localUri, name)),
      );
    } finally {
      deleteLocalFile(localUri);
    }
    await this.emitCallBackground();
  }

  async removeOrganizationCallBackground(imageId: string): Promise<void> {
    await this.saveCallBackground(
      await this.serverAction(() => this.api.removeOrganizationCallBackground(imageId)),
    );
    await this.emitCallBackground();
  }

  /** Owners and admins: the default background and whether the company one is required. */
  async setCallBackgroundPolicy(policy: CallBackgroundPolicyInput): Promise<void> {
    await this.saveCallBackground(
      await this.serverAction(() => this.api.setCallBackgroundPolicy(policy)),
    );
    await this.emitCallBackground();
  }

  /** Fetches the latest when online (the picker calls this when it opens). */
  reloadCallBackground(): Promise<void> {
    return this.online ? this.refreshCallBackground().catch(() => undefined) : Promise.resolve();
  }

  private async refreshCallBackground(): Promise<void> {
    await this.saveCallBackground(await this.api.getCallBackground());
    await this.emitCallBackground();
  }

  private saveCallBackground(s: CallBackgroundState): Promise<void> {
    return this.store.setSetting(CALL_BG_KEY, JSON.stringify(s));
  }

  private async emitCallBackground(): Promise<void> {
    this.events.emit('callBackground', await this.getCallBackground());
  }

  private async emitChatTheme(): Promise<void> {
    const s = await this.getChatTheme();
    if (s) this.events.emit('chatTheme', s);
  }

  async send(
    conversationId: string,
    text: string,
    opts: {
      replyTo?: string | null;
      mentions?: readonly string[];
      files?: readonly PendingFileInput[];
      /** Send as a greeting card. Queued like any message, so it works offline. */
      greeting?: GreetingCard;
      /** Send as an avatar sticker (docs/avatar-studio.md); queued like any message. */
      avatarSticker?: AvatarStickerMessage;
      /** Send as a built-in sticker (docs/messaging.md → Stickers); queued like any message. */
      sticker?: StickerMessage;
      /** Send from the Creative Studio (docs/creative-studio.md); queued like any message. */
      creative?: CreativeMessage;
      /** Send as a native GIF (docs/gifs.md); queued like any message. */
      gif?: GifMessageInput;
      /** Send as a temporary message (docs/temporary-messages.md). */
      temporary?: TemporaryOptions;
      /** Send as a Loop component (docs/loop-components.md); queued, so it works offline. */
      loop?: LoopDraft;
      /** Teams-style thread reply (docs/messaging.md → Threads). */
      thread?: { alsoInChat: boolean };
    } = {},
  ): Promise<void> {
    await this.store.enqueueSend({ conversationId, text, ...opts });
    void this.outbox.kick();
  }

  /**
   * Forwards a message to up to {@link MAX_FORWARD_TARGETS} conversations, each with the same
   * optional comment. Each is an ordinary queued send, so it shows at once and works offline.
   */
  async forward(
    source: LocalMessage,
    targets: readonly string[],
    comment: string,
    from: string | null,
  ): Promise<void> {
    if (!source.messageId) throw new Error('This message has not been sent yet');
    if (targets.length === 0) throw new Error('Pick where to forward it');
    if (targets.length > MAX_FORWARD_TARGETS)
      throw new Error(`You can forward to at most ${MAX_FORWARD_TARGETS} conversations at once`);
    if (source.poll) {
      // A poll goes as a fresh copy (votes belong to its own conversation), queued like any
      // new poll so it works offline too.
      const poll = source.poll;
      for (const conversationId of targets) {
        if (comment.trim()) await this.store.enqueueSend({ conversationId, text: comment });
        await this.createPoll(conversationId, {
          question: poll.question,
          options: poll.options.map((o) => o.text),
          multiple: poll.multiple,
          anonymous: poll.anonymous,
          closesAt: null,
        });
      }
      void this.outbox.kick();
      return;
    }
    const snapshot = forwardSnapshot(source, from);
    for (const conversationId of targets)
      await this.store.enqueueSend({
        conversationId,
        text: comment,
        forward: { of: source.messageId, snapshot },
      });
    void this.outbox.kick();
  }

  /** Edits a sent message; works offline (queued like a send). */
  async edit(clientId: string, text: string, mentions: readonly string[] = []): Promise<void> {
    await this.store.enqueueEdit(clientId, text, mentions);
    void this.outbox.kick();
  }

  /** Deletes a message for everyone or only for me (or discards it if it was never sent). */
  async remove(clientId: string, scope: 'me' | 'everyone' = 'everyone'): Promise<void> {
    await this.store.enqueueDelete(clientId, scope);
    void this.outbox.kick();
  }

  /**
   * Undo a delete. Still queued here: just cancel it. Already sent: the server decides whether it
   * can still be reversed (docs/messaging.md). Returns why it failed, or null.
   */
  async undoDelete(m: { clientId: string; messageId: string | null }): Promise<string | null> {
    if (await this.store.cancelPendingDelete(m.clientId)) return null;
    if (!m.messageId || !this.api.restoreDeleted) return 'It can’t be restored any more.';
    const items = [{ id: m.messageId, type: 'message' as const }];
    try {
      let r = await this.api.restoreDeleted(items);
      if (r.failed.length && !r.done.length) {
        await new Promise((res) => setTimeout(res, 900));
        r = await this.api.restoreDeleted(items);
      }
      if (r.messages.length) await this.store.applyServerMessages(r.messages);
      void this.runSync();
      return r.failed[0]?.reason ?? null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  /** Recently Deleted (needs a connection). */
  recentlyDeleted() {
    if (!this.api.recentlyDeleted) throw new Error('Not available');
    return this.api.recentlyDeleted();
  }

  async restoreDeleted(items: { id: string; type: 'message' | 'chat' }[]) {
    const r = await this.api.restoreDeleted!(items);
    if (r.conversations.length) await this.store.upsertConversations(r.conversations);
    if (r.messages.length) await this.store.applyServerMessages(r.messages);
    void this.runSync();
    return r;
  }

  purgeDeleted(items: { id: string; type: 'message' | 'chat' }[]) {
    return this.api.purgeDeleted!(items);
  }

  /** Clear chat: removes the messages so far for me only; the chat stays in the list. */
  async clearChat(conversationId: string) {
    const c = await this.serverAction(() => this.api.clearChat!(conversationId));
    await this.store.upsertConversations([c]);
    return c;
  }

  /** Delete chat: clears and hides it for me only. */
  async deleteChat(conversationId: string) {
    const c = await this.api.deleteChat!(conversationId);
    await this.store.upsertConversations([c]);
    return c;
  }

  /** "Apply for both": a chat theme everyone in the chat sees (null removes it). Online only. */
  async setSharedTheme(conversationId: string, theme: SetSharedChatTheme['theme']) {
    const c = await this.serverAction(() => this.api.setSharedTheme!(conversationId, theme));
    await this.store.upsertConversations([c]);
    void this.runSync();
    return c;
  }

  /** Disappearing messages timer (seconds, or null for off). */
  async setDisappearing(conversationId: string, seconds: number | null) {
    const c = await this.api.setDisappearing!(conversationId, seconds);
    await this.store.upsertConversations([c]);
    void this.runSync();
    return c;
  }

  async retry(clientId: string): Promise<void> {
    await this.store.retry(clientId);
    if (await this.store.work.pollCreate(clientId)) await this.store.work.retry(clientId, 'poll');
    void this.outbox.kick();
  }

  async discard(clientId: string): Promise<void> {
    if (await this.store.work.pollCreate(clientId)) {
      const m = await this.store.getMessage(clientId);
      await this.store.work.discard(clientId, 'poll');
      if (m) this.store.notifyMessages(m.conversationId);
      return;
    }
    const files = await this.store.pendingFiles(clientId);
    await this.store.discardUnsent(clientId);
    files.forEach((f) => deleteLocalFile(f.localUri));
  }

  /** Signed link to view or download an attachment (valid for a few minutes). */
  attachmentUrl(attachmentId: string): Promise<string> {
    return this.api.attachmentUrl(attachmentId).then((r) => r.url);
  }

  /** Records reading locally right away, then acknowledges to the server when possible. */
  async markRead(conversationId: string, upToSequence: number): Promise<void> {
    if (upToSequence <= 0 || !(await this.store.markReadLocally(conversationId, upToSequence)))
      return;
    if (!this._state.networkUp || this.session.state !== 'active') return; // re-acked from read_up_to after next sync (planned)
    const req = { conversationId, kind: 'read' as const, upToSequence };
    try {
      await (this.realtime?.state === 'connected'
        ? this.realtime.ackReceipt(req)
        : this.api.ackReceipt(req));
    } catch {
      // Best effort: the local watermark is kept and unread counts stay correct on this device.
    }
  }

  setTyping(conversationId: string, typing: boolean, activity?: TypingActivity): void {
    this.realtime?.setTyping(conversationId, typing, activity);
  }

  /** Says "recording" or "uploading a file" in a chat until the returned function is called. */
  showActivity(conversationId: string, activity: TypingActivity): () => void {
    const say = () => this.setTyping(conversationId, true, activity);
    say();
    const t = setInterval(say, TYPING_REFRESH_MS);
    return () => {
      clearInterval(t);
      this.setTyping(conversationId, false);
    };
  }

  /** Typing indicators from other members (realtime only; nothing is shown offline). */
  onTyping(listener: (e: TypingEvent) => void): () => void {
    return this.realtime?.events.on('typing', listener) ?? (() => undefined);
  }

  /** Toggles your reaction; queued like a send, so it works offline. */
  async toggleReaction(clientId: string, emoji: string): Promise<void> {
    await this.store.toggleReaction(clientId, emoji);
    void this.outbox.kick();
  }

  private async reactOne(req: SetReactionRequest): Promise<Message> {
    if (this.realtime?.state === 'connected') {
      try {
        return await this.realtime.setReaction(req);
      } catch (err) {
        if (!(err instanceof TransportError) || err.kind !== 'network') throw err;
      }
    }
    return this.api.setReaction(req);
  }

  private async sendOne(req: SendMessageRequest): Promise<SendMessageAck> {
    if (this.realtime?.state === 'connected') {
      try {
        return await this.realtime.sendMessage(req);
      } catch (err) {
        if (!(err instanceof TransportError) || err.kind !== 'network') throw err;
        // fall through to REST; same clientMessageId so the server dedupes if both arrived
      }
    }
    return this.api.sendMessage(req);
  }

  private async runSync(): Promise<void> {
    this.patch({ syncing: true });
    try {
      await this.sync.syncAll();
      this.syncAttempt = 0;
      this.patch({ syncing: false, lastSyncAt: new Date().toISOString(), lastSyncError: null });
    } catch (err) {
      const e = err instanceof TransportError ? err : new TransportError(String(err), 'network');
      this.patch({ syncing: false, lastSyncError: e.message });
      if (e.isAuth) return this.handleAuthError(e);
      this.syncAttempt++;
      if (this.syncTimer) clearTimeout(this.syncTimer);
      this.syncTimer = setTimeout(() => void this.resume(), backoffDelay(this.syncAttempt));
    }
  }

  private async handleAuthError(_err: TransportError): Promise<void> {
    if (this.authTimer) return; // a retry is already waiting
    const before = this.session.current?.accessToken;
    const token = await this.session.refresh();
    if (token && token !== before) {
      this.authAttempt = 0;
      this.realtime?.reconnect();
      void this.resume();
    } else if (this.session.state === 'active') {
      // The refresh didn't get through (offline, server busy): keep the session, try again.
      this.authAttempt++;
      this.authTimer = setTimeout(() => {
        this.authTimer = null;
        void this.handleAuthError(_err);
      }, backoffDelay(this.authAttempt));
    }
    this.recompute();
  }
  private authAttempt = 0;
  private authTimer: ReturnType<typeof setTimeout> | null = null;

  private async refreshPending(): Promise<void> {
    this.patch({ pending: await this.store.pendingCount() });
  }

  private patch(p: Partial<EngineState>): void {
    this._state = { ...this._state, ...p };
    this.recompute();
  }

  private recompute(): void {
    const s = this._state;
    const connectivity: Connectivity =
      this.session.state === 'demo'
        ? 'noServer'
        : this.session.state === 'expired'
          ? 'sessionExpired'
          : !s.networkUp
            ? 'offline'
            : s.socket === 'connected' || !this.realtime
              ? 'online'
              : 'connecting';
    this._state = { ...s, connectivity };
    this.events.emit('state', this._state);
  }
}
