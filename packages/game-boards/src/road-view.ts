/**
 * The road ahead as seen from the car (docs/games-racing.md): the same bends and hills for the
 * 2D and the 3D picture. Positions are metres from the car: x right, y up, f forward.
 */
import {
  RC_SEG,
  rcAt,
  rcRoad,
  type RaceId,
  type RaceSky,
  type RaceState,
} from '@sampledge/contracts';

export interface Spot {
  x: number;
  y: number;
  f: number;
  /** Heading there compared with the car's (radians, right is positive). */
  a: number;
}
export const BACK = 4;
/** Nodes every 5 m from 20 m behind the car to `n` pieces ahead. */
export class RoadView {
  readonly nodes: Spot[] = [];
  private z = 0;
  constructor(readonly n: number) {
    for (let i = 0; i <= n + BACK; i++) this.nodes.push({ x: 0, y: 0, f: 0, a: 0 });
  }
  set(s: RaceState, z: number) {
    const road = rcRoad(s);
    this.z = z;
    const h0 = rcAt(road, 'high', z);
    const put = (i: number, x: number, f: number, a: number) => {
      const q = this.nodes[i + BACK]!;
      q.x = x;
      q.f = f;
      q.a = a;
      q.y = rcAt(road, 'high', z + i * RC_SEG) - h0;
    };
    put(0, 0, 0, 0);
    let x = 0;
    let f = 0;
    let a = 0;
    for (let i = 1; i <= this.n; i++) {
      a += rcAt(road, 'bend', z + (i - 0.5) * RC_SEG) * RC_SEG;
      x += Math.sin(a) * RC_SEG;
      f += Math.cos(a) * RC_SEG;
      put(i, x, f, a);
    }
    [x, f, a] = [0, 0, 0];
    for (let i = 1; i <= BACK; i++) {
      a -= rcAt(road, 'bend', z - (i - 0.5) * RC_SEG) * RC_SEG;
      x -= Math.sin(a) * RC_SEG;
      f -= Math.cos(a) * RC_SEG;
      put(-i, x, f, a);
    }
  }
  /** Where something at road distance `z`, `side` metres from the middle, is. Null = out of view. */
  at(z: number, side: number, up = 0): Spot | null {
    const p = (z - this.z) / RC_SEG + BACK;
    const i = Math.floor(p);
    const a = this.nodes[i];
    const b = this.nodes[i + 1];
    if (!a || !b) return null;
    const k = p - i;
    const h = a.a + (b.a - a.a) * k;
    return {
      x: a.x + (b.x - a.x) * k + Math.cos(h) * side,
      y: a.y + (b.y - a.y) * k + up,
      f: a.f + (b.f - a.f) * k - Math.sin(h) * side,
      a: h,
    };
  }
}

/** The same number for the same slot, for scenery (0..1). */
export const spin = (n: number, salt = 0) => {
  let t = ((n + 1) * 0x9e3779b1 + salt * 0x85ebca6b) >>> 0;
  t = Math.imul(t ^ (t >>> 15), 0x2c1b3c6d) >>> 0;
  t = Math.imul(t ^ (t >>> 12), 0x297a2d39) >>> 0;
  return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
};

