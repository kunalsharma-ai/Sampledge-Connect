import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  embedAllows,
  embedConversation,
  embedCounts,
  embedHidden,
  embedNotify,
  onEmbedOpen,
  setEmbedCircle,
  takeShownMessage,
} from './embed';
import { resetPinnedSection } from './section-url';

const SAMPFORCE = 'https://app.sampforce.example';
const parent = { postMessage: vi.fn() };

function embedded(stored: string | null) {
  vi.stubGlobal('window', { parent });
  vi.stubGlobal('sessionStorage', { getItem: () => stored });
}
const from = (data: unknown, origin = SAMPFORCE, source: unknown = parent) =>
  takeShownMessage({ origin, source: source as Window, data });

afterEach(() => {
  vi.unstubAllGlobals();
  setEmbedCircle(null);
  parent.postMessage.mockClear();
});

describe('SampConnect inside SampForce', () => {
  it('notifies only for SampForce people (the circle)', () => {
    embedded(SAMPFORCE);
    expect(embedAllows('u_manager')).toBe(false); // circle not loaded yet: nothing
    setEmbedCircle(['u_manager', 'u_exec']);
    expect(embedAllows('u_manager')).toBe(true);
    expect(embedAllows('u_friend')).toBe(false);
    expect(embedAllows(null)).toBe(false);
  });

  it('counts a chat on SampForce’s icon only when everyone else in it is a SampForce person', () => {
    embedded(SAMPFORCE);
    setEmbedCircle(['u_manager', 'u_exec']);
    expect(embedCounts(['me', 'u_manager'], 'me')).toBe(true);
    expect(embedCounts(['me', 'u_manager', 'u_exec'], 'me')).toBe(true);
    expect(embedCounts(['me', 'u_friend'], 'me')).toBe(false);
    expect(embedCounts(['me', 'u_manager', 'u_friend'], 'me')).toBe(false);
    expect(embedCounts(['me'], 'me')).toBe(false);
  });

  it('knows whether the panel is open, from SampForce only', () => {
    embedded(SAMPFORCE);
    expect(embedHidden()).toBe(true);
    from({ type: 'sampconnect:shown', shown: true }, 'https://evil.example');
    from({ type: 'sampconnect:shown', shown: true }, SAMPFORCE, {});
    expect(embedHidden()).toBe(true);
    from({ type: 'sampconnect:shown', shown: true });
    expect(embedHidden()).toBe(false);
    from({ type: 'sampconnect:shown', shown: false });
    expect(embedHidden()).toBe(true);
  });

  it('hands a card to SampForce and opens only what it handed over', () => {
    embedded(SAMPFORCE);
    const opened: unknown[] = [];
    const off = onEmbedOpen((t) => opened.push(t));
    embedNotify({
      id: 'n1',
      title: 'Meera',
      body: 'Hi',
      kind: 'message',
      target: { type: 'conversation', conversationId: 'c1' },
    });
    expect(parent.postMessage).toHaveBeenCalledWith(
      { type: 'sampconnect:notify', id: 'n1', title: 'Meera', body: 'Hi', kind: 'message' },
      SAMPFORCE,
    );
    embedNotify({ id: 'n2', title: 'Asha', body: 'Hi', kind: 'call', app: 'sampbidx', target: {} });
    expect(parent.postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'n2', title: 'Asha · SampBidx' }),
      SAMPFORCE,
    );
    from({ type: 'sampconnect:open', id: 'unknown' });
    from({ type: 'sampconnect:open', id: 'n1' }, 'https://evil.example');
    from({ type: 'sampconnect:open', id: 'n1' });
    expect(opened).toEqual([{ type: 'conversation', conversationId: 'c1' }]);
    off();
  });

  it('opened on its own, SampConnect notifies for everyone', () => {
    const self = {} as Record<string, unknown>;
    self.parent = self;
    vi.stubGlobal('window', self);
    expect(embedAllows('u_friend')).toBe(true);
    expect(embedCounts(['me', 'u_friend'], 'me')).toBe(true);
    expect(embedHidden()).toBe(false);
  });

  it('tells SampForce which chat is open, so Open full SampConnect opens the same one', () => {
    embedded(SAMPFORCE);
    embedConversation('dm_abc');
    expect(parent.postMessage).toHaveBeenCalledWith(
      { type: 'sampconnect:conversation', id: 'dm_abc' },
      SAMPFORCE,
    );
    embedConversation(null);
    expect(parent.postMessage).toHaveBeenLastCalledWith(
      { type: 'sampconnect:conversation', id: null },
      SAMPFORCE,
    );
  });

  it('opened on its own, SampConnect tells nobody which chat is open', () => {
    embedded(null);
    embedConversation('dm_abc');
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it('a frame pinned to one section (SampForce’s Meetings) sends no count and no cards', () => {
    vi.stubGlobal('window', { parent, location: { search: '?s=meetings&pin=meetings' } });
    vi.stubGlobal('sessionStorage', { getItem: () => SAMPFORCE });
    resetPinnedSection();
    embedNotify({ id: 'n1', title: 'Priya', body: 'Hi', kind: 'message', target: {} });
    expect(parent.postMessage).not.toHaveBeenCalled();
    resetPinnedSection();
  });
});
