import { describe, expect, it } from 'vitest';
import { CHARACTER_BOTTOMS, CHARACTER_TOPS, DEFAULT_CHARACTER } from '@sampledge/contracts';
import { gait } from './body';
import { characterSvg } from './character';

const STEPS = Array.from({ length: 20 }, (_, i) => i / 20);
const R = Math.PI / 180;

describe('the 2D walk', () => {
  it('keeps a foot on the ground, bends knees backwards only and swings arms against legs', () => {
    for (const legs of [66, 84, 102])
      for (const s of STEPS) {
        const p = gait(s, legs);
        const drop = (u: number, k: number) => (Math.cos(u * R) + 0.96 * Math.cos(k * R)) * legs;
        const lowest = p[11]! + Math.max(drop(p[4]!, p[5]!), drop(p[6]!, p[7]!));
        expect(lowest).toBeCloseTo(drop(5, 3), 5);
        for (const i of [4, 6]) expect(p[i + 1]!).toBeLessThan(p[i]!);
        // Each arm goes back while the leg on its side goes forward.
        for (const [arm, leg, side] of [
          [0, 4, -1],
          [2, 6, 1],
        ] as const)
          if (Math.abs(p[leg]! - 2) > 1)
            expect(Math.sign(p[arm]! - side * 13)).toBe(-Math.sign(p[leg]! - 2));
      }
  });
  it('comes back to where it began', () =>
    gait(1, 80).forEach((x, i) => expect(x).toBeCloseTo(gait(0, 80)[i]!, 6)));
  it('draws every step whole and in the same frame, whatever is worn', () => {
    const looks = [
      ...CHARACTER_TOPS.map((x) => ({ ...DEFAULT_CHARACTER, top: x.id })),
      ...CHARACTER_BOTTOMS.map((x) => ({ ...DEFAULT_CHARACTER, low: x.id })),
      { ...DEFAULT_CHARACTER, legs: 100, build: 100, pose: 'zen' as const },
    ] as (typeof DEFAULT_CHARACTER)[];
    for (const look of looks) {
      const all = STEPS.map((step) => characterSvg(look, { step }));
      for (const svg of all) expect(svg).not.toMatch(/undefined|NaN/);
      expect(new Set(all.map((s) => /viewBox="([^"]+)"/.exec(s)![1])).size).toBe(1);
      expect(new Set(all.map((s) => s.replace(/\b[bq]\d+/g, ''))).size).toBe(STEPS.length);
    }
  });
});
