/**
 * Single-player games for the Games hub (docs/games-hub.md). Each is a pure state machine:
 * `create(seed, difficulty)` deals the same game every time, `apply()` takes one player action
 * (stamped with `t`, milliseconds of play since the start), `status()` scores it and `scene()`
 * draws it. The phone and the web play on the device; the server replays the action log with
 * the same rules before it records a score, so a score can't be made up.
 */
import { MEMORY_FACES_HUB, CROSSWORD_WORDS } from './games-hub-content.js';
import { WORD_BANK } from './games-content.js';
import { GameMoveError, seededRandom, shuffle } from './games-rules.js';
import { SCENE, type Scene, type SceneCell } from './games-scene.js';

/**
 * Six levels for every game (Kunal, 2026-12-18). Easy, Medium and Hard keep the numbers they
 * always had, so saved games replay the same. Impossible changes how a game plays, not only
 * its clock (docs/games-hub.md → Difficulty).
 */
export const DIFFICULTIES = ['beginner', 'easy', 'medium', 'hard', 'expert', 'impossible'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  beginner: 'Beginner',
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
  impossible: 'Impossible',
};
export const DIFFICULTY_EMOJI: Record<Difficulty, string> = {
  beginner: '🌱',
  easy: '🙂',
  medium: '😎',
  hard: '🔥',
  expert: '💎',
  impossible: '💀',
};
/** Badge colours per level (Impossible has its own dark-red look). */
export const DIFFICULTY_COLORS: Record<Difficulty, [string, string]> = {
  beginner: ['#22C55E', '#14B8A6'],
  easy: ['#38BDF8', '#6366F1'],
  medium: ['#8B5CF6', '#EC4899'],
  hard: ['#F97316', '#EF4444'],
  expert: ['#06B6D4', '#7C3AED'],
  impossible: ['#7F1D1D', '#111827'],
};
/** 0 (beginner) to 5 (impossible). */
export const difficultyRank = (d: Difficulty): number => Math.max(0, DIFFICULTIES.indexOf(d));
/** One value per level: beginner, easy, medium, hard, expert, impossible. */
export const byLevel = <T>(d: Difficulty, b: T, e: T, m: T, h: T, x: T, i: T): T =>
  [b, e, m, h, x, i][difficultyRank(d)]!;

export interface SoloStatus {
  done: boolean;
  won: boolean;
  /** Higher is better, for every game. */
  score: number;
  /** A few words for the result screen ("Solved in 4:12", "2048 reached"). */
  summary: string;
}

export interface SoloRules<S = any> {
  create(seed: number, difficulty: Difficulty): S;
  /** One player action; throws GameMoveError when it isn't allowed. Must not mutate `s`. */
  apply(s: S, action: any): S;
  status(s: S): SoloStatus;
  /** `t` = milliseconds of play so far (for clocks). */
  scene(s: S, t: number): Scene;
}

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const fail = (msg: string): never => {
  throw new GameMoveError(msg);
};
export const tOf = (a: unknown): number => {
  const t = (a as { t?: unknown } | null)?.t;
  return typeof t === 'number' && Number.isFinite(t) && t >= 0 ? t : 0;
};
export const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const cell = (v: unknown, n: number): number => (isInt(v, 0, n - 1) ? v : fail('Pick a square'));

/** One step of the seeded generator, for randomness during play. Returns [value, nextState]. */
export function rngNext(a: number): [number, number] {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, a];
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const secs = (ms: number) => Math.floor(ms / 1000);
const pick = byLevel;
const ARROWS: Record<string, unknown> = {
  ArrowUp: { dir: 'up' },
  ArrowDown: { dir: 'down' },
  ArrowLeft: { dir: 'left' },
  ArrowRight: { dir: 'right' },
  w: { dir: 'up' },
  s: { dir: 'down' },
  a: { dir: 'left' },
  d: { dir: 'right' },
};
const arrowControls = () => [
  { label: '←', action: { dir: 'left' } },
  { label: '↑', action: { dir: 'up' } },
  { label: '↓', action: { dir: 'down' } },
  { label: '→', action: { dir: 'right' } },
];
type Dir = 'up' | 'down' | 'left' | 'right';
const dirOf = (a: unknown): Dir => {
  const d = (a as { dir?: unknown })?.dir;
  return d === 'up' || d === 'down' || d === 'left' || d === 'right' ? d : fail('Pick a direction');
};

// ---------------------------------------------------------------- Sudoku

/** Counts solutions of a Sudoku grid (0 = empty), stopping at `limit`. */
export function sudokuCount(grid: number[], limit = 2): number {
  const g = [...grid];
  const rows = Array(9).fill(0);
  const cols = Array(9).fill(0);
  const boxes = Array(9).fill(0);
  for (let i = 0; i < 81; i++) {
    const v = g[i]!;
    if (!v) continue;
    const bit = 1 << v;
    const r = Math.floor(i / 9);
    const c = i % 9;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    if (rows[r] & bit || cols[c] & bit || boxes[b] & bit) return 0;
    rows[r] |= bit;
    cols[c] |= bit;
    boxes[b] |= bit;
  }
  let count = 0;
  const solve = (): boolean => {
    // Most constrained empty cell first.
    let best = -1;
    let bestMask = 0;
    let bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const r = Math.floor(i / 9);
      const c = i % 9;
      const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
      const mask = ~(rows[r] | cols[c] | boxes[b]) & 0x3fe;
      let n = 0;
      for (let m = mask; m; m &= m - 1) n++;
      if (n < bestN) {
        best = i;
        bestMask = mask;
        bestN = n;
        if (n <= 1) break;
      }
    }
    if (best < 0) {
      count++;
      return count >= limit;
    }
    const r = Math.floor(best / 9);
    const c = best % 9;
    const b = Math.floor(r / 3) * 3 + Math.floor(c / 3);
    for (let v = 1; v <= 9; v++) {
      const bit = 1 << v;
      if (!(bestMask & bit)) continue;
      g[best] = v;
      rows[r] |= bit;
      cols[c] |= bit;
      boxes[b] |= bit;
      if (solve()) return true;
      g[best] = 0;
      rows[r] &= ~bit;
      cols[c] &= ~bit;
      boxes[b] &= ~bit;
    }
    return false;
  };
  solve();
  return count;
}

