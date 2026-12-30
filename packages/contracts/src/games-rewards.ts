import { z } from 'zod';
import type { HubCategory, HubMode } from './games-hub.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';
import { HUB_GAMES, HUB_GAME_BY_ID } from './games-hub.js';

/**
 * Game rewards (docs/games-hub.md → Rewards): SampCoins for every game by level and by how well it
 * was played. One rewards system: what a finished game earns
 * here is what lands in the rewards wallet (category "game") and on the games leaderboards.
 * Console admins change the numbers (Console → Game rewards) without code; a change applies
 * from its effective date and never touches points already earned.
 */

export const REWARD_DIFFICULTIES = DIFFICULTIES;
export type RewardDifficulty = Difficulty;

const points = z.number().int().min(0).max(1000);
const percent = z.number().int().min(100).max(300);
const perLevel = <T extends z.ZodType>(x: T) =>
  z.object({ beginner: x, easy: x, medium: x, hard: x, expert: x, impossible: x });
export type PerDifficulty = Record<Difficulty, number>;
const PerDifficultySeconds = perLevel(z.number().int().min(10).max(86_400).nullable());

/** The rule for every game: SampCoins = level × how well it was played. */
export const GameRewardRuleSchema = z.object({
  enabled: z.boolean(),
  /** SampCoins for completing (solo) or winning (versus) at each level. */
  base: perLevel(points),
  /** What a win that only just passed pays, as a percent of the level. */
  minPct: z.number().int().min(0).max(100),
  /** What a perfect win pays, as a percent of the level. */
  maxPct: perLevel(percent),
  /** Share of "how well" that comes from time (the rest from accuracy), 0-100. */
  timeSharePct: z.number().int().min(0).max(100),
  /** The pass mark: a win with fewer right answers than this (percent) pays nothing. */
  minAccuracyPct: z.number().int().min(0).max(100),
  /** SampCoins for each player of a draw, as a percent of the level (0 = none). A loss never pays. */
  partialPct: z.number().int().min(0).max(100),
  /** Extra for a win against people, as a percent of the level. */
  winBonusPct: z.number().int().min(0).max(200),
});
/** A game's own changes to that rule. */
export const GameOwnRuleSchema = z.object({
  enabled: z.boolean(),
  /** Of what the levels pay, as a percent: 100 = the same as every game. */
  sharePct: z.number().int().min(0).max(300),
  /** Its own clock for the time part (null = no clock on that level; absent = the usual length). */
  timeLimitSec: PerDifficultySeconds.optional(),
});
export type GameOwnRule = z.infer<typeof GameOwnRuleSchema>;
/** The rule of one game, everything filled in. */
export type GameRewardRule = z.infer<typeof GameRewardRuleSchema> & {
  timeLimitSec: Record<Difficulty, number | null>;
};

export const GameRewardEventSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9-]+$/),
  title: z.string().trim().min(1).max(80),
  /** Multiplies the whole reward while it runs, 100 = ×1 (max ×3). */
  multiplierPct: z.number().int().min(100).max(300),
  from: z.string().datetime(),
  to: z.string().datetime(),
  /** Only these games (empty = every game). */
  games: z.array(z.string().max(40)).max(60),
  enabled: z.boolean(),
});
export type GameRewardEvent = z.infer<typeof GameRewardEventSchema>;

