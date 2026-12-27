/**
 * Action games (docs/games-action.md): Temple Dash, Star Voyager, Sky Bounce and Storm Survivor.
 * All art and names are original.
 *
 * Same contract as the adventure games: the device plays and logs, the server replays the log
 * once at the end. Fixed 20 ms steps and only + − × ÷ and square roots, so every device agrees.
 * Distances are metres.
 */
import {
  KEY,
  TICKS_PER_SEC,
  happen,
  hurt,
  newRun,
  realtime,
  remember,
  sweep,
  tickSecs,
  type GameRun,
} from './games-adventure.js';
import { seededRandom } from './games-rules.js';
import { byLevel, difficultyRank, type Difficulty, type SoloRules } from './games-solo.js';

export const ACTION_IDS = ['templedash', 'starvoyager', 'skybounce', 'stormsurvivor'] as const;
export type ActionId = (typeof ACTION_IDS)[number];
const DT = 0.02;
const near = (a: number, b: number, r: number) => Math.abs(a - b) < r;
const towards = (a: number, b: number, step: number) =>
  a < b ? Math.min(b, a + step) : Math.max(b, a - step);
const hearts = (n: number) => '♥'.repeat(Math.max(0, n)) || '0';
/** Coins in a row are worth more, up to five times. */
const chainOf = (n: number) => Math.min(5, 1 + Math.floor(n / 8));

// =============================================================== Temple Dash

export const DASH_THEMES = [
  { id: 'jungle', title: 'Jungle ruins', emoji: '🌴', blurb: 'Mossy steps and hanging vines' },
  { id: 'canyon', title: 'Red canyon', emoji: '🏜️', blurb: 'A causeway over the desert' },
  { id: 'frost', title: 'Frost temple', emoji: '❄️', blurb: 'Blue ice under the northern lights' },
] as const;
export type DashTheme = (typeof DASH_THEMES)[number]['id'];

