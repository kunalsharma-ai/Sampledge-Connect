import * as THREE from 'three';

/**
 * Small helpers the filter models are built with. Models live in the space of MediaPipe's
 * canonical face: centimetres, x to the wearer's left, y up, z towards the camera. The bridge of
 * the nose is near (0, 2.6, 5.8), the forehead's top near (0, 8.3, 4.5), the ears near x = ±7.7.
 */
export type V3 = readonly [number, number, number];
export const v = (p: V3) => new THREE.Vector3(...p);

interface Look {
  metal?: number;
  rough?: number;
  /** A clear lacquer on top. */
  coat?: number;
  glow?: number;
  opacity?: number;
  /** Soft fabric edge light. */
  sheen?: number;
  map?: THREE.Texture | null;
  flat?: boolean;
  both?: boolean;
}
export function material(color: THREE.ColorRepresentation, o: Look = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color,
    metalness: o.metal ?? 0,
    roughness: o.rough ?? 0.55,
    clearcoat: o.coat ?? 0,
    clearcoatRoughness: 0.12,
    map: o.map ?? null,
    flatShading: !!o.flat,
    side: o.both ? THREE.DoubleSide : THREE.FrontSide,
  });
  // Metal shows the room it is in, which has dark walls: brighter reflections keep gold golden.
  if ((o.metal ?? 0) > 0.6) m.envMapIntensity = 2;
  if (o.glow) {
    m.emissive = new THREE.Color(color);
    m.emissiveIntensity = o.glow;
  }
  if (o.sheen) {
    m.sheen = o.sheen;
    m.sheenRoughness = 0.5;
    m.sheenColor = new THREE.Color(color).lerp(new THREE.Color('#fff'), 0.12);
  }
  if (o.opacity !== undefined) {
    m.transparent = true;
    m.opacity = o.opacity;
    m.depthWrite = false;
  }
  return m;
}

export function mesh(
  geometry: THREE.BufferGeometry,
  mat: THREE.Material,
  at: V3 = [0, 0, 0],
  turn: V3 = [0, 0, 0],
  scale: number | V3 = 1,
) {
  const m = new THREE.Mesh(geometry, mat);
  m.position.set(...at);
  m.rotation.set(...turn);
  if (typeof scale === 'number') m.scale.setScalar(scale);
  else m.scale.set(...scale);
  return m;
}
export const group = (...children: THREE.Object3D[]) => {
  const g = new THREE.Group();
  if (children.length) g.add(...children);
  return g;
};

export const ball = (r: number, detail = 24) => new THREE.SphereGeometry(r, detail, detail * 0.75);

/** A round tube through points. */
export const tube = (points: V3[], r: number, closed = false, steps = points.length * 8) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map(v), closed, 'catmullrom', 0.5),
    steps,
    r,
    10,
    closed,
  );

/** A shape turned around the y axis: [radius, height] from bottom to top. */
export const lathe = (profile: [number, number][], segments = 64) =>
  new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );

/** The same, with the corners of the profile rounded off. */
export const smoothLathe = (profile: [number, number][], segments = 64) =>
  new THREE.LatheGeometry(
    new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(
      profile.length * 7,
    ),
    segments,
  );

/** A tapering tube: horns, antlers, hat tips. */
export function taper(points: V3[], from: number, to: number, steps = 40, sides = 14) {
  const curve = new THREE.CatmullRomCurve3(points.map(v));
  const g = new THREE.TubeGeometry(curve, steps, 1, sides, false);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const c = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, c);
    const r = from + (to - from) * (i / steps);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      p.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(k, p.x, p.y, p.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

export function extrude(shape: THREE.Shape, depth: number, bevel = 0.12, curve = 24) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: curve,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

/** A smooth closed outline through points. */
export function outline(points: [number, number][]): THREE.Shape {
  const c = new THREE.CatmullRomCurve3(
    points.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    true,
    'centripetal',
  );
  return new THREE.Shape(c.getPoints(points.length * 8).map((p) => new THREE.Vector2(p.x, p.y)));
}
export function polygon(points: [number, number][]): THREE.Shape {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}
export function heartShape(s: number): THREE.Shape {
  const h = new THREE.Shape();
  h.moveTo(0, -1.05 * s);
  h.bezierCurveTo(-0.35 * s, -0.6 * s, -1.15 * s, -0.2 * s, -1.15 * s, 0.4 * s);
  h.bezierCurveTo(-1.15 * s, 0.95 * s, -0.35 * s, 1.2 * s, 0, 0.55 * s);
  h.bezierCurveTo(0.35 * s, 1.2 * s, 1.15 * s, 0.95 * s, 1.15 * s, 0.4 * s);
  h.bezierCurveTo(1.15 * s, -0.2 * s, 0.35 * s, -0.6 * s, 0, -1.05 * s);
  return h;
}
export function starShape(r: number, inner = 0.5, points = 5): THREE.Shape {
  return polygon(
    Array.from({ length: points * 2 }, (_, i) => {
      const a = Math.PI / 2 + (i * Math.PI) / points;
      const q = i % 2 ? r * inner : r;
      return [Math.cos(a) * q, Math.sin(a) * q];
    }),
  );
}

/** A picture drawn in code, used as a texture. */
export function drawn(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The same numbers every time, so a filter looks the same on every device. */
export function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dispose(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    for (const mat of m.material ? [m.material].flat() : []) {
      for (const t of Object.values(mat)) if (t instanceof THREE.Texture) t.dispose();
      mat.dispose();
    }
    if (o instanceof THREE.InstancedMesh) o.dispose();
  });
}
