import type { Migration } from './runner.js';

/** Feature Management (docs/feature-control.md): who changed which feature, where and when. */
export const featureControlMigration: Migration = {
  id: '140-feature-control',
  async up(db) {
    await db
      .collection('feature_changes')
      .createIndexes([{ key: { feature: 1, at: -1 }, name: 'by_feature' }]);
    await db
      .collection('section_layout')
      .createIndexes([{ key: { tenantId: 1 }, name: 'by_tenant' }]);
  },
};
