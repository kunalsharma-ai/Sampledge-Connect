import { THREE } from '@sampledge/game-boards/three';
import { arm, ball, body, fin, geometry, halo, skin, smooth, tinted, type Ring, type Skin, type V3, type Wave } from './shapes'; // prettier-ignore

/**
 * The animals of the dive. They are shaped here by hand, after what the sources say they look like:
 * drawings in 3D, not scans, and not one scale (docs/ocean-explorer.md → Animals).
 */
export interface Creature {
  group: THREE.Group;
  /** What it does besides its swimming. */
  tick?: (time: number, dt: number) => void;
}
const col = (hex: string) => new THREE.Color(hex);
/** Back, side and belly, with soft spots. */
const coat = (back: string, belly: string, spots = '', edge: [number, number] = [-0.5, 0.25]) => {
  const [b, w, s] = [col(back), col(belly), col(spots || back)];
  return (along: number, round: number, out: THREE.Color) => {
    out.copy(w).lerp(b, smooth(edge[0], edge[1], round));
    if (!spots) return;
    const n = Math.sin(along * 61 + round * 7) * Math.sin(round * 13 + along * 23) + Math.sin(along * 127) * 0.3; // prettier-ignore
    out.lerp(s, smooth(0.35, 0.9, n) * 0.55);
  };
};
const pair = (g: THREE.BufferGeometry, put: (m: THREE.Matrix4) => void) => {
  const m = new THREE.Matrix4();
  put(m);
  const left = g.clone().applyMatrix4(m);
  const right = left.clone().applyMatrix4(new THREE.Matrix4().makeScale(1, 1, -1));
  return [left, right];
};
const lay = (at: V3, turn: V3) => (m: THREE.Matrix4) => m.compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1)); // prettier-ignore
const add = (g: THREE.Group, m: THREE.Material, ...parts: THREE.BufferGeometry[]) => {
  for (const p of parts) g.add(new THREE.Mesh(p, m));
};
const eyes = (g: THREE.Group, at: V3, r: number, wave?: Wave, iris = '#0a0c12') => {
  const m = skin({ rough: 0.12, wave });
  for (const s of [1, -1]) add(g, m, ball(r, [at[0], at[1], at[2] * s], iris), ball(r * 0.28, [at[0] + r * 0.45, at[1] + r * 0.5, (at[2] + r * 0.62) * s], '#ffffff')); // prettier-ignore
};

interface WhaleLook {
  rings: Ring[];
  back: string;
  belly: string;
  spots?: string;
  edge?: [number, number];
  /** Where the arms are, and how long. */
  arms: [x: number, y: number, z: number, long: number];
  back_fin?: [x: number, y: number, size: number];
  fluke: number;
  eye: V3;
}
function whale(w: WhaleLook): Creature {
  const group = new THREE.Group();
  const tail = w.rings[w.rings.length - 1]!;
  const wave: Wave = { to: 1, rest: w.rings[0]![0] * 0.2, far: tail[0] - w.fluke * 0.8, size: 0.62, speed: 1.15, length: 1.5 }; // prettier-ignore
  const m = skin({ rough: 0.45, wave });
  add(group, m, body(w.rings, coat(w.back, w.belly, w.spots, w.edge), 72, 32));
  const f = w.fluke;
  const lobe = fin([[0.1 * f, 0], [-0.1 * f, 0.55 * f], [-0.62 * f, 1.12 * f], [-0.66 * f, 0.7 * f], [-0.5 * f, 0.2 * f], [-0.42 * f, 0]], w.back, w.back, 0.045); // prettier-ignore
  add(group, m, ...pair(lobe, lay([tail[0] + 0.12, tail[3] ?? 0, 0], [Math.PI / 2, 0, 0])));
  const [ax, ay, az, long] = w.arms;
  const flipper = fin([[0.16, 0], [0.05, long * 0.55], [-0.22, long], [-0.3, long * 0.8], [-0.2, long * 0.3], [-0.2, 0]], w.back, w.back, 0.05); // prettier-ignore
  add(group, m, ...pair(flipper, lay([ax, ay, az], [Math.PI / 2 + 0.55, 0, 0.25])));
  if (w.back_fin) {
    const [x, y, s] = w.back_fin;
    const g = fin([[0.5 * s, 0], [0, 0.42 * s], [-0.42 * s, 0.62 * s], [-0.3 * s, 0.2 * s], [-0.34 * s, 0]], w.back, w.back, 0.03).translate(x, y, 0); // prettier-ignore
    add(group, m, g);
  }
  eyes(group, w.eye, 0.045);
  return { group };
}
const blueWhale = () => {
  const c = whale({
    rings: [[4.1, 0.05, 0.12, -0.02], [3.7, 0.3, 0.42, -0.02], [2.9, 0.52, 0.62, -0.05], [1.6, 0.68, 0.72, -0.08], [0, 0.66, 0.68, -0.03], [-1.7, 0.45, 0.46, 0.04], [-3.1, 0.24, 0.2, 0.08], [-4.1, 0.13, 0.08, 0.08]],
    back: '#5d84a8', belly: '#a9c2d4', spots: '#86a8c4', arms: [1.9, -0.32, 0.55, 1.15], back_fin: [-2.5, 0.36, 0.42], fluke: 1.25, eye: [2.45, -0.12, 0.63],
  }); // prettier-ignore
  // The folds under the throat.
  const folds = skin({ rough: 0.6 });
  for (let i = -5; i <= 5; i++) {
    const z = i * 0.095;
    const y = (x: number) => -0.05 - 0.6 * Math.sqrt(Math.max(0.04, 1 - (z / 0.74) ** 2)) * (0.72 + 0.28 * Math.sin(((x + 0.2) / 4.1) * Math.PI)); // prettier-ignore
    add(c.group, folds, arm([[3.3, y(3.3) + 0.06, z * 0.75], [2.5, y(2.5) - 0.0, z], [1.6, y(1.6) - 0.03, z], [0.6, y(0.6), z]], 0.012, 0.006, '#54728c')); // prettier-ignore
  }
  return c;
};
const spermWhale = () => whale({
  rings: [[3.3, 0.42, 0.3, 0.12], [3.26, 0.62, 0.46, 0.12], [2.6, 0.74, 0.58, 0.1], [1.3, 0.76, 0.66, 0.04], [0, 0.7, 0.64, 0], [-1.5, 0.45, 0.42, 0.02], [-2.7, 0.24, 0.17, 0.04], [-3.5, 0.12, 0.07, 0.04]],
  back: '#5a616b', belly: '#8d949c', spots: '#747b85', edge: [-1, -0.3], arms: [1.05, -0.42, 0.5, 0.7], back_fin: [-1.3, 0.42, 0.34], fluke: 1.15, eye: [1.5, -0.2, 0.64],
}); // prettier-ignore
const beakedWhale = () => whale({
  rings: [[3.0, 0.06, 0.06, -0.12], [2.65, 0.12, 0.12, -0.1], [2.35, 0.32, 0.28, 0.0], [1.7, 0.5, 0.44, 0], [0.4, 0.62, 0.55, -0.02], [-1.1, 0.44, 0.38, 0.02], [-2.2, 0.22, 0.16, 0.05], [-3, 0.11, 0.07, 0.05]],
  back: '#8b7461', belly: '#c9b7a4', spots: '#e4d8c8', arms: [1.2, -0.34, 0.42, 0.6], back_fin: [-1.35, 0.38, 0.4], fluke: 0.95, eye: [2.05, 0.02, 0.36],
}); // prettier-ignore