export const DASH = {
  /** Middle of each of the three lanes. */
  lanes: [-2.2, 0, 2.2],
  gravity: 32,
  jump: 11.6,
  slide: 34,
  /** Heights: what a low wall needs, and how low a beam hangs. */
  low: 0.9,
  beam: 1.1,
} as const;
/** What stands in one lane of a row: clear, a low wall (jump), a beam (slide) or a full pillar. */
export type DashBlock = 0 | 'low' | 'beam' | 'pillar';
export type DashThing = {
  k: 'coin' | 'gem' | 'magnet' | 'shield' | 'double' | 'heart';
  z: number;
  lane: number;
  y: number;
};
export interface DashCourse {
  rows: { z: number; lanes: [DashBlock, DashBlock, DashBlock] }[];
  /** Missing pieces of the path: jump over them. */
  pits: { z: number; len: number }[];
  things: DashThing[];
  goal: number;
}
export interface DashState extends GameRun {
  game: 'templedash';
  theme: DashTheme;
  z: number;
  v: number;
  lane: number;
  x: number;
  y: number;
  vy: number;
  /** Steps left of a slide; and whether one was asked for in the air. */
  slide: number;
  got: number[];
  /** Rows already passed or hit. */
  row: number;
  next: number;
  chain: number;
  best: number;
  magnet: number;
  shield: number;
  double: number;
  /** Fell into a pit: steps until back on the path. */
  fall: number;
}
const dashSpeed = (d: Difficulty) => byLevel(d, 10, 11.5, 13, 14.5, 16, 18);
export const dashCourse = remember((seed: number, d: Difficulty): DashCourse => {
  const rand = seededRandom((seed ^ 0x7e3a11) >>> 0);
  const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const goal = byLevel(d, 640, 820, 1000, 1200, 1400, 1650);
  const rows: DashCourse['rows'] = [];
  const pits: DashCourse['pits'] = [];
  const things: DashThing[] = [];
  const beat = dashSpeed(d) * byLevel(d, 1.7, 1.45, 1.25, 1.1, 1, 0.92);
  let lane = 1;
  let z = 34;
  let n = 0;
  while (z < goal - 24) {
    const pit = n > 3 && rand() < byLevel(d, 0.08, 0.12, 0.15, 0.17, 0.18, 0.2);
    // Where the coins lead: at most one lane over, so the way through is always reachable.
    const to = Math.max(0, Math.min(2, lane + int(-1, 1)));
    let hop = false;
    if (pit) {
      pits.push({ z, len: byLevel(d, 3, 3.4, 3.8, 4.2, 4.6, 5) });
      hop = true;
    } else {
      const blocks = byLevel(d, 1, 2, 2, 2, 3, 3);
      const lanes: [DashBlock, DashBlock, DashBlock] = [0, 0, 0];
      for (let i = 0; i < blocks; i++) {
        const at = int(0, 2);
        const pick = rand();
        const full = at !== to && pick < 0.45;
        lanes[at] = full ? 'pillar' : rand() < 0.55 ? 'low' : 'beam';
      }
      rows.push({ z, lanes });
      hop = lanes[to] === 'low';
    }
    // Coins up to and over the row, following the way through.
    const trail = int(4, 6);
    for (let i = 0; i < trail; i++) {
      const off = (i - (trail - 1) / 2) * 1.7;
      const lift = hop ? Math.max(0, 1.7 - (off * off) / 7) : 0;
      if (rand() < 0.94) things.push({ k: 'coin', z: z + off, lane: to, y: 0.6 + lift });
    }
    if (n % 7 === 5) {
      const pick = rand();
      const k = pick < 0.3 ? 'magnet' : pick < 0.58 ? 'shield' : pick < 0.84 ? 'double' : 'heart';
      things.push({ k, z: z + beat / 2, lane: int(0, 2), y: 0.9 });
    } else if (n % 5 === 3) things.push({ k: 'gem', z: z + beat / 2, lane: int(0, 2), y: 0.9 });
    lane = to;
    z += beat * (0.9 + rand() * 0.35);
    n++;
  }
  things.sort((a, b) => a.z - b.z);
  return { rows, pits, things, goal };
});
const dash = (theme: DashTheme): SoloRules<DashState> =>
  realtime<DashState>({
    create: (seed, d) => ({
      ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 2, 1)),
      game: 'templedash',
      theme,
      z: 0,
      v: dashSpeed(d) * 0.8,
      lane: 1,
      x: 0,
      y: 0,
      vy: 0,
      slide: 0,
      got: [],
      row: 0,
      next: 0,
      chain: 0,
      best: 0,
      magnet: 0,
      shield: 0,
      double: 0,
      fall: 0,
    }),
    // One press is one move, so a quick tap is never lost between two steps.
    act(s, a) {
      if (a.go === 'left' || a.go === 'right') {
        const to = s.lane + (a.go === 'left' ? -1 : 1);
        if (to >= 0 && to <= 2 && !s.fall) {
          s.lane = to;
          happen(s, 'step', s.x * 100, s.z);
        }
        return true;
      }
      if (a.go === 'jump') {
        if (s.y <= 0 && !s.fall) {
          s.vy = DASH.jump;
          s.slide = 0;
          happen(s, 'jump', s.x * 100, s.z);
        }
        return true;
      }
      if (a.go === 'slide') {
        if (!s.fall) {
          // In the air this pulls you down first.
          if (s.y > 0) s.vy = Math.min(s.vy, -14);
          s.slide = DASH.slide;
          happen(s, 'hop', s.x * 100, s.z);
        }
        return true;
      }
      return false;
    },
    step(s) {
      const course = dashCourse(s.seed, s.difficulty);
      const crash = () => {
        if (s.tick < s.safe) return;
        s.chain = 0;
        if (s.shield) {
          s.shield = 0;
          s.safe = s.tick + 60;
          happen(s, 'block', s.x * 100, s.z);
        } else {
          hurt(s, s.x * 100, s.z, 95);
          s.v *= 0.6;
        }
      };
      s.v = Math.min(dashSpeed(s.difficulty) * (1 + s.z / course.goal / 4), s.v + 5 * DT);
      if (s.magnet) s.magnet--;
      if (s.double) s.double--;
      if (s.fall) {
        // Back on the path after a short fall, past the hole.
        if (--s.fall === 0) {
          const pit = course.pits.find((p) => s.z < p.z + p.len + 1 && s.z > p.z - 2);
          if (pit) s.z = pit.z + pit.len + 1;
          s.y = 0;
          s.vy = 0;
          s.v = dashSpeed(s.difficulty) * 0.7;
          s.safe = s.tick + 80;
        }
        return;
      }
      s.z += s.v * DT;
      s.x = towards(s.x, DASH.lanes[s.lane]!, 15 * DT);
      const pit = course.pits.find((p) => s.z > p.z && s.z < p.z + p.len);
      if (s.y > 0 || s.vy > 0) {
        s.vy -= DASH.gravity * DT;
        s.y += s.vy * DT;
        if (s.y <= 0) {
          s.y = 0;
          s.vy = 0;
          happen(s, 'land', s.x * 100, s.z);
        }
      } else {
        if (s.slide) s.slide--;
        if (pit) {
          if (s.shield || s.tick < s.safe) {
            // A shield (or just having been hurt) springs you out of the hole.
            if (s.tick >= s.safe) {
              s.shield = 0;
              happen(s, 'block', s.x * 100, s.z);
            }
            s.vy = 8;
            s.y = 0.05;
          } else {
            hurt(s, s.x * 100, s.z, 95);
            s.chain = 0;
            s.fall = 40;
            return;
          }
        }
      }
      // Rows: what stands in the lane you are in.
      while (s.row < course.rows.length && s.z > course.rows[s.row]!.z + 0.6) {
        s.row++;
        s.right++;
        s.pts += 5;
      }
      const row = course.rows[s.row];
      if (row && s.z > row.z - 0.7) {
        for (const [i, b] of row.lanes.entries()) {
          if (!b || !near(s.x, DASH.lanes[i]!, 1.3)) continue;
          const through = b === 'low' ? s.y > DASH.low : b === 'beam' ? s.slide > 0 && s.y < 0.3 : false; // prettier-ignore
          if (!through) crash();
          if (s.over) return;
        }
      }
      // Things to pick up.
      while (s.next < course.things.length && course.things[s.next]!.z < s.z - 2) s.next++;
      for (let i = s.next; i < course.things.length && course.things[i]!.z < s.z + 7; i++) {
        const o = course.things[i]!;
        if (s.got.includes(i)) continue;
        const pull = s.magnet && (o.k === 'coin' || o.k === 'gem');
        if (!pull && (!near(o.z, s.z, 0.9) || !near(DASH.lanes[o.lane]!, s.x, 1.15) || !near(o.y, s.y + 0.8, 1.15))) continue; // prettier-ignore
        s.got.push(i);
        if (o.k === 'coin' || o.k === 'gem') {
          s.coins += o.k === 'gem' ? 5 : 1;
          s.chain++;
          s.best = Math.max(s.best, s.chain);
          s.pts += (o.k === 'gem' ? 50 : 10) * chainOf(s.chain) * (s.double ? 2 : 1);
          happen(s, o.k, s.x * 100, i);
        } else if (o.k === 'heart') {
          s.lives = Math.min(5, s.lives + 1);
          happen(s, 'heart', s.x * 100, i);
        } else {
          if (o.k === 'shield') s.shield = 1;
          else s[o.k] = 8 * TICKS_PER_SEC;
          happen(s, o.k, s.x * 100, i);
        }
      }
      if (s.got.length > 60) s.got = s.got.filter((i) => i >= s.next);
      if (s.z >= course.goal) {
        s.over = 'won';
        s.pts += 400 + s.lives * 150;
        happen(s, 'stage', s.x * 100, s.z);
      }
    },
    summary: (s) => {
      const g = dashCourse(s.seed, s.difficulty).goal;
      return s.over === 'won' ? `Out of the temple with ${s.coins} coins` : `${Math.floor(Math.min(s.z, g))} of ${g} m`; // prettier-ignore
    },
    stats: (s) => [
      { label: 'Points', value: String(s.pts) },
      { label: 'Coins', value: String(s.coins) },
      { label: 'Best run of coins', value: String(s.best) },
      { label: 'Lives', value: hearts(s.lives) },
    ],
  });

