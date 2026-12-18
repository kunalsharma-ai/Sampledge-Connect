import type { Migration } from './runner.js';

/** Games feed cheers (docs/game-fame.md). */
export const gameFameMigration: Migration = {
  id: '128-game-fame',
  async up(db) {
    await db.collection('game_cheers').createIndexes([
      { key: { tenantId: 1, itemId: 1, userId: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, toUserId: 1 }, name: 'received' },
    ]);
    await db
      .collection('game_achievements')
      .createIndex({ tenantId: 1, at: -1 }, { name: 'recent' });
  },
};
