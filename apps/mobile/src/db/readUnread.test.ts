import { describe, expect, it } from 'vitest';
import { migrate } from './migrations';
import { LocalStore } from './store';
import { conversation, SELF, serverMessage } from '../test/fixtures';
import { openNodeDriver } from '../test/nodeDriver';

/** Read / unread on the phone (docs/read-unread.md): personal marks change counts, not receipts. */
async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  const store = new LocalStore(db, SELF, undefined, () => 2_000_000);
  await store.upsertConversations([conversation('c1')]);
  await store.applyServerMessages(
    [1, 2, 3, 4].map((s) => serverMessage({ conversationId: 'c1', serverSequence: s })),
  );
  return store;
}
const c1 = async (store: LocalStore) => (await store.getConversation('c1'))!;

describe('read / unread on the phone', () => {
  it('counts new messages, then none once read', async () => {
    const store = await setup();
    expect((await c1(store)).unread).toBe(4);
    await store.markReadLocally('c1', 4);
    const c = await c1(store);
    expect(c.unread).toBe(0);
    expect(c.myReadUpTo).toBe(4);
  });

  it('Mark as unread from a message counts from there, without moving the read receipt', async () => {
    const store = await setup();
    await store.markReadLocally('c1', 4);
    await store.setChatViewLocally('c1', { myUnreadFrom: 3 });
    let c = await c1(store);
    expect(c.unread).toBe(2);
    expect(c.myReadUpTo).toBe(4);
    expect(c.myView?.myUnreadFrom).toBe(3);
    // Opening the chat (or Mark as read) clears the mark.
    await store.setChatViewLocally('c1', { myUnreadFrom: null });
    c = await c1(store);
    expect(c.unread).toBe(0);
  });

  it('a mark ahead of what you read keeps the real unread count', async () => {
    const store = await setup();
    await store.markReadLocally('c1', 1);
    await store.setChatViewLocally('c1', { myUnreadFrom: 4 });
    expect((await c1(store)).unread).toBe(3);
  });

  it('the server copy of your view carries the mark to this phone', async () => {
    const store = await setup();
    await store.markReadLocally('c1', 4);
    await store.upsertConversations([{ ...conversation('c1'), myUnreadFrom: 2 }]);
    expect((await c1(store)).unread).toBe(3);
  });
});
