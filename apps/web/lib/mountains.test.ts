import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MOUNTAIN_MAKINGS,
  MOUNTAIN_PLACES,
  MOUNTAIN_STOPS,
  MOUNTAIN_TOP,
} from '@sampledge/contracts';
import { HEIGHTS, THINGS, heightAt, metresOf, stepOf, wayAt } from '../components/learning/mountain/climb'; // prettier-ignore
import { GROUNDS } from '../components/learning/mountain/forge';
import { SMALL } from '../components/learning/mountain/line';
import { DOTS } from '../components/learning/mountain/relief';
import { SIGNS } from '../components/learning/mountain/sign';

/** The files are the real ones (docs/mountain-explorer.md → Data). */
const here = import.meta.dirname;
const read = (id: string) => {
  const b = readFileSync(join(here, `../public/learn/mountains/${id}.bin`));
  return new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
const cut = JSON.parse(readFileSync(join(here, '../../../scripts/learning/mountain-places.json'), 'utf8')) as { places: Record<string, [number, number, number, string]> }; // prettier-ignore

describe('the mountains close up', () => {
  it.each(MOUNTAIN_PLACES.map((p) => [p.id, p] as const))(
    '%s is cut where the app thinks it is, with its points at their measured heights',
    (id, p) => {
      expect(cut.places[id]).toEqual([...p.at, p.tall, p.day]);
      const h = read(id);
      expect(h.length).toBe(DOTS * DOTS);
      const wide = p.tall / Math.cos((p.at[0] * Math.PI) / 180);
      for (const k of p.marks) {
        const i = Math.round(((k.at[1] - p.at[1]) / wide + 0.5) * (DOTS - 1));
        const j = Math.round((0.5 - (k.at[0] - p.at[0]) / p.tall) * (DOTS - 1));
        expect(Math.min(i, j), k.name).toBeGreaterThan(0);
        expect(Math.max(i, j), k.name).toBeLessThan(DOTS - 1);
        if (!k.m) continue;
        let best = 1e6;
        for (let y = j - 2; y <= j + 2; y++)
          for (let x = i - 2; x <= i + 2; x++)
            best = Math.min(best, Math.abs(h[y * DOTS + x]! - k.m));
        expect(best / k.m, k.name).toBeLessThan(0.035);
      }
      // The highest dot is the mountain itself. The canyon has none.
      if (id !== 'grand-canyon')
        expect(Math.abs(h.reduce((a, b) => Math.max(a, b)) - p.height) / p.height).toBeLessThan(
          0.035,
        );
    },
  );
  it('has the line of all peaks in the same order', () => {
    const all = read('line');
    expect(all.length).toBe(SMALL * SMALL * MOUNTAIN_PLACES.length);
    MOUNTAIN_PLACES.forEach((p, i) => {
      const top = all
        .subarray(i * SMALL * SMALL, (i + 1) * SMALL * SMALL)
        .reduce((a, b) => Math.max(a, b));
      if (p.id !== 'grand-canyon') expect(Math.abs(top - p.height) / p.height, p.id).toBeLessThan(0.035); // prettier-ignore
    });
  });
});

describe('the climb', () => {
  it('has a model and a sign for every stop', () => {
    expect(Object.keys(THINGS).sort()).toEqual(MOUNTAIN_STOPS.map((s) => s.id).sort());
    expect(SIGNS.every(([, drawn]) => drawn)).toBe(true);
  });
  it('finds the same metres on the way up and back', () => {
    for (const m of [0, 400, 828, 5000, 5072, 8849]) expect(metresOf(stepOf(m))).toBeCloseTo(m, 6);
    expect(stepOf(MOUNTAIN_TOP)).toBe(HEIGHTS.length - 1);
  });
  it('stands on ground that is as high as it says, and nothing is higher than the top', () => {
    for (const s of MOUNTAIN_STOPS) {
      if (s.id === 'tower' || s.id === 'goose') continue;
      const p = wayAt(s.height / 1000);
      expect(Math.abs(heightAt(p.x, p.z) - s.height / 1000), s.id).toBeLessThan(0.06);
    }
    for (let i = 0; i < 4000; i++) {
      const r = Math.sqrt(i / 4000) * 11;
      expect(heightAt(Math.cos(i * 2.4) * r, Math.sin(i * 2.4) * r)).toBeLessThanOrEqual(MOUNTAIN_TOP / 1000 + 1e-6); // prettier-ignore
    }
  });
});

describe('how mountains are made', () => {
  it('starts flat and ends with a mountain, a valley or a canyon', () => {
    const range = (id: keyof typeof GROUNDS, t: number) => {
      const all = GROUNDS[id].flatMap((g) => Array.from({ length: 60 }, (_, i) => g.top(g.x[0] + ((g.x[1] - g.x[0]) * i) / 59, 0.6, t))); // prettier-ignore
      return Math.max(...all) - Math.min(...all);
    };
    for (const m of MOUNTAIN_MAKINGS) {
      expect(range(m.id, 0), m.id).toBeLessThan(0.05);
      expect(range(m.id, 1), m.id).toBeGreaterThan(0.45);
    }
  });
});
