/**
 * Live games (docs/games-live.md): both players act at the same moment. The game is a simulation
 * in small equal steps that runs on the server; a device sends what its player does and shows what
 * comes back. The same steps run on the device from the last picture up to "now", so your own
 * mallet or robot answers at once, but only the server's result counts. No randomness in here:
 * the same start and the same input always give the same game.
 */
import {
  LIVE_BTN,
  LIVE_HZ,
  LIVE_MAX_MS,
  NO_PAD,
  chance,
  clamp,
  fx,
  isDuel,
  isLiveGame,
  liveDuel,
  sec,
  type LiveBase,
  type LiveGameId,
  type LiveInput,
  type LivePad,
} from './games-live-base.js';
import {
  gridBot,
  gridCreate,
  gridOut,
  gridStep,
  GRID_TRACKS,
  type GridState,
} from './games-live-grid.js';
import { botsBot, botsCreate, botsOut, botsStep, type BotsState } from './games-live-bots.js';
import { DUELS, type DuelState } from './games-duels.js';
import { GameMoveError, topSeats, type GameOutcome } from './games-rules.js';
import type { RoomRules } from './games-party.js';
import type { Difficulty } from './games-solo.js';

export * from './games-live-base.js';
export * from './games-live-grid.js';
export * from './games-live-bots.js';
export * from './games-duels.js';

// ---------------------------------------------------------------- Puck Clash

export const PUCK = {
  w: 100,
  h: 160,
  mallet: 8.5,
  puck: 5.5,
  goal: 21,
  toWin: 7,
  time: sec(120),
  gold: sec(30),
} as const;
const MALLET_V = 330 / LIVE_HZ;

