import type { Href } from 'expo-router';
import {
  WORK_CARD_REF,
  journeyTarget,
  sectionOfGame,
  workKindOf,
  type Notification,
  type WorkCardKind,
} from '@sampledge/contracts';

/**
 * Where a notification opens on the phone (docs/notifications.md → Opening a notification).
 * One place for the Activity tab, the in-app banner and push taps, so each opens the exact
 * chat (scrolled to the message), task, approval, call record, game room, post or person,
 * never a generic screen. Same rules as the web app's openTarget.
 */
export type NotificationLike = Pick<
  Notification,
  'kind' | 'conversationId' | 'messageId' | 'actorId'
> &
  Partial<
    Pick<
      Notification,
      | 'postId'
      | 'statusId'
      | 'taskId'
      | 'approvalId'
      | 'projectId'
      | 'boardId'
      | 'appId'
      | 'callRecordId'
      | 'crmContactId'
      | 'shopOrderId'
      | 'serviceBookingId'
      | 'businessTarget'
      | 'inboxConversationId'
      | 'knowledgeId'
      | 'voiceId'
      | 'hubPostId'
      | 'hubCommentId'
      | 'hubChannelId'
      | 'liveId'
      | 'calendarEventId'
      | 'calendarDate'
      | 'meetingId'
    >
  >;

const chat = (id: string, focus?: string | null): Href => ({
  pathname: '/conversation/[id]',
  params: focus ? { id, focus } : { id },
});

/** The screen of one task, request, project, board, note, recording or app. */
export function workHref(kind: WorkCardKind, id: string): Href {
  const params = { id };
  switch (kind) {
    case 'task':
      return { pathname: '/task/[id]', params };
    case 'approval':
      return { pathname: '/approval/[id]', params };
    case 'project':
      return { pathname: '/project/[id]', params };
    case 'board':
      return { pathname: '/board/[id]', params };
    case 'knowledge':
      return { pathname: '/knowledge/[id]', params };
    case 'recording':
      return { pathname: '/call-records/[id]', params };
    case 'app':
      return '/applications';
  }
}

