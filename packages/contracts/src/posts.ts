import { z } from 'zod';
import { ClientIdSchema, ServerIdSchema } from './ids.js';
import { AvatarStickerMessageSchema, type AvatarStickerMessage } from './avatar.js';
import type { NetworkPerson } from './network.js';
import {
  CHAT_BACKGROUND_FILTERS,
  chatBackgroundColorMatrix,
  isNeutralChatBackground,
} from './chat-themes.js';

/**
 * Posts and the Content Studio: the Instagram / Facebook / LinkedIn / X style publishing
 * system of SampConnect (docs/posts.md).
 *
 * Posts belong to a person's SampConnect Network identity, so the same posts, likes and
 * comments show in the work account and the personal account. A work session acts as the
 * network profile it is linked to. Every rule here (audience, comment, reaction, repost,
 * share and download controls) is enforced by the API, not only hidden in the apps.
 */

// ─── formats ────────────────────────────────────────────────────────────────

export const POST_FORMATS = [
  'text',
  'photo',
  'carousel',
  'video',
  'reel',
  'audio',
  'document',
  'link',
  'article',
  'poll',
  'event',
  'celebration',
] as const;
export type PostFormat = (typeof POST_FORMATS)[number];

export const POST_FORMAT_LABEL: Record<PostFormat, { one: string; many: string; hint: string }> = {
  text: { one: 'Text post', many: 'Text posts', hint: 'Share a thought, update or question' },
  photo: { one: 'Photos', many: 'Photos', hint: 'One photo or a grid of up to 10' },
  carousel: { one: 'Carousel', many: 'Carousels', hint: 'Swipeable slides: photos and videos' },
  video: { one: 'Video', many: 'Videos', hint: 'A video with a title and cover' },
  reel: { one: 'Reel', many: 'Reels', hint: `Short vertical video, up to 90 seconds` },
  audio: { one: 'Audio', many: 'Audio', hint: 'A voice note, podcast clip or track' },
  document: { one: 'Document', many: 'Documents', hint: 'PDF, Word, PowerPoint or Excel' },
  link: { one: 'Link', many: 'Links', hint: 'Share a website or article link' },
  article: { one: 'Article', many: 'Articles', hint: 'Long-form writing with headings' },
  poll: { one: 'Poll', many: 'Polls', hint: 'Ask a question with 2 to 6 choices' },
  event: { one: 'Event', many: 'Events', hint: 'Announce an event with date and place' },
  celebration: {
    one: 'Celebration',
    many: 'Celebrations',
    hint: 'Announcements, achievements, milestones, birthdays',
  },
};

/** Celebration posts (LinkedIn's "Celebrate an occasion", Facebook life events). */
export const CELEBRATION_KINDS = [
  'announcement',
  'achievement',
  'milestone',
  'new_job',
  'promotion',
  'work_anniversary',
  'certification',
  'birthday',
  'celebration',
] as const;
export type CelebrationKind = (typeof CELEBRATION_KINDS)[number];

export const CELEBRATION_META: Record<CelebrationKind, { emoji: string; label: string }> = {
  announcement: { emoji: '📣', label: 'Announcement' },
  achievement: { emoji: '🏆', label: 'Achievement' },
  milestone: { emoji: '🚀', label: 'Milestone' },
  new_job: { emoji: '💼', label: 'New job' },
  promotion: { emoji: '📈', label: 'Promotion' },
  work_anniversary: { emoji: '🎉', label: 'Work anniversary' },
  certification: { emoji: '🎓', label: 'Certification' },
  birthday: { emoji: '🎂', label: 'Birthday' },
  celebration: { emoji: '🥳', label: 'Celebration' },
};

// ─── audience and engagement controls ──────────────────────────────────────

/** Who can see a post. */
export const POST_AUDIENCES = [
  'public',
  'followers',
  'connections',
  'selected',
  'only_me',
] as const;
export type PostAudience = (typeof POST_AUDIENCES)[number];

export const POST_AUDIENCE_LABEL: Record<PostAudience, { label: string; detail: string }> = {
  public: { label: 'Public', detail: 'Anyone on SampConnect' },
  followers: { label: 'Followers', detail: 'Your connections and followers' },
  connections: { label: 'Connections', detail: 'Only approved connections' },
  selected: { label: 'Close connections', detail: 'Only people you choose' },
  only_me: { label: 'Only me', detail: 'Private: nobody else sees it' },
};

