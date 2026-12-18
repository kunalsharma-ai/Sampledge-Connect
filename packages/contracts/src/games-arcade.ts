/**
 * Arcade games for the Games hub (docs/games-hub.md → Arcade): Glow worm (steer a growing worm),
 * Pop rush (tap targets before they vanish, never the bombs) and Gem swap (swap neighbours to
 * line up three or more). Original rules and art. Same contract as games-solo.ts: the device
 * plays, the server replays the log once.
 *
 * Real-time games here are driven by the play clock in each action (`t`), not by how many ticks
 * the device sends: every action first moves the game on to its `t`, so sending fewer ticks never
 * slows the game down, and the server's replay ends up exactly where the device did.
 */
import { seededRandom, shuffle } from './games-rules.js';
import { SCENE, type Scene, type SceneCell } from './games-scene.js';
import {
  byLevel,
  clone,
  fail,
  isInt,
  rngNext,
  tOf,
  type Difficulty,
  type SoloRules,
} from './games-solo.js';

/** No action may move the clock on by more than this in one go (a stuck device, not a game). */
const MAX_STEPS = 4000;

// ---------------------------------------------------------------- Glow worm

export const WORM_N = 15;
type Dir = 'U' | 'D' | 'L' | 'R';
const DIRS: Record<Dir, [number, number]> = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
const OPPOSITE: Record<Dir, Dir> = { U: 'D', D: 'U', L: 'R', R: 'L' };

export interface WormState {
  /** Cell indexes, head first. */
  body: number[];
  dir: Dir;
  /** Turns waiting for the next steps (up to 2, so quick double turns work). */
  queue: Dir[];
  food: number;
  /** When the current orb appeared (Impossible: orbs fade after a while). */
  foodT: number;
  stones: number[];
  rng: number;
  stepMs: number;
  /** Play time of the last step. */
  stepT: number;
  /** Edges wrap round (Beginner). */
  wrap: boolean;
  /** Stones appear as you grow (Hard and up). */
  stonesEvery: number;
  /** Orbs fade after this many ms (Impossible), 0 = never. */
  fadeMs: number;
  eaten: number;
  faded: number;
  score: number;
  lastT: number;
  over: boolean;
  /** Why it ended. */
  crash: string | null;
}

function wormFree(s: WormState): number {
  const taken = new Set([...s.body, ...s.stones]);
  const free: number[] = [];
  for (let i = 0; i < WORM_N * WORM_N; i++) if (!taken.has(i) && i !== s.food) free.push(i);
  let r: number;
  [r, s.rng] = rngNext(s.rng);
  return free[Math.floor(r * free.length)] ?? -1;
}

function wormStep(s: WormState) {
  const d = s.queue.shift() ?? s.dir;
  s.dir = d;
  const head = s.body[0]!;
  let x = (head % WORM_N) + DIRS[d][0];
  let y = Math.floor(head / WORM_N) + DIRS[d][1];
  if (s.wrap) {
    x = (x + WORM_N) % WORM_N;
    y = (y + WORM_N) % WORM_N;
  } else if (x < 0 || y < 0 || x >= WORM_N || y >= WORM_N) {
    s.over = true;
    s.crash = 'You hit the wall';
    return;
  }
  const next = y * WORM_N + x;
  const grow = next === s.food;
  // The tail moves away this step unless the worm grows.
  const body = grow ? s.body : s.body.slice(0, -1);
  if (body.includes(next)) {
    s.over = true;
    s.crash = 'You ran into yourself';
    return;
  }
  if (s.stones.includes(next)) {
    s.over = true;
    s.crash = 'You hit a stone';
    return;
  }
  s.body = [next, ...body];
  if (grow) {
    s.eaten += 1;
    s.score += 10 + Math.floor(s.body.length / 5) * 5;
    if (s.stonesEvery && s.eaten % s.stonesEvery === 0) {
      const st = wormFree(s);
      if (st >= 0) s.stones.push(st);
    }
    s.food = wormFree(s);
    s.foodT = s.stepT;
    if (s.food < 0) s.over = true; // the whole board is worm: a perfect game
  }
}

