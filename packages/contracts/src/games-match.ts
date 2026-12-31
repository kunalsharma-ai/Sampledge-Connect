/**
 * Playing with people you don't know (docs/multiplayer.md): Find an Opponent, the Gaming Arena,
 * rooms by code and the chat inside a match. One engine for Games and Brain Arena. What strangers
 * see of each other is a player card (player name, avatar, results in games) and nothing else.
 */
import { z } from 'zod';
import type { AvatarSpec } from './avatar.js';

import { DEFAULT_RATING, skillTierFor, type SkillTier } from './game-competition.js';
import { ClientIdSchema, ServerIdSchema } from './ids.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';
import { gamerNameKey, isRudeKey, isRudeWord, type HubGame, type RoomView } from './games-hub.js';

// ---------------------------------------------------------------- which games

/** Played with your connections or people who have the room's code, never with a stranger. */
export const CLOSE_GAMES: readonly string[] = ['sketch', 'truths', 'guesswho', 'thisorthat'];
/** Made by one company for its own people. */
export const COMPANY_GAMES: readonly string[] = ['brain-orgquiz', 'brain-orgtyping'];

type Playable = Pick<HubGame, 'id' | 'room' | 'modes' | 'retired'>;
/** Can two people who don't know each other be matched in this game? */
export const matchableGame = (g: Playable | null | undefined): boolean =>
  !!g?.room &&
  !g.retired &&
  g.modes.includes('two') &&
  !CLOSE_GAMES.includes(g.id) &&
  !COMPANY_GAMES.includes(g.id);
/** Can it be played in a room others find in the Gaming Arena, or join by code? */
export const roomGame = (g: Playable | null | undefined, open: boolean): boolean =>
  !!g?.room &&
  !g.retired &&
  !COMPANY_GAMES.includes(g.id) &&
  (!open || !CLOSE_GAMES.includes(g.id)) &&
  g.modes.some((m) => m === 'two' || m === 'group');

/** Everybody plays the same thing at the same time and has a score: made for teams as well. */
const SCORED_ROOMS = ['race', 'arena', 'brainbattle', 'trivia', 'scramblebattle'];
/** Can it be played by three or more who don't know each other? */
export const battleGame = (g: (Playable & Pick<HubGame, 'players'>) | null | undefined): boolean =>
  matchableGame(g) && !!g?.modes.includes('group') && g.players.max > 2;
/** Can it be played two against two? The scores of a team are added up. */
export const teamGame = (g: (Playable & Pick<HubGame, 'players'>) | null | undefined): boolean =>
  battleGame(g) && g!.players.max >= 4 && SCORED_ROOMS.includes(g!.room!);

// ---------------------------------------------------------------- the clock of a match

/** Time to accept a match that was found. */
export const OFFER_MS = 30_000;
/** The device says "still looking" this often, and is taken off the list after SEEK_GONE_MS. */
export const SEEK_BEAT_MS = 3_000;
export const SEEK_GONE_MS = 12_000;
/** A tab in the background may only speak once a minute: with an open connection it stays this long. */
export const SEEK_HIDDEN_MS = 75_000;
/** Both screens have this long to open the room they were put into. */
export const CONNECT_MS = 20_000;
/** Nobody for the same game after this: somebody who waits for another one will do. */
export const WIDEN_MS = 5_000;
/** After "someone else" the two are not offered to each other for this long. */
export const PASS_MS = 60_000;
/** In a match the device says "still here" this often. */
export const HERE_MS = 10_000;
/** Shown as reconnecting after this, and out of the match after MATCH_GONE_MS. */
export const MATCH_AWAY_MS = 25_000;
export const MATCH_GONE_MS = 60_000;
/** 3-2-1 before a match begins; the room's `startedAt` is when it ends. */
export const COUNTDOWN_MS = 3_500;
/** A Battle Room that is full begins after this, so everybody sees who is there. */
export const BATTLE_FULL_MS = 5_000;
/** Everybody in it wants to play already (a rematch): the others get this long to come along. */
export const BATTLE_AGAIN_MS = 10_000;
/** With free places it waits this long for more players before it begins with those it has. */
export const battleWaitMs = (players: number): number => (players > 2 ? 20_000 : 45_000);
/** Not at the device any more: the place in the lobby is free again. */
export const BATTLE_GONE_MS = 45_000;
/** Time for one turn; games that need more thought get more. */
export const matchTurnMs = (kind: string): number =>
  ({ chess: 180_000, fleet: 120_000, wordguess: 120_000, teamsudoku: 300_000 })[kind] ?? 60_000;

