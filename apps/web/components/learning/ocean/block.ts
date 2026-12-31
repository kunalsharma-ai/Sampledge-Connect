import { learnFile, type OceanPlace } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';

/**
 * A piece of the real sea floor, cut out like a cake (docs/ocean-explorer.md → Places). 257 × 257
 * heights in metres from `/learn/ocean/<id>.bin`, north away from the camera.
 */
export const DOTS = 257;
const KM = 111.2;
/** Half its width, and the height the whole relief is drawn. */
const HALF = 1;
const TALL = 0.62;
export interface Block {
  group: THREE.Group;
  /** How many times too high it is drawn. */
  times: number;
  low: number;
  top: number;
  /** How far its side is really, in kilometres. */
  km: number;
  level(m: number): void;
  tick(time: number): void;
  /** Where metres at a place stand in the picture; null outside. */
  spot(lat: number, lon: number): { at: THREE.Vector3; m: number } | null;
  /** Metres under a point of the picture. */
  under(p: THREE.Vector3): number;
  mesh: THREE.Mesh;
}
const TINT = /* glsl */ `
  vec3 tint(float m) {
    if (m > 0.0) {
      vec3 c = mix(vec3(0.42, 0.56, 0.30), vec3(0.66, 0.56, 0.38), smoothstep(100.0, 1500.0, m));
      return mix(c, vec3(0.93, 0.93, 0.95), smoothstep(2300.0, 3900.0, m));
    }
    float d = -m;
    vec3 c = mix(vec3(0.90, 0.86, 0.66), vec3(0.42, 0.82, 0.78), smoothstep(0.0, 140.0, d));
    c = mix(c, vec3(0.18, 0.60, 0.76), smoothstep(140.0, 1200.0, d));
    c = mix(c, vec3(0.16, 0.42, 0.70), smoothstep(1200.0, 3200.0, d));
    c = mix(c, vec3(0.22, 0.27, 0.58), smoothstep(3200.0, 5200.0, d));
    c = mix(c, vec3(0.42, 0.20, 0.52), smoothstep(5200.0, 7200.0, d));
    return mix(c, vec3(0.82, 0.20, 0.42), smoothstep(7200.0, 10500.0, d));
  }`;

