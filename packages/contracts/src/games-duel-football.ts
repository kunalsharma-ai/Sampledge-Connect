/**
 * Head Football: two big heads, one ball, two goals. Kick, head it, and fire the power shot when it
 * is full. First to five, or more when the time is up. Side view, y up.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js';
import { EVERY, REST, apart, better, drop, duelStart, endRound, gate, less, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const FOOT = {
  w: 200,
  h: 112,
  /** Each goal: how deep and how high. */
  goal: 17,
  bar: 43,
  ball: 5,
  /** The head: how high over the feet, and how big. */
  head: 17,
  r: 9.5,
  v: 74,
  save: 96,
  jump: 128,
  g: 330,
  ballG: 190,
  toWin: 5,
  time: sec(90),
  gold: sec(30),
  kick: 13,
  kickCool: 24,
  /** What the power shot needs. */
  full: 100,
  pause: sec(1.7),
  /** The most a body gives the ball towards its own goal. */
  nudge: 26,
  heel: 14,
} as const;
export interface Footballer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Steps the leg is up, and until the next kick. */
  kick: number;
  cool: number;
  power: number;
  /** The next touch is the power shot. */
  hot: number;
  stun: number;
}
export interface FootballState extends DuelState {
  gold: boolean;
  p: Footballer[];
  b: { x: number; y: number; vx: number; vy: number };
  /** Whose power shot is in the air, -1 = nobody's, and how long it burns. */
  fire: number;
  burn: number;
  /** Steps until they start again after a goal. */
  rest: number;
  /** Who gets the ball. */
  to: number;
}
const one = (i: number, power = 0): Footballer => ({ x: i ? 148 : 52, y: 0, vx: 0, vy: 0, kick: 0, cool: 0, power, hot: 0, stun: 0 }); // prettier-ignore
const serve = (to: number) => ({ x: FOOT.w / 2, y: 74, vx: to < 0 ? 0 : to ? 22 : -22, vy: 20 });