// ---------------------------------------------------------------- player cards

export interface PlayerAvatar {
  /** Drawn from your player id when you have not made an avatar. */
  emoji: string;
  from: string;
  to: string;
  /** The avatar you made in Avatar Studio (without its nameplate). */
  spec?: AvatarSpec | null;
  /** Your photo: only when you switched it on for games. */
  photo?: string | null;
}
export interface PlayerRecord {
  rating: number;
  tier: SkillTier;
  played: number;
  wins: number;
  losses: number;
  draws: number;
}
/** What another player sees of you. */
export interface PlayerCard {
  name: string;
  avatar: PlayerAvatar;
  /** In the game this card is about. */
  record: PlayerRecord;
}
export const NEW_PLAYER: PlayerRecord = {
  rating: DEFAULT_RATING,
  tier: skillTierFor(DEFAULT_RATING),
  played: 0,
  wins: 0,
  losses: 0,
  draws: 0,
};

const ADJECTIVES = [
  'Brave', 'Swift', 'Lucky', 'Clever', 'Mighty', 'Cosmic', 'Golden', 'Silent', 'Rapid', 'Happy',
  'Royal', 'Sunny', 'Turbo', 'Epic', 'Smart', 'Bold', 'Jolly', 'Magic', 'Super', 'Cool',
]; // prettier-ignore
const ANIMALS: [string, string][] = [
  ['Tiger', '🐯'], ['Panda', '🐼'], ['Falcon', '🦅'], ['Fox', '🦊'], ['Lion', '🦁'],
  ['Koala', '🐨'], ['Dolphin', '🐬'], ['Owl', '🦉'], ['Wolf', '🐺'], ['Rabbit', '🐰'],
  ['Penguin', '🐧'], ['Turtle', '🐢'], ['Unicorn', '🦄'], ['Dragon', '🐲'], ['Octopus', '🐙'],
  ['Peacock', '🦚'], ['Elephant', '🐘'], ['Parrot', '🦜'], ['Shark', '🦈'], ['Bee', '🐝'],
]; // prettier-ignore
const COLOURS: [string, string][] = [
  ['#6366F1', '#A855F7'], ['#0EA5E9', '#22D3EE'], ['#F97316', '#FACC15'], ['#EC4899', '#F43F5E'],
  ['#10B981', '#84CC16'], ['#8B5CF6', '#EC4899'], ['#14B8A6', '#3B82F6'], ['#EF4444', '#F97316'],
]; // prettier-ignore
/** A player name and avatar made from a number, the same every time. */
export function madeUpPlayer(seed: number): { name: string; avatar: PlayerAvatar } {
  const n = seed >>> 0;
  const [animal, emoji] = ANIMALS[n % ANIMALS.length]!;
  const [from, to] = COLOURS[Math.floor(n / 20) % COLOURS.length]!;
  const adj = ADJECTIVES[Math.floor(n / 160) % ADJECTIVES.length]!;
  return {
    name: `${adj} ${animal} ${1000 + (Math.floor(n / 3200) % 9000)}`,
    avatar: { emoji, from, to },
  };
}

// ---------------------------------------------------------------- looking for an opponent

export const FindOpponentRequestSchema = z.object({
  /** null = any game. */
  game: z.string().min(1).max(40).nullable().default(null),
  difficulty: z.enum(DIFFICULTIES).optional(),
  /** Play this waiting player from the Gaming Arena, when they are still free. */
  wants: z.string().max(64).optional(),
  /** Only Brain Arena games or only Games when no game is named. */
  section: z.enum(['games', 'brain']).optional(),
  /** Roulette: with no game named, any game that can be played, not one you know. */
  roulette: z.boolean().optional(),
});
export type FindOpponentRequest = z.input<typeof FindOpponentRequestSchema>;
export const AnswerOfferRequestSchema = z.object({
  offerId: ServerIdSchema,
  accept: z.boolean(),
  /** The game you saw when you pressed: it may have been changed in that moment. */
  game: z.string().max(40).optional(),
  /** Yes, but the game you asked for. The other one is asked again. */
  swap: z.boolean().optional(),
});

