/**
 * Multiplayer games added by the Games hub (docs/games-hub.md): Fleet strike, Ludo,
 * Dominoes, Word chain, Sketch and guess, Trivia battle, Scramble battle, Two truths and a lie,
 * Guess the colleague, This or that and Team Sudoku. Same contract as games-rules.ts: the
 * server keeps the full state (fleets, hands, secret words, answers) and each player gets
 * `view(state, seat)`. Timed games move on with `tick()` once `deadline()` has passed; the
 * server stamps every move with `at` (its own clock), so nobody can fake their speed.
 */
import {
  COLLEAGUE_PROMPTS,
  SKETCH_WORDS,
  THIS_OR_THAT,
  TRIVIA,
  TRIVIA_CATEGORIES,
  TRIVIA_CATEGORY_NAMES,
  triviaPool,
  type TriviaCategory,
} from './games-hub-content.js';
import {
  GameMoveError,
  shuffle,
  topSeats,
  type GameOutcome,
  type GameRules,
} from './games-rules.js';
import { SCENE, type Scene, type SceneButton, type SceneCell } from './games-scene.js';
import { DIFFICULTIES, makeSudoku, sudokuGrid } from './games-solo.js';
import { rngNext } from './games-solo.js';
import { scrambleWord, scrambleWords } from './games-solo-quick.js';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const fail = (msg: string): never => {
  throw new GameMoveError(msg);
};
const atOf = (m: unknown): number => {
  const at = (m as { at?: unknown } | null)?.at;
  return typeof at === 'number' ? at : Date.now();
};
const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const cleanText = (v: unknown, max: number, what: string): string => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (!t) fail(`Type ${what}`);
  return t.slice(0, max);
};
const letters = (v: string) => v.toUpperCase().replace(/[^A-Z]/g, '');
const scored = (scores: number[], reason: string): GameOutcome => {
  const w = topSeats(scores);
  return {
    winners: w.length === scores.length && scores.length > 1 ? [] : w,
    draw: w.length > 1,
    scores,
    reason,
  };
};

/** What the scene needs besides the board. */
export interface SceneCtx {
  /** Server time now (epoch ms). */
  now: number;
  /** First names in seat order. */
  names: string[];
  /** On-device choices that aren't moves (a selected square). */
  local: Record<string, unknown>;
  /** Your seat can act now. */
  myTurn: boolean;
}
export type RoomRules<S = any> = GameRules<S> & {
  scene(view: any, seat: number, ctx: SceneCtx): Scene;
};

// ---------------------------------------------------------------- Fleet strike (sea battle)

export const FLEET_N = 10;
export const FLEET = [5, 4, 3, 3, 2];
export interface FleetState {
  phase: 'place' | 'play';
  rng: number;
  ships: number[][][];
  ready: boolean[];
  /** shots[seat][cell]: 0 not fired, 1 miss, 2 hit, by `seat` at the other fleet. */
  shots: number[][];
  turn: number;
  last: { seat: number; cell: number; hit: boolean; sunk: number } | null;
}
export function placeFleet(rand: () => number): number[][] {
  for (;;) {
    const taken = new Set<number>();
    const ships: number[][] = [];
    let ok = true;
    for (const len of FLEET) {
      let placed = false;
      for (let tries = 0; tries < 200 && !placed; tries++) {
        const across = rand() < 0.5;
        const r = Math.floor(rand() * (across ? FLEET_N : FLEET_N - len + 1));
        const c = Math.floor(rand() * (across ? FLEET_N - len + 1 : FLEET_N));
        const cells = Array.from({ length: len }, (_, k) =>
          across ? r * FLEET_N + c + k : (r + k) * FLEET_N + c,
        );
        // Ships never touch, not even at the corners.
        const near = (i: number) => {
          const y = Math.floor(i / FLEET_N);
          const x = i % FLEET_N;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++)
              if (
                taken.has((y + dy) * FLEET_N + x + dx) &&
                y + dy >= 0 &&
                x + dx >= 0 &&
                x + dx < FLEET_N
              )
                return true;
          return false;
        };
        if (cells.some(near)) continue;
        cells.forEach((i) => taken.add(i));
        ships.push(cells);
        placed = true;
      }
      if (!placed) {
        ok = false;
        break;
      }
    }
    if (ok) return ships;
  }
}
const randFrom = (s: { rng: number }) => () => {
  let v: number;
  [v, s.rng] = rngNext(s.rng);
  return v;
};
const fleetSunk = (ships: number[][], shots: number[]) =>
  ships.filter((sh) => sh.every((i) => shots[i] === 2));

const fleet: RoomRules<FleetState> = {
  setup(seats, rand) {
    const s: FleetState = {
      phase: 'place',
      rng: Math.floor(rand() * 2 ** 31),
      ships: [],
      ready: [false, false],
      shots: [Array(100).fill(0), Array(100).fill(0)],
      turn: 0,
      last: null,
    };
    const r = randFrom(s);
    s.ships = [placeFleet(r), placeFleet(r)];
    return s;
  },
  toMove: (s) =>
    s.phase === 'place' ? [0, 1].filter((i) => !s.ready[i]) : fleet.outcome(s) ? [] : [s.turn],
  mayAct: (s, seat) => (s.phase === 'place' ? !s.ready[seat] : s.turn === seat),
  play(s, seat, move: { shuffle?: boolean; ready?: boolean; cell?: number }) {
    const n = clone(s);
    if (n.phase === 'place') {
      if (move?.shuffle) {
        n.ships[seat] = placeFleet(randFrom(n));
        return n;
      }
      if (!move?.ready) fail('Shuffle your fleet or tap Ready');
      n.ready[seat] = true;
      if (n.ready.every(Boolean)) n.phase = 'play';
      return n;
    }
    if (n.turn !== seat) fail('It’s not your turn');
    const i = isInt(move?.cell, 0, 99) ? move.cell : fail('Pick a square');
    if (n.shots[seat]![i]) fail('You already fired there');
    const other = 1 - seat;
    const hit = n.ships[other]!.some((sh) => sh.includes(i));
    n.shots[seat]![i] = hit ? 2 : 1;
    const ship = n.ships[other]!.find((sh) => sh.includes(i));
    const sunk = hit && ship && ship.every((c) => n.shots[seat]![c] === 2) ? ship.length : 0;
    n.last = { seat, cell: i, hit, sunk };
    n.turn = other;
    return n;
  },
  view(s, seat = 0) {
    const other = 1 - seat;
    return {
      phase: s.phase,
      ready: s.ready,
      mine: s.ships[seat],
      myShots: s.shots[seat],
      theirShots: s.shots[other],
      sunkTheirs: fleetSunk(s.ships[other]!, s.shots[seat]!),
      left: [0, 1].map((k) => FLEET.length - fleetSunk(s.ships[1 - k]!, s.shots[k]!).length),
      turn: s.turn,
      last: s.last,
    };
  },
  describe: (s) =>
    s.last
      ? s.last.sunk
        ? `sank a ship of ${s.last.sunk}`
        : s.last.hit
          ? 'hit!'
          : 'missed'
      : null,
  outcome(s) {
    for (const k of [0, 1])
      if (fleetSunk(s.ships[1 - k]!, s.shots[k]!).length === FLEET.length)
        return { winners: [k], draw: false, scores: null, reason: 'fleet sunk' };
    return null;
  },
  scene(v, seat, ctx) {
    const sunk = new Set<number>((v.sunkTheirs as number[][]).flat());
    const mine = new Set<number>((v.mine as number[][]).flat());
    const target: SceneCell[] = (v.myShots as number[]).map((x, i) => ({
      text: sunk.has(i) ? '🔥' : x === 2 ? '💥' : x === 1 ? '•' : '',
      bg: sunk.has(i) ? '#7F1D1D' : x === 2 ? '#DC2626' : x === 1 ? '#1E3A8A' : '#1D4ED8',
      fg: '#BFDBFE',
      ring: v.last?.seat === seat && v.last.cell === i ? '#FACC15' : undefined,
      action: v.phase === 'play' && ctx.myTurn && !x ? { cell: i } : undefined,
    }));
    const own: SceneCell[] = Array.from({ length: 100 }, (_, i) => {
      const shot = (v.theirShots as number[])[i];
      return {
        text: shot === 2 ? '💥' : shot === 1 ? '•' : '',
        bg: mine.has(i) ? (shot === 2 ? '#7F1D1D' : '#64748B') : '#0C4A6E',
        fg: '#BAE6FD',
        ring: v.last?.seat !== seat && v.last?.cell === i ? '#FACC15' : undefined,
      };
    });
    const placing = v.phase === 'place';
    return {
      status: placing
        ? v.ready[seat]
          ? `Waiting for ${ctx.names[1 - seat]} to get ready`
          : 'Shuffle until you like your fleet, then tap Ready'
        : ctx.myTurn
          ? 'Your shot: tap a square in their waters'
          : `${ctx.names[1 - seat]} is aiming…`,
      statusTone: ctx.myTurn && !placing ? 'good' : 'info',
      stats: [
        { label: 'Your ships', value: String(v.left[1 - seat]) },
        { label: 'Their ships', value: String(v.left[seat]) },
      ],
      grids: placing
        ? [{ label: 'Your fleet', cols: 10, rows: 10, gap: 2, cells: own }]
        : [
            { label: 'Their waters', cols: 10, rows: 10, gap: 2, cells: target },
            { label: 'Your fleet', cols: 10, rows: 10, gap: 2, cells: own },
          ],
      controls:
        placing && !v.ready[seat]
          ? [
              { label: '🔀 Shuffle fleet', action: { shuffle: true } },
              { label: 'Ready', action: { ready: true }, tone: 'primary' },
            ]
          : [],
    };
  },
};

