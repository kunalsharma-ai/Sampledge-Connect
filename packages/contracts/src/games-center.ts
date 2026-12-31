/**
 * Eleven games of the Gaming Center (docs/games-center.md): Brick Breaker, Bubble Shooter, Maze
 * Chase, Space Defender, Tap Flyer, Stack Tower, Quick Tap, Timing Challenge, Parking Challenge,
 * Archery and Target Range. All art and names of characters are original.
 *
 * Same contract as the action games: the device plays and logs, the server replays the log once.
 * Fixed 20 ms steps and only + − × ÷ and square roots, so every device agrees. Places are in the
 * 800 × 500 picture.
 */
import {
  KEY,
  TICKS_PER_SEC,
  happen,
  hurt,
  newRun,
  realtime,
  remember,
  sweep,
  tickSecs,
  type GameRun,
} from './games-adventure.js';
import { seededRandom } from './games-rules.js';
import { byLevel, isInt, type Difficulty, type SoloRules } from './games-solo.js';

export const CENTER_IDS = [
  'brickbreak',
  'bubbleshoot',
  'mazechase',
  'spacedefend',
  'tapflyer',
  'stacktower',
  'quicktap',
  'timing',
  'parking',
  'archery',
  'targetrange',
] as const;
export type CenterGameId = (typeof CENTER_IDS)[number];

const DT = 0.02;
const S = TICKS_PER_SEC;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const towards = (a: number, b: number, step: number) =>
  a < b ? Math.min(b, a + step) : Math.max(b, a - step);
const dist = (ax: number, ay: number, bx: number, by: number) =>
  Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));
const hearts = (n: number) => '♥'.repeat(Math.max(0, n)) || '0';
/** Good moments in a row are worth more, up to five times. */
const times = (n: number) => Math.min(5, 1 + Math.floor(n / 5));

/** Chance inside a run: part of the position, so a replay rolls the same. */
interface Rolls {
  roll: number;
}
const startRoll = (seed: number, salt: number) => (Math.imul(seed ^ salt, 2654435761) ^ salt) >>> 0;
function roll(s: Rolls): number {
  s.roll = (Math.imul(s.roll, 1103515245) + 12345) >>> 0;
  return ((s.roll >>> 8) & 0xffff) / 65536;
}
const pick = (s: Rolls, n: number) => Math.min(n - 1, Math.floor(roll(s) * n));
function win(s: GameRun, extra: number) {
  s.over = 'won';
  s.pts += extra;
  happen(s, 'stage', 400, 250);
}
function lose(s: GameRun) {
  s.over = 'lost';
  happen(s, 'lost', 400, 250);
}
const isPoint = (a: Record<string, unknown>) => isInt(a.x, 0, 800) && isInt(a.y, 0, 500);

// =============================================================== Brick Breaker

export const BRICK = { cols: 12, w: 62, h: 22, left: 28, top: 72, r: 8, paddle: 462, time: 300 } as const; // prettier-ignore
export interface BrickState extends GameRun, Rolls {
  game: 'brickbreak';
  /** Middle of the paddle and where a finger wants it (null: only keys). */
  x: number;
  to: number | null;
  balls: { x: number; y: number; vx: number; vy: number }[];
  /** Steps until the ball leaves the paddle. */
  serve: number;
  /** Hits each brick still takes; 0 = gone. */
  bricks: number[];
  drops: { k: 'wide' | 'slow' | 'multi' | 'heart'; x: number; y: number }[];
  wide: number;
  slow: number;
  chain: number;
}
const brickSpeed = (d: Difficulty) => byLevel(d, 270, 305, 340, 380, 420, 460);
export const brickHalf = (s: Pick<BrickState, 'difficulty' | 'wide'>) =>
  byLevel(s.difficulty, 70, 64, 57, 51, 46, 41) * (s.wide ? 1.5 : 1);
