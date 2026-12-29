import type { Migration } from './runner.js';

/** Daily Global News and the Free E-Book Library (docs/learning-hub.md → News, Books). */
export const learningLibraryMigration: Migration = {
  id: '176-learning-library',
  async up(db) {
    await db.collection('learn_news').createIndexes([
      { key: { same: 1 }, name: 'once', unique: true },
      { key: { lang: 1, at: -1 }, name: 'latest' },
      { key: { cats: 1, at: -1 }, name: 'category' },
      { key: { at: -1 }, name: 'at' },
    ]);
    await db.collection('learn_books').createIndexes([
      { key: { state: 1, featured: -1, rank: 1 }, name: 'best' },
      { key: { state: 1, genres: 1, rank: 1 }, name: 'genre' },
      { key: { state: 1, addedAt: -1 }, name: 'fresh' },
      { key: { state: 1, readers: -1 }, name: 'read' },
    ]);
    await db
      .collection('learn_book_parts')
      .createIndexes([{ key: { book: 1, n: 1 }, name: 'book', unique: true }]);
    await db.collection('learn_reading').createIndexes([
      { key: { owner: 1, book: 1 }, name: 'once', unique: true },
      { key: { owner: 1, updatedAt: -1 }, name: 'mine' },
      { key: { book: 1 }, name: 'book' },
    ]);
  },
};
