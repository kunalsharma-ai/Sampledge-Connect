import type { Migration } from './runner.js';

/** Weekly cups for everybody (docs/game-tournaments.md → Open cups): each one is made once. */
export const openCupsMigration: Migration = {
  id: '204-open-cups',
  async up(db) {
    await db
      .collection('game_tournaments')
      .createIndex(
        { tenantId: 1, series: 1 },
        { name: 'series', unique: true, partialFilterExpression: { series: { $type: 'string' } } },
      );
  },
};