// =============================================================== Star Voyager

export const VOYAGE = { w: 9, h: 5.2, ship: 0.8, ring: 2.3 } as const;
export type VoyageThing = {
  k: 'ring' | 'rock' | 'crystal' | 'shield' | 'heart' | 'boost';
  z: number;
  x: number;
  y: number;
  r: number;
  /** Drifts from side to side by this much. */
  span: number;
  v: number;
};
export interface VoyageCourse {
  things: VoyageThing[];
  goal: number;
  rings: number;
}
export interface VoyageState extends GameRun {
  game: 'starvoyager';
  z: number;
  v: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  next: number;
  got: number[];
  rings: number;
  chain: number;
  best: number;
  shield: number;
  boost: number;
}
const voyageSpeed = (d: Difficulty) => byLevel(d, 20, 24, 28, 32, 37, 42);
export const voyageCourse = remember((seed: number, d: Difficulty): VoyageCourse => {
  const rand = seededRandom((seed ^ 0x51a7e) >>> 0);
  const goal = byLevel(d, 1400, 1800, 2200, 2700, 3200, 3800);
  const things: VoyageThing[] = [];
  let [x, y] = [0, 0];
  let z = 70;
  let n = 0;
  const still = { span: 0, v: 0 };
  while (z < goal - 60) {
    const gap = voyageSpeed(d) * 1.75;
    const nx = Math.max(-6.5, Math.min(6.5, x + (rand() - 0.5) * 11));
    const ny = Math.max(-3.2, Math.min(3.2, y + (rand() - 0.5) * 6));
    things.push({ k: 'ring', z, x: nx, y: ny, r: byLevel(d, 2.7, 2.5, 2.3, 2.1, 1.9, 1.75), ...still }); // prettier-ignore
    // Crystals lead from one ring to the next.
    for (const q of [0.3, 0.5, 0.7]) things.push({ k: 'crystal', z: z - gap * (1 - q), x: x + (nx - x) * q, y: y + (ny - y) * q, r: 0.6, ...still }); // prettier-ignore
    for (let i = 0; i < byLevel(d, 2, 3, 4, 5, 6, 8); i++) {
      const rz = z - gap * rand();
      const q = 1 - (z - rz) / gap;
      const [px, py] = [x + (nx - x) * q, y + (ny - y) * q];
      const r = 0.8 + rand() * 1.1;
      const rx = (rand() - 0.5) * VOYAGE.w * 2;
      const ry = (rand() - 0.5) * VOYAGE.h * 2;
      const moves = rand() < byLevel(d, 0, 0.1, 0.2, 0.3, 0.4, 0.5);
      const span = moves ? 2 + rand() * 3 : 0;
      // The way through stays open: no rock near the line between two rings.
      if (Math.abs(rx + span / 2 - px) < r + span / 2 + 2 && Math.abs(ry - py) < r + 1.9) continue;
      things.push({ k: 'rock', z: rz, x: rx, y: ry, r, span, v: 0.03 + rand() * 0.04 });
    }
    if (n % 6 === 4) {
      const pick = rand();
      things.push({ k: pick < 0.45 ? 'shield' : pick < 0.8 ? 'boost' : 'heart', z: z + gap / 2, x: (rand() - 0.5) * 10, y: (rand() - 0.5) * 6, r: 0.9, ...still }); // prettier-ignore
    }
    [x, y] = [nx, ny];
    z += gap;
    n++;
  }
  things.sort((a, b) => a.z - b.z);
  return { things, goal, rings: n };
});
/** Where a drifting rock is now. */
export const voyageX = (o: VoyageThing, tick: number) => o.x + sweep(o.span, o.v, tick);
/** Rings needed to win: half on Beginner, nine in ten on Impossible. */
export const voyageNeed = (s: Pick<VoyageState, 'seed' | 'difficulty'>) =>
  Math.ceil(voyageCourse(s.seed, s.difficulty).rings * byLevel(s.difficulty, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85)); // prettier-ignore
