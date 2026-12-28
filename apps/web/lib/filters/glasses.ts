import * as THREE from 'three';
import {
  drawn,
  extrude,
  group,
  heartShape,
  material,
  mesh,
  outline,
  polygon,
  starShape,
  tube,
  type V3,
} from './kit';

type Side = 1 | -1;
interface Style {
  /** The lens for the right side (+x), around its own centre. */
  lens: () => THREE.Shape;
  /** Rim width; 0 for no rim. */
  rim: number;
  depth: number;
  frame: () => THREE.Material;
  glass: () => THREE.Material;
  bridge?: 'bar' | 'double' | 'none';
  at?: V3;
}

const tinted = (top: string, bottom: string, topA: number, bottomA: number) => {
  const map = drawn(8, 128, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h);
    l.addColorStop(0, top);
    l.addColorStop(1, bottom);
    g.fillStyle = l;
    g.fillRect(0, 0, w, h);
  });
  const alphaMap = drawn(8, 128, (g, w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h);
    const c = (a: number) => `rgb(${a * 255},${a * 255},${a * 255})`;
    l.addColorStop(0, c(topA));
    l.addColorStop(1, c(bottomA));
    g.fillStyle = l;
    g.fillRect(0, 0, w, h);
  });
  alphaMap.colorSpace = THREE.NoColorSpace;
  const m = material('#fff', { rough: 0.04, metal: 0.25, coat: 1, map, both: true });
  m.alphaMap = alphaMap;
  m.transparent = true;
  m.depthWrite = false;
  m.envMapIntensity = 1.3;
  return m;
};
/** Clear glass: nearly nothing but its reflections. */
const clear = () => {
  const m = material('#dfe9f5', { rough: 0.02, coat: 1, opacity: 0.1, both: true });
  m.envMapIntensity = 2;
  return m;
};

/** Texture coordinates over the whole shape, so gradients run from its top to its bottom. */
function spread(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const p = g.attributes.position!;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) - b.min.x) / (b.max.x - b.min.x);
    uv[i * 2 + 1] = (p.getY(i) - b.min.y) / (b.max.y - b.min.y);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

const scaled = (s: THREE.Shape, by: number, side: Side) => {
  const box = new THREE.Box2().setFromPoints(s.getPoints(12));
  const c = box.getCenter(new THREE.Vector2());
  const size = box.getSize(new THREE.Vector2());
  const kx = (size.x / 2 + by) / (size.x / 2);
  const ky = (size.y / 2 + by) / (size.y / 2);
  const pts = s
    .getPoints(20)
    .map((p) => new THREE.Vector2(side * (c.x + (p.x - c.x) * kx), c.y + (p.y - c.y) * ky));
  return side === 1 ? pts : pts.reverse();
};

const CENTRE: V3 = [3.35, 2.25, 5.35];

function pair(style: Style): THREE.Group {
  const frame = style.frame();
  const glass = style.glass();
  const [cx, cy, cz] = style.at ?? CENTRE;
  const g = group();
  for (const side of [1, -1] as const) {
    const one = group();
    one.position.set(side * cx, cy, cz);
    // Glasses wrap a little around the face.
    one.rotation.y = side * 0.13;
    const shape = style.lens();
    const lens = spread(new THREE.ShapeGeometry(new THREE.Shape(scaled(shape, 0.02, side)), 20));
    const pane = mesh(lens, glass);
    pane.renderOrder = 2;
    one.add(pane);
    if (style.rim) {
      const rim = new THREE.Shape(scaled(shape, style.rim, side));
      rim.holes.push(new THREE.Path(scaled(shape, 0, side).reverse()));
      one.add(mesh(extrude(rim, style.depth, Math.min(0.09, style.rim * 0.4)), frame));
    }
    g.add(one);
    const box = new THREE.Box2().setFromPoints(shape.getPoints());
    const outer = side * (cx + box.max.x + style.rim * 0.6);
    const high = cy + box.max.y * 0.55;
    const thick = Math.max(0.13, style.rim * 0.55);
    g.add(
      mesh(
        tube(
          [
            [outer - side * 0.1, high, cz - side * side * 0.35],
            [side * 7.35, high, 3.2],
            [side * 7.95, high - 0.1, -1],
            [side * 7.9, high - 0.6, -4.5],
            [side * 7.7, high - 2.4, -6.3],
          ],
          thick,
        ),
        frame,
      ),
    );
  }
  const box = new THREE.Box2().setFromPoints(style.lens().getPoints());
  const inner = cx + box.min.x;
  const r = Math.max(0.12, style.rim * 0.5);
  if (style.bridge !== 'none') {
    const arch = (y: number, up: number) =>
      mesh(
        tube(
          [
            [-inner, cy + y, cz + 0.08],
            [0, cy + y + up, cz + 0.75],
            [inner, cy + y, cz + 0.08],
          ],
          r,
        ),
        frame,
      );
    g.add(arch(0.55, 0.35));
    if (style.bridge === 'double') g.add(arch(1.45, 0.25));
  }
  return g;
}

