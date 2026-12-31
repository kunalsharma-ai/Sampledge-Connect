import { CLIMATE_FROM, CLIMATE_ICE, CLIMATE_ICE_FROM, CLIMATE_WARMER, climateThing, learnFile } from '@sampledge/contracts'; // prettier-ignore
import { THREE } from '@sampledge/game-boards/three';
import type { Model } from '../galaxy/shade';
import { airBall, earthBall, onBall } from '../ocean/globe';
import { iceText, monthText, warmText } from './words';

/** The turning Earth of Climate Explorer in three dresses (docs/climate-explorer.md → The engine). */
const RAD = Math.PI / 180;
const load = async (path: string, sharp: number, flip = true) => {
  const t = await new THREE.TextureLoader().loadAsync(learnFile(path));
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = sharp;
  t.flipY = flip;
  return t;
};
/** Seen from where the lamp stands near the eye, so that no side is ever dark. */
const LIGHT = /* glsl */ `
  vec3 lamp(vec3 c, vec3 n, vec3 eye, float shine) {
    vec3 v = normalize(eye); vec3 l = normalize(v + vec3(-0.35, 0.55, 0.1));
    float k = 0.4 + 0.7 * max(0.0, dot(n, l));
    float s = pow(max(0.0, dot(reflect(-l, n), v)), 38.0) * shine;
    return c * k + vec3(0.7, 0.85, 1.0) * s * 0.3 + vec3(0.08, 0.26, 0.42) * pow(1.0 - max(0.0, dot(n, v)), 3.0);
  }`;
const EYE = 'eye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz - p;';
const place = (text: string, lat: number, lon: number, r = 1.03) => ({ at: onBall(lat, lon, r), text }); // prettier-ignore

function globe(id: string, half: number): Omit<Model, 'marks' | 'tick'> & { group: THREE.Group } {
  const [lat, lon] = climateThing(id)!.at!;
  const pivot = new THREE.Vector3();
  const group = new THREE.Group();
  group.add(airBall());
  return { group, yaw: lon * RAD, pitch: lat * RAD, turns: half > 1, closest: 1.32, frame: () => ({ pivot, half }) }; // prettier-ignore
}
/** Names only on the side that is seen. */
const facing = (
  list: { at: THREE.Vector3; text: string; strong?: boolean }[],
  eye: THREE.Vector3,
) => list.filter((m) => m.at.dot(eye) > 1.12);

