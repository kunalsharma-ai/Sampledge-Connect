import { describe, expect, it } from 'vitest';
import {
  groupNotifications,
  notificationKindsOf,
  notificationTopicOf,
  replacesNotification,
} from './notification-groups.js';
import { NOTIFICATION_TOPICS } from './notification-groups.js';
import { notificationTargetOf } from './notification-links.js';
import { NOTIFICATION_KINDS, type Notification } from './notifications.js';

const n = (id: string, over: Partial<Notification> = {}): Notification => ({
  notificationId: id,
  kind: 'post_reaction',
  conversationId: null,
  messageId: `m${id}`,
  actorId: 'a',
  preview: '',
  createdAt: '2026-12-23T08:00:00.000Z',
  readAt: null,
  postId: 'p1',
  ...over,
});
const fold = (items: Notification[]) =>
  groupNotifications(
    items,
    (x) => x,
    (iso) => iso.slice(0, 10),
  ).map((g) => [g.top.notificationId, ...g.rest.map((r) => r.notificationId)]);

describe('Alert list', () => {
  it('every kind belongs to exactly one topic', () => {
    const all = NOTIFICATION_TOPICS.flatMap((t) => notificationKindsOf(t.id));
    expect([...all].sort()).toEqual([...NOTIFICATION_KINDS].sort());
  });

  it('gives comments, likes, reminders and achievements a filter of their own', () => {
    expect(
      ['post_comment', 'status_like', 'reminder', 'streak_milestone', 'calendar_event'].map(
        notificationTopicOf,
      ),
    ).toEqual(['comments', 'likes', 'reminders', 'achievements', 'meetings']);
  });

  it('folds likes on one post; not another post, another day, or read with unread', () => {
    expect(
      fold([
        n('5'),
        n('4', { postId: 'p2' }),
        n('3'),
        n('2', { readAt: '2026-12-23T09:00:00.000Z' }),
        n('1', { createdAt: '2026-12-22T08:00:00.000Z' }),
      ]),
    ).toEqual([['5', '3'], ['4'], ['2'], ['1']]);
  });

  it('never folds what asks you to act, missed calls or meetings', () => {
    const task = { kind: 'task', postId: null, conversationId: 'c' } as const;
    const call = { kind: 'call_missed', postId: null } as const;
    expect(fold([n('4', task), n('3', task), n('2', call), n('1', call)])).toHaveLength(4);
  });

  it('a newer one replaces the older only for the same meeting, call, group or room', () => {
    const a = { kind: 'meeting_reminder', messageId: 'meeting:1', notificationId: '2' } as const;
    expect(replacesNotification(a, { ...a, kind: 'meeting_invite', notificationId: '1' })).toBe(
      true,
    );
    expect(replacesNotification(a, { ...a, messageId: 'meeting:2', notificationId: '1' })).toBe(
      false,
    );
    expect(replacesNotification(a, { ...a, kind: 'mention', notificationId: '1' })).toBe(false);
  });

  it('opens Calls, the meeting, and the chat without a message to jump to', () => {
    expect(notificationTargetOf(n('1', { kind: 'call_missed', callId: 'c' })).type).toBe(
      'call.missed',
    );
    expect(notificationTargetOf(n('1', { kind: 'meeting_invite', meetingId: 'm' }))).toMatchObject({
      type: 'meeting',
      meetingId: 'm',
    });
    const g = notificationTargetOf(n('1', { kind: 'group_added', conversationId: 'c' }));
    expect(g).toMatchObject({ type: 'message', conversationId: 'c' });
    expect(g.messageId).toBeUndefined();
  });
});