/** A Sudoku with exactly one solution: [puzzle, solution]. */
export function makeSudoku(seed: number, difficulty: Difficulty): [number[], number[]] {
  const rand = seededRandom(seed);
  const sol = Array(81).fill(0) as number[];
  const ok = (i: number, v: number) => {
    const r = Math.floor(i / 9);
    const c = i % 9;
    for (let k = 0; k < 9; k++) if (sol[r * 9 + k] === v || sol[k * 9 + c] === v) return false;
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;
    for (let y = 0; y < 3; y++)
      for (let x = 0; x < 3; x++) if (sol[(br + y) * 9 + bc + x] === v) return false;
    return true;
  };
  const fill = (i: number): boolean => {
    if (i === 81) return true;
    for (const v of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rand)) {
      if (!ok(i, v)) continue;
      sol[i] = v;
      if (fill(i + 1)) return true;
      sol[i] = 0;
    }
    return false;
  };
  fill(0);
  const clues = pick(difficulty, 46, 40, 32, 27, 24, 22);
  const puzzle = [...sol];
  let filled = 81;
  for (const i of shuffle(
    Array.from({ length: 81 }, (_, k) => k),
    rand,
  )) {
    if (filled <= clues) break;
    const keep = puzzle[i]!;
    puzzle[i] = 0;
    if (sudokuCount(puzzle) !== 1) puzzle[i] = keep;
    else filled--;
  }
  return [puzzle, sol];
}

export interface SudokuState {
  puzzle: number[];
  solution: number[];
  grid: number[];
  sel: number | null;
  mistakes: number;
  maxMistakes: number;
  lastT: number;
  difficulty: Difficulty;
}
export const SUDOKU_MAX_MISTAKES = 5;

/** Draws a Sudoku grid (shared with Team Sudoku). */
export function sudokuGrid(
  s: Pick<SudokuState, 'puzzle' | 'grid' | 'sel'>,
  colorOf?: (i: number) => string | undefined,
): SceneCell[] {
  const selVal = s.sel !== null ? s.grid[s.sel] : 0;
  return s.grid.map((v, i) => {
    const r = Math.floor(i / 9);
    const c = i % 9;
    const same = s.sel !== null && (Math.floor(s.sel / 9) === r || s.sel % 9 === c);
    const given = s.puzzle[i] !== 0;
    return {
      text: v ? String(v) : '',
      bg: i === s.sel ? '#C7D2FE' : v && v === selVal ? '#E0E7FF' : same ? '#F1F5F9' : '#FFFFFF',
      fg: given ? SCENE.ink : (colorOf?.(i) ?? '#4F46E5'),
      bold: given,
      action: { sel: i },
      edges: { t: r % 3 === 0, l: c % 3 === 0, b: r === 8, r: c === 8 },
    };
  });
}

const sudoku: SoloRules<SudokuState> = {
  create(seed, difficulty) {
    const [puzzle, solution] = makeSudoku(seed, difficulty);
    return {
      puzzle,
      solution,
      grid: [...puzzle],
      sel: null,
      mistakes: 0,
      // Expert allows 3 mistakes, Impossible only 1 (the second ends it).
      maxMistakes: pick(difficulty, 5, 5, 5, 5, 3, 2),
      lastT: 0,
      difficulty,
    };
  },
  apply(s, a) {
    if (sudoku.status(s).done) fail('This puzzle is finished');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    if (a?.sel !== undefined) {
      n.sel = cell(a.sel, 81);
      return n;
    }
    if (a?.move) {
      if (n.sel === null) n.sel = 40;
      const d = dirOf({ dir: a.move });
      const r = Math.floor(n.sel / 9);
      const c = n.sel % 9;
      n.sel =
        d === 'up'
          ? ((r + 8) % 9) * 9 + c
          : d === 'down'
            ? ((r + 1) % 9) * 9 + c
            : d === 'left'
              ? r * 9 + ((c + 8) % 9)
              : r * 9 + ((c + 1) % 9);
      return n;
    }
    if (a?.num !== undefined) {
      const v = isInt(a.num, 1, 9) ? a.num : fail('Pick a number from 1 to 9');
      if (n.sel === null) fail('Pick a square first');
      if (n.puzzle[n.sel!] !== 0 || n.grid[n.sel!] !== 0) fail('That square is already filled');
      if (n.solution[n.sel!] === v) n.grid[n.sel!] = v;
      else n.mistakes += 1;
      return n;
    }
    return fail('Pick a square and a number');
  },
  status(s) {
    const solved = s.grid.every((v, i) => v === s.solution[i]);
    const lost = s.mistakes >= s.maxMistakes;
    const base = pick(s.difficulty, 1000, 1500, 2500, 3500, 5000, 8000);
    return {
      done: solved || lost,
      won: solved,
      score: solved ? Math.max(100, base - secs(s.lastT) - s.mistakes * 50) : 0,
      summary: solved
        ? `Solved in ${clock(s.lastT)}`
        : lost
          ? `${s.maxMistakes} mistakes`
          : `${s.grid.filter((v) => v).length}/81`,
    };
  },
  scene(s, t) {
    const counts = Array(10).fill(0);
    for (const v of s.grid) counts[v]++;
    const keys: Record<string, unknown> = {};
    for (let k = 1; k <= 9; k++) keys[String(k)] = { num: k };
    for (const [k, v] of Object.entries(ARROWS)) keys[k] = { move: (v as { dir: Dir }).dir };
    return {
      status: s.sel === null ? 'Tap a square, then a number' : 'Pick a number',
      stats: [
        { label: 'Time', value: clock(t) },
        {
          label: 'Mistakes',
          value: `${s.mistakes}/${s.maxMistakes}`,
          color: s.mistakes ? SCENE.bad : undefined,
        },
      ],
      clock: true,
      grids: [{ cols: 9, rows: 9, cells: sudokuGrid(s), gap: 0, bg: '#94A3B8', fontScale: 0.55 }],
      buttons: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => ({
        label: String(k),
        action: { num: k },
        disabled: counts[k] >= 9,
        hint: `${9 - counts[k]} left`,
      })),
      buttonLayout: 'row',
      keys,
    };
  },
};

