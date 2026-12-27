/** Models for the sports games (docs/games-sports.md), made in code. */
import type { THREE } from './kit.js';
import type { Parts } from './parts.js';
import { BALLS, SHIRTS, SKINS } from '../worlds/sports-look.js';

const PI = Math.PI;
type Make = (p: Parts) => THREE.Object3D;
const ball = (n: number): Make => (p) => {
  const color = BALLS[n]!;
  if (!n) return p.group(p.one('ball', '#fbfdff', [0, 0, 0], 0.5));
  return p.group(
    p.one('ball', n > 8 ? '#fbfdff' : color, [0, 0, 0], 0.5),
    ...(n > 8 ? [p.one('cyl', color, [0, 0, 0], [0.506, 0.24, 0.506], [0, 0, PI / 2])] : []),
    p.one('ball', '#fbfdff', [0, 0.13, 0], [0.3, 0.26, 0.3]),
    p.one('ball', '#fbfdff', [0, -0.13, 0], [0.3, 0.26, 0.3]),
    p.one('ball', '#111827', [0, 0.2, 0], [0.12, 0.115, 0.12]),
    p.one('ball', '#111827', [0, -0.2, 0], [0.12, 0.115, 0.12]),
  );
}; // prettier-ignore
const disc = (color: string, ring: string, r = 0.25): Make => (p) =>
  p.group(
    p.one('cyl', color, [0, 0.07, 0], [r * 2, 0.14, r * 2]),
    p.one('ring', ring, [0, 0.145, 0], [r * 1.5, r * 1.5, 0.25], [PI / 2, 0, 0]),
    p.one('cyl', ring, [0, 0.15, 0], [r * 0.5, 0.02, r * 0.5]),
  ); // prettier-ignore
const flatBox = (color: string): Make => (p) => p.group(p.one('box', color, [0, 0, 0], 1)); // prettier-ignore
const racket = (p: Parts, x: number, blade: string) => [
  p.one('cyl', '#b7791f', [x, -0.1, 0], [0.07, 0.34, 0.07]),
  p.one('cyl', blade, [x, 0.22, 0], [0.44, 0.05, 0.48], [PI / 2, 0, 0]),
  p.one('cyl', '#111827', [x, 0.22, 0.035], [0.4, 0.03, 0.44], [PI / 2, 0, 0]),
];
const robot = (body: string): Make => (p) =>
  p.group(
    p.one('box', body, [0, 0.85, 0], [0.72, 0.72, 0.46]),
    p.one('box', '#e2e8f0', [0, 1.5, 0], [0.62, 0.46, 0.46]),
    p.one('box', '#0f172a', [0, 1.52, 0.22], [0.5, 0.26, 0.06]),
    ...[-0.13, 0.13].map((x) => p.one('ball', '#67e8f9', [x, 1.52, 0.27], 0.1, [0, 0, 0], { glow: 2 })),
    p.one('cyl', '#94a3b8', [0, 1.82, 0], [0.05, 0.2, 0.05]),
    p.one('ball', '#f43f5e', [0, 1.94, 0], 0.12, [0, 0, 0], { glow: 1.5 }),
    ...[-0.2, 0.2].map((x) => p.one('cyl', '#475569', [x, 0.24, 0], [0.2, 0.5, 0.2])),
    ...[-0.46, 0.46].map((x) => p.one('cyl', '#94a3b8', [x, 0.86, 0.06], [0.15, 0.6, 0.15], [0.3, 0, 0])),
  ); // prettier-ignore
const target: Make = (p) =>
  p.group(
    p.one('box', '#7c4a21', [0, 0, -0.12], [2.9, 2.9, 0.1]),
    ...(['#ffffff', '#38bdf8', '#22c55e', '#f59e0b', '#ef4444'] as const).map((c, i) => p.one('cyl', c, [0, 0, -0.05 + i * 0.012], [2.5 * (1 - i * 0.2), 0.03, 2.5 * (1 - i * 0.2)], [PI / 2, 0, 0])),
    ...[-1.1, 1.1].map((x) => p.one('box', '#5b3716', [x, -1.6, -0.25], [0.16, 1.6, 0.16], [0.12, 0, 0])),
  ); // prettier-ignore