/** Moves the worm on to play time `t`. */
function wormAdvance(s: WormState, t: number) {
  let n = 0;
  while (!s.over && s.stepT + s.stepMs <= t) {
    if (++n > MAX_STEPS) fail('The game fell too far behind');
    s.stepT += s.stepMs;
    wormStep(s);
    if (!s.over && s.fadeMs && s.stepT - s.foodT >= s.fadeMs) {
      s.faded += 1;
      s.score = Math.max(0, s.score - 5);
      s.food = wormFree(s);
      s.foodT = s.stepT;
    }
  }
}

export const glowworm: SoloRules<WormState> = {
  create(seed, d: Difficulty) {
    const mid = Math.floor(WORM_N / 2);
    const s: WormState = {
      body: [mid * WORM_N + mid, mid * WORM_N + mid - 1, mid * WORM_N + mid - 2],
      dir: 'R',
      queue: [],
      food: -1,
      foodT: 0,
      stones: [],
      rng: seed >>> 0,
      stepMs: byLevel(d, 260, 220, 180, 145, 115, 95),
      stepT: 0,
      wrap: d === 'beginner',
      stonesEvery: byLevel(d, 0, 0, 0, 5, 4, 3),
      fadeMs: d === 'impossible' ? 5000 : 0,
      eaten: 0,
      faded: 0,
      score: 0,
      lastT: 0,
      over: false,
      crash: null,
    };
    s.food = wormFree(s);
    return s;
  },
  apply(s, a) {
    if (s.over) fail('Game over');
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    const n = clone(s);
    n.lastT = t;
    wormAdvance(n, t);
    if (n.over) return n;
    if (a?.end) {
      n.over = true;
      n.crash = 'You stopped';
      return n;
    }
    if (a?.dir) {
      const d = a.dir as Dir;
      if (!DIRS[d]) fail('Unknown direction');
      const last = n.queue[n.queue.length - 1] ?? n.dir;
      if (d !== last && d !== OPPOSITE[last] && n.queue.length < 2) n.queue.push(d);
      return n;
    }
    if (a?.tick) return n;
    return fail('Unknown move');
  },
  status: (s) => ({
    done: s.over,
    won: s.eaten >= 15,
    score: s.score,
    summary: `${s.eaten} orbs, length ${s.body.length}${s.crash ? ` · ${s.crash}` : ''}`,
  }),
  scene(s, t): Scene {
    const cells: SceneCell[] = Array.from({ length: WORM_N * WORM_N }, (_, i) => ({
      bg: (i + Math.floor(i / WORM_N)) % 2 ? '#0B1220' : '#0E1629',
    }));
    for (const st of s.stones) cells[st] = { bg: '#475569', text: '🪨' };
    if (s.food >= 0) {
      const fading = s.fadeMs ? Math.max(0, s.fadeMs - (t - s.foodT)) : null;
      cells[s.food] = {
        bg: '#0E1629',
        text: '✦',
        fg: fading !== null && fading < 1500 ? '#FCA5A5' : '#FDE047',
        round: true,
        ring: '#FACC15',
      };
    }
    s.body.forEach((b, k) => {
      const fade = Math.max(0.35, 1 - k / (s.body.length + 4));
      cells[b] = {
        bg: k === 0 ? '#22D3EE' : `rgba(52, 211, 153, ${fade.toFixed(2)})`,
        round: true,
        text: k === 0 ? '•' : undefined,
        fg: '#0F172A',
      };
    });
    const ctl = (label: string, dir: Dir) => ({ label, action: { dir } });
    return {
      status: s.over
        ? (s.crash ?? 'Game over')
        : s.wrap
          ? 'Eat the glowing orbs. The edges wrap round'
          : s.fadeMs
            ? 'Orbs fade after 5 seconds: be quick'
            : 'Eat the glowing orbs. Don’t hit the walls or yourself',
      statusTone: s.over ? 'bad' : 'info',
      stats: [
        { label: 'Score', value: String(s.score) },
        { label: 'Orbs', value: String(s.eaten) },
        { label: 'Length', value: String(s.body.length) },
      ],
      grids: [{ cols: WORM_N, rows: WORM_N, gap: 1, bg: '#020617', cells, fontScale: 0.7 }],
      controls: [ctl('◀', 'L'), ctl('▲', 'U'), ctl('▼', 'D'), ctl('▶', 'R')],
      keys: {
        ArrowUp: { dir: 'U' },
        ArrowDown: { dir: 'D' },
        ArrowLeft: { dir: 'L' },
        ArrowRight: { dir: 'R' },
        w: { dir: 'U' },
        s: { dir: 'D' },
        a: { dir: 'L' },
        d: { dir: 'R' },
      },
      tickMs: s.over ? undefined : Math.max(16, s.stepT + s.stepMs - t),
      tickAction: s.over ? undefined : { tick: true },
    };
  },
};

