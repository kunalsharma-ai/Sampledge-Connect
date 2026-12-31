import type { Migration } from './runner.js';

const DAY = 86_400;

/** Business → Integrations (docs/business-integrations.md). */
export const businessIntegrationsMigration: Migration = {
  id: '239-business-integrations',
  async up(db) {
    await db.collection('business_api_keys').createIndexes([
      { key: { hash: 1 }, name: 'by_hash', unique: true },
      { key: { tenantId: 1, createdAt: 1 }, name: 'list' },
    ]);
    await db.collection('business_hooks').createIndex({ tenantId: 1 }, { name: 'list' });
    await db.collection('business_hook_deliveries').createIndexes([
      { key: { tenantId: 1, hookId: 1, at: -1 }, name: 'history' },
      {
        key: { nextAt: 1 },
        name: 'to_send',
        partialFilterExpression: { nextAt: { $gt: new Date(0) } },
      },
      // They hold what happened to customers: gone after a month.
      { key: { at: 1 }, name: 'gone', expireAfterSeconds: 30 * DAY },
    ]);
    await db.collection('business_forms').createIndexes([
      { key: { key: 1 }, name: 'by_address', unique: true },
      { key: { tenantId: 1, createdAt: 1 }, name: 'list' },
    ]);
    await db.collection('business_form_answers').createIndexes([
      { key: { tenantId: 1, formId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, at: -1 }, name: 'list' },
    ]);
    await db.collection('business_pages').createIndexes([
      { key: { tenantId: 1 }, name: 'one_per_workspace', unique: true },
      { key: { slug: 1 }, name: 'by_address', unique: true },
    ]);
    // Pages of the API follow what changed.
    for (const c of ['crm_contacts', 'crm_deals'])
      await db
        .collection(c)
        .createIndex({ tenantId: 1, updatedAt: 1, _id: 1 }, { name: 'changes' });
  },
};
