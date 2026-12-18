/**
 * Stage 1 puzzles of the Games redesign (docs/games-hub.md → New puzzles): Jigdi (jigsaw),
 * Nonogram, Block fit, Maze runner and Word connect. Each has its own goal, controls and way to
 * win (none repeats an older game). Same contract as games-solo.ts: pure, seeded, replayed by
 * the server before a score counts. Jigdi has its own drag-and-snap board on web and phone;
 * the others draw through scenes.
 */
import { seededRandom, shuffle } from './games-rules.js';
import { SCENE, type Scene, type SceneCell } from './games-scene.js';
import {
  byLevel,
  clock,
  clone,
  difficultyRank,
  fail,
  isInt,
  rngNext,
  tOf,
  type Difficulty,
  type SoloRules,
} from './games-solo.js';
import { commonWords, isCommonWord } from './games-words.js';

const secs = (ms: number) => Math.floor(ms / 1000);

// ================================================================ Jigdi (jigsaw)

/** Jigdi ways to play: one game, several variants (never separate cards). */
export const JIGDI_VARIANTS = [
  { id: 'classic', title: 'Classic', emoji: '🧩', blurb: 'Take your time and finish the picture.' },
  { id: 'timed', title: 'Timed', emoji: '⏱️', blurb: 'Beat the clock before it runs out.' },
  {
    id: 'rotate',
    title: 'Rotating pieces',
    emoji: '🔄',
    blurb: 'Every piece is turned. Spin it right, then place it.',
  },
  {
    id: 'ladder',
    title: 'Progressive',
    emoji: '📈',
    blurb: 'Four pictures in a row, each with more pieces.',
  },
  {
    id: 'custom',
    title: 'Your photo',
    emoji: '📷',
    blurb: 'Make a puzzle from your own picture (it stays on your device).',
  },
] as const;
export type JigdiVariant = (typeof JIGDI_VARIANTS)[number]['id'];
export const JIGDI_VARIANT_IDS = JIGDI_VARIANTS.map((v) => v.id) as JigdiVariant[];

/** Picture packs. Every picture is original art made for SampConnect. */
export const JIGDI_PACKS = [
  {
    id: 'nature',
    title: 'Nature',
    art: [
      { id: 'alpine-dawn', title: 'Alpine dawn' },
      { id: 'lotus-lake', title: 'Lotus lake' },
      { id: 'autumn-woods', title: 'Autumn woods' },
    ],
  },
  {
    id: 'ocean',
    title: 'Ocean',
    art: [
      { id: 'coral-reef', title: 'Coral reef' },
      { id: 'lighthouse', title: 'Lighthouse' },
      { id: 'tropical-bay', title: 'Tropical bay' },
    ],
  },
  {
    id: 'cities',
    title: 'Cities',
    art: [
      { id: 'neon-city', title: 'Neon city' },
      { id: 'old-town', title: 'Old town' },
      { id: 'bridge-dusk', title: 'Bridge at dusk' },
    ],
  },
  {
    id: 'festivals',
    title: 'Festivals',
    art: [
      { id: 'diwali-lamps', title: 'Diwali lamps' },
      { id: 'kite-sky', title: 'Kite sky' },
      { id: 'lantern-night', title: 'Lantern night' },
    ],
  },
  {
    id: 'space',
    title: 'Space',
    art: [
      { id: 'ringed-planet', title: 'Ringed planet' },
      { id: 'aurora', title: 'Aurora' },
      { id: 'galaxy-swirl', title: 'Galaxy swirl' },
    ],
  },
  {
    id: 'abstract',
    title: 'Abstract',
    art: [
      { id: 'candy-mosaic', title: 'Candy mosaic' },
      { id: 'paper-waves', title: 'Paper waves' },
      { id: 'prism', title: 'Prism' },
    ],
  },
] as const;
export const JIGDI_ART = JIGDI_PACKS.flatMap((p) => p.art.map((a) => ({ ...a, pack: p.id })));
export const JIGDI_ART_IDS: string[] = JIGDI_ART.map((a) => a.id);
/** Pictures are 4:3. */
export const JIGDI_ASPECT = 4 / 3;

export interface JigdiState {
  variant: JigdiVariant;
  difficulty: Difficulty;
  seed: number;
  cols: number;
  rows: number;
  /** Tab direction of each inner edge: `h` between rows (cols × (rows-1)), `v` between columns ((cols-1) × rows). */
  h: number[];
  v: number[];
  /** Quarter turns still needed per piece (0 = upright). */
  rot: number[];
  placed: boolean[];
  /** Placement order (for undo). */
  order: number[];
  /** Picture shown (index into JIGDI_ART, -1 = your own photo on this device). */
  art: number;
  /** The reference picture may be shown. */
  preview: boolean;
  rotating: boolean;
  hints: number;
  hintLeft: number;
  hint: number | null;
  /** Drops that didn't snap. */
  mistakes: number;
  maxMistakes: number;
  moves: number;
  limitMs: number | null;
  level: number;
  levels: number;
  /** Pieces placed in earlier levels (Progressive). */
  done: number;
  ended: 'won' | 'timeout' | null;
  lastT: number;
}

const JIGDI_SIZES: [number, number][] = [
  [4, 3],
  [5, 4],
  [7, 5],
  [8, 6],
  [10, 8],
  [12, 9],
];
/** Pieces across and down for a level and Progressive step. */
export function jigdiSize(d: Difficulty, step = 0): [number, number] {
  return JIGDI_SIZES[Math.min(JIGDI_SIZES.length - 1, difficultyRank(d) + step)]!;
}

function jigdiDeal(s: JigdiState, seed: number) {
  const [cols, rows] = jigdiSize(s.difficulty, s.variant === 'ladder' ? s.level : 0);
  const rand = seededRandom(seed);
  s.cols = cols;
  s.rows = rows;
  s.h = Array.from({ length: cols * (rows - 1) }, () => (rand() < 0.5 ? 1 : -1));
  s.v = Array.from({ length: (cols - 1) * rows }, () => (rand() < 0.5 ? 1 : -1));
  const n = cols * rows;
  s.rot = Array.from({ length: n }, () => (s.rotating ? 1 + Math.floor(rand() * 3) : 0));
  s.placed = Array(n).fill(false);
  s.order = [];
  s.hint = null;
  if (s.art >= 0) s.art = Math.floor(rand() * JIGDI_ART.length);
}

/** Seconds allowed in the Timed variant, by level. */
export const jigdiLimitSec = (d: Difficulty) => byLevel(d, 240, 300, 420, 540, 720, 900);

