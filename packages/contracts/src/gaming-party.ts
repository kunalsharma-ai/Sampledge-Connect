/**
 * Playing together for longer than one match (docs/multiplayer.md): a Gaming Party that stays
 * together from game to game, the gaming profile, and watching a public match. As everywhere in
 * games, people see each other's player name and avatar, never who they are.
 */
import { z } from 'zod';
import type { SkillTier } from './game-competition.js';
import { DIFFICULTIES } from './games-solo.js';
import { ClientIdSchema, ServerIdSchema } from './ids.js';
import {
  CLOSE_GAMES,
  COMPANY_GAMES,
  ROOM_CODE_CHARS,
  type PlayerAvatar,
  type PlayerRecord,
  type PlayerState,
} from './games-match.js';
import type { HubGame } from './games-hub.js';
import type { PlayerCardView } from './gaming-identity.js';

// ---------------------------------------------------------------- Gaming Party

/** As many as the biggest Battle Room holds. */
export const PARTY_MAX = 8;
/** Asked and not answered: the invitation is over after this. */
export const PARTY_INVITE_MS = 24 * 3_600_000;
/** Nobody did anything in it for this long: the party is gone. */
export const PARTY_KEEP_DAYS = 60;
export const PARTY_CODE_LENGTH = 7;
/** One longer than a room's code, so that the two are never mixed up. */
export const isPartyCode = (code: string) =>
  code.length === PARTY_CODE_LENGTH && [...code].every((c) => ROOM_CODE_CHARS.includes(c));

export interface PartyMember {
  /** Means this person to you only; opens no profile. */
  key: string;
  name: string;
  avatar: PlayerAvatar;
  me: boolean;
  /** Picks the games and may take people out. */
  leader: boolean;
  /** 'offline' also for somebody who hides in games. */
  state: PlayerState;
  game: string | null;
}
export interface GamingParty {
  id: string;
  /** Others join with it. */
  code: string;
  members: PartyMember[];
  /** Asked, and not answered yet. */
  invited: { key: string; name: string; avatar: PlayerAvatar }[];
  /** What the party plays now. */
  room: {
    roomId: string;
    game: string;
    status: 'lobby' | 'active';
    /** You are in it. */
    joined: boolean;
    players: number;
    max: number;
  } | null;
}
export interface PartyInvite {
  id: string;
  from: { name: string; avatar: PlayerAvatar };
  /** People in it now. */
  size: number;
  expiresAt: number;
}
export interface MyParty {
  party: GamingParty | null;
  invites: PartyInvite[];
  serverNow: number;
}

const KeySchema = z.string().regex(/^p[a-f0-9]{31}$/);
export const PartyInviteRequestSchema = z.union([
  /** Somebody from a list of players. */
  z.object({ key: KeySchema }),
  /** One of your connections or colleagues. */
  z.object({ userId: ServerIdSchema }),
]);
export type PartyInviteRequest = z.input<typeof PartyInviteRequestSchema>;
export const PartyAnswerRequestSchema = z.object({
  id: ServerIdSchema,
  action: z.enum(['accept', 'decline', 'block']),
});
export type PartyAnswerRequest = z.input<typeof PartyAnswerRequestSchema>;
export const PartyJoinRequestSchema = z.object({ code: z.string().trim().min(4).max(12) });
/** The leader takes somebody out, or hands the party over. */
export const PartyMemberRequestSchema = z.object({
  key: KeySchema,
  action: z.enum(['remove', 'lead']),
});
export type PartyMemberRequest = z.input<typeof PartyMemberRequestSchema>;
/** A room for the party. Free places can be opened to others once it has gathered. */
export const PartyPlayRequestSchema = z
  .object({
    clientId: ClientIdSchema,
    game: z.string().min(1).max(40),
    /** Places in the room; a party of two may also play a game for two. */
    size: z.number().int().min(2).max(PARTY_MAX),
    teams: z.boolean().default(false),
    difficulty: z.enum(DIFFICULTIES).optional(),
  })
  .refine((b) => !b.teams || (b.size >= 4 && b.size % 2 === 0), 'Two teams need an even number');
export type PartyPlayRequest = z.input<typeof PartyPlayRequestSchema>;