export const starvoyager: SoloRules<VoyageState> = realtime<VoyageState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 4, 3, 3, 2)),
    game: 'starvoyager',
    z: 0,
    v: voyageSpeed(d),
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    next: 0,
    got: [],
    rings: 0,
    chain: 0,
    best: 0,
    shield: 0,
    boost: 0,
  }),
  step(s) {
    const c = voyageCourse(s.seed, s.difficulty);
    if (s.boost) s.boost--;
    const top = voyageSpeed(s.difficulty) * (1 + (s.z / c.goal) * 0.3) * (s.boost ? 1.45 : 1);
    s.v = towards(s.v, top, 14 * DT);
    const dx = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
    const dy = (s.keys & KEY.up ? 1 : 0) - (s.keys & KEY.down ? 1 : 0);
    const go = 11 + difficultyRank(s.difficulty);
    s.vx = towards(s.vx, dx * go, 60 * DT);
    s.vy = towards(s.vy, dy * go * 0.8, 60 * DT);
    s.x = Math.max(-VOYAGE.w, Math.min(VOYAGE.w, s.x + s.vx * DT));
    s.y = Math.max(-VOYAGE.h, Math.min(VOYAGE.h, s.y + s.vy * DT));
    const was = s.z;
    s.z += s.v * DT;
    while (s.next < c.things.length && c.things[s.next]!.z < s.z - 6) s.next++;
    for (let i = s.next; i < c.things.length; i++) {
      const o = c.things[i]!;
      if (o.z > s.z + 3) break;
      if (s.got.includes(i)) continue;
      const [gx, gy] = [voyageX(o, s.tick) - s.x, o.y - s.y];
      const away = gx * gx + gy * gy;
      if (o.k === 'ring') {
        if (!(was < o.z && s.z >= o.z)) continue;
        s.got.push(i);
        if (away < o.r * o.r) {
          s.rings++;
          s.chain++;
          s.right++;
          s.best = Math.max(s.best, s.chain);
          s.pts += 40 * Math.min(5, s.chain) * (s.boost ? 2 : 1);
          happen(s, 'gate', s.chain, i);
        } else {
          s.chain = 0;
          s.wrong++;
          happen(s, 'miss', 0, i);
        }
        continue;
      }
      if (Math.abs(o.z - s.z) > (o.k === 'rock' ? o.r : 1.4)) continue;
      const reach = o.r + (o.k === 'rock' ? VOYAGE.ship * 0.75 : VOYAGE.ship * 1.3);
      if (away > reach * reach) continue;
      if (o.k === 'rock') {
        if (s.tick < s.safe) continue;
        s.chain = 0;
        s.got.push(i);
        if (s.shield) {
          s.shield = 0;
          s.safe = s.tick + 40;
          happen(s, 'block', 0, i);
        } else hurt(s, 0, i, 80);
        if (s.over) return;
      } else {
        s.got.push(i);
        if (o.k === 'crystal') {
          s.coins++;
          s.pts += s.boost ? 20 : 10;
          happen(s, 'gem', 0, i);
        } else if (o.k === 'heart') {
          s.lives = Math.min(5, s.lives + 1);
          happen(s, 'heart', 0, i);
        } else if (o.k === 'shield') {
          s.shield = 1;
          happen(s, 'shield', 0, i);
        } else {
          s.boost = 5 * TICKS_PER_SEC;
          happen(s, 'air', 0, i);
        }
      }
    }
    if (s.got.length > 60) s.got = s.got.filter((i) => i >= s.next);
    if (s.z >= c.goal) {
      const won = s.rings >= voyageNeed(s);
      s.over = won ? 'won' : 'lost';
      s.pts += s.lives * 100 + (won ? 400 : 0);
      happen(s, won ? 'stage' : 'lost', 0, 0);
    }
  },
  summary: (s) => {
    const need = voyageNeed(s);
    return s.over === 'won' ? `Docked with ${s.rings} rings` : `${s.rings} of ${need} rings`;
  },
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Rings', value: `${s.rings}/${voyageNeed(s)}` },
    { label: 'Best run', value: String(s.best) },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Sky Bounce

