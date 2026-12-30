import { z } from 'zod';
import { HUB_GAMES, dailySeed, type HubGame } from './games-hub.js';

/**
 * Missions, Game of the Day and the personal gaming dashboard (docs/game-missions.md).
 *
 * - Missions are picked for each person per period (day, week, month) from the templates the
 *   owner left on. Picks are deterministic (seeded by person + period), so nothing is stored
 *   until a reward is claimed.
 * - Progress is always worked out on the server from verified results (game_scores,
 *   game_matches, game_achievements). Nobody can report their own progress.
 * - Claiming pays once (unique ledger key `mission:<template>:<period>`) into the one rewards
 *   wallet, within the owner's monthly budget per person. Missions are optional: nothing is
 *   ever taken away for not doing them, and they never send reminders on their own.
 * - Periods follow the Games hub: UTC days, weeks from Monday, calendar months.
 */

export const MISSION_PERIODS = ['daily', 'weekly', 'monthly'] as const;
export type MissionPeriod = (typeof MISSION_PERIODS)[number];
export const MISSION_PERIOD_LABELS: Record<MissionPeriod, string> = {
  daily: 'Today',
  weekly: 'This week',
  monthly: 'This month',
};

export const MISSION_METRICS = [
  'play', // finish games
  'play_easy',
  'play_medium',
  'play_hard',
  'win',
  'daily', // finish daily challenges
  'perfect', // finish without mistakes
  'beat_best', // beat your previous best score in a game
  'points', // earn game points
  'variety', // play different games
  'together', // finish games with other people
  'team', // finish team games
  'challenge_win', // win a 1v1 challenge
  'streak', // play days in a row
  'badge', // unlock a game badge
  'gotd', // play the Game of the Day
] as const;
export type MissionMetric = (typeof MISSION_METRICS)[number];

export type MissionDifficulty = 'easy' | 'medium' | 'hard';

export interface MissionTemplate {
  id: string;
  period: MissionPeriod;
  title: string;
  description: string;
  emoji: string;
  difficulty: MissionDifficulty;
  metric: MissionMetric;
  target: number;
  points: number;
}

