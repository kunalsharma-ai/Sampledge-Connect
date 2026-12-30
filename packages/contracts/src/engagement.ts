import { DEFAULT_GAMING_NAME_RULES, GamingNameRulesSchema } from './gaming-identity.js';
import { z } from 'zod';
import { addDays } from './insights.js';
import { FREEZE_COST, WEEKLY_BONUS_DAYS, WEEKLY_BONUS_POINTS, weekOf } from './rewards.js';
import { AchievementRulesSchema, DEFAULT_ACHIEVEMENT_RULES } from './game-achievements.js';
import { DEFAULT_RANK_RULES, RankRulesSchema } from './player-ranks.js';
import { RANKING_SWITCHES, RankingSwitchSchema } from './rankings.js';
import { sampCoinWords } from './sampcoin.js';
import {
  ACTIVITY_IDS,
  DEFAULT_STREAK_RULES,
  STREAK_INFO,
  STREAK_KINDS,
  RECOGNITION_LEVELS,
  STREAK_RANKS,
  streakRanksOf,
  STREAK_MILESTONES,
  XP_DAILY_CAP,
  milestoneBonus,
  XP_RULES,
  activityInfo,
  localDayHour,
  type ActivityId,
  type StreakId,
  type StreakRank,
  type StreakRules,
} from './streaks.js';
import {
  AchievementCategorySchema,
  DEFAULT_CATEGORIES,
  DEFAULT_STREAK_SOCIAL,
  RecognitionLevelSchema,
  StreakSocialSchema,
} from './streak-social.js';

/**
 * Streaks & rewards rules (docs/streaks.md → Console). Everything here is set in Console →
 * Streaks & rewards by Console Admins, without code. Each save is a new version, so the
 * history of the rules stays readable and points already earned never change.
 */

