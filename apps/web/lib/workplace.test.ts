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

  it('keeps a member of a panel apart from this browser’s own SampConnect', async () => {
    const own = async (path: string, hash: string, k: Map<string, string>) =>
      (await frame(path, hash, k)).ownName('auth');
    expect(await own('/launch', '#code=x&connect=1', kept)).toBe('auth@madp');
    expect(await own('/app', '', kept)).toBe('auth@madp');
    // Another tab of the same browser, and a tab that was opened from the member's page.
    expect(await own('/app', '', new Map())).toBe('auth');
    const copy = new Map(kept);
    expect(await own('/launch', '#code=y', copy)).toBe('auth');
    expect(await own('/app', '', copy)).toBe('auth');
  });

  it('leaves the full SampConnect as it was', async () => {
    expect((await frame('/app', '', kept)).ownName('auth')).toBe('auth');
    await frame('/launch', '#code=x&app=sampforce', kept);
    expect((await frame('/launch', '#code=x', kept)).ownName('auth')).toBe('auth');
    expect((await frame('/launch', '#code=x&app=Not-an-app', kept)).launchApp()).toBeNull();
  });
});

describe('Open full SampConnect', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows everything in a tab that started with a copy of the panel’s storage', async () => {
    const kept = new Map<string, string>();
    const panel = await frame('/launch', '#code=x&embed=1&mode=communication&app=sampforce', kept);
    expect([panel.isWorkplace(), panel.isCommunicationOnly()]).toEqual([true, true]);
    // SampForce and SampBidx ask for the full app without naming a mode.
    const tab = await frame('/launch', '#code=y', new Map(kept));
    expect([tab.isWorkplace(), tab.isCommunicationOnly(), tab.launchApp()]).toEqual([
      false,
      false,
      null,
    ]);
    const crew = await frame('/launch', '#code=y&mode=full', new Map(kept));
    expect(crew.isWorkplace()).toBe(false);
    // The panel itself stays as it was after a reload.
    const reloaded = await frame('/app', '', kept);
    expect([reloaded.isWorkplace(), reloaded.isCommunicationOnly()]).toEqual([true, true]);
  });
});

describe('openedFrom', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('remembers the app for the tab, and forgets it on the next launch or in a panel', async () => {
    const kept = new Map<string, string>();
    expect((await frame('/app', '', kept)).openedFrom()).toBeNull();
    const tab = await frame('/launch', '#code=x&from=sampforce', kept);
    tab.isWorkplace();
    expect(tab.openedFrom()).toBe('sampforce');
    expect((await frame('/app', '', kept)).openedFrom()).toBe('sampforce');
    const panel = await frame('/launch', '#code=x&embed=1&mode=communication', new Map(kept));
    expect(panel.openedFrom()).toBeNull();
    const again = await frame('/launch', '#code=x', kept);
    again.isWorkplace();
    expect(again.openedFrom()).toBeNull();
  });

  it('opens the full SampConnect from a client’s own app, whatever its panel left behind', async () => {
    const kept = new Map<string, string>();
    (await frame('/embed/abc123', '', kept)).isWorkplace();
    const tab = await frame('/open-full/abc123', '', new Map(kept));
    expect([tab.isWorkplace(), tab.openedFrom()]).toEqual([false, 'client-app:abc123']);
  });
});
