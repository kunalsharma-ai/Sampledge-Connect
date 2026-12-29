import { z } from 'zod';
import { ServerIdSchema } from './ids.js';
import {
  SOCIAL_FORMAT_INFO,
  SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_BY_ID,
  SocialMediaMetaSchema,
  checkSocialTarget,
  fitRatioFor,
  socialFullText,
  socialLength,
  type SocialCheckInput,
  type SocialFormat,
  type SocialIssue,
  type SocialMediaMeta,
  type SocialPlatformId,
  type SocialVariant,
} from './social-publishing.js';

/**
 * What Social Studio (docs/social-publishing.md) adds around the Publishing engine: adapting one
 * post to every platform, the library, moving posts in the calendar and asking somebody to look at
 * a post first. The company's space in Community Hub uses the same.
 */

// ─── what fits where ────────────────────────────────────────────────────────

/**
 * `direct`: SampConnect publishes it. `assisted`: it prepares it and the person posts it in the
 * platform's own app. `no`: the platform doesn't take this kind of post.
 */
export type SocialFit = 'direct' | 'assisted' | 'no';
export interface SocialFitRow {
  platform: SocialPlatformId;
  fit: SocialFit;
  /** What it becomes there ("Reel", "Pin"); null when it can't. */
  as: string | null;
  /** What has to change first, and what is only good to know. */
  issues: SocialIssue[];
}

/** Every platform's answer to this post, before anybody chooses an account. */
export function socialFitTable(input: SocialCheckInput): SocialFitRow[] {
  return SOCIAL_PLATFORMS.filter((p) => p.id !== 'webhook').map((p): SocialFitRow => {
    const as = p.formats[input.format] ?? null;
    if (!as) return { platform: p.id, fit: 'no', as: null, issues: [] };
    return {
      platform: p.id,
      fit: p.support === 'assisted' || p.support === 'partner' ? 'assisted' : 'direct',
      as,
      // Choices such as a board belong to the account, which isn't chosen yet.
      issues: checkSocialTarget(p.id, input).filter(
        (i) => !i.field.startsWith('option:') && i.level !== 'info',
      ),
    };
  });
}

/** Cut at the end of a sentence or word, so nothing stops in the middle of one. */
export function shortenSocialText(text: string, max: number, platform?: SocialPlatformId): string {
  if (socialLength(text, platform) <= max) return text;
  if (max < 2) return '';
  let room = [...text].slice(0, max - 1).join('');
  // A cut link leads nowhere: leave the whole link out.
  const link = /https?:\/\/\S*$/.exec(room);
  if (link && /\S/.test(text[room.length] ?? '')) room = room.slice(0, link.index);
  const sentence = Math.max(...['. ', '! ', '? ', '\n'].map((e) => room.lastIndexOf(e)));
  if (sentence > room.length * 0.6) return room.slice(0, sentence + 1).trim();
  const word = room.lastIndexOf(' ');
  return `${(word > room.length * 0.5 ? room.slice(0, word) : room).trim().replace(/[,;:–-]$/, '')}…`;
}

export interface SocialAdaptation {
  /** Only what differs from the main version. */
  variant: SocialVariant;
  /** What was changed, in plain words. */
  changes: string[];
  /** Photos should be cropped to this ratio; the app does that, since it has the picture. */
  crop: number | null;
}

/**
 * Makes one post fit one platform by its published limits: shorter words, fewer hashtags, fewer
 * files, a title where one is needed. It never invents words and never changes the main version.
 */
