import { expect, it } from 'vitest';
import { wheelStop } from './benefit-art.js';
import {
  BenefitSettingsSchema,
  EVERYBODY,
  DEFAULT_BENEFIT_SETTINGS,
  SaveBenefitGameSchema,
  benefitChances,
  benefitPick,
  benefitState,
  benefitTurns,
  inBenefitAudience,
  nextBenefit,
  readBenefitCodes,
  usablePoints,
  worthText,
} from './benefits.js';

it('starts switched off, with settings that fit their own rules', () => {
  const s = BenefitSettingsSchema.parse(DEFAULT_BENEFIT_SETTINGS);
  expect([s.enabled, s.redeem, s.chance]).toEqual([false, false, false]);
});

it('reads codes out of a file, with or without a heading, and names the wrong lines', () => {
  const r = readBenefitCodes(
    '\ufeffCode,PIN,Last day\r\n"AAA-111",12,2027-03-31\r\nBBB-222\n\nx\nCCC;;31/03/2027',
  );
  expect(r.codes).toEqual([
    { code: 'AAA-111', pin: '12', expiresOn: '2027-03-31' },
    { code: 'BBB-222', pin: null, expiresOn: null },
  ]);
  expect(r.wrong).toEqual([
    { line: 5, why: 'This is not a code' },
    { line: 6, why: 'Write the last day as 2027-03-31' },
  ]);
});

it('draws every part exactly as often as its weight says', () => {
  const parts = [
    { id: 'a', weight: 1 },
    { id: 'b', weight: 0 },
    { id: 'c', weight: 3 },
  ];
  const got = [0, 1, 2, 3].map((n) => benefitPick(parts, n)?.id);
  expect(got).toEqual(['a', 'c', 'c', 'c']);
  expect(benefitPick(parts, 4)).toBeNull();
  expect(benefitChances(parts).map((p) => p.percent)).toEqual([25, 0, 75]);
});

it('opens a turn at every mark, or once', () => {
  expect([999, 1000, 2500].map((n) => benefitTurns(n, 1000, true))).toEqual([0, 1, 2]);
  expect(benefitTurns(2500, 1000, false)).toBe(1);
});

it('refuses a wheel nobody could win anything on, and two parts with one id', () => {
  const part = (id: string, weight: number) => ({ id, label: id, weight });
  const make = (parts: object[]) =>
    SaveBenefitGameSchema.safeParse({ kind: 'wheel', title: 'Wheel', points: 10, parts }).success;
  expect(make([part('aaaa', 1), part('bbbb', 0)])).toBe(true);
  expect(make([part('aaaa', 0), part('bbbb', 0)])).toBe(false);
  expect(make([part('aaaa', 1), part('aaaa', 1)])).toBe(false);
});

it('counts new points fully and old ones up to the limit', () => {
  const p = { available: 9000, fresh: 1000, old: 8000, oldLimit: 5000, used: 0 };
  expect(usablePoints(p)).toEqual({ usable: 6000, allowance: 6000 });
  expect(usablePoints({ ...p, available: 7000, used: 2000 }).usable).toBe(4000);
  expect(usablePoints({ ...p, available: 100 }).usable).toBe(100);
});

it('knows what a reward is right now', () => {
  const now = new Date('2027-01-10');
  const s = (r: object, left: number | null = 1) => benefitState({ on: true, ...r }, left, now);
  expect(s({})).toBe('live');
  expect(s({}, 0)).toBe('out');
  expect(s({}, null)).toBe('live');
  expect(s({ from: '2027-02-01' })).toBe('scheduled');
  expect(s({ to: '2027-01-01' })).toBe('ended');
  expect(s({ on: false })).toBe('off');
  expect(s({ archivedAt: '2027-01-01' })).toBe('archived');
});

it('names the nearest reward that is still open', () => {
  const r = (rewardId: string, points: number, out = false) => ({
    rewardId,
    title: rewardId,
    points,
    out,
  });
  expect(nextBenefit(100, [r('a', 50), r('b', 900), r('c', 300), r('d', 200, true)])).toEqual({
    rewardId: 'c',
    title: 'c',
    points: 300,
    missing: 200,
  });
  expect(nextBenefit(1000, [r('a', 50)])).toBeNull();
});

it('writes what something is worth', () => {
  expect(worthText({ amount: 500, currency: 'INR' })).toBe('₹500');
  expect(worthText(null)).toBe('');
});

it('shows an offer to everybody, or only to whom MADP chose', () => {
  const a = { groups: ['g1'], others: false, people: [{ panel: 't2o', externalUserId: 'demo-1' }] };
  const who = (groups: string[], ...accounts: string[]) => ({
    groups,
    accounts: new Set(accounts),
  });
  expect(inBenefitAudience(EVERYBODY, null)).toBe(true);
  expect(inBenefitAudience(a, who(['g1']))).toBe(true);
  expect(inBenefitAudience(a, who(['g2'], 't2o:demo-1'))).toBe(true);
  expect(inBenefitAudience(a, who(['g2'], 'mfr:demo-1'))).toBe(false);
  expect(inBenefitAudience(a, null)).toBe(false);
  expect(inBenefitAudience({ ...a, others: true }, null)).toBe(true);
});

it('is a draft until it was published once', () => {
  const now = new Date('2027-01-10');
  expect(benefitState({ on: false, publishedAt: null }, 1, now)).toBe('draft');
  expect(benefitState({ on: false, publishedAt: '2027-01-01' }, 1, now)).toBe('off');
});

it('stops a wheel with the won part under the pointer', () => {
  for (const of of [2, 5, 8, 12])
    for (let i = 0; i < of; i++) {
      const at = (((-wheelStop(i, of) % 360) + 360) % 360) / (360 / of);
      expect(Math.floor(at)).toBe(i);
    }
});
