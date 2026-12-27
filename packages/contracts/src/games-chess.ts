/**
 * Chess rules for the chat game (docs/games.md). Squares are 0..63 with 0 = a8 (top left from
 * White's side) and 63 = h1. Pieces are one letter: upper case White (KQRBNP), lower case Black,
 * '' empty. White is seat 0 and moves first.
 */
import type { Difficulty } from './games-solo.js';

export type ChessColor = 'w' | 'b';

export interface ChessState {
  board: string[];
  turn: ChessColor;
  /** Castling rights still open, a subset of "KQkq". */
  castling: string;
  /** Square a pawn may capture onto en passant, or null. */
  ep: number | null;
  /** Half-moves since the last capture or pawn move (fifty-move rule). */
  halfmove: number;
  /** Moves in SAN, oldest first. */
  history: string[];
  last: { from: number; to: number } | null;
  captured: { w: string[]; b: string[] };
  /** Position repeat counts (threefold repetition). Not part of the public view. */
  seen?: Record<string, number>;
  result: null | {
    winner: ChessColor | null;
    reason: 'checkmate' | 'stalemate' | 'fifty-move' | 'repetition' | 'material' | 'time';
  };
  /** Which seat plays White (seat 0 unless said otherwise). */
  white?: 0 | 1;
  clock?: ChessClock;
  /**
   * Against the computer (its level) or two people on one device: moves can be taken back. Never
   * set in a room, where a move stands once the other player has seen it.
   */
  solo?: Difficulty | 'local';
  /** Earlier positions, to take moves back, and moves taken back, to play again (solo only). */
  past?: ChessPast[];
  redo?: ChessMove[];
  /** How many times moves were taken back: the win is worth less for each. */
  undos?: number;
}
/** Board (`.` = empty), castling, en passant, halfmove, last move, captured by White and Black, and the move played. */
export type ChessPast = [
  board: string,
  castling: string,
  ep: number | null,
  halfmove: number,
  last: [number, number] | null,
  w: string,
  b: string,
  move: [from: number, to: number, promotion: string],
];

/** What each computer level is called at the chess board. */
export const CHESS_LEVELS: Record<Difficulty, string> = {
  beginner: 'Beginner',
  easy: 'Casual',
  medium: 'Club player',
  hard: 'Advanced',
  expert: 'Master',
  impossible: 'Grandmaster',
};
/** Time controls, as "minutes+seconds added per move". */
export const CHESS_CLOCKS = [
  { id: 'none', title: 'No clock', minutes: 0, add: 0 },
  { id: '1+0', title: 'Bullet 1 min', minutes: 1, add: 0 },
  { id: '3+2', title: 'Blitz 3 + 2', minutes: 3, add: 2 },
  { id: '5+3', title: 'Blitz 5 + 3', minutes: 5, add: 3 },
  { id: '10+0', title: 'Rapid 10 min', minutes: 10, add: 0 },
  { id: '15+10', title: 'Rapid 15 + 10', minutes: 15, add: 10 },
  { id: '30+0', title: 'Classic 30 min', minutes: 30, add: 0 },
] as const;
export type ChessClockId = (typeof CHESS_CLOCKS)[number]['id'];
export interface ChessClock {
  id: ChessClockId;
  /** Added after each move (ms). */
  add: number;
  /** What White and Black have left (ms). */
  left: [number, number];
  /** When the side to move started thinking; null until White's first move. */
  at: number | null;
}
export function chessClock(id: unknown): ChessClock | undefined {
  const c = CHESS_CLOCKS.find((x) => x.id === id);
  if (!c?.minutes) return undefined;
  const ms = c.minutes * 60_000;
  return { id: c.id, add: c.add * 1000, left: [ms, ms], at: null };
}
/** When the side to move runs out of time, or null while no clock runs. */
export const chessFlagAt = (s: ChessState): number | null =>
  s.clock && s.clock.at !== null && !s.result
    ? s.clock.at + s.clock.left[s.turn === 'w' ? 0 : 1]
    : null;
