/**
 * Rules for every chat game (docs/games.md). Each game is a pure state machine over seats
 * (0 = whoever sat first). The server keeps the full state, including anything secret (the
 * word, the card deck, quiz answers, hidden picks), and shares only `view()` with players.
 * Apps use the same helpers to highlight legal moves.
 */
import { MEMORY_FACES, QUIZ_QUESTIONS, WORD_BANK } from './games-content.js';
import {
  chessCanRedo,
  chessCanUndo,
  chessClock,
  chessFlag,
  chessFlagAt,
  chessPlay,
  chessRedo,
  chessSeat,
  chessSetup,
  chessUndo,
  type ChessMove,
  type ChessState,
} from './games-chess.js';

/** A refused move. `message` is shown to the player as is. */
export class GameMoveError extends Error {}

export interface GameOutcome {
  /** Winning seats; several means a shared win. Empty = nobody won. */
  winners: number[];
  draw: boolean;
  /** Points per seat for scored games. */
  scores: number[] | null;
  /** Why it ended, in a few words ("checkmate", "four in a row"). */
  reason: string;
}

/** Extra set-up for hub rooms (docs/games-hub.md). */
export interface GameSetup {
  /** Server time (epoch ms) when the game starts. */
  now?: number;
  /** Game settings chosen in the room (category, rounds…). */
  settings?: Record<string, unknown>;
}

export interface GameRules<S = any> {
  setup(seats: number, rand: () => number, opts?: GameSetup): S;
  /** Seats that may act now (several at once in simultaneous games). */
  toMove(s: S): number[];
  /** Applies a move by a seat; throws GameMoveError when it isn't allowed. Must not mutate. */
  /** `now` is the clock `setup` got its time from (games with a clock of their own). */
  play(s: S, seat: number, move: any, now?: number): S;
  /** What players may see; `seat` = whose screen (games with hidden hands or fleets). */
  view(s: S, seat?: number): unknown;
  outcome(s: S): GameOutcome | null;
  /** Overrides the turn check (e.g. the quiz host skipping ahead). */
  mayAct?(s: S, seat: number, move: any): boolean;
  /** Points per seat right now (used when a scored game ends early). */
  scores?(s: S): number[];
  /** A few words about the latest move, for the chat card ("dropped in column 4"). */
  describe?(s: S): string | null;
  /** When the current timer runs out (epoch ms), for timed hub games. */
  deadline?(s: S): number | null;
  /** Moves the game on once `deadline` has passed. */
  tick?(s: S, now: number): S;
  /** Share of the points a win against the computer is worth (help taken along the way). */
  worth?(s: S): number;
  /** A player left mid-game: carry on without them (games for 3+). */
  drop?(s: S, seat: number): S;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const fail = (msg: string): never => {
  throw new GameMoveError(msg);
};
const int = (v: unknown, lo: number, hi: number, what: string): number => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) fail(`Pick a ${what}`);
  return v as number;
};
const topSeats = (scores: number[], among?: number[]): number[] => {
  const seats = among ?? scores.map((_, i) => i);
  const best = Math.max(...seats.map((i) => scores[i]!));
  return seats.filter((i) => scores[i] === best);
};
export function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Deterministic PRNG so a stored seed always sets up the same game. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- Tic-tac-toe

export interface TicTacToeState {
  cells: (number | null)[];
  turn: number;
  line: number[] | null;
  last: number | null;
}
const TTT_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];
const tictactoe: GameRules<TicTacToeState> = {
  setup: () => ({ cells: Array(9).fill(null), turn: 0, line: null, last: null }),
  toMove: (s) => (s.line || s.cells.every((c) => c !== null) ? [] : [s.turn]),
  play(s, seat, move: { cell: number }) {
    const cell = int(move?.cell, 0, 8, 'square');
    if (s.cells[cell] !== null) fail('That square is taken');
    const n = clone(s);
    n.cells[cell] = seat;
    n.last = cell;
    n.line = TTT_LINES.find((l) => l.every((i) => n.cells[i] === seat)) ?? null;
    n.turn = 1 - seat;
    return n;
  },
  view: (s) => s,
  outcome(s) {
    if (s.line)
      return {
        winners: [s.cells[s.line[0]!]!],
        draw: false,
        scores: null,
        reason: 'three in a row',
      };
    if (s.cells.every((c) => c !== null))
      return { winners: [], draw: true, scores: null, reason: 'board full' };
    return null;
  },
};

