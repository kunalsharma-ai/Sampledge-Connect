/** Festive Catch in 3D: a little world for each season, with everything that falls modelled. */
import {
  FC,
  fcAt,
  fcItems,
  fcPull,
  fcTimes,
  type FcItem,
  type FestiveCatchState,
  type FestiveTheme,
} from '@sampledge/contracts';
import { Sparks, THREE, damp, lerp } from './kit.js';
import { Parts, daylight, drift, skyTexture } from './parts.js';
import { news, shaker, type SceneDef } from './scene.js';

const X = (v: number) => v / 1000 - 8;
const Y = (v: number) => (FC.floor - v) / 1000;

const LOOK: Record<
  FestiveTheme,
  { sky: string[]; ground: string; far: string; flake: string; sun: string; hemi: string; power: number; night?: boolean }
> = {
  winter: { sky: ['#1d3f8f', '#5b9bf0', '#e9f4ff'], ground: '#f4f8ff', far: '#c9dcf7', flake: '#ffffff', sun: '#fff1d6', hemi: '#cfe4ff', power: 2.2 },
  lights: { sky: ['#150f3d', '#4b1a7a', '#c2571b'], ground: '#9a5a2c', far: '#3b1a4f', flake: '#ffd257', sun: '#ffb066', hemi: '#b9a8ff', power: 2.3, night: true },
  colours: { sky: ['#4aa8ff', '#a8dcff', '#ffe3f1'], ground: '#74c043', far: '#9bd86a', flake: '#ff5fa2', sun: '#fff6df', hemi: '#e2f5ff', power: 2.5 },
  harvest: { sky: ['#ef7a3c', '#ffc56b', '#fff2c4'], ground: '#c08a2e', far: '#d9a441', flake: '#d9642a', sun: '#ffdca3', hemi: '#ffe9c9', power: 2.5 },
  newyear: { sky: ['#070b1f', '#1f1b5a', '#7a1a63'], ground: '#39426b', far: '#232a52', flake: '#7fdcff', sun: '#b9c7ff', hemi: '#a3adff', power: 2.2, night: true },
}; // prettier-ignore