// ---------------------------------------------------------------- Ludo

/** The 52 track squares on a 15 × 15 board, clockwise from the first player's start. */
export const LUDO_TRACK: [number, number][] = (() => {
  const t: [number, number][] = [];
  for (let c = 1; c <= 5; c++) t.push([6, c]);
  for (let r = 5; r >= 0; r--) t.push([r, 6]);
  t.push([0, 7]);
  for (let r = 0; r <= 5; r++) t.push([r, 8]);
  for (let c = 9; c <= 14; c++) t.push([6, c]);
  t.push([7, 14]);
  for (let c = 14; c >= 9; c--) t.push([8, c]);
  for (let r = 9; r <= 14; r++) t.push([r, 8]);
  t.push([14, 7]);
  for (let r = 14; r >= 9; r--) t.push([r, 6]);
  for (let c = 5; c >= 0; c--) t.push([8, c]);
  t.push([7, 0]);
  t.push([6, 0]);
  return t;
})();
export const LUDO_HOME_COL: [number, number][][] = [
  [1, 2, 3, 4, 5].map((c) => [7, c] as [number, number]),
  [1, 2, 3, 4, 5].map((r) => [r, 7] as [number, number]),
  [13, 12, 11, 10, 9].map((c) => [7, c] as [number, number]),
  [13, 12, 11, 10, 9].map((r) => [r, 7] as [number, number]),
];
export const LUDO_BASE: [number, number][][] = [
  [
    [1, 1],
    [1, 4],
    [4, 1],
    [4, 4],
  ],
  [
    [1, 10],
    [1, 13],
    [4, 10],
    [4, 13],
  ],
  [
    [10, 10],
    [10, 13],
    [13, 10],
    [13, 13],
  ],
  [
    [10, 1],
    [10, 4],
    [13, 1],
    [13, 4],
  ],
];
const LUDO_COLORS = ['#DC2626', '#16A34A', '#CA8A04', '#2563EB'];
const LUDO_TOKENS = ['🔴', '🟢', '🟡', '🔵'];
export const LUDO_SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const LUDO_GOAL = 56;
export interface LudoState {
  quads: number[];
  /** Per seat, four tokens: -1 at base, 0..50 on the track, 51..55 home column, 56 home. */
  tokens: number[][];
  turn: number;
  dice: number | null;
  rng: number;
  sixes: number;
  last: { seat: number; text: string } | null;
  finished: number[];
}
export const ludoAbs = (quad: number, p: number) => (quad * 13 + p) % 52;
export function ludoMoves(s: LudoState, seat: number, dice: number): number[] {
  return s.tokens[seat]!.map((p, i) =>
    p < 0 ? (dice === 6 ? i : -1) : p + dice <= LUDO_GOAL ? i : -1,
  ).filter((i) => i >= 0);
}
function ludoNextTurn(s: LudoState) {
  const n = s.tokens.length;
  for (let k = 1; k <= n; k++) {
    const next = (s.turn + k) % n;
    if (!s.finished.includes(next)) {
      s.turn = next;
      break;
    }
  }
  s.sixes = 0;
}
const ludo: RoomRules<LudoState> = {
  setup(seats, rand) {
    const quads = seats === 2 ? [0, 2] : seats === 3 ? [0, 1, 2] : [0, 1, 2, 3];
    return {
      quads,
      tokens: quads.map(() => [-1, -1, -1, -1]),
      turn: 0,
      dice: null,
      rng: Math.floor(rand() * 2 ** 31),
      sixes: 0,
      last: null,
      finished: [],
    };
  },
  toMove: (s) => (ludo.outcome(s) ? [] : [s.turn]),
  play(s, seat, move: { roll?: boolean; token?: number }) {
    if (s.turn !== seat) fail('It’s not your turn');
    const n = clone(s);
    if (n.dice === null) {
      if (!move?.roll) fail('Roll the dice');
      let r: number;
      [r, n.rng] = rngNext(n.rng);
      n.dice = 1 + Math.floor(r * 6);
      if (n.dice === 6) n.sixes += 1;
      if (n.sixes >= 3) {
        n.last = { seat, text: 'rolled three sixes: turn over' };
        n.dice = null;
        ludoNextTurn(n);
        return n;
      }
      if (!ludoMoves(n, seat, n.dice).length) {
        n.last = { seat, text: `rolled ${n.dice}, no move` };
        const six = n.dice === 6;
        n.dice = null;
        if (!six) ludoNextTurn(n);
      } else n.last = { seat, text: `rolled ${n.dice}` };
      return n;
    }
    const i = isInt(move?.token, 0, 3) ? move.token : fail('Pick a token');
    if (!ludoMoves(n, seat, n.dice).includes(i)) fail('That token can’t move');
    const dice = n.dice;
    const toks = n.tokens[seat]!;
    toks[i] = toks[i]! < 0 ? 0 : toks[i]! + dice;
    let bonus = dice === 6;
    let text = toks[i] === LUDO_GOAL ? 'brought a token home' : `moved ${dice}`;
    if (toks[i] === LUDO_GOAL) bonus = true;
    if (toks[i]! <= 50) {
      const abs = ludoAbs(n.quads[seat]!, toks[i]!);
      if (!LUDO_SAFE.has(abs))
        n.tokens.forEach((other, o) => {
          if (o === seat) return;
          other.forEach((p, k) => {
            if (p >= 0 && p <= 50 && ludoAbs(n.quads[o]!, p) === abs) {
              other[k] = -1;
              bonus = true;
              text = 'captured a token!';
            }
          });
        });
    }
    n.last = { seat, text };
    n.dice = null;
    if (toks.every((p) => p === LUDO_GOAL) && !n.finished.includes(seat)) n.finished.push(seat);
    if (n.finished.includes(seat) || !bonus) ludoNextTurn(n);
    return n;
  },
  view: (s) => ({
    quads: s.quads,
    tokens: s.tokens,
    turn: s.turn,
    dice: s.dice,
    last: s.last,
    finished: s.finished,
  }),
  describe: (s) => s.last?.text ?? null,
  scores: (s) => s.tokens.map((t) => t.reduce((x, p) => x + Math.max(0, p), 0)),
  drop(s, seat) {
    const n = clone(s);
    n.tokens[seat] = [LUDO_GOAL, LUDO_GOAL, LUDO_GOAL, LUDO_GOAL].map(() => -2);
    if (!n.finished.includes(seat)) n.finished.push(seat);
    if (n.turn === seat) {
      n.dice = null;
      ludoNextTurn(n);
    }
    return n;
  },
  outcome(s) {
    const first = s.finished.find((k) => s.tokens[k]!.every((p) => p === LUDO_GOAL));
    if (first !== undefined)
      return { winners: [first], draw: false, scores: ludo.scores!(s), reason: 'all tokens home' };
    const playing = s.tokens.map((_, k) => k).filter((k) => !s.finished.includes(k));
    if (playing.length === 1 && s.tokens.length > 1)
      return { winners: playing, draw: false, scores: null, reason: 'last one playing' };
    return null;
  },
  scene(v, seat, ctx) {
    const cells: SceneCell[] = Array.from({ length: 225 }, () => ({ bg: '#F8FAFC' }));
    const at = (r: number, c: number) => cells[r * 15 + c]!;
    // Bases.
    const corner = [
      [0, 0],
      [0, 9],
      [9, 9],
      [9, 0],
    ];
    corner.forEach(([r0, c0], q) => {
      for (let r = 0; r < 6; r++)
        for (let c = 0; c < 6; c++)
          Object.assign(at(r0! + r, c0! + c), { bg: LUDO_COLORS[q] + '33' });
    });
    LUDO_TRACK.forEach(([r, c], i) =>
      Object.assign(at(r, c), { bg: '#FFFFFF', text: LUDO_SAFE.has(i) ? '☆' : '', fg: '#94A3B8' }),
    );
    [0, 1, 2, 3].forEach((q) => {
      Object.assign(at(...LUDO_TRACK[q * 13]!), { bg: LUDO_COLORS[q] + '55' });
      LUDO_HOME_COL[q]!.forEach(([r, c]) => Object.assign(at(r, c), { bg: LUDO_COLORS[q] + '55' }));
    });
    for (let r = 6; r <= 8; r++)
      for (let c = 6; c <= 8; c++) Object.assign(at(r, c), { bg: '#E2E8F0' });
    at(7, 7).text = '🏠';
    const movable = new Set<number>(
      v.dice !== null && v.turn === seat && ctx.myTurn
        ? ludoMoves(v as LudoState, seat, v.dice)
        : [],
    );
    (v.tokens as number[][]).forEach((toks, k) => {
      const q = v.quads[k] as number;
      toks.forEach((p, i) => {
        if (p === -2) return;
        const [r, c] =
          p < 0
            ? LUDO_BASE[q]![i]!
            : p <= 50
              ? LUDO_TRACK[ludoAbs(q, p)]!
              : p < LUDO_GOAL
                ? LUDO_HOME_COL[q]![p - 51]!
                : [7, 7];
        const cellRef = at(r, c);
        if (p === LUDO_GOAL) return;
        const mine = k === seat && movable.has(i);
        cellRef.text =
          cellRef.text && /[🔴🟢🟡🔵]/u.test(cellRef.text) ? `${cellRef.text}` : LUDO_TOKENS[q];
        cellRef.round = true;
        if (mine) {
          cellRef.ring = '#111827';
          cellRef.action = { token: i };
        }
      });
    });
    const home = (k: number) => (v.tokens[k] as number[]).filter((p) => p === LUDO_GOAL).length;
    return {
      status: ctx.myTurn
        ? v.dice === null
          ? 'Your turn: roll the dice'
          : `You rolled ${v.dice}: tap a token with a ring`
        : `${ctx.names[v.turn] ?? 'Someone'}’s turn${v.dice ? ` (rolled ${v.dice})` : ''}`,
      statusTone: ctx.myTurn ? 'good' : 'info',
      stats: (v.tokens as number[][]).map((_, k) => ({
        label: `${LUDO_TOKENS[v.quads[k]]} ${ctx.names[k] ?? ''}`,
        value: `${home(k)}/4 home`,
        color: LUDO_COLORS[v.quads[k]],
      })),
      grids: [{ cols: 15, rows: 15, gap: 1, bg: '#CBD5E1', fontScale: 0.7, cells }],
      hero: {
        text: v.dice ? ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][v.dice]! : '🎲',
        caption: v.last ? `${ctx.names[v.last.seat]} ${v.last.text}` : 'Roll a 6 to leave base',
      },
      controls:
        ctx.myTurn && v.dice === null
          ? [{ label: '🎲 Roll', action: { roll: true }, tone: 'primary' }]
          : [],
      keys:
        ctx.myTurn && v.dice === null ? { ' ': { roll: true }, Enter: { roll: true } } : undefined,
    };
  },
};

