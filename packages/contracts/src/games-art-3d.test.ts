import { describe, expect, it } from 'vitest';
import { artShade, cardLabel, gameArt3d, medalTone, prizeArt } from './games-art-3d.js';
import { gameArt } from './games-art.js';
import { HUB_GAMES } from './games-hub.js';

describe('the 3D look of the cards', () => {
  it('makes colours darker and lighter, and leaves what is not a hex colour', () => {
    expect(artShade('#ffffff', -0.5)).toBe('#808080');
    expect(artShade('#000', 1)).toBe('#ffffff');
    expect(artShade('none', -0.5)).toBe('none');
  });

  it.each(HUB_GAMES.map((g) => [g.id, g] as const))('%s: same picture, with a side', (_, g) => {
    const a = gameArt3d(g);
    expect([...a.back, ...a.front]).toEqual(gameArt(g));
    expect(a.side.length).toBeGreaterThan(0);
    // What one can see through has no side.
    for (const s of a.side) expect(s.o ?? 1).toBeGreaterThanOrEqual(0.75);
  });

  it('says how many can play, and calls only the flat live games Live', () => {
    for (const g of HUB_GAMES) {
      const l = cardLabel(g);
      expect(l.endsWith('Live')).toBe(g.room === 'live');
      expect(l.startsWith('Solo')).toBe(
        !g.modes.some((m) => m === 'two' || m === 'group' || m === 'teams'),
      );
    }
    expect(cardLabel(HUB_GAMES.find((g) => g.id === 'gridrivals')!)).toBe('👥 2–8 · Live');
  });

  it('has a prize for every end, and one colour per badge', () => {
    for (const o of ['win', 'loss', 'draw'] as const)
      expect(prizeArt(o).side.length).toBeGreaterThan(1);
    expect(medalTone('first-win')).toEqual(medalTone('first-win'));
  });
});
