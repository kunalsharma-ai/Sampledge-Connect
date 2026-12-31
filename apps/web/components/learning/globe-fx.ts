import type { LearnShape } from '@sampledge/contracts';
import { THREE, disposeTree } from '@sampledge/game-boards/three';
import { SKY_THEMES, type SkyTheme, type SkyThemeId } from './globe-fx-themes';

/**
 * Everything that moves on and around the 3D globe (docs/learning-hub.md → The globe's effects):
 * the glowing air, drifting clouds, a coloured nebula, satellites and the Moon, trails of light
 * between countries, and the chosen country or region rising out of the ground. Decoration never
 * covers a name or a border, and all of it stops with reduced motion or on a slow device.
 */
const RAD = Math.PI / 180;
export const spherePoint = (lat: number, lon: number, r = 1) => {
  const phi = (lon + 180) * RAD;
  const c = Math.cos(lat * RAD);
  return new THREE.Vector3(-Math.cos(phi) * c * r, Math.sin(lat * RAD) * r, Math.sin(phi) * c * r);
};
/** Colours as written: the globe's shaders pass colours straight through. */
const colour = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Color().setRGB((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const NOISE = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x),
        mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
        mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < OCTAVES; i++) {
    s += a * noise(p);
    p = p * 2.03 + 11.7;
    a *= 0.5;
  }
  return s;
}`;
const AT = /* glsl */ `
varying vec3 vP;
varying vec3 vN;
varying vec2 vUv;
void main() {
  vP = position;
  vN = normalize(normal);
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// ─── a country or region rising from the ground ─────────────────────────────

export interface Slab {
  group: THREE.Group;
  height: number;
  /** 0 on the ground, 1 fully up. */
  up: number;
  tick(dt: number, time: number): void;
  dispose(): void;
}
export interface Ground {
  map: { value: THREE.Texture };
  patch: { value: THREE.Texture };
  /** west, north, width, height of the sharp patch, in degrees; width 0 = none */
  patchAt: { value: THREE.Vector4 };
}
const TOP_VERT = /* glsl */ `
uniform float up;
uniform float base;
uniform float height;
varying vec2 vUv;
varying vec3 vP;
void main() {
  vUv = uv;
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position * (1.0 + base + height * up), 1.0);
}`;
const TOP_FRAG = /* glsl */ `
uniform sampler2D mask;
uniform sampler2D map;
uniform sampler2D patchMap;
uniform vec4 patchAt;
uniform vec3 c1;
uniform vec3 c2;
uniform float up;
uniform float time;
varying vec2 vUv;
varying vec3 vP;
void main() {
  vec4 m = texture2D(mask, vUv);
  if (m.r < 0.5) discard;
  vec3 n = normalize(vP);
  float lon = fract(atan(n.z, -n.x) / 6.28318531 + 1.0);
  float lat = 0.5 + asin(clamp(n.y, -1.0, 1.0)) / 3.14159265;
  vec3 ground = texture2D(map, vec2(lon, lat)).rgb;
  float dLon = mod(lon * 360.0 - 180.0 - patchAt.x + 720.0, 360.0);
  vec2 q = vec2(dLon / max(patchAt.z, 0.001), 1.0 - (patchAt.y - (lat * 180.0 - 90.0)) / max(patchAt.w, 0.001));
  if (patchAt.z > 0.0 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0)
    ground = texture2D(patchMap, q).rgb;
  float along = vUv.x * 0.6 + vUv.y * 0.4;
  vec3 tint = mix(c1, c2, along);
  // The country keeps its map; the colour lies over it like glass, strongest at the edge.
  vec3 c = mix(ground * 1.18, tint, 0.2 + 0.55 * m.g);
  float sweep = 1.0 - smoothstep(0.0, 0.07, abs(fract(along - time * 0.16) - 0.5));
  c += (c2 * 0.5 + 0.25) * sweep * 0.38;
  gl_FragColor = vec4(mix(ground, c, smoothstep(0.0, 0.5, up)), 1.0);
}`;
const WALL_VERT = /* glsl */ `
attribute float top;
uniform float up;
uniform float base;
uniform float height;
varying float vTop;
varying vec3 vP;
void main() {
  vTop = top;
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position * (1.0 + top * (base + height * up)), 1.0);
}`;
const WALL_FRAG = /* glsl */ `
uniform vec3 c1;
uniform vec3 c2;
uniform float time;
varying float vTop;
varying vec3 vP;
void main() {
  float wave = 0.5 + 0.5 * sin(vTop * 9.0 - time * 3.0 + vP.x * 20.0);
  gl_FragColor = vec4(mix(c1 * 0.45, c2, vTop * vTop) + c2 * wave * 0.12, 1.0);
}`;

export function createSlab(
  shapes: readonly LearnShape[],
  ground: Ground,
  colours: [string, string],
  o: { height: number; base?: number; still?: boolean; size?: number },
): Slab | null {
  let [w, s, e, n] = [180, 90, -180, -90];
  const rings = shapes.flatMap((x) => x.rings);
  for (const r of rings)
    for (let i = 0; i < r.length; i += 2) {
      w = Math.min(w, r[i]!);
      e = Math.max(e, r[i]!);
      s = Math.min(s, r[i + 1]!);
      n = Math.max(n, r[i + 1]!);
    }
  if (!(e > w && n > s)) return null;
  const pad = Math.max(e - w, n - s) * 0.02;
  w = Math.max(-180, w - pad);
  e = Math.min(180, e + pad);
  s = Math.max(-90, s - pad);
  n = Math.min(90, n + pad);

  const big = o.size ?? 1024;
  const k = big / Math.max(e - w, n - s);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(8, Math.round((e - w) * k));
  canvas.height = Math.max(8, Math.round((n - s) * k));
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, canvas.width, canvas.height);
  const path = new Path2D();
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2)
      path[i ? 'lineTo' : 'moveTo']((r[i]! - w) * k, (n - r[i + 1]!) * k);
    path.closePath();
  }
  // Red is the country, green a glow that is strongest at its edge.
  g.fillStyle = '#f00';
  g.fill(path, 'evenodd');
  g.globalCompositeOperation = 'lighter';
  g.lineJoin = 'round';
  for (const [px, a] of [[46, 0.1], [30, 0.14], [16, 0.2], [6, 0.4]] as const) {
    g.strokeStyle = `rgba(0,255,0,${a})`;
    g.lineWidth = px;
    g.stroke(path);
  } // prettier-ignore
  const mask = new THREE.CanvasTexture(canvas);
  mask.colorSpace = THREE.NoColorSpace;
  mask.anisotropy = 4;

  const uniforms = {
    ...ground,
    patchMap: ground.patch,
    mask: { value: mask },
    c1: { value: colour(colours[0]) },
    c2: { value: colour(colours[1]) },
    up: { value: 0 },
    base: { value: o.base ?? 0.0006 },
    height: { value: o.height },
    time: { value: 0 },
  };
  const detail = (deg: number) => Math.max(12, Math.min(120, Math.ceil(deg * 1.2)));
  const top = new THREE.Mesh(
    new THREE.SphereGeometry(
      1,
      detail(e - w),
      detail(n - s),
      (w + 180) * RAD,
      (e - w) * RAD,
      (90 - n) * RAD,
      (n - s) * RAD,
    ),
    new THREE.ShaderMaterial({ vertexShader: TOP_VERT, fragmentShader: TOP_FRAG, uniforms }),
  );
  const pos: number[] = [];
  const tops: number[] = [];
  const least = Math.max(e - w, n - s) * 0.006;
  for (const r of rings) {
    let [a, b, c, d] = [180, 90, -180, -90];
    for (let i = 0; i < r.length; i += 2) {
      a = Math.min(a, r[i]!);
      c = Math.max(c, r[i]!);
      b = Math.min(b, r[i + 1]!);
      d = Math.max(d, r[i + 1]!);
    }
    if (Math.max(c - a, d - b) < least) continue;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      // The cut along the date line is not an edge of the country.
      if (Math.abs(r[i]!) > 179.9 && Math.abs(r[j]!) > 179.9) continue;
      const p = spherePoint(r[i + 1]!, r[i]!);
      const q = spherePoint(r[j + 1]!, r[j]!);
      for (const [v, t] of [[p, 0], [q, 0], [q, 1], [p, 0], [q, 1], [p, 1]] as const) {
        pos.push(v.x, v.y, v.z);
        tops.push(t);
      } // prettier-ignore
    }
  }
  const wall = new THREE.Mesh(
    new THREE.BufferGeometry()
      .setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      .setAttribute('top', new THREE.Float32BufferAttribute(tops, 1)),
    new THREE.ShaderMaterial({
      vertexShader: WALL_VERT,
      fragmentShader: WALL_FRAG,
      uniforms,
      side: THREE.DoubleSide,
    }),
  );
  for (const m of [wall, top]) {
    m.frustumCulled = false;
    m.renderOrder = 2;
  }
  const group = new THREE.Group();
  group.add(wall, top);
  let age = 0;
  const slab: Slab = {
    group,
    height: o.height,
    up: o.still ? 1 : 0,
    tick(dt, time) {
      age += dt;
      if (!o.still) {
        // Up with a small overshoot, then at rest.
        const t = Math.min(1, age / 1.15);
        slab.up = t >= 1 ? 1 : 1 - (1 - t) ** 3 * Math.cos(t * 7.5);
        uniforms.time.value = time;
      }
      uniforms.up.value = slab.up;
    },
    dispose() {
      mask.dispose();
      disposeTree(group);
      group.removeFromParent();
    },
  };
  slab.tick(0, 0);
  return slab;
}