export const brickAt = (i: number) => ({
  x: BRICK.left + (i % BRICK.cols) * BRICK.w,
  y: BRICK.top + Math.floor(i / BRICK.cols) * BRICK.h,
});
function brickWall(seed: number, d: Difficulty): number[] {
  const rand = seededRandom((seed ^ 0xb21c) >>> 0);
  const rows = byLevel(d, 3, 4, 4, 5, 6, 7);
  const shape = Math.floor(rand() * 4);
  const out: number[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < BRICK.cols; c++) {
      // The same on both sides: full rows, a checkerboard, columns or a hill.
      const m = Math.min(c, BRICK.cols - 1 - c);
      const there = shape === 0 || (shape === 1 ? (m + r) % 2 === 0 : shape === 2 ? m % 3 !== 2 : m >= rows - 1 - r); // prettier-ignore
      const hard = r === 0 ? byLevel(d, 1, 1, 2, 2, 3, 3) : r === 1 ? byLevel(d, 1, 1, 1, 2, 2, 2) : 1; // prettier-ignore
      out.push(there ? hard : 0);
    }
  return out;
}
export const brickbreak = realtime<BrickState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 2, 2)),
    game: 'brickbreak',
    roll: startRoll(seed, 0x11b1),
    x: 400,
    to: null,
    balls: [],
    serve: 40,
    bricks: brickWall(seed, d),
    drops: [],
    wide: 0,
    slow: 0,
    chain: 0,
  }),
  act(s, a) {
    if (!isInt(a.x, 0, 800)) return false;
    s.to = a.x as number;
    return true;
  },
  step(s) {
    const half = brickHalf(s);
    if (s.wide) s.wide--;
    if (s.slow) s.slow--;
    const dir = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
    if (dir) s.to = null;
    s.x = dir ? s.x + dir * 640 * DT : s.to === null ? s.x : towards(s.x, s.to, 1100 * DT);
    s.x = clamp(s.x, half, 800 - half);
    const speed = brickSpeed(s.difficulty) * (1 + Math.min(0.25, s.tick / S / 480)) * (s.slow ? 0.7 : 1); // prettier-ignore
    if (!s.balls.length) {
      if (--s.serve > 0) return;
      const vx = (roll(s) - 0.5) * 0.9;
      s.balls.push({ x: s.x, y: BRICK.paddle - 12, vx, vy: -Math.sqrt(1 - vx * vx) });
      happen(s, 'hop', s.x, BRICK.paddle);
    }
    for (const b of s.balls) {
      b.x += b.vx * speed * DT;
      b.y += b.vy * speed * DT;
      if (b.x < BRICK.r || b.x > 800 - BRICK.r) {
        b.vx = b.x < BRICK.r ? Math.abs(b.vx) : -Math.abs(b.vx);
        b.x = clamp(b.x, BRICK.r, 800 - BRICK.r);
        happen(s, 'step', b.x, b.y);
      }
      if (b.y < 64 + BRICK.r) {
        b.vy = Math.abs(b.vy);
        b.y = 64 + BRICK.r;
      }
      if (b.vy > 0 && b.y > BRICK.paddle - BRICK.r && b.y < BRICK.paddle + 12 && Math.abs(b.x - s.x) < half + BRICK.r) {
        // Where it lands on the paddle decides where it goes.
        const off = clamp((b.x - s.x) / half, -1, 1) * 0.85;
        b.vx = off;
        b.vy = -Math.sqrt(1 - off * off);
        b.y = BRICK.paddle - BRICK.r;
        s.chain = 0;
        s.right++;
        happen(s, 'knock', b.x, b.y);
      } // prettier-ignore
      for (const [i, hp] of s.bricks.entries()) {
        if (!hp) continue;
        const o = brickAt(i);
        const dx = b.x - clamp(b.x, o.x, o.x + BRICK.w);
        const dy = b.y - clamp(b.y, o.y, o.y + BRICK.h);
        if (dx * dx + dy * dy > BRICK.r * BRICK.r) continue;
        const side = Math.min(b.x - o.x + BRICK.r, o.x + BRICK.w - b.x + BRICK.r);
        const flat = Math.min(b.y - o.y + BRICK.r, o.y + BRICK.h - b.y + BRICK.r);
        if (side < flat) b.vx = b.x < o.x + BRICK.w / 2 ? -Math.abs(b.vx) : Math.abs(b.vx);
        else b.vy = b.y < o.y + BRICK.h / 2 ? -Math.abs(b.vy) : Math.abs(b.vy);
        s.bricks[i] = hp - 1;
        s.chain++;
        s.pts += 10 * times(s.chain);
        happen(s, hp > 1 ? 'knock' : 'coin', o.x + BRICK.w / 2, o.y + BRICK.h / 2);
        if (hp === 1) {
          s.coins++;
          if (roll(s) < 0.14 && s.drops.length < 3) {
            const p = roll(s);
            const k = p < 0.4 ? 'wide' : p < 0.65 ? 'multi' : p < 0.9 ? 'slow' : 'heart';
            s.drops.push({ k, x: o.x + BRICK.w / 2, y: o.y });
          }
        }
        break;
      }
      // Never almost flat: a ball that only goes left and right would take forever.
      if (Math.abs(b.vy) < 0.25) {
        b.vy = b.vy < 0 ? -0.25 : 0.25;
        b.vx = (b.vx < 0 ? -1 : 1) * Math.sqrt(1 - 0.0625);
      }
    }
    for (const o of s.drops) {
      o.y += 130 * DT;
      if (Math.abs(o.y - BRICK.paddle) > 14 || Math.abs(o.x - s.x) > half + 14) continue;
      if (o.k === 'heart') s.lives = Math.min(5, s.lives + 1);
      else if (o.k === 'multi') {
        const b = s.balls[0];
        if (b && s.balls.length < 4) {
          s.balls.push({ x: b.x, y: b.y, vx: -b.vx, vy: b.vy });
          s.balls.push({ x: b.x, y: b.y, vx: b.vx * 0.4, vy: -Math.sqrt(1 - b.vx * b.vx * 0.16) });
        }
      } else s[o.k] = 10 * S;
      s.pts += 25;
      happen(s, o.k === 'multi' ? 'double' : o.k === 'wide' ? 'magnet' : o.k, o.x, o.y);
      o.y = 999;
    }
    s.drops = s.drops.filter((o) => o.y < 500);
    s.balls = s.balls.filter((b) => b.y < 510);
    if (s.bricks.every((b) => !b))
      return win(s, 200 + s.lives * 100 + 2 * Math.floor(BRICK.time - s.tick / S));
    if (!s.balls.length) {
      hurt(s, s.x, BRICK.paddle);
      s.chain = 0;
      s.wide = 0;
      s.serve = 50;
      s.drops = [];
    }
    if (!s.over && s.tick >= BRICK.time * S) lose(s);
  },
  summary: (s) => {
    const left = s.bricks.filter(Boolean).length;
    return left ? `${left} bricks left` : 'The whole wall is down';
  },
  stats: (s) => [
    { label: 'Points', value: String(Math.round(s.pts)) },
    { label: 'Bricks', value: String(s.coins) },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Bubble Shooter

export const BUBBLE = { cols: 15, size: 36, row: 31, left: 130, top: 84, x: 400, y: 460, end: 10, time: 300 } as const; // prettier-ignore
export interface BubbleState extends GameRun, Rolls {
  game: 'bubbleshoot';
  /** Rows of 15: 0 empty, 1.. a colour. Every second row is half a bubble to the right. */
  grid: number[];
  /** Which rows are shifted: changes when a new row pushes the others down. */
  shift: 0 | 1;
  now: number;
  next: number;
  /** Where the arrow points. */
  ax: number;
  ay: number;
  fly: { path: [number, number][]; step: number; to: number; colour: number } | null;
  /** Shots without a pop until the next row comes down. */
  misses: number;
  rows: number;
  chain: number;
}
const bubbleColours = (d: Difficulty) => byLevel(d, 3, 4, 4, 5, 5, 6);
export const bubbleMisses = (d: Difficulty) => byLevel(d, 7, 6, 6, 5, 5, 4);
const shifted = (s: Pick<BubbleState, 'shift'>, r: number) => (r + s.shift) % 2 === 1;
export function bubbleXY(s: Pick<BubbleState, 'shift'>, i: number) {
  const r = Math.floor(i / BUBBLE.cols);
  const c = i % BUBBLE.cols;
  return {
    x: BUBBLE.left + 18 + c * 36 + (shifted(s, r) ? 18 : 0),
    y: BUBBLE.top + r * BUBBLE.row,
  };
}
const cellOk = (s: BubbleState, i: number) =>
  i >= 0 && !(shifted(s, Math.floor(i / BUBBLE.cols)) && i % BUBBLE.cols === BUBBLE.cols - 1);
function around(s: BubbleState, i: number): number[] {
  const r = Math.floor(i / BUBBLE.cols);
  const c = i % BUBBLE.cols;
  const o = shifted(s, r) ? 1 : 0;
  return ([[r, c - 1], [r, c + 1], [r - 1, c - 1 + o], [r - 1, c + o], [r + 1, c - 1 + o], [r + 1, c + o]] as const)
    .filter(([y, x]) => y >= 0 && x >= 0 && x < BUBBLE.cols)
    .map(([y, x]) => y * BUBBLE.cols + x)
    .filter((k) => cellOk(s, k));
} // prettier-ignore
/** The way of a shot towards a point: every step of it, and the cell it stops in. */
export function bubblePath(s: BubbleState, ax: number, ay: number) {
  let dx = ax - BUBBLE.x;
  let dy = Math.min(ay - BUBBLE.y, -Math.abs(dx) * 0.16 - 1);
  const len = Math.sqrt(dx * dx + dy * dy);
  dx = (dx / len) * 15;
  dy = (dy / len) * 15;
  let x: number = BUBBLE.x;
  let y: number = BUBBLE.y;
  const path: [number, number][] = [[x, y]];
  const [lo, hi] = [BUBBLE.left + 18, BUBBLE.left + 558 - 18];
  for (let n = 0; n < 400; n++) {
    x += dx;
    y += dy;
    if (x < lo || x > hi) {
      dx = -dx;
      x = x < lo ? 2 * lo - x : 2 * hi - x;
    }
    path.push([x, y]);
    let hit = y <= BUBBLE.top;
    for (let i = 0; !hit && i < s.grid.length; i++) {
      if (!s.grid[i]) continue;
      const o = bubbleXY(s, i);
      hit = Math.abs(o.y - y) < 31 && dist(o.x, o.y, x, y) < 31;
    }
    if (hit) break;
  }
  let to = -1;
  let best = 1e9;
  for (let i = 0; i < (BUBBLE.end + 3) * BUBBLE.cols; i++) {
    if (s.grid[i] || !cellOk(s, i)) continue;
    const o = bubbleXY(s, i);
    const d = dist(o.x, o.y, x, y);
    if (d < best && (i < BUBBLE.cols || around(s, i).some((k) => s.grid[k]))) [to, best] = [i, d];
  }
  return { path, to };
}
/** The bubbles of one colour that touch, from `i`. */
export function bubbleGroup(s: BubbleState, i: number, colour: number): number[] {
  const seen = [i];
  for (const k of seen)
    for (const n of around(s, k)) if (s.grid[n] === colour && !seen.includes(n)) seen.push(n);
  return seen;
}
function bubbleLoose(s: BubbleState): number[] {
  const held: number[] = [];
  for (let c = 0; c < BUBBLE.cols; c++) if (s.grid[c]) held.push(c);
  const has = new Set(held);
  for (const k of held)
    for (const n of around(s, k))
      if (s.grid[n] && !has.has(n)) {
        has.add(n);
        held.push(n);
      }
  return s.grid.flatMap((v, i) => (v && !has.has(i) ? [i] : []));
}
function bubbleRow(s: BubbleState, r: number, colours: number, prev: number): number[] {
  let k = prev || 1 + pick(s, colours);
  return Array.from({ length: BUBBLE.cols }, (_, c) => {
    // Neighbours are often the same: there is always something to aim at.
    if (roll(s) > 0.55) k = 1 + pick(s, colours);
    return shifted(s, r) && c === BUBBLE.cols - 1 ? 0 : k;
  });
}
function nextColour(s: BubbleState): number {
  const left = [...new Set(s.grid.filter(Boolean))].sort((a, b) => a - b);
  return left.length ? left[pick(s, left.length)]! : 1;
}
export const bubbleshoot = realtime<BubbleState>({
  create(seed, d) {
    const s: BubbleState = {
      ...newRun(seed, d, 1),
      game: 'bubbleshoot',
      roll: startRoll(seed, 0xb0b1),
      grid: [],
      shift: 0,
      now: 1,
      next: 1,
      ax: 400,
      ay: 100,
      fly: null,
      misses: bubbleMisses(d),
      rows: byLevel(d, 1, 2, 3, 3, 4, 5),
      chain: 0,
    };
    for (let r = 0; r < byLevel(d, 3, 4, 5, 5, 6, 6); r++)
      s.grid.push(...bubbleRow(s, r, bubbleColours(d), 0));
    s.now = nextColour(s);
    s.next = nextColour(s);
    return s;
  },
  act(s, a) {
    if (a.fire !== undefined) {
      if (s.fly) return true;
      const { path, to } = bubblePath(s, s.ax, s.ay);
      s.fly = { path, step: 0, to, colour: s.now };
      s.now = s.next;
      s.next = nextColour(s);
      happen(s, 'hop', BUBBLE.x, BUBBLE.y);
      return true;
    }
    if (a.swap !== undefined) {
      if (!s.fly) [s.now, s.next] = [s.next, s.now];
      return true;
    }
    if (!isPoint(a)) return false;
    s.ax = a.x as number;
    s.ay = a.y as number;
    return true;
  },
  step(s) {
    const turn = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
    if (turn) {
      // The arrow point slides along an arch above the shooter.
      if (s.ay !== 200) [s.ax, s.ay] = [clamp(400 + ((s.ax - 400) * 260) / Math.max(40, 460 - s.ay), 0, 800), 200]; // prettier-ignore
      s.ax = clamp(s.ax + turn * 260 * DT, 0, 800);
    }
    if (s.fly) {
      s.fly.step++;
      if (s.fly.step >= s.fly.path.length) {
        const { to, colour } = s.fly;
        s.fly = null;
        while (s.grid.length <= to) s.grid.push(0);
        s.grid[to] = colour;
        const group = bubbleGroup(s, to, colour);
        const at = bubbleXY(s, to);
        if (group.length >= 3) {
          for (const i of group) s.grid[i] = 0;
          const loose = bubbleLoose(s);
          for (const i of loose) s.grid[i] = 0;
          s.chain++;
          s.right++;
          s.coins += group.length + loose.length;
          s.pts += (group.length * 10 + loose.length * 20) * Math.min(5, s.chain);
          happen(s, loose.length ? 'gem' : 'coin', at.x, at.y);
          if (loose.length) happen(s, 'fall', at.x, loose.length);
        } else {
          s.chain = 0;
          s.wrong++;
          happen(s, 'land', at.x, at.y);
          if (--s.misses <= 0) {
            s.misses = bubbleMisses(s.difficulty);
            if (s.rows > 0) {
              s.rows--;
              s.shift = s.shift ? 0 : 1;
              s.grid = [...bubbleRow(s, 0, bubbleColours(s.difficulty), 0), ...s.grid];
              happen(s, 'wave', 400, 100);
            }
          }
        }
        if (s.grid.every((v) => !v))
          return win(s, 300 + 2 * Math.floor(Math.max(0, BUBBLE.time - s.tick / S)));
        if (s.grid.some((v, i) => v && i >= BUBBLE.end * BUBBLE.cols)) return lose(s);
        // Never a colour that is gone.
        const left = new Set(s.grid.filter(Boolean));
        if (!left.has(s.now)) s.now = nextColour(s);
        if (!left.has(s.next)) s.next = nextColour(s);
      }
    }
    if (s.tick >= BUBBLE.time * S) lose(s);
  },
  summary: (s) => {
    const left = s.grid.filter(Boolean).length;
    return left ? `${left} bubbles left` : 'Every bubble popped';
  },
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Popped', value: String(s.coins) },
    { label: 'Time', value: `${tickSecs(BUBBLE.time * S - s.tick)} s` },
  ],
});

