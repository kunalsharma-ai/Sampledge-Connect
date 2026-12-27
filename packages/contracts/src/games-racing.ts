/**
 * Racing games (docs/games-racing.md): City Circuit, Formula Sprint, Highway Rush, Moto Rush,
 * Drift Pass, Dune Rally and Time Trial. One simulation, seven sets of rules. All cars, tracks and
 * art are original.
 *
 * Same contract as the adventure games: the device drives and logs its keys, the server replays
 * the log once at the end. Fixed 20 ms steps; only + − × ÷ and square roots, which give the same
 * answer on every device. Distances are metres along the road (`z`) and across it (`x`, right is
 * positive); the bends are drawn by the boards from the same road.
 */
import {
  KEY,
  STEP_MS,
  TICKS_PER_SEC,
  happen,
  hurt,
  newRun,
  realtime,
  remember,
  tickSecs,
  type GameRun,
} from './games-adventure.js';
import { seededRandom } from './games-rules.js';
import { byLevel, difficultyRank, type Difficulty, type SoloRules } from './games-solo.js';

export const RACE_IDS = [
  'cityrace',
  'formula',
  'highwayrush',
  'motorush',
  'driftpass',
  'dunerally',
  'timetrial',
] as const;
export type RaceId = (typeof RACE_IDS)[number];

export const RACE_SKIES = [
  { id: 'day', title: 'Clear day', emoji: '☀️', blurb: 'Dry road, best grip' },
  { id: 'night', title: 'Night', emoji: '🌙', blurb: 'Street lights and headlights' },
  { id: 'rain', title: 'Rain', emoji: '🌧️', blurb: 'A wet road: brake earlier' },
  { id: 'snow', title: 'Snow', emoji: '❄️', blurb: 'Very little grip' },
] as const;
export type RaceSky = (typeof RACE_SKIES)[number]['id'];

export interface RaceRules {
  /** Half the road's width, and the car's half width and half length (m). */
  half: number;
  carW: number;
  carL: number;
  lanes: number;
  /** Top speed (m/s), pulling power, steering (m/s across). */
  top: number;
  acc: number;
  steer: number;
  /** Computer drivers. */
  rivals: number;
  /** Metres in a lap, and laps. */
  lap: number;
  laps: number;
  /** How sharp the bends are (1 = normal). */
  bends: number;
  traffic?: boolean;
  /** Crashes cost lives (else only speed). */
  lives: number;
  drift?: boolean;
  rocks?: boolean;
  cones?: boolean;
  /** Share of top speed left beside the road. */
  verge: number;
}
export const RACES: Record<RaceId, RaceRules> = {
  cityrace: { half: 7, carW: 0.95, carL: 2.2, lanes: 3, top: 58, acc: 15, steer: 15, rivals: 5, lap: 1900, laps: 2, bends: 1, lives: 1, verge: 0.45 },
  formula: { half: 7, carW: 0.95, carL: 2.6, lanes: 3, top: 80, acc: 24, steer: 20, rivals: 7, lap: 2700, laps: 2, bends: 0.85, lives: 1, verge: 0.35 },
  highwayrush: { half: 8, carW: 0.95, carL: 2.2, lanes: 4, top: 56, acc: 13, steer: 15, rivals: 0, lap: 4200, laps: 1, bends: 0.45, traffic: true, lives: 3, verge: 0.5 },
  motorush: { half: 8, carW: 0.45, carL: 1.1, lanes: 4, top: 64, acc: 18, steer: 19, rivals: 3, lap: 4600, laps: 1, bends: 0.55, traffic: true, lives: 3, verge: 0.45 },
  driftpass: { half: 6.5, carW: 0.95, carL: 2.2, lanes: 2, top: 50, acc: 15, steer: 14, rivals: 0, lap: 3300, laps: 1, bends: 1.35, lives: 1, drift: true, verge: 0.5 },
  dunerally: { half: 8, carW: 1.1, carL: 2.2, lanes: 3, top: 50, acc: 14, steer: 15, rivals: 3, lap: 3600, laps: 1, bends: 0.9, lives: 4, rocks: true, verge: 0.75 },
  timetrial: { half: 6.5, carW: 0.95, carL: 2.2, lanes: 3, top: 62, acc: 17, steer: 16, rivals: 0, lap: 1700, laps: 2, bends: 1.15, lives: 1, cones: true, verge: 0.4 },
}; // prettier-ignore

