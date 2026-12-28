import * as THREE from 'three';
import {
  ball,
  drawn,
  extrude,
  group,
  lathe,
  material,
  mesh,
  outline,
  seeded,
  smoothLathe,
  starShape,
  taper,
  tube,
  type V3,
} from './kit';

/** Where a hat sits: its band is a circle of radius 8.6 around this point, longer front to back. */
function hat(...parts: THREE.Object3D[]) {
  const g = group(...parts);
  g.position.set(0, 7.5, -4.2);
  // Worn a little down over the forehead, as the camera usually looks up at it.
  g.rotation.x = 0.16;
  g.scale.set(1.07, 1.05, 1.16);
  return group(g);
}
const R = 8.6;
const felt = (c: string) => material(c, { rough: 0.88, sheen: 0.7, both: true });

/** A brim that bends up at the sides (`curl`) and down at the front (`dip`). */
function brim(outer: number, curl: number, dip: number, mat: THREE.Material, inner = R - 0.2) {
  const rings = 14;
  const seg = 72;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const under of [0, 1])
    for (let i = 0; i <= rings; i++)
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const t = i / rings;
        const r = inner + (outer - inner) * t;
        const side = Math.sin(a) ** 2;
        const y = t * t * (side * curl - (1 - side) * dip) - (under ? 0.28 * (1 - t ** 6) : 0);
        pos.push(Math.sin(a) * r * (1 - 0.1 * side * t * (curl > 2 ? 1 : 0)), y, Math.cos(a) * r);
      }
  const row = seg + 1;
  for (const under of [0, 1])
    for (let i = 0; i < rings; i++)
      for (let j = 0; j < seg; j++) {
        const k = under * (rings + 1) * row + i * row + j;
        if (under) idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row);
        else idx.push(k, k + row, k + 1, k + 1, k + row, k + row + 1);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return mesh(g, mat);
}
const band = (y: number, h: number, mat: THREE.Material, r0 = R + 0.12, r1 = r0) =>
  mesh(new THREE.CylinderGeometry(r1, r0, h, 72, 1, true), mat, [0, y + h / 2, 0]);

function cap(color: string, dark: string, mark: (g: CanvasRenderingContext2D) => void) {
  const cloth = material(color, { rough: 0.8, sheen: 0.6, both: true });
  const trim = material(dark, { rough: 0.8, sheen: 0.4, both: true });
  const parts: THREE.Object3D[] = [
    mesh(
      smoothLathe([
        [R, -0.4],
        [R + 0.05, 2],
        [8.1, 4.4],
        [6, 6.6],
        [3, 7.7],
        [0.01, 7.95],
      ]),
      cloth,
    ),
    mesh(ball(0.55), trim, [0, 7.95, 0], [0, 0, 0], [1, 0.6, 1]),
  ];
  // Seams over the crown.
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    parts.push(
      mesh(
        tube(
          [
            [Math.sin(a) * 8.63, 0, Math.cos(a) * 8.63],
            [Math.sin(a) * 8.16, 4.4, Math.cos(a) * 8.16],
            [Math.sin(a) * 6.05, 6.66, Math.cos(a) * 6.05],
            [Math.sin(a) * 3, 7.78, Math.cos(a) * 3],
            [0, 8, 0],
          ],
          0.07,
        ),
        trim,
      ),
    );
  }
  // The peak: a bent half moon at the front.
  const peak = new THREE.BufferGeometry();
  const pos: number[] = [];
  const idx: number[] = [];
  const N = 32;
  const M = 10;
  for (const layer of [0, 1])
    for (let i = 0; i <= M; i++)
      for (let j = 0; j <= N; j++) {
        const a = -1.12 + (2.24 * j) / N;
        const t = i / M;
        const reach = 6.6 * Math.cos((a / 1.12) * (Math.PI / 2)) ** 0.55;
        const x = Math.sin(a) * (R - 0.1 + reach * t * 0.35);
        pos.push(
          x,
          -0.05 - t * 0.55 - x * x * 0.026 * (0.4 + t) - layer * 0.25,
          Math.cos(a) * (R - 0.1) + reach * t,
        );
      }
  const row = N + 1;
  for (const l of [0, 1])
    for (let i = 0; i < M; i++)
      for (let j = 0; j < N; j++) {
        const k = l * (M + 1) * row + i * row + j;
        if (l) idx.push(k, k + 1, k + row, k + 1, k + row + 1, k + row);
        else idx.push(k, k + row, k + 1, k + 1, k + row, k + row + 1);
      }
  peak.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  peak.setAttribute(
    'uv',
    new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2),
  );
  peak.setIndex(idx);
  peak.computeVertexNormals();
  parts.push(mesh(peak, trim));
  const badge = material('#fff', {
    rough: 0.7,
    both: true,
    map: drawn(256, 256, (g) => mark(g)),
  });
  badge.transparent = true;
  parts.push(
    mesh(new THREE.CylinderGeometry(8.42, 8.82, 4.4, 24, 1, true, -0.27, 0.54), badge, [0, 2.9, 0]),
  );
  return hat(...parts);
}

