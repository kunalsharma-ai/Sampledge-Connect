/**
 * My Gaming Profile (docs/gaming-profile.md): one gaming name per person in all of SampConnect, a
 * Player ID that never changes, and the boards by verified results.
 */
import { z } from 'zod';
import { winRuns, type GameOutcomeKind } from './game-stats.js';
import type { HubMode, MyGames } from './games-hub.js';
import { GAMER_NAME_MAX, cleanGamerName, gamerNameKey, gamerNameProblem } from './games-hub.js';
import type { PlayerAvatar, PlayerState } from './games-match.js';
import type { Difficulty } from './games-solo.js';
import type { MyRanks } from './player-ranks.js';

// ─── the name ────────────────────────────────────────────────────────────────

/** Set in MADP → Ranks & achievements. */
export const GamingNameRulesSchema = z
  .object({
    /** So many changes … */
    changes: z.number().int().min(0).max(50),
    /** … in so many days. The first name is always free. */
    days: z.number().int().min(1).max(365),
    /** For so many days nobody else can take a name somebody gave up. */
    holdDays: z.number().int().min(0).max(365),
    /** Words no player name may contain, on top of the built-in ones. */
    blocked: z.array(z.string().trim().min(3).max(30)).max(200),
  })
  .strict();
export type GamingNameRules = z.infer<typeof GamingNameRulesSchema>;
export const DEFAULT_GAMING_NAME_RULES: GamingNameRules = {
  changes: 2,
  days: 30,
  holdDays: 30,
  blocked: [],
};

/** Letters of two alphabets in one name are used to look like somebody else. */
function mixedLetters(name: string): boolean {
  const latin = /\p{Script=Latin}/u.test(name);
  return latin && /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}]/u.test(name);
}
/** Why this can't be a gaming name (null: it can). Whether it is free only the server knows. */
export function gamingNameProblem(raw: string, blocked: readonly string[] = []): string | null {
  const name = cleanGamerName(raw);
  const p = gamerNameProblem(name);
  if (p) return p;
  if (mixedLetters(name)) return 'Use the letters of one alphabet';
  const key = gamerNameKey(name);
  if (blocked.some((w) => gamerNameKey(w) && key.includes(gamerNameKey(w))))
    return 'That name isn’t allowed. Pick another one';
  return null;
}

const BEFORE = ['Nova', 'Shadow', 'Pixel', 'Cyber', 'Turbo', 'Mighty', 'Lunar', 'Royal'];
const AFTER = ['Knight', 'Falcon', 'Storm', 'Hunter', 'Legend', 'Rider', 'Fox', 'X'];
/** Names close to the wanted one, best first. Which of them are free only the server knows. */
export function gamingNameIdeas(raw: string, seed = 0): string[] {
  const base = cleanGamerName(raw)
    .replace(/[^\p{L}\p{M}\p{N}]/gu, '')
    .replace(/\d+$/, '');
  const word = base.length >= 2 ? base : '';
  const pick = <T>(l: readonly T[], i: number) => l[(seed + i) % l.length]!;
  const ideas: string[] = [];
  for (let i = 0; i < 8; i++) {
    if (word) {
      ideas.push(`${word}${pick(AFTER, i)}`, `${pick(BEFORE, i)}${word}`);
      ideas.push(`${word}${10 + ((seed * 7 + i * 13) % 90)}`);
    } else
      ideas.push(`${pick(BEFORE, i)}${pick(AFTER, i * 3 + 1)}${10 + ((seed * 7 + i * 13) % 90)}`);
  }
  return [...new Set(ideas)].filter(
    (n) => n.length <= GAMER_NAME_MAX && !gamingNameProblem(n) && n !== raw,
  );
}

/** GET /v1/games/match/me/name?name= */
export interface GamingNameCheck {
  name: string;
  /** Yours to take right now. */
  free: boolean;
  problem: string | null;
  ideas: string[];
}
export interface GamingNameState {
  /** Null: you play under a made-up name until you pick one. */
  own: string | null;
  /** Somebody else in SampConnect had this name first: pick a new one to have it for yourself. */
  shared: boolean;
  /** Changes left now, and when the next one comes back. */
  left: number;
  nextAt: string | null;
  rules: Pick<GamingNameRules, 'changes' | 'days'>;
}

// ─── the Player ID ───────────────────────────────────────────────────────────

/** Without letters and digits that look alike. */
export const PLAYER_ID_ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';
export const PLAYER_ID = /^SC-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/;
export function playerIdFrom(bytes: Uint8Array): string {
  const c = [...bytes.slice(0, 8)].map((b) => PLAYER_ID_ALPHABET[b % PLAYER_ID_ALPHABET.length]);
  return `SC-${c.slice(0, 4).join('')}-${c.slice(4).join('')}`;
}

