import type { Migration } from './runner.js';

/** Saved 2D full-body characters (docs/avatar-cover-studio.md → Characters). */
export const charactersMigration: Migration = {
  id: '215-characters',
  async up(db) {
    await db
      .collection('user_characters')
      .createIndex({ tenantId: 1, userId: 1, updatedAt: -1 }, { name: 'by_owner' });
  },
};
