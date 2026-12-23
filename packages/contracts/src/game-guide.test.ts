import { describe, expect, it } from 'vitest';
import {
  DIFFICULTIES,
  GEO_LEVELS,
  gameGuide,
  guideGames,
  maxComputers,
  soloRules,
  type SoloRules,
} from './index.js';

const guides = guideGames().map((g) => ({ g, guide: gameGuide(g.id)! }));
const levels = (id: string, label: string) =>
  gameGuide(id)!.levels.find((l) => l.label === label)!.values;

describe('the Game Guide (docs/game-guide.md)', () => {
  it('covers every game in the hub and the Brain Arena, completely', () => {
    expect(guides.length).toBeGreaterThan(120);
    for (const { g, guide } of guides) {
      expect(guide, g.id).toBeTruthy();
      for (const part of [
        'rules',
        'controls',
        'scoring',
        'multiplayer',
        'computer',
        'tips',
      ] as const)
        expect(guide[part].length, `${g.id} ${part}`).toBeGreaterThan(0);
      for (const part of ['objective', 'winning', 'time'] as const)
        expect(guide[part].length, `${g.id} ${part}`).toBeGreaterThan(5);
      for (const l of guide.levels) {
        expect(l.values, `${g.id} ${l.label}`).toHaveLength(DIFFICULTIES.length);
        for (const v of l.values) expect(v, `${g.id} ${l.label}`).not.toMatch(/undefined|NaN|null/);
      }
      // A game with levels says what changes with them.
      if (g.difficulty && g.id !== 'brain-orgquiz')
        expect(guide.levels.length, g.id).toBeGreaterThan(0);
      if (g.modes.includes('computer') && g.difficulty)
        expect(
          guide.levels.map((l) => l.label),
          g.id,
        ).toContain('The computer');
      if (maxComputers(g) > 1 && g.modes.includes('computer'))
        expect(guide.computer[0], g.id).toContain('1 to');
    }
  });

  it('reads its numbers from the real rules', () => {
    const at = (id: string, k: string) =>
      DIFFICULTIES.map((d) => String((soloRules(id) as SoloRules<Record<string, unknown>>).create(99, d)[k])); // prettier-ignore
    expect(levels('coinquest', 'Lives')).toEqual(at('coinquest', 'lives'));
    expect(levels('mines', 'Mines')).toEqual(at('mines', 'n'));
    expect(levels('gemswap', 'Moves')).toEqual(at('gemswap', 'moves'));
    expect(levels('brain-geo-map', 'Points multiplied by')).toEqual(
      DIFFICULTIES.map((d) => String(GEO_LEVELS[d].mult)),
    );
  });
});
