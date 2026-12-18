import { describe, expect, it } from 'vitest';
import {
  isNotificationLink,
  notificationLink,
  notificationTargetFromQuery,
  notificationTargetOf,
} from './notification-links.js';

const roundTrip = (data: Record<string, unknown>) =>
  notificationTargetFromQuery(new URLSearchParams(notificationLink(data).split('?')[1] ?? ''));

describe('notification links (one format for push, desktop, pop-ups and the bell)', () => {
  it('opens a chat at the message, in the account it belongs to', () => {
    const link = notificationLink({
      type: 'message',
      space: 'work',
      conversationId: 'c1',
      messageId: 'm1',
    });
    expect(link).toBe('/app?space=work&c=c1&m=m1');
    expect(
      roundTrip({ type: 'message', space: 'network', conversationId: 'c1', messageId: 'm1' }),
    ).toEqual({ space: 'network', conversationId: 'c1', messageId: 'm1', type: 'message' });
  });

  it('opens a ringing call, Answer, and a missed call in the call log', () => {
    expect(roundTrip({ type: 'call', callId: 'k1', conversationId: 'c1' })).toMatchObject({
      type: 'call',
      callId: 'k1',
      conversationId: 'c1',
    });
    expect(roundTrip({ type: 'call', callId: 'k1', answer: '1' })).toMatchObject({ answer: '1' });
    expect(
      roundTrip({ type: 'call.missed', callId: 'k1', conversationId: 'c1', space: 'work' }),
    ).toMatchObject({ type: 'call.missed', callId: 'k1', conversationId: 'c1' });
  });

  it('keeps every id the app needs (tasks, records, CRM, rooms, people)', () => {
    expect(
      roundTrip({ type: 'work', kind: 'task', taskId: 't1', notificationId: 'n1' }),
    ).toMatchObject({ type: 'work', taskId: 't1', kind: 'task', notificationId: 'n1' });
    expect(roundTrip({ type: 'work', kind: 'reminder', callRecordId: 'r1' })).toMatchObject({
      callRecordId: 'r1',
    });
    expect(
      roundTrip({ kind: 'business_alert', crmContactId: 'x1', notificationId: 'n2' }),
    ).toMatchObject({ crmContactId: 'x1', kind: 'business_alert' });
    expect(
      roundTrip({ type: 'game', kind: 'game_invite', roomId: 'g1', actorId: 'u1' }),
    ).toMatchObject({ type: 'game', roomId: 'g1', kind: 'game_invite' });
    expect(roundTrip({ type: 'presence.online', userId: 'u2' })).toMatchObject({
      type: 'presence.online',
      userId: 'u2',
    });
    expect(roundTrip({ type: 'support', queryId: 'q1' })).toMatchObject({
      type: 'support',
      queryId: 'q1',
    });
  });

  it('builds the same target from a bell item as from its push', () => {
    const n = {
      notificationId: 'n1',
      kind: 'task' as const,
      conversationId: null,
      messageId: 'm1',
      actorId: 'u1',
      taskId: 't1',
      callRecordId: null,
    };
    const t = notificationTargetOf(n, 'work');
    expect(t).toMatchObject({ space: 'work', taskId: 't1', kind: 'task', notificationId: 'n1' });
    expect(t).not.toHaveProperty('callRecordId');
    expect(roundTrip(t)).toMatchObject({ space: 'work', taskId: 't1', notificationId: 'n1' });
    expect(
      notificationTargetOf({ ...n, kind: 'mention', conversationId: 'c1', taskId: null }),
    ).toMatchObject({ type: 'message', conversationId: 'c1', messageId: 'm1' });
  });

  it('tells notification links from a refresh link and drops unsafe values', () => {
    expect(isNotificationLink(new URLSearchParams('s=messages&c=c1'))).toBe(false);
    expect(isNotificationLink(new URLSearchParams('space=work&c=c1'))).toBe(true);
    expect(isNotificationLink(new URLSearchParams('open=calls&c=c1'))).toBe(true);
    expect(notificationTargetFromQuery(new URLSearchParams('c=<x>&space=evil'))).toBeNull();
    expect(notificationLink({ conversationId: 'a/b' })).toBe('/app');
  });
});
