/** Cars, a racing car, a motorbike and a truck, modelled in code. They face −z, wheels at y 0. */
import { THREE } from './kit.js';
import type { Parts } from './parts.js';

/** A body from its side view ([along, up], front first), `wide` across, with soft edges. */
function side(points: [number, number][], wide: number, soft = 0.12) {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: wide - soft * 2, bevelEnabled: true, bevelSize: soft, bevelThickness: soft, bevelSegments: 2 }); // prettier-ignore
  g.translate(0, 0, -(wide - soft * 2) / 2);
  g.rotateY(Math.PI / 2);
  return g;
}
const mesh = (p: Parts, g: THREE.BufferGeometry, color: string, o = {}) => {
  const m = new THREE.Mesh(g, p.mat(color, { rough: 0.35, metal: 0.25, ...o }));
  m.castShadow = true;
  return m;
};
const wheel = (p: Parts, x: number, z: number, r = 0.36, w = 0.28) =>
  p.group(
    p.one('cyl', '#14161a', [x, r, z], [r * 2, w, r * 2], [0, 0, Math.PI / 2], { rough: 0.9 }),
    p.one('cyl', '#b8c0cc', [x + Math.sign(x) * 0.02, r, z], [r * 1.15, w, r * 1.15], [0, 0, Math.PI / 2], { metal: 0.6, rough: 0.3 }),
  ); // prettier-ignore
const lights = (p: Parts, w: number, front: number, back: number, y: number) =>
  p.group(
    ...[-1, 1].flatMap((k) => [
      p.one('box', '#fff7d6', [k * w, y, front], [0.34, 0.13, 0.06], [0, 0, 0], { glow: 1.4 }),
      p.one('box', '#ff2d3f', [k * w, y + 0.06, back], [0.36, 0.12, 0.06], [0, 0, 0], { glow: 1.2 }),
    ]),
  ); // prettier-ignore

