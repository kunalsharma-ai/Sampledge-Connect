import { z } from 'zod';
import { ClientIdSchema } from './ids.js';
import { STAKES, type Stakes } from './game-competition.js';
import { DAILY_GAMES, HUB_GAMES, HUB_GAME_BY_ID, hubGameTitle } from './games-hub.js';
import { sectionOfGame } from './brain-puzzles.js';
import { BRAIN_GAMES } from './brain-registry.js';
import { matchableGame } from './games-match.js';

/**
 * Tournaments and seasons (docs/game-tournaments.md).
 *
 * - A tournament is one game, a sign-up period and a format:
 *   - `knockout`: a seeded bracket (byes when the count isn't a power of two). Each round runs
 *     for a set time; a match is won by the player with the better best verified result in that
 *     game during the round (earlier wins a tie; if only one played, they go through; if
 *     neither did, the higher seed goes through). Each played match settles once as a
 *     `tournament` match on the one wallet (competitive rules, deductions only if on).
 *   - `score`: everyone plays the game during the window; best verified result ranks.
 *   Podium prizes (1st/2nd/3rd) are paid once into the wallet when it finishes.
 * - A season is a calendar month or quarter. Season points are verified game points earned in
 *   it; when it ends the top three get the owner's season prizes, once, and the champions go
 *   into the season history (Hall of Fame).
 */

export const TOURNAMENT_FORMATS = ['knockout', 'score'] as const;
export type TournamentFormat = (typeof TOURNAMENT_FORMATS)[number];
export const TOURNAMENT_FORMAT_LABELS: Record<TournamentFormat, string> = {
  knockout: 'Knockout bracket',
  score: 'Best score',
};
export const TOURNAMENT_HOURS = [24, 48, 72, 168] as const;
export const TOURNAMENT_STATUSES = ['registering', 'running', 'finished', 'cancelled'] as const;
export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];

export const SEASON_LENGTHS = ['month', 'quarter'] as const;
export type SeasonLength = (typeof SEASON_LENGTHS)[number];

const Prizes = z.array(z.number().int().min(0).max(10_000)).length(3);

export const TournamentSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  /** Who can set up a tournament. */
  whoCanCreate: z.enum(['everyone', 'admins']).default('admins'),
  /** Highest prize for one place (people setting up a tournament can't go above it). */
  maxPrize: z.number().int().min(0).max(10_000).default(500),
  maxPlayers: z.number().int().min(4).max(128).default(64),
  seasons: z
    .object({
      enabled: z.boolean().default(true),
      length: z.enum(SEASON_LENGTHS).default('quarter'),
      prizes: Prizes.default([500, 300, 150]),
      /** How many places the season board shows and the Hall of Fame keeps. */
      top: z.number().int().min(3).max(50).default(10),
    })
    .default({ enabled: true, length: 'quarter', prizes: [500, 300, 150], top: 10 }),
});
export type TournamentSettings = z.infer<typeof TournamentSettingsSchema>;
export const DEFAULT_TOURNAMENT_SETTINGS: TournamentSettings = TournamentSettingsSchema.parse({});

/**
 * An owner can make prizes smaller, never bigger than SampConnect's own, also for what was saved
 * earlier: points can be used for vouchers. Pure.
 */
export const lockTournaments = (s: TournamentSettings): TournamentSettings => {
  const d = DEFAULT_TOURNAMENT_SETTINGS;
  return {
    ...s,
    maxPrize: Math.min(s.maxPrize, d.maxPrize),
    seasons: {
      ...s.seasons,
      prizes: s.seasons.prizes.map((p, i) => Math.min(p, d.seasons.prizes[i] ?? 0)),
    },
  };
};

export const CreateTournamentSchema = z.object({
  clientId: ClientIdSchema,
  name: z.string().trim().min(3).max(40),
  description: z.string().trim().max(300).default(''),
  game: z.string().min(1),
  format: z.enum(TOURNAMENT_FORMATS).default('knockout'),
  /** Knockout matches: the competitive stakes. */
  stakes: z.enum(STAKES).default('medium'),
  prizes: Prizes.default([300, 150, 75]),
  maxPlayers: z.number().int().min(2).max(128).default(16),
  /** When sign-up closes and play starts (ISO). */
  startsAt: z.string().datetime(),
  /** Knockout: each round; best score: the whole window. */
  hours: z
    .number()
    .int()
    .refine((h) => (TOURNAMENT_HOURS as readonly number[]).includes(h))
    .default(24),
});
export type CreateTournamentRequest = z.input<typeof CreateTournamentSchema>;

// ---------------------------------------------------------------- bracket (pure)

export function bracketSize(players: number): number {
  let s = 2;
  while (s < players) s *= 2;
  return s;
}