// ---------------------------------------------------------------- Mine finder

export interface MinesState {
  w: number;
  h: number;
  n: number;
  seed: number;
  mines: number[] | null;
  open: boolean[];
  flags: boolean[];
  flagMode: boolean;
  lost: number | null;
  lastT: number;
  difficulty: Difficulty;
}
const around = (i: number, w: number, h: number): number[] => {
  const r = Math.floor(i / w);
  const c = i % w;
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const y = r + dy;
      const x = c + dx;
      if (y >= 0 && y < h && x >= 0 && x < w) out.push(y * w + x);
    }
  return out;
};
const MINE_COLORS = [
  '',
  '#2563EB',
  '#16A34A',
  '#DC2626',
  '#7C3AED',
  '#B45309',
  '#0891B2',
  '#111827',
  '#6B7280',
];

const mines: SoloRules<MinesState> = {
  create(seed, difficulty) {
    const [w, h, n] = pick(
      difficulty,
      [8, 8, 6],
      [9, 9, 10],
      [12, 12, 24],
      [14, 14, 40],
      [16, 16, 56],
      // Impossible: 28% of the squares are mines.
      [16, 16, 72],
    );
    return {
      w,
      h,
      n,
      seed,
      mines: null,
      open: Array(w * h).fill(false),
      flags: Array(w * h).fill(false),
      flagMode: false,
      lost: null,
      lastT: 0,
      difficulty,
    };
  },
  apply(s, a) {
    if (mines.status(s).done) fail('This board is finished');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    const size = n.w * n.h;
    if (a?.mode) {
      n.flagMode = !n.flagMode;
      return n;
    }
    const flagAt = a?.flag !== undefined ? cell(a.flag, size) : null;
    const openAt = a?.open !== undefined ? cell(a.open, size) : null;
    const target = flagAt ?? (n.flagMode && openAt !== null ? openAt : null);
    if (target !== null) {
      if (n.open[target]) return n;
      n.flags[target] = !n.flags[target];
      return n;
    }
    if (openAt === null) return fail('Pick a square');
    if (n.flags[openAt!] || n.open[openAt!]) return n;
    if (!n.mines) {
      // The first square opened is always safe, and so are its neighbours.
      const safe = new Set([openAt!, ...around(openAt!, n.w, n.h)]);
      const spots = Array.from({ length: size }, (_, i) => i).filter((i) => !safe.has(i));
      n.mines = shuffle(spots, seededRandom(n.seed))
        .slice(0, n.n)
        .sort((x, y) => x - y);
    }
    const mineSet = new Set(n.mines);
    if (mineSet.has(openAt!)) {
      n.lost = openAt!;
      n.open[openAt!] = true;
      return n;
    }
    const stack = [openAt!];
    while (stack.length) {
      const i = stack.pop()!;
      if (n.open[i]) continue;
      n.open[i] = true;
      n.flags[i] = false;
      const near = around(i, n.w, n.h);
      if (near.filter((j) => mineSet.has(j)).length === 0)
        for (const j of near) if (!n.open[j]) stack.push(j);
    }
    return n;
  },
  status(s) {
    const safe = s.w * s.h - s.n;
    const opened = s.open.filter((o, i) => o && i !== s.lost).length;
    const won = s.lost === null && opened === safe;
    const base = pick(s.difficulty, 600, 1000, 2000, 3500, 5000, 8000);
    return {
      done: won || s.lost !== null,
      won,
      score: won ? Math.max(100, base - secs(s.lastT)) : 0,
      summary: won
        ? `Cleared in ${clock(s.lastT)}`
        : s.lost !== null
          ? 'Boom!'
          : `${opened}/${safe}`,
    };
  },
  scene(s, t) {
    const mineSet = new Set(s.mines ?? []);
    const over = s.lost !== null;
    const cells: SceneCell[] = s.open.map((o, i) => {
      if (o) {
        if (mineSet.has(i)) return { text: '💥', bg: SCENE.bad };
        const k = around(i, s.w, s.h).filter((j) => mineSet.has(j)).length;
        return { text: k ? String(k) : '', fg: MINE_COLORS[k], bg: '#E2E8F0', bold: true };
      }
      if (over && mineSet.has(i)) return { text: s.flags[i] ? '🚩' : '💣', bg: '#CBD5E1' };
      return {
        text: s.flags[i] ? '🚩' : '',
        bg: '#64748B',
        action: { open: i },
        alt: { flag: i },
      };
    });
    const flags = s.flags.filter(Boolean).length;
    return {
      status: s.flagMode
        ? 'Flag mode: tap to plant or lift a flag'
        : 'Tap to open. Long-press or right-click to flag',
      stats: [
        { label: 'Time', value: clock(t) },
        { label: 'Mines', value: String(s.n - flags) },
      ],
      clock: true,
      grids: [{ cols: s.w, rows: s.h, cells, gap: 2, fontScale: 0.6 }],
      controls: [
        {
          label: s.flagMode ? '🚩 Flag mode on' : '⛏️ Open mode',
          action: { mode: true },
          selected: s.flagMode,
        },
      ],
    };
  },
};

