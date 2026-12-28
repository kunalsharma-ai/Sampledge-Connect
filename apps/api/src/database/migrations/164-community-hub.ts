import type { Migration } from './runner.js';

/** Teams & Channels, the community hub (docs/community-hub.md). */
export const communityHubMigration: Migration = {
  id: '164-community-hub',
  async up(db) {
    await db.collection('hub_channels').createIndexes([
      {
        key: { tenantId: 1, createdBy: 1, clientId: 1 },
        name: 'made_once',
        unique: true,
        partialFilterExpression: { clientId: { $gt: '' } },
      },
    ]);
    await db.collection('hub_follows').createIndexes([
      { key: { tenantId: 1, channelId: 1, userId: 1 }, name: 'one_per_person', unique: true },
      { key: { tenantId: 1, userId: 1 }, name: 'mine' },
    ]);
    await db.collection('hub_posts').createIndexes([
      { key: { tenantId: 1, authorId: 1, clientId: 1 }, name: 'sent_once', unique: true },
      { key: { tenantId: 1, status: 1, publishedAt: -1, _id: -1 }, name: 'latest' },
      {
        key: { tenantId: 1, channelId: 1, status: 1, publishedAt: -1, _id: -1 },
        name: 'channel_latest',
      },
      { key: { tenantId: 1, status: 1, hot: -1, _id: -1 }, name: 'hot' },
      { key: { tenantId: 1, authorId: 1, status: 1, updatedAt: -1 }, name: 'by_author' },
      { key: { tenantId: 1, hashtags: 1, publishedAt: -1 }, name: 'by_hashtag' },
      {
        key: { tenantId: 1, repostOf: 1 },
        name: 'reposts',
        partialFilterExpression: { repostOf: { $gt: '' } },
      },
    ]);
    await db.collection('hub_comments').createIndexes([
      { key: { tenantId: 1, authorId: 1, clientId: 1 }, name: 'sent_once', unique: true },
      { key: { tenantId: 1, postId: 1, parentId: 1, createdAt: 1, _id: 1 }, name: 'thread' },
    ]);
    await db.collection('hub_reactions').createIndexes([
      { key: { tenantId: 1, targetId: 1, userId: 1 }, name: 'one_per_person', unique: true },
      { key: { tenantId: 1, postId: 1 }, name: 'by_post' },
    ]);
    await db.collection('hub_saves').createIndexes([
      { key: { tenantId: 1, userId: 1, postId: 1 }, name: 'one_per_person', unique: true },
      { key: { tenantId: 1, userId: 1, at: -1 }, name: 'newest' },
      { key: { tenantId: 1, postId: 1 }, name: 'by_post' },
    ]);
    for (const name of ['hub_votes', 'hub_views'])
      await db
        .collection(name)
        .createIndexes([
          { key: { tenantId: 1, postId: 1, userId: 1 }, name: 'one_per_person', unique: true },
        ]);
    await db.collection('hub_reports').createIndexes([
      { key: { tenantId: 1, targetId: 1, reporterId: 1 }, name: 'one_per_person', unique: true },
      { key: { tenantId: 1, status: 1, channelId: 1, createdAt: -1 }, name: 'queue' },
    ]);
    await db
      .collection('hub_settings')
      .createIndexes([{ key: { tenantId: 1 }, name: 'one_per_workspace', unique: true }]);
  },
};
