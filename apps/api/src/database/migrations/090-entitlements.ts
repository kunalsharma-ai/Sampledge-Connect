import type { Migration } from './runner.js';

/**
 * Feature catalogue, plan entitlements, add-ons and usage metering (docs/entitlements.md).
 * Plans keep living in billing_plans (new optional fields); the rest are new collections.
 * Usage counters expire on their own a while after their window ends.
 */
export const entitlementsMigration: Migration = {
  id: '090-entitlements',
  async up(db) {
    await db.collection('usage_counters').createIndexes([
      {
        key: { tenantId: 1, subject: 1, feature: 1, unit: 1, window: 1 },
        name: 'one_per_window',
        unique: true,
      },
      { key: { expiresAt: 1 }, name: 'ttl', expireAfterSeconds: 0 },
      { key: { feature: 1, window: 1 }, name: 'adoption' },
    ]);
    await db
      .collection('entitlement_overrides')
      .createIndexes([
        {
          key: { tenantId: 1, subject: 1, subjectId: 1, by: 1 },
          name: 'one_per_subject',
          unique: true,
        },
      ]);
    await db.collection('personal_plans').createIndexes([
      { key: { tenantId: 1, userId: 1 }, name: 'one_per_person', unique: true },
      { key: { planId: 1 }, name: 'by_plan' },
    ]);
    await db
      .collection('billing_addons')
      .createIndex({ audience: 1, active: 1 }, { name: 'catalog' });
    await db
      .collection('billing_plans')
      .createIndex({ audience: 1, isDefault: 1 }, { name: 'by_audience' });
  },
};