export const GameRewardConfigSchema = z
  .object({
    /** The rule for every game. */
    defaults: GameRewardRuleSchema,
    /** Games that differ from it. */
    games: z.record(z.string().max(40), GameOwnRuleSchema),
    /** Most SampCoins from Games and Brain Arena together in a day and in a week (from Monday). */
    dailyCap: z.number().int().min(10).max(100_000),
    weeklyCap: z.number().int().min(10).max(500_000),
    /** Paid wins in 24 hours on the same level of the same game: in full, then half, then none. */
    fullWins: z.number().int().min(1).max(100),
    halfWins: z.number().int().min(0).max(100),
    /** Paid matches in 24 hours between the same players. */
    groupMatches: z.number().int().min(1).max(100),
    events: z.array(GameRewardEventSchema).max(50),
  })
  .superRefine((c, ctx) => {
    for (const id of Object.keys(c.games))
      if (!HUB_GAME_BY_ID[id])
        ctx.addIssue({ code: 'custom', path: ['games', id], message: `Unknown game ${id}` });
    for (const e of c.events) {
      if (Date.parse(e.to) <= Date.parse(e.from))
        ctx.addIssue({
          code: 'custom',
          path: ['events'],
          message: `${e.title}: ends before it starts`,
        });
      for (const g of e.games)
        if (!HUB_GAME_BY_ID[g])
          ctx.addIssue({ code: 'custom', path: ['events'], message: `Unknown game ${g}` });
    }
    if (c.weeklyCap < c.dailyCap)
      ctx.addIssue({
        code: 'custom',
        path: ['weeklyCap'],
        message: 'The limit for a week must be at least the limit for a day',
      });
    const r = c.defaults;
    const rises = (of: (d: Difficulty) => number) =>
      DIFFICULTIES.every((d, i) => i === 0 || of(d) >= of(DIFFICULTIES[i - 1]!));
    if (!rises((d) => r.base[d]) || !rises((d) => r.base[d] * r.maxPct[d]))
      ctx.addIssue({
        code: 'custom',
        path: ['defaults'],
        message: 'A harder level must not pay less than an easier one',
      });
  });
export type GameRewardConfig = z.infer<typeof GameRewardConfigSchema>;

/** PUT /v1/platform/game-rewards: a new version, effective now or later. */
export const SetGameRewardConfigSchema = z.object({
  config: GameRewardConfigSchema,
  /** When the new numbers start (default now; at most a year ahead). */
  effectiveFrom: z.string().datetime().optional(),
  note: z.string().trim().max(200).optional(),
});
export type SetGameRewardConfig = z.input<typeof SetGameRewardConfigSchema>;

export interface GameRewardVersion {
  id: string;
  config: GameRewardConfig;
  effectiveFrom: string;
  createdAt: string;
  createdBy: string | null;
  createdByName: string | null;
  note: string | null;
}
export interface GameRewardConfigView {
  /** The version in force now. */
  current: GameRewardVersion;
  /** Scheduled versions (later effective dates). */
  upcoming: GameRewardVersion[];
  /** Earlier versions, newest first (last 20). */
  history: GameRewardVersion[];
  /** Points paid out by game in the last 30 days (game, difficulty, count, points). */
  report: GameRewardReportRow[];
}
export interface GameRewardReportRow {
  game: string;
  difficulty: Difficulty | null;
  games: number;
  points: number;
}

/** Kunal's table of 2026-12-30 (Easy 5 to Impossible 80); Beginner is Claude's. */
export const DEFAULT_GAME_REWARD_RULE: z.infer<typeof GameRewardRuleSchema> = {
  enabled: true,
  base: { beginner: 3, easy: 5, medium: 12, hard: 25, expert: 45, impossible: 80 },
  minPct: 50,
  maxPct: { beginner: 100, easy: 100, medium: 120, hard: 140, expert: 150, impossible: 150 },
  timeSharePct: 40,
  minAccuracyPct: 40,
  partialPct: 20,
  winBonusPct: 25,
};

/** Rough minutes of a game ("10 min", "45 s", "20+ min") → seconds. */
function typicalSeconds(minutes: string): number | null {
  const m = /(\d+)\s*(s|min)/.exec(minutes);
  if (!m) return null;
  return Number(m[1]) * (m[2] === 's' ? 1 : 60);
}

const NO_CLOCK: GameRewardRule['timeLimitSec'] = {
  beginner: null,
  easy: null,
  medium: null,
  hard: null,
  expert: null,
  impossible: null,
};
/**
 * Games that last as long as they last (surviving, a fixed round, points to collect): being quicker is
 * no better play there, so they have no clock.
 */
const OWN_LENGTH: ReadonlySet<HubCategory> = new Set([
  'adventure',
  'sports',
  'style',
  'arcade',
  'arcade3d',
]);
const FIXED_ROUND = new Set([
  'rapidfire',
  'quickmath',
  'reaction',
  'oddone',
  'sequence',
  'merge',
  'blockfit',
  'blockdrop',
]);
/**
 * The clock of a single-player game, from its usual length: beginner 2.5×, easy twice as long,
 * medium 1.5×, hard as listed, expert 0.8×, impossible 0.6×.
 */
