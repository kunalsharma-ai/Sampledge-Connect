import { describe, expect, it } from 'vitest';
import {
  fmtPct,
  fmtPlayTime,
  gameReactionMs,
  outcomeOf,
  recordRows,
  roomOutcomeFor,
  tallyOf,
  winRateOf,
  winRuns,
} from './game-stats.js';

describe('game statistics', () => {
  it('win rate = wins / completed games x 100, with draws and zero games handled', () => {
    expect(winRateOf(0, 0, 0)).toBe(0);
    expect(winRateOf(1, 1, 1)).toBe(33.3);
    expect(winRateOf(2, 1, 0)).toBe(66.7);
    expect(winRateOf(5, 0, 0)).toBe(100);
    expect(winRateOf(0, 3, 2)).toBe(0);
    expect(fmtPct(50)).toBe('50%');
    expect(fmtPct(66.7)).toBe('66.7%');
  });

  it('games left early are counted apart and never change a percentage', () => {
    const t = tallyOf({ wins: 3, losses: 1, draws: 0, leftEarly: 6, scoreSum: 90, bestScore: 40 });
    expect(t).toMatchObject({
      played: 10,
      completed: 4,
      winRate: 75,
      lossRate: 25,
      drawRate: 0,
      avgScore: 22.5,
      bestScore: 40,
      accuracy: null,
      avgTimeMs: null,
    });
    const none = tallyOf({ wins: 0, losses: 0, draws: 0, leftEarly: 2 });
    expect(none).toMatchObject({ played: 2, completed: 0, winRate: 0, avgScore: 0 });
    expect(recordRows(none).every((r) => !/NaN|undefined|null/.test(r.value))).toBe(true);
  });

  it('a tie at the top is a draw for those who tied and a loss for the rest', () => {
    const r = { winners: ['a', 'b'], draw: true, leftBy: null };
    expect(['a', 'b', 'c'].map((u) => roomOutcomeFor(r, u))).toEqual(['draw', 'draw', 'loss']);
    const nobody = { winners: [], draw: true, leftBy: null };
    expect(roomOutcomeFor(nobody, 'a')).toBe('draw');
  });

  it('leaving a match loses it; being removed or a match nobody finished does not count', () => {
    const r = { winners: ['b'], draw: false, leftBy: 'a' };
    expect(roomOutcomeFor(r, 'a', 'left')).toBe('loss');
    expect(roomOutcomeFor(r, 'b', 'joined')).toBe('win');
    expect(roomOutcomeFor({ ...r, leftBy: null }, 'a', 'removed')).toBe('left');
    expect(roomOutcomeFor({ ...r, leftBy: null, unfinished: true }, 'b')).toBe('left');
  });

  it('reads older rows, runs, times and reactions', () => {
    expect(outcomeOf({ won: true, draw: true })).toBe('draw');
    expect(outcomeOf({ won: false, draw: false, lost: false })).toBe('left');
    expect(outcomeOf({ won: false, draw: false })).toBe('loss');
    expect(winRuns(['win', 'win', 'draw', 'win'])).toEqual({ current: 1, best: 2 });
    expect(fmtPlayTime(null)).toBe('–');
    expect(fmtPlayTime(247_000)).toBe('4:07');
    expect(fmtPlayTime(3_729_000)).toBe('1:02:09');
    expect(gameReactionMs({ delays: [1, 1], times: [200, 300] })).toBe(250);
    expect(gameReactionMs({ times: [200] })).toBeNull();
  });
});
