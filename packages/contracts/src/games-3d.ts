/**
 * The three 3D (WebGL) games of the Games hub (docs/games-3d.md): Neon Rush 3D, Color Clash 3D
 * and Mind Matrix 3D. The web and desktop apps draw them with Three.js; everything that decides
 * the score lives here as pure, deterministic rules so the server can replay a run once at the
 * end (same contract as every other solo game: create / apply / status / scene).
 *
 * Determinism matters more than usual because Neon Rush is a real-time game: its simulation runs
 * in fixed 20 ms steps using whole numbers only (centimetres, ticks), so a browser and the server
 * always reach exactly the same result from the same seed and input log. No Math.sin, no floats
 * that could round differently between engines.
 *
 * Arena (`ARENA_RULES.arena`) is the multiplayer room for all three: everyone plays the same
 * course or puzzle set at the same time, each run is replayed and checked on the server, and the
 * best score wins. A room never holds a run's log, only the checked score.
 */
import { GameMoveError, seededRandom, topSeats, type GameOutcome } from './games-rules.js';
import { SCENE, type Scene } from './games-scene.js';
import {
  byLevel,
  clone,
  difficultyRank,
  isInt,
  tOf,
  type Difficulty,
  type SoloRules,
  type SoloStatus,
} from './games-solo.js';
import type { RoomRules } from './games-party.js';
import { CANVAS_RULES } from './games-canvas.js';

const fail = (msg: string): never => {
  throw new GameMoveError(msg);
};
/** A whole-number hash of a few numbers (FNV-1a + murmur finish). */
function mix(...xs: number[]): number {
  let h = 2166136261;
  for (const x of xs) {
    h ^= x >>> 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995);
    h ^= h >>> 15;
  }
  return h >>> 0;
}
const DIFF_SET = new Set(['beginner', 'easy', 'medium', 'hard', 'expert', 'impossible']);
const asDifficulty = (d: unknown): Difficulty =>
  typeof d === 'string' && DIFF_SET.has(d) ? (d as Difficulty) : 'medium';

/** The 3D games, by hub id. */
export const WEBGL_GAMES = ['neonrush', 'colorclash', 'mindmatrix'] as const;
export type WebglGameId = (typeof WEBGL_GAMES)[number];
export const isWebglGame = (id: string): id is WebglGameId =>
  (WEBGL_GAMES as readonly string[]).includes(id);

// =============================================================== Neon Rush 3D

/** Simulation step (ms). Inputs act on the step their time falls in. */
export const NR_STEP = 20;
export const NR_LANES = 3;
/** Distance between rows of obstacles (cm). */
export const NR_ROW = 1400;
/** Rows per zone. */
export const NR_ROWS_PER_SEG = 30;
export const NR_SEG_LEN = NR_ROW * NR_ROWS_PER_SEG;
/** How long a jump keeps you in the air (steps): 0.64 s. */
export const NR_JUMP = 32;
/** After a shield takes a hit you can't be hit again for this long (steps). */
export const NR_SAFE = 60;

export interface NrZone {
  id: string;
  title: string;
  bonus: boolean;
  /** Colours for the renderer: track glow, sky, fog. */
  look: { glow: string; edge: string; sky: string; fog: string };
}
export const NR_ZONES: NrZone[] = [
  {
    id: 'city',
    title: 'Neon City',
    bonus: false,
    look: { glow: '#22D3EE', edge: '#E879F9', sky: '#0B1026', fog: '#140A2E' },
  },
  {
    id: 'dunes',
    title: 'Synth Dunes',
    bonus: false,
    look: { glow: '#F472B6', edge: '#FB923C', sky: '#1F0B2E', fog: '#3B0D3A' },
  },
  {
    id: 'bonus1',
    title: 'Bonus round',
    bonus: true,
    look: { glow: '#FACC15', edge: '#FDE68A', sky: '#1A1405', fog: '#2A1F05' },
  },
  {
    id: 'tunnel',
    title: 'Hyper Tunnel',
    bonus: false,
    look: { glow: '#A3E635', edge: '#22D3EE', sky: '#03140F', fog: '#06261B' },
  },
  {
    id: 'aurora',
    title: 'Aurora Bridge',
    bonus: false,
    look: { glow: '#818CF8', edge: '#34D399', sky: '#050B24', fog: '#0B1A3A' },
  },
  {
    id: 'bonus2',
    title: 'Bonus round',
    bonus: true,
    look: { glow: '#FACC15', edge: '#F472B6', sky: '#1A1405', fog: '#2A1F05' },
  },
  {
    id: 'core',
    title: 'The Core',
    bonus: false,
    look: { glow: '#F43F5E', edge: '#FBBF24', sky: '#1A0505', fog: '#2E0909' },
  },
];
export const NR_FINISH = NR_SEG_LEN * NR_ZONES.length;

export type NrKind = 'empty' | 'wall' | 'hurdle' | 'slider' | 'laser';
export type NrPickup = 'orb' | 'high' | 'shield' | 'x2' | null;
export interface NrRow {
  r: number;
  /** Where the row is (cm from the start). */
  z: number;
  zone: number;
  kind: NrKind;
  /** wall / hurdle: blocked lanes (bit per lane). */
  mask: number;
  /** slider: steps per lane move and offset; laser: steps per pattern and offset. */
  period: number;
  phase: number;
  /** laser: the lit-lane patterns it cycles through. */
  patterns: number[];
  pickup: NrPickup;
  pickupLane: number;
}

const NR_SPEED = [28, 32, 36, 41, 46, 52];
/** Speed (cm per step) in a zone. Bonus rounds go 20% faster. */
export function nrSpeed(difficulty: Difficulty, zone: number): number {
  const v = NR_SPEED[difficultyRank(difficulty)]! + 2 * Math.min(zone, NR_ZONES.length - 1);
  return NR_ZONES[zone]?.bonus ? v + Math.floor(v / 5) : v;
}
/** Where a sliding block is (lane) at a step. */
export const nrSliderLane = (row: NrRow, tick: number): number =>
  [0, 1, 2, 1][Math.floor((tick + row.phase) / row.period) % 4]!;
/** Lit lanes of a laser gate at a step (bit per lane). */
export const nrLaserMask = (row: NrRow, tick: number): number =>
  row.patterns[Math.floor((tick + row.phase) / row.period) % row.patterns.length]!;

