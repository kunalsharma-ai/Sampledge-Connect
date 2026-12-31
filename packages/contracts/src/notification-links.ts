import type { Notification } from './notifications.js';

/**
 * Where a notification leads (docs/notifications.md → Opening a notification). One place for
 * every surface: the server's push links (push-provider.ts), the browser's service worker,
 * the desktop app's native notifications, the page's own pop-ups and the bell all build and
 * read the same link, so a click always opens the exact chat, message, call, game room, task,
 * post or person, never just the dashboard.
 *
 * A target is a plain record with the push data's field names (conversationId, messageId,
 * callId, roomId, taskId...). The link is /app?<short keys>, which survives a cold start and a
 * sign-in (the app page remembers /app?... while you sign in, lib/section-url.ts).
 */
export type NotificationTarget = Record<string, unknown>;

/** Push types the app opens by their type (games hub rooms, publishing jobs, celebrations...). */
export const NOTIFICATION_OPEN_TYPES = [
  'game',
  'social',
  'celebration',
  'presence.online',
  'support',
  // Vault storage, backup and end-date notices (docs/vault.md).
  'vault',
  // My Journey: the habit, goal, review or invitation in `messageId` (docs/my-journey.md).
  'journey',
] as const;
const OPEN_TYPES: ReadonlySet<string> = new Set(NOTIFICATION_OPEN_TYPES);

/** Short link key ↔ target field. Order is the order keys appear in links. */
const KEYS: readonly (readonly [string, string])[] = [
  ['space', 'space'],
  ['c', 'conversationId'],
  ['m', 'messageId'],
  ['call', 'callId'],
  ['post', 'postId'],
  ['status', 'statusId'],
  ['meeting', 'meetingId'],
  ['task', 'taskId'],
  ['approval', 'approvalId'],
  ['rec', 'callRecordId'],
  ['crm', 'crmContactId'],
  ['order', 'shopOrderId'],
  ['visit', 'serviceBookingId'],
  // A Business section and what to open there: "reports:<id>", "support:<id>".
  ['biz', 'businessTarget'],
  ['inbox', 'inboxConversationId'],
  ['note', 'knowledgeId'],
  ['project', 'projectId'],
  ['board', 'boardId'],
  ['myapp', 'appId'],
  ['voice', 'voiceId'],
  ['hubp', 'hubPostId'],
  ['hubm', 'hubCommentId'],
  ['hubc', 'hubChannelId'],
  ['live', 'liveId'],
  ['cal', 'calendarEventId'],
  ['day', 'calendarDate'],
  ['person', 'actorId'],
  ['n', 'notificationId'],
  ['k', 'kind'],
  ['room', 'roomId'],
  ['uid', 'userId'],
  ['q', 'queryId'],
  ['answer', 'answer'],
];
/** Ids in links are server ids, short slugs or `fs:<id>` style references. */
const SAFE = /^[A-Za-z0-9_.:-]{1,80}$/;

const str = (t: NotificationTarget, k: string) =>
  typeof t[k] === 'string' && t[k] ? (t[k] as string) : null;

/**
 * The app link for a push's data or a target: /app?space=work&c=<chat>&m=<message>...
 * Always names the account (`space`) when known, so the account that owns it opens it.
 */
export function notificationLink(data: NotificationTarget): string {
  const q = new URLSearchParams();
  const space = data.space === 'network' || data.space === 'work' ? data.space : null;
  if (space) q.set('space', space);
  const set = (key: string, field: string) => {
    const v = str(data, field);
    if (v && SAFE.test(v)) q.set(key, v);
  };
  set('c', 'conversationId');
  set('m', 'messageId');
  if (data.type === 'call' || data.type === 'call.missed') set('call', 'callId');
  set('post', 'postId');
  set('status', 'statusId');
  set('meeting', 'meetingId');
  set('task', 'taskId');
  set('approval', 'approvalId');
  set('rec', 'callRecordId');
  set('crm', 'crmContactId');
  set('order', 'shopOrderId');
  set('visit', 'serviceBookingId');
  set('biz', 'businessTarget');
  set('inbox', 'inboxConversationId');
  set('note', 'knowledgeId');
  set('project', 'projectId');
  set('board', 'boardId');
  set('myapp', 'appId');
  set('voice', 'voiceId');
  set('hubp', 'hubPostId');
  set('hubm', 'hubCommentId');
  set('hubc', 'hubChannelId');
  set('live', 'liveId');
  set('cal', 'calendarEventId');
  set('day', 'calendarDate');
  // The person it is about, when there is nothing more specific to open.
  if (!data.conversationId && !data.postId && !data.statusId) set('person', 'actorId');
  if (data.type === 'call.missed') q.set('open', 'calls');
  set('n', 'notificationId');
  // What it is about, so a click opens the right place for every kind (birthdays, streaks,
  // games, publishing, new followers...), not just chats, posts and meetings.
  if (data.type !== 'message' && data.type !== 'call') set('k', 'kind');
  if (typeof data.type === 'string' && OPEN_TYPES.has(data.type)) q.set('t', data.type);
  set('room', 'roomId');
  if (data.type === 'presence.online') set('uid', 'userId');
  if (data.type === 'support') set('q', 'queryId');
  if (data.answer === '1') q.set('answer', '1');
  const s = q.toString();
  return s ? `/app?${s}` : '/app';
}

