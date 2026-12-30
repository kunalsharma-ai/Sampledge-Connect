import type { AvatarExpression } from '@sampledge/contracts';
import { FIST, FLAT, HOLD, OPEN, POINT, RELAXED, STAND, arm, onHip, wave } from './poses';
import type { FaceWeights } from './face';
import type { ArmPose, FigurePose } from './rig';

/**
 * Moves of the whole body (contracts `MOVES_3D`): a pose for every moment of a loop, like the poses
 * in poses.ts, but with the legs. `t` runs from 0 to 1; `STILL` is the moment pictures show.
 */
const TAU = Math.PI * 2;
type Change = Partial<FigurePose>;
type Foot = FigurePose['footL'];
const both = (a: ArmPose): Pick<FigurePose, 'L' | 'R'> => ({ L: a, R: a });
/** 0 to 1 and back once in a loop, resting at both ends. */
const pulse = (t: number, k = 1) => 0.5 - 0.5 * Math.cos(t * k * TAU);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** One foot of somebody walking or running on the spot. */
const step = (p: number, long: number, high: number, roll: number): Foot => {
  const [c, s] = [Math.cos(p * TAU), Math.sin(p * TAU)];
  return [-0.04, high * Math.max(0, -s) + roll * 0.0012 * Math.max(0, -c), long * c, 4, -c * roll * (c < 0 ? 1 : 0.45)]; // prettier-ignore
};
const swingArm = (c: number): ArmPose =>
  arm('shoulder', [0.36, -1.4, 0.12 + 0.55 * c], [0, -1, 0.3 + 0.5 * c], [-1, 0, 0.1], RELAXED, [0.3, 0, -1]); // prettier-ignore
const pumpArm = (c: number): ArmPose =>
  arm('shoulder', [0.12, -0.72 + 0.3 * c, 0.42 + 0.62 * c], [-0.2, 0.35, 1], [-1, 0, 0], FIST, [0.35, -0.6, -1]); // prettier-ignore
const guardArm = (z: number, y = -0.05): ArmPose =>
  arm('shoulder', [-0.12, y, z], [-0.25, 0.9, 0.45], [-0.75, 0, -0.5], FIST, [0.5, -1, 0]);
const lap = (): ArmPose => arm('hip', [0.0, 0.42, 1.02], [-0.25, -0.35, 1], [0, -1, -0.2], RELAXED, [1, -0.2, -0.6]); // prettier-ignore

export interface MoveView {
  /** Turn of the person, middle and height of the picture (as in live.ts `FOCUS`). */
  yaw?: number;
  y?: number;
  span?: number;
}
interface Move {
  seconds: number;
  /** The moment a still picture shows. */
  still?: number;
  at: (t: number) => Change;
  view?: MoveView;
  seat?: boolean;
  /** Moves its lips. */
  talks?: boolean;
}

