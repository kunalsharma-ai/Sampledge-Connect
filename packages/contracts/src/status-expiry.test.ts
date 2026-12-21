import { describe, expect, it } from 'vitest';
import {
  checkStatusExpiryChange,
  clockOffsetMs,
  countdownTickMs,
  formatStatusCountdown,
  liveStatusFeed,
  nextStatusEnd,
  resolveStatusExpiry,
  statusCountdownSpoken,
  statusDurationLabel,
  statusDurationMinutes,
  statusEndLabel,
  statusMaxHours,
  statusTimerTone,
  STATUS_DURATION_PRESETS,
} from './status-expiry.js';
import { CreateStatusSchema } from './network-status.js';
import { DEFAULT_NETWORK_POLICY, NetworkPolicySchema } from './network.js';

const H = 3_600_000;
const M = 60_000;
const NOW = Date.parse('2026-12-21T12:00:00.000Z');

describe('duration choices', () => {
  it('offers 1, 3, 6, 12, 24, 48, 72 hours and 7 days, 24 hours by default', () => {
    expect(STATUS_DURATION_PRESETS.map((p) => p.hours)).toEqual([1, 3, 6, 12, 24, 48, 72, 168]);
    const parsed = CreateStatusSchema.parse({
      clientStatusId: '0193f0a4-1c2b-7d3e-8f4a-5b6c7d8e9f01',
      kind: 'text',
      text: 'Hi',
    });
    expect(parsed.expiresInHours).toBe(24);
    expect(parsed.expiresAt).toBeNull();
  });

  it('resolves hours and exact times, refusing too soon and too long', () => {
    expect(resolveStatusExpiry(NOW, {})).toEqual({ ok: true, at: NOW + 24 * H });
    expect(resolveStatusExpiry(NOW, { expiresInHours: 3 })).toEqual({ ok: true, at: NOW + 3 * H });
    const exact = '2026-12-22T18:30:00+05:30'; // 13:00 UTC
    expect(resolveStatusExpiry(NOW, { expiresAt: exact })).toEqual({
      ok: true,
      at: Date.parse('2026-12-22T13:00:00Z'),
    });
    expect(resolveStatusExpiry(NOW, { expiresAt: new Date(NOW + 30_000).toISOString() }).ok).toBe(
      false,
    );
    expect(
      resolveStatusExpiry(NOW, { expiresAt: new Date(NOW + 8 * 24 * H).toISOString() }).ok,
    ).toBe(false);
    // An organization maximum of 12 hours.
    expect(resolveStatusExpiry(NOW, { expiresInHours: 24 }, 12).ok).toBe(false);
    expect(resolveStatusExpiry(NOW, { expiresInHours: 12 }, 12)).toEqual({
      ok: true,
      at: NOW + 12 * H,
    });
  });

  it('checks changes: extend, shorten, ended, moderators only shorten', () => {
    const base = { nowMs: NOW, createdAtMs: NOW - 2 * H, currentMs: NOW + 22 * H };
    expect(checkStatusExpiryChange({ ...base, targetMs: NOW + 40 * H })).toBeNull();
    expect(checkStatusExpiryChange({ ...base, targetMs: NOW + 10 * M })).toBeNull();
    expect(checkStatusExpiryChange({ ...base, targetMs: NOW + 10_000 })).toMatch(/minute/);
    expect(checkStatusExpiryChange({ ...base, targetMs: NOW + 167 * H })).toMatch(/up to 7 days/);
    expect(checkStatusExpiryChange({ ...base, currentMs: NOW - 1, targetMs: NOW + H })).toMatch(
      /already ended/,
    );
    expect(checkStatusExpiryChange({ ...base, targetMs: NOW + 23 * H, reduceOnly: true })).toMatch(
      /only shorten/,
    );
    expect(checkStatusExpiryChange({ ...base, targetMs: NOW + 23 * H, maxHours: 12 })).toMatch(
      /12 hours/,
    );
  });

  it('clamps organization maximums and keeps the default policy at 7 days', () => {
    expect(statusMaxHours(undefined)).toBe(168);
    expect(statusMaxHours(500)).toBe(168);
    expect(statusMaxHours(6)).toBe(6);
    expect(DEFAULT_NETWORK_POLICY.maxStatusHours).toBe(168);
    // Policies saved before the setting existed read as 168.
    const { maxStatusHours: _, ...old } = DEFAULT_NETWORK_POLICY;
    expect(NetworkPolicySchema.parse(old).maxStatusHours).toBe(168);
  });

  it('labels durations in words', () => {
    expect(statusDurationLabel(60)).toBe('1 hour');
    expect(statusDurationLabel(24 * 60)).toBe('24 hours');
    expect(statusDurationLabel(48 * 60)).toBe('48 hours');
    expect(statusDurationLabel(7 * 24 * 60)).toBe('7 days');
    expect(statusDurationLabel(31 * 60)).toBe('1 day 7 hours');
    expect(statusDurationLabel(45)).toBe('45 minutes');
    expect(
      statusDurationMinutes({
        createdAt: '2026-12-21T00:00:00Z',
        expiresAt: '2026-12-21T06:00:00Z',
      }),
    ).toBe(360);
  });
});

