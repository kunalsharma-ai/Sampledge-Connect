import * as THREE from 'three';
import type { Figure } from './figure';
import type { PropId } from './poses';

const mat = (color: string, roughness = 0.5, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

/** Small things people hold. Metres; the origin is where the hand or hands are. */
const MAKE: Record<PropId, (g: THREE.Group) => void> = {
  laptop(g) {
    const base = add(g, new THREE.BoxGeometry(0.33, 0.014, 0.23), mat('#C9CDD4', 0.35, 0.7));
    base.position.set(0, -0.035, 0.06);
    const keys = add(g, new THREE.BoxGeometry(0.28, 0.003, 0.11), mat('#30343C'));
    keys.position.set(0, -0.027, 0.09);
    // The lid faces its owner: from the front you see its back.
    const lid = add(g, new THREE.BoxGeometry(0.33, 0.215, 0.009), mat('#C9CDD4', 0.35, 0.7));
    lid.position.set(0, 0.062, 0.205);
    lid.rotation.x = 0.25;
    const dot = add(g, new THREE.CircleGeometry(0.018, 24), mat('#1F8A70', 0.3));
    dot.position.set(0, 0.065, 0.2115);
    dot.rotation.x = 0.25;
  },
  phone(g) {
    const p = add(g, new THREE.BoxGeometry(0.012, 0.15, 0.072), mat('#15171C', 0.25, 0.3));
    p.position.set(0.0, 0.03, 0.01);
    p.rotation.set(-0.35, 0, 0.12);
  },
  papers(g) {
    [-0.006, 0, 0.006].forEach((z, i) => {
      const p = add(g, new THREE.BoxGeometry(0.21, 0.29, 0.002), mat('#FBFAF6', 0.9));
      p.position.set(i * 0.004, 0.05, z);
      p.rotation.set(-0.5, 0, 0.03 * (i - 1));
    });
  },
  mug(g) {
    const pts = [[0, -0.045], [0.034, -0.045], [0.039, -0.03], [0.041, 0.05], [0.037, 0.05], [0.035, -0.03], [0, -0.035]]; // prettier-ignore
    add(g, new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 32), mat('#1F8A70', 0.3, 0, { side: THREE.DoubleSide })); // prettier-ignore
    const drink = add(g, new THREE.CircleGeometry(0.036, 28), mat('#4A2C1B', 0.2));
    drink.rotation.x = -Math.PI / 2;
    drink.position.y = 0.04;
    const ear = add(g, new THREE.TorusGeometry(0.023, 0.006, 10, 24, Math.PI), mat('#1F8A70', 0.3)); // prettier-ignore
    ear.position.x = 0.04;
    ear.rotation.z = -Math.PI / 2;
  },
  popcorn(g) {
    const tub = add(g, new THREE.CylinderGeometry(0.075, 0.055, 0.15, 32, 1, true), mat('#FFFFFF', 0.7, 0, { side: THREE.DoubleSide, map: stripes() })); // prettier-ignore
    tub.position.y = 0.02;
    const white = mat('#FFF1C4', 0.8);
    for (let i = 0; i < 46; i++) {
      const a = i * 2.4;
      const r = 0.066 * Math.sqrt((i % 23) / 23);
      const k = add(g, new THREE.IcosahedronGeometry(0.015 + (i % 3) * 0.003, 1), white);
      k.position.set(Math.cos(a) * r, 0.095 + 0.035 * (1 - r / 0.07) + (i % 5) * 0.004, Math.sin(a) * r); // prettier-ignore
    }
  },
  gamepad(g) {
    const body = mat('#23262E', 0.45);
    const mid = add(g, new THREE.CapsuleGeometry(0.03, 0.075, 8, 20), body);
    mid.rotation.z = Math.PI / 2;
    mid.scale.z = 1.25;
    for (const s of [1, -1]) {
      const grip = add(g, new THREE.CapsuleGeometry(0.023, 0.05, 8, 16), body);
      grip.position.set(s * 0.062, -0.022, -0.018);
      grip.rotation.set(0.5, 0, s * 0.35);
      const stick = add(g, new THREE.CylinderGeometry(0.011, 0.009, 0.014, 20), mat('#0B0B0F'));
      stick.position.set(s * 0.027, 0.034, 0);
    }
    ['#E5484D', '#2E6BE6', '#F2B829', '#1F8A70'].forEach((c, i) => {
      const b = add(g, new THREE.SphereGeometry(0.0055, 12, 8), mat(c, 0.3));
      b.position.set(0.055 + 0.011 * Math.cos((i * Math.PI) / 2), 0.029, 0.011 * Math.sin((i * Math.PI) / 2)); // prettier-ignore
    });
  },
  trophy(g) {
    const gold = mat('#E2AE3A', 0.22, 1, { side: THREE.DoubleSide });
    const pts = [[0, -0.075], [0.045, -0.075], [0.045, -0.06], [0.014, -0.05], [0.011, 0.005], [0.03, 0.03], [0.06, 0.08], [0.066, 0.15], [0.06, 0.15], [0.05, 0.085], [0, 0.04]]; // prettier-ignore
    add(g, new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 40), gold); // prettier-ignore
    for (const s of [1, -1]) {
      const h = add(g, new THREE.TorusGeometry(0.03, 0.006, 10, 24, Math.PI * 1.1), gold);
      h.position.set(s * 0.062, 0.1, 0);
      h.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    }
  },
  cake(g) {
    const plate = add(g, new THREE.CylinderGeometry(0.15, 0.13, 0.01, 40), mat('#F4F1EA', 0.25));
    plate.position.y = 0.025;
    const layers = [['#F3C9A0', 0.06, 0.115], ['#D6457A', 0.095, 0.117]] as const; // prettier-ignore
    for (const [c, y, r] of layers) {
      const l = add(g, new THREE.CylinderGeometry(r, r, y > 0.08 ? 0.022 : 0.06, 40), mat(c, 0.7));
      l.position.y = y;
    }
    for (let i = 0; i < 12; i++) {
      const c = add(g, new THREE.SphereGeometry(0.014, 14, 10), mat('#FFF6EC', 0.6));
      c.position.set(Math.cos((i * Math.PI) / 6) * 0.1, 0.112, Math.sin((i * Math.PI) / 6) * 0.1);
    }
    [-0.045, 0, 0.045].forEach((x, i) => {
      const c = add(g, new THREE.CylinderGeometry(0.004, 0.004, 0.05, 12), mat(['#2E6BE6', '#F2B829', '#1F8A70'][i]!)); // prettier-ignore
      c.position.set(x, 0.132, 0);
      const f = add(g, new THREE.SphereGeometry(0.007, 12, 10), new THREE.MeshBasicMaterial({ color: '#FFC24D' })); // prettier-ignore
      f.scale.y = 1.8;
      f.position.set(x, 0.168, 0);
    });
  },
  heart(g) {
    add(g, heartShape(), mat('#E5484D', 0.3)).position.set(0, 0.075, 0.01);
  },
};

