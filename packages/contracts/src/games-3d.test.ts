import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, HUB_GAME_BY_ID, ROOM_RULES, replaySolo, soloRules } from './games-hub.js';
import {
  ARENA_MS,
  CC_ATTRS,
  NR_FINISH,
  NR_ROW,
  NR_STEP,
  arena,
  nrLaserMask,
  nrRow,
  nrSliderLane,
  nrSpeed,
  sameShape,
  type ColorClashState,
  type MindMatrixState,
  type NeonRushState,
} from './games-3d.js';
import { seededRandom } from './games-rules.js';
import type { Difficulty } from './games-solo.js';

const play = (id: string, seed: number, d: Difficulty, log: unknown[]) => {
  const r = soloRules(id)!;
  let s = r.create(seed, d);
  for (const a of log) s = r.apply(s, a);
  return { s, status: r.status(s) };
};

/**
 * A careful Neon Rush driver: just before each row it moves to the nearest lane that will be
 * clear at the moment it gets there, and jumps a low bar. Proves every course can be finished.
 */
function driveNeonRush(seed: number, d: Difficulty) {
  const r = soloRules('neonrush')!;
  let s = r.create(seed, d) as NeonRushState;
  const log: unknown[] = [];
  const act = (a: Record<string, unknown>) => {
    log.push(a);
    s = r.apply(s, a) as NeonRushState;
  };
  for (let guard = 0; guard < 100_000 && !s.crashed && !s.finished; guard++) {
    // Find the step before the next row is crossed.
    let k = s.tick;
    let dist = s.d;
    for (;;) {
      const zone = Math.min(Math.floor(dist / (NR_ROW * 30)), 6);
      const next = dist + nrSpeed(d, zone);
      if (Math.floor(next / NR_ROW) * NR_ROW > dist) break;
      dist = next;
      k += 1;
    }
    if (dist >= NR_FINISH) break;
    if (k > s.tick) act({ tick: true, t: k * NR_STEP });
    if (s.crashed || s.finished) break;
    const row = nrRow(seed, d, Math.floor((s.d + nrSpeed(d, s.zone)) / NR_ROW));
    const at = s.tick + 1;
    const blocked = (lane: number) =>
      (row.kind === 'wall' && !!(row.mask & (1 << lane))) ||
      (row.kind === 'slider' && nrSliderLane(row, at) === lane) ||
      (row.kind === 'laser' && !!(nrLaserMask(row, at) & (1 << lane)));
    const lanes = [0, 1, 2].filter((l) => !blocked(l));
    const target = lanes.sort((a, b) => Math.abs(a - s.lane) - Math.abs(b - s.lane))[0]!;
    while (s.lane < target) act({ move: 'right', t: s.tick * NR_STEP });
    while (s.lane > target) act({ move: 'left', t: s.tick * NR_STEP });
    if (row.kind === 'hurdle' && row.mask & (1 << s.lane) && s.air <= s.tick)
      act({ move: 'jump', t: s.tick * NR_STEP });
    // Step over the row.
    act({ tick: true, t: (s.tick + 1) * NR_STEP });
  }
  if (!s.crashed && !s.finished) act({ tick: true, t: (s.tick + 400) * NR_STEP });
  return { s, log };
}

describe('Neon Rush 3D', () => {
  it('builds the same course from the same seed, and walls always leave a lane open', () => {
    for (const d of DIFFICULTIES)
      for (let r = 0; r < 220; r++) {
        const a = nrRow(42, d, r);
        expect(nrRow(42, d, r)).toEqual(a);
        if (a.kind === 'wall') expect(a.mask).not.toBe(7);
      }
  });

  it('a moving obstacle is always followed by a calm row', () => {
    for (const d of DIFFICULTIES)
      for (let r = 1; r < 220; r++) {
        const prev = nrRow(9, d, r - 1);
        if (prev.kind === 'slider' || prev.kind === 'laser')
          expect(nrRow(9, d, r).kind).toBe('empty');
      }
  });

  it.each(DIFFICULTIES)('every %s course can be finished, and the server replay agrees', (d) => {
    for (const seed of [1, 77, 31337]) {
      const { s, log } = driveNeonRush(seed, d);
      expect(s.crashed, `${d} seed ${seed}`).toBe(false);
      expect(s.finished).toBe(true);
      const replay = replaySolo('neonrush', seed, d, log);
      expect(replay.status).toEqual(soloRules('neonrush')!.status(s));
      expect(replay.status.won).toBe(true);
    }
  });

  it('crashes into a wall when you do nothing, and the score stops there', () => {
    const { s, status } = play('neonrush', 5, 'impossible', [{ tick: true, t: 600_000 }]);
    expect((s as NeonRushState).crashed).toBe(true);
    expect(status.done).toBe(true);
    expect(status.won).toBe(false);
    expect(() => soloRules('neonrush')!.apply(s, { move: 'left', t: 700_000 })).toThrow();
  });

  it('refuses moves out of order and unknown moves', () => {
    const r = soloRules('neonrush')!;
    const s = r.apply(r.create(1, 'easy'), { move: 'left', t: 500 });
    expect(() => r.apply(s, { move: 'right', t: 100 })).toThrow();
    expect(() => r.apply(s, { move: 'fly', t: 600 })).toThrow();
  });
});

