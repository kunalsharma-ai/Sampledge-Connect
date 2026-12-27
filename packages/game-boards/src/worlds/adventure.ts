/**
 * The 3D pictures of Coin Quest, Sky Glider, Treasure Dive and Hop Home (docs/games-adventure.md).
 * In 2D they keep their own drawings (src/adventure.ts), so nothing here has a `sprite`.
 */
import {
  CQ,
  HH,
  HH_HOMES,
  SG,
  TD,
  TILE,
  cqCourse,
  cqFoeX,
  hhLanes,
  hhThings,
  seededRandom,
  sgCourse,
  sgGapY,
  sweep,
  tdCourse,
  type CoinQuestState,
  type HopHomeState,
  type SkyGliderState,
  type TreasureDiveState,
} from '@sampledge/contracts';
import { lerp } from '../kit.js';
import type { Thing, World } from '../world.js';

const dice = Array.from({ length: 512 }, (_, i) => seededRandom(i * 6007 + 5)());
const roll = (i: number) => dice[((i % 512) + 512) % 512]!;
const blink = (s: { tick: number; safe: number; over: unknown }, time: number) =>
  s.tick < s.safe && !s.over && Math.floor(time / 90) % 2 === 0;
/** Somewhere on a turned body: `dx` ahead, `dz` to its side. */
const on = (x: number, y: number, z: number, turn: number, dx: number, dy: number, dz: number) => ({
  x: x + dx * Math.cos(turn) + dz * Math.sin(turn),
  y: y + dy,
  z: z - dx * Math.sin(turn) + dz * Math.cos(turn),
});
/** Only drawn in 3D: a flat view nobody uses. */
const FLAT = { flat: { kind: 'front', scale: 50 }, sprites: {} } as const;

// ---------------------------------------------------------------- Coin Quest

const CQ_BACK = [
  { sky: ['#38a7ee', '#a5e1fb', '#fef6d0'], sun: '#fff3cf', ground: '#5fae55' },
  { sky: ['#0f0c2e', '#312a6e', '#6d3fa0'], sun: '#d9c8ff', ground: '#4c3f8f', fill: 1.9 },
  { sky: ['#f59fc6', '#ffd9c2', '#c9ecff'], sun: '#fff4df', ground: '#e6c3da' },
] as const;
/** Height above the bottom of the course, in tiles. */
const up = (y: number) => CQ.h - y / TILE;

