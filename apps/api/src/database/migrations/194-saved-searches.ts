import { date, ensureCollection, str, tenantScoped } from './001-initial.js';
import type { Migration } from './runner.js';

/** Searches somebody saved in the Network (docs/discovery.md → Search). Private to them. */
export const savedSearchesMigration: Migration = {
  id: '194-saved-searches',
  async up(db) {
    await ensureCollection(
      db,
      'network_saved_searches',
      tenantScoped(['userId', 'kind', 'name', 'query', 'at'], {
        userId: str,
        kind: str,
        name: str,
        query: str,
        at: date,
      }),
    );
    await db.collection('network_saved_searches').createIndexes([
      { key: { tenantId: 1, userId: 1, kind: 1, query: 1 }, name: 'one', unique: true },
      { key: { tenantId: 1, userId: 1, at: -1 }, name: 'mine' },
    ]);
  },
};
