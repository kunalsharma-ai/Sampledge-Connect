import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str } from './001-initial.js';

/**
 * Content Studio admin controls (docs/posts.md → Admin controls): the policy lives in
 * platform_settings `content`, and retention finds old drafts and archived posts by index.
 */
export const contentPolicyMigration: Migration = {
  id: '073-content-policy',
  async up(db) {
    await ensureCollection(db, 'platform_settings', {
      bsonType: 'object',
      required: ['_id', 'updatedAt'],
      properties: {
        _id: { enum: ['permissions', 'activity', 'content'] },
        content: { bsonType: ['object', 'null'] },
        updatedAt: date,
        updatedBy: nullable(str),
      },
    });
    const posts = db.collection('posts');
    await posts.createIndex({ status: 1, updatedAt: 1 }, { name: 'retention_drafts' });
    await posts.createIndex(
      { archivedAt: 1 },
      { name: 'retention_archived', partialFilterExpression: { archivedAt: { $type: 'date' } } },
    );
  },
};