const short = z.string().trim().min(1).max(60);
const text = z.string().trim().max(200);
const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const pts = z.number().int().min(0).max(10_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.string().regex(/^[a-z0-9-]{1,40}$/);

// ─── activities ──────────────────────────────────────────────────────────────

export const ActivityRuleSchema = z
  .object({
    /** Counted at all: points, its own streak, the SampConnect streak and challenges. */
    enabled: z.boolean(),
    /** Points per counted action. Games pay by Console → Game rewards instead. */
    points: z.number().int().min(0).max(500),
    /** Counted actions needed for the day. */
    perDay: z.number().int().min(1).max(20),
    /** Finishing it keeps the SampConnect streak. */
    overall: z.boolean(),
  })
  .strict();
export type ActivityRule = z.infer<typeof ActivityRuleSchema>;

const defaultActivity = (a: ActivityId): ActivityRule => ({
  enabled: true,
  points: a === 'games' ? XP_RULES.game : XP_RULES[a],
  perDay: (STREAK_KINDS as readonly string[]).includes(a)
    ? STREAK_INFO[a as keyof typeof STREAK_INFO].perDay
    : 1,
  // Opening the app is a check-in, not an activity.
  overall: a !== 'login',
});
const DEFAULT_ACTIVITIES = Object.fromEntries(
  ACTIVITY_IDS.map((a) => [a, defaultActivity(a)]),
) as Record<ActivityId, ActivityRule>;

// ─── challenges ──────────────────────────────────────────────────────────────

export const CHALLENGE_LEVELS = ['beginner', 'intermediate', 'advanced', 'exclusive'] as const;
export type ChallengeLevel = (typeof CHALLENGE_LEVELS)[number];
/**
 * What a challenge counts: an activity (counted actions), days with anything finished, points
 * earned, or days in a row of the SampConnect streak.
 */
export const CHALLENGE_METRICS = [...ACTIVITY_IDS, 'active_days', 'points', 'streak'] as const;
export type ChallengeMetric = (typeof CHALLENGE_METRICS)[number];

export const ChallengeSchema = z
  .object({
    id,
    title: short,
    description: text,
    emoji: z.string().min(1).max(12),
    color: colour,
    level: z.enum(CHALLENGE_LEVELS),
    metric: z.enum(CHALLENGE_METRICS),
    goal: z.number().int().min(1).max(100_000),
    /** Starts again every day, week or month (your time zone), or runs once between two dates. */
    repeat: z.enum(['day', 'week', 'month', 'once']),
    from: day.nullable(),
    to: day.nullable(),
    points: pts,
    /** Also gives a badge that is kept for good. */
    badge: z.boolean(),
    status: z.enum(['draft', 'published', 'paused']),
  })
  .strict()
  .refine((c) => c.repeat !== 'once' || (!!c.from && !!c.to), {
    message: 'A one-off challenge needs a start and an end date',
    path: ['to'],
  })
  .refine((c) => !c.from || !c.to || c.from <= c.to, {
    message: 'The end date is before the start date',
    path: ['to'],
  });
export type Challenge = z.infer<typeof ChallengeSchema>;

const ch = (
  c: Pick<
    Challenge,
    'id' | 'title' | 'description' | 'emoji' | 'color' | 'level' | 'metric' | 'goal' | 'points'
  > &
    Partial<Challenge>,
): Challenge => ({
  repeat: 'week',
  from: null,
  to: null,
  badge: false,
  status: 'published',
  ...c,
});
export const DEFAULT_CHALLENGES: readonly Challenge[] = [
  ch({
    id: 'talk-five',
    title: 'Good talker',
    description: 'Send 15 real messages this week.',
    emoji: '🗨️',
    color: '#22c55e',
    level: 'beginner',
    metric: 'chat',
    goal: 15,
    points: 40,
  }),
  ch({
    id: 'post-two',
    title: 'Share your voice',
    description: 'Publish two posts this week.',
    emoji: '✍️',
    color: '#8b5cf6',
    level: 'beginner',
    metric: 'content',
    goal: 2,
    points: 50,
  }),
  ch({
    id: 'connect-three',
    title: 'Grow your circle',
    description: 'Connect with three new people this week.',
    emoji: '🤝',
    color: '#0ea5e9',
    level: 'intermediate',
    metric: 'network',
    goal: 3,
    points: 75,
  }),
  ch({
    id: 'meet-three',
    title: 'Always present',
    description: 'Attend three scheduled meetings this week.',
    emoji: '🗓️',
    color: '#3b82f6',
    level: 'intermediate',
    metric: 'meetings',
    goal: 3,
    points: 80,
  }),
  ch({
    id: 'group-ten',
    title: 'Team spirit',
    description: 'Take part in group conversations 10 times this week.',
    emoji: '👥',
    color: '#a855f7',
    level: 'intermediate',
    metric: 'group',
    goal: 10,
    points: 60,
  }),
  ch({
    id: 'perfect-week',
    title: 'Perfect week',
    description: 'Finish an activity on all 7 days of the week.',
    emoji: '🌟',
    color: '#f59e0b',
    level: 'advanced',
    metric: 'active_days',
    goal: 7,
    points: 150,
    badge: true,
  }),
  ch({
    id: 'month-strong',
    title: 'Thirty strong',
    description: 'Reach a 30-day SampConnect streak.',
    emoji: '🏔️',
    color: '#ef4444',
    level: 'exclusive',
    metric: 'streak',
    goal: 30,
    repeat: 'month',
    points: 400,
    badge: true,
  }),
];

/** The dates a challenge runs over for someone today, or null when it isn't running. Pure. */
export function challengeWindow(
  c: Pick<Challenge, 'repeat' | 'from' | 'to' | 'status'>,
  today: string,
): { key: string; start: string; end: string } | null {
  if (c.status !== 'published') return null;
  if ((c.from && today < c.from) || (c.to && today > c.to)) return null;
  switch (c.repeat) {
    case 'day':
      return { key: today, start: today, end: today };
    case 'week': {
      const start = weekOf(today);
      return { key: `w${start}`, start, end: addDays(start, 6) };
    }
    case 'month': {
      const start = `${today.slice(0, 7)}-01`;
      const next = new Date(`${start}T00:00:00Z`);
      next.setUTCMonth(next.getUTCMonth() + 1);
      return {
        key: today.slice(0, 7),
        start,
        end: addDays(next.toISOString().slice(0, 10), -1),
      };
    }
    case 'once':
      return { key: 'once', start: c.from!, end: c.to! };
  }
}

/** Progress of a challenge from the daily records the server keeps. Pure. */
export function challengeProgress(
  c: Pick<Challenge, 'metric'>,
  win: { start: string; end: string },
  facts: {
    days: readonly { day: string; xp: number; counts: Partial<Record<string, number>> }[];
    streak: number;
    /** Did this day finish an activity (the same rule as the SampConnect streak)? */
    finished: (counts: Partial<Record<string, number>>) => boolean;
  },
): number {
  if (c.metric === 'streak') return facts.streak;
  const rows = facts.days.filter((d) => d.day >= win.start && d.day <= win.end);
  if (c.metric === 'active_days') return rows.filter((d) => facts.finished(d.counts)).length;
  if (c.metric === 'points') return rows.reduce((n, d) => n + d.xp, 0);
  return rows.reduce((n, d) => n + (d.counts[c.metric] ?? 0), 0);
}

export interface StreakChallengeView {
  id: string;
  title: string;
  description: string;
  emoji: string;
  color: string;
  level: ChallengeLevel;
  metric: ChallengeMetric;
  repeat: Challenge['repeat'];
  /** Set by your company (its owner), not by SampConnect. */
  company: boolean;
  start: string;
  end: string;
  goal: number;
  progress: number;
  /** 0 to 100. */
  pct: number;
  points: number;
  badge: boolean;
  status: 'active' | 'completed';
  completedAt: string | null;
}

// ─── notifications ───────────────────────────────────────────────────────────

/** Texts the Console can change. `{days}`, `{streak}`, `{points}`… are filled in by the server. */
export const ENGAGEMENT_TEXTS = {
  reminder: {
    label: 'Evening reminder (streak at risk)',
    vars: ['days', 'streak', 'mission'],
    title: 'Your {days}-day streak is waiting 🔥',
    body: '{mission} today to keep your {streak}.',
  },
  broken: {
    label: 'A streak ended',
    vars: ['days', 'streak'],
    title: 'Your {days}-day streak has ended 💔',
    body: 'Your {streak} is back to zero. Your badges and rank stay yours. Ready to start again?',
  },
  frozen: {
    label: 'A freeze saved a streak',
    vars: ['days', 'streak'],
    title: 'A freeze saved your {days}-day streak ❄️',
    body: 'You missed a day, so a freeze covered your {streak}. Come back today to keep it going.',
  },
  milestone: {
    label: 'An activity streak reached a milestone',
    vars: ['days', 'streak'],
    title: '{days}-day streak! 🔥',
    body: 'You kept your {streak} for {days} days in a row.',
  },
  rank: {
    label: 'A new rank',
    vars: ['days', 'rank'],
    title: 'New rank: {rank}',
    body: 'Congratulations! You completed {days} days in a row on SampConnect.',
  },
  recovered: {
    label: 'A streak was recovered',
    vars: ['days', 'streak'],
    title: 'Streak restored 🔥',
    body: 'Your {streak} is back at {days} days.',
  },
  challenge: {
    label: 'A challenge was completed',
    vars: ['challenge', 'points'],
    title: 'Challenge complete: {challenge}',
    body: 'You earned {points} SC.',
  },
  climb: {
    label: 'Climbing the weekly leaderboard',
    vars: ['place', 'places'],
    title: 'You’re climbing the weekly leaderboard! 🚀',
    body: 'You are up {places} places, to number {place} this week.',
  },
} as const;
export type EngagementText = keyof typeof ENGAGEMENT_TEXTS;
const EngagementTextSchema = z
  .object({
    enabled: z.boolean(),
    title: z.string().trim().min(1).max(80),
    body: z.string().trim().min(1).max(140),
  })
  .strict();
const TEXT_IDS = Object.keys(ENGAGEMENT_TEXTS) as EngagementText[];
const DEFAULT_TEXTS = Object.fromEntries(
  TEXT_IDS.map((k) => [
    k,
    { enabled: true, title: ENGAGEMENT_TEXTS[k].title, body: ENGAGEMENT_TEXTS[k].body },
  ]),
) as Record<EngagementText, z.infer<typeof EngagementTextSchema>>;

export function fillText(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

// ─── the whole configuration ─────────────────────────────────────────────────

/**
 * How a lost streak comes back. activity: do it a few times in one day. points: pay with
 * points. token: use a recovery token earned by long streaks. approval: a Console Admin says
 * yes in the Console.
 */
export const RECOVERY_METHODS = ['activity', 'points', 'token', 'approval'] as const;
export type RecoveryMethod = (typeof RECOVERY_METHODS)[number];

const timeZone = z.string().refine((v) => {
  if (v === 'person') return true;
  try {
    new Intl.DateTimeFormat('en', { timeZone: v });
    return true;
  } catch {
    return false;
  }
}, 'Unknown time zone');

export const EngagementConfigSchema = z
  .object({
    /** The whole streak and reward system. Off: nothing counts and nothing breaks. */
    enabled: z.boolean(),
    activities: z.object(
      Object.fromEntries(ACTIVITY_IDS.map((a) => [a, ActivityRuleSchema])) as Record<
        ActivityId,
        typeof ActivityRuleSchema
      >,
    ),
    /** Different activities to finish in a day for the SampConnect streak. */
    overallNeeds: z.number().int().min(1).max(5),
    day: z
      .object({
        /** Hours after midnight that still count for the day before. */
        graceHour: z.number().int().min(0).max(6),
        /** `person`: everyone's own time zone. Otherwise one zone for everybody. */
        timeZone,
      })
      .strict(),
    freeze: z
      .object({
        enabled: z.boolean(),
        /** A free freeze every this many days in a row. */
        every: z.number().int().min(1).max(90),
        max: z.number().int().min(1).max(10),
        /** Price in points. */
        cost: z.number().int().min(1).max(10_000),
      })
      .strict(),
    recovery: z
      .object({
        enabled: z.boolean(),
        method: z.enum(RECOVERY_METHODS),
        /** Days after the missed day it can still be recovered. */
        windowDays: z.number().int().min(1).max(14),
        /** Days between two recoveries of the same streak. */
        cooldownDays: z.number().int().min(0).max(365),
        /** activity: how many times in one day. */
        needs: z.number().int().min(1).max(10),
        /** points: the price. */
        cost: z.number().int().min(1).max(10_000),
        /** token: one is earned every this many days of the SampConnect streak (hold up to 3). */
        tokenEvery: z.number().int().min(1).max(365),
      })
      .strict(),
    points: z
      .object({
        /** Most from activities in a day (games have a limit of their own, bonuses come on top). */
        dailyCap: z.number().int().min(10).max(10_000),
        /** Most a person can earn in a week (from Monday) and in a month, with every bonus. */
        weekCap: z.number().int().min(10).max(500_000),
        monthCap: z.number().int().min(10).max(2_000_000),
        /** For each day of the SampConnect streak, and of the streak of one activity. */
        streakDay: pts,
        otherStreakDay: pts,
        /** For so many days in a row of one activity (the SampConnect streak pays by its titles). */
        milestones: z.array(z.object({ days: z.number().int(), points: pts }).strict()).max(20),
        weeklyDays: z.number().int().min(1).max(7),
        weeklyBonus: pts,
        monthlyDays: z.number().int().min(1).max(31),
        monthlyBonus: pts,
        /** Points older than this many days run out, oldest first. null: never. */
        expireAfterDays: z.number().int().min(30).max(3650).nullable(),
        /** Points can be spent (looks and freezes only, never money). */
        redeem: z.boolean(),
      })
      .strict(),
    /** Games and Brain Arena ranks (docs/player-ranks.md). */
    players: RankRulesSchema,
    /** Badges for games and Brain Arena (docs/player-ranks.md → Achievements). */
    achievements: AchievementRulesSchema,
    /** Player names (docs/gaming-profile.md → The name). */
    gamingNames: GamingNameRulesSchema,
    ranks: z.array(
      z
        .object({
          days: z.number().int().min(1).max(3650),
          title: short,
          description: text,
          emoji: z.string().min(1).max(12),
          color: colour,
          points: pts,
        })
        .strict(),
    ),
    boards: z
      .object({
        enabled: z.boolean(),
        /** The board with everyone on SampConnect. */
        everyone: z.boolean(),
        /** Smallest score that is listed. */
        minScore: z.number().int().min(1).max(10_000),
        /** Rankings that are switched off (docs/rankings.md → Switches). */
        off: z.array(RankingSwitchSchema).max(RANKING_SWITCHES.length).default([]),
      })
      .strict(),
    challenges: z.array(ChallengeSchema).max(60),
    /** Bonus events: activity points × a percentage between two moments. */
    events: z
      .array(
        z
          .object({
            id,
            title: short,
            multiplierPct: z.number().int().min(100).max(300),
            from: z.string().datetime(),
            to: z.string().datetime(),
            enabled: z.boolean(),
          })
          .strict(),
      )
      .max(20),
    texts: z.object(
      Object.fromEntries(TEXT_IDS.map((k) => [k, EngagementTextSchema])) as Record<
        EngagementText,
        typeof EngagementTextSchema
      >,
    ),
    protection: z
      .object({
        /** Protect a day by itself when SampConnect was down for at least `minMinutes` of it. */
        auto: z.boolean(),
        minMinutes: z.number().int().min(15).max(1440),
      })
      .strict(),
    /** What a workspace owner may set for their own company. */
    company: z
      .object({ activities: z.boolean(), challenges: z.boolean(), board: z.boolean() })
      .strict(),
    /** Recognition levels, by points level. */
    levels: z.array(RecognitionLevelSchema).min(1).max(20),
    /** Achievement categories, in the order they are shown. */
    categories: z.array(AchievementCategorySchema).max(30),
    /** StreakSphere: who sees what, and which interactions are on. */
    social: StreakSocialSchema,
  })
  .strict()
  .superRefine((c, ctx) => {
    const dup = (list: (string | number)[], path: string, what: string) => {
      if (new Set(list).size !== list.length)
        ctx.addIssue({ code: 'custom', path: [path], message: `Two ${what}` });
    };
    if (!c.ranks.length || c.ranks.length > 20)
      ctx.addIssue({ code: 'custom', path: ['ranks'], message: 'Keep between 1 and 20 ranks' });
    dup(
      c.ranks.map((r) => r.days),
      'ranks',
      'ranks have the same number of days',
    );
    dup(
      c.challenges.map((x) => x.id),
      'challenges',
      'challenges have the same id',
    );
    dup(
      c.levels.map((x) => x.from),
      'levels',
      'recognition levels start at the same level',
    );
    dup(
      c.levels.map((x) => x.id),
      'levels',
      'recognition levels have the same id',
    );
    if (!c.levels.some((x) => x.from === 1))
      ctx.addIssue({ code: 'custom', path: ['levels'], message: 'One must start at level 1' });
    dup(
      c.categories.map((x) => x.id),
      'categories',
      'categories have the same id',
    );
    if (!ACTIVITY_IDS.some((a) => c.activities[a].enabled && c.activities[a].overall))
      ctx.addIssue({
        code: 'custom',
        path: ['activities'],
        message: 'At least one activity must keep the SampConnect streak',
      });
  });
export type EngagementConfig = z.infer<typeof EngagementConfigSchema>;

export const DEFAULT_ENGAGEMENT_CONFIG: EngagementConfig = {
  enabled: true,
  activities: DEFAULT_ACTIVITIES,
  overallNeeds: 1,
  day: { graceHour: DEFAULT_STREAK_RULES.graceHour, timeZone: 'person' },
  freeze: {
    enabled: true,
    every: DEFAULT_STREAK_RULES.freezeEvery,
    max: DEFAULT_STREAK_RULES.maxFreezes,
    cost: FREEZE_COST,
  },
  recovery: {
    enabled: true,
    method: 'activity',
    windowDays: DEFAULT_STREAK_RULES.restoreDays,
    cooldownDays: DEFAULT_STREAK_RULES.restoreCooldown,
    needs: DEFAULT_STREAK_RULES.restoreNeeds,
    cost: 200,
    tokenEvery: 30,
  },
  points: {
    dailyCap: XP_DAILY_CAP,
    weekCap: 2000,
    monthCap: 6000,
    streakDay: XP_RULES.streakDay,
    otherStreakDay: 0,
    milestones: STREAK_MILESTONES.map((days) => ({ days, points: milestoneBonus(days) })),
    weeklyDays: WEEKLY_BONUS_DAYS,
    weeklyBonus: WEEKLY_BONUS_POINTS,
    monthlyDays: 20,
    monthlyBonus: 200,
    expireAfterDays: null,
    redeem: true,
  },
  players: DEFAULT_RANK_RULES,
  achievements: DEFAULT_ACHIEVEMENT_RULES,
  gamingNames: DEFAULT_GAMING_NAME_RULES,
  ranks: STREAK_RANKS.map((r) => ({ ...r })),
  boards: { enabled: true, everyone: true, minScore: 1, off: [] },
  challenges: DEFAULT_CHALLENGES.map((c) => ({ ...c })),
  events: [],
  texts: DEFAULT_TEXTS,
  protection: { auto: true, minMinutes: 60 },
  company: { activities: true, challenges: true, board: true },
  levels: RECOGNITION_LEVELS.map((l) => ({ ...l })),
  categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
  social: DEFAULT_STREAK_SOCIAL,
};
export const MAX_RECOVERY_TOKENS = 3;

/** Saved texts say SampCoin too, also when they were saved while it was called points. */
const coinTexts = (saved: Partial<EngagementConfig['texts']> | undefined) =>
  Object.fromEntries(
    Object.entries(saved ?? {}).map(([k, t]) => [
      k,
      { ...t, title: sampCoinWords(t.title, 80), body: sampCoinWords(t.body, 140) },
    ]),
  );

/**
 * A stored version read by a newer server: anything it doesn't know yet comes from the
 * defaults, so adding an activity or a text never needs a migration.
 */
export function fillEngagementConfig(saved: unknown): EngagementConfig {
  const d = DEFAULT_ENGAGEMENT_CONFIG;
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<EngagementConfig>;
  const activities = { ...d.activities, ...s.activities };
  return {
    ...d,
    ...s,
    // Opening the app pays nothing, also where an earlier version of the rules says so.
    activities: { ...activities, login: { ...activities.login, points: 0, overall: false } },
    ranks: streakRanksOf(s.ranks),
    players: { ...d.players, ...s.players },
    achievements: { ...d.achievements, ...s.achievements },
    gamingNames: { ...d.gamingNames, ...s.gamingNames },
    challenges: (s.challenges ?? d.challenges).map((c) => ({
      ...c,
      title: sampCoinWords(c.title),
      description: sampCoinWords(c.description),
      ...(c.metric === 'login' && { points: 0 }),
    })),
    day: { ...d.day, ...s.day },
    freeze: { ...d.freeze, ...s.freeze },
    recovery: { ...d.recovery, ...s.recovery },
    points: { ...d.points, ...s.points },
    boards: { ...d.boards, ...s.boards },
    texts: { ...d.texts, ...coinTexts(s.texts) },
    protection: { ...d.protection, ...s.protection },
    company: { ...d.company, ...s.company },
    social: { ...d.social, ...s.social },
  };
}

/** The streak rules for one streak: ranks are the milestones of the SampConnect streak. Pure. */
export function rulesFor(c: EngagementConfig, streak: StreakId): StreakRules {
  return {
    freezeEvery: c.freeze.every,
    maxFreezes: c.freeze.enabled ? c.freeze.max : 0,
    restoreDays: c.recovery.enabled ? c.recovery.windowDays : -1,
    restoreNeeds: c.recovery.method === 'activity' ? c.recovery.needs : 0,
    restoreCooldown: c.recovery.cooldownDays,
    graceHour: c.day.graceHour,
    milestones: streak === 'overall' ? c.ranks.map((r) => r.days) : DEFAULT_STREAK_RULES.milestones,
  };
}

/** How many activities a day's counts finish towards the SampConnect streak. Pure. */
export function finishedActivities(
  c: Pick<EngagementConfig, 'activities'>,
  counts: Partial<Record<string, number>> | null | undefined,
): number {
  return ACTIVITY_IDS.filter((a) => {
    const r = c.activities[a];
    return r.enabled && r.overall && (counts?.[a] ?? 0) >= r.perDay;
  }).length;
}

/** A day with something finished; opening the app alone is no active day. Pure. */
export const activeDay = (
  c: Pick<EngagementConfig, 'activities'>,
  counts: Partial<Record<string, number>> | null | undefined,
): boolean => finishedActivities(c, { ...counts, login: 0 }) > 0;

/**
 * A company's own challenges: progress and badges, no points. Points can be used for vouchers, so
 * only SampConnect decides what brings them. Pure.
 */
export const lockCompanyEngagement = (c: CompanyEngagement): CompanyEngagement => ({
  ...c,
  challenges: c.challenges.map((x) => ({ ...x, points: 0 })),
});

/** The highest rank a run this long has reached. Pure. */
export function rankFor(ranks: readonly StreakRank[], longest: number): StreakRank | null {
  return ranks.reduce<StreakRank | null>(
    (best, r) => (r.days <= longest && (!best || r.days > best.days) ? r : best),
    null,
  );
}

/** The bonus-event multiplier (percent) at a moment. Pure. */
export function eventPct(c: Pick<EngagementConfig, 'events'>, at: Date): number {
  const t = at.getTime();
  return c.events
    .filter((e) => e.enabled && Date.parse(e.from) <= t && t < Date.parse(e.to))
    .reduce((m, e) => Math.max(m, e.multiplierPct), 100);
}

/** What everyone can read about the rules, so nothing is hidden. */
export interface PublicEngagementRules {
  freeze: EngagementConfig['freeze'];
  recovery: EngagementConfig['recovery'];
  graceHour: number;
  points: EngagementConfig['points'];
  overallNeeds: number;
  activities: {
    id: ActivityId;
    title: string;
    emoji: string;
    rule: string;
    points: number;
    perDay: number;
    overall: boolean;
  }[];
  boards: EngagementConfig['boards'];
  event: { title: string; multiplierPct: number; to: string } | null;
}
export function publicRules(c: EngagementConfig, at = new Date()): PublicEngagementRules {
  const pct = eventPct(c, at);
  const event =
    pct > 100
      ? c.events.find((e) => e.enabled && e.multiplierPct === pct && Date.parse(e.to) > +at)
      : undefined;
  return {
    freeze: c.freeze,
    recovery: c.recovery,
    graceHour: c.day.graceHour,
    points: c.points,
    overallNeeds: c.overallNeeds,
    activities: ACTIVITY_IDS.filter((a) => c.activities[a].enabled).map((a) => {
      const i = activityInfo(a);
      return {
        id: a,
        title: i.title,
        emoji: i.emoji,
        rule: i.rule,
        points: c.activities[a].points,
        perDay: c.activities[a].perDay,
        overall: c.activities[a].overall,
      };
    }),
    boards: c.boards,
    event: event ? { title: event.title, multiplierPct: pct, to: event.to } : null,
  };
}
// ─── protected time ──────────────────────────────────────────────────────────

export interface ProtectedWindow {
  id: string;
  from: string;
  to: string;
  /** What people see: "SampConnect was under maintenance". */
  reason: string;
  /** Found by the server itself (it wasn't running), or added in the Console. */
  auto: boolean;
}
export const ProtectedWindowSchema = z
  .object({
    from: z.string().datetime(),
    to: z.string().datetime(),
    reason: z.string().trim().min(3).max(120),
  })
  .strict()
  .refine((w) => Date.parse(w.from) < Date.parse(w.to), {
    message: 'The end is before the start',
    path: ['to'],
  })
  .refine((w) => Date.parse(w.to) - Date.parse(w.from) <= 14 * 86_400_000, {
    message: 'Protect at most 14 days at a time',
    path: ['to'],
  });

/** The local days in `tz` that windows protect. Outages found by the server need `minMinutes`. */
export function protectedDays(
  windows: readonly Pick<ProtectedWindow, 'from' | 'to' | 'auto'>[],
  tz: string,
  rules: EngagementConfig['protection'],
): string[] {
  const out = new Set<string>();
  for (const w of windows) {
    if (w.auto && !rules.auto) continue;
    const from = Date.parse(w.from);
    const to = Date.parse(w.to);
    const minutes = new Map<string, number>();
    const step = 15 * 60_000;
    for (let t = from; t < to; t += step) {
      const { day: d } = localDayHour(new Date(t), tz);
      minutes.set(d, (minutes.get(d) ?? 0) + Math.min(step, to - t) / 60_000);
    }
    for (const [d, m] of minutes) if (!w.auto || m >= rules.minMinutes) out.add(d);
  }
  return [...out].sort();
}

// ─── history ─────────────────────────────────────────────────────────────────

/** Things that happened to a streak. Written once and never changed. */
export const STREAK_EVENT_TYPES = [
  'milestone',
  'rank',
  'broken',
  'frozen',
  'recovered',
  'corrected',
] as const;
export type StreakEventType = (typeof STREAK_EVENT_TYPES)[number];
export interface StreakEvent {
  id: string;
  type: StreakEventType;
  streak: StreakId;
  title: string;
  emoji: string;
  /** The streak's length at that moment (for `broken`: the run that ended). */
  length: number;
  day: string;
  detail: string;
  at: string;
}

export interface StreakRecovery {
  id: string;
  streak: StreakId;
  title: string;
  emoji: string;
  length: number;
  lostDay: string;
  method: RecoveryMethod;
  /** Points paid (points), tokens used (token). */
  cost: number;
  status: 'pending' | 'done' | 'declined';
  at: string;
  decidedAt: string | null;
  note: string | null;
}
export interface StreakHistory {
  events: StreakEvent[];
  recoveries: StreakRecovery[];
}

// ─── console ─────────────────────────────────────────────────────────────────

export interface EngagementVersion {
  id: string;
  createdAt: string;
  createdByName: string | null;
  note: string | null;
}
/**
 * Where the points in people's wallets came from (Console → Streaks & rewards → Where points came
 * from). `leak` marks what earlier rules paid without a real result; the rules stopped it on
 * 30 December 2026. Counting only: nobody's balance is changed.
 */
export const POINT_SOURCES = [
  { id: 'login', title: 'Only opening the app', leak: true },
  { id: 'gameLost', title: 'Games ended without a win or a draw', leak: true },
  { id: 'game', title: 'Games won or drawn', leak: false },
  { id: 'battle', title: 'Ranked battles and tournaments', leak: false },
  { id: 'mission', title: 'Game missions and the mystery box', leak: false },
  { id: 'streak', title: 'Streak days, milestones and ranks', leak: false },
  { id: 'activity', title: 'Posts, comments, chats and other activities', leak: false },
  { id: 'badge', title: 'Badges', leak: false },
  { id: 'bonus', title: 'Challenges, weekly and monthly bonus, referrals', leak: false },
  { id: 'admin', title: 'Added by SampConnect', leak: false },
  { id: 'prize', title: 'Won on a wheel or a scratch card', leak: false },
  { id: 'other', title: 'Everything else', leak: false },
] as const;
export type PointSourceId = (typeof POINT_SOURCES)[number]['id'];
export interface PointSourcesReport {
  from: string | null;
  to: string;
  /** Points credited (after the daily caps), rows and people, per source. */
  rows: { id: PointSourceId; points: number; count: number; people: number }[];
  total: number;
  leaked: number;
}

export interface EngagementAdminView {
  config: EngagementConfig;
  version: EngagementVersion | null;
  history: EngagementVersion[];
  protected: ProtectedWindow[];
  /** Waiting for a decision (recovery by approval). */
  requests: (StreakRecovery & { person: EngagementPerson })[];
  stats: {
    activeToday: number;
    onAStreak: number;
    brokenLast7Days: number;
    recoveredLast7Days: number;
    pointsLast7Days: number;
    challengesDoneLast7Days: number;
  };
}
export const SetEngagementConfigSchema = z
  .object({ config: EngagementConfigSchema, note: z.string().trim().max(200).optional() })
  .strict();

export interface EngagementPerson {
  tenantId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  /** @handle or work email's organization, to tell two people apart. */
  detail: string;
}
export interface EngagementPersonRow extends EngagementPerson {
  streak: number;
  longest: number;
  level: number;
  points: number;
  badges: number;
  suspended: { reason: string; at: string } | null;
  /** Why they are listed under "Needs a look". */
  flags: string[];
}
export interface EngagementPersonReport extends EngagementPersonRow {
  streaks: { streak: StreakId; title: string; emoji: string; current: number; longest: number }[];
  days: { day: string; xp: number; actions: number }[];
  history: StreakHistory;
}
export const CorrectStreakSchema = z
  .object({
    /** The streak's right length today. */
    streak: z
      .object({
        id: z.enum(['overall', ...STREAK_KINDS]),
        current: z.number().int().min(0).max(5000),
      })
      .strict()
      .optional(),
    /** Points to add (or take away, when negative). */
    points: z.number().int().min(-100_000).max(100_000).optional(),
    reason: z.string().trim().min(5).max(200),
  })
  .strict()
  .refine((c) => !!c.streak || !!c.points, { message: 'Nothing to correct' });
export const SuspendRewardsSchema = z
  .object({ suspended: z.boolean(), reason: z.string().trim().min(5).max(200) })
  .strict();
export const DecideRecoverySchema = z
  .object({ approve: z.boolean(), note: z.string().trim().max(200).optional() })
  .strict();

// ─── a company's own settings ────────────────────────────────────────────────

export const CompanyEngagementSchema = z
  .object({
    /** Activities in this workspace that don't count. */
    off: z.array(z.enum(ACTIVITY_IDS)).max(ACTIVITY_IDS.length),
    /** Show the company leaderboard. */
    board: z.boolean(),
    challenges: z.array(ChallengeSchema).max(20),
    /** People outside the company may see its members' achievements (as each member chose). */
    outside: z.boolean().default(true),
  })
  .strict();
export type CompanyEngagement = z.infer<typeof CompanyEngagementSchema>;
export const DEFAULT_COMPANY_ENGAGEMENT: CompanyEngagement = {
  off: [],
  board: true,
  challenges: [],
  outside: true,
};
export interface CompanyEngagementView {
  settings: CompanyEngagement;
  /** What the Console lets this workspace change. */
  may: EngagementConfig['company'];
}
