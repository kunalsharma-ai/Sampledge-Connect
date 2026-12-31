import { MOUNTAIN_STOPS, MOUNTAIN_TOP } from '@sampledge/contracts';
import { THREE } from '@sampledge/game-boards/three';
import { body, tinted } from '../ocean/shapes';
import { createClouds, smooth, type Light } from './light';

/**
 * The climb (docs/mountain-explorer.md → The climb): a drawn mountain as high as Everest that rises
 * from the sea. One unit is a kilometre. The tower has its true size; everything else that stands
 * on the way is drawn much larger than it is.
 */
export const HEIGHTS = [0, ...MOUNTAIN_STOPS.map((s) => s.height)];
/** Stops stand equally far apart on the way; the gauge shows the real metres between them. */
export const stepOf = (m: number) => {
  let i = 0;
  while (i < HEIGHTS.length - 2 && m > HEIGHTS[i + 1]!) i++;
  return i + (m - HEIGHTS[i]!) / (HEIGHTS[i + 1]! - HEIGHTS[i]!);
};
export const metresOf = (step: number) => {
  const i = Math.max(0, Math.min(HEIGHTS.length - 2, Math.floor(step)));
  return HEIGHTS[i]! + (HEIGHTS[i + 1]! - HEIGHTS[i]!) * Math.max(0, Math.min(1, step - i));
};

const TOP = MOUNTAIN_TOP / 1000;
const WIDE = 11;
const BEND = 1.42;
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const noise = (x: number, y: number) => {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  const [a, b] = [u * u * (3 - 2 * u), v * v * (3 - 2 * v)];
  const at = (p: number, q: number) => rnd(p * 57.3 + q * 113.7);
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; // prettier-ignore
};
const ridges = (x: number, y: number) => {
  let [sum, size, weight] = [0, 0.5, 1];
  for (let k = 0; k < 6; k++) {
    const r = (1 - Math.abs(noise(x, y) * 2 - 1)) ** 2 * weight;
    sum += r * size;
    weight = Math.min(1, r * 1.8);
    size *= 0.5;
    [x, y] = [x * 1.62 + y * 1.18 + 5.2, y * 1.62 - x * 1.18 + 1.3];
  }
  return sum;
};
/** The mountain before level places are cut into it. */
function rawAt(x: number, z: number) {
  const r = Math.hypot(x, z);
  const p = 1 - r / WIDE;
  if (p <= 0) return -0.06 + p * 0.5;
  // Ridges run down from the top, so the noise is stretched along the slope.
  const k = ridges(x * 0.42 + 9, z * 0.42 + 4) - 0.42;
  const h = TOP * p ** BEND + k * 3.4 * smooth(0, 1.9, r) * p ** 0.4 * smooth(0, 0.16, p);
  return Math.max(0.012, Math.min(TOP - r * 0.42, h));
}
const TURN = Math.PI * 1.75;
/** The way winds from stop to stop, however few metres lie between them. */
export const angleOf = (km: number) => 0.7 + (stepOf(km * 1000) / (HEIGHTS.length - 1)) * TURN;
/** Where the way passes a height: the outermost place on its side that is so high. */
export function wayAt(km: number, out = new THREE.Vector3()) {
  const a = angleOf(km);
  let r = WIDE;
  while (r > 0.02 && rawAt(Math.cos(a) * r, Math.sin(a) * r) < Math.min(km, TOP - 0.012)) r -= 0.03; // prettier-ignore
  r = Math.max(0, r);
  return out.set(Math.cos(a) * r, km, Math.sin(a) * r);
}
/** How wide the level ground of a stop is. */
const LEVEL: Record<string, number> = { capital: 0.72, trees: 0.62, train: 1, town: 0.72, camp: 0.66, mouse: 0.34, deathzone: 0.3 }; // prettier-ignore
const SHELVES = MOUNTAIN_STOPS.filter((s) => LEVEL[s.id]).map((s) => ({ at: wayAt(s.height / 1000), wide: LEVEL[s.id]! })); // prettier-ignore
/** Kilometres above the sea. */
export function heightAt(x: number, z: number) {
  let h = rawAt(x, z);
  for (const { at, wide } of SHELVES) {
    const d = Math.hypot(x - at.x, z - at.z);
    if (d < wide * 2)
      h += (at.y - h) * smooth(wide * 2, wide * 0.95, d) * smooth(0.04, 0.3, Math.hypot(x, z));
  }
  return h;
}

