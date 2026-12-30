/**
 * Competitive play (docs/game-competition.md): win/loss points for verified 1v1 and team
 * results, challenges between people, head-to-head records and skill ratings.
 *
 * Rules that never change, whatever the configuration says:
 * - Points are settled on the server from a finished room only, once per match and person.
 * - Casual games, cancelled games, expired invitations and verified technical failures never
 *   cost points.
 * - A loss takes no points: it lowers the rating. Deductions are closed for every workspace
 *   (`lockCompetitive`); the code that settles them stays for the day they are allowed.
 * - An owner can pay less than SampConnect's own table, never more.
 * - A disputed result holds its deduction (refunded) until an admin decides.
 */
import { z } from 'zod';
import { ClientIdSchema, ServerIdSchema } from './ids.js';
import { DEFAULT_RANK_RULES, rankAt, type RankStep } from './player-ranks.js';

// ---------------------------------------------------------------- configuration

export const STAKES = ['easy', 'medium', 'hard'] as const;
export type Stakes = (typeof STAKES)[number];
export const STAKES_LABELS: Record<Stakes, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

/** Kinds of competitive match. `friendly` is the casual one. */
export const COMPETITION_TYPES = [
  'friendly',
  'ranked',
  'team',
  'tournament',
  'timed',
  'championship',
] as const;
export type CompetitionType = (typeof COMPETITION_TYPES)[number];
export const COMPETITION_TYPE_LABELS: Record<CompetitionType, string> = {
  friendly: 'Friendly',
  ranked: 'Ranked',
  team: 'Team battle',
  tournament: 'Tournament',
  timed: 'Time-bound',
  championship: 'Championship',
};
/** Types people can pick themselves when they challenge someone. */
export const CHALLENGE_TYPES = ['friendly', 'ranked'] as const satisfies readonly CompetitionType[];

const PointsRowSchema = z.object({
  win: z.number().int().min(0).max(1000),
  loss: z.number().int().min(0).max(1000),
});
export type PointsRow = z.infer<typeof PointsRowSchema>;

const TypeRuleSchema = z.object({
  enabled: z.boolean(),
  /** Percent of the table's win points (100 = as in the table). */
  winPercent: z.number().int().min(0).max(500),
  /** Percent of the table's loss deduction. */
  lossPercent: z.number().int().min(0).max(500),
  /** Whether a loss can cost points at all for this type (still needs `deductions`). */
  deduct: z.boolean(),
});
export type TypeRule = z.infer<typeof TypeRuleSchema>;

export const ZERO_BALANCE_POLICIES = ['floor', 'skip', 'allow_negative'] as const;
export type ZeroBalancePolicy = (typeof ZERO_BALANCE_POLICIES)[number];
export const ZERO_BALANCE_LABELS: Record<ZeroBalancePolicy, string> = {
  floor: 'Deduct what is available, never below 0',
  skip: 'Skip the deduction when the balance is too low',
  allow_negative: 'Allow a negative balance down to a limit',
};

export const LEAVE_RULES = ['loss', 'no_points'] as const;
export type LeaveRule = (typeof LEAVE_RULES)[number];

