import type { Migration } from './runner.js';

type Schema = { properties: { _id: { enum?: string[] } } & Record<string, unknown> };

/** platform_settings gains `copy-protection` (docs/copy-protection.md), next to what it holds. */
export const copyProtectionMigration: Migration = {
  id: '242-copy-protection',
  async up(db) {
    const [settings] = await db.listCollections({ name: 'platform_settings' }).toArray();
    const schema = (settings as { options?: { validator?: { $jsonSchema?: Schema } } } | undefined)
      ?.options?.validator?.$jsonSchema;
    if (!schema?.properties._id.enum) return;
    schema.properties._id.enum = [...new Set([...schema.properties._id.enum, 'copy-protection'])];
    schema.properties['copyProtection'] = { bsonType: 'bool' };
    await db.command({ collMod: 'platform_settings', validator: { $jsonSchema: schema } });
  },
};
