/**
 * Shadow Heist: two thieves in one museum at night. Take what shines and bring it to the own van, out
 * of the light of the guards. A whistle calls a guard, best to where the other one is. y down.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js';
import { EVERY, REST, better, duelStart, endRound, gate, less, stick, turnTo, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const HEIST = {
  w: 190,
  h: 114,
  r: 4.4,
  time: sec(95),
  v: 50,
  dash: 105,
  /** Slower with every piece carried. */
  load: 0.12,
  bag: 3,
  /** How far a guard sees, and how wide to either side. */
  see: 40,
  wide: 0.52,
  /** Steps in the light until they are caught. */
  caught: 26,
  out: sec(2.2),
  guard: 25,
  alarm: 36,
  smoke: sec(3),
  smokeR: 15,
  smokeWait: sec(9),
  whistleWait: sec(6),
  whistleR: 85,
  back: sec(7),
} as const;
/** Walls and show cases nobody walks or sees through: x, y, how wide, how high. */
export const HEIST_WALLS = [
  [36, 24, 22, 12],
  [36, 78, 22, 12],
  [132, 24, 22, 12],
  [132, 78, 22, 12],
  [72, 40, 9, 34],
  [109, 40, 9, 34],
] as const;
/** What there is to take: x, y, what it is worth. */
export const LOOT = [
  [47, 57, 1],
  [143, 57, 1],
  [66, 16, 1],
  [124, 16, 1],
  [66, 98, 1],
  [124, 98, 1],
  [95, 57, 3],
  [95, 12, 2],
  [95, 102, 2],
] as const;
/** Where the guards go round. */
export const ROUNDS = [
  [[95, 28], [95, 86]],
  [[28, 14], [66, 28], [66, 88], [28, 100]],
  [[162, 100], [124, 88], [124, 28], [162, 14]],
] as const; // prettier-ignore
export const VAN = [
  { x: 9, y: 57 },
  { x: 181, y: 57 },
] as const;
export interface Thief {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  /** What the pieces in the bag are worth. */
  bag: number[];
  /** Steps in the light. */
  lit: number;
  out: number;
  cool: number;
  smoke: number;
  whistle: number;
}
/** Place, where they look, the next corner, and steps they still go to a noise at nx, ny. */
export interface Guard {
  x: number;
  y: number;
  a: number;
  i: number;
  ear: number;
  nx: number;
  ny: number;
}
export interface HeistState extends DuelState {
  p: Thief[];
  g: Guard[];
  /** Steps until each piece is there again; 0: it is there. */
  loot: number[];
  smoke: { x: number; y: number; left: number }[];
}
const one = (i: number): Thief => ({ ...VAN[i]!, vx: 0, vy: 0, a: i ? Math.PI : 0, bag: [], lit: 0, out: 0, cool: 0, smoke: 0, whistle: 0 }); // prettier-ignore
const wall = (x: number, y: number, r = 0) =>
  x < r || y < r || x > HEIST.w - r || y > HEIST.h - r || HEIST_WALLS.some(([a, b, w, h]) => x > a - r && x < a + w + r && y > b - r && y < b + h + r); // prettier-ignore
/** Nothing in between. */
const clear = (ax: number, ay: number, bx: number, by: number) => {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 3);
  for (let k = 1; k < n; k++) if (wall(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n)) return false; // prettier-ignore
  return true;
};
/** Whether a guard would see somebody there. `more` makes the light a little bigger. */
export function heistSeen(s: HeistState, g: Guard, x: number, y: number, more = 0) {
  const d = Math.hypot(x - g.x, y - g.y);
  if (d > HEIST.see + more) return false;
  const a = Math.atan2(y - g.y, x - g.x) - g.a;
  if (d > 7 + more / 2 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > HEIST.wide + more * 0.03) return false; // prettier-ignore
  if (s.smoke.some((q) => Math.hypot(q.x - x, q.y - y) < HEIST.smokeR || Math.hypot(q.x - g.x, q.y - g.y) < HEIST.smokeR)) return false; // prettier-ignore
  return clear(g.x, g.y, x, y);
}
/** Close to the own van nobody is caught. */
const home = (r: Thief, i: number) => Math.hypot(r.x - VAN[i]!.x, r.y - VAN[i]!.y) < 13;
const CELL = 9.5;
const COLS = 20;
const ROWS = 12;

