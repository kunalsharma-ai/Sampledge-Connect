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

  it('opens a broadcast someone started or invited you to', () => {
    for (const kind of ['live_started', 'live_invite'])
      expect(pushHref({ type: 'network', kind, notificationId: 'n1', liveId: 'l1' }, 'me')).toEqual(
        { pathname: '/live/[id]', params: { id: 'l1' } },
      );
  });

  it('opens Community Hub on the post, the channel or the reported posts', () => {
    const open = (kind: 'hub_comment' | 'hub_invite' | 'hub_report', more: object) =>
      pushHref({ type: 'work', kind, ...more }, 'me');
    expect(
      open('hub_comment', { hubPostId: 'p1', hubCommentId: 'k1', hubChannelId: 'c1' }),
    ).toEqual({ pathname: '/channels/post/[id]', params: { id: 'p1', comment: 'k1' } });
    expect(open('hub_invite', { hubChannelId: 'c1' })).toEqual({
      pathname: '/channels/[id]',
      params: { id: 'c1' },
    });
    expect(open('hub_report', { hubPostId: 'p1', hubChannelId: 'c1' })).toEqual({
      pathname: '/channels',
      params: { view: 'moderation' },
    });
  });

  it('opens Your Voice on your submission, the desk or the idea', () => {
    const open = (kind: 'voice_reply' | 'voice_new' | 'voice_idea') =>
      pushHref({ type: 'work', kind, voiceId: 'v1' }, 'me');
    expect(open('voice_reply')).toEqual({ pathname: '/voice/[id]', params: { id: 'v1' } });
    expect(open('voice_new')).toEqual({
      pathname: '/voice/[id]',
      params: { id: 'v1', desk: '1' },
    });
    expect(open('voice_idea')).toEqual({ pathname: '/voice/idea/[id]', params: { id: 'v1' } });
  });

  it('opens tasks, approvals, call records and CRM contacts, not People', () => {
    expect(notificationHref({ ...base, kind: 'task', taskId: 't1' }, 'me')).toEqual({
      pathname: '/task/[id]',
      params: { id: 't1' },
    });
    expect(
      notificationHref({ ...base, kind: 'knowledge_shared', knowledgeId: 'k1' }, 'me'),
    ).toEqual({ pathname: '/knowledge/[id]', params: { id: 'k1' } });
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

  it('opens the reward a notification is about, or Rewards & Benefits', () => {
    const id = 'a'.repeat(24);
    expect(
      notificationHref({ ...base, kind: 'benefit_order', messageId: `benefit:${id}` }, 'me'),
    ).toEqual({ pathname: '/benefits', params: { order: id } });
    expect(
      pushHref({ kind: 'benefit_news', notificationId: 'n1', messageId: 'benefitnews:x' }, 'me'),
    ).toEqual({ pathname: '/benefits', params: {} });
  });

  it('opens what someone gave you in a Work section, also from its chat card', () => {
    const open = (more: object) =>
      pushHref({ type: 'work', kind: 'work_shared', notificationId: 'n1', ...more }, 'me');
    expect(open({ projectId: 'p1' })).toEqual({ pathname: '/project/[id]', params: { id: 'p1' } });
    expect(open({ boardId: 'b1' })).toEqual({ pathname: '/board/[id]', params: { id: 'b1' } });
    expect(open({ appId: 'x1' })).toBe('/applications');
    expect(
      notificationHref({ ...base, kind: 'task', taskId: 't1', conversationId: 'c1' }, 'me'),
    ).toEqual({ pathname: '/task/[id]', params: { id: 't1' } });
    // Minutes have only their chat; being taken off a project has nothing to open.
    expect(open({ conversationId: 'c1', messageId: 'm1' })).toEqual({
      pathname: '/conversation/[id]',
      params: { id: 'c1', focus: 'm1' },
    });
    expect(notificationHref({ ...base, kind: 'work_update' }, 'me')).toBe('/(tabs)/activity');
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

  it('opens My Calendar at the event or the festival, from the list and from a push', () => {
    const href = { pathname: '/my-calendy', params: { event: 'e1', date: '2026-12-24' } };
    expect(
      notificationHref(
        {
          ...base,
          kind: 'calendar_reminder',
          calendarEventId: 'e1',
          calendarDate: '2026-12-24',
        },
        'me',
      ),
    ).toEqual(href);
    expect(
      pushHref(
        {
          type: 'calendy',
          kind: 'calendar_invite',
          notificationId: 'n1',
          messageId: 'm1',
          calendarEventId: 'e1',
          calendarDate: '2026-12-24',
        },
        'me',
      ),
    ).toEqual(href);
    expect(
      notificationHref({ ...base, kind: 'special_day', calendarDate: '2026-12-25' }, 'me'),
    ).toEqual({ pathname: '/my-calendy', params: { date: '2026-12-25' } });
  });

  it('opens My Journey at the habit or goal it is about', () => {
    const href = { pathname: '/journey', params: { section: 'goals', id: 'g1' } };
    expect(
      notificationHref({ ...base, kind: 'journey_goal', messageId: 'journey:goal:g1' }, 'me'),
    ).toEqual(href);
  });
});
