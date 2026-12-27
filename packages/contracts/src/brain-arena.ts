/**
 * Brain & Skills Arena (docs/brain-arena.md): a main section of its own, separate from the Games
 * hub, for practice and intelligence games (typing, maths, geography, memory, logic…).
 *
 * Every arena game is a plain single-player rules object (`SoloRules`, games-solo.ts) so it is
 * played on the device and scored by the server through the Games solo pipeline: the server
 * replays the action log with the same pure rules (`replaySolo`) before anything is recorded or
 * paid into the one rewards wallet. Nothing runs on the server while people play.
 *
 * Arena games are NOT in `HUB_GAMES` (the Games hub never lists them). They live in
 * `BRAIN_GAMES` (brain-registry.ts), which each arena thread extends with one line.
 */
import type { HubGame } from './games-hub.js';
import type { SoloRules } from './games-solo.js';

/** The arena categories (Kunal's briefs, 2026-12-18 and 2026-12-27), each with its own look. */
export const BRAIN_CATEGORIES = [
  {
    id: 'iq',
    title: 'Intelligence & IQ Challenges',
    short: 'Intelligence',
    emoji: '🧠',
    tagline: 'Reasoning puzzles that stretch how you think',
    colors: ['#6D28D9', '#DB2777'],
    pattern: 'neurons',
  },
  {
    id: 'training',
    title: 'Brain Training',
    short: 'Brain training',
    emoji: '🏋️',
    tagline: 'Short daily workouts for a sharper mind',
    colors: ['#0EA5E9', '#22C55E'],
    pattern: 'pulse',
  },
  {
    id: 'math',
    title: 'Mathematics & Calculation',
    short: 'Maths',
    emoji: '➗',
    tagline: 'Mental maths, speed rounds and number puzzles',
    colors: ['#F59E0B', '#EA580C'],
    pattern: 'grid',
  },
  {
    id: 'typing',
    title: 'Typing Speed & Accuracy',
    short: 'Typing',
    emoji: '⌨️',
    tagline: 'Timed tests, live keyboard and real WPM',
    colors: ['#0F766E', '#2563EB'],
    pattern: 'keys',
  },
  {
    id: 'geography',
    title: 'Geography & Country Guessing',
    short: 'Geography',
    emoji: '🌍',
    tagline: 'Outlines, capitals, maps and landmarks',
    colors: ['#059669', '#0284C7'],
    pattern: 'contours',
  },
  {
    id: 'flags',
    title: 'Flags & World Knowledge',
    short: 'Flags',
    emoji: '🚩',
    tagline: 'Every national flag, matched and timed',
    colors: ['#DC2626', '#1D4ED8'],
    pattern: 'stripes',
  },
  {
    id: 'logos',
    title: 'Logos & Brands',
    short: 'Logos',
    emoji: '🏷️',
    tagline: 'Name the company behind the logo',
    colors: ['#0F172A', '#F59E0B'],
    pattern: 'dots',
  },
  {
    id: 'memory',
    title: 'Memory & Concentration',
    short: 'Memory',
    emoji: '🃏',
    tagline: 'Numbers, sequences, pictures and positions',
    colors: ['#7C3AED', '#4F46E5'],
    pattern: 'cards',
  },
  {
    id: 'attention',
    title: 'Attention & Observation',
    short: 'Attention',
    emoji: '🔎',
    tagline: 'Spot it, count it, find it, fast',
    colors: ['#0891B2', '#14B8A6'],
    pattern: 'radar',
  },
  {
    id: 'logic',
    title: 'Logical Reasoning',
    short: 'Logic',
    emoji: '🧩',
    tagline: 'Sequences, rules and deductions',
    colors: ['#334155', '#6366F1'],
    pattern: 'circuit',
  },
  {
    id: 'tricky',
    title: 'Tricky Questions & Mind Games',
    short: 'Tricky',
    emoji: '🎭',
    tagline: 'Riddles and teasers that reward a second look',
    colors: ['#BE185D', '#F97316'],
    pattern: 'spiral',
  },
  {
    id: 'language',
    title: 'Language & Vocabulary',
    short: 'Language',
    emoji: '🔤',
    tagline: 'Words, spelling, grammar and meaning',
    colors: ['#9333EA', '#0EA5E9'],
    pattern: 'letters',
  },
  {
    id: 'knowledge',
    title: 'General Knowledge & Trivia',
    short: 'Knowledge',
    emoji: '📚',
    tagline: 'Science, history, technology and business',
    colors: ['#B45309', '#65A30D'],
    pattern: 'dots',
  },
  {
    id: 'reaction',
    title: 'Reaction & Reflex Training',
    short: 'Reaction',
    emoji: '⚡',
    tagline: 'Fast hands, calm focus',
    colors: ['#E11D48', '#FACC15'],
    pattern: 'bolts',
  },
  {
    id: 'daily',
    title: 'Daily Practice',
    short: 'Daily',
    emoji: '📅',
    tagline: 'Today’s plan, streaks and your progress',
    colors: ['#16A34A', '#0D9488'],
    pattern: 'sun',
  },
  {
    id: 'battles',
    title: 'Multiplayer Brain Battles',
    short: 'Battles',
    emoji: '⚔️',
    tagline: 'Challenge friends to live skill duels',
    colors: ['#1E1B4B', '#C026D3'],
    pattern: 'versus',
  },
] as const;
export type BrainCategoryId = (typeof BRAIN_CATEGORIES)[number]['id'];
export type BrainCategory = (typeof BRAIN_CATEGORIES)[number];
export const BRAIN_CATEGORY_BY_ID = Object.fromEntries(
  BRAIN_CATEGORIES.map((c) => [c.id, c]),
) as Record<BrainCategoryId, BrainCategory>;
export const isBrainCategory = (v: unknown): v is BrainCategoryId =>
  typeof v === 'string' && v in BRAIN_CATEGORY_BY_ID;

