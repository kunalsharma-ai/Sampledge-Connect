import { z } from 'zod';
import type { StreakSocialConfig } from './streak-social.js';
import { addDays, dayDiff } from './insights.js';
import type { StreakChallengeView, PublicEngagementRules } from './engagement.js';

/**
 * Streaks, XP and rewards (docs/streaks.md).
 *
 * - One streak profile per person: work and social activity count towards the same streaks
 *   (the person's SampConnect Network identity when linked, like Insights).
 * - Only activity the server saw counts (a published status, a finished game...), once per
 *   person, kind and day. Days start at midnight in the person's own time zone, and anything
 *   before 01:00 still counts for the day before when that day isn't done yet.
 * - Kind, not pushy: freezes earned by keeping a streak cover missed days, a lost streak can be
 *   restored once every 30 days, break mode pauses everything for up to 14 days, and reminders
 *   (at most one a day, only for streaks of 3+ days) can be turned off.
 * - Rewards are cosmetic and recognition only: XP, levels, badges, trophies, frames.
 */

export const STREAK_KINDS = [
  'status',
  'content',
  'games',
  'learning',
  'engagement',
  'community',
  'chat',
  'calls',
  'meetings',
  'work',
  'login',
] as const;
export type StreakKind = (typeof STREAK_KINDS)[number];
export const StreakKindSchema = z.enum(STREAK_KINDS);

/**
 * The SampConnect streak: days in a row with at least one finished activity of any kind. It is
 * kept apart from the activity streaks, so missing (say) the meetings streak never breaks it.
 */
export const OVERALL = 'overall';
export type StreakId = StreakKind | typeof OVERALL;
export const StreakIdSchema = z.enum([OVERALL, ...STREAK_KINDS]);

/** Activities that earn points and count for the SampConnect streak, without their own streak. */
export const BOOST_KINDS = ['network', 'group'] as const;
export type BoostKind = (typeof BOOST_KINDS)[number];
/** Everything that is counted. */
export type ActivityId = StreakKind | BoostKind;
export const ACTIVITY_IDS = [...STREAK_KINDS, ...BOOST_KINDS] as const;

export interface StreakKindInfo {
  id: StreakKind;
  title: string;
  emoji: string;
  /** Accent for cards and rings. */
  color: string;
  /** What counts, in plain words. */
  rule: string;
  /** Qualifying actions needed in one day. */
  perDay: number;
  /** Short call to action for today's mission. */
  mission: string;
}

export const STREAK_INFO: Record<StreakKind, StreakKindInfo> = {
  status: {
    id: 'status',
    title: 'Status streak',
    emoji: '📸',
    color: '#ec4899',
    rule: 'Share a status with a photo, video, voice note or at least 10 characters of text.',
    perDay: 1,
    mission: 'Share a status',
  },
  content: {
    id: 'content',
    title: 'Creator streak',
    emoji: '✍️',
    color: '#bd6236',
    rule: 'Publish a post or article in the feed, or a post through Social publishing.',
    perDay: 1,
    mission: 'Publish a post',
  },
  games: {
    id: 'games',
    title: 'Games streak',
    emoji: '🎮',
    color: '#f59e0b',
    rule: 'Finish any game in the Games hub or a game in a chat (finished, not abandoned).',
    perDay: 1,
    mission: 'Finish a game',
  },
  learning: {
    id: 'learning',
    title: 'Brain streak',
    emoji: '🧠',
    color: '#63ab89',
    rule: "Complete one of today's daily challenges (quiz, trivia, word or puzzle).",
    perDay: 1,
    mission: "Play today's daily challenge",
  },
  engagement: {
    id: 'engagement',
    title: 'Community spirit',
    emoji: '💬',
    color: '#10b981',
    rule: "Three thoughtful actions on other people's things: comments or replies, community messages, birthday wishes. Reactions alone don't count, and each post or chat counts once a day.",
    perDay: 3,
    mission: 'Comment on 3 posts or statuses',
  },
  community: {
    id: 'community',
    title: 'Community streak',
    emoji: '👥',
    color: '#fdc943',
    rule: 'Take part in a community: a message of at least 15 characters in one of its groups.',
    perDay: 1,
    mission: 'Say something in a community',
  },
  chat: {
    id: 'chat',
    title: 'Conversation streak',
    emoji: '🗨️',
    color: '#22c55e',
    rule: 'Send 3 real messages in your chats (10 characters or more, all different).',
    perDay: 3,
    mission: 'Have a real conversation',
  },
  calls: {
    id: 'calls',
    title: 'Calls streak',
    emoji: '📞',
    color: '#14b8a6',
    rule: 'Talk to someone on a voice or video call for at least a minute. Each person counts once a day.',
    perDay: 1,
    mission: 'Call someone',
  },
  meetings: {
    id: 'meetings',
    title: 'Meetings streak',
    emoji: '🗓️',
    color: '#2b9c6b',
    rule: 'Join a scheduled meeting with others and stay for at least 5 minutes.',
    perDay: 1,
    mission: 'Attend a meeting',
  },
  work: {
    id: 'work',
    title: 'Getting things done',
    emoji: '✅',
    color: '#84cc16',
    rule: 'Finish a task, answer an approval or share a file in a work chat.',
    perDay: 1,
    mission: 'Finish a task or share a file',
  },
  login: {
    id: 'login',
    title: 'Daily check-in',
    emoji: '📲',
    color: '#189060',
    rule: 'Open SampConnect on any device (web or phone). Counted once a day.',
    perDay: 1,
    mission: 'Open SampConnect',
  },
};

/** The SampConnect streak, with the same shape as an activity streak. */
export const OVERALL_INFO: Omit<StreakKindInfo, 'id'> & { id: typeof OVERALL } = {
  id: OVERALL,
  title: 'SampConnect streak',
  emoji: '🔥',
  color: '#f97316',
  rule: 'Finish at least one activity a day. Which one is up to you.',
  perDay: 1,
  mission: 'Finish any activity',
};
export const streakInfo = (id: StreakId): Omit<StreakKindInfo, 'id'> & { id: StreakId } =>
  id === OVERALL ? OVERALL_INFO : STREAK_INFO[id];
export const BOOST_INFO: Record<
  BoostKind,
  { title: string; emoji: string; rule: string; mission: string; color: string }
> = {
  network: {
    title: 'New connection',
    emoji: '🤝',
    rule: 'Connect with someone new, or accept their request. Each person counts once.',
    mission: 'Connect with someone new',
    color: '#63ab89',
  },
  group: {
    title: 'Group conversation',
    emoji: '👥',
    rule: 'Take part in a group or channel: a message of at least 10 characters. Each group counts once a day.',
    mission: 'Say something in a group',
    color: '#c4693d',
  },
};
/** Title, emoji and rule of anything that is counted. */
export const activityInfo = (id: ActivityId) =>
  id in BOOST_INFO ? BOOST_INFO[id as BoostKind] : STREAK_INFO[id as StreakKind];

/** Days that earn a milestone badge and a celebration. */
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 180, 365] as const;
/** Freezes a streak can hold. One is earned every 7 days kept. */
export const MAX_FREEZES = 2;
export const FREEZE_EVERY = 7;
/** A lost streak can be restored this many days after it was lost... */
export const RESTORE_WINDOW_DAYS = 2;
/** ...by doing the activity this many times today... */
export const RESTORE_NEEDS = 2;
/** ...once every this many days. */
export const RESTORE_COOLDOWN_DAYS = 30;
export const MAX_BREAK_DAYS = 14;
/** Activity before this local hour counts for the day before (when that day isn't done). */
export const GRACE_HOUR = 1;
/** Friend streak milestones (both people message each other every day). */
export const FRIEND_MILESTONES = [3, 7, 30, 100, 365] as const;