/** A Player ID as people type it (small letters, without the lines), or null. */
export function playerIdOf(raw: string): string | null {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const id = c.length === 10 && c.startsWith('SC') ? `SC-${c.slice(2, 6)}-${c.slice(6)}` : '';
  return PLAYER_ID.test(id) ? id : null;
}

// ─── the player card ─────────────────────────────────────────────────────────

export const CARD_LOOKS = [
  { id: 'night', title: 'Night', colors: ['#0f172a', '#3b2a8c'] },
  { id: 'teal', title: 'Teal', colors: ['#053b3c', '#0d7768'] },
  { id: 'sunset', title: 'Sunset', colors: ['#7a1f3d', '#b84f14'] },
  { id: 'royal', title: 'Royal', colors: ['#3b0f6b', '#8b2fc9'] },
  { id: 'ocean', title: 'Ocean', colors: ['#0b2a5b', '#1173b8'] },
  { id: 'forest', title: 'Forest', colors: ['#10331f', '#3a7d3a'] },
] as const satisfies readonly { id: string; title: string; colors: readonly [string, string] }[];
export type CardLook = (typeof CARD_LOOKS)[number]['id'];
export const PlayerCardPrefsSchema = z
  .object({
    look: z.enum(CARD_LOOKS.map((l) => l.id) as [CardLook, ...CardLook[]]).default('night'),
    /** Others see my SampCoins on my card. */
    coins: z.boolean().default(false),
    achievements: z.boolean().default(true),
  })
  .strict();
export type PlayerCardPrefs = z.infer<typeof PlayerCardPrefsSchema>;
export const DEFAULT_PLAYER_CARD: PlayerCardPrefs = PlayerCardPrefsSchema.parse({});
export const cardLook = (id: string) => CARD_LOOKS.find((l) => l.id === id) ?? CARD_LOOKS[0];

/** What makes up a player card, yours or somebody else's. */
export interface PlayerCardView {
  name: string;
  avatar: PlayerAvatar;
  playerId: string;
  look: CardLook;
  /** Ranks 1-10 with the emblem they wear. */
  games: { rank: number; title: string; art: number };
  brain: { rank: number; title: string; art: number };
  /** The streak title reached so far. */
  streak: { title: string; art: number; days: number } | null;
  /** Null: not shown to others. */
  coins: number | null;
  achievements: { earned: number; of: number; best: { title: string; emoji: string }[] } | null;
}

// ─── the profile ─────────────────────────────────────────────────────────────

/** Finished matches against people. Rounds alone or against the computer are not in here. */
export interface PeopleRecord {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  /** In percent of those with a winner; null until there is one. */
  winRate: number | null;
  lossRate: number | null;
  /** Matches won in a row, now and at best. */
  run: number;
  bestRun: number;
  /** The last five, newest first. */
  form: GameOutcomeKind[];
}
/** From match results, newest first. */
export function peopleRecord(outcomes: readonly GameOutcomeKind[]): PeopleRecord {
  const done = outcomes.filter((o) => o !== 'left');
  const n = (k: GameOutcomeKind) => done.filter((o) => o === k).length;
  const [wins, losses, draws] = [n('win'), n('loss'), n('draw')];
  const runs = winRuns([...done].reverse());
  const winRate = wins + losses ? Math.round((wins / (wins + losses)) * 100) : null;
  return {
    played: done.length,
    wins,
    losses,
    draws,
    winRate,
    lossRate: winRate === null ? null : 100 - winRate,
    run: runs.current,
    bestRun: runs.best,
    form: done.slice(0, 5),
  };
}

export interface SectionStats {
  /** Only matches against people: what the gaming card shows as wins, defeats and rates. */
  people: PeopleRecord;
  /** Finished games. */
  played: number;
  wins: number;
  losses: number;
  draws: number;
  /** In percent of those with a winner. */
  winRate: number | null;
  /** Wins in a row. */
  run: number;
  bestRun: number;
  best: { game: string; score: number; difficulty: Difficulty | null; at: string } | null;
  /** Your place by rating among everybody. */
  place: number | null;
  /** Most played first. */
  games: {
    game: string;
    played: number;
    wins: number;
    best: number;
    rating: number | null;
    /** Among the rated players of this game. */
    place: number | null;
  }[];
}
export interface MyGamingProfile {
  /** Your own name and photo, for your eyes: others see only `card`. */
  self: { name: string; photo: string | null };
  card: PlayerCardView;
  prefs: PlayerCardPrefs;
  name: GamingNameState;
  state: PlayerState | null;
  ranks: MyRanks;
  games: SectionStats;
  brain: SectionStats;
  /** Days with a Brain Arena round: in a row now, and in all. */
  practice: { streak: number; days: number };
  /** Matches against other players. */
  people: { played: number; wins: number; losses: number; draws: number; winRate: number | null };
  cups: { gold: number; silver: number; bronze: number };
  achievements: MyGames['achievements'];
  /** Which sections this person has. */
  sections: ('games' | 'brain')[];
  /** You are left out of the boards (Game privacy). */
  offBoards: boolean;
  since: string | null;
}

