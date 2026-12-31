/**
 * Orbit Duel: two ships round a planet that pulls at everything, also at the shots. Swing round it,
 * shoot round it, and don't fall in. Four hits a round. Seen from above, y down.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js';
import { EVERY, REST, better, duelStart, endRound, gate, less, roundsReason, stick, turnTo, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const ORBIT = {
  w: 196,
  h: 122,
  /** The planet in the middle. */
  planet: 13,
  pull: 21_000,
  ship: 5,
  hp: 4,
  toWin: 2,
  rounds: 3,
  time: sec(50),
  thrust: 108,
  most: 92,
  shot: 138,
  cool: 21,
  life: sec(2.2),
  /** The seeker: how long until the next one, and how long it flies. */
  seek: sec(6),
  seekLife: sec(3.2),
  shield: 34,
  shieldCool: sec(3.4),
} as const;
export interface Ship {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  hp: number;
  cool: number;
  seek: number;
  shield: number;
  shieldCool: number;
  safe: number;
  burn: boolean;
}
export interface OrbitShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  by: number;
  left: number;
  seek: boolean;
}
export interface OrbitState extends DuelState {
  p: Ship[];
  q: OrbitShot[];
}
/** On a round course at first, so that nobody has to do anything at once. */
const one = (i: number): Ship => ({
  x: ORBIT.w / 2 + (i ? 62 : -62),
  y: ORBIT.h / 2,
  vx: 0,
  vy: i ? 18 : -18,
  a: i ? Math.PI : 0,
  hp: ORBIT.hp,
  cool: 0,
  seek: sec(2),
  shield: 0,
  shieldCool: 0,
  safe: 0,
  burn: false,
});
const cx = ORBIT.w / 2;
const cy = ORBIT.h / 2;
function fall(q: { x: number; y: number; vx: number; vy: number }, k: number) {
  const dx = cx - q.x;
  const dy = cy - q.y;
  const d = Math.max(10, Math.hypot(dx, dy));
  const g = (ORBIT.pull * k) / (d * d) / LIVE_HZ;
  q.vx += (dx / d) * g;
  q.vy += (dy / d) * g;
}
/** Whether the planet is in the way between two places. */
export const orbitHidden = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = dx * dx + dy * dy || 1;
  const t = clamp(((cx - a.x) * dx + (cy - a.y) * dy) / l, 0, 1);
  return Math.hypot(a.x + dx * t - cx, a.y + dy * t - cy) < ORBIT.planet + 2;
};

