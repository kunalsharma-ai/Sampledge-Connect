import { describe, expect, it } from 'vitest';
import {
  bracketSize,
  decideMatch,
  firstRound,
  previousSeason,
  roundCount,
  roundLabel,
  seasonKeyOf,
  seasonLabel,
  seasonWindow,
  seedOrder,
} from './game-tournaments.js';

describe('knockout bracket', () => {
  it('sizes, seeds and byes', () => {
    expect(bracketSize(5)).toBe(8);
    expect(bracketSize(2)).toBe(2);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    // 6 players in 8: the top two seeds get byes.
    expect(firstRound(6)).toEqual([
      [1, null],
      [4, 5],
      [2, null],
      [3, 6],
    ]);
    expect(roundCount(6)).toBe(3);
    expect(roundLabel(3, 3)).toBe('Final');
    expect(roundLabel(1, 3)).toBe('Quarter-finals');
    expect(roundLabel(1, 4)).toBe('Round of 16');
  });
  it('decides matches fairly', () => {
    const s = (userId: string, seed: number, best: number | null, at: number | null = 1) => ({
      userId,
      seed,
      best,
      at,
    });
    expect(decideMatch(s('a', 1, 10), null)).toMatchObject({ winner: 'a', why: 'bye' });
    expect(decideMatch(s('a', 1, 10), s('b', 2, 30))).toMatchObject({ winner: 'b', why: 'score' });
    expect(decideMatch(s('a', 1, 30, 5), s('b', 2, 30, 2))).toMatchObject({
      winner: 'b',
      why: 'earlier',
    });
    expect(decideMatch(s('a', 1, null), s('b', 2, 5))).toMatchObject({
      winner: 'b',
      why: 'walkover',
    });
    expect(decideMatch(s('a', 3, null), s('b', 2, null))).toMatchObject({
      winner: 'b',
      why: 'seed',
    });
  });
});

describe('seasons', () => {
  it('keys, windows and labels', () => {
    const d = new Date('2026-12-18T10:00:00Z');
    expect(seasonKeyOf(d, 'quarter')).toBe('2026-Q4');
    expect(seasonKeyOf(d, 'month')).toBe('2026-12');
    expect(seasonWindow('2026-Q4')).toEqual({
      start: new Date('2026-10-01T00:00:00Z'),
      end: new Date('2027-01-01T00:00:00Z'),
    });
    expect(previousSeason('2026-Q1')).toBe('2025-Q4');
    expect(previousSeason('2026-01')).toBe('2025-12');
    expect(seasonLabel('2026-Q4')).toBe('Season Q4 2026');
    expect(seasonLabel('2026-12')).toBe('December 2026 season');
  });
});
