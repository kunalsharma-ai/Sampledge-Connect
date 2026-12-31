/**
 * Tank Arena: shells bounce off the walls twice, also back at you. Five hits a round, three
 * different grounds. Seen from above, y down.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js'; // prettier-ignore
import { EVERY, REST, better, duelStart, endRound, gate, less, roundsReason, stick, turnTo, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const TANK = {
  w: 190,
  h: 112,
  r: 6.5,
  hp: 5,
  v: 46,
  shell: 118,
  bounces: 2,
  most: 3,
  toWin: 2,
  rounds: 3,
  time: sec(45),
  mineCool: 260,
  mineR: 19,
  boostCool: 170,
} as const;
type Box = readonly [x: number, y: number, w: number, h: number];
/** Walls of each ground; every ground is the same from both sides. */
export const TANK_WALLS: readonly (readonly Box[])[] = [
  [[60, 26, 8, 26], [122, 60, 8, 26], [88, 44, 14, 24]],
  [[52, 48, 30, 8], [108, 56, 30, 8], [91, 12, 8, 24], [91, 76, 8, 24]],
  [[44, 24, 8, 22], [44, 66, 8, 22], [138, 24, 8, 22], [138, 66, 8, 22], [80, 52, 30, 8]],
]; // prettier-ignore
/** Crates that break, one hit each; the bit in `crates` says which still stand. */
export const TANK_CRATES: readonly (readonly (readonly [number, number])[])[] = [
  [[64, 78], [126, 34], [95, 20], [95, 92], [40, 56], [150, 56]],
  [[42, 24], [148, 88], [148, 24], [42, 88], [95, 56]],
  [[95, 28], [95, 84], [66, 36], [124, 76]],
]; // prettier-ignore
export const CRATE = 5;
export interface Tank {
  x: number;
  y: number;
  /** Where it points. */
  a: number;
  v: number;
  hp: number;
  cool: number;
  mine: number;
  boost: number;
  hurt: number;
}
export interface TankState extends DuelState {
  p: Tank[];
  shells: { x: number; y: number; vx: number; vy: number; n: number; by: number }[];
  mines: { x: number; y: number; at: number; by: number }[];
  crates: number;
}
export const tankGround = (round: number) => (round - 1) % TANK_WALLS.length;
const one = (i: number): Tank => ({
  x: i ? TANK.w - 18 : 18,
  y: TANK.h / 2,
  a: i ? Math.PI : 0,
  v: 0,
  hp: TANK.hp,
  cool: 20,
  mine: 60,
  boost: 60,
  hurt: 0,
});
const crate = ([x, y]: readonly [number, number]): Box => [x - CRATE, y - CRATE, CRATE * 2, CRATE * 2]; // prettier-ignore
function boxes(s: TankState): Box[] {
  const g = tankGround(s.round);
  return [...TANK_WALLS[g]!, ...TANK_CRATES[g]!.filter((_, i) => s.crates & (1 << i)).map(crate)];
}
/** Out of a box, for a circle. */
function outOf(q: { x: number; y: number }, r: number, [bx, by, bw, bh]: Box) {
  const nx = clamp(q.x, bx, bx + bw);
  const ny = clamp(q.y, by, by + bh);
  const d = Math.hypot(q.x - nx, q.y - ny);
  if (d >= r) return;
  if (d > 0.001) {
    q.x = nx + ((q.x - nx) / d) * r;
    q.y = ny + ((q.y - ny) / d) * r;
    return;
  }
  // The middle is inside: the shortest way out.
  const ways = [q.x - bx, bx + bw - q.x, q.y - by, by + bh - q.y];
  const k = ways.indexOf(Math.min(...ways));
  if (k === 0) q.x = bx - r;
  else if (k === 1) q.x = bx + bw + r;
  else if (k === 2) q.y = by - r;
  else q.y = by + bh + r;
}
const inside = (x: number, y: number, [bx, by, bw, bh]: Box) =>
  x > bx && x < bx + bw && y > by && y < by + bh;
