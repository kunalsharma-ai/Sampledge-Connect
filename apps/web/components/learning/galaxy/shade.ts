import { learnDice } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';

/** What every picture of Galaxy Explorer is made of: glowing points, stars with a surface, the sky. */
export interface Mark {
  at: THREE.Vector3;
  text: string;
  /** Shown first, also when names are off. */
  strong?: boolean;
}
export interface Frame {
  /** What the camera turns round, and how much of the world must fit from there to the edge. */
  pivot: THREE.Vector3;
  half: number;
  /** Added to the turning of the person's own hand. */
  yaw?: number;
  /** An exact distance and opening instead of a fitting one. */
  dist?: number;
  fov?: number;
}
export interface Model {
  group: THREE.Group;
  yaw: number;
  pitch: number;
  /** How far it may be turned to each side. Relief made from one picture has no back. */
  side?: number;
  turns: boolean;
  /** Brings its own sky instead of the stars. */
  day?: boolean;
  /** The lowest the eye may go, so that it stays above the ground. */
  low?: number;
  /** The nearest the eye may come to the pivot. */
  closest?: number;
  frame(t: number, aspect: number): Frame;
  /** Where on its slider it stands, 0 to 1. */
  set?(t: number): void;
  tick(time: number, camera: THREE.PerspectiveCamera, renderer: THREE.WebGLRenderer): void;
  marks(): Mark[];
  /** A number or a few words about where it stands on its slider. */
  say?(): string;
  dispose?(): void;
}
export type Dice = () => number;
export const dice = learnDice;
export const bell = (d: Dice) => (d() + d() + d() + d() - 2) * 0.86;
export const smooth = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export interface Dots {
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  at: THREE.BufferAttribute;
  u: Record<string, { value: number }>;
}
/** Glowing points. `tints` are 0 to 255 as in a picture, `look` holds size in the world and strength. */
export function glow(at: Float32Array, tints: Uint8Array, look: Float32Array, o: { dark?: boolean; still?: boolean } = {}): Dots {
  const g = new THREE.BufferGeometry();
  const place = new THREE.BufferAttribute(at, 3);
  g.setAttribute('position', place);
  g.setAttribute('tint', new THREE.BufferAttribute(tints, 3, true));
  g.setAttribute('look', new THREE.BufferAttribute(look, 2));
  const u = { px: { value: 900 }, gain: { value: 1 }, big: { value: 1 }, time: { value: 0 }, most: { value: 90 } };
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true, depthWrite: false, depthTest: false,
    blending: o.dark ? THREE.NormalBlending : THREE.AdditiveBlending,
    vertexShader: `attribute vec3 tint; attribute vec2 look; uniform float px, big, most, gain, time; varying vec4 c;
void main() {
  vec4 v = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * v;
  float s = look.x * big * px / max(-v.z, 1e-6);
  // Smaller than a pixel: as faint as it would be.
  float full = max(s, 1.6);
  gl_PointSize = min(full, most);
  float k = look.y * gain * (s * s) / (full * full);
  ${o.still ? '' : 'k *= 0.94 + 0.06 * sin(time * 1.3 + position.x * 61.0 + position.y * 47.0);'}
  // Points that come very close to the eye fade, so nobody flies into a wall of light.
  k *= smoothstep(0.0, 1.0, most * 2.2 / max(s, 1.0) - 0.35);
  c = vec4(tint, k);
}`,
    fragmentShader: `varying vec4 c; void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0) discard; float k = (1.0 - r) * (1.0 - r); gl_FragColor = vec4(${o.dark ? 'c.rgb' : 'c.rgb * c.rgb'}, c.a * k); }`,
  }));
  points.frustumCulled = false;
  if (o.dark) points.renderOrder = 2;
  return { points, at: place, u };
} // prettier-ignore

const NOISE = `float h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < OCT; i++) { s += a * n3(p); p = p * 2.07 + 3.1; a *= 0.5; } return s; }`;
export const noise = (octaves: number) => NOISE.replace('OCT', String(octaves));