export function jigdiRules(variant: JigdiVariant): SoloRules<JigdiState> {
  const self: SoloRules<JigdiState> = {
    create(seed, difficulty) {
      const r = difficultyRank(difficulty);
      const s: JigdiState = {
        variant,
        difficulty,
        seed,
        cols: 0,
        rows: 0,
        h: [],
        v: [],
        rot: [],
        placed: [],
        order: [],
        art: variant === 'custom' ? -1 : 0,
        // Impossible: no reference picture. Expert and up: pieces arrive turned.
        preview: difficulty !== 'impossible',
        rotating: variant === 'rotate' || r >= 4,
        hints: 0,
        hintLeft: byLevel(difficulty, 99, 10, 5, 3, 1, 0),
        hint: null,
        mistakes: 0,
        maxMistakes: 9999,
        moves: 0,
        limitMs: variant === 'timed' ? jigdiLimitSec(difficulty) * 1000 : null,
        level: 0,
        levels: variant === 'ladder' ? 4 : 1,
        done: 0,
        ended: null,
        lastT: 0,
      };
      jigdiDeal(s, seed);
      return s;
    },
    apply(s, a) {
      if (s.ended) fail('The puzzle is finished');
      const t = tOf(a);
      const n = clone(s);
      n.lastT = Math.max(n.lastT, t);
      const count = n.cols * n.rows;
      if (n.limitMs !== null && t > n.limitMs) {
        // Any action after the clock ran out ends the game.
        n.ended = 'timeout';
        return n;
      }
      if (a?.tick) {
        if (n.limitMs === null || t < n.limitMs - 250) fail('There is still time');
        n.ended = 'timeout';
        return n;
      }
      if (a?.art !== undefined) {
        // The picture is the player's choice before the first piece (or a photo on the device).
        if (n.order.length || n.level) fail('Pick the picture before you start');
        if (a.art === -1) n.art = -1;
        else if (isInt(a.art, 0, JIGDI_ART.length - 1)) n.art = a.art;
        else fail('Unknown picture');
        return n;
      }
      if (a?.rotate !== undefined) {
        if (!n.rotating) fail('Pieces don’t turn in this puzzle');
        const i = isInt(a.rotate, 0, count - 1) ? a.rotate : fail('Pick a piece');
        if (n.placed[i]) fail('That piece is already in place');
        n.rot[i] = (n.rot[i]! + 3) % 4;
        n.moves += 1;
        return n;
      }
      if (a?.miss) {
        n.mistakes += 1;
        n.moves += 1;
        return n;
      }
      if (a?.hint) {
        if (n.hintLeft <= 0) fail('No hints left');
        const left = n.placed.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
        if (!left.length) fail('Nothing left to place');
        // Corner and edge pieces first, like people solve it.
        const edge = (i: number) => {
          const r = Math.floor(i / n.cols);
          const c = i % n.cols;
          return r === 0 || c === 0 || r === n.rows - 1 || c === n.cols - 1;
        };
        const pool = left.filter(edge).length ? left.filter(edge) : left;
        const [x] = rngNext((n.seed ^ (n.hints * 7919)) >>> 0);
        n.hint = pool[Math.floor(x * pool.length)]!;
        n.hints += 1;
        n.hintLeft -= 1;
        return n;
      }
      if (a?.undo) {
        const i = n.order.pop() ?? fail('Nothing to undo');
        n.placed[i] = false;
        n.moves += 1;
        return n;
      }
      if (a?.reset) {
        n.placed = n.placed.map(() => false);
        n.order = [];
        n.hint = null;
        n.moves += 1;
        return n;
      }
      const i = isInt(a?.place, 0, count - 1) ? a.place : fail('Pick a piece');
      if (n.placed[i]) fail('That piece is already in place');
      if (n.rot[i] !== 0) fail('Turn the piece upright first');
      // Nobody places pieces faster than this by hand.
      if (t + 5 < (n.done + n.order.length) * 120) fail('Too fast');
      n.placed[i] = true;
      n.order.push(i);
      n.moves += 1;
      if (n.hint === i) n.hint = null;
      if (n.placed.every(Boolean)) {
        if (n.level + 1 < n.levels) {
          n.done += count;
          n.level += 1;
          jigdiDeal(n, (n.seed + n.level * 104_729) >>> 0);
        } else n.ended = 'won';
      }
      return n;
    },
    status(s) {
      const count = s.cols * s.rows;
      const placed = s.done + s.placed.filter(Boolean).length;
      const won = s.ended === 'won';
      const base = byLevel(s.difficulty, 600, 1000, 1800, 2800, 4200, 7000) * s.levels;
      const score = won
        ? Math.max(
            100,
            base +
              (s.limitMs ? Math.round((s.limitMs - s.lastT) / 200) : 0) -
              secs(s.lastT) -
              s.hints * 60 -
              s.mistakes * 4,
          )
        : placed * 10;
      return {
        done: s.ended !== null,
        won,
        score,
        summary: won
          ? `${s.done + count} pieces in ${clock(s.lastT)}`
          : s.ended === 'timeout'
            ? `Time up · ${placed} pieces placed`
            : `${placed} placed`,
      };
    },
    scene(s, t) {
      // Jigdi draws itself (JigdiBoard); the scene is the fallback summary.
      const count = s.cols * s.rows;
      const placed = s.placed.filter(Boolean).length;
      return {
        status: s.ended ? undefined : 'Drag each piece to where it belongs',
        stats: [
          { label: 'Placed', value: `${Math.round((placed / count) * 100)}%` },
          {
            label: s.limitMs ? 'Time left' : 'Time',
            value: clock(s.limitMs ? Math.max(0, s.limitMs - t) : t),
          },
          ...(s.levels > 1 ? [{ label: 'Picture', value: `${s.level + 1}/${s.levels}` }] : []),
        ],
        clock: true,
        tickMs: s.limitMs ? Math.max(50, s.limitMs - t + 50) : undefined,
        tickAction: s.limitMs ? { tick: true } : undefined,
      };
    },
  };
  return self;
}

/** Completion 0-100 of a Jigdi state (progress line, renderer). */
export function jigdiPercent(s: JigdiState): number {
  const part = s.placed.filter(Boolean).length / (s.cols * s.rows);
  return Math.round(((s.level + part) / s.levels) * 100);
}

/**
 * The outline of one Jigdi piece as an SVG path, in a unit where a piece is `w` × `h` and its
 * top-left corner is at (0, 0). Tabs stick out up to 30% of the smaller side.
 */
