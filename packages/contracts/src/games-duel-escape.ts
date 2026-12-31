/**
 * Escape Rooms: both are locked in the same row of rooms, each in their own. Find the key, pull the
 * levers as the picture says, remember the lights. First out of the last room wins.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js';
import { EVERY, REST, better, duelStart, endRound, gate, less, stick, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const ESCAPE = {
  /** One room; the other player's is beside it. */
  w: 92,
  h: 104,
  time: sec(150),
  v: 52,
  reach: 13,
  /** Steps to look into something. */
  look: 34,
  /** Steps nothing works after a mistake. */
  lock: sec(1.2),
  /** Steps a light of the row stays on. */
  flash: 32,
  hint: sec(9),
  door: { x: 46, y: 14 },
} as const;
export type EscapeKind = 'key' | 'levers' | 'lights';
/** Five rooms, each a little harder: what is to be done, how many things there are, how many count. */
export const ESCAPE_ROOMS: readonly { kind: EscapeKind; things: number; need: number }[] = [
  { kind: 'key', things: 6, need: 1 },
  { kind: 'levers', things: 4, need: 4 },
  { kind: 'lights', things: 6, need: 4 },
  { kind: 'key', things: 9, need: 1 },
  { kind: 'levers', things: 6, need: 6 },
  { kind: 'lights', things: 9, need: 6 },
];
/** Where things stand, by how many there are. */
const GRID3 = [20, 46, 72];
export const roomSpots = (things: number): { x: number; y: number }[] =>
  things === 4
    ? [18, 37, 55, 74].map((x, n) => ({ x, y: n % 2 ? 52 : 66 }))
    : Array.from({ length: things }, (_, n) => ({ x: GRID3[n % 3]!, y: (things === 6 ? 46 : 37) + Math.floor(n / 3) * (things === 6 ? 32 : 24) })); // prettier-ignore
/** The things that count, in the right order. */
export function roomAnswer(seed: number, room: number): number[] {
  const { kind, things, need } = ESCAPE_ROOMS[room]!;
  const out: number[] = [];
  for (let k = 0; out.length < need; k++) {
    const n = Math.floor(chance((seed % 983) + room * 17 + k, 11) * things);
    // Lights may come twice, but not at once.
    if (kind === 'lights' ? out.at(-1) !== n : !out.includes(n)) out.push(n);
  }
  return out;
}
/** Which place of the picture is covered: that one is to be found out. */
export const roomHidden = (seed: number, room: number) =>
  Math.floor(chance((seed % 983) + room, 23) * ESCAPE_ROOMS[room]!.need);
/** How close the key is: 3 very, 2 a little, 1 not at all. */
export function roomWarm(seed: number, room: number, n: number) {
  const s = roomSpots(ESCAPE_ROOMS[room]!.things);
  const a = s[roomAnswer(seed, room)[0]!]!;
  const d = Math.hypot(a.x - s[n]!.x, a.y - s[n]!.y);
  return d < 1 ? 4 : d < 34 ? 3 : d < 50 ? 2 : 1;
}
export interface Runaway {
  x: number;
  y: number;
  vx: number;
  vy: number;
  room: number;
  /** How many of the answer are done. */
  done: number;
  /** Things looked into already, one bit each. */
  seen: number;
  /** Looking into a thing, and how long still. */
  at: number;
  busy: number;
  lock: number;
  /** Steps in this room, or since the lights began again. */
  t: number;
  /** Steps a hint is still to be seen, and until there is a new one. */
  tip: number;
  next: number;
}
export interface EscapeState extends DuelState {
  seed: number;
  p: Runaway[];
}
const enter = (room: number, next: number): Runaway => ({ x: 46, y: 94, vx: 0, vy: 0, room, done: 0, seen: 0, at: -1, busy: 0, lock: 0, t: 0, tip: 0, next }); // prettier-ignore
/** The light that is on now, or -1; -2 when it is the player's turn. */
export function roomLight(seed: number, r: Runaway): number {
  const { need } = ESCAPE_ROOMS[r.room]!;
  const n = Math.floor((r.t - 24) / ESCAPE.flash);
  if (n >= need) return -2;
  // Dark for a moment in between.
  return n < 0 || (r.t - 24) % ESCAPE.flash > ESCAPE.flash - 8 ? -1 : roomAnswer(seed, r.room)[n]!;
}
export const roomOpen = (r: Runaway) => r.done >= ESCAPE_ROOMS[r.room]!.need;
/** The thing somebody stands at; `things` itself is the door. */
export function roomNear(r: Runaway): number {
  const { things } = ESCAPE_ROOMS[r.room]!;
  let best = -1;
  let far: number = ESCAPE.reach;
  [...roomSpots(things), ESCAPE.door].forEach((q, n) => {
    const d = Math.hypot(q.x - r.x, q.y - r.y);
    if (d < far) {
      far = d;
      best = n;
    }
  });
  return best;
}

