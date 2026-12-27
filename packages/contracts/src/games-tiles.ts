/**
 * Mahjong Pairs (docs/games-sports.md → Mahjong Pairs): take away matching tiles that are free on
 * one side, until the table is empty. Every deal can be solved: it is built by laying the pairs
 * back in the opposite order. The faces are our own drawings.
 *
 * Runs on the real-time wrapper only for its clock; the server replays the log once at the end.
 */
import {
  TICKS_PER_SEC,
  happen,
  newRun,
  realtime,
  tickSecs,
  type GameRun,
} from './games-adventure.js';
import { seededRandom } from './games-rules.js';
import { byLevel, isInt, type Difficulty, type SoloRules } from './games-solo.js';

export const TILE_TABLES = [
  { id: 'bridge', title: 'Stone bridge', emoji: '🌉', blurb: '80 tiles, a gentle start' },
  { id: 'castle', title: 'Four towers', emoji: '🏯', blurb: '90 tiles, a tower in every corner' },
  { id: 'rock', title: 'Turtle rock', emoji: '🐢', blurb: '140 tiles, four layers high' },
] as const;
export type TileTable = (typeof TILE_TABLES)[number]['id'];
export interface TileSpot {
  /** In half tiles, so a tile can sit across two others; `z` is the layer. */
  x: number;
  y: number;
  z: number;
}
const block = (x: number, y: number, w: number, h: number, z: number): TileSpot[] =>
  Array.from({ length: w * h }, (_, i) => ({ x: (x + (i % w)) * 2, y: (y + Math.floor(i / w)) * 2, z })); // prettier-ignore
export const TILE_LAYOUTS: Record<TileTable, TileSpot[]> = {
  bridge: [
    ...block(0, 0, 4, 6, 0),
    ...block(10, 0, 4, 6, 0),
    ...block(4, 2, 6, 2, 0),
    ...block(1, 1, 2, 4, 1),
    ...block(11, 1, 2, 4, 1),
    ...block(1.5, 2, 1, 2, 2),
    ...block(11.5, 2, 1, 2, 2),
  ],
  castle: [
    ...block(0, 0, 10, 6, 0),
    ...[0, 8].flatMap((x) => [0, 4].flatMap((y) => block(x, y, 2, 2, 1))),
    ...[0.5, 8.5].flatMap((x) => [0.5, 4.5].flatMap((y) => block(x, y, 1, 1, 2))),
    ...block(3, 2, 4, 2, 1),
    ...block(4, 2.5, 2, 1, 2),
  ],
  rock: [
    ...[12, 8, 10, 12, 12, 10, 8, 12].flatMap((w, y) => block((12 - w) / 2, y, w, 1, 0)),
    ...block(3, 1, 6, 6, 1),
    ...block(4, 2, 4, 4, 2),
    ...block(5, 3, 2, 2, 3),
  ],
};
/** Different faces: 9 circles, 9 canes, 9 numbers, 4 winds, 5 flowers. */
export const TILE_FACES = 36;
export interface TilesState extends GameRun {
  game: 'mahjong';
  table: TileTable;
  /** The face on every spot (−1 = taken away). */
  faces: number[];
  /** The tile you picked first. */
  pick: number | null;
  /** Two tiles a hint points at. */
  hint: [number, number] | null;
  hints: number;
  mixes: number;
  /** Pairs taken quickly one after the other. */
  chain: number;
  best: number;
  lastPair: number;
}
const near = (a: number, b: number) => Math.abs(a - b) < 2;
/** Free: nothing on top, and open on the left or the right. */
export function tileFree(spots: readonly TileSpot[], on: (i: number) => boolean, i: number) {
  const t = spots[i]!;
  let [left, right] = [true, true];
  for (const [j, o] of spots.entries()) {
    if (j === i || !on(j) || !near(o.y, t.y)) continue;
    if (o.z === t.z + 1 && near(o.x, t.x)) return false;
    if (o.z === t.z && o.x === t.x - 2) left = false;
    if (o.z === t.z && o.x === t.x + 2) right = false;
  }
  return left || right;
}
/** Lays faces on the given spots so that they can all be taken away again. */
function lay(spots: readonly TileSpot[], places: number[], pairs: number[], rand: () => number) {
  for (let go = 0; go < 60; go++) {
    const left = new Set(places);
    const out: [number, number][] = [];
    while (left.size) {
      const open = [...left].filter((i) => tileFree(spots, (j) => left.has(j), i));
      if (open.length < 2) break;
      const a = open.splice(Math.floor(rand() * open.length), 1)[0]!;
      const b = open[Math.floor(rand() * open.length)]!;
      left.delete(a);
      left.delete(b);
      out.push([a, b]);
    }
    if (!left.size) return new Map(out.flatMap(([a, b], n) => [[a, pairs[n]!], [b, pairs[n]!]] as [number, number][])); // prettier-ignore
  }
  return null;
}
const mix = <T>(list: T[], rand: () => number) => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
};
export const tilesTicks = (s: Pick<TilesState, 'table' | 'difficulty'>) =>
  Math.round((TILE_LAYOUTS[s.table].length / 2) * byLevel(s.difficulty, 14, 11, 9, 7.5, 6, 4.8)) * TICKS_PER_SEC; // prettier-ignore
