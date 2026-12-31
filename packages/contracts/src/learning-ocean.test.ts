import { describe, expect, it } from 'vitest';
import { OCEAN_DEEPEST, OCEAN_LIFE, OCEAN_PLACES, OCEAN_SOURCES, OCEAN_ZONES, oceanPressure, oceanZone } from './learning-ocean.js'; // prettier-ignore

describe('Ocean Explorer', () => {
  it('gives every fact a source that exists, and uses every source of a fact', () => {
    for (const x of [...OCEAN_PLACES, ...OCEAN_LIFE]) {
      expect(x.facts.length, x.id).toBeGreaterThan(0);
      for (const f of x.facts) expect(OCEAN_SOURCES[f.src].url, x.id).toMatch(/^https:\/\//);
    }
  });
  it('has its own id for everything', () => {
    for (const list of [OCEAN_PLACES, OCEAN_LIFE, OCEAN_ZONES])
      expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
  });
  it('goes down stop by stop to the deepest point', () => {
    const d = OCEAN_LIFE.map((l) => l.depth);
    expect([...d].sort((a, b) => a - b)).toEqual(d);
    expect(d.at(-1)).toBe(OCEAN_DEEPEST);
  });
  it('has zones without gaps', () => {
    OCEAN_ZONES.forEach((z, i) => expect(z.from).toBe(i ? OCEAN_ZONES[i - 1]!.to : 0));
    expect([0, 200, 999, 4000, OCEAN_DEEPEST].map((x) => oceanZone(x).id)).toEqual(['sunlight', 'twilight', 'twilight', 'abyss', 'trenches']); // prettier-ignore
  });
  it('works out a pressure like the one known for Challenger Deep, over 1,000 times the air', () => {
    expect(oceanPressure(0)).toBe(1);
    expect(oceanPressure(10)).toBeCloseTo(2, 1);
    expect(oceanPressure(OCEAN_DEEPEST)).toBeGreaterThan(1060);
    expect(oceanPressure(OCEAN_DEEPEST)).toBeLessThan(1130);
  });
});
