/** The topics SampAlert can be filtered by (what each covers: notification-groups.ts). */
export const NOTIFICATION_TOPIC_IDS = [
  'mentions',
  'calls',
  'meetings',
  'groups',
  'people',
  'posts',
  'work',
  'games',
  'celebrations',
  'system',
] as const;
export type NotificationTopic = (typeof NOTIFICATION_TOPIC_IDS)[number];
