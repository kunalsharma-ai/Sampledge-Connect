/**
 * Three more games of the Gaming Center (docs/games-center.md): Jungle Adventure, Island
 * Exploration and Card Peaks. Same contract and picture as games-center.ts.
 */
import {
  TICKS_PER_SEC,
  happen,
  hurt,
  newRun,
  realtime,
  remember,
  tickSecs,
  type GameRun,
} from './games-adventure.js';
import { clamp, hearts, lose, times, win } from './games-center-kit.js';
import { seededRandom } from './games-rules.js';
import { byLevel, isInt, type Difficulty } from './games-solo.js';

const DT = 0.02;
const S = TICKS_PER_SEC;

// =============================================================== Jungle Adventure

/** The runner stays at `x` of the picture; `y` is where the feet are. */
export const JUNGLE = { x: 210, ground: 400, tall: 46, gravity: 1400, jump: 560, swing: 90, grab: 46, hang: 150 } as const; // prettier-ignore
export type JungleKind = 'snake' | 'log' | 'bird';
export interface JunglePath {
  /** Ground from..to; between two pieces is the river. */
  land: { from: number; to: number }[];
  /** `x` is the middle of the swing, `y` the end of the rope in the middle. */
  vines: { x: number }[];
  things: { x: number; k: JungleKind }[];
  fruit: { x: number; y: number }[];
  speed: number;
  goal: number;
}
export interface JungleState extends GameRun {
  game: 'junglevine';
  d: number;
  y: number;
  vx: number;
  vy: number;
  ground: boolean;
  /** The vine in the hands (-1 none), since when, and the next one that can be caught. */
  vine: number;
  since: number;
  next: number;
  /** Stands still until this step. */
  wait: number;
  got: number[];
  hits: number[];
}
export const JUNGLE_SIZE = { snake: { w: 40, h: 20 }, log: { w: 34, h: 40 }, bird: { w: 34, h: 26 } } as const; // prettier-ignore
/** The bird flies over a runner's head: stay on the ground. */
export const BIRD_Y = 78;
export const junglePath = remember((seed: number, d: Difficulty): JunglePath => {
  const rand = seededRandom((seed ^ 0x3b1d) >>> 0);
  const rivers = byLevel(d, 4, 5, 6, 7, 8, 9);
  const speed = byLevel(d, 185, 200, 215, 230, 245, 260);
  // Room for a whole jump and a moment to look, whatever the speed.
  const room = speed * byLevel(d, 1.75, 1.6, 1.45, 1.35, 1.28, 1.22);
  const land: JunglePath['land'] = [];
  const vines: JunglePath['vines'] = [];
  const things: JunglePath['things'] = [];
  const fruit: JunglePath['fruit'] = [];
  let x = 0;
  for (let r = 0; r <= rivers; r++) {
    const from = x;
    x += r ? 330 : 520;
    const n = 1 + Math.floor(rand() * byLevel(d, 1.6, 2.2, 2.6, 3, 3.4, 3.8));
    for (let i = 0; i < n; i++) {
      const p = rand();
      const k: JungleKind = p < 0.45 ? 'snake' : p < byLevel(d, 1, 0.9, 0.8, 0.78, 0.75, 0.72) ? 'log' : 'bird'; // prettier-ignore
      things.push({ x, k });
      // Fruit over what you jump, or on the way under a bird.
      if (k === 'bird') fruit.push({ x, y: JUNGLE.ground - 24 });
      else for (const q of [-46, 0, 46]) fruit.push({ x: x + q, y: JUNGLE.ground - (q ? 96 : 122) }); // prettier-ignore
      x += room;
    }
    x += 60;
    if (r === rivers) x += 260;
    land.push({ from, to: x });
    if (r === rivers) break;
    const many = rand() < byLevel(d, 0.1, 0.25, 0.4, 0.5, 0.6, 0.7) ? 2 : 1;
    for (let v = 0; v < many; v++) {
      const mid = x + 62 + JUNGLE.swing;
      vines.push({ x: mid });
      fruit.push({ x: mid, y: JUNGLE.ground - 60 });
      x = mid + JUNGLE.swing + 28;
    }
    x += byLevel(d, 20, 30, 40, 50, 60, 70);
  }
  return { land, vines, things, fruit, speed, goal: x - 90 };
});
/** The end of a vine: it leans towards you until you take it, then swings there and back. */
export function vineEnd(s: JungleState, i: number, tick: number) {
  const v = junglePath(s.seed, s.difficulty).vines[i]!;
  let p = 0;
  if (s.vine === i) {
    const t = ((tick - s.since) * byLevel(s.difficulty, 0.8, 0.85, 0.9, 0.95, 1.02, 1.1) * DT) % 2;
    p = t < 1 ? t : 2 - t;
    p = p * p * (3 - 2 * p);
  }
  const off = (p * 2 - 1) * JUNGLE.swing;
  const long = 250;
  return { x: v.x + off, y: JUNGLE.ground - 80 - long + Math.sqrt(long * long - off * off), p };
}
export const junglevine = realtime<JungleState>({
  create: (seed, d) => ({
    ...newRun(seed, d, byLevel(d, 6, 5, 4, 4, 3, 3)),
    game: 'junglevine',
    d: 0,
    y: JUNGLE.ground,
    vx: 0,
    vy: 0,
    ground: true,
    vine: -1,
    since: 0,
    next: 0,
    wait: S,
    got: [],
    hits: [],
  }),
  act(s, a) {
    if (a.go !== 'jump') return false;
    if (s.vine >= 0) {
      const now = vineEnd(s, s.vine, s.tick);
      const before = vineEnd(s, s.vine, s.tick - 1);
      // The faster it swings forward, the further you fly.
      s.vx = 150 + clamp((now.x - before.x) / DT, -120, 300) * 0.55;
      s.vy = -430;
      s.vine = -1;
      s.pts += 10;
      happen(s, 'hop', JUNGLE.x, s.y);
    } else if (s.ground && s.tick >= s.wait) {
      s.ground = false;
      s.vy = -JUNGLE.jump;
      happen(s, 'hop', JUNGLE.x, s.y);
    }
    return true;
  },
  step(s) {
    const c = junglePath(s.seed, s.difficulty);
    if (s.tick < s.wait) return;
    const me = () => s.d + JUNGLE.x;
    const fall = () => {
      const bank = c.land.findLast((l) => l.from <= me()) ?? c.land[0]!;
      hurt(s, JUNGLE.x, Math.min(s.y, 440), 100);
      if (s.over) return;
      // Back on the bank, a few steps before the water.
      s.d = Math.max(bank.from, bank.to - 150) - JUNGLE.x;
      s.y = JUNGLE.ground;
      s.vy = 0;
      s.ground = true;
      s.vine = -1;
      s.next = c.vines.findIndex((v) => v.x > me());
      s.wait = s.tick + 30;
    };
    if (s.vine >= 0) {
      const e = vineEnd(s, s.vine, s.tick);
      s.d = e.x - JUNGLE.x;
      s.y = e.y + JUNGLE.tall;
      // No vine holds for ever.
      if (s.tick - s.since > 8 * S) {
        s.vine = -1;
        s.vx = 0;
        s.vy = 0;
      }
    } else {
      s.d += (s.ground ? c.speed : s.vx || c.speed) * DT;
      if (!s.ground) {
        s.vy += JUNGLE.gravity * DT;
        const was = s.y;
        s.y += s.vy * DT;
        const on = c.land.some((l) => me() >= l.from - 12 && me() <= l.to + 6);
        if (on && s.vy > 0 && was <= JUNGLE.ground + 8 && s.y >= JUNGLE.ground) {
          s.y = JUNGLE.ground;
          s.vy = 0;
          s.vx = 0;
          s.ground = true;
          happen(s, 'land', JUNGLE.x, s.y);
        }
        const v = s.next >= 0 ? c.vines[s.next] : undefined;
        if (!s.ground && v) {
          const e = vineEnd(s, s.next, s.tick);
          const [dx, dy] = [me() - e.x, s.y - JUNGLE.tall - e.y];
          if (dx * dx + dy * dy < JUNGLE.grab * JUNGLE.grab) {
            s.vine = s.next;
            s.since = s.tick;
            s.next = s.next + 1 < c.vines.length ? s.next + 1 : -1;
            s.vx = 0;
            s.right++;
            s.pts += 30;
            happen(s, 'gate', JUNGLE.x, e.y);
          }
        }
        if (s.y > 500) return fall();
      } else if (!c.land.some((l) => me() >= l.from - 12 && me() <= l.to + 6)) {
        s.ground = false;
        s.vx = c.speed * 0.6;
      }
    }
    for (const [i, f] of c.fruit.entries())
      if (Math.abs(f.x - me()) < 30 && f.y > s.y - 66 && f.y < s.y + 16 && !s.got.includes(i)) {
        s.got.push(i);
        s.coins++;
        s.pts += 10;
        happen(s, 'coin', JUNGLE.x, f.y);
      }
    if (s.vine < 0)
      for (const [i, o] of c.things.entries()) {
        if (Math.abs(o.x - me()) > 60 || s.hits.includes(i)) continue;
        const size = JUNGLE_SIZE[o.k];
        const high = o.k === 'bird' ? JUNGLE.ground - BIRD_Y : JUNGLE.ground;
        if (
          Math.abs(o.x - me()) < size.w / 2 + 9 &&
          s.y > high - size.h + 4 &&
          s.y - JUNGLE.tall < high - 2
        ) {
          // prettier-ignore
          if (s.tick < s.safe) continue;
          s.hits.push(i);
          hurt(s, JUNGLE.x, s.y - 20, 70);
          if (s.over) return;
        }
      }
    if (s.ground && me() >= c.goal) win(s, 200 + s.lives * 100);
    else if (s.tick > JUNGLE.hang * S) lose(s);
  },
  summary: (s) => `${Math.round(clamp((s.d / junglePath(s.seed, s.difficulty).goal) * 100, 0, 100))}% of the way, ${s.coins} fruits`, // prettier-ignore
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Fruit', value: `${s.coins} / ${junglePath(s.seed, s.difficulty).fruit.length}` },
    { label: 'Vines', value: String(s.right) },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Island Exploration

export const ISLE = { cols: 16, rows: 9, cell: 46, left: 32, top: 60, see: 1 } as const;
export type IsleTile = 'sea' | 'sand' | 'grass' | 'trees' | 'rock';
export interface IsleMap {
  tiles: IsleTile[];
  boat: number;
  relics: number[];
  shells: number[];
  pits: number[];
}
export interface IsleState extends GameRun {
  game: 'islandquest';
  me: number;
  seen: number[];
  found: number[];
  shells: number[];
  /** Pits you know, because you fell in. */
  known: number[];
  wait: number;
  /** Which way the explorer looks. */
  dx: number;
  dy: number;
}
const WAYS: readonly (readonly [number, number])[] = [[-1, 0], [1, 0], [0, -1], [0, 1]]; // prettier-ignore
const CELLS = ISLE.cols * ISLE.rows;
const isleStep = (i: number, x: number, y: number) => {
  const c = (i % ISLE.cols) + x;
  const r = Math.floor(i / ISLE.cols) + y;
  return c < 0 || r < 0 || c >= ISLE.cols || r >= ISLE.rows ? -1 : r * ISLE.cols + c;
};
export const isleXY = (i: number) => ({
  x: ISLE.left + (i % ISLE.cols) * ISLE.cell + ISLE.cell / 2,
  y: ISLE.top + Math.floor(i / ISLE.cols) * ISLE.cell + ISLE.cell / 2,
});
const walks = (t: IsleTile | undefined) => t !== undefined && t !== 'sea' && t !== 'rock';
/** Steps from `from` to every cell; -1 where you can't get. `shut` cells are not walked on. */
export function isleSteps(m: Pick<IsleMap, 'tiles'>, from: number, shut: number[] = []): number[] {
  const far = Array<number>(CELLS).fill(-1);
  far[from] = 0;
  const line = [from];
  for (let q = 0; q < line.length; q++)
    for (const [x, y] of WAYS) {
      const n = isleStep(line[q]!, x, y);
      if (n < 0 || far[n] !== -1 || !walks(m.tiles[n]) || shut.includes(n)) continue;
      far[n] = far[line[q]!]! + 1;
      line.push(n);
    }
  return far;
}
export const isleSecs = (d: Difficulty) => byLevel(d, 120, 110, 100, 90, 80, 70);
export const isleMap = remember((seed: number, d: Difficulty): IsleMap => {
  const rand = seededRandom((seed ^ 0x15ae) >>> 0);
  const relics = byLevel(d, 3, 3, 4, 5, 6, 7);
  const pits = byLevel(d, 3, 6, 9, 12, 15, 18);
  for (;;) {
    const tiles = Array.from({ length: CELLS }, (_, i): IsleTile => {
      const x = ((i % ISLE.cols) + 0.5) / ISLE.cols - 0.5;
      const y = (Math.floor(i / ISLE.cols) + 0.5) / ISLE.rows - 0.5;
      const far = (x * x + y * y) * 4 + (rand() - 0.5) * 0.3;
      if (far > 0.98) return 'sea';
      if (far > 0.68) return 'sand';
      const p = rand();
      return p < 0.14 ? 'rock' : p < 0.38 ? 'trees' : 'grass';
    });
    const shore = tiles.map((_, i) => i).filter((i) => tiles[i] === 'sand' && i % ISLE.cols < 5);
    const boat = shore[Math.floor(rand() * shore.length)];
    if (boat === undefined) continue;
    const far = isleSteps({ tiles }, boat);
    const reach = far.map((_, i) => i).filter((i) => far[i]! > 2);
    if (reach.length < 70) continue;
    const take = (from: number[]) => from.splice(Math.floor(rand() * from.length), 1)[0]!;
    const free = [...reach];
    const old: number[] = [];
    // Relics lie apart from each other, so every one is a search of its own.
    while (old.length < relics) {
      const apart = free.filter((i) => far[i]! > 5 && old.every((o) => Math.abs((o % ISLE.cols) - (i % ISLE.cols)) + Math.abs(Math.floor(o / ISLE.cols) - Math.floor(i / ISLE.cols)) > 2)); // prettier-ignore
      if (!apart.length) break;
      const one = take(apart);
      old.push(one);
      free.splice(free.indexOf(one), 1);
    }
    if (old.length < relics) continue;
    const holes = Array.from({ length: pits }, () => take(free));
    const shells = Array.from({ length: 8 }, () => take(free));
    // Every relic and the way back can be walked without a pit.
    const safe = isleSteps({ tiles }, boat, holes);
    if ([...old, ...shells].some((i) => safe[i]! < 0)) continue;
    return { tiles, boat, relics: old, shells, pits: holes };
  }
});
/** What the compass shows: steps to the nearest relic, or to the boat when all are found. */
export function isleCompass(s: IsleState): number {
  const m = isleMap(s.seed, s.difficulty);
  const far = isleSteps(m, s.me);
  const left = m.relics.filter((i) => !s.found.includes(i));
  return left.length ? Math.min(...left.map((i) => far[i]!)) : far[m.boat]!;
}
/** Unknown pits around you: "the ground feels soft". */
export const islePits = (s: IsleState) =>
  WAYS.filter(([x, y]) => {
    const n = isleStep(s.me, x, y);
    return isleMap(s.seed, s.difficulty).pits.includes(n) && !s.known.includes(n);
  }).length;
function look(s: IsleState) {
  for (let y = -ISLE.see; y <= ISLE.see; y++)
    for (let x = -ISLE.see; x <= ISLE.see; x++) {
      const n = isleStep(s.me, x, y);
      if (n >= 0 && !s.seen.includes(n)) s.seen.push(n);
    }
}
export const islandquest = realtime<IsleState>({
  create(seed, d) {
    const s: IsleState = {
      ...newRun(seed, d, byLevel(d, 5, 4, 4, 3, 3, 3)),
      game: 'islandquest',
      me: isleMap(seed, d).boat,
      seen: [],
      found: [],
      shells: [],
      known: [],
      wait: 0,
      dx: 1,
      dy: 0,
    };
    look(s);
    return s;
  },
  act(s, a) {
    const way = WAYS[['left', 'right', 'up', 'down'].indexOf(a.go as string)];
    if (!way) return false;
    [s.dx, s.dy] = way;
    const m = isleMap(s.seed, s.difficulty);
    const n = isleStep(s.me, way[0], way[1]);
    // Trees slow you down.
    if (n < 0 || !walks(m.tiles[n]) || s.tick < s.wait) return true;
    s.me = n;
    s.wait = s.tick + (m.tiles[n] === 'trees' ? 14 : 5);
    look(s);
    const p = isleXY(n);
    if (m.pits.includes(n) && !s.known.includes(n)) {
      s.known.push(n);
      s.wait = s.tick + 30;
      hurt(s, p.x, p.y, 0);
    } else if (m.relics.includes(n) && !s.found.includes(n)) {
      s.found.push(n);
      s.coins++;
      s.right++;
      s.pts += 100;
      happen(s, 'gem', p.x, p.y);
    } else if (m.shells.includes(n) && !s.shells.includes(n)) {
      s.shells.push(n);
      s.pts += 20;
      happen(s, 'coin', p.x, p.y);
    } else if (n === m.boat && s.found.length === m.relics.length) {
      const left = tickSecs(isleSecs(s.difficulty) * S - s.tick);
      win(s, 200 + s.lives * 50 + left * 5);
    }
    return true;
  },
  step(s) {
    if (s.tick >= isleSecs(s.difficulty) * S) lose(s);
  },
  summary: (s) => `${s.found.length} of ${isleMap(s.seed, s.difficulty).relics.length} relics`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Relics', value: `${s.found.length} / ${isleMap(s.seed, s.difficulty).relics.length}` }, // prettier-ignore
    { label: 'Daylight', value: `${tickSecs(isleSecs(s.difficulty) * S - s.tick)} s` },
    { label: 'Lives', value: hearts(s.lives) },
  ],
});

// =============================================================== Card Peaks

/** 28 cards in three peaks, rows of 3, 6, 9 and 10; then the pile. */
export const PEAKS = { cards: 28, w: 62, h: 88, step: 74, left: 67, top: 112, row: 52, y: 426, pile: 330, open: 420, secs: 240 } as const; // prettier-ignore
const ROW = (i: number) => (i < 3 ? 0 : i < 9 ? 1 : i < 18 ? 2 : 3);
/** Halves of a card's step from the left. */
const HALF = (i: number) => {
  const r = ROW(i);
  if (r === 0) return 3 + i * 6;
  if (r === 1) return 2 + Math.floor((i - 3) / 2) * 6 + ((i - 3) % 2) * 2;
  return r === 2 ? 1 + (i - 9) * 2 : (i - 18) * 2;
};
export const peakXY = (i: number) => ({
  x: PEAKS.left + (HALF(i) * PEAKS.step) / 2,
  y: PEAKS.top + ROW(i) * PEAKS.row,
});
const COVER = Array.from({ length: PEAKS.cards }, (_, i) =>
  Array.from({ length: PEAKS.cards }, (_, k) => k).filter(
    (k) => ROW(k) === ROW(i) + 1 && Math.abs(HALF(k) - HALF(i)) === 1,
  ),
);
/** A card is 0..51: suit × 13 + rank (0 = ace, 12 = king). */
export const rankOf = (card: number) => card % 13;
export const suitOf = (card: number) => Math.floor(card / 13);
const next = (a: number, b: number) => {
  const gap = Math.abs(rankOf(a) - rankOf(b));
  return gap === 1 || gap === 12;
};
export interface PeaksState extends GameRun {
  game: 'cardpeaks';
  gone: boolean[];
  /** The card on top of the open pile, and how many are left to turn. */
  open: number;
  pile: number;
  chain: number;
  cur: number;
}
type PeaksView = Pick<PeaksState, 'gone' | 'open'>;
export const peakFree = (s: Pick<PeaksState, 'gone'>, i: number) =>
  !s.gone[i] && COVER[i]!.every((k) => s.gone[k]);
const fits = (deck: number[], s: PeaksView) =>
  deck
    .slice(0, PEAKS.cards)
    .flatMap((card, i) => (peakFree(s, i) && next(card, s.open) ? [i] : []));
/** How many cards somebody clears who looks one card ahead. */
function easyClears(deck: number[]): number {
  const s = { gone: Array<boolean>(PEAKS.cards).fill(false), open: deck[PEAKS.cards]! };
  let n = 0;
  for (let q = PEAKS.cards + 1; ;) {
    const best = peakBest(deck, s);
    if (best >= 0) {
      s.gone[best] = true;
      s.open = deck[best]!;
      n++;
    } else if (q < deck.length) s.open = deck[q++]!;
    else return n;
  }
}
function peakBest(deck: number[], s: PeaksView): number {
  let [best, most] = [-1, -1];
  for (const i of fits(deck, s)) {
    const gone = s.gone.map((g, k) => g || k === i);
    const after = fits(deck, { gone, open: deck[i]! }).length;
    if (after > most) [best, most] = [i, after];
  }
  return best;
}
export const peaksNeed = (d: Difficulty) => byLevel(d, 14, 17, 20, 22, 25, 28);
/** Deals are looked through until one can be done, so the goal is never out of reach. */
export const peaksDeck = remember((seed: number, d: Difficulty): number[] => {
  const rand = seededRandom((seed ^ 0xca4d) >>> 0);
  let kept: number[] = [];
  let most = -1;
  for (let t = 0; t < 400; t++) {
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) {
      const k = Math.floor(rand() * (i + 1));
      [deck[i], deck[k]] = [deck[k]!, deck[i]!];
    }
    const n = easyClears(deck);
    if (n > most) [kept, most] = [deck, n];
    if (n >= peaksNeed(d)) break;
  }
  return kept;
});
export const peakPlays = (s: PeaksState) => fits(peaksDeck(s.seed, s.difficulty), s);
export const peakHint = (s: PeaksState) => peakBest(peaksDeck(s.seed, s.difficulty), s);
export const cardpeaks = realtime<PeaksState>({
  create: (seed, d) => ({
    ...newRun(seed, d, 1),
    game: 'cardpeaks',
    gone: Array<boolean>(PEAKS.cards).fill(false),
    open: peaksDeck(seed, d)[PEAKS.cards]!,
    pile: 52 - PEAKS.cards - 1,
    chain: 0,
    cur: 18,
  }),
  act(s, a) {
    const deck = peaksDeck(s.seed, s.difficulty);
    if (a.go === 'left' || a.go === 'right') {
      const free = s.gone
        .flatMap((_, i) => (peakFree(s, i) ? [i] : []))
        .sort((p, q) => HALF(p) - HALF(q));
      const at = free.indexOf(s.cur);
      const to = at < 0 ? 0 : at + (a.go === 'left' ? -1 : 1);
      s.cur = free[(to + free.length) % free.length]!;
      return true;
    }
    if (a.go === 'deal') {
      if (!s.pile) return true;
      s.open = deck[52 - s.pile]!;
      s.pile--;
      s.chain = 0;
      happen(s, 'turn', PEAKS.open, PEAKS.y);
    } else if (isInt(a.pick, 0, PEAKS.cards - 1)) {
      const i = a.pick as number;
      if (!peakFree(s, i)) return true;
      s.cur = i;
      const p = peakXY(i);
      if (!next(deck[i]!, s.open)) {
        s.wrong++;
        happen(s, 'miss', p.x, p.y);
        return true;
      }
      s.gone[i] = true;
      s.open = deck[i]!;
      s.chain++;
      s.coins++;
      s.right++;
      s.pts += 10 * times(s.chain) + (i < 3 ? 50 : 0);
      happen(s, i < 3 ? 'gem' : 'coin', p.x, p.y);
      if (s.coins === PEAKS.cards) {
        win(s, 300 + s.pile * 20);
        return true;
      }
    } else return false;
    // Nothing left to do: the round counts as it stands.
    if (!s.pile && !fits(deck, s).length) finish(s);
    return true;
  },
  step(s) {
    if (s.tick >= PEAKS.secs * S) finish(s);
  },
  summary: (s) => `${s.coins} cards cleared, ${peaksNeed(s.difficulty)} needed`,
  stats: (s) => [
    { label: 'Points', value: String(s.pts) },
    { label: 'Cleared', value: `${s.coins} / ${peaksNeed(s.difficulty)}` },
    { label: 'Pile', value: String(s.pile) },
    { label: 'Time', value: `${tickSecs(PEAKS.secs * S - s.tick)} s` },
  ],
});
function finish(s: PeaksState) {
  if (s.coins >= peaksNeed(s.difficulty)) win(s, 150);
  else lose(s);
}