/** All templates (original wording). Owners can switch any off or change its points. */
export const MISSION_TEMPLATES: MissionTemplate[] = [
  // daily
  {
    id: 'd-gotd',
    period: 'daily',
    title: 'Game of the Day',
    description: 'Finish today’s featured game once.',
    emoji: '⭐',
    difficulty: 'easy',
    metric: 'gotd',
    target: 1,
    points: 15,
  },
  {
    id: 'd-easy',
    period: 'daily',
    title: 'Warm up',
    description: 'Finish one game on Easy.',
    emoji: '🌱',
    difficulty: 'easy',
    metric: 'play_easy',
    target: 1,
    points: 10,
  },
  {
    id: 'd-play3',
    period: 'daily',
    title: 'Three for today',
    description: 'Finish three games of any kind.',
    emoji: '🎮',
    difficulty: 'easy',
    metric: 'play',
    target: 3,
    points: 15,
  },
  {
    id: 'd-win3',
    period: 'daily',
    title: 'Hat trick',
    description: 'Win three games today.',
    emoji: '🏆',
    difficulty: 'medium',
    metric: 'win',
    target: 3,
    points: 30,
  },
  {
    id: 'd-hard',
    period: 'daily',
    title: 'Up for a challenge',
    description: 'Finish one game on Hard.',
    emoji: '🔥',
    difficulty: 'hard',
    metric: 'play_hard',
    target: 1,
    points: 25,
  },
  {
    id: 'd-daily',
    period: 'daily',
    title: 'Daily puzzle',
    description: 'Finish a daily challenge.',
    emoji: '🧩',
    difficulty: 'easy',
    metric: 'daily',
    target: 1,
    points: 15,
  },
  {
    id: 'd-perfect',
    period: 'daily',
    title: 'Clean run',
    description: 'Finish a game without a mistake.',
    emoji: '✨',
    difficulty: 'hard',
    metric: 'perfect',
    target: 1,
    points: 25,
  },
  {
    id: 'd-best',
    period: 'daily',
    title: 'Personal best',
    description: 'Beat your best score in a game you played before.',
    emoji: '📈',
    difficulty: 'medium',
    metric: 'beat_best',
    target: 1,
    points: 20,
  },
  {
    id: 'd-together',
    period: 'daily',
    title: 'Play together',
    description: 'Finish a game with a colleague or friend.',
    emoji: '🤝',
    difficulty: 'easy',
    metric: 'together',
    target: 1,
    points: 15,
  },
  // weekly
  {
    id: 'w-points',
    period: 'weekly',
    title: 'Point collector',
    description: 'Earn 100 game points this week.',
    emoji: '💰',
    difficulty: 'medium',
    metric: 'points',
    target: 100,
    points: 40,
  },
  {
    id: 'w-streak',
    period: 'weekly',
    title: 'Five in a row',
    description: 'Play on five days in a row.',
    emoji: '📅',
    difficulty: 'medium',
    metric: 'streak',
    target: 5,
    points: 50,
  },
  {
    id: 'w-variety',
    period: 'weekly',
    title: 'Explorer',
    description: 'Play five different games this week.',
    emoji: '🧭',
    difficulty: 'easy',
    metric: 'variety',
    target: 5,
    points: 30,
  },
  {
    id: 'w-win10',
    period: 'weekly',
    title: 'Winning week',
    description: 'Win ten games this week.',
    emoji: '🥇',
    difficulty: 'hard',
    metric: 'win',
    target: 10,
    points: 60,
  },
  {
    id: 'w-challenge',
    period: 'weekly',
    title: 'Challenger',
    description: 'Win a 1v1 challenge.',
    emoji: '⚔️',
    difficulty: 'medium',
    metric: 'challenge_win',
    target: 1,
    points: 40,
  },
  {
    id: 'w-team',
    period: 'weekly',
    title: 'Team player',
    description: 'Finish a team game.',
    emoji: '👥',
    difficulty: 'easy',
    metric: 'team',
    target: 1,
    points: 30,
  },
  {
    id: 'w-hard3',
    period: 'weekly',
    title: 'Hard mode',
    description: 'Finish three games on Hard.',
    emoji: '💪',
    difficulty: 'hard',
    metric: 'play_hard',
    target: 3,
    points: 50,
  },
  {
    id: 'w-daily5',
    period: 'weekly',
    title: 'Puzzle habit',
    description: 'Finish five daily challenges.',
    emoji: '🧠',
    difficulty: 'medium',
    metric: 'daily',
    target: 5,
    points: 40,
  },
  // monthly
  {
    id: 'm-badge',
    period: 'monthly',
    title: 'Badge hunter',
    description: 'Unlock a new game badge.',
    emoji: '🎖️',
    difficulty: 'medium',
    metric: 'badge',
    target: 1,
    points: 60,
  },
  {
    id: 'm-play30',
    period: 'monthly',
    title: 'Regular',
    description: 'Finish 30 games this month.',
    emoji: '🗓️',
    difficulty: 'medium',
    metric: 'play',
    target: 30,
    points: 80,
  },
  {
    id: 'm-points',
    period: 'monthly',
    title: 'High earner',
    description: 'Earn 500 game points this month.',
    emoji: '💎',
    difficulty: 'hard',
    metric: 'points',
    target: 500,
    points: 100,
  },
  {
    id: 'm-variety',
    period: 'monthly',
    title: 'All-rounder',
    description: 'Play 12 different games this month.',
    emoji: '🌈',
    difficulty: 'medium',
    metric: 'variety',
    target: 12,
    points: 80,
  },
  {
    id: 'm-best3',
    period: 'monthly',
    title: 'Always improving',
    description: 'Beat your best score three times.',
    emoji: '🚀',
    difficulty: 'hard',
    metric: 'beat_best',
    target: 3,
    points: 90,
  },
];
export const MISSION_BY_ID: Record<string, MissionTemplate> = Object.fromEntries(
  MISSION_TEMPLATES.map((m) => [m.id, m]),
);

// ---------------------------------------------------------------- owner settings

