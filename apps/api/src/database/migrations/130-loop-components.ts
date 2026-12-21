import type { Migration } from './runner.js';

/** Loop components (docs/loop-components.md): history and the reminder sweep. */
export const loopComponentsMigration: Migration = {
  id: '130-loop-components',
  async up(db) {
    await db
      .collection('loop_revisions')
      .createIndexes([{ key: { tenantId: 1, messageId: 1, version: -1 }, name: 'by_message' }]);
    await db.collection('messages').createIndexes([
      {
        key: { loopCheckAt: 1 },
        name: 'loop_check_due',
        partialFilterExpression: { loopCheckAt: { $type: 'date' } },
      },
    ]);
  },
};
