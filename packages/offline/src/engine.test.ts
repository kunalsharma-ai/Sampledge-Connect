import { describe, expect, it, vi } from 'vitest';
import { openConnectDb, type ConnectDb } from './db.js';
import type { SyncEngine as Engine } from './engine.js';
import {
  SyncEngine,
  displayStatus,
  listConversationMessages,
  overlayMessage,
  overlayReactions,
  wipeLocalData,
} from './engine.js';
import type { ChangeEvent } from './transport.js';
import { FakeServer } from './fake-server.js';

let n = 0;
async function setup(
  server: FakeServer,
  opts: { name?: string; userId?: string; maxAttempts?: number } = {},
) {
  const name = opts.name ?? `test-db-${n++}`;
  const { db } = await openConnectDb(name);
  const onSessionExpired = vi.fn();
  const engine = new SyncEngine({
    db,
    transport: server.transportFor(opts.userId ?? 'me'),
    tenantId: 't1',
    userId: opts.userId ?? 'me',
    backoff: { baseMs: 5, capMs: 20, floorMs: 1 },
    maxAttempts: opts.maxAttempts ?? 4,
    syncDebounceMs: 5,
    onSessionExpired,
  });
  await engine.start();
  return { db, engine, name, onSessionExpired };
}

const waitFor = async (fn: () => Promise<boolean> | boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error('waitFor timed out');
};
const statuses = async (db: ConnectDb, c = 'c1') =>
  (await listConversationMessages(db, c)).map((m) => m.status);