export const BOUNCE = { w: 6, gravity: 30, hop: 14.4, spring: 23, body: 0.45 } as const;
export type Ledge = {
  y: number;
  x: number;
  /** Half its width. */
  w: number;
  k: 'solid' | 'move' | 'crack' | 'spring';
  span: number;
  v: number;
};
export interface BounceCourse {
  ledges: Ledge[];
  stars: { x: number; y: number; big: boolean }[];
  /** Little storm clouds that drift: bounce on one from above, or go round. */
  foes: { x: number; y: number; span: number; v: number }[];
  goal: number;
  ticks: number;
}
export interface BounceState extends GameRun {
  game: 'skybounce';
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Highest so far, and the last solid ledge (where you come back). */
  top: number;
  from: number;
  /** Ledges that broke, stars taken and clouds popped. */
  gone: number[];
  got: number[];
  popped: number[];
  chain: number;
  best: number;
}
export const bounceCourse = remember((seed: number, d: Difficulty): BounceCourse => {
  const rand = seededRandom((seed ^ 0xb0b0) >>> 0);
  const goal = byLevel(d, 110, 140, 170, 200, 230, 260);
  const ledges: Ledge[] = [{ y: 0, x: 0, w: 6, k: 'solid', span: 0, v: 0 }];
  const stars: BounceCourse['stars'] = [];
  const foes: BounceCourse['foes'] = [];
  let y = 0;
  let x = 0;
  let crack = false;
  while (y < goal) {
    y += byLevel(d, 1.5, 1.7, 1.9, 2.1, 2.25, 2.4) + rand() * 0.5;
    x = Math.max(-4.8, Math.min(4.8, x + (rand() - 0.5) * byLevel(d, 5, 6, 7, 8, 8.5, 9)));
    const w = byLevel(d, 1.25, 1.1, 1, 0.9, 0.82, 0.75);
    const pick = rand();
    const hard = byLevel(d, 0.12, 0.2, 0.3, 0.38, 0.45, 0.52);
    // Never two breaking ledges in a row: there is always one to stand on again.
    const k: Ledge['k'] = pick < 0.07 ? 'spring' : pick < 0.07 + hard / 2 ? 'move' : pick < 0.07 + hard && !crack ? 'crack' : 'solid'; // prettier-ignore
    crack = k === 'crack';
    const span = k === 'move' ? 2 + rand() * 2 : 0;
    ledges.push({ y, x: k === 'move' ? Math.max(-5, Math.min(5 - span, x - span / 2)) : x, w, k, span, v: 0.025 + rand() * 0.03 }); // prettier-ignore
    if (rand() < 0.55) stars.push({ x, y: y + 1.3, big: rand() < 0.15 });
    if (k === 'spring') for (const q of [3, 4.4, 5.8]) stars.push({ x, y: y + q, big: false });
    if (y > 14 && rand() < byLevel(d, 0.03, 0.05, 0.08, 0.1, 0.13, 0.16)) foes.push({ x: -5 + rand() * 5, y: y + 1.2, span: 3 + rand() * 3, v: 0.03 + rand() * 0.03 }); // prettier-ignore
  }
  return { ledges, stars, foes, goal, ticks: byLevel(d, 110, 110, 110, 115, 120, 125) * TICKS_PER_SEC }; // prettier-ignore
});
export const ledgeX = (o: { x: number; span: number; v: number }, tick: number) =>
  o.x + sweep(o.span, o.v, tick);