/** What falls, by the look number in the rules. */
function thing(p: Parts, theme: FestiveTheme, o: FcItem): THREE.Object3D {
  const { kind, look } = o;
  if (kind === 'heart') return p.group(p.one('heart', '#ff3d63', [0, 0, 0], 0.95, [0, 0, 0], { glow: 0.35, rough: 0.3 }));
  if (kind === 'magnet')
    return p.group(
      p.one('arch', '#e11d2e', [0, 0.08, 0], [1, 1, 1.6], [0, 0, 0], { rough: 0.3, glow: 0.25 }),
      ...[-0.42, 0.42].flatMap((x) => [
        p.one('cyl', '#e11d2e', [x, -0.02, 0], [0.17, 0.24, 0.22], [0, 0, 0], { rough: 0.3, glow: 0.25 }),
        p.one('cyl', '#eef2f7', [x, -0.22, 0], [0.18, 0.18, 0.24], [0, 0, 0], { metal: 0.7, rough: 0.25 }),
      ]),
    );
  if (kind === 'slow')
    return p.group(
      p.one('cone', '#7dd3fc', [0, 0.2, 0], [0.5, 0.42, 0.5], [Math.PI, 0, 0], { clear: 0.75, glow: 0.4 }),
      p.one('cone', '#7dd3fc', [0, -0.2, 0], [0.5, 0.42, 0.5], [0, 0, 0], { clear: 0.75, glow: 0.4 }),
      p.one('cyl', '#f5b301', [0, 0.45, 0], [0.62, 0.09, 0.62], [0, 0, 0], { metal: 0.6, rough: 0.3 }),
      p.one('cyl', '#f5b301', [0, -0.45, 0], [0.62, 0.09, 0.62], [0, 0, 0], { metal: 0.6, rough: 0.3 }),
    );
  if (kind === 'double')
    return p.group(
      ...[-0.22, 0.22].map((x, i) => p.one('cyl', '#ffc81f', [x, i ? 0.12 : -0.12, i * 0.12], [0.72, 0.12, 0.72], [Math.PI / 2, 0, 0], { metal: 0.75, rough: 0.22, glow: 0.2 })),
      ...[-0.22, 0.22].map((x, i) => p.one('star', '#a85b00', [x, i ? 0.12 : -0.12, i * 0.12 + 0.05], [0.42, 0.42, 0.3])),
    );
  if (kind === 'shield')
    return p.group(
      p.one('shield', '#2f7bff', [0, 0, 0], 1, [0, 0, 0], { metal: 0.5, rough: 0.25, glow: 0.25 }),
      p.one('star', '#fff4c2', [0, 0.02, 0.1], [0.45, 0.45, 0.5], [0, 0, 0], { glow: 0.5 }),
    );
  if (kind === 'best') {
    if (theme === 'colours')
      return p.group(
        ...['#ff3b3b', '#ff9f1c', '#ffe14d', '#2ecc71', '#2d8cff', '#a855f7'].map((c, i) =>
          p.one('arch', c, [0, -0.25, 0], [1.25 - i * 0.17, 1.25 - i * 0.17, 0.9], [0, 0, 0], { glow: 0.5 })),
      );
    if (theme === 'harvest')
      return p.group(
        p.one('ball', '#f2a20c', [0, -0.05, 0], [0.85, 0.8, 0.85], [0, 0, 0], { rough: 0.15, glow: 0.3 }),
        p.one('cyl', '#8a4b16', [0, 0.36, 0], [0.55, 0.16, 0.55]),
        p.one('cyl', '#fff1c9', [0, -0.05, 0.01], [0.88, 0.26, 0.88]),
      );
    return p.group(p.one('star', '#ffd21f', [0, 0, 0], 1.05, [0, 0, 0], { glow: 0.65, metal: 0.4, rough: 0.25 }));
  }
  if (kind === 'bad')
    switch (theme) {
      case 'winter':
        return p.group(p.one('rock', '#5d6673', [0, 0, 0], [0.95, 0.8, 0.85], [0.4, 0.3, 0], { flat: true, rough: 0.95 }));
      case 'lights':
        return p.group(
          p.one('cyl', '#c81e1e', [0, -0.06, 0], [0.4, 0.75, 0.4]),
          p.one('cyl', '#ffd166', [0, 0.12, 0], [0.42, 0.1, 0.42]),
          p.one('cyl', '#333333', [0.03, 0.42, 0], [0.05, 0.24, 0.05], [0, 0, -0.3]),
          p.one('ball', '#ffb300', [0.08, 0.56, 0], 0.16, [0, 0, 0], { glow: 2 }),
        );
      case 'colours':
        return p.group(
          p.one('cyl', '#64748b', [0, 0, 0], [0.7, 0.66, 0.7], [0, 0, 0], { metal: 0.6, rough: 0.35 }),
          p.one('cyl', '#1e293b', [0, 0.335, 0], [0.6, 0.02, 0.6]),
          p.one('arch', '#334155', [0, 0.3, 0], [0.82, 0.9, 0.5]),
        );
      case 'harvest':
        return p.group(
          p.one('ball', '#ffc400', [0, 0, 0], [0.8, 0.6, 0.6]),
          ...[-0.12, 0.12].map((x) => p.one('cyl', '#1c1917', [x, 0, 0], [0.6, 0.1, 0.6], [0, 0, Math.PI / 2])),
          p.one('ball', '#1c1917', [0.42, 0, 0], 0.34),
          ...[-1, 1].map((z) => p.one('ball', '#dff3ff', [-0.02, 0.32, z * 0.2], [0.34, 0.5, 0.06], [z * 0.5, 0, 0], { clear: 0.7 })),
        );
      default:
        return p.group(
          p.one('ball', '#1f2430', [0, -0.05, 0], 0.8, [0, 0, 0], { metal: 0.5, rough: 0.3 }),
          p.one('cyl', '#475569', [0, 0.36, 0], [0.24, 0.14, 0.24]),
          p.one('ball', '#ff7a00', [0.08, 0.55, 0], 0.17, [0, 0, 0], { glow: 2.2 }),
        );
    }
  const gift = (c: string, r: string) =>
    p.group(
      p.one('box', c, [0, -0.05, 0], [0.78, 0.66, 0.78], [0, 0, 0], { rough: 0.35 }),
      p.one('box', r, [0, -0.05, 0], [0.8, 0.68, 0.17], [0, 0, 0], { rough: 0.3, metal: 0.3 }),
      p.one('box', r, [0, -0.05, 0], [0.17, 0.68, 0.8], [0, 0, 0], { rough: 0.3, metal: 0.3 }),
      p.one('ring', r, [-0.15, 0.4, 0], [0.34, 0.3, 0.6], [0, 0, 0.5], { rough: 0.3, metal: 0.3 }),
      p.one('ring', r, [0.15, 0.4, 0], [0.34, 0.3, 0.6], [0, 0, -0.5], { rough: 0.3, metal: 0.3 }),
    );
  const flower = (petal: string, core: string, n = 6) =>
    p.group(
      ...Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return p.one('ball', petal, [Math.cos(a) * 0.29, Math.sin(a) * 0.29, 0], [0.42, 0.36, 0.16], [0, 0, a]);
      }),
      p.one('ball', core, [0, 0, 0.08], [0.3, 0.3, 0.2], [0, 0, 0], { glow: 0.25 }),
    );
  const jar = (c: string) =>
    p.group(
      p.one('ball', c, [0, -0.05, 0], [0.8, 0.74, 0.8], [0, 0, 0], { rough: 0.2, glow: 0.12 }),
      p.one('cyl', '#7c3f12', [0, 0.34, 0], [0.5, 0.15, 0.5]),
    );
  const leaf = (x: number, y: number, r = 0.6) => p.one('ball', '#2f9e44', [x, y, 0], [0.3, 0.13, 0.08], [0, 0, r]);
  const make: Record<FestiveTheme, (() => THREE.Object3D)[]> = {
    winter: [
      () => gift('#e11d48', '#ffd54a'),
      () =>
        p.group(
          p.one('ball', '#b5793f', [0, -0.12, 0], [0.62, 0.6, 0.55]),
          p.one('ball', '#c98d52', [0, 0.28, 0.03], 0.46),
          ...[-0.18, 0.18].map((x) => p.one('ball', '#b5793f', [x, 0.48, 0], 0.18)),
          p.one('ball', '#f1d3ad', [0, 0.23, 0.22], 0.2),
          ...[-0.08, 0.08].map((x) => p.one('ball', '#1c1917', [x, 0.34, 0.24], 0.06)),
          p.one('ball', '#1c1917', [0, 0.27, 0.32], 0.07),
          p.one('ball', '#d62839', [0, 0.06, 0.24], [0.24, 0.12, 0.1]),
        ),
      () =>
        p.group(
          p.one('cyl', '#d59a55', [0, 0, 0], [0.84, 0.17, 0.84], [Math.PI / 2, 0, 0]),
          ...[[-0.2, 0.15], [0.17, 0.2], [0.05, -0.18], [-0.17, -0.12], [0.25, -0.05]].map(([x, y]) => p.one('ball', '#4a2511', [x!, y!, 0.08], 0.14)),
        ),
      () =>
        p.group(
          p.one('box', '#d62839', [-0.05, 0.08, 0], [0.34, 0.6, 0.3]),
          p.one('ball', '#d62839', [0.1, -0.26, 0], [0.64, 0.34, 0.32]),
          p.one('box', '#ffffff', [-0.05, 0.4, 0], [0.42, 0.16, 0.37]),
          p.one('ball', '#2f9e44', [0.33, -0.26, 0], [0.24, 0.3, 0.33]),
        ),
    ],
    lights: [
      () =>
        p.group(
          p.one('bowl', '#c2571b', [0, 0.05, 0], [0.95, 0.72, 0.8], [0, 0, 0], { rough: 0.8 }),
          p.one('cyl', '#ffcf5c', [0, 0.05, 0], [0.86, 0.03, 0.72], [0, 0, 0], { glow: 0.5 }),
          p.one('ball', '#ffb300', [0, 0.27, 0], [0.18, 0.4, 0.18], [0, 0, 0], { glow: 2.4 }),
        ),
      () =>
        p.group(
          p.one('ball', '#ff4d8d', [0, 0, 0], 0.55, [0, 0, 0], { rough: 0.2 }),
          p.one('ring', '#ffffff', [0, 0, 0], [0.62, 0.62, 0.8], [0, Math.PI / 2, 0]),
          p.one('cone', '#ff8fb8', [-0.42, 0, 0], [0.4, 0.3, 0.2], [0, 0, -Math.PI / 2]),
          p.one('cone', '#ff8fb8', [0.42, 0, 0], [0.4, 0.3, 0.2], [0, 0, Math.PI / 2]),
        ),
      () => flower('#ff9f1c', '#ffe066', 9),
      () => jar('#f2a20c'),
    ],
    colours: [
      () => flower('#ff9ecb', '#ffe066', 5),
      () => p.group(p.one('ball', '#ffae1a', [0, -0.03, 0], [0.62, 0.8, 0.6], [0, 0, 0.5], { rough: 0.35 }), p.one('ball', '#ff6b3d', [-0.12, 0.06, 0.05], [0.42, 0.55, 0.52], [0, 0, 0.5], { rough: 0.35 }), leaf(0.24, 0.42)),
      () =>
        p.group(
          p.one('cyl', '#c79a5b', [0, -0.1, 0], [0.06, 1.15, 0.06]),
          p.one('ball', '#ff8fb8', [0, 0.3, 0], 0.38, [0, 0, 0], { rough: 0.25 }),
          p.one('ball', '#fff7ec', [0, 0, 0], 0.38, [0, 0, 0], { rough: 0.25 }),
          p.one('ball', '#7cc96b', [0, -0.3, 0], 0.38, [0, 0, 0], { rough: 0.25 }),
        ),
      () => flower('#f0304f', '#ffd21f', 5),
    ],
    harvest: [
      () => p.group(p.one('ball', '#e02424', [0, -0.03, 0], [0.8, 0.72, 0.78], [0, 0, 0], { rough: 0.25 }), p.one('cyl', '#6b3f14', [0.02, 0.38, 0], [0.06, 0.24, 0.06], [0, 0, -0.2]), leaf(0.18, 0.42)),
      () => p.group(p.one('ball', '#b9d531', [0, -0.12, 0], [0.7, 0.66, 0.68], [0, 0, 0], { rough: 0.35 }), p.one('ball', '#c6df46', [0, 0.18, 0], [0.42, 0.52, 0.42], [0, 0, 0], { rough: 0.35 }), p.one('cyl', '#6b3f14', [0.02, 0.5, 0], [0.06, 0.2, 0.06])),
      () => p.group(p.one('cone', '#ff7a1a', [0, -0.08, 0], [0.42, 0.95, 0.42], [Math.PI, 0, 0.0], { rough: 0.5 }), ...[-0.4, 0, 0.4].map((r) => p.one('cone', '#2f9e44', [-r * 0.32, 0.52, 0], [0.12, 0.4, 0.12], [0, 0, r]))),
      () => p.group(p.one('ball', '#ffd22e', [0, 0.05, 0], [0.42, 0.98, 0.42], [0, 0, 0], { rough: 0.55 }), ...[-1, 1].map((q) => p.one('ball', '#4fae3a', [q * 0.17, -0.2, 0.02], [0.24, 0.72, 0.4], [0, 0, q * -0.28]))),
    ],
    newyear: [
      () => p.group(p.one('ball', '#ff3b5c', [0, 0.12, 0], [0.72, 0.84, 0.72], [0, 0, 0], { rough: 0.12 }), p.one('cone', '#ff3b5c', [0, -0.33, 0], [0.14, 0.12, 0.14]), p.one('cyl', '#e2e8f0', [0, -0.62, 0], [0.02, 0.5, 0.02])),
      () => p.group(p.one('cyl', '#7dd3fc', [0, -0.22, 0], [0.56, 0.42, 0.56]), p.one('ball', '#ffd6e8', [0, 0.1, 0], [0.74, 0.5, 0.74]), p.one('ball', '#fff0f7', [0, 0.3, 0], [0.48, 0.36, 0.48]), p.one('ball', '#e11d2e', [0, 0.5, 0], 0.2, [0, 0, 0], { rough: 0.2 })),
      () => p.group(...[-1, 1].map((q) => p.one('cone', '#c026d3', [q * 0.28, 0, 0], [0.56, 0.52, 0.24], [0, 0, (q * Math.PI) / 2], { rough: 0.3 })), p.one('ball', '#f0abfc', [0, 0, 0.04], 0.24)),
      () => p.group(p.one('ball', '#38bdf8', [-0.2, -0.32, 0], [0.36, 0.27, 0.2], [0, 0, 0.35], { glow: 0.35 }), p.one('box', '#38bdf8', [-0.05, 0.05, 0], [0.07, 0.78, 0.08], [0, 0, 0], { glow: 0.35 }), p.one('box', '#38bdf8', [0.12, 0.36, 0], [0.36, 0.14, 0.08], [0, 0, -0.35], { glow: 0.35 })),
    ],
  };
  return make[theme][look]!();
} // prettier-ignore

