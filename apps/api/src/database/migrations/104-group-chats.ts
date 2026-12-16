import type { Migration } from './runner.js';
import { date, ensureCollection, str, tenantScoped } from './001-initial.js';

/**
 * Group chats (docs/groups.md): read/delivered times for "Seen by" (receipt_marks, kept 400
 * days), and the unique group invite codes. Icons, settings and invites are new optional
 * fields on conversations, which need no backfill.
 */
export const groupChatsMigration: Migration = {
  id: '104-group-chats',
  async up(db) {
    await ensureCollection(
      db,
      'receipt_marks',
      tenantScoped(['conversationId', 'userId', 'kind', 'upTo', 'at'], {
        conversationId: str,
        userId: str,
        kind: { enum: ['delivered', 'read'] },
        upTo: { bsonType: ['int', 'long', 'double'] },
        at: date,
      }),
    );
    await db.collection('receipt_marks').createIndexes([
      { key: { tenantId: 1, conversationId: 1, upTo: 1 }, name: 'by_message' },
      { key: { at: 1 }, name: 'expire', expireAfterSeconds: 400 * 24 * 3600 },
    ]);
    await db.collection('conversations').createIndex(
      { tenantId: 1, 'invite.code': 1 },
      {
        name: 'invite_code',
        unique: true,
        partialFilterExpression: { 'invite.code': { $type: 'string' } },
      },
    );
  },
};
