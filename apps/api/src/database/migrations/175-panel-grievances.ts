import type { Migration } from './runner.js';

/** Complaints of panel members to the Grievance Officer (docs/panel-network.md → Complaints). */
export const panelGrievancesMigration: Migration = {
  id: '175-panel-grievances',
  async up(db) {
    await db.collection('panel_grievances').createIndexes([
      { key: { accountId: 1, clientId: 1 }, name: 'once', unique: true },
      { key: { accountId: 1, createdAt: -1 }, name: 'mine' },
      { key: { state: 1, dueAt: 1 }, name: 'queue' },
      { key: { createdAt: -1 }, name: 'recent' },
    ]);
    // Accounts whose deletion was cut short are finished later.
    await db
      .collection('panel_people')
      .createIndex(
        { deletedAt: 1 },
        { name: 'deleted', partialFilterExpression: { deletedAt: { $type: 'date' } } },
      );
  },
};
