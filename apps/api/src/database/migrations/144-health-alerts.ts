import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str } from './001-initial.js';

/**
 * Health alerts (docs/monitoring.md): the last minutes' counts, and the problems found.
 * platform_settings gains `health-alerts` (the rules and who is told).
 */
export const healthAlertsMigration: Migration = {
  id: '144-health-alerts',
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
          ],
        },
        content: { bsonType: ['object', 'null'] },
        storage: { bsonType: ['object', 'null'] },
        gameRewards: { bsonType: 'array', items: { bsonType: 'object' } },
        safety: { bsonType: ['object', 'null'] },
        healthAlerts: { bsonType: ['object', 'null'] },
        version: { bsonType: ['int', 'long', 'double'] },
        workspaceSignup: { bsonType: 'bool' },
        updatedAt: date,
        updatedBy: nullable(str),
      },
    });
    await db
      .collection('platform_health_recent')
      .createIndex({ at: 1 }, { name: 'recent_cleanup', expireAfterSeconds: 3 * 3600 });
    const alerts = db.collection('platform_health_alerts');
    // One open problem per part and rule, however many API servers find it at once.
    await alerts.createIndex(
      { key: 1 },
      { name: 'one_open', unique: true, partialFilterExpression: { open: true } },
    );
    await alerts.createIndex({ key: 1, endedAt: -1 }, { name: 'by_key' });
    // Kept for 90 days after it was over (an open problem has no end date, so it stays).
    await alerts.createIndex(
      { endedAt: 1 },
      { name: 'alerts_cleanup', expireAfterSeconds: 90 * 86_400 },
    );
  },
};
