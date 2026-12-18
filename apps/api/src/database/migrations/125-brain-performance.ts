import type { Migration } from './runner.js';

/**
 * Brain Performance Center (docs/brain-performance.md): per-person snapshots for the
 * leaderboard and a daily index history. Runs themselves are the arena's game_scores rows.
 */
export const brainPerformanceMigration: Migration = {
  id: '125-brain-performance',
  async up(db) {
    await db.collection('brain_snapshots').createIndexes([
      { key: { tenantId: 1, userId: 1 }, name: 'one_per_user', unique: true },
      { key: { tenantId: 1, leaderboard: 1, index: -1 }, name: 'board' },
    ]);
    await db
      .collection('brain_history')
      .createIndex({ tenantId: 1, userId: 1, day: 1 }, { name: 'one_per_day', unique: true });
  },
};
