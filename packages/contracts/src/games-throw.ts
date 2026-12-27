/**
 * Throwing and rallying sports (docs/games-sports.md): Hoop Hero (basketball), Bean Bag Bullseye
 * (target throw), Table Tennis and Badminton.
 *
 * Same contract as the adventure games: the device plays and logs, the server replays the log
 * once at the end. Fixed 20 ms steps and only + − × ÷ and square roots, so every device agrees.
 * Metres; `x` is right, `y` is up, and `z` is away from you (0 where you stand).
 */
import {
  KEY,
  TICKS_PER_SEC,
  happen,
  newRun,
  realtime,
  sweep,
  tickSecs,
  type GameRun,
} from './games-adventure.js';
import { seededRandom } from './games-rules.js';
import { byLevel, type Difficulty, type SoloRules } from './games-solo.js';

const DT = 0.02;
const num = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const towards = (a: number, b: number, step: number) =>
  a < b ? Math.min(b, a + step) : Math.max(b, a - step);
/** Luck number n of a run, 0..1. */
const luck = (seed: number, n: number) => seededRandom((seed + n * 0x9e3779) >>> 0)();
export interface Fly {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}
/** A throw: how far left or right (−1..1) and how hard (0..1). */
const throwOf = (a: Record<string, unknown>): { turn: number; power: number } | null => {
  const s = a.shot as { turn?: unknown; power?: unknown } | undefined;
  return s && typeof s === 'object' && num(s.turn, -1, 1) && num(s.power, 0, 1)
    ? { turn: s.turn, power: s.power }
    : null;
};

// =============================================================== Hoop Hero

