import type { Migration } from './runner.js';

/** Games and Brain Arena ranks (docs/player-ranks.md). */
export const playerRanksMigration: Migration = {
  id: '207-player-ranks',
  async up(db) {
    await db.collection('player_ranks').createIndexes([
      { key: { tenantId: 1, userId: 1, system: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, system: 1, rating: -1 }, name: 'board' },
    ]);
  },
};
