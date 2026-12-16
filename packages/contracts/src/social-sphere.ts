import { z } from 'zod';

/**
 * SocialSphere: the social side of a profile (docs/identity.md → SocialSphere). It has its own
 * data and privacy, separate from CareerSpace: no job, education or skills here. Social data
 * lives with the person's SampConnect Network identity (like posts, statuses and streaks).
 */

export const SOCIAL_SECTIONS = [
  'highlights',
  'connections',
  'activity',
  'communities',
  'interests',
  'stats',
] as const;
export type SocialSection = (typeof SOCIAL_SECTIONS)[number];
export const SOCIAL_AUDIENCES = ['everyone', 'connections', 'only_me'] as const;
export type SocialAudience = (typeof SOCIAL_AUDIENCES)[number];
export const SOCIAL_AUDIENCE_LABELS: Record<SocialAudience, string> = {
  everyone: 'Everyone',
  connections: 'Friends & connections',
  only_me: 'Only me',
};
export const SOCIAL_SECTION_INFO: Record<SocialSection, { label: string; hint: string }> = {
  highlights: { label: 'Highlights', hint: 'Your saved moments' },
  connections: { label: 'Friends', hint: 'Friends, mutual friends and communities in common' },
  activity: { label: 'My activity', hint: 'What you posted, liked, commented, joined and played' },
  communities: { label: 'Communities', hint: 'Communities you belong to' },
  interests: { label: 'Interests & hobbies', hint: 'What you love doing' },
  stats: { label: 'Social stats', hint: 'Totals like posts, stories and games played' },
};
/** Activity and stats are private until you share them. */
export const DEFAULT_SOCIAL_PRIVACY: Record<SocialSection, SocialAudience> = {
  highlights: 'everyone',
  connections: 'everyone',
  activity: 'only_me',
  communities: 'everyone',
  interests: 'everyone',
  stats: 'only_me',
};

const Audience = z.enum(SOCIAL_AUDIENCES);
const tags = (max: number, n: number) =>
  z
    .array(z.string().trim().min(1).max(max))
    .max(n)
    .transform((a) => [...new Map(a.map((x) => [x.toLowerCase(), x])).values()]);

export const UpdateSocialSphereSchema = z
  .object({
    privacy: z
      .object({
        highlights: Audience,
        connections: Audience,
        activity: Audience,
        communities: Audience,
        interests: Audience,
        stats: Audience,
      })
      .partial(),
    interests: tags(40, 20),
    hobbies: tags(40, 20),
    /** Topics you like to see and talk about. */
    topics: tags(40, 20),
  })
  .partial();
export type UpdateSocialSphere = z.infer<typeof UpdateSocialSphereSchema>;

// ─── Highlights ─────────────────────────────────────────────────────────────

export const HIGHLIGHT_KINDS = [
  'travel',
  'occasion',
  'friends',
  'family',
  'stories',
  'community',
  'events',
  'milestone',
  'favourites',
  'other',
] as const;
export type HighlightKind = (typeof HIGHLIGHT_KINDS)[number];
export const HIGHLIGHT_KIND_INFO: Record<HighlightKind, { label: string; emoji: string }> = {
  travel: { label: 'Travel', emoji: '✈️' },
  occasion: { label: 'Special occasions', emoji: '🎉' },
  friends: { label: 'Friends', emoji: '🫶' },
  family: { label: 'Family', emoji: '🏡' },
  stories: { label: 'Favourite stories', emoji: '⭐' },
  community: { label: 'Community', emoji: '🤝' },
  events: { label: 'Events', emoji: '🎟️' },
  milestone: { label: 'Milestones', emoji: '🏁' },
  favourites: { label: 'Favourite things', emoji: '💛' },
  other: { label: 'Other', emoji: '✨' },
};
/** Ring colours for highlight covers. */
export const HIGHLIGHT_COLORS = [
  '#f43f5e',
  '#f59e0b',
  '#10b981',
  '#0ea5e9',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#64748b',
] as const;

const Id24 = z.string().regex(/^[a-f0-9]{24}$/);
export const HighlightItemSchema = z.object({
  /** A photo or video uploaded with POST /v1/network/posts/uploads. */
  attachmentId: Id24,
  kind: z.enum(['image', 'video']),
  caption: z.string().trim().max(200).nullable(),
});
export type HighlightItem = z.infer<typeof HighlightItemSchema>;

