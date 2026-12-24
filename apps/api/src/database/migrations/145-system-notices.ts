import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str } from './001-initial.js';

/**
 * Maintenance mode and announcements (docs/maintenance.md). platform_settings gains
 * `maintenance`; who closed an announcement carries the tenantId, so it goes with the workspace.
 */
export const systemNoticesMigration: Migration = {
  id: '145-system-notices',
  async up(db) {
    await ensureCollection(db, 'platform_settings', {
      bsonType: 'object',
      required: ['_id', 'updatedAt'],
      properties: {
        _id: {
          enum: [
            'permissions',
            'activity',
            'content',
            'signup',
            'storage',
            'game-rewards',
            'safety',
            'health-alerts',
            'maintenance',
          ],
        },
        content: { bsonType: ['object', 'null'] },
        storage: { bsonType: ['object', 'null'] },
        gameRewards: { bsonType: 'array', items: { bsonType: 'object' } },
        safety: { bsonType: ['object', 'null'] },
        healthAlerts: { bsonType: ['object', 'null'] },
        maintenance: { bsonType: ['object', 'null'] },
        version: { bsonType: ['int', 'long', 'double'] },
        workspaceSignup: { bsonType: 'bool' },
        updatedAt: date,
        updatedBy: nullable(str),
      },
    });
    await db
      .collection('platform_announcements')
      .createIndex({ endsAt: 1, startsAt: 1 }, { name: 'showing' });
    const closed = db.collection('announcement_dismissals');
    await closed.createIndex({ announcementId: 1 }, { name: 'by_announcement' });
    await closed.createIndex({ tenantId: 1, userId: 1 }, { name: 'by_person' });
  },
};
