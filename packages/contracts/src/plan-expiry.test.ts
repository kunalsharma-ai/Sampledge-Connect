import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PLAN_EXPIRY_RULES as R,
  allowedWhilePlanEnded,
  effectivePlanExpiryRules,
  messageSendTarget,
  parsePlanExpiryRules,
  planExpiryOf,
} from './index.js';

const now = new Date('2026-12-24T10:00:00Z');
const at = (days: number) => new Date(now.getTime() + days * 86_400_000);
const of = (endDays: number | null, extra = {}, rules = R) =>
  planExpiryOf(
    { source: 'manual', endsAt: endDays === null ? null : at(endDays), ...extra },
    rules,
    now,
  );

describe('planExpiryOf', () => {
  it('walks through every stage', () => {
    expect(of(null).stage).toBe('none');
    expect(of(40)).toMatchObject({ stage: 'active', access: 'full', reminderDay: null });
    expect(of(30)).toMatchObject({ stage: 'reminder', reminderDay: 30, daysLeft: 30 });
    expect(of(14)).toMatchObject({ stage: 'reminder', reminderDay: 15 });
    expect(of(0.5)).toMatchObject({ stage: 'reminder', reminderDay: 1, daysLeft: 0 });
    expect(of(-1)).toMatchObject({ stage: 'grace', access: 'full', graceDaysLeft: 6 });
    expect(of(-7)).toMatchObject({ stage: 'locked', access: 'read_only' });
    expect(of(-7, {}, { ...R, lockMode: 'locked' }).access).toBe('locked');
  });

  it('follows an extension, an unlock, SampForce grace and the off switch', () => {
    expect(of(-30, { extendedUntil: at(10) })).toMatchObject({
      stage: 'reminder',
      reminderDay: 15,
    });
    expect(of(-30, { unlockedUntil: at(1) })).toMatchObject({ stage: 'locked', access: 'full' });
    expect(of(-30, { unlockedUntil: at(-1) }).access).toBe('read_only');
    expect(of(-1, { graceEndsAt: at(-0.5) }).stage).toBe('locked');
    expect(of(-30, {}, { ...R, enabled: false })).toMatchObject({ stage: 'none', access: 'full' });
    expect(planExpiryOf({ source: null, endsAt: at(-30) }, R, now).stage).toBe('none');
  });

  it('reads rules and overrides safely', () => {
    expect(parsePlanExpiryRules({ graceDays: 999 })).toEqual(R);
    expect(parsePlanExpiryRules({ reminderDays: [1, 7, 7] }).reminderDays).toEqual([7, 1]);
    expect(effectivePlanExpiryRules(R, { graceDays: 0 }).graceDays).toBe(0);
    expect(effectivePlanExpiryRules(R, { bad: 1 })).toEqual(R);
  });
});

describe('what keeps working', () => {
  it('read only: reads, sync, support, billing, settings', () => {
    for (const [m, u] of [
      ['GET', '/api/v1/conversations/x/messages'],
      ['POST', '/v1/sync'],
      ['POST', '/v1/support/queries'],
      ['POST', '/v1/billing/checkout'],
      ['PUT', '/v1/me/language'],
      ['POST', '/v1/auth/logout'],
    ])
      expect(allowedWhilePlanEnded('read_only', m!, u!)).toBe(true);
    for (const [m, u] of [
      ['POST', '/v1/conversations/x/messages'],
      ['POST', '/v1/conversations/x/calls'],
      ['POST', '/v1/meetings'],
    ])
      expect(allowedWhilePlanEnded('read_only', m!, u!)).toBe(false);
  });

  it('full lock: no history, still support and renewal', () => {
    expect(allowedWhilePlanEnded('locked', 'GET', '/v1/conversations')).toBe(false);
    expect(allowedWhilePlanEnded('locked', 'GET', '/v1/plan-expiry')).toBe(true);
    expect(allowedWhilePlanEnded('locked', 'POST', '/v1/support/queries')).toBe(true);
    expect(messageSendTarget('POST', '/api/v1/conversations/abc/messages?x=1')).toBe('abc');
    expect(messageSendTarget('GET', '/v1/conversations/abc/messages')).toBe(null);
  });
});
