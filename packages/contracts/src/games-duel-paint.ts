/**
 * Paint Wars: the floor goes to whoever paints it. Run to roll paint out, spray at the other one,
 * and drop a bomb when the bucket is full. More floor after one minute wins. From above, y down.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js';
import { EVERY, REST, better, duelStart, endRound, gate, less, stick, turnTo, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const PAINT = {
  /** Tiles across and down, and how big one is. */
  cols: 26,
  rows: 16,
  tile: 7,
  w: 182,
  h: 112,
  r: 5.5,
  time: sec(60),
  v: 66,
  /** On one's own colour, and on the other one's. */
  quick: 86,
  slow: 42,
  ink: 100,
  spray: 13,
  sprayCost: 11,
  splats: 3,
  out: sec(2),
  bomb: 100,
} as const;
/** Pillars nobody can paint or run through: column, row, how many of each. */
export const PAINT_BLOCKS = [
  [7, 4, 2, 2],
  [17, 10, 2, 2],
  [17, 4, 2, 2],
  [7, 10, 2, 2],
  [12, 7, 2, 2],
] as const;
export const paintBlocked = (c: number, r: number) =>
  PAINT_BLOCKS.some(([x, y, w, h]) => c >= x && c < x + w && r >= y && r < y + h);
const FREE = PAINT.cols * PAINT.rows - PAINT_BLOCKS.reduce((n, [, , w, h]) => n + w * h, 0);

export interface Painter {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  ink: number;
  cool: number;
  /** Splashes on them; at three they are out for a while. */
  hit: number;
  out: number;
  safe: number;
  bomb: number;
}
export interface PaintDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  by: number;
  left: number;
}
export interface PaintState extends DuelState {
  p: Painter[];
  q: PaintDrop[];
  /** Every tile, row by row, four in a letter (paintTiles). */
  g: string;
}
const one = (i: number): Painter => ({
  x: i ? PAINT.w - 16 : 16,
  y: PAINT.h / 2,
  vx: 0,
  vy: 0,
  a: i ? Math.PI : 0,
  ink: PAINT.ink,
  cool: 0,
  hit: 0,
  out: 0,
  safe: 0,
  bomb: 0,
});
const KINDS = '.01#';
/** Four tiles in one letter: small on the way. */
const paintPack = (g: readonly string[]) => {
  let out = '';
  for (let n = 0; n < g.length; n += 4) {
    let v = 0;
    // A pillar stays where it is, so it needs no sign of its own.
    for (let k = 3; k >= 0; k--) v = v * 3 + (KINDS.indexOf(g[n + k]!) % 3);
    out += String.fromCharCode(35 + v);
  }
  return out;
};
const tile = (g: string, n: number) => {
  if (paintBlocked(n % PAINT.cols, Math.floor(n / PAINT.cols))) return '#';
  let v = g.charCodeAt(n >> 2) - 35;
  for (let k = n % 4; k > 0; k--) v = Math.floor(v / 3);
  return KINDS[v % 3]!;
};
/** Every tile: '.' nobody, '0', '1', '#' pillar. */
export const paintTiles = (g: string): string[] =>
  Array.from({ length: PAINT.cols * PAINT.rows }, (_, n) => tile(g, n));
/** Going on after a break: each one gets as much floor as they had, from their own side. */
function floor(score: number[]) {
  const g: string[] = Array.from({ length: PAINT.cols * PAINT.rows }, (_, n) =>
    paintBlocked(n % PAINT.cols, Math.floor(n / PAINT.cols)) ? '#' : '.',
  );
  score.forEach((percent, i) => {
    let left = Math.round((percent / 100) * FREE);
    for (let c = 0; c < PAINT.cols && left > 0; c++)
      for (let r = 0; r < PAINT.rows && left > 0; r++) {
        const n = r * PAINT.cols + (i ? PAINT.cols - 1 - c : c);
        if (g[n] !== '.') continue;
        g[n] = String(i);
        left -= 1;
      }
  });
  return paintPack(g);
}
/** The colour under a place. */
export const paintAt = (s: PaintState, x: number, y: number) =>
  tile(
    s.g,
    clamp(Math.floor(y / PAINT.tile), 0, PAINT.rows - 1) * PAINT.cols +
      clamp(Math.floor(x / PAINT.tile), 0, PAINT.cols - 1),
  );

