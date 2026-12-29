import type { Migration } from './runner.js';

/** Public statuses are found by audience, newest first (docs/network.md → Public statuses). */
export const publicStatusesMigration: Migration = {
  id: '189-public-statuses',
  async up(db) {
    await db
      .collection('network_statuses')
      .createIndex(
        { tenantId: 1, createdAt: -1 },
        { name: 'public', partialFilterExpression: { audience: 'public' } },
      );
  },
};