export function jigdiPiecePath(
  s: Pick<JigdiState, 'cols' | 'rows' | 'h' | 'v'>,
  i: number,
  w: number,
  h: number,
): string {
  const r = Math.floor(i / s.cols);
  const c = i % s.cols;
  const top = r === 0 ? 0 : -s.h[(r - 1) * s.cols + c]!;
  const bottom = r === s.rows - 1 ? 0 : s.h[r * s.cols + c]!;
  const left = c === 0 ? 0 : -s.v[r * (s.cols - 1) + c - 1]!;
  const right = c === s.cols - 1 ? 0 : s.v[r * (s.cols - 1) + c]!;
  const k = Math.min(w, h) * 0.26;
  const f = (n: number) => Math.round(n * 100) / 100;
  // One edge from (x0,y0) to (x1,y1); `dir` = +1 tab outward, -1 blank inward; normal (nx,ny) points out.
  const edge = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    dir: number,
    nx: number,
    ny: number,
  ) => {
    if (!dir) return `L${f(x1)},${f(y1)}`;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const p = (u: number, o: number) => [
      x0 + dx * u + nx * o * dir * k,
      y0 + dy * u + ny * o * dir * k,
    ];
    const pts = [
      [p(0.34, 0), p(0.4, 0.05), p(0.38, 0.35)],
      [p(0.34, 0.75), p(0.42, 1.05), p(0.5, 1.05)],
      [p(0.58, 1.05), p(0.66, 0.75), p(0.62, 0.35)],
      [p(0.6, 0.05), p(0.66, 0), p(1, 0)],
    ];
    return pts.map((q) => `C${q.map(([x, y]) => `${f(x!)},${f(y!)}`).join(' ')}`).join('');
  };
  return [
    'M0,0',
    edge(0, 0, w, 0, top, 0, -1),
    edge(w, 0, w, h, right, 1, 0),
    edge(w, h, 0, h, bottom, 0, 1),
    edge(0, h, 0, 0, left, -1, 0),
    'Z',
  ].join('');
}

// ================================================================ Nonogram

export interface NonogramState {
  w: number;
  h: number;
  sol: number[];
  /** 0 empty, 1 filled, 2 marked as empty. */
  cells: number[];
  /** Cells shown from the start (so every puzzle can be solved by logic alone). */
  given: number[];
  rowClues: number[][];
  colClues: number[][];
  /** Wrong fills are caught straight away (not on Impossible). */
  assist: boolean;
  mistakes: number;
  maxMistakes: number;
  /** Paint colour of the picture once solved. */
  hue: number;
  mode: 'fill' | 'mark';
  checked: boolean;
  difficulty: Difficulty;
  lastT: number;
}

const clueOf = (line: number[]) => {
  const out: number[] = [];
  let run = 0;
  for (const v of line) {
    if (v) run++;
    else if (run) {
      out.push(run);
      run = 0;
    }
  }
  if (run) out.push(run);
  return out.length ? out : [0];
};

/** Every arrangement of `clue` in a line of `n` that agrees with `known` (-1 unknown, 0, 1). */
function lineSolve(clue: number[], known: number[]): number[] | null {
  const n = known.length;
  const blocks = clue[0] === 0 ? [] : clue;
  let can1 = Array(n).fill(false);
  let can0 = Array(n).fill(false);
  let any = false;
  const cur = Array(n).fill(0);
  const memo = new Set<string>();
  const place = (b: number, from: number): boolean => {
    const key = `${b},${from}`;
    if (memo.has(key)) return false;
    let ok = false;
    if (b === blocks.length) {
      for (let i = from; i < n; i++) if (known[i] === 1) return (memo.add(key), false);
      for (let i = from; i < n; i++) cur[i] = 0;
      any = true;
      for (let i = 0; i < n; i++) cur[i] ? (can1[i] = true) : (can0[i] = true);
      return true;
    }
    const len = blocks[b]!;
    for (let s = from; s + len <= n; s++) {
      if (known[s - 1] === 1 && s > from) break;
      let fits = true;
      for (let i = s; i < s + len; i++) if (known[i] === 0) fits = false;
      if (s + len < n && known[s + len] === 1) fits = false;
      for (let i = from; i < s; i++) if (known[i] === 1) fits = false;
      if (!fits) continue;
      for (let i = from; i < s; i++) cur[i] = 0;
      for (let i = s; i < s + len; i++) cur[i] = 1;
      if (s + len < n) cur[s + len] = 0;
      if (place(b + 1, Math.min(n, s + len + 1))) ok = true;
    }
    if (!ok) memo.add(key);
    return ok;
  };
  // Memo only prunes dead ends; live branches are walked once per path (lines are short).
  place(0, 0);
  if (!any) return null;
  const out = known.map((k, i) =>
    k !== -1 ? k : can1[i] && !can0[i] ? 1 : can0[i] && !can1[i] ? 0 : -1,
  );
  can1 = can0 = [];
  return out;
}

/** Solves by line logic only; returns the grid (-1 where logic gets stuck). */
export function nonogramLogic(
  w: number,
  h: number,
  rows: number[][],
  cols: number[][],
  start: number[],
): number[] {
  const g = [...start];
  for (let changed = true; changed;) {
    changed = false;
    for (let r = 0; r < h; r++) {
      const line = g.slice(r * w, r * w + w);
      const out = lineSolve(rows[r]!, line);
      if (!out) return g;
      out.forEach((v, c) => {
        if (g[r * w + c] !== v) ((g[r * w + c] = v), (changed = true));
      });
    }
    for (let c = 0; c < w; c++) {
      const line = Array.from({ length: h }, (_, r) => g[r * w + c]!);
      const out = lineSolve(cols[c]!, line);
      if (!out) return g;
      out.forEach((v, r) => {
        if (g[r * w + c] !== v) ((g[r * w + c] = v), (changed = true));
      });
    }
  }
  return g;
}