/** Who can comment / react. 'off' turns it off; the author can always comment. */
export const ENGAGE_WHO = ['everyone', 'followers', 'connections', 'selected', 'off'] as const;
export type EngageWho = (typeof ENGAGE_WHO)[number];

export const ENGAGE_WHO_LABEL: Record<EngageWho, string> = {
  everyone: 'Everyone who can see it',
  followers: 'Connections and followers',
  connections: 'Connections only',
  selected: 'Only people I choose',
  off: 'Nobody (turned off)',
};

export const PostControlsSchema = z.object({
  comments: z.enum(ENGAGE_WHO).default('everyone'),
  /** For comments: 'selected'. */
  commentUserIds: z.array(ServerIdSchema).max(500).default([]),
  reactions: z.enum(ENGAGE_WHO).default('everyone'),
  /** Others don't see like, reaction and view counts (you still do). */
  hideCounts: z.boolean().default(false),
  /** Repost and quote inside SampConnect. */
  reposts: z.boolean().default(true),
  /** Share to chats and copy a link to it. */
  sharing: z.boolean().default(true),
  /** Download the photos, videos and files. */
  downloads: z.boolean().default(true),
  /** Embed on other websites (public posts only). */
  embedding: z.boolean().default(false),
});
export type PostControls = z.infer<typeof PostControlsSchema>;
export const DEFAULT_POST_CONTROLS: PostControls = PostControlsSchema.parse({});

// ─── reactions ─────────────────────────────────────────────────────────────

/** LinkedIn-style reactions; `like` is the plain thumbs up. */
export const POST_REACTIONS = [
  'like',
  'love',
  'celebrate',
  'support',
  'insightful',
  'funny',
] as const;
export type PostReaction = (typeof POST_REACTIONS)[number];

export const POST_REACTION_META: Record<PostReaction, { emoji: string; label: string }> = {
  like: { emoji: '👍', label: 'Like' },
  love: { emoji: '❤️', label: 'Love' },
  celebrate: { emoji: '👏', label: 'Celebrate' },
  support: { emoji: '🤝', label: 'Support' },
  insightful: { emoji: '💡', label: 'Insightful' },
  funny: { emoji: '😂', label: 'Funny' },
};

// ─── limits ────────────────────────────────────────────────────────────────

// Defaults. Platform admins can change most of these in the database (ContentPolicy in
// content-policy.ts); the schemas below only enforce the hard ceilings (POST_CAPS).
export const MAX_POST_TEXT = 3000;
export const MAX_ARTICLE_TEXT = 40_000;
export const MAX_POST_MEDIA = 10;
/** Hard ceilings: the most a platform admin can allow. */
export const POST_CAPS = {
  text: 10_000,
  articleText: 100_000,
  media: 20,
  hashtags: 60,
  fileMb: { image: 100, video: 2000, audio: 500, document: 200 },
  scheduleDays: 730,
  scheduled: 1000,
} as const;
export const MAX_COMMENT_TEXT = 1250;
/** Reels are short vertical videos. */
export const MAX_REEL_SECONDS = 90;
export const MAX_PINNED_POSTS = 3;
export const MAX_POST_HASHTAGS = 30;
export const MAX_SCHEDULED_POSTS = 200;
/** You can schedule up to a year ahead. */
export const MAX_SCHEDULE_DAYS = 365;

const IMAGE = 'image\\/(png|jpeg|gif|webp)';
const VIDEO = 'video\\/(mp4|webm|quicktime|x-m4v)';
const AUDIO = 'audio\\/(mpeg|mp4|aac|ogg|webm|wav|x-wav|x-m4a|m4a)';
const DOCS =
  'application\\/(pdf|msword|vnd\\.openxmlformats-officedocument\\.[a-z.]+|vnd\\.ms-(excel|powerpoint))|text\\/(plain|csv)';
const re = (s: string) => new RegExp(`^(${s})$`, 'i');

/** Mime types each format accepts for its media (and cover images). */
export const POST_MEDIA_TYPES: Partial<Record<PostFormat, RegExp>> = {
  photo: re(IMAGE),
  carousel: re(`${IMAGE}|${VIDEO}`),
  video: re(VIDEO),
  reel: re(VIDEO),
  audio: re(AUDIO),
  document: re(DOCS),
  article: re(IMAGE),
  event: re(IMAGE),
  celebration: re(IMAGE),
  text: re(IMAGE),
  link: re(IMAGE),
};