export const HighlightInputSchema = z.object({
  title: z.string().trim().min(1).max(40),
  kind: z.enum(HIGHLIGHT_KINDS),
  emoji: z.string().trim().min(1).max(8),
  color: z.enum(HIGHLIGHT_COLORS),
  /** Which item is the cover (index into items). */
  coverIndex: z.number().int().min(0).max(29),
  items: z.array(HighlightItemSchema).min(1).max(30),
  audience: z.enum(SOCIAL_AUDIENCES),
});
export type HighlightInput = z.infer<typeof HighlightInputSchema>;
export const HighlightPatchSchema = HighlightInputSchema.partial();
export const HighlightOrderSchema = z.object({ ids: z.array(Id24).max(50) });

export interface Highlight extends Omit<HighlightInput, 'items'> {
  id: string;
  items: (HighlightItem & { url: string | null; mimeType: string | null })[];
  createdAt: string;
  updatedAt: string;
}

// ─── Summary, activity ──────────────────────────────────────────────────────

export interface SocialPerson {
  /** Network id. */
  userId: string;
  /** Their id in the account you are looking from (opens their profile), or null. */
  openId: string | null;
  displayName: string;
  handle: string | null;
  avatarUrl: string | null;
  avatarColor: string | null;
}

export interface SocialCommunity {
  id: string;
  slug: string;
  name: string;
  avatarColor: string;
  role: 'owner' | 'admin' | 'moderator' | 'member';
  members: number;
}

export interface SocialStats {
  posts: number;
  photos: number;
  videos: number;
  stories: number;
  comments: number;
  reactions: number;
  reposts: number;
  polls: number;
  communities: number;
  gamesPlayed: number;
  gamesWon: number;
  /** Reactions and comments other people left on your posts. */
  reactionsReceived: number;
  commentsReceived: number;
}

export interface SocialAchievement {
  id: string;
  source: 'games' | 'community' | 'content' | 'friends';
  title: string;
  emoji: string;
  description: string;
  at: string | null;
}

export interface SocialSphere {
  /** The profile's id in your account. */
  userId: string;
  /** False when they have no SampConnect Network identity yet (nothing social to show). */
  linked: boolean;
  isSelf: boolean;
  /** Your sections' audiences (only for you). */
  privacy: Record<SocialSection, SocialAudience> | null;
  /** Sections hidden from you by their privacy. */
  hidden: SocialSection[];
  followers: number;
  following: number;
  friends: { count: number; people: SocialPerson[] };
  /** Friends you both have (not for yourself). */
  mutual: { count: number; people: SocialPerson[] };
  /** Active stories right now. */
  activeStories: number;
  communities: SocialCommunity[];
  interests: string[];
  hobbies: string[];
  topics: string[];
  highlights: Highlight[];
  achievements: SocialAchievement[];
  stats: SocialStats | null;
}

export const SOCIAL_ACTIVITY_KINDS = [
  'post',
  'photo',
  'video',
  'story',
  'comment',
  'reaction',
  'repost',
  'poll',
  'vote',
  'community',
  'game',
] as const;
export type SocialActivityKind = (typeof SOCIAL_ACTIVITY_KINDS)[number];
export const SOCIAL_ACTIVITY_INFO: Record<SocialActivityKind, { label: string; emoji: string }> = {
  post: { label: 'Posts', emoji: '📝' },
  photo: { label: 'Photos', emoji: '📸' },
  video: { label: 'Videos', emoji: '🎬' },
  story: { label: 'Stories', emoji: '⭕' },
  comment: { label: 'Comments', emoji: '💬' },
  reaction: { label: 'Reactions', emoji: '❤️' },
  repost: { label: 'Reposts', emoji: '🔁' },
  poll: { label: 'Polls', emoji: '📊' },
  vote: { label: 'Votes', emoji: '🗳️' },
  community: { label: 'Communities', emoji: '🤝' },
  game: { label: 'Games', emoji: '🎮' },
};

export interface SocialActivityItem {
  id: string;
  kind: SocialActivityKind;
  at: string;
  text: string;
  detail: string | null;
  /** What to open: a post, a community, or a game. */
  target: { type: 'post' | 'community' | 'game'; id: string } | null;
}

export const SocialActivityQuerySchema = z.object({
  kind: z.enum(SOCIAL_ACTIVITY_KINDS).optional(),
  before: z.string().datetime().optional(),
  /** Only items on or after this date (YYYY-MM-DD). */
  since: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});

export interface SocialActivityPage {
  items: SocialActivityItem[];
  /** Pass as `before` for the next page; null at the end. */
  next: string | null;
}
