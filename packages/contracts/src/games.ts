/**
 * Games in chats (docs/games.md). A game rides on its own message, like a poll: the server
 * keeps the full record on the message and shares a public view in `metadata.game`, so every
 * move syncs through ordinary message updates (`message:updated`, sync cursors) on web and phone.
 */
import { z } from 'zod';
import { ClientIdSchema, ServerIdSchema } from './ids.js';
import {
  GAME_RULES,
  GameMoveError,
  seededRandom,
  topSeats,
  type GameOutcome,
} from './games-rules.js';

export const GAME_KINDS = [
  'tictactoe',
  'connect4',
  'chess',
  'checkers',
  'dots',
  'rps',
  'quiz',
  'wordguess',
  'memory',
] as const;
export const GameKindSchema = z.enum(GAME_KINDS);
export type GameKind = z.infer<typeof GameKindSchema>;

export interface GameInfo {
  kind: GameKind;
  title: string;
  emoji: string;
  /** One line for the game picker. */
  blurb: string;
  minPlayers: number;
  maxPlayers: number;
  /** Rough length of a game. */
  length: string;
  /** Picker grouping. */
  group: 'quick' | 'strategy' | 'party';
  /** Gradient for the game's tile and card header. */
  colors: [string, string];
  /** How to play, a few short lines. */
  howTo: string[];
}

export const GAME_CATALOG: Record<GameKind, GameInfo> = {
  tictactoe: {
    kind: 'tictactoe',
    title: 'Tic-tac-toe',
    emoji: '❌',
    blurb: 'Three in a row wins. Quick and classic.',
    minPlayers: 2,
    maxPlayers: 2,
    length: '1 min',
    group: 'quick',
    colors: ['#F97316', '#EF4444'],
    howTo: ['Take turns placing X and O.', 'Get three in a row across, down or diagonally.'],
  },
  rps: {
    kind: 'rps',
    title: 'Rock Paper Scissors',
    emoji: '✊',
    blurb: 'Pick in secret, reveal together. First to 3.',
    minPlayers: 2,
    maxPlayers: 2,
    length: '1 min',
    group: 'quick',
    colors: ['#EC4899', '#8B5CF6'],
    howTo: [
      'Both of you pick rock, paper or scissors in secret.',
      'Rock beats scissors, scissors beat paper, paper beats rock.',
      'First to win 3 rounds takes the match.',
    ],
  },
  connect4: {
    kind: 'connect4',
    title: 'Connect Four',
    emoji: '🔴',
    blurb: 'Drop discs and line up four before your rival.',
    minPlayers: 2,
    maxPlayers: 2,
    length: '5 min',
    group: 'quick',
    colors: ['#EAB308', '#DC2626'],
    howTo: ['Drop a disc into any column.', 'Line up four across, down or diagonally to win.'],
  },
  chess: {
    kind: 'chess',
    title: 'Chess',
    emoji: '♟️',
    blurb: 'Full chess rules: castling, en passant, promotion.',
    minPlayers: 2,
    maxPlayers: 2,
    length: '20+ min',
    group: 'strategy',
    colors: ['#334155', '#0F766E'],
    howTo: [
      'White moves first. Tap a piece to see where it can go.',
      'Checkmate the other king to win.',
      'Stalemate, repetition and the fifty-move rule end in a draw.',
    ],
  },
  checkers: {
    kind: 'checkers',
    title: 'Checkers',
    emoji: '⛀',
    blurb: 'Jump and capture. Reach the far side to crown a king.',
    minPlayers: 2,
    maxPlayers: 2,
    length: '10 min',
    group: 'strategy',
    colors: ['#B91C1C', '#1F2937'],
    howTo: [
      'Move diagonally forward one square.',
      'Jump over a rival piece to take it. Taking is compulsory, and jumps chain.',
      'Reach the far row to become a king that moves both ways.',
    ],
  },
  dots: {
    kind: 'dots',
    title: 'Dots and Boxes',
    emoji: '🔲',
    blurb: 'Draw lines, close boxes, earn another turn.',
    minPlayers: 2,
    maxPlayers: 4,
    length: '5 min',
    group: 'strategy',
    colors: ['#2563EB', '#06B6D4'],
    howTo: [
      'Take turns drawing one line between two dots.',
      'Close the fourth side of a box to claim it and go again.',
      'Most boxes wins.',
    ],
  },
  quiz: {
    kind: 'quiz',
    title: 'Quiz Battle',
    emoji: '🧠',
    blurb: '7 questions. Right answers score, the fastest scores more.',
    minPlayers: 2,
    maxPlayers: 8,
    length: '3 min',
    group: 'party',
    colors: ['#7C3AED', '#2563EB'],
    howTo: [
      'Everyone answers the same question in secret.',
      'A right answer scores 10, and the first right answer gets 5 more.',
      'Answers show once everyone has answered.',
    ],
  },
  wordguess: {
    kind: 'wordguess',
    title: 'Guess the Word',
    emoji: '🔤',
    blurb: 'Take turns guessing letters of a hidden word.',
    minPlayers: 2,
    maxPlayers: 6,
    length: '3 min',
    group: 'party',
    colors: ['#059669', '#84CC16'],
    howTo: [
      'Guess a letter on your turn. A hit scores and you go again.',
      'Solve the whole word for a bonus.',
      'Six misses and the word wins.',
    ],
  },
  memory: {
    kind: 'memory',
    title: 'Memory Match',
    emoji: '🃏',
    blurb: 'Flip two cards and find the pairs.',
    minPlayers: 2,
    maxPlayers: 4,
    length: '5 min',
    group: 'party',
    colors: ['#DB2777', '#F59E0B'],
    howTo: [
      'Turn over two cards on your go.',
      'Find a pair to keep it and go again.',
      'Most pairs wins.',
    ],
  },
};