function turtle(): Creature {
  const group = new THREE.Group();
  const shell = body([[1.25, 0.05, 0.1], [1, 0.26, 0.52], [0.3, 0.4, 0.78], [-0.5, 0.33, 0.6], [-1.3, 0.12, 0.2], [-1.6, 0.03, 0.04]], coat('#26343c', '#b9c4bf', '#dfe8e2', [-0.35, 0.05]), 44, 36); // prettier-ignore
  const p = shell.attributes.position as THREE.BufferAttribute;
  // Seven ridges run along its back.
  for (let i = 0; i < p.count; i++)
    if (p.getY(i) > 0.02) p.setY(i, p.getY(i) + Math.max(0, Math.cos((p.getZ(i) / 0.78) * Math.PI * 3)) ** 4 * 0.05 * (1 - Math.min(1, Math.abs(p.getX(i)) / 1.5))); // prettier-ignore
  shell.computeVertexNormals();
  const m = skin({ rough: 0.5 });
  add(group, m, shell, body([[1.95, 0.05, 0.07, 0.03], [1.8, 0.19, 0.19, 0.05], [1.45, 0.22, 0.22, 0.02], [1.05, 0.2, 0.26, 0]], coat('#2a3940', '#aebbb6', '#e4ece7'), 20, 20)); // prettier-ignore
  eyes(group, [1.72, 0.1, 0.17], 0.045);
  const wing = fin([[0.28, 0], [0.22, 0.7], [-0.35, 1.7], [-0.6, 1.75], [-0.3, 0.9], [-0.18, 0]], '#2a3940', '#3d5059', 0.045); // prettier-ignore
  const oar = fin([[0.16, 0], [0.0, 0.42], [-0.34, 0.62], [-0.3, 0.2], [-0.16, 0]], '#2a3940', '#3d5059', 0.035); // prettier-ignore
  const wings = [1, -1].map((s) => {
    const a = new THREE.Group();
    a.position.set(0.85, -0.05, 0.48 * s);
    a.scale.z = s;
    a.add(new THREE.Mesh(wing.clone().rotateX(Math.PI / 2), m));
    const b = new THREE.Mesh(oar.clone().rotateX(Math.PI / 2), m);
    b.position.set(-1.0, -0.05, 0.35 * s);
    b.scale.z = s;
    group.add(a, b);
    return a;
  });
  return {
    group,
    tick: (t) => {
      const beat = Math.sin(t * 1.5);
      wings.forEach((w, i) => w.rotation.set((i ? 1 : -1) * (beat * 0.55 + 0.1), (i ? -1 : 1) * Math.cos(t * 1.5) * 0.18, 0)); // prettier-ignore
    },
  };
}

