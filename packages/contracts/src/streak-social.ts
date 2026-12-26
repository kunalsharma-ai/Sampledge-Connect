import { z } from 'zod';
import {
  STREAK_AUDIENCES,
  StreakIdSchema,
  type BadgeInfo,
  type BadgeRarity,
  type EarnedBadge,
  type LevelTier,
  type StreakAudience,
  type StreakId,
  type StreakPrefs,
  type StreakRank,
  type StreakStatus,
} from './streaks.js';

/**
 * The social side of Streaks & Rewards (docs/streaks.md → StreakSphere): who sees whose
 * achievements, achievement categories, recognition levels, the StreakSphere feed, streak duels
 * and comparing. Everything shown is read from the records the streak engine already keeps.
 */

const short = z.string().trim().min(1).max(60);
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const slug = z.string().regex(/^[a-z0-9-]{1,40}$/);
const oid = z.string().regex(/^[a-f0-9]{24}$/);

// ─── who sees it ──────────────────────────────────────────────────────────────

export const AUDIENCE_INFO: Record<
  StreakAudience,
  /** `inline`: the hint in the middle of a sentence. */
  { label: string; hint: string; inline: string }
> = {
  everyone: { label: 'Public', hint: 'Everyone on SampConnect', inline: 'everyone on SampConnect' },
  connections: {
    label: 'Network only',
    hint: 'Your connections and your colleagues',
    inline: 'your connections and your colleagues',
  },
  accepted: {
    label: 'Connections only',
    hint: 'Only people whose connection you accepted',
    inline: 'only people whose connection you accepted',
  },
  only_me: { label: 'Private', hint: 'Only you', inline: 'only you' },
};
export const INTERACTION_AUDIENCES = ['everyone', 'connections', 'nobody'] as const;
export const FRIEND_NEWS = ['instant', 'daily', 'weekly', 'off'] as const;
export type FriendNews = (typeof FRIEND_NEWS)[number];

/** What the server knows about a viewer and the person they look at. */
export interface AudienceFacts {
  self: boolean;
  /** Either of them blocked the other, or the account is suspended. */
  blocked: boolean;
  /** An accepted connection. */
  connected: boolean;
  /** In the same organization. */
  colleague: boolean;
  /** They approved this viewer as a follower. */
  follows: boolean;
  /** A private account: only followers, connections and colleagues. */
  privateAccount: boolean;
  /** They have opened the Connect side, so they exist outside their organization. */
  social: boolean;
  /** Their organization lets achievements be seen outside it. */
  outside: boolean;
}

/** May this viewer see the achievements? One rule for profiles, boards, the feed and cards. Pure. */
export function maySeeAchievements(audience: StreakAudience, f: AudienceFacts): boolean {
  if (f.self) return true;
  if (f.blocked || audience === 'only_me') return false;
  if (!f.colleague && (!f.outside || !f.social)) return false;
  if (audience === 'accepted') return f.connected;
  if (audience === 'connections') return f.connected || f.colleague;
  return !f.privateAccount || f.connected || f.colleague || f.follows;
}

/** On boards: hidden from the board everybody sees unless they chose it. Pure. */
export function onBoard(
  p: Pick<StreakPrefs, 'visibility' | 'leaderboard'>,
  everyone: boolean,
): boolean {
  if (p.visibility === 'only_me' || p.leaderboard === 'off') return false;
  return !everyone || (p.leaderboard === 'everyone' && p.visibility === 'everyone');
}

// ─── achievement categories ───────────────────────────────────────────────────

export const AchievementCategorySchema = z
  .object({
    id: slug,
    /** The title people earn: "Knowledge Seeker". */
    label: short,
    /** What it is about: "Learning activities". */
    area: short,
    description: z.string().trim().max(200),
    emoji: z.string().min(1).max(12),
    color: colour,
    /** The tracked streaks it is measured by. Without one it can't be switched on. */
    sources: z.array(StreakIdSchema).max(12),
    /** Days in a row (on one of its streaks) that earn its badge for good. */
    badgeDays: z.number().int().min(2).max(365),
    enabled: z.boolean(),
  })
  .strict()
  .refine((c) => !c.enabled || c.sources.length > 0, {
    message: 'Pick at least one tracked activity before switching it on',
    path: ['sources'],
  });