// ---------------------------------------------------------------- Dominoes

export interface DominoState {
  hands: [number, number][][];
  bone: [number, number][];
  line: [number, number][];
  turn: number;
  passes: number;
  last: { seat: number; text: string } | null;
}
const pip = (t: [number, number]) => t[0] + t[1];
export function dominoFits(line: [number, number][], t: [number, number]): ('L' | 'R')[] {
  if (!line.length) return ['R'];
  const l = line[0]![0];
  const r = line.at(-1)![1];
  const out: ('L' | 'R')[] = [];
  if (t[0] === l || t[1] === l) out.push('L');
  if (t[0] === r || t[1] === r) out.push('R');
  return out;
}
const dominoes: RoomRules<DominoState> = {
  setup(seats, rand) {
    const all: [number, number][] = [];
    for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) all.push([a, b]);
    const deck = shuffle(all, rand);
    const per = seats === 2 ? 7 : 5;
    const hands = Array.from({ length: seats }, () => deck.splice(0, per));
    return { hands, bone: deck, line: [], turn: 0, passes: 0, last: null };
  },
  toMove: (s) => (dominoes.outcome(s) ? [] : [s.turn]),
  play(s, seat, move: { tile?: number; end?: 'L' | 'R'; draw?: boolean; pass?: boolean }) {
    if (s.turn !== seat) fail('It’s not your turn');
    const n = clone(s);
    const hand = n.hands[seat]!;
    const playable = hand.some((t) => dominoFits(n.line, t).length);
    if (move?.draw) {
      if (playable) fail('You have a tile you can play');
      if (!n.bone.length) fail('The boneyard is empty: pass');
      hand.push(n.bone.pop()!);
      n.last = { seat, text: 'drew a tile' };
      return n;
    }
    if (move?.pass) {
      if (playable || n.bone.length) fail('You can still play or draw');
      n.passes += 1;
      n.last = { seat, text: 'passed' };
      n.turn = (n.turn + 1) % n.hands.length;
      return n;
    }
    const i = isInt(move?.tile, 0, hand.length - 1) ? move.tile : fail('Pick a tile');
    const t = hand[i]!;
    const fits = dominoFits(n.line, t);
    const end = move.end ?? fits[0];
    if (!end || !fits.includes(end)) fail('That tile doesn’t fit there');
    hand.splice(i, 1);
    if (!n.line.length) n.line.push(t);
    else if (end === 'L') n.line.unshift(t[1] === n.line[0]![0] ? t : [t[1], t[0]]);
    else n.line.push(t[0] === n.line.at(-1)![1] ? t : [t[1], t[0]]);
    n.passes = 0;
    n.last = { seat, text: `played ${t[0]}|${t[1]}` };
    if (hand.length) n.turn = (n.turn + 1) % n.hands.length;
    return n;
  },
  view: (s, seat = 0) => ({
    line: s.line,
    hand: s.hands[seat],
    counts: s.hands.map((h) => h.length),
    bone: s.bone.length,
    turn: s.turn,
    last: s.last,
    pips: dominoes.outcome(s) ? s.hands.map((h) => h.reduce((x, t) => x + pip(t), 0)) : null,
  }),
  describe: (s) => s.last?.text ?? null,
  scores: (s) => s.hands.map((h) => -h.reduce((x, t) => x + pip(t), 0)),
  outcome(s) {
    const out = s.hands.findIndex((h) => !h.length);
    const total = (k: number) => s.hands[k]!.reduce((x, t) => x + pip(t), 0);
    if (out >= 0) {
      const scores = s.hands.map((_, k) =>
        k === out ? s.hands.reduce((x, _h, j) => x + (j === out ? 0 : total(j)), 0) : 0,
      );
      return { winners: [out], draw: false, scores, reason: 'played every tile' };
    }
    if (s.passes >= s.hands.length) {
      const pips = s.hands.map((_, k) => total(k));
      const low = Math.min(...pips);
      const w = pips.map((p, k) => (p === low ? k : -1)).filter((k) => k >= 0);
      return {
        winners: w,
        draw: w.length > 1,
        scores: pips.map((p) => (p === low ? 10 : 0)),
        reason: 'blocked: fewest pips',
      };
    }
    return null;
  },
  scene(v, seat, ctx) {
    const line = (v.line as [number, number][]).map((t) => `${t[0]}|${t[1]}`).join('  ');
    const hand = v.hand as [number, number][];
    const buttons: SceneButton[] = [];
    hand.forEach((t, i) => {
      const fits = ctx.myTurn ? dominoFits(v.line, t) : [];
      if (fits.length === 2 && v.line.length)
        for (const end of fits)
          buttons.push({
            label: `${t[0]}|${t[1]}`,
            hint: end === 'L' ? '◀ left end' : 'right end ▶',
            action: { tile: i, end },
            tone: 'primary',
          });
      else
        buttons.push({
          label: `${t[0]}|${t[1]}`,
          hint: fits.length ? 'Play' : '',
          action: { tile: i, end: fits[0] },
          disabled: !fits.length,
          tone: fits.length ? 'primary' : 'plain',
        });
    });
    const canPlay = hand.some((t) => dominoFits(v.line, t).length);
    return {
      status: ctx.myTurn
        ? canPlay
          ? 'Your turn: play a matching tile'
          : v.bone
            ? 'No match: draw a tile'
            : 'No match: pass'
        : `${ctx.names[v.turn]}’s turn`,
      statusTone: ctx.myTurn ? 'good' : 'info',
      promptLabel: 'The line',
      prompt: line || 'Play any tile to start',
      stats: [
        ...(v.counts as number[]).map((c, k) => ({
          label: k === seat ? 'You' : (ctx.names[k] ?? ''),
          value: `${c} tiles`,
          color: SCENE.seats[k],
        })),
        { label: 'Boneyard', value: String(v.bone) },
      ],
      buttons,
      buttonLayout: 'row',
      controls:
        ctx.myTurn && !canPlay
          ? [
              v.bone
                ? { label: 'Draw a tile', action: { draw: true }, tone: 'primary' }
                : { label: 'Pass', action: { pass: true }, tone: 'primary' },
            ]
          : [],
      lines: v.last ? [{ text: `${ctx.names[v.last.seat]} ${v.last.text}`, tone: 'muted' }] : [],
    };
  },
};

// ---------------------------------------------------------------- Word chain

export const CHAIN_TURN_MS = 30_000;
export const CHAIN_LIVES = 3;
export const CHAIN_MAX_WORDS = 40;
export interface ChainState {
  words: { w: string; seat: number; votes: number[] }[];
  lives: number[];
  turn: number;
  turnEnds: number;
  letter: string;
  out: number[];
  last: string | null;
}
const chainActive = (s: ChainState) =>
  s.lives.map((l, i) => (l > 0 && !s.out.includes(i) ? i : -1)).filter((i) => i >= 0);