function squid(): Creature {
  const group = new THREE.Group();
  const red = '#d65a44';
  const m = skin({ rough: 0.35 });
  add(group, m, body([[0.1, 0.3, 0.3], [-0.6, 0.42, 0.42], [-1.8, 0.36, 0.36], [-2.7, 0.14, 0.14], [-3.1, 0.01, 0.01]], coat(red, '#f0a38d', '#a83428', [-1.2, 0.6]), 40, 26)); // prettier-ignore
  add(group, m, body([[0.75, 0.16, 0.18], [0.5, 0.26, 0.28], [0.1, 0.24, 0.26]], coat(red, '#e78d76', '#a83428'), 14, 24)); // prettier-ignore
  const flap = fin(
    [
      [0.55, 0],
      [0.1, 0.5],
      [-0.35, 0.42],
      [-0.75, 0],
    ],
    red,
    '#f0a38d',
    0.02,
  );
  add(group, skin({ rough: 0.4, wave: { to: 1, rest: -2, far: -3.1, size: 0.12, speed: 3, length: 2 } }), ...pair(flap, lay([-2.35, 0, 0.16], [Math.PI / 2, 0, 0]))); // prettier-ignore
  eyes(group, [0.42, 0.02, 0.25], 0.13, undefined, '#14202e');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const [y, z] = [Math.sin(a), Math.cos(a)];
    add(group, skin({ rough: 0.4, wave: { to: i % 2 ? 1 : 2, rest: 0.8, far: 3.2, size: 0.3, speed: 1.4 + i * 0.07, length: 3 + (i % 3) } }), // prettier-ignore
      arm([[0.65, y * 0.13, z * 0.13], [1.3, y * 0.26, z * 0.26], [2.1, y * 0.32, z * 0.32], [2.9, y * 0.2, z * 0.24]], 0.075, 0.012, red, '#f4b8a4')); // prettier-ignore
  }
  for (const s of [1, -1]) {
    const w: Wave = { to: 1, rest: 0.9, far: 5, size: 0.5, speed: 1.1, length: 4 + s };
    add(group, skin({ rough: 0.4, wave: w }), arm([[0.65, 0, 0.1 * s], [2, -0.1, 0.18 * s], [3.6, 0.1, 0.3 * s], [4.6, 0, 0.26 * s]], 0.035, 0.028, red, '#f4b8a4', 34), body([[5.2, 0.01, 0.01, 0.02], [5, 0.06, 0.09, 0.02], [4.6, 0.03, 0.035, 0]].map(([x, h, wd, u]) => [x!, h!, wd!, u!] as Ring), (_a, _r, o) => o.set('#f4b8a4'), 10, 10).translate(0, 0, 0.26 * s)); // prettier-ignore
  }
  return { group };
}

