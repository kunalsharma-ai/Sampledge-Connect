import type { Migration } from './runner.js';

/**
 * Games hub (docs/games-hub.md): rooms, single-player sessions, scores, badges, prefs and
 * reports. Finished rooms and finished or abandoned single-player sessions are removed by
 * TTL after 30 days; scores (small rows) stay for leaderboards and history.
 */
export const gamesHubMigration: Migration = {
  id: '096-games-hub',
  async up(db) {
    const MONTH = 30 * 24 * 3600;
    await db.collection('game_rooms').createIndexes([
      { key: { tenantId: 1, clientId: 1, hostId: 1 }, name: 'idempotent', unique: true },
      { key: { tenantId: 1, memberIds: 1, activityAt: -1 }, name: 'mine' },
      { key: { tenantId: 1, open: 1, createdAt: -1 }, name: 'open' },
      {
        key: { deadlineAt: 1 },
        name: 'due',
        partialFilterExpression: { status: { $in: ['lobby', 'active'] } },
      },
      {
        key: { endedDate: 1 },
        name: 'ttl',
        expireAfterSeconds: MONTH,
        partialFilterExpression: { endedDate: { $type: 'date' } },
      },
    ]);
    await db.collection('game_solo').createIndexes([
      { key: { tenantId: 1, userId: 1, clientId: 1 }, name: 'idempotent', unique: true },
      { key: { tenantId: 1, userId: 1, status: 1, updatedAt: -1 }, name: 'mine' },
      {
        key: { tenantId: 1, userId: 1, daily: 1, game: 1 },
        name: 'one_daily',
        unique: true,
        partialFilterExpression: { daily: { $type: 'string' } },
      },
      {
        key: { updatedAt: 1 },
        name: 'ttl',
        expireAfterSeconds: MONTH,
        partialFilterExpression: { status: { $in: ['finished', 'abandoned'] } },
      },
    ]);
    await db.collection('game_scores').createIndexes([
      { key: { tenantId: 1, at: -1 }, name: 'period' },
      { key: { tenantId: 1, userId: 1, at: -1 }, name: 'mine' },
      {
        key: { tenantId: 1, daily: 1, game: 1, score: -1 },
        name: 'daily',
        partialFilterExpression: { daily: { $type: 'string' } },
      },
      { key: { tenantId: 1, userId: 1, sourceId: 1 }, name: 'once', unique: true },
    ]);
    await db
      .collection('game_achievements')
      .createIndex({ tenantId: 1, userId: 1, achievementId: 1 }, { unique: true, name: 'once' });
    await db.collection('game_prefs').createIndex({ tenantId: 1, userId: 1 }, { unique: true });
    await db.collection('game_reports').createIndex({ tenantId: 1, status: 1, createdAt: -1 });
  },
};