const paint = (hex: string) => {
  const c = new THREE.Color(hex);
  return (_a: number, round: number, out: THREE.Color) => out.copy(c).multiplyScalar(0.85 + round * 0.15); // prettier-ignore
};
const plain = (hex: string, flat = false) => new THREE.MeshLambertMaterial({ color: hex, flatShading: flat }); // prettier-ignore
const skin = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
const put = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  return o;
};
type Thing = { group: THREE.Group; tick?: (time: number) => void };

/** What stands at each stop. Local axes: up is y, +z looks away from the mountain. */
export const THINGS: Record<string, () => Thing> = {
  tower() {
    const group = new THREE.Group();
    const [glass, edge] = [plain('#9fb6cc'), plain('#dfe9f5')];
    let y = 0;
    const steps = [[0.036, 0.16], [0.031, 0.13], [0.026, 0.12], [0.021, 0.11], [0.016, 0.09], [0.011, 0.07], [0.006, 0.06], [0.0022, 0.088]] as const; // prettier-ignore
    for (const [w, h] of steps) {
      group.add(put(new THREE.CylinderGeometry(w * 0.92, w, h, 9), glass, 0, y + h / 2));
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3;
        group.add(put(new THREE.CylinderGeometry(w * 0.4, w * 0.45, h * 0.94, 8), edge, Math.cos(a) * w * 0.8, y + h * 0.47, Math.sin(a) * w * 0.8)); // prettier-ignore
      }
      y += h;
    }
    // Low houses round it, or its size says nothing.
    for (let i = 0; i < 26; i++) {
      const h = 0.02 + rnd(i) * 0.09;
      const a = i * 2.4;
      const r = 0.1 + Math.sqrt(i) * 0.05;
      group.add(put(new THREE.BoxGeometry(0.03, h, 0.03), edge, Math.cos(a) * r, h / 2, Math.sin(a) * r)); // prettier-ignore
    }
    return { group };
  },
  capital() {
    const group = new THREE.Group();
    const walls = ['#c9764f', '#d99a6c', '#e8c9a0', '#b9633f', '#f0e0c8'].map((c) => plain(c));
    for (let i = 0; i < 120; i++) {
      const a = i * 2.399;
      const r = 0.05 + Math.sqrt(i) * 0.052;
      const h = (i % 11 === 0 ? 0.13 : 0.04) + rnd(i + 5) * 0.05;
      const b = put(new THREE.BoxGeometry(0.052, h, 0.052), walls[i % 5]!, Math.cos(a) * r, h / 2, Math.sin(a) * r * 0.75); // prettier-ignore
      b.rotation.y = rnd(i) * 0.5;
      group.add(b);
    }
    return { group };
  },
  trees() {
    const group = new THREE.Group();
    const [bark, leaf, dark] = [plain('#6b4a33'), plain('#4f7a3a', true), plain('#355c2c', true)];
    for (let i = 0; i < 11; i++) {
      const s = 0.75 + rnd(i) * 0.7;
      const [x, z] = [(rnd(i + 40) - 0.5) * 1.05, (rnd(i + 80) - 0.5) * 0.55];
      const t = put(new THREE.CylinderGeometry(0.009 * s, 0.018 * s, 0.12 * s, 6), bark, x, 0.05 * s, z); // prettier-ignore
      t.rotation.z = (rnd(i + 3) - 0.5) * 0.4;
      group.add(t);
      for (let k = 0; k < 6; k++)
        group.add(put(new THREE.IcosahedronGeometry((0.062 - k * 0.006) * s, 1), k % 2 ? leaf : dark, x + (rnd(i * 9 + k) - 0.5) * 0.08 * s, (0.1 + k * 0.027) * s, z + (rnd(i * 7 + k) - 0.5) * 0.08 * s)); // prettier-ignore
    }
    return { group };
  },
  train() {
    const group = new THREE.Group();
    const run = new THREE.Group();
    const [green, gold, glass, steel] = [plain('#1f6b45'), plain('#f0c04a'), plain('#1a2634'), plain('#8c8f96')]; // prettier-ignore
    for (const z of [-0.026, 0.026]) group.add(put(new THREE.BoxGeometry(2.6, 0.006, 0.006), steel, 0, 0.05, z)); // prettier-ignore
    group.add(put(new THREE.BoxGeometry(2.6, 0.05, 0.14), plain('#7d7466'), 0, 0.02));
    for (let i = 0; i < 5; i++) {
      const x = i * 0.27;
      run.add(put(new THREE.BoxGeometry(0.25, 0.085, 0.08), green, x, 0.105), put(new THREE.BoxGeometry(0.252, 0.01, 0.082), gold, x, 0.083), put(new THREE.CylinderGeometry(0.04, 0.04, 0.25, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), steel, x, 0.146)); // prettier-ignore
      for (let k = 0; k < 6; k++) run.add(put(new THREE.BoxGeometry(0.026, 0.03, 0.084), glass, x - 0.098 + k * 0.039, 0.115)); // prettier-ignore
    }
    group.add(run);
    return { group, tick: (t) => (run.position.x = -0.54 + Math.sin(t * 0.25) * 0.3) };
  },
  town() {
    const group = new THREE.Group();
    const walls = ['#8aa4b8', '#b8bec6', '#a87f62', '#7f8f9c'].map((c) => plain(c));
    const roof = plain('#d8dde2');
    for (let i = 0; i < 70; i++) {
      const a = i * 2.399;
      const r = 0.05 + Math.sqrt(i) * 0.062;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r * 0.75];
      const h = 0.04 + rnd(i) * 0.025;
      const house = new THREE.Group();
      const top = put(new THREE.BoxGeometry(0.078, 0.006, 0.078), roof, 0, h);
      top.rotation.x = 0.16;
      house.add(put(new THREE.BoxGeometry(0.066, h, 0.062), walls[i % 4]!, 0, h / 2), top);
      house.position.set(x, 0, z);
      house.rotation.y = rnd(i + 9) * 1.2;
      group.add(house);
    }
    return { group };
  },
  camp() {
    const group = new THREE.Group();
    const cloth = ['#f59a23', '#ffcf33', '#e2542d', '#2f8fd8'].map((c) => plain(c, true));
    for (let i = 0; i < 17; i++) {
      const a = i * 2.399;
      const r = 0.1 + Math.sqrt(i) * 0.12;
      const t = put(new THREE.SphereGeometry(0.062, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), cloth[i % 4]!, Math.cos(a) * r, 0, Math.sin(a) * r * 0.7); // prettier-ignore
      t.scale.set(1.25, 0.95, 0.9);
      t.rotation.y = rnd(i) * 3;
      group.add(t, put(new THREE.CircleGeometry(0.03, 8, 0, Math.PI), plain('#22303c'), t.position.x, 0, t.position.z + 0.057)); // prettier-ignore
    }
    const flags: THREE.Mesh[] = [];
    group.add(put(new THREE.CylinderGeometry(0.005, 0.005, 0.42, 6), plain('#d8c9a8'), 0, 0.21));
    ['#2f6fd8', '#f4f4f4', '#d8332f', '#2f9f4f', '#f2c22f'].forEach((c, k) => {
      for (const side of [-1, 1])
        for (let i = 0; i < 2; i++) {
          const q = (k + i * 5 + 1) / 11;
          const f = put(new THREE.PlaneGeometry(0.036, 0.032), new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }), side * q * 0.62, 0.41 - q * 0.36 - Math.sin(q * Math.PI) * 0.04, 0.02); // prettier-ignore
          flags.push(f);
          group.add(f);
        }
    });
    return {
      group,
      tick: (t) => flags.forEach((f, i) => (f.rotation.y = Math.sin(t * 5 + i * 1.7) * 0.6)),
    };
  },
  mouse() {
    const group = new THREE.Group();
    const fur = paint('#b98d5e');
    const pale = new THREE.Color('#efe0c8');
    const all = body([[0.2, 0.004, 0.004, 0.055], [0.175, 0.022, 0.02, 0.06], [0.12, 0.048, 0.044, 0.075], [0.05, 0.062, 0.056, 0.078], [-0.05, 0.08, 0.072, 0.082], [-0.14, 0.074, 0.07, 0.076], [-0.2, 0.012, 0.012, 0.055]], (a, round, out) => { // prettier-ignore
      fur(a, round, out);
      if (round < -0.35) out.lerp(pale, 0.8);
      out.lerp(new THREE.Color('#d8a03c'), 0.55 * smooth(0.55, 0.85, a) * smooth(-0.6, 0, round)).multiplyScalar(0.9 + rnd(a * 997 + round * 313) * 0.16);
    }); // prettier-ignore
    group.add(new THREE.Mesh(all, skin()));
    const [ear, pink, black] = [plain('#a57a50'), plain('#e8b4a0'), plain('#0c0a08')];
    for (const s of [-1, 1]) {
      const e = put(new THREE.SphereGeometry(0.036, 14, 10), ear, 0.075, 0.148, s * 0.036);
      e.scale.set(0.35, 1.1, 0.85);
      const inner = put(new THREE.SphereGeometry(0.028, 12, 8), pink, 0.083, 0.148, s * 0.037);
      inner.scale.set(0.3, 1.05, 0.8);
      group.add(e, inner, put(new THREE.SphereGeometry(0.0105, 12, 8), black, 0.142, 0.092, s * 0.031)); // prettier-ignore
      group.add(put(new THREE.SphereGeometry(0.003, 6, 4), new THREE.MeshBasicMaterial({ color: '#fff' }), 0.15, 0.097, s * 0.036)); // prettier-ignore
      for (const x of [0.09, -0.12]) {
        const f = put(new THREE.SphereGeometry(0.016, 10, 6), pink, x + 0.015, 0.008, s * 0.045);
        f.scale.set(1.7, 0.5, 0.8);
        group.add(f);
      }
      for (let k = 0; k < 3; k++) {
        const w = put(new THREE.CylinderGeometry(0.0008, 0.0004, 0.07, 3), black, 0.18, 0.062 + (k - 1) * 0.004, s * 0.042); // prettier-ignore
        w.rotation.set(s * (1.5 + (k - 1) * 0.18), 0, -0.3);
        group.add(w);
      }
    }
    group.add(put(new THREE.SphereGeometry(0.007, 8, 6), pink, 0.2, 0.058));
    const tail = new THREE.CatmullRomCurve3([[-0.19, 0.05, 0], [-0.27, 0.02, 0.02], [-0.34, 0.012, 0.09], [-0.36, 0.014, 0.17]].map((p) => new THREE.Vector3(...(p as [number, number, number])))); // prettier-ignore
    group.add(new THREE.Mesh(new THREE.TubeGeometry(tail, 24, 0.0055, 6), plain('#8a6848')));
    const outer = new THREE.Group();
    for (const [x, k] of [[0.1, 0.02], [-0.11, 0.032]] as const) for (const z of [-1, 1]) group.add(put(new THREE.SphereGeometry(k, 12, 8).scale(1, 1.35, 0.8), plain('#a57a50'), x, 0.035, z * 0.042)); // prettier-ignore
    group.rotation.y = -0.6;
    group.scale.setScalar(1.7);
    outer.add(group);
    return { group: outer, tick: (t) => (group.position.y = Math.max(0, Math.sin(t * 9)) * 0.004) };
  },
  goose() {
    const group = new THREE.Group();
    const wings: [THREE.Mesh, number][] = [];
    const fly = new THREE.Group();
    const wing = () => {
      const s = new THREE.Shape();
      s.moveTo(0.05, 0);
      s.quadraticCurveTo(0.08, 0.14, 0.02, 0.27);
      s.quadraticCurveTo(-0.03, 0.31, -0.06, 0.26);
      s.quadraticCurveTo(-0.08, 0.1, -0.09, 0);
      return tinted(new THREE.ShapeGeometry(s, 10).rotateX(Math.PI / 2), '#dfe3e6', '#4a4f55', 2);
    };
    const skinned = skin();
    for (let i = 0; i < 7; i++) {
      const bird = new THREE.Group();
      const row = Math.ceil(i / 2);
      const s = i % 2 ? 1 : -1;
      bird.add(new THREE.Mesh(body([[0.21, 0.004, 0.004, 0.026], [0.185, 0.013, 0.012, 0.028], [0.16, 0.017, 0.016, 0.03], [0.13, 0.011, 0.011, 0.022], [0.075, 0.017, 0.017, 0.008], [0.0, 0.036, 0.036, 0], [-0.08, 0.026, 0.028, 0.004], [-0.16, 0.004, 0.018, 0.01]], (a, round, out) => { // prettier-ignore
        const head = a < 0.3;
        out.set(a < 0.06 ? '#f0a02c' : head ? '#fafafa' : '#c9ced2');
        if (head && a > 0.1 && ((a > 0.12 && a < 0.15) || (a > 0.19 && a < 0.22)) && round > 0) out.set('#15171a'); // prettier-ignore
        if (a > 0.3 && a < 0.45 && round > 0.2) out.set('#4d5257');
        if (a > 0.86) out.set('#f2f2f2');
      }), skinned)); // prettier-ignore
      for (const k of [-1, 1]) {
        const w = new THREE.Mesh(wing(), skinned);
        w.scale.z = k;
        w.position.set(0, 0.016, k * 0.02);
        wings.push([w, k]);
        bird.add(w);
      }
      bird.position.set(-row * 0.24, (rnd(i) - 0.5) * 0.05, s * row * 0.24);
      fly.add(bird);
    }
    fly.scale.setScalar(1.35);
    group.add(fly);
    return {
      group,
      tick(t) {
        wings.forEach(([w, k], i) => (w.rotation.x = -k * (Math.sin(t * 5.2 - Math.floor(i / 2) * 0.7) * 0.55 + 0.08))); // prettier-ignore
        fly.position.set(Math.sin(t * 0.3) * 0.18, 0.34 + Math.sin(t * 0.7) * 0.04, 0.35);
        fly.rotation.y = 0.35;
      },
    };
  },
  deathzone() {
    const group = new THREE.Group();
    // Two roped climbers in down suits.
    const [suit, second, dark] = [plain('#e8472d'), plain('#f2b51f'), plain('#20262e')];
    [suit, second].forEach((c, i) => {
      const p = new THREE.Group();
      for (const s of [-1, 1]) {
        const leg = put(new THREE.CapsuleGeometry(0.02, 0.09, 4, 8), c, s * 0.024 + (s > 0 ? 0.03 : -0.02), 0.075); // prettier-ignore
        leg.rotation.z = s * 0.28;
        const arm = put(new THREE.CapsuleGeometry(0.015, 0.08, 4, 8), c, s * 0.055, 0.2, 0.01);
        arm.rotation.z = s * 0.7;
        p.add(leg, arm, put(new THREE.BoxGeometry(0.04, 0.018, 0.026), dark, leg.position.x + s * 0.018, 0.012)); // prettier-ignore
      }
      p.add(put(new THREE.CapsuleGeometry(0.042, 0.07, 6, 12), c, 0, 0.19), put(new THREE.SphereGeometry(0.033, 14, 10), c, 0.006, 0.285), put(new THREE.SphereGeometry(0.024, 12, 8), dark, 0.018, 0.285, 0.012), put(new THREE.BoxGeometry(0.04, 0.09, 0.055), dark, -0.045, 0.2)); // prettier-ignore
      p.position.set(0.18 - i * 0.42, -i * 0.05, 0.05);
      group.add(p);
    });
    const rope = new THREE.CatmullRomCurve3([[0.18, 0.17, 0.08], [0, 0.07, 0.1], [-0.24, 0.12, 0.08]].map((p) => new THREE.Vector3(...(p as [number, number, number])))); // prettier-ignore
    group.add(new THREE.Mesh(new THREE.TubeGeometry(rope, 16, 0.004, 5), plain('#4fc3f7')));
    return { group };
  },
  top() {
    const group = new THREE.Group();
    const cloth = new THREE.PlaneGeometry(0.2, 0.12, 14, 4).translate(0.1, 0, 0);
    const rest = Float32Array.from(cloth.attributes.position!.array);
    const flag = put(cloth, new THREE.MeshLambertMaterial({ color: '#ff5a5a', side: THREE.DoubleSide }), 0, 0.34); // prettier-ignore
    group.add(
      put(new THREE.CylinderGeometry(0.005, 0.005, 0.42, 6), plain('#e8eef5'), 0, 0.2),
      flag,
    );
    return {
      group,
      tick(t) {
        const p = cloth.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(rest[i * 3]! * 34 - t * 7) * rest[i * 3]! * 0.16); // prettier-ignore
        p.needsUpdate = true;
        cloth.computeVertexNormals();
      },
    };
  },
};