/** The rules a streak is counted by. Console → Streaks & rewards can change them. */
export interface StreakRules {
  freezeEvery: number;
  maxFreezes: number;
  restoreDays: number;
  restoreNeeds: number;
  restoreCooldown: number;
  graceHour: number;
  milestones: readonly number[];
}
export const DEFAULT_STREAK_RULES: StreakRules = {
  freezeEvery: FREEZE_EVERY,
  maxFreezes: MAX_FREEZES,
  restoreDays: RESTORE_WINDOW_DAYS,
  restoreNeeds: RESTORE_NEEDS,
  restoreCooldown: RESTORE_COOLDOWN_DAYS,
  graceHour: GRACE_HOUR,
  milestones: STREAK_MILESTONES,
};

// ─── days ────────────────────────────────────────────────────────────────────

/** Local date and hour of an instant in a time zone. */
export function localDayHour(at: Date, tz: string): { day: string; hour: number } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(at);
  } catch {
    return localDayHour(at, 'UTC');
  }
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { day: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) % 24 };
}

/**
 * The streak day an action at `at` counts for: the local date, or yesterday when it happens in
 * the grace hour and yesterday isn't done yet (`lastDay` is the last day already counted).
 */
export function streakDayFor(
  at: Date,
  tz: string,
  lastDay: string | null,
  graceHour = GRACE_HOUR,
): string {
  const { day, hour } = localDayHour(at, tz);
  const yesterday = addDays(day, -1);
  if (hour < graceHour && lastDay !== yesterday && lastDay !== day) {
    // Only rescue a streak that is still alive yesterday-minus-one (otherwise nothing to save).
    if (lastDay && dayDiff(lastDay, yesterday) === 1) return yesterday;
  }
  return day;
}

// ─── streak state machine ─────────────────────────────────────────────────────

export interface StreakState {
  current: number;
  longest: number;
  /** Last day that counted (YYYY-MM-DD in the person's time zone). */
  lastDay: string | null;
  freezes: number;
  /** Every day ever counted. */
  totalDays: number;
  /** Streaks of 3+ days that ended. */
  completedRuns: number;
  /** The run that ended most recently (for Restore), if any. */
  lost: { length: number; day: string } | null;
  restoreUsedDay: string | null;
  /** Days covered by a freeze (latest 30). */
  frozenDays: string[];
  /** Missed days bridged by a recovery (latest 30). The break itself stays in the history. */
  recoveredDays?: string[];
  /** The day the longest streak was reached (absent on older rows). */
  longestDay?: string | null;
}

export const EMPTY_STREAK: StreakState = {
  current: 0,
  longest: 0,
  lastDay: null,
  freezes: 0,
  totalDays: 0,
  completedRuns: 0,
  lost: null,
  restoreUsedDay: null,
  frozenDays: [],
};

export interface BreakWindow {
  /** Break mode ('' = no break). */
  from: string;
  until: string;
  /**
   * Protected days: SampConnect was down or under maintenance, or your time zone changed. They
   * never count as missed. A day you were active still counts.
   */
  days?: readonly string[];
}
/** The day doesn't count as missed (break mode or a protected day). */
export function excusedDay(d: string, brk: BreakWindow | null | undefined): boolean {
  return !!brk && ((d >= brk.from && d <= brk.until) || !!brk.days?.includes(d));
}
/**
 * The first missed day no freeze covers: the day the streak ended. Pure.
 */
export function brokenOn(s: Pick<StreakState, 'lastDay' | 'freezes'>, brk?: BreakWindow | null) {
  let left = s.freezes;
  let d = addDays(s.lastDay!, 1);
  for (let i = 0; i < 800; i++, d = addDays(d, 1)) {
    if (excusedDay(d, brk)) continue;
    if (left-- <= 0) return d;
  }
  return d;
}

/** Days strictly between `a` and `b` that fall in the break window. */
function breakDaysBetween(a: string, b: string, brk: BreakWindow | null | undefined): number {
  if (!brk) return 0;
  let n = 0;
  for (let d = addDays(a, 1); d < b; d = addDays(d, 1)) if (excusedDay(d, brk)) n++;
  return n;
}

/** The days freezes still covered before a run ended (they stay marked as frozen). */
function frozenBefore(s: StreakState, ended: string, brk?: BreakWindow | null): string[] {
  const days = [...s.frozenDays];
  for (let d = addDays(s.lastDay!, 1); d < ended; d = addDays(d, 1))
    if (!excusedDay(d, brk) && !days.includes(d)) days.push(d);
  return days.slice(-30);
}

export interface StreakStep {
  state: StreakState;
  /** What happened: nothing new, a first day, one more day, or a lost streak started over. */
  event: 'none' | 'started' | 'extended' | 'reset';
  milestone: number | null;
  freezeEarned: boolean;
  freezesUsed: number;
}

/** Count `day` for a streak. Pure: the server stores the result with a version check. */
export function applyStreakDay(
  prev: StreakState,
  day: string,
  brk?: BreakWindow | null,
  rules: StreakRules = DEFAULT_STREAK_RULES,
): StreakStep {
  const s: StreakState = { ...prev, frozenDays: [...prev.frozenDays] };
  if (s.lastDay && day <= s.lastDay)
    return { state: prev, event: 'none', milestone: null, freezeEarned: false, freezesUsed: 0 };
  let event: StreakStep['event'] = 'started';
  let freezesUsed = 0;
  if (s.lastDay && s.current > 0) {
    const gap = dayDiff(s.lastDay, day);
    const missed = gap - 1 - breakDaysBetween(s.lastDay, day, brk);
    if (missed <= 0) event = 'extended';
    else if (missed <= s.freezes) {
      event = 'extended';
      freezesUsed = missed;
      s.freezes -= missed;
      // Remember which days the freezes covered (the latest missed days that weren't a break).
      for (let d = addDays(s.lastDay, 1), left = missed; d < day && left > 0; d = addDays(d, 1)) {
        if (excusedDay(d, brk)) continue;
        s.frozenDays.push(d);
        left--;
      }
      s.frozenDays = s.frozenDays.slice(-30);
    } else {
      event = 'reset';
      s.lost = { length: s.current, day: brokenOn(s, brk) };
      s.frozenDays = frozenBefore(s, s.lost.day, brk);
      if (s.current >= 3) s.completedRuns++;
      s.current = 0;
      s.freezes = 0;
    }
  }
  s.current += 1;
  if (s.current >= s.longest) s.longestDay = day;
  s.longest = Math.max(s.longest, s.current);
  s.totalDays += 1;
  s.lastDay = day;
  let freezeEarned = false;
  if (rules.maxFreezes > s.freezes && s.current % rules.freezeEvery === 0) {
    s.freezes++;
    freezeEarned = true;
  }
  const milestone = rules.milestones.includes(s.current) ? s.current : null;
  return { state: s, event, milestone, freezeEarned, freezesUsed };
}

/**
 * A whole missed day has passed: end the run for good. The run stays in `lost` (for a recovery)
 * and in the history. Returns null while the streak is alive. Pure.
 */
export function breakStreak(
  s: StreakState,
  today: string,
  brk?: BreakWindow | null,
  rules: StreakRules = DEFAULT_STREAK_RULES,
): StreakState | null {
  if (s.current <= 0 || lookAt(s, today, brk, 0, rules).status !== 'lost') return null;
  const day = brokenOn(s, brk);
  return {
    ...s,
    current: 0,
    freezes: 0,
    frozenDays: frozenBefore(s, day, brk),
    lost: { length: s.current, day },
    completedRuns: s.completedRuns + (s.current >= 3 ? 1 : 0),
  };
}