const flower = (petal: THREE.Material, heart: THREE.Material, r: number, n = 5) => {
  const g = group(mesh(ball(r * 0.34, 12), heart, [0, 0, r * 0.18], [0, 0, 0], [1, 1, 0.6]));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    g.add(
      mesh(
        ball(r * 0.48, 12),
        petal,
        [Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, 0],
        [0, 0, a],
        [1, 0.78, 0.32],
      ),
    );
  }
  return g;
};

/** Animal ears on both sides, with an inner ear. */
function ears(
  shape: () => THREE.Shape,
  inner: () => THREE.Shape,
  color: string,
  pink: string,
  at: V3,
  turn: V3,
) {
  const fur = material(color, { rough: 0.95, sheen: 1 });
  const skin = material(pink, { rough: 0.8, sheen: 0.6 });
  return group(
    ...([1, -1] as const).map((s) => {
      const g = group(
        mesh(extrude(shape(), 0.6, 0.5), fur),
        mesh(extrude(inner(), 0.15, 0.12), skin, [0, 0.1, 0.78]),
      );
      g.scale.x = s;
      g.position.set(at[0] * s, at[1], at[2]);
      g.rotation.set(turn[0], turn[1] * s, turn[2] * s);
      return g;
    }),
  );
}
/** A nose with whiskers, sitting on the tip of the wearer's own. */
function snout(color: string, whiskers: boolean, size = 1) {
  const g = group(
    mesh(
      ball(1.25 * size),
      material(color, { rough: 0.25, coat: 1 }),
      [0, -0.75, 7.55],
      [0.2, 0, 0],
      [1.15, 0.78, 0.7],
    ),
  );
  if (whiskers) {
    const w = material('#f7f7fa', { rough: 0.5 });
    for (const s of [1, -1])
      for (const k of [-1, 0, 1])
        g.add(
          mesh(
            tube(
              [
                [s * 2.4, -2 + k * 0.45, 6],
                [s * 5.6, -1.7 + k * 1, 5.9],
                [s * 9.4, -1.9 + k * 1.7, 4.6],
              ],
              0.055,
            ),
            w,
          ),
        );
  }
  return g;
}
const wiggle = (g: THREE.Group, parts: THREE.Object3D, by = 0.05) => {
  const base = parts.children.map((c) => c.rotation.z);
  g.userData.update = (t: number) => {
    const w = Math.max(0, Math.sin(t * Math.PI * 4)) * by;
    parts.children.forEach((c, i) => (c.rotation.z = base[i]! + (i ? w : -w)));
  };
  return g;
};

