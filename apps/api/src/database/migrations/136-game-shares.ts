import type { Migration } from './runner.js';

/** Shared scores and achievements (docs/game-sharing.md): found by code, listed per person. */
export const gameSharesMigration: Migration = {
  id: '136-game-shares',
  async up(db) {
    await db.collection('game_shares').createIndexes([
      { key: { code: 1 }, name: 'code', unique: true },
      { key: { tenantId: 1, userId: 1, createdAt: -1 }, name: 'mine' },
    ]);
  },
};