export interface MatchOffer {
  offerId: string;
  game: string;
  expiresAt: number;
  me: PlayerCard;
  them: PlayerCard;
  accepted: boolean;
  theyAccepted: boolean;
  /** You named another game than the one on the table: you may ask them to play yours. */
  yourGame: string | null;
  /** They named another game (they are playing yours). */
  theirGame: string | null;
}
/** Where you are in finding an opponent. The same on all your devices. */
export interface MatchFinder {
  status: 'idle' | 'searching' | 'offered' | 'matched';
  game: string | null;
  difficulty: Difficulty | null;
  /** When you started looking (epoch ms). */
  since: number | null;
  /** Other players waiting now for a game you would play. */
  waiting: number;
  /** Players waiting for something else: you are offered to each other after WIDEN_MS. */
  others: number;
  offer: MatchOffer | null;
  /** The room, once both accepted. */
  roomId: string | null;
  /** Why the last match did not happen; the search goes on. */
  note: 'declined' | 'expired' | null;
  /** You spin the roulette. */
  roulette?: boolean;
  /** A game you are still in, on this or another device: go back to it. */
  resume?: { roomId: string; game: string; status: 'lobby' | 'active' } | null;
  serverNow: number;
}

/** How far apart two ratings may be after this long: close first, wider as you wait. */
export const ratingWindow = (waitedMs: number) =>
  100 + Math.floor(Math.max(0, waitedMs) / 1000) * 50;
/** Until then you don't get somebody you just played. */
export const REPEAT_AFTER_MS = 10_000;

// ---------------------------------------------------------------- the Gaming Arena

export interface ArenaSeeker {
  /** Only good for "Play" next to them. */
  key: string;
  name: string;
  avatar: PlayerAvatar;
  game: string | null;
  tier: SkillTier;
  since: number;
}
export interface ArenaRoom {
  roomId: string;
  game: string;
  mode: 'two' | 'group' | 'teams';
  status: 'lobby' | 'active';
  host: { name: string; avatar: PlayerAvatar };
  players: number;
  max: number;
  since: number;
  /** Who is in it, up to eight. */
  faces: { name: string; avatar: PlayerAvatar; team: number | null }[];
  /** Quick battle fills its free places. */
  fill: boolean;
  /** When it begins by itself (epoch ms). */
  startAt: number | null;
}
export interface GamingArena {
  /** Real numbers, of this moment. */
  online: number;
  searching: number;
  playing: number;
  games: { game: string; playing: number; searching: number; rooms: number }[];
  seekers: ArenaSeeker[];
  rooms: ArenaRoom[];
  me: { card: PlayerCard; available: boolean; lastGame: string | null };
  serverNow: number;
}
export interface ArenaTopRow {
  rank: number;
  name: string;
  avatar: PlayerAvatar;
  record: PlayerRecord;
  me: boolean;
}
export interface MatchHistoryRow {
  id: string;
  game: string;
  result: 'win' | 'loss' | 'draw';
  against: { name: string; avatar: PlayerAvatar };
  /** How many played. */
  players: number;
  ratingChange: number | null;
  at: string;
}
export interface MyMatches {
  record: Omit<PlayerRecord, 'rating' | 'tier'>;
  games: ({ game: string } & PlayerRecord)[];
  history: MatchHistoryRow[];
}
/** Connections and colleagues, with what they are doing in games. */
export interface PlayFriend {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  state: 'available' | 'playing' | 'online' | 'offline';
  /** The game they are in, when they are playing. */
  game: string | null;
}

