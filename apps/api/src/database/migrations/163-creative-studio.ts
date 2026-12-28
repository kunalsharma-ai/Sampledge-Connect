import type { Migration } from './runner.js';

/** Creative Studio (docs/creative-studio.md): what each person made and kept. */
export const creativeStudioMigration: Migration = {
  id: '163-creative-studio',
  async up(db) {
    await db
      .collection('creative_items')
      .createIndexes([{ key: { tenantId: 1, userId: 1, updatedAt: -1 }, name: 'mine_newest' }]);
  },
};
