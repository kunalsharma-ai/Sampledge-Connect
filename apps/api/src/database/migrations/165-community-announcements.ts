import type { Migration } from './runner.js';

/** Announcements and scheduled posts of the community hub (docs/community-hub.md). */
export const communityAnnouncementsMigration: Migration = {
  id: '165-community-announcements',
  async up(db) {
    await db.collection('hub_acks').createIndexes([
      { key: { tenantId: 1, postId: 1, userId: 1 }, name: 'one_per_person', unique: true },
      { key: { tenantId: 1, userId: 1 }, name: 'mine' },
    ]);
    await db.collection('hub_posts').createIndexes([
      // The clock looks across all organizations.
      {
        key: { publishAt: 1 },
        name: 'due',
        partialFilterExpression: { status: 'scheduled' },
      },
      {
        key: { tenantId: 1, kind: 1, status: 1, publishedAt: -1, _id: -1 },
        name: 'announcements',
        partialFilterExpression: { kind: 'notice' },
      },
    ]);
  },
};
