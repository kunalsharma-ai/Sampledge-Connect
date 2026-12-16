import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import type { ConversationRole } from './permissions.js';

/**
 * Group chats (docs/groups.md): a group icon (photo, picture or emoji), description, admins,
 * member permissions, an invite link and "Seen by" for each message.
 */

/** Backgrounds an emoji group icon can sit on (gradients, painted the same on web and phone). */
export const GROUP_ICON_COLORS = [
  { id: 'emerald', from: '#10b981', to: '#047857' },
  { id: 'ocean', from: '#38bdf8', to: '#1d4ed8' },
  { id: 'violet', from: '#a78bfa', to: '#6d28d9' },
  { id: 'rose', from: '#fb7185', to: '#be123c' },
  { id: 'sunset', from: '#fbbf24', to: '#ea580c' },
  { id: 'gold', from: '#fde68a', to: '#ca8a04' },
  { id: 'teal', from: '#5eead4', to: '#0f766e' },
  { id: 'berry', from: '#f472b6', to: '#9d174d' },
  { id: 'slate', from: '#94a3b8', to: '#334155' },
  { id: 'night', from: '#6366f1', to: '#1e1b4b' },
  { id: 'lime', from: '#bef264', to: '#4d7c0f' },
  { id: 'coral', from: '#fdba74', to: '#e11d48' },
] as const;
export type GroupIconColorId = (typeof GROUP_ICON_COLORS)[number]['id'];
const COLOR_IDS = GROUP_ICON_COLORS.map((c) => c.id) as [GroupIconColorId, ...GroupIconColorId[]];
export const groupIconColor = (id: string | undefined) =>
  GROUP_ICON_COLORS.find((c) => c.id === id) ?? GROUP_ICON_COLORS[0];

/**
 * Built-in pictures for a group icon: original illustrated scenes (scripts/group-pictures.py),
 * served at /group-pictures/<id>.jpg on the web and bundled in the phone app. Picking one
 * crops and uploads it like a photo, so every device shows the same picture.
 */
export const GROUP_PICTURES = [
  { id: 'sunset', name: 'Sunset' },
  { id: 'beach', name: 'Beach' },
  { id: 'mountains', name: 'Mountains' },
  { id: 'snow_peaks', name: 'Snowy peaks' },
  { id: 'forest', name: 'Forest' },
  { id: 'ocean', name: 'Ocean' },
  { id: 'sunrise_field', name: 'Sunrise' },
  { id: 'desert', name: 'Desert' },
  { id: 'city', name: 'City lights' },
  { id: 'night_sky', name: 'Night sky' },
  { id: 'aurora', name: 'Aurora' },
  { id: 'galaxy', name: 'Galaxy' },
  { id: 'confetti', name: 'Party' },
  { id: 'hearts', name: 'Hearts' },
  { id: 'bokeh', name: 'Lights' },
  { id: 'waves', name: 'Waves' },
] as const;
export type GroupPictureId = (typeof GROUP_PICTURES)[number]['id'];

/** Quick picks shown first in the emoji tab; any emoji can be typed or picked too. */
export const GROUP_ICON_EMOJI_SUGGESTIONS = [
  '👨‍👩‍👧‍👦',
  '🎉',
  '💼',
  '🚀',
  '⚽',
  '🏏',
  '🎮',
  '🎵',
  '📚',
  '✈️',
  '🍕',
  '☕',
  '❤️',
  '🔥',
  '⭐',
  '🌍',
  '🏡',
  '🎓',
  '💡',
  '📈',
  '🛠️',
  '🏆',
  '🙏',
  '🐶',
] as const;

/** One emoji (or a short emoji sequence such as a flag or family), never plain text. */
const EmojiSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .refine(
    (s) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(s) && !/\p{L}/u.test(s),
    'Pick an emoji',
  );

/** What everyone sees as the group's picture. Absent = the members' initials. */
export const GroupIconSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('emoji'), emoji: EmojiSchema, color: z.enum(COLOR_IDS) }),
  /** A photo or picture; `url` is the served path (/v1/avatars/<tenant>/<key>). */
  z.object({ kind: z.literal('image'), url: z.string().max(200) }),
]);
export type GroupIcon = z.infer<typeof GroupIconSchema>;

/** Same size limit as profile photos (the client crops and compresses first). */
export const MAX_GROUP_ICON_BYTES = 160 * 1024;