/** Metres in one piece of road. */
export const RC_SEG = 5;
export type RoadThing = {
  k: 'coin' | 'nitro' | 'heal' | 'rock' | 'ramp' | 'cone';
  z: number;
  x: number;
};
export interface Road {
  /** Bend (turn per metre, right is positive) and height at every piece of one lap. */
  bend: number[];
  high: number[];
  /** Metres to the flag. */
  goal: number;
  things: RoadThing[];
  /** Steps allowed in all, and gained at each checkpoint. */
  ticks: number;
  gates: number[];
  bonus: number;
  /** Time trial: steps for gold, silver, bronze. */
  medals: [number, number, number];
}
const ease = (k: number) => k * k * (3 - 2 * k);

const roadOf = (id: RaceId) =>
  remember((seed: number, d: Difficulty): Road => {
    const r = RACES[id];
    const rand = seededRandom((seed ^ (0x51ed27 * (RACE_IDS.indexOf(id) + 1))) >>> 0);
    const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
    const n = Math.round(r.lap / RC_SEG);
    const bend: number[] = [];
    const high: number[] = [];
    let h = 0;
    let way = rand() < 0.5 ? 1 : -1;
    const add = (len: number, turn: number, rise: number) => {
      const from = h;
      const edge = Math.max(3, Math.floor(len * 0.3));
      for (let i = 0; i < len && bend.length < n; i++) {
        const k = i < edge ? ease(i / edge) : i > len - edge ? ease((len - i) / edge) : 1;
        bend.push(turn * k);
        h = from + rise * ease(i / len);
        high.push(h);
      }
      h = from + rise;
    };
    add(24, 0, 0);
    while (bend.length < n - 96) {
      const hard = rand();
      const turn = (hard < 0.35 ? 0.004 : hard < 0.75 ? 0.0075 : 0.0115) * r.bends;
      const rise = Math.max(-14, Math.min(14, int(-9, 9)));
      const back = h > 16 ? -10 : h < -12 ? 10 : rise;
      add(int(14, 34), turn * way, id === 'highwayrush' || id === 'motorush' ? back / 3 : back);
      if (rand() < 0.75) way = -way;
      if (rand() < 0.6) add(int(8, 22), 0, 0);
    }
    add(n - bend.length, 0, -h);
    const goal = n * RC_SEG * r.laps;
    const things: RoadThing[] = [];
    const lane = (k: number) => ((k + 0.5) / r.lanes) * 2 * r.half - r.half;
    let kind = int(0, 2);
    for (let z = 170; z < goal - 120; z += int(70, 125)) {
      const k = int(0, r.lanes - 1);
      kind++;
      if (r.rocks || r.cones) {
        const blocks = byLevel(d, 1, 1, 1, 2, 2, 2);
        const open = int(0, r.lanes - 1);
        let put = 0;
        for (let q = 0; q < r.lanes && put < blocks; q++)
          if (q !== open && (rand() < 0.7 || q === r.lanes - 1)) {
            things.push({ k: r.rocks ? 'rock' : 'cone', z: z + 30, x: lane(q) + (rand() - 0.5) * 1.6 });
            put++;
          } // prettier-ignore
        if (r.rocks && kind % 3 === 0) things.push({ k: 'ramp', z: z + 62, x: lane(open) });
      }
      if (kind % 6 === 0) things.push({ k: 'nitro', z, x: lane(k) });
      else if (kind % 17 === 0 && r.lives > 1) things.push({ k: 'heal', z, x: lane(k) });
      else for (let q = 0; q < 4; q++) things.push({ k: 'coin', z: z + q * 7, x: lane(k) });
    }
    const pace = goal / (r.top * 0.8);
    const gates: number[] = [];
    const every = goal / 5;
    if (r.traffic || r.rocks) for (let q = 1; q < 5; q++) gates.push(Math.round(q * every));
    const slack = byLevel(d, 1.75, 1.55, 1.38, 1.26, 1.17, 1.1);
    // Checkpoint games start with enough for the first stretch; the others get it all at once.
    const all = Math.round(pace * slack * TICKS_PER_SEC);
    return {
      bend,
      high,
      goal,
      things: things.sort((a, b) => a.z - b.z),
      ticks: gates.length ? Math.round(all / 5) + 5 * TICKS_PER_SEC : Math.round(pace * 2.4 * TICKS_PER_SEC),
      gates,
      bonus: Math.round(all / 5),
      medals: [1.04, 1.16, 1.32].map((k) => Math.round(pace * k * TICKS_PER_SEC)) as [number, number, number],
    }; // prettier-ignore
  });
