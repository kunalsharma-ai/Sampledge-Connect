import type { Db } from 'mongodb';
import { APPROVAL_CATEGORIES, APPROVAL_STATUSES, TASK_STATUSES } from '@sampledge/contracts';
import { ensureCollection, tenantScoped } from './001-initial.js';
import type { Migration } from './runner.js';

/** Widens one field of a collection's $jsonSchema validator, keeping everything else. */
async function widen(db: Db, collection: string, fields: Record<string, object>) {
  const info = await db.listCollections({ name: collection }).next();
  const validator = (info as { options?: { validator?: Record<string, unknown> } } | null)?.options
    ?.validator;
  const schema = validator?.$jsonSchema as { properties?: Record<string, unknown> } | undefined;
  if (!schema?.properties) return;
  Object.assign(schema.properties, fields);
  await db.command({ collMod: collection, validator });
}

/**
 * Tasks & Approvals hub (docs/work.md): the "review" task status, changes-requested approvals
 * and new categories, boards, comments, activity and approval templates, and the indexes for
 * the new lists (boards, watching, waiting on me, due reminders).
 */
export const workHubMigration: Migration = {
  id: '096-work-hub',
  async up(db) {
    await widen(db, 'tasks', { status: { enum: [...TASK_STATUSES] } });
    await widen(db, 'approvals', {
      status: { enum: [...APPROVAL_STATUSES] },
      category: { enum: [...APPROVAL_CATEGORIES] },
    });
    await db.collection('tasks').createIndexes([
      { key: { tenantId: 1, boardId: 1, stackId: 1, position: 1 }, name: 'by_board' },
      { key: { tenantId: 1, watcherIds: 1 }, name: 'watching' },
      { key: { tenantId: 1, status: 1, dueAt: 1 }, name: 'due' },
    ]);
    await db.collection('approvals').createIndexes([
      { key: { tenantId: 1, waitingOn: 1, status: 1 }, name: 'waiting_on' },
      { key: { tenantId: 1, watcherIds: 1 }, name: 'watching' },
      { key: { tenantId: 1, 'decisions.userId': 1 }, name: 'decided_by' },
    ]);

    await ensureCollection(
      db,
      'work_boards',
      tenantScoped(['name', 'createdBy', 'members', 'memberIds', 'stacks', 'createdAt'], {
        name: { bsonType: 'string', maxLength: 60 },
        memberIds: { bsonType: 'array', maxItems: 500 },
        stacks: { bsonType: 'array', minItems: 1, maxItems: 20 },
      }),
    );
    await db.collection('work_boards').createIndexes([
      { key: { tenantId: 1, memberIds: 1 }, name: 'by_member' },
      {
        key: { tenantId: 1, requestKey: 1 },
        name: 'idempotency',
        unique: true,
        partialFilterExpression: { requestKey: { $type: 'string' } },
      },
    ]);

    await ensureCollection(
      db,
      'work_comments',
      tenantScoped(['targetKind', 'targetId', 'authorId', 'text', 'createdAt'], {
        targetKind: { enum: ['task', 'approval'] },
        text: { bsonType: 'string', maxLength: 4000 },
      }),
    );
    await db.collection('work_comments').createIndexes([
      { key: { tenantId: 1, targetKind: 1, targetId: 1, createdAt: 1 }, name: 'by_target' },
      {
        key: { tenantId: 1, requestKey: 1 },
        name: 'idempotency',
        unique: true,
        partialFilterExpression: { requestKey: { $type: 'string' } },
      },
    ]);

    await ensureCollection(
      db,
      'work_activity',
      tenantScoped(['targetKind', 'targetId', 'actorId', 'action', 'at'], {
        targetKind: { enum: ['task', 'approval'] },
      }),
    );
    await db.collection('work_activity').createIndexes([
      { key: { tenantId: 1, targetKind: 1, targetId: 1, at: 1 }, name: 'by_target' },
      { key: { tenantId: 1, action: 1, at: 1 }, name: 'by_action' },
    ]);

    await ensureCollection(
      db,
      'approval_templates',
      tenantScoped(['name', 'stages', 'createdBy', 'createdAt'], {
        name: { bsonType: 'string', maxLength: 60 },
      }),
    );
    await db
      .collection('approval_templates')
      .createIndexes([{ key: { tenantId: 1, createdBy: 1 }, name: 'by_creator' }]);
  },
};