const nonogram: SoloRules<NonogramState> = {
  create(seed, difficulty) {
    const n = byLevel(difficulty, 5, 8, 10, 12, 15, 20);
    const rand = seededRandom(seed);
    // A mirrored "creature" picture: symmetric shapes read like pixel art, not noise.
    const sol = Array(n * n).fill(0) as number[];
    const half = Math.ceil(n / 2);
    const density = byLevel(difficulty, 0.62, 0.58, 0.55, 0.52, 0.5, 0.48);
    for (let r = 0; r < n; r++)
      for (let c = 0; c < half; c++) {
        const v = rand() < density ? 1 : 0;
        sol[r * n + c] = v;
        sol[r * n + (n - 1 - c)] = v;
      }
    const rowClues = Array.from({ length: n }, (_, r) => clueOf(sol.slice(r * n, r * n + n)));
    const colClues = Array.from({ length: n }, (_, c) =>
      clueOf(Array.from({ length: n }, (_, r) => sol[r * n + c]!)),
    );
    // Reveal cells until line logic alone solves it (so there is one answer and no guessing).
    const known = Array(n * n).fill(-1) as number[];
    const given: number[] = [];
    for (let k = 0; k < n * n; k++) {
      const g = nonogramLogic(n, n, rowClues, colClues, known);
      const unknown = g.map((v, i) => (v === -1 ? i : -1)).filter((i) => i >= 0);
      if (!unknown.length) break;
      const i = unknown[Math.floor(rand() * unknown.length)]!;
      known[i] = sol[i]!;
      given.push(i);
      g.forEach((v, j) => {
        if (v !== -1) known[j] = v;
      });
    }
    const cells = Array(n * n).fill(0) as number[];
    for (const i of given) cells[i] = sol[i] ? 1 : 2;
    return {
      w: n,
      h: n,
      sol,
      cells,
      given,
      rowClues,
      colClues,
      assist: difficulty !== 'impossible',
      mistakes: 0,
      maxMistakes: byLevel(difficulty, 99, 8, 5, 3, 2, 1),
      hue: Math.floor(rand() * 360),
      mode: 'fill',
      checked: false,
      difficulty,
      lastT: 0,
    };
  },
  apply(s, a) {
    if (nonogram.status(s).done) fail('The puzzle is finished');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    if (a?.mode === 'fill' || a?.mode === 'mark') {
      n.mode = a.mode;
      return n;
    }
    if (a?.check) {
      if (n.assist) fail('Your fills are checked as you go');
      n.checked = true;
      if (!n.cells.every((v, i) => (v === 1) === (n.sol[i] === 1))) n.mistakes = n.maxMistakes;
      return n;
    }
    const list: unknown[] = Array.isArray(a?.cells) ? a.cells : [a?.cell];
    if (!list.length || list.length > n.w * n.h) fail('Pick a square');
    const as = a?.as === 'mark' || a?.as === 'clear' || a?.as === 'fill' ? a.as : n.mode;
    for (const x of list) {
      const i = isInt(x, 0, n.w * n.h - 1) ? x : fail('Pick a square');
      if (n.given.includes(i)) continue;
      if (as === 'clear') n.cells[i] = 0;
      else if (as === 'mark') n.cells[i] = n.cells[i] === 2 ? 0 : 2;
      else if (n.cells[i] === 1) n.cells[i] = 0;
      else if (n.assist && n.sol[i] !== 1) {
        // Caught: the square is shown as empty and costs a life.
        n.cells[i] = 2;
        n.mistakes += 1;
        if (n.mistakes >= n.maxMistakes) break;
      } else n.cells[i] = 1;
    }
    return n;
  },
  status(s) {
    const solved = s.sol.every((v, i) => (v === 1) === (s.cells[i] === 1));
    const won = solved && (s.assist || s.checked) && s.mistakes < s.maxMistakes;
    const lost = s.mistakes >= s.maxMistakes;
    const base = byLevel(s.difficulty, 500, 900, 1600, 2600, 4000, 7000);
    const filled = s.cells.filter((v) => v === 1).length;
    const need = s.sol.filter(Boolean).length;
    return {
      done: won || lost,
      won,
      score: won ? Math.max(100, base - secs(s.lastT) - s.mistakes * 60) : 0,
      summary: won
        ? `Picture revealed in ${clock(s.lastT)}`
        : lost
          ? s.assist
            ? 'Out of lives'
            : 'Not quite right'
          : `${filled}/${need} filled`,
    };
  },
  scene(s, t) {
    const done = nonogram.status(s).done;
    const solved = done && nonogram.status(s).won;
    const rc = Math.max(...s.rowClues.map((c) => c.length));
    const cc = Math.max(...s.colClues.map((c) => c.length));
    const cols = rc + s.w;
    const rows = cc + s.h;
    const cells: SceneCell[] = [];
    const ink = `hsl(${s.hue} 70% 45%)`;
    const lineDone = (clue: number[], line: number[]) =>
      clueOf(line.map((v) => (v === 1 ? 1 : 0))).join(',') === clue.join(',');
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        if (r < cc && c < rc) {
          cells.push({ bg: 'transparent' });
          continue;
        }
        if (r < cc) {
          const x = c - rc;
          const clue = s.colClues[x]!;
          const k = r - (cc - clue.length);
          const ok = lineDone(
            clue,
            Array.from({ length: s.h }, (_, y) => s.cells[y * s.w + x]!),
          );
          cells.push({
            text: k >= 0 ? String(clue[k]) : '',
            bg: x % 2 ? '#EEF2FF' : '#E0E7FF',
            fg: ok ? '#94A3B8' : '#312E81',
            bold: true,
          });
          continue;
        }
        const y = r - cc;
        if (c < rc) {
          const clue = s.rowClues[y]!;
          const k = c - (rc - clue.length);
          const ok = lineDone(clue, s.cells.slice(y * s.w, y * s.w + s.w));
          cells.push({
            text: k >= 0 ? String(clue[k]) : '',
            bg: y % 2 ? '#EEF2FF' : '#E0E7FF',
            fg: ok ? '#94A3B8' : '#312E81',
            bold: true,
          });
          continue;
        }
        const x = c - rc;
        const i = y * s.w + x;
        const v = s.cells[i]!;
        cells.push({
          text: v === 2 && !solved ? '✕' : '',
          bg: v === 1 ? (solved ? ink : '#1E1B4B') : solved ? '#FFFFFF' : '#F8FAFC',
          fg: '#A5B4FC',
          action: done ? undefined : { cell: i },
          alt: done ? undefined : { cell: i, as: 'mark' },
          edges: {
            t: y % 5 === 0,
            l: x % 5 === 0,
            r: x === s.w - 1,
            b: y === s.h - 1,
          },
        });
      }
    return {
      status: done
        ? undefined
        : s.assist
          ? 'Numbers tell the runs of filled squares in each row and column'
          : 'No checking on Impossible: press Check when you think it’s right',
      stats: [
        { label: 'Time', value: clock(t) },
        {
          label: s.assist ? 'Lives' : 'Mode',
          value: s.assist
            ? '❤'.repeat(Math.max(0, Math.min(8, s.maxMistakes - s.mistakes))) || '0'
            : 'No hints',
        },
      ],
      grids: [{ cols, rows, cells, gap: 1, bg: '#C7D2FE', fontScale: 0.55 }],
      controls: done
        ? []
        : [
            {
              label: '■ Fill',
              action: { mode: 'fill' },
              selected: s.mode === 'fill',
              tone: 'primary',
            },
            { label: '✕ Mark empty', action: { mode: 'mark' }, selected: s.mode === 'mark' },
            ...(s.assist
              ? []
              : [{ label: 'Check', action: { check: true }, tone: 'good' as const }]),
          ],
      keys: { f: { mode: 'fill' }, x: { mode: 'mark' } },
      clock: true,
    };
  },
};

// ================================================================ Block fit