// ---------------------------------------------------------------- Pop rush

export const POP_MS = 45_000;
type PopKind = 'pop' | 'gold' | 'bomb' | 'ice';
export interface PopEvent {
  cell: number;
  at: number;
  dur: number;
  kind: PopKind;
}
export interface PopState {
  n: number;
  events: PopEvent[];
  /** Taps each event has had (ice needs two). */
  hits: number[];
  lives: number;
  combo: number;
  best: number;
  popped: number;
  missedTaps: number;
  bombs: number;
  score: number;
  lastT: number;
  over: boolean;
}

const POP_EMOJI: Record<PopKind, string> = { pop: '🎈', gold: '⭐', bomb: '💣', ice: '🧊' };
export const popMultiplier = (combo: number) => Math.min(4, 1 + Math.floor(combo / 5));

/** Targets showing at time `t` (index into events). */
function popLive(s: PopState, t: number): Map<number, number> {
  const out = new Map<number, number>();
  s.events.forEach((e, i) => {
    const gone = s.hits[i]! >= (e.kind === 'ice' ? 2 : 1);
    if (!gone && t >= e.at && t <= e.at + e.dur) out.set(e.cell, i);
  });
  return out;
}

export const poprush: SoloRules<PopState> = {
  create(seed, d: Difficulty) {
    const rand = seededRandom(seed);
    const n = d === 'impossible' ? 5 : 4;
    const gap = byLevel(d, 900, 760, 620, 520, 430, 360);
    const dur = byLevel(d, 1500, 1250, 1050, 900, 760, 640);
    const bomb = byLevel(d, 0.06, 0.1, 0.14, 0.18, 0.22, 0.25);
    const ice = byLevel(d, 0, 0, 0, 0.06, 0.1, 0.16);
    const events: PopEvent[] = [];
    const busyUntil = new Array<number>(n * n).fill(0);
    for (let at = 600; at < POP_MS - 400; at += Math.round(gap * (0.6 + rand() * 0.8))) {
      const free = busyUntil.map((u, i) => (u < at ? i : -1)).filter((i) => i >= 0);
      if (!free.length) continue;
      const cell = free[Math.floor(rand() * free.length)]!;
      const r = rand();
      const kind: PopKind = r < bomb ? 'bomb' : r < bomb + ice ? 'ice' : r > 0.93 ? 'gold' : 'pop';
      const len =
        kind === 'ice' ? Math.round(dur * 1.5) : kind === 'gold' ? Math.round(dur * 0.7) : dur;
      events.push({ cell, at, dur: len, kind });
      busyUntil[cell] = at + len + 150;
    }
    return {
      n,
      events,
      hits: events.map(() => 0),
      lives: 3,
      combo: 0,
      best: 0,
      popped: 0,
      missedTaps: 0,
      bombs: 0,
      score: 0,
      lastT: 0,
      over: false,
    };
  },
  apply(s, a) {
    if (s.over) fail('Time’s up');
    const t = tOf(a);
    if (t < s.lastT) fail('Out of order');
    const n = clone(s);
    // Targets that vanished untapped since the last action break the combo.
    n.events.forEach((e, i) => {
      if (e.kind !== 'bomb' && n.hits[i]! < (e.kind === 'ice' ? 2 : 1)) {
        const end = e.at + e.dur;
        if (end > n.lastT && end < t) n.combo = 0;
      }
    });
    n.lastT = t;
    if (t >= POP_MS || a?.end) {
      if (t < POP_MS - 250 && !a?.end) fail('There is still time');
      n.over = true;
      return n;
    }
    if (a?.tick) return n;
    const cell = isInt(a?.tap, 0, n.n * n.n - 1) ? a.tap : fail('Tap a square');
    // A little grace for the time the tap takes to arrive on screen.
    const live = popLive(n, t);
    const i = live.get(cell) ?? popLive(n, Math.max(0, t - 120)).get(cell);
    if (i === undefined) {
      n.missedTaps += 1;
      n.combo = 0;
      n.score = Math.max(0, n.score - 2);
      return n;
    }
    const e = n.events[i]!;
    n.hits[i]! += 1;
    if (e.kind === 'bomb') {
      n.bombs += 1;
      n.lives -= 1;
      n.combo = 0;
      n.score = Math.max(0, n.score - 25);
      if (n.lives <= 0) n.over = true;
      return n;
    }
    if (e.kind === 'ice' && n.hits[i]! < 2) return n; // cracked, one more tap
    n.combo += 1;
    n.best = Math.max(n.best, n.combo);
    n.popped += 1;
    n.score += (e.kind === 'gold' ? 30 : e.kind === 'ice' ? 20 : 10) * popMultiplier(n.combo - 1);
    return n;
  },
  status: (s) => ({
    done: s.over,
    won: s.popped >= 25 && s.lives > 0,
    score: s.score,
    summary: `${s.popped} popped · best combo ${s.best}${s.lives <= 0 ? ' · out of lives' : ''}`,
  }),
  scene(s, t): Scene {
    const live = popLive(s, t);
    const cells: SceneCell[] = Array.from({ length: s.n * s.n }, (_, c) => {
      const i = live.get(c);
      if (i === undefined) return { bg: '#1E293B', action: { tap: c } };
      const e = s.events[i]!;
      const cracked = e.kind === 'ice' && s.hits[i]! === 1;
      return {
        bg: e.kind === 'bomb' ? '#450A0A' : e.kind === 'gold' ? '#422006' : '#172554',
        ring: e.kind === 'bomb' ? SCENE.bad : e.kind === 'gold' ? '#FACC15' : '#60A5FA',
        text: cracked ? '💧' : POP_EMOJI[e.kind],
        round: true,
        action: { tap: c },
      };
    });
    // Next change on the board: a target appearing or vanishing.
    let next = POP_MS;
    for (const e of s.events) {
      if (e.at > t) next = Math.min(next, e.at);
      else if (e.at + e.dur > t) next = Math.min(next, e.at + e.dur + 1);
    }
    const left = Math.max(0, POP_MS - t);
    const mult = popMultiplier(s.combo);
    return {
      status: mult > 1 ? `Combo ×${mult}!` : 'Tap 🎈 and ⭐ before they vanish. Never 💣',
      statusTone: mult > 1 ? 'warn' : 'info',
      stats: [
        { label: 'Score', value: String(s.score) },
        { label: 'Lives', value: '❤️'.repeat(s.lives) || '—' },
        { label: 'Combo', value: `${s.combo} (×${mult})` },
        {
          label: 'Time',
          value: `${Math.ceil(left / 1000)}s`,
          color: left < 8000 ? SCENE.bad : undefined,
        },
      ],
      grids: [{ cols: s.n, rows: s.n, gap: 8, bg: '#0F172A', cells, fontScale: 0.55 }],
      clock: true,
      tickMs: Math.max(16, next - t),
      tickAction: next >= POP_MS ? { end: true } : { tick: true },
    };
  },
};

