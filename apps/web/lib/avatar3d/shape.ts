import type { Avatar3dBody } from '@sampledge/contracts';
import type { Pack, PackLoader } from './pack';
import type { Piece } from './mesh';

/** The base body and how a person's sliders turn into one mesh. Units: decimetres, Y up. */
export interface BodyMeta {
  verts: number;
  bodyVerts: number;
  bones: string[];
  parents: number[];
  heads: number[][];
  tails: number[][];
  eyes: Record<'L' | 'R', number[]>;
}
interface TargetMeta {
  targets: Record<string, [number, number]>;
}

const lerp3 = (v: number): [number, number, number] =>
  v < 0.5 ? [1 - v * 2, v * 2, 0] : [0, 2 - v * 2, v * 2 - 1];

function add(out: Float32Array, p: Pack<TargetMeta>, name: string, w: number) {
  const t = p.meta.targets[name];
  if (!t || Math.abs(w) < 1e-4) return;
  const { idx, dx, dy, dz } = p.a as Record<string, Int16Array>;
  const k = w * 0.001;
  for (let i = t[0], e = t[0] + t[1]; i < e; i++) {
    const v = idx![i]! * 3;
    out[v]! += dx![i]! * k;
    out[v + 1]! += dy![i]! * k;
    out[v + 2]! += dz![i]! * k;
  }
}

/** Sliders of our own, each driving one or more MakeHuman detail targets (left and right alike). */
const both = (name: string) => [`${name.replace('/', '/l-')}`, `${name.replace('/', '/r-')}`];
const pair = (a: string, b: string, k = 1) => ({ neg: [a], pos: [b], k });
const sides = (a: string, b: string, k = 1) => ({ neg: both(a), pos: both(b), k });
export const DETAILS: Record<string, { neg: string[]; pos: string[]; k: number }> = {
  headWidth: pair('head/head-scale-horiz-decr', 'head/head-scale-horiz-incr', 0.6),
  headLength: pair('head/head-scale-vert-decr', 'head/head-scale-vert-incr', 0.6),
  faceFat: pair('head/head-fat-decr', 'head/head-fat-incr', 0.7),
  forehead: pair('forehead/forehead-scale-vert-decr', 'forehead/forehead-scale-vert-incr', 0.7),
  jawWidth: pair('chin/chin-width-decr', 'chin/chin-width-incr'),
  jawBones: pair('chin/chin-bones-decr', 'chin/chin-bones-incr'),
  chinHeight: pair('chin/chin-height-decr', 'chin/chin-height-incr', 0.8),
  chinForward: pair('chin/chin-prominent-decr', 'chin/chin-prominent-incr', 0.8),
  chinCleft: { neg: [], pos: ['chin/chin-cleft-incr'], k: 1 },
  cheekBones: sides('cheek/cheek-bones-decr', 'cheek/cheek-bones-incr'),
  cheekVolume: sides('cheek/cheek-volume-decr', 'cheek/cheek-volume-incr'),
  eyeSize: sides('eyes/eye-scale-decr', 'eyes/eye-scale-incr', 0.8),
  eyeOpen: sides('eyes/eye-height2-decr', 'eyes/eye-height2-incr', 0.8),
  eyeSpacing: sides('eyes/eye-trans-in', 'eyes/eye-trans-out', 0.8),
  eyeTilt: sides('eyes/eye-corner2-down', 'eyes/eye-corner2-up', 0.9),
  eyeFold: sides('eyes/eye-epicanthus-out', 'eyes/eye-epicanthus-in'),
  eyeBags: sides('eyes/eye-bag-decr', 'eyes/eye-bag-incr', 0.8),
  browHeight: pair('eyebrows/eyebrows-trans-down', 'eyebrows/eyebrows-trans-up'),
  browAngle: pair('eyebrows/eyebrows-angle-down', 'eyebrows/eyebrows-angle-up'),
  noseWidth: pair('nose/nose-scale-horiz-decr', 'nose/nose-scale-horiz-incr', 0.8),
  noseLength: pair('nose/nose-scale-vert-decr', 'nose/nose-scale-vert-incr', 0.7),
  noseDepth: pair('nose/nose-scale-depth-decr', 'nose/nose-scale-depth-incr', 0.8),
  noseBridge: pair('nose/nose-curve-concave', 'nose/nose-curve-convex'),
  noseTip: pair('nose/nose-point-down', 'nose/nose-point-up', 0.8),
  noseTipWidth: pair('nose/nose-point-width-decr', 'nose/nose-point-width-incr'),
  nostrils: pair('nose/nose-nostrils-width-decr', 'nose/nose-nostrils-width-incr'),
  mouthWidth: pair('mouth/mouth-scale-horiz-decr', 'mouth/mouth-scale-horiz-incr', 0.8),
  mouthHeight: pair('mouth/mouth-trans-down', 'mouth/mouth-trans-up', 0.7),
  upperLip: pair('mouth/mouth-upperlip-volume-decr', 'mouth/mouth-upperlip-volume-incr'),
  lowerLip: pair('mouth/mouth-lowerlip-volume-decr', 'mouth/mouth-lowerlip-volume-incr'),
  cupidsBow: pair('mouth/mouth-cupidsbow-decr', 'mouth/mouth-cupidsbow-incr'),
  smileLines: pair('mouth/mouth-laugh-lines-in', 'mouth/mouth-laugh-lines-out', 0.6),
  dimples: { neg: [], pos: ['mouth/mouth-dimples-in'], k: 1 },
  earSize: sides('ears/ear-scale-decr', 'ears/ear-scale-incr', 0.7),
  earWing: sides('ears/ear-wing-decr', 'ears/ear-wing-incr'),
  neckWidth: pair('neck/neck-scale-horiz-decr', 'neck/neck-scale-horiz-incr', 0.8),
  neckLength: pair('neck/neck-scale-vert-decr', 'neck/neck-scale-vert-incr', 0.7),
  shoulders: pair('torso/torso-scale-horiz-decr', 'torso/torso-scale-horiz-incr', 0.7),
  vShape: pair('torso/torso-vshape-decr', 'torso/torso-vshape-incr'),
  waist: pair('hip/hip-waist-down', 'hip/hip-waist-up', 0.6),
  hips: pair('hip/hip-scale-horiz-decr', 'hip/hip-scale-horiz-incr', 0.8),
  belly: pair('stomach/stomach-tone-incr', 'stomach/stomach-tone-decr'),
  seat: pair('buttocks/buttocks-volume-decr', 'buttocks/buttocks-volume-incr', 0.8),
  arms: sides('armslegs/upperarm-muscle-decr', 'armslegs/upperarm-muscle-incr'),
  legs: sides('armslegs/upperleg-muscle-decr', 'armslegs/upperleg-muscle-incr'),
  legLength: pair('armslegs/upperlegs-height-decr', 'armslegs/upperlegs-height-incr', 0.6),
};