export const CompetitiveConfigSchema = z.object({
  /** Competitive points on/off (wins earn points). */
  enabled: z.boolean().default(true),
  /** Loss deductions. OFF by default (fair play and wellbeing). */
  deductions: z.boolean().default(false),
  table: z
    .object({ easy: PointsRowSchema, medium: PointsRowSchema, hard: PointsRowSchema })
    .default({
      easy: { win: 10, loss: 2 },
      medium: { win: 25, loss: 5 },
      hard: { win: 50, loss: 10 },
    }),
  /** Per-game tables that replace the main one for that game. */
  games: z
    .record(
      z.string().max(40),
      z.object({ easy: PointsRowSchema, medium: PointsRowSchema, hard: PointsRowSchema }),
    )
    .default({}),
  types: z
    .object({
      friendly: TypeRuleSchema,
      ranked: TypeRuleSchema,
      team: TypeRuleSchema,
      tournament: TypeRuleSchema,
      timed: TypeRuleSchema,
      championship: TypeRuleSchema,
    })
    .default({
      friendly: { enabled: true, winPercent: 40, lossPercent: 0, deduct: false },
      ranked: { enabled: true, winPercent: 100, lossPercent: 100, deduct: true },
      team: { enabled: true, winPercent: 100, lossPercent: 100, deduct: true },
      tournament: { enabled: true, winPercent: 150, lossPercent: 100, deduct: true },
      timed: { enabled: true, winPercent: 100, lossPercent: 100, deduct: true },
      championship: { enabled: true, winPercent: 200, lossPercent: 100, deduct: true },
    }),
  /** Points for each player of a draw (percent of the win points). */
  drawPercent: z.number().int().min(0).max(100).default(20),
  /** Deduction limits per match (after percentages). */
  minDeduction: z.number().int().min(0).max(1000).default(0),
  maxDeduction: z.number().int().min(0).max(1000).default(50),
  zeroBalance: z.enum(ZERO_BALANCE_POLICIES).default('floor'),
  /** With `allow_negative`: the lowest the balance may go (e.g. -50). */
  negativeLimit: z.number().int().min(-1000).max(0).default(0),
  /** Leaving or resigning mid-game: counts as a loss, or nobody gets points. */
  leave: z.enum(LEAVE_RULES).default('loss'),
  /** A player who never accepts a challenge: the challenge just expires (never a loss). */
  /** Matches between the same two people that count per day (anti-farming). */
  pairDailyLimit: z.number().int().min(1).max(50).default(3),
  /** Hours a player has to dispute a result. */
  disputeHours: z.number().int().min(1).max(168).default(48),
  /** Ranked challenges only between players this many rating points apart (0 = no limit). */
  maxRatingGap: z.number().int().min(0).max(2000).default(0),
});
export type CompetitiveConfig = z.infer<typeof CompetitiveConfigSchema>;
export const DEFAULT_COMPETITIVE_CONFIG: CompetitiveConfig = CompetitiveConfigSchema.parse({});

/**
 * What a workspace owner may not go beyond. Points can be used for vouchers (docs/rewards-benefits.md),
 * so an owner can lower what a win pays, never raise it above SampConnect's own table, and a loss
 * takes no points anywhere: it lowers the rating. Taking points for a loss stays closed until a
 * lawyer has said yes. Applied when the rules are read, so what was saved earlier obeys it too. Pure.
 */
export function lockCompetitive(c: CompetitiveConfig, allowDeductions = false): CompetitiveConfig {
  const d = DEFAULT_COMPETITIVE_CONFIG;
  const table = (t: Record<Stakes, PointsRow>): Record<Stakes, PointsRow> => ({
    easy: { ...t.easy, win: Math.min(t.easy.win, d.table.easy.win) },
    medium: { ...t.medium, win: Math.min(t.medium.win, d.table.medium.win) },
    hard: { ...t.hard, win: Math.min(t.hard.win, d.table.hard.win) },
  });
  const type = (t: CompetitionType): TypeRule => ({
    ...c.types[t],
    winPercent: Math.min(c.types[t].winPercent, d.types[t].winPercent),
  });
  return {
    ...c,
    deductions: allowDeductions && c.deductions,
    table: table(c.table),
    games: Object.fromEntries(Object.entries(c.games).map(([g, t]) => [g, table(t)])),
    types: {
      friendly: type('friendly'),
      ranked: type('ranked'),
      team: type('team'),
      tournament: type('tournament'),
      timed: type('timed'),
      championship: type('championship'),
    },
    drawPercent: Math.min(c.drawPercent, d.drawPercent),
    pairDailyLimit: Math.min(c.pairDailyLimit, d.pairDailyLimit),
  };
}

// ---------------------------------------------------------------- settlement (pure)

export type MatchEnd =
  /** Played to the end. */
  | 'completed'
  /** Someone resigned or left mid-game. */
  | 'forfeit'
  /** Cancelled, expired or never started. */
  | 'cancelled'
  /** Somebody left before it really began: no points and no rating. */
  | 'early'
  /** Verified technical failure (e.g. server-side error, admin-confirmed). */
  | 'technical';

