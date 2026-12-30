import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GAME_REWARD_CONFIG,
  GameRewardConfigSchema,
  computeGameReward,
  gameAccuracy,
  rewardTable,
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
  it('pays more for harder levels; bonus never above its cap', () => {
    const e = computeGameReward(DEFAULT_GAME_REWARD_CONFIG, base);
    const m = computeGameReward(DEFAULT_GAME_REWARD_CONFIG, { ...base, difficulty: 'medium' });
    const h = computeGameReward(DEFAULT_GAME_REWARD_CONFIG, { ...base, difficulty: 'hard' });
    expect([e.base, m.base, h.base]).toEqual([10, 25, 50]);
    expect(e.total).toBeLessThanOrEqual(15);
    expect(m.total).toBeLessThanOrEqual(40);
    expect(h.total).toBeLessThanOrEqual(80);
    expect(e.total).toBeLessThan(m.total);
    expect(m.total).toBeLessThan(h.total);
  });

  it('nothing for quitting; the time bonus needs accuracy and a fast finish', () => {
    expect(computeGameReward(DEFAULT_GAME_REWARD_CONFIG, { ...base, done: false }).total).toBe(0);
    const slow = computeGameReward(DEFAULT_GAME_REWARD_CONFIG, {
      ...base,
      difficulty: 'hard',
      elapsedMs: 10 * 3_600_000,
    });
    expect(slow.time).toBe(0);
    const sloppy = computeGameReward(DEFAULT_GAME_REWARD_CONFIG, {
      ...base,
      difficulty: 'hard',
      accuracy: 0.3,
    });
    expect(sloppy.time).toBe(0);
    const fast = computeGameReward(DEFAULT_GAME_REWARD_CONFIG, { ...base, difficulty: 'hard' });
    expect(fast.time).toBeGreaterThan(0);
  });

  it('a loss pays nothing, a draw its share; multiplayer wins pay for players beaten; events multiply', () => {
    const lost = computeGameReward(DEFAULT_GAME_REWARD_CONFIG, {
      ...base,
      mode: 'computer',
      won: false,
      difficulty: 'medium',
    });
    expect(lost.total).toBe(0);
    const drew = computeGameReward(DEFAULT_GAME_REWARD_CONFIG, {
      ...base,
      won: false,
      draw: true,
      difficulty: 'medium',
    });
    expect(drew.total).toBe(5); // 20% of 25
    const room = computeGameReward(DEFAULT_GAME_REWARD_CONFIG, {
      ...base,
      game: 'chess',
      mode: 'two',
      difficulty: null,
      accuracy: null,
      defeated: 1,
    });
    expect(room.defeated).toBe(5);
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

  it('reads versions saved before the six levels and pays Impossible the most', () => {
    const old = structuredClone(DEFAULT_GAME_REWARD_CONFIG) as unknown as {
      defaults: {
        base: Record<string, number>;
        bonusMax: Record<string, number>;
        timeLimitSec: Record<string, number | null>;
      };
      games: Record<string, unknown>;
    };
    old.defaults.base = { easy: 10, medium: 25, hard: 50 };
    old.defaults.bonusMax = { easy: 5, medium: 15, hard: 30 };
    old.defaults.timeLimitSec = { easy: null, medium: 120, hard: 60 };
    old.games = {};
    const parsed = GameRewardConfigSchema.parse(old);
    expect(parsed.defaults.base).toEqual({
      beginner: 5,
      easy: 10,
      medium: 25,
      hard: 50,
      expert: 80,
      impossible: 150,
    });
    expect(parsed.defaults.timeLimitSec.impossible).toBe(36);
    const at = (difficulty: 'hard' | 'impossible') =>
      computeGameReward(parsed, {
        game: 'sudoku',
        mode: 'solo',
        difficulty,
        done: true,
        won: true,
        draw: false,
        accuracy: 1,
        elapsedMs: 10_000,
        defeated: 0,
        at: new Date(),
      }).total;
    expect(at('impossible')).toBeGreaterThan(at('hard'));
  });

  it('reads accuracy from finished games', () => {
    expect(gameAccuracy({ correct: 3, qs: [1, 2, 3, 4] })).toBe(0.75);
    expect(gameAccuracy({ foo: 1 })).toBeNull();
  });
});