function chainAdvance(s: ChainState, now: number) {
  const active = chainActive(s);
  if (active.length <= 1) return;
  let k = s.turn;
  do k = (k + 1) % s.lives.length;
  while (!active.includes(k));
  s.turn = k;
  s.turnEnds = now + CHAIN_TURN_MS;
}
const wordchain: RoomRules<ChainState> = {
  setup(seats, rand, opts) {
    const start = 'ABCDEFGHILMNOPRSTW'[Math.floor(rand() * 18)]!;
    return {
      words: [],
      lives: Array(seats).fill(CHAIN_LIVES),
      turn: 0,
      turnEnds: (opts?.now ?? Date.now()) + CHAIN_TURN_MS,
      letter: start,
      out: [],
      last: null,
    };
  },
  toMove: (s) => (wordchain.outcome(s) ? [] : [s.turn]),
  mayAct: (s, seat, move) => (move?.reject ? chainActive(s).includes(seat) : s.turn === seat),
  play(s, seat, move: { word?: string; reject?: boolean; pass?: boolean; at?: number }) {
    const n = clone(s);
    const now = atOf(move);
    if (move?.reject) {
      const last = n.words.at(-1);
      if (!last) return fail('No word to reject');
      if (last.seat === seat) fail('You can’t reject your own word');
      if (!last.votes.includes(seat)) last.votes.push(seat);
      const others = chainActive(n).filter((k) => k !== last.seat).length;
      if (last.votes.length >= Math.max(1, Math.ceil(others / 2))) {
        n.words.pop();
        n.lives[last.seat] = Math.max(0, n.lives[last.seat]! - 1);
        n.letter = n.words.length ? n.words.at(-1)!.w.at(-1)! : last.w[0]!;
        n.last = `“${last.w}” was rejected`;
        if (n.lives[last.seat] === 0 && n.turn === last.seat) chainAdvance(n, now);
      }
      return n;
    }
    if (n.turn !== seat) fail('It’s not your turn');
    // Giving up a word costs a life, like the clock, without the wait.
    if (move?.pass) {
      n.lives[seat] = Math.max(0, n.lives[seat]! - 1);
      n.last = 'No word found';
      chainAdvance(n, now);
      return n;
    }
    const w = letters(cleanText(move?.word, 24, 'a word'));
    if (w.length < 3) fail('Use at least 3 letters');
    if (w[0] !== n.letter) fail(`Start with ${n.letter}`);
    if (n.words.some((x) => x.w === w)) fail('That word was already used');
    n.words.push({ w, seat, votes: [] });
    n.letter = w.at(-1)!;
    n.last = null;
    chainAdvance(n, now);
    return n;
  },
  deadline: (s) => (wordchain.outcome(s) ? null : s.turnEnds),
  tick(s, now) {
    if (now < s.turnEnds) return s;
    const n = clone(s);
    n.lives[n.turn] = Math.max(0, n.lives[n.turn]! - 1);
    n.last = 'ran out of time';
    chainAdvance(n, now);
    if (n.turn === s.turn) n.turnEnds = now + CHAIN_TURN_MS;
    return n;
  },
  drop(s, seat) {
    const n = clone(s);
    n.out.push(seat);
    if (n.turn === seat) chainAdvance(n, Date.now());
    return n;
  },
  view: (s) => ({
    words: s.words.slice(-12),
    count: s.words.length,
    lives: s.lives,
    turn: s.turn,
    turnEnds: s.turnEnds,
    letter: s.letter,
    out: s.out,
    last: s.last,
  }),
  scores: (s) => s.lives.map((_, k) => s.words.filter((w) => w.seat === k).length),
  outcome(s) {
    const active = chainActive(s);
    const scores = s.lives.map((_, k) => s.words.filter((w) => w.seat === k).length);
    if (active.length <= 1 && s.lives.length > 1)
      return { winners: active, draw: false, scores, reason: 'last word standing' };
    if (s.words.length >= CHAIN_MAX_WORDS) return scored(scores, `${CHAIN_MAX_WORDS} words`);
    return null;
  },
  scene(v, seat, ctx) {
    const last = (v.words as { w: string; seat: number; votes: number[] }[]).at(-1);
    return {
      promptLabel: `Next word starts with`,
      prompt: v.letter,
      status: ctx.myTurn
        ? `Your turn: a word starting with ${v.letter}`
        : `${ctx.names[v.turn]} is thinking…`,
      statusTone: ctx.myTurn ? 'good' : 'info',
      deadline: v.turnEnds,
      stats: (v.lives as number[]).map((l, k) => ({
        label: ctx.names[k] ?? '',
        value: v.out.includes(k) ? 'left' : '❤️'.repeat(l) || '💀',
        color: SCENE.seats[k],
      })),
      lines: [
        ...(v.words as { w: string; seat: number }[]).map((w) => ({
          text: `${ctx.names[w.seat]}: ${w.w}`,
          tone: 'info' as const,
        })),
        ...(v.last ? [{ text: v.last as string, tone: 'bad' as const }] : []),
      ],
      input: ctx.myTurn
        ? { placeholder: `${v.letter}…`, key: 'word', maxLength: 24, submitLabel: 'Play' }
        : undefined,
      controls: [
        ...(last &&
        last.seat !== seat &&
        !last.votes.includes(seat) &&
        !v.out.includes(seat) &&
        v.lives[seat] > 0
          ? [
              {
                label: `👎 “${last.w}” isn’t a word`,
                action: { reject: true },
                tone: 'bad' as const,
              },
            ]
          : []),
        ...(ctx.myTurn ? [{ label: 'No word: lose a life', action: { pass: true } }] : []),
      ],
    };
  },
};

// ---------------------------------------------------------------- Sketch and guess

export const SKETCH_CHOOSE_MS = 15_000;
export const SKETCH_DRAW_MS = 80_000;
export const SKETCH_REVEAL_MS = 5_000;
export interface SketchState {
  order: number[];
  round: number;
  phase: 'choose' | 'draw' | 'reveal';
  choices: string[];
  word: string | null;
  ends: number;
  started: number;
  solved: number[];
  guesses: { seat: number; text: string; right: boolean }[];
  scores: number[];
  out: number[];
  rng: number;
}
function sketchChoices(s: SketchState) {
  const pool = [...SKETCH_WORDS];
  const out: string[] = [];
  while (out.length < 3) {
    let r: number;
    [r, s.rng] = rngNext(s.rng);
    const w = pool.splice(Math.floor(r * pool.length), 1)[0]!;
    out.push(w);
  }
  s.choices = out;
}
function sketchStartRound(s: SketchState, now: number) {
  while (s.round < s.order.length && s.out.includes(s.order[s.round]!)) s.round++;
  if (s.round >= s.order.length) return;
  s.phase = 'choose';
  s.word = null;
  s.solved = [];
  s.guesses = [];
  s.ends = now + SKETCH_CHOOSE_MS;
  sketchChoices(s);
}
function sketchBegin(s: SketchState, word: string, now: number) {
  s.word = word;
  s.phase = 'draw';
  s.started = now;
  s.ends = now + SKETCH_DRAW_MS;
}
const sketchGuessers = (s: SketchState) =>
  s.scores.map((_, k) => k).filter((k) => k !== s.order[s.round] && !s.out.includes(k));
