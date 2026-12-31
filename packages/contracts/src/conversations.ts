import { z } from 'zod';

/**
 * Per-conversation notification level for the caller.
 * all: mentions, replies and (in DMs) every message notify. mentions: only @mentions notify.
 * none: nothing notifies; unread counts still work.
 */
export const NOTIFY_LEVELS = ['all', 'mentions', 'none'] as const;
export const NotifyLevelSchema = z.enum(NOTIFY_LEVELS);
export type NotifyLevel = z.infer<typeof NotifyLevelSchema>;
export const SetNotifyLevelRequestSchema = z.object({ level: NotifyLevelSchema });
import { ServerIdSchema } from './ids.js';
import { PartnerAppKeySchema } from './partner-apps.js';
import { ChatBackgroundAdjustSchema, SharedChatThemeSchema } from './chat-themes.js';
import { ConversationRoleSchema } from './permissions.js';
import { GroupIconSchema, GroupInviteSchema, GroupSettingsSchema } from './groups.js';

/**
 * One collection backs every kind of conversation. A "channel" is a
 * conversation whose kind is channel_public or channel_private.
 * Planned kinds: 'project' (Samptrek-linked), 'department', 'external' (client inbox).
 */
export const CONVERSATION_KINDS = [
  'dm',
  'group',
  'channel_public',
  'channel_private',
  /** My Personal Space: the owner is the only member (docs/chat-spaces.md). */
  'personal',
] as const;
export const ConversationKindSchema = z.enum(CONVERSATION_KINDS);
export type ConversationKind = z.infer<typeof ConversationKindSchema>;

export const ConversationSchema = z.object({
  conversationId: ServerIdSchema,
  tenantId: ServerIdSchema,
  workspaceId: ServerIdSchema,
  kind: ConversationKindSchema,
  /** null for DMs; the UI shows the other member's name. */
  name: z.string().nullable(),
  topic: z.string().nullable(),
  memberIds: z.array(ServerIdSchema),
  createdBy: ServerIdSchema,
  createdAt: z.string().datetime(),
  /** Organization archive: read-only for everyone (owners and admins). */
  archivedAt: z.string().datetime().nullable(),
  /** The caller's own archive (Archived Chats): hidden from their main list, private to them. */
  myArchivedAt: z.string().datetime().nullable().optional(),
  /** The caller marked this chat as a favourite (private to them). */
  myFavouriteAt: z.string().datetime().nullable().optional(),
  /** The caller pinned this chat to the top of their list (private to them, up to 5). */
  myPinnedAt: z.string().datetime().nullable().optional(),
  /** The caller marked this chat unread (bold + dot) until they open it again. Private. */
  myMarkedUnreadAt: z.string().datetime().nullable().optional(),
  /** The caller marked messages unread from this serverSequence on (docs/read-unread.md). Private. */
  myUnreadFrom: z.number().int().positive().nullable().optional(),
  /** The caller hid this chat from their list; it comes back with the next message. Private. */
  myHiddenAt: z.string().datetime().nullable().optional(),
  /** The caller's own name for this chat (Rename for me). Only they see it. */
  myNickname: z.string().nullable().optional(),
  /** The caller's own chat-list section this chat sits in (custom sections). Private. */
  mySection: z.string().nullable().optional(),
  /**
   * The caller deleted this chat (for themselves): messages up to this serverSequence are gone
   * from their devices, and the chat stays out of their list until a newer message arrives.
   */
  myClearedThrough: z.number().int().nonnegative().optional(),
  myDeletedAt: z.string().datetime().nullable().optional(),
  /** Disappearing messages: new messages vanish this many seconds after sending. Absent = off. */
  disappearingSeconds: z.number().int().positive().nullable().optional(),
  /** A game's own chat room (Games hub): the game id. Absent for every other chat. */
  gameId: z.string().nullable().optional(),
  /**
   * The players' chat of one multiplayer game room (docs/games-hub.md → Chat inside a game).
   * Members follow the room; it stays out of the chat list. Absent for every other chat.
   */
  gameRoomId: z.string().nullable().optional(),
  /**
   * SampConnect Network: this group is the Social side of a work group (docs/messaging.md →
   * Work and Social mode). The app folds the two into one row with a Work/Social toggle.
   */
  socialOf: z.object({ conversationId: z.string() }).nullable().optional(),
  /**
   * Direct chats: the Samp app this chat belongs to (docs/app-chats.md). Each app has its own chat between two people,
   * and shows only that one. Absent = SampConnect only.
   */
  app: PartnerAppKeySchema.optional(),
  /** Direct chats: with the business account of a workspace (docs/broadcasts.md → SampConnect). */
  business: z
    .object({
      businessId: z.string(),
      name: z.string(),
      /** What the viewer allows: offers (null = not answered), and nothing at all. */
      offers: z.boolean().nullable(),
      stopped: z.boolean(),
    })
    .optional(),
  /** Direct chats: the Samp apps both people use, which the chat's switch offers. Absent = none. */
  sharedApps: z.array(PartnerAppKeySchema).optional(),
  /** Team chat of that room: the team number. Absent or null = everyone in the room. */
  gameTeam: z.number().int().nonnegative().nullable().optional(),
  /** Highest changeSequence assigned in this conversation. */
  lastChangeSequence: z.number().int().nonnegative(),
  lastMessageAt: z.string().datetime().nullable(),
  /** Caller's own membership details. */
  myRole: ConversationRoleSchema.nullable(),
  /** The caller's notification level for this conversation (default 'all'). */
  myNotifyLevel: NotifyLevelSchema.default('all'),
  /**
   * Channels only. 'moderators' makes it an announcement channel: only conversation owners
   * and moderators (and tenant admins) can post; everyone can read and react.
   * Absent means 'everyone'.
   */
  postingPolicy: z.enum(['everyone', 'moderators']).optional(),
  /**
   * Private channels and groups: false stops members forwarding messages out of it (moderators
   * set it). Absent means allowed.
   */
  allowForwarding: z.boolean().optional(),
  /** The caller can read but not post (a guest in a project). Absent means they can post. */
  myReadOnly: z.boolean().optional(),
  /**
   * The picture behind this chat, shared by everyone in it (set from the chat's details).
   * Absent means none: each person's own all-chats picture or chat theme shows instead.
   */
  background: z
    .object({
      /** An image attachment uploaded to this conversation. */
      attachmentId: ServerIdSchema,
      adjust: ChatBackgroundAdjustSchema,
      setBy: ServerIdSchema,
      updatedAt: z.string().datetime(),
    })
    .optional(),
  /**
   * A chat theme someone applied for everyone in this chat ("Apply for both"). Each person's
   * own theme for this chat still wins for them. Absent means none.
   */
  sharedTheme: SharedChatThemeSchema.optional(),
  /** Groups and channels: the picture everyone sees (photo, picture or emoji). Absent = initials. */
  icon: GroupIconSchema.optional(),
  /** Groups and channels: members who are admins (the owner and moderators). */
  adminIds: z.array(ServerIdSchema).optional(),
  /** Groups and channels: the owner (who created it, or took over when the owner left). */
  ownerId: ServerIdSchema.nullable().optional(),
  /** Groups: who may edit info, add people and send (docs/groups.md). */
  groupSettings: GroupSettingsSchema.optional(),
  /** Groups: the invite link, shown only to people who may add members. Absent = none. */
  invite: GroupInviteSchema.optional(),
});
export type Conversation = z.infer<typeof ConversationSchema>;
export type ConversationBackground = NonNullable<Conversation['background']>;

