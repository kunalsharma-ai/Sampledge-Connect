/**
 * Last Bot Standing: hover bots on a round platform that gets smaller. Who is pushed off is out of
 * the round; the last one takes it. Two rounds win, or the most of five.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec, type LiveBase, type LiveInput, type LivePad } from './games-live-base.js'; // prettier-ignore

export const STAND = {
  size: 100,
  r: 8,
  toWin: 2,
  rounds: 5,
  /** The platform keeps its size for a moment, then shrinks to nothing. */
  still: sec(6),
  shrink: sec(38),
  cool: 80,
  dash: 14,
} as const;
export interface HoverBot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Steps a dash still lasts, and until the next one. */
  dash: number;
  cool: number;
  /** On the platform. Falling: steps since the edge. */
  on: boolean;
  fell: number;
  /** Who touched them last, for "pushed off by". */
  by: number | null;
  /** Gone for good. */
  out: boolean;
}
export interface BotsState extends LiveBase {
  b: HoverBot[];
  round: number;
  /** Radius of the platform. */
  size: number;
  last: number | null;
}
const place = (n: number, outs: boolean[]): HoverBot[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + Math.PI / 2;
    return { x: Math.cos(a) * 58, y: Math.sin(a) * 58, vx: 0, vy: 0, dash: 0, cool: 30, on: !outs[i], fell: outs[i] ? 999 : 0, by: null, out: !!outs[i] }; // prettier-ignore
  });
