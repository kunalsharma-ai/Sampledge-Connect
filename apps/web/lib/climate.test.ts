import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLIMATE_ICE, CLIMATE_THINGS, CLIMATE_WARMER, climateThing } from '@sampledge/contracts';
import { drawn, isSea, metresIn, shareUnder } from '../components/learning/climate/coast';
import { stormAt } from '../components/learning/climate/cyclone';
import { WARM_H, WARM_STEP, WARM_W } from '../components/learning/climate/globe';
import { backChance } from '../components/learning/climate/greenhouse';
import { groundAt, riverZ } from '../components/learning/climate/water';
import { MONTH_WORDS, iceText, metresText, sayAt, stepAt, warmText } from '../components/learning/climate/words'; // prettier-ignore

const files = join(import.meta.dirname, '../public/learn/climate');
const ints = (id: string) => {
  const b = readFileSync(join(files, `${id}.bin`));
  return new Int16Array(b.buffer, b.byteOffset, b.length / 2);
};
const coasts = CLIMATE_THINGS.filter((t) => t.mode === 'sea').map((t) => t.id);

describe('Climate Explorer (docs/climate-explorer.md)', () => {
  it('has the files of every thing and no others', () => {
    const months = Array.from({ length: 12 }, (_, i) => `month-${String(i + 1).padStart(2, '0')}.webp`); // prettier-ignore
    expect(readdirSync(files).sort()).toEqual([...months, ...coasts.flatMap((c) => [`${c}.bin`, `${c}.webp`]), 'card-flood.webp', 'card-warming.webp', 'ice.webp', 'sheet.webp', 'warm.bin'].sort()); // prettier-ignore
    for (const c of coasts) expect(ints(c).length, c).toBe(385 * 385);
  });

  it('shows on the map what the numbers of the years say', () => {
    const b = readFileSync(join(files, 'warm.bin'));
    const all = new Int8Array(b.buffer, b.byteOffset, b.length);
    const years = CLIMATE_WARMER.length;
    expect(all.length).toBe(years * WARM_W * WARM_H);
    for (const y of [10, 25, years - 3]) {
      let sum = 0;
      let area = 0;
      for (let j = 0; j < WARM_H; j++) {
        const w = Math.cos(((89 - j * 2) * Math.PI) / 180);
        for (let i = 0; i < WARM_W; i++) sum += all[(y * WARM_H + j) * WARM_W + i]! * WARM_STEP * w;
        area += w * WARM_W;
      }
      const five = CLIMATE_WARMER.slice(y - 2, y + 3).reduce((a: number, v) => a + v, 0) / 5;
      expect(sum / area).toBeCloseTo(five, 1);
    }
  });

  it('floods more with every metre, and nothing today', () => {
    for (const c of coasts) {
      const h = ints(c);
      const s = [0, 1, 5, 20, 70].map((m) => shareUnder(h, m));
      expect(s[0], c).toBe(0);
      expect(s, c).toEqual([...s].sort((a, b) => a - b));
      expect(h.some(isSea) && h.some((v) => !isSea(v)), c).toBe(true);
    }
    // More than a quarter of the Netherlands lies below the sea; hardly anything of New York does.
    expect(shareUnder(ints('netherlands'), 0.1)).toBeGreaterThan(0.26);
    expect(shareUnder(ints('newyork'), 0.1)).toBeLessThan(0.08);
    expect(metresIn(-15000 - 120)).toBe(-12);
    expect(drawn(70)).toBeCloseTo(drawn(70.01), 3);
    expect(drawn(1000)).toBeGreaterThan(drawn(200));
  });

  it('lets the river run down to the sea', () => {
    for (let x = 0.7; x > 0; x -= 0.1) expect(groundAt(x, riverZ(x))).toBeLessThan(groundAt(x, riverZ(x) - 0.15) + 0.01); // prettier-ignore
    expect(groundAt(-0.9, 0)).toBeLessThan(0);
  });

  it('goes through its drawn models in the order of the words', () => {
    expect(stormAt(0)).toMatchObject({ spin: 0, eye: 0, left: 1 });
    expect(stormAt(0.6).eye).toBe(1);
    expect(stormAt(1).left).toBeLessThan(0.2);
    expect(backChance(0)).toBe(0);
    expect(backChance(1)).toBeGreaterThan(backChance(0.5));
    expect(stepAt(climateThing('cyclone')!, 0.6)).toBe(2);
  });

  it('says true numbers', () => {
    expect(warmText(2024)).toBe('2024: +0.92 °C');
    expect(warmText(1982)).toBe('1982: −0.14 °C');
    expect(iceText(2024)).toBe(`2024: ${CLIMATE_ICE.at(-1)!.toFixed(1)} million km²`);
    expect([metresText(0), metresText(1.04), metresText(69.7)]).toEqual([
      'Today',
      '+1.0 m',
      '+70 m',
    ]);
    for (const w of Object.values(MONTH_WORDS)) expect(w).toHaveLength(12);
    expect(sayAt(climateThing('mumbai')!, 1).src).toBe('allice');
  });
});