export type AchievementCategory = z.infer<typeof AchievementCategorySchema>;

const cat = (
  id: string,
  label: string,
  area: string,
  description: string,
  emoji: string,
  color: string,
  sources: StreakId[],
): AchievementCategory => ({
  id,
  label,
  area,
  description,
  emoji,
  color,
  sources,
  badgeDays: 7,
  enabled: sources.length > 0,
});
export const DEFAULT_CATEGORIES: readonly AchievementCategory[] = [
  cat(
    'overall',
    'Streak Legend',
    'Overall consistency',
    'Days in a row with something finished on SampConnect.',
    '👑',
    '#eab308',
    ['overall'],
  ),
  cat(
    'daily',
    'Daily Dynamo',
    'Daily consistency',
    'Showing up every single day.',
    '⚡',
    '#f97316',
    ['login'],
  ),
  cat(
    'learning',
    'Knowledge Seeker',
    'Learning activities',
    'Daily challenges, quizzes and brain training.',
    '🧠',
    '#6366f1',
    ['learning'],
  ),
  cat(
    'productivity',
    'Productivity Pro',
    'Professional productivity',
    'Tasks finished, approvals answered and meetings attended.',
    '🎯',
    '#0ea5e9',
    ['work', 'meetings'],
  ),
  cat(
    'social',
    'Social Spark',
    'Social engagement',
    'Statuses, comments and real replies.',
    '✨',
    '#ec4899',
    ['status', 'engagement'],
  ),
  cat(
    'team',
    'Team Champion',
    'Team collaboration',
    'Taking part in communities together.',
    '🤝',
    '#10b981',
    ['community'],
  ),
  cat(
    'communication',
    'Connect Master',
    'Communication activities',
    'Real conversations and calls.',
    '💬',
    '#14b8a6',
    ['chat', 'calls'],
  ),
  cat(
    'creative',
    'Creative Trailblazer',
    'Creative activities',
    'Publishing original posts.',
    '🎨',
    '#a855f7',
    ['content'],
  ),
  cat(
    'growth',
    'Growth Guru',
    'Personal development',
    'Sharpening your mind with games, puzzles and challenges.',
    '🌱',
    '#22c55e',
    ['games', 'learning'],
  ),
  // SampConnect has no fitness tracker, so nothing could verify it. Off until one is connected.
  cat(
    'wellness',
    'Wellness Warrior',
    'Fitness and wellness',
    'Needs a verified wellness activity before it can be switched on.',
    '💪',
    '#ef4444',
    [],
  ),
];
export const categoryBadgeId = (id: string) => `cat-${id}`;
export const categoryBadge = (c: AchievementCategory): BadgeInfo => ({
  id: categoryBadgeId(c.id),
  group: 'categories',
  title: c.label,
  description: `${c.badgeDays} days in a row: ${c.area.toLowerCase()}.`,
  emoji: c.emoji,
  rarity: c.badgeDays >= 100 ? 'legendary' : c.badgeDays >= 30 ? 'epic' : 'rare',
  color: c.color,
});

// ─── recognition levels ───────────────────────────────────────────────────────

export const RecognitionLevelSchema = z
  .object({
    id: slug,
    title: short,
    emoji: z.string().min(1).max(12),
    color: colour,
    /** The points level it starts at. */
    from: z.number().int().min(1).max(50),
  })
  .strict();

// ─── Console settings ─────────────────────────────────────────────────────────

export const StreakSocialSchema = z
  .object({
    /** People can see each other's achievements at all. Off: everyone sees only their own. */
    visible: z.boolean(),
    /** The StreakSphere feed. */
    feed: z.boolean(),
    reactions: z.boolean(),
    comments: z.boolean(),
    /** One person challenging another to keep a streak. */
    duels: z.boolean(),
    compare: z.boolean(),
    /** Tracking someone's public achievements. */
    tracking: z.boolean(),
    /** News about other people's milestones. */
    news: z.boolean(),
    /** For everybody who never chose who sees their achievements. */
    defaultVisibility: z.enum(STREAK_AUDIENCES),
  })
  .strict();
