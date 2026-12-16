import type { Migration } from './runner.js';

/**
 * SampConnect Business, Phase 1 (docs/business.md): Business seats, the business profile and
 * the CRM (contacts and companies, pipeline stages, deals, activities). Every query is per
 * workspace and indexed, so lists stay fast as a CRM grows.
 */
export const businessMigration: Migration = {
  id: '104-business',
  async up(db) {
    await db
      .collection('business_access')
      .createIndexes([{ key: { tenantId: 1, userId: 1 }, name: 'one_per_person', unique: true }]);
    await db
      .collection('business_profiles')
      .createIndexes([{ key: { tenantId: 1 }, name: 'one_per_workspace', unique: true }]);
    await db.collection('crm_contacts').createIndexes([
      { key: { tenantId: 1, kind: 1, nameLower: 1 }, name: 'by_name' },
      { key: { tenantId: 1, ownerId: 1, updatedAt: -1 }, name: 'by_owner' },
      { key: { tenantId: 1, lifecycle: 1, updatedAt: -1 }, name: 'by_lifecycle' },
      { key: { tenantId: 1, companyId: 1 }, name: 'by_company' },
      { key: { tenantId: 1, emails: 1 }, name: 'by_email' },
      { key: { tenantId: 1, nextFollowUpAt: 1 }, name: 'follow_ups' },
      {
        key: { tenantId: 1, inboxClientId: 1 },
        name: 'one_per_inbox_client',
        unique: true,
        partialFilterExpression: { inboxClientId: { $type: 'string' } },
      },
    ]);
    await db
      .collection('crm_stages')
      .createIndexes([{ key: { tenantId: 1, order: 1 }, name: 'by_order' }]);
    await db.collection('crm_deals').createIndexes([
      { key: { tenantId: 1, stageId: 1, order: 1 }, name: 'by_stage' },
      { key: { tenantId: 1, contactId: 1 }, name: 'by_contact' },
      { key: { tenantId: 1, companyId: 1 }, name: 'by_company' },
    ]);
    await db.collection('crm_activities').createIndexes([
      { key: { tenantId: 1, contactId: 1, at: -1 }, name: 'by_contact' },
      { key: { tenantId: 1, dealId: 1, at: -1 }, name: 'by_deal' },
      {
        key: { tenantId: 1, done: 1, dueAt: 1 },
        name: 'due',
        partialFilterExpression: { dueAt: { $type: 'date' } },
      },
    ]);
  },
};
