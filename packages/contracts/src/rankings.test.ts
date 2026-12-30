import { describe, expect, it } from 'vitest';
import {
  LEAGUE_UP,
  RANKING_BOARDS,
  RANKING_INFO,
  RANKING_LEAGUES,
  RANKING_SWITCHES,
  RANKING_SWITCH_LABELS,
  RankingQuerySchema,
  SetRankingPrefsSchema,
  dailyPick,
  nextTier,
  rankingPeriod,
  seasonOf,
} from './rankings.js';

describe('rankings', () => {
  it('reads a query from an address, with its defaults', () => {
    expect(RankingQuerySchema.parse({})).toMatchObject({
      board: 'overall',
      period: 'week',
      circle: 'everyone',
      improved: false,
      limit: 25,
    });
    expect(RankingQuerySchema.parse({ improved: 'false', limit: '10' })).toMatchObject({
      improved: false,
      limit: 10,
    });
    expect(RankingQuerySchema.safeParse({ limit: '1000' }).success).toBe(false);
    expect(RankingQuerySchema.safeParse({ game: 'a:b' }).success).toBe(false);
    expect(SetRankingPrefsSchema.safeParse({ admin: true }).success).toBe(false);
  });

  it('a board without the period asked for shows the nearest one it has', () => {
    expect(rankingPeriod('games', 'day')).toBe('day');
    expect(rankingPeriod('streaks', 'week')).toBe('all');
    expect(rankingPeriod('learning', 'week')).toBe('month');
    for (const b of RANKING_BOARDS) expect(RANKING_INFO[b].id).toBe(b);
  });

  it('leagues move the best up and nobody down for playing less', () => {
    expect(nextTier(0, LEAGUE_UP, 10, false)).toBe(1);
    expect(nextTier(0, LEAGUE_UP + 1, 10, false)).toBe(0);
    expect(nextTier(2, 25, 0, false)).toBe(2);
    expect(nextTier(0, 1, 0, false)).toBe(0);
    const best = RANKING_LEAGUES.length - 1;
    expect(nextTier(best, 1, 10, false)).toBe(best);
    // A new season: one lower for everybody.
    expect(nextTier(best, 20, 10, true)).toBe(best - 1);
    expect(nextTier(0, 20, 0, true)).toBe(0);
    expect(seasonOf('2026-12-28')).toBe('2026-Q4');
    expect(seasonOf('2027-01-04')).toBe('2027-Q1');
  });

  it('the game of the day takes turns and is the same for everybody', () => {
    const list = ['a', 'b', 'c'];
    const days = ['2026-12-30', '2026-12-31', '2027-01-01'].map((d) => dailyPick(d, list));
    expect([...days].sort()).toEqual(list);
    expect(dailyPick('2026-12-30', [])).toBeNull();
  });

  it('every switch has its words', () => {
    for (const s of RANKING_SWITCHES) expect(RANKING_SWITCH_LABELS[s]).toBeTruthy();
  });
});
