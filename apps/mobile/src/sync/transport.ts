import { reportPlanBlock } from '../lib/planBlock';
import { securityNoticeOf, throughGate } from '../lib/securityGate';
import { reportSafety, safetyStore } from '../lib/safetyLock';
import { reportMaintenance } from '../lib/systemNotices';
import {
  type CalendyFile,
  type JourneyFile,
  type TemporaryView,
  type CallLogFilter,
  type LeaveVoicemailRequest,
  type CallLogPage,
  type CallLogSummary,
  apiBaseFor,
  apiUrl,
  ERROR_CODES,
  type SystemNotices,
  type Appearance,
  type AppearanceState,
  type LanguageCode,
  type LanguageState,
  type NetworkSignupRequest,
  type AdminOverview,
  type AuditPage,
  type AuditQuery,
  type InviteMemberRequest,
  AccountInvitation,
  InvitationResult,
  InvitedMember,
  type UserSummary,
  type UpdateProfileRequest,
  type MyRichProfile,
  type ProfilePeopleKind,
  type ProfilePeopleList,
  type RichProfile,
  type LinkPreview,
  type UpdateRichProfile,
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
  type UpdateTranscriptRequest,
  type AiTranslation,
  type ConfirmAiProposalRequest,
  type SummaryRange,
  type Attachment,
  type Approval,
  type Bookmark,
  type CreateApprovalRequest,
  type CreateTaskRequest,
  type DecideApprovalRequest,
  type Task,
  type UpdateTaskRequest,
  type CreatePollRequest,
  type CreateScheduledMessageRequest,
  type PostingPolicy,
  type ScheduledMessage,
  type UpdateScheduledMessageRequest,
  type MyPollVote,
  type AttachmentUrl,
  type CreateUploadRequest,
  type UploadTicket,
  type VaultUploadRequest,
  type AckReceiptRequest,
  type Call,
  type CallJoinResponse,
  type CallRingingEvent,
  type JoinCallRequest,
  type CallMedia,
  type CallsConfig,
  type ChatThemeId,
  type ChatThemePolicy,
  type ChatThemeState,
  type ChatThemeChange,
  type ChatThemeImageUpload,
  type ZoneThemeChange,
  type ZoneThemeState,
  zoneThemeChangeRequest,
  chatThemeChangeRequest,
  type IconStudioState,
  type SaveIconCollection,
  type MessageEditHistory,
  type EditPollRequest,
  type UpdateApprovalRequest,
  type UpdateConversationRequest,
  type MessageEditingPolicy,
  type MessageEditingState,
  type CallAppearance,
  type FaceFilterId,
  type CallBackgroundChoice,
  type CallBackgroundPolicyInput,
  type CallBackgroundState,
  type CallCaptionResponse,
  type CallMinutesResponse,
  type ChatExportAccess,
  type ChatExportRequest,
  type GenerateMinutesRequest,
  type MeetingMinutes,
  type MinutesConfig,
  type MinutesDocumentQuery,
  type UpdateMinutesRequest,
  type IntegrationTestResult,
  type IntegrationValues,
  type IntegrationView,
  type ModerationActionRequest,
  type ModerationQueue,
  type ModerationReport,
  type NetworkAdminView,
  type NetworkSuspensions,
  type ReportStatus,
  type Recording,
  type RecordingKind,
  type RecordingList,
  type FileList,
  type DeleteFilesResult,
  type UserStatus,
  type DndSchedule,
  type PresenceInfo,
  type PresenceSettings,
  type PresenceView,
  type ListFilesQuery,
  type Conversation,
  type CreateConversationRequest,
  type CreateMeetingRequest,
  type BookingPage,
  type CreateBookingPageRequest,
  type UpdateBookingPageRequest,
  type FindTimesRequest,
  type FindTimesResponse,
  type Meeting,
  type RsvpResponse,
  type SeriesScope,
  type RecentSearches,
  type SearchResponse,
  type SearchType,
  type UpdateMeetingRequest,
  type MyWorkingHours,
  type WorkingHours,
  type NotifyLevel,
  type PushStatus,
  type RegisterPushTokenRequest,
  type EditMessageRequest,
  type ErrorCode,
  type LoginRequest,
  type LoginResponse,
  type Message,
  type Receipt,
  type SendMessageAck,
  type SendMessageRequest,
  type Session,
  type SetReactionRequest,
  type SyncRequest,
  type SyncResponse,
  type GreetingPolicy,
  type GreetingPolicyState,
  type FileSharingState,
  type ChatBackgroundAdjust,
  type CallSoundPrefs,
  type VoiceEffectPrefs,
  type NotificationPrefsPatch,
  type NotificationHealth,
  type NotificationPrefsState,
  type MessageTranslation,
  type TranslationPrefs,
  type TranslationPrefsState,
  type TranslationStatus,
  type TestNotificationResult,
  type CallServerDiagnostics,
  type CallDiagnosticSession,
  type RecentlyDeletedAction,
  type RecentlyDeletedActionResult,
  type RecentlyDeletedList,
  type SetSharedChatTheme,
  coverFramingQuery,
  type CoverFraming,
  type TeamStatusResponse,
  type DeleteNotificationsRequest,
  type DeleteNotificationsResult,
  type DeleteChatsResult,
  type DeleteForEveryonePreview,
  type DeletedConversationList,
  type DeletePersonChatsResult,
  type PersonChatList,
  type PurgeConversationsResult,
  type SearchHas,
  type FileType,
} from '@sampledge/contracts';

import { downloadDocument, putFileBytes } from '../lib/localFiles';
import type {
  ListNotificationsQuery,
  ListNotificationsResponse,
  MarkNotificationsReadRequest,
  MarkNotificationsReadResponse,
} from './notificationTypes';

import { networkAllows } from '../lib/networkSpace';
/** Paths the chat spaces calls may use (docs/chat-spaces.md). */
const CHAT_SPACES_PATH = /^\/v1\/(conversations\/my-|reminders|me\/chat-prefs)/;

/** Why a request failed, in terms the offline queue can act on. */
export interface TaskQuery {
  scope: 'mine' | 'created' | 'conversation' | 'all';
  conversationId?: string;
  status?: 'active' | 'done' | 'any';
}

export interface ApprovalQuery {
  scope: 'to_decide' | 'requested' | 'conversation' | 'all';
  conversationId?: string;
  status?: 'pending' | 'decided' | 'any';
}

function workQuery(q: TaskQuery | ApprovalQuery): string {
  const p = new URLSearchParams({ scope: q.scope });
  if (q.conversationId) p.set('conversationId', q.conversationId);
  if (q.status) p.set('status', q.status);
  return p.toString();
}

export class TransportError extends Error {
  constructor(
    message: string,
    readonly kind: 'network' | 'api' | 'not_configured',
    readonly code?: ErrorCode,
    readonly retryAfterMs?: number,
    /** The server's `details`, e.g. `{ reason: 'password_change_required' }`. */
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'TransportError';
  }

  get retryable(): boolean {
    if (this.kind === 'network') return true;
    if (this.kind === 'not_configured') return true; // stays queued until a server is connected
    return this.code ? ERROR_CODES[this.code].retryable : false;
  }

  get isAuth(): boolean {
    return this.code === 'SESSION_EXPIRED' || this.code === 'UNAUTHENTICATED';
  }
}

/** GET /v1/search parameters (operators typed in the box are resolved before this). */
export interface SearchParams {
  q?: string;
  types?: SearchType[];
  from?: string;
  in?: string;
  hasFile?: boolean;
  /** Has a link, image, GIF or voice message (docs/search.md). */
  has?: SearchHas;
  /** Only files of this type, and messages that carry one. */
  fileType?: FileType;
  after?: string;
  before?: string;
  limit?: number;
  offset?: number;
}

export interface StatusMediaMeta {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}
export interface PostMediaMeta extends StatusMediaMeta {
  durationMs?: number;
  width?: number;
  height?: number;
}
/** Group chats (docs/groups.md): icon, permissions, admins, invite links, Message info. */
const GROUP_PATH =
  /^\/v1\/(conversations\/[\w-]+\/(icon|group-settings|invite|members\/[\w-]+\/role)|group-invites\/[\w-]+(\/join)?|messages\/[\w-]+\/(seen|reactions))$/;
const WORKSPACE_ADMIN_PATH =
  /^\/v1\/(workspace\/access|admin\/super-admins|admin\/people|admin\/role-permissions|admin\/integration-hub|admin\/groups|admin\/calendar\/keys|me\/integrations|apps)(\/|$|\?)/;

/** A picked file for Your Voice, still on this phone. */
export interface UploadFile {
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}
export interface VoiceUploadFile extends UploadFile {
  route: 'org' | 'platform';
}

export type NetworkMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export interface DeviceRegistration {
  deviceId: string;
  name: string;
  platform: 'ios' | 'android';
}

