/**
 * Rankings (docs/rankings.md): one page with the boards of every section, a card on top of each
 * section, other people's growth, weekly leagues and the challenge of the day. Kunal, 30 December 2026.
 *
 * On the Network strangers see the name and avatar a person plays under; the real name goes to
 * connections, or to everybody once the person switched that on.
 */
import { z } from 'zod';
import type { PlayerAvatar } from './games-match.js';

export const RANKING_BOARDS = ['overall', 'games', 'brain', 'streaks', 'learning'] as const;
export type RankingBoardId = (typeof RANKING_BOARDS)[number];
export const RankingBoardIdSchema = z.enum(RANKING_BOARDS);

export const RANKING_PERIODS = ['day', 'week', 'month', 'all'] as const;
export type RankingPeriod = (typeof RANKING_PERIODS)[number];
export const RANKING_CIRCLES = ['everyone', 'connections', 'country'] as const;
export type RankingCircle = (typeof RANKING_CIRCLES)[number];

export interface RankingBoardInfo {
  id: RankingBoardId;
  title: string;
  emoji: string;
  /** What the score counts. */
  unit: string;
  /** How it is counted, in one sentence. */
  how: string;
  colors: [string, string];
  periods: readonly RankingPeriod[];
}
export const RANKING_INFO: Record<RankingBoardId, RankingBoardInfo> = {
  overall: {
    id: 'overall',
    title: 'Overall',
    emoji: '🏆',
    unit: 'points',
    how: 'All points earned in SampConnect: games, Brain Arena, streaks, learning and more.',
    colors: ['#7C3AED', '#DB2777'],
    periods: RANKING_PERIODS,
  },
  games: {
    id: 'games',
    title: 'Games',
    emoji: '🎮',
    unit: 'points',
    how: 'Points from finished games, checked by the server.',
    colors: ['#4F46E5', '#0EA5E9'],
    periods: RANKING_PERIODS,
  },
  brain: {
    id: 'brain',
    title: 'Brain Arena',
    emoji: '🧠',
    unit: 'points',
    how: 'Points from finished Brain Arena rounds. For one game: the best score.',
    colors: ['#0F766E', '#22C55E'],
    periods: RANKING_PERIODS,
  },
  streaks: {
    id: 'streaks',
    title: 'Streaks',
    emoji: '🔥',
    unit: 'days',
    how: 'Days in a row with something done, as the streak stands today.',
    colors: ['#EA580C', '#F59E0B'],
    periods: ['all'],
  },
  learning: {
    id: 'learning',
    title: 'Learning',
    emoji: '🌍',
    unit: 'right answers',
    how: 'Right answers in the daily and weekly challenges of the Learning Hub.',
    colors: ['#0284C7', '#059669'],
    periods: ['month', 'all'],
  },
};
/** The period a board really shows: what was asked for, or the nearest one it has. */
export function rankingPeriod(board: RankingBoardId, wanted: RankingPeriod): RankingPeriod {
  const has = RANKING_INFO[board].periods;
  return has.includes(wanted) ? wanted : has[0]!;
}

const flag = z.preprocess((v) => v === true || v === 'true' || v === '1', z.boolean());
export const RankingQuerySchema = z.object({
  board: RankingBoardIdSchema.default('overall'),
  period: z.enum(RANKING_PERIODS).default('week'),
  circle: z.enum(RANKING_CIRCLES).default('everyone'),
  /** One game, of the Games or the Brain Arena board. */
  game: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .optional(),
  /** One Brain Arena category. */
  skill: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .optional(),
  /** Overall only: who earned the most more than the week before. */
  improved: flag.optional().default(false),
  limit: z.coerce.number().int().min(3).max(100).default(25),
});
export type RankingQuery = z.input<typeof RankingQuerySchema>;

/** Somebody on a board. */
export interface RankedPerson {
  /** Their account id when you know them; else an id that only means this person to you. */
  id: string;
  /** You know them (or they show their name): the id opens their profile. */
  known: boolean;
  me: boolean;
  name: string;
  /** A photo, only for people you know and those who show theirs. */
  avatarUrl: string | null;
  /** The player avatar of everybody else. */
  avatar: PlayerAvatar | null;
  level: number;
  tier: { title: string; emoji: string; color: string } | null;
  streak: number;
  badges: { title: string; emoji: string; color: string }[];
}
export interface RankingRow extends RankedPerson {
  rank: number;
  score: number;
}
export interface RankingBoard {
  board: RankingBoardId;
  period: RankingPeriod;
  circle: RankingCircle;
  improved: boolean;
  rows: RankingRow[];
  me: RankingRow | null;
  /** The people right above and below you, when you are not among `rows`. */
  around: RankingRow[];
  /** How far the next place is. Null at the top or without a score. */
  next: { rank: number; gap: number } | null;
  /** Among the best … percent; only said in the upper half. */
  percent: number | null;
  /** You took yourself off the boards. */
  hidden: boolean;
  /** Your country, for the country board; null when we don't know it. */
  country: string | null;
}

