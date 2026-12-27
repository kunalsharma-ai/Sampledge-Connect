/** Solids for the 3D table, made in code. Each stands on y = 0 and fits one square (1 × 1). */
import { THREE } from './kit.js';
import type { Parts } from './parts.js';

const PI = Math.PI;
type Make = (p: Parts) => THREE.Object3D;
/** White parts take the colour of the piece; the others keep their own. */
const W = '#ffffff';

export const SOLIDS_3D: Record<string, Make> = {
  pearl: (p) => p.group(p.one('ball', W, [0, 0.36, 0], 0.72, [0, 0, 0], { rough: 0.2 })),
  octa: (p) =>
    p.group(
      p.one('crown', W, [0, 0.54, 0], [0.8, 0.2, 0.8]),
      p.one('spike', W, [0, 0.23, 0], [0.8, 0.44, 0.8], [PI, 0, 0]),
    ),
  star: (p) => p.group(p.one('star', W, [0, 0.42, 0], [0.86, 0.86, 1.3], [-0.6, 0, 0])),
  heart: (p) => p.group(p.one('heart', W, [0, 0.38, 0], [0.8, 0.8, 1.3], [-0.6, 0, 0])),
  cut: (p) =>
    p.group(
      p.one('box', W, [0, 0.26, 0], [0.62, 0.34, 0.62]),
      p.one('box', W, [0, 0.46, 0], [0.46, 0.16, 0.46]),
    ),
  plus: (p) =>
    p.group(
      p.one('box', W, [0, 0.26, 0], [0.74, 0.34, 0.27]),
      p.one('box', W, [0, 0.26, 0], [0.27, 0.35, 0.74]),
    ),
  pyramid: (p) => p.group(p.one('cone', W, [0, 0.36, 0], [0.8, 0.62, 0.8], [0, 0, 0])),
  counter: (p) =>
    p.group(
      p.one('cyl', W, [0, 0.08, 0], [0.82, 0.16, 0.82]),
      p.one('ring', W, [0, 0.16, 0], [0.78, 0.78, 0.7], [PI / 2, 0, 0]),
    ),
  hole: (p) => p.group(p.one('cyl', '#0b1f4f', [0, 0.004, 0], [0.8, 0.01, 0.8])),
  king: (p) =>
    p.group(
      p.one('cyl', W, [0, 0.08, 0], [0.82, 0.16, 0.82]),
      p.one('cyl', W, [0, 0.24, 0], [0.82, 0.16, 0.82]),
      p.one('cyl', '#fde047', [0, 0.36, 0], [0.42, 0.1, 0.42]),
      ...[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * PI * 2;
        return p.one('cone', '#fde047', [Math.cos(a) * 0.17, 0.48, Math.sin(a) * 0.17], [0.11, 0.18, 0.11]); // prettier-ignore
      }),
    ),
  cross: (p) =>
    p.group(
      p.one('box', W, [0, 0.13, 0], [0.86, 0.22, 0.2], [0, PI / 4, 0]),
      p.one('box', W, [0, 0.13, 0], [0.86, 0.221, 0.2], [0, -PI / 4, 0]),
    ),
  hoop: (p) => p.group(p.one('ring', W, [0, 0.13, 0], [0.82, 0.82, 1.5], [PI / 2, 0, 0])),
  bulb: (p) =>
    p.group(
      p.one('cyl', '#9aa4bd', [0, 0.08, 0], [0.34, 0.16, 0.34]),
      p.one('cyl', '#717c98', [0, 0.18, 0], [0.38, 0.06, 0.38]),
      p.one('ball', W, [0, 0.46, 0], [0.62, 0.66, 0.62]),
    ),
  bomb: (p) =>
    p.group(
      p.one('ball', '#232a38', [0, 0.32, 0], 0.62, [0, 0, 0], { rough: 0.25 }),
      p.one('cyl', '#475569', [0.14, 0.6, 0], [0.18, 0.14, 0.18], [0, 0, -0.4]),
      p.one('cyl', '#d6b98a', [0.24, 0.72, 0], [0.05, 0.2, 0.05], [0, 0, -0.6]),
      p.one('low', '#ffb020', [0.32, 0.82, 0], 0.16),
      p.one('ball', '#5d6980', [-0.13, 0.46, 0.2], 0.12),
    ),
  blast: (p) =>
    p.group(
      ...Array.from({ length: 9 }, (_, i) => {
        const a = (i / 9) * PI * 2;
        return p.one('cone', i % 2 ? '#fb923c' : '#facc15', [Math.cos(a) * 0.26, 0.3, Math.sin(a) * 0.26], [0.2, 0.56, 0.2], [Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9]); // prettier-ignore
      }),
      p.one('ball', '#ef4444', [0, 0.26, 0], 0.4),
    ),
  flag: (p) =>
    p.group(
      p.one('cyl', '#6b4a2b', [0, 0.05, 0], [0.36, 0.1, 0.36]),
      p.one('cyl', '#f1f5f9', [-0.12, 0.44, 0], [0.06, 0.84, 0.06]),
      p.one('box', W, [0.1, 0.7, 0], [0.42, 0.28, 0.05], [0, 0.15, 0]),
    ),
  pawn: (p) =>
    p.group(
      p.one('cyl', W, [0, 0.06, 0], [0.56, 0.12, 0.56]),
      p.one('cone', W, [0, 0.34, 0], [0.46, 0.5, 0.46]),
      p.one('ball', W, [0, 0.64, 0], 0.32),
    ),
  door: (p) =>
    p.group(
      p.one('box', '#78350f', [0, 0.44, 0], [0.66, 0.88, 0.14]),
      p.one('box', '#f59e0b', [0, 0.42, 0.05], [0.5, 0.76, 0.1]),
      p.one('ball', '#fef3c7', [0.16, 0.4, 0.12], 0.09),
    ),
  wormhead: (p) =>
    p.group(
      p.one('ball', '#22d3ee', [0, 0.4, 0], 0.96),
      p.one('ball', '#ffffff', [-0.2, 0.68, 0.2], 0.26),
      p.one('ball', '#ffffff', [0.2, 0.68, 0.2], 0.26),
      p.one('ball', '#0f172a', [-0.2, 0.74, 0.29], 0.13),
      p.one('ball', '#0f172a', [0.2, 0.74, 0.29], 0.13),
    ),
  balloon: (p) =>
    p.group(
      p.one('ball', W, [0, 0.72, 0], [0.62, 0.74, 0.62]),
      p.one('cone', W, [0, 0.35, 0], [0.12, 0.1, 0.12]),
      p.one('cyl', '#f8fafc', [0, 0.16, 0], [0.02, 0.34, 0.02]),
    ),
  hull: (p) =>
    p.group(
      p.one('box', W, [0, 0.14, 0], [1, 0.26, 0.56]),
      p.one('box', '#cbd5e1', [0, 0.32, 0], [0.5, 0.16, 0.34]),
      p.one('cyl', '#475569', [0, 0.46, 0], [0.14, 0.18, 0.14]),
    ),
  dome: (p) =>
    p.group(
      p.one('cyl', '#1e293b', [0, 0.02, 0], [0.92, 0.08, 0.92]),
      p.one('dome', W, [0, 0.04, 0], [0.84, 0.3, 0.84], [0, 0, 0], { rough: 0.3 }),
    ),
  stone: (p) => p.group(p.one('ball', W, [0, 0.1, 0], [0.26, 0.2, 0.26])),
  // ------------------------------------------------ round the board
  tree: (p) =>
    p.group(
      p.one('cyl', '#7b4d2a', [0, 0.35, 0], [0.2, 0.7, 0.2]),
      p.one('cone', '#2f8a4a', [0, 1, 0], [1.1, 1, 1.1]),
      p.one('cone', '#3aa55a', [0, 1.5, 0], [0.8, 0.8, 0.8]),
    ),
  bush: (p) =>
    p.group(
      p.one('ball', '#3f9d50', [0, 0.25, 0], [0.8, 0.6, 0.8]),
      p.one('ball', '#54b563', [0.3, 0.2, 0.15], 0.45),
      p.one('ball', '#ff8fb3', [-0.15, 0.5, 0.25], 0.13),
      p.one('ball', '#ffd166', [0.25, 0.42, 0.25], 0.13),
    ),
  pot: (p) =>
    p.group(
      p.one('cyl', '#c9643b', [0, 0.22, 0], [0.56, 0.44, 0.56]),
      p.one('cyl', '#e07a4c', [0, 0.44, 0], [0.66, 0.1, 0.66]),
      ...[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * PI * 2;
        return p.one('ball', i % 2 ? '#3f9d50' : '#57b86a', [Math.cos(a) * 0.2, 0.78, Math.sin(a) * 0.2], [0.2, 0.62, 0.12], [Math.sin(a) * 0.5, -a, -Math.cos(a) * 0.5]); // prettier-ignore
      }),
    ),
  lamp: (p) =>
    p.group(
      p.one('cyl', '#caa24a', [0, 0.05, 0], [0.5, 0.1, 0.5]),
      p.one('cyl', '#caa24a', [0, 0.6, 0], [0.07, 1.1, 0.07]),
      p.one('cone', '#fde9b0', [0, 1.25, 0], [0.9, 0.55, 0.9], [0, 0, 0], { glow: 0.7 }),
    ),
  crystal: (p) =>
    p.group(
      p.one('cone', '#8b8cff', [0, 0.5, 0], [0.4, 1, 0.4], [0, 0, 0.1], { glow: 0.6, flat: true }),
      p.one('cone', '#5eead4', [0.28, 0.3, 0.1], [0.28, 0.6, 0.28], [0, 0, -0.35], { glow: 0.6 }),
      p.one('cone', '#f0abfc', [-0.25, 0.25, 0.12], [0.24, 0.5, 0.24], [0.1, 0, 0.4], { glow: 0.6 }), // prettier-ignore
    ),
  lolly: (p) =>
    p.group(
      p.one('cyl', '#ffffff', [0, 0.4, 0], [0.08, 0.8, 0.08]),
      p.one('ball', '#ff6fae', [0, 1, 0], [0.72, 0.72, 0.36]),
      p.one('ring', '#ffffff', [0, 1, 0.14], [0.5, 0.5, 0.5]),
    ),
  buoy: (p) =>
    p.group(
      p.one('cone', '#ef4444', [0, 0.45, 0], [0.6, 0.9, 0.6]),
      p.one('cyl', '#ffffff', [0, 0.42, 0], [0.4, 0.16, 0.4]),
      p.one('ball', '#fde047', [0, 0.95, 0], 0.18, [0, 0, 0], { glow: 1 }),
    ),
  cactus: (p) =>
    p.group(
      p.one('cyl', '#3d9b58', [0, 0.55, 0], [0.32, 1.1, 0.32]),
      p.one('ball', '#3d9b58', [0, 1.1, 0], 0.32),
      p.one('cyl', '#3d9b58', [0.3, 0.6, 0], [0.18, 0.5, 0.18]),
      p.one('cyl', '#3d9b58', [-0.3, 0.75, 0], [0.18, 0.4, 0.18]),
      p.one('ball', '#ff7eb0', [0, 1.28, 0], 0.16),
    ),
};
export const PROPS: Record<string, readonly string[]> = {
  garden: ['tree', 'bush', 'tree', 'bush'],
  sea: ['buoy'],
  stars: ['crystal'],
  candy: ['lolly', 'pot'],
  lamps: ['lamp'],
  plants: ['pot'],
  desert: ['cactus'],
};