/** How many files each format takes: [min, max]. */
export const POST_MEDIA_COUNT: Record<PostFormat, [number, number]> = {
  text: [0, 0],
  photo: [1, POST_CAPS.media],
  carousel: [2, POST_CAPS.media],
  video: [1, 1],
  reel: [1, 1],
  audio: [1, 1],
  document: [1, 1],
  link: [0, 0],
  article: [0, 1],
  poll: [0, 0],
  event: [0, 1],
  celebration: [0, 1],
};

export const PostUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z
    .string()
    .regex(re(`${IMAGE}|${VIDEO}|${AUDIO}|${DOCS}`), 'that kind of file can’t be posted'),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(POST_CAPS.fileMb.video * 1024 * 1024),
  width: z.number().int().positive().max(20000).optional(),
  height: z.number().int().positive().max(20000).optional(),
  /** Videos and audio: length, so reels over 90 seconds are refused before posting. */
  durationMs: z
    .number()
    .int()
    .positive()
    .max(6 * 3600 * 1000)
    .optional(),
});
export type PostUpload = z.input<typeof PostUploadSchema>;

// ─── text helpers ──────────────────────────────────────────────────────────

const TAG = /^[\p{L}\p{N}_]{1,50}$/u;

/** Hashtags: letters, numbers and underscores after `#`, any script. Lower-cased. */
export function hashtagsOf(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(^|[^\p{L}\p{N}_&/])#([\p{L}\p{N}_]{1,50})/gu)) {
    const tag = m[2]!.toLowerCase();
    if (!/^\d+$/.test(tag)) out.add(tag);
  }
  return [...out];
}

/** Cleans a typed hashtag ("#Market Research" → "marketresearch"), or null. */
export function cleanHashtag(s: string): string | null {
  const t = s.trim().replace(/^#+/, '').replace(/\s+/g, '').toLowerCase();
  return TAG.test(t) && !/^\d+$/.test(t) ? t : null;
}

/** Connect IDs mentioned with `@handle`. */
export function mentionHandlesOf(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(^|[^\w@.])@([a-z][a-z0-9._]{1,28}[a-z0-9])/gi))
    out.add(m[2]!.toLowerCase());
  return [...out].slice(0, 30);
}

/** Pretty-prints counts the way social apps do: 999, 1.2K, 3.4M. */
export function compactCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

// ─── create / edit ─────────────────────────────────────────────────────────