export interface SettleInput {
  config: CompetitiveConfig;
  type: CompetitionType;
  stakes: Stakes;
  game: string;
  end: MatchEnd;
  /** Every player: their result. `leftBy` marks who forfeited. */
  players: { userId: string; result: 'win' | 'loss' | 'draw' }[];
  leftBy: string | null;
  /** Current redeemable balance per player. */
  balances: Record<string, number>;
  /** Matches already counted today between these players (anti-farming). */
  pairCountToday: number;
}

export interface SettleLine {
  userId: string;
  result: 'win' | 'loss' | 'draw';
  /** Points earned (adds to gross earned, net competitive and redeemable). */
  earned: number;
  /** Points deducted (lowers net competitive and redeemable). Never XP. */
  deducted: number;
  /** Why (shown to the person). */
  why: string;
}

export interface SettleOutcome {
  /** False when nobody's points change (and why). Ratings and records still use `counts`. */
  scored: boolean;
  /** Whether this match counts for ratings, records and head-to-head. */
  counts: boolean;
  reason: string;
  lines: SettleLine[];
}

export function pointsTable(c: CompetitiveConfig, game: string): Record<Stakes, PointsRow> {
  return c.games[game] ?? c.table;
}

/** What winning and losing are worth for a match, before balances (shown before you play). */
export function stakesPreview(
  c: CompetitiveConfig,
  type: CompetitionType,
  stakes: Stakes,
  game: string,
): { win: number; loss: number; draw: number; deducts: boolean } {
  const row = pointsTable(c, game)[stakes];
  const rule = c.types[type];
  if (!c.enabled || !rule.enabled) return { win: 0, loss: 0, draw: 0, deducts: false };
  const win = Math.round((row.win * rule.winPercent) / 100);
  const deducts = c.deductions && rule.deduct && rule.lossPercent > 0;
  const raw = deducts ? Math.round((row.loss * rule.lossPercent) / 100) : 0;
  const loss = deducts ? Math.min(c.maxDeduction, Math.max(c.minDeduction, raw)) : 0;
  return { win, loss, draw: Math.round((win * c.drawPercent) / 100), deducts: deducts && loss > 0 };
}

/**
 * Works out each player's points for one verified match. Pure: the server stores the result
 * once (unique per match and person), so running it twice never double-counts.
 */
export function settleMatch(i: SettleInput): SettleOutcome {
  const zero = (reason: string, counts = false): SettleOutcome => ({
    scored: false,
    counts,
    reason,
    lines: i.players.map((p) => ({
      userId: p.userId,
      result: p.result,
      earned: 0,
      deducted: 0,
      why: reason,
    })),
  });
  if (i.end === 'cancelled') return zero('Cancelled matches never change SampCoins');
  if (i.end === 'early')
    return zero('A player left before the match really began, so it doesn’t count');
  if (i.end === 'technical') return zero('Technical failure: no SampCoins were won or lost');
  if (i.end === 'forfeit' && i.config.leave === 'no_points')
    return zero('A player left; this workspace gives no SampCoins for forfeits');
  if (i.pairCountToday >= i.config.pairDailyLimit)
    return zero(
      `You’ve already played ${i.config.pairDailyLimit} counted matches together today, so this one is just for fun`,
    );
  const rule = i.config.types[i.type];
  if (!i.config.enabled || !rule.enabled)
    return zero('SampCoins are off for this kind of match', true);
  const p = stakesPreview(i.config, i.type, i.stakes, i.game);
  const lines = i.players.map((pl): SettleLine => {
    if (pl.result === 'win')
      return { userId: pl.userId, result: 'win', earned: p.win, deducted: 0, why: 'Victory' };
    if (pl.result === 'draw')
      return { userId: pl.userId, result: 'draw', earned: p.draw, deducted: 0, why: 'Draw' };
    if (!p.deducts)
      return {
        userId: pl.userId,
        result: 'loss',
        earned: 0,
        deducted: 0,
        why: i.config.deductions
          ? 'No deduction for this kind of match'
          : 'Loss deductions are off',
      };
    const bal = i.balances[pl.userId] ?? 0;
    let take = p.loss;
    let why = `Lost a ${STAKES_LABELS[i.stakes]} ${COMPETITION_TYPE_LABELS[i.type].toLowerCase()} match`;
    if (i.leftBy === pl.userId) why = 'Left the match before the end (counts as a loss)';
    if (i.config.zeroBalance === 'skip' && bal < take) {
      take = 0;
      why = 'Not enough SampCoins, so nothing was deducted';
    } else if (i.config.zeroBalance === 'floor') {
      if (bal - take < 0) {
        take = Math.max(0, bal);
        why += take ? ' (only what was available)' : ' (balance already 0, nothing deducted)';
      }
    } else if (bal - take < i.config.negativeLimit) {
      take = Math.max(0, bal - i.config.negativeLimit);
      why += ' (limited by the lowest allowed balance)';
    }
    return { userId: pl.userId, result: 'loss', earned: 0, deducted: take, why };
  });
  return { scored: true, counts: true, reason: 'Verified result', lines };
}

