import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';

/**
 * Call history (docs/call-history.md). The log itself is read from `calls`; this adds the
 * per-person index it needs and `call_log_state` (when you last opened Calls, when you
 * cleared it). Entries someone removed are kept in `calls.hiddenFor`.
 */
export const callLogMigration: Migration = {
  id: '065-call-log',
  async up(db) {
    await ensureCollection(
      db,
      'call_log_state',
      tenantScoped(['userId', 'updatedAt'], {
        userId: str,
        seenAt: nullable(date),
        clearedAt: nullable(date),
        updatedAt: date,
      }),
    );
    await db
      .collection('call_log_state')
      .createIndex({ tenantId: 1, userId: 1 }, { name: 'by_user', unique: true });
    await db
      .collection('calls')
      .createIndex(
        { tenantId: 1, 'participants.userId': 1, startedAt: -1 },
        { name: 'log_by_person' },
      );
  },
};
