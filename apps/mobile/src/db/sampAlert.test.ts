import { describe, expect, it } from 'vitest';
import type { ServerNotification } from '../sync/notificationTypes';
import { notificationHref } from '../lib/notification-routes';
import { migrate } from './migrations';
import { LocalStore } from './store';
import { PEER, SELF } from '../test/fixtures';
import { openNodeDriver } from '../test/nodeDriver';

const note = (id: string, over: Partial<ServerNotification> = {}): ServerNotification => ({
  notificationId: id,
  kind: 'mention',
  conversationId: 'c1',
  messageId: `m-${id}`,
  actorId: PEER,
  preview: 'hello',
  createdAt: new Date(1_000_000).toISOString(),
  readAt: null,
  ...over,
});
async function open() {
  const db = openNodeDriver();
  await migrate(db);
  return new LocalStore(db, SELF, undefined, () => 2_000_000);
}

describe('SampAlert on the phone (docs/notifications.md)', () => {
  it('marks unread again and archives at once, and queues both for the server', async () => {
    const store = await open();
    await store.addNotification(note('n1'));
    await store.markNotificationsReadLocally({ notificationIds: ['n1'] }, { queue: false });
    await store.markNotificationsUnreadLocally(['n1'], { queue: true });
    expect((await store.listNotifications())[0]?.readAt).toBeNull();
    expect(await store.notificationUnread()).toBe(1);
    const first = (await store.nextNotificationRead())!;
    expect(first.body).toEqual({ notificationIds: ['n1'], unread: true });
    await store.settleNotificationRead(first.id);

    await store.archiveNotificationsLocally(['n1'], true, { queue: true });
    expect(await store.listNotifications()).toEqual([]);
    expect(await store.notificationUnread()).toBe(0);
    expect((await store.nextNotificationRead())?.body).toEqual({
      notificationIds: ['n1'],
      archived: true,
    });
  });

  it('keeps one row per meeting, and counts it once', async () => {
    const store = await open();
    const m = { conversationId: null, messageId: 'meeting:x', meetingId: 'x' };
    await store.addNotification(note('n1', { ...m, kind: 'meeting_invite' }));
    await store.addNotification(note('n2', { ...m, kind: 'meeting_reminder' }));
    expect((await store.listNotifications()).map((n) => n.kind)).toEqual(['meeting_reminder']);
    expect(await store.notificationUnread()).toBe(1);
  });

  it('a saved notification still opens the exact item', async () => {
    const store = await open();
    await store.addNotification(note('n1', { kind: 'task', conversationId: null, taskId: 't1' }));
    await store.addNotification(
      note('n2', { kind: 'meeting_invite', conversationId: null, meetingId: 'x' }),
    );
    const byId = new Map((await store.listNotifications()).map((n) => [n.notificationId, n]));
    expect(notificationHref(byId.get('n1')!, SELF)).toMatchObject({ params: { id: 't1' } });
    expect(notificationHref(byId.get('n2')!, SELF)).toEqual({
      pathname: '/meeting/[id]',
      params: { id: 'x' },
    });
  });

  it('queues a read mark for an older one that is not saved here', async () => {
    const store = await open();
    await store.markNotificationsReadLocally({ notificationIds: ['old'] }, { queue: true });
    expect((await store.nextNotificationRead())?.body).toEqual({ notificationIds: ['old'] });
  });
});
