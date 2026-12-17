import { z } from 'zod';
import { addDays, dayDiff } from './insights.js';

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
  'login',
] as const;
export type StreakKind = (typeof STREAK_KINDS)[number];
export const StreakKindSchema = z.enum(STREAK_KINDS);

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
    color: '#8b5cf6',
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
    color: '#0ea5e9',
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
    color: '#06b6d4',
    rule: 'Take part in a community: a message of at least 15 characters in one of its groups.',
    perDay: 1,
    mission: 'Say something in a community',
  },
  login: {
    id: 'login',
    title: 'Daily check-in',
    emoji: '📲',
    color: '#6366f1',
    rule: 'Open SampConnect on any device (web or phone). Counted once a day.',
    perDay: 1,
    mission: 'Open SampConnect',
  },
};

/** Days that earn a milestone badge and a celebration. */
export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365] as const;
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
export function streakDayFor(at: Date, tz: string, lastDay: string | null): string {
  const { day, hour } = localDayHour(at, tz);
  const yesterday = addDays(day, -1);
  if (hour < GRACE_HOUR && lastDay !== yesterday && lastDay !== day) {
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
  from: string;
  until: string;
}

/** Days strictly between `a` and `b` that fall in the break window. */
function breakDaysBetween(a: string, b: string, brk: BreakWindow | null | undefined): number {
  if (!brk) return 0;
  let n = 0;
  for (let d = addDays(a, 1); d < b; d = addDays(d, 1)) if (d >= brk.from && d <= brk.until) n++;
  return n;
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
        if (brk && d >= brk.from && d <= brk.until) continue;
        s.frozenDays.push(d);
        left--;
      }
      s.frozenDays = s.frozenDays.slice(-30);
    } else {
      event = 'reset';
      s.lost = { length: s.current, day: addDays(s.lastDay, 1) };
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
  if (s.current % FREEZE_EVERY === 0 && s.freezes < MAX_FREEZES) {
    s.freezes++;
    freezeEarned = true;
  }
  const milestone = (STREAK_MILESTONES as readonly number[]).includes(s.current) ? s.current : null;
  return { state: s, event, milestone, freezeEarned, freezesUsed };
}

export type StreakStatus = 'none' | 'done' | 'at_risk' | 'frozen' | 'paused' | 'lost';

export interface StreakLook {
  /** The streak as it stands today (0 once it's lost). */
  current: number;
  status: StreakStatus;
  /** Freezes that will be used if today is done (missed days so far). */
  freezesPending: number;
  /** A lost streak that can still be restored. */
  restore: { length: number; needed: number; available: boolean; reason: string | null } | null;
}

