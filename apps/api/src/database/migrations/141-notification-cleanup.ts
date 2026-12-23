import { NOTIFICATION_RETENTION_DAYS } from '@sampledge/contracts';
import type { Migration } from './runner.js';

/**
 * SampAlert clean-up (docs/notifications.md): MongoDB removes notifications 90 days after they
 * were read. Unread ones have no read time and archived ones are left out, so both stay.
 */
export const notificationCleanupMigration: Migration = {
  id: '141-notification-cleanup',
  async up(db) {
    await db.collection('notifications').createIndex(
      { readAt: 1 },
      {
        name: 'read_cleanup',
        expireAfterSeconds: NOTIFICATION_RETENTION_DAYS * 86_400,
        partialFilterExpression: { archivedAt: null },
      },
    );
  },
};
