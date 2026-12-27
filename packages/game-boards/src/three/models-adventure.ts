/** Models for Coin Quest, Sky Glider, Treasure Dive and Hop Home (src/worlds/adventure.ts). */
import type { THREE } from './kit.js';
import type { Parts } from './parts.js';

const PI = Math.PI;
type Make = (p: Parts) => THREE.Object3D;

// Coin Quest: a top a tile wide, soil that stretches down, planks and things growing behind.
const top =
  (color: string, edge: string): Make =>
  (p) =>
    p.group(
      p.one('box', color, [0, -0.15, 0], [1.001, 0.3, 3]),
      ...[-0.25, 0.25].map((x) => p.one('ball', color, [x, -0.28, 1.46], [0.52, 0.34, 0.16])),
      p.one('box', edge, [0, 0.005, 1.2], [1.001, 0.02, 0.35]),
    ); // prettier-ignore
const soil =
  (color: string, spot: string): Make =>
  (p) =>
    p.group(
      p.one('box', color, [0, -0.5, 0], [1.001, 1, 2.9]),
      ...([[-0.24, -0.16], [0.2, -0.36], [-0.1, -0.58], [0.27, -0.8]] as const).map(([x, y]) => p.one('box', spot, [x, y, 1.45], [0.24, 0.05, 0.04])),
    ); // prettier-ignore
const plank =
  (color: string, trim: string): Make =>
  (p) =>
    p.group(
      p.one('box', color, [0, -0.12, 0], [1, 0.24, 1.7]),
      p.one('box', trim, [0, -0.12, 0.87], [1, 0.1, 0.05]),
      ...[-0.4, 0.4].map((x) => p.one('cyl', trim, [x, -0.12, 0.88], [0.09, 0.06, 0.09], [PI / 2, 0, 0])),
    ); // prettier-ignore
const flagOf =
  (color: string): Make =>
  (p) =>
    p.group(
      p.one('cyl', '#f8fafc', [0, 0.95, 0], [0.1, 1.9, 0.1]),
      p.one('ball', '#fde047', [0, 1.95, 0], 0.2, [0, 0, 0], { glow: 0.6 }),
      p.one('box', color, [0.46, 1.55, 0], [0.86, 0.52, 0.05]),
      p.one('star', '#ffffff', [0.44, 1.55, 0.05], 0.34),
      p.one('cyl', '#64748b', [0, 0.06, 0], [0.5, 0.12, 0.5]),
    ); // prettier-ignore
const box =
  (color: string, edge: string, mark?: string): Make =>
  (p) =>
    p.group(
      p.one('box', color, [0, 0, 0], [0.94, 0.94, 0.94]),
      ...[-0.43, 0.43].flatMap((x) => [
        p.one('box', edge, [x, 0, 0.44], [0.12, 0.98, 0.12]),
        p.one('box', edge, [0, x, 0.44], [0.98, 0.12, 0.12]),
      ]),
      ...(mark ? [p.one('star', mark, [0, 0, 0.5], 0.6, [0, 0, 0], { glow: 1 })] : [
        p.one('box', edge, [0, 0, 0.47], [0.12, 1.1, 0.05], [0, 0, PI / 4]),
        p.one('box', edge, [0, 0, 0.47], [0.12, 1.1, 0.05], [0, 0, -PI / 4]),
      ]),
    ); // prettier-ignore

// Sky Glider
const post =
  (color: string, band: string): Make =>
  (p) =>
    p.group(
      p.one('cyl', color, [0, 0.5, 0], [0.94, 1, 0.94]),
      ...[0.12, 0.34, 0.56, 0.78].map((y) => p.one('cyl', band, [0, y, 0], [0.99, 0.045, 0.99])),
    ); // prettier-ignore

// Treasure Dive
const weed =
  (color: string): Make =>
  (p) =>
    p.group(
      ...[-0.22, 0, 0.2].flatMap((x, i) => [0, 1, 2].map((k) => p.one('ball', color, [x + Math.sin(k * 2 + i) * 0.06, 0.14 + k * (0.2 + i * 0.04), 0], [0.13, 0.32, 0.08], [0, 0, k % 2 ? 0.35 : -0.35]))),
    ); // prettier-ignore
