import { LEARN_COLLECTIONS } from '@sampledge/contracts';
import type { Migration } from './runner.js';

/** Digital library: pages and covers, the admins' log, languages and forms (docs/learning-hub.md). */
export const digitalLibraryMigration: Migration = {
  id: '178-digital-library',
  async up(db) {
    await db.collection('learn_books').createIndexes([
      { key: { state: 1, lang: 1, featured: -1, rank: 1 }, name: 'lang' },
      { key: { state: 1, age: 1, rank: 1 }, name: 'age' },
      { key: { createdAt: -1 }, name: 'added' },
      { key: { state: 1, publishAt: 1 }, name: 'due' },
      { key: { hash: 1 }, name: 'file', sparse: true },
    ]);
    await db
      .collection('learn_book_pics')
      .createIndexes([{ key: { book: 1, set: 1, n: 1 }, name: 'book' }]);
    await db.collection('learn_library_log').createIndexes([
      { key: { at: -1 }, name: 'at' },
      { key: { book: 1, at: -1 }, name: 'book' },
    ]);
    // Collections an admin saved before stay as they are; the rows of the new home page join them.
    await db.collection<{ _id: string }>('learn_settings').updateOne(
      { _id: 'knowledge', 'policy.collections': { $type: 'array' }, 'policy.collections.home': { $ne: true } },
      { $push: { 'policy.collections': { $each: LEARN_COLLECTIONS.filter((c) => c.home), $position: 0 } } } as never,
    ); // prettier-ignore
  },
};
