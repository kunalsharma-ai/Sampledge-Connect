import type { Migration } from './runner.js';
import { date, ensureCollection, str, tenantScoped } from './001-initial.js';

/**
 * Delete for me / for everyone, Undo, Recently Deleted and disappearing messages
 * (docs/messaging.md). Per-person chat deletes are fields on conversation_members and the
 * disappearing timer a field on conversations (no validator change needed).
 */
export const messageLifecycleMigration: Migration = {
  id: '074-message-lifecycle',
  async up(db) {
    await ensureCollection(
      db,
      'message_hides',
      tenantScoped(['userId', 'conversationId', 'messageId', 'hiddenAt', 'restoreUntil'], {
        userId: str,
        conversationId: str,
        messageId: str,
        hiddenAt: date,
        restoreUntil: date,
      }),
    );
    await db.collection('message_hides').createIndexes([
      { key: { tenantId: 1, userId: 1, messageId: 1 }, name: 'mine', unique: true },
      { key: { tenantId: 1, userId: 1, restoreUntil: -1 }, name: 'recently_deleted' },
    ]);
    await ensureCollection(
      db,
      'message_trash',
      tenantScoped(['messageId', 'conversationId', 'deletedBy', 'deletedAt', 'restoreUntil'], {
        messageId: str,
        conversationId: str,
        deletedBy: str,
        deletedAt: date,
        restoreUntil: date,
        original: { bsonType: 'object' },
      }),
    );
    await db.collection('message_trash').createIndexes([
      { key: { tenantId: 1, messageId: 1 }, name: 'by_message', unique: true },
      { key: { restoreUntil: 1 }, name: 'due' },
    ]);
    // The disappearing sweeper finds due messages across organizations.
    await db.collection('messages').createIndex(
      { 'metadata.expiresAt': 1 },
      {
        name: 'disappearing_due',
        partialFilterExpression: { 'metadata.expiresAt': { $type: 'string' } },
      },
    );
  },
};