export function usualClock(gameId: string): GameRewardRule['timeLimitSec'] {
  const g = HUB_GAME_BY_ID[gameId];
  const paced = g?.solo && !OWN_LENGTH.has(g.category) && !FIXED_ROUND.has(gameId);
  const t = paced ? typicalSeconds(g.minutes) : null;
  const at = (x: number) => Math.max(10, Math.round(t! * x));
  return t
    ? {
        beginner: at(2.5),
        easy: at(2),
        medium: at(1.5),
        hard: at(1),
        expert: at(0.8),
        impossible: at(0.6),
      }
    : NO_CLOCK;
}

export const DEFAULT_GAME_REWARD_CONFIG: GameRewardConfig = {
  defaults: DEFAULT_GAME_REWARD_RULE,
  games: {},
  dailyCap: 250,
  weeklyCap: 1200,
  fullWins: 3,
  halfWins: 3,
  groupMatches: 3,
  events: [],
};

/**
 * A saved version as this server reads it. Versions from before the rebuild of 2026-12-30 had other
 * numbers per game (a win paid up to three times as much, whatever the play): the new table takes
 * their place, and the games that were switched off and the events stay.
 */
export function readGameRewardConfig(saved: unknown): GameRewardConfig {
  const ok = GameRewardConfigSchema.safeParse(saved);
  if (ok.success) return ok.data;
  const s = (saved ?? {}) as {
    games?: Record<string, { enabled?: boolean }>;
    events?: unknown[];
  };
  return {
    ...DEFAULT_GAME_REWARD_CONFIG,
    games: Object.fromEntries(
      Object.entries(s.games ?? {})
        .filter(([id, r]) => HUB_GAME_BY_ID[id] && r?.enabled === false)
        .map(([id]) => [id, { enabled: false, sharePct: 100 }]),
    ),
    events: (s.events ?? []).flatMap((e) => {
      const x = GameRewardEventSchema.safeParse(e);
      return x.success && x.data.games.every((g) => HUB_GAME_BY_ID[g]) ? [x.data] : [];
    }),
  };
}

export function ruleFor(config: GameRewardConfig, gameId: string): GameRewardRule {
  const own = config.games[gameId];
  const r = config.defaults;
  const share = own?.sharePct ?? 100;
  return {
    ...r,
    enabled: r.enabled && own?.enabled !== false,
    base:
      share === 100
        ? r.base
        : (Object.fromEntries(
            DIFFICULTIES.map((d) => [d, Math.round((r.base[d] * share) / 100)]),
          ) as PerDifficulty),
    timeLimitSec: own?.timeLimitSec ?? usualClock(gameId),
  };
}

/** Percent of the reward that is still paid after `paid` paid wins on the same level in 24 hours. */
export const repeatPct = (c: Pick<GameRewardConfig, 'fullWins' | 'halfWins'>, paid: number) =>
  paid < c.fullWins ? 100 : paid < c.fullWins + c.halfWins ? 50 : 0;

/** The difficulty a game is rewarded at (rooms and games without levels count as medium). */
export function rewardDifficulty(d: Difficulty | null | undefined): RewardDifficulty {
  return d && DIFFICULTIES.includes(d) ? d : 'medium';
}

export interface GameRewardInput {
  game: string;
  mode: HubMode | 'daily';
  difficulty: Difficulty | null;
  /** The game reached its end (not quit). */
  done: boolean;
  won: boolean;
  draw: boolean;
  /** 0-1 when the game knows it (quiz answers right, mistakes…), else null. */
  accuracy: number | null;
  elapsedMs: number;
  /** Multiplayer: players beaten. */
  defeated: number;
  /** Paid results on the same level of the same game in the last 24 hours. */
  paidBefore?: number;
  at: Date;
}
export interface GameRewardBreakdown {
  total: number;
  /** For the level: what a win that only just passed pays. */
  base: number;
  /** On top, for accuracy and for time. */
  accuracy: number;
  time: number;
  /** For winning against people. */
  defeated: number;
  partial: number;
  eventPct: number | null;
  eventTitle: string | null;
  difficulty: RewardDifficulty;
  /** Plain lines that explain it (shown on the result, the transaction and the rules). */
  lines: string[];
}

/**
 * What one finished game earns: the level × how well it was played. Only a win (or a puzzle solved)
 * and a draw pay: a game that was lost, skipped through or left earns nothing, whatever the rules
 * say. Nothing is given for what isn't known: a game without a count of right answers is
 * measured by its clock alone, and one with neither (a match) pays the plain level.
 */