export const OpenRoomRequestSchema = z.object({
  clientId: ClientIdSchema,
  game: z.string().min(1).max(40),
  mode: z.enum(['two', 'group', 'teams']).default('two'),
  /** On the list of the Gaming Arena; otherwise only with its code. */
  open: z.boolean().default(false),
  difficulty: z.enum(DIFFICULTIES).optional(),
  variant: z.string().max(40).optional(),
  maxPlayers: z.number().int().min(2).max(12).optional(),
  /** Free places go to whoever presses Quick battle. */
  fill: z.boolean().default(false),
});
export type OpenRoomRequest = z.input<typeof OpenRoomRequestSchema>;
/** How many play in a Quick battle: everybody for themselves, or two teams. */
export const BATTLE_SIZES = [3, 4, 6, 8] as const;
/** One press: into the fullest Battle Room that fits, or a new one that others are put into. */
export const QuickBattleRequestSchema = z
  .object({
    clientId: ClientIdSchema,
    /** null = any game. */
    game: z.string().min(1).max(40).nullable().default(null),
    size: z.union([z.literal(3), z.literal(4), z.literal(6), z.literal(8)]).default(4),
    teams: z.boolean().default(false),
    section: z.enum(['games', 'brain']).optional(),
    difficulty: z.enum(DIFFICULTIES).optional(),
  })
  .refine((b) => !b.teams || b.size % 2 === 0, 'Two teams need an even number of players');
export type QuickBattleRequest = z.input<typeof QuickBattleRequestSchema>;
export const JoinRoomRequestSchema = z.union([
  z.object({ roomId: ServerIdSchema }),
  z.object({ code: z.string().trim().min(4).max(12) }),
]);
export type JoinRoomRequest = z.input<typeof JoinRoomRequestSchema>;

// ---------------------------------------------------------------- online players and challenges

/** Free to play, looking for somebody, in a game, or here but not to be asked. */
export const PLAYER_STATES = ['available', 'searching', 'playing', 'busy', 'offline'] as const;
export type PlayerState = (typeof PLAYER_STATES)[number];
export interface OnlinePlayer {
  /** Means this person to you only; opens no profile. */
  key: string;
  name: string;
  /** Their real name, only for somebody you are connected with. */
  friend?: string;
  avatar: PlayerAvatar;
  state: PlayerState;
  /** What they play or look for now; null while looking = any game. */
  game: string | null;
  /** What they played last. */
  likes: string[];
  /**
   * Their rank and their finished matches against people in this half of the Gaming Center; null
   * for somebody who keeps out of the leaderboards.
   */
  standing?: {
    rank: { title: string; art: number; rank: number };
    played: number;
    wins: number;
    /** In percent of the matches with a winner; null until there is one. */
    winRate: number | null;
  } | null;
  /** You may challenge them now. */
  open: boolean;
}
export interface OnlinePlayers {
  /** Counted at this moment, without you. */
  online: number;
  available: number;
  searching: number;
  playing: number;
  busy: number;
  players: OnlinePlayer[];
  serverNow: number;
}
/** One person asks another for a game. The one who asked is ready; the other one decides. */
export interface GameChallenge {
  id: string;
  game: string;
  /** You asked. */
  mine: boolean;
  status: 'open' | 'accepted' | 'declined' | 'cancelled' | 'expired';
  them: PlayerCard;
  createdAt: number;
  expiresAt: number;
  roomId: string | null;
  /** The match of an accepted one is still there to go into. */
  live?: boolean;
  /** Into the room `roomId` that waits already; `key` is the other one on your list of players. */
  invite?: boolean;
  key?: string;
}
export interface MyChallenges {
  challenges: GameChallenge[];
  serverNow: number;
}
/** Somebody who is away gets a notification and has this long. */
export const CHALLENGE_AWAY_MS = 10 * 60_000;
/** An invitation into a room, to somebody who has the app open. */
export const ROOM_INVITE_MS = 3 * 60_000;
export const MUTE_CHALLENGES_S = 3600;
export const ChallengeRequestSchema = z.object({
  key: z.string().regex(/^p[a-f0-9]{31}$/),
  game: z.string().min(1).max(40),
  difficulty: z.enum(DIFFICULTIES).optional(),
});
export type ChallengeRequest = z.input<typeof ChallengeRequestSchema>;
export const InviteToRoomRequestSchema = ChallengeRequestSchema.pick({ key: true });
export const AnswerChallengeRequestSchema = z.object({
  id: ServerIdSchema,
  action: z.enum(['accept', 'decline', 'cancel', 'block']),
});
export type AnswerChallengeRequest = z.input<typeof AnswerChallengeRequestSchema>;

