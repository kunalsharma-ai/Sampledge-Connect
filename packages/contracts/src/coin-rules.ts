import { z } from 'zod';
import { EngagementConfigSchema, type EngagementConfig } from './engagement.js';
import type { Difficulty } from './games-solo.js';
import {
  GameRewardConfigSchema,
  GameRewardRuleSchema,
  computeGameReward,
  type GameRewardConfig,
} from './games-rewards.js';

/**
 * How SampCoins are earned, on one page (docs/sampcoin.md → Earning rules). The numbers live in
 * the two versioned rule sets the Console also shows (Game rewards; Streaks & rewards); MADP
 * reads and saves them together here, so there is one set of rules and one history.
 */

const count = z.number().int();
const sc = count.min(0).max(10_000);
export const CoinRulesSchema = z
  .object({
    /** The level table and how performance changes it, the same for every game. */
    game: GameRewardRuleSchema.omit({ enabled: true }).strict(),
    /** Games that pay nothing. */
    gamesOff: z.array(z.string().max(40)).max(400),
    fullWins: GameRewardConfigSchema.shape.fullWins,
    halfWins: GameRewardConfigSchema.shape.halfWins,
    groupMatches: GameRewardConfigSchema.shape.groupMatches,
    gamesDay: GameRewardConfigSchema.shape.dailyCap,
    gamesWeek: GameRewardConfigSchema.shape.weeklyCap,
    /** Posts, messages, meetings and the like. */
    activitiesDay: count.min(10).max(10_000),
    /** Everything together, with every bonus. */
    allWeek: count.min(10).max(500_000),
    allMonth: count.min(10).max(2_000_000),
    streakDay: sc,
    otherStreakDay: sc,
    milestones: z.array(z.object({ days: count, points: sc }).strict()).max(20),
    weeklyBonus: sc,
    monthlyBonus: sc,
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.allWeek < r.gamesWeek)
      ctx.addIssue({
        code: 'custom',
        path: ['allWeek'],
        message: 'The limit for everything in a week must be at least the limit for games',
      });
    if (r.allMonth < r.allWeek)
      ctx.addIssue({
        code: 'custom',
        path: ['allMonth'],
        message: 'The limit for a month must be at least the limit for a week',
      });
  });
export type CoinRules = z.infer<typeof CoinRulesSchema>;

export const SaveCoinRulesSchema = z
  .object({
    rules: CoinRulesSchema,
    /** Why, for the record. */
    note: z.string().trim().min(3).max(200),
  })
  .strict();
export type SaveCoinRules = z.infer<typeof SaveCoinRulesSchema>;

export const SimulateCoinsSchema = z
  .object({ rules: CoinRulesSchema, members: count.min(1).max(1_000_000) })
  .strict();

export interface CoinRulesView {
  rules: CoinRules;
  /** What a new installation starts with. */
  builtIn: CoinRules;
  /** Games by name, for switching one off. */
  games: { id: string; title: string }[];
  /** Newest first. */
  history: { id: string; at: string; by: string | null; note: string | null }[];
}

type Points = EngagementConfig['points'];

export function coinRulesOf(g: GameRewardConfig, p: Points): CoinRules {
  const { enabled: _, ...game } = g.defaults;
  return {
    game,
    gamesOff: Object.entries(g.games)
      .filter(([, r]) => !r.enabled)
      .map(([id]) => id),
    fullWins: g.fullWins,
    halfWins: g.halfWins,
    groupMatches: g.groupMatches,
    gamesDay: g.dailyCap,
    gamesWeek: g.weeklyCap,
    activitiesDay: p.dailyCap,
    allWeek: p.weekCap,
    allMonth: p.monthCap,
    streakDay: p.streakDay,
    otherStreakDay: p.otherStreakDay,
    milestones: p.milestones,
    weeklyBonus: p.weeklyBonus,
    monthlyBonus: p.monthlyBonus,
  };
}