export const coinQuestWorld: World<CoinQuestState> = {
  ...FLAT,
  back: (s) => ({ ...CQ_BACK[s.stage]!, fog: [26, 62], from: [6, 15, 11] }),
  things({ s, p, k, time, tick }) {
    const c = cqCourse(s.seed, s.difficulty, s.stage);
    const same = p.stage === s.stage && Math.abs(p.x - s.x) < 2000;
    const hx = (same ? lerp(p.x, s.x, k) : s.x) / TILE + CQ.pw / 2 / TILE;
    const hy = up(same ? lerp(p.y, s.y, k) : s.y) - CQ.ph / TILE;
    const g = s.stage;
    const out: Thing[] = [];
    const tile = (col: number, row: number) =>
      col < 0 || col >= CQ.w || row < 0 || row >= CQ.h ? 0 : c.tiles[row * CQ.w + col]!;
    const from = Math.floor(hx) - 14;
    for (let col = from; col < from + 34; col++) {
      let grass = -1;
      for (let row = 0; row < CQ.h; row++) {
        const v = tile(col, row);
        if (!v) continue;
        const [x, y] = [col + 0.5, CQ.h - row];
        if (v === 1) {
          if (grass >= 0) continue;
          grass = row;
          out.push({ m: `cq-top-${g}`, x, y, z: 0 }, { m: `cq-soil-${g}`, x, y: y - 0.3, z: 0, tall: y + 4 }); // prettier-ignore
        } else if (v === 2) out.push({ m: `cq-plank-${g}`, x, y, z: 0 });
        else if (v === 3) out.push({ m: 'cq-crate', x, y: y - 0.5, z: 0 });
        else if (v === 4) {
          const spent = s.boxes.includes(row * CQ.w + col);
          out.push({ m: spent ? 'cq-box-off' : 'cq-box', x, y: y - 0.5 + (spent ? 0 : Math.sin(time / 260 + col) * 0.05), z: 0 }); // prettier-ignore
        } else out.push({ m: 'cq-thorn', x, y: y - 1, z: 0 });
      }
      // Something growing behind the path, and hills far off.
      const r = roll(col * 5 + g * 71);
      if (grass > 0 && tile(col, grass - 1) === 0 && r < 0.4)
        out.push({ m: `cq-deco-${g}`, x: col + 0.5, y: CQ.h - grass, z: -1.25, s: 0.7 + r * 1.3, ry: r * 12 }); // prettier-ignore
      if (col % 5 === 0)
        out.push({ m: `cq-far-${g}`, x: col + r * 3, y: 1, z: -13 - r * 9, s: 1 + r * 0.7, ry: r * 2 - 1 }); // prettier-ignore
      if (g === 1 && col % 6 === 0)
        out.push({ m: 'cq-lantern', x: col, y: 12.5 - r * 2.5, z: -2.6 });
      if (g !== 1 && col % 7 === 0) out.push({ m: 'puff', x: col + ((time / 2600) % 7), y: 10.5 + r * 2, z: -9, s: 1.1 + r }); // prettier-ignore
    }
    c.coins.forEach((o, i) => {
      const x = o.x / TILE;
      if (Math.abs(x - hx) > 18 || s.got.includes(i)) return;
      out.push({ m: o.gem ? 'gem' : 'coin', x, y: up(o.y) + Math.sin(time / 300 + i) * 0.06, z: 0, ry: time / 420 + x * 0.3, s: 0.85 }); // prettier-ignore
    });
    c.foes.forEach((f, i) => {
      const x = (cqFoeX(f, tick) + CQ.fw / 2) / TILE;
      if (s.gone.includes(i) || Math.abs(x - hx) > 18) return;
      const b = Math.abs(Math.sin(time / 170 + i));
      out.push({ m: 'boing', x, y: up(f.y + CQ.fh) + b * 0.12, z: 0, tall: 0.86 + b * 0.18, wide: 1.06 - b * 0.1 }); // prettier-ignore
    });
    out.push({ m: s.mid ? 'cq-flag-on' : 'cq-flag', x: c.mid.x / TILE, y: up(c.mid.y + CQ.ph), z: -0.6, ry: Math.sin(time / 420) * 0.25 }); // prettier-ignore
    const goal = Math.floor(c.goal / TILE);
    const top = c.tiles.findIndex((v, i) => v === 1 && i % CQ.w === goal);
    out.push({ m: 'cq-goal', x: goal + 0.8, y: CQ.h - Math.floor(top / CQ.w), z: 0 });
    if (!blink(s, time)) {
      // Pip runs along the path, turned a little towards you.
      const turn = s.face > 0 ? -0.4 : Math.PI + 0.4;
      const run = s.ground ? Math.sin(hx * 4.2) * Math.min(1, Math.abs(s.vx) / 60) : 0.9;
      const lean = s.ground ? 0 : Math.max(-0.3, Math.min(0.3, -s.vy / 700));
      out.push(
        { m: 'pip', x: hx, y: hy + Math.abs(run) * 0.05, z: 0, ry: turn, rz: lean },
        { m: 'pip-leg', ...on(hx, hy, 0, turn, -0.13, 0.32, 0.15), ry: turn, rz: run * 0.8 },
        { m: 'pip-leg', ...on(hx, hy, 0, turn, 0.15, 0.32, 0.15), ry: turn, rz: -run * 0.8 },
        { m: 'pip-leg', ...on(hx, hy, 0, turn, -0.13, 0.32, -0.15), ry: turn, rz: -run * 0.8 },
        { m: 'pip-leg', ...on(hx, hy, 0, turn, 0.15, 0.32, -0.15), ry: turn, rz: run * 0.8 },
        { m: 'pip-tail', ...on(hx, hy, 0, turn, -0.3, 0.45, 0), ry: turn + Math.sin(time / 180) * 0.25, rz: lean + Math.sin(time / 240) * 0.12 }, // prettier-ignore
      );
    }
    return out;
  },
  camera({ s, p, k }) {
    const same = p.stage === s.stage && Math.abs(p.x - s.x) < 2000;
    const x = Math.max(8, Math.min(CQ.w - 7, (same ? lerp(p.x, s.x, k) : s.x) / TILE + 2.6));
    const y = Math.max(5.2, Math.min(7.2, up(s.y) + 0.6));
    return { x: x - 1.6, y: y + 2.6, z: 12.4, tx: x, ty: y - 0.2, tz: 0, fov: 50 };
  },
  bursts(e) {
    const at = { x: e.x / TILE, y: up(e.y), z: 0.6 };
    if (e.k === 'coin') return { ...at, color: '#fde047', n: 8, speed: 3 };
    if (e.k === 'gem') return { ...at, color: '#67e8f9', n: 18 };
    if (e.k === 'box') return { ...at, color: '#fde047', n: 16 };
    if (e.k === 'stomp') return { ...at, color: '#c084fc', n: 18, shake: 0.12 };
    if (e.k === 'hurt') return { ...at, color: '#fb7185', n: 20, shake: 0.3 };
    if (e.k === 'stage') return { ...at, y: at.y + 2, color: '#4ade80', n: 60, speed: 8 };
    return null;
  },
};