/** Time left for White and Black at `now`. */
export function chessTimes(s: ChessState, now: number): [number, number] | null {
  if (!s.clock) return null;
  const left: [number, number] = [...s.clock.left];
  const k = s.turn === 'w' ? 0 : 1;
  if (s.clock.at !== null && !s.result)
    left[k] = Math.max(0, left[k] - Math.max(0, now - s.clock.at));
  return left;
}
/** The side to move is out of time: they lose, unless the other side has only a king. */
export function chessFlag(s: ChessState): ChessState {
  const other: ChessColor = s.turn === 'w' ? 'b' : 'w';
  const alone = !s.board.some((p) => p && p.toLowerCase() !== 'k' && colorOf(p) === other);
  const left: [number, number] = [...s.clock!.left];
  left[s.turn === 'w' ? 0 : 1] = 0;
  return {
    ...s,
    clock: { ...s.clock!, left, at: null },
    result: { winner: alone ? null : other, reason: 'time' },
  };
}
export const chessSeat = (s: Pick<ChessState, 'white'>, color: ChessColor): 0 | 1 =>
  ((color === 'w' ? 0 : 1) ^ (s.white ?? 0)) as 0 | 1;
export const chessColorOf = (s: Pick<ChessState, 'white'>, seat: number): ChessColor =>
  seat === (s.white ?? 0) ? 'w' : 'b';

/** Takes back one move. */
function unplay(s: ChessState): ChessState {
  const past = [...s.past!];
  const [board, castling, ep, halfmove, last, w, b, move] = past.pop()!;
  const seen = { ...(s.seen ?? {}) };
  const key = positionKey(s);
  if ((seen[key] ?? 0) > 1) seen[key]! -= 1;
  else delete seen[key];
  return {
    ...s,
    board: board.split('').map((c) => (c === '.' ? '' : c)),
    turn: s.turn === 'w' ? 'b' : 'w',
    castling,
    ep,
    halfmove,
    history: s.history.slice(0, -1),
    last: last ? { from: last[0], to: last[1] } : null,
    captured: { w: w.split(''), b: b.split('') },
    seen,
    result: null,
    past,
    redo: [
      ...(s.redo ?? []),
      { from: move[0], to: move[1], ...(move[2] ? { promotion: move[2] as 'q' } : {}) },
    ],
  };
}
/** The player whose move it becomes: seat 0 against the computer, anyone on a shared board. */
const theirTurn = (s: ChessState) => s.solo === 'local' || chessSeat(s, s.turn) === 0;
export function chessCanUndo(s: ChessState): boolean {
  if (!s.solo || s.solo === 'impossible' || s.result || !s.past?.length) return false;
  // As Black, the computer's first move can't be taken back.
  return s.solo === 'local' || s.past.length > (chessSeat(s, 'w') === 0 ? 0 : 1);
}
/** Back to your last move (over the computer's reply). */
export function chessUndo(s: ChessState): ChessState {
  if (!chessCanUndo(s)) throw new Error('There is nothing to take back');
  let n = unplay(s);
  while (!theirTurn(n) && n.past!.length) n = unplay(n);
  return { ...n, undos: (s.undos ?? 0) + 1 };
}
export const chessCanRedo = (s: ChessState) => !!s.solo && !s.result && !!s.redo?.length;
export function chessRedo(s: ChessState): ChessState {
  if (!chessCanRedo(s)) throw new Error('There is nothing to play again');
  const left = [...s.redo!];
  let n = s;
  do n = chessPlay(n, left.pop()!);
  while (left.length && !theirTurn(n) && !n.result);
  return { ...n, redo: left };
}

