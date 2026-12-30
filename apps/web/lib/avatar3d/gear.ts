import * as THREE from 'three';
import { gearItem, type Gear3d, type GearSlot } from '@sampledge/contracts';
import type { Figure } from './figure';
import { FIST, HOLD, STAND, arm } from './poses';
import type { ArmPose, FigurePose } from './rig';

/**
 * Wings, halos, swords and auras (contracts `GEAR_3D`). All original and shaped here from simple
 * solids, so there is nothing to download. Metres; every piece follows the bones it sits on.
 */
type Make = (g: THREE.Group, color: string, f: Figure) => void | ((s: number) => void);
const { degToRad, clamp } = THREE.MathUtils;
const DOUBLE = { side: THREE.DoubleSide };

const mat = (color: THREE.ColorRepresentation, roughness = 0.5, metalness = 0, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const shine = (color: string, k = 1.4) =>
  mat(color, 0.4, 0, { emissive: color, emissiveIntensity: k });
const tone = (color: string, light: number) =>
  new THREE.Color(color).lerp(new THREE.Color(light > 0 ? '#ffffff' : '#000000'), Math.abs(light));
function add(g: THREE.Object3D, geometry: THREE.BufferGeometry, m: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, m);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
const glowing = (g: THREE.Object3D, geometry: THREE.BufferGeometry, color: string, opacity = 0.25) => {
  const m = add(g, geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, ...DOUBLE })); // prettier-ignore
  m.castShadow = m.receiveShadow = false;
  return m;
}; // prettier-ignore
/** A tapering rod between two points. */
function rod(g: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number, m: THREE.Material) {
  const d = b.clone().sub(a);
  const mesh = add(g, new THREE.CylinderGeometry(r2, r1, d.length(), 10), m);
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return mesh;
} // prettier-ignore
const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
const turned = (pts: readonly (readonly [number, number])[], n = 32) =>
  new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n); // prettier-ignore
function star(r: number, depth = 0.008) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 + Math.PI / 2;
    const k = i % 2 ? r * 0.45 : r;
    if (i) s.lineTo(Math.cos(a) * k, Math.sin(a) * k);
    else s.moveTo(Math.cos(a) * k, Math.sin(a) * k);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 }); // prettier-ignore
}

// ------------------------------------------------------------------------------- wings

