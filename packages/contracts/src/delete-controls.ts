/**
 * Delete controls everywhere (docs/delete-controls.md).
 *
 * The words mean the same thing on every screen:
 * - Archive: hidden or read-only, nothing is lost, Restore brings it back.
 * - Remove: takes something off a list (a person from a group, a call from your log). The thing
 *   itself, and everyone else's copy, stays.
 * - Delete: gone from the app. Where a restore period applies it waits in a Deleted list first.
 * - Permanently delete: erased now, with no restore. Legal holds still keep what they cover.
 *
 * Every confirmation names how many items and what kind (deleteConfirmTitle) before anything
 * happens, and the server checks each delete against the person's role.
 */
import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import type { ConversationKind } from './conversations.js';

/** Days a group or channel deleted for everyone can be restored before it is erased. */
export const DELETED_CONVERSATION_RESTORE_DAYS = 30;

export const DELETE_ACTION_WORDS = {
  archive: {
    label: 'Archive',
    help: 'Hidden or read-only. Nothing is lost, and you can restore it.',
  },
  remove: {
    label: 'Remove',
    help: 'Taken off this list only. The item itself, and other people’s copies, stay.',
  },
  delete: {
    label: 'Delete',
    help: 'Gone from the app. Where a restore period applies, it waits in Deleted first.',
  },
  permanent: {
    label: 'Permanently delete',
    help: 'Erased now and can’t be restored. Items under a legal hold are kept.',
  },
} as const;
export type DeleteAction = keyof typeof DELETE_ACTION_WORDS;

/** "Delete 3 calls?", "Delete 1 notification?" */
export function deleteConfirmTitle(
  action: DeleteAction,
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  return `${DELETE_ACTION_WORDS[action].label} ${count} ${count === 1 ? singular : plural}?`;
}

/** Kinds that can be deleted for everyone (DMs and your Personal Space can only be deleted for you). */
export const DELETABLE_FOR_EVERYONE_KINDS: readonly ConversationKind[] = [
  'group',
  'channel_public',
  'channel_private',
];

/** POST /v1/conversations/:id/delete-for-everyone. dryRun answers what would be deleted. */
export const DeleteForEveryoneRequestSchema = z.object({
  dryRun: z.boolean().optional(),
});
export type DeleteForEveryoneRequest = z.infer<typeof DeleteForEveryoneRequestSchema>;

/** What a delete for everyone covers (the confirmation shows these counts). */
export interface DeleteForEveryonePreview {
  conversationId: string;
  kind: ConversationKind;
  name: string | null;
  members: number;
  messages: number;
  files: number;
  /** A legal hold covers it: it can be deleted from the app but is never erased while held. */
  held: boolean;
  restoreDays: number;
}

/** One row of Settings → Deleted groups and channels (GET /v1/conversations/deleted). */
export interface DeletedConversation {
  conversationId: string;
  kind: ConversationKind;
  name: string | null;
  members: number;
  messages: number;
  deletedAt: string;
  deletedBy: string;
  deletedByName: string;
  /** It is erased for good after this, unless a legal hold covers it. */
  purgeAfter: string;
  held: boolean;
  canRestore: boolean;
  canPurge: boolean;
}
export interface DeletedConversationList {
  items: DeletedConversation[];
}

/** POST /v1/conversations/deleted/purge: Permanently delete now. */
export const PurgeConversationsRequestSchema = z.object({
  conversationIds: z.array(ServerIdSchema).min(1).max(100),
});
export type PurgeConversationsRequest = z.infer<typeof PurgeConversationsRequestSchema>;
export interface PurgeConversationsResult {
  purged: string[];
  /** Kept because of a legal hold, or not yours to erase. */
  kept: { conversationId: string; reason: string }[];
}

/** POST /v1/conversations/delete-for-me: several chats at once (Chat management → Select). */
export const DeleteChatsRequestSchema = z.object({
  conversationIds: z.array(ServerIdSchema).min(1).max(100),
});
export type DeleteChatsRequest = z.infer<typeof DeleteChatsRequestSchema>;
export interface DeleteChatsResult {
  deleted: string[];
  failed: { conversationId: string; reason: string }[];
}

/** POST /v1/notifications/delete: some, or every one of yours. Permanent. */
export const DeleteNotificationsRequestSchema = z.union([
  z.object({ notificationIds: z.array(ServerIdSchema).min(1).max(200) }),
  z.object({ all: z.literal(true) }),
]);
export type DeleteNotificationsRequest = z.infer<typeof DeleteNotificationsRequestSchema>;
export interface DeleteNotificationsResult {
  deleted: number;
  unreadCount: number;
}
/** Realtime `notification:deleted` to the owner's devices. */
export type NotificationsDeletedEvent = { notificationIds: string[] } | { all: true };

/**
 * Settings → Members → Manage → Delete chats (docs/account-management.md → Delete chats).
 * The owner or a full super admin deletes a person's one-to-one chats for both people while the
 * person's account, role, groups and seat stay exactly as they are. Each chat waits in
 * Administration → Deleted items for DELETED_CONVERSATION_RESTORE_DAYS, and a legal hold keeps it
 * from ever being erased.
 */
export interface PersonChat {
  conversationId: string;
  /** The other person in the chat. */
  otherUserId: string;
  otherName: string;
  messages: number;
  files: number;
  lastMessageAt: string | null;
  /** A legal hold covers it: it can be deleted from the app but is never erased while held. */
  held: boolean;
}
export interface PersonChatList {
  userId: string;
  displayName: string;
  chats: PersonChat[];
  restoreDays: number;
}

/** POST /v1/admin/people/:userId/chats/delete */
export const DeletePersonChatsRequestSchema = z.object({
  conversationIds: z.array(ServerIdSchema).min(1).max(500),
  reason: z.string().trim().max(300).default(''),
});
export type DeletePersonChatsRequest = z.input<typeof DeletePersonChatsRequestSchema>;
export interface DeletePersonChatsResult {
  deleted: string[];
  /** Deleted from the app, but a legal hold keeps the messages until it is released. */
  held: string[];
  failed: { conversationId: string; reason: string }[];
  restoreDays: number;
}