// ---------------------------------------------------------------- Sky Glider

const SG_BACK = [
  { sky: ['#1d7fd6', '#8fd3f7', '#fdf3cf'], sun: '#fff3cf', ground: '#9fc6dd' },
  { sky: ['#5661d8', '#f0a9d2', '#ffe2a6'], sun: '#ffe0b8', ground: '#c98fb7' },
  { sky: ['#241a5e', '#8b3fc4', '#ff8f7a'], sun: '#ffc9a3', ground: '#6b4a9c' },
] as const;
const high = (y: number) => (SG.h - y) / TILE;

export const skyGliderWorld: World<SkyGliderState> = {
  ...FLAT,
  back: (s) => ({ ...SG_BACK[s.seed % 3]!, fog: [30, 75], from: [5, 16, 11] }),
  things({ s, p, k, time, tick }) {
    const c = sgCourse(s.seed, s.difficulty);
    const x = lerp(p.x, s.x, k) / TILE;
    const y = high(lerp(p.y, s.y, k));
    const out: Thing[] = [];
    for (const g of c.gates) {
      const gx = (g.x + SG.gateW / 2) / TILE;
      if (gx < x - 9 || gx > x + 24) continue;
      const mid = high(sgGapY(g, tick));
      const [hi, lo] = [mid + g.gap / 2 / TILE, mid - g.gap / 2 / TILE];
      const wide = SG.gateW / TILE;
      const m = g.v ? 'sg-post-move' : 'sg-post';
      out.push(
        { m, x: gx, y: lo - 0.1, z: 0, wide, tall: -(lo + 5) },
        { m, x: gx, y: hi + 0.1, z: 0, wide, tall: 15 - hi },
        { m: 'sg-cap', x: gx, y: lo, z: 0, wide, rz: 0 },
        { m: 'sg-cap', x: gx, y: hi, z: 0, wide, rz: Math.PI },
      );
    }
    c.stars.forEach((o, i) => {
      const sx = o.x / TILE;
      if (sx < x - 8 || sx > x + 22 || s.got.includes(i)) return;
      out.push({ m: 'star', x: sx, y: high(o.y) + Math.sin(time / 240 + i) * 0.08, z: 0, ry: Math.sin(time / 300 + i) * 0.7, s: o.big ? 1.5 : 0.9 }); // prettier-ignore
    });
    for (let i = Math.floor(x / 7) - 2; i < x / 7 + 7; i++) {
      const r = roll(i + s.seed);
      out.push({ m: 'puff', x: i * 7 + r * 4, y: r * 10, z: -6 - r * 8, s: 1.2 + r * 1.2 });
      if (i % 2 === 0) out.push({ m: 'isle', x: i * 7, y: 0.5 + r * 6, z: -13 - r * 7, s: 0.9 + r * 0.9, ry: r * 6 }); // prettier-ignore
      out.push({ m: 'sg-peak', x: i * 7 + r * 3, y: -4, z: -26, s: 1 + r * 0.9, ry: r * 5 });
    }
    out.push({ m: 'sg-finish', x: c.goal / TILE, y: 5, z: 0 });
    if (!blink(s, time)) {
      const tilt = Math.max(-0.5, Math.min(0.5, -s.vy / 200));
      out.push({
        m: 'sg-glider',
        x,
        y,
        z: 0,
        s: 1.45,
        rz: tilt,
        rx: Math.sin(time / 500) * 0.12 + 0.25,
      });
      for (let i = 1; i < 8; i++)
        out.push({ m: 'sg-ribbon', x: x - 0.35 - i * 0.32, y: y - Math.sin(tilt) * i * 0.2 + Math.sin(time / 110 - i * 0.8) * 0.05 * i, z: 0, s: 1 - i * 0.09 }); // prettier-ignore
    }
    return out;
  },
  camera({ s, p, k }) {
    const x = lerp(p.x, s.x, k) / TILE;
    const y = high(s.y);
    return { x: x - 1.5, y: 5.6 + (y - 5) * 0.2, z: 12.2, tx: x + 4.4, ty: 5 + (y - 5) * 0.08, tz: 0, fov: 52 }; // prettier-ignore
  },
  bursts(e) {
    const at = { x: e.x / TILE, y: high(e.y), z: 0.4 };
    if (e.k === 'coin') return { ...at, color: '#fde047', n: 9, speed: 3.5 };
    if (e.k === 'gem') return { ...at, color: '#fff3a8', n: 24 };
    if (e.k === 'hurt') return { ...at, color: '#ffffff', n: 26, shake: 0.3 };
    if (e.k === 'gate') return { ...at, color: '#86efac', n: 6, speed: 3 };
    return null;
  },
};

