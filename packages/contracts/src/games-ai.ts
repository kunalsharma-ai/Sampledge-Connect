/**
 * Computer opponents for the Games hub (docs/games-ai.md). They run on the player's own device
 * (no load on the server): given the game state, the computer's seat and a difficulty, each
 * returns a legal move. The server still replays the whole game with the same rules before it
 * records a result.
 *
 * Every computer:
 * - only uses what a player at the table can see (never the hidden word, the face-down cards or
 *   the other fleet);
 * - gets stronger level by level: Beginner and Easy make deliberate mistakes, Medium plays
 *   sensibly, Hard looks further ahead, Expert and Impossible search as deep as their budget
 *   allows and never throw a move away;
 * - thinks within a fixed budget (positions searched, plus a wall-clock cap for slow phones), so
 *   a move never freezes the screen and the server never runs any of it.
 */
import { chessLegalMoves, chessPlay, isAttacked, type ChessState } from './games-chess.js';
import { WORD_BANK } from './games-content.js';
import {
  FLEET,
  FLEET_N,
  LUDO_GOAL,
  LUDO_SAFE,
  PARTY_RULES,
  dominoFits,
  ludoAbs,
  ludoMoves,
  type DominoState,
  type FleetState,
  type LudoState,
} from './games-party.js';
import {
  C4_COLS,
  C4_ROWS,
  RPS_PICKS,
  checkersMoves,
  type CheckersMove,
  type CheckersState,
  type DotsState,
  type MemoryState,
  type RpsPick,
  type RpsState,
  type TicTacToeState,
  type WordState,
} from './games-rules.js';
import { byLevel, difficultyRank, type Difficulty } from './games-solo.js';
import {
  FLIP_N,
  flipMoves,
  flipsFor,
  seedsow,
  type FlipState,
  type SowState,
} from './games-strategy.js';

export type Bot = (state: any, seat: number, level: Difficulty, rand: () => number) => unknown;

const any = <T>(xs: readonly T[], rand: () => number): T => xs[Math.floor(rand() * xs.length)]!;
const rank = difficultyRank;

/** Chance of a deliberately random (legal) move instead of the best one. */
export const BOT_SLIP: Record<Difficulty, number> = {
  beginner: 0.5,
  easy: 0.3,
  medium: 0.12,
  hard: 0.04,
  expert: 0,
  impossible: 0,
};
const slipped = (level: Difficulty, rand: () => number) => rand() < BOT_SLIP[level];

/** Longest a computer may think for one move on any device (ms). */
export const BOT_THINK_MS: Record<Difficulty, number> = {
  beginner: 150,
  easy: 250,
  medium: 400,
  hard: 700,
  expert: 1000,
  impossible: 1400,
};

/**
 * A search budget: positions it may look at (the same on every device, so games replay the
 * same way in tests) and a wall-clock cap that only bites on slow phones.
 */
interface Budget {
  left: number;
  until: number;
  out: boolean;
}
const budget = (nodes: number, level: Difficulty): Budget => ({
  left: nodes,
  until: Date.now() + BOT_THINK_MS[level],
  out: false,
});
function spend(b: Budget): boolean {
  if (b.out) return true;
  b.left--;
  if (b.left <= 0 || ((b.left & 511) === 0 && Date.now() > b.until)) b.out = true;
  return b.out;
}

/**
 * Best root move by iterative deepening: searches depth 1, 2, 3… and keeps the answer of the
 * deepest search that finished inside the budget. `score(move, depth)` is the value for the
 * computer. Ties (within `noise`) are broken at random so games vary.
 */
function deepen<M>(
  moves: M[],
  maxDepth: number,
  b: Budget,
  rand: () => number,
  noise: number,
  score: (m: M, depth: number) => number,
): M {
  let best: M = moves[0] as M;
  let order = moves.map((m) => ({ m, v: 0 }));
  for (let d = 1; d <= maxDepth; d++) {
    const scored: { m: M; v: number }[] = [];
    for (const { m } of order) {
      const v = score(m, d);
      // The first depth always finishes, so there is always a considered answer.
      if (b.out && d > 1) break;
      scored.push({ m, v: v + (noise ? rand() * noise : 0) });
    }
    if (scored.length < order.length) break; // ran out mid-depth: keep the last full answer
    scored.sort((x, y) => y.v - x.v);
    const top = scored[0]!.v;
    const ties = scored.filter((x) => x.v >= top - 1e-9);
    best = ties[Math.floor(rand() * ties.length)]!.m;
    order = scored;
    if (Math.abs(top) >= WIN / 2) break; // a forced win or loss is already found
  }
  return best;
}
const WIN = 1_000_000;

// ---------------------------------------------------------------- Tic-tac-toe

const TTT = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];
const tttLine = (cells: (number | null)[], who: number) =>
  TTT.some((l) => l.every((i) => cells[i] === who));
const tttMemo = new Map<string, number>();
/** Perfect value for the side to move: >0 wins (sooner is bigger), 0 draw, <0 loses. */
function tttValue(cells: (number | null)[], turn: number): number {
  const key = cells.map((c) => (c === null ? '.' : c)).join('') + turn;
  const hit = tttMemo.get(key);
  if (hit !== undefined) return hit;
  const free = cells.flatMap((c, i) => (c === null ? [i] : []));
  let v: number;
  if (tttLine(cells, 1 - turn)) v = -(1 + free.length);
  else if (!free.length) v = 0;
  else {
    v = -Infinity;
    for (const i of free) {
      cells[i] = turn;
      v = Math.max(v, -tttValue(cells, 1 - turn));
      cells[i] = null;
    }
  }
  tttMemo.set(key, v);
  return v;
}
/** A move that wins now for `who`, if any. */
function tttWinning(cells: (number | null)[], who: number): number | null {
  for (const l of TTT) {
    const mine = l.filter((i) => cells[i] === who).length;
    const free = l.filter((i) => cells[i] === null);
    if (mine === 2 && free.length === 1) return free[0]!;
  }
  return null;
}
const tictactoe: Bot = (s: TicTacToeState, seat, level, rand) => {
  const cells = [...s.cells];
  const free = cells.flatMap((c, i) => (c === null ? [i] : []));
  if (!free.length) return null;
  const r = rank(level);
  const win = tttWinning(cells, seat);
  const block = tttWinning(cells, 1 - seat);
  // Beginner and Easy see wins and threats only some of the time.
  if (win !== null && rand() < byLevel(level, 0.5, 0.8, 1, 1, 1, 1)) return { cell: win };
  if (block !== null && rand() < byLevel(level, 0.3, 0.6, 1, 1, 1, 1)) return { cell: block };
  // Past wins and blocks, Medium still plays loosely now and then; Impossible never does.
  if (r <= 1 || rand() < byLevel(level, 1, 1, 0.3, 0.1, 0.03, 0)) return { cell: any(free, rand) };
  let best = -Infinity;
  let picks: number[] = [];
  for (const i of free) {
    cells[i] = seat;
    let v = -tttValue(cells, 1 - seat);
    // Impossible also prefers the move that leaves the player the most ways to go wrong.
    if (r >= 5 && v === 0) {
      const replies = cells.flatMap((c, j) => (c === null ? [j] : []));
      let traps = 0;
      for (const j of replies) {
        cells[j] = 1 - seat;
        if (tttValue(cells, seat) > 0) traps++;
        cells[j] = null;
      }
      v += traps / 100;
    }
    cells[i] = null;
    if (v > best + 1e-9) {
      best = v;
      picks = [i];
    } else if (Math.abs(v - best) <= 1e-9) picks.push(i);
  }
  return { cell: any(picks, rand) };
};

