/** The topics Alert can be filtered by (what each covers: notification-groups.ts). */
export const NOTIFICATION_TOPIC_IDS = [
  'messages',
  'calls',
  'people',
  'comments',
  'likes',
  'mentions',
  'groups',
  'meetings',
  'reminders',
  'achievements',
  'posts',
  'work',
  'games',
  'celebrations',
  'system',
] as const;
export type NotificationTopic = (typeof NOTIFICATION_TOPIC_IDS)[number];
