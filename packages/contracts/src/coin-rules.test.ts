import { describe, expect, it } from 'vitest';
import {
  CoinRulesSchema,
  DEFAULT_ENGAGEMENT_CONFIG,
  DEFAULT_GAME_REWARD_CONFIG,
  coinRulesOf,
  coinRulesProblem,
  fitCoins,
  simulateCoins,
  withCoinRules,
} from './index.js';

const g = DEFAULT_GAME_REWARD_CONFIG;
const p = DEFAULT_ENGAGEMENT_CONFIG.points;

describe('coin rules', () => {
  it('goes into the two rule sets and comes back the same', () => {
    const r = coinRulesOf(g, p);
    expect(CoinRulesSchema.parse(r)).toEqual(r);
    const changed = { ...r, gamesDay: 300, allWeek: 2500, gamesOff: ['sudoku'] };
    const x = withCoinRules(g, p, changed);
    expect(coinRulesOf(x.games, x.points)).toEqual(changed);
    expect(
      coinRulesProblem(x.games, { ...DEFAULT_ENGAGEMENT_CONFIG, points: x.points }),
    ).toBeNull();
    // Switched on again.
    const y = withCoinRules(x.games, x.points, r);
    expect(coinRulesOf(y.games, y.points)).toEqual(r);
  });

  it('refuses limits that contradict each other and levels that fall', () => {
    const r = coinRulesOf(g, p);
    expect(CoinRulesSchema.safeParse({ ...r, allWeek: 100 }).success).toBe(false);
    expect(CoinRulesSchema.safeParse({ ...r, allMonth: 1500 }).success).toBe(false);
    const base = { ...r.game.base, hard: 1 };
    const x = withCoinRules(g, p, { ...r, game: { ...r.game, base } });
    expect(coinRulesProblem(x.games, { ...DEFAULT_ENGAGEMENT_CONFIG, points: x.points })).toMatch(
      /harder level/,
    );
  });

  it('gives what fits and names the limit', () => {
    expect(fitCoins(50, { week: 80 })).toEqual({ granted: 50, by: null });
    expect(fitCoins(50, { gamesDay: 40, week: 30 })).toEqual({ granted: 30, by: 'week' });
    expect(fitCoins(50, { month: -5 })).toEqual({ granted: 0, by: 'month' });
  });

  it('simulates: more and better play brings more, farming no more than that, and no limit is passed', () => {
    const s = simulateCoins(g, p, 1000, DEFAULT_ENGAGEMENT_CONFIG.ranks);
    const of = (id: string) => s.rows.find((r) => r.id === id)!;
    expect(of('light').month).toBeLessThan(of('regular').month);
    expect(of('regular').month).toBeLessThan(of('keen').month);
    expect(of('farmer').month).toBeLessThanOrEqual(of('keen').month);
    // Fewer coins for activities hit the farmer, not the player.
    const less = simulateCoins(g, { ...p, dailyCap: 40 }, 1000, DEFAULT_ENGAGEMENT_CONFIG.ranks);
    expect(less.rows[3]!.month).toBeLessThan(of('farmer').month);
    expect(less.rows[2]!.month).toBe(of('keen').month);
    for (const r of s.rows) expect(r.month).toBeLessThanOrEqual(p.monthCap);
    expect(s.total).toBe(s.rows.reduce((n, r) => n + r.month * r.members, 0));
  });
});
