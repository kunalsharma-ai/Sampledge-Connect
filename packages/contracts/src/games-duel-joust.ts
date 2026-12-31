/**
 * Sky Joust: riders on dragons. Who is higher when they meet wins the joust. Flap, dive, and
 * breathe fire that stops the other one's wings. First to five. Side view, y up; the sky goes round.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js'; // prettier-ignore
import { EVERY, REST, better, duelStart, endRound, gate, less, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const JOUST = {
  w: 200,
  h: 122,
  r: 8,
  floor: 12,
  toWin: 5,
  time: sec(90),
  gold: sec(20),
  flameCool: 190,
  back: 62,
} as const;
/** Clouds to stand on: x, y, half as wide. */
export const JOUST_CLOUDS = [
  [46, 46, 20],
  [154, 46, 20],
  [100, 78, 24],
] as const;
export interface Rider {
  x: number;
  y: number;
  vx: number;
  vy: number;
  f: number;
  /** Steps since the last flap, for the wings. */
  flap: number;
  flame: number;
  /** Steps the flame still burns. */
  hot: number;
  /** Wings that can't flap. */
  stun: number;
  safe: number;
  /** Out: steps until they are back. */
  gone: number;
}
export interface JoustState extends DuelState {
  gold: boolean;
  p: Rider[];
}
const one = (i: number, high = false): Rider => ({
  x: i ? 154 : 46,
  y: high ? 96 : 54,
  vx: 0,
  vy: 0,
  f: i ? -1 : 1,
  flap: 99,
  flame: 60,
  hot: 0,
  stun: 0,
  safe: high ? 70 : 0,
  gone: 0,
});
/** The short way round from a to b. */
export const joustWay = (a: number, b: number) =>
  ((((b - a + JOUST.w * 1.5) % JOUST.w) + JOUST.w) % JOUST.w) - JOUST.w / 2;