/** Builds one side pointing to +x and mirrors it; `beat` opens and closes both. */
function pair(g: THREE.Group, side: (w: THREE.Group) => void, open = 28, swing = 9, pace = 1.6) {
  const both = [1, -1].map((s) => {
    const w = new THREE.Group();
    side(w);
    const hinge = new THREE.Group();
    hinge.scale.x = s;
    hinge.position.x = s * 0.035;
    hinge.add(w);
    g.add(hinge);
    return w;
  });
  return (s: number) =>
    both.forEach((w) => (w.rotation.y = degToRad(open + swing * Math.sin(s * pace))));
}
const WINGS: Record<string, Make> = {
  angel: (g, color) => {
    const m = [0, -0.05, -0.1].map((k) => mat(tone(color, k), 0.85));
    const feather = new THREE.SphereGeometry(1, 12, 10);
    return pair(g, (w) => {
      rod(w, v(0, 0), v(0.24, 0.2), 0.022, 0.018, m[0]!);
      rod(w, v(0.24, 0.2), v(0.52, 0.13), 0.018, 0.01, m[0]!);
      // Long feathers behind, short ones over them.
      [
        [13, 0.5, 0],
        [12, 0.33, 0.012],
        [11, 0.19, 0.024],
      ].forEach(([n, long, z], row) => {
        for (let i = 0; i < n!; i++) {
          const k = i / (n! - 1);
          const at = k < 0.45 ? v(0.24, 0.2).multiplyScalar(k / 0.45) : v(0.24, 0.2).lerp(v(0.52, 0.13), (k - 0.45) / 0.55); // prettier-ignore
          const l = long! * (0.55 + 0.45 * Math.sin(0.5 + k * 2.1));
          const a = degToRad(-94 + 74 * k ** 1.5);
          const q = add(w, feather, m[row]!);
          q.scale.set(0.026, l / 2, 0.007);
          q.position.set(at.x + (Math.cos(a) * l) / 2, at.y + (Math.sin(a) * l) / 2, z!);
          q.rotation.z = a + Math.PI / 2;
        }
      });
    });
  },
  butterfly: (g, color) => {
    const map = wingTexture(color);
    const m = new THREE.MeshPhysicalMaterial({ map, alphaTest: 0.4, roughness: 0.35, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.28, iridescence: 0.6, ...DOUBLE }); // prettier-ignore
    m.userData.own = true;
    return pair(
      g,
      (w) => {
        const p = add(w, new THREE.PlaneGeometry(0.66, 0.92, 10, 1), m);
        const pos = p.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) pos.setZ(i, -0.05 * ((pos.getX(i) + 0.33) / 0.66) ** 2);
        p.geometry.computeVertexNormals();
        p.position.set(0.33, 0.04, 0);
      },
      24,
      16,
      2.4,
    );
  },
  dragon: (g, color) => {
    const bone = mat(tone(color, -0.55), 0.55);
    const skin = mat(color, 0.6, 0, { ...DOUBLE, emissive: color, emissiveIntensity: 0.12 });
    return pair(g, (w) => {
      const elbow = v(0.2, 0.26);
      const wrist = v(0.46, 0.36);
      const tips = [v(0.92, 0.2), v(0.82, -0.12), v(0.58, -0.36), v(0.3, -0.42), v(0.03, -0.3)];
      rod(w, v(0, 0), elbow, 0.026, 0.02, bone);
      rod(w, elbow, wrist, 0.02, 0.015, bone);
      const claw = add(w, new THREE.ConeGeometry(0.014, 0.08, 10), bone);
      claw.position.set(0.47, 0.41, 0);
      tips.slice(0, 4).forEach((p, i) => rod(w, i < 3 ? wrist : elbow, p, 0.012, 0.004, bone));
      // The skin sags between the fingers.
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.lineTo(elbow.x, elbow.y);
      s.lineTo(wrist.x, wrist.y);
      s.quadraticCurveTo(0.72, 0.34, tips[0]!.x, tips[0]!.y);
      for (let i = 1; i < tips.length; i++) {
        const [a, b] = [tips[i - 1]!, tips[i]!];
        const c = a.clone().add(b).multiplyScalar(0.5).lerp(wrist, 0.24);
        s.quadraticCurveTo(c.x, c.y, b.x, b.y);
      }
      s.lineTo(0, 0);
      add(w, new THREE.ShapeGeometry(s, 10), skin).position.z = -0.004;
    }, 26, 11, 1.5); // prettier-ignore
  },
  mech: (g, color) => {
    const steel = mat('#4A5262', 0.3, 0.85);
    const light = shine(color, 2);
    add(g, new THREE.BoxGeometry(0.16, 0.2, 0.06), steel);
    add(g, new THREE.CircleGeometry(0.032, 24), light).position.set(0, 0.02, -0.031);
    g.children.at(-1)!.rotation.y = Math.PI;
    return pair(g, (w) => {
      [62, 34, 6, -24].forEach((deg, i) => {
        const b = new THREE.Group();
        b.rotation.z = degToRad(deg);
        const l = [0.62, 0.7, 0.6, 0.44][i]!;
        const s = new THREE.Shape();
        s.moveTo(0.04, -0.026);
        s.lineTo(l * 0.72, -0.05);
        s.lineTo(l, 0.03);
        s.lineTo(0.06, 0.03);
        s.closePath();
        add(b, new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 }), steel); // prettier-ignore
        add(b, new THREE.BoxGeometry(l * 0.86, 0.008, 0.02), light).position.set(l * 0.52, 0.034, 0.006); // prettier-ignore
        b.position.z = i * -0.012;
        w.add(b);
      });
    }, 20, 5, 1.2); // prettier-ignore
  },
  jetpack: (g, color) => {
    const steel = mat('#C9CDD4', 0.3, 0.8);
    const paint = mat(color, 0.35, 0.2);
    add(g, new THREE.BoxGeometry(0.1, 0.24, 0.07), steel);
    const flames: THREE.Mesh[] = [];
    for (const s of [1, -1]) {
      const x = s * 0.085;
      add(g, new THREE.CapsuleGeometry(0.058, 0.24, 10, 24), paint).position.set(x, 0, -0.03);
      add(g, new THREE.TorusGeometry(0.059, 0.008, 10, 32), steel).position.set(x, 0.06, -0.03);
      g.children.at(-1)!.rotation.x = Math.PI / 2;
      add(g, new THREE.CylinderGeometry(0.03, 0.05, 0.06, 24, 1, true), mat('#3D3D46', 0.4, 0.7, DOUBLE)).position.set(x, -0.2, -0.03); // prettier-ignore
      for (const [r, h, c] of [[0.036, 0.26, '#FF7A1A'], [0.02, 0.17, '#FFF1B0']] as const) {
        const q = glowing(g, new THREE.ConeGeometry(r, h, 18, 1, true), c, 0.75);
        q.rotation.x = Math.PI;
        q.position.set(x, -0.22 - h / 2, -0.03);
        flames.push(q);
      } // prettier-ignore
    }
    return (s) =>
      flames.forEach((q, i) => (q.scale.y = 0.85 + 0.2 * Math.sin(s * 31 + i * 2) + 0.1 * Math.sin(s * 47))); // prettier-ignore
  },
};
/** A painted butterfly wing: colour bands, dark veins and pale spots along the edge. */
function wingTexture(color: string) {
  const c = document.createElement('canvas');
  [c.width, c.height] = [400, 560];
  const g = c.getContext('2d')!;
  const upper = new Path2D('M4 300 C40 120 200 -10 372 22 C410 90 372 230 250 292 C170 322 70 316 4 300Z'); // prettier-ignore
  const lower = new Path2D('M4 300 C90 296 230 292 282 350 C318 420 262 500 206 520 C186 556 164 548 156 512 C96 470 30 390 4 300Z'); // prettier-ignore
  const hue = (k: number) => `#${tone(color, k).getHexString()}`;
  for (const p of [upper, lower]) {
    const f = g.createRadialGradient(10, 300, 20, 120, 280, 330);
    f.addColorStop(0, hue(0.7));
    f.addColorStop(0.45, hue(0.1));
    f.addColorStop(1, hue(-0.35));
    g.fillStyle = f;
    g.fill(p);
    g.save();
    g.clip(p);
    g.strokeStyle = '#17131F';
    g.lineWidth = 26;
    g.stroke(p);
    g.lineWidth = 4;
    for (let i = 0; i < 9; i++) {
      const a = -1.25 + i * 0.29;
      g.beginPath();
      g.moveTo(4, 300);
      g.quadraticCurveTo(140 * Math.cos(a), 300 + 170 * Math.sin(a), 420 * Math.cos(a), 300 + 400 * Math.sin(a)); // prettier-ignore
      g.stroke();
    }
    g.restore();
  }
  g.fillStyle = hue(0.85);
  for (const [x, y, r] of [[352, 48, 7], [362, 92, 8], [348, 138, 7], [320, 186, 7], [282, 232, 6], [290, 380, 7], [288, 422, 8], [262, 462, 7]] as const) {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  } // prettier-ignore
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// -------------------------------------------------------------------------- on the head

/** The origin is the top of the skull. */
const HEAD: Record<string, Make> = {
  halo: (g, color, f) => {
    const ring = add(g, new THREE.TorusGeometry(0.105, 0.011, 14, 56), shine(color, 0.75));
    const soft = glowing(g, new THREE.TorusGeometry(0.105, 0.026, 12, 48), color, 0.28);
    const y = f.crown - f.rig.height + 0.075;
    for (const m of [ring, soft]) m.rotation.x = Math.PI / 2 - 0.18;
    return (s) => [ring, soft].forEach((m) => (m.position.y = y + 0.008 * Math.sin(s * 1.8)));
  },
  horns: (g, color) => {
    const m = mat(color, 0.45);
    for (const s of [1, -1]) {
      const curve = new THREE.CatmullRomCurve3([v(s * 0.05, -0.03, 0.03), v(s * 0.085, 0.035, 0.03), v(s * 0.115, 0.09, 0.005), v(s * 0.1, 0.155, -0.02)]); // prettier-ignore
      for (let i = 0; i < 12; i++)
        rod(g, curve.getPoint(i / 12), curve.getPoint((i + 1.15) / 13), 0.021 * (1 - i / 12.5), 0.021 * (1 - (i + 1) / 12.5), m); // prettier-ignore
    }
  },
  'cat-ears': (g, color) => {
    const [out, inn] = [mat(color, 0.9, 0, DOUBLE), mat('#FFB3CD', 0.8, 0, DOUBLE)];
    return ears(g, (e) => {
      const ear = add(e, new THREE.ConeGeometry(0.044, 0.095, 4, 1), out);
      ear.scale.z = 0.45;
      ear.rotation.y = Math.PI / 4;
      ear.position.y = 0.035;
      const s = new THREE.Shape([[-0.026, 0], [0.026, 0], [0, 0.058]].map(([x, y]) => new THREE.Vector2(x, y))); // prettier-ignore
      add(e, new THREE.ShapeGeometry(s), inn).position.set(0, 0.0, 0.0165);
      e.children.at(-1)!.rotation.x = -0.2;
    }, 0.066, -16); // prettier-ignore
  },
  'bunny-ears': (g, color) => {
    const [out, inn] = [mat(color, 0.95), mat('#FFB3CD', 0.8)];
    return ears(g, (e) => {
      const ear = add(e, new THREE.SphereGeometry(1, 24, 18), out);
      ear.scale.set(0.03, 0.115, 0.014);
      ear.position.y = 0.105;
      const i = add(e, new THREE.SphereGeometry(1, 20, 14), inn);
      i.scale.set(0.017, 0.085, 0.008);
      i.position.set(0, 0.1, 0.009);
    }, 0.045, -10); // prettier-ignore
  },
  visor: (g, color, f) => {
    // Curved glass from temple to temple, in front of the eyes.
    const [a, b] = f.eyeSpots();
    const top = f.rig.height - f.rig.p('head').y;
    const y = (a?.y ?? 0.06) - top;
    const z = Math.max(a?.z ?? 0.1, b?.z ?? 0.1);
    const r = 0.088;
    const glass = new THREE.MeshPhysicalMaterial({ color, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.62, emissive: color, emissiveIntensity: 0.7, ...DOUBLE }); // prettier-ignore
    const arc = (radius: number, high: number, m: THREE.Material) => {
      const q = add(g, new THREE.CylinderGeometry(radius, radius * 0.96, high, 40, 1, true, -1.25, 2.5), m); // prettier-ignore
      q.position.set(0, y + 0.004, z - r + 0.034);
      return q;
    };
    arc(r, 0.042, glass);
    arc(r + 0.001, 0.005, shine(color, 2.2)).position.y += 0.022;
    const dark = mat('#15171C', 0.4, 0.4);
    for (const s of [1, -1]) {
      const pod = add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.016, 24), dark);
      pod.rotation.z = Math.PI / 2;
      pod.position.set(s * 0.086, y, z - 0.055);
    }
  },
  'star-crown': (g, color, f) => {
    const m = shine(color, 0.7);
    const ring = new THREE.Group();
    g.add(ring);
    ring.position.y = f.crown - f.rig.height - 0.01;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const q = add(ring, star(i % 3 ? 0.018 : 0.028), m);
      q.position.set(Math.sin(a) * 0.135, 0, Math.cos(a) * 0.135);
      q.rotation.y = a;
    }
    return (s) => (ring.rotation.y = s * 0.7);
  },
  'space-helmet': (g, color, f) => {
    const y = -0.1;
    const r = Math.max(0.17, f.crown - f.rig.height + 0.135);
    const glass = new THREE.MeshPhysicalMaterial({ color: '#CFE6FF', roughness: 0.03, transparent: true, opacity: 0.2, clearcoat: 1, depthWrite: false }); // prettier-ignore
    const bowl = add(g, new THREE.SphereGeometry(r, 48, 32), glass);
    bowl.position.set(0, y, 0.012);
    bowl.castShadow = false;
    const shell = mat(color, 0.4, 0.05, DOUBLE);
    // The hard shell covers the back of the bowl.
    const back = add(g, new THREE.SphereGeometry(r * 1.015, 40, 28, Math.PI * 0.06, Math.PI * 0.88), shell); // prettier-ignore
    back.position.copy(bowl.position);
    back.rotation.y = Math.PI;
    const collar = add(g, new THREE.TorusGeometry(r * 0.74, 0.022, 14, 44), shell);
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, y - r * 0.7, 0.008);
    for (const s of [1, -1]) {
      const pod = add(g, new THREE.CylinderGeometry(0.036, 0.036, 0.03, 28), mat('#F07A2B', 0.4));
      pod.rotation.z = Math.PI / 2;
      pod.position.set(s * (r + 0.006), y, -0.012);
    }
  },
};
function ears(g: THREE.Group, make: (e: THREE.Group) => void, x: number, tilt: number) {
  const both = [1, -1].map((s) => {
    const e = new THREE.Group();
    e.position.set(s * x, -0.012, 0.005);
    e.rotation.z = degToRad(tilt * s);
    make(e);
    g.add(e);
    return e;
  });
  // A twitch now and then.
  return (s: number) =>
    both.forEach((e, i) => {
      const at = (s + i * 0.12) % 4.6;
      e.rotation.x = at < 0.3 ? 0.22 * Math.sin((at / 0.3) * Math.PI * 2) : 0;
    });
}

