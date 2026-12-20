import type { Migration } from './runner.js';

/** A call's activity history for the call details timeline (docs/call-records.md). */
export const callEventsMigration: Migration = {
  id: '129-call-events',
  async up(db) {
    await db
      .collection('call_events')
      .createIndexes([{ key: { tenantId: 1, callId: 1, at: 1 }, name: 'by_call' }]);
  },
};