const fish =
  (color: string, fin: string): Make =>
  (p) =>
    p.group(
      p.one('ball', color, [0, 0, 0], [0.7, 0.42, 0.22]),
      p.one('ball', fin, [0.02, 0, 0], [0.16, 0.44, 0.23]),
      p.one('cone', fin, [-0.42, 0, 0], [0.38, 0.32, 0.08], [0, 0, -PI / 2]),
      p.one('ball', '#0f172a', [0.22, 0.06, 0.09], 0.07),
    ); // prettier-ignore
const boat =
  (flag: string): Make =>
  (p) =>
    p.group(
      p.one('ball', '#b45309', [0, 0.35, 0], [3.3, 1.3, 1.5]),
      p.one('box', '#e0f2fe', [0, 0.82, 0], [3.36, 0.5, 1.6]),
      p.one('box', '#fef3c7', [0, 0.62, 0], [3.4, 0.14, 1.62]),
      p.one('box', '#f8fafc', [-0.55, 1.35, 0], [1.1, 0.7, 0.9]),
      p.one('box', '#38bdf8', [-0.55, 1.42, 0.46], [0.7, 0.3, 0.03]),
      p.one('box', '#dc2626', [-0.55, 1.76, 0], [1.3, 0.12, 1.1]),
      p.one('cyl', '#78350f', [0.6, 1.85, 0], [0.1, 2, 0.1]),
      p.one('box', flag, [1.05, 2.5, 0], [0.86, 0.5, 0.05]),
    ); // prettier-ignore
const vent =
  (color: string, glow: number): Make =>
  (p) =>
    p.group(
      p.one('cyl', '#475569', [0, 0.1, 0], [0.76, 0.2, 0.76]),
      p.one('ring', color, [0, 0.24, 0], [0.7, 0.7, 0.9], [PI / 2, 0, 0], glow ? { glow } : {}),
    ); // prettier-ignore
const rock =
  (a: string, b: string): Make =>
  (p) =>
    p.group(
      p.one('box', a, [0, -0.5, 0], [1.001, 1.001, 2.4]),
      p.one('rock', b, [-0.14, -0.4, 1.12], [0.72, 0.6, 0.4], [0.3, 0.5, 0.2], { flat: true }),
      p.one('rock', b, [0.26, -0.74, 1.1], [0.5, 0.5, 0.4], [1, 0.2, 0.4], { flat: true }),
    ); // prettier-ignore

// Hop Home
const strip =
  (color: string, drop = 0): Make =>
  (p) =>
    p.group(p.one('box', color, [0, -0.25 - drop, 0], [26, 0.5, 1.002]));
const flower =
  (color: string): Make =>
  (p) =>
    p.group(
      p.one('cyl', '#15803d', [0, 0.1, 0], [0.04, 0.2, 0.04]),
      ...[0, 1, 2, 3, 4].map((i) => p.one('ball', color, [Math.cos((i * PI) / 2.5) * 0.08, 0.22, Math.sin((i * PI) / 2.5) * 0.08], [0.11, 0.06, 0.11])),
      p.one('ball', '#fde047', [0, 0.24, 0], 0.08),
    ); // prettier-ignore
const log =
  (len: number): Make =>
  (p) =>
    p.group(
      p.one('cyl', '#8a5524', [0, 0, 0], [0.7, len - 0.12, 0.7], [0, 0, PI / 2]),
      ...[-1, 1].flatMap((k) => [
        p.one('cyl', '#e0b07a', [(k * (len - 0.1)) / 2, 0, 0], [0.6, 0.03, 0.6], [0, 0, PI / 2]),
        p.one('cyl', '#a86f35', [(k * (len - 0.06)) / 2, 0, 0], [0.32, 0.03, 0.32], [0, 0, PI / 2]),
        p.one('ball', '#4d9a3c', [k * len * 0.24, 0.26, 0.08], [0.7, 0.24, 0.44]),
      ]),
      ...[-0.3, 0, 0.3].map((k) => p.one('box', '#6b3f17', [k * len, 0.14, 0.32], [len * 0.2, 0.04, 0.04])),
    ); // prettier-ignore
