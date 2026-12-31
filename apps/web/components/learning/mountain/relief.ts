import { learnFile, type MountainPlace } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { createClouds, type Light } from './light';

/**
 * A real piece of land (docs/mountain-explorer.md → Data): 385 × 385 heights in metres from
 * `/learn/mountains/<id>.bin`, and a satellite picture of one clear day on top. North is away from
 * the camera. Heights and distances have the same scale, unless `rise` says otherwise.
 */
export const DOTS = 385;
const KM = 111.2;
const HALF = 1;
export interface Relief {
  group: THREE.Group;
  /** The side of the piece in kilometres. */
  km: number;
  low: number;
  top: number;
  /** How far up its middle stands in the picture. */
  tall: number;
  rise(times: number): void;
  clouds(on: boolean): void;
  tick(time: number): void;
  spot(lat: number, lon: number): { at: THREE.Vector3; m: number } | null;
  under(p: THREE.Vector3): number;
  mesh: THREE.Mesh;
}

/** Colour of the picture, with the black shadows of its morning filled, lit by our own sun. */
export const GROUND = /* glsl */ `
  uniform sampler2D photo; uniform vec3 sun; uniform vec3 glow; uniform vec3 low; uniform float day;
  vec3 ground(vec2 uv, float mip, float level) {
    vec3 c = texture2D(photo, uv).rgb;
    // Bright snow edges come out yellow in these pictures: their blue is put back.
    float amber = min(c.r, c.g) - c.b;
    c.b = mix(c.b, min(c.r, c.g) * 0.84, smoothstep(0.14, 0.32, amber));
    vec3 round = textureLod(photo, uv, mip).rgb;
    float bright = dot(round, vec3(0.333));
    float l = dot(c, vec3(0.3, 0.55, 0.15));
    float icy = smoothstep(0.42, 0.72, bright);
    c = mix(c, vec3(l), icy * 0.6);
    vec3 fill = mix(vec3(0.34, 0.37, 0.43), vec3(0.62, 0.68, 0.78), smoothstep(0.55, 0.85, bright));
    c = mix(c, fill, (1.0 - smoothstep(0.02, 0.42, l)) * icy * 0.8);
    // Black slopes are shadows of that morning; black flat places are water.
    c = mix(c, vec3(0.27, 0.25, 0.25), (1.0 - smoothstep(0.03, 0.17, l)) * (1.0 - icy) * 0.8 * smoothstep(0.985, 0.93, level));
    return mix(c, pow(c, vec3(0.85)), 1.0 - icy);
  }
  vec3 lit(vec3 c, vec3 n, float shade) {
    float s = max(0.0, dot(n, normalize(sun))) * shade;
    vec3 sky = mix(vec3(0.34, 0.42, 0.58), low * 0.62, 0.35) * (0.62 + 0.38 * n.y);
    vec3 all = c * (sky * (0.5 + 0.5 * day) + glow * s * 1.05);
    // Snow in the sun keeps its shape instead of turning into one white.
    return 1.0 - exp(-all * (1.25 + 0.5 * all));
  }`;

export async function pictureOf(file: string, mips: number) {
  const t = await new THREE.TextureLoader().loadAsync(learnFile(file));
  t.anisotropy = mips;
  return t;
}
export async function heightsOf(file: string, size: number) {
  const r = await fetch(learnFile(file), { cache: 'force-cache' });
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  const h = new Int16Array(await r.arrayBuffer());
  if (h.length !== size) throw new Error(`${file}: ${h.length}`);
  return h;
}

