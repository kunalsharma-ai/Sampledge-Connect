import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str } from './001-initial.js';

/**
 * Streak and reward engine (docs/streaks.md): settling missed days, the streak history,
 * recoveries, challenge progress and daily leaderboard snapshots. platform_settings gains
 * `engagement` (the Console's rules and protected days).
 */
export const engagementMigration: Migration = {
  id: '146-engagement',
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
            'engagement',
          ],
        },
        content: { bsonType: ['object', 'null'] },
        storage: { bsonType: ['object', 'null'] },
        gameRewards: { bsonType: 'array', items: { bsonType: 'object' } },
        engagement: { bsonType: 'array', items: { bsonType: 'object' } },
        protectedWindows: { bsonType: 'array', items: { bsonType: 'object' } },
        safety: { bsonType: ['object', 'null'] },
        healthAlerts: { bsonType: ['object', 'null'] },
        maintenance: { bsonType: ['object', 'null'] },
        version: { bsonType: ['int', 'long', 'double'] },
        workspaceSignup: { bsonType: 'bool' },
        updatedAt: date,
        updatedBy: nullable(str),
      },
    });
    await db.collection('reward_profiles').createIndexes([
      {
        key: { settleAt: 1 },
        name: 'settle',
        partialFilterExpression: { settleAt: { $type: 'date' } },
      },
      { key: { xp: -1 }, name: 'top_xp' },
    ]);
    // Streaks that ended before this version are settled once (without old notifications).
    await db
      .collection('reward_profiles')
      .updateMany({ settleAt: { $exists: false } }, { $set: { settleAt: new Date() } });
    await db
      .collection('streaks')
      .createIndex(
        { current: -1 },
        { name: 'top_overall', partialFilterExpression: { kind: 'overall' } },
      );
    await db.collection('streak_events').createIndexes([
      { key: { tenantId: 1, userId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, userId: 1, at: -1 }, name: 'mine' },
      { key: { at: -1, type: 1 }, name: 'recent' },
    ]);
    await db.collection('streak_recoveries').createIndexes([
      { key: { tenantId: 1, userId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, userId: 1, at: -1 }, name: 'mine' },
      {
        key: { at: 1 },
        name: 'waiting',
        partialFilterExpression: { status: 'pending' },
      },
    ]);
    await db.collection('streak_challenges').createIndexes([
      {
        key: { tenantId: 1, userId: 1, challengeId: 1, round: 1 },
        name: 'one_per_round',
        unique: true,
      },
      {
        key: { completedAt: -1 },
        name: 'done',
        partialFilterExpression: { completedAt: { $type: 'date' } },
      },
      // A round is kept for a year; the badge and the points stay for good.
      { key: { at: 1 }, name: 'cleanup', expireAfterSeconds: 366 * 86_400 },
    ]);
    await db.collection('activity_days').createIndex({ day: -1 }, { name: 'by_day' });
    await db.collection('streak_board_snapshots').createIndexes([
      { key: { board: 1, day: -1 }, name: 'latest' },
      { key: { at: 1 }, name: 'cleanup', expireAfterSeconds: 45 * 86_400 },
    ]);
  },
};