const car =
  (len: number, color: string, roof: string): Make =>
  (p) => {
    const w = len - 0.16;
    const long = len > 1;
    return p.group(
      p.one('box', color, [0, 0.3, 0], [w, 0.32, 0.76]),
      ...(long
        ? [
            p.one('box', roof, [-0.28, 0.72, 0], [w * 0.66, 0.66, 0.74]),
            p.one('box', color, [w / 2 - 0.3, 0.6, 0], [0.5, 0.4, 0.7]),
            p.one('box', '#bae6fd', [w / 2 - 0.05, 0.64, 0], [0.05, 0.24, 0.6]),
          ]
        : [
            p.one('box', roof, [-0.05, 0.56, 0], [w * 0.55, 0.26, 0.64]),
            p.one('box', '#bae6fd', [0.02, 0.56, 0], [w * 0.56, 0.17, 0.66]),
          ]),
      ...[-1, 1].flatMap((x) =>
        [-1, 1].map((z) => p.one('cyl', '#111827', [x * (w / 2 - 0.2), 0.14, z * 0.35], [0.28, 0.14, 0.28], [PI / 2, 0, 0])),
      ),
      ...[-0.24, 0.24].flatMap((z) => [
        p.one('ball', '#fff7c2', [w / 2, 0.32, z], [0.06, 0.14, 0.16], [0, 0, 0], { glow: 1.6 }),
        p.one('box', '#ef4444', [-w / 2, 0.34, z], [0.04, 0.1, 0.16], [0, 0, 0], { glow: 1 }),
      ]),
    );
  }; // prettier-ignore
const CARS = [['#ef4444', '#fca5a5'], ['#2563eb', '#93c5fd'], ['#f59e0b', '#fef3c7'], ['#8b5cf6', '#ddd6fe']] as const; // prettier-ignore
const WATER = ['#1597dc', '#0f7fc4', '#0c66a8', '#0a4d8a', '#09386c', '#08264f'];