/** The REST surface the mobile app uses. */
export interface ApiTransport {
  /** A Session, or a two-step challenge to finish with verifyMfa. */
  login(req: LoginRequest): Promise<LoginResponse>;
  verifyMfa(challengeId: string, code: string): Promise<Session>;
  /** Swaps the one-time code from a single sign-on return for the session. */
  ssoExchange(code: string, codeVerifier: string): Promise<Session>;
  refresh(refreshToken: string): Promise<Session>;
  /** Work session → its SampConnect Network session (linked once). */
  /** `token`: the work session's (when the showing space is Network and its session ended). */
  linkNetwork(req: { device: DeviceRegistration }, token?: string): Promise<Session>;
  /** Free personal SampConnect Network account. */
  signUpPersonal(req: NetworkSignupRequest): Promise<Session>;
  /** Any SampConnect Network call (`/v1/network/...`): the screens read and act through it. */
  network<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Any Client Inbox call (`/v1/inbox/...`, `/v1/connectors...`). */
  inbox<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Tasks & Approvals hub (`/v1/tasks`, `/v1/projects`, `/v1/approvals`, `/v1/boards`, `/v1/work/...`). */
  work<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Your own sign-in security: two-step, history, other devices, rules (docs/sign-in.md). */
  mfa<T = unknown>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T>;
  /** Your Voice: submissions, ideas and the workspace's desk (docs/your-voice.md). */
  support<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Uploads a file for a submission or reply; answers its attachment id. */
  voiceUpload(base: '/v1/voice' | '/v1/voice-desk', file: VoiceUploadFile): Promise<string>;
  /** Community Hub (`/v1/hub...`, docs/community-hub.md); file links made absolute. */
  hub<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Uploads a file for a post or a channel's cover; answers its attachment id. */
  hubUpload(file: UploadFile): Promise<string>;
  /** Where a report of Community Hub is downloaded from. */
  hubSource(path: string): Promise<{ url: string; headers: Record<string, string> }>;
  /** Scan Profile (`/v1/me/scan-card...`, `/v1/me/scanned...`, `/v1/scan/...`); photo links made absolute. */
  scan<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** CareerSpace + SocialSphere calls (endorsements, uploads, AI writer, social side). */
  identity<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  identityPutFile(path: string, localUri: string, contentType: string): Promise<string>;
  /** Someone's card as a vCard (text), for Save contact. */
  scanVcard(code: string): Promise<string>;
  /** Calendar & Meetings (`/v1/schedule/...`, `/v1/booking-pages/...`). */
  schedule<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Birthdays, wishes and achievements (`/v1/celebrations/...`). */
  celebrations<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** My Journey (`/v1/journey...`, docs/my-journey.md). */
  journey<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  journeyUpload(name: string, mimeType: string, localUri: string): Promise<JourneyFile>;
  /** Where a file or report of My Journey is read, and the header that allows it. */
  journeySource(path: string): Promise<{ url: string; headers: Record<string, string> }>;
  /** My Calendar and the occasion theme rules (`/v1/calendy...`, docs/my-calendy.md). */
  calendy<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  calendyUpload(name: string, mimeType: string, localUri: string): Promise<CalendyFile>;
  calendyFile(fileId: string): Promise<{ url: string; headers: Record<string, string> }>;
  /** Knowledge Hub: your notebooks, notes and pages (`/v1/knowledge/...`). */
  knowledge<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Vault: your documents and received files (`/v1/vault...`, docs/vault.md). */
  vault<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  live<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  livePicture(path: string): Promise<{ uri: string; headers: Record<string, string> }>;
  liveCover(liveId: string, uri: string): Promise<void>;
  /** A picture for a comment; the comment then names it. */
  liveAddPicture(liveId: string, uri: string): Promise<{ pictureId: string }>;
  /** Uploads a file on this phone into the Vault. */
  vaultUpload(req: VaultUploadRequest, localUri: string): Promise<Attachment>;
  /** Contacts (`/v1/contacts...`); photo links made absolute. */
  contacts<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /**
   * Archived Chats, Favourites and reminders (docs/chat-spaces.md): /v1/conversations/my-*,
   * /v1/reminders, /v1/me/chat-prefs.
   */
  chatSpaces<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Games in chats (docs/games.md). */
  games<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Loop components in chats (docs/loop-components.md): edits, history, my vote, responses. */
  loop<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Brain Performance Center (docs/brain-performance.md); work accounts only. */
  brainPerformance?<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Avatar Studio (docs/avatar-studio.md). */
  avatarStudio?<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** GIFs (docs/gifs.md): /v1/gifs/*, /v1/me/gifs*, /v1/admin/gifs. */
  gifs?<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** What you made in the Creative Studio (docs/creative-studio.md). */
  creative?<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Stores a picture for the studio; returns its lasting link. */
  uploadCreative?(
    meta: { fileName: string; mimeType: string; sizeBytes: number },
    localUri: string,
  ): Promise<string>;
  /** Temporary messages: view, close, keep (docs/temporary-messages.md). */
  temporary?<T = unknown>(messageId: string, action: 'view' | 'view/close' | 'keep'): Promise<T>;
  /** Streaks, XP and rewards (docs/streaks.md). */
  streaks?<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Social publishing (docs/social-publishing.md). */
  social?<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Upload a photo or video for social publishing; returns the ready attachment id. */
  uploadSocialMedia?(
    meta: {
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      width?: number | null;
      height?: number | null;
      durationMs?: number | null;
    },
    localUri: string,
    /** Whose posts it is for: my own, or the company's (docs/company-social.md). */
    base?: string,
  ): Promise<string>;
  workspaceAdmin<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Group chats: icon, permissions, admins, invite links, Message info (docs/groups.md). */
  groups<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Manage storage and Administration → Storage (docs/storage-quotas.md). */
  storage<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Business side: access, business profile and CRM (docs/business.md). */
  business<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T>;
  /** Makes a server path (like an export link) absolute for this server. */
  absoluteUrl(path: string): string;
  /** Uploads a status photo or video; returns its attachment id for POST /v1/network/statuses. */
  uploadStatusMedia(meta: StatusMediaMeta, localUri: string): Promise<string>;
  /** Uploads a post's photo, video, audio or document (works from a work session too). */
  uploadPostMedia(meta: PostMediaMeta, localUri: string): Promise<string>;
  sendMessage(req: SendMessageRequest): Promise<SendMessageAck>;
  sync(req: SyncRequest): Promise<SyncResponse>;
  ackReceipt(req: AckReceiptRequest): Promise<Receipt>;
  editMessage(messageId: string, req: EditMessageRequest): Promise<Message>;
  /** Delete for everyone (default) or only for me. */
  deleteMessage(messageId: string, scope?: 'me' | 'everyone'): Promise<Message>;
  setReaction(req: SetReactionRequest): Promise<Message>;
  /** Ticket, bytes, complete. Returns the ready attachment. */
  /** `queued`: sent by the outbox, which answers the security gate itself. */
  uploadFile(req: CreateUploadRequest, localUri: string, queued?: boolean): Promise<Attachment>;
  /** Short-lived signed download URL, absolute. */
  attachmentUrl(attachmentId: string): Promise<AttachmentUrl>;
  listUsers(): Promise<DirectoryUser[]>;
  /** Your own profile fields (PATCH /v1/me/profile); "" or null clears one. */
  updateProfile(req: UpdateProfileRequest): Promise<DirectoryUser>;
  /** A cropped, compressed square photo as a data URL (PUT /v1/me/avatar). */
  setAvatar(image: string): Promise<DirectoryUser>;
  removeAvatar(): Promise<DirectoryUser>;
  /** Rich profile: someone's (GET /v1/profiles/:id) or yours with privacy ('me'). */
  richProfile(userId: string | 'me'): Promise<RichProfile | MyRichProfile>;
  /** Your own profile the way somebody else sees it (docs/network.md → Privacy). */
  profilePreview?(as: 'public' | 'member' | 'connection'): Promise<RichProfile>;
  /** The preview card for a link in a message (GET /v1/link-preview); null when none. */
  linkPreview?(url: string): Promise<LinkPreview | null>;
  /** Recently Deleted, Undo, Delete chat and disappearing messages (docs/messaging.md). */
  recentlyDeleted?(): Promise<RecentlyDeletedList>;
  restoreDeleted?(items: RecentlyDeletedAction['items']): Promise<RecentlyDeletedActionResult>;
  purgeDeleted?(items: RecentlyDeletedAction['items']): Promise<RecentlyDeletedActionResult>;
  deleteChat?(conversationId: string): Promise<Conversation>;
  clearChat?(conversationId: string): Promise<Conversation>;
  setDisappearing?(conversationId: string, seconds: number | null): Promise<Conversation>;
  setSharedTheme?(
    conversationId: string,
    theme: SetSharedChatTheme['theme'],
  ): Promise<Conversation>;
  /** Followers, following or connections of a profile ('me' for yours). */
  profilePeople(userId: string | 'me', kind: ProfilePeopleKind): Promise<ProfilePeopleList>;
  updateRichProfile(req: UpdateRichProfile): Promise<MyRichProfile>;
  /** A cropped, compressed cover photo as a data URL (PUT /v1/me/banner). */
  setBanner(image: string): Promise<MyRichProfile>;
  /** The whole cover picture (local JPEG) uploaded raw, with its framing. */
  uploadCover(localUri: string, framing: CoverFraming): Promise<MyRichProfile>;
  removeBanner(): Promise<MyRichProfile>;
  changeEmail(email: string, currentPassword: string): Promise<MyRichProfile>;
  listNotifications(q?: ListNotificationsQuery): Promise<ListNotificationsResponse>;
  markNotificationsRead(req: MarkNotificationsReadRequest): Promise<MarkNotificationsReadResponse>;
  /** POST /v1/notifications/done: dealt with (or cleared); leaves Home, stays in history. */
  markNotificationsDone?(req: {
    notificationIds: string[];
  }): Promise<MarkNotificationsReadResponse>;
  /** POST /v1/notifications/unread and /archive: unread again; put away, or brought back. */
  markNotificationsUnread?(req: {
    notificationIds: string[];
  }): Promise<MarkNotificationsReadResponse>;
  archiveNotifications?(req: {
    notificationIds: string[];
    archived: boolean;
  }): Promise<MarkNotificationsReadResponse>;
  /** POST /v1/notifications/delete: some, or all ({ all: true }). Permanent. */
  deleteNotifications?(req: DeleteNotificationsRequest): Promise<DeleteNotificationsResult>;
  /** Delete controls for chats, groups and channels (docs/delete-controls.md). */
  deleteChats?(conversationIds: string[]): Promise<DeleteChatsResult>;
  previewDeleteForEveryone?(conversationId: string): Promise<DeleteForEveryonePreview>;
  deleteForEveryone?(conversationId: string): Promise<DeleteForEveryonePreview>;
  listDeletedConversations?(): Promise<DeletedConversationList>;
  /** Members → Delete chats: a person's one-to-one chats, deleted for both, account kept. */
  listPersonChats?(userId: string): Promise<PersonChatList>;
  deletePersonChats?(
    userId: string,
    body: { conversationIds: string[]; reason: string },
  ): Promise<DeletePersonChatsResult>;
  restoreDeletedConversation?(conversationId: string): Promise<Conversation>;
  purgeDeletedConversations?(conversationIds: string[]): Promise<PurgeConversationsResult>;
  setNotifyLevel(conversationId: string, level: NotifyLevel): Promise<Conversation>;
  pushStatus(): Promise<PushStatus>;
  registerPushToken(req: RegisterPushTokenRequest): Promise<PushStatus>;
  callsConfig(): Promise<CallsConfig>;
  /** Your chat theme, the organization's rules and the theme in effect. */
  getChatTheme(): Promise<ChatThemeState>;
  setChatTheme(themeId: ChatThemeId | null): Promise<ChatThemeState>;
  /** One change to your chat themes (all chats, one chat, My themes, favourites). */
  changeChatTheme(change: ChatThemeChange): Promise<ChatThemeState>;
  /** Trinity Theme Studio's library: yours and the organization's (docs/trinity-themes.md). */
  getZoneThemes(): Promise<ZoneThemeState>;
  changeZoneThemes(change: ZoneThemeChange): Promise<ZoneThemeState>;
  /** Uploads a prepared JPEG for one of your own themes. */
  uploadChatThemeImage(localUri: string): Promise<ChatThemeImageUpload>;
  /** Notification studio: a tone of your own (raw audio), and deleting one. */
  uploadNotificationTone(
    localUri: string,
    mimeType: string,
    name: string,
    fallback: string,
  ): Promise<NotificationPrefsState>;
  deleteNotificationTone(id: string): Promise<NotificationPrefsState>;
  /** An absolute address for an API path (pictures in your own themes). */
  mediaUrl(path: string): string;
  /** The workspace's icon rules and icons, your collections and uploads (docs/iconverse.md). */
  getIcons(): Promise<IconStudioState>;
  saveIconCollection(id: string, c: SaveIconCollection): Promise<IconStudioState>;
  deleteIconCollection(id: string): Promise<IconStudioState>;
  /** Your app palette and light/dark mode, synced across devices (null until chosen). */
  getAppearance(): Promise<AppearanceState>;
  setAppearance(a: Appearance): Promise<AppearanceState>;
  /** Your app language, synced across devices (null: follow each device). */
  getLanguage(): Promise<LanguageState>;
  setLanguage(language: LanguageCode | null): Promise<LanguageState>;
  /** Owners and admins: the default theme and which themes people may choose. */
  setChatThemePolicy(policy: ChatThemePolicy): Promise<ChatThemeState>;
  /** The organization's message editing rules and what they mean for you. */
  getMessageEditing(): Promise<MessageEditingState>;
  /** Owners and admins (messages.manage): editing on/off, time limit, history audience. */
  setMessageEditing(policy: MessageEditingPolicy): Promise<MessageEditingState>;
  /** Every version of an edited message, oldest first. */
  messageHistory(messageId: string): Promise<MessageEditHistory>;
  editPoll(messageId: string, req: EditPollRequest): Promise<Message>;
  updateConversation(conversationId: string, req: UpdateConversationRequest): Promise<Conversation>;
  updateApproval(approvalId: string, req: UpdateApprovalRequest): Promise<Approval>;
  /** Greeting card rules: on/off and hidden categories. */
  getGreetingPolicy(): Promise<GreetingPolicyState>;
  /** Owners and admins. */
  setGreetingPolicy(policy: GreetingPolicy): Promise<GreetingPolicyState>;
  /** File sharing rules: size limit, kinds of files (docs/file-sharing.md). */
  getFileSharing?(): Promise<FileSharingState>;
  /** Your background in calls, the organization rules and the branding for the company one. */
  getCallBackground(): Promise<CallBackgroundState>;
  setCallBackground(choice: CallBackgroundChoice): Promise<CallBackgroundState>;
  /** Sends a JPEG kept on this device as your own background (selects it). */
  uploadCallBackground(localUri: string, name?: string): Promise<CallBackgroundState>;
  removeCallBackgroundImage(imageId?: string): Promise<CallBackgroundState>;
  setCallAppearance(appearance: CallAppearance): Promise<CallBackgroundState>;
  setFilterFavourites(favourites: FaceFilterId[]): Promise<CallBackgroundState>;
  /** My notification settings: categories, tones, volume, priority people (docs/notifications.md). */
  getNotificationPrefs(): Promise<NotificationPrefsState>;
  /** Translation preferences (docs/translation.md). */
  getTranslationPrefs(): Promise<TranslationPrefsState>;
  setTranslationPrefs(prefs: TranslationPrefs): Promise<TranslationPrefsState>;
  /** Whether an admin set up message translation. */
  translationStatus(): Promise<TranslationStatus>;
  /** One message into one language, for you only (never a new message). */
  translateMessage(messageId: string, targetLanguage: string): Promise<MessageTranslation>;
  setNotificationPrefs(prefs: NotificationPrefsPatch): Promise<NotificationPrefsState>;
  /** Sends a test notification to this phone (or all my devices), now or after a delay. */
  testNotification(
    category: string,
    allDevices?: boolean,
    delaySeconds?: number,
  ): Promise<TestNotificationResult>;
  /** Why notifications would or wouldn't reach me outside the app (Settings → Notifications). */
  notificationHealth(): Promise<NotificationHealth>;
  /** My ringtones and call sound settings (same on every device). */
  getCallSounds(): Promise<CallSoundPrefs>;
  setCallSounds(prefs: CallSoundPrefs): Promise<CallSoundPrefs>;
  getVoiceEffects(): Promise<VoiceEffectPrefs>;
  setVoiceEffects(prefs: VoiceEffectPrefs): Promise<VoiceEffectPrefs>;
  /** "Test calls": the server's checks, and a private test room on the call server. */
  callDiagnostics(): Promise<CallServerDiagnostics>;
  callDiagnosticSession(): Promise<CallDiagnosticSession>;
  addOrganizationCallBackground(localUri: string, name?: string): Promise<CallBackgroundState>;
  removeOrganizationCallBackground(imageId: string): Promise<CallBackgroundState>;
  /** Owners and admins: the organization default and whether the company background is required. */
  setCallBackgroundPolicy(policy: CallBackgroundPolicyInput): Promise<CallBackgroundState>;
  minutesConfig(): Promise<MinutesConfig>;
  callMinutes(callId: string): Promise<CallMinutesResponse>;
  generateMinutes(callId: string, req: GenerateMinutesRequest): Promise<MeetingMinutes>;
  listMinutes(conversationId: string): Promise<MeetingMinutes[]>;
  updateMinutes(minutesId: string, req: UpdateMinutesRequest): Promise<MeetingMinutes>;
  shareMinutes(minutesId: string): Promise<MeetingMinutes>;
  deleteMinutes(minutesId: string): Promise<void>;
  /** Saves the minutes as PDF or Word on this device; returns where. */
  downloadMinutes(minutesId: string, q: MinutesDocumentQuery, fileName: string): Promise<string>;
  chatExportAccess(conversationId: string): Promise<ChatExportAccess>;
  /** Saves the conversation as PDF, Word or text on this device; returns where. */
  exportChat(conversationId: string, req: ChatExportRequest, fileName: string): Promise<string>;
  /** A finished Analytics & Insights report (docs/insights.md → Reports); returns the file. */
  insightsReportFile(runId: string, fileName: string): Promise<string>;
  /** A file a Business page makes (a report as PDF or Excel); returns it on this device. */
  businessFile?(path: string, fileName: string): Promise<string>;
  activeCalls(): Promise<Call[]>;
  getCall(callId: string): Promise<Call>;
  startCall(conversationId: string, media: CallMedia, device?: string): Promise<CallJoinResponse>;
  /** `answer`: accepting a ring, so only the first of my devices gets in (docs/calls.md). */
  joinCall(callId: string, req?: JoinCallRequest): Promise<CallJoinResponse>;
  /** Calls ringing for me right now, to ring again after a reload or a lost connection. */
  ringingCalls?(): Promise<CallRingingEvent[]>;
  callAction(callId: string, action: 'leave' | 'decline' | 'end' | 'presence'): Promise<Call>;
  /** This phone shows the incoming call: the caller hears "Ringing" (docs/call-status.md). */
  confirmRinging?(callId: string): Promise<void>;
  /** POST /v1/calls/:id/voicemail: a voice message after an unanswered call (docs/call-status.md). */
  leaveVoicemail?(callId: string, req: LeaveVoicemailRequest): Promise<Call>;
  /** POST /v1/calls/:id/voicemail/listened. */
  voicemailListened?(callId: string): Promise<void>;
  /** A DM with someone you already talk to returns the existing conversation. */
  createConversation(req: CreateConversationRequest): Promise<Conversation>;
  getConversation(conversationId: string): Promise<Conversation>;
  /** Join a public channel. */
  joinConversation(conversationId: string): Promise<Conversation>;
  addMembers(conversationId: string, userIds: readonly string[]): Promise<Conversation>;
  /** Removing yourself is leaving. */
  removeMember(conversationId: string, userId: string): Promise<void>;
  setArchived(conversationId: string, archived: boolean): Promise<Conversation>;
  /** Your signed-in device sessions, newest activity first. */
  listDevices(): Promise<DeviceSession[]>;
  revokeDevice(sessionId: string): Promise<void>;
  /** Ends this device session on the server (also drops its push token). */
  logout(): Promise<void>;
  /** Your meetings overlapping [from, to) (max 62 days), cancelled ones included. */
  listMeetings(from: string, to: string): Promise<Meeting[]>;
  getMeeting(meetingId: string): Promise<Meeting>;
  createMeeting(req: CreateMeetingRequest): Promise<Meeting>;
  updateMeeting(meetingId: string, req: UpdateMeetingRequest): Promise<Meeting>;
  /** `scope: 'series'` cancels every upcoming meeting of a recurring series. */
  cancelMeeting(meetingId: string, scope?: SeriesScope): Promise<Meeting>;
  /** `scope: 'series'` answers for every upcoming meeting of a recurring series. */
  rsvp(
    meetingId: string,
    response: Exclude<RsvpResponse, 'pending'>,
    scope?: SeriesScope,
  ): Promise<Meeting>;
  findTimes(req: FindTimesRequest): Promise<FindTimesResponse>;
  getWorkingHours(): Promise<MyWorkingHours>;
  setWorkingHours(hours: WorkingHours): Promise<MyWorkingHours>;
  /** Recordings library, newest first; page with `before` = the previous page's nextBefore. */
  listRecordings(q: RecordingsQuery): Promise<RecordingList>;
  /** GET /v1/calls/history: your call log (both call engines), newest first. */
  callLog(q: { filter: CallLogFilter; before?: string; limit?: number }): Promise<CallLogPage>;
  /** GET /v1/calls/history/summary: missed calls since Calls was last opened. */
  callLogSummary(): Promise<CallLogSummary>;
  /** POST /v1/calls/history/seen: clears the missed-calls badge on every device. */
  callLogSeen(): Promise<CallLogSummary>;
  /** POST /v1/calls/history/remove: takes calls off your own log. */
  callLogRemove(callIds: string[]): Promise<CallLogSummary>;
  /** POST /v1/calls/history/clear: empties your call log. */
  callLogClear(): Promise<CallLogSummary>;
  /** GET /v1/files: every file in conversations you can read, newest first. */
  listFiles(q: ListFilesQuery): Promise<FileList>;
  /** POST /v1/files/delete: deletes files for everyone in the chat (dryRun only checks). */
  deleteFiles(attachmentIds: string[], dryRun: boolean): Promise<DeleteFilesResult>;
  /** PUT /v1/me/status: replaces your availability and custom status. */
  setStatus(status: UserStatus): Promise<PresenceInfo>;
  /** PUT /v1/me/dnd-schedule: replaces your quiet hours. */
  setDndSchedule(schedule: DndSchedule): Promise<PresenceInfo>;
  /** Presence of these people as you may see it (docs/presence.md). */
  lookupPresence(userIds: string[]): Promise<PresenceView[]>;
  getPresenceSettings(): Promise<PresenceSettings>;
  setPresenceSettings(s: PresenceSettings): Promise<PresenceSettings>;
  /** Team status: organization members or your connections, with presence (docs/team-status.md). */
  getTeamStatus(): Promise<TeamStatusResponse>;
  setTeamFavourite(userId: string, favourite: boolean): Promise<{ favourites: string[] }>;
  /** Pins or unpins for everyone in the conversation; returns the updated message. */
  pinMessage(messageId: string, pinned: boolean): Promise<Message>;
  /** Messages you saved for later, newest first. */
  listBookmarks(): Promise<Bookmark[]>;
  setBookmark(messageId: string, saved: boolean): Promise<void>;
  createPoll(conversationId: string, req: CreatePollRequest): Promise<Message>;
  /** Replaces your choice; [] withdraws it. Returns the message with new counts. */
  votePoll(messageId: string, optionIds: string[]): Promise<Message>;
  myPollVote(messageId: string): Promise<MyPollVote>;
  closePoll(messageId: string): Promise<Message>;
  /** Your own scheduled messages (scheduled and failed unless a status is given). */
  listScheduled(conversationId?: string): Promise<ScheduledMessage[]>;
  scheduleMessage(
    conversationId: string,
    req: CreateScheduledMessageRequest,
  ): Promise<ScheduledMessage>;
  updateScheduled(id: string, req: UpdateScheduledMessageRequest): Promise<ScheduledMessage>;
  cancelScheduled(id: string): Promise<ScheduledMessage>;
  sendScheduledNow(id: string): Promise<ScheduledMessage>;
  setPostingPolicy(conversationId: string, policy: PostingPolicy): Promise<Conversation>;
  /** PUT /v1/conversations/:id/forwarding (private channels and groups). */
  setForwarding(conversationId: string, allowed: boolean): Promise<Conversation>;
  /** PUT (or with null, DELETE) /v1/conversations/:id/background: the shared chat picture. */
  setConversationBackground(
    conversationId: string,
    body: { attachmentId: string; adjust: ChatBackgroundAdjust } | null,
  ): Promise<Conversation>;
  listTasks(q: TaskQuery): Promise<Task[]>;
  getTask(taskId: string): Promise<Task>;
  createTask(req: CreateTaskRequest): Promise<Task>;
  updateTask(taskId: string, req: UpdateTaskRequest): Promise<Task>;
  listApprovals(q: ApprovalQuery): Promise<Approval[]>;
  getApproval(approvalId: string): Promise<Approval>;
  createApproval(req: CreateApprovalRequest): Promise<Approval>;
  decideApproval(approvalId: string, req: DecideApprovalRequest): Promise<Approval>;
  cancelApproval(approvalId: string): Promise<Approval>;
  listBookingPages(): Promise<BookingPage[]>;
  /** Universal Search: only what you may open (docs/search.md). */
  search(q: SearchParams): Promise<SearchResponse>;
  getRecentSearches(): Promise<RecentSearches>;
  /** `saving` only to turn remembering on or off. */
  setRecentSearches(recent: readonly string[], saving?: boolean): Promise<RecentSearches>;
  createBookingPage(req: CreateBookingPageRequest): Promise<BookingPage>;
  updateBookingPage(id: string, req: UpdateBookingPageRequest): Promise<BookingPage>;
  deleteBookingPage(id: string): Promise<{ deleted: true }>;
  getBranding(): Promise<BrandingView>;
  adminOverview(): Promise<AdminOverview>;
  auditLog(q: AuditQuery): Promise<AuditPage>;
  /** Answers the person and what became of their invitation email (docs/email.md). */
  inviteMember(req: InviteMemberRequest): Promise<InvitedMember>;
  invitations(): Promise<AccountInvitation[]>;
  invitationAction(userId: string, action: 'resend' | 'revoke'): Promise<InvitationResult>;
  resetMemberMfa(userId: string): Promise<void>;
  /** A temporary password; they choose their own at next sign-in (docs/console-admin.md). */
  resetMemberPassword(
    userId: string,
    temporaryPassword: string,
  ): Promise<{ signedOutDevices: number }>;
  /** Your own password; your other devices are signed out. */
  changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<{ signedOutDevices: number }>;
  listAllDevices(): Promise<DeviceSession[]>;
  saveBranding(input: BrandingInput): Promise<BrandingView>;
  aiStatus(): Promise<AiStatus>;
  setAiEnabled(enabled: boolean): Promise<AiStatus>;
  aiSummarize(conversationId: string, range: SummaryRange): Promise<AiSummary>;
  aiSummarizeMeeting(meetingId: string): Promise<AiMeetingSummary>;
  aiReplies(conversationId: string): Promise<AiSuggestedReplies>;
  aiSearch(req: AiSearchRequest): Promise<AiSearchResponse>;
  aiAsk(req: AiAskRequest): Promise<AiAskResponse>;
  aiTranslate(messageId: string, targetLanguage: string): Promise<AiTranslation>;
  aiDigest(req: AiDigestRequest): Promise<AiDigest>;
  aiPropose(conversationId: string, text: string): Promise<AiProposal>;
  aiConfirm(proposalId: string, req: ConfirmAiProposalRequest): Promise<AiProposal>;
  aiDismiss(proposalId: string): Promise<AiProposal>;
  aiTranscript(attachmentId: string, queue?: boolean): Promise<AiTranscript>;
  updateTranscript(attachmentId: string, req: UpdateTranscriptRequest): Promise<AiTranscript>;
  translateTranscript(attachmentId: string, language: string): Promise<AiTranscript>;
  deleteRecording(recordingId: string): Promise<void>;
  startCallRecording(callId: string): Promise<Call>;
  stopCallRecording(callId: string): Promise<Call>;
  /** Live captions: a few seconds of my own microphone, sent as raw audio; returns the text. */
  transcribeCaption(callId: string, clip: Blob): Promise<CallCaptionResponse>;
  /** Let a guest in from the lobby, or turn them away (anyone in the call; first answer wins). */
  lobbyDecision(callId: string, guestId: string, decision: 'admit' | 'deny'): Promise<Call>;
  /** Switch the call between voice and video for everyone (anyone in the call). */
  switchCallMedia?(callId: string, media: 'audio' | 'video'): Promise<Call>;
  /** "Add people": ring more people into the call. */
  inviteToCall?(callId: string, userIds: readonly string[]): Promise<Call>;
  /** Mute someone or take them out of the call (caller and moderators). */
  moderateCall?(callId: string, userId: string, action: 'mute' | 'remove'): Promise<Call>;
  guestLink(meetingId: string, guestId: string): Promise<{ url: string }>;
  resendGuestInvite(meetingId: string, guestId: string): Promise<void>;
  /** Administration, Integrations (integrations.manage): settings stored in the database. */
  listIntegrations(): Promise<IntegrationView[]>;
  saveIntegration(
    id: string,
    enabled: boolean,
    values: IntegrationValues,
  ): Promise<IntegrationView>;
  testIntegration(id: string, values?: IntegrationValues): Promise<IntegrationTestResult>;
  resetIntegration(id: string): Promise<IntegrationView>;
  /** Administration → SampConnect Network (members.manage); `canModerate` for platform operators. */
  networkAdmin(): Promise<NetworkAdminView>;
  /** Platform operators: every SampConnect Network report, and suspensions. */
  moderationQueue(status: ReportStatus): Promise<ModerationQueue>;
  moderationAct(reportId: string, body: ModerationActionRequest): Promise<ModerationReport>;
  networkSuspensions(): Promise<NetworkSuspensions>;
  restoreSuspension(kind: 'users' | 'communities', id: string): Promise<void>;
  /** Console Admin area (docs/console-admin.md): any route under /v1/platform/, and your own plan. */
  platformRequest<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T>;
  complianceRequest<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T>;
  /** Maintenance and announcements (docs/maintenance.md). */
  systemNotices(): Promise<SystemNotices>;
  dismissAnnouncement(id: string): Promise<void>;
  /** Threat protection (docs/security.md): only the /v1/security routes. */
  securityRequest<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T>;
  /** Platform safety: your standing, reports and appeals (docs/safety.md). */
  safetyRequest<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T>;
  /** Call recordings, transcripts and notes (docs/call-records.md). */
  callRecordsRequest<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T>;
}