describe('offline-first outbox', () => {
  it('persists and shows a queued message before any network attempt', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const { db, engine } = await setup(server); // network not available yet
    const m = await engine.compose('c1', 'hello');
    expect(m.status).toBe('queued');
    expect(await statuses(db)).toEqual(['queued']);
    expect(await db.outbox.count()).toBe(1);
    expect(server.sendCalls).toBe(0);
    expect(engine.getState().queued).toBe(1);
  });

  it('keeps queued messages across a reload and sends them in order on reconnect', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const first = await setup(server);
    await first.engine.compose('c1', 'one');
    await first.engine.compose('c1', 'two');
    await first.engine.compose('c1', 'three');
    first.engine.stop();
    first.db.close();

    // "Browser refresh": a new engine on the same database.
    const second = await setup(server, { name: first.name });
    expect(await statuses(second.db)).toEqual(['queued', 'queued', 'queued']);
    second.engine.setNetworkAvailable(true);
    await waitFor(async () => (await second.db.outbox.count()) === 0);
    expect(server.messages.map((m) => m.content.text)).toEqual(['one', 'two', 'three']);
    const local = await listConversationMessages(second.db, 'c1');
    expect(local.map((m) => [m.content.text, m.status, m.serverSequence])).toEqual([
      ['one', 'sent', 1],
      ['two', 'sent', 2],
      ['three', 'sent', 3],
    ]);
  });

  it('queues a greeting card offline, shows it at once and sends it on reconnect', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const { db, engine } = await setup(server);
    const greeting = {
      occasionId: 'holi',
      styleId: 'festive',
      title: 'Happy Holi',
      to: null,
    } as const;
    const m = await engine.compose('c1', 'Rang barse!', { greeting });
    expect(m.metadata.greeting).toEqual(greeting);
    expect(server.sendCalls).toBe(0);
    engine.setNetworkAvailable(true);
    await waitFor(async () => (await db.outbox.count()) === 0);
    expect(server.messages[0]!.metadata.greeting).toEqual(greeting);
    const [local] = await listConversationMessages(db, 'c1');
    expect(local!.metadata.greeting).toEqual(greeting);
  });

  it('queues animated emoji offline, shows them at once and sends them on reconnect', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const { db, engine } = await setup(server);
    const creative = {
      kind: 'emoji' as const,
      items: [{ e: '🥳', s: 'anim' as const }],
      effect: 'bounce' as const,
    };
    const m = await engine.compose('c1', '🥳', { creative });
    expect(m.metadata.creative).toEqual(creative);
    expect(server.sendCalls).toBe(0);
    engine.setNetworkAvailable(true);
    await waitFor(async () => (await db.outbox.count()) === 0);
    expect(server.messages[0]!.metadata.creative).toEqual(creative);
  });

  it('does not duplicate when the ack is lost after the server committed', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const { db, engine } = await setup(server);
    server.failNext('drop-ack');
    engine.setNetworkAvailable(true);
    await engine.compose('c1', 'only once');
    await waitFor(async () => (await db.outbox.count()) === 0);
    expect(server.messages).toHaveLength(1);
    expect(server.sendCalls).toBeGreaterThanOrEqual(2);
    expect((await listConversationMessages(db, 'c1')).map((m) => m.status)).toEqual(['sent']);
  });

  it('never reports sent while the server is unreachable', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    server.online = false;
    const { db, engine } = await setup(server);
    engine.setNetworkAvailable(true);
    await engine.compose('c1', 'into the void');
    await new Promise((r) => setTimeout(r, 40));
    const [m] = await listConversationMessages(db, 'c1');
    expect(['queued', 'sending', 'failed']).toContain(m!.status);
    expect(m!.serverSequence).toBeNull();
  });

  it('retries retryable errors with backoff, then surfaces failed with manual retry', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    server.failNext('network', 'network', 'network', 'network');
    const { db, engine } = await setup(server);
    engine.setNetworkAvailable(true);
    const m = await engine.compose('c1', 'stubborn');
    await waitFor(async () => (await db.messages.get(m.clientMessageId))?.status === 'failed');
    expect(server.sendCalls).toBe(4);
    // Counts refresh right after the row is written, so wait for them rather than racing.
    await waitFor(() => engine.getState().failed === 1);
    await engine.retry(m.clientMessageId);
    await waitFor(async () => (await db.messages.get(m.clientMessageId))?.status === 'sent');
    expect(server.messages).toHaveLength(1);
  });

  it('waits through maintenance without using up attempts, however long it takes', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const paused = {
      code: 'UNAVAILABLE' as const,
      message: 'Being updated',
      details: { reason: 'maintenance' },
      retryAfterMs: 600_000,
    };
    server.failNext(paused);
    const { db, engine } = await setup(server);
    engine.setNetworkAvailable(true);
    const m = await engine.compose('c1', 'written during maintenance');
    // More refusals than there are attempts (4).
    for (let i = 1; i <= 6; i++) {
      await waitFor(async () => {
        const o = await db.outbox.get(m.clientMessageId);
        return server.sendCalls === i && o?.state === 'queued';
      });
      const item = await db.outbox.get(m.clientMessageId);
      expect(item!.attempts).toBe(0);
      // Asked again soon, not after the long wait meant for older apps.
      expect(item!.nextAttemptAt - Date.now()).toBeLessThan(60_000);
      if (i < 6) server.failNext(paused);
      await db.outbox.update(m.clientMessageId, { nextAttemptAt: 0 });
      void engine.flush();
    }
    await waitFor(async () => (await db.messages.get(m.clientMessageId))?.status === 'sent');
    expect(server.messages).toHaveLength(1);
  });

  it('fails non-retryable errors immediately and lets the user discard', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    server.failNext({ code: 'FORBIDDEN', message: 'Removed from channel' });
    const { db, engine } = await setup(server);
    engine.setNetworkAvailable(true);
    const m = await engine.compose('c1', 'nope');
    await waitFor(async () => (await db.messages.get(m.clientMessageId))?.status === 'failed');
    expect((await db.messages.get(m.clientMessageId))!.error?.code).toBe('FORBIDDEN');
    expect(server.sendCalls).toBe(1);
    await engine.discard(m.clientMessageId);
    expect(await db.messages.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });

  it('pauses on session expiry without spending attempts, and resumes', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    server.failNext({ code: 'SESSION_EXPIRED', message: 'expired' });
    const { db, engine, onSessionExpired } = await setup(server);
    engine.setNetworkAvailable(true);
    const m = await engine.compose('c1', 'after refresh');
    await waitFor(() => engine.getState().authPaused);
    expect(onSessionExpired).toHaveBeenCalledOnce();
    const item = await db.outbox.get(m.clientMessageId);
    expect(item).toMatchObject({ state: 'queued', attempts: 0 });
    engine.resume();
    await waitFor(async () => (await db.messages.get(m.clientMessageId))?.status === 'sent');
  });

  it('resets messages stuck in sending after a crash', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const first = await setup(server);
    const m = await first.engine.compose('c1', 'mid-flight');
    await first.db.outbox.update(m.clientMessageId, { state: 'sending' });
    await first.db.messages.update(m.clientMessageId, { status: 'sending' });
    first.db.close();
    const second = await setup(server, { name: first.name });
    expect((await second.db.outbox.get(m.clientMessageId))!.state).toBe('queued');
    expect((await second.db.messages.get(m.clientMessageId))!.status).toBe('queued');
  });
});