export const HOOP = { rim: 0.42, tube: 0.035, ball: 0.24, y: 3.05, z: 6.4, board: 0.55, g: 9.8 } as const; // prettier-ignore
export interface HoopState extends GameRun {
  game: 'hoops';
  /** The ball in the air, and whether it already counted or touched the rim. */
  ball: (Fly & { in: boolean; rim: boolean; at: number }) | null;
  /** Where you stand (x), and how far from the hoop. */
  x: number;
  dist: number;
  made: number;
  shots: number;
  streak: number;
  best: number;
}
export const hoopTicks = 75 * TICKS_PER_SEC;
export const hoopNeed = (d: Difficulty) => byLevel(d, 6, 9, 13, 16, 19, 22);
/** The hoop slides from side to side from Hard up. */
export const hoopX = (s: Pick<HoopState, 'difficulty' | 'tick'>) => {
  const span = byLevel(s.difficulty, 0, 0, 0, 1.2, 2, 2.8);
  return span ? sweep(span, byLevel(s.difficulty, 0, 0, 0, 0.012, 0.018, 0.024), s.tick) - span / 2 : 0; // prettier-ignore
};
/** Where shot number n is taken from: closer first, then all over the floor. */
const hoopSpot = (seed: number, d: Difficulty, n: number) => ({
  x: Math.round((luck(seed, n) - 0.5) * byLevel(d, 1.4, 2.4, 3.2, 3.8, 4.4, 5) * 10) / 10,
  dist:
    Math.round((4.2 + luck(seed, n + 500) * byLevel(d, 0.6, 1.4, 2.2, 2.8, 3.2, 3.8)) * 10) / 10,
});
/** Speeds for a throw: always the same high arc, `power` decides how far it carries. */
export const hoopThrow = (turn: number, power: number) => {
  const v = 4 + power * 7;
  // Up and forward in the ratio of a 58° shot.
  return { vx: v * 0.53 * turn * 0.75, vy: v * 0.848, vz: v * 0.53 };
};
export const hoops: SoloRules<HoopState> = realtime<HoopState>({
  create: (seed, d) => ({
    ...newRun(seed, d, 1),
    game: 'hoops',
    ball: null,
    ...hoopSpot(seed, d, 0),
    made: 0,
    shots: 0,
    streak: 0,
    best: 0,
  }),
  act(s, a) {
    const q = throwOf(a);
    if (!q) return false;
    if (s.ball) return true;
    s.ball = { x: s.x, y: 1.9, z: HOOP.z - s.dist, ...hoopThrow(q.turn, q.power), in: false, rim: false, at: s.tick }; // prettier-ignore
    s.shots++;
    happen(s, 'jump', s.x * 100, 0);
    return true;
  },
  step(s) {
    const b = s.ball;
    if (b) {
      const hx = hoopX(s);
      // Two small moves a step: the ball is fast near the rim.
      for (let q = 0; q < 2; q++) {
        const was = b.y;
        b.vy -= (HOOP.g * DT) / 2;
        b.x += (b.vx * DT) / 2;
        b.y += (b.vy * DT) / 2;
        b.z += (b.vz * DT) / 2;
        // The backboard.
        const board = HOOP.z + HOOP.board;
        if (b.vz > 0 && b.z + HOOP.ball > board && b.z < board + 0.3 && Math.abs(b.x - hx) < 1 && b.y > HOOP.y - 0.15 && b.y < HOOP.y + 1.15) {
          b.z = board - HOOP.ball;
          b.vz *= -0.55;
          b.rim = true;
          happen(s, 'rail', b.x * 100, s.tick);
        } // prettier-ignore
        // The rim: the nearest point of the ring to the ball.
        const [dx, dz] = [b.x - hx, b.z - HOOP.z];
        const flat = Math.sqrt(dx * dx + dz * dz);
        if (!b.in && flat > 0.001) {
          const [px, pz] = [(dx / flat) * HOOP.rim, (dz / flat) * HOOP.rim];
          const [ex, ey, ez] = [dx - px, b.y - HOOP.y, dz - pz];
          const away = Math.sqrt(ex * ex + ey * ey + ez * ez);
          const touch = HOOP.ball * 0.82 + HOOP.tube;
          if (away < touch && away > 0) {
            const [ux, uy, uz] = [ex / away, ey / away, ez / away];
            b.x += ux * (touch - away);
            b.y += uy * (touch - away);
            b.z += uz * (touch - away);
            const v = b.vx * ux + b.vy * uy + b.vz * uz;
            if (v < 0) {
              b.vx -= 1.5 * v * ux;
              b.vy -= 1.5 * v * uy;
              b.vz -= 1.5 * v * uz;
              if (!b.rim || s.ev.at(-1)?.k !== 'rail') happen(s, 'rail', b.x * 100, s.tick);
              b.rim = true;
            }
          }
        }
        // Down through the ring.
        if (!b.in && b.vy < 0 && was >= HOOP.y && b.y < HOOP.y && flat < HOOP.rim - 0.04) {
          b.in = true;
          b.vx *= 0.25;
          b.vz *= 0.25;
          s.made++;
          s.coins++;
          s.right++;
          s.streak++;
          s.best = Math.max(s.best, s.streak);
          const clean = !b.rim;
          s.pts += (s.dist >= 6.2 ? 30 : 20) + (clean ? 10 : 0) + Math.min(5, s.streak - 1) * 5;
          happen(s, clean ? 'clean' : 'coin', s.streak, s.shots);
        }
      }
      if (b.y < HOOP.ball || s.tick - b.at > 4 * TICKS_PER_SEC || b.z > HOOP.z + 4) {
        if (!b.in) {
          s.streak = 0;
          s.wrong++;
          happen(s, 'miss', b.x * 100, s.shots);
        }
        // A new place to shoot from after every basket, and after two misses.
        s.ball = null;
        if (b.in || s.shots % 2 === 0) Object.assign(s, hoopSpot(s.seed, s.difficulty, s.shots));
      }
    }
    if (s.tick >= hoopTicks && !s.ball) {
      const won = s.made >= hoopNeed(s.difficulty);
      s.over = won ? 'won' : 'lost';
      if (won) s.pts += 200;
      happen(s, won ? 'stage' : 'lost', 0, 0);
    }
  },
  summary: (s) => `${s.made} of ${hoopNeed(s.difficulty)} baskets${s.over ? '' : `, ${tickSecs(hoopTicks - s.tick)} s left`}`, // prettier-ignore
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Baskets', value: `${s.made}/${hoopNeed(s.difficulty)}` },
    { label: 'Shots', value: String(s.shots) },
    { label: 'Best run', value: String(s.best) },
  ],
});

// =============================================================== Bean Bag Bullseye