// ---------------------------------------------------------------- skill ratings

export const DEFAULT_RATING = 1000;
/** The Games rank (1-10) a rating is worth (docs/player-ranks.md). */
export type SkillTier = number;
export const skillTierFor = (
  rating: number,
  ladder: readonly RankStep[] = DEFAULT_RANK_RULES.games,
): SkillTier => rankAt(ladder, rating);
/** Beginner, intermediate and advanced players still meet when their ratings are further apart. */
const band = (rating: number) => (rating >= 1300 ? 2 : rating >= 1100 ? 1 : 0);

/** Elo with a bigger step for the first 10 games. `score` 1 = A won, 0.5 = draw, 0 = B won. */
export function ratingUpdate(
  a: { rating: number; games: number },
  b: { rating: number; games: number },
  score: 0 | 0.5 | 1,
): { a: number; b: number } {
  const expA = 1 / (1 + 10 ** ((b.rating - a.rating) / 400));
  const kA = a.games < 10 ? 40 : 24;
  const kB = b.games < 10 ? 40 : 24;
  return {
    a: Math.round(a.rating + kA * (score - expA)),
    b: Math.round(b.rating + kB * (1 - score - (1 - expA))),
  };
}

/**
 * Fair opponents: closest ratings first, players of the same band preferred, never far-apart pairings when
 * someone closer exists. Transparent: the reason is shown.
 */
export function rankOpponents<T extends { userId: string; rating: number; games: number }>(
  me: { rating: number },
  candidates: T[],
  limit = 8,
  ladder: readonly RankStep[] = DEFAULT_RANK_RULES.games,
): (T & { tier: SkillTier; gap: number; fair: boolean })[] {
  return candidates
    .map((c) => ({
      ...c,
      tier: skillTierFor(c.rating, ladder),
      gap: Math.abs(c.rating - me.rating),
    }))
    .map((c) => ({ ...c, fair: c.gap <= 200 || band(c.rating) === band(me.rating) }))
    .sort((x, y) => Number(y.fair) - Number(x.fair) || x.gap - y.gap || y.games - x.games)
    .slice(0, limit);
}

// ---------------------------------------------------------------- challenges and records

export const CHALLENGE_STATUSES = [
  'pending',
  'accepted',
  'declined',
  'expired',
  'cancelled',
  'finished',
] as const;
export type ChallengeStatus = (typeof CHALLENGE_STATUSES)[number];

export const CreateChallengeRequestSchema = z.object({
  clientId: ClientIdSchema,
  opponentId: ServerIdSchema,
  game: z.string().min(1).max(40),
  type: z.enum(CHALLENGE_TYPES).default('friendly'),
  stakes: z.enum(STAKES).default('easy'),
  /** Hours the opponent has to accept (1 hour to 7 days). */
  deadlineHours: z.number().int().min(1).max(168).default(24),
  message: z.string().trim().max(140).nullable().optional(),
  /** Rematch of an earlier challenge. */
  rematchOf: ServerIdSchema.nullable().optional(),
});
export type CreateChallengeRequest = z.input<typeof CreateChallengeRequestSchema>;

