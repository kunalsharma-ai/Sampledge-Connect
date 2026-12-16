import { router } from 'expo-router';
import { useEffect } from 'react';
import { onPushOpened } from '../lib/push';
import { useWorkspace } from '../state/AppProvider';

/** Opens the conversation when a push notification is tapped, and marks that item read. */
export function PushOpenHandler() {
  const { engine } = useWorkspace();
  useEffect(
    () =>
      onPushOpened((data, action) => {
        // Meeting invites, changes and reminders open the meeting.
        if (data.type === 'meeting' && typeof data.meetingId === 'string') {
          void engine.refreshMeetings();
          router.push({ pathname: '/meeting/[id]', params: { id: data.meetingId } });
          return;
        }
        // Help center replies and status changes open the question.
        if (data.type === 'support' && typeof data.queryId === 'string') {
          void engine.refreshSupport();
          router.push({ pathname: '/help/query/[id]', params: { id: data.queryId } });
          return;
        }
        // Birthdays and achievements open the birthday page or your achievements.
        if (data.type === 'celebration') {
          if (typeof data.notificationId === 'string')
            void engine.markNotificationsRead({ notificationIds: [data.notificationId] });
          void engine.refreshCelebrations(null, null);
          if (data.kind === 'achievement')
            router.push({ pathname: '/celebrations', params: { tab: 'achievements' } });
          else if (typeof data.userId === 'string')
            router.push({ pathname: '/birthday/[id]', params: { id: data.userId } });
          return;
        }
        // Call note reminders open the call's recording, transcript and notes.
        if (typeof data.callRecordId === 'string') {
          if (typeof data.notificationId === 'string')
            void engine.markNotificationsRead({ notificationIds: [data.notificationId] });
          router.push({ pathname: '/call-records/[id]', params: { id: data.callRecordId } });
          return;
        }
        // Games hub: invites, turns and results open the game room (docs/games-hub.md).
        if (data.type === 'game' && typeof data.roomId === 'string') {
          router.push({ pathname: '/games/room/[id]', params: { id: data.roomId } });
          return;
        }
        // Social publishing: published, failed or "finish in the app" (docs/social-publishing.md).
        if (data.type === 'social') {
          router.push({ pathname: '/publishing', params: { tab: 'posts' } });
          return;
        }
        const conversationId = typeof data.conversationId === 'string' ? data.conversationId : null;
        if (!conversationId) return;
        // A ringing call: show the incoming call sheet if it is still ringing for you.
        if (data.type === 'call' && typeof data.callId === 'string') {
          const callId = data.callId;
          router.push({ pathname: '/conversation/[id]', params: { id: conversationId } });
          void (async () => {
            await engine.calls.openFromPush(callId, {
              kind: data.kind === 'personal' ? 'personal' : 'business',
              group: data.group === '1',
            });
            // Answer / Decline pressed on the notification itself.
            if (action === 'decline') await engine.calls.decline();
            else if (action === 'answer') {
              const cur = await engine.calls.accept();
              if (cur) router.push({ pathname: '/call/[id]', params: { id: cur.call.callId } });
            }
          })();
          return;
        }
        // A missed call opens the conversation, to call back from there.
        if (data.type === 'call.missed') {
          router.push({ pathname: '/conversation/[id]', params: { id: conversationId } });
          return;
        }
        if (typeof data.notificationId === 'string')
          void engine.markNotificationsRead({ notificationIds: [data.notificationId] });
        router.push({ pathname: '/conversation/[id]', params: { id: conversationId } });
      }),
    [engine],
  );
  return null;
}