export function computeGameReward(
  config: GameRewardConfig,
  x: GameRewardInput,
): GameRewardBreakdown {
  const rule = ruleFor(config, x.game);
  const d = rewardDifficulty(x.difficulty);
  const none = (why: string) => noGameReward(why, x.difficulty);
  const solo = x.mode === 'solo' || x.mode === 'daily';
  if (!rule.enabled) return none('Rewards are off for this game.');
  if (!x.done) return none('Games left before the end earn no SampCoins.');
  const level = rule.base[d];
  const lines: string[] = [];
  let base = 0;
  let accuracy = 0;
  let time = 0;
  let defeated = 0;
  let partial = 0;
  if (x.won) {
    const people = !solo && x.mode !== 'computer';
    const right = x.accuracy === null ? null : Math.max(0, Math.min(1, x.accuracy));
    if (right !== null && right * 100 < rule.minAccuracyPct)
      return none(
        `No SampCoins: ${Math.round(right * 100)}% right, and this game pays from ${rule.minAccuracyPct}%.`,
      );
    const limit = people ? null : rule.timeLimitSec[d];
    // Half the time or less is the full time part; the whole time or more is none of it.
    const fast =
      limit === null ? null : Math.max(0, Math.min(1, 2 * (1 - x.elapsedMs / 1000 / limit)));
    const known = right !== null || fast !== null;
    const low = known ? Math.min(rule.minPct, 100) : 100;
    base = Math.round((level * low) / 100);
    lines.push(`${base} SC for ${solo ? 'completing' : 'winning'} on ${d}`);
    if (known) {
      const room = Math.round((level * rule.maxPct[d]) / 100) - base;
      const timeShare = fast === null ? 0 : right === null ? 1 : rule.timeSharePct / 100;
      accuracy = Math.round(room * (1 - timeShare) * (right ?? 0));
      time = Math.min(room - accuracy, Math.round(room * timeShare * (fast ?? 0)));
      if (accuracy) lines.push(`${accuracy} for accuracy (${Math.round(right! * 100)}%)`);
      if (time) lines.push(`${time} for beating the ${fmtLimit(limit!)} clock`);
    }
    if (people && x.defeated > 0) {
      defeated = Math.round((level * rule.winBonusPct) / 100);
      if (defeated)
        lines.push(
          `${defeated} for beating ${x.defeated === 1 ? 'a player' : `${x.defeated} players`}`,
        );
    }
  } else if (x.draw) {
    partial = Math.round((level * rule.partialPct) / 100);
    if (partial) lines.push(`${partial} for a draw (${rule.partialPct}% of ${level})`);
    else lines.push('A draw pays no SampCoins at this game.');
  } else
    lines.push(
      solo ? 'No SampCoins: the goal of this game was not reached.' : 'No SampCoins without a win.',
    );
  let total = base + accuracy + time + defeated + partial;
  const again = repeatPct(config, x.paidBefore ?? 0);
  if (total > 0 && again === 0)
    return none(
      `No SampCoins: you were paid ${config.fullWins + config.halfWins} times for this level in 24 hours. Try another level or another game.`,
    );
  if (total > 0 && again < 100) {
    const before = total;
    total = Math.round((total * again) / 100);
    lines.push(
      `Half from the ${ordinal(config.fullWins + 1)} time on this level in 24 hours (−${before - total})`,
    );
  }
  // Bonus events (the best one that applies).
  const ev = config.events
    .filter(
      (e) =>
        e.enabled &&
        Date.parse(e.from) <= x.at.getTime() &&
        x.at.getTime() < Date.parse(e.to) &&
        (!e.games.length || e.games.includes(x.game)),
    )
    .sort((a, b2) => b2.multiplierPct - a.multiplierPct)[0];
  if (ev && total > 0) {
    const before = total;
    total = Math.round((total * ev.multiplierPct) / 100);
    lines.push(
      `${ev.title}: ×${(ev.multiplierPct / 100).toFixed(2).replace(/\.?0+$/, '')} (+${total - before})`,
    );
  }
  return {
    total,
    base,
    accuracy,
    time,
    defeated,
    partial,
    eventPct: ev && total > 0 ? ev.multiplierPct : null,
    eventTitle: ev && total > 0 ? ev.title : null,
    difficulty: d,
    lines,
  };
}