/** The world behind the falling things. */
function world(p: Parts, theme: FestiveTheme): { root: THREE.Group; step: (time: number) => void } {
  const L = LOOK[theme];
  const g = new THREE.Group();
  const swing: ((time: number) => void)[] = [];
  const spots = [-13, -10.4, -8, -5.6, 5.4, 8.2, 10.6, 13.2];
  const hill = (x: number, z: number, s: number, c: string) => {
    const h = p.one('ball', c, [x, -1.4, z], [s * 2.6, s, s * 1.6], [0, 0, 0], { rough: 1 });
    h.castShadow = false;
    g.add(h);
  };
  hill(-9, -13, 8, L.far);
  hill(3, -16, 9.5, L.far);
  hill(13, -12, 7, L.far);
  if (theme === 'winter') {
    spots.forEach((x, i) => {
      const s = 1.5 + (i % 3) * 0.5;
      const z = -4.5 - (i % 4) * 1.4;
      for (let k = 0; k < 3; k++) {
        g.add(p.one('cone', '#1f6f4a', [x, s * (0.75 + k * 0.5), z], [s * (1.3 - k * 0.3), s * 0.95, s * (1.3 - k * 0.3)], [0, 0, 0], { rough: 0.9 }));
        g.add(p.one('cone', '#ffffff', [x, s * (0.93 + k * 0.5), z], [s * (0.95 - k * 0.24), s * 0.6, s * (0.95 - k * 0.24)], [0, 0, 0], { rough: 0.9 }));
      }
      g.add(p.one('cyl', '#6b3f1d', [x, s * 0.15, z], [0.3, s * 0.5, 0.3]));
    });
    g.add(
      p.one('ball', '#ffffff', [-3.3, 0.6, -4], 1.5),
      p.one('ball', '#ffffff', [-3.3, 1.65, -4], 1.05),
      p.one('ball', '#ffffff', [-3.3, 2.4, -4], 0.75),
      p.one('cone', '#ff7a1a', [-3.3, 2.42, -3.5], [0.13, 0.5, 0.13], [Math.PI / 2, 0, 0]),
      ...[-0.14, 0.14].map((x) => p.one('ball', '#111827', [-3.3 + x, 2.55, -3.66], 0.1)),
      p.one('cyl', '#1f2937', [-3.3, 2.78, -4], [0.8, 0.08, 0.8]),
      p.one('cyl', '#1f2937', [-3.3, 3.05, -4], [0.5, 0.5, 0.5]),
      p.one('ring', '#d62839', [-3.3, 2.08, -4], [0.95, 0.95, 1.6], [Math.PI / 2, 0, 0]),
    );
    house(3.4, '#a94f2b', '#ffffff');
  } else if (theme === 'lights') {
    [-12.5, -9.4, -6.2, 6.4, 9.6, 12.8].forEach((x, i) => {
      const h = 3 + (i % 3) * 1.1;
      const c = ['#b4552d', '#8a3f6b', '#c27a2c'][i % 3]!;
      g.add(p.one('box', c, [x, h / 2, -6], [2.6, h, 2]));
      g.add(p.one('dome', '#ffcf5c', [x, h, -6], [1.7, 1.9, 1.7], [0, 0, 0], { metal: 0.5, rough: 0.3 }));
      g.add(p.one('cone', '#ffcf5c', [x, h + 1.15, -6], [0.18, 0.6, 0.18]));
      for (let k = 0; k < 4; k++)
        g.add(p.one('box', '#ffd884', [x + (k % 2 ? 0.55 : -0.55), 0.9 + Math.floor(k / 2) * 1.15, -4.98], [0.5, 0.7, 0.05], [0, 0, 0], { glow: 1.4 }));
    });
    const flames: THREE.Object3D[] = [];
    for (let i = 0; i < 13; i++) {
      const x = -9 + i * 1.5;
      g.add(p.one('bowl', '#c2571b', [x, 0.3, -2.6], [0.62, 0.55, 0.62]));
      const f = p.one('ball', '#ffb300', [x, 0.48, -2.6], [0.16, 0.36, 0.16], [0, 0, 0], { glow: 2.6 });
      flames.push(f);
      g.add(f);
    }
    swing.push((t) => flames.forEach((f, i) => (f.scale.y = 0.34 + Math.sin(t / 90 + i * 2) * 0.06)));
    garland();
  } else if (theme === 'colours') {
    spots.forEach((x, i) => {
      const s = 1.7 + (i % 3) * 0.4;
      const z = -5 - (i % 3) * 1.5;
      g.add(p.one('cyl', '#7c4a21', [x, s * 0.5, z], [0.35, s, 0.35]));
      const c = ['#ff8fc0', '#ffb03a', '#7ad05a', '#b987ff'][i % 4]!;
      g.add(p.one('ball', c, [x, s * 1.35, z], s * 1.25, [0, 0, 0], { rough: 0.95 }));
      g.add(p.one('ball', c, [x + 0.6, s * 1.05, z + 0.3], s * 0.8, [0, 0, 0], { rough: 0.95 }));
    });
    // Heaps of colour powder.
    ['#ff2e88', '#ffcc00', '#19b5fe', '#7bd62f', '#a13bff'].forEach((c, i) =>
      g.add(p.one('cone', c, [-6 + i * 3, 0.42, -3], [1.5, 0.9, 1.5], [0, 0, 0], { rough: 1 })));
    garland();
  } else if (theme === 'harvest') {
    house(-5.2, '#a32a22', '#5b2415');
    for (let i = 0; i < 16; i++) g.add(p.one('box', '#f3e3c3', [-9.5 + i * 1.27, 0.5, -3], [0.16, 1, 0.12]));
    for (const y of [0.35, 0.75]) g.add(p.one('box', '#f3e3c3', [0, y, -3], [20, 0.12, 0.08]));
    for (const [x, c] of [[3.6, '#ff7a1a'], [4.7, '#ff8f2e'], [6, '#f56b0c']] as const) {
      g.add(p.one('ball', c, [x, 0.4, -2.3], [1.15, 0.85, 1.1], [0, 0, 0], { rough: 0.6 }));
      g.add(p.one('cyl', '#4d7c0f', [x, 0.9, -2.3], [0.14, 0.3, 0.14]));
    }
    spots.slice(4).forEach((x, i) => {
      g.add(p.one('cyl', '#7c4a21', [x, 1, -6.5], [0.4, 2, 0.4]));
      g.add(p.one('ball', ['#e2571e', '#f29f05', '#c0392b', '#e67e22'][i]!, [x, 2.7, -6.5], 2.5, [0, 0, 0], { rough: 1 }));
    });
  } else {
    for (let i = 0; i < 15; i++) {
      const x = -14 + i * 2;
      const h = 2.6 + ((i * 7) % 5) * 1.1;
      g.add(p.one('box', ['#1e2450', '#2a2f66', '#161b3d'][i % 3]!, [x, h / 2, -7 - (i % 2)], [1.7, h, 1.5]));
      for (let k = 0; k < Math.floor(h / 0.7); k++)
        for (const q of [-0.45, 0, 0.45])
          if ((i * 5 + k * 3 + Math.round(q * 4)) % 3) g.add(p.one('box', k % 2 ? '#ffe08a' : '#8fd3ff', [x + q, 0.5 + k * 0.7, -6.23 - (i % 2)], [0.24, 0.32, 0.03], [0, 0, 0], { glow: 1.1 }));
    }
    garland();
  }
  function house(x: number, wall: string, roof: string) {
    g.add(p.one('box', wall, [x, 1.1, -5], [3, 2.2, 2.2]));
    const r = p.one('cone', roof, [x, 2.95, -5], [4.4, 1.6, 3.6], [0, Math.PI / 4, 0]);
    r.geometry = p.lathe('roof', [[0, 0.5], [0.5, -0.5], [0, -0.5]], 4);
    g.add(r);
    g.add(p.one('box', '#5b3417', [x, 0.65, -3.88], [0.7, 1.3, 0.06]));
    for (const q of [-0.95, 0.95]) g.add(p.one('box', '#ffe08a', [x + q, 1.25, -3.88], [0.6, 0.6, 0.06], [0, 0, 0], { glow: 1.2 }));
  }
  function garland() {
    const bulbs: THREE.Mesh[] = [];
    for (let i = 0; i <= 26; i++) {
      const x = -10.4 + i * 0.8;
      const y = 8 - Math.abs(Math.sin((i / 26) * Math.PI * 3)) * 0.8;
      const b = p.one('ball', ['#ffd21f', '#ff4d8d', '#38bdf8', '#4ade80'][i % 4]!, [x, y, -2.5], 0.26, [0, 0, 0], { glow: 1.8 });
      b.castShadow = false;
      bulbs.push(b);
      g.add(b);
    }
    swing.push((t) => bulbs.forEach((b, i) => b.scale.setScalar(Math.floor(t / 420 + i) % 3 ? 0.2 : 0.32)));
  }
  return { root: g, step: (t) => swing.forEach((f) => f(t)) };
} // prettier-ignore

