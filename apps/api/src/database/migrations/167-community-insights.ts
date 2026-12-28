import type { Migration } from './runner.js';

/** Analytics, moderation and search of the community hub (docs/community-hub.md). */
export const communityInsightsMigration: Migration = {
  id: '167-community-insights',
  async up(db) {
    // Numbers are counted per channel, so these rows name it themselves.
    for (const name of ['hub_views', 'hub_reactions', 'hub_votes']) {
      await db
        .collection(name)
        .aggregate([
          { $match: { channelId: { $exists: false } } },
          { $project: { tenantId: 1, postId: 1 } },
          { $lookup: { from: 'hub_posts', localField: 'postId', foreignField: '_id', as: 'post' } },
          { $match: { 'post.0': { $exists: true } } },
          { $project: { channelId: { $first: '$post.channelId' } } },
          { $merge: { into: name, on: '_id', whenMatched: 'merge', whenNotMatched: 'discard' } },
        ])
        .toArray();
      await db
        .collection(name)
        .createIndex({ tenantId: 1, channelId: 1, at: 1 }, { name: 'by_channel' });
    }
    await db
      .collection('hub_comments')
      .createIndex({ tenantId: 1, channelId: 1, createdAt: -1, _id: -1 }, { name: 'by_channel' });
    await db.collection('hub_limits').createIndexes([
      { key: { tenantId: 1, userId: 1, channelId: 1 }, name: 'one_per_place', unique: true },
      { key: { tenantId: 1, channelId: 1, at: -1 }, name: 'by_channel' },
    ]);
    await db
      .collection('hub_mod_log')
      .createIndex({ tenantId: 1, channelId: 1, at: -1, _id: -1 }, { name: 'newest' });
    await db
      .collection('hub_follower_sets')
      .createIndex({ tenantId: 1, channelId: 1 }, { name: 'one_per_channel', unique: true });
    await db
      .collection('hub_follow_log')
      .createIndex({ tenantId: 1, channelId: 1, at: 1 }, { name: 'by_channel' });
  },
};
