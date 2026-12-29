import { z } from 'zod';
import { ClientIdSchema, ServerIdSchema } from './ids.js';
import { AvatarStickerMessageSchema, type AvatarStickerMessage } from './avatar.js';
import type { NetworkPerson } from './network.js';
import { StudioDesignSchema, type StudioDesign } from './text-studio.js';

// ─── Status updates (SampConnect Network) ─────────────────────────────────────
//
// WhatsApp/Instagram-style statuses: text, photo, video or voice; a coloured ring per kind
// (see `statusRingKind` and design-tokens STATUS_RINGS); a chosen audience that the server
// enforces on every read (feed, single status, media link, notifications); likes, emoji
// reactions, comments, private replies and sharing. Docs: docs/network.md → Status updates.

export const STATUS_KINDS = ['text', 'image', 'video', 'audio'] as const;
export type StatusKind = (typeof STATUS_KINDS)[number];

/** Gradient backgrounds for text (and voice) statuses. Colours live in design-tokens. */
export const STATUS_BACKGROUNDS = [
  'ocean',
  'violet',
  'sunset',
  'emerald',
  'graphite',
  'rose',
  'aurora',
  'midnight',
  'citrus',
  'lagoon',
  'candy',
  'forest',
] as const;
export type StatusBackground = (typeof STATUS_BACKGROUNDS)[number];

/** Typefaces for text statuses. */
export const STATUS_FONTS = ['sans', 'serif', 'display', 'mono', 'hand'] as const;
export type StatusFont = (typeof STATUS_FONTS)[number];

/**
 * Who can see a status.
 * - public: anyone, including your public page /n/<handle>.
 * - connections: your connections.
 * - followers: your connections and followers.
 * - selected: only the people in `userIds` (private).
 * - lists: only the people in your custom groups `listIds`, e.g. "Close friends" (private).
 * - except: your connections except the people in `exceptUserIds`.
 */
export const STATUS_AUDIENCES = [
  'public',
  'connections',
  'followers',
  'selected',
  'lists',
  'except',
] as const;
export type StatusAudience = (typeof STATUS_AUDIENCES)[number];

/** Restricted audiences: these get the private ring and never appear on public pages. */
export const PRIVATE_STATUS_AUDIENCES: readonly StatusAudience[] = ['selected', 'lists'];
export const isPrivateAudience = (a: StatusAudience) => PRIVATE_STATUS_AUDIENCES.includes(a);

export const MAX_STATUS_HOURS = 24 * 7;
/** Longest voice or video status. */
export const MAX_STATUS_MEDIA_MS = 3 * 60_000;
/** Seconds a photo, text or voice-less status stays on screen. */
export const STATUS_PHOTO_SECONDS = 6;

/** Quick reactions offered in the viewer; any single emoji is accepted. */
export const STATUS_QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '🙏', '👏', '🔥', '🎉'] as const;

const EMOJI_RE = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator})/u;

export const CreateStatusSchema = z
  .object({
    /** Also the status id key for idempotency. */
    clientStatusId: ClientIdSchema,
    kind: z.enum(STATUS_KINDS),
    /** The words of a text status, or the caption of the others. */
    text: z.string().trim().max(700).default(''),
    background: z.enum(STATUS_BACKGROUNDS).default('ocean'),
    font: z.enum(STATUS_FONTS).default('sans'),
    /**
     * A Text & Status Studio design (layers, fonts, colours, animations). Text statuses only;
     * `text` then holds its words for search and notifications (the server fills it in), and
     * `attachmentId` may be the design's background picture. docs/text-studio.md
     */
    design: StudioDesignSchema.nullable().default(null),
    /** A ready upload from POST /v1/network/status-media. */
    attachmentId: ServerIdSchema.nullable().default(null),
    /** Length of a voice or video status, as measured by the device. */
    durationMs: z.number().int().min(0).max(MAX_STATUS_MEDIA_MS).nullable().default(null),
    audience: z.enum(STATUS_AUDIENCES).default('connections'),
    userIds: z.array(ServerIdSchema).max(500).default([]),
    listIds: z.array(ServerIdSchema).max(20).default([]),
    exceptUserIds: z.array(ServerIdSchema).max(500).default([]),
    /** 24 by default; 1 hour to 7 days (an organization may allow less). */
    expiresInHours: z.number().int().min(1).max(MAX_STATUS_HOURS).default(24),
    /**
     * Custom duration: the exact end (UTC or with an offset). Wins over expiresInHours; must be
     * at least a minute ahead and within the maximum. docs/network.md → Duration and countdown.
     */
    expiresAt: z.string().datetime({ offset: true }).nullable().default(null),
    /** Private replies to your direct messages. */
    allowReplies: z.boolean().default(true),
    /** Comments that everyone who can see the status can read. */
    allowComments: z.boolean().default(true),
    /** Viewers may share it with people who can see it too. */
    allowSharing: z.boolean().default(true),
  })
  .refine((s) => (s.kind === 'text' ? s.text.length > 0 || !!s.design : !!s.attachmentId), {
    message: 'a text status needs text; a photo, video or voice status needs a file',
  })
  .refine((s) => !s.design || s.kind === 'text', {
    message: 'only text statuses carry a studio design',
    path: ['design'],
  })
  .refine((s) => s.audience !== 'selected' || s.userIds.length > 0, {
    message: 'choose at least one person',
    path: ['userIds'],
  })
  .refine((s) => s.audience !== 'lists' || s.listIds.length > 0, {
    message: 'choose at least one group',
    path: ['listIds'],
  })
  .refine((s) => s.audience !== 'except' || s.exceptUserIds.length > 0, {
    message: 'choose at least one person to leave out',
    path: ['exceptUserIds'],
  });