/** `protected`: today is a protected day, so nothing is lost if you miss it. */
export type StreakStatus = 'none' | 'done' | 'at_risk' | 'frozen' | 'paused' | 'protected' | 'lost';

export interface StreakLook {
  /** The streak as it stands today (0 once it's lost). */
  current: number;
  status: StreakStatus;
  /** Freezes that will be used if today is done (missed days so far). */
  freezesPending: number;
  /** A lost streak that can still be restored. */
  restore: {
    length: number;
    needed: number;
    /** Last day it can be restored. */
    until: string;
    available: boolean;
    reason: string | null;
  } | null;
}

/** How a streak looks today without any new activity. */
export function lookAt(
  s: StreakState,
  today: string,
  brk?: BreakWindow | null,
  todayCount = 0,
  rules: StreakRules = DEFAULT_STREAK_RULES,
): StreakLook {
  const restoreFor = (length: number, lostDay: string): StreakLook['restore'] => {
    if (length < 2 || dayDiff(lostDay, today) > rules.restoreDays) return null;
    const cooling = !!s.restoreUsedDay && dayDiff(s.restoreUsedDay, today) < rules.restoreCooldown;
    return {
      length,
      needed: rules.restoreNeeds,
      until: addDays(lostDay, rules.restoreDays),
      available: !cooling,
      reason: cooling
        ? `You can restore one streak every ${rules.restoreCooldown} days. Next on ${addDays(s.restoreUsedDay!, rules.restoreCooldown)}.`
        : null,
    };
  };
  if (s.current === 0 && s.lost)
    return {
      current: 0,
      status: 'lost',
      freezesPending: 0,
      restore: restoreFor(s.lost.length, s.lost.day),
    };
  if (!s.lastDay || s.current === 0)
    return { current: 0, status: 'none', freezesPending: 0, restore: null };
  const paused = !!brk && today >= brk.from && today <= brk.until;
  const protectedToday = !paused && excusedDay(today, brk);
  const gap = dayDiff(s.lastDay, today);
  if (gap <= 0) {
    // Done today. A streak restarted today after a loss may still be restorable.
    const restore =
      s.lost && s.current <= rules.restoreDays + 1 ? restoreFor(s.lost.length, s.lost.day) : null;
    return {
      current: s.current,
      status: 'done',
      freezesPending: 0,
      restore: todayCount > 0 ? restore : null,
    };
  }
  if (paused) return { current: s.current, status: 'paused', freezesPending: 0, restore: null };
  const missed = gap - 1 - breakDaysBetween(s.lastDay, today, brk);
  if (missed <= 0)
    return {
      current: s.current,
      status: protectedToday ? 'protected' : 'at_risk',
      freezesPending: 0,
      restore:
        s.lost && s.current <= rules.restoreDays + 1 ? restoreFor(s.lost.length, s.lost.day) : null,
    };
  if (missed <= s.freezes)
    return { current: s.current, status: 'frozen', freezesPending: missed, restore: null };
  return {
    current: 0,
    status: 'lost',
    freezesPending: 0,
    restore: restoreFor(s.current, brokenOn(s, brk)),
  };
}

/**
 * Bring a lost run back: the old run plus the days since. The missed days are remembered in
 * `recoveredDays` and never counted. With `byActivity` it needs `restoreNeeds` actions today;
 * otherwise (points, token or approval) the streak comes back as it was, still to do today.
 * Returns null when the rules don't allow it.
 */
export function restoreStreak(
  s: StreakState,
  today: string,
  todayCount: number,
  rules: StreakRules = DEFAULT_STREAK_RULES,
  byActivity = true,
): StreakState | null {
  if (!s.lost || !s.lastDay) return null;
  if (byActivity && (s.lastDay !== today || todayCount < rules.restoreNeeds)) return null;
  if (dayDiff(s.lost.day, today) > rules.restoreDays) return null;
  if (s.restoreUsedDay && dayDiff(s.restoreUsedDay, today) < rules.restoreCooldown) return null;
  const current = s.lost.length + s.current;
  // Without a restart the run ends yesterday, so today still has to be done.
  const lastDay = s.current > 0 ? s.lastDay : addDays(today, -1);
  const firstNew = s.current > 0 ? addDays(s.lastDay, -(s.current - 1)) : today;
  const recovered: string[] = [];
  for (let d = s.lost.day; d < firstNew; d = addDays(d, 1)) recovered.push(d);
  return {
    ...s,
    current,
    lastDay,
    longest: Math.max(s.longest, current),
    longestDay: current >= s.longest ? today : (s.longestDay ?? null),
    lost: null,
    restoreUsedDay: today,
    recoveredDays: [...(s.recoveredDays ?? []), ...recovered].slice(-30),
  };
}

// ─── XP and levels ────────────────────────────────────────────────────────────

export const XP_RULES = {
  status: 20,
  content: 30,
  game: 10,
  gameWin: 10,
  learning: 15,
  engagement: 5,
  community: 10,
  friend: 5,
  chat: 5,
  calls: 15,
  meetings: 25,
  work: 15,
  network: 15,
  group: 5,
  /** Opening the app keeps its own check-in streak, and pays nothing (Kunal, 2026-12-30). */
  login: 0,
  /** Streak day completed (any kind), on top of the action itself. */
  streakDay: 5,
} as const;
/** Most XP a person can earn in a day from activity (milestone bonuses are on top). */
export const XP_DAILY_CAP = 300;
export const MAX_LEVEL = 50;

/** Total XP needed to reach a level (level 1 = 0, level 2 = 100, 3 = 300, 10 = 4,500). */
export function xpForLevel(level: number): number {
  const l = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  return 50 * l * (l - 1);
}
export function levelFor(xp: number): number {
  let l = 1;
  while (l < MAX_LEVEL && xp >= xpForLevel(l + 1)) l++;
  return l;
}
export const LEVEL_TIERS = [
  { id: 'spark', title: 'Spark', from: 1, emoji: '✨', color: '#fbbf24' },
  { id: 'flame', title: 'Flame', from: 5, emoji: '🔥', color: '#f97316' },
  { id: 'blaze', title: 'Blaze', from: 10, emoji: '☄️', color: '#ef4444' },
  { id: 'inferno', title: 'Inferno', from: 20, emoji: '🌋', color: '#db2777' },
  { id: 'legend', title: 'Legend', from: 35, emoji: '👑', color: '#c4693d' },
] as const;
/** A recognition level: the title people carry for their points level. */
export interface LevelTier {
  id: string;
  title: string;
  from: number;
  emoji: string;
  color: string;
}
/**
 * Recognition levels (docs/streaks.md → Levels). The Console can change them. `LEVEL_TIERS`
 * above stays for the level badges people already earned.
 */