const sketch: RoomRules<SketchState> = {
  setup(seats, rand, opts) {
    const rounds = isInt(opts?.settings?.rounds, 1, 3) ? (opts!.settings!.rounds as number) : 1;
    const order = Array.from({ length: rounds }, () =>
      Array.from({ length: seats }, (_, k) => k),
    ).flat();
    const s: SketchState = {
      order,
      round: 0,
      phase: 'choose',
      choices: [],
      word: null,
      ends: 0,
      started: 0,
      solved: [],
      guesses: [],
      scores: Array(seats).fill(0),
      out: [],
      rng: Math.floor(rand() * 2 ** 31),
    };
    sketchStartRound(s, opts?.now ?? Date.now());
    return s;
  },
  toMove: (s) => {
    if (s.round >= s.order.length) return [];
    const drawer = s.order[s.round]!;
    if (s.phase === 'choose') return [drawer];
    if (s.phase === 'draw') return sketchGuessers(s).filter((k) => !s.solved.includes(k));
    return [];
  },
  play(s, seat, move: { choose?: number; guess?: string; at?: number }) {
    const n = clone(s);
    const now = atOf(move);
    const drawer = n.order[n.round]!;
    if (n.phase === 'choose') {
      if (seat !== drawer) fail('Wait for the drawer to pick a word');
      const k = isInt(move?.choose, 0, 2) ? move.choose : fail('Pick a word');
      sketchBegin(n, n.choices[k]!, now);
      return n;
    }
    if (n.phase !== 'draw') fail('Wait for the next round');
    if (seat === drawer) fail('You’re drawing!');
    if (n.solved.includes(seat)) fail('You already got it');
    const text = cleanText(move?.guess, 40, 'a guess');
    const right = letters(text) === letters(n.word!);
    if (right) {
      n.solved.push(seat);
      const left = Math.max(0, n.ends - now);
      n.scores[seat]! += 50 + Math.round((left / SKETCH_DRAW_MS) * 100);
      n.scores[drawer]! += 25;
      n.guesses.push({ seat, text: '', right: true });
      if (sketchGuessers(n).every((k) => n.solved.includes(k))) {
        n.phase = 'reveal';
        n.ends = now + SKETCH_REVEAL_MS;
      }
    } else n.guesses.push({ seat, text, right: false });
    if (n.guesses.length > 60) n.guesses = n.guesses.slice(-60);
    return n;
  },
  deadline: (s) => (s.round >= s.order.length ? null : s.ends),
  tick(s, now) {
    if (now < s.ends || s.round >= s.order.length) return s;
    const n = clone(s);
    if (n.phase === 'choose') sketchBegin(n, n.choices[0]!, now);
    else if (n.phase === 'draw') {
      n.phase = 'reveal';
      n.ends = now + SKETCH_REVEAL_MS;
    } else {
      n.round += 1;
      sketchStartRound(n, now);
    }
    return n;
  },
  drop(s, seat) {
    const n = clone(s);
    n.out.push(seat);
    if (n.order[n.round] === seat && n.phase !== 'reveal') {
      n.phase = 'reveal';
      n.ends = Date.now() + 1000;
    }
    return n;
  },
  view(s, seat = 0) {
    const drawer = s.order[s.round];
    const showWord = s.phase === 'reveal' || seat === drawer || s.solved.includes(seat);
    let hint: string | null = null;
    if (s.word && !showWord) {
      // Letters appear as time runs out.
      const elapsed = s.phase === 'draw' ? 1 - (s.ends - Date.now()) / SKETCH_DRAW_MS : 0;
      const reveal = elapsed > 0.75 ? 2 : elapsed > 0.5 ? 1 : 0;
      hint = s.word
        .split('')
        .map((ch, i) => (ch === ' ' ? ' ' : i < reveal ? ch : '_'))
        .join(' ');
    }
    return {
      round: s.round,
      rounds: s.order.length,
      drawer,
      phase: s.round >= s.order.length ? 'over' : s.phase,
      choices: seat === drawer && s.phase === 'choose' ? s.choices : null,
      word: showWord ? s.word : null,
      hint,
      ends: s.ends,
      solved: s.solved,
      guesses: s.guesses.map((g) => ({
        seat: g.seat,
        text: g.right ? '' : g.text,
        right: g.right,
      })),
      scores: s.scores,
      out: s.out,
    };
  },
  scores: (s) => s.scores,
  outcome: (s) => (s.round >= s.order.length ? scored(s.scores, 'all rounds drawn') : null),
  scene(v, seat, ctx) {
    const drawing = v.drawer === seat;
    const name = ctx.names[v.drawer] ?? 'Someone';
    return {
      promptLabel: `Round ${Math.min(v.round + 1, v.rounds)} of ${v.rounds} · ${drawing ? 'You draw' : `${name} draws`}`,
      prompt:
        v.phase === 'choose'
          ? drawing
            ? 'Pick something to draw'
            : `${name} is picking a word…`
          : (v.word ?? v.hint ?? ''),
      status:
        v.phase === 'reveal'
          ? `It was ${v.word}`
          : drawing
            ? v.phase === 'draw'
              ? 'Draw it! No letters or numbers'
              : 'Choose a word'
            : v.solved.includes(seat)
              ? 'You got it! Waiting for the others'
              : 'Type your guess',
      statusTone: v.solved.includes(seat) || v.phase === 'reveal' ? 'good' : 'info',
      deadline: v.ends,
      stats: (v.scores as number[]).map((sc, k) => ({
        label: `${k === v.drawer ? '✏️ ' : v.solved.includes(k) ? '✅ ' : ''}${ctx.names[k]}`,
        value: String(sc),
        color: SCENE.seats[k % 8],
      })),
      canvas:
        v.phase === 'choose'
          ? undefined
          : { canDraw: drawing && v.phase === 'draw', round: v.round },
      buttons: v.choices
        ? (v.choices as string[]).map((w, k) => ({
            label: w,
            action: { choose: k },
            tone: 'primary' as const,
          }))
        : undefined,
      buttonLayout: 'row',
      input:
        !drawing && v.phase === 'draw' && !v.solved.includes(seat)
          ? { placeholder: 'Your guess', key: 'guess', maxLength: 40, submitLabel: 'Guess' }
          : undefined,
      lines: (v.guesses as { seat: number; text: string; right: boolean }[]).slice(-8).map((g) => ({
        text: g.right ? `🎉 ${ctx.names[g.seat]} guessed it!` : `${ctx.names[g.seat]}: ${g.text}`,
        tone: g.right ? 'good' : 'muted',
      })),
    };
  },
};

// ---------------------------------------------------------------- Trivia battle (and team quiz)

export interface TriviaRoomState {
  cat: TriviaCategory | 'mixed';
  qs: number[];
  i: number;
  phase: 'question' | 'reveal' | 'over';
  secs: number;
  ends: number;
  shown: number;
  answers: ({ k: number; at: number } | null)[];
  scores: number[];
  out: number[];
  history: { right: boolean[] }[];
}
export const TRIVIA_REVEAL_MS = 4_000;
function triviaReveal(s: TriviaRoomState, now: number) {
  const q = TRIVIA[s.qs[s.i]!]!;
  const right = s.answers.map((a) => !!a && a.k === q.a);
  const firstAt = Math.min(...s.answers.filter((a, k) => a && right[k]).map((a) => a!.at));
  s.answers.forEach((a, k) => {
    if (!a || !right[k]) return;
    const quick = Math.max(0, s.ends - a.at) / (s.secs * 1000);
    s.scores[k]! += 100 + Math.round(quick * 50) + (a.at === firstAt ? 20 : 0);
  });
  s.history.push({ right });
  s.phase = 'reveal';
  s.ends = now + TRIVIA_REVEAL_MS;
}
function triviaNext(s: TriviaRoomState, now: number) {
  s.i += 1;
  if (s.i >= s.qs.length) {
    s.phase = 'over';
    return;
  }
  s.phase = 'question';
  s.answers = s.answers.map(() => null);
  s.shown = now;
  s.ends = now + s.secs * 1000;
}
const triviaActive = (s: TriviaRoomState) =>
  s.scores.map((_, k) => k).filter((k) => !s.out.includes(k));
const trivia: RoomRules<TriviaRoomState> = {
  setup(seats, rand, opts) {
    const set = opts?.settings ?? {};
    const cat = (TRIVIA_CATEGORIES as readonly string[]).includes(set.category as string)
      ? (set.category as TriviaCategory)
      : 'mixed';
    const count = isInt(set.count, 5, 20) ? (set.count as number) : 10;
    const secs = isInt(set.seconds, 5, 60) ? (set.seconds as number) : 20;
    const now = opts?.now ?? Date.now();
    return {
      cat,
      qs: shuffle(triviaPool(cat), rand).slice(0, count),
      i: 0,
      phase: 'question',
      secs,
      ends: now + secs * 1000,
      shown: now,
      answers: Array(seats).fill(null),
      scores: Array(seats).fill(0),
      out: [],
      history: [],
    };
  },
  toMove: (s) => (s.phase === 'question' ? triviaActive(s).filter((k) => !s.answers[k]) : []),
  mayAct: (s, seat, move) =>
    move?.next ? seat === 0 && s.phase === 'reveal' : s.phase === 'question' && !s.answers[seat],
  play(s, seat, move: { answer?: number; next?: boolean; at?: number }) {
    const n = clone(s);
    const now = atOf(move);
    if (move?.next) {
      if (n.phase !== 'reveal') fail('Wait for the answers');
      triviaNext(n, now);
      return n;
    }
    if (n.phase !== 'question') fail('Wait for the next question');
    if (now > n.ends + 1000) fail('Time ran out');
    if (n.answers[seat]) fail('You already answered');
    n.answers[seat] = {
      k: isInt(move?.answer, 0, 3) ? move.answer : fail('Pick an answer'),
      at: now,
    };
    if (triviaActive(n).every((k) => n.answers[k])) triviaReveal(n, now);
    return n;
  },
  deadline: (s) => (s.phase === 'over' ? null : s.ends),
  tick(s, now) {
    if (now < s.ends || s.phase === 'over') return s;
    const n = clone(s);
    if (n.phase === 'question') triviaReveal(n, now);
    else triviaNext(n, now);
    return n;
  },
  drop(s, seat) {
    const n = clone(s);
    n.out.push(seat);
    if (n.phase === 'question' && triviaActive(n).every((k) => n.answers[k]))
      triviaReveal(n, Date.now());
    return n;
  },
  view(s, seat = 0) {
    const q = s.i < s.qs.length ? TRIVIA[s.qs[s.i]!]! : null;
    const reveal = s.phase === 'reveal';
    return {
      i: s.i,
      total: s.qs.length,
      phase: s.phase,
      cat: q ? q.cat : s.cat,
      q: q?.q ?? null,
      options: q?.options ?? [],
      correct: reveal && q ? q.a : null,
      mine: s.answers[seat]?.k ?? null,
      answered: s.answers.map((a) => !!a),
      lastRight: reveal ? (s.history.at(-1)?.right ?? null) : null,
      picks: reveal ? s.answers.map((a) => a?.k ?? null) : null,
      ends: s.ends,
      scores: s.scores,
      out: s.out,
    };
  },
  scores: (s) => s.scores,
  outcome: (s) => (s.phase === 'over' ? scored(s.scores, 'quiz finished') : null),
  scene(v, seat, ctx) {
    if (v.phase === 'over') return { status: 'Quiz finished' };
    const reveal = v.phase === 'reveal';
    return {
      promptLabel: `Question ${v.i + 1} of ${v.total} · ${TRIVIA_CATEGORY_NAMES[v.cat as TriviaCategory] ?? 'Mixed'}`,
      prompt: v.q,
      status: reveal
        ? v.mine === v.correct
          ? 'Right!'
          : `Answer: ${v.options[v.correct]}`
        : v.mine !== null
          ? 'Locked in. Waiting for the others…'
          : 'Pick an answer: quicker answers score more',
      statusTone: reveal ? (v.mine === v.correct ? 'good' : 'bad') : 'info',
      deadline: v.ends,
      stats: (v.scores as number[]).map((sc, k) => ({
        label: `${v.answered[k] && !reveal ? '✅ ' : ''}${ctx.names[k]}`,
        value: String(sc),
        color: SCENE.seats[k % 8],
      })),
      buttons: (v.options as string[]).map((o, i) => ({
        label: o,
        action: { answer: i },
        disabled: reveal || v.mine !== null,
        selected: v.mine === i,
        tone: reveal ? (i === v.correct ? 'good' : i === v.mine ? 'bad' : 'plain') : undefined,
        hint:
          reveal && v.picks
            ? (v.picks as (number | null)[])
                .map((p, k) => (p === i ? ctx.names[k] : null))
                .filter(Boolean)
                .join(', ')
            : undefined,
      })),
      buttonLayout: 'grid',
      keys: { '1': { answer: 0 }, '2': { answer: 1 }, '3': { answer: 2 }, '4': { answer: 3 } },
      controls:
        reveal && seat === 0
          ? [{ label: 'Next question', action: { next: true }, tone: 'primary' }]
          : [],
    };
  },
};