/** The two rule sets with these rules in them; whatever this page doesn't show stays. */
export function withCoinRules(
  g: GameRewardConfig,
  p: Points,
  r: CoinRules,
): { games: GameRewardConfig; points: Points } {
  const own = { ...g.games };
  for (const [id, x] of Object.entries(own)) own[id] = { ...x, enabled: !r.gamesOff.includes(id) };
  for (const id of r.gamesOff) own[id] ??= { enabled: false, sharePct: 100 };
  return {
    games: {
      ...g,
      defaults: { ...r.game, enabled: g.defaults.enabled },
      games: own,
      fullWins: r.fullWins,
      halfWins: r.halfWins,
      groupMatches: r.groupMatches,
      dailyCap: r.gamesDay,
      weeklyCap: r.gamesWeek,
    },
    points: {
      ...p,
      dailyCap: r.activitiesDay,
      weekCap: r.allWeek,
      monthCap: r.allMonth,
      streakDay: r.streakDay,
      otherStreakDay: r.otherStreakDay,
      milestones: r.milestones,
      weeklyBonus: r.weeklyBonus,
      monthlyBonus: r.monthlyBonus,
    },
  };
}

// ─── limits ──────────────────────────────────────────────────────────────────

/** What somebody earned so far in the day, week and month that a credit falls in. */
export interface CoinUse {
  week: string;
  weekAll: number;
  weekGames: number;
  month: string;
  monthAll: number;
}
export type CoinLimit = 'day' | 'gamesDay' | 'gamesWeek' | 'week' | 'month';
/** How much of a credit fits, and the limit that stopped the rest. Pure. */
export function fitCoins(
  wanted: number,
  left: Partial<Record<CoinLimit, number>>,
): { granted: number; by: CoinLimit | null } {
  let granted = wanted;
  let by: CoinLimit | null = null;
  for (const [k, n] of Object.entries(left) as [CoinLimit, number][])
    if (n < granted) {
      granted = Math.max(0, n);
      by = k;
    }
  return { granted, by };
}
export const COIN_LIMIT_TEXT: Record<CoinLimit, (n: number) => string> = {
  day: (n) => `Over today’s limit of ${n} SC for activities. It starts again at midnight.`,
  gamesDay: (n) =>
    `Over today’s limit of ${n} SC for Games and Brain Arena. It starts again at midnight.`,
  gamesWeek: (n) =>
    `Over this week’s limit of ${n} SC for Games and Brain Arena. It starts again on Monday.`,
  week: (n) => `Over this week’s limit of ${n} SC for everything. It starts again on Monday.`,
  month: (n) => `Over this month’s limit of ${n} SC for everything. It starts again on the 1st.`,
};

// ─── simulator ───────────────────────────────────────────────────────────────

/** Members as the simulator imagines them. Made up: real play differs, so this compares rules. */
export const SIM_MEMBERS: readonly {
  id: string;
  title: string;
  about: string;
  sharePct: number;
  /** Active days of each week. */
  days: number;
  /** Wins on one active day: games × times each on this level, and how well (0-1). */
  wins: { level: Difficulty; games: number; times: number; how: number; people?: boolean }[];
  activities: number;
}[] = [
  {
    id: 'light',
    title: 'Now and then',
    about: '2 days a week, 2 wins a day on Easy and Medium',
    sharePct: 55,
    days: 2,
    wins: [
      { level: 'easy', games: 1, times: 1, how: 0.7 },
      { level: 'medium', games: 1, times: 1, how: 0.6 },
    ],
    activities: 10,
  },
  {
    id: 'regular',
    title: 'Regular',
    about: '4 days a week, 5 wins a day up to Hard, one against a player',
    sharePct: 30,
    days: 4,
    wins: [
      { level: 'easy', games: 1, times: 1, how: 0.8 },
      { level: 'medium', games: 2, times: 1, how: 0.7 },
      { level: 'medium', games: 1, times: 1, how: 0.7, people: true },
      { level: 'hard', games: 1, times: 1, how: 0.6 },
    ],
    activities: 25,
  },
  {
    id: 'keen',
    title: 'Every day, very good',
    about: '7 days a week, 10 wins a day up to Impossible, two against players',
    sharePct: 13,
    days: 7,
    wins: [
      { level: 'medium', games: 2, times: 1, how: 0.9 },
      { level: 'medium', games: 2, times: 1, how: 0.9, people: true },
      { level: 'hard', games: 2, times: 2, how: 0.8 },
      { level: 'expert', games: 1, times: 1, how: 0.7 },
      { level: 'impossible', games: 1, times: 1, how: 0.5 },
    ],
    activities: 60,
  },
  {
    id: 'farmer',
    title: 'Only after coins',
    about: '7 days a week, 60 quick wins a day on the same 3 games',
    sharePct: 2,
    days: 7,
    wins: [
      { level: 'beginner', games: 3, times: 10, how: 1 },
      { level: 'easy', games: 3, times: 10, how: 1 },
    ],
    activities: 10_000,
  },
];
export const SIM_DAYS = 30;
export interface CoinSimRow {
  id: string;
  title: string;
  about: string;
  members: number;
  /** SampCoins of one such member. */
  day: number;
  week: number;
  month: number;
  /** Not credited to one member in the month, because of the limits. */
  stopped: number;
}
export interface CoinSim {
  days: number;
  members: number;
  rows: CoinSimRow[];
  /** Everybody together in those days. */
  total: number;
  average: number;
}

