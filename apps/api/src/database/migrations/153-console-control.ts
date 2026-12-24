import type { Migration } from './runner.js';

type Schema = { properties: { _id: { enum: string[] } } & Record<string, object> };

/**
 * Console control (docs/console-control.md): the console's audit log becomes a hash chain, and
 * accounts SampConnect had already suspended or locked can only be brought back by SampConnect.
 * New organization and account fields are optional, so nothing else needs changing.
 */
export const consoleControlMigration: Migration = {
  id: '153-console-control',
  async up(db) {
    await db
      .collection('platform_audit')
      .createIndex(
        { seq: 1 },
        { name: 'chain', unique: true, partialFilterExpression: { seq: { $gt: 0 } } },
      );
    // platform_settings gains `password_policy` and `audit_chain`, next to whatever it holds now.
    const [settings] = await db.listCollections({ name: 'platform_settings' }).toArray();
    const schema = (settings as { options?: { validator?: { $jsonSchema: Schema } } }).options
      ?.validator?.$jsonSchema;
    if (schema) {
      const ids = schema.properties._id.enum;
      schema.properties._id.enum = [...new Set([...ids, 'password_policy', 'audit_chain'])];
      schema.properties.passwordPolicy = { bsonType: ['object', 'null'] };
      schema.properties.auditSeq = { bsonType: ['int', 'long', 'double'] };
      await db.command({ collMod: 'platform_settings', validator: { $jsonSchema: schema } });
    }
    await db.collection('removed_groups').createIndex({ tenantId: 1, removedAt: -1 });
    const held = db
      .collection<{ _id: string; tenantId: string; hold: { at: Date; until: Date | null } }>(
        'users',
      )
      .find({ 'hold.by': 'sampconnect' }, { projection: { tenantId: 1, hold: 1 } });
    for await (const u of held) {
      const h = u.hold as { at: Date; reason?: string; until: Date | null };
      await db.collection('memberships').updateOne(
        { tenantId: u.tenantId, userId: u._id, consoleLock: { $exists: false } },
        {
          $set: {
            consoleLock: {
              at: h.at,
              byName: 'SampConnect',
              reason: h.reason ?? '',
              until: h.until ?? null,
            },
          },
        },
      );
    }
  },
};