export const shadowheist: DuelRules<HeistState> = {
  create: (score, left) => ({
    ...duelStart(score, left ?? HEIST.time),
    round: 1,
    p: [one(0), one(1)],
    g: ROUNDS.map((r, n) => ({ x: r[0][0], y: r[0][1], a: n === 2 ? -Math.PI / 2 : Math.PI / 2, i: 1, ear: 0, nx: 0, ny: 0 })), // prettier-ignore
    loot: LOOT.map(() => 0),
    smoke: [],
  }),
  step(s, pads) {
    if (!gate(s, null)) return;
    s.loot = s.loot.map(less);
    s.smoke = s.smoke.filter((q) => (q.left -= 1) > 0);
    const move = (q: { x: number; y: number }, vx: number, vy: number, r: number) => {
      const nx = q.x + vx / LIVE_HZ;
      if (!wall(nx, q.y, r)) q.x = nx;
      const ny = q.y + vy / LIVE_HZ;
      if (!wall(q.x, ny, r)) q.y = ny;
    };
    s.p.forEach((r, i) => {
      if (r.out) {
        r.out -= 1;
        if (!r.out) s.p[i] = { ...one(i), smoke: r.smoke, whistle: r.whistle };
        return;
      }
      const p = pads[i] ?? NO_PAD;
      const m = stick(p);
      r.cool = less(r.cool);
      r.smoke = less(r.smoke);
      r.whistle = less(r.whistle);
      const v = HEIST.v * (1 - r.bag.length * HEIST.load);
      if (p.hit & LIVE_BTN.jump && !r.cool) {
        r.cool = 70;
        const go = Math.hypot(m.x, m.y) > 0.2 ? Math.atan2(m.y, m.x) : r.a;
        r.vx = Math.cos(go) * HEIST.dash;
        r.vy = Math.sin(go) * HEIST.dash;
        fx(s, 'dash', r.x, r.y);
      } else if (r.cool < 58) {
        r.vx += (m.x * v - r.vx) * 0.22;
        r.vy += (m.y * v - r.vy) * 0.22;
      }
      if (Math.hypot(m.x, m.y) > 0.2) r.a = turnTo(r.a, Math.atan2(m.y, m.x), 0.22);
      move(r, r.vx, r.vy, HEIST.r);
      if (p.hit & LIVE_BTN.bolt && !r.smoke) {
        r.smoke = HEIST.smokeWait;
        s.smoke.push({ x: r.x, y: r.y, left: HEIST.smoke });
        fx(s, 'land', r.x, r.y);
      }
      if (p.hit & LIVE_BTN.punch && !r.whistle) {
        r.whistle = HEIST.whistleWait;
        fx(s, 'ward', r.x, r.y);
        // The nearest one who hears it comes to look.
        const g = s.g.filter((q) => Math.hypot(q.x - r.x, q.y - r.y) < HEIST.whistleR).sort((a, b) => Math.hypot(a.x - r.x, a.y - r.y) - Math.hypot(b.x - r.x, b.y - r.y))[0]; // prettier-ignore
        if (g) Object.assign(g, { ear: sec(3.5), nx: r.x, ny: r.y });
      }
      if (home(r, i)) {
        r.lit = 0;
        if (r.bag.length) {
          s.score[i]! += r.bag.reduce((a, b) => a + b, 0);
          r.bag = [];
          fx(s, 'catch', r.x, r.y);
        }
      }
      LOOT.forEach(([x, y, worth], n) => {
        if (s.loot[n] || r.bag.length >= HEIST.bag || Math.hypot(x - r.x, y - r.y) > 8) return;
        s.loot[n] = HEIST.back * (worth > 1 ? 2 : 1);
        r.bag.push(worth);
        fx(s, 'orb', x, y);
      });
    });
    s.g.forEach((g, n) => {
      g.ear = less(g.ear);
      const round = ROUNDS[n]!;
      const to = g.ear ? { x: g.nx, y: g.ny } : { x: round[g.i]![0], y: round[g.i]![1] };
      // Somebody in the light: that way, and faster.
      const seen = s.p.findIndex((r, i) => !r.out && !home(r, i) && heistSeen(s, g, r.x, r.y));
      if (seen >= 0) Object.assign(to, { x: s.p[seen]!.x, y: s.p[seen]!.y });
      const d = Math.hypot(to.x - g.x, to.y - g.y);
      if (seen < 0 && !g.ear && d < 3) {
        g.i = (g.i + 1) % round.length;
        return;
      }
      if (g.ear && seen < 0 && d < 8) {
        // Nobody here: looks round for a while.
        g.a += 0.035;
        return;
      }
      const a = Math.atan2(to.y - g.y, to.x - g.x);
      g.a = turnTo(g.a, a, 0.07);
      const v = seen >= 0 || g.ear ? HEIST.alarm : HEIST.guard;
      const x = g.x;
      const y = g.y;
      move(g, Math.cos(a) * v, Math.sin(a) * v, 3);
      // Stuck at a wall on the way to a noise: back to the round.
      if (g.ear && seen < 0 && Math.hypot(g.x - x, g.y - y) < 0.05) g.ear = 0;
      else if (!g.ear && seen < 0 && Math.hypot(g.x - x, g.y - y) < 0.05) {
        // Round the corner: along the wall, whichever way is open.
        const side = wall(g.x + Math.cos(a) * 4, g.y, 3) ? { x: 0, y: g.y < HEIST.h / 2 ? -v : v } : { x: g.x < HEIST.w / 2 ? -v : v, y: 0 }; // prettier-ignore
        move(g, side.x, side.y, 3);
      }
    });
    s.p.forEach((r, i) => {
      if (r.out) return;
      const seen = !home(r, i) && s.g.some((g) => heistSeen(s, g, r.x, r.y));
      r.lit = clamp(r.lit + (seen ? 1 : -0.5), 0, HEIST.caught);
      if (seen && r.lit === 1) fx(s, 'roar', r.x, r.y);
      if (r.lit < HEIST.caught) return;
      r.out = HEIST.out;
      r.bag = [];
      fx(s, 'break', r.x, r.y);
    });
    if (s.left <= 0) endRound(s, better(s.score[0]!, s.score[1]!), false);
  },
  bot(s, seat, k, prev) {
    if (s.phase !== 'play') return REST;
    if (s.t % Math.max(4, EVERY[k]! - 1)) return { ...prev, b: 0 };
    const me = s.p[seat]!;
    if (me.out) return REST;
    if (chance(Math.floor(s.t / 50), seat + 3) < [0.4, 0.28, 0.18, 0.11, 0.06, 0][k]!) return REST;
    const c = chance(s.t, seat + 17);
    const smart = 0.1 + k * 0.17;
    let b = 0;
    const lit = me.lit > 2;
    if (lit && !me.smoke && c < smart) b |= LIVE_BTN.bolt;
    else if (lit && !me.cool && c < smart * 1.2) b |= LIVE_BTN.jump;
    // A guard for the other one, from the safety of the own van.
    if (!me.whistle && !lit && k > 1 && c < smart * 0.3 && home(me, seat)) b |= LIVE_BTN.punch;
    // Squares in the light, and a bit round it.
    const id = (x: number, y: number) => clamp(Math.floor(y / CELL), 0, ROWS - 1) * COLS + clamp(Math.floor(x / CELL), 0, COLS - 1); // prettier-ignore
    const mid = (n: number) => ({ x: ((n % COLS) + 0.5) * CELL, y: (Math.floor(n / COLS) + 0.5) * CELL }); // prettier-ignore
    const cost = Array.from({ length: COLS * ROWS }, (_, n) => {
      const q = mid(n);
      if (wall(q.x, q.y, HEIST.r - 0.4)) return -1;
      const far = Math.hypot(q.x - me.x, q.y - me.y);
      return 1 + (k > 0 && far < 75 && s.g.some((g) => heistSeen(s, g, q.x, q.y, 5 + k * 1.6)) ? 2 + k * 5 : 0); // prettier-ignore
    });
    // From here to everywhere.
    const from = id(me.x, me.y);
    const dist = cost.map(() => 1e9);
    const back = cost.map(() => -1);
    dist[from] = 0;
    const open = [from];
    while (open.length) {
      let m = 0;
      for (let n = 1; n < open.length; n++) if (dist[open[n]!]! < dist[open[m]!]!) m = n;
      const at = open.splice(m, 1)[0]!;
      const x = at % COLS;
      const y = Math.floor(at / COLS);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (x + dx < 0 || y + dy < 0 || x + dx >= COLS || y + dy >= ROWS) continue;
        const n = (y + dy) * COLS + x + dx;
        if (cost[n]! < 0 || dist[at]! + cost[n]! >= dist[n]!) continue;
        dist[n] = dist[at]! + cost[n]!;
        back[n] = at;
        if (!open.includes(n)) open.push(n);
      }
    }
    const van = VAN[seat]!;
    const worth = me.bag.reduce((a, q) => a + q, 0);
    const way = dist[id(van.x, van.y)]!;
    let goal: { x: number; y: number } = van;
    // Home when the bag is full, or it is getting late.
    if (me.bag.length < (k < 1 ? 1 : k < 3 ? 2 : 3) && s.left > way * 14 + 60) {
      let best = worth ? worth * 1.5 / (way + 3) : 0;
      LOOT.forEach(([x, y, w], n) => {
        const d = dist[id(x, y)]!;
        if (d > 1e8 || s.loot[n]! > d * 11) return;
        const v = ((w + worth * 0.5) / (d + 4)) * (1 + (chance(Math.floor(s.t / 90) + n, seat + 29) - 0.5) * (5 - k) * 0.35);
        if (v > best) {
          best = v;
          goal = { x, y };
        }
      });
    }
    let at = id(goal.x, goal.y);
    if (at !== from && dist[at]! < 1e8) {
      while (back[at] !== from && back[at] !== -1) at = back[at]!;
      goal = mid(at);
    }
    const a = Math.atan2(goal.y - me.y, goal.x - me.x);
    const v = [0.6, 0.72, 0.82, 0.88, 0.93, 1][k]!;
    if (Math.hypot(goal.x - me.x, goal.y - me.y) < 2) return { x: 0, y: 0, b };
    return { x: Math.cos(a) * v, y: Math.sin(a) * v, b };
  }, // prettier-ignore
  spots: (s) => [...s.p, ...s.g],
  pad: (s, i) => {
    const r = s.p[i]!;
    return { x: clamp(r.vx / HEIST.v, -1, 1), y: clamp(r.vy / HEIST.v, -1, 1), b: 0 };
  },
  reason: (s) => (s.won === null ? 'both got away with the same' : 'got away with more'),
};