// ---------------------------------------------------------------- Gem swap

export const GEM_N = 8;
const GEM_COLORS = ['#EF4444', '#F59E0B', '#22C55E', '#3B82F6', '#A855F7', '#EC4899', '#14B8A6'];
const GEM_MARKS = ['◆', '●', '▲', '■', '★', '✚', '⬢'];
const STONE = -1;

export interface GemState {
  board: number[];
  colors: number;
  rng: number;
  sel: number | null;
  moves: number;
  target: number;
  score: number;
  /** Stones left (Hard and up): cleared by a match right next to them. */
  stones: number;
  lastChain: number;
  note: string | null;
  over: boolean;
  shuffles: number;
}

function gemRand(s: GemState): number {
  let r: number;
  [r, s.rng] = rngNext(s.rng);
  return r;
}
function gemRuns(b: number[]): Set<number> {
  const out = new Set<number>();
  for (let y = 0; y < GEM_N; y++)
    for (let x = 0; x < GEM_N; x++) {
      const v = b[y * GEM_N + x]!;
      if (v < 0) continue;
      if (x <= GEM_N - 3 && b[y * GEM_N + x + 1] === v && b[y * GEM_N + x + 2] === v) {
        let k = x;
        while (k < GEM_N && b[y * GEM_N + k] === v) out.add(y * GEM_N + k++);
      }
      if (y <= GEM_N - 3 && b[(y + 1) * GEM_N + x] === v && b[(y + 2) * GEM_N + x] === v) {
        let k = y;
        while (k < GEM_N && b[k * GEM_N + x] === v) out.add(k++ * GEM_N + x);
      }
    }
  return out;
}
const adjacent = (a: number, b: number) =>
  (Math.abs(a - b) === 1 && Math.floor(a / GEM_N) === Math.floor(b / GEM_N)) ||
  Math.abs(a - b) === GEM_N;