export function adaptSocialPost(
  platformId: SocialPlatformId,
  input: SocialCheckInput,
): SocialAdaptation {
  const p = SOCIAL_PLATFORM_BY_ID[platformId];
  const variant: SocialVariant = {};
  const changes: string[] = [];
  if (!p.formats[input.format]) return { variant, changes, crop: null };

  let hashtags = input.hashtags;
  const tagsMax = p.limits.hashtagsMax;
  if (tagsMax && hashtags.length > tagsMax) {
    hashtags = hashtags.slice(0, tagsMax);
    variant.hashtags = hashtags;
    changes.push(`Kept the first ${tagsMax} hashtags`);
  }

  const titleField = p.fields.find(
    (f) => f.key === 'title' && (!f.formats || f.formats.includes(input.format)),
  );
  const titleMax = p.limits.titleMax ?? 100;
  if (titleField?.required && !input.title && input.caption.trim()) {
    variant.title = shortenSocialText(input.caption.trim().split('\n')[0]!, titleMax);
    changes.push('Used the first line as the title');
  } else if (p.limits.titleMax && input.title.length > p.limits.titleMax) {
    variant.title = shortenSocialText(input.title, p.limits.titleMax);
    changes.push('Shortened the title');
  }

  const max = platformId === 'telegram' && input.media.length ? 1024 : p.limits.textMax;
  const full = (caption: string, tags: string[]) =>
    socialLength(socialFullText({ ...input, caption, hashtags: tags }, platformId), platformId);
  if (full(input.caption, hashtags) > max) {
    const extra = full('', hashtags);
    // Hashtags give way before the words do.
    if (extra > max / 2) {
      while (hashtags.length && full('', hashtags) > max / 3) hashtags = hashtags.slice(0, -1);
      variant.hashtags = hashtags;
      changes.push(hashtags.length ? 'Left out some hashtags' : 'Left out the hashtags');
    }
    const rest = full('', hashtags);
    const caption = shortenSocialText(
      input.caption.trim(),
      Math.max(0, max - rest - (rest ? 2 : 0)),
      platformId,
    );
    if (caption !== input.caption.trim()) {
      variant.caption = caption;
      changes.push(`Shortened the words to ${max.toLocaleString('en')} characters`);
    }
  }

  let media = input.media;
  const types = p.limits.imageTypes;
  const one = ['x', 'mastodon', 'bluesky'].includes(platformId);
  const video = media.find((m) => m.mimeType.startsWith('video/'));
  if (one && video && media.length > 1) media = [video];
  if (platformId === 'tiktok' && video && media.length > 1)
    media = media.filter((m) => m.mimeType.startsWith('video/')).slice(0, 1);
  const most =
    platformId === 'pinterest' && input.format === 'carousel'
      ? Math.min(5, p.limits.mediaMax)
      : p.limits.mediaMax;
  if (most > 0 && media.length > most) media = media.slice(0, most);
  if (media.length !== input.media.length) {
    variant.media = media;
    changes.push(
      media.length === 1 && video ? 'Kept only the video' : `Kept the first ${media.length} files`,
    );
  }

  const ratio = fitRatioFor(platformId, input.format);
  const range = p.limits.imageRatioRange;
  const off = (m: SocialMediaMeta) => {
    if (!m.mimeType.startsWith('image/') || !m.width || !m.height) return false;
    const r = m.width / m.height;
    if (types && !types.includes(m.mimeType)) return true;
    if (range && (r < range[0] - 0.01 || r > range[1] + 0.01)) return true;
    const good = p.limits.ratios?.[input.format];
    return !!good?.length && !good.some((g) => Math.abs(g - r) / g <= 0.06);
  };
  return { variant, changes, crop: ratio && media.some(off) ? ratio : null };
}

/** Kinds of post a platform takes, in words, for its account card. */
export const socialFormatsOf = (id: SocialPlatformId): string[] =>
  (Object.keys(SOCIAL_PLATFORM_BY_ID[id].formats) as SocialFormat[]).map(
    (f) => SOCIAL_FORMAT_INFO[f].label,
  );

// ─── organising posts ───────────────────────────────────────────────────────

/** Suggested; anybody can type their own. */
export const SOCIAL_CATEGORIES = [
  'Promotion',
  'Education',
  'Behind the scenes',
  'Community',
  'News',
  'Personal',
] as const;
export const SOCIAL_CATEGORY_MAX = 30;

// ─── the library ────────────────────────────────────────────────────────────

export const SOCIAL_LIBRARY_KINDS = ['media', 'caption', 'hashtags'] as const;
export type SocialLibraryKind = (typeof SOCIAL_LIBRARY_KINDS)[number];
export const SOCIAL_LIBRARY_INFO: Record<
  SocialLibraryKind,
  { label: string; one: string; hint: string }
> = {
  media: { label: 'Photos & videos', one: 'File', hint: 'Files you use again and again' },
  caption: {
    label: 'Caption templates',
    one: 'Caption template',
    hint: 'Words to start a post from',
  },
  hashtags: {
    label: 'Hashtag collections',
    one: 'Hashtag collection',
    hint: 'Sets of hashtags to add with one press',
  },
};
export const SOCIAL_LIBRARY_MAX = 500;