/** A web of skin between eight arms, open to +x. */
function web(rings: [x: number, r: number][], hex: string, tip: string, scallop: number) {
  const long = 26;
  const around = 64;
  const curve = new THREE.CatmullRomCurve3(rings.map(([x, r]) => new THREE.Vector3(x, r, 0)));
  const at: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  const [a, b, c] = [col(hex), col(tip), new THREE.Color()];
  for (let i = 0; i <= long; i++) {
    const t = i / long;
    const p = curve.getPoint(t);
    for (let j = 0; j <= around; j++) {
      const q = (j / around) * Math.PI * 2;
      const rib = Math.abs(Math.cos(q * 4)) ** 0.7;
      const k = 1 - scallop * t * t * (1 - rib);
      at.push(
        p.x - (1 - rib) * scallop * t * t * 0.9,
        p.y * k * Math.sin(q),
        p.y * k * Math.cos(q),
      );
      c.copy(a).lerp(b, t * 0.8 + rib * 0.2);
      colours.push(c.r, c.g, c.b);
      if (i < long && j < around) {
        const v = i * (around + 1) + j;
        index.push(v, v + 1, v + around + 1, v + 1, v + around + 2, v + around + 1);
      }
    }
  }
  return geometry(at, colours, index);
}
function webbed(o: {
  skin: string;
  tip: string;
  head: Ring[];
  rings: [number, number][];
  ears: number;
  earAt: V3;
  eye: V3;
  eyeSize: number;
  iris: string;
  see?: number;
  spots: string;
  scallop: number;
}): Creature {
  // prettier-ignore
  const group = new THREE.Group();
  const m = skin({ rough: 0.4, glow: 0.05 });
  add(group, m, body(o.head, coat(o.skin, o.tip, o.spots, [-1.4, 0.8]), 30, 28));
  const skirt = new THREE.Mesh(web(o.rings, o.skin, o.tip, o.scallop), skin({ rough: 0.5, glow: 0.05 })); // prettier-ignore
  group.add(skirt);
  const s = o.ears;
  const ear = fin([[0.22 * s, 0], [0.24 * s, 0.6 * s], [0, 1 * s], [-0.24 * s, 0.62 * s], [-0.16 * s, 0]], o.skin, o.tip, 0.025); // prettier-ignore
  const ears = [1, -1].map((k) => {
    const g = new THREE.Group();
    g.position.set(o.earAt[0], o.earAt[1], o.earAt[2] * k);
    g.scale.z = k;
    g.add(new THREE.Mesh(ear.clone().rotateX(Math.PI / 2 - 0.35), m));
    group.add(g);
    return g;
  });
  eyes(group, o.eye, o.eyeSize, undefined, o.iris);
  return {
    group,
    tick: (t) => {
      ears.forEach((e, i) => (e.rotation.x = (i ? 1 : -1) * (Math.sin(t * 2.3) * 0.55 - 0.1)));
      const beat = Math.sin(t * 1.15);
      skirt.scale.set(1 + beat * 0.08, 1 - beat * 0.13, 1 - beat * 0.13);
    },
  };
}
const vampire = () => {
  const c = webbed({
    skin: '#7e1c2c', tip: '#c43a48', spots: '#5a1020', head: [[-1.35, 0.03, 0.03], [-1.2, 0.3, 0.3], [-0.6, 0.5, 0.48], [0, 0.46, 0.46], [0.3, 0.4, 0.4]],
    rings: [[0.1, 0.4], [0.5, 0.72], [1.1, 1.0], [1.75, 1.02]], ears: 0.55, earAt: [-0.95, 0.12, 0.34], eye: [0.02, 0.1, 0.42], eyeSize: 0.15, iris: '#4aa8e8', scallop: 0.32,
  }); // prettier-ignore
  // The thread it fishes with.
  add(c.group, skin({ glow: 0.25, wave: { to: 1, rest: 0.5, far: 4.4, size: 0.4, speed: 0.8, length: 4 } }), arm([[0.5, 0.35, 0.2], [1.9, 0.9, 0.5], [3.1, 0.6, 0.2], [4.3, 0.9, 0.4]], 0.012, 0.007, '#ff9db0', '#ffe0e6', 40)); // prettier-ignore
  return c;
};
const dumbo = () => webbed({
  skin: '#e58fae', tip: '#f8c6d6', spots: '#f7d3de', head: [[-1.2, 0.03, 0.03], [-1.05, 0.34, 0.34], [-0.45, 0.58, 0.56], [0.1, 0.52, 0.52], [0.34, 0.4, 0.4], [0.5, 0.02, 0.02]],
  rings: [[0.15, 0.44], [0.5, 0.78], [0.95, 1.12], [1.35, 1.3]], ears: 0.95, earAt: [-0.55, 0.2, 0.46], eye: [0.12, 0.06, 0.48], eyeSize: 0.12, iris: '#1b1420', scallop: 0.24,
}); // prettier-ignore

function angler(): Creature {
  const group = new THREE.Group();
  const dark = '#4a352c';
  const wave: Wave = { to: 2, rest: 0, far: -1.9, size: 0.22, speed: 2.2, length: 2 };
  const m = skin({ rough: 0.55, wave });
  add(group, m, body([[0.92, 0.5, 0.5, 0.18], [0.75, 0.68, 0.6, 0.12], [0.2, 0.86, 0.72, 0], [-0.5, 0.66, 0.5, 0], [-1.1, 0.26, 0.17, 0], [-1.4, 0.16, 0.06, 0]], coat(dark, '#6e5143', '#2c1e18'), 40, 34)); // prettier-ignore
  // An open mouth with an inside, a heavy lower jaw and glassy teeth.
  add(group, skin({ rough: 0.9 }), ball(0.52, [0.72, 0.0, 0], '#1a0a0a', [0.55, 0.92, 1.02]));
  add(group, m, body([[1.35, 0.03, 0.1, -0.3], [1.22, 0.12, 0.4, -0.42], [0.8, 0.2, 0.58, -0.6], [0.1, 0.22, 0.5, -0.62]], coat('#5a4136', '#6e5143', '#2c1e18'), 18, 26)); // prettier-ignore
  const teeth = skin({ rough: 0.15, glow: 0.12 });
  for (let i = 0; i < 13; i++) {
    const a = ((i / 12) * 2 - 1) * 1.25;
    const long = 0.2 + 0.14 * Math.abs(Math.sin(i * 2.3));
    const x = 0.72 + 0.56 * Math.cos(a);
    const z = 0.52 * Math.sin(a);
    add(group, teeth, tinted(new THREE.ConeGeometry(0.022, long, 6).rotateZ(0.16).translate(x, -0.3 + long / 2 - 0.02 * i * 0, z), '#cfe0dc', '#ffffff', 1)); // prettier-ignore
    if (i % 2) add(group, teeth, tinted(new THREE.ConeGeometry(0.02, long * 0.8, 6).rotateZ(Math.PI - 0.12).translate(x - 0.12, 0.42 - long * 0.4, z * 0.95), '#ffffff', '#cfe0dc', 1)); // prettier-ignore
  }
  eyes(group, [0.72, 0.52, 0.42], 0.06, undefined, '#c8d8d0');
  const back = fin(
    [
      [0.25, 0],
      [0.1, 0.34],
      [-0.3, 0.4],
      [-0.35, 0],
    ],
    dark,
    '#7d6052',
    0.02,
  );
  const tail = fin([[0.1, -0.12], [-0.35, -0.42], [-0.62, -0.2], [-0.6, 0.2], [-0.35, 0.42], [0.1, 0.12]], dark, '#7d6052', 0.02); // prettier-ignore
  add(group, m, back.translate(-0.75, 0.5, 0), tail.translate(-1.4, 0, 0));
  add(group, m, ...pair(fin([[0.12, 0], [0.05, 0.34], [-0.25, 0.3], [-0.15, 0]], dark, '#7d6052', 0.02), lay([-0.15, -0.1, 0.62], [Math.PI / 2 + 0.3, 0, 0.3]))); // prettier-ignore
  const rod = new THREE.Group();
  rod.position.set(0.55, 0.78, 0);
  add(rod, skin({ rough: 0.6 }), arm([[0, 0, 0], [0.2, 0.55, 0], [0.75, 0.72, 0], [1.08, 0.42, 0]], 0.035, 0.018, '#5a4136', '#a88a70')); // prettier-ignore
  add(rod, skin({ glow: 1.6 }), ball(0.09, [1.08, 0.36, 0], '#b8fff0'));
  const light = halo('#7dffe6', 1.5, [1.08, 0.36, 0], 0.95);
  const lamp = new THREE.PointLight('#8dffe8', 5, 7, 1.6);
  lamp.position.set(1.1, 0.34, 0);
  rod.add(light, lamp);
  group.add(rod);
  return {
    group,
    tick: (t) => {
      rod.rotation.z = Math.sin(t * 1.3) * 0.1;
      rod.rotation.x = Math.sin(t * 0.9) * 0.14;
      const k = 0.8 + 0.2 * Math.sin(t * 3.1) * Math.sin(t * 1.7);
      lamp.intensity = 5 * k;
      light.scale.setScalar(1.5 * k);
    },
  };
}

