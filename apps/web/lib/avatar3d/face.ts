/** Expression units in the face packs, in this order (scripts/avatar3d/body.py). */
export const FACE_UNITS = [
  'eye-left-closure', 'eye-right-closure', 'eye-left-opened-up', 'eye-right-opened-up',
  'eye-left-slit', 'eye-right-slit',
  'eyebrows-left-down', 'eyebrows-right-down', 'eyebrows-left-extern-up',
  'eyebrows-right-extern-up', 'eyebrows-left-inner-up', 'eyebrows-right-inner-up',
  'mouth-corner-puller', 'mouth-open', 'mouth-depression', 'mouth-elevation',
  'mouth-part-later', 'mouth-protusion', 'mouth-pursing', 'mouth-retraction',
  'mouth-upward-retraction', 'mouth-compression',
  'nose-compression', 'nose-left-elevation', 'nose-right-elevation',
] as const; // prettier-ignore
export type FaceUnit = (typeof FACE_UNITS)[number];
export type FaceWeights = Partial<Record<FaceUnit, number>>;
