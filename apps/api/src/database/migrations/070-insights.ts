import { ObjectId, type AnyBulkWriteOperation, type Db, type Document } from 'mongodb';
import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';
import { ensureNetworkTenant } from './033-network.js';

/**
 * Analytics & Insights (docs/insights.md): the event history behind everyone's insights, and
 * a backfill from what the Network already recorded (follows, connections, connection
 * requests, statuses and status views), so insights start with real history, not zero.
 */
export const insightsMigration: Migration = {
  id: '070-insights',
  async up(db) {
    await ensureCollection(
      db,
      'insight_events',
      tenantScoped(['ownerId', 'kind', 'subjectType', 'subjectId', 'value', 'at', 'key'], {
        ownerId: str,
        kind: str,
        subjectType: { enum: ['profile', 'status', 'post'] },
        subjectId: str,
        actorId: nullable(str),
        value: { bsonType: ['int', 'long', 'double'] },
        at: date,
        key: str,
        source: { enum: ['live', 'client', 'backfill'] },
      }),
    );
    await db.collection('insight_events').createIndexes([
      { key: { tenantId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, ownerId: 1, at: 1 }, name: 'by_owner' },
      { key: { tenantId: 1, ownerId: 1, subjectId: 1, at: 1 }, name: 'by_subject' },
    ]);

    await ensureCollection(
      db,
      'insight_subjects',
      tenantScoped(['subjectType', 'subjectId', 'ownerId', 'createdAt'], {
        subjectType: { enum: ['status', 'post'] },
        subjectId: str,
        ownerId: str,
        format: str,
        text: str,
        createdAt: date,
        deletedAt: nullable(date),
      }),
    );
    await db.collection('insight_subjects').createIndexes([
      { key: { tenantId: 1, subjectType: 1, subjectId: 1 }, name: 'one', unique: true },
      { key: { tenantId: 1, ownerId: 1, createdAt: -1 }, name: 'by_owner' },
    ]);

    await backfillInsights(db);
  },
};

/** Idempotent: every backfilled event has a deterministic key. */
export async function backfillInsights(db: Db): Promise<number> {
  const { tenantId } = await ensureNetworkTenant(db);
  const events = db.collection('insight_events');
  let ops: AnyBulkWriteOperation<Document>[] = [];
  let written = 0;
  const flush = async () => {
    if (!ops.length) return;
    const r = await events.bulkWrite(ops, { ordered: false });
    written += r.upsertedCount;
    ops = [];
  };
  const add = async (e: {
    ownerId: string;
    kind: string;
    subjectType: string;
    subjectId: string;
    actorId: string | null;
    at: Date;
    key: string;
  }) => {
    ops.push({
      updateOne: {
        filter: { tenantId, key: e.key },
        update: {
          $setOnInsert: {
            _id: new ObjectId().toHexString(),
            tenantId,
            value: 1,
            meta: null,
            source: 'backfill',
            ...e,
          },
        },
        upsert: true,
      },
    });
    if (ops.length >= 1000) await flush();
  };

  for await (const f of db.collection('network_follows').find({ tenantId, targetType: 'user' })) {
    await add({
      ownerId: f.targetId,
      kind: 'follower.gained',
      subjectType: 'profile',
      subjectId: f.targetId,
      actorId: f.followerId,
      at: f.createdAt,
      key: `fol+:${f.followerId}:${f.targetId}:${(f.createdAt as Date).getTime()}`,
    });
  }
  for await (const c of db.collection('network_connections').find({ tenantId })) {
    await add({
      ownerId: c.userId,
      kind: 'connection.gained',
      subjectType: 'profile',
      subjectId: c.userId,
      actorId: c.otherUserId,
      at: c.connectedAt,
      key: `con+:${c.userId}:${c.otherUserId}:${(c.connectedAt as Date).getTime()}`,
    });
  }
  for await (const r of db.collection('network_requests').find({ tenantId })) {
    await add({
      ownerId: r.toUserId,
      kind: 'connection.request_received',
      subjectType: 'profile',
      subjectId: r.toUserId,
      actorId: r.fromUserId,
      at: r.createdAt,
      key: `req:${r._id}`,
    });
  }
  const subjects = db.collection('insight_subjects');
  for await (const s of db.collection('network_statuses').find({ tenantId })) {
    await subjects.updateOne(
      { tenantId, subjectType: 'status', subjectId: String(s._id) },
      {
        $setOnInsert: {
          _id: new ObjectId().toHexString(),
          tenantId,
          subjectType: 'status',
          subjectId: String(s._id),
          ownerId: s.authorId,
          format: s.kind,
          text: String(s.text ?? '').slice(0, 140),
          createdAt: s.createdAt,
          deletedAt: null,
        },
      },
      { upsert: true },
    );
    await add({
      ownerId: s.authorId,
      kind: 'status.published',
      subjectType: 'status',
      subjectId: String(s._id),
      actorId: s.authorId,
      at: s.createdAt,
      key: `spub:${s._id}`,
    });
  }
  for await (const v of db.collection('network_status_views').find({ tenantId })) {
    await add({
      ownerId: v.authorId,
      kind: 'status.view',
      subjectType: 'status',
      subjectId: v.statusId,
      actorId: v.viewerId,
      at: v.viewedAt,
      key: `sview:${v.statusId}:${v.viewerId}:first`,
    });
  }
  await flush();
  return written;
}