/** The target an app link points at (the reverse of notificationLink); null if none. */
export function notificationTargetFromQuery(q: URLSearchParams): NotificationTarget | null {
  const t: NotificationTarget = {};
  for (const [from, to] of KEYS) {
    const v = q.get(from);
    if (v && SAFE.test(v)) t[to] = v;
  }
  if (t.space !== 'work' && t.space !== 'network') delete t.space;
  if (q.get('open') === 'calls') t.type = 'call.missed';
  else if (t.callId) t.type = 'call';
  else if (t.conversationId) t.type = 'message';
  else if (t.meetingId) t.type = 'meeting';
  else if (
    t.taskId ||
    t.approvalId ||
    t.knowledgeId ||
    t.projectId ||
    t.boardId ||
    t.appId ||
    t.voiceId ||
    t.hubPostId ||
    t.hubChannelId
  )
    t.type = 'work';
  else if (t.actorId || t.postId || t.statusId || t.liveId) t.type = 'network';
  const type = q.get('t');
  if (type && OPEN_TYPES.has(type)) t.type = type;
  return Object.keys(t).length ? t : null;
}

/** True when a link carries something to open (not just /app?s=<section> of a refresh). */
export function isNotificationLink(q: URLSearchParams): boolean {
  return !!(
    q.get('n') ||
    q.get('k') ||
    q.get('space') ||
    q.get('open') ||
    q.get('t') ||
    q.get('call') ||
    q.get('status') ||
    q.get('task') ||
    q.get('approval') ||
    q.get('rec') ||
    q.get('note') ||
    q.get('project') ||
    q.get('board') ||
    q.get('myapp') ||
    q.get('voice') ||
    q.get('hubp') ||
    q.get('hubc') ||
    q.get('live') ||
    q.get('cal') ||
    q.get('day') ||
    q.get('room')
  );
}

/** The target of an in-app notification (the bell, Home, a live pop-up). */
export function notificationTargetOf(
  n: Pick<Notification, 'notificationId' | 'kind' | 'conversationId' | 'messageId' | 'actorId'> &
    Partial<
      Pick<
        Notification,
        | 'postId'
        | 'statusId'
        | 'taskId'
        | 'approvalId'
        | 'callRecordId'
        | 'crmContactId'
        | 'shopOrderId'
        | 'serviceBookingId'
        | 'businessTarget'
        | 'inboxConversationId'
        | 'knowledgeId'
        | 'projectId'
        | 'boardId'
        | 'appId'
        | 'voiceId'
        | 'hubPostId'
        | 'hubCommentId'
        | 'hubChannelId'
        | 'liveId'
        | 'calendarEventId'
        | 'calendarDate'
        | 'callId'
        | 'meetingId'
      >
    >,
  space?: 'work' | 'network',
): NotificationTarget {
  const t: NotificationTarget = {
    type:
      n.kind === 'call_missed'
        ? 'call.missed'
        : n.meetingId
          ? 'meeting'
          : n.conversationId
            ? 'message'
            : 'network',
    kind: n.kind,
    notificationId: n.notificationId,
    messageId: n.messageId,
    actorId: n.actorId,
  };
  // Added to a group: open the chat, there is no message to jump to.
  if (n.kind === 'group_added') delete t.messageId;
  if (space) t.space = space;
  if (n.conversationId) t.conversationId = n.conversationId;
  for (const k of [
    'postId',
    'statusId',
    'taskId',
    'approvalId',
    'callRecordId',
    'crmContactId',
    'shopOrderId',
    'serviceBookingId',
    'businessTarget',
    'inboxConversationId',
    'knowledgeId',
    'projectId',
    'boardId',
    'appId',
    'voiceId',
    'hubPostId',
    'hubCommentId',
    'hubChannelId',
    'liveId',
    'calendarEventId',
    'calendarDate',
    'callId',
    'meetingId',
  ] as const) {
    const v = n[k];
    if (typeof v === 'string' && v) t[k] = v;
  }
  return t;
}

/** Opens an event in My Calendar, on a day when it repeats. */
export const calendarLink = (calendarEventId: string, calendarDate?: string) =>
  notificationLink({
    type: 'calendy',
    kind: 'calendar_event',
    calendarEventId,
    ...(calendarDate ? { calendarDate } : {}),
  });
