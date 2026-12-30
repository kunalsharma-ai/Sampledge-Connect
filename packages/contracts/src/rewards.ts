import { z } from 'zod';
import { ClientIdSchema } from './ids.js';
import type { EngagementLedger } from './rewards-policy.js';
import { addDays, dayDiff } from './insights.js';
import {
  LOCKER_ITEMS,
  MAX_FREEZES,
  RESTORE_WINDOW_DAYS,
  STREAK_MILESTONES,
  StreakIdSchema,
  streakInfo,
  rankBadgeId,
  badgeInfo,
  milestoneBonus,
  rankBadge,
  type BadgeInfo,
  type BadgeRarity,
  type LockerItem,
  type StreakRank,
  type StreakId,
  type StreakKind,
} from './streaks.js';

/**
 * Rewards wallet and streak details (docs/streaks.md → Rewards wallet, Streak details).
 *
 * - Points are the XP you earn. Every credit is a row in your rewards history, written by the
 *   server after the activity it rewards was committed (a finished and checked game, a
 *   published status…). The same action never pays twice (unique keys).
 * - Available points = all points earned − points redeemed. Redeeming never lowers your level,
 *   which follows lifetime points.
 * - Points never expire. What can lapse is shown as expired: points over the daily cap that
 *   were not credited, and streak restore chances that ran out.
 * - Points are no money (rewards-policy.ts). Here they unlock things in
 *   the app: profile frames, name flairs, celebration effects and streak freezes. In code this is
 *   still called redeem, on screen it is Unlock.
 */

// ─── categories ──────────────────────────────────────────────────────────────

export const REWARD_CATEGORIES = [
  {
    id: 'daily',
    title: 'Daily & weekly',
    emoji: '📅',
    color: '#6366f1',
    blurb:
      'Everyday actions: daily check-in, statuses, posts, comments, community and friend chats, plus the weekly bonus.',
  },
  {
    id: 'game',
    title: 'Game completion',
    emoji: '🎮',
    color: '#f59e0b',
    blurb:
      'Finished Games hub and chat games, after the server checks the result. Wins and daily challenges earn more.',
  },
  {
    id: 'streak',
    title: 'Streak rewards',
    emoji: '🔥',
    color: '#f97316',
    blurb: 'Every streak day you complete, plus milestone bonuses at 3, 7, 14, 30… days.',
  },
  {
    id: 'achievement',
    title: 'Achievements',
    emoji: '🏅',
    color: '#a855f7',
    blurb: 'SampCoins for each badge you earn: more for rarer badges.',
  },
  {
    id: 'bonus',
    title: 'Bonus',
    emoji: '🎁',
    color: '#10b981',
    blurb: 'Extras such as the weekly bonus for being active on 5 days of a week.',
  },
  {
    id: 'referral',
    title: 'Referrals',
    emoji: '🤝',
    color: '#0ea5e9',
    blurb: 'When someone creates a SampConnect account from your personal invite link.',
  },
] as const;
export type RewardCategory = (typeof REWARD_CATEGORIES)[number]['id'];
export const REWARD_CATEGORY_IDS = REWARD_CATEGORIES.map((c) => c.id) as [
  RewardCategory,
  ...RewardCategory[],
];
export const rewardCategoryInfo = (id: RewardCategory) =>
  REWARD_CATEGORIES.find((c) => c.id === id) ?? REWARD_CATEGORIES[0];

/** Points per badge, by rarity (on top of the daily cap). */
export const BADGE_POINTS: Record<BadgeRarity, number> = {
  common: 10,
  rare: 25,
  epic: 50,
  legendary: 100,
};
/** Weekly bonus: active (anything counted) on this many days of a week (Monday start). */
export const WEEKLY_BONUS_DAYS = 5;
export const WEEKLY_BONUS_POINTS = 50;
/** Points for each new account created from your invite link. */
export const REFERRAL_POINTS = 100;

// ─── transactions ────────────────────────────────────────────────────────────

/**
 * earned: credited. redeemed: spent on an item. refunded: a failed redemption given back.
 * over_cap: earned after the daily cap was reached, so not credited (shown as expired).
 */
