/**
 * Grid Rivals: small racing cars on a circuit seen from above, three laps. Steer, brake, and use
 * the energy from the glowing orbs for a boost.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec, type LiveBase, type LivePad, type LiveInput } from './games-live-base.js'; // prettier-ignore

export const GRID = {
  w: 640,
  h: 420,
  laps: 3,
  /** Half the width of the road. */
  road: 27,
  car: 7,
  speed: 112,
  /** The others have this long once the first is home. */
  rest: sec(15),
  time: sec(150),
  boost: 34,
} as const;
/** Corners of the circuits; the road is a smooth line through them. */
const CORNERS: [number, number][][] = [
  [[120, 350], [300, 362], [480, 350], [572, 290], [540, 210], [430, 212], [388, 150], [470, 88], [420, 48], [270, 60], [215, 140], [250, 226], [180, 262], [92, 200], [58, 280]],
  [[130, 360], [330, 350], [520, 365], [588, 280], [560, 160], [585, 80], [480, 50], [400, 118], [320, 60], [200, 50], [165, 130], [255, 190], [235, 268], [120, 230], [55, 290]],
  [[140, 365], [320, 366], [440, 320], [560, 340], [592, 240], [500, 195], [560, 100], [470, 50], [350, 82], [330, 190], [230, 200], [220, 80], [110, 55], [55, 160], [90, 270]],
]; // prettier-ignore
/** A race = one of the circuits, and who starts where. */
export const GRID_CIRCUITS = CORNERS.length;
export const GRID_TRACKS = GRID_CIRCUITS * 840;
export const GRID_DOTS = 320;
export interface GridDot {
  x: number;
  y: number;
  /** Which way the road goes. */
  a: number;
}
const tracks: GridDot[][] = [];
/** The middle of the road, in equal pieces. */
export function gridTrack(track: number): GridDot[] {
  const n = ((track % GRID_CIRCUITS) + GRID_CIRCUITS) % GRID_CIRCUITS;
  if (tracks[n]) return tracks[n];
  const c = CORNERS[n]!;
  const fine: [number, number][] = [];
  c.forEach((p1, i) => {
    const p0 = c[(i + c.length - 1) % c.length]!;
    const p2 = c[(i + 1) % c.length]!;
    const p3 = c[(i + 2) % c.length]!;
    for (let k = 0; k < 40; k++) {
      const t = k / 40;
      const at = (d: 0 | 1) =>
        0.5 *
        (2 * p1[d] +
          (p2[d] - p0[d]) * t +
          (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t * t +
          (3 * p1[d] - p0[d] - 3 * p2[d] + p3[d]) * t * t * t);
      fine.push([at(0), at(1)]);
    }
  });
  const steps = fine.map((p, i) => {
    const q = fine[(i + 1) % fine.length]!;
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  });
  const all = steps.reduce((a, b) => a + b, 0);
  const dots: GridDot[] = [];
  let i = 0;
  let done = 0;
  for (let k = 0; k < GRID_DOTS; k++) {
    const want = (k / GRID_DOTS) * all;
    while (done + steps[i]! < want) done += steps[i++]!;
    const p = fine[i]!;
    const q = fine[(i + 1) % fine.length]!;
    const t = (want - done) / steps[i]!;
    dots.push({ x: p[0] + (q[0] - p[0]) * t, y: p[1] + (q[1] - p[1]) * t, a: 0 });
  }
  dots.forEach((d, k) => {
    const a = dots[(k + GRID_DOTS - 1) % GRID_DOTS]!;
    const b = dots[(k + 1) % GRID_DOTS]!;
    d.a = Math.atan2(b.y - a.y, b.x - a.x);
  });
  return (tracks[n] = dots);
}
/** Where the orbs lie: the piece of the road, and how far to the side. */
export const GRID_ORBS: readonly [number, number][] = [[45, -12], [82, 13], [120, -10], [160, 12], [200, -13], [238, 10], [280, -9]]; // prettier-ignore
export interface GridCar {
  x: number;
  y: number;
  /** Where it points, and where it goes: not the same in a drift. */
  a: number;
  d: number;
  v: number;
  /** The piece of the road it is on, and laps done (-1 before the line). */
  i: number;
  lap: number;
  en: number;
  /** Steps the boost still lasts. */
  boost: number;
  off: boolean;
  /** Place at the finish, from 1; 0 while racing. */
  place: number;
  out: boolean;
}
export interface GridState extends LiveBase {
  track: number;
  c: GridCar[];
  /** Steps until an orb is back. */
  orbs: number[];
  /** Steps the others still have; null until somebody is home. */
  rest: number | null;
}
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** How far along, in pieces of the road. */
export const gridFar = (c: GridCar) => c.lap * GRID_DOTS + c.i;
/** Seats, the first one first. */
export const gridOrder = (s: GridState): number[] =>
  s.c
    .map((_, i) => i)
    .sort((x, y) => {
      const a = s.c[x]!;
      const b = s.c[y]!;
      return (
        Number(a.out) - Number(b.out) ||
        (a.place || 99) - (b.place || 99) ||
        gridFar(b) - gridFar(a) ||
        x - y
      );
    });
export function gridCreate(score: number[], track = 0): GridState {
  const dots = gridTrack(track);
  // Going on after a break: everybody from the line, with the laps they have.
  const again = score.some((n) => n > 0);
  return {
    t: 0,
    phase: 'ready',
    wait: sec(2.4),
    score,
    left: GRID.time,
    fx: [],
    fn: 0,
    won: null,
    track,
    orbs: GRID_ORBS.map(() => 0),
    rest: null,
    c: score.map((n, seat) => {
      // Who starts in front is drawn with the circuit, so no seat is the better one.
      const k = (seat + Math.floor(track / GRID_CIRCUITS)) % score.length;
      const i = GRID_DOTS - 5 - Math.floor(k / 2) * 5 - (k % 2) * 2;
      const p = dots[i]!;
      const side = k % 2 ? 10 : -10;
      return { x: p.x - Math.sin(p.a) * side, y: p.y + Math.cos(p.a) * side, a: p.a, d: p.a, v: 0, i, lap: again ? n - 1 : -1, en: 34, boost: 0, off: false, place: 0, out: false }; // prettier-ignore
    }),
  };
}
const end = (s: GridState) => {
  s.phase = 'over';
  const order = gridOrder(s);
  // Points for the places, so a higher number is a better place in the result.
  s.score = s.c.map((_, i) => s.c.length - 1 - order.indexOf(i));
  s.won = order[0]!;
};
export function gridOut(s: GridState, seat: number) {
  const c = s.c[seat];
  if (!c || c.out || c.place) return;
  c.out = true;
  if (s.phase !== 'over' && s.c.filter((x) => !x.out).length <= 1) end(s);
}
export function gridStep(s: GridState, pads: LivePad[]) {
  s.t += 1;
  if (s.phase === 'over') return;
  if (s.phase !== 'play') {
    s.wait -= 1;
    if (s.wait <= 0) {
      s.phase = 'play';
      fx(s, 'go', GRID.w / 2, GRID.h / 2);
    }
    return;
  }
  s.left -= 1;
  const dots = gridTrack(s.track);
  s.orbs = s.orbs.map((n) => (n > 0 ? n - 1 : 0));
  s.c.forEach((c, k) => {
    if (c.out) return;
    const home = c.place > 0;
    // Home: it rolls on by itself.
    const p = home ? { ...NO_PAD, x: gridSteer(s, c, 9), b: LIVE_BTN.guard } : (pads[k] ?? NO_PAD);
    if (c.boost) c.boost -= 1;
    c.en = Math.min(100, c.en + 0.05);
    if (p.hit & LIVE_BTN.punch && c.en >= GRID.boost && !c.boost) {
      c.en -= GRID.boost;
      c.boost = 62;
      fx(s, 'boost', c.x, c.y);
    }
    const slow = p.b & LIVE_BTN.guard;
    // In somebody's slipstream there is a little more.
    const tow = s.c.some((o) => {
      if (o === c || o.out) return false;
      const dx = o.x - c.x;
      const dy = o.y - c.y;
      const ahead = dx * Math.cos(c.a) + dy * Math.sin(c.a);
      return ahead > 12 && ahead < 60 && Math.abs(dy * Math.cos(c.a) - dx * Math.sin(c.a)) < 9;
    });
    const steer = clamp(p.x, -1, 1);
    let top = c.off ? 52 : GRID.speed * (tow ? 1.12 : 1) - Math.abs(steer) * 14;
    if (c.boost) top += c.off ? 25 : 58;
    if (slow) top = home ? 45 : 38;
    c.v += clamp(top - c.v, slow ? -3.2 : -2.2, c.boost ? 3.4 : 1.25);
    c.a = turn(c.a + (steer * 2.9 * Math.min(1, c.v / 45)) / LIVE_HZ);
    // The tyres pull it back to where it points; not at once.
    c.d = turn(c.d + turn(c.a - c.d) * 0.13);
    c.x += (Math.cos(c.d) * c.v) / LIVE_HZ;
    c.y += (Math.sin(c.d) * c.v) / LIVE_HZ;
  });
  for (let i = 0; i < s.c.length; i++)
    for (let j = i + 1; j < s.c.length; j++) {
      const a = s.c[i]!;
      const b = s.c[j]!;
      if (a.out || b.out) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.01;
      if (d >= GRID.car * 2) continue;
      const g = (GRID.car * 2 - d) / 2;
      a.x -= (dx / d) * g;
      a.y -= (dy / d) * g;
      b.x += (dx / d) * g;
      b.y += (dy / d) * g;
      // The one behind loses a little, the one in front gets a push.
      const front = (dx * Math.cos(a.d) + dy * Math.sin(a.d)) / d;
      if (Math.abs(front) > 0.5) {
        const [back, lead] = front > 0 ? [a, b] : [b, a];
        if (back.v > lead.v) [back.v, lead.v] = [lead.v * 0.97, back.v * 0.98];
      }
      if (s.t % 8 === 0) fx(s, 'hit', (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
  s.c.forEach((c, k) => {
    if (c.out) return;
    // The nearest piece close to the last one: nobody can jump over a part of the road.
    let best = 1e9;
    let at = c.i;
    for (let n = -6; n <= 6; n++) {
      const i = (c.i + n + GRID_DOTS) % GRID_DOTS;
      const d = Math.hypot(dots[i]!.x - c.x, dots[i]!.y - c.y);
      if (d < best) {
        best = d;
        at = i;
      }
    }
    if (c.i > GRID_DOTS - 20 && at < 20) {
      c.lap += 1;
      if (!c.place && c.lap > 0) {
        s.score[k] = Math.max(s.score[k]!, c.lap);
        if (c.lap >= GRID.laps) {
          c.place = s.c.filter((x) => x.place).length + 1;
          fx(s, 'finish', c.x, c.y);
          s.rest ??= GRID.rest;
        } else fx(s, 'lap', c.x, c.y);
      }
    } else if (c.i < 20 && at > GRID_DOTS - 20) c.lap -= 1;
    c.i = at;
    c.off = best > GRID.road;
    if (best > GRID.road + 34) {
      // Lost: back on the road.
      const p = dots[at]!;
      Object.assign(c, { x: p.x, y: p.y, a: p.a, d: p.a, v: 20, boost: 0 });
    }
    if (c.place) return;
    GRID_ORBS.forEach(([i, side], n) => {
      if (s.orbs[n]) return;
      const p = dots[i]!;
      const x = p.x - Math.sin(p.a) * side;
      const y = p.y + Math.cos(p.a) * side;
      if (Math.hypot(x - c.x, y - c.y) > 13) return;
      s.orbs[n] = sec(5);
      c.en = Math.min(100, c.en + 30);
      fx(s, 'orb', x, y);
    });
  });
  if (s.rest !== null) s.rest -= 1;
  const racing = s.c.some((c) => !c.out && !c.place);
  if (!racing || s.left <= 0 || (s.rest !== null && s.rest <= 0)) end(s);
}
/** Which way to steer to follow the road `ahead` pieces further on. */
export function gridSteer(s: GridState, c: GridCar, ahead: number, side = 0) {
  const p = gridTrack(s.track)[(c.i + ahead) % GRID_DOTS]!;
  const want = Math.atan2(p.y + Math.cos(p.a) * side - c.y, p.x - Math.sin(p.a) * side - c.x);
  return clamp(turn(want - c.a) * 3, -1, 1);
}
export function gridBot(s: GridState, seat: number, k: number): LiveInput {
  const c = s.c[seat]!;
  const dots = gridTrack(s.track);
  const orb = GRID_ORBS.find(([i], n) => !s.orbs[n] && i > c.i && i - c.i < 24);
  // Past a slower car on the other side of the road.
  const block = s.c.find((o) => {
    if (o === c || o.out) return false;
    const n = (o.i - c.i + GRID_DOTS) % GRID_DOTS;
    return n > 0 && n < 7 && o.v < c.v + 6;
  });
  const p = block && dots[block.i]!;
  const there = p ? (block.y - p.y) * Math.cos(p.a) - (block.x - p.x) * Math.sin(p.a) : 0;
  const side = block
    ? clamp(there + (there > 0 ? -18 : 18), -19, 19)
    : k > 1 && orb
      ? orb[1]
      : ((seat * 7) % 15) - 7;
  const wander = (chance(Math.floor(s.t / 50), seat + 23) - 0.5) * (5 - k) * 7;
  const x = gridSteer(s, c, 5 + Math.round(c.v / 22), side + wander);
  const bend = Math.abs(turn(dots[(c.i + 16) % GRID_DOTS]!.a - c.a));
  // The weaker ones lift their foot now and then.
  const lift = chance(Math.floor(s.t / 24), seat + 31) < [0.4, 0.27, 0.18, 0.11, 0.05, 0][k]!;
  const fast = bend > 1.15 && c.v > 95;
  const go = c.en >= GRID.boost && bend < 0.35 && !c.off && chance(s.t, seat) < 0.01 + k * 0.03;
  return { x, y: 0, b: (lift || fast ? LIVE_BTN.guard : 0) | (go ? LIVE_BTN.punch : 0) };
}
