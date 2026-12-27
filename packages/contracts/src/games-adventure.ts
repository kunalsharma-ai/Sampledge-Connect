/**
 * Adventure games (docs/games-adventure.md): Coin Quest, Sky Glider, Festive Catch, Treasure Dive
 * and Hop Home. All characters, worlds and art are original.
 *
 * Real-time games with the same contract as every solo game: the device simulates and logs its
 * inputs, the server replays the log once at the end. So the simulations run in fixed 20 ms steps
 * with whole numbers only (thousandths of a tile), courses are pure functions of the seed, and
 * the state holds only what changes. `@sampledge/game-boards` draws them on a canvas.
 *
 * Input: `{ keys }` = the keys held from now on (KEY bits), `{ hop }` in Hop Home, `{ tick }` to
 * move the clock on. Every action first runs the simulation up to its time.
 */
import { seededRandom } from './games-rules.js';
import {
  byLevel,
  clone,
  difficultyRank,
  fail,
  isInt,
  tOf,
  type Difficulty,
  type SoloRules,
} from './games-solo.js';

export const STEP_MS = 20;
export const TICKS_PER_SEC = 1000 / STEP_MS;
/** Units in a tile. */
export const TILE = 1000;
/** Held keys. */
export const KEY = { left: 1, right: 2, up: 4, down: 8 } as const;

export type AdventureEvent = { k: string; x: number; y: number; at: number };
export interface GameRun {
  seed: number;
  difficulty: Difficulty;
  tick: number;
  keys: number;
  lives: number;
  pts: number;
  coins: number;
  over: 'won' | 'lost' | null;
  /** Can't be hurt until this step. */
  safe: number;
  lastT: number;
  /** The last few things that happened, for effects and sounds. */
  ev: AdventureEvent[];
  /** Good and bad moments (accuracy). */
  right: number;
  wrong: number;
}
export const newRun = (seed: number, difficulty: Difficulty, lives: number): GameRun => ({
  seed,
  difficulty,
  tick: 0,
  keys: 0,
  lives,
  pts: 0,
  coins: 0,
  over: null,
  safe: 0,
  lastT: 0,
  ev: [],
  right: 0,
  wrong: 0,
});
export const happen = (s: GameRun, k: string, x: number, y: number) => {
  s.ev.push({ k, x: Math.round(x), y: Math.round(y), at: s.tick });
  if (s.ev.length > 12) s.ev.splice(0, s.ev.length - 12);
};
/** Takes a life; the run ends when none are left. */
export const hurt = (s: GameRun, x: number, y: number, safeTicks = 90) => {
  s.lives -= 1;
  s.wrong += 1;
  s.safe = s.tick + safeTicks;
  happen(s, 'hurt', x, y);
  if (s.lives <= 0) {
    s.over = 'lost';
    happen(s, 'lost', x, y);
  }
};
/** Back and forth between 0 and `span`, moving `v` a step. */
export const sweep = (span: number, v: number, tick: number, phase = 0): number => {
  if (span <= 0) return 0;
  const p = (((tick * v + phase) % (span * 2)) + span * 2) % (span * 2);
  return p < span ? p : span * 2 - p;
};
const has = (list: readonly number[], i: number) => list.includes(i);
const overlap = (
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
) => ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;

/** Courses are worked out once and shared by every step (they only depend on the seed). */
export function remember<T>(make: (seed: number, d: Difficulty, n: number) => T) {
  const kept = new Map<string, T>();
  return (seed: number, d: Difficulty, n = 0): T => {
    const key = `${seed}.${d}.${n}`;
    let v = kept.get(key);
    if (!v) {
      v = make(seed, d, n);
      if (kept.size > 11) kept.delete(kept.keys().next().value!);
      kept.set(key, v);
    }
    return v;
  };
}

/** Wraps a simulation as solo rules: clock checks, stepping and held keys are the same for all. */
export function realtime<S extends GameRun>(def: {
  create(seed: number, d: Difficulty): S;
  step(s: S): void;
  act?(s: S, a: Record<string, unknown>): boolean;
  summary(s: S): string;
  stats(s: S): { label: string; value: string }[];
}): SoloRules<S> {
  return {
    create: def.create,
    apply(s, a) {
      const t = tOf(a);
      if (t < s.lastT) fail('Out of order');
      if (s.over) fail('The run is over');
      const n = clone(s);
      n.lastT = t;
      const target = Math.floor(t / STEP_MS);
      while (n.tick < target && !n.over) {
        n.tick += 1;
        def.step(n);
      }
      const act = (a ?? {}) as Record<string, unknown>;
      if (n.over || act.tick) return n;
      if (act.keys !== undefined) {
        if (!isInt(act.keys, 0, 15)) fail('Unknown keys');
        n.keys = act.keys as number;
      } else if (!def.act?.(n, act)) fail('Unknown move');
      return n;
    },
    status: (s) => ({
      done: s.over !== null,
      won: s.over === 'won',
      score: s.pts,
      summary: def.summary(s),
    }),
    scene: (s) => ({
      status: s.over ? (s.over === 'won' ? 'You made it!' : s.lives > 0 ? 'So close' : 'Out of lives') : def.summary(s), // prettier-ignore
      stats: def.stats(s),
    }),
  };
}
export const tickSecs = (ticks: number) => Math.max(0, Math.ceil(ticks / TICKS_PER_SEC));

// =============================================================== Coin Quest

export const CQ = {
  stages: 3,
  w: 92,
  h: 12,
  /** The hero's body. */
  pw: 620,
  ph: 860,
  /** Boings (the round hoppers you bounce on). */
  fw: 760,
  fh: 700,
} as const;
export const CQ_STAGES = ['Meadow Mile', 'Lantern Cave', 'Cloud Castle'] as const;
/** 0 air, 1 ground, 2 one-way platform, 3 crate, 4 prize box, 5 thorns. */
export type CqTile = 0 | 1 | 2 | 3 | 4 | 5;
export interface CqCourse {
  tiles: CqTile[];
  coins: { x: number; y: number; gem: boolean }[];
  foes: { x: number; y: number; span: number; v: number; phase: number }[];
  start: { x: number; y: number };
  mid: { x: number; y: number };
  goal: number;
  ticks: number;
}
export interface CoinQuestState extends GameRun {
  game: 'coinquest';
  stage: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ground: boolean;
  /** Last step on the ground, and last step jump was pressed (forgiving jumps). */
  coyote: number;
  buffer: number;
  jumpHeld: boolean;
  face: 1 | -1;
  got: number[];
  boxes: number[];
  gone: number[];
  combo: number;
  mid: boolean;
  /** The step this stage started. */
  from: number;
  stomps: number;
}
const cqTile = (c: CqCourse, col: number, row: number): CqTile =>
  col < 0 || col >= CQ.w ? 1 : row < 0 || row >= CQ.h ? 0 : c.tiles[row * CQ.w + col]!;

