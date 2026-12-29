import * as THREE from 'three';
import type { Pack } from './pack';
import { fitPiece, type BodyMeta } from './shape';

interface PieceMeta {
  scale: ([number, number, number] | null)[] | null;
  y: [number, number];
}
/** A mesh tied to the body (scripts/avatar3d/proxies.py). */
export interface Piece {
  meta: PieceMeta;
  /** Three body vertices for each vertex, their weights, and the offset in decimetres. */
  refs: Uint16Array;
  weights: Float32Array;
  offsets: Float32Array;
  tris: Uint16Array;
  uvs: Float32Array | null;
  /** Second UVs: decimetres of cloth (prints, weave), or length and edge of short hair. */
  prints: Float32Array | null;
  /** Skin that cannot be seen under it. */
  hide: Uint16Array | null;
}

/** Files hold one component after another; meshes need them side by side. */
function weave(a: Int16Array | Uint16Array, size: number, k: number) {
  const n = a.length / size;
  const out = new Float32Array(a.length);
  for (let c = 0; c < size; c++) for (let i = 0; i < n; i++) out[i * size + c] = a[c * n + i]! * k;
  return out;
}
export function readPiece(p: Pack<PieceMeta>): Piece {
  const { refs, weights, offsets, tris, uvs, prints, hide } = p.a as Record<string, Int16Array>;
  const t = new Uint16Array(tris!.length);
  let last = 0;
  for (let i = 0; i < t.length; i++) t[i] = last = (last + tris![i]!) & 0xffff;
  return {
    meta: p.meta,
    refs: Uint16Array.from(weave(refs!, 3, 1)),
    weights: weave(weights!, 3, 1 / 512),
    offsets: weave(offsets!, 3, 0.001),
    tris: t,
    uvs: uvs ? weave(uvs, 2, 1 / 4096) : null,
    prints: prints ? weave(prints, 2, 1 / 512) : null,
    hide: (hide as unknown as Uint16Array) ?? null,
  };
}

/** One number per place: vertices along a UV seam share it. */
function welded(p: Float32Array) {
  const ids = new Map<string, number>();
  const at = new Uint32Array(p.length / 3);
  for (let i = 0; i < at.length; i++) {
    const k = `${Math.round(p[i * 3]! * 2000)},${Math.round(p[i * 3 + 1]! * 2000)},${Math.round(p[i * 3 + 2]! * 2000)}`;
    let v = ids.get(k);
    if (v === undefined) ids.set(k, (v = ids.size));
    at[i] = v;
  }
  return { at, count: ids.size };
}

/** Smooth normals, shared across UV seams (same place = same normal). */
export function smoothNormals(p: Float32Array, tris: ArrayLike<number>) {
  const { at, count } = welded(p);
  const sum = new Float32Array(count * 3);
  accumulate(p, tris, sum, at);
  const out = new Float32Array(p.length);
  for (let i = 0; i < at.length; i++)
    for (let k = 0; k < 3; k++) out[i * 3 + k] = sum[at[i]! * 3 + k]!;
  return normalise(out);
}

/** How much cloth evens out at a vertex, 0 to 1: in depth, and along the body. */
export type Drape = (v: number) => readonly [depth: number, along: number];

/** Cloth spans small hollows and bumps instead of following them. */
function drape(p: Float32Array, tris: ArrayLike<number>, by: Drape) {
  const { at, count } = welded(p);
  const amount = new Float32Array(count * 2);
  const q = new Float32Array(count * 3);
  at.forEach((w, v) => {
    by(v).forEach((x, k) => (amount[w * 2 + k] = Math.max(amount[w * 2 + k]!, x)));
    for (let k = 0; k < 3; k++) q[w * 3 + k] = p[v * 3 + k]!;
  });
  const near = new Map<number, Set<number>>();
  for (let t = 0; t < tris.length; t += 3) {
    const v = [at[tris[t]!]!, at[tris[t + 1]!]!, at[tris[t + 2]!]!];
    for (const a of v) {
      if (!amount[a * 2]) continue;
      if (!near.has(a)) near.set(a, new Set());
      for (const b of v) if (b !== a) near.get(a)!.add(b);
    }
  }
  // Hems and front edges keep their line: there it is depth only.
  const relax = (some: [number, Set<number>][]) => {
    for (const [a, others] of some)
      for (let k = amount[a * 2 + 1] ? 0 : 2; k < 3; k++) {
        let sum = 0;
        for (const b of others) sum += q[b * 3 + k]!;
        const much = amount[a * 2 + (k < 2 ? 1 : 0)]! * 0.8;
        q[a * 3 + k]! += (sum / others.size - q[a * 3 + k]!) * much;
      }
  };
  const all = [...near];
  // The mesh is very fine over the chest, so it takes many more rounds to even out there.
  const fine = all.filter(([a]) => amount[a * 2 + 1]! > 0.5);
  for (let round = 0; round < 400; round++) relax(fine);
  for (let round = 0; round < 30; round++) relax(all);
  at.forEach((w, v) => {
    if (amount[w * 2]) for (let k = 0; k < 3; k++) p[v * 3 + k] = q[w * 3 + k]!;
  });
}

