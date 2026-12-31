/**
 * Blade Duel: high cut beats low cut, low cut beats the parry, the parry beats the high cut. A dash
 * goes past everything. Five hearts a round. Side view.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js'; // prettier-ignore
import { EVERY, REST, apart, better, duelStart, endRound, gate, less, roundsReason, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const BLADE = {
  w: 200,
  body: 8,
  hp: 5,
  st: 100,
  reach: 35,
  toWin: 3,
  rounds: 5,
  time: sec(30),
  cost: { high: 16, low: 22, parry: 12, dash: 24 },
} as const;
export type BladeAct = 'idle' | 'high' | 'low' | 'parry' | 'dash' | 'hurt' | 'stun' | 'down';
export const BLADE_LASTS: Record<BladeAct, number> = { idle: 0, high: 24, low: 33, parry: 26, dash: 15, hurt: 24, stun: 50, down: 9999 }; // prettier-ignore
export interface Blader {
  x: number;
  vx: number;
  f: number;
  hp: number;
  st: number;
  act: BladeAct;
  at: number;
  used: boolean;
  safe: number;
}
export interface BladeState extends DuelState {
  p: Blader[];
}
const one = (i: number): Blader => ({
  x: i ? 138 : 62,
  vx: 0,
  f: i ? -1 : 1,
  hp: BLADE.hp,
  st: BLADE.st,
  act: 'idle',
  at: 0,
  used: false,
  safe: 0,
});
const act = (r: Blader, a: BladeAct) => {
  r.act = a;
  r.at = 0;
  r.used = false;
};
const move = (r: Blader) => {
  r.x = clamp(r.x + r.vx / LIVE_HZ, BLADE.body, BLADE.w - BLADE.body);
};
/** The part of a cut that cuts. */
const cuts = (r: Blader) =>
  !r.used &&
  ((r.act === 'high' && r.at >= 8 && r.at <= 11) || (r.act === 'low' && r.at >= 15 && r.at <= 18));
const parries = (r: Blader) => r.act === 'parry' && r.at <= 15;