const swapped = (b: number[], a: number, c: number) => {
  const n = [...b];
  [n[a], n[c]] = [n[c]!, n[a]!];
  return n;
};
/** Any swap that makes a line? */
function gemHasMove(b: number[]): boolean {
  for (let i = 0; i < b.length; i++) {
    if (b[i]! < 0) continue;
    for (const j of [i + 1, i + GEM_N])
      if (j < b.length && adjacent(i, j) && b[j]! >= 0 && gemRuns(swapped(b, i, j)).size)
        return true;
  }
  return false;
}
function gemFill(s: GemState) {
  // Drop gems down past gaps (stones stay put and hold what's above them).
  for (let x = 0; x < GEM_N; x++) {
    let write = GEM_N - 1;
    for (let y = GEM_N - 1; y >= 0; y--) {
      const v = s.board[y * GEM_N + x]!;
      if (v === STONE) {
        write = y - 1;
        continue;
      }
      if (v >= 0) {
        const tmp = v;
        s.board[y * GEM_N + x] = -2;
        s.board[write * GEM_N + x] = tmp;
        write--;
      }
    }
  }
  for (let i = 0; i < s.board.length; i++)
    if (s.board[i] === -2) s.board[i] = Math.floor(gemRand(s) * s.colors);
}
/** Clears lines and refills until the board settles. Returns points scored. */
function gemResolve(s: GemState): number {
  let points = 0;
  let chain = 0;
  for (;;) {
    const runs = gemRuns(s.board);
    if (!runs.size) break;
    chain++;
    for (const i of runs) {
      // A stone next to a cleared gem cracks and goes.
      for (const j of [i - 1, i + 1, i - GEM_N, i + GEM_N])
        if (j >= 0 && j < s.board.length && adjacent(i, j) && s.board[j] === STONE) {
          s.board[j] = -2;
          s.stones--;
          points += 50;
        }
      s.board[i] = -2;
    }
    points += runs.size * 10 * chain + (runs.size >= 4 ? 40 * (runs.size - 3) : 0);
    gemFill(s);
  }
  s.lastChain = chain;
  return points;
}
function gemShuffle(s: GemState) {
  for (let k = 0; k < 50 && (!gemHasMove(s.board) || gemRuns(s.board).size); k++) {
    const gems = s.board.filter((v) => v >= 0);
    const order = shuffle(gems, () => gemRand(s));
    let p = 0;
    s.board = s.board.map((v) => (v >= 0 ? order[p++]! : v));
    s.shuffles++;
  }
}

