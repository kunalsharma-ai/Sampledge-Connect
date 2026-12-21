import type { Migration } from './runner.js';

/** GIFs in chats (docs/gifs.md): each person's GIF library and the workspace's own GIFs. */
export const gifsMigration: Migration = {
  id: '130-gifs',
  async up(db) {
    await db
      .collection('gif_prefs')
      .createIndexes([{ key: { tenantId: 1, userId: 1 }, name: 'one_per_person', unique: true }]);
    await db.collection('gif_library').createIndexes([
      { key: { tenantId: 1, createdAt: -1 }, name: 'newest' },
      { key: { tenantId: 1, category: 1, createdAt: -1 }, name: 'by_category' },
    ]);
  },
};
