import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OCEAN_DEEPEST, OCEAN_LIFE, OCEAN_PLACES } from '@sampledge/contracts';
import { DOTS } from '../components/learning/ocean/block';
import { CAST } from '../components/learning/ocean/animals';
import { STOPS, metresOf, stepOf } from '../components/learning/ocean/dive';

/** The relief files are the real ones (docs/ocean-explorer.md → Data). */
const here = import.meta.dirname;
const relief = (id: string) => {
  const b = readFileSync(join(here, `../public/learn/ocean/${id}.bin`));
  return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
const cut = JSON.parse(readFileSync(join(here, '../../../scripts/learning/ocean-places.json'), 'utf8')) as { places: Record<string, [number, number, number, number]> }; // prettier-ignore

describe('the sea floor close up', () => {
  it.each(OCEAN_PLACES.map((p) => [p.id, p] as const))(
    '%s is cut where the app thinks it is',
    (id, p) => {
      // prettier-ignore
      expect(cut.places[id]!.slice(0, 3)).toEqual([...p.at, p.tall]);
      const h = relief(id);
      expect(h.length).toBe(DOTS * DOTS);
      expect(Math.min(...h)).toBeGreaterThan(-11_000);
      expect(Math.max(...h)).toBeLessThan(5000);
    },
  );
  /** Metres of the relief round the marked point, against what was measured there. */
  it.each([['mariana', 10_935], ['puerto-rico', 8378], ['java', 7187], ['sandwich', 7432], ['molloy', 5551], ['titanic', 3800]] as const)('%s is about as deep as measured', (id, real) => {
    const p = OCEAN_PLACES.find((x) => x.id === id)!;
    const [lat, lon] = p.mark!.at;
    const wide = p.tall / Math.cos((p.at[0] * Math.PI) / 180);
    const i = Math.round(((lon - p.at[1]) / wide + 0.5) * (DOTS - 1));
    const j = Math.round((0.5 - (lat - p.at[0]) / p.tall) * (DOTS - 1));
    const h = relief(id);
    let low = 0;
    for (let y = j - 6; y <= j + 6; y++) for (let x = i - 6; x <= i + 6; x++) low = Math.min(low, h[y * DOTS + x]!);
    expect(Math.abs(-low - real) / real).toBeLessThan(0.08);
  }); // prettier-ignore
  it('has every mark inside its piece', () => {
    for (const p of OCEAN_PLACES) {
      if (!p.mark) continue;
      expect(Math.abs(p.mark.at[0] - p.at[0]), p.id).toBeLessThan(p.tall / 2);
      expect(Math.abs(p.mark.at[1] - p.at[1]), p.id).toBeLessThan(p.tall / 2 / Math.cos((p.at[0] * Math.PI) / 180)); // prettier-ignore
    }
  });
});

describe('the dive', () => {
  it('has an animal for every stop', () =>
    expect(Object.keys(CAST).sort()).toEqual(OCEAN_LIFE.map((l) => l.id).sort()));
  it('finds the same metres on the way down and back', () => {
    for (const m of [0, 5, 80, 700, 3000, 9000, OCEAN_DEEPEST]) expect(metresOf(stepOf(m))).toBeCloseTo(m, 6); // prettier-ignore
    expect(stepOf(OCEAN_DEEPEST)).toBe(STOPS.length - 1);
    expect(metresOf(99)).toBe(OCEAN_DEEPEST);
  });
});