export const skybounce: SoloRules<BounceState> = realtime<BounceState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 2, 2)),
    game: 'skybounce',
    x: 0,
    y: 0.01,
    vx: 0,
    vy: BOUNCE.hop,
    top: 0,
    from: 0,
    gone: [],
    got: [],
    popped: [],
    chain: 0,
    best: 0,
  }),
  step(s) {
    const c = bounceCourse(s.seed, s.difficulty);
    const dir = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
    s.vx = towards(s.vx, dir * 9, 46 * DT);
    s.x += s.vx * DT;
    // Leave on one side, come in on the other.
    if (s.x > BOUNCE.w + 0.4) s.x -= BOUNCE.w * 2 + 0.8;
    if (s.x < -BOUNCE.w - 0.4) s.x += BOUNCE.w * 2 + 0.8;
    const was = s.y;
    s.vy = Math.max(-20, s.vy - BOUNCE.gravity * DT);
    s.y += s.vy * DT;
    s.top = Math.max(s.top, s.y);
    if (s.vy < 0)
      for (const [i, o] of c.ledges.entries()) {
        if (o.y > was + 0.05 || o.y < s.y || s.gone.includes(i)) continue;
        if (!near(ledgeX(o, s.tick), s.x, o.w + BOUNCE.body * 0.7)) continue;
        s.y = o.y;
        s.vy = o.k === 'spring' ? BOUNCE.spring : BOUNCE.hop;
        if (o.k === 'crack') s.gone.push(i);
        else if (i > s.from) {
          s.pts += (i - s.from) * 5;
          s.from = i;
          s.right++;
        }
        happen(s, o.k === 'spring' ? 'air' : o.k === 'crack' ? 'box' : 'hop', s.x * 100, s.y * 100);
        break;
      }
    for (const [i, o] of c.stars.entries()) {
      if (o.y > s.y + 3) break;
      if (o.y < s.y - 2 || s.got.includes(i)) continue;
      if (!near(o.x, s.x, 0.95) || !near(o.y, s.y + 0.5, 0.95)) continue;
      s.got.push(i);
      s.coins++;
      s.chain++;
      s.best = Math.max(s.best, s.chain);
      s.pts += (o.big ? 40 : 10) * chainOf(s.chain * 2);
      happen(s, o.big ? 'gem' : 'coin', o.x * 100, o.y * 100);
    }
    for (const [i, o] of c.foes.entries()) {
      if (o.y > s.y + 3) break;
      if (o.y < s.y - 2 || s.popped.includes(i)) continue;
      const fx = ledgeX(o, s.tick);
      if (!near(fx, s.x, 0.95) || !near(o.y, s.y + 0.4, 0.8)) continue;
      if (s.vy < -2 && s.y > o.y - 0.1) {
        s.popped.push(i);
        s.vy = BOUNCE.hop * 1.15;
        s.pts += 60;
        happen(s, 'stomp', fx * 100, o.y * 100);
      } else if (s.tick >= s.safe) {
        s.chain = 0;
        hurt(s, s.x * 100, s.y * 100);
        s.vy = Math.min(s.vy, 4);
        if (s.over) return;
      }
    }
    // Fell out of the picture: back to the last firm ledge.
    if (s.y < s.top - 9.5) {
      hurt(s, s.x * 100, s.y * 100, 60);
      if (s.over) return;
      const o = c.ledges[s.from]!;
      s.x = ledgeX(o, s.tick);
      s.y = o.y + 0.01;
      s.top = o.y;
      s.vx = 0;
      s.vy = BOUNCE.hop;
      s.chain = 0;
      // Broken ledges grow back, so the way up is always there.
      s.gone = [];
    }
    if (s.y >= c.goal && s.vy > -20) {
      s.over = 'won';
      s.pts += 300 + s.lives * 150 + tickSecs(c.ticks - s.tick) * 5;
      happen(s, 'stage', s.x * 100, s.y * 100);
    } else if (s.tick >= c.ticks) {
      s.over = 'lost';
      happen(s, 'lost', s.x * 100, s.y * 100);
    }
  },
  summary: (s) => {
    const g = bounceCourse(s.seed, s.difficulty).goal;
    return s.over === 'won' ? `Above the clouds with ${s.coins} stars` : `${Math.floor(Math.max(0, s.top))} of ${g} m`; // prettier-ignore
  },
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Height', value: `${Math.floor(Math.max(0, s.top))} m` },
    { label: 'Stars', value: String(s.coins) },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Storm Survivor

