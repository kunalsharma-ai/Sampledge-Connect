import type { Migration } from './runner.js';

/** StreakSphere (docs/streaks.md): the achievement feed, reactions, comments, duels, tracking. */
export const streakSphereMigration: Migration = {
  id: '155-streak-sphere',
  async up(db) {
    await db.collection('achievement_posts').createIndexes([
      { key: { tenantId: 1, userId: 1, key: 1 }, name: 'once', unique: true },
      { key: { at: -1, _id: -1 }, name: 'newest' },
      { key: { userId: 1, at: -1 }, name: 'by_person' },
      { key: { homeTenantId: 1, at: -1 }, name: 'by_organization' },
      { key: { heat: -1, at: -1 }, name: 'trending' },
    ]);
    await db.collection('achievement_reactions').createIndexes([
      { key: { postId: 1, tenantId: 1, userId: 1 }, name: 'one_each', unique: true },
      { key: { tenantId: 1, userId: 1 }, name: 'mine' },
    ]);
    await db.collection('achievement_comments').createIndexes([
      { key: { postId: 1, at: 1 }, name: 'by_post' },
      { key: { tenantId: 1, userId: 1, clientId: 1 }, name: 'once', unique: true },
    ]);
    await db.collection('achievement_reports').createIndexes([
      { key: { target: 1, targetId: 1, tenantId: 1, userId: 1 }, name: 'one_each', unique: true },
      { key: { status: 1, at: -1 }, name: 'waiting' },
    ]);
    await db.collection('achievement_duels').createIndexes([
      { key: { people: 1, createdAt: -1 }, name: 'by_person' },
      {
        key: { dueAt: 1 },
        name: 'due',
        partialFilterExpression: { dueAt: { $type: 'date' } },
      },
    ]);
    await db.collection('achievement_tracks').createIndexes([
      { key: { tenantId: 1, userId: 1, target: 1 }, name: 'once', unique: true },
      { key: { target: 1 }, name: 'trackers' },
    ]);
    // Who is taking part in a challenge, best first.
    await db
      .collection('streak_challenges')
      .createIndex({ challengeId: 1, round: 1, progress: -1 }, { name: 'people' });
  },
};
