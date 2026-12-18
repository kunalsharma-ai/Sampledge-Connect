import type { Migration } from './runner.js';

/**
 * Indexes for the background sweeps that look across every workspace (docs/monitoring.md →
 * Background sweeps). Without them each sweep read the whole collection every few seconds,
 * which grows with every workspace. Additive only: nothing is dropped or rewritten.
 */
export const sweepIndexesMigration: Migration = {
  id: '114-sweep-indexes',
  async up(db) {
    // "Busy for 1 hour" statuses that ran out (presence sweep).
    await db
      .collection('users')
      .createIndex({ 'userStatus.expiresAt': 1 }, { name: 'status_expiry', sparse: true });
    // Recordings still running (calls sweep).
    await db
      .collection('calls')
      .createIndex({ 'recording.startedAt': 1 }, { name: 'recording_sweep', sparse: true });
    // Due-date reminders (work reminders sweep).
    await db
      .collection('tasks')
      .createIndex(
        { status: 1, dueAt: 1 },
        { name: 'reminder_sweep', partialFilterExpression: { reminderMinutes: { $gte: 0 } } },
      );
    // Competitive results a crash left half-settled (games sweep).
    await db
      .collection('game_matches')
      .createIndex(
        { at: 1 },
        { name: 'settling_sweep', partialFilterExpression: { state: 'settling' } },
      );
    // Snoozed client conversations to wake (client inbox sweep).
    await db
      .collection('external_conversations')
      .createIndex(
        { snoozedUntil: 1 },
        { name: 'snooze_sweep', partialFilterExpression: { status: 'snoozed' } },
      );
  },
};
