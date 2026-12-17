import { describe, expect, it } from 'vitest';
import {
  CompetitiveConfigSchema,
  DEFAULT_COMPETITIVE_CONFIG,
  compareCompetitive,
  rankOpponents,
  ratingUpdate,
  settleMatch,
  stakesPreview,
  skillTierFor,
  type SettleInput,
} from './game-competition.js';

const on = CompetitiveConfigSchema.parse({ deductions: true });
const base = (over: Partial<SettleInput> = {}): SettleInput => ({
  config: on,
  type: 'ranked',
  stakes: 'hard',
  game: 'chess',
  end: 'completed',
  players: [
    { userId: 'a', result: 'win' },
    { userId: 'b', result: 'loss' },
  ],
  leftBy: null,
  balances: { a: 100, b: 100 },
  pairCountToday: 0,
  ...over,
});
const line = (o: ReturnType<typeof settleMatch>, u: string) => o.lines.find((l) => l.userId === u)!;

describe('competitive points', () => {
  it('deductions are off by default', () => {
    expect(DEFAULT_COMPETITIVE_CONFIG.deductions).toBe(false);
    const o = settleMatch(base({ config: DEFAULT_COMPETITIVE_CONFIG }));
    expect(line(o, 'a').earned).toBe(50);
    expect(line(o, 'b').deducted).toBe(0);
    expect(line(o, 'b').why).toMatch(/off/);
  });

  it('uses the Easy/Medium/Hard table when deductions are on', () => {
    for (const [stakes, win, loss] of [
      ['easy', 10, 2],
      ['medium', 25, 5],
      ['hard', 50, 10],
    ] as const) {
      const o = settleMatch(base({ stakes }));
      expect(line(o, 'a')).toMatchObject({ earned: win, deducted: 0 });
      expect(line(o, 'b')).toMatchObject({ earned: 0, deducted: loss });
    }
  });

  it('friendly matches never deduct and pay less', () => {
    const o = settleMatch(base({ type: 'friendly' }));
    expect(line(o, 'a').earned).toBe(20);
    expect(line(o, 'b').deducted).toBe(0);
  });

  it('cancelled and technical matches change nothing', () => {
    for (const end of ['cancelled', 'technical'] as const) {
      const o = settleMatch(base({ end }));
      expect(o.scored).toBe(false);
      expect(o.lines.every((l) => l.earned === 0 && l.deducted === 0)).toBe(true);
    }
  });

  it('forfeits follow the leave rule', () => {
    const loss = settleMatch(base({ end: 'forfeit', leftBy: 'b' }));
    expect(line(loss, 'b').deducted).toBe(10);
    expect(line(loss, 'b').why).toMatch(/Left/);
    const none = settleMatch(
      base({ end: 'forfeit', leftBy: 'b', config: { ...on, leave: 'no_points' } }),
    );
    expect(none.scored).toBe(false);
  });

  it('zero-balance policies never create an unapproved negative balance', () => {
    const floor = settleMatch(base({ balances: { a: 0, b: 4 } }));
    expect(line(floor, 'b').deducted).toBe(4);
    const empty = settleMatch(base({ balances: { a: 0, b: 0 } }));
    expect(line(empty, 'b').deducted).toBe(0);
    const skip = settleMatch(base({ balances: { b: 4 }, config: { ...on, zeroBalance: 'skip' } }));
    expect(line(skip, 'b').deducted).toBe(0);
    const neg = settleMatch(
      base({
        balances: { b: 0 },
        config: { ...on, zeroBalance: 'allow_negative', negativeLimit: -5 },
      }),
    );
    expect(line(neg, 'b').deducted).toBe(5);
  });

  it('min and max deduction limits apply', () => {
    const c = { ...on, maxDeduction: 6, minDeduction: 3 };
    expect(line(settleMatch(base({ config: c })), 'b').deducted).toBe(6);
    expect(line(settleMatch(base({ config: c, stakes: 'easy' })), 'b').deducted).toBe(3);
  });

  it('stops counting after the daily limit between the same pair', () => {
    const o = settleMatch(base({ pairCountToday: 3 }));
    expect(o.scored).toBe(false);
    expect(o.counts).toBe(false);
  });

  it('draws pay both players a little', () => {
    const o = settleMatch(
      base({
        players: [
          { userId: 'a', result: 'draw' },
          { userId: 'b', result: 'draw' },
        ],
      }),
    );
    expect(o.lines.map((l) => l.earned)).toEqual([10, 10]);
  });

  it('per-game tables override the main one', () => {
    const c = {
      ...on,
      games: {
        chess: {
          easy: { win: 1, loss: 1 },
          medium: { win: 2, loss: 2 },
          hard: { win: 99, loss: 7 },
        },
      },
    };
    expect(stakesPreview(c, 'ranked', 'hard', 'chess')).toMatchObject({ win: 99, loss: 7 });
    expect(stakesPreview(c, 'ranked', 'hard', 'connect4')).toMatchObject({ win: 50, loss: 10 });
  });
});

describe('ratings and matchmaking', () => {
  it('moves ratings towards the result and favours upsets', () => {
    const even = ratingUpdate({ rating: 1000, games: 20 }, { rating: 1000, games: 20 }, 1);
    expect(even.a).toBe(1012);
    expect(even.b).toBe(988);
    const upset = ratingUpdate({ rating: 900, games: 20 }, { rating: 1300, games: 20 }, 1);
    expect(upset.a - 900).toBeGreaterThan(even.a - 1000);
  });

  it('losing on purpose only lowers your own rating', () => {
    const r = ratingUpdate({ rating: 1200, games: 30 }, { rating: 1000, games: 30 }, 0);
    expect(r.a).toBeLessThan(1200);
  });

  it('tiers', () => {
    expect(skillTierFor(1000)).toBe('beginner');
    expect(skillTierFor(1150)).toBe('intermediate');
    expect(skillTierFor(1400)).toBe('advanced');
  });

  it('suggests close opponents first', () => {
    const list = rankOpponents({ rating: 1000 }, [
      { userId: 'pro', rating: 1500, games: 50 },
      { userId: 'near', rating: 1040, games: 5 },
      { userId: 'mid', rating: 1150, games: 10 },
    ]);
    expect(list.map((x) => x.userId)).toEqual(['near', 'mid', 'pro']);
    expect(list[2]!.fair).toBe(false);
  });

  it('tie-breaks are applied in the published order', () => {
    const rows = [
      { id: 'x', net: 50, wins: 2, losses: 1, firstAt: 2 },
      { id: 'y', net: 50, wins: 3, losses: 2, firstAt: 3 },
      { id: 'z', net: 50, wins: 3, losses: 2, firstAt: 1 },
    ].sort(compareCompetitive);
    expect(rows.map((r) => r.id)).toEqual(['z', 'y', 'x']);
  });
});
