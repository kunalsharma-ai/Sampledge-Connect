import { PARTY_KEEP_DAYS } from '@sampledge/contracts';
import type { Migration } from './runner.js';

/** Gaming Parties (docs/multiplayer.md → Gaming Party): nobody is in two at a time. */
export const gamePartiesMigration: Migration = {
  id: '205-game-parties',
  async up(db) {
    await db.collection('game_parties').createIndexes([
      { key: { tenantId: 1, members: 1 }, name: 'member', unique: true },
      { key: { tenantId: 1, code: 1 }, name: 'code', unique: true },
      { key: { tenantId: 1, 'invited.userId': 1 }, name: 'invited' },
      { key: { updatedAt: 1 }, name: 'old', expireAfterSeconds: PARTY_KEEP_DAYS * 86_400 },
    ]);
  },
};