/** The kind a row would have on its own (before spacing rules). */
function nrBaseKind(seed: number, d: Difficulty, r: number): NrKind {
  const z = r * NR_ROW;
  const zone = Math.floor(z / NR_SEG_LEN);
  const inZone = r - zone * NR_ROWS_PER_SEG;
  if (r < 4 || zone >= NR_ZONES.length || inZone < 2 || NR_ZONES[zone]!.bonus) return 'empty';
  const lvl = difficultyRank(d);
  const h = mix(seed, r, 1);
  // Chance (in 1000ths) that a row has an obstacle: more on harder levels and later zones.
  const density = [330, 420, 520, 610, 690, 780][lvl]! + 25 * zone;
  if (h % 1000 >= density) return 'empty';
  const id = NR_ZONES[zone]!.id;
  const sliders = lvl >= 2 || zone >= 3;
  const lasers = lvl >= 3 || (lvl >= 1 && zone >= 3) || lvl === 5;
  // Theme weights: wall, hurdle, slider, laser.
  const w: Record<string, [number, number, number, number]> = {
    city: [5, 2, 1, 1],
    dunes: [2, 5, 1, 1],
    tunnel: [2, 1, 3, 4],
    aurora: [3, 3, 3, 2],
    core: [3, 3, 3, 3],
  };
  const [a, b, c, e] = w[id] ?? [3, 3, 3, 3];
  const ws = [a, b, sliders ? c : 0, lasers ? e : 0];
  const total = ws.reduce((x, y) => x + y, 0);
  let pick = (h >>> 10) % total;
  const kinds: NrKind[] = ['wall', 'hurdle', 'slider', 'laser'];
  for (let i = 0; i < 4; i++) {
    if (pick < ws[i]!) return kinds[i]!;
    pick -= ws[i]!;
  }
  return 'wall';
}

/** One row of the course: fully decided by the seed, so nothing about the course is stored. */
export function nrRow(seed: number, d: Difficulty, r: number): NrRow {
  const z = r * NR_ROW;
  const zone = Math.min(Math.floor(z / NR_SEG_LEN), NR_ZONES.length);
  const lvl = difficultyRank(d);
  const rand = seededRandom(mix(seed, r, 2));
  const row: NrRow = {
    r,
    z,
    zone,
    kind: 'empty',
    mask: 0,
    period: 1,
    phase: 0,
    patterns: [],
    pickup: null,
    pickupLane: 0,
  };
  if (zone >= NR_ZONES.length || r < 3) return row;
  if (NR_ZONES[zone]!.bonus) {
    // Bonus round: a snaking line of orbs, high ones to jump for, and a ×2 now and then.
    const inZone = r - zone * NR_ROWS_PER_SEG;
    if (inZone < 1) return row;
    row.pickup = inZone % 9 === 4 ? 'x2' : inZone % 3 === 0 ? 'high' : 'orb';
    row.pickupLane = [0, 1, 2, 1][Math.floor(inZone / 2) % 4]!;
    return row;
  }
  // A moving obstacle needs a calm row after it, so a sliding block or laser never makes the
  // next row impossible to reach.
  const prev = nrBaseKind(seed, d, r - 1);
  let kind = nrBaseKind(seed, d, r);
  if (prev === 'slider' || prev === 'laser') kind = 'empty';
  row.kind = kind;
  const lane = Math.floor(rand() * NR_LANES);
  if (kind === 'wall') {
    // One or two lanes blocked; there is always a way through.
    const two = rand() < [0.15, 0.3, 0.45, 0.6, 0.75, 1][lvl]!;
    row.mask = two ? 7 & ~(1 << lane) : 1 << lane;
  } else if (kind === 'hurdle') {
    const n = 1 + Math.floor(rand() * (lvl >= 3 ? 3 : 2));
    row.mask = n === 3 ? 7 : n === 2 ? 7 & ~(1 << lane) : 1 << lane;
  } else if (kind === 'slider') {
    row.period = byLevel(d, 34, 30, 26, 22, 18, 14);
    row.phase = Math.floor(rand() * row.period * 4);
  } else if (kind === 'laser') {
    // Medium and below: one lit lane moving across. Harder: two lit lanes, one gap.
    row.patterns = lvl >= 3 ? [6, 5, 3] : [1, 2, 4];
    if (rand() < 0.5) row.patterns.reverse();
    row.period = byLevel(d, 50, 44, 38, 32, 26, 20);
    row.phase = Math.floor(rand() * row.period * 3);
  }
  // Something to collect in a lane you can use.
  const free = [0, 1, 2].filter((k) => !((kind === 'wall' ? row.mask : 0) & (1 << k)));
  const roll = rand();
  const shieldChance = byLevel(d, 0.04, 0.03, 0.02, 0.015, 0.01, 0);
  if (roll < shieldChance) row.pickup = 'shield';
  else if (roll < shieldChance + 0.025) row.pickup = 'x2';
  else if (roll < 0.62) row.pickup = kind === 'hurdle' ? 'high' : 'orb';
  if (row.pickup) row.pickupLane = free[Math.floor(rand() * free.length)] ?? 1;
  return row;
}

export interface NeonRushState {
  game: 'neonrush';
  seed: number;
  difficulty: Difficulty;
  tick: number;
  /** Distance (cm). */
  d: number;
  lane: number;
  /** In the air until this step. */
  air: number;
  shield: number;
  /** Can't be hit until this step (just lost a shield). */
  safe: number;
  /** ×2 points until this step. */
  x2: number;
  pts: number;
  orbs: number;
  /** Orbs in a row without a hit (raises the multiplier). */
  streak: number;
  bestStreak: number;
  hits: number;
  zone: number;
  crashed: boolean;
  crashAt: number;
  finished: boolean;
  lastT: number;
  /** Recent events for the screen (pickups, hits, zones); the last few only. */
  ev: { k: 'orb' | 'high' | 'shield' | 'x2' | 'hit' | 'crash' | 'zone'; r: number; at: number }[];
  right: number;
  wrong: number;
}

const nrOver = (s: NeonRushState) => s.crashed || s.finished;
const nrEvent = (s: NeonRushState, k: NeonRushState['ev'][number]['k'], r: number) => {
  s.ev.push({ k, r, at: s.tick });
  if (s.ev.length > 12) s.ev.splice(0, s.ev.length - 12);
};
/** Combo multiplier from the orb streak: ×1 to ×5. */
export const nrMult = (streak: number) => Math.min(5, 1 + Math.floor(streak / 6));

function nrHit(s: NeonRushState, r: number) {
  if (s.safe > s.tick) return;
  s.streak = 0;
  if (s.shield > 0) {
    s.shield -= 1;
    s.hits += 1;
    s.safe = s.tick + NR_SAFE;
    nrEvent(s, 'hit', r);
    return;
  }
  s.crashed = true;
  s.crashAt = s.tick;
  nrEvent(s, 'crash', r);
}