// =============================================================== Maze Chase

export const MAZE = { cols: 19, rows: 11, cell: 38, left: 39, top: 66, time: 240 } as const;
export interface MazeMap {
  /** 1 = way, 0 = wall. */
  open: number[];
  lights: number;
  gems: number[];
}
interface Walker {
  c: number;
  r: number;
  dx: number;
  dy: number;
  /** 0..1 on the way to the next cell. */
  p: number;
}
export interface ChaseState extends GameRun, Rolls {
  game: 'mazechase';
  me: Walker;
  want: [number, number];
  wisps: (Walker & { rest: number })[];
  /** Cells whose light is collected. */
  got: number[];
  /** Steps the wisps still run away. */
  power: number;
  chain: number;
}
const cellId = (c: number, r: number) => r * MAZE.cols + c;
const WAYS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
export const mazeMap = remember((seed: number): MazeMap => {
  const rand = seededRandom((seed ^ 0x3a2e) >>> 0);
  const { cols, rows } = MAZE;
  const open = Array<number>(cols * rows).fill(0);
  const at = (c: number, r: number) => (c < 0 || r < 0 || c >= cols || r >= rows ? 0 : open[cellId(c, r)]!); // prettier-ignore
  const todo: [number, number][] = [[1, 1]];
  open[cellId(1, 1)] = 1;
  while (todo.length) {
    const [c, r] = todo.at(-1)!;
    const go = WAYS.filter(
      ([x, y]) =>
        c + 2 * x > 0 && c + 2 * x < cols - 1 && r + 2 * y > 0 && r + 2 * y < rows - 1 && !at(c + 2 * x, r + 2 * y),
    ); // prettier-ignore
    if (!go.length) {
      todo.pop();
      continue;
    }
    const [x, y] = go[Math.floor(rand() * go.length)]!;
    open[cellId(c + x, r + y)] = 1;
    open[cellId(c + 2 * x, r + 2 * y)] = 1;
    todo.push([c + 2 * x, r + 2 * y]);
  }
  // No dead ends: every corner can be left on another side.
  for (let r = 1; r < rows; r += 2)
    for (let c = 1; c < cols; c += 2) {
      const ways = WAYS.filter(([x, y]) => at(c + x, r + y)).length;
      if (ways > 1 && rand() > 0.12) continue;
      const shut = WAYS.filter(([x, y]) => !at(c + x, r + y) && at(c + 2 * x, r + 2 * y));
      if (shut.length) {
        const [x, y] = shut[Math.floor(rand() * shut.length)]!;
        open[cellId(c + x, r + y)] = 1;
      }
    }
  const gems = [
    [1, 1],
    [cols - 2, 1],
    [cols - 2, rows - 2],
    [9, 5],
  ].map(([c, r]) => cellId(c!, r!));
  return { open, gems, lights: open.filter(Boolean).length - 1 };
});
const mazeOpen = (m: MazeMap, c: number, r: number) =>
  c >= 0 && r >= 0 && c < MAZE.cols && r < MAZE.rows && !!m.open[cellId(c, r)];