export const RECOGNITION_LEVELS: readonly LevelTier[] = [
  { id: 'rising-star', title: 'Rising Star', from: 1, emoji: '🌟', color: '#63ab89' },
  { id: 'builder', title: 'Consistency Builder', from: 3, emoji: '🧱', color: '#10b981' },
  { id: 'momentum', title: 'Momentum Master', from: 6, emoji: '⚡', color: '#bd6236' },
  { id: 'champion', title: 'Streak Champion', from: 10, emoji: '🏆', color: '#f97316' },
  { id: 'elite', title: 'Elite Achiever', from: 15, emoji: '💎', color: '#ec4899' },
  { id: 'legendary', title: 'Legendary Performer', from: 22, emoji: '🐉', color: '#c4693d' },
  { id: 'hall-of-fame', title: 'Hall of Fame', from: 32, emoji: '👑', color: '#eab308' },
];
export function tierFor(
  level: number,
  levels: readonly LevelTier[] = RECOGNITION_LEVELS,
): LevelTier {
  return levels.reduce(
    (best, t) => (level >= t.from && t.from >= best.from ? t : best),
    levels[0]!,
  );
}
const MILESTONE_POINTS: Record<number, number> = {
  3: 5,
  7: 10,
  14: 20,
  30: 50,
  50: 75,
  100: 125,
  180: 200,
  365: 300,
};
/** What a milestone of one activity's streak pays, as long as nobody set it otherwise. */
export const milestoneBonus = (
  days: number,
  set: readonly { days: number; points: number }[] = [],
) => set.find((m) => m.days === days)?.points ?? MILESTONE_POINTS[days] ?? 0;

export interface XpProgress {
  total: number;
  today: number;
  cap: number;
  level: number;
  tier: LevelTier;
  /** XP at the start of this level and needed for the next (null at the top). */
  levelStart: number;
  nextLevel: number | null;
}
export function xpProgress(
  total: number,
  today: number,
  cap = XP_DAILY_CAP,
  levels: readonly LevelTier[] = RECOGNITION_LEVELS,
): XpProgress {
  const level = levelFor(total);
  return {
    total,
    today,
    cap,
    level,
    tier: tierFor(level, levels),
    levelStart: xpForLevel(level),
    nextLevel: level >= MAX_LEVEL ? null : xpForLevel(level + 1),
  };
}

// ─── badges ───────────────────────────────────────────────────────────────────

export const BADGE_GROUPS = [
  { id: 'ranks', title: 'Streak ranks' },
  { id: 'categories', title: 'Achievement categories' },
  { id: 'streaks', title: 'Streaks' },
  { id: 'friends', title: 'Friend streaks' },
  { id: 'creator', title: 'Creator' },
  { id: 'games', title: 'Games' },
  { id: 'community', title: 'Community' },
  { id: 'levels', title: 'Levels' },
  { id: 'challenges', title: 'Challenges' },
] as const;
export type BadgeGroup = (typeof BADGE_GROUPS)[number]['id'];

export type BadgeRarity = 'common' | 'rare' | 'epic' | 'legendary';
export interface BadgeInfo {
  id: string;
  group: BadgeGroup;
  title: string;
  description: string;
  emoji: string;
  rarity: BadgeRarity;
  color: string;
}

/** Ranks of the SampConnect streak. Kept for good once reached. The Console can edit them. */
export const STREAK_RANKS: readonly StreakRank[] = [
  {
    days: 3,
    title: 'Spark Starter',
    description: 'Three days in a row. The flame is lit.',
    emoji: '✨',
    color: '#f59e0b',
    points: 15,
  },
  {
    days: 7,
    title: 'Daily Dynamo',
    description: 'A full week without missing a day.',
    emoji: '⚡',
    color: '#f97316',
    points: 35,
  },
  {
    days: 14,
    title: 'Consistency Keeper',
    description: 'Two weeks in a row. This is a habit now.',
    emoji: '🔥',
    color: '#ea580c',
    points: 75,
  },
  {
    days: 30,
    title: 'Momentum Builder',
    description: 'A whole month, every single day.',
    emoji: '🚀',
    color: '#dc2626',
    points: 200,
  },
  {
    days: 60,
    title: 'Streak Warrior',
    description: 'Two months in a row. Nothing stops you.',
    emoji: '🛡️',
    color: '#be123c',
    points: 300,
  },
  {
    days: 100,
    title: 'Unstoppable Force',
    description: 'One hundred days in a row.',
    emoji: '☄️',
    color: '#a04819',
    points: 400,
  },
  {
    days: 365,
    title: 'Eternal Flame',
    description: 'Every day for a year. Almost nobody gets here.',
    emoji: '👑',
    color: '#068456',
    points: 500,
  },
];
/** The titles before December 2026: saved rules that still hold them get the new ones. */
const FORMER_STREAK_TITLES = [
  'Getting Started',
  'Consistency Rookie',
  'Consistency Pro',
  'Streak Champion',
  'Dedicated Member',
  'Elite Performer',
  'Legendary Member',
  'Ultimate Streak Legend',
];
export const streakRanksOf = (saved: StreakRank[] | undefined): StreakRank[] =>
  !saved?.length || saved.every((r) => FORMER_STREAK_TITLES.includes(r.title))
    ? STREAK_RANKS.map((r) => ({ ...r }))
    : saved;
export interface StreakRank {
  days: number;
  title: string;
  description: string;
  emoji: string;
  color: string;
  /** One-time bonus points. */
  points: number;
}
export const rankBadgeId = (days: number) => `rank-${days}`;
export const rarityOf = (days: number): BadgeRarity =>
  days >= 180 ? 'legendary' : days >= 50 ? 'epic' : days >= 14 ? 'rare' : 'common';

export const rankBadge = (r: StreakRank): BadgeInfo => ({
  id: rankBadgeId(r.days),
  group: 'ranks',
  title: r.title,
  description: `${r.description} Awarded for a ${r.days}-day SampConnect streak.`,
  emoji: r.emoji,
  rarity: rarityOf(r.days),
  color: r.color,
});

function buildBadges(): BadgeInfo[] {
  const out: BadgeInfo[] = STREAK_RANKS.map(rankBadge);
  for (const k of STREAK_KINDS) {
    const info = STREAK_INFO[k];
    for (const m of STREAK_MILESTONES)
      out.push({
        id: `streak-${k}-${m}`,
        group: 'streaks',
        title: `${info.title}: ${m} days`,
        description: `Kept your ${streakName(info.title)} for ${m} days in a row.`,
        emoji: info.emoji,
        rarity: rarityOf(m),
        color: info.color,
      });
  }
  for (const m of FRIEND_MILESTONES)
    out.push({
      id: `friend-${m}`,
      group: 'friends',
      title: `${m}-day friend streak`,
      description: `You and a friend messaged each other ${m} days in a row.`,
      emoji: m >= 100 ? '💯' : m >= 30 ? '💞' : '🔥',
      rarity: rarityOf(m),
      color: '#f97316',
    });
  out.push(
    {
      id: 'creator-week',
      group: 'creator',
      title: 'Weekly creator',
      description: 'Published 3 posts in one week.',
      emoji: '🗓️',
      rarity: 'common',
      color: '#bd6236',
    },
    {
      id: 'creator-month',
      group: 'creator',
      title: 'Monthly maker',
      description: 'Published 10 posts in one month.',
      emoji: '📚',
      rarity: 'rare',
      color: '#a74f21',
    },
    {
      id: 'games-wins-5',
      group: 'games',
      title: 'Hot hand',
      description: 'Won 5 games in a row.',
      emoji: '🎯',
      rarity: 'rare',
      color: '#f59e0b',
    },
    {
      id: 'games-wins-10',
      group: 'games',
      title: 'Ten straight',
      description: 'Won 10 games in a row.',
      emoji: '🏆',
      rarity: 'epic',
      color: '#d97706',
    },
    {
      id: 'community-first',
      group: 'community',
      title: 'Joined the conversation',
      description: 'Took part in a community for the first time.',
      emoji: '🙌',
      rarity: 'common',
      color: '#fdc943',
    },
    {
      id: 'restored',
      group: 'streaks',
      title: 'Comeback',
      description: 'Restored a lost streak.',
      emoji: '🦅',
      rarity: 'common',
      color: '#5f776b',
    },
  );
  for (const t of LEVEL_TIERS)
    if (t.from > 1)
      out.push({
        id: `level-${t.id}`,
        group: 'levels',
        title: `${t.title} tier`,
        description: `Reached level ${t.from}.`,
        emoji: t.emoji,
        rarity:
          t.from >= 35 ? 'legendary' : t.from >= 20 ? 'epic' : t.from >= 10 ? 'rare' : 'common',
        color: t.color,
      });
  return out;
}
export const REWARD_BADGES: readonly BadgeInfo[] = buildBadges();
export function badgeInfo(id: string): BadgeInfo | null {
  return REWARD_BADGES.find((b) => b.id === id) ?? null;
}