/** The screen an in-app notification (Activity, a banner) opens. */
export function notificationHref(n: NotificationLike, selfId: string): Href {
  // A sign-in on a new device: your devices and sign-in history.
  if (n.kind === 'security_sign_in') return '/settings/devices';
  // Something meant for you was hidden: My Safety & Privacy, never the chat.
  if (n.kind === 'safety_notice') return '/settings/safety';
  if (n.kind === 'account_status' && n.actorId)
    return { pathname: '/person/[id]', params: { id: n.actorId } };
  // Held files and links (docs/security.md).
  if (n.kind === 'security_result' || n.kind === 'security_incident') return '/settings/threats';
  // A missed call: Calls, to call back. A meeting: its page. Added to a group: the chat.
  if (n.kind === 'call_missed') return '/(tabs)/calls';
  if (n.meetingId) return { pathname: '/meeting/[id]', params: { id: n.meetingId } };
  if (n.kind === 'group_added' && n.conversationId) return chat(n.conversationId);
  // Something from a Work section (Knowledge Hub included): the item itself.
  const work = workKindOf(n);
  if (work) return workHref(work, String(n[WORK_CARD_REF[work]]));
  // VibeLive: the broadcast itself.
  if (n.liveId) return { pathname: '/live/[id]', params: { id: n.liveId } } as Href;
  // Community Hub (docs/community-hub.md): the reported posts, the post or the channel.
  if (n.kind === 'hub_social_review' || n.kind === 'hub_social_update')
    return { pathname: '/channels/social', params: { post: n.hubPostId ?? '' } };
  if (n.kind === 'hub_report') return { pathname: '/channels', params: { view: 'moderation' } };
  if (n.kind === 'hub_badge') return { pathname: '/channels', params: { view: 'leaderboard' } };
  if (n.kind === 'hub_campaign')
    return { pathname: '/channels/campaign/[id]', params: { id: n.hubPostId ?? '' } } as Href;
  if (n.hubPostId)
    return {
      pathname: '/channels/post/[id]',
      params: { id: n.hubPostId, ...(n.hubCommentId ? { comment: n.hubCommentId } : {}) },
    };
  if (n.hubChannelId) return { pathname: '/channels/[id]', params: { id: n.hubChannelId } };
  // Your Voice (docs/your-voice.md): the idea, the desk's copy or your own submission.
  if (n.voiceId)
    return n.kind === 'voice_idea'
      ? { pathname: '/voice/idea/[id]', params: { id: n.voiceId } }
      : {
          pathname: '/voice/[id]',
          params: { id: n.voiceId, ...(n.kind === 'voice_new' ? { desk: '1' } : {}) },
        };
  // Posts: likes, comments, reposts, mentions open the post; a failed schedule opens My content.
  if (n.postId)
    return n.kind === 'post_failed'
      ? '/content'
      : { pathname: '/posts/[id]', params: { id: n.postId } };
  // Status duration reminders: My status (an ended one is gone; what's left shows there).
  if (
    n.kind === 'status_expiring' ||
    n.kind === 'status_expired' ||
    n.kind === 'status_duration' ||
    n.kind === 'status_removed'
  )
    return { pathname: '/network/status/mine' } as Href;
  // Status: theirs for a new one, yours for likes and comments.
  if (n.kind === 'status' || n.kind === 'status_like' || n.kind === 'status_comment')
    return {
      pathname: '/network/status/[userId]',
      params: { userId: n.kind === 'status' ? n.actorId : 'me' },
    };
  // Streaks and rewards (docs/streaks.md): a friend streak opens its chat, the rest Streaks.
  if (/^(streak_|reward_|level_)/.test(n.kind))
    return (n.kind === 'streak_at_risk' || n.kind === 'streak_broken') &&
      n.messageId.startsWith('fs:')
      ? chat(n.messageId.slice(3))
      : ({ pathname: '/streaks', params: { focus: n.messageId } } as Href);
  // My Calendar (docs/my-calendy.md): the event on its day, or the day of a festival.
  if (n.kind.startsWith('calendar_') || n.kind === 'special_day')
    return {
      pathname: '/my-calendy',
      params: {
        ...(n.calendarEventId ? { event: n.calendarEventId } : {}),
        ...(n.calendarDate ? { date: n.calendarDate } : {}),
      },
    } as Href;
  // My Journey (docs/my-journey.md → Reminders): the habit, goal, review or share it is about.
  if (n.kind.startsWith('journey_'))
    return { pathname: '/journey', params: { ...journeyTarget(n.messageId) } } as Href;
  if (n.kind === 'achievement')
    return { pathname: '/celebrations', params: { tab: 'achievements' } };
  if (n.kind.startsWith('birthday_'))
    return {
      pathname: '/birthday/[id]',
      params: { id: n.kind === 'birthday_wish' ? selfId : n.actorId },
    };
  // Games hub: invites, turns and results open the room; points/ranks the ranks; the rest the hub.
  // Players are waiting (docs/multiplayer.md): on to the section the game is in.
  if (n.kind === 'game_waiting') {
    // A challenge or a party invitation shows by itself above every screen.
    if (/^(challenge|party):/.test(n.messageId)) return '/games';
    const game = n.messageId.replace(/^find:/, '');
    return sectionOfGame(game) === 'brain' ? '/brain' : '/games';
  }
  // Rewards & Benefits (docs/rewards-benefits.md): the reward it is about, or the section.
  if (n.kind.startsWith('benefit_')) {
    const order = /^benefit:([0-9a-f]{24})$/.exec(n.messageId)?.[1];
    return { pathname: '/benefits', params: order ? { order } : {} } as Href;
  }
  if (n.messageId.startsWith('rankcheer:')) return '/rankings' as Href;
  if (n.kind.startsWith('game_') && !n.conversationId)
    return n.kind === 'game_points' || n.kind === 'game_rank' || n.kind === 'game_overtaken'
      ? ({ pathname: '/games/ranks' } as Href)
      : n.messageId.startsWith('cheer:')
        ? '/games/fame'
        : /^(tournament|season):/.test(n.messageId)
          ? ({
              pathname: '/games/tournaments',
              params: n.messageId.startsWith('tournament:')
                ? {
                    id: n.messageId.split(':')[1],
                    ...(n.messageId.endsWith(':brain') ? { section: 'brain' } : {}),
                  }
                : {},
            } as Href)
          : n.kind === 'game_daily' || n.kind === 'game_achievement'
            ? '/games'
            : /^(team|team-invite|battle):/.test(n.messageId)
              ? ({
                  pathname: '/games/teams',
                  params: n.messageId.startsWith('battle:')
                    ? {}
                    : { team: n.messageId.split(':')[1] },
                } as Href)
              : { pathname: '/games/room/[id]', params: { id: n.messageId } };
  // Vault (docs/vault.md): the document that is ending, or storage and backup.
  if (n.kind === 'vault_expiry')
    return { pathname: '/vault', params: { file: n.messageId } } as Href;
  if (n.kind === 'storage_alert' || n.kind === 'vault_backup')
    return { pathname: '/vault', params: { backup: '1' } } as Href;
  if (n.kind.startsWith('social_')) return { pathname: '/publishing', params: { tab: 'posts' } };
  // Live support: somebody waits for an executive, or a chat was given to you.
  if (n.kind === 'business_alert' && n.inboxConversationId)
    return { pathname: '/inbox/[id]', params: { id: n.inboxConversationId } };
  if (n.kind === 'business_alert' && n.shopOrderId)
    return { pathname: '/business/order/[id]', params: { id: n.shopOrderId } };
  if (n.kind === 'business_alert' && n.serviceBookingId)
    return { pathname: '/business/booking/[id]', params: { id: n.serviceBookingId } };
  // "reports:<id>": the part of Business, and what to open there.
  if (n.kind === 'business_alert' && n.businessTarget) {
    const [part, id = ''] = n.businessTarget.split(':');
    if (part === 'feedback')
      return { pathname: '/business/loyalty', params: { answer: id } } as Href;
    if (part === 'integrations')
      return { pathname: '/business/integrations', params: { answer: id } } as Href;
    if (part === 'support') return { pathname: '/business/support-desk', params: { id } } as Href;
    if (part === 'broadcasts') return `/business/broadcasts/${id}` as Href;
    if (part === 'reports') return { pathname: '/business/reports', params: { id } } as Href;
  }
  if (n.kind === 'business_alert' && n.crmContactId)
    return { pathname: '/business/contact/[id]', params: { id: n.crmContactId } };
  if (n.kind === 'prospect_reminder') return '/network/to-invite';
  if (n.kind === 'invite_joined') return '/network/invite';
  // Mentions, replies, reminders, chat cards: the chat, scrolled to that message.
  if (n.conversationId) return chat(n.conversationId, n.messageId);
  // Taken off a project or a board: nothing left to open, the news itself is in Activity.
  if (n.kind === 'work_update' || n.kind === 'work_shared') return '/(tabs)/activity';
  // Jobs have no screen in the phone app yet (docs/jobs.md): the news itself is in Activity.
  if (n.kind.startsWith('job_')) return '/(tabs)/activity';
  // Community Posts neither (docs/community-posts.md).
  if (n.kind.startsWith('cpost_') || n.kind === 'support_message') return '/(tabs)/activity';
  // Network requests, accepts and follows have no conversation: open People instead.
  return {
    pathname: '/(tabs)/people',
    params: {
      tab:
        n.kind === 'request' || n.kind === 'follow_request' || n.kind === 'request_cancelled'
          ? 'requests'
          : n.kind === 'follow' || n.kind === 'follow_accepted'
            ? 'followers'
            : 'connections',
    },
  };
}

