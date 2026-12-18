import { describe, expect, it } from 'vitest';
import type { Reminder } from '@sampledge/contracts';
import type { SessionManager } from '../auth/session';
import { migrate } from '../db/migrations';
import { LocalStore } from '../db/store';
import { Emitter } from '../lib/emitter';
import { ConnectEngine } from '../state/engine';
import { conversation, SELF, serverMessage } from '../test/fixtures';
import { openNodeDriver } from '../test/nodeDriver';
import { TransportError, type ApiTransport } from './transport';

/** A fake server for the chat spaces endpoints (docs/chat-spaces.md). */
async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  const store = new LocalStore(db, SELF, undefined, () => 2_000_000);
  await store.upsertConversations([conversation('c1'), conversation('c2')]);
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const server = {
    archived: new Set<string>(),
    favourite: new Set<string>(),
    pinned: new Set<string>(),
    prefs: { keepArchived: true },
    reminders: [] as Reminder[],
  };
  let down = false;
  const dto = (id: string) => ({
    ...conversation(id),
    myArchivedAt: server.archived.has(id) ? '2026-12-10T00:00:00.000Z' : null,
    myFavouriteAt: server.favourite.has(id) ? '2026-12-10T00:00:00.000Z' : null,
    myPinnedAt: server.pinned.has(id) ? '2026-12-16T00:00:00.000Z' : null,
  });
  const api = {
    sync: async () => ({ changes: [], cursor: 0, hasMore: false }),
    listNotifications: async () => ({ items: [], unreadCount: 0, nextBefore: null }),
    chatSpaces: async (method: string, path: string, body?: unknown) => {
      calls.push({ method, path, body });
      if (down) throw new TransportError('offline', 'network');
      const b = body as Record<string, unknown>;
      if (path === '/v1/conversations/my-archive') {
        for (const id of b.conversationIds as string[])
          b.archived ? server.archived.add(id) : server.archived.delete(id);
        return { conversations: (b.conversationIds as string[]).map(dto) };
      }
      if (path === '/v1/conversations/my-favourites') {
        for (const id of b.conversationIds as string[])
          b.favourite ? server.favourite.add(id) : server.favourite.delete(id);
        return { conversations: (b.conversationIds as string[]).map(dto) };
      }
      if (path === '/v1/conversations/my-pins') {
        for (const id of b.conversationIds as string[])
          b.pinned ? server.pinned.add(id) : server.pinned.delete(id);
        return { conversations: (b.conversationIds as string[]).map(dto) };
      }
      if (path === '/v1/me/chat-prefs')
        return method === 'PUT' ? (server.prefs = b as { keepArchived: boolean }) : server.prefs;
      if (path.startsWith('/v1/reminders') && method === 'GET') return { items: server.reminders };
      if (path === '/v1/reminders' && method === 'POST') {
        const r: Reminder = {
          reminderId: `r${server.reminders.length + 1}`,
          clientReminderId: b.clientReminderId as string,
          messageId: b.messageId as string,
          conversationId: 'c1',
          remindAt: b.remindAt as string,
          note: null,
          preview: 'hello',
          status: 'scheduled',
          firedAt: null,
          cardMessageId: null,
          createdAt: '2026-12-10T00:00:00.000Z',
          updatedAt: '2026-12-10T00:00:00.000Z',
        };
        server.reminders.push(r);
        return r;
      }
      const del = /^\/v1\/reminders\/([^/]+)$/.exec(path);
      if (del && method === 'DELETE') {
        server.reminders = server.reminders.filter((r) => r.reminderId !== del[1]);
        return { ok: true };
      }
      if (/\/labels$/.test(path)) return { ok: true };
      throw new TransportError('not found', 'api', 'NOT_FOUND');
    },
  } as unknown as ApiTransport;
  const session = {
    state: 'active',
    events: new Emitter(),
    refresh: async () => null,
  } as unknown as SessionManager;
  const engine = new ConnectEngine(store, api, session, null);
  return {
    store,
    engine,
    server,
    calls,
    setDown: (d: boolean) => (down = d),
    online: () => engine.setNetworkUp(true),
  };
}

const conv = async (store: LocalStore, id: string) =>
  (await store.listConversations()).find((c) => c.conversationId === id)!;

