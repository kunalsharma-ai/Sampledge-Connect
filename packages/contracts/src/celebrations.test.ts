import { describe, expect, it } from 'vitest';
import {
  CelebrationPolicySchema,
  CreateWishSchema,
  birthdayWindow,
  daysUntilBirthdayIn,
  lastLocalHour,
  zonedTime,
} from './celebrations.js';

describe('birthday windows', () => {
  it('starts at local midnight in the person’s time zone', () => {
    const now = new Date('2026-03-14T02:00:00Z'); // 07:30 in Kolkata on 14 March
    const w = birthdayWindow({ day: 14, month: 3 }, 'Asia/Kolkata', now);
    expect(w.year).toBe(2026);
    expect(w.start.toISOString()).toBe('2026-03-13T18:30:00.000Z');
    expect(w.end.toISOString()).toBe('2026-03-14T18:30:00.000Z');
  });
  it('gives the next one when this year’s has ended', () => {
    const w = birthdayWindow({ day: 1, month: 1 }, 'UTC', new Date('2026-06-01T00:00:00Z'));
    expect(w.year).toBe(2027);
  });
  it('celebrates 29 February on 28 February in other years', () => {
    const w = birthdayWindow({ day: 29, month: 2 }, 'UTC', new Date('2027-02-01T00:00:00Z'));
    expect(w.start.toISOString()).toBe('2027-02-28T00:00:00.000Z');
  });
  it('counts days in the viewer’s zone', () => {
    const now = new Date('2026-03-13T20:00:00Z');
    expect(daysUntilBirthdayIn({ day: 14, month: 3 }, 'Asia/Kolkata', now)).toBe(0);
    expect(daysUntilBirthdayIn({ day: 14, month: 3 }, 'America/New_York', now)).toBe(1);
  });
  it('finds the last local reminder hour', () => {
    const now = new Date('2026-03-14T02:00:00Z');
    expect(lastLocalHour(now, 'Asia/Kolkata', 9).toISOString()).toBe('2026-03-13T03:30:00.000Z');
    expect(lastLocalHour(now, 'UTC', 1).toISOString()).toBe('2026-03-14T01:00:00.000Z');
    expect(zonedTime(2026, 3, 8, 2, 'America/New_York').toISOString()).toBe(
      '2026-03-08T07:00:00.000Z',
    );
  });
});

describe('schemas', () => {
  it('fills policy defaults', () => {
    const p = CelebrationPolicySchema.parse({});
    expect(p).toMatchObject({ birthdaysEnabled: true, notifyHour: 9, celebrationHours: 24 });
  });
  it('needs a message or a card', () => {
    const id = '0190c8a2-1111-7aaa-8bbb-cccccccccccc';
    expect(CreateWishSchema.safeParse({ clientId: id, kind: 'message', text: '' }).success).toBe(
      false,
    );
    expect(CreateWishSchema.safeParse({ clientId: id, kind: 'video' }).success).toBe(true);
  });
});
