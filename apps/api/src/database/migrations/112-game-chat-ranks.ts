import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str } from './001-initial.js';

/**
 * Game chat rooms, game rewards and company rankings (docs/games-hub.md): one chat room per
 * game per workspace (`game_room`), per-game leaderboards read by game and time, and
 * platform_settings gains `game-rewards` (versions of the reward rules, Console → Game rewards).
 */
export const gameChatRanksMigration: Migration = {
  id: '112-game-chat-ranks',
  async up(db) {
    await db.collection('conversations').createIndex(
      { tenantId: 1, gameId: 1 },
      {
        name: 'game_room',
        unique: true,
        partialFilterExpression: { gameId: { $type: 'string' } },
      },
    );
    await db
      .collection('game_scores')
      .createIndex({ tenantId: 1, game: 1, at: -1 }, { name: 'by_game' });
    await ensureCollection(db, 'platform_settings', {
      bsonType: 'object',
      required: ['_id', 'updatedAt'],
      properties: {
        _id: {
          enum: [
            'permissions',
            'activity',
            'content',
            'signup',
            'storage',
            'game-rewards',
            'safety',
          ],
        },
        content: { bsonType: ['object', 'null'] },
        storage: { bsonType: ['object', 'null'] },
        gameRewards: { bsonType: 'array', items: { bsonType: 'object' } },
        safety: { bsonType: ['object', 'null'] },
        version: { bsonType: ['int', 'long', 'double'] },
        workspaceSignup: { bsonType: 'bool' },
        updatedAt: date,
        updatedBy: nullable(str),
      },
    });
  },
};
