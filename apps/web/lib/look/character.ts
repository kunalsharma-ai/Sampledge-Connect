import type { Character } from '@sampledge/contracts';
import { person } from './body';

/** One round: a step with each foot. */
export const WALK_SECONDS = 1.1;
/** The moment with the feet far apart. */
const WALK_STILL = 0.25;

export type CharacterCrop = 'full' | 'face' | 'half' | 'body' | 'legs' | 'feet';

/** A saved character as a drawing. `bare` leaves the shadow out, for see-through pictures. */
export function characterSvg(
  c: Character,
  {
    crop = 'full',
    bare = false,
    step,
  }: {
    crop?: CharacterCrop;
    bare?: boolean;
    /** Walking instead of the pose: where in one round of two steps, from 0 to 1. */
    step?: number;
  } = {},
): string {
  return person({
    ...c,
    hatc: c.hatc,
    specs: c.wear,
    specc: c.wearc,
    // The jacket slot of the anime portraits; nothing here.
    wear: 'none',
    cloth: c.hc,
    wc: c.hatc,
    ac: c.hatc,
    acc: 'none',
    accs: [
      [c.neck, c.neckc],
      [c.wrist, c.wristc],
      [c.back, c.backc],
    ],
    hoc: c.holdc,
    crop,
    bare,
    // The walking pose is one moment of the walk, so it starts without a jump.
    step: step ?? (c.pose === 'walk' ? WALK_STILL : undefined),
  });
}