function nrCross(s: NeonRushState, row: NrRow) {
  const air = s.air > s.tick;
  const bit = 1 << s.lane;
  let hit = false;
  if (row.kind === 'wall') hit = !!(row.mask & bit);
  else if (row.kind === 'hurdle') hit = !!(row.mask & bit) && !air;
  else if (row.kind === 'slider') hit = nrSliderLane(row, s.tick) === s.lane;
  else if (row.kind === 'laser') hit = !!(nrLaserMask(row, s.tick) & bit);
  if (row.kind !== 'empty') {
    if (hit) {
      s.wrong += 1;
      nrHit(s, row.r);
    } else s.right += 1;
  }
  if (s.crashed || !row.pickup || row.pickupLane !== s.lane) return;
  const p = row.pickup;
  if (p === 'high' ? !air : p === 'orb' ? air : false) return; // jumped over it / under it
  if (p === 'orb' || p === 'high') {
    s.streak += 1;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    s.orbs += 1;
    s.pts += (p === 'high' ? 25 : 10) * nrMult(s.streak) * (s.x2 > s.tick ? 2 : 1);
  } else if (p === 'shield') s.shield = Math.min(3, s.shield + 1);
  else if (p === 'x2') s.x2 = s.tick + 500;
  nrEvent(s, p, row.r);
}

/** One 20 ms step. Mutates `s` (callers pass a copy). */
function nrStep(s: NeonRushState) {
  const zoneBefore = Math.min(Math.floor(s.d / NR_SEG_LEN), NR_ZONES.length - 1);
  const prev = s.d;
  s.tick += 1;
  s.d += nrSpeed(s.difficulty, zoneBefore);
  const r = Math.floor(s.d / NR_ROW);
  if (r >= 1 && r * NR_ROW > prev) nrCross(s, nrRow(s.seed, s.difficulty, r));
  if (s.crashed) return;
  const zone = Math.floor(s.d / NR_SEG_LEN);
  if (zone > zoneBefore) {
    s.pts += NR_ZONES[zoneBefore]!.bonus ? 150 : 250;
    if (zone >= NR_ZONES.length) {
      s.finished = true;
      s.pts += 1000 + 200 * s.shield;
      s.zone = NR_ZONES.length - 1;
    } else {
      s.zone = zone;
      nrEvent(s, 'zone', r);
    }
  }
}

/** Runs the simulation on to the step that time `t` (ms) falls in, or until the run ends. */
export function nrAdvance(s: NeonRushState, t: number): NeonRushState {
  const target = Math.floor(t / NR_STEP);
  while (s.tick < target && !nrOver(s)) nrStep(s);
  return s;
}
/** The score shown and recorded: metres run plus points. */
export const nrScore = (s: NeonRushState) => Math.floor(s.d / 100) + s.pts;

const neonrush: SoloRules<NeonRushState> = {
  create(seed, difficulty) {
    return {
      game: 'neonrush',
      seed,
      difficulty,
      tick: 0,
      d: 0,
      lane: 1,
      air: 0,
      shield: byLevel(difficulty, 2, 1, 1, 0, 0, 0),
      safe: 0,
      x2: 0,
      pts: 0,
      orbs: 0,
      streak: 0,
      bestStreak: 0,
      hits: 0,
      zone: 0,
      crashed: false,
      crashAt: 0,
      finished: false,
      lastT: 0,
      ev: [],
      right: 0,
      wrong: 0,
    };
  },
  apply(s, a) {
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    if (nrOver(s)) fail('The run is over');
    const n = clone(s);
    n.lastT = t;
    nrAdvance(n, t);
    if (nrOver(n) || (a as { tick?: unknown })?.tick) return n;
    const move = (a as { move?: unknown })?.move;
    if (move === 'left') n.lane = Math.max(0, n.lane - 1);
    else if (move === 'right') n.lane = Math.min(NR_LANES - 1, n.lane + 1);
    else if (move === 'jump') {
      if (n.air <= n.tick) n.air = n.tick + NR_JUMP;
    } else fail('Steer left or right, or jump');
    return n;
  },
  status(s) {
    const score = nrScore(s);
    const m = Math.floor(s.d / 100);
    return {
      done: nrOver(s),
      won: s.finished,
      score,
      summary: s.finished
        ? `Cleared all ${NR_ZONES.length} zones · ${s.orbs} orbs`
        : s.crashed
          ? `Crashed in ${NR_ZONES[s.zone]!.title} after ${m} m`
          : `${NR_ZONES[s.zone]!.title} · ${m} m`,
    };
  },
  scene(s) {
    return {
      status: nrOver(s)
        ? s.finished
          ? 'Finish line!'
          : 'Crashed'
        : `Zone ${s.zone + 1} of ${NR_ZONES.length}: ${NR_ZONES[s.zone]!.title}`,
      stats: [
        { label: 'Score', value: String(nrScore(s)) },
        { label: 'Distance', value: `${Math.floor(s.d / 100)} m` },
        { label: 'Orbs', value: String(s.orbs) },
        { label: 'Shield', value: String(s.shield) },
      ],
    };
  },
};

// =============================================================== shared look for the puzzles

/**
 * Colours always come with a name and their own symbol, so no round depends on telling colours
 * apart (Kunal's brief: labels, symbols and patterns, not colour alone).
 */
export const CC_COLORS = [
  { id: 'red', name: 'Red', hex: '#EF4444', symbol: '●' },
  { id: 'blue', name: 'Blue', hex: '#3B82F6', symbol: '■' },
  { id: 'green', name: 'Green', hex: '#22C55E', symbol: '▲' },
  { id: 'yellow', name: 'Yellow', hex: '#FACC15', symbol: '★' },
  { id: 'purple', name: 'Purple', hex: '#A855F7', symbol: '◆' },
  { id: 'orange', name: 'Orange', hex: '#F97316', symbol: '✚' },
  { id: 'pink', name: 'Pink', hex: '#EC4899', symbol: '♥' },
  { id: 'teal', name: 'Teal', hex: '#14B8A6', symbol: '⬢' },
] as const;
export const CC_SHAPES = [
  { id: 'cube', name: 'Cube' },
  { id: 'sphere', name: 'Sphere' },
  { id: 'pyramid', name: 'Pyramid' },
  { id: 'torus', name: 'Ring' },
  { id: 'gem', name: 'Gem' },
  { id: 'cylinder', name: 'Drum' },
] as const;
export const CC_PATTERNS = [
  { id: 'solid', name: 'Plain' },
  { id: 'stripes', name: 'Stripes' },
  { id: 'dots', name: 'Dots' },
  { id: 'checks', name: 'Checks' },
] as const;
/** colour, shape, pattern indexes. */
export interface CcObj {
  c: number;
  s: number;
  p: number;
}
const ccKey = (o: CcObj) => `${o.c}.${o.s}.${o.p}`;
const ccSame = (a: CcObj, b: CcObj) => a.c === b.c && a.s === b.s && a.p === b.p;
/** "Red striped ring" for screen readers and the result line. */
export const ccName = (o: CcObj) =>
  `${CC_COLORS[o.c]!.name} ${CC_PATTERNS[o.p]!.id === 'solid' ? '' : `${CC_PATTERNS[o.p]!.name.toLowerCase()} `}${CC_SHAPES[o.s]!.name.toLowerCase()}`;

