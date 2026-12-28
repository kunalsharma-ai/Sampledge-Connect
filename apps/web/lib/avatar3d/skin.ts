import * as THREE from 'three';
import type { Avatar3dSpec } from '@sampledge/contracts';
import type { Assets, Catalog } from './figure';
import { skinMaterial } from './materials';

export interface SkinInfo {
  /** Average skin colour of the face, sRGB hex. */
  avg: string;
}

/** Which of the scanned skins fits this person: sex, age, and the closest tone to theirs. */
export function pickSkin(cat: Catalog, s: Avatar3dSpec) {
  const age = s.body.age < 42 ? 'young' : s.body.age < 62 ? 'middleage' : 'old';
  const sex = s.body.frame >= 0.5 ? 'female' : 'male';
  const want = new THREE.Color(s.skin.tone);
  const lum = (c: THREE.Color) => 0.3 * c.r + 0.6 * c.g + 0.1 * c.b;
  let best = '';
  let gap = Infinity;
  for (const [id, info] of Object.entries(cat.skins)) {
    if (!id.startsWith(`${age}_`) || !id.endsWith(`_${sex}`)) continue;
    const d = Math.abs(Math.log(lum(new THREE.Color(info.avg)) / Math.max(lum(want), 0.004)));
    if (d < gap) [best, gap] = [id, d];
  }
  return best;
}

/** Beards that cover the cheeks, and those that only need a shadow round the mouth. */
const FULL = new Set(['short', 'full', 'long', 'jawline']);
const LIP = new Set(['moustache', 'thick-moustache', 'circle', 'anchor']);
/** Hair so short that the scalp shows through. */
const CLOSE = new Set(['none', 'buzz', 'crew-cut', 'coils', 'high-top']);

export async function paintSkin(assets: Assets, cat: Catalog, s: Avatar3dSpec) {
  const id = pickSkin(cat, s);
  const [map, ...masks] = await Promise.all([
    assets.textures.get(`skin-${id}`),
    ...[1, 2, 3].map((n) => assets.textures.get(`paint-${n}`, false)),
  ]);
  const avg = new THREE.Color(cat.skins[id]!.avg);
  const want = new THREE.Color(s.skin.tone);
  // Most of the wanted tone; a little of the scan's own warmth keeps it from looking flat.
  const tint = new THREE.Color(want.r / avg.r, want.g / avg.g, want.b / avg.b);
  const { beard, beardColor } = s.face;
  return skinMaterial(map!, masks, tint, s.skin.tone, {
    lips: s.skin.lips,
    blush: s.skin.blush,
    shadow: s.skin.shadow,
    liner: s.skin.liner,
    freckles: s.skin.freckles,
    stubble: [
      Math.max(s.skin.stubble, FULL.has(beard) ? 0.8 : 0),
      s.hair.id === 'none' ? 0.45 : CLOSE.has(s.hair.id) ? 0.95 : 0,
      Math.max(s.skin.stubble, FULL.has(beard) || LIP.has(beard) ? 0.7 : 0),
    ],
    hair: beardColor ?? s.hair.color,
    bindi: s.skin.bindi,
  });
}
