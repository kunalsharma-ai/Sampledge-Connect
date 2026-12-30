import { describe, expect, it } from 'vitest';
import { HUB_GAMES } from './games-hub.js';
import {
  DEFAULT_MISSION_SETTINGS,
  MISSION_TEMPLATES,
  MissionSettingsSchema,
  gameOfTheDay,
  insightsFor,
  missionPeriod,
  pickMissions,
} from './game-missions.js';

describe('missions', () => {
  it('has unique template ids and sensible targets', () => {
    expect(new Set(MISSION_TEMPLATES.map((m) => m.id)).size).toBe(MISSION_TEMPLATES.length);
    for (const m of MISSION_TEMPLATES) expect(m.target).toBeGreaterThan(0);
  });

  it('works out periods in UTC', () => {
    const now = new Date('2026-12-17T23:30:00Z'); // a Thursday
    expect(missionPeriod('daily', now)).toMatchObject({ key: '2026-12-17' });
    const w = missionPeriod('weekly', now);
    expect(w.key).toBe('w2026-12-14');
    expect(w.end.toISOString()).toBe('2026-12-21T00:00:00.000Z');
    const m = missionPeriod('monthly', now);
    expect(m.key).toBe('m2026-12');
    expect(m.end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('picks the same missions for the same person and period, Game of the Day first', () => {
    const a = pickMissions(DEFAULT_MISSION_SETTINGS, 'daily', 'u1', '2026-12-17');
    const b = pickMissions(DEFAULT_MISSION_SETTINGS, 'daily', 'u1', '2026-12-17');
    expect(a.map((m) => m.id)).toEqual(b.map((m) => m.id));
    expect(a).toHaveLength(3);
    expect(a[0]!.metric).toBe('gotd');
  });

  it('respects switched-off templates, counts, points and the master switch', () => {
    const s = MissionSettingsSchema.parse({
      disabled: ['d-gotd'],
      counts: { daily: 2, weekly: 1, monthly: 0 },
      points: { 'd-easy': 99 },
    });
    const daily = pickMissions(s, 'daily', 'u1', '2026-12-17');
    expect(daily).toHaveLength(2);
    expect(daily.some((m) => m.id === 'd-gotd')).toBe(false);
    expect(pickMissions(s, 'monthly', 'u1', 'm2026-12')).toHaveLength(0);
    const all = pickMissions(
      { ...s, counts: { daily: 5, weekly: 1, monthly: 0 } },
      'daily',
      'u',
      'x',
    );
    // An owner can pay less than the template, never more.
    expect(all.find((m) => m.id === 'd-easy')?.points ?? 10).toBe(10);
    expect(pickMissions({ ...s, enabled: false }, 'daily', 'u1', '2026-12-17')).toEqual([]);
  });
});

describe('Game of the Day', () => {
  it('is stable for a day, honours a pin, and can be switched off', () => {
    const g1 = gameOfTheDay(DEFAULT_MISSION_SETTINGS, HUB_GAMES, 't1', '2026-12-17');
    expect(g1).not.toBeNull();
    expect(gameOfTheDay(DEFAULT_MISSION_SETTINGS, HUB_GAMES, 't1', '2026-12-17')?.id).toBe(g1!.id);
    const solo = HUB_GAMES.find((g) => g.modes.includes('solo'))!;
    const pinned = { ...DEFAULT_MISSION_SETTINGS, featured: { '2026-12-17': solo.id } };
    expect(gameOfTheDay(pinned, HUB_GAMES, 't1', '2026-12-17')?.id).toBe(solo.id);
    expect(
      gameOfTheDay(
        { ...DEFAULT_MISSION_SETTINGS, gameOfTheDay: false },
        HUB_GAMES,
        't1',
        '2026-12-17',
      ),
    ).toBeNull();
  });
});

describe('insights', () => {
  it('compares with your own last week only', () => {
    const lines = insightsFor({
      now: { played: 6, wins: 4, points: 80, winRate: 67 },
      before: { played: 4, wins: 1, points: 40, winRate: 25 },
    });
    expect(lines.join(' ')).toMatch(/2 more games/);
    expect(lines.join(' ')).toMatch(/up from 25% to 67%/);
  });
});
