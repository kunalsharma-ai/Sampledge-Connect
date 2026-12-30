import type { KhCursorEvent, KhPresenceEvent } from './knowledge.js';
import type { GifPrefs } from './gifs.js';
import type { OnlineAlertEvent, TeamFavouritesEvent } from './team-status.js';
import type { CelebrationChangedEvent } from './celebrations.js';
import type { ComplianceChangedEvent } from './compliance.js';
import type { InboxChangedEvent } from './client-inbox.js';
import type { ChatThemeChoice } from './chat-themes.js';
import type { Appearance } from './appearance.js';
import type { NotificationPrefs } from './notification-prefs.js';
import type { LanguageCode } from './language.js';
import type { ScheduledMessage } from './scheduled-messages.js';
import type { Call, CallRingingEvent } from './calls.js';
import type { CallLogChangedEvent } from './call-log.js';
import type { CallRecordChangedEvent } from './call-records.js';
import type { ContactsChangedEvent } from './contacts.js';
import type { Ack } from './errors.js';
import type { Meeting, MeetingReminderEvent } from './meetings.js';
import type { Conversation } from './conversations.js';
import type {
  Message,
  SendMessageAck,
  SendMessageRequest,
  SetReactionRequest,
} from './messages.js';
import type { Notification } from './notifications.js';
import type { AckReceiptRequest, Receipt } from './receipts.js';
import type { Approval, Task } from './work.js';
import type { RoomView, Stroke } from './games-hub.js';
import type { ModerationChangedEvent, NetworkChangedEvent } from './network.js';
import type { AiProposal, AiSuggestionEvent, TranscriptChangedEvent } from './ai.js';
import type { MinutesChangedEvent } from './minutes.js';
import type { PlatformChangedEvent } from './platform.js';
import type { SafetyChangedEvent } from './safety.js';
import type { BookingPage, BookingProfile } from './booking.js';
import type { SupportChangedEvent } from './support.js';
import type { PresenceActivity, PresenceSettings, PresenceView } from './presence.js';
import type { ChatPrefs, Reminder } from './chat-spaces.js';

/**
 * Socket.IO event contracts (namespace "/", path "/socket.io").
 * Auth: `io(url, { auth: { token: accessToken } })`. The server derives tenant,
 * user and device from the token and joins the socket to:
 *   t:{tenantId}:u:{userId}            personal room (all of a user's devices)
 *   t:{tenantId}:c:{conversationId}    one room per readable conversation
 *
 * Real-time events are a latency optimization only. They are never the sole
 * delivery path: after any reconnect the client runs cursor sync against
 * MongoDB-backed REST, so a missed event is recovered.
 */
/**
 * How often an open connection offers the server a fresher access token (`session:renew`).
 * Well under the clients' 60 s refresh margin, so the new token reaches the server before the
 * old one expires.
 */
export const SOCKET_RENEW_INTERVAL_MS = 20_000;
/** Longest wait for `session:ready` before a client treats the connection as ready anyway. */
export const SOCKET_READY_TIMEOUT_MS = 4_000;

/** What someone is doing in a chat besides writing. */
export const TYPING_ACTIVITIES = ['recording', 'uploading'] as const;
export type TypingActivity = (typeof TYPING_ACTIVITIES)[number];
export const typingActivityOf = (x: unknown): TypingActivity | undefined =>
  TYPING_ACTIVITIES.find((a) => a === x);

export interface TypingEvent {
  conversationId: string;
  userId: string;
  typing: boolean;
  activity?: TypingActivity;
}