export const cqCourse = remember((seed, d, stage): CqCourse => {
  const rand = seededRandom((seed ^ ((stage + 1) * 7919)) >>> 0);
  const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const tiles: CqTile[] = Array(CQ.w * CQ.h).fill(0);
  const set = (col: number, row: number, v: CqTile) => {
    if (col >= 0 && col < CQ.w && row >= 0 && row < CQ.h) tiles[row * CQ.w + col] = v;
  };
  const coins: CqCourse['coins'] = [];
  const foes: CqCourse['foes'] = [];
  const coin = (col: number, row: number, gem = false) =>
    coins.push({ x: col * TILE + 500, y: row * TILE + 500, gem });
  let g = 3; // ground height in tiles
  let c = 0;
  const top = () => CQ.h - g;
  const flat = (n: number) => {
    for (let k = 0; k < n && c < CQ.w; k++, c++) for (let r = top(); r < CQ.h; r++) set(c, r, 1);
  };
  const foeV = byLevel(d, 16, 22, 30, 38, 46, 54) + stage * 3;
  const foe = (from: number, to: number) =>
    foes.push({
      x: from * TILE,
      y: top() * TILE - CQ.fh,
      span: (to - from) * TILE,
      v: foeV,
      phase: int(0, (to - from) * 2) * TILE,
    });
  flat(7);
  coin(5, top() - 1);
  let mid = { x: 0, y: 0 };
  // No challenge comes back until four others have been.
  const seen: number[] = [];
  while (c < CQ.w - 14) {
    if (!mid.x && c > CQ.w / 2 - 4) {
      mid = { x: c * TILE + 200, y: top() * TILE - CQ.ph };
      flat(3);
    }
    let kind = int(0, 7);
    if (seen.includes(kind)) kind = [0, 1, 2, 3, 4, 5, 6, 7].find((k) => !seen.includes(k))!;
    seen.push(kind);
    if (seen.length > 4) seen.shift();
    if (kind === 0) {
      const w = Math.min(byLevel(d, 2, 2, 3, 3, 4, 4), 2 + int(0, 2));
      for (let k = 0; k < w; k++) coin(c + k, top() - 3 - (k > 0 && k < w - 1 ? 1 : 0));
      c += w;
      flat(3);
    } else if (kind === 1) {
      g = Math.max(2, Math.min(5, g + (rand() < 0.5 ? -1 : 1) * int(1, 2)));
      coin(c + 1, top() - 1);
      coin(c + 2, top() - 1);
      flat(4);
    } else if (kind === 2) {
      for (let k = 1; k < 5; k++) {
        set(c + k, top() - 3, 2);
        coin(c + k, top() - 4, k === 4 && rand() < 0.5);
      }
      if (difficultyRank(d) > 0) foe(c + 1, c + 5);
      flat(7);
    } else if (kind === 3) {
      for (let k = 0; k < 3; k++) set(c + 2 + k, top() - 4, k === 1 || rand() < 0.35 ? 4 : 3);
      flat(7);
    } else if (kind === 4) {
      const w = byLevel(d, 1, 1, 1, 2, 2, 2);
      flat(2);
      for (let k = 0; k < w; k++) set(c + k, top() - 1, 5);
      coin(c, top() - 4);
      flat(w + 3);
    } else if (kind === 5) {
      foe(c + 1, c + 6);
      if (difficultyRank(d) >= 4) foe(c + 2, c + 7);
      coin(c + 3, top() - 3);
      coin(c + 4, top() - 3);
      flat(8);
    } else if (kind === 6) {
      for (let k = 0; k < 3; k++) for (let y = 0; y <= k; y++) set(c + 1 + k, top() - 1 - y, 3);
      coin(c + 3, top() - 4, true);
      flat(6);
    } else {
      // A wide gap with two stepping platforms.
      set(c + 2, top() - 1, 2);
      set(c + 3, top() - 1, 2);
      set(c + 6, top() - 1, 2);
      set(c + 7, top() - 1, 2);
      coin(c + 2, top() - 2);
      coin(c + 3, top() - 2);
      coin(c + 6, top() - 2);
      coin(c + 7, top() - 2);
      c += 9;
      flat(3);
    }
    // A little trail between challenges, now and then on another level.
    if (rand() < 0.35) g = Math.max(2, Math.min(5, g + (g > 3 ? -1 : 1)));
    coin(c, top() - 1);
    coin(c + 1, top() - 1);
    flat(2);
  }
  flat(CQ.w - c);
  return {
    tiles,
    coins,
    foes,
    start: { x: 1500, y: (CQ.h - 3) * TILE - CQ.ph },
    mid,
    goal: (CQ.w - 4) * TILE,
    ticks: byLevel(d, 150, 130, 110, 95, 80, 70) * TICKS_PER_SEC,
  };
});
export const cqFoeX = (f: CqCourse['foes'][number], tick: number) =>
  f.x + sweep(f.span, f.v, tick, f.phase);
export const cqTimeLeft = (s: CoinQuestState) =>
  tickSecs(cqCourse(s.seed, s.difficulty, s.stage).ticks - (s.tick - s.from));

