import { describe, expect, it } from 'vitest';
import { DEFAULT_APP_LOCK, parseAppLock, shouldLock } from './appLock';

describe('app lock', () => {
  it('is off by default and tolerates bad stored values', () => {
    expect(parseAppLock(null)).toEqual(DEFAULT_APP_LOCK);
    expect(parseAppLock('{oops')).toEqual(DEFAULT_APP_LOCK);
    expect(parseAppLock('{"enabled":true,"afterSeconds":42}')).toEqual({
      enabled: true,
      afterSeconds: 60,
    });
  });

  it('locks on a cold start and after the chosen time away', () => {
    const on = { enabled: true, afterSeconds: 60 } as const;
    expect(shouldLock(on, null, 1000)).toBe(true);
    expect(shouldLock(on, 0, 59_000)).toBe(false);
    expect(shouldLock(on, 0, 60_000)).toBe(true);
    expect(shouldLock({ enabled: true, afterSeconds: 0 }, 5, 5)).toBe(true);
    expect(shouldLock({ enabled: false, afterSeconds: 0 }, null, 5)).toBe(false);
  });
});
