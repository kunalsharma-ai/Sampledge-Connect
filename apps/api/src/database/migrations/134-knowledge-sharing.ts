import type { Migration } from './runner.js';

/** Knowledge Hub sharing, comments and saved templates (docs/knowledge-hub.md). */
export const knowledgeSharingMigration: Migration = {
  id: '134-knowledge-sharing',
  async up(db) {
    await db.collection('kh_items').createIndexes([
      {
        key: { tenantId: 1, 'shares.type': 1, 'shares.id': 1 },
        name: 'by_share',
        partialFilterExpression: { 'shares.0': { $exists: true } },
      },
      // What is in a shared notebook or page, whoever owns it.
      { key: { tenantId: 1, notebookId: 1 }, name: 'in_notebook' },
      { key: { tenantId: 1, parentId: 1 }, name: 'in_page' },
    ]);
    await db
      .collection('kh_comments')
      .createIndexes([{ key: { tenantId: 1, itemId: 1, createdAt: 1 }, name: 'by_item' }]);
    await db.collection('kh_templates').createIndexes([
      { key: { tenantId: 1, ownerId: 1, updatedAt: -1 }, name: 'by_owner' },
      { key: { tenantId: 1, audience: 1, updatedAt: -1 }, name: 'by_audience' },
    ]);
    await db
      .collection('kh_template_prefs')
      .createIndexes([{ key: { tenantId: 1, userId: 1 }, name: 'person', unique: true }]);
  },
};
