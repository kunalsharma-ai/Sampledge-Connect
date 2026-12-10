import { describe, expect, it } from 'vitest';
import {
  dayRange,
  insightChange,
  resolvePeriod,
  rollupDays,
  startOfDayIn,
  todayIn,
  type InsightDay,
} from './insights.js';

const today = '2026-12-10'; // a Thursday

describe('resolvePeriod', () => {
  it('compares rolling periods with the same number of days just before', () => {
    expect(resolvePeriod({ period: 'last_7_days' }, today)).toMatchObject({
      from: '2026-12-04',
      to: '2026-12-10',
      compareFrom: '2026-11-27',
      compareTo: '2026-12-03',
      days: 7,
    });
    expect(resolvePeriod({ period: 'today' }, today)).toMatchObject({
      from: today,
      compareFrom: '2026-12-09',
      compareTo: '2026-12-09',
    });
  });

  it('compares this month so far with the same days of last month', () => {
    expect(resolvePeriod({ period: 'this_month' }, today)).toMatchObject({
      from: '2026-12-01',
      to: today,
      compareFrom: '2026-11-01',
      compareTo: '2026-11-10',
    });
    // 31 March so far vs February: clamped to the end of February.
    expect(resolvePeriod({ period: 'this_month' }, '2027-03-31')).toMatchObject({
      compareFrom: '2027-02-01',
      compareTo: '2027-02-28',
    });
  });

  it('compares whole previous periods with the one before', () => {
    expect(resolvePeriod({ period: 'previous_month' }, today)).toMatchObject({
      from: '2026-11-01',
      to: '2026-11-30',
      compareFrom: '2026-10-01',
      compareTo: '2026-10-31',
    });
    expect(resolvePeriod({ period: 'previous_quarter' }, today)).toMatchObject({
      from: '2026-07-01',
      to: '2026-09-30',
      compareFrom: '2026-04-01',
      compareTo: '2026-06-30',
    });
    expect(resolvePeriod({ period: 'previous_year' }, today)).toMatchObject({
      from: '2025-01-01',
      to: '2025-12-31',
      compareFrom: '2024-01-01',
      compareTo: '2024-12-31',
    });
  });

  it('starts weeks on Monday or Sunday', () => {
    expect(resolvePeriod({ period: 'this_week' }, today)).toMatchObject({
      from: '2026-12-07',
      compareFrom: '2026-11-30',
      compareTo: '2026-12-03',
    });
    expect(resolvePeriod({ period: 'this_week', weekStartsOn: 0 }, today).from).toBe('2026-12-06');
    expect(resolvePeriod({ period: 'previous_week' }, today)).toMatchObject({
      from: '2026-11-30',
      to: '2026-12-06',
    });
  });

  it('handles quarters, years and six months', () => {
    expect(resolvePeriod({ period: 'this_quarter' }, today)).toMatchObject({
      from: '2026-10-01',
      compareFrom: '2026-07-01',
      compareTo: '2026-09-09',
    });
    expect(resolvePeriod({ period: 'this_year' }, today)).toMatchObject({
      from: '2026-01-01',
      compareFrom: '2025-01-01',
      compareTo: '2025-12-10',
    });
    expect(resolvePeriod({ period: 'last_6_months' }, today).from).toBe('2026-06-11');
  });

  it('orders, clamps and compares custom ranges', () => {
    const r = resolvePeriod({ period: 'custom', from: '2026-12-20', to: '2026-12-01' }, today);
    expect(r).toMatchObject({ from: '2026-12-01', to: today, days: 10 });
    expect(r.compareTo).toBe('2026-11-30');
    expect(r.compareFrom).toBe('2026-11-21');
    expect(() => resolvePeriod({ period: 'custom' }, today)).toThrow();
  });
});

describe('time zones', () => {
  it('finds the start of a local day, across daylight saving', () => {
    expect(startOfDayIn('2026-12-10', 'Asia/Kolkata').toISOString()).toBe(
      '2026-12-09T18:30:00.000Z',
    );
    expect(startOfDayIn('2026-07-01', 'America/New_York').toISOString()).toBe(
      '2026-07-01T04:00:00.000Z',
    );
    expect(startOfDayIn('2026-03-08', 'America/New_York').toISOString()).toBe(
      '2026-03-08T05:00:00.000Z',
    );
    expect(startOfDayIn('2026-03-09', 'America/New_York').toISOString()).toBe(
      '2026-03-09T04:00:00.000Z',
    );
    expect(startOfDayIn('2026-12-10', 'UTC').toISOString()).toBe('2026-12-10T00:00:00.000Z');
  });

  it('knows today in a zone', () => {
    const t = new Date('2026-12-09T20:00:00Z');
    expect(todayIn('Asia/Kolkata', t)).toBe('2026-12-10');
    expect(todayIn('America/Los_Angeles', t)).toBe('2026-12-09');
  });
});

describe('helpers', () => {
  it('rolls days into weeks and months, keeping the running follower total', () => {
    const days: InsightDay[] = dayRange('2026-11-29', '2026-12-02').map((date, i) => ({
      date,
      followers: 10 + i,
      followersGained: 1,
      followersLost: 0,
      profileVisits: 2,
      profileImpressions: 0,
      impressions: 0,
      postImpressions: 0,
      statusViews: 0,
      postViews: 0,
      engagements: 0,
      reactions: 0,
      comments: 0,
      shares: 0,
      saves: 0,
    }));
    const months = rollupDays(days, 'month');
    expect(months.map((m) => [m.date, m.followers, m.followersGained, m.profileVisits])).toEqual([
      ['2026-11-01', 11, 2, 4],
      ['2026-12-01', 13, 2, 4],
    ]);
    const weeks = rollupDays(days, 'week');
    expect(weeks.map((w) => w.date)).toEqual(['2026-11-23', '2026-11-30']);
  });

  it('never invents a percentage', () => {
    expect(insightChange(5, 0)).toBeNull();
    expect(insightChange(115, 100)).toBe(15);
    expect(insightChange(95, 100)).toBe(-5);
  });
});
