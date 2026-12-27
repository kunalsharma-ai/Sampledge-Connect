/**
 * Table and lane sports (docs/games-sports.md): Pocket Pool, Carrom Club, Mini Golf and Tenpin
 * Bowling. Round things that roll and bounce on a flat surface, one small engine for all four.
 *
 * Same contract as the adventure games: the device plays and logs its shots, the server replays
 * the log once at the end. Fixed 20 ms steps (split finer while something moves fast) and only
 * + − × ÷ and square roots, so every device agrees. `x` is right, `y` is towards the player.
 */
import {
  TICKS_PER_SEC,
  happen,
  newRun,
  realtime,
  remember,
  sweep,
  type GameRun,
} from './games-adventure.js';
import { seededRandom } from './games-rules.js';
import { byLevel, type Difficulty, type SoloRules } from './games-solo.js';

export const TABLE_IDS = ['pool', 'carrom', 'minigolf', 'bowling'] as const;
const DT = 0.02;

// ------------------------------------------------------------------ the engine

export interface Disc {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** What it is: the cue ball or striker is 0. */
  k: number;
  on: boolean;
}
export type Wall = readonly [number, number, number, number];
interface Surface {
  r(d: Disc): number;
  mass(d: Disc): number;
  /** Slowing down (units a second, every second). */
  drag(d: Disc): number;
  /** How much speed a wall and a hit give back. */
  wall: number;
  hit: number;
  walls: readonly Wall[];
  /** After every small move: pockets, water… */
  check?(d: Disc, i: number): void;
  /** Something was hit: a wall (b = null) or another disc. */
  clack?(a: Disc, b: Disc | null, speed: number): void;
}
const len = (x: number, y: number) => Math.sqrt(x * x + y * y);
export const still = (list: readonly Disc[]) => list.every((d) => !d.on || (d.vx === 0 && d.vy === 0)); // prettier-ignore

/** Moves everything on by one 20 ms step. */
function roll(list: Disc[], f: Surface) {
  const top = list.reduce((a, d) => (d.on ? Math.max(a, len(d.vx, d.vy)) : a), 0);
  if (!top) return;
  // Nothing moves further than half its radius between two looks.
  const n = Math.max(1, Math.min(24, Math.ceil((top * DT) / (f.r(list[0]!) * 0.5))));
  const dt = DT / n;
  for (let q = 0; q < n; q++) {
    for (const [i, d] of list.entries()) {
      if (!d.on || (!d.vx && !d.vy)) continue;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      const r = f.r(d);
      for (const [x1, y1, x2, y2] of f.walls) {
        const [wx, wy] = [x2 - x1, y2 - y1];
        const at = Math.max(0, Math.min(1, ((d.x - x1) * wx + (d.y - y1) * wy) / (wx * wx + wy * wy))); // prettier-ignore
        const [nx, ny] = [d.x - (x1 + wx * at), d.y - (y1 + wy * at)];
        const away = len(nx, ny);
        if (away >= r || away === 0) continue;
        const [ux, uy] = [nx / away, ny / away];
        d.x += ux * (r - away);
        d.y += uy * (r - away);
        const v = d.vx * ux + d.vy * uy;
        if (v < 0) {
          d.vx -= (1 + f.wall) * v * ux;
          d.vy -= (1 + f.wall) * v * uy;
          f.clack?.(d, null, -v);
        }
      }
      f.check?.(d, i);
    }
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      if (!a.on) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]!;
        if (!b.on || (!a.vx && !a.vy && !b.vx && !b.vy)) continue;
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const r = f.r(a) + f.r(b);
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r || d2 === 0) continue;
        const away = Math.sqrt(d2);
        const [ux, uy] = [dx / away, dy / away];
        const [ma, mb] = [f.mass(a), f.mass(b)];
        const lap = r - away;
        a.x -= ux * lap * (mb / (ma + mb));
        a.y -= uy * lap * (mb / (ma + mb));
        b.x += ux * lap * (ma / (ma + mb));
        b.y += uy * lap * (ma / (ma + mb));
        const v = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
        if (v <= 0) continue;
        const push = ((1 + f.hit) * v) / (1 / ma + 1 / mb);
        a.vx -= (push / ma) * ux;
        a.vy -= (push / ma) * uy;
        b.vx += (push / mb) * ux;
        b.vy += (push / mb) * uy;
        f.clack?.(a, b, v);
      }
    }
  }
  for (const d of list) {
    if (!d.on) continue;
    const v = len(d.vx, d.vy);
    const to = v - f.drag(d) * DT;
    if (to <= 0.05) d.vx = d.vy = 0;
    else {
      d.vx *= to / v;
      d.vy *= to / v;
    }
  }
}
const num = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
/** A shot: which way (any length), how hard (0..1), and where from when that is yours to pick. */
export interface Shot {
  dx: number;
  dy: number;
  power: number;
  at?: number;
}
const shotOf = (a: Record<string, unknown>): Shot | null => {
  const s = a.shot as Shot | undefined;
  if (!s || typeof s !== 'object') return null;
  if (!num(s.dx, -1e4, 1e4) || !num(s.dy, -1e4, 1e4) || !num(s.power, 0, 1)) return null;
  if (s.at !== undefined && !num(s.at, -1, 1)) return null;
  const d = len(s.dx, s.dy);
  return d < 1e-6 ? null : { dx: s.dx / d, dy: s.dy / d, power: Math.max(0.04, s.power), at: s.at };
};