const mazeStart = (): Walker => ({ c: 1, r: MAZE.rows - 2, dx: 0, dy: 0, p: 0 });
const wispStart = (i: number): ChaseState['wisps'][number] => ({
  c: [17, 9, 17, 9][i]!,
  r: [1, 1, 9, 5][i]!,
  dx: 0,
  dy: 0,
  p: 0,
  rest: 60 + i * 70,
});
export const mazeXY = (w: Walker) => ({ x: w.c + w.dx * w.p, y: w.r + w.dy * w.p });
const mazePower = (d: Difficulty) => byLevel(d, 9, 8, 7, 6, 5, 4) * S;
export const mazechase = realtime<ChaseState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 3, 2)),
    game: 'mazechase',
    roll: startRoll(seed, 0x3a2e),
    me: mazeStart(),
    want: [0, 0],
    wisps: Array.from({ length: byLevel(d, 2, 2, 2, 3, 3, 3) }, (_, i) => wispStart(i)),
    got: [cellId(1, MAZE.rows - 2)],
    power: 0,
    chain: 0,
  }),
  act(s, a) {
    const i = ['left', 'right', 'up', 'down'].indexOf(String(a.go));
    if (i < 0) return false;
    s.want = [...WAYS[i]!];
    return true;
  },
  step(s) {
    const m = mazeMap(s.seed, 'easy');
    if (s.power) s.power--;
    const me = s.me;
    const [wx, wy] = s.want;
    if ((me.dx || me.dy) && wx === -me.dx && wy === -me.dy) {
      // Turning round works at once, everything else at the next corner.
      me.c += me.dx;
      me.r += me.dy;
      me.p = 1 - me.p;
      me.dx = wx;
      me.dy = wy;
    }
    if (me.dx || me.dy) me.p += 5.4 * DT;
    if (me.p >= 1 || (!me.dx && !me.dy)) {
      if (me.p >= 1) {
        me.c += me.dx;
        me.r += me.dy;
        me.p -= 1;
      }
      const id = cellId(me.c, me.r);
      if (!s.got.includes(id)) {
        s.got.push(id);
        s.coins++;
        s.right++;
        const gem = m.gems.includes(id);
        s.pts += gem ? 50 : 10;
        happen(s, gem ? 'shield' : 'step', me.c, me.r);
        if (gem) {
          s.power = mazePower(s.difficulty);
          s.chain = 0;
        }
        if (s.coins >= m.lights)
          return win(s, 300 + s.lives * 100 + 2 * Math.floor(MAZE.time - s.tick / S));
      }
      if ((wx || wy) && mazeOpen(m, me.c + wx, me.r + wy)) {
        me.dx = wx;
        me.dy = wy;
      } else if (!mazeOpen(m, me.c + me.dx, me.r + me.dy)) {
        me.dx = 0;
        me.dy = 0;
        me.p = 0;
      }
    }
    const here = mazeXY(me);
    const clever = byLevel(s.difficulty, 0.2, 0.3, 0.4, 0.5, 0.55, 0.65);
    const fast = byLevel(s.difficulty, 2.4, 2.8, 3.2, 3.5, 3.7, 4) * (s.power ? 0.6 : 1);
    for (const [i, w] of s.wisps.entries()) {
      if (w.rest) {
        w.rest--;
        continue;
      }
      if (w.dx || w.dy) w.p += fast * DT;
      if (w.p >= 1 || (!w.dx && !w.dy)) {
        if (w.p >= 1) {
          w.c += w.dx;
          w.r += w.dy;
          w.p -= 1;
        }
        const all = WAYS.filter(([x, y]) => mazeOpen(m, w.c + x, w.r + y));
        const on = all.filter(([x, y]) => x !== -w.dx || y !== -w.dy || (!w.dx && !w.dy));
        const go = on.length ? on : all;
        const far = ([x, y]: [number, number]) => dist(w.c + x, w.r + y, here.x, here.y) * (s.power ? -1 : 1); // prettier-ignore
        const best = [...go].sort((a, b) => far(a) - far(b))[0]!;
        const [x, y] = roll(s) < clever ? best : go[pick(s, go.length)]!;
        w.dx = x;
        w.dy = y;
      }
      const at = mazeXY(w);
      if (dist(at.x, at.y, here.x, here.y) > 0.6) continue;
      if (s.power) {
        s.chain++;
        s.pts += 100 * s.chain;
        happen(s, 'stomp', w.c, w.r);
        s.wisps[i] = { ...wispStart(i), rest: 4 * S };
      } else if (s.tick >= s.safe) {
        hurt(s, me.c, me.r, 60);
        s.me = mazeStart();
        s.want = [0, 0];
        s.wisps = s.wisps.map((_, k) => wispStart(k));
        return;
      }
    }
    if (s.tick >= MAZE.time * S) lose(s);
  },
  summary: (s) => `${s.coins} of ${mazeMap(s.seed, 'easy').lights} lights`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Lights', value: `${s.coins} / ${mazeMap(s.seed, 'easy').lights}` },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Space Defender

export const SPACE = { y: 450, half: 24, cols: 8, dx: 66, dy: 44, bolt: 11 } as const;
export interface SpaceState extends GameRun, Rolls {
  game: 'spacedefend';
  x: number;
  to: number | null;
  wave: number;
  /** Step the wave came in, and how far it has sunk. */
  from: number;
  sink: number;
  /** Hits left of every drone; in the last wave one mothership. */
  drones: number[];
  shots: { x: number; y: number }[];
  bolts: { x: number; y: number; vx: number }[];
  drops: { k: 'double' | 'shield' | 'heart'; x: number; y: number }[];
  double: number;
  shield: number;
  chain: number;
}
export const spaceWaves = (d: Difficulty) => byLevel(d, 3, 3, 4, 4, 5, 5);
export const spaceBoss = (s: Pick<SpaceState, 'wave' | 'difficulty'>) => s.wave === spaceWaves(s.difficulty); // prettier-ignore
const bossHp = (d: Difficulty) => byLevel(d, 20, 28, 36, 46, 58, 70);
function spaceWave(s: Pick<SpaceState, 'wave' | 'difficulty'>): number[] {
  if (spaceBoss(s)) return [bossHp(s.difficulty)];
  const rows = Math.min(4, byLevel(s.difficulty, 1, 2, 2, 2, 3, 3) + (s.wave > 2 ? 1 : 0));
  const tough = byLevel(s.difficulty, 0, 0, 0, 1, 1, 2);
  return Array.from({ length: rows * SPACE.cols }, (_, i) => (i < tough * SPACE.cols ? 2 : 1));
}
export function dronePlace(s: SpaceState, i: number) {
  const t = s.tick - s.from;
  // They fly in from the top, then swing from side to side and sink slowly.
  const drop = Math.max(0, 60 - t) * 4;
  if (spaceBoss(s)) return { x: 110 + sweep(580, 2.2, t), y: 130 - drop + s.sink, r: 52 };
  const v = byLevel(s.difficulty, 0.9, 1.1, 1.4, 1.7, 2, 2.3);
  return {
    x: 60 + (i % SPACE.cols) * SPACE.dx + sweep(218, v, t),
    y: 92 + Math.floor(i / SPACE.cols) * SPACE.dy - drop + s.sink,
    r: 20,
  };
}
export const spacedefend = realtime<SpaceState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 5, 4, 4, 3, 3)),
    game: 'spacedefend',
    roll: startRoll(seed, 0x5bace),
    x: 400,
    to: null,
    wave: 1,
    from: 0,
    sink: 0,
    drones: spaceWave({ wave: 1, difficulty: d }),
    shots: [],
    bolts: [],
    drops: [],
    double: 0,
    shield: 0,
    chain: 0,
  }),
  act(s, a) {
    if (!isInt(a.x, 0, 800)) return false;
    s.to = a.x as number;
    return true;
  },
  step(s) {
    if (s.double) s.double--;
    const dir = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
    if (dir) s.to = null;
    const go = 430 * DT;
    s.x = clamp(dir ? s.x + dir * go : s.to === null ? s.x : towards(s.x, s.to, go), 30, 770);
    const boss = spaceBoss(s);
    const t = s.tick - s.from;
    s.sink += byLevel(s.difficulty, 3, 4, 5, 6, 7, 8) * (boss ? 0.6 : 1) * DT;
    if (t > 30 && s.tick % 15 === 0) {
      if (s.double) s.shots.push({ x: s.x - 12, y: SPACE.y - 24 }, { x: s.x + 12, y: SPACE.y - 24 });
      else s.shots.push({ x: s.x, y: SPACE.y - 28 });
    } // prettier-ignore
    for (const o of s.shots) o.y -= SPACE.bolt;
    let low = 0;
    for (const [i, hp] of s.drones.entries()) {
      if (!hp) continue;
      const d = dronePlace(s, i);
      low = Math.max(low, d.y + d.r);
      for (const o of s.shots) {
        if (o.y < 0 || !s.drones[i] || Math.abs(o.x - d.x) > d.r + 3 || Math.abs(o.y - d.y) > d.r) continue; // prettier-ignore
        o.y = -99;
        s.drones[i]!--;
        s.right++;
        if (s.drones[i]) {
          s.pts += 5;
          happen(s, 'knock', o.x, d.y);
          continue;
        }
        s.chain++;
        s.coins++;
        s.pts += boss ? 500 : 20 * times(s.chain);
        happen(s, 'stomp', d.x, d.y);
        if (!boss && roll(s) < 0.1) {
          const p = roll(s);
          s.drops.push({ k: p < 0.5 ? 'double' : p < 0.85 ? 'shield' : 'heart', x: d.x, y: d.y });
        }
      }
    }
    s.shots = s.shots.filter((o) => o.y > 40);
    // They shoot back.
    if (t > 90) {
      const alive = s.drones.flatMap((hp, i) => (hp ? [i] : []));
      const speed = byLevel(s.difficulty, 0.9, 1.2, 1.5, 1.9, 2.3, 2.7) * (boss ? 0.55 : 1);
      if (alive.length && roll(s) < speed * DT && s.bolts.length < 9) {
        const d = dronePlace(s, alive[pick(s, alive.length)]!);
        const sides = boss ? [-1.6, 0, 1.6] : [0];
        for (const vx of sides) s.bolts.push({ x: d.x, y: d.y + d.r, vx });
        happen(s, 'miss', d.x, d.y);
      }
    }
    const fall = byLevel(s.difficulty, 170, 195, 220, 245, 270, 300) * DT;
    const struck = (x: number, y: number) => {
      if (s.tick < s.safe) return;
      s.chain = 0;
      if (s.shield) {
        s.shield = 0;
        s.safe = s.tick + 40;
        happen(s, 'block', x, y);
      } else hurt(s, x, y, 80);
    };
    for (const b of s.bolts) {
      b.y += fall;
      b.x += b.vx;
      if (Math.abs(b.x - s.x) < SPACE.half - 2 && Math.abs(b.y - SPACE.y) < 18) {
        b.y = 999;
        struck(s.x, SPACE.y);
        if (s.over) return;
      }
    }
    s.bolts = s.bolts.filter((b) => b.y < 500);
    for (const o of s.drops) {
      o.y += 120 * DT;
      if (Math.abs(o.x - s.x) > 36 || Math.abs(o.y - SPACE.y) > 24) continue;
      if (o.k === 'heart') s.lives = Math.min(5, s.lives + 1);
      else if (o.k === 'shield') s.shield = 1;
      else s.double = 10 * S;
      happen(s, o.k, o.x, o.y);
      o.y = 999;
    }
    s.drops = s.drops.filter((o) => o.y < 500);
    if (low > 415) {
      // They got through: they fly back up, but it costs a life.
      s.sink = 0;
      s.from = s.tick;
      s.bolts = [];
      hurt(s, s.x, SPACE.y, 100);
      if (s.over) return;
    }
    if (s.drones.every((hp) => !hp)) {
      if (boss) return win(s, 300 + s.lives * 100);
      s.wave++;
      s.from = s.tick;
      s.sink = 0;
      s.bolts = [];
      s.drones = spaceWave(s);
      s.pts += 100;
      happen(s, 'wave', s.wave, 0);
    }
  },
  summary: (s) => `Wave ${s.wave} of ${spaceWaves(s.difficulty)}, ${s.coins} drones down`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Wave', value: `${s.wave} / ${spaceWaves(s.difficulty)}` },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Tap Flyer

