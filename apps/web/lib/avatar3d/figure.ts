import * as THREE from 'three';
import type { Avatar3dSpec, WearSlot, Worn } from '@sampledge/contracts';
import { assetUrl, PackLoader, type Pack } from './pack';
import { Rig } from './rig';
import { faceUnits, fitPiece, shapeBody, type BodyMeta } from './shape';
import { accumulate, buildPiece, growFur, normalise, readPiece, toScene, type Piece } from './mesh';
import { layer, pieceMaterial, Textures, type PieceLook } from './materials';
import { paintSkin, type SkinInfo } from './skin';
import { eyeTexture } from './eye';
import { FACE_UNITS, type FaceWeights } from './face';

/** Where the shapes, clothes, textures and places are served from. */
export const ASSET_BASE = '/avatar3d';

export interface CatalogPiece extends PieceLook {
  file: string;
  /** Lower edge on the base body (decimetres): what it covers below the waist. */
  hem?: number;
  /** Skirts: their waist height. Tops are tucked in there instead of hanging over. */
  tuck?: number;
  /** Close-fitting: boots go over it, not under. */
  slim?: boolean;
  /** Worn over other clothes: what it covers of them is left out. */
  layer?: boolean;
  /** Buttoned up to the neck: nothing of the collar below shows. */
  closed?: boolean;
  /** Short hair: copies of the skin it grows from, and how far it droops. */
  layers?: number;
  fall?: number;
  /** Hides hair above this height on the base body, or all of it. */
  hair?: 'all' | number;
  sole?: number;
  /** Its other parts (lenses, buttons, borders) and the colour each takes. */
  with?: { id: string; color: 'main' | 'second' | string }[];
}
export interface Catalog {
  pieces: Record<string, CatalogPiece>;
  skins: Record<string, SkinInfo>;
}

export class Assets {
  readonly packs: PackLoader;
  readonly textures: Textures;
  private cat: Promise<Catalog> | null = null;
  private pieces = new Map<string, Promise<Piece>>();
  constructor(
    readonly base: string,
    anisotropy = 4,
  ) {
    this.packs = new PackLoader(base);
    this.textures = new Textures(`${base}/t`, anisotropy);
  }
  piece(file: string) {
    let p = this.pieces.get(file);
    if (!p) {
      p = this.packs.get<Piece['meta']>(`p/${file}.bin`).then(readPiece);
      p.catch(() => this.pieces.delete(file));
      this.pieces.set(file, p);
    }
    return p;
  }
  catalog() {
    this.cat ??= fetch(assetUrl(`${this.base}/catalog.json`)).then((r) => {
      if (!r.ok) throw new Error('Could not load the 3D wardrobe');
      return r.json() as Promise<Catalog>;
    });
    this.cat.catch(() => (this.cat = null));
    return this.cat;
  }
}

const TRUNK = new Set<WearSlot>(['top', 'bottom', 'dress', 'outer']);
const LIFT: Record<WearSlot, number> = {
  bottom: 0.003, top: 0.003, dress: 0.012, outer: 0.034, shoes: 0.003,
  head: 0.01, eyes: 0.008, ears: 0.004, neck: 0.03, wrist: 0.004, back: 0.036,
}; // prettier-ignore
interface Wear {
  slot: WearSlot;
  id: string;
  color: string | null;
  second: string | null;
  print: string | null;
}
/** What someone wears, bottom layer first, with every part of each piece. */
function wearing(s: Avatar3dSpec, cat: Catalog): Wear[] {
  const o = s.outfit;
  const order: WearSlot[] = [
    ...(o.dress ? (['dress'] as const) : (['bottom', 'top'] as const)),
    'outer', 'shoes', 'head', 'eyes', 'ears', 'neck', 'wrist', 'back',
  ]; // prettier-ignore
  return order.flatMap((slot) => {
    const x: Worn | null = o[slot];
    const c = x && cat.pieces[x.id];
    if (!x || !c) return [];
    // A print needs something to be printed on.
    const color = x.color ?? (x.print ? '#F4F1EA' : null);
    const main: Wear = { slot, id: x.id, color, second: x.color2, print: x.print };
    const parts = (c.with ?? []).map((w): Wear => {
      const own = w.color === 'main';
      const tint = own ? color : w.color === 'second' ? (x.color2 ?? color) : w.color;
      return { slot, id: w.id, color: tint, second: x.color2, print: own ? x.print : null };
    });
    return [main, ...parts];
  });
}

