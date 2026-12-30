import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COMPETITIVE_CONFIG,
  DEFAULT_ENGAGEMENT_CONFIG,
  DEFAULT_FAME_SETTINGS,
  DEFAULT_MISSION_SETTINGS,
  DEFAULT_TOURNAMENT_SETTINGS,
  DIFFICULTIES,
  DEFAULT_GAME_REWARD_CONFIG,
  STREAK_MILESTONES,
  activeDay,
  computeGameReward,
  fillEngagementConfig,
  leftTooEarly,
  lockCompetitive,
  lockFame,
  lockMissions,
  lockTournaments,
  milestonesFor,
  reallyPlayed,
  type RoomRecord,
} from './index.js';

/** Points can be used for vouchers, so nothing but a real result may bring them. */
describe('points only for a real result', () => {
  it('losing, skipping or leaving a game pays nothing at any level', () => {
    for (const difficulty of DIFFICULTIES)
      for (const done of [true, false])
        expect(
          computeGameReward(DEFAULT_GAME_REWARD_CONFIG, {
            game: 'sudoku',
            mode: 'solo',
            difficulty,
            done,
            won: false,
            draw: false,
            accuracy: 1,
            elapsedMs: 0,
            defeated: 0,
            at: new Date(),
          }).total,
        ).toBe(0);
  });

  it('knows a game that was really played', () => {
    const x = { mode: 'solo' as const, score: 3, elapsedMs: 60_000 };
    expect(reallyPlayed({ ...x, outcome: 'win', elapsedMs: 0 })).toBe(true);
    expect(reallyPlayed({ ...x, outcome: 'left' })).toBe(false);
    expect(reallyPlayed({ ...x, outcome: 'loss' })).toBe(true);
    expect(reallyPlayed({ ...x, outcome: 'loss', elapsedMs: 900 })).toBe(false);
    expect(reallyPlayed({ ...x, outcome: 'loss', score: 0 })).toBe(false);
    expect(reallyPlayed({ outcome: 'loss', mode: 'computer', score: 0, elapsedMs: 60_000 })).toBe(
      true,
    );
    expect(reallyPlayed({ outcome: 'loss', mode: 'two', score: 0, elapsedMs: 10 })).toBe(true);
  });

  it('knows a match somebody left before it began', () => {
    const at = (s: number) => new Date(1_800_000_000_000 + s * 1000).toISOString();
    const r = (kind: string, moves: number, seconds: number, leftBy: string | null = 'a') =>
      ({
        kind,
        moves,
        startedAt: at(0),
        endedAt: at(seconds),
        result: { winners: ['b'], leftBy },
      }) as unknown as RoomRecord;
    expect(leftTooEarly(r('tictactoe', 6, 5))).toBe(true);
    expect(leftTooEarly(r('tictactoe', 2, 300))).toBe(true);
    expect(leftTooEarly(r('tictactoe', 6, 60))).toBe(false);
    // Live games count no moves: the time alone decides.
    expect(leftTooEarly(r('live', 0, 60))).toBe(false);
    expect(leftTooEarly(r('live', 0, 5))).toBe(true);
    // Played to its end, however fast.
    expect(leftTooEarly(r('tictactoe', 3, 5, null))).toBe(false);
  });

  it('opening the app pays nothing and is no active day, whatever was saved', () => {
    const c = fillEngagementConfig({
      activities: {
        ...DEFAULT_ENGAGEMENT_CONFIG.activities,
        login: { enabled: true, points: 50, perDay: 1, overall: true },
      },
      challenges: [{ ...DEFAULT_ENGAGEMENT_CONFIG.challenges[0]!, metric: 'login', points: 500 }],
    });
    expect(c.activities.login).toMatchObject({ points: 0, overall: false });
    expect(c.challenges[0]!.points).toBe(0);
    expect(activeDay(c, { login: 1 })).toBe(false);
    expect(activeDay(c, { login: 1, games: 1 })).toBe(true);
    const list = milestonesFor(
      { kind: 'login', current: 0, longest: 0, off: false, status: 'none', restore: null },
      new Map(),
      null,
      '2026-12-30',
    );
    expect(list).toHaveLength(STREAK_MILESTONES.length);
    expect(list.every((m) => m.points === 0)).toBe(true);
  });

  it('a workspace owner can pay less than SampConnect set, never more', () => {
    const d = DEFAULT_COMPETITIVE_CONFIG;
    const big = { win: 1000, loss: 0 };
    const c = lockCompetitive({
      ...d,
      deductions: true,
      drawPercent: 100,
      table: { easy: { win: 1, loss: 0 }, medium: big, hard: big },
      games: { chess: { easy: big, medium: big, hard: big } },
      types: { ...d.types, friendly: { ...d.types.friendly, winPercent: 500 } },
    });
    expect(c.deductions).toBe(false);
    expect(c.table.easy.win).toBe(1);
    expect(c.table.hard.win).toBe(d.table.hard.win);
    expect(c.games.chess!.easy.win).toBe(d.table.easy.win);
    expect(c.types.friendly.winPercent).toBe(d.types.friendly.winPercent);
    expect(c.drawPercent).toBe(d.drawPercent);
    expect(lockMissions({ ...DEFAULT_MISSION_SETTINGS, monthlyBudget: 9999 }).monthlyBudget).toBe(
      DEFAULT_MISSION_SETTINGS.monthlyBudget,
    );
    expect(
      lockFame({
        ...DEFAULT_FAME_SETTINGS,
        mystery: { ...DEFAULT_FAME_SETTINGS.mystery, percent: 300 },
      }).mystery.percent,
    ).toBe(100);
    const t = lockTournaments({
      ...DEFAULT_TOURNAMENT_SETTINGS,
      maxPrize: 10_000,
      seasons: { ...DEFAULT_TOURNAMENT_SETTINGS.seasons, prizes: [9000, 10, 9000] },
    });
    expect(t.maxPrize).toBe(DEFAULT_TOURNAMENT_SETTINGS.maxPrize);
    expect(t.seasons.prizes).toEqual([
      DEFAULT_TOURNAMENT_SETTINGS.seasons.prizes[0],
      10,
      DEFAULT_TOURNAMENT_SETTINGS.seasons.prizes[2],
    ]);
  });
});
