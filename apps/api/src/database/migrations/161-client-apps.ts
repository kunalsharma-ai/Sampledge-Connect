import type { Migration } from './runner.js';

/** Clients' own apps (docs/client-apps.md): one row per connection of one client. */
export const clientAppsMigration: Migration = {
  id: '161-client-apps',
  async up(db) {
    await db.collection('client_apps').createIndexes([
      { key: { tenantId: 1, createdAt: 1 }, name: 'by_tenant' },
      { key: { keyHash: 1 }, name: 'by_key', unique: true, sparse: true },
      {
        key: { tenantId: 1, product: 1 },
        name: 'one_per_samp_app',
        unique: true,
        partialFilterExpression: { kind: 'samp' },
      },
    ]);
  },
};