// ---------------------------------------------------------------- Treasure Dive

const deep = (y: number) => TD.sea - y / TILE;

export const treasureDiveWorld: World<TreasureDiveState> = {
  ...FLAT,
  back: () => ({ sky: ['#0ea5e9', '#0369a1', '#0b2a5b'], sun: '#d6f4ff', ground: '#1b4d7a', power: 2.2, fill: 1.7, from: [4, 15, 11] }), // prettier-ignore
  things({ s, p, k, time, tick }) {
    const c = tdCourse(s.seed, s.difficulty);
    const near = Math.abs(p.y - s.y) < 2000;
    const x = (near ? lerp(p.x, s.x, k) : s.x) / TILE;
    const y = deep(near ? lerp(p.y, s.y, k) : s.y);
    const out: Thing[] = [];
    const mid = TD.w / 2;
    // Water that gets darker the deeper you go.
    for (let i = 0; i < 6; i++) out.push({ m: `td-water-${i}`, x: mid, y: -i * 8 - 4, z: -9 });
    out.push({ m: 'td-sky', x: mid, y: 9.9, z: -8.9 });
    for (let i = 0; i < 12; i++) out.push({ m: 'td-wave', x: mid - 16.5 + i * 3, y: Math.sin(time / 420 + i) * 0.08, z: 0 }); // prettier-ignore
    out.push({ m: s.got.length >= c.need ? 'td-boat-on' : 'td-boat', x: mid, y: 0.05 + Math.sin(time / 500) * 0.08, z: -1.4, rz: Math.sin(time / 700) * 0.04 }); // prettier-ignore
    const from = Math.max(TD.sea, Math.floor(TD.sea - y) - 8);
    for (let row = from; row < Math.min(TD.h, from + 17); row++)
      for (let col = 0; col < TD.w; col++) {
        if (!c.rock[row * TD.w + col]) continue;
        const r = roll(col * 31 + row * 17);
        const at = { x: col + 0.5, y: TD.sea - row, z: 0 };
        const open = !c.rock[(row - 1) * TD.w + col];
        out.push({ m: open ? 'td-sand' : `td-rock-${r < 0.5 ? 0 : 1}`, ...at });
        if (open && r < 0.42) out.push({ m: `td-weed-${Math.floor(r * 7)}`, ...at, z: r < 0.2 ? -0.7 : 0.7, rz: Math.sin(time / 600 + col) * 0.14, s: 0.8 + r }); // prettier-ignore
      }
    c.chests.forEach((o, i) => {
      if (!s.got.includes(i)) out.push({ m: 'td-chest', x: o.x / TILE, y: deep(o.y) - 0.5, z: 0, ry: Math.sin(time / 900 + i) * 0.15 }); // prettier-ignore
    });
    c.air.forEach((o, i) => {
      const used = s.used.includes(i);
      const at = { x: o.x / TILE, y: deep(o.y) - 0.5, z: 0 };
      out.push({ m: used ? 'td-vent-off' : 'td-vent', ...at });
      if (!used)
        for (let q = 0; q < 6; q++) {
          const h = (time / 900 + q / 6) % 1;
          out.push({ m: 'td-bubble', x: at.x + Math.sin(h * 9 + q) * 0.18, y: at.y + 0.3 + h * 2, z: 0, s: 0.8 + (q % 3) * 0.4 }); // prettier-ignore
        }
    });
    c.jelly.forEach((j, i) => {
      const b = Math.sin(time / 260 + i);
      out.push({ m: 'td-jelly', x: (j.x + sweep(j.span, j.v, tick, j.phase)) / TILE, y: deep(j.y) + b * 0.06, z: 0, wide: 1 + b * 0.07, tall: 1 - b * 0.09 }); // prettier-ignore
    });
    // Small fish that only pass by, behind everything.
    for (let i = 0; i < 9; i++) {
      const way = i % 2 ? 1 : -1;
      const fx = (((time / (900 + i * 130)) * way + roll(i) * 22) % 22 + 22) % 22 - 3; // prettier-ignore
      out.push({ m: `td-fish-${i % 3}`, x: fx, y: Math.min(-1.2, y + 5 - i * 1.4), z: -4 - (i % 3), ry: way > 0 ? 0 : Math.PI }); // prettier-ignore
    }
    if (!blink(s, time)) {
      const turn = s.face > 0 ? -0.35 : Math.PI + 0.35;
      const tilt = Math.max(-0.7, Math.min(0.7, -s.vy / 110));
      const kick = Math.sin(time / 90) * (Math.abs(s.vx) + Math.abs(s.vy) > 10 ? 0.55 : 0.18);
      const hip = on(x, y, 0, turn, -0.32 * Math.cos(tilt), -0.32 * Math.sin(tilt), 0);
      out.push(
        { m: 'td-diver', x, y, z: 0, s: 1.1, ry: turn, rz: tilt },
        { m: 'td-fin', ...hip, z: hip.z + 0.1, ry: turn, rz: tilt + kick },
        { m: 'td-fin', ...hip, z: hip.z - 0.1, ry: turn, rz: tilt - kick },
      );
      for (let q = 0; q < 4; q++) {
        const h = (time / 1100 + q / 4) % 1;
        if (y + h * 1.8 < -0.2) out.push({ m: 'td-bubble', x: x + s.face * 0.45 + Math.sin(h * 8) * 0.08, y: y + 0.2 + h * 1.8, z: 0.1, s: 0.4 + h * 0.5 }); // prettier-ignore
      }
    }
    return out;
  },
  camera({ s, p, k }) {
    const near = Math.abs(p.y - s.y) < 2000;
    const y = Math.max(TD.sea - TD.h + 4.6, Math.min(-1.4, deep(near ? lerp(p.y, s.y, k) : s.y) - 0.4)); // prettier-ignore
    const x = TD.w / 2 + (s.x / TILE - TD.w / 2) * 0.12;
    return { x, y: y + 1.5, z: 11.6, tx: x, ty: y, tz: 0, fov: 50 };
  },
  bursts(e) {
    const at = { x: e.x / TILE, y: deep(e.y), z: 0.6 };
    if (e.k === 'gem') return { ...at, color: '#fde047', n: 34, speed: 5 };
    if (e.k === 'air') return { ...at, color: '#bae6fd', n: 20, speed: 3 };
    if (e.k === 'hurt') return { ...at, color: '#fb7185', n: 18, shake: 0.25 };
    if (e.k === 'stage') return { ...at, y: 1, color: '#4ade80', n: 60, speed: 8 };
    return null;
  },
};

