import type { Migration } from './runner.js';

/**
 * Business → Campaigns (docs/campaigns.md): campaigns, tracked links (code unique across
 * workspaces, since the public short link finds the link by it alone) and the campaign
 * pointer on broadcasts and workflows.
 */
export const campaignsMigration: Migration = {
  id: '109-campaigns',
  async up(db) {
    await db.collection('marketing_campaigns').createIndexes([
      { key: { tenantId: 1, archived: 1, updatedAt: -1 }, name: 'by_date' },
      { key: { tenantId: 1, startDate: 1, endDate: 1 }, name: 'by_dates' },
    ]);
    await db.collection('marketing_links').createIndexes([
      { key: { code: 1 }, name: 'code', unique: true },
      { key: { tenantId: 1, campaignId: 1, createdAt: -1 }, name: 'by_campaign' },
    ]);
    await db
      .collection('broadcasts')
      .createIndex(
        { tenantId: 1, campaignId: 1 },
        { name: 'by_campaign', partialFilterExpression: { campaignId: { $type: 'string' } } },
      );
    await db
      .collection('marketing_workflows')
      .createIndex(
        { tenantId: 1, campaignId: 1 },
        { name: 'by_campaign', partialFilterExpression: { campaignId: { $type: 'string' } } },
      );
  },
};
