import type { Migration } from './runner.js';

/** Knowledge Hub: articles, highlights, notes and lists (docs/learning-hub.md → Knowledge Hub). */
export const learningReadingMigration: Migration = {
  id: '177-learning-reading',
  async up(db) {
    await db.collection('learn_news_mine').createIndexes([
      { key: { owner: 1, news: 1 }, name: 'once', unique: true },
      { key: { owner: 1, updatedAt: -1 }, name: 'mine' },
      { key: { news: 1, saved: 1 }, name: 'kept' },
    ]);
    await db.collection('learn_notes').createIndexes([
      { key: { owner: 1, updatedAt: -1 }, name: 'mine' },
      { key: { owner: 1, kind: 1, item: 1, part: 1, from: 1 }, name: 'text' },
      { key: { owner: 1, book: 1 }, name: 'notebook' },
      { key: { kind: 1, item: 1 }, name: 'kept' },
    ]);
    await db
      .collection('learn_lists')
      .createIndexes([{ key: { owner: 1, kind: 1 }, name: 'mine' }]);
    await db.collection('learn_pictures').createIndexes([{ key: { usedAt: 1 }, name: 'used' }]);
  },
};
