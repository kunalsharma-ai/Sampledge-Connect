import { describe, expect, it } from 'vitest';
import {
  TemporaryOptionsSchema,
  allowedViews,
  isExpired,
  myTemporaryState,
  pendingTemporaryInfo,
  temporaryLabel,
} from './index.js';

describe('temporary messages', () => {
  it('validates each mode', () => {
    expect(TemporaryOptionsSchema.safeParse({ mode: 'once' }).success).toBe(true);
    expect(TemporaryOptionsSchema.safeParse({ mode: 'limited', maxViews: 1 }).success).toBe(false);
    expect(TemporaryOptionsSchema.safeParse({ mode: 'timed' }).success).toBe(false);
    expect(TemporaryOptionsSchema.safeParse({ mode: 'expiring' }).success).toBe(false);
    expect(
      TemporaryOptionsSchema.safeParse({ mode: 'expiring', expiresInSeconds: 3600 }).success,
    ).toBe(true);
  });

  it('counts views with replay, and unlimited for expiring', () => {
    expect(allowedViews({ mode: 'once', maxViews: null, allowReplay: true })).toBe(2);
    expect(allowedViews({ mode: 'limited', maxViews: 3, allowReplay: false })).toBe(3);
    expect(allowedViews({ mode: 'expiring', maxViews: 5, allowReplay: true })).toBeNull();
  });

  it('labels and per-person state', () => {
    const info = pendingTemporaryInfo({ mode: 'timed', viewSeconds: 10 }, '', [
      { mimeType: 'video/mp4' },
    ]);
    expect(temporaryLabel(info)).toBe('Timed video (10s)');
    const used = { ...info, viewers: [{ userId: 'a', count: 1, firstAt: '', lastAt: '' }] };
    expect(myTemporaryState(used, 'a')).toEqual({ used: 1, left: 0, kept: false });
    expect(myTemporaryState(used, 'b').left).toBe(1);
  });

  it('is never dropped locally when its time passes (the bubble shows Expired)', () => {
    const past = new Date(Date.now() - 1000).toISOString();
    expect(isExpired({ metadata: { expiresAt: past } })).toBe(true);
    expect(isExpired({ metadata: { expiresAt: past, temporary: { mode: 'once' } } })).toBe(false);
  });
});