export const STORM = { r: 11, me: 0.45, bolt: 1.7, warn: 48 } as const;
export type StormThing =
  /** Lightning: marks the ground at `at - warn`, strikes at `at`. */
  | { k: 'bolt'; x: number; y: number; at: number }
  /** A boulder rolling straight across. */
  | { k: 'rock'; x: number; y: number; vx: number; vy: number; r: number; at: number }
  /** A whirlwind that follows you for a while. */
  | { k: 'wind'; x: number; y: number; at: number };
export interface StormState extends GameRun {
  game: 'stormsurvivor';
  x: number;
  y: number;
  /** Which way you face (for the picture). */
  fx: number;
  fy: number;
  things: StormThing[];
  /** Crystals lying about (`until` = the step they fade). */
  gems: { x: number; y: number; k: 'gem' | 'shield' | 'heart' | 'slow'; until: number }[];
  shield: number;
  slow: number;
  next: number;
  wave: number;
}
export const stormTicks = (d: Difficulty) => byLevel(d, 60, 65, 70, 75, 80, 90) * TICKS_PER_SEC;
export const stormNeed = (d: Difficulty) => byLevel(d, 6, 9, 12, 15, 18, 22);
/** Six numbers for the n-th thing in a run. */
const luck = remember((seed: number, _d: Difficulty) => {
  const rand = seededRandom((seed ^ 0x5702a) >>> 0);
  return Array.from({ length: 900 }, () => Array.from({ length: 6 }, () => rand()));
});
export const stormsurvivor: SoloRules<StormState> = realtime<StormState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 3, 2)),
    game: 'stormsurvivor',
    x: 0,
    y: 0,
    fx: 0,
    fy: 1,
    things: [],
    gems: [],
    shield: 0,
    slow: 0,
    next: 0,
    wave: 1,
  }),
  step(s) {
    const d = s.difficulty;
    const all = stormTicks(d);
    const R2 = STORM.r;
    let dx = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
    let dy = (s.keys & KEY.down ? 1 : 0) - (s.keys & KEY.up ? 1 : 0);
    if (dx && dy) [dx, dy] = [dx * 0.7071, dy * 0.7071];
    if (dx || dy) [s.fx, s.fy] = [dx, dy];
    s.x += dx * 7.2 * DT;
    s.y += dy * 7.2 * DT;
    const out = Math.sqrt(s.x * s.x + s.y * s.y);
    if (out > R2 - 0.5) [s.x, s.y] = [(s.x / out) * (R2 - 0.5), (s.y / out) * (R2 - 0.5)];
    const wave = 1 + Math.floor((s.tick / all) * 4);
    if (wave > s.wave && wave < 5) {
      s.wave = wave;
      s.pts += 100;
      happen(s, 'wave', wave, 0);
    }
    if (s.slow) s.slow--;
    // Something new every so often, faster in every wave.
    const every = Math.max(
      10,
      Math.round(byLevel(d, 62, 50, 41, 34, 28, 23) * (1.15 - 0.15 * s.wave)),
    );
    if (s.tick > 60 && s.tick % every === 0) {
      const [a, b, c, e, f, g] = luck(s.seed, d)[s.next++ % 900] as [number, number, number, number, number, number]; // prettier-ignore
      if (a < 0.16 && s.gems.length < 4) {
        const k: StormState['gems'][number]['k'] =
          b < 0.68 ? 'gem' : b < 0.8 ? 'shield' : b < 0.9 ? 'slow' : 'heart';
        s.gems.push({ x: (c - 0.5) * 15, y: (e - 0.5) * 15, k, until: s.tick + 450 });
      }
      if (a < 0.55) {
        // At you, or a little to the side: standing still never helps.
        const wide = b < 0.5 ? 0 : 5;
        s.things.push({ k: 'bolt', x: s.x + (c - 0.5) * wide, y: s.y + (e - 0.5) * wide, at: s.tick + STORM.warn }); // prettier-ignore
      } else if (a < 0.93 || s.wave < 2) {
        const [ex, ey] = f < 0.25 ? [-13, (c - 0.5) * 18] : f < 0.5 ? [13, (c - 0.5) * 18] : f < 0.75 ? [(c - 0.5) * 18, -13] : [(c - 0.5) * 18, 13]; // prettier-ignore
        const [tx, ty] = [s.x * 0.6 + (e - 0.5) * 8 - ex, s.y * 0.6 + (b - 0.5) * 8 - ey];
        const len = Math.sqrt(tx * tx + ty * ty) || 1;
        const v = byLevel(d, 5, 5.8, 6.6, 7.4, 8.2, 9) * (0.85 + g * 0.35);
        s.things.push({ k: 'rock', x: ex, y: ey, vx: (tx / len) * v, vy: (ty / len) * v, r: 0.7 + g * 0.6, at: s.tick }); // prettier-ignore
      } else if (!s.things.some((o) => o.k === 'wind'))
        s.things.push({ k: 'wind', x: c < 0.5 ? -9 : 9, y: (e - 0.5) * 14, at: s.tick });
    }
    // A crystal never keeps you waiting for long.
    if (s.tick % 150 === 20 && !s.gems.some((o) => o.k === 'gem')) {
      const q = luck(s.seed, d)[(s.tick * 7) % 900]!;
      s.gems.push({ x: (q[0]! - 0.5) * 14, y: (q[1]! - 0.5) * 14, k: 'gem', until: s.tick + 500 });
    }
    const hit = (x: number, y: number, r: number) =>
      (x - s.x) * (x - s.x) + (y - s.y) * (y - s.y) < (r + STORM.me) * (r + STORM.me);
    const pace = s.slow ? 0.45 : 1;
    const keep: StormThing[] = [];
    for (const o of s.things) {
      let gone = false;
      let struck = false;
      if (o.k === 'bolt') {
        if (s.tick === o.at) {
          struck = hit(o.x, o.y, STORM.bolt);
          happen(s, 'stomp', o.x * 100, o.y * 100);
          if (!struck) {
            s.pts += 5;
            s.right++;
          }
        }
        gone = s.tick >= o.at + 12;
      } else if (o.k === 'rock') {
        o.x += o.vx * DT * pace;
        o.y += o.vy * DT * pace;
        struck = hit(o.x, o.y, o.r);
        gone = Math.abs(o.x) > 14 || Math.abs(o.y) > 14;
        if (gone) {
          s.pts += 5;
          s.right++;
        }
      } else {
        const [wx, wy] = [s.x - o.x, s.y - o.y];
        const len = Math.sqrt(wx * wx + wy * wy) || 1;
        const v = byLevel(d, 2.4, 2.8, 3.2, 3.6, 4, 4.5) * pace;
        o.x += (wx / len) * v * DT;
        o.y += (wy / len) * v * DT;
        struck = hit(o.x, o.y, 0.9);
        gone = s.tick > o.at + 9 * TICKS_PER_SEC;
      }
      if (struck && s.tick >= s.safe) {
        if (s.shield) {
          s.shield = 0;
          s.safe = s.tick + 60;
          happen(s, 'block', s.x * 100, s.y * 100);
        } else hurt(s, s.x * 100, s.y * 100, 90);
        if (o.k === 'rock') gone = true;
        if (s.over) return;
      }
      if (!gone) keep.push(o);
    }
    s.things = keep;
    s.gems = s.gems.filter((o) => {
      if (!hit(o.x, o.y, 0.7)) return s.tick < o.until;
      if (o.k === 'gem') {
        s.coins++;
        s.pts += 50;
        happen(s, 'gem', o.x * 100, o.y * 100);
      } else if (o.k === 'shield') {
        s.shield = 1;
        happen(s, 'shield', o.x * 100, o.y * 100);
      } else if (o.k === 'slow') {
        s.slow = 5 * TICKS_PER_SEC;
        happen(s, 'slow', o.x * 100, o.y * 100);
      } else {
        s.lives = Math.min(5, s.lives + 1);
        happen(s, 'heart', o.x * 100, o.y * 100);
      }
      return false;
    });
    if (s.tick % TICKS_PER_SEC === 0) s.pts += 2;
    if (s.tick >= all) {
      const won = s.coins >= stormNeed(d);
      s.over = won ? 'won' : 'lost';
      s.pts += s.lives * 100 + (won ? 300 : 0);
      happen(s, won ? 'stage' : 'lost', 0, 0);
    }
  },
  summary: (s) =>
    s.over === 'won' ? `Weathered the storm with ${s.coins} crystals` : `${s.coins} of ${stormNeed(s.difficulty)} crystals, ${tickSecs(stormTicks(s.difficulty) - s.tick)} s of storm left`, // prettier-ignore
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Crystals', value: `${s.coins}/${stormNeed(s.difficulty)}` },
    { label: 'Wave', value: `${s.wave}/4` },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

export const ACTION_RULES: Record<string, SoloRules> = {
  templedash: dash('jungle') as SoloRules,
  ...Object.fromEntries(DASH_THEMES.map((x) => [`templedash/${x.id}`, dash(x.id) as SoloRules])),
  starvoyager: starvoyager as SoloRules,
  skybounce: skybounce as SoloRules,
  stormsurvivor: stormsurvivor as SoloRules,
};
