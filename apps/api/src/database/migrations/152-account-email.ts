import type { Migration } from './runner.js';

const DAY_S = 86_400;

/**
 * Email delivery log and account invitations (docs/email.md). Entries of the log are deleted
 * after 90 days. An account has at most one invitation.
 */
export const accountEmailMigration: Migration = {
  id: '152-account-email',
  async up(db) {
    await db.collection('email_deliveries').createIndexes([
      { key: { createdAt: -1, _id: -1 }, name: 'newest' },
      { key: { status: 1, createdAt: -1 }, name: 'by_status' },
      { key: { status: 1, nextAttemptAt: 1 }, name: 'due' },
      { key: { tenantId: 1, createdAt: -1 }, name: 'by_organization' },
      {
        key: { invitationId: 1 },
        name: 'by_invitation',
        partialFilterExpression: { invitationId: { $type: 'string' } },
      },
      {
        key: { validUntil: 1 },
        name: 'kept_messages',
        partialFilterExpression: { sealed: { $type: 'string' } },
      },
      { key: { createdAt: 1 }, name: 'keep_90_days', expireAfterSeconds: 90 * DAY_S },
    ]);
    await db.collection('account_invitations').createIndexes([
      { key: { tenantId: 1, userId: 1 }, name: 'one_per_account', unique: true },
      { key: { tokenHashes: 1 }, name: 'by_link' },
      { key: { status: 1, expiresAt: 1 }, name: 'ending' },
    ]);
  },
};