// =============================================================== Color Clash 3D

export type CcRoundType = 'match' | 'odd' | 'next' | 'mix';
export const CC_ATTRS = ['c', 's', 'p'] as const;
export const CC_ATTR_NAMES = { c: 'colour', s: 'shape', p: 'pattern' } as const;
export interface CcRound {
  type: CcRoundType;
  prompt: string;
  /** match: the object to find. */
  target: CcObj | null;
  /** next: the sequence so far. mix: [left, right]. */
  seq: CcObj[];
  options: CcObj[];
  answer: number;
  /** Time to answer (ms). */
  limit: number;
  /** Impossible: the target hides after this long (ms) and you answer from memory. */
  hideAfter: number | null;
  /** odd: which property differs. mix: which comes from the right. */
  attr: 'c' | 's' | 'p' | null;
}
export interface ColorClashState {
  game: 'colorclash';
  difficulty: Difficulty;
  rounds: CcRound[];
  i: number;
  /** When the current round started (ms of play). */
  at: number;
  lives: number;
  pts: number;
  streak: number;
  bestStreak: number;
  right: number;
  wrong: number;
  /** Per round: 1 right, 0 wrong pick, -1 ran out of time. */
  res: number[];
  /** The last answer, for the feedback burst: [round, picked]. */
  last: [number, number] | null;
  lastT: number;
}
/** A short pause between rounds for the feedback animation. */
export const CC_GAP = 900;
export const CC_ROUNDS_PER_LEVEL = 5;
const CC_MIN_MS = 180;

function ccRandObj(rand: () => number, nc: number): CcObj {
  return {
    c: Math.floor(rand() * nc),
    s: Math.floor(rand() * CC_SHAPES.length),
    p: Math.floor(rand() * CC_PATTERNS.length),
  };
}
const ccShuffle = <T>(xs: T[], rand: () => number) => {
  for (let i = xs.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [xs[i], xs[j]] = [xs[j]!, xs[i]!];
  }
  return xs;
};
/** Options: the answer plus distinct decoys made by `decoy()`. */
function ccOptions(
  answer: CcObj,
  n: number,
  rand: () => number,
  decoy: () => CcObj,
  bad: (o: CcObj) => boolean = (o) => ccSame(o, answer),
): { options: CcObj[]; answer: number } {
  const seen = new Set([ccKey(answer)]);
  const out = [answer];
  for (let tries = 0; out.length < n && tries < 500; tries++) {
    const o = decoy();
    if (seen.has(ccKey(o)) || bad(o)) continue;
    seen.add(ccKey(o));
    out.push(o);
  }
  ccShuffle(out, rand);
  return { options: out, answer: out.findIndex((o) => ccSame(o, answer)) };
}

function ccRound(type: CcRoundType, rand: () => number, d: Difficulty, level: number): CcRound {
  const n = byLevel(d, 3, 4, 5, 6, 8, 9);
  const nc = byLevel(d, 4, 5, 6, 7, 8, 8);
  const limit = Math.max(2600, byLevel(d, 9000, 8000, 7000, 6000, 5000, 4200) - level * 300);
  const hideAfter = d === 'impossible' && (type === 'match' || type === 'mix') ? 1400 : null;
  // Decoys close to the answer: change one or two properties.
  const near = (base: CcObj) => () => {
    const o = { ...base };
    const k = 1 + Math.floor(rand() * (difficultyRank(d) >= 3 ? 1 : 2));
    for (const a of ccShuffle([...CC_ATTRS], rand).slice(0, k)) {
      const max = a === 'c' ? nc : a === 's' ? CC_SHAPES.length : CC_PATTERNS.length;
      o[a] = (o[a] + 1 + Math.floor(rand() * (max - 1))) % max;
    }
    return o;
  };
  if (type === 'match') {
    const target = ccRandObj(rand, nc);
    const { options, answer } = ccOptions(target, n, rand, near(target));
    return {
      type,
      prompt: 'Find the exact match',
      target,
      seq: [],
      options,
      answer,
      limit,
      hideAfter,
      attr: null,
    };
  }
  if (type === 'odd') {
    // Everyone shares one property except one: which one is different?
    const attr = CC_ATTRS[Math.floor(rand() * 3)]!;
    const max = attr === 'c' ? nc : attr === 's' ? CC_SHAPES.length : CC_PATTERNS.length;
    const shared = Math.floor(rand() * max);
    const odd = ccRandObj(rand, nc);
    odd[attr] = (shared + 1 + Math.floor(rand() * (max - 1))) % max;
    const { options, answer } = ccOptions(
      odd,
      n,
      rand,
      () => ({ ...ccRandObj(rand, nc), [attr]: shared }),
      (o) => o[attr] !== shared && !ccSame(o, odd),
    );
    return {
      type,
      prompt: `Odd one out: which ${CC_ATTR_NAMES[attr]} is different?`,
      target: null,
      seq: [],
      options,
      answer,
      limit,
      hideAfter: null,
      attr,
    };
  }
  if (type === 'next') {
    // A repeating pattern on one or two properties: what comes next?
    const len = byLevel(d, 4, 4, 5, 5, 6, 6);
    const base = ccRandObj(rand, nc);
    const attrs = ccShuffle([...CC_ATTRS], rand).slice(0, difficultyRank(d) >= 3 ? 2 : 1);
    const cycles = attrs.map((a) => {
      const max = a === 'c' ? nc : a === 's' ? CC_SHAPES.length : CC_PATTERNS.length;
      const k = 2 + Math.floor(rand() * Math.min(2, max - 1));
      const vals = ccShuffle(
        Array.from({ length: max }, (_, i) => i),
        rand,
      ).slice(0, k);
      return { a, vals };
    });
    const at = (i: number): CcObj => {
      const o = { ...base };
      for (const { a, vals } of cycles) o[a] = vals[i % vals.length]!;
      return o;
    };
    const seq = Array.from({ length: len }, (_, i) => at(i));
    const right = at(len);
    const { options, answer } = ccOptions(right, Math.min(n, 6), rand, near(right));
    return {
      type,
      prompt: 'What comes next in the pattern?',
      target: null,
      seq,
      options,
      answer,
      limit: limit + 1500,
      hideAfter: null,
      attr: null,
    };
  }
  // mix: two objects; build the one with one property from the right and the rest from the left.
  const left = ccRandObj(rand, nc);
  let rightObj = ccRandObj(rand, nc);
  const attr = CC_ATTRS[Math.floor(rand() * 3)]!;
  while (rightObj[attr] === left[attr]) rightObj = ccRandObj(rand, nc);
  const want = { ...left, [attr]: rightObj[attr] };
  const { options, answer } = ccOptions(want, n, rand, near(want));
  return {
    type,
    prompt: `Left object, with the ${CC_ATTR_NAMES[attr]} of the right one`,
    target: null,
    seq: [left, rightObj],
    options,
    answer,
    limit: limit + 1500,
    hideAfter,
    attr,
  };
}