export interface Sun {
  group: THREE.Group;
  /** Radius, colour, how strong its shine is, how large its bubbles are (1 = fine). */
  set(r: number, tint: THREE.Color, shine?: number, bubbles?: number): void;
  tick(time: number): void;
}
let halo: THREE.Texture | null = null;
const haloMap = () => {
  if (halo) return halo;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [k, a] of [[0, 1], [0.18, 0.62], [0.36, 0.26], [0.6, 0.07], [1, 0]] as const) f.addColorStop(k, `rgba(255,255,255,${a})`); // prettier-ignore
  g.fillStyle = f;
  g.fillRect(0, 0, 128, 128);
  return (halo = new THREE.CanvasTexture(c));
};
export const dropHalo = () => {
  halo?.dispose();
  halo = null;
};
export const spark = (tint: string, size: number) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloMap(), color: tint, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); // prettier-ignore
  s.scale.setScalar(size);
  return s;
};
/** A star: boiling surface, darker towards its edge, with a shine round it. */
export function sun(light: boolean): Sun {
  const u = { tint: { value: new THREE.Color() }, time: { value: 0 }, fine: { value: 1 } };
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(1, light ? 48 : 96, light ? 32 : 64),
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: `varying vec3 vP, vN, vE; void main() { vP = position; vec4 v = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = -v.xyz; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform vec3 tint; uniform float time, fine; varying vec3 vP, vN, vE; ${noise(light ? 3 : 5)}
void main() {
  float edge = max(dot(normalize(vN), normalize(vE)), 0.0);
  vec3 p = vP * mix(2.2, 11.0, fine);
  float a = fbm(p + vec3(0.0, time * 0.05, 0.0));
  float b = fbm(p * 2.3 + a * 2.0 - time * 0.04);
  float k = 0.62 + 0.62 * b + 0.25 * (a - 0.5);
  k -= 0.4 * smoothstep(0.63, 0.75, fbm(vP * 2.6 + 9.0));
  vec3 c = tint * k * (0.42 + 0.74 * pow(edge, 0.6));
  c += tint * tint * pow(max(k - 0.78, 0.0), 1.4) * 1.3 + vec3(0.12) * pow(edge, 2.0);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
    }),
  );
  const shine = spark('#ffffff', 1);
  const group = new THREE.Group();
  group.add(shine, ball);
  return {
    group,
    set(r, tint, k = 1, bubbles = 1) {
      ball.scale.setScalar(r);
      ball.visible = r > 0.0001;
      u.tint.value.copy(tint);
      u.fine.value = bubbles;
      shine.material.color.copy(tint);
      shine.material.opacity = Math.min(1, 0.75 * k);
      shine.visible = k > 0.01;
      shine.scale.setScalar(r * 4.6 * (0.7 + 0.3 * k));
    },
    tick(time) {
      u.time.value = time;
      ball.rotation.y = time * 0.04;
    },
  };
}

/** Far stars and small far galaxies all round. Drawn, not a map. */
export function sky(light: boolean) {
  const d = dice('far away');
  const n = light ? 1400 : 3600;
  const at = new Float32Array(n * 3);
  const tint = new Uint8Array(n * 3);
  const look = new Float32Array(n * 2);
  const HUES = [[190, 208, 255], [255, 255, 255], [255, 226, 190], [255, 200, 160]] as const;
  for (let i = 0; i < n; i++) {
    const z = d() * 2 - 1;
    const a = d() * 6.2832;
    const s = Math.sqrt(1 - z * z);
    at.set([s * Math.cos(a), z, s * Math.sin(a)], i * 3);
    tint.set(HUES[Math.floor(d() * 4)]!, i * 3);
    look.set([0.0011 + 0.0042 * d() ** 9, 0.25 + 0.6 * d() ** 2], i * 2);
  }
  const far = glow(at, tint, look);
  far.points.renderOrder = -5;
  return far;
} // prettier-ignore