export const paintwars: DuelRules<PaintState> = {
  create: (score, left) => ({
    ...duelStart(score, left ?? PAINT.time),
    round: 1,
    p: [one(0), one(1)],
    q: [],
    g: floor(score),
  }),
  step(s, pads) {
    if (!gate(s, null)) return;
    const g = paintTiles(s.g);
    /** New tiles count for the bomb. */
    const paint = (x: number, y: number, r: number, i: number) => {
      const me = String(i);
      let n = 0;
      for (let row = Math.max(0, Math.floor((y - r) / PAINT.tile)); row < PAINT.rows; row++) {
        const cy = (row + 0.5) * PAINT.tile;
        if (cy > y + r + 4) break;
        for (let c = Math.max(0, Math.floor((x - r) / PAINT.tile)); c < PAINT.cols; c++) {
          const cx = (c + 0.5) * PAINT.tile;
          if (cx > x + r + 4) break;
          const k = row * PAINT.cols + c;
          if (g[k] === '#' || g[k] === me || Math.hypot(cx - x, cy - y) > r) continue;
          g[k] = me;
          n += 1;
        }
      }
      return n;
    };
    const wall = (x: number, y: number) =>
      x < 0 || y < 0 || x > PAINT.w || y > PAINT.h || paintBlocked(Math.floor(x / PAINT.tile), Math.floor(y / PAINT.tile)); // prettier-ignore
    s.p.forEach((r, i) => {
      if (r.out) {
        r.out -= 1;
        if (!r.out) s.p[i] = { ...one(i), bomb: r.bomb, safe: 80 };
        return;
      }
      const p = pads[i] ?? NO_PAD;
      r.cool = less(r.cool);
      r.safe = less(r.safe);
      const under = paintAt(s, r.x, r.y);
      const own = under === String(i);
      const m = stick(p);
      const v = own ? PAINT.quick : under === String(1 - i) ? PAINT.slow : PAINT.v;
      r.vx += (m.x * v - r.vx) * 0.2;
      r.vy += (m.y * v - r.vy) * 0.2;
      if (Math.hypot(m.x, m.y) > 0.2) r.a = turnTo(r.a, Math.atan2(m.y, m.x), 0.22);
      // Each way on its own, so they slide along a pillar.
      const nx = clamp(r.x + r.vx / LIVE_HZ, PAINT.r, PAINT.w - PAINT.r);
      const edge = PAINT.r - 1;
      if (![-edge, edge].some((d) => wall(nx + Math.sign(r.vx) * edge, r.y + d * 0.8))) r.x = nx;
      else r.vx = 0;
      const ny = clamp(r.y + r.vy / LIVE_HZ, PAINT.r, PAINT.h - PAINT.r);
      if (![-edge, edge].some((d) => wall(r.x + d * 0.8, ny + Math.sign(r.vy) * edge))) r.y = ny;
      else r.vy = 0;
      // Standing on one's own colour cleans up and fills up.
      r.ink = Math.min(PAINT.ink, r.ink + (own ? 0.62 : 0.24));
      if (own && r.hit && s.t % 90 === 0) r.hit -= 1;
      if (Math.hypot(r.vx, r.vy) > 14 && !r.safe) {
        const n = paint(r.x, r.y, 6.2, i);
        r.bomb = Math.min(PAINT.bomb, r.bomb + n * 1.5);
      }
      if (p.b & LIVE_BTN.punch && !r.cool && r.ink >= PAINT.sprayCost) {
        r.ink -= PAINT.sprayCost;
        r.cool = PAINT.spray;
        const c = Math.cos(r.a);
        const n = Math.sin(r.a);
        s.q.push({ x: r.x + c * 7, y: r.y + n * 7, vx: c * 150, vy: n * 150, by: i, left: 24 });
        fx(s, 'shot', r.x + c * 7, r.y + n * 7);
      }
      if (p.hit & LIVE_BTN.bolt && r.bomb >= PAINT.bomb) {
        r.bomb = 0;
        paint(r.x, r.y, 27, i);
        fx(s, 'boom', r.x, r.y);
        const o = s.p[1 - i]!;
        if (!o.out && !o.safe && Math.hypot(o.x - r.x, o.y - r.y) < 29) {
          o.out = PAINT.out;
          fx(s, 'ko', o.x, o.y);
        }
      }
    });
    s.q = s.q.filter((q) => {
      q.left -= 1;
      q.x += q.vx / LIVE_HZ;
      q.y += q.vy / LIVE_HZ;
      if (wall(q.x, q.y)) {
        fx(s, 'hit', q.x, q.y);
        return false;
      }
      paint(q.x, q.y, q.left ? 4.4 : 8.5, q.by);
      const o = s.p[1 - q.by]!;
      if (!o.out && !o.safe && Math.hypot(o.x - q.x, o.y - q.y) < PAINT.r + 2.5) {
        o.hit += 1;
        o.vx += q.vx * 0.3;
        o.vy += q.vy * 0.3;
        fx(s, 'punch', q.x, q.y);
        if (o.hit >= PAINT.splats) {
          o.out = PAINT.out;
          paint(o.x, o.y, 15, q.by);
          fx(s, 'ko', o.x, o.y);
        }
        return false;
      }
      return q.left > 0;
    });
    s.g = paintPack(g);
    const n = [0, 0];
    for (const x of g) if (x === '0' || x === '1') n[Number(x)]! += 1;
    s.score = n.map((x) => Math.round((x / FREE) * 100));
    // The tiles decide, not the rounded number.
    if (s.left <= 0) endRound(s, better(n[0]!, n[1]!), false);
  },
  bot(s, seat, k, prev) {
    if (s.t % Math.max(4, EVERY[k]! - 2)) return { ...prev, b: prev.b & LIVE_BTN.punch };
    if (s.phase !== 'play') return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    if (me.out) return REST;
    const c = chance(s.t, seat + 17);
    const smart = 0.1 + k * 0.17;
    const dx = o.x - me.x;
    const dy = o.y - me.y;
    const far = Math.hypot(dx, dy) || 1;
    let b = 0;
    if (me.bomb >= PAINT.bomb && (far < 27 ? c < smart : c < 0.05 + k * 0.05)) b |= LIVE_BTN.bolt;
    // The other one is close and in front: spray.
    if (far < 50 && !o.out && !o.safe && me.ink > 30 && c < Math.min(0.45, smart * 0.8)) {
      const to = Math.atan2(dy + o.vy * 0.2, dx + o.vx * 0.2);
      const aim = Math.abs(Math.atan2(Math.sin(to - me.a), Math.cos(to - me.a)));
      return { x: Math.cos(to), y: Math.sin(to), b: b | (aim < 0.35 ? LIVE_BTN.punch : 0) };
    }
    // To where the most is to be painted: eight ways, looked at a few steps far.
    let best = -1e9;
    let go = { x: 0, y: 0 };
    const reach = 2 + k;
    for (let n = 0; n < 8; n++) {
      const a = (n * Math.PI) / 4;
      const x = Math.cos(a);
      const y = Math.sin(a);
      let v = (x * me.vx + y * me.vy) * 0.012;
      for (let d = 1; d <= reach; d++) {
        const px = me.x + x * d * 9;
        const py = me.y + y * d * 9;
        if (px < 3 || py < 3 || px > PAINT.w - 3 || py > PAINT.h - 3) {
          v -= 1.5;
          break;
        }
        const t = paintAt(s, px, py);
        if (t === '#') {
          v -= 1.5;
          break;
        }
        v += (t === '.' ? 1 : t === String(seat) ? 0 : 1.15 + k * 0.08) / (1 + d * 0.22);
      }
      v += (chance(s.t, n + seat * 9) - 0.5) * [3.6, 2.8, 2.1, 1.5, 1, 0.5][k]!;
      if (v > best) {
        best = v;
        go = { x, y };
      }
    }
    // All one colour here: over to the other one's floor.
    if (best < 0.5 && k > 0) go = { x: dx / far, y: dy / far };
    if (me.ink > 62 && c < smart * 0.55) b |= LIVE_BTN.punch;
    return { ...go, b };
  },
  spots: (s) => s.p,
  pad: (s, i) => {
    const r = s.p[i]!;
    return { x: clamp(r.vx / PAINT.v, -1, 1), y: clamp(r.vy / PAINT.v, -1, 1), b: 0 };
  },
  reason: (s) => (s.won === null ? 'the same amount of floor' : 'more floor painted'),
};