// ---------------------------------------------------------------- Four in a row

function c4Drop(cells: number[], col: number, who: number): number {
  for (let r = C4_ROWS - 1; r >= 0; r--) {
    const i = r * C4_COLS + col;
    if (cells[i] === -1) {
      cells[i] = who;
      return i;
    }
  }
  return -1;
}
const C4_DIRS: [number, number][] = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];
function c4Wins(cells: number[], i: number): boolean {
  const who = cells[i];
  const r0 = Math.floor(i / C4_COLS);
  const c0 = i % C4_COLS;
  for (const [dr, dc] of C4_DIRS) {
    let n = 1;
    for (const sgn of [1, -1]) {
      let r = r0 + dr * sgn;
      let c = c0 + dc * sgn;
      while (r >= 0 && r < C4_ROWS && c >= 0 && c < C4_COLS && cells[r * C4_COLS + c] === who) {
        n++;
        r += dr * sgn;
        c += dc * sgn;
      }
    }
    if (n >= 4) return true;
  }
  return false;
}
/** Position value for `me`: centre discs and open lines of two and three. */
function c4Eval(cells: number[], me: number): number {
  let score = 0;
  for (let r = 0; r < C4_ROWS; r++) {
    const v = cells[r * C4_COLS + 3];
    if (v === me) score += 4;
    else if (v !== -1) score -= 4;
  }
  for (let r = 0; r < C4_ROWS; r++)
    for (let c = 0; c < C4_COLS; c++)
      for (const [dr, dc] of C4_DIRS) {
        const er = r + dr * 3;
        const ec = c + dc * 3;
        if (er < 0 || er >= C4_ROWS || ec < 0 || ec >= C4_COLS) continue;
        let mine = 0;
        let theirs = 0;
        for (let k = 0; k < 4; k++) {
          const v = cells[(r + dr * k) * C4_COLS + c + dc * k];
          if (v === me) mine++;
          else if (v !== -1) theirs++;
        }
        if (mine && !theirs) score += mine === 3 ? 12 : mine === 2 ? 3 : 0;
        if (theirs && !mine) score -= theirs === 3 ? 14 : theirs === 2 ? 3 : 0;
      }
  return score;
}
const C4_ORDER = [3, 2, 4, 1, 5, 0, 6];
/** Negamax value for `who` (to move). */
function c4Search(
  cells: number[],
  depth: number,
  alpha: number,
  beta: number,
  who: number,
  ply: number,
  b: Budget,
): number {
  if (spend(b)) return 0;
  let moved = false;
  let best = -Infinity;
  // A win right now beats anything else.
  for (const col of C4_ORDER) {
    const i = c4Drop(cells, col, who);
    if (i < 0) continue;
    const won = c4Wins(cells, i);
    cells[i] = -1;
    if (won) return WIN - ply;
  }
  for (const col of C4_ORDER) {
    const i = c4Drop(cells, col, who);
    if (i < 0) continue;
    moved = true;
    const v =
      depth <= 1
        ? c4Eval(cells, who)
        : -c4Search(cells, depth - 1, -beta, -alpha, 1 - who, ply + 1, b);
    cells[i] = -1;
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return moved ? best : 0; // board full: a draw
}
const connect4: Bot = (s, seat, level, rand) => {
  const cells = (s.cells as (number | null)[]).map((v) => (v === null ? -1 : v));
  const cols = C4_ORDER.filter((c) => cells[c] === -1);
  if (!cols.length) return null;
  // Win now, or stop the player winning now (Beginner and Easy sometimes miss these).
  for (const [who, see] of [
    [seat, byLevel(level, 0.5, 0.85, 1, 1, 1, 1)],
    [1 - seat, byLevel(level, 0.3, 0.6, 1, 1, 1, 1)],
  ] as const)
    for (const col of cols) {
      const i = c4Drop(cells, col, who);
      const won = c4Wins(cells, i);
      cells[i] = -1;
      if (won && rand() < see) return { col };
    }
  if (slipped(level, rand)) return { col: any(cols, rand) };
  const depth = byLevel(level, 1, 2, 4, 6, 9, 12);
  const b = budget(byLevel(level, 500, 3_000, 20_000, 60_000, 150_000, 260_000), level);
  const noise = byLevel(level, 30, 16, 6, 1, 0, 0);
  const best = deepen(cols, depth, b, rand, noise, (col, d) => {
    const i = c4Drop(cells, col, seat);
    const v = c4Wins(cells, i)
      ? WIN
      : d <= 1
        ? c4Eval(cells, seat)
        : -c4Search(cells, d - 1, -Infinity, Infinity, 1 - seat, 1, b);
    cells[i] = -1;
    return v;
  });
  return { col: best };
};

// ---------------------------------------------------------------- Chess

const PIECE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
// Piece-square tables from White's side (index 0 = a8), in centipawns.
// prettier-ignore
const PST: Record<string, number[]> = {
  p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5,
      0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30,
      -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30,
      -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10,
      -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5,
      -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5,
      0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30,
      -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10,
      20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
  // The king walks to the centre once the queens are gone.
  K: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30,
      -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30,
      -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50],
};
type Side = 'w' | 'b';
const white = (p: string) => p !== '' && p === p.toUpperCase();
const sideOf = (p: string): Side | null => (!p ? null : white(p) ? 'w' : 'b');
const other = (c: Side): Side => (c === 'w' ? 'b' : 'w');
/** Material and placement, from `side`'s point of view. */
function chessEval(b: string[], side: Side): number {
  let v = 0;
  let queens = 0;
  for (const p of b) if (p === 'q' || p === 'Q') queens++;
  for (let i = 0; i < 64; i++) {
    const p = b[i]!;
    if (!p) continue;
    const l = p.toLowerCase();
    const sq = white(p) ? i : (7 - (i >> 3)) * 8 + (i & 7);
    const table = l === 'k' && !queens ? PST.K! : PST[l]!;
    const val = PIECE[l]! + table[sq]!;
    v += sideOf(p) === side ? val : -val;
  }
  return v;
}
const KN = [-17, -15, -10, -6, 6, 10, 15, 17];
const KG = [-9, -8, -7, -1, 1, 7, 8, 9];
const DIAG = [-9, -7, 7, 9];
const ORTH = [-8, -1, 1, 8];
const fileOf = (i: number) => i & 7;
/** Steps that don't wrap round the board edge. */
const okStep = (from: number, to: number) =>
  to >= 0 && to < 64 && Math.abs(fileOf(to) - fileOf(from)) <= 2;