export const SPORT_MODELS: Record<string, Make> = {
  ...Object.fromEntries(Array.from({ length: 16 }, (_, n) => [`ball-${n}`, ball(n)])),
  'pool-table': (p) =>
    p.group(
      p.one('box', '#0f7a52', [0, -0.15, 0], [22.2, 0.3, 11.2]),
      p.one('box', '#12895d', [0, 0.004, 0], [22, 0.01, 11]),
      ...[-1, 1].flatMap((k) => [
        ...[-5.55, 5.55].map((x) => p.one('box', '#0a5c3d', [x, 0.14, k * 5.62], [9.9, 0.3, 0.26])),
        p.one('box', '#0a5c3d', [k * 11.12, 0.14, 0], [0.26, 0.3, 9.9]),
        p.one('box', '#6b3a1a', [0, 0.1, k * 6.15], [24.3, 0.6, 0.85]),
        p.one('box', '#6b3a1a', [k * 11.72, 0.1, 0], [0.85, 0.6, 13.1]),
        ...[-8.2, -5.5, -2.7, 2.7, 5.5, 8.2].map((x) => p.one('ball', '#fde68a', [x, 0.4, k * 6.15], [0.14, 0.05, 0.14])),
      ]),
      ...[-1, 1].flatMap((k) => [[-11.15, 5.65], [0, 5.85], [11.15, 5.65]].map(([x, z]) => p.one('cyl', '#0a0a0a', [x!, 0.2, k * z!], [1.12, 0.45, 1.12]))),
    ),
  'carrom-table': (p) =>
    p.group(
      p.one('box', '#e8c48a', [0, -0.15, 0], [11.4, 0.3, 11.4]),
      ...[-1, 1].flatMap((k) => [
        p.one('box', '#4a2511', [0, 0.12, k * 6], [13, 0.55, 0.95]),
        p.one('box', '#4a2511', [k * 6, 0.12, 0], [0.95, 0.55, 13]),
        ...[3.45, 4.05].flatMap((z) => [p.one('box', '#7c2d12', [0, 0.006, k * z], [7, 0.012, 0.05]), p.one('box', '#7c2d12', [k * z, 0.006, 0], [0.05, 0.012, 7])]),
        ...[-3.5, 3.5].flatMap((x) => [p.one('cyl', '#b91c1c', [x, 0.008, k * 3.75], [0.56, 0.012, 0.56]), p.one('cyl', '#b91c1c', [k * 3.75, 0.008, x], [0.56, 0.012, 0.56])]),
        ...[-5.2, 5.2].map((x) => p.one('cyl', '#1c1917', [x, 0.01, k * 5.2], [0.94, 0.03, 0.94])),
      ]),
      p.one('ring', '#7c2d12', [0, 0.008, 0], [3.3, 3.3, 0.08], [PI / 2, 0, 0]),
      p.one('ring', '#b91c1c', [0, 0.008, 0], [1.1, 1.1, 0.08], [PI / 2, 0, 0]),
    ),
  'piece-you': disc('#f5e9d0', '#c8a86b'),
  'piece-them': disc('#262626', '#737373'),
  queen: disc('#dc2626', '#fecaca'),
  striker: disc('#2563eb', '#dbeafe', 0.33),
  cue: (p) => p.group(p.one('cyl', '#e7c08a', [0, 0, 4.1], [0.13, 7.4, 0.13], [PI / 2, 0, 0]), p.one('cyl', '#3f1d0b', [0, 0, 7], [0.19, 2.4, 0.19], [PI / 2, 0, 0]), p.one('cyl', '#38bdf8', [0, 0, 0.36], [0.12, 0.12, 0.12], [PI / 2, 0, 0])),
  dot: (p) => p.group(p.one('ball', '#ffffff', [0, 0, 0], 0.13, [0, 0, 0], { glow: 1.2 })),
  'dot-own': (p) => p.group(p.one('ball', '#fde047', [0, 0, 0], 0.13, [0, 0, 0], { glow: 1.2 })),
  ghost: (p) => p.group(p.one('ring', '#ffffff', [0, 0.02, 0], [0.56, 0.56, 0.5], [PI / 2, 0, 0], { glow: 1.2 })),
  glow: (p) => p.group(p.one('ring', '#fde047', [0, 0.02, 0], [0.8, 0.8, 0.4], [PI / 2, 0, 0], { glow: 1.2 })),
  // Mini golf
  lawn: flatBox('#2f9e58'),
  green: flatBox('#4cc27a'),
  sand: flatBox('#f1d79a'),
  water: flatBox('#38bdf8'),
  slope: flatBox('#3aa86a'),
  arrow: (p) => p.group(p.one('box', '#d9f99d', [0, 0, 0], [0.7, 0.02, 0.12]), p.one('box', '#d9f99d', [0.27, 0, 0.12], [0.4, 0.02, 0.12], [0, 0.8, 0]), p.one('box', '#d9f99d', [0.27, 0, -0.12], [0.4, 0.02, 0.12], [0, -0.8, 0])),
  fence: flatBox('#b7791f'),
  block: flatBox('#ef4444'),
  hole: (p) => p.group(p.one('cyl', '#0b1210', [0, 0.02, 0], [0.84, 0.02, 0.84]), p.one('ring', '#f8fafc', [0, 0.03, 0], [1, 1, 0.3], [PI / 2, 0, 0])),
  flag: (p) => p.group(p.one('cyl', '#f8fafc', [0, 1.4, 0], [0.07, 2.8, 0.07]), p.one('box', '#ef4444', [0.48, 2.45, 0], [0.9, 0.55, 0.04])),
  golfball: (p) => p.group(p.one('ball', '#ffffff', [0, 0, 0], 0.42)),
  pine: (p) => p.group(p.one('cyl', '#6b4526', [0, 0.5, 0], [0.3, 1, 0.3]), ...[0, 1, 2].map((i) => p.one('cone', ['#1f6b45', '#26784d', '#2f8757'][i]!, [0, 1.4 + i * 0.8, 0], [2 - i * 0.5, 1.3, 2 - i * 0.5]))),
  // Bowling
  lane: (p) =>
    p.group(
      ...Array.from({ length: 10 }, (_, i) => p.one('box', i % 2 ? '#e0a96b' : '#d79c5b', [-0.99 + i * 0.22, -0.06, -9], [0.216, 0.12, 24])),
      ...[-1, 1].flatMap((k) => [p.one('box', '#3f3f46', [k * 1.36, -0.16, -9], [0.48, 0.12, 24]), p.one('box', '#7c2d12', [k * 1.8, 0, -9], [0.4, 0.26, 24]), p.one('box', '#1e1b4b', [k * 4.6, -0.1, -9], [5.2, 0.12, 24])]),
      p.one('box', '#b91c1c', [0, 0.004, 0], [2.2, 0.01, 0.06]),
      ...[-0.72, -0.36, 0, 0.36, 0.72].map((x) => p.one('cone', '#7c2d12', [x, 0.004, -5 - (0.72 - Math.abs(x)) * 1.4], [0.12, 0.3, 0.01], [-PI / 2, 0, 0])),
      p.one('box', '#111827', [0, 1.1, -21.3], [3.8, 2.6, 0.2]),
      p.one('box', '#4f46e5', [0, 2.45, -17.2], [9.8, 1.3, 0.3]),
      p.one('star', '#fde047', [0, 2.45, -17], 0.9, [0, 0, 0], { glow: 1.5 }),
      ...[-3, -1.6, 1.6, 3].map((x) => p.one('ball', '#f472b6', [x, 2.45, -17], 0.4, [0, 0, 0], { glow: 1.2 })),
    ),
  bumper: (p) => p.group(p.one('cyl', '#22d3ee', [0, 0.14, -8.5], [0.16, 19, 0.16], [PI / 2, 0, 0], { glow: 0.7 })),
  pin: (p) =>
    p.group(
      p.one('ball', '#fdfdfd', [0, 0.17, 0], [0.24, 0.36, 0.24]),
      p.one('cyl', '#fdfdfd', [0, 0.36, 0], [0.11, 0.22, 0.11]),
      p.one('cyl', '#dc2626', [0, 0.38, 0], [0.125, 0.04, 0.125]),
      p.one('ball', '#fdfdfd', [0, 0.5, 0], [0.15, 0.18, 0.15]),
    ),
  bowl: (p) => p.group(p.one('ball', '#7c3aed', [0, 0, 0], 0.4), ...[[0, 0.17, 0.09], [-0.05, 0.19, 0.02], [0.05, 0.19, 0.02]].map(([x, y, z]) => p.one('ball', '#0f172a', [x!, y!, z!], 0.05))),
  // Hoop Hero
  court: (p) =>
    p.group(
      ...Array.from({ length: 16 }, (_, i) => p.one('box', i % 2 ? '#d99a5b' : '#d08f4e', [-7.5 + i, -0.06, -2], [0.98, 0.12, 18])),
      p.one('box', '#1d4ed8', [0, 0.002, -5.9], [4.2, 0.01, 4.8]),
      p.one('ring', '#ffffff', [0, 0.01, -3.5], [4.2, 4.2, 0.1], [PI / 2, 0, 0]),
      p.one('ring', '#ffffff', [0, 0.008, -6.4], [14.6, 14.6, 0.1], [PI / 2, 0, 0]),
      p.one('box', '#334155', [0, 2.5, -11.4], [18, 5.4, 0.3]),
      ...Array.from({ length: 48 }, (_, i) => {
        const [x, y] = [(i % 16) * 1.02 - 7.9 + Math.floor(i / 16) * 0.4, 0.9 + Math.floor(i / 16) * 1.15];
        return [p.one('box', SHIRTS[(i * 7) % 5]!, [x, y - 0.35, -11.1], [0.6, 0.62, 0.3]), p.one('ball', SKINS[(i * 5) % 4]!, [x, y + 0.14, -11.05], 0.38)];
      }).flat(),    ),
  hoop: (p) =>
    p.group(
      p.one('box', '#f8fafc', [0, 3.55, -0.6], [2, 1.3, 0.06]),
      p.one('box', '#ef4444', [0, 3.42, -0.56], [0.72, 0.5, 0.02]),
      p.one('box', '#f8fafc', [0, 3.42, -0.55], [0.6, 0.38, 0.02]),
      p.one('ring', '#f97316', [0, 3.05, 0], [1, 1, 0.7], [PI / 2, 0, 0], { glow: 0.6 }),
      ...Array.from({ length: 10 }, (_, i) => p.one('cyl', '#f1f5f9', [Math.cos((i / 10) * 2 * PI) * 0.35, 2.82, Math.sin((i / 10) * 2 * PI) * 0.35], [0.025, 0.46, 0.025], [Math.sin((i / 10) * 2 * PI) * 0.35, 0, -Math.cos((i / 10) * 2 * PI) * 0.35])),
      p.one('cyl', '#475569', [0, 1.9, -1.5], [0.2, 3.8, 0.2]),
      p.one('box', '#475569', [0, 3.5, -1.05], [0.16, 0.16, 0.9]),
    ),
  basketball: (p) => p.group(p.one('ball', '#ea7a2a', [0, 0, 0], 0.48), ...[[0, 0, 0], [PI / 2, 0, 0], [0, PI / 2, 0]].map((r) => p.one('ring', '#3f1d0b', [0, 0, 0], [0.55, 0.55, 0.12], r as [number, number, number]))),
  // Bean Bag Bullseye
  meadow: (p) => p.group(p.one('box', '#59b05f', [0, -0.06, -8], [60, 0.1, 50]), ...[2, 5, 8, 11].map((z) => p.one('box', '#6cc072', [0, -0.005, -z], [60, 0.02, 1.4]))),
  target,
  bag: (p) => p.group(p.one('ball', '#7c3aed', [0, 0, 0], [0.3, 0.2, 0.3]), p.one('ball', '#fde047', [0, 0.07, 0], [0.12, 0.08, 0.12])),
  windsock: (p) => p.group(p.one('cyl', '#e2e8f0', [0, 1.3, 0], [0.07, 2.6, 0.07]), ...[0, 1, 2, 3].map((i) => p.one('cyl', i % 2 ? '#ffffff' : '#ef4444', [0.2 + i * 0.26, 2.45, 0], [0.34 - i * 0.05, 0.26, 0.34 - i * 0.05], [0, 0, PI / 2]))),
  // Table tennis and badminton
  'tt-table': (p) =>
    p.group(
      p.one('box', '#1d4ed8', [0, -0.05, 0], [3.05, 0.1, 5.48]),
      p.one('box', '#ffffff', [0, 0.003, 0], [0.03, 0.01, 5.48]),
      ...[-1, 1].flatMap((k) => [p.one('box', '#ffffff', [k * 1.5, 0.003, 0], [0.05, 0.01, 5.48]), p.one('box', '#ffffff', [0, 0.003, k * 2.71], [3.05, 0.01, 0.05]), ...[-2, 2].map((z) => p.one('box', '#334155', [k * 1.2, -0.65, z], [0.12, 1.2, 0.12])), p.one('box', '#0f172a', [k * 1.62, 0.13, 0], [0.05, 0.34, 0.05])]),
      p.one('box', '#e2e8f0', [0, 0.27, 0], [3.2, 0.04, 0.03]),
      ...Array.from({ length: 17 }, (_, i) => p.one('box', '#cbd5e1', [-1.6 + i * 0.2, 0.13, 0], [0.012, 0.26, 0.012])),
      ...[0.06, 0.13, 0.2].map((y) => p.one('box', '#cbd5e1', [0, y, 0], [3.2, 0.012, 0.012])),
      p.one('box', '#7c2d12', [0, -1.32, 0], [14, 0.1, 16]),
    ),
  paddle: (p) => p.group(...racket(p, 0, '#dc2626')),
  'paddle-them': (p) => p.group(...racket(p, 0, '#2563eb')),
  robot: robot('#4f46e5'),
  pingball: (p) => p.group(p.one('ball', '#fff7ed', [0, 0, 0], 0.13, [0, 0, 0], { glow: 0.7 })),
  'bad-court': (p) =>
    p.group(
      p.one('box', '#14532d', [0, -0.06, 0], [14, 0.1, 20]),
      p.one('box', '#15803d', [0, 0, 0], [5.4, 0.02, 12.2]),
      ...[-1, 1].flatMap((k) => [p.one('box', '#ffffff', [k * 2.6, 0.012, 0], [0.07, 0.02, 12.1]), p.one('box', '#ffffff', [0, 0.012, k * 6], [5.3, 0.02, 0.07]), p.one('box', '#ffffff', [0, 0.012, k * 2], [5.3, 0.02, 0.07]), p.one('box', '#ffffff', [0, 0.012, k * 4], [0.07, 0.02, 4]), p.one('cyl', '#e2e8f0', [k * 2.8, 0.8, 0], [0.09, 1.6, 0.09])]),
      p.one('box', '#ffffff', [0, 1.53, 0], [5.6, 0.07, 0.04]),
      ...Array.from({ length: 24 }, (_, i) => p.one('box', '#d6d3d1', [-2.7 + i * 0.235, 1.15, 0], [0.014, 0.74, 0.014])),
      ...[0.8, 0.95, 1.1, 1.25, 1.4].map((y) => p.one('box', '#d6d3d1', [0, y, 0], [5.6, 0.014, 0.014])),
    ),
  racket: (p) => p.group(p.one('cyl', '#0f172a', [0, 0.25, 0], [0.05, 0.6, 0.05]), p.one('ring', '#f43f5e', [0, 0.76, 0], [0.56, 0.66, 0.4]), p.one('box', '#e2e8f0', [0, 0.76, 0], [0.4, 0.012, 0.01]), p.one('box', '#e2e8f0', [0, 0.76, 0], [0.012, 0.5, 0.01])),
  shuttle: (p) => p.group(p.one('ball', '#f8fafc', [0, -0.08, 0], 0.13, [0, 0, 0], { glow: 0.6 }), p.one('cone', '#ffffff', [0, 0.06, 0], [0.24, 0.28, 0.24], [PI, 0, 0], { glow: 0.6 })),
  spot: (p) => p.group(p.one('ring', '#fde047', [0, 0.02, 0], [0.7, 0.7, 0.4], [PI / 2, 0, 0], { glow: 1 })),
  'spot-hot': (p) => p.group(p.one('ring', '#f97316', [0, 0.02, 0], [0.7, 0.7, 0.6], [PI / 2, 0, 0], { glow: 1.6 })),
}; // prettier-ignore