/** A position from its FEN (puzzles). */
export function chessFromFen(fen: string): ChessState {
  const [rows, turn, castling, ep] = fen.split(' ');
  const board = rows!
    .replace(/\//g, '')
    .replace(/\d/g, (n) => '.'.repeat(Number(n)))
    .split('')
    .map((c) => (c === '.' ? '' : c));
  const s: ChessState = {
    ...chessSetup(),
    board,
    turn: turn === 'b' ? 'b' : 'w',
    castling: !castling || castling === '-' ? '' : castling,
    ep: !ep || ep === '-' ? null : FILES.indexOf(ep[0]!) + (8 - Number(ep[1])) * 8,
    seen: {},
  };
  s.seen![positionKey(s)] = 1;
  return s;
}

export interface ChessMove {
  from: number;
  to: number;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

const FILES = 'abcdefgh';
export const squareName = (i: number) => `${FILES[i % 8]}${8 - Math.floor(i / 8)}`;
const colorOf = (p: string): ChessColor | null => (!p ? null : p === p.toUpperCase() ? 'w' : 'b');
const rc = (i: number) => [Math.floor(i / 8), i % 8] as const;
const at = (r: number, c: number) => (r >= 0 && r < 8 && c >= 0 && c < 8 ? r * 8 + c : -1);

export function chessSetup(): ChessState {
  const back = 'rnbqkbnr'.split('');
  const board: string[] = [
    ...back,
    ...Array(8).fill('p'),
    ...Array(32).fill(''),
    ...Array(8).fill('P'),
    ...back.map((p) => p.toUpperCase()),
  ];
  const s: ChessState = {
    board,
    turn: 'w',
    castling: 'KQkq',
    ep: null,
    halfmove: 0,
    history: [],
    last: null,
    captured: { w: [], b: [] },
    seen: {},
    result: null,
  };
  s.seen![positionKey(s)] = 1;
  return s;
}

export function positionKey(s: ChessState): string {
  return `${s.board.map((p) => p || '_').join('')} ${s.turn} ${s.castling} ${s.ep ?? '-'}`;
}

const KNIGHT = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];
const KING = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];
const ROOK_DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
const BISHOP_DIRS = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

/** Is `sq` attacked by any piece of colour `by`? */
export function isAttacked(board: string[], sq: number, by: ChessColor): boolean {
  const [r, c] = rc(sq);
  const own = (p: string) => colorOf(p) === by;
  const is = (i: number, letter: string) =>
    i >= 0 && own(board[i]!) && board[i]!.toLowerCase() === letter;
  // Pawns attack diagonally forward (White moves up, towards row 0).
  const pr = by === 'w' ? r + 1 : r - 1;
  if (is(at(pr, c - 1), 'p') || is(at(pr, c + 1), 'p')) return true;
  for (const [dr, dc] of KNIGHT) if (is(at(r + dr!, c + dc!), 'n')) return true;
  for (const [dr, dc] of KING) if (is(at(r + dr!, c + dc!), 'k')) return true;
  const slide = (dirs: number[][], letters: string) => {
    for (const [dr, dc] of dirs) {
      let rr = r + dr!;
      let cc = c + dc!;
      while (at(rr, cc) >= 0) {
        const p = board[at(rr, cc)]!;
        if (p) {
          if (own(p) && letters.includes(p.toLowerCase())) return true;
          break;
        }
        rr += dr!;
        cc += dc!;
      }
    }
    return false;
  };
  return slide(ROOK_DIRS, 'rq') || slide(BISHOP_DIRS, 'bq');
}

function kingSquare(board: string[], color: ChessColor): number {
  return board.indexOf(color === 'w' ? 'K' : 'k');
}

export function inCheck(s: Pick<ChessState, 'board' | 'turn'>, color: ChessColor = s.turn) {
  const k = kingSquare(s.board, color);
  return k >= 0 && isAttacked(s.board, k, color === 'w' ? 'b' : 'w');
}

