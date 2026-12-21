import { describe, expect, it } from 'vitest';
import { seededRandom } from './games-rules.js';
import { HUB_GAME_BY_ID, botMove, soloRules, versusRules, type VersusState } from './games-hub.js';
import { gameArt } from './games-art.js';
import {
  flip,
  flipMoves,
  flipsFor,
  flood,
  floodRegion,
  seedsow,
  type FloodState,
  type SowState,
} from './games-strategy.js';

describe('Strategy games', () => {
  it('are listed with rules, bots and art', () => {
    for (const id of ['flip', 'seedsow', 'flood']) {
      expect(HUB_GAME_BY_ID[id]?.category).toBe('strategy');
      expect(gameArt(id).length).toBeGreaterThan(4);
    }
    expect(soloRules('vs:flip')).not.toBeNull();
    expect(soloRules('vs:seedsow')).not.toBeNull();
    expect(soloRules('flood')).not.toBeNull();
  });

  it('Flip: four opening moves, flips in a line, illegal squares refused', () => {
    const s = flip.setup(2, seededRandom(1));
    expect(flipMoves(s.board, 0).sort((a, b) => a - b)).toEqual([19, 26, 37, 44]);
    expect(flipsFor(s.board, 19, 0)).toEqual([27]);
    const n = flip.play(s, 0, { cell: 19 });
    expect(n.board[27]).toBe(0);
    expect(n.turn).toBe(1);
    expect(() => flip.play(n, 1, { cell: 0 })).toThrow();
    expect(() => flip.play(n, 0, { cell: 21 })).toThrow();
  });

  it('Flip against the computer plays to the end on every level', () => {
    for (const level of ['beginner', 'impossible'] as const) {
      const r = versusRules('flip', 2);
      let s = r.create(3, level) as VersusState;
      const rand = seededRandom(9);
      for (let k = 0; k < 80 && !r.status(s).done; k++) {
        const turn = flip.toMove(s.g as never)[0]!;
        const m =
          turn === 0
            ? { seat: 0, move: { cell: flipMoves((s.g as { board: number[] }).board, 0)[0] } }
            : botMove(s, rand)!;
        s = r.apply(s, m);
      }
      expect(r.status(s).done).toBe(true);
    }
    // Each computer move may think up to BOT_THINK_MS (1.4 s on Impossible),
    // so a whole game needs more than vitest's 5 s default on slower CI runners.
  }, 60_000);

  it('Seed sow: sowing skips the other store, extra turns and captures', () => {
    let s: SowState = seedsow.setup(2, seededRandom(1));
    // Pit 2 has 4 seeds: 3, 4, 5, store → extra turn.
    s = seedsow.play(s, 0, { pit: 2 });
    expect(s.pits[6]).toBe(1);
    expect(s.turn).toBe(0);
    // Capture: an empty pit of yours with seeds across.
    const c: SowState = {
      pits: [1, 0, 0, 0, 0, 0, 0, 3, 3, 3, 3, 9, 3, 0],
      turn: 0,
      last: null,
      done: false,
    };
    const after = seedsow.play(c, 0, { pit: 0 });
    expect(after.pits[1]).toBe(0);
    expect(after.pits[11]).toBe(0);
    expect(after.pits[6]).toBeGreaterThanOrEqual(10);
    expect(() => seedsow.play(after, 0, { pit: 1 })).toThrow();
  });

  it('Seed sow against the computer always ends with all 48 seeds in the stores', () => {
    const r = versusRules('seedsow', 2);
    let s = r.create(4, 'expert') as VersusState;
    const rand = seededRandom(2);
    for (let k = 0; k < 200 && !r.status(s).done; k++) {
      const g = s.g as SowState;
      const m =
        g.turn === 0
          ? { seat: 0, move: { pit: [0, 1, 2, 3, 4, 5].find((p) => g.pits[p]! > 0)! } }
          : botMove(s, rand)!;
      s = r.apply(s, m);
    }
    const g = s.g as SowState;
    expect(g.done).toBe(true);
    expect(g.pits[6]! + g.pits[13]!).toBe(48);
    // Expert thinks up to BOT_THINK_MS per move; allow a whole game on slow runners.
  }, 60_000);

  it('Colour flood grows from the corner and can be finished within the limit', () => {
    let s: FloodState = flood.create(5, 'medium');
    const start = floodRegion(s).size;
    for (let k = 0; k < 200 && !s.over; k++) {
      // Greedy: the colour that grows the area most.
      let best = -1;
      let size = -1;
      for (let c = 0; c < s.colors; c++) {
        if (c === s.board[0]) continue;
        const z = floodRegion(flood.apply(s, { color: c })).size;
        if (z > size) {
          size = z;
          best = c;
        }
      }
      s = flood.apply(s, { color: best });
    }
    expect(floodRegion(s).size).toBeGreaterThan(start);
    expect(flood.status(s).won).toBe(true);
    expect(() => flood.apply(flood.create(5, 'medium'), { color: 99 })).toThrow();
  });
});