/** How a streak looks today without any new activity. */
export function lookAt(
  s: StreakState,
  today: string,
  brk?: BreakWindow | null,
  todayCount = 0,
): StreakLook {
  const restoreFor = (length: number, lostDay: string): StreakLook['restore'] => {
    if (length < 2 || dayDiff(lostDay, today) > RESTORE_WINDOW_DAYS) return null;
    const cooling = !!s.restoreUsedDay && dayDiff(s.restoreUsedDay, today) < RESTORE_COOLDOWN_DAYS;
    return {
      length,
      needed: RESTORE_NEEDS,
      available: !cooling,
      reason: cooling
        ? `You can restore one streak every ${RESTORE_COOLDOWN_DAYS} days. Next on ${addDays(s.restoreUsedDay!, RESTORE_COOLDOWN_DAYS)}.`
        : null,
    };
  };
  if (!s.lastDay || s.current === 0)
    return { current: 0, status: 'none', freezesPending: 0, restore: null };
  const paused = !!brk && today >= brk.from && today <= brk.until;
  const gap = dayDiff(s.lastDay, today);
  if (gap <= 0) {
    // Done today. A streak restarted today after a loss may still be restorable.
    const restore =
      s.lost && s.current <= RESTORE_NEEDS ? restoreFor(s.lost.length, s.lost.day) : null;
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
    return { current: s.current, status: 'at_risk', freezesPending: 0, restore: null };
  if (missed <= s.freezes)
    return { current: s.current, status: 'frozen', freezesPending: missed, restore: null };
  return {
    current: 0,
    status: 'lost',
    freezesPending: 0,
    restore: restoreFor(s.current, addDays(s.lastDay, 1)),
  };
}

/**
 * Restore a streak restarted today: the old run plus today's days. Returns null when the rules
 * don't allow it (`todayCount` is how many qualifying actions today).
 */
export function restoreStreak(
  s: StreakState,
  today: string,
  todayCount: number,
): StreakState | null {
  if (!s.lost || s.lastDay !== today || todayCount < RESTORE_NEEDS) return null;
  if (dayDiff(s.lost.day, today) > RESTORE_WINDOW_DAYS) return null;
  if (s.restoreUsedDay && dayDiff(s.restoreUsedDay, today) < RESTORE_COOLDOWN_DAYS) return null;
  const current = s.lost.length + s.current;
  return {
    ...s,
    current,
    longest: Math.max(s.longest, current),
    longestDay: current >= s.longest ? today : (s.longestDay ?? null),
    completedRuns: Math.max(0, s.completedRuns - (s.lost.length >= 3 ? 1 : 0)),
    lost: null,
    restoreUsedDay: today,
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
  /** Daily check-in (opening the app, once a day). */
  login: 5,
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
  { id: 'legend', title: 'Legend', from: 35, emoji: '👑', color: '#a855f7' },
] as const;
export type LevelTier = (typeof LEVEL_TIERS)[number];
export function tierFor(level: number): LevelTier {
  return [...LEVEL_TIERS].reverse().find((t) => level >= t.from) ?? LEVEL_TIERS[0];
}
/** XP bonus for reaching a streak milestone. */
export const milestoneBonus = (days: number) => Math.min(500, days * 10);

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
export function xpProgress(total: number, today: number): XpProgress {
  const level = levelFor(total);
  return {
    total,
    today,
    cap: XP_DAILY_CAP,
    level,
    tier: tierFor(level),
    levelStart: xpForLevel(level),
    nextLevel: level >= MAX_LEVEL ? null : xpForLevel(level + 1),
  };
}

// ─── badges ───────────────────────────────────────────────────────────────────

export const BADGE_GROUPS = [
  { id: 'streaks', title: 'Streaks' },
  { id: 'friends', title: 'Friend streaks' },
  { id: 'creator', title: 'Creator' },
  { id: 'games', title: 'Games' },
  { id: 'community', title: 'Community' },
  { id: 'levels', title: 'Levels' },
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

const rarityOf = (days: number): BadgeRarity =>
  days >= 200 ? 'legendary' : days >= 50 ? 'epic' : days >= 14 ? 'rare' : 'common';

function buildBadges(): BadgeInfo[] {
  const out: BadgeInfo[] = [];
  for (const k of STREAK_KINDS) {
    const info = STREAK_INFO[k];
    for (const m of STREAK_MILESTONES)
      out.push({
        id: `streak-${k}-${m}`,
        group: 'streaks',
        title: `${info.title}: ${m} days`,
        description: `Kept your ${info.title.toLowerCase()} for ${m} days in a row.`,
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
      color: '#8b5cf6',
    },
    {
      id: 'creator-month',
      group: 'creator',
      title: 'Monthly maker',
      description: 'Published 10 posts in one month.',
      emoji: '📚',
      rarity: 'rare',
      color: '#7c3aed',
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
      title: 'Unstoppable',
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
      color: '#06b6d4',
    },
    {
      id: 'restored',
      group: 'streaks',
      title: 'Comeback',
      description: 'Restored a lost streak.',
      emoji: '🦅',
      rarity: 'common',
      color: '#64748b',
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

export const STREAK_AUDIENCES = ['everyone', 'connections', 'only_me'] as const;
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
  /** Full-screen celebrations for milestones and level-ups. */
  celebrations: z.boolean().default(true),
  /** Streak kinds I don't want tracked (never counted, never reminded). */
  off: z.array(StreakKindSchema).max(STREAK_KINDS.length).default([]),
  /** Show friend streak flames in chats. */
  friendStreaks: z.boolean().default(true),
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
    kind: StreakKindSchema.optional(),
    badgeId: z.string().max(60).optional(),
    audience: z.enum(['public', 'connections', 'followers']).default('connections'),
  })
  .strict();
export type ShareStreakInput = z.input<typeof ShareStreakSchema>;

/** The words of a shared achievement card. Pure: the API and tests use it. */
export function shareText(
  input: { what: 'flame' | 'streak' | 'badge' | 'level'; kind?: StreakKind; badgeId?: string },
  facts: {
    flame: number;
    level: number;
    streaks: { kind: StreakKind; current: number; longest: number }[];
    badges: string[];
  },
): string | null {
  const tier = tierFor(facts.level);
  const tail = `Level ${facts.level} ${tier.emoji} ${tier.title} · #SampConnectStreaks`;
  switch (input.what) {
    case 'flame':
      return facts.flame > 0 ? `🔥 ${facts.flame}-day flame on SampConnect! ${tail}` : null;
    case 'streak': {
      const s = facts.streaks.find((x) => x.kind === input.kind);
      if (!s || s.current <= 0) return null;
      const info = STREAK_INFO[s.kind];
      return `${info.emoji} ${s.current}-day ${info.title.toLowerCase()} 🔥 (best ${Math.max(s.longest, s.current)}). ${tail}`;
    }
    case 'badge': {
      if (!input.badgeId || !facts.badges.includes(input.badgeId)) return null;
      const b = badgeInfo(input.badgeId);
      return b ? `${b.emoji} I earned the “${b.title}” badge on SampConnect! ${tail}` : null;
    }
    case 'level':
      return `${tier.emoji} I reached level ${facts.level} (${tier.title}) on SampConnect! #SampConnectStreaks`;
  }
}

// ─── wire shapes ──────────────────────────────────────────────────────────────

export interface StreakView {
  kind: StreakKind;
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
  restore: StreakLook['restore'];
  /** Turned off by the person. */
  off: boolean;
  /** Last 14 days, oldest first: done, frozen, paused or missed. */
  recent: { day: string; state: 'done' | 'frozen' | 'paused' | 'missed' | 'today' }[];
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
  kind: 'milestone' | 'level' | 'badge' | 'restored' | 'friend';
  title: string;
  body: string;
  emoji: string;
  color: string;
  value: number;
  at: string;
}

export interface DailyMission {
  id: string;
  kind: StreakKind | 'friend';
  title: string;
  emoji: string;
  done: boolean;
  progress: number;
  goal: number;
  xp: number;
  /** Where the app should take the person (a module id or route hint). */
  open: 'status' | 'compose' | 'games' | 'daily' | 'feed' | 'communities' | 'messages';
}

export interface StreaksOverview {
  tz: string;
  today: string;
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
  /** Sum of the best current streak days across kinds (the big flame number). */
  flame: number;
  /** Rewards locker choices (frame, flair, celebration effect). */
  equipped: LockerEquipped;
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
  /** Your friend streak with them, if any. */
  withYou: number;
}

export interface ActivityDay {
  day: string;
  xp: number;
  counts: Partial<Record<StreakKind | 'friend', number>>;
}

export const STREAK_BOARDS = ['xp', 'games', 'publishing', 'learning', 'community'] as const;
export type StreakBoard = (typeof STREAK_BOARDS)[number];
export const STREAK_BOARD_PERIODS = ['day', 'week', 'month'] as const;
export type StreakBoardPeriod = (typeof STREAK_BOARD_PERIODS)[number];
export const STREAK_BOARD_CIRCLES = ['connections', 'workspace', 'everyone'] as const;
export type StreakBoardCircle = (typeof STREAK_BOARD_CIRCLES)[number];
export const STREAK_BOARD_INFO: Record<StreakBoard, { title: string; emoji: string }> = {
  xp: { title: 'Overall XP', emoji: '⚡' },
  games: { title: 'Games', emoji: '🎮' },
  publishing: { title: 'Publishing', emoji: '✍️' },
  learning: { title: 'Learning', emoji: '🧠' },
  community: { title: 'Community', emoji: '👥' },
};
export const StreakLeaderboardQuerySchema = z.object({
  board: z.enum(STREAK_BOARDS).default('xp'),
  period: z.enum(STREAK_BOARD_PERIODS).default('week'),
  circle: z.enum(STREAK_BOARD_CIRCLES).default('connections'),
});
export interface StreakLeaderboardRow {
  userId: string;
  name: string;
  avatarUrl: string | null;
  score: number;
  rank: number;
  level: number;
  me: boolean;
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
}

/** Leaderboard period key (UTC). */
export function periodKey(period: StreakBoardPeriod, at = new Date()): string {
  const d = at.toISOString().slice(0, 10);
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
  item('frame-inferno', 'frame', 'Inferno ring', '🌋', ['#db2777', '#9333ea', '#f97316'], {
    level: 20,
  }),
  item('frame-legend', 'frame', 'Legend crown', '👑', ['#a855f7', '#fbbf24', '#22d3ee'], {
    level: 35,
  }),
  item('frame-ice', 'frame', 'Ice ring', '❄️', ['#e0f2fe', '#38bdf8', '#6366f1'], {
    badge: 'restored',
  }),
  item('frame-bestie', 'frame', 'Bestie hearts', '💞', ['#f9a8d4', '#ec4899', '#f43f5e'], {
    badge: 'friend-30',
  }),
  item('frame-gamer', 'frame', 'Arcade neon', '🎮', ['#22c55e', '#06b6d4', '#a855f7'], {
    badge: 'games-wins-10',
  }),
  item('frame-month', 'frame', 'Golden month', '🏆', ['#fef3c7', '#f59e0b', '#b45309'], {
    badge: 'streak-status-30',
  }),
  // Flair: a chip beside your name.
  item('flair-on-fire', 'flair', 'On fire', '🔥', ['#f97316'], { badge: 'streak-status-7' }),
  item('flair-creator', 'flair', 'Creator', '✍️', ['#8b5cf6'], { badge: 'streak-content-7' }),
  item('flair-gamer', 'flair', 'Gamer', '🎮', ['#f59e0b'], { badge: 'streak-games-7' }),
  item('flair-brainiac', 'flair', 'Brainiac', '🧠', ['#0ea5e9'], { badge: 'streak-learning-7' }),
  item('flair-hype', 'flair', 'Hype squad', '🙌', ['#10b981'], { badge: 'streak-engagement-7' }),
  item('flair-community', 'flair', 'Community hero', '🤝', ['#06b6d4'], {
    badge: 'streak-community-7',
  }),
  item('flair-bestie', 'flair', 'Best friends', '💞', ['#ec4899'], { badge: 'friend-7' }),
  item('flair-champion', 'flair', 'Champion', '🏅', ['#eab308'], { badge: 'games-wins-5' }),
  item('flair-legend', 'flair', 'Legend', '👑', ['#a855f7'], { level: 35 }),
  // Celebration effects: the confetti of your milestone moments.
  item(
    'effect-classic',
    'effect',
    'Classic confetti',
    '🎉',
    ['#f97316', '#ec4899', '#8b5cf6', '#22c55e', '#facc15'],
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
    ['#fda4af', '#f43f5e', '#ec4899', '#fbcfe8'],
    { badge: 'friend-3' },
  ),
  item('effect-aurora', 'effect', 'Aurora', '🌌', ['#22d3ee', '#818cf8', '#a855f7', '#34d399'], {
    level: 20,
  }),
  item('effect-neon', 'effect', 'Neon night', '⚡', ['#22c55e', '#06b6d4', '#e879f9', '#facc15'], {
    badge: 'streak-games-30',
  }),
  // Redeemed with points (Rewards → Redeem). Spending points never lowers your level.
  item('frame-sunset', 'frame', 'Sunset ring', '🌅', ['#fdba74', '#fb7185', '#a78bfa'], {
    points: 400,
  }),
  item('frame-ocean', 'frame', 'Ocean ring', '🌊', ['#67e8f9', '#0ea5e9', '#1d4ed8'], {
    points: 600,
  }),
  item('frame-galaxy', 'frame', 'Galaxy ring', '🪐', ['#312e81', '#7c3aed', '#f0abfc'], {
    points: 1200,
  }),
  item('flair-coffee', 'flair', 'Coffee powered', '☕', ['#92400e'], { points: 200 }),
  item('flair-star', 'flair', 'Rising star', '🌟', ['#ca8a04'], { points: 250 }),
  item('flair-rocket', 'flair', 'To the moon', '🚀', ['#2563eb'], { points: 350 }),
  item('effect-candy', 'effect', 'Candy pop', '🍬', ['#f9a8d4', '#a5f3fc', '#fde68a', '#c4b5fd'], {
    points: 300,
  }),
  item('effect-snow', 'effect', 'Snowfall', '❄️', ['#ffffff', '#e0f2fe', '#bae6fd', '#c7d2fe'], {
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
  if ('points' in i.unlock) return `Redeem for ${i.unlock.points} points`;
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
export function nextMilestone(current: number): number | null {
  return STREAK_MILESTONES.find((m) => m > current) ?? null;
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