/** Round types per level (4 levels of 5 rounds), harder levels unlock more. */
function ccPlan(d: Difficulty): CcRoundType[][] {
  const r = difficultyRank(d);
  if (r === 0) return [['match'], ['match', 'odd'], ['odd', 'next'], ['match', 'odd', 'next']];
  if (r <= 2)
    return [
      ['match', 'odd'],
      ['odd', 'next'],
      ['next', 'mix'],
      ['match', 'odd', 'next', 'mix'],
    ];
  return [
    ['match', 'odd', 'next'],
    ['next', 'mix'],
    ['odd', 'mix'],
    ['match', 'odd', 'next', 'mix'],
  ];
}

const ccOver = (s: ColorClashState) => s.lives <= 0 || s.i >= s.rounds.length;
/** Rounds that ran out of time up to `t` cost a life each. Mutates `s`. */
export function ccAdvance(s: ColorClashState, t: number): ColorClashState {
  while (!ccOver(s)) {
    const r = s.rounds[s.i]!;
    if (t < s.at + r.limit) break;
    s.res.push(-1);
    s.wrong += 1;
    s.lives -= 1;
    s.streak = 0;
    s.last = [s.i, -1];
    s.at += r.limit + CC_GAP;
    s.i += 1;
  }
  return s;
}
export const ccLevel = (i: number) => Math.floor(i / CC_ROUNDS_PER_LEVEL);

const colorclash: SoloRules<ColorClashState> = {
  create(seed, difficulty) {
    const rand = seededRandom(mix(seed, 77));
    const plan = ccPlan(difficulty);
    const rounds: CcRound[] = [];
    plan.forEach((types, level) => {
      for (let k = 0; k < CC_ROUNDS_PER_LEVEL; k++)
        rounds.push(ccRound(types[k % types.length]!, rand, difficulty, level));
    });
    return {
      game: 'colorclash',
      difficulty,
      rounds,
      i: 0,
      at: 600,
      lives: byLevel(difficulty, 5, 4, 3, 3, 3, 2),
      pts: 0,
      streak: 0,
      bestStreak: 0,
      right: 0,
      wrong: 0,
      res: [],
      last: null,
      lastT: 0,
    };
  },
  apply(s, a) {
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    if (ccOver(s)) fail('The game is over');
    const n = clone(s);
    n.lastT = t;
    ccAdvance(n, t);
    if (ccOver(n) || (a as { tick?: unknown })?.tick) return n;
    const pick = (a as { pick?: unknown })?.pick;
    const r = n.rounds[n.i]!;
    if (!isInt(pick, 0, r.options.length - 1)) fail('Pick an object');
    if (t < n.at) fail('Get ready…');
    if (t < n.at + CC_MIN_MS) fail('Too quick to be real');
    const used = t - n.at;
    if (pick === r.answer) {
      n.streak += 1;
      n.bestStreak = Math.max(n.bestStreak, n.streak);
      n.right += 1;
      const speed = Math.floor((100 * Math.max(0, r.limit - used)) / r.limit);
      n.pts += Math.floor(((100 + speed) * (10 + Math.min(n.streak, 10))) / 10);
      n.res.push(1);
    } else {
      n.streak = 0;
      n.wrong += 1;
      n.lives -= 1;
      n.res.push(0);
    }
    n.last = [n.i, pick as number];
    n.i += 1;
    n.at = t + CC_GAP;
    return n;
  },
  status(s) {
    const done = ccOver(s);
    const won = done && s.lives > 0;
    return {
      done,
      won,
      score: s.pts,
      summary: won
        ? `All ${s.rounds.length} rounds · ${s.right} right · best streak ${s.bestStreak}`
        : done
          ? `Out of lives in level ${ccLevel(s.i - 1) + 1} · ${s.right} right`
          : `Round ${s.i + 1} of ${s.rounds.length}`,
    };
  },
  scene(s, t) {
    const r = s.rounds[s.i];
    const wait = r ? s.at + r.limit - t : 0;
    return {
      status: r ? r.prompt : 'Finished',
      stats: [
        { label: 'Score', value: String(s.pts) },
        { label: 'Level', value: `${Math.min(ccLevel(s.i), 3) + 1} of 4` },
        { label: 'Lives', value: '♥'.repeat(Math.max(0, s.lives)) || '0' },
        { label: 'Streak', value: String(s.streak) },
      ],
      tickMs: r && !ccOver(s) ? Math.max(0, wait) + 20 : undefined,
      tickAction: r && !ccOver(s) ? { tick: true } : undefined,
    };
  },
};

// =============================================================== Mind Matrix 3D

export type MmType = 'sequence' | 'pattern' | 'rotate' | 'count';
export type Voxel = [number, number, number];
export interface MmChallenge {
  type: MmType;
  prompt: string;
  /** Grid size (n × n tiles) for sequence and pattern. */
  n: number;
  /** sequence: tiles in order; pattern: tiles to remember. */
  cells: number[];
  /** Impossible sequences are typed back in reverse. */
  reverse: boolean;
  /** Watching time before you can answer (ms). */
  showMs: number;
  /** Time to answer after that (ms). */
  limit: number;
  /** rotate: the shape; count: the stack heights (g × g). */
  shape: Voxel[];
  heights: number[];
  g: number;
  /** rotate: shapes to choose from; count: numbers to choose from. */
  options: Voxel[][];
  numbers: number[];
  answer: number;
}
export interface MindMatrixState {
  game: 'mindmatrix';
  difficulty: Difficulty;
  ch: MmChallenge[];
  i: number;
  /** When the current challenge started (ms of play). */
  at: number;
  /** Tiles tapped so far in this challenge. */
  taps: number[];
  lives: number;
  pts: number;
  streak: number;
  right: number;
  wrong: number;
  res: number[];
  /** Last result for the feedback burst: [challenge, 1 ok / 0 wrong / -1 late, wrong tile]. */
  last: [number, number, number] | null;
  lastT: number;
}
export const MM_GAP = 1100;
export const MM_LEVELS = 4;