// -------------------------------------------------------------------------- in the hand

/** The origin is the grip; +y goes up past the thumb. */
const HAND: Record<string, Make> = {
  sword: (g, color) => {
    const steel = mat('#D9DEE6', 0.18, 1);
    const gold = mat(color, 0.28, 0.9);
    const s = new THREE.Shape();
    [[-0.021, 0.075], [0.021, 0.075], [0.017, 0.72], [0, 0.8], [-0.017, 0.72]].forEach(([x, y], i) => (i ? s.lineTo(x!, y!) : s.moveTo(x!, y!))); // prettier-ignore
    const blade = add(g, new THREE.ExtrudeGeometry(s, { depth: 0.003, bevelSize: 0.005, bevelThickness: 0.004, bevelSegments: 1 }), steel); // prettier-ignore
    blade.position.z = -0.0015;
    add(g, new THREE.CylinderGeometry(0.0125, 0.0125, 0.15, 16), mat('#3B2A20', 0.8));
    const guard = add(g, new THREE.CapsuleGeometry(0.0125, 0.15, 8, 16), gold);
    guard.rotation.z = Math.PI / 2;
    guard.position.y = 0.078;
    add(g, new THREE.SphereGeometry(0.02, 20, 14), gold).position.y = -0.088;
  },
  'light-blade': (g, color) => {
    const grip = mat('#30343C', 0.35, 0.8);
    add(g, new THREE.CylinderGeometry(0.0155, 0.0155, 0.19, 20), grip);
    for (const y of [-0.06, 0.05, 0.08]) add(g, new THREE.TorusGeometry(0.0165, 0.003, 8, 24), mat('#C9CDD4', 0.3, 0.9)).position.y = y; // prettier-ignore
    g.children.slice(-3).forEach((o) => (o.rotation.x = Math.PI / 2));
    const core = add(g, new THREE.CapsuleGeometry(0.0095, 0.74, 8, 16), new THREE.MeshBasicMaterial({ color: tone(color, 0.75), toneMapped: false })); // prettier-ignore
    core.position.y = 0.48;
    core.castShadow = false;
    const soft = [0.017, 0.03].map((r, i) => {
      const q = glowing(g, new THREE.CapsuleGeometry(r, 0.74, 8, 18), color, i ? 0.28 : 0.6);
      q.position.y = 0.48;
      return q;
    });
    return (s) => (soft[1]!.scale.x = soft[1]!.scale.z = 1 + 0.12 * Math.sin(s * 23));
  },
  staff: (g, color) => {
    const wood = mat('#6B4430', 0.75);
    rod(g, v(0, -0.78), v(0, 0.62), 0.015, 0.013, wood);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const c = new THREE.CatmullRomCurve3([v(0, 0.6), v(Math.cos(a) * 0.06, 0.67, Math.sin(a) * 0.06), v(Math.cos(a) * 0.045, 0.77, Math.sin(a) * 0.045)]); // prettier-ignore
      add(g, new THREE.TubeGeometry(c, 14, 0.007, 8), wood);
    }
    const gem = add(g, new THREE.OctahedronGeometry(0.042), shine(color, 1.3));
    gem.position.y = 0.72;
    glowing(g, new THREE.SphereGeometry(0.075, 24, 16), color, 0.22).position.y = 0.72;
    return (s) => (gem.rotation.y = s);
  },
  wand: (g, color) => {
    rod(g, v(0, -0.09), v(0, 0.25), 0.007, 0.006, mat('#F4F1EA', 0.4));
    const top = add(g, star(0.055, 0.012), shine(color, 0.8));
    top.position.set(0, 0.3, -0.006);
    glowing(g, new THREE.SphereGeometry(0.075, 20, 14), color, 0.16).position.y = 0.3;
    return (s) => (top.rotation.y = 0.5 * Math.sin(s * 1.6));
  },
  shield: (g, color) => {
    const s = new THREE.Shape();
    s.moveTo(-0.17, 0.2);
    s.quadraticCurveTo(0, 0.27, 0.17, 0.2);
    s.quadraticCurveTo(0.19, -0.08, 0, -0.27);
    s.quadraticCurveTo(-0.19, -0.08, -0.17, 0.2);
    const rim = add(g, new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelSize: 0.01, bevelThickness: 0.008, bevelSegments: 3 }), mat('#D9DEE6', 0.25, 0.9)); // prettier-ignore
    rim.position.z = 0.03;
    const face = add(g, new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false }), mat(color, 0.4, 0.15)); // prettier-ignore
    face.scale.set(0.9, 0.9, 1);
    face.position.z = 0.047;
    add(g, star(0.07, 0.01), mat('#F2B829', 0.3, 0.7)).position.set(0, 0.01, 0.056);
  },
  microphone: (g, color) => {
    rod(g, v(0, -0.09), v(0, 0.085), 0.0115, 0.0165, mat(color, 0.4, 0.3));
    add(g, new THREE.TorusGeometry(0.0185, 0.005, 10, 28), mat('#C9CDD4', 0.3, 0.9)).position.y = 0.09; // prettier-ignore
    g.children.at(-1)!.rotation.x = Math.PI / 2;
    add(g, new THREE.SphereGeometry(0.029, 28, 20), mat('#8A8F98', 0.35, 0.85)).position.y = 0.112;
  },
  'cricket-bat': (g, color) => {
    const wood = mat(color, 0.65);
    rod(g, v(0, -0.08), v(0, 0.2), 0.0145, 0.0145, mat('#1E2A44', 0.8));
    const s = new THREE.Shape();
    s.moveTo(-0.02, 0.18);
    s.quadraticCurveTo(-0.054, 0.2, -0.054, 0.26);
    s.lineTo(-0.054, 0.72);
    s.quadraticCurveTo(0, 0.775, 0.054, 0.72);
    s.lineTo(0.054, 0.26);
    s.quadraticCurveTo(0.054, 0.2, 0.02, 0.18);
    add(g, new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelSize: 0.004, bevelThickness: 0.007, bevelSegments: 3 }), wood).position.z = -0.01; // prettier-ignore
    add(g, new THREE.BoxGeometry(0.075, 0.16, 0.002), mat('#E5484D', 0.5)).position.set(0, 0.5, 0.0185); // prettier-ignore
  },
  dumbbell: (g, color) => {
    const m = mat(color, 0.55, 0.2);
    rod(g, v(0, -0.08), v(0, 0.08), 0.0125, 0.0125, mat('#C9CDD4', 0.3, 0.9));
    for (const s of [1, -1]) {
      add(g, new THREE.CylinderGeometry(0.052, 0.052, 0.04, 6), m).position.y = s * 0.085;
      add(g, new THREE.CylinderGeometry(0.042, 0.042, 0.024, 6), m).position.y = s * 0.115;
    }
  },
  balloon: (g, color) => {
    const string = mat('#F4F1EA', 0.8);
    const list = [[0, 0.98, 0, color], [-0.14, 0.86, -0.05, '#F2B829'], [0.14, 0.88, 0.04, '#2E6BE6']] as const; // prettier-ignore
    const floats = list.map(([x, y, z, c]) => {
      const b = new THREE.Group();
      rod(b, v(0, -0.05), v(x, y - 0.13, z), 0.0016, 0.0016, string);
      const ball = add(b, new THREE.SphereGeometry(0.105, 32, 24), new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.2, clearcoat: 0.8 })); // prettier-ignore
      ball.scale.y = 1.16;
      ball.position.set(x, y, z);
      add(b, new THREE.ConeGeometry(0.013, 0.02, 12), mat(c, 0.4)).position.set(x, y - 0.13, z);
      g.add(b);
      return b;
    });
    return (s) =>
      floats.forEach((b, i) => {
        b.rotation.z = 0.045 * Math.sin(s * 1.1 + i * 1.7);
        b.rotation.x = 0.03 * Math.sin(s * 0.9 + i);
      });
  },
  bouquet: (g, color) => {
    add(g, new THREE.ConeGeometry(0.085, 0.24, 28, 1, true), mat('#F4F1EA', 0.8, 0, DOUBLE)).position.y = 0.04; // prettier-ignore
    g.children.at(-1)!.rotation.x = Math.PI;
    const petal = new THREE.SphereGeometry(1, 10, 8);
    const tones = [mat(color, 0.6), mat(tone(color, 0.5), 0.6), mat('#FFFFFF', 0.6)];
    const [leaf, heart] = [mat('#2F8F4E', 0.7), mat('#F2B829', 0.6)];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 0.03 * Math.sqrt(i);
      const fl = new THREE.Group();
      fl.position.set(Math.cos(a) * r, 0.18 + 0.03 * (1 - r / 0.09), Math.sin(a) * r);
      fl.lookAt(Math.cos(a) * r * 5, 1.1, Math.sin(a) * r * 5 + 0.35);
      for (let k = 0; k < 6; k++) {
        const p = add(fl, petal, tones[i % 3]!);
        p.scale.set(0.014, 0.018, 0.006);
        p.position.set(Math.cos((k * Math.PI) / 3) * 0.018, Math.sin((k * Math.PI) / 3) * 0.018, 0);
        p.rotation.z = (k * Math.PI) / 3 - Math.PI / 2;
      }
      add(fl, petal, heart).scale.setScalar(0.0095);
      g.add(fl);
      const l = add(g, petal, leaf);
      l.scale.set(0.012, 0.045, 0.004);
      l.position.set(Math.cos(a + 1) * 0.085, 0.15, Math.sin(a + 1) * 0.085);
    }
  },
  umbrella: (g, color) => {
    rod(g, v(0, -0.1), v(0, 0.86), 0.007, 0.006, mat('#3D3D46', 0.4, 0.6));
    const [a, b] = [mat(color, 0.6, 0, DOUBLE), mat(tone(color, 0.75), 0.6, 0, DOUBLE)];
    for (let i = 0; i < 8; i++)
      add(g, new THREE.SphereGeometry(0.52, 6, 12, (i * Math.PI) / 4, Math.PI / 4, 0, 1.05), i % 2 ? a : b).position.y = 0.36; // prettier-ignore
    add(g, new THREE.ConeGeometry(0.008, 0.05, 10), mat('#3D3D46')).position.y = 0.9;
  },
  torch: (g, color) => {
    rod(g, v(0, -0.16), v(0, 0.17), 0.011, 0.018, mat('#6B4430', 0.8));
    add(g, turned([[0.012, 0.15], [0.034, 0.18], [0.038, 0.22], [0.03, 0.22]]), mat('#C9A227', 0.3, 0.9, DOUBLE)); // prettier-ignore
    const fire = ([[0.036, 0.17, color], [0.023, 0.115, '#FFC24D'], [0.012, 0.07, '#FFF6D8']] as const).map(([r, h, c]) => {
      const q = glowing(g, turned([[0, 0], [r, h * 0.2], [r * 0.8, h * 0.45], [r * 0.3, h * 0.8], [0, h]], 20), c, 0.8);
      q.position.y = 0.2;
      return q;
    }); // prettier-ignore
    return (s) =>
      fire.forEach((q, i) => {
        q.scale.y = 1 + 0.14 * Math.sin(s * 15 + i * 2) + 0.08 * Math.sin(s * 27);
        q.rotation.z = 0.06 * Math.sin(s * 9 + i);
      });
  },
};
/** Things held upright get a bent arm when the pose itself leaves the arm hanging. */
const UPRIGHT = new Set(['staff', 'wand', 'microphone', 'balloon', 'bouquet', 'umbrella', 'torch', 'light-blade']); // prettier-ignore
const CARRY: ArmPose = arm('shoulder', [0.62, -0.78, 0.8], [-0.12, 0.12, 1], [-1, 0, 0], HOLD, [0.6, -0.8, -0.8]); // prettier-ignore
const SING: ArmPose = arm('chin', [0.12, -0.42, 0.42], [-0.6, 0.35, 0.3], [-0.45, 0, -0.85], HOLD, [0.7, -1, 0]); // prettier-ignore
const HANG: ArmPose = arm('shoulder', [0.5, -1.3, 0.36], [0.05, -1, -0.55], [-1, 0, 0.05], HOLD, [0.6, 0, -1]); // prettier-ignore
const SHIELD: ArmPose = arm('shoulder', [0.16, -0.66, 0.82], [-0.85, 0.3, 0.35], [-0.1, 0, -1], FIST, [1, -0.7, 0]); // prettier-ignore

