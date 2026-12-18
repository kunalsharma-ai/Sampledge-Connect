/**
 * Strategy games for the Games hub (docs/games-hub.md → Strategy): Flip (outflank your rival's
 * discs to turn them your colour), Seed sow (sow seeds round the board and capture), both for two
 * players or against the computer, and Colour flood (a solo puzzle: flood the board from one corner
 * in as few moves as you can). Original rules text and art.
 */
import { GameMoveError, type GameOutcome } from './games-rules.js';
import type { RoomRules, SceneCtx } from './games-party.js';
import { SCENE, type Scene, type SceneCell } from './games-scene.js';
import {
  byLevel,
  clone,
  fail,
  isInt,
  rngNext,
  type Difficulty,
  type SoloRules,
} from './games-solo.js';

const SEAT_NAMES = (ctx: SceneCtx, seat: number) => ctx.names[seat] ?? `Player ${seat + 1}`;

// ---------------------------------------------------------------- Flip

export const FLIP_N = 8;
export interface FlipState {
  board: number[]; // -1 empty, 0 / 1 = seat
  turn: number;
  passes: number;
  last: number | null;
  flipped: number;
}
const FLIP_DIRS = [-9, -8, -7, -1, 1, 7, 8, 9];
const FLIP_DX = [-1, 0, 1, -1, 1, -1, 0, 1];
/** True when a move at `i` by `seat` turns at least one disc (no allocation: the bot calls it a lot). */
function canFlip(b: number[], i: number, seat: number): boolean {
  if (b[i] !== -1) return false;
  const x0 = i % FLIP_N;
  for (let k = 0; k < 8; k++) {
    let j = i + FLIP_DIRS[k]!;
    let x = x0 + FLIP_DX[k]!;
    let seen = 0;
    while (j >= 0 && j < b.length && x >= 0 && x < FLIP_N && b[j] === 1 - seat) {
      j += FLIP_DIRS[k]!;
      x += FLIP_DX[k]!;
      seen++;
    }
    if (seen && j >= 0 && j < b.length && x >= 0 && x < FLIP_N && b[j] === seat) return true;
  }
  return false;
}
/** Discs a move at `i` by `seat` would turn over (empty = not a legal move). */
export function flipsFor(b: number[], i: number, seat: number): number[] {
  if (b[i] !== -1) return [];
  const out: number[] = [];
  const x0 = i % FLIP_N;
  for (const d of FLIP_DIRS) {
    const run: number[] = [];
    let j = i;
    let x = x0;
    for (;;) {
      const dx = d === -9 || d === -1 || d === 7 ? -1 : d === -7 || d === 1 || d === 9 ? 1 : 0;
      x += dx;
      j += d;
      if (j < 0 || j >= b.length || x < 0 || x >= FLIP_N) {
        run.length = 0;
        break;
      }
      if (b[j] === 1 - seat) run.push(j);
      else {
        if (b[j] !== seat) run.length = 0;
        break;
      }
    }
    out.push(...run);
  }
  return out;
}
export function flipMoves(b: number[], seat: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < b.length; i++) if (canFlip(b, i, seat)) out.push(i);
  return out;
}
const flipCount = (b: number[], seat: number) => b.filter((v) => v === seat).length;