/** A signed-in device session, from GET /v1/devices. */
export interface RecordingsQuery {
  conversationId?: string;
  kind?: RecordingKind;
  before?: string;
  limit?: number;
}

export type { Recording };

export interface DeviceSession {
  sessionId: string;
  userId: string;
  deviceId: string;
  name: string;
  platform: string;
  createdAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
  /** The session making the request (this phone). */
  current: boolean;
}

export interface DirectoryUser {
  userId: string;
  displayName: string;
  email: string;
  role: string;
  title: string | null;
  status: string;
  /** Live presence as you may see it (null = hidden from you). */
  presence?: PresenceView | null;
  /** Profile photo as a full URL (resolved against the server address), or null for initials. */
  avatarUrl?: string | null;
  department?: string | null;
  phone?: string | null;
  bio?: string | null;
  /** IANA time zone, e.g. "Asia/Kolkata". */
  timeZone?: string | null;
  /** Availability and custom status (absent on older servers). */
  userStatus?: UserStatus | null;
  /** Quiet hours, when set. */
  dndSchedule?: DndSchedule | null;
}

export interface HttpTransportOptions {
  /** The server address people sign in with (the API is under its /api; either form works). */
  baseUrl: string;
  getAccessToken: () => Promise<string | undefined>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** A SampConnect Network session: organization-only routes are refused without a request. */
  networkSpace?: boolean;
  /**
   * In the Work space: the linked SampConnect Network session's token, for `/v1/network/...`
   * (statuses, your network profile, people…), which the server refuses with a work token.
   * undefined when the network was never opened on this device.
   */
  getNetworkToken?: () => Promise<string | undefined>;
}

/** fetch-based client for the SampConnect API (`/v1/...`). */
const structuredCopy = <T>(v: T): T =>
  v && typeof v === 'object' ? (JSON.parse(JSON.stringify(v)) as T) : v;

export class HttpTransport implements ApiTransport {
  private readonly fetchImpl: typeof fetch;
  /** The API base: the server address plus /api. */
  private readonly base: string;

  /** Reads on their way, by account and path. */
  private readonly reading = new Map<string, Promise<unknown>>();

  /**
   * Something changed on the server: a read already on its way may carry the old answer, so the
   * next one asks again instead of joining it.
   */
  forgetReads(): void {
    this.reading.clear();
  }

  constructor(private readonly opts: HttpTransportOptions) {
    this.base = apiBaseFor(opts.baseUrl);
    safetyStore.server(this.base);
    this.fetchImpl = opts.fetchImpl ?? ((...a) => fetch(...a));
  }

  login(req: LoginRequest): Promise<LoginResponse> {
    return this.request('POST', '/v1/auth/login', req, false);
  }

  verifyMfa(challengeId: string, code: string): Promise<Session> {
    return this.request('POST', '/v1/auth/mfa/verify', { challengeId, code }, false);
  }

  ssoExchange(code: string, codeVerifier: string): Promise<Session> {
    return this.request('POST', '/v1/auth/sso/exchange', { code, codeVerifier }, false);
  }

  refresh(refreshToken: string): Promise<Session> {
    return this.request('POST', '/v1/auth/refresh', { refreshToken }, false);
  }

  linkNetwork(req: { device: DeviceRegistration }, token?: string): Promise<Session> {
    return this.request('POST', '/v1/network/link', req, true, token);
  }

  signUpPersonal(req: NetworkSignupRequest): Promise<Session> {
    return this.request('POST', '/v1/network/public/signup', req, false);
  }