const CQ_GRAVITY = 8;
const CQ_JUMP = 236;
const CQ_RUN = 104;
function cqRespawn(s: CoinQuestState, c: CqCourse) {
  const at = s.mid ? c.mid : c.start;
  s.x = at.x;
  s.y = at.y;
  s.vx = 0;
  s.vy = 0;
  s.combo = 0;
}
function cqStep(s: CoinQuestState) {
  const c = cqCourse(s.seed, s.difficulty, s.stage);
  if (s.tick - s.from >= c.ticks) {
    s.over = 'lost';
    s.wrong += 1;
    happen(s, 'time', s.x, s.y);
    return;
  }
  const dir = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
  if (dir) {
    s.face = dir as 1 | -1;
    s.vx = Math.max(-CQ_RUN, Math.min(CQ_RUN, s.vx + dir * (s.vx * dir < 0 ? 14 : 7)));
  } else s.vx = Math.abs(s.vx) <= 9 ? 0 : s.vx - Math.sign(s.vx) * 9;
  // Jump: a press up to 6 steps early, or just after running off an edge, still counts.
  const held = !!(s.keys & KEY.up);
  if (held && !s.jumpHeld) s.buffer = s.tick + 6;
  s.jumpHeld = held;
  if (s.ground) s.coyote = s.tick + 5;
  if (s.buffer >= s.tick && s.coyote >= s.tick) {
    s.vy = -CQ_JUMP;
    s.ground = false;
    s.buffer = 0;
    s.coyote = 0;
    happen(s, 'jump', s.x, s.y);
  } else if (!held && s.vy < -90) s.vy = -90;
  s.vy = Math.min(230, s.vy + CQ_GRAVITY);
  // Sideways, then up or down.
  const solid = (col: number, row: number) => {
    const v = cqTile(c, col, row);
    return v === 1 || v === 3 || v === 4;
  };
  const rows = [
    Math.floor(s.y / TILE),
    Math.floor((s.y + CQ.ph / 2) / TILE),
    Math.floor((s.y + CQ.ph - 1) / TILE),
  ];
  s.x += s.vx;
  if (s.vx > 0) {
    const col = Math.floor((s.x + CQ.pw) / TILE);
    if (rows.some((r) => solid(col, r))) {
      s.x = col * TILE - CQ.pw - 1;
      s.vx = 0;
    }
  } else if (s.vx < 0) {
    const col = Math.floor(s.x / TILE);
    if (rows.some((r) => solid(col, r))) {
      s.x = (col + 1) * TILE;
      s.vx = 0;
    }
  }
  const cols = [Math.floor((s.x + 60) / TILE), Math.floor((s.x + CQ.pw - 60) / TILE)];
  const feet = s.y + CQ.ph;
  s.y += s.vy;
  s.ground = false;
  if (s.vy >= 0) {
    const row = Math.floor((s.y + CQ.ph) / TILE);
    if (cols.some((k) => solid(k, row) || (cqTile(c, k, row) === 2 && feet <= row * TILE))) {
      s.y = row * TILE - CQ.ph;
      s.vy = 0;
      s.ground = true;
      s.combo = 0;
    }
  } else {
    const row = Math.floor(s.y / TILE);
    const hit = cols.filter((k) => solid(k, row));
    if (hit.length) {
      s.y = (row + 1) * TILE;
      s.vy = 0;
      for (const k of new Set(hit)) {
        const i = row * CQ.w + k;
        if (cqTile(c, k, row) === 4 && !has(s.boxes, i)) {
          s.boxes.push(i);
          s.coins += 3;
          s.pts += 60;
          s.right += 1;
          happen(s, 'box', k * TILE + 500, row * TILE);
          break;
        }
      }
    }
  }
  if (s.y > (CQ.h + 1) * TILE) {
    hurt(s, s.x, CQ.h * TILE);
    if (!s.over) cqRespawn(s, c);
    return;
  }
  const footRow = Math.floor((s.y + CQ.ph - 100) / TILE);
  if (s.tick >= s.safe && cols.some((k) => cqTile(c, k, footRow) === 5)) {
    hurt(s, s.x, s.y);
    if (s.over) return;
    s.vy = -150;
  }
  c.coins.forEach((o, i) => {
    if (Math.abs(o.x - s.x - CQ.pw / 2) > 620 || Math.abs(o.y - s.y - CQ.ph / 2) > 720) return;
    if (has(s.got, i)) return;
    s.got.push(i);
    s.coins += 1;
    s.right += 1;
    s.pts += o.gem ? 50 : 10;
    happen(s, o.gem ? 'gem' : 'coin', o.x, o.y);
  });
  for (const [i, f] of c.foes.entries()) {
    if (has(s.gone, i)) continue;
    const fx = cqFoeX(f, s.tick);
    if (!overlap(s.x + 60, s.y, CQ.pw - 120, CQ.ph, fx + 60, f.y + 100, CQ.fw - 120, CQ.fh - 100))
      continue;
    if (s.vy > 0 && s.y + CQ.ph - s.vy <= f.y + 330) {
      s.gone.push(i);
      s.combo += 1;
      s.stomps += 1;
      s.right += 1;
      s.pts += 40 * Math.min(5, s.combo);
      s.vy = held ? -210 : -150;
      happen(s, 'stomp', fx, f.y);
    } else if (s.tick >= s.safe) {
      hurt(s, s.x, s.y);
      if (s.over) return;
      s.vy = -150;
      s.vx = fx > s.x ? -90 : 90;
    }
  }
  if (!s.mid && s.x >= c.mid.x) {
    s.mid = true;
    happen(s, 'flag', c.mid.x, c.mid.y);
  }
  if (s.x + CQ.pw >= c.goal) {
    s.pts += 300 + 5 * cqTimeLeft(s);
    happen(s, 'stage', s.x, s.y);
    if (s.stage + 1 >= CQ.stages) {
      s.pts += 200 * s.lives;
      s.over = 'won';
      return;
    }
    s.stage += 1;
    s.from = s.tick;
    s.mid = false;
    s.got = [];
    s.boxes = [];
    s.gone = [];
    s.safe = s.tick + 50;
    cqRespawn(s, cqCourse(s.seed, s.difficulty, s.stage));
  }
}
const coinquest = realtime<CoinQuestState>({
  create(seed, d) {
    const { start } = cqCourse(seed, d, 0);
    return {
      ...newRun(seed, d, byLevel(d, 6, 5, 4, 3, 2, 1)),
      game: 'coinquest',
      stage: 0,
      x: start.x,
      y: start.y,
      vx: 0,
      vy: 0,
      ground: true,
      coyote: 0,
      buffer: 0,
      jumpHeld: false,
      face: 1,
      got: [],
      boxes: [],
      gone: [],
      combo: 0,
      mid: false,
      from: 0,
      stomps: 0,
    };
  },
  step: cqStep,
  summary: (s) =>
    s.over === 'won'
      ? `All ${CQ.stages} stages · ${s.coins} coins`
      : `Stage ${s.stage + 1} of ${CQ.stages}: ${CQ_STAGES[s.stage]} · ${s.coins} coins`,
  stats: (s) => [
    { label: 'Score', value: String(s.pts) },
    { label: 'Coins', value: String(s.coins) },
    { label: 'Lives', value: String(s.lives) },
    { label: 'Time', value: `${cqTimeLeft(s)} s` },
  ],
});

