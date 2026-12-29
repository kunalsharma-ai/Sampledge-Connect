import * as THREE from 'three';
import {
  ball,
  extrude,
  group,
  heartShape,
  material,
  mesh,
  outline,
  seeded,
  starShape,
} from './kit';

/**
 * Animated filters around the head. They stay upright and move with the head's place, not its
 * turn. `t` runs 0..1 and starts over: every movement ends where it began, so it can loop.
 */
export interface Scene {
  root: THREE.Group;
  update: (t: number) => void;
}
type Move = (i: number, t: number, o: THREE.Object3D, r: number[]) => void;

/** Many copies of one shape, each with its own random numbers. */
function many(
  geometry: THREE.BufferGeometry,
  mat: THREE.Material,
  n: number,
  seed: number,
  move: Move,
  colors?: string[],
): Scene {
  const m = new THREE.InstancedMesh(geometry, mat, n);
  m.frustumCulled = false;
  const rnd = seeded(seed);
  const r = Array.from({ length: n }, () => Array.from({ length: 6 }, rnd));
  const o = new THREE.Object3D();
  if (colors)
    for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(colors[i % colors.length]));
  const update = (t: number) => {
    for (let i = 0; i < n; i++) {
      o.position.set(0, 0, 0);
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(1);
      move(i, t, o, r[i]!);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  };
  return { root: group(m), update };
}
const TAU = Math.PI * 2;
const loop = (v: number) => ((v % 1) + 1) % 1;
/** Grows in at the start of its way and shrinks at the end. */
const breathe = (p: number) => Math.min(1, p * 6, (1 - p) * 5);

/** Falls past the head from above to below, swaying. */
const falling =
  (size: number, sway: number, spin: number): Move =>
  (_, t, o, r) => {
    const p = loop(t + r[0]!);
    const a = r[5]! * TAU;
    o.position.set(
      (r[1]! - 0.5) * 42 + Math.sin(p * TAU + a) * sway,
      27 - p * 42,
      (r[2]! - 0.5) * 22 + 1,
    );
    o.rotation.set(p * TAU * spin + a, p * TAU * spin * (r[3]! > 0.5 ? 1 : -1), a);
    o.scale.setScalar(size * (0.6 + r[4]! * 0.8) * breathe(p));
  };

