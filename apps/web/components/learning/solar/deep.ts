import { SPACE_PLACES, learnDice, learnFile } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { toPlane } from '@/lib/solar-sky';
import { eclipseOf, eclipsesAfter } from '@/lib/eclipses';
import { colour, place, type Maps } from './balls';
import { eclipseScene, type EclipseClock } from './eclipse';
import { BALL_FRAG, BALL_VERT, DISK_FRAG, DISK_VERT, HALO_FRAG, NOISE } from './shaders';
import { PHOTOS } from './maps';
import { makeTail } from './tail';

/**
 * Beyond the solar system (docs/solar-system.md → Beyond): the Milky Way with its arms where they
 * have been measured, known objects in their real direction, and models of things too far or too
 * strange to photograph from all sides. One scene is built at a time and freed when another opens.
 */
export type DeepView = 'galaxy' | 'universe' | 'model' | 'eclipse';
export interface DeepLabel {
  id?: string;
  text: string;
  x: number;
  y: number;
  fill: string;
  size?: number;
  r?: number;
  dot?: boolean;
}
interface Mark {
  id?: string;
  text: string;
  at: THREE.Vector3;
  fill: string;
  r?: number;
  dot?: boolean;
  /** Not in sight now. */
  off?: boolean;
}
interface Scene {
  group: THREE.Group;
  size: number;
  near: number;
  lift: number;
  range: [number, number];
  marks: Mark[];
  tick?: (dt: number, time: number, dist: number, camera: THREE.PerspectiveCamera) => void;
}
const RAD = Math.PI / 180;
type Dice = () => number;
const bell = (d: Dice) => (d() + d() + d() + d() - 2) * 0.86;

/** Glowing points with their own colour and size; `mode` 1 = blown outwards, 2 = circling. */
function cloud(n: number, one: (i: number) => [x: number, y: number, z: number, tint: string, size: number, k: number], o: { dots: { value: number }; dark?: boolean; mode?: number }) {
  const at = new Float32Array(n * 3);
  const tint = new Float32Array(n * 3);
  const look = new Float32Array(n * 2);
  const seen = new Map<string, THREE.Color>();
  for (let i = 0; i < n; i++) {
    const [x, y, z, hex, size, k] = one(i);
    if (!seen.has(hex)) seen.set(hex, colour(hex));
    const c = seen.get(hex)!;
    at.set([x, y, z], i * 3);
    tint.set([c.r, c.g, c.b], i * 3);
    look.set([size, k], i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
  g.setAttribute('look', new THREE.BufferAttribute(look, 2));
  const time = { value: 0 };
  const scale = { value: 900 };
  const p = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      vertexShader: `attribute vec3 tint; attribute vec2 look; uniform float dots; uniform float time; uniform float scale; varying vec3 vC; varying float vK;
void main() {
  vec3 p = position;
  vK = look.y;
  ${o.mode === 1 ? 'float s = fract(time * 0.05 + 0.15); p *= 0.25 + s * 1.15; vK *= smoothstep(1.0, 0.45, s) * smoothstep(0.0, 0.05, s);' : ''}
  ${o.mode === 2 ? 'float a = time * 0.5 / pow(max(length(p.xz), 0.2), 1.5); p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;' : ''}
  vC = tint;
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * v;
  gl_PointSize = clamp(look.x * scale / max(-v.z, 0.01), 1.0, 110.0) * dots;
}`,
      fragmentShader: `varying vec3 vC; varying float vK; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float k = exp(-r * r * 3.4) * (1.0 - r * r); gl_FragColor = vec4(vC, k * vK); }`,
      uniforms: { dots: o.dots, time, scale },
      transparent: true,
      depthWrite: false,
      blending: o.dark ? THREE.NormalBlending : THREE.AdditiveBlending,
    }),
  );
  p.frustumCulled = false;
  if (o.dark) p.renderOrder = 4;
  return { p, time };
} // prettier-ignore

// ─── the Milky Way ──────────────────────────────────────────────────────────

/** kpc from the centre, and the angle from the line to the Sun, seen from the north. */
const onDisk = (r: number, beta: number, y = 0) =>
  new THREE.Vector3(-r * Math.sin(beta), y, r * Math.cos(beta));
export const SUN_KPC = 8.18;
/** Where each arm has been measured to run: a point on it and its pitch (after Reid et al. 2019). */
const ARMS = [
  { id: 'norma', name: 'Norma and Outer Arm', r: 4.46, beta: 18, pitch: 13, strong: 0.62 },
  { id: 'scutum', name: 'Scutum–Centaurus Arm', r: 4.91, beta: 23, pitch: 13.1, strong: 1 },
  { id: 'sagittarius', name: 'Sagittarius–Carina Arm', r: 6.04, beta: 24, pitch: 12, strong: 0.7 },
  { id: 'perseus', name: 'Perseus Arm', r: 8.87, beta: 40, pitch: 9.5, strong: 1 },
] as const;
const armAt = (a: { r: number; beta: number; pitch: number }, r: number) =>
  a.beta * RAD - Math.log(r / a.r) / Math.tan(a.pitch * RAD);

