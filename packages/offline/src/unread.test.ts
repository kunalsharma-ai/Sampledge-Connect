import { describe, expect, it, vi } from 'vitest';
import { openConnectDb } from './db.js';
import { FakeServer } from './fake-server.js';
import { SyncEngine, listConversationMessages } from './engine.js';
import { watchUnreadCounts } from './unread.js';

const until = async (ok: () => boolean | Promise<boolean>) => {
  for (let i = 0; i < 400; i++) {
    if (await ok()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('timed out');
};
let n = 0;
async function start(server: FakeServer) {
  const { db } = await openConnectDb(`unread-${n++}`);
  const engine = new SyncEngine({
    db,
    transport: server.transportFor('me'),
    tenantId: 't1',
    userId: 'me',
    syncDebounceMs: 5,
  });
  await engine.start();
  return { db, engine };
}
const row = (c: string, seq: number, senderId = 'b') =>
  ({
    clientMessageId: `${c}-${seq}`,
    messageId: `${c}-${seq}`,
    conversationId: c,
    senderId,
    serverSequence: seq,
    changeSequence: seq,
    localCreatedAt: seq,
    createdAt: new Date(seq).toISOString(),
    messageType: 'text',
    content: { text: 'x', mentions: [] },
    status: 'sent',
  }) as never;

describe('watchUnreadCounts', () => {
  it('counts per chat from the read position, and follows new messages, reads and marks', async () => {
    const { db } = await start(new FakeServer());
    await db.conversations.bulkPut([
      { conversationId: 'c1', kind: 'dm' },
      { conversationId: 'c2', kind: 'dm' },
    ] as never[]);
    await db.receipts.put({ conversationId: 'c1', userId: 'me', readUpTo: 2 } as never);
    await db.messages.bulkPut([row('c1', 1), row('c1', 2), row('c1', 3), row('c1', 4, 'me')]);
    let seen = new Map<string, number>();
    const stop = watchUnreadCounts(db, 'me', (c) => (seen = c));
    await until(() => seen.get('c1') === 1);
    expect(seen.has('c2')).toBe(false);

    await db.messages.put(row('c2', 1));
    await until(() => seen.get('c2') === 1);
    await db.receipts.put({ conversationId: 'c1', userId: 'me', readUpTo: 4 } as never);
    await until(() => !seen.has('c1'));
    // "Mark as unread" on message 2.
    await db.conversations.update('c1', { myUnreadFrom: 2 } as never);
    await until(() => seen.get('c1') === 2);
    await db.conversations.delete('c2');
    await until(() => !seen.has('c2'));
    stop();
  });
});

describe('a long first sync', () => {
  it('stores everything in short transactions and leaves the database readable meanwhile', async () => {
    const server = new FakeServer();
    for (let c = 0; c < 12; c++) {
      server.addConversation(`c${c}`, ['me', 'b']);
      for (let i = 0; i < 100; i++) server.injectFrom('b', `c${c}`, `m${i}`);
    }
    const { db, engine } = await start(server);
    const tx = vi.spyOn(db, 'transaction');
    engine.setNetworkAvailable(true);
    // The chat list is there before all the messages are.
    await until(async () => (await db.conversations.count()) === 12);
    await until(async () => (await db.messages.count()) === 1200);
    expect(tx.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(await listConversationMessages(db, 'c11')).toHaveLength(100);
    expect(await db.cursors.count()).toBe(12);
    engine.stop();
  });

  it('writes nothing again when a sync brings no news', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    server.injectFrom('b', 'c1', 'hi');
    const { db, engine } = await start(server);
    engine.setNetworkAvailable(true);
    await until(async () => (await db.messages.count()) === 1);
    await engine.syncNow();
    const rows = vi.fn();
    db.conversations.hook('updating', rows);
    db.messages.hook('updating', rows);
    db.receipts.hook('updating', rows);
    await engine.syncNow();
    expect(rows).not.toHaveBeenCalled();
    engine.stop();
  });
});

describe('older messages', () => {
  it('come a page at a time from before the oldest one kept, without moving the cursor', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const { db } = await openConnectDb(`older-${n++}`);
    const asked: string[] = [];
    const all = Array.from({ length: 5 }, (_, i) => server.injectFrom('b', 'c1', `m${i + 1}`));
    const engine = new SyncEngine({
      db,
      transport: {
        ...server.transportFor('me'),
        request: async <T>(_m: string, path: string) => {
          asked.push(path);
          const before = Number(new URL(path, 'http://x').searchParams.get('before'));
          return all.filter((m) => m.serverSequence < before).slice(-2) as T;
        },
      },
      tenantId: 't1',
      userId: 'me',
    });
    await engine.start();
    await engine.applyServerMessage(all[4]!);
    await db.cursors.put({ conversationId: 'c1', afterChangeSequence: 5 });
    expect(await engine.loadOlder('c1')).toBe(true);
    expect((await listConversationMessages(db, 'c1')).map((m) => m.serverSequence)).toEqual([
      3, 4, 5,
    ]);
    expect(await engine.loadOlder('c1')).toBe(true);
    expect(await engine.loadOlder('c1')).toBe(false); // message 1 is the first
    expect(asked[0]).toContain('before=5');
    expect((await db.cursors.get('c1'))?.afterChangeSequence).toBe(5);
    engine.stop();
  });
});