const ROADS = Object.fromEntries(RACE_IDS.map((id) => [id, roadOf(id)])) as Record<
  RaceId,
  (seed: number, d: Difficulty) => Road
>;
export const rcRoad = (s: Pick<RaceState, 'race' | 'seed' | 'difficulty'>): Road =>
  ROADS[s.race](s.seed, s.difficulty);

export interface Rival {
  z: number;
  x: number;
  v: number;
  /** Share of the top speed they can hold. */
  skill: number;
  lane: number;
}
export interface TrafficCar {
  z: number;
  x: number;
  v: number;
  /** Look of the vehicle (0-5), and whether you have passed it. */
  look: number;
  past: boolean;
}
export interface RaceState extends GameRun {
  game: 'race';
  race: RaceId;
  sky: RaceSky;
  z: number;
  x: number;
  y: number;
  v: number;
  vx: number;
  vy: number;
  /** 0-100. */
  nitro: number;
  boost: boolean;
  drifting: boolean;
  /** Drift or near-miss points not banked yet, and the chain. */
  chain: number;
  hot: number;
  hotAt: number;
  rivals: Rival[];
  cars: TrafficCar[];
  /** The next row of traffic, thing on the road and checkpoint. */
  row: number;
  next: number;
  got: number[];
  gate: number;
  left: number;
  place: number;
  near: number;
  drift: number;
  off: boolean;
  top: number;
}

/** The bend and height at a distance along the road (between pieces they blend). */
export function rcAt(road: Road, list: 'bend' | 'high', z: number): number {
  const xs = road[list];
  const p = Math.max(0, z) / RC_SEG;
  const i = Math.floor(p);
  const a = xs[i % xs.length]!;
  const b = xs[(i + 1) % xs.length]!;
  return a + (b - a) * (p - i);
}
/** Rivals that finish in front may be at most this many for a win. */
export const rcNeed = (d: Difficulty) => byLevel(d, 3, 3, 3, 2, 2, 1);
export const rcDriftGoal = (d: Difficulty) => byLevel(d, 900, 1600, 2400, 3300, 4300, 5400);
export const rcLaneX = (race: RaceId, k: number) => {
  const r = RACES[race];
  return ((k + 0.5) / r.lanes) * 2 * r.half - r.half;
};

const DT = STEP_MS / 1000;
const MAX_CARS = 14;

/** A row of traffic: always at least one lane open. */
function trafficRow(s: RaceState, r: RaceRules) {
  const rand = seededRandom((s.seed ^ (s.row * 0x9e3779b1)) >>> 0);
  const rank = difficultyRank(s.difficulty);
  const open = Math.floor(rand() * r.lanes);
  const most = byLevel(s.difficulty, 1, 1, 2, 2, 2, 3);
  let put = 0;
  for (let q = 0; q < r.lanes; q++) {
    const k = (q + s.row) % r.lanes;
    if (k === open || put >= most || s.cars.length >= MAX_CARS || rand() < 0.35) continue;
    s.cars.push({
      z: s.z + 190 + rand() * 22,
      x: rcLaneX(s.race, k) + (rand() - 0.5) * 0.7,
      // Every lane has its own pace, the outer one is quickest.
      v: 15 + k * 3 + rank * 0.8,
      look: Math.floor(rand() * 6),
      past: false,
    });
    put++;
  }
  s.row++;
}