// =============================================================== Sky Glider

export const SG = { h: 10_000, w: 16_000, px: 3000, r: 330, gate: 5600, gateW: 1100 } as const;
export interface SgGate {
  x: number;
  /** Middle of the gap, how far it drifts and how fast. */
  y: number;
  gap: number;
  span: number;
  v: number;
  phase: number;
}
export interface SgCourse {
  gates: SgGate[];
  stars: { x: number; y: number; big: boolean }[];
  goal: number;
  speed: number;
}
export interface SkyGliderState extends GameRun {
  game: 'skyglider';
  x: number;
  y: number;
  vy: number;
  gate: number;
  got: number[];
  streak: number;
}
export const sgCourse = remember((seed, d): SgCourse => {
  const rand = seededRandom((seed ^ 0x5b17) >>> 0);
  const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const n = byLevel(d, 20, 24, 28, 32, 36, 40);
  const gates: SgGate[] = [];
  const stars: SgCourse['stars'] = [];
  let y = 5000;
  for (let i = 0; i < n; i++) {
    const gap = byLevel(d, 4200, 3700, 3200, 2800, 2500, 2250) - Math.floor((i * 300) / n);
    const lo = gap / 2 + 500;
    const next = Math.max(lo, Math.min(SG.h - lo, y + int(-2300, 2300)));
    const moves = rand() < byLevel(d, 0, 0, 0.2, 0.35, 0.5, 0.65);
    const span = moves ? byLevel(d, 0, 0, 700, 900, 1100, 1300) : 0;
    const x = 9000 + i * SG.gate;
    for (let k = 1; k <= 3; k++) {
      if (rand() < 0.25) continue;
      stars.push({
        x: x - SG.gate + Math.floor(((SG.gate - SG.gateW) * k) / 4) + SG.gateW,
        y: Math.round(y + ((next - y) * k) / 4),
        big: rand() < 0.12,
      });
    }
    gates.push({
      x,
      y: Math.round(Math.max(lo, Math.min(SG.h - lo - span, next - span / 2))),
      gap: Math.round(gap),
      span,
      v: moves ? byLevel(d, 0, 0, 14, 18, 22, 26) : 0,
      phase: int(0, 2000),
    });
    y = next;
  }
  return {
    gates,
    stars,
    goal: 9000 + n * SG.gate,
    speed: byLevel(d, 62, 70, 80, 90, 100, 110),
  };
});
export const sgGapY = (g: SgGate, tick: number) => g.y + sweep(g.span, g.v, tick, g.phase);
function sgStep(s: SkyGliderState) {
  const c = sgCourse(s.seed, s.difficulty);
  s.x += c.speed;
  s.vy = Math.max(-120, Math.min(120, s.vy + (s.keys & KEY.up ? -7 : 6)));
  s.y += s.vy;
  if (s.y < SG.r) {
    s.y = SG.r;
    s.vy = 0;
  } else if (s.y > SG.h - SG.r) {
    s.y = SG.h - SG.r;
    s.vy = 0;
  }
  c.stars.forEach((o, i) => {
    if (Math.abs(o.x - s.x) > 620 || Math.abs(o.y - s.y) > 620 || has(s.got, i)) return;
    s.got.push(i);
    s.coins += 1;
    s.streak += 1;
    s.right += 1;
    s.pts += (o.big ? 40 : 10) * Math.min(5, 1 + Math.floor(s.streak / 5));
    happen(s, o.big ? 'gem' : 'coin', o.x, o.y);
  });
  const g = c.gates[s.gate];
  if (g) {
    if (s.tick >= s.safe && s.x + SG.r > g.x && s.x - SG.r < g.x + SG.gateW) {
      const mid = sgGapY(g, s.tick);
      if (s.y - SG.r < mid - g.gap / 2 || s.y + SG.r > mid + g.gap / 2) {
        s.streak = 0;
        // Safe for long enough to clear this gate.
        hurt(s, s.x, s.y, 75);
        if (s.over) return;
      }
    }
    if (s.x - SG.r >= g.x + SG.gateW) {
      s.gate += 1;
      if (s.tick >= s.safe) {
        s.right += 1;
        s.pts += 25;
        happen(s, 'gate', s.x, s.y);
      }
    }
  }
  if (s.x >= c.goal) {
    s.pts += 500 + 200 * s.lives;
    s.over = 'won';
    happen(s, 'stage', s.x, s.y);
  }
}
const skyglider = realtime<SkyGliderState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 4, 3, 2, 1)),
    game: 'skyglider',
    x: 0,
    y: 5000,
    vy: 0,
    gate: 0,
    got: [],
    streak: 0,
  }),
  step: sgStep,
  summary: (s) =>
    `${s.gate} of ${sgCourse(s.seed, s.difficulty).gates.length} gates · ${s.coins} stars`,
  stats: (s) => [
    { label: 'Score', value: String(s.pts) },
    { label: 'Stars', value: String(s.coins) },
    { label: 'Lives', value: String(s.lives) },
  ],
});

// =============================================================== Festive Catch

