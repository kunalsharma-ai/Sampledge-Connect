import type { Db } from 'mongodb';
import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';

/** Raises the meetings validator's reminder limit from 3 to 5 (24 h, 12 h, 1 h, 30 min, 15 min). */
async function allowFiveReminders(db: Db) {
  const info = await db.listCollections({ name: 'meetings' }).next();
  const schema = (info as { options?: { validator?: { $jsonSchema?: Record<string, unknown> } } })
    ?.options?.validator?.$jsonSchema as
    | { properties?: Record<string, { maxItems?: number }> }
    | undefined;
  if (!schema?.properties?.remindMinutes) return;
  schema.properties.remindMinutes.maxItems = 5;
  await db.command({ collMod: 'meetings', validator: { $jsonSchema: schema } });
}

/**
 * Calendar & Meetings with SampForce sync: busy blocks, SampForce API keys, the webhook outbox
 * and the sync log (both kept 90 days), plus lookups on meetings by SampForce id and client.
 */
export const calendarMigration: Migration = {
  id: '070-calendar',
  async up(db) {
    await allowFiveReminders(db);
    await db.collection('meetings').createIndexes([
      {
        key: { tenantId: 1, 'cal.sampforce.id': 1 },
        name: 'by_sampforce_id',
        unique: true,
        partialFilterExpression: { 'cal.sampforce.id': { $type: 'string' } },
      },
      {
        key: { tenantId: 1, 'cal.client.email': 1, startsAt: -1 },
        name: 'by_client_email',
        partialFilterExpression: { 'cal.client.email': { $type: 'string' } },
      },
      // Outcome sweep: ended meetings with no outcome yet.
      { key: { status: 1, endsAt: 1, 'cal.state': 1 }, name: 'outcome_sweep' },
    ]);

    await ensureCollection(
      db,
      'calendar_blocks',
      tenantScoped(['startsAt', 'endsAt', 'allDay', 'title', 'source', 'createdAt', 'updatedAt'], {
        userId: nullable(str),
        startsAt: date,
        endsAt: date,
        allDay: { bsonType: 'bool' },
        title: { bsonType: 'string', maxLength: 300 },
        source: { enum: ['manual', 'sampforce'] },
        sampforceBlockId: nullable(str),
        createdBy: nullable(str),
        createdAt: date,
        updatedAt: date,
      }),
    );
    await db.collection('calendar_blocks').createIndexes([
      { key: { tenantId: 1, userId: 1, startsAt: 1 }, name: 'by_person' },
      {
        key: { tenantId: 1, sampforceBlockId: 1 },
        name: 'by_sampforce_block',
        unique: true,
        partialFilterExpression: { sampforceBlockId: { $type: 'string' } },
      },
    ]);

    await ensureCollection(
      db,
      'calendar_keys',
      tenantScoped(['name', 'prefix', 'hash', 'createdAt'], {
        name: str,
        prefix: str,
        hash: str,
        createdBy: nullable(str),
        createdAt: date,
        lastUsedAt: nullable(date),
        revokedAt: nullable(date),
      }),
    );
    await db.collection('calendar_keys').createIndex({ tenantId: 1, createdAt: -1 });

    await ensureCollection(
      db,
      'calendar_webhooks',
      tenantScoped(['event', 'body', 'status', 'attempts', 'createdAt'], {
        event: str,
        body: str,
        status: { enum: ['pending', 'delivered', 'failed'] },
        attempts: { bsonType: ['int', 'long'] },
        nextAttemptAt: nullable(date),
        lastError: nullable(str),
        lastStatus: nullable({ bsonType: ['int', 'long'] }),
        meetingId: nullable(str),
        createdAt: date,
        deliveredAt: nullable(date),
      }),
    );
    await db.collection('calendar_webhooks').createIndexes([
      { key: { status: 1, nextAttemptAt: 1 }, name: 'due' },
      { key: { tenantId: 1, createdAt: -1 }, name: 'recent' },
      { key: { createdAt: 1 }, name: 'ttl_90d', expireAfterSeconds: 90 * 86_400 },
    ]);

    await ensureCollection(
      db,
      'calendar_sync_log',
      tenantScoped(['at', 'direction', 'action', 'ok'], {
        at: date,
        direction: { enum: ['in', 'out'] },
        action: str,
        ok: { bsonType: 'bool' },
        status: nullable({ bsonType: ['int', 'long'] }),
        message: str,
        meetingId: nullable(str),
        sampforceId: nullable(str),
        deliveryId: nullable(str),
      }),
    );
    await db.collection('calendar_sync_log').createIndexes([
      { key: { tenantId: 1, at: -1 }, name: 'recent' },
      { key: { at: 1 }, name: 'ttl_90d', expireAfterSeconds: 90 * 86_400 },
    ]);
  },
};
