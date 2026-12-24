import { describe, expect, it } from 'vitest';
import { migrate } from './migrations';
import { LocalStore } from './store';
import { PEER, SELF } from '../test/fixtures';
import { openNodeDriver } from '../test/nodeDriver';

describe('network notifications on the device (issue #143)', () => {
  it('keeps a request without a conversation, with the sender name and photo', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const store = new LocalStore(db, SELF, undefined, () => 2_000_000);
    await store.addNotification({
      notificationId: 'n1',
      kind: 'request',
      conversationId: null,
      messageId: 'req1',
      actorId: PEER,
      actorName: 'Lena Fischer',
      actorAvatarUrl: 'https://connect.test/api/v1/avatars/t/k',
      preview: 'Met at the panel',
      createdAt: new Date(1_000_000).toISOString(),
      readAt: null,
    });
    const [n] = await store.listNotifications();
    expect(n).toMatchObject({
      kind: 'request',
      conversationId: null,
      actorName: 'Lena Fischer',
      actorAvatarUrl: 'https://connect.test/api/v1/avatars/t/k',
    });
  });

  it('keeps what a task or My Calendar notification opens', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const store = new LocalStore(db, SELF, undefined, () => 2_000_000);
    const base = {
      conversationId: null,
      messageId: 'm',
      actorId: PEER,
      preview: '',
      createdAt: new Date(1_000_000).toISOString(),
      readAt: null,
    };
    await store.addNotification({ ...base, notificationId: 'n1', kind: 'task', taskId: 't1' });
    await store.addNotification({
      ...base,
      notificationId: 'n2',
      kind: 'calendar_invite',
      calendarEventId: 'e1',
      calendarDate: '2026-12-31',
    });
    const list = await store.listNotifications();
    expect(list.find((n) => n.notificationId === 'n1')).toMatchObject({ taskId: 't1' });
    expect(list.find((n) => n.notificationId === 'n2')).toMatchObject({
      calendarEventId: 'e1',
      calendarDate: '2026-12-31',
    });
  });
});