/** Shapes as cell offsets [row, col]. */
const BF_SHAPES: number[][][] = [
  [[0, 0]],
  [
    [0, 0],
    [0, 1],
  ],
  [
    [0, 0],
    [1, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [1, 0],
    [1, 1],
  ],
  [
    [0, 1],
    [1, 0],
    [1, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [1, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [0, 3],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [2, 1],
    [2, 2],
  ],
  [
    [0, 2],
    [1, 2],
    [2, 0],
    [2, 1],
    [2, 2],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 1],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [0, 3],
    [0, 4],
  ],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 0],
  ],
  [
    [0, 0],
    [0, 1],
    [0, 2],
    [1, 0],
    [1, 1],
    [1, 2],
    [2, 0],
    [2, 1],
    [2, 2],
  ],
  [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, 2],
    [2, 1],
  ],
  [
    [0, 0],
    [1, 1],
    [2, 2],
  ],
];
const BF_COLORS = [
  '#F43F5E',
  '#F97316',
  '#EAB308',
  '#22C55E',
  '#06B6D4',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
];
export const BLOCKFIT_STONE = -1;

export interface BlockFitState {
  n: number;
  /** 0 empty, colour index + 1, or -1 stone. */
  board: number[];
  tray: ({ k: number; color: number } | null)[];
  sel: number | null;
  rng: number;
  score: number;
  lines: number;
  combo: number;
  placed: number;
  target: number;
  /** Shapes this level draws from. */
  shapes: number;
  /** Impossible: a stone lands every few turns. */
  stoneEvery: number | null;
  over: boolean;
  difficulty: Difficulty;
  lastT: number;
}

function bfFits(s: BlockFitState, k: number, at: number): boolean {
  const r0 = Math.floor(at / s.n);
  const c0 = at % s.n;
  return BF_SHAPES[k]!.every(([dr, dc]) => {
    const r = r0 + dr!;
    const c = c0 + dc!;
    return r < s.n && c < s.n && s.board[r * s.n + c] === 0;
  });
}
const bfAnyFit = (s: BlockFitState) =>
  s.tray.some((p) => p && s.board.some((_, at) => bfFits(s, p.k, at)));
function bfDeal(s: BlockFitState) {
  s.tray = [0, 1, 2].map(() => {
    let r: number;
    [r, s.rng] = rngNext(s.rng);
    const k = Math.floor(r * s.shapes);
    [r, s.rng] = rngNext(s.rng);
    return { k, color: Math.floor(r * BF_COLORS.length) };
  });
}

const blockfit: SoloRules<BlockFitState> = {
  create(seed, difficulty) {
    const s: BlockFitState = {
      n: byLevel(difficulty, 9, 9, 8, 8, 8, 8),
      board: [],
      tray: [],
      sel: null,
      rng: seed >>> 0,
      score: 0,
      lines: 0,
      combo: 0,
      placed: 0,
      target: byLevel(difficulty, 300, 600, 1200, 2000, 3000, 4000),
      shapes: byLevel(difficulty, 10, 12, 15, 17, 19, 20),
      stoneEvery: byLevel<number | null>(difficulty, null, null, null, null, 8, 5),
      over: false,
      difficulty,
      lastT: 0,
    };
    s.board = Array(s.n * s.n).fill(0);
    bfDeal(s);
    return s;
  },
  apply(s, a) {
    if (s.over) fail('No more moves');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    if (a?.end) {
      n.over = true;
      return n;
    }
    if (a?.select !== undefined) {
      const k = isInt(a.select, 0, 2) ? a.select : fail('Pick a piece');
      if (!n.tray[k]) fail('That piece is used');
      n.sel = n.sel === k ? null : k;
      return n;
    }
    const k = a?.piece !== undefined ? a.piece : n.sel;
    const p = isInt(k, 0, 2) && n.tray[k] ? n.tray[k]! : fail('Pick a piece first');
    const at = isInt(a?.at, 0, n.n * n.n - 1) ? a.at : fail('Pick a square');
    if (!bfFits(n, p.k, at)) fail('It doesn’t fit there');
    const r0 = Math.floor(at / n.n);
    const c0 = at % n.n;
    for (const [dr, dc] of BF_SHAPES[p.k]!) n.board[(r0 + dr!) * n.n + c0 + dc!] = p.color + 1;
    n.score += BF_SHAPES[p.k]!.length;
    n.tray[k as number] = null;
    n.sel = null;
    n.placed += 1;
    // Clear full rows and columns together.
    const full: number[] = [];
    let cleared = 0;
    for (let r = 0; r < n.n; r++)
      if (Array.from({ length: n.n }, (_, c) => n.board[r * n.n + c]).every((v) => v !== 0)) {
        cleared++;
        for (let c = 0; c < n.n; c++) full.push(r * n.n + c);
      }
    for (let c = 0; c < n.n; c++)
      if (Array.from({ length: n.n }, (_, r) => n.board[r * n.n + c]).every((v) => v !== 0)) {
        cleared++;
        for (let r = 0; r < n.n; r++) full.push(r * n.n + c);
      }
    for (const i of full) n.board[i] = 0;
    if (cleared) {
      n.combo += 1;
      n.lines += cleared;
      n.score += cleared * n.n * 2 * cleared + (n.combo > 1 ? n.combo * 10 : 0);
    } else n.combo = 0;
    // Expert and Impossible: a stone drops on a random empty square every few placements.
    if (n.stoneEvery && n.placed % n.stoneEvery === 0) {
      const empty = n.board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
      if (empty.length) {
        let r: number;
        [r, n.rng] = rngNext(n.rng);
        n.board[empty[Math.floor(r * empty.length)]!] = BLOCKFIT_STONE;
      }
    }
    if (n.tray.every((x) => !x)) bfDeal(n);
    if (!bfAnyFit(n)) n.over = true;
    return n;
  },
  status(s) {
    return {
      done: s.over,
      won: s.score >= s.target,
      score: s.score,
      summary: `${s.score} points · ${s.lines} lines`,
    };
  },
  scene(s, t) {
    const sel = s.sel !== null ? s.tray[s.sel] : null;
    const board: SceneCell[] = s.board.map((v, i) => {
      const fits = sel ? bfFits(s, sel.k, i) : false;
      return {
        bg: v === BLOCKFIT_STONE ? '#475569' : v ? BF_COLORS[v - 1] : fits ? '#E0E7FF' : '#F1F5F9',
        text: v === BLOCKFIT_STONE ? '🪨' : '',
        ring: fits ? '#818CF8' : undefined,
        action: sel && !s.over ? { at: i } : undefined,
      };
    });
    const trayGrids = s.tray.map((p, k) => {
      const cells: SceneCell[] = Array.from({ length: 25 }, () => ({ bg: 'transparent' }));
      if (p)
        for (const [dr, dc] of BF_SHAPES[p.k]!)
          cells[dr! * 5 + dc!] = {
            bg: BF_COLORS[p.color],
            action: s.over ? undefined : { select: k },
            ring: s.sel === k ? '#1E1B4B' : undefined,
          };
      return {
        cols: 5,
        rows: 5,
        gap: 2,
        cells: cells.map((c) => ({
          ...c,
          action: c.action ?? (p && !s.over ? { select: k } : undefined),
        })),
        label: s.sel === k ? 'Selected' : ' ',
      };
    });
    return {
      status: s.over
        ? undefined
        : sel
          ? 'Tap the board where the top-left of the piece goes'
          : 'Pick a piece below, then place it. Fill rows or columns to clear them',
      stats: [
        { label: 'Score', value: String(s.score) },
        {
          label: 'Goal',
          value: String(s.target),
          color: s.score >= s.target ? SCENE.good : undefined,
        },
        { label: 'Lines', value: String(s.lines) },
        { label: 'Time', value: clock(t) },
      ],
      grids: [{ cols: s.n, rows: s.n, cells: board, gap: 3, bg: '#CBD5E1' }, ...trayGrids],
      controls: s.over ? [] : [{ label: 'Finish', action: { end: true }, tone: 'plain' }],
      keys: { '1': { select: 0 }, '2': { select: 1 }, '3': { select: 2 } },
    };
  },
};

