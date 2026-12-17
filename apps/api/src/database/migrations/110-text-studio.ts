import type { Migration } from './runner.js';

/** Text & Status Studio (docs/text-studio.md): drafts/templates per person and their prefs. */
export const textStudioMigration: Migration = {
  id: '110-text-studio',
  async up(db) {
    await db
      .collection('studio_designs')
      .createIndexes([
        { key: { tenantId: 1, userId: 1, kind: 1, updatedAt: -1 }, name: 'by_owner' },
      ]);
    await db
      .collection('studio_prefs')
      .createIndexes([{ key: { tenantId: 1, userId: 1 }, name: 'owner', unique: true }]);
  },
};
