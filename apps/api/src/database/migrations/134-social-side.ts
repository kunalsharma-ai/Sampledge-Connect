import type { Migration } from './runner.js';

/**
 * Work and Social mode (docs/messaging.md): one live Social side per work group. `deletedAt` is
 * part of the key so a new one can start after the old one was deleted for everyone.
 */
export const socialSideMigration: Migration = {
  id: '134-social-side',
  async up(db) {
    await db.collection('conversations').createIndexes([
      {
        key: { tenantId: 1, 'socialOf.conversationId': 1, deletedAt: 1 },
        name: 'one_social_side',
        unique: true,
        partialFilterExpression: { 'socialOf.conversationId': { $type: 'string' } },
      },
    ]);
  },
};
