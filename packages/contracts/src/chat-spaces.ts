import { z } from 'zod';
import { ClientIdSchema, ServerIdSchema } from './ids.js';

/**
 * Two spaces in every chat list (docs/chat-spaces.md):
 *
 * Archived Chats — each person hides conversations from their own list without leaving or
 * deleting anything. The archive is private: it lives on the person's membership row
 * (`Conversation.myArchivedAt`) and nobody else is told. It is a different thing from an
 * organization archive (`Conversation.archivedAt`), which makes a channel read-only for all.
 *
 * My Personal Space — a conversation of kind 'personal' whose only member is its owner. Messages,
 * files, voice notes, forwards and pins work as in any chat; labels and reminders are extras.
 */

// ---------- Archived Chats ----------

/** POST /v1/conversations/my-archive — archive or restore up to 100 conversations at once. */
export const MAX_ARCHIVE_BATCH = 100;
export const SetMyArchiveRequestSchema = z.object({
  conversationIds: z.array(ServerIdSchema).min(1).max(MAX_ARCHIVE_BATCH),
  archived: z.boolean(),
});
export type SetMyArchiveRequest = z.infer<typeof SetMyArchiveRequestSchema>;

/**
 * Chat settings for archived chats, per person and synced to all of their devices.
 * keepArchived true: a new message leaves the chat in the archive (the default, like WhatsApp).
 * keepArchived false: a new message from someone else brings the chat back to the main list.
 */
export const ChatPrefsSchema = z.object({
  keepArchived: z.boolean(),
  /**
   * The filter chips above the chat list (All, Unread, Internal, Groups...). Hidden unless the
   * person turns them on (Kunal 2026-12-18); absent = hidden, also for people who never chose.
   */
  showFilters: z.boolean().optional(),
});
export type ChatPrefs = z.infer<typeof ChatPrefsSchema>;
export const DEFAULT_CHAT_PREFS: ChatPrefs = { keepArchived: true, showFilters: false };
/**
 * PUT /v1/me/chat-prefs sets the fields it carries (a field left out keeps its saved value), so
 * the offline queue can retry it and an older app that only knows keepArchived can't reset
 * showFilters.
 */
export const SetChatPrefsRequestSchema = ChatPrefsSchema;

/** POST /v1/conversations/my-favourites — mark or unmark chats as favourites (private to you). */
export const SetMyFavouritesRequestSchema = z.object({
  conversationIds: z.array(ServerIdSchema).min(1).max(MAX_ARCHIVE_BATCH),
  favourite: z.boolean(),
});
export type SetMyFavouritesRequest = z.infer<typeof SetMyFavouritesRequestSchema>;

/** Pinned chats stay on top of your list, most recently pinned first (WhatsApp keeps 3). */
export const MAX_PINNED_CHATS = 5;
/** POST /v1/conversations/my-pins — pin or unpin chats (private to you). */
export const SetMyPinsRequestSchema = z.object({
  conversationIds: z.array(ServerIdSchema).min(1).max(MAX_PINNED_CHATS),
  pinned: z.boolean(),
});
export type SetMyPinsRequest = z.infer<typeof SetMyPinsRequestSchema>;

/** Chat list filters (WhatsApp style), shared by web and mobile. */
export const CHAT_FILTERS = ['all', 'unread', 'favourites', 'groups', 'archived'] as const;
export type ChatFilter = (typeof CHAT_FILTERS)[number];
export const CHAT_FILTER_LABEL: Record<ChatFilter, string> = {
  all: 'All',
  unread: 'Unread',
  favourites: 'Favourites',
  groups: 'Groups',
  archived: 'Archived',
};

/**
 * One inbox for everything (docs/unified-app.md): chats with people in your organization are
 * Internal, chats with people outside it (SampConnect Network) are External. Groups and
 * channels have their own chip, and Muted gathers chats you silenced.
 */
export const INBOX_FILTERS = [
  'all',
  'unread',
  'read',
  'personal',
  'internal',
  'external',
  'groups',
  'pinned',
  'favourites',
  'muted',
  'hidden',
  'archived',
] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];
export const INBOX_FILTER_LABEL: Record<InboxFilter, string> = {
  all: 'All',
  unread: 'Unread',
  read: 'Read',
  personal: 'Personal',
  internal: 'Internal',
  external: 'External',
  groups: 'Groups',
  pinned: 'Pinned',
  favourites: 'Favourites',
  muted: 'Muted',
  hidden: 'Hidden',
  archived: 'Archived',
};
/** Where a chat comes from: your organization, or outside it. */
export type InboxOrigin = 'internal' | 'external';

