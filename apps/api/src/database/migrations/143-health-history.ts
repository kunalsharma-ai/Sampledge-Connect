import type { Migration } from './runner.js';

/**
 * System health over time (docs/monitoring.md → System health in the console): hourly totals
 * per part of the app, removed after 90 days, and one small row of counts per day, kept.
 * Finding who was active today reads devices by when they were last seen.
 */
export const healthHistoryMigration: Migration = {
  id: '143-health-history',
  async up(db) {
    await db
      .collection('platform_health_hours')
      .createIndex({ at: 1 }, { name: 'hours_cleanup', expireAfterSeconds: 90 * 86_400 });
    await db.collection('platform_health_days').createIndex({ at: 1 }, { name: 'days' });
    await db.collection('devices').createIndex({ lastSeenAt: 1 }, { name: 'last_seen' });
  },
};