// ---------------------------------------------------------------- Number merge

export interface MergeState {
  n: number;
  cells: number[];
  rng: number;
  score: number;
  target: number;
  fourChance: number;
  ended: boolean;
  moves: number;
  lastT: number;
}
function mergeSpawn(s: MergeState) {
  const empty = s.cells.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  if (!empty.length) return;
  let r: number;
  [r, s.rng] = rngNext(s.rng);
  const at = empty[Math.floor(r * empty.length)]!;
  [r, s.rng] = rngNext(s.rng);
  s.cells[at] = r < s.fourChance ? 4 : 2;
}
function mergeSlide(s: MergeState, dir: Dir): boolean {
  const n = s.n;
  let moved = false;
  for (let line = 0; line < n; line++) {
    const idx: number[] = [];
    for (let k = 0; k < n; k++) {
      const p =
        dir === 'left'
          ? line * n + k
          : dir === 'right'
            ? line * n + (n - 1 - k)
            : dir === 'up'
              ? k * n + line
              : (n - 1 - k) * n + line;
      idx.push(p);
    }
    const vals = idx.map((i) => s.cells[i]!).filter((v) => v);
    const out: number[] = [];
    for (let k = 0; k < vals.length; k++) {
      if (vals[k] === vals[k + 1]) {
        out.push(vals[k]! * 2);
        s.score += vals[k]! * 2;
        k++;
      } else out.push(vals[k]!);
    }
    while (out.length < n) out.push(0);
    idx.forEach((i, k) => {
      if (s.cells[i] !== out[k]) moved = true;
      s.cells[i] = out[k]!;
    });
  }
  return moved;
}
const mergeCanMove = (s: MergeState) =>
  (['up', 'down', 'left', 'right'] as Dir[]).some((d) => mergeSlide(clone(s), d));
const MERGE_COLORS: Record<number, [string, string]> = {
  2: ['#EEF2FF', '#312E81'],
  4: ['#E0E7FF', '#312E81'],
  8: ['#C7D2FE', '#1E1B4B'],
  16: ['#A5B4FC', '#1E1B4B'],
  32: ['#818CF8', '#FFFFFF'],
  64: ['#6366F1', '#FFFFFF'],
  128: ['#14B8A6', '#FFFFFF'],
  256: ['#0D9488', '#FFFFFF'],
  512: ['#F59E0B', '#FFFFFF'],
  1024: ['#F97316', '#FFFFFF'],
  2048: ['#E11D48', '#FFFFFF'],
};

const merge: SoloRules<MergeState> = {
  create(seed, difficulty) {
    const s: MergeState = {
      // Impossible: a 3×3 board, every other new tile a 4.
      n: pick(difficulty, 5, 5, 4, 4, 4, 3),
      cells: [],
      rng: seed >>> 0,
      score: 0,
      target: pick(difficulty, 256, 512, 1024, 2048, 4096, 512),
      fourChance: pick(difficulty, 0, 0.1, 0.1, 0.3, 0.4, 0.5),
      ended: false,
      moves: 0,
      lastT: 0,
    };
    s.cells = Array(s.n * s.n).fill(0);
    mergeSpawn(s);
    mergeSpawn(s);
    return s;
  },
  apply(s, a) {
    if (merge.status(s).done) fail('This game is over');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    if (a?.end) {
      n.ended = true;
      return n;
    }
    if (!mergeSlide(n, dirOf(a))) return s;
    n.moves += 1;
    mergeSpawn(n);
    if (!mergeCanMove(n)) n.ended = true;
    return n;
  },
  status(s) {
    const best = Math.max(...s.cells);
    return {
      done: s.ended,
      won: best >= s.target,
      score: s.score,
      summary: `Best tile ${best}`,
    };
  },
  scene(s) {
    const best = Math.max(...s.cells);
    return {
      status:
        best >= s.target
          ? `🎉 ${s.target} reached! Keep going for a higher score`
          : `Join tiles to reach ${s.target}`,
      statusTone: best >= s.target ? 'good' : 'info',
      stats: [
        { label: 'Score', value: String(s.score) },
        { label: 'Best tile', value: String(best) },
        { label: 'Moves', value: String(s.moves) },
      ],
      grids: [
        {
          cols: s.n,
          rows: s.n,
          bg: '#CBD5E1',
          gap: 6,
          fontScale: 0.36,
          cells: s.cells.map((v) => {
            const [bg, fg] =
              MERGE_COLORS[v] ?? (v ? ['#9F1239', '#FFFFFF'] : ['#E2E8F0', '#0F172A']);
            return { text: v ? String(v) : '', bg, fg, bold: true };
          }),
        },
      ],
      controls: [...arrowControls(), { label: 'Finish', action: { end: true }, tone: 'plain' }],
      keys: ARROWS,
    };
  },
};

// ---------------------------------------------------------------- Sliding number puzzle

export interface SlideState {
  n: number;
  tiles: number[];
  moves: number;
  lastT: number;
  difficulty: Difficulty;
}
const slideNeighbours = (i: number, n: number) => {
  const r = Math.floor(i / n);
  const c = i % n;
  return [
    r > 0 ? i - n : -1,
    r < n - 1 ? i + n : -1,
    c > 0 ? i - 1 : -1,
    c < n - 1 ? i + 1 : -1,
  ].filter((x) => x >= 0);
};
const slideSolved = (s: SlideState) =>
  s.tiles.every((v, i) => v === (i === s.tiles.length - 1 ? 0 : i + 1));

