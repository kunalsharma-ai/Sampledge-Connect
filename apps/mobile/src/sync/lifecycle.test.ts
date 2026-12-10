import { describe, expect, it } from 'vitest';
import type { Message } from '@sampledge/contracts';
import { migrate } from '../db/migrations';
import { LocalStore } from '../db/store';
import { openNodeDriver } from '../test/nodeDriver';
import { conversation, serverMessage } from '../test/fixtures';
import { OutboxProcessor } from './outbox';
import { SELF } from '../test/fixtures';

const clock = Date.parse('2026-12-10T12:00:00.000Z');
const now = () => clock;

async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  const store = new LocalStore(db, SELF, undefined, now);
  await store.upsertConversations([conversation('c1')]);
  const calls: { id: string; scope: string }[] = [];
  const outbox = new OutboxProcessor({
    store,
    send: async () => {
      throw new Error('not used');
    },
    edit: async () => {
      throw new Error('not used');
    },
    remove: async (id, scope): Promise<Message> => {
      calls.push({ id, scope });
      const base = (await store.getMessageByServerId(id))!;
      return serverMessage({
        conversationId: 'c1',
        serverSequence: base.serverSeq!,
        clientMessageId: base.clientId,
        changeSequence: 99,
        content: { text: '', mentions: [] },
        hiddenForMe: scope === 'me' ? true : undefined,
        deletedAt: scope === 'me' ? null : new Date(clock).toISOString(),
      });
    },
    canSend: () => true,
    onAuthError: () => undefined,
    schedule: () => () => undefined,
    now,
    random: () => 0.5,
  });
  const texts = async () => (await store.listMessages('c1')).map((m) => m.text);
  return { store, outbox, calls, texts };
}

describe('delete for me, undo and disappearing messages on the phone', () => {
  it('hides a message at once, sends scope=me, and drops it when the server confirms', async () => {
    const { store, outbox, calls, texts } = await setup();
    await store.applyServerMessages([
      serverMessage({
        conversationId: 'c1',
        serverSequence: 1,
        content: { text: 'keep', mentions: [] },
      }),
      serverMessage({
        conversationId: 'c1',
        serverSequence: 2,
        content: { text: 'hide me', mentions: [] },
      }),
    ]);
    const target = (await store.listMessages('c1'))[1]!;
    await store.enqueueDelete(target.clientId, 'me');
    expect(await texts()).toEqual(['keep']);
    await outbox.kick();
    expect(calls).toEqual([{ id: target.messageId, scope: 'me' }]);
    expect(await store.getMessage(target.clientId)).toBeUndefined();
  });

  it('Undo before it was sent puts the message back without asking the server', async () => {
    const { store, texts } = await setup();
    await store.applyServerMessages([
      serverMessage({
        conversationId: 'c1',
        serverSequence: 1,
        content: { text: 'oops', mentions: [] },
      }),
    ]);
    const m = (await store.listMessages('c1'))[0]!;
    await store.enqueueDelete(m.clientId, 'everyone');
    expect((await store.getMessage(m.clientId))?.deletedAt).toBeTruthy();
    expect(await store.cancelPendingDelete(m.clientId)).toBe(true);
    expect(await texts()).toEqual(['oops']);
    expect((await store.getMessage(m.clientId))?.deletedAt).toBeNull();
  });

  it('a hidden or expired copy from the server is never kept, and expired ones vanish offline', async () => {
    const { store, texts } = await setup();
    await store.applyServerMessages([
      serverMessage({ conversationId: 'c1', serverSequence: 1, hiddenForMe: true }),
      serverMessage({ conversationId: 'c1', serverSequence: 2, metadata: { expired: true } }),
      serverMessage({
        conversationId: 'c1',
        serverSequence: 3,
        content: { text: 'soon gone', mentions: [] },
        metadata: { expiresAt: new Date(clock + 60_000).toISOString() },
      }),
      serverMessage({
        conversationId: 'c1',
        serverSequence: 4,
        content: { text: 'time is up', mentions: [] },
        metadata: { expiresAt: new Date(clock + 1_000).toISOString() },
      }),
    ]);
    expect(await texts()).toEqual(['soon gone', 'time is up']);
    // The same phone a little later, still offline: the due one is gone from the chat.
    const later = new LocalStore(
      (store as unknown as { db: never }).db,
      SELF,
      undefined,
      () => clock + 5_000,
    );
    expect((await later.listMessages('c1')).map((m) => m.text)).toEqual(['soon gone']);
  });

  it('Delete chat clears history up to the mark; restoring it downloads again', async () => {
    const { store, texts } = await setup();
    await store.applyServerMessages([
      serverMessage({ conversationId: 'c1', serverSequence: 1 }),
      serverMessage({ conversationId: 'c1', serverSequence: 2 }),
    ]);
    await store.setCursor('c1', 2);
    await store.upsertConversations([
      conversation('c1', {
        myClearedThrough: 2,
        myDeletedAt: new Date(clock).toISOString(),
        disappearingSeconds: 86_400,
      }),
    ]);
    expect(await texts()).toEqual([]);
    const c = (await store.listConversations()).find((x) => x.conversationId === 'c1')!;
    expect(c.myDeleted).toBe(true);
    expect(c.disappearingSeconds).toBe(86_400);
    await store.upsertConversations([conversation('c1')]);
    expect(await store.cursors()).toEqual([{ conversationId: 'c1', afterChangeSequence: 0 }]);
  });
});