/** A game that pays nothing, with the reason the player reads. */
export const noGameReward = (why: string, difficulty: Difficulty | null): GameRewardBreakdown => ({
  total: 0,
  base: 0,
  accuracy: 0,
  time: 0,
  defeated: 0,
  partial: 0,
  eventPct: null,
  eventTitle: null,
  difficulty: rewardDifficulty(difficulty),
  lines: [why],
});

/** A solo game that ended sooner than this without a win or a right move was not really played. */
export const REAL_PLAY_MS = 20_000;

/**
 * Was it really played? Decides if a game counts for streaks, missions, the mystery box and badges.
 * A win or a draw always does. A loss does unless it is a solo game that was ended at once or with
 * nothing done in it. A game that was left never does. Pure.
 */
export function reallyPlayed(x: {
  outcome: 'win' | 'loss' | 'draw' | 'left';
  mode: HubMode | 'daily';
  score: number;
  elapsedMs: number;
}): boolean {
  if (x.outcome === 'left') return false;
  if (x.outcome !== 'loss') return true;
  if (x.mode === 'two' || x.mode === 'group' || x.mode === 'teams') return true;
  // Losing to a computer opponent has no score, so there the time alone decides.
  return x.elapsedMs >= REAL_PLAY_MS && (x.mode === 'computer' || x.score > 0);
}