export const PROFILE_SECTIONS = ['all', 'games', 'brain'] as const;
export type ProfileSection = (typeof PROFILE_SECTIONS)[number];
export const MatchLogQuerySchema = z.object({
  section: z.enum(PROFILE_SECTIONS).default('all'),
  /** Rows before this moment. */
  before: z.iso.datetime().optional(),
});
export const MATCH_LOG_PAGE = 30;
export interface MatchLogRow {
  id: string;
  game: string;
  mode: HubMode | 'daily';
  outcome: GameOutcomeKind;
  difficulty: Difficulty | null;
  score: number;
  coins: number;
  /** People who played, you included. */
  players: number;
  at: string;
}
export interface MatchLog {
  rows: MatchLogRow[];
  /** Ask with this as `before` for more. */
  next: string | null;
}

/** GET /v1/games/match/me/progress?section=games|brain */
export const PROGRESS_WEEKS = 12;
export const ProgressQuerySchema = z.object({ section: z.enum(['games', 'brain']) });
export interface ProgressWeek {
  /** Monday, UTC. */
  from: string;
  /** Finished games, alone ones too. */
  finished: number;
  /** Finished matches against people. */
  won: number;
  drawn: number;
  lost: number;
  coins: number;
}
export interface GamingProgress {
  /** Oldest first, the last one is this week. */
  weeks: ProgressWeek[];
  /** By shelf, most played first. */
  kinds: { id: string; title: string; emoji: string; finished: number; won: number }[];
}

// ─── boards ──────────────────────────────────────────────────────────────────

export const PLAYER_BOARDS = [
  {
    id: 'overall',
    title: 'Overall',
    how: 'Your Games rank and your Brain Arena rank together. 1,000 is the top of both.',
  },
  { id: 'games', title: 'Games', how: 'By Games rating, from rated matches against people.' },
  { id: 'brain', title: 'Brain Arena', how: 'By Brain Arena rating, from checked rounds.' },
  { id: 'game', title: 'One game', how: 'By rating in this game.' },
  {
    id: 'week',
    title: 'This week',
    how: 'What checked games of this week were worth: harder and better play counts more.',
  },
  { id: 'month', title: 'This month', how: 'The same for this calendar month.' },
  { id: 'ever', title: 'All time', how: 'The same for everything ever played.' },
  {
    id: 'cups',
    title: 'Tournaments',
    how: 'Three for a first place, two for a second, one for a third.',
  },
] as const;
export type PlayerBoardId = (typeof PLAYER_BOARDS)[number]['id'];
/** What the boards by time and the tournaments count. */
export const BOARD_SCOPES = ['all', 'games', 'brain', 'math', 'iq', 'game'] as const;
export type BoardScope = (typeof BOARD_SCOPES)[number];
export const PlayerBoardQuerySchema = z.object({
  board: z.enum(PLAYER_BOARDS.map((b) => b.id) as [PlayerBoardId, ...PlayerBoardId[]]),
  /** For week, month, ever and cups; `game` counts one game. */
  scope: z.enum(BOARD_SCOPES).default('all'),
  game: z
    .string()
    .regex(/^[a-z0-9-]{1,40}$/)
    .optional(),
});
export interface PlayerBoardRow {
  place: number;
  me: boolean;
  /** Opens their gaming profile; null for you. */
  key: string | null;
  name: string;
  avatar: PlayerAvatar;
  value: number;
  /** The rank to show next to the name. */
  badge: { system: 'games' | 'brain'; rank: number } | null;
}
export interface PlayerBoard {
  board: PlayerBoardId;
  rows: PlayerBoardRow[];
  /** You, when you are further down. */
  me: PlayerBoardRow | null;
  hidden: boolean;
}
/** 0-1,000: half from each rank, with the way to the next one. */
export function competitiveScore(
  games: { rank: number; progress: number },
  brain: { rank: number; progress: number },
): number {
  const half = (r: { rank: number; progress: number }) =>
    r.rank >= 10 ? 10 : r.rank - 1 + Math.min(1, Math.max(0, r.progress));
  return Math.round((half(games) + half(brain)) * 50);
}