export const MOVES: Record<string, Move> = {
  walk: {
    seconds: 1.15,
    still: 0.04,
    view: { yaw: 38 },
    at: (t) => {
      const c = Math.cos(t * TAU);
      return {
        hips: [0, -0.035 - 0.018 * Math.cos(2 * t * TAU), 0, 7 * -c, 2, 0],
        spine: [2, 10 * c, 0],
        head: [-2, -3 * c, 0],
        footL: step(t, 0.33, 0.1, 30),
        footR: step(t + 0.5, 0.33, 0.1, 30),
        L: swingArm(-c),
        R: swingArm(c),
      };
    },
  },
  run: {
    seconds: 0.72,
    still: 0.02,
    view: { yaw: 42 },
    at: (t) => {
      const c = Math.cos(t * TAU);
      return {
        hips: [0, 0.03 - 0.045 * Math.cos(2 * t * TAU + 0.6), 0, 10 * -c, 9, 0],
        spine: [5, 16 * c, 0],
        head: [-9, -6 * c, 0],
        footL: step(t, 0.5, 0.34, 62),
        footR: step(t + 0.5, 0.5, 0.34, 62),
        L: pumpArm(-c),
        R: pumpArm(c),
      };
    },
  },
  sit: {
    seconds: 5,
    seat: true,
    view: { yaw: 28, y: 0.44, span: 1.08 },
    at: (t) => ({
      hips: [0, -0.46, -0.42, 0, 0, 0],
      spine: [4 + wave(t), 0, 0],
      head: [-2, 5 * wave(t), 2 * wave(t, 1, 0.2)],
      footL: [0.02, 0, 0.1, 12, 0],
      footR: [0.02, 0, 0.02, 12, 0],
      L: lap(),
      R: lap(),
    }),
  },
  relax: {
    seconds: 6,
    view: { yaw: 0, y: 0.27, span: 0.8 },
    at: (t) => ({
      hips: [0, -0.87, 0, 0, -3, 0],
      spine: [6 + 1.5 * wave(t), 0, 0],
      head: [-3 + 2 * wave(t), 0, 0],
      footL: [-0.34, 0.03, 0.42, 78, 24],
      footR: [-0.34, 0.03, 0.24, 78, 24],
      ...both(arm('hip', [0.48, 0.2, 0.95], [0.25, -0.15, 1], [0, 1, 0.1], { curl: [0.5, 0.45, 0.12, 0.12, 0.15] }, [1, -0.4, -0.5])), // prettier-ignore
    }),
  },
  talk: {
    seconds: 4,
    talks: true,
    at: (t) => ({
      R: arm('chest', [0.52 + 0.1 * wave(t, 2), -0.18 + 0.16 * wave(t, 2, 0.15), 0.62], [-0.1, 0.35, 1], [-0.5, 0.85, 0.1], OPEN, [0.7, -1, -0.3]), // prettier-ignore
      L: arm('chest', [0.5 + 0.08 * wave(t, 1, 0.4), -0.42 + 0.14 * wave(t, 2, 0.6), 0.55], [-0.1, 0.15, 1], [-0.5, 0.85, 0], RELAXED, [0.7, -1, -0.3]), // prettier-ignore
      head: [2 * wave(t, 2), 7 * wave(t), 3 * wave(t, 1, 0.3)],
      hips: [0.02 * wave(t), 0, 0, 2 * wave(t), 0, 0],
    }),
  },
  introduce: {
    seconds: 4,
    talks: true,
    at: (t) => {
      const k = pulse(t);
      return {
        R: arm('chest', [mix(0.0, 0.75, k), mix(-0.02, -0.12, k), mix(0.22, 0.72, k)], [mix(-0.9, 0.5, k), mix(0.25, 0.2, k), mix(0.1, 0.85, k)], [mix(0, -0.3, k), mix(-0.1, 0.95, k), mix(-1, 0.1, k)], FLAT, [0.9, -0.8, -0.2]), // prettier-ignore
        head: [4 * wave(t), 4 * k, -4],
        spine: [2 + 2 * k, 0, 0],
      };
    },
  },
  laugh: {
    seconds: 2,
    at: (t) => ({
      R: arm('chest', [0.0, -0.75, 0.2], [-1, 0.1, 0.1], [0, 0, -1], RELAXED, [1, -0.3, -0.2]),
      L: arm('chest', [0.12, -0.55, 0.24], [-1, 0.2, 0.1], [0, 0, -1], RELAXED, [1, -0.3, -0.2]),
      spine: [9 + 6 * wave(t, 4) * pulse(t) - 12 * pulse(t), 0, 3 * wave(t)],
      head: [-8 - 8 * pulse(t) + 3 * wave(t, 4), 0, 6 * wave(t)],
      shrug: [0.4 + 0.25 * wave(t, 4), 0.4 + 0.25 * wave(t, 4)],
    }),
  },
  jacks: {
    seconds: 1.1,
    still: 0.5,
    view: { y: 0.56, span: 1.4 },
    at: (t) => {
      const k = pulse(t);
      const hop = 0.09 * Math.abs(wave(t));
      const a = mix(-1.35, 1.35, k);
      return {
        hips: [0, hop - 0.03, 0, 0, 0, 0],
        ...both(arm('shoulder', [0.25 + 0.95 * Math.cos((a / 1.35) * 1.45), 1.42 * Math.sin((a / 1.35) * 1.3), 0.1], [0.4, a, 0], [mix(-1, 0, k), 0, mix(0, 1, k)], FLAT, [1, 0, -0.4])), // prettier-ignore
        footL: [0.36 * k, hop, 0, 14, 30 * Math.abs(wave(t))],
        footR: [0.36 * k, hop, 0, 14, 30 * Math.abs(wave(t))],
      };
    },
  },
  squat: {
    seconds: 2.4,
    still: 0.5,
    view: { yaw: 40 },
    at: (t) => {
      const k = pulse(t);
      return {
        hips: [0, -0.42 * k, -0.24 * k, 0, 20 * k, 0],
        spine: [8 * k, 0, 0],
        head: [-20 * k, 0, 0],
        ...both(arm('shoulder', [mix(0.2, -0.05, k), mix(-1.4, 0.0, k), mix(0.2, 1.4, k)], [0, mix(-1, 0, k), mix(0.2, 1, k)], [-1, 0, 0], FLAT, [0.6, -0.6, -0.4])), // prettier-ignore
        footL: [0.12, 0, 0, 24, 0],
        footR: [0.12, 0, 0, 24, 0],
      };
    },
  },
  yoga: {
    seconds: 6,
    view: { y: 0.6, span: 1.42 },
    at: (t) => ({
      hips: [-0.1 + 0.006 * wave(t), 0, 0, 0, 0, 0],
      head: [-6, 0, 0],
      ...both(arm('crown', [0.05, 0.75, 0.05], [0, 1, 0], [-1, 0, 0], FLAT, [1, 0.1, -0.2])),
      footL: [-0.24, 0.46, 0.06, 80, 62],
      footR: [-0.17, 0, 0, 6, 0],
    }),
  },
  bhangra: {
    seconds: 1.3,
    still: 0.12,
    view: { y: 0.56, span: 1.36 },
    at: (t) => {
      const s = wave(t);
      const hop = Math.abs(wave(t));
      const hand = (up: number) =>
        arm('shoulder', [0.55 + 0.1 * up, 1.0 + 0.24 * up, 0.18], [0.15, 1, 0.1], [0, 0, 1], POINT, [1, 0, -0.2]); // prettier-ignore
      return {
        hips: [0.05 * s, 0.07 * hop - 0.05, 0, 8 * s, 0, 4 * s],
        spine: [-3, -8 * s, -5 * s],
        head: [-5, 0, 7 * s],
        shrug: [0.5 * hop, 0.5 * hop],
        L: hand(s),
        R: hand(-s),
        footL: [0.12, 0.07 * hop + 0.34 * Math.max(0, s), 0.2 * Math.max(0, s), 30, 26 * Math.max(0, s)], // prettier-ignore
        footR: [0.12, 0.07 * hop + 0.34 * Math.max(0, -s), 0.2 * Math.max(0, -s), 30, 26 * Math.max(0, -s)], // prettier-ignore
      };
    },
  },
  groove: {
    seconds: 2,
    still: 0.12,
    at: (t) => {
      const s = wave(t);
      const q = wave(t, 2);
      return {
        hips: [0.1 * s, -0.06 - 0.03 * q, 0, 16 * s, 0, 5 * s],
        spine: [3, -14 * s, -8 * s],
        head: [4 * q, 6 * s, 8 * s],
        L: arm('chest', [0.45, -0.25 + 0.2 * s, 0.6 + 0.12 * q], [-0.6, 0.35, 0.8], [-0.7, -0.4, -0.3], FIST, [1, -0.4, -0.3]), // prettier-ignore
        R: arm('chest', [0.45, -0.25 - 0.2 * s, 0.6 - 0.12 * q], [-0.6, 0.35, 0.8], [-0.7, -0.4, -0.3], FIST, [1, -0.4, -0.3]), // prettier-ignore
        footL: [0.12, 0.05 * Math.max(0, -s), 0.04, 24, 26 * Math.max(0, -s)],
        footR: [0.12, 0.05 * Math.max(0, s), 0.04, 24, 26 * Math.max(0, s)],
      };
    },
  },
  robot: {
    seconds: 4,
    at: (t) => {
      // Holds each position, then snaps to the next.
      const beat = Math.floor(t * 4);
      const k = Math.min(1, (t * 4 - beat) * 5);
      const up = [1, 0, 1, 0];
      const a = mix(up[(beat + 3) % 4]!, up[beat]!, k);
      const look = [-22, 0, 22, 0];
      const joint = (x: number) =>
        arm('shoulder', [0.42, -0.72 + 0.95 * x, 0.72 - 0.5 * x], [0, mix(0, 1, x), mix(1, 0.05, x)], [-1, 0, 0], FLAT, [1, mix(-0.4, -0.1, x), -0.3]); // prettier-ignore
      return {
        L: joint(a),
        R: joint(1 - a),
        head: [0, mix(look[(beat + 3) % 4]!, look[beat]!, k), 0],
        spine: [0, 0, mix(-5, 5, a)],
        hips: [0.04 * (a - 0.5), -0.03, 0, 0, 0, 0],
      };
    },
  },
  champion: {
    seconds: 1.8,
    still: 0.2,
    view: { y: 0.58, span: 1.38 },
    at: (t) => {
      const up = Math.max(0, wave(t, 2));
      return {
        hips: [0, 0.12 * up - 0.03, 0, 0, 0, 0],
        spine: [-7, 0, 0],
        head: [-14, 0, 4 * wave(t)],
        R: arm('shoulder', [0.2, 1.42, 0.1], [0, 1, 0], [0, 0, 1], FIST, [1, 0, -0.2]),
        L: onHip(),
        footL: [0.12, 0.12 * up, 0, 20, 34 * up],
        footR: [0.12, 0.12 * up, 0, 20, 34 * up],
      };
    },
  },
  hero: {
    seconds: 5,
    view: { yaw: 12 },
    at: (t) => ({
      hips: [0, -0.03, 0, 0, 0, 0],
      spine: [-5 - wave(t), 0, 0],
      head: [-5, 14, 0],
      ...both(arm('hip', [0.5, 0.55, 0.05], [-0.75, -0.35, 0.4], [-0.5, 0, -0.85], FIST, [1, 0.1, -0.35])), // prettier-ignore
      footL: [0.17, 0, 0, 22, 0],
      footR: [0.17, 0, 0, 22, 0],
    }),
  },
  guard: {
    seconds: 1.5,
    still: 0,
    view: { yaw: 24 },
    at: (t) => {
      const jab = Math.max(0, wave(t, 1, -0.1)) ** 3;
      return {
        hips: [0, -0.1 + 0.015 * wave(t, 2), 0, -24, 5, 0],
        spine: [8, 6 + 18 * jab, 0],
        head: [-6, 16 - 14 * jab, 0],
        L: guardArm(0.95, 0.05),
        R: arm('shoulder', [-0.12 - 0.12 * jab, 0.05 + 0.1 * jab, 0.62 + 0.88 * jab], [-0.25 * (1 - jab), 0.9 * (1 - jab), 0.45 + 0.6 * jab], [-0.75, -0.6 * jab, -0.5 * (1 - jab)], FIST, [0.6, -1 + 0.7 * jab, 0]), // prettier-ignore
        footL: [0.06, 0, 0.26, 14, 0],
        footR: [0.12, 0, -0.28, 34, 14 + 16 * jab],
      };
    },
  },
  kick: {
    seconds: 1.9,
    still: 0.5,
    view: { yaw: 52, y: 0.56, span: 1.34 },
    at: (t) => {
      const k = Math.min(1, pulse(t) * 1.35) ** 1.6;
      return {
        hips: [0, -0.08 + 0.05 * k, -0.06 * k, -10 * k, -20 * k, 0],
        spine: [6 - 10 * k, 0, 0],
        head: [-4 + 22 * k, 6, 0],
        L: guardArm(0.7),
        R: arm('shoulder', [0.1 + 0.55 * k, -0.05 - 0.7 * k, 0.65 - 0.95 * k], [0, mix(0.9, -0.6, k), 0.45 - 0.8 * k], [-0.8, 0, -0.4], FIST, [0.6, -0.8, -0.5]), // prettier-ignore
        footL: [-0.02, 0, 0.04, 20, 0],
        footR: [mix(0.08, -0.04, k), 1.02 * k, mix(-0.2, 0.86, k), 6, mix(14, -38, k)],
      };
    },
  },
  landing: {
    seconds: 4,
    view: { yaw: 30, y: 0.34, span: 0.98 },
    at: (t) => ({
      hips: [0, -0.62 + 0.006 * wave(t), -0.08, 0, 34, 0],
      spine: [38, 8, 0],
      head: [-52, -6, 0],
      R: arm('shoulder', [0.02, -0.3, 1.5], [0, -0.2, 1], [-0.8, 0.5, 0], FIST, [1, 0.3, 0]),
      L: arm('shoulder', [0.98, 0.55, -0.72], [0.6, 0.45, -0.6], [0, -1, 0], OPEN, [0.4, 0.4, -1]),
      footL: [0.18, 0, 0.36, 24, 0],
      footR: [0.12, 0.09, -0.5, 10, 62],
    }),
  },
  'power-up': {
    seconds: 1,
    still: 0.25,
    at: (t) => ({
      hips: [0.004 * wave(t, 6), -0.17 + 0.012 * wave(t, 2), 0, 0, 6, 0],
      spine: [-7, 0, 0],
      head: [-15, 1.2 * wave(t, 5), 0],
      shrug: [0.35, 0.35],
      ...both(arm('shoulder', [0.62, -0.82 + 0.02 * wave(t, 6), 0.42], [-0.35, 0.75, 0.6], [-0.3, 0.6, -0.8], FIST, [0.8, -1, -0.5])), // prettier-ignore
      footL: [0.26, 0, 0, 30, 0],
      footR: [0.26, 0, 0, 30, 0],
    }),
  },
  fly: {
    seconds: 3.4,
    view: { yaw: 34, y: 0.72, span: 1.42 },
    at: (t) => {
      const y = 0.42 + 0.06 * wave(t);
      return {
        hips: [0, y, 0, 0, 24, 0],
        spine: [-8, 0, 0],
        head: [-24, 0, 0],
        R: arm('shoulder', [0.3, 1.42, 0.5], [0, 1, 0.3], [-0.4, -0.6, 0.6], FIST, [1, -0.2, 0]),
        L: arm(
          'shoulder',
          [0.4, -1.3, -0.42],
          [0.2, -1, -0.3],
          [-0.9, 0, -0.2],
          FIST,
          [0.6, 0, -1],
        ),
        footL: [-0.04, y + 0.12, -0.44, 6, 72],
        footR: [-0.02, y + 0.36, -0.2 + 0.03 * wave(t), 8, 64],
      };
    },
  },
  blade: {
    seconds: 4,
    view: { yaw: 30 },
    at: (t) => ({
      hips: [0, -0.2 + 0.01 * wave(t), 0, -18, 6, 0],
      spine: [6, -8, 0],
      head: [-6, 24, 0],
      R: arm('shoulder', [0.52, 0.5, 0.35], [-0.35, 0.85, 0.4], [-0.6, -0.2, 0.75], HOLD, [1, -0.4, -0.3]), // prettier-ignore
      L: arm('chest', [0.35, 0.1, 1.0], [0.1, 0.7, 0.8], [-0.3, -0.4, 0.9], FLAT, [1, -0.6, 0]),
      footL: [0.1, 0, 0.42, 14, 0],
      footR: [0.2, 0, -0.34, 48, 10],
    }),
  },
};

export const moveAt = (id: string, t: number): FigurePose => ({ ...STAND, ...MOVES[id]!.at(t) });
export const stillOf = (id: string) => MOVES[id]!.still ?? 0;
export const moveFace = (face: string) => face as AvatarExpression;

/** The mouth of someone speaking: syllables of different length, with small pauses. */
export function speak(face: FaceWeights, s: number): FaceWeights {
  const word = Math.max(0, Math.sin(s * 2.1) + 0.75);
  const open = Math.min(1, word) * (0.28 + 0.24 * Math.sin(s * 13) + 0.12 * Math.sin(s * 21.7));
  const round = Math.max(0, Math.sin(s * 5.3)) * Math.min(1, word) * 0.35;
  return {
    ...face,
    'mouth-open': Math.max(0, open),
    'mouth-pursing': round,
    'mouth-corner-puller': (face['mouth-corner-puller'] ?? 0) * 0.6,
  };
}