/** The person's body: every base vertex, moved by their sliders. */
export async function shapeBody(load: PackLoader, body: Pack<BodyMeta>, s: Avatar3dBody) {
  const base = body.a.positions as Int16Array;
  const out = new Float32Array(base.length);
  for (let i = 0; i < out.length; i++) out[i] = base[i]! * 0.001;
  const muscle = lerp3(s.muscle);
  const weight = lerp3(s.weight);
  const names = ['min', 'average', 'max'];
  // 18 to 80 years: MakeHuman's young shape is 25, its old one 90.
  const old = Math.min(1, Math.max(0, (s.age - 25) / 65));
  const her = Math.max(0, Math.min(1, s.frame));
  const race = { caucasian: s.heritage[0], asian: s.heritage[1], african: s.heritage[2] };
  const sum = race.caucasian + race.asian + race.african || 1;
  const groups = [
    ['male', 'young', (1 - her) * (1 - old)],
    ['male', 'old', (1 - her) * old],
    ['female', 'young', her * (1 - old)],
    ['female', 'old', her * old],
  ] as const;
  await Promise.all(
    groups.map(async ([g, age, w]) => {
      if (w < 1e-3) return;
      const p = await load.get<TargetMeta>(`shape-${g}-${age}.bin`);
      muscle.forEach((m, i) =>
        weight.forEach((q, j) => add(out, p, `u:${names[i]}:${names[j]}`, w * m * q)),
      );
      for (const e of ['caucasian', 'asian', 'african'] as const)
        add(out, p, `e:${e}`, (w * race[e]) / sum);
      add(out, p, s.height < 0.5 ? 'h:min' : 'h:max', w * Math.abs(s.height - 0.5) * 0.9);
      add(out, p, 'p:ideal', w * 0.7);
      if (g === 'female')
        add(out, p, s.chest < 0.5 ? 'c:min' : 'c:max', w * Math.abs(s.chest - 0.5) * 1.4);
    }),
  );
  const detail = await load.get<TargetMeta>('detail.bin');
  for (const [id, v] of Object.entries(s.details)) {
    const d = DETAILS[id];
    if (!d || !v) continue;
    for (const t of v < 0 ? d.neg : d.pos) add(out, detail, t, Math.abs(v) * d.k);
  }
  smooth(out, body);
  return out;
}

