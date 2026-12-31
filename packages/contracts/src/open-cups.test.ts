import { describe, expect, it } from 'vitest';
import {
  CLOSE_GAMES,
  COMPANY_GAMES,
  CUP_GAMES,
  sectionOfGame,
  cupWeekStart,
  matchableGame,
  anyGameById,
  weeklyCups,
} from './index.js';

const WED = new Date('2026-12-30T12:00:00Z');

describe('weekly cups', () => {
  it('begins on Monday 00:00 UTC, on every day of the week', () => {
    for (let d = 28; d <= 34; d++)
      expect(cupWeekStart(new Date(Date.UTC(2026, 11, d, 23, 59))).toISOString()).toBe(
        '2026-12-28T00:00:00.000Z',
      );
    expect(cupWeekStart(new Date('2027-01-04T00:00:00Z')).toISOString()).toBe(
      '2027-01-04T00:00:00.000Z',
    );
  });

  it('two for each section, the same for everybody, others next week', () => {
    const a = weeklyCups(WED);
    expect(a.map((c) => [c.section, c.format])).toEqual([
      ['games', 'score'],
      ['games', 'knockout'],
      ['brain', 'score'],
      ['brain', 'knockout'],
    ]);
    expect(weeklyCups(new Date('2026-12-28T00:00:00Z'))).toEqual(a);
    expect(a[1]!.startsAt.toISOString()).toBe('2027-01-01T12:00:00.000Z');
    const b = weeklyCups(new Date('2027-01-06T12:00:00Z'));
    expect(new Set([...a, ...b].map((c) => c.series)).size).toBe(8);
    for (const [i, c] of a.entries()) expect(b[i]!.game).not.toBe(c.game);
  });

  it('every cup is for a game of its own half', () => {
    for (const half of ['games', 'brain'] as const) {
      expect(CUP_GAMES[half].length).toBeGreaterThan(10);
      for (const id of CUP_GAMES[half]) expect(sectionOfGame(id), id).toBe(half);
    }
  });

  it('only games strangers may play, none that is switched off', () => {
    for (const id of [...CUP_GAMES.games, ...CUP_GAMES.brain]) {
      expect(matchableGame(anyGameById(id)), id).toBe(true);
      expect([...CLOSE_GAMES, ...COMPANY_GAMES]).not.toContain(id);
    }
    const off = weeklyCups(WED).map((c) => c.game);
    for (const c of weeklyCups(WED, off)) expect(off).not.toContain(c.game);
    expect(weeklyCups(WED, CUP_GAMES.brain).map((c) => c.section)).toEqual(['games', 'games']);
  });
});
