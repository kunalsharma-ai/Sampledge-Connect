import { describe, expect, it } from 'vitest';
import { GALAXY_MODES, GALAXY_SIZES, GALAXY_SOURCES, GALAXY_THINGS, holeRadius } from './learning-galaxy.js'; // prettier-ignore

describe('Galaxy Explorer', () => {
  it('has things of every kind, each with facts and a source, and every source is used', () => {
    expect(new Set(GALAXY_THINGS.map((t) => t.id)).size).toBe(GALAXY_THINGS.length);
    for (const m of GALAXY_MODES)
      expect(GALAXY_THINGS.filter((t) => t.mode === m).length).toBeGreaterThan(3);
    const used = new Set(GALAXY_THINGS.flatMap((t) => t.facts.map((f) => f.src)));
    expect(Object.keys(GALAXY_SOURCES).filter((s) => !used.has(s as never))).toEqual([]);
    for (const t of GALAXY_THINGS) expect(t.facts.length, t.id).toBeGreaterThan(1);
  });
  it('gives every picture its maker and licence, and every model what its slider shows', () => {
    for (const t of GALAXY_THINGS) {
      if (t.mode === 'nebulae' || (t.mode === 'galaxies' && !t.steps)) {
        expect(t.photo!.credit, t.id).toBeTruthy();
        expect(t.photo!.page).toMatch(
          /^https:\/\/(www\.nasa\.gov\/image-detail\/|commons\.wikimedia\.org\/wiki\/File:)/,
        );
      } else expect(t.ends, t.id).toHaveLength(2);
      expect(!!t.suns).toBe(t.mode === 'holes');
    }
  });
  it('joins only stars that exist, and names the nearest and the farthest rightly', () => {
    for (const t of GALAXY_THINGS.filter((x) => x.stars)) {
      expect(
        t.lines!.flat().every((i) => t.stars![i]),
        t.id,
      ).toBe(true);
      const by = [...t.stars!].sort((a, b) => a[3] - b[3]);
      expect(t.figures[0]![1]).toContain(by[0]![0]);
      expect(t.figures[1]![1]).toContain(by[by.length - 1]![0]);
    }
  });
  it('knows sizes in order, and how big black holes are', () => {
    const w = GALAXY_SIZES.map((s) => s[1]);
    expect(w).toEqual([...w].sort((a, b) => a - b));
    expect(GALAXY_THINGS.find((t) => t.id === 'sizes')!.steps).toHaveLength(GALAXY_SIZES.length);
    // NASA gives 12.5 million kilometres for 4.3 million suns, a little rounded.
    expect(Math.abs(holeRadius(4.3e6) / 12.5e6 - 1)).toBeLessThan(0.03);
  });
});
