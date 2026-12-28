import type { Migration } from './runner.js';

/** My Learning Hub (docs/learning-hub.md → Knowledge leaderboard): who joined it, and weekly rounds. */
export const learningSubjectsMigration: Migration = {
  id: '171-learning-subjects',
  async up(db) {
    await db
      .collection('learn_me')
      .createIndex(
        { 'prefs.board': 1 },
        { name: 'board', partialFilterExpression: { 'prefs.board': true } },
      );
    await db
      .collection('learn_rounds')
      .createIndex({ until: 1 }, { name: 'until', expireAfterSeconds: 0 });
  },
};