export interface InboxRowLike {
  kind: string;
  myRole: string | null;
  myArchivedAt?: string | null;
  myFavouriteAt?: string | null;
  myPinnedAt?: string | null;
  myMarkedUnreadAt?: string | null;
  myHiddenAt?: string | null;
  myNotifyLevel?: string;
  lastMessageAt: string | null;
  createdAt: string;
}

/**
 * Hide chat (Teams): out of your list until someone writes in it again (any message newer than
 * the moment you hid it brings it back). Search and the Hidden chip still find it.
 */
export function isHiddenChat(c: { myHiddenAt?: string | null; lastMessageAt: string | null }) {
  return !!c.myHiddenAt && (c.lastMessageAt ?? '') <= c.myHiddenAt;
}

/** Unread for the list: new messages, or you marked it unread yourself. */
export function isUnreadChat(c: { myMarkedUnreadAt?: string | null }, unread: number): boolean {
  return unread > 0 || !!c.myMarkedUnreadAt;
}

// ---------- Read / unread (docs/read-unread.md) ----------

/**
 * Where your unread messages start, for you only. `readUpTo` is your real read receipt (what
 * others may see); `unreadFrom` is a "Mark as unread" you set on a message. The lower one wins,
 * so marking unread never needs to move the receipt back.
 */
export function personalReadCursor(readUpTo: number, unreadFrom?: number | null): number {
  return unreadFrom && unreadFrom > 0 ? Math.min(readUpTo, unreadFrom - 1) : readUpTo;
}

export interface UnreadMessageLike {
  clientMessageId: string;
  senderId: string;
  serverSequence?: number | null;
  messageType?: string;
  deletedAt?: string | null;
}

/** Does this message count as unread for `me` with this cursor? Your own never do. */
export function isUnreadMessage(m: UnreadMessageLike, me: string, cursor: number): boolean {
  return m.senderId !== me && m.serverSequence != null && m.serverSequence > cursor && !m.deletedAt;
}

/**
 * The "N unread messages" line inside a chat: drawn just above the first unread message from
 * someone else. null when nothing is unread.
 */
export function unreadDivider(
  messages: readonly UnreadMessageLike[],
  me: string,
  cursor: number,
): { beforeId: string; count: number } | null {
  let first: string | null = null;
  let count = 0;
  for (const m of messages) {
    if (!isUnreadMessage(m, me, cursor)) continue;
    if (!first) first = m.clientMessageId;
    count++;
  }
  return first ? { beforeId: first, count } : null;
}

export function unreadDividerLabel(count: number): string {
  return count === 1 ? '1 unread message' : `${count} unread messages`;
}

/**
 * "Mark as read" on one message you had marked unread: the unread part now starts after it
 * (at the next message from someone else), or ends when there is none. Returns the new
 * `unreadFrom` (null = nothing left marked).
 */
export function unreadFromAfterRead(
  messages: readonly UnreadMessageLike[],
  me: string,
  readSeq: number,
): number | null {
  for (const m of messages)
    if (m.senderId !== me && m.serverSequence != null && m.serverSequence > readSeq && !m.deletedAt)
      return m.serverSequence;
  return null;
}

/**
 * Which read action a message offers you: 'unread' for a read message from someone else,
 * 'read' for one that is unread for you, none for your own, system or unsent messages.
 */
export function messageReadAction(
  m: UnreadMessageLike,
  me: string,
  cursor: number,
): 'read' | 'unread' | null {
  if (m.senderId === me || m.serverSequence == null || m.deletedAt || m.messageType === 'system')
    return null;
  return m.serverSequence > cursor ? 'read' : 'unread';
}

export const MAX_CHAT_NICKNAME = 60;
export const MAX_SECTION_NAME = 30;
/** Your own chat-list sections (Teams custom sections); at most this many names. */
export const MAX_CHAT_SECTIONS = 20;

/**
 * POST /v1/conversations/:id/clear. `through` is the newest message this device had, so a message
 * that arrived meanwhile isn't cleared unseen. Absent = everything so far.
 */