export interface ClientToServerEvents {
  'message:send': (req: SendMessageRequest, ack: (res: Ack<SendMessageAck>) => void) => void;
  /** Idempotent: adding an existing reaction or removing a missing one is a no-op. */
  'reaction:set': (req: SetReactionRequest, ack: (res: Ack<Message>) => void) => void;
  'receipt:ack': (req: AckReceiptRequest, ack: (res: Ack<Receipt>) => void) => void;
  /** `activity` says what they are doing when it isn't writing; left out = typing. */
  'typing:set': (req: {
    conversationId: string;
    typing: boolean;
    activity?: TypingActivity;
  }) => void;
  /**
   * This app instance is being used ('active'), has had no input for your Away delay ('idle'),
   * or is hidden / in the background ('background'). Send on change only; the server dedupes.
   */
  'presence:activity': (req: { state: PresenceActivity }) => void;
  /**
   * Hands the open connection a newer access token for the same session, so it isn't cut off
   * with `session:expired` when the token it connected with runs out (docs/sync-coverage.md → Staying live).
   * Refused (ok false) for another session; the server then keeps the old token.
   */
  'session:renew': (req: { token: string }, ack: (res: Ack<{ ok: true }>) => void) => void;
  /** Liveness check after the device slept: answers at once, so a dead link is found fast. */
  'link:check': (req: Record<string, never>, ack: (res: Ack<{ ok: true }>) => void) => void;
  /**
   * Knowledge Hub: this device has a note open (docs/knowledge-hub.md → Working together).
   * Repeat every KH_PRESENCE_REFRESH_MS; it lapses after KH_PRESENCE_TTL_MS.
   */
  'knowledge:open': (
    req: { itemId: string; editing: boolean },
    ack?: (res: Ack<KhPresenceEvent & { key: string }>) => void,
  ) => void;
  'knowledge:close': (req: { itemId: string }) => void;
  /** Where the caret is, for the others who have the note open; null when it left. */
  'knowledge:cursor': (req: { itemId: string; anchor: number | null; head: number | null }) => void;
  /** VibeLive: comments, reactions and numbers of this broadcast, until `live:leave`. */
  'live:enter': (
    req: { liveId: string },
    ack: (res: Ack<import('./live.js').LiveView>) => void,
  ) => void;
  'live:leave': (req: { liveId: string }) => void;
  /** Taps are added up on the device and sent at most once a second. */
  'live:react': (req: { liveId: string; kind: string; n: number }) => void;
  /** A live game (games-live.ts): what this player's hands do now, many times a second. */
  'game-live:input': (m: import('./games-live.js').LiveInputMessage) => void;
}