  network<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/(network\/|connect\/people(\?|$))/.test(path))
      throw new Error(`Not a network path: ${path}`);
    return this.request<T>(method, path, body).then((r) => withAbsoluteMedia(r, this.base));
  }

  mfa<T = unknown>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/auth\/(mfa(\/|$)|(sign-ins|sign-out-others|session-policy)$)/.test(path))
      throw new Error(`Not a sign-in security path: ${path}`);
    return this.request<T>(method, path, body);
  }

  work<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (
      !/^\/v1\/(tasks|projects|approvals|boards|approval-templates|work|analytics)(\/|\?|$)/.test(
        path,
      )
    )
      throw new Error(`Not a work path: ${path}`);
    return this.request<T>(method, path, body).then((r) => withAbsoluteMedia(r, this.base));
  }

  /** Client Inbox and its channels (`/v1/inbox/...`, `/v1/connectors...`). */
  inbox<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!path.startsWith('/v1/inbox/') && !path.startsWith('/v1/connectors'))
      throw new Error(`Not an inbox path: ${path}`);
    return this.request<T>(method, path, body);
  }

  schedule<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (
      !path.startsWith('/v1/schedule/') &&
      !path.startsWith('/v1/booking-pages/') &&
      path !== '/v1/booking-profile'
    )
      throw new Error(`Not a calendar path: ${path}`);
    return this.request<T>(method, path, body);
  }

  support<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/voice(-desk)?\//.test(path)) throw new Error(`Not a Your Voice path: ${path}`);
    return this.request<T>(method, path, body);
  }

  async voiceUpload(base: '/v1/voice' | '/v1/voice-desk', file: VoiceUploadFile): Promise<string> {
    return this.uploadTo(`${base}/uploads`, file);
  }

  hub<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/hub(?=[/?]|$)/.test(path)) throw new Error(`Not a Community Hub path: ${path}`);
    return this.request<T>(method, path, body).then((r) => withAbsoluteMedia(r, this.base));
  }

  async hubSource(path: string): Promise<{ url: string; headers: Record<string, string> }> {
    return {
      url: apiUrl(this.base, path),
      headers: { authorization: `Bearer ${(await this.opts.getAccessToken()) ?? ''}` },
    };
  }

  hubUpload(file: UploadFile): Promise<string> {
    return this.uploadTo('/v1/hub/uploads', file);
  }

  /** Asks for a place, sends the bytes and says it is complete. */
  private async uploadTo(path: string, { uri, ...meta }: UploadFile): Promise<string> {
    const ticket = await this.request<UploadTicket>('POST', path, meta);
    await this.putRaw(ticket.uploadUrl, uri, 'application/octet-stream');
    await this.request(
      'POST',
      `/v1/uploads/${encodeURIComponent(ticket.uploadId)}/complete`,
      undefined,
    );
    return ticket.attachment.attachmentId;
  }

  scan<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/(me\/scan-card|me\/scanned|scan\/)/.test(path))
      throw new Error(`Not a Scan Profile path: ${path}`);
    return this.request<T>(method, path, body).then((r) => withAbsolutePhotos(r, this.base));
  }

  async scanVcard(code: string): Promise<string> {
    const token = await this.opts.getAccessToken();
    const res = await this.fetchImpl(
      apiUrl(this.base, `/v1/scan/cards/${encodeURIComponent(code)}/vcard`),
      { headers: token ? { authorization: `Bearer ${token}` } : {} },
    ).catch((e: Error) => {
      throw new TransportError(e.message, 'network');
    });
    if (!res.ok) throw new TransportError(`HTTP ${res.status}`, 'api', 'NOT_FOUND');
    return res.text();
  }

  /** Contacts (`/v1/contacts...`); photo links made absolute. */
  contacts<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (
      path !== '/v1/contacts' &&
      !path.startsWith('/v1/contacts/') &&
      !path.startsWith('/v1/contacts?')
    )
      throw new Error(`Not a contacts path: ${path}`);
    return this.request<T>(method, path, body).then((r) => withAbsoluteMedia(r, this.base));
  }

  /** Knowledge Hub (`/v1/knowledge/...`, docs/knowledge-hub.md). */
  knowledge<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!path.startsWith('/v1/knowledge/')) throw new Error(`Not a Knowledge Hub path: ${path}`);
    // File links (pictures, attachments) come as API paths; the phone needs them absolute.
    return this.request<T>(method, path, body).then((r) => withAbsoluteMedia(r, this.base));
  }

  /** My Journey (`/v1/journey...`). */
  journey<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/journey(?=[/?]|$)/.test(path)) throw new Error(`Not a My Journey path: ${path}`);
    // Photos of the people you share with come as API paths; the phone needs them absolute.
    return this.request<T>(method, path, body).then((r) => withAbsoluteMedia(r, this.base));
  }

  /** A picture or file for My Journey; it stays once the goal, board or day using it is saved. */
  async journeyUpload(name: string, mimeType: string, localUri: string): Promise<JourneyFile> {
    const body = await this.putRaw('/v1/journey/files', localUri, mimeType, 'POST', {
      'x-file-name': encodeURIComponent(name),
    });
    return JSON.parse(body) as JourneyFile;
  }

  async journeySource(path: string): Promise<{ url: string; headers: Record<string, string> }> {
    return {
      url: apiUrl(this.base, `/v1/journey/${path}`),
      headers: { authorization: `Bearer ${(await this.opts.getAccessToken()) ?? ''}` },
    };
  }

  /** My Calendar and the occasion theme rules (`/v1/calendy...`). */
  calendy<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/calendy(?=[/?]|$)/.test(path)) throw new Error(`Not a My Calendar path: ${path}`);
    // Guests' photos come as API paths; the phone needs them absolute.
    return this.request<T>(method, path, body).then((r) => withAbsoluteMedia(r, this.base));
  }

  /** A document for an event in My Calendar; it is attached when the event is saved. */
  async calendyUpload(name: string, mimeType: string, localUri: string): Promise<CalendyFile> {
    const body = await this.putRaw('/v1/calendy/files', localUri, mimeType, 'POST', {
      'x-file-name': encodeURIComponent(name),
    });
    return JSON.parse(body) as CalendyFile;
  }

  /** Where such a document is read, for the people the event is for. */
  async calendyFile(fileId: string): Promise<{ url: string; headers: Record<string, string> }> {
    return {
      url: apiUrl(this.base, `/v1/calendy/files/${encodeURIComponent(fileId)}`),
      headers: { authorization: `Bearer ${(await this.opts.getAccessToken()) ?? ''}` },
    };
  }

  /** VibeLive (`/v1/network/live...`, docs/vibelive.md). */
  live<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    return this.request<T>(method, `/v1/network/live${path}`, body).then((r) =>
      withAbsoluteMedia(r, this.base),
    );
  }

  /** A broadcast's picture is only for people who may watch it, so it is asked for signed in. */
  async livePicture(path: string): Promise<{ uri: string; headers: Record<string, string> }> {
    return {
      uri: apiUrl(this.base, `/v1/network/live${path}`),
      headers: { authorization: `Bearer ${(await this.opts.getAccessToken()) ?? ''}` },
    };
  }

  async liveCover(liveId: string, uri: string): Promise<void> {
    await this.putRaw(`/v1/network/live/${liveId}/cover`, uri, 'image/jpeg');
  }

  async liveAddPicture(liveId: string, uri: string): Promise<{ pictureId: string }> {
    return JSON.parse(
      await this.putRaw(`/v1/network/live/${liveId}/pictures`, uri, 'image/jpeg'),
    ) as { pictureId: string };
  }

  /** Vault (`/v1/vault...`, docs/vault.md). */
  vault<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/vault(\/|\?|$)/.test(path)) throw new Error(`Not a Vault path: ${path}`);
    return this.request<T>(method, path, body);
  }

  async vaultUpload(req: VaultUploadRequest, localUri: string): Promise<Attachment> {
    const ticket = await this.request<UploadTicket>('POST', '/v1/vault/uploads', req);
    await this.putRaw(ticket.uploadUrl, localUri, 'application/octet-stream');
    return this.request(
      'POST',
      `/v1/vault/uploads/${encodeURIComponent(ticket.uploadId)}/complete`,
      undefined,
    );
  }

  /** Birthdays, wishes and achievements (`/v1/celebrations/...`). */
  celebrations<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!path.startsWith('/v1/celebrations/')) throw new Error(`Not a celebrations path: ${path}`);
    // Photos (people, cards, certificates) come as API paths; the phone needs them absolute.
    const abs = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(abs);
      if (!v || typeof v !== 'object') return v;
      const o: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>))
        o[k] =
          typeof x === 'string' && /(avatarUrl|imageUrl|photoUrl)$/i.test(k) && x.startsWith('/')
            ? apiUrl(this.base, x)
            : abs(x);
      return o;
    };
    return this.request<T>(method, path, body).then((r) => abs(r) as T);
  }

  groups<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!GROUP_PATH.test(path)) throw new Error(`Not a group path: ${path}`);
    return this.request<T>(method, path, body);
  }

  /** Super admins, integration hub, groups and My integrations (docs/workspace-admins.md). */
  workspaceAdmin<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!WORKSPACE_ADMIN_PATH.test(path)) throw new Error(`Not a workspace admin path: ${path}`);
    return this.request<T>(method, path, body);
  }

  storage<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/(storage\/me|admin\/storage)(\/|$|\?)/.test(path))
      throw new Error(`Not a storage path: ${path}`);
    return this.request<T>(method, path, body);
  }

  business<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/business(\/|$|\?)/.test(path)) throw new Error(`Not a Business path: ${path}`);
    return this.request<T>(method, path, body);
  }

  absoluteUrl(path: string): string {
    return apiUrl(this.base, path);
  }

  /** Games in chats (docs/games.md). */
  games<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    // Games in chats, the Games hub (docs/games-hub.md), the Brain Arena (docs/brain-arena.md) and
    // the rankings (docs/rankings.md), and Rewards & Benefits (docs/rewards-benefits.md).
    if (
      !/^\/v1\/(conversations\/[^/]+\/games|messages\/[^/]+\/game|(?:games|brain|rankings|benefits)(\/[^?]*)?(\?.*)?)$/.test(
        path,
      )
    )
      throw new Error(`Not a games path: ${path}`);
    // Boards, rooms and player cards carry photo paths (`/v1/avatars/...`): make them absolute.
    return this.request<T>(method, path, body).then((r) => withAbsolutePhotos(r, this.base));
  }

  loop<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/messages\/[^/]+\/loop(\/(history|mine|responses))?(\?.*)?$/.test(path))
      throw new Error(`Not a Loop path: ${path}`);
    return this.request<T>(method, path, body);
  }

  /** Brain Performance Center (docs/brain-performance.md); work accounts only. */
  brainPerformance<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/brain\/performance(\/[^?]*)?(\?.*)?$/.test(path))
      throw new Error(`Not a Brain Performance path: ${path}`);
    return this.request<T>(method, path, body).then((r) => withAbsolutePhotos(r, this.base));
  }

  /** Avatar Studio (docs/avatar-studio.md). */
  avatarStudio<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/avatar-studio(\/[^?]*)?(\?.*)?$/.test(path))
      throw new Error(`Not an Avatar Studio path: ${path}`);
    return this.request<T>(method, path, body);
  }

  /**
   * GIFs (docs/gifs.md). Media links stay server paths (they are signed and sent back as
   * they are); screens make them absolute with mediaUrl when drawing.
   */
  gifs<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/(gifs|me\/gifs|admin\/gifs)(\/[^?]*)?(\?.*)?$/.test(path))
      throw new Error(`Not a GIF path: ${path}`);
    return this.request<T>(method, path, body);
  }

  creative<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^(items(\/[a-f0-9]{24})?|library|brand|sent|emails|links(\/[\w-]{16})?)$/.test(path))
      throw new Error(`Not a studio path: ${path}`);
    return this.request<T>(method, `/v1/creative/${path}`, body);
  }
  async uploadCreative(
    meta: { fileName: string; mimeType: string; sizeBytes: number },
    localUri: string,
  ): Promise<string> {
    const ticket = await this.request<UploadTicket>('POST', '/v1/creative/uploads', meta);
    await this.putRaw(ticket.uploadUrl, localUri, 'application/octet-stream');
    const done = await this.request<{ url: string }>(
      'POST',
      `/v1/creative/uploads/${encodeURIComponent(ticket.uploadId)}/done`,
      {},
    );
    return done.url;
  }

  /** Temporary messages (docs/temporary-messages.md). */
  async temporary<T = unknown>(
    messageId: string,
    action: 'view' | 'view/close' | 'keep',
  ): Promise<T> {
    const r = await this.request<T>(
      'POST',
      `/v1/messages/${encodeURIComponent(messageId)}/${action}`,
      undefined,
    );
    if (action !== 'view') return r;
    // File links are paths on the API unless PUBLIC_API_URL is set: make them absolute.
    const v = r as unknown as TemporaryView;
    return {
      ...v,
      files: v.files.map((f) => ({
        ...f,
        url: apiUrl(this.base, f.url),
        downloadUrl: f.downloadUrl ? apiUrl(this.base, f.downloadUrl) : null,
      })),
    } as unknown as T;
  }

  /** Streaks, XP and the rewards wallet (docs/streaks.md). */
  streaks<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/(streaks|rewards)(\/[^?]*)?(\?.*)?$/.test(path))
      throw new Error(`Not a streaks path: ${path}`);
    return this.request<T>(method, path, body).then((r) => withAbsolutePhotos(r, this.base));
  }

  /** Social publishing (docs/social-publishing.md). */
  social<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!/^\/v1\/(social-publishing|hub\/social)(\/[^?]*)?(\?.*)?$/.test(path))
      throw new Error(`Not a social publishing path: ${path}`);
    return this.request<T>(method, path, body);
  }

  async uploadSocialMedia(
    meta: {
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      width?: number | null;
      height?: number | null;
      durationMs?: number | null;
    },
    localUri: string,
    base = '/v1/social-publishing',
  ): Promise<string> {
    const ticket = await this.request<UploadTicket>('POST', `${base}/uploads`, meta);
    await this.putRaw(ticket.uploadUrl, localUri, 'application/octet-stream');
    const a = await this.request<{ attachmentId: string }>(
      'POST',
      `/v1/uploads/${encodeURIComponent(ticket.uploadId)}/complete`,
      undefined,
    );
    return a.attachmentId;
  }

  /** Archived Chats, Favourites and reminders (docs/chat-spaces.md). */
  chatSpaces<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (!CHAT_SPACES_PATH.test(path)) throw new Error(`Not a chat spaces path: ${path}`);
    return this.request<T>(method, path, body);
  }

  sendMessage(req: SendMessageRequest): Promise<SendMessageAck> {
    return this.request(
      'POST',
      `/v1/conversations/${encodeURIComponent(req.conversationId)}/messages`,
      req,
      true,
      undefined,
      false,
    );
  }

  sync(req: SyncRequest): Promise<SyncResponse> {
    return this.request('POST', '/v1/sync', req);
  }

  ackReceipt(req: AckReceiptRequest): Promise<Receipt> {
    return this.request('POST', '/v1/messages/receipts', req);
  }

  editMessage(messageId: string, req: EditMessageRequest): Promise<Message> {
    return this.request('PATCH', `/v1/messages/${encodeURIComponent(messageId)}`, req);
  }

  deleteMessage(messageId: string, scope: 'me' | 'everyone' = 'everyone'): Promise<Message> {
    return this.request(
      'DELETE',
      `/v1/messages/${encodeURIComponent(messageId)}?scope=${scope}`,
      undefined,
    );
  }

  recentlyDeleted(): Promise<RecentlyDeletedList> {
    return this.request('GET', '/v1/recently-deleted', undefined);
  }

  restoreDeleted(items: RecentlyDeletedAction['items']): Promise<RecentlyDeletedActionResult> {
    return this.request('POST', '/v1/recently-deleted/restore', { items });
  }

  purgeDeleted(items: RecentlyDeletedAction['items']): Promise<RecentlyDeletedActionResult> {
    return this.request('POST', '/v1/recently-deleted/purge', { items });
  }

  clearChat(conversationId: string): Promise<Conversation> {
    return this.request(
      'POST',
      `/v1/conversations/${encodeURIComponent(conversationId)}/clear`,
      {},
    );
  }

  deleteChat(conversationId: string): Promise<Conversation> {
    return this.request(
      'POST',
      `/v1/conversations/${encodeURIComponent(conversationId)}/delete-for-me`,
      undefined,
    );
  }

  setSharedTheme(
    conversationId: string,
    theme: SetSharedChatTheme['theme'],
  ): Promise<Conversation> {
    return this.request('PUT', `/v1/conversations/${encodeURIComponent(conversationId)}/theme`, {
      theme,
    });
  }

  setDisappearing(conversationId: string, seconds: number | null): Promise<Conversation> {
    return this.request(
      'PUT',
      `/v1/conversations/${encodeURIComponent(conversationId)}/disappearing`,
      { seconds },
    );
  }

  setReaction(req: SetReactionRequest): Promise<Message> {
    return this.request(
      req.op === 'add' ? 'PUT' : 'DELETE',
      `/v1/messages/${encodeURIComponent(req.messageId)}/reactions/${encodeURIComponent(req.emoji)}`,
      undefined,
    );
  }

  async uploadStatusMedia(meta: StatusMediaMeta, localUri: string): Promise<string> {
    const ticket = await this.request<UploadTicket>('POST', '/v1/network/status-media', meta);
    await this.putRaw(ticket.uploadUrl, localUri, 'application/octet-stream');
    // Finished by the same account that started it (the network one, also from Work).
    await this.request(
      'POST',
      `/v1/uploads/${encodeURIComponent(ticket.uploadId)}/complete`,
      undefined,
      true,
      await this.networkToken('/v1/network/status-media'),
    );
    return ticket.uploadId;
  }

  async uploadPostMedia(meta: PostMediaMeta, localUri: string): Promise<string> {
    const ticket = await this.request<UploadTicket>('POST', '/v1/network/posts/uploads', meta);
    await this.putRaw(ticket.uploadUrl, localUri, 'application/octet-stream');
    await this.request(
      'POST',
      `/v1/network/posts/uploads/${encodeURIComponent(ticket.uploadId)}/complete`,
      undefined,
    );
    return ticket.uploadId;
  }

  async uploadFile(
    req: CreateUploadRequest,
    localUri: string,
    queued = false,
  ): Promise<Attachment> {
    // A file that is still being checked, or waits for "send anyway", is already on the server.
    let uploadId = this.sentFiles.get(localUri);
    if (!uploadId) {
      const ticket = await this.request<UploadTicket>('POST', '/v1/uploads', req);
      await this.putRaw(ticket.uploadUrl, localUri, 'application/octet-stream');
      uploadId = ticket.uploadId;
    }
    this.sentFiles.set(localUri, uploadId);
    try {
      const done = await this.request<Attachment>(
        'POST',
        `/v1/uploads/${encodeURIComponent(uploadId)}/complete`,
        undefined,
        true,
        undefined,
        !queued,
      );
      this.sentFiles.delete(localUri);
      return done;
    } catch (e) {
      const err = e as TransportError;
      if (
        err.kind === 'api' &&
        err.code !== 'SCAN_PENDING' &&
        !securityNoticeOf(err.details)?.ackToken
      )
        this.sentFiles.delete(localUri);
      throw e;
    }
  }
  private readonly sentFiles = new Map<string, string>();

  private readonly acknowledge = (token: string) =>
    this.request('POST', '/v1/security/acknowledge', { token });

  /** Streams a file on this device as the raw request body. Returns the response text. */
  private putRaw(
    path: string,
    localUri: string,
    contentType: string,
    method: 'PUT' | 'POST' = 'PUT',
    extra: Record<string, string> = {},
  ): Promise<string> {
    return throughGate(
      () => this.putOnce(path, localUri, contentType, method, extra),
      this.acknowledge,
    );
  }

  private async putOnce(
    path: string,
    localUri: string,
    contentType: string,
    method: 'PUT' | 'POST' = 'PUT',
    extra: Record<string, string> = {},
  ): Promise<string> {
    const token = await this.opts.getAccessToken();
    if (!token) throw new TransportError('Not signed in', 'api', 'UNAUTHENTICATED');
    let res: { status: number; body: string };
    try {
      res = await putFileBytes(
        apiUrl(this.base, path),
        localUri,
        { authorization: `Bearer ${token}`, 'content-type': contentType, ...extra },
        method,
      );
    } catch (err) {
      throw new TransportError(err instanceof Error ? err.message : 'Upload failed', 'network');
    }
    if (res.status < 200 || res.status >= 300) {
      let error:
        | { code?: ErrorCode; message?: string; retryAfterMs?: number; details?: unknown }
        | undefined;
      try {
        error = (JSON.parse(res.body) as { error?: typeof error }).error;
      } catch {
        error = undefined;
      }
      throw new TransportError(
        error?.message ?? `Upload failed (HTTP ${res.status})`,
        'api',
        error?.code ?? codeForStatus(res.status),
        error?.retryAfterMs,
        error?.details,
      );
    }
    return res.body;
  }

  async attachmentUrl(attachmentId: string): Promise<AttachmentUrl> {
    const r = await this.request<AttachmentUrl>(
      'GET',
      `/v1/attachments/${encodeURIComponent(attachmentId)}/url`,
      undefined,
    );
    return { ...r, url: apiUrl(this.base, r.url) };
  }

  /** Member directory (needs directory.read; guests get FORBIDDEN). */
  listUsers(): Promise<DirectoryUser[]> {
    return this.request<DirectoryUser[]>('GET', '/v1/users', undefined).then((l) =>
      l.map((u) => this.withAvatar(u)),
    );
  }

  /** Photo paths come relative to the server; images need the full address. */
  private withAvatar<T extends { avatarUrl?: string | null }>(u: T): T {
    return u.avatarUrl ? { ...u, avatarUrl: apiUrl(this.base, u.avatarUrl) } : u;
  }

  updateProfile(req: UpdateProfileRequest): Promise<DirectoryUser> {
    return this.request<DirectoryUser>('PATCH', '/v1/me/profile', req).then((u) =>
      this.withAvatar(u),
    );
  }

  setAvatar(image: string): Promise<DirectoryUser> {
    return this.request<DirectoryUser>('PUT', '/v1/me/avatar', { image }).then((u) =>
      this.withAvatar(u),
    );
  }

  removeAvatar(): Promise<DirectoryUser> {
    return this.request<DirectoryUser>('DELETE', '/v1/me/avatar', undefined).then((u) =>
      this.withAvatar(u),
    );
  }

  private withProfileMedia<T extends RichProfile>(p: T): T {
    const link = (u: string | null | undefined) => (u ? ownServerLink(u, this.base) : null);
    return {
      ...p,
      avatarUrl: p.avatarUrl ? apiUrl(this.base, p.avatarUrl) : null,
      bannerUrl: p.bannerUrl ? apiUrl(this.base, p.bannerUrl) : null,
      // CareerSpace / SocialSphere photos, endorsers' photos and portfolio files.
      ...(p.identity
        ? {
            identity: {
              ...p.identity,
              photos: {
                career: link(p.identity.photos.career),
                social: link(p.identity.photos.social),
              },
              ...(p.identity.banners
                ? {
                    banners: {
                      career: p.identity.banners.career
                        ? {
                            ...p.identity.banners.career,
                            url: link(p.identity.banners.career.url)!,
                          }
                        : null,
                      social: p.identity.banners.social
                        ? {
                            ...p.identity.banners.social,
                            url: link(p.identity.banners.social.url)!,
                          }
                        : null,
                    },
                  }
                : {}),
            },
          }
        : {}),
      ...(p.endorsements ? { endorsements: withAbsoluteMedia(p.endorsements, this.base) } : {}),
      ...(p.media
        ? {
            media: Object.fromEntries(
              Object.entries(p.media).map(([k, v]) => [k, { ...v, url: link(v.url)! }]),
            ),
          }
        : {}),
    };
  }

  /**
   * CareerSpace calls (docs/identity.md): endorsements, AI writer and upload tickets. Answers
   * with photo links made absolute.
   */
  identity<T = unknown>(method: NetworkMethod, path: string, body?: unknown): Promise<T> {
    if (
      !/^\/v1\/(me\/endorsements\/|me\/profile\/uploads$|uploads\/[a-f0-9]{24}\/complete$|ai\/profile-writer$|ai\/status$|me\/mode-(photo|banner)\/|me\/social(\/highlights(\/order|\/[a-f0-9]{24})?)?$|profiles\/[\w-]+\/social(\/activity)?(\?[\w=.&:%-]*)?$|network\/posts\/uploads(\/[a-f0-9]{24}\/complete)?$)/.test(
        path,
      )
    )
      throw new Error(`Not a profile identity path: ${path}`);
    return this.request<T>(method, path, body).then((r) => withAbsoluteMedia(r, this.base));
  }

  /** Raw bytes of a picked file: a mode photo (answers your profile) or an upload ticket's file. */
  async identityPutFile(path: string, localUri: string, contentType: string): Promise<string> {
    if (
      !/^\/v1\/(me\/mode-(photo|banner)\/(career|social)(\?[\w=.&]*)?|(network\/posts\/)?uploads\/[a-f0-9]{24}\/content)$/.test(
        path,
      )
    )
      throw new Error(`Not a profile identity upload: ${path}`);
    return this.putRaw(path, localUri, contentType);
  }

  linkPreview(url: string): Promise<LinkPreview | null> {
    return this.request<{ preview: LinkPreview | null }>(
      'GET',
      `/v1/link-preview?url=${encodeURIComponent(url)}`,
      undefined,
    ).then((r) =>
      r.preview && r.preview.imageUrl?.startsWith('/')
        ? { ...r.preview, imageUrl: apiUrl(this.base, r.preview.imageUrl) }
        : r.preview,
    );
  }

  profilePreview(as: 'public' | 'member' | 'connection'): Promise<RichProfile> {
    return this.request<RichProfile>('GET', `/v1/me/profile/preview?as=${as}`, undefined).then(
      (p) => this.withProfileMedia(p),
    );
  }

  richProfile(userId: string | 'me'): Promise<RichProfile | MyRichProfile> {
    const path =
      userId === 'me' ? '/v1/me/profile/full' : `/v1/profiles/${encodeURIComponent(userId)}`;
    return this.request<RichProfile>('GET', path, undefined).then((p) => this.withProfileMedia(p));
  }

  profilePeople(userId: string | 'me', kind: ProfilePeopleKind): Promise<ProfilePeopleList> {
    return this.request<ProfilePeopleList>(
      'GET',
      `/v1/profiles/${encodeURIComponent(userId)}/people?kind=${kind}`,
      undefined,
    ).then((r) => withAbsoluteMedia(r, this.base));
  }

  updateRichProfile(req: UpdateRichProfile): Promise<MyRichProfile> {
    return this.request<MyRichProfile>('PATCH', '/v1/me/profile/full', req).then((p) =>
      this.withProfileMedia(p),
    );
  }

  setBanner(image: string): Promise<MyRichProfile> {
    return this.request<MyRichProfile>('PUT', '/v1/me/banner', { image }).then((p) =>
      this.withProfileMedia(p),
    );
  }

  async uploadCover(localUri: string, framing: CoverFraming): Promise<MyRichProfile> {
    const body = await this.putRaw(
      `/v1/me/banner/image?${coverFramingQuery(framing)}`,
      localUri,
      'image/jpeg',
    );
    return this.withProfileMedia(JSON.parse(body) as MyRichProfile);
  }

  removeBanner(): Promise<MyRichProfile> {
    return this.request<MyRichProfile>('DELETE', '/v1/me/banner', undefined).then((p) =>
      this.withProfileMedia(p),
    );
  }

  changeEmail(email: string, currentPassword: string): Promise<MyRichProfile> {
    return this.request<MyRichProfile>('PUT', '/v1/me/email', { email, currentPassword }).then(
      (p) => this.withProfileMedia(p),
    );
  }

  /** Mentions and replies addressed to you, newest first. */
  listNotifications(q: ListNotificationsQuery = {}): Promise<ListNotificationsResponse> {
    const params = new URLSearchParams();
    if (q.unread) params.set('unread', 'true');
    if (q.view) params.set('view', q.view);
    if (q.topic) params.set('topic', q.topic);
    if (q.before) params.set('before', q.before);
    if (q.limit) params.set('limit', String(q.limit));
    const qs = params.toString();
    return this.request<ListNotificationsResponse>(
      'GET',
      `/v1/notifications${qs ? `?${qs}` : ''}`,
      undefined,
    ).then((r) => withAbsoluteMedia(r, this.base));
  }

  /** Idempotent; returns your unread count after the change. */
  markNotificationsDone(req: {
    notificationIds: string[];
  }): Promise<MarkNotificationsReadResponse> {
    return this.request('POST', '/v1/notifications/done', req);
  }

  markNotificationsRead(req: MarkNotificationsReadRequest): Promise<MarkNotificationsReadResponse> {
    return this.request('POST', '/v1/notifications/read', req);
  }

  markNotificationsUnread(req: {
    notificationIds: string[];
  }): Promise<MarkNotificationsReadResponse> {
    return this.request('POST', '/v1/notifications/unread', req);
  }

  archiveNotifications(req: {
    notificationIds: string[];
    archived: boolean;
  }): Promise<MarkNotificationsReadResponse> {
    return this.request('POST', '/v1/notifications/archive', req);
  }

  deleteNotifications(req: DeleteNotificationsRequest): Promise<DeleteNotificationsResult> {
    return this.request('POST', '/v1/notifications/delete', req);
  }

  deleteChats(conversationIds: string[]): Promise<DeleteChatsResult> {
    return this.request('POST', '/v1/conversations/delete-for-me', { conversationIds });
  }

  previewDeleteForEveryone(conversationId: string): Promise<DeleteForEveryonePreview> {
    return this.request(
      'POST',
      `/v1/conversations/${encodeURIComponent(conversationId)}/delete-for-everyone`,
      { dryRun: true },
    );
  }

  deleteForEveryone(conversationId: string): Promise<DeleteForEveryonePreview> {
    return this.request(
      'POST',
      `/v1/conversations/${encodeURIComponent(conversationId)}/delete-for-everyone`,
      {},
    );
  }

  listDeletedConversations(): Promise<DeletedConversationList> {
    return this.request('GET', '/v1/conversations/deleted', undefined);
  }

  listPersonChats(userId: string): Promise<PersonChatList> {
    return this.request('GET', `/v1/admin/people/${encodeURIComponent(userId)}/chats`, undefined);
  }

  deletePersonChats(
    userId: string,
    body: { conversationIds: string[]; reason: string },
  ): Promise<DeletePersonChatsResult> {
    return this.request(
      'POST',
      `/v1/admin/people/${encodeURIComponent(userId)}/chats/delete`,
      body,
    );
  }

  restoreDeletedConversation(conversationId: string): Promise<Conversation> {
    return this.request(
      'POST',
      `/v1/conversations/deleted/${encodeURIComponent(conversationId)}/restore`,
      undefined,
    );
  }

  purgeDeletedConversations(conversationIds: string[]): Promise<PurgeConversationsResult> {
    return this.request('POST', '/v1/conversations/deleted/purge', { conversationIds });
  }

  setNotifyLevel(conversationId: string, level: NotifyLevel): Promise<Conversation> {
    return this.request(
      'PUT',
      `/v1/conversations/${encodeURIComponent(conversationId)}/notify-level`,
      {
        level,
      },
    );
  }

  /** Whether the server can send push, and whether this device session has a token stored. */
  pushStatus(): Promise<PushStatus> {
    return this.request('GET', '/v1/push/status', undefined);
  }

  /** Whether this deployment has a media server (calls are hidden when it does not). */
  getChatTheme(): Promise<ChatThemeState> {
    return this.request('GET', '/v1/me/chat-theme', undefined);
  }

  getIcons(): Promise<IconStudioState> {
    return this.request('GET', '/v1/me/icons', undefined);
  }

  saveIconCollection(id: string, c: SaveIconCollection): Promise<IconStudioState> {
    return this.request('PUT', `/v1/me/icons/collections/${id}`, c);
  }

  deleteIconCollection(id: string): Promise<IconStudioState> {
    return this.request('DELETE', `/v1/me/icons/collections/${id}`, undefined);
  }

  getAppearance(): Promise<AppearanceState> {
    return this.request('GET', '/v1/me/appearance', undefined);
  }

  setAppearance(a: Appearance): Promise<AppearanceState> {
    return this.request('PUT', '/v1/me/appearance', a);
  }

  getLanguage(): Promise<LanguageState> {
    return this.request('GET', '/v1/me/language', undefined);
  }

  setLanguage(language: LanguageCode | null): Promise<LanguageState> {
    return this.request('PUT', '/v1/me/language', { language });
  }

  setChatTheme(themeId: ChatThemeId | null): Promise<ChatThemeState> {
    return this.request('PUT', '/v1/me/chat-theme', { themeId });
  }

  changeChatTheme(change: ChatThemeChange): Promise<ChatThemeState> {
    const r = chatThemeChangeRequest(change);
    return this.request(r.method, r.path, r.body);
  }

  getZoneThemes(): Promise<ZoneThemeState> {
    return this.request('GET', '/v1/me/zone-themes', undefined);
  }

  changeZoneThemes(change: ZoneThemeChange): Promise<ZoneThemeState> {
    const r = zoneThemeChangeRequest(change);
    return this.request(r.method, r.path, r.body);
  }

  async uploadChatThemeImage(localUri: string): Promise<ChatThemeImageUpload> {
    const body = await this.putRaw('/v1/me/chat-theme-images', localUri, 'image/jpeg', 'POST');
    return JSON.parse(body) as ChatThemeImageUpload;
  }

  async uploadNotificationTone(
    localUri: string,
    mimeType: string,
    name: string,
    fallback: string,
  ): Promise<NotificationPrefsState> {
    const q = new URLSearchParams({ name: name.slice(0, 40) || 'My tone', fallback });
    const body = await this.putRaw(`/v1/me/notification-tones?${q}`, localUri, mimeType, 'POST');
    return JSON.parse(body) as NotificationPrefsState;
  }

  deleteNotificationTone(id: string): Promise<NotificationPrefsState> {
    return this.request('DELETE', `/v1/me/notification-tones/${encodeURIComponent(id)}`, undefined);
  }

  mediaUrl(path: string): string {
    return apiUrl(this.base, path);
  }

  setChatThemePolicy(policy: ChatThemePolicy): Promise<ChatThemeState> {
    return this.request('PUT', '/v1/admin/chat-themes', policy);
  }

  getMessageEditing(): Promise<MessageEditingState> {
    return this.request('GET', '/v1/message-editing', undefined);
  }

  setMessageEditing(policy: MessageEditingPolicy): Promise<MessageEditingState> {
    return this.request('PUT', '/v1/admin/message-editing', policy);
  }

  messageHistory(messageId: string): Promise<MessageEditHistory> {
    return this.request('GET', `/v1/messages/${encodeURIComponent(messageId)}/edits`, undefined);
  }

  editPoll(messageId: string, req: EditPollRequest): Promise<Message> {
    return this.request('PATCH', `/v1/messages/${encodeURIComponent(messageId)}/poll`, req);
  }

  updateConversation(
    conversationId: string,
    req: UpdateConversationRequest,
  ): Promise<Conversation> {
    return this.request('PATCH', `/v1/conversations/${encodeURIComponent(conversationId)}`, req);
  }

  updateApproval(approvalId: string, req: UpdateApprovalRequest): Promise<Approval> {
    return this.request('PATCH', `/v1/approvals/${encodeURIComponent(approvalId)}`, req);
  }

  getGreetingPolicy(): Promise<GreetingPolicyState> {
    return this.request('GET', '/v1/greetings/policy', undefined);
  }

  getFileSharing(): Promise<FileSharingState> {
    return this.request('GET', '/v1/file-sharing', undefined);
  }

  setGreetingPolicy(policy: GreetingPolicy): Promise<GreetingPolicyState> {
    return this.request('PUT', '/v1/admin/greetings', policy);
  }

  getCallBackground(): Promise<CallBackgroundState> {
    return this.request<CallBackgroundState>('GET', '/v1/me/call-background', undefined).then((s) =>
      this.withBackgroundUrl(s),
    );
  }

  setCallBackground(choice: CallBackgroundChoice): Promise<CallBackgroundState> {
    return this.request<CallBackgroundState>('PUT', '/v1/me/call-background', choice).then((s) =>
      this.withBackgroundUrl(s),
    );
  }

  async uploadCallBackground(localUri: string, name?: string): Promise<CallBackgroundState> {
    const q = name ? `?name=${encodeURIComponent(name)}` : '';
    const body = await this.putRaw(`/v1/me/call-backgrounds${q}`, localUri, 'image/jpeg', 'POST');
    return this.withBackgroundUrl(JSON.parse(body) as CallBackgroundState);
  }

  removeCallBackgroundImage(imageId?: string): Promise<CallBackgroundState> {
    return this.request<CallBackgroundState>(
      'DELETE',
      imageId
        ? `/v1/me/call-backgrounds/${encodeURIComponent(imageId)}`
        : '/v1/me/call-background/image',
      undefined,
    ).then((s) => this.withBackgroundUrl(s));
  }

  getTranslationPrefs(): Promise<TranslationPrefsState> {
    return this.request('GET', '/v1/me/translation', undefined);
  }

  setTranslationPrefs(prefs: TranslationPrefs): Promise<TranslationPrefsState> {
    return this.request('PUT', '/v1/me/translation', prefs);
  }

  translationStatus(): Promise<TranslationStatus> {
    return this.request('GET', '/v1/translation/status', undefined);
  }

  translateMessage(messageId: string, targetLanguage: string): Promise<MessageTranslation> {
    return this.request('POST', `/v1/translation/messages/${messageId}`, { targetLanguage });
  }

  getNotificationPrefs(): Promise<NotificationPrefsState> {
    return this.request('GET', '/v1/me/notification-prefs', undefined);
  }

  setNotificationPrefs(prefs: NotificationPrefsPatch): Promise<NotificationPrefsState> {
    return this.request('PUT', '/v1/me/notification-prefs', prefs);
  }

  testNotification(category: string, allDevices = false, delaySeconds = 0) {
    return this.request<TestNotificationResult>('POST', '/v1/me/notification-prefs/test', {
      category,
      allDevices,
      delaySeconds,
    });
  }

  notificationHealth(): Promise<NotificationHealth> {
    return this.request('GET', '/v1/me/notification-health', undefined);
  }

  getCallSounds(): Promise<CallSoundPrefs> {
    return this.request('GET', '/v1/me/call-sounds', undefined);
  }

  setCallSounds(prefs: CallSoundPrefs): Promise<CallSoundPrefs> {
    return this.request('PUT', '/v1/me/call-sounds', prefs);
  }

  getVoiceEffects(): Promise<VoiceEffectPrefs> {
    return this.request('GET', '/v1/me/voice-effects', undefined);
  }

  setVoiceEffects(prefs: VoiceEffectPrefs): Promise<VoiceEffectPrefs> {
    return this.request('PUT', '/v1/me/voice-effects', prefs);
  }

  callDiagnostics(): Promise<CallServerDiagnostics> {
    return this.request('GET', '/v1/me/call-diagnostics', undefined);
  }

  callDiagnosticSession(): Promise<CallDiagnosticSession> {
    return this.request('POST', '/v1/me/call-diagnostics/session', undefined);
  }

  setCallAppearance(appearance: CallAppearance): Promise<CallBackgroundState> {
    return this.request<CallBackgroundState>('PUT', '/v1/me/call-appearance', appearance).then(
      (s) => this.withBackgroundUrl(s),
    );
  }

  setFilterFavourites(favourites: FaceFilterId[]): Promise<CallBackgroundState> {
    return this.request<CallBackgroundState>('PUT', '/v1/me/camera-filters/favourites', {
      favourites,
    }).then((s) => this.withBackgroundUrl(s));
  }

  async addOrganizationCallBackground(
    localUri: string,
    name?: string,
  ): Promise<CallBackgroundState> {
    const q = name ? `?name=${encodeURIComponent(name)}` : '';
    const body = await this.putRaw(
      `/v1/admin/call-backgrounds/images${q}`,
      localUri,
      'image/jpeg',
      'POST',
    );
    return this.withBackgroundUrl(JSON.parse(body) as CallBackgroundState);
  }

  removeOrganizationCallBackground(imageId: string): Promise<CallBackgroundState> {
    return this.request<CallBackgroundState>(
      'DELETE',
      `/v1/admin/call-backgrounds/images/${encodeURIComponent(imageId)}`,
      undefined,
    ).then((s) => this.withBackgroundUrl(s));
  }

  setCallBackgroundPolicy(policy: CallBackgroundPolicyInput): Promise<CallBackgroundState> {
    return this.request<CallBackgroundState>('PUT', '/v1/admin/call-backgrounds', policy).then(
      (s) => this.withBackgroundUrl(s),
    );
  }

  minutesConfig(): Promise<MinutesConfig> {
    return this.request('GET', '/v1/minutes/config', undefined);
  }

  callMinutes(callId: string): Promise<CallMinutesResponse> {
    return this.request('GET', `/v1/calls/${encodeURIComponent(callId)}/minutes`, undefined);
  }

  generateMinutes(callId: string, req: GenerateMinutesRequest): Promise<MeetingMinutes> {
    return this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/minutes`, req);
  }

  async listMinutes(conversationId: string): Promise<MeetingMinutes[]> {
    const r = await this.request<{ items: MeetingMinutes[] }>(
      'GET',
      `/v1/minutes?conversationId=${encodeURIComponent(conversationId)}`,
      undefined,
    );
    return r.items;
  }

  updateMinutes(minutesId: string, req: UpdateMinutesRequest): Promise<MeetingMinutes> {
    return this.request('PATCH', `/v1/minutes/${encodeURIComponent(minutesId)}`, req);
  }

  shareMinutes(minutesId: string): Promise<MeetingMinutes> {
    return this.request('POST', `/v1/minutes/${encodeURIComponent(minutesId)}/share`, {});
  }

  async deleteMinutes(minutesId: string): Promise<void> {
    await this.request('DELETE', `/v1/minutes/${encodeURIComponent(minutesId)}`, undefined);
  }

  async downloadMinutes(
    minutesId: string,
    q: MinutesDocumentQuery,
    fileName: string,
  ): Promise<string> {
    const qs = new URLSearchParams({
      format: q.format ?? 'pdf',
      ...(q.template ? { template: q.template } : {}),
      ...(q.transcript ? { transcript: '1' } : {}),
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
    return this.document(
      `/v1/minutes/${encodeURIComponent(minutesId)}/document?${qs}`,
      'GET',
      undefined,
      fileName,
    );
  }

  chatExportAccess(conversationId: string): Promise<ChatExportAccess> {
    return this.request(
      'GET',
      `/v1/conversations/${encodeURIComponent(conversationId)}/export`,
      undefined,
    );
  }

  insightsReportFile(runId: string, fileName: string): Promise<string> {
    return this.document(
      `/v1/network/insights/hub/runs/${encodeURIComponent(runId)}/file`,
      'GET',
      undefined,
      fileName,
    );
  }

  businessFile(path: string, fileName: string): Promise<string> {
    return this.document(path, 'GET', undefined, fileName);
  }

  exportChat(conversationId: string, req: ChatExportRequest, fileName: string): Promise<string> {
    return this.document(
      `/v1/conversations/${encodeURIComponent(conversationId)}/export`,
      'POST',
      req,
      fileName,
    );
  }

  private async document(
    path: string,
    method: string,
    body: unknown,
    fileName: string,
  ): Promise<string> {
    // The same account that asked for the file (`request` picks it the same way).
    const token = (await this.networkToken(path)) ?? (await this.opts.getAccessToken());
    if (!token) throw new TransportError('Not signed in', 'api', 'UNAUTHENTICATED');
    try {
      return await downloadDocument(
        apiUrl(this.base, path),
        {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            ...(body ? { 'content-type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
        fileName,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Download failed';
      const status = (err as { status?: number }).status;
      // The API answered (a refusal): its own words. Otherwise the connection failed.
      throw status
        ? new TransportError(msg, 'api', codeForStatus(status))
        : new TransportError(msg, 'network');
    }
  }

  private withBackgroundUrl(s: CallBackgroundState): CallBackgroundState {
    const abs = (u: string) => apiUrl(this.base, u);
    return {
      ...s,
      customImageUrl: s.customImageUrl ? abs(s.customImageUrl) : null,
      uploads: (s.uploads ?? []).map((u) => ({ ...u, url: abs(u.url) })),
    };
  }

  callsConfig(): Promise<CallsConfig> {
    return this.request('GET', '/v1/calls/config', undefined);
  }

  /** Live calls in your conversations (for join banners). */
  async activeCalls(): Promise<Call[]> {
    const r = await this.request<Call[] | { calls: Call[] }>('GET', '/v1/calls/active', undefined);
    return Array.isArray(r) ? r : r.calls;
  }

  getCall(callId: string): Promise<Call> {
    return this.request('GET', `/v1/calls/${encodeURIComponent(callId)}`, undefined);
  }

  /** Starts a call, or joins the one already live in the conversation. */
  startCall(conversationId: string, media: CallMedia, device?: string): Promise<CallJoinResponse> {
    return this.request('POST', `/v1/conversations/${encodeURIComponent(conversationId)}/calls`, {
      media,
      ...(device ? { device } : {}),
    });
  }

  joinCall(callId: string, req: JoinCallRequest = {}): Promise<CallJoinResponse> {
    return this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/join`, req);
  }

  async ringingCalls(): Promise<CallRingingEvent[]> {
    const r = await this.request<CallRingingEvent[] | { calls: CallRingingEvent[] }>(
      'GET',
      '/v1/calls/ringing',
      undefined,
    );
    return Array.isArray(r) ? r : r.calls;
  }

  callAction(callId: string, action: 'leave' | 'decline' | 'end' | 'presence'): Promise<Call> {
    return this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/${action}`, {});
  }

  async confirmRinging(callId: string): Promise<void> {
    await this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/ringing`, {});
  }

  leaveVoicemail(callId: string, req: LeaveVoicemailRequest): Promise<Call> {
    return this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/voicemail`, req);
  }

  async voicemailListened(callId: string): Promise<void> {
    await this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/voicemail/listened`, {});
  }

  createConversation(req: CreateConversationRequest): Promise<Conversation> {
    return this.request('POST', '/v1/conversations', req);
  }

  getConversation(conversationId: string): Promise<Conversation> {
    return this.request(
      'GET',
      `/v1/conversations/${encodeURIComponent(conversationId)}`,
      undefined,
    );
  }

  joinConversation(conversationId: string): Promise<Conversation> {
    return this.request('POST', `/v1/conversations/${encodeURIComponent(conversationId)}/join`, {});
  }

  addMembers(conversationId: string, userIds: readonly string[]): Promise<Conversation> {
    return this.request('POST', `/v1/conversations/${encodeURIComponent(conversationId)}/members`, {
      userIds,
    });
  }

  removeMember(conversationId: string, userId: string): Promise<void> {
    return this.request(
      'DELETE',
      `/v1/conversations/${encodeURIComponent(conversationId)}/members/${encodeURIComponent(userId)}`,
      undefined,
    );
  }

  setArchived(conversationId: string, archived: boolean): Promise<Conversation> {
    return this.request('PATCH', `/v1/conversations/${encodeURIComponent(conversationId)}`, {
      archived,
    });
  }

  listDevices(): Promise<DeviceSession[]> {
    return this.request('GET', '/v1/devices', undefined);
  }

  revokeDevice(sessionId: string): Promise<void> {
    return this.request('DELETE', `/v1/devices/${encodeURIComponent(sessionId)}`, undefined);
  }

  logout(): Promise<void> {
    return this.request('POST', '/v1/auth/logout', {});
  }

  listMeetings(from: string, to: string): Promise<Meeting[]> {
    const q = new URLSearchParams({ from, to, includeCancelled: 'true' });
    return this.request('GET', `/v1/meetings?${q.toString()}`, undefined);
  }

  getMeeting(meetingId: string): Promise<Meeting> {
    return this.request('GET', `/v1/meetings/${encodeURIComponent(meetingId)}`, undefined);
  }

  createMeeting(req: CreateMeetingRequest): Promise<Meeting> {
    return this.request('POST', '/v1/meetings', req);
  }

  updateMeeting(meetingId: string, req: UpdateMeetingRequest): Promise<Meeting> {
    return this.request('PATCH', `/v1/meetings/${encodeURIComponent(meetingId)}`, req);
  }

  cancelMeeting(meetingId: string, scope: SeriesScope = 'occurrence'): Promise<Meeting> {
    return this.request('POST', `/v1/meetings/${encodeURIComponent(meetingId)}/cancel`, {
      scope,
    });
  }

  rsvp(
    meetingId: string,
    response: Exclude<RsvpResponse, 'pending'>,
    scope: SeriesScope = 'occurrence',
  ): Promise<Meeting> {
    return this.request('POST', `/v1/meetings/${encodeURIComponent(meetingId)}/rsvp`, {
      response,
      scope,
    });
  }

  findTimes(req: FindTimesRequest): Promise<FindTimesResponse> {
    return this.request('POST', '/v1/meetings/find-times', req);
  }

  getWorkingHours(): Promise<MyWorkingHours> {
    return this.request('GET', '/v1/me/working-hours', undefined);
  }

  setWorkingHours(hours: WorkingHours): Promise<MyWorkingHours> {
    return this.request('PUT', '/v1/me/working-hours', hours);
  }

  listRecordings(q: RecordingsQuery): Promise<RecordingList> {
    const p = new URLSearchParams();
    if (q.conversationId) p.set('conversationId', q.conversationId);
    if (q.kind) p.set('kind', q.kind);
    if (q.before) p.set('before', q.before);
    p.set('limit', String(q.limit ?? 30));
    return this.request('GET', `/v1/recordings?${p.toString()}`, undefined);
  }

  callLog(q: { filter: CallLogFilter; before?: string; limit?: number }): Promise<CallLogPage> {
    const p = new URLSearchParams({ filter: q.filter, limit: String(q.limit ?? 40) });
    if (q.before) p.set('before', q.before);
    return this.request('GET', `/v1/calls/history?${p.toString()}`, undefined);
  }

  callLogSummary(): Promise<CallLogSummary> {
    return this.request('GET', '/v1/calls/history/summary', undefined);
  }

  callLogSeen(): Promise<CallLogSummary> {
    return this.request('POST', '/v1/calls/history/seen', {});
  }

  callLogRemove(callIds: string[]): Promise<CallLogSummary> {
    return this.request('POST', '/v1/calls/history/remove', { callIds });
  }

  callLogClear(): Promise<CallLogSummary> {
    return this.request('POST', '/v1/calls/history/clear', {});
  }

  setStatus(status: UserStatus): Promise<PresenceInfo> {
    return this.request('PUT', '/v1/me/status', status);
  }

  setDndSchedule(schedule: DndSchedule): Promise<PresenceInfo> {
    return this.request('PUT', '/v1/me/dnd-schedule', schedule);
  }

  lookupPresence(userIds: string[]): Promise<PresenceView[]> {
    const q = userIds.map(encodeURIComponent).join(',');
    return this.request<{ items: PresenceView[] }>(
      'GET',
      `/v1/presence?userIds=${q}`,
      undefined,
    ).then((r) => r.items);
  }

  getPresenceSettings(): Promise<PresenceSettings> {
    return this.request('GET', '/v1/me/presence-settings', undefined);
  }

  setPresenceSettings(s: PresenceSettings): Promise<PresenceSettings> {
    return this.request('PUT', '/v1/me/presence-settings', s);
  }

  getTeamStatus(): Promise<TeamStatusResponse> {
    return this.request<TeamStatusResponse>('GET', '/v1/team-status', undefined).then((r) =>
      withAbsoluteMedia(r, this.base),
    );
  }

  setTeamFavourite(userId: string, favourite: boolean): Promise<{ favourites: string[] }> {
    return this.request('PUT', '/v1/me/team-status/favourites', { userId, favourite });
  }

  listFiles(q: ListFilesQuery): Promise<FileList> {
    const p = new URLSearchParams();
    for (const k of ['q', 'kind', 'in', 'from', 'before'] as const) {
      const v = q[k];
      if (v) p.set(k, String(v));
    }
    p.set('limit', String(q.limit ?? 40));
    return this.request('GET', `/v1/files?${p.toString()}`, undefined);
  }

  deleteFiles(attachmentIds: string[], dryRun: boolean): Promise<DeleteFilesResult> {
    return this.request('POST', '/v1/files/delete', { attachmentIds, dryRun });
  }

  deleteRecording(recordingId: string): Promise<void> {
    return this.request('DELETE', `/v1/recordings/${encodeURIComponent(recordingId)}`, undefined);
  }

  pinMessage(messageId: string, pinned: boolean): Promise<Message> {
    return this.request(
      pinned ? 'PUT' : 'DELETE',
      `/v1/messages/${encodeURIComponent(messageId)}/pin`,
      undefined,
    );
  }

  async listBookmarks(): Promise<Bookmark[]> {
    const r = await this.request<{ items: Bookmark[] }>('GET', '/v1/bookmarks', undefined);
    return r.items;
  }

  createPoll(conversationId: string, req: CreatePollRequest): Promise<Message> {
    return this.request(
      'POST',
      `/v1/conversations/${encodeURIComponent(conversationId)}/polls`,
      req,
    );
  }

  votePoll(messageId: string, optionIds: string[]): Promise<Message> {
    return this.request('PUT', `/v1/messages/${encodeURIComponent(messageId)}/poll/vote`, {
      optionIds,
    });
  }

  myPollVote(messageId: string): Promise<MyPollVote> {
    return this.request(
      'GET',
      `/v1/messages/${encodeURIComponent(messageId)}/poll/vote`,
      undefined,
    );
  }

  closePoll(messageId: string): Promise<Message> {
    return this.request('POST', `/v1/messages/${encodeURIComponent(messageId)}/poll/close`, {});
  }

  listScheduled(conversationId?: string): Promise<ScheduledMessage[]> {
    const q = conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : '';
    return this.request('GET', `/v1/scheduled-messages${q}`, undefined);
  }

  scheduleMessage(
    conversationId: string,
    req: CreateScheduledMessageRequest,
  ): Promise<ScheduledMessage> {
    return this.request(
      'POST',
      `/v1/conversations/${encodeURIComponent(conversationId)}/scheduled-messages`,
      req,
    );
  }

  updateScheduled(id: string, req: UpdateScheduledMessageRequest): Promise<ScheduledMessage> {
    return this.request('PATCH', `/v1/scheduled-messages/${encodeURIComponent(id)}`, req);
  }

  cancelScheduled(id: string): Promise<ScheduledMessage> {
    return this.request('DELETE', `/v1/scheduled-messages/${encodeURIComponent(id)}`, undefined);
  }

  sendScheduledNow(id: string): Promise<ScheduledMessage> {
    return this.request('POST', `/v1/scheduled-messages/${encodeURIComponent(id)}/send-now`, {});
  }

  listTasks(q: TaskQuery): Promise<Task[]> {
    return this.request('GET', `/v1/tasks?${workQuery(q)}`, undefined);
  }

  getTask(taskId: string): Promise<Task> {
    return this.request('GET', `/v1/tasks/${encodeURIComponent(taskId)}`, undefined);
  }

  createTask(req: CreateTaskRequest): Promise<Task> {
    return this.request('POST', '/v1/tasks', req);
  }

  updateTask(taskId: string, req: UpdateTaskRequest): Promise<Task> {
    return this.request('PATCH', `/v1/tasks/${encodeURIComponent(taskId)}`, req);
  }

  listApprovals(q: ApprovalQuery): Promise<Approval[]> {
    return this.request('GET', `/v1/approvals?${workQuery(q)}`, undefined);
  }

  search(q: SearchParams): Promise<SearchResponse> {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q))
      if (v !== undefined && v !== null && v !== '')
        p.set(k, Array.isArray(v) ? v.join(',') : String(v));
    return this.request('GET', `/v1/search?${p.toString()}`, undefined);
  }

  getRecentSearches(): Promise<RecentSearches> {
    return this.request('GET', '/v1/search/recent', undefined);
  }

  setRecentSearches(recent: readonly string[], saving?: boolean): Promise<RecentSearches> {
    return this.request('PUT', '/v1/search/recent', {
      recent,
      ...(saving === undefined ? {} : { saving }),
    });
  }

  listBookingPages(): Promise<BookingPage[]> {
    return this.request('GET', '/v1/booking-pages', undefined);
  }

  createBookingPage(req: CreateBookingPageRequest): Promise<BookingPage> {
    return this.request('POST', '/v1/booking-pages', req);
  }

  updateBookingPage(id: string, req: UpdateBookingPageRequest): Promise<BookingPage> {
    return this.request('PATCH', `/v1/booking-pages/${encodeURIComponent(id)}`, req);
  }

  deleteBookingPage(id: string): Promise<{ deleted: true }> {
    return this.request('DELETE', `/v1/booking-pages/${encodeURIComponent(id)}`, undefined);
  }

  getApproval(approvalId: string): Promise<Approval> {
    return this.request('GET', `/v1/approvals/${encodeURIComponent(approvalId)}`, undefined);
  }

  createApproval(req: CreateApprovalRequest): Promise<Approval> {
    return this.request('POST', '/v1/approvals', req);
  }

  decideApproval(approvalId: string, req: DecideApprovalRequest): Promise<Approval> {
    return this.request('POST', `/v1/approvals/${encodeURIComponent(approvalId)}/decision`, req);
  }

  cancelApproval(approvalId: string): Promise<Approval> {
    return this.request('POST', `/v1/approvals/${encodeURIComponent(approvalId)}/cancel`, {});
  }

  getBranding(): Promise<BrandingView> {
    return this.request('GET', '/v1/branding', undefined);
  }

  adminOverview(): Promise<AdminOverview> {
    return this.request('GET', '/v1/admin/overview', undefined);
  }

  auditLog(q: AuditQuery): Promise<AuditPage> {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v));
    return this.request('GET', `/v1/admin/audit?${p.toString()}`, undefined);
  }

  inviteMember(req: InviteMemberRequest): Promise<InvitedMember> {
    return this.request('POST', '/v1/users', req);
  }

  invitations(): Promise<AccountInvitation[]> {
    return this.request('GET', '/v1/admin/invitations', undefined);
  }

  invitationAction(userId: string, action: 'resend' | 'revoke'): Promise<InvitationResult> {
    return this.request(
      'POST',
      `/v1/admin/invitations/${encodeURIComponent(userId)}/${action}`,
      {},
    );
  }

  resetMemberMfa(userId: string): Promise<void> {
    return this.request('POST', `/v1/users/${encodeURIComponent(userId)}/mfa/reset`, {});
  }

  resetMemberPassword(userId: string, temporaryPassword: string) {
    return this.request<{ signedOutDevices: number }>(
      'POST',
      `/v1/users/${encodeURIComponent(userId)}/password`,
      { temporaryPassword },
    );
  }

  changePassword(currentPassword: string, newPassword: string) {
    return this.request<{ signedOutDevices: number }>('POST', '/v1/auth/password', {
      currentPassword,
      newPassword,
    });
  }

  listAllDevices(): Promise<DeviceSession[]> {
    return this.request('GET', '/v1/devices?all=true', undefined);
  }

  saveBranding(input: BrandingInput): Promise<BrandingView> {
    return this.request('PUT', '/v1/branding', input);
  }

  aiStatus(): Promise<AiStatus> {
    return this.request('GET', '/v1/ai/status', undefined);
  }

  setAiEnabled(enabled: boolean): Promise<AiStatus> {
    return this.request('PUT', '/v1/ai/settings', { enabled });
  }

  aiSummarize(conversationId: string, range: SummaryRange): Promise<AiSummary> {
    return this.request(
      'POST',
      `/v1/ai/conversations/${encodeURIComponent(conversationId)}/summary`,
      { range },
    );
  }

  aiSummarizeMeeting(meetingId: string): Promise<AiMeetingSummary> {
    return this.request('POST', `/v1/ai/meetings/${encodeURIComponent(meetingId)}/summary`, {});
  }

  aiReplies(conversationId: string): Promise<AiSuggestedReplies> {
    return this.request(
      'POST',
      `/v1/ai/conversations/${encodeURIComponent(conversationId)}/replies`,
      {},
    );
  }

  aiSearch(req: AiSearchRequest): Promise<AiSearchResponse> {
    return this.request('POST', '/v1/ai/search', req);
  }

  aiAsk(req: AiAskRequest): Promise<AiAskResponse> {
    return this.request('POST', '/v1/ai/ask', req);
  }

  aiTranslate(messageId: string, targetLanguage: string): Promise<AiTranslation> {
    return this.request('POST', '/v1/ai/translate', { messageId, targetLanguage });
  }

  aiDigest(req: AiDigestRequest): Promise<AiDigest> {
    return this.request('POST', '/v1/ai/digest', req);
  }

  aiPropose(conversationId: string, text: string): Promise<AiProposal> {
    return this.request('POST', '/v1/ai/proposals', {
      kind: 'send_message',
      conversationId,
      text,
    });
  }

  aiConfirm(proposalId: string, req: ConfirmAiProposalRequest): Promise<AiProposal> {
    return this.request('POST', `/v1/ai/proposals/${encodeURIComponent(proposalId)}/confirm`, req);
  }

  aiDismiss(proposalId: string): Promise<AiProposal> {
    return this.request('POST', `/v1/ai/proposals/${encodeURIComponent(proposalId)}/dismiss`, {});
  }

  aiTranscript(attachmentId: string, queue = false): Promise<AiTranscript> {
    return this.request(
      queue ? 'POST' : 'GET',
      `/v1/ai/transcripts/${encodeURIComponent(attachmentId)}`,
      queue ? {} : undefined,
    );
  }

  updateTranscript(attachmentId: string, req: UpdateTranscriptRequest): Promise<AiTranscript> {
    return this.request('PATCH', `/v1/ai/transcripts/${encodeURIComponent(attachmentId)}`, req);
  }

  translateTranscript(attachmentId: string, language: string): Promise<AiTranscript> {
    return this.request(
      'POST',
      `/v1/ai/transcripts/${encodeURIComponent(attachmentId)}/translations`,
      { language },
    );
  }

  setConversationBackground(
    conversationId: string,
    body: { attachmentId: string; adjust: ChatBackgroundAdjust } | null,
  ): Promise<Conversation> {
    return this.request(
      body ? 'PUT' : 'DELETE',
      `/v1/conversations/${encodeURIComponent(conversationId)}/background`,
      body ?? undefined,
    );
  }

  setForwarding(conversationId: string, allowed: boolean): Promise<Conversation> {
    return this.request(
      'PUT',
      `/v1/conversations/${encodeURIComponent(conversationId)}/forwarding`,
      { allowed },
    );
  }

  setPostingPolicy(conversationId: string, policy: PostingPolicy): Promise<Conversation> {
    return this.request(
      'PUT',
      `/v1/conversations/${encodeURIComponent(conversationId)}/posting-policy`,
      { policy },
    );
  }

  async setBookmark(messageId: string, saved: boolean): Promise<void> {
    await this.request(
      saved ? 'PUT' : 'DELETE',
      `/v1/messages/${encodeURIComponent(messageId)}/bookmark`,
      undefined,
    );
  }

  transcribeCaption(callId: string, clip: Blob): Promise<CallCaptionResponse> {
    return this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/captions`, clip);
  }

  startCallRecording(callId: string): Promise<Call> {
    return this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/recording/start`, {});
  }

  stopCallRecording(callId: string): Promise<Call> {
    return this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/recording/stop`, {});
  }

  switchCallMedia(callId: string, media: 'audio' | 'video'): Promise<Call> {
    return this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/media`, { media });
  }

  inviteToCall(callId: string, userIds: readonly string[]): Promise<Call> {
    return this.request('POST', `/v1/calls/${encodeURIComponent(callId)}/invite`, {
      userIds: [...userIds],
    });
  }

  moderateCall(callId: string, userId: string, action: 'mute' | 'remove'): Promise<Call> {
    return this.request(
      'POST',
      `/v1/calls/${encodeURIComponent(callId)}/participants/${encodeURIComponent(userId)}/${action}`,
      {},
    );
  }

  lobbyDecision(callId: string, guestId: string, decision: 'admit' | 'deny'): Promise<Call> {
    return this.request(
      'POST',
      `/v1/calls/${encodeURIComponent(callId)}/lobby/${encodeURIComponent(guestId)}/${decision}`,
      {},
    );
  }

  guestLink(meetingId: string, guestId: string): Promise<{ url: string }> {
    return this.request(
      'GET',
      `/v1/meetings/${encodeURIComponent(meetingId)}/guests/${encodeURIComponent(guestId)}/link`,
      undefined,
    );
  }

  resendGuestInvite(meetingId: string, guestId: string): Promise<void> {
    return this.request(
      'POST',
      `/v1/meetings/${encodeURIComponent(meetingId)}/guests/${encodeURIComponent(guestId)}/resend`,
      {},
    );
  }

  listIntegrations(): Promise<IntegrationView[]> {
    return this.request('GET', '/v1/admin/integrations', undefined);
  }

  networkAdmin(): Promise<NetworkAdminView> {
    return this.request('GET', '/v1/admin/network', undefined);
  }

  moderationQueue(status: ReportStatus): Promise<ModerationQueue> {
    return this.request('GET', `/v1/platform/network/reports?status=${status}`, undefined);
  }

  moderationAct(reportId: string, body: ModerationActionRequest): Promise<ModerationReport> {
    return this.request(
      'POST',
      `/v1/platform/network/reports/${encodeURIComponent(reportId)}/action`,
      body,
    );
  }

  platformRequest<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    // Your own plan and features are read through here too (docs/feature-control.md).
    if (!path.startsWith('/v1/platform/') && !(method === 'GET' && path === '/v1/me/entitlements'))
      throw new Error('Not a platform route');
    return this.request<T>(method, path, body);
  }

  systemNotices(): Promise<SystemNotices> {
    return this.request<SystemNotices>('GET', '/v1/system/notices', undefined);
  }

  dismissAnnouncement(id: string): Promise<void> {
    return this.request<void>(
      'POST',
      `/v1/system/announcements/${encodeURIComponent(id)}/dismiss`,
      undefined,
    );
  }

  /** Threat protection (docs/security.md): only the /v1/security routes. */
  securityRequest<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    if (!path.startsWith('/v1/security/')) throw new Error('Not a security route');
    return this.request(method, path, body);
  }

  /** Platform safety (docs/safety.md): only the person's own /v1/safety routes. */
  safetyRequest<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    if (!path.startsWith('/v1/safety/') || path.startsWith('/v1/safety/appeals/public'))
      throw new Error('Not a safety route');
    return this.request<T>(method, path, body);
  }

  /** Security & Compliance (docs/compliance.md): only /v1/compliance routes. */
  complianceRequest<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    if (!path.startsWith('/v1/compliance/')) throw new Error('Not a compliance route');
    return this.request<T>(method, path, body);
  }

  /** Call recordings, transcripts and notes (docs/call-records.md): only their own routes. */
  callRecordsRequest<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    if (!isCallRecordsRoute(path)) throw new Error('Not a call recordings route');
    return this.request<T>(method, path, body).then((r) => {
      // Signed file and download links come back relative to the API: make them playable.
      const o = r as { url?: unknown } | null;
      return o && typeof o.url === 'string' ? ({ ...o, url: apiUrl(this.base, o.url) } as T) : r;
    });
  }

  networkSuspensions(): Promise<NetworkSuspensions> {
    return this.request('GET', '/v1/platform/network/suspensions', undefined);
  }

  restoreSuspension(kind: 'users' | 'communities', id: string): Promise<void> {
    return this.request(
      'DELETE',
      `/v1/platform/network/suspensions/${kind}/${encodeURIComponent(id)}`,
      undefined,
    );
  }

  saveIntegration(
    id: string,
    enabled: boolean,
    values: IntegrationValues,
  ): Promise<IntegrationView> {
    return this.request('PUT', `/v1/admin/integrations/${encodeURIComponent(id)}`, {
      enabled,
      values,
    });
  }

  testIntegration(id: string, values?: IntegrationValues): Promise<IntegrationTestResult> {
    return this.request(
      'POST',
      `/v1/admin/integrations/${encodeURIComponent(id)}/test`,
      values ? { values } : {},
    );
  }

  resetIntegration(id: string): Promise<IntegrationView> {
    return this.request('DELETE', `/v1/admin/integrations/${encodeURIComponent(id)}`, undefined);
  }

  /** Ties a push token to this device session (idempotent; sign-out and revoke clear it). */
  registerPushToken(req: RegisterPushTokenRequest): Promise<PushStatus> {
    return this.request('POST', '/v1/push/token', req);
  }

  /** The network session's token for a `/v1/network/` route asked from the Work space. */
  private async networkToken(path: string): Promise<string | undefined> {
    if (this.opts.networkSpace || !this.opts.getNetworkToken) return undefined;
    if (!path.startsWith('/v1/network/') || path === '/v1/network/link') return undefined;
    return this.opts.getNetworkToken();
  }

  private async request<T>(
    method: string,
    path: string,
    body: unknown,
    auth = true,
    tokenOverride?: string,
    /** Queued messages answer the security gate themselves (sync/outbox.ts). */
    gate = true,
  ): Promise<T> {
    if (this.opts.networkSpace && !networkAllows(method, path))
      throw new TransportError('This is not available in SampConnect Network', 'api', 'FORBIDDEN');
    const hasBody = method !== 'GET' && body !== undefined;
    const headers: Record<string, string> = { accept: 'application/json' };
    // Audio clips go as they are; everything else as JSON.
    const raw = typeof Blob !== 'undefined' && body instanceof Blob;
    if (hasBody)
      headers['content-type'] = raw ? body.type || 'application/octet-stream' : 'application/json';
    if (auth) {
      const token =
        tokenOverride ?? (await this.networkToken(path)) ?? (await this.opts.getAccessToken());
      if (!token) throw new TransportError('Not signed in', 'api', 'UNAUTHENTICATED');
      headers.authorization = `Bearer ${token}`;
      // Several parts of a screen asking for the same thing at the same moment: one request.
      if (method === 'GET') {
        const key = `${token} ${path}`;
        const joined = this.reading.get(key);
        // Each gets its own copy, so none can change what another one shows.
        if (joined) return structuredCopy((await joined) as T);
        const mine = this.send<T>(method, path, undefined, headers, false);
        this.reading.set(key, mine);
        try {
          return await mine;
        } finally {
          if (this.reading.get(key) === mine) this.reading.delete(key);
        }
      }
    }
    if (method === 'GET') return this.send<T>(method, path, undefined, headers, false);
    this.forgetReads();
    try {
      const run = () =>
        this.send<T>(
          method,
          path,
          hasBody ? (raw ? (body as Blob) : JSON.stringify(body)) : undefined,
          headers,
          path !== '/v1/streaks/checkin', // the app's own daily check-in
        );
      return await (gate && auth && !tokenOverride ? throughGate(run, this.acknowledge) : run());
    } finally {
      this.forgetReads();
    }
  }

  private async send<T>(
    method: string,
    path: string,
    body: string | Blob | undefined,
    headers: Record<string, string>,
    explain: boolean,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.opts.timeoutMs ?? 20_000);
    let res: Response;
    try {
      res = await this.fetchImpl(apiUrl(this.base, path), {
        method,
        headers,
        body,
        signal: controller.signal,
      });
    } catch (err) {
      throw new TransportError(
        err instanceof Error ? err.message : 'Network request failed',
        'network',
      );
    } finally {
      clearTimeout(timer);
    }
    // REST returns the body directly on 2xx and `{ error: ApiError }` otherwise.
    // (The `{ ok, data }` envelope is only used for Socket.IO acks.)
    const json = (await res.json().catch(() => undefined)) as unknown;
    if (res.ok) return json as T;
    const error =
      json && typeof json === 'object' && 'error' in json
        ? (
            json as {
              error?: {
                code?: ErrorCode;
                message?: string;
                retryAfterMs?: number;
                details?: unknown;
              };
            }
          ).error
        : undefined;
    const code = error?.code ?? codeForStatus(res.status);
    const retryAfter = error?.retryAfterMs ?? retryAfterHeader(res.headers.get('retry-after'));
    // Opening a screen quietly hides what isn't allowed; only something the person did explains.
    if (explain) reportPlanBlock(error?.message ?? '', error?.details);
    reportSafety(error?.details, explain);
    throw new TransportError(
      error?.message ?? `HTTP ${res.status}`,
      failureKind(error?.details, error?.message),
      code,
      retryAfter,
      error?.details,
    );
  }
}

