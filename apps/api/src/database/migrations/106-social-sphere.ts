import type { Migration } from './runner.js';

/** SocialSphere (docs/identity.md): settings, highlights and the activity history lookups. */
export const socialSphereMigration: Migration = {
  id: '106-social-sphere',
  async up(db) {
    await db
      .collection('social_spheres')
      .createIndexes([{ key: { tenantId: 1, userId: 1 }, name: 'one', unique: true }]);
    await db
      .collection('social_highlights')
      .createIndexes([{ key: { tenantId: 1, ownerId: 1, createdAt: -1 }, name: 'by_owner' }]);
    // "My activity": newest first per person.
    for (const c of ['post_reactions', 'post_reposts', 'post_poll_votes'])
      await db
        .collection(c)
        .createIndexes([
          { key: { tenantId: 1, userId: 1, createdAt: -1 }, name: 'social_activity' },
        ]);
    await db
      .collection('post_comments')
      .createIndexes([
        { key: { tenantId: 1, authorId: 1, createdAt: -1 }, name: 'social_activity' },
      ]);
    await db
      .collection('network_statuses')
      .createIndexes([
        { key: { tenantId: 1, authorId: 1, createdAt: -1 }, name: 'social_activity' },
      ]);
  },
};
