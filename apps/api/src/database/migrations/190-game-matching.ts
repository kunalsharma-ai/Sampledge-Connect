import type { Migration } from './runner.js';

/** Find an Opponent, rooms by code and match history (docs/multiplayer.md). */
export const gameMatchingMigration: Migration = {
  id: '190-game-matching',
  async up(db) {
    await db.collection('game_seekers').createIndexes([
      { key: { tenantId: 1, userId: 1 }, name: 'mine', unique: true },
      { key: { tenantId: 1, state: 1, game: 1, since: 1 }, name: 'waiting' },
      { key: { beatAt: 1 }, name: 'gone', expireAfterSeconds: 600 },
    ]);
    await db.collection('game_offers').createIndexes([
      { key: { status: 1, expiresAt: 1 }, name: 'due' },
      { key: { createdAt: 1 }, name: 'old', expireAfterSeconds: 86_400 },
    ]);
    await db.collection('game_meets').createIndexes([
      { key: { tenantId: 1, roomId: 1 }, name: 'room', unique: true },
      { key: { tenantId: 1, users: 1, at: -1 }, name: 'mine' },
      { key: { tenantId: 1, pair: 1, at: -1 }, name: 'pair' },
      { key: { at: 1 }, name: 'old', expireAfterSeconds: 180 * 86_400 },
    ]);
    await db.collection('game_rooms').createIndexes([
      {
        key: { tenantId: 1, 'match.code': 1 },
        name: 'code',
        unique: true,
        partialFilterExpression: { 'match.code': { $type: 'string' } },
      },
      {
        key: { tenantId: 1, 'match.listed': 1, status: 1, activityAt: -1 },
        name: 'arena',
        partialFilterExpression: { 'match.listed': true },
      },
      {
        key: { tenantId: 1, 'match.source': 1, status: 1, activityAt: -1 },
        name: 'matches',
        partialFilterExpression: { 'match.source': { $exists: true } },
      },
    ]);
  },
};