describe('sync and recovery', () => {
  it('recovers messages missed while offline, in order, and advances cursors', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const { db, engine } = await setup(server);
    server.injectFrom('b', 'c1', 'while you were away 1');
    server.injectFrom('b', 'c1', 'while you were away 2');
    engine.setNetworkAvailable(true);
    await engine.syncNow();
    expect((await listConversationMessages(db, 'c1')).map((m) => m.content.text)).toEqual([
      'while you were away 1',
      'while you were away 2',
    ]);
    expect((await db.cursors.get('c1'))!.afterChangeSequence).toBe(2);
    expect(engine.getState().lastSyncAt).not.toBeNull();
  });

  it('pages through large backlogs', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    for (let i = 0; i < 450; i++) server.injectFrom('b', 'c1', `m${i}`);
    const { db, engine } = await setup(server);
    engine.setNetworkAvailable(true);
    await engine.syncNow();
    expect(await db.messages.count()).toBe(450);
  });

  it('reconciles a message sent from another device of the same user', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const laptop = await setup(server);
    const phone = await setup(server);
    laptop.engine.setNetworkAvailable(true);
    phone.engine.setNetworkAvailable(true);
    const m = await laptop.engine.compose('c1', 'from laptop');
    await waitFor(async () => (await laptop.db.outbox.count()) === 0);
    await phone.engine.syncNow();
    const onPhone = await phone.db.messages.get(m.clientMessageId);
    expect(onPhone).toMatchObject({ senderId: 'me', status: 'sent' });
    expect(await phone.db.messages.count()).toBe(1);
  });

  it('purges conversations the user lost access to but keeps unsent drafts as failed', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    server.injectFrom('b', 'c1', 'old');
    const { db, engine } = await setup(server);
    engine.setNetworkAvailable(true);
    await engine.syncNow();
    engine.setNetworkAvailable(false);
    const draft = await engine.compose('c1', 'unsent');
    server.conversations.get('c1')!.memberIds = ['b'];
    engine.setNetworkAvailable(true);
    await engine.syncNow();
    const left = await listConversationMessages(db, 'c1');
    expect(left.map((m) => [m.content.text, m.status])).toEqual([['unsent', 'failed']]);
    expect(await db.conversations.get('c1')).toBeUndefined();
    expect(draft.clientMessageId).toBe(left[0]!.clientMessageId);
  });

  it('derives delivered/read from receipts only for server-confirmed messages', async () => {
    const conv = { memberIds: ['me', 'b'] };
    const base = {
      clientMessageId: 'x',
      senderId: 'me',
      serverSequence: 3,
      status: 'sent',
    } as never;
    expect(
      displayStatus(base, conv, [
        { conversationId: 'c1', userId: 'b', deliveredUpTo: 3, readUpTo: 0, updatedAt: '' },
      ]),
    ).toBe('delivered');
    expect(
      displayStatus(
        { ...(base as object), status: 'queued', serverSequence: null } as never,
        conv,
        [{ conversationId: 'c1', userId: 'b', deliveredUpTo: 9, readUpTo: 9, updatedAt: '' }],
      ),
    ).toBe('queued');
  });

  it('evicts old confirmed messages under storage pressure, never unsent ones', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    for (let i = 0; i < 30; i++) server.injectFrom('b', 'c1', `m${i}`);
    const { db, engine } = await setup(server);
    engine.setNetworkAvailable(true);
    await engine.syncNow();
    engine.setNetworkAvailable(false);
    await engine.compose('c1', 'pending');
    const evicted = await engine.enforceQuota({
      estimate: async () => ({ usage: 95, quota: 100 }),
      keepPerConversation: 10,
    });
    expect(evicted).toBe(20);
    const rest = await listConversationMessages(db, 'c1');
    expect(rest).toHaveLength(11);
    expect(rest.at(-1)!.status).toBe('queued');
  });

  it('wipes local data on logout', async () => {
    const server = new FakeServer();
    const { db, engine, name } = await setup(server);
    await engine.compose('c1', 'secret');
    engine.stop();
    await wipeLocalData(db);
    const reopened = await openConnectDb(name);
    expect(await reopened.db.messages.count()).toBe(0);
  });
});