function crash(s: RaceState, r: RaceRules, keep: number) {
  s.v *= keep;
  s.hot = 0;
  s.chain = 0;
  if (r.lives > 1) hurt(s, s.x * 100, s.z, 80);
  else {
    s.wrong++;
    s.safe = s.tick + 40;
    happen(s, 'hurt', s.x * 100, s.z);
  }
}
function finish(s: RaceState, road: Road) {
  const d = s.difficulty;
  const r = RACES[s.race];
  s.pts += s.hot;
  if (s.race === 'driftpass') s.drift += s.hot;
  s.hot = 0;
  let won = true;
  if (r.rivals && !r.traffic && !r.rocks) {
    won = s.place <= rcNeed(d);
    s.pts += Math.max(0, r.rivals + 1 - s.place) * 80 + (s.place === 1 ? 200 : 0);
  } else if (s.race === 'driftpass') won = s.drift >= rcDriftGoal(d);
  else if (s.race === 'timetrial') {
    const m = road.medals.findIndex((t) => s.tick <= t);
    // Harder levels ask for a better medal.
    won = m >= 0 && m <= byLevel(d, 2, 2, 1, 1, 0, 0);
    s.pts += m < 0 ? 0 : [900, 550, 300][m]!;
  } else s.pts += tickSecs(s.left) * 10 + s.lives * 50 + (r.rivals ? (r.rivals + 1 - s.place) * 60 : 0); // prettier-ignore
  s.over = won ? 'won' : 'lost';
  happen(s, won ? 'stage' : 'lost', s.x * 100, s.z);
}