/**
 * Maintenance (docs/maintenance.md) is like having no connection: queued changes wait as long as
 * it takes, instead of using up their attempts.
 */
export const failureKind = (details: unknown, message?: string) =>
  reportMaintenance(details, message) ? 'network' : 'api';

function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
    case 422:
      return 'VALIDATION_FAILED';
    case 401:
      return 'SESSION_EXPIRED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 429:
      return 'RATE_LIMITED';
    case 503:
      return 'UNAVAILABLE';
    default:
      return 'INTERNAL';
  }
}

function retryAfterHeader(v: string | null): number | undefined {
  if (!v) return undefined;
  const seconds = Number(v);
  return Number.isFinite(seconds) ? seconds * 1000 : undefined;
}

/**
 * Used by the explicitly labelled local demo workspace, which has no server.
 * Every call fails as "not configured", so messages visibly stay queued on the device.
 */
export class NoServerTransport implements ApiTransport {
  private fail(): never {
    throw new TransportError('No server connected', 'not_configured');
  }
  login = async (): Promise<LoginResponse> => this.fail();
  verifyMfa = async (): Promise<Session> => this.fail();
  ssoExchange = async (): Promise<Session> => this.fail();
  refresh = async (): Promise<Session> => this.fail();
  linkNetwork = async (): Promise<Session> => this.fail();
  signUpPersonal = async (): Promise<Session> => this.fail();
  network = async <T>(): Promise<T> => this.fail();
  inbox = async <T>(): Promise<T> => this.fail();
  work = async <T>(): Promise<T> => this.fail();
  mfa = async <T>(): Promise<T> => this.fail();
  support = async <T>(): Promise<T> => this.fail();
  voiceUpload = async (): Promise<string> => this.fail();
  hub = async <T>(): Promise<T> => this.fail();
  hubUpload = async (): Promise<string> => this.fail();
  hubSource = async (): Promise<{ url: string; headers: Record<string, string> }> => this.fail();
  scan = async <T>(): Promise<T> => this.fail();
  identity = async <T>(): Promise<T> => this.fail();
  identityPutFile = async (): Promise<string> => this.fail();
  scanVcard = async (): Promise<string> => this.fail();
  schedule = async <T>(): Promise<T> => this.fail();
  journey = async <T>(): Promise<T> => this.fail();
  journeyUpload = async (): Promise<JourneyFile> => this.fail();
  journeySource = async (): Promise<{ url: string; headers: Record<string, string> }> =>
    this.fail();
  calendy = async <T>(): Promise<T> => this.fail();
  live = async <T>(): Promise<T> => this.fail();
  livePicture = async (): Promise<{ uri: string; headers: Record<string, string> }> => this.fail();
  liveCover = async (): Promise<void> => this.fail();
  liveAddPicture = async (): Promise<{ pictureId: string }> => this.fail();
  calendyUpload = async (): Promise<CalendyFile> => this.fail();
  calendyFile = async (): Promise<{ url: string; headers: Record<string, string> }> => this.fail();
  celebrations = async <T>(): Promise<T> => this.fail();
  knowledge = async <T>(): Promise<T> => this.fail();
  vault = async <T>(): Promise<T> => this.fail();
  vaultUpload = async (): Promise<Attachment> => this.fail();
  contacts = async <T>(): Promise<T> => this.fail();
  chatSpaces = async <T>(): Promise<T> => this.fail();
  games = async <T>(): Promise<T> => this.fail();
  loop = async <T>(): Promise<T> => this.fail();
  workspaceAdmin = async <T>(): Promise<T> => this.fail();
  groups = async <T>(): Promise<T> => this.fail();
  storage = async <T>(): Promise<T> => this.fail();
  business = async <T>(): Promise<T> => this.fail();
  absoluteUrl = (path: string) => path;
  uploadStatusMedia = async (): Promise<string> => this.fail();
  uploadPostMedia = async (): Promise<string> => this.fail();
  sendMessage = async (): Promise<SendMessageAck> => this.fail();
  sync = async (): Promise<SyncResponse> => this.fail();
  ackReceipt = async (): Promise<Receipt> => this.fail();
  editMessage = async (): Promise<Message> => this.fail();
  deleteMessage = async (): Promise<Message> => this.fail();
  setReaction = async (): Promise<Message> => this.fail();
  uploadFile = async (): Promise<Attachment> => this.fail();
  attachmentUrl = async (): Promise<AttachmentUrl> => this.fail();
  listUsers = async (): Promise<DirectoryUser[]> => this.fail();
  updateProfile = async (): Promise<DirectoryUser> => this.fail();
  setAvatar = async (): Promise<DirectoryUser> => this.fail();
  removeAvatar = async (): Promise<DirectoryUser> => this.fail();
  richProfile = async (): Promise<RichProfile> => this.fail();
  profilePeople = async (): Promise<ProfilePeopleList> => this.fail();
  updateRichProfile = async (): Promise<MyRichProfile> => this.fail();
  setBanner = async (): Promise<MyRichProfile> => this.fail();
  removeBanner = async (): Promise<MyRichProfile> => this.fail();
  uploadCover = async (): Promise<MyRichProfile> => this.fail();
  changeEmail = async (): Promise<MyRichProfile> => this.fail();
  listNotifications = async (): Promise<ListNotificationsResponse> => this.fail();
  markNotificationsRead = async (): Promise<MarkNotificationsReadResponse> => this.fail();
  setNotifyLevel = async (): Promise<Conversation> => this.fail();
  pushStatus = async (): Promise<PushStatus> => this.fail();
  registerPushToken = async (): Promise<PushStatus> => this.fail();
  callsConfig = async (): Promise<CallsConfig> => this.fail();
  activeCalls = async (): Promise<Call[]> => this.fail();
  getCall = async (): Promise<Call> => this.fail();
  startCall = async (): Promise<CallJoinResponse> => this.fail();
  joinCall = async (): Promise<CallJoinResponse> => this.fail();
  callAction = async (): Promise<Call> => this.fail();
  createConversation = async (): Promise<Conversation> => this.fail();
  getConversation = async (): Promise<Conversation> => this.fail();
  joinConversation = async (): Promise<Conversation> => this.fail();
  addMembers = async (): Promise<Conversation> => this.fail();
  removeMember = async (): Promise<void> => this.fail();
  setArchived = async (): Promise<Conversation> => this.fail();
  listDevices = async (): Promise<DeviceSession[]> => this.fail();
  revokeDevice = async (): Promise<void> => this.fail();
  logout = async (): Promise<void> => this.fail();
  listMeetings = async (): Promise<Meeting[]> => this.fail();
  getMeeting = async (): Promise<Meeting> => this.fail();
  createMeeting = async (): Promise<Meeting> => this.fail();
  updateMeeting = async (): Promise<Meeting> => this.fail();
  cancelMeeting = async (): Promise<Meeting> => this.fail();
  rsvp = async (): Promise<Meeting> => this.fail();
  findTimes = async (): Promise<FindTimesResponse> => this.fail();
  getWorkingHours = async (): Promise<WorkingHours> => this.fail();
  setWorkingHours = async (): Promise<WorkingHours> => this.fail();
  listRecordings = async (): Promise<RecordingList> => this.fail();
  callLog = async (): Promise<CallLogPage> => this.fail();
  callLogSummary = async (): Promise<CallLogSummary> => this.fail();
  callLogSeen = async (): Promise<CallLogSummary> => this.fail();
  callLogRemove = async (): Promise<CallLogSummary> => this.fail();
  callLogClear = async (): Promise<CallLogSummary> => this.fail();
  listFiles = async (): Promise<FileList> => this.fail();
  deleteFiles = async (): Promise<DeleteFilesResult> => this.fail();
  setStatus = async (): Promise<PresenceInfo> => this.fail();
  setDndSchedule = async (): Promise<PresenceInfo> => this.fail();
  lookupPresence = async (): Promise<PresenceView[]> => this.fail();
  getPresenceSettings = async (): Promise<PresenceSettings> => this.fail();
  setPresenceSettings = async (): Promise<PresenceSettings> => this.fail();
  getTeamStatus = async (): Promise<TeamStatusResponse> => this.fail();
  setTeamFavourite = async (): Promise<{ favourites: string[] }> => this.fail();
  deleteRecording = async (): Promise<void> => this.fail();
  pinMessage = async (): Promise<Message> => this.fail();
  listBookmarks = async (): Promise<Bookmark[]> => this.fail();
  setBookmark = async (): Promise<void> => this.fail();
  createPoll = async (): Promise<Message> => this.fail();
  votePoll = async (): Promise<Message> => this.fail();
  myPollVote = async (): Promise<MyPollVote> => this.fail();
  closePoll = async (): Promise<Message> => this.fail();
  listScheduled = async (): Promise<ScheduledMessage[]> => this.fail();
  scheduleMessage = async (): Promise<ScheduledMessage> => this.fail();
  updateScheduled = async (): Promise<ScheduledMessage> => this.fail();
  cancelScheduled = async (): Promise<ScheduledMessage> => this.fail();
  sendScheduledNow = async (): Promise<ScheduledMessage> => this.fail();
  setPostingPolicy = async (): Promise<Conversation> => this.fail();
  setForwarding = async (): Promise<Conversation> => this.fail();
  setConversationBackground = async (): Promise<Conversation> => this.fail();
  listTasks = async (): Promise<Task[]> => this.fail();
  getTask = async (): Promise<Task> => this.fail();
  createTask = async (): Promise<Task> => this.fail();
  updateTask = async (): Promise<Task> => this.fail();
  listApprovals = async (): Promise<Approval[]> => this.fail();
  getApproval = async (): Promise<Approval> => this.fail();
  createApproval = async (): Promise<Approval> => this.fail();
  decideApproval = async (): Promise<Approval> => this.fail();
  cancelApproval = async (): Promise<Approval> => this.fail();
  listBookingPages = async (): Promise<BookingPage[]> => this.fail();
  search = async (): Promise<SearchResponse> => this.fail();
  getRecentSearches = async (): Promise<RecentSearches> => this.fail();
  setRecentSearches = async (): Promise<RecentSearches> => this.fail();
  createBookingPage = async (): Promise<BookingPage> => this.fail();
  updateBookingPage = async (): Promise<BookingPage> => this.fail();
  deleteBookingPage = async (): Promise<{ deleted: true }> => this.fail();
  getBranding = async (): Promise<BrandingView> => this.fail();
  adminOverview = async (): Promise<AdminOverview> => this.fail();
  auditLog = async (): Promise<AuditPage> => this.fail();
  inviteMember = async (): Promise<InvitedMember> => this.fail();
  invitations = async (): Promise<AccountInvitation[]> => this.fail();
  invitationAction = async (): Promise<InvitationResult> => this.fail();
  updateMember = async (): Promise<UserSummary> => this.fail();
  resetMemberMfa = async (): Promise<void> => this.fail();
  resetMemberPassword = async (): Promise<{ signedOutDevices: number }> => this.fail();
  changePassword = async (): Promise<{ signedOutDevices: number }> => this.fail();
  listAllDevices = async (): Promise<DeviceSession[]> => this.fail();
  saveBranding = async (): Promise<BrandingView> => this.fail();
  aiStatus = async (): Promise<AiStatus> => this.fail();
  setAiEnabled = async (): Promise<AiStatus> => this.fail();
  aiSummarize = async (): Promise<AiSummary> => this.fail();
  aiSummarizeMeeting = async (): Promise<AiMeetingSummary> => this.fail();
  aiReplies = async (): Promise<AiSuggestedReplies> => this.fail();
  aiSearch = async (): Promise<AiSearchResponse> => this.fail();
  aiAsk = async (): Promise<AiAskResponse> => this.fail();
  aiTranslate = async (): Promise<AiTranslation> => this.fail();
  aiDigest = async (): Promise<AiDigest> => this.fail();
  aiPropose = async (): Promise<AiProposal> => this.fail();
  aiConfirm = async (): Promise<AiProposal> => this.fail();
  aiDismiss = async (): Promise<AiProposal> => this.fail();
  aiTranscript = async (): Promise<AiTranscript> => this.fail();
  updateTranscript = async (): Promise<AiTranscript> => this.fail();
  translateTranscript = async (): Promise<AiTranscript> => this.fail();
  startCallRecording = async (): Promise<Call> => this.fail();
  stopCallRecording = async (): Promise<Call> => this.fail();
  transcribeCaption = async (): Promise<CallCaptionResponse> => this.fail();
  getChatTheme = async (): Promise<ChatThemeState> => this.fail();
  getIcons = async (): Promise<IconStudioState> => this.fail();
  saveIconCollection = async (): Promise<IconStudioState> => this.fail();
  deleteIconCollection = async (): Promise<IconStudioState> => this.fail();
  getAppearance = async (): Promise<AppearanceState> => this.fail();
  setAppearance = async (): Promise<AppearanceState> => this.fail();
  getLanguage = async (): Promise<LanguageState> => this.fail();
  setLanguage = async (): Promise<LanguageState> => this.fail();
  setChatTheme = async (): Promise<ChatThemeState> => this.fail();
  setChatThemePolicy = async (): Promise<ChatThemeState> => this.fail();
  changeChatTheme = async (): Promise<ChatThemeState> => this.fail();
  getZoneThemes = async (): Promise<ZoneThemeState> => this.fail();
  changeZoneThemes = async (): Promise<ZoneThemeState> => this.fail();
  uploadChatThemeImage = async (): Promise<ChatThemeImageUpload> => this.fail();
  uploadNotificationTone = async (): Promise<NotificationPrefsState> => this.fail();
  deleteNotificationTone = async (): Promise<NotificationPrefsState> => this.fail();
  mediaUrl = (path: string): string => path;
  getMessageEditing = async (): Promise<MessageEditingState> => this.fail();
  setMessageEditing = async (): Promise<MessageEditingState> => this.fail();
  messageHistory = async (): Promise<MessageEditHistory> => this.fail();
  editPoll = async (): Promise<Message> => this.fail();
  updateConversation = async (): Promise<Conversation> => this.fail();
  updateApproval = async (): Promise<Approval> => this.fail();
  getGreetingPolicy = async (): Promise<GreetingPolicyState> => this.fail();
  setGreetingPolicy = async (): Promise<GreetingPolicyState> => this.fail();
  getCallBackground = async (): Promise<CallBackgroundState> => this.fail();
  setCallBackground = async (): Promise<CallBackgroundState> => this.fail();
  uploadCallBackground = async (): Promise<CallBackgroundState> => this.fail();
  removeCallBackgroundImage = async (): Promise<CallBackgroundState> => this.fail();
  setCallAppearance = async (): Promise<CallBackgroundState> => this.fail();
  setFilterFavourites = async (): Promise<CallBackgroundState> => this.fail();
  getNotificationPrefs = async (): Promise<NotificationPrefsState> => this.fail();
  getTranslationPrefs = async (): Promise<TranslationPrefsState> => this.fail();
  setTranslationPrefs = async (): Promise<TranslationPrefsState> => this.fail();
  translationStatus = async (): Promise<TranslationStatus> => this.fail();
  translateMessage = async (): Promise<MessageTranslation> => this.fail();
  setNotificationPrefs = async (): Promise<NotificationPrefsState> => this.fail();
  testNotification = async (): Promise<TestNotificationResult> => this.fail();
  notificationHealth = async (): Promise<NotificationHealth> => this.fail();
  getCallSounds = async (): Promise<CallSoundPrefs> => this.fail();
  setCallSounds = async (): Promise<CallSoundPrefs> => this.fail();
  getVoiceEffects = async (): Promise<VoiceEffectPrefs> => this.fail();
  setVoiceEffects = async (): Promise<VoiceEffectPrefs> => this.fail();
  callDiagnostics = async (): Promise<CallServerDiagnostics> => this.fail();
  callDiagnosticSession = async (): Promise<CallDiagnosticSession> => this.fail();
  addOrganizationCallBackground = async (): Promise<CallBackgroundState> => this.fail();
  removeOrganizationCallBackground = async (): Promise<CallBackgroundState> => this.fail();
  setCallBackgroundPolicy = async (): Promise<CallBackgroundState> => this.fail();
  minutesConfig = async (): Promise<MinutesConfig> => this.fail();
  callMinutes = async (): Promise<CallMinutesResponse> => this.fail();
  generateMinutes = async (): Promise<MeetingMinutes> => this.fail();
  listMinutes = async (): Promise<MeetingMinutes[]> => this.fail();
  updateMinutes = async (): Promise<MeetingMinutes> => this.fail();
  shareMinutes = async (): Promise<MeetingMinutes> => this.fail();
  deleteMinutes = async (): Promise<void> => this.fail();
  downloadMinutes = async (): Promise<string> => this.fail();
  chatExportAccess = async (): Promise<ChatExportAccess> => this.fail();
  exportChat = async (): Promise<string> => this.fail();
  insightsReportFile = async (): Promise<string> => this.fail();
  lobbyDecision = async (): Promise<Call> => this.fail();
  guestLink = async (): Promise<{ url: string }> => this.fail();
  resendGuestInvite = async (): Promise<void> => this.fail();
  listIntegrations = async (): Promise<IntegrationView[]> => this.fail();
  saveIntegration = async (): Promise<IntegrationView> => this.fail();
  testIntegration = async (): Promise<IntegrationTestResult> => this.fail();
  resetIntegration = async (): Promise<IntegrationView> => this.fail();
  networkAdmin = async (): Promise<NetworkAdminView> => this.fail();
  moderationQueue = async (): Promise<ModerationQueue> => this.fail();
  moderationAct = async (): Promise<ModerationReport> => this.fail();
  networkSuspensions = async (): Promise<NetworkSuspensions> => this.fail();
  platformRequest = async <T>(): Promise<T> => this.fail();
  complianceRequest = async <T>(): Promise<T> => this.fail();
  systemNotices = async (): Promise<SystemNotices> => this.fail();
  dismissAnnouncement = async (): Promise<void> => this.fail();
  securityRequest = async <T>(): Promise<T> => this.fail();
  safetyRequest = async <T>(): Promise<T> => this.fail();
  callRecordsRequest = async <T>(): Promise<T> => this.fail();
  restoreSuspension = async (): Promise<void> => this.fail();
}