// =============================================================== Pocket Pool and Carrom Club

export type CueGame = 'pool' | 'carrom';
/** The table: half its size, piece and cue sizes, pockets and speeds. */
export const CUES = {
  pool: { w: 11, h: 5.5, r: 0.25, cue: 0.25, mass: 1, drag: 8, max: 46, base: 0, reach: 0 },
  carrom: { w: 5.5, h: 5.5, r: 0.25, cue: 0.33, mass: 1.8, drag: 13, max: 34, base: 3.75, reach: 3.1 }, // prettier-ignore
} as const;
export const cuePockets = (g: CueGame): [number, number, number][] =>
  g === 'pool'
    ? [-1, 1].flatMap((y) => [[-11.05, y * 5.55, 0.52], [0, y * 5.68, 0.46], [11.05, y * 5.55, 0.52]] as [number, number, number][]) // prettier-ignore
    : [-1, 1].flatMap((y) => [-1, 1].map((x) => [x * 5.2, y * 5.2, 0.44] as [number, number, number])); // prettier-ignore
const box = (w: number, h: number): Wall[] => [
  [-w, -h, w, -h],
  [w, -h, w, h],
  [w, h, -w, h],
  [-w, h, -w, -h],
];
export interface CueState extends GameRun {
  game: CueGame;
  /** 0 = the cue ball or striker. Pool: 1–7 yours, 8 black, 9–15 theirs. Carrom: 1–6, 8 queen, 9–14. */
  balls: Disc[];
  /** Whose shot: 0 you, 1 the computer. */
  turn: 0 | 1;
  phase: 'aim' | 'roll';
  /** Step this turn began. */
  since: number;
  shots: number;
  /** Potted in this shot, and the first piece hit. */
  down: number[];
  first: number | null;
  /** Who has the queen. */
  queen: 0 | 1 | null;
  streak: number;
  /** Turns in a row that ran out of time: three and the match is lost. */
  idle: number;
}
/** Seconds to play a shot. */
export const CUE_CLOCK = 30;
const mine = (k: number, side: 0 | 1) => (side === 0 ? k >= 1 && k <= 7 : k >= 9);
export const cueLeft = (s: Pick<CueState, 'balls'>, side: 0 | 1) =>
  s.balls.filter((b) => b.on && mine(b.k, side)).length;