/** One person: skinned meshes on one skeleton, ready to pose. */
export class Figure {
  readonly group = new THREE.Group();
  private faces: THREE.SkinnedMesh[] = [];
  private eyes: THREE.Object3D[] = [];
  /** Top of the hair or hat, standing straight (metres). */
  crown = 0;
  private constructor(
    readonly rig: Rig,
    readonly spec: Avatar3dSpec,
  ) {
    this.group.add(rig.root);
  }

  static async build(assets: Assets, spec: Avatar3dSpec): Promise<Figure> {
    const [body, cat] = await Promise.all([
      assets.packs.get<BodyMeta>('body.bin'),
      assets.catalog(),
    ]);
    const wear = wearing(spec, cat);
    const [p, units] = await Promise.all([
      shapeBody(assets.packs, body, spec.body),
      faceUnits(assets.packs, spec.body, FACE_UNITS as unknown as string[], body.meta.verts),
    ]);

    // Soles on the floor.
    let floor = Infinity;
    let top = -Infinity;
    for (let i = 0; i < body.meta.bodyVerts; i++) {
      floor = Math.min(floor, p[i * 3 + 1]!);
      top = Math.max(top, p[i * 3 + 1]!);
    }
    const foot = floor;
    for (const w of wear) floor = Math.min(floor, foot - (cat.pieces[w.id]!.sole ?? 0));

    const rig = new Rig(body, p, floor, (top - floor) / 10);
    const fig = new Figure(rig, spec);

    // ---- clothes
    const pieces = await Promise.all(wear.map((w) => assets.piece(cat.pieces[w.id]!.file)));
    const hide = new Uint8Array(body.meta.bodyVerts);
    const under = new Uint8Array(body.meta.bodyVerts);
    const at = body.a.positions as Int16Array;
    const throat = Array.from(hide.keys()).filter(
      (v) => at[v * 3 + 1]! > 5200 && at[v * 3 + 1]! < 6700 && Math.abs(at[v * 3]!) < 1500,
    );
    let hatLine = 99;
    wear.forEach((w, i) => {
      const c = cat.pieces[w.id]!;
      for (const v of pieces[i]!.hide ?? []) {
        hide[v] = 1;
        if (w.slot === 'outer' && c.layer) under[v] = 1;
      }
      if (c.closed) for (const v of throat) under[v] = 1;
      if (c.hair === 'all') hatLine = -99;
      else if (c.hair !== undefined) hatLine = Math.min(hatLine, c.hair);
    });
    const over = wear.findIndex((w) => w.id === spec.outfit.top?.id);
    const waist = wear.map((w) => cat.pieces[w.id]!.tuck).find((y) => y !== undefined);
    const shirt = over >= 0 ? cat.pieces[wear[over]!.id]! : null;
    const tucked = waist !== undefined && !!shirt && (shirt.hem ?? 0) > waist - 2.35;
    const hems = shirt && !tucked ? hemLine(pieces[over]!, body) : null;
    const main = (slot: WearSlot) => wear.findIndex((w) => w.slot === slot);
    const lower = Math.max(main('dress'), main('bottom'));
    const slim = lower >= 0 && !!cat.pieces[wear[lower]!.id]!.slim;
    const ankle = lower >= 0 ? pieces[lower]!.meta.y[0] : 9;
    const boot = main('shoes');
    const inBoot = new Set(slim && boot >= 0 ? (pieces[boot]!.hide ?? []) : []);
    const near = body.a.near!;
    const spans = clothSpans(body);
    // Metres each layer is drawn in front of the one it covers.
    const nearer = (w: Wear, i: number) =>
      (w.slot === (tucked ? 'bottom' : 'top') ? 0.02 : LIFT[w.slot]) + 0.005 * (i - main(w.slot));
    const layered = wear.some((w) => w.slot === 'outer' && cat.pieces[w.id]!.layer);
    const jobs = wear.map(async (w, i) => {
      const c = cat.pieces[w.id]!;
      let piece = pieces[i]!;
      const tests: ((v: number) => boolean)[] = [];
      if (w.slot === 'top' && tucked) {
        const base = basePlaces(piece, body);
        piece = tuckIn(piece, base, (i) =>
          Math.abs(base[i]!) > 2.1
            ? 1
            : THREE.MathUtils.smoothstep(base[i + 1]!, waist! - 0.05, waist! + 0.6),
        );
        tests.push((v) => base[v * 3 + 1]! < waist! - 0.3 && Math.abs(base[v * 3]!) < 2.1);
      }
      if (layered && (w.slot === 'top' || w.slot === 'dress')) {
        // Under a jacket everything but the collar lies flat.
        const base = basePlaces(piece, body);
        piece = tuckIn(piece, base, (i) => {
          const y = base[i + 1]!;
          const collar = Math.abs(base[i]!) < 1.4 ? THREE.MathUtils.smoothstep(y, 5.3, 5.7) : 0;
          return Math.max(collar, 1 - THREE.MathUtils.smoothstep(y, 1.7, 2.3));
        });
      }
      if (w.slot === 'bottom' && hems) {
        // The top hangs over the waistband: what it covers is left out, and the last bit under
        // the hem lies close to the skin, so nothing pokes through.
        const base = basePlaces(piece, body);
        piece = tuckIn(piece, base, (i) => 1 - overlap(hems, base, i) * 1.25);
        tests.push((v) => covers(hems, base, v, 0.45));
      }
      if (w.slot === 'shoes' && !slim) {
        // Boots disappear into trousers and long skirts.
        const base = basePlaces(piece, body);
        tests.push((v) => base[v * 3 + 1]! > ankle + 0.25);
      }
      if (w.slot === 'bottom' && inBoot.size)
        tests.push((v) => [0, 1, 2].every((k) => inBoot.has(near[piece.refs[v * 3 + k]!]!)));
      if (w.slot === 'top' || w.slot === 'bottom' || w.slot === 'dress')
        tests.push((v) => [0, 1, 2].every((k) => under[near[piece.refs[v * 3 + k]!]!]));
      const keep = tests.length
        ? (a: number, b: number, d: number) => !tests.some((t) => t(a) && t(b) && t(d))
        : undefined;
      const drape = TRUNK.has(w.slot) ? spans(piece) : undefined;
      const { geometry, fitted } = buildPiece(body, piece, p, floor, { keep, drape });
      const dyed = !!w.color && !!c.dye;
      const [map, normal, print] = await Promise.all([
        dyed ? assets.textures.get(c.dye!) : c.map ? assets.textures.get(c.map) : null,
        c.normal ? assets.textures.get(c.normal, false) : null,
        dyed && w.print ? assets.textures.get(`print-${w.print}`, false) : null,
      ]);
      const color = dyed || !c.map ? w.color : null;
      if (i === lower) rig.clear = widest(fitted);
      const mesh = fig.add(
        geometry,
        layer(pieceMaterial(c, { map, normal, print }, color, w.second), nearer(w, i)),
      );
      mesh.name = w.id;
    });
    await Promise.all(jobs);

    // ---- body, in two parts: only the head carries the expressions
    const n = body.meta.bodyVerts;
    const sum = new Float32Array(n * 3);
    const map = body.a.map as Uint16Array;
    const tris = body.a.tris as Uint16Array;
    const src = new Uint16Array(tris.length);
    for (let i = 0; i < tris.length; i++) src[i] = map[tris[i]!]!;
    accumulate(p, src, sum);
    normalise(sum);
    const regions = body.a.regions as Uint8Array;
    const mat = await paintSkin(assets, cat, spec);
    const part = (head: boolean) => {
      const to = new Int32Array(map.length).fill(-1);
      const idx: number[] = [];
      const vs: number[] = [];
      for (let t = 0; t < tris.length; t += 3) {
        const v = [src[t]!, src[t + 1]!, src[t + 2]!];
        if (v.some((x) => regions[x]! <= 1) !== head) continue;
        if (v.every((x) => hide[x])) continue;
        for (let k = 0; k < 3; k++) {
          const r = tris[t + k]!;
          if (to[r]! < 0) {
            to[r] = vs.length;
            vs.push(r);
          }
          idx.push(to[r]!);
        }
      }
      const g = new THREE.BufferGeometry();
      const take = (
        from: ArrayLike<number>,
        size: number,
        out: Float32Array | Uint8Array,
        viaMap = true,
      ) => {
        vs.forEach((r, i) => {
          const s0 = (viaMap ? map[r]! : r) * size;
          for (let k = 0; k < size; k++) out[i * size + k] = from[s0 + k]!;
        });
        return out;
      };
      g.setAttribute(
        'position',
        new THREE.BufferAttribute(
          toScene(take(p, 3, new Float32Array(vs.length * 3)) as Float32Array, floor),
          3,
        ),
      );
      g.setAttribute(
        'normal',
        new THREE.BufferAttribute(take(sum, 3, new Float32Array(vs.length * 3)), 3),
      );
      g.setAttribute(
        'uv',
        new THREE.BufferAttribute(take(body.a.uvs!, 2, new Float32Array(vs.length * 2), false), 2),
      );
      g.setAttribute(
        'skinIndex',
        new THREE.BufferAttribute(take(body.a.boneIds!, 4, new Uint8Array(vs.length * 4)), 4),
      );
      g.setAttribute(
        'skinWeight',
        new THREE.BufferAttribute(
          take(body.a.boneWeights!, 4, new Uint8Array(vs.length * 4)),
          4,
          true,
        ),
      );
      g.setIndex(idx);
      if (head) {
        g.morphAttributes.position = units.map((u) => {
          const d = take(u, 3, new Float32Array(vs.length * 3));
          for (let i = 0; i < d.length; i++) d[i]! /= 10;
          return new THREE.BufferAttribute(d, 3);
        });
        g.morphTargetsRelative = true;
      }
      return g;
    };
    fig.faces.push(fig.add(part(true), mat));
    fig.add(part(false), mat);

    // ---- face pieces
    const face = async (id: string, color: string | null) => {
      const c = cat.pieces[id];
      if (!c) return;
      const { geometry } = buildPiece(body, await assets.piece(c.file), p, floor, { units });
      const tex = color && c.dye ? c.dye : c.map;
      const map = tex ? await assets.textures.get(tex, c.kind !== 'fur') : null;
      const m = pieceMaterial(c, { map, normal: null }, color);
      const g = c.kind === 'fur' ? growFur(geometry, c.layers!, c.fall!) : geometry;
      fig.faces.push(fig.add(g, m));
    };
    const f = spec.face;
    const hair = async () => {
      const c = cat.pieces[`hair-${spec.hair.id}`];
      if (!c || hatLine < 0) return;
      const piece = await assets.piece(c.file);
      const base = hatLine < 90 ? baseHeights(piece, body) : null;
      const built = buildPiece(body, piece, p, floor, {
        keep: base ? (a, b, d) => Math.max(base[a]!, base[b]!, base[d]!) < hatLine : undefined,
      });
      const fur = c.kind === 'fur';
      const geometry = fur ? growFur(built.geometry, c.layers!, c.fall!) : built.geometry;
      const tex = c.dye ?? c.map;
      const [map2, normal] = await Promise.all([
        tex ? assets.textures.get(tex, !fur) : null,
        c.normal ? assets.textures.get(c.normal, false) : null,
      ]);
      const m = pieceMaterial(c, { map: map2, normal }, spec.hair.color);
      if (spec.hair.tips) ombre(m, geometry, spec.hair.tips, c.avg);
      fig.add(geometry, m);
      if (fur) return;
      // Second pass: the soft ends of the strands, blended over the cut-out ones.
      const soft = m.clone();
      soft.onBeforeCompile = () => {};
      soft.customProgramCacheKey = () => 'soft-hair';
      soft.alphaToCoverage = false;
      soft.alphaTest = 0;
      soft.transparent = true;
      soft.depthWrite = false;
      fig.add(geometry, soft).userData.soft = true;
    };
    await Promise.all([
      hair(),
      face(`brows-${f.brows}`, f.browColor ?? spec.hair.color),
      face(`lashes-${f.lashes}`, null),
      face('teeth', null),
      face('tongue', null),
      f.beard !== 'none' ? face(`beard-${f.beard}`, f.beardColor ?? spec.hair.color) : null,
      fig.addEyes(assets, body, p, floor, spec),
    ]);
    fig.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = !o.userData.soft;
        o.receiveShadow = true;
        o.frustumCulled = false;
        o.geometry.computeBoundingBox();
        if (o instanceof THREE.SkinnedMesh) fig.crown = Math.max(fig.crown, highest(o.geometry));
      }
    });
    return fig;
  }

  private add(g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.SkinnedMesh(g, m);
    this.group.add(mesh);
    mesh.bind(this.rig.skeleton, new THREE.Matrix4());
    return mesh;
  }

  /** Each eyeball turns on its own centre, inside the head. */
  private async addEyes(
    assets: Assets,
    body: Pack<BodyMeta>,
    p: Float32Array,
    floor: number,
    s: Avatar3dSpec,
  ) {
    // prettier-ignore
    const piece = await assets.piece('eyes');
    const { geometry, fitted } = buildPiece(body, piece, p, floor);
    const m = new THREE.MeshPhysicalMaterial({
      map: eyeTexture(s.face.eyes), roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.02,
    }); // prettier-ignore
    const head = this.rig.bone('head');
    const idx = Array.from(geometry.index!.array);
    for (const side of [1, -1]) {
      const g = geometry.clone();
      g.deleteAttribute('skinIndex');
      g.deleteAttribute('skinWeight');
      const mine = idx.filter((_, i) => {
        const t = i - (i % 3);
        return Math.sign(fitted[idx[t]! * 3]!) === side;
      });
      g.setIndex(mine);
      const c = new THREE.Vector3();
      const pos = g.getAttribute('position');
      const lo = new THREE.Vector3(9, 9, 9);
      const hi = new THREE.Vector3(-9, -9, -9);
      for (const i of mine) {
        c.fromBufferAttribute(pos, i);
        lo.min(c);
        hi.max(c);
      }
      // The domes are the front half: they turn about the middle of their back edge.
      c.copy(lo).add(hi).multiplyScalar(0.5).setZ(lo.z);
      g.translate(-c.x, -c.y, -c.z);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.copy(c).sub(this.rig.p('head'));
      head.add(mesh);
      this.eyes.push(mesh);
    }
  }

  /** Where the eyes are, seen from the head bone. */
  eyeSpots() {
    return this.eyes.map((e) => e.position);
  }
  setFace(w: FaceWeights) {
    for (const m of this.faces) {
      const inf = m.morphTargetInfluences;
      if (inf) FACE_UNITS.forEach((u, i) => (inf[i] = w[u] ?? 0));
    }
  }
  /** Looks right (x) and up (y), in degrees. */
  look(x: number, y: number) {
    for (const e of this.eyes)
      e.rotation.set(THREE.MathUtils.degToRad(-y), THREE.MathUtils.degToRad(x), 0, 'YXZ');
  }
  dispose() {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      const m = o.material as THREE.MeshPhysicalMaterial;
      if (m.map?.userData.own) m.map.dispose();
      m.dispose();
    });
    this.rig.skeleton.dispose();
    this.group.removeFromParent();
  }
}

