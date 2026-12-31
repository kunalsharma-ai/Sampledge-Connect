/**
 * Ranks (docs/player-ranks.md): ten for Games and ten for Brain Arena, from checked results only.
 * SampCoins play no part in either: a rank can't be bought, and a rank pays nothing by itself.
 *
 * Games rating: the best Elo rating among the games with enough rated matches.
 * Brain rating: 0-1000, moved by every checked run towards what that run was worth.
 */
import { z } from 'zod';
import { scoreRun, type BrainRun } from './brain-performance.js';
import type { Difficulty } from './games-solo.js';

export const RANK_SYSTEMS = ['games', 'brain'] as const;
export type RankSystem = (typeof RANK_SYSTEMS)[number];
export const RANK_SYSTEM_TITLE: Record<RankSystem, string> = {
  games: 'Games rank',
  brain: 'Brain Arena rank',
};
export const RANK_COUNT = 10;

export const RankStepSchema = z
  .object({
    title: z.string().trim().min(1).max(30),
    /** The rating it starts at. */
    from: z.number().int().min(0).max(5000),
    /** Which of the ten emblems it wears (1-10). */
    art: z.number().int().min(1).max(RANK_COUNT),
  })
  .strict();
export type RankStep = z.infer<typeof RankStepSchema>;

const ladder = z
  .array(RankStepSchema)
  .length(RANK_COUNT)
  .superRefine((l, ctx) => {
    if (l[0] && l[0].from !== 0)
      ctx.addIssue({ code: 'custom', path: [0, 'from'], message: 'The first rank starts at 0' });
    l.slice(1).forEach((r, i) => {
      if (r.from <= l[i]!.from)
        ctx.addIssue({
          code: 'custom',
          path: [i + 1, 'from'],
          message: `${r.title} must start above ${l[i]!.title}`,
        });
    });
    if (new Set(l.map((r) => r.title.toLowerCase())).size !== l.length)
      ctx.addIssue({ code: 'custom', message: 'Two ranks have the same name' });
  });
export const RankRulesSchema = z
  .object({
    games: ladder,
    brain: ladder.refine((l) => (l.at(-1)?.from ?? 0) <= 1000, 'A Brain rating ends at 1,000'),
    /** Rated matches in one game before its rating counts for the Games rank. */
    placement: z.number().int().min(1).max(20),
  })
  .strict();
export type RankRules = z.infer<typeof RankRulesSchema>;

const steps = (titles: string[], from: number[]): RankStep[] =>
  titles.map((title, i) => ({ title, from: from[i]!, art: i + 1 }));
export const DEFAULT_RANK_RULES: RankRules = {
  games: steps(
    [
      'Rookie',
      'Challenger',
      'Contender',
      'Fighter',
      'Elite Player',
      'Champion',
      'Master',
      'Grand Champion',
      'Legend',
      'Apex Legend',
    ],
    [0, 1050, 1100, 1160, 1230, 1310, 1400, 1500, 1620, 1750],
  ),
  brain: steps(
    [
      'Mind Rookie',
      'Puzzle Explorer',
      'Logic Strategist',
      'Brain Challenger',
      'Cognitive Master',
      'Mind Architect',
      'Grand Intellect',
      'Brain Legend',
      'Supreme Thinker',
      'Eternal Genius',
    ],
    [0, 100, 200, 300, 400, 500, 600, 700, 800, 900],
  ),
  placement: 3,
};

/** The rank (1-10) a rating is worth. */
export function rankAt(ladder: readonly RankStep[], rating: number): number {
  let n = 1;
  ladder.forEach((r, i) => {
    if (rating >= r.from) n = i + 1;
  });
  return n;
}

export interface RankProgress {
  rank: number;
  next: number | null;
  /** 0-1 of the way to the next rank. */
  progress: number;
  /** Rating still missing. */
  left: number;
}
export function rankProgress(ladder: readonly RankStep[], rating: number): RankProgress {
  const rank = rankAt(ladder, rating);
  const here = ladder[rank - 1]!;
  const up = ladder[rank];
  if (!up) return { rank, next: null, progress: 1, left: 0 };
  return {
    rank,
    next: rank + 1,
    progress: Math.min(1, Math.max(0, (rating - here.from) / (up.from - here.from))),
    left: Math.max(0, Math.ceil(up.from - rating)),
  };
}