// ---------------------------------------------------------------- Scramble battle

export const SCRAMBLE_ROUND_MS = 30_000;
export interface ScrambleRoomState {
  words: string[];
  shown: string[];
  i: number;
  phase: 'play' | 'reveal' | 'over';
  ends: number;
  solved: number[];
  scores: number[];
  out: number[];
}
function scrambleNext(s: ScrambleRoomState, now: number) {
  s.i += 1;
  s.solved = [];
  if (s.i >= s.words.length) s.phase = 'over';
  else {
    s.phase = 'play';
    s.ends = now + SCRAMBLE_ROUND_MS;
  }
}
const scramblebattle: RoomRules<ScrambleRoomState> = {
  setup(seats, rand, opts) {
    const words = scrambleWords(
      Math.floor(rand() * 2 ** 31),
      ((opts?.settings?.difficulty ?? opts?.settings?.solo) as 'easy') ?? 'medium',
      8,
    );
    return {
      words,
      shown: words.map((w) => scrambleWord(w, rand)),
      i: 0,
      phase: 'play',
      ends: (opts?.now ?? Date.now()) + SCRAMBLE_ROUND_MS,
      solved: [],
      scores: Array(seats).fill(0),
      out: [],
    };
  },
  toMove: (s) =>
    s.phase === 'play'
      ? s.scores.map((_, k) => k).filter((k) => !s.solved.includes(k) && !s.out.includes(k))
      : [],
  play(s, seat, move: { answer?: string; at?: number }) {
    if (s.phase !== 'play') fail('Wait for the next word');
    if (s.solved.includes(seat)) fail('You solved this one');
    const guess = letters(cleanText(move?.answer, 20, 'the word'));
    if (guess !== s.words[s.i]) fail(`${guess} isn’t it`);
    const n = clone(s);
    n.scores[seat]! += n.solved.length === 0 ? 150 : 100;
    n.solved.push(seat);
    if (n.scores.every((_, k) => n.solved.includes(k) || n.out.includes(k))) {
      n.phase = 'reveal';
      n.ends = atOf(move) + 3000;
    }
    return n;
  },
  deadline: (s) => (s.phase === 'over' ? null : s.ends),
  tick(s, now) {
    if (now < s.ends || s.phase === 'over') return s;
    const n = clone(s);
    if (n.phase === 'play') {
      n.phase = 'reveal';
      n.ends = now + 3000;
    } else scrambleNext(n, now);
    return n;
  },
  drop(s, seat) {
    const n = clone(s);
    n.out.push(seat);
    return n;
  },
  view: (s) => ({
    i: s.i,
    total: s.words.length,
    phase: s.phase,
    shown: s.shown[s.i] ?? '',
    word: s.phase === 'reveal' ? s.words[s.i] : null,
    ends: s.ends,
    solved: s.solved,
    scores: s.scores,
  }),
  scores: (s) => s.scores,
  outcome: (s) => (s.phase === 'over' ? scored(s.scores, 'all words done') : null),
  scene(v, seat, ctx) {
    if (v.phase === 'over') return { status: 'Finished' };
    const mine = v.solved.includes(seat);
    return {
      promptLabel: `Word ${v.i + 1} of ${v.total}`,
      prompt: v.word ?? (v.shown as string).split('').join(' '),
      status:
        v.phase === 'reveal'
          ? `The word was ${v.word}`
          : mine
            ? 'Solved! Waiting for the others'
            : 'Unscramble it first for 150 points',
      statusTone: mine || v.phase === 'reveal' ? 'good' : 'info',
      deadline: v.ends,
      stats: (v.scores as number[]).map((sc, k) => ({
        label: `${v.solved.includes(k) ? '✅ ' : ''}${ctx.names[k]}`,
        value: String(sc),
        color: SCENE.seats[k % 8],
      })),
      input:
        v.phase === 'play' && !mine
          ? { placeholder: 'Your answer', key: 'answer', maxLength: 20, submitLabel: 'Go' }
          : undefined,
    };
  },
};

// ---------------------------------------------------------------- Two truths and a lie

export const TRUTHS_WRITE_MS = 180_000;
export const TRUTHS_VOTE_MS = 45_000;
export interface TruthsState {
  phase: 'write' | 'vote' | 'reveal' | 'over';
  sets: ({ items: string[]; lie: number } | null)[];
  order: number[];
  turn: number;
  votes: (number | null)[];
  ends: number;
  scores: number[];
  out: number[];
}
function truthsStartVoting(s: TruthsState, now: number) {
  s.order = s.order.filter((k) => s.sets[k] && !s.out.includes(k));
  s.turn = 0;
  if (!s.order.length) {
    s.phase = 'over';
    return;
  }
  s.phase = 'vote';
  s.votes = s.scores.map(() => null);
  s.ends = now + TRUTHS_VOTE_MS;
}
const truthsVoters = (s: TruthsState) =>
  s.scores.map((_, k) => k).filter((k) => k !== s.order[s.turn] && !s.out.includes(k));
function truthsReveal(s: TruthsState, now: number) {
  const author = s.order[s.turn]!;
  const lie = s.sets[author]!.lie;
  for (const k of truthsVoters(s)) {
    if (s.votes[k] === lie) s.scores[k]! += 100;
    else s.scores[author]! += 50;
  }
  s.phase = 'reveal';
  s.ends = now + 6000;
}
const truths: RoomRules<TruthsState> = {
  setup(seats, rand, opts) {
    return {
      phase: 'write',
      sets: Array(seats).fill(null),
      order: shuffle(
        Array.from({ length: seats }, (_, k) => k),
        rand,
      ),
      turn: 0,
      votes: Array(seats).fill(null),
      ends: (opts?.now ?? Date.now()) + TRUTHS_WRITE_MS,
      scores: Array(seats).fill(0),
      out: [],
    };
  },
  toMove: (s) =>
    s.phase === 'write'
      ? s.sets.map((x, k) => (x || s.out.includes(k) ? -1 : k)).filter((k) => k >= 0)
      : s.phase === 'vote'
        ? truthsVoters(s).filter((k) => s.votes[k] === null)
        : [],
  play(s, seat, move: { statements?: string[]; pick?: number; vote?: number; at?: number }) {
    const n = clone(s);
    const now = atOf(move);
    if (n.phase === 'write') {
      if (n.sets[seat]) fail('You already sent yours');
      const items = Array.isArray(move?.statements)
        ? move.statements.map((x) => cleanText(x, 140, 'three statements'))
        : [];
      if (items.length !== 3) fail('Write three statements');
      const lie = isInt(move?.pick, 0, 2) ? move.pick : fail('Mark which one is the lie');
      n.sets[seat] = { items, lie };
      if (n.scores.every((_, k) => n.sets[k] || n.out.includes(k))) truthsStartVoting(n, now);
      return n;
    }
    if (n.phase !== 'vote') fail('Wait for the next round');
    if (n.order[n.turn] === seat) fail('Everyone else is guessing yours');
    if (n.votes[seat] !== null) fail('You already voted');
    n.votes[seat] = isInt(move?.vote, 0, 2) ? move.vote : fail('Pick the lie');
    if (truthsVoters(n).every((k) => n.votes[k] !== null)) truthsReveal(n, now);
    return n;
  },
  deadline: (s) => (s.phase === 'over' ? null : s.ends),
  tick(s, now) {
    if (now < s.ends || s.phase === 'over') return s;
    const n = clone(s);
    if (n.phase === 'write') truthsStartVoting(n, now);
    else if (n.phase === 'vote') truthsReveal(n, now);
    else {
      n.turn += 1;
      if (n.turn >= n.order.length) n.phase = 'over';
      else {
        n.phase = 'vote';
        n.votes = n.scores.map(() => null);
        n.ends = now + TRUTHS_VOTE_MS;
      }
    }
    return n;
  },
  drop(s, seat) {
    const n = clone(s);
    n.out.push(seat);
    return n;
  },
  view(s, seat = 0) {
    const author = s.phase === 'vote' || s.phase === 'reveal' ? s.order[s.turn]! : null;
    const set = author !== null ? s.sets[author]! : null;
    return {
      phase: s.phase,
      written: s.sets.map((x) => !!x),
      mineSent: !!s.sets[seat],
      author,
      items: set?.items ?? null,
      lie: s.phase === 'reveal' || author === seat ? (set?.lie ?? null) : null,
      myVote: s.votes[seat],
      votes: s.phase === 'reveal' ? s.votes : s.votes.map((v) => v !== null),
      round: s.turn,
      rounds: s.order.length,
      ends: s.ends,
      scores: s.scores,
    };
  },
  scores: (s) => s.scores,
  outcome: (s) => (s.phase === 'over' ? scored(s.scores, 'every lie found') : null),
  scene(v, seat, ctx) {
    if (v.phase === 'write')
      return {
        prompt: 'Write two true things about you and one lie',
        status: v.mineSent
          ? 'Sent! Waiting for the others…'
          : 'Mark which one is the lie. Nobody else sees that',
        deadline: v.ends,
        stats: (v.written as boolean[]).map((w, k) => ({
          label: ctx.names[k] ?? '',
          value: w ? '✅ ready' : '✍️ writing',
        })),
        input: v.mineSent
          ? undefined
          : {
              placeholder: 'Statement',
              key: 'statements',
              maxLength: 140,
              count: 3,
              labels: ['Statement 1', 'Statement 2', 'Statement 3'],
              pickLabel: 'This one is the lie',
              submitLabel: 'Send',
            },
      };
    const mine = v.author === seat;
    const reveal = v.phase === 'reveal';
    return {
      promptLabel: `Round ${v.round + 1} of ${v.rounds}`,
      prompt: `${mine ? 'Your' : `${ctx.names[v.author]}’s`} statements: which is the lie?`,
      status: mine
        ? 'Everyone is guessing yours'
        : reveal
          ? v.myVote === v.lie
            ? 'You spotted the lie!'
            : 'Fooled you!'
          : v.myVote !== null
            ? 'Vote in. Waiting…'
            : 'Tap the one you think is the lie',
      statusTone: reveal ? (v.myVote === v.lie || mine ? 'good' : 'bad') : 'info',
      deadline: v.ends,
      stats: (v.scores as number[]).map((sc, k) => ({
        label: ctx.names[k] ?? '',
        value: String(sc),
        color: SCENE.seats[k % 8],
      })),
      buttons: (v.items as string[]).map((t, i) => ({
        label: t,
        action: { vote: i },
        disabled: mine || reveal || v.myVote !== null,
        selected: v.myVote === i,
        tone: reveal || mine ? (i === v.lie ? 'bad' : 'good') : undefined,
        hint: reveal
          ? (i === v.lie ? '🤥 The lie' : '✔️ True') +
            ((v.votes as (number | null)[]).some((x) => x === i)
              ? ` · ${(v.votes as (number | null)[])
                  .map((x, k) => (x === i ? ctx.names[k] : null))
                  .filter(Boolean)
                  .join(', ')}`
              : '')
          : mine
            ? i === v.lie
              ? 'Your lie'
              : 'True'
            : undefined,
      })),
      buttonLayout: 'list',
    };
  },
};