// ================================================================ Maze runner

export interface MazeState {
  w: number;
  h: number;
  /** Open sides per cell: bit 1 up, 2 right, 4 down, 8 left. */
  open: number[];
  pos: number;
  exit: number;
  keys: number[];
  got: number[];
  /** Squares you can see around you (null = the whole maze). */
  fog: number | null;
  seen: boolean[];
  steps: number;
  shortest: number;
  limitMs: number | null;
  ended: 'won' | 'timeout' | null;
  difficulty: Difficulty;
  lastT: number;
}
const MAZE_DIRS: Record<string, [number, number, number, number]> = {
  up: [-1, 0, 1, 4],
  right: [0, 1, 2, 8],
  down: [1, 0, 4, 1],
  left: [0, -1, 8, 2],
};
function mazeBfs(s: Pick<MazeState, 'w' | 'h' | 'open'>, from: number): number[] {
  const dist = Array(s.w * s.h).fill(-1) as number[];
  dist[from] = 0;
  const q = [from];
  while (q.length) {
    const i = q.shift()!;
    for (const [dr, dc, bit] of Object.values(MAZE_DIRS)) {
      if (!(s.open[i]! & bit)) continue;
      const j = (Math.floor(i / s.w) + dr) * s.w + (i % s.w) + dc;
      if (dist[j] === -1) {
        dist[j] = dist[i]! + 1;
        q.push(j);
      }
    }
  }
  return dist;
}
function mazeReveal(s: MazeState) {
  if (s.fog === null) return;
  const r0 = Math.floor(s.pos / s.w);
  const c0 = s.pos % s.w;
  for (let r = r0 - s.fog; r <= r0 + s.fog; r++)
    for (let c = c0 - s.fog; c <= c0 + s.fog; c++)
      if (r >= 0 && c >= 0 && r < s.h && c < s.w) s.seen[r * s.w + c] = true;
}

