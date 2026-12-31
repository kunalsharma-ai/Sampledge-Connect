import { THREE } from '@sampledge/game-boards/three';

/** Small tools the hand-drawn animals are made of (docs/ocean-explorer.md → Animals). */
export type V3 = [number, number, number];
/** One ring of a body: how far along (head = +x), half height, half width, how far up. */
export type Ring = [x: number, high: number, wide: number, up?: number];
type Paint = (along: number, round: number, out: THREE.Color) => void;

const smooth = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
export { smooth };

/** A smooth skin over rings; `paint` colours it: along 0..1 head to tail, round −1 belly..1 back. */
export function body(rings: Ring[], paint: Paint, long = 48, around = 28) {
  const curve = (k: number) => new THREE.CatmullRomCurve3(rings.map((r) => new THREE.Vector3(r[0], r[k] ?? 0, 0)), false, 'centripetal'); // prettier-ignore
  const [high, wide, up] = [curve(1), curve(2), curve(3)];
  const at: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i <= long; i++) {
    const t = i / long;
    const [h, w, u] = [high.getPoint(t), wide.getPoint(t), up.getPoint(t)];
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2;
      at.push(h.x, Math.max(0.0004, h.y) * Math.sin(a) + u.y, Math.max(0.0004, w.y) * Math.cos(a));
      paint(t, Math.sin(a), c);
      colours.push(c.r, c.g, c.b);
      if (i < long && j < around) {
        const k = i * (around + 1) + j;
        index.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1);
      }
    }
  }
  return geometry(at, colours, index);
}
export function geometry(at: number[], colours: number[], index: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
export function tinted(g: THREE.BufferGeometry, hex: string, tip = hex, axis: 0 | 1 | 2 = 0) {
  const p = g.attributes.position as THREE.BufferAttribute;
  g.computeBoundingBox();
  const [lo, hi] = [g.boundingBox!.min.getComponent(axis), g.boundingBox!.max.getComponent(axis)];
  const [a, b, c] = [new THREE.Color(hex), new THREE.Color(tip), new THREE.Color()];
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    c.copy(a)
      .lerp(b, (p.getComponent(i, axis) - lo) / Math.max(1e-6, hi - lo))
      .toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}
/** A fin: a flat outline with a rounded edge, lying in the x–y plane. */
export function fin(points: [number, number][], hex: string, tip = hex, thick = 0.03) {
  const s = new THREE.Shape();
  s.moveTo(...points[0]!);
  s.splineThru(points.slice(1).map((p) => new THREE.Vector2(...p)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: thick * 0.7, bevelSize: thick * 0.7, bevelSegments: 2, curveSegments: 10 }); // prettier-ignore
  g.translate(0, 0, -thick / 2);
  return tinted(g, hex, tip, 1);
}
export function arm(points: V3[], from: number, to: number, hex: string, tip = hex, long = 26) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const around = 7;
  const g = new THREE.TubeGeometry(curve, long, 1, around, false);
  const p = g.attributes.position as THREE.BufferAttribute;
  const c = new THREE.Vector3();
  const colours: number[] = [];
  const [a, b, mix] = [new THREE.Color(hex), new THREE.Color(tip), new THREE.Color()];
  for (let i = 0; i <= long; i++) {
    const t = i / long;
    curve.getPointAt(t, c);
    const r = from + (to - from) * t;
    for (let j = 0; j <= around; j++) {
      const k = i * (around + 1) + j;
      p.setXYZ(k, c.x + (p.getX(k) - c.x) * r, c.y + (p.getY(k) - c.y) * r, c.z + (p.getZ(k) - c.z) * r); // prettier-ignore
      mix.copy(a).lerp(b, t);
      colours.push(mix.r, mix.g, mix.b);
    }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  g.computeVertexNormals();
  return g;
}
export const ball = (r: number, at: V3, hex: string, squash: V3 = [1, 1, 1]) =>
  tinted(new THREE.SphereGeometry(r, 18, 14).scale(...squash).translate(...at), hex);

/** How something moves: a wave that runs from `rest` to the end `far` along x (or y). */
export interface Wave {
  /** 1 = up and down (whales), 2 = side to side (fish). */
  to: 1 | 2;
  along?: 'x' | 'y';
  rest: number;
  far: number;
  size: number;
  speed: number;
  length: number;
}
export interface Skin {
  rough?: number;
  /** Lights itself, 0..1. */
  glow?: number;
  see?: number;
  wave?: Wave;
}
/** Every animal's clock. */
export const seconds = { value: 0 };
export function skin(s: Skin = {}) {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: s.rough ?? 0.6, metalness: 0, side: THREE.DoubleSide,
    transparent: s.see !== undefined, opacity: s.see ?? 1, depthWrite: s.see === undefined,
  }); // prettier-ignore
  const w = s.wave;
  const glow = (s.glow ?? 0).toFixed(3);
  m.onBeforeCompile = (x) => {
    x.uniforms.seconds = seconds;
    if (w) {
      const a = w.along ?? 'x';
      x.vertexShader = `uniform float seconds;\n${x.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        { float k = clamp((position.${a} - (${w.rest.toFixed(3)})) / (${(w.far - w.rest).toFixed(3)}), 0.0, 1.0);
          transformed.${w.to === 1 ? 'y' : 'z'} += sin(seconds * ${w.speed.toFixed(3)} - k * ${w.length.toFixed(3)}) * k * k * ${w.size.toFixed(3)}; }`,
      );
    }
    x.fragmentShader = x.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ${glow};`,
    );
  };
  m.customProgramCacheKey = () => JSON.stringify([w ?? 0, glow]);
  return m;
}
/** A soft round light that needs no lamp. */
export function halo(hex: string, size: number, at: V3, strength = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot(), color: hex, transparent: true, opacity: strength, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); // prettier-ignore
  s.scale.setScalar(size);
  s.position.set(...at);
  return s;
}
let round: THREE.CanvasTexture | null = null;
export function dot() {
  if (round) return round;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, 'rgba(255,255,255,1)');
  f.addColorStop(0.25, 'rgba(255,255,255,.5)');
  f.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  round = new THREE.CanvasTexture(c);
  return round;
}
export function dropShared() {
  round?.dispose();
  round = null;
}