/** Letters and digits nobody mixes up when reading them out. */
export const ROOM_CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const cleanRoomCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** The code in whatever was typed or pasted: the code, the link, or the whole invitation. */
export function findRoomCode(raw: string): string | null {
  const code = `[${ROOM_CODE_CHARS}]{${ROOM_CODE_LENGTH}}`;
  const plain = cleanRoomCode(raw);
  if (new RegExp(`^${code}$`).test(plain)) return plain;
  const said =
    new RegExp(`[?&]room=(${code})(?![A-Z0-9])`, 'i').exec(raw) ??
    new RegExp(`\\bcode\\b[\\s:]*(${code})(?![A-Z0-9])`, 'i').exec(raw);
  return said ? said[1]!.toUpperCase() : null;
}

// ---------------------------------------------------------------- inside a match

export const MATCH_CHAT_MAX = 160;
export const MATCH_CHAT_KEEP = 60;
export const MATCH_REACTIONS = ['👍', '😂', '😮', '🔥', '👏', '😅', '❤️', '🤝'] as const;

export interface MatchMessage {
  id: string;
  /** A member's id in this room. */
  by: string;
  text: string;
  /** Only an emoji: shown large. */
  big?: boolean;
  at: string;
}
/** Kept with the room; members only ever see `RoomMatchView`. */
export interface RoomMatch {
  source: 'random' | 'open' | 'code' | 'invite';
  /** Joins without being invited, by this code. */
  code: string | null;
  /** On the Gaming Arena's list. */
  listed: boolean;
  /** Counts for the players' rating. */
  rated: boolean;
  /** Player name and avatar by user id. */
  players: Record<string, { name: string; avatar: PlayerAvatar }>;
  /** Pairs who know each other: they see real names. */
  known: [string, string][];
  chat: MatchMessage[];
  /** Who wants to play again, and who wants to connect. */
  again: string[];
  connect: string[];
  /** The rematch. */
  nextRoomId: string | null;
}
export interface RoomMatchView {
  source: RoomMatch['source'];
  /** For the players only, while the room is open. */
  code: string | null;
  listed: boolean;
  rated: boolean;
  /** Player cards by the ids in this view. */
  players: Record<string, { name: string; avatar: PlayerAvatar }>;
  chat: MatchMessage[];
  again: string[];
  /** 'mine': you asked. 'both': you are connected now. Never says that only the other one asked. */
  connect: 'none' | 'mine' | 'both' | null;
  nextRoomId: string | null;
  /** When the player whose turn it is runs out of time (epoch ms). */
  turnAt: number | null;
}

export const MatchChatRequestSchema = z.object({ text: z.string().trim().min(1).max(400) });
export const MatchVoteRequestSchema = z.object({ what: z.enum(['again', 'connect']) });
export const MatchPersonRequestSchema = z.object({ userId: ServerIdSchema });

// ---------------------------------------------------------------- words in a match

const DIGIT_WORDS: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7',
  eight: '8', nine: '9', ek: '1', do: '2', teen: '3', char: '4', chaar: '4', paanch: '5',
  panch: '5', chhe: '6', che: '6', saat: '7', sat: '7', aath: '8', ath: '8', nau: '9',
  shunya: '0',
}; // prettier-ignore
/** The digits a text holds in a row, also spelled out, in other scripts or with dots between. */
function digitRuns(text: string): string[] {
  const plain = [...text.normalize('NFKC')]
    .map((c) => {
      if (!/\p{Nd}/u.test(c)) return c;
      let zero = c.codePointAt(0)!;
      while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1)) && c.codePointAt(0)! - zero < 9) zero--;
      return /\d/.test(c) ? c : String(c.codePointAt(0)! - zero);
    })
    .join('')
    .toLowerCase()
    .replace(/[a-z]+/g, (w) => DIGIT_WORDS[w] ?? w);
  return plain.match(/\d(?:[^\p{L}\d]{0,3}\d)*/gu)?.map((r) => r.replace(/\D/g, '')) ?? [];
}
const LINK =
  /(https?:|www\.|\S@\S|(^|\s)@[\w.]{3,}|\b[\w-]+\s*(\.|\(dot\)|\sdot\s)\s*(com|in|net|org|me|co|io|app|ly|link|gg|xyz|info|biz|site|online|live|shop|store|tv|us|uk)\b)/iu;
