/**
 * Beat Stage: notes fall down four lanes to the beat, the same for both. Hit them on the line. A long
 * run counts more, and every fifteen notes in a row blow fog over the other stage.
 */
import { LIVE_BTN, NO_PAD, chance, fx, sec } from './games-live-base.js';
import { BTN_MORE, REST, better, duelStart, endRound, gate, less, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const BEAT = {
  time: sec(66),
  /** Steps between two places where a note can be: two of them are a beat. */
  half: 14,
  perfect: 5,
  good: 11,
  /** Steps a note needs from the top to the line. */
  fall: 96,
  fog: sec(3),
  run: 15,
} as const;
export const BEAT_BITS = [LIVE_BTN.punch, LIVE_BTN.bolt, LIVE_BTN.guard, BTN_MORE] as const;
/** Four chords, as steps from the lowest note; every lane has its own place in them. */
export const BEAT_CHORDS = [
  [0, 7, 12, 16],
  [-4, 3, 8, 12],
  [3, 10, 15, 19],
  [-2, 5, 10, 14],
] as const;
export interface Dancer {
  points: number;
  run: number;
  best: number;
  /** Notes hit that are not over yet. */
  got: number[];
  fog: number;
  /** Steps since the last note, and how it was: 0 missed, 1 good, 2 perfect. */
  since: number;
  how: number;
  /** Steps since each lane was pressed. */
  tap: number[];
}
export interface BeatState extends DuelState {
  seed: number;
  p: Dancer[];
}
/** The lane of the note at place `n`, or -1. More of them as the song goes on. */
export function beatNote(seed: number, n: number): number {
  if (n < 6) return -1;
  const many = n % 2 ? 0.12 + Math.min(0.34, n * 0.0016) : 0.82;
  // The same bars come back, as in a song.
  const bar = Math.floor(n / 16) % 4 === 3 ? 7 : Math.floor(n / 32);
  const at = (n % 16) + bar * 16 + (seed % 997) * 3;
  if (chance(at, 5) > many) return -1;
  return Math.floor(chance(at, 9) * 4);
}
/** Steps the song has played. */
export const beatNow = (s: BeatState) => BEAT.time - s.left;
export const beatTone = (n: number, lane: number) => BEAT_CHORDS[Math.floor(n / 16) % 4]![lane]!;
/** How much a note counts now. */
export const beatTimes = (run: number) => 1 + Math.min(3, Math.floor(run / 10));
const one = (points = 0): Dancer => ({ points, run: 0, best: 0, got: [], fog: 0, since: 99, how: 1, tap: [99, 99, 99, 99] }); // prettier-ignore

export const beatstage: DuelRules<BeatState> = {
  create: (score, left, seed = 0) => ({
    ...duelStart(score, left ?? BEAT.time),
    round: 1,
    seed,
    p: score.map((n) => one(n)),
  }),
  step(s, pads) {
    if (!gate(s, null)) return;
    const now = beatNow(s);
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      r.fog = less(r.fog);
      r.since = Math.min(99, r.since + 1);
      BEAT_BITS.forEach((bit, lane) => {
        r.tap[lane] = Math.min(99, r.tap[lane]! + 1);
        if (!(p.hit & bit)) return;
        r.tap[lane] = 0;
        // The nearest note of this lane that is still to be hit.
        let best = -1;
        let off: number = BEAT.good + 1;
        for (let n = Math.ceil((now - BEAT.good) / BEAT.half); n * BEAT.half <= now + BEAT.good; n++) {
          const d = Math.abs(n * BEAT.half - now);
          if (d < off && beatNote(s.seed, n) === lane && !r.got.includes(n)) {
            best = n;
            off = d;
          }
        }
        r.since = 0;
        if (best < 0) {
          r.how = 0;
          r.run = 0;
          fx(s, 'swish', lane, i * 100 + lane * 10);
          return;
        }
        r.got.push(best);
        r.how = off <= BEAT.perfect ? 2 : 1;
        r.run += 1;
        r.best = Math.max(r.best, r.run);
        r.points += r.how * beatTimes(r.run);
        fx(s, 'note', beatTone(best, lane), i * 100 + lane * 10 + r.how);
        if (r.run % BEAT.run === 0) {
          s.p[1 - i]!.fog = BEAT.fog;
          fx(s, 'orb', 0, i * 100);
        }
      });
      // The note that has just gone by.
      const late = now - BEAT.good - 1;
      if (late % BEAT.half === 0) {
        const n = late / BEAT.half;
        if (beatNote(s.seed, n) >= 0 && !r.got.includes(n)) {
          r.run = 0;
          r.how = 0;
          r.since = 0;
        }
        r.got = r.got.filter((g) => g > n);
      }
    }); // prettier-ignore
    s.score = s.p.map((r) => r.points);
    if (s.left <= 0) endRound(s, better(s.score[0]!, s.score[1]!), false);
  },
  bot(s, seat, k, prev) {
    if (s.phase !== 'play' || prev.b) return REST;
    const me = s.p[seat]!;
    const now = beatNow(s);
    for (let n = Math.ceil((now - BEAT.good) / BEAT.half); n * BEAT.half <= now + BEAT.good; n++) {
      const lane = beatNote(s.seed, n);
      if (lane < 0 || me.got.includes(n)) continue;
      const salt = n + (s.seed % 101);
      if (chance(salt, seat + 5) > [0.55, 0.7, 0.81, 0.9, 0.96, 0.995][k]! - (me.fog ? 0.06 : 0)) continue;
      const err = (chance(salt, seat + 9) - 0.5) * 2 * [11, 9.5, 8, 6.6, 5.4, 4][k]!;
      const at = Math.round(n * BEAT.half + err);
      if (now >= at && now <= at + 3) return { x: 0, y: 0, b: BEAT_BITS[lane]! };
    }
    return REST;
  }, // prettier-ignore
  spots: () => [],
  pad: () => REST,
  reason: (s) => (s.won === null ? 'the same number of points' : 'more points on the beat'),
};