export const ADVENTURE_MODELS: Record<string, Make> = {
  // Coin Quest
  'cq-top-0': top('#3fbf55', '#7be07f'),
  'cq-top-1': top('#8b6cf0', '#c4b0ff'),
  'cq-top-2': top('#fb9fce', '#ffd0e8'),
  'cq-soil-0': soil('#a4692f', '#7c4a1c'),
  'cq-soil-1': soil('#443a7a', '#2e2759'),
  'cq-soil-2': soil('#f3ecfb', '#d5c6e8'),
  'cq-plank-0': plank('#d98a35', '#9a5a1b'),
  'cq-plank-1': plank('#7c5ae0', '#c4b0ff'),
  'cq-plank-2': plank('#ffffff', '#f9a8d4'),
  'cq-crate': box('#d08a3e', '#8f5420'),
  'cq-box': box('#fbbf24', '#d97706', '#fffbe0'),
  'cq-box-off': box('#94a3b8', '#64748b'),
  'cq-thorn': (p) =>
    p.group(
      ...([[-0.3, 0.5, 0.5], [0, 0.72, 0.2], [0.3, 0.55, 0.5], [-0.18, 0.6, -0.4], [0.2, 0.66, -0.5]] as const).map(([x, h, z]) => p.one('cone', '#e11d48', [x, h / 2, z], [0.32, h, 0.32])),
      p.one('box', '#881337', [0, 0.05, 0], [0.96, 0.1, 1.8]),
    ), // prettier-ignore
  'cq-deco-0': (p) =>
    p.group(
      p.one('cyl', '#8a5a2b', [0, 0.5, 0], [0.2, 1, 0.2]),
      p.one('ball', '#2f9e47', [0, 1.35, 0], [1.2, 1.1, 1]),
      p.one('ball', '#48bb5c', [-0.36, 1.15, 0.2], 0.72),
      p.one('ball', '#fb7185', [0.3, 1.4, 0.42], 0.14),
      p.one('ball', '#fb7185', [-0.1, 1.65, 0.42], 0.14),
    ), // prettier-ignore
  'cq-deco-1': (p) =>
    p.group(
      ...([[0, 1, 0.1], [-0.28, 0.62, 0.45], [0.3, 0.74, -0.35]] as const).map(([x, h, t], i) => p.one('spike', ['#a78bfa', '#67e8f9', '#f0abfc'][i]!, [x, h / 2, 0], [0.36, h, 0.36], [0, 0, t], { glow: 0.7 })),
    ), // prettier-ignore
  'cq-deco-2': (p) =>
    p.group(
      p.one('cyl', '#fdf2f8', [0, 0.65, 0], [0.12, 1.3, 0.12]),
      p.one('ball', '#f472b6', [0, 1.45, 0], [0.7, 0.7, 0.3]),
      p.one('ring', '#fff1f7', [0, 1.45, 0.1], [0.5, 0.5, 0.9]),
      p.one('ball', '#ffffff', [-0.3, 0.12, 0.1], [0.5, 0.3, 0.4]),
    ), // prettier-ignore
  'cq-far-0': (p) =>
    p.group(p.one('ball', '#74cf7c', [0, 0, 0], [9, 9, 4]), p.one('ball', '#94dd92', [3.4, -0.6, 1], [6, 6, 3])), // prettier-ignore
  'cq-far-1': (p) =>
    p.group(
      p.one('cone', '#392f77', [0, 2.6, 0], [4, 9, 4]),
      p.one('cone', '#4a3d92', [2.6, 1, 0.6], [3, 6, 3]),
      p.one('cone', '#2e2563', [-0.6, 13, 0], [3.4, 6, 3.4], [PI, 0, 0]),
    ), // prettier-ignore
  'cq-far-2': (p) =>
    p.group(
      p.one('cyl', '#fff5fa', [0, 2, 0], [2.4, 8, 2.4]),
      p.one('cone', '#f472b6', [0, 7.3, 0], [3.2, 2.8, 3.2]),
      p.one('cyl', '#fdeaf4', [2.4, 0.6, 0.4], [1.8, 5.6, 1.8]),
      p.one('cone', '#a78bfa', [2.4, 4.4, 0.4], [2.4, 2.2, 2.4]),
      ...[0, 1].map((i) => p.one('ball', '#fde68a', [i * 2.4, 4.4 - i * 2.2, 1.1 + i * 0.2], [0.5, 0.8, 0.3], [0, 0, 0], { glow: 1 })),
    ), // prettier-ignore
  'cq-lantern': (p) =>
    p.group(
      p.one('cyl', '#1e1b4b', [0, 2, 0], [0.05, 3, 0.05]),
      p.one('box', '#312e81', [0, 0.48, 0], [0.6, 0.12, 0.6]),
      p.one('ball', '#fde047', [0, 0.05, 0], [0.62, 0.8, 0.62], [0, 0, 0], { glow: 2 }),
      p.one('box', '#312e81', [0, -0.4, 0], [0.5, 0.1, 0.5]),
    ), // prettier-ignore
  'cq-flag': flagOf('#94a3b8'),
  'cq-flag-on': flagOf('#22c55e'),
  'cq-goal': (p) =>
    p.group(
      ...[-0.95, 0.95].flatMap((x) => [
        p.one('cyl', '#fbbf24', [x, 0.9, 0], [0.34, 1.8, 0.34]),
        p.one('cyl', '#b45309', [x, 0.08, 0], [0.56, 0.16, 0.56]),
      ]),
      p.one('arch', '#fbbf24', [0, 1.75, 0], [2.26, 2.26, 2]),
      p.one('cyl', '#fef9c3', [0, 1.4, -0.12], [1.7, 0.05, 1.7], [PI / 2, 0, 0], { glow: 0.8 }),
      p.one('star', '#fde047', [0, 3.15, 0], 0.95, [0, 0, 0], { glow: 1.4 }),
    ), // prettier-ignore
  boing: (p) =>
    p.group(
      p.one('ball', '#a855f7', [0, 0.38, 0], [0.8, 0.7, 0.74]),
      p.one('ball', '#d8b4fe', [0, 0.56, 0.06], [0.52, 0.3, 0.5]),
      ...[-0.16, 0.16].flatMap((x) => [
        p.one('ball', '#ffffff', [x, 0.44, 0.31], 0.22),
        p.one('ball', '#1e1b4b', [x, 0.43, 0.4], 0.11),
        p.one('ball', '#581c87', [x * 1.4, 0.05, 0.08], [0.26, 0.14, 0.36]),
        p.one('cone', '#facc15', [x * 1.1, 0.78, 0], [0.12, 0.24, 0.12], [0, 0, -x * 1.6]),
      ]),
    ), // prettier-ignore
  // Pip looks along +x.
  pip: (p) =>
    p.group(
      p.one('ball', '#f97316', [0, 0.45, 0], [0.66, 0.42, 0.42]),
      p.one('ball', '#fff7ed', [0.12, 0.38, 0], [0.42, 0.3, 0.36]),
      p.one('ball', '#f97316', [0.24, 0.78, 0], [0.54, 0.48, 0.52]),
      p.one('cone', '#fff7ed', [0.53, 0.7, 0], [0.26, 0.3, 0.26], [0, 0, -PI / 2]),
      p.one('ball', '#1f2937', [0.68, 0.72, 0], 0.1),
      ...[-0.16, 0.16].flatMap((z) => [
        p.one('cone', '#ea580c', [0.16, 1.06, z], [0.2, 0.32, 0.12]),
        p.one('cone', '#fecdd3', [0.19, 1.04, z], [0.11, 0.22, 0.08]),
        p.one('ball', '#111827', [0.47, 0.84, z * 0.95], [0.08, 0.12, 0.1]),
      ]),
      p.one('ring', '#16a34a', [0.14, 0.58, 0], [0.46, 0.46, 1.3], [PI / 2, 0.2, 0]),
      p.one('box', '#15803d', [-0.02, 0.5, 0.24], [0.12, 0.28, 0.06], [0, 0, 0.3]),
    ), // prettier-ignore
  'pip-leg': (p) =>
    p.group(p.one('cyl', '#c2410c', [0, -0.12, 0], [0.13, 0.28, 0.13]), p.one('ball', '#431407', [0.03, -0.26, 0], [0.2, 0.12, 0.15])), // prettier-ignore
  'pip-tail': (p) =>
    p.group(
      p.one('ball', '#ea580c', [-0.2, 0.12, 0], [0.52, 0.26, 0.24], [0, 0, -0.6]),
      p.one('ball', '#fff7ed', [-0.4, 0.28, 0], [0.24, 0.2, 0.18], [0, 0, -0.7]),
    ), // prettier-ignore

  // Sky Glider
  'sg-post': post('#f4f7ff', '#c3cffa'),
  'sg-post-move': post('#ffe7f3', '#f59ac6'),
  'sg-cap': (p) =>
    p.group(
      ...([[0, 0, 0.66], [-0.42, -0.12, 0.5], [0.42, -0.1, 0.52], [0, -0.1, 0.56]] as const).map(([x, y, s], i) => p.one('ball', i ? '#e6ecff' : '#ffffff', [x, y, i === 3 ? 0.45 : 0], [s * 1.3, s * 0.7, s * 1.4])),
      p.one('ring', '#818cf8', [0, 0.04, 0], [1.16, 1.16, 0.8], [PI / 2, 0, 0], { glow: 0.8 }),
    ), // prettier-ignore
  'sg-peak': (p) =>
    p.group(
      p.one('cone', '#7c8fc9', [0, 4, 0], [9, 10, 9]),
      p.one('cone', '#f8fbff', [0, 7.4, 0], [2.7, 3.1, 2.7]),
      p.one('cone', '#93a5d8', [4.2, 2.6, 1], [6.5, 7, 6.5]),
      p.one('cone', '#f8fbff', [4.2, 5, 1], [1.95, 2.2, 1.95]),
    ), // prettier-ignore
  'sg-finish': (p) =>
    p.group(
      ...Array.from({ length: 24 }, (_, i) => p.one('box', (i + Math.floor(i / 12)) % 2 ? '#ffffff' : '#0f172a', [(i % 2) * 0.4, (Math.floor(i / 2) - 5.5) * 0.9, 0], [0.4, 0.9, 0.3])),
      p.one('star', '#fde047', [0.2, 0, 0.5], 1.6, [0, 0, 0], { glow: 1.2 }),
    ), // prettier-ignore
  // A paper-white glider that flies along +x.
  'sg-glider': (p) =>
    p.group(
      p.one('ball', '#ffffff', [0.05, 0, 0], [1.05, 0.2, 0.22]),
      p.one('cone', '#f43f5e', [0.62, 0, 0], [0.18, 0.34, 0.18], [0, 0, -PI / 2]),
      p.one('ball', '#38bdf8', [0.18, 0.1, 0], [0.34, 0.18, 0.18], [0, 0, 0], { glow: 0.4 }),
      ...[-1, 1].flatMap((k) => [
        p.one('box', '#f8fafc', [0, 0.02, k * 0.5], [0.42, 0.05, 0.9], [0, k * 0.4, 0]),
        p.one('box', '#fb7185', [-0.18, 0.03, k * 0.92], [0.34, 0.06, 0.16], [0, k * 0.4, 0]),
        p.one('box', '#6366f1', [-0.46, 0.05, k * 0.17], [0.2, 0.04, 0.3], [0, k * 0.3, 0]),
      ]),
      p.one('box', '#f43f5e', [-0.46, 0.18, 0], [0.22, 0.3, 0.04], [0, 0, 0.3]),
    ), // prettier-ignore
  'sg-ribbon': (p) => p.group(p.one('box', '#f43f5e', [0, 0, 0], [0.34, 0.07, 0.12], [0, 0, 0], { glow: 0.7 })), // prettier-ignore

  // Treasure Dive
  ...Object.fromEntries(WATER.map((c, i): [string, Make] => [`td-water-${i}`, (p) => p.group(p.one('box', c, [0, 0, 0], [64, 8.02, 0.1], [0, 0, 0], { glow: 1 }))])),
  'td-sky': (p) =>
    p.group(
      p.one('box', '#a9e4fb', [0, 0, 0], [64, 20, 0.1], [0, 0, 0], { glow: 1 }),
      ...[-9, 1, 10].flatMap((x) => [p.one('ball', '#ffffff', [x, -6.4, 0.6], [3, 1, 0.5]), p.one('ball', '#ffffff', [x + 1, -6, 0.6], [1.8, 1.2, 0.5])]),
    ),
  'td-wave': (p) =>
    p.group(p.one('box', '#7dd3fc', [0, -0.04, 0], [3.02, 0.08, 7]), p.one('ball', '#f0fbff', [0, 0, 2.6], [2.4, 0.12, 0.5])),
  'td-boat': boat('#f43f5e'),
  'td-boat-on': boat('#22c55e'),
  'td-rock-0': rock('#4a5d78', '#5b7090'),
  'td-rock-1': rock('#435470', '#6a7fa0'),
  'td-sand': (p) =>
    p.group(
      rock('#4a5d78', '#5b7090')(p),
      p.one('box', '#e9b45c', [0, -0.07, 0], [1.002, 0.16, 2.46]),
      p.one('ball', '#f3cc82', [0.2, 0, 0.9], [0.6, 0.12, 0.5]),
    ),
  'td-weed-0': weed('#22c55e'),
  'td-weed-1': weed('#f472b6'),
  'td-weed-2': weed('#a78bfa'),
  'td-chest': (p) =>
    p.group(
      p.one('box', '#92400e', [0, 0.22, 0], [0.9, 0.44, 0.6]),
      p.one('cyl', '#b45309', [0, 0.46, 0], [0.6, 0.9, 0.6], [0, 0, PI / 2]),
      ...[-0.36, 0, 0.36].map((x) => p.one('cyl', '#fbbf24', [x, 0.46, 0], [0.64, 0.08, 0.64], [0, 0, PI / 2])),
      p.one('box', '#fbbf24', [0, 0.44, 0.31], [0.92, 0.07, 0.04]),
      p.one('box', '#fff3a8', [0, 0.38, 0.33], [0.2, 0.22, 0.06], [0, 0, 0], { glow: 1.2 }),
      ...([[-0.26, 0.8], [0.24, 0.84], [0, 0.92]] as const).map(([x, y]) => p.one('ball', '#fde047', [x, y, 0.1], 0.13, [0, 0, 0], { glow: 1.6 })),
    ),
  'td-vent': vent('#38bdf8', 1.4),
  'td-vent-off': vent('#64748b', 0),
  'td-bubble': (p) => p.group(p.one('ball', '#d8f3ff', [0, 0, 0], 0.16, [0, 0, 0], { glow: 1 })),
  'td-jelly': (p) =>
    p.group(
      p.one('dome', '#e879f9', [0, 0, 0], [0.92, 0.9, 0.92], [0, 0, 0], { glow: 0.4 }),
      p.one('ring', '#f5d0fe', [0, 0, 0], [1.05, 1.05, 0.8], [PI / 2, 0, 0], { glow: 0.8 }),
      ...[0, 1, 2, 3, 4, 5].flatMap((i) => [0, 1, 2].map((k) => p.one('ball', '#f0abfc', [Math.cos((i * PI) / 3) * 0.28 + Math.sin(k * 2 + i) * 0.05, -0.12 - k * 0.2, Math.sin((i * PI) / 3) * 0.28], [0.08, 0.24, 0.08], [0, 0, 0], { glow: 0.5 }))),
      ...[-0.15, 0.15].map((x) => p.one('ball', '#3b0764', [x, 0.16, 0.42], [0.1, 0.14, 0.08])),
    ),
  'td-fish-0': fish('#fb923c', '#fff7ed'),
  'td-fish-1': fish('#facc15', '#2563eb'),
  'td-fish-2': fish('#5eead4', '#0f766e'),
  // The diver swims along +x.
  'td-diver': (p) =>
    p.group(
      p.one('ball', '#1f2a44', [-0.05, 0, 0], [0.8, 0.36, 0.4]),
      p.one('box', '#22d3ee', [-0.02, 0, 0], [0.12, 0.38, 0.42]),
      p.one('ball', '#e5ae86', [0.42, 0.06, 0], 0.36),
      p.one('ball', '#1f2a44', [0.36, 0.13, 0], [0.38, 0.32, 0.38]),
      p.one('box', '#7dd3fc', [0.55, 0.1, 0], [0.12, 0.16, 0.3], [0, 0, 0], { glow: 0.7 }),
      ...[-0.1, 0.1].map((z) => p.one('cyl', '#f59e0b', [-0.08, 0.26, z], [0.19, 0.5, 0.19], [0, 0, PI / 2])),
      ...[-1, 1].map((k) => p.one('ball', '#1f2a44', [0.2, -0.16, k * 0.2], [0.42, 0.12, 0.12], [0, 0, 0.5])),
    ),
  'td-fin': (p) =>
    p.group(p.one('ball', '#1f2a44', [-0.18, 0, 0], [0.42, 0.13, 0.13]), p.one('box', '#facc15', [-0.5, 0, 0], [0.34, 0.05, 0.2])),

  // Hop Home
  'hh-lawn': (p) => p.group(p.one('box', '#6cbf5b', [0, 0, 0], [80, 0.1, 60])),
  'hh-grass-0': strip('#55b84f'),
  'hh-grass-1': strip('#66c95c'),
  'hh-road': strip('#3b4557', 0.02),
  'hh-river': strip('#1c93d8', 0.18),
  'hh-dash': (p) => p.group(p.one('box', '#fde68a', [0, -0.02, 0], [0.8, 0.02, 0.07])),
  'hh-ripple': (p) => p.group(p.one('ball', '#a5e3fb', [0, 0, 0], [0.9, 0.05, 0.1])),
  'hh-flower-0': flower('#f472b6'),
  'hh-flower-1': flower('#ffffff'),
  'hh-flower-2': flower('#a78bfa'),
  'hh-hedge': (p) =>
    p.group(
      p.one('ball', '#1f8a3b', [0, 0.4, 0], [1.05, 0.95, 0.95]),
      p.one('ball', '#2ea44c', [-0.2, 0.62, 0.2], 0.56),
      p.one('ball', '#2ea44c', [0.26, 0.52, 0.24], 0.5),
    ),
  'hh-tree': (p) =>
    p.group(
      p.one('cyl', '#8a5a2b', [0, 0.6, 0], [0.3, 1.2, 0.3]),
      p.one('ball', '#2f9e47', [0, 1.8, 0], [1.9, 1.7, 1.9]),
      p.one('ball', '#48bb5c', [0.4, 2.2, 0.4], 1.1),
    ),
  'hh-pine': (p) =>
    p.group(
      p.one('cyl', '#7a4a22', [0, 0.4, 0], [0.26, 0.8, 0.26]),
      ...[0, 1, 2].map((i) => p.one('cone', ['#1f7a3f', '#268c49', '#33a157'][i]!, [0, 1.1 + i * 0.7, 0], [1.8 - i * 0.42, 1.2, 1.8 - i * 0.42])),
    ),
  'hh-house': (p) =>
    p.group(
      p.one('box', '#fdf0cf', [0, 0.4, 0], [0.9, 0.8, 0.7]),
      p.one('spike', '#dc2626', [0, 1.08, 0], [1.36, 0.62, 1.2], [0, PI / 8, 0]),
      p.one('box', '#7c4a21', [0, 0.28, 0.36], [0.4, 0.56, 0.04]),
      p.one('ball', '#fde047', [0.12, 0.28, 0.39], 0.07, [0, 0, 0], { glow: 1 }),
    ),
  'hh-arrow': (p) => p.group(p.one('cone', '#fde047', [0, 0, 0], [0.4, 0.42, 0.4], [PI, 0, 0], { glow: 1.6 })),
  'hh-log-3': log(3),
  'hh-log-4': log(4),
  ...Object.fromEntries([1, 2].flatMap((n) => CARS.map(([a, b], i): [string, Make] => [`hh-car-${n}-${i}`, car(n, a, b)]))),
  // The frog looks away from you (-z).
  'hh-frog': (p) =>
    p.group(
      p.one('ball', '#2fbf55', [0, 0.25, 0.04], [0.56, 0.42, 0.62]),
      p.one('ball', '#a7f3b4', [0, 0.18, -0.06], [0.42, 0.3, 0.5]),
      p.one('ball', '#27a84a', [0, 0.45, 0.1], [0.2, 0.06, 0.34]),
      ...[-1, 1].flatMap((k) => [
        p.one('ball', '#2fbf55', [k * 0.16, 0.48, -0.16], 0.22),
        p.one('ball', '#ffffff', [k * 0.17, 0.51, -0.21], 0.16),
        p.one('ball', '#0f172a', [k * 0.17, 0.52, -0.28], 0.08),
        p.one('ball', '#1f9a42', [k * 0.28, 0.13, 0.2], [0.2, 0.2, 0.42], [0, k * 0.4, 0]),
        p.one('ball', '#1f9a42', [k * 0.26, 0.06, -0.24], [0.16, 0.1, 0.22]),
      ]),
    ),
}; // prettier-ignore