/** Bounding boxes count the furthest every expression could move, so this looks for itself. */
function highest(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position');
  let y = 0;
  for (let i = 0; i < p.count; i++) y = Math.max(y, p.getY(i));
  return y;
}

/** Where cloth hangs straight over the body instead of following it, 0 to 1. */
function clothSpans(body: Pack<BodyMeta>) {
  const p = body.a.positions as Int16Array;
  const chest = [0, 0, 0];
  for (const v of body.a.flat!)
    for (let k = 0; k < 3; k++) chest[k]! += Math.abs(p[v * 3 + k]! / 1000) / body.a.flat!.length;
  const { smoothstep } = THREE.MathUtils;
  return (piece: Piece) => {
    const q = basePlaces(piece, body);
    return (v: number) => {
      const [x, y, z] = [Math.abs(q[v * 3]!), q[v * 3 + 1]!, q[v * 3 + 2]!];
      const d = Math.hypot(x - chest[0]!, y - chest[1]!, z - chest[2]!);
      const seat =
        smoothstep(y, -0.5, 0.1) * (1 - smoothstep(y, 1.3, 1.9)) * (1 - smoothstep(x, 0.7, 1.2));
      const over = 1 - smoothstep(d, 0.4, 0.85);
      // Sideways too over the chest, but not along an open front.
      return [Math.max(over, 0.9 * seat), over * smoothstep(x, 0.35, 0.55)] as const;
    };
  };
}

