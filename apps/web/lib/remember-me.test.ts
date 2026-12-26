import { beforeEach, describe, expect, it, vi } from 'vitest';
import { daysAway, greetingDue, greetingLikely, requestGreeting } from './remember-me';

function storage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
}

/** What the browser does when the app is closed and opened again. */
const reopen = () => vi.stubGlobal('sessionStorage', storage());

beforeEach(() => {
  vi.stubGlobal('localStorage', storage());
  vi.stubGlobal('navigator', {});
  reopen();
});

describe('greeting', () => {
  it('greets each time the app is opened, never on a reload or a move inside it', async () => {
    expect(await greetingDue('open')).toBe('open');
    expect(await greetingDue('open')).toBeNull();
    reopen();
    expect(await greetingDue('open')).toBe('open');
  });

  it('follows once a day and off', async () => {
    const now = new Date(2026, 11, 23, 9);
    expect(await greetingDue('daily', { now })).toBe('open');
    reopen();
    expect(await greetingDue('daily', { now })).toBeNull();
    reopen();
    expect(await greetingDue('daily', { now: new Date(2026, 11, 24, 9) })).toBe('open');
    reopen();
    expect(await greetingDue('off')).toBeNull();
  });

  it('welcomes a new account even when greetings are off', async () => {
    requestGreeting('signup');
    expect(await greetingDue('off')).toBe('signup');
  });

  it('greets when the desktop window comes back from the tray', async () => {
    await greetingDue('open');
    expect(await greetingDue('open', { reopened: true })).toBe('open');
  });

  it('stays quiet in a second tab', async () => {
    vi.stubGlobal('navigator', {
      locks: {
        query: async () => ({ held: [{ name: 'sampledge.opened' }] }),
        request: async () => undefined,
      },
    });
    expect(await greetingDue('open')).toBeNull();
  });

  it('covers the app beforehand only when a greeting may come', async () => {
    expect(greetingLikely()).toBe(true);
    await greetingDue('open');
    expect(greetingLikely()).toBe(false);
    requestGreeting('login');
    expect(greetingLikely()).toBe(true);
  });

  it('counts the days since the last visit', () => {
    const t = Date.UTC(2026, 11, 1);
    expect(daysAway(t)).toBeNull();
    expect(daysAway(t + 9 * 86_400_000)).toBe(9);
  });
});