export const HEADWEAR: Record<string, () => THREE.Group> = {
  cap: () =>
    cap('#1c3f8f', '#122a63', (g) => {
      g.strokeStyle = '#ffc857';
      g.lineWidth = 16;
      g.beginPath();
      g.arc(128, 128, 84, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#fff';
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 25 : 60;
        g.lineTo(128 + Math.cos(a) * r, 132 + Math.sin(a) * r);
      }
      g.fill();
    }),
  'cap-red': () =>
    cap('#d3202f', '#16181f', (g) => {
      g.fillStyle = '#fff';
      g.beginPath();
      g.moveTo(150, 24);
      g.lineTo(62, 142);
      g.lineTo(118, 142);
      g.lineTo(100, 232);
      g.lineTo(196, 106);
      g.lineTo(138, 106);
      g.fill();
    }),
  beanie: () => {
    const knit = drawn(512, 256, (g, w, h) => {
      g.fillStyle = '#e8842c';
      g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 16) {
        const l = g.createLinearGradient(x, 0, x + 16, 0);
        l.addColorStop(0, 'rgba(70,25,0,.55)');
        l.addColorStop(0.5, 'rgba(255,220,170,.25)');
        l.addColorStop(1, 'rgba(70,25,0,.55)');
        g.fillStyle = l;
        g.fillRect(x, 0, 16, h);
      }
    });
    knit.wrapS = knit.wrapT = THREE.RepeatWrapping;
    knit.repeat.set(3, 1);
    const wool = material('#fff', { rough: 1, sheen: 1, map: knit, both: true });
    const pom = group();
    const rnd = seeded(4);
    const fluff = material('#fff3e2', { rough: 1, sheen: 1 });
    for (let i = 0; i < 60; i++) {
      const a = rnd() * Math.PI * 2;
      const z = rnd() * 2 - 1;
      const q = Math.sqrt(1 - z * z);
      pom.add(mesh(ball(0.75, 8), fluff, [Math.cos(a) * q * 1.5, z * 1.5, Math.sin(a) * q * 1.5]));
    }
    pom.position.y = 10;
    return hat(
      mesh(
        smoothLathe([
          [R - 0.1, 0],
          [R + 0.1, 3],
          [7.7, 6],
          [4.6, 8.5],
          [0.01, 9.3],
        ]),
        wool,
      ),
      mesh(
        smoothLathe([
          [R, -0.9],
          [R + 0.75, -0.6],
          [R + 0.85, 1.6],
          [R + 0.6, 2.6],
          [R, 2.7],
        ]),
        wool,
      ),
      pom,
    );
  },
  cowboy: () => {
    const leather = material('#8a5328', { rough: 0.72, sheen: 0.4, both: true });
    const crown = lathe(
      [
        [R, 0],
        [R - 0.1, 2],
        [7.9, 4.8],
        [7.2, 7],
        [5.6, 7.9],
        [3, 7.4],
        [0.01, 7],
      ],
      72,
    );
    // The pinch at the front and the crease along the top.
    const p = crown.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const z = p.getZ(i);
      const up = Math.max(0, y - 3) / 5;
      p.setX(i, p.getX(i) * (1 - 0.3 * up * Math.max(0, z / R)));
      p.setY(i, y - up * 1.4 * Math.exp(-((p.getX(i) / 2) ** 2)));
    }
    crown.computeVertexNormals();
    return hat(
      mesh(crown, leather),
      brim(15.2, 5.2, 1.3, leather),
      band(0.1, 1.2, material('#2a160a', { rough: 0.5, coat: 0.3, both: true })),
      mesh(
        extrude(starShape(1, 0.5), 0.15),
        material('#f2c14e', { metal: 1, rough: 0.25 }),
        [0, 0.8, 8.95],
      ),
    );
  },
  fedora: () => {
    const f = felt('#3b3f4a');
    const crown = lathe(
      [
        [R, 0],
        [8.2, 3],
        [7.4, 6],
        [5.9, 7],
        [3, 6.2],
        [0.01, 5.8],
      ],
      72,
    );
    const p = crown.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const up = Math.max(0, p.getY(i) - 2.5) / 4.5;
      p.setX(i, p.getX(i) * (1 - 0.34 * up * Math.max(0, p.getZ(i) / R)));
    }
    crown.computeVertexNormals();
    return hat(
      mesh(crown, f),
      brim(12.8, 0.9, 1.3, f),
      band(0, 1.7, material('#12141a', { rough: 0.35, sheen: 1, both: true })),
    );
  },
  'top-hat': () => {
    const silk = material('#13141b', { rough: 0.32, sheen: 0.2, coat: 0.25, both: true });
    return hat(
      mesh(
        lathe([
          [R, 0],
          [8, 4],
          [8, 8],
          [9, 13.2],
          [8.9, 13.5],
          [0.01, 13.5],
        ]),
        silk,
      ),
      brim(12.2, 1.5, 0.2, silk),
      band(0.1, 2.3, material('#b3122e', { rough: 0.3, sheen: 1, both: true }), R + 0.1, 8.35),
    );
  },
  graduate: () => {
    const cloth = material('#15171f', { rough: 0.7, sheen: 0.6, both: true });
    const gold = material('#f2c14e', { rough: 0.4, metal: 0.4, sheen: 1 });
    const board = mesh(new THREE.BoxGeometry(19, 0.45, 17), cloth, [0, 5, 0], [0, Math.PI / 4, 0]);
    const tassel = group(
      mesh(ball(0.5), gold, [0, 5.4, 0]),
      mesh(
        tube(
          [
            [0, 5.4, 0],
            [4.5, 5.45, 4.5],
            [8.6, 5.3, 5.4],
            [9, 3.6, 5.5],
            [9, 1.2, 5.5],
          ],
          0.16,
        ),
        gold,
      ),
      mesh(new THREE.CylinderGeometry(0.35, 0.75, 3, 14), gold, [9, 0, 5.5]),
    );
    const g = hat(
      mesh(
        lathe([
          [R, -0.4],
          [R - 0.1, 2],
          [7.6, 4.8],
        ]),
        cloth,
      ),
      board,
      tassel,
    );
    return g;
  },
  chef: () => {
    const cotton = material('#fbfbfd', { rough: 0.85, sheen: 0.8, both: true });
    const puffs = group();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      puffs.add(mesh(ball(4.3), cotton, [Math.sin(a) * 6, 9, Math.cos(a) * 6]));
    }
    puffs.add(mesh(ball(6.6), cotton, [0, 10.6, 0], [0, 0, 0], [1, 0.75, 1]));
    return hat(band(-0.5, 6.4, cotton, R + 0.1, R + 0.35), puffs);
  },
  crown: () => {
    const gold = material('#f5bd3d', { metal: 1, rough: 0.17, both: true });
    const N = 8;
    // A ring whose upper edge rises to points.
    const seg = 256;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const f = Math.abs((((a / (Math.PI * 2)) * N + 0.5) % 1) * 2 - 1);
      const top = 2.4 + f ** 1.5 * 4;
      for (const [y, r] of [
        [-0.4, R],
        [2, R + 0.1],
        [top, R + 0.15 + (top - 2) * 0.24],
      ] as const)
        pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
    }
    for (let j = 0; j < seg; j++)
      for (const i of [0, 1]) {
        const k = j * 3 + i;
        idx.push(k, k + 3, k + 1, k + 1, k + 3, k + 4);
      }
    const ring = new THREE.BufferGeometry();
    ring.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ring.setAttribute(
      'uv',
      new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2),
    );
    ring.setIndex(idx);
    ring.computeVertexNormals();
    const g = hat(
      mesh(ring, gold),
      mesh(
        new THREE.TorusGeometry(R + 0.15, 0.32, 14, 72),
        gold,
        [0, -0.3, 0],
        [Math.PI / 2, 0, 0],
      ),
      mesh(new THREE.TorusGeometry(R + 0.2, 0.2, 14, 72), gold, [0, 1.8, 0], [Math.PI / 2, 0, 0]),
    );
    const gems = ['#e11d48', '#2563eb', '#10b981', '#a21caf'];
    const inner = g.children[0]!;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      inner.add(
        mesh(ball(0.62), material('#fff6e0', { rough: 0.12, coat: 1 }), [
          Math.sin(a + Math.PI / N) * 9.85,
          6.6,
          Math.cos(a + Math.PI / N) * 9.85,
        ]),
        mesh(
          new THREE.OctahedronGeometry(0.85, 1),
          material(gems[i % 4]!, { rough: 0.05, coat: 1, glow: 0.35, flat: true }),
          [Math.sin(a) * 8.95, 0.75, Math.cos(a) * 8.95],
          [0, a, 0],
          [1, 0.8, 0.5],
        ),
      );
    }
    return g;
  },
  'flower-crown': () => {
    const rnd = seeded(11);
    const petals = ['#ff5c8a', '#ffd1dc', '#fff4f7', '#ff9f5a', '#c084fc'].map((c) =>
      material(c, { rough: 0.7, sheen: 0.8 }),
    );
    const heart = material('#ffd23f', { rough: 0.7 });
    const leaf = material('#3f8f4a', { rough: 0.7, sheen: 0.4 });
    const g = group(
      mesh(new THREE.TorusGeometry(R + 0.1, 0.28, 10, 72), leaf, [0, 0, 0], [Math.PI / 2, 0, 0]),
    );
    const n = 21;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const f = flower(petals[Math.floor(rnd() * 5)]!, heart, 1.15 + rnd() * 0.65, 5 + (i % 2));
      f.position.set(Math.sin(a) * 9, rnd() * 0.9 - 0.2, Math.cos(a) * 9);
      f.rotation.set(-0.25, a, 0, 'YXZ');
      g.add(f);
      g.add(
        mesh(
          ball(0.75, 10),
          leaf,
          [Math.sin(a + 0.13) * 9, rnd() * 1.8 - 0.9, Math.cos(a + 0.13) * 9],
          [0, a, i % 2 ? 0.7 : -0.7],
          [1.2, 0.5, 0.2],
        ),
      );
    }
    return hat(g);
  },
  safa: () => {
    // A wedding turban: overlapping folds, a jewelled brooch and a feather.
    const silk = ['#d81f4a', '#e63a5d', '#f0556f'].map((c) =>
      material(c, { rough: 0.42, sheen: 1, both: true }),
    );
    const gold = material('#f4c04a', { metal: 1, rough: 0.22 });
    const g = group(mesh(ball(8.5, 40), silk[0]!, [0, 2.2, 0], [0, 0, 0], [1, 0.8, 1]));
    for (let i = 0; i < 9; i++) {
      const tilt = (i % 2 ? 1 : -1) * (0.08 + (i % 3) * 0.04);
      const y = i * 0.86 - 0.5;
      const r = 8.75 * Math.sqrt(Math.max(0.1, 1 - (Math.max(0, y - 1.6) / 9) ** 2));
      g.add(
        mesh(
          new THREE.TorusGeometry(r, 1.12, 14, 72),
          silk[i % 3]!,
          [0, y, 0],
          [Math.PI / 2, tilt, 0],
          [1, 1, 0.82],
        ),
      );
    }
    for (const y of [1.1, 3.6])
      g.add(
        mesh(
          new THREE.TorusGeometry(9.55 - y * 0.12, 0.17, 8, 72),
          gold,
          [0, y, 0],
          [Math.PI / 2, 0.2, 0],
        ),
      );
    const brooch = group(
      mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.4, 24), gold, [0, 0, 0], [Math.PI / 2, 0, 0]),
      mesh(ball(0.75), material('#0d9a6c', { rough: 0.05, coat: 1, glow: 0.3 }), [0, 0, 0.3]),
    );
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      brooch.add(
        mesh(ball(0.26, 10), material('#fffaf0', { rough: 0.15, coat: 1 }), [
          Math.cos(a) * 1.4,
          Math.sin(a) * 1.4,
          0.15,
        ]),
      );
    }
    const plume = mesh(
      extrude(
        outline([
          [0, 0],
          [0.9, 2],
          [1.3, 5],
          [0.7, 7.6],
          [-0.5, 8.6],
          [-0.5, 6],
          [-0.75, 3],
        ]),
        0.1,
        0.06,
      ),
      material('#fff8ea', { rough: 0.9, sheen: 1, both: true }),
      [0, 1.1, -0.2],
    );
    brooch.add(plume);
    brooch.position.set(0, 3.9, 9.8);
    g.add(brooch);
    return hat(g);
  },
  'party-hat': () => {
    const map = drawn(512, 256, (g, w, h) => {
      g.fillStyle = '#6d3bff';
      g.fillRect(0, 0, w, h);
      const c = ['#ffd23f', '#ff4d8d', '#2fe6c8', '#ffffff'];
      for (let i = 0; i < 64; i++) {
        g.fillStyle = c[i % 4]!;
        g.beginPath();
        g.arc(
          ((i % 8) + (Math.floor(i / 8) % 2) / 2) * 64 + 16,
          Math.floor(i / 8) * 32 + 16,
          10,
          0,
          7,
        );
        g.fill();
      }
    });
    const pom = group();
    const rnd = seeded(8);
    for (let i = 0; i < 40; i++)
      pom.add(
        mesh(
          new THREE.ConeGeometry(0.18, 2.3, 5),
          material(['#ffd23f', '#ff4d8d', '#2fe6c8'][i % 3]!, { rough: 0.6 }),
          [0, 0, 0],
          [rnd() * 6, rnd() * 6, rnd() * 6],
        ),
      );
    pom.position.set(0, 13.4, 0);
    const g = group(
      mesh(
        new THREE.ConeGeometry(5.6, 13, 48, 1, true),
        material('#fff', { map, rough: 0.35, coat: 0.6, both: true }),
        [0, 6.5, 0],
      ),
      mesh(
        new THREE.TorusGeometry(5.6, 0.45, 10, 48),
        material('#ffd23f', { rough: 0.35, metal: 0.5 }),
        [0, 0.1, 0],
        [Math.PI / 2, 0, 0],
      ),
      pom,
    );
    g.position.set(1.6, 11.3, -2.6);
    g.rotation.set(-0.1, 0, -0.17);
    return group(g);
  },
  santa: () => {
    const red = felt('#cf1626');
    const fur = material('#ffffff', { rough: 1, sheen: 1 });
    const trim = group();
    const rnd = seeded(2);
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2;
      trim.add(
        mesh(ball(1.05 + rnd() * 0.35, 10), fur, [
          Math.sin(a) * (R + 0.35),
          rnd() * 1.2 - 0.2,
          Math.cos(a) * (R + 0.35),
        ]),
      );
    }
    const pom = group();
    for (let i = 0; i < 24; i++)
      pom.add(mesh(ball(0.95, 10), fur, [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]));
    pom.position.set(12.8, 1.8, 1.6);
    return hat(
      mesh(
        taper(
          [
            [0, 0, 0],
            [0.3, 4.5, -0.3],
            [2.6, 9.4, -0.4],
            [8, 10.4, 0.4],
            [11.6, 6.6, 1.2],
            [12.8, 2.6, 1.6],
          ],
          8.8,
          0.9,
          60,
          40,
        ),
        red,
      ),
      trim,
      pom,
    );
  },
  wizard: () => {
    const cloth = material('#fff', {
      rough: 0.75,
      sheen: 1,
      both: true,
      map: drawn(512, 512, (g, w, h) => {
        g.fillStyle = '#2b1c78';
        g.fillRect(0, 0, w, h);
        const rnd = seeded(3);
        for (let i = 0; i < 46; i++) {
          g.fillStyle = i % 3 ? '#ffd75e' : '#cfd6ff';
          const x = rnd() * w;
          const y = rnd() * h;
          const s = 5 + rnd() * 13;
          g.beginPath();
          for (let k = 0; k < 10; k++) {
            const a = -Math.PI / 2 + (k * Math.PI) / 5;
            const q = k % 2 ? s * 0.45 : s;
            g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
          }
          g.fill();
        }
      }),
    });
    return hat(
      mesh(
        taper(
          [
            [0, -0.2, 0],
            [0, 6, -0.4],
            [-0.6, 12, -1],
            [0.6, 17, -1.4],
            [3.8, 20.5, -1.6],
          ],
          8.7,
          0.25,
          60,
          40,
        ),
        cloth,
      ),
      brim(14.4, 0.6, 1, material('#241765', { rough: 0.75, sheen: 1, both: true })),
      band(0.1, 1.5, material('#f2c14e', { metal: 0.7, rough: 0.3, both: true }), R + 0.12, 8.5),
    );
  },
  viking: () => {
    const steel = material('#aab3c2', { metal: 1, rough: 0.32, both: true });
    const brass = material('#c98f34', { metal: 1, rough: 0.3 });
    const horn = material('#efe3c8', { rough: 0.45, coat: 0.4 });
    const parts: THREE.Object3D[] = [
      mesh(
        smoothLathe([
          [R, -0.3],
          [R, 2.4],
          [7.6, 5.4],
          [4.6, 7.5],
          [0.01, 8.2],
        ]),
        steel,
      ),
      mesh(new THREE.TorusGeometry(R + 0.1, 0.62, 12, 72), brass, [0, 0.1, 0], [Math.PI / 2, 0, 0]),
      mesh(
        new THREE.TorusGeometry(8.2, 0.42, 10, 48, Math.PI),
        brass,
        [0, 0.1, 0],
        [0, Math.PI / 2, 0],
      ),
    ];
    for (const s of [1, -1])
      parts.push(
        mesh(
          taper(
            [
              [s * 7.6, 2.6, 0],
              [s * 11.4, 3.4, 0.2],
              [s * 13.6, 7, 0.4],
              [s * 13, 11.6, 0.6],
            ],
            1.75,
            0.12,
          ),
          horn,
        ),
        mesh(
          new THREE.TorusGeometry(1.75, 0.35, 10, 24),
          brass,
          [s * 8.7, 2.7, 0],
          [0, Math.PI / 2, 0],
        ),
      );
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      parts.push(mesh(ball(0.33, 10), steel, [Math.sin(a) * 9.3, 0.1, Math.cos(a) * 9.3]));
    }
    return hat(...parts);
  },
  headphones: () => {
    const dark = material('#1a1d27', { rough: 0.35, coat: 0.6 });
    const soft = material('#2a2e3c', { rough: 0.95, sheen: 1 });
    const glow = material('#21e6ff', { glow: 2 });
    const g = group(
      mesh(
        tube(
          Array.from({ length: 13 }, (_, i): V3 => {
            const a = Math.PI * (0.02 + (0.96 * i) / 12);
            return [Math.cos(a) * 9.7, 2.6 + Math.sin(a) * 12.4, -3.6];
          }),
          0.72,
        ),
        dark,
      ),
    );
    for (const s of [1, -1])
      g.add(
        mesh(
          new THREE.TorusGeometry(2.5, 1.05, 16, 40),
          soft,
          [s * 8.7, 0.9, -3.2],
          [0, Math.PI / 2, 0],
        ),
        mesh(
          new THREE.CylinderGeometry(3.2, 3.5, 1.5, 40),
          dark,
          [s * 10, 0.9, -3.2],
          [0, 0, Math.PI / 2],
        ),
        mesh(
          new THREE.TorusGeometry(2.6, 0.16, 10, 40),
          glow,
          [s * 10.8, 0.9, -3.2],
          [0, Math.PI / 2, 0],
        ),
      );
    g.userData.update = (t: number) => {
      glow.emissiveIntensity = 1.4 + Math.sin(t * Math.PI * 8) * 0.9;
    };
    return g;
  },
  cat: () => {
    const e = ears(
      () =>
        outline([
          [-2.6, 0],
          [-1.5, 3.4],
          [0.2, 6],
          [1.7, 3.4],
          [2.7, 0],
          [0, -0.7],
        ]),
      () =>
        outline([
          [-1.5, 0.5],
          [-0.8, 2.6],
          [0.15, 4.4],
          [1, 2.6],
          [1.6, 0.5],
          [0, 0.1],
        ]),
      '#2c2f3b',
      '#ff9db3',
      [5.4, 10.6, -1.6],
      [-0.12, 0.25, -0.34],
    );
    return wiggle(group(e, snout('#ff8aa6', true, 0.72)), e, 0.09);
  },
  dog: () => {
    const e = ears(
      () =>
        outline([
          [-1.6, 0.6],
          [1.4, 1.2],
          [3.6, -1.6],
          [3.7, -6],
          [2, -8.2],
          [0.2, -5.6],
          [-0.7, -2],
        ]),
      () =>
        outline([
          [0.4, -0.8],
          [2.3, -2.4],
          [2.6, -5.4],
          [1.8, -6.6],
          [0.9, -4.6],
        ]),
      '#a5673a',
      '#d79a76',
      [7, 11, -2.4],
      [0, 0.3, 0.12],
    );
    return wiggle(group(e, snout('#17181d', false, 1.05)), e, 0.12);
  },
  bunny: () => {
    const e = ears(
      () =>
        outline([
          [-1.6, 0],
          [-2.1, 5],
          [-1.2, 10.4],
          [0.3, 12],
          [1.7, 9.6],
          [2, 5],
          [1.5, 0],
          [0, -0.6],
        ]),
      () =>
        outline([
          [-0.8, 1.2],
          [-1.1, 5],
          [-0.6, 9],
          [0.3, 10.2],
          [0.9, 8.4],
          [1.05, 5],
          [0.8, 1.2],
        ]),
      '#fbf7f4',
      '#ffb3c4',
      [3.7, 12, -2.6],
      [-0.1, 0.1, -0.16],
    );
    const teeth = material('#ffffff', { rough: 0.2, coat: 1 });
    return wiggle(
      group(
        e,
        snout('#ff9bb0', true, 0.62),
        mesh(new THREE.BoxGeometry(0.72, 1.15, 0.3), teeth, [0.4, -4.75, 6.4]),
        mesh(new THREE.BoxGeometry(0.72, 1.15, 0.3), teeth, [-0.4, -4.75, 6.4]),
      ),
      e,
      0.12,
    );
  },
  bear: () => {
    const disc = (r: number) => () => {
      const s = new THREE.Shape();
      s.absarc(0, 1.4, r, 0, Math.PI * 2, false);
      return s;
    };
    const e = ears(
      disc(2.7),
      disc(1.55),
      '#8a5a35',
      '#e3b48c',
      [6.3, 11, -2.2],
      [-0.05, 0.2, -0.2],
    );
    return wiggle(group(e, snout('#2a1a12', false, 0.95)), e, 0.07);
  },
  reindeer: () => {
    const horn = material('#8d6038', { rough: 0.8 });
    const g = group();
    for (const s of [1, -1])
      g.add(
        mesh(
          taper(
            [
              [s * 3.4, 11.6, -2.4],
              [s * 5.4, 15, -2.4],
              [s * 6, 19, -2.2],
              [s * 9, 22.4, -2],
            ],
            0.75,
            0.3,
          ),
          horn,
        ),
        mesh(
          taper(
            [
              [s * 5.5, 15.4, -2.4],
              [s * 8.4, 16.4, -2],
              [s * 10.2, 19, -1.8],
            ],
            0.55,
            0.22,
          ),
          horn,
        ),
        mesh(
          taper(
            [
              [s * 5.9, 18.6, -2.2],
              [s * 4, 20.4, -2.2],
              [s * 3.6, 22.6, -2],
            ],
            0.45,
            0.18,
          ),
          horn,
        ),
      );
    const e = ears(
      () =>
        outline([
          [0, -1],
          [2.4, 1.4],
          [5.6, 1.6],
          [6.6, 0],
          [4.4, -1.8],
          [1.6, -2],
        ]),
      () =>
        outline([
          [1, -0.6],
          [2.7, 0.6],
          [4.9, 0.7],
          [4.2, -0.9],
          [2, -1.2],
        ]),
      '#a5713f',
      '#f0c7a0',
      [7.4, 8.6, -3],
      [0, 0.2, 0.1],
    );
    const nose = mesh(
      ball(1.35),
      material('#ff1f2f', { rough: 0.12, coat: 1, glow: 0.5 }),
      [0, -0.7, 7.9],
    );
    const all = group(g, e, nose);
    all.userData.update = (t: number) => {
      (nose.material as THREE.MeshPhysicalMaterial).emissiveIntensity =
        0.6 + Math.sin(t * Math.PI * 4) * 0.45;
    };
    return all;
  },
  unicorn: () => {
    const horn = group();
    const pearl = material('#fff1fb', { rough: 0.16, coat: 1, glow: 0.12 });
    const gold = material('#f7c95c', { metal: 1, rough: 0.2 });
    horn.add(mesh(new THREE.ConeGeometry(1.35, 9.5, 32), pearl, [0, 4.75, 0]));
    horn.add(
      mesh(
        tube(
          Array.from({ length: 60 }, (_, i): V3 => {
            const t = i / 59;
            const r = 1.38 * (1 - t) + 0.05;
            return [Math.cos(t * 26) * r, t * 9.3, Math.sin(t * 26) * r];
          }),
          0.13,
          false,
          260,
        ),
        gold,
      ),
    );
    horn.position.set(0, 9.4, 3);
    horn.rotation.x = 0.32;
    const mane = group();
    const colors = ['#ff6fb5', '#ffa94d', '#ffe066', '#69db9c', '#66c7ff', '#b38bff'];
    const rnd = seeded(6);
    for (let i = 0; i < 26; i++) {
      const f = flower(
        material(colors[i % 6]!, { rough: 0.7, sheen: 1 }),
        material('#fff6d8', { rough: 0.6 }),
        0.95 + rnd() * 0.5,
      );
      const a = -1.25 + (2.5 * i) / 25;
      f.position.set(
        Math.sin(a) * 8.4,
        9.2 + Math.cos(a) * 1.2 + rnd() * 1.1,
        -3 + Math.cos(a) * 6.2,
      );
      f.rotation.set(-0.35, a, 0, 'YXZ');
      mane.add(f);
    }
    const e = ears(
      () =>
        outline([
          [-1.7, 0],
          [-1.4, 2.6],
          [0, 4.8],
          [1.4, 2.6],
          [1.7, 0],
          [0, -0.5],
        ]),
      () =>
        outline([
          [-0.9, 0.4],
          [-0.7, 2],
          [0, 3.4],
          [0.7, 2],
          [0.9, 0.4],
        ]),
      '#ffffff',
      '#ffb8dc',
      [6, 11.2, -2.6],
      [-0.1, 0.2, -0.24],
    );
    return wiggle(group(horn, mane, e), e, 0.08);
  },
  devil: () => {
    const red = material('#c4101f', { rough: 0.25, coat: 0.9 });
    const g = group();
    for (const s of [1, -1])
      g.add(
        mesh(
          taper(
            [
              [s * 4.4, 9.8, 0],
              [s * 6, 12.4, 0.4],
              [s * 6.3, 15, 0.8],
              [s * 4.9, 17.2, 1.4],
            ],
            1.4,
            0.06,
          ),
          red,
        ),
      );
    return g;
  },
  halo: () => {
    const light = material('#ffe08a', { glow: 1.8, rough: 0.4 });
    const ring = mesh(
      new THREE.TorusGeometry(6.4, 0.52, 16, 72),
      light,
      [0, 17, -4],
      [Math.PI / 2 - 0.22, 0, 0],
    );
    const g = group(ring);
    g.userData.update = (t: number) => {
      ring.position.y = 17 + Math.sin(t * Math.PI * 2) * 0.55;
      light.emissiveIntensity = 1.5 + Math.sin(t * Math.PI * 4) * 0.4;
    };
    return g;
  },
};

/** How far a hat shades the forehead (0 for ears and horns). */
export const HAT_SHADE = new Set([
  'cap',
  'cap-red',
  'beanie',
  'cowboy',
  'fedora',
  'top-hat',
  'graduate',
  'chef',
  'santa',
  'wizard',
  'viking',
  'safa',
]);