export async function loadRelief(place: MountainPlace, l: Light, light: boolean, sharp: number): Promise<Relief> {
  const [h, photo] = await Promise.all([
    heightsOf(`/learn/mountains/${place.id}.bin`, DOTS * DOTS),
    pictureOf(`/learn/mountains/${place.id}.webp`, sharp),
  ]);
  let low = 1e6;
  let top = -1e6;
  for (const v of h) {
    if (v < low) low = v;
    if (v > top) top = v;
  }
  const km = place.tall * KM;
  const up = (2 * HALF) / km / 1000;
  const y = (m: number) => (m - low) * up;
  const floor = -0.09;
  const step = light ? 2 : 1;
  const n = (DOTS - 1) / step;
  const at = new Float32Array((n + 1) ** 2 * 3);
  const uv = new Float32Array((n + 1) ** 2 * 2);
  const index = new Uint32Array(n * n * 6);
  let q = 0;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const k = j * (n + 1) + i;
      at.set([(i / n) * 2 * HALF - HALF, y(h[j * step * DOTS + i * step]!), (j / n) * 2 * HALF - HALF], k * 3); // prettier-ignore
      uv.set([i / n, 1 - j / n], k * 2);
      if (i < n && j < n) {
        index.set([k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2], q);
        q += 6;
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  // The same heights as a picture, so that every dot can look towards the sun for its shadow.
  const half = new Uint16Array(DOTS * DOTS);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(y(h[i]!));
  const high = new THREE.DataTexture(half, DOTS, DOTS, THREE.RedFormat, THREE.HalfFloatType);
  high.minFilter = high.magFilter = THREE.LinearFilter;
  high.needsUpdate = true;
  const own = { photo: { value: photo }, high: { value: high }, rise: { value: 1 }, tallest: { value: y(top) } }; // prettier-ignore
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...l, ...own, high: own.high },
    vertexShader: 'uniform float rise; varying vec2 u; varying vec3 n; varying vec3 p; varying float far; void main(){ u = uv; n = vec3(normal.x, normal.y / rise, normal.z); p = position; vec4 e = modelViewMatrix*vec4(position.x, position.y * rise, position.z, 1.); far = -e.z; gl_Position = projectionMatrix*e; }',
    fragmentShader: `${GROUND} uniform sampler2D high; uniform float rise; uniform float tallest; uniform float seconds;
      varying vec2 u; varying vec3 n; varying vec3 p; varying float far;
      void main(){
        vec3 d = normalize(sun); float shade = 1.0;
        ${light ? '' : `float way = length(d.xz); vec3 one = d / max(0.05, way);
        float t = 0.008;
        for (int i = 0; i < 30; i++) {
          vec3 a = vec3(p.x, p.y * rise, p.z) + one * t;
          if (abs(a.x) > 1.0 || abs(a.z) > 1.0 || a.y > tallest * rise) break;
          float over = texture2D(high, a.xz * 0.5 + 0.5).r * rise - a.y;
          shade = min(shade, 1.0 - smoothstep(-0.004, 0.004 + t * 0.05, over));
          t *= 1.17; t += 0.004;
        }`}
        vec3 c = lit(ground(u, 5.5, normalize(n).y), normalize(n), shade);
        c = mix(c, low, smoothstep(2.4, 7.5, far) * 0.42);
        gl_FragColor = vec4(c, 1.0);
      }`,
  })); // prettier-ignore

  const side: number[] = [];
  const down: number[] = [];
  const sides: number[] = [];
  const wall = (put: (k: number) => number) => {
    const from = side.length / 3;
    for (let k = 0; k <= n; k++) {
      const v = put(k) * 3;
      side.push(at[v]!, at[v + 1]!, at[v + 2]!, at[v]!, floor, at[v + 2]!);
      down.push(0, 1);
      if (k < n) {
        const a = from + k * 2;
        sides.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
  };
  wall((k) => k);
  wall((k) => n * (n + 1) + k);
  wall((k) => k * (n + 1));
  wall((k) => k * (n + 1) + n);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(side, 3));
  sg.setAttribute('down', new THREE.Float32BufferAttribute(down, 1));
  sg.setIndex(sides);
  const cut = new THREE.Mesh(sg, wallMaterial(l, own.rise));
  const group = new THREE.Group();
  group.add(mesh, cut);
  const sky = createClouds(light ? 7 : 13, (i) => {
    const a = i * 2.399;
    const far = 0.35 + ((i * 0.37) % 0.75);
    return { p: new THREE.Vector3(Math.cos(a) * far, y(low + (top - low) * (0.62 + ((i * 0.13) % 0.3))), Math.sin(a) * far), size: 0.24 + ((i * 0.11) % 0.2) }; // prettier-ignore
  });
  const heightOfClouds = sky.list.map((s) => s.position.y);
  group.add(sky.group);

  const [lat0, lon0] = place.at;
  const wide = place.tall / Math.cos((lat0 * Math.PI) / 180);
  const cell = (u: number, v: number) => {
    const [i, j] = [u * (DOTS - 1), v * (DOTS - 1)];
    const [a, b] = [Math.min(DOTS - 2, Math.floor(i)), Math.min(DOTS - 2, Math.floor(j))];
    const [s, t] = [i - a, j - b];
    const k = b * DOTS + a;
    return (h[k]! * (1 - s) + h[k + 1]! * s) * (1 - t) + (h[k + DOTS]! * (1 - s) + h[k + DOTS + 1]! * s) * t; // prettier-ignore
  };
  return {
    group, km, low, top, mesh,
    tall: y(top),
    rise(times) {
      own.rise.value = times;
      sky.list.forEach((s, i) => (s.position.y = heightOfClouds[i]! * times));
    },
    clouds: (on) => (sky.group.visible = on),
    tick(time) {
      sky.list.forEach((s, i) => {
        const x = -1.15 + ((i * 0.41 + time * (0.006 + (i % 4) * 0.0015)) % 2.3);
        s.position.x = x;
        s.material.opacity = 0.7 * Math.min(1, (1.15 - Math.abs(x)) * 4);
      });
    },
    spot(lat, lon) {
      const u = (lon - lon0) / wide + 0.5;
      const v = 0.5 - (lat - lat0) / place.tall;
      if (u < 0 || u > 1 || v < 0 || v > 1) return null;
      const m = cell(u, v);
      return { at: new THREE.Vector3((u * 2 - 1) * HALF, y(m) * own.rise.value, (v * 2 - 1) * HALF), m }; // prettier-ignore
    },
    under: (p) => cell(Math.max(0, Math.min(1, (p.x / HALF + 1) / 2)), Math.max(0, Math.min(1, (p.z / HALF + 1) / 2))), // prettier-ignore
  }; // prettier-ignore
} // prettier-ignore

/** The cut sides: drawn layers of rock, not the real ones. */
export function wallMaterial(l: Light, rise = { value: 1 }) {
  return new THREE.ShaderMaterial({
    uniforms: { ...l, rise }, side: THREE.DoubleSide,
    vertexShader: 'attribute float down; uniform float rise; varying float d; varying vec3 p; void main(){ d = down; p = position; if (p.y > 0.0) p.y *= rise; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }',
    fragmentShader: `uniform float day; varying float d; varying vec3 p;
      void main(){ float s = sin(p.y * 70.0 + sin((p.x + p.z) * 6.0) * 1.5) * 0.5 + 0.5;
        vec3 c = mix(vec3(0.30, 0.24, 0.23), vec3(0.47, 0.38, 0.33), s) * (1.1 - 0.5 * d) * (0.6 + 0.4 * day);
        gl_FragColor = vec4(c + 0.16 * smoothstep(0.03, 0.0, d), 1.0); }`,
  }); // prettier-ignore
}
