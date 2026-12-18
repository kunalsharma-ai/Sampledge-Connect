import type { Migration } from './runner.js';

/** Brain Arena content packs (docs/brain-arena.md → Content packs). */
export const brainPacksMigration: Migration = {
  id: '127-brain-packs',
  async up(db) {
    await db
      .collection('brain_packs')
      .createIndex({ tenantId: 1, status: 1, publishedAt: -1 }, { name: 'list' });
  },
};
