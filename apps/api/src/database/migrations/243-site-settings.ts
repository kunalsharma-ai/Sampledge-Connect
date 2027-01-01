import type { Migration } from './runner.js';

type Schema = { properties: { _id: { enum?: string[] } } & Record<string, unknown> };

/** platform_settings gains `site`: the public website (docs/public-site.md → Settings). */
export const siteSettingsMigration: Migration = {
  id: '243-site-settings',
  async up(db) {
    const [settings] = await db.listCollections({ name: 'platform_settings' }).toArray();
    const schema = (settings as { options?: { validator?: { $jsonSchema?: Schema } } } | undefined)
      ?.options?.validator?.$jsonSchema;
    if (!schema?.properties._id.enum) return;
    schema.properties._id.enum = [...new Set([...schema.properties._id.enum, 'site'])];
    schema.properties['site'] = {
      bsonType: 'object',
      required: ['rev', 'settings'],
      properties: {
        rev: { bsonType: 'int' },
        settings: { bsonType: 'object' },
      },
    };
    await db.command({ collMod: 'platform_settings', validator: { $jsonSchema: schema } });
  },
};
