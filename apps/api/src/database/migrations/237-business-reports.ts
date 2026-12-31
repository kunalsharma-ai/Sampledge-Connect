import type { Migration } from './runner.js';

/** Business → Analytics & Reports (docs/business-reports.md). */
export const businessReportsMigration: Migration = {
  id: '237-business-reports',
  async up(db) {
    await db.collection('business_reports').createIndexes([
      { key: { tenantId: 1, name: 1 }, name: 'list' },
      {
        key: { nextAt: 1 },
        name: 'to_send',
        partialFilterExpression: { nextAt: { $type: 'date' } },
      },
    ]);
    // Counting by day over a period.
    await db
      .collection('chatbot_sessions')
      .createIndex({ tenantId: 1, startedAt: 1 }, { name: 'by_start' });
    await db
      .collection('marketing_sends')
      .createIndex({ tenantId: 1, createdAt: 1 }, { name: 'by_created' });
    await db
      .collection('crm_deals')
      .createIndex({ tenantId: 1, closedAt: 1 }, { name: 'by_closed' });
  },
};
