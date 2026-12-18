/**
 * Links from notifications (docs/notifications.md → Opening a notification). The server's
 * push links, sw.js, the desktop app, the page's pop-ups and the bell share one link format,
 * defined once in contracts (notification-links.ts).
 */
import {
  isNotificationLink,
  notificationLink,
  notificationTargetFromQuery,
  notificationTargetOf,
  type NotificationTarget,
} from '@sampledge/contracts';

export type PushTarget = NotificationTarget;

export const targetFromQuery = notificationTargetFromQuery;
export const targetUrl = notificationLink;
export { isNotificationLink, notificationTargetOf };
