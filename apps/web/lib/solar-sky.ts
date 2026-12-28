import {
  Body,
  GeoMoon,
  HelioVector,
  JupiterMoons,
  RotationAxis,
  type AstroTime,
  MakeTime,
  type Vector,
} from 'astronomy-engine';
import { SOLAR_BODIES, SOLAR_ORBITS, solarBody, type SolarBody } from '@sampledge/contracts';

/**
 * Where things are in the solar system on a date (docs/solar-system.md → Positions). The Sun, the
 * planets, Pluto, our Moon and Jupiter's four large moons come from Astronomy Engine (VSOP87 and
 * related models, within about one arcminute). Dwarf planets, asteroids and comets follow a fixed
 * ellipse from JPL's elements. Vectors are in AU, seen from the Sun, in the plane of Earth's orbit.
 */
export type Vec = [number, number, number];
/** How far a position can be trusted; every distance on screen says which one it is. */
export type Exactness = 'model' | 'ellipse' | 'parent';

/** The models are made for these years; the clock and the calculator stay inside them. */
export const SKY_FROM = Date.UTC(1900, 0, 1);
export const SKY_TO = Date.UTC(2100, 0, 1);
export const AU_KM = 149_597_870.7;
export const LIGHT_KM_S = 299_792.458;
export const MILE_KM = 1.609344;
const DAY = 86_400_000;
const RAD = Math.PI / 180;
const J2000 = Date.UTC(2000, 0, 1, 12);

const TILT = 23.4392911 * RAD;
const C = Math.cos(TILT);
const S = Math.sin(TILT);
/** From Earth's equator of the year 2000 to the plane of Earth's orbit. */
export const toPlane = (x: number, y: number, z: number): Vec => [x, y * C + z * S, z * C - y * S];
const plane = (v: Vector) => toPlane(v.x, v.y, v.z);
export const plus = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const lengthOf = (v: Vec) => Math.hypot(...v);

const MODEL: Record<string, Body> = {
  sun: Body.Sun, mercury: Body.Mercury, venus: Body.Venus, earth: Body.Earth, mars: Body.Mars,
  jupiter: Body.Jupiter, saturn: Body.Saturn, uranus: Body.Uranus, neptune: Body.Neptune,
  pluto: Body.Pluto,
}; // prettier-ignore
const GALILEAN = ['io', 'europa', 'ganymede', 'callisto'] as const;
const isGalilean = (id: string): id is (typeof GALILEAN)[number] =>
  (GALILEAN as readonly string[]).includes(id);

export const exactness = (id: string): Exactness =>
  id in MODEL || id === 'moon' || isGalilean(id) ? 'model' : id in SOLAR_ORBITS ? 'ellipse' : 'parent'; // prettier-ignore

/** Kepler's equation, by Newton's method; works for the long ellipses of comets too. */
export function eccentric(m: number, e: number): number {
  const mean = Math.atan2(Math.sin(m), Math.cos(m));
  let x = e > 0.8 ? Math.PI * Math.sign(mean || 1) : mean;
  for (let i = 0; i < 40; i++) {
    const d = (x - e * Math.sin(x) - mean) / (1 - e * Math.cos(x));
    x -= d;
    if (Math.abs(d) < 1e-12) break;
  }
  return x;
}
function onEllipse(id: string, ms: number): Vec {
  const o = SOLAR_ORBITS[id]!;
  const n = 0.9856076686 / o.a ** 1.5; // degrees a day
  const x = eccentric((o.m + n * ((ms - Date.parse(o.epoch)) / DAY)) * RAD, o.e);
  const p = o.a * (Math.cos(x) - o.e);
  const q = o.a * Math.sqrt(1 - o.e * o.e) * Math.sin(x);
  const [cw, sw, cn, sn, ci, si] = [o.peri, o.node, o.i].flatMap((d) => [Math.cos(d * RAD), Math.sin(d * RAD)]) as [number, number, number, number, number, number]; // prettier-ignore
  return [
    p * (cw * cn - sw * sn * ci) - q * (sw * cn + cw * sn * ci),
    p * (cw * sn + sw * cn * ci) - q * (sw * sn - cw * cn * ci),
    p * (sw * si) + q * (cw * si),
  ];
}