describe('Archived Chats and Favourites on the phone', () => {
  it('archives offline at once, sends one batch on reconnect, and is private to you', async () => {
    const t = await setup();
    await t.engine.setMyArchived(['c1', 'c2'], true);
    expect((await conv(t.store, 'c1')).myArchived).toBe(true);
    expect(t.calls).toEqual([]);
    t.online();
    await t.engine.resume();
    const sent = t.calls.filter((c) => c.path === '/v1/conversations/my-archive');
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/v1/conversations/my-archive',
        body: { conversationIds: ['c1', 'c2'], archived: true },
      },
    ]);
    expect([...t.server.archived]).toEqual(['c1', 'c2']);
    expect(await t.store.pendingFlags()).toEqual([]);
    expect((await conv(t.store, 'c2')).myArchived).toBe(true);
  });

  it('keeps your choice while an older server copy arrives, and the last choice wins', async () => {
    const t = await setup();
    await t.engine.setMyFavourite(['c1'], true);
    await t.store.upsertConversations([conversation('c1')]);
    expect((await conv(t.store, 'c1')).myFavourite).toBe(true);
    await t.engine.setMyFavourite(['c1'], false);
    expect(await t.store.pendingFlags()).toEqual([]);
  });

  it('follows a chat restored on another device (or by a new message)', async () => {
    const t = await setup();
    await t.store.upsertConversations([
      { ...conversation('c1'), myArchivedAt: '2026-12-10T00:00:00.000Z' },
    ]);
    expect((await conv(t.store, 'c1')).myArchived).toBe(true);
    await t.store.upsertConversations([{ ...conversation('c1'), myArchivedAt: null }]);
    expect((await conv(t.store, 'c1')).myArchived).toBe(false);
  });
});

describe('Pinned chats on the phone (docs/unified-app.md)', () => {
  it('pins offline at once, sends on reconnect, and keeps the pin time from the server', async () => {
    const t = await setup();
    await t.engine.setMyPinned(['c2'], true);
    expect((await conv(t.store, 'c2')).myPinned).toBe(true);
    t.online();
    await t.engine.resume();
    expect(t.calls.filter((c) => c.path === '/v1/conversations/my-pins')).toEqual([
      {
        method: 'POST',
        path: '/v1/conversations/my-pins',
        body: { conversationIds: ['c2'], pinned: true },
      },
    ]);
    expect([...t.server.pinned]).toEqual(['c2']);
    const c2 = await conv(t.store, 'c2');
    expect(c2.myPinned).toBe(true);
    expect(c2.myPinnedAt).toBe('2026-12-16T00:00:00.000Z');
    await t.engine.setMyPinned(['c2'], false);
    expect((await conv(t.store, 'c2')).myPinned).toBe(false);
  });
});

describe('Archive setting and reminders on the phone', () => {
  it('the setting shows at once and is sent when online', async () => {
    const t = await setup();
    await t.engine.setChatPrefs({ keepArchived: false });
    expect(await t.engine.getChatPrefs()).toEqual({ keepArchived: false, showFilters: false });
    t.online();
    await t.engine.resume();
    await new Promise((r) => setTimeout(r, 20));
    expect(t.server.prefs).toEqual({ keepArchived: false });
  });

  it('a reminder set offline shows at once, is created once, and a cancel before sync never leaves one', async () => {
    const t = await setup();
    await t.store.applyServerMessages([
      serverMessage({ conversationId: 'c1', serverSequence: 1, messageId: 'm1' }),
    ]);
    const m = (await t.store.listMessages('c1'))[0]!;
    await t.engine.createReminder({ message: m, remindAt: new Date(Date.now() + 3_600_000) });
    const local = await t.engine.reminders();
    expect(local).toHaveLength(1);
    expect(local[0]!.reminderId.startsWith('local:')).toBe(true);
    t.online();
    await t.engine.resume();
    await new Promise((r) => setTimeout(r, 20));
    expect(t.server.reminders).toHaveLength(1);
    expect((await t.engine.reminders())[0]!.reminderId).toBe('r1');

    // Offline again: set and cancel before it is sent.
    t.engine.setNetworkUp(false);
    await t.engine.createReminder({ message: m, remindAt: new Date(Date.now() + 7_200_000) });
    const second = (await t.engine.reminders()).find((r) => r.reminderId.startsWith('local:'))!;
    await t.engine.cancelReminder(second.reminderId);
    t.online();
    await t.engine.resume();
    await new Promise((r) => setTimeout(r, 20));
    expect(t.server.reminders.map((r) => r.reminderId)).toEqual(['r1']);
  });

  it('labels show on the message at once', async () => {
    const t = await setup();
    await t.store.applyServerMessages([
      serverMessage({ conversationId: 'c1', serverSequence: 1, messageId: 'm1' }),
    ]);
    const m = (await t.store.listMessages('c1'))[0]!;
    await t.engine.setLabels(m, ['Ideas', ' ideas ', 'To do']);
    expect((await t.store.listMessages('c1'))[0]!.metadata.labels).toEqual(['Ideas', 'To do']);
  });
});