/** The glow between the single stars. */
function disk(arms: readonly { r: number; beta: number; pitch: number; strong: number }[], light: boolean, strong = 1) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(16.5, 64).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      defines: { ARMS: arms.length, OCTAVES: light ? 3 : 5 },
      vertexShader: DISK_VERT,
      fragmentShader: DISK_FRAG,
      uniforms: {
        arms: { value: arms.map((a) => new THREE.Vector4(a.r, a.beta * RAD, 1 / Math.tan(a.pitch * RAD), a.strong)) },
        strong: { value: strong },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  );
  m.renderOrder = -1;
  return m;
} // prettier-ignore

function galaxy(light: boolean, dots: { value: number }): Scene {
  const d = learnDice('milky way');
  const group = new THREE.Group();
  const n = light ? 9000 : 42000;
  const BLUE = ['#a9c6ff', '#c9dcff', '#ffffff', '#ffe6c4', '#8fb4ff'];
  const stars = cloud(
    n,
    (i) => {
      const kind = i / n;
      if (kind < 0.2) {
        // The bar and the bulge: old, yellowish stars.
        const long = bell(d) * 2.5;
        const across = bell(d) * 0.95 * Math.exp(-Math.abs(long) * 0.12);
        const t = 28 * RAD;
        return [-(long * Math.sin(t) + across * Math.cos(t)), bell(d) * 0.85 * Math.exp(-Math.abs(long) * 0.35), long * Math.cos(t) - across * Math.sin(t), d() < 0.7 ? '#ffd9a0' : '#ffc27a', 0.045, 0.3];
      }
      if (kind < 0.42) {
        const r = Math.min(16, -Math.log(1 - d() * 0.99) * 3.6 + 1);
        const p = onDisk(r, d() * 6.2832, bell(d) * 0.13);
        return [p.x, p.y, p.z, d() < 0.5 ? '#ffe3bd' : '#cbd8ff', 0.036, 0.22];
      }
      if (kind < 0.47) {
        // The short branch we live in.
        const b = (-26 + d() * 72) * RAD;
        const r = 8.26 * Math.exp(-(b - 9 * RAD) * Math.tan(11.4 * RAD)) + bell(d) * 0.24;
        const p = onDisk(r, b, bell(d) * 0.07);
        return [p.x, p.y, p.z, d() < 0.08 ? '#ff7fb0' : BLUE[Math.floor(d() * 5)]!, 0.046, 0.4];
      }
      let a = ARMS[Math.floor(d() * 4)]!;
      while (d() > a.strong) a = ARMS[Math.floor(d() * 4)]!;
      const r0 = 3.1 + d() ** 0.85 * 12;
      const r = r0 + bell(d) * (0.22 + r0 * 0.035);
      const p = onDisk(r, armAt(a, r0) + bell(d) * 0.05, bell(d) * 0.08);
      const pink = d() < 0.045;
      return [p.x, p.y, p.z, pink ? '#ff6fa6' : BLUE[Math.floor(d() * 5)]!, pink ? 0.13 : 0.05, (pink ? 0.4 : 0.42) * Math.exp(-r0 * 0.05)];
    },
    { dots },
  ); // prettier-ignore
  /** Dust on the inner edge of the arms, which dims the stars behind it. */
  const dust = cloud(
    light ? 700 : 3000,
    () => {
      const a = ARMS[Math.floor(d() * 4)]!;
      const r = 3.2 + d() * 8.5;
      const p = onDisk(r - 0.3 + bell(d) * 0.12, armAt(a, r), bell(d) * 0.05);
      return [p.x, p.y, p.z, '#0d0a12', 0.24, 0.2];
    },
    { dots, dark: true },
  );
  const haze = cloud(1, () => [0, 0, 0, '#ffcf8f', 5.2, 0.6], { dots });
  const globulars = cloud(
    157,
    () => {
      const r = 2 + 24 * d() ** 2.4;
      const z = d() * 2 - 1;
      const a = d() * 6.2832;
      const s = Math.sqrt(1 - z * z);
      return [r * s * Math.cos(a), r * z, r * s * Math.sin(a), '#ffe7b0', 0.12, 0.85];
    },
    { dots },
  );
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(27, 40, 28),
    new THREE.ShaderMaterial({
      vertexShader: `varying vec3 vN; varying vec3 vE; void main() { vN = normalize(mat3(modelViewMatrix) * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); vE = -normalize(p.xyz); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec3 vN; varying vec3 vE; void main() { float k = pow(1.0 - abs(dot(normalize(vN), vE)), 3.0); gl_FragColor = vec4(0.45, 0.42, 0.95, k * 0.22); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    }),
  );
  group.add(halo, disk(ARMS, light), haze.p, stars.p, dust.p, globulars.p);
  const us = onDisk(SUN_KPC, 0, 0.02);
  const mark = (id: string, text: string, at: THREE.Vector3, fill = '#b9c5e6', dot = false): Mark => ({ id, text, at, fill, dot }); // prettier-ignore
  return {
    group,
    size: 15,
    near: 1.1,
    lift: 0.85,
    range: [0.5, 95],
    marks: [
      { ...mark('mw-sun', 'Solar System: you are here', us, '#ffc857', true) },
      mark('mw-centre', 'Galactic centre', new THREE.Vector3(0, 0.1, 0), '#ffe2b0', true),
      mark('mw-bar', 'Bar and bulge', onDisk(3.6, 205 * RAD), '#ffd9a0'),
      mark('mw-spur', 'Orion Spur', onDisk(7.35, 38 * RAD), '#8fd3ff'),
      ...ARMS.map((a, i) => {
        const r = [12.4, 9.6, 9.3, 10.7][i]!;
        return mark(`mw-${a.id}`, a.name, onDisk(r, armAt(a, r)), '#a9c6ff');
      }),
      mark('mw-dust', 'Interstellar dust', onDisk(5.4, armAt(ARMS[1], 5.8)), '#c8a58c'),
      mark('mw-nursery', 'Star-forming regions', onDisk(7.6, armAt(ARMS[2], 7.6)), '#ff9cc4'),
      mark('mw-disk', 'Galactic disk', onDisk(14.6, 100 * RAD), '#cbd8ff'),
      mark('mw-halo', 'Galactic halo', new THREE.Vector3(-14, 17, -8), '#b0a8ff'),
      mark('mw-globulars', 'Globular clusters', new THREE.Vector3(9, 8.5, 5), '#ffe7b0'),
    ],
    tick: (_dt, _t, dist) => {
      // Near us at first, then the whole galaxy moves to the middle.
      const k = Math.max(0, Math.min(1, (dist - 2.5) / 22));
      const s = k * k * (3 - 2 * k);
      group.position.copy(us).multiplyScalar(-(1 - s));
    },
  };
}

// ─── known objects in their real direction ──────────────────────────────────

/** Every step outwards is ten times farther. */
export const stepOut = (ly: number) => 4 * (Math.log10(ly) - 2.35);
function universe(light: boolean, dots: { value: number }): Scene {
  const group = new THREE.Group();
  const d = learnDice('universe');
  const eq = (ra: number, dec: number, r: number) =>
    place(toPlane(Math.cos(ra * RAD) * Math.cos(dec * RAD), Math.sin(ra * RAD) * Math.cos(dec * RAD), Math.sin(dec * RAD))).multiplyScalar(r); // prettier-ignore
  const edge = stepOut(46.5e9);
  const crowd = cloud(
    light ? 1400 : 5200,
    () => {
      const z = d() * 2 - 1;
      const a = d() * 6.2832;
      const r = 17 + d() ** 0.7 * (edge - 17.5);
      const s = Math.sqrt(1 - z * z);
      return [r * s * Math.cos(a), r * z, r * s * Math.sin(a), ['#ffe0b8', '#c6d6ff', '#ffc9a0', '#ffffff'][Math.floor(d() * 4)]!, 0.06 + d() * 0.09, 0.55];
    },
    { dots },
  ); // prettier-ignore
  const home = cloud(
    light ? 900 : 2600,
    () => {
      const r = d() ** 0.7 * 1.5;
      const a = Math.floor(d() * 2) * Math.PI - Math.log(r + 0.12) * 3.4 + bell(d) * 0.5;
      return [r * Math.cos(a), bell(d) * 0.05, r * Math.sin(a), r < 0.4 ? '#ffd9a0' : '#bcd0ff', 0.03, 0.6];
    },
    { dots },
  ); // prettier-ignore
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(edge, 48, 32),
    new THREE.ShaderMaterial({
      defines: { OCTAVES: light ? 3 : 4 },
      vertexShader: BALL_VERT,
      fragmentShader: `varying vec3 vN; varying vec3 vP; varying vec3 vO; varying vec2 vMap; ${NOISE} void main() { float k = pow(1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vP))), 1.6); float m = fbm(vO * 16.0); gl_FragColor = vec4(mix(vec3(0.16, 0.30, 0.85), vec3(1.0, 0.55, 0.24), smoothstep(0.35, 0.65, m)), k * k * 0.34); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    }),
  );
  group.add(shell, crowd.p, home.p);
  const marks: Mark[] = [
    {
      id: 'milky-way',
      text: 'Milky Way',
      at: new THREE.Vector3(0, 0.1, 0),
      fill: '#ffe2b0',
      r: 16,
    },
    { id: 'cmb', text: 'Cosmic background radiation', at: new THREE.Vector3(0, edge, 0), fill: '#ffb48a' }, // prettier-ignore
  ];
  const loader = new THREE.TextureLoader();
  const photos: THREE.Mesh[] = [];
  for (const p of SPACE_PLACES) {
    if (!p.sky || !p.ly) continue;
    const at = eq(p.sky[0], p.sky[1], stepOut(p.ly));
    const size = p.ly > 1e6 ? 2.5 : 1.25;
    marks.push({ id: p.id, text: p.name, at, fill: p.colour, r: 13, dot: false });
    const m = new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vAt; void main() { vAt = uv; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); gl_Position = projectionMatrix * (c + vec4(position.xy, 0.0, 0.0)); }`,
      fragmentShader: `uniform sampler2D map; uniform float on; uniform vec3 tint; varying vec2 vAt; void main() { float r = length(vAt - 0.5) * 2.0; float k = smoothstep(1.0, 0.55, r); vec3 c = mix(tint * exp(-r * r * 5.0), texture2D(map, vAt).rgb, on); gl_FragColor = vec4(c * k, 1.0); }`,
      uniforms: { map: { value: null }, on: { value: 0 }, tint: { value: colour(p.colour) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m);
    photo.position.copy(at);
    photo.frustumCulled = false;
    photos.push(photo);
    group.add(photo);
    if (PHOTOS[p.id])
      loader.load(learnFile(`/learn/pics/${PHOTOS[p.id]}.webp`), (t) => {
        t.colorSpace = THREE.NoColorSpace;
        m.uniforms.map!.value = t;
        m.uniforms.on!.value = 1;
        group.userData.free = [...((group.userData.free as THREE.Texture[]) ?? []), t];
      });
  }
  return { group, size: 15, near: 6, lift: 0.35, range: [2.5, 130], marks };
}

// ─── models ─────────────────────────────────────────────────────────────────

const HOLE_VERT = `varying vec2 vAt; void main() { vAt = position.xy; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); gl_Position = projectionMatrix * (c + vec4(position.xy, 0.0, 0.0)); }`;
/** Follows light past a black hole that does not turn, step by step (radius of the hole = 1). */
const HOLE_FRAG = `uniform float time; uniform mat3 look; varying vec2 vAt; ${NOISE}
void main() {
  vec3 p = look * vec3(vAt, 26.0);
  vec3 v = look * vec3(0.0, 0.0, -1.0);
  vec3 h = cross(p, v);
  float h2 = dot(h, h);
  vec3 c = vec3(0.0);
  float seen = 1.0;
  float far = 0.0;
  p += v * 14.0;
  for (int i = 0; i < STEPS; i++) {
    float r = length(p);
    float s = clamp((r - 0.9) * 0.16, 0.03, 0.9);
    vec3 q = p + v * s;
    v += -1.5 * h2 * p / pow(r, 5.0) * s;
    if (p.y * q.y < 0.0) {
      vec3 x = mix(p, q, p.y / (p.y - q.y));
      float d = length(x);
      if (d > 2.7 && d < 9.0) {
        float a = atan(x.z, x.x) + time * 1.9 / pow(d, 1.5) * 2.0;
        float gas = fbm(vec3(cos(a) * d * 0.9, d * 2.6, sin(a) * d * 0.9));
        // The side that comes towards us shines brighter.
        float beam = pow(1.0 + 0.55 * dot(normalize(cross(vec3(0.0, 1.0, 0.0), x)), -normalize(v)) / sqrt(d * 0.42), 3.0);
        float k = smoothstep(2.7, 3.3, d) * smoothstep(9.0, 5.0, d) * (0.25 + gas * 1.35);
        c += seen * k * beam * mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.90, 0.72), smoothstep(6.0, 2.9, d)) * 0.9;
        seen *= 1.0 - k * 0.6;
      }
    }
    p = q;
    if (r < 1.0) { seen = 0.0; break; }
    if (r > 30.0) break;
  }
  float edge = smoothstep(12.0, 8.5, length(vAt));
  float shade = 1.0 - seen;
  gl_FragColor = vec4(c, clamp(max(shade, dot(c, vec3(0.5))), 0.0, 1.0) * edge);
}`;

function drawnBall(deepHex: string, tintHex: string, light: boolean, air = 0) {
  const none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  none.needsUpdate = true;
  const n = () => ({ value: none });
  const f = (value: number) => ({ value });
  const uniforms = {
    map: n(), night: n(), clouds: n(), ring: n(), sun: { value: new THREE.Vector3(1, 0.2, 0.4).normalize() },
    centre: { value: new THREE.Vector3() }, pole: { value: new THREE.Vector3(0, 1, 0) }, ringAt: { value: new THREE.Vector2(0, 1) },
    time: f(0), airTint: { value: colour(tintHex) }, deepTint: { value: colour(deepHex) }, midTint: { value: colour(tintHex) },
    air: f(air), hasMap: f(0), hasNight: f(0), hasClouds: f(0), hasRing: f(0), flow: f(0), dust: f(0), bump: f(0), fill: f(0.04), gain: f(1),
  }; // prettier-ignore
  const m = new THREE.ShaderMaterial({ defines: { OCTAVES: light ? 3 : 5 }, vertexShader: BALL_VERT, fragmentShader: BALL_FRAG, uniforms }); // prettier-ignore
  return { mesh: new THREE.Mesh(new THREE.SphereGeometry(1, light ? 32 : 64, light ? 24 : 44), m), uniforms }; // prettier-ignore
}

function model(id: string, light: boolean, dots: { value: number }): Scene {
  const group = new THREE.Group();
  const d = learnDice(id);
  const s: Scene = { group, size: 7, near: 3, lift: 0.45, range: [2, 60], marks: [] };
  const many = (n: number) => (light ? Math.round(n * 0.3) : n);
  const spiral = (n: number, tint = 1) =>
    cloud(
      many(n),
      (i) => {
        if (i % 4 === 0) {
          return [bell(d) * 1.1, bell(d) * 0.7, bell(d) * 1.1, '#ffd9a0', 0.07, 0.32 * tint];
        }
        const r = 0.7 + d() ** 0.8 * 5.6;
        const a = Math.floor(d() * 2) * Math.PI - Math.log(r) * 2.7 + bell(d) * 0.34;
        const hot = d() < 0.05;
        return [r * Math.cos(a) + bell(d) * 0.2, bell(d) * 0.1, r * Math.sin(a) + bell(d) * 0.2, hot ? '#ff7fb0' : d() < 0.6 ? '#a9c6ff' : '#ffffff', hot ? 0.16 : 0.07, 0.42 * tint];
      },
      { dots, mode: 0 },
    ); // prettier-ignore
  const add = (c: ReturnType<typeof cloud>) => {
    group.add(c.p);
    const was = s.tick;
    s.tick = (dt, t, dist, camera) => {
      was?.(dt, t, dist, camera);
      c.time.value = t;
    };
    return c;
  };
  const mark = (text: string, x: number, y: number, z: number, fill = '#b9c5e6') =>
    s.marks.push({ text, at: new THREE.Vector3(x, y, z), fill });
  switch (id) {
    case 'galaxies':
      add(spiral(9000)).p.position.set(-4.6, 0, 1.5);
      group.children[0]!.rotation.set(0.5, 0, 0.25);
      add(cloud(many(5000), () => { const r = d() ** 2 * 2.9; const z = d() * 2 - 1; const a = d() * 6.28; const q = Math.sqrt(1 - z * z); return [6 + r * 1.3 * q * Math.cos(a), r * z * 0.85, r * q * Math.sin(a) - 1, d() < 0.6 ? '#ffd3a0' : '#ffe8cc', 0.09, 0.4]; }, { dots })); // prettier-ignore
      add(cloud(many(2600), (i) => { const c = i % 5; return [0.6 + bell(d) * 1.5 + (c - 2) * 0.3, 4.3 + bell(d) * 0.8 + Math.sin(c * 2) * 0.5, bell(d) * 0.9, d() < 0.14 ? '#ff7fb0' : '#b5ccff', d() < 0.14 ? 0.16 : 0.08, 0.42]; }, { dots })); // prettier-ignore
      mark('Spiral', -4.6, -3, 1.5);
      mark('Elliptical', 6, -3.2, -1);
      mark('Irregular', 0.6, 6, 0);
      s.size = 9;
      break;
    case 'spiral':
      add(spiral(15000));
      break;
    case 'elliptical':
      add(cloud(many(12000), () => { const r = d() ** 2 * 6; const z = d() * 2 - 1; const a = d() * 6.28; const q = Math.sqrt(1 - z * z); return [r * 1.25 * q * Math.cos(a), r * z * 0.8, r * q * Math.sin(a), d() < 0.6 ? '#ffd3a0' : '#ffe8cc', 0.1, 0.36]; }, { dots })); // prettier-ignore
      s.lift = 0.15;
      break;
    case 'irregular':
      add(cloud(many(8000), (i) => { const c = i % 7; return [bell(d) * 2.6 + Math.sin(c * 3) * 1.3, bell(d) * 1 + Math.cos(c * 5) * 0.7, bell(d) * 1.8 + Math.sin(c * 7), d() < 0.12 ? '#ff7fb0' : d() < 0.6 ? '#a9c6ff' : '#ffe6c4', d() < 0.12 ? 0.2 : 0.08, 0.42]; }, { dots })); // prettier-ignore
      s.size = 5.5;
      break;
    case 'black-holes': {
      const look = { value: new THREE.Matrix3() };
      const time = { value: 0 };
      const m = new THREE.ShaderMaterial({
        defines: { OCTAVES: light ? 2 : 4, STEPS: light ? 70 : 150 },
        vertexShader: HOLE_VERT,
        fragmentShader: HOLE_FRAG,
        uniforms: { time, look },
        transparent: true,
        depthWrite: false,
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(26, 26), m);
      quad.frustumCulled = false;
      group.add(quad);
      s.tick = (_dt, t, _dist, camera) => {
        time.value = t;
        look.value.setFromMatrix4(camera.matrixWorld);
      };
      Object.assign(s, { size: 9.5, lift: 0.16, range: [14, 70] });
      break;
    }
    case 'neutron-stars': {
      const ball = drawnBall('#6fa8ff', '#f2f8ff', light, 1);
      ball.uniforms.fill.value = 0.9;
      const spin = new THREE.Group();
      const beam = new THREE.ShaderMaterial({
        vertexShader: `varying float vY; varying vec3 vN; varying vec3 vE; void main() { vY = uv.y; vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); vE = -normalize(p.xyz); gl_Position = projectionMatrix * p; }`,
        fragmentShader: `varying float vY; varying vec3 vN; varying vec3 vE; void main() { float k = pow(abs(dot(normalize(vN), vE)), 1.5) * pow(vY, 1.7); gl_FragColor = vec4(0.55, 0.8, 1.0, k * 0.65); }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      for (const up of [1, -1]) {
        const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.95, 8, 40, 1, true).translate(0, -4, 0), beam); // prettier-ignore
        cone.rotation.z = up > 0 ? Math.PI : 0;
        spin.add(cone);
      }
      const field: number[] = [];
      for (let k = 0; k < 10; k++)
        for (let i = 0; i < 48; i++)
          for (const j of [i, i + 1]) {
            const t = 0.3 + (j / 48) * (Math.PI - 0.6);
            const r = 4.2 * Math.sin(t) ** 2;
            const a = (k / 10) * 6.2832;
            field.push(
              r * Math.sin(t) * Math.cos(a),
              r * Math.cos(t),
              r * Math.sin(t) * Math.sin(a),
            );
          }
      spin.add(
        new THREE.LineSegments(
          new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(field, 3)),
          new THREE.LineBasicMaterial({ color: colour('#6f8dff'), transparent: true, opacity: 0.35 }),
        ),
      ); // prettier-ignore
      const lean = new THREE.Group();
      lean.add(spin);
      spin.rotation.z = 0.5;
      group.add(ball.mesh, lean);
      s.tick = (dt, t) => {
        lean.rotation.y += dt * 1.5;
        ball.uniforms.time.value = t;
      };
      mark('Neutron star, about 20 km wide', 0, -1.3, 0);
      mark('Beam of radio waves', -3.4, 6, 0, '#8fd3ff');
      s.lift = 0.12;
      break;
    }
    case 'supernovae':
      add(cloud(many(9000), () => { const z = d() * 2 - 1; const a = d() * 6.28; const q = Math.sqrt(1 - z * z); const lump = 1 + 0.28 * Math.sin(a * 5 + z * 9); const r = (4.6 + bell(d) * 0.7) * lump; return [r * q * Math.cos(a), r * z, r * q * Math.sin(a), ['#ff7a4a', '#ffd08a', '#7ab8ff', '#ff5a8a'][Math.floor(d() * 4)]!, 0.13, 0.5]; }, { dots, mode: 1 })); // prettier-ignore
      add(cloud(2, (i) => [0, 0, 0, '#dcecff', i ? 1.4 : 0.6, 0.8], { dots }));
      break;
    case 'star-clusters':
      add(cloud(many(8000), () => { const r = 5.4 * d() ** 2.4 + 0.05; const z = d() * 2 - 1; const a = d() * 6.28; const q = Math.sqrt(1 - z * z); return [r * q * Math.cos(a), r * z, r * q * Math.sin(a), ['#ffe7b0', '#ffd29a', '#fff6e0', '#bcd3ff'][Math.floor(d() * 4)]!, 0.045 + d() * 0.06, 0.8]; }, { dots, mode: 0 })); // prettier-ignore
      break;
    case 'nebulae':
      add(cloud(many(5200), () => { const a = d() * 6.28; const r = 1.8 + bell(d) * 1.6 + Math.sin(a * 3) * 0.8; const y = bell(d) * 2.1; return [r * Math.cos(a) * 1.5, y + Math.sin(a * 2), r * Math.sin(a), ['#ff5f8f', '#c86bff', '#5fb4ff', '#ff9a6a'][Math.floor((a / 6.29) * 4)]!, 0.55, 0.085]; }, { dots })); // prettier-ignore
      add(cloud(many(260), () => [bell(d) * 2.4, bell(d) * 1.8, bell(d) * 2, '#eaf2ff', 0.09, 0.95], { dots })); // prettier-ignore
      break;
    case 'exoplanets': {
      add(cloud(2, (i) => [0, 0, 0, i ? '#ff8a4a' : '#ffd0a0', i ? 2.2 : 1.1, 0.9], { dots }));
      // TRAPPIST-1: seven rocky planets, with their real order and periods in days.
      const T = [1.51, 2.42, 4.05, 6.1, 9.21, 12.35, 18.77];
      const L = 'bcdefgh';
      const each = T.map((days, i) => {
        const r = 1.4 + i * 0.85;
        const ball = drawnBall(['#5a3a2a', '#6b4a34', '#2c4a5e', '#1f5a6e', '#2a4c7a', '#4a5a72', '#5a6a80'][i]!, ['#d99a6a', '#e8b98a', '#9ad0e0', '#7fe0d8', '#9ac0ff', '#c0d0e8', '#dfe8f5'][i]!, true); // prettier-ignore
        ball.mesh.scale.setScalar(0.17);
        const pts = Array.from({ length: 97 }, (_, k) => new THREE.Vector3(r * Math.cos((k / 96) * 6.2832), 0, r * Math.sin((k / 96) * 6.2832))); // prettier-ignore
        group.add(ball.mesh, new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: colour('#ff9a5a'), transparent: true, opacity: 0.35 }))); // prettier-ignore
        const at = new THREE.Vector3();
        s.marks.push({ text: `TRAPPIST-1 ${L[i]}`, at, fill: '#ffd0a0', r: 6 });
        return { ball, r, days, at };
      });
      const was = s.tick;
      s.tick = (dt, t, dist, c) => {
        was?.(dt, t, dist, c);
        for (const p of each) {
          const a = (t * 1.6) / p.days + p.r * 3;
          p.at.set(p.r * Math.cos(a), 0, p.r * Math.sin(a));
          p.ball.mesh.position.copy(p.at);
          p.ball.uniforms.sun.value.copy(p.at).negate().normalize();
        }
      };
      break;
    }
    case 'dark-matter':
      add(spiral(8000));
      add(cloud(many(3800), () => { const r = 2 + d() ** 0.7 * 8; const z = d() * 2 - 1; const a = d() * 6.28; const q = Math.sqrt(1 - z * z); return [r * q * Math.cos(a), r * z, r * q * Math.sin(a), '#7b5cff', 0.55, 0.05]; }, { dots })); // prettier-ignore
      mark('What we can see', 0, -1.4, 5.5, '#ffe2b0');
      mark('Dark matter: worked out, never seen', 0, 7.4, 0, '#b7a4ff');
      s.size = 9;
      break;
    case 'dark-energy': {
      const net = add(cloud(many(4200), () => { const k = 1.7; const g = [bell(d), bell(d), bell(d)].map((x) => x * 3.6); const i = Math.floor(d() * 3); g[i] = Math.round(g[i]! / k) * k + bell(d) * 0.18; const j = (i + 1) % 3; g[j] = Math.round(g[j]! / k) * k + bell(d) * 0.18; return [g[0]!, g[1]!, g[2]!, d() < 0.3 ? '#ffd9a0' : '#9b8cff', 0.09, 0.6]; }, { dots })); // prettier-ignore
      const was = s.tick;
      s.tick = (dt, t, dist, c) => {
        was?.(dt, t, dist, c);
        const k = (t * 0.045) % 1;
        net.p.scale.setScalar(0.55 * Math.exp(k * k * 1.15));
        (net.p.material as THREE.ShaderMaterial).opacity = 1;
      };
      break;
    }
    case 'observable-universe':
    case 'cmb': {
      const ball = new THREE.Mesh(
        new THREE.SphereGeometry(4.4, 72, 48),
        new THREE.ShaderMaterial({
          defines: { OCTAVES: light ? 3 : 5 },
          vertexShader: BALL_VERT,
          fragmentShader: `varying vec3 vN; varying vec3 vP; varying vec3 vO; varying vec2 vMap; ${NOISE} void main() { float m = fbm(vO * 9.0) * 0.6 + fbm(vO * 26.0) * 0.4; vec3 c = mix(vec3(0.05, 0.12, 0.62), vec3(0.20, 0.72, 0.86), smoothstep(0.32, 0.47, m)); c = mix(c, vec3(1.0, 0.82, 0.30), smoothstep(0.46, 0.56, m)); c = mix(c, vec3(0.86, 0.18, 0.08), smoothstep(0.56, 0.68, m)); gl_FragColor = vec4(c * (0.55 + 0.5 * max(dot(normalize(vN), normalize(cameraPosition - vP)), 0.0)), 1.0); }`,
        }),
      );
      group.add(ball);
      s.size = 5;
      break;
    }
    case 'comet': {
      const nucleus = drawnBall('#2b2724', '#8a7f74', light);
      nucleus.mesh.scale.set(0.42, 0.26, 0.3);
      nucleus.uniforms.sun.value.set(-1, 0.1, 0.2).normalize();
      const coma = add(cloud(3, (i) => [0, 0, 0, ['#9ff0ff', '#bfffe9', '#ffffff'][i]!, [2.6, 1.3, 0.7][i]!, 0.42], { dots })); // prettier-ignore
      const tail = makeTail(light ? 1400 : 5200, dots, 4);
      tail.uniforms.away.value.set(1, -0.1, -0.2).normalize();
      tail.uniforms.back.value.set(0.1, 0.5, 0.9).normalize();
      tail.uniforms.size.value = 10;
      tail.uniforms.strong.value = 0.6;
      group.add(nucleus.mesh, tail.points);
      group.position.x = -3.2;
      const was = s.tick;
      s.tick = (dt, t, dist, c) => {
        was?.(dt, t, dist, c);
        tail.uniforms.time.value = t;
        nucleus.mesh.rotation.set(t * 0.12, t * 0.2, 0);
      };
      void coma;
      mark('Nucleus: ice and dust', 0, -0.7, 0, '#e9dccb');
      mark('Coma', -0.6, 1.2, 0, '#bff6ff');
      mark('Ion tail: gas, straight away from the Sun', 7.4, -1.7, -1.5, '#8fc8ff');
      mark('Dust tail: curved', 5.2, 1.4, 2.4, '#ffe6bd');
      mark('To the Sun', -4.4, 0.3, 0.8, '#ffc857');
      Object.assign(s, { size: 6, lift: 0.3, range: [2, 40] });
      break;
    }
    case 'meteor': {
      const ground = drawnBall('#0a2d55', '#2f7a68', light, 1);
      ground.uniforms.airTint.value = colour('#5aa9ff');
      ground.uniforms.sun.value.set(-0.9, 0.35, -0.7).normalize();
      ground.mesh.scale.setScalar(40);
      ground.mesh.position.set(0, -42.4, 0);
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(40.9, 96, 64),
        new THREE.ShaderMaterial({ vertexShader: BALL_VERT, fragmentShader: HALO_FRAG, uniforms: { sun: ground.uniforms.sun, airTint: { value: colour('#4aa8ff') }, air: { value: 1.2 } }, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      ); // prettier-ignore
      halo.position.copy(ground.mesh.position);
      group.add(ground.mesh, halo);
      // Dark in space, bright only between about 120 and 80 km: that light is the meteor.
      const rocks = Array.from({ length: light ? 5 : 11 }, (_, i) => {
        const m = new THREE.ShaderMaterial({
          vertexShader: `varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: `uniform float k; varying vec2 vAt; void main() { float w = abs(vAt.y - 0.5) * 2.0; float head = smoothstep(0.90, 1.0, vAt.x); float a = pow(vAt.x, 2.4) * smoothstep(1.0, 0.1, w / (0.18 + vAt.x * 0.8)); vec3 c = mix(vec3(0.30, 1.0, 0.72), vec3(1.0, 0.93, 0.75), vAt.x); gl_FragColor = vec4(c, (a * 0.85 + head * a) * k); }`,
          uniforms: { k: { value: 0 } },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
        });
        const streak = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.07).translate(-0.5, 0, 0), m);
        const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 0), new THREE.MeshBasicMaterial({ color: colour('#8d8378') })); // prettier-ignore
        group.add(streak, stone);
        return { streak, stone, m, at: i * 0.83 + d() * 2, every: 6 + d() * 4, x: (d() - 0.5) * 10, z: (d() - 0.6) * 6, big: i % 5 === 0 }; // prettier-ignore
      });
      s.tick = (_dt, t, _dist, camera) => {
        ground.uniforms.time.value = t;
        for (const r of rocks) {
          const k = ((t + r.at) % r.every) / r.every;
          const y = 5.2 - k * 11;
          const x = r.x + k * 6;
          const floor = Math.sqrt(Math.max(0, 40 * 40 - x * x - r.z * r.z)) - 42.4;
          const high = y - floor;
          const glow = Math.max(0, Math.min(1, (3 - high) / 0.8)) * Math.max(0, Math.min(1, (high - (r.big ? 0.05 : 1.1)) / 0.6)); // prettier-ignore
          r.stone.position.set(x, y, r.z);
          r.stone.visible = high > (r.big ? 0.05 : 1.2);
          r.streak.position.set(x, y, r.z);
          r.streak.quaternion.copy(camera.quaternion);
          r.streak.rotateZ(Math.atan2(-11, 6));
          r.streak.scale.set(r.big ? 4.4 : 2.9, r.big ? 4.6 : 2.4, 1);
          r.m.uniforms.k!.value = glow;
        }
      };
      mark('Meteoroid: a small rock in space', -4.2, 4.3, 0, '#d9cfc2');
      mark('Meteor: the glow in the air, about 80 to 120 km up', 2.6, 0.7, 0, '#a5f3d9');
      mark('Meteorite: a piece that reaches the ground', 0, -2.9, 1.6, '#ffc857');
      Object.assign(s, { size: 5.2, lift: 0.08, range: [6, 16] });
      break;
    }
  }
  return s;
}

export function createDeep(scene: THREE.Scene, o: { light: boolean; dots: { value: number }; still: boolean; maps: Maps }) {
  let now: (Scene & { view: DeepView; id?: string; clock?: EclipseClock }) | null = null;
  const v = new THREE.Vector3();
  const drop = () => {
    if (!now) return;
    now.group.traverse((x) => {
      const m = x as THREE.Mesh;
      m.geometry?.dispose();
      (m.material as THREE.Material | undefined)?.dispose();
    });
    for (const t of (now.group.userData.free as THREE.Texture[]) ?? []) t.dispose();
    scene.remove(now.group);
    now = null;
  };
  const spots = (camera: THREE.PerspectiveCamera, w: number, h: number) =>
    (now?.marks ?? []).flatMap((m) => {
      if (m.off) return [];
      v.copy(m.at).add(now!.group.position).project(camera);
      if (v.z >= 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) return [];
      return [{ ...m, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h }];
    });
  return {
    /** Builds a view, or clears it; says how large it is. */
    show(view: DeepView | null, id?: string) {
      if (view && now?.view === view && now.id === id) return now;
      drop();
      if (!view) return null;
      const chosen = view === 'eclipse' ? (eclipseOf(id ?? '') ?? eclipsesAfter(Date.now(), 1)[0]) : undefined;
      if (view === 'eclipse' && !chosen) return null;
      const s: Scene & { clock?: EclipseClock } = chosen ? eclipseScene(chosen, o.maps, o.light, o.still) : view === 'galaxy' ? galaxy(o.light, o.dots) : view === 'universe' ? universe(o.light, o.dots) : model(id ?? 'spiral', o.light, o.dots); // prettier-ignore
      now = { ...s, view, id };
      scene.add(s.group);
      return now;
    },
    frame: (dt: number, time: number, dist: number, camera: THREE.PerspectiveCamera) =>
      now?.tick?.(dt, o.still ? 3 : time, dist, camera),
    labels: (camera: THREE.PerspectiveCamera, w: number, h: number): DeepLabel[] => spots(camera, w, h), // prettier-ignore
    hit(x: number, y: number, camera: THREE.PerspectiveCamera, w: number, h: number): string | null {
      let best: string | null = null;
      let near = 40;
      for (const m of spots(camera, w, h)) {
        if (!m.id) continue;
        // The name counts as well as the point.
        const d = Math.min(Math.hypot(m.x - x, m.y - y), x > m.x && x < m.x + 150 && Math.abs(y - m.y) < 11 ? 12 : 99); // prettier-ignore
        if (d < near) [best, near] = [m.id, d];
      }
      return best;
    },
    range: () => now?.range ?? [1, 100],
    current: () => now?.id,
    clock: () => now?.clock ?? null,
    dispose: drop,
  };
} // prettier-ignore
