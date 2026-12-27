/**
 * Small building blocks for 3D scenes. Shapes and materials are shared (a scene asks for the same
 * red many times), and everything is made in code: no model or picture files.
 */
import { THREE, canvasTexture } from './kit.js';

const SHAPES = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  ball: () => new THREE.SphereGeometry(0.5, 20, 14),
  low: () => new THREE.IcosahedronGeometry(0.5, 0),
  rock: () => new THREE.DodecahedronGeometry(0.5, 0),
  cyl: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
  cone: () => new THREE.ConeGeometry(0.5, 1, 18),
  ring: () => new THREE.TorusGeometry(0.42, 0.08, 10, 28),
  arch: () => new THREE.TorusGeometry(0.42, 0.08, 10, 24, Math.PI),
  dome: () => new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  bowl: () => new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
  plane: () => new THREE.PlaneGeometry(1, 1),
  star: () => flat(starPath(0.5, 0.22), 0.16),
  heart: () => flat(heartPath(), 0.18),
  shield: () => flat(shieldPath(), 0.14),
} as const;
export type Shape = keyof typeof SHAPES;

function starPath(R: number, r: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const q = i % 2 ? r : R;
    if (i) s.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    else s.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  s.closePath();
  return s;
}
function heartPath() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.45);
  s.bezierCurveTo(-0.75, 0.05, -0.45, 0.55, 0, 0.22);
  s.bezierCurveTo(0.45, 0.55, 0.75, 0.05, 0, -0.45);
  return s;
}
function shieldPath() {
  const s = new THREE.Shape();
  s.moveTo(0, 0.5);
  s.quadraticCurveTo(0.25, 0.36, 0.42, 0.36);
  s.quadraticCurveTo(0.44, -0.25, 0, -0.5);
  s.quadraticCurveTo(-0.44, -0.25, -0.42, 0.36);
  s.quadraticCurveTo(-0.25, 0.36, 0, 0.5);
  return s;
}
function flat(s: THREE.Shape, depth: number) {
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.04,
    bevelThickness: 0.04,
    bevelSegments: 2,
    curveSegments: 10,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

export interface Finish {
  glow?: number;
  metal?: number;
  rough?: number;
  clear?: number;
  flat?: boolean;
}
type V3 = readonly [number, number, number];

/** Shared shapes and materials for one scene; the stage frees them with the scene. */
export class Parts {
  private geo = new Map<string, THREE.BufferGeometry>();
  private mats = new Map<string, THREE.MeshStandardMaterial>();
  shape(k: Shape): THREE.BufferGeometry {
    let g = this.geo.get(k);
    if (!g) this.geo.set(k, (g = SHAPES[k]()));
    return g;
  }
  mat(color: string, f: Finish = {}): THREE.MeshStandardMaterial {
    const key = `${color}|${f.glow ?? 0}|${f.metal ?? 0}|${f.rough ?? 0.6}|${f.clear ?? 1}|${f.flat ? 1 : 0}`; // prettier-ignore
    let m = this.mats.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        metalness: f.metal ?? 0,
        roughness: f.rough ?? 0.6,
        flatShading: !!f.flat,
        ...(f.glow ? { emissive: color, emissiveIntensity: f.glow } : {}),
        ...(f.clear !== undefined && f.clear < 1 ? { transparent: true, opacity: f.clear } : {}),
      });
      this.mats.set(key, m);
    }
    return m;
  }
  /** One piece: shape, colour, place, size, turn. */
  one(k: Shape, color: string, at: V3 = [0, 0, 0], size: number | V3 = 1, turn: V3 = [0, 0, 0], f: Finish = {}) {
    const m = new THREE.Mesh(this.shape(k), this.mat(color, f));
    m.position.set(...at);
    if (typeof size === 'number') m.scale.setScalar(size);
    else m.scale.set(...size);
    m.rotation.set(...turn);
    m.castShadow = (f.clear ?? 1) === 1;
    m.receiveShadow = true;
    return m;
  } // prettier-ignore
  group(...parts: THREE.Object3D[]) {
    const g = new THREE.Group();
    g.add(...parts);
    return g;
  }
  /** A turned shape (vase, basket, piece) from its outline: [radius, height] from the bottom. */
  lathe(key: string, outline: readonly (readonly [number, number])[], around = 28) {
    const k = `lathe:${key}`;
    let g = this.geo.get(k);
    if (!g)
      this.geo.set(k, (g = new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), around))); // prettier-ignore
    return g;
  }
}

/** The usual light: sky and ground glow plus a sun that casts shadows over `size`. */
export function daylight(
  scene: THREE.Scene,
  o: { sky: string; ground: string; sun: string; power?: number; from?: V3; size?: number; map?: number },
) {
  const hemi = new THREE.HemisphereLight(o.sky, o.ground, 1.5);
  const sun = new THREE.DirectionalLight(o.sun, o.power ?? 2.4);
  sun.position.set(...(o.from ?? [6, 14, 9]));
  sun.castShadow = true;
  sun.shadow.mapSize.set(o.map ?? 1024, o.map ?? 1024);
  const n = o.size ?? 11;
  Object.assign(sun.shadow.camera, { left: -n, right: n, top: n, bottom: -n, near: 1, far: 60 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);
  return { hemi, sun };
} // prettier-ignore

/** A sky that fades from one colour to the next. */
export function skyTexture(stops: readonly string[]) {
  return canvasTexture(4, 256, (g) => {
    const f = g.createLinearGradient(0, 0, 0, 256);
    stops.forEach((s, i) => f.addColorStop(i / Math.max(1, stops.length - 1), s));
    g.fillStyle = f;
    g.fillRect(0, 0, 4, 256);
  });
}

/** Snow, petals or sparks that keep drifting down through a box around the origin. */
export function drift(n: number, box: V3, color: string, size: number, seed = 1) {
  const pos = new Float32Array(n * 3);
  const v = new Float32Array(n);
  let q = seed * 9301;
  const r = () => (q = (q * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    pos.set([(r() - 0.5) * box[0], r() * box[1], (r() - 0.5) * box[2]], i * 3);
    v[i] = 0.5 + r();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dot = canvasTexture(32, 32, (c) => {
    c.fillStyle = '#fff';
    c.beginPath();
    c.arc(16, 16, 13, 0, 7);
    c.fill();
  });
  const points = new THREE.Points(
    g,
    new THREE.PointsMaterial({ color, size, map: dot, transparent: true, opacity: 0.85, depthWrite: false }),
  ); // prettier-ignore
  points.frustumCulled = false;
  return {
    points,
    step(dt: number, time: number) {
      for (let i = 0; i < n; i++) {
        const j = i * 3;
        pos[j + 1]! -= v[i]! * dt * 0.9;
        pos[j]! += Math.sin(time / 900 + i) * dt * 0.25;
        if (pos[j + 1]! < 0) pos[j + 1] = box[1];
      }
      g.attributes.position!.needsUpdate = true;
    },
  };
}
