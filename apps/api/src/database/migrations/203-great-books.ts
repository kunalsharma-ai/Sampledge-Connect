import { LEARN_GREAT_BOOKS } from '@sampledge/contracts';
import type { Migration } from './runner.js';

/**
 * "Bharat ke Mahan Granth" (docs/learning-hub.md → Great books of India): a new shelf on the home page
 * of the library. Only for an app whose admins have saved the shelves before; anywhere else it comes
 * with the standard ones. The books themselves arrive with the second edition of library.json.gz.
 */
export const greatBooksMigration: Migration = {
  id: '203-great-books',
  async up(db) {
    await db.collection<{ _id: string }>('learn_settings').updateOne(
      {
        _id: 'knowledge',
        'policy.collections': { $type: 'array' },
        'policy.collections.id': { $ne: LEARN_GREAT_BOOKS.id },
        // The console allows 40 shelves.
        'policy.collections.39': { $exists: false },
      },
      { $push: { 'policy.collections': { $each: [LEARN_GREAT_BOOKS], $position: 0 } } } as never,
    );
  },
};
