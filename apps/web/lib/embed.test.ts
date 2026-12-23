import { afterEach, describe, expect, it, vi } from 'vitest';
import { embedQuiet, takeShownMessage } from './embed';

const SAMPFORCE = 'https://app.sampforce.example';
const parent = {};

function embedded(stored: string | null) {
  vi.stubGlobal('window', { parent });
  vi.stubGlobal('sessionStorage', { getItem: () => stored });
}

afterEach(() => vi.unstubAllGlobals());

describe('embedQuiet (SampConnect inside SampForce)', () => {
  it('is quiet while embedded and hidden, loud once SampForce shows the panel', () => {
    embedded(SAMPFORCE);
    expect(embedQuiet()).toBe(true);
    takeShownMessage({
      origin: SAMPFORCE,
      source: parent as Window,
      data: { type: 'sampconnect:shown', shown: true },
    });
    expect(embedQuiet()).toBe(false);
    takeShownMessage({
      origin: SAMPFORCE,
      source: parent as Window,
      data: { type: 'sampconnect:shown', shown: false },
    });
    expect(embedQuiet()).toBe(true);
  });

  it('ignores other senders and other messages', () => {
    embedded(SAMPFORCE);
    takeShownMessage({
      origin: 'https://evil.example',
      source: parent as Window,
      data: { type: 'sampconnect:shown', shown: true },
    });
    takeShownMessage({
      origin: SAMPFORCE,
      source: {} as Window,
      data: { type: 'sampconnect:shown', shown: true },
    });
    takeShownMessage({
      origin: SAMPFORCE,
      source: parent as Window,
      data: { type: 'other', shown: true },
    });
    expect(embedQuiet()).toBe(true);
  });

  it('is never quiet when SampConnect is opened on its own', () => {
    const self = {} as Record<string, unknown>;
    self.parent = self;
    vi.stubGlobal('window', self);
    expect(embedQuiet()).toBe(false);
  });
});
