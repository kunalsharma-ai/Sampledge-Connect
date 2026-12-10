import type { Migration } from './runner.js';

/** Pictures people import as chat backgrounds (My themes), looked up by owner. */
export const chatThemeImagesMigration: Migration = {
  id: '070-chat-theme-images',
  async up(db) {
    await db
      .collection('chat_theme_images')
      .createIndexes([{ key: { tenantId: 1, userId: 1 }, name: 'by_user' }]);
  },
};