export const REWARD_TXN_TYPES = [
  'earned',
  'redeemed',
  'refunded',
  'over_cap',
  // Competitive matches (docs/game-competition.md): never change XP or levels.
  'match_win',
  'match_loss',
  /** A disputed loss: the deduction is held (given back) until an admin decides. */
  'match_hold',
  /** An admin correction (voided or reversed result), with the reason in `detail`. */
  'match_reversal',
  /** Unused points that ran out (only when the Console sets an expiry). */
  'lapsed',
  /** A Console Admin took points back after checking a mistake; the reason is in `detail`. */
  'corrected',
  /** Won on a wheel or a scratch card (docs/rewards-benefits.md): no XP, no level, no ranking. */
  'prize',
] as const;
export type RewardTxnType = (typeof REWARD_TXN_TYPES)[number];
export type RewardTxnStatus = 'completed' | 'pending' | 'failed';

export const REWARD_TXN_LABELS: Record<RewardTxnType, string> = {
  earned: 'Earned',
  redeemed: 'Unlocked',
  refunded: 'Refund',
  over_cap: 'Not credited (expired)',
  match_win: 'Match won',
  match_loss: 'Match lost (deduction)',
  match_hold: 'Deduction on hold (under review)',
  match_reversal: 'Corrected by an admin',
  lapsed: 'Expired',
  corrected: 'Corrected by SampConnect',
  prize: 'Won',
};

/** "+50" / "−10": which way a transaction moved the balance. */
export function txnSigned(t: Pick<RewardTxn, 'type' | 'amount' | 'sign'>): string {
  const up =
    t.sign !== undefined
      ? t.sign > 0
      : t.type === 'earned' ||
        t.type === 'refunded' ||
        t.type === 'prize' ||
        t.type === 'match_win' ||
        t.type === 'match_hold';
  if (t.type === 'over_cap') return `${t.amount}`;
  return up ? `+${t.amount}` : `−${t.amount}`;
}

/** Where a transaction came from, so the app can open it. */
export interface RewardRef {
  kind:
    | 'streak'
    | 'badge'
    | 'game'
    | 'level'
    | 'item'
    | 'week'
    | 'invite'
    | 'activity'
    | 'match'
    | 'mission'
    | 'battle'
    | 'tournament'
    | 'season'
    | 'challenge'
    | 'rank';
  id: string;
}

export interface RewardTxn extends EngagementLedger {
  id: string;
  type: RewardTxnType;
  /** Competitive rows: +1 adds to the balance, −1 takes from it (amount is always positive). */
  sign?: 1 | -1;
  category: RewardCategory | 'redeem';
  /** Points (always positive; the type says which way). */
  amount: number;
  /** For earned rows cut by the daily cap: what it would have been. */
  wanted: number | null;
  status: RewardTxnStatus;
  title: string;
  /** How it was earned / what happened, in plain words. */
  detail: string;
  /** Why it is pending or failed. */
  reason: string | null;
  ref: RewardRef | null;
  /** The balance before and after it, where it was written down. */
  balance?: { before: number; after: number };
  /** The local day it counts for. */
  day: string;
  at: string;
}

