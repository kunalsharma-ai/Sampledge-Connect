import type { Migration } from './runner.js';

/** Cards shared with a link or by email (docs/creative-studio.md → Sending). */
export const creativeSharingMigration: Migration = {
  id: '164-creative-sharing',
  async up(db) {
    await db.collection('creative_links').createIndexes([
      { key: { code: 1 }, name: 'code', unique: true },
      { key: { tenantId: 1, userId: 1, createdAt: -1 }, name: 'mine_newest' },
      {
        key: { batchKey: 1 },
        name: 'once',
        unique: true,
        partialFilterExpression: { batchKey: { $exists: true } },
      },
      {
        key: { 'email.sendAt': 1 },
        name: 'due',
        partialFilterExpression: { 'email.status': { $in: ['scheduled', 'sending'] } },
      },
    ]);
  },
};
