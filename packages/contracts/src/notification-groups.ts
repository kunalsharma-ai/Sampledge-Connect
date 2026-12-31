import {
  NOTIFICATION_KINDS,
  notificationLifecycle,
  type Notification,
  type NotificationKind,
} from './notifications.js';
import { notificationCategoryOf, type NotificationCategory } from './notification-prefs.js';
import { NOTIFICATION_TOPIC_IDS, type NotificationTopic } from './notification-topics.js';

/**
 * Alert, the notification list (docs/notifications.md): its topic filters, how similar
 * notifications fold into one row, and which newer one replaces an older one. Shared, so the
 * server, the web and the phone always agree.
 */
export const NOTIFICATION_TOPICS: readonly { id: NotificationTopic; label: string }[] = [
  { id: 'messages', label: 'Messages' },
  { id: 'calls', label: 'Missed calls' },
  { id: 'people', label: 'Connections' },
  { id: 'comments', label: 'Comments' },
  { id: 'likes', label: 'Likes' },
  { id: 'mentions', label: 'Mentions & replies' },
  { id: 'groups', label: 'Groups' },
  { id: 'meetings', label: 'Meetings & events' },
  { id: 'reminders', label: 'Reminders' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'posts', label: 'Posts & stories' },
  { id: 'work', label: 'Work' },
  { id: 'games', label: 'Games' },
  { id: 'celebrations', label: 'Birthdays' },
  { id: 'system', label: 'System' },
];

const TOPIC_OF: Record<NotificationCategory, NotificationTopic> = {
  messages: 'messages',
  mentions: 'mentions',
  calls: 'calls',
  missed_calls: 'calls',
  meetings: 'meetings',
  groups: 'groups',
  communities: 'groups',
  connections: 'people',
  followers: 'people',
  online: 'people',
  reactions: 'likes',
  comments: 'comments',
  shares: 'posts',
  posts: 'posts',
  stories: 'posts',
  live: 'posts',
  live_stage: 'posts',
  live_events: 'posts',
  publishing: 'posts',
  work: 'work',
  loop: 'work',
  jobs: 'work',
  community_posts: 'posts',
  games: 'games',
  benefits: 'achievements',
  benefit_offers: 'achievements',
  streaks: 'achievements',
  achievements: 'achievements',
  celebrations: 'celebrations',
  reminders: 'reminders',
  announcements: 'system',
  support: 'system',
  security: 'system',
};

export function notificationTopicOf(kind: NotificationKind | string): NotificationTopic {
  // Something on your calendar, not a reminder you asked for.
  if (kind === 'calendar_event') return 'meetings';
  return TOPIC_OF[notificationCategoryOf({ kind: kind as NotificationKind })];
}

/** The kinds a topic covers (the server filters by these). */
export function notificationKindsOf(topic: NotificationTopic): NotificationKind[] {
  return NOTIFICATION_KINDS.filter((k) => notificationTopicOf(k) === topic);
}

export const isNotificationTopic = (v: unknown): v is NotificationTopic =>
  (NOTIFICATION_TOPIC_IDS as readonly unknown[]).includes(v);

/** Kinds that keep one notification per call, meeting, group or game room, replaced as it moves on. */
const REPLACED = /^(game_|meeting_|call_missed$|group_added$|support_message$|hub_|voice_)/;

/** True when `newer` takes the place of `older` in the list. */
export function replacesNotification(
  newer: Pick<Notification, 'kind' | 'messageId' | 'notificationId'>,
  older: Pick<Notification, 'kind' | 'messageId' | 'notificationId'>,
): boolean {
  return (
    newer.notificationId !== older.notificationId &&
    newer.messageId === older.messageId &&
    REPLACED.test(newer.kind) &&
    REPLACED.test(older.kind)
  );
}

/** Several similar notifications shown as one row: the newest, and the older ones under it. */
export interface NotificationGroup<T> {
  top: T;
  rest: T[];
}

/**
 * Folds similar notifications into one row: the same kind about the same chat, post or status
 * (likes on one post, replies in one chat), on the same day. Things that ask you to act, and
 * calls, meetings and system notices, always keep their own row. Order is kept (newest first).
 */
export function groupNotifications<T>(
  items: readonly T[],
  of: (item: T) => Notification,
  dayOf: (iso: string) => string,
): NotificationGroup<T>[] {
  const out: NotificationGroup<T>[] = [];
  const byKey = new Map<string, NotificationGroup<T>>();
  for (const item of items) {
    const n = of(item);
    // News about one task folds together; two different things never do.
    const about =
      n.kind === 'work_update'
        ? n.taskId || n.approvalId || n.projectId || n.boardId
        : n.postId || n.hubPostId || n.statusId || n.conversationId;
    const fold =
      about &&
      n.kind !== 'group_added' &&
      n.kind !== 'work_shared' &&
      n.kind !== 'knowledge_shared' &&
      n.kind !== 'reminder' &&
      notificationLifecycle(n.kind) === 'info';
    // Read and unread never share a row, so opening one does not hide what is new.
    const key = fold
      ? [n.kind, about, dayOf(n.createdAt), n.readAt ? 'read' : 'new', n.doneAt ? 'done' : ''].join(
          '|',
        )
      : null;
    const g = key ? byKey.get(key) : undefined;
    if (g) g.rest.push(item);
    else {
      const next: NotificationGroup<T> = { top: item, rest: [] };
      out.push(next);
      if (key) byKey.set(key, next);
    }
  }
  return out;
}

/** What a notification about your own meeting says after "You". */
export const OWN_MEETING_VERB: Partial<Record<NotificationKind, string>> = {
  hub_badge: 'earned a badge',
  meeting_invite: 'have a new booking',
  meeting_updated: 'have a changed meeting',
  meeting_cancelled: 'have a cancelled meeting',
  meeting_reminder: 'have a meeting starting soon',
  // Your Voice names SampConnect's team only in the text (docs/your-voice.md).
  voice_reply: 'have an answer in Your Voice',
  voice_status: 'have news about your submission',
  voice_idea: 'have news about an idea',
  // VibeLive: your own plan and your own recording (docs/vibelive.md).
  live_reminder: 'have a broadcast to start soon',
  live_replay: 'have a new recording ready',
};