function step(s: RaceState) {
  const r = RACES[s.race];
  const road = rcRoad(s);
  const wet = s.sky === 'rain' ? 1 : s.sky === 'snow' ? 2 : 0;
  // A rolling start after the lights: nobody moves for the first two seconds.
  if (s.tick < 100) {
    if (s.tick === 1 || s.tick === 50) happen(s, 'tock', 0, s.tick);
    if (s.tick === 99) happen(s, 'stage', 0, s.tick);
    return;
  }
  const left = !!(s.keys & KEY.left);
  const right = !!(s.keys & KEY.right);
  const dir = (right ? 1 : 0) - (left ? 1 : 0);
  const brake = !!(s.keys & KEY.down);
  const air = s.y > 0;
  const curve = rcAt(road, 'bend', s.z);
  s.off = !air && Math.abs(s.x) > r.half - r.carW * 0.4;
  s.boost = !!(s.keys & KEY.up) && s.nitro > 0 && !brake && !s.off;
  if (s.boost) s.nitro = Math.max(0, s.nitro - 30 * DT);
  s.drifting = brake && dir !== 0 && s.v > 20 && !air && !s.off;

  let top = s.top * (s.boost ? 1.28 : 1) * (s.off ? r.verge : 1);
  // Close behind a rival you are pulled along.
  if (r.rivals && s.rivals.some((o) => o.z - s.z > 3 && o.z - s.z < 16 && Math.abs(o.x - s.x) < 1.5)) top *= 1.05; // prettier-ignore
  if (s.drifting) s.v -= (r.drift ? 5 : 8) * DT;
  else if (brake) s.v -= 28 * DT;
  else if (s.v < top) s.v += r.acc * (s.boost ? 1.8 : 1) * (1 - (s.v / top) * (s.v / top)) * DT;
  if (s.v > top) s.v -= Math.min(s.v - top, (s.off ? 34 : 12) * DT);
  s.v = Math.max(0, s.v);

  const grip = s.drifting ? 0.05 : [0.15, 0.085, 0.06][wet]!;
  const want = air ? s.vx : dir * r.steer * Math.min(1, s.v / 18) * (s.drifting ? 1.45 : 1);
  s.vx += (want - s.vx) * grip;
  // Bends push you to the outside; a wet road pushes harder.
  if (!air) s.x -= curve * s.v * s.v * [0.34, 0.4, 0.46][wet]! * (s.drifting ? 0.72 : 1) * DT;
  s.x += s.vx * DT;
  const edge = r.half + 2.4;
  if (Math.abs(s.x) > edge) {
    // The barrier.
    s.x = s.x > 0 ? edge : -edge;
    s.vx = -s.vx * 0.3;
    if (s.tick >= s.safe && s.v > 24) {
      s.v *= 0.72;
      s.hot = 0;
      s.chain = 0;
      s.wrong++;
      s.safe = s.tick + 30;
      happen(s, 'block', s.x * 100, s.z);
    }
  }
  const from = s.z;
  s.z += s.v * DT;
  if (s.y > 0 || s.vy > 0) {
    s.y += s.vy * DT;
    s.vy -= 26 * DT;
    if (s.y <= 0) {
      s.y = 0;
      s.vy = 0;
      s.pts += 30;
      s.right++;
      happen(s, 'land', s.x * 100, s.z);
    }
  }

  // Points for style: drifting (all races; the drift game banks them), near misses.
  if (s.drifting && Math.abs(s.vx) > 3) {
    const sharp = Math.abs(curve) > 0.002 ? 1.6 : 0.5;
    if (r.drift) s.hot += Math.round(s.v * sharp * 0.045 * (1 + Math.min(4, s.chain) * 0.25) * 10) / 10; // prettier-ignore
    s.nitro = Math.min(100, s.nitro + 9 * DT);
    s.hotAt = s.tick;
  } else if (s.hot && s.tick - s.hotAt > 45) {
    const pts = Math.round(s.hot);
    s.pts += pts;
    if (r.drift) s.drift += pts;
    s.chain = Math.min(8, s.chain + 1);
    s.right++;
    s.hot = 0;
    happen(s, 'clean', pts, s.z);
  } else if (s.chain && s.tick - s.hotAt > 260) s.chain = 0;

  // Things on the road.
  while (s.next < road.things.length && road.things[s.next]!.z < from - 4) s.next++;
  for (let i = s.next; i < road.things.length; i++) {
    const o = road.things[i]!;
    if (o.z > s.z + 3) break;
    if (o.z < from - 2.4 || s.got.includes(i)) continue;
    const solid = o.k === 'rock' || o.k === 'cone';
    const reach = r.carW + (solid ? (o.k === 'rock' ? 0.8 : 0.35) : o.k === 'ramp' ? 1.7 : 1.2);
    if (Math.abs(o.x - s.x) > reach || (solid && s.y > 0.9) || (o.k === 'ramp' && s.y > 0))
      continue;
    if (solid && s.tick < s.safe) continue;
    s.got.push(i);
    if (s.got.length > 40) s.got.shift();
    if (o.k === 'coin') {
      s.coins++;
      s.pts += 10;
      s.right++;
      happen(s, 'coin', o.x * 100, o.z);
    } else if (o.k === 'nitro') {
      s.nitro = Math.min(100, s.nitro + 45);
      s.right++;
      happen(s, 'air', o.x * 100, o.z);
    } else if (o.k === 'heal') {
      s.lives = Math.min(r.lives + 1, s.lives + 1);
      s.right++;
      happen(s, 'heart', o.x * 100, o.z);
    } else if (o.k === 'ramp') {
      if (s.v > 14) {
        s.vy = 5 + s.v * 0.09;
        s.y = 0.01;
        happen(s, 'jump', o.x * 100, o.z);
      }
    } else if (o.k === 'cone') {
      s.v *= 0.8;
      s.wrong++;
      happen(s, 'miss', o.x * 100, o.z);
    } else {
      crash(s, r, 0.35);
      if (s.over) return;
    }
  }

  // Rivals.
  for (const [i, o] of s.rivals.entries()) {
    const c = Math.abs(rcAt(road, 'bend', o.z + 20));
    const gap = s.z - o.z;
    // Nobody disappears over the horizon: far behind they push, far in front they ease off.
    const tie = gap > 60 ? 1.05 : gap < -90 ? byLevel(s.difficulty, 0.86, 0.9, 0.94, 0.96, 0.98, 1) : 1; // prettier-ignore
    const goal = s.top * o.skill * tie * (1 - Math.min(0.24, c * 14));
    o.v += Math.max(-24 * DT, Math.min(r.acc * 0.95 * DT, goal - o.v));
    const block =
      s.rivals.some((q, j) => j !== i && q.z - o.z > 0 && q.z - o.z < 14 && Math.abs(q.x - o.x) < 2) ||
      (s.z - o.z > 0 && s.z - o.z < 14 && Math.abs(s.x - o.x) < 2) ||
      s.cars.some((q) => q.z - o.z > -2 && q.z - o.z < 34 && Math.abs(q.x - o.x) < 2); // prettier-ignore
    if (block && (s.tick + i * 7) % 30 === 0) o.lane = (o.lane + 1 + ((s.tick + i) % 2)) % r.lanes;
    const lx = rcLaneX(s.race, o.lane) + ((i % 3) - 1) * 0.5;
    o.x += Math.max(-7 * DT, Math.min(7 * DT, lx - o.x));
    o.z += o.v * DT;
    // Cars touch: whoever is behind is slowed, and both are pushed apart.
    if (s.y < 1 && Math.abs(o.z - s.z) < r.carL * 2 - 0.3 && Math.abs(o.x - s.x) < r.carW * 2) {
      const side = s.x >= o.x ? 1 : -1;
      s.x += side * 0.12;
      o.x -= side * 0.12;
      if (o.z > s.z && s.v > o.v) {
        s.v = Math.max(6, o.v * 0.86);
        if (s.tick >= s.safe) {
          s.safe = s.tick + 25;
          s.wrong++;
          happen(s, 'block', s.x * 100, s.z);
        }
      } else if (o.z <= s.z && o.v > s.v) o.v = s.v * 0.86;
    }
  }
  const place = 1 + s.rivals.filter((o) => o.z > s.z).length;
  if (place < s.place) {
    s.right++;
    happen(s, 'gate', place, s.z);
  }
  s.place = place;

  // Traffic.
  if (r.traffic) {
    const every = byLevel(s.difficulty, 105, 88, 74, 64, 56, 48);
    if (s.z > s.row * every && s.z < road.goal - 260) trafficRow(s, r);
    for (const o of s.cars) {
      o.z += o.v * DT;
      const dz = o.z - s.z;
      const dx = Math.abs(o.x - s.x);
      const long = o.look === 5 ? 4.4 : 2.2;
      const touch = r.carW + (o.look === 5 ? 1.25 : 0.95) - 0.12;
      if (dz < long + r.carL - 0.3 && dz > -long - r.carL + 0.3 && dx < touch) {
        if (s.tick < s.safe) continue;
        o.past = true;
        o.v = Math.max(o.v, s.v * 0.8);
        crash(s, r, 0.3);
        if (s.over) return;
      } else if (!o.past && dz < 0) {
        o.past = true;
        if (dx < touch + 1.25 && s.v > 30) {
          s.near++;
          s.chain = Math.min(8, s.chain + 1);
          s.hotAt = s.tick;
          s.pts += 15 * s.chain;
          s.nitro = Math.min(100, s.nitro + 7);
          s.right++;
          happen(s, 'near', s.chain, s.z);
        } else s.pts += 3;
      }
    }
    if (s.cars.some((o) => o.z < s.z - 30)) s.cars = s.cars.filter((o) => o.z >= s.z - 30);
  }

  // Checkpoints and the clock.
  if (s.gate < road.gates.length && s.z >= road.gates[s.gate]!) {
    s.gate++;
    s.left += road.bonus;
    s.pts += 100;
    happen(s, 'flag', s.gate, s.z);
  } else if (!road.gates.length && RACES[s.race].laps > 1) {
    const lap = Math.floor(s.z / (road.goal / RACES[s.race].laps));
    if (lap > s.gate && s.z < road.goal) {
      s.gate = lap;
      happen(s, 'flag', lap + 1, s.z);
    }
  }
  s.left--;
  if (s.z >= road.goal) finish(s, road);
  else if (s.left <= 0) {
    s.over = 'lost';
    happen(s, 'lost', 0, s.z);
  }
}