const Url = z
  .string()
  .trim()
  .max(2000)
  .url()
  .refine((u) => /^https?:\/\//i.test(u), 'use an http or https link');

/** Formats that can also go to your story. */
export const STORY_FORMATS: readonly PostFormat[] = ['photo', 'carousel', 'video', 'reel', 'text'];

/**
 * Profile tabs and feed groups: several formats under one tab (GET .../by/:userId?tab=,
 * GET .../feed?tab=). `reels` is the full-screen vertical player's source.
 */
export const POST_TABS = {
  posts: { label: 'Posts', formats: null },
  photos: { label: 'Photos', formats: ['photo', 'carousel'] },
  videos: { label: 'Videos', formats: ['video', 'reel'] },
  reels: { label: 'Reels', formats: ['reel'] },
  articles: { label: 'Articles', formats: ['article'] },
  events: { label: 'Events', formats: ['event'] },
} as const satisfies Record<string, { label: string; formats: readonly PostFormat[] | null }>;
export type PostTab = keyof typeof POST_TABS;
export const POST_TAB_IDS = Object.keys(POST_TABS) as [PostTab, ...PostTab[]];
/** The formats a tab shows, or null for all. */
export const tabFormats = (tab: PostTab | undefined): readonly PostFormat[] | null =>
  tab ? POST_TABS[tab].formats : null;

// ─── media editor ──────────────────────────────────────────────────────────
//
// Crop, rotate and flip are baked into the picture on the device before upload. Colour edits
// (filter, brightness, contrast, saturation, warmth) and a video's trim are kept with the
// post and applied when it plays or shows, so the original file stays untouched and the web
// and phone apps render it the same way (one shared colour matrix, the chat background one).

export const MEDIA_FILTERS = CHAT_BACKGROUND_FILTERS;
export type MediaFilter = (typeof MEDIA_FILTERS)[number];
export const MEDIA_FILTER_LABEL: Record<MediaFilter, string> = {
  none: 'Original',
  mono: 'Mono',
  sepia: 'Sepia',
  vivid: 'Vivid',
  fade: 'Fade',
  noir: 'Noir',
  cool: 'Cool',
};

export const MediaLookSchema = z.object({
  filter: z.enum(MEDIA_FILTERS).default('none'),
  brightness: z.number().min(-1).max(1).default(0),
  contrast: z.number().min(-1).max(1).default(0),
  saturation: z.number().min(-1).max(1).default(0),
  /** Negative is cooler, positive is warmer. */
  warmth: z.number().min(-1).max(1).default(0),
});
export type MediaLook = z.infer<typeof MediaLookSchema>;
export const NO_LOOK: MediaLook = MediaLookSchema.parse({});

/** The colour edits as one SVG feColorMatrix (20 numbers), or null when there are none. */
export function mediaLookMatrix(look: MediaLook | null | undefined): number[] | null {
  return !look || isNeutralChatBackground(look) ? null : chatBackgroundColorMatrix(look);
}

/** Shortest trimmed video, in milliseconds. */
export const MIN_TRIM_MS = 1000;
export const MediaTrimSchema = z
  .object({
    startMs: z.number().int().min(0),
    endMs: z.number().int().min(1),
  })
  .refine((t) => t.endMs - t.startMs >= MIN_TRIM_MS, {
    message: 'Keep at least a second of video',
  });
export type MediaTrim = z.infer<typeof MediaTrimSchema>;

/** How long a video plays once trimmed. */
export function playedMs(durationMs: number | null, trim: MediaTrim | null): number | null {
  if (!trim) return durationMs;
  const end = durationMs ? Math.min(trim.endMs, durationMs) : trim.endMs;
  return Math.max(0, end - trim.startMs);
}

export const PostMediaInputSchema = z.object({
  attachmentId: ServerIdSchema,
  /** Colour edits (photos and video). */
  look: MediaLookSchema.nullable().default(null),
  /** Video and reels: the part that plays. */
  trim: MediaTrimSchema.nullable().default(null),
  /** Alternative text for screen readers. */
  alt: z.string().trim().max(300).default(''),
  /** A caption under this slide or photo. */
  caption: z.string().trim().max(500).default(''),
});

export const PollInputSchema = z.object({
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(6),
  durationHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 14)
    .default(72),
  multiple: z.boolean().default(false),
});

export const EventInputSchema = z.object({
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime().nullable().default(null),
  /** Venue or "Online". */
  where: z.string().trim().max(200).default(''),
  /** Joining or ticket link. */
  url: Url.nullable().default(null),
});

export const PublishSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('now') }),
  z.object({ mode: z.literal('draft') }),
  z.object({
    mode: z.literal('schedule'),
    at: z.string().datetime(),
    /** IANA zone it was planned in, to show it back in local time. */
    timeZone: z.string().max(64).default('UTC'),
  }),
]);
export type PublishMode = z.infer<typeof PublishSchema>;

/** Everything a post is made of (create, and edit of drafts and scheduled posts). */
const PostBody = z.object({
  format: z.enum(POST_FORMATS),
  /** Headline for articles, videos, events and celebrations. */
  title: z.string().trim().max(200).default(''),
  text: z.string().trim().max(POST_CAPS.articleText).default(''),
  /** Uploaded with POST /v1/network/posts/uploads, in display order. */
  media: z.array(PostMediaInputSchema).max(POST_CAPS.media).default([]),
  /** A cover picture for a video or reel (uploaded the same way). */
  coverId: ServerIdSchema.nullable().default(null),
  link: Url.nullable().default(null),
  /** Call to action button, e.g. "Register" → https://... */
  cta: z
    .object({ label: z.string().trim().min(1).max(30), url: Url })
    .nullable()
    .default(null),
  location: z.string().trim().max(120).default(''),
  /** Hashtags added outside the caption (from a saved set, say). */
  hashtags: z.array(z.string().max(60)).max(POST_CAPS.hashtags).default([]),
  poll: PollInputSchema.nullable().default(null),
  event: EventInputSchema.nullable().default(null),
  celebration: z.enum(CELEBRATION_KINDS).nullable().default(null),
  audience: z.enum(POST_AUDIENCES).default('followers'),
  userIds: z.array(ServerIdSchema).max(500).default([]),
  controls: PostControlsSchema.default(DEFAULT_POST_CONTROLS),
  /** Quote post: your words on top of someone else's post. */
  quoteOf: ServerIdSchema.nullable().default(null),
  /**
   * Also share it to your story (24 hours) when it goes live: photos, carousels (first slide),
   * videos, reels and text posts. The story follows the post's audience.
   */
  story: z.boolean().default(false),
});

