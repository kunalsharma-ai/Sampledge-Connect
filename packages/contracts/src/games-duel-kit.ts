/** What the live duels share (docs/games-duels.md). Coordinates: x to the right, y as each game says. */
import {
  LIVE_HZ,
  clamp,
  fx,
  sec,
  type LiveBase,
  type LiveInput,
  type LivePad,
} from './games-live-base.js';

/** The fifth button, besides LIVE_BTN. */
export const BTN_MORE = 16;
export const REST: LiveInput = { x: 0, y: 0, b: 0 };

export interface DuelState extends LiveBase {
  round: number;
  /** Who took the round (or the match) that just ended; null: nobody. */
  last: 0 | 1 | null;
}
/** One live game for two. Everything in it must give the same result for the same input. */
export interface DuelRules<S extends DuelState = DuelState> {
  /**
   * `left`: steps on the clock, to go on after another server ran it. `seed`: a number of this
   * match, for maps and cards that are not the same every time.
   */
  create(score: number[], left?: number, seed?: number): S;
  step(s: S, pads: LivePad[]): void;
  /** The computer: `k` 0 (Beginner) to 5 (Impossible). */
  bot(s: S, seat: 0 | 1, k: number, prev: LiveInput): LiveInput;
  /** What moves smoothly on the screen, always the same number of things. */
  spots(s: S): { x: number; y: number }[];
  /** What the other player probably goes on doing until the server says more. */
  pad(s: S, seat: number): LiveInput;
  reason(s: S): string;
}
export const duelStart = (score: number[], left: number): DuelState => ({
  t: 0,
  phase: 'ready',
  wait: sec(1.5),
  score,
  left,
  fx: [],
  fn: 0,
  won: null,
  round: score[0]! + score[1]! + 1,
  last: null,
});
const leader = (score: number[]): 0 | 1 | null =>
  score[0] === score[1] ? null : score[0]! > score[1]! ? 0 : 1;

/**
 * Clock and rounds. True when this step is played. `fresh` sets everything up for the next round;
 * without `rounds` there is one, and `last` says who won it.
 */
export function gate(
  s: DuelState,
  o: { toWin: number; rounds: number; time: number; fresh(): void } | null,
  /** Between rounds: what falls goes on falling. */
  settle: () => void = () => {},
): boolean {
  s.t += 1;
  if (s.phase === 'over') return false;
  if (s.phase === 'play') {
    s.left -= 1;
    return true;
  }
  s.wait -= 1;
  if (s.phase === 'point') settle();
  if (s.wait > 0) return false;
  if (s.phase === 'point') {
    if (!o || Math.max(...s.score) >= o.toWin || s.round >= o.rounds) {
      s.phase = 'over';
      s.won = o ? leader(s.score) : s.last;
      return false;
    }
    s.round += 1;
    s.left = o.time;
    o.fresh();
    s.phase = 'ready';
    s.wait = sec(1.2);
    return false;
  }
  s.phase = 'play';
  fx(s, 'go', 0, 0);
  return false;
}
/** The round is over. `point` = it counts for whoever took it. */
export function endRound(s: DuelState, who: 0 | 1 | null, point = true) {
  s.last = who;
  if (point && who !== null) s.score[who]! += 1;
  s.phase = 'point';
  s.wait = sec(2.3);
}
export const better = (a: number, b: number): 0 | 1 | null => (a === b ? null : a > b ? 0 : 1);
export const roundsReason = (s: DuelState) =>
  s.won === null ? 'both won the same number of rounds' : 'more rounds won';

/** Down by one, never below nothing. */
export const less = (n: number) => (n > 0 ? n - 1 : 0);
/** Falls to the floor at 0; `y` up. */
export function drop(q: { y: number; vy: number }, g: number) {
  if (q.y <= 0 && q.vy <= 0) {
    q.y = 0;
    q.vy = 0;
    return;
  }
  q.y += q.vy / LIVE_HZ;
  q.vy -= g / LIVE_HZ;
  if (q.y <= 0) {
    q.y = 0;
    q.vy = 0;
  }
}
/** A stick's direction, never longer than 1. */
export const stick = (p: LiveInput) => {
  const d = Math.max(1, Math.hypot(p.x, p.y));
  return { x: p.x / d, y: p.y / d };
};
/** Out of each other's way on the floor. */
export function apart(a: { x: number }, b: { x: number }, room: number, lo: number, hi: number) {
  const gap = room - Math.abs(a.x - b.x);
  if (gap <= 0) return;
  const dir = a.x <= b.x ? 1 : -1;
  a.x = clamp(a.x - (dir * gap) / 2, lo, hi);
  b.x = clamp(b.x + (dir * gap) / 2, lo, hi);
}
export const turnTo = (a: number, to: number, most: number) => {
  const d = Math.atan2(Math.sin(to - a), Math.cos(to - a));
  return a + clamp(d, -most, most);
};
/**
 * A cursor that goes one step at a time: at once when the stick is pushed, then again and again
 * while it is held. `wait` counts down, and is 0 when it may move.
 */
export function nudge(
  r: { wait: number },
  p: LiveInput,
  again: number,
): { x: number; y: number } | null {
  if (Math.hypot(p.x, p.y) < 0.45) {
    r.wait = 0;
    return null;
  }
  if (r.wait > 0) {
    r.wait -= 1;
    return null;
  }
  r.wait = again;
  return { x: p.x, y: p.y };
}
/** Slower thinkers have a new idea less often. Buttons are let go in between, so they press again. */
export const EVERY = [30, 23, 16, 11, 8, 5] as const;
