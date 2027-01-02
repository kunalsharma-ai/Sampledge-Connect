import type { Migration } from './runner.js';

/**
 * One Sampledge account (docs/sampledge-account.md). An account has at most one; the other rule,
 * one account per workspace for a Sampledge account, is `identity_per_space` of 074. Sessions are
 * found by the identity server's own session when it says that somebody logged out.
 */
export const sampledgeAccountMigration: Migration = {
  id: '245-sampledge-account',
  async up(db) {
    await db.collection('social_identities').createIndex(
      { tenantId: 1, userId: 1 },
      {
        name: 'one_sampledge_account',
        unique: true,
        partialFilterExpression: { provider: 'sampledge' },
      },
    );
    await db
      .collection('devices')
      .createIndex(
        { 'idp.issuer': 1, 'idp.subject': 1 },
        { name: 'by_identity', partialFilterExpression: { 'idp.subject': { $exists: true } } },
      );
  },
};