export type StreakSocialConfig = z.infer<typeof StreakSocialSchema>;
export const DEFAULT_STREAK_SOCIAL: StreakSocialConfig = {
  visible: true,
  feed: true,
  reactions: true,
  comments: true,
  duels: true,
  compare: true,
  tracking: true,
  news: true,
  defaultVisibility: 'everyone',
};

/** Someone's choices, with the Console's default for whatever they never chose. Pure. */
export function streakPrefsWith(
  base: StreakPrefs,
  social: Pick<StreakSocialConfig, 'defaultVisibility'>,
  saved: Partial<StreakPrefs> | undefined,
): StreakPrefs {
  const v = social.defaultVisibility;
  return {
    ...base,
    visibility: v,
    leaderboard: v === 'everyone' ? 'everyone' : v === 'only_me' ? 'off' : 'connections',
    ...saved,
  };
}

// ─── reactions ────────────────────────────────────────────────────────────────

export const ACHIEVEMENT_REACTIONS = [
  { id: 'fire', emoji: '🔥', label: 'On Fire' },
  { id: 'champion', emoji: '🏆', label: 'Champion' },
  { id: 'applause', emoji: '👏', label: 'Applause' },
  { id: 'impressive', emoji: '⭐', label: 'Impressive' },
  { id: 'amazing', emoji: '🚀', label: 'Amazing' },
  { id: 'legendary', emoji: '💎', label: 'Legendary' },
] as const;
export type AchievementReaction = (typeof ACHIEVEMENT_REACTIONS)[number]['id'];
const REACTION_IDS = ACHIEVEMENT_REACTIONS.map((r) => r.id) as [
  AchievementReaction,
  ...AchievementReaction[],
];
export const reactionInfo = (id: AchievementReaction) =>
  ACHIEVEMENT_REACTIONS.find((r) => r.id === id)!;
export const ReactAchievementSchema = z.object({ reaction: z.enum(REACTION_IDS) }).strict();

/** One tap congratulations. */
export const CONGRATS = [
  'Congratulations! 🎉',
  'You are unstoppable 🔥',
  'So well deserved 👏',
  'Keep that flame alive!',
] as const;
export const ACHIEVEMENT_COMMENT_MAX = 300;
export const CommentAchievementSchema = z
  .object({
    clientId: z.string().uuid(),
    text: z.string().trim().min(1).max(ACHIEVEMENT_COMMENT_MAX),
  })
  .strict();