const ELSEWHERE =
  /\b(whats?\s?app|watsapp|wapp|telegram|tele\s?gram|insta(gram)?|snap\s?chat|snap\s?id|discord|facebook|fb|messenger|signal\s?app|wechat|skype|gmail|hotmail|yahoo|e-?mail|phone\s?(no|number)|mobile\s?(no|number)|my\s?number|your\s?number|mera\s?number|apna\s?number|number\s?(do|de|bhej))\b/iu;

/**
 * Why a line can't be sent to somebody you don't know, or null. `before`: what you wrote just
 * before, so a phone number sent in pieces is found as well. The same check on the device and
 * the server; the server adds the safety rules of the whole app.
 */
export function matchTextProblem(text: string, before: readonly string[] = []): string | null {
  if (text.length > MATCH_CHAT_MAX) return `Up to ${MATCH_CHAT_MAX} characters`;
  if (digitRuns(text).some((r) => r.length >= 7)) return 'Phone numbers can’t be shared in a match';
  // The pieces: lines that are nothing but a few digits.
  const pieces: string[] = [];
  for (const line of [text, ...[...before].reverse()]) {
    const d = digitRuns(line).join('');
    if (d.length < 2 || line.replace(/[\d\s.+-]/g, '').length > 6) break;
    pieces.push(d);
  }
  if (pieces.length > 1 && pieces.join('').length >= 8)
    return 'Phone numbers can’t be shared in a match';
  const t = text.normalize('NFKC');
  if (LINK.test(t)) return 'Links and addresses can’t be shared in a match';
  if (ELSEWHERE.test(t))
    return 'Contact details can’t be shared here. Press Connect after the match instead';
  // Words, and letters with spaces between them ("f u c k").
  const words = t.split(/[^\p{L}\p{N}@$!|*]+/u).filter(Boolean);
  const joined = (max: number) =>
    words
      .map((w) => ([...w].length <= max ? w : ' '))
      .join('')
      .split(/\s+/);
  const key = (w: string) => gamerNameKey(w.replace(/(.)\1{2,}/gu, '$1'));
  if (
    [...words, ...joined(1)].map(key).some((k) => isRudeKey(k) || isRudeWord(k)) ||
    joined(2).map(key).some(isRudeKey)
  )
    return 'Please keep it friendly: that word isn’t allowed';
  return null;
}
/** Texts typed as part of a move (Word chain…): checked like the chat. */
export function moveTextProblem(move: unknown): string | null {
  if (typeof move === 'string') return move.length > 2 ? matchTextProblem(move) : null;
  if (move && typeof move === 'object')
    for (const v of Object.values(move)) {
      const p = moveTextProblem(v);
      if (p) return p;
    }
  return null;
}

// ---------------------------------------------------------------- rated or not

/** The same two people have this many rated matches in 24 hours; more are for fun. */
export const RATED_PER_DAY = 3;

export interface MatchRating {
  rated: boolean;
  /** In a few plain words, for the player. */
  why: string;
}
const counts: MatchRating = { rated: true, why: 'counts for your Games rank' };
/**
 * Does this room count for the players' rating (docs/multiplayer.md → Rated or not)? Every match
 * screen says it, so nobody has to guess. Null while the room still waits for players.
 */
export function matchRating(
  room: Pick<RoomView, 'status' | 'seats' | 'match' | 'competition' | 'result'>,
): MatchRating | null {
  if (room.status !== 'active' && room.status !== 'finished') return null;
  const not = (why: string): MatchRating => ({ rated: false, why });
  if (room.result?.unfinished) return not('not played to the end');
  if (room.seats.length !== 2) return not('only matches of two people count');
  const c = room.competition;
  if (c) return c.type === 'friendly' ? not('a friendly match') : counts;
  const m = room.match;
  if (m?.rated) return counts;
  if (m?.source === 'random') return not(`you two had ${RATED_PER_DAY} rated matches in 24 hours`);
  return not(
    m?.source === 'open' || m?.source === 'code' ? 'a room match' : 'played by invitation',
  );
}
/** What counts and what doesn't, for the rank card. */
export const RATED_HOW =
  'Rated: two people, found with Find an opponent, or a Ranked challenge. Not rated: the computer, rooms, invitations and three or more players.';