export function accumulate(
  p: Float32Array,
  tris: ArrayLike<number>,
  sum: Float32Array,
  at?: ArrayLike<number>,
) {
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = [tris[t]! * 3, tris[t + 1]! * 3, tris[t + 2]! * 3];
    const ux = p[b]! - p[a]!;
    const uy = p[b + 1]! - p[a + 1]!;
    const uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!;
    const vy = p[c + 1]! - p[a + 1]!;
    const vz = p[c + 2]! - p[a + 2]!;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const v of [tris[t]!, tris[t + 1]!, tris[t + 2]!]) {
      const k = (at ? at[v]! : v) * 3;
      sum[k]! += nx;
      sum[k + 1]! += ny;
      sum[k + 2]! += nz;
    }
  }
}
export function normalise(n: Float32Array) {
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
    n[i]! /= l;
    n[i + 1]! /= l;
    n[i + 2]! /= l;
  }
  return n;
}

/** Model decimetres to scene metres, soles on the floor. */
export function toScene(p: Float32Array, floor: number) {
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    out[i] = p[i]! / 10;
    out[i + 1] = (p[i + 1]! - floor) / 10;
    out[i + 2] = p[i + 2]! / 10;
  }
  return out;
}

/** Bone weights for a tied mesh: the mix of its three body vertices, strongest four kept. */
export function pieceSkin(body: Pack<BodyMeta>, piece: Piece) {
  const ids = body.a.boneIds as Uint8Array;
  const ws = body.a.boneWeights as Uint8Array;
  const { refs, weights: w } = piece;
  const n = refs.length / 3;
  const oi = new Uint8Array(n * 4);
  const ow = new Float32Array(n * 4);
  const acc = new Float32Array(body.meta.bones.length);
  for (let v = 0; v < n; v++) {
    const seen: number[] = [];
    for (let k = 0; k < 3; k++) {
      const r = refs[v * 3 + k]! * 4;
      const f = Math.max(0, w[v * 3 + k]!);
      for (let j = 0; j < 4; j++) {
        const x = f * ws[r + j]!;
        if (!x) continue;
        const b = ids[r + j]!;
        if (!acc[b]) seen.push(b);
        acc[b]! += x;
      }
    }
    seen.sort((a, b) => acc[b]! - acc[a]!);
    let sum = 0;
    for (let j = 0; j < 4 && j < seen.length; j++) sum += acc[seen[j]!]!;
    for (let j = 0; j < 4 && j < seen.length; j++) {
      oi[v * 4 + j] = seen[j]!;
      ow[v * 4 + j] = acc[seen[j]!]! / (sum || 1);
    }
    for (const b of seen) acc[b] = 0;
  }
  return { ids: oi, weights: ow };
}

export interface Built {
  geometry: THREE.BufferGeometry;
  /** Fitted positions in decimetres (for clipping). */
  fitted: Float32Array;
}

