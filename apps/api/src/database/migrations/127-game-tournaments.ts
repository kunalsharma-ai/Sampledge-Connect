import type { Migration } from './runner.js';

/** Tournaments and seasons (docs/game-tournaments.md). */
export const gameTournamentsMigration: Migration = {
  id: '127-game-tournaments',
  async up(db) {
    await db.collection('game_tournaments').createIndexes([
      { key: { tenantId: 1, clientId: 1 }, name: 'client', unique: true },
      { key: { tenantId: 1, status: 1, startsAt: -1 }, name: 'list' },
      { key: { tenantId: 1, 'players.userId': 1 }, name: 'players' },
      { key: { status: 1, startsAt: 1 }, name: 'due_start' },
      { key: { status: 1, endsAt: 1 }, name: 'due_end' },
    ]);
    await db.collection('game_seasons').createIndexes([
      { key: { tenantId: 1, key: 1 }, name: 'key', unique: true },
      { key: { tenantId: 1, settledAt: -1 }, name: 'recent' },
    ]);
    // Season settlement looks for workspaces that played in a window.
    await db.collection('game_scores').createIndex({ at: 1, tenantId: 1 }, { name: 'at_tenant' });
  },
};