describe('countdown', () => {
  it('reads like the brief: 23h 45m, 12h 20m, 5h 10m, 45m, 10m, 59s', () => {
    expect(formatStatusCountdown(23 * H + 45 * M + 30_000)).toBe('23h 45m');
    expect(formatStatusCountdown(12 * H + 20 * M)).toBe('12h 20m');
    expect(formatStatusCountdown(5 * H + 10 * M)).toBe('5h 10m');
    expect(formatStatusCountdown(45 * M + 59_000)).toBe('45m');
    expect(formatStatusCountdown(10 * M)).toBe('10m');
    expect(formatStatusCountdown(59_400)).toBe('59s');
    expect(formatStatusCountdown(3 * 24 * H + 4 * H)).toBe('3d 4h');
    expect(formatStatusCountdown(0)).toBe('0s');
    expect(statusCountdownSpoken(5 * H + 10 * M)).toBe('5 hours 10 minutes remaining');
    expect(statusCountdownSpoken(30_000)).toBe('30 seconds remaining');
  });

  it('warns when little is left, relative to the status length', () => {
    expect(statusTimerTone(5 * H, 24 * H)).toBe('normal');
    expect(statusTimerTone(50 * M, 24 * H)).toBe('warning');
    expect(statusTimerTone(9 * M, 24 * H)).toBe('critical');
    // A one-hour status isn't amber from the start.
    expect(statusTimerTone(50 * M, H)).toBe('normal');
    expect(statusTimerTone(14 * M, H)).toBe('warning');
    expect(statusTimerTone(5 * M, H)).toBe('critical');
    // A 9-minute status: amber, then red in the last 5 minutes.
    expect(statusTimerTone(7 * M, 9 * M)).toBe('warning');
    expect(statusTimerTone(4 * M, 9 * M)).toBe('critical');
  });

  it('re-renders once a minute, then every second at the end', () => {
    expect(countdownTickMs(5 * H + 30_000)).toBe(30_050);
    expect(countdownTickMs(90_000)).toBe(1000);
    expect(countdownTickMs(10 * M)).toBeLessThanOrEqual(60_000);
  });
});

describe('server clock', () => {
  it('measures the device clock skew from the server time (fast and slow devices)', () => {
    // The device is 5 minutes fast: sent at 12:05:00.000, answered after 200 ms.
    const sent = NOW + 5 * M;
    expect(clockOffsetMs('2026-12-21T12:00:00.100Z', sent, sent + 200)).toBe(-5 * M);
    // 2 minutes slow.
    const slow = NOW - 2 * M;
    expect(clockOffsetMs('2026-12-21T12:00:00.050Z', slow, slow + 100)).toBe(2 * M);
    expect(clockOffsetMs('garbage', 1, 2)).toBe(0);
  });

  it('a fast device clock never hides a live status or shows an ended one', () => {
    const s = { expiresAt: new Date(NOW + 3 * M).toISOString() };
    const feed = {
      mine: [s],
      people: [{ statuses: [s, { expiresAt: new Date(NOW - 1).toISOString() }], unseen: 2 }],
    };
    const deviceNow = NOW + 5 * M; // 5 minutes fast
    const offset = -5 * M;
    // Device clock alone would drop it; the server-corrected clock keeps it.
    expect(liveStatusFeed(feed, deviceNow, () => true).mine).toHaveLength(0);
    const live = liveStatusFeed(feed, deviceNow + offset, () => true);
    expect(live.mine).toHaveLength(1);
    expect(live.people[0]!.statuses).toHaveLength(1);
    expect(live.people[0]!.unseen).toBe(1);
    // Nothing ended: the same object (no re-render).
    const fresh = { mine: [s], people: [] };
    expect(liveStatusFeed(fresh, NOW, () => true)).toBe(fresh);
    expect(nextStatusEnd(feed)).toBe(NOW - 1);
  });
});

describe('time zones', () => {
  const end = Date.parse('2026-12-21T20:30:00Z');
  it('shows the end in the viewer’s own zone', () => {
    expect(statusEndLabel(end, NOW, { timeZone: 'UTC' })).toBe('Today 20:30');
    // 02:00 the next morning in India.
    expect(statusEndLabel(end, NOW, { timeZone: 'Asia/Kolkata' })).toBe('Tomorrow 02:00');
    // 15:30 the same day in New York.
    expect(statusEndLabel(end, NOW, { timeZone: 'America/New_York' })).toBe('Today 15:30');
    expect(statusEndLabel(end + 3 * 24 * H, NOW, { timeZone: 'UTC' })).toBe('Thu 24 Dec, 20:30');
  });
});
