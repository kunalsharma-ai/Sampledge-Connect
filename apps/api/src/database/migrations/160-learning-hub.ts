import type { Migration } from './runner.js';

/**
 * Learning Hub (docs/learning-hub.md → API): one record a person, rounds that go away after two
 * days, day counts without names kept for 90 days, and the console's articles and corrections.
 */
export const learningHubMigration: Migration = {
  id: '160-learning-hub',
  async up(db) {
    await db
      .collection('learn_me')
      .createIndexes([{ key: { lastDay: 1 }, name: 'last_day', sparse: true }]);
    await db
      .collection('learn_rounds')
      .createIndexes([{ key: { createdAt: 1 }, name: 'ttl', expireAfterSeconds: 2 * 86_400 }]);
    await db.collection('learn_seen').createIndexes([
      { key: { day: 1, topic: 1 }, name: 'day_topic' },
      { key: { at: 1 }, name: 'ttl', expireAfterSeconds: 90 * 86_400 },
    ]);
    await db
      .collection('learn_articles')
      .createIndexes([{ key: { state: 1, publishedAt: -1 }, name: 'published' }]);
    await db.collection('learn_reports').createIndexes([
      { key: { open: -1, createdAt: -1 }, name: 'open' },
      { key: { userId: 1, createdAt: -1 }, name: 'person' },
    ]);
  },
};