/** Nothing solid between two places. */
function clear(all: readonly Box[], ax: number, ay: number, bx: number, by: number) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 4);
  for (let i = 1; i < n; i++) {
    const x = ax + ((bx - ax) * i) / n;
    const y = ay + ((by - ay) * i) / n;
    if (all.some((q) => inside(x, y, q))) return false;
  }
  return true;
}
const harm = (s: TankState, i: number, n: number) => {
  const t = s.p[i]!;
  t.hp = Math.max(0, t.hp - n);
  t.hurt = 40;
  fx(s, 'boom', t.x, t.y);
};
const place = (s: TankState) => {
  s.p = [one(0), one(1)];
  s.shells = [];
  s.mines = [];
  s.crates = (1 << TANK_CRATES[tankGround(s.round)]!.length) - 1;
};
export const tankarena: DuelRules<TankState> = {
  create: (score) => {
    const s: TankState = { ...duelStart(score, TANK.time), p: [], shells: [], mines: [], crates: 0 };
    place(s);
    return s;
  }, // prettier-ignore
  step(s, pads) {
    if (!gate(s, { ...TANK, fresh: () => place(s) })) return;
    const solid = boxes(s);
    s.p.forEach((t, i) => {
      const p = pads[i] ?? NO_PAD;
      const o = s.p[1 - i]!;
      t.cool = less(t.cool);
      t.mine = less(t.mine);
      t.boost = less(t.boost);
      t.hurt = less(t.hurt);
      const m = stick(p);
      const on = Math.hypot(m.x, m.y);
      if (on > 0.15) t.a = turnTo(t.a, Math.atan2(m.y, m.x), 6.4 / LIVE_HZ);
      if (p.hit & LIVE_BTN.jump && !t.boost) {
        t.boost = TANK.boostCool;
        t.v = 150;
        fx(s, 'boost', t.x, t.y);
      }
      t.v += ((on > 0.15 ? TANK.v * on : 0) - t.v) * (t.v > TANK.v ? 0.05 : 0.18);
      t.x += (Math.cos(t.a) * t.v) / LIVE_HZ;
      t.y += (Math.sin(t.a) * t.v) / LIVE_HZ;
      for (const q of solid) outOf(t, TANK.r, q);
      t.x = clamp(t.x, TANK.r, TANK.w - TANK.r);
      t.y = clamp(t.y, TANK.r, TANK.h - TANK.r);
      if (p.hit & LIVE_BTN.punch && !t.cool && s.shells.filter((q) => q.by === i).length < TANK.most) {
        t.cool = 27;
        // The gunner helps when it is nearly right.
        const want = Math.atan2(o.y - t.y, o.x - t.x);
        const off = Math.abs(Math.atan2(Math.sin(want - t.a), Math.cos(want - t.a)));
        const a = off < 0.3 && clear(solid, t.x, t.y, o.x, o.y) ? want : t.a;
        s.shells.push({ x: t.x + Math.cos(a) * 8, y: t.y + Math.sin(a) * 8, vx: Math.cos(a) * TANK.shell, vy: Math.sin(a) * TANK.shell, n: 0, by: i });
        fx(s, 'shot', t.x + Math.cos(a) * 10, t.y + Math.sin(a) * 10);
      }
      if (p.hit & LIVE_BTN.bolt && !t.mine) {
        t.mine = TANK.mineCool;
        s.mines.push({ x: t.x, y: t.y, at: 0, by: i });
        fx(s, 'jump', t.x, t.y);
      }
    }); // prettier-ignore
    const [a, b] = s.p as [Tank, Tank];
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    if (d < 2 * TANK.r) {
      const g = (2 * TANK.r - d) / 2;
      const nx = (b.x - a.x) / d;
      const ny = (b.y - a.y) / d;
      a.x -= nx * g;
      a.y -= ny * g;
      b.x += nx * g;
      b.y += ny * g;
    }
    const g = tankGround(s.round);
    s.shells = s.shells.filter((q) => {
      let hit = false;
      const flat = (ax: 'x' | 'y') => {
        const v = ax === 'x' ? 'vx' : 'vy';
        q[ax] += q[v] / LIVE_HZ;
        const end = ax === 'x' ? TANK.w : TANK.h;
        const c = TANK_CRATES[g]!.findIndex(
          (k, i) => s.crates & (1 << i) && inside(q.x, q.y, crate(k)),
        );
        if (c >= 0) {
          s.crates &= ~(1 << c);
          fx(s, 'crate', q.x, q.y);
          q.n = 99;
          return;
        }
        if (q[ax] > 0 && q[ax] < end && !TANK_WALLS[g]!.some((w) => inside(q.x, q.y, w))) return;
        q[ax] -= q[v] / LIVE_HZ;
        q[v] *= -1;
        hit = true;
      };
      flat('x');
      if (q.n < 99) flat('y');
      if (q.n >= 99) return false;
      if (hit) {
        q.n += 1;
        fx(s, 'wall', q.x, q.y);
        if (q.n > TANK.bounces) return false;
      }
      // Your own shell only after it came back from a wall.
      const who = s.p.findIndex((t, i) => (i !== q.by || q.n > 0) && !t.hurt && Math.hypot(t.x - q.x, t.y - q.y) < TANK.r + 1.5); // prettier-ignore
      if (who < 0) return true;
      harm(s, who, 1);
      return false;
    });
    s.mines = s.mines.filter((q) => {
      q.at += 1;
      if (q.at < 45) return true;
      const near = s.p.some((t) => Math.hypot(t.x - q.x, t.y - q.y) < TANK.r + 4);
      if (!near && q.at < sec(9)) return true;
      if (!near) return false;
      s.p.forEach((t, i) => Math.hypot(t.x - q.x, t.y - q.y) < TANK.mineR && harm(s, i, 2));
      return false;
    });
    const ko = !a.hp || !b.hp;
    if (!ko && s.left > 0) return;
    if (ko) fx(s, 'ko', a.hp ? b.x : a.x, a.hp ? b.y : a.y);
    s.shells = [];
    s.mines = [];
    endRound(s, better(a.hp, b.hp));
  },
  bot(s, seat, k, prev) {
    if (s.t % Math.max(3, EVERY[k]! - 5)) return { ...prev, b: 0 };
    if (s.phase !== 'play') return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    const c = chance(s.t, seat + 7);
    const smart = 0.1 + k * 0.17;
    const solid = boxes(s);
    const go = (x: number, y: number, b = 0) => {
      const d = Math.hypot(x, y) || 1;
      return { x: x / d, y: y / d, b };
    };
    // A shell on its way here: to the side.
    const q = s.shells.find((z) => {
      const dx = me.x - z.x;
      const dy = me.y - z.y;
      const on = (dx * z.vx + dy * z.vy) / TANK.shell;
      return on > 0 && on < 55 && Math.abs(dx * z.vy - dy * z.vx) / TANK.shell < TANK.r + 3 && (z.by !== seat || z.n > 0); // prettier-ignore
    });
    if (q && c < smart) {
      const w = (me.x - q.x) * -q.vy + (me.y - q.y) * q.vx > 0 ? 1 : -1;
      return go(-q.vy * w, q.vx * w, k > 3 && c < 0.12 ? LIVE_BTN.jump : 0);
    }
    const m = s.mines.find((z) => z.at > 10 && Math.hypot(z.x - me.x, z.y - me.y) < 17);
    if (m && c < smart + 0.2) return go(me.x - m.x || 1, me.y - m.y);
    const d = Math.hypot(o.x - me.x, o.y - me.y);
    const see = clear(solid, me.x, me.y, o.x, o.y);
    if (see) {
      // Where it will be, not where it is.
      const lead = k > 1 ? (d / TANK.shell) * (0.35 + k * 0.1) : 0;
      const tx = o.x + Math.cos(o.a) * o.v * lead - me.x;
      const ty = o.y + Math.sin(o.a) * o.v * lead - me.y;
      const off = Math.atan2(ty, tx) - me.a;
      const ok = Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < 0.34;
      const fire =
        ok && !me.cool && c < 0.12 + smart * 0.8 - (k > 4 && d > 90 ? 0.6 : 0) ? LIVE_BTN.punch : 0;
      if (d < 30 && !me.mine && c < smart * 0.5) return go(-tx, -ty, LIVE_BTN.bolt);
      // Good ones keep their distance: far enough to step aside.
      if (ok && k > 3 && d < 74) return go(tx * 0.2 - ty, ty * 0.2 + tx, fire);
      if (ok && d < 60 && k > 1) return go(tx + -ty * 0.7, ty + tx * 0.7, fire);
      return go(tx, ty, fire);
    }
    // Round the walls: the free direction that brings it closest.
    let best = 0;
    let bestV = Infinity;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = me.x + Math.cos(a) * 24;
      const y = me.y + Math.sin(a) * 24;
      if (x < 8 || y < 8 || x > TANK.w - 8 || y > TANK.h - 8) continue;
      if (!clear(solid, me.x, me.y, me.x + Math.cos(a) * 32, me.y + Math.sin(a) * 32)) continue;
      const v = Math.hypot(o.x - x, o.y - y) - (clear(solid, x, y, o.x, o.y) ? 45 : 0) + chance(Math.floor(s.t / 70), i + seat * 9) * 22; // prettier-ignore
      if (v < bestV) {
        bestV = v;
        best = a;
      }
    }
    return { x: Math.cos(best), y: Math.sin(best), b: 0 };
  },
  spots: (s) => s.p,
  pad: (s, i) => {
    const t = s.p[i]!;
    const v = clamp(t.v / TANK.v, 0, 1);
    return v < 0.2 ? REST : { x: Math.cos(t.a) * v, y: Math.sin(t.a) * v, b: 0 };
  },
  reason: roundsReason,
};