const slide: SoloRules<SlideState> = {
  create(seed, difficulty) {
    const n = pick(difficulty, 3, 3, 4, 5, 6, 7);
    const rand = seededRandom(seed);
    const tiles = Array.from({ length: n * n }, (_, i) => (i === n * n - 1 ? 0 : i + 1));
    let blank = n * n - 1;
    let prev = -1;
    // Random legal moves from the solved board, so every deal can be solved.
    for (let k = 0; k < n * n * 25; k++) {
      const opts = slideNeighbours(blank, n).filter((x) => x !== prev);
      const j = opts[Math.floor(rand() * opts.length)]!;
      tiles[blank] = tiles[j]!;
      tiles[j] = 0;
      prev = blank;
      blank = j;
    }
    const s = { n, tiles, moves: 0, lastT: 0, difficulty };
    if (slideSolved(s)) [tiles[0], tiles[1]] = [tiles[1]!, tiles[0]!];
    return s;
  },
  apply(s, a) {
    if (slide.status(s).done) fail('Solved already');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    const blank = n.tiles.indexOf(0);
    let from: number;
    if (a?.tap !== undefined) from = cell(a.tap, n.n * n.n);
    else {
      // Arrow keys move the tile next to the gap into it.
      const d = dirOf(a);
      const r = Math.floor(blank / n.n);
      const c = blank % n.n;
      from =
        d === 'up'
          ? r < n.n - 1
            ? blank + n.n
            : -1
          : d === 'down'
            ? r > 0
              ? blank - n.n
              : -1
            : d === 'left'
              ? c < n.n - 1
                ? blank + 1
                : -1
              : c > 0
                ? blank - 1
                : -1;
      if (from < 0) return s;
    }
    if (!slideNeighbours(blank, n.n).includes(from)) fail('Move a tile next to the gap');
    n.tiles[blank] = n.tiles[from]!;
    n.tiles[from] = 0;
    n.moves += 1;
    return n;
  },
  status(s) {
    const won = slideSolved(s);
    const base = pick(s.difficulty, 500, 800, 1600, 3000, 5000, 9000);
    return {
      done: won,
      won,
      score: won ? Math.max(50, base - s.moves * 2 - secs(s.lastT)) : 0,
      summary: won ? `${s.moves} moves in ${clock(s.lastT)}` : `${s.moves} moves`,
    };
  },
  scene(s, t) {
    return {
      status: 'Put the numbers in order. Tap a tile next to the gap',
      stats: [
        { label: 'Time', value: clock(t) },
        { label: 'Moves', value: String(s.moves) },
      ],
      clock: true,
      grids: [
        {
          cols: s.n,
          rows: s.n,
          gap: 5,
          bg: '#1E293B',
          fontScale: 0.42,
          cells: s.tiles.map((v, i) =>
            v
              ? {
                  text: String(v),
                  bg: v === i + 1 ? '#10B981' : '#6366F1',
                  fg: '#FFFFFF',
                  bold: true,
                  action: { tap: i },
                }
              : { bg: '#0F172A' },
          ),
        },
      ],
      keys: ARROWS,
    };
  },
};

// ---------------------------------------------------------------- Light switch (logic)

export interface LightsState {
  n: number;
  on: boolean[];
  presses: number;
  par: number;
  lastT: number;
  difficulty: Difficulty;
}
const toggleLights = (on: boolean[], i: number, n: number) => {
  for (const j of [i, ...slideNeighbours(i, n)]) on[j] = !on[j];
};
const lights: SoloRules<LightsState> = {
  create(seed, difficulty) {
    // Expert and Impossible use bigger boards.
    const n = pick(difficulty, 5, 5, 5, 5, 6, 7);
    const par = pick(difficulty, 2, 3, 6, 10, 14, 22);
    const rand = seededRandom(seed);
    const on = Array(n * n).fill(false) as boolean[];
    for (const i of shuffle(
      Array.from({ length: n * n }, (_, k) => k),
      rand,
    ).slice(0, par))
      toggleLights(on, i, n);
    if (on.every((x) => !x)) toggleLights(on, Math.floor((n * n) / 2), n);
    return { n, on, presses: 0, par, lastT: 0, difficulty };
  },
  apply(s, a) {
    if (lights.status(s).done) fail('All lights are off already');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    toggleLights(n.on, cell(a?.tap, n.n * n.n), n.n);
    n.presses += 1;
    return n;
  },
  status(s) {
    const won = s.on.every((x) => !x);
    const base = pick(s.difficulty, 400, 600, 1200, 2000, 3200, 5000);
    return {
      done: won,
      won,
      score: won ? Math.max(50, base - Math.max(0, s.presses - s.par) * 25 - secs(s.lastT)) : 0,
      summary: won
        ? `${s.presses} presses (par ${s.par})`
        : `${s.on.filter(Boolean).length} lights on`,
    };
  },
  scene(s, t) {
    return {
      status: 'Turn every light off. A tap flips that light and its neighbours',
      stats: [
        { label: 'Time', value: clock(t) },
        { label: 'Presses', value: String(s.presses) },
        { label: 'Par', value: String(s.par) },
      ],
      clock: true,
      grids: [
        {
          cols: s.n,
          rows: s.n,
          gap: 8,
          bg: '#0F172A',
          cells: s.on.map((o, i) => ({
            bg: o ? '#FACC15' : '#334155',
            text: o ? '💡' : '',
            round: true,
            action: { tap: i },
          })),
        },
      ],
    };
  },
};

// ---------------------------------------------------------------- Word search

export interface WordSearchState {
  n: number;
  grid: string[];
  theme: string;
  words: { w: string; cells: number[] }[];
  found: boolean[];
  pick: number | null;
  lastT: number;
  difficulty: Difficulty;
}
const WS_COLORS = [
  '#FDE68A',
  '#BBF7D0',
  '#BFDBFE',
  '#FBCFE8',
  '#DDD6FE',
  '#FED7AA',
  '#A7F3D0',
  '#FECACA',
  '#C7D2FE',
  '#FEF08A',
];