/**
 * One arena game. The Games hub fields keep their meaning (modes ['solo'], `solo` = rules id,
 * `variants` = ways to play, rules id `<solo>/<variant>`), plus where it sits in the arena.
 * Ids start with `brain-`.
 */
export type BrainGame = HubGame & {
  arena: BrainCategoryId;
  /** What it practises, shown on the card ("Speed", "Accuracy", "Mental arithmetic"). */
  skills: string[];
  /** Also listed in these categories (Target Maker is maths and intelligence). */
  also?: BrainCategoryId[];
  /**
   * Free-form ways to play (Typing: `en-words-60`). When set, a variant is accepted when it
   * matches this pattern (anchored) instead of being one of `variants`.
   */
  variantPattern?: string;
  /** Default variant when none is given (with `variantPattern`). */
  defaultVariant?: string;
};

/** Arena rules: Games solo rules, plus optional numbers for the result screen and history. */
export type BrainRules<S = any> = SoloRules<S> & {
  /** Named numbers for the result screen and the stored score row (wpm, accuracy…). */
  stats?(s: S): Record<string, number>;
};

export const isBrainGameId = (id: string): boolean => id.startsWith('brain-');

/** Does a variant fit the game (fixed list or pattern)? */
export function brainVariantOk(game: BrainGame, variant: string): boolean {
  if (game.variantPattern) return new RegExp(`^(?:${game.variantPattern})$`).test(variant);
  return !!game.variants?.some((v) => v.id === variant);
}

// ---------------------------------------------------------------- API shapes (/v1/brain/...)

/** One game's numbers for the person (from their verified score rows). */
export interface BrainGameStats {
  game: string;
  played: number;
  completed: number;
  best: number;
  bestSummary: string | null;
  /** Average accuracy 0-100 over the last 20 games that report it. */
  accuracy: number | null;
  points: number;
  lastPlayed: string | null;
  /** Best stats per variant (Typing: per mode and length). */
  bestByVariant: Record<string, { score: number; summary: string; stats: Record<string, number> }>;
}
export interface BrainRecentRun {
  sessionId: string;
  game: string;
  variant: string | null;
  difficulty: string | null;
  score: number;
  won: boolean;
  points: number;
  summary: string;
  stats: Record<string, number>;
  at: string;
}
export interface BrainOverview {
  /** Games available in this workspace (owner can switch games off in Game settings). */
  enabled: boolean;
  /** Arena games the workspace owner switched off. */
  disabledGames: string[];
  games: Record<string, BrainGameStats>;
  /** Totals per arena category. */
  categories: Record<string, { played: number; points: number; best: number | null }>;
  recent: BrainRecentRun[];
  totals: { played: number; points: number; days: number; streak: number };
  /** Content packs the workspace published (Company Quiz / Company Typing Test). */
  packs: BrainPackInfo[];
}
export interface BrainPackInfo {
  id: string;
  version: number;
  kind: 'quiz' | 'typing';
  title: string;
  description: string;
  items: number;
  secs: number;
}
export interface BrainBoardRow {
  rank: number;
  userId: string;
  name: string;
  avatarUrl: string | null;
  score: number;
  summary: string;
  difficulty: string | null;
  at: string;
  me: boolean;
}
export interface BrainBoard {
  game: string;
  variant: string | null;
  period: 'week' | 'month' | 'all';
  rows: BrainBoardRow[];
  /** Your own place when you're outside the rows shown. */
  mine: BrainBoardRow | null;
}
export interface BrainHistoryPoint {
  at: string;
  score: number;
  stats: Record<string, number>;
  difficulty: string | null;
  variant: string | null;
}