export interface ServerToClientEvents {
  /** A message was created. Also sent to the sender's other devices. */
  'message:new': (message: Message) => void;
  /** A message was edited, soft-deleted, or its reactions changed. */
  'message:updated': (message: Message) => void;
  'receipt:updated': (receipt: Receipt) => void;
  'typing:update': (e: TypingEvent) => void;
  /**
   * Someone's presence changed, as you may see it (their privacy settings already applied).
   * Sent only to people allowed to see something; `status` null = hidden from you now.
   */
  'presence:update': (e: PresenceView) => void;
  /** You changed your presence privacy or Away delay on one of your devices. */
  'presence:settings': (s: PresenceSettings) => void;
  /** "X is online now" pop-up (Team status, docs/team-status.md). */
  'presence:online': (e: OnlineAlertEvent) => void;
  /** You starred or unstarred someone in Team status (your other devices). */
  'team-status:favourites': (e: TeamFavouritesEvent) => void;
  /** The caller was added to a conversation, or its metadata changed. */
  'conversation:upsert': (conversation: Conversation) => void;
  /** The caller lost access (removed / conversation deleted). Purge local copy. */
  'conversation:revoked': (e: { conversationId: string }) => void;
  /** A public channel deleted for everyone was restored: refetch the conversation list. */
  'conversation:restored': (e: { conversationId: string }) => void;
  /** A new in-app notification for the caller (all of their devices). */
  'notification:new': (notification: Notification) => void;
  /** One of the caller's scheduled messages changed (sent, failed, edited, cancelled). */
  'scheduled:updated': (scheduled: ScheduledMessage) => void;
  /** Notifications were marked read on another device; refetch the unread count. */
  'notification:read': (e: { unreadCount: number }) => void;
  /** Notifications were deleted on another device (docs/delete-controls.md). */
  'notification:deleted': (e: { notificationIds: string[] } | { all: true }) => void;
  /** You are invited to a call (sent to each invitee's devices). Stop ringing at expiresAt. */
  'call:ringing': (e: CallRingingEvent) => void;
  /** Stop ringing this call on all of your devices (you declined it on one of them). */
  'call:ring-stop': (e: { callId: string }) => void;
  /** A call in one of your conversations changed (someone joined, left, declined). */
  'call:updated': (call: Call) => void;
  /** A call ended; leave the room and stop ringing. */
  'call:ended': (call: Call) => void;
  /** Your call history changed (a call you're in started/changed/ended, or you opened, removed or cleared Calls on a device). */
  'calllog:changed': (e: CallLogChangedEvent) => void;
  /** Your Contacts changed on one of your devices (favourites, your number's privacy). */
  'contacts:changed': (e: ContactsChangedEvent) => void;
  /** A meeting you're invited to was created, changed, cancelled, or someone RSVP'd. */
  'meeting:upsert': (meeting: Meeting) => void;
  /** A meeting you're attending starts soon. */
  'meeting:reminder': (e: MeetingReminderEvent) => void;
  /** A Client Inbox conversation you can see changed. Refetch it. */
  'inbox:changed': (e: InboxChangedEvent) => void;
  /** A task you're assigned to or created was created or changed. */
  'task:upsert': (task: Task) => void;
  /** An approval you requested or must decide was created or decided. */
  'approval:upsert': (approval: Approval) => void;
  /** A board you're on was created, changed, archived, or you were added (docs/work.md). */
  'board:upsert': (board: import('./work.js').Board) => void;
  /** You were removed from a board, or it was deleted. */
  'board:removed': (e: { boardId: string }) => void;
  /** A comment on a task or approval you can see was added, edited or deleted. */
  'work:comment': (comment: import('./work.js').WorkComment) => void;
  /** SampConnect Network: requests, follows, statuses or communities changed; refetch that scope. */
  'network:changed': (e: NetworkChangedEvent) => void;
  /** A game room you're in or invited to changed (your own view: hidden hands stay hidden). */
  'game-room:updated': (room: RoomView) => void;
  /** Finding an opponent moved on: found, accepted, declined (docs/multiplayer.md). */
  'game-match:updated': (finder: import('./games-match.js').MatchFinder) => void;
  /** Somebody waits for an opponent in the game you are playing against the computer. */
  'game-match:waiting': (e: {
    /** null: any game. */
    game: string | null;
    /** Who waits, as you know them. */
    name: string;
    key: string;
    /** They wait in this Battle Room: join it, instead of looking for them. */
    roomId?: string;
  }) => void;
  /** Rooms or waiting players changed: a lobby on screen reads them again. */
  'game-match:lobby': (e: { at: number }) => void;
  /** Your open challenges and the ones answered just now. */
  'game-match:challenges': (e: import('./games-match.js').MyChallenges) => void;
  /** Your Gaming Party: who is in it, what it plays, and invitations to you. */
  'game-match:party': (e: import('./gaming-party.js').MyParty) => void;
  /** People watch your match, and one of them cheered. */
  'game-match:watch': (e: import('./gaming-party.js').WatchNews) => void;
  /** A live game: where everything is, 20 times a second, to its two players. */
  'game-live:state': (s: import('./games-live.js').LiveSnap) => void;
  /** Sketch and guess: new strokes (or a cleared canvas) from the drawer. */
  'game-room:draw': (e: {
    roomId: string;
    round: number;
    strokes: Stroke[];
    clear?: boolean;
  }) => void;
  /** A notification about this thing was dealt with (game invite answered, game over). */
  'notification:done': (e: { messageId: string; doneLabel: string }) => void;
  /** Your scores, saved games, prefs or the workspace's game settings changed: refetch the hub. */
  'games:changed': (e: {
    /** `competition`: challenges, match results, records or win/loss rules changed. `names`: someone's gaming name changed. */
    scope: 'me' | 'settings' | 'competition' | 'names' | 'brain' | 'teams' | 'tournaments';
    sessionId?: string;
    logLength?: number;
  }) => void;
  /** Someone in the workspace finished a game: company leaderboards may have moved (sent at most
   * every few seconds per workspace). Only leaderboard screens refetch. */
  'games:ranks': (e: { at: number }) => void;
  /** Streaks, XP or badges changed (docs/streaks.md): refetch. `friends` = a friend streak. */
  'streaks:changed': (e: { scope: 'me' | 'friends' }) => void;
  /** Your avatar, saved looks, history or avatar privacy changed (docs/avatar-studio.md). */
  'avatar:changed': (e: { scope: 'me' }) => void;
  /** Your GIF favourites, recents or recent searches changed on another device (docs/gifs.md). */
  /** Something in your Creative Studio, or in the library for everyone, changed: read it again. */
  'creative:changed': (e: { scope?: 'library' }) => void;
  'gifs:changed': (e: { prefs: GifPrefs }) => void;
  /** Your Text & Status Studio drafts, templates or saved colours changed on another device. */
  'studio:changed': (e: { scope: 'designs' | 'prefs' }) => void;
  /** Knowledge Hub items or rules changed (docs/knowledge-hub.md): refetch what is shown. */
  'knowledge:changed': (e: import('./knowledge.js').KhChangedEvent) => void;
  /** Who has a note open right now, to everyone who has it open. */
  'knowledge:presence': (e: KhPresenceEvent) => void;
  'knowledge:cursor': (e: KhCursorEvent) => void;
  /** My Calendar: your events or settings, or the occasion theme rules changed; refetch. */
  'calendy:changed': (e: import('./calendy.js').CalendyChangedEvent) => void;
  /** Learning Hub: the console changed its look or its articles; refetch. */
  'learning:changed': (e: Record<string, never>) => void;
  /** My Journey changed on any device, or something was shared with you: refetch. */
  'journey:changed': (e: import('./journey.js').JourneyChangedEvent) => void;
  /** Your Vault changed on any device (docs/vault.md): refetch. */
  'vault:changed': (e: import('./vault.js').VaultChangedEvent) => void;
  /** Social publishing: your connected accounts or a publishing job changed; refetch. */
  'social:changed': (e: import('./social-publishing.js').SocialChangedEvent) => void;
  /** Platform operators: SampConnect Network reports or suspensions changed; refetch. */
  'moderation:changed': (e: ModerationChangedEvent) => void;
  /**
   * A Help center query changed (new, reply, status, passed on). Sent to the asker's devices,
   * the organization's owners and admins, and (for SampConnect support) every Console Admin.
   * Lists refetch on reconnect.
   */
  'support:changed': (e: SupportChangedEvent) => void;
  /** The Samp apps' names, logos or colours changed, or your organization joined one (docs/app-chats.md). */
  'samp-apps:changed': () => void;
  /** Your Voice: public ideas or the settings changed; refetch what is open. */
  'hub:changed': (e: import('./community-hub.js').HubChangedEvent) => void;
  'voice:changed': (e: import('./voice.js').VoiceChangedEvent) => void;
  // VibeLive (docs/vibelive.md). `live:feed`: somebody you know went live or stopped; refetch the
  // list. `live:you`: something the host did about you. The rest go to everyone watching.
  'live:feed': (e: { liveId: string }) => void;
  'live:status': (e: import('./live.js').LiveStatus) => void;
  'live:viewers': (e: import('./live.js').LiveViewersEvent) => void;
  'live:comments': (e: import('./live.js').LiveCommentsEvent) => void;
  'live:comment_removed': (e: import('./live.js').LiveCommentRemovedEvent) => void;
  'live:reactions': (e: import('./live.js').LiveReactionsEvent) => void;
  'live:you': (e: import('./live.js').LiveYouEvent) => void;
  'live:lists': (e: { liveId: string; list: import('./live.js').LiveListName }) => void;
  'live:comment_reacts': (e: import('./live.js').LiveCommentReactsEvent) => void;
  /** Console Admins (Console Admin area): refetch that area. `me`: your own role changed. */
  'platform:changed': (e: PlatformChangedEvent) => void;
  /** Maintenance or announcements changed (docs/maintenance.md); refetched on reconnect too. */
  'system:changed': (e: import('./system-notices.js').SystemChangedEvent) => void;
  /** Your safety standing changed, or you asked for help (docs/safety.md). */
  'safety:changed': (e: SafetyChangedEvent) => void;
  /** A held file or link of yours was decided, or the Security Command Center has news (docs/security.md). */
  'security:changed': (e: import('./security.js').SecurityChangedEvent) => void;
  /**
   * Plans, the feature catalogue, add-ons or overrides changed, or your usage crossed a warning
   * (docs/entitlements.md). Refetch GET /v1/me/entitlements (also on reconnect).
   */
  /** Business (docs/business.md): refetch what you show of that area. */
  'business:changed': (e: import('./business.js').BusinessChangedEvent) => void;
  'entitlements:changed': (e: { reason: 'plan' | 'catalogue' | 'override' | 'usage' }) => void;
  /**
   * A module record in this conversation was linked or updated, or someone ran a record action.
   * Sent to the conversation room; clients refetch GET /v1/integrations/records (also on reconnect).
   */
  'record:changed': (e: {
    conversationId: string;
    linkId: string;
    reason: 'linked' | 'updated' | 'action';
  }) => void;
  /**
   * You saved or unsaved a message (sent to all of your devices; nobody else sees bookmarks).
   * Saved lists refetch GET /v1/bookmarks after a reconnect, so a missed event is recovered.
   */
  'bookmark:updated': (e: { messageId: string; conversationId: string; saved: boolean }) => void;
  /**
   * Your own choice in a poll changed (sent to all of your devices). The only live source of it
   * in anonymous polls, where `message:updated` carries counts without voter ids.
   */
  'poll:myVote': (e: { messageId: string; optionIds: string[] }) => void;
  /** Your recent searches changed (sent to all of your devices). */
  'search:recent': (e: { recent: string[]; saving?: boolean }) => void;
  /** Your Archived Chats setting changed (sent to all of your devices). */
  'chat-prefs:changed': (prefs: ChatPrefs) => void;
  /**
   * One of your reminders was set, moved, cancelled or fired (sent to all of your devices).
   * Lists refetch GET /v1/reminders on reconnect.
   */
  'reminder:updated': (reminder: Reminder) => void;
  /** You picked another chat theme (sent to all of your devices). null = organization default. */
  'chat-theme:changed': (e: {
    themeId: ChatThemeChoice | null;
    /** Set when per-chat themes, My themes or favourites changed too: refetch the state. */
    refetch?: boolean;
  }) => void;
  /** Your saved zone themes, favourites or recent ones changed: refetch GET /v1/me/zone-themes. */
  'zone-themes:changed': (e: Record<string, never>) => void;
  /** The person changed their app appearance (palette, light/dark) on another device. */
  'appearance:changed': (e: { appearance: Appearance | null }) => void;
  /** Your saved icon collections or uploaded icons changed: refetch GET /v1/me/icons. */
  'icons:changed': (e: Record<string, never>) => void;
  /** Your keyboard shortcuts changed on one of your devices (docs/shortcuts.md). */
  'shortcuts:changed': (e: { prefs: import('./shortcuts.js').ShortcutPrefs }) => void;
  /** Your translation preferences changed on one of your devices (docs/translation.md). */
  'translation:changed': (e: { prefs: import('./translation.js').TranslationPrefs }) => void;
  /** Notification settings changed on another device (docs/notifications.md). */
  'notification-prefs:changed': (e: { prefs: NotificationPrefs }) => void;
  /** You picked an app language on one of your devices (null: follow each device). */
  'language:changed': (e: { language: LanguageCode | null }) => void;
  /**
   * Scan Profile: your card (design, link, privacy), the cards you scanned or your card's
   * insights changed. Sent to all of your devices.
   */
  'scan-profile:changed': (e: { area: 'card' | 'scanned' | 'insights' }) => void;
  /** Your storage use or share changed (an upload, a delete on another device, a new share). */
  'storage:changed': (e: { usedBytes: number; limitBytes: number | null }) => void;
  /**
   * A booking page you host (or hosted until now) was created, changed or deleted, by you on
   * another device or by a co-host. `page` is null when it was deleted; a page whose hostIds no
   * longer include you was taken off your list. Lists refetch GET /v1/booking-pages on reconnect.
   */
  'booking:changed': (e: { bookingPageId: string; page: BookingPage | null }) => void;
  /** My personal booking link changed (another device of mine). */
  'booking:profile': (e: { profile: BookingProfile }) => void;
  /** Someone in the organization joined, changed role or status, or edited their profile. */
  'directory:updated': (e: { userId: string }) => void;
  /** An organization-wide setting changed; refetch that area. */
  'tenant:updated': (e: { area: TenantArea }) => void;
  /** Security & Compliance changed (sent to the people with compliance access); refetch that area. */
  'compliance:changed': (e: ComplianceChangedEvent) => void;
  /** Birthdays, wishes, achievements or your celebration settings changed; refetch that part. */
  'celebration:changed': (e: CelebrationChangedEvent) => void;
  /**
   * Your working hours or one of your booking pages changed (sent to all of your devices, and
   * to every host of a booking page). Refetch that area.
   */
  'meetings:changed': (e: { area: MeetingsArea }) => void;
  /**
   * Calendar & Meetings: busy blocks, availability preferences or the SampForce sync status
   * changed (sent to every device of the people affected). Refetch that area.
   */
  'calendar:changed': (e: { area: 'blocks' | 'prefs' | 'sync' }) => void;
  /** A recording in one of your conversations was added or deleted; refetch the library. */
  'recording:changed': (e: {
    recordingId: string;
    conversationId: string;
    deleted: boolean;
  }) => void;
  /** Call Recordings & Transcripts: a record, its recording, transcript or a note changed. */
  'callrecord:changed': (e: CallRecordChangedEvent) => void;
  /** A project was created or changed; refetch it (the list endpoint applies visibility). */
  'project:changed': (e: { projectId: string }) => void;
  /** One of your AI drafts was created, sent or dismissed (your devices only). */
  'ai:proposal': (proposal: AiProposal) => void;
  /** You dismissed a suggested task, or brought it back (your devices only). */
  'ai:suggestion': (e: AiSuggestionEvent) => void;
  /** Minutes of a call in this conversation were created, edited, shared or deleted. */
  'minutes:changed': (e: MinutesChangedEvent) => void;
  /** A transcript in this conversation finished, was translated, corrected or reviewed. */
  'transcript:changed': (e: TranscriptChangedEvent) => void;
  /** Access token expired or session revoked; client must refresh and reconnect. */
  'session:expired': (e: { reason: 'token_expired' | 'revoked' }) => void;
  /**
   * The connection has joined all its rooms (you, your organization, your conversations).
   * Clients start their catch-up sync after this, not on `connect`: an event sent between the
   * two would otherwise be missed until the next reconnect.
   */
  'session:ready': (e: Record<string, never>) => void;
}

