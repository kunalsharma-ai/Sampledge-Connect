import { describe, expect, it } from 'vitest';
import { MYSTERY_TABLE, mysteryOdds, mysteryPick } from './game-fame.js';

describe('mystery box', () => {
  it('is stable per seed and follows the published odds', () => {
    expect(mysteryPick('t:u:2026-12-14')).toEqual(mysteryPick('t:u:2026-12-14'));
    const counts = new Map<number, number>();
    for (let i = 0; i < 20_000; i++) {
      const p = mysteryPick(`seed-${i}`).points;
      counts.set(p, (counts.get(p) ?? 0) + 1);
    }
    const total = MYSTERY_TABLE.reduce((a, x) => a + x.weight, 0);
    for (const x of MYSTERY_TABLE)
      expect(Math.abs((counts.get(x.points) ?? 0) / 20_000 - x.weight / total)).toBeLessThan(0.02);
    const odds = mysteryOdds(200);
    expect(odds[0]).toMatchObject({ points: 20, chance: 40 });
    expect(odds.reduce((a, x) => a + x.chance, 0)).toBeCloseTo(100, 0);
  });
});