export const FLY = { x: 200, r: 15, gravity: 1350, flap: 400, wide: 72, top: 64, floor: 470 } as const; // prettier-ignore
export interface FlyCourse {
  gates: { x: number; y: number; span: number; v: number }[];
  gap: number;
  speed: number;
  goal: number;
}
export interface FlyState extends GameRun {
  game: 'tapflyer';
  d: number;
  y: number;
  vy: number;
  gate: number;
  /** Waits in the air until the first tap. */
  on: boolean;
  stars: number[];
}
export const flyCourse = remember((seed: number, d: Difficulty): FlyCourse => {
  const rand = seededRandom((seed ^ 0xf17e) >>> 0);
  const n = byLevel(d, 12, 16, 20, 25, 30, 36);
  const gap = byLevel(d, 190, 172, 158, 146, 136, 126);
  const step = byLevel(d, 300, 285, 270, 260, 250, 245);
  let y = 260;
  const gates: FlyCourse['gates'] = [];
  for (let i = 0; i < n; i++) {
    y = clamp(y + (rand() - 0.5) * 230, FLY.top + gap / 2 + 24, FLY.floor - gap / 2 - 24);
    const moves = i > 3 && rand() < byLevel(d, 0, 0, 0.15, 0.25, 0.3, 0.35);
    gates.push({ x: 560 + i * step, y, span: moves ? 50 : 0, v: 0.5 + rand() * 0.4 });
  }
  return { gates, gap, speed: byLevel(d, 135, 150, 165, 180, 195, 210), goal: 560 + n * step };
});
export const flyGateY = (g: FlyCourse['gates'][number], tick: number) =>
  g.y + (g.span ? sweep(g.span, g.v, tick) - g.span / 2 : 0);
export const tapflyer = realtime<FlyState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 2, 2)),
    game: 'tapflyer',
    d: 0,
    y: 250,
    vy: 0,
    gate: 0,
    on: false,
    stars: [],
  }),
  act(s, a) {
    if (a.go !== 'flap') return false;
    s.on = true;
    s.vy = -FLY.flap;
    happen(s, 'hop', FLY.x, s.y);
    return true;
  },
  step(s) {
    const c = flyCourse(s.seed, s.difficulty);
    // Nobody waits forever: after ten seconds it goes by itself.
    if (!s.on && s.tick < 10 * S) return;
    s.on = true;
    s.d += c.speed * DT;
    s.vy += FLY.gravity * DT;
    s.y += s.vy * DT;
    const crash = () => {
      if (s.tick < s.safe) return;
      hurt(s, FLY.x, s.y, 80);
      const g = c.gates[s.gate];
      s.y = g ? flyGateY(g, s.tick) : 250;
      s.vy = -FLY.flap / 2;
    };
    if (s.y < FLY.top + FLY.r) {
      s.y = FLY.top + FLY.r;
      s.vy = 0;
    }
    if (s.y > FLY.floor - FLY.r) {
      if (s.tick < s.safe) s.vy = -FLY.flap;
      s.y = FLY.floor - FLY.r;
      crash();
      if (s.over) return;
    }
    const me = s.d + FLY.x;
    const g = c.gates[s.gate];
    if (g) {
      const y = flyGateY(g, s.tick);
      const dx = Math.max(0, Math.abs(me - g.x) - FLY.wide / 2);
      if (dx < FLY.r && Math.abs(s.y - y) > c.gap / 2 - Math.sqrt(FLY.r * FLY.r - dx * dx)) crash();
      if (s.over) return;
      if (!s.stars.includes(s.gate) && Math.abs(me - g.x) < 6 && Math.abs(s.y - y) < 34) {
        s.stars.push(s.gate);
        s.coins++;
        s.pts += 15;
        happen(s, 'coin', FLY.x, s.y);
      }
      if (me > g.x + FLY.wide / 2 + FLY.r) {
        s.gate++;
        s.right++;
        s.pts += 20;
        happen(s, 'gate', s.gate, 0);
      }
    }
    if (me >= c.goal) win(s, 200 + s.lives * 100);
  },
  summary: (s) => `${s.gate} of ${flyCourse(s.seed, s.difficulty).gates.length} gates`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Gates', value: `${s.gate} / ${flyCourse(s.seed, s.difficulty).gates.length}` },
    { label: 'Stars', value: String(s.coins) },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Stack Tower

export const STACK = { h: 30, wait: 9, keep: 14 } as const;
export interface StackState extends GameRun {
  game: 'stacktower';
  /** The top blocks, the highest last: left side and width. */
  blocks: { x: number; w: number }[];
  n: number;
  /** Step this block came in. */
  from: number;
  chain: number;
  /** What was cut off, for the picture. */
  cut: { x: number; w: number; at: number } | null;
}
export const stackGoal = (d: Difficulty) => byLevel(d, 12, 15, 18, 22, 26, 30);
const stackEdge = (d: Difficulty) => byLevel(d, 12, 10, 8, 7, 6, 5);
const stackSpeed = (s: Pick<StackState, 'difficulty' | 'n'>) =>
  byLevel(s.difficulty, 3.4, 4, 4.7, 5.4, 6.1, 6.9) * (1 + s.n * 0.012);