function pseudoMoves(s: ChessState, from: number): ChessMove[] {
  const p = s.board[from]!;
  const color = colorOf(p);
  if (!p || color !== s.turn) return [];
  const [r, c] = rc(from);
  const out: ChessMove[] = [];
  const enemy = (i: number) => colorOf(s.board[i]!) !== null && colorOf(s.board[i]!) !== color;
  const empty = (i: number) => !s.board[i];
  const add = (to: number) => {
    if (p.toLowerCase() === 'p' && (to < 8 || to >= 56))
      for (const promotion of ['q', 'r', 'b', 'n'] as const) out.push({ from, to, promotion });
    else out.push({ from, to });
  };
  switch (p.toLowerCase()) {
    case 'p': {
      const dir = color === 'w' ? -1 : 1;
      const one = at(r + dir, c);
      if (one >= 0 && empty(one)) {
        add(one);
        const startRow = color === 'w' ? 6 : 1;
        const two = at(r + 2 * dir, c);
        if (r === startRow && empty(two)) add(two);
      }
      for (const dc of [-1, 1]) {
        const t = at(r + dir, c + dc);
        if (t < 0) continue;
        if (enemy(t) || t === s.ep) add(t);
      }
      break;
    }
    case 'n':
      for (const [dr, dc] of KNIGHT) {
        const t = at(r + dr!, c + dc!);
        if (t >= 0 && (empty(t) || enemy(t))) add(t);
      }
      break;
    case 'k': {
      for (const [dr, dc] of KING) {
        const t = at(r + dr!, c + dc!);
        if (t >= 0 && (empty(t) || enemy(t))) add(t);
      }
      const opp: ChessColor = color === 'w' ? 'b' : 'w';
      const home = color === 'w' ? 60 : 4;
      if (from === home && !isAttacked(s.board, home, opp)) {
        const [kSide, qSide] = color === 'w' ? ['K', 'Q'] : ['k', 'q'];
        const rook = color === 'w' ? 'R' : 'r';
        if (
          s.castling.includes(kSide!) &&
          s.board[home + 3] === rook &&
          empty(home + 1) &&
          empty(home + 2) &&
          !isAttacked(s.board, home + 1, opp) &&
          !isAttacked(s.board, home + 2, opp)
        )
          out.push({ from, to: home + 2 });
        if (
          s.castling.includes(qSide!) &&
          s.board[home - 4] === rook &&
          empty(home - 1) &&
          empty(home - 2) &&
          empty(home - 3) &&
          !isAttacked(s.board, home - 1, opp) &&
          !isAttacked(s.board, home - 2, opp)
        )
          out.push({ from, to: home - 2 });
      }
      break;
    }
    default: {
      const l = p.toLowerCase();
      const dirs = l === 'r' ? ROOK_DIRS : l === 'b' ? BISHOP_DIRS : [...ROOK_DIRS, ...BISHOP_DIRS];
      for (const [dr, dc] of dirs) {
        let rr = r + dr!;
        let cc = c + dc!;
        while (at(rr, cc) >= 0) {
          const t = at(rr, cc);
          if (empty(t)) add(t);
          else {
            if (enemy(t)) add(t);
            break;
          }
          rr += dr!;
          cc += dc!;
        }
      }
    }
  }
  return out;
}

/** Board after a move, without rule bookkeeping (used to test for self-check). */
function placed(s: ChessState, m: ChessMove): { board: string[]; captured: string } {
  const board = [...s.board];
  const p = board[m.from]!;
  let captured = board[m.to]!;
  board[m.to] = p;
  board[m.from] = '';
  if (p.toLowerCase() === 'p' && m.to === s.ep && !captured) {
    const victim = m.to + (colorOf(p) === 'w' ? 8 : -8);
    captured = board[victim]!;
    board[victim] = '';
  }
  if (p.toLowerCase() === 'p' && (m.to < 8 || m.to >= 56)) {
    const promo = m.promotion ?? 'q';
    board[m.to] = colorOf(p) === 'w' ? promo.toUpperCase() : promo;
  }
  if (p.toLowerCase() === 'k' && Math.abs(m.to - m.from) === 2) {
    const kingSide = m.to > m.from;
    const rookFrom = kingSide ? m.from + 3 : m.from - 4;
    const rookTo = kingSide ? m.from + 1 : m.from - 1;
    board[rookTo] = board[rookFrom]!;
    board[rookFrom] = '';
  }
  return { board, captured };
}

/** Legal moves for the side to move, optionally only from one square. */
export function chessLegalMoves(s: ChessState, from?: number): ChessMove[] {
  if (s.result) return [];
  const squares = from === undefined ? s.board.map((_, i) => i) : [from];
  const out: ChessMove[] = [];
  for (const sq of squares)
    for (const m of pseudoMoves(s, sq)) {
      const { board } = placed(s, m);
      if (!inCheck({ board, turn: s.turn })) out.push(m);
    }
  return out;
}