// ─── Games ───────────────────────────────────────────────────────────────────

/** Beating the same friend again and again ends here: the higher ranks need more rivals. */
export const rankForRivals = (rivals: number): number => Math.min(RANK_COUNT, 2 + rivals);

export interface GameRatingLine {
  game: string;
  rating: number;
  /** Rated matches in this game. */
  games: number;
}
/** The game that carries somebody's Games rank: the best one with enough rated matches. */
export function bestRated(rows: readonly GameRatingLine[], placement: number) {
  return rows
    .filter((r) => r.games >= placement)
    .reduce<GameRatingLine | null>((b, r) => (!b || r.rating > b.rating ? r : b), null);
}

// ─── Brain Arena ─────────────────────────────────────────────────────────────

/** The most a perfect run on a level is worth, so easy rounds never make a high rank. */
export const BRAIN_RATING_TOP: Record<Difficulty, number> = {
  beginner: 180,
  easy: 300,
  medium: 500,
  hard: 750,
  expert: 900,
  impossible: 1000,
};
/** One run never takes more than this. */
export const BRAIN_RATING_MAX_LOSS = 12;
/** Different games open the higher part: 1 game up to 300, 11 games up to 1,000. */
export const brainRatingRoom = (games: number): number =>
  games <= 0 ? 0 : Math.min(1000, 300 + 70 * (games - 1));

export interface BrainRating {
  value: number;
  runs: number;
  /** Different arena games played. */
  games: string[];
  /** `at` of the last run counted (ms). */
  upTo: number;
}
export const EMPTY_BRAIN_RATING: BrainRating = { value: 0, runs: 0, games: [], upTo: 0 };

/** What a run was worth on its level, 0-1000. A run that was left is worth nothing. */
export function brainRunWorth(r: BrainRun, left = false): number {
  if (left) return 0;
  const x = scoreRun(r);
  return (x.score / x.ceiling) * BRAIN_RATING_TOP[r.difficulty];
}

/**
 * One checked run. Better than your rating: it goes up by a part of the difference. Worse: it
 * goes down, but only on a level that could have held your rating, so a relaxed easy round costs
 * nothing, and a try on a level far above you costs less.
 */
export function rateBrainRun(s: BrainRating, r: BrainRun, left = false): BrainRating {
  const at = typeof r.at === 'string' ? Date.parse(r.at) : r.at.getTime();
  const id = r.game.split('/')[0]!;
  const games = left || s.games.includes(id) ? s.games : [...s.games, id];
  const top = BRAIN_RATING_TOP[r.difficulty];
  const worth = brainRunWorth(r, left);
  const weight = left ? 1 : scoreRun(r).weight;
  const k = (s.runs < 20 ? 0.12 : 0.06) * weight;
  let value = s.value;
  if (worth > value)
    // Room only holds back what is gained; it never takes a rating away.
    value = Math.max(value, Math.min(brainRatingRoom(games.length), value + k * (worth - value)));
  else if (top >= value)
    value -= Math.min(BRAIN_RATING_MAX_LOSS, k * (value - worth) * Math.min(1, value / top));
  return {
    value: Math.round(Math.max(0, value) * 10) / 10,
    runs: s.runs + 1,
    games,
    upTo: Math.max(s.upTo, at),
  };
}

// ─── what people see ─────────────────────────────────────────────────────────

export interface MyRank extends RankProgress {
  rating: number;
  /** The highest rank ever reached, and when. */
  best: number;
  bestAt: string | null;
  /** In plain words, what holds the next rank back besides rating (null: nothing). */
  need: string | null;
}
/** GET /v1/games/my-ranks */
export interface MyRanks {
  games: MyRank & {
    /** Rated matches in all games. */
    matches: number;
    rivals: number;
    /** The game it comes from; null until one has enough rated matches. */
    game: string | null;
    /** Until then: the game that is nearest, and its rated matches so far. */
    towards?: { game: string; done: number } | null;
  };
  brain: MyRank & { runs: number; different: number };
  rules: RankRules;
}