/** The pose with fingers closed round what is held. */
export function gripping(p: FigurePose, gear: Gear3d | undefined): FigurePose {
  const id = gear?.hand?.id;
  if (!id) return p;
  if (id === 'shield') return { ...p, L: p.L === STAND.L ? SHIELD : { ...p.L, hand: FIST } };
  const idle = id === 'microphone' ? SING : UPRIGHT.has(id) ? CARRY : HANG;
  return { ...p, R: p.R === STAND.R ? idle : { ...p.R, hand: HOLD } };
}

// ------------------------------------------------------------------- around the person

const pictures = new Map<string, THREE.CanvasTexture>();
/** Small soft pictures for the things that float: drawn once and kept. */
function dot(kind: string) {
  const known = pictures.get(kind);
  if (known) return known;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.translate(32, 32);
  if (kind === 'orbs') {
    const f = g.createRadialGradient(0, 0, 2, 0, 0, 30);
    f.addColorStop(0, '#ffffff');
    f.addColorStop(0.28, 'rgba(255,255,255,.85)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(-32, -32, 64, 64);
  } else if (kind === 'flame') {
    // Drawn small and soft on purpose: it is enlarged to the size of a person.
    c.width = c.height = 256;
    g.translate(128, 128);
    for (const [blur, a] of [[26, 0.5], [12, 0.55], [5, 0.5]] as const) {
      g.shadowColor = `rgba(255,255,255,${a})`;
      g.shadowBlur = blur;
      // Only the shadow lands on the picture.
      g.shadowOffsetX = 600;
      g.fill(new Path2D('M-640 108 C-684 92 -700 48 -690 4 C-684 18 -678 24 -672 28 C-682 -12 -672 -44 -656 -66 C-656 -48 -652 -38 -646 -30 C-644 -66 -622 -92 -600 -116 C-578 -92 -556 -66 -554 -30 C-548 -38 -544 -48 -544 -66 C-528 -44 -518 -12 -528 28 C-522 24 -516 18 -510 4 C-500 48 -516 92 -560 108Z'));
    } // prettier-ignore
  } else if (kind === 'sparkles')
    g.fill(new Path2D('M0 -30 Q3 -3 30 0 Q3 3 0 30 Q-3 3 -30 0 Q-3 -3 0 -30Z'));
  else if (kind === 'petals')
    g.fill(new Path2D('M0 -26 C22 -14 20 16 0 26 C-20 16 -22 -14 0 -26Z'));
  else if (kind === 'hearts') g.fill(new Path2D('M0 24 C-34 0 -22 -26 0 -10 C22 -26 34 0 0 24Z'));
  else {
    g.fill(new Path2D('M-14 22 m-9 0 a9 7 0 1 0 18 0 a9 7 0 1 0 -18 0 M-8 22 V-22 L20 -28 V14 H15 V-16 L-4 -12 V22Z')); // prettier-ignore
    g.fill(new Path2D('M11 15 m-9 0 a9 7 0 1 0 18 0 a9 7 0 1 0 -18 0'));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  pictures.set(kind, t);
  return t;
}
const roll = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/** Many small pictures drifting round someone; `path` says where one is at a moment of its life. */
const drift =
  (
    kind: string,
    n: number,
    size: number,
    life: number,
    path: (k: number, i: number, tall: number) => [number, number, number],
    glow = false,
  ): Make =>
  (g, color, f) => {
    const all = Array.from({ length: n }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot(kind), color: tone(color, roll(i, 9) * 0.35), transparent: true, depthWrite: false, toneMapped: false, ...(glow ? { blending: THREE.AdditiveBlending } : null) })); // prettier-ignore
      s.scale.setScalar(size * (0.6 + 0.8 * roll(i, 3)));
      g.add(s);
      return s;
    });
    return (s) =>
      all.forEach((p, i) => {
        const k = (s / life + roll(i, 1)) % 1;
        p.position.set(...path(k, i, f.rig.height));
        p.material.opacity = Math.min(1, 5 * k, 5 * (1 - k));
        p.material.rotation =
          kind === 'petals' ? s * (0.6 + roll(i, 4)) + i : 0.25 * Math.sin(s + i);
      });
  };
