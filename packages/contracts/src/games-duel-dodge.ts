/**
 * Dodge Storm: three balls, two halves. Throw, step aside, or catch: a caught ball costs the one who
 * threw it. Three hearts a round. Seen from above, y down.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js'; // prettier-ignore
import { EVERY, REST, better, duelStart, endRound, gate, less, roundsReason, stick, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const DODGE = {
  w: 184,
  h: 104,
  r: 6.5,
  ball: 3.6,
  hp: 3,
  v: 80,
  toWin: 2,
  rounds: 3,
  time: sec(45),
  /** Steps a catch is open, and until the next one. */
  grab: 17,
  grabCool: 52,
  dashCool: 95,
  /** Steps to full power. */
  full: 42,
  /** Nobody may keep a ball longer. */
  keep: sec(5),
} as const;
export interface Dodger {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  /** Which ball they hold, -1 = none, and for how long. */
  has: number;
  kept: number;
  /** Steps the throw is drawn. */
  pull: number;
  grab: number;
  grabCool: number;
  dash: number;
  dashCool: number;
  safe: number;
  thrown: number;
}
export interface DodgeBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Who threw it, while it still counts; -1 = it only rolls. */
  by: number;
  /** Steps on one side. */
  rest: number;
}
export interface DodgeState extends DuelState {
  p: Dodger[];
  b: DodgeBall[];
}
const one = (i: number): Dodger => ({
  x: i ? DODGE.w - 26 : 26,
  y: DODGE.h / 2,
  vx: 0,
  vy: 0,
  hp: DODGE.hp,
  has: -1,
  kept: 0,
  pull: 0,
  grab: 0,
  grabCool: 0,
  dash: 0,
  dashCool: 0,
  safe: 0,
  thrown: 99,
});
const balls = (): DodgeBall[] =>
  [20, DODGE.h / 2, DODGE.h - 20].map((y, i) => ({
    x: DODGE.w / 2,
    y,
    // The outer two roll to one side each, the middle one is for the quicker.
    vx: [-34, 0, 34][i]!,
    vy: 0,
    by: -1,
    rest: 0,
  }));
