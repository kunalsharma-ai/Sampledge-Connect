/** Models for the worlds (src/world.ts), made in code. Each stands on y = 0 unless noted. */
import type { THREE } from './kit.js';
import { ADVENTURE_MODELS } from './models-adventure.js';
import { SPORT_MODELS } from './models-sports.js';
import type { Parts } from './parts.js';

const PI = Math.PI;
type Make = (p: Parts) => THREE.Object3D;

/** A path stone two metres long and as wide as three lanes. */
const slab =
  (top: string, side: string, line: string): Make =>
  (p) =>
    p.group(
      p.one('box', side, [0, -0.45, 0], [7.4, 0.7, 1.98]),
      ...[-2.25, 0, 2.25].map((x) => p.one('box', top, [x, -0.05, 0], [2.16, 0.12, 1.86])),
      ...[-3.55, 3.55].map((x) => p.one('box', line, [x, 0.12, 0], [0.34, 0.42, 1.98])),
    ); // prettier-ignore
const wall =
  (stone: string, trim: string): Make =>
  (p) =>
    p.group(
      p.one('box', stone, [0, 0.4, 0], [2, 0.8, 0.8]),
      p.one('box', trim, [0, 0.84, 0], [2.12, 0.14, 0.92]),
      ...[-0.6, 0, 0.6].map((x) => p.one('box', trim, [x, 0.42, 0.41], [0.34, 0.34, 0.06], [0, 0, PI / 4])),
    ); // prettier-ignore
const beam =
  (wood: string, trim: string): Make =>
  (p) =>
    p.group(
      ...[-1, 1].map((x) => p.one('box', trim, [x, 1.3, 0], [0.2, 2.6, 0.3])),
      p.one('box', wood, [0, 1.85, 0], [2.2, 1.1, 0.36]),
      p.one('box', trim, [0, 1.85, 0.2], [1.7, 0.7, 0.06]),
      ...[-0.5, 0, 0.5].map((x) => p.one('cone', trim, [x, 1.2, 0], [0.24, 0.36, 0.24], [PI, 0, 0])),
    ); // prettier-ignore
const pillar =
  (stone: string, trim: string): Make =>
  (p) =>
    p.group(
      p.one('box', trim, [0, 0.2, 0], [2, 0.4, 1.4]),
      p.one('box', stone, [0, 1.5, 0], [1.6, 2.5, 1.1]),
      p.one('box', trim, [0, 2.85, 0], [2, 0.36, 1.4]),
      p.one('ball', trim, [-0.38, 1.9, 0.52], 0.36),
      p.one('ball', trim, [0.38, 1.9, 0.52], 0.36),
      p.one('box', '#1f2937', [0, 1.15, 0.56], [0.8, 0.24, 0.08]),
    ); // prettier-ignore
const ledge =
  (top: string, body: string): Make =>
  (p) =>
    p.group(
      p.one('box', top, [0, -0.1, 0], [2, 0.2, 1.5]),
      p.one('box', body, [0, -0.32, 0], [1.8, 0.28, 1.3]),
      p.one('rock', body, [-0.4, -0.55, 0], [0.8, 0.5, 0.9]),
      p.one('rock', body, [0.4, -0.52, 0], [0.7, 0.4, 0.8]),
    ); // prettier-ignore
const gem =
  (color: string): Make =>
  (p) =>
    p.group(
      p.one('cone', color, [0, 0.26, 0], [0.62, 0.52, 0.62], [0, 0, 0], { glow: 1.4 }),
      p.one('cone', color, [0, -0.26, 0], [0.62, 0.52, 0.62], [PI, 0, 0], { glow: 1.4 }),
      p.one('low', '#ffffff', [0, 0.05, 0], 0.4, [0, 0, 0], { glow: 1 }),
    ); // prettier-ignore
const badge =
  (color: string, mark: 'heart' | 'shield' | 'star'): Make =>
  (p) =>
    p.group(
      p.one('ring', color, [0, 0, 0], 1.35, [0, 0, 0], { glow: 1.4 }),
      p.one(mark, '#ffffff', [0, 0, 0], 0.72, [0, 0, 0], { glow: 1 }),
    ); // prettier-ignore