export const orbitduel: DuelRules<OrbitState> = {
  create: (score) => ({ ...duelStart(score, ORBIT.time), p: [one(0), one(1)], q: [] }),
  step(s, pads) {
    const fresh = () => {
      s.p = [one(0), one(1)];
      s.q = [];
    };
    if (!gate(s, { ...ORBIT, fresh })) return;
    const hurt = (i: number, x: number, y: number) => {
      const r = s.p[i]!;
      r.hp = Math.max(0, r.hp - 1);
      r.safe = 56;
      fx(s, 'boom', x, y);
    };
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      r.cool = less(r.cool);
      r.seek = less(r.seek);
      r.shield = less(r.shield);
      r.shieldCool = less(r.shieldCool);
      r.safe = less(r.safe);
      const m = stick(p);
      const push = Math.hypot(m.x, m.y);
      r.burn = push > 0.25;
      if (r.burn) {
        const to = Math.atan2(m.y, m.x);
        r.a = turnTo(r.a, to, 0.17);
        // The motor pushes only where the nose points.
        const k = (Math.max(0, Math.cos(to - r.a)) * push * ORBIT.thrust) / LIVE_HZ;
        r.vx += Math.cos(r.a) * k;
        r.vy += Math.sin(r.a) * k;
      }
      fall(r, 1);
      const v = Math.hypot(r.vx, r.vy);
      const slow = v > ORBIT.most ? ORBIT.most / v : 0.9965;
      r.vx *= slow;
      r.vy *= slow;
      r.x += r.vx / LIVE_HZ;
      r.y += r.vy / LIVE_HZ;
      for (const [ax, w, end] of [['x', 'vx', ORBIT.w], ['y', 'vy', ORBIT.h]] as const)
        if (r[ax] < ORBIT.ship || r[ax] > end - ORBIT.ship) {
          r[ax] = clamp(r[ax], ORBIT.ship, end - ORBIT.ship);
          r[w] *= -0.55;
          if (Math.abs(r[w]) > 12) fx(s, 'wall', r.x, r.y);
        } // prettier-ignore
      const d = Math.hypot(r.x - cx, r.y - cy);
      if (d < ORBIT.planet + ORBIT.ship) {
        const nx = (r.x - cx) / (d || 1);
        const ny = (r.y - cy) / (d || 1);
        r.x = cx + nx * (ORBIT.planet + ORBIT.ship + 0.5);
        r.y = cy + ny * (ORBIT.planet + ORBIT.ship + 0.5);
        // Thrown off again, and out of the pull.
        r.vx = nx * 84;
        r.vy = ny * 84;
        if (!r.safe) hurt(i, r.x, r.y);
      }
      if (p.hit & LIVE_BTN.guard && !r.shieldCool) {
        r.shield = ORBIT.shield;
        r.shieldCool = ORBIT.shieldCool;
        fx(s, 'ward', r.x, r.y);
      }
      if (p.b & LIVE_BTN.punch && !r.cool && s.q.filter((x) => x.by === i).length < 3) {
        r.cool = ORBIT.cool;
        const c = Math.cos(r.a);
        const n = Math.sin(r.a);
        s.q.push({ x: r.x + c * 7, y: r.y + n * 7, vx: c * ORBIT.shot + r.vx * 0.3, vy: n * ORBIT.shot + r.vy * 0.3, by: i, left: ORBIT.life, seek: false }); // prettier-ignore
        fx(s, 'shot', r.x + c * 7, r.y + n * 7);
      }
      if (p.hit & LIVE_BTN.bolt && !r.seek) {
        r.seek = ORBIT.seek;
        s.q.push({ x: r.x + Math.cos(r.a) * 8, y: r.y + Math.sin(r.a) * 8, vx: Math.cos(r.a) * 60, vy: Math.sin(r.a) * 60, by: i, left: ORBIT.seekLife, seek: true }); // prettier-ignore
        fx(s, 'bolt', r.x, r.y);
      }
    });
    const [a, b] = s.p as [Ship, Ship];
    const gap = Math.hypot(a.x - b.x, a.y - b.y);
    if (gap < ORBIT.ship * 2) {
      const nx = (b.x - a.x) / (gap || 1);
      const ny = (b.y - a.y) / (gap || 1);
      a.vx = -nx * 50;
      a.vy = -ny * 50;
      b.vx = nx * 50;
      b.vy = ny * 50;
      fx(s, 'block', (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
    s.q = s.q.filter((q) => {
      q.left -= 1;
      const i = 1 - q.by;
      const o = s.p[i]!;
      if (q.seek) {
        const v = Math.hypot(q.vx, q.vy);
        const to = turnTo(Math.atan2(q.vy, q.vx), Math.atan2(o.y - q.y, o.x - q.x), 0.05);
        const n = Math.min(88, v + 0.6);
        q.vx = Math.cos(to) * n;
        q.vy = Math.sin(to) * n;
      } else fall(q, 0.8);
      q.x += q.vx / LIVE_HZ;
      q.y += q.vy / LIVE_HZ;
      if (Math.hypot(q.x - cx, q.y - cy) < ORBIT.planet + 1) {
        fx(s, 'hit', q.x, q.y);
        return false;
      }
      if (q.left <= 0 || q.x < 0 || q.y < 0 || q.x > ORBIT.w || q.y > ORBIT.h) return false;
      const d = Math.hypot(q.x - o.x, q.y - o.y);
      if (o.shield && d < ORBIT.ship + 5) {
        // Back to where it came from.
        q.by = i;
        q.vx *= -1.05;
        q.vy *= -1.05;
        q.left = ORBIT.life;
        fx(s, 'block', q.x, q.y);
        return true;
      }
      if (d > ORBIT.ship + 1.6) return true;
      if (o.safe) return false;
      hurt(i, q.x, q.y);
      o.vx += q.vx * 0.25;
      o.vy += q.vy * 0.25;
      return false;
    });
    const ko = !a.hp || !b.hp;
    if (!ko && s.left > 0) return;
    if (ko) fx(s, 'ko', a.hp ? b.x : a.x, a.hp ? b.y : a.y);
    endRound(s, better(a.hp, b.hp));
  },
  bot(s, seat, k, prev) {
    if (s.t % Math.max(3, EVERY[k]! - 4)) return { ...prev, b: prev.b & LIVE_BTN.punch };
    if (s.phase !== 'play') return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    const c = chance(s.t, seat + 9);
    const c2 = chance(s.t, seat + 41);
    const smart = 0.1 + k * 0.17;
    let b = 0;
    const near = s.q.find((q) => {
      if (q.by === seat) return false;
      const dx = me.x - q.x;
      const dy = me.y - q.y;
      const v = Math.hypot(q.vx, q.vy) || 1;
      const on = (dx * q.vx + dy * q.vy) / v;
      return on > 0 && on < 34 && Math.abs(dx * q.vy - dy * q.vx) / v < ORBIT.ship + 4;
    });
    if (near && !me.shieldCool && c < smart * 0.55) b |= LIVE_BTN.guard;
    // Away from the planet before anything else.
    const rx = me.x - cx;
    const ry = me.y - cy;
    const d = Math.hypot(rx, ry) || 1;
    const sink = -(me.vx * rx + me.vy * ry) / d;
    if (d - ORBIT.planet < 13 + Math.max(0, sink) * 0.4 && c2 < 0.45 + k * 0.12) {
      const side = rx * me.vy - ry * me.vx > 0 ? 1 : -1;
      return { x: clamp((rx - ry * side * 0.8) / d, -1, 1), y: clamp((ry + rx * side * 0.8) / d, -1, 1), b }; // prettier-ignore
    }
    const dx = o.x - me.x;
    const dy = o.y - me.y;
    const far = Math.hypot(dx, dy);
    const t = (far / ORBIT.shot) * (k > 1 ? 0.8 : 0);
    const wild =
      (chance(Math.floor(s.t / 20), seat + 3) - 0.5) * [1.5, 1.05, 0.7, 0.46, 0.3, 0.1][k]!;
    const to = Math.atan2(dy + (o.vy - me.vy * 0.3) * t, dx + (o.vx - me.vx * 0.3) * t) + wild;
    const free = !orbitHidden(me, o);
    if (!me.seek && c2 < 0.05 + smart * 0.2) b |= LIVE_BTN.bolt;
    if (!free) {
      // Round it, the way it is flying already.
      const side = rx * me.vy - ry * me.vx > 0 ? 1 : -1;
      const out = d < 42 ? 0.7 : -0.25;
      return { x: clamp((-ry * side + rx * out) / d, -1, 1), y: clamp((rx * side + ry * out) / d, -1, 1), b }; // prettier-ignore
    }
    const aim = Math.abs(Math.atan2(Math.sin(to - me.a), Math.cos(to - me.a)));
    if (aim < 0.26 && far < 60 + k * 16 && c < 0.35 + smart * 0.6) b |= LIVE_BTN.punch;
    // Close enough: only turn, with a touch of the motor.
    const push = far > 62 || aim > 0.3 ? 0.9 : 0.3;
    return { x: Math.cos(to) * push, y: Math.sin(to) * push, b };
  },
  spots: (s) => s.p,
  pad: (s, i) => {
    const r = s.p[i]!;
    return { x: r.burn ? Math.cos(r.a) * 0.8 : 0, y: r.burn ? Math.sin(r.a) * 0.8 : 0, b: 0 };
  },
  reason: roundsReason,
};
