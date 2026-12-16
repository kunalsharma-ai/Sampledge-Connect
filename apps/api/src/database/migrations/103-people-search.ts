import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';

/**
 * People search bar (docs/discovery.md → Search bar): each person's recent searches (words or
 * people opened), private and synced.
 */
export const peopleSearchMigration: Migration = {
  id: '103-people-search',
  async up(db) {
    await ensureCollection(
      db,
      'network_recent_searches',
      tenantScoped(['userId', 'key', 'at'], {
        userId: str,
        key: str,
        query: nullable(str),
        personId: nullable(str),
        clientActionId: nullable(str),
        at: date,
      }),
    );
    await db.collection('network_recent_searches').createIndexes([
      { key: { tenantId: 1, userId: 1, key: 1 }, name: 'one', unique: true },
      { key: { tenantId: 1, userId: 1, at: -1 }, name: 'mine' },
    ]);
  },
};