/** The ways this many people can play this game: places, and in teams or not. */
export function partySizes(
  g: Pick<HubGame, 'players' | 'modes'>,
  people: number,
  teams: boolean,
): { size: number; teams: boolean }[] {
  const out: { size: number; teams: boolean }[] = [];
  const max = Math.min(PARTY_MAX, g.players.max);
  for (const size of [2, 3, 4, 5, 6, 7, 8]) {
    if (size < people || size > max) continue;
    // Exactly the party, or a size other players are put into.
    if (size !== people && ![2, 3, 4, 6, 8].includes(size)) continue;
    if (size === 2 ? g.modes.includes('two') : g.modes.includes('group') && size >= g.players.min)
      out.push({ size, teams: false });
    if (teams && size >= 4 && size % 2 === 0) out.push({ size, teams: true });
  }
  return out;
}

// ---------------------------------------------------------------- gaming profile

export interface GamingProfile {
  me: boolean;
  /** Good for a challenge or a party invitation; null for yourself. */
  key: string | null;
  name: string;
  avatar: PlayerAvatar;
  /** They keep their results to themselves: only name and avatar are filled in. */
  hidden: boolean;
  state: PlayerState | null;
  /** You may challenge them now. */
  open: boolean;
  /** Matches against other players. */
  record: Pick<PlayerRecord, 'played' | 'wins' | 'losses' | 'draws'> & { winRate: number | null };
  /** Their best tier in any game. */
  tier: SkillTier | null;
  /** Most played first; `rank` among the rated players of that game. */
  games: ({ game: string; rank: number | null } & PlayerRecord)[];
  /** Ranks, streak title, Player ID: what their player card shows. Null: hidden. */
  card: PlayerCardView | null;
  badges: { id: string; title: string; emoji: string; description: string; at: string }[];
  /** All badges, also those not in the list above. */
  badgeCount: number;
  cups: { gold: number; silver: number; bronze: number };
  /** The last matches, without who it was against. */
  recent: { game: string; result: 'win' | 'loss' | 'draw'; players: number; at: string }[];
}
/** Won of those with a winner, in percent. */
export const winRateOfMatches = (r: { wins: number; losses: number }): number | null =>
  r.wins + r.losses ? Math.round((r.wins / (r.wins + r.losses)) * 100) : null;

// ---------------------------------------------------------------- watching a match

/** Boards on which everybody sees the same: nothing hidden can reach a player through a viewer. */
export const WATCH_BOARDS: readonly string[] = [
  'tictactoe',
  'connect4',
  'chess',
  'checkers',
  'dots',
  'flip',
  'seedsow',
  'ludo',
  'memory',
  'wordchain',
];
/** Only the scores are shown: the board would give answers away. */
export const WATCH_SCORES: readonly string[] = [
  'race',
  'arena',
  'brainbattle',
  'trivia',
  'scramblebattle',
  'live',
];
export const watchableGame = (g: Pick<HubGame, 'id' | 'room'> | null | undefined): boolean =>
  !!g?.room &&
  !CLOSE_GAMES.includes(g.id) &&
  !COMPANY_GAMES.includes(g.id) &&
  (WATCH_BOARDS.includes(g.room) || WATCH_SCORES.includes(g.room));

export const WATCH_CHEERS = ['👏', '🔥', '😮', '💪', '🎉', '❤️'] as const;
export type WatchCheer = (typeof WATCH_CHEERS)[number];
/** The viewer's device asks this often; who has not for WATCH_GONE_MS isn't counted any more. */
export const WATCH_BEAT_MS = 2_500;
export const WATCH_GONE_MS = 12_000;

export interface WatchRow {
  roomId: string;
  game: string;
  mode: 'two' | 'group' | 'teams';
  players: { name: string; avatar: PlayerAvatar; team: number | null }[];
  watching: number;
  startedAt: string;
}
/** A match as somebody sees it who doesn't play. Players are seats; there are no ids in it. */
export interface WatchView {
  roomId: string;
  game: string;
  kind: string;
  mode: 'two' | 'group' | 'teams';
  status: 'active' | 'finished' | 'cancelled';
  seats: {
    name: string;
    avatar: PlayerAvatar;
    team: number | null;
    score: number | null;
    /** Left, or out of the match. */
    gone: boolean;
    turn: boolean;
    /** In a race: the run is over. */
    done: boolean;
  }[];
  teamNames: string[];
  /** Null where only the scores are shown. */
  board: unknown;
  version: number;
  /** Seats that won, once it is over. */
  winners: number[] | null;
  startedAt: string;
  watching: number;
  /** All cheers of this match. */
  cheers: Partial<Record<WatchCheer, number>>;
  serverNow: number;
}
export const WatchCheerRequestSchema = z.object({ emoji: z.enum(WATCH_CHEERS) });
/** What the players hear of it: how many watch, and a cheer now and then. */
export interface WatchNews {
  roomId: string;
  watching: number;
  cheer: WatchCheer | null;
}