/** Left side of the block that swings now; from the left and the right in turns. */
export function stackX(s: Pick<StackState, 'difficulty' | 'n' | 'from' | 'blocks'>, tick: number) {
  const span = 800 - 60 - s.blocks.at(-1)!.w;
  const x = sweep(span, stackSpeed(s), tick - s.from);
  return 30 + (s.n % 2 ? span - x : x);
}
export const stacktower = realtime<StackState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 4, 3, 3, 2, 2, 1)),
    game: 'stacktower',
    blocks: [{ x: 280, w: 240 }],
    n: seed % 2,
    from: 0,
    chain: 0,
    cut: null,
    coins: 0,
  }),
  act(s, a) {
    if (a.go !== 'drop') return false;
    const top = s.blocks.at(-1)!;
    const x = stackX(s, s.tick);
    const off = x - top.x;
    const far = Math.abs(off);
    if (far >= top.w) {
      s.cut = { x, w: top.w, at: s.tick };
      s.chain = 0;
      hurt(s, x + top.w / 2, 200, 0);
    } else {
      const even = far <= stackEdge(s.difficulty);
      s.chain = even ? s.chain + 1 : 0;
      // Three in a row exactly on top make the block a little wider again.
      const wider = even && s.chain % 3 === 0 ? Math.min(20, 240 - top.w) : 0;
      const w = even ? top.w + wider : top.w - far;
      const left = even ? top.x - wider / 2 : Math.max(x, top.x);
      s.cut = even ? null : { x: off > 0 ? top.x + top.w : x, w: far, at: s.tick };
      s.blocks.push({ x: clamp(left, 30, 770 - w), w });
      if (s.blocks.length > STACK.keep) s.blocks.shift();
      s.coins++;
      if (even) s.right++;
      else s.wrong++;
      s.pts += even ? 30 * Math.min(5, s.chain) : 10;
      happen(s, even ? 'gem' : 'place', left + w / 2, s.chain);
      if (s.coins >= stackGoal(s.difficulty)) return (win(s, 200 + s.lives * 100 + Math.round(w)), true); // prettier-ignore
    }
    s.n++;
    s.from = s.tick;
    return true;
  },
  step(s) {
    if (s.tick - s.from < STACK.wait * S) return;
    // Too long: this block is lost.
    s.chain = 0;
    s.n++;
    s.from = s.tick;
    hurt(s, 400, 200, 0);
  },
  summary: (s) => `${s.coins} of ${stackGoal(s.difficulty)} floors`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Floors', value: `${s.coins} / ${stackGoal(s.difficulty)}` },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Quick Tap

export const TAP = { cols: 5, rows: 3, left: 100, top: 80, w: 120, h: 130, secs: 45 } as const;
export const tapXY = (i: number) => ({
  x: TAP.left + (i % TAP.cols) * TAP.w + TAP.w / 2,
  y: TAP.top + Math.floor(i / TAP.cols) * TAP.h + TAP.h / 2,
});
export interface TapState extends GameRun, Rolls {
  game: 'quicktap';
  things: { i: number; k: 'star' | 'gold' | 'bomb'; at: number; til: number }[];
  wait: number;
  /** Where the keyboard stands. */
  cur: number;
  chain: number;
  shown: number;
}
export const tapNeed = (d: Difficulty) => byLevel(d, 18, 26, 34, 42, 50, 58);
const tapStay = (s: TapState) =>
  byLevel(s.difficulty, 1.9, 1.6, 1.35, 1.15, 1, 0.85) * (1 - (s.tick / (TAP.secs * S)) * 0.25) * S; // prettier-ignore
export const quicktap = realtime<TapState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 3, 2)),
    game: 'quicktap',
    roll: startRoll(seed, 0x7a9),
    things: [],
    wait: 30,
    cur: 7,
    chain: 0,
    shown: 0,
  }),
  act(s, a) {
    if (typeof a.go === 'string') {
      const c = s.cur % TAP.cols;
      const r = Math.floor(s.cur / TAP.cols);
      const [x, y] = WAYS[['left', 'right', 'up', 'down'].indexOf(a.go)] ?? [9, 9];
      if (x === 9) return false;
      s.cur = clamp(r + y, 0, TAP.rows - 1) * TAP.cols + clamp(c + x, 0, TAP.cols - 1);
      return true;
    }
    if (!isInt(a.hit, 0, TAP.cols * TAP.rows - 1)) return false;
    s.cur = a.hit as number;
    const o = s.things.find((t) => t.i === a.hit);
    const p = tapXY(a.hit as number);
    if (!o) {
      s.chain = 0;
      s.wrong++;
      happen(s, 'miss', p.x, p.y);
      return true;
    }
    s.things = s.things.filter((t) => t !== o);
    if (o.k === 'bomb') {
      s.chain = 0;
      hurt(s, p.x, p.y, 0);
      return true;
    }
    s.chain++;
    s.right++;
    s.coins++;
    // The quicker, the better.
    const left = (o.til - s.tick) / (o.til - o.at);
    s.pts += Math.round((o.k === 'gold' ? 40 : 15) * (0.5 + left / 2)) * times(s.chain);
    happen(s, o.k === 'gold' ? 'gem' : 'coin', p.x, p.y);
    return true;
  },
  step(s) {
    for (const o of s.things)
      if (o.til <= s.tick && o.k !== 'bomb') {
        s.chain = 0;
        s.wrong++;
        const p = tapXY(o.i);
        happen(s, 'miss', p.x, p.y);
      }
    s.things = s.things.filter((o) => o.til > s.tick);
    if (--s.wait <= 0 && s.tick < (TAP.secs - 1) * S) {
      const free = Array.from({ length: TAP.cols * TAP.rows }, (_, i) => i).filter((i) => !s.things.some((o) => o.i === i)); // prettier-ignore
      const p = roll(s);
      const bomb = byLevel(s.difficulty, 0.08, 0.12, 0.17, 0.22, 0.26, 0.3);
      const k = p < bomb ? 'bomb' : p > 0.92 ? 'gold' : 'star';
      const i = free[pick(s, free.length)]!;
      const stay = Math.round(tapStay(s) * (k === 'gold' ? 0.7 : 1));
      s.things.push({ i, k, at: s.tick, til: s.tick + stay });
      if (k !== 'bomb') s.shown++;
      s.wait = Math.round((byLevel(s.difficulty, 1.25, 0.95, 0.75, 0.6, 0.5, 0.42) * (0.8 + roll(s) * 0.4)) * S); // prettier-ignore
    }
    if (s.tick >= TAP.secs * S) {
      if (s.coins >= tapNeed(s.difficulty)) win(s, 200 + s.lives * 50);
      else lose(s);
    }
  },
  summary: (s) => `${s.coins} hits, ${tapNeed(s.difficulty)} needed`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Hits', value: `${s.coins} / ${tapNeed(s.difficulty)}` },
    { label: 'Time', value: `${tickSecs(TAP.secs * S - s.tick)} s` },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Timing Challenge

export interface TimingState extends GameRun, Rolls {
  game: 'timing';
  /** Where the hand is on the ring, 0..1, and which way it goes. */
  p: number;
  dir: 1 | -1;
  /** Middle of the green part. */
  zone: number;
  from: number;
  chain: number;
}
export const timingGoal = (d: Difficulty) => byLevel(d, 10, 14, 18, 22, 26, 30);
/** Half the width of the green part, as a part of the ring. */
export const timingHalf = (s: Pick<TimingState, 'difficulty' | 'coins'>) =>
  byLevel(s.difficulty, 0.075, 0.062, 0.052, 0.044, 0.038, 0.032) *
  (1 - (s.coins / timingGoal(s.difficulty)) * 0.25);
const timingSpeed = (s: TimingState) =>
  byLevel(s.difficulty, 0.36, 0.44, 0.52, 0.6, 0.68, 0.76) * (1 + s.coins * 0.012);
/** The shorter way round between two places on the ring. */
export const ringGap = (a: number, b: number) => {
  const d = Math.abs(a - b);
  return Math.min(d, 1 - d);
};
export const timing = realtime<TimingState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 2, 2)),
    game: 'timing',
    roll: startRoll(seed, 0x71e),
    p: 0,
    dir: 1,
    zone: 0.5,
    from: 0,
    chain: 0,
  }),
  act(s, a) {
    if (a.go !== 'stop') return false;
    const half = timingHalf(s);
    const off = ringGap(s.p, s.zone);
    if (off > half) {
      s.chain = 0;
      s.from = s.tick;
      hurt(s, 400, 270, 0);
      return true;
    }
    const middle = off < half / 3;
    s.chain++;
    s.coins++;
    s.right++;
    s.pts += (middle ? 40 : 20) * times(s.chain);
    happen(s, middle ? 'gem' : 'coin', 400, 270);
    if (s.coins >= timingGoal(s.difficulty)) return (win(s, 200 + s.lives * 100), true);
    s.zone = (s.zone + 0.25 + roll(s) * 0.5) % 1;
    if (roll(s) < byLevel(s.difficulty, 0, 0.15, 0.3, 0.45, 0.5, 0.5)) s.dir = s.dir === 1 ? -1 : 1;
    s.from = s.tick;
    return true;
  },
  step(s) {
    s.p = (s.p + s.dir * timingSpeed(s) * DT + 1) % 1;
    if (s.tick - s.from < 9 * S) return;
    // Three times round without a press.
    s.chain = 0;
    s.from = s.tick;
    hurt(s, 400, 270, 0);
  },
  summary: (s) => `${s.coins} of ${timingGoal(s.difficulty)} stops`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Stops', value: `${s.coins} / ${timingGoal(s.difficulty)}` },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Parking Challenge

