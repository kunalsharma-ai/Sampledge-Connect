/**
 * Deleting and recovering messages and chats, and disappearing messages (docs/messaging.md):
 *
 * - Delete for me: hides a message from your own devices only. It waits in Recently Deleted
 *   (days set by the organization, 30 by default) where you can restore it.
 * - Delete for everyone: removes it for everyone ("This message was deleted"). Undo works for a
 *   few seconds (organization setting, 10 by default); after that it is gone for good.
 * - Delete chat: clears the history and hides the chat for you only (you stay in it; a new
 *   message brings it back, empty). Restore it from Recently Deleted.
 * - Disappearing messages: per chat. Messages sent while it is on vanish for everyone after the
 *   chosen time, removed by the server (with their files), whether or not devices are online.
 */
import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import type { Message } from './messages.js';
import type { Conversation } from './conversations.js';

export const DELETE_SCOPES = ['me', 'everyone'] as const;
export type DeleteScope = (typeof DELETE_SCOPES)[number];

/** DELETE /v1/messages/:id?scope=me|everyone (no scope = everyone, as before). */
export const DeleteMessageQuerySchema = z.object({
  scope: z.enum(DELETE_SCOPES).default('everyone'),
});

/** POST /v1/messages/delete: several at once (Select → Delete). */
export const DeleteMessagesRequestSchema = z.object({
  messageIds: z.array(ServerIdSchema).min(1).max(100),
  scope: z.enum(DELETE_SCOPES),
});
export type DeleteMessagesRequest = z.infer<typeof DeleteMessagesRequestSchema>;

/** What POST /v1/messages/delete answers. DELETE /v1/messages/:id answers the message itself. */
export interface DeleteResult {
  scope: DeleteScope;
  /** As each person's devices should now show them (hiddenForMe for "me", tombstones for "everyone"). */
  messages: Message[];
  /** Ones that couldn't be deleted this way, with why (for example the time limit). */
  failed: { messageId: string; reason: string }[];
  /** Undo works until then; null = it can't be undone. */
  undoUntil: string | null;
}

const HOUR = 3600;
const DAY = 24 * HOUR;
/** Disappearing message timers offered in apps (seconds; null = off). Custom is any value in range. */
export const DISAPPEARING_PRESETS: { seconds: number | null; label: string }[] = [
  { seconds: null, label: 'Off' },
  { seconds: DAY, label: '24 hours' },
  { seconds: 3 * DAY, label: '3 days' },
  { seconds: 7 * DAY, label: '7 days' },
  { seconds: 13 * DAY, label: '13 days' },
  { seconds: 14 * DAY, label: '14 days' },
  { seconds: 17 * DAY, label: '17 days' },
  { seconds: 30 * DAY, label: '30 days' },
];
export const DISAPPEARING_MIN_SECONDS = 5 * 60;
export const DISAPPEARING_MAX_SECONDS = 365 * DAY;

/** PUT /v1/conversations/:id/disappearing */
export const SetDisappearingSchema = z.object({
  seconds: z.number().int().min(DISAPPEARING_MIN_SECONDS).max(DISAPPEARING_MAX_SECONDS).nullable(),
});
export type SetDisappearing = z.infer<typeof SetDisappearingSchema>;

/** "7 days", "24 hours", "90 minutes", "Off". */
export function disappearingLabel(seconds: number | null | undefined): string {
  if (!seconds) return 'Off';
  const preset = DISAPPEARING_PRESETS.find((p) => p.seconds === seconds);
  if (preset) return preset.label;
  if (seconds % DAY === 0) return `${seconds / DAY} day${seconds === DAY ? '' : 's'}`;
  if (seconds % HOUR === 0) return `${seconds / HOUR} hour${seconds === HOUR ? '' : 's'}`;
  const m = Math.round(seconds / 60);
  return `${m} minute${m === 1 ? '' : 's'}`;
}