/** The seasons: how it looks and what falls. The rules are the same for each. */
export const FESTIVE_THEMES = [
  { id: 'winter', title: 'Winter gifts', emoji: '🎁', blurb: 'Presents and snow', good: ['🎁', '🧸', '🍪', '🧦'], best: '⭐', bad: '🪨' },
  { id: 'lights', title: 'Festival of lights', emoji: '🪔', blurb: 'Diyas and sweets', good: ['🪔', '🍬', '🌼', '🍯'], best: '✨', bad: '🧨' },
  { id: 'colours', title: 'Festival of colours', emoji: '🌈', blurb: 'Colour powder and flowers', good: ['🌸', '🥭', '🍡', '🌺'], best: '🌈', bad: '🪣' },
  { id: 'harvest', title: 'Harvest time', emoji: '🌾', blurb: 'Fruit from the orchard', good: ['🍎', '🍐', '🥕', '🌽'], best: '🍯', bad: '🐝' },
  { id: 'newyear', title: 'New year', emoji: '🎉', blurb: 'Party in the sky', good: ['🎈', '🧁', '🎀', '🎵'], best: '🌟', bad: '💣' },
] as const; // prettier-ignore
export type FestiveTheme = (typeof FESTIVE_THEMES)[number]['id'];
export const FC = {
  w: 16_000,
  h: 10_000,
  basket: 1900,
  floor: 8900,
  /** The last wave is the bonus: only good things, and they pay double. */
  waves: 4,
  /** How far the magnet pulls. */
  pull: 4200,
} as const;
/** What the falling helpers do, and for how many steps. */
export const FC_POWERS = {
  magnet: { emoji: '🧲', title: 'Magnet', ticks: 400 },
  slow: { emoji: '⏳', title: 'Slow time', ticks: 300 },
  double: { emoji: '✖️2️⃣', title: 'Double points', ticks: 400 },
  shield: { emoji: '🛡️', title: 'Shield', ticks: 0 },
} as const;
export type FcPower = keyof typeof FC_POWERS;
const FC_POWER_IDS = Object.keys(FC_POWERS) as FcPower[];
export interface FcItem {
  /** Fall clock it appears at (two a step, one while time is slowed), where, speed and sway. */
  at: number;
  x: number;
  v: number;
  sway: number;
  kind: 'good' | 'best' | 'bad' | 'heart' | FcPower;
  look: number;
  wave: number;
}
export interface FestiveCatchState extends GameRun {
  game: 'festivecatch';
  theme: FestiveTheme;
  x: number;
  vx: number;
  /** Where a finger or the mouse wants the basket, or null while keys steer. */
  to: number | null;
  /** The fall clock: slowed time only slows what falls. */
  fall: number;
  /** Items dealt with so far (caught or landed); the rest are still to come. */
  done: number[];
  /** First item not dealt with yet. */
  next: number;
  streak: number;
  best: number;
  caught: number;
  missed: number;
  wave: number;
  /** The step each helper runs out; `shield` is on until something bad hits it. */
  magnet: number;
  slow: number;
  double: number;
  shield: boolean;
  /** Good things missed in this wave (a clean wave pays a bonus). */
  slips: number;
}
export const fcItems = remember((seed, d): FcItem[] => {
  const rand = seededRandom((seed ^ 0x7c3d) >>> 0);
  const per = byLevel(d, 14, 18, 22, 26, 30, 34);
  const out: FcItem[] = [];
  let at = 80;
  let x = 8000;
  let sincePower = 0;
  for (let wave = 0; wave < FC.waves; wave++) {
    const bonus = wave === FC.waves - 1;
    const n = bonus ? 12 : per;
    for (let i = 0; i < n; i++) {
      const p = rand();
      sincePower += 1;
      let kind: FcItem['kind'] = 'good';
      if (bonus) kind = p > 0.7 ? 'best' : 'good';
      else if (sincePower > 12 && p > 0.55) {
        kind = FC_POWER_IDS[Math.floor(rand() * FC_POWER_IDS.length)]!;
        sincePower = 0;
      } else if (i > 2 && p < byLevel(d, 0.08, 0.13, 0.18, 0.22, 0.26, 0.3)) kind = 'bad';
      else if (p > 0.985) kind = 'heart';
      else if (p > 0.91) kind = 'best';
      // The next one is always within reach of the last.
      x = Math.max(900, Math.min(FC.w - 900, x + Math.floor((rand() - 0.5) * (bonus ? 5000 : 9000)))); // prettier-ignore
      const sway = kind === 'bad' ? 0 : Math.floor(rand() * byLevel(d, 200, 400, 600, 800, 900, 1000)); // prettier-ignore
      out.push({
        at,
        // Swaying never takes it off the picture.
        x: Math.max(700 + sway, Math.min(FC.w - 700 - sway, x)),
        v: byLevel(d, 42, 50, 58, 67, 76, 86) + wave * 9,
        sway,
        kind,
        look: Math.floor(rand() * 4),
        wave,
      });
      at += 2 * (bonus ? 22 : byLevel(d, 62, 54, 46, 40, 35, 31) - wave * 3);
    }
    // A breath between waves.
    at += 150;
  }
  return out;
});
/** Where an item is on the fall clock; a magnet draws good things to the basket as they land. */
export const fcAt = (o: FcItem, fall: number, pull: number | null = null) => {
  const y = -600 + Math.floor(((fall - o.at) * o.v) / 2);
  let x = o.x + (o.sway ? sweep(o.sway * 2, 8, fall - o.at, o.sway) - o.sway : 0);
  if (pull !== null && o.kind !== 'bad' && y > 4500 && Math.abs(pull - x) < FC.pull)
    x += Math.trunc(((pull - x) * Math.min(3400, y - 4500)) / 3400);
  return { x, y };
};
export const fcPull = (s: FestiveCatchState) => (s.magnet > s.tick ? s.x : null);
/** Share of the good things to catch for a win. */
export const fcTarget = (d: Difficulty) => byLevel(d, 50, 55, 60, 65, 70, 75);
export const fcPct = (s: Pick<FestiveCatchState, 'caught' | 'missed'>) =>
  Math.floor((s.caught * 100) / Math.max(1, s.caught + s.missed));
/** Points are worth more the longer the streak. */
export const fcTimes = (s: Pick<FestiveCatchState, 'streak'>) =>
  Math.min(5, 1 + Math.floor(s.streak / 6));
