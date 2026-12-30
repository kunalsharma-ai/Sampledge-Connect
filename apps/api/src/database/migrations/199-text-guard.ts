import type { Migration } from './runner.js';

/** What the text guard stopped, for MADP's numbers (docs/safety.md → Links, numbers and codes). */
export const textGuardMigration: Migration = {
  id: '199-text-guard',
  async up(db) {
    await db.collection('text_guard_hits').createIndexes([
      { key: { tenantId: 1, at: -1 }, name: 'recent' },
      { key: { at: 1 }, name: 'old', expireAfterSeconds: 90 * 86_400 },
    ]);
  },
};
