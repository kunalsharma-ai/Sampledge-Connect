import type { Migration } from './runner.js';

/** Older photos and covers kept for their owner (docs/avatar-cover-studio.md → Wardrobe). */
export const wardrobeMigration: Migration = {
  id: '214-wardrobe',
  async up(db) {
    await db
      .collection('user_avatars')
      .createIndex(
        { tenantId: 1, userId: 1, 'kept.kind': 1, 'kept.at': -1 },
        { name: 'wardrobe', partialFilterExpression: { 'kept.at': { $exists: true } } },
      );
  },
};
