import type { Migration } from './runner.js';

/** Tones people upload for notifications (Notification studio), looked up by owner. */
export const notificationTonesMigration: Migration = {
  id: '103-notification-tones',
  async up(db) {
    await db
      .collection('notification_tones')
      .createIndexes([{ key: { tenantId: 1, userId: 1 }, name: 'by_user' }]);
  },
};