export const MissionSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  /** Missions per person per period. */
  counts: z
    .object({
      daily: z.number().int().min(0).max(5).default(3),
      weekly: z.number().int().min(0).max(5).default(3),
      monthly: z.number().int().min(0).max(4).default(2),
    })
    .default({ daily: 3, weekly: 3, monthly: 2 }),
  /** Templates switched off. */
  disabled: z.array(z.string()).default([]),
  /** Points per template (0–500). */
  points: z.record(z.string(), z.number().int().min(0).max(500)).default({}),
  /** Most mission points one person can claim in a calendar month. */
  monthlyBudget: z.number().int().min(0).max(100_000).default(1500),
  /** Game of the Day on/off, and games the owner pinned for a date (YYYY-MM-DD → game id). */
  gameOfTheDay: z.boolean().default(true),
  featured: z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.string()).default({}),
});
export type MissionSettings = z.infer<typeof MissionSettingsSchema>;
export const DEFAULT_MISSION_SETTINGS: MissionSettings = MissionSettingsSchema.parse({});

// ---------------------------------------------------------------- periods

const DAY_MS = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Start and end (exclusive) of the period that holds `now`, and its key. */
export function missionPeriod(
  period: MissionPeriod,
  now: Date,
): { key: string; start: Date; end: Date } {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (period === 'daily')
    return { key: iso(day), start: day, end: new Date(day.getTime() + DAY_MS) };
  if (period === 'weekly') {
    const start = new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY_MS);
    return { key: `w${iso(start)}`, start, end: new Date(start.getTime() + 7 * DAY_MS) };
  }
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { key: `m${iso(start).slice(0, 7)}`, start, end };
}

/** Templates on for this workspace, with the owner's points. */
export function activeTemplates(s: MissionSettings, period: MissionPeriod): MissionTemplate[] {
  return MISSION_TEMPLATES.filter((m) => m.period === period && !s.disabled.includes(m.id)).map(
    // An owner can pay less than the template, never more: points can be used for vouchers.
    (m) =>
      s.points[m.id] !== undefined ? { ...m, points: Math.min(m.points, s.points[m.id]!) } : m,
  );
}

/** What an owner may not go beyond, also for what was saved earlier. Pure. */
export const lockMissions = (s: MissionSettings): MissionSettings => ({
  ...s,
  points: Object.fromEntries(
    Object.entries(s.points).map(([id, p]) => [id, Math.min(p, MISSION_BY_ID[id]?.points ?? p)]),
  ),
  monthlyBudget: Math.min(s.monthlyBudget, DEFAULT_MISSION_SETTINGS.monthlyBudget),
});

/**
 * This person's missions for a period: a stable pick from the templates that are on. Today's
 * Game of the Day mission is always first when it is on.
 */