const wordsearch: SoloRules<WordSearchState> = {
  create(seed, difficulty) {
    const rand = seededRandom(seed);
    const [n, count] = pick(difficulty, [7, 5], [8, 6], [10, 8], [12, 10], [13, 12], [15, 14]);
    const dirs: [number, number][] =
      difficulty === 'easy' || difficulty === 'beginner'
        ? [
            [0, 1],
            [1, 0],
          ]
        : difficulty === 'medium'
          ? [
              [0, 1],
              [1, 0],
              [1, 1],
              [-1, 1],
            ]
          : [
              [0, 1],
              [1, 0],
              [1, 1],
              [-1, 1],
              [0, -1],
              [-1, 0],
              [-1, -1],
              [1, -1],
            ];
    const themes = Object.keys(WORD_BANK);
    const theme = themes[Math.floor(rand() * themes.length)]!;
    const pool = shuffle(
      WORD_BANK[theme]!.filter((w) => w.length <= n),
      rand,
    );
    const grid = Array(n * n).fill('') as string[];
    const words: { w: string; cells: number[] }[] = [];
    for (const w of pool) {
      if (words.length >= count) break;
      for (let tries = 0; tries < 200; tries++) {
        const [dy, dx] = dirs[Math.floor(rand() * dirs.length)]!;
        const r = Math.floor(rand() * n);
        const c = Math.floor(rand() * n);
        const er = r + dy * (w.length - 1);
        const ec = c + dx * (w.length - 1);
        if (er < 0 || er >= n || ec < 0 || ec >= n) continue;
        const cells = Array.from({ length: w.length }, (_, k) => (r + dy * k) * n + c + dx * k);
        if (cells.some((p, k) => grid[p] && grid[p] !== w[k])) continue;
        cells.forEach((p, k) => (grid[p] = w[k]!));
        words.push({ w, cells });
        break;
      }
    }
    const letters = 'ABCDEFGHIJKLMNOPRSTUVWY';
    for (let i = 0; i < grid.length; i++)
      if (!grid[i]) grid[i] = letters[Math.floor(rand() * letters.length)]!;
    return {
      n,
      grid,
      theme,
      words,
      found: words.map(() => false),
      pick: null,
      lastT: 0,
      difficulty,
    };
  },
  apply(s, a) {
    if (wordsearch.status(s).done) fail('All words found');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    const i = cell(a?.cell, n.n * n.n);
    if (n.pick === null) {
      n.pick = i;
      return n;
    }
    const from = n.pick;
    n.pick = null;
    if (from === i) return n;
    const k = n.words.findIndex(
      (w, j) =>
        !n.found[j] &&
        ((w.cells[0] === from && w.cells.at(-1) === i) ||
          (w.cells[0] === i && w.cells.at(-1) === from)),
    );
    if (k >= 0) n.found[k] = true;
    else n.pick = i;
    return n;
  },
  status(s) {
    const won = s.found.every(Boolean);
    const base = pick(s.difficulty, 500, 800, 1500, 2500, 3500, 5000);
    return {
      done: won,
      won,
      score: won ? Math.max(100, base - secs(s.lastT)) : 0,
      summary: won
        ? `Found all in ${clock(s.lastT)}`
        : `${s.found.filter(Boolean).length}/${s.words.length} found`,
    };
  },
  scene(s, t) {
    const colorAt = new Map<number, string>();
    s.words.forEach((w, k) => {
      if (s.found[k]) for (const p of w.cells) colorAt.set(p, WS_COLORS[k % WS_COLORS.length]!);
    });
    return {
      status: s.pick === null ? 'Tap the first letter of a word' : 'Now tap its last letter',
      promptLabel: `Theme: ${s.theme}`,
      stats: [
        { label: 'Time', value: clock(t) },
        { label: 'Found', value: `${s.found.filter(Boolean).length}/${s.words.length}` },
      ],
      clock: true,
      grids: [
        {
          cols: s.n,
          rows: s.n,
          gap: 2,
          fontScale: 0.55,
          cells: s.grid.map((ch, i) => ({
            text: ch,
            bg: colorAt.get(i) ?? '#FFFFFF',
            fg: SCENE.ink,
            bold: true,
            ring: s.pick === i ? SCENE.accent : undefined,
            action: { cell: i },
          })),
        },
      ],
      lines: s.words.map((w, k) => ({
        // Impossible: only the first letter and the length are shown.
        text: s.found[k]
          ? `✓ ${w.w}`
          : s.difficulty === 'impossible'
            ? `${w.w[0]}${'·'.repeat(w.w.length - 1)}`
            : w.w,
        tone: s.found[k] ? 'muted' : 'info',
      })),
    };
  },
};

// ---------------------------------------------------------------- Crossword

export interface CrossEntry {
  num: number;
  dir: 'across' | 'down';
  row: number;
  col: number;
  word: string;
  clue: string;
  solved: boolean;
  revealed: boolean;
}
export interface CrosswordState {
  w: number;
  h: number;
  /** Solution letter per square, '' for a block. */
  letters: string[];
  entries: CrossEntry[];
  sel: number;
  mistakes: number;
  lastT: number;
  difficulty: Difficulty;
}
const entryCells = (e: Pick<CrossEntry, 'row' | 'col' | 'dir' | 'word'>, w: number) =>
  Array.from({ length: e.word.length }, (_, k) =>
    e.dir === 'across' ? e.row * w + e.col + k : (e.row + k) * w + e.col,
  );

