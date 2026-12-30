import type { Migration } from './runner.js';

/** Leagues, followed growth and cheers of the rankings (docs/rankings.md). */
export const rankingsMigration: Migration = {
  id: '197-rankings',
  async up(db) {
    await db.collection('rank_leagues').createIndexes([
      { key: { tenantId: 1, userId: 1, week: -1 }, name: 'mine', unique: true },
      { key: { tenantId: 1, group: 1 }, name: 'group' },
      { key: { at: 1 }, name: 'old', expireAfterSeconds: 200 * 86_400 },
    ]);
    await db.collection('rank_groups').createIndexes([
      { key: { tenantId: 1, week: 1, tier: 1, size: 1 }, name: 'open' },
      { key: { at: 1 }, name: 'old', expireAfterSeconds: 200 * 86_400 },
    ]);
    await db.collection('rank_follows').createIndexes([
      { key: { tenantId: 1, userId: 1, targetId: 1 }, name: 'one', unique: true },
      { key: { tenantId: 1, targetId: 1 }, name: 'target' },
    ]);
    await db.collection('rank_cheers').createIndexes([
      { key: { tenantId: 1, targetId: 1, week: 1, userId: 1 }, name: 'one', unique: true },
      { key: { tenantId: 1, userId: 1 }, name: 'mine' },
      { key: { at: 1 }, name: 'old', expireAfterSeconds: 60 * 86_400 },
    ]);
  },
};
