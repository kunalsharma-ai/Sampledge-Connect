import { z } from 'zod';
import type { HubCategory, HubMode } from './games-hub.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';
import { HUB_GAMES, HUB_GAME_BY_ID } from './games-hub.js';

/**
 * Game rewards (docs/games-hub.md → Rewards): predefined points for every game by difficulty,
 * with performance, time and accuracy bonuses. One rewards system: what a finished game earns
 * here is what lands in the rewards wallet (category "game") and on the games leaderboards.
 * Console admins change the numbers (Console → Game rewards) without code; a change applies
 * from its effective date and never touches points already earned.
 */

export const REWARD_DIFFICULTIES = DIFFICULTIES;
export type RewardDifficulty = Difficulty;

/**
 * Versions saved before the six levels (2026-12-18) only hold easy, medium and hard: the new
 * levels are filled from those (beginner half of easy, expert 1.6× and impossible 3× hard), so
 * old versions keep reading and paying the same for the three old levels.
 */
const fillLevels =
  (seconds: boolean) =>
  (v: unknown): unknown => {
    if (!v || typeof v !== 'object') return v;
    const o = { ...(v as Record<string, number | null | undefined>) };
    const scale = (x: number | null | undefined, f: number) =>
      x == null
        ? null
        : seconds
          ? Math.max(10, Math.round(x * f))
          : Math.min(1000, Math.round(x * f));
    if (o.beginner === undefined) o.beginner = scale(o.easy, seconds ? 1.3 : 0.5);
    if (o.expert === undefined) o.expert = scale(o.hard, seconds ? 0.8 : 1.6);
    if (o.impossible === undefined) o.impossible = scale(o.hard, seconds ? 0.6 : 3);
    return o;
  };
const points = z.number().int().min(0).max(1000);
const PerDifficulty = z.preprocess(
  fillLevels(false),
  z.object({
    beginner: points,
    easy: points,
    medium: points,
    hard: points,
    expert: points,
    impossible: points,
  }),
);
export type PerDifficulty = Record<Difficulty, number>;
const limit = z.number().int().min(10).max(86_400).nullable();
const PerDifficultySeconds = z.preprocess(
  fillLevels(true),
  z.object({
    beginner: limit,
    easy: limit,
    medium: limit,
    hard: limit,
    expert: limit,
    impossible: limit,
  }),
);

export const GameRewardRuleSchema = z.object({
  enabled: z.boolean(),
  /** Points for completing (solo) or winning (versus) at each difficulty. */
  base: PerDifficulty,
  /** Most extra points for performance (accuracy, score, beating the clock). */
  bonusMax: PerDifficulty,
  /** Beat this time for the time bonus (null = no time bonus at that level). */
  timeLimitSec: PerDifficultySeconds,
  /** Share of the bonus that comes from time (the rest from accuracy), 0-100. */
  timeSharePct: z.number().int().min(0).max(100),
  /** Accuracy below this (percent) earns no time bonus: speed alone isn't rewarded. */
  minAccuracyPct: z.number().int().min(0).max(100),
  /** Points for each player of a draw, as a percent of base (0 = none). A loss never pays. */
  partialPct: z.number().int().min(0).max(100),
  /** Multiplayer: extra points per player beaten, up to bonusMax. */
  perDefeated: z.number().int().min(0).max(100),
});
export type GameRewardRule = z.infer<typeof GameRewardRuleSchema>;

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
    /** Rule for every game without its own. */
    defaults: GameRewardRuleSchema,
    /** Per game rules (whole rule; absent = defaults). */
    games: z.record(z.string().max(40), GameRewardRuleSchema),
    /** Most game points one person can earn in a day (their own cap, apart from other XP). */
    dailyCap: z.number().int().min(10).max(100_000),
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
    const check = (r: GameRewardRule, where: string) => {
      if (DIFFICULTIES.some((d, i) => i > 0 && r.base[d] < r.base[DIFFICULTIES[i - 1]!]))
        ctx.addIssue({
          code: 'custom',
          path: [where],
          message: `${where}: base SampCoins must not drop from Beginner up to Impossible`,
        });
    };
    check(c.defaults, 'defaults');
    for (const [id, r] of Object.entries(c.games)) check(r, id);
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

/** Kunal's starting table (Easy 10 + up to 5, Medium 25 + up to 15, Hard 50 + up to 30). */
export const DEFAULT_GAME_REWARD_RULE: GameRewardRule = {
  enabled: true,
  base: { beginner: 5, easy: 10, medium: 25, hard: 50, expert: 80, impossible: 150 },
  bonusMax: { beginner: 3, easy: 5, medium: 15, hard: 30, expert: 45, impossible: 80 },
  timeLimitSec: {
    beginner: null,
    easy: null,
    medium: null,
    hard: null,
    expert: null,
    impossible: null,
  },
  timeSharePct: 40,
  minAccuracyPct: 60,
  partialPct: 20,
  perDefeated: 5,
};

/** Rough minutes of a game ("10 min", "45 s", "20+ min") → seconds. */
function typicalSeconds(minutes: string): number | null {
  const m = /(\d+)\s*(s|min)/.exec(minutes);
  if (!m) return null;
  return Number(m[1]) * (m[2] === 's' ? 1 : 60);
}