interface FastMove {
  from: number;
  to: number;
  /** Value of what it takes (for move ordering). */
  gain: number;
  ep?: boolean;
  promo?: boolean;
  double?: boolean;
}
/** Pseudo-legal moves for the search (no castling; pawns promote to a queen). */
function fastMoves(b: string[], side: Side, ep: number, capturesOnly: boolean): FastMove[] {
  const out: FastMove[] = [];
  const add = (from: number, to: number, extra: Partial<FastMove> = {}) => {
    const t = b[to]!;
    const gain = t ? PIECE[t.toLowerCase()]! * 10 - PIECE[b[from]!.toLowerCase()]! / 10 : 0;
    const promo = b[from]!.toLowerCase() === 'p' && (to < 8 || to >= 56);
    if (capturesOnly && !t && !promo && !extra.ep) return;
    out.push({
      from,
      to,
      gain: gain + (promo ? 8000 : 0) + (extra.ep ? 1000 : 0),
      promo,
      ...extra,
    });
  };
  for (let i = 0; i < 64; i++) {
    const p = b[i]!;
    if (!p || sideOf(p) !== side) continue;
    const l = p.toLowerCase();
    if (l === 'p') {
      const dir = side === 'w' ? -8 : 8;
      const one = i + dir;
      if (one >= 0 && one < 64 && !b[one]) {
        add(i, one);
        const start = side === 'w' ? i >= 48 && i < 56 : i >= 8 && i < 16;
        if (start && !b[one + dir]) add(i, one + dir, { double: true });
      }
      for (const dc of [-1, 1]) {
        const t = one + dc;
        if (t < 0 || t >= 64 || Math.abs(fileOf(t) - fileOf(i)) !== 1) continue;
        if (b[t] && sideOf(b[t]!) !== side) add(i, t);
        else if (t === ep) add(i, t, { ep: true });
      }
    } else if (l === 'n' || l === 'k') {
      for (const d of l === 'n' ? KN : KG) {
        const t = i + d;
        if (!okStep(i, t)) continue;
        if (!b[t] || sideOf(b[t]!) !== side) add(i, t);
      }
    } else {
      const dirs = l === 'r' ? ORTH : l === 'b' ? DIAG : [...ORTH, ...DIAG];
      for (const d of dirs) {
        let from = i;
        let t = i + d;
        while (t >= 0 && t < 64 && Math.abs(fileOf(t) - fileOf(from)) <= 1) {
          if (b[t]) {
            if (sideOf(b[t]!) !== side) add(i, t);
            break;
          }
          add(i, t);
          from = t;
          t += d;
        }
      }
    }
  }
  return out.sort((x, y) => y.gain - x.gain);
}
/** Board after a search move, or null when it leaves its own king in check. */
function fastPlay(b: string[], side: Side, m: FastMove): string[] | null {
  const n = b.slice();
  const p = n[m.from]!;
  n[m.to] = m.promo ? (side === 'w' ? 'Q' : 'q') : p;
  n[m.from] = '';
  if (m.ep) n[m.to + (side === 'w' ? 8 : -8)] = '';
  const k = n.indexOf(side === 'w' ? 'K' : 'k');
  if (k < 0 || isAttacked(n, k, other(side))) return null;
  return n;
}
const MATE = 100_000;
function quiesce(
  b: string[],
  side: Side,
  alpha: number,
  beta: number,
  bud: Budget,
  qd: number,
): number {
  const stand = chessEval(b, side);
  if (stand >= beta || qd <= 0 || spend(bud)) return stand;
  if (stand > alpha) alpha = stand;
  for (const m of fastMoves(b, side, -1, true)) {
    const n = fastPlay(b, side, m);
    if (!n) continue;
    const v: number = -quiesce(n, other(side), -beta, -alpha, bud, qd - 1);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}
function chessAb(
  b: string[],
  side: Side,
  ep: number,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  bud: Budget,
  q: boolean,
): number {
  if (depth <= 0) return q ? quiesce(b, side, alpha, beta, bud, 6) : chessEval(b, side);
  if (spend(bud)) return chessEval(b, side);
  let legal = 0;
  let best = -Infinity;
  for (const m of fastMoves(b, side, ep, false)) {
    const n = fastPlay(b, side, m);
    if (!n) continue;
    legal++;
    const nextEp = m.double ? (m.from + m.to) / 2 : -1;
    const v = -chessAb(n, other(side), nextEp, depth - 1, -beta, -alpha, ply + 1, bud, q);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  if (!legal) {
    const k = b.indexOf(side === 'w' ? 'K' : 'k');
    return k >= 0 && isAttacked(b, k, other(side)) ? -MATE + ply : 0;
  }
  return best;
}
const chess: Bot = (s: ChessState, _seat, level, rand) => {
  const moves = chessLegalMoves(s);
  if (!moves.length) return null;
  const pick = (m: (typeof moves)[number]) => ({
    from: m.from,
    to: m.to,
    promotion: m.promotion ?? 'q',
  });
  // Promote to a queen (other pieces only on the lowest levels, by chance).
  const root = moves.filter((m) => !m.promotion || m.promotion === 'q');
  if (slipped(level, rand)) return pick(any(root, rand));
  const me = s.turn;
  const ahead = chessEval(s.board, me) > 150;
  // The real rules (checkmate, stalemate, repetition, fifty moves) are applied at the root.
  const children = root.map((m) => ({ m, next: chessPlay(s, pick(m)) }));
  const depth = byLevel(level, 1, 1, 2, 3, 4, 5);
  const q = rank(level) >= 2;
  const bud = budget(byLevel(level, 1_500, 4_000, 25_000, 70_000, 140_000, 220_000), level);
  const noise = byLevel(level, 160, 90, 30, 8, 0, 0);
  const best = deepen(children, depth, bud, rand, noise, (c, d) => {
    const r = c.next.result;
    if (r) return r.winner === me ? MATE : r.winner ? -MATE : ahead ? -200 : 50;
    return -chessAb(
      c.next.board,
      other(me),
      c.next.ep ?? -1,
      d - 1,
      -Infinity,
      Infinity,
      1,
      bud,
      q,
    );
  });
  return pick(best.m);
};

// ---------------------------------------------------------------- Checkers

interface CkPos {
  board: string[];
  turn: number;
  chain: number | null;
}
/** The rules' move, without the bookkeeping (same crowning and multi-jump rules). */
function ckPlay(s: CkPos, m: CheckersMove): CkPos {
  const board = s.board.slice();
  let p = board[m.from]!;
  board[m.from] = '';
  if (m.capture !== null) board[m.capture] = '';
  const row = m.to >> 3;
  const crowned =
    p === p.toLowerCase() && ((s.turn === 0 && row === 0) || (s.turn === 1 && row === 7));
  if (crowned) p = p.toUpperCase();
  board[m.to] = p;
  if (m.capture !== null && !crowned) {
    const more = checkersMoves({ board, turn: s.turn, chain: m.to });
    if (more.some((x) => x.capture !== null)) return { board, turn: s.turn, chain: m.to };
  }
  return { board, turn: 1 - s.turn, chain: null };
}
function ckEval(b: string[], me: number): number {
  let v = 0;
  for (let i = 0; i < 64; i++) {
    const p = b[i]!;
    if (!p) continue;
    const owner = p.toLowerCase() === 'a' ? 0 : 1;
    const row = i >> 3;
    const col = i & 7;
    let val: number;
    if (p === p.toUpperCase()) val = 165;
    else {
      const advanced = owner === 0 ? 7 - row : row;
      val = 100 + advanced * 3 + (advanced === 0 ? 6 : 0); // home row guards against kings
    }
    if (col >= 2 && col <= 5 && row >= 2 && row <= 5) val += 4;
    v += owner === me ? val : -val;
  }
  return v;
}
function ckAb(s: CkPos, depth: number, alpha: number, beta: number, ply: number, b: Budget) {
  const moves = checkersMoves(s);
  if (!moves.length) return -WIN + ply; // no move: the side to move loses
  if (depth <= 0 || spend(b)) return ckEval(s.board, s.turn);
  let best = -Infinity;
  for (const m of moves) {
    const n = ckPlay(s, m);
    // A multi-jump keeps the same player on the move.
    const v =
      n.turn === s.turn
        ? ckAb(n, depth, alpha, beta, ply + 1, b)
        : -ckAb(n, depth - 1, -beta, -alpha, ply + 1, b);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}
const checkers: Bot = (s: CheckersState, seat, level, rand) => {
  const moves = checkersMoves(s);
  if (!moves.length) return null;
  if (slipped(level, rand)) {
    const m = any(moves, rand);
    return { from: m.from, to: m.to };
  }
  const depth = byLevel(level, 1, 2, 4, 6, 8, 10);
  const b = budget(byLevel(level, 1_000, 4_000, 20_000, 60_000, 130_000, 220_000), level);
  const noise = byLevel(level, 60, 30, 10, 2, 0, 0);
  const m = deepen(moves, depth, b, rand, noise, (m, d) => {
    const n = ckPlay(s, m);
    return n.turn === seat
      ? ckAb(n, d, -Infinity, Infinity, 1, b)
      : -ckAb(n, d - 1, -Infinity, Infinity, 1, b);
  });
  return { from: m.from, to: m.to };
};

// ---------------------------------------------------------------- Flip

/** Square values: corners are gold, squares next to them are risky. */
// prettier-ignore
const FLIP_W = [
  100, -20, 10, 5, 5, 10, -20, 100, -20, -50, -2, -2, -2, -2, -50, -20, 10, -2, 1, 1, 1, 1, -2, 10,
  5, -2, 1, 0, 0, 1, -2, 5, 5, -2, 1, 0, 0, 1, -2, 5, 10, -2, 1, 1, 1, 1, -2, 10, -20, -50, -2, -2,
  -2, -2, -50, -20, 100, -20, 10, 5, 5, 10, -20, 100,
];
interface FlipPos {
  board: number[];
  turn: number;
  over: boolean;
}
function flipPlay(s: FlipPos, i: number): FlipPos {
  const board = s.board.slice();
  board[i] = s.turn;
  for (const j of flipsFor(s.board, i, s.turn)) board[j] = s.turn;
  const next = 1 - s.turn;
  if (flipMoves(board, next).length) return { board, turn: next, over: false };
  if (flipMoves(board, s.turn).length) return { board, turn: s.turn, over: false };
  return { board, turn: next, over: true };
}
function flipEval(s: FlipPos, me: number, ply: number): number {
  let mine = 0;
  let theirs = 0;
  for (const x of s.board)
    if (x === me) mine++;
    else if (x === 1 - me) theirs++;
  if (s.over || mine + theirs === FLIP_N * FLIP_N)
    return mine === theirs ? 0 : mine > theirs ? WIN - ply + mine : -WIN + ply - theirs;
  let v = 0;
  s.board.forEach((x, i) => {
    if (x === me) v += FLIP_W[i]!;
    else if (x === 1 - me) v -= FLIP_W[i]!;
  });
  return v + 5 * (flipMoves(s.board, me).length - flipMoves(s.board, 1 - me).length);
}
function flipAb(s: FlipPos, depth: number, a: number, b: number, ply: number, bud: Budget) {
  if (depth <= 0 || s.over || spend(bud)) return flipEval(s, s.turn, ply);
  const moves = flipMoves(s.board, s.turn).sort((x, y) => FLIP_W[y]! - FLIP_W[x]!);
  let best = -Infinity;
  for (const m of moves) {
    const n = flipPlay(s, m);
    const v =
      n.turn === s.turn
        ? flipAb(n, depth - 1, a, b, ply + 1, bud)
        : -flipAb(n, depth - 1, -b, -a, ply + 1, bud);
    if (v > best) best = v;
    if (v > a) a = v;
    if (a >= b) break;
  }
  return best;
}
export function flipBot(s: FlipState, seat: number, level: Difficulty, rand: () => number) {
  const moves = flipMoves(s.board, seat);
  if (!moves.length) return null;
  if (slipped(level, rand)) return { cell: any(moves, rand) };
  const empty = s.board.filter((x) => x === -1).length;
  // Expert and Impossible play the last moves perfectly.
  const exact = byLevel(level, 0, 0, 0, 0, 8, 12);
  const depth = empty <= exact ? empty : byLevel(level, 1, 1, 2, 3, 5, 6);
  const b = budget(byLevel(level, 500, 1_500, 8_000, 30_000, 90_000, 160_000), level);
  const noise = byLevel(level, 40, 20, 6, 1, 0, 0);
  const pos: FlipPos = { board: s.board, turn: seat, over: false };
  const cell = deepen(moves, depth, b, rand, noise, (m, d) => {
    const n = flipPlay(pos, m);
    return n.turn === seat
      ? flipAb(n, d - 1, -Infinity, Infinity, 1, b)
      : -flipAb(n, d - 1, -Infinity, Infinity, 1, b);
  });
  return { cell };
}

// ---------------------------------------------------------------- Seed sow

function sowAb(s: SowState, depth: number, a: number, b: number, bud: Budget): number {
  const me = s.turn;
  const diff = s.pits[me === 0 ? 6 : 13]! - s.pits[me === 0 ? 13 : 6]!;
  if (s.done) return diff * 1000;
  if (depth <= 0 || spend(bud)) return diff;
  let best = -Infinity;
  for (let k = 0; k < 6; k++) {
    if (!s.pits[me * 7 + k]) continue;
    const n = seedsow.play(s, me, { pit: k });
    const v =
      n.turn === me && !n.done ? sowAb(n, depth - 1, a, b, bud) : -sowAb(n, depth - 1, -b, -a, bud);
    if (v > best) best = v;
    if (v > a) a = v;
    if (a >= b) break;
  }
  return best;
}
export function seedsowBot(s: SowState, seat: number, level: Difficulty, rand: () => number) {
  const moves = [0, 1, 2, 3, 4, 5].filter((k) => s.pits[seat * 7 + k]! > 0);
  if (!moves.length) return null;
  if (slipped(level, rand)) return { pit: any(moves, rand) };
  const depth = byLevel(level, 1, 2, 4, 6, 9, 12);
  const b = budget(byLevel(level, 300, 1_500, 8_000, 30_000, 80_000, 150_000), level);
  const noise = byLevel(level, 3, 2, 0.5, 0, 0, 0);
  const pit = deepen(moves, depth, b, rand, noise, (k, d) => {
    const n = seedsow.play(s, seat, { pit: k });
    return n.turn === seat && !n.done
      ? sowAb(n, d - 1, -Infinity, Infinity, b)
      : -sowAb(n, d - 1, -Infinity, Infinity, b);
  });
  return { pit };
}

// ---------------------------------------------------------------- Dots and boxes

/** Lines are numbered h first (rows of the grid), then v. */
interface DotsGeo {
  lines: number;
  lineBoxes: number[][];
}
const dotsGeoCache = new Map<number, DotsGeo>();
function dotsGeo(z: number): DotsGeo {
  const hit = dotsGeoCache.get(z);
  if (hit) return hit;
  const hCount = (z + 1) * z;
  const lines = hCount + z * (z + 1);
  const lineBoxes: number[][] = Array.from({ length: lines }, () => []);
  for (let bx = 0; bx < z * z; bx++) {
    const r = Math.floor(bx / z);
    const c = bx % z;
    for (const l of [
      r * z + c,
      (r + 1) * z + c,
      hCount + r * (z + 1) + c,
      hCount + r * (z + 1) + c + 1,
    ])
      lineBoxes[l]!.push(bx);
  }
  const g = { lines, lineBoxes };
  dotsGeoCache.set(z, g);
  return g;
}
const dotsMove = (s: DotsState, l: number) =>
  l < s.h.length ? { kind: 'h' as const, i: l } : { kind: 'v' as const, i: l - s.h.length };
interface DotsPos {
  drawn: Uint8Array;
  sides: Uint8Array;
  geo: DotsGeo;
}
function dotsPos(s: DotsState): DotsPos {
  const geo = dotsGeo(s.size);
  const drawn = new Uint8Array(geo.lines);
  [...s.h, ...s.v].forEach((x, l) => (drawn[l] = x === null ? 0 : 1));
  const sides = new Uint8Array(s.size * s.size);
  drawn.forEach((d, l) => {
    if (d) for (const bx of geo.lineBoxes[l]!) sides[bx]!++;
  });
  return { drawn, sides, geo };
}
/** Draws a line; returns boxes closed. */
function dotsDraw(p: DotsPos, l: number): number {
  p.drawn[l] = 1;
  let closed = 0;
  for (const bx of p.geo.lineBoxes[l]!) if (++p.sides[bx]! === 4) closed++;
  return closed;
}
function dotsUndraw(p: DotsPos, l: number) {
  p.drawn[l] = 0;
  for (const bx of p.geo.lineBoxes[l]!) p.sides[bx]!--;
}
const dotsFree = (p: DotsPos) => {
  const out: number[] = [];
  for (let l = 0; l < p.drawn.length; l++) if (!p.drawn[l]) out.push(l);
  return out;
};
const closes = (p: DotsPos, l: number) => p.geo.lineBoxes[l]!.some((bx) => p.sides[bx] === 3);
/** A line that hands the next player no box (no box gets its third side). */
const safeLine = (p: DotsPos, l: number) => p.geo.lineBoxes[l]!.every((bx) => p.sides[bx]! < 2);
/** Boxes the next player collects by greedily taking everything this line hands over. */
function dotsGiveaway(p: DotsPos, l: number): number {
  const undo: number[] = [l];
  dotsDraw(p, l);
  let got = 0;
  for (;;) {
    const take = dotsFree(p).find((x) => closes(p, x));
    if (take === undefined) break;
    got += dotsDraw(p, take);
    undo.push(take);
  }
  for (const x of undo.reverse()) dotsUndraw(p, x);
  return got;
}
/**
 * Exact endgame: the most boxes (net) the player to move can still win. Memoised on the set of
 * drawn lines; a box that can be taken without giving up a double-cross is always taken.
 */
function dotsSolve(p: DotsPos, key: number, memo: Map<number, number>, b: Budget): number {
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  if (spend(b)) return 0;
  const free = dotsFree(p);
  if (!free.length) return 0;
  // A capture whose missing side doesn't lead into a chain can't be wrong: take it alone.
  let forced = -1;
  for (const l of free)
    if (closes(p, l) && p.geo.lineBoxes[l]!.every((bx) => p.sides[bx] === 3 || p.sides[bx]! < 2)) {
      forced = l;
      break;
    }
  const order =
    forced >= 0
      ? [forced]
      : [
          ...free.filter((l) => closes(p, l)),
          ...free.filter((l) => !closes(p, l) && safeLine(p, l)),
          ...free.filter((l) => !closes(p, l) && !safeLine(p, l)),
        ];
  let best = -Infinity;
  for (const l of order) {
    const got = dotsDraw(p, l);
    const sub = dotsSolve(p, key + 2 ** l, memo, b);
    const v = got ? got + sub : -sub;
    dotsUndraw(p, l);
    if (b.out) return 0;
    if (v > best) best = v;
  }
  memo.set(key, best);
  return best;
}
const dots: Bot = (s: DotsState, _seat, level, rand) => {
  const p = dotsPos(s);
  const free = dotsFree(p);
  if (!free.length) return null;
  const r = rank(level);
  if (slipped(level, rand)) return dotsMove(s, any(free, rand));
  // Exact play near the end (more of the game on higher levels).
  const exact = byLevel(level, 0, 0, 0, 13, 16, 19);
  if (free.length <= exact) {
    const memo = new Map<number, number>();
    const b = budget(byLevel(level, 0, 0, 0, 80_000, 160_000, 260_000), level);
    let key = 0;
    p.drawn.forEach((d, l) => (key += d ? 2 ** l : 0));
    let best = -Infinity;
    let picks: number[] = [];
    for (const l of free) {
      const got = dotsDraw(p, l);
      const sub = dotsSolve(p, key + 2 ** l, memo, b);
      dotsUndraw(p, l);
      if (b.out) break;
      const v = got ? got + sub : -sub;
      if (v > best) {
        best = v;
        picks = [l];
      } else if (v === best) picks.push(l);
    }
    if (!b.out && picks.length) return dotsMove(s, any(picks, rand));
  }
  // Take every box on offer (Beginner and Easy sometimes miss one).
  const take = free.filter((l) => closes(p, l));
  if (take.length && rand() < byLevel(level, 0.6, 0.85, 1, 1, 1, 1))
    return dotsMove(s, any(take, rand));
  const safe = free.filter((l) => !closes(p, l) && safeLine(p, l));
  if (safe.length && rand() < byLevel(level, 0.4, 0.75, 1, 1, 1, 1))
    return dotsMove(s, any(safe, rand));
  // Forced to hand something over: hand over as little as possible (Medium and up).
  const rest = free.filter((l) => !closes(p, l));
  const pool = rest.length ? rest : free;
  if (r <= 1) return dotsMove(s, any(pool, rand));
  const cost = pool.map((l) => dotsGiveaway(p, l));
  const least = Math.min(...cost);
  return dotsMove(
    s,
    any(
      pool.filter((_, k) => cost[k] === least),
      rand,
    ),
  );
};

// ---------------------------------------------------------------- Rock paper scissors

const BEATS_IT: Record<RpsPick, RpsPick> = { rock: 'paper', paper: 'scissors', scissors: 'rock' };
/** Guesses of the player's next pick from their habits (never peeks at this round). */
function rpsPredictors(theirs: RpsPick[], mine: RpsPick[]): ((k: number) => RpsPick | null)[] {
  const most = (xs: RpsPick[]) => {
    if (!xs.length) return null;
    const counts = RPS_PICKS.map((p) => xs.filter((x) => x === p).length);
    return RPS_PICKS[counts.indexOf(Math.max(...counts))]!;
  };
  return [
    // What they pick most.
    (k) => most(theirs.slice(0, k)),
    // What they picked after their last pick before.
    (k) => (k < 1 ? null : most(theirs.slice(1, k).filter((_, j) => theirs[j] === theirs[k - 1]))),
    // What they picked after the same two rounds before.
    (k) =>
      k < 2
        ? null
        : most(
            theirs
              .slice(2, k)
              .filter((_, j) => theirs[j] === theirs[k - 2] && theirs[j + 1] === theirs[k - 1]),
          ),
    // They repeat themselves.
    (k) => (k < 1 ? null : theirs[k - 1]!),
    // They pick what would have beaten the computer's last pick.
    (k) => (k < 1 ? null : BEATS_IT[mine[k - 1]!]),
  ];
}
const rps: Bot = (s: RpsState, seat, level, rand) => {
  const r = rank(level);
  const theirs = s.rounds.map((x) => x.picks[1 - seat]!);
  const mine = s.rounds.map((x) => x.picks[seat]!);
  const random = { pick: any([...RPS_PICKS], rand) };
  if (r <= 1 || !theirs.length) return random;
  const preds = rpsPredictors(theirs, mine);
  // Medium uses their favourite, Hard what they did after the same pick, Expert and
  // Impossible whichever guess has been right most often lately.
  let use = r === 2 ? 0 : r === 3 ? 1 : -1;
  if (use < 0) {
    let bestScore = -1;
    preds.forEach((f, j) => {
      let score = 0;
      for (let k = Math.max(1, theirs.length - 8); k < theirs.length; k++)
        if (f(k) === theirs[k]) score += 1 + k / theirs.length;
      if (score > bestScore) {
        bestScore = score;
        use = j;
      }
    });
  }
  const guess = preds[use]!(theirs.length) ?? preds[0]!(theirs.length);
  if (!guess || rand() >= byLevel(level, 0, 0, 0.5, 0.75, 0.9, 0.95)) return random;
  return { pick: BEATS_IT[guess] };
};

// ---------------------------------------------------------------- Memory match

/**
 * The computer remembers cards it has seen face up (like a player would), better on higher
 * levels and for longer; Impossible never forgets. It never looks at face-down cards.
 */
const memory: Bot = (s: MemoryState, _seat, level, rand) => {
  const open = s.matched.flatMap((m, i) => (m === null && !s.flipped.includes(i) ? [i] : []));
  if (!open.length) return null;
  const r = rank(level);
  const now = s.turned ?? 0;
  // Older games have no record: only the last two shown cards count as seen.
  const seenAt = s.seenAt ?? s.deck.map((_, i) => (s.shown.includes(i) ? now : -1));
  const base = byLevel(level, 0.3, 0.45, 0.7, 0.88, 0.96, 1);
  const span = byLevel(level, 5, 8, 14, 28, 60, Infinity);
  const recalls = (i: number) =>
    seenAt[i]! >= 0 && rand() < base * Math.exp(-(now - seenAt[i]!) / span);
  const unseen = open.filter((i) => seenAt[i]! < 0);
  // Turning an unseen card is smarter than one it has already seen (Medium and up).
  const explore = () => ({ card: any(unseen.length && r >= 2 ? unseen : open, rand) });
  if (s.flipped.length === 1) {
    const first = s.flipped[0]!;
    const twin = open.find((i) => seenAt[i]! >= 0 && s.deck[i] === s.deck[first]);
    if (twin !== undefined && recalls(twin)) return { card: twin };
    return explore();
  }
  // A pair it remembers seeing.
  const known = open.filter((i) => seenAt[i]! >= 0);
  for (const a of known) {
    const twin = known.find((i) => i !== a && s.deck[i] === s.deck[a]);
    if (twin !== undefined && recalls(a) && recalls(twin)) return { card: a };
  }
  return explore();
};

// ---------------------------------------------------------------- Guess the word

const FREQ = 'EARIOTNSLCUDPMHGBFYWKVXZJQ';
/** Words from the hint's list that fit what's shown (revealed letters and misses). */
function wordCandidates(s: WordState): string[] {
  const shown = [...s.word].map((l) => (s.guessed.includes(l) ? l : null));
  const list = WORD_BANK[s.hint] ?? [];
  return list.filter(
    (w) =>
      w.length === shown.length &&
      [...w].every((l, k) => (shown[k] ? l === shown[k] : !s.guessed.includes(l))),
  );
}
const wordguess: Bot = (s: WordState, _seat, level, rand) => {
  const left = FREQ.split('').filter((l) => !s.guessed.includes(l));
  if (!left.length) return null;
  const r = rank(level);
  if (r === 0 || slipped(level, rand)) return { letter: any(left.slice(0, 14), rand) };
  if (r === 1) return { letter: rand() < 0.6 ? left[0]! : any(left.slice(0, 10), rand) };
  const words = wordCandidates(s);
  // Solve once only one word fits (Medium sometimes keeps guessing letters).
  if (words.length === 1 && rand() < byLevel(level, 0, 0, 0.6, 0.9, 1, 1))
    return { solve: words[0] };
  if (!words.length || rand() >= byLevel(level, 0, 0, 0.6, 0.9, 1, 1)) return { letter: left[0]! };
  // The letter found in the most words that still fit.
  let best = left[0]!;
  let bestN = -1;
  for (const l of left) {
    const n = words.filter((w) => w.includes(l)).length;
    if (n > bestN) {
      bestN = n;
      best = l;
    }
  }
  return { letter: best };
};

// ---------------------------------------------------------------- Fleet strike

const fleetNear = (i: number, diagonal: boolean) => {
  const r = Math.floor(i / FLEET_N);
  const c = i % FLEET_N;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      if (!diagonal && dr && dc) continue;
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && rr < FLEET_N && cc >= 0 && cc < FLEET_N) out.push(rr * FLEET_N + cc);
    }
  return out;
};
/**
 * Shots from what the player can see: hits, misses and which ships are sunk (ships never touch,
 * so squares round a sunk ship and diagonal to a hit are empty).
 */
const fleet: Bot = (s: FleetState, seat, level, rand) => {
  if (s.phase === 'place') return s.ready[seat] ? null : { ready: true };
  const shots = s.shots[seat]!;
  const free = shots.flatMap((x, i) => (x ? [] : [i]));
  if (!free.length) return null;
  const r = rank(level);
  const sunkShips = s.ships[1 - seat]!.filter((sh) => sh.every((i) => shots[i] === 2));
  const sunk = new Set(sunkShips.flat());
  const hits = shots.flatMap((x, i) => (x === 2 && !sunk.has(i) ? [i] : []));
  const empty = new Set<number>();
  if (r >= 3) {
    for (const i of sunk) fleetNear(i, true).forEach((j) => empty.add(j));
    for (const i of hits)
      fleetNear(i, true)
        .filter(
          (j) => Math.floor(j / FLEET_N) !== Math.floor(i / FLEET_N) && j % FLEET_N !== i % FLEET_N,
        )
        .forEach((j) => empty.add(j));
  }
  const open = free.filter((i) => !empty.has(i));
  const pool = open.length ? open : free;
  if (r <= 1 && rand() < byLevel(level, 0.7, 0.35, 0, 0, 0, 0)) return { cell: any(pool, rand) };
  // Expert and Impossible: where the ships still afloat can most likely be.
  if (r >= 4) {
    const left = [...FLEET];
    for (const sh of sunkShips) left.splice(left.indexOf(sh.length), 1);
    const heat = new Map<number, number>();
    const hitSet = new Set(hits);
    for (const len of left)
      for (let row = 0; row < FLEET_N; row++)
        for (let col = 0; col < FLEET_N; col++)
          for (const across of [true, false]) {
            if (across ? col + len > FLEET_N : row + len > FLEET_N) continue;
            const cells = Array.from({ length: len }, (_, k) =>
              across ? row * FLEET_N + col + k : (row + k) * FLEET_N + col,
            );
            if (cells.some((i) => shots[i] === 1 || sunk.has(i) || empty.has(i))) continue;
            const inside = new Set(cells);
            // A ship can't touch a hit that isn't part of it.
            if (cells.some((i) => fleetNear(i, true).some((j) => hitSet.has(j) && !inside.has(j))))
              continue;
            const covers = cells.filter((i) => hitSet.has(i)).length;
            if (hits.length && !covers) continue;
            const w = covers ? 50 ** covers : 1;
            for (const i of cells) if (!shots[i]) heat.set(i, (heat.get(i) ?? 0) + w);
          }
    if (heat.size) {
      const top = Math.max(...heat.values());
      return {
        cell: any(
          [...heat].filter(([, v]) => v === top).map(([i]) => i),
          rand,
        ),
      };
    }
  }
  // Target: finish a ship it has hit (along the line once two hits show the direction).
  if (hits.length && rand() < byLevel(level, 0.4, 0.75, 1, 1, 1, 1)) {
    let targets: number[] = [];
    if (r >= 3)
      for (const i of hits)
        for (const d of [1, FLEET_N]) {
          if (!hits.includes(i + d) || (d === 1 && (i + 1) % FLEET_N === 0)) continue;
          let a = i;
          while (hits.includes(a - d) && (d !== 1 || a % FLEET_N !== 0)) a -= d;
          let z = i + d;
          while (hits.includes(z + d) && (d !== 1 || (z + 1) % FLEET_N !== 0)) z += d;
          const ends = [
            d === 1 && a % FLEET_N === 0 ? -1 : a - d,
            d === 1 && (z + 1) % FLEET_N === 0 ? -1 : z + d,
          ];
          targets.push(...ends.filter((j) => j >= 0 && j < 100 && !shots[j] && !empty.has(j)));
        }
    if (!targets.length)
      targets = [...new Set(hits.flatMap((i) => fleetNear(i, false)))].filter(
        (j) => !shots[j] && !empty.has(j),
      );
    if (targets.length) return { cell: any(targets, rand) };
  }
  // Hunt: a checkerboard finds every ship sooner (Medium and up).
  const pattern =
    r >= 2 ? pool.filter((i) => (Math.floor(i / FLEET_N) + (i % FLEET_N)) % 2 === 0) : pool;
  return { cell: any(pattern.length ? pattern : pool, rand) };
};

// ---------------------------------------------------------------- Ludo

/** How good a position is for `seat`: progress, safety and the other players' progress. */
function ludoEval(s: LudoState, seat: number, risk = true): number {
  let v = 0;
  s.tokens.forEach((toks, k) => {
    let mine = 0;
    for (const p of toks) {
      if (p < 0) continue;
      mine += 10 + p + (p === LUDO_GOAL ? 30 : p > 50 ? 12 : 0);
      if (risk && k === seat && p <= 50 && !LUDO_SAFE.has(ludoAbs(s.quads[k]!, p))) {
        // At risk when another player's token is 1–6 squares behind.
        const abs = ludoAbs(s.quads[k]!, p);
        const threats = s.tokens.some(
          (o, j) =>
            j !== k &&
            o.some((q) => {
              if (q < 0 || q > 50) return false;
              const gap = (abs - ludoAbs(s.quads[j]!, q) + 52) % 52;
              return gap >= 1 && gap <= 6;
            }),
        );
        if (threats) mine -= 8 + p / 3;
      }
    }
    v += k === seat ? mine : -mine / Math.max(1, s.tokens.length - 1);
  });
  return v;
}
const ludo: Bot = (s: LudoState, seat, level, rand) => {
  if (s.dice === null) return { roll: true };
  const moves = ludoMoves(s, seat, s.dice);
  if (!moves.length) return null;
  const r = rank(level);
  if (r === 0 || slipped(level, rand)) return { token: any(moves, rand) };
  const rules = PARTY_RULES.ludo;
  const after = moves.map((t) => ({ t, n: rules.play(s, seat, { token: t }) }));
  // Easy: grabs captures and leaves base, otherwise any token.
  if (r === 1) {
    const captured = (n: LudoState) =>
      n.tokens.some(
        (toks, k) => k !== seat && toks.some((p, j) => p === -1 && s.tokens[k]![j]! >= 0),
      );
    const good = after.filter(({ t, n }) => captured(n) || s.tokens[seat]![t]! < 0);
    return {
      token: any(
        (good.length ? good : after).map((x) => x.t),
        rand,
      ),
    };
  }
  const average = (
    n: LudoState,
    who: number,
    value: (m: LudoState) => number,
    pickBest: boolean,
  ) => {
    let total = 0;
    for (let d = 1; d <= 6; d++) {
      const options = ludoMoves(n, who, d);
      if (!options.length) {
        total += value(n);
        continue;
      }
      let pick = pickBest ? -Infinity : Infinity;
      for (const t of options) {
        const v = value(rules.play({ ...n, dice: d }, who, { token: t }));
        pick = pickBest ? Math.max(pick, v) : Math.min(pick, v);
      }
      total += pick;
    }
    return total / 6;
  };
  const score = (n: LudoState) => {
    // Medium only counts progress; Hard also keeps its tokens out of reach.
    if (r === 2) return ludoEval(n, seat, false);
    if (rules.outcome(n)) return ludoEval(n, seat);
    // Impossible plans its bonus roll (after a six, a capture or a token home) too.
    if (n.turn === seat)
      return r >= 5 ? average(n, seat, (m) => ludoEval(m, seat), true) : ludoEval(n, seat);
    if (r <= 3) return ludoEval(n, seat);
    // Expert and Impossible: the next player's best reply to each roll, on average.
    let total = 0;
    for (let d = 1; d <= 6; d++) {
      const replies = ludoMoves(n, n.turn, d);
      if (!replies.length) {
        total += ludoEval(n, seat);
        continue;
      }
      let worst = Infinity;
      for (const t of replies) {
        const m = rules.play({ ...n, dice: d }, n.turn, { token: t });
        worst = Math.min(worst, ludoEval(m, seat));
      }
      total += worst;
    }
    return total / 6;
  };
  let best = -Infinity;
  let picks: number[] = [];
  for (const { t, n } of after) {
    const v = score(n) + (r === 2 ? rand() * 6 : 0);
    if (v > best + 1e-9) {
      best = v;
      picks = [t];
    } else if (Math.abs(v - best) <= 1e-9) picks.push(t);
  }
  return { token: any(picks, rand) };
};

// ---------------------------------------------------------------- Dominoes

const dominoes: Bot = (s: DominoState, seat, level, rand) => {
  const hand = s.hands[seat]!;
  const options = hand.flatMap((t, i) => dominoFits(s.line, t).map((end) => ({ t, i, end })));
  if (!options.length) return s.bone.length ? { draw: true } : { pass: true };
  const r = rank(level);
  if (r === 0 || slipped(level, rand)) {
    const o = any(options, rand);
    return { tile: o.i, end: o.end };
  }
  // Tiles nobody has played or holds here could be in the other hands (public information).
  const seen = new Set([...s.line, ...hand].map(([a, b]) => `${Math.min(a, b)}${Math.max(a, b)}`));
  const unseen: [number, number][] = [];
  for (let a = 0; a <= 6; a++)
    for (let b = a; b <= 6; b++) if (!seen.has(`${a}${b}`)) unseen.push([a, b]);
  const score = (o: (typeof options)[number]) => {
    const [a, b] = o.t;
    let v = a + b; // play heavy tiles first
    if (r === 1) return v;
    if (a === b) v += 4; // doubles are hard to place later
    const l = s.line.length ? s.line[0]![0] : a;
    const rr = s.line.length ? s.line.at(-1)![1] : b;
    const newEnd = !s.line.length
      ? b
      : o.end === 'L'
        ? o.t[0] === l
          ? o.t[1]
          : o.t[0]
        : o.t[0] === rr
          ? o.t[1]
          : o.t[0];
    const ends = !s.line.length ? [a, b] : o.end === 'L' ? [newEnd, rr] : [l, newEnd];
    const rest = hand.filter((_, k) => k !== o.i);
    // Keep a tile for each open end; Hard and up also starve the others of matching tiles.
    v += 3 * rest.filter((t) => ends.includes(t[0]) || ends.includes(t[1])).length;
    if (r >= 3) {
      // Impossible blocks harder, hardest when the other player is about to go out.
      const theirs = Math.min(...s.hands.filter((_, k) => k !== seat).map((h) => h.length));
      const weight = r >= 5 ? (theirs <= 2 ? 6 : 3) : 2;
      v -= weight * unseen.filter((t) => ends.includes(t[0]) || ends.includes(t[1])).length;
    }
    if (r >= 4 && rest.length === 0) v += 1000;
    return v + (r === 2 ? rand() * 3 : 0);
  };
  let best = options[0]!;
  let bestV = -Infinity;
  for (const o of options) {
    const v = score(o);
    if (v > bestV) {
      bestV = v;
      best = o;
    }
  }
  return { tile: best.i, end: best.end };
};

// ---------------------------------------------------------------- every legal move

/**
 * Every legal move in a computer game, used as a safety net: if a computer ever came up with a
 * move the rules refuse, it plays one of these instead of stopping the game.
 */
export const BOT_CANDIDATES: Record<string, (state: any, seat: number) => unknown[]> = {
  tictactoe: (s: TicTacToeState) => s.cells.flatMap((c, i) => (c === null ? [{ cell: i }] : [])),
  connect4: (s) =>
    Array.from({ length: C4_COLS }, (_, c) => c)
      .filter((c) => s.cells[c] === null)
      .map((col) => ({ col })),
  chess: (s: ChessState) =>
    chessLegalMoves(s).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion ?? 'q' })),
  checkers: (s: CheckersState) => checkersMoves(s).map((m) => ({ from: m.from, to: m.to })),
  dots: (s: DotsState) => [
    ...s.h.flatMap((x, i) => (x === null ? [{ kind: 'h', i }] : [])),
    ...s.v.flatMap((x, i) => (x === null ? [{ kind: 'v', i }] : [])),
  ],
  rps: () => RPS_PICKS.map((pick) => ({ pick })),
  memory: (s: MemoryState) =>
    s.matched.flatMap((m, i) => (m === null && !s.flipped.includes(i) ? [{ card: i }] : [])),
  wordguess: (s: WordState) =>
    FREQ.split('')
      .filter((l) => !s.guessed.includes(l))
      .map((letter) => ({ letter })),
  fleet: (s: FleetState, seat) =>
    s.phase === 'place'
      ? [{ ready: true }]
      : s.shots[seat]!.flatMap((x, i) => (x ? [] : [{ cell: i }])),
  ludo: (s: LudoState, seat) =>
    s.dice === null ? [{ roll: true }] : ludoMoves(s, seat, s.dice).map((token) => ({ token })),
  dominoes: (s: DominoState, seat) => [
    ...s.hands[seat]!.flatMap((t, i) => dominoFits(s.line, t).map((end) => ({ tile: i, end }))),
    { draw: true },
    { pass: true },
  ],
  flip: (s: FlipState, seat) => flipMoves(s.board, seat).map((cell) => ({ cell })),
  seedsow: (s: SowState, seat) =>
    [0, 1, 2, 3, 4, 5].filter((k) => s.pits[seat * 7 + k]! > 0).map((pit) => ({ pit })),
};

/** Games you can play against the computer, and its move-maker. */
export const BOTS: Record<string, Bot> = {
  tictactoe,
  connect4,
  chess,
  checkers,
  dots,
  rps,
  memory,
  wordguess,
  fleet,
  ludo,
  dominoes,
  flip: flipBot,
  seedsow: seedsowBot,
};
