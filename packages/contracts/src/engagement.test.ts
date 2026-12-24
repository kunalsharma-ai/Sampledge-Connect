import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENGAGEMENT_CONFIG,
  EngagementConfigSchema,
  challengeProgress,
  challengeWindow,
  eventPct,
  fillEngagementConfig,
  fillText,
  finishedActivities,
  protectedDays,
  rankFor,
  rulesFor,
} from './engagement.js';
import {
  EMPTY_STREAK,
  applyStreakDay,
  breakStreak,
  lookAt,
  restoreStreak,
  streakDayFor,
  type StreakState,
} from './streaks.js';

const c = DEFAULT_ENGAGEMENT_CONFIG;
const rules = rulesFor(c, 'overall');
const at = (s: Partial<StreakState>): StreakState => ({ ...EMPTY_STREAK, ...s });

describe('engagement rules', () => {
  it('the defaults are valid, and an old saved version is completed', () => {
    expect(EngagementConfigSchema.safeParse(c).success).toBe(true);
    const old = fillEngagementConfig({ enabled: false, points: { dailyCap: 50 } });
    expect(old).toMatchObject({ enabled: false, points: { dailyCap: 50, weeklyDays: 5 } });
    expect(EngagementConfigSchema.safeParse(old).success).toBe(true);
  });

  it('opening the app is no finished activity; a real one is', () => {
    expect(finishedActivities(c, { login: 1 })).toBe(0);
    expect(finishedActivities(c, { chat: 2 })).toBe(0);
    expect(finishedActivities(c, { chat: 3, status: 1, login: 1 })).toBe(2);
  });

  it('ranks follow the longest run', () => {
    expect(rankFor(c.ranks, 2)).toBeNull();
    expect(rankFor(c.ranks, 49)?.title).toBe('Streak Champion');
    expect(rankFor(c.ranks, 900)?.title).toBe('Ultimate Streak Legend');
  });

  it('challenge rounds and progress', () => {
    const week = c.challenges.find((x) => x.repeat === 'week')!;
    expect(challengeWindow(week, '2026-12-24')).toEqual({
      key: 'w2026-12-21',
      start: '2026-12-21',
      end: '2026-12-27',
    });
    expect(challengeWindow({ ...week, status: 'paused' }, '2026-12-24')).toBeNull();
    expect(
      challengeWindow(
        { ...week, repeat: 'once', from: '2027-01-01', to: '2027-01-05' },
        '2026-12-24',
      ),
    ).toBeNull();
    const facts = {
      days: [
        { day: '2026-12-20', xp: 10, counts: { chat: 9 } },
        { day: '2026-12-21', xp: 10, counts: { chat: 3 } },
        { day: '2026-12-23', xp: 5, counts: { chat: 1 } },
      ],
      streak: 4,
      finished: (n: Partial<Record<string, number>>) => finishedActivities(c, n) > 0,
    };
    const win = { start: '2026-12-21', end: '2026-12-27' };
    expect(challengeProgress({ metric: 'chat' }, win, facts)).toBe(4);
    expect(challengeProgress({ metric: 'active_days' }, win, facts)).toBe(1);
    expect(challengeProgress({ metric: 'points' }, win, facts)).toBe(15);
    expect(challengeProgress({ metric: 'streak' }, win, facts)).toBe(4);
  });

  it('bonus events and texts', () => {
    const e = {
      id: 'x',
      title: 'Double',
      multiplierPct: 200,
      from: '2026-12-24T00:00:00.000Z',
      to: '2026-12-25T00:00:00.000Z',
      enabled: true,
    };
    expect(eventPct({ events: [e] }, new Date('2026-12-24T10:00:00Z'))).toBe(200);
    expect(eventPct({ events: [e] }, new Date('2026-12-25T00:00:00Z'))).toBe(100);
    expect(fillText('{days} days, {other}', { days: 7 })).toBe('7 days, {other}');
  });

  it('outages protect the local day they fall on, when long enough', () => {
    const w = { from: '2026-12-23T20:00:00.000Z', to: '2026-12-23T21:30:00.000Z', auto: true };
    expect(protectedDays([w], 'UTC', c.protection)).toEqual(['2026-12-23']);
    expect(protectedDays([w], 'Asia/Kolkata', c.protection)).toEqual(['2026-12-24']);
    expect(protectedDays([w], 'UTC', { auto: true, minMinutes: 120 })).toEqual([]);
  });
});

describe('breaking and recovering', () => {
  const run = at({ current: 12, longest: 12, lastDay: '2026-12-20', totalDays: 12 });

  it('is at risk on the day after, and lost the day after that', () => {
    expect(lookAt(run, '2026-12-21', null, 0, rules).status).toBe('at_risk');
    expect(breakStreak(run, '2026-12-21', null, rules)).toBeNull();
    const broken = breakStreak(run, '2026-12-22', null, rules)!;
    expect(broken).toMatchObject({
      current: 0,
      longest: 12,
      lost: { length: 12, day: '2026-12-21' },
    });
    // Settled once: nothing more to break.
    expect(breakStreak(broken, '2026-12-23', null, rules)).toBeNull();
    // A freeze that covered the first missed day still shows on that day.
    const later = breakStreak({ ...run, freezes: 1 }, '2026-12-23', null, rules)!;
    expect(later.lost!.day).toBe('2026-12-22');
    expect(later.frozenDays).toContain('2026-12-21');
  });

  it('a freeze or a protected day keeps it', () => {
    expect(breakStreak({ ...run, freezes: 1 }, '2026-12-22', null, rules)).toBeNull();
    const brk = { from: '', until: '', days: ['2026-12-21'] };
    expect(breakStreak(run, '2026-12-22', brk, rules)).toBeNull();
    expect(applyStreakDay(run, '2026-12-22', brk, rules).state).toMatchObject({
      current: 13,
      freezes: run.freezes,
    });
  });

  it('comes back within the window, and starts again after it', () => {
    const broken = breakStreak(run, '2026-12-22', null, rules)!;
    expect(restoreStreak(broken, '2026-12-22', 0, rules)).toBeNull();
    const again = applyStreakDay(broken, '2026-12-22', null, rules).state;
    const back = restoreStreak(again, '2026-12-22', c.recovery.needs, rules)!;
    expect(back.current).toBe(13);
    expect(back.lost).toBeNull();
    expect(restoreStreak(broken, '2026-12-30', 5, rules)).toBeNull();
    // Paid for: the run is back, and today is still to do.
    expect(restoreStreak(broken, '2026-12-22', 0, rules, false)).toMatchObject({
      current: 12,
      lastDay: '2026-12-21',
    });
    expect(applyStreakDay(broken, '2026-12-30', null, rules)).toMatchObject({
      state: { current: 1, longest: 12 },
    });
  });

  it('the grace hour still counts for yesterday, only when that saves the streak', () => {
    const late = new Date('2026-12-22T00:30:00Z');
    expect(streakDayFor(late, 'UTC', '2026-12-20', 1)).toBe('2026-12-21');
    expect(streakDayFor(late, 'UTC', '2026-12-21', 1)).toBe('2026-12-22');
    expect(streakDayFor(late, 'UTC', '2026-12-20', 0)).toBe('2026-12-22');
  });
});