function fishBody(o: {
  rings: Ring[];
  back: string;
  belly: string;
  spots?: string;
  glow?: number;
  see?: number;
  size: number;
  tail: number;
  eye: V3;
  eyeSize: number;
}): Creature {
  // prettier-ignore
  const group = new THREE.Group();
  const end = o.rings[o.rings.length - 1]!;
  const wave: Wave = { to: 2, rest: o.rings[0]![0] * 0.3, far: end[0] - o.tail, size: o.size, speed: 3.4, length: 3 }; // prettier-ignore
  const look: Skin = { rough: 0.35, wave, glow: o.glow };
  const m = skin(look);
  add(group, m, body(o.rings, coat(o.back, o.belly, o.spots, [-0.8, 0.5]), 44, 24));
  const t = o.tail;
  add(group, m, fin([[0.05, -0.05], [-0.6 * t, -0.42 * t], [-t, -0.3 * t], [-0.8 * t, 0], [-t, 0.3 * t], [-0.6 * t, 0.42 * t], [0.05, 0.05]], o.back, o.belly, 0.012).translate(end[0], end[3] ?? 0, 0)); // prettier-ignore
  eyes(group, o.eye, o.eyeSize, undefined, '#0a0c12');
  return { group };
}
function snailfish(): Creature {
  const c = fishBody({
    rings: [[1.15, 0.08, 0.12], [1.0, 0.3, 0.36, 0.01], [0.55, 0.42, 0.44, 0.0], [0, 0.34, 0.3, 0.02], [-0.8, 0.2, 0.12, 0.03], [-1.7, 0.1, 0.04, 0.03], [-2.3, 0.03, 0.015, 0.03]],
    back: '#f0b4c4', belly: '#f9dcdc', spots: '#e08aa2', glow: 0.1, size: 0.4, tail: 0.25, eye: [0.86, 0.2, 0.3], eyeSize: 0.07,
  }); // prettier-ignore
  const veil = skin({ rough: 0.4, see: 0.55, glow: 0.1, wave: { to: 2, rest: 0.3, far: -2.5, size: 0.4, speed: 3.4, length: 3 } }); // prettier-ignore
  add(c.group, veil, fin([[0.3, 0], [0, 0.24], [-1.2, 0.28], [-2.5, 0.06], [-2.4, 0]], '#ffe4e8', '#ffffff', 0.008).translate(0, 0.24, 0), fin([[0.1, 0], [-0.3, -0.24], [-1.3, -0.24], [-2.4, -0.02], [-2.3, 0]], '#ffffff', '#ffe4e8', 0.008).translate(0, -0.2, 0)); // prettier-ignore
  add(c.group, skin({ see: 0.7, glow: 0.1 }), ...pair(fin([[0.2, 0], [0.12, 0.4], [-0.3, 0.62], [-0.4, 0.3], [-0.2, 0]], '#ffe4e8', '#ffffff', 0.01), lay([0.55, -0.12, 0.36], [Math.PI / 2 + 0.7, 0, 0.3]))); // prettier-ignore
  return c;
}
function oneAmphipod() {
  const g = new THREE.Group();
  const m = skin({ rough: 0.3, glow: 0.06 });
  const spine = (t: number) => [Math.cos(t * 2.3 - 0.35) * 0.62, Math.sin(t * 2.3 - 0.35) * 0.5, 0] as V3; // prettier-ignore
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const p = spine(t);
    const r = 0.21 * Math.sin(Math.PI * (0.22 + t * 0.7)) + 0.04;
    add(g, m, ball(r, p, i % 2 ? '#ffd7a8' : '#f7b57a', [0.75, 1.1, 0.72]));
  }
  for (const s of [1, -1]) {
    for (let i = 0; i < 7; i++) {
      const p = spine(0.12 + i * 0.1);
      add(g, m, arm([[p[0], p[1], 0.08 * s], [p[0] * 0.72, p[1] * 0.6 - 0.12, 0.2 * s], [p[0] * 0.66 + 0.06, p[1] * 0.3 - 0.36, 0.16 * s]], 0.022, 0.008, '#ffcf9a', '#fff0dc', 10)); // prettier-ignore
    }
    add(g, m, arm([[0.62, -0.12, 0.05 * s], [0.95, 0.1, 0.16 * s], [1.3, 0.05, 0.3 * s]], 0.018, 0.005, '#ffcf9a', '#fff0dc', 14)); // prettier-ignore
    add(g, skin({ rough: 0.2 }), ball(0.035, [0.68, -0.06, 0.11 * s], '#6a1414'));
  }
  return g;
}
function amphipods(): Creature {
  const group = new THREE.Group();
  const one = oneAmphipod();
  const all = Array.from({ length: 9 }, (_, i) => {
    const g = i ? one.clone() : one;
    const a = i * 2.4;
    const far = i ? 0.9 + i * 0.32 : 0;
    g.scale.setScalar(i ? 0.42 + (i % 3) * 0.13 : 1);
    group.add(g);
    return { g, a, far };
  });
  return {
    group,
    tick: (t) =>
      all.forEach(({ g, a, far }, i) => {
        const hop = i ? Math.max(0, Math.sin(t * 1.1 + a * 3)) : 0;
        g.position.set(Math.cos(a + t * 0.12) * far * 1.5, Math.sin(a * 1.7) * 0.5 + hop * 0.35, Math.sin(a + t * 0.12) * far * 0.8); // prettier-ignore
        g.rotation.set(0, a - t * 0.12 * (i ? 1 : 0), Math.sin(t * 2 + a) * 0.12);
      }),
  };
}