export const RewardTxnQuerySchema = z.object({
  type: z.enum(['all', 'earned', 'redeemed', 'pending', 'expired', 'competitive']).default('all'),
  category: z.enum(REWARD_CATEGORY_IDS).optional(),
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** Rows that count for this local day or a later one. */
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** Id of the last row of the previous page. */
  before: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type RewardTxnQuery = z.input<typeof RewardTxnQuerySchema>;

export interface RewardTxnPage {
  items: RewardTxn[];
  next: string | null;
}

// ─── redemption ──────────────────────────────────────────────────────────────

export const FREEZE_COST = 150;

export interface RedeemOption {
  /** `freeze` or a locker item id. */
  id: string;
  kind: 'freeze' | LockerItem['kind'];
  title: string;
  emoji: string;
  colors: readonly string[];
  cost: number;
  description: string;
  /** Plain-words conditions shown before redeeming. */
  conditions: string[];
  /** Can be redeemed right now (enough points and conditions met). */
  eligible: boolean;
  /** Why not, when not eligible. */
  blocked: string | null;
  /** Already redeemed (items are kept forever). */
  owned: boolean;
  /** For a freeze: the streaks it can go on, with their current freezes. */
  streaks?: { kind: StreakId; title: string; emoji: string; current: number; freezes: number }[];
}

export const RedeemRequestSchema = z.object({
  clientId: ClientIdSchema,
  item: z.string().min(1).max(40),
  /** Which streak a freeze goes on. */
  kind: StreakIdSchema.optional(),
});
export type RedeemRequest = z.input<typeof RedeemRequestSchema>;

export interface RedeemResult {
  status: RewardTxnStatus;
  txn: RewardTxn;
  available: number;
}

/** Items that can be redeemed with points (locker items with a points price). */
export const REDEEMABLE_ITEMS: readonly (LockerItem & { unlock: { points: number } })[] =
  LOCKER_ITEMS.filter(
    (i): i is LockerItem & { unlock: { points: number } } => 'points' in i.unlock,
  );

/** Pure: can a freeze go on this streak? Returns why not, or null. */
export function freezeBlocked(
  s: { current: number; freezes: number } | null,
  max = MAX_FREEZES,
): string | null {
  if (!s || s.current <= 0)
    return 'Start this streak first: a freeze protects a streak that is running.';
  if (s.freezes >= max) return `This streak already has the most freezes (${max}).`;
  return null;
}

// ─── pending and expired ─────────────────────────────────────────────────────

export interface PendingReward {
  id: string;
  title: string;
  emoji: string;
  /** Points it will give when it completes (estimate for games). */
  points: number;
  /** Why it is pending, in plain words. */
  reason: string;
  /** What finishes it. */
  next: string;
  progress: { done: number; goal: number } | null;
  ref: RewardRef | null;
}

export interface ExpiredReward {
  id: string;
  title: string;
  emoji: string;
  points: number;
  reason: string;
  day: string;
  ref: RewardRef | null;
}

export interface RewardsSummary extends EngagementLedger {
  /** Points you can spend now. */
  available: number;
  /** All points ever credited: XP (your level follows it) + competitive wins. */
  lifetime: number;
  /** Competitive matches: won, lost, and the net used for competitive rankings. */
  competitive: { earned: number; deducted: number; net: number };
  redeemed: number;
  /** Count and points of pending rewards. */
  pending: { count: number; points: number };
  /** Points not credited (over the daily cap) in the last 30 days. */
  expired: { count: number; points: number };
  today: number;
  thisWeek: number;
  /** Points per category (lifetime). Earlier points from before the history began are in `earlier`. */
  byCategory: { id: RewardCategory; points: number; count: number }[];
  earlier: number;
  pendingItems: PendingReward[];
  expiredItems: ExpiredReward[];
  /** Redemption shop, cheapest first. */
  options: RedeemOption[];
  /** Latest transactions (all kinds). */
  recent: RewardTxn[];
  weekly: { days: number; goal: number; claimed: boolean; points: number };
  /** Points that expired unused, all time (0 unless the Console sets an expiry). */
  lapsed: number;
  /** When points run out, in plain words. */
  expiryNote: string;
}

/** How points expire, in plain words. */
export function expiryNote(afterDays: number | null, restoreDays = RESTORE_WINDOW_DAYS): string {
  const points = afterDays
    ? `SampCoins you don’t use run out ${afterDays} days after you earned them, oldest first. Your level never drops.`
    : 'SampCoins never expire.';
  return `${points} SampCoins over the daily cap are not credited, and a lost streak can be restored only within ${restoreDays} days.`;
}

// ─── streak details ──────────────────────────────────────────────────────────

export type MilestoneState = 'completed' | 'active' | 'upcoming' | 'locked' | 'missed';

export interface MilestoneView {
  id: string;
  kind: StreakId;
  days: number;
  state: MilestoneState;
  /** Badge and points it gives. */
  badge: BadgeInfo | null;
  points: number;
  /** Locker items this milestone's badge unlocks. */
  unlocks: { id: string; title: string; emoji: string }[];
  /** Earned on (completed). */
  earnedAt: string | null;
  /** Days still needed (active/upcoming/locked). */
  remaining: number | null;
  /** In plain words: what it needs or how it was missed. */
  note: string;
}

export interface StreakRun {
  kind: StreakId;
  start: string;
  end: string;
  days: number;
  /** Still running, ended, or protected by a freeze at the end. */
  state: 'active' | 'ended';
}

export interface PeriodStreak {
  current: number;
  longest: number;
  /** Day the longest run ended (or reached its length). */
  longestDay: string | null;
}

export interface StreakDetails {
  today: string;
  tz: string;
  /** Best current streak of any kind, and the longest ever (with the day it was reached). */
  current: { days: number; kind: StreakId | null };
  longest: { days: number; kind: StreakId | null; day: string | null };
  login: PeriodStreak;
  games: PeriodStreak;
  /** Weeks (Monday start) in a row with any activity. */
  weekly: PeriodStreak;
  /** Calendar months in a row with any activity. */
  monthly: PeriodStreak;
  /** Games finished in a row without quitting one. */
  completion: { current: number; longest: number };
  milestones: MilestoneView[];
  /** Runs of 2+ days from the last year, newest first. */
  history: StreakRun[];
  /** Days with anything counted, for the calendar (last 371 days). */
  activeDays: string[];
}

export type DayKindState =
  | 'done'
  | 'partial'
  | 'frozen'
  | 'recovered'
  | 'protected'
  | 'paused'
  | 'missed'
  | 'none'
  | 'today';

export interface DayDetail {
  day: string;
  today: string;
  xp: number;
  kinds: {
    kind: StreakId;
    title: string;
    emoji: string;
    color: string;
    count: number;
    perDay: number;
    state: DayKindState;
    /** Plain words: why this state, and for a missed day whether it can still be recovered. */
    note: string;
    recoverable: boolean;
  }[];
  transactions: RewardTxn[];
}

// ─── pure helpers ─────────────────────────────────────────────────────────────

/** Monday of the week of `day` (YYYY-MM-DD). */
export function weekOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7;
  return addDays(day, -dow);
}
const monthIndex = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1;

/** Runs of consecutive units (sorted unique unit keys → numeric index). */
function runs(indexes: number[], todayIndex: number): PeriodStreak & { lastIdx: number | null } {
  const xs = [...new Set(indexes)].sort((a, b) => a - b);
  let longest = 0;
  let longestEnd: number | null = null;
  let run = 0;
  let prev: number | null = null;
  for (const x of xs) {
    run = prev !== null && x === prev + 1 ? run + 1 : 1;
    if (run >= longest) {
      longest = run;
      longestEnd = x;
    }
    prev = x;
  }
  // Current: the run ending this unit, or the one before (this unit isn't over yet).
  const last = xs[xs.length - 1];
  const current = last !== undefined && last >= todayIndex - 1 ? run : 0;
  return { current, longest, longestDay: null, lastIdx: longestEnd };
}

/** Weekly and monthly streaks from the days you were active. Pure. */
export function periodStreaks(
  activeDays: readonly string[],
  today: string,
): { weekly: PeriodStreak; monthly: PeriodStreak } {
  const weekIdx = (d: string) => Math.round(dayDiff('2020-01-06', weekOf(d)) / 7);
  const w = runs(activeDays.map(weekIdx), weekIdx(today));
  const m = runs(activeDays.map(monthIndex), monthIndex(today));
  const weekDay = (i: number | null) => (i === null ? null : addDays('2020-01-06', i * 7 + 6));
  const monthDay = (i: number | null) => {
    if (i === null) return null;
    const y = Math.floor(i / 12);
    const mo = (i % 12) + 1;
    const end = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
    return end > today ? today : end;
  };
  const cap = (d: string | null) => (d && d > today ? today : d);
  return {
    weekly: { current: w.current, longest: w.longest, longestDay: cap(weekDay(w.lastIdx)) },
    monthly: { current: m.current, longest: m.longest, longestDay: monthDay(m.lastIdx) },
  };
}

/** Day streak (current/longest) from a set of done days. Pure. */
export function dayStreak(days: readonly string[], today: string): PeriodStreak {
  const idx = (d: string) => dayDiff('2020-01-01', d);
  const r = runs(days.map(idx), idx(today));
  return {
    current: r.current,
    longest: r.longest,
    longestDay: r.lastIdx === null ? null : addDays('2020-01-01', r.lastIdx),
  };
}

/** Runs of 2+ days for one streak kind from its done days (frozen days bridge gaps). Pure. */
export function streakRuns(kind: StreakId, days: readonly string[], today: string): StreakRun[] {
  const xs = [...new Set(days)].sort();
  const out: StreakRun[] = [];
  let start: string | null = null;
  let prev: string | null = null;
  const close = () => {
    if (start && prev) {
      const n = dayDiff(start, prev) + 1;
      if (n >= 2)
        out.push({
          kind,
          start,
          end: prev,
          days: n,
          state: dayDiff(prev, today) <= 1 ? 'active' : 'ended',
        });
    }
  };
  for (const d of xs) {
    if (prev && dayDiff(prev, d) === 1) prev = d;
    else {
      close();
      start = d;
      prev = d;
    }
  }
  close();
  return out.reverse();
}

/** Milestones for one streak, with their states. Pure. */
export function milestonesFor(
  s: {
    kind: StreakId;
    current: number;
    longest: number;
    off: boolean;
    status: string;
    restore: { length: number; available: boolean } | null;
  },
  earned: ReadonlyMap<string, string>,
  lostDay: string | null,
  today: string,
  opts: {
    restoreDays?: number;
    ranks?: readonly StreakRank[];
    milestones?: readonly { days: number; points: number }[];
  } = {},
): MilestoneView[] {
  const info = streakInfo(s.kind);
  const restoreDays = opts.restoreDays ?? RESTORE_WINDOW_DAYS;
  const ranks = s.kind === 'overall' ? (opts.ranks ?? []) : null;
  let nextSet = false;
  let upcomingLeft = 1;
  const list = ranks ? ranks.map((r) => r.days).sort((a, b) => a - b) : STREAK_MILESTONES;
  return list.map((m) => {
    const rank = ranks?.find((r) => r.days === m) ?? null;
    const badgeId = rank ? rankBadgeId(m) : `streak-${s.kind}-${m}`;
    const badge = rank ? rankBadge(rank) : badgeInfo(badgeId);
    const earnedAt = earned.get(badgeId) ?? null;
    const unlocks = LOCKER_ITEMS.filter(
      (i) => 'badge' in i.unlock && i.unlock.badge === badgeId,
    ).map((i) => ({ id: i.id, title: i.title, emoji: i.emoji }));
    const base = {
      id: `${s.kind}-${m}`,
      kind: s.kind,
      days: m,
      badge,
      // The check-in streak pays nothing: opening the app never earns points.
      points:
        s.kind === 'login'
          ? 0
          : // A title's own number is all it pays; the badge that comes with it adds nothing.
            rank
            ? rank.points
            : milestoneBonus(m, opts.milestones) + (badge ? BADGE_POINTS[badge.rarity] : 0),
      unlocks,
      earnedAt,
    };
    if (earnedAt)
      return {
        ...base,
        state: 'completed' as const,
        remaining: null,
        note: `Reached ${m} days in a row on ${earnedAt.slice(0, 10)}.`,
      };
    if (s.off)
      return {
        ...base,
        state: 'locked' as const,
        remaining: m,
        note: `${info.title} is turned off in your settings.`,
      };
    // A milestone the lost run was heading to, still within the restore window.
    if (
      !nextSet &&
      s.status === 'lost' &&
      s.restore &&
      m > s.restore.length &&
      lostDay &&
      dayDiff(lostDay, today) <= restoreDays
    ) {
      nextSet = true;
      return {
        ...base,
        state: 'missed' as const,
        remaining: m - s.restore.length,
        note: s.restore.available
          ? `Your ${s.restore.length}-day run ended. Restore it within ${restoreDays} days to stay ${m - s.restore.length} days away.`
          : `Your ${s.restore.length}-day run ended and can’t be restored right now.`,
      };
    }
    if (!nextSet) {
      nextSet = true;
      const left = m - s.current;
      return {
        ...base,
        state: s.current > 0 ? ('active' as const) : ('upcoming' as const),
        remaining: left,
        note:
          s.current > 0
            ? `${left} more day${left === 1 ? '' : 's'} in a row. ${info.rule}`
            : `Start the streak and keep it for ${m} days. ${info.rule}`,
      };
    }
    if (upcomingLeft > 0) {
      upcomingLeft--;
      return {
        ...base,
        state: 'upcoming' as const,
        remaining: m - s.current,
        note: `${m - s.current} more days in a row after today’s.`,
      };
    }
    return {
      ...base,
      state: 'locked' as const,
      remaining: m - s.current,
      note: `Unlocks after the earlier milestones. ${m - s.current} days to go.`,
    };
  });
}

/** The points a reward profile holds, for the one balance rule everywhere (wallet + redeem). */
export interface PointsBalance {
  /** Lifetime XP (levels follow it; never lowered). */
  xp: number;
  /** Points redeemed. */
  spent?: number;
  /** Competitive points from matches (kept apart from XP), if any. */
  comp?: { earned?: number; deducted?: number } | null;
  /** Points that ran out or were taken back by a correction. */
  lapsed?: number;
  /** Points won in Rewards & Benefits (kept apart from XP). */
  prizes?: number;
}
/** Points you can spend now: XP + competitive points earned + points won − redeemed − deducted (min 0). */
export function availablePoints(p: PointsBalance): number {
  return Math.max(
    0,
    p.xp +
      (p.comp?.earned ?? 0) +
      (p.prizes ?? 0) -
      (p.spent ?? 0) -
      (p.comp?.deducted ?? 0) -
      (p.lapsed ?? 0),
  );
}