/** Builds a small crossing grid from the word list. */
export function makeCrossword(seed: number, count: number) {
  const rand = seededRandom(seed);
  const S = 15;
  const g: string[] = Array(S * S).fill('');
  const placed: { word: string; clue: string; r: number; c: number; dir: 'across' | 'down' }[] = [];
  const at = (r: number, c: number) => (r < 0 || c < 0 || r >= S || c >= S ? '' : g[r * S + c]!);
  const fits = (word: string, r: number, c: number, dir: 'across' | 'down') => {
    const dr = dir === 'down' ? 1 : 0;
    const dc = dir === 'across' ? 1 : 0;
    if (r < 0 || c < 0 || r + dr * (word.length - 1) >= S || c + dc * (word.length - 1) >= S)
      return -1;
    if (at(r - dr, c - dc) || at(r + dr * word.length, c + dc * word.length)) return -1;
    let crossings = 0;
    for (let k = 0; k < word.length; k++) {
      const y = r + dr * k;
      const x = c + dc * k;
      const cur = at(y, x);
      if (cur) {
        if (cur !== word[k]) return -1;
        crossings++;
      } else if (at(y + dc, x + dr) || at(y - dc, x - dr)) return -1; // no side-by-side letters
    }
    return crossings;
  };
  const put = (word: string, clue: string, r: number, c: number, dir: 'across' | 'down') => {
    for (let k = 0; k < word.length; k++)
      g[(r + (dir === 'down' ? k : 0)) * S + c + (dir === 'across' ? k : 0)] = word[k]!;
    placed.push({ word, clue, r, c, dir });
  };
  const pool = shuffle(CROSSWORD_WORDS, rand);
  const first = pool.find(([w]) => w.length >= 6) ?? pool[0]!;
  put(first[0], first[1], 7, Math.floor((S - first[0].length) / 2), 'across');
  for (const [word, clue] of pool) {
    if (placed.length >= count) break;
    if (placed.some((p) => p.word === word)) continue;
    let best: [number, number, 'across' | 'down'] | null = null;
    for (const p of placed)
      for (let i = 0; i < p.word.length && !best; i++)
        for (let j = 0; j < word.length && !best; j++) {
          if (p.word[i] !== word[j]) continue;
          const dir = p.dir === 'across' ? 'down' : 'across';
          const r = p.dir === 'across' ? p.r - j : p.r + i;
          const c = p.dir === 'across' ? p.c + i : p.c - j;
          if (fits(word, r, c, dir) >= 1) best = [r, c, dir];
        }
    if (best) put(word, clue, ...best);
  }
  let minR = S;
  let maxR = 0;
  let minC = S;
  let maxC = 0;
  for (let i = 0; i < g.length; i++)
    if (g[i]) {
      const r = Math.floor(i / S);
      const c = i % S;
      minR = Math.min(minR, r);
      maxR = Math.max(maxR, r);
      minC = Math.min(minC, c);
      maxC = Math.max(maxC, c);
    }
  const w = maxC - minC + 1;
  const h = maxR - minR + 1;
  const letters: string[] = [];
  for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxC; c++) letters.push(g[r * S + c]!);
  const starts = [...new Set(placed.map((p) => (p.r - minR) * w + p.c - minC))].sort(
    (a, b) => a - b,
  );
  const entries: CrossEntry[] = placed
    .map((p) => ({
      num: starts.indexOf((p.r - minR) * w + p.c - minC) + 1,
      dir: p.dir,
      row: p.r - minR,
      col: p.c - minC,
      word: p.word,
      clue: p.clue,
      solved: false,
      revealed: false,
    }))
    .sort((a, b) => (a.dir === b.dir ? a.num - b.num : a.dir === 'across' ? -1 : 1));
  return { w, h, letters, entries };
}

