/**
 * Tug Titans: a rope, a beat, and the mud in the middle. Pull on the beat, dig in when the other one
 * heaves. Who drags the ribbon over their own line takes the round. Seat 0 pulls to the left.
 */
import { LIVE_BTN, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js';
import { REST, better, duelStart, endRound, gate, less, roundsReason, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const TUG = {
  /** The ribbon goes from -line to +line. */
  line: 40,
  toWin: 2,
  rounds: 3,
  time: sec(40),
  /** Steps between two beats, at first and at the end of a round. */
  slow: 66,
  fast: 42,
  /** So many steps off the beat is still perfect, or good. */
  perfect: 5,
  good: 12,
  full: 100,
} as const;
export interface Tugger {
  /** What the good pulls saved up, for the great heave. */
  power: number;
  /** Strength to stay dug in. */
  grip: number;
  dig: boolean;
  /** Steps they slip after a pull off the beat. */
  slip: number;
  heave: number;
  /** Steps since the last pull, and how it was: 0 missed, 1 good, 2 perfect. */
  pulled: number;
  how: number;
  /** Pulled at this beat already. */
  done: boolean;
  combo: number;
}
export interface TugState extends DuelState {
  /** The ribbon; below 0 is towards seat 0. */
  x: number;
  v: number;
  /** Steps into this beat (it falls at half of `len`), its length, and how many there were. */
  m: number;
  len: number;
  beat: number;
  p: Tugger[];
}
const one = (): Tugger => ({ power: 0, grip: 100, dig: false, slip: 0, heave: 0, pulled: 99, how: 1, done: false, combo: 0 }); // prettier-ignore
const field = () => ({ x: 0, v: 0, m: 0, len: TUG.slow as number, beat: 0, p: [one(), one()] });
/** Steps from the middle of the beat: below 0 = still to come. */
export const tugOff = (s: TugState) => s.m - s.len / 2;

export const tugtitans: DuelRules<TugState> = {
  create: (score) => ({ ...duelStart(score, TUG.time), ...field() }),
  step(s, pads) {
    if (!gate(s, { ...TUG, fresh: () => Object.assign(s, field()) })) return;
    s.m += 1;
    if (s.m >= s.len) {
      s.m = 0;
      s.beat += 1;
      s.len = Math.max(TUG.fast, Math.round(TUG.slow - s.beat * 0.8));
      for (const r of s.p) r.done = false;
    }
    const off = Math.abs(tugOff(s));
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      const o = s.p[1 - i]!;
      const dir = i ? 1 : -1;
      const at = i ? 60 : -60;
      r.pulled = Math.min(99, r.pulled + 1);
      r.slip = less(r.slip);
      r.heave = less(r.heave);
      r.dig = !!(p.b & LIVE_BTN.guard) && !r.slip && r.grip > 1;
      r.grip = clamp(r.grip + (r.dig ? -0.75 : 0.42), 0, 100);
      /** How much of a pull arrives. */
      const holds = o.dig ? 0.3 : o.slip ? 1.35 : 1;
      if (p.hit & LIVE_BTN.bolt && r.power >= TUG.full && !r.slip) {
        r.power = 0;
        r.heave = 26;
        s.v += dir * 24 * (o.dig ? 0.22 : holds);
        fx(s, 'roar', at, 0);
        if (o.dig) fx(s, 'block', -at, 0);
      }
      if (!(p.hit & LIVE_BTN.punch) || r.slip || r.dig) return;
      r.pulled = 0;
      if (off > TUG.good || r.done) {
        r.how = 0;
        r.combo = 0;
        r.slip = 24;
        fx(s, 'swish', at, 0);
        return;
      }
      r.done = true;
      r.how = off <= TUG.perfect ? 2 : 1;
      r.combo = r.how === 2 ? Math.min(5, r.combo + 1) : 0;
      r.power = Math.min(TUG.full, r.power + (r.how === 2 ? 19 : 9));
      s.v += dir * (r.how === 2 ? 10 + r.combo * 0.7 : 6.2) * holds;
      fx(s, r.how === 2 ? 'punch' : 'hit', at, 0);
    });
    s.x += s.v / 60;
    s.v *= 0.965;
    // The further it goes, the better the one behind stands: on dry ground.
    s.v -= (s.x / TUG.line) * 0.05;
    const out = Math.abs(s.x) >= TUG.line;
    if (!out && s.left > 0) return;
    if (out) fx(s, 'ko', Math.sign(s.x) * -60, 0);
    endRound(s, Math.abs(s.x) < 1.5 ? null : better(-s.x, s.x));
  },
  bot(s, seat, k, prev) {
    if (s.phase !== 'play') return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    /** The same all through one beat. */
    const now = s.t - s.m;
    // How far off the beat this pull will be, and whether they sleep through it.
    const wide = [21, 16.5, 13, 10.4, 8.2, 6.4][k]!;
    const c = chance(now + 3, seat + 11);
    const err = Math.round((chance(now, seat + 5) - 0.5) * 2 * wide);
    const lazy = c < 0.24 - k * 0.045;
    const c2 = chance(Math.floor(s.t / 40), seat + 23);
    if (me.power >= TUG.full && !me.slip && (k < 2 || !o.dig) && c2 < 0.25 + k * 0.13) return { x: 0, y: 0, b: prev.b & LIVE_BTN.bolt ? 0 : LIVE_BTN.bolt }; // prettier-ignore
    if (o.power >= TUG.full && me.grip > 25 && c2 < k * 0.13 && Math.abs(tugOff(s)) > TUG.good + 2) return { x: 0, y: 0, b: LIVE_BTN.guard }; // prettier-ignore
    if (!lazy && !me.done && tugOff(s) >= err && tugOff(s) < Math.max(err, 0) + 6) return { x: 0, y: 0, b: prev.b & LIVE_BTN.punch ? 0 : LIVE_BTN.punch }; // prettier-ignore
    return REST;
  },
  spots: (s) => [{ x: s.x, y: 0 }],
  pad: (s, i) => ({ x: 0, y: 0, b: s.p[i]!.dig ? LIVE_BTN.guard : 0 }),
  reason: roundsReason,
};