type Body = z.infer<typeof PostBody>;

/** Shared checks; `strict` = it's being published (drafts may be incomplete). */
export function checkPostBody(p: Body, strict: boolean, add: (path: string, m: string) => void) {
  const n = p.media.length;
  const [min, max] = POST_MEDIA_COUNT[p.format];
  if (n > max)
    add(
      'media',
      max === 0
        ? `A ${POST_FORMAT_LABEL[p.format].one.toLowerCase()} has no files`
        : `Up to ${max} files`,
    );
  if (p.audience === 'selected' && p.userIds.length === 0) add('userIds', 'Choose who can see it');
  if (p.controls.comments === 'selected' && p.controls.commentUserIds.length === 0)
    add('controls', 'Choose who can comment');
  if (p.format !== 'poll' && p.poll) add('poll', 'Only polls have choices');
  if (p.story && !STORY_FORMATS.includes(p.format))
    add('story', 'Only photos, carousels, videos, reels and text posts can go to your story');
  if (p.story && p.audience === 'only_me')
    add('story', 'Posts only you can see stay off your story');
  if (p.story && p.quoteOf) add('story', 'Quote posts stay off your story');
  if (p.media.some((m) => m.trim) && p.format !== 'video' && p.format !== 'reel')
    add('media', 'Only videos and reels can be trimmed');
  if (p.format !== 'event' && p.event) add('event', 'Only events have a date');
  if (!strict) return;
  if (n < min)
    add(
      'media',
      p.format === 'carousel'
        ? 'A carousel needs at least 2 slides'
        : `Add ${p.format === 'photo' ? 'a photo' : `a ${POST_FORMAT_LABEL[p.format].one.toLowerCase()} file`}`,
    );
  switch (p.format) {
    case 'text':
      if (!p.text && !p.quoteOf) add('text', 'Write something');
      break;
    case 'link':
      if (!p.link) add('link', 'Add a link');
      break;
    case 'article':
      if (!p.title) add('title', 'Give your article a headline');
      if (p.text.length < 1) add('text', 'Write your article');
      break;
    case 'poll':
      if (!p.poll) add('poll', 'Add 2 to 6 choices');
      else if (new Set(p.poll.options.map((o) => o.toLowerCase())).size !== p.poll.options.length)
        add('poll', 'Each choice must be different');
      if (!p.text) add('text', 'Ask your question');
      break;
    case 'event':
      if (!p.title) add('title', 'Name your event');
      if (!p.event) add('event', 'Add a date and time');
      else if (p.event.endsAt && p.event.endsAt <= p.event.startsAt)
        add('event', 'The end must be after the start');
      break;
    case 'celebration':
      if (!p.celebration) add('celebration', 'Choose what you are celebrating');
      break;
  }
}

export const CreatePostSchema = PostBody.extend({
  clientPostId: ClientIdSchema,
  publish: PublishSchema.default({ mode: 'now' }),
}).superRefine((p, ctx) =>
  checkPostBody(p, p.publish.mode !== 'draft', (path, message) =>
    ctx.addIssue({ code: 'custom', message, path: [path] }),
  ),
);
export type CreatePost = z.input<typeof CreatePostSchema>;

/**
 * PATCH /v1/network/posts/:id. Drafts and scheduled posts can change anything (format and
 * media too). Published posts can change words, title, captions, location, link button,
 * audience, controls and pin; their format and files stay.
 */
export const EditPostSchema = PostBody.extend({
  pinned: z.boolean(),
  /** Drafts and scheduled posts only: publish now, reschedule, or move back to drafts. */
  publish: PublishSchema,
})
  .partial()
  .strict();
export type EditPost = z.input<typeof EditPostSchema>;

export const ReactPostSchema = z.object({ reaction: z.enum(POST_REACTIONS) });
export const VotePollSchema = z.object({
  options: z.array(z.number().int().min(0).max(5)).min(1).max(6),
});

