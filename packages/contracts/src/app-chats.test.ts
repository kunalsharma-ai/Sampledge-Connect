import { describe, expect, it } from 'vitest';
import { CHAT_SIDE_COLORS, appChatSides, hiddenInApp, pickSideChat } from './app-chats.js';

describe('a separate chat for each app', () => {
  it('shows inside an app only its own chats', () => {
    expect(hiddenInApp('sampforce', { kind: 'dm', app: 'sampforce' })).toBe(false);
    expect(hiddenInApp('sampforce', { kind: 'dm', app: 'sampbidx' })).toBe(true);
    expect(hiddenInApp('sampforce', { kind: 'dm', sharedApps: ['sampforce'] })).toBe(true);
  });

  it('keeps the only chat of colleagues who share no app, and groups, in every app', () => {
    expect(hiddenInApp('sampforce', { kind: 'dm', sharedApps: [] })).toBe(false);
    expect(hiddenInApp('sampforce', { kind: 'group' })).toBe(false);
  });

  it('offers SampConnect first, then shared apps, and apps with an old chat', () => {
    expect(appChatSides(['samptrek', 'sampforce'], ['sampbidx', null])).toEqual([
      'sc',
      'sampforce',
      'sampbidx',
      'samptrek',
    ]);
    expect(appChatSides([], [undefined])).toEqual(['sc']);
  });

  it('opens unread first, then the side it was left on, then the newest', () => {
    const force = { app: 'sampforce' as const, unread: 0, lastMessageAt: '2026-12-02' };
    const bidx = { app: 'sampbidx' as const, unread: 0, lastMessageAt: '2026-12-03' };
    const sc = { unread: 0, lastMessageAt: null };
    expect(pickSideChat([sc, force, bidx], null)).toBe(bidx);
    expect(pickSideChat([sc, force, bidx], 'sc')).toBe(sc);
    const waiting = { ...force, unread: 2 };
    expect(pickSideChat([sc, waiting, bidx], 'sc')).toBe(waiting);
    expect(pickSideChat([], 'sc')).toBeNull();
  });

  it('keeps white text readable on every colour (AA)', () => {
    const lum = (hex: string) =>
      [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    for (const color of Object.values(CHAT_SIDE_COLORS).flat())
      expect(1.05 / (lum(color) + 0.05), color).toBeGreaterThanOrEqual(4.5);
  });
});