// ─── preferences ──────────────────────────────────────────────────────────────

/**
 * everyone: public; connections: my network (connections and colleagues); accepted: accepted
 * connections only; only_me: private. What each lets through: `maySeeAchievements`.
 */
export const STREAK_AUDIENCES = ['everyone', 'connections', 'accepted', 'only_me'] as const;
export type StreakAudience = (typeof STREAK_AUDIENCES)[number];
export const LEADERBOARD_AUDIENCES = ['everyone', 'connections', 'off'] as const;

export const StreakPrefsSchema = z.object({
  /** Who sees my streaks, level and badges on my profile. */
  visibility: z.enum(STREAK_AUDIENCES).default('connections'),
  /** Show my badges on my profile (streak counts follow `visibility`). */
  showBadges: z.boolean().default(true),
  /** Where I appear on leaderboards. */
  leaderboard: z.enum(LEADERBOARD_AUDIENCES).default('connections'),
  /** One reminder a day when a streak of 3+ days would end tonight. */
  reminders: z.boolean().default(true),
  /** Local hour for the reminder. */
  reminderHour: z.number().int().min(6).max(23).default(19),
  /** Tell me (at most once a week) when I climb the weekly leaderboard. */
  boardAlerts: z.boolean().default(true),
  /** Full-screen celebrations for milestones and level-ups. */
  celebrations: z.boolean().default(true),
  /** Streak kinds I don't want tracked (never counted, never reminded). */
  off: z.array(StreakKindSchema).max(STREAK_KINDS.length).default([]),
  /** Show friend streak flames in chats. */
  friendStreaks: z.boolean().default(true),
  /** My milestones appear in StreakSphere (to the people `visibility` allows). */
  feed: z.boolean().default(true),
  /** Who may react, comment and challenge me. */
  interactions: z.enum(['everyone', 'connections', 'nobody']).default('everyone'),
  /** News about people I am connected to or track: as it happens, in one summary, or never. */
  friendNews: z.enum(['instant', 'daily', 'weekly', 'off']).default('instant'),
  /** The version of the rewards policy I was shown (rewards-policy.ts). */
  rewardsPolicy: z.string().max(20).default(''),
  /** Badges shown first on my achievement profile. */
  showcase: z.array(z.string().max(60)).max(6).default([]),
});
export type StreakPrefs = z.infer<typeof StreakPrefsSchema>;
export const DEFAULT_STREAK_PREFS: StreakPrefs = StreakPrefsSchema.parse({});
export const UpdateStreakPrefsSchema = StreakPrefsSchema.partial().strict();
export type UpdateStreakPrefs = z.input<typeof UpdateStreakPrefsSchema>;

export const StartBreakSchema = z.object({ days: z.number().int().min(1).max(MAX_BREAK_DAYS) });

// ─── sharing ──────────────────────────────────────────────────────────────────

/**
 * Share a streak, badge or level as a 24-hour status (an achievement card). The server writes
 * the words from your real numbers, so nobody can share a streak they don't have.
 */
export const ShareStreakSchema = z
  .object({
    what: z.enum(['flame', 'streak', 'badge', 'level']),
    kind: StreakIdSchema.optional(),
    badgeId: z.string().max(60).optional(),
    audience: z.enum(['public', 'connections', 'followers']).default('connections'),
  })
  .strict();
export type ShareStreakInput = z.input<typeof ShareStreakSchema>;

/** The words of a shared achievement card. Pure: the API and tests use it. */
export function shareText(
  input: { what: 'flame' | 'streak' | 'badge' | 'level'; kind?: StreakId; badgeId?: string },
  facts: {
    flame: number;
    level: number;
    streaks: { kind: StreakId; current: number; longest: number }[];
    badges: string[];
    /** Badges set in the Console (ranks, challenges), as they were earned. */
    badgeInfo?: (id: string) => BadgeInfo | null;
    /** Their recognition level (the Console may have changed the titles). */
    tier?: LevelTier;
  },
): string | null {
  const tier = facts.tier ?? tierFor(facts.level);
  const tail = `Level ${facts.level} ${tier.emoji} ${tier.title} · #SampConnectStreaks`;
  switch (input.what) {
    case 'flame':
      return facts.flame > 0 ? `🔥 ${facts.flame}-day flame on SampConnect! ${tail}` : null;
    case 'streak': {
      const s = facts.streaks.find((x) => x.kind === input.kind);
      if (!s || s.current <= 0) return null;
      const info = streakInfo(s.kind);
      return `${info.emoji} ${s.current}-day ${streakName(info.title)} 🔥 (best ${Math.max(s.longest, s.current)}). ${tail}`;
    }
    case 'badge': {
      if (!input.badgeId || !facts.badges.includes(input.badgeId)) return null;
      const b = facts.badgeInfo?.(input.badgeId) ?? badgeInfo(input.badgeId);
      return b ? `${b.emoji} I earned the “${b.title}” badge on SampConnect! ${tail}` : null;
    }
    case 'level':
      return `${tier.emoji} I reached level ${facts.level} (${tier.title}) on SampConnect! #SampConnectStreaks`;
  }
}

// ─── wire shapes ──────────────────────────────────────────────────────────────

export type StreakDayState =
  'done' | 'frozen' | 'paused' | 'protected' | 'recovered' | 'missed' | 'today';

export interface StreakView {
  kind: StreakId;
  title: string;
  emoji: string;
  color: string;
  rule: string;
  current: number;
  longest: number;
  status: StreakStatus;
  todayCount: number;
  perDay: number;
  freezes: number;
  freezesPending: number;
  totalDays: number;
  completedRuns: number;
  nextMilestone: number | null;
  /** `pending`: a recovery request is waiting for an answer. */
  restore: (NonNullable<StreakLook['restore']> & { pending?: boolean }) | null;
  /** The run that ended last, while no new one has passed it: "beat your record". */
  lost: { length: number; day: string } | null;
  /** When the last qualifying action was counted. */
  lastAt: string | null;
  /** Turned off by the person. */
  off: boolean;
  /** Last 14 days, oldest first. */
  recent: { day: string; state: StreakDayState }[];
}

export interface FriendStreakView {
  conversationId: string;
  otherUserId: string;
  name: string;
  avatarUrl: string | null;
  current: number;
  longest: number;
  status: 'done' | 'at_risk' | 'waiting_them' | 'waiting_you' | 'none';
}

export interface EarnedBadge extends BadgeInfo {
  earnedAt: string;
}

export interface StreakCelebration {
  id: string;
  kind:
    | 'milestone'
    | 'level'
    | 'badge'
    | 'restored'
    | 'friend'
    /** Today's activity is done: the SampConnect streak grew by a day. */
    | 'daily'
    /** A streak ended: `value` is how long it was. */
    | 'broken'
    /** A freeze covered a missed day. */
    | 'frozen'
    | 'rank'
    /** A new Games or Brain Arena rank: `value` is the rank (1-10), `art` its emblem. */
    | 'rank_games'
    | 'rank_brain'
    /** A game achievement: `value` is what it paid. */
    | 'achievement'
    | 'challenge';
  title: string;
  body: string;
  emoji: string;
  color: string;
  value: number;
  at: string;
  /** Which streak it is about (broken, daily, frozen, restored, milestone). */
  streak?: StreakId;
  /** The emblem of a new rank or streak title. */
  art?: number;
}