export interface PuckState extends LiveBase {
  /** Level at the end of the time: the next goal wins. */
  gold: boolean;
  puck: { x: number; y: number; vx: number; vy: number };
  /** Seat 0 plays at the bottom (y large), seat 1 at the top. */
  m: { x: number; y: number; vx: number; vy: number }[];
  /** Steps the puck has been on one side. */
  dwell: number;
}
/** Seat 1 sees the table turned round. */
export const puckTurn = <T extends { x: number; y: number }>(p: T): T => ({
  ...p,
  x: PUCK.w - p.x,
  y: PUCK.h - p.y,
});
const puckCreate = (score: number[] = [0, 0], left: number = PUCK.time): PuckState => ({
  t: 0,
  phase: 'ready',
  wait: sec(1.5),
  score,
  left,
  fx: [],
  fn: 0,
  won: null,
  gold: false,
  puck: { x: PUCK.w / 2, y: PUCK.h / 2, vx: 0, vy: 0 },
  m: [
    { x: PUCK.w / 2, y: PUCK.h - 25, vx: 0, vy: 0 },
    { x: PUCK.w / 2, y: 25, vx: 0, vy: 0 },
  ],
  dwell: 0,
});
function puckStep(s: PuckState, pads: LivePad[]) {
  s.t += 1;
  const { w, h, mallet: rm, puck: rp } = PUCK;
  s.m.forEach((m, i) => {
    const pad = pads[i];
    // Nobody at the controls (0, 0): the mallet stays.
    const tx = pad && (pad.x || pad.y) ? clamp(pad.x, rm, w - rm) : m.x;
    const ty = pad && (pad.x || pad.y) ? (i === 0 ? clamp(pad.y, h / 2 + rm, h - rm) : clamp(pad.y, rm, h / 2 - rm)) : m.y; // prettier-ignore
    const d = Math.hypot(tx - m.x, ty - m.y);
    const k = d > MALLET_V ? MALLET_V / d : 1;
    m.vx = (tx - m.x) * k * LIVE_HZ;
    m.vy = (ty - m.y) * k * LIVE_HZ;
    m.x += (tx - m.x) * k;
    m.y += (ty - m.y) * k;
  });
  if (s.phase === 'over') return;
  if (s.phase !== 'play') {
    s.wait -= 1;
    if (s.wait <= 0) {
      s.phase = 'play';
      fx(s, 'go', w / 2, h / 2);
    }
    return;
  }
  s.left -= 1;
  const p = s.puck;
  p.x += p.vx / LIVE_HZ;
  p.y += p.vy / LIVE_HZ;
  p.vx *= 0.9968;
  p.vy *= 0.9968;
  for (const m of s.m) {
    let dx = p.x - m.x;
    let dy = p.y - m.y;
    let d = Math.hypot(dx, dy);
    if (d >= rm + rp) continue;
    if (d < 0.01) {
      dx = 0;
      dy = m.y > h / 2 ? -1 : 1;
      d = 1;
    }
    const nx = dx / d;
    const ny = dy / d;
    p.x = m.x + nx * (rm + rp);
    p.y = m.y + ny * (rm + rp);
    const vn = (p.vx - m.vx) * nx + (p.vy - m.vy) * ny;
    if (vn < 0) {
      p.vx -= 1.88 * vn * nx;
      p.vy -= 1.88 * vn * ny;
      if (vn < -25) fx(s, 'hit', p.x - nx * rp, p.y - ny * rp);
    }
  }
  // Faster at the end.
  const top = s.gold || s.left < sec(30) ? 330 : 270;
  const v = Math.hypot(p.vx, p.vy);
  if (v > top) {
    p.vx *= top / v;
    p.vy *= top / v;
  }
  const inGoal = Math.abs(p.x - w / 2) < PUCK.goal - rp * 0.4;
  const beyond = p.y < 0 || p.y > h;
  const wall = (x: boolean) => {
    if (Math.abs(x ? p.vx : p.vy) > 25) fx(s, 'wall', p.x, p.y);
  };
  if (p.x < rp || p.x > w - rp) {
    p.x = clamp(p.x, rp, w - rp);
    wall(true);
    p.vx *= -0.92;
  }
  if (p.y < rp || p.y > h - rp) {
    if (!inGoal && !beyond) {
      const up = p.y < rp;
      wall(false);
      p.y = up ? rp : h - rp;
      p.vy = Math.abs(p.vy) * 0.92 * (up ? 1 : -1);
    } else if (beyond) p.x = clamp(p.x, w / 2 - PUCK.goal + rp, w / 2 + PUCK.goal - rp);
  }
  // Squeezed between a mallet and the edge: the mallet gives way, never the wall.
  for (const m of s.m) {
    const d = Math.hypot(p.x - m.x, p.y - m.y);
    if (d < rm + rp - 0.01 && d > 0.01) {
      const k = (rm + rp) / d;
      m.x = clamp(p.x + (m.x - p.x) * k, rm, w - rm);
      m.y = p.y + (m.y - p.y) * k;
    }
  }
  if (p.y < -rp || p.y > h + rp) {
    const by = p.y < 0 ? 0 : 1;
    s.score[by]! += 1;
    fx(s, 'goal', p.x, clamp(p.y, 0, h));
    p.vx = 0;
    p.vy = 0;
    p.x = w / 2;
    // To the one who conceded.
    p.y = h / 2 + (by === 0 ? -18 : 18);
    s.dwell = 0;
    if (s.gold || s.score[by]! >= PUCK.toWin) return puckEnd(s);
    s.phase = 'point';
    s.wait = sec(1.4);
    return;
  }
  // Nobody may sit on the puck.
  const side = p.y > h / 2 ? 1 : -1;
  s.dwell = Math.sign(s.dwell) === side ? s.dwell + side : side;
  if (Math.abs(s.dwell) > sec(7)) {
    p.vy = -side * 150;
    p.vx = (w / 2 - p.x) * 1.2;
    s.dwell = 0;
  }
  if (s.left <= 0) {
    if (s.gold || s.score[0] !== s.score[1]) return puckEnd(s);
    s.gold = true;
    s.left = PUCK.gold;
    fx(s, 'go', w / 2, h / 2);
  }
}
function puckEnd(s: PuckState) {
  s.phase = 'over';
  s.won = s.score[0] === s.score[1] ? null : s.score[0]! > s.score[1]! ? 0 : 1;
}

// ---------------------------------------------------------------- Robo Ring

