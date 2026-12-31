import { climateMetres, climateThing, learnFile } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import type { Mark, Model } from '../galaxy/shade';
import { createSky, setHour, uniforms } from '../mountain/light';
import { DOTS, GROUND, heightsOf, pictureOf, wallMaterial } from '../mountain/relief';
import { metresText } from './words';

/**
 * A real coast whose sea can be raised (docs/climate-explorer.md → Coasts). Heights are tenths of a
 * metre; what is sea today lies 1,500 metres lower in the file than it is.
 */
const SEA = -15000;
export const isSea = (v: number) => v <= SEA;
export const metresIn = (v: number) => (isSea(v) ? v - SEA : v) / 10;
/** How high a place stands in the picture: low land much too tall, hills pressed together. */
const UP = 0.0017;
export const drawn = (m: number) =>
  m < 0 ? Math.max(-60, m) * UP * 0.6 : m < 70 ? m * UP : (70 + 26 * Math.log(m / 70)) * UP;
const FLOOR = -0.16;

/** Share of today's land in the picture that lies lower than the raised sea. */
export function shareUnder(file: Int16Array, metres: number) {
  if (metres < 0.05) return 0;
  let land = 0;
  let wet = 0;
  for (const v of file) {
    if (isSea(v)) continue;
    land++;
    if (v < metres * 10) wet++;
  }
  return wet / land;
}