export async function loadBlock(place: OceanPlace, light: boolean): Promise<Block> {
  const r = await fetch(learnFile(`/learn/ocean/${place.id}.bin`), { cache: 'force-cache' });
  if (!r.ok) throw new Error(`${place.id}: ${r.status}`);
  const h = new Int16Array(await r.arrayBuffer());
  if (h.length !== DOTS * DOTS) throw new Error(`${place.id}: ${h.length}`);
  let low = 0;
  let top = -1e6;
  for (const v of h) {
    if (v < low) low = v;
    if (v > top) top = v;
  }
  const km = place.tall * KM;
  const real = (2 * HALF) / km / 1000; // picture units in a metre
  const up = TALL / Math.max(3000, Math.max(top, 0) - low);
  const times = up / real;
  const mid = (low + Math.max(top, 0)) / 2;
  const y = (m: number) => (m - mid) * up;
  const base = y(low) - 0.16;
  const step = light ? 2 : 1;
  const n = (DOTS - 1) / step;
  const at: number[] = [];
  const metres: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const v = h[j * step * DOTS + i * step]!;
      at.push((i / n) * 2 * HALF - HALF, y(v), (j / n) * 2 * HALF - HALF);
      metres.push(v);
      if (i < n && j < n) {
        const k = j * (n + 1) + i;
        index.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('metres', new THREE.Float32BufferAttribute(metres, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  const uniforms = { level: { value: 0 }, seconds: { value: 0 }, up: { value: up } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms,
    vertexShader: 'attribute float metres; varying float m; varying vec3 n; varying vec3 p; void main(){ m = metres; n = normal; p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float level; uniform float seconds; varying float m; varying vec3 n; varying vec3 p; ${TINT}
      void main(){
        vec3 q = normalize(n);
        float sun = max(0.0, dot(q, normalize(vec3(-0.75, 0.62, -0.35))));
        vec3 c = tint(m) * (0.34 + 0.95 * sun + 0.12 * q.y);
        // Lines of equal depth, every 1,000 m.
        float k = m / 1000.0; float w = fwidth(k) * 1.1 + 1e-5;
        float line = 1.0 - smoothstep(0.0, w, abs(fract(k + 0.5) - 0.5));
        c = mix(c, c * 1.35 + 0.05, line * 0.42 * step(w, 0.5));
        float under = smoothstep(0.0, 1.0, level - m);
        float net = sin(p.x * 60.0 + seconds + sin(p.z * 45.0)) * sin(p.z * 55.0 - seconds * 1.2 + sin(p.x * 40.0));
        c += vec3(0.3, 0.5, 0.5) * pow(max(0.0, net), 4.0) * under * exp((m - level) / 500.0) * 0.8;
        gl_FragColor = vec4(c, 1.0);
      }`,
  })); // prettier-ignore

  // The four cut sides and the bottom.
  const side: number[] = [];
  const sideM: number[] = [];
  const sides: number[] = [];
  const wall = (put: (k: number) => number) => {
    const from = side.length / 3;
    for (let k = 0; k <= n; k++) {
      const v = put(k) * 3;
      side.push(at[v]!, at[v + 1]!, at[v + 2]!, at[v]!, base, at[v + 2]!);
      sideM.push(0, 1);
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
  sg.setAttribute('down', new THREE.Float32BufferAttribute(sideM, 1));
  sg.setIndex(sides);
  const cut = new THREE.Mesh(sg, new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'attribute float down; varying float d; varying vec3 p; void main(){ d = down; p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying float d; varying vec3 p;
      void main(){ float s = sin(p.y * 90.0 + sin((p.x + p.z) * 7.0) * 1.6) * 0.5 + 0.5;
        vec3 c = mix(vec3(0.22, 0.17, 0.20), vec3(0.36, 0.27, 0.26), s) * (1.15 - 0.6 * d);
        gl_FragColor = vec4(c + vec3(0.25, 0.22, 0.2) * smoothstep(0.03, 0.0, d), 1.0); }`,
  })); // prettier-ignore

  const S = HALF * 0.9985;
  const box = new THREE.BoxGeometry(2 * S, 1, 2 * S).translate(0, -0.5, 0);
  const waterMat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 q; varying vec3 f; varying vec3 e; varying float h; void main(){ q = position; f = normal; h = position.y; vec4 w = modelMatrix*vec4(position,1.); e = cameraPosition - w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform float seconds; varying vec3 q; varying vec3 f; varying vec3 e; varying float h;
      void main(){
        if (f.y < -0.5) discard;
        vec3 v = normalize(e);
        if (f.y > 0.5) {
          float r = sin(q.x * 31.0 + seconds * 1.1 + 3.0 * sin(q.z * 7.0 + q.x * 3.0)) * 0.6 + sin(q.z * 43.0 - seconds * 0.9 + 4.0 * sin(q.x * 5.3 - q.z * 4.0)) * 0.4;
          vec3 n = normalize(vec3(r * 0.03, 1.0, r * 0.024));
          float shine = pow(max(0.0, dot(reflect(normalize(vec3(0.75, -0.62, 0.35)), n), v)), 60.0);
          float rim = pow(1.0 - max(0.0, v.y), 2.0);
          gl_FragColor = vec4(vec3(0.05, 0.36, 0.56) + vec3(0.25, 0.4, 0.45) * rim + r * 0.012 + shine * 0.35, 0.36 + 0.3 * rim);
        } else gl_FragColor = vec4(mix(vec3(0.10, 0.55, 0.74), vec3(0.01, 0.08, 0.26), pow(-h, 0.7)), 0.5 - 0.25 * h);
      }`,
  }); // prettier-ignore
  const water = new THREE.Mesh(box, waterMat);
  water.renderOrder = 2;
  const group = new THREE.Group();
  group.add(mesh, cut, water);
  const [lat0, lon0] = place.at;
  const wide = place.tall / Math.cos((lat0 * Math.PI) / 180);
  const cell = (u: number, v: number) => {
    const [i, j] = [u * (DOTS - 1), v * (DOTS - 1)];
    const [a, b] = [Math.min(DOTS - 2, Math.floor(i)), Math.min(DOTS - 2, Math.floor(j))];
    const [s, t] = [i - a, j - b];
    const k = b * DOTS + a;
    return (h[k]! * (1 - s) + h[k + 1]! * s) * (1 - t) + (h[k + DOTS]! * (1 - s) + h[k + DOTS + 1]! * s) * t; // prettier-ignore
  };
  const level = (m: number) => {
    const s = y(-m);
    water.position.y = s;
    water.scale.y = Math.max(0.0001, s - base);
    water.visible = -m > low;
    uniforms.level.value = -m;
  };
  level(0);
  return {
    group, times, low, top, km, level, mesh,
    tick: (time) => (uniforms.seconds.value = time),
    spot(lat, lon) {
      const u = (lon - lon0) / wide + 0.5;
      const v = 0.5 - (lat - lat0) / place.tall;
      if (u < 0 || u > 1 || v < 0 || v > 1) return null;
      const m = cell(u, v);
      return { at: new THREE.Vector3((u * 2 - 1) * HALF, y(m), (v * 2 - 1) * HALF), m };
    },
    under: (p) => cell(Math.max(0, Math.min(1, (p.x / HALF + 1) / 2)), Math.max(0, Math.min(1, (p.z / HALF + 1) / 2))), // prettier-ignore
  }; // prettier-ignore
}
