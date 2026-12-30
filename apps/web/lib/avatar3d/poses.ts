import type { AvatarAnimation, AvatarExpression, AvatarPose } from '@sampledge/contracts';
import type { FaceWeights } from './face';
import type { ArmPose, FigurePose, HandShape } from './rig';

/** What someone holds in a pose (props.ts). */
export type PropId =
  'laptop' | 'phone' | 'papers' | 'mug' | 'popcorn' | 'gamepad' | 'trophy' | 'cake' | 'heart';

type Vec = [number, number, number];
const TAU = Math.PI * 2;
export const wave = (t: number, k = 1, shift = 0) => Math.sin((t * k + shift) * TAU);

export const RELAXED: HandShape = { curl: [0.35, 0.34, 0.4, 0.46, 0.5] };
export const FLAT: HandShape = { curl: [0.05, 0.08, 0.08, 0.08, 0.08] };
export const OPEN: HandShape = { curl: [0.1, 0.05, 0.05, 0.05, 0.08], spread: 1 };
export const FIST: HandShape = { curl: [0.75, 1, 1, 1, 1] };
const THUMB: HandShape = { curl: [-0.6, 1, 1, 1, 1] };
export const POINT: HandShape = { curl: [0.8, 0.02, 1, 1, 1] };
const VICTORY: HandShape = { curl: [0.9, 0.02, 0.02, 1, 1], spread: 1.6 };
export const HOLD: HandShape = { curl: [0.35, 0.5, 0.52, 0.55, 0.6] };
const CUP: HandShape = { curl: [0.2, 0.55, 0.58, 0.6, 0.62] };

export const arm = (
  from: ArmPose['from'],
  at: Vec,
  fingers: Vec,
  palm: Vec,
  hand: HandShape,
  elbow: Vec = [1, -0.7, -0.2],
): ArmPose => ({ from, at, fingers, palm, hand, elbow });

const down = () => arm('shoulder', [0.3, -1.5, 0.1], [0.02, -1, 0.12], [-1, 0, 0.15], RELAXED, [0.5, 0, -1]); // prettier-ignore
export const onHip = () => arm('hip', [0.42, 0.52, 0.02], [-0.7, -0.5, 0.5], [-0.6, 0, -0.8], { curl: [0.2, 0.3, 0.35, 0.4, 0.45] }, [1, 0.1, -0.5]); // prettier-ignore

/** Standing at ease, weight a little on one leg. */
export const STAND: FigurePose = {
  hips: [0.02, 0, 0, 0, 0, 0],
  spine: [0, 0, 0],
  head: [0, 0, 0],
  shrug: [0, 0],
  L: down(),
  R: down(),
  footL: [-0.05, 0, 0, 12, 0],
  footR: [-0.05, 0, 0, 12, 0],
};
type Change = Partial<FigurePose>;
const both = (a: ArmPose): Pick<FigurePose, 'L' | 'R'> => ({ L: a, R: a });