export const PARK = { bays: 13, w: 50, h: 82, left: 75, up: 70, down: 398, carW: 27, carL: 54, radius: 66 } as const; // prettier-ignore
export interface ParkLot {
  /** Bays 0-12 on top, 13-25 below: a car stands there or not. */
  cars: boolean[];
  target: number;
  cones: { x: number; y: number }[];
}
export interface ParkState extends GameRun {
  game: 'parking';
  lot: number;
  x: number;
  y: number;
  /** Where it points. */
  hx: number;
  hy: number;
  v: number;
  /** Steps it has stood in the bay; step this lot began. */
  still: number;
  from: number;
}
export const parkLots = (d: Difficulty) => byLevel(d, 2, 3, 3, 4, 4, 5);
export const parkSecs = (d: Difficulty) => byLevel(d, 60, 50, 42, 36, 31, 27);
export const bayAt = (i: number) => ({
  x: PARK.left + (i % PARK.bays) * PARK.w,
  y: i < PARK.bays ? PARK.up : PARK.down,
});
export const parkLot = remember((seed: number, d: Difficulty, n: number): ParkLot => {
  const rand = seededRandom((seed ^ (0x9a4c + n * 7919)) >>> 0);
  const target = 4 + Math.floor(rand() * 8) + (rand() < 0.5 ? PARK.bays : 0);
  const free = byLevel(d, 0.5, 0.35, 0.2, 0.12, 0.05, 0);
  const cars = Array.from({ length: PARK.bays * 2 }, (_, i) => i !== target && rand() >= free);
  // On the first levels the bays next to yours are empty.
  if (d === 'beginner') for (const i of [target - 1, target + 1]) if (Math.floor(i / PARK.bays) === Math.floor(target / PARK.bays)) cars[i] = false; // prettier-ignore
  const bay = bayAt(target).x + PARK.w / 2;
  const cones: ParkLot['cones'] = [];
  for (let k = 0; k < byLevel(d, 0, 1, 2, 3, 4, 5); k++) {
    const x = 170 + rand() * 540;
    const y = 275 + (rand() < 0.5 ? -1 : 1) * (52 + rand() * 30);
    // The way into the bay stays free.
    if (x > bay - 130 && x < bay + 75) continue;
    cones.push({ x: Math.round(x), y: Math.round(y) });
  }
  return { cars, target, cones };
});
/** The four corners and the middles of the sides of a car. */
export function carPoints(s: Pick<ParkState, 'x' | 'y' | 'hx' | 'hy'>): [number, number][] {
  const [l, w] = [PARK.carL / 2, PARK.carW / 2];
  return ([[l, w], [l, -w], [-l, w], [-l, -w], [l, 0], [-l, 0], [0, w], [0, -w]] as const).map(
    ([a, b]) => [s.x + s.hx * a - s.hy * b, s.y + s.hy * a + s.hx * b],
  );
} // prettier-ignore
function parkCrash(s: ParkState, lot: ParkLot): boolean {
  const pts = carPoints(s);
  if (pts.some(([x, y]) => x < 12 || x > 788 || y < 64 || y > 486)) return true;
  const inMe = (x: number, y: number, r: number) => {
    const [dx, dy] = [x - s.x, y - s.y];
    return Math.abs(dx * s.hx + dy * s.hy) < PARK.carL / 2 + r && Math.abs(dy * s.hx - dx * s.hy) < PARK.carW / 2 + r; // prettier-ignore
  };
  if (lot.cones.some((o) => inMe(o.x, o.y, 6))) return true;
  return lot.cars.some((there, i) => {
    if (!there) return false;
    const b = bayAt(i);
    const [cx, cy] = [b.x + PARK.w / 2, b.y + PARK.h / 2];
    if (Math.abs(cx - s.x) > 70 || Math.abs(cy - s.y) > 80) return false;
    const [hw, hl] = [PARK.carW / 2, PARK.carL / 2];
    return (
      pts.some(([x, y]) => Math.abs(x - cx) < hw && Math.abs(y - cy) < hl) ||
      [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1]].some(([a, b]) => inMe(cx + a! * hw, cy + b! * hl, 0))
    );
  }); // prettier-ignore
}
const parkStart = (s: ParkState) => Object.assign(s, { x: 48, y: 275, hx: 1, hy: 0, v: 0, still: 0, from: s.tick }); // prettier-ignore
export const parking = realtime<ParkState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 4, 3, 3, 2)),
    game: 'parking',
    lot: 0,
    x: 48,
    y: 275,
    hx: 1,
    hy: 0,
    v: 0,
    still: 0,
    from: 0,
  }),
  step(s) {
    const lot = parkLot(s.seed, s.difficulty, s.lot);
    const gas = (s.keys & KEY.up ? 1 : 0) - (s.keys & KEY.down ? 1 : 0);
    const wheel = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
    // Against the way it rolls is braking.
    const push = gas ? (gas * s.v < 0 ? 330 : 130) : 0;
    s.v = gas ? s.v + gas * push * DT : towards(s.v, 0, 120 * DT);
    s.v = clamp(s.v, -75, 125);
    const was = { x: s.x, y: s.y, hx: s.hx, hy: s.hy };
    if (wheel && s.v) {
      const turn = (wheel * s.v * DT) / PARK.radius;
      const [hx, hy] = [s.hx - s.hy * turn, s.hy + s.hx * turn];
      const n = Math.sqrt(hx * hx + hy * hy);
      s.hx = hx / n;
      s.hy = hy / n;
    }
    s.x += s.hx * s.v * DT;
    s.y += s.hy * s.v * DT;
    if (parkCrash(s, lot)) {
      const hard = Math.abs(s.v) > 14;
      Object.assign(s, was);
      s.v = hard ? -s.v * 0.25 : 0;
      if (hard && s.tick >= s.safe) hurt(s, s.x, s.y, 50);
      if (s.over) return;
    }
    const b = bayAt(lot.target);
    const inside = carPoints(s).every(([x, y]) => x > b.x && x < b.x + PARK.w && y > b.y - 2 && y < b.y + PARK.h + 2); // prettier-ignore
    s.still = inside && Math.abs(s.v) < 6 ? s.still + 1 : 0;
    const left = parkSecs(s.difficulty) * S - (s.tick - s.from);
    if (s.still >= 20) {
      s.lot++;
      s.coins++;
      s.right++;
      s.pts += 100 + 5 * Math.floor(left / S);
      happen(s, 'home', s.x, s.y);
      if (s.lot >= parkLots(s.difficulty)) return win(s, 200 + s.lives * 100);
      parkStart(s);
    } else if (left <= 0) {
      hurt(s, s.x, s.y, 50);
      if (!s.over) parkStart(s);
    }
  },
  summary: (s) => `${s.coins} of ${parkLots(s.difficulty)} parked`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Parked', value: `${s.coins} / ${parkLots(s.difficulty)}` },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Archery