const gold = () => material('#e7b84a', { metal: 1, rough: 0.2 });
const lacquer = (c: string) => () => material(c, { rough: 0.22, coat: 1 });

const aviator = () =>
  outline([
    [-2.35, 1.25],
    [0, 1.75],
    [2.5, 1.35],
    [2.75, -0.1],
    [1.6, -2],
    [-0.1, -2.35],
    [-1.7, -1.3],
    [-2.45, 0.2],
  ]);
const wayfarer = () =>
  outline([
    [-2.35, 1.35],
    [0, 1.6],
    [2.75, 1.75],
    [2.7, 0.5],
    [2.1, -1.35],
    [0.2, -1.8],
    [-1.7, -1.4],
    [-2.3, 0],
  ]);
const round = (r: number) => () => {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, 0, Math.PI * 2, false);
  return s;
};
const cat = () =>
  outline([
    [-2.3, 0.95],
    [0.2, 1.2],
    [2.6, 2],
    [3.35, 2.2],
    [2.75, 0.3],
    [1.5, -1.4],
    [-0.4, -1.65],
    [-2, -0.9],
  ]);

const tortoise = () =>
  drawn(256, 256, (g, w, h) => {
    g.fillStyle = '#8a4a1c';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      g.fillStyle = i % 3 ? 'rgba(40,18,6,.55)' : 'rgba(226,150,66,.5)';
      g.beginPath();
      g.ellipse(
        (i * 83) % w,
        (i * 47) % h,
        10 + ((i * 7) % 22),
        6 + ((i * 5) % 14),
        i,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
  });

/** Wide wrap-around glasses in one piece. */
function shield(
  color: string,
  o: {
    h: number;
    edge: () => THREE.Material;
    opacity: number;
    map?: THREE.Texture;
    strap?: string;
  },
) {
  const arc = 2.05;
  const geo = new THREE.CylinderGeometry(8.1, 7.8, o.h, 48, 1, true, -arc / 2, arc);
  const m = material(color, { metal: 0.55, rough: 0.06, coat: 1, map: o.map, both: true });
  m.transparent = true;
  m.opacity = o.opacity;
  m.envMapIntensity = 1.6;
  const g = group(mesh(geo, m, [0, 2.3, -1.6]));
  const edge = o.edge();
  for (const y of [o.h / 2, -o.h / 2])
    g.add(
      mesh(
        tube(
          Array.from({ length: 17 }, (_, i): V3 => {
            const a = -arc / 2 + (arc * i) / 16;
            // A dip for the nose at the lower edge.
            const dip = y < 0 ? Math.max(0, 1 - Math.abs(a) / 0.24) * 0.7 : 0;
            return [Math.sin(a) * 8.05, 2.3 + y + dip, -1.6 + Math.cos(a) * 8.05];
          }),
          o.strap ? 0.42 : 0.16,
        ),
        edge,
      ),
    );
  for (const s of [1, -1])
    g.add(
      mesh(
        new THREE.BoxGeometry(0.35, o.strap ? 2.4 : o.h * 0.8, 9),
        o.strap ? material(o.strap, { rough: 0.9, sheen: 1 }) : edge,
        [s * 7.55, 2.3, -1.6],
        [0, s * 0.1, 0],
      ),
    );
  return g;
}

export const GLASSES: Record<string, () => THREE.Group> = {
  aviator: () =>
    pair({
      lens: aviator,
      rim: 0.17,
      depth: 0.12,
      frame: gold,
      glass: () => tinted('#1c2419', '#4f5a33', 0.93, 0.62),
      bridge: 'double',
    }),
  'classic-shades': () =>
    pair({
      lens: wayfarer,
      rim: 0.46,
      depth: 0.4,
      frame: lacquer('#0c0d11'),
      glass: () => tinted('#07080c', '#1d2230', 0.95, 0.84),
    }),
  reading: () =>
    pair({ lens: wayfarer, rim: 0.32, depth: 0.32, frame: lacquer('#15181f'), glass: clear }),
  'round-gold': () =>
    pair({ lens: round(2.25), rim: 0.15, depth: 0.12, frame: gold, glass: clear }),
  tortoise: () =>
    pair({
      lens: round(2.2),
      rim: 0.42,
      depth: 0.36,
      frame: () => {
        const map = tortoise();
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.repeat.set(0.22, 0.22);
        return material('#fff', { rough: 0.2, coat: 1, map });
      },
      glass: clear,
    }),
  'cat-eye': () =>
    pair({
      lens: cat,
      rim: 0.42,
      depth: 0.34,
      frame: lacquer('#c4123f'),
      glass: () => tinted('#2c0712', '#8d3050', 0.85, 0.5),
    }),
  'rose-tint': () =>
    pair({
      lens: () =>
        polygon(
          Array.from({ length: 8 }, (_, i) => {
            const a = Math.PI / 8 + (i * Math.PI) / 4;
            return [Math.cos(a) * 2.6, Math.sin(a) * 2.2];
          }),
        ),
      rim: 0.12,
      depth: 0.1,
      frame: () => material('#f0b9a4', { metal: 1, rough: 0.2 }),
      glass: () => tinted('#ff5f9e', '#ffc27a', 0.62, 0.4),
    }),
  hearts: () =>
    pair({
      lens: () => heartShape(2.15),
      rim: 0.42,
      depth: 0.38,
      frame: lacquer('#ff1f4f'),
      glass: () => tinted('#8a0022', '#ff4d78', 0.88, 0.66),
    }),
  stars: () =>
    pair({
      lens: () => starShape(2.85, 0.56),
      rim: 0.4,
      depth: 0.36,
      frame: gold,
      glass: () => tinted('#4a1d8f', '#ff5fb8', 0.88, 0.66),
    }),
  pixel: () => {
    const black = material('#050507', { rough: 0.35, coat: 0.6 });
    const white = material('#f5f7ff', { rough: 0.3, glow: 0.25 });
    const g = group();
    const u = 0.62;
    const px = (x: number, y: number, m: THREE.Material, z = 0) =>
      g.add(mesh(new THREE.BoxGeometry(u, u, 0.45), m, [x * u, 3.5 - y * u, 5.95 + z]));
    for (let x = -12; x <= 12; x++) px(x, 0, black);
    for (const s of [1, -1])
      for (let y = 1; y <= 4; y++)
        for (let x = 1 + (y > 1 ? y - 1 : 0); x <= 10 - (y > 1 ? y - 1 : 0); x++)
          px(s * x, y, black);
    for (const x of [-9, 3])
      for (const [a, b] of [
        [0, 1],
        [1, 1],
        [1, 2],
        [2, 2],
        [3, 1],
        [2, 3],
      ] as const)
        px(x + a, b, white, 0.06);
    for (const s of [1, -1])
      g.add(mesh(new THREE.BoxGeometry(0.4, u, 9), black, [s * 7.6, 3.5, 1.6]));
    return g;
  },
  neon: () => {
    const g = pair({
      lens: wayfarer,
      rim: 0.24,
      depth: 0.24,
      frame: () => material('#19f0ff', { glow: 2.2, rough: 0.4 }),
      glass: () => tinted('#14003a', '#5a00a8', 0.72, 0.5),
    });
    const m = (g.children[0]!.children[1] as THREE.Mesh).material as THREE.MeshPhysicalMaterial;
    g.userData.update = (t: number) => {
      const c = new THREE.Color().setHSL(t % 1, 1, 0.55);
      m.color.copy(c);
      m.emissive.copy(c);
    };
    return g;
  },
  visor: () => {
    const map = drawn(512, 64, (g, w, h) => {
      const l = g.createLinearGradient(0, 0, w, 0);
      for (const [at, c] of [
        [0, '#00e5ff'],
        [0.35, '#5b5bff'],
        [0.65, '#ff2fd0'],
        [1, '#ffb800'],
      ] as const)
        l.addColorStop(at, c);
      g.fillStyle = l;
      g.fillRect(0, 0, w, h);
    });
    const line = material('#7df9ff', { glow: 2.5 });
    const g = shield('#ffffff', {
      h: 3.2,
      edge: () => material('#e8edf7', { metal: 1, rough: 0.18 }),
      opacity: 0.8,
      map,
    });
    const scan = mesh(new THREE.BoxGeometry(0.22, 2.7, 0.1), line, [0, 2.3, 6.7]);
    g.add(scan);
    g.userData.update = (t: number) => {
      const a = Math.sin(t * Math.PI * 2) * 0.72;
      scan.position.set(Math.sin(a) * 8.15, 2.3, -1.6 + Math.cos(a) * 8.15);
      scan.rotation.y = a;
    };
    return g;
  },
  ski: () => {
    const map = drawn(512, 128, (g, w, h) => {
      const l = g.createLinearGradient(0, 0, w, h);
      for (const [at, c] of [
        [0, '#ff7a18'],
        [0.4, '#ff2f7e'],
        [0.7, '#7a3cff'],
        [1, '#18b4ff'],
      ] as const)
        l.addColorStop(at, c);
      g.fillStyle = l;
      g.fillRect(0, 0, w, h);
    });
    return shield('#ffffff', {
      h: 5,
      edge: () => material('#f4f6fb', { rough: 0.5, coat: 0.5 }),
      opacity: 0.93,
      map,
      strap: '#20242f',
    });
  },
};
