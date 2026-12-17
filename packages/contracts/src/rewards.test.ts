import { describe, expect, it } from 'vitest';
import {
  dayStreak,
  freezeBlocked,
  milestonesFor,
  periodStreaks,
  soloProgress,
  soloRules,
  streakRuns,
  weekOf,
} from './index.js';

describe('rewards and streak details', () => {
  it('weekOf is the Monday', () => {
    expect(weekOf('2026-12-17')).toBe('2026-12-14');
    expect(weekOf('2026-12-14')).toBe('2026-12-14');
    expect(weekOf('2026-12-20')).toBe('2026-12-14');
  });

  it('weekly and monthly streaks count units in a row, alive until the unit after', () => {
    const days = ['2026-11-30', '2026-12-08', '2026-12-15'];
    const r = periodStreaks(days, '2026-12-17');
    expect(r.weekly.current).toBe(3);
    expect(r.monthly).toMatchObject({ current: 2, longest: 2 });
    // Last week active, nothing yet this week: still alive.
    expect(periodStreaks(['2026-12-08'], '2026-12-17').weekly.current).toBe(1);
    expect(periodStreaks(['2026-11-30'], '2026-12-17').weekly.current).toBe(0);
  });

  it('day streaks and runs', () => {
    expect(dayStreak(['2026-12-15', '2026-12-16'], '2026-12-17')).toMatchObject({
      current: 2,
      longest: 2,
      longestDay: '2026-12-16',
    });
    const runs = streakRuns('status', ['2026-12-01', '2026-12-02', '2026-12-05'], '2026-12-17');
    expect(runs).toEqual([
      { kind: 'status', start: '2026-12-01', end: '2026-12-02', days: 2, state: 'ended' },
    ]);
  });

  it('milestones: completed, active, upcoming, locked; missed after a loss', () => {
    const s = {
      kind: 'status' as const,
      current: 4,
      longest: 4,
      off: false,
      status: 'done',
      restore: null,
    };
    const ms = milestonesFor(
      s,
      new Map([['streak-status-3', '2026-12-10T10:00:00Z']]),
      null,
      '2026-12-17',
    );
    expect(ms.map((m) => m.state).slice(0, 4)).toEqual([
      'completed',
      'active',
      'upcoming',
      'locked',
    ]);
    expect(ms[1]).toMatchObject({ days: 7, remaining: 3 });
    const lost = milestonesFor(
      { ...s, current: 0, status: 'lost', restore: { length: 5, available: true } },
      new Map([['streak-status-3', 'x']]),
      '2026-12-16',
      '2026-12-17',
    );
    expect(lost[1]).toMatchObject({ days: 7, state: 'missed', remaining: 2 });
  });

  it('freeze rules', () => {
    expect(freezeBlocked({ current: 0, freezes: 0 })).toBeTruthy();
    expect(freezeBlocked({ current: 3, freezes: 2 })).toBeTruthy();
    expect(freezeBlocked({ current: 3, freezes: 1 })).toBeNull();
  });

  it('progress of a solo game from its state', () => {
    const r = soloRules('sudoku')!;
    const st = r.create(7, 'easy');
    const p = soloProgress('sudoku', st, r.status(st));
    expect(p.pct).toBe(0);
    expect(p.stage).toMatch(/0 of \d+ squares filled/);
    const q = soloRules('trivia-science')!;
    const qs = q.create(3, 'easy');
    expect(soloProgress('trivia-science', qs, q.status(qs)).level).toMatch(/Question 1 of \d+/);
    const v = soloRules('vs:chess')!;
    const vs = v.create(1, 'medium');
    expect(soloProgress('vs:chess', vs, v.status(vs))).toMatchObject({
      pct: null,
      level: 'Medium',
      stage: 'Your first move',
    });
  });
});
