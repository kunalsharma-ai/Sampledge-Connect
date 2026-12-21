import type { Migration } from './runner.js';

/** Knowledge Hub (docs/knowledge-hub.md): items, their versions and per-person marks. */
export const knowledgeHubMigration: Migration = {
  id: '133-knowledge-hub',
  async up(db) {
    await db.collection('kh_items').createIndexes([
      { key: { tenantId: 1, ownerId: 1, kind: 1, updatedAt: -1 }, name: 'by_owner_kind' },
      { key: { tenantId: 1, ownerId: 1, notebookId: 1 }, name: 'by_notebook' },
      { key: { tenantId: 1, ownerId: 1, deleteBatch: 1 }, name: 'by_delete_batch' },
      // Recently deleted clean-up across workspaces.
      {
        key: { deletedAt: 1 },
        name: 'trash',
        partialFilterExpression: { deletedAt: { $type: 'date' } },
      },
    ]);
    await db
      .collection('kh_versions')
      .createIndexes([{ key: { tenantId: 1, itemId: 1, createdAt: -1 }, name: 'by_item' }]);
    await db.collection('kh_marks').createIndexes([
      { key: { tenantId: 1, userId: 1, itemId: 1 }, name: 'mark', unique: true },
      { key: { tenantId: 1, userId: 1, viewedAt: -1 }, name: 'viewed' },
    ]);
  },
};
