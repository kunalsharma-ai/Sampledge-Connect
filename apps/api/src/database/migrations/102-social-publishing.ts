import type { Migration } from './runner.js';

/**
 * Social publishing (docs/social-publishing.md): connected accounts (tokens sealed), publishing
 * jobs and one delivery per target account. The `due` index is the queue: workers claim the
 * oldest due delivery with one atomic update, so nothing is held in memory.
 */
export const socialPublishingMigration: Migration = {
  id: '102-social-publishing',
  async up(db) {
    await db.collection('social_accounts').createIndexes([
      {
        key: { tenantId: 1, userId: 1, platform: 1, remoteId: 1 },
        name: 'one_per_remote',
        unique: true,
      },
      { key: { tenantId: 1, userId: 1, connectedAt: -1 }, name: 'mine' },
      { key: { status: 1, tokenExpiresAt: 1 }, name: 'expiring' },
    ]);
    await db.collection('social_posts').createIndexes([
      { key: { tenantId: 1, userId: 1, clientId: 1 }, name: 'idempotent', unique: true },
      { key: { tenantId: 1, userId: 1, updatedAt: -1 }, name: 'mine' },
      { key: { tenantId: 1, userId: 1, status: 1, updatedAt: -1 }, name: 'mine_status' },
    ]);
    await db.collection('social_deliveries').createIndexes([
      { key: { tenantId: 1, postId: 1 }, name: 'post' },
      {
        key: { status: 1, dueAt: 1 },
        name: 'due',
        partialFilterExpression: { status: { $in: ['queued', 'publishing'] } },
      },
      { key: { tenantId: 1, userId: 1, status: 1, publishedAt: -1 }, name: 'mine' },
      { key: { tenantId: 1, accountId: 1, status: 1 }, name: 'account' },
    ]);
  },
};
