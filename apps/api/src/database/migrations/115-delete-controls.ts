import type { Migration } from './runner.js';
import { date, ensureCollection, str, tenantScoped } from './001-initial.js';

/**
 * Delete controls (docs/delete-controls.md): groups and channels deleted for everyone wait in
 * deleted_conversations until restored or erased. Additive only.
 */
export const deleteControlsMigration: Migration = {
  id: '115-delete-controls',
  async up(db) {
    await ensureCollection(
      db,
      'deleted_conversations',
      tenantScoped(['conversationId', 'deletedBy', 'deletedAt', 'purgeAfter'], {
        conversationId: str,
        deletedBy: str,
        deletedAt: date,
        purgeAfter: date,
        members: { bsonType: 'array' },
      }),
    );
    await db.collection('deleted_conversations').createIndexes([
      { key: { tenantId: 1, conversationId: 1 }, name: 'by_conversation', unique: true },
      { key: { tenantId: 1, deletedAt: -1 }, name: 'list' },
      // The hourly erase sweep looks across every workspace.
      { key: { purgeAfter: 1 }, name: 'purge_due' },
    ]);
  },
};
