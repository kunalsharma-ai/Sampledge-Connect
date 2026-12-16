import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';

const bytes = { bsonType: ['int', 'long', 'double'] };

/**
 * Storage quotas (docs/storage-quotas.md): each workspace's capacity, shares and retention,
 * people's own shares, and a running total of what each person stores. The totals start from
 * the files already uploaded. platform_settings gains `storage` (console defaults).
 */
export const storageQuotasMigration: Migration = {
  id: '101-storage-quotas',
  async up(db) {
    await ensureCollection(
      db,
      'storage_policies',
      tenantScoped(['memberDefaultBytes', 'retention', 'updatedAt'], {
        capacityBytes: nullable(bytes),
        memberDefaultBytes: nullable(bytes),
        retention: {
          bsonType: 'object',
          required: ['enabled', 'days'],
          properties: {
            enabled: { bsonType: 'bool' },
            days: { bsonType: ['int', 'long', 'double'] },
            kinds: { bsonType: 'array', items: str },
          },
        },
        updatedAt: date,
        updatedBy: nullable(str),
      }),
    );
    await db.collection('storage_policies').createIndex({ tenantId: 1 }, { unique: true });
    await ensureCollection(
      db,
      'storage_allocations',
      tenantScoped(['userId', 'bytes', 'updatedAt'], {
        userId: str,
        bytes,
        updatedAt: date,
        updatedBy: nullable(str),
      }),
    );
    await db
      .collection('storage_allocations')
      .createIndex({ tenantId: 1, userId: 1 }, { unique: true });
    await ensureCollection(
      db,
      'storage_usage',
      tenantScoped(['userId', 'bytes', 'files', 'updatedAt'], {
        userId: str,
        bytes,
        files: bytes,
        updatedAt: date,
      }),
    );
    await db.collection('storage_usage').createIndex({ tenantId: 1, userId: 1 }, { unique: true });
    await db
      .collection('attachments')
      .createIndexes([
        { key: { tenantId: 1, uploaderId: 1, status: 1, deletedAt: 1 } },
        { key: { tenantId: 1, status: 1, createdAt: 1 } },
        { key: { storageKey: 1 } },
      ]);
    await ensureCollection(db, 'platform_settings', {
      bsonType: 'object',
      required: ['_id', 'updatedAt'],
      properties: {
        _id: { enum: ['permissions', 'activity', 'content', 'signup', 'storage'] },
        content: { bsonType: ['object', 'null'] },
        storage: { bsonType: ['object', 'null'] },
        workspaceSignup: { bsonType: 'bool' },
        updatedAt: date,
        updatedBy: nullable(str),
      },
    });
    // Start every person's total from what they already store.
    const totals = db.collection('attachments').aggregate<{
      _id: { tenantId: string; userId: string };
      bytes: number;
      files: number;
    }>([
      {
        $match: {
          status: 'ready',
          deletedAt: null,
          $or: [{ copyOf: null }, { copyOf: { $exists: false } }],
        },
      },
      {
        $group: {
          _id: { tenantId: '$tenantId', userId: '$uploaderId' },
          bytes: { $sum: '$sizeBytes' },
          files: { $sum: 1 },
        },
      },
    ]);
    const now = new Date();
    for await (const t of totals) {
      await db.collection('storage_usage').updateOne(
        { tenantId: t._id.tenantId, userId: t._id.userId },
        {
          $set: { bytes: t.bytes, files: t.files, updatedAt: now },
          $setOnInsert: { _id: `${t._id.tenantId}:${t._id.userId}` as never },
        },
        { upsert: true },
      );
    }
  },
};
