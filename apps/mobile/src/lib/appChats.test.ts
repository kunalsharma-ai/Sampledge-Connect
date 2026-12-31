import { beforeEach, describe, expect, it, vi } from 'vitest';

const kept = new Map<string, string>();
vi.mock('expo-sqlite/kv-store', () => ({
  default: {
    getItemSync: (k: string) => kept.get(k) ?? null,
    setItem: async (k: string, v: string) => void kept.set(k, v),
  },
}));

const { chatWith, lastSideOf, rememberSide, sideTabs, appChatOf } = await import('./appChats');

const chat = (
  conversationId: string,
  app: 'sampforce' | 'sampbidx' | null,
  lastMessageAt: string | null,
  unread = 0,
) => ({
  conversationId,
  kind: 'dm',
  memberIds: ['me', 'manish'],
  archivedAt: null,
  lastMessageAt,
  unread,
  group: { app, sharedApps: ['sampforce' as const, 'sampbidx' as const] },
});

describe('a chat for each app on the phone', () => {
  beforeEach(() => kept.clear());
  const force = chat('c1', 'sampforce', '2026-12-02');
  const bidx = chat('c2', 'sampbidx', '2026-12-03');

  it('lists SampConnect and every shared app, also those not started yet', () => {
    expect(sideTabs([appChatOf(force)], 'manish')).toEqual([
      { id: 'sc', conversationId: null, unread: 0 },
      { id: 'sampforce', conversationId: 'c1', unread: 0 },
      { id: 'sampbidx', conversationId: null, unread: 0 },
    ]);
  });

  it('has no switch when you share no app', () => {
    expect(sideTabs([appChatOf({ ...force, group: null })], 'manish')).toEqual([]);
  });

  it('opens unread first, then the side you left, then the newest', () => {
    expect(chatWith([force, bidx], 'manish')).toBe('c2');
    rememberSide('manish', 'sampforce');
    expect(lastSideOf('manish')).toBe('sampforce');
    expect(chatWith([force, bidx], 'manish')).toBe('c1');
    expect(chatWith([force, { ...bidx, unread: 1 }], 'manish')).toBe('c2');
    expect(chatWith([force], 'someone-else')).toBeUndefined();
  });

  it('leaves out an app only one of you has, and keeps an older chat of it to read', () => {
    const only = { app: 'sampforce' as const, sharedApps: [] };
    const empty = { ...chat('c3', 'sampforce', null), group: only };
    const home = { ...chat('c4', null, null), group: null };
    expect(sideTabs([empty, home].map(appChatOf), 'manish')).toEqual([]);
    rememberSide('manish', 'sampforce');
    expect(chatWith([empty, home], 'manish')).toBe('c4');
    expect(
      sideTabs([appChatOf({ ...force, group: only }), appChatOf(home)], 'manish').map((x) => x.id),
    ).toEqual(['sc', 'sampforce']);
  });
});
