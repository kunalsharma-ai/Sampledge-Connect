import type { Migration } from './runner.js';

/** My Calendar (docs/my-calendy.md): personal events and each person's calendar settings. */
export const calendyMigration: Migration = {
  id: '134-my-calendy',
  async up(db) {
    await db.collection('calendy_events').createIndexes([
      { key: { tenantId: 1, ownerId: 1, date: 1 }, name: 'by_owner' },
      { key: { tenantId: 1, 'guests.userId': 1 }, name: 'by_guest' },
      // Reminders due, across workspaces.
      {
        key: { nextRemindAt: 1 },
        name: 'remind_due',
        partialFilterExpression: { nextRemindAt: { $type: 'date' } },
      },
    ]);
    await db.collection('calendy_prefs').createIndexes([
      { key: { tenantId: 1, userId: 1 }, name: 'person', unique: true },
      {
        key: { nextSpecialAt: 1 },
        name: 'special_due',
        partialFilterExpression: { nextSpecialAt: { $type: 'date' } },
      },
    ]);
  },
};
