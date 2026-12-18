import { describe, expect, it } from 'vitest';
import { migrate } from './migrations';
import { LocalStore } from './store';
import { PEER, SELF } from '../test/fixtures';
import { openNodeDriver } from '../test/nodeDriver';

const note = (id: string, read: boolean) => ({
  notificationId: id,
  kind: 'mention' as const,
  conversationId: 'c1',
  messageId: `m-${id}`,
  actorId: PEER,
  preview: 'hi',
  createdAt: new Date(1_000_000).toISOString(),
  readAt: read ? new Date(1_000_000).toISOString() : null,
});

describe('deleting notifications on the phone (docs/delete-controls.md)', () => {
  it('deletes selected ones at once, fixes the unread count and queues it', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const store = new LocalStore(db, SELF, undefined, () => 2_000_000);
    for (const [id, read] of [
      ['n1', false],
      ['n2', true],
      ['n3', false],
    ] as const)
      await store.addNotification(note(id, read));
    expect(await store.notificationUnread()).toBe(2);
    expect(await store.deleteNotificationsLocally(['n1', 'n2'], { queue: true })).toBe(2);
    expect((await store.listNotifications()).map((n) => n.notificationId)).toEqual(['n3']);
    expect(await store.notificationUnread()).toBe(1);
    expect((await store.nextNotificationRead())?.body).toEqual({
      notificationIds: ['n1', 'n2'],
      deleted: true,
    });
  });

  it('deletes all, and applies another device’s delete without queueing', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const store = new LocalStore(db, SELF, undefined, () => 2_000_000);
    await store.addNotification(note('n1', false));
    await store.addNotification(note('n2', false));
    expect(await store.deleteNotificationsLocally('all', { queue: false })).toBe(2);
    expect(await store.listNotifications()).toHaveLength(0);
    expect(await store.notificationUnread()).toBe(0);
    expect(await store.pendingNotificationReads()).toBe(0);
  });
});
