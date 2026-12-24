import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str } from './001-initial.js';

/** Drafts and saved versions of the console's settings (docs/configuration.md). */
export const systemConfigMigration: Migration = {
  id: '146-system-config',
  async up(db) {
    await ensureCollection(db, 'platform_config_drafts', {
      bsonType: 'object',
      required: ['_id', 'part', 'key', 'at'],
      properties: {
        _id: str,
        part: { enum: ['plans', 'features', 'menus'] },
        key: str,
        at: date,
        byName: nullable(str),
      },
    });
    await ensureCollection(db, 'platform_config_versions', {
      bsonType: 'object',
      required: ['_id', 'name', 'reason', 'state', 'at'],
      properties: {
        _id: str,
        name: str,
        reason: { enum: ['manual', 'publish', 'restore'] },
        state: { bsonType: 'object' },
        at: date,
        byName: nullable(str),
      },
    });
    await db.collection('platform_config_versions').createIndex({ at: -1 }, { name: 'newest' });
  },
};