export type CreateStatus = z.input<typeof CreateStatusSchema>;

/**
 * PATCH /v1/network/statuses/:id — fix a status you posted: its words (a caption for media),
 * the look of a text status, and what viewers may do. Who sees it and when it disappears stay
 * as posted.
 */
export const EditStatusSchema = z
  .object({
    text: z.string().trim().max(700),
    background: z.enum(STATUS_BACKGROUNDS),
    font: z.enum(STATUS_FONTS),
    /** Replace a text status's studio design (null turns it back into plain text). */
    design: StudioDesignSchema.nullable(),
    allowReplies: z.boolean(),
    allowComments: z.boolean(),
    allowSharing: z.boolean(),
  })
  .partial()
  .refine((r) => Object.keys(r).length > 0, 'nothing to update');
export type EditStatus = z.input<typeof EditStatusSchema>;

export interface NetworkStatus {
  /** Only its author sees it: it is being checked, or people reported it. Null once it is fine. */
  held?: 'check' | 'reports' | null;
  statusId: string;
  clientStatusId: string;
  author: NetworkPerson;
  kind: StatusKind;
  text: string;
  background: StatusBackground;
  font: StatusFont;
  /** Studio design of a text status (animated layers); null for plain statuses. */
  design: StudioDesign | null;
  media: {
    attachmentId: string;
    mimeType: string;
    /** A short-lived signed link; fetch the feed again when it runs out. */
    url: string;
    expiresAt: string;
    durationMs: number | null;
  } | null;
  audience: StatusAudience;
  /** Selected people or custom groups: shown with the private ring. */
  private: boolean;
  /** Only on your own: who you chose (group names, how many people, how many left out). */
  audienceDetail: { listNames: string[]; userCount: number; exceptCount: number } | null;
  allowReplies: boolean;
  allowComments: boolean;
  allowSharing: boolean;
  createdAt: string;
  /** Set when the author changed it after posting. */
  editedAt?: string | null;
  /** When it disappears (UTC, decided by the server). Count down with the server clock offset. */
  expiresAt: string;
  /** The length chosen (or set later), in minutes: expiresAt - createdAt. */
  durationMinutes?: number;
  /** Set when its end time was changed after posting. */
  expiryUpdatedAt?: string | null;
  /**
   * Whether you have opened it. Also on your own statuses: false until you look at it once,
   * so your "My status" ring shows as new until then (issue #141).
   */
  viewedByMe: boolean;
  /** Only on your own statuses. */
  viewCount: number | null;
  /** Only on your own statuses. */
  likeCount: number | null;
  /** Only on your own statuses: each emoji and how many people chose it, most first. */
  reactions: { emoji: string; count: number }[] | null;
  commentCount: number;
  likedByMe: boolean;
  myReaction: string | null;
}

/** The ring around a person's photo: the kind of their status, mixed, or private. */
export type StatusRingKind = StatusKind | 'mixed' | 'private';
export const STATUS_RING_KINDS: readonly StatusRingKind[] = [
  'image',
  'video',
  'text',
  'audio',
  'mixed',
  'private',
];

type RingInput = Pick<NetworkStatus, 'kind' | 'private' | 'viewedByMe'>;

/**
 * Which ring to draw for a person's statuses: based on the ones you haven't seen yet (all of
 * them once everything is seen). Any private one wins, then several kinds make "mixed".
 */
export function statusRingKind(statuses: readonly RingInput[]): StatusRingKind | null {
  if (statuses.length === 0) return null;
  const unseen = statuses.filter((s) => !s.viewedByMe);
  const pool = unseen.length ? unseen : statuses;
  if (pool.some((s) => s.private)) return 'private';
  const kinds = new Set(pool.map((s) => s.kind));
  return kinds.size > 1 ? 'mixed' : [...kinds][0]!;
}

/** One ring segment per status (WhatsApp style), in posting order. */
export function statusRingSegments(
  statuses: readonly RingInput[],
): { ring: StatusRingKind; seen: boolean }[] {
  return statuses.map((s) => ({ ring: s.private ? 'private' : s.kind, seen: s.viewedByMe }));
}

