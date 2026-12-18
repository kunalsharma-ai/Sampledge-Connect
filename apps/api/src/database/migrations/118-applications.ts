import type { Migration } from './runner.js';

/** My Applications and SampConnect's sign-in server (docs/applications.md). Additive only. */
export const applicationsMigration: Migration = {
  id: '118-applications',
  async up(db) {
    await db
      .collection('applications')
      .createIndex({ tenantId: 1, identifier: 1 }, { name: 'identifier', unique: true });
    // Client ids are unique across SampConnect: the sign-in server finds the app (and its
    // workspace) by client id alone.
    await db
      .collection('applications')
      .createIndex(
        { 'oidc.clientId': 1 },
        {
          name: 'oidc_client',
          unique: true,
          partialFilterExpression: { 'oidc.clientId': { $type: 'string' } },
        },
      );
    await db.collection('app_categories').createIndex({ tenantId: 1, order: 1 }, { name: 'order' });
    await db
      .collection('app_prefs')
      .createIndex({ tenantId: 1, userId: 1 }, { name: 'person', unique: true });
    await db
      .collection('app_hub_state')
      .createIndex({ tenantId: 1 }, { name: 'tenant', unique: true });
    await db.collection('app_activity').createIndex({ tenantId: 1, at: -1 }, { name: 'recent' });
    await db
      .collection('app_activity')
      .createIndex({ tenantId: 1, appId: 1, at: -1 }, { name: 'per_app' });
    await db
      .collection('app_activity')
      .createIndex({ at: 1 }, { name: 'ttl_one_year', expireAfterSeconds: 365 * 24 * 3600 });
    await db
      .collection('oidc_refresh_tokens')
      .createIndex({ expiresAt: 1 }, { name: 'ttl', expireAfterSeconds: 0 });
    await db
      .collection('oidc_refresh_tokens')
      .createIndex({ tenantId: 1, userId: 1, appId: 1 }, { name: 'person_app' });
    await db
      .collection('oidc_refresh_tokens')
      .createIndex({ tenantId: 1, familyId: 1 }, { name: 'family' });
  },
};
