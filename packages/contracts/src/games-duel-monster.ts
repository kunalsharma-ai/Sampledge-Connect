/**
 * Monster Mash: two giants in a toy town. Knock houses down for rage, throw them, and with full
 * rage breathe the great beam. Side view, y up.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js'; // prettier-ignore
import { BTN_MORE, EVERY, REST, apart, better, drop, duelStart, endRound, gate, less, roundsReason, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const MON = {
  w: 260,
  body: 13,
  hp: 100,
  rage: 100,
  v: 58,
  reach: 36,
  toWin: 2,
  rounds: 3,
  time: sec(48),
  house: 3,
  /** Middle of every house. */
  houses: [22, 60, 98, 130, 162, 200, 238],
} as const;
export type MonAct = 'idle' | 'claw' | 'lift' | 'throw' | 'stomp' | 'beam' | 'hurt' | 'down';
export const MON_LASTS: Record<MonAct, number> = { idle: 0, claw: 26, lift: 22, throw: 22, stomp: 36, beam: 64, hurt: 16, down: 52 }; // prettier-ignore
export interface Monster {
  x: number;
  y: number;
  vx: number;
  vy: number;
  f: number;
  hp: number;
  rage: number;
  act: MonAct;
  at: number;
  used: boolean;
  guard: boolean;
  /** Carries a house. */
  has: boolean;
  cool: number;
  safe: number;
  combo: number;
}
export interface MonState extends DuelState {
  p: Monster[];
  /** What is left of every house, 0 … 3. */
  h: number[];
  rocks: { x: number; y: number; vx: number; vy: number; by: number }[];
  /** The shock that runs along the street: place, way, steps left. */
  waves: { x: number; v: number; at: number; by: number }[];
}
const one = (i: number): Monster => ({
  x: i ? 182 : 78,
  y: 0,
  vx: 0,
  vy: 0,
  f: i ? -1 : 1,
  hp: MON.hp,
  rage: 0,
  act: 'idle',
  at: 0,
  used: false,
  guard: false,
  has: false,
  cool: 0,
  safe: 0,
  combo: 0,
});
const act = (r: Monster, a: MonAct) => {
  r.act = a;
  r.at = 0;
  r.used = false;
  r.guard = false;
};
const move = (r: Monster) => {
  r.x = clamp(r.x + r.vx / LIVE_HZ, MON.body, MON.w - MON.body);
  drop(r, 330);
};
function hit(s: MonState, i: number, dmg: number, push: number, dir: number, floor: boolean) {
  const r = s.p[i]!;
  const by = s.p[1 - i]!;
  if (r.guard && r.f === -dir) {
    r.hp = Math.max(1, r.hp - dmg * 0.22);
    r.vx = dir * push * 0.6;
    r.rage = Math.min(MON.rage, r.rage + 4);
    fx(s, 'block', r.x + r.f * MON.body, r.y + 26);
    return;
  }
  r.hp = Math.max(0, r.hp - dmg);
  r.has = false;
  r.rage = Math.min(MON.rage, r.rage + dmg * 0.6);
  by.rage = Math.min(MON.rage, by.rage + dmg * 0.5);
  act(r, floor || !r.hp ? 'down' : 'hurt');
  if (r.act === 'down') {
    r.safe = MON_LASTS.down + 24;
    r.vy = 70;
  }
  r.vx = dir * push;
  fx(s, floor ? 'smash' : 'punch', r.x - dir * MON.body, r.y + 28);
}
/** The nearest standing house within arm's reach, or -1. */
export const houseNear = (s: MonState, x: number, f: number, far = 25) => {
  let best = -1;
  let d = far;
  s.h.forEach((n, i) => {
    const off = (MON.houses[i]! - x) * f;
    if (n && off > -9 && Math.abs(off) < d) {
      d = Math.abs(off);
      best = i;
    }
  });
  return best;
};
export const monstermash: DuelRules<MonState> = {
  create: (score) => ({
    ...duelStart(score, MON.time),
    p: [one(0), one(1)],
    h: MON.houses.map(() => MON.house),
    rocks: [],
    waves: [],
  }),
  step(s, pads) {
    const rounds = {
      ...MON,
      fresh: () => {
        s.p = [one(0), one(1)];
        s.h = MON.houses.map(() => MON.house);
        s.rocks = [];
        s.waves = [];
      },
    };
    const settle = () =>
      s.p.forEach((r) => {
        r.at += 1;
        r.vx *= 0.9;
        move(r);
      });
    if (!gate(s, rounds, settle)) return;
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      const o = s.p[1 - i]!;
      r.at += 1;
      r.cool = less(r.cool);
      r.safe = less(r.safe);
      if (r.act !== 'idle' && r.at >= MON_LASTS[r.act]) {
        if (r.act === 'lift') r.has = true;
        act(r, 'idle');
      }
      const free = r.act === 'idle' && r.y <= 0;
      if (free) r.f = o.x >= r.x ? 1 : -1;
      r.guard = !!(p.b & LIVE_BTN.guard) && free && !r.has;
      if (free && !r.guard) {
        if (p.hit & BTN_MORE && r.rage >= MON.rage) {
          r.rage = 0;
          r.has = false;
          act(r, 'beam');
          fx(s, 'roar', r.x, 40);
        } else if (p.hit & LIVE_BTN.punch && !r.has) act(r, 'claw');
        else if (p.hit & (LIVE_BTN.bolt | (r.has ? LIVE_BTN.punch : 0))) {
          if (r.has) act(r, 'throw');
          else {
            // Behind counts as well: they turn to it.
            const h = houseNear(s, r.x, 1, 27);
            if (h >= 0) {
              s.h[h] = 0;
              act(r, 'lift');
              fx(s, 'crate', MON.houses[h]!, 14);
            }
          }
        } else if (p.hit & LIVE_BTN.jump && !r.cool && !r.has) {
          act(r, 'stomp');
          r.cool = 120;
        }
      }
      const walk = clamp(p.x, -1, 1);
      if (r.act === 'idle' && !r.guard) r.vx = walk * MON.v * (r.has ? 0.7 : 1);
      else if (r.act === 'claw') r.vx = r.at < 10 ? r.f * 46 : 0;
      else r.vx *= 0.86;
      if (r.act === 'throw' && r.at === 8) {
        r.has = false;
        const d = Math.abs(o.x - r.x);
        s.rocks.push({ x: r.x + r.f * 8, y: 46, vx: r.f * clamp(d * 1.5, 90, 190), vy: 24, by: i });
        fx(s, 'throw', r.x, 46);
      }
      if (r.act === 'stomp' && r.at === 18) {
        for (const v of [1, -1]) s.waves.push({ x: r.x + v * 12, v: v * 118, at: 46, by: i });
        fx(s, 'boom', r.x, 1);
      }
      move(r);
    });
    const [a, b] = s.p as [Monster, Monster];
    if (a.act !== 'down' && b.act !== 'down') apart(a, b, 2 * MON.body, MON.body, MON.w - MON.body);
    const lands = s.p.map((r, i) => {
      const o = s.p[1 - i]!;
      const ahead = (o.x - r.x) * r.f;
      return r.act === 'claw' && !r.used && r.at >= 8 && r.at <= 12 && !o.safe && ahead > -4 && ahead < MON.reach; // prettier-ignore
    });
    s.p.forEach((r, i) => {
      if (r.act === 'claw' && r.at === 9) {
        // Claws take houses along.
        const h = houseNear(s, r.x + r.f * 14, 1, 20);
        if (h >= 0) {
          s.h[h]! -= 1;
          r.rage = Math.min(MON.rage, r.rage + 8);
          fx(s, 'crate', MON.houses[h]!, 8 + s.h[h]! * 9);
        }
      }
      if (r.act === 'beam' && r.at > 18 && r.at < 58) {
        const o = s.p[1 - i]!;
        if ((o.x - r.x) * r.f > 0 && o.act !== 'down') {
          const soft = o.guard ? 0.4 : 1;
          o.hp = Math.max(o.guard ? 1 : 0, o.hp - 0.78 * soft);
          o.vx = r.f * 48;
          if (o.act === 'idle' && !o.guard) act(o, 'hurt');
          if (r.at % 8 === 0) fx(s, 'burn', o.x, 30);
          if (r.at === 57 && !o.guard) hit(s, 1 - i, 4, 120, r.f, true);
        }
        s.h.forEach((n, h) => {
          if (n && r.at % 14 === 0 && (MON.houses[h]! - r.x) * r.f > 10) {
            s.h[h]! -= 1;
            fx(s, 'crate', MON.houses[h]!, 16);
          }
        });
      }
    });
    const facing = [a.f, b.f];
    lands.forEach((yes, i) => {
      if (!yes) return;
      const r = s.p[i]!;
      r.used = true;
      r.combo = (r.combo + 1) % 3;
      hit(s, 1 - i, r.combo ? 7 : 12, r.combo ? 60 : 160, facing[i]!, !r.combo);
    });
    s.rocks = s.rocks.filter((q) => {
      q.vy -= 120 / LIVE_HZ;
      q.x += q.vx / LIVE_HZ;
      q.y += q.vy / LIVE_HZ;
      const o = s.p[1 - q.by]!;
      if (!o.safe && Math.abs(o.x - q.x) < MON.body + 5 && q.y < o.y + 52 && q.y > o.y) {
        fx(s, 'boom', q.x, q.y);
        hit(s, 1 - q.by, 16, 150, Math.sign(q.vx), true);
        return false;
      }
      if (q.y > 3 && q.x > -10 && q.x < MON.w + 10) return true;
      fx(s, 'crate', clamp(q.x, 0, MON.w), 4);
      return false;
    });
    s.waves = s.waves.filter((q) => {
      q.x += q.v / LIVE_HZ;
      q.at -= 1;
      const o = s.p[1 - q.by]!;
      if (!o.safe && o.y < 4 && Math.abs(o.x - q.x) < 8) {
        hit(s, 1 - q.by, 9, 70, Math.sign(q.v), false);
        return false;
      }
      return q.at > 0;
    });
    const ko = a.hp <= 0 || b.hp <= 0;
    if (!ko && s.left > 0) return;
    if (ko) fx(s, 'ko', a.hp <= 0 ? a.x : b.x, 28);
    s.rocks = [];
    s.waves = [];
    for (const r of s.p) {
      r.guard = false;
      if (r.act === 'beam') act(r, 'idle');
    }
    endRound(s, better(Math.round(a.hp), Math.round(b.hp)));
  },
  bot(s, seat, k, prev) {
    if (s.t % EVERY[k]!) return { ...prev, b: prev.b & LIVE_BTN.guard };
    if (s.phase !== 'play') return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    const d = Math.abs(o.x - me.x);
    const to = Math.sign(o.x - me.x) || 1;
    const c = chance(s.t, seat + 9);
    const c2 = chance(s.t, seat + 41);
    const smart = 0.12 + k * 0.17;
    if (o.act === 'beam' && c < smart + 0.1) return { x: 0, y: 0, b: LIVE_BTN.guard };
    const rock = s.rocks.some((q) => q.by !== seat && Math.abs(q.x - me.x) < 70);
    const wave = s.waves.some((q) => q.by !== seat && Math.abs(q.x - me.x) < 34);
    if (!me.has && (rock || wave || (o.act === 'claw' && d < 40)) && c < smart) return { x: 0, y: 0, b: LIVE_BTN.guard }; // prettier-ignore
    if (me.rage >= MON.rage && !o.safe && c < 0.25 + smart) return { x: 0, y: 0, b: BTN_MORE };
    if (me.has) return { x: d > 130 ? to : 0, y: 0, b: !o.safe && c < 0.3 + smart * 0.7 ? LIVE_BTN.bolt : 0 }; // prettier-ignore
    if (o.safe) {
      // Time for a house.
      const h = houseNear(s, me.x, 1, 27);
      if (h >= 0 && c < smart) return { x: 0, y: 0, b: c2 < 0.5 ? LIVE_BTN.bolt : LIVE_BTN.punch };
      return { x: d < 50 ? -to : 0, y: 0, b: 0 };
    }
    if (d < MON.reach - 2) return { x: to, y: 0, b: c < 0.25 + smart * 0.75 ? LIVE_BTN.punch : 0 };
    if (d > 60 && c2 < smart * 0.5 && houseNear(s, me.x, 1, 27) >= 0) return { x: 0, y: 0, b: LIVE_BTN.bolt }; // prettier-ignore
    if (d < 85 && !me.cool && c2 > 1 - smart * 0.25) return { x: 0, y: 0, b: LIVE_BTN.jump };
    return { x: c2 > 0.93 ? -to : to, y: 0, b: 0 };
  },
  spots: (s) => s.p,
  pad: (s, i) => {
    const r = s.p[i]!;
    return {
      x: r.act === 'idle' ? clamp(r.vx / MON.v, -1, 1) : 0,
      y: 0,
      b: r.guard ? LIVE_BTN.guard : 0,
    };
  },
  reason: roundsReason,
};
