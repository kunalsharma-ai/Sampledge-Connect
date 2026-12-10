import type { Migration } from './runner.js';

/**
 * Social sign-in through the platform's OIDC server (docs/social-login.md). Identities are
 * keyed by issuer + subject, never by email; one identity may be linked to one account per space.
 */
export const socialLoginMigration: Migration = {
  id: '074-social-login',
  async up(db) {
    const ids = db.collection('social_identities');
    await ids.createIndex(
      { issuer: 1, subject: 1, tenantId: 1 },
      { unique: true, name: 'identity_per_space' },
    );
    await ids.createIndex({ tenantId: 1, userId: 1 }, { name: 'by_account' });
    const ev = db.collection('social_auth_events');
    await ev.createIndex({ at: 1 }, { expireAfterSeconds: 180 * 86_400, name: 'retention_180d' });
    await ev.createIndex({ tenantId: 1, userId: 1, at: -1 }, { name: 'by_account' });
    await ev.createIndex({ provider: 1, result: 1, at: -1 }, { name: 'by_provider' });
  },
};
