import * as contracts from '@sampledge/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** What a frame opened at this address calls its stores (docs/app-chats.md). Kept across reloads like a real frame. */
async function frame(path: string, hash: string, kept: Map<string, string>) {
  vi.resetModules();
  // The real shared package, loaded once: reading it again for every frame takes seconds on a busy machine.
  vi.doMock('@sampledge/contracts', () => contracts);
  vi.stubGlobal('window', { location: { pathname: path, hash } });
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  return import('./workplace');
}

describe('launchApp', () => {
  let kept: Map<string, string>;
  beforeEach(() => (kept = new Map()));
  afterEach(() => vi.unstubAllGlobals());

  it('keeps each app apart, also after a reload', async () => {
    expect((await frame('/launch', '#code=x&app=sampforce', kept)).ownName('auth')).toBe(
      'auth@sampforce',
    );
    expect((await frame('/app', '', kept)).launchApp()).toBe('sampforce');
    expect((await frame('/launch', '#code=x&app=sampbidx', kept)).ownName('auth')).toBe(
      'auth@sampbidx',
    );
  });

  it('leaves the full SampConnect as it was', async () => {
    expect((await frame('/app', '', kept)).ownName('auth')).toBe('auth');
    await frame('/launch', '#code=x&app=sampforce', kept);
    expect((await frame('/launch', '#code=x', kept)).ownName('auth')).toBe('auth');
    expect((await frame('/launch', '#code=x&app=Not-an-app', kept)).launchApp()).toBeNull();
  });
});