// 24 rotations of a cube, as [axis order, signs].
const ROTATIONS: { p: [number, number, number]; s: [number, number, number] }[] = (() => {
  const perms: [number, number, number][] = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  const parity = (p: number[]) => {
    let inv = 0;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (p[i]! > p[j]!) inv++;
    return inv % 2 ? -1 : 1;
  };
  const out: { p: [number, number, number]; s: [number, number, number] }[] = [];
  for (const p of perms)
    for (let m = 0; m < 8; m++) {
      const s: [number, number, number] = [m & 1 ? -1 : 1, m & 2 ? -1 : 1, m & 4 ? -1 : 1];
      if (parity(p) * s[0] * s[1] * s[2] === 1) out.push({ p, s });
    }
  return out;
})();
const rotate = (v: Voxel[], k: number): Voxel[] => {
  const { p, s } = ROTATIONS[k]!;
  return v.map((c) => [c[p[0]]! * s[0], c[p[1]]! * s[1], c[p[2]]! * s[2]] as Voxel);
};
/** Moves a shape to start at 0,0,0 and sorts its cubes (so equal shapes compare equal). */
export function normShape(v: Voxel[]): Voxel[] {
  const min = [0, 1, 2].map((a) => Math.min(...v.map((c) => c[a]!)));
  return v
    .map((c) => [c[0] - min[0]!, c[1] - min[1]!, c[2] - min[2]!] as Voxel)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
}
const shapeKey = (v: Voxel[]) => JSON.stringify(normShape(v));
/** The same shape, however it is turned (no mirroring). */
export const sameShape = (a: Voxel[], b: Voxel[]) => {
  const k = shapeKey(a);
  return ROTATIONS.some((_, i) => shapeKey(rotate(b, i)) === k);
};
const mirror = (v: Voxel[]): Voxel[] => v.map((c) => [-c[0], c[1], c[2]] as Voxel);
function growShape(rand: () => number, size: number): Voxel[] {
  const cells: Voxel[] = [[0, 0, 0]];
  const has = (c: Voxel) => cells.some((x) => x[0] === c[0] && x[1] === c[1] && x[2] === c[2]);
  const dirs: Voxel[] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  while (cells.length < size) {
    const from = cells[Math.floor(rand() * cells.length)]!;
    const d = dirs[Math.floor(rand() * 6)]!;
    const c: Voxel = [from[0] + d[0], from[1] + d[1], from[2] + d[2]];
    if (!has(c)) cells.push(c);
  }
  return normShape(cells);
}
/** A different shape: one cube moved somewhere else (still touching). */
function alterShape(v: Voxel[], rand: () => number): Voxel[] {
  for (let tries = 0; tries < 50; tries++) {
    const keep = v.filter((_, i) => i !== Math.floor(rand() * v.length));
    // A one-cube shape has nothing left to grow from (crashed some seeds of Mind Matrix 3D).
    if (!keep.length) break;
    const grown = [...keep];
    const from = grown[Math.floor(rand() * grown.length)]!;
    const axis = Math.floor(rand() * 3);
    const c = [...from] as Voxel;
    c[axis] = c[axis]! + (rand() < 0.5 ? -1 : 1);
    if (grown.some((x) => x[0] === c[0] && x[1] === c[1] && x[2] === c[2])) continue;
    grown.push(c);
    // Every cube must still touch another.
    const ok = grown.every((a) =>
      grown.some(
        (b) =>
          a !== b && Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) === 1,
      ),
    );
    if (ok) return normShape(grown);
  }
  return normShape(v);
}

function mmChallenge(type: MmType, rand: () => number, d: Difficulty, level: number): MmChallenge {
  const r = difficultyRank(d);
  const base: MmChallenge = {
    type,
    prompt: '',
    n: byLevel(d, 3, 3, 4, 4, 5, 5),
    cells: [],
    reverse: false,
    showMs: 0,
    limit: 0,
    shape: [],
    heights: [],
    g: 3,
    options: [],
    numbers: [],
    answer: 0,
  };
  const tiles = base.n * base.n;
  if (type === 'sequence') {
    const len = byLevel(d, 3, 4, 4, 5, 6, 6) + level;
    const step = byLevel(d, 800, 700, 620, 540, 460, 380);
    for (let k = 0; k < len; k++) {
      let c = Math.floor(rand() * tiles);
      if (k && c === base.cells[k - 1]) c = (c + 1 + Math.floor(rand() * (tiles - 1))) % tiles;
      base.cells.push(c);
    }
    base.reverse = d === 'impossible';
    base.showMs = len * step + 400;
    base.limit = 3000 + len * byLevel(d, 1600, 1400, 1200, 1000, 900, 800);
    base.prompt = base.reverse
      ? 'Watch the lights, then tap them back in REVERSE order'
      : 'Watch the lights, then tap them in the same order';
    return base;
  }
  if (type === 'pattern') {
    const k = Math.min(tiles - 2, byLevel(d, 3, 4, 5, 6, 8, 9) + level);
    const all = Array.from({ length: tiles }, (_, i) => i);
    ccShuffle(all, rand);
    base.cells = all.slice(0, k).sort((a, b) => a - b);
    base.showMs = byLevel(d, 2600, 2200, 1900, 1600, 1300, 900);
    base.limit = 4000 + k * 900;
    base.prompt = 'Remember the lit tiles, then tap all of them';
    return base;
  }
  if (type === 'rotate') {
    const size = byLevel(d, 4, 4, 5, 5, 6, 6) + (level >= 2 ? 1 : 0);
    let shape = growShape(rand, size);
    // Needs a mirror image that is really different (a "handed" shape).
    for (let tries = 0; tries < 40 && sameShape(shape, mirror(shape)); tries++)
      shape = growShape(rand, size);
    const nOpt = byLevel(d, 3, 3, 4, 4, 4, 5);
    const turn = () => normShape(rotate(shape, 1 + Math.floor(rand() * 23)));
    const opts: Voxel[][] = [turn()];
    const mirrors = d === 'impossible' ? 2 : 1;
    for (let k = 0; k < mirrors; k++)
      opts.push(normShape(rotate(mirror(shape), Math.floor(rand() * 24))));
    for (let tries = 0; opts.length < nOpt && tries < 60; tries++) {
      const alt = alterShape(shape, rand);
      if (sameShape(alt, shape)) continue;
      if (opts.slice(1).some((o) => sameShape(o, alt))) continue;
      opts.push(normShape(rotate(alt, Math.floor(rand() * 24))));
    }
    const order = ccShuffle(
      opts.map((_, i) => i),
      rand,
    );
    base.shape = shape;
    base.options = order.map((i) => opts[i]!);
    base.answer = order.indexOf(0);
    base.limit = byLevel(d, 20000, 18000, 16000, 14000, 12000, 10000);
    base.prompt = 'Which one is the same shape, just turned? (Mirror images don’t count)';
    return base;
  }
  // count: stacks on a g × g floor; every cube rests on the one below, so all can be counted.
  const g = r >= 3 ? 4 : 3;
  const maxH = byLevel(d, 2, 3, 3, 3, 4, 4);
  base.g = g;
  base.heights = Array.from({ length: g * g }, () => Math.floor(rand() * (maxH + 1)));
  if (!base.heights.some((h) => h > 0)) base.heights[0] = 1;
  const total = base.heights.reduce((a, b) => a + b, 0);
  const near = new Set([total]);
  const deltas = ccShuffle([-3, -2, -1, 1, 2, 3], rand);
  for (const dlt of deltas) if (near.size < 4 && total + dlt > 0) near.add(total + dlt);
  base.numbers = ccShuffle([...near], rand);
  base.answer = base.numbers.indexOf(total);
  base.limit = byLevel(d, 20000, 17000, 15000, 13000, 11000, 9000);
  base.prompt = 'How many cubes? Drag to look around: every cube sits on the one below';
  return base;
}