export const escaperooms: DuelRules<EscapeState> = {
  create: (score, left, seed = 0) => ({
    ...duelStart(score, left ?? ESCAPE.time),
    round: 1,
    seed,
    p: score.map((n) => enter(Math.min(n, ESCAPE_ROOMS.length - 1), ESCAPE.hint)),
  }),
  step(s, pads) {
    if (!gate(s, null)) return;
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      const m = stick(p);
      const { kind, things } = ESCAPE_ROOMS[r.room]!;
      const flip = i ? ESCAPE.w : 0;
      r.t += 1;
      r.lock = less(r.lock);
      r.tip = less(r.tip);
      r.next = less(r.next);
      const slow = r.busy ? 0 : 1;
      r.vx += (m.x * ESCAPE.v * slow - r.vx) * 0.26;
      r.vy += (m.y * ESCAPE.v * slow - r.vy) * 0.26;
      r.x = clamp(r.x + r.vx / LIVE_HZ, 6, ESCAPE.w - 6);
      r.y = clamp(r.y + r.vy / LIVE_HZ, 22, ESCAPE.h - 5);
      if (p.hit & LIVE_BTN.bolt && !r.next && !roomOpen(r)) {
        r.tip = sec(2.5);
        r.next = ESCAPE.hint + sec(6);
        fx(s, 'ward', r.x + flip, r.y);
      }
      const answer = roomAnswer(s.seed, r.room);
      const right = (n: number) => {
        r.done += 1;
        r.tip = 0;
        const q = roomSpots(things)[n]!;
        fx(s, roomOpen(r) ? 'tag' : 'orb', q.x + flip, q.y);
      };
      if (r.busy) {
        r.busy -= 1;
        if (r.busy) return;
        r.seen |= 1 << r.at;
        if (answer[0] === r.at) right(r.at);
        else fx(s, 'swish', r.x + flip, r.y);
        return;
      }
      if (!(p.hit & LIVE_BTN.punch) || r.lock) return;
      const n = roomNear(r);
      if (n < 0) return;
      if (n === things) {
        if (!roomOpen(r)) return fx(s, 'wall', 46 + flip, 14);
        s.score[i]! += 1;
        fx(s, 'catch', 46 + flip, 20);
        if (r.room + 1 < ESCAPE_ROOMS.length) s.p[i] = enter(r.room + 1, Math.max(r.next, sec(5)));
        return;
      }
      if (roomOpen(r)) return;
      if (kind === 'key') {
        if (r.seen & (1 << n)) return;
        r.at = n;
        r.busy = ESCAPE.look;
        fx(s, 'crate', r.x + flip, r.y);
        return;
      }
      if (kind === 'lights' && roomLight(s.seed, r) !== -2) return;
      r.at = n;
      if (answer[r.done] === n) return right(n);
      // Wrong: from the beginning.
      r.done = 0;
      r.lock = ESCAPE.lock;
      if (kind === 'lights') r.t = 0;
      fx(s, 'zap', r.x + flip, r.y);
    });
    const out = s.score.some((n) => n >= ESCAPE_ROOMS.length);
    if (!out && s.left > 0) return;
    if (out) fx(s, 'ko', ESCAPE.w, 40);
    const [a, b] = s.p as [Runaway, Runaway];
    endRound(s, better(s.score[0]!, s.score[1]!) ?? (out ? null : better(a.done / ESCAPE_ROOMS[a.room]!.need, b.done / ESCAPE_ROOMS[b.room]!.need)), false); // prettier-ignore
  },
  bot(s, seat, k, prev) {
    if (s.phase !== 'play') return REST;
    const every = Math.max(3, EVERY[k]! >> 1);
    if (s.t % every) return { ...prev, b: 0 };
    const r = s.p[seat]!;
    if (r.busy || r.lock) return REST;
    if (chance(Math.floor(s.t / 45), seat + 3) < [0.5, 0.36, 0.25, 0.15, 0.07, 0.02][k]!) return REST; // prettier-ignore
    const { kind, things } = ESCAPE_ROOMS[r.room]!;
    const spots = roomSpots(things);
    const answer = roomAnswer(s.seed, r.room);
    // The same all through one try.
    const c = chance(r.room * 31 + r.done * 7 + r.seen + Math.floor(s.t / 400), seat + 13);
    let to = things;
    if (!roomOpen(r)) {
      if (kind === 'key') {
        // What still fits everything that was warm or cold.
        const all = spots.map((_, n) => n).filter((n) => !(r.seen & (1 << n)));
        const fits = all.filter((n) =>
          spots.every((q, m) => {
            if (!(r.seen & (1 << m))) return true;
            const d = Math.hypot(q.x - spots[n]!.x, q.y - spots[n]!.y);
            return roomWarm(s.seed, r.room, m) === (d < 34 ? 3 : d < 50 ? 2 : 1);
          }),
        );
        const from = c < 0.1 + k * 0.18 && fits.length ? fits : all;
        to = from[Math.floor(c * 97) % from.length]!;
      } else {
        if (kind === 'lights' && roomLight(s.seed, r) !== -2) return REST;
        to = c < [0.13, 0.1, 0.075, 0.05, 0.025, 0.006][k]! ? Math.floor(c * 9973) % things : answer[r.done]!; // prettier-ignore
      }
    }
    if (roomNear(r) === to) return { x: 0, y: 0, b: chance(s.t, seat) < 0.4 + k * 0.12 ? LIVE_BTN.punch : 0 }; // prettier-ignore
    const q = to === things ? { x: ESCAPE.door.x, y: 22 } : spots[to]!;
    const a = Math.atan2(q.y - r.y, q.x - r.x);
    const v = [0.55, 0.68, 0.78, 0.87, 0.94, 1][k]!;
    return { x: Math.cos(a) * v, y: Math.sin(a) * v, b: 0 };
  },
  spots: (s) => s.p,
  pad: (s, i) => {
    const r = s.p[i]!;
    return { x: clamp(r.vx / ESCAPE.v, -1, 1), y: clamp(r.vy / ESCAPE.v, -1, 1), b: 0 };
  },
  reason: (s) =>
    s.won === null
      ? 'both got equally far'
      : Math.max(...s.score) >= ESCAPE_ROOMS.length
        ? 'first out of the last room'
        : 'further on when time ran out',
};