export function buildPiece(
  body: Pack<BodyMeta>,
  piece: Piece,
  p: Float32Array,
  floor: number,
  opts: {
    units?: Float32Array[];
    keep?: (a: number, b: number, c: number) => boolean;
    /** How much the cloth evens out. */
    drape?: Drape;
  } = {},
): Built {
  const fitted = fitPiece(piece, p);
  if (opts.drape) drape(fitted, piece.tris, opts.drape);
  const g = new THREE.BufferGeometry();
  const pos = toScene(fitted, floor);
  let tris = piece.tris;
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(smoothNormals(pos, tris), 3));
  const uv = piece.uvs ?? piece.prints;
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (piece.prints) g.setAttribute('uv1', new THREE.BufferAttribute(piece.prints, 2));
  const skin = pieceSkin(body, piece);
  g.setAttribute('skinIndex', new THREE.BufferAttribute(skin.ids, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(skin.weights, 4));
  if (opts.keep) {
    const out: number[] = [];
    for (let i = 0; i < tris.length; i += 3)
      if (opts.keep(tris[i]!, tris[i + 1]!, tris[i + 2]!))
        out.push(tris[i]!, tris[i + 1]!, tris[i + 2]!);
    tris = Uint16Array.from(out);
  }
  g.setIndex(new THREE.BufferAttribute(tris, 1));
  if (opts.units) {
    g.morphAttributes.position = opts.units.map((u) => {
      const d = fitPiece(piece, u, true);
      for (let i = 0; i < d.length; i++) d[i]! /= 10;
      return new THREE.BufferAttribute(d, 3);
    });
    g.morphTargetsRelative = true;
  }
  return { geometry: g, fitted };
}

/**
 * Short hair: the skin it grows from, copied outwards. Each copy knows how far out it is
 * (`fur`: distance 0 to 1, nearness to the hairline), and the material thins it to strands.
 */
export function growFur(g: THREE.BufferGeometry, layers: number, fall: number) {
  const at = g.getAttribute('position').array as Float32Array;
  const nor = g.getAttribute('normal').array as Float32Array;
  const len = g.getAttribute('uv1').array as Float32Array;
  const n = at.length / 3;
  const out = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3 * layers);
  const fur = new Float32Array(n * 2 * layers);
  const down = new THREE.Vector3();
  for (let k = 0; k < layers; k++) {
    const s = (k + 0.4) / layers;
    for (let i = 0; i < n; i++) {
      const o = (k * n + i) * 3;
      down.fromArray(nor, i * 3);
      down.y -= fall * s * 2;
      down.normalize().multiplyScalar((len[i * 2]! / 10) * s * (0.35 + 0.65 * len[i * 2 + 1]!));
      pos[o] = at[i * 3]! + down.x;
      pos[o + 1] = at[i * 3 + 1]! + down.y;
      pos[o + 2] = at[i * 3 + 2]! + down.z;
      fur[(k * n + i) * 2] = s;
      fur[(k * n + i) * 2 + 1] = len[i * 2 + 1]!;
    }
  }
  const many = <T extends Float32Array | Uint8Array>(a: T, make: (n: number) => T) => {
    const b = make(a.length * layers);
    for (let k = 0; k < layers; k++) b.set(a, k * a.length);
    return b;
  };
  const f32 = (x: ArrayLike<number>) => many(x as Float32Array, (m) => new Float32Array(m));
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(f32(nor), 3));
  out.setAttribute('uv', new THREE.BufferAttribute(f32(g.getAttribute('uv').array), 2));
  out.setAttribute('fur', new THREE.BufferAttribute(fur, 2));
  const ids = g.getAttribute('skinIndex').array as Uint8Array;
  out.setAttribute(
    'skinIndex',
    new THREE.BufferAttribute(
      many(ids, (m) => new Uint8Array(m)),
      4,
    ),
  );
  out.setAttribute(
    'skinWeight',
    new THREE.BufferAttribute(f32(g.getAttribute('skinWeight').array), 4),
  );
  const t = g.index!.array;
  const index = new Uint32Array(t.length * layers);
  for (let k = 0; k < layers; k++)
    for (let i = 0; i < t.length; i++) index[k * t.length + i] = t[i]! + k * n;
  out.setIndex(new THREE.BufferAttribute(index, 1));
  const units = g.morphAttributes.position;
  if (units) {
    out.morphAttributes.position = units.map((u) => new THREE.BufferAttribute(f32(u.array), 3));
    out.morphTargetsRelative = true;
  }
  g.dispose();
  return out;
}