describe('Color Clash 3D', () => {
  it.each(DIFFICULTIES)('%s: every round has exactly one right answer', (d) => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = soloRules('colorclash')!.create(seed, d) as ColorClashState;
      expect(s.rounds).toHaveLength(20);
      for (const r of s.rounds) {
        expect(new Set(r.options.map((o) => `${o.c}.${o.s}.${o.p}`)).size).toBe(r.options.length);
        const ok = (i: number) => {
          const o = r.options[i]!;
          if (r.type === 'match')
            return o.c === r.target!.c && o.s === r.target!.s && o.p === r.target!.p;
          if (r.type === 'odd') {
            const a = r.attr!;
            return r.options.filter((x) => x[a] === o[a]).length === 1;
          }
          if (r.type === 'mix') {
            const [l, rt] = r.seq as [typeof o, typeof o];
            const want = { ...l, [r.attr!]: rt[r.attr!] };
            return CC_ATTRS.every((a) => o[a] === want[a]);
          }
          return i === r.answer; // next: checked below
        };
        const right = r.options.map((_, i) => i).filter(ok);
        expect(right).toEqual([r.answer]);
      }
    }
  });

  it('a pattern round continues its sequence', () => {
    const s = soloRules('colorclash')!.create(3, 'medium') as ColorClashState;
    for (const r of s.rounds.filter((x) => x.type === 'next')) {
      const ans = r.options[r.answer]!;
      // Some earlier item with the same position in a cycle of 2 or 3 matches the answer.
      expect(
        [2, 3, 4, 6].some((p) => {
          const back = r.seq[r.seq.length - p];
          return back && back.c === ans.c && back.s === ans.s && back.p === ans.p;
        }),
      ).toBe(true);
    }
  });

  it('right answers win, the replay agrees, and timeouts cost lives', () => {
    const r = soloRules('colorclash')!;
    let s = r.create(11, 'hard') as ColorClashState;
    const log: unknown[] = [];
    while (!r.status(s).done) {
      const a = { pick: s.rounds[s.i]!.answer, t: s.at + 700 };
      log.push(a);
      s = r.apply(s, a) as ColorClashState;
    }
    expect(r.status(s).won).toBe(true);
    expect(replaySolo('colorclash', 11, 'hard', log).status).toEqual(r.status(s));
    // Nobody answers: lives run out on the clock alone.
    const idle = r.apply(r.create(11, 'hard'), { tick: true, t: 10 * 60_000 }) as ColorClashState;
    expect(idle.lives).toBe(0);
    expect(r.status(idle).won).toBe(false);
  });

  it('refuses superhuman answers', () => {
    const r = soloRules('colorclash')!;
    const s = r.create(2, 'easy') as ColorClashState;
    expect(() => r.apply(s, { pick: s.rounds[0]!.answer, t: s.at + 20 })).toThrow(/quick/);
  });
});