/** What the app shows right after it happens, on any screen (GET /v1/streaks/moments). */
export interface StreakMoments {
  celebrations: StreakCelebration[];
  /** The streaks that ended, to offer bringing them back. */
  lost: StreakView[];
  recovery: { method: 'activity' | 'points' | 'token' | 'approval'; cost: number };
  /** Celebration effect from the rewards locker. */
  effect: string;
}

export interface DailyMission {
  id: string;
  kind: ActivityId | 'friend';
  title: string;
  emoji: string;
  done: boolean;
  progress: number;
  goal: number;
  xp: number;
  /** Where the app should take the person (a module id or route hint). */
  open:
    | 'status'
    | 'compose'
    | 'games'
    | 'daily'
    | 'feed'
    | 'communities'
    | 'messages'
    | 'calls'
    | 'meetings'
    | 'work'
    | 'people';
}

export interface StreaksOverview {
  tz: string;
  today: string;
  /** The whole system is on (Console). */
  enabled: boolean;
  /** The SampConnect streak: any activity, every day. */
  overall: StreakView;
  /** Activities finished today, and how many a day needs. */
  todayDone: { done: number; needs: number };
  /** When today's streak day ends (your time zone, with the grace period). */
  endsAt: string;
  rank: StreakRank | null;
  /** The whole ladder, with the date each rank was reached. */
  ranks: (StreakRank & { earnedAt: string | null })[];
  /** Recovery tokens you hold. */
  tokens: number;
  rules: PublicEngagementRules;
  challenges: StreakChallengeView[];
  streaks: StreakView[];
  friends: FriendStreakView[];
  xp: XpProgress;
  badges: EarnedBadge[];
  missions: DailyMission[];
  celebrations: StreakCelebration[];
  breakMode: { from: string; until: string; nextAllowed: string | null } | null;
  breakNextAllowed: string | null;
  winRun: number;
  bestWinRun: number;
  prefs: StreakPrefs;
  /** Days of the SampConnect streak (the big flame number). */
  flame: number;
  /** Rewards locker choices (frame, flair, celebration effect). */
  equipped: LockerEquipped;
  /** Every recognition level, for the ladder. */
  levels: LevelTier[];
  /** The achievement categories that are on, with your badge in each. */
  categories: (BadgeInfo & { badgeDays: number; earnedAt: string | null })[];
  /** Which social features are on (Console). */
  social: StreakSocialConfig;
  /** False while you follow the default for who sees your achievements. */
  visibilityChosen: boolean;
}

export interface PublicStreaks {
  userId: string;
  /** False when their privacy hides it from you. */
  visible: boolean;
  level: number | null;
  tier: LevelTier | null;
  flame: number;
  streaks: {
    kind: StreakKind;
    title: string;
    emoji: string;
    color: string;
    current: number;
    longest: number;
  }[];
  badges: EarnedBadge[];
  totalCompleted: number;
  /** Their profile frame and flair (rewards locker), when their streaks are visible to you. */
  frame: string | null;
  flair: string | null;
  /** Highest rank ever reached (kept after a streak ends). */
  rank: StreakRank | null;
  /** Your friend streak with them, if any. */
  withYou: number;
}

export interface ActivityDay {
  day: string;
  xp: number;
  counts: Partial<Record<ActivityId | 'friend', number>>;
}

export const STREAK_BOARDS = [
  'xp',
  'streak',
  'consistent',
  'badges',
  'games',
  'publishing',
  'learning',
  'community',
] as const;
export type StreakBoard = (typeof STREAK_BOARDS)[number];
export const STREAK_BOARD_PERIODS = ['day', 'week', 'month', 'all'] as const;
export type StreakBoardPeriod = (typeof STREAK_BOARD_PERIODS)[number];
/** Boards that only have one (all-time) table. */
export const ALL_TIME_BOARDS: readonly StreakBoard[] = ['streak', 'badges'];
export const STREAK_BOARD_CIRCLES = ['connections', 'workspace', 'group', 'everyone'] as const;
export type StreakBoardCircle = (typeof STREAK_BOARD_CIRCLES)[number];
export const STREAK_BOARD_INFO: Record<
  StreakBoard,
  { title: string; emoji: string; unit: string }