export const gemswap: SoloRules<GemState> = {
  create(seed, d: Difficulty) {
    const s: GemState = {
      board: [],
      colors: byLevel(d, 5, 5, 6, 6, 7, 7),
      rng: seed >>> 0,
      sel: null,
      moves: byLevel(d, 30, 26, 24, 22, 20, 18),
      target: byLevel(d, 1200, 1600, 2200, 2800, 3400, 4200),
      score: 0,
      stones: 0,
      lastChain: 0,
      note: null,
      over: false,
      shuffles: 0,
    };
    // Deal without ready-made lines.
    for (let i = 0; i < GEM_N * GEM_N; i++) {
      let v = 0;
      for (let k = 0; k < 20; k++) {
        v = Math.floor(gemRand(s) * s.colors);
        const x = i % GEM_N;
        const y = Math.floor(i / GEM_N);
        const h = x >= 2 && s.board[i - 1] === v && s.board[i - 2] === v;
        const vv = y >= 2 && s.board[i - GEM_N] === v && s.board[i - 2 * GEM_N] === v;
        if (!h && !vv) break;
      }
      s.board.push(v);
    }
    // Stones (Hard and up) in the lower half, where matches reach them.
    const stones = byLevel(d, 0, 0, 0, 4, 7, 10);
    for (let k = 0; k < stones; k++) {
      const i = GEM_N * 3 + Math.floor(gemRand(s) * GEM_N * 5);
      if (s.board[i]! >= 0) {
        s.board[i] = STONE;
        s.stones++;
      }
    }
    gemShuffle(s);
    return s;
  },
  apply(s, a) {
    if (s.over) fail('Game over');
    const n = clone(s);
    n.note = null;
    if (a?.end) {
      n.over = true;
      return n;
    }
    const i = isInt(a?.pick, 0, GEM_N * GEM_N - 1) ? a.pick : fail('Pick a gem');
    if (n.board[i]! < 0) fail('That’s a stone');
    if (n.sel === null || n.sel === i) {
      n.sel = n.sel === i ? null : i;
      return n;
    }
    if (!adjacent(n.sel, i)) {
      n.sel = i;
      return n;
    }
    const trial = swapped(n.board, n.sel, i);
    n.sel = null;
    if (!gemRuns(trial).size) {
      n.note = 'No line there: try another swap';
      return n;
    }
    n.board = trial;
    n.moves -= 1;
    n.score += gemResolve(n);
    if (n.score >= n.target && n.stones === 0) {
      // Every move left is worth a bonus.
      n.score += n.moves * 60;
      n.over = true;
      return n;
    }
    if (n.moves <= 0) {
      n.over = true;
      return n;
    }
    if (!gemHasMove(n.board)) {
      gemShuffle(n);
      n.note = 'No swaps left: the gems were reshuffled';
    }
    return n;
  },
  status: (s) => ({
    done: s.over,
    won: s.score >= s.target && s.stones === 0,
    score: s.score,
    summary:
      s.score >= s.target && s.stones === 0
        ? `Target reached with ${s.moves} moves to spare`
        : `${s.score} of ${s.target}${s.stones ? `, ${s.stones} stones left` : ''}`,
  }),
  scene(s): Scene {
    const cells: SceneCell[] = s.board.map((v, i) =>
      v === STONE
        ? { bg: '#334155', text: '🪨' }
        : {
            bg: GEM_COLORS[v],
            text: GEM_MARKS[v],
            fg: '#FFFFFF',
            round: true,
            ring: s.sel === i ? '#FFFFFF' : undefined,
            bold: true,
            action: { pick: i },
          },
    );
    return {
      status:
        s.note ??
        (s.sel !== null
          ? 'Now tap a gem next to it to swap'
          : s.lastChain > 1
            ? `Chain ×${s.lastChain}!`
            : s.stones
              ? 'Line up 3 or more. Matches next to 🪨 break them'
              : 'Swap two neighbours to line up 3 or more'),
      statusTone: s.note ? 'warn' : s.lastChain > 1 ? 'good' : 'info',
      stats: [
        { label: 'Score', value: `${s.score} / ${s.target}` },
        { label: 'Moves', value: String(s.moves), color: s.moves <= 3 ? SCENE.bad : undefined },
        ...(s.stones ? [{ label: 'Stones', value: String(s.stones) }] : []),
      ],
      grids: [{ cols: GEM_N, rows: GEM_N, gap: 3, bg: '#0F172A', cells, fontScale: 0.5 }],
      controls: [{ label: 'Finish now', action: { end: true } }],
    };
  },
};

export const ARCADE_RULES = { glowworm, poprush, gemswap } as const;