export const socialTags = (list: readonly string[]) => [
  ...new Set(list.map((t) => t.trim().replace(/^#+/, '').replace(/\s+/g, '')).filter(Boolean)),
];
const LibraryFields = {
  name: z.string().trim().min(1, 'Give it a name').max(80),
  text: z.string().trim().max(10_000),
  hashtags: z.array(z.string().max(100)).max(60).transform(socialTags),
  category: z.string().trim().max(SOCIAL_CATEGORY_MAX).nullable(),
};
export const CreateSocialLibrarySchema = z
  .object({
    clientId: z.string().min(8).max(64),
    kind: z.enum(SOCIAL_LIBRARY_KINDS),
    name: LibraryFields.name,
    text: LibraryFields.text.default(''),
    hashtags: LibraryFields.hashtags.default([]),
    media: SocialMediaMetaSchema.nullable().default(null),
    category: LibraryFields.category.default(null),
  })
  .superRefine((v, ctx) => {
    const bad =
      v.kind === 'media' && !v.media
        ? 'Add a photo or video'
        : v.kind === 'caption' && !v.text
          ? 'Write the caption'
          : v.kind === 'hashtags' && !v.hashtags.length
            ? 'Add at least one hashtag'
            : null;
    if (bad) ctx.addIssue({ code: 'custom', message: bad, path: [v.kind] });
  });
export type CreateSocialLibraryRequest = z.input<typeof CreateSocialLibrarySchema>;
export const UpdateSocialLibrarySchema = z
  .object({
    ...LibraryFields,
    /** It was put in a post: counts for "used most". */
    used: z.literal(true),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');
export type UpdateSocialLibraryRequest = z.input<typeof UpdateSocialLibrarySchema>;

export interface SocialLibraryItem {
  id: string;
  kind: SocialLibraryKind;
  name: string;
  text: string;
  hashtags: string[];
  media: (SocialMediaMeta & { url: string | null }) | null;
  category: string | null;
  uses: number;
  /** Company library: who added it. */
  byName: string | null;
  createdAt: string;
  can: { edit: boolean };
}
export interface SocialLibrary {
  items: SocialLibraryItem[];
}

// ─── the calendar ───────────────────────────────────────────────────────────

/** POST …/posts/:id/schedule: a draft's planned day, or when a scheduled post goes out. */
export const MoveSocialPostSchema = z.object({ at: z.string().datetime() });
export type MoveSocialPostRequest = z.input<typeof MoveSocialPostSchema>;

/** Posts that can still be put on another day. */
export const canMoveSocialPost = (status: string): boolean =>
  status === 'draft' || status === 'scheduled' || status === 'review';

/** The same time of day on another day, in the person's own time zone. */
export function socialMoveTo(at: string | null, day: Date, now = new Date()): Date {
  const from = at ? new Date(at) : null;
  const to = new Date(day);
  to.setHours(from?.getHours() ?? 10, from?.getMinutes() ?? 0, 0, 0);
  // Dropped on today after that time has passed: in a quarter of an hour.
  return to <= now && to.toDateString() === now.toDateString()
    ? new Date(Math.ceil((now.getTime() + 15 * 60_000) / 300_000) * 300_000)
    : to;
}

// ─── asking somebody first (personal posts) ─────────────────────────────────

export const SOCIAL_REVIEWERS_MAX = 5;
export interface SocialReviewer {
  userId: string;
  name: string;
  avatarUrl: string | null;
}
/** A personal post that somebody was asked to look at. */
export interface SocialApproval {
  author: SocialReviewer;
  reviewers: SocialReviewer[];
  /** Null while it is a draft that wasn't sent yet. */
  state: 'waiting' | 'approved' | 'changes' | null;
  note: string;
  /** Other words for the caption, which its author can take over. */
  suggestion: string;
  byName: string | null;
  at: string | null;
  /** The reader is one of the people asked. */
  mine: boolean;
}

// ─── numbers ────────────────────────────────────────────────────────────────

export const SOCIAL_METRICS = [
  { id: 'reach', label: 'Reach', hint: 'Different accounts that saw it' },
  { id: 'impressions', label: 'Impressions', hint: 'Times it was shown' },
  { id: 'views', label: 'Views', hint: 'Views as the platform counts them' },
  { id: 'likes', label: 'Likes', hint: 'Likes and reactions' },
  { id: 'comments', label: 'Comments', hint: 'Comments and replies' },
  { id: 'shares', label: 'Shares', hint: 'Shares, reposts and quotes' },
  { id: 'saves', label: 'Saves', hint: 'Times it was saved' },
] as const;
export type SocialMetricId = (typeof SOCIAL_METRICS)[number]['id'];
/** Whether a platform tells apps this number at all. */
export const socialReports = (p: SocialPlatformId, m: SocialMetricId): boolean =>
  (SOCIAL_PLATFORM_BY_ID[p].metrics as readonly string[]).includes(m);

/** Everything people did with a post; null when no platform reported anything of it. */
export function socialEngagement(
  m: Partial<Record<SocialMetricId, number | null>> | null,
): number | null {
  const parts = [m?.likes, m?.comments, m?.shares, m?.saves].filter((v) => typeof v === 'number');
  return parts.length ? parts.reduce((a, b) => a + b, 0) : null;
}

/** One day of the chosen time; posts count on the day they were published. */
export interface SocialTrendDay {
  /** YYYY-MM-DD (UTC). */
  day: string;
  posts: number;
  views: number | null;
  engagement: number | null;
}
/** Followers as the platform reported them, one number a day; a day without an answer is left out. */
export interface SocialFollowerTrend {
  accountId: string;
  platform: SocialPlatformId;
  name: string;
  points: { day: string; followers: number }[];
}