export const bladeduel: DuelRules<BladeState> = {
  create: (score) => ({ ...duelStart(score, BLADE.time), p: [one(0), one(1)] }),
  step(s, pads) {
    const rounds = {
      ...BLADE,
      fresh: () => {
        s.p = [one(0), one(1)];
      },
    };
    const settle = () =>
      s.p.forEach((r) => {
        r.at += 1;
        r.vx *= 0.88;
        move(r);
      });
    if (!gate(s, rounds, settle)) return;
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      const o = s.p[1 - i]!;
      r.at += 1;
      r.safe = less(r.safe);
      if (r.act !== 'idle' && r.at >= BLADE_LASTS[r.act]) act(r, 'idle');
      const free = r.act === 'idle';
      if (free) {
        r.f = o.x >= r.x ? 1 : -1;
        r.st = Math.min(BLADE.st, r.st + 0.62);
        const go = (['high', 'low', 'parry', 'dash'] as const).find(
          (a) =>
            p.hit & { high: LIVE_BTN.punch, low: LIVE_BTN.bolt, parry: LIVE_BTN.guard, dash: LIVE_BTN.jump }[a] && // prettier-ignore
            r.st >= BLADE.cost[a],
        );
        if (go) {
          r.st -= BLADE.cost[go];
          act(r, go);
          if (go === 'dash') {
            r.vx = (Math.abs(p.x) > 0.2 ? Math.sign(p.x) : -r.f) * 215;
            fx(s, 'dash', r.x, 4);
          } else if (go !== 'parry') fx(s, 'swish', r.x + r.f * 16, go === 'high' ? 26 : 8);
        }
      }
      if (r.act === 'idle') {
        const walk = clamp(p.x, -1, 1);
        r.vx = walk * (walk * r.f < 0 ? 52 : 66);
      } else if (r.act === 'high') r.vx = r.at < 11 ? r.f * 52 : 0;
      else if (r.act === 'low') r.vx = r.at < 18 ? r.f * 40 : 0;
      else if (r.act !== 'dash') r.vx *= 0.85;
      move(r);
    });
    const [a, b] = s.p as [Blader, Blader];
    if (a.act !== 'dash' && b.act !== 'dash')
      apart(a, b, 2 * BLADE.body, BLADE.body, BLADE.w - BLADE.body);
    const reach = Math.abs(a.x - b.x) < BLADE.reach;
    const cut = s.p.map((r, i) => cuts(r) && reach && (s.p[1 - i]!.x - r.x) * r.f > -3);
    if (cut[0] && cut[1] && a.act === b.act) {
      // Steel on steel: both step back.
      fx(s, 'parry', (a.x + b.x) / 2, 24);
      for (const r of s.p) {
        r.used = true;
        r.vx = -r.f * 120;
        act(r, 'hurt');
      }
    } else
      cut.forEach((yes, i) => {
        const r = s.p[i]!;
        const o = s.p[1 - i]!;
        if (!yes || r.used || r.act === 'hurt') return;
        if (o.safe || (o.act === 'dash' && o.at < 13)) return;
        r.used = true;
        if (r.act === 'high' && parries(o) && o.f === -r.f) {
          fx(s, 'parry', (a.x + b.x) / 2, 28);
          act(r, 'stun');
          r.vx = -r.f * 70;
          // The parry is over at once: time to hit back.
          act(o, 'idle');
          o.st = Math.min(BLADE.st, o.st + 20);
          return;
        }
        o.hp = Math.max(0, o.hp - (o.act === 'stun' ? 2 : 1));
        o.vx = r.f * 120;
        act(o, o.hp ? 'hurt' : 'down');
        o.safe = 44;
        fx(s, 'slash', o.x, r.act === 'low' ? 12 : 24);
      });
    const ko = !a.hp || !b.hp;
    if (!ko && s.left > 0) return;
    if (ko) fx(s, 'ko', a.hp ? b.x : a.x, 18);
    endRound(s, better(a.hp, b.hp));
  },
  bot(s, seat, k, prev) {
    if (s.t % Math.max(5, EVERY[k]! - 3)) return { ...prev, b: 0 };
    if (s.phase !== 'play') return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    const d = Math.abs(o.x - me.x);
    const to = Math.sign(o.x - me.x) || 1;
    const c = chance(s.t, seat + 5);
    const c2 = chance(s.t, seat + 23);
    const smart = 0.08 + k * 0.17;
    const near = d < BLADE.reach + 6;
    if (o.act === 'stun' && c < 0.4 + smart) return { x: to, y: 0, b: d < BLADE.reach + 3 ? LIVE_BTN.punch : 0 }; // prettier-ignore
    if (o.act === 'high' && o.at < 8 && near && c < smart) return { x: 0, y: 0, b: LIVE_BTN.guard };
    if (o.act === 'low' && o.at < 15 && near && c < smart) return { x: 0, y: 0, b: o.at < 6 ? LIVE_BTN.punch : LIVE_BTN.jump }; // prettier-ignore
    if (o.act === 'parry' && o.at < 9 && near && c < smart)
      return { x: to, y: 0, b: LIVE_BTN.bolt };
    // They cut or parried into the air: now.
    const late = { high: 11, low: 18, parry: 15 }[o.act as string];
    if (late && o.at >= late && d < BLADE.reach + 2 && !o.safe && c < smart) return { x: to, y: 0, b: LIVE_BTN.punch }; // prettier-ignore
    if (o.safe || me.st < 20) return { x: d < 60 ? -to : 0, y: 0, b: 0 };
    if (d < BLADE.reach)
      return { x: to * 0.5, y: 0, b: c2 < 0.15 + smart * 0.35 * (EVERY[k]! / 11) ** 0.5 ? (c < (k > 4 ? 0.25 : 0.62) ? LIVE_BTN.punch : LIVE_BTN.bolt) : k < 4 && c2 > 0.95 - smart * 0.1 ? LIVE_BTN.guard : 0 }; // prettier-ignore
    if (c2 > 0.985 && d > 60) return { x: to, y: 0, b: LIVE_BTN.jump };
    return { x: c < 0.2 ? -to * 0.6 : to, y: 0, b: 0 };
  },
  spots: (s) => s.p.map((r) => ({ x: r.x, y: 0 })),
  pad: (s, i) => {
    const r = s.p[i]!;
    return { x: r.act === 'idle' ? clamp(r.vx / 66, -1, 1) : 0, y: 0, b: 0 };
  },
  reason: roundsReason,
};