const ordinal = (n: number) =>
  `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;

function fmtLimit(s: number) {
  return s >= 120 ? `${Math.round(s / 60)}-minute` : `${s}-second`;
}

/** Accuracy (0-1) from a finished single-player game's state, when the game has one. */
export function gameAccuracy(state: unknown): number | null {
  const s = state as Record<string, unknown> | null;
  if (!s || typeof s !== 'object') return null;
  // Rapid fire and Survival deal more questions than anyone reaches: count what was answered.
  if (typeof s.correct === 'number' && typeof s.wrong === 'number')
    return s.correct + s.wrong > 0 ? s.correct / (s.correct + s.wrong) : null;
  if (typeof s.correct === 'number' && Array.isArray(s.qs) && s.qs.length)
    return s.correct / s.qs.length;
  if (typeof s.mistakes === 'number') {
    const max = typeof s.maxMistakes === 'number' && s.maxMistakes > 0 ? s.maxMistakes : 5;
    return Math.max(0, 1 - s.mistakes / (max + 1));
  }
  if (typeof s.wrong === 'number' && typeof s.right === 'number' && s.right + s.wrong > 0)
    return s.right / (s.right + s.wrong);
  return null;
}

/** The reward table one game shows its players (Easy / Medium / Hard). */
export interface GameRewardTable {
  game: string;
  enabled: boolean;
  rows: {
    difficulty: RewardDifficulty;
    /** The level, and the least and most a win pays on it. */
    base: number;
    from: number;
    to: number;
    timeLimitSec: number | null;
  }[];
  partialPct: number;
  winBonusPct: number;
  minAccuracyPct: number;
  fullWins: number;
  halfWins: number;
  event: { title: string; multiplierPct: number; to: string } | null;
  dailyCap: number;
  weeklyCap: number;
}
/** How often the same level pays, in plain words. */
export const sameLevelLine = (t: Pick<GameRewardConfig, 'fullWins' | 'halfWins'>) =>
  `The same level pays in full ${t.fullWins === 1 ? 'once' : `${t.fullWins} times`} in 24 hours${
    t.halfWins ? `, then half ${t.halfWins === 1 ? 'once' : `${t.halfWins} times`}` : ''
  }, then nothing. You can always play on.`;
export function rewardTable(
  config: GameRewardConfig,
  gameId: string,
  now = new Date(),
): GameRewardTable {
  const r = ruleFor(config, gameId);
  const ev = config.events.find(
    (e) =>
      e.enabled &&
      Date.parse(e.from) <= now.getTime() &&
      now.getTime() < Date.parse(e.to) &&
      (!e.games.length || e.games.includes(gameId)),
  );
  return {
    game: gameId,
    enabled: r.enabled,
    rows: REWARD_DIFFICULTIES.map((d) => ({
      difficulty: d,
      base: r.base[d],
      from: Math.round((r.base[d] * r.minPct) / 100),
      to: Math.round((r.base[d] * r.maxPct[d]) / 100),
      timeLimitSec: r.timeLimitSec[d],
    })),
    partialPct: r.partialPct,
    winBonusPct: r.winBonusPct,
    minAccuracyPct: r.minAccuracyPct,
    fullWins: config.fullWins,
    halfWins: config.halfWins,
    event: ev ? { title: ev.title, multiplierPct: ev.multiplierPct, to: ev.to } : null,
    dailyCap: config.dailyCap,
    weeklyCap: config.weeklyCap,
  };
}

// ---------------------------------------------------------------- company leaderboard

export const RANK_PERIODS = ['day', 'week', 'month', 'year', 'all'] as const;
export type RankPeriod = (typeof RANK_PERIODS)[number];
export const RANK_SORTS = [
  'points',
  'wins',
  'winRate',
  'winStreak',
  'achievements',
  'defeated',
] as const;
export type RankSort = (typeof RANK_SORTS)[number];
export const RANK_SORT_INFO: Record<RankSort, { title: string; emoji: string; blurb: string }> = {
  points: {
    title: 'SampCoins',
    emoji: '🏅',
    blurb: 'Most SampCoins from verified finished games.',
  },
  wins: { title: 'Most wins', emoji: '🏆', blurb: 'Most games won.' },
  winRate: {
    title: 'Win percentage',
    emoji: '📈',
    blurb: 'Highest share of games won (at least 5 games played).',
  },
  winStreak: { title: 'Longest win streak', emoji: '🔥', blurb: 'Most wins in a row, ever.' },
  achievements: { title: 'Achievements', emoji: '🎖️', blurb: 'Most game badges unlocked.' },
  defeated: { title: 'Players defeated', emoji: '⚔️', blurb: 'Most colleagues beaten in games.' },
};
export const RankQuerySchema = z.object({
  period: z.enum(RANK_PERIODS).default('week'),
  sort: z.enum(RANK_SORTS).default('points'),
  game: z.string().max(40).optional(),
  difficulty: z.enum(REWARD_DIFFICULTIES).optional(),
  /** 0 = this period, 1 = the one before… (history). */
  ago: z.coerce.number().int().min(0).max(24).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type RankQuery = z.input<typeof RankQuerySchema>;

export const PLAYER_TITLES = [
  'company-champion',
  'top-performer',
  'monthly-winner',
  'highest-earner',
  'most-wins',
  'hard-champion',
  'unbeaten',
  'streak-champion',
  'rising-star',
  'gaming-master',
] as const;
export type PlayerTitleId = (typeof PLAYER_TITLES)[number];
export const PLAYER_TITLE_INFO: Record<
  PlayerTitleId,
  { title: string; emoji: string; color: string; rule: string }
> = {
  'company-champion': {
    title: 'Company Champion',
    emoji: '👑',
    color: '#f59e0b',
    rule: 'Number 1 on the all-time SampCoins leaderboard.',
  },
  'top-performer': {
    title: 'Top Performer',
    emoji: '🚀',
    color: '#6366f1',
    rule: 'Number 1 on this week’s SampCoins leaderboard.',
  },
  'monthly-winner': {
    title: 'Monthly Winner',
    emoji: '📅',
    color: '#0ea5e9',
    rule: 'Number 1 on last month’s SampCoins leaderboard.',
  },
  'highest-earner': {
    title: 'Highest Reward Earner',
    emoji: '💰',
    color: '#10b981',
    rule: 'Most SampCoins from games this month.',
  },
  'most-wins': {
    title: 'Most Games Won',
    emoji: '🏆',
    color: '#eab308',
    rule: 'Most wins this month.',
  },
  'hard-champion': {
    title: 'Hard-Level Champion',
    emoji: '💎',
    color: '#ef4444',
    rule: 'Most hard-level wins this month (at least 3).',
  },
  unbeaten: {
    title: 'Unbeaten Player',
    emoji: '🛡️',
    color: '#64748b',
    rule: 'At least 5 wins against people or the computer this month and no losses.',
  },
  'streak-champion': {
    title: 'Streak Champion',
    emoji: '🔥',
    color: '#f97316',
    rule: 'Longest win streak in the company (at least 3).',
  },
  'rising-star': {
    title: 'Rising Star',
    emoji: '🌟',
    color: '#a855f7',
    rule: 'Biggest jump in SampCoins this week compared with last week.',
  },
  'gaming-master': {
    title: 'Gaming Master',
    emoji: '🧠',
    color: '#14b8a6',
    rule: 'Won at least 10 different games.',
  },
};

export interface PlayerTitle {
  id: PlayerTitleId;
  /** Why this person holds it now (numbers). */
  detail: string;
}

export interface RankRow {
  rank: number;
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** Department and job title from the workspace directory. */
  department: string | null;
  title: string | null;
  points: number;
  played: number;
  completed: number;
  wins: number;
  losses: number;
  draws: number;
  defeated: number;
  winRate: number;
  achievements: number;
  winStreak: number;
  currentStreak: number;
  bestScore: number;
  bestGame: string | null;
  byDifficulty: Record<RewardDifficulty, { played: number; wins: number; points: number }>;
  titles: PlayerTitle[];
  me: boolean;
}
export interface RankBoard {
  period: RankPeriod;
  sort: RankSort;
  game: string | null;
  difficulty: RewardDifficulty | null;
  ago: number;
  from: string | null;
  to: string | null;
  rows: RankRow[];
  /** Your own row when you are outside the list. */
  mine: RankRow | null;
  totalPlayers: number;
  /** How ties are broken, shown under the board. */
  rules: string[];
  updatedAt: string;
}

export const RANK_RULES = [
  'Only verified finished games count: the server replays every single-player game and records multiplayer results itself.',
  'Quitting a game is never a win and earns no SampCoins.',
  'Ties: more SampCoins, then more wins, then a higher win percentage, then whoever got there first.',
  'Total SampCoins earned count here; spending SampCoins on rewards never lowers your place.',
];

export interface GamePlayerProfile {
  userId: string;
  name: string;
  avatarUrl: string | null;
  title: string | null;
  ranks: { period: RankPeriod; rank: number | null; of: number }[];
  totals: RankRow | null;
  titles: PlayerTitle[];
  badges: { id: string; title: string; emoji: string; earnedAt: string }[];
  byGame: { game: string; played: number; wins: number; points: number; best: number }[];
  recent: {
    game: string;
    won: boolean;
    draw: boolean;
    points: number;
    score: number;
    difficulty: Difficulty | null;
    mode: HubMode | 'daily';
    at: string;
  }[];
  winStreak: { current: number; best: number };
  hidden: boolean;
}

// ---------------------------------------------------------------- game chat rooms

/** A game's own chat room: a public channel of the workspace tied to the game. */
export interface GameChatInfo {
  game: string;
  conversationId: string;
  /** People in the room. */
  members: number;
  /** Top players of this game (this month), for the room header. */
  leaders: { userId: string; name: string; rank: number; points: number }[];
  /** People you muted in game chats (their messages are hidden for you). */
  muted: string[];
}
export const GameChatReportSchema = z.object({
  messageId: z.string().min(1).max(64),
  reason: z.enum(['spam', 'abuse', 'cheating', 'other']),
  note: z.string().trim().max(500).optional(),
});
/**
 * Chat inside a multiplayer room (docs/games-hub.md → Chat inside a game): one chat for everyone
 * in the room and, in team games, one per team. Members are the room's players.
 */
export interface RoomChatInfo {
  roomId: string;
  /** Everyone in the room. */
  conversationId: string;
  /** Your team's own chat (team games only), else null. */
  teamConversationId: string | null;
  /** Your team number in a team game, else null. */
  team: number | null;
  teamNames: string[];
  players: { userId: string; team: number | null; away: boolean; host: boolean }[];
  /** People you muted in game chats (their messages are hidden for you). */
  muted: string[];
}
/** Ready-made lines players can send in one tap (Quick messages). */
export const GAME_QUICK_MESSAGES = [
  'Good luck! 🍀',
  'Nice move! 👏',
  'Your turn 😄',
  'Good game! 🤝',
  'Rematch? 🔁',
  'Be right back ⏳',
  'Wow! 😮',
  'Oops 😅',
] as const;

export const GameChatMuteSchema = z.object({
  userId: z.string().min(1).max(64),
  muted: z.boolean(),
});

export function categoryOf(gameId: string): HubCategory | null {
  return HUB_GAME_BY_ID[gameId]?.category ?? null;
}
