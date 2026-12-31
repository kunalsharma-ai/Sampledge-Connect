/**
 * Fort Fight: two forts, two catapults and the wind. Aim, hold to draw, let go. Who hits the crown
 * four times takes the round; when the time is up, the fort that stands better. Side view, y up.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js'; // prettier-ignore
import { REST, better, duelStart, endRound, gate, less, roundsReason, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const FORT = {
  w: 260,
  block: 9,
  /** Blocks in every column, from the outside to the middle of the field. */
  tall: [3, 4, 5, 3, 2],
  crown: 2,
  hp: 2,
  crownHp: 4,
  g: 105,
  arm: 82,
  toWin: 2,
  rounds: 3,
  time: sec(50),
  cool: 48,
  wardCool: 480,
  ward: 85,
  tripleCool: 540,
  /** Steps to draw it all the way. */
  draw: 60,
} as const;
export interface Fort {
  /** Power left of every block, column by column, from the bottom up. */
  c: number[][];
  crown: number;
  /** Degrees over the ground. */
  a: number;
  /** 0 … 1 … 0 while it is drawn. */
  pull: number;
  held: number;
  cool: number;
  ward: number;
  wardCool: number;
  triple: number;
  /** The next stone is three. */
  load: boolean;
  thrown: number;
}
export interface FortState extends DuelState {
  p: Fort[];
  stones: { x: number; y: number; vx: number; vy: number; by: number }[];
  /** Pushes to the right when positive. */
  wind: number;
}
const one = (): Fort => ({
  c: FORT.tall.map((n) => Array.from({ length: n }, () => FORT.hp)),
  crown: FORT.crownHp,
  a: 45,
  pull: 0,
  held: 0,
  cool: 20,
  ward: 0,
  wardCool: 90,
  triple: 240,
  load: false,
  thrown: 99,
});
/** Middle of a column. */
export const fortX = (seat: number, col: number) => {
  const x = 14 + col * FORT.block;
  return seat ? FORT.w - x : x;
};
export const armX = (seat: number) => (seat ? FORT.w - FORT.arm : FORT.arm);
export const crownY = (f: Fort) => f.c[FORT.crown]!.length * FORT.block + 5;
const windOf = (round: number) => Math.round((chance(round, 4) - 0.5) * 26);
/** Speed of a stone for a draw. */
export const fortSpeed = (pull: number) => 62 + pull * 112;
const worth = (f: Fort) => f.crown * 6 + f.c.flat().reduce((a, b) => a + b, 0);
export const fortfight: DuelRules<FortState> = {
  create: (score) => {
    const base = duelStart(score, FORT.time);
    return { ...base, p: [one(), one()], stones: [], wind: windOf(base.round) };
  },
  step(s, pads) {
    const rounds = {
      ...FORT,
      fresh: () => {
        s.p = [one(), one()];
        s.stones = [];
        s.wind = windOf(s.round);
      },
    };
    if (!gate(s, rounds)) return;
    s.p.forEach((f, i) => {
      const p = pads[i] ?? NO_PAD;
      const dir = i ? -1 : 1;
      f.cool = less(f.cool);
      f.ward = less(f.ward);
      f.wardCool = less(f.wardCool);
      f.triple = less(f.triple);
      f.thrown = Math.min(99, f.thrown + 1);
      // Left and right turn the arm the way it looks: right lowers the left one.
      f.a = clamp(f.a - (clamp(p.x, -1, 1) * dir * 48) / LIVE_HZ, 18, 80);
      if (p.hit & LIVE_BTN.guard && !f.wardCool) {
        f.ward = FORT.ward;
        f.wardCool = FORT.wardCool;
        fx(s, 'ward', fortX(i, 2), 30);
      }
      if (p.hit & LIVE_BTN.bolt && !f.triple && !f.load) {
        f.load = true;
        fx(s, 'tag', armX(i), 12);
      }
      if (p.b & LIVE_BTN.punch && !f.cool) {
        f.held += 1;
        const k = (f.held / FORT.draw) % 2;
        f.pull = k > 1 ? 2 - k : k;
        return;
      }
      if (!f.held) return;
      const v = fortSpeed(f.pull);
      for (const turn of f.load ? [-6, 0, 6] : [0]) {
        const a = ((f.a + turn) * Math.PI) / 180;
        s.stones.push({ x: armX(i) + dir * 4, y: 14, vx: Math.cos(a) * v * dir, vy: Math.sin(a) * v, by: i }); // prettier-ignore
      }
      if (f.load) f.triple = FORT.tripleCool;
      f.load = false;
      f.held = 0;
      f.pull = 0;
      f.cool = FORT.cool;
      f.thrown = 0;
      fx(s, 'throw', armX(i), 16);
    });
    s.stones = s.stones.filter((q) => {
      q.vx += s.wind / LIVE_HZ;
      q.vy -= FORT.g / LIVE_HZ;
      q.x += q.vx / LIVE_HZ;
      q.y += q.vy / LIVE_HZ;
      if (q.x < -30 || q.x > FORT.w + 30) return false;
      const at = 1 - q.by;
      const f = s.p[at]!;
      if (f.ward && Math.hypot(q.x - fortX(at, 2), q.y - 14) < 50) {
        fx(s, 'block', q.x, q.y);
        return false;
      }
      if (f.crown && Math.hypot(q.x - fortX(at, FORT.crown), q.y - crownY(f)) < 6.5) {
        f.crown -= 1;
        fx(s, 'smash', q.x, q.y);
        return false;
      }
      const col = f.c.findIndex((_, i) => Math.abs(q.x - fortX(at, i)) <= FORT.block / 2 + 1);
      const c = f.c[col];
      if (c && q.y < c.length * FORT.block + 1.5) {
        const row = clamp(Math.floor(q.y / FORT.block), 0, c.length - 1);
        c[row]! -= 1;
        if (c[row]! <= 0) {
          // What stood on it comes down.
          c.splice(row, 1);
          fx(s, 'crate', q.x, Math.max(3, q.y));
        } else fx(s, 'wall', q.x, Math.max(3, q.y));
        return false;
      }
      if (q.y > 0) return true;
      fx(s, 'land', q.x, 0);
      return false;
    });
    const [a, b] = s.p as [Fort, Fort];
    const ko = !a.crown || !b.crown;
    if (!ko && s.left > 0) return;
    if (ko) fx(s, 'ko', fortX(a.crown ? 1 : 0, 2), crownY(a.crown ? b : a));
    s.stones = [];
    for (const f of s.p) {
      f.held = 0;
      f.pull = 0;
      f.ward = 0;
    }
    endRound(s, better(worth(a), worth(b)));
  },
  bot(s, seat, k, prev) {
    if (s.phase !== 'play') return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    const dir = seat ? -1 : 1;
    // A new plan for every stone, the same until it has flown.
    const plan = Math.floor((s.t - me.thrown) / 7) + seat * 31;
    const c = chance(plan, 3);
    const c2 = chance(plan, 9);
    const want = 40 + c * 22;
    const coming = s.stones.some(
      (q) => q.by !== seat && Math.abs(q.x - fortX(seat, 2)) < 74 && q.vy < 0,
    );
    let b = 0;
    if (coming && !me.wardCool && k > 1 && chance(Math.floor(s.t / 12), seat) < k * 0.16) b |= LIVE_BTN.guard; // prettier-ignore
    if (!me.triple && !me.load && k > 0 && !(prev.b & LIVE_BTN.bolt)) b |= LIVE_BTN.bolt;
    if (me.held === 0) {
      const off = want - me.a;
      if (Math.abs(off) > 1.2) return { x: -Math.sign(off) * dir, y: 0, b };
      if (me.cool || (c2 > 0.3 + k * 0.14 && me.thrown < 95 - k * 14)) return { x: 0, y: 0, b };
      return { x: 0, y: 0, b: b | LIVE_BTN.punch };
    }
    // Where a stone let go now would come down: at the crown, or on what stands in front.
    const ty = crownY(o);
    const tx = fortX(1 - seat, 2);
    const a = (me.a * Math.PI) / 180;
    const need = Math.abs(tx - armX(seat)) - 4;
    const wind = s.wind * dir * [0, 0.3, 0.7, 0.9, 1, 1][k]!;
    let best = 0;
    let bestV = Infinity;
    for (let i = 4; i <= 60; i++) {
      const v = fortSpeed(i / 60);
      const vx = Math.cos(a) * v;
      const vy = Math.sin(a) * v;
      // x(t) = vx t + wind t²/2 = need
      const w = wind / 2;
      const t = Math.abs(w) < 0.01 ? need / vx : (-vx + Math.sqrt(Math.max(0, vx * vx + 4 * w * need))) / (2 * w); // prettier-ignore
      const y = 14 + vy * t - (FORT.g * t * t) / 2;
      const miss = Math.abs(y - ty);
      if (t > 0 && miss < bestV) {
        bestV = miss;
        best = i / 60;
      }
    }
    const slip = (c2 - 0.5) * [0.42, 0.3, 0.19, 0.12, 0.065, 0.03][k]!;
    const go = clamp(best + slip, 0.05, 0.98);
    const next = (me.held + 1) / FORT.draw;
    return { x: 0, y: 0, b: b | (next < go && me.held < FORT.draw ? LIVE_BTN.punch : 0) };
  },
  spots: () => [],
  pad: (s, i) => ({ x: 0, y: 0, b: s.p[i]!.held ? LIVE_BTN.punch : 0 }),
  reason: roundsReason,
};