export const MEETINGS_AREAS = [
  'working_hours',
  'booking_pages',
  'booking_profile',
  'call_background',
  'call_sounds',
  'voice_effects',
] as const;
export type MeetingsArea = (typeof MEETINGS_AREAS)[number];

export const TENANT_AREAS = [
  'branding',
  'billing',
  'integrations',
  'ai',
  'recordings',
  'minutes',
  'chat_themes',
  /** Organization zone themes or their rules (docs/trinity-themes.md). */
  'zone_themes',
  /** Icon rules, the workspace's icons or a shared collection (docs/iconverse.md). */
  'icons',
  'calls',
  /** Client Inbox channels (connectors), reply templates and inbox settings (SLA, teams). */
  'inbox',
  /** Message editing rules (on/off, time limit, history) or what a role may do changed. */
  'messages',
  /** Greeting card rules (on/off, hidden categories). */
  'greetings',
  /** GIF rules (on/off, provider, rating, uploads) or the workspace GIF library (docs/gifs.md). */
  'gifs',
  /** File sharing rules (size limit, kinds of files, scanner), docs/file-sharing.md. */
  'files',
  /** Birthday and achievement rules (Administration → Celebrations). */
  'celebrations',
  /**
   * Who administers the workspace changed: super admins, their powers, console limits, member
   * groups or who may use an integration. Refetch /v1/workspace/access and open admin screens.
   */
  'access',
  /** Storage capacity, shares or retention changed (docs/storage-quotas.md). */
  'storage',
  /** My Applications: an application, its access or the categories changed (refetch /v1/apps). */
  'apps',
  /** Knowledge Hub rules (Settings → Knowledge Hub). */
  'knowledge',
] as const;
export type TenantArea = (typeof TENANT_AREAS)[number];