export const botsCreate = (score: number[]): BotsState => ({
  t: 0,
  phase: 'ready',
  wait: sec(1.5),
  score,
  left: STAND.still + STAND.shrink,
  fx: [],
  fn: 0,
  won: null,
  b: place(score.length, []),
  round: score.reduce((a, b) => a + b, 0) + 1,
  size: STAND.size,
  last: null,
});
const end = (s: BotsState) => {
  s.phase = 'over';
  const inIt = s.b.map((_, i) => i).filter((i) => !s.b[i]!.out);
  const best = Math.max(...inIt.map((i) => s.score[i]!));
  const top = inIt.filter((i) => s.score[i] === best);
  s.won = inIt.length === 1 ? inIt[0]! : top.length === 1 ? top[0]! : null;
};
export function botsOut(s: BotsState, seat: number) {
  const b = s.b[seat];
  if (!b || b.out) return;
  b.out = true;
  if (b.on) {
    b.on = false;
    b.fell = 1;
    fx(s, 'fall', b.x, b.y);
  }
  if (s.phase !== 'over' && s.b.filter((x) => !x.out).length <= 1) end(s);
}
export function botsStep(s: BotsState, pads: LivePad[]) {
  s.t += 1;
  if (s.phase === 'over') return;
  if (s.phase !== 'play') {
    s.wait -= 1;
    for (const b of s.b) if (!b.on && b.fell) b.fell += 1;
    if (s.wait > 0) return;
    if (s.phase === 'point') {
      const inIt = s.b.map((_, i) => i).filter((i) => !s.b[i]!.out);
      if (inIt.some((i) => s.score[i]! >= STAND.toWin) || s.round >= STAND.rounds) return end(s);
      s.round += 1;
      s.b = place(s.b.length, s.b.map((b) => b.out)); // prettier-ignore
      s.size = STAND.size;
      s.left = STAND.still + STAND.shrink;
      s.phase = 'ready';
      s.wait = sec(1.2);
      return;
    }
    s.phase = 'play';
    fx(s, 'go', 0, 0);
    return;
  }
  s.left -= 1;
  s.size = STAND.size * clamp(s.left / STAND.shrink, 0, 1);
  s.b.forEach((b, i) => {
    if (!b.on) {
      if (b.fell) b.fell += 1;
      return;
    }
    const p = pads[i] ?? NO_PAD;
    const m = Math.max(1, Math.hypot(p.x, p.y));
    const x = p.x / m;
    const y = p.y / m;
    if (b.cool) b.cool -= 1;
    if (b.dash) b.dash -= 1;
    if (p.hit & LIVE_BTN.punch && !b.cool) {
      const still = Math.hypot(x, y) < 0.2;
      const v = Math.hypot(b.vx, b.vy) || 1;
      b.vx += (still ? b.vx / v : x) * 165;
      b.vy += (still ? b.vy / v : y) * 165;
      b.dash = STAND.dash;
      b.cool = STAND.cool;
      fx(s, 'dash', b.x, b.y);
    }
    b.vx = (b.vx + (x * 300) / LIVE_HZ) * 0.957;
    b.vy = (b.vy + (y * 300) / LIVE_HZ) * 0.957;
    b.x += b.vx / LIVE_HZ;
    b.y += b.vy / LIVE_HZ;
  });
  for (let i = 0; i < s.b.length; i++)
    for (let j = i + 1; j < s.b.length; j++) {
      const a = s.b[i]!;
      const b = s.b[j]!;
      if (!a.on || !b.on) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.01;
      if (d >= 2 * STAND.r) continue;
      const nx = dx / d;
      const ny = dy / d;
      const gap = (2 * STAND.r - d) / 2;
      a.x -= nx * gap;
      a.y -= ny * gap;
      b.x += nx * gap;
      b.y += ny * gap;
      const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (v <= 0) continue;
      // Who dashes pushes harder than they are pushed.
      const wa = a.dash ? 0.45 : 1;
      const wb = b.dash ? 0.45 : 1;
      const push = v * 1.35 + 18;
      a.vx -= nx * push * wa;
      a.vy -= ny * push * wa;
      b.vx += nx * push * wb;
      b.vy += ny * push * wb;
      a.by = j;
      b.by = i;
      if (v > 25) fx(s, a.dash || b.dash ? 'punch' : 'hit', a.x + nx * STAND.r, a.y + ny * STAND.r);
    }
  const before = s.b.filter((b) => b.on).length;
  for (const b of s.b)
    if (b.on && Math.hypot(b.x, b.y) > s.size + 1) {
      b.on = false;
      b.fell = 1;
      fx(s, 'fall', b.x, b.y);
    }
  const on = s.b.filter((b) => b.on);
  if (on.length > 1) return;
  s.last = on.length ? s.b.indexOf(on[0]!) : null;
  if (s.last !== null && before) s.score[s.last]! += 1;
  s.phase = 'point';
  s.wait = sec(2.2);
}
export function botsBot(s: BotsState, seat: number, k: number, prev: LiveInput): LiveInput {
  const every = [22, 16, 12, 8, 5, 3][k]!;
  if (s.t % every) return { ...prev, b: 0 };
  const me = s.b[seat]!;
  if (!me.on || s.phase !== 'play') return { x: 0, y: 0, b: 0 };
  const c = chance(s.t, seat + 17);
  const far = Math.hypot(me.x + me.vx * 0.35, me.y + me.vy * 0.35);
  // Back from the edge first; weak ones notice it late.
  if (far > s.size - [6, 9, 12, 14, 15, 16][k]!) {
    const d = Math.hypot(me.x, me.y) || 1;
    return { x: -me.x / d, y: -me.y / d, b: k > 2 && far > s.size && c < 0.5 ? LIVE_BTN.punch : 0 };
  }
  const near = s.b
    .filter((b) => b.on && b !== me)
    .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
  if (!near) return { x: 0, y: 0, b: 0 };
  const dx = near.x - me.x;
  const dy = near.y - me.y;
  const d = Math.hypot(dx, dy) || 1;
  // Somebody comes flying: the good ones step out of the way, towards the middle.
  if (k > 3 && near.dash && d < 45 && -(near.vx * dx + near.vy * dy) / d > 60) {
    const side = dx * me.y - dy * me.x > 0 ? 1 : -1;
    return { x: (-dy / d) * side, y: (dx / d) * side, b: 0 };
  }
  // From the inside, so that the push goes outwards.
  const lead = Math.min(k, 3) * 0.04;
  const tx = near.x + near.vx * lead;
  const ty = near.y + near.vy * lead;
  const r = Math.hypot(tx, ty) || 1;
  const inside = Math.hypot(me.x, me.y) < r;
  const back = k < 2 || inside ? 0 : 22;
  const gx = (tx / r) * Math.max(0, r - back);
  const gy = (ty / r) * Math.max(0, r - back);
  const a = Math.atan2(gy - me.y, gx - me.x) + (c - 0.5) * (5 - k) * 0.35;
  // How far off the platform the push would send them, against how far it sends me.
  const out = (dx * near.x + dy * near.y) / (d * (Math.hypot(near.x, near.y) || 1));
  const good = k < 3 ? inside : out > [0, 0, 0, 0.1, 0.3, 0.45][k]!;
  const go = good && d < 24 + k * 3 && c < 0.25 + k * 0.15;
  return { x: Math.cos(a), y: Math.sin(a), b: go ? LIVE_BTN.punch : 0 };
}
