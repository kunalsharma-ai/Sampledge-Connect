import type { Migration } from './runner.js';

/** Business → Catalogue and Orders (docs/shop.md). */
export const shopMigration: Migration = {
  id: '235-shop',
  async up(db) {
    await db.collection('shops').createIndexes([
      { key: { tenantId: 1 }, name: 'one_per_workspace', unique: true },
      { key: { slug: 1 }, name: 'by_address', unique: true },
    ]);
    await db
      .collection('shop_products')
      .createIndex({ tenantId: 1, state: 1, createdAt: -1 }, { name: 'list' });
    await db
      .collection('shop_coupons')
      .createIndex({ tenantId: 1, code: 1 }, { name: 'code', unique: true });
    await db.collection('shop_orders').createIndexes([
      { key: { tenantId: 1, number: -1 }, name: 'number', unique: true },
      { key: { tenantId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, status: 1, number: -1 }, name: 'by_status' },
      { key: { tenantId: 1, contactId: 1, number: -1 }, name: 'of_contact' },
      { key: { personId: 1, createdAt: -1 }, name: 'of_person' },
      // Open payment pages and unpaid orders (all workspaces).
      {
        key: { payCheckAt: 1 },
        name: 'ask_payment',
        partialFilterExpression: { payCheckAt: { $type: 'date' } },
      },
      {
        key: { cancelAt: 1 },
        name: 'unpaid_until',
        partialFilterExpression: { cancelAt: { $type: 'date' } },
      },
    ]);
  },
};
