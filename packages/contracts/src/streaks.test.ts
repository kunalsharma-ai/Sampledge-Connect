import { describe, expect, it } from 'vitest';
import { addDays } from './insights.js';
import {
  REWARD_BADGES,
  lockerFor,
  LOCKER_ITEMS,
  DEFAULT_EFFECT,
  shareText,
  communityChallenge,
  EMPTY_STREAK,
  applyStreakDay,
  friendStatus,
  levelFor,
  lookAt,
  periodKey,
  restoreStreak,
  streakDayFor,
  xpForLevel,
  type StreakState,
} from './streaks.js';

const run = (days: string[], brk?: { from: string; until: string }) => {
  let s: StreakState = EMPTY_STREAK;
  const steps = [];
  for (const d of days) {
    const step = applyStreakDay(s, d, brk);
    steps.push(step);
    s = step.state;
  }
  return { s, steps };
};
const seq = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));

describe('streaks', () => {
  it('counts consecutive days once each', () => {
    const { s, steps } = run(['2026-12-01', '2026-12-02', '2026-12-02', '2026-12-03']);
    expect(s.current).toBe(3);
    expect(s.totalDays).toBe(3);
    expect(steps[2]!.event).toBe('none');
    expect(steps[3]!.milestone).toBe(3);
  });

  it('earns a freeze every 7 days and uses it on a missed day', () => {
    const { s } = run(seq('2026-12-01', 7));
    expect(s.freezes).toBe(1);
    const step = applyStreakDay(s, '2026-12-09'); // missed the 8th
    expect(step.event).toBe('extended');
    expect(step.freezesUsed).toBe(1);
    expect(step.state.current).toBe(8);
    expect(step.state.frozenDays).toEqual(['2026-12-08']);
  });

  it('resets when the gap is bigger than the freezes, and remembers the lost run', () => {
    const { s } = run(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    const step = applyStreakDay(s, '2026-12-07');
    expect(step.event).toBe('reset');
    expect(step.state.current).toBe(1);
    expect(step.state.lost).toEqual({ length: 4, day: '2026-12-05' });
    expect(step.state.completedRuns).toBe(1);
    expect(step.state.longest).toBe(4);
  });

  it('break mode days never break a streak', () => {
    const brk = { from: '2026-12-03', until: '2026-12-08' };
    const { s } = run(['2026-12-01', '2026-12-02', '2026-12-09'], brk);
    expect(s.current).toBe(3);
    expect(lookAt({ ...s, lastDay: '2026-12-02', current: 2 }, '2026-12-05', brk).status).toBe(
      'paused',
    );
  });

  it('looks at risk, frozen or lost without new activity', () => {
    const { s } = run(seq('2026-12-01', 7)); // 1 freeze, last 12-07
    expect(lookAt(s, '2026-12-07').status).toBe('done');
    expect(lookAt(s, '2026-12-08').status).toBe('at_risk');
    expect(lookAt(s, '2026-12-09')).toMatchObject({ status: 'frozen', freezesPending: 1 });
    const lost = lookAt(s, '2026-12-10');
    expect(lost.status).toBe('lost');
    expect(lost.current).toBe(0);
    expect(lost.restore).toMatchObject({ length: 7, available: true });
    expect(lookAt(s, '2026-12-14').restore).toBeNull();
  });

  it('restores a lost streak after two actions today, once per 30 days', () => {
    const { s } = run(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-07']);
    expect(restoreStreak(s, '2026-12-07', 1)).toBeNull();
    const r = restoreStreak(s, '2026-12-07', 2)!;
    expect(r.current).toBe(5);
    expect(r.lost).toBeNull();
    const again = applyStreakDay({ ...r, current: 3 }, '2026-12-20');
    expect(restoreStreak(again.state, '2026-12-20', 2)).toBeNull(); // cooldown
  });

  it('counts the grace hour for yesterday only when it rescues a live streak', () => {
    const tz = 'Asia/Kolkata';
    const at = new Date('2026-12-09T19:00:00Z'); // 00:30 on 12-10 in India
    expect(streakDayFor(at, tz, '2026-12-08')).toBe('2026-12-09');
    expect(streakDayFor(at, tz, '2026-12-09')).toBe('2026-12-10');
    expect(streakDayFor(at, tz, null)).toBe('2026-12-10');
    expect(streakDayFor(new Date('2026-12-10T04:00:00Z'), 'America/New_York', null)).toBe(
      '2026-12-09',
    );
  });

  it('levels grow and periods are stable', () => {
    expect(levelFor(0)).toBe(1);
    expect(levelFor(99)).toBe(1);
    expect(levelFor(100)).toBe(2);
    expect(levelFor(xpForLevel(10))).toBe(10);
    expect(periodKey('week', new Date('2026-12-16T10:00:00Z'))).toBe('w2026-12-14');
    expect(periodKey('month', new Date('2026-12-16T10:00:00Z'))).toBe('2026-12');
  });

  it('friend streak status for each side', () => {
    const f = { lastDay: '2026-12-15', current: 4, today: { day: '2026-12-16', by: ['a'] } };
    expect(friendStatus(f, 'a', '2026-12-16')).toBe('waiting_them');
    expect(friendStatus(f, 'b', '2026-12-16')).toBe('waiting_you');
    expect(friendStatus({ ...f, today: null }, 'a', '2026-12-16')).toBe('at_risk');
    expect(friendStatus({ ...f, lastDay: '2026-12-16' }, 'a', '2026-12-16')).toBe('done');
  });
});

describe('shareText', () => {
  const facts = {
    flame: 23,
    level: 10,
    streaks: [{ kind: 'status' as const, current: 23, longest: 41 }],
    badges: ['streak-status-7'],
  };
  it('writes the real numbers', () => {
    expect(shareText({ what: 'flame' }, facts)).toContain('23-day flame');
    expect(shareText({ what: 'streak', kind: 'status' }, facts)).toContain('23-day status streak');
    expect(shareText({ what: 'level' }, facts)).toContain('level 10');
  });
  it("refuses streaks and badges you don't have", () => {
    expect(shareText({ what: 'streak', kind: 'games' }, facts)).toBeNull();
    expect(shareText({ what: 'badge', badgeId: 'games-wins-10' }, facts)).toBeNull();
    expect(shareText({ what: 'flame' }, { ...facts, flame: 0 })).toBeNull();
  });
});

describe('communityChallenge', () => {
  it('sums the week, counts the community streak and scales the goal', () => {
    // 2026-12-16 is a Wednesday: the week starts Monday 2026-12-14.
    const c = communityChallenge(
      'c1',
      { '2026-12-12': 1, '2026-12-13': 3, '2026-12-14': 4, '2026-12-15': 3, '2026-12-16': 1 },
      10,
      '2026-12-16',
    );
    expect(c.weekStart).toBe('2026-12-14');
    expect(c.progress).toBe(8);
    expect(c.goal).toBe(20);
    expect(c.days).toHaveLength(7);
    // Today isn't there yet (1 < 3), so the streak counts back from yesterday: 15, 14, 13.
    expect(c.streak).toBe(3);
    expect(communityChallenge('c1', {}, 2, '2026-12-16').goal).toBe(10);
  });
});

describe('rewards locker', () => {
  it('unlocks by level and badges, and keeps only unlocked items equipped', () => {
    const l = lockerFor(5, ['friend-7'], {
      frame: 'frame-flame',
      flair: 'flair-legend',
      effect: 'effect-gold',
    });
    expect(l.equipped).toEqual({ frame: 'frame-flame', flair: null, effect: DEFAULT_EFFECT });
    expect(l.items.find((i) => i.id === 'flair-bestie')?.unlocked).toBe(true);
    expect(l.items.find((i) => i.id === 'frame-legend')?.how).toBe('Reach level 35');
    // Every badge-gated item points at a badge that exists.
    for (const i of LOCKER_ITEMS)
      if ('badge' in i.unlock)
        expect(REWARD_BADGES.some((b) => 'badge' in i.unlock && b.id === i.unlock.badge)).toBe(
          true,
        );
  });
});