/** Typing state expires (server and every app) if not refreshed. */
export const TYPING_TTL_MS = 6000;
/** While someone keeps typing, apps repeat `typing:set` this often so the TTL never runs out. */
export const TYPING_REFRESH_MS = 2500;
/** No keystroke for this long = stopped typing (apps send `typing:set` false). */
export const TYPING_IDLE_MS = 3000;

/**
 * The words under the animated dots, the same on web, desktop and phone:
 * "Typing…" (one-to-one), "Priya is typing…", "Priya and Ravi are typing…",
 * "Multiple people are typing…" (3 or more), "Someone is typing…" (name not known yet).
 * One person recording or uploading: "Recording…", "Priya is uploading a file…".
 */
export function typingLabel(
  names: readonly string[],
  opts: { direct?: boolean; activity?: TypingActivity } = {},
): string {
  if (names.length === 0) return '';
  if (names.length === 1) {
    const doing =
      opts.activity === 'recording'
        ? 'recording…'
        : opts.activity === 'uploading'
          ? 'uploading a file…'
          : 'typing…';
    if (opts.direct) return doing[0]!.toUpperCase() + doing.slice(1);
    return `${names[0]!.trim() || 'Someone'} is ${doing}`;
  }
  if (names.length === 2) {
    const [a, b] = names.map((n) => n.trim());
    return a && b ? `${a} and ${b} are typing…` : 'Multiple people are typing…';
  }
  return 'Multiple people are typing…';
}