/** The friendly robot who hosts the question games. */
export function makeHost(p: Parts) {
  const body = p.group(
    p.one('ball', '#e0e7ff', [0, 0.5, 0], [0.86, 0.8, 0.7], [0, 0, 0], { rough: 0.25 }),
    p.one('ball', '#6366f1', [0, 0.52, 0.27], [0.4, 0.34, 0.2], [0, 0, 0], { rough: 0.3 }),
    p.one('heart', '#fda4af', [0, 0.53, 0.38], 0.16, [0, 0, 0], { glow: 0.8 }),
  );
  const head = p.group(
    p.one('ball', '#f1f5ff', [0, 0, 0], [1.02, 0.82, 0.84], [0, 0, 0], { rough: 0.2 }),
    p.one('ball', '#141a3c', [0, -0.01, 0.14], [0.82, 0.56, 0.62], [0, 0, 0], { rough: 0.15 }),
    p.one('cyl', '#c7d2fe', [0, 0.5, 0], [0.05, 0.24, 0.05]),
    p.one('ball', '#fbbf24', [0, 0.64, 0], 0.16, [0, 0, 0], { glow: 1 }),
    p.one('ball', '#6366f1', [-0.51, 0, 0], [0.14, 0.32, 0.32]),
    p.one('ball', '#6366f1', [0.51, 0, 0], [0.14, 0.32, 0.32]),
  );
  const eyes = [-0.17, 0.17].map((x) => p.one('ball', '#67e8f9', [x, 0.02, 0.43], [0.13, 0.17, 0.06], [0, 0, 0], { glow: 1.6 })); // prettier-ignore
  head.add(...eyes);
  head.position.y = 1.2;
  const arms = [-1, 1].map((s) => {
    const a = p.group(
      p.one('ball', '#e0e7ff', [s * 0.1, -0.2, 0], [0.16, 0.46, 0.18]),
      p.one('ball', '#6366f1', [s * 0.14, -0.42, 0], 0.2),
    );
    a.position.set(s * 0.44, 0.72, 0);
    return a;
  });
  const g = p.group(body, head, ...arms);
  return { g, head, eyes, arms };
}