export async function createCoast(id: string, light: boolean, sharp: number): Promise<Model> {
  const t = climateThing(id)!;
  const [file, photo] = await Promise.all([
    heightsOf(`/learn/climate/${id}.bin`, DOTS * DOTS),
    pictureOf(`/learn/climate/${id}.webp`, sharp),
  ]);
  photo.colorSpace = THREE.NoColorSpace;
  const l = uniforms();
  setHour(l, 9.4);
  const step = light ? 2 : 1;
  const n = (DOTS - 1) / step;
  const at = new Float32Array((n + 1) ** 2 * 3);
  const uv = new Float32Array((n + 1) ** 2 * 2);
  const index = new Uint32Array(n * n * 6);
  let q = 0;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const k = j * (n + 1) + i;
      at.set([(i / n) * 2 - 1, drawn(metresIn(file[j * step * DOTS + i * step]!)), (j / n) * 2 - 1], k * 3); // prettier-ignore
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
  // Height in metres and whether it is sea today, for the water to know how deep it stands.
  const half = new Uint16Array(DOTS * DOTS * 2);
  for (let i = 0; i < DOTS * DOTS; i++) {
    half[i * 2] = THREE.DataUtils.toHalfFloat(metresIn(file[i]!));
    half[i * 2 + 1] = THREE.DataUtils.toHalfFloat(isSea(file[i]!) ? 1 : 0);
  }
  const deep = new THREE.DataTexture(half, DOTS, DOTS, THREE.RGFormat, THREE.HalfFloatType);
  deep.minFilter = deep.magFilter = THREE.LinearFilter;
  deep.needsUpdate = true;
  const own = { ...l, photo: { value: photo }, deep: { value: deep }, metres: { value: 0 }, high: { value: 0 } }; // prettier-ignore
  const ground = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...own, high: l.high },
    vertexShader: 'varying vec2 u; varying vec3 n; void main(){ u = uv; n = normal; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `${GROUND} varying vec2 u; varying vec3 n;
      void main(){ vec3 c = pow(texture2D(photo, u).rgb, vec3(0.98)) * 1.1;
        // Heights jump a little from dot to dot; the slope is made softer than it is drawn.
        gl_FragColor = vec4(lit(c, normalize(vec3(n.x * 0.55, n.y, n.z * 0.55)), 1.0), 1.0); }`,
  })); // prettier-ignore
  const WATER = /* glsl */ `uniform sampler2D deep; uniform float metres; uniform float seconds; uniform vec3 sun; uniform float high;
    float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float w2(vec2 p) { vec2 i = floor(p), k = fract(p); k = k * k * (3.0 - 2.0 * k); return mix(mix(h2(i), h2(i + vec2(1, 0)), k.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), k.x), k.y); }`;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: own, transparent: true, depthWrite: false,
    vertexShader: `uniform float high; varying vec2 a; varying vec3 e; void main(){ vec3 p = vec3(position.x, high + 0.0012, position.z); a = position.xz * 0.5 + 0.5; e = (inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz - p; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: `${WATER} varying vec2 a; varying vec3 e;
      void main(){
        vec2 d = texture2D(deep, a).rg; float sea = smoothstep(0.35, 0.65, d.g);
        float over = metres - d.r;
        float new2 = step(0.05, metres) * smoothstep(0.0, 0.12 + metres * 0.02, over) * (1.0 - sea);
        float k = max(sea, new2); if (k < 0.01) discard;
        float r = w2(a * 130.0 + seconds * 0.5) + w2(a * 210.0 - seconds * 0.4) - 1.0;
        vec3 v = normalize(e); vec3 m = normalize(vec3(r * 0.10, 1.0, (w2(a * 170.0 + 9.0 + seconds * 0.45) - 0.5) * 0.16));
        float shine = pow(max(0.0, dot(reflect(-normalize(sun), m), v)), 60.0);
        float rim = pow(1.0 - max(0.0, dot(m, v)), 4.0);
        float thick = 1.0 - exp(-max(0.0, over) * 0.10);
        vec3 old = mix(vec3(0.07, 0.36, 0.50), vec3(0.02, 0.15, 0.32), thick);
        vec3 wet = mix(vec3(0.16, 0.62, 0.80), vec3(0.05, 0.36, 0.66), thick);
        vec3 c = mix(wet, old, sea) * (0.92 + 0.12 * r) + vec3(0.45, 0.62, 0.75) * rim * 0.5 + shine * 0.5;
        // The new shore has a bright line.
        c += vec3(0.7, 0.9, 1.0) * new2 * (1.0 - smoothstep(0.0, 0.5 + metres * 0.05, over)) * 0.55;
        gl_FragColor = vec4(c, k * mix(mix(0.62, 0.86, thick), 0.95, sea));
      }`,
  })); // prettier-ignore
  water.renderOrder = 1;

  // The four cut sides, of ground and of water.
  const edge: number[] = [];
  const down: number[] = [];
  const quads: number[] = [];
  const top: number[] = [];
  const wall = (put: (k: number) => number) => {
    const from = edge.length / 3;
    for (let k = 0; k <= n; k++) {
      const v = put(k) * 3;
      edge.push(at[v]!, at[v + 1]!, at[v + 2]!, at[v]!, FLOOR, at[v + 2]!);
      top.push(at[v]!, at[v + 1]!, at[v + 2]!, at[v]!, at[v + 1]!, at[v + 2]!);
      down.push(0, 1);
      if (k < n) {
        const a = from + k * 2;
        quads.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
  };
  wall((k) => k);
  wall((k) => n * (n + 1) + k);
  wall((k) => k * (n + 1));
  wall((k) => k * (n + 1) + n);
  const side = (list: number[]) => {
    const s = new THREE.BufferGeometry();
    s.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    s.setAttribute('down', new THREE.Float32BufferAttribute(down, 1));
    s.setIndex(quads);
    return s;
  };
  const cut = new THREE.Mesh(side(edge), wallMaterial(l));
  const glass = new THREE.Mesh(side(top), new THREE.ShaderMaterial({
    uniforms: own, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    vertexShader: `attribute float down; uniform sampler2D deep; uniform float metres; uniform float high; varying float k; varying float d;
      void main(){ vec2 q = textureLod(deep, position.xz * 0.5 + 0.5, 0.0).rg; vec3 p = position; d = down;
        k = max(step(0.5, q.g), step(0.05, metres) * step(q.r, metres));
        if (down < 0.5 && k > 0.5) p.y = max(position.y, high);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.); }`,
    fragmentShader: 'varying float k; varying float d; void main(){ if (k < 0.5) discard; gl_FragColor = vec4(mix(vec3(0.16,0.55,0.72), vec3(0.03,0.2,0.38), d), 0.9); }',
  })); // prettier-ignore
  glass.renderOrder = 2;
  const sky = createSky(l);
  const group = new THREE.Group();
  group.add(sky, ground, cut, glass, water);

  const wide = t.tall! / Math.cos((t.at![0] * Math.PI) / 180);
  const spots = t.names!.map(([text, lat, lon]) => {
    const u = (lon - t.at![1]) / wide + 0.5;
    const v = 0.5 - (lat - t.at![0]) / t.tall!;
    const [i, j] = [Math.round(u * (DOTS - 1)), Math.round(v * (DOTS - 1))];
    // The middle one of 49 dots round it: one dot alone may be a roof or a river.
    const near: number[] = [];
    for (let b = -3; b <= 3; b++)
      for (let a = -3; a <= 3; a++) {
        const x = file[Math.max(0, Math.min(DOTS - 1, j + b)) * DOTS + Math.max(0, Math.min(DOTS - 1, i + a))]!; // prettier-ignore
        if (!isSea(x)) near.push(metresIn(x));
      }
    const m = near.sort((a, b) => a - b)[near.length >> 1] ?? 0;
    return { text, m, at: new THREE.Vector3(u * 2 - 1, drawn(m), v * 2 - 1) };
  });
  const pivot = new THREE.Vector3(0, -0.12, 0);
  return {
    group,
    yaw: 0.35,
    pitch: 0.72,
    low: 0.1,
    closest: 0.5,
    day: true,
    turns: true,
    frame: () => ({ pivot, half: 0.98 }),
    set(part) {
      own.metres.value = climateMetres(part);
      own.high.value = drawn(own.metres.value);
    },
    say() {
      const m = own.metres.value;
      return m < 0.05 ? 'Today' : `${metresText(m)}: ${Math.round(shareUnder(file, m) * 100)} % under water`; // prettier-ignore
    },
    tick(time, camera) {
      l.seconds.value = time;
      sky.position.copy(camera.position);
      sky.scale.setScalar(Math.max(0.2, camera.far / 60));
    },
    marks: () =>
      spots.map((s): Mark => {
        const wet = own.metres.value >= 0.05 && s.m < own.metres.value;
        return { at: s.at.clone().setY(Math.max(s.at.y, wet ? own.high.value : 0)), text: wet ? `${s.text}: under water` : s.text }; // prettier-ignore
      }),
    dispose() {
      photo.dispose();
      deep.dispose();
    },
  };
}