export const RING = {
  w: 200,
  body: 9,
  hp: 100,
  energy: 100,
  boltCost: 32,
  reach: 25,
  rounds: 3,
  toWin: 2,
  time: sec(45),
  boltY: 15,
} as const;
/** idle, punching, throwing a bolt, hit, guard broken, on the floor. */
export type RoboAct = 'idle' | 'punch' | 'bolt' | 'hurt' | 'broken' | 'down';
const LASTS: Record<RoboAct, number> = { idle: 0, punch: 20, bolt: 24, hurt: 13, broken: 48, down: 42 }; // prettier-ignore
export interface Robo {
  x: number;
  /** Height above the floor. */
  y: number;
  vx: number;
  vy: number;
  /** 1 looks to the right, -1 to the left. */
  f: number;
  hp: number;
  en: number;
  act: RoboAct;
  /** Steps in this act. */
  at: number;
  guard: boolean;
  /** This punch has already hit. */
  used: boolean;
  /** Hits in a row, and the steps left to go on. */
  combo: number;
  link: number;
  /** Can't be hit for so many steps. */
  safe: number;
}
export interface RoboState extends LiveBase {
  r: Robo[];
  bolts: { x: number; y: number; v: number; by: number }[];
  round: number;
  /** Who took the round that just ended; null: nobody. */
  last: 0 | 1 | null;
}
const robo = (i: number): Robo => ({
  x: i ? 140 : 60,
  y: 0,
  vx: 0,
  vy: 0,
  f: i ? -1 : 1,
  hp: RING.hp,
  en: 60,
  act: 'idle',
  at: 0,
  guard: false,
  used: false,
  combo: 0,
  link: 0,
  safe: 0,
});
const roboCreate = (score: number[] = [0, 0]): RoboState => ({
  t: 0,
  phase: 'ready',
  wait: sec(1.5),
  score,
  left: RING.time,
  fx: [],
  fn: 0,
  won: null,
  r: [robo(0), robo(1)],
  bolts: [],
  round: score[0]! + score[1]! + 1,
  last: null,
});
const act = (r: Robo, a: RoboAct) => {
  r.act = a;
  r.at = 0;
  r.used = false;
  r.guard = false;
};
/** One robot is hit from the side `dir` comes from. Gives back true when it was blocked. */
function strike(s: RoboState, i: number, dmg: number, push: number, dir: number, floor: boolean) {
  const r = s.r[i]!;
  if (r.guard && r.f === -dir) {
    r.en = Math.max(0, r.en - dmg * 2);
    r.hp = Math.max(1, r.hp - dmg * 0.12);
    r.vx = dir * push * 0.5;
    fx(s, 'block', r.x + r.f * RING.body, r.y + 18);
    if (r.en <= 0) {
      act(r, 'broken');
      fx(s, 'break', r.x, r.y + 18);
    }
    return true;
  }
  r.hp = Math.max(0, r.hp - dmg);
  act(r, floor || r.hp <= 0 ? 'down' : 'hurt');
  if (r.act === 'down') r.safe = LASTS.down + 24;
  r.vx = dir * push;
  if (floor) r.vy = 70;
  fx(s, 'punch', r.x - dir * RING.body, r.y + 20);
  return false;
}
function roboStep(s: RoboState, pads: LivePad[]) {
  s.t += 1;
  if (s.phase === 'over') return;
  if (s.phase === 'ready' || s.phase === 'point') {
    s.wait -= 1;
    if (s.phase === 'point') for (const r of s.r) fall(r);
    if (s.wait > 0) return;
    if (s.phase === 'point') {
      if (Math.max(...s.score) >= RING.toWin || s.round >= RING.rounds) {
        s.phase = 'over';
        s.won = s.score[0] === s.score[1] ? null : s.score[0]! > s.score[1]! ? 0 : 1;
        return;
      }
      s.round += 1;
      s.r = [robo(0), robo(1)];
      s.bolts = [];
      s.left = RING.time;
      s.phase = 'ready';
      s.wait = sec(1.2);
      return;
    }
    s.phase = 'play';
    fx(s, 'go', RING.w / 2, 40);
    return;
  }
  s.left -= 1;
  s.r.forEach((r, i) => {
    const p = pads[i] ?? NO_PAD;
    const other = s.r[1 - i]!;
    r.at += 1;
    if (r.safe) r.safe -= 1;
    if (r.link && --r.link === 0) r.combo = 0;
    if (r.act !== 'idle' && r.at >= LASTS[r.act]) act(r, 'idle');
    const free = r.act === 'idle';
    const ground = r.y <= 0;
    if (free && ground) r.f = other.x >= r.x ? 1 : -1;
    const wants = !!(p.b & LIVE_BTN.guard) && free && ground && r.en > 0;
    r.guard = wants;
    r.en = clamp(r.en + (r.guard ? -0.22 : 0.24), 0, RING.energy);
    if (r.guard && r.en <= 0) {
      act(r, 'broken');
      fx(s, 'break', r.x, r.y + 18);
    } else if (free && !r.guard) {
      if (p.hit & LIVE_BTN.punch) act(r, 'punch');
      else if (p.hit & LIVE_BTN.bolt && r.en >= RING.boltCost) {
        r.en -= RING.boltCost;
        act(r, 'bolt');
      } else if (p.hit & LIVE_BTN.jump && ground) {
        r.vy = 155;
        r.y = 0.01;
        fx(s, 'jump', r.x, 0);
      }
    }
    const walk = clamp(p.x, -1, 1);
    if (r.act === 'idle' && !r.guard) r.vx = walk * (walk * r.f < 0 ? 62 : 78);
    else if (r.act === 'punch') r.vx = r.at < 8 ? r.f * 40 : 0;
    else r.vx *= 0.86;
    if (r.act === 'bolt' && r.at === 9) {
      s.bolts.push({ x: r.x + r.f * 12, y: r.y + RING.boltY, v: r.f * 135, by: i });
      fx(s, 'bolt', r.x + r.f * 12, r.y + RING.boltY);
    }
    fall(r);
  });
  // They can't walk through each other.
  const [a, b] = s.r as [Robo, Robo];
  const gap = 2 * RING.body - Math.abs(a.x - b.x);
  if (gap > 0 && Math.abs(a.y - b.y) < 26 && a.act !== 'down' && b.act !== 'down') {
    const dir = a.x <= b.x ? 1 : -1;
    a.x = clamp(a.x - (dir * gap) / 2, RING.body, RING.w - RING.body);
    b.x = clamp(b.x + (dir * gap) / 2, RING.body, RING.w - RING.body);
  }
  // Both punches are looked at before either counts, so a trade is a trade.
  const lands = s.r.map((r, i) => {
    const o = s.r[1 - i]!;
    const ahead = (o.x - r.x) * r.f;
    return (
      r.act === 'punch' &&
      !r.used &&
      r.at >= 5 &&
      r.at <= 9 &&
      !o.safe &&
      ahead > -4 &&
      ahead < RING.reach &&
      Math.abs(o.y - r.y) < 24
    );
  });
  const facing = s.r.map((r) => r.f);
  lands.forEach((yes, i) => {
    const r = s.r[i]!;
    if (!yes) return;
    const third = r.combo >= 2;
    const blocked = strike(s, 1 - i, third ? 13 : 7, third ? 150 : 55, facing[i]!, third);
    r.used = true;
    r.combo = blocked || third ? 0 : r.combo + 1;
    r.link = r.combo ? 34 : 0;
    // A blocked third punch leaves the puncher open.
    if (blocked) r.vx = -facing[i]! * 40;
  });
  s.bolts = s.bolts.filter((q) => {
    q.x += q.v / LIVE_HZ;
    if (q.x < -6 || q.x > RING.w + 6) return false;
    const o = s.r[1 - q.by]!;
    if (o.safe || Math.abs(o.x - q.x) > RING.body || q.y < o.y - 2 || q.y > o.y + 34) return true;
    strike(s, 1 - q.by, 10, 70, Math.sign(q.v), false);
    return false;
  });
  // Two bolts meet: both are gone.
  if (s.bolts.length > 1) {
    const l = s.bolts.find((q) => q.by === 0);
    const m = s.bolts.find((q) => q.by === 1);
    if (l && m && Math.abs(l.x - m.x) < 5 && Math.abs(l.y - m.y) < 10) {
      fx(s, 'block', l.x, l.y);
      s.bolts = s.bolts.filter((q) => q !== l && q !== m);
    }
  }
  const ko = a.hp <= 0 || b.hp <= 0;
  if (!ko && s.left > 0) return;
  const ha = Math.round(a.hp);
  const hb = Math.round(b.hp);
  s.last = ha === hb ? null : ha > hb ? 0 : 1;
  if (s.last !== null) s.score[s.last]! += 1;
  if (ko) fx(s, 'ko', a.hp <= 0 ? a.x : b.x, 20);
  s.bolts = [];
  for (const r of s.r) r.guard = false;
  s.phase = 'point';
  s.wait = sec(2.4);
}
function fall(r: Robo) {
  r.x = clamp(r.x + r.vx / LIVE_HZ, RING.body, RING.w - RING.body);
  if (r.y <= 0 && r.vy <= 0) {
    r.y = 0;
    r.vy = 0;
    if (r.act === 'down') r.vx *= 0.9;
    return;
  }
  r.y += r.vy / LIVE_HZ;
  r.vy -= 290 / LIVE_HZ;
  if (r.y <= 0) {
    r.y = 0;
    r.vy = 0;
  }
}

