import { z } from 'zod';
import type { NetworkPerson } from './network.js';

/**
 * Community Posts (docs/community-posts.md): news from us to the members, written in MADP only.
 * Members read, react, comment in words, save, pin and pass a post on to their connections. The same
 * in SampConnect's own app and in the panels.
 */

// ─── communities ─────────────────────────────────────────────────────────────

/** Icons a community can have; the web app draws them. */
export const CP_ICONS = [
  'users',
  'shopping-bag',
  'briefcase',
  'stethoscope',
  'heart-handshake',
  'heart-pulse',
  'megaphone',
  'sparkles',
  'gift',
  'graduation-cap',
  'globe',
  'star',
] as const;
export type CpIcon = (typeof CP_ICONS)[number];
/** From, to. White words on both ends stay readable. */
export const CP_COLORS = {
  blue: ['#2563EB', '#0E7490'],
  indigo: ['#4F46E5', '#7C3AED'],
  teal: ['#0F766E', '#047857'],
  rose: ['#BE185D', '#E11D48'],
  amber: ['#B45309', '#C2410C'],
  violet: ['#7C3AED', '#A21CAF'],
  green: ['#15803D', '#0F766E'],
  slate: ['#334155', '#475569'],
} as const;
export type CpColor = keyof typeof CP_COLORS;

const text = (max: number, min = 0) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .refine((v) => v.length >= min, 'Fill this in')
    // eslint-disable-next-line no-control-regex
    .refine((v) => !/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(v), {
      message: 'Use plain text',
    });
const CpId = z.string().regex(/^[a-f0-9]{24}$/);
/** MADP's neutral codes for groups of members (panel-network.ts). */
const Group = z.string().regex(/^g[0-9]{1,4}$/);

const CommunityShape = {
  name: text(40, 2),
  description: text(200),
  icon: z.enum(CP_ICONS),
  color: z.enum(Object.keys(CP_COLORS) as [CpColor, ...CpColor[]]),
  /**
   * About health or care. Everybody still reads it, but nobody is put in it or told about it unless
   * they follow it themselves, and a member is told that their name shows before they comment.
   */
  careful: z.boolean(),
  /** Members told about its posts without following it. Never for a careful one. */
  groups: z.array(Group).max(20),
  on: z.boolean(),
};
const carefulRule = (v: { careful?: boolean; groups?: string[] }) =>
  !v.careful || !v.groups?.length;
const CAREFUL = {
  path: ['groups'],
  message: 'A community about health or care has no groups: members follow it themselves',
};
export const SaveCommunitySchema = z
  .object({
    ...CommunityShape,
    description: CommunityShape.description.default(''),
    careful: CommunityShape.careful.default(false),
    groups: CommunityShape.groups.default([]),
    on: CommunityShape.on.default(true),
  })
  .strict()
  .refine(carefulRule, CAREFUL);
export type SaveCommunity = z.input<typeof SaveCommunitySchema>;
export const CommunityOrderSchema = z.object({ ids: z.array(CpId).max(100) }).strict();

/** The five that are there from the start; MADP changes them and adds more. */
export const CP_FIRST: readonly z.output<typeof SaveCommunitySchema>[] = [
  {
    name: 'Consumer',
    description: 'Products, offers and ideas for everyday life.',
    icon: 'shopping-bag',
    color: 'blue',
    careful: false,
    groups: [],
    on: true,
  },
  {
    name: 'Business Professional',
    description: 'Work, careers and business news.',
    icon: 'briefcase',
    color: 'indigo',
    careful: false,
    groups: [],
    on: true,
  },
  {
    name: 'Healthcare Professional',
    description: 'For doctors, nurses, pharmacists and everybody who works in health.',
    icon: 'stethoscope',
    color: 'teal',
    careful: false,
    groups: [],
    on: true,
  },
  {
    name: 'Caregiver',
    description: 'For people who look after somebody.',
    icon: 'heart-handshake',
    color: 'rose',
    careful: true,
    groups: [],
    on: true,
  },
  {
    name: 'Patient',
    description: 'News and information for patients.',
    icon: 'heart-pulse',
    color: 'violet',
    careful: true,
    groups: [],
    on: true,
  },
];

export interface CpCommunity {
  communityId: string;
  name: string;
  description: string;
  icon: CpIcon;
  color: CpColor;
  careful: boolean;
}
export interface CpMyCommunity extends CpCommunity {
  /** You hear about its new posts. Only you know. */
  following: boolean;
  posts: number;
}
export interface CpAdminCommunity extends CpCommunity {
  groups: string[];
  on: boolean;
  posts: number;
}

// ─── pictures, videos and reels ──────────────────────────────────────────────

export const CP_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const CP_VIDEO_TYPES = ['video/mp4', 'video/webm'] as const;
/** Files come in pieces, so that no server on the way needs a larger limit. */
export const CP_PIECE_BYTES = 900 * 1024;
export const CP_IMAGES_MAX = 10;
export const CP_LINKS_MAX = 3;

