import type { Migration } from './runner.js';

/** Cached message translations (docs/translation.md): looked up by id, expire on their own. */
export const messageTranslationsMigration: Migration = {
  id: '130-message-translations',
  async up(db) {
    await db.collection('message_translations').createIndexes([
      { key: { expiresAt: 1 }, name: 'ttl', expireAfterSeconds: 0 },
      { key: { tenantId: 1, key: 1 }, name: 'by_key', unique: true },
      { key: { tenantId: 1, messageId: 1 }, name: 'by_message' },
    ]);
  },
};