const boulder =
  (a: string, b: string): Make =>
  (p) =>
    p.group(
      p.one('rock', a, [0, 0, 0], 2, [0.3, 0.2, 0.1], { flat: true }),
      ...([[0.5, 0.6, 0.4], [-0.6, 0.2, 0.55], [0.1, -0.7, 0.5], [0.3, 0.3, -0.75]] as const).map((v) => p.one('rock', b, v, 0.55, [1, 0.4, 0.2], { flat: true })),
    ); // prettier-ignore
const cloud =
  (color: string, face?: string): Make =>
  (p) =>
    p.group(
      p.one('ball', color, [0, 0, 0], [1.2, 0.95, 0.9]),
      p.one('ball', color, [-0.55, -0.12, 0], [0.8, 0.65, 0.7]),
      p.one('ball', color, [0.55, -0.12, 0], [0.85, 0.7, 0.7]),
      ...(face
        ? [
            ...[-0.2, 0.2].map((x) => p.one('ball', '#fde047', [x, 0.05, 0.42], [0.16, 0.2, 0.1], [0, 0, 0], { glow: 1.5 })),
            p.one('box', face, [-0.2, 0.2, 0.46], [0.26, 0.06, 0.06], [0, 0, -0.5]),
            p.one('box', face, [0.2, 0.2, 0.46], [0.26, 0.06, 0.06], [0, 0, 0.5]),
          ]
        : []),
    ); // prettier-ignore