export const CreateCommentSchema = z.object({
  clientCommentId: ClientIdSchema,
  text: z.string().trim().min(1).max(MAX_COMMENT_TEXT),
  /** Reply to a comment (one level, like LinkedIn and Instagram). */
  parentId: ServerIdSchema.nullable().default(null),
  /** An avatar sticker as the comment; the server sets the text to its caption. */
  avatarSticker: AvatarStickerMessageSchema.optional(),
});
export type CreateComment = z.input<typeof CreateCommentSchema>;

export const EditCommentSchema = z.object({ text: z.string().trim().min(1).max(MAX_COMMENT_TEXT) });

export const BulkPostsSchema = z.object({
  postIds: z.array(ServerIdSchema).min(1).max(100),
  action: z.enum([
    'delete',
    'archive',
    'unarchive',
    'comments_off',
    'comments_on',
    'reactions_off',
    'reactions_on',
    'reposts_off',
    'reposts_on',
  ]),
});
export type BulkPostsAction = z.infer<typeof BulkPostsSchema>['action'];

export const HashtagSetSchema = z.object({
  name: z.string().trim().min(1).max(40),
  category: z.string().trim().max(40).default(''),
  tags: z
    .array(z.string().max(60))
    .min(1)
    .max(MAX_POST_HASHTAGS)
    .transform((a, ctx) => {
      const out = [...new Set(a.map(cleanHashtag))].filter((t): t is string => !!t);
      if (!out.length) ctx.addIssue({ code: 'custom', message: 'Add at least one hashtag' });
      return out;
    }),
});
export type HashtagSetInput = z.input<typeof HashtagSetSchema>;
export interface HashtagSet {
  setId: string;
  name: string;
  category: string;
  tags: string[];
  updatedAt: string;
}

// ─── content manager ───────────────────────────────────────────────────────

export const POST_STATUSES = ['draft', 'scheduled', 'published', 'failed'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const POST_CONTENT_TABS = [
  'all',
  'published',
  'scheduled',
  'drafts',
  'archived',
  'private',
  ...POST_FORMATS,
  'reposts',
  'saved',
  'mentions',
] as const;
export type PostContentTab = (typeof POST_CONTENT_TABS)[number];

export const ContentQuerySchema = z.object({
  tab: z.enum(POST_CONTENT_TABS).default('all'),
  sort: z.enum(['newest', 'oldest', 'top']).default('newest'),
  q: z.string().trim().max(100).optional(),
  before: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(60).default(30),
});

export const FeedQuerySchema = z.object({
  before: z.string().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  format: z.enum(POST_FORMATS).optional(),
  /** A group of formats (POST_TABS); ignored when `format` is given. */
  tab: z.enum(POST_TAB_IDS).optional(),
  /**
   * Whose posts (feed only): everyone you follow or are connected with, only connections
   * ("Friends") or only people you follow. MySpace's feed tabs (docs/home.md).
   */
  who: z.enum(['all', 'friends', 'following']).optional(),
  /** Talking points: text, polls, articles and links. Ignored with `format` or `tab`. */
  mix: z.enum(['discussions']).optional(),
  /** Discover only: `trending` = the most engaged public posts of the last 7 days (one page). */
  sort: z.enum(['newest', 'trending']).optional(),
});

/** Formats of the `discussions` feed mix. */
export const DISCUSSION_FORMATS: readonly PostFormat[] = ['text', 'poll', 'article', 'link'];

/** GET /v1/network/posts/calendar?from&to: everything you planned or posted in a range. */
export const CalendarQuerySchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
});

// ─── read models ───────────────────────────────────────────────────────────

export interface PostMedia {
  attachmentId: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  alt: string;
  caption: string;
  look: MediaLook | null;
  trim: MediaTrim | null;
  /** Signed, short-lived URL (refetch the post when it expires). */
  url: string;
  expiresAt: string;
}

export interface PostCounts {
  /** Null when the author hid counts (you always see your own). */
  reactions: number | null;
  /** Count per reaction, only kinds with at least one. */
  byReaction: Partial<Record<PostReaction, number>>;
  comments: number;
  reposts: number;
  quotes: number;
  /** Only on your own posts. */
  saves: number | null;
}

export interface PostPoll {
  options: { text: string; votes: number | null }[];
  multiple: boolean;
  closesAt: string;
  closed: boolean;
  totalVotes: number | null;
  /** Indexes you chose. Results show once you vote, the poll closes, or it's yours. */
  myVotes: number[];
}

