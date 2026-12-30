import type { Migration } from './runner.js';

/** Battle Rooms that wait for players (docs/multiplayer.md → Battle Rooms). */
export const gameBattlesMigration: Migration = {
  id: '203-game-battles',
  async up(db) {
    await db.collection('game_rooms').createIndexes([
      {
        key: { tenantId: 1, status: 1, mode: 1, max: 1, createdAt: 1 },
        name: 'battles',
        partialFilterExpression: { 'battle.fill': true },
      },
    ]);
  },
};