/** PUT /v1/conversations/:id/icon. DELETE removes it. */
export const SetGroupIconRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('emoji'), emoji: EmojiSchema, color: z.enum(COLOR_IDS) }),
  z.object({
    kind: z.literal('image'),
    /** data:image/(png|jpeg|webp);base64,... */
    image: z
      .string()
      .max(Math.ceil((MAX_GROUP_ICON_BYTES * 4) / 3) + 64)
      .regex(/^data:image\/(png|jpeg|webp);base64,/),
  }),
]);
export type SetGroupIconRequest = z.infer<typeof SetGroupIconRequestSchema>;

/**
 * Who may do what in a group (WhatsApp "Group permissions"). Admins can always do all of it.
 * Defaults keep the earlier behaviour: everyone sends, admins edit info and add people.
 */
export const GroupSettingsSchema = z.object({
  /** Change the name, icon, description and the picture for everyone. */
  editInfo: z.enum(['everyone', 'admins']),
  /** Add people (and share the invite link). */
  addMembers: z.enum(['everyone', 'admins']),
  /** 'admins' makes it an announcement group. Stored as the conversation's postingPolicy. */
  sendMessages: z.enum(['everyone', 'admins']),
});
export type GroupSettings = z.infer<typeof GroupSettingsSchema>;
export const DEFAULT_GROUP_SETTINGS: GroupSettings = {
  editInfo: 'admins',
  addMembers: 'admins',
  sendMessages: 'everyone',
};
/** PUT /v1/conversations/:id/group-settings with any of the three. */
export const UpdateGroupSettingsRequestSchema = GroupSettingsSchema.partial().refine(
  (s) => Object.keys(s).length > 0,
  'nothing to update',
);

/** PUT /v1/conversations/:id/members/:userId/role — make or dismiss a group admin. */
export const SetMemberRoleRequestSchema = z.object({ role: z.enum(['moderator', 'member']) });

/** Group admins are the owner (who created it, or got it when they left) and moderators. */
export const isGroupAdmin = (role: ConversationRole | null | undefined): boolean =>
  role === 'owner' || role === 'moderator';

export type GroupAction = 'editInfo' | 'addMembers' | 'sendMessages';
/** Whether someone with `role` may do `action` under these settings (the API checks the same). */
export function groupAllows(
  settings: Partial<GroupSettings> | null | undefined,
  role: ConversationRole | null | undefined,
  action: GroupAction,
): boolean {
  if (!role) return false;
  if (isGroupAdmin(role)) return true;
  return { ...DEFAULT_GROUP_SETTINGS, ...settings }[action] === 'everyone';
}

/** The invite link, shown to people who may add members. */
export const GroupInviteSchema = z.object({
  code: z.string(),
  createdBy: ServerIdSchema,
  createdAt: z.string().datetime(),
});
export type GroupInvite = z.infer<typeof GroupInviteSchema>;
export const groupInvitePath = (code: string) => `/app?join=${encodeURIComponent(code)}`;

/** GET /v1/group-invites/:code — what the person opening the link sees before joining. */
export const GroupInvitePreviewSchema = z.object({
  conversationId: ServerIdSchema,
  name: z.string().nullable(),
  topic: z.string().nullable(),
  icon: GroupIconSchema.nullable(),
  memberCount: z.number().int().nonnegative(),
  /** A few member names for the preview ("Asha, Ben and 6 others"). */
  memberNames: z.array(z.string()),
  alreadyMember: z.boolean(),
});
export type GroupInvitePreview = z.infer<typeof GroupInvitePreviewSchema>;

/** GET /v1/messages/:id/seen — "Message info" for your own message. */
export const MessageSeenBySchema = z.object({
  messageId: ServerIdSchema,
  /** Opened it; `at` is null when it was read before read times were kept. */
  read: z.array(z.object({ userId: ServerIdSchema, at: z.string().datetime().nullable() })),
  /** Reached their device but not opened yet. */
  delivered: z.array(z.object({ userId: ServerIdSchema, at: z.string().datetime().nullable() })),
  /** Not on their device yet (offline, or joined after it was sent is left out). */
  waiting: z.array(ServerIdSchema),
});
export type MessageSeenBy = z.infer<typeof MessageSeenBySchema>;

/** "Seen by 3 of 7" for a message's info line. */
export function seenSummary(s: Pick<MessageSeenBy, 'read' | 'delivered' | 'waiting'>): string {
  const total = s.read.length + s.delivered.length + s.waiting.length;
  if (total === 0) return 'Only you are here';
  if (s.read.length === total) return total === 1 ? 'Seen' : 'Seen by everyone';
  return `Seen by ${s.read.length} of ${total}`;
}
