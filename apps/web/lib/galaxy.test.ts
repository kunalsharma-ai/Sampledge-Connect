import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GALAXY_SIZES, GALAXY_THINGS, galaxyThing } from '@sampledge/contracts';
import { placeStars } from '../components/learning/galaxy/figure';
import { KEPT, workOut } from '../components/learning/galaxy/meeting';
import { SHAPES, placeOf } from '../components/learning/galaxy/photo';
import { dice } from '../components/learning/galaxy/shade';
import { FAR, NEAR, farText, holeAway, kmText, stepAt } from '../components/learning/galaxy/words';

const here = import.meta.dirname;
const files = join(here, '../public/learn/galaxy');

describe('Galaxy Explorer (docs/galaxy-explorer.md)', () => {
  it('has the picture and a shape for every thing made from a picture, and no other files', () => {
    const ids = GALAXY_THINGS.filter((t) => t.photo).map((t) => t.id);
    expect(Object.keys(SHAPES).sort()).toEqual([...ids].sort());
    for (const id of ids) expect(existsSync(join(files, `${id}.webp`)), id).toBe(true);
    expect(readdirSync(files).sort()).toEqual([...ids.map((i) => `${i}.webp`), 'card-hole.webp', 'card-island.webp', 'sheet.webp'].sort()); // prettier-ignore
  });

  it('puts the stars where the sky of Solar Explorer has them', () => {
    const sky = JSON.parse(readFileSync(join(here, '../public/learn/solar/sky.json'), 'utf8')) as { stars: number[][] }; // prettier-ignore
    for (const t of GALAXY_THINGS.filter((x) => x.stars)) {
      for (const [name, ra, dec] of t.stars!)
        expect(sky.stars.some((k) => Math.hypot(((((k[0]! - ra + 540) % 360) + 360) % 360 - 180) * Math.cos((dec * Math.PI) / 180), k[1]! - dec) < 0.1), name).toBe(true); // prettier-ignore
      const placed = placeStars(t);
      expect(placed.length).toBe(t.stars!.length);
      // The farther a star is, the farther it stands from us, all at one scale.
      const k = placed.map((p, i) => Math.hypot(p.x, p.y, p.z) / t.stars![i]![3]);
      expect(Math.max(...k) / Math.min(...k), t.id).toBeLessThan(1.001);
    }
  });

  it('turns a slanted disc back to a round one', () => {
    const s = SHAPES.andromeda!.shape;
    if (s.kind !== 'disc') throw new Error('Andromeda is a disc');
    const a = (s.long * Math.PI) / 180;
    const p = [0, 0, 0];
    // A point on the short side of the disc's outline, as we see it.
    const short = 0.8 * Math.cos((s.tilt * Math.PI) / 180);
    placeOf(s, s.at[0] - Math.sin(a) * short, s.at[1] + Math.cos(a) * short, 0.5, 0.5, dice('x'), p); // prettier-ignore
    expect(Math.hypot(p[0]!, p[2]!)).toBeCloseTo(0.8, 1);
    placeOf(s, s.at[0] + Math.cos(a) * 0.8, s.at[1] + Math.sin(a) * 0.8, 0.5, 0.5, dice('x'), p);
    expect(Math.hypot(p[0]!, p[2]!)).toBeCloseTo(0.8, 1);
  });

  it('lets two galaxies end as one', () => {
    const run = workOut(60);
    const gap = (f: number) => Math.hypot(...[0, 1, 2].map((i) => run.middles[f * 6 + i]! - run.middles[f * 6 + 3 + i]!)); // prettier-ignore
    expect(gap(0)).toBeGreaterThan(2);
    expect(gap(KEPT - 1)).toBeLessThan(gap(0) * 0.12);
  });

  it('says true distances and the step that is shown', () => {
    expect(holeAway(0)).toBeCloseTo(FAR);
    expect(holeAway(1)).toBeCloseTo(NEAR);
    expect(kmText(1.234e6)).toBe('1.2 million km');
    expect(farText(galaxyThing('bh27')!, 1)).toBe('170 km');
    const sizes = galaxyThing('sizes')!;
    expect(sizes.steps!.length).toBe(GALAXY_SIZES.length);
    GALAXY_SIZES.forEach((s, i) => {
      const at = stepAt(sizes, i / (GALAXY_SIZES.length - 1));
      expect(sizes.steps![at]).toContain(s[0]);
    });
    expect(stepAt(galaxyThing('sun-life')!, 1)).toBe(4);
  });
});