/** Seed order for a bracket of `size` (1 meets size, 2 meets size-1, top seeds apart). */
export function seedOrder(size: number): number[] {
  let order = [1, 2];
  while (order.length < size) {
    const n = order.length * 2 + 1;
    order = order.flatMap((s) => [s, n - s]);
  }
  return order;
}

/** First-round pairs of seeds; a seed above `players` is a bye (null). */
export function firstRound(players: number): [number, number | null][] {
  const size = bracketSize(players);
  const order = seedOrder(size);
  const out: [number, number | null][] = [];
  for (let i = 0; i < size; i += 2) {
    const a = order[i]!;
    const b = order[i + 1]!;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    out.push([lo, hi <= players ? hi : null]);
  }
  return out;
}

export function roundCount(players: number): number {
  return Math.log2(bracketSize(players));
}

export function roundLabel(round: number, rounds: number): string {
  const left = rounds - round; // 0 = final
  if (left === 0) return 'Final';
  if (left === 1) return 'Semi-finals';
  if (left === 2) return 'Quarter-finals';
  return `Round of ${2 ** (left + 1)}`;
}

export interface MatchSide {
  userId: string;
  seed: number;
  /** Best verified result in the round, or null when they didn't play. */
  best: number | null;
  /** When the best was reached (ms). */
  at: number | null;
}

/** Who goes through, and why. Pure. */
export function decideMatch(
  a: MatchSide,
  b: MatchSide | null,
): {
  winner: string;
  loser: string | null;
  why: 'bye' | 'score' | 'earlier' | 'walkover' | 'seed';
} {
  if (!b) return { winner: a.userId, loser: null, why: 'bye' };
  if (a.best === null && b.best === null) {
    const [w, l] = a.seed <= b.seed ? [a, b] : [b, a];
    return { winner: w.userId, loser: l.userId, why: 'seed' };
  }
  if (a.best === null || b.best === null) {
    const [w, l] = a.best === null ? [b, a] : [a, b];
    return { winner: w.userId, loser: l.userId, why: 'walkover' };
  }
  if (a.best !== b.best) {
    const [w, l] = a.best > b.best ? [a, b] : [b, a];
    return { winner: w.userId, loser: l.userId, why: 'score' };
  }
  const [w, l] = (a.at ?? 0) <= (b.at ?? 0) ? [a, b] : [b, a];
  return { winner: w.userId, loser: l.userId, why: 'earlier' };
}

// ---------------------------------------------------------------- seasons (pure)

