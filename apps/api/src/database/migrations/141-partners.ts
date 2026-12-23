import type { Migration } from './runner.js';

/** Partner provisioning (docs/sampforce-partner.md): partner keys and the organizations each partner made. */
export const partnersMigration: Migration = {
  id: '141-partners',
  async up(db) {
    await db
      .collection('partners')
      .createIndexes([{ key: { keyHash: 1 }, name: 'by_key', unique: true }]);
    await db.collection('partner_orgs').createIndexes([
      { key: { partnerId: 1, externalOrgId: 1 }, name: 'by_external_id', unique: true },
      { key: { tenantId: 1 }, name: 'by_tenant', unique: true },
    ]);
  },
};