/** What a side may hit first: its own, then (pool) the black. */
const legal = (s: CueState, side: 0 | 1) => {
  const own = s.balls.filter((b) => b.on && mine(b.k, side));
  const last = s.balls.filter((b) => b.on && b.k === 8);
  return s.game === 'carrom' ? [...own, ...last] : own.length ? own : last;
};
const cueRack = (game: CueGame, seed: number): Disc[] => {
  const rand = seededRandom((seed ^ 0xba11) >>> 0);
  const at = (x: number, y: number, k: number): Disc => ({ x, y, vx: 0, vy: 0, k, on: true });
  const mix = (list: number[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
    return list;
  };
  const jog = () => (rand() - 0.5) * 0.012;
  if (game === 'pool') {
    const order = mix([1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15]);
    order.splice(4, 0, 8);
    const out = [at(-5.5, 0, 0)];
    let n = 0;
    for (let row = 0; row < 5; row++)
      for (let q = 0; q <= row; q++) out.push(at(5 + row * 0.44 + jog(), (q - row / 2) * 0.51 + jog(), order[n++]!)); // prettier-ignore
    return out;
  }
  // Queen in the middle, the twelve around her in turn: yours, theirs, yours…
  const out = [at(0, CUES.carrom.base, 0), at(0, 0, 8)];
  const ring = [[1, 0], [0.5, 0.866], [-0.5, 0.866], [-1, 0], [-0.5, -0.866], [0.5, -0.866]] as const; // prettier-ignore
  const flip = rand() < 0.5 ? 0 : 1;
  ring.forEach(([x, y], i) => out.push(at(x * 0.53, y * 0.53, (i + flip) % 2 ? 9 + (i >> 1) : 1 + (i >> 1)))); // prettier-ignore
  ring.forEach(([x, y], i) => {
    const [nx, ny] = ring[(i + 1) % 6]!;
    out.push(at((x + nx) * 0.56, (y + ny) * 0.56, (i + flip) % 2 ? 12 + (i >> 1) : 4 + (i >> 1)));
  });
  return out;
};
/** How far the line from a to b passes from something else. */
const clear = (s: CueState, ax: number, ay: number, bx: number, by: number, need: number, skip: Disc[]) => {
  const [wx, wy] = [bx - ax, by - ay];
  const l2 = wx * wx + wy * wy || 1;
  return s.balls.every((o) => {
    if (!o.on || o.k === 0 || skip.includes(o)) return true;
    const q = Math.max(0, Math.min(1, ((o.x - ax) * wx + (o.y - ay) * wy) / l2));
    return len(o.x - ax - wx * q, o.y - ay - wy * q) > need;
  });
}; // prettier-ignore
/** The best straight pot a side can see (computer players, and the hint). */
export function cuePlan(s: CueState, side: 0 | 1): Shot & { sure: boolean } {
  const t = CUES[s.game];
  const cue = s.balls[0]!;
  const spots = s.game === 'carrom' ? [0, -0.33, 0.33, -0.66, 0.66, -1, 1] : [0];
  let best: (Shot & { sure: boolean }) | null = null;
  let value = -Infinity;
  for (const at of spots) {
    const [cx, cy] = s.game === 'carrom' ? [at * t.reach, side ? -t.base : t.base] : [cue.x, cue.y];
    if (s.game === 'carrom' && s.balls.some((o) => o.on && o.k && len(o.x - cx, o.y - cy) < t.r + t.cue)) continue; // prettier-ignore
    for (const o of legal(s, side))
      for (const [px, py] of cuePockets(s.game)) {
        const toP = len(px - o.x, py - o.y);
        const [ux, uy] = [(px - o.x) / toP, (py - o.y) / toP];
        const [gx, gy] = [o.x - ux * (t.r + t.cue), o.y - uy * (t.r + t.cue)];
        const toG = len(gx - cx, gy - cy);
        if (toG < 0.05) continue;
        const [vx, vy] = [(gx - cx) / toG, (gy - cy) / toG];
        const cut = vx * ux + vy * uy;
        if (cut < 0.25) continue;
        // A ball beside the middle pocket of a pool table can't turn in.
        if (s.game === 'pool' && px === 0 && Math.abs(uy) < 0.45) continue;
        if (!clear(s, o.x, o.y, px, py, t.r * 2, [o])) continue;
        if (!clear(s, cx, cy, gx, gy, t.r + t.cue, [o])) continue;
        const v = cut * 3 - toP * 0.12 - toG * 0.06;
        if (v <= value) continue;
        value = v;
        const speed = Math.sqrt(2 * t.drag * (toG + (toP * 1.6) / (cut * cut))) * (s.game === 'pool' ? 1.25 : 1.2) + 3; // prettier-ignore
        best = { dx: vx, dy: vy, power: Math.min(1, speed / t.max), at, sure: true };
      }
  }
  if (best) return best;
  // Nothing to pot: hit the nearest one that is allowed.
  const [cx, cy] = s.game === 'carrom' ? [0, side ? -t.base : t.base] : [cue.x, cue.y];
  const o = legal(s, side).sort((a, b) => len(a.x - cx, a.y - cy) - len(b.x - cx, b.y - cy))[0]!;
  return { dx: o.x - cx, dy: o.y - cy, power: 0.55, at: 0, sure: false };
}
const cueSurface = (s: CueState): Surface => {
  const t = CUES[s.game];
  const holes = cuePockets(s.game);
  return {
    r: (d) => (d.k ? t.r : t.cue),
    mass: (d) => (d.k ? 1 : t.mass),
    drag: () => t.drag,
    wall: s.game === 'pool' ? 0.78 : 0.7,
    hit: 0.94,
    walls: box(t.w, t.h),
    check(d) {
      for (const [x, y, r] of holes)
        if (len(d.x - x, d.y - y) < r) {
          Object.assign(d, { on: false, x, y, vx: 0, vy: 0 });
          s.down.push(d.k);
          happen(s, 'place', x * 100, d.k);
          return;
        }
    },
    clack(a, b, v) {
      if (b && s.first === null && (a.k === 0 || b.k === 0)) s.first = a.k || b.k;
      if (v > 2.5 && s.ev.at(-1)?.at !== s.tick) happen(s, b ? 'knock' : 'rail', v * 10, a.k);
    },
  };
};
/** Puts a piece back on the first free place near x, y. */
function respot(s: CueState, d: Disc, x: number, y: number) {
  const t = CUES[s.game];
  for (let n = 0; n < 60; n++) {
    const [px, py] = [x + (n % 2 ? 1 : -1) * Math.floor((n + 1) / 2) * 0.14, y];
    if (s.balls.every((o) => o === d || !o.on || len(o.x - px, o.y - py) > t.r + t.cue + 0.01)) {
      Object.assign(d, { on: true, x: px, y: py, vx: 0, vy: 0 });
      return;
    }
  }
  Object.assign(d, { on: true, x, y, vx: 0, vy: 0 });
}
const cueBegin = (s: CueState, turn: 0 | 1) => {
  s.turn = turn;
  s.phase = 'aim';
  s.since = s.tick;
  s.down = [];
  s.first = null;
  if (s.game === 'carrom') {
    const c = s.balls[0]!;
    Object.assign(c, { on: true, vx: 0, vy: 0, x: 0, y: turn ? -CUES.carrom.base : CUES.carrom.base }); // prettier-ignore
  }
};
const cueEnd = (s: CueState, won: boolean) => {
  s.over = won ? 'won' : 'lost';
  if (won) s.pts += 400 + cueLeft(s, 1) * 60;
  happen(s, won ? 'stage' : 'lost', 0, 0);
};
const cueShoot = (s: CueState, q: Shot): boolean => {
  const t = CUES[s.game];
  const c = s.balls[0]!;
  if (s.game === 'carrom') {
    c.x = (q.at ?? 0) * t.reach;
    if (s.balls.some((o) => o !== c && o.on && len(o.x - c.x, o.y - c.y) < t.r + t.cue)) return false; // prettier-ignore
  }
  c.vx = q.dx * q.power * t.max;
  c.vy = q.dy * q.power * t.max;
  s.phase = 'roll';
  s.shots++;
  happen(s, 'cue', q.power * 100, s.turn);
  return true;
};
/** Everything has stopped: what the shot was worth and whose turn it is. */
function cueSettle(s: CueState) {
  const side = s.turn;
  const c = s.balls[0]!;
  const own = s.down.filter((k) => mine(k, side));
  const foul = s.down.includes(0);
  const wrong = s.game === 'pool' && (s.first === null || (s.first === 8 ? cueLeft(s, side) + own.length > 0 : !mine(s.first, side))); // prettier-ignore
  if (foul && s.game === 'pool') respot(s, c, -5.5, 0);
  if (!side) {
    if (own.length && !foul) {
      s.streak++;
      s.right++;
      s.coins += own.length;
      s.pts += own.length * 100 + (s.streak - 1) * 25;
      if (s.streak > 1) happen(s, 'clean', s.streak, 0);
    } else {
      s.streak = 0;
      if (foul || wrong) s.wrong++;
    }
  }
  if (s.down.includes(8)) {
    if (s.game === 'pool') {
      // The black decides the frame, for better or worse.
      const fair = !foul && !wrong && cueLeft(s, side) === 0 && !own.length;
      return cueEnd(s, fair === (side === 0));
    }
    if (foul)
      respot(
        s,
        s.balls.find((b) => b.k === 8)!,
        0,
        0,
      );
    else {
      s.queen = side;
      if (!side) s.pts += 150;
      happen(s, 'gem', 0, side);
    }
  }
  if (foul && s.game === 'carrom') {
    // The striker went down: one of yours comes back.
    const back = s.balls.find((b) => !b.on && mine(b.k, side));
    if (back) respot(s, back, 0, 0);
  }
  if (s.game === 'carrom') {
    if (cueLeft(s, 0) === 0) return cueEnd(s, true);
    if (cueLeft(s, 1) === 0) return cueEnd(s, false);
  }
  if (foul || wrong) happen(s, 'slip', side, 0);
  const again = !foul && !wrong && (own.length > 0 || (s.game === 'carrom' && s.down.includes(8)));
  cueBegin(s, again ? side : side ? 0 : 1);
}
const cueGame = (game: CueGame): SoloRules<CueState> =>
  realtime<CueState>({
    create: (seed, d) => ({
      ...newRun(seed, d, 1),
      game,
      balls: cueRack(game, seed),
      turn: 0,
      phase: 'aim',
      since: 0,
      shots: 0,
      down: [],
      first: null,
      queen: null,
      streak: 0,
      idle: 0,
    }),
    act(s, a) {
      const q = shotOf(a);
      if (!q) return false;
      // A shot that comes too late is simply not played.
      if (s.phase === 'aim' && s.turn === 0 && cueShoot(s, q)) s.idle = 0;
      return true;
    },
    step(s) {
      if (s.phase === 'roll') {
        roll(s.balls, cueSurface(s));
        if (still(s.balls)) cueSettle(s);
        return;
      }
      if (s.turn === 0) {
        if (s.tick - s.since < CUE_CLOCK * TICKS_PER_SEC) return;
        s.wrong++;
        s.streak = 0;
        happen(s, 'slip', 0, 1);
        if (++s.idle === 3) return cueEnd(s, false);
        return cueBegin(s, 1);
      }
      if (s.tick - s.since < 55) return;
      const q = cuePlan(s, 1);
      // Its hand shakes, less and less with the level.
      const rand = seededRandom((s.seed + s.shots * 7919 + s.tick) >>> 0);
      const e = (rand() + rand() - 1) * byLevel(s.difficulty, 0.16, 0.1, 0.06, 0.036, 0.018, 0.007);
      const power = Math.min(1, q.power * (1 + (rand() - 0.5) * 0.12));
      cueShoot(s, { ...shotOf({ shot: { dx: q.dx - q.dy * e, dy: q.dy + q.dx * e, power } })!, at: q.at }); // prettier-ignore
    },
    summary: (s) =>
      s.over ? (s.over === 'won' ? `Won in ${s.shots} shots` : `${cueLeft(s, 0)} left on the table`) : `You ${cueLeft(s, 0)} left, computer ${cueLeft(s, 1)} left`, // prettier-ignore
    stats: (s) => [
      { label: 'Points', value: String(s.pts) },
      { label: 'Yours left', value: String(cueLeft(s, 0)) },
      { label: 'Computer left', value: String(cueLeft(s, 1)) },
      { label: 'Turn', value: s.turn ? 'Computer' : 'You' },
    ],
  });

// =============================================================== Mini Golf

export interface GolfHole {
  name: string;
  par: number;
  tee: readonly [number, number];
  cup: readonly [number, number];
  /** The way round, for the camera and the computer check. */
  way: readonly (readonly [number, number])[];
  walls: readonly Wall[];
  /** x, y, width, height. */
  sand?: readonly (readonly [number, number, number, number])[];
  water?: readonly (readonly [number, number, number, number])[];
  /** x, y, width, height and the pull (a slope). */
  slope?: readonly (readonly [number, number, number, number, number, number])[];
  /** Blocks that slide: x, y, half width, half height, span x, span y, speed. */
  movers?: readonly (readonly [number, number, number, number, number, number, number])[];
}
export const GOLF = { w: 11, h: 6, r: 0.2, cup: 0.42, max: 30, drag: 6.5 } as const;
const frame = box(GOLF.w, GOLF.h);
export const GOLF_HOLES: readonly GolfHole[] = [
  { name: 'First Tee', par: 2, tee: [-9, 0], cup: [8.5, 0], way: [], walls: [...box(10.6, 2.6)] },
  { name: 'The Corner', par: 3, tee: [-9, 4], cup: [8.5, -4], way: [[7.6, 4]], walls: [...frame, [-11, 1.8, 5, 1.8], [5, 1.8, 5, -6]] }, // prettier-ignore
  { name: 'Sand Bar', par: 3, tee: [-9, 0], cup: [9, 0], way: [[0, 3.6]], walls: [...frame, [-1, -6, -1, 1.6], [1, -6, 1, 1.6], [-1, 1.6, 1, 1.6]], sand: [[-7, -5, 5, 3.4], [3, -4.6, 4, 3]] }, // prettier-ignore
  { name: 'Slide Gate', par: 3, tee: [-9, 0], cup: [9, 0], way: [], walls: [...box(11, 3.6), [-1.5, -3.6, -1.5, -1.3], [-1.5, 1.3, -1.5, 3.6]], movers: [[2.5, -2.4, 0.35, 1, 0, 4.8, 0.045]] }, // prettier-ignore
  { name: 'Lily Pond', par: 3, tee: [-9, -4], cup: [9, 4], way: [[2, -4], [8, -2]], walls: [...frame, [-11, 0, -4, 0]], water: [[-3, -1.6, 8, 5.4]] }, // prettier-ignore
  { name: 'Zigzag', par: 4, tee: [-9.5, -4], cup: [9.5, 4], way: [[-6.6, 4.6], [0, -4.8], [6.4, 4.4]], walls: [...frame, [-7.5, -6, -7.5, 2.6], [-3.5, 6, -3.5, -2.8], [3.4, -6, 3.4, 2.6]] }, // prettier-ignore
  { name: 'Side Wind', par: 3, tee: [-9, -3], cup: [9, 3], way: [], walls: [...frame, [-2, 6, -2, 3.4], [2, -6, 2, -3.4]], slope: [[-5, -6, 10, 12, 0, 5]] }, // prettier-ignore
  { name: 'Windmill Way', par: 3, tee: [-9, 0], cup: [9, 0], way: [], walls: [...box(11, 3.8), [3.5, -3.8, 3.5, -1.2], [3.5, 1.2, 3.5, 3.8]], movers: [[-3, -2.8, 0.35, 0.9, 0, 5.6, 0.06], [0.6, 2.8, 0.35, 0.9, 0, -5.6, 0.05]] }, // prettier-ignore
  { name: 'Grand Final', par: 4, tee: [-9.5, 4.4], cup: [9.4, -4.4], way: [[-1, 4.2], [0.6, -4.2]], walls: [...frame, [-11, 2.4, -3, 2.4], [2.4, 6, 2.4, -2.4]], sand: [[4, -1.6, 4.5, 3]], water: [[-8.5, -4.6, 5.6, 5.4]], movers: [[4.6, -5.2, 0.35, 0.8, 0, 2.6, 0.04]] }, // prettier-ignore
];
export interface GolfState extends GameRun {
  game: 'minigolf';
  hole: number;
  /** Strokes on every hole so far; the last is the one being played. */
  card: number[];
  ball: Disc;
  /** Where this stroke was played from. */
  from: [number, number];
  phase: 'aim' | 'roll' | 'in';
  since: number;
}
export const GOLF_MOST = 7;
/** The course of a run: the nine holes, some of them mirrored. */
export const golfCourse = remember((seed: number, _d: Difficulty): GolfHole[] => {
  const rand = seededRandom((seed ^ 0x601f) >>> 0);
  return GOLF_HOLES.map((h) => {
    if (rand() < 0.5) return h;
    const box4 = ([x, y, w, hh]: readonly number[]) => [x!, -y! - hh!, w!, hh!] as const;
    return {
      ...h,
      tee: [h.tee[0], -h.tee[1]],
      cup: [h.cup[0], -h.cup[1]],
      way: h.way.map(([x, y]) => [x, -y] as const),
      walls: h.walls.map(([a, b, c, d]) => [a, -b, c, -d] as const),
      sand: h.sand?.map(box4),
      water: h.water?.map(box4),
      slope: h.slope?.map((q) => [...box4(q), q[4], -q[5]] as const),
      movers: h.movers?.map(([x, y, w, hh, sx, sy, v]) => [x, -y, w, hh, sx, -sy, v] as const),
    };
  });
});
export const golfPar = GOLF_HOLES.reduce((a, h) => a + h.par, 0);
/** Strokes allowed for the round. */
export const golfLimit = (d: Difficulty) => golfPar + byLevel(d, 12, 8, 4, 1, -2, -4);
export const golfTotal = (s: Pick<GolfState, 'card'>) => s.card.reduce((a, b) => a + b, 0);
/** Where a sliding block is now. */
export const golfMover = (m: NonNullable<GolfHole['movers']>[number], tick: number): [number, number] => {
  const [x, y, , , sx, sy, v] = m;
  const q = sweep(Math.abs(sx) + Math.abs(sy), v, tick);
  return [x + (sx > 0 ? q : sx < 0 ? -q : 0), y + (sy > 0 ? q : sy < 0 ? -q : 0)];
}; // prettier-ignore
const inside = (b: { x: number; y: number }, [x, y, w, h]: readonly number[]) =>
  b.x > x! && b.x < x! + w! && b.y > y! && b.y < y! + h!;
/** Moves the ball on by one step; says how it ended up. Shared by the game and its check. */
export function golfRoll(h: GolfHole, b: Disc, tick: number, clack?: (v: number) => void): 'go' | 'in' | 'wet' | 'stop' {
  for (const q of h.slope ?? [])
    if (inside(b, q) && (b.vx || b.vy)) {
      b.vx += q[4] * DT;
      b.vy += q[5] * DT;
    }
  const blocks = (h.movers ?? []).flatMap((m) => {
    const [x, y] = golfMover(m, tick);
    return box(m[2], m[3]).map(([a, c, d, e]) => [a + x, c + y, d + x, e + y] as const);
  });
  let end: 'go' | 'in' | 'wet' = 'go';
  const list = [b];
  roll(list, {
    r: () => GOLF.r,
    mass: () => 1,
    drag: () => (h.sand?.some((q) => inside(b, q)) ? 32 : GOLF.drag),
    wall: 0.72,
    hit: 1,
    walls: blocks.length ? [...h.walls, ...blocks] : h.walls,
    check(d) {
      if (end !== 'go') return;
      const away = len(d.x - h.cup[0], d.y - h.cup[1]);
      if (away < GOLF.cup && len(d.vx, d.vy) < 13) end = 'in';
      else if (h.water?.some((q) => inside(d, q))) end = 'wet';
      if (end !== 'go') d.vx = d.vy = 0;
    },
    clack: (_a, _b, v) => clack?.(v),
  });
  return end === 'go' && !b.vx && !b.vy ? 'stop' : end;
} // prettier-ignore
const teeUp = (seed: number, d: Difficulty, hole: number) => {
  const [x, y] = golfCourse(seed, d)[hole]!.tee;
  return { ball: { x, y, vx: 0, vy: 0, k: 0, on: true }, from: [x, y] as [number, number] };
};
export const minigolf: SoloRules<GolfState> = realtime<GolfState>({
  create: (seed, d) => ({
    ...newRun(seed, d, 1),
    game: 'minigolf',
    hole: 0,
    card: [0],
    ...teeUp(seed, d, 0),
    phase: 'aim',
    since: 0,
  }),
  act(s, a) {
    const q = shotOf(a);
    if (!q) return false;
    if (s.phase !== 'aim') return true;
    s.from = [s.ball.x, s.ball.y];
    s.ball.vx = q.dx * q.power * GOLF.max;
    s.ball.vy = q.dy * q.power * GOLF.max;
    s.card[s.hole]!++;
    s.phase = 'roll';
    happen(s, 'cue', q.power * 100, 0);
    return true;
  },
  step(s) {
    const h = golfCourse(s.seed, s.difficulty)[s.hole]!;
    const strokes = () => s.card[s.hole]!;
    const done = () => {
      s.phase = 'in';
      s.since = s.tick;
    };
    if (s.phase === 'in') {
      if (s.tick - s.since < 60) return;
      if (s.hole === GOLF_HOLES.length - 1) {
        const won = golfTotal(s) <= golfLimit(s.difficulty);
        s.over = won ? 'won' : 'lost';
        if (won) s.pts += 400;
        happen(s, won ? 'stage' : 'lost', 0, 0);
        return;
      }
      s.hole++;
      s.card.push(0);
      Object.assign(s, teeUp(s.seed, s.difficulty, s.hole));
      s.phase = 'aim';
      s.since = s.tick;
      return;
    }
    if (s.phase === 'aim') {
      if (s.tick - s.since < 45 * TICKS_PER_SEC) return;
      // Nobody there: the hole counts as its most strokes.
      s.card[s.hole] = GOLF_MOST;
      s.wrong++;
      happen(s, 'miss', 0, s.hole);
      return done();
    }
    const end = golfRoll(h, s.ball, s.tick, (v) => {
      if (v > 3 && s.ev.at(-1)?.at !== s.tick) happen(s, 'rail', v * 10, s.tick);
    });
    if (end === 'go') return;
    if (end === 'in') {
      const under = h.par - strokes();
      s.ball.x = h.cup[0];
      s.ball.y = h.cup[1];
      s.ball.on = false;
      s.coins++;
      s.right++;
      s.pts += strokes() === 1 ? 400 : Math.max(20, 150 + under * 60);
      happen(s, strokes() === 1 ? 'clean' : 'home', under, s.hole);
      return done();
    }
    if (end === 'wet') {
      s.card[s.hole]!++;
      s.wrong++;
      [s.ball.x, s.ball.y] = s.from;
      happen(s, 'slip', 0, s.hole);
    }
    if (strokes() >= GOLF_MOST) {
      s.card[s.hole] = GOLF_MOST;
      happen(s, 'miss', 0, s.hole);
      return done();
    }
    s.phase = 'aim';
    s.since = s.tick;
  },
  summary: (s) => `${golfTotal(s)} strokes after hole ${s.hole + 1} (limit ${golfLimit(s.difficulty)})`, // prettier-ignore
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Hole', value: `${s.hole + 1}/9` },
    { label: 'Strokes', value: `${golfTotal(s)}/${golfLimit(s.difficulty)}` },
    { label: 'Par', value: String(golfPar) },
  ],
});