// ─── the sky ────────────────────────────────────────────────────────────────

const NEBULA = (light: boolean) => /* glsl */ `
#define OCTAVES ${light ? 2 : 4}
uniform vec3 c1;
uniform vec3 c2;
uniform float time;
varying vec3 vP;
${NOISE}
void main() {
  vec3 d = normalize(vP);
  float a = fbm(d * 2.2 + time * 0.010);
  float b = fbm(d * 3.1 - time * 0.013 + 4.0);
  vec3 deep = vec3(0.010, 0.022, 0.075);
  // Two mists and, where they meet, a bright seam.
  vec3 c = deep + c1 * smoothstep(0.34, 0.80, a) * 0.78 + c2 * smoothstep(0.38, 0.84, b) * 0.66;
  c += (c1 + c2) * pow(smoothstep(0.22, 0.42, a * b), 2.0) * 0.45;
  gl_FragColor = vec4(c, 1.0);
}`;
const CLOUDS = /* glsl */ `
#define OCTAVES 5
uniform float time;
uniform float show;
uniform vec3 eye;
varying vec3 vP;
${NOISE}
void main() {
  vec3 n = normalize(vP);
  float a = fbm(n * 3.2 + vec3(time * 0.012, 0.0, time * 0.008) + fbm(n * 5.0) * 0.55);
  float c = smoothstep(0.52, 0.78, a);
  float rim = max(dot(n, normalize(eye - n)), 0.0);
  gl_FragColor = vec4(vec3(0.93, 0.97, 1.0), c * show * smoothstep(0.02, 0.4, rim));
}`;
const TRAIL = /* glsl */ `
uniform vec3 c1;
uniform vec3 c2;
uniform float time;
uniform float from;
uniform float fade;
varying vec2 vUv;
void main() {
  float head = fract(time * 0.28 + from) * 1.6;
  float d = head - vUv.x;
  float tail = step(0.0, d) * exp(-d * 5.0);
  float ends = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x);
  gl_FragColor = vec4(mix(c1, c2, vUv.x), (tail + 0.13) * ends * fade);
}`;
const BEACON = /* glsl */ `
uniform vec3 c;
uniform float time;
varying vec2 vUv;
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float a = 0.0;
  for (int i = 0; i < 3; i++) {
    float t = fract(time * 0.4 + float(i) / 3.0);
    a += (1.0 - t) * smoothstep(0.09, 0.0, abs(r - t));
  }
  gl_FragColor = vec4(c, a * 0.9);
}`;