export function seasonKeyOf(d: Date, length: SeasonLength): string {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  return length === 'quarter'
    ? `${y}-Q${Math.floor(m / 3) + 1}`
    : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export function seasonWindow(key: string): { start: Date; end: Date } {
  const q = /^(\d{4})-Q([1-4])$/.exec(key);
  if (q) {
    const y = Number(q[1]);
    const m = (Number(q[2]) - 1) * 3;
    return { start: new Date(Date.UTC(y, m, 1)), end: new Date(Date.UTC(y, m + 3, 1)) };
  }
  const mm = /^(\d{4})-(\d{2})$/.exec(key);
  if (!mm) throw new Error(`bad season key ${key}`);
  const y = Number(mm[1]);
  const m = Number(mm[2]) - 1;
  return { start: new Date(Date.UTC(y, m, 1)), end: new Date(Date.UTC(y, m + 1, 1)) };
}

/** The season before `key`. */
export function previousSeason(key: string): string {
  const { start } = seasonWindow(key);
  return seasonKeyOf(new Date(start.getTime() - 1), /Q/.test(key) ? 'quarter' : 'month');
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export function seasonLabel(key: string): string {
  const q = /^(\d{4})-Q([1-4])$/.exec(key);
  if (q) return `Season Q${q[2]} ${q[1]}`;
  const mm = /^(\d{4})-(\d{2})$/.exec(key);
  return mm ? `${MONTHS[Number(mm[2]) - 1]} ${mm[1]} season` : key;
}

// ---------------------------------------------------------------- weekly cups (pure)

export type CupSection = 'games' | 'brain';
/** Points of the official weekly cups for places 1 to 3. */
export const WEEKLY_PRIZES = [300, 150, 75];
/** Prizes are paid only when at least this many people really played. */
export const WEEKLY_MIN_PLAYED = 4;
export const WEEKLY_MAX_PLAYERS = 1000;
/** Cups of their own that one member of the Network may have open at a time. */
export const OWN_CUPS_MAX = 2;

export interface WeeklyCup {
  /** Unique for ever: a cup is made once, on any number of servers. */
  series: string;
  section: CupSection;
  name: string;
  game: string;
  format: TournamentFormat;
  startsAt: Date;
  hours: number;
  maxPlayers: number;
}

/** Monday 00:00 UTC of the week `d` is in. */
export function cupWeekStart(d: Date): Date {
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
}

/** Games everybody can play alone at any time, with a result the server has checked. */
export const CUP_GAMES: Record<CupSection, string[]> = {
  games: HUB_GAMES.filter(
    (g) =>
      g.solo && !g.variants && !g.retired && matchableGame(g) && sectionOfGame(g.id) === 'games',
  ).map((g) => g.id),
  // The daily puzzles moved to Brain Arena (docs/gaming-center.md), and their cups with them.
  brain: [
    ...DAILY_GAMES.filter((g) => matchableGame(HUB_GAME_BY_ID[g]) && sectionOfGame(g) === 'brain'),
    ...BRAIN_GAMES.filter((g) => matchableGame(g)).map((g) => g.id),
  ],
};

/**
 * The cups of this week, the same for everybody: per section one for the best result of the week
 * (come in at any time) and one knockout that starts on Friday at 12:00 UTC.
 */
export function weeklyCups(now: Date, off: readonly string[] = []): WeeklyCup[] {
  const start = cupWeekStart(now);
  const n = Math.round(start.getTime() / 604_800_000);
  const key = start.toISOString().slice(0, 10);
  return (['games', 'brain'] as const).flatMap((section): WeeklyCup[] => {
    const pool = CUP_GAMES[section].filter((g) => !off.includes(g));
    if (!pool.length) return [];
    const week = pool[n % pool.length]!;
    const duel = pool[(n + Math.floor(pool.length / 2)) % pool.length]!;
    const label = section === 'brain' ? 'Brain ' : '';
    return [
      {
        series: `weekly:${section}:${key}`,
        section,
        name: `Weekly ${label}Cup: ${hubGameTitle(week)}`.slice(0, 60),
        game: week,
        format: 'score',
        startsAt: start,
        hours: 168,
        maxPlayers: WEEKLY_MAX_PLAYERS,
      },
      {
        series: `knockout:${section}:${key}`,
        section,
        name: `Friday ${label}Knockout: ${hubGameTitle(duel)}`.slice(0, 60),
        game: duel,
        format: 'knockout',
        startsAt: new Date(start.getTime() + 4.5 * 86_400_000),
        hours: 24,
        maxPlayers: 64,
      },
    ];
  });
}

// ---------------------------------------------------------------- views

export interface TournamentPlayerView {
  userId: string;
  name: string;
  seed: number | null;
  out: boolean;
  place: number | null;
}

export interface TournamentMatchView {
  id: string;
  round: number;
  a: { userId: string; name: string; best: number | null } | null;
  b: { userId: string; name: string; best: number | null } | null;
  winner: string | null;
  why: string | null;
  status: 'waiting' | 'live' | 'done';
}

export interface TournamentRoundView {
  n: number;
  label: string;
  startsAt: string;
  endsAt: string;
  matches: TournamentMatchView[];
}

export interface TournamentStandingRow {
  rank: number;
  userId: string;
  name: string;
  best: number;
  played: number;
  me: boolean;
}

export interface TournamentView {
  id: string;
  name: string;
  description: string;
  game: string;
  format: TournamentFormat;
  stakes: Stakes;
  prizes: number[];
  maxPlayers: number;
  hours: number;
  status: TournamentStatus;
  startsAt: string;
  /** When it is expected to (or did) finish. */
  endsAt: string;
  createdBy: string;
  createdByName: string;
  playerCount: number;
  joined: boolean;
  canManage: boolean;
  section: CupSection;
  /** One of the weekly cups made by SampConnect. */
  official: boolean;
  /** Prizes need this many people who really played; null without such a rule. */
  minPlayed: number | null;
  /** Sign-up is open for you now (a weekly best-score cup takes people while it runs). */
  canJoin: boolean;
  /** Knockout: points per match from the competitive rules (kind `tournament`). */
  preview: { win: number; loss: number; deducts: boolean } | null;
  podium: { place: number; userId: string; name: string; prize: number }[];
  /** Filled in on the tournament's own page. */
  players?: TournamentPlayerView[];
  rounds?: TournamentRoundView[];
  standings?: TournamentStandingRow[];
  mine?: {
    place: number | null;
    out: boolean;
    /** Your match in the current round (knockout). */
    match: TournamentMatchView | null;
  } | null;
}

export interface SeasonRow {
  rank: number;
  userId: string;
  name: string;
  points: number;
  played: number;
  me: boolean;
}

export interface SeasonView {
  enabled: boolean;
  key: string;
  label: string;
  startsAt: string;
  endsAt: string;
  prizes: number[];
  rows: SeasonRow[];
  me: SeasonRow | null;
  past: {
    key: string;
    label: string;
    champions: { place: number; userId: string; name: string; points: number; prize: number }[];
  }[];
}