const s = (d: Record<string, unknown>, k: string) =>
  typeof d[k] === 'string' && d[k] ? (d[k] as string) : null;

/**
 * The screen a tapped push opens (its data is the server's push data). Ringing calls are
 * handled by the caller (the incoming call sheet); null when there is nothing to open.
 */
export function pushHref(data: Record<string, unknown>, selfId: string): Href | null {
  const type = s(data, 'type');
  const kind = s(data, 'kind');
  const conversationId = s(data, 'conversationId');
  const meetingId = s(data, 'meetingId');
  if (type === 'meeting' && meetingId)
    return { pathname: '/meeting/[id]', params: { id: meetingId } };
  // Sent by servers from before Your Voice.
  if (type === 'support' && s(data, 'queryId'))
    return { pathname: '/voice/[id]', params: { id: s(data, 'queryId')! } };
  // A missed call: the call log, to call back from there.
  if (type === 'call.missed') return '/(tabs)/calls';
  if (type === 'presence.online' && s(data, 'userId'))
    return { pathname: '/person/[id]', params: { id: s(data, 'userId')! } };
  // Birthdays (the push names the birthday person as userId).
  if (type === 'celebration' && kind?.startsWith('birthday_') && s(data, 'userId'))
    return {
      pathname: '/birthday/[id]',
      params: { id: kind === 'birthday_wish' ? selfId : s(data, 'userId')! },
    };
  // An achievement's link (docs/streaks.md → StreakSphere).
  if (kind === 'streak_card' && s(data, 'messageId'))
    return { pathname: '/streaks', params: { focus: s(data, 'messageId')! } } as Href;
  if (type === 'game' && s(data, 'roomId') && !conversationId)
    return { pathname: '/games/room/[id]', params: { id: s(data, 'roomId')! } };
  // Everything with a kind (mentions, follows, posts, tasks, streaks, games...): as in Activity.
  if (kind && (s(data, 'notificationId') || !conversationId) && type !== 'message')
    return notificationHref(
      {
        kind: kind as Notification['kind'],
        conversationId,
        messageId: s(data, 'messageId') ?? s(data, 'roomId') ?? '',
        actorId: s(data, 'actorId') ?? selfId,
        postId: s(data, 'postId'),
        statusId: s(data, 'statusId'),
        taskId: s(data, 'taskId'),
        approvalId: s(data, 'approvalId'),
        projectId: s(data, 'projectId'),
        boardId: s(data, 'boardId'),
        appId: s(data, 'appId'),
        callRecordId: s(data, 'callRecordId'),
        crmContactId: s(data, 'crmContactId'),
        shopOrderId: s(data, 'shopOrderId'),
        serviceBookingId: s(data, 'serviceBookingId'),
        businessTarget: s(data, 'businessTarget'),
        inboxConversationId: s(data, 'inboxConversationId'),
        knowledgeId: s(data, 'knowledgeId'),
        voiceId: s(data, 'voiceId'),
        hubPostId: s(data, 'hubPostId'),
        hubCommentId: s(data, 'hubCommentId'),
        hubChannelId: s(data, 'hubChannelId'),
        liveId: s(data, 'liveId'),
        calendarEventId: s(data, 'calendarEventId'),
        calendarDate: s(data, 'calendarDate'),
      },
      selfId,
    );
  if (s(data, 'callRecordId'))
    return { pathname: '/call-records/[id]', params: { id: s(data, 'callRecordId')! } };
  if (s(data, 'taskId')) return { pathname: '/task/[id]', params: { id: s(data, 'taskId')! } };
  if (s(data, 'approvalId'))
    return { pathname: '/approval/[id]', params: { id: s(data, 'approvalId')! } };
  if (s(data, 'postId')) return { pathname: '/posts/[id]', params: { id: s(data, 'postId')! } };
  if (type === 'social') return { pathname: '/publishing', params: { tab: 'posts' } };
  if (conversationId) return chat(conversationId, s(data, 'messageId'));
  return null;
}