// ---------------------------------------------------------------- both

export type LiveSim = PuckState | RoboState | GridState | BotsState | DuelState;
export function liveCreate(
  game: LiveGameId,
  /** To go on after the server that ran it went away: points and steps left. */
  from: {
    score?: number[];
    left?: number | null;
    seats?: number;
    track?: number;
    out?: number[];
  } = {},
): LiveSim {
  const seats = liveDuel(game) ? 2 : (from.seats ?? 2);
  const score = Array.from({ length: seats }, (_, i) => from.score?.[i] ?? 0);
  if (isDuel(game)) return DUELS[game].create(score, from.left ?? undefined, from.track ?? 0);
  if (game === 'puckclash') return puckCreate(score, from.left ?? undefined);
  if (game === 'roboring') return roboCreate(score);
  const s = game === 'gridrivals' ? gridCreate(score, from.track) : botsCreate(score);
  for (const seat of from.out ?? []) liveOut(game, s, seat);
  return s;
}
/** One step on. Changes `s`. */
export function liveStep(game: LiveGameId, s: LiveSim, pads: LivePad[]) {
  if (isDuel(game)) DUELS[game].step(s as DuelState, pads);
  else if (game === 'puckclash') puckStep(s as PuckState, pads);
  else if (game === 'roboring') roboStep(s as RoboState, pads);
  else if (game === 'gridrivals') gridStep(s as GridState, pads);
  else botsStep(s as BotsState, pads);
}
/** A player is gone for good; the others play on. Only in games for more than two. */
export function liveOut(game: LiveGameId, s: LiveSim, seat: number) {
  if (game === 'gridrivals') gridOut(s as GridState, seat);
  else if (game === 'lastbot') botsOut(s as BotsState, seat);
}
/** Who won it; nobody when all are level. */
export const liveWinners = (s: LiveSim): number[] => {
  if (s.won !== null) return [s.won];
  if (!('b' in s)) return [];
  const inIt = s.b.map((_, i) => i).filter((i) => !s.b[i]!.out);
  return s.score.length > 2 ? topSeats(s.score, inIt) : [];
};
export const liveReason = (game: LiveGameId, s: LiveSim): string => {
  if (isDuel(game)) return DUELS[game].reason(s as DuelState);
  if (game === 'gridrivals') return s.won === null ? 'time ran out' : 'first over the line';
  if (game === 'lastbot')
    return s.won === null ? 'the same number of rounds' : 'last one standing most often';
  if (game === 'roboring')
    return s.won === null ? 'both won the same number of rounds' : 'more rounds won';
  if (s.won === null) return 'level after the golden goal time';
  if ((s as PuckState).gold) return 'golden goal';
  return Math.max(...s.score) >= PUCK.toWin
    ? `first to ${PUCK.toWin} goals`
    : 'more goals when time ran out';
};

