import type { Migration } from './runner.js';
import { date, ensureCollection, int, nullable, str, tenantScoped } from './001-initial.js';

/**
 * Birthdays and achievements (docs/celebrations.md): reminders (one per person, birthday,
 * year and kind), the wishes wall, reports on wishes, and achievements. Also lets new
 * notification kinds in: `kind` is any string from now on (the contract's enum checks it).
 */
export const celebrationsMigration: Migration = {
  id: '072-celebrations',
  async up(db) {
    await ensureCollection(
      db,
      'notifications',
      tenantScoped(['userId', 'kind', 'messageId', 'actorId', 'preview', 'createdAt'], {
        userId: str,
        kind: { bsonType: 'string', maxLength: 40 },
        conversationId: nullable(str),
        messageId: str,
        actorId: str,
        preview: { bsonType: 'string', maxLength: 200 },
        createdAt: date,
        readAt: nullable(date),
      }),
    );

    await ensureCollection(
      db,
      'birthday_notices',
      tenantScoped(['recipientId', 'birthdayUserId', 'year', 'kind', 'createdAt'], {
        recipientId: str,
        birthdayUserId: str,
        year: int,
        kind: { bsonType: 'string', maxLength: 40 },
        remindAt: nullable(date),
        sentAt: nullable(date),
        createdAt: date,
      }),
    );
    await db.collection('birthday_notices').createIndexes([
      {
        key: { tenantId: 1, recipientId: 1, birthdayUserId: 1, year: 1, kind: 1 },
        name: 'one_per_kind',
        unique: true,
      },
      // "Remind me later" rows that are due.
      { key: { sentAt: 1, remindAt: 1 }, name: 'due' },
    ]);

    await ensureCollection(
      db,
      'birthday_wishes',
      tenantScoped(['userId', 'year', 'authorId', 'clientId', 'kind', 'text', 'createdAt'], {
        userId: str,
        year: int,
        authorId: str,
        clientId: str,
        kind: { enum: ['message', 'card', 'celebration', 'video'] },
        text: { bsonType: 'string', maxLength: 1000 },
        private: { bsonType: 'bool' },
        hidden: { bsonType: 'bool' },
        removedAt: nullable(date),
        createdAt: date,
      }),
    );
    await db.collection('birthday_wishes').createIndexes([
      { key: { tenantId: 1, userId: 1, year: 1, _id: -1 }, name: 'wall' },
      { key: { tenantId: 1, authorId: 1, _id: -1 }, name: 'sent' },
      { key: { tenantId: 1, authorId: 1, clientId: 1 }, name: 'idempotent', unique: true },
    ]);

    await ensureCollection(
      db,
      'wish_reports',
      tenantScoped(['wishId', 'reporterId', 'reason', 'status', 'createdAt'], {
        wishId: str,
        reporterId: str,
        reason: str,
        details: { bsonType: 'string', maxLength: 500 },
        status: { enum: ['open', 'removed', 'dismissed'] },
        createdAt: date,
      }),
    );
    await db.collection('wish_reports').createIndexes([
      { key: { tenantId: 1, status: 1, _id: -1 }, name: 'queue' },
      { key: { tenantId: 1, wishId: 1, reporterId: 1 }, name: 'one_per_reporter', unique: true },
    ]);

    await ensureCollection(
      db,
      'achievements',
      tenantScoped(['userId', 'kind', 'title', 'date', 'category', 'visibility', 'createdAt'], {
        userId: str,
        kind: { enum: ['user', 'milestone', 'birthday'] },
        ruleId: nullable(str),
        clientId: nullable(str),
        title: { bsonType: 'string', maxLength: 120 },
        description: { bsonType: 'string', maxLength: 1000 },
        date: { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
        category: { bsonType: 'string', maxLength: 60 },
        imageUrl: nullable(str),
        visibility: { enum: ['public', 'connections', 'private'] },
        createdAt: date,
        updatedAt: date,
      }),
    );
    await db.collection('achievements').createIndexes([
      { key: { tenantId: 1, userId: 1, date: -1 }, name: 'timeline' },
      {
        key: { tenantId: 1, userId: 1, ruleId: 1 },
        name: 'one_per_rule',
        unique: true,
        partialFilterExpression: { ruleId: { $type: 'string' } },
      },
      {
        key: { tenantId: 1, userId: 1, clientId: 1 },
        name: 'idempotent',
        unique: true,
        partialFilterExpression: { clientId: { $type: 'string' } },
      },
    ]);

    // Finding birthdays by day and month (the reminder sweep looks across organizations).
    await db
      .collection('users')
      .createIndex(
        { 'birthday.month': 1, 'birthday.day': 1 },
        { name: 'by_birthday', partialFilterExpression: { 'birthday.month': { $exists: true } } },
      );
  },
};