export function pickMissions(
  s: MissionSettings,
  period: MissionPeriod,
  userId: string,
  periodKey: string,
): MissionTemplate[] {
  if (!s.enabled) return [];
  const pool = activeTemplates(s, period).filter((m) => m.metric !== 'gotd' || s.gameOfTheDay);
  const fixed = pool.filter((m) => m.metric === 'gotd');
  const rest = pool
    .filter((m) => m.metric !== 'gotd')
    .map((m) => ({ m, k: dailySeed(userId, periodKey, m.id) }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.m);
  return [...fixed, ...rest].slice(0, s.counts[period]);
}

// ---------------------------------------------------------------- Game of the Day

/** Games that can be the Game of the Day: playable now, alone or against the computer. */
export function gotdCandidates(games: HubGame[]): HubGame[] {
  return games.filter((g) => g.modes.includes('solo') || g.modes.includes('computer'));
}

/** Today's featured game: the owner's pin for the day if it is still on, else a stable pick. */
export function gameOfTheDay(
  s: MissionSettings,
  games: HubGame[],
  tenantId: string,
  day: string,
): HubGame | null {
  if (!s.gameOfTheDay) return null;
  const pool = gotdCandidates(games);
  const pinned = s.featured[day];
  if (pinned) {
    const g = pool.find((x) => x.id === pinned);
    if (g) return g;
  }
  if (!pool.length) return null;
  return pool[dailySeed(tenantId, day, 'gotd') % pool.length] ?? null;
}

/** Every game id that can be pinned (for the owner's picker). */
export const GOTD_GAME_IDS = gotdCandidates(HUB_GAMES).map((g) => g.id);

// ---------------------------------------------------------------- views

export type MissionStatus = 'active' | 'complete' | 'claimed' | 'expired';

export interface MissionView {
  /** `<template>:<periodKey>`: what you claim. */
  key: string;
  id: string;
  period: MissionPeriod;
  title: string;
  description: string;
  emoji: string;
  difficulty: MissionDifficulty;
  points: number;
  progress: number;
  target: number;
  /** 0–100. */
  percent: number;
  status: MissionStatus;
  /** When the period ends (deadline to finish and claim). */
  endsAt: string;
  claimedAt: string | null;
}

export interface MissionsView {
  missions: MissionView[];
  /** Mission points claimed this month and the monthly budget. */
  budget: { used: number; limit: number };
  enabled: boolean;
}

export interface GameOfTheDayView {
  day: string;
  game: string;
  title: string;
  emoji: string;
  blurb: string;
  minutes: string;
  difficulty: boolean;
  /** Owner pinned it. */
  pinned: boolean;
  endsAt: string;
  /** Points on each difficulty (Console → Game rewards). */
  points: { easy: number; medium: number; hard: number };
  /** Mission points for finishing it today (0 when that mission is off). */
  bonus: number;
  players: number;
  board: {
    rank: number;
    userId: string;
    name: string;
    points: number;
    score: number;
    me: boolean;
  }[];
  mine: { played: boolean; best: number | null; rank: number | null };
}

export interface PeriodStats {
  played: number;
  wins: number;
  points: number;
  winRate: number;
}

export interface GamingDashboard {
  name: string;
  rank: { week: number | null; month: number | null; players: number };
  points: { available: number; lifetime: number; competitive: number };
  streak: { current: number; best: number };
  missions: MissionView[];
  claimable: number;
  gameOfTheDay: GameOfTheDayView | null;
  resume: {
    sessionId: string;
    game: string;
    title: string;
    difficulty: string;
    daily: string | null;
    updatedAt: string;
  }[];
  achievements: { id: string; title: string; emoji: string; at: string }[];
  victories: { id: string; game: string; title: string; points: number; at: string }[];
  record: { wins: number; losses: number; draws: number; winRate: number };
  suggested: { userId: string; name: string; game: string; tier: string }[];
  week: { now: PeriodStats; before: PeriodStats };
  month: { now: PeriodStats; before: PeriodStats };
  bestGame: { game: string; title: string; wins: number } | null;
  /** Plain-language notes comparing you with your own earlier weeks (never with others). */
  insights: string[];
}

/** Notes comparing this period with the last one (own progress only). */
export function insightsFor(week: { now: PeriodStats; before: PeriodStats }): string[] {
  const out: string[] = [];
  const { now, before } = week;
  if (!now.played && !before.played) return ['Play a game to start your weekly summary.'];
  if (now.played > before.played)
    out.push(
      `You played ${now.played - before.played} more game${now.played - before.played === 1 ? '' : 's'} than last week.`,
    );
  else if (now.played < before.played)
    out.push(
      `${before.played - now.played} fewer game${before.played - now.played === 1 ? '' : 's'} than last week. No pressure.`,
    );
  if (now.played >= 3 && before.played >= 3 && now.winRate !== before.winRate)
    out.push(
      now.winRate > before.winRate
        ? `Your win rate is up from ${before.winRate}% to ${now.winRate}%.`
        : `Your win rate is ${now.winRate}% (last week ${before.winRate}%).`,
    );
  if (now.points > before.points)
    out.push(`${now.points - before.points} more points than last week.`);
  return out.length ? out : ['About the same as last week.'];
}

export const ClaimMissionSchema = z.object({ key: z.string().min(3).max(80) });
export const PinGameSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  game: z.string().nullable(),
});