const BASKET: [number, number][] = [
  [0, 0], [0.62, 0], [0.74, 0.18], [0.86, 0.5], [0.95, 0.86], [1.02, 0.9], [1.02, 0.99], [0.92, 0.99], [0.84, 0.9], [0.72, 0.4], [0.56, 0.12], [0, 0.1],
]; // prettier-ignore

export const festiveCatchScene = (): SceneDef<FestiveCatchState> => ({
  background: '#0f172a',
  fov: 39,
  build({ scene, camera, look }, first) {
    const theme = first.theme;
    const L = LOOK[theme];
    const p = new Parts();
    scene.background = skyTexture(L.sky);
    scene.fog = new THREE.Fog(L.sky[2]!, 22, 46);
    daylight(scene, { sky: L.hemi, ground: L.ground, sun: L.sun, power: L.power });
    const ground = p.one('plane', L.ground, [0, -0.02, -6], [70, 40, 1], [-Math.PI / 2, 0, 0], {
      rough: 1,
      glow: theme === 'winter' ? 0.22 : 0,
    });
    ground.castShadow = false;
    const back = world(p, theme);
    const flakes = drift(look.calm ? 40 : 170, [24, 11, 12], L.flake, L.night ? 0.13 : 0.16);
    scene.add(ground, back.root, flakes.points);

    // The basket, woven, with a ribbon in the season's colour.
    const weave = p.mat('#c98a3f', { rough: 0.85 });
    const body = new THREE.Mesh(p.lathe('basket', BASKET), weave);
    body.castShadow = body.receiveShadow = true;
    const basket = p.group(
      body,
      ...[0.24, 0.46, 0.68].map((y) =>
        p.one('ring', '#8a5421', [0, y, 0], [1.86 + y * 0.42, 1.86 + y * 0.42, 0.55], [Math.PI / 2, 0, 0], { rough: 0.9 })),
      ...Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2;
        return p.one('cyl', '#a66a2c', [Math.cos(a) * 0.84, 0.45, Math.sin(a) * 0.84], [0.07, 0.9, 0.07], [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3], { rough: 0.9 });
      }),
      p.one('arch', '#8a5421', [0, 0.95, 0], [2.3, 2.5, 1.1]),
      p.one('ball', '#e11d48', [0, 0.72, 0.98], [0.3, 0.24, 0.2]),
      ...[-1, 1].map((q) => p.one('cone', '#e11d48', [q * 0.27, 0.72, 0.98], [0.32, 0.36, 0.14], [0, 0, (q * Math.PI) / 2])),
    ); // prettier-ignore
    const bubble = p.one('ball', '#5aa2ff', [0, 0.7, 0], 3.1, [0, 0, 0], {
      clear: 0.22,
      glow: 0.4,
    });
    bubble.castShadow = false;
    basket.add(bubble);
    // What you've caught piles up inside.
    const pile = new THREE.Group();
    basket.add(pile);
    scene.add(basket);

    const halo = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const ring = p.one('ring', '#ff5a6e', [0, 1.1, 0], 3 + i, [0, 0, 0], { glow: 1.2, clear: 0.55 }); // prettier-ignore
      ring.castShadow = false;
      halo.add(ring);
    }
    scene.add(halo);

    const items = fcItems(first.seed, first.difficulty);
    const pool = new Map<string, THREE.Object3D[]>();
    const shown = new Map<number, { key: string; o: THREE.Object3D }>();
    const keyOf = (o: FcItem) => (o.kind === 'good' ? `good${o.look}` : o.kind);
    const sparks = new Sparks(500, 0.42);
    scene.add(sparks.points);
    const fresh = news();
    const shake = shaker(camera, look.calm);
    let squash = 0;
    let next = 0;
    let cx = 0;

    return ({ s, p: was, k, dt, time }) => {
      const fall = lerp(was.fall, s.fall, k);
      const x = X(lerp(was.x, s.x, k));
      const pull = fcPull(s);
      for (const [i, m] of shown)
        if (i < s.next || s.done.includes(i)) {
          m.o.visible = false;
          pool.set(m.key, [...(pool.get(m.key) ?? []), m.o]);
          shown.delete(i);
        }
      for (let i = s.next; i < items.length && items[i]!.at <= fall; i++) {
        if (s.done.includes(i)) continue;
        const o = items[i]!;
        let m = shown.get(i);
        if (!m) {
          const key = keyOf(o);
          let obj = pool.get(key)?.pop();
          if (!obj) {
            obj = p.group(thing(p, theme, o));
            scene.add(obj);
          }
          obj.visible = true;
          shown.set(i, (m = { key, o: obj }));
        }
        const at = fcAt(o, fall, pull);
        m.o.position.set(X(at.x), Y(at.y) + 0.35, 0);
        m.o.rotation.set(Math.sin(time / 700 + i) * 0.3, time / (o.kind === 'bad' ? 420 : 800) + i, Math.sin(time / 500 + i) * 0.2); // prettier-ignore
        m.o.scale.setScalar(1.12 + (o.kind === 'good' || o.kind === 'bad' ? 0 : Math.sin(time / 140) * 0.08)); // prettier-ignore
      }
      const v = lerp(was.vx, s.vx, k) / 230;
      squash = damp(squash, 0, 9, dt);
      basket.position.set(x, 0, 0);
      basket.rotation.z = -v * 0.14;
      basket.scale.set(0.98 + squash * 0.12, 0.98 - squash * 0.16, 0.98 + squash * 0.12);
      bubble.visible = s.shield;
      halo.visible = s.magnet > s.tick;
      halo.position.x = x;
      halo.children.forEach((r, i) => {
        const q = (time / 900 + i / 3) % 1;
        r.scale.setScalar(8.5 * (1 - q) + 1.5);
      });
      const want = Math.min(9, Math.floor(s.caught / 4));
      while (pile.children.length < want) {
        const n = pile.children.length;
        const m = thing(p, theme, { kind: 'good', look: n % 4 } as FcItem);
        const a = n * 2.4;
        m.position.set(Math.cos(a) * 0.45, 0.62 + n * 0.055, Math.sin(a) * 0.4);
        m.scale.setScalar(0.62);
        m.rotation.set(n, n * 2, 0);
        pile.add(m);
      }
      for (const e of fresh(s.ev)) {
        const at = new THREE.Vector3(X(e.x), Y(e.y) + 0.4, 0.3);
        if (e.k === 'coin' || e.k === 'gem') {
          squash = 1;
          sparks.burst(at, e.k === 'gem' ? '#ffd21f' : L.flake, e.k === 'gem' ? 26 : 9 + fcTimes(s) * 2, 4, 3); // prettier-ignore
        } else if (e.k === 'hurt') {
          sparks.burst(at, '#ff3344', 30, 5, 2);
          shake.hit(0.5);
        } else if (e.k === 'miss') sparks.burst(at.setY(0.1), '#94a3b8', 6, 2, 1);
        else if (e.k === 'stage' || e.k === 'wave' || e.k === 'clean')
          for (const c of ['#ffd21f', '#ff4d8d', '#38bdf8', '#4ade80'])
            sparks.burst(new THREE.Vector3((Math.random() - 0.5) * 12, 5 + Math.random() * 2, -1), c, 26, 6, 1); // prettier-ignore
        else sparks.burst(at, '#7fdcff', 24, 5, 3);
      }
      // New Year's sky keeps bursting.
      if (theme === 'newyear' && time > next && !look.calm) {
        next = time + 700 + Math.random() * 900;
        const c = ['#ff5f9e', '#ffd21f', '#5fd0ff', '#8cff9e'][Math.floor(Math.random() * 4)]!;
        sparks.burst(new THREE.Vector3((Math.random() - 0.5) * 15, 5.5 + Math.random() * 2.5, -4.5), c, 34, 5, 0); // prettier-ignore
      }
      sparks.update(dt);
      flakes.step(dt, time);
      if (!look.calm) back.step(time);
      cx = damp(cx, look.calm ? 0 : x * 0.045, 4, dt);
      camera.position.set(cx, 5.1, 14.2);
      shake.step(dt);
      camera.lookAt(cx * 0.4, 3.75, 0);
    };
  },
});