function heartShape() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.022);
  s.bezierCurveTo(-0.045, 0.01, -0.022, 0.038, 0, 0.018);
  s.bezierCurveTo(0.022, 0.038, 0.045, 0.01, 0, -0.022);
  return new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 3 }); // prettier-ignore
}

/** Two hearts over the eyes. */
export function heartEyes(f: Figure) {
  const g = new THREE.Group();
  for (const at of f.eyeSpots()) {
    const h = add(g, heartShape(), mat('#F0304A', 0.25));
    h.position.copy(at).add(new THREE.Vector3(0, 0, 0.022));
    h.castShadow = false;
  }
  f.rig.bone('head').add(g);
  return { dispose: () => drop(g) };
}

function add(g: THREE.Group, geometry: THREE.BufferGeometry, m: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, m);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
function stripes() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 8;
  const x = c.getContext('2d')!;
  for (let i = 0; i < 16; i++) {
    x.fillStyle = i % 2 ? '#FFFFFF' : '#D62828';
    x.fillRect(i * 16, 0, 16, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Which hands carry each prop. */
const HANDS: Record<PropId, 'both' | 'L' | 'R'> = {
  laptop: 'both', papers: 'both', gamepad: 'both', cake: 'both',
  phone: 'R', mug: 'R', trophy: 'R', heart: 'R', popcorn: 'L',
}; // prettier-ignore

export interface Held {
  /** Moves it to where the hands are now. */
  follow(): void;
  dispose(): void;
}
/** Puts a prop in someone's hands. */
export function holdProp(f: Figure, id: PropId | null): Held | null {
  if (!id) return null;
  const g = new THREE.Group();
  MAKE[id](g);
  f.group.add(g);
  const at = new THREE.Vector3();
  const palm = (s: 'L' | 'R') => {
    // Between the thumb and the middle finger, where things are gripped.
    const a = f.rig.bone(`finger3-2.${s}`).getWorldPosition(new THREE.Vector3());
    const b = f.rig.bone(`finger1-3.${s}`).getWorldPosition(new THREE.Vector3());
    return f.group.worldToLocal(a.lerp(b, 0.5));
  };
  const follow = () => {
    f.group.updateMatrixWorld(true);
    const h = HANDS[id];
    if (h === 'both') at.copy(palm('L')).lerp(palm('R'), 0.5);
    else at.copy(palm(h));
    g.position.copy(at);
  };
  follow();
  return {
    follow,
    dispose: () => drop(g),
  };
}
function drop(g: THREE.Group) {
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    const m = o.material as THREE.MeshStandardMaterial;
    m.map?.dispose();
    m.dispose();
  });
  g.removeFromParent();
}