export function coupe(p: Parts, color: string) {
  const body = mesh(p, side([[2.1, 0.32], [2.15, 0.58], [1.1, 0.78], [-1.5, 0.86], [-2.1, 0.8], [-2.15, 0.32]], 1.86), color); // prettier-ignore
  const cabin = mesh(p, side([[0.95, 0.76], [0.2, 1.2], [-0.85, 1.22], [-1.6, 0.84]], 1.5, 0.1), '#0f1a2b', { rough: 0.1, metal: 0.5 }); // prettier-ignore
  const roof = mesh(
    p,
    side(
      [
        [0.14, 1.2],
        [0.1, 1.27],
        [-0.8, 1.29],
        [-0.9, 1.21],
      ],
      1.34,
      0.05,
    ),
    color,
  );
  return p.group(
    body,
    cabin,
    roof,
    p.one('box', '#14161a', [0, 0.3, 0], [1.8, 0.14, 4.1]),
    p.one('box', color, [0, 1.02, 1.95], [1.7, 0.06, 0.34], [0, 0, 0], { rough: 0.35 }),
    ...[-0.6, 0.6].map((x) => p.one('box', '#14161a', [x, 0.92, 1.95], [0.07, 0.18, 0.2])),
    ...[-1, 1].flatMap((k) => [wheel(p, k * 0.86, -1.35), wheel(p, k * 0.86, 1.35)]),
    ...[-0.24, 0.24].map((x) =>
      p.one('box', '#ffffff', [x, 0.86, -0.95], [0.2, 0.02, 1.7], [0.1, 0, 0]),
    ),
    lights(p, 0.66, -2.2, 2.22, 0.55),
  );
}
export function sedan(p: Parts, color: string) {
  return p.group(
    mesh(p, side([[2.1, 0.3], [2.1, 0.72], [1.1, 0.86], [-1.5, 0.92], [-2.1, 0.86], [-2.1, 0.3]], 1.8), color),
    mesh(p, side([[1.0, 0.84], [0.35, 1.38], [-1.0, 1.4], [-1.6, 0.9]], 1.55, 0.1), '#182435', { rough: 0.15, metal: 0.4 }),
    p.one('box', color, [0, 1.42, 0.35], [1.4, 0.08, 1.3]),
    p.one('box', '#14161a', [0, 0.28, 0], [1.75, 0.14, 4]),
    ...[-1, 1].flatMap((k) => [wheel(p, k * 0.84, -1.3), wheel(p, k * 0.84, 1.3)]),
    lights(p, 0.64, -2.18, 2.18, 0.62),
  );
} // prettier-ignore
export function van(p: Parts, color: string) {
  return p.group(
    mesh(p, side([[2.15, 0.35], [2.15, 0.95], [1.55, 1.75], [1.3, 2.05], [-2.1, 2.05], [-2.1, 0.35]], 1.95), color),
    p.one('box', '#182435', [0, 1.4, -1.9], [1.6, 0.6, 0.35], [-0.65, 0, 0], { rough: 0.15 }),
    ...[-1, 1].map((k) => p.one('box', '#182435', [k * 0.98, 1.45, -0.9], [0.05, 0.5, 0.9], [0, 0, 0], { rough: 0.15 })),
    ...[-1, 1].flatMap((k) => [wheel(p, k * 0.9, -1.35, 0.4), wheel(p, k * 0.9, 1.35, 0.4)]),
    lights(p, 0.72, -2.22, 2.22, 0.75),
  );
} // prettier-ignore
export function truck(p: Parts, color: string) {
  return p.group(
    p.one('box', '#e8edf3', [0, 2.05, 0.9], [2.4, 2.7, 6.6]),
    p.one('box', color, [0, 2.05, 0.9], [2.44, 0.5, 6.4]),
    p.one('box', color, [0, 1.5, -3.5], [2.3, 2.1, 1.7]),
    p.one('box', '#182435', [0, 1.95, -4.37], [2, 0.8, 0.06], [0, 0, 0], { rough: 0.15 }),
    p.one('box', '#20252c', [0, 0.6, 0.2], [2.1, 0.3, 8.4]),
    ...[-1, 1].flatMap((k) => [-3.3, 1.8, 3].map((z) => wheel(p, k * 1.05, z, 0.5, 0.36))),
    lights(p, 0.95, -4.4, 4.24, 0.85),
  );
}
export function racer(p: Parts, color: string) {
  return p.group(
    mesh(p, side([[2.6, 0.25], [2.6, 0.38], [0.8, 0.62], [0.2, 0.62], [-0.5, 0.95], [-2.2, 0.6], [-2.2, 0.25]], 0.86), color),
    ...[-1, 1].map((k) => mesh(p, side([[0.4, 0.22], [0.2, 0.55], [-1.2, 0.58], [-1.8, 0.22]], 0.5, 0.08).translate(k * 0.62, 0, 0), color)),
    p.one('box', '#14161a', [0, 0.18, 0], [1.6, 0.08, 4]),
    // Wings.
    p.one('box', color, [0, 0.24, -2.55], [1.86, 0.06, 0.5]),
    ...[-1, 1].map((k) => p.one('box', '#14161a', [k * 0.93, 0.32, -2.5], [0.05, 0.26, 0.55])),
    p.one('box', color, [0, 0.98, 2.15], [1.5, 0.07, 0.46]),
    ...[-1, 1].map((k) => p.one('box', '#14161a', [k * 0.76, 0.76, 2.15], [0.05, 0.56, 0.5])),
    // Driver.
    p.one('ball', '#f8fafc', [0, 0.86, 0.02], 0.42, [0, 0, 0], { rough: 0.25 }),
    p.one('box', '#0f172a', [0, 0.88, -0.17], [0.32, 0.11, 0.12]),
    p.one('arch', '#22262d', [0, 0.72, -0.05], [0.85, 0.65, 1]),
    ...[-1, 1].flatMap((k) => [wheel(p, k * 0.84, -1.65, 0.36, 0.36), wheel(p, k * 0.82, 1.55, 0.4, 0.44)]),
    p.one('box', '#ff2d3f', [0, 0.45, 2.32], [0.22, 0.14, 0.05], [0, 0, 0], { glow: 1.3 }),
  );
} // prettier-ignore
export function bike(p: Parts, color: string) {
  const tyre = (z: number) =>
    p.group(
      p.one('ring', '#14161a', [0, 0.36, z], [0.86, 0.86, 1.5], [0, Math.PI / 2, 0], { rough: 0.9 }),
      p.one('cyl', '#b8c0cc', [0, 0.36, z], [0.3, 0.1, 0.3], [0, 0, Math.PI / 2], { metal: 0.6 }),
    );
  return p.group(
    tyre(-0.78),
    tyre(0.72),
    mesh(p, side([[0.9, 0.55], [0.72, 1.02], [0.1, 1.08], [-0.3, 0.86], [-1.05, 1.0], [-0.9, 0.8], [-0.3, 0.45], [0.4, 0.4]], 0.4, 0.08), color),
    p.one('box', '#0f1a2b', [0, 1.12, -0.72], [0.3, 0.3, 0.05], [-0.7, 0, 0], { rough: 0.1 }),
    p.one('box', '#22262d', [0, 0.45, 0], [0.34, 0.34, 0.6]),
    ...[-1, 1].map((k) => p.one('cyl', '#9aa4b2', [k * 0.09, 0.62, -0.72], [0.06, 0.72, 0.06], [-0.35, 0, 0], { metal: 0.6 })),
    p.one('cyl', '#9aa4b2', [0.2, 0.42, 0.75], [0.13, 0.7, 0.13], [Math.PI / 2, 0, 0], { metal: 0.7, rough: 0.25 }),
    // Rider leaning over the tank.
    p.one('ball', '#1f2937', [0, 1.22, 0.12], [0.46, 0.4, 0.86], [0.45, 0, 0]),
    p.one('ball', color, [0, 1.5, -0.3], 0.36, [0, 0, 0], { rough: 0.2 }),
    p.one('box', '#0b1220', [0, 1.5, -0.46], [0.26, 0.12, 0.08]),
    ...[-1, 1].flatMap((k) => [
      p.one('cyl', '#1f2937', [k * 0.26, 1.14, -0.3], [0.12, 0.6, 0.12], [1.1, 0, k * 0.15]),
      p.one('cyl', '#111827', [k * 0.2, 0.78, 0.22], [0.16, 0.6, 0.16], [-0.7, 0, 0]),
    ]),
    p.one('box', '#fff7d6', [0, 0.92, -1.0], [0.2, 0.12, 0.06], [0, 0, 0], { glow: 1.4 }),
    p.one('box', '#ff2d3f', [0, 0.98, 1.02], [0.2, 0.09, 0.05], [0, 0, 0], { glow: 1.2 }),
  );
} // prettier-ignore
export function buggy(p: Parts, color: string) {
  const bar = (a: [number, number, number], b: [number, number, number]) => {
    const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const m = p.one('cyl', '#2b3038', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], [0.09, Math.hypot(x, y, z), 0.09]); // prettier-ignore
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, y, z).normalize()); // prettier-ignore
    return m;
  };
  return p.group(
    mesh(p, side([[2, 0.6], [1.9, 0.9], [0.8, 1.05], [-1.6, 1.05], [-1.9, 0.6]], 1.5), color),
    ...[-0.7, 0.7].flatMap((x) => [
      bar([x, 1, -0.7], [x * 0.85, 1.85, -0.1]),
      bar([x * 0.85, 1.85, -0.1], [x * 0.85, 1.85, 0.9]),
      bar([x * 0.85, 1.85, 0.9], [x, 1, 1.5]),
    ]),
    bar([-0.6, 1.85, -0.1], [0.6, 1.85, -0.1]),
    bar([-0.6, 1.85, 0.9], [0.6, 1.85, 0.9]),
    ...[-0.36, 0, 0.36].map((x) => p.one('cyl', '#fff7d6', [x, 1.98, -0.14], [0.24, 0.1, 0.24], [Math.PI / 2, 0, 0], { glow: 1.3 })),
    p.one('ball', '#f8fafc', [0, 1.45, 0.3], 0.42, [0, 0, 0], { rough: 0.3 }),
    p.one('box', '#0f172a', [0, 1.47, 0.12], [0.32, 0.12, 0.12]),
    p.one('box', '#2b3038', [0, 0.95, 1.55], [0.9, 0.45, 0.7]),
    ...[-1, 1].flatMap((k) => [wheel(p, k * 1.0, -1.35, 0.52, 0.42), wheel(p, k * 1.0, 1.35, 0.56, 0.48)]),
    lights(p, 0.5, -2.05, 1.96, 0.8),
  ); // prettier-ignore
}
export const TRAFFIC = [sedan, coupe, van, sedan, van, truck];