function san(s: ChessState, m: ChessMove, legal: ChessMove[]): string {
  const p = s.board[m.from]!;
  const l = p.toLowerCase();
  if (l === 'k' && Math.abs(m.to - m.from) === 2) return m.to > m.from ? 'O-O' : 'O-O-O';
  const capture = !!s.board[m.to] || (l === 'p' && m.to === s.ep);
  let out = '';
  if (l === 'p') {
    if (capture) out += FILES[m.from % 8];
  } else {
    out += l.toUpperCase();
    const rivals = legal.filter(
      (o) => o.to === m.to && o.from !== m.from && s.board[o.from] === p && !o.promotion,
    );
    if (rivals.length) {
      const sameFile = rivals.some((o) => o.from % 8 === m.from % 8);
      const sameRank = rivals.some((o) => Math.floor(o.from / 8) === Math.floor(m.from / 8));
      if (!sameFile) out += FILES[m.from % 8];
      else if (!sameRank) out += squareName(m.from)[1];
      else out += squareName(m.from);
    }
  }
  if (capture) out += 'x';
  out += squareName(m.to);
  if (l === 'p' && (m.to < 8 || m.to >= 56)) out += `=${(m.promotion ?? 'q').toUpperCase()}`;
  return out;
}

function insufficient(board: string[]): boolean {
  const rest = board.filter((p) => p && p.toLowerCase() !== 'k');
  if (rest.length === 0) return true;
  return rest.length === 1 && (rest[0]!.toLowerCase() === 'b' || rest[0]!.toLowerCase() === 'n');
}

/** Plays a legal move (throws on an illegal one) and returns the new state. */
export function chessPlay(s: ChessState, m: ChessMove): ChessState {
  if (s.result) throw new Error('The game is over');
  const legal = chessLegalMoves(s);
  const match = legal.find(
    (o) =>
      o.from === m.from &&
      o.to === m.to &&
      (o.promotion ?? null) === (o.promotion ? (m.promotion ?? 'q') : null),
  );
  if (!match) throw new Error('That move isn’t allowed');
  const p = s.board[m.from]!;
  const notation = san(s, match, legal);
  const { board, captured } = placed(s, match);
  let castling = s.castling;
  const strip = (chars: string) => {
    for (const ch of chars) castling = castling.replace(ch, '');
  };
  if (p === 'K') strip('KQ');
  if (p === 'k') strip('kq');
  for (const sq of [m.from, m.to]) {
    if (sq === 63) strip('K');
    if (sq === 56) strip('Q');
    if (sq === 7) strip('k');
    if (sq === 0) strip('q');
  }
  const pawn = p.toLowerCase() === 'p';
  const next: ChessState = {
    ...s,
    board,
    turn: s.turn === 'w' ? 'b' : 'w',
    castling,
    ep: pawn && Math.abs(m.to - m.from) === 16 ? (m.to + m.from) / 2 : null,
    halfmove: pawn || captured ? 0 : s.halfmove + 1,
    history: [...s.history],
    last: { from: m.from, to: m.to },
    captured: {
      w: s.turn === 'w' && captured ? [...s.captured.w, captured] : [...s.captured.w],
      b: s.turn === 'b' && captured ? [...s.captured.b, captured] : [...s.captured.b],
    },
    seen: { ...(s.seen ?? {}) },
    result: null,
    ...(s.solo
      ? {
          redo: [],
          past: [
            ...(s.past ?? []),
            [
              s.board.map((x) => x || '.').join(''),
              s.castling,
              s.ep,
              s.halfmove,
              s.last ? [s.last.from, s.last.to] : null,
              s.captured.w.join(''),
              s.captured.b.join(''),
              [match.from, match.to, match.promotion ?? ''],
            ] as ChessPast,
          ],
        }
      : {}),
  };
  const key = positionKey(next);
  next.seen![key] = (next.seen![key] ?? 0) + 1;
  const replies = chessLegalMoves(next);
  const check = inCheck(next);
  if (!replies.length)
    next.result = check
      ? { winner: s.turn, reason: 'checkmate' }
      : { winner: null, reason: 'stalemate' };
  else if (next.halfmove >= 100) next.result = { winner: null, reason: 'fifty-move' };
  else if (next.seen![key]! >= 3) next.result = { winner: null, reason: 'repetition' };
  else if (insufficient(board)) next.result = { winner: null, reason: 'material' };
  next.history.push(notation + (next.result?.reason === 'checkmate' ? '#' : check ? '+' : ''));
  return next;
}
