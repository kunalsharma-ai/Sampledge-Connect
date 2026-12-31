import { MOUNTAIN_PLACES } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import type { Light } from './light';
import { GROUND, heightsOf, pictureOf, wallMaterial } from './relief';

/**
 * All peaks beside each other, cut out 16 km wide and standing on the sea, at one true scale. One
 * unit of the picture is 10 km.
 */
export const SMALL = 97;
const SIDE = 1.6;
export const GAP = 2.05;
export const KM10 = 10_000;
export const lineX = (i: number) => (i - (MOUNTAIN_PLACES.length - 1) / 2) * GAP;
export interface Line {
  group: THREE.Group;
  meshes: THREE.Mesh[];
  tops: THREE.Vector3[];
}
export async function loadLine(l: Light, sharp: number): Promise<Line> {
  const all = MOUNTAIN_PLACES.length;
  const [h, photo] = await Promise.all([
    heightsOf('/learn/mountains/line.bin', SMALL * SMALL * all),
    pictureOf('/learn/mountains/line.webp', sharp),
  ]);
  const group = new THREE.Group();
  const meshes: THREE.Mesh[] = [];
  const tops: THREE.Vector3[] = [];
  const material = new THREE.ShaderMaterial({
    uniforms: { ...l, photo: { value: photo } },
    vertexShader: 'varying vec2 u; varying vec3 n; void main(){ u = uv; n = normal; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `${GROUND} varying vec2 u; varying vec3 n;
      void main(){ gl_FragColor = vec4(lit(ground(u, 4.0, normalize(n).y), normalize(n), 1.0), 1.0); }`,
  }); // prettier-ignore
  const walls = wallMaterial(l);
  const n = SMALL - 1;
  for (let p = 0; p < all; p++) {
    const at: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    let best = -1;
    let top = new THREE.Vector3();
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const m = h[(p * SMALL + j) * SMALL + i]!;
        const v = new THREE.Vector3((i / n - 0.5) * SIDE, m / KM10, (j / n - 0.5) * SIDE);
        at.push(v.x, v.y, v.z);
        // A little inside its square of the sheet, so that neighbours don't show.
        const [a, b] = [0.01 + (i / n) * 0.98, 0.01 + (j / n) * 0.98];
        uv.push(((p % 4) + a) / 4, 1 - (Math.floor(p / 4) + b) / 3);
        if (m > best) {
          best = m;
          top = v;
        }
        if (i < n && j < n) {
          const k = j * (n + 1) + i;
          index.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material);
    const side: number[] = [];
    const down: number[] = [];
    const sides: number[] = [];
    for (const put of [
      (k: number) => k,
      (k: number) => n * (n + 1) + k,
      (k: number) => k * (n + 1),
      (k: number) => k * (n + 1) + n,
    ]) {
      // prettier-ignore
      const from = side.length / 3;
      for (let k = 0; k <= n; k++) {
        const v = put(k) * 3;
        side.push(at[v]!, at[v + 1]!, at[v + 2]!, at[v]!, 0, at[v + 2]!);
        down.push(0, 1);
        if (k < n) sides.push(from + k * 2, from + k * 2 + 1, from + k * 2 + 2, from + k * 2 + 2, from + k * 2 + 1, from + k * 2 + 3); // prettier-ignore
      }
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(side, 3));
    sg.setAttribute('down', new THREE.Float32BufferAttribute(down, 1));
    sg.setIndex(sides);
    const one = new THREE.Group();
    one.add(mesh, new THREE.Mesh(sg, walls));
    one.position.x = lineX(p);
    mesh.userData.place = MOUNTAIN_PLACES[p]!.id;
    group.add(one);
    meshes.push(mesh);
    tops.push(top.clone().setX(top.x + lineX(p)));
  }
  // The sea they stand on, and a line for every 2,000 m behind them.
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(90, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: l,
    vertexShader: 'varying vec3 w; varying vec3 e; void main(){ vec4 q = modelMatrix*vec4(position,1.); w = q.xyz; e = cameraPosition - q.xyz; gl_Position = projectionMatrix*viewMatrix*q; }',
    fragmentShader: `uniform float seconds; uniform vec3 sun; uniform vec3 glow; uniform vec3 low; uniform vec3 high; varying vec3 w; varying vec3 e;
      void main(){ vec3 v = normalize(e);
        float r = sin(w.x * 9.0 + seconds * 0.8 + 2.0 * sin(w.z * 3.0)) * 0.5 + sin(w.z * 13.0 - seconds + 2.0 * sin(w.x * 2.1)) * 0.5;
        vec3 n = normalize(vec3(r * 0.03, 1.0, r * 0.03));
        float rim = pow(1.0 - max(0.0, v.y), 2.5);
        vec3 c = mix(high * 0.55 + vec3(0.0, 0.08, 0.1), low, rim * 0.85);
        c += glow * pow(max(0.0, dot(reflect(-v, n), normalize(sun))), 90.0) * 0.5;
        gl_FragColor = vec4(c, 1.0); }`,
  })); // prettier-ignore
  sea.position.y = -0.002;
  const lines: number[] = [];
  for (const m of [2000, 4000, 6000, 8000]) lines.push(-40, m / KM10, -1.05, 40, m / KM10, -1.05);
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  group.add(sea, new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45 }))); // prettier-ignore
  return { group, meshes, tops };
}
