import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Conversation } from '@sampledge/contracts';
import { defaultChatOf, homeHandover, preOpenOf } from './chat-switch';

// accounts.ts reads sessionStorage and fires window events; give the node test both.
class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

const conv = (id: string, over: Partial<Conversation> = {}): Conversation =>
  ({
    conversationId: id,
    kind: 'dm',
    memberIds: ['me', id],
    myRole: 'member',
    createdAt: '2026-12-01T00:00:00.000Z',
    lastMessageAt: '2026-12-01T00:00:00.000Z',
    ...over,
  }) as Conversation;

describe('switching chats never jumps to MySpace', () => {
  it('a hidden work account on home rests on Messages instead of handing over to MySpace', () => {
    expect(homeHandover({ module: 'home', dual: true, visible: false, pending: false })).toBe(
      'messages',
    );
  });
  it('a work chat picked from the other account wins over the MySpace hand-over', () => {
    expect(homeHandover({ module: 'home', dual: true, visible: true, pending: true })).toBe(
      'messages',
    );
  });
  it('choosing MySpace itself still opens it', () => {
    expect(homeHandover({ module: 'home', dual: true, visible: true, pending: false })).toBe(
      'network-home',
    );
  });
  it('leaves every other section alone', () => {
    expect(homeHandover({ module: 'messages', dual: true, visible: true, pending: false })).toBe(
      'keep',
    );
    expect(homeHandover({ module: 'home', dual: false, visible: true, pending: false })).toBe(
      'keep',
    );
  });
  it('a queued chat opens Messages on that chat before the account comes on screen', () => {
    expect(preOpenOf({ type: 'message', conversationId: 'c1' })).toEqual({
      module: 'messages',
      conversationId: 'c1',
    });
    expect(preOpenOf({ type: 'module', module: 'tasks' })).toEqual({
      module: 'tasks',
      conversationId: null,
    });
    expect(preOpenOf({ type: 'call', callId: 'x' })).toBeNull();
  });
});

describe('the chat opened when none is open', () => {
  it('is the top inbox row, never My Personal Space, an archived or a deleted chat', () => {
    const list = [
      conv('personal', { kind: 'personal', lastMessageAt: '2026-12-17T10:00:00.000Z' }),
      conv('archived', { myArchivedAt: '2026-12-02', lastMessageAt: '2026-12-17T09:00:00.000Z' }),
      conv('deleted', { myDeletedAt: '2026-12-02', lastMessageAt: '2026-12-17T08:00:00.000Z' }),
      conv('older', { lastMessageAt: '2026-12-10T00:00:00.000Z' }),
      conv('newest', { lastMessageAt: '2026-12-16T00:00:00.000Z' }),
    ];
    expect(defaultChatOf(list)).toBe('newest');
    expect(defaultChatOf([...list, conv('pinned', { myPinnedAt: '2026-12-01' })])).toBe('pinned');
    expect(defaultChatOf([list[0]!])).toBeNull();
  });
});

describe('queued opens: the latest pick wins', () => {
  beforeEach(() => {
    vi.stubGlobal('sessionStorage', new MemoryStorage());
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal(
      'CustomEvent',
      class extends Event {
        detail: unknown;
        constructor(t: string, i?: { detail?: unknown }) {
          super(t);
          this.detail = i?.detail;
        }
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('a newer pick replaces the older one and a pick in the visible account clears it', async () => {
    const a = await import('./accounts');
    const seen: unknown[] = [];
    window.addEventListener(a.PENDING_OPEN_EVENT, (e) => seen.push((e as CustomEvent).detail));
    a.queueOpen('network', { type: 'message', conversationId: 'c1' });
    a.queueOpen('network', { type: 'message', conversationId: 'c2' });
    expect(seen).toHaveLength(2);
    expect(a.peekPendingOpen('work')).toBeNull();
    expect(a.peekPendingOpen('network')).toEqual({ type: 'message', conversationId: 'c2' });
    a.clearPendingOpen();
    expect(a.takePendingOpen('network')).toBeNull();
  });

  it('a pick left unopened expires instead of opening later on its own', async () => {
    vi.useFakeTimers();
    const a = await import('./accounts');
    a.queueOpen('work', { type: 'message', conversationId: 'old' });
    vi.advanceTimersByTime(a.PENDING_OPEN_TTL_MS + 1);
    expect(a.takePendingOpen('work')).toBeNull();
  });
});
