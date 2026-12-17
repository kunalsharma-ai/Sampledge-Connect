import type { Migration } from './runner.js';

/**
 * Competitive play (docs/game-competition.md): one row per verified match (kept for records
 * and the points trail), skill ratings per game, and configuration versions.
 */
export const gameCompetitionMigration: Migration = {
  id: '112-game-competition',
  async up(db) {
    await db.collection('game_matches').createIndexes([
      { key: { tenantId: 1, roomId: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, playerIds: 1, at: -1 }, name: 'mine' },
      {
        key: { tenantId: 1, pairKey: 1, at: -1 },
        name: 'pair',
        partialFilterExpression: { pairKey: { $type: 'string' } },
      },
      { key: { tenantId: 1, state: 1, at: -1 }, name: 'review' },
      { key: { tenantId: 1, at: -1 }, name: 'period' },
    ]);
    await db.collection('game_ratings').createIndexes([
      { key: { tenantId: 1, userId: 1, game: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, game: 1, rating: -1 }, name: 'board' },
    ]);
    await db
      .collection('game_config_versions')
      .createIndex({ tenantId: 1, area: 1, version: -1 }, { unique: true, name: 'once' });
  },
};