/** Every pose at a moment `t` of its loop (0 to 1). `t` = 0 is the still picture. */
const POSES: Record<AvatarPose, (t: number) => Change> = {
  portrait: () => ({}),
  wave: (t) => ({
    R: arm('shoulder', [0.6 + 0.14 * wave(t, 2), 0.66, 0.4], [0.1 + 0.42 * wave(t, 2), 1, 0.05], [0, 0, 1], OPEN, [1, -0.8, -0.1]),
    head: [0, 0, -4 + 2 * wave(t)],
  }),
  thumbs: (t) => ({
    R: arm('chest', [0.42, 0.18 + 0.05 * wave(t, 2), 0.62], [-0.55, 0.05, 0.85], [-0.8, 0, -0.5], THUMB, [0.9, -1, -0.1]),
    head: [-3, 0, -5],
  }),
  'thumbs-down': (t) => ({
    R: arm('chest', [0.42, 0.24 - 0.05 * wave(t, 2), 0.62], [-0.55, 0.05, 0.85], [0.8, 0, 0.5], THUMB, [1, 0.5, 0]),
    head: [4, 0, 4],
  }),
  peace: (t) => ({
    R: arm('shoulder', [0.42, 0.52 + 0.04 * wave(t), 0.55], [0.08, 1, 0.05], [0, 0, 1], VICTORY, [1, -1, 0]),
    head: [0, 0, -8],
  }),
  heart: (t) => ({
    ...both(arm('chest', [0.33, 0.1 + 0.03 * wave(t), 0.72], [-0.5, 0.86, 0], [-0.75, -0.35, -0.55], { curl: [-0.3, 0.42, 0.42, 0.42, 0.42] }, [1, -0.6, 0])),
    head: [2, 0, -5],
  }),
  think: (t) => ({
    R: arm('chin', [0.1, -0.44, 0.13], [-0.35, 0.95, 0.1], [-0.5, 0.2, -0.8], { curl: [0.1, 0.18, 0.8, 0.9, 0.95] }, [0.4, -1, 0.3]),
    L: arm('chest', [-0.12, -0.5, 0.2], [-1, 0.05, 0.15], [0, -0.3, -1], RELAXED, [1, -0.6, -0.2]),
    head: [-5 + 2 * wave(t), -8, 7],
  }),
  celebrate: (t) => ({
    ...both(arm('shoulder', [0.62, 1.12 + 0.12 * wave(t, 2), 0.12], [0.3, 1, 0], [0, 0, 1], FIST, [1, 0.1, -0.3])),
    head: [-10, 0, 3 * wave(t)],
    spine: [-5, 0, 0],
  }),
  shrug: (t) => ({
    ...both(arm('shoulder', [0.72, -0.42 + 0.05 * wave(t), 0.52], [0.8, 0.1, 0.62], [0, 1, 0.15], OPEN, [0.2, -1, -0.7])),
    shrug: [0.85 + 0.15 * wave(t), 0.85 + 0.15 * wave(t)],
    head: [2, 0, 10],
  }),
  clap: (t) => {
    const gap = 0.05 + 0.2 * Math.abs(wave(t, 2));
    return {
      ...both(arm('chest', [gap, 0.12, 0.62], [-0.12, 0.85, 0.5], [-1, 0, 0], FLAT, [1, -0.8, 0])),
      head: [0, 0, -3],
    };
  },
  namaste: (t) => ({
    ...both(arm('chest', [0.055, 0.02, 0.42], [0, 1, 0.22], [-1, 0, 0], FLAT, [1, -0.65, -0.1])),
    head: [10 + 5 * wave(t, 1, -0.25), 0, 0],
    spine: [4 + 3 * wave(t, 1, -0.25), 0, 0],
  }),
  facepalm: (t) => ({
    R: arm('chin', [0.06, -0.08, 0.36], [-0.3, 0.95, -0.12], [-0.05, 0, -1], { curl: [0.2, 0.1, 0.1, 0.12, 0.15], spread: 0.5 }, [0.7, -1, 0.3]),
    head: [17 + 2 * wave(t), 3 * wave(t, 2), 6],
    spine: [6, 0, 0],
  }),
  'high-five': (t) => ({
    R: arm('shoulder', [0.34, 0.85, 0.62 + 0.1 * wave(t)], [0.02, 1, 0.08], [0, 0, 1], OPEN, [1, -0.5, 0]),
    head: [-5, 0, -4],
  }),
  handshake: (t) => ({
    R: arm('chest', [0.3, -0.18 + 0.06 * wave(t, 2), 1.0], [-0.3, -0.02, 1], [-0.95, 0, -0.3], { curl: [0.05, 0.18, 0.18, 0.2, 0.22] }, [0.7, -1, -0.2]),
    head: [0, 0, -3],
    spine: [5, 0, 0],
  }),
  point: (t) => ({
    R: arm('chest', [0.42, 0.28 + 0.03 * wave(t, 2), 1.0], [-0.12, 0.1, 1], [-0.5, -1, 0], POINT, [1, -0.8, 0]),
    L: onHip(),
    head: [0, 0, -4],
  }),
  stop: (t) => ({
    R: arm('chest', [0.34, 0.3, 1.0 + 0.05 * wave(t)], [0, 1, 0.05], [0, 0.05, 1], { curl: [0.25, 0.02, 0.02, 0.02, 0.05] }, [1, -0.8, 0]),
    head: [3, 0, 0],
  }),
  'finger-heart': (t) => ({
    R: arm('shoulder', [0.4, 0.38 + 0.03 * wave(t), 0.62], [-0.18, 1, 0.1], [-0.5, 0, 0.85], { curl: [0.42, 0.48, 1, 1, 1] }, [1, -1, 0]),
    head: [0, 0, -9],
  }),
  'blow-kiss': (t) => {
    const out = 0.5 - 0.5 * Math.cos(t * TAU);
    return {
      R: arm('chin', [0.1 + 0.2 * out, -0.3 - 0.05 * out, 0.42 + 0.7 * out], [-0.5 + 0.4 * out, 0.8 - 0.4 * out, 0.1 + 0.8 * out], [-0.4, 0.4 + 0.5 * out, -0.7], FLAT, [0.8, -1, 0]),
      head: [-2, 0, -7],
    };
  },
  hug: (t) => ({
    ...both(arm('shoulder', [0.62 - 0.12 * wave(t), 0.02, 0.98], [-0.35, 0.3, 1], [-0.9, 0, -0.1], OPEN, [1, -0.35, 0])),
    head: [-3, 0, -9],
    spine: [3, 0, 0],
  }),
  laptop: (t) => ({
    ...both(arm('chest', [0.2, -0.66 + 0.012 * wave(t, 3), 0.62], [-0.25, -0.12, 1], [0, -1, -0.1], { curl: [0.2, 0.32, 0.34, 0.36, 0.38] }, [1, -0.7, -0.4])),
    head: [15, 0, 0],
  }),
  phone: (t) => ({
    R: arm('chin', [0.56, -0.2, -0.24], [-0.02, 0.85, 0.25], [-1, 0, 0.1], HOLD, [0.8, -1, 0.35]),
    L: onHip(),
    head: [2 * wave(t), 8, -7],
  }),
  documents: (t) => ({
    ...both(arm('chest', [0.36, -0.36, 0.72], [-0.25, 0.75, 0.55], [-0.95, 0.1, 0.1], HOLD, [1, -0.8, -0.2])),
    head: [15, 7 * wave(t), 0],
  }),
  coffee: (t) => ({
    R: arm('chest', [0.24, 0.02 + 0.03 * wave(t), 0.62], [-0.75, 0.1, 0.65], [-0.65, 0, -0.75], CUP, [1, -0.8, -0.1]),
    head: [0, 0, -4],
  }),
  popcorn: (t) => {
    const up = Math.max(0, wave(t));
    return {
      L: arm('chest', [0.12, -0.42, 0.5], [-0.7, 0.05, 0.7], [-0.6, 0, -0.8], CUP, [1, -0.7, -0.3]),
      R: arm('chin', [0.2, -0.72 + 0.45 * up, 0.5 - 0.1 * up], [-0.7, 0.35 * up - 0.3, 0.1], [-0.3, -0.5, -0.8], { curl: [0.45, 0.6, 0.62, 0.8, 0.85] }, [1, -0.6, 0]),
      head: [3, 0, 4],
    };
  },
  gamepad: (t) => ({
    ...both(arm('chest', [0.2, -0.3 + 0.02 * wave(t, 3), 0.66], [-0.45, 0.15, 0.9], [-0.7, 0.35, -0.3], { curl: [0.45, 0.55, 0.62, 0.66, 0.7] }, [1, -0.75, -0.2])),
    head: [10, 0, 3 * wave(t)],
    spine: [5, 0, 0],
  }),
  trophy: (t) => ({
    R: arm('shoulder', [0.28, 1.0 + 0.08 * wave(t, 2), 0.42], [-0.2, 0.5, 0.75], [-0.8, 0, 0.3], HOLD, [1, -0.2, 0]),
    L: arm('shoulder', [0.68, 0.98 + 0.08 * wave(t, 2), 0.1], [0.3, 1, 0], [0, 0, 1], FIST, [1, 0, -0.2]),
    head: [-10, -8, 0],
    spine: [-4, 0, 0],
  }),
  cake: (t) => ({
    ...both(arm('chest', [0.24, -0.42 + 0.02 * wave(t), 0.72], [-0.3, 0.05, 0.95], [-0.25, 1, 0], { curl: [0.3, 0.15, 0.15, 0.18, 0.2] }, [1, -0.75, -0.2])),
    head: [4, 0, -4],
  }),
  dance: (t) => {
    const s = wave(t);
    const up = (x: number) => arm('shoulder', [0.5, 0.42 + 0.42 * x, 0.42], [0.1, 0.9, 0.3], [-0.4, 0, 0.9], { curl: [0.3, 0.2, 0.3, 0.4, 0.5] }, [1, -0.4, 0]); // prettier-ignore
    return {
      hips: [0.09 * s, -0.045 - 0.02 * Math.cos(t * 2 * TAU), 0, 14 * s, 0, 5 * s],
      spine: [2, -10 * s, -9 * s],
      head: [-3, 4 * s, 7 * s],
      L: up(0.4 + 0.6 * s),
      R: up(0.4 - 0.6 * s),
      footL: [0.1, Math.max(0, -s) * 0.07, 0.03, 22, Math.max(0, -s) * 22],
      footR: [0.1, Math.max(0, s) * 0.07, 0.03, 22, Math.max(0, s) * 22],
    };
  },
  sleep: (t) => ({
    L: arm('chin', [-0.36, -0.42, 0.04], [0.25, 0.85, -0.35], [-0.2, 0.45, -0.6], FLAT, [0.6, -1, 0.3]),
    R: arm('chin', [0.52, -0.42, 0.02], [-0.2, 0.9, -0.3], [-0.9, 0.3, -0.1], FLAT, [0.6, -1, 0.3]),
    head: [9 + 2 * wave(t), 0, -19],
    spine: [3, 0, -3],
  }),
}; // prettier-ignore

