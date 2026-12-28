import type { Migration } from './runner.js';

/** The company's social accounts and its page in the hub (docs/company-social.md). */
export const companySocialMigration: Migration = {
  id: '166-company-social',
  async up(db) {
    const accounts = db.collection('social_accounts');
    await accounts.createIndexes([
      {
        key: { tenantId: 1, userId: 1, company: 1, platform: 1, remoteId: 1 },
        name: 'one_per_person_remote',
        unique: true,
      },
      {
        key: { tenantId: 1, platform: 1, remoteId: 1 },
        name: 'one_per_company_remote',
        unique: true,
        partialFilterExpression: { company: true },
      },
      {
        key: { company: 1, status: 1, syncedAt: 1 },
        name: 'to_sync',
        partialFilterExpression: { company: true },
      },
    ]);
    // Without `company` in it, one person couldn't connect the same page for both.
    await accounts.dropIndex('one_per_remote').catch(() => null);
    await db.collection('social_posts').createIndexes([
      {
        key: { tenantId: 1, status: 1, updatedAt: -1 },
        name: 'company_status',
        partialFilterExpression: { company: true },
      },
      {
        key: { tenantId: 1, scheduledAt: 1 },
        name: 'company_calendar',
        partialFilterExpression: { company: true },
      },
    ]);
    await db
      .collection('social_stats')
      .createIndex({ tenantId: 1, accountId: 1, day: 1 }, { name: 'one_per_day', unique: true });
    await db
      .collection('hub_brand')
      .createIndex({ tenantId: 1 }, { name: 'one_per_workspace', unique: true });
    // The hub post of a company post is made once, whoever tries first.
    await db.collection('hub_posts').createIndex(
      { tenantId: 1, socialPostId: 1 },
      {
        name: 'one_per_social_post',
        unique: true,
        partialFilterExpression: { socialPostId: { $gt: '' } },
      },
    );
  },
};