const maze: SoloRules<MazeState> = {
  create(seed, difficulty) {
    const n = byLevel(difficulty, 7, 9, 13, 17, 21, 25);
    const w = n;
    const h = n;
    const rand = seededRandom(seed);
    const open = Array(w * h).fill(0) as number[];
    // Depth-first carving makes a "perfect" maze: exactly one path between any two squares.
    const seen = Array(w * h).fill(false);
    const stack = [0];
    seen[0] = true;
    while (stack.length) {
      const i = stack[stack.length - 1]!;
      const r = Math.floor(i / w);
      const c = i % w;
      const opts = Object.values(MAZE_DIRS).filter(([dr, dc]) => {
        const rr = r + dr;
        const cc = c + dc;
        return rr >= 0 && cc >= 0 && rr < h && cc < w && !seen[rr * w + cc];
      });
      if (!opts.length) {
        stack.pop();
        continue;
      }
      const [dr, dc, bit, back] = opts[Math.floor(rand() * opts.length)]!;
      const j = (r + dr) * w + c + dc;
      open[i] = open[i]! | bit;
      open[j] = open[j]! | back;
      seen[j] = true;
      stack.push(j);
    }
    // Hard and up: knock a few extra walls through so there are loops to get lost in.
    const loops = byLevel(difficulty, 0, 0, 0, 4, 10, 18);
    for (let k = 0; k < loops; k++) {
      const i = Math.floor(rand() * w * h);
      if (i % w < w - 1) {
        open[i] = open[i]! | 2;
        open[i + 1] = open[i + 1]! | 8;
      }
    }
    const exit = w * h - 1;
    const dist = mazeBfs({ w, h, open }, 0);
    // Keys sit far from the start, in dead ends when possible.
    const keyCount = byLevel(difficulty, 0, 0, 0, 1, 2, 3);
    const far = dist
      .map((d, i) => ({ d, i }))
      .filter((x) => x.i !== exit && x.i !== 0)
      .sort((a, b) => b.d - a.d)
      .slice(0, Math.max(keyCount * 6, 6));
    const keys = shuffle(far, rand)
      .slice(0, keyCount)
      .map((x) => x.i);
    // Shortest walk: start → every key (in the best order) → exit.
    let shortest = Infinity;
    const perms = (xs: number[]): number[][] =>
      xs.length <= 1
        ? [xs]
        : xs.flatMap((x, k) => perms(xs.filter((_, j) => j !== k)).map((p) => [x, ...p]));
    for (const order of perms(keys)) {
      let total = 0;
      let at = 0;
      for (const k of [...order, exit]) {
        total += mazeBfs({ w, h, open }, at)[k]!;
        at = k;
      }
      shortest = Math.min(shortest, total);
    }
    const fog = byLevel<number | null>(difficulty, null, null, null, null, 2, 1);
    const s: MazeState = {
      w,
      h,
      open,
      pos: 0,
      exit,
      keys,
      got: [],
      fog,
      seen: Array(w * h).fill(fog === null),
      steps: 0,
      shortest,
      limitMs: byLevel<number | null>(difficulty, null, null, null, null, 240_000, 180_000),
      ended: null,
      difficulty,
      lastT: 0,
    };
    mazeReveal(s);
    return s;
  },
  apply(s, a) {
    if (s.ended) fail('The maze is finished');
    const t = tOf(a);
    const n = clone(s);
    n.lastT = Math.max(n.lastT, t);
    if (n.limitMs !== null && t > n.limitMs) {
      n.ended = 'timeout';
      return n;
    }
    if (a?.tick) {
      if (n.limitMs === null || t < n.limitMs - 250) fail('There is still time');
      n.ended = 'timeout';
      return n;
    }
    const d = typeof a?.dir === 'string' ? MAZE_DIRS[a.dir] : undefined;
    if (!d) fail('Pick a direction');
    const [dr, dc, bit] = d!;
    // Runs: a move can go several squares in one direction (until a junction or wall).
    const steps = isInt(a?.n, 1, 50) ? a.n : 1;
    for (let k = 0; k < steps; k++) {
      if (!(n.open[n.pos]! & bit)) {
        if (k === 0) fail('A wall is in the way');
        break;
      }
      n.pos = (Math.floor(n.pos / n.w) + dr) * n.w + (n.pos % n.w) + dc;
      n.steps += 1;
      if (n.keys.includes(n.pos) && !n.got.includes(n.pos)) n.got.push(n.pos);
      mazeReveal(n);
    }
    if (n.pos === n.exit && n.got.length === n.keys.length) n.ended = 'won';
    return n;
  },
  status(s) {
    const won = s.ended === 'won';
    const base = byLevel(s.difficulty, 300, 500, 900, 1500, 2400, 4000);
    return {
      done: s.ended !== null,
      won,
      score: won
        ? Math.max(50, base - secs(s.lastT) * 2 - Math.max(0, s.steps - s.shortest) * 3)
        : 0,
      summary: won
        ? `Out in ${s.steps} steps (best ${s.shortest}) · ${clock(s.lastT)}`
        : s.ended === 'timeout'
          ? 'Lost in the dark'
          : `${s.steps} steps`,
    };
  },
  scene(s, t) {
    const exitOpen = s.got.length === s.keys.length;
    const cells: SceneCell[] = s.open.map((o, i) => {
      const r = Math.floor(i / s.w);
      const c = i % s.w;
      const visible = s.seen[i]!;
      const near =
        s.fog === null ||
        (Math.abs(r - Math.floor(s.pos / s.w)) <= s.fog && Math.abs(c - (s.pos % s.w)) <= s.fog);
      return {
        text:
          i === s.pos
            ? '🧭'
            : !visible
              ? ''
              : i === s.exit
                ? exitOpen
                  ? '🚪'
                  : '🔒'
                : s.keys.includes(i) && !s.got.includes(i)
                  ? '🔑'
                  : '',
        bg: !visible ? '#0F172A' : i === s.pos ? '#FDE68A' : near ? '#ECFEFF' : '#CBD5E1',
        edges: visible ? { t: !(o & 1), r: !(o & 2), b: !(o & 4), l: !(o & 8) } : undefined,
      };
    });
    return {
      status: s.ended
        ? undefined
        : s.keys.length && !exitOpen
          ? `Collect ${s.keys.length - s.got.length} more key${s.keys.length - s.got.length === 1 ? '' : 's'}, then find the door`
          : 'Find the door. Arrow keys or the buttons move you',
      stats: [
        { label: 'Steps', value: String(s.steps) },
        ...(s.keys.length ? [{ label: 'Keys', value: `${s.got.length}/${s.keys.length}` }] : []),
        {
          label: s.limitMs ? 'Time left' : 'Time',
          value: clock(s.limitMs ? Math.max(0, s.limitMs - t) : t),
        },
      ],
      grids: [{ cols: s.w, rows: s.h, cells, gap: 0, bg: '#0F172A', fontScale: 0.7 }],
      controls: [
        { label: '←', action: { dir: 'left' } },
        { label: '↑', action: { dir: 'up' } },
        { label: '↓', action: { dir: 'down' } },
        { label: '→', action: { dir: 'right' } },
      ],
      keys: {
        ArrowUp: { dir: 'up' },
        ArrowDown: { dir: 'down' },
        ArrowLeft: { dir: 'left' },
        ArrowRight: { dir: 'right' },
        w: { dir: 'up' },
        s: { dir: 'down' },
        a: { dir: 'left' },
        d: { dir: 'right' },
      },
      clock: true,
      tickMs: s.limitMs ? Math.max(50, s.limitMs - t + 50) : undefined,
      tickAction: s.limitMs ? { tick: true } : undefined,
    };
  },
};

// ================================================================ Word connect

export interface WordConnectState {
  letters: string[];
  targets: string[];
  found: boolean[];
  /** Letters shown by hints, per target. */
  shown: number[][];
  typing: number[];
  hints: number;
  hintLeft: number;
  misses: number;
  /** Extra real words found that aren't on the board. */
  bonus: string[];
  last: { word: string; ok: 'found' | 'bonus' | 'again' | 'no' } | null;
  limitMs: number | null;
  timeUp: boolean;
  difficulty: Difficulty;
  lastT: number;
}
const countLetters = (w: string) => {
  const m = new Map<string, number>();
  for (const ch of w) m.set(ch, (m.get(ch) ?? 0) + 1);
  return m;
};
const madeFrom = (w: string, pool: Map<string, number>) => {
  const need = countLetters(w);
  for (const [ch, k] of need) if ((pool.get(ch) ?? 0) < k) return false;
  return true;
};

