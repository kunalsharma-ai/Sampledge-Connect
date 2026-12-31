import { describe, expect, it } from 'vitest';
import { MOUNTAIN_MAKINGS, MOUNTAIN_PLACES, MOUNTAIN_SOURCES, MOUNTAIN_STOPS, MOUNTAIN_TOP, mountainAir, mountainPlace } from './learning-mountains.js'; // prettier-ignore

describe('Mountain Explorer', () => {
  it('gives every fact a source that exists', () => {
    for (const x of [...MOUNTAIN_PLACES, ...MOUNTAIN_STOPS, ...MOUNTAIN_MAKINGS]) {
      expect(x.facts.length, x.id).toBeGreaterThan(0);
      for (const f of x.facts) expect(MOUNTAIN_SOURCES[f.src].url, x.id).toMatch(/^https:\/\//);
    }
  });
  it('has its own id for everything, and shows only places that exist', () => {
    for (const list of [MOUNTAIN_PLACES, MOUNTAIN_STOPS, MOUNTAIN_MAKINGS])
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    for (const m of MOUNTAIN_MAKINGS) if (m.place) expect(mountainPlace(m.place)).toBeDefined();
  });
  it('goes up stop by stop, and the line of peaks goes down', () => {
    const up = MOUNTAIN_STOPS.map((s) => s.height);
    expect([...up].sort((a, b) => a - b)).toEqual(up);
    expect(up.at(-1)).toBe(MOUNTAIN_TOP);
    const down = MOUNTAIN_PLACES.map((p) => p.height);
    expect([...down].sort((a, b) => b - a)).toEqual(down);
  });
  it('works out half the air at about 5,500 m and a third on Everest', () => {
    expect(mountainAir(0)).toBe(1);
    expect(mountainAir(5500)).toBeCloseTo(0.5, 1);
    expect(mountainAir(8000) * 1013).toBeCloseTo(356, -1);
    expect(mountainAir(MOUNTAIN_TOP)).toBeCloseTo(0.31, 2);
  });
});