/** Props that go with a pose. */
export const POSE_PROPS: Partial<Record<AvatarPose, PropId>> = {
  laptop: 'laptop',
  phone: 'phone',
  documents: 'papers',
  coffee: 'mug',
  popcorn: 'popcorn',
  gamepad: 'gamepad',
  trophy: 'trophy',
  cake: 'cake',
  'finger-heart': 'heart',
};

/** The whole-body motion of an animated sticker, laid over its pose. */
function moved(p: FigurePose, motion: AvatarAnimation, t: number): FigurePose {
  const [x, y, z, turn, lean, tilt] = p.hips;
  const [nod, look, side] = p.head;
  const [bend, twist, roll] = p.spine;
  const s = wave(t);
  const hop = Math.abs(Math.sin(t * TAU));
  switch (motion) {
    case 'bounce':
    case 'pulse':
      return { ...p, hips: [x, y - 0.035 * hop, z, turn, lean, tilt], head: [nod - 3 * hop, look, side] }; // prettier-ignore
    case 'jump': {
      const air = Math.max(0, wave(t, 2, -0.1));
      const dip = Math.max(0, -wave(t, 2, -0.1));
      const lift = (f: FigurePose['footL']): FigurePose['footL'] => [f[0], f[1] + 0.2 * air, f[2], f[3], f[4] + 38 * air]; // prettier-ignore
      return {
        ...p,
        hips: [x, y + 0.2 * air - 0.09 * dip, z, turn, lean, tilt],
        footL: lift(p.footL),
        footR: lift(p.footR),
      };
    }
    case 'nod':
      return { ...p, head: [nod + 7 * wave(t, 2), look, side] };
    case 'shake':
      return { ...p, head: [nod, look + 14 * wave(t, 2), side] };
    case 'sway':
      return {
        ...p,
        hips: [x + 0.035 * s, y, z, turn, lean, tilt + 1.5 * s],
        spine: [bend, twist, roll - 4 * s],
        head: [nod, look, side + 5 * s],
      };
    default:
      return p;
  }
}