describe('reactions', () => {
  it('queues reactions offline, coalesces toggles, and sends the final intent on reconnect', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const msg = server.injectFrom('b', 'c1', 'ship it?');
    const { db, engine } = await setup(server);
    // offline: add, remove, add again -> one pending "add"
    await engine.react(msg, '👍', 'add');
    await engine.react(msg, '👍', 'remove');
    await engine.react(msg, '👍', 'add');
    expect(await db.reactionQueue.count()).toBe(1);
    expect(server.reactCalls).toBe(0);
    const pending = await db.reactionQueue.toArray();
    expect(overlayReactions([], pending, 'me')).toEqual([
      { emoji: '👍', userIds: ['me'], count: 1, mine: true, pending: true },
    ]);

    engine.setNetworkAvailable(true);
    await waitFor(async () => (await db.reactionQueue.count()) === 0);
    expect(server.reactCalls).toBe(1);
    const local = await db.messages.where('messageId').equals(msg.messageId).first();
    expect(local?.reactions).toEqual([{ emoji: '👍', userIds: ['me'], count: 1 }]);
  });

  it('retries a reaction after a network failure and drops a rejected one', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const msg = server.injectFrom('b', 'c1', 'hi');
    // Retries come milliseconds apart here: with only four, a busy machine could use them all up
    // (and drop the reaction) before this test looks.
    const { db, engine } = await setup(server, { maxAttempts: 10_000 });
    engine.setNetworkAvailable(true);
    server.online = false;
    await engine.react(msg, '🎉', 'add');
    await waitFor(
      async () => ((await db.reactionQueue.get(`${msg.messageId}|🎉`))?.attempts ?? 0) >= 1,
    );
    server.online = true;
    await waitFor(async () => (await db.reactionQueue.count()) === 0);
    expect(server.messages[0]!.reactions[0]).toMatchObject({ emoji: '🎉', count: 1 });

    await engine.react({ messageId: 'missing', conversationId: 'c1' }, '👀', 'add');
    await waitFor(async () => (await db.reactionQueue.count()) === 0);
  });

  it('overlay removes my reaction while the removal is pending', () => {
    const server = [{ emoji: '👍', userIds: ['me', 'b'], count: 2 }];
    expect(overlayReactions(server, [{ emoji: '👍', op: 'remove' }], 'me')).toEqual([
      { emoji: '👍', userIds: ['b'], count: 1, mine: false, pending: true },
    ]);
  });
});