export const flip: RoomRules<FlipState> = {
  setup() {
    const board = Array<number>(FLIP_N * FLIP_N).fill(-1);
    board[27] = 1;
    board[28] = 0;
    board[35] = 0;
    board[36] = 1;
    return { board, turn: 0, passes: 0, last: null, flipped: 0 };
  },
  toMove: (s) => (flip.outcome(s) ? [] : [s.turn]),
  play(s, seat, move) {
    if (s.turn !== seat) throw new GameMoveError('It’s not your turn');
    const i = isInt(move?.cell, 0, FLIP_N * FLIP_N - 1) ? move.cell : fail('Pick a square');
    const f = flipsFor(s.board, i, seat);
    if (!f.length) fail('That move doesn’t turn any discs over');
    const n = clone(s);
    n.board[i] = seat;
    for (const j of f) n.board[j] = seat;
    n.last = i;
    n.flipped = f.length;
    n.passes = 0;
    n.turn = 1 - seat;
    // No move for the next player: they pass (twice in a row ends the game).
    if (!flipMoves(n.board, n.turn).length) {
      n.passes = 1;
      n.turn = seat;
      if (!flipMoves(n.board, n.turn).length) n.passes = 2;
    }
    return n;
  },
  view: (s) => s,
  outcome(s): GameOutcome | null {
    const full = s.board.every((v) => v !== -1);
    if (!full && s.passes < 2) return null;
    const scores = [flipCount(s.board, 0), flipCount(s.board, 1)];
    return {
      winners: scores[0] === scores[1] ? [] : [scores[0]! > scores[1]! ? 0 : 1],
      draw: scores[0] === scores[1],
      scores,
      reason: full ? 'board full' : 'no moves left',
    };
  },
  scores: (s) => [flipCount(s.board, 0), flipCount(s.board, 1)],
  describe: (s) =>
    s.last === null ? null : `turned ${s.flipped} disc${s.flipped === 1 ? '' : 's'}`,
  scene(s: FlipState, seat, ctx): Scene {
    const legal = ctx.myTurn ? new Set(flipMoves(s.board, seat)) : new Set<number>();
    const cells: SceneCell[] = s.board.map((v, i) =>
      v === -1
        ? legal.has(i)
          ? { bg: '#15803D', text: '·', fg: '#BBF7D0', action: { cell: i } }
          : { bg: '#166534' }
        : {
            bg: '#166534',
            text: v === 0 ? '⚫' : '⚪',
            round: true,
            ring: s.last === i ? '#FACC15' : undefined,
          },
    );
    const o = flip.outcome(s);
    return {
      status: o
        ? o.draw
          ? 'A draw!'
          : `${SEAT_NAMES(ctx, o.winners[0]!)} wins ${o.scores![o.winners[0]!]}–${o.scores![1 - o.winners[0]!]}`
        : ctx.myTurn
          ? s.passes === 1 && s.turn === seat
            ? 'They had no move: your turn again'
            : 'Your turn: place a disc that traps theirs'
          : `${SEAT_NAMES(ctx, s.turn)} is thinking…`,
      statusTone: o ? 'good' : ctx.myTurn ? 'info' : 'warn',
      stats: [
        { label: `⚫ ${SEAT_NAMES(ctx, 0)}`, value: String(flipCount(s.board, 0)) },
        { label: `⚪ ${SEAT_NAMES(ctx, 1)}`, value: String(flipCount(s.board, 1)) },
      ],
      grids: [{ cols: FLIP_N, rows: FLIP_N, gap: 2, bg: '#14532D', cells, fontScale: 0.75 }],
    };
  },
};

/** Square values for the computer: corners are gold, squares next to them are risky. */
const FLIP_W = [
  100, -20, 10, 5, 5, 10, -20, 100, -20, -50, -2, -2, -2, -2, -50, -20, 10, -2, 1, 1, 1, 1, -2, 10,
  5, -2, 1, 0, 0, 1, -2, 5, 5, -2, 1, 0, 0, 1, -2, 5, 10, -2, 1, 1, 1, 1, -2, 10, -20, -50, -2, -2,
  -2, -2, -50, -20, 100, -20, 10, 5, 5, 10, -20, 100,
];
function flipEval(s: FlipState, me: number): number {
  const o = flip.outcome(s);
  if (o) return o.draw ? 0 : o.winners[0] === me ? 10_000 : -10_000;
  let v = 0;
  s.board.forEach((x, i) => {
    if (x === me) v += FLIP_W[i]!;
    else if (x === 1 - me) v -= FLIP_W[i]!;
  });
  return v + 4 * (flipMoves(s.board, me).length - flipMoves(s.board, 1 - me).length);
}
function flipSearch(s: FlipState, me: number, depth: number, a: number, b: number): number {
  if (depth === 0 || flip.outcome(s)) return flipEval(s, me);
  // Best-looking squares first so alpha-beta cuts more.
  const moves = flipMoves(s.board, s.turn).sort((x, y) => FLIP_W[y]! - FLIP_W[x]!);
  const maxing = s.turn === me;
  let best = maxing ? -Infinity : Infinity;
  for (const m of moves) {
    const v = flipSearch(flip.play(s, s.turn, { cell: m }), me, depth - 1, a, b);
    if (maxing) {
      best = Math.max(best, v);
      a = Math.max(a, v);
    } else {
      best = Math.min(best, v);
      b = Math.min(b, v);
    }
    if (b <= a) break;
  }
  return best;
}
export function flipBot(s: FlipState, seat: number, level: Difficulty, rand: () => number) {
  const moves = flipMoves(s.board, seat);
  if (!moves.length) return null;
  if (rand() < byLevel(level, 0.6, 0.35, 0.1, 0, 0, 0))
    return { cell: moves[Math.floor(rand() * moves.length)]! };
  const depth = byLevel(level, 1, 1, 1, 2, 3, 4);
  let best = moves[0]!;
  let bestV = -Infinity;
  for (const m of moves) {
    const v = flipSearch(flip.play(s, seat, { cell: m }), seat, depth - 1, bestV, Infinity);
    if (v > bestV) {
      bestV = v;
      best = m;
    }
  }
  return { cell: best };
}