/** Many of one shape, each somewhere else. */
function crowd(
  g: THREE.BufferGeometry,
  m: THREE.Material,
  n: number,
  put: (i: number, o: THREE.Object3D) => void,
) {
  // prettier-ignore
  const mesh = new THREE.InstancedMesh(g, m, n);
  const o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    o.position.set(0, 0, 0);
    o.rotation.set(0, 0, 0);
    o.scale.setScalar(1);
    put(i, o);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  return mesh;
}
const rnd = (i: number, k = 1) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export { rnd };
/** A piece of sea floor with bumps. */
export function ground(
  size: number,
  hex: string,
  high: string,
  rough: number,
  tall: number,
  seed = 1,
) {
  const n = 72;
  const g = new THREE.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const c: number[] = [];
  const [a, b, mix] = [col(hex), col(high), new THREE.Color()];
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i) * rough + seed, p.getZ(i) * rough - seed];
    const h = Math.sin(x * 1.1 + Math.sin(z * 0.7) * 1.3) * 0.5 + Math.sin(z * 1.7 + x * 0.6) * 0.3 + Math.sin(x * 3.9 + z * 2.7) * 0.14 + rnd(i) * 0.08; // prettier-ignore
    p.setY(i, h * tall);
    mix.copy(a).lerp(b, smooth(-0.6, 0.8, h));
    c.push(mix.r, mix.g, mix.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, skin({ rough: 1 }));
}
function school(n: number, hex: string, belly: string, size: number, wide: V3) {
  const g = body([[0.5, 0.02, 0.02], [0.36, 0.13, 0.07], [0, 0.2, 0.09], [-0.36, 0.07, 0.03], [-0.46, 0.05, 0.02], [-0.7, 0.22, 0.01]], coat(hex, belly), 16, 10); // prettier-ignore
  const m = skin({ rough: 0.3, wave: { to: 2, rest: 0.2, far: -0.7, size: 0.14, speed: 9, length: 2 } }); // prettier-ignore
  const mesh = new THREE.InstancedMesh(g, m, n);
  mesh.frustumCulled = false;
  const o = new THREE.Object3D();
  return {
    mesh,
    tick(t: number) {
      for (let i = 0; i < n; i++) {
        const a = t * (0.22 + rnd(i, 4) * 0.05) + rnd(i) * 1.7 + (i % 2 ? Math.PI : 0);
        const r = 0.75 + rnd(i, 2) * 0.35;
        o.position.set(Math.cos(a) * wide[0] * r, Math.sin(a * 2 + i) * 0.16 + (rnd(i, 3) - 0.5) * wide[1], Math.sin(a) * wide[2] * r); // prettier-ignore
        o.rotation.set(0, Math.atan2(-Math.cos(a) * wide[2], -Math.sin(a) * wide[0]), 0);
        o.scale.setScalar(size * (0.75 + rnd(i, 5) * 0.5));
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
function reef(light: boolean): Creature {
  const group = new THREE.Group();
  const floor = ground(26, '#c9a878', '#f3dfb4', 0.55, 0.6);
  floor.position.y = -2.1;
  group.add(floor);
  const spot = (i: number, k: number, o: THREE.Object3D, up = -2) => {
    const x = (rnd(i, k) - 0.5) * 11;
    const z = (rnd(i, k + 1) - 0.62) * 6;
    o.position.set(x, up + Math.sin(x * 0.6) * 0.25 - z * 0.06, z);
    o.rotation.y = rnd(i, k + 2) * 6.3;
  };
  const colours = ['#ff6f8f', '#ff9d5c', '#b66cff', '#ffd45e', '#5fd0c0', '#f2f0d8'];
  const paint = (m: THREE.InstancedMesh, k: number) => {
    for (let i = 0; i < m.count; i++) m.setColorAt(i, col(colours[Math.floor(rnd(i, k) * colours.length)]!)); // prettier-ignore
    group.add(m);
  };
  const m = skin({ rough: 0.75, glow: 0.08 });
  // Brain corals: balls with grooves.
  const round = new THREE.SphereGeometry(0.55, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const p = round.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + 0.045 * Math.sin(p.getX(i) * 26 + 3 * Math.sin(p.getZ(i) * 9)) * Math.sin(p.getZ(i) * 22 + 2 * Math.sin(p.getY(i) * 12)); // prettier-ignore
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  round.computeVertexNormals();
  paint(crowd(tinted(round, '#ffffff', '#c8c8c8', 1), m, 11, (i, o) => { spot(i, 11, o); o.scale.setScalar(0.5 + rnd(i, 14) * 0.9); }), 15); // prettier-ignore
  // Staghorn corals: branches that fork.
  const parts: THREE.BufferGeometry[] = [];
  const grow = (from: V3, a: number, lean: number, long: number, r: number, left: number) => {
    const to: V3 = [from[0] + Math.cos(a) * Math.sin(lean) * long, from[1] + Math.cos(lean) * long, from[2] + Math.sin(a) * Math.sin(lean) * long]; // prettier-ignore
    parts.push(arm([from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 0.02, (from[2] + to[2]) / 2], to], r, r * 0.72, left ? '#e8e8e8' : '#ffffff', '#ffffff', 4)); // prettier-ignore
    if (left) for (let i = 0; i < 3; i++) grow(to, a + i * 2.1 + left, lean * 0.6 + 0.35, long * 0.78, r * 0.7, left - 1); // prettier-ignore
  };
  for (let i = 0; i < 5; i++) grow([0, 0, 0], i * 1.26, 0.5, 0.42, 0.055, light ? 1 : 2);
  const horn = merge(parts);
  paint(crowd(horn, m, 16, (i, o) => { spot(i, 31, o); o.scale.setScalar(0.7 + rnd(i, 34) * 0.7); }), 37); // prettier-ignore
  // Sea fans and tube sponges.
  const tube = merge(Array.from({ length: 5 }, (_, i) => tinted(new THREE.CylinderGeometry(0.1, 0.07, 0.5 + rnd(i) * 0.5, 14, 1, true).translate(Math.cos(i * 1.3) * 0.17, 0.3, Math.sin(i * 1.3) * 0.17), '#a8a8a8', '#ffffff', 1))); // prettier-ignore
  paint(crowd(tube, m, 9, (i, o) => { spot(i, 51, o); o.scale.setScalar(0.8 + rnd(i, 54) * 0.7); }), 58); // prettier-ignore
  const weed = arm([[0, 0, 0], [0.04, 0.5, 0.03], [-0.04, 1, -0.02], [0.05, 1.5, 0]], 0.035, 0.01, '#2f8f5a', '#a9e07a', 14); // prettier-ignore
  group.add(crowd(weed, skin({ wave: { to: 2, along: 'y', rest: 0, far: 1.5, size: 0.28, speed: 1.3, length: 2 } }), 46, (i, o) => { spot(i, 71, o); o.scale.setScalar(0.4 + rnd(i, 74) * 0.7); })); // prettier-ignore
  const many = school(light ? 26 : 60, '#ff9b3d', '#ffe9b8', 0.42, [4.2, 1.3, 2.2]);
  const blue = school(light ? 20 : 44, '#2f7fe8', '#ffe35c', 0.5, [5.4, 1.6, 2.8]);
  blue.mesh.position.y = 1.1;
  many.mesh.position.y = 0.1;
  group.add(many.mesh, blue.mesh);
  return {
    group,
    tick: (t) => {
      many.tick(t);
      blue.tick(t * 0.8 + 3);
    },
  };
}
function merge(list: THREE.BufferGeometry[]) {
  const at: number[] = [];
  const colours: number[] = [];
  const index: number[] = [];
  for (const g of list) {
    const from = at.length / 3;
    at.push(...(g.attributes.position!.array as Float32Array));
    colours.push(...(g.attributes.color!.array as Float32Array));
    const n = g.index ? [...g.index.array] : Array.from({ length: g.attributes.position!.count }, (_, i) => i); // prettier-ignore
    for (const i of n) index.push(i + from);
    g.dispose();
  }
  return geometry(at, colours, index);
}
function vents(light: boolean): Creature {
  const group = new THREE.Group();
  const floor = ground(24, '#2a2630', '#5a4c50', 0.8, 0.7, 4);
  floor.position.y = -2.1;
  group.add(floor);
  const rock = skin({ rough: 0.95 });
  const smoke: THREE.Sprite[] = [];
  const mouths: V3[] = [];
  for (const [x, z, h] of [
    [-1.7, -1.4, 3.1],
    [-0.7, -2.3, 2.2],
    [-2.8, -2.2, 1.8],
  ] as const) {
    const g = new THREE.CylinderGeometry(0.17, 0.62, h, 22, 14);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k =
        1 + 0.3 * Math.sin(p.getY(i) * 5 + p.getX(i) * 6) * Math.cos(p.getZ(i) * 7 + p.getY(i) * 2);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    add(group, rock, tinted(g.translate(x, h / 2 - 2.2, z), '#3a3036', '#8a6a58', 1));
    mouths.push([x, h - 2.25, z]);
    const fire = halo('#ff7a3a', 0.9, [x, h - 2.2, z], 0.75);
    group.add(fire);
  }
  const lamp = new THREE.PointLight('#ff8a50', 9, 8, 1.5);
  lamp.position.set(-1.5, 0.6, -0.6);
  group.add(lamp);
  const n = light ? 24 : 54;
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: '#15121a', transparent: true, opacity: 0.4, depthWrite: false, map: null })); // prettier-ignore
    s.material.map = halo('#000', 1, [0, 0, 0]).material.map;
    smoke.push(s);
    group.add(s);
  }
  // Tube worms: white tubes with red plumes.
  const tube = arm([[0, 0, 0], [0.05, 0.4, 0.03], [-0.03, 0.8, 0], [0.02, 1.15, 0.04]], 0.05, 0.062, '#b8b2a4', '#fffaf0', 12); // prettier-ignore
  const plume = body([[0.42, 0.01, 0.01], [0.3, 0.1, 0.05], [0.1, 0.12, 0.07], [0, 0.04, 0.04]], (_a, _r, o) => o.set('#ff2f3a'), 12, 12).rotateZ(Math.PI / 2).translate(0.02, 1.13, 0.04); // prettier-ignore
  const put = (i: number, o: THREE.Object3D) => {
    const a = i * 2.4;
    const r = Math.sqrt(i) * 0.2;
    o.position.set(1.5 + Math.cos(a) * r * 1.5, -2.05 + rnd(i, 8) * 0.12, -0.5 + Math.sin(a) * r);
    o.rotation.set((rnd(i, 2) - 0.5) * 0.7, a, (rnd(i, 3) - 0.5) * 0.7);
    o.scale.setScalar(0.75 + rnd(i, 4) * 0.8);
  };
  const k = light ? 34 : 64;
  group.add(crowd(tube, skin({ rough: 0.5 }), k, put), crowd(plume, skin({ rough: 0.4, glow: 0.35 }), k, put)); // prettier-ignore
  return {
    group,
    tick: (t) => {
      smoke.forEach((s, i) => {
        const m = mouths[i % 3]!;
        const a = (t * 0.22 + rnd(i)) % 1;
        s.position.set(m[0] + Math.sin(a * 5 + i) * 0.25 * a + a * 0.4, m[1] + a * 3.2, m[2] + Math.cos(a * 4 + i) * 0.2 * a); // prettier-ignore
        s.scale.setScalar(0.35 + a * 1.7);
        s.material.opacity = 0.75 * smooth(0, 0.1, a) * (1 - a);
      });
      lamp.intensity = 9 + Math.sin(t * 7) * 1.2;
    },
  };
}

