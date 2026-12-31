/**
 * Wizard Clash: two wizards float on either side of a gorge. Fire is quick, ice slows down,
 * lightning strikes where you were. A shield raised in time throws a spell back. y down.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js'; // prettier-ignore
import { EVERY, REST, better, duelStart, endRound, gate, less, roundsReason, stick, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const WIZ = {
  w: 200,
  h: 104,
  r: 8,
  hp: 100,
  mp: 100,
  v: 84,
  toWin: 2,
  rounds: 3,
  time: sec(45),
  cost: { fire: 15, ice: 24, zap: 34 },
  /** A shield younger than this throws spells back. */
  mirror: 14,
  zapAt: 40,
  zapR: 15,
} as const;
export type Spell = 'fire' | 'ice' | 'zap';
export interface Wizard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  mp: number;
  /** Steps they are still slow from ice. */
  slow: number;
  cool: number;
  /** Steps the shield is up; 0 = down. */
  g: number;
  hurt: number;
  /** The last spell, and the steps its gesture still lasts. */
  cast: number;
  spell: Spell;
}
export interface WizState extends DuelState {
  p: Wizard[];
  shots: { k: 'fire' | 'ice'; x: number; y: number; vx: number; vy: number; by: number }[];
  zaps: { x: number; y: number; at: number; by: number }[];
}
const one = (i: number): Wizard => ({
  x: i ? 160 : 40,
  y: 56,
  vx: 0,
  vy: 0,
  hp: WIZ.hp,
  mp: 70,
  slow: 0,
  cool: 20,
  g: 0,
  hurt: 0,
  cast: 0,
  spell: 'fire',
});
const harm = (s: WizState, i: number, n: number, y: number) => {
  const w = s.p[i]!;
  w.hp = Math.max(0, w.hp - n);
  w.hurt = 16;
  fx(s, 'burn', w.x, y);
};
export const wizardclash: DuelRules<WizState> = {
  create: (score) => ({
    ...duelStart(score, WIZ.time),
    p: [one(0), one(1)],
    shots: [],
    zaps: [],
  }),
  step(s, pads) {
    const rounds = {
      ...WIZ,
      fresh: () => {
        s.p = [one(0), one(1)];
        s.shots = [];
        s.zaps = [];
      },
    };
    const settle = () =>
      s.p.forEach((w) => {
        if (w.hp <= 0) w.y = Math.min(WIZ.h + 30, w.y + 1.1);
      });
    if (!gate(s, rounds, settle)) return;
    s.p.forEach((w, i) => {
      const p = pads[i] ?? NO_PAD;
      const o = s.p[1 - i]!;
      const dir = i ? -1 : 1;
      w.slow = less(w.slow);
      w.cool = less(w.cool);
      w.hurt = less(w.hurt);
      w.cast = less(w.cast);
      const up = !!(p.b & LIVE_BTN.guard) && w.mp > 1 && w.cool < 8;
      w.g = up ? w.g + 1 : 0;
      w.mp = clamp(w.mp + (up ? -0.8 : 0.33), 0, WIZ.mp);
      const say = (
        [
          ['fire', LIVE_BTN.punch],
          ['ice', LIVE_BTN.bolt],
          ['zap', LIVE_BTN.jump],
        ] as const
      ).find(([k, b]) => p.hit & b && w.mp >= WIZ.cost[k]);
      if (say && !up && !w.cool) {
        const k = say[0];
        w.mp -= WIZ.cost[k];
        w.cool = k === 'fire' ? 16 : 24;
        w.cast = 16;
        w.spell = k;
        if (k === 'zap') s.zaps.push({ x: o.x, y: o.y, at: 0, by: i });
        else
          s.shots.push({
            k,
            x: w.x + dir * 13,
            y: w.y - 3,
            vx: dir * (k === 'fire' ? 158 : 92),
            vy: 0,
            by: i,
          });
        fx(s, k, k === 'zap' ? o.x : w.x + dir * 13, k === 'zap' ? o.y : w.y - 3);
      }
      const m = stick(p);
      const v = WIZ.v * (w.slow ? 0.42 : 1) * (up ? 0.5 : 1);
      w.vx += (m.x * v - w.vx) * 0.2;
      w.vy += (m.y * v - w.vy) * 0.2;
      w.x = clamp(w.x + w.vx / LIVE_HZ, i ? WIZ.w / 2 + 14 : 12, i ? WIZ.w - 12 : WIZ.w / 2 - 14);
      w.y = clamp(w.y + w.vy / LIVE_HZ, 20, WIZ.h - 14);
    });
    s.shots = s.shots.filter((q) => {
      const o = s.p[1 - q.by]!;
      // Ice looks for its goal a little.
      if (q.k === 'ice') q.vy = clamp(q.vy + Math.sign(o.y - q.y) * 1.2, -34, 34);
      q.x += q.vx / LIVE_HZ;
      q.y += q.vy / LIVE_HZ;
      if (q.x < -8 || q.x > WIZ.w + 8) return false;
      if (Math.hypot(o.x - q.x, o.y - q.y) > WIZ.r + (q.k === 'ice' ? 5 : 3.5)) return true;
      if (o.g && o.g <= WIZ.mirror) {
        fx(s, 'parry', q.x, q.y);
        q.by = 1 - q.by;
        q.vx *= -1.15;
        q.vy = 0;
        return true;
      }
      if (o.g) {
        o.mp = Math.max(0, o.mp - 8);
        fx(s, 'block', q.x, q.y);
        return false;
      }
      if (q.k === 'ice') o.slow = 95;
      harm(s, 1 - q.by, q.k === 'fire' ? 9 : 7, q.y);
      return false;
    });
    // Two spells that meet: both are gone.
    for (const q of s.shots)
      for (const z of s.shots)
        if (q.by === 0 && z.by === 1 && Math.hypot(q.x - z.x, q.y - z.y) < 7) {
          fx(s, 'block', q.x, q.y);
          s.shots = s.shots.filter((x) => x !== q && x !== z);
        }
    s.zaps = s.zaps.filter((z) => {
      z.at += 1;
      if (z.at < WIZ.zapAt) return true;
      if (z.at === WIZ.zapAt) {
        fx(s, 'boom', z.x, z.y);
        const o = s.p[1 - z.by]!;
        if (Math.hypot(o.x - z.x, o.y - z.y) < WIZ.zapR + 3) harm(s, 1 - z.by, o.g ? 8 : 18, o.y);
      }
      return z.at < WIZ.zapAt + 10;
    });
    const [a, b] = s.p as [Wizard, Wizard];
    const ko = a.hp <= 0 || b.hp <= 0;
    if (!ko && s.left > 0) return;
    if (ko) fx(s, 'ko', a.hp <= 0 ? a.x : b.x, a.hp <= 0 ? a.y : b.y);
    for (const w of s.p) w.g = 0;
    s.shots = [];
    s.zaps = [];
    endRound(s, better(Math.round(a.hp), Math.round(b.hp)));
  },
  bot(s, seat, k, prev) {
    if (s.t % Math.max(4, EVERY[k]! - 6)) return { ...prev, b: prev.b & LIVE_BTN.guard };
    if (s.phase !== 'play') return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    const dir = seat ? -1 : 1;
    const c = chance(s.t, seat + 3);
    const c2 = chance(s.t, seat + 19);
    const smart = 0.1 + k * 0.17;
    // Out from under the lightning.
    const z = s.zaps.find((q) => q.by !== seat && q.at < WIZ.zapAt && Math.hypot(q.x - me.x, q.y - me.y) < WIZ.zapR + 9); // prettier-ignore
    if (z && c < smart + 0.15) {
      const dx = me.x - z.x || dir;
      const dy = me.y - z.y || (me.y > WIZ.h / 2 ? -1 : 1);
      const d = Math.hypot(dx, dy) || 1;
      return { x: dx / d, y: (Math.abs(dy) > 3 ? dy : me.y > WIZ.h / 2 ? -d : d) / d, b: 0 };
    }
    const q = s.shots.find((x) => x.by !== seat && Math.sign(me.x - x.x) === Math.sign(x.vx) && Math.abs(x.y - me.y) < 15 && Math.abs(x.x - me.x) < 62); // prettier-ignore
    if (q && c < smart) {
      const time = Math.abs(q.x - me.x) / Math.abs(q.vx);
      if (k > 2 && time < 0.17 && me.mp > 6) return { x: 0, y: 0, b: LIVE_BTN.guard };
      return { x: 0, y: q.y > me.y ? (me.y > 32 ? -1 : 1) : me.y < WIZ.h - 28 ? 1 : -1, b: 0 };
    }
    // Level with the other one, never standing still.
    const wave = Math.sin(s.t / 34 + seat * 2) * (26 - k * 3);
    const y = clamp((o.y + wave - me.y) / 12, -1, 1);
    const x = clamp((((seat ? 158 : 42) + Math.cos(s.t / 50) * 18) - me.x) / 14, -1, 1); // prettier-ignore
    const line = Math.abs(o.y - me.y) < 14;
    let b = 0;
    if (!me.cool && c2 < 0.12 + smart * 0.62) {
      if (me.mp > 60 && c < 0.35 + (o.slow ? 0.4 : 0)) b = LIVE_BTN.jump;
      else if (line && me.mp > 26) b = c < 0.55 || o.slow ? LIVE_BTN.punch : LIVE_BTN.bolt;
      else if (k < 2 && c < 0.3) b = LIVE_BTN.punch;
    }
    return { x, y, b };
  },
  spots: (s) => s.p,
  pad: (s, i) => {
    const w = s.p[i]!;
    return { x: w.vx / WIZ.v, y: w.vy / WIZ.v, b: w.g ? LIVE_BTN.guard : 0 };
  },
  reason: roundsReason,
};