// ---------------------------------------------------------------- Seed sow

/** pits[0..5] = seat 0's pits, 6 = its store, 7..12 = seat 1's pits, 13 = its store. */
export interface SowState {
  pits: number[];
  turn: number;
  last: { seat: number; pit: number; extra: boolean; captured: number } | null;
  done: boolean;
}
const STORE = [6, 13];
const ownPit = (seat: number, k: number) => seat * 7 + k;
function sowFinish(n: SowState) {
  const side = (seat: number) =>
    [0, 1, 2, 3, 4, 5].reduce((a, k) => a + n.pits[ownPit(seat, k)]!, 0);
  if (side(0) && side(1)) return;
  for (const seat of [0, 1])
    for (let k = 0; k < 6; k++) {
      n.pits[STORE[seat]!]! += n.pits[ownPit(seat, k)]!;
      n.pits[ownPit(seat, k)] = 0;
    }
  n.done = true;
}

export const seedsow: RoomRules<SowState> = {
  setup() {
    const pits = Array<number>(14).fill(4);
    pits[6] = 0;
    pits[13] = 0;
    return { pits, turn: 0, last: null, done: false };
  },
  toMove: (s) => (s.done ? [] : [s.turn]),
  play(s, seat, move) {
    if (s.done) fail('The game is over');
    if (s.turn !== seat) throw new GameMoveError('It’s not your turn');
    const k = isInt(move?.pit, 0, 5) ? move.pit : fail('Pick one of your pits');
    const from = ownPit(seat, k);
    if (!s.pits[from]) fail('That pit is empty');
    const n = clone(s);
    let seeds = n.pits[from]!;
    n.pits[from] = 0;
    let i = from;
    while (seeds) {
      i = (i + 1) % 14;
      if (i === STORE[1 - seat]) continue; // never sow into the other store
      n.pits[i]! += 1;
      seeds--;
    }
    let captured = 0;
    const mine = i >= seat * 7 && i < seat * 7 + 6;
    if (mine && n.pits[i] === 1) {
      const across = 12 - i;
      if (n.pits[across]) {
        captured = n.pits[across]! + 1;
        n.pits[STORE[seat]!]! += captured;
        n.pits[across] = 0;
        n.pits[i] = 0;
      }
    }
    const extra = i === STORE[seat];
    n.last = { seat, pit: k, extra, captured };
    if (!extra) n.turn = 1 - seat;
    sowFinish(n);
    return n;
  },
  view: (s) => s,
  outcome(s): GameOutcome | null {
    if (!s.done) return null;
    const scores = [s.pits[6]!, s.pits[13]!];
    return {
      winners: scores[0] === scores[1] ? [] : [scores[0]! > scores[1]! ? 0 : 1],
      draw: scores[0] === scores[1],
      scores,
      reason: 'a side ran out of seeds',
    };
  },
  scores: (s) => [s.pits[6]!, s.pits[13]!],
  describe: (s) =>
    s.last
      ? s.last.captured
        ? `captured ${s.last.captured}`
        : s.last.extra
          ? 'landed in the store: goes again'
          : 'sowed'
      : null,
  scene(s: SowState, seat, ctx): Scene {
    const me = seat === 1 ? 1 : 0;
    const them = 1 - me;
    const pit = (who: number, k: number): SceneCell => {
      const i = ownPit(who, k);
      const can = who === me && ctx.myTurn && !s.done && s.pits[i]! > 0;
      const just = s.last && s.last.seat === who && s.last.pit === k;
      return {
        text: String(s.pits[i]),
        bg: who === me ? '#92400E' : '#78350F',
        fg: '#FEF3C7',
        round: true,
        bold: true,
        ring: can ? '#FDE68A' : just ? '#FACC15' : undefined,
        action: can ? { pit: k } : undefined,
      };
    };
    const store = (who: number): SceneCell => ({
      text: String(s.pits[STORE[who]!]),
      bg: '#451A03',
      fg: '#FDE68A',
      bold: true,
    });
    // Their pits run right → left along the top, yours left → right along the bottom.
    const cells: SceneCell[] = [
      store(them),
      ...[5, 4, 3, 2, 1, 0].map((k) => pit(them, k)),
      { bg: 'transparent' },
      { bg: 'transparent' },
      ...[0, 1, 2, 3, 4, 5].map((k) => pit(me, k)),
      store(me),
    ];
    const o = seedsow.outcome(s);
    return {
      status: o
        ? o.draw
          ? 'A draw!'
          : `${SEAT_NAMES(ctx, o.winners[0]!)} wins ${Math.max(...o.scores!)}–${Math.min(...o.scores!)}`
        : ctx.myTurn
          ? s.last?.extra && s.last.seat === me
            ? 'Landed in your store: go again'
            : 'Your turn: pick one of your pits (bottom row)'
          : `${SEAT_NAMES(ctx, s.turn)} is sowing…`,
      statusTone: o ? 'good' : ctx.myTurn ? 'info' : 'warn',
      stats: [
        { label: `${SEAT_NAMES(ctx, me)} store`, value: String(s.pits[STORE[me]!]) },
        { label: `${SEAT_NAMES(ctx, them)} store`, value: String(s.pits[STORE[them]!]) },
      ],
      lines: s.last?.captured
        ? [
            {
              text: `${SEAT_NAMES(ctx, s.last.seat)} captured ${s.last.captured} seeds`,
              tone: 'info',
            },
          ]
        : undefined,
      grids: [{ cols: 8, rows: 2, gap: 6, bg: '#B45309', cells, fontScale: 0.45 }],
    };
  },
};