/** A piece on the unshaped base body, for cutting it along clothes and hats. */
function basePlaces(piece: Piece, body: Pack<BodyMeta>) {
  const p = body.a.positions as Int16Array;
  const f = new Float32Array(p.length);
  for (let i = 0; i < f.length; i++) f[i] = p[i]! * 0.001;
  return fitPiece(piece, f);
}
function baseHeights(piece: Piece, body: Pack<BodyMeta>) {
  return basePlaces(piece, body).filter((_, i) => i % 3 === 1);
}
/** Half the width of a skirt or trousers where the hands hang, in metres. */
function widest(q: Float32Array) {
  let w = 0;
  for (let i = 0; i < q.length; i += 3)
    if (q[i + 1]! > -1.6 && q[i + 1]! < 0.8) w = Math.max(w, Math.abs(q[i]!));
  return w / 10;
}
/** Lays part of a piece close to the skin; `loose` says how freely it hangs, 0 to 1. */
function tuckIn(piece: Piece, base: Float32Array, loose: (i: number) => number): Piece {
  const offsets = piece.offsets.slice();
  for (let i = 0; i < base.length; i += 3) {
    const k = 0.3 + 0.7 * loose(i);
    for (let j = 0; j < 3; j++) offsets[i + j]! *= k;
  }
  return { ...piece, offsets };
}
const HEM_BINS = 40;
const hemBin = (x: number, z: number) =>
  Math.floor((Math.atan2(x, z - 0.1) / (Math.PI * 2) + 0.5) * HEM_BINS) % HEM_BINS;
