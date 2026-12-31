import { describe, expect, it } from 'vitest';
import { eclipseOf, eclipsesAfter, groundOf, hidden, pointOf, shadowAtMoon, shadowOnEarth, seenFrom, sunFrom } from './eclipses'; // prettier-ignore

const at = (iso: string) => Date.parse(iso);
describe('eclipses', () => {
  it('finds the ones of 2027 and 2028 that are known elsewhere', () => {
    const list = eclipsesAfter(at('2027-01-01T00:00:00Z'), 10).map((e) => `${e.id} ${e.type}`);
    expect(list).toEqual([
      'solar:2027-02-06 annular', 'lunar:2027-02-20 penumbral', 'lunar:2027-07-18 penumbral',
      'solar:2027-08-02 total', 'lunar:2027-08-17 penumbral', 'lunar:2028-01-12 partial',
      'solar:2028-01-26 annular', 'lunar:2028-07-06 partial', 'solar:2028-07-22 total',
      'lunar:2028-12-31 total',
    ]); // prettier-ignore
  });
  it('puts the shadow of 2 August 2027 near Luxor, at the right minute', () => {
    const e = eclipseOf('solar:2027-08-02')!;
    expect(Math.abs(e.peak - at('2027-08-02T10:06:50Z'))).toBeLessThan(60_000);
    expect(e.at![0]).toBeCloseTo(25.5, 0);
    expect(e.at![1]).toBeCloseTo(33.2, 0);
    // Our own shadow lands where the library says.
    const [lat, lon] = groundOf(shadowOnEarth(e.peak).lands!, e.peak);
    expect(Math.abs(lat - e.at![0])).toBeLessThan(0.4);
    expect(Math.abs(lon - e.at![1])).toBeLessThan(0.4);
    expect(sunFrom(e.at!, e.peak)).toMatchObject({ covered: 1, up: true });
    // Part of it is seen for about five and a quarter hours somewhere on Earth.
    expect((e.to - e.from) / 3.6e6).toBeCloseTo(5.2, 0);
    // Dallas, 8 April 2024: total at 18:42 UTC, not an hour before.
    expect(sunFrom([32.78, -96.8], at('2024-04-08T18:42:30Z')).covered).toBe(1);
    expect(sunFrom([32.78, -96.8], at('2024-04-08T17:30:00Z')).covered).toBeLessThan(0.15);
  });
  it('takes the Moon through the shadow of the Earth', () => {
    const e = eclipseOf('lunar:2028-12-31')!;
    const s = shadowAtMoon(e.peak);
    expect(Math.hypot(...s.off) + 0.2724).toBeLessThan(s.full);
    const before = shadowAtMoon(e.from);
    expect(Math.hypot(...before.off) - 0.2724).toBeCloseTo(before.part, 1);
  });
  it('says what one place sees of it', () => {
    const e = eclipseOf('solar:2027-08-02')!;
    // Mumbai sees a part of it before sunset, Sydney sleeps.
    const mumbai = seenFrom(e, [19.08, 72.88])!;
    expect(mumbai.covered).toBeGreaterThan(0.1);
    expect(mumbai.covered).toBeLessThan(0.5);
    expect(seenFrom(e, [-33.87, 151.2])).toBeNull();
    const m = eclipseOf('lunar:2028-12-31')!;
    expect(seenFrom(m, [28.6, 77.2])!.covered).toBe(1);
    expect(seenFrom(m, [40.7, -74])).toBeNull();
  });
  it('goes from a place to a point and back, and knows what is covered', () => {
    const ms = at('2027-08-02T10:00:00Z');
    const [lat, lon] = groundOf(pointOf([-33.9, 151.2], ms), ms);
    expect([lat, lon].map((x) => +x.toFixed(6))).toEqual([-33.9, 151.2]);
    expect(hidden(1, 1, 2)).toBe(0);
    expect(hidden(1, 0.9, 0.05)).toBeCloseTo(0.81);
    expect(hidden(1, 1, 1)).toBeCloseTo(0.391, 3);
  });
  it('gives nothing for an id that is none', () => {
    for (const id of ['', 'solar:2027-08-03', 'solar:x', 'mars', 'lunar:9999-01-01'])
      expect(eclipseOf(id), id).toBeUndefined();
  });
});