function sowSearch(s: SowState, me: number, depth: number, a: number, b: number): number {
  if (depth === 0 || s.done) return s.pits[STORE[me]!]! - s.pits[STORE[1 - me]!]!;
  const maxing = s.turn === me;
  let best = maxing ? -Infinity : Infinity;
  for (let k = 0; k < 6; k++) {
    if (!s.pits[ownPit(s.turn, k)]) continue;
    const v = sowSearch(seedsow.play(s, s.turn, { pit: k }), me, depth - 1, a, b);
    if (maxing) {
      best = Math.max(best, v);
      a = Math.max(a, v);
    } else {
      best = Math.min(best, v);
      b = Math.min(b, v);
    }
    if (b <= a) break;
  }
  return best;
}
export function seedsowBot(s: SowState, seat: number, level: Difficulty, rand: () => number) {
  const moves = [0, 1, 2, 3, 4, 5].filter((k) => s.pits[ownPit(seat, k)]! > 0);
  if (!moves.length) return null;
  if (rand() < byLevel(level, 0.6, 0.35, 0.1, 0, 0, 0))
    return { pit: moves[Math.floor(rand() * moves.length)]! };
  const depth = byLevel(level, 1, 2, 3, 5, 6, 8);
  let best = moves[0]!;
  let bestV = -Infinity;
  for (const k of moves) {
    const v = sowSearch(seedsow.play(s, seat, { pit: k }), seat, depth - 1, -Infinity, Infinity);
    if (v > bestV) {
      bestV = v;
      best = k;
    }
  }
  return { pit: best };
}

export const STRATEGY_ROOM_RULES = { flip, seedsow } satisfies Record<string, RoomRules>;
export const STRATEGY_BOTS = { flip: flipBot, seedsow: seedsowBot };

// ---------------------------------------------------------------- Colour flood

