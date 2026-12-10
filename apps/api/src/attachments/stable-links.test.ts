import { describe, expect, it } from 'vitest';
import { DOWNLOAD_URL_TTL_SECONDS } from '@sampledge/contracts';
import { STABLE_LINK_STEP_SECONDS, stableExpiry } from './attachments.service.js';

describe('stableExpiry', () => {
  it('hands out the same expiry for every call within one step', () => {
    const start = 1_800_000_000_000; // on a step boundary
    const a = stableExpiry(start + 1_000);
    const b = stableExpiry(start + (STABLE_LINK_STEP_SECONDS - 1) * 1000);
    expect(a).toBe(b);
  });

  it('always lasts at least the usual link lifetime', () => {
    for (let ms = 0; ms < STABLE_LINK_STEP_SECONDS * 3000; ms += 7_919) {
      const now = 1_800_000_000_000 + ms;
      const exp = stableExpiry(now);
      expect(exp - now / 1000).toBeGreaterThanOrEqual(DOWNLOAD_URL_TTL_SECONDS - 1);
      expect(exp - now / 1000).toBeLessThanOrEqual(
        DOWNLOAD_URL_TTL_SECONDS + STABLE_LINK_STEP_SECONDS,
      );
      expect(exp % STABLE_LINK_STEP_SECONDS).toBe(0);
    }
  });
});