/** Two free tiles with the same face, if there are any. */
export function tilePair(s: Pick<TilesState, 'table' | 'faces'>): [number, number] | null {
  const spots = TILE_LAYOUTS[s.table];
  const seen = new Map<number, number>();
  for (const [i, f] of s.faces.entries()) {
    if (f < 0 || !tileFree(spots, (j) => s.faces[j]! >= 0, i)) continue;
    const other = seen.get(f);
    if (other !== undefined) return [other, i];
    seen.set(f, i);
  }
  return null;
}
const shuffle = (s: TilesState) => {
  const places = s.faces.flatMap((f, i) => (f >= 0 ? [i] : []));
  const rand = seededRandom((s.seed + s.tick * 131 + s.mixes) >>> 0);
  const count = new Map<number, number>();
  for (const i of places) count.set(s.faces[i]!, (count.get(s.faces[i]!) ?? 0) + 1);
  const pairs = mix(
    [...count].flatMap(([f, n]) => Array.from({ length: n / 2 }, () => f)),
    rand,
  );
  const spots = TILE_LAYOUTS[s.table];
  // The last few can lie on top of each other, where no order works: spread them on the table.
  const floor = spots.flatMap((t, i) => (t.z ? [] : [i])).slice(0, places.length);
  const laid = lay(spots, places, pairs, rand) ?? lay(spots, floor, pairs, rand);
  if (laid) s.faces = s.faces.map((_, i) => laid.get(i) ?? -1);
  s.pick = null;
  s.hint = null;
};
const tiles = (table: TileTable): SoloRules<TilesState> =>
  realtime<TilesState>({
    create(seed, d: Difficulty) {
      const spots = TILE_LAYOUTS[table];
      const rand = seededRandom((seed ^ 0x3a47) >>> 0);
      const kinds = mix(Array.from({ length: TILE_FACES }, (_, i) => i), rand).slice(0, byLevel(d, 12, 16, 20, 26, 32, 36)); // prettier-ignore
      const pairs = mix(Array.from({ length: spots.length / 2 }, (_, i) => kinds[i % kinds.length]!), rand); // prettier-ignore
      const laid = lay(spots, spots.map((_, i) => i), pairs, rand)!; // prettier-ignore
      return {
        ...newRun(seed, d, 1),
        game: 'mahjong',
        table,
        faces: spots.map((_, i) => laid.get(i)!),
        pick: null,
        hint: null,
        hints: byLevel(d, 5, 4, 3, 3, 2, 1),
        mixes: byLevel(d, 5, 4, 3, 2, 2, 1),
        chain: 0,
        best: 0,
        lastPair: 0,
      };
    },
    act(s, a) {
      if (a.hint === true) {
        const pair = tilePair(s);
        if (s.hints && pair) {
          s.hints--;
          s.hint = pair;
          s.chain = 0;
          happen(s, 'bell', pair[0], pair[1]);
        }
        return true;
      }
      if (a.mix === true) {
        if (s.mixes) {
          s.mixes--;
          s.chain = 0;
          shuffle(s);
          happen(s, 'dice', 0, 0);
        }
        return true;
      }
      if (!isInt(a.pick, 0, s.faces.length - 1)) return false;
      const i = a.pick as number;
      if (s.faces[i]! < 0) return true;
      if (!tileFree(TILE_LAYOUTS[s.table], (j) => s.faces[j]! >= 0, i)) {
        happen(s, 'slip', i, 0);
        return true;
      }
      if (s.pick === i) s.pick = null;
      else if (s.pick === null || s.faces[s.pick] !== s.faces[i]) {
        if (s.pick !== null) s.wrong++;
        s.pick = i;
        happen(s, 'pick', i, 0);
      } else {
        const quick = s.tick - s.lastPair < 6 * TICKS_PER_SEC && s.lastPair > 0;
        s.chain = quick ? s.chain + 1 : 1;
        s.best = Math.max(s.best, s.chain);
        s.lastPair = s.tick;
        s.pts += 20 + Math.min(8, s.chain - 1) * 5;
        s.coins++;
        s.right++;
        happen(s, 'gem', s.pick, i);
        s.faces[s.pick] = -1;
        s.faces[i] = -1;
        s.pick = null;
        s.hint = null;
        if (s.faces.every((f) => f < 0)) {
          s.over = 'won';
          s.pts += 200 + tickSecs(tilesTicks(s) - s.tick) * 2 + s.hints * 30 + s.mixes * 30;
          happen(s, 'stage', 0, 0);
        } else if (!tilePair(s)) {
          // Stuck: a free shuffle if there is one left, else the game is over.
          if (s.mixes) {
            s.mixes--;
            shuffle(s);
            happen(s, 'dice', 1, 0);
          } else {
            s.over = 'lost';
            happen(s, 'lost', 0, 0);
          }
        }
      }
      return true;
    },
    step(s) {
      if (s.tick < tilesTicks(s)) return;
      s.over = 'lost';
      happen(s, 'lost', 0, 0);
    },
    summary: (s) => {
      const left = s.faces.filter((f) => f >= 0).length;
      return left ? `${left} tiles left` : `Table cleared in ${tickSecs(s.tick)} s`;
    },
    stats: (s) => [
      { label: 'Points', value: String(s.pts) },
      { label: 'Tiles left', value: String(s.faces.filter((f) => f >= 0).length) },
      { label: 'Best run', value: String(s.best) },
      { label: 'Hints', value: String(s.hints) },
    ],
  });
export const TILES_RULES: Record<string, SoloRules> = {
  mahjong: tiles('bridge') as SoloRules,
  ...Object.fromEntries(TILE_TABLES.map((x) => [`mahjong/${x.id}`, tiles(x.id) as SoloRules])),
};
