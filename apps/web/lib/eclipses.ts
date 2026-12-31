import {
  Body, GeoMoon, GeoVector, MakeTime, NextGlobalSolarEclipse, NextLunarEclipse,
  SearchGlobalSolarEclipse, SearchLunarEclipse,
} from 'astronomy-engine'; // prettier-ignore
import { AU_KM, SKY_TO, axisOf, lengthOf, toPlane, type Vec } from './solar-sky';

/**
 * Eclipses, calculated on the device (docs/solar-system.md → Eclipses). Astronomy Engine finds them;
 * the shadows are the light of the real Sun behind the real Moon. Vectors are seen from the centre of
 * the Earth, in Earth radii, in the plane of Earth's orbit.
 */
export const EARTH_KM = 6378.14;
const MIN = 60_000;
export const SUN_R = 695_700 / EARTH_KM;
export const MOON_R = 1737.4 / EARTH_KM;
/** Air makes the Earth's shadow a little wider than its ground. */
export const SHADE_R = 6459 / EARTH_KM;

export type EclipseType = 'total' | 'annular' | 'partial' | 'penumbral';
export interface Eclipse {
  id: string;
  kind: 'solar' | 'lunar';
  type: EclipseType;
  peak: number;
  from: number;
  to: number;
  /** Solar: where the Sun is covered most, [lat, lon]. */
  at?: [number, number];
  /** Share of the disc that is covered or in full shadow at the most, 0 to 1. */
  covered: number;
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (a: Vec) => times(a, 1 / lengthOf(a));
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; // prettier-ignore

/** The Sun, as its light arrives, and the Moon. */
export function sunAndMoon(ms: number): { sun: Vec; moon: Vec } {
  const t = MakeTime(new Date(ms));
  const [s, m] = [GeoVector(Body.Sun, t, true), GeoMoon(t)];
  const k = AU_KM / EARTH_KM;
  return { sun: times(toPlane(s.x, s.y, s.z), k), moon: times(toPlane(m.x, m.y, m.z), k) };
}

/** Share of one disc behind another: their radii and distance, all as angles. */
export function hidden(sun: number, moon: number, apart: number): number {
  if (apart >= sun + moon) return 0;
  if (apart <= Math.abs(moon - sun)) return moon >= sun ? 1 : (moon / sun) ** 2;
  const a = Math.acos(Math.max(-1, Math.min(1, (apart ** 2 + sun ** 2 - moon ** 2) / (2 * apart * sun)))); // prettier-ignore
  const b = Math.acos(Math.max(-1, Math.min(1, (apart ** 2 + moon ** 2 - sun ** 2) / (2 * apart * moon)))); // prettier-ignore
  const kite = 0.5 * Math.sqrt(Math.max(0, (-apart + sun + moon) * (apart + sun - moon) * (apart - sun + moon) * (apart + sun + moon))); // prettier-ignore
  return (sun * sun * a + moon * moon * b - kite) / (Math.PI * sun * sun);
}

export interface SunSeen {
  /** Radii of both discs in degrees, and where the Moon stands seen from the Sun's middle (right, up). */
  sun: number;
  moon: number;
  x: number;
  y: number;
  covered: number;
  /** Is the Sun above the horizon there? */
  up: boolean;
}
/** The Sun and the Moon in the sky of a point on the ground. */
export function sunFrom(at: [number, number], ms: number): SunSeen {
  const { sun, moon } = sunAndMoon(ms);
  const p = pointOf(at, ms);
  const [s, m] = [minus(sun, p), minus(moon, p)];
  const deg = 180 / Math.PI;
  const rs = Math.asin(SUN_R / lengthOf(s));
  const rm = Math.asin(MOON_R / lengthOf(m));
  const [us, um] = [unit(s), unit(m)];
  const side = unit(cross(us, p));
  const high = cross(side, us);
  const d = minus(um, us);
  return {
    sun: rs * deg, moon: rm * deg, x: dot(d, side) * deg, y: dot(d, high) * deg,
    covered: hidden(rs, rm, lengthOf(d)), up: dot(us, p) > -0.015,
  }; // prettier-ignore
}

/** A place on the ground, turned with the Earth. */
export function pointOf([lat, lon]: [number, number], ms: number): Vec {
  const { north, node, spin } = axisOf('earth', ms);
  const a = ((lon + spin) * Math.PI) / 180;
  const b = (lat * Math.PI) / 180;
  const east = cross(north, node);
  return add(times(add(times(node, Math.cos(a)), times(east, Math.sin(a))), Math.cos(b)), times(north, Math.sin(b))); // prettier-ignore
}
export function groundOf(p: Vec, ms: number): [number, number] {
  const { north, node, spin } = axisOf('earth', ms);
  const u = unit(p);
  const deg = 180 / Math.PI;
  const lon = Math.atan2(dot(u, cross(north, node)), dot(u, node)) * deg - spin;
  return [Math.asin(dot(u, north)) * deg, ((((lon + 180) % 360) + 360) % 360) - 180];
}

/** The middle line of the Moon's shadow: how near it passes the Earth's centre, and where it lands. */
export function shadowOnEarth(ms: number) {
  const { sun, moon } = sunAndMoon(ms);
  const d = unit(minus(moon, sun));
  const near = add(moon, times(d, -dot(moon, d)));
  const miss = lengthOf(near);
  const lands = miss < 1 ? add(near, times(d, -Math.sqrt(1 - miss * miss))) : null;
  // Part shadow at the distance of the Earth: lines from one edge of the Sun past the other edge of the Moon.
  const away = lengthOf(minus(sun, moon));
  const wide = MOON_R + (lengthOf(moon) * (SUN_R + MOON_R)) / away;
  return { sun, moon, d, near, miss, lands, wide };
}
/** The Earth's shadow where the Moon is: radii of full and part shadow, and the Moon's distance from its middle. */
export function shadowAtMoon(ms: number) {
  const { sun, moon } = sunAndMoon(ms);
  const d = times(unit(sun), -1);
  const along = dot(moon, d);
  const off = minus(moon, times(d, along));
  const far = lengthOf(sun);
  return {
    sun, moon, d, along, off,
    full: SHADE_R - (along * (SUN_R - SHADE_R)) / far,
    part: SHADE_R + (along * (SUN_R + SHADE_R)) / far,
  }; // prettier-ignore
}

const name = (kind: string, ms: number) => `${kind}:${new Date(ms).toISOString().slice(0, 10)}`;
function solar(e: ReturnType<typeof SearchGlobalSolarEclipse>): Eclipse {
  const peak = +e.peak.date;
  const touches = (ms: number) => {
    const s = shadowOnEarth(ms);
    return s.miss < 1 + s.wide;
  };
  let [from, to] = [peak, peak];
  while (touches(from - MIN) && peak - from < 240 * MIN) from -= MIN;
  while (touches(to + MIN) && to - peak < 240 * MIN) to += MIN;
  const at: [number, number] =
    e.latitude !== undefined && e.longitude !== undefined
      ? [e.latitude, e.longitude]
      : groundOf(shadowOnEarth(peak).near, peak);
  return { id: name('solar', peak), kind: 'solar', type: e.kind as EclipseType, peak, from, to, at, covered: e.obscuration ?? sunFrom(at, peak).covered }; // prettier-ignore
}
function lunar(e: ReturnType<typeof SearchLunarEclipse>): Eclipse {
  const peak = +e.peak.date;
  return { id: name('lunar', peak), kind: 'lunar', type: e.kind as EclipseType, peak, from: peak - e.sd_penum * MIN, to: peak + e.sd_penum * MIN, covered: e.obscuration }; // prettier-ignore
}

/** The next `n` eclipses that are not over at `ms`, first one first. */
export function eclipsesAfter(ms: number, n: number): Eclipse[] {
  const start = new Date(ms - 6 * 60 * MIN);
  const out: Eclipse[] = [];
  let s = SearchGlobalSolarEclipse(start);
  let l = SearchLunarEclipse(start);
  while (out.length < n) {
    const sun = +s.peak.date < +l.peak.date;
    const e = sun ? solar(s) : lunar(l);
    if (e.peak > SKY_TO) break;
    if (e.to >= ms) out.push(e);
    if (sun) s = NextGlobalSolarEclipse(s.peak);
    else l = NextLunarEclipse(l.peak);
  }
  return out;
}
/** One of them again from its id, as it stands in a saved place. */
export function eclipseOf(id: string): Eclipse | undefined {
  const day = /^(?:solar|lunar):(\d{4}-\d\d-\d\d)$/.exec(id)?.[1];
  const ms = day ? Date.parse(`${day}T00:00:00Z`) : NaN;
  if (Number.isNaN(ms) || ms > SKY_TO || ms < Date.UTC(1900, 0, 2)) return undefined;
  return eclipsesAfter(ms, 2).find((e) => e.id === id);
}

/** Share of the Moon inside the full shadow of the Earth. */
export const moonCovered = (ms: number) => {
  const s = shadowAtMoon(ms);
  return hidden(MOON_R, s.full, lengthOf(s.off));
};
/**
 * The best moment of an eclipse in one place, or null when the Sun (or the Moon) is below the horizon
 * all the time or nothing of it is covered. A penumbral eclipse counts with 0: the Moon only gets greyer.
 */
export function seenFrom(e: Eclipse, at: [number, number]): { ms: number; covered: number } | null {
  let best: { ms: number; covered: number } | null = null;
  const dark = (ms: number) => {
    const s = shadowAtMoon(ms);
    return s.part + MOON_R - lengthOf(s.off);
  };
  let deep = 0;
  for (let ms = e.from; ms <= e.to; ms += 2 * MIN) {
    if (e.kind === 'solar') {
      const x = sunFrom(at, ms);
      if (x.up && x.covered > (best?.covered ?? 0.001)) best = { ms, covered: x.covered };
      continue;
    }
    const p = pointOf(at, ms);
    if (dot(unit(minus(sunAndMoon(ms).moon, p)), p) < -0.015) continue;
    const d = dark(ms);
    if (d > deep) [deep, best] = [d, { ms, covered: moonCovered(ms) }];
  }
  return best;
}