const around = (i: number, near: number, far: number) => {
  const a = roll(i, 2) * Math.PI * 2;
  const r = near + (far - near) * roll(i, 5);
  return [Math.sin(a) * r, Math.cos(a) * r] as const;
};
const AURA: Record<string, Make> = {
  sparkles: drift('sparkles', 26, 0.075, 2.6, (k, i, h) => {
    const [x, z] = around(i, 0.32, 0.66);
    return [x, h * (0.1 + 1.0 * roll(i, 6)) + 0.06 * k, z];
  }),
  petals: drift('petals', 30, 0.05, 6, (k, i, h) => {
    const [x, z] = around(i, 0.3, 0.85);
    return [x + 0.12 * Math.sin(k * 9 + i), h * 1.25 * (1 - k), z];
  }),
  hearts: drift('hearts', 16, 0.08, 3.6, (k, i, h) => {
    const [x, z] = around(i, 0.32, 0.6);
    return [x + 0.05 * Math.sin(k * 8 + i), h * (0.35 + 0.8 * k), z];
  }),
  notes: drift('notes', 14, 0.1, 3.6, (k, i, h) => {
    const [x, z] = around(i, 0.38, 0.62);
    return [x + 0.07 * Math.sin(k * 9 + i), h * (0.3 + 0.8 * k), z];
  }),
  orbs: (g, color, f) => {
    const all = Array.from({ length: 7 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot('orbs'), color, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })); // prettier-ignore
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot('orbs'), color: '#ffffff', transparent: true, depthWrite: false, toneMapped: false })); // prettier-ignore
      s.scale.setScalar(0.2);
      core.scale.setScalar(0.4);
      s.add(core);
      g.add(s);
      return s;
    });
    return (s) =>
      all.forEach((o, i) => {
        const a = s * 0.8 + (i / all.length) * Math.PI * 2;
        o.position.set(Math.sin(a) * 0.52, f.rig.height * (0.55 + 0.22 * Math.sin(a * 2 + i)), Math.cos(a) * 0.52); // prettier-ignore
      });
  },
  energy: (g, color, f) => {
    const h = f.rig.height * 1.3;
    // Tongues of light behind the person: they always face the camera.
    const flames = [0.5, 0.38, 0.3].map((o, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot('flame'), color: i === 2 ? tone(color, 0.6) : color, opacity: o, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })); // prettier-ignore
      s.center.set(0.5, 0.04);
      s.position.z = -0.35;
      s.renderOrder = -1;
      g.add(s);
      return s;
    });
    const sparks = new THREE.Group();
    g.add(sparks);
    const rise = drift('orbs', 24, 0.07, 1.1, (k, i, tall) => {
      const [x, z] = around(i, 0.28, 0.52);
      return [x * (1 - 0.4 * k), tall * 1.15 * k * (0.5 + 0.5 * roll(i, 6)), z * (1 - 0.4 * k)];
    }, true)(sparks, color, f); // prettier-ignore
    return (s) => {
      flames.forEach((m, i) => {
        const k = 1 - i * 0.13;
        m.scale.set((i % 2 ? -1 : 1) * h * 0.92 * k * (1 + 0.04 * Math.sin(s * 13 + i)), h * k * (1 + 0.05 * Math.sin(s * 9 + i * 2)), 1); // prettier-ignore
      });
      if (rise) rise(s);
    };
  },
};