export const ClearChatRequestSchema = z.object({
  through: z.number().int().nonnegative().optional(),
});

/**
 * PUT /v1/conversations/:id/my-view: your private view of one chat. Each field is optional;
 * null or '' clears a name or section.
 */
export const SetMyChatViewRequestSchema = z
  .object({
    markedUnread: z.boolean().optional(),
    /**
     * Mark unread from this message (its serverSequence): everything from it on counts as
     * unread for you again. Personal only: your read receipt never moves back. null clears.
     */
    unreadFrom: z.number().int().positive().nullable().optional(),
    hidden: z.boolean().optional(),
    nickname: z.string().trim().max(MAX_CHAT_NICKNAME).nullable().optional(),
    section: z.string().trim().max(MAX_SECTION_NAME).nullable().optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change' });
export type SetMyChatViewRequest = z.infer<typeof SetMyChatViewRequestSchema>;

/** Your section names, A to Z (case-insensitive). */
export function chatSections(cs: readonly { mySection?: string | null }[]): string[] {
  const seen = new Map<string, string>();
  for (const c of cs) if (c.mySection) seen.set(c.mySection.toLowerCase(), c.mySection);
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

/** Does a chat belong under an inbox chip? Archived chats show only under Archived. */
export function inInboxFilter(
  c: InboxRowLike,
  origin: InboxOrigin,
  filter: InboxFilter,
  unread: number,
): boolean {
  if (filter === 'archived') return !!c.myArchivedAt && c.kind !== 'personal';
  if (c.myArchivedAt) return false;
  if (filter === 'hidden') return isHiddenChat(c);
  if (isHiddenChat(c)) return false;
  switch (filter) {
    case 'unread':
      return isUnreadChat(c, unread);
    case 'read':
      return !isUnreadChat(c, unread);
    case 'personal':
      // One-to-one chats (not groups, channels or your own Personal Space).
      return c.kind === 'dm';
    case 'internal':
      return origin === 'internal';
    case 'external':
      return origin === 'external';
    case 'groups':
      return c.kind === 'group' || c.kind.startsWith('channel');
    case 'pinned':
      return !!c.myPinnedAt;
    case 'favourites':
      return !!c.myFavouriteAt;
    case 'muted':
      return (c.myNotifyLevel ?? 'all') !== 'all';
    default:
      return true;
  }
}

/**
 * Inbox order (WhatsApp / Instagram): pinned chats first (latest pin on top), then every chat,
 * group or channel by its latest message, newest first. Never grouped by kind.
 */
export function compareInbox(a: InboxRowLike, b: InboxRowLike): number {
  const pa = a.myPinnedAt ?? '';
  const pb = b.myPinnedAt ?? '';
  if (pa || pb) {
    if (!pa) return 1;
    if (!pb) return -1;
    if (pa !== pb) return pb.localeCompare(pa);
  }
  return (b.lastMessageAt ?? b.createdAt).localeCompare(a.lastMessageAt ?? a.createdAt);
}

/**
 * Which chats each filter shows and how many. `unread(c)` is the caller's unread count.
 * Archived chats appear only under Archived; the Personal Space only under All and Favourites.
 */
export function chatFilterCounts<
  C extends {
    conversationId: string;
    kind: string;
    myRole: string | null;
    myArchivedAt?: string | null;
    myFavouriteAt?: string | null;
    createdBy: string;
  },
>(conversations: C[], me: string, unread: (c: C) => number) {
  const joined = conversations.filter((c) => c.myRole !== null);
  const live = joined.filter((c) => !c.myArchivedAt);
  const groups = live.filter((c) => c.kind === 'group' || c.kind.startsWith('channel'));
  return {
    all: live.length,
    unread: live.filter((c) => unread(c) > 0).length,
    unreadMessages: live.reduce((n, c) => n + unread(c), 0),
    favourites: live.filter((c) => !!c.myFavouriteAt).length,
    groups: groups.length,
    groupsCreated: groups.filter((c) => c.createdBy === me).length,
    archived: joined.filter((c) => !!c.myArchivedAt && c.kind !== 'personal').length,
  };
}

export function inChatFilter(
  c: {
    kind: string;
    myRole: string | null;
    myArchivedAt?: string | null;
    myFavouriteAt?: string | null;
  },
  filter: ChatFilter,
  unread: number,
): boolean {
  if (filter === 'archived') return !!c.myArchivedAt && c.kind !== 'personal';
  if (c.myArchivedAt) return false;
  switch (filter) {
    case 'unread':
      return unread > 0;
    case 'favourites':
      return !!c.myFavouriteAt;
    case 'groups':
      return c.kind === 'group' || c.kind.startsWith('channel');
    default:
      return true;
  }
}

// ---------- My Personal Space ----------

export const PERSONAL_SPACE_NAME = 'My Personal Space';
export const PERSONAL_SPACE_SUBTITLE = 'Private space for your messages, files and reminders.';
export const PERSONAL_SPACE_LABEL = 'Personal Chat';

/** Labels (categories) on messages in your Personal Space. */
export const MAX_LABELS_PER_MESSAGE = 5;
export const MAX_LABEL_LENGTH = 30;
export const LabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_LABEL_LENGTH)
  .regex(/^[^\n\r\t]+$/, 'one line');
/** PUT /v1/messages/:id/labels — Personal Space only; replaces the message's labels. */
export const SetMessageLabelsRequestSchema = z.object({
  labels: z.array(LabelSchema).max(MAX_LABELS_PER_MESSAGE),
});
export type SetMessageLabelsRequest = z.infer<typeof SetMessageLabelsRequestSchema>;

/** Suggested labels offered before you have any of your own. */
export const SUGGESTED_LABELS = ['Important', 'To do', 'Ideas', 'Documents', 'Links', 'Meetings'];

/** `metadata.labels` on a Personal Space message (deduplicated, case-insensitively). */
export function labelsOf(m: { metadata?: Record<string, unknown> }): string[] {
  const raw = m.metadata?.labels;
  return Array.isArray(raw) ? raw.filter((l): l is string => typeof l === 'string') : [];
}

export function normalizeLabels(labels: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of labels) {
    const t = l.trim().replace(/\s+/g, ' ');
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    out.push(t);
  }
  return out.slice(0, MAX_LABELS_PER_MESSAGE);
}

/** Filters on GET /v1/personal-space/items. */
export const PERSONAL_FILTERS = [
  'all',
  'photos',
  'videos',
  'documents',
  'links',
  'voice',
  'audio',
  'pinned',
  'reminders',
] as const;
export const PersonalFilterSchema = z.enum(PERSONAL_FILTERS);
export type PersonalFilter = z.infer<typeof PersonalFilterSchema>;
export const PERSONAL_FILTER_LABEL: Record<PersonalFilter, string> = {
  all: 'All',
  photos: 'Photos',
  videos: 'Videos',
  documents: 'Documents',
  links: 'Links',
  voice: 'Voice notes',
  audio: 'Audio',
  pinned: 'Pinned',
  reminders: 'Reminders',
};

/** GET /v1/personal-space/items?filter=&q=&label=&order=&before=&limit= */
export const PersonalItemsQuerySchema = z.object({
  filter: PersonalFilterSchema.default('all'),
  q: z.string().trim().max(200).default(''),
  label: LabelSchema.optional(),
  order: z.enum(['newest', 'oldest']).default('newest'),
  /** Page after this serverSequence (exclusive), in the chosen order. */
  cursor: z.coerce.number().int().nonnegative().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type PersonalItemsQuery = z.input<typeof PersonalItemsQuerySchema>;

/** Which filter a message belongs to, by its files and text (shared by server and apps). */
export function personalKinds(m: {
  content: { text: string };
  attachments?: { mimeType: string; recording?: string | null; deletedAt?: string | null }[];
  metadata?: Record<string, unknown>;
  pinned?: unknown;
}): Set<PersonalFilter> {
  const out = new Set<PersonalFilter>(['all']);
  const fwd = m.metadata?.forwarded as { text?: string } | undefined;
  const text = `${m.content.text} ${fwd?.text ?? ''}`;
  if (new RegExp(URL_RE.source, 'i').test(text)) out.add('links');
  for (const a of m.attachments ?? []) {
    if (a.deletedAt) continue;
    if (a.recording === 'voice') out.add('voice');
    else if (a.mimeType.startsWith('image/')) out.add('photos');
    else if (a.mimeType.startsWith('video/')) out.add('videos');
    else if (a.mimeType.startsWith('audio/')) out.add('audio');
    else out.add('documents');
  }
  if (m.pinned) out.add('pinned');
  return out;
}
export const URL_RE = /\bhttps?:\/\/[^\s<>"']+|\bwww\.[^\s<>"']+\.[a-z]{2,}[^\s<>"']*/gi;

// ---------- Reminders ----------

/**
 * "Remind me" on any message you can read: at remindAt the server posts a reminder card in your
 * Personal Space (so it syncs like any message) and notifies you (in-app, push), respecting your
 * notification settings. Reminders are private to you.
 */
export const REMINDER_STATUSES = ['scheduled', 'fired', 'cancelled'] as const;
export const ReminderStatusSchema = z.enum(REMINDER_STATUSES);
export type ReminderStatus = z.infer<typeof ReminderStatusSchema>;
export const REMINDER_MIN_LEAD_MS = 30_000;
export const REMINDER_MAX_LEAD_MS = 2 * 365 * 24 * 3600_000;
export const MAX_REMINDERS_PER_USER = 500;
export const MAX_REMINDER_NOTE = 200;

export const ReminderSchema = z.object({
  reminderId: ServerIdSchema,
  clientReminderId: ClientIdSchema,
  messageId: ServerIdSchema,
  conversationId: ServerIdSchema,
  remindAt: z.string().datetime(),
  note: z.string().nullable(),
  /** The message's text (or "2 attachments") when the reminder was set. */
  preview: z.string(),
  status: ReminderStatusSchema,
  firedAt: z.string().datetime().nullable(),
  /** The reminder card posted in your Personal Space when it fired. */
  cardMessageId: ServerIdSchema.nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Reminder = z.infer<typeof ReminderSchema>;

/** POST /v1/reminders — idempotent on clientReminderId. */
export const CreateReminderRequestSchema = z.object({
  clientReminderId: ClientIdSchema,
  messageId: ServerIdSchema,
  remindAt: z.string().datetime(),
  note: z.string().trim().max(MAX_REMINDER_NOTE).nullable().default(null),
});
export type CreateReminderRequest = z.input<typeof CreateReminderRequestSchema>;

/** PATCH /v1/reminders/:id — move a scheduled reminder (or snooze a fired one). */
export const UpdateReminderRequestSchema = z.object({ remindAt: z.string().datetime() });

/** GET /v1/reminders?status=&messageId= (default: scheduled). */
export const ListRemindersQuerySchema = z.object({
  status: z.enum(['scheduled', 'fired', 'all']).default('scheduled'),
  messageId: ServerIdSchema.optional(),
});

/** `metadata.reminder` on the reminder card in your Personal Space. */
export const ReminderCardSchema = z.object({
  reminderId: ServerIdSchema,
  messageId: ServerIdSchema,
  conversationId: ServerIdSchema,
  preview: z.string(),
  note: z.string().nullable(),
});
export type ReminderCard = z.infer<typeof ReminderCardSchema>;
export function reminderCardOf(m: { metadata?: Record<string, unknown> }): ReminderCard | null {
  const r = ReminderCardSchema.safeParse(m.metadata?.reminder);
  return r.success ? r.data : null;
}

/** Quick picks for "Remind me", in the person's local time. */
export function reminderPresets(now = new Date()): { key: string; label: string; at: Date }[] {
  const at = (d: Date, h: number, m = 0) => {
    const x = new Date(d);
    x.setHours(h, m, 0, 0);
    return x;
  };
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const nextWeek = new Date(now);
  nextWeek.setDate(now.getDate() + ((8 - now.getDay()) % 7 || 7));
  const out = [
    { key: '30m', label: 'In 30 minutes', at: new Date(now.getTime() + 30 * 60_000) },
    { key: '1h', label: 'In 1 hour', at: new Date(now.getTime() + 3600_000) },
    { key: 'tomorrow', label: 'Tomorrow at 9:00', at: at(tomorrow, 9) },
    { key: 'nextweek', label: 'Next Monday at 9:00', at: at(nextWeek, 9) },
  ];
  const evening = at(now, 18);
  if (evening.getTime() - now.getTime() > 90 * 60_000)
    out.splice(2, 0, { key: 'tonight', label: 'Today at 18:00', at: evening });
  return out;
}
