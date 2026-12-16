import { describe, expect, it } from 'vitest';
import { targetFromQuery } from './notification-links';

/** Links from browser notifications (api push-provider.ts webUrl → sw.js → workspace). */
const t = (s: string) => targetFromQuery(new URLSearchParams(s));

describe('targetFromQuery', () => {
  it('opens games hub rooms, publishing jobs and celebrations by type', () => {
    expect(t('space=network&k=game_turn&room=r1&t=game')).toMatchObject({
      type: 'game',
      roomId: 'r1',
      kind: 'game_turn',
      space: 'network',
    });
    expect(t('post=p1&k=social_failed&t=social')).toMatchObject({ type: 'social', postId: 'p1' });
    expect(t('n=n1&k=birthday_today&t=celebration')).toMatchObject({
      type: 'celebration',
      kind: 'birthday_today',
      notificationId: 'n1',
    });
    expect(t('t=presence.online&uid=u2')).toMatchObject({ type: 'presence.online', userId: 'u2' });
  });

  it('keeps chats, follows and unknown types as before', () => {
    expect(t('c=c1&m=m1')).toMatchObject({
      type: 'message',
      conversationId: 'c1',
      messageId: 'm1',
    });
    expect(t('person=u1&n=n3&k=follow')).toMatchObject({ type: 'network', kind: 'follow' });
    expect(t('c=c1&t=evil')?.type).toBe('message');
  });
});