/** Accessible words for a ring, e.g. "photo status". */
export const STATUS_RING_LABEL: Record<StatusRingKind, string> = {
  image: 'photo status',
  video: 'video status',
  text: 'text status',
  audio: 'voice status',
  mixed: 'mixed status',
  private: 'private status',
};

export interface StatusFeedPerson {
  person: NetworkPerson;
  /** Oldest first: the order they play in. */
  statuses: NetworkStatus[];
  unseen: number;
  /** When their newest status went up. */
  latestAt: string;
  ring: StatusRingKind;
}

/**
 * GET /v1/network/statuses/discover?before=: public statuses of people you are not connected with
 * and don't follow, newest person first. Nothing private is ever in it, and neither is anything
 * that is being checked or was reported.
 */
export interface StatusDiscovery {
  people: StatusFeedPerson[];
  /** Ask again with `before` set to this for older ones; null at the end. */
  next: string | null;
}
export const STATUS_DISCOVERY_PAGE = 24;

/**
 * GET /v1/network/statuses: yours, then people with something new (newest first), then people
 * you've seen everything from (newest first) — new statuses move to the front, seen ones back.
 */
export interface StatusFeed {
  mine: NetworkStatus[];
  people: StatusFeedPerson[];
  /** The server's clock when it answered: apps count down with `clockOffsetMs` from it. */
  serverTime?: string;
}

/** Order people the way the feed does: unseen first, newest first within each group. */
export function sortStatusPeople<T extends { unseen: number; latestAt: string }>(people: T[]): T[] {
  return [...people].sort(
    (a, b) => Number(b.unseen > 0) - Number(a.unseen > 0) || b.latestAt.localeCompare(a.latestAt),
  );
}

export const StatusReplySchema = z.object({
  clientMessageId: ClientIdSchema,
  text: z.string().trim().min(1).max(2000),
});

export const StatusReactionSchema = z.object({
  emoji: z.string().min(1).max(16).regex(EMOJI_RE, 'must be an emoji'),
});

export const CreateStatusCommentSchema = z.object({
  clientCommentId: ClientIdSchema,
  text: z.string().trim().min(1).max(500),
  /** An avatar sticker as the reply; the server sets the text to its caption. */
  avatarSticker: AvatarStickerMessageSchema.optional(),
});
export type CreateStatusComment = z.input<typeof CreateStatusCommentSchema>;

export interface StatusComment {
  commentId: string;
  clientCommentId: string;
  statusId: string;
  author: NetworkPerson;
  text: string;
  /** Set when the reply is an avatar sticker (text is then its caption). */
  avatarSticker?: AvatarStickerMessage | null;
  createdAt: string;
  /** You wrote it, or it's on your status. */
  canDelete: boolean;
}

/** GET /v1/network/statuses/:id/viewers (author only): views with each person's like/reaction. */
export interface StatusViewerEntry {
  person: NetworkPerson;
  viewedAt: string;
  liked: boolean;
  reaction: string | null;
}

/** POST /v1/network/statuses/:id/share: send it to people's direct messages. */
export const ShareStatusSchema = z.object({
  clientActionId: ClientIdSchema,
  userIds: z.array(ServerIdSchema).min(1).max(20),
  note: z.string().trim().max(500).default(''),
});
export type ShareStatus = z.input<typeof ShareStatusSchema>;
export interface ShareStatusResult {
  /** People it was sent to. */
  sent: string[];
  /** People who can't see this status, so it wasn't sent to them. */
  skipped: string[];
}

export const StatusMediaUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z
    .string()
    .regex(
      /^(image\/(png|jpeg|gif|webp)|video\/(mp4|webm|quicktime)|audio\/(webm|ogg|mpeg|mp4|aac|x-m4a|m4a|wav))(;.*)?$/i,
    ),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(64 * 1024 * 1024),
});

// ─── Custom groups ("Close friends") for status audiences ─────────────────────

export const MAX_STATUS_LISTS = 20;

export const CreateStatusListSchema = z.object({
  clientListId: ClientIdSchema,
  name: z.string().trim().min(1).max(40),
  emoji: z.string().max(16).default('💚'),
  userIds: z.array(ServerIdSchema).max(500).default([]),
});
export type CreateStatusList = z.input<typeof CreateStatusListSchema>;

export const UpdateStatusListSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    emoji: z.string().max(16),
    userIds: z.array(ServerIdSchema).max(500),
  })
  .partial()
  .refine((r) => Object.keys(r).length > 0, 'nothing to update');
export type UpdateStatusList = z.input<typeof UpdateStatusListSchema>;

export interface StatusList {
  listId: string;
  clientListId: string;
  name: string;
  emoji: string;
  /** Only people you're still connected with or followed by. */
  members: NetworkPerson[];
  createdAt: string;
}
