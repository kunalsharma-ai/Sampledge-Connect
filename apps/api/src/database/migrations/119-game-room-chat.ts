import type { Migration } from './runner.js';

/**
 * Chat inside a multiplayer game (docs/games-hub.md → Chat inside a game): one chat per room and
 * one per team, found by room id. Additive only.
 */
export const gameRoomChatMigration: Migration = {
  id: '119-game-room-chat',
  async up(db) {
    await db.collection('conversations').createIndex(
      { tenantId: 1, gameRoomId: 1, gameTeam: 1 },
      {
        name: 'game_room_chat',
        unique: true,
        partialFilterExpression: { gameRoomId: { $type: 'string' } },
      },
    );
  },
};