/**
 * The built-in rule for a game: the table above, with time limits from the game's usual length
 * (beginner 2.5×, easy twice as long, medium 1.5×, hard as listed, expert 0.8×, impossible
 * 0.6×) for single-player games.
 */
export function defaultRuleFor(gameId: string): GameRewardRule {
  const g = HUB_GAME_BY_ID[gameId];
  const t = g && g.solo ? typicalSeconds(g.minutes) : null;
  return {
    ...DEFAULT_GAME_REWARD_RULE,
    timeLimitSec: t
      ? {
          beginner: Math.round(t * 2.5),
          easy: Math.round(t * 2),
          medium: Math.round(t * 1.5),
          hard: Math.max(10, Math.round(t)),
          expert: Math.max(10, Math.round(t * 0.8)),
          impossible: Math.max(10, Math.round(t * 0.6)),
        }
      : DEFAULT_GAME_REWARD_RULE.timeLimitSec,
  };
}

export const DEFAULT_GAME_REWARD_CONFIG: GameRewardConfig = {
  defaults: DEFAULT_GAME_REWARD_RULE,
  games: Object.fromEntries(
    HUB_GAMES.filter((g) => g.solo).map((g) => [g.id, defaultRuleFor(g.id)]),
  ),
  dailyCap: 600,
  events: [],
};

export function ruleFor(config: GameRewardConfig, gameId: string): GameRewardRule {
  return config.games[gameId] ?? config.defaults;
}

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
  at: Date;
}
export interface GameRewardBreakdown {
  total: number;
  base: number;
  accuracy: number;
  time: number;
  defeated: number;
  partial: number;
  eventPct: number | null;
  eventTitle: string | null;
  difficulty: RewardDifficulty;
  /** Plain lines that explain it (shown on the result, the transaction and the rules). */
  lines: string[];
}

/**
 * What one finished game earns. Only a win (or a puzzle solved) and a draw pay: a game that was
 * lost, skipped through or left earns nothing, whatever the rules saved earlier say. The time bonus
 * needs good accuracy.
 */
export function computeGameReward(
  config: GameRewardConfig,
  x: GameRewardInput,
): GameRewardBreakdown {
  const rule = ruleFor(config, x.game);
  const d = rewardDifficulty(x.difficulty);
  const none = (why: string) => noGameReward(why, x.difficulty);
  if (!rule.enabled) return none('Rewards are off for this game.');
  if (!x.done) return none('Games left before the end earn no SampCoins.');
  const base = rule.base[d];
  const bonusMax = rule.bonusMax[d];
  const lines: string[] = [];
  let b = 0;
  let acc = 0;
  let time = 0;
  let def = 0;
  let partial = 0;
  const success = x.won || (x.mode === 'solo' && x.done && x.won);
  if (success) {
    b = base;
    lines.push(
      `${base} SC for ${x.mode === 'solo' || x.mode === 'daily' ? 'completing' : 'winning'} on ${d}`,
    );
    const a = x.accuracy === null ? 1 : Math.max(0, Math.min(1, x.accuracy));
    const timeShare = rule.timeSharePct / 100;
    acc = Math.round(bonusMax * (1 - timeShare) * a);
    if (acc) lines.push(`${acc} for accuracy (${Math.round(a * 100)}%)`);
    const limit = rule.timeLimitSec[d];
    if (limit && a * 100 >= rule.minAccuracyPct) {
      const secs = x.elapsedMs / 1000;
      if (secs <= limit) {
        time = Math.round(bonusMax * timeShare * (1 - secs / limit / 2));
        if (time) lines.push(`${time} for beating the ${fmtLimit(limit)} clock`);
      }
    }
    if (x.defeated > 0 && rule.perDefeated) {
      def = Math.min(bonusMax, x.defeated * rule.perDefeated);
      lines.push(`${def} for beating ${x.defeated} player${x.defeated === 1 ? '' : 's'}`);
    }
  } else if (x.draw) {
    partial = Math.round((base * rule.partialPct) / 100);
    if (partial) lines.push(`${partial} for a draw (${rule.partialPct}% of ${base})`);
    else lines.push('A draw pays no SampCoins at this game.');
  } else
    lines.push(
      x.mode === 'solo' || x.mode === 'daily'
        ? 'No SampCoins: the goal of this game was not reached.'
        : 'No SampCoins without a win.',
    );
  let total = b + Math.min(bonusMax, acc + time + def) + partial;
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
    base: b,
    accuracy: acc,
    time,
    defeated: def,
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
/** Matches between the same players that pay points in 24 hours. */
export const PAID_MATCHES_PER_GROUP = 3;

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
    base: number;
    bonusMax: number;
    timeLimitSec: number | null;
  }[];
  partialPct: number;
  perDefeated: number;
  minAccuracyPct: number;
  event: { title: string; multiplierPct: number; to: string } | null;
  dailyCap: number;
}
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
      bonusMax: r.bonusMax[d],
      timeLimitSec: r.timeLimitSec[d],
    })),
    partialPct: r.partialPct,
    perDefeated: r.perDefeated,
    minAccuracyPct: r.minAccuracyPct,
    event: ev ? { title: ev.title, multiplierPct: ev.multiplierPct, to: ev.to } : null,
    dailyCap: config.dailyCap,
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