export const dodgestorm: DuelRules<DodgeState> = {
  create: (score) => ({ ...duelStart(score, DODGE.time), p: [one(0), one(1)], b: balls() }),
  step(s, pads) {
    const rounds = {
      ...DODGE,
      fresh: () => {
        s.p = [one(0), one(1)];
        s.b = balls();
      },
    };
    if (!gate(s, rounds)) return;
    const mid = DODGE.w / 2;
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      const o = s.p[1 - i]!;
      const dir = i ? -1 : 1;
      r.grab = less(r.grab);
      r.grabCool = less(r.grabCool);
      r.dash = less(r.dash);
      r.dashCool = less(r.dashCool);
      r.safe = less(r.safe);
      r.thrown = Math.min(99, r.thrown + 1);
      const m = stick(p);
      if (p.hit & LIVE_BTN.bolt && !r.dashCool) {
        r.dash = 11;
        r.dashCool = DODGE.dashCool;
        const still = Math.hypot(m.x, m.y) < 0.2;
        r.vx = (still ? 0 : m.x) * 235;
        r.vy = (still ? (r.y > DODGE.h / 2 ? -1 : 1) : m.y) * 235;
        fx(s, 'dash', r.x, r.y);
      }
      if (!r.dash) {
        const v = DODGE.v * (r.pull ? 0.6 : 1);
        r.vx += (m.x * v - r.vx) * 0.24;
        r.vy += (m.y * v - r.vy) * 0.24;
      }
      r.x = clamp(r.x + r.vx / LIVE_HZ, i ? mid + DODGE.r + 2 : DODGE.r, i ? DODGE.w - DODGE.r : mid - DODGE.r - 2); // prettier-ignore
      r.y = clamp(r.y + r.vy / LIVE_HZ, DODGE.r, DODGE.h - DODGE.r);
      if (p.hit & LIVE_BTN.guard && !r.grabCool && r.has < 0) {
        r.grab = DODGE.grab;
        r.grabCool = DODGE.grabCool;
        fx(s, 'swish', r.x, r.y);
      }
      if (r.has < 0) {
        r.pull = 0;
        r.kept = 0;
        const k = s.b.findIndex((q, n) => q.by < 0 && !s.p.some((x) => x.has === n) && Math.hypot(q.x - r.x, q.y - r.y) < DODGE.r + DODGE.ball + 2); // prettier-ignore
        if (k >= 0) {
          r.has = k;
          fx(s, 'orb', r.x, r.y);
        }
        return;
      }
      const q = s.b[r.has]!;
      r.kept += 1;
      const late = r.kept > DODGE.keep;
      if (p.b & LIVE_BTN.punch && !late) {
        r.pull = Math.min(DODGE.full, r.pull + 1);
      } else if (r.pull || late) {
        const v = 128 + (r.pull / DODGE.full) * 122;
        // Towards the other one; the stick bends it up or down.
        const a = Math.atan2(o.y - r.y, (o.x - r.x) * dir) + m.y * 0.32;
        Object.assign(q, { x: r.x + dir * 9, y: r.y, vx: Math.cos(a) * v * dir, vy: Math.sin(a) * v, by: i, rest: 0 }); // prettier-ignore
        r.has = -1;
        r.pull = 0;
        r.thrown = 0;
        fx(s, 'throw', q.x, q.y);
        return;
      }
      q.x = r.x + dir * 8;
      q.y = r.y + 2;
      q.vx = q.vy = 0;
      q.rest = 0;
    });
    s.b.forEach((q, n) => {
      if (s.p.some((r) => r.has === n)) return;
      q.x += q.vx / LIVE_HZ;
      q.y += q.vy / LIVE_HZ;
      const slow = q.by < 0 ? 0.972 : 0.9985;
      q.vx *= slow;
      q.vy *= slow;
      for (const [ax, v, end] of [['x', 'vx', DODGE.w], ['y', 'vy', DODGE.h]] as const)
        if (q[ax] < DODGE.ball || q[ax] > end - DODGE.ball) {
          q[ax] = clamp(q[ax], DODGE.ball, end - DODGE.ball);
          q[v] *= -0.62;
          if (Math.abs(q[v]) > 20) fx(s, 'wall', q.x, q.y);
          // Off the side it may still hit; off the back it only rolls.
          if (ax === 'x') q.by = -1;
        } // prettier-ignore
      if (q.by >= 0) {
        const i = 1 - q.by;
        const r = s.p[i]!;
        if (Math.hypot(r.x - q.x, r.y - q.y) < DODGE.r + DODGE.ball && !r.dash && !r.safe) {
          if (r.grab && r.has < 0) {
            const t = s.p[q.by]!;
            if (!t.safe) t.hp = Math.max(0, t.hp - 1);
            t.safe = 60;
            r.has = n;
            r.kept = 0;
            r.grab = 0;
            fx(s, 'catch', r.x, r.y);
          } else {
            r.hp = Math.max(0, r.hp - 1);
            r.safe = 62;
            q.vx *= -0.3;
            q.vy = (chance(s.t, n) - 0.5) * 70;
            fx(s, 'punch', r.x, r.y);
          }
          q.by = -1;
        }
        return;
      }
      // Lying where nobody fetches it: over to the other side.
      q.rest += 1;
      if (q.rest > sec(6)) {
        // In the very middle it is there for both.
        q.vx = Math.abs(q.x - mid) < 1 ? 0 : q.x < mid ? 92 : -92;
        q.vy = 0;
        q.rest = 0;
      }
    });
    const [a, b] = s.p as [Dodger, Dodger];
    const ko = !a.hp || !b.hp;
    if (!ko && s.left > 0) return;
    if (ko) fx(s, 'ko', a.hp ? b.x : a.x, a.hp ? b.y : a.y);
    endRound(s, better(a.hp, b.hp));
  },
  bot(s, seat, k, prev) {
    const quick = Math.max(3, EVERY[k]! - 6);
    const me = s.p[seat]!;
    // A drawn throw is let go at its own moment.
    if (s.t % quick) return { ...prev, b: prev.b & LIVE_BTN.punch };
    if (s.phase !== 'play') return REST;
    const o = s.p[1 - seat]!;
    const c = chance(s.t, seat + 15);
    const c2 = chance(s.t, seat + 37);
    const smart = 0.1 + k * 0.17;
    const mid = DODGE.w / 2;
    const q = s.b.find((x) => {
      if (x.by !== 1 - seat) return false;
      const v = Math.hypot(x.vx, x.vy) || 1;
      const dx = me.x - x.x;
      const dy = me.y - x.y;
      const on = (dx * x.vx + dy * x.vy) / v;
      return on > 0 && Math.abs(dx * x.vy - dy * x.vx) / v < DODGE.r + DODGE.ball + 3;
    });
    if (q) {
      const d = Math.hypot(q.x - me.x, q.y - me.y);
      const time = d / (Math.hypot(q.vx, q.vy) || 1);
      const held = me.pull ? LIVE_BTN.punch : 0;
      if (k > 1 && me.has < 0 && !me.grabCool && time < 0.24 && c < smart * 0.62) return { x: 0, y: 0, b: LIVE_BTN.guard }; // prettier-ignore
      if (c < smart + 0.1) {
        const w = (me.x - q.x) * -q.vy + (me.y - q.y) * q.vx > 0 ? 1 : -1;
        const edge = me.y < 16 ? 1 : me.y > DODGE.h - 16 ? -1 : 0;
        const up = edge || Math.sign(q.vx * w) || 1;
        return { x: 0, y: up, b: held | (k > 2 && time < 0.3 && !me.dashCool ? LIVE_BTN.bolt : 0) };
      }
    }
    if (me.has >= 0) {
      const want = 8 + c2 * 34;
      const ready = me.pull > want && (!o.grab || k < 3) && !o.safe;
      // Good ones throw where they run to.
      const lead = clamp((o.vy / DODGE.v) * (k > 1 ? 1 : 0) + (c - 0.5) * (1.6 - k * 0.3), -1, 1);
      if (ready || me.pull >= DODGE.full) return { x: 0, y: lead, b: 0 };
      const y = clamp((o.y + Math.sin(s.t / 25) * 24 - me.y) / 14, -1, 1);
      const front = seat ? mid + 34 : mid - 34;
      return { x: clamp((front - me.x) / 14, -1, 1), y, b: LIVE_BTN.punch };
    }
    const free = s.b
      .filter((x, n) => x.by < 0 && !s.p.some((r) => r.has === n) && (seat ? x.x > mid : x.x < mid))
      .sort((x, y) => Math.hypot(x.x - me.x, x.y - me.y) - Math.hypot(y.x - me.x, y.y - me.y))[0];
    if (free && c < 0.45 + smart) {
      const dx = free.x - me.x;
      const dy = free.y - me.y;
      const d = Math.hypot(dx, dy) || 1;
      return { x: dx / d, y: dy / d, b: 0 };
    }
    // Nothing to fetch: far back and never still.
    const home = seat ? DODGE.w - 24 : 24;
    return { x: clamp((home - me.x) / 16, -1, 1), y: Math.sin(s.t / 21 + seat) * 0.9, b: 0 };
  },
  spots: (s) => s.p.concat(s.b as never),
  pad: (s, i) => {
    const r = s.p[i]!;
    return {
      x: r.dash ? 0 : clamp(r.vx / DODGE.v, -1, 1),
      y: r.dash ? 0 : clamp(r.vy / DODGE.v, -1, 1),
      b: r.pull ? LIVE_BTN.punch : 0,
    };
  },
  reason: roundsReason,
};