/**
 * Thirty days of made-up members under these rules, by the same functions that pay for real.
 * Missions, badges, cups and invites are not in it.
 */
export function simulateCoins(
  g: GameRewardConfig,
  p: Points,
  members: number,
  titles: readonly { days: number; points: number }[] = [],
): CoinSim {
  const rows = SIM_MEMBERS.map((m) => {
    let total = 0;
    let stopped = 0;
    let week = 0;
    let weekGames = 0;
    let run = 0;
    let active = 0;
    const once = new Set<string>();
    const pay = (n: number, left: Partial<Record<CoinLimit, number>>) => {
      const { granted } = fitCoins(n, {
        ...left,
        week: p.weekCap - week,
        month: p.monthCap - total,
      });
      total += granted;
      week += granted;
      stopped += n - granted;
      return granted;
    };
    for (let day = 0; day < SIM_DAYS; day++) {
      if (day % 7 === 0) week = weekGames = 0;
      if (day % 7 >= m.days) {
        run = 0;
        continue;
      }
      run++;
      active++;
      let dayGames = 0;
      for (const w of m.wins)
        for (let i = 0; i < w.games * w.times; i++) {
          const r = computeGameReward(
            { ...g, games: {}, events: [] },
            {
              game: '',
              mode: w.people ? 'two' : 'solo',
              difficulty: w.level,
              done: true,
              won: true,
              draw: false,
              accuracy: w.people ? null : w.how,
              elapsedMs: 0,
              defeated: w.people ? 1 : 0,
              paidBefore: Math.floor(i / w.games),
              at: new Date(0),
            },
          ).total;
          const got = pay(r, {
            gamesDay: g.dailyCap - dayGames,
            gamesWeek: g.weeklyCap - weekGames,
          });
          dayGames += got;
          weekGames += got;
        }
      pay(m.activities === 10_000 ? p.dailyCap : m.activities, { day: p.dailyCap });
      pay(p.streakDay + p.otherStreakDay, {});
      const step = (list: readonly { days: number; points: number }[], id: string) => {
        const hit = list.find((x) => x.days === run);
        if (!hit || once.has(`${id}${run}`)) return;
        once.add(`${id}${run}`);
        pay(hit.points, {});
      };
      step(titles, 'title');
      step(p.milestones, 'games');
      if ((day % 7) + 1 === p.weeklyDays) pay(p.weeklyBonus, {});
      if (active === p.monthlyDays) pay(p.monthlyBonus, {});
    }
    return {
      id: m.id,
      title: m.title,
      about: m.about,
      members: Math.round((members * m.sharePct) / 100),
      day: Math.round(total / SIM_DAYS),
      week: Math.round((total / SIM_DAYS) * 7),
      month: total,
      stopped,
    };
  });
  const total = rows.reduce((n, r) => n + r.month * r.members, 0);
  return {
    days: SIM_DAYS,
    members,
    rows,
    total,
    average: Math.round(total / Math.max(1, members)),
  };
}

/** What stands in the way of saving, checked on the whole rule sets. Null: nothing. */
export function coinRulesProblem(games: GameRewardConfig, all: EngagementConfig): string | null {
  const bad =
    GameRewardConfigSchema.safeParse(games).error ?? EngagementConfigSchema.safeParse(all).error;
  return bad ? (bad.issues[0]?.message ?? 'These rules can’t be saved') : null;
}