export const skyjoust: DuelRules<JoustState> = {
  create: (score, left) => ({
    ...duelStart(score, left ?? JOUST.time),
    round: 1,
    gold: false,
    p: [one(0), one(1)],
  }),
  step(s, pads) {
    if (!gate(s, null)) return;
    s.p.forEach((r, i) => {
      if (r.gone) {
        r.gone -= 1;
        r.y -= 0.9;
        if (!r.gone) s.p[i] = one(i, true);
        return;
      }
      const p = pads[i] ?? NO_PAD;
      r.flap = Math.min(99, r.flap + 1);
      r.flame = less(r.flame);
      r.hot = less(r.hot);
      r.stun = less(r.stun);
      r.safe = less(r.safe);
      const x = clamp(p.x, -1, 1);
      if (Math.abs(x) > 0.2) r.f = Math.sign(x);
      if (p.hit & LIVE_BTN.jump && !r.stun) {
        r.vy = clamp(Math.max(r.vy, 0) + 46, 0, 78);
        r.flap = 0;
        fx(s, 'flap', r.x, r.y);
      }
      if (p.hit & LIVE_BTN.punch && !r.flame && !r.stun) {
        r.flame = JOUST.flameCool;
        r.hot = 26;
        fx(s, 'fire', r.x + r.f * 14, r.y);
      }
      const dive = !!(p.b & LIVE_BTN.guard);
      r.vx = (r.vx + (x * 190) / LIVE_HZ) * 0.977;
      r.vy = Math.max(dive ? -125 : -88, r.vy - (dive ? 330 : 122) / LIVE_HZ);
      const was = r.y;
      r.x = (r.x + r.vx / LIVE_HZ + JOUST.w) % JOUST.w;
      r.y += r.vy / LIVE_HZ;
      const land = (y: number) => {
        r.y = y;
        r.vy = 0;
        r.vx *= 0.94;
      };
      if (r.y <= JOUST.floor) land(JOUST.floor);
      for (const [cx, cy, half] of JOUST_CLOUDS)
        if (!dive && Math.abs(joustWay(cx, r.x)) < half && was >= cy + 7.9 && r.y <= cy + 8) land(cy + 8); // prettier-ignore
      if (r.y > JOUST.h - 6) {
        r.y = JOUST.h - 6;
        r.vy = -20;
      }
    });
    const [a, b] = s.p as [Rider, Rider];
    if (a.gone || b.gone) return;
    s.p.forEach((r, i) => {
      const o = s.p[1 - i]!;
      if (!r.hot || o.safe || o.stun) return;
      const d = joustWay(r.x, o.x) * r.f;
      if (d > 2 && d < 48 && Math.abs(o.y - r.y) < 5 + d * 0.26) {
        o.stun = 45;
        o.vy = Math.min(o.vy, -20);
        o.vx += r.f * 50;
        fx(s, 'burn', o.x, o.y);
      }
    });
    const dx = joustWay(a.x, b.x);
    const dy = b.y - a.y;
    if (Math.hypot(dx, dy) < 2 * JOUST.r - 1 && !a.safe && !b.safe) {
      if (Math.abs(dy) < 2.6) {
        // Lance on lance.
        const dir = Math.sign(dx) || 1;
        a.vx = -dir * 85;
        b.vx = dir * 85;
        a.vy = b.vy = 34;
        a.safe = b.safe = 10;
        fx(s, 'parry', a.x + dx / 2, a.y);
      } else {
        const won = dy > 0 ? 1 : 0;
        const l = s.p[1 - won]!;
        s.score[won]! += 1;
        l.gone = JOUST.back;
        s.p[won]!.vy = 50;
        s.p[won]!.safe = 40;
        fx(s, 'ko', l.x, l.y);
        if (s.gold || s.score[won]! >= JOUST.toWin) return endRound(s, won, false);
      }
    }
    if (s.left > 0) return;
    if (s.gold || s.score[0] !== s.score[1])
      return endRound(s, better(s.score[0]!, s.score[1]!), false);
    s.gold = true;
    s.left = JOUST.gold;
    fx(s, 'go', 0, 0);
  },
  bot(s, seat, k, prev) {
    if (s.t % Math.max(4, EVERY[k]! - 5)) return { ...prev, b: 0 };
    if (s.phase !== 'play') return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    if (me.gone) return REST;
    // The wings are let go before the next flap.
    if (prev.b) return { ...prev, b: 0 };
    const c = chance(s.t, seat + 13);
    const smart = 0.1 + k * 0.17;
    const dx = joustWay(me.x, o.x + o.vx * 0.1 * Math.min(k, 3));
    const up = me.y - o.y;
    const to = Math.sign(dx) || 1;
    const flap = LIVE_BTN.jump;
    if (o.gone || o.safe > 12) return { x: 0, y: 0, b: me.y < 86 && c < 0.6 ? flap : 0 };
    // Under them and close: away, and up.
    if (up < 3 && Math.abs(dx) < 44 && c < smart + 0.1) {
      if (!me.flame && Math.sign(dx) === me.f && Math.abs(up) < 11 && c < smart * 0.5) return { x: 0, y: 0, b: LIVE_BTN.punch }; // prettier-ignore
      return { x: -to, y: 0, b: flap };
    }
    if (up > 6 && Math.abs(dx) < 13) return { x: to, y: 0, b: up > 18 && c < smart ? LIVE_BTN.guard : 0 }; // prettier-ignore
    // No race to the top of the sky: away, and wait for them lower down.
    if (o.y > JOUST.h - 36 && up < 5 && k > 0) return { x: -to, y: 0, b: me.y < 58 && c < 0.5 ? flap : 0 }; // prettier-ignore
    const want = Math.min(JOUST.h - 22, o.y + 9 + k * 2.4);
    const need = me.y + me.vy * 0.22 < want;
    return {
      x: c < 0.24 - k * 0.04 ? -to : to,
      y: 0,
      b: need && c < 0.34 + smart * 0.65 ? flap : 0,
    };
  },
  spots: (s) => s.p,
  pad: (s, i) => ({ x: clamp(s.p[i]!.vx / 80, -1, 1), y: 0, b: 0 }),
  reason: (s) =>
    s.won === null
      ? 'level after the golden joust'
      : s.gold
        ? 'the golden joust'
        : Math.max(...s.score) >= JOUST.toWin
          ? `first to ${JOUST.toWin} jousts`
          : 'more jousts won when the time was up',
};
