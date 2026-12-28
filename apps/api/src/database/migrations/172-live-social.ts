import type { Migration } from './runner.js';

/** Pictures in live comments (docs/vibelive.md → Comments). */
export const liveSocialMigration: Migration = {
  id: '172-live-social',
  async up(db) {
    await db.collection('live_pictures').createIndexes([
      { key: { liveId: 1 }, name: 'by_live' },
      { key: { userId: 1 }, name: 'by_person' },
    ]);
  },
};