/** Stored on the room (`settings.competitive`) so the result can be settled. */
export interface RoomCompetition {
  type: CompetitionType;
  stakes: Stakes;
  challengeId: string | null;
}

export interface ChallengeView {
  id: string;
  roomId: string;
  game: string;
  type: CompetitionType;
  stakes: Stakes;
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  message: string | null;
  status: ChallengeStatus;
  /** Room status when the game is under way. */
  roomStatus: string | null;
  deadlineAt: string;
  createdAt: string;
  /** What winning/losing is worth (from the configuration at the time). */
  preview: { win: number; loss: number; draw: number; deducts: boolean };
  result: MatchView | null;
}

export const MATCH_STATES = ['settled', 'under_review', 'upheld', 'voided', 'reversed'] as const;
export type MatchState = (typeof MATCH_STATES)[number];

export interface MatchLineView extends SettleLine {
  name: string;
  score: number | null;
  ratingBefore: number | null;
  ratingAfter: number | null;
  /** Redeemable balance right after this match. */
  balanceAfter: number | null;
}

export interface MatchView {
  id: string;
  roomId: string;
  game: string;
  type: CompetitionType;
  stakes: Stakes;
  end: MatchEnd;
  reason: string;
  state: MatchState;
  scored: boolean;
  lines: MatchLineView[];
  dispute: { by: string; reason: string; at: string } | null;
  decision: { by: string; note: string; at: string } | null;
  at: string;
  disputeUntil: string;
}

export const DisputeRequestSchema = z.object({
  reason: z.string().trim().min(5).max(500),
});
export const DecisionRequestSchema = z.object({
  /** uphold = the result stands (held deductions come back); void = undo all points. */
  decision: z.enum(['uphold', 'void']),
  note: z.string().trim().min(5).max(500),
});
export const ReverseRequestSchema = z.object({
  note: z.string().trim().min(5).max(500),
});

export interface HeadToHead {
  opponentId: string;
  name: string;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  lastAt: string | null;
  recent: { matchId: string; game: string; result: 'win' | 'loss' | 'draw'; at: string }[];
}

export interface PlayerRecords {
  userId: string;
  name: string;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  winPercent: number;
  highestScore: number;
  averageScore: number;
  highestDifficulty: Stakes | null;
  playersDefeated: number;
  bestGame: { game: string; wins: number } | null;
  points: { earned: number; deducted: number; net: number };
  ratings: { game: string; rating: number; tier: SkillTier; games: number }[];
  recent: {
    matchId: string;
    game: string;
    result: 'win' | 'loss' | 'draw';
    opponent: string;
    at: string;
  }[];
  /** Up to 6 opponents with the most matches. */
  headToHead: HeadToHead[];
}

export interface OpponentSuggestion {
  userId: string;
  name: string;
  rating: number;
  tier: SkillTier;
  games: number;
  gap: number;
  fair: boolean;
  why: string;
}

/** Competitive standing: net competitive points ranked with published tie-breaks. */
export interface CompetitiveRow {
  rank: number;
  userId: string;
  name: string;
  earned: number;
  deducted: number;
  net: number;
  wins: number;
  losses: number;
  winPercent: number;
  me: boolean;
}

export const COMPETITIVE_TIE_BREAKS = [
  'Net SampCoins',
  'More wins',
  'Higher win percentage',
  'Fewer losses',
  'Reached the score first',
] as const;

/** Orders competitive rows by the published tie-breaks. */
export function compareCompetitive(
  a: { net: number; wins: number; losses: number; firstAt: number },
  b: { net: number; wins: number; losses: number; firstAt: number },
): number {
  const pct = (x: { wins: number; losses: number }) =>
    x.wins + x.losses ? x.wins / (x.wins + x.losses) : 0;
  return (
    b.net - a.net ||
    b.wins - a.wins ||
    pct(b) - pct(a) ||
    a.losses - b.losses ||
    a.firstAt - b.firstAt
  );
}