export const ACHIEVEMENT_REPORT_REASONS = ['fake', 'spam', 'offensive', 'other'] as const;
export const ReportAchievementSchema = z
  .object({
    reason: z.enum(ACHIEVEMENT_REPORT_REASONS),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

// ─── people ───────────────────────────────────────────────────────────────────

export interface AchievementPerson {
  /** The id this viewer can open: a colleague's work id, otherwise their Connect id. */
  userId: string;
  name: string;
  avatarUrl: string | null;
  handle: string | null;
  me: boolean;
  /** Seen from a work account: this person's profile opens on the Connect side. */
  outside: boolean;
}

/** Totals a person's profile, a card and a comparison all read the same way. */
export interface AchievementStats {
  /** The SampConnect streak now, and the longest ever. */
  current: number;
  longest: number;
  status: StreakStatus;
  /** Streaks alive right now, and every streak of 3+ days ever built. */
  activeStreaks: number;
  streaksBuilt: number;
  /** Lifetime points (spending never lowers them) and rewards earned. */
  points: number;
  level: number;
  badges: number;
  milestones: number;
  /** 0 to 100: days with something finished in the last 30. */
  consistency: number;
}

export interface AchievementCategoryView {
  id: string;
  label: string;
  area: string;
  emoji: string;
  color: string;
  /** Best of its streaks now and ever. */
  current: number;
  longest: number;
  badgeDays: number;
  earnedAt: string | null;
}

export interface AchievementPeriod {
  period: 'day' | 'week' | 'month' | 'year';
  points: number;
  activeDays: number;
}

export interface AchievementProfile {
  person: AchievementPerson;
  /** False when their privacy keeps it from you; only the name and photo are sent then. */
  visible: boolean;
  stats: AchievementStats | null;
  tier: LevelTier | null;
  rank: StreakRank | null;
  /** Points at the start of this level and needed for the next. */
  levelProgress: { from: number; to: number | null } | null;
  categories: AchievementCategoryView[];
  periods: AchievementPeriod[];
  /** Up to 6 badges they chose to show first. */
  showcase: EarnedBadge[];
  recent: EarnedBadge[];
  challenges: { id: string; title: string; emoji: string; color: string; pct: number }[];
  history: { id: string; title: string; emoji: string; color: string; at: string }[];
  /** 0 to 4 per day, oldest first (26 weeks). How active, never what they did. */
  heat: { day: string; level: number }[];
  can: { react: boolean; duel: boolean; compare: boolean; track: boolean };
  tracking: boolean;
  trackers: number;
}

export interface AchievementCompare {
  me: { person: AchievementPerson; stats: AchievementStats };
  them: { person: AchievementPerson; stats: AchievementStats };
  /** The same periods, counted the same way, for both. */
  periods: {
    period: AchievementPeriod['period'];
    me: AchievementPeriod;
    them: AchievementPeriod;
  }[];
  categories: {
    id: string;
    label: string;
    emoji: string;
    color: string;
    me: number;
    them: number;
  }[];
}

/** One headline on top of StreakSphere: "Highest streak". */
export interface SphereHighlight {
  id: 'streak' | 'consistent' | 'badges' | 'trending';
  title: string;
  emoji: string;
  person: AchievementPerson;
  value: number;
  unit: string;
}
export interface SphereHighlights {
  highlights: SphereHighlight[];
  /** The newest major milestone this viewer may see. */
  latest: AchievementPost | null;
  /** This month's leader of each category. */
  champions: {
    category: { id: string; label: string; emoji: string; color: string };
    person: AchievementPerson;
    value: number;
  }[];
}

export interface SimilarPerson {
  person: AchievementPerson;
  current: number;
  level: number;
  /** Categories you are both active in this month. */
  shared: { id: string; label: string; emoji: string }[];
}

/** Badges to show first: the chosen ones, then the rarest, then the newest. Pure. */
export function showcaseOf<T extends { id: string; rarity: BadgeRarity }>(
  newestFirst: T[],
  chosen: string[],
  max: number,
): T[] {
  const worth = { legendary: 3, epic: 2, rare: 1, common: 0 };
  const at = (b: T) => {
    const i = chosen.indexOf(b.id);
    return i < 0 ? chosen.length : i;
  };
  return [...newestFirst]
    .sort((a, b) => at(a) - at(b) || worth[b.rarity] - worth[a.rarity])
    .slice(0, max);
}

// ─── StreakSphere ─────────────────────────────────────────────────────────────

export const ACHIEVEMENT_TYPES = [
  'milestone',
  'rank',
  'badge',
  'category',
  'level',
  'challenge',
  'points',
  'top10',
  'duel',
  'team',
] as const;
export type AchievementType = (typeof ACHIEVEMENT_TYPES)[number];
/** Points totals that make a post. */
export const POINT_MILESTONES = [500, 1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000] as const;

export interface AchievementPost {
  id: string;
  type: AchievementType;
  person: AchievementPerson;
  /** A team's achievement: the community that did it. */
  team: string | null;
  /** "Reached a 30-day SampConnect streak" */
  title: string;
  body: string;
  emoji: string;
  color: string;
  category: { id: string; label: string; emoji: string; color: string } | null;
  days: number | null;
  points: number;
  badge: { title: string; emoji: string; color: string; rarity: BadgeRarity } | null;
  at: string;
  /** How far their streak has got since. */
  streakNow: number;
  reactions: { id: AchievementReaction; count: number }[];
  reactionCount: number;
  commentCount: number;
  myReaction: AchievementReaction | null;
  can: { react: boolean; comment: boolean; remove: boolean; report: boolean };
}
export interface AchievementComment {
  id: string;
  person: AchievementPerson;
  text: string;
  at: string;
  canDelete: boolean;
}

export const SPHERE_FILTERS = ['all', 'network', 'trending', 'milestones', 'top'] as const;
export type SphereFilter = (typeof SPHERE_FILTERS)[number];
export const SPHERE_FILTER_LABELS: Record<SphereFilter, string> = {
  all: 'All activities',
  network: 'My network',
  trending: 'Trending',
  milestones: 'New milestones',
  top: 'Top performers',
};
export const SphereQuerySchema = z.object({
  filter: z.enum(SPHERE_FILTERS).default('all'),
  category: slug.optional(),
  person: oid.optional(),
  before: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(15),
});
export type SphereQuery = z.input<typeof SphereQuerySchema>;
export interface SpherePage {
  items: AchievementPost[];
  next: string | null;
}

/** The link that shows a live achievement card in a chat (whoever may see it). */
export const achievementLink = (id: string) => `/app?k=streak_card&m=post:${id}`;
export function achievementIdOf(url: string): string | null {
  return /\/app\?k=streak_card&m=post(?::|%3A)([a-f0-9]{24})(?:$|[&#])/i.exec(url)?.[1] ?? null;
}

// ─── duels ────────────────────────────────────────────────────────────────────

export const DUEL_DAYS = [7, 14, 30] as const;
export const DUEL_BADGE: BadgeInfo = {
  id: 'duel-first',
  group: 'challenges',
  title: 'Challenge accepted',
  description: 'Kept a streak every day of a challenge with someone.',
  emoji: '⚔️',
  rarity: 'rare',
  color: '#f97316',
};
export const CreateDuelSchema = z
  .object({
    userId: oid,
    streak: StreakIdSchema,
    days: z.union([z.literal(7), z.literal(14), z.literal(30)]),
  })
  .strict();
export type CreateDuel = z.input<typeof CreateDuelSchema>;
export type DuelStatus = 'pending' | 'active' | 'done' | 'declined' | 'cancelled' | 'expired';
export interface StreakDuel {
  id: string;
  status: DuelStatus;
  streak: StreakId;
  title: string;
  emoji: string;
  days: number;
  /** You sent it. */
  mine: boolean;
  start: string | null;
  end: string | null;
  me: { person: AchievementPerson; days: string[] };
  them: { person: AchievementPerson; days: string[] };
  result: 'won' | 'lost' | 'both' | 'tie' | null;
  createdAt: string;
}
/** Who did better: the same count of verified days for both. Pure. */
export function duelResult(
  me: number,
  them: number,
  goal: number,
): NonNullable<StreakDuel['result']> {
  if (me >= goal && them >= goal) return 'both';
  return me === them ? 'tie' : me > them ? 'won' : 'lost';
}

export interface ChallengePeople {
  id: string;
  /** How many people made progress this round, and how many finished. */
  joined: number;
  completed: number;
  people: { person: AchievementPerson; progress: number; pct: number; done: boolean }[];
}

/** Share of the last 30 days with something finished, 0 to 100. Pure. */
export const consistencyScore = (activeDays: number, outOf = 30) =>
  Math.round((Math.min(activeDays, outOf) / Math.max(1, outOf)) * 100);

// ─── moderation ───────────────────────────────────────────────────────────────

export interface AchievementReport {
  /** The reported post or comment. */
  id: string;
  target: 'post' | 'comment';
  person: { name: string; avatarUrl: string | null; detail: string };
  text: string;
  reports: {
    reason: (typeof ACHIEVEMENT_REPORT_REASONS)[number];
    note: string | null;
    at: string;
  }[];
  hidden: boolean;
  at: string;
}
export const DecideAchievementReportSchema = z
  .object({
    target: z.enum(['post', 'comment']),
    action: z.enum(['hide', 'keep', 'restore']),
    note: z.string().trim().max(200).optional(),
  })
  .strict();