export interface Climb {
  group: THREE.Group;
  stops: THREE.Vector3[];
  camera(step: number, wide: number, camera: THREE.PerspectiveCamera, sway: number): THREE.Vector3;
  tick(km: number, time: number, camera: THREE.Camera): void;
}
export function createClimb(l: Light, light: boolean): Climb {
  const group = new THREE.Group();
  const [rings, round] = light ? [130, 220] : [230, 400];
  const at = new Float32Array((rings + 1) * (round + 1) * 3);
  const index: number[] = [];
  for (let i = 0; i <= rings; i++)
    for (let j = 0; j <= round; j++) {
      const r = (i / rings) ** 1.15 * WIDE * 1.03;
      const a = (j / round) * Math.PI * 2;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      const k = i * (round + 1) + j;
      at.set([x, heightAt(x, z), z], k * 3);
      if (i < rings && j < round) index.push(k, k + 1, k + round + 1, k + 1, k + round + 2, k + round + 1); // prettier-ignore
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  group.add(new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: l,
    vertexShader: 'varying vec3 p; varying vec3 n; varying float far; void main(){ p = position; n = normal; vec4 e = modelViewMatrix*vec4(position,1.); far = -e.z; gl_Position = projectionMatrix*e; }',
    fragmentShader: `uniform vec3 sun; uniform vec3 glow; uniform vec3 low; uniform float day; varying vec3 p; varying vec3 n; varying float far;
      float h2(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
      float nz(vec2 q){ vec2 i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      float fb(vec2 q){ return nz(q)*.5 + nz(q*2.1+3.)*.27 + nz(q*4.3+7.)*.15 + nz(q*9.1)*.08; }
      void main(){
        float a = fb(p.xz * 1.6), b = fb(p.xz * 9.0 + p.y * 3.0), f = fb(vec2(p.x + p.z, p.y * 5.0) * 3.0);
        vec3 q = normalize(n + (vec3(nz(p.xz * 26.0), 0.5, nz(p.xz * 26.0 + 40.0)) - 0.5) * 0.5);
        float steep = 1.0 - q.y; float h = p.y + (a - 0.5) * 0.9;
        vec3 wood = mix(vec3(0.10, 0.23, 0.11), vec3(0.20, 0.35, 0.15), b);
        vec3 field = mix(vec3(0.42, 0.45, 0.22), vec3(0.55, 0.50, 0.30), b);
        vec3 rock = mix(vec3(0.30, 0.27, 0.26), vec3(0.50, 0.45, 0.41), f * 0.7 + b * 0.4);
        vec3 snow = mix(vec3(0.86, 0.90, 0.97), vec3(1.0), b);
        float fine = nz(p.xz * 48.0 + p.y * 30.0) * 0.6 + nz(p.xz * 110.0 + p.y * 70.0) * 0.4; rock *= 0.72 + 0.5 * fine; snow *= 0.93 + 0.1 * fine; field *= 0.8 + 0.36 * fine; wood *= 0.7 + 0.5 * fine;
        vec3 c = mix(vec3(0.80, 0.72, 0.50), wood, smoothstep(0.03, 0.16, p.y));
        c = mix(c, field, smoothstep(3.7, 4.6, h));
        c = mix(c, rock, smoothstep(4.7, 5.4, h));
        c = mix(c, rock, smoothstep(0.42, 0.62, steep) * smoothstep(0.3, 1.5, p.y));
        c = mix(c, snow, smoothstep(5.2, 6.3, h + (0.5 - steep) * 1.4) * (1.0 - smoothstep(0.50, 0.68, steep)));
        float s = max(0.0, dot(q, normalize(sun)));
        c *= vec3(0.36, 0.43, 0.56) * (0.55 + 0.45 * day) * (0.7 + 0.3 * q.y) + glow * s * 0.95;
        gl_FragColor = vec4(mix(c, low, smoothstep(3.0, 26.0, far) * 0.55), 1.0);
      }`,
  }))); // prettier-ignore
  const sea = new THREE.Mesh(new THREE.CircleGeometry(60, 48).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: l,
    vertexShader: 'varying vec3 w; varying vec3 e; void main(){ vec4 q = modelMatrix*vec4(position,1.); w = q.xyz; e = cameraPosition - q.xyz; gl_Position = projectionMatrix*viewMatrix*q; }',
    fragmentShader: `uniform float seconds; uniform vec3 low; varying vec3 w; varying vec3 e;
      void main(){ vec3 v = normalize(e); float r = length(w.xz);
        float wave = sin(w.x * 7.0 + seconds + 2.0 * sin(w.z * 2.0)) * sin(w.z * 9.0 - seconds * 0.8);
        vec3 c = mix(vec3(0.16, 0.60, 0.66), vec3(0.03, 0.26, 0.46), smoothstep(10.8, 12.6, r)) + wave * 0.018;
        gl_FragColor = vec4(mix(c, low, pow(1.0 - max(0.0, v.y), 3.0) * 0.9), 1.0); }`,
  })); // prettier-ignore
  group.add(sea);

  // Trees from the shore up to where it gets too cold, much larger than real ones.
  const many = light ? 900 : 3200;
  const cone = new THREE.ConeGeometry(0.035, 0.13, 5).translate(0, 0.055, 0);
  const wood = new THREE.InstancedMesh(cone, plain('#2f5a34', true), many);
  const m = new THREE.Matrix4();
  let n = 0;
  for (let i = 0; n < many && i < many * 6; i++) {
    const a = rnd(i) * Math.PI * 2;
    const r = Math.sqrt(rnd(i + 9999)) * WIDE;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const h = heightAt(x, z);
    if (h < 0.08 || h > 4.4 + rnd(i + 5) * 0.4) continue;
    const s = 0.7 + rnd(i + 77) * 0.8;
    m.makeScale(s, s, s).setPosition(x, h - 0.012, z);
    wood.setMatrixAt(n++, m);
  }
  wood.count = n;
  group.add(wood);
  const [bright, soft] = [new THREE.DirectionalLight('#fff4e0', 2.6), new THREE.HemisphereLight('#cfe4ff', '#6b6558', 1.7)]; // prettier-ignore
  group.add(bright, soft);

  const stops = MOUNTAIN_STOPS.map((s) => wayAt(s.height / 1000));
  const ticks: ((time: number) => void)[] = [];
  MOUNTAIN_STOPS.forEach((s, i) => {
    const p = stops[i]!;
    const a = angleOf(p.y);
    const thing = THINGS[s.id]!();
    if (s.id === 'tower') p.set(Math.cos(a) * (WIDE + 0.25), 0, Math.sin(a) * (WIDE + 0.25));
    thing.group.position.copy(p);
    thing.group.rotation.y = Math.PI / 2 - a;
    // The tower stands on a bank in front of the shore.
    if (s.id === 'tower') thing.group.add(put(new THREE.CylinderGeometry(0.7, 0.85, 0.05, 40), plain('#d8c391'), 0, -0.022)); // prettier-ignore
    if (thing.tick) ticks.push(thing.tick);
    group.add(thing.group);
  });
  // The way up.
  const way: THREE.Vector3[] = [];
  for (let k = 0; k <= 420; k++) {
    const p = wayAt(metresOf((k / 420) * (HEIGHTS.length - 1)) / 1000);
    way.push(p.setY(Math.max(p.y, heightAt(p.x, p.z)) + 0.02));
  }
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 6, 4), new THREE.MeshBasicMaterial({ color: '#ff5a4d' }), way.length); // prettier-ignore
  way.forEach((p, i) => dots.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  group.add(dots);
  // The red line of 8,000 metres.
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.53, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff3f8f', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })); // prettier-ignore
  ring.position.y = 8;
  group.add(ring);
  const sky = createClouds(light ? 14 : 30, (i) => {
    const a = i * 2.399;
    const h = [2.5, 4.4, 6.0][i % 3]! + rnd(i) * 0.5;
    const r = WIDE * (1 - h / TOP) + 1.6 + rnd(i + 4) * 5;
    return { p: new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r), size: 1.6 + rnd(i + 8) * 1.8 }; // prettier-ignore
  });
  group.add(sky.group);

  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();
  const between = (list: (i: number) => THREE.Vector3, s: number, out: THREE.Vector3) => {
    const i = Math.max(0, Math.min(HEIGHTS.length - 2, Math.floor(s)));
    const k = Math.max(0, Math.min(1, s - i));
    return out.copy(list(i)).lerp(list(i + 1), k * k * (3 - 2 * k));
  };
  /** At the foot the whole mountain is seen; at a stop what stands there. */
  const looks = [new THREE.Vector3(0, 3.6, 0), ...stops.map((p, i) => p.clone().add(new THREE.Vector3(0, i === 0 ? 0.42 : MOUNTAIN_STOPS[i]!.id === 'goose' ? 0.36 : 0.12, 0)))]; // prettier-ignore
  const eyes = looks.map((p, i) => {
    if (!i) return new THREE.Vector3(Math.cos(0.75) * 24, 6.2, Math.sin(0.75) * 24);
    const s = MOUNTAIN_STOPS[i - 1]!;
    const a = angleOf(s.height / 1000) + (s.id === 'tower' ? 0.02 : 0.1);
    const r = Math.hypot(p.x, p.z);
    const far = { tower: 1.9, mouse: 1.15, top: 1.9, goose: 2.2 }[s.id] ?? 1.75;
    return new THREE.Vector3(Math.cos(a) * (r + far), p.y + (s.id === 'tower' ? 0.12 : 0.42), Math.sin(a) * (r + far)); // prettier-ignore
  });
  return {
    group, stops,
    camera(step, wide, camera, sway) {
      between((i) => looks[i]!, step, look);
      between((i) => eyes[i]!, step, eye);
      // The way between two stops goes round the mountain, not through it.
      const i = Math.max(0, Math.min(HEIGHTS.length - 2, Math.floor(step)));
      const bow = Math.sin(Math.max(0, Math.min(1, step - i)) * Math.PI);
      const r = Math.max(0.01, Math.hypot(eye.x, eye.z));
      const [ra, rb] = [eyes[i]!, eyes[i + 1]!].map((e) => Math.hypot(e.x, e.z));
      const k = Math.max(r, Math.min(ra!, rb!)) + bow * 1.2;
      eye.set((eye.x / r) * k, eye.y + bow * 0.5, (eye.z / r) * k);
      eye.sub(look).multiplyScalar(wide).add(look);
      eye.x += Math.sin(sway * 0.21) * 0.07;
      eye.y += Math.sin(sway * 0.33) * 0.035;
      eye.y = Math.max(eye.y, heightAt(eye.x, eye.z) + 0.22);
      camera.position.copy(eye);
      camera.lookAt(look);
      return look;
    },
    tick(km, time, camera) {
      // The sun goes along, so that every stop is in the light; and the sky darkens on the way up.
      const a = Math.atan2(camera.position.z, camera.position.x) - 0.75;
      l.sun.value.set(Math.cos(a) * 0.72, 0.62, Math.sin(a) * 0.72).normalize();
      l.high.value.setRGB(0.17 - 0.012 * km, 0.4 - 0.026 * km, 0.75 - 0.034 * km);
      bright.position.copy(l.sun.value).multiplyScalar(20);
      bright.color.copy(l.glow.value);
      soft.intensity = 0.9 + l.day.value * 0.9;
      for (const t of ticks) t(time);
      sky.group.rotation.y = time * 0.004;
    },
  }; // prettier-ignore
} // prettier-ignore