// ---------------------------------------------------------------- Guess the colleague

export const WHO_WRITE_MS = 120_000;
export const WHO_VOTE_MS = 30_000;
export interface WhoState {
  prompt: string;
  phase: 'write' | 'vote' | 'reveal' | 'over';
  answers: (string | null)[];
  order: number[];
  turn: number;
  votes: (number | null)[];
  ends: number;
  scores: number[];
  out: number[];
}
const whoVoters = (s: WhoState) =>
  s.scores.map((_, k) => k).filter((k) => k !== s.order[s.turn] && !s.out.includes(k));
function whoReveal(s: WhoState, now: number) {
  const author = s.order[s.turn]!;
  for (const k of whoVoters(s)) {
    if (s.votes[k] === author) s.scores[k]! += 100;
    else if (s.votes[k] !== null) s.scores[author]! += 30;
  }
  s.phase = 'reveal';
  s.ends = now + 5000;
}
function whoStart(s: WhoState, now: number) {
  s.order = s.order.filter((k) => s.answers[k] && !s.out.includes(k));
  s.turn = 0;
  if (s.order.length < 2) {
    s.phase = 'over';
    return;
  }
  s.phase = 'vote';
  s.votes = s.scores.map(() => null);
  s.ends = now + WHO_VOTE_MS;
}
const guesswho: RoomRules<WhoState> = {
  setup(seats, rand, opts) {
    const fixed =
      typeof opts?.settings?.prompt === 'string' && COLLEAGUE_PROMPTS.includes(opts.settings.prompt)
        ? (opts.settings.prompt as string)
        : null;
    return {
      prompt: fixed ?? COLLEAGUE_PROMPTS[Math.floor(rand() * COLLEAGUE_PROMPTS.length)]!,
      phase: 'write',
      answers: Array(seats).fill(null),
      order: shuffle(
        Array.from({ length: seats }, (_, k) => k),
        rand,
      ),
      turn: 0,
      votes: Array(seats).fill(null),
      ends: (opts?.now ?? Date.now()) + WHO_WRITE_MS,
      scores: Array(seats).fill(0),
      out: [],
    };
  },
  toMove: (s) =>
    s.phase === 'write'
      ? s.answers.map((a, k) => (a || s.out.includes(k) ? -1 : k)).filter((k) => k >= 0)
      : s.phase === 'vote'
        ? whoVoters(s).filter((k) => s.votes[k] === null)
        : [],
  play(s, seat, move: { answer?: string; vote?: number; at?: number }) {
    const n = clone(s);
    const now = atOf(move);
    if (n.phase === 'write') {
      if (n.answers[seat]) fail('You already answered');
      n.answers[seat] = cleanText(move?.answer, 160, 'your answer');
      if (n.scores.every((_, k) => n.answers[k] || n.out.includes(k))) whoStart(n, now);
      return n;
    }
    if (n.phase !== 'vote') fail('Wait for the next round');
    if (n.order[n.turn] === seat) fail('This one is yours: sit tight');
    if (n.votes[seat] !== null) fail('You already voted');
    const v = isInt(move?.vote, 0, n.scores.length - 1) ? move.vote : fail('Pick someone');
    if (v === seat) fail('Pick someone else');
    n.votes[seat] = v;
    if (whoVoters(n).every((k) => n.votes[k] !== null)) whoReveal(n, now);
    return n;
  },
  deadline: (s) => (s.phase === 'over' ? null : s.ends),
  tick(s, now) {
    if (now < s.ends || s.phase === 'over') return s;
    const n = clone(s);
    if (n.phase === 'write') whoStart(n, now);
    else if (n.phase === 'vote') whoReveal(n, now);
    else {
      n.turn += 1;
      if (n.turn >= n.order.length) n.phase = 'over';
      else {
        n.phase = 'vote';
        n.votes = n.scores.map(() => null);
        n.ends = now + WHO_VOTE_MS;
      }
    }
    return n;
  },
  drop(s, seat) {
    const n = clone(s);
    n.out.push(seat);
    return n;
  },
  view(s, seat = 0) {
    const author = s.phase === 'vote' || s.phase === 'reveal' ? s.order[s.turn]! : null;
    return {
      prompt: s.prompt,
      phase: s.phase,
      written: s.answers.map((a) => !!a),
      mineSent: !!s.answers[seat],
      answer: author !== null ? s.answers[author] : null,
      author: s.phase === 'reveal' || author === seat ? author : null,
      mine: author === seat,
      myVote: s.votes[seat],
      votes: s.phase === 'reveal' ? s.votes : s.votes.map((v) => v !== null),
      round: s.turn,
      rounds: s.order.length,
      ends: s.ends,
      scores: s.scores,
      out: s.out,
    };
  },
  scores: (s) => s.scores,
  outcome: (s) => (s.phase === 'over' ? scored(s.scores, 'every answer guessed') : null),
  scene(v, seat, ctx) {
    if (v.phase === 'write')
      return {
        promptLabel: 'Answer in a sentence. Only players in this game see it',
        prompt: v.prompt,
        status: v.mineSent ? 'Sent! Waiting for the others…' : 'Others will guess it was you',
        deadline: v.ends,
        stats: (v.written as boolean[]).map((w, k) => ({
          label: ctx.names[k] ?? '',
          value: w ? '✅ ready' : '✍️ writing',
        })),
        input: v.mineSent
          ? undefined
          : {
              placeholder: 'Your answer',
              key: 'answer',
              maxLength: 160,
              multiline: true,
              submitLabel: 'Send',
            },
      };
    const reveal = v.phase === 'reveal';
    return {
      promptLabel: `${v.prompt} · ${v.round + 1} of ${v.rounds}`,
      prompt: `“${v.answer}”`,
      status: v.mine
        ? 'This one is yours. Stay mysterious!'
        : reveal
          ? `It was ${ctx.names[v.author]}`
          : v.myVote !== null
            ? 'Vote in. Waiting…'
            : 'Who wrote this?',
      statusTone: reveal ? (v.myVote === v.author ? 'good' : 'bad') : 'info',
      deadline: v.ends,
      stats: (v.scores as number[]).map((sc, k) => ({
        label: ctx.names[k] ?? '',
        value: String(sc),
        color: SCENE.seats[k % 8],
      })),
      buttons: ctx.names.map((name, k) => ({
        label: name,
        action: { vote: k },
        disabled: k === seat || v.mine || reveal || v.myVote !== null || v.out.includes(k),
        selected: v.myVote === k,
        tone: reveal ? (k === v.author ? 'good' : v.myVote === k ? 'bad' : 'plain') : undefined,
      })),
      buttonLayout: 'grid',
    };
  },
};

