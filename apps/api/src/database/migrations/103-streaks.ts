import type { Migration } from './runner.js';

/**
 * Streaks, XP and rewards (docs/streaks.md). Small documents updated at the moment of an
 * action; the reminder sweeps read only what is due (`due` indexes), never everyone.
 */
export const streaksMigration: Migration = {
  id: '103-streaks',
  async up(db) {
    await db
      .collection('streaks')
      .createIndexes([
        { key: { tenantId: 1, userId: 1, kind: 1 }, name: 'one_per_kind', unique: true },
      ]);
    await db.collection('streak_marks').createIndexes([
      { key: { tenantId: 1, userId: 1, kind: 1, key: 1 }, name: 'once', unique: true },
      { key: { at: 1 }, name: 'ttl', expireAfterSeconds: 4 * 86_400 },
    ]);
    await db.collection('reward_profiles').createIndexes([
      { key: { tenantId: 1, userId: 1 }, name: 'one_per_person', unique: true },
      {
        key: { nextReminderAt: 1 },
        name: 'due',
        partialFilterExpression: { nextReminderAt: { $type: 'date' } },
      },
    ]);
    await db
      .collection('activity_days')
      .createIndexes([
        { key: { tenantId: 1, userId: 1, day: 1 }, name: 'one_per_day', unique: true },
      ]);
    await db.collection('friend_streaks').createIndexes([
      { key: { tenantId: 1, conversationId: 1 }, name: 'one_per_chat', unique: true },
      { key: { tenantId: 1, members: 1, current: -1 }, name: 'mine' },
      {
        key: { riskAt: 1 },
        name: 'due',
        partialFilterExpression: { riskAt: { $type: 'date' } },
      },
    ]);
  },
};