/** How far down a top reaches, all the way round the body. */
function hemLine(top: Piece, body: Pack<BodyMeta>) {
  const q = basePlaces(top, body);
  const low = new Float32Array(HEM_BINS).fill(99);
  for (let i = 0; i < q.length; i += 3) {
    // Arms hang beside the body: only the trunk counts.
    if (Math.abs(q[i]!) > 2.05 || q[i + 1]! > 3.2) continue;
    const b = hemBin(q[i]!, q[i + 2]!);
    low[b] = Math.min(low[b]!, q[i + 1]!);
  }
  return low.map((v, i) =>
    Math.max(v, low[(i + 1) % HEM_BINS]!, low[(i + HEM_BINS - 1) % HEM_BINS]!),
  );
}
const covers = (low: Float32Array, q: Float32Array, v: number, margin: number) =>
  q[v * 3 + 1]! > low[hemBin(q[v * 3]!, q[v * 3 + 2]!)]! + margin;

/** 0 below the hem, 1 where the top lies well over the piece. */
const overlap = (low: Float32Array, q: Float32Array, i: number) =>
  THREE.MathUtils.smoothstep(q[i + 1]! - low[hemBin(q[i]!, q[i + 2]!)]!, -0.8, 0);

/** Second hair colour, blending in towards the tips. */
function ombre(m: THREE.MeshPhysicalMaterial, g: THREE.BufferGeometry, tips: string, avg?: number) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const a = m.color.clone();
  const b = new THREE.Color(tips).multiplyScalar(Math.min(1 / Math.max(avg ?? 0.5, 0.05), 3));
  const pos = g.getAttribute('position');
  const c = new Float32Array(pos.count * 3);
  const mix = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = (max.y - pos.getY(i)) / Math.max(max.y - min.y, 0.01);
    mix.copy(a).lerp(b, THREE.MathUtils.smoothstep(t, 0.35, 0.85));
    mix.toArray(c, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  m.vertexColors = true;
  m.color.set('#ffffff');
}