const mmOver = (s: MindMatrixState) => s.lives <= 0 || s.i >= s.ch.length;
const mmDeadline = (c: MmChallenge, at: number) => at + c.showMs + c.limit;
/** Challenges that ran out of time up to `t` cost a life each. Mutates `s`. */
export function mmAdvance(s: MindMatrixState, t: number): MindMatrixState {
  while (!mmOver(s)) {
    const c = s.ch[s.i]!;
    const end = mmDeadline(c, s.at);
    if (t < end) break;
    s.res.push(-1);
    s.wrong += 1;
    s.lives -= 1;
    s.streak = 0;
    s.last = [s.i, -1, -1];
    s.i += 1;
    s.taps = [];
    s.at = end + MM_GAP;
  }
  return s;
}
export const mmLevel = (i: number) => Math.floor(i / 4);
function mmSolved(n: MindMatrixState, t: number) {
  const c = n.ch[n.i]!;
  const left = Math.max(0, mmDeadline(c, n.at) - t);
  n.streak += 1;
  n.right += 1;
  const lvl = mmLevel(n.i) + 1;
  const extra =
    c.type === 'sequence' ? c.cells.length * 20 : c.type === 'pattern' ? c.cells.length * 15 : 0;
  n.pts += Math.floor(
    ((100 * lvl + extra + Math.floor((100 * left) / c.limit)) * (10 + Math.min(n.streak, 10))) / 10,
  );
  n.res.push(1);
  n.last = [n.i, 1, -1];
  n.i += 1;
  n.taps = [];
  n.at = t + MM_GAP;
}
function mmMissed(n: MindMatrixState, t: number, tile: number) {
  n.streak = 0;
  n.wrong += 1;
  n.lives -= 1;
  n.res.push(0);
  n.last = [n.i, 0, tile];
  n.i += 1;
  n.taps = [];
  n.at = t + MM_GAP;
}

const mindmatrix: SoloRules<MindMatrixState> = {
  create(seed, difficulty) {
    const rand = seededRandom(mix(seed, 91));
    const order: MmType[] = ['sequence', 'pattern', 'rotate', 'count'];
    const ch: MmChallenge[] = [];
    for (let level = 0; level < MM_LEVELS; level++)
      for (const type of order) ch.push(mmChallenge(type, rand, difficulty, level));
    return {
      game: 'mindmatrix',
      difficulty,
      ch,
      i: 0,
      at: 600,
      taps: [],
      lives: byLevel(difficulty, 5, 4, 3, 3, 3, 2),
      pts: 0,
      streak: 0,
      right: 0,
      wrong: 0,
      res: [],
      last: null,
      lastT: 0,
    };
  },
  apply(s, a) {
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    if (mmOver(s)) fail('The game is over');
    const n = clone(s);
    n.lastT = t;
    mmAdvance(n, t);
    if (mmOver(n) || (a as { tick?: unknown })?.tick) return n;
    const c = n.ch[n.i]!;
    if (t < n.at + c.showMs) fail('Watch first…');
    const act = a as { tile?: unknown; pick?: unknown };
    if (c.type === 'sequence' || c.type === 'pattern') {
      const tile = act.tile;
      if (!isInt(tile, 0, c.n * c.n - 1)) fail('Tap a tile');
      const tl = tile as number;
      if (c.type === 'sequence') {
        const want = c.reverse
          ? c.cells[c.cells.length - 1 - n.taps.length]!
          : c.cells[n.taps.length]!;
        if (tl !== want) {
          mmMissed(n, t, tl);
          return n;
        }
        n.taps.push(tl);
        if (n.taps.length === c.cells.length) mmSolved(n, t);
        return n;
      }
      if (n.taps.includes(tl)) return n; // already found
      if (!c.cells.includes(tl)) {
        mmMissed(n, t, tl);
        return n;
      }
      n.taps.push(tl);
      if (n.taps.length === c.cells.length) mmSolved(n, t);
      return n;
    }
    const max = c.type === 'rotate' ? c.options.length : c.numbers.length;
    if (!isInt(act.pick, 0, max - 1)) fail('Pick an answer');
    if (act.pick === c.answer) mmSolved(n, t);
    else mmMissed(n, t, -1);
    return n;
  },
  status(s) {
    const done = mmOver(s);
    const won = done && s.lives > 0;
    return {
      done,
      won,
      score: s.pts,
      summary: won
        ? `All ${s.ch.length} challenges · ${s.right} solved`
        : done
          ? `Out of lives in level ${mmLevel(s.i - 1) + 1} · ${s.right} solved`
          : `Challenge ${s.i + 1} of ${s.ch.length}`,
    };
  },
  scene(s, t) {
    const c = s.ch[s.i];
    const wait = c ? mmDeadline(c, s.at) - t : 0;
    return {
      status: c ? c.prompt : 'Finished',
      stats: [
        { label: 'Score', value: String(s.pts) },
        { label: 'Level', value: `${Math.min(mmLevel(s.i), MM_LEVELS - 1) + 1} of ${MM_LEVELS}` },
        { label: 'Lives', value: '♥'.repeat(Math.max(0, s.lives)) || '0' },
        { label: 'Streak', value: String(s.streak) },
      ],
      tickMs: c && !mmOver(s) ? Math.max(0, wait) + 20 : undefined,
      tickAction: c && !mmOver(s) ? { tick: true } : undefined,
    };
  },
};

export type WebglState = NeonRushState | ColorClashState | MindMatrixState;
export const WEBGL_RULES = { neonrush, colorclash, mindmatrix } satisfies Record<
  WebglGameId,
  SoloRules
>;

/** Replays an arena run (solo games go through replaySolo). */
export function replayWebgl(
  game: string,
  seed: number,
  difficulty: Difficulty,
  log: unknown[],
): { state: unknown; status: SoloStatus } {
  const rules = ARENA_COURSES[game]!;
  let s = rules.create(seed, difficulty);
  for (const a of log) s = rules.apply(s, a);
  return { state: s, status: rules.status(s) };
}

