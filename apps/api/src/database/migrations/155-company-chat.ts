import type { Migration } from './runner.js';

/** One organization for all Samp apps of a company (docs/company-chat.md): one link per app, and what waits for a decision. */
export const companyChatMigration: Migration = {
  id: '155-company-chat',
  async up(db) {
    const orgs = db.collection('partner_orgs');
    await orgs.createIndex(
      { tenantId: 1, partnerId: 1 },
      { name: 'by_tenant_partner', unique: true },
    );
    if (await orgs.indexExists('by_tenant')) await orgs.dropIndex('by_tenant');
    await db.collection('partner_org_requests').createIndexes([
      { key: { partnerId: 1, externalOrgId: 1 }, name: 'by_external_id', unique: true },
      { key: { status: 1, updatedAt: -1 }, name: 'by_status' },
    ]);
  },
};