/** Breathing and tiny shifts of weight, so nobody ever looks frozen. `s` in seconds. */
export function breathe(p: FigurePose, s: number): FigurePose {
  const b = Math.sin((s * TAU) / 4.2);
  const w = Math.sin((s * TAU) / 9.5);
  return {
    ...p,
    hips: [p.hips[0] + 0.012 * w, p.hips[1] - 0.002 * (1 + b), ...(p.hips.slice(2) as [number, number, number, number])],
    spine: [p.spine[0] - 0.9 * b, p.spine[1] + 0.8 * w, p.spine[2] - 0.7 * w],
    head: [p.head[0] + 0.6 * b, p.head[1] + 2.2 * w, p.head[2] + 0.8 * w],
    shrug: [p.shrug[0] + 0.05 * b, p.shrug[1] + 0.05 * b],
  }; // prettier-ignore
}

export function poseAt(id: AvatarPose, t = 0, motion: AvatarAnimation = 'none'): FigurePose {
  return moved({ ...STAND, ...POSES[id](t) }, motion, t);
}

/** Seconds one loop of a pose or motion takes. */
export const LOOP_S: Record<AvatarAnimation, number> = {
  none: 2,
  idle: 4,
  wave: 1.6,
  bounce: 1.4,
  nod: 1.6,
  shake: 1.4,
  jump: 1.5,
  sway: 1.8,
  pulse: 1.3,
};

const two = (l: string, r: string, v: number) => ({ [l]: v, [r]: v }) as FaceWeights;
const lids = (v: number) => two('eye-left-closure', 'eye-right-closure', v);
const wide = (v: number) => two('eye-left-opened-up', 'eye-right-opened-up', v);
const squint = (v: number) => two('eye-left-slit', 'eye-right-slit', v);
const browsDown = (v: number) => two('eyebrows-left-down', 'eyebrows-right-down', v);
const browsUp = (v: number) => two('eyebrows-left-extern-up', 'eyebrows-right-extern-up', v);
const browsIn = (v: number) => two('eyebrows-left-inner-up', 'eyebrows-right-inner-up', v);
const smile = (v: number, open = 0): FaceWeights => ({
  'mouth-corner-puller': v,
  'mouth-open': open,
  ...squint(v * 0.25),
});

