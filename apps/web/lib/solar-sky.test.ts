import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SOLAR_BODIES, SPACE_MISSIONS, SPACE_PLACES, solarBody } from '@sampledge/contracts';
import { SPACE_PHOTOS } from '../components/learning/solar/maps';
import {
  SKY_FROM,
  SKY_TO,
  axisOf,
  distanceBetween,
  distanceCurve,
  lengthOf,
  placeOf,
} from './solar-sky';

/** Moments astronomers agree on, looked up outside this code (docs/solar-system.md → Positions). */
const au = (a: string, b: string, at: string) => distanceBetween(a, b, Date.parse(at)).au;
describe('where the planets are', () => {
  it.each([
    ['Mars nearest in about 60,000 years', 'earth', 'mars', '2003-08-27T09:51Z', 0.37272],
    ['Earth nearest to the Sun in 2026', 'sun', 'earth', '2026-01-03T17:16Z', 0.9833],
    ['Earth farthest from the Sun in 2026', 'sun', 'earth', '2026-07-06T17:31Z', 1.01664],
    ['Venus in front of the Sun in 2012', 'earth', 'venus', '2012-06-06T01:29Z', 0.28871],
    ['Jupiter nearest in 59 years', 'earth', 'jupiter', '2022-09-26T02:00Z', 3.9526],
    ['Pluto nearest to the Sun', 'sun', 'pluto', '1989-09-05T00:00Z', 29.658],
  ])('%s', (_, a, b, at, real) => {
    expect(Math.abs(au(a, b, at) / real - 1)).toBeLessThan(0.001);
  });
  it('the Moon at its nearest of 2016, and in line with the Sun at an eclipse', () => {
    expect(distanceBetween('earth', 'moon', Date.parse('2016-11-14T11:23Z')).km).toBeCloseTo(
      356_509,
      -3,
    );
    const t = Date.parse('2024-04-08T18:18Z');
    const [e, m] = [placeOf('earth', t), placeOf('moon', t)];
    const toMoon = m.map((x, i) => x - e[i]!);
    const cos = -e.reduce((s, x, i) => s + x * toMoon[i]!, 0) / lengthOf(e) / Math.hypot(...toMoon);
    expect((Math.acos(cos) * 180) / Math.PI).toBeLessThan(1);
  });
  it('comets pass the Sun on the day they are known for', () => {
    const h = au('sun', 'halley', '1986-02-09T11:00Z');
    // One fixed path for a comet that Jupiter pulls about: near, not exact, and labelled so.
    expect(h).toBeCloseTo(0.587, 1);
    expect(au('sun', 'halley', '1986-01-25T00:00Z')).toBeGreaterThan(h);
    expect(au('sun', 'halley', '1986-02-25T00:00Z')).toBeGreaterThan(h);
  });
  it('every body stays between its nearest and farthest point, at any time shown', () => {
    for (const b of SOLAR_BODIES)
      for (let i = 0; b.range && !b.parent && i <= 40; i++) {
        const km = distanceBetween('sun', b.id, SKY_FROM + ((SKY_TO - SKY_FROM) * i) / 40).km / 1e6;
        expect(km, b.id).toBeGreaterThan(b.range[0] * 0.985);
        expect(km, b.id).toBeLessThan(b.range[1] * 1.015);
      }
  });
  it('says how exact a distance is, and gives light its time', () => {
    const d = distanceBetween('earth', 'mars', Date.UTC(2027, 0, 1));
    expect(d.exact).toBe('model');
    expect(distanceBetween('earth', 'ceres', Date.UTC(2027, 0, 1)).exact).toBe('ellipse');
    expect(d.light).toBeCloseTo(d.km / 299_792.458, 6);
    expect(d.miles).toBeCloseTo(d.km / 1.609344, 3);
    const c = distanceCurve('earth', 'mars', Date.UTC(2003, 7, 27));
    expect(new Date(c.near.t).getUTCFullYear()).toBe(2003);
    expect(c.near.au).toBeLessThan(0.375);
  });
  it('axes lean by the angle in the facts', () => {
    const t = Date.UTC(2026, 0, 1);
    for (const id of ['earth', 'mars', 'jupiter', 'saturn', 'neptune']) {
      const pole = axisOf(id, t).north;
      // The normal of its path, from two places on it.
      const [p, q] = [placeOf(id, t), placeOf(id, t + solarBody(id)!.year! * 864e5 * 0.24)];
      const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      const cos = n.reduce((s, x, i) => s + x * pole[i]!, 0) / Math.hypot(...n);
      expect((Math.acos(cos) * 180) / Math.PI, id).toBeCloseTo(solarBody(id)!.lean!, 0);
    }
  });
});

it('has a file and a page for every NASA picture', () => {
  const pages = new Set([...SPACE_PLACES, ...SPACE_MISSIONS].map((p) => p.id));
  for (const [id, p] of Object.entries(SPACE_PHOTOS)) {
    expect(pages, id).toContain(id);
    const file = new URL(`../public/learn/solar/photos/${p.file ?? id}.webp`, import.meta.url);
    expect(existsSync(file), id).toBe(true);
  }
});
