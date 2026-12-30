import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { takeSoftSound } from './soft-sounds';

describe('less urgent sounds in this browser', () => {
  const kept = new Map<string, string>();
  beforeEach(() =>
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
    }),
  );
  afterEach(() => {
    vi.unstubAllGlobals();
    kept.clear();
  });
  it('are limited a day, for each person, and silent at night', () => {
    const noon = new Date(2026, 11, 30, 12);
    expect([1, 2, 3].map(() => takeSoftSound('demo-a', 2, noon))).toEqual([true, true, false]);
    expect(takeSoftSound('demo-b', 2, noon)).toBe(true);
    expect(takeSoftSound('demo-a', 2, new Date(2026, 11, 31, 12))).toBe(true);
    expect(takeSoftSound('demo-b', 2, new Date(2026, 11, 30, 23))).toBe(false);
  });
});