export const StartCpMediaSchema = z
  .object({
    /** `poster`: the still picture of a video. */
    kind: z.enum(['image', 'video', 'poster']),
    mimeType: z.enum([...CP_IMAGE_TYPES, ...CP_VIDEO_TYPES], {
      message: 'Use JPG, PNG, WebP, GIF, MP4 or WebM',
    }),
    size: z.number().int().min(1),
    width: z.number().int().min(1).max(20_000),
    height: z.number().int().min(1).max(20_000),
    /** Seconds; videos only. */
    seconds: z.number().min(0).max(36_000).nullable().default(null),
  })
  .strict()
  .refine((v) => v.mimeType.startsWith('video/') === (v.kind === 'video'), {
    path: ['mimeType'],
    message: 'This is not the right kind of file',
  });
export type StartCpMedia = z.input<typeof StartCpMediaSchema>;
export interface CpMediaStarted {
  mediaId: string;
  pieces: number;
}

/** What the first bytes say a file is. */
export function cpMediaType(b: Uint8Array): string | null {
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && at(1, 'PNG\r\n')) return 'image/png';
  if (at(0, 'GIF8')) return 'image/gif';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  if (at(4, 'ftyp')) return 'video/mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  return null;
}

export interface CpMedia {
  mediaId: string;
  kind: 'image' | 'video';
  mimeType: string;
  width: number;
  height: number;
  seconds: number | null;
  /** Said to people who don't see the picture. */
  alt: string;
  /** Works for a short time and only for who asked. Null in MADP, which reads files by their id. */
  url: string | null;
  posterId: string | null;
  posterUrl: string | null;
}

// ─── posts ───────────────────────────────────────────────────────────────────

/** `reel`: one upright, short video. A post holds words, pictures, a video and links together. */
export const CP_FORMATS = ['post', 'reel'] as const;
export type CpFormat = (typeof CP_FORMATS)[number];
export const CP_STATES = ['draft', 'scheduled', 'published', 'hidden'] as const;
export type CpState = (typeof CP_STATES)[number];
export const CP_TITLE_MAX = 140;
export const CP_TEXT_MAX = 5000;
export const CP_COMMENT_MAX = 500;