// ---------------------------------------------------------------- Hop Home

const mid = HH.w / 2;
const HOP_STEPS = 5;

export const hopHomeWorld: World<HopHomeState> = {
  ...FLAT,
  back: () => ({ sky: ['#4bb3ee', '#b9e8fb', '#e8f9d8'], sun: '#fff2cc', ground: '#5aa84f', fog: [24, 46], from: [6, 15, 8] }), // prettier-ignore
  things({ s, time, tick }) {
    const lanes = hhLanes(s.seed, s.difficulty, s.lap);
    const out: Thing[] = [{ m: 'hh-lawn', x: 0, y: -0.55, z: -5 }];
    lanes.forEach((l, row) => {
      const z = -row;
      const m = l.kind === 'road' ? 'hh-road' : l.kind === 'river' ? 'hh-river' : row % 2 ? 'hh-grass-1' : 'hh-grass-0'; // prettier-ignore
      out.push({ m, x: 0, y: 0, z });
      if (l.kind === 'road' && lanes[row + 1]?.kind === 'road')
        for (let q = -6; q <= 6; q += 2) out.push({ m: 'hh-dash', x: q, y: 0.02, z: z - 0.5 });
      if (l.kind === 'river')
        for (let q = 0; q < 6; q++) {
          const rx = ((q * 3 + (tick * l.v) / TILE) % 18 + 18) % 18 - 9; // prettier-ignore
          out.push({ m: 'hh-ripple', x: rx, y: -0.13, z: z + (q % 2 ? 0.25 : -0.2) });
        }
      if (l.kind === 'grass' || l.kind === 'home')
        for (let q = 0; q < HH.w; q++) {
          const r = roll(q * 13 + row * 5);
          if (l.kind === 'grass' && r < 0.35) out.push({ m: `hh-flower-${Math.floor(r * 8)}`, x: q + 0.5 - mid + r - 0.2, y: 0, z: z - 0.3, ry: r * 9 }); // prettier-ignore
          if (l.kind === 'home' && !HH_HOMES.includes(q as never)) out.push({ m: 'hh-hedge', x: q + 0.5 - mid, y: 0, z, ry: r * 6, s: 0.92 + r * 0.16 }); // prettier-ignore
        }
      // Trees either side, clear of the lanes.
      for (const way of [-1, 1]) {
        const r = roll(row * 9 + way * 4 + s.lap);
        out.push({ m: r < 0.5 ? 'hh-tree' : 'hh-pine', x: way * (8.6 + r * 3), y: -0.1, z: z + r - 0.5, s: 0.9 + r * 0.6 }); // prettier-ignore
      }
      if (l.kind === 'home')
        HH_HOMES.forEach((h, i) => {
          out.push({ m: 'hh-house', x: h + 0.5 - mid, y: 0, z: z - 0.25 });
          if (s.homes.includes(i)) out.push({ m: 'hh-frog', x: h + 0.5 - mid, y: 0.05, z: z + 0.35, ry: Math.PI, s: 0.72 }); // prettier-ignore
          else out.push({ m: 'hh-arrow', x: h + 0.5 - mid, y: 1.75 + Math.sin(time / 240 + i) * 0.12, z, ry: time / 500 }); // prettier-ignore
        });
      for (const [i, left] of hhThings(l, tick).entries()) {
        const x = left / TILE + l.len / 2 - mid;
        if (Math.abs(x) > 10.5) continue;
        if (l.kind === 'river') out.push({ m: `hh-log-${l.len}`, x, y: -0.1 + Math.sin(time / 400 + i + row) * 0.02, z }); // prettier-ignore
        else out.push({ m: `hh-car-${l.len}-${(row * 3 + i + 9) % 4}`, x, y: 0, z, ry: l.v > 0 ? 0 : Math.PI }); // prettier-ignore
      }
      l.coins.forEach((col, i) => {
        if (l.coins.indexOf(col) === i && !s.got.includes(s.lap * 1000 + row * 20 + col))
          out.push({ m: 'coin', x: col + 0.5 - mid, y: 0.5, z, ry: time / 420, s: 0.85 });
      });
    });
    // A hop takes five steps: the frog comes from the tile behind it, in an arc.
    const left = Math.max(0, Math.min(1, (s.ready - tick) / HOP_STEPS));
    const [dx, dz] = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] }[s.face] as [number, number]; // prettier-ignore
    const arc = Math.sin(left * Math.PI);
    const river = lanes[s.row]!.kind === 'river';
    if (!blink(s, time))
      out.push({
        m: 'hh-frog',
        x: s.x / TILE - mid + dx * left,
        y: arc * 0.6 + (river ? 0.18 : 0),
        z: -s.row + dz * left,
        ry: { up: 0, left: Math.PI / 2, down: Math.PI, right: -Math.PI / 2 }[s.face],
        tall: 1 + arc * 0.25,
      });
    return out;
  },
  camera({ s }) {
    const z = -Math.min(s.row, 9);
    const x = (s.x / TILE - mid) * 0.3;
    return { x, y: 8.2, z: z + 6.6, tx: x, ty: 0, tz: z - 2.3, fov: 50 };
  },
  bursts(e) {
    const at = { x: e.x / TILE - mid, y: 0.5, z: -e.y / TILE };
    if (e.k === 'coin') return { ...at, color: '#fde047', n: 12, speed: 3.5 };
    if (e.k === 'hurt') return { ...at, color: '#fb7185', n: 22, shake: 0.3 };
    if (e.k === 'stage') return { ...at, color: '#4ade80', n: 44, speed: 7 };
    return null;
  },
};
