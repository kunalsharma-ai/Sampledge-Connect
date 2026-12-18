import type { Migration } from './runner.js';

/**
 * Gaming names (docs/games-hub.md → Player names): one per person, unique in the workspace by
 * their comparison key. Additive only: an index on rows that have a name.
 */
export const gamerNamesMigration: Migration = {
  id: '117-gamer-names',
  async up(db) {
    await db.collection('game_prefs').createIndex(
      { tenantId: 1, gamerKey: 1 },
      {
        name: 'gamer_name',
        unique: true,
        partialFilterExpression: { gamerKey: { $type: 'string' } },
      },
    );
  },
};