function fcMove(s: FestiveCatchState) {
  const top = 230;
  let dir = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
  if (!dir && s.to !== null) {
    // Follow the finger: straight there, slowing down for the last bit, never past it.
    const off = s.to - s.x;
    if (Math.abs(off) <= top) {
      s.x = s.to;
      s.vx = Math.trunc(off / 2);
      return;
    }
    dir = off > 0 ? 1 : -1;
    s.vx = Math.max(-top, Math.min(top, s.vx + dir * (s.vx * dir < 0 ? 90 : 45)));
    if (Math.abs(s.vx) > Math.abs(off)) s.vx = off;
  } else
    s.vx = dir
      ? Math.max(-top, Math.min(top, s.vx + dir * (s.vx * dir < 0 ? 55 : 24)))
      : Math.abs(s.vx) <= 30
        ? 0
        : s.vx - Math.sign(s.vx) * 30;
  s.x += s.vx;
}
function fcStep(s: FestiveCatchState) {
  const items = fcItems(s.seed, s.difficulty);
  fcMove(s);
  const edge = FC.basket / 2;
  if (s.x < edge || s.x > FC.w - edge) {
    s.x = Math.max(edge, Math.min(FC.w - edge, s.x));
    s.vx = 0;
  }
  s.fall += s.slow > s.tick ? 1 : 2;
  const pull = fcPull(s);
  for (let i = s.next; i < items.length && items[i]!.at <= s.fall; i++) {
    if (has(s.done, i)) continue;
    const o = items[i]!;
    const p = fcAt(o, s.fall, pull);
    if (p.y < FC.floor - 700) continue;
    if (Math.abs(p.x - s.x) <= FC.basket / 2 + 250) {
      s.done.push(i);
      if (o.kind === 'bad') {
        s.streak = 0;
        if (s.shield) {
          s.shield = false;
          happen(s, 'block', p.x, p.y);
          continue;
        }
        hurt(s, p.x, p.y, 0);
        if (s.over) return;
      } else if (o.kind === 'heart') {
        s.lives = Math.min(9, s.lives + 1);
        happen(s, 'heart', p.x, p.y);
      } else if (o.kind === 'shield') {
        s.shield = true;
        happen(s, 'shield', p.x, p.y);
      } else if (o.kind === 'magnet' || o.kind === 'slow' || o.kind === 'double') {
        s[o.kind] = s.tick + FC_POWERS[o.kind].ticks;
        happen(s, o.kind, p.x, p.y);
      } else {
        s.streak += 1;
        s.best = Math.max(s.best, s.streak);
        s.caught += 1;
        s.coins += 1;
        s.right += 1;
        s.pts += (o.kind === 'best' ? 50 : 10) * fcTimes(s) * (s.double > s.tick ? 2 : 1) * (o.wave === FC.waves - 1 ? 2 : 1); // prettier-ignore
        happen(s, o.kind === 'best' ? 'gem' : 'coin', p.x, p.y);
      }
    } else if (p.y > FC.floor) {
      s.done.push(i);
      // The bonus wave is only for extra points: a miss there costs nothing.
      if ((o.kind === 'good' || o.kind === 'best') && o.wave < FC.waves - 1) {
        s.streak = 0;
        s.missed += 1;
        s.slips += 1;
        s.wrong += 1;
        happen(s, 'miss', p.x, FC.floor);
      }
    }
  }
  while (has(s.done, s.next)) {
    s.done.splice(s.done.indexOf(s.next), 1);
    s.next += 1;
  }
  const now = items[s.next]?.wave ?? FC.waves;
  if (now > s.wave) {
    if (!s.slips) {
      s.pts += 100;
      happen(s, 'clean', s.x, FC.floor - 2200);
    }
    s.slips = 0;
    s.wave = now;
    if (now < FC.waves) happen(s, 'wave', FC.w / 2, 4200);
  }
  if (s.next >= items.length) {
    s.over = fcPct(s) >= fcTarget(s.difficulty) ? 'won' : 'lost';
    if (s.over === 'won') s.pts += 300 + 100 * s.lives;
    happen(s, s.over === 'won' ? 'stage' : 'lost', s.x, FC.floor);
  }
}
const festive = (theme: FestiveTheme) =>
  realtime<FestiveCatchState>({
    create: (seed, d) => ({
      ...newRun(seed, d, byLevel(d, 6, 5, 4, 3, 2, 1)),
      game: 'festivecatch',
      theme,
      x: 8000,
      vx: 0,
      to: null,
      fall: 0,
      done: [],
      next: 0,
      streak: 0,
      best: 0,
      caught: 0,
      missed: 0,
      wave: 0,
      magnet: 0,
      slow: 0,
      double: 0,
      shield: false,
      slips: 0,
    }),
    step: fcStep,
    // The finger's place, sent as it moves; null when it lifts.
    act(s, a) {
      if (a.to !== null && !isInt(a.to, 0, FC.w)) return false;
      s.to = a.to as number | null;
      return true;
    },
    summary: (s) =>
      s.over === 'lost' && s.lives > 0
        ? `Caught ${fcPct(s)}%, needed ${fcTarget(s.difficulty)}%`
        : `Caught ${s.caught} of ${s.caught + s.missed} · best streak ${s.best}`,
    stats: (s) => [
      { label: 'Score', value: String(s.pts) },
      { label: 'Caught', value: `${s.caught}/${s.caught + s.missed}` },
      { label: 'Lives', value: String(s.lives) },
    ],
  });

// =============================================================== Treasure Dive

