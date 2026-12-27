import { describe, expect, it } from 'vitest';
import { DEFAULT_BRAIN_PERF_SETTINGS } from './brain-performance.js';
import {
  BRAIN_LEVELS,
  COGNITIVE_SKILLS,
  COGNITIVE_SKILL_INFO,
  EMPTY_BRAIN_XP,
  BRAIN_XP_DAILY_CAP,
  buildProgress,
  brainLevelFor,
  foldXp,
  gamesForSkill,
  runXp,
  skillScores,
  skillsForGame,
  type ProgressRun,
} from './brain-progress.js';
import { BRAIN_GAMES, brainGame } from './brain-registry.js';

const now = new Date('2026-12-27T12:00:00Z');
const run = (p: Partial<ProgressRun> = {}, minutesAgo = 0): ProgressRun => ({
  id: 'r',
  game: 'brain-quickcalc',
  category: 'math',
  difficulty: 'medium',
  right: 10,
  wrong: 0,
  elapsedMs: 60_000,
  completed: true,
  points: 0,
  at: new Date(now.getTime() - minutesAgo * 60_000),
  ...p,
});

describe('skills', () => {
  it('every arena game counts for a skill and every skill has real games', () => {
    for (const g of BRAIN_GAMES) expect(skillsForGame(g.id).length, g.id).toBeGreaterThan(0);
    for (const s of COGNITIVE_SKILLS) {
      expect(gamesForSkill(s).length, s).toBeGreaterThanOrEqual(3);
      const practice = COGNITIVE_SKILL_INFO[s].practice;
      expect(brainGame(practice), practice).toBeTruthy();
      expect(skillsForGame(practice)[0]).toBe(s);
    }
  });
  it('scores only what was played, inside the window', () => {
    const out = skillScores(
      [run(), run({ game: 'brain-digits', category: 'memory' }, 60 * 24 * 200)],
      now,
    );
    expect(out.find((x) => x.skill === 'mathematics')).toMatchObject({
      runs: 1,
      provisional: true,
    });
    expect(out.find((x) => x.skill === 'mathematics')!.score).toBeGreaterThan(50);
    expect(out.find((x) => x.skill === 'memory')!.score).toBeNull();
  });
  it('reaction speed rewards fast right answers, not fast guessing', () => {
    const g = { game: 'brain-gonogo', category: 'attention' as const, right: 20 };
    const s = (p: Partial<ProgressRun>) =>
      skillScores([run({ ...g, ...p })], now).find((x) => x.skill === 'reaction')!.score!;
    expect(s({ elapsedMs: 60_000 })).toBeGreaterThan(s({ elapsedMs: 240_000 }));
    expect(s({ right: 10, wrong: 10, elapsedMs: 20_000 })).toBeLessThan(s({ elapsedMs: 120_000 }));
  });
});

describe('Brain XP', () => {
  it('counts answers, accuracy, time, difficulty, runs in a row, daily and improvement', () => {
    const base = runXp(run(), EMPTY_BRAIN_XP).total;
    expect(runXp(run({ right: 15 }), EMPTY_BRAIN_XP).answers).toBeGreaterThan(
      runXp(run(), EMPTY_BRAIN_XP).answers,
    );
    expect(runXp(run({ wrong: 3 }), EMPTY_BRAIN_XP).total).toBeLessThan(base);
    expect(runXp(run({ elapsedMs: 300_000 }), EMPTY_BRAIN_XP).total).toBeLessThan(base);
    expect(runXp(run({ difficulty: 'impossible' }), EMPTY_BRAIN_XP).total).toBeGreaterThan(base);
    expect(runXp(run(), { ...EMPTY_BRAIN_XP, streak: 3 }).streak).toBe(6);
    expect(runXp(run({ daily: true }), EMPTY_BRAIN_XP).daily).toBe(20);
    const slow = foldXp(EMPTY_BRAIN_XP, [run({ elapsedMs: 200_000 }, 10)]);
    expect(runXp(run(), slow).improvement).toBe(10);
    expect(runXp(run({ right: 0, wrong: 10, completed: false }), EMPTY_BRAIN_XP).total).toBe(0);
  });
  it('folding in steps gives the same total as all at once and never counts twice', () => {
    const runs = Array.from({ length: 12 }, (_, i) => run({ right: 5 + i }, (12 - i) * 60 * 5));
    const all = foldXp(EMPTY_BRAIN_XP, runs);
    const steps = foldXp(foldXp(foldXp(EMPTY_BRAIN_XP, runs.slice(0, 5)), runs.slice(0, 9)), runs);
    expect(steps).toEqual(all);
    expect(EMPTY_BRAIN_XP.best).toEqual({});
  });
  it('stops at the daily cap', () => {
    const out = foldXp(
      EMPTY_BRAIN_XP,
      Array.from({ length: 60 }, (_, i) => run({}, 60 - i)),
    );
    expect(out.xp).toBe(BRAIN_XP_DAILY_CAP);
  });
});

describe('challenge levels', () => {
  it('has the ten named levels, each harder than the last', () => {
    expect(BRAIN_LEVELS.map((l) => l.label)).toEqual([
      'Beginner',
      'Explorer',
      'Thinker',
      'Strategist',
      'Analyst',
      'Genius',
      'Mastermind',
      'Grandmaster',
      'Elite Intelligence',
      'Brain Champion',
    ]);
    BRAIN_LEVELS.slice(1).forEach((l, i) => {
      expect(l.minXp).toBeGreaterThan(BRAIN_LEVELS[i]!.minXp);
      expect(l.minSkills).toBeGreaterThanOrEqual(BRAIN_LEVELS[i]!.minSkills);
    });
  });
  it('needs XP and variety', () => {
    expect(brainLevelFor(0, 0)).toMatchObject({ level: 1, next: 2, progress: 0 });
    expect(brainLevelFor(30_000, 1)).toMatchObject({
      level: 2,
      progress: 1,
      needs: ['1 more skill to try'],
    });
    expect(brainLevelFor(30_000, 8)).toMatchObject({ level: 10, next: null, needs: [] });
    expect(brainLevelFor(850, 3).progress).toBeCloseTo(0.5);
  });
});

describe('dashboard progress', () => {
  it('is empty and honest for a new player', () => {
    const p = buildProgress({ state: EMPTY_BRAIN_XP, runs: [], now });
    expect(p).toMatchObject({ xp: 0, strongest: null });
    expect(p.skills.every((s) => s.score === null)).toBe(true);
    expect(p.improve).toHaveLength(3);
    expect(p.note).toContain('not a scientific IQ test');
  });
  it('names the best skill and what to work on', () => {
    const runs = [
      ...Array.from({ length: 4 }, (_, i) => run({ difficulty: 'hard' }, i)),
      ...Array.from({ length: 4 }, (_, i) =>
        run(
          { game: 'brain-spelling', category: 'language', right: 4, wrong: 6, difficulty: 'easy' },
          i,
        ),
      ),
    ];
    const p = buildProgress({
      state: foldXp(EMPTY_BRAIN_XP, runs),
      runs,
      now,
      settings: DEFAULT_BRAIN_PERF_SETTINGS,
    });
    expect(p.strongest).toBe('mathematics');
    expect(p.improve[0]!.skill).toBe('verbal');
  });
});