export interface Land {
  sky: string[];
  ground: string;
  far: string;
  road: string;
  line: string;
  kerb: [string, string];
  fog: string;
  props: ('tower' | 'tree' | 'pine' | 'palm' | 'rock' | 'lamp' | 'stand' | 'cactus' | 'sign')[];
}
const BASE: Record<RaceId, Land> = {
  cityrace: { sky: ['#3b82f6', '#93c5fd', '#e0f2fe'], ground: '#7c8a99', far: '#9fb3c8', road: '#3a4049', line: '#f8fafc', kerb: ['#e11d48', '#f8fafc'], fog: '#cfe3f5', props: ['tower', 'tower', 'lamp', 'tree', 'tower', 'sign'] },
  formula: { sky: ['#0ea5e9', '#7dd3fc', '#f0f9ff'], ground: '#5aa845', far: '#7fb86e', road: '#40454d', line: '#ffffff', kerb: ['#dc2626', '#ffffff'], fog: '#d8eefb', props: ['stand', 'tree', 'tree', 'sign', 'stand', 'tree'] },
  highwayrush: { sky: ['#2563eb', '#7cb8f7', '#fef3c7'], ground: '#86a85a', far: '#a8bf86', road: '#454a52', line: '#ffffff', kerb: ['#cbd5e1', '#94a3b8'], fog: '#e3ecdf', props: ['tree', 'lamp', 'sign', 'tree', 'pine', 'tower'] },
  motorush: { sky: ['#7c3aed', '#fb7185', '#fed7aa'], ground: '#b98a5a', far: '#a06f55', road: '#43434c', line: '#fde68a', kerb: ['#cbd5e1', '#94a3b8'], fog: '#f6c3a8', props: ['palm', 'sign', 'palm', 'rock', 'lamp', 'palm'] },
  driftpass: { sky: ['#0f766e', '#5eead4', '#fef9c3'], ground: '#4b7f52', far: '#5f8f6d', road: '#3d434b', line: '#fbbf24', kerb: ['#e2e8f0', '#64748b'], fog: '#c9ecdf', props: ['pine', 'pine', 'rock', 'pine', 'sign', 'pine'] },
  dunerally: { sky: ['#0284c7', '#bae6fd', '#fde68a'], ground: '#dcae62', far: '#cf9a53', road: '#b9813f', line: '#cf9a53', kerb: ['#a16b30', '#c98f4a'], fog: '#f4dfae', props: ['cactus', 'rock', 'cactus', 'rock', 'palm', 'rock'] },
  timetrial: { sky: ['#1d4ed8', '#60a5fa', '#e0f2fe'], ground: '#4f9e6a', far: '#6fae83', road: '#3b414a', line: '#ffffff', kerb: ['#2563eb', '#ffffff'], fog: '#cfe6f2', props: ['tree', 'sign', 'stand', 'tree', 'lamp', 'tree'] },
}; // prettier-ignore
/** Colours for a race in its weather. */
export function landOf(id: RaceId, sky: RaceSky): Land {
  const b = BASE[id];
  if (sky === 'night')
    return { ...b, sky: ['#050816', '#141b45', '#3b2a68'], ground: shade(b.ground, 0.5), far: '#232a58', road: '#343945', fog: '#151a3a' }; // prettier-ignore
  if (sky === 'rain')
    return { ...b, sky: ['#3f4b5c', '#6f7d8f', '#a9b4c0'], ground: shade(b.ground, 0.7), far: '#75828f', road: shade(b.road, 0.75), fog: '#98a4b0' }; // prettier-ignore
  if (sky === 'snow')
    return { ...b, sky: ['#7ea6d6', '#c6dbf2', '#f3f8ff'], ground: '#eef4fb', far: '#cddbea', road: mix(b.road, '#dbe6f2', 0.45), fog: '#dfeaf6' }; // prettier-ignore
  return b;
}
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (v: number[]) => `#${v.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')}`; // prettier-ignore
export const shade = (h: string, k: number) => hex(rgb(h).map((v) => v * k));
export const mix = (a: string, b: string, k: number) => {
  const y = rgb(b);
  return hex(rgb(a).map((v, i) => v + (y[i]! - v) * k));
};
export const TRAFFIC_COLORS = ['#f59e0b', '#2563eb', '#e2e8f0', '#16a34a', '#a855f7', '#ef4444'];
export const RIVAL_COLORS = [
  '#f97316',
  '#22c55e',
  '#eab308',
  '#a855f7',
  '#06b6d4',
  '#f43f5e',
  '#e2e8f0',
];
/** Paint the player can choose (Look panel). */
export const PAINTS = ['#e11d48', '#2563eb', '#16a34a', '#f59e0b', '#7c3aed', '#0f172a', '#f8fafc', '#06b6d4']; // prettier-ignore
/** Something every `step` metres on both sides: what it is and how far out it stands. */
export function scenery(land: Land, half: number, from: number, to: number, step = 11) {
  const out: { kind: Land['props'][number]; z: number; x: number; size: number; turn: number; id: number }[] = []; // prettier-ignore
  for (let i = Math.floor(from / step); i * step < to; i++)
    for (const side of [-1, 1]) {
      const id = i * 2 + (side > 0 ? 1 : 0);
      if (i < 0) continue;
      const kind = land.props[Math.floor(spin(id, 1) * land.props.length)]!;
      const near = kind === 'lamp' ? 4.2 : kind === 'sign' ? 5 : kind === 'tower' || kind === 'stand' ? 14 : 7; // prettier-ignore
      const wide = kind === 'lamp' || kind === 'sign' ? 0 : kind === 'tower' ? 14 : 26;
      out.push({ kind, id, z: i * step + (kind === 'lamp' ? 0 : spin(id, 2) * 6), x: side * (half + near + spin(id, 3) * wide), size: 0.8 + spin(id, 4) * 0.6, turn: side }); // prettier-ignore
    }
  return out;
}