export const GAME_GROUPS: { id: GameInfo['group']; title: string }[] = [
  { id: 'quick', title: 'Quick games' },
  { id: 'strategy', title: 'Strategy' },
  { id: 'party', title: 'Party games (groups too)' },
];

export const GAME_STATUSES = ['waiting', 'active', 'finished', 'cancelled', 'declined'] as const;
export const GameStatusSchema = z.enum(GAME_STATUSES);
export type GameStatus = z.infer<typeof GameStatusSchema>;

export const GameResultSchema = z.object({
  winners: z.array(ServerIdSchema),
  draw: z.boolean(),
  /** Points per player for scored games. */
  scores: z.record(z.string(), z.number()).nullable(),
  /** 'resign' when someone gave up. */
  reason: z.string(),
  resignedBy: ServerIdSchema.nullable().default(null),
});
export type GameResult = z.infer<typeof GameResultSchema>;

/** What everyone in the chat sees: `metadata.game` on the game's message. */
export const GameViewSchema = z.object({
  kind: GameKindSchema,
  status: GameStatusSchema,
  hostId: ServerIdSchema,
  /** In seat order (seat 0 moves first). */
  players: z.array(ServerIdSchema),
  /** Only these people may join (empty = anyone in the chat). */
  invited: z.array(ServerIdSchema),
  declined: z.array(ServerIdSchema).default([]),
  minPlayers: z.number().int(),
  maxPlayers: z.number().int(),
  /** Who may act now. */
  toMove: z.array(ServerIdSchema),
  /** The game's public board (shape depends on `kind`, see games-rules.ts). */
  board: z.unknown(),
  /** Bumped on every change; moves carry it so a stale tap is refused. */
  version: z.number().int().nonnegative(),
  moves: z.number().int().nonnegative(),
  lastMove: z
    .object({ by: ServerIdSchema, text: z.string().nullable(), at: z.string() })
    .nullable(),
  result: GameResultSchema.nullable(),
  rematchOf: ServerIdSchema.nullable(),
  rematchId: ServerIdSchema.nullable(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  endedAt: z.string().nullable(),
});
export type GameView = z.infer<typeof GameViewSchema>;

/** The game on a message, if it carries one. */
export function gameOf(m: { metadata?: Record<string, unknown> | null }): GameView | null {
  const r = GameViewSchema.safeParse(m.metadata?.game);
  return r.success ? r.data : null;
}

/** POST /v1/conversations/:id/games: invite the chat to a game. Idempotent on clientMessageId. */
export const CreateGameRequestSchema = z.object({
  clientMessageId: ClientIdSchema,
  kind: GameKindSchema,
  /**
   * Challenge these people only. Empty in a group = anyone may join. In a one-to-one chat the
   * other person is always the one invited.
   */
  opponents: z.array(ServerIdSchema).max(7).default([]),
  /** A rematch of this finished game (same players). */
  rematchOf: ServerIdSchema.nullable().default(null),
});
export type CreateGameRequest = z.input<typeof CreateGameRequestSchema>;

export const GAME_ACTIONS = ['join', 'decline', 'start', 'cancel', 'move', 'resign'] as const;
/** POST /v1/messages/:id/game: everything players do in a game. */
export const GameActionRequestSchema = z.object({
  action: z.enum(GAME_ACTIONS),
  /** For `move`: the game-specific move (see games-rules.ts). */
  move: z.unknown().optional(),
  /** For `move`: the version the player saw. */
  version: z.number().int().nonnegative().optional(),
});
export type GameActionRequest = z.input<typeof GameActionRequestSchema>;

/** GET /v1/conversations/:id/games: the chat's games and its leaderboard. */
export const GameStandingSchema = z.object({
  userId: ServerIdSchema,
  played: z.number().int(),
  wins: z.number().int(),
  draws: z.number().int(),
  losses: z.number().int(),
});
export type GameStanding = z.infer<typeof GameStandingSchema>;

// ---------------------------------------------------------------- the record (server side)

/** Full game record kept on the message (never sent as is: secrets live in `state`). */
export interface GameRecord {
  kind: GameKind;
  status: GameStatus;
  hostId: string;
  players: string[];
  invited: string[];
  declined: string[];
  seed: number;
  state: unknown;
  version: number;
  moves: number;
  lastMove: { by: string; text: string | null; at: string } | null;
  result: GameResult | null;
  rematchOf: string | null;
  rematchId: string | null;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
}

export function newGameRecord(input: {
  kind: GameKind;
  hostId: string;
  invited: string[];
  seed: number;
  now: Date;
  rematchOf?: string | null;
}): GameRecord {
  return {
    kind: input.kind,
    status: 'waiting',
    hostId: input.hostId,
    players: [input.hostId],
    invited: [...new Set(input.invited)].filter((u) => u !== input.hostId),
    declined: [],
    seed: input.seed,
    state: null,
    version: 0,
    moves: 0,
    lastMove: null,
    result: null,
    rematchOf: input.rematchOf ?? null,
    rematchId: null,
    createdAt: input.now.toISOString(),
    startedAt: null,
    endedAt: null,
  };
}

export function publicGame(g: GameRecord): GameView {
  const info = GAME_CATALOG[g.kind];
  const rules = GAME_RULES[g.kind];
  return {
    kind: g.kind,
    status: g.status,
    hostId: g.hostId,
    players: g.players,
    invited: g.invited,
    declined: g.declined,
    minPlayers: info.minPlayers,
    maxPlayers: info.maxPlayers,
    toMove:
      g.status === 'active' && g.state !== null
        ? rules.toMove(g.state as never).map((s) => g.players[s]!)
        : [],
    board: g.state === null ? null : rules.view(g.state as never),
    version: g.version,
    moves: g.moves,
    lastMove: g.lastMove,
    result: g.result,
    rematchOf: g.rematchOf,
    rematchId: g.rematchId,
    createdAt: g.createdAt,
    startedAt: g.startedAt,
    endedAt: g.endedAt,
  };
}

function toResult(g: GameRecord, o: GameOutcome, resignedBy: string | null = null): GameResult {
  return {
    winners: o.winners.map((s) => g.players[s]!),
    draw: o.draw,
    scores: o.scores ? Object.fromEntries(g.players.map((u, i) => [u, o.scores![i] ?? 0])) : null,
    reason: o.reason,
    resignedBy,
  };
}

export type GameEvent = 'joined' | 'declined' | 'started' | 'cancelled' | 'moved' | 'finished';

/**
 * Applies one player action to a game record. Pure: returns the new record and what happened,
 * or throws GameMoveError with a message for the player.
 */
export function applyGameAction(
  g: GameRecord,
  actorId: string,
  req: GameActionRequest,
  now: Date,
): { game: GameRecord; events: GameEvent[] } {
  const info = GAME_CATALOG[g.kind];
  const rules = GAME_RULES[g.kind];
  const n: GameRecord = JSON.parse(JSON.stringify(g)) as GameRecord;
  const events: GameEvent[] = [];
  const at = now.toISOString();
  const bump = () => (n.version += 1);
  const start = () => {
    n.status = 'active';
    n.state = rules.setup(n.players.length, seededRandom(n.seed));
    n.startedAt = at;
    events.push('started');
  };
  const finish = (o: GameOutcome, resignedBy: string | null = null) => {
    n.status = 'finished';
    n.result = toResult(n, o, resignedBy);
    n.endedAt = at;
    events.push('finished');
  };
  const isPlayer = n.players.includes(actorId);

  switch (req.action) {
    case 'join': {
      if (n.status !== 'waiting') throw new GameMoveError('This game has already started');
      if (isPlayer) return { game: g, events };
      if (n.invited.length && !n.invited.includes(actorId))
        throw new GameMoveError('This game is for the people who were invited');
      if (n.players.length >= info.maxPlayers) throw new GameMoveError('This game is full');
      n.players.push(actorId);
      n.declined = n.declined.filter((u) => u !== actorId);
      events.push('joined');
      const allInvitedIn = n.invited.length > 0 && n.invited.every((u) => n.players.includes(u));
      if (n.players.length >= info.maxPlayers || allInvitedIn) start();
      break;
    }
    case 'decline': {
      if (n.status !== 'waiting') throw new GameMoveError('This game has already started');
      if (isPlayer) throw new GameMoveError('You’re already playing');
      if (n.declined.includes(actorId)) return { game: g, events };
      n.declined.push(actorId);
      events.push('declined');
      // Everyone challenged said no: the invite is over.
      if (n.invited.length && n.invited.every((u) => n.declined.includes(u))) {
        n.status = 'declined';
        n.endedAt = at;
      } else if (
        n.invited.length &&
        n.invited.every((u) => n.players.includes(u) || n.declined.includes(u)) &&
        n.players.length >= info.minPlayers
      )
        start();
      break;
    }
    case 'start': {
      if (n.status !== 'waiting') throw new GameMoveError('This game has already started');
      if (actorId !== n.hostId) throw new GameMoveError('Only the person who invited can start');
      if (n.players.length < info.minPlayers)
        throw new GameMoveError(`At least ${info.minPlayers} players are needed`);
      start();
      break;
    }
    case 'cancel': {
      if (n.status !== 'waiting')
        throw new GameMoveError('Only a game that hasn’t started can be cancelled');
      if (actorId !== n.hostId) throw new GameMoveError('Only the person who invited can cancel');
      n.status = 'cancelled';
      n.endedAt = at;
      events.push('cancelled');
      break;
    }
    case 'move': {
      if (n.status !== 'active') throw new GameMoveError('This game isn’t being played');
      if (!isPlayer) throw new GameMoveError('You’re not playing in this game');
      if (req.version !== undefined && req.version !== g.version)
        throw new GameMoveError('The game moved on. Have a look and try again');
      const seat = n.players.indexOf(actorId);
      const may = (rules as { mayAct?: (s: never, seat: number, m: unknown) => boolean }).mayAct;
      if (
        may
          ? !may(n.state as never, seat, req.move)
          : !rules.toMove(n.state as never).includes(seat)
      )
        throw new GameMoveError('It’s not your turn');
      n.state = rules.play(n.state as never, seat, req.move ?? {});
      n.moves += 1;
      n.lastMove = { by: actorId, text: rules.describe?.(n.state as never) ?? null, at };
      events.push('moved');
      const o = rules.outcome(n.state as never);
      if (o) finish(o);
      break;
    }
    case 'resign': {
      if (n.status !== 'active') throw new GameMoveError('This game isn’t being played');
      if (!isPlayer) throw new GameMoveError('You’re not playing in this game');
      const seat = n.players.indexOf(actorId);
      const others = n.players.map((_, i) => i).filter((i) => i !== seat);
      const scores = rules.scores?.(n.state as never) ?? null;
      const winners = others.length === 1 ? others : scores ? topSeats(scores, others) : [];
      finish(
        {
          winners,
          draw: false,
          scores,
          reason: others.length === 1 ? 'resigned' : 'left the game',
        },
        actorId,
      );
      break;
    }
  }
  bump();
  return { game: n, events };
}

/** Wins, draws and losses per player across finished games (newest first or any order). */
export function gameStandings(games: GameView[]): GameStanding[] {
  const by = new Map<string, GameStanding>();
  for (const g of games) {
    if (g.status !== 'finished' || !g.result) continue;
    for (const u of g.players) {
      const s = by.get(u) ?? { userId: u, played: 0, wins: 0, draws: 0, losses: 0 };
      s.played += 1;
      if (g.result.winners.includes(u)) s.wins += 1;
      else if (g.result.draw) s.draws += 1;
      else s.losses += 1;
      by.set(u, s);
    }
  }
  return [...by.values()].sort(
    (a, b) => b.wins - a.wins || b.draws - a.draws || a.losses - b.losses,
  );
}

/** The line shown in the chat list and in notifications for a game message. */
export function gameInviteText(kind: GameKind, hostName: string, invitedNames: string[]): string {
  const info = GAME_CATALOG[kind];
  return invitedNames.length
    ? `🎮 ${hostName} challenged ${invitedNames.join(', ')} to ${info.title}`
    : `🎮 ${hostName} started ${info.title}. Tap to join`;
}

export * from './games-rules.js';
