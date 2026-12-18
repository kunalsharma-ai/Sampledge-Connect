import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BRAIN_PERF_SETTINGS,
  brainIndex,
  buildSnapshot,
  categoryScore,
  iqStyleScore,
  perfLevelFor,
  practiceStreak,
  scoreRun,
  improvementPct,
  perfRecommend,
  type BrainRun,
} from './index.js';

const now = new Date('2026-12-18T12:00:00Z');
let n = 0;
function run(p: Partial<BrainRun>): BrainRun {
  return {
    id: `r${n++}`,
    game: 'brain-math-sprint',
    category: 'math',
    difficulty: 'medium',
    right: 10,
    wrong: 0,
    elapsedMs: 60_000,
    completed: true,
    points: 20,
    at: now,
    ...p,
  };
}

describe('brain performance scoring', () => {
  it('normalises by pace: a 30-second and a 10-minute session at the same pace score the same', () => {
    const short = scoreRun(run({ right: 12, elapsedMs: 30_000, difficulty: 'hard' }));
    const long = scoreRun(run({ right: 240, elapsedMs: 600_000, difficulty: 'hard' }));
    expect(short.score).toBe(long.score);
    expect(short.weight).toBe(1);
  });

  it('harder levels have a higher ceiling; accuracy matters', () => {
    const easy = scoreRun(run({ difficulty: 'easy', right: 30 }));
    const imp = scoreRun(run({ difficulty: 'impossible', right: 30 }));
    expect(easy.score).toBeLessThanOrEqual(70);
    expect(imp.score).toBe(100);
    const sloppy = scoreRun(run({ right: 5, wrong: 5 }));
    expect(sloppy.score).toBeLessThan(scoreRun(run({})).score);
  });

  it('tiny runs count less', () => {
    expect(scoreRun(run({ right: 2, wrong: 0 })).weight).toBeLessThan(0.5);
  });

  it('category score ignores runs outside the window and flags early estimates', () => {
    const old = run({ at: new Date('2026-01-01T00:00:00Z') });
    expect(categoryScore('math', [old], now).score).toBeNull();
    const c = categoryScore('math', [run({}), run({})], now);
    expect(c.provisional).toBe(true);
    expect(c.score).toBeGreaterThan(0);
  });

  it('index is capped by coverage; IQ-style maps 0-100 to 70-130', () => {
    const one = brainIndex([
      categoryScore('math', [run({ difficulty: 'impossible', right: 30 })], now),
    ]);
    expect(one).toBe(70);
    expect(iqStyleScore(0)).toBe(70);
    expect(iqStyleScore(100)).toBe(130);
    expect(iqStyleScore(null)).toBeNull();
  });

  it('levels need every threshold, so one great game is not Expert', () => {
    expect(perfLevelFor({ index: 99, runs: 1, points: 50, categories: 1 }).level).toBe('beginner');
    const adv = perfLevelFor({ index: 86, runs: 40, points: 2450, categories: 6 });
    expect(adv.level).toBe('advanced');
    expect(adv.next).toBe('expert');
    expect(adv.needs.join()).toContain('2,500 points');
  });

  it('practice streak counts consecutive days ending today or yesterday', () => {
    const d = (s: string) => run({ at: new Date(s) });
    const st = practiceStreak(
      [
        d('2026-12-18T08:00:00Z'),
        d('2026-12-17T08:00:00Z'),
        d('2026-12-16T08:00:00Z'),
        d('2026-12-10T08:00:00Z'),
      ],
      now,
    );
    expect(st).toEqual({ current: 3, best: 3 });
    expect(practiceStreak([d('2026-12-14T08:00:00Z')], now).current).toBe(0);
  });

  it('no improvement % without an earlier score', () => {
    expect(improvementPct([run({})], now)).toBeNull();
    const before = run({ at: new Date('2026-11-10T10:00:00Z'), right: 5, wrong: 5 });
    expect(improvementPct([run({}), before], now)).toBeGreaterThan(0);
  });

  it('recommends unplayed categories and stepping up', () => {
    const cats = [categoryScore('math', [run({ right: 30 }), run({ right: 30 })], now)];
    const tips = perfRecommend([...cats, categoryScore('typing', [], now)]);
    expect(tips[0]).toMatchObject({ category: 'typing', mode: 'easy' });
    expect(tips.some((t) => t.category === 'math')).toBe(true);
  });

  it('builds a full snapshot', () => {
    const runs = [
      run({ category: 'typing', game: 'brain-typing-test', wpm: 62, right: 60, wrong: 2 }),
      run({ category: 'geography', game: 'brain-flags', difficulty: 'hard' }),
      run({ difficulty: 'impossible', right: 8, wrong: 1 }),
    ];
    const s = buildSnapshot({ runs, points: 2450, now, catalogueSize: 20 });
    expect(s.index).not.toBeNull();
    expect(s.iqStyle).toBeGreaterThanOrEqual(70);
    expect(s.provisional).toBe(true);
    expect(s.categories).toHaveLength(7);
    expect(s.modes.find((m) => m.mode === 'impossible')?.cleared).toBe(1);
    expect(s.achievements.find((a) => a.id === 'wpm60')?.earned).toBe(true);
    expect(s.totals.points).toBe(2450);
    expect(DEFAULT_BRAIN_PERF_SETTINGS.leaderboard).toBe('org');
  });
});

describe('game → category', () => {
  it('uses the arena category, then words in the id', async () => {
    const { perfCategoryForGame, BRAIN_GAMES } = await import('./index.js');
    expect(perfCategoryForGame('brain-x', 'flags')).toBe('geography');
    expect(perfCategoryForGame('brain-typing-sprint')).toBe('typing');
    expect(perfCategoryForGame('brain-capital-quiz')).toBe('geography');
    expect(perfCategoryForGame('chess')).toBeNull();
    // Every registered arena game in a scored category lands in one of the 7.
    for (const g of BRAIN_GAMES)
      if (!['training', 'daily', 'battles'].includes(g.arena))
        expect(perfCategoryForGame(g.id), g.id).not.toBeNull();
  });
});