const crossword: SoloRules<CrosswordState> = {
  create(seed, difficulty) {
    const { w, h, letters, entries } = makeCrossword(seed, pick(difficulty, 5, 6, 8, 11, 13, 15));
    return { w, h, letters, entries, sel: 0, mistakes: 0, lastT: 0, difficulty };
  },
  apply(s, a) {
    if (crossword.status(s).done) fail('Crossword complete');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    if (a?.pick !== undefined) {
      n.sel = isInt(a.pick, 0, n.entries.length - 1) ? a.pick : fail('Pick a clue');
      return n;
    }
    if (a?.cell !== undefined) {
      const i = cell(a.cell, n.w * n.h);
      const hits = n.entries
        .map((e, k) => (entryCells(e, n.w).includes(i) ? k : -1))
        .filter((k) => k >= 0);
      if (hits.length)
        n.sel = hits.includes(n.sel) && hits.length > 1 ? hits.find((k) => k !== n.sel)! : hits[0]!;
      return n;
    }
    const e = n.entries[n.sel]!;
    if (a?.reveal) {
      e.solved = true;
      e.revealed = true;
    } else if (typeof a?.answer === 'string') {
      const guess = a.answer.toUpperCase().replace(/[^A-Z]/g, '');
      if (!guess) fail('Type an answer');
      if (e.solved) fail('Already solved');
      if (guess === e.word) e.solved = true;
      else n.mistakes += 1;
    } else fail('Type an answer');
    // Answers that cross can solve each other when every square is filled in.
    const filled = new Set(n.entries.filter((x) => x.solved).flatMap((x) => entryCells(x, n.w)));
    for (const x of n.entries)
      if (!x.solved && entryCells(x, n.w).every((p) => filled.has(p))) x.solved = true;
    const next = n.entries.findIndex((x, k) => k > n.sel && !x.solved);
    const any = n.entries.findIndex((x) => !x.solved);
    if (e.solved && any >= 0) n.sel = next >= 0 ? next : any;
    return n;
  },
  status(s) {
    const won = s.entries.every((e) => e.solved);
    const reveals = s.entries.filter((e) => e.revealed).length;
    const base = pick(s.difficulty, 700, 1000, 1800, 2800, 3800, 5500);
    return {
      done: won,
      won,
      score: won ? Math.max(50, base - secs(s.lastT) - s.mistakes * 30 - reveals * 150) : 0,
      summary: won
        ? `Done in ${clock(s.lastT)}${reveals ? `, ${reveals} revealed` : ''}`
        : `${s.entries.filter((e) => e.solved).length}/${s.entries.length}`,
    };
  },
  scene(s, t) {
    const shown = new Set(s.entries.filter((e) => e.solved).flatMap((e) => entryCells(e, s.w)));
    const selCells = new Set(entryCells(s.entries[s.sel]!, s.w));
    const nums = new Map<number, number>();
    for (const e of s.entries) nums.set(e.row * s.w + e.col, e.num);
    const e = s.entries[s.sel]!;
    return {
      status: `${e.num} ${e.dir === 'across' ? 'Across' : 'Down'}: ${e.clue} (${e.word.length})`,
      stats: [
        { label: 'Time', value: clock(t) },
        {
          label: 'Solved',
          value: `${s.entries.filter((x) => x.solved).length}/${s.entries.length}`,
        },
        { label: 'Mistakes', value: String(s.mistakes) },
      ],
      clock: true,
      grids: [
        {
          cols: s.w,
          rows: s.h,
          gap: 1,
          bg: '#0F172A',
          fontScale: 0.55,
          cells: s.letters.map((ch, i) =>
            ch
              ? {
                  text: shown.has(i) ? ch : '',
                  corner: nums.has(i) ? String(nums.get(i)) : undefined,
                  bg: selCells.has(i) ? '#C7D2FE' : '#FFFFFF',
                  fg: SCENE.ink,
                  bold: true,
                  action: { cell: i },
                }
              : { bg: '#0F172A' },
          ),
        },
      ],
      buttons: s.entries.map((x, k) => ({
        label: `${x.num} ${x.dir === 'across' ? 'A' : 'D'} · ${x.clue}`,
        hint: x.solved ? x.word : `${x.word.length} letters`,
        action: { pick: k },
        selected: k === s.sel,
        tone: x.solved ? 'good' : 'plain',
      })),
      buttonLayout: 'list',
      input: e.solved
        ? undefined
        : {
            placeholder: `Answer for ${e.num} ${e.dir === 'across' ? 'Across' : 'Down'}`,
            key: 'answer',
            maxLength: 15,
            submitLabel: 'Check',
          },
      controls: e.solved
        ? []
        : [{ label: 'Reveal this answer', action: { reveal: true }, tone: 'plain' }],
    };
  },
};

// ---------------------------------------------------------------- Memory (solo)

export interface MemorySoloState {
  cols: number;
  cards: number[];
  matched: boolean[];
  up: number[];
  moves: number;
  lastT: number;
  difficulty: Difficulty;
}
const memorySolo: SoloRules<MemorySoloState> = {
  create(seed, difficulty) {
    const [pairs, cols] = pick(difficulty, [6, 4], [8, 4], [10, 5], [15, 6], [18, 6], [24, 8]);
    const faces = shuffle(
      MEMORY_FACES_HUB.map((_, i) => i),
      seededRandom(seed ^ 0x5bd1e995),
    ).slice(0, pairs);
    const cards = shuffle([...faces, ...faces], seededRandom(seed));
    return { cols, cards, matched: cards.map(() => false), up: [], moves: 0, lastT: 0, difficulty };
  },
  apply(s, a) {
    if (memorySolo.status(s).done) fail('All pairs found');
    const n = clone(s);
    n.lastT = Math.max(n.lastT, tOf(a));
    if (n.up.length === 2) n.up = [];
    if (a?.hide) return n;
    const i = cell(a?.card, n.cards.length);
    if (n.matched[i] || n.up.includes(i)) return n;
    n.up.push(i);
    if (n.up.length === 2) {
      n.moves += 1;
      const [x, y] = n.up as [number, number];
      if (n.cards[x] === n.cards[y]) {
        n.matched[x] = true;
        n.matched[y] = true;
        n.up = [];
      }
    }
    return n;
  },
  status(s) {
    const won = s.matched.every(Boolean);
    const base = pick(s.difficulty, 500, 800, 1300, 2200, 3200, 4800);
    return {
      done: won,
      won,
      score: won ? Math.max(50, base - s.moves * 10 - secs(s.lastT)) : 0,
      summary: won
        ? `${s.moves} turns in ${clock(s.lastT)}`
        : `${s.matched.filter(Boolean).length / 2} pairs`,
    };
  },
  scene(s, t) {
    const mismatch = s.up.length === 2;
    return {
      status: mismatch ? 'Not a pair' : 'Find the pairs',
      statusTone: mismatch ? 'warn' : 'info',
      stats: [
        { label: 'Time', value: clock(t) },
        { label: 'Turns', value: String(s.moves) },
      ],
      clock: true,
      grids: [
        {
          cols: s.cols,
          rows: Math.ceil(s.cards.length / s.cols),
          gap: 6,
          fontScale: 0.55,
          cells: s.cards.map((f, i) => {
            const open = s.matched[i] || s.up.includes(i);
            return open
              ? {
                  text: MEMORY_FACES_HUB[f],
                  bg: s.matched[i] ? '#DCFCE7' : '#FFFFFF',
                  dim: s.matched[i],
                }
              : { text: '', bg: '#7C3AED', action: { card: i } };
          }),
        },
      ],
      tickMs: mismatch ? 900 : undefined,
      tickAction: mismatch ? { hide: true } : undefined,
    };
  },
};

export const PUZZLE_RULES = {
  sudoku,
  mines,
  merge,
  slide,
  lights,
  wordsearch,
  crossword,
  memory: memorySolo,
} satisfies Record<string, SoloRules>;