export const TD = { w: 16, h: 44, sea: 3, r: 330 } as const;
export interface TdCourse {
  /** Rock per tile. */
  rock: boolean[];
  chests: { x: number; y: number }[];
  air: { x: number; y: number }[];
  jelly: { x: number; y: number; span: number; v: number; phase: number }[];
  need: number;
  airTicks: number;
}
export interface TreasureDiveState extends GameRun {
  game: 'treasuredive';
  x: number;
  y: number;
  vx: number;
  vy: number;
  face: 1 | -1;
  /** Steps of air left. */
  air: number;
  got: number[];
  used: number[];
}
export const tdCourse = remember((seed, d): TdCourse => {
  const rand = seededRandom((seed ^ 0x2f91) >>> 0);
  const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const rock: boolean[] = Array(TD.w * TD.h).fill(false);
  const set = (x: number, y: number) => {
    rock[y * TD.w + x] = true;
  };
  for (let y = TD.sea; y < TD.h; y++) {
    set(0, y);
    set(TD.w - 1, y);
  }
  for (let x = 0; x < TD.w; x++) set(x, TD.h - 1);
  const chests: TdCourse['chests'] = [];
  const air: TdCourse['air'] = [];
  const jelly: TdCourse['jelly'] = [];
  const spot = (x: number, y: number) => ({ x: x * TILE + 500, y: y * TILE + 500 });
  const open = byLevel(d, 6, 5, 5, 4, 4, 3);
  let level = 0;
  // Ledges right across the cave, each with one way through; chests and air sit on them.
  for (let y = 8; y < TD.h - 2; y += 5, level++) {
    const gap = int(1, TD.w - 1 - open);
    for (let x = 1; x < TD.w - 1; x++) if (x < gap || x >= gap + open) set(x, y);
    const free: number[] = [];
    for (let x = 1; x < TD.w - 1; x++) if (x < gap || x >= gap + open) free.push(x);
    const at = free[int(0, free.length - 1)]!;
    chests.push(spot(at, y - 1));
    const far = free.filter((x) => Math.abs(x - at) > 3);
    if (far.length && level % 2 === 1) air.push(spot(far[int(0, far.length - 1)]!, y - 1));
    if (rand() < byLevel(d, 0.3, 0.45, 0.6, 0.75, 0.9, 1)) {
      const w = int(4, 9);
      const x = int(1, TD.w - 2 - w);
      jelly.push({
        ...spot(x, y - 3),
        span: w * TILE,
        v: byLevel(d, 18, 24, 30, 36, 44, 52),
        phase: int(0, w * 2) * TILE,
      });
    }
  }
  chests.push(spot(int(2, TD.w - 3), TD.h - 2));
  return {
    rock,
    chests,
    air,
    jelly,
    need: Math.min(chests.length, byLevel(d, 4, 5, 6, 7, 8, 8)),
    airTicks: byLevel(d, 60, 52, 46, 40, 35, 30) * TICKS_PER_SEC,
  };
});
export const tdRock = (c: TdCourse, col: number, row: number) =>
  row >= 0 && (col < 0 || col >= TD.w || row >= TD.h || c.rock[row * TD.w + col]!);
function tdStep(s: TreasureDiveState) {
  const c = tdCourse(s.seed, s.difficulty);
  const ax = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
  const ay = (s.keys & KEY.down ? 1 : 0) - (s.keys & KEY.up ? 1 : 0);
  if (ax) s.face = ax as 1 | -1;
  const push = (v: number, a: number) =>
    a
      ? Math.max(-92, Math.min(92, v + a * (v * a < 0 ? 12 : 6)))
      : Math.abs(v) <= 4
        ? 0
        : v - Math.sign(v) * 4;
  s.vx = push(s.vx, ax);
  s.vy = push(s.vy, ay);
  const blocked = (x: number, y: number) =>
    [x - TD.r, x + TD.r].some((px) =>
      [y - TD.r, y + TD.r].some((py) => tdRock(c, Math.floor(px / TILE), Math.floor(py / TILE))),
    );
  if (blocked(s.x + s.vx, s.y)) s.vx = 0;
  else s.x += s.vx;
  if (blocked(s.x, s.y + s.vy)) s.vy = 0;
  else s.y += s.vy;
  const surface = TD.sea * TILE;
  if (s.y < surface) {
    s.y = surface;
    s.vy = 0;
  }
  const up = s.y <= surface + 500;
  if (up) s.air = c.airTicks;
  else s.air -= 1;
  c.air.forEach((o, i) => {
    if (has(s.used, i) || Math.abs(o.x - s.x) > 700 || Math.abs(o.y - s.y) > 700) return;
    s.used.push(i);
    s.air = Math.min(c.airTicks, s.air + Math.floor(c.airTicks / 2));
    happen(s, 'air', o.x, o.y);
  });
  c.chests.forEach((o, i) => {
    if (has(s.got, i) || Math.abs(o.x - s.x) > 760 || Math.abs(o.y - s.y) > 760) return;
    s.got.push(i);
    s.coins += 1;
    s.right += 1;
    // Deeper treasure is worth more.
    s.pts += 60 + 5 * Math.floor(o.y / TILE);
    happen(s, 'gem', o.x, o.y);
  });
  if (s.tick >= s.safe)
    for (const j of c.jelly) {
      const jx = j.x + sweep(j.span, j.v, s.tick, j.phase);
      if (Math.abs(jx - s.x) > 640 || Math.abs(j.y - s.y) > 640) continue;
      hurt(s, s.x, s.y);
      if (s.over) return;
      s.vx = jx > s.x ? -80 : 80;
      break;
    }
  if (s.air <= 0) {
    // Pulled up to the boat: a life gone, the treasure stays with you.
    hurt(s, s.x, s.y);
    if (s.over) return;
    s.x = 8000;
    s.y = surface;
    s.vx = 0;
    s.vy = 0;
    s.air = c.airTicks;
  }
  if (up && s.got.length >= c.need) {
    const extra = s.got.length - c.need;
    s.pts += 300 + 150 * s.lives + 100 * extra;
    // Two minutes is a quick dive.
    s.pts += 2 * Math.max(0, 120 - Math.floor(s.tick / TICKS_PER_SEC));
    s.over = 'won';
    happen(s, 'stage', s.x, s.y);
  }
}
const treasuredive = realtime<TreasureDiveState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 5, 4, 3, 3, 2, 1)),
    game: 'treasuredive',
    x: 8000,
    y: TD.sea * TILE,
    vx: 0,
    vy: 0,
    face: 1,
    air: tdCourse(seed, d).airTicks,
    got: [],
    used: [],
  }),
  step: tdStep,
  summary: (s) => {
    const { need } = tdCourse(s.seed, s.difficulty);
    return s.got.length >= need && !s.over
      ? `${s.got.length} treasures: swim back to the boat`
      : `${s.got.length} of ${need} treasures`;
  },
  stats: (s) => [
    { label: 'Score', value: String(s.pts) },
    { label: 'Treasure', value: `${s.got.length}/${tdCourse(s.seed, s.difficulty).need}` },
    { label: 'Air', value: `${tickSecs(s.air)} s` },
    { label: 'Lives', value: String(s.lives) },
  ],
});

// =============================================================== Hop Home