export interface Look {
  face: FaceWeights;
  /** Eyes right and up, in degrees. */
  gaze?: [number, number];
}
/** Resting faces are friendly: a hint of a smile, never a blank stare. */
export const EXPRESSIONS: Record<AvatarExpression, Look> = {
  neutral: { face: { ...smile(0.22), ...browsIn(0.12) } },
  happy: { face: { ...smile(0.75, 0.12), ...browsUp(0.2) } },
  laughing: { face: { ...smile(1, 0.75), ...squint(0.75), ...browsUp(0.35) } },
  excited: { face: { ...smile(0.95, 0.55), ...wide(0.45), ...browsUp(0.7) } },
  confident: { face: { ...smile(0.55), 'eyebrows-left-extern-up': 0.5, ...squint(0.2) } },
  relaxed: { face: { ...smile(0.5), ...lids(0.3) } },
  wink: { face: { ...smile(0.8, 0.1), 'eye-left-closure': 1, 'eyebrows-right-extern-up': 0.5 } },
  surprised: { face: { 'mouth-open': 0.55, 'mouth-pursing': 0.25, ...wide(0.75), ...browsUp(0.8), ...browsIn(0.6) } },
  curious: { face: { ...smile(0.25), 'eyebrows-right-extern-up': 0.9, 'eyebrows-right-inner-up': 0.4, ...wide(0.2) }, gaze: [-6, 3] },
  thinking: { face: { 'mouth-pursing': 0.35, 'mouth-retraction': 0.15, 'eyebrows-left-down': 0.35, 'eyebrows-right-extern-up': 0.6 }, gaze: [-14, 10] },
  sad: { face: { 'mouth-depression': 0.75, ...browsIn(0.95), ...lids(0.2) }, gaze: [0, -7] },
  angry: { face: { ...browsDown(1), 'mouth-compression': 0.6, 'mouth-depression': 0.35, 'nose-compression': 0.5, ...squint(0.35) } },
  crying: { face: { 'mouth-depression': 0.9, 'mouth-open': 0.4, ...browsIn(1), ...lids(0.72), ...squint(0.4) } },
  shocked: { face: { 'mouth-open': 0.95, ...wide(1), ...browsUp(1), ...browsIn(0.8) } },
  confused: { face: { 'mouth-depression': 0.35, 'mouth-part-later': 0.25, 'eyebrows-left-down': 0.7, 'eyebrows-right-extern-up': 0.95 }, gaze: [6, 3] },
  embarrassed: { face: { ...smile(0.45), 'mouth-compression': 0.45, ...browsIn(0.75), ...lids(0.15) }, gaze: [12, -9] },
  nervous: { face: { 'mouth-retraction': 0.7, 'mouth-part-later': 0.45, ...browsIn(0.85), ...wide(0.3) }, gaze: [9, 0] },
  sleepy: { face: { ...lids(0.8), ...browsIn(0.3), 'mouth-open': 0.12 } },
  bored: { face: { ...lids(0.48), 'mouth-depression': 0.3, 'mouth-compression': 0.2 }, gaze: [10, 2] },
  frustrated: { face: { ...browsDown(0.85), ...squint(0.55), 'mouth-retraction': 0.6, 'mouth-part-later': 0.45, 'nose-compression': 0.4 } },
  'heart-eyes': { face: { ...smile(1, 0.35), ...wide(0.35), ...browsIn(0.45) } },
  kiss: { face: { 'mouth-protusion': 0.7, 'mouth-pursing': 1, ...lids(0.72), ...browsUp(0.3) } },
  'eye-roll': { face: { 'mouth-compression': 0.4, 'mouth-depression': 0.25, ...browsUp(0.6), ...lids(0.15) }, gaze: [9, 26] },
  silly: { face: { ...smile(0.9, 0.45), 'eye-right-closure': 0.8, 'eyebrows-left-extern-up': 0.9 } },
}; // prettier-ignore

/** Closes the eyes for a moment every few seconds. */
export function blink(face: FaceWeights, s: number): FaceWeights {
  const at = s % 3.7;
  const k = at < 0.16 ? Math.sin((at / 0.16) * Math.PI) : 0;
  if (!k) return face;
  const shut = (id: 'eye-left-closure' | 'eye-right-closure') => Math.max(face[id] ?? 0, k);
  return {
    ...face,
    'eye-left-closure': shut('eye-left-closure'),
    'eye-right-closure': shut('eye-right-closure'),
  };
}