const WebLink = z
  .string()
  .trim()
  .max(2000)
  .transform((v) => (/^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`))
  .refine((v) => {
    try {
      const u = new URL(v);
      return ['https:', 'http:'].includes(u.protocol) && u.hostname.includes('.') && !u.username;
    } catch {
      return false;
    }
  }, 'Use a web address such as https://example.com');
export const CpLinkSchema = z.object({ label: text(60).default(''), url: WebLink }).strict();
export interface CpLink {
  label: string;
  url: string;
}

export const SaveCpPostSchema = z
  .object({
    format: z.enum(CP_FORMATS).default('post'),
    /** In every community, also the ones that are added later. */
    everyone: z.boolean().default(false),
    communityIds: z.array(CpId).max(100).default([]),
    title: text(CP_TITLE_MAX).default(''),
    text: text(CP_TEXT_MAX).default(''),
    media: z
      .array(
        z
          .object({
            mediaId: CpId,
            posterId: CpId.nullable().default(null),
            alt: text(300).default(''),
          })
          .strict(),
      )
      .max(CP_IMAGES_MAX)
      .default([]),
    links: z.array(CpLinkSchema).max(CP_LINKS_MAX).default([]),
    pinned: z.boolean().default(false),
    comments: z.boolean().default(true),
    /** Tell members in the bell. */
    alert: z.boolean().default(true),
    when: z.union([z.literal('draft'), z.literal('now'), z.iso.datetime()]),
    clientActionId: z.string().max(80).optional(),
  })
  .strict()
  .superRefine((v, c) => {
    const say = (path: string, message: string) =>
      c.addIssue({ code: 'custom', path: [path], message });
    if (new Set(v.media.map((m) => m.mediaId)).size !== v.media.length)
      say('media', 'A file is there twice');
    if (v.when === 'draft') return;
    if (!v.everyone && !v.communityIds.length) say('communityIds', 'Choose a community');
    if (!v.title && !v.text && !v.media.length && !v.links.length)
      say('text', 'Write something, or add a picture, a video or a link');
    if (v.format === 'reel' && v.media.length !== 1) say('media', 'A reel is one video');
  });
export type SaveCpPost = z.input<typeof SaveCpPostSchema>;

export const ChangeCpPostSchema = z
  .object({
    pinned: z.boolean().optional(),
    comments: z.boolean().optional(),
    /** Out of sight for every member, and back. */
    hidden: z.boolean().optional(),
  })
  .strict();
export type ChangeCpPost = z.input<typeof ChangeCpPostSchema>;
export const DeleteCpPostsSchema = z.object({ ids: z.array(CpId).min(1).max(100) }).strict();
export const CpReachSchema = z
  .object({ everyone: z.boolean(), communityIds: z.array(CpId).max(100) })
  .strict();

export const CP_REACTIONS = {
  like: { emoji: '👍', label: 'Like' },
  love: { emoji: '❤️', label: 'Love' },
  celebrate: { emoji: '🎉', label: 'Celebrate' },
  clap: { emoji: '👏', label: 'Well done' },
  insightful: { emoji: '💡', label: 'Insightful' },
  support: { emoji: '🤝', label: 'Support' },
} as const;
export type CpReaction = keyof typeof CP_REACTIONS;
export const CP_REACTION_IDS = Object.keys(CP_REACTIONS) as [CpReaction, ...CpReaction[]];

export interface CpCounts {
  reactions: Partial<Record<CpReaction, number>>;
  comments: number;
  shares: number;
}
export interface CpPost extends CpCounts {
  postId: string;
  format: CpFormat;
  everyone: boolean;
  communities: CpCommunity[];
  title: string;
  text: string;
  media: CpMedia[];
  links: CpLink[];
  publishedAt: string;
  editedAt: string | null;
  /** By us, for everybody. */
  pinned: boolean;
  commentsOn: boolean;
  canShare: boolean;
  /** Before a first comment somebody is told that their name shows. */
  careful: boolean;
  mine: { reaction: CpReaction | null; saved: boolean; pinned: boolean; seen: boolean };
}
export interface CpPage {
  items: CpPost[];
  next: string | null;
}

export const CpQuerySchema = z.object({
  community: CpId.optional(),
  view: z.enum(['all', 'reels', 'saved']).default('all'),
  q: z.string().trim().max(80).default(''),
  cursor: z
    .string()
    .regex(/^\d{1,15}\.[a-f0-9]{24}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(20).default(10),
});
export const CpReactSchema = z.object({ reaction: z.enum(CP_REACTION_IDS).nullable() }).strict();
export const CpMineSchema = z
  .object({ saved: z.boolean().optional(), pinned: z.boolean().optional() })
  .strict();
export const CpSeenSchema = z.object({ ids: z.array(CpId).min(1).max(20) }).strict();
export const CpFollowSchema = z.object({ on: z.boolean() }).strict();
export const CpCommentSchema = z
  .object({
    text: text(CP_COMMENT_MAX, 1),
    /** "My name shows here": asked once, in communities about health or care. */
    nameOk: z.boolean().default(false),
    clientActionId: z.string().max(80).optional(),
  })
  .strict();
export type SendCpComment = z.input<typeof CpCommentSchema>;
export const CpShareSchema = z.object({ to: z.array(CpId).min(1).max(20) }).strict();
/** How many posts somebody can pin for themselves. */
export const CP_MY_PINS_MAX = 5;

export interface CpComment {
  commentId: string;
  person: NetworkPerson;
  text: string;
  at: string;
  mine: boolean;
  /** A phone number, an address or a link was taken out. */
  masked: boolean;
}
export interface CpComments {
  items: CpComment[];
  total: number;
  next: string | null;
  /** `nameOk` is still to be answered. */
  askName: boolean;
}

// ─── what MADP decides ───────────────────────────────────────────────────────

export const CpSettingsSchema = z.object({
  /** The whole section, in SampConnect's app and in the panels. */
  enabled: z.boolean(),
  reactions: z.boolean(),
  comments: z.boolean(),
  sharing: z.boolean(),
  /** News about new posts in the bell. */
  alerts: z.boolean(),
  imageMaxMb: z.number().int().min(1).max(20),
  videoMaxMb: z.number().int().min(5).max(500),
  reelMaxSeconds: z.number().int().min(10).max(180),
  commentsPerHour: z.number().int().min(1).max(200),
  sharesPerDay: z.number().int().min(1).max(200),
});
export type CpSettings = z.infer<typeof CpSettingsSchema>;
export const DEFAULT_CP_SETTINGS: CpSettings = {
  enabled: true,
  reactions: true,
  comments: true,
  sharing: true,
  alerts: true,
  imageMaxMb: 5,
  videoMaxMb: 100,
  reelMaxSeconds: 90,
  commentsPerHour: 20,
  sharesPerDay: 30,
};
export const UpdateCpSettingsSchema = CpSettingsSchema.partial().strict();

export interface CpSetup {
  enabled: boolean;
  reactions: boolean;
  comments: boolean;
  sharing: boolean;
  alerts: boolean;
  communities: CpMyCommunity[];
}

export interface CpAdminPost extends CpCounts {
  postId: string;
  format: CpFormat;
  state: CpState;
  everyone: boolean;
  communityIds: string[];
  title: string;
  text: string;
  media: CpMedia[];
  links: CpLink[];
  pinned: boolean;
  commentsOn: boolean;
  alert: boolean;
  publishAt: string | null;
  publishedAt: string | null;
  editedAt: string | null;
  createdAt: string;
  views: number;
  saves: number;
  /** Members told in the bell so far, and whether it is still going on. */
  told: number;
  telling: boolean;
}
export const CpAdminQuerySchema = z.object({
  state: z.enum([...CP_STATES, 'all']).default('all'),
  community: CpId.optional(),
  q: z.string().trim().max(80).default(''),
  sort: z.enum(['newest', 'oldest']).default('newest'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export interface CpAdminPage {
  items: CpAdminPost[];
  total: number;
  pages: number;
  counts: Record<CpState | 'all', number>;
}
export interface CpAdminComment {
  commentId: string;
  userId: string;
  name: string;
  text: string;
  at: string;
}