export interface Axis {
  north: Vec;
  /** Where the equator crosses Earth's equator plane: the zero of `spin`. */
  node: Vec;
  /** Degrees the ball has turned. */
  spin: number;
}
/** The real axis and turn of a body; for the ones without a model, upright on its own path. */
export function axisOf(id: string, ms: number): Axis {
  const key = id === 'moon' ? Body.Moon : MODEL[id];
  if (key) {
    const a = RotationAxis(key, new Date(ms));
    const ra = (a.ra * 15 + 90) * RAD;
    return { north: plane(a.north), node: toPlane(Math.cos(ra), Math.sin(ra), 0), spin: a.spin };
  }
  const b = solarBody(id);
  const parent = b?.parent ? axisOf(b.parent, ms) : null;
  // Large moons keep one face to their planet, so they turn once per trip.
  const hours = parent && b?.period ? b.period * 24 : (b?.spin ?? 24);
  return {
    north: parent?.north ?? [0, 0, 1],
    node: parent?.node ?? [1, 0, 0],
    spin: ((((ms - J2000) / 3.6e6 / hours) % 1) * 360 + (parent ? 180 : 0)) % 360,
  };
}
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** A moon seen from its planet, in AU. */
export function moonFrom(b: SolarBody, ms: number): Vec {
  const t = MakeTime(new Date(ms));
  if (b.id === 'moon') return plane(GeoMoon(t));
  if (isGalilean(b.id)) {
    const m = JupiterMoons(t)[b.id];
    return toPlane(m.x, m.y, m.z);
  }
  // The right size, period and plane; where on the circle it is today is only an illustration.
  const { north, node } = axisOf(b.parent!, ms);
  const tilt = (b.incl ?? 0) * RAD;
  const side = cross(north, node);
  const up: Vec = [0, 1, 2].map((i) => side[i]! * Math.cos(tilt) + north[i]! * Math.sin(tilt)) as Vec; // prettier-ignore
  const turn = ((ms - J2000) / DAY / b.period!) * 2 * Math.PI;
  const r = b.from! / AU_KM;
  return [0, 1, 2].map((i) => r * (node[i]! * Math.cos(turn) + up[i]! * Math.sin(turn))) as Vec;
}

/** AU from the centre of the Sun. */
export function placeOf(id: string, ms: number, at?: AstroTime): Vec {
  if (id === 'sun') return [0, 0, 0];
  const model = MODEL[id];
  if (model) return plane(HelioVector(model, at ?? MakeTime(new Date(ms))));
  if (id in SOLAR_ORBITS) return onEllipse(id, ms);
  const b = solarBody(id)!;
  return plus(placeOf(b.parent!, ms), moonFrom(b, ms));
}

/**
 * Moments along one whole trip with `ms` in the middle. For an ellipse they lie close together where
 * the body is fast, so that the long path of a comet stays round near the Sun.
 */
export function tripTimes(id: string, ms: number, n: number): number[] {
  const year = yearOf(id) * DAY;
  const part = (i: number) => i / (n - 1) - 0.5;
  const o = SOLAR_ORBITS[id];
  if (!o) return Array.from({ length: n }, (_, i) => ms + part(i) * year);
  const mean = o.m * RAD + ((ms - Date.parse(o.epoch)) / year) * 2 * Math.PI;
  const now = eccentric(mean, o.e);
  const at = now - o.e * Math.sin(now);
  return Array.from({ length: n }, (_, i) => {
    const x = now + part(i) * 2 * Math.PI;
    return ms + ((x - o.e * Math.sin(x) - at) / (2 * Math.PI)) * year;
  });
}

/** Days for one trip round the Sun. */
export const yearOf = (id: string) => {
  const o = SOLAR_ORBITS[id];
  return o ? 365.256898 * o.a ** 1.5 : (solarBody(id)?.year ?? 365.25);
};

export interface Distance {
  km: number;
  au: number;
  miles: number;
  /** Seconds light needs for it. */
  light: number;
  exact: Exactness;
}
/** Between the centres of two bodies at one moment. */
export function distanceBetween(a: string, b: string, ms: number): Distance {
  const [p, q] = [placeOf(a, ms), placeOf(b, ms)];
  const au = lengthOf([p[0] - q[0], p[1] - q[1], p[2] - q[2]]);
  const km = au * AU_KM;
  const worst = [exactness(a), exactness(b)];
  return {
    km,
    au,
    miles: km / MILE_KM,
    light: km / LIGHT_KM_S,
    exact: worst.includes('parent') ? 'parent' : worst.includes('ellipse') ? 'ellipse' : 'model',
  };
}
/** What the calculator offers. Moons without a model of their own are left out. */
export const MEASURED = SOLAR_BODIES.filter((b) => exactness(b.id) !== 'parent' && b.kind !== 'comet').map((b) => b.id); // prettier-ignore

/** The distance over the two years around a date: how it changes, with the nearest and farthest. */
export function distanceCurve(a: string, b: string, ms: number, points = 120, span = 730) {
  const from = Math.max(SKY_FROM, Math.min(SKY_TO - span * DAY, ms - (span / 2) * DAY));
  const list = Array.from({ length: points + 1 }, (_, i) => {
    const t = from + (i / points) * span * DAY;
    return { t, au: distanceBetween(a, b, t).au };
  });
  const by = [...list].sort((x, y) => x.au - y.au);
  return { list, near: by[0]!, far: by.at(-1)! };
}