/** PUT /v1/conversations/:id/background — sets the shared chat picture. DELETE removes it. */
export const SetConversationBackgroundRequestSchema = z.object({
  attachmentId: ServerIdSchema,
  adjust: ChatBackgroundAdjustSchema,
});

/** PUT /v1/conversations/:id/posting-policy — channel owners and moderators. */
export const SetPostingPolicyRequestSchema = z.object({
  policy: z.enum(['everyone', 'moderators']),
});
export type PostingPolicy = z.infer<typeof SetPostingPolicyRequestSchema>['policy'];

/** PUT /v1/conversations/:id/forwarding — owners and moderators of private channels and groups. */
export const SetForwardingRequestSchema = z.object({ allowed: z.boolean() });

export const GROUP_MAX_MEMBERS = 256;

const ChannelName = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u, 'use letters, numbers, spaces, - _ .');

export const CreateConversationRequestSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('dm'),
    memberIds: z.array(ServerIdSchema).length(1),
    /** That app's own chat; null = the SampConnect-only one. Left out: the one used last (docs/app-chats.md). */
    app: PartnerAppKeySchema.nullable().optional(),
  }),
  z.object({
    kind: z.literal('group'),
    /** Everyone besides you: one person is enough (WhatsApp-style). */
    memberIds: z.array(ServerIdSchema).min(1).max(GROUP_MAX_MEMBERS),
    name: z.string().trim().max(80).optional(),
    /** The group description. */
    topic: z.string().trim().max(250).optional(),
  }),
  z.object({
    kind: z.enum(['channel_public', 'channel_private']),
    name: ChannelName,
    topic: z.string().trim().max(250).optional(),
    memberIds: z.array(ServerIdSchema).max(500).default([]),
  }),
]);
export type CreateConversationRequest = z.input<typeof CreateConversationRequestSchema>;

/**
 * PATCH /v1/conversations/:id with a name or topic: rename a group or channel, or change its
 * description (channels: owners and moderators; groups: per the group's "Edit group info"
 * setting). Direct messages have neither. An empty group name goes back to the members' names.
 */
export const UpdateConversationRequestSchema = z
  .object({
    name: z.string().trim().max(80),
    topic: z.string().trim().max(250).nullable(),
  })
  .partial()
  .refine((r) => r.name !== undefined || r.topic !== undefined, 'nothing to update');
export type UpdateConversationRequest = z.input<typeof UpdateConversationRequestSchema>;

/** Same rule as creating a channel. */
export const isValidChannelName = (name: string) => ChannelName.safeParse(name).success;

export const AddMembersRequestSchema = z.object({
  userIds: z.array(ServerIdSchema).min(1).max(500),
});