export const headfootball: DuelRules<FootballState> = {
  create: (score, left) => ({
    ...duelStart(score, left ?? FOOT.time),
    round: 1,
    gold: false,
    p: [one(0), one(1)],
    b: serve(-1),
    fire: -1,
    burn: 0,
    rest: 0,
    to: -1,
  }),
  step(s, pads) {
    if (!gate(s, null)) return;
    const b = s.b;
    if (s.rest) {
      // Between a goal and the kick-off the clock stands still.
      s.left += 1;
      s.rest -= 1;
      drop(b, FOOT.ballG);
      b.x = clamp(b.x + b.vx / LIVE_HZ, 3, FOOT.w - 3);
      b.vx *= 0.96;
      for (const r of s.p) drop(r, FOOT.g);
      if (s.rest) return;
      if (s.gold || Math.max(...s.score) >= FOOT.toWin) return endRound(s, better(s.score[0]!, s.score[1]!), false); // prettier-ignore
      s.p = s.p.map((r, i) => one(i, r.power));
      s.b = serve(s.to);
      s.fire = -1;
      return;
    }
    s.burn = less(s.burn);
    if (!s.burn) s.fire = -1;
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      r.kick = less(r.kick);
      r.cool = less(r.cool);
      r.hot = less(r.hot);
      r.stun = less(r.stun);
      r.power = Math.min(FOOT.full, r.power + 0.13);
      const x = r.stun ? 0 : clamp(p.x, -1, 1);
      // Back to the own goal, behind the ball, they run faster: it can still be saved.
      const save = x * (i ? -1 : 1) < 0 && (b.x - r.x) * (i ? -1 : 1) < -6;
      r.vx += (x * (save ? FOOT.save : FOOT.v) - r.vx) * (r.y > 0 ? 0.09 : 0.24);
      r.x = clamp(r.x + r.vx / LIVE_HZ, 8, FOOT.w - 8);
      if (p.hit & LIVE_BTN.jump && r.y <= 0 && !r.stun) {
        r.vy = FOOT.jump;
        fx(s, 'jump', r.x, 0);
      }
      drop(r, FOOT.g);
      if (p.hit & LIVE_BTN.punch && !r.cool && !r.stun) {
        r.kick = FOOT.kick;
        r.cool = FOOT.kickCool;
        fx(s, 'swish', r.x, r.y + 5);
      }
      if (p.hit & LIVE_BTN.bolt && r.power >= FOOT.full && !r.stun) {
        r.power = 0;
        r.hot = sec(3);
        fx(s, 'fire', r.x, r.y + 12);
      }
    });
    const [a, z] = s.p as [Footballer, Footballer];
    if (Math.abs(a.y - z.y) < 20) apart(a, z, 15, 8, FOOT.w - 8);
    b.vy -= (s.burn ? 40 : FOOT.ballG) / LIVE_HZ;
    b.vx *= 0.997;
    b.x += b.vx / LIVE_HZ;
    b.y += b.vy / LIVE_HZ;
    if (b.y < FOOT.ball) {
      b.y = FOOT.ball;
      if (Math.abs(b.vy) > 30) fx(s, 'wall', b.x, 0);
      b.vy = Math.abs(b.vy) * 0.68;
      b.vx *= 0.985;
    }
    if (b.y > FOOT.h - FOOT.ball) {
      b.y = FOOT.h - FOOT.ball;
      b.vy = -Math.abs(b.vy) * 0.7;
    }
    // Over the goal is a wall; its roof slopes back to the field.
    const side = b.x < FOOT.w / 2 ? 1 : -1;
    const deep = side > 0 ? b.x : FOOT.w - b.x;
    if (b.y > FOOT.bar) {
      if (deep < FOOT.goal && b.y < FOOT.bar + FOOT.ball && b.vy < 0) {
        b.y = FOOT.bar + FOOT.ball;
        b.vy = Math.abs(b.vy) * 0.5 + 14;
        b.vx = side * Math.max(34, Math.abs(b.vx) * 0.6);
        fx(s, 'block', b.x, b.y);
      }
      if (deep < FOOT.ball) {
        b.x = side > 0 ? FOOT.ball : FOOT.w - FOOT.ball;
        b.vx = side * Math.abs(b.vx) * 0.42;
        fx(s, 'wall', b.x, b.y);
      }
    } else if (deep < FOOT.goal && b.y > FOOT.bar - FOOT.ball && b.vy > 0) b.vy *= -0.5;
    s.p.forEach((r, i) => {
      const dir = i ? -1 : 1;
      const mine = s.fire === i && s.burn > 0;
      // The foot: in front, low; the heel gets a ball that is just behind.
      const fx0 = (b.x - r.x) * dir;
      const low = b.y - r.y;
      if (r.kick > 3 && fx0 > -FOOT.heel && fx0 < 19 && low > -4 && low < 19 && !mine) {
        const hot = r.hot > 0;
        const up = clamp(low / 17, 0, 1);
        // From the heel it comes round to the front, not into the own back.
        if (fx0 < 12) b.x = r.x + dir * 12;
        b.vx = dir * (hot ? 262 : 142 + Math.abs(r.vx) * 0.35);
        b.vy = hot ? 34 : 62 + up * 62;
        r.kick = 3;
        r.power = Math.min(FOOT.full, r.power + 4);
        s.fire = hot ? i : -1;
        s.burn = hot ? 52 : 0;
        r.hot = 0;
        fx(s, hot ? 'boom' : 'punch', b.x, b.y);
        return;
      }
      // Head and body push the ball off.
      for (const [h, size, back] of [
        [FOOT.head, FOOT.r, 0.7],
        [6, 5.6, 0.55],
      ] as const) {
        const dx = b.x - r.x;
        const dy = b.y - (r.y + h);
        const d = Math.hypot(dx, dy) || 0.01;
        const room = size + FOOT.ball;
        if (d >= room || mine) continue;
        const nx = dx / d;
        const ny = dy / d;
        if (s.burn && s.fire === 1 - i) {
          // Nobody stands in the way of that one for free.
          r.stun = 48;
          r.vx = Math.sign(b.vx) * 105;
          r.vy = 55;
          r.y = Math.max(r.y, 0.1);
          b.vx *= 0.42;
          b.vy = 80;
          s.burn = 0;
          s.fire = -1;
          fx(s, 'smash', b.x, b.y);
          return;
        }
        b.x = r.x + nx * room;
        b.y = Math.max(FOOT.ball, r.y + h + ny * room);
        const rel = (b.vx - r.vx) * nx + (b.vy - r.vy) * ny;
        if (rel >= 0) continue;
        const was = b.vx;
        b.vx -= (1 + back) * rel * nx;
        b.vy -= (1 + back) * rel * ny;
        // Running back into the ball only nudges it: nobody shoots at their own goal by accident.
        if (b.vx * dir < 0 && nx * dir < 0) b.vx = -dir * Math.min(Math.abs(b.vx), Math.max(-was * dir, FOOT.nudge)); // prettier-ignore
        if (h === FOOT.head) b.vy += r.vy > 20 ? 26 : 12;
        if (rel < -30) fx(s, 'hit', b.x, b.y);
      }
    });
    const v = Math.hypot(b.vx, b.vy);
    if (v > 270) {
      b.vx *= 270 / v;
      b.vy *= 270 / v;
    }
    b.x = clamp(b.x, FOOT.ball - 2, FOOT.w - FOOT.ball + 2);
    // Squeezed on the ground between the two: up it goes.
    if (b.y < 9 && Math.abs(a.x - z.x) < 27 && Math.abs(b.x - (a.x + z.x) / 2) < 5 && v < 60) b.vy = 118; // prettier-ignore
    if (b.y < FOOT.bar - 1 && (b.x < FOOT.goal - 6 || b.x > FOOT.w - FOOT.goal + 6)) {
      const won = b.x < FOOT.w / 2 ? 1 : 0;
      s.score[won]! += 1;
      s.last = won;
      s.to = 1 - won;
      s.rest = FOOT.pause;
      s.fire = -1;
      s.burn = 0;
      b.vx *= 0.3;
      fx(s, 'goal', b.x, b.y);
      return;
    }
    if (s.left > 0) return;
    if (s.gold || s.score[0] !== s.score[1])
      return endRound(s, better(s.score[0]!, s.score[1]!), false);
    s.gold = true;
    s.left = FOOT.gold;
    fx(s, 'go', 0, 0);
  },
  bot(s, seat, k, prev) {
    if (s.t % Math.max(3, EVERY[k]! - 3)) return { ...prev, b: 0 };
    if (s.phase !== 'play' || s.rest) return REST;
    const dir = seat ? -1 : 1;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    const c = chance(s.t, seat + 19);
    const smart = 0.1 + k * 0.17;
    const q = s.b;
    // Everything as if this one played from left to right.
    const flip = (x: number) => (seat ? FOOT.w - x : x);
    const mx = flip(me.x);
    const bx = flip(q.x);
    const bv = q.vx * dir;
    /** Where the ball will be low again. */
    const h = Math.max(0, q.y - 14);
    const time = (q.vy + Math.sqrt(Math.max(0, q.vy * q.vy + 2 * FOOT.ballG * h))) / FOOT.ballG;
    const land = clamp(bx + bv * Math.min(time, 0.25 + k * 0.17), 6, FOOT.w - 6);
    const wild = (chance(Math.floor(s.t / 24), seat + 7) - 0.5) * [58, 42, 30, 21, 14, 4][k]!;
    let want = land - 11 + wild;
    // Late: first behind it.
    if (bx < mx - 2) want = bx - 16;
    // The good ones stay home when the ball is far away and comes back.
    if (k > 2 && bx > 128 && bv < -8) want = Math.min(want, 78);
    // A high one comes back off the wall: they wait for it in the middle.
    if (k > 1 && bx > 140 && q.y > FOOT.bar) want = Math.min(want, 112);
    want = Math.max(want, 16);
    const x = clamp((want - mx) / 7, -1, 1) * dir;
    const front = bx - mx;
    const low = q.y - me.y;
    let b = 0;
    if (front > 1 - FOOT.heel && front < 20 + Math.max(0, -bv) * 0.05 && low < 21 && c < 0.24 + smart * 0.75) b |= LIVE_BTN.punch; // prettier-ignore
    if (me.y <= 0 && Math.abs(front) < 17 && q.y > 27 && q.y < 58 && q.vy < 45 && c < 0.12 + smart * 0.6) b |= LIVE_BTN.jump; // prettier-ignore
    // The other one stands in the way: over them.
    const gap = (o.x - me.x) * Math.sign(x);
    if (me.y <= 0 && Math.abs(x) > 0.5 && gap > 0 && gap < 19 && o.y < 8 && c < 0.1 + smart * 0.6) b |= LIVE_BTN.jump; // prettier-ignore
    if (s.burn && s.fire !== seat && c < smart * 0.7 && me.y <= 0) b |= LIVE_BTN.jump;
    if (me.power >= FOOT.full && c < 0.08 + smart * 0.4 && front > 0 && front < 45 && flip(o.x) < 175) b |= LIVE_BTN.bolt; // prettier-ignore
    // A button is let go before it is pressed again.
    return { x, y: 0, b: b & ~prev.b };
  },
  spots: (s) => [...s.p, s.b],
  pad: (s, i) => ({ x: clamp(s.p[i]!.vx / FOOT.v, -1, 1), y: 0, b: 0 }),
  reason: (s) =>
    s.won === null
      ? 'level after the golden goal time'
      : s.gold
        ? 'the golden goal'
        : Math.max(...s.score) >= FOOT.toWin
          ? `first to ${FOOT.toWin} goals`
          : 'more goals when the time was up',
};