> = {
  xp: { title: 'Overall XP', emoji: '⚡', unit: 'XP' },
  streak: { title: 'Longest active streak', emoji: '🔥', unit: 'days' },
  consistent: { title: 'Most consistent', emoji: '📆', unit: 'active days' },
  badges: { title: 'Achievements', emoji: '🏅', unit: 'badges' },
  games: { title: 'Games', emoji: '🎮', unit: 'SC' },
  publishing: { title: 'Publishing', emoji: '✍️', unit: 'SC' },
  learning: { title: 'Learning', emoji: '🧠', unit: 'SC' },
  community: { title: 'Community', emoji: '👥', unit: 'SC' },
};
export const StreakLeaderboardQuerySchema = z.object({
  board: z.enum(STREAK_BOARDS).default('xp'),
  period: z.enum(STREAK_BOARD_PERIODS).default('week'),
  circle: z.enum(STREAK_BOARD_CIRCLES).default('connections'),
  /** The chat to compare within, for `circle=group` (you must be in it). */
  group: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .optional(),
  /** One achievement category instead of a board: days its activities were finished. */
  category: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .optional(),
  /** Only people whose name or @handle contains this. */
  q: z.string().trim().max(60).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export interface StreakLeaderboardRow {
  userId: string;
  name: string;
  avatarUrl: string | null;
  score: number;
  rank: number;
  level: number;
  me: boolean;
  /** @handle on the SampConnect Network, when they have one. */
  handle: string | null;
  /** SampConnect streak now. */
  streak: number;
  badges: number;
  title: { title: string; emoji: string; color: string } | null;
  /** Places gained (+) or lost (−) since yesterday; null when they weren't on it. */
  move: number | null;
  /** Longest SampConnect streak ever, and how today stands. */
  longest: number;
  status: StreakStatus;
  /** Lifetime points. */
  points: number;
  /** Recognition level. */
  tier: LevelTier;
  /** The newest badge and up to three to show. */
  latest: { title: string; emoji: string; at: string } | null;
  topBadges: { title: string; emoji: string; color: string }[];
  /** Seen from a work account: the profile opens on the Connect side. */
  outside: boolean;
}
export interface StreakLeaderboard {
  board: StreakBoard;
  period: StreakBoardPeriod;
  circle: StreakBoardCircle;
  /** Periods are UTC: days from 00:00 UTC, weeks from Monday. */
  periodKey: string;
  rows: StreakLeaderboardRow[];
  me: StreakLeaderboardRow | null;
  /** Your own setting hides you from this circle. */
  hiddenByPrefs: boolean;
  /** Set when the board is one achievement category. */
  category: { id: string; label: string; emoji: string; color: string } | null;
}

/** Leaderboard period key (UTC). */
export function periodKey(period: StreakBoardPeriod, at = new Date()): string {
  const d = at.toISOString().slice(0, 10);
  if (period === 'all') return 'all';
  if (period === 'day') return d;
  if (period === 'month') return d.slice(0, 7);
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return `w${x.toISOString().slice(0, 10)}`;
}

// ─── rewards locker ───────────────────────────────────────────────────────────

/**
 * Cosmetic rewards (docs/streaks.md → Rewards locker): profile frames around your photo,
 * a flair chip beside your name and the confetti of your celebrations. Earned with levels and
 * badges, checked on the server, never bought, never lost (a lost streak keeps its badge).
 */
export const LOCKER_KINDS = ['frame', 'flair', 'effect'] as const;
export type LockerKind = (typeof LOCKER_KINDS)[number];
/** Unlocked by a level, a badge, or redeemed with points (docs/streaks.md → Rewards). */
export type LockerUnlock = { level: number } | { badge: string } | { points: number };

export interface LockerItem {
  id: string;
  kind: LockerKind;
  title: string;
  emoji: string;
  /** frame: CSS conic/linear gradient stops; flair: chip colour; effect: confetti colours. */
  colors: readonly string[];
  unlock: LockerUnlock;
}

const item = (
  id: string,
  kind: LockerKind,
  title: string,
  emoji: string,
  colors: readonly string[],
  unlock: LockerUnlock,
): LockerItem => ({ id, kind, title, emoji, colors, unlock });

export const LOCKER_ITEMS: readonly LockerItem[] = [
  // Frames: an animated ring around your profile photo.
  item('frame-spark', 'frame', 'Spark ring', '✨', ['#fde68a', '#fbbf24', '#f59e0b'], { level: 2 }),
  item('frame-flame', 'frame', 'Flame ring', '🔥', ['#fb923c', '#f97316', '#ef4444'], { level: 5 }),
  item('frame-blaze', 'frame', 'Blaze ring', '☄️', ['#f43f5e', '#ef4444', '#f59e0b'], {
    level: 10,
  }),
  item('frame-inferno', 'frame', 'Inferno ring', '🌋', ['#db2777', '#ad5427', '#f97316'], {
    level: 20,
  }),
  item('frame-legend', 'frame', 'Legend crown', '👑', ['#c4693d', '#fbbf24', '#fdc943'], {
    level: 35,
  }),
  item('frame-ice', 'frame', 'Ice ring', '❄️', ['#ddf6e9', '#fdc943', '#189060'], {
    badge: 'restored',
  }),
  item('frame-bestie', 'frame', 'Bestie hearts', '💞', ['#f9a8d4', '#ec4899', '#f43f5e'], {
    badge: 'friend-30',
  }),
  item('frame-gamer', 'frame', 'Arcade neon', '🎮', ['#22c55e', '#fdc943', '#c4693d'], {
    badge: 'games-wins-10',
  }),
  item('frame-month', 'frame', 'Golden month', '🏆', ['#fef3c7', '#f59e0b', '#b45309'], {
    badge: 'streak-status-30',
  }),
  // Flair: a chip beside your name.
  item('flair-on-fire', 'flair', 'On fire', '🔥', ['#f97316'], { badge: 'streak-status-7' }),
  item('flair-creator', 'flair', 'Creator', '✍️', ['#bd6236'], { badge: 'streak-content-7' }),
  item('flair-gamer', 'flair', 'Gamer', '🎮', ['#f59e0b'], { badge: 'streak-games-7' }),
  item('flair-brainiac', 'flair', 'Brainiac', '🧠', ['#63ab89'], { badge: 'streak-learning-7' }),
  item('flair-hype', 'flair', 'Hype squad', '🙌', ['#10b981'], { badge: 'streak-engagement-7' }),
  item('flair-community', 'flair', 'Community hero', '🤝', ['#fdc943'], {
    badge: 'streak-community-7',
  }),
  item('flair-bestie', 'flair', 'Best friends', '💞', ['#ec4899'], { badge: 'friend-7' }),
  item('flair-champion', 'flair', 'Champion', '🏅', ['#eab308'], { badge: 'games-wins-5' }),
  item('flair-legend', 'flair', 'Legend', '👑', ['#c4693d'], { level: 35 }),
  // Celebration effects: the confetti of your milestone moments.
  item(
    'effect-classic',
    'effect',
    'Classic confetti',
    '🎉',
    ['#f97316', '#ec4899', '#bd6236', '#22c55e', '#facc15'],
    { level: 1 },
  ),
  item('effect-gold', 'effect', 'Gold rush', '🪙', ['#fde68a', '#facc15', '#f59e0b', '#fff7ed'], {
    level: 10,
  }),
  item(
    'effect-hearts',
    'effect',
    'Love burst',
    '💖',
    ['#fda4af', '#f43f5e', '#ec4899', '#fed79f'],
    { badge: 'friend-3' },
  ),
  item('effect-aurora', 'effect', 'Aurora', '🌌', ['#fdc943', '#61aa87', '#c4693d', '#34d399'], {
    level: 20,
  }),
  item('effect-neon', 'effect', 'Neon night', '⚡', ['#22c55e', '#fdc943', '#febd56', '#facc15'], {
    badge: 'streak-games-30',
  }),
  // Ranks of the SampConnect streak.
  item('frame-champion', 'frame', 'Champion ring', '🏆', ['#fef08a', '#f59e0b', '#f97316'], {
    badge: 'rank-30',
  }),
  item('frame-elite', 'frame', 'Elite ring', '🚀', ['#f9a8d4', '#ec4899', '#fdc943'], {
    badge: 'rank-100',
  }),
  item('flair-ultimate', 'flair', 'Ultimate legend', '👑', ['#ca8a04'], { badge: 'rank-365' }),
  // Redeemed with points (Rewards → Redeem). Spending points never lowers your level.
  item('frame-sunset', 'frame', 'Sunset ring', '🌅', ['#fdba74', '#fb7185', '#febd56'], {
    points: 400,
  }),
  item('frame-ocean', 'frame', 'Ocean ring', '🌊', ['#67e8f9', '#0ea5e9', '#1d4ed8'], {
    points: 600,
  }),
  item('frame-galaxy', 'frame', 'Galaxy ring', '🪐', ['#1d4737', '#a74f21', '#febd56'], {
    points: 1200,
  }),
  item('flair-coffee', 'flair', 'Coffee powered', '☕', ['#92400e'], { points: 200 }),
  item('flair-star', 'flair', 'Rising star', '🌟', ['#ca8a04'], { points: 250 }),
  item('flair-rocket', 'flair', 'To the moon', '🚀', ['#068456'], { points: 350 }),
  item('effect-candy', 'effect', 'Candy pop', '🍬', ['#f9a8d4', '#d0ebdd', '#fde68a', '#febd56'], {
    points: 300,
  }),
  item('effect-snow', 'effect', 'Snowfall', '❄️', ['#ffffff', '#ddf6e9', '#feda86', '#b0e2c8'], {
    points: 500,
  }),
];

export const DEFAULT_EFFECT = 'effect-classic';

export function lockerItem(id: string | null | undefined): LockerItem | null {
  return (id && LOCKER_ITEMS.find((i) => i.id === id)) || null;
}

/** Pure: is this item unlocked for someone with this level, badge ids and redeemed items? */
export function isUnlocked(
  i: LockerItem,
  level: number,
  badges: readonly string[],
  owned: readonly string[] = [],
): boolean {
  if ('points' in i.unlock) return owned.includes(i.id);
  return 'level' in i.unlock ? level >= i.unlock.level : badges.includes(i.unlock.badge);
}

/** How to unlock an item, in plain words. */
export function unlockText(i: LockerItem): string {
  if ('points' in i.unlock) return `Redeem for ${i.unlock.points} SC`;
  if ('level' in i.unlock) return `Reach level ${i.unlock.level}`;
  const b = badgeInfo(i.unlock.badge);
  return b ? `Earn the “${b.title}” badge` : 'Keep your streaks going';
}

export interface LockerEquipped {
  frame: string | null;
  flair: string | null;
  effect: string;
}
export const EquipLockerSchema = z
  .object({
    frame: z.string().max(40).nullable().optional(),
    flair: z.string().max(40).nullable().optional(),
    effect: z.string().max(40).optional(),
  })
  .strict();
export type EquipLocker = z.input<typeof EquipLockerSchema>;

export interface LockerView {
  items: (LockerItem & { unlocked: boolean; how: string; cost: number | null })[];
  equipped: LockerEquipped;
  unlockedCount: number;
}

/** Pure: the locker for someone (unlocked flags, and only unlocked items stay equipped). */
export function lockerFor(
  level: number,
  badges: readonly string[],
  equipped: Partial<LockerEquipped> | null | undefined,
  owned: readonly string[] = [],
): LockerView {
  const items = LOCKER_ITEMS.map((i) => ({
    ...i,
    unlocked: isUnlocked(i, level, badges, owned),
    how: unlockText(i),
    cost: 'points' in i.unlock ? i.unlock.points : null,
  }));
  const ok = (id: string | null | undefined, kind: LockerKind) => {
    const it = items.find((x) => x.id === id && x.kind === kind);
    return it?.unlocked ? it.id : null;
  };
  return {
    items,
    equipped: {
      frame: ok(equipped?.frame, 'frame'),
      flair: ok(equipped?.flair, 'flair'),
      effect: ok(equipped?.effect, 'effect') ?? DEFAULT_EFFECT,
    },
    unlockedCount: items.filter((i) => i.unlocked).length,
  };
}

// ─── community challenges ─────────────────────────────────────────────────────

/**
 * A community's weekly challenge: together, members keep the conversation going. Each member
 * counts once a day per group (real messages of 15+ characters), so spam can't fill it.
 */
export interface CommunityChallenge {
  communityId: string;
  /** Monday of this week (UTC). */
  weekStart: string;
  goal: number;
  progress: number;
  done: boolean;
  /** Mon..Sun: active members that day. */
  days: { day: string; active: number }[];
  /** Days in a row (up to today) with enough active members. */
  streak: number;
  /** Active members needed for a day to keep the community streak. */
  dayNeeds: number;
  members: number;
}

export const communityGoal = (members: number) => Math.max(10, Math.min(70, members * 2));
export const communityDayNeeds = (members: number) => (members < 6 ? 2 : 3);

/** Pure: builds the challenge from per-day active counts (day → count). */
export function communityChallenge(
  communityId: string,
  counts: Record<string, number>,
  members: number,
  today: string,
): CommunityChallenge {
  const weekStart = periodKey('week', new Date(`${today}T12:00:00Z`)).slice(1);
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(weekStart, i);
    return { day, active: day > today ? 0 : (counts[day] ?? 0) };
  });
  const progress = days.reduce((n, d) => n + d.active, 0);
  const goal = communityGoal(members);
  const needs = communityDayNeeds(members);
  let streak = 0;
  let day = (counts[today] ?? 0) >= needs ? today : addDays(today, -1);
  while ((counts[day] ?? 0) >= needs && streak < 400) {
    streak++;
    day = addDays(day, -1);
  }
  return {
    communityId,
    weekStart,
    goal,
    progress,
    done: progress >= goal,
    days,
    streak,
    dayNeeds: needs,
    members,
  };
}

