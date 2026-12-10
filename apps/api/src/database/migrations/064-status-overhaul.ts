import { NOTIFICATION_KINDS, STATUS_AUDIENCES, STATUS_KINDS } from '@sampledge/contracts';
import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';

const bool = { bsonType: 'bool' };

/**
 * Status overhaul: voice statuses, custom-group and "everyone except" audiences, likes and
 * emoji reactions (stored on the view), comments, custom groups ("Close friends") and status
 * notifications. The notification kinds come from the contracts list, so a later migration
 * that adds kinds of its own can't drop these (and vice versa).
 */
export const statusOverhaulMigration: Migration = {
  id: '064-status-overhaul',
  async up(db) {
    await ensureCollection(
      db,
      'network_statuses',
      tenantScoped(['authorId', 'clientStatusId', 'kind', 'audience', 'createdAt', 'expiresAt'], {
        authorId: str,
        clientStatusId: str,
        kind: { enum: [...STATUS_KINDS] },
        text: str,
        attachmentId: nullable(str),
        audience: { enum: [...STATUS_AUDIENCES] },
        userIds: { bsonType: 'array', items: str },
        listIds: { bsonType: 'array', items: str },
        exceptUserIds: { bsonType: 'array', items: str },
        allowReplies: bool,
        allowComments: bool,
        allowSharing: bool,
        createdAt: date,
        expiresAt: date,
      }),
    );

    await ensureCollection(
      db,
      'network_status_views',
      tenantScoped(['statusId', 'authorId', 'viewerId', 'viewedAt'], {
        statusId: str,
        authorId: str,
        viewerId: str,
        viewedAt: date,
        liked: bool,
        reaction: nullable({ bsonType: 'string', maxLength: 16 }),
      }),
    );
    await db
      .collection('network_status_views')
      .createIndexes([{ key: { tenantId: 1, statusId: 1, liked: 1 }, name: 'likes' }]);

    await ensureCollection(
      db,
      'network_status_comments',
      tenantScoped(
        ['statusId', 'authorId', 'userId', 'clientCommentId', 'text', 'createdAt', 'expiresAt'],
        {
          statusId: str,
          authorId: str,
          userId: str,
          clientCommentId: str,
          text: { bsonType: 'string', maxLength: 500 },
          createdAt: date,
          expiresAt: date,
        },
      ),
    );
    await db.collection('network_status_comments').createIndexes([
      { key: { tenantId: 1, userId: 1, clientCommentId: 1 }, name: 'idempotent', unique: true },
      { key: { tenantId: 1, statusId: 1, createdAt: 1 }, name: 'by_status' },
      { key: { expiresAt: 1 }, name: 'expire', expireAfterSeconds: 0 },
    ]);

    await ensureCollection(
      db,
      'network_status_lists',
      tenantScoped(['ownerId', 'clientListId', 'name', 'userIds', 'createdAt'], {
        ownerId: str,
        clientListId: str,
        name: { bsonType: 'string', maxLength: 40 },
        emoji: str,
        userIds: { bsonType: 'array', items: str },
        createdAt: date,
        updatedAt: date,
      }),
    );
    await db
      .collection('network_status_lists')
      .createIndexes([
        { key: { tenantId: 1, ownerId: 1, clientListId: 1 }, name: 'idempotent', unique: true },
      ]);

    await ensureCollection(
      db,
      'notifications',
      tenantScoped(['userId', 'kind', 'messageId', 'actorId', 'preview', 'createdAt'], {
        userId: str,
        kind: { enum: [...NOTIFICATION_KINDS] },
        conversationId: nullable(str),
        messageId: str,
        actorId: str,
        statusId: nullable(str),
        preview: { bsonType: 'string', maxLength: 200 },
        createdAt: date,
        readAt: nullable(date),
      }),
    );
    await db
      .collection('notifications')
      .createIndexes([{ key: { tenantId: 1, statusId: 1 }, name: 'by_status', sparse: true }]);
  },
};