const kmh = (v: number) => Math.round(v * 3.6);
export const rcSpeed = (s: Pick<RaceState, 'v'>) => kmh(s.v);
const ORD = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
export const rcPlace = (n: number) => ORD[n] ?? `${n}th`;
export const rcClock = (ticks: number) => {
  const t = Math.max(0, ticks) * STEP_MS;
  return `${Math.floor(t / 60_000)}:${String(Math.floor(t / 1000) % 60).padStart(2, '0')}.${Math.floor((t % 1000) / 100)}`;
};
const raceTime = (s: RaceState) => rcClock(s.tick - 100);

function summary(s: RaceState): string {
  if (s.race === 'driftpass') return `${Math.round(s.drift)} of ${rcDriftGoal(s.difficulty)} drift points`; // prettier-ignore
  if (s.race === 'timetrial') return s.over ? `Finished in ${raceTime(s)}` : `Lap ${s.gate + 1}`;
  const share = Math.min(100, Math.floor((s.z / rcRoad(s).goal) * 100));
  if (RACES[s.race].traffic || RACES[s.race].rocks)
    return s.over === 'won' ? `Reached the finish with ${s.near} near miss${s.near === 1 ? "" : "es"}` : `${share}% of the way`;
  return s.over ? `Finished ${rcPlace(s.place)}` : `${rcPlace(s.place)} of ${s.rivals.length + 1}`;
} // prettier-ignore