export const BAG = { throws: 12, r: 1.25, rings: 5, g: 9.8, y: 1.7 } as const;
export interface BagState extends GameRun {
  game: 'bullseye';
  bag: (Fly & { at: number }) | null;
  /** Where the bags landed on the board (from its middle), and what they earned. */
  marks: { x: number; y: number; points: number }[];
}
export const bagNeed = (d: Difficulty) => byLevel(d, 50, 62, 72, 80, 88, 96);
/** The board for throw n: how far, how high, and the wind (m/s²). */
export const bagBoard = (s: Pick<BagState, 'seed' | 'difficulty' | 'marks' | 'tick'>) => {
  const n = s.marks.length;
  const d = s.difficulty;
  const span = byLevel(d, 0, 0, 1, 1.6, 2.4, 3.2);
  return {
    z: 6 + Math.round(luck(s.seed, n >> 1) * byLevel(d, 1, 2, 3, 4, 5, 6) * 2) / 2,
    y: BAG.y,
    x: span ? sweep(span, byLevel(d, 0, 0, 0.012, 0.016, 0.022, 0.03), s.tick) - span / 2 : 0,
    wind: Math.round((luck(s.seed, n + 900) - 0.5) * byLevel(d, 0, 1.2, 2, 3, 4, 5) * 10) / 10,
  };
};
export const bagThrow = (turn: number, power: number) => {
  const v = 5 + power * 9;
  return { vx: v * 0.5 * turn, vy: v * 0.5, vz: v * 0.866 };
};
export const bullseye: SoloRules<BagState> = realtime<BagState>({
  create: (seed, d) => ({ ...newRun(seed, d, 1), game: 'bullseye', bag: null, marks: [] }),
  act(s, a) {
    const q = throwOf(a);
    if (!q) return false;
    if (s.bag) return true;
    s.bag = { x: 0, y: 1.2, z: 0, ...bagThrow(q.turn, q.power), at: s.tick };
    happen(s, 'jump', 0, 0);
    return true;
  },
  step(s) {
    const b = s.bag;
    const land = (points: number, x: number, y: number) => {
      s.marks.push({ x, y, points });
      s.pts += points * 10;
      s.bag = null;
      s.safe = s.tick;
      if (points) s.right++;
      else s.wrong++;
      if (points === 10) s.coins++;
      happen(s, points === 10 ? 'clean' : points ? 'coin' : 'miss', points, s.marks.length);
    };
    if (b) {
      const t = bagBoard(s);
      const was = { ...b };
      b.vx += t.wind * DT;
      b.vy -= BAG.g * DT;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.z += b.vz * DT;
      if (was.z < t.z && b.z >= t.z) {
        const k = (t.z - was.z) / (b.z - was.z);
        const [x, y] = [was.x + (b.x - was.x) * k - t.x, was.y + (b.y - was.y) * k - t.y];
        const away = Math.sqrt(x * x + y * y);
        if (away < BAG.r) land(10 - Math.floor((away / BAG.r) * BAG.rings) * 2, x, y);
      }
      if (s.bag && (b.y < 0.05 || b.z > t.z + 3)) land(0, 0, 0);
    } else if (s.tick - s.safe > 20 * TICKS_PER_SEC) land(0, 0, 0);
    if (s.marks.length >= BAG.throws) {
      const sum = s.marks.reduce((a, m) => a + m.points, 0);
      const won = sum >= bagNeed(s.difficulty);
      s.over = won ? 'won' : 'lost';
      if (won) s.pts += 200;
      happen(s, won ? 'stage' : 'lost', 0, 0);
    }
  },
  summary: (s) => `${s.marks.reduce((a, m) => a + m.points, 0)} of ${bagNeed(s.difficulty)} points, ${BAG.throws - s.marks.length} bags left`, // prettier-ignore
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Board', value: `${s.marks.reduce((a, m) => a + m.points, 0)}/${bagNeed(s.difficulty)}` }, // prettier-ignore
    { label: 'Bags left', value: String(BAG.throws - s.marks.length) },
    { label: 'Bullseyes', value: String(s.coins) },
  ],
});

// =============================================================== Table Tennis and Badminton