/** When a message vanishes (from metadata.expiresAt), or null. */
export function messageExpiresAt(m: Pick<Message, 'metadata'>): Date | null {
  const v = m.metadata?.expiresAt;
  return typeof v === 'string' ? new Date(v) : null;
}

/** True once a disappearing message's time is up (apps hide it even before the server runs). */
export function isExpired(m: Pick<Message, 'metadata'>, now: number = Date.now()): boolean {
  if (m.metadata?.expired === true) return true;
  // Temporary messages keep their bubble ("Expired"); the server erases the content.
  if (m.metadata?.temporary) return false;
  const at = messageExpiresAt(m);
  return !!at && at.getTime() <= now;
}

/** A message that should not be kept on this device (hidden for me, or expired). */
export function shouldDropLocally(
  m: Pick<Message, 'metadata'> & { hiddenForMe?: boolean },
  now: number = Date.now(),
): boolean {
  return !!m.hiddenForMe || isExpired(m, now);
}

export const RECENTLY_DELETED_KINDS = [
  'text',
  'image',
  'video',
  'voice',
  'document',
  'link',
  'poll',
  'chat',
] as const;
export type RecentlyDeletedKind = (typeof RECENTLY_DELETED_KINDS)[number];

/** One entry in Recently Deleted (GET /v1/recently-deleted). Only yours, never anyone else's. */
export interface RecentlyDeletedItem {
  /** Message id, or conversation id for a chat. */
  id: string;
  type: 'message' | 'chat';
  kind: RecentlyDeletedKind;
  scope: DeleteScope;
  conversationId: string;
  /** Chat name for groups and channels; null for a DM (apps show the other person). */
  conversationName: string | null;
  conversationKind: string;
  /** Who sent it (messages). */
  senderId: string | null;
  /** Text or file name, at most 200 characters; for a chat, how many messages it held. */
  preview: string;
  /** Messages: when it was sent. */
  sentAt: string | null;
  deletedAt: string;
  /** Restore works until then. */
  restoreUntil: string;
}

/** POST /v1/recently-deleted/restore and /purge */
export const RecentlyDeletedActionSchema = z.object({
  items: z
    .array(z.object({ id: ServerIdSchema, type: z.enum(['message', 'chat']) }))
    .min(1)
    .max(100),
});
export type RecentlyDeletedAction = z.infer<typeof RecentlyDeletedActionSchema>;

/** GET /v1/recently-deleted */
export interface RecentlyDeletedList {
  items: RecentlyDeletedItem[];
  /** How long things stay (organization setting). */
  days: number;
}

/** What restore and purge answer. Restored messages and chats also arrive through sync. */
export interface RecentlyDeletedActionResult {
  done: { id: string; type: 'message' | 'chat' }[];
  failed: { id: string; type: 'message' | 'chat'; reason: string }[];
  messages: Message[];
  conversations: Conversation[];
}

/** What kind of content a message is, for Recently Deleted and labels. */
export function messageKind(
  m: Pick<Message, 'content' | 'attachments' | 'poll' | 'metadata'>,
): RecentlyDeletedKind {
  const a = m.attachments?.[0];
  if (m.poll) return 'poll';
  if (a) {
    if (a.recording === 'voice' || a.mimeType.startsWith('audio/')) return 'voice';
    if (a.mimeType.startsWith('image/')) return 'image';
    if (a.mimeType.startsWith('video/')) return 'video';
    return 'document';
  }
  if (/\bhttps?:\/\/|\bwww\./i.test(m.content.text ?? '')) return 'link';
  return 'text';
}

export const RECENTLY_DELETED_KIND_LABEL: Record<RecentlyDeletedKind, string> = {
  text: 'Message',
  image: 'Photo',
  video: 'Video',
  voice: 'Voice message',
  document: 'Document',
  link: 'Link',
  poll: 'Poll',
  chat: 'Chat',
};