const race = (id: RaceId, sky: RaceSky): SoloRules<RaceState> =>
  realtime<RaceState>({
    create(seed, d) {
      const r = RACES[id];
      const road = ROADS[id](seed, d);
      const skills = [1.0, 0.985, 0.965, 0.94, 0.92, 0.9, 0.88];
      const base = byLevel(d, 0.8, 0.86, 0.92, 0.97, 1.01, 1.05);
      return {
        ...newRun(seed, d, r.lives),
        game: 'race',
        race: id,
        sky,
        z: 0,
        x: 0,
        y: 0,
        v: 0,
        vx: 0,
        vy: 0,
        nitro: 40,
        boost: false,
        drifting: false,
        chain: 0,
        hot: 0,
        hotAt: 0,
        rivals: Array.from({ length: r.rivals }, (_, i) => ({
          z: 9 + (r.rivals - 1 - i) * 7,
          x: rcLaneX(id, i % r.lanes),
          v: 0,
          skill: base * skills[r.rivals - 1 - i]!,
          lane: i % r.lanes,
        })),
        cars: [],
        row: 1,
        next: 0,
        got: [],
        gate: 0,
        left: road.ticks,
        place: r.rivals + 1,
        near: 0,
        drift: 0,
        off: false,
        // Wet and snowy roads are a little slower for everyone.
        top: r.top * (sky === 'snow' ? 0.88 : sky === 'rain' ? 0.94 : 1),
      };
    },
    step,
    summary,
    stats: (s) => [
      { label: 'Speed', value: `${kmh(s.v)} km/h` },
      { label: 'Points', value: String(s.pts) },
      ...(s.rivals.length ? [{ label: 'Place', value: rcPlace(s.place) }] : []),
      { label: 'Time left', value: `${tickSecs(s.left)}s` },
    ],
  });

/** Rules by id: `cityrace` and `cityrace/day` are the same dry daytime race. */
export const RACING_RULES: Record<string, SoloRules> = Object.fromEntries(
  RACE_IDS.flatMap((id) => [
    [id, race(id, 'day') as SoloRules],
    ...RACE_SKIES.map((k) => [`${id}/${k.id}`, race(id, k.id) as SoloRules] as const),
  ]),
);
