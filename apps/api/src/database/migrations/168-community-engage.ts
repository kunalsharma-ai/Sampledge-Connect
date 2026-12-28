import type { Migration } from './runner.js';

/** Leaderboard, campaigns and libraries of the community hub (docs/community-hub.md). */
export const communityEngageMigration: Migration = {
  id: '168-community-engage',
  async up(db) {
    await db.collection('hub_campaigns').createIndexes([
      { key: { tenantId: 1, ownerId: 1, clientId: 1 }, name: 'sent_once', unique: true },
      { key: { tenantId: 1, channelIds: 1, startsAt: -1 }, name: 'by_channel' },
      {
        key: { startsAt: 1 },
        name: 'to_tell',
        partialFilterExpression: { tell: true },
      },
    ]);
    await db.collection('hub_library').createIndexes([
      { key: { tenantId: 1, addedBy: 1, clientId: 1 }, name: 'sent_once', unique: true },
      { key: { tenantId: 1, channelId: 1, createdAt: -1, _id: -1 }, name: 'by_channel' },
      {
        key: { tenantId: 1, 'source.attachmentId': 1 },
        name: 'by_file',
        partialFilterExpression: { 'source.attachmentId': { $gt: '' } },
      },
    ]);
    await db
      .collection('hub_badges')
      .createIndex({ tenantId: 1, userId: 1, badgeId: 1 }, { name: 'one_each', unique: true });
    await db
      .collection('hub_people')
      .createIndex({ tenantId: 1, userId: 1 }, { name: 'one_each', unique: true });
    await db
      .collection('hub_posts')
      .createIndex(
        { tenantId: 1, campaignId: 1, 'idea.votes': -1 },
        { name: 'by_campaign', partialFilterExpression: { campaignId: { $gt: '' } } },
      );
    await db
      .collection('hub_votes')
      .createIndex(
        { tenantId: 1, campaignId: 1, userId: 1 },
        { name: 'by_campaign', partialFilterExpression: { campaignId: { $gt: '' } } },
      );
  },
};