/** Evens out a few vertices with their neighbours, the way cloth lies over a body. */
function smooth(p: Float32Array, body: Pack<BodyMeta>) {
  const ids = body.a.flat!;
  const by = body.a.flatBy!;
  const near = new Map<number, Set<number>>([...ids].map((i) => [i, new Set()]));
  const map = body.a.map!;
  const tris = body.a.tris!;
  for (let t = 0; t < tris.length; t += 3) {
    const v = [map[tris[t]!]!, map[tris[t + 1]!]!, map[tris[t + 2]!]!];
    for (const a of v) if (near.has(a)) for (const b of v) if (a !== b) near.get(a)!.add(b);
  }
  // Depth only: moving sideways as well would pucker the cloth tied to these vertices.
  const next = new Float32Array(ids.length);
  for (let round = 0; round < 30; round++) {
    ids.forEach((i, n) => {
      const others = near.get(i)!;
      let sum = 0;
      for (const j of others) sum += p[j * 3 + 2]!;
      next[n] = (sum / others.size - p[i * 3 + 2]!) * (by[n]! / 255);
    });
    ids.forEach((i, n) => (p[i * 3 + 2]! += next[n]!));
  }
}

/** Offsets of each expression unit on the base vertices, for the face this person has. */
export async function faceUnits(load: PackLoader, s: Avatar3dBody, names: string[], verts: number) {
  const race = ['caucasian', 'asian', 'african'] as const;
  const top = s.heritage.indexOf(Math.max(...s.heritage));
  const p = await load.get<TargetMeta>(`face-${race[top] ?? 'caucasian'}.bin`);
  return names.map((n) => {
    const d = new Float32Array(verts * 3);
    add(d, p, n, 1);
    return d;
  });
}

export function centre(p: Float32Array, ids: number[]): [number, number, number] {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const i of ids) {
    x += p[i * 3]!;
    y += p[i * 3 + 1]!;
    z += p[i * 3 + 2]!;
  }
  return [x / ids.length, y / ids.length, z / ids.length];
}

/** Ties a mesh (hair, clothes, teeth) to the body. With `delta`, moves it by a body offset. */
export function fitPiece(piece: Piece, p: Float32Array, delta = false) {
  const { refs, weights: w, offsets: o } = piece;
  // Hats and glasses keep their proportions but grow and shrink with the head.
  const s = [0, 1, 2].map((k) => {
    const x = piece.meta.scale?.[k];
    if (delta) return 0;
    return x ? Math.abs(p[x[0] * 3 + k]! - p[x[1] * 3 + k]!) / x[2] : 1;
  });
  const out = new Float32Array(refs.length);
  for (let i = 0; i < refs.length; i += 3) {
    const [a, b, c] = [refs[i]! * 3, refs[i + 1]! * 3, refs[i + 2]! * 3];
    // Rounding never pulls a mesh away from the body: the weights always make one.
    const wa = w[i]!;
    const wb = w[i + 1]!;
    const wc = 1 - wa - wb;
    for (let k = 0; k < 3; k++)
      out[i + k] = p[a + k]! * wa + p[b + k]! * wb + p[c + k]! * wc + o[i + k]! * s[k]!;
  }
  return out;
}