/** What you may do with this post (computed by the server from its controls). */
export interface PostAbilities {
  comment: boolean;
  react: boolean;
  repost: boolean;
  share: boolean;
  download: boolean;
  embed: boolean;
}

export interface Post {
  postId: string;
  clientPostId: string;
  author: NetworkPerson;
  format: PostFormat;
  status: PostStatus;
  title: string;
  text: string;
  media: PostMedia[];
  cover: PostMedia | null;
  link: { url: string; domain: string } | null;
  cta: { label: string; url: string } | null;
  location: string;
  hashtags: string[];
  /** People @mentioned in the text (by Connect ID), as they look now. */
  mentions: NetworkPerson[];
  poll: PostPoll | null;
  event: { startsAt: string; endsAt: string | null; where: string; url: string | null } | null;
  celebration: CelebrationKind | null;
  audience: PostAudience;
  /** Only on your own posts with audience 'selected'. */
  userIds: string[];
  /** Your own posts: everything. Others' posts: the switches that affect what you see. */
  controls: PostControls;
  can: PostAbilities;
  pinned: boolean;
  archived: boolean;
  pinnedCommentId: string | null;
  /** When it went (or goes) live. Null for drafts. */
  publishAt: string | null;
  publishTimeZone: string | null;
  /** Why the last scheduled publication failed. */
  failure: string | null;
  createdAt: string;
  editedAt: string | null;
  counts: PostCounts;
  myReaction: PostReaction | null;
  savedByMe: boolean;
  repostedByMe: boolean;
  /** Quote post: the post it quotes (null when that post was deleted or you can't see it). */
  quote: Post | null;
  quoteUnavailable: boolean;
  /** Your own post. */
  mine: boolean;
  /** Your own posts: it goes (or went) to your story too. */
  story: boolean;
  /** Your own posts: the story it made, while that story is up. */
  storyStatusId: string | null;
}

/** A feed entry: a post, or someone's repost of a post. */
export interface FeedItem {
  /** Stable key: the post id, or `r:<repostId>` for a repost. */
  key: string;
  post: Post;
  repostedBy: NetworkPerson | null;
  repostedAt: string | null;
}

export interface FeedPage {
  items: FeedItem[];
  nextBefore: string | null;
}

export interface PostComment {
  commentId: string;
  clientCommentId: string;
  postId: string;
  parentId: string | null;
  author: NetworkPerson;
  text: string;
  /** Set when the comment is an avatar sticker (text is then its caption). */
  avatarSticker?: AvatarStickerMessage | null;
  mentions: NetworkPerson[];
  createdAt: string;
  editedAt: string | null;
  likeCount: number;
  likedByMe: boolean;
  replyCount: number;
  pinned: boolean;
  mine: boolean;
  /** The post's author can remove any comment on their post. */
  canDelete: boolean;
}

export interface CommentPage {
  items: PostComment[];
  /** On the first page of top-level comments: the comment the author pinned. */
  pinned: PostComment | null;
  nextBefore: string | null;
}

export interface PostReactionEntry {
  person: NetworkPerson;
  reaction: PostReaction;
  at: string;
}

/** GET /v1/network/posts/content: your Content manager, one tab at a time, with counts. */
export interface ContentPage {
  counts: Record<PostContentTab, number>;
  totals: { reactions: number; comments: number; reposts: number; saves: number };
  items: FeedItem[];
  nextBefore: string | null;
}

/** GET /v1/network/posts/by/:userId: a person's grid (Instagram-style), pinned first. */
export interface ProfilePostsPage {
  person: NetworkPerson;
  counts: Partial<Record<PostFormat, number>> & { all: number };
  items: Post[];
  nextBefore: string | null;
  /** False when their posts are hidden from you (private account you don't follow). */
  canSee: boolean;
}

export interface CalendarEntry {
  postId: string;
  format: PostFormat;
  status: PostStatus;
  title: string;
  text: string;
  /** The day it sits on: publishAt, or when it was last edited for drafts. */
  at: string;
  thumbUrl: string | null;
}

/** Notification kinds posts send (all also go to the bell, as a pop-up and a sound). */
export const POST_NOTIFICATION_KINDS = [
  'post_new',
  'post_reaction',
  'post_comment',
  'comment_reply',
  'comment_reaction',
  'post_repost',
  'post_quote',
  'post_mention',
  'post_published',
  'post_failed',
] as const;
export type PostNotificationKind = (typeof POST_NOTIFICATION_KINDS)[number];