// ─── warmer and colder ────────────────────────────────────────────────────────
export const WARM_W = 180;
export const WARM_H = 90;
/** Degrees that one step of the file stands for. */
export const WARM_STEP = 0.05;
export async function createWarming(light: boolean, sharp: number): Promise<Model> {
  const years = CLIMATE_WARMER.length;
  const [photo, file] = await Promise.all([
    load(`/learn/img/satellite-${light ? 2048 : 4096}.webp`, sharp),
    fetch(learnFile('/learn/climate/warm.bin'), { cache: 'force-cache' }).then((r) => {
      if (!r.ok) throw new Error(`warm.bin: ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);
  const all = new Int8Array(file);
  if (all.length !== years * WARM_W * WARM_H) throw new Error(`warm.bin: ${all.length}`);
  // Rows go from north to south in the file and from south to north on the ball.
  const now = new Uint8Array(WARM_W * WARM_H * 4);
  const map = new THREE.DataTexture(now, WARM_W, WARM_H, THREE.RGBAFormat);
  map.wrapS = THREE.RepeatWrapping;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  const u = { photo: { value: photo }, map: { value: map } };
  const ball = new THREE.Mesh(earthBall(light ? 180 : 360, light ? 90 : 180), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `uniform sampler2D map; varying vec2 at; varying vec3 n; varying vec3 eye;
      float deg(vec2 p) { return (texture2D(map, p).r * 255.0 - 128.0) * ${WARM_STEP}; }
      void main() { at = uv; n = normalize(position);
        // The map ends in one value at each pole.
        float d = deg(uv) * smoothstep(0.0, 0.03, uv.y) * smoothstep(1.0, 0.985, uv.y);
        vec3 p = position * (1.0 + clamp(d, -2.5, 5.0) * 0.03);
        ${EYE} gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D photo; uniform sampler2D map; varying vec2 at; varying vec3 n; varying vec3 eye; ${LIGHT}
      float deg(vec2 p) { return (texture2D(map, p).r * 255.0 - 128.0) * ${WARM_STEP}; }
      vec3 hot(float d) { return d < 1.0 ? mix(vec3(1.0, 0.86, 0.42), vec3(1.0, 0.55, 0.16), d) : d < 2.2 ? mix(vec3(1.0, 0.55, 0.16), vec3(0.9, 0.13, 0.10), (d - 1.0) / 1.2) : mix(vec3(0.9, 0.13, 0.10), vec3(0.45, 0.02, 0.22), min(1.0, (d - 2.2) / 1.8)); }
      vec3 cold(float d) { return mix(vec3(0.55, 0.85, 1.0), vec3(0.12, 0.32, 0.95), min(1.0, d / 1.4)); }
      void main() {
        float d = deg(at);
        vec3 c = texture2D(photo, at).rgb; float grey = dot(c, vec3(0.3, 0.55, 0.15));
        c = mix(c, vec3(grey), 0.35) * 0.9 + 0.02;
        vec3 t = d > 0.0 ? hot(d) : cold(-d);
        // Coasts stay readable through the colour.
        float k = smoothstep(0.12, 0.75, abs(d)) * 0.86;
        c = mix(c, t * (0.62 + 0.75 * sqrt(grey)), k);
        float s = 1.0 / ${WARM_W}.0;
        vec2 g = vec2(deg(at + vec2(s, 0.0)) - deg(at - vec2(s, 0.0)), deg(at + vec2(0.0, s * 2.0)) - deg(at - vec2(0.0, s * 2.0)));
        float slim = sqrt(max(0.0, 1.0 - n.y * n.y));
        vec3 east = normalize(vec3(n.z, 0.0, -n.x) + 1e-5); vec3 north = cross(n, east);
        vec3 m = normalize(n - (east * g.x / max(0.2, slim) + north * g.y) * 0.42);
        gl_FragColor = vec4(lamp(c, m, eye, 0.15), 1.0);
      }`,
  })); // prettier-ignore
  const base = globe('warming', 1.18);
  base.group.add(ball);
  const marks = [place('Arctic', 84, 60, 1.12), place('Europe', 50, 15, 1.08), place('India', 21, 78, 1.05), place('Africa', 5, 20, 1.05), place('North America', 45, -100, 1.06), place('South America', -12, -58, 1.05), place('Australia', -25, 134, 1.05), place('Siberia', 65, 110, 1.1), place('Antarctica', -84, 0, 1.06)]; // prettier-ignore
  let year = 0;
  let eye = new THREE.Vector3(0, 0, 3);
  return {
    ...base,
    set(t) {
      year = t * (years - 1);
      const [a, k] = [Math.min(years - 2, Math.floor(year)), year - Math.min(years - 2, Math.floor(year))]; // prettier-ignore
      const size = WARM_W * WARM_H;
      for (let j = 0; j < WARM_H; j++)
        for (let i = 0; i < WARM_W; i++) {
          const q = j * WARM_W + i;
          const v = all[a * size + q]! * (1 - k) + all[(a + 1) * size + q]! * k;
          now[((WARM_H - 1 - j) * WARM_W + i) * 4] = Math.round(v) + 128;
        }
      map.needsUpdate = true;
    },
    say: () => warmText(CLIMATE_FROM + Math.round(year)),
    tick: (_, camera) => void (eye = camera.position),
    marks: () => facing(marks, eye),
    dispose() {
      photo.dispose();
      map.dispose();
    },
  };
}

// ─── the ice of September ─────────────────────────────────────────────────────
export async function createIce(light: boolean, sharp: number): Promise<Model> {
  const [photo, summer, sheet] = await Promise.all([
    load(`/learn/img/satellite-${light ? 2048 : 4096}.webp`, sharp),
    load('/learn/climate/month-09.webp', sharp),
    load('/learn/climate/ice.webp', 1, false),
  ]);
  sheet.generateMipmaps = false;
  sheet.minFilter = THREE.LinearFilter;
  const u = {
    photo: { value: photo },
    summer: { value: summer },
    sheet: { value: sheet },
    year: { value: 0 },
  };
  const ball = new THREE.Mesh(earthBall(128, 64), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `varying vec2 at; varying vec3 n; varying vec3 eye; void main() { at = uv; n = normalize(position); vec3 p = position; ${EYE} gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D photo; uniform sampler2D summer; varying vec2 at; varying vec3 n; varying vec3 eye; ${LIGHT}
      void main() { vec3 c = texture2D(photo, at).rgb;
        float sea = smoothstep(0.02, 0.10, c.b - c.r);
        // The land wears its September; that map's own sea ice stays out.
        c = mix(texture2D(summer, at).rgb, c * 1.35 + vec3(0.0, 0.03, 0.06), sea);
        gl_FragColor = vec4(lamp(c, n, eye, sea), 1.0); }`,
  })); // prettier-ignore
  // A cap from 60° to the pole, thick enough to be seen.
  const rings = light ? 90 : 200;
  const cap = new THREE.PlaneGeometry(2, 2, rings, rings);
  const p = cap.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const flat = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getY(i)];
    flat.set([x, z], i * 2);
    onBall(90 - Math.min(1.4, Math.hypot(x, z)) * 30, Math.atan2(x, z) / RAD, 1.0015, v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  cap.setAttribute('flat2', new THREE.BufferAttribute(flat, 2));
  const SHEET = /* glsl */ `uniform sampler2D sheet; uniform float year;
    float one(vec2 f, float k) { vec2 q = clamp(f * 0.5 + 0.5, 0.004, 0.996); return texture2D(sheet, (vec2(mod(k, 6.0), floor(k / 6.0)) + q) / vec2(6.0, 4.0)).r; }
    float much(vec2 f) { float k = floor(year); return mix(one(f, k), one(f, min(k + 1.0, ${CLIMATE_ICE.length - 1}.0)), year - k); }`;
  const ice = new THREE.Mesh(cap, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, side: THREE.DoubleSide,
    vertexShader: `${SHEET} attribute vec2 flat2; varying vec2 f; varying vec3 n; varying vec3 eye;
      void main() { f = flat2; n = normalize(position); vec3 p = position * (1.0 + 0.014 * smoothstep(0.12, 0.45, much(flat2))); ${EYE} gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `${SHEET} varying vec2 f; varying vec3 n; varying vec3 eye; ${LIGHT}
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float w(vec2 p) { vec2 i = floor(p), k = fract(p); k = k * k * (3.0 - 2.0 * k); return mix(mix(h(i), h(i + vec2(1, 0)), k.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), k.x), k.y); }
      void main() {
        if (dot(f, f) > 0.98) discard;
        float a = much(f); float s = 1.0 / 128.0;
        // Floes and cracks are drawn; where there is ice, and how much, is measured.
        float r = w(f * 90.0) * 0.6 + w(f * 210.0) * 0.4;
        float k = smoothstep(0.10, 0.30, a + (r - 0.5) * 0.12);
        vec2 g = vec2(much(f + vec2(s, 0.0)) - much(f - vec2(s, 0.0)), much(f + vec2(0.0, s)) - much(f - vec2(0.0, s)));
        vec3 m = normalize(n - vec3(g.x, 0.0, g.y) * 0.9 + (r - 0.5) * vec3(0.10, 0.0, -0.08));
        vec3 c = mix(vec3(0.55, 0.78, 0.92), vec3(0.97, 0.99, 1.0), smoothstep(0.2, 0.9, a) * (0.75 + 0.25 * r));
        c = lamp(c, m, eye, 0.0);
        // Where the ice ended in the first year.
        float e = one(f, 0.0); float line = 1.0 - smoothstep(0.0, 1.6, abs(e - 0.22) / max(1e-4, fwidth(e)));
        line *= step(1.0, year * 4.0);
        gl_FragColor = vec4(mix(c, vec3(1.0, 0.78, 0.22), line), max(k, line));
      }`,
  })); // prettier-ignore
  const base = globe('ice', 0.74);
  base.group.add(ball, ice);
  const marks = [place('North Pole', 90, 0), place('Greenland', 72, -40), place('Svalbard', 78.5, 16), place('Siberia', 71, 110), place('Alaska', 67, -152), place('Canada', 66, -100), place('Norway', 66, 14)]; // prettier-ignore
  let eye = new THREE.Vector3(0, 3, 0);
  return {
    ...base,
    turns: true,
    set: (t) => void (u.year.value = t * (CLIMATE_ICE.length - 1)),
    say: () => iceText(CLIMATE_ICE_FROM + Math.round(u.year.value)),
    tick: (_, camera) => void (eye = camera.position),
    marks: () => facing(marks, eye),
    dispose() {
      photo.dispose();
      summer.dispose();
      sheet.dispose();
    },
  };
}

// ─── twelve months ────────────────────────────────────────────────────────────
const MARKS: Record<string, ReturnType<typeof place>[]> = {
  year: [place('Sahara', 23, 10), place('Amazon', -5, -62), place('Siberia', 62, 100), place('India', 21, 78), place('Europe', 50, 12), place('Canada', 57, -105), place('Australia', -25, 134), place('Antarctica', -82, 0)],
  monsoon: [place('Mumbai', 19.08, 72.88, 1.005), place('Delhi', 28.6, 77.2, 1.005), place('Kolkata', 22.57, 88.36, 1.005), place('Bengaluru', 12.97, 77.6, 1.005), place('Himalaya', 30, 82, 1.005), place('Nagpur', 21.15, 79.1, 1.005), place('Jaipur', 26.9, 75.8, 1.005)],
  sahel: [place('Sahara', 23, 12, 1.005), place('Sahel', 13.5, 8, 1.005), place('Lake Chad', 13, 14, 1.005), place('Congo rainforest', 0, 22, 1.005), place('Nile', 18, 31, 1.005)],
  polar: [place('Siberia', 63, 105), place('Himalaya', 30, 84), place('Mongolia', 46, 104), place('Arctic Ocean', 82, 150), place('Japan', 37, 138), place('Scandinavia', 65, 20)],
}; // prettier-ignore
export async function createMonths(id: string, sharp: number): Promise<Model> {
  const want = (m: number) =>
    load(`/learn/climate/month-${String(m + 1).padStart(2, '0')}.webp`, sharp);
  const have: (THREE.Texture | undefined)[] = [];
  let gone = false;
  have[0] = await want(0);
  const u = { a: { value: have[0] }, b: { value: have[0] }, k: { value: 0 } };
  const ball = new THREE.Mesh(earthBall(160, 80), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: `varying vec2 at; varying vec3 n; varying vec3 eye; void main() { at = uv; n = normalize(position); vec3 p = position; ${EYE} gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform sampler2D a; uniform sampler2D b; uniform float k; varying vec2 at; varying vec3 n; varying vec3 eye; ${LIGHT}
      void main() { vec3 c = mix(texture2D(a, at).rgb, texture2D(b, at).rgb, smoothstep(0.0, 1.0, k));
        float sea = smoothstep(0.03, 0.12, c.b - c.r) * (1.0 - smoothstep(0.35, 0.6, c.r));
        c = mix(c, c * 1.25 + vec3(0.0, 0.03, 0.07), sea);
        gl_FragColor = vec4(lamp(c, n, eye, sea), 1.0); }`,
  })); // prettier-ignore
  let month = 0;
  const wear = () => {
    const a = Math.min(10, Math.floor(month));
    // Until a month has come its nearest neighbour stands in.
    const near = (m: number) => have[m] ?? have.map((t, i) => ({ t, i })).filter((x) => x.t).sort((x, y) => Math.abs(x.i - m) - Math.abs(y.i - m))[0]!.t!; // prettier-ignore
    u.a.value = near(a);
    u.b.value = near(a + 1);
    u.k.value = month - a;
  };
  void (async () => {
    for (let m = 1; m < 12 && !gone; m++) {
      const t = await want(m).catch(() => undefined);
      if (gone) t?.dispose();
      else {
        have[m] = t;
        wear();
      }
    }
  })();
  const base = globe(id, id === 'year' ? 1.12 : id === 'polar' ? 1 : 0.42);
  base.group.add(ball);
  let eye = new THREE.Vector3(0, 0, 3);
  return {
    ...base,
    set(t) {
      month = t * 11;
      wear();
    },
    say: () => monthText(Math.round(month)),
    tick: (_, camera) => void (eye = camera.position),
    marks: () => facing(MARKS[id]!, eye),
    dispose() {
      gone = true;
      for (const t of have) t?.dispose();
    },
  };
}
