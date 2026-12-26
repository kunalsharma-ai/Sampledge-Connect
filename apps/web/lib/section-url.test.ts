import { afterEach, describe, expect, it, vi } from 'vitest';
import { launchTarget, pinnedSection, resetPinnedSection, readPlace } from './section-url';

afterEach(() => {
  vi.unstubAllGlobals();
  resetPinnedSection();
});

describe('links to sections that moved', () => {
  it('opens Work Analytics for an old My work insights link', () => {
    expect(readPlace('?s=work-insights').section).toBe('analytics');
    expect(readPlace('?s=insights').section).toBe('insights');
  });
});

describe('opening from SampForce (docs/sampforce-partner.md → One section inside SampForce)', () => {
  it('opens a conversation, an allowed section (pinned when embedded), or the app', () => {
    expect(launchTarget('c_123', null, true)).toBe('/app?c=c_123');
    expect(launchTarget(null, 'meetings', true)).toBe('/app?s=meetings&pin=meetings');
    expect(launchTarget(null, 'meetings', false)).toBe('/app?s=meetings');
    expect(launchTarget(null, 'console', true)).toBe('/app');
    expect(launchTarget('bad id!', null, false)).toBe('/app');
  });

  it('is pinned only inside another page, and only to an allowed section', () => {
    const top = { location: { search: '?s=meetings&pin=meetings' } } as {
      location: unknown;
      parent?: unknown;
    };
    top.parent = top;
    vi.stubGlobal('window', top);
    expect(pinnedSection()).toBeNull();
    resetPinnedSection();
    vi.stubGlobal('window', { parent: {}, location: { search: '?s=meetings&pin=meetings' } });
    expect(pinnedSection()).toBe('meetings');
    resetPinnedSection();
    vi.stubGlobal('window', { parent: {}, location: { search: '?pin=console' } });
    expect(pinnedSection()).toBeNull();
  });
});
