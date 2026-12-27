import { describe, expect, it } from 'vitest';
import { CANVAS_RULES } from './games-canvas.js';
import { DIFFICULTIES } from './games-solo.js';
import { TILE_LAYOUTS, TILE_TABLES, tileFree, tilePair, tilesTicks, type TilesState } from './games-tiles.js'; // prettier-ignore

describe('mahjong pairs', () => {
  it.each(TILE_TABLES.map((x) => x.id))('%s: every deal has pairs, clears, and replays the same', (id) => {
    const r = CANVAS_RULES[`mahjong/${id}`]!;
    expect(TILE_LAYOUTS[id].length % 2).toBe(0);
    let won = 0;
    for (const d of DIFFICULTIES)
      for (const seed of [1, 9, 40]) {
        let s = r.create(seed, d) as TilesState;
        const log: object[] = [];
        const go = (a: object) => {
          const x = { ...a, t: log.length * 700 };
          log.push(x);
          s = r.apply(s, x) as TilesState;
        };
        while (!s.over) {
          const pair = tilePair(s);
          expect(pair).not.toBeNull();
          for (const pick of pair!) if (!s.over) go({ pick });
        }
        if (s.over === 'won') won++;
        expect(log.reduce((x, a) => r.apply(x, a) as TilesState, r.create(seed, d))).toEqual(s);
      }
    expect(won).toBeGreaterThan(9);
  }); // prettier-ignore
  it('covered and shut in tiles stay, and time runs out', () => {
    const r = CANVAS_RULES['mahjong/rock']!;
    const s = r.create(3, 'medium') as TilesState;
    const spots = TILE_LAYOUTS.rock;
    const shut = spots.findIndex((_, i) => !tileFree(spots, () => true, i));
    expect((r.apply(s, { pick: shut, t: 10 }) as TilesState).pick).toBeNull();
    expect((r.apply(s, { tick: true, t: tilesTicks(s) * 20 }) as TilesState).over).toBe('lost');
    expect(() => r.apply(s, { pick: 999, t: 0 })).toThrow();
  });
});
