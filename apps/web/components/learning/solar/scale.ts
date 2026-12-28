import type { Vec } from '@/lib/solar-sky';
import { solarBody } from '@sampledge/contracts';

/**
 * The two ways of looking (docs/solar-system.md → Two scales).
 *
 * `real` = 1, true to scale: every size and every distance shrinks by the same factor. Planets are
 * then specks in a huge emptiness, which is how it really is, so they carry markers.
 * `real` = 0, overview: distances are squeezed and balls enlarged so all of them can be seen. The
 * direction of everything as seen from the Sun is right in both. Screens say which one is shown.
 */
export const NEAR_UNIT = 23;
export const SQUEEZE = 0.56;
export const REAL_UNIT = 100;
const AU_KM = 149_597_870.7;

/** Units from the Sun for a distance in AU. */
export const shownFar = (au: number, real: number) =>
  Math.exp((1 - real) * (Math.log(NEAR_UNIT) + SQUEEZE * Math.log(Math.max(au, 1e-9))) + real * Math.log(REAL_UNIT * Math.max(au, 1e-9))); // prettier-ignore
/** From the plane of Earth's orbit to the scene: north is up. */
export function shownPlace(v: Vec, real: number): Vec {
  const r = Math.hypot(...v);
  if (r < 1e-9) return [0, 0, 0];
  const k = shownFar(r, real) / r;
  return [v[0] * k, v[2] * k, -v[1] * k];
}
const overviewSize = (id: string): number => {
  const b = solarBody(id)!;
  if (b.kind === 'star') return 6.2;
  const s = 1.15 * (b.radius / 6371) ** 0.5;
  return b.kind === 'planet' ? s : Math.max(b.kind === 'moon' ? 0.09 : 0.3, s * (b.kind === 'moon' ? 0.5 : 1)); // prettier-ignore
};
const mix = (a: number, b: number, k: number) => Math.exp(Math.log(a) * (1 - k) + Math.log(b) * k);
/** Units for the radius of a ball. */
export const shownSize = (id: string, real: number) =>
  mix(overviewSize(id), (solarBody(id)!.radius / AU_KM) * REAL_UNIT, real);
/** Units between a moon and its planet: in the overview only the order of the moons is right. */
export function shownMoon(id: string, au: number, real: number): number {
  const b = solarBody(id)!;
  const planet = solarBody(b.parent!)!;
  const radii = (au * AU_KM) / planet.radius;
  const rings = planet.id === 'saturn' ? 1.35 : 0;
  const near = overviewSize(planet.id) * (1.25 + rings + 0.42 * Math.log(Math.max(1.2, radii)));
  return mix(near, au * REAL_UNIT, real);
}