// ---------------------------------------------------------------- Connect Four

export const C4_ROWS = 6;
export const C4_COLS = 7;
export interface ConnectFourState {
  /** Row 0 is the top. */
  cells: (number | null)[];
  turn: number;
  line: number[] | null;
  last: number | null;
}
function fourFrom(cells: (number | null)[], i: number): number[] | null {
  const seat = cells[i];
  if (seat === null || seat === undefined) return null;
  const r0 = Math.floor(i / C4_COLS);
  const c0 = i % C4_COLS;
  for (const [dr, dc] of [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ] as const) {
    const line = [i];
    for (const sign of [1, -1]) {
      let r = r0 + dr * sign;
      let c = c0 + dc * sign;
      while (r >= 0 && r < C4_ROWS && c >= 0 && c < C4_COLS && cells[r * C4_COLS + c] === seat) {
        line.push(r * C4_COLS + c);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (line.length >= 4) return line.sort((a, b) => a - b);
  }
  return null;
}
const connect4: GameRules<ConnectFourState> = {
  setup: () => ({ cells: Array(C4_ROWS * C4_COLS).fill(null), turn: 0, line: null, last: null }),
  toMove: (s) => (s.line || s.cells.every((c) => c !== null) ? [] : [s.turn]),
  play(s, seat, move: { col: number }) {
    const col = int(move?.col, 0, C4_COLS - 1, 'column');
    let row = -1;
    for (let r = C4_ROWS - 1; r >= 0; r--)
      if (s.cells[r * C4_COLS + col] === null) {
        row = r;
        break;
      }
    if (row < 0) fail('That column is full');
    const n = clone(s);
    const i = row * C4_COLS + col;
    n.cells[i] = seat;
    n.last = i;
    n.line = fourFrom(n.cells, i);
    n.turn = 1 - seat;
    return n;
  },
  view: (s) => s,
  outcome(s) {
    if (s.line)
      return {
        winners: [s.cells[s.line[0]!]!],
        draw: false,
        scores: null,
        reason: 'four in a row',
      };
    if (s.cells.every((c) => c !== null))
      return { winners: [], draw: true, scores: null, reason: 'board full' };
    return null;
  },
  describe: (s) => (s.last === null ? null : `dropped in column ${(s.last % C4_COLS) + 1}`),
};

// ---------------------------------------------------------------- Chess

/** A move, or against the computer and on a shared board: colour and clock first, undo and redo. */
export type ChessTableMove =
  | ChessMove
  | { setup: { white?: 0 | 1; clock?: string } }
  | { undo: true }
  | { redo: true }
  | { hint: true };
/** After taking moves back the clock runs for whoever is to move now. */
const restart = (s: ChessState, now: number): ChessState =>
  s.clock && s.clock.at !== null ? { ...s, clock: { ...s.clock, at: now } } : s;

const chess: GameRules<ChessState> = {
  setup(_seats, _rand, opts) {
    const o = opts?.settings ?? {};
    const clock = chessClock(o.clock);
    return {
      ...chessSetup(),
      ...(o.white === 1 ? { white: 1 as const } : {}),
      ...(clock ? { clock } : {}),
      ...(typeof o.solo === 'string' ? { solo: o.solo as ChessState['solo'], past: [] } : {}),
    };
  },
  toMove: (s) => (s.result ? [] : [chessSeat(s, s.turn)]),
  // Choosing colour and clock, and taking moves back, don't wait for your turn.
  mayAct: (s, seat, move) =>
    !s.result &&
    (chessSeat(s, s.turn) === seat ||
      (!!s.solo && seat === 0 && !!(move?.setup || move?.undo || move?.redo || move?.hint))),
  play(s, seat, move: ChessTableMove, now = 0) {
    const flagAt = chessFlagAt(s);
    if (flagAt !== null && now > flagAt) return chessFlag(s);
    try {
      if ('undo' in move && move.undo) return restart(chessUndo(s), now);
      if ('redo' in move && move.redo) return restart(chessRedo(s), now);
      // A hint is worked out on the device; here it only counts as help.
      if ('hint' in move && move.hint) {
        if (!s.solo || s.solo === 'impossible') fail('No hints in this game');
        return { ...s, undos: (s.undos ?? 0) + 1 };
      }
      if ('setup' in move && move.setup) {
        if (!s.solo || s.history.length || s.past?.length || s.undos)
          fail('The game has already started');
        return chess.setup(2, () => 0, {
          settings: { solo: s.solo, white: move.setup.white, clock: move.setup.clock },
        });
      }
      if (chessSeat(s, s.turn) !== seat) fail('It’s not your move');
      const m = move as ChessMove;
      const from = int(m?.from, 0, 63, 'piece');
      const to = int(m?.to, 0, 63, 'square');
      const promotion = ['q', 'r', 'b', 'n'].includes(m?.promotion ?? '') ? m.promotion : undefined;
      const n = chessPlay(s, { from, to, promotion });
      if (!s.clock) return n;
      const k = s.turn === 'w' ? 0 : 1;
      const left: [number, number] = [...s.clock.left];
      if (s.clock.at !== null) left[k] -= Math.max(0, now - s.clock.at);
      left[k] += s.clock.add;
      return { ...n, clock: { ...s.clock, left, at: n.result ? null : now } };
    } catch (e) {
      return fail(e instanceof Error ? e.message : 'That move isn’t allowed');
    }
  },
  deadline: chessFlagAt,
  tick(s, now) {
    const at = chessFlagAt(s);
    return at !== null && at <= now ? chessFlag(s) : s;
  },
  worth: (s) => Math.max(0.4, 1 - 0.1 * (s.undos ?? 0)),
  view: (s) => {
    const { seen: _seen, past: _past, redo: _redo, ...rest } = s;
    return s.solo ? { ...rest, canUndo: chessCanUndo(s), canRedo: chessCanRedo(s) } : rest;
  },
  outcome(s) {
    if (!s.result) return null;
    const reasons = {
      checkmate: 'checkmate',
      time: 'out of time',
      stalemate: 'stalemate',
      'fifty-move': 'fifty-move rule',
      repetition: 'threefold repetition',
      material: 'not enough pieces to win',
    } as const;
    return s.result.winner
      ? {
          winners: [chessSeat(s, s.result.winner)],
          draw: false,
          scores: null,
          reason: reasons[s.result.reason],
        }
      : { winners: [], draw: true, scores: null, reason: reasons[s.result.reason] };
  },
  describe: (s) => s.history.at(-1) ?? null,
};

// ---------------------------------------------------------------- Checkers (draughts)

export interface CheckersState {
  /** 'a' / 'A' seat 0 man / king (starts at the bottom, moves up), 'b' / 'B' seat 1. */
  board: string[];
  turn: number;
  /** Square of a piece in the middle of a multi-jump, which must keep jumping. */
  chain: number | null;
  /** Plies since the last capture or crowning (draw at 80). */
  quiet: number;
  last: { from: number; to: number } | null;
  winner: number | null;
  draw: boolean;
}
export interface CheckersMove {
  from: number;
  to: number;
  capture: number | null;
}
const ownerOf = (p: string) => (!p ? null : p.toLowerCase() === 'a' ? 0 : 1);
export function checkersMoves(s: Pick<CheckersState, 'board' | 'turn' | 'chain'>): CheckersMove[] {
  const steps: CheckersMove[] = [];
  const jumps: CheckersMove[] = [];
  const squares = s.chain !== null ? [s.chain] : s.board.map((_, i) => i);
  for (const from of squares) {
    const p = s.board[from]!;
    if (ownerOf(p) !== s.turn) continue;
    const r = Math.floor(from / 8);
    const c = from % 8;
    const king = p === p.toUpperCase();
    const forward = s.turn === 0 ? -1 : 1;
    const dirs = king ? [-1, 1] : [forward];
    for (const dr of dirs)
      for (const dc of [-1, 1]) {
        const r1 = r + dr;
        const c1 = c + dc;
        if (r1 < 0 || r1 > 7 || c1 < 0 || c1 > 7) continue;
        const i1 = r1 * 8 + c1;
        const q = s.board[i1]!;
        if (!q) {
          if (s.chain === null) steps.push({ from, to: i1, capture: null });
          continue;
        }
        if (ownerOf(q) === s.turn) continue;
        const r2 = r1 + dr;
        const c2 = c1 + dc;
        if (r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) continue;
        const i2 = r2 * 8 + c2;
        if (!s.board[i2]) jumps.push({ from, to: i2, capture: i1 });
      }
  }
  // Capturing is compulsory.
  return jumps.length ? jumps : steps;
}
const checkers: GameRules<CheckersState> = {
  setup() {
    const board = Array(64).fill('');
    for (let i = 0; i < 64; i++) {
      const r = Math.floor(i / 8);
      if ((r + (i % 8)) % 2 === 0) continue;
      if (r < 3) board[i] = 'b';
      if (r > 4) board[i] = 'a';
    }
    return { board, turn: 0, chain: null, quiet: 0, last: null, winner: null, draw: false };
  },
  toMove: (s) => (s.winner !== null || s.draw ? [] : [s.turn]),
  play(s, seat, move: { from: number; to: number }) {
    const from = int(move?.from, 0, 63, 'piece');
    const to = int(move?.to, 0, 63, 'square');
    const legal = checkersMoves(s);
    const m = legal.find((x) => x.from === from && x.to === to);
    if (!m) {
      if (legal.some((x) => x.capture !== null)) fail('You must take a piece when you can');
      return fail('That move isn’t allowed');
    }
    const n = clone(s);
    let p = n.board[from]!;
    n.board[from] = '';
    if (m.capture !== null) n.board[m.capture] = '';
    const row = Math.floor(to / 8);
    const crowned =
      p === p.toLowerCase() && ((seat === 0 && row === 0) || (seat === 1 && row === 7));
    if (crowned) p = p.toUpperCase();
    n.board[to] = p;
    n.last = { from, to };
    n.quiet = m.capture !== null || crowned ? 0 : n.quiet + 1;
    n.chain = null;
    if (m.capture !== null && !crowned) {
      const more = checkersMoves({ board: n.board, turn: seat, chain: to });
      if (more.some((x) => x.capture !== null)) {
        n.chain = to;
        return n;
      }
    }
    n.turn = 1 - seat;
    if (!checkersMoves(n).length) n.winner = seat;
    else if (n.quiet >= 80) n.draw = true;
    return n;
  },
  view: (s) => s,
  outcome(s) {
    if (s.winner !== null)
      return { winners: [s.winner], draw: false, scores: null, reason: 'no moves left' };
    if (s.draw)
      return { winners: [], draw: true, scores: null, reason: '40 moves without a capture' };
    return null;
  },
};

// ---------------------------------------------------------------- Dots and Boxes

export interface DotsState {
  /** Boxes per side. */
  size: number;
  /** Horizontal lines: (size + 1) rows × size; the seat that drew each. */
  h: (number | null)[];
  /** Vertical lines: size rows × (size + 1). */
  v: (number | null)[];
  boxes: (number | null)[];
  turn: number;
  seats: number;
  scores: number[];
  last: { kind: 'h' | 'v'; i: number } | null;
}
const dots: GameRules<DotsState> = {
  setup(seats) {
    const size = seats > 2 ? 5 : 4;
    return {
      size,
      h: Array((size + 1) * size).fill(null),
      v: Array(size * (size + 1)).fill(null),
      boxes: Array(size * size).fill(null),
      turn: 0,
      seats,
      scores: Array(seats).fill(0),
      last: null,
    };
  },
  toMove: (s) => (s.boxes.every((b) => b !== null) ? [] : [s.turn]),
  play(s, seat, move: { kind: 'h' | 'v'; i: number }) {
    const kind = move?.kind === 'h' || move?.kind === 'v' ? move.kind : fail('Pick a line');
    const lines = kind === 'h' ? s.h : s.v;
    const i = int(move?.i, 0, lines.length - 1, 'line');
    if (lines[i] !== null) fail('That line is already drawn');
    const n = clone(s);
    (kind === 'h' ? n.h : n.v)[i] = seat;
    n.last = { kind, i };
    const z = n.size;
    let closed = 0;
    for (let b = 0; b < z * z; b++) {
      if (n.boxes[b] !== null) continue;
      const r = Math.floor(b / z);
      const c = b % z;
      const sides = [
        n.h[r * z + c],
        n.h[(r + 1) * z + c],
        n.v[r * (z + 1) + c],
        n.v[r * (z + 1) + c + 1],
      ];
      if (sides.every((x) => x !== null)) {
        n.boxes[b] = seat;
        n.scores[seat]! += 1;
        closed++;
      }
    }
    // Closing a box earns another turn.
    if (!closed) n.turn = (seat + 1) % n.seats;
    return n;
  },
  view: (s) => s,
  scores: (s) => s.scores,
  outcome(s) {
    if (s.boxes.some((b) => b === null)) return null;
    const winners = topSeats(s.scores);
    return {
      winners: winners.length === s.seats ? [] : winners,
      draw: winners.length > 1,
      scores: s.scores,
      reason: 'all boxes taken',
    };
  },
};

// ---------------------------------------------------------------- Rock Paper Scissors

export const RPS_PICKS = ['rock', 'paper', 'scissors'] as const;
export type RpsPick = (typeof RPS_PICKS)[number];
const RPS_BEATS: Record<RpsPick, RpsPick> = { rock: 'scissors', paper: 'rock', scissors: 'paper' };
/** First to this many round wins takes the match. */
export const RPS_TARGET = 3;
const RPS_MAX_ROUNDS = 15;
export interface RpsState {
  /** Current round's hidden picks. */
  picks: (RpsPick | null)[];
  rounds: { picks: RpsPick[]; winner: number | null }[];
  scores: number[];
}
const rps: GameRules<RpsState> = {
  setup: () => ({ picks: [null, null], rounds: [], scores: [0, 0] }),
  toMove: (s) =>
    s.scores.some((x) => x >= RPS_TARGET) || s.rounds.length >= RPS_MAX_ROUNDS
      ? []
      : [0, 1].filter((i) => s.picks[i] === null),
  play(s, seat, move: { pick: RpsPick }) {
    const pick = RPS_PICKS.includes(move?.pick) ? move.pick : fail('Pick rock, paper or scissors');
    if (s.picks[seat] !== null) fail('You already picked this round');
    const n = clone(s);
    n.picks[seat] = pick;
    if (n.picks.every((p) => p !== null)) {
      const [a, b] = n.picks as RpsPick[];
      const winner = a === b ? null : RPS_BEATS[a!] === b ? 0 : 1;
      n.rounds.push({ picks: [a!, b!], winner });
      if (winner !== null) n.scores[winner]! += 1;
      n.picks = [null, null];
    }
    return n;
  },
  view: (s) => ({
    picked: s.picks.map((p) => p !== null),
    rounds: s.rounds,
    scores: s.scores,
    target: RPS_TARGET,
  }),
  scores: (s) => s.scores,
  outcome(s) {
    const champ = s.scores.findIndex((x) => x >= RPS_TARGET);
    if (champ >= 0)
      return { winners: [champ], draw: false, scores: s.scores, reason: `first to ${RPS_TARGET}` };
    if (s.rounds.length >= RPS_MAX_ROUNDS) {
      const w = topSeats(s.scores);
      return {
        winners: w.length > 1 ? [] : w,
        draw: w.length > 1,
        scores: s.scores,
        reason: 'out of rounds',
      };
    }
    return null;
  },
  describe: (s) => {
    const r = s.rounds.at(-1);
    return r ? `${r.picks[0]} vs ${r.picks[1]}` : null;
  },
};

// ---------------------------------------------------------------- Quiz Battle

export const QUIZ_LENGTH = 7;
export interface QuizState {
  questions: number[];
  index: number;
  /** Current question's hidden answers, and who answered first. */
  answers: (number | null)[];
  order: number[];
  history: { question: number; answers: (number | null)[]; gained: number[] }[];
  scores: number[];
}
const quiz: GameRules<QuizState> = {
  setup(seats, rand) {
    const questions = shuffle(
      QUIZ_QUESTIONS.map((_, i) => i),
      rand,
    ).slice(0, QUIZ_LENGTH);
    return {
      questions,
      index: 0,
      answers: Array(seats).fill(null),
      order: [],
      history: [],
      scores: Array(seats).fill(0),
    };
  },
  toMove: (s) =>
    s.index >= s.questions.length
      ? []
      : s.answers.map((a, i) => (a === null ? i : -1)).filter((i) => i >= 0),
  mayAct: (s, seat, move) =>
    s.index < s.questions.length && (s.answers[seat] === null || (seat === 0 && !!move?.next)),
  play(s, seat, move: { answer?: number; next?: boolean }) {
    if (s.index >= s.questions.length) fail('The quiz is over');
    const n = clone(s);
    if (move?.next) {
      // The host moves on when someone isn't answering.
      if (seat !== 0) fail('Only the host can skip ahead');
      if (n.answers[0] === null) fail('Answer first, then move on');
    } else {
      const answer = int(move?.answer, 0, 3, 'answer');
      if (n.answers[seat] !== null) fail('You already answered');
      n.answers[seat] = answer;
      n.order.push(seat);
      if (n.answers.some((a) => a === null)) return n;
    }
    const q = QUIZ_QUESTIONS[n.questions[n.index]!]!;
    const gained = n.answers.map(() => 0);
    let firstRight = true;
    for (const seatId of n.order)
      if (n.answers[seatId] === q.a) {
        gained[seatId] = 10 + (firstRight ? 5 : 0);
        firstRight = false;
      }
    gained.forEach((g, i) => (n.scores[i]! += g));
    n.history.push({ question: n.questions[n.index]!, answers: n.answers, gained });
    n.index += 1;
    n.answers = n.answers.map(() => null);
    n.order = [];
    return n;
  },
  view: (s) => {
    const q = s.index < s.questions.length ? QUIZ_QUESTIONS[s.questions[s.index]!]! : null;
    return {
      index: s.index,
      total: s.questions.length,
      current: q ? { category: q.category, q: q.q, options: q.options } : null,
      answered: s.answers.map((a) => a !== null),
      history: s.history.map((h) => {
        const x = QUIZ_QUESTIONS[h.question]!;
        return {
          q: x.q,
          category: x.category,
          options: x.options,
          correct: x.a,
          answers: h.answers,
          gained: h.gained,
        };
      }),
      scores: s.scores,
    };
  },
  scores: (s) => s.scores,
  outcome(s) {
    if (s.index < s.questions.length) return null;
    const w = topSeats(s.scores);
    return {
      winners: w.length === s.scores.length ? [] : w,
      draw: w.length > 1,
      scores: s.scores,
      reason: 'quiz finished',
    };
  },
};

// ---------------------------------------------------------------- Guess the Word

export const WORD_MAX_MISSES = 6;
export interface WordState {
  word: string;
  hint: string;
  guessed: string[];
  misses: number;
  turn: number;
  scores: number[];
  solvedBy: number | null;
  last: string | null;
}
const wordguess: GameRules<WordState> = {
  setup(seats, rand) {
    const hints = Object.keys(WORD_BANK);
    const hint = hints[Math.floor(rand() * hints.length)]!;
    const list = WORD_BANK[hint]!;
    const word = list[Math.floor(rand() * list.length)]!;
    return {
      word,
      hint,
      guessed: [],
      misses: 0,
      turn: 0,
      scores: Array(seats).fill(0),
      solvedBy: null,
      last: null,
    };
  },
  toMove: (s) => (wordDone(s) ? [] : [s.turn]),
  play(s, seat, move: { letter?: string; solve?: string }) {
    const n = clone(s);
    const next = () => (n.turn = (seat + 1) % n.scores.length);
    if (typeof move?.solve === 'string') {
      const guess = move.solve.trim().toUpperCase();
      if (!/^[A-Z]{2,20}$/.test(guess)) fail('Type the whole word');
      if (guess === n.word) {
        const hidden = [...new Set(n.word)].filter((l) => !n.guessed.includes(l)).length;
        n.scores[seat]! += 5 + hidden;
        n.guessed = [...new Set([...n.guessed, ...n.word])];
        n.solvedBy = seat;
        n.last = `solved it: ${n.word}`;
      } else {
        n.misses += 1;
        n.last = `guessed ${guess}`;
        next();
      }
      return n;
    }
    const letter = typeof move?.letter === 'string' ? move.letter.trim().toUpperCase() : '';
    if (!/^[A-Z]$/.test(letter)) fail('Pick a letter');
    if (n.guessed.includes(letter)) fail('That letter was already tried');
    n.guessed.push(letter);
    const hits = [...n.word].filter((l) => l === letter).length;
    n.last = hits ? `found ${hits} × ${letter}` : `no ${letter}`;
    // A right letter earns points and another go.
    if (hits) n.scores[seat]! += hits;
    else {
      n.misses += 1;
      next();
    }
    return n;
  },
  view: (s) => ({
    pattern: [...s.word].map((l) => (s.guessed.includes(l) || wordDone(s) ? l : null)),
    hint: s.hint,
    guessed: s.guessed,
    misses: s.misses,
    maxMisses: WORD_MAX_MISSES,
    turn: s.turn,
    scores: s.scores,
    solvedBy: s.solvedBy,
    word: wordDone(s) ? s.word : null,
  }),
  scores: (s) => s.scores,
  outcome(s) {
    if (!wordDone(s)) return null;
    const w = topSeats(s.scores);
    const nobody = s.scores.every((x) => x === 0);
    return {
      winners: nobody || w.length === s.scores.length ? [] : w,
      draw: !nobody && w.length > 1,
      scores: s.scores,
      reason:
        s.misses >= WORD_MAX_MISSES &&
        s.solvedBy === null &&
        [...s.word].some((l) => !s.guessed.includes(l))
          ? 'out of guesses'
          : 'word found',
    };
  },
  describe: (s) => s.last,
};
function wordDone(s: WordState) {
  return (
    s.solvedBy !== null ||
    s.misses >= WORD_MAX_MISSES ||
    [...s.word].every((l) => s.guessed.includes(l))
  );
}

// ---------------------------------------------------------------- Memory Match

export interface MemoryState {
  deck: string[];
  matched: (number | null)[];
  /** Cards turned this go (0 or 1). */
  flipped: number[];
  /** The last two cards that didn't match, shown until the next card is turned. */
  shown: number[];
  turn: number;
  scores: number[];
  /**
   * When each card was last face up (cards turned so far, -1 = never), so the computer
   * remembers only what a player at the table has seen. Missing in games started earlier.
   */
  seenAt?: number[];
  /** Cards turned so far. */
  turned?: number;
}
const memory: GameRules<MemoryState> = {
  setup(seats, rand) {
    const pairs = seats > 2 ? 10 : 8;
    const faces = shuffle(MEMORY_FACES, rand).slice(0, pairs);
    return {
      deck: shuffle([...faces, ...faces], rand),
      matched: Array(pairs * 2).fill(null),
      flipped: [],
      shown: [],
      turn: 0,
      scores: Array(seats).fill(0),
      seenAt: Array(pairs * 2).fill(-1),
      turned: 0,
    };
  },
  toMove: (s) => (s.matched.every((m) => m !== null) ? [] : [s.turn]),
  play(s, seat, move: { card: number }) {
    const card = int(move?.card, 0, s.deck.length - 1, 'card');
    if (s.matched[card] !== null) fail('That pair is already found');
    if (s.flipped.includes(card)) fail('Pick a different card');
    const n = clone(s);
    n.shown = [];
    n.turned = (n.turned ?? 0) + 1;
    n.seenAt = n.seenAt ?? Array(n.deck.length).fill(-1);
    n.seenAt[card] = n.turned;
    if (!n.flipped.length) {
      n.flipped = [card];
      return n;
    }
    const first = n.flipped[0]!;
    n.flipped = [];
    if (n.deck[first] === n.deck[card]) {
      n.matched[first] = seat;
      n.matched[card] = seat;
      n.scores[seat]! += 1;
    } else {
      n.shown = [first, card];
      n.turn = (seat + 1) % n.scores.length;
    }
    return n;
  },
  view: (s) => ({
    cards: s.deck.map((face, i) => ({
      face: s.matched[i] !== null || s.flipped.includes(i) || s.shown.includes(i) ? face : null,
      owner: s.matched[i],
    })),
    flipped: s.flipped,
    shown: s.shown,
    turn: s.turn,
    scores: s.scores,
  }),
  scores: (s) => s.scores,
  outcome(s) {
    if (s.matched.some((m) => m === null)) return null;
    const w = topSeats(s.scores);
    return {
      winners: w.length === s.scores.length ? [] : w,
      draw: w.length > 1,
      scores: s.scores,
      reason: 'all pairs found',
    };
  },
};

export const GAME_RULES = {
  tictactoe,
  connect4,
  chess,
  checkers,
  dots,
  rps,
  quiz,
  wordguess,
  memory,
} satisfies Record<string, GameRules>;

export { topSeats };