describe('Mind Matrix 3D', () => {
  it.each(DIFFICULTIES)('%s: one right shape, numbers include the count', (d) => {
    for (let seed = 1; seed <= 25; seed++) {
      const s = soloRules('mindmatrix')!.create(seed, d) as MindMatrixState;
      expect(s.ch).toHaveLength(16);
      for (const c of s.ch) {
        if (c.type === 'rotate') {
          const same = c.options
            .map((o, i) => (sameShape(o, c.shape) ? i : -1))
            .filter((i) => i >= 0);
          expect(same).toEqual([c.answer]);
        }
        if (c.type === 'count') {
          const total = c.heights.reduce((a, b) => a + b, 0);
          expect(c.numbers[c.answer]).toBe(total);
          expect(new Set(c.numbers).size).toBe(c.numbers.length);
        }
      }
    }
  });

  it('a perfect player wins (reverse order on Impossible) and the replay agrees', () => {
    for (const d of ['easy', 'impossible'] as const) {
      const r = soloRules('mindmatrix')!;
      let s = r.create(8, d) as MindMatrixState;
      const log: unknown[] = [];
      const go = (a: Record<string, unknown>) => {
        log.push(a);
        s = r.apply(s, a) as MindMatrixState;
      };
      while (!r.status(s).done) {
        const c = s.ch[s.i]!;
        const t = s.at + c.showMs + 300;
        if (c.type === 'sequence') {
          const order = c.reverse ? [...c.cells].reverse() : c.cells;
          order.forEach((tile, k) => go({ tile, t: t + k * 200 }));
        } else if (c.type === 'pattern') c.cells.forEach((tile, k) => go({ tile, t: t + k * 200 }));
        else go({ pick: c.answer, t });
      }
      expect(r.status(s).won).toBe(true);
      expect(replaySolo('mindmatrix', 8, d, log).status).toEqual(r.status(s));
    }
  });

  it('no answers while the lights are still showing', () => {
    const r = soloRules('mindmatrix')!;
    const s = r.create(4, 'medium') as MindMatrixState;
    expect(() => r.apply(s, { tile: s.ch[0]!.cells[0], t: s.at + 10 })).toThrow(/Watch/);
  });
});

describe('Arena rooms (multiplayer)', () => {
  it('replays each run on the server and the best checked score wins', () => {
    const rand = seededRandom(5);
    const now = 1_000_000;
    let s = arena.setup(2, rand, { now, settings: { game: 'colorclash', difficulty: 'easy' } });
    expect(s.game).toBe('colorclash');
    const r = soloRules('colorclash')!;
    const run = (good: boolean) => {
      let st = r.create(s.seed, s.difficulty) as ColorClashState;
      const log: unknown[] = [];
      while (!r.status(st).done) {
        const round = st.rounds[st.i]!;
        const a = {
          pick: good ? round.answer : (round.answer + 1) % round.options.length,
          t: st.at + 600,
        };
        log.push(a);
        st = r.apply(st, a) as ColorClashState;
      }
      return { log, last: (log.at(-1) as { t: number }).t };
    };
    const a = run(true);
    const b = run(false);
    s = arena.play(s, 0, { begin: true, at: now });
    expect(() => arena.play(s, 0, { log: a.log, at: now + 1000 })).toThrow(/clock/);
    s = arena.play(s, 0, { log: a.log, at: now + a.last + 500 });
    expect(arena.outcome(s)).toBeNull();
    expect(() => arena.play(s, 0, { log: a.log, at: now + a.last + 900 })).toThrow(/already/);
    s = arena.play(s, 1, { live: 120, at: now + 5000 });
    s = arena.play(s, 1, { begin: true, at: now + 5000 });
    // Started over long ago: refused.
    expect(() => arena.play(s, 1, { log: b.log, at: now + 5000 + b.last + 120_000 })).toThrow(
      /over/,
    );
    s = arena.play(s, 1, { log: b.log, at: now + 5000 + b.last + 500 });
    const o = arena.outcome(s)!;
    expect(o.winners).toEqual([0]);
    expect(o.scores![0]).toBeGreaterThan(o.scores![1]!);
  });

  it('refuses a forged run and ends on the clock', () => {
    const s = arena.setup(2, seededRandom(1), { now: 0, settings: { game: 'neonrush' } });
    expect(() => arena.play(s, 0, { log: [{ move: 'jump', t: 10 }], at: 5000 })).toThrow(/Finish/);
    expect(() => arena.play(s, 0, { log: 'x', at: 5000 })).toThrow();
    const gaveUp = arena.play(s, 1, { forfeit: true, at: 10 });
    expect(gaveUp.runs[1]?.summary).toBe('Gave up');
    const late = arena.tick!(s, ARENA_MS + 1);
    expect(arena.outcome(late)?.winners).toEqual([]);
  });

  it('is wired into the hub', () => {
    for (const id of ['neonrush', 'colorclash', 'mindmatrix']) {
      const g = HUB_GAME_BY_ID[id]!;
      expect(g.board).toBe('webgl');
      expect(g.room).toBe('arena');
      expect(soloRules(id)).not.toBeNull();
    }
    expect(ROOM_RULES.arena).toBeDefined();
  });
});