/** Who waits at which stop, how large it is drawn, and how it stands to the camera. */
export const CAST: Record<string, { make: (light: boolean) => Creature; size: number; turn: number; at?: V3; still?: boolean; tilt?: number }> = {
  'reef-life': { make: reef, size: 1, turn: 0, still: true },
  turtle: { make: turtle, size: 1.25, turn: -0.55, at: [0, 0.2, 0] },
  'blue-whale': { make: blueWhale, size: 1.05, turn: -0.42, at: [0, 0.2, -2.5] },
  'giant-squid': { make: squid, size: 0.85, turn: -0.35, at: [-0.4, 0, 0] },
  'vampire-squid': { make: vampire, size: 1.2, turn: -0.75 },
  'sperm-whale': { make: spermWhale, size: 1.1, turn: 0.5, at: [0, 0.2, -2.2] },
  anglerfish: { make: angler, size: 1.35, turn: -0.75, at: [-0.3, -0.2, 0.6] },
  vents: { make: vents, size: 1, turn: 0, still: true },
  'beaked-whale': { make: beakedWhale, size: 1.15, turn: -0.45, at: [0, 0.1, -1.6] },
  dumbo: { make: dumbo, size: 1.3, turn: 0.55, tilt: -1.15, at: [0, 0.35, 0] },
  snailfish: { make: snailfish, size: 1.35, turn: -0.5, at: [0.3, 0, 0.4] },
  amphipod: { make: amphipods, size: 1.25, turn: -0.4, at: [0, -0.4, 0.6] },
}; // prettier-ignore
