import { describe, expect, it } from 'vitest';
import {
  CENTER_BRAIN_GAMES,
  CENTER_BRAIN_RULES,
  SENTENCE_POOL,
  codeMarks,
  gridPuzzle,
  riverPath,
  type CodeState,
  type GridState,
  type RiverState,
} from './brain-center.js';
import { seededRandom } from './games-rules.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';

const SEEDS = [1, 7, 42, 99, 1234, 777, 31, 8];
type Act = Record<string, unknown>;
/** Plays a whole game with `moves`, replays its log, and returns the end. */
function run<S>(id: string, seed: number, d: Difficulty, moves: (s: S) => Act[]): S {
  const rules = CENTER_BRAIN_RULES[id]!;
  let s = rules.create(seed, d) as S;
  const log: Act[] = [];
  for (let guard = 0; guard < 200 && !rules.status(s).done; guard++)
    for (const m of moves(s)) {
      const a = { ...m, t: log.length * 900 };
      rules.scene(s, a.t);
      s = rules.apply(s, a) as S;
      log.push(a);
    }
  rules.scene(s, 0);
  expect(log.reduce((x, a) => rules.apply(x, a), rules.create(seed, d))).toEqual(s);
  return s;
}
const show = (id: string, d: Difficulty, runs: { score: number }[]) => {
  if (process.env.SHOW) console.log(id, d, Math.round(runs.reduce((a, s) => a + s.score, 0) / runs.length)); // prettier-ignore
};

/** All codes that still fit what was said. */
function codes(s: CodeState): number[][] {
  let all: number[][] = [[]];
  for (let i = 0; i < s.code.length; i++)
    all = all.flatMap((c) =>
      Array.from({ length: s.colours }, (_, k) => k)
        .filter((k) => s.repeats || !c.includes(k))
        .map((k) => [...c, k]),
    );
  return all;
}

describe('Brain Arena games of the Gaming Center', () => {
  it('counts the pegs of a guess like the board game', () => {
    expect(codeMarks([0, 1, 2, 3], [0, 1, 2, 3])).toEqual([4, 0]);
    expect(codeMarks([0, 1, 2, 3], [3, 2, 1, 0])).toEqual([0, 4]);
    expect(codeMarks([0, 0, 1, 2], [0, 3, 0, 0])).toEqual([1, 1]);
    expect(codeMarks([1, 1, 1], [2, 2, 2])).toEqual([0, 0]);
  });

  it('Code Breaker: found on every level by who listens to the marks', () => {
    for (const d of DIFFICULTIES) {
      const runs = SEEDS.map((seed) => {
        let left: number[][] | null = null;
        return run<CodeState>('brain-codebreaker', seed, d, (s) => {
          left ??= codes(s);
          const last = s.guesses.at(-1);
          if (last) {
            const want = String(codeMarks(s.code, last));
            left = left.filter((c) => String(codeMarks(c, last)) === want);
          }
          return [...left[0]!.map((put) => ({ put })), { check: true }];
        });
      });
      show('brain-codebreaker', d, runs);
      expect(runs.filter((s) => s.over === 'won').length, d).toBeGreaterThanOrEqual(6);
    }
  });

  it('River Crossing: every crossing can be done within its limit, and slips cost', () => {
    for (const d of DIFFICULTIES) {
      const runs = SEEDS.map((seed) => {
        const crews = riverPath((CENTER_BRAIN_RULES['brain-river']!.create(seed, d) as RiverState).p)!.crews; // prettier-ignore
        return run<RiverState>('brain-river', seed, d, () => [
          ...crews.shift()!.map((pick) => ({ pick })),
          { go: true },
        ]);
      });
      show('brain-river', d, runs);
      for (const s of runs) {
        expect(s.over, `${d} ${s.p.title}`).toBe('won');
        expect(s.used).toBe(s.p.best);
      }
      if (process.env.SHOW) console.log(d, [...new Set(runs.map((s) => `${s.p.title} ${s.p.best}`))].join(', ')); // prettier-ignore
    }
    // Taking the cabbage first leaves the wolf with the goat.
    const rules = CENTER_BRAIN_RULES['brain-river']!;
    const seed = Array.from({ length: 200 }, (_, i) => i).find((i) => (rules.create(i, 'medium') as RiverState).p.eats.length)!; // prettier-ignore
    let s = rules.create(seed, 'medium') as RiverState;
    for (const a of [{ pick: 0 }, { pick: 3 }, { go: true }]) s = rules.apply(s, { ...a, t: 1 });
    expect([s.mistakes, s.over_, s.far]).toEqual([1, 0, false]);
    expect(s.said).toMatch(/would get/);
    expect(() => rules.apply(s, { go: true, t: 1 })).toThrow('Pick who goes first');
  });

  it('Logic Grid: exactly one answer fits the clues, and it is the right one', () => {
    for (const d of DIFFICULTIES) {
      for (const seed of SEEDS) {
        const p = gridPuzzle(seededRandom(seed), d);
        expect(p.fits, `${d} ${seed}`).toBe(1);
        expect(p.clues.length).toBeGreaterThan(0);
        expect(new Set(p.clues).size).toBe(p.clues.length);
      }
      const runs = SEEDS.map((seed) =>
        run<GridState>('brain-logicgrid', seed, d, (s) => [
          // Once for ✗, twice for ✓.
          ...s.topics.flatMap((_, topic) =>
            s.answer[topic]!.flatMap((o, p) => {
              const tap = { topic, cell: p * s.names.length + o };
              return [tap, tap];
            }),
          ),
          { check: true },
        ]),
      );
      show('brain-logicgrid', d, runs);
      for (const s of runs) expect(s.over, d).toBe('won');
      if (process.env.SHOW) console.log(d, runs[0]!.clues.join(' | '));
    }
  });

  it('refuses moves that do not exist', () => {
    for (const g of CENTER_BRAIN_GAMES) {
      const r = CENTER_BRAIN_RULES[g.id]!;
      for (const a of [{ put: 99 }, { pick: -1 }, { topic: 9, cell: 0 }, { cell: 1.5 }, {}])
        expect(() => r.apply(r.create(3, 'easy'), { ...a, t: 0 }), g.id).toThrow();
      const over = r.apply(r.create(3, 'easy'), { quit: true, t: 0 });
      expect(r.status(over)).toMatchObject({ done: true, won: false, score: 0 });
      expect(() => r.apply(over, { check: true, t: 1 }), g.id).toThrow('over');
    }
  });

  it('Sentence Builder: no word twice, a capital first and a stop last', () => {
    for (const { text } of SENTENCE_POOL) {
      const words = text.split(' ');
      expect(new Set(words).size, text).toBe(words.length);
      expect(text, text).toMatch(/^[A-Z].*[.?]$/);
      expect(words.length).toBeLessThanOrEqual(12);
    }
    expect(new Set(SENTENCE_POOL.map((x) => x.text)).size).toBe(SENTENCE_POOL.length);
  });
});
