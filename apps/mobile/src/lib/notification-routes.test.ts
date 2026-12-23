import { describe, expect, it } from 'vitest';
import { notificationHref, pushHref } from './notification-routes';

const base = { conversationId: null, messageId: 'm1', actorId: 'u1' };

describe('where a notification opens on the phone', () => {
  it('opens the chat at the message for mentions, replies and chat pushes', () => {
    expect(notificationHref({ ...base, kind: 'mention', conversationId: 'c1' }, 'me')).toEqual({
      pathname: '/conversation/[id]',
      params: { id: 'c1', focus: 'm1' },
    });
    expect(pushHref({ type: 'message', conversationId: 'c1', messageId: 'm2' }, 'me')).toEqual({
      pathname: '/conversation/[id]',
      params: { id: 'c1', focus: 'm2' },
    });
  });

  it('opens tasks, approvals, call records and CRM contacts, not People', () => {
    expect(notificationHref({ ...base, kind: 'task', taskId: 't1' }, 'me')).toEqual({
      pathname: '/task/[id]',
      params: { id: 't1' },
    });
    for (const n of [
      { ...base, kind: 'knowledge_shared' as const, knowledgeId: 'k1' },
      // As this phone keeps it.
      { ...base, kind: 'knowledge_comment' as const, messageId: 'k1' },
    ])
      expect(notificationHref(n, 'me')).toEqual({
        pathname: '/knowledge/[id]',
        params: { id: 'k1' },
      });
    expect(notificationHref({ ...base, kind: 'approval', approvalId: 'a1' }, 'me')).toEqual({
      pathname: '/approval/[id]',
      params: { id: 'a1' },
    });
    expect(
      pushHref({ type: 'work', kind: 'reminder', notificationId: 'n1', callRecordId: 'r1' }, 'me'),
    ).toEqual({ pathname: '/call-records/[id]', params: { id: 'r1' } });
    expect(
      pushHref({ kind: 'business_alert', notificationId: 'n2', crmContactId: 'x1' }, 'me'),
    ).toEqual({ pathname: '/business/contact/[id]', params: { id: 'x1' } });
  });

  it('opens follows, posts, statuses, games and missed calls from a push', () => {
    expect(
      pushHref({ type: 'network', kind: 'follow', notificationId: 'n', actorId: 'u' }, 'me'),
    ).toEqual({ pathname: '/(tabs)/people', params: { tab: 'followers' } });
    expect(pushHref({ kind: 'post_reaction', notificationId: 'n', postId: 'p1' }, 'me')).toEqual({
      pathname: '/posts/[id]',
      params: { id: 'p1' },
    });
    expect(pushHref({ type: 'game', kind: 'game_invite', roomId: 'g1' }, 'me')).toEqual({
      pathname: '/games/room/[id]',
      params: { id: 'g1' },
    });
    expect(pushHref({ type: 'call.missed', callId: 'k', conversationId: 'c1' }, 'me')).toBe(
      '/(tabs)/calls',
    );
    expect(
      pushHref({ type: 'celebration', kind: 'birthday_wish', notificationId: 'n' }, 'me'),
    ).toEqual({ pathname: '/birthday/[id]', params: { id: 'me' } });
    expect(pushHref({}, 'me')).toBeNull();
  });
});
