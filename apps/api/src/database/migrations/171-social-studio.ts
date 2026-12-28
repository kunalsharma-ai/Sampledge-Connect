import type { Migration } from './runner.js';

/** Social Studio (docs/social-publishing.md): the library, approvals, calendar and followers. */
export const socialStudioMigration: Migration = {
  id: '171-social-studio',
  async up(db) {
    await db.collection('social_library').createIndexes([
      { key: { tenantId: 1, userId: 1, clientId: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, company: 1, kind: 1, updatedAt: -1 }, name: 'list' },
    ]);
    await db.collection('social_posts').createIndexes([
      {
        key: { tenantId: 1, reviewerIds: 1, status: 1 },
        name: 'to_review',
        partialFilterExpression: { 'reviewerIds.0': { $exists: true } },
      },
      { key: { tenantId: 1, userId: 1, scheduledAt: 1 }, name: 'person_calendar' },
      // Drafts whose planned day has come.
      {
        key: { scheduledAt: 1 },
        name: 'planned_drafts',
        partialFilterExpression: { status: 'draft', scheduledAt: { $type: 'date' } },
      },
    ]);
    // Personal accounts keep their follower history too now.
    const accounts = db.collection('social_accounts');
    await accounts.dropIndex('to_sync').catch(() => null);
    await accounts.createIndex({ status: 1, syncedAt: 1 }, { name: 'to_sync_all' });
  },
};