// =============================================================== Arena (multiplayer)

/** How long an Arena match stays open once it starts. */
export const ARENA_MS = 10 * 60_000;
/** Longest run log a room accepts (a 3-minute Neon Rush run is a few hundred moves). */
export const ARENA_MAX_LOG = 6000;
/** Time allowed around a run for loading, the countdown and sending it. */
export const ARENA_SLACK_MS = 60_000;
export interface ArenaRun {
  score: number;
  won: boolean;
  summary: string;
}
/** Games an arena can run: the 3D games, and the adventure and style games. */
const ARENA_COURSES: Record<string, SoloRules> = { ...WEBGL_RULES, ...CANVAS_RULES };
/** The course for a room's game setting ('festivecatch' plays its first season). */
const arenaCourse = (game: unknown): string | null => {
  const id = String(game);
  if (Object.hasOwn(ARENA_COURSES, id)) return id;
  return Object.keys(ARENA_COURSES).find((k) => k.startsWith(`${id}/`)) ?? null;
};
export interface ArenaState {
  /** Rules id of the course. */
  game: string;
  seed: number;
  difficulty: Difficulty;
  startedAt: number;
  ends: number;
  /** Checked runs per seat (null = still playing). */
  runs: (ArenaRun | null)[];
  /** Live scores players report while playing (shown as "live", never recorded). */
  live: number[];
  /** When each seat started their run (server time), for the clock check. */
  began: (number | null)[];
  out: number[];
  over: boolean;
}
const arenaScores = (s: ArenaState) => s.runs.map((r) => r?.score ?? 0);
const arenaWaiting = (s: ArenaState) =>
  s.runs.map((_, k) => k).filter((k) => !s.runs[k] && !s.out.includes(k));

export const arena: RoomRules<ArenaState> = {
  setup(seats, rand, opts) {
    // Festive Catch: the host picks the season.
    const { game, variant } = opts?.settings ?? {};
    const g = arenaCourse(`${String(game).split('/')[0]}/${variant}`) ?? game;
    const now = opts?.now ?? Date.now();
    return {
      game: arenaCourse(g) ?? 'neonrush',
      seed: Math.floor(rand() * 2 ** 31),
      difficulty: asDifficulty(opts?.settings?.difficulty),
      startedAt: now,
      ends: now + ARENA_MS,
      runs: Array(seats).fill(null),
      live: Array(seats).fill(0),
      began: Array(seats).fill(null),
      out: [],
      over: false,
    };
  },
  toMove: (s) => (s.over ? [] : arenaWaiting(s)),
  play(
    s,
    seat,
    move: { begin?: boolean; forfeit?: boolean; live?: unknown; log?: unknown; at?: number },
  ) {
    if (s.over) fail('The match is over');
    if (s.runs[seat]) fail('Your run is already in');
    const at = typeof move?.at === 'number' ? move.at : Date.now();
    const n = clone(s);
    if (move?.begin) {
      if (n.began[seat] === null) n.began[seat] = at;
      return n;
    }
    if (move?.forfeit) {
      n.runs[seat] = { score: 0, won: false, summary: 'Gave up' };
      if (!arenaWaiting(n).length) n.over = true;
      return n;
    }
    if (move?.live !== undefined) {
      // A progress line while playing; the real score comes from the checked run.
      if (!isInt(move.live, 0, 10_000_000)) fail('Send a score');
      n.live[seat] = move.live as number;
      return n;
    }
    if (!Array.isArray(move?.log) || move.log.length > ARENA_MAX_LOG) fail('Send your run');
    const log = move.log as unknown[];
    let replay: ReturnType<typeof replayWebgl>;
    try {
      replay = replayWebgl(n.game, n.seed, n.difficulty, log);
    } catch (e) {
      if (e instanceof GameMoveError) fail(`This run can’t be scored: ${e.message}`);
      throw e;
    }
    if (!replay.status.done) fail('Finish your run first');
    // The run can't have taken longer than the time since you started it (plus slack).
    const lastT = log.reduce<number>((x, a) => Math.max(x, tOf(a)), 0);
    const from = n.began[seat] ?? n.startedAt;
    if (lastT > at - from + 10_000) fail('This run can’t be scored: the clock doesn’t add up');
    // One go each: a run started over (to fish for a better score) took far longer than itself.
    if (n.began[seat] !== null && at - from > lastT + ARENA_SLACK_MS)
      fail('This run can’t be scored: it was started over');
    n.runs[seat] = {
      score: replay.status.score,
      won: replay.status.won,
      summary: replay.status.summary,
    };
    n.live[seat] = replay.status.score;
    if (!arenaWaiting(n).length) n.over = true;
    return n;
  },
  deadline: (s) => (s.over ? null : s.ends),
  tick(s, now) {
    if (s.over || now < s.ends) return s;
    const n = clone(s);
    n.over = true;
    return n;
  },
  drop(s, seat) {
    const n = clone(s);
    n.out.push(seat);
    if (!arenaWaiting(n).length) n.over = true;
    return n;
  },
  view: (s) => ({
    game: s.game,
    seed: s.seed,
    difficulty: s.difficulty,
    ends: s.ends,
    runs: s.runs,
    live: s.live,
    began: s.began,
    over: s.over,
  }),
  scores: arenaScores,
  outcome: (s): GameOutcome | null => {
    if (!s.over) return null;
    const scores = arenaScores(s);
    const w = topSeats(scores);
    return {
      winners: scores.every((x) => x === 0) ? [] : w,
      draw: w.length > 1,
      scores,
      reason: 'best checked score',
    };
  },
  describe: (s) => {
    const done = s.runs.filter(Boolean).length;
    return `${done} of ${s.runs.length} runs in`;
  },
  scene(v: Record<string, unknown>, seat, ctx): Scene {
    const runs = v.runs as (ArenaRun | null)[];
    const live = v.live as number[];
    const mine = runs[seat];
    return {
      status: v.over
        ? 'Match over'
        : mine
          ? 'Your run is in. Waiting for the others'
          : isWebglGame(v.game as string)
            ? 'Play your run on the web or desktop app (3D games need WebGL)'
            : 'Play your run: the best score wins',
      statusTone: mine || v.over ? 'good' : 'info',
      deadline: v.over ? undefined : (v.ends as number),
      stats: runs.map((r, k) => ({
        label: `${r ? '✅ ' : '🎮 '}${ctx.names[k]}`,
        value: r ? String(r.score) : `${live[k] ?? 0} live`,
        color: SCENE.seats[k % 8],
      })),
    };
  },
};
export const ARENA_RULES = { arena } satisfies Record<string, RoomRules>;
