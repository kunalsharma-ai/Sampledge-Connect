import { describe, expect, it } from 'vitest';
import { migrate } from './migrations';
import { LocalStore } from './store';
import { PEER, SELF } from '../test/fixtures';
import { openNodeDriver } from '../test/nodeDriver';

describe('notification lifecycle on the phone (docs/home.md)', () => {
  it('marks done (and read) at once, keeps it in history and queues it for the server', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const store = new LocalStore(db, SELF, undefined, () => 2_000_000);
    await store.addNotification({
      notificationId: 'n1',
      kind: 'birthday_today',
      conversationId: null,
      messageId: 'b1',
      actorId: PEER,
      preview: 'It’s Lena’s birthday',
      createdAt: new Date(1_000_000).toISOString(),
      readAt: null,
    });
    expect(await store.notificationUnread()).toBe(1);
    expect(await store.markNotificationsDoneLocally(['n1'], { queue: true })).toBe(1);
    const [n] = await store.listNotifications();
    expect(n?.doneAt).toBeTruthy();
    expect(n?.readAt).toBeTruthy();
    expect(await store.notificationUnread()).toBe(0);
    const queued = await store.nextNotificationRead();
    expect(queued?.body).toEqual({ notificationIds: ['n1'], done: true });
    // Again: nothing changes and nothing more is queued.
    expect(await store.markNotificationsDoneLocally(['n1'], { queue: true })).toBe(0);
    expect(await store.pendingNotificationReads()).toBe(1);
  });

  it('keeps the server’s done time from the feed', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const store = new LocalStore(db, SELF, undefined, () => 2_000_000);
    await store.replaceNotifications({
      items: [
        {
          notificationId: 'n2',
          kind: 'approval',
          conversationId: 'c1',
          messageId: 'm1',
          actorId: PEER,
          preview: 'Laptop',
          createdAt: new Date(1_000_000).toISOString(),
          readAt: new Date(1_500_000).toISOString(),
          doneAt: new Date(1_500_000).toISOString(),
        },
      ],
      unreadCount: 0,
      nextBefore: null,
    });
    const [n] = await store.listNotifications();
    expect(n?.doneAt).toBe(new Date(1_500_000).toISOString());
  });
});