// ---------------------------------------------------------------------------- wearing it

const MAKERS: Record<GearSlot, Record<string, Make>> = { wings: WINGS, head: HEAD, hand: HAND, aura: AURA }; // prettier-ignore
/** For the test: every id of the contract has a maker. */
export const gearMakers = (slot: GearSlot) => Object.keys(MAKERS[slot]);

/** How far the clothes and body reach backwards between the shoulder blades. */
function backOf(f: Figure, y: number) {
  let z = f.rig.p('spine01').z;
  f.group.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    const p = o.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i += 3)
      if (Math.abs(p.getX(i)) < 0.08 && Math.abs(p.getY(i) - y) < 0.05) z = Math.min(z, p.getZ(i));
  });
  return clamp(z, -0.26, 0);
}

export interface Worn {
  /** Puts everything where the body is now; `s` in seconds moves what moves by itself. */
  follow(s: number): void;
  dispose(): void;
}
export function wearGear(f: Figure, gear: Gear3d | undefined, free = true): Worn | null {
  if (!gear) return null;
  const made: { g: THREE.Group; slot: GearSlot; id: string; live: ((s: number) => void) | null }[] =
    [];
  for (const slot of Object.keys(MAKERS) as GearSlot[]) {
    const w = gear[slot];
    // Hands that hold the prop of a pose cannot hold this as well.
    if (!w || (slot === 'hand' && !free)) continue;
    const make = MAKERS[slot][w.id];
    if (!make) continue;
    const g = new THREE.Group();
    const live = make(g, w.color ?? gearItem(slot, w.id)!.color, f) ?? null;
    if (slot === 'wings') {
      const y = THREE.MathUtils.lerp(f.rig.p('spine02').y, f.rig.p('clavicle.L').y, 0.45);
      const at = f.rig.p('spine01');
      g.position.set(0, y - at.y, backOf(f, y) - at.z - (w.id === 'jetpack' ? 0.05 : 0.01));
      g.scale.setScalar(f.rig.height / 1.7);
      f.rig.bone('spine01').add(g);
    } else if (slot === 'head') {
      const at = f.rig.p('head');
      g.position.set(0, f.rig.height - at.y, 0.008);
      f.rig.bone('head').add(g);
    } else f.group.add(g);
    made.push({ g, slot, id: w.id, live });
  }
  if (!made.length) return null;
  const [a, b, c, d] = [v(0, 0), v(0, 0), v(0, 0), v(0, 0)];
  const m = new THREE.Matrix4();
  const spot = (bone: string, to: THREE.Vector3) =>
    f.group.worldToLocal(f.rig.bone(bone).getWorldPosition(to));
  const hold = (g: THREE.Group, side: 'L' | 'R', shield: boolean) => {
    f.group.updateMatrixWorld(true);
    // Across the palm towards the thumb, and out along the fingers.
    const up = spot(`finger2-1.${side}`, a)
      .sub(spot(`finger5-1.${side}`, b))
      .normalize();
    const out = spot(`finger3-1.${side}`, c)
      .sub(spot(`wrist.${side}`, d))
      .normalize();
    const x = up.clone().cross(out).normalize();
    if (shield) {
      // Flat against the back of the forearm.
      const back = x.clone().multiplyScalar(side === 'L' ? 1 : -1);
      const y = v(0, 1).addScaledVector(back, -back.y).normalize();
      g.quaternion.setFromRotationMatrix(m.makeBasis(y.clone().cross(back), y, back));
      g.position.copy(spot(`wrist.${side}`, d)).addScaledVector(back, 0.03);
      return;
    }
    g.quaternion.setFromRotationMatrix(m.makeBasis(x, up, x.clone().cross(up)));
    g.position.copy(spot(`finger3-2.${side}`, a)).lerp(spot(`finger1-3.${side}`, b), 0.5);
  };
  const follow = (s: number) => {
    for (const it of made) {
      it.live?.(s);
      if (it.slot === 'hand') hold(it.g, it.id === 'shield' ? 'L' : 'R', it.id === 'shield');
    }
  };
  follow(0);
  return {
    follow,
    dispose() {
      for (const { g } of made) {
        g.traverse((o) => {
          if (o instanceof THREE.Sprite) return o.material.dispose();
          if (!(o instanceof THREE.Mesh)) return;
          o.geometry.dispose();
          const k = o.material as THREE.MeshStandardMaterial;
          k.map?.dispose();
          k.dispose();
        });
        g.removeFromParent();
      }
    },
  };
}
/** How far things reach above the head and to the sides, for framing the whole of them. */
export function gearRoom(gear: Gear3d | undefined): { up: number; wide: number } {
  const wing = gear?.wings?.id;
  const hand = gear?.hand?.id;
  return {
    up: hand === 'balloon' ? 0.4 : hand === 'umbrella' ? 0.16 : gear?.head ? 0.14 : 0,
    wide: wing && wing !== 'jetpack' ? 0.75 : hand && hand !== 'microphone' ? 0.25 : 0,
  };
}
/** The seat under someone sitting (moves.ts). */
export function makeSeat(f: Figure) {
  const g = new THREE.Group();
  const top = f.rig.p('upperleg01.L').y - 0.46 * f.rig.leg - 0.105;
  const seat = add(g, new THREE.CylinderGeometry(0.19, 0.19, 0.05, 40), mat('#F4F1EA', 0.5));
  seat.position.y = top - 0.025;
  const leg = mat('#C2A878', 0.6);
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) * Math.PI) / 2;
    rod(g, v(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17), v(Math.cos(a) * 0.12, top - 0.05, Math.sin(a) * 0.12), 0.011, 0.015, leg); // prettier-ignore
  }
  g.position.z = -0.42 * f.rig.leg;
  f.group.add(g);
  return {
    dispose() {
      g.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      });
      g.removeFromParent();
    },
  };
}
