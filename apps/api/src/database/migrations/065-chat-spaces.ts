import type { Migration } from './runner.js';
import { date, ensureCollection, int, nullable, str, tenantScoped } from './001-initial.js';

/**
 * Archived Chats and My Personal Space (docs/chat-spaces.md): conversations gain the 'personal'
 * kind, notifications gain 'reminder', and "Remind me" reminders get their own collection.
 * The per-person archive is a field on conversation_members (no validator change needed).
 */
export const chatSpacesMigration: Migration = {
  id: '065-chat-spaces',
  async up(db) {
    await ensureCollection(
      db,
      'conversations',
      tenantScoped(['workspaceId', 'kind', 'createdBy', 'createdAt', 'lastChangeSequence'], {
        workspaceId: str,
        kind: { enum: ['dm', 'group', 'channel_public', 'channel_private', 'personal'] },
        name: nullable({ bsonType: 'string', maxLength: 80 }),
        topic: nullable({ bsonType: 'string', maxLength: 250 }),
        dmKey: str,
        createdBy: str,
        createdAt: date,
        archivedAt: nullable(date),
        lastChangeSequence: { ...int, minimum: 0 },
        lastMessageAt: nullable(date),
      }),
    );
    await ensureCollection(
      db,
      'notifications',
      tenantScoped(
        ['userId', 'kind', 'conversationId', 'messageId', 'actorId', 'preview', 'createdAt'],
        {
          userId: str,
          kind: { enum: ['mention', 'reply', 'alert', 'task', 'approval', 'reminder'] },
          conversationId: str,
          messageId: str,
          actorId: str,
          preview: { bsonType: 'string', maxLength: 200 },
          createdAt: date,
          readAt: nullable(date),
        },
      ),
    );
    await ensureCollection(
      db,
      'reminders',
      tenantScoped(
        [
          'userId',
          'clientReminderId',
          'messageId',
          'conversationId',
          'remindAt',
          'status',
          'createdAt',
          'updatedAt',
        ],
        {
          userId: str,
          clientReminderId: str,
          messageId: str,
          conversationId: str,
          remindAt: date,
          note: nullable({ bsonType: 'string', maxLength: 200 }),
          preview: str,
          status: { enum: ['scheduled', 'firing', 'fired', 'cancelled'] },
          claimedAt: nullable(date),
          firedAt: nullable(date),
          cardMessageId: nullable(str),
          createdAt: date,
          updatedAt: date,
        },
      ),
    );
    await db.collection('reminders').createIndexes([
      { key: { status: 1, remindAt: 1 }, name: 'due' },
      { key: { tenantId: 1, userId: 1, status: 1, remindAt: 1 }, name: 'mine' },
      { key: { tenantId: 1, userId: 1, clientReminderId: 1 }, name: 'client_id', unique: true },
      { key: { tenantId: 1, messageId: 1 }, name: 'by_message' },
    ]);
    // Archived Chats lists and the "restore on new message" lookup.
    await db
      .collection('conversation_members')
      .createIndex(
        { tenantId: 1, conversationId: 1, archivedAt: 1 },
        { name: 'archived', partialFilterExpression: { archivedAt: { $type: 'date' } } },
      );
  },
};
