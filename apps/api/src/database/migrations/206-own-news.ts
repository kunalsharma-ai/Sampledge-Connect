import type { Migration } from './runner.js';

/** News our own team writes in MADP (docs/learning-hub.md → News → From our team). */
export const ownNewsMigration: Migration = {
  id: '206-own-news',
  async up(db) {
    await db.collection('learn_own_news').createIndex({ state: 1, at: -1 }, { name: 'out' });
    await db.collection('learn_own_news_pics').createIndex({ createdAt: 1 }, { name: 'age' });
  },
};