export const ARCHERY = { x: 400, y: 262, arrows: 9, secs: 12, flight: 22 } as const;
export interface ArcheryState extends GameRun, Rolls {
  game: 'archery';
  /** Where the bow points; the hands add a little (`archerySway`). */
  ax: number;
  ay: number;
  /** Pushes the arrow this far sideways; new for every arrow. */
  wind: number;
  shots: { x: number; y: number; score: number }[];
  fly: { x: number; y: number; at: number } | null;
  from: number;
}
export const archeryFace = (d: Difficulty) => byLevel(d, 150, 135, 120, 105, 92, 80);
export const archeryNeed = (d: Difficulty) => byLevel(d, 45, 50, 55, 60, 64, 68);
const archeryWind = (d: Difficulty) => byLevel(d, 0, 20, 40, 60, 80, 100);
export function archerySway(s: Pick<ArcheryState, 'difficulty'>, tick: number) {
  const a = byLevel(s.difficulty, 10, 14, 19, 24, 29, 34);
  return {
    x: sweep(a, a / 55, tick) - a / 2 + sweep(a / 2, a / 90, tick, 5) - a / 4,
    y: sweep(a, a / 70, tick, a / 2) - a / 2,
  };
}
const newWind = (s: ArcheryState) => Math.round((roll(s) * 2 - 1) * archeryWind(s.difficulty));
export const archery = realtime<ArcheryState>({
  create(seed, d) {
    const s: ArcheryState = {
      ...newRun(seed, d, 1),
      game: 'archery',
      roll: startRoll(seed, 0xa2c4),
      ax: 400,
      ay: 380,
      wind: 0,
      shots: [],
      fly: null,
      from: 0,
    };
    s.wind = newWind(s);
    return s;
  },
  act(s, a) {
    if (a.fire !== undefined) {
      if (s.fly) return true;
      const w = archerySway(s, s.tick);
      s.fly = { x: Math.round(s.ax + w.x + s.wind), y: Math.round(s.ay + w.y), at: s.tick };
      happen(s, 'hop', 400, 470);
      return true;
    }
    if (!isPoint(a)) return false;
    s.ax = a.x as number;
    s.ay = a.y as number;
    return true;
  },
  step(s) {
    const dx = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
    const dy = (s.keys & KEY.down ? 1 : 0) - (s.keys & KEY.up ? 1 : 0);
    s.ax = clamp(s.ax + dx * 130 * DT, 0, 800);
    s.ay = clamp(s.ay + dy * 130 * DT, 0, 500);
    const land = s.fly && s.tick - s.fly.at >= ARCHERY.flight;
    if (!land && (s.fly || s.tick - s.from < ARCHERY.secs * S)) return;
    // No shot in time is a shot that scores nothing.
    const at = s.fly ?? { x: 400, y: 480 };
    const off = dist(at.x, at.y, ARCHERY.x, ARCHERY.y) / archeryFace(s.difficulty);
    const score = land && off < 1 ? 10 - Math.floor(off * 10) : 0;
    s.shots.push({ x: at.x, y: at.y, score });
    s.coins += score;
    s.pts += score * 10 + (score === 10 ? 50 : 0);
    if (score > 6) s.right++;
    else if (!score) s.wrong++;
    happen(s, score === 10 ? 'gem' : score ? 'place' : 'miss', at.x, at.y);
    happen(s, 'score', score, 0);
    s.fly = null;
    s.from = s.tick;
    s.wind = newWind(s);
    if (s.shots.length < ARCHERY.arrows) return;
    if (s.coins >= archeryNeed(s.difficulty)) win(s, 200);
    else lose(s);
  },
  summary: (s) => `${s.coins} rings, ${archeryNeed(s.difficulty)} needed`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Rings', value: `${s.coins} / ${archeryNeed(s.difficulty)}` },
    { label: 'Arrows', value: `${ARCHERY.arrows - s.shots.length}` },
  ],
});

// =============================================================== Target Range

export const RANGE = { rails: [130, 230, 330], secs: 50, balls: 6, reload: 45 } as const;
export interface RangeState extends GameRun, Rolls {
  game: 'targetrange';
  /** Where the next ball goes (keyboard). */
  ax: number;
  ay: number;
  things: { id: number; k: 'disc' | 'gold' | 'owl'; rail: number; at: number; v: number }[];
  made: number;
  wait: number;
  balls: number;
  /** Steps until the basket is full again. */
  fill: number;
  chain: number;
}
export const rangeNeed = (d: Difficulty) => byLevel(d, 14, 20, 26, 32, 38, 44);
export const rangeSize = (k: 'disc' | 'gold' | 'owl') => (k === 'gold' ? 19 : 27);
export const rangeX = (o: RangeState['things'][number], tick: number) =>
  (o.v > 0 ? -40 : 840) + o.v * (tick - o.at);
export const targetrange = realtime<RangeState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 2, 2)),
    game: 'targetrange',
    roll: startRoll(seed, 0x7a26),
    ax: 400,
    ay: 230,
    things: [],
    made: 0,
    wait: 20,
    balls: RANGE.balls,
    fill: 0,
    chain: 0,
  }),
  act(s, a) {
    if (a.reload !== undefined) {
      if (!s.fill && s.balls < RANGE.balls) s.fill = RANGE.reload;
      return true;
    }
    if (a.fire === undefined && !isPoint(a)) return false;
    if (isPoint(a)) {
      s.ax = a.x as number;
      s.ay = a.y as number;
    }
    if (a.fire === undefined || s.fill) return true;
    s.balls--;
    if (!s.balls) s.fill = RANGE.reload;
    const hit = s.things
      .map((o) => ({ o, d: dist(rangeX(o, s.tick), RANGE.rails[o.rail]!, s.ax, s.ay) }))
      .filter((h) => h.d < rangeSize(h.o.k) + 9)
      .sort((x, y) => x.d - y.d)[0]?.o;
    if (!hit) {
      s.chain = 0;
      s.wrong++;
      happen(s, 'miss', s.ax, s.ay);
      return true;
    }
    s.things = s.things.filter((o) => o !== hit);
    if (hit.k === 'owl') {
      s.chain = 0;
      hurt(s, s.ax, s.ay, 0);
      return true;
    }
    s.chain++;
    s.coins++;
    s.right++;
    s.pts += (hit.k === 'gold' ? 50 : 20) * times(s.chain);
    happen(s, hit.k === 'gold' ? 'gem' : 'stomp', s.ax, s.ay);
    return true;
  },
  step(s) {
    const dx = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
    const dy = (s.keys & KEY.down ? 1 : 0) - (s.keys & KEY.up ? 1 : 0);
    s.ax = clamp(s.ax + dx * 380 * DT, 0, 800);
    s.ay = clamp(s.ay + dy * 380 * DT, 0, 500);
    if (s.fill && --s.fill === 0) {
      s.balls = RANGE.balls;
      happen(s, 'pick', 400, 460);
    }
    s.things = s.things.filter((o) => {
      const x = rangeX(o, s.tick);
      return x > -60 && x < 860;
    });
    if (--s.wait <= 0) {
      const p = roll(s);
      const owl = byLevel(s.difficulty, 0.08, 0.12, 0.16, 0.2, 0.24, 0.28);
      const k = p < owl ? 'owl' : p > 0.9 ? 'gold' : 'disc';
      const rail = pick(s, 3);
      // Everything on a rail goes the same way, so nothing passes through anything else.
      const v = byLevel(s.difficulty, 2, 2.5, 3, 3.6, 4.2, 4.9) * [1, 1.25, 0.85][rail]!;
      s.things.push({ id: s.made++, k, rail, at: s.tick, v: rail === 1 ? -v : v });
      s.wait = Math.round(byLevel(s.difficulty, 1.25, 1.05, 0.88, 0.76, 0.66, 0.58) * (0.8 + roll(s) * 0.4) * S); // prettier-ignore
    }
    if (s.tick >= RANGE.secs * S) {
      if (s.coins >= rangeNeed(s.difficulty)) win(s, 200 + s.lives * 50);
      else lose(s);
    }
  },
  summary: (s) => `${s.coins} hits, ${rangeNeed(s.difficulty)} needed`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Hits', value: `${s.coins} / ${rangeNeed(s.difficulty)}` },
    { label: 'Balls', value: String(s.balls) },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

export const CENTER_RULES: Record<CenterGameId, SoloRules> = {
  brickbreak: brickbreak as SoloRules,
  bubbleshoot: bubbleshoot as SoloRules,
  mazechase: mazechase as SoloRules,
  spacedefend: spacedefend as SoloRules,
  tapflyer: tapflyer as SoloRules,
  stacktower: stacktower as SoloRules,
  quicktap: quicktap as SoloRules,
  timing: timing as SoloRules,
  parking: parking as SoloRules,
  archery: archery as SoloRules,
  targetrange: targetrange as SoloRules,
};