/** Next milestone after `current` (null past the last). */
export function nextMilestone(
  current: number,
  milestones: readonly number[] = STREAK_MILESTONES,
): number | null {
  return milestones.find((m) => m > current) ?? null;
}

/** Friend streak view status for one side. */
export function friendStatus(
  f: { lastDay: string | null; current: number; today: { day: string; by: string[] } | null },
  me: string,
  today: string,
): FriendStreakView['status'] {
  const by = f.today?.day === today ? f.today.by : [];
  if (f.lastDay === today) return 'done';
  const alive = f.lastDay && dayDiff(f.lastDay, today) === 1 && f.current > 0;
  if (!alive) return by.length ? (by.includes(me) ? 'waiting_them' : 'waiting_you') : 'none';
  if (by.includes(me)) return 'waiting_them';
  if (by.length) return 'waiting_you';
  return 'at_risk';
}

// ─── words shared by web and phone ────────────────────────────────────────────

const shortDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

/** How a lost streak comes back, in plain words. */
export function restoreText(
  r: Pick<StreaksOverview['rules']['recovery'], 'method' | 'cost'>,
  s: Pick<StreakView, 'restore' | 'todayCount' | 'kind'>,
): string {
  if (!s.restore) return '';
  const { needed, until, pending } = s.restore;
  const by = `until ${shortDay(until)}`;
  if (pending) return 'You asked to have it back. SampConnect will decide soon.';
  switch (r.method) {
    case 'points':
      return `Bring it back for ${r.cost} SC, ${by}.`;
    case 'token':
      return `Bring it back with a recovery token, ${by}.`;
    case 'approval':
      return `Ask SampConnect to bring it back, ${by}.`;
    default:
      return s.todayCount >= needed
        ? 'You did enough today. Bring it back!'
        : `${s.kind === 'overall' ? `Finish ${needed} different activities` : `Do it ${needed} times`} in one day to bring it back, ${by}. (${s.todayCount}/${needed} today)`;
  }
}
/** Can Restore be pressed right now? */
export function canRestore(
  method: string,
  s: Pick<StreakView, 'restore' | 'todayCount' | 'status'>,
): boolean {
  if (!s.restore?.available || s.restore.pending) return false;
  return method !== 'activity' || (s.todayCount >= s.restore.needed && s.status === 'done');
}

/** A streak's name inside a sentence: "your chat streak", "your SampConnect streak". */
export function streakName(title: string): string {
  return title.startsWith('SampConnect') ? title : title.toLowerCase();
}

/** The first rank still to earn (after a break that is the one above your best so far). */
export function nextRank(
  data: Pick<StreaksOverview, 'overall' | 'ranks'>,
): StreaksOverview['ranks'][number] | null {
  return data.ranks.find((r) => !r.earnedAt && r.days > data.overall.current) ?? null;
}

/** Where the SampConnect streak stands today, and what to do about it. */
export function overallWords(data: Pick<StreaksOverview, 'overall' | 'ranks' | 'todayDone'>): {
  title: string;
  body: string;
} {
  const o = data.overall;
  const next = nextRank(data);
  switch (o.status) {
    case 'done':
      return {
        title: 'Your streak is safe for today',
        body: next
          ? `${next.days - o.current} more day${next.days - o.current === 1 ? '' : 's'} to ${next.title} ${next.emoji}`
          : 'You reached every rank. Keep the flame alive!',
      };
    case 'at_risk': {
      const left = data.todayDone.needs - data.todayDone.done;
      return {
        title: 'Your streak is waiting for you!',
        body: `Finish ${left > 1 ? `${left} more activities` : 'one activity'} before the day ends to keep your ${o.current}-day streak.`,
      };
    }
    case 'frozen':
      return {
        title: 'A freeze is holding your streak',
        body: 'You missed a day and a freeze covered it. Finish one activity today to keep going.',
      };
    case 'protected':
      return {
        title: 'Today is a protected day',
        body: 'Nobody loses a streak today. An activity still adds a day.',
      };
    case 'paused':
      return { title: 'You are on a break', body: 'Your streak is paused. Nothing is lost.' };
    case 'lost':
      return {
        title: `Your ${o.lost?.length ?? ''}-day streak has ended`,
        body: 'Your badges, rank and SampCoins stay yours. Start again today, stronger.',
      };
    case 'none':
      return {
        title: 'Start your SampConnect streak',
        body: 'Finish one activity today: chat, post, call, connect, finish a task or play.',
      };
  }
}
