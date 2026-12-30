import type { Character } from '@sampledge/contracts';
import { person } from './body';

export type CharacterCrop = 'full' | 'face' | 'half' | 'body' | 'legs' | 'feet';

/** A saved character as a drawing. `bare` leaves the shadow out, for see-through pictures. */
export function characterSvg(
  c: Character,
  { crop = 'full', bare = false }: { crop?: CharacterCrop; bare?: boolean } = {},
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
  });
}
