import type { Migration } from './runner.js';

/** Iconverse Studio (docs/iconverse.md): saved icon collections and uploaded icons. */
export const iconverseMigration: Migration = {
  id: '156-iconverse',
  async up(db) {
    for (const name of ['icon_collections', 'icon_uploads'])
      await db.collection(name).createIndexes([
        { key: { tenantId: 1, userId: 1, updatedAt: -1 }, name: 'by_owner' },
        { key: { tenantId: 1, shared: 1, updatedAt: -1 }, name: 'shared' },
      ]);
  },
};