export const HH = { w: 13, h: 12, laps: 3 } as const;
export type HhLaneKind = 'grass' | 'road' | 'river' | 'home';
export interface HhLane {
  kind: HhLaneKind;
  /** Length of each car or log, distance between them (tiles), direction × speed, offset. */
  len: number;
  every: number;
  v: number;
  offset: number;
  coins: number[];
}
export interface HopHomeState extends GameRun {
  game: 'hophome';
  lap: number;
  x: number;
  row: number;
  /** Highest row reached this lap (first-time rows score). */
  best: number;
  face: 'up' | 'down' | 'left' | 'right';
  /** Next hop allowed from this step. */
  ready: number;
  got: number[];
  from: number;
  /** Which homes are taken. */
  homes: number[];
}
export const HH_HOMES = [2, 6, 10] as const;
export const hhLanes = remember((seed, d, lap): HhLane[] => {
  const rand = seededRandom((seed ^ ((lap + 1) * 104_729)) >>> 0);
  const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const base = byLevel(d, 16, 21, 27, 33, 40, 47) + lap * 4;
  const grass = (coins: number): HhLane => ({
    kind: 'grass',
    len: 0,
    every: 0,
    v: 0,
    offset: 0,
    coins: Array.from({ length: coins }, () => int(1, HH.w - 2)),
  });
  const lane = (kind: 'road' | 'river', k: number): HhLane => ({
    kind,
    len: kind === 'road' ? int(1, 2) : int(3, 4),
    every: kind === 'road' ? int(5, 7) - (difficultyRank(d) > 3 ? 1 : 0) : int(6, 7),
    v: (k % 2 ? -1 : 1) * (base + int(0, 12)),
    offset: int(0, 6) * TILE,
    coins: [],
  });
  return [
    grass(0),
    ...[0, 1, 2, 3].map((k) => lane('road', k)),
    grass(3),
    ...[0, 1, 2, 3].map((k) => lane('river', k)),
    grass(0),
    { ...grass(0), kind: 'home' },
  ];
});
/** Left edges of the cars or logs on a lane now (they wrap round past both sides). */
export function hhThings(l: HhLane, tick: number): number[] {
  if (!l.every) return [];
  const every = l.every * TILE;
  const shift = (((l.offset + tick * l.v) % every) + every) % every;
  const out: number[] = [];
  for (let x = shift - every; x < HH.w * TILE; x += every) out.push(x);
  return out;
}
export const hhTime = (d: Difficulty) => byLevel(d, 60, 50, 42, 36, 30, 26) * TICKS_PER_SEC;
function hhBack(s: HopHomeState) {
  s.x = Math.floor(HH.w / 2) * TILE + 500;
  s.row = 0;
  s.best = 0;
  s.from = s.tick;
  s.face = 'up';
}
function hhStep(s: HopHomeState) {
  const lanes = hhLanes(s.seed, s.difficulty, s.lap);
  const l = lanes[s.row]!;
  const lose = () => {
    hurt(s, s.x, s.row * TILE, 0);
    if (!s.over) hhBack(s);
  };
  if (s.tick - s.from >= hhTime(s.difficulty)) return lose();
  if (l.kind === 'road') {
    if (hhThings(l, s.tick).some((x) => s.x + 260 > x && s.x - 260 < x + l.len * TILE))
      return lose();
  } else if (l.kind === 'river') {
    if (!hhThings(l, s.tick).some((x) => s.x > x && s.x < x + l.len * TILE)) return lose();
    s.x += l.v;
    if (s.x < 0 || s.x > HH.w * TILE) return lose();
  }
}
function hhHop(s: HopHomeState, a: Record<string, unknown>): boolean {
  const dir = a.hop;
  if (dir !== 'up' && dir !== 'down' && dir !== 'left' && dir !== 'right') return false;
  if (s.tick < s.ready) return true;
  s.ready = s.tick + 5;
  s.face = dir;
  if (dir === 'left') s.x = Math.max(500, s.x - TILE);
  else if (dir === 'right') s.x = Math.min(HH.w * TILE - 500, s.x + TILE);
  else if (dir === 'down') s.row = Math.max(0, s.row - 1);
  else s.row = Math.min(HH.h - 1, s.row + 1);
  const lanes = hhLanes(s.seed, s.difficulty, s.lap);
  const l = lanes[s.row]!;
  // On dry land you stand in the middle of a tile again.
  if (l.kind !== 'river') s.x = Math.floor(s.x / TILE) * TILE + 500;
  happen(s, 'hop', s.x, s.row * TILE);
  if (s.row > s.best) {
    s.best = s.row;
    s.pts += 10;
    s.right += 1;
  }
  const col = Math.floor(s.x / TILE);
  if (l.kind === 'grass' && l.coins.includes(col) && !has(s.got, s.lap * 1000 + s.row * 20 + col)) {
    s.got.push(s.lap * 1000 + s.row * 20 + col);
    s.coins += 1;
    s.pts += 30;
    happen(s, 'coin', s.x, s.row * TILE);
  }
  if (l.kind === 'home') {
    const home = HH_HOMES.findIndex((h) => h === col);
    if (home < 0 || has(s.homes, home)) {
      // The hedge between the doors: step back.
      s.row -= 1;
      return true;
    }
    s.homes.push(home);
    s.pts += 150 + 3 * tickSecs(hhTime(s.difficulty) - (s.tick - s.from));
    happen(s, 'stage', s.x, s.row * TILE);
    if (s.lap + 1 >= HH.laps) {
      s.pts += 200 * s.lives;
      s.over = 'won';
      return true;
    }
    s.lap += 1;
    hhBack(s);
  }
  return true;
}
const hophome = realtime<HopHomeState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 6, 5, 4, 3, 2, 1)),
    game: 'hophome',
    lap: 0,
    x: Math.floor(HH.w / 2) * TILE + 500,
    row: 0,
    best: 0,
    face: 'up',
    ready: 0,
    got: [],
    from: 0,
    homes: [],
  }),
  step: hhStep,
  act: hhHop,
  summary: (s) => `${s.homes.length} of ${HH.laps} home · ${s.coins} coins`,
  stats: (s) => [
    { label: 'Score', value: String(s.pts) },
    { label: 'Home', value: `${s.homes.length}/${HH.laps}` },
    { label: 'Lives', value: String(s.lives) },
    { label: 'Time', value: `${tickSecs(hhTime(s.difficulty) - (s.tick - s.from))} s` },
  ],
});

export const ADVENTURE_RULES: Record<string, SoloRules> = {
  coinquest,
  skyglider,
  treasuredive,
  hophome,
  ...Object.fromEntries(FESTIVE_THEMES.map((x) => [`festivecatch/${x.id}`, festive(x.id)])),
};
