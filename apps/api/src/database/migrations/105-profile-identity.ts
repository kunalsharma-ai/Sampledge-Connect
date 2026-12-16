import type { Migration } from './runner.js';

/** CareerSpace skill endorsements (docs/identity.md): one per person per skill. */
export const profileIdentityMigration: Migration = {
  id: '105-profile-identity',
  async up(db) {
    await db.collection('profile_endorsements').createIndexes([
      {
        key: { tenantId: 1, ownerId: 1, skill: 1, endorserId: 1 },
        name: 'once',
        unique: true,
      },
      { key: { tenantId: 1, endorserId: 1 }, name: 'by_endorser' },
    ]);
  },
};