export type RallyGame = 'pingpong' | 'badminton';
/** The court from the net (z = 0): you are at −z, the computer at +z. */
export const RALLY = {
  pingpong: { w: 1.5, l: 2.74, net: 0.3, g: 9.8, you: 3.3, reach: 0.62, v: 6.4, to: 7, h: 0.55, swing: 0.4 },
  badminton: { w: 2.6, l: 6, net: 1.55, g: 7, you: 3.6, reach: 1.15, v: 5.6, to: 7, h: 1.5, swing: 0.55 },
} as const; // prettier-ignore
export interface RallyState extends GameRun {
  game: RallyGame;
  ball: Fly | null;
  /** Whose shot it was last (0 you, 1 computer), and whether it has bounced since. */
  by: 0 | 1;
  bounced: boolean;
  /** Where the ball is going (the marker on the floor). */
  land: { x: number; z: number; fast: boolean };
  /** You and the computer. */
  x: number;
  z: number;
  cx: number;
  cz: number;
  /** Steps left of a swing, for the picture. */
  swing: number;
  cswing: number;
  score: [number, number];
  /** Step of the next serve, and who serves. */
  next: number;
  serve: 0 | 1;
  hits: number;
  longest: number;
  /** Did the computer misjudge this one? */
  slip: boolean;
  /** Where a finger wants you to stand. */
  goal: { x: number; z: number } | null;
}
/** Sends the ball from where it is to a place, over the net, in `secs`. */
const send = (s: RallyState, x: number, z: number, secs: number, fast: boolean): void => {
  const b = s.ball!;
  const c = RALLY[s.game];
  b.vx = (x - b.x) / secs;
  b.vz = (z - b.z) / secs;
  b.vy = (0 - b.y) / secs + (c.g * secs) / 2;
  // High enough at the net, however flat the shot was meant to be.
  const t = -b.z / b.vz;
  if (t > 0 && t < secs) {
    const over = b.y + b.vy * t - (c.g * t * t) / 2;
    if (over < c.net + 0.12) {
      const more = secs + 0.06;
      if (more < 2.4) return send(s, x, z, more, fast);
    }
  }
  s.land = { x, z, fast };
  s.bounced = false;
};
const rallyPoint = (s: RallyState, to: 0 | 1) => {
  s.score[to]++;
  s.ball = null;
  s.serve = to;
  s.next = s.tick + 75;
  if (to) {
    s.wrong++;
    happen(s, 'miss', 0, s.score[1]);
  } else {
    s.right++;
    s.coins++;
    s.pts += 100 + Math.min(20, s.hits) * 5;
    happen(s, 'coin', 0, s.score[0]);
  }
  s.longest = Math.max(s.longest, s.hits);
  s.hits = 0;
  const [a, b] = s.score;
  const goal = RALLY[s.game].to;
  // Two clear, but never past eleven.
  if (Math.max(a, b) >= goal && (Math.abs(a - b) >= 2 || Math.max(a, b) >= 11)) {
    s.over = a > b ? 'won' : 'lost';
    if (a > b) s.pts += 300 + (a - b) * 40;
    happen(s, a > b ? 'stage' : 'lost', 0, 0);
  }
};
/** Where the computer has to be to play the ball. */
const meet = (s: RallyState, side: 0 | 1) => {
  const c = RALLY[s.game];
  const sign = side ? 1 : -1;
  if (s.game === 'badminton') return { x: s.land.x, z: s.land.z };
  // After the bounce it runs on to the line where the players stand.
  const b = s.ball!;
  const t = Math.max(0, (sign * c.you - b.z) / (b.vz || 1));
  return { x: b.x + b.vx * t, z: sign * c.you };
};
const rally = (game: RallyGame): SoloRules<RallyState> => {
  const c = RALLY[game];
  return realtime<RallyState>({
    create: (seed, d) => ({
      ...newRun(seed, d, 1),
      game,
      ball: null,
      by: 1,
      bounced: false,
      land: { x: 0, z: 0, fast: false },
      x: 0,
      z: -c.you,
      cx: 0,
      cz: c.you,
      swing: 0,
      cswing: 0,
      score: [0, 0],
      next: 70,
      serve: 1,
      hits: 0,
      longest: 0,
      slip: false,
      goal: null,
    }),
    // A finger says where to stand; keys move you as in every other game.
    act(s, a) {
      const to = a.to as { x?: unknown; z?: unknown } | null | undefined;
      if (to === null) {
        s.goal = null;
        return true;
      }
      if (!to || !num(to.x, -20, 20) || !num(to.z, -20, 20)) return false;
      s.goal = { x: to.x, z: to.z };
      return true;
    },
    step(s) {
      const d = s.difficulty;
      const goal = s.goal;
      const dx = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
      const dz = game === 'badminton' ? (s.keys & KEY.up ? 1 : 0) - (s.keys & KEY.down ? 1 : 0) : 0;
      if (dx || dz) {
        s.x += dx * c.v * DT;
        s.z += dz * c.v * DT;
      } else if (goal) {
        s.x = towards(s.x, goal.x, c.v * DT);
        if (game === 'badminton') s.z = towards(s.z, goal.z, c.v * DT);
      }
      s.x = Math.max(-c.w - 0.8, Math.min(c.w + 0.8, s.x));
      s.z = game === 'badminton' ? Math.max(-c.l, Math.min(-0.7, s.z)) : -c.you;
      if (s.swing) s.swing--;
      if (s.cswing) s.cswing--;
      const roll = () => luck(s.seed, s.tick);
      if (!s.ball) {
        s.cx = towards(s.cx, 0, 2 * DT);
        s.cz = towards(s.cz, c.you, 2 * DT);
        if (s.tick < s.next) return;
        // The serve: from the middle, never too hard.
        const you = s.serve === 0;
        s.ball = { x: you ? s.x : s.cx, y: c.h, z: you ? s.z : s.cz, vx: 0, vy: 0, vz: 0 };
        s.by = s.serve;
        const wide = (roll() - 0.5) * c.w * 1.1;
        send(s, wide, (you ? 1 : -1) * c.l * 0.62, game === 'badminton' ? 1.5 : 0.62, false);
        s.slip = false;
        if (you) s.swing = 14;
        else s.cswing = 14;
        happen(s, 'hop', s.by, s.tick);
        return;
      }
      const b = s.ball;
      b.vy -= c.g * DT;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.z += b.vz * DT;
      const side: 0 | 1 = s.by ? 0 : 1;
      if (game === 'pingpong' && !s.bounced && b.y <= 0) {
        // On the table: it jumps up again and goes on.
        s.bounced = true;
        b.y = 0;
        b.vy = Math.abs(b.vy) * 0.82;
        b.vx *= 0.96;
        b.vz *= 0.94;
        happen(s, 'place', b.x * 100, s.tick);
      }
      const at = meet(s, side);
      // The computer goes to meet the ball as fast as its level lets it.
      if (side === 1) {
        const v = c.v * byLevel(d, 0.42, 0.55, 0.68, 0.82, 0.96, 1.12) * DT;
        // A misjudged ball: it drifts to the wrong side of where it should be.
        const off = s.slip ? (s.cx > at.x ? 1.6 : -1.6) * c.reach : 0;
        s.cx = towards(s.cx, at.x + off, v);
        if (game === 'badminton') s.cz = towards(s.cz, at.z, v);
      } else {
        s.cx = towards(s.cx, 0, 2.6 * DT);
        s.cz = towards(s.cz, c.you, 2.6 * DT);
      }
      // Can it be hit now?
      const [px, pz] = side ? [s.cx, s.cz] : [s.x, s.z];
      const reach = c.reach * (side ? 1 : byLevel(d, 1.25, 1.12, 1, 0.95, 0.88, 0.82));
      const there =
        game === 'pingpong'
          ? s.bounced && Math.abs(b.z) >= c.you - 0.12
          : b.vy < 0 && b.y < (s.land.fast ? 1.1 : 1.7) && b.z * (side ? 1 : -1) > 0;
      const close = Math.abs(b.x - px) < reach && (game === 'pingpong' || Math.abs(b.z - pz) < reach); // prettier-ignore
      if (there && close && b.y > 0.05) {
        s.hits++;
        s.by = side;
        const sign = side ? -1 : 1;
        if (side === 0) {
          s.swing = 14;
          // Aim with the way you move; ↑ plays it hard and deep, ↓ short.
          const lean = dx || (goal && Math.abs(goal.x - s.x) > 0.25 ? (goal.x > s.x ? 1 : -1) : 0);
          const x = lean ? lean * c.w * 0.86 : Math.max(-0.7, Math.min(0.7, (b.x - s.x) / reach)) * c.w * 0.9; // prettier-ignore
          const high = game === 'badminton' ? b.y > 1.25 : b.y > 0.28;
          const hard = !!(s.keys & KEY.up) && (game === 'pingpong' ? true : high);
          const short = !!(s.keys & KEY.down);
          s.pts += 5;
          // Long rallies get faster and faster, so every one of them ends.
          const pace = Math.max(0.6, 1 - s.hits * 0.012);
          const deep = c.l * (short ? 0.34 : hard ? 0.86 : 0.72);
          // A hard shot at a low ball can fly long.
          const long = hard && !high && roll() < 0.3;
          send(s, x, sign * (long ? c.l * 1.25 : deep), (game === 'pingpong' ? (hard ? 0.4 : 0.58) : hard ? 0.75 : short ? 1.15 : 1.35) * pace, hard); // prettier-ignore
          // Fast and far from the computer is harder for it.
          const miss = byLevel(d, 0.3, 0.22, 0.15, 0.1, 0.06, 0.03) * (hard ? 1.7 : 1);
          s.slip = luck(s.seed, s.tick + 5000) < miss;
          happen(s, hard ? 'stomp' : 'hop', 0, s.tick);
        } else {
          s.cswing = 14;
          const hard = roll() < byLevel(d, 0.02, 0.08, 0.16, 0.25, 0.34, 0.45);
          const wide = byLevel(d, 0.45, 0.6, 0.72, 0.8, 0.86, 0.9);
          // It likes the side you are not on, more so at the higher levels.
          const away = luck(s.seed, s.tick + 7000) < byLevel(d, 0.3, 0.45, 0.55, 0.65, 0.75, 0.85);
          const q = luck(s.seed, s.tick + 9000);
          const pace =
            Math.max(0.5, 1 - s.hits * 0.014) * byLevel(d, 1.12, 1, 0.92, 0.84, 0.76, 0.68);
          const x = away ? (s.x > 0 ? -1 : 1) * c.w * wide * (0.6 + q * 0.4) : (q * 2 - 1) * c.w * wide; // prettier-ignore
          send(s, x, sign * c.l * (0.5 + luck(s.seed, s.tick + 11000) * 0.35), (game === 'pingpong' ? (hard ? 0.46 : 0.64) : hard ? 0.95 : 1.5) * pace, hard); // prettier-ignore
          happen(s, hard ? 'stomp' : 'hop', 1, s.tick);
        }
        return;
      }
      // Out of reach, or down on the floor.
      const out = game === 'pingpong' ? (!s.bounced && b.y < -0.3) || Math.abs(b.z) > c.you + 1.4 || (s.bounced && b.y < -0.7) : b.y <= 0.02; // prettier-ignore
      if (!out) return;
      const good = game === 'pingpong' ? s.bounced : Math.abs(s.land.x) <= c.w && Math.abs(s.land.z) <= c.l; // prettier-ignore
      rallyPoint(s, good ? s.by : side);
    },
    summary: (s) => `You ${s.score[0]}, computer ${s.score[1]}`,
    stats: (s) => [
      { label: 'You', value: String(s.score[0]) },
      { label: 'Computer', value: String(s.score[1]) },
      { label: 'Longest rally', value: String(Math.max(s.longest, s.hits)) },
      { label: 'Points', value: String(s.pts) },
    ],
  });
};

export const SPORT_IDS = ['hoops', 'pool', 'carrom', 'bowling', 'minigolf', 'pingpong', 'badminton', 'bullseye'] as const; // prettier-ignore
export const THROW_RULES: Record<string, SoloRules> = {
  hoops: hoops as SoloRules,
  bullseye: bullseye as SoloRules,
  pingpong: rally('pingpong') as SoloRules,
  badminton: rally('badminton') as SoloRules,
};