const wordconnect: SoloRules<WordConnectState> = {
  create(seed, difficulty) {
    const rand = seededRandom(seed);
    const len = byLevel(difficulty, 4, 5, 6, 6, 7, 7);
    const minLen = byLevel(difficulty, 3, 3, 3, 3, 3, 4);
    const want = byLevel(difficulty, 4, 6, 8, 10, 12, 12);
    const candidates = shuffle([...commonWords(len)], rand);
    let best: { letters: string; targets: string[] } | null = null;
    for (const root of candidates.slice(0, 80)) {
      const pool = countLetters(root);
      const targets: string[] = [];
      for (let L = minLen; L <= len; L++)
        for (const w of commonWords(L)) if (madeFrom(w, pool)) targets.push(w);
      if (!best || targets.length > best.targets.length) best = { letters: root, targets };
      if (targets.length >= want) break;
    }
    // Longest words first, then a mix; never more than the level asks for.
    const all = best!.targets;
    const root = best!.letters;
    const rest = shuffle(
      all.filter((w) => w !== root),
      rand,
    );
    const targets = [root, ...rest]
      .slice(0, want)
      .sort((a, b) => a.length - b.length || a.localeCompare(b));
    return {
      letters: shuffle([...root], rand),
      targets,
      found: targets.map(() => false),
      shown: targets.map(() => []),
      typing: [],
      hints: 0,
      hintLeft: byLevel(difficulty, 6, 4, 3, 2, 1, 0),
      misses: 0,
      bonus: [],
      last: null,
      limitMs: byLevel<number | null>(difficulty, null, null, null, null, 240_000, 150_000),
      timeUp: false,
      difficulty,
      lastT: 0,
    };
  },
  apply(s, a) {
    if (wordconnect.status(s).done) fail('The puzzle is finished');
    const t = tOf(a);
    const n = clone(s);
    n.lastT = Math.max(n.lastT, t);
    if (n.limitMs !== null && t > n.limitMs) {
      n.timeUp = true;
      return n;
    }
    if (a?.tick) {
      if (n.limitMs === null || t < n.limitMs - 250) fail('There is still time');
      n.timeUp = true;
      return n;
    }
    if (a?.shuffle) {
      const [r] = rngNext((n.lastT + n.letters.length * 31) >>> 0);
      const k = 1 + Math.floor(r * (n.letters.length - 1));
      n.letters = [...n.letters.slice(k), ...n.letters.slice(0, k)].reverse();
      n.typing = [];
      return n;
    }
    if (a?.tap !== undefined) {
      const k = isInt(a.tap, 0, n.letters.length - 1) ? a.tap : fail('Pick a letter');
      if (n.typing.includes(k)) {
        // Tapping the last letter again takes it back.
        if (n.typing[n.typing.length - 1] === k) n.typing.pop();
        return n;
      }
      n.typing.push(k);
      return n;
    }
    if (a?.back) {
      n.typing.pop();
      return n;
    }
    if (a?.clear) {
      n.typing = [];
      return n;
    }
    if (a?.hint) {
      if (n.hintLeft <= 0) fail('No hints left');
      const k = n.found.findIndex((f, j) => !f && n.shown[j]!.length < n.targets[j]!.length - 1);
      if (k < 0) fail('Nothing to hint');
      const next = [...Array(n.targets[k]!.length).keys()].find((p) => !n.shown[k]!.includes(p))!;
      n.shown[k]!.push(next);
      n.hints += 1;
      n.hintLeft -= 1;
      return n;
    }
    // A word: typed on a keyboard ({word}) or the tapped letters ({submit}).
    const word = (
      typeof a?.word === 'string'
        ? a.word
        : a?.submit
          ? n.typing.map((k) => n.letters[k]).join('')
          : ''
    )
      .toUpperCase()
      .trim();
    if (!word) fail('Make a word');
    if (word.length > n.letters.length || !madeFrom(word, countLetters(n.letters.join(''))))
      fail('Use the letters on the wheel');
    n.typing = [];
    const k = n.targets.indexOf(word);
    if (k >= 0) {
      n.last = { word, ok: n.found[k] ? 'again' : 'found' };
      n.found[k] = true;
    } else if (word.length >= 3 && isCommonWord(word)) {
      n.last = { word, ok: n.bonus.includes(word) ? 'again' : 'bonus' };
      if (!n.bonus.includes(word)) n.bonus.push(word);
    } else {
      n.last = { word, ok: 'no' };
      n.misses += 1;
    }
    return n;
  },
  status(s) {
    const found = s.found.filter(Boolean).length;
    const won = found === s.targets.length;
    const base = byLevel(s.difficulty, 300, 500, 900, 1400, 2200, 3600);
    return {
      done: won || s.timeUp,
      won,
      score: won
        ? Math.max(100, base + s.bonus.length * 25 - secs(s.lastT) - s.hints * 40 - s.misses * 5)
        : found * 20 + s.bonus.length * 10,
      summary: won
        ? `All ${s.targets.length} words${s.bonus.length ? ` + ${s.bonus.length} bonus` : ''} in ${clock(s.lastT)}`
        : `${found}/${s.targets.length} words`,
    };
  },
  scene(s, t) {
    const done = wordconnect.status(s).done;
    const typed = s.typing.map((k) => s.letters[k]).join('');
    const maxLen = Math.max(...s.targets.map((w) => w.length));
    // More than five words: two columns of words, so the board stays compact.
    const two = s.targets.length > 5;
    const half = Math.ceil(s.targets.length / 2);
    const cols = two ? maxLen * 2 + 1 : maxLen;
    const rows = two ? half : s.targets.length;
    const cells: SceneCell[] = Array.from({ length: cols * rows }, () => ({ bg: 'transparent' }));
    s.targets.forEach((w, j) => {
      const row = two ? j % half : j;
      const col0 = two && j >= half ? maxLen + 1 : 0;
      for (let p = 0; p < maxLen; p++) {
        const ch = w[p];
        const at = row * cols + col0 + p;
        const show = s.found[j] || s.shown[j]!.includes(p) || (done && !s.found[j]);
        if (ch !== undefined)
          cells[at] = {
            text: show ? ch : '',
            bg: s.found[j] ? '#22C55E' : done ? '#FCA5A5' : '#FFFFFF',
            fg: s.found[j] ? '#FFFFFF' : '#0F172A',
            bold: true,
          };
      }
    });
    return {
      status: done
        ? undefined
        : s.last
          ? s.last.ok === 'found'
            ? `✓ ${s.last.word}`
            : s.last.ok === 'bonus'
              ? `★ Bonus word: ${s.last.word}`
              : s.last.ok === 'again'
                ? `${s.last.word} is already found`
                : `${s.last.word} isn’t one of the words`
          : 'Join the letters to make every word on the board',
      statusTone:
        s.last?.ok === 'found' || s.last?.ok === 'bonus'
          ? 'good'
          : s.last?.ok === 'no'
            ? 'bad'
            : 'info',
      stats: [
        { label: 'Words', value: `${s.found.filter(Boolean).length}/${s.targets.length}` },
        { label: 'Bonus', value: String(s.bonus.length) },
        {
          label: s.limitMs ? 'Time left' : 'Time',
          value: clock(s.limitMs ? Math.max(0, s.limitMs - t) : t),
        },
      ],
      grids: [{ cols, rows, cells, gap: 3, fontScale: 0.55 }],
      prompt: done ? undefined : typed || ' ',
      buttons: done
        ? []
        : s.letters.map((ch, k) => ({
            label: ch,
            action: { tap: k },
            selected: s.typing.includes(k),
            tone: 'plain' as const,
          })),
      buttonLayout: 'wheel',
      controls: done
        ? []
        : [
            { label: '⌫', action: { back: true } },
            { label: '🔀 Shuffle', action: { shuffle: true } },
            ...(s.hintLeft > 0
              ? [{ label: `💡 Hint (${s.hintLeft})`, action: { hint: true } }]
              : []),
            {
              label: 'Enter ✓',
              action: { submit: true },
              tone: 'primary' as const,
              disabled: typed.length < 3,
            },
          ],
      input: done
        ? undefined
        : { placeholder: 'Or type a word', key: 'word', maxLength: 7, submitLabel: 'Try' },
      clock: true,
      tickMs: s.limitMs ? Math.max(50, s.limitMs - t + 50) : undefined,
      tickAction: s.limitMs ? { tick: true } : undefined,
    };
  },
};

export const NEW_PUZZLE_RULES: Record<string, SoloRules> = {
  nonogram,
  blockfit,
  maze,
  wordconnect,
  ...Object.fromEntries(JIGDI_VARIANT_IDS.map((v) => [`jigdi/${v}`, jigdiRules(v)])),
};
