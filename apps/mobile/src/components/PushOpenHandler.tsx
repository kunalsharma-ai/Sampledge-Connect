import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { onPushOpened } from '../lib/push';
import { openInAccount } from '../lib/accountSwitch';
import { pushHref } from '../lib/notification-routes';
import { useApp, useWorkspace } from '../state/AppProvider';

/**
 * Opens exactly what a tapped push is about (chat at the message, call, task, game room, post,
 * person...) and marks that item read. Mounted once signed in, so a tap that needed a sign-in
 * first still opens its screen afterwards (docs/notifications.md → Opening a notification).
 */
export function PushOpenHandler() {
  const { engine, selfId } = useWorkspace();
  const { sessions } = useApp();
  // Latest values without re-subscribing (that would replay the last tapped push).
  const live = useRef({ sessions, selfId });
  live.current = { sessions, selfId };
  useEffect(
    () =>
      onPushOpened((data, action) => {
        if (typeof data.notificationId === 'string')
          void engine.markNotificationsRead({ notificationIds: [data.notificationId] });
        if (data.type === 'meeting') void engine.refreshMeetings();
        if (data.type === 'support') void engine.refreshSupport();
        if (data.type === 'journey') void engine.refreshJourney();
        if (data.type === 'calendy') void engine.refreshCalendy();
        if (data.type === 'celebration') void engine.refreshCelebrations(null, null);
        const conversationId = typeof data.conversationId === 'string' ? data.conversationId : null;
        // A ringing call: show the incoming call sheet if it is still ringing for you.
        if (data.type === 'call' && conversationId && typeof data.callId === 'string') {
          const callId = data.callId;
          router.push({ pathname: '/conversation/[id]', params: { id: conversationId } });
          void (async () => {
            await engine.calls.openFromPush(callId, {
              kind: data.kind === 'personal' ? 'personal' : 'business',
              group: data.group === '1',
            });
            // Answer / Decline pressed on the notification itself.
            if (action === 'decline') await engine.calls.decline(callId);
            else if (action === 'answer') {
              const cur = await engine.calls.accept(undefined, callId);
              if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
            }
          })();
          return;
        }
        // Everything else: the exact screen (lib/notification-routes.ts), in the account the
        // notification belongs to (your other account is opened first when it is that one's).
        const { sessions: accounts, selfId: me } = live.current;
        const href = pushHref(data, me);
        if (!href) return;
        const space = data.space === 'network' || data.space === 'work' ? data.space : null;
        if (space && space !== accounts.space) void openInAccount(accounts, space, href);
        else router.push(href);
      }),
    [engine],
  );
  return null;
}