export const MODELS: Record<string, Make> = {
  ...SPORT_MODELS,
  ...ADVENTURE_MODELS,
  // The explorer, in parts that move: body and head stand up from the hip, limbs hang down.
  'hero-body': (p) =>
    p.group(
      p.one('box', '#0d9488', [0, 0.32, 0], [0.56, 0.62, 0.34]),
      p.one('box', '#7c4a21', [0, 0.36, 0.26], [0.44, 0.48, 0.2]),
      p.one('box', '#fbbf24', [0, 0.02, 0], [0.6, 0.1, 0.38]),
      p.one('ball', '#e2a876', [0, 0.86, 0], [0.42, 0.46, 0.42]),
      p.one('cyl', '#b7791f', [0, 1.02, 0], [0.74, 0.06, 0.74]),
      p.one('cyl', '#b7791f', [0, 1.14, 0], [0.42, 0.22, 0.42]),
      p.one('cyl', '#dc2626', [0, 1.07, 0], [0.45, 0.06, 0.45]),
    ), // prettier-ignore
  'hero-arm': (p) =>
    p.group(p.one('box', '#0f766e', [0, -0.17, 0], [0.17, 0.36, 0.19]), p.one('box', '#e2a876', [0, -0.43, 0], [0.14, 0.2, 0.15])), // prettier-ignore
  'hero-leg': (p) =>
    p.group(p.one('box', '#a16207', [0, -0.2, 0], [0.22, 0.44, 0.24]), p.one('box', '#3f2a14', [0, -0.5, -0.05], [0.24, 0.2, 0.36])), // prettier-ignore
  // Temple Dash
  'path-jungle': slab('#a8a78d', '#5f6b46', '#7c8f55'),
  'path-canyon': slab('#e0a870', '#9a4a25', '#c2703d'),
  'path-frost': slab('#d6ecfb', '#4d7fae', '#8fc7ec'),
  'floor-jungle': (p) => p.group(p.one('box', '#4a8a3f', [0, 0, 0], [260, 0.1, 180])),
  'floor-canyon': (p) => p.group(p.one('box', '#c96a35', [0, 0, 0], [260, 0.1, 180])),
  'floor-frost': (p) => p.group(p.one('box', '#cfe6f7', [0, 0, 0], [260, 0.1, 180])),
  'low-jungle': wall('#8b8f74', '#5d7a3a'),
  'low-canyon': wall('#c26a3b', '#7c2d12'),
  'low-frost': wall('#8fc7ec', '#e8f6ff'),
  'beam-jungle': beam('#7c5a30', '#4d7c0f'),
  'beam-canyon': beam('#8a4b20', '#451a03'),
  'beam-frost': beam('#5b8fc0', '#e0f2fe'),
  'pillar-jungle': pillar('#8b8f74', '#6b7f45'),
  'pillar-canyon': pillar('#b45309', '#f59e0b'),
  'pillar-frost': pillar('#7fb4dc', '#f0f9ff'),
  'side-jungle': (p) =>
    p.group(
      p.one('cyl', '#7a5230', [0, 1.6, 0], [0.4, 3.6, 0.4]),
      ...([[0, 3.9, 0, 2.6], [-0.9, 3.2, 0.3, 1.7], [0.9, 3.1, -0.3, 1.8]] as const).map(([x, y, z, s]) => p.one('ball', '#2f8a43', [x, y, z], [s, s * 0.8, s])),
      p.one('ball', '#3aa253', [0.8, 0.1, 0.9], [1.3, 0.9, 1.2]),
    ), // prettier-ignore
  'side-canyon': (p) =>
    p.group(
      p.one('cyl', '#b4532a', [0, 1.4, 0], [2.3, 3, 2.3]),
      p.one('cyl', '#d97742', [0, 3.2, 0], [1.9, 0.8, 1.9]),
      p.one('cyl', '#9a3f1d', [0, 3.9, 0], [2.4, 0.6, 2.4]),
    ), // prettier-ignore
  'side-frost': (p) =>
    p.group(
      p.one('cone', '#bfe3fa', [0, 2, 0], [1.6, 4.4, 1.6], [0, 0.3, 0.08]),
      p.one('cone', '#8fc7ec', [0.9, 1.1, 0.4], [1, 2.6, 1], [0, 0, -0.18]),
      p.one('cone', '#e8f6ff', [-0.8, 0.9, 0.2], [0.8, 2, 0.8], [0, 0, 0.2]),
    ), // prettier-ignore
  torch: (p) =>
    p.group(
      p.one('box', '#4b5563', [0, 0.9, 0], [0.34, 1.8, 0.34]),
      p.one('cyl', '#1f2937', [0, 1.9, 0], [0.5, 0.24, 0.5]),
      p.one('cone', '#ff9d2e', [0, 2.25, 0], [0.36, 0.66, 0.36], [0, 0, 0], { glow: 2 }),
      p.one('cone', '#fff1a8', [0, 2.18, 0], [0.18, 0.4, 0.18], [0, 0, 0], { glow: 2 }),
    ), // prettier-ignore
  gate: (p) =>
    p.group(
      ...[-4.4, 4.4].map((x) => p.one('box', '#a8a29e', [x, 2.6, 0], [1.2, 5.2, 1.2])),
      p.one('box', '#78716c', [0, 5.4, 0], [10.6, 1.1, 1.5]),
      p.one('star', '#fde047', [0, 5.4, 0.85], 1.2, [0, 0, 0], { glow: 1.5 }),
    ), // prettier-ignore
  coin: (p) =>
    p.group(
      p.one('cyl', '#f59e0b', [0, 0, 0], [0.72, 0.12, 0.72], [PI / 2, 0, 0], { glow: 0.6 }),
      p.one('star', '#fff3b0', [0, 0, 0], [0.42, 0.42, 1], [0, 0, 0], { glow: 1 }),
    ), // prettier-ignore
  gem: gem('#22d3ee'),
  ruby: gem('#f472b6'),
  heart: badge('#fb7185', 'heart'),
  shield: badge('#38bdf8', 'shield'),
  double: badge('#facc15', 'star'),
  magnet: (p) =>
    p.group(
      p.one('arch', '#ef4444', [0, 0.05, 0], [1.1, 1.1, 1.6], [0, 0, 0], { glow: 0.8 }),
      ...[-0.46, 0.46].map((x) => p.one('box', '#f8fafc', [x, -0.12, 0], [0.2, 0.34, 0.2], [0, 0, 0], { glow: 0.8 })),
    ), // prettier-ignore
  slow: (p) =>
    p.group(
      p.one('ring', '#a78bfa', [0, 0, 0], 1.35, [0, 0, 0], { glow: 1.4 }),
      p.one('box', '#ffffff', [0, 0.14, 0], [0.09, 0.4, 0.09], [0, 0, 0], { glow: 1 }),
      p.one('box', '#ffffff', [0.12, 0, 0], [0.3, 0.09, 0.09], [0, 0, 0], { glow: 1 }),
    ), // prettier-ignore
  bubble: (p) =>
    p.group(
      ...[0, PI / 3, (2 * PI) / 3].map((a) => p.one('ring', '#7dd3fc', [0, 0, 0], [2.1, 2.1, 0.5], [0, a, 0], { glow: 1 })),
    ), // prettier-ignore

  // Star Voyager
  ship: (p) =>
    p.group(
      p.one('ball', '#e2e8f0', [0, 0, -0.1], [0.62, 0.5, 2.2]),
      p.one('cone', '#6366f1', [0, 0, -1.45], [0.4, 0.8, 0.4], [-PI / 2, 0, 0]),
      p.one('ball', '#38bdf8', [0, 0.2, -0.45], [0.38, 0.32, 0.8], [0, 0, 0], { glow: 0.5 }),
      ...[-1, 1].flatMap((k) => [
        p.one('box', '#6366f1', [k * 0.75, -0.04, 0.35], [1.2, 0.08, 0.7], [0, k * 0.35, k * 0.12]),
        p.one('box', '#f43f5e', [k * 1.28, 0.12, 0.6], [0.09, 0.42, 0.66]),
        p.one('cyl', '#334155', [k * 0.34, -0.02, 0.95], [0.3, 0.6, 0.3], [PI / 2, 0, 0]),
        p.one('cone', '#67e8f9', [k * 0.34, -0.02, 1.55], [0.24, 0.9, 0.24], [PI / 2, 0, 0], { glow: 2 }),
      ]),
    ), // prettier-ignore
  ring: (p) => p.group(p.one('ring', '#a78bfa', [0, 0, 0], [2.38, 2.38, 2], [0, 0, 0], { glow: 1.6 })), // prettier-ignore
  'ring-on': (p) => p.group(p.one('ring', '#4ade80', [0, 0, 0], [2.38, 2.38, 2], [0, 0, 0], { glow: 1.6 })), // prettier-ignore
  'ring-next': (p) => p.group(p.one('ring', '#fde047', [0, 0, 0], [2.38, 2.38, 2.6], [0, 0, 0], { glow: 2 })), // prettier-ignore
  rock: boulder('#8b7d74', '#5b5049'),
  boost: (p) =>
    p.group(
      p.one('ring', '#f97316', [0, 0, 0], 1.35, [0, 0, 0], { glow: 1.4 }),
      ...[0.16, -0.16].map((y) => p.one('cone', '#fff7ed', [0, y, 0], [0.5, 0.34, 0.2], [0, 0, 0], { glow: 1 })),
    ), // prettier-ignore
  dust: (p) => p.group(p.one('box', '#c7d2fe', [0, 0, 0], [0.04, 0.04, 2.6], [0, 0, 0], { glow: 1 })), // prettier-ignore
  planet: (p) =>
    p.group(
      p.one('ball', '#fb923c', [0, 0, 0], 2),
      p.one('ball', '#f97316', [0, 0.1, 0], [2.02, 0.5, 2.02]),
      p.one('ring', '#fde68a', [0, 0, 0], [3.6, 3.6, 0.4], [1.25, 0.2, 0]),
    ), // prettier-ignore
  moon: (p) => p.group(p.one('ball', '#5eead4', [0, 0, 0], 2), p.one('ball', '#2dd4bf', [0.3, 0.4, 0.4], 1.5)), // prettier-ignore
  station: (p) =>
    p.group(
      p.one('ring', '#e2e8f0', [0, 0, 0], [16, 16, 14]),
      p.one('ring', '#38bdf8', [0, 0, 0.6], [14.6, 14.6, 4], [0, 0, 0], { glow: 1.6 }),
      ...[0, 1, 2, 3].map((i) => p.one('box', '#6366f1', [Math.cos((i * PI) / 2) * 8.4, Math.sin((i * PI) / 2) * 8.4, 0], [2.4, 2.4, 2.4], [0, 0, (i * PI) / 2])),
    ), // prettier-ignore

  // Sky Bounce
  bop: (p) =>
    p.group(
      p.one('ball', '#f97316', [0, 0.45, 0], [0.95, 0.9, 0.9]),
      p.one('ball', '#fed7aa', [0, 0.36, 0.2], [0.62, 0.56, 0.6]),
      ...[-0.17, 0.17].flatMap((x) => [
        p.one('ball', '#ffffff', [x, 0.62, 0.36], [0.24, 0.28, 0.18]),
        p.one('ball', '#0f172a', [x, 0.63, 0.45], [0.12, 0.15, 0.08]),
        p.one('cone', '#ea580c', [x * 1.9, 0.95, 0], [0.24, 0.36, 0.2], [0, 0, -x * 1.6]),
        p.one('ball', '#7c2d12', [x * 1.5, 0.03, 0.1], [0.3, 0.16, 0.42]),
      ]),
    ), // prettier-ignore
  'ledge-solid': ledge('#4ade80', '#92603a'),
  'ledge-move': ledge('#60a5fa', '#1e40af'),
  'ledge-crack': ledge('#fcd9a4', '#c08457'),
  'ledge-spring': (p) =>
    p.group(
      ledge('#4ade80', '#92603a')(p),
      p.one('cyl', '#ef4444', [0, 0.3, 0], [0.9, 0.12, 0.9]),
      ...[0.06, 0.18].map((y) => p.one('ring', '#e2e8f0', [0, y, 0], [0.7, 0.7, 0.8], [PI / 2, 0, 0])),
    ), // prettier-ignore
  star: (p) => p.group(p.one('star', '#fde047', [0, 0, 0], 0.72, [0, 0, 0], { glow: 1.2 })),
  storm: cloud('#475569', '#0f172a'),
  puff: cloud('#ffffff'),
  isle: (p) =>
    p.group(
      p.one('cyl', '#4ade80', [0, 0, 0], [4, 0.4, 4]),
      p.one('cone', '#92603a', [0, -1.6, 0], [3.8, 3, 3.8], [PI, 0, 0]),
      p.one('cone', '#15803d', [0.6, 1.3, 0], [1.4, 2.4, 1.4]),
      p.one('cone', '#16a34a', [-0.8, 0.9, 0.3], [1, 1.7, 1]),
    ), // prettier-ignore

  // Storm Survivor
  arena: (p) =>
    p.group(
      p.one('cyl', '#57534e', [0, -0.6, 0], [23.6, 1.1, 23.6]),
      p.one('cyl', '#84a35a', [0, -0.03, 0], [22.8, 0.1, 22.8]),
      p.one('cyl', '#93b565', [0, 0.0, 0], [15, 0.08, 15]),
      p.one('cyl', '#a3c474', [0, 0.02, 0], [7, 0.08, 7]),
      ...Array.from({ length: 16 }, (_, i) => p.one('box', '#a8a29e', [Math.cos((i * PI) / 8) * 11.5, 0.4, Math.sin((i * PI) / 8) * 11.5], [0.7, 1, 0.7], [0, -(i * PI) / 8, 0])),
    ), // prettier-ignore
  mark: (p) => p.group(p.one('ring', '#fde047', [0, 0.1, 0], [3.8, 3.8, 0.6], [PI / 2, 0, 0], { glow: 2 })), // prettier-ignore
  'mark-in': (p) => p.group(p.one('cyl', '#facc15', [0, 0.07, 0], [3.3, 0.02, 3.3], [0, 0, 0], { glow: 0.6 })), // prettier-ignore
  bolt: (p) =>
    p.group(
      p.one('cyl', '#fffbe6', [0, 6, 0], [0.5, 12, 0.5], [0, 0, 0], { glow: 3 }),
      p.one('box', '#fde047', [0.4, 4, 0], [0.2, 4, 0.2], [0, 0, 0.4], { glow: 3 }),
      p.one('box', '#fde047', [-0.4, 7, 0], [0.2, 4, 0.2], [0, 0, -0.4], { glow: 3 }),
      p.one('ring', '#fff7cc', [0, 0.2, 0], [3.8, 3.8, 1], [PI / 2, 0, 0], { glow: 3 }),
    ), // prettier-ignore
  wind: (p) =>
    p.group(
      ...[0, 1, 2, 3, 4, 5].map((i) => p.one('ring', i % 2 ? '#cbd5e1' : '#94a3b8', [Math.sin(i * 1.3) * 0.16, 0.25 + i * 0.5, Math.cos(i * 1.3) * 0.16], [0.7 + i * 0.36, 0.7 + i * 0.36, 1.6], [PI / 2, 0, 0], { glow: 0.5 })),
    ), // prettier-ignore
};