describe('action queue (edits, deletes, pins and any other change)', () => {
  async function sentMessage(server: FakeServer, db: ConnectDb, engine: Engine) {
    engine.setNetworkAvailable(true);
    await engine.compose('c1', 'original');
    await waitFor(async () => (await statuses(db)).includes('sent'));
    return server.messages[0]!;
  }

  it('applies offline changes locally, keeps them across reloads, and sends them in order', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const first = await setup(server);
    const m = await sentMessage(server, first.db, first.engine);
    server.online = false;
    first.engine.setNetworkAvailable(false);

    await first.engine.queueAction({
      key: `pin|${m.messageId}`,
      method: 'PUT',
      path: `/v1/messages/${m.messageId}/pin`,
      label: 'Pin message',
      messageId: m.messageId,
      intent: { kind: 'pin', pinned: true },
    });
    await first.engine.queueAction({
      key: `edit|${m.messageId}`,
      method: 'PATCH',
      path: `/v1/messages/${m.messageId}`,
      body: { text: 'first edit' },
      label: 'Edit message',
      messageId: m.messageId,
      intent: { kind: 'edit', text: 'first edit' },
    });
    // A second edit of the same message replaces the first (coalesced by key).
    await first.engine.queueAction({
      key: `edit|${m.messageId}`,
      method: 'PATCH',
      path: `/v1/messages/${m.messageId}`,
      body: { text: 'final text' },
      label: 'Edit message',
      messageId: m.messageId,
      intent: { kind: 'edit', text: 'final text' },
    });
    await first.engine.queueAction({
      key: 'notify|c1',
      method: 'PUT',
      path: '/v1/conversations/c1/notify-level',
      body: { level: 'mentions' },
      label: 'Notification setting',
    });
    expect(first.engine.getState().pendingActions).toBe(3);

    // The UI shows the queued result immediately.
    const local = (await listConversationMessages(first.db, 'c1'))[0]!;
    const pending = await first.db.actions.where('messageId').equals(m.messageId).toArray();
    const shown = overlayMessage(local, pending, 'me');
    expect(shown.content.text).toBe('final text');
    expect(shown.pinned?.pinnedBy).toBe('me');
    expect(shown.pendingChange).toBe(true);

    // Reload while still offline: nothing is lost.
    first.engine.stop();
    first.db.close();
    const second = await setup(server, { name: first.name });
    expect(second.engine.getState().pendingActions).toBe(3);

    const changes: ChangeEvent[] = [];
    second.engine.onChange((e) => changes.push(e));
    server.online = true;
    second.engine.setNetworkAvailable(true);
    await waitFor(() => second.engine.getState().pendingActions === 0);
    expect(server.requests).toEqual([
      `PUT /v1/messages/${m.messageId}/pin`,
      `PATCH /v1/messages/${m.messageId}`,
      'PUT /v1/conversations/c1/notify-level',
    ]);
    expect(server.messages[0]!.content.text).toBe('final text');
    // The confirmed server version replaces the local copy.
    const after = (await listConversationMessages(second.db, 'c1'))[0]!;
    expect(after.content.text).toBe('final text');
    expect(after.pinned?.pinnedBy).toBe('me');
    expect(changes.filter((c) => c.type === 'action' && c.ok)).toHaveLength(3);
  });

  it('retries network failures with backoff and keeps refused changes for a decision', async () => {
    const server = new FakeServer();
    server.addConversation('c1', ['me', 'b']);
    const { db, engine } = await setup(server);
    const m = await sentMessage(server, db, engine);
    server.failNext('network', { code: 'FORBIDDEN', message: 'Only the sender can edit' });
    await engine.queueAction({
      key: `edit|${m.messageId}`,
      method: 'PATCH',
      path: `/v1/messages/${m.messageId}`,
      body: { text: 'nope' },
      label: 'Edit message',
      messageId: m.messageId,
      intent: { kind: 'edit', text: 'nope' },
    });
    await waitFor(() => engine.getState().failedActions === 1);
    const [failed] = await engine.listActions();
    expect(failed!.lastError?.code).toBe('FORBIDDEN');
    // A refused change no longer shows as applied.
    const local = (await listConversationMessages(db, 'c1'))[0]!;
    expect(overlayMessage(local, [failed!], 'me').content.text).toBe('original');
    await engine.retryAction(failed!.key);
    await waitFor(
      () => engine.getState().failedActions === 0 && engine.getState().pendingActions === 0,
    );
    expect(server.messages[0]!.content.text).toBe('nope');
  });
});