// ---------------------------------------------------------------- This or that

export const TOT_ROUNDS = 8;
export const TOT_VOTE_MS = 20_000;
export interface TotState {
  prompts: number[];
  i: number;
  phase: 'vote' | 'reveal' | 'over';
  votes: (0 | 1 | null)[];
  history: { a: number; b: number }[];
  ends: number;
  scores: number[];
  out: number[];
}
function totReveal(s: TotState, now: number) {
  const a = s.votes.filter((v) => v === 0).length;
  const b = s.votes.filter((v) => v === 1).length;
  s.votes.forEach((v, k) => {
    if (v === null) return;
    if (a === b) s.scores[k]! += 50;
    else if ((v === 0 && a > b) || (v === 1 && b > a)) s.scores[k]! += 100;
  });
  s.history.push({ a, b });
  s.phase = 'reveal';
  s.ends = now + 4000;
}
const thisorthat: RoomRules<TotState> = {
  setup(seats, rand, opts) {
    return {
      prompts: shuffle(
        THIS_OR_THAT.map((_, i) => i),
        rand,
      ).slice(0, TOT_ROUNDS),
      i: 0,
      phase: 'vote',
      votes: Array(seats).fill(null),
      history: [],
      ends: (opts?.now ?? Date.now()) + TOT_VOTE_MS,
      scores: Array(seats).fill(0),
      out: [],
    };
  },
  toMove: (s) =>
    s.phase === 'vote'
      ? s.votes.map((v, k) => (v === null && !s.out.includes(k) ? k : -1)).filter((k) => k >= 0)
      : [],
  play(s, seat, move: { pick?: number; at?: number }) {
    if (s.phase !== 'vote') fail('Wait for the next one');
    if (s.votes[seat] !== null) fail('You already picked');
    const n = clone(s);
    n.votes[seat] = isInt(move?.pick, 0, 1) ? (move.pick as 0 | 1) : fail('Pick one');
    if (n.votes.every((v, k) => v !== null || n.out.includes(k))) totReveal(n, atOf(move));
    return n;
  },
  deadline: (s) => (s.phase === 'over' ? null : s.ends),
  tick(s, now) {
    if (now < s.ends || s.phase === 'over') return s;
    const n = clone(s);
    if (n.phase === 'vote') totReveal(n, now);
    else {
      n.i += 1;
      if (n.i >= n.prompts.length) n.phase = 'over';
      else {
        n.phase = 'vote';
        n.votes = n.votes.map(() => null);
        n.ends = now + TOT_VOTE_MS;
      }
    }
    return n;
  },
  drop(s, seat) {
    const n = clone(s);
    n.out.push(seat);
    return n;
  },
  view: (s, seat = 0) => ({
    i: s.i,
    total: s.prompts.length,
    phase: s.phase,
    pair: s.i < s.prompts.length ? THIS_OR_THAT[s.prompts[s.i]!] : null,
    mine: s.votes[seat],
    voted: s.votes.map((v) => v !== null),
    split: s.phase === 'reveal' ? s.history.at(-1) : null,
    votes: s.phase === 'reveal' ? s.votes : null,
    ends: s.ends,
    scores: s.scores,
  }),
  scores: (s) => s.scores,
  outcome: (s) => (s.phase === 'over' ? scored(s.scores, 'all picked') : null),
  scene(v, seat, ctx) {
    if (!v.pair) return { status: 'All done' };
    const reveal = v.phase === 'reveal';
    const total = reveal ? v.split.a + v.split.b || 1 : 1;
    return {
      promptLabel: `${v.i + 1} of ${v.total} · Pick one. Match the majority to score`,
      prompt: `${v.pair[0]}  or  ${v.pair[1]}?`,
      status: reveal
        ? 'Here’s how the room split'
        : v.mine !== null
          ? 'Picked! Waiting for the others'
          : 'Quick, pick one',
      deadline: v.ends,
      stats: (v.scores as number[]).map((sc, k) => ({
        label: `${v.voted[k] && !reveal ? '✅ ' : ''}${ctx.names[k]}`,
        value: String(sc),
        color: SCENE.seats[k % 8],
      })),
      buttons: [0, 1].map((i) => ({
        label: v.pair[i],
        action: { pick: i },
        disabled: reveal || v.mine !== null,
        selected: v.mine === i,
        hint: reveal
          ? `${Math.round(((i === 0 ? v.split.a : v.split.b) / total) * 100)}% · ${
              (v.votes as (number | null)[])
                .map((x, k) => (x === i ? ctx.names[k] : null))
                .filter(Boolean)
                .join(', ') || 'nobody'
            }`
          : undefined,
      })),
      buttonLayout: 'grid',
    };
  },
};

// ---------------------------------------------------------------- Team Sudoku (everyone together)

export interface TeamSudokuState {
  puzzle: number[];
  solution: number[];
  grid: number[];
  by: (number | null)[];
  mistakes: number;
  maxMistakes: number;
  scores: number[];
  started: number;
  finishedAt: number | null;
}
export const TEAM_SUDOKU_MISTAKES = 8;
const teamsudoku: RoomRules<TeamSudokuState> = {
  setup(seats, rand, opts) {
    const diff = opts?.settings?.difficulty ?? opts?.settings?.solo;
    const [puzzle, solution] = makeSudoku(
      Math.floor(rand() * 2 ** 31),
      DIFFICULTIES.find((d) => d === diff) ?? 'medium',
    );
    return {
      puzzle,
      solution,
      grid: [...puzzle],
      by: puzzle.map(() => null),
      mistakes: 0,
      maxMistakes: TEAM_SUDOKU_MISTAKES,
      scores: Array(seats).fill(0),
      started: opts?.now ?? Date.now(),
      finishedAt: null,
    };
  },
  toMove: (s) => (teamsudoku.outcome(s) ? [] : s.scores.map((_, k) => k)),
  play(s, seat, move: { cell?: number; num?: number; at?: number }) {
    const i = isInt(move?.cell, 0, 80) ? move.cell : fail('Pick a square first');
    const v = isInt(move?.num, 1, 9) ? move.num : fail('Pick a number');
    if (s.grid[i] !== 0) fail('Someone already filled that square');
    const n = clone(s);
    if (n.solution[i] === v) {
      n.grid[i] = v;
      n.by[i] = seat;
      n.scores[seat]! += 10;
    } else n.mistakes += 1;
    if (n.grid.every((x, k) => x === n.solution[k])) n.finishedAt = atOf(move);
    return n;
  },
  view: (s) => ({
    puzzle: s.puzzle,
    grid: s.grid,
    by: s.by,
    mistakes: s.mistakes,
    maxMistakes: s.maxMistakes,
    scores: s.scores,
    started: s.started,
    finishedAt: s.finishedAt,
  }),
  scores: (s) => s.scores,
  outcome(s) {
    if (s.finishedAt) {
      const mins = Math.max(1, Math.round((s.finishedAt - s.started) / 60000));
      return {
        winners: s.scores.map((_, k) => k),
        draw: false,
        scores: s.scores,
        reason: `solved together in ${mins} min`,
      };
    }
    if (s.mistakes >= s.maxMistakes)
      return { winners: [], draw: false, scores: s.scores, reason: 'too many mistakes' };
    return null;
  },
  scene(v, seat, ctx) {
    const sel = typeof ctx.local.sel === 'number' ? (ctx.local.sel as number) : null;
    const cells = sudokuGrid({ puzzle: v.puzzle, grid: v.grid, sel }, (i) =>
      v.by[i] !== null ? SCENE.seats[(v.by[i] as number) % 8] : undefined,
    ).map((c, i) => ({ ...c, action: { __local: { sel: i } } }));
    const counts = Array(10).fill(0);
    for (const x of v.grid as number[]) counts[x]++;
    return {
      status: sel === null ? 'Solve it together: tap a square, then a number' : 'Pick a number',
      stats: [
        {
          label: 'Mistakes (team)',
          value: `${v.mistakes}/${v.maxMistakes}`,
          color: v.mistakes ? SCENE.bad : undefined,
        },
        ...(v.scores as number[]).map((sc, k) => ({
          label: ctx.names[k] ?? '',
          value: `${sc / 10} filled`,
          color: SCENE.seats[k % 8],
        })),
      ],
      grids: [{ cols: 9, rows: 9, cells, gap: 0, bg: '#94A3B8', fontScale: 0.55 }],
      buttons: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => ({
        label: String(k),
        action: sel === null ? { __local: {} } : { cell: sel, num: k },
        disabled: sel === null || counts[k] >= 9 || v.grid[sel] !== 0,
      })),
      buttonLayout: 'row',
    };
  },
};

export const PARTY_RULES = {
  fleet,
  ludo,
  dominoes,
  wordchain,
  sketch,
  trivia,
  scramblebattle,
  truths,
  guesswho,
  thisorthat,
  teamsudoku,
} satisfies Record<string, RoomRules>;
export type PartyKind = keyof typeof PARTY_RULES;
