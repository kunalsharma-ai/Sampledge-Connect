import { describe, expect, it } from 'vitest';
import {
  GEM_N,
  POP_MS,
  WORM_N,
  gemswap,
  glowworm,
  poprush,
  type GemState,
  type PopState,
  type WormState,
} from './games-arcade.js';
import { HUB_GAME_BY_ID, replaySolo, soloRules } from './games-hub.js';
import { gameArt } from './games-art.js';

describe('Arcade games', () => {
  it('are listed with rules and art', () => {
    for (const id of ['glowworm', 'poprush', 'gemswap']) {
      expect(HUB_GAME_BY_ID[id]?.category).toBe('arcade');
      expect(soloRules(id)).not.toBeNull();
      expect(gameArt(id).length).toBeGreaterThan(5);
    }
  });

  it('Glow worm moves by the clock, not by how many ticks arrive', () => {
    const s = glowworm.create(1, 'medium');
    // One action far in the future moves the worm as many steps as fit.
    const later = glowworm.apply(s, { tick: true, t: s.stepMs * 3 + 5 });
    const head = later.body[0]!;
    expect(head).toBe(s.body[0]! + 3);
    // The same time reached in many small ticks ends up in the same place.
    let step = s;
    for (let t = 20; t <= s.stepMs * 3 + 5; t += 20) step = glowworm.apply(step, { tick: true, t });
    expect(step.body).toEqual(later.body);
  });

  it('Glow worm: no reversing into yourself, walls end the run, Beginner wraps', () => {
    let s = glowworm.create(2, 'medium');
    s = glowworm.apply(s, { dir: 'L', t: 1 });
    expect(s.queue).toEqual([]);
    s = glowworm.apply(s, { tick: true, t: s.stepMs * WORM_N });
    expect(s.over).toBe(true);
    expect(s.crash).toMatch(/wall/);
    let b = glowworm.create(2, 'beginner');
    b = glowworm.apply(b, { tick: true, t: b.stepMs * WORM_N });
    expect(b.over).toBe(false);
  });

  it('Glow worm grows on orbs and the replay agrees', () => {
    let s: WormState = glowworm.create(5, 'easy');
    s = { ...s, food: s.body[0]! + 1 };
    const grown = glowworm.apply(s, { tick: true, t: s.stepMs });
    expect(grown.eaten).toBe(1);
    expect(grown.body.length).toBe(4);
    const log = [
      { dir: 'U', t: 10 },
      { tick: true, t: 1000 },
      { dir: 'R', t: 1010 },
    ];
    const out = replaySolo('glowworm', 9, 'medium', log).state as WormState;
    let dev: WormState = glowworm.create(9, 'medium');
    for (const a of log) dev = glowworm.apply(dev, a);
    expect(out.body).toEqual(dev.body);
  });

  it('Pop rush scores taps on live targets, punishes bombs and empty taps', () => {
    const s: PopState = poprush.create(3, 'medium');
    expect(s.events.length).toBeGreaterThan(30);
    const pop = s.events.findIndex((e) => e.kind === 'pop');
    const e = s.events[pop]!;
    const hit = poprush.apply(s, { tap: e.cell, t: e.at + 50 });
    expect(hit.score).toBe(10);
    expect(hit.popped).toBe(1);
    // Too late: the target is gone.
    const late = poprush.apply(s, { tap: e.cell, t: e.at + e.dur + 500 });
    expect(late.popped).toBe(0);
    expect(late.missedTaps).toBe(1);
    const b = s.events.find((x) => x.kind === 'bomb')!;
    const boom = poprush.apply(s, { tap: b.cell, t: b.at + 20 });
    expect(boom.lives).toBe(2);
    expect(() =>
      poprush.apply(s, { end: false, tick: false, t: POP_MS - 5000, tap: 99 }),
    ).toThrow();
    expect(poprush.apply(s, { tick: true, t: POP_MS }).over).toBe(true);
  });

  it('Pop rush: ice needs two taps on Hard and up', () => {
    const s = poprush.create(8, 'impossible');
    expect(s.n).toBe(5);
    const i = s.events.findIndex((x) => x.kind === 'ice');
    const e = s.events[i]!;
    const one = poprush.apply(s, { tap: e.cell, t: e.at + 10 });
    expect(one.popped).toBe(0);
    const two = poprush.apply(one, { tap: e.cell, t: e.at + 20 });
    expect(two.popped).toBe(1);
  });

  it('Gem swap deals no ready lines, only accepts swaps that make one, and ends on moves', () => {
    const s: GemState = gemswap.create(4, 'hard');
    expect(s.stones).toBeGreaterThan(0);
    // Find a swap that makes a line, by trying the rules themselves.
    let made: GemState | null = null;
    outer: for (let i = 0; i < GEM_N * GEM_N; i++)
      for (const j of [i + 1, i + GEM_N]) {
        if (j >= GEM_N * GEM_N || (j === i + 1 && j % GEM_N === 0)) continue;
        if (s.board[i]! < 0 || s.board[j]! < 0) continue;
        const next = gemswap.apply(gemswap.apply(s, { pick: i }), { pick: j });
        if (next.moves < s.moves) {
          made = next;
          break outer;
        }
      }
    expect(made).not.toBeNull();
    expect(made!.score).toBeGreaterThan(0);
    expect(made!.board.every((v) => v >= -1)).toBe(true);
    const ended = gemswap.apply(s, { end: true });
    expect(gemswap.status(ended).done).toBe(true);
  });
});