export const SCENES: Record<string, () => Scene> = {
  'floating-hearts': () =>
    many(
      extrude(heartShape(1), 0.4, 0.22),
      material('#fff', { rough: 0.18, coat: 1, glow: 0 }),
      24,
      3,
      (i, t, o, r) => {
        const p = loop(t + i / 24);
        const s = i % 2 ? 1 : -1;
        o.position.set(
          s * (9 + r[1]! * 9) + Math.sin(p * TAU + r[2]! * TAU) * 1.3,
          -9 + p * 32,
          -2 + r[3]! * 7,
        );
        o.rotation.set(0, Math.sin(p * TAU * 2 + r[4]! * TAU) * 0.8, s * 0.15);
        o.scale.setScalar((0.7 + r[5]! * 0.95) * breathe(p));
      },
      ['#ff2d55', '#ff6b8f', '#ff1744', '#ffb3c7'],
    ),
  butterflies: () => {
    const wing = outline([
      [0, 0.2],
      [0.9, 1.7],
      [2.2, 1.9],
      [2.3, 0.6],
      [1.3, -0.1],
      [1.8, -1],
      [1.1, -1.7],
      [0.3, -0.9],
    ]);
    const geo = new THREE.ShapeGeometry(wing, 12);
    const root = group();
    const rnd = seeded(9);
    const flies = Array.from({ length: 8 }, (_, i) => {
      const color = ['#3aa0ff', '#ff8a3d', '#b46bff', '#ffd23f'][i % 4]!;
      const m = material(color, { rough: 0.4, sheen: 1, both: true, glow: 0.3 });
      const l = mesh(geo, m);
      const r = mesh(geo, m);
      r.rotation.y = Math.PI;
      const f = group(
        l,
        r,
        mesh(ball(0.16, 8), material('#1b1426'), [0, 0, 0], [0, 0, 0], [1, 6, 1]),
      );
      root.add(f);
      return { f, l, r, a: (i / 8) * TAU, d: 11.5 + rnd() * 4, h: rnd() * 15 - 2, k: rnd() * TAU };
    });
    return {
      root,
      update(t) {
        for (const b of flies) {
          const a = b.a + t * TAU;
          b.f.position.set(
            Math.cos(a) * b.d,
            b.h + Math.sin(t * TAU * 2 + b.k) * 1.6,
            Math.sin(a) * b.d * 0.7 - 2,
          );
          b.f.rotation.set(-0.5, Math.sin(a) * 0.5, Math.sin(t * TAU * 2 + b.k) * 0.4);
          const flap = 0.25 + Math.abs(Math.sin(t * TAU * 6 + b.k)) * 1.05;
          b.l.rotation.y = -flap;
          b.r.rotation.y = Math.PI + flap;
        }
      },
    };
  },
  sparkles: () =>
    many(
      extrude(starShape(1, 0.16, 4), 0.05, 0.02),
      material('#fff4c9', { glow: 1.6, rough: 0.3 }),
      46,
      12,
      (_, t, o, r) => {
        const p = loop(t * 2 + r[0]!);
        const a = r[1]! * TAU;
        const d = 9.5 + r[2]! * 10;
        o.position.set(Math.cos(a) * d, 4 + Math.sin(a) * d * 0.95, 1 + r[3]! * 6);
        o.rotation.z = p * 0.8;
        o.scale.setScalar((0.35 + r[4]! * 1.35) * Math.sin(p * Math.PI) ** 2 + 0.001);
      },
    ),
  'orbit-stars': () =>
    many(
      extrude(starShape(1.15, 0.52), 0.35, 0.18),
      material('#ffd034', { rough: 0.2, coat: 1, metal: 0.4, glow: 0.35 }),
      9,
      2,
      (i, t, o) => {
        const a = (i / 9) * TAU + t * TAU;
        o.position.set(Math.cos(a) * 12, 12.5 + Math.sin(a * 2) * 0.8, -4 + Math.sin(a) * 12);
        o.rotation.set(0, -a + t * TAU * 2, 0.2);
      },
    ),
  confetti: () =>
    many(
      new THREE.BoxGeometry(0.95, 0.5, 0.05),
      material('#fff', { rough: 0.35, both: true }),
      110,
      5,
      falling(1.6, 2, 3),
      ['#ff4d6d', '#ffd23f', '#2ee6a8', '#4d8dff', '#b46bff', '#ff8a3d'],
    ),
  snow: () =>
    many(
      ball(0.42, 8),
      material('#ffffff', { rough: 0.9, glow: 0.45 }),
      110,
      6,
      falling(0.9, 2.6, 0),
    ),
  petals: () => {
    const g = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI, 0.35, 2);
    g.scale(0.8, 1.1, 0.35);
    return many(
      g,
      material('#fff', { rough: 0.6, sheen: 1, both: true }),
      46,
      7,
      falling(1.05, 3.2, 2),
      ['#d8123f', '#f0355f', '#ff7a94', '#b30c32'],
    );
  },
  bubbles: () => {
    const m = material('#dff6ff', { rough: 0.02, coat: 1, opacity: 0.42, metal: 0.1 });
    m.iridescence = 1;
    m.iridescenceIOR = 1.6;
    m.envMapIntensity = 3.2;
    return many(ball(1, 24), m, 26, 8, (i, t, o, r) => {
      const p = loop(t + r[0]!);
      const s = i % 2 ? 1 : -1;
      o.position.set(
        s * (7.5 + r[1]! * 12) + Math.sin(p * TAU + r[5]! * TAU) * 1.4,
        -13 + p * 38,
        -4 + r[2]! * 11,
      );
      o.scale.setScalar((0.5 + r[3]! * 1.5) * breathe(p));
    });
  },
  fireflies: () => {
    const dot = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      const l = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      l.addColorStop(0, 'rgba(255,255,230,1)');
      l.addColorStop(0.25, 'rgba(255,214,90,.85)');
      l.addColorStop(1, 'rgba(255,160,30,0)');
      g.fillStyle = l;
      g.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })();
    dot.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshBasicMaterial({ map: dot, transparent: true, depthWrite: false });
    return many(new THREE.PlaneGeometry(2.6, 2.6), m, 42, 13, (_, t, o, r) => {
      const a = r[0]! * TAU;
      const d = 9 + r[1]! * 11;
      o.position.set(
        Math.cos(a) * d + Math.sin(t * TAU + r[2]! * TAU) * 2,
        4 + Math.sin(a) * d + Math.cos(t * TAU + r[3]! * TAU) * 2,
        r[4]! * 8,
      );
      o.scale.setScalar(0.35 + 0.85 * (0.5 + 0.5 * Math.sin(t * TAU * 2 + r[5]! * TAU)));
    });
  },
  planets: () => {
    const root = group();
    const P = [
      { r: 1.7, c: '#ff9a4d', d: 13, y: 9, a: 0, ring: true },
      { r: 1.2, c: '#4da3ff', d: 11.5, y: 13, a: 2.1, ring: false },
      { r: 0.85, c: '#ff5d5d', d: 14.5, y: 3, a: 4.2, ring: false },
      { r: 1.35, c: '#b18bff', d: 12.5, y: 5.5, a: 3.2, ring: false },
      { r: 0.7, c: '#ffe08a', d: 11, y: 0, a: 1.1, ring: false },
    ];
    const all = P.map((p) => {
      const g = group(mesh(ball(p.r, 28), material(p.c, { rough: 0.45, coat: 0.4, glow: 0.12 })));
      if (p.ring)
        g.add(
          mesh(
            new THREE.RingGeometry(p.r * 1.35, p.r * 2.1, 48),
            material('#ffe3b8', { rough: 0.6, both: true, opacity: 0.8 }),
            [0, 0, 0],
            [1.25, 0.25, 0],
          ),
        );
      root.add(g);
      return { ...p, g };
    });
    return {
      root,
      update(t) {
        for (const p of all) {
          const a = p.a + t * TAU;
          p.g.position.set(Math.cos(a) * p.d, p.y, -4 + Math.sin(a) * p.d);
          p.g.rotation.y = a;
        }
      },
    };
  },
};
