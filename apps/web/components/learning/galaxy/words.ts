import { holeRadius, type GalaxyThing } from '@sampledge/contracts';

/** Eye distances from a black hole, in its radii, at both ends of the slider. */
export const FAR = 34;
export const NEAR = 6.5;
export const holeAway = (t: number) => Math.exp(Math.log(FAR) + (Math.log(NEAR) - Math.log(FAR)) * t); // prettier-ignore

/** 2 figures and a word: 1.2 million km. */
export function kmText(km: number) {
  const [n, word] = km >= 1e9 ? [km / 1e9, ' billion'] : km >= 1e6 ? [km / 1e6, ' million'] : [km, '']; // prettier-ignore
  return `${Number(n.toPrecision(2)).toLocaleString('en')}${word} km`;
}
export const farText = (t: GalaxyThing, part: number) => kmText(holeAway(part) * holeRadius(t.suns ?? 1)); // prettier-ignore

/** Which of its steps a thing shows at a place on the slider. */
export function stepAt(t: GalaxyThing, part: number) {
  if (!t.steps) return 0;
  const n = t.steps.length;
  // One star after the other, each at its own place on the slider.
  if (t.id === 'sizes') return Math.round(part * (n - 1));
  if (t.stars) return part < 0.1 ? 0 : part < 0.85 ? 1 : 2;
  return Math.min(n - 1, Math.floor(part * n));
}