/** Who plays in a practice game: one computer, or three where more can play. */
export const practiceNames = (game: string): string[] =>
  isLiveGame(game) && !liveDuel(game)
    ? ['You', 'Computer 1', 'Computer 2', 'Computer 3']
    : ['You', 'Computer'];

/** Only numbers a player can really send. */
export function cleanLiveInput(game: LiveGameId, v: unknown): LiveInput | null {
  const o = v as Partial<LiveInput> | null;
  if (!o || ![o.x, o.y, o.b].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  return game === 'puckclash'
    ? { x: clamp(o.x!, 0, PUCK.w), y: clamp(o.y!, 0, PUCK.h), b: 0 }
    : {
        x: clamp(o.x!, -1, 1),
        y: game === 'lastbot' || isDuel(game) ? clamp(o.y!, -1, 1) : 0,
        b: Math.trunc(o.b!) & (isDuel(game) ? 31 : 15),
      };
}

/** Smaller on the way: two decimals are plenty. */
export const livePack = (s: LiveSim): LiveSim =>
  JSON.parse(
    JSON.stringify(s, (_, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)),
  ) as LiveSim;

// ---------------------------------------------------------------- the computer, to practise

const LEVEL: Record<Difficulty, number> = {
  beginner: 0,
  easy: 1,
  medium: 2,
  hard: 3,
  expert: 4,
  impossible: 5,
};
/** What the computer does in this step. `prev` = what it did in the step before. */
export function liveBot(
  game: LiveGameId,
  s: LiveSim,
  seat: number,
  level: Difficulty,
  prev: LiveInput,
): LiveInput {
  const k = LEVEL[level];
  if (isDuel(game)) return DUELS[game].bot(s as DuelState, seat as 0 | 1, k, prev);
  if (game === 'gridrivals') return gridBot(s as GridState, seat, k);
  if (game === 'lastbot') return botsBot(s as BotsState, seat, k, prev);
  return game === 'puckclash'
    ? puckBot(s as PuckState, seat as 0 | 1, k, prev)
    : roboBot(s as RoboState, seat as 0 | 1, k, prev);
}
function puckBot(s: PuckState, seat: 0 | 1, k: number, prev: LiveInput): LiveInput {
  // As seat 0 sees it: own goal at the bottom.
  const p = seat ? puckTurn(s.puck) : s.puck;
  const vx = seat ? -s.puck.vx : s.puck.vx;
  const vy = seat ? -s.puck.vy : s.puck.vy;
  const m = seat ? puckTurn(s.m[seat]!) : s.m[seat]!;
  const mid = PUCK.w / 2;
  const home = PUCK.h - 20;
  // Weak ones see the puck where it was and hit beside it; good ones see where it will be.
  const ahead = [-0.12, -0.05, 0, 0.03, 0.06, 0.08][k]!;
  const px = clamp(p.x + vx * ahead, PUCK.puck, PUCK.w - PUCK.puck);
  const py = Math.min(p.y + vy * ahead, PUCK.h - PUCK.puck);
  // Between the puck and the goal.
  let tx = mid + (px - mid) * 0.42;
  let ty = home;
  if (s.phase === 'play' && p.y > PUCK.h / 2 - 4) {
    if (vy > 45 + k * 9 && p.y < m.y) {
      // Coming in fast: stand in its way.
      let x = p.x + (vx * (m.y - p.y)) / vy;
      if (x < 0) x = -x;
      if (x > PUCK.w) x = 2 * PUCK.w - x;
      // Nobody reads every shot rightly.
      const slip = (chance(Math.floor(s.t / 45), seat + 7) - 0.5) * (74 - k * 10);
      tx = clamp(x, mid - PUCK.goal - 6, mid + PUCK.goal + 6) + slip;
    } else if (p.y > m.y - 5) {
      // Beside or behind: in front of the goal, on the side the puck is.
      tx = mid + Math.sign(px - mid) * 12;
      ty = PUCK.h - PUCK.mallet;
    } else {
      // Slow enough: through it, towards a corner of the goal or off the side wall.
      const c = chance(Math.floor(s.t / 50), seat + 3);
      const goal = c < 0.3 ? -mid : c > 0.7 ? PUCK.w + mid : mid + (c - 0.5) * 40;
      const d = Math.hypot(px - goal, py) || 1;
      const miss = (chance(Math.floor(s.t / 30), seat + 5) - 0.5) * (5 - k) * 2.4;
      tx = px + ((px - goal) / d) * 9 + miss;
      ty = m.y - py > 16 ? py + 9 : py - 6;
    }
  }
  const from = prev.x || prev.y ? (seat ? puckTurn(prev) : prev) : m;
  const v = [50, 85, 150, 225, 280, 340][k]! / LIVE_HZ;
  const d = Math.hypot(tx - from.x, ty - from.y);
  const q = d > v ? v / d : 1;
  const to = { x: from.x + (tx - from.x) * q, y: from.y + (ty - from.y) * q, b: 0 };
  return seat ? puckTurn(to) : to;
}
function roboBot(s: RoboState, seat: 0 | 1, k: number, prev: LiveInput): LiveInput {
  // A new idea every so often; slower thinkers hold on to the old one.
  const every = [34, 26, 19, 14, 10, 7][k]!;
  if (s.t % every && prev.b !== 0) return { ...prev, b: prev.b & LIVE_BTN.guard };
  if (s.t % every) return prev;
  const me = s.r[seat]!;
  const o = s.r[1 - seat]!;
  const dist = Math.abs(o.x - me.x);
  const to = Math.sign(o.x - me.x) || 1;
  const c = chance(s.t, seat + 11);
  const smart = 0.25 + k * 0.14;
  const bolt = s.bolts.find((q) => q.by !== seat && Math.sign(q.v) === -to);
  if (bolt && Math.abs(bolt.x - me.x) < 45 && c < smart)
    return { x: to, y: 0, b: c < smart / 2 ? LIVE_BTN.jump : LIVE_BTN.guard };
  if (o.act === 'punch' && dist < 32 && c < smart) return { x: 0, y: 0, b: LIVE_BTN.guard };
  if (o.safe) return { x: dist < 50 ? -to * 0.6 : 0, y: 0, b: 0 };
  if (dist < RING.reach) return { x: to, y: 0, b: c < 0.3 + smart * 0.65 ? LIVE_BTN.punch : 0 };
  if (dist > 70 && me.en >= RING.boltCost && c < smart * 0.5)
    return { x: 0, y: 0, b: LIVE_BTN.bolt };
  if (dist < 60 && c > 0.94) return { x: to, y: 0, b: LIVE_BTN.jump };
  return { x: c < 0.12 ? -to : to, y: 0, b: 0 };
}

// ---------------------------------------------------------------- the room

/** What the room keeps of it: points and the end. The game itself lives with who runs it. */
export interface LiveRoomState {
  game: LiveGameId;
  startedAt: number;
  ends: number;
  scores: number[];
  /** Steps left on the clock at the last report. */
  left: number | null;
  over: boolean;
  winners: number[];
  reason: string;
  /** Grid Rivals: which circuit. */
  track: number;
  /** Seats that are gone for good while the others play on. */
  drop: number[];
}
/** From the server that runs the game, never from a player. */
export type LiveSimReport = Pick<
  LiveRoomState,
  'scores' | 'left' | 'over' | 'winners' | 'reason'
> & { drop?: number[] };
const byScore = (scores: number[]) => {
  const w = topSeats(scores);
  return w.length === scores.length ? [] : w;
};
const live: RoomRules<LiveRoomState> = {
  setup: (seats, rand, o) => {
    const game = String(o?.settings?.game ?? '');
    const now = o?.now ?? Date.now();
    return {
      game: isLiveGame(game) ? game : 'puckclash',
      startedAt: now,
      ends: now + LIVE_MAX_MS,
      scores: Array.from({ length: seats }, () => 0),
      left: null,
      over: false,
      winners: [],
      reason: '',
      track: Math.floor(rand() * GRID_TRACKS),
      drop: [],
    };
  },
  toMove: (s) => (s.over ? [] : s.scores.map((_, i) => i).filter((i) => !s.drop.includes(i))),
  play: () => {
    throw new GameMoveError('This game is played live on the board');
  },
  view: (s) => ({ game: s.game, scores: s.scores, startedAt: s.startedAt, over: s.over }),
  outcome: (s): GameOutcome | null =>
    s.over
      ? { winners: s.winners, draw: !s.winners.length, scores: s.scores, reason: s.reason }
      : null,
  scores: (s) => s.scores,
  /** The server that runs it hears of this and takes them off the board. */
  drop: (s, seat) => ({ ...s, drop: [...new Set([...s.drop, seat])] }),
  deadline: (s) => (s.over ? null : s.ends),
  tick: (s, now) =>
    s.over || now < s.ends
      ? s
      : { ...s, over: true, winners: byScore(s.scores), reason: 'time ran out' },
  // The live board draws it; this is for the result and for screens without the board.
  scene: (v, _seat, ctx) => ({
    stats: (v as LiveRoomState).scores.map((n, i) => ({
      label: ctx.names[i] ?? `Player ${i + 1}`,
      value: String(n),
    })),
  }),
};
export const LIVE_RULES = { live } satisfies Record<string, RoomRules>;
export const liveReport = (s: LiveRoomState, r: LiveSimReport): LiveRoomState => ({
  ...s,
  ...r,
  drop: [...new Set([...s.drop, ...(r.drop ?? [])])],
});

// ---------------------------------------------------------------- over the wire

/** A device → server, often. */
export interface LiveInputMessage extends LiveInput {
  roomId: string;
  /** Counts up. */
  n: number;
}
/** Server → the players, LIVE_SNAP_HZ times a second. Seats, never people. */
export interface LiveSnap {
  roomId: string;
  s: LiveSim;
  /** The last input used, by seat: how long the way there and back takes. */
  n: number[];
  /** Waiting for this seat, and the time left for them. */
  wait: { seat: number; ms: number } | null;
}