/** The card on top of a section. */
export interface RankingCard {
  board: RankingBoardId;
  period: RankingPeriod;
  me: { rank: number; score: number } | null;
  next: RankingBoard['next'];
  percent: number | null;
  top: RankingRow[];
}

export const RANKING_LEAGUES = [
  { id: 'bronze', title: 'Bronze', emoji: '🥉', color: '#B45309' },
  { id: 'silver', title: 'Silver', emoji: '🥈', color: '#64748B' },
  { id: 'gold', title: 'Gold', emoji: '🥇', color: '#CA8A04' },
  { id: 'platinum', title: 'Platinum', emoji: '💠', color: '#0891B2' },
  { id: 'diamond', title: 'Diamond', emoji: '💎', color: '#7C3AED' },
] as const;
/** People in one league group, and how many of them move up on Monday. */
export const LEAGUE_SIZE = 25;
export const LEAGUE_UP = 7;

export interface RankingLeague {
  /** Monday of this week. */
  week: string;
  endsAt: string;
  /** Index in `RANKING_LEAGUES`. */
  tier: number;
  rows: RankingRow[];
  me: RankingRow | null;
  /** What last week brought: moved up or stayed. Nobody moves down for playing less. */
  last: { rank: number; up: boolean } | null;
}

/** The league after a week: the best move up, a new season starts one league lower for everybody. */
export function nextTier(tier: number, rank: number, score: number, newSeason: boolean): number {
  const up = score > 0 && rank <= LEAGUE_UP ? tier + 1 : tier;
  return Math.max(0, Math.min(RANKING_LEAGUES.length - 1, newSeason ? up - 1 : up));
}
/** Leagues have a season per quarter. */
export const seasonOf = (week: string): string =>
  `${week.slice(0, 4)}-Q${Math.floor((Number(week.slice(5, 7)) - 1) / 3) + 1}`;

/** One game a day, the same round for everybody. */
export interface RankingDaily {
  day: string;
  game: string;
  title: string;
  emoji: string;
  /** You finished it. */
  done: boolean;
  rows: RankingRow[];
  me: RankingRow | null;
  /** Connections who finished it today. */
  friends: RankedPerson[];
  friendCount: number;
}
/** The game of a day: takes turns through the list. */
export function dailyPick<T>(day: string, list: readonly T[]): T | null {
  if (!list.length) return null;
  return list[Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000) % list.length]!;
}

export interface RankingHome {
  boards: RankingBoardId[];
  leagues: boolean;
  daily: boolean;
  countries: boolean;
  /** One of the boards goes over everybody, not only over connections. */
  everyone: boolean;
  /** People played today that you are connected to. */
  playedToday: { count: number; people: RankedPerson[] };
  prefs: RankingPrefs;
  /** The name others see you under, and whether you chose it. */
  playsAs: { name: string; chosen: boolean };
  /** On the Network strangers see player names; inside a company everybody has their own. */
  masked: boolean;
}

export const RankingPrefsSchema = z
  .object({
    /** I am on the boards. */
    show: z.boolean(),
    /** Everybody sees my real name and photo there. */
    realName: z.boolean(),
    /** I am on the board of my country. */
    country: z.boolean(),
  })
  .strict();
export type RankingPrefs = z.infer<typeof RankingPrefsSchema>;
export const SetRankingPrefsSchema = RankingPrefsSchema.partial().strict();

/** Somebody's growth. */
export interface RankingGrowth {
  person: RankedPerson;
  longest: number;
  /** This week's place on each board they are on. */
  places: { board: RankingBoardId; rank: number; score: number }[];
  /** Points per week, oldest first; yours beside them. */
  weeks: { week: string; points: number; mine: number }[];
  following: boolean;
  /** You cheered them this week; how many did. */
  cheered: boolean;
  cheers: number;
  /** Connections can be challenged to a game. */
  mayChallenge: boolean;
}
export const RankingFollowSchema = z.object({ on: z.boolean() }).strict();

/** People whose growth you follow, and how you do against them this week. */
export interface RankingFollowed {
  people: (RankedPerson & { points: number; change: number })[];
  mine: number;
}
export const MAX_RANKING_FOLLOWS = 50;

/** What the Console switched off (docs/rankings.md → Switches). */
export const RANKING_SWITCHES = [...RANKING_BOARDS, 'country', 'leagues', 'daily'] as const;
export type RankingSwitch = (typeof RANKING_SWITCHES)[number];
export const RankingSwitchSchema = z.enum(RANKING_SWITCHES);
export const RANKING_SWITCH_LABELS: Record<RankingSwitch, string> = {
  overall: 'Overall ranking',
  games: 'Games ranking',
  brain: 'Brain Arena ranking',
  streaks: 'Streaks ranking',
  learning: 'Learning ranking',
  country: 'Country rankings',
  leagues: 'Weekly leagues',
  daily: 'Challenge of the day',
};