const FLOOD_COLORS = ['#EF4444', '#F59E0B', '#22C55E', '#3B82F6', '#A855F7', '#EC4899'];
const FLOOD_MARKS = ['●', '▲', '■', '◆', '★', '✚'];
const WALL = -1;
export interface FloodState {
  n: number;
  colors: number;
  board: number[];
  moves: number;
  limit: number;
  over: boolean;
}
/** Cells joined to the top-left corner (same colour as it). */
export function floodRegion(s: Pick<FloodState, 'n' | 'board'>): Set<number> {
  const c = s.board[0]!;
  const seen = new Set<number>([0]);
  const stack = [0];
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % s.n;
    for (const j of [i - s.n, i + s.n, x > 0 ? i - 1 : -1, x < s.n - 1 ? i + 1 : -1])
      if (j >= 0 && j < s.board.length && !seen.has(j) && s.board[j] === c) {
        seen.add(j);
        stack.push(j);
      }
  }
  return seen;
}
const floodDone = (s: FloodState) =>
  floodRegion(s).size === s.board.filter((v) => v !== WALL).length;
/** Fewest moves a greedy player needs (sets the move limit; a good player can beat it). */
function greedyMoves(s: FloodState): number {
  let t = clone(s);
  let k = 0;
  while (!floodDone(t) && k < 200) {
    let best = t;
    let size = -1;
    for (let c = 0; c < t.colors; c++) {
      if (c === t.board[0]) continue;
      const n = floodPaint(t, c);
      const z = floodRegion(n).size;
      if (z > size) {
        size = z;
        best = n;
      }
    }
    t = best;
    k++;
  }
  return k;
}
function floodPaint(s: FloodState, c: number): FloodState {
  const n = clone(s);
  for (const i of floodRegion(s)) n.board[i] = c;
  return n;
}

export const flood: SoloRules<FloodState> = {
  create(seed, d: Difficulty) {
    const n = byLevel(d, 10, 12, 14, 14, 16, 16);
    const colors = byLevel(d, 4, 5, 6, 6, 6, 6);
    let rng = seed >>> 0;
    const board: number[] = [];
    for (let i = 0; i < n * n; i++) {
      let r: number;
      [r, rng] = rngNext(rng);
      board.push(Math.floor(r * colors));
    }
    // Impossible: walls you must flood round.
    if (d === 'impossible')
      for (let k = 0; k < n * 2; k++) {
        let r: number;
        [r, rng] = rngNext(rng);
        const i = 2 + Math.floor(r * (n * n - 3));
        board[i] = WALL;
      }
    const s: FloodState = { n, colors, board, moves: 0, limit: 0, over: false };
    const greedy = greedyMoves(s);
    s.limit = greedy + byLevel(d, 8, 5, 3, 1, 0, -1);
    return s;
  },
  apply(s, a) {
    if (s.over) fail('The board is done');
    const c = isInt(a?.color, 0, s.colors - 1) ? a.color : fail('Pick a colour');
    if (c === s.board[0]) fail('Your area is already that colour');
    const n = floodPaint(s, c);
    n.moves += 1;
    if (floodDone(n) || n.moves >= n.limit) n.over = true;
    return n;
  },
  status(s) {
    const done = floodDone(s);
    return {
      done: s.over,
      won: done,
      score: done
        ? 200 + (s.limit - s.moves) * 60
        : Math.round((floodRegion(s).size / s.board.length) * 100),
      summary: done
        ? `Flooded in ${s.moves} of ${s.limit} moves`
        : `${s.moves} of ${s.limit} moves used`,
    };
  },
  scene(s): Scene {
    const region = floodRegion(s);
    const cells: SceneCell[] = s.board.map((v, i) =>
      v === WALL
        ? { bg: '#0F172A' }
        : { bg: FLOOD_COLORS[v], ring: region.has(i) ? '#FFFFFF' : undefined },
    );
    const left = s.limit - s.moves;
    return {
      status: floodDone(s)
        ? 'Flooded!'
        : `Pick a colour to grow your area from the top-left corner`,
      statusTone: floodDone(s) ? 'good' : left <= 2 ? 'warn' : 'info',
      stats: [
        { label: 'Moves left', value: String(left), color: left <= 2 ? SCENE.bad : undefined },
        { label: 'Covered', value: `${Math.round((region.size / s.board.length) * 100)}%` },
      ],
      grids: [{ cols: s.n, rows: s.n, gap: 0, bg: '#0F172A', cells }],
      buttons: Array.from({ length: s.colors }, (_, c) => ({
        label: FLOOD_MARKS[c]!,
        color: FLOOD_COLORS[c],
        action: { color: c },
        disabled: c === s.board[0],
      })),
      buttonLayout: 'row',
      keys: Object.fromEntries(
        Array.from({ length: s.colors }, (_, c) => [String(c + 1), { color: c }]),
      ),
    };
  },
};