/**
 * Status media come back with a signed path that is relative when the server has no public API
 * URL set; the phone needs it absolute to show the photo or video. Profile photos of network
 * people (`avatarUrl`, `actorAvatarUrl`) are always paths on the API (issue #143).
 */
/** Scan Profile answers carry photo paths (`/v1/avatars/...`): make them absolute. */
export function withAbsolutePhotos<T>(value: T, baseUrl: string): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>))
      out[k] =
        (k === 'avatarUrl' || k === 'bannerUrl') && typeof x === 'string' && x.startsWith('/')
          ? apiUrl(baseUrl, x)
          : walk(x);
    return out;
  };
  return walk(value) as T;
}

/**
 * A file or photo link on this server, as an address the phone can reach. The server builds
 * absolute links from its public address setting; when that names another host (localhost, an
 * internal name, http instead of https) the phone couldn't load anyone's photos or videos
 * (issue #199), so links to the API's own files are always taken from the server address the
 * app signed in to.
 */
export function ownServerLink(url: string, baseUrl: string): string {
  if (url.startsWith('/')) return apiUrl(baseUrl, url);
  const m = /^https?:\/\/[^/]+(?:\/[^?#]*?)?(\/v1\/(?:files|avatars)\/.*)$/i.exec(url);
  return m ? apiUrl(baseUrl, m[1]!) : url;
}

export function withAbsoluteMedia<T>(value: T, baseUrl: string): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (
        k === 'media' &&
        x &&
        typeof x === 'object' &&
        typeof (x as { url?: unknown }).url === 'string'
      ) {
        const m = x as { url: string };
        out[k] = { ...m, url: ownServerLink(m.url, baseUrl) };
      } else if (
        (k === 'avatarUrl' || k === 'actorAvatarUrl' || k === 'coverUrl') &&
        typeof x === 'string'
      )
        out[k] = ownServerLink(x, baseUrl);
      // Post files (media[], cover, download links): signed API links.
      else if (
        k === 'url' &&
        typeof x === 'string' &&
        (x.startsWith('/v1/') || /\/v1\/files\//.test(x))
      )
        out[k] = ownServerLink(x, baseUrl);
      else out[k] = walk(x);
    }
    return out;
  };
  return walk(value) as T;
}

/** The routes `callRecordsRequest` may reach (docs/call-records.md). */
export function isCallRecordsRoute(path: string): boolean {
  return (
    path.startsWith('/v1/call-records') ||
    path.startsWith('/v1/call-notes') ||
    path === '/v1/admin/call-recording-rules' ||
    /^\/v1\/calls\/[A-Za-z0-9_-]+\/(record|live-transcript|timeline)$/.test(path)
  );
}
