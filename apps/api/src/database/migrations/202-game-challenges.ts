import type { Migration } from './runner.js';

/** Challenges to players from the online list (docs/multiplayer.md → Challenges). */
export const gameChallengesMigration: Migration = {
  id: '202-game-challenges',
  async up(db) {
    await db.collection('game_challenges').createIndexes([
      { key: { tenantId: 1, users: 1, createdAt: -1 }, name: 'mine' },
      { key: { status: 1, expiresAt: 1 }, name: 'due' },
      { key: { createdAt: 1 }, name: 'old', expireAfterSeconds: 86_400 },
    ]);
  },
};
