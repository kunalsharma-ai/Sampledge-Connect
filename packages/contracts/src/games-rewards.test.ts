import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GAME_REWARD_CONFIG,
  DIFFICULTIES,
  GameRewardConfigSchema,
  computeGameReward,
  gameAccuracy,
  readGameRewardConfig,
  rewardTable,
  ruleFor,
  type GameRewardInput,
} from './index.js';

const at = new Date('2026-12-17T10:00:00Z');
const base: GameRewardInput = {
  game: 'numberguess',
  mode: 'solo',
  difficulty: 'easy',
  done: true,
  won: true,
  draw: false,
  accuracy: 1,
  elapsedMs: 10_000,
  defeated: 0,
  at,
};

describe('game rewards', () => {
  const c = DEFAULT_GAME_REWARD_CONFIG;
  const pay = (x: Partial<GameRewardInput>) => computeGameReward(c, { ...base, ...x });

  it('pays the level times how well it was played', () => {
    // A perfect win, and one that only just passed.
    const of = (difficulty: GameRewardInput['difficulty'], x = {}) =>
      pay({ difficulty, ...x }).total;
    expect(DIFFICULTIES.map((d) => of(d, { elapsedMs: 0 }))).toEqual([3, 5, 14, 35, 68, 120]);
    const poor = { accuracy: 0.4, elapsedMs: 10 * 3_600_000 };
    expect(of('hard', poor)).toBe(18);
    expect(of('impossible', poor)).toBeGreaterThan(of('hard'));
    for (const d of DIFFICULTIES) {
      const r = pay({ difficulty: d });
      expect(r.total).toBe(r.base + r.accuracy + r.time);
    }
  });

  it('nothing for quitting or below the pass mark; no bonus for what isn’t known', () => {
    expect(pay({ done: false }).total).toBe(0);
    const poor = pay({ difficulty: 'impossible', accuracy: 0.1 });
    expect(poor.total).toBe(0);
    expect(poor.lines[0]).toContain('10% right');
    expect(pay({ difficulty: 'hard', elapsedMs: 10 * 3_600_000 }).time).toBe(0);
    // No count of right answers: the clock alone decides.
    expect(pay({ difficulty: 'hard', accuracy: null, elapsedMs: 10 * 3_600_000 }).total).toBe(13);
    expect(pay({ difficulty: 'hard', accuracy: null, elapsedMs: 0 }).total).toBe(35);
  });

  it('surviving longer is never paid less than being quick', () => {
    const run = (elapsedMs: number) =>
      pay({ game: 'stormsurvivor', difficulty: 'impossible', accuracy: null, elapsedMs }).total;
    expect([run(1000), run(600_000)]).toEqual([80, 80]);
  });

  it('the same level again pays half, then nothing', () => {
    const x = { difficulty: 'hard' as const, elapsedMs: 0 };
    expect([0, 2, 3, 5, 6, 60].map((paidBefore) => pay({ ...x, paidBefore }).total)).toEqual([
      35, 35, 18, 18, 0, 0,
    ]);
    expect(pay({ ...x, paidBefore: 3 }).lines.at(-1)).toContain('Half from the 4th time');
    expect(pay({ ...x, paidBefore: 6 }).lines).toHaveLength(1);
  });

  it('a loss pays nothing, a draw its share, beating people a quarter more; events multiply', () => {
    expect(pay({ mode: 'computer', won: false, difficulty: 'medium' }).total).toBe(0);
    expect(pay({ won: false, draw: true, difficulty: 'medium' }).total).toBe(2); // 20% of 12
    const room = pay({
      game: 'chess',
      mode: 'two',
      difficulty: null,
      accuracy: null,
      defeated: 1,
    });
    expect([room.base, room.defeated, room.total]).toEqual([12, 3, 15]);
    const cfg = GameRewardConfigSchema.parse({
      ...DEFAULT_GAME_REWARD_CONFIG,
      events: [
        {
          id: 'double',
          title: 'Double points week',
          multiplierPct: 200,
          from: '2026-12-15T00:00:00.000Z',
          to: '2026-12-22T00:00:00.000Z',
          games: [],
          enabled: true,
        },
      ],
    });
    const normal = computeGameReward(DEFAULT_GAME_REWARD_CONFIG, base).total;
    expect(computeGameReward(cfg, base).total).toBe(normal * 2);
    expect(rewardTable(cfg, 'numberguess', at).event?.title).toBe('Double points week');
  });

  it('rejects rules that pay less for harder levels', () => {
    const bad = structuredClone(DEFAULT_GAME_REWARD_CONFIG);
    bad.defaults.base = { ...bad.defaults.base, easy: 30, medium: 20 };
    expect(GameRewardConfigSchema.safeParse(bad).success).toBe(false);
  });

  it('one game can pay less, or nothing', () => {
    const own = GameRewardConfigSchema.parse({
      ...c,
      games: {
        chess: { enabled: true, sharePct: 50 },
        numberguess: { enabled: false, sharePct: 100 },
      },
    });
    expect(ruleFor(own, 'chess').base.impossible).toBe(40);
    expect(computeGameReward(own, base).total).toBe(0);
  });

  it('versions from before the rebuild get the new table; switched-off games and events stay', () => {
    const old = {
      defaults: { enabled: true, base: { easy: 10, medium: 25, hard: 50 }, partialPct: 20 },
      games: { sudoku: { enabled: false }, chess: { enabled: true }, gone: { enabled: false } },
      dailyCap: 600,
      events: [
        {
          id: 'x',
          title: 'Weekend',
          multiplierPct: 200,
          from: at.toISOString(),
          to: '2027-01-01T00:00:00.000Z',
          games: [],
          enabled: true,
        },
      ],
    };
    const now = readGameRewardConfig(old);
    expect(GameRewardConfigSchema.parse(now)).toEqual(now);
    expect(now.defaults).toEqual(c.defaults);
    expect(now.dailyCap).toBe(250);
    expect(now.games).toEqual({ sudoku: { enabled: false, sharePct: 100 } });
    expect(now.events).toHaveLength(1);
    expect(readGameRewardConfig(c)).toEqual(c);
  });

  it('reads accuracy from finished games', () => {
    expect(gameAccuracy({ correct: 3, qs: [1, 2, 3, 4] })).toBe(0.75);
    expect(gameAccuracy({ foo: 1 })).toBeNull();
  });
});