// =============================================================== Tenpin Bowling

/** The lane: half its width; you let go at y = 0 and the first pin stands at y = -18. */
export const LANE = { w: 1.05, r: 0.2, pin: 0.1, head: -18, end: -20.6, max: 15, reach: 0.72 } as const; // prettier-ignore
export const PIN_SPOTS: readonly (readonly [number, number])[] = [0, 1, 2, 3].flatMap((row) =>
  Array.from({ length: row + 1 }, (_, i) => [(i - row / 2) * 0.46, -18 - row * 0.4] as const),
);
export interface BowlState extends GameRun {
  game: 'bowling';
  /** Pins knocked down with every ball, in order. */
  balls: number[];
  /** The ball, then the ten pins (`on` = still in the picture). */
  list: Disc[];
  /** Pins that are down. */
  down: number[];
  frame: number;
  /** Balls thrown in this frame. */
  ball: number;
  /** Pins that were down before this ball. */
  before: number;
  phase: 'aim' | 'roll' | 'clear';
  since: number;
  spin: number;
}
/** Real tenpin scoring: the running total after every finished frame. */
export function bowlFrames(balls: readonly number[]): { rolls: number[]; total: number | null }[] {
  const out: { rolls: number[]; total: number | null }[] = [];
  let i = 0;
  let sum: number | null = 0;
  for (let f = 0; f < 10 && i < balls.length; f++) {
    const [a, b, c] = [balls[i]!, balls[i + 1], balls[i + 2]];
    const strike = a === 10;
    const spare = !strike && b !== undefined && a + b === 10;
    const last = f === 9;
    const rolls = last ? balls.slice(i, i + 3) : strike ? [a] : balls.slice(i, i + 2);
    const need = strike || spare ? [a, b, c] : [a, b];
    const full = need.every((x) => x !== undefined);
    sum = full && sum !== null ? sum + need.reduce<number>((x, y) => x + y!, 0) : null;
    out.push({ rolls: [...rolls], total: sum });
    i += last ? 3 : strike ? 1 : 2;
  }
  return out;
}
/** Everything knocked down so far with the bonuses that are certain. */
export const bowlScore = (balls: readonly number[]) => bowlFrames(balls).reduce((a, f) => f.total ?? a, 0); // prettier-ignore
export const bowlNeed = (d: Difficulty) => byLevel(d, 60, 80, 100, 120, 140, 165);
/** Beginner and Easy have bumpers instead of gutters. */
export const bowlBumpers = (d: Difficulty) => d === 'beginner' || d === 'easy';
/** How the lane pulls the ball in this frame (minus is left): read it and aim against it. */
export const bowlPull = (s: Pick<BowlState, 'seed' | 'frame' | 'difficulty'>) => {
  const q = seededRandom((s.seed ^ ((s.frame + 1) * 0x9e37)) >>> 0)() * 2 - 1;
  return q * byLevel(s.difficulty, 0, 0.06, 0.12, 0.18, 0.24, 0.32);
};
const bowlSet = (keep: readonly number[] = []): Disc[] => [
  { x: 0, y: 0, vx: 0, vy: 0, k: 0, on: true },
  ...PIN_SPOTS.map(([x, y], i) => ({ x, y, vx: 0, vy: 0, k: i + 1, on: !keep.includes(i + 1) })),
];
export const bowling: SoloRules<BowlState> = realtime<BowlState>({
  create: (seed, d) => ({
    ...newRun(seed, d, 1),
    game: 'bowling',
    balls: [],
    list: bowlSet(),
    down: [],
    frame: 0,
    ball: 0,
    before: 0,
    phase: 'aim',
    since: 0,
    spin: 0,
  }),
  act(s, a) {
    const q = shotOf(a);
    const spin = a.spin ?? 0;
    if (!q || !num(spin, -1, 1)) return false;
    if (s.phase !== 'aim') return true;
    const b = s.list[0]!;
    // Always down the lane, never back at you.
    const dx = Math.max(-0.2, Math.min(0.2, q.dx));
    const v = LANE.max * (0.5 + q.power * 0.5);
    b.x = (q.at ?? 0) * LANE.reach;
    b.y = 0;
    b.vx = dx * v;
    b.vy = -v;
    s.spin = spin;
    s.phase = 'roll';
    s.since = s.tick;
    s.before = s.down.length;
    happen(s, 'cue', q.power * 100, 0);
    return true;
  },
  step(s) {
    if (s.phase === 'aim') {
      if (s.tick - s.since < 25 * TICKS_PER_SEC) return;
      // Nobody there: the ball counts as a miss.
      s.phase = 'clear';
      s.since = s.tick;
      s.before = s.down.length;
      return;
    }
    const b = s.list[0]!;
    if (s.phase === 'roll') {
      if (b.on && b.y > LANE.head - 1) b.vx += (s.spin + bowlPull(s)) * 1.5 * DT;
      roll(s.list, {
        r: (d) => (d.k ? LANE.pin : LANE.r),
        mass: (d) => (d.k ? 1 : 4.4),
        drag: (d) => (d.k ? 5.5 : 0.5),
        wall: 0.6,
        hit: 0.72,
        walls: bowlBumpers(s.difficulty) ? [[-LANE.w - LANE.r, 2, -LANE.w - LANE.r, -17], [LANE.w + LANE.r, 2, LANE.w + LANE.r, -17]] : [], // prettier-ignore
        check(d) {
          if (d.k && d.y < LANE.end - 0.6) d.on = false;
        },
        clack(x, y, v) {
          for (const d of [x, y]) if (d?.k && v > 0.35 && !s.down.includes(d.k)) s.down.push(d.k);
          if (y && v > 1 && s.ev.at(-1)?.at !== s.tick) happen(s, 'knock', v * 10, x.k);
        },
      });
      if (b.on) {
        // Off the edge: along the gutter, past the pins.
        if (Math.abs(b.x) > LANE.w && !bowlBumpers(s.difficulty) && b.y > LANE.head + 1.4) {
          if (Math.abs(b.x) < 5) happen(s, 'slip', b.x * 100, 0);
          b.x = b.x < 0 ? -9 : 9;
          b.on = false;
        } else if (b.y < LANE.end) b.on = false;
      }
      const quiet = !b.on && s.list.every((d) => !d.on || len(d.vx, d.vy) < 0.2);
      if (quiet || s.tick - s.since > 7 * TICKS_PER_SEC) {
        s.phase = 'clear';
        s.since = s.tick;
      }
      return;
    }
    if (s.tick - s.since < 45) return;
    const hit = s.down.length - s.before;
    s.balls.push(hit);
    s.ball++;
    const last = s.frame === 9;
    const all = s.down.length === 10;
    if (all && s.ball === 1) {
      s.coins++;
      happen(s, 'clean', 1, s.frame);
    } else if (all) happen(s, 'home', 2, s.frame);
    else if (hit) happen(s, 'coin', hit, s.balls.length);
    else happen(s, 'miss', 0, s.balls.length);
    if (hit) s.right++;
    else s.wrong++;
    // The tenth frame gives a third ball after a strike or a spare.
    const bonus = last && s.balls.slice(-s.ball).reduce((a, x) => a + x, 0) >= 10;
    const over = last ? s.ball === 3 || (s.ball === 2 && !bonus) : all || s.ball === 2;
    s.pts = bowlScore(s.balls) * 10;
    if (over && last) {
      const won = bowlScore(s.balls) >= bowlNeed(s.difficulty);
      s.over = won ? 'won' : 'lost';
      happen(s, won ? 'stage' : 'lost', 0, 0);
      return;
    }
    if (over) {
      s.frame++;
      s.ball = 0;
    }
    if (over || all) s.down = [];
    s.list = bowlSet(s.down);
    s.phase = 'aim';
    s.since = s.tick;
    s.spin = 0;
  },
  summary: (s) => `${bowlScore(s.balls)} of ${bowlNeed(s.difficulty)}, frame ${s.frame + 1}`,
  stats: (s) => [
    { label: 'Score', value: String(bowlScore(s.balls)) },
    { label: 'To win', value: String(bowlNeed(s.difficulty)) },
    { label: 'Frame', value: `${s.frame + 1}/10` },
    { label: 'Strikes', value: String(s.coins) },
  ],
});

export const TABLE_RULES: Record<string, SoloRules> = {
  pool: cueGame('pool') as SoloRules,
  carrom: cueGame('carrom') as SoloRules,
  minigolf: minigolf as SoloRules,
  bowling: bowling as SoloRules,
};