export interface Fx {
  /** Something on screen is changing, so keep drawing. */
  busy: boolean;
  setTheme(id: SkyThemeId): void;
  /** Trails between two places each, and a beacon on the chosen place. */
  setTrails(pairs: [[number, number], [number, number]][], colours?: [string, string]): void;
  setBeacon(at: [number, number] | null, colour?: string): void;
  frame(dt: number, dist: number, eye: THREE.Vector3): void;
  dispose(): void;
}
export function createFx(
  scene: THREE.Scene,
  o: { light: boolean; still: boolean; small: boolean; clouds: () => boolean },
): Fx {
  let time = 0;
  const clock = { value: 0 };
  const eyeAt = { value: new THREE.Vector3() };
  let theme: SkyTheme = SKY_THEMES[0]!;
  const shader = (
    fragmentShader: string,
    uniforms: Record<string, { value: unknown }>,
    more = {},
  ) =>
    new THREE.ShaderMaterial({
      vertexShader: AT,
      fragmentShader,
      uniforms: { time: clock, ...uniforms },
      transparent: true,
      depthWrite: false,
      ...more,
    });
  const root = new THREE.Group();
  scene.add(root);

  const n1 = { value: colour(theme.nebula[0]) };
  const n2 = { value: colour(theme.nebula[1]) };
  const nebula = new THREE.Mesh(
    new THREE.SphereGeometry(45, 24, 16),
    shader(NEBULA(o.light), { c1: n1, c2: n2 }, { side: THREE.BackSide, transparent: false }),
  );
  nebula.renderOrder = -10;
  root.add(nebula);

  const airC = { value: colour(theme.air) };
  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(1.32, 48, 32),
    shader(
      /* glsl */ `
uniform vec3 c;
uniform vec3 eye;
uniform float time;
varying vec3 vP;
varying vec3 vN;
void main() {
  float edge = clamp(dot(vN, normalize(vP - eye)) * 1.35, 0.0, 1.0);
  float shimmer = 0.85 + 0.15 * sin(atan(vP.y, vP.x) * 5.0 + time * 0.7);
  gl_FragColor = vec4(c, pow(edge, 4.2) * 0.5 * shimmer);
}`,
      { c: airC, eye: eyeAt },
      { side: THREE.BackSide, blending: THREE.AdditiveBlending },
    ),
  );
  root.add(halo);

  const cloudShow = { value: 0 };
  const clouds = o.light
    ? null
    : new THREE.Mesh(
        new THREE.SphereGeometry(1.014, 96, 64),
        shader(CLOUDS, { show: cloudShow, eye: eyeAt }),
      );
  if (clouds) {
    clouds.renderOrder = 4;
    root.add(clouds);
  }

  // Three satellites on their own rings, and the Moon farther out.
  const ringC = colour(theme.trail[0]);
  const rings: { spin: THREE.Group; speed: number; mats: THREE.Material[] }[] = [];
  for (const [r, tilt, turn, speed] of [
    [1.42, 62, 10, 0.5],
    [1.58, -38, 80, -0.36],
    [1.76, 18, 200, 0.24],
  ] as const) {
    const tiltG = new THREE.Group();
    tiltG.rotation.set(tilt * RAD, turn * RAD, 0);
    const line = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.0012, 4, 160),
      new THREE.MeshBasicMaterial({
        color: ringC,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      }),
    );
    const spin = new THREE.Group();
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.0085, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true }),
    );
    dot.position.x = r;
    const tail = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.0035, 4, 40, 0.42),
      new THREE.MeshBasicMaterial({
        color: ringC,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    if (speed > 0) tail.rotation.z = -0.42;
    spin.add(dot, tail);
    tiltG.add(line, spin);
    root.add(tiltG);
    rings.push({ spin, speed, mats: [line.material, dot.material, tail.material] });
  }
  const ringMats = rings.flatMap((r) =>
    r.mats.map((m) => ({ m: m as THREE.MeshBasicMaterial, full: m.opacity })),
  );
  const moonTurn = new THREE.Group();
  moonTurn.rotation.x = 0.35;
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 32, 24),
    new THREE.ShaderMaterial({
      vertexShader: AT,
      fragmentShader: `#define OCTAVES 3
varying vec3 vP;
${NOISE}
void main() {
  vec3 n = normalize(vP);
  float light = 0.18 + 0.9 * max(dot(n, normalize(vec3(0.7, 0.35, 0.6))), 0.0);
  gl_FragColor = vec4(vec3(0.86, 0.87, 0.9) * light * (0.6 + 0.6 * fbm(n * 6.0)), 1.0);
}`,
    }),
  );
  moon.position.set(2.15, 0.25, 0);
  moonTurn.add(moon);
  root.add(moonTurn);

  // Trails and the beacon.
  let trails: THREE.Mesh[] = [];
  const fade = { value: 0 };
  const t1 = { value: colour(theme.trail[0]) };
  const t2 = { value: colour(theme.trail[1]) };
  let own = false;
  const dropTrails = () => {
    for (const t of trails) {
      t.removeFromParent();
      disposeTree(t);
    }
    trails = [];
  };
  const beaconC = { value: colour('#ffffff') };
  const beacon = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    shader(BEACON, { c: beaconC }, { blending: THREE.AdditiveBlending, depthTest: false }),
  );
  beacon.visible = false;
  beacon.renderOrder = 6;
  root.add(beacon);

  const fx: Fx = {
    busy: !o.still,
    setTheme(id) {
      theme = SKY_THEMES.find((t) => t.id === id) ?? SKY_THEMES[0]!;
      n1.value.copy(colour(theme.nebula[0]));
      n2.value.copy(colour(theme.nebula[1]));
      airC.value.copy(colour(theme.air));
      for (const r of ringMats) if (r.full < 1) r.m.color.copy(colour(theme.trail[0]));
      if (!own) {
        t1.value.copy(colour(theme.trail[0]));
        t2.value.copy(colour(theme.trail[1]));
      }
    },
    setTrails(pairs, colours) {
      dropTrails();
      own = !!colours;
      t1.value.copy(colour((colours ?? theme.trail)[0]));
      t2.value.copy(colour((colours ?? theme.trail)[1]));
      fade.value = o.still ? 0.8 : 0;
      pairs.forEach(([a, b], i) => {
        const p = spherePoint(...a);
        const q = spherePoint(...b);
        const gap = p.angleTo(q);
        if (gap < 0.004) return;
        const mid = p.clone().add(q);
        if (mid.length() < 0.2) return;
        // The curve passes half way to its control point: this one tops out at 1 + 28% of the trip.
        mid.setLength(2 * (1 + gap * 0.28) - Math.cos(gap / 2));
        const curve = new THREE.QuadraticBezierCurve3(p, mid, q);
        const mesh = new THREE.Mesh(
          new THREE.TubeGeometry(
            curve,
            48,
            own ? 0.0004 + gap * 0.0035 : Math.min(0.0045, 0.0009 + gap * 0.0045),
            5,
          ),
          shader(
            TRAIL,
            { c1: t1, c2: t2, fade, from: { value: (i * 0.37) % 1 } },
            { blending: THREE.AdditiveBlending },
          ),
        );
        mesh.renderOrder = 5;
        root.add(mesh);
        trails.push(mesh);
      });
    },
    setBeacon(at, c) {
      beacon.visible = !!at;
      if (!at) return;
      const p = spherePoint(at[0], at[1], 1.002);
      beacon.position.copy(p);
      beacon.lookAt(p.clone().multiplyScalar(2));
      if (c) beaconC.value.copy(colour(c));
    },
    frame(dt, dist, eye) {
      if (!o.still) time += dt;
      clock.value = time;
      eyeAt.value.copy(eye);
      // The sky's extras step aside when you come close.
      const far = Math.max(0, Math.min(1, (dist - 1.7) / 1.1));
      for (const r of rings) r.spin.rotation.z += dt * r.speed * (o.still ? 0 : 1);
      for (const r of ringMats) r.m.opacity = r.full * far;
      moonTurn.rotation.y = time * 0.045 + 0.9;
      moonTurn.visible = !o.small;
      // Nearer to the ground than the Moon is, it would only stand in the way.
      moon.scale.setScalar(Math.max(0.001, Math.min(1, (dist - 2.3) / 0.6)));
      if (clouds) {
        const want = o.clouds() ? far * 0.62 : 0;
        cloudShow.value += (want - cloudShow.value) * Math.min(1, dt * 4);
        clouds.visible = cloudShow.value > 0.01;
      }
      // Trails that are only decoration would be broad stripes there; those of a country stay.
      const lit = own ? 1 : Math.max(0, Math.min(1, (dist - 1.5) / 0.6));
      fade.value += (lit - fade.value) * Math.min(1, dt * (lit < fade.value ? 4 : 1.5));
      beacon.scale.setScalar(Math.max(0.012, (dist - 1) * 0.16));
    },
    dispose() {
      dropTrails();
      disposeTree(root);
      root.removeFromParent();
    },
  };
  return fx;
}
