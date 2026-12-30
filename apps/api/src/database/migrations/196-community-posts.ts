import { date, ensureCollection, int, nullable, str, tenantScoped } from './001-initial.js';
import type { Migration } from './runner.js';

/** Community Posts: what MADP writes and what members do with it (docs/community-posts.md). */
export const communityPostsMigration: Migration = {
  id: '196-community-posts',
  async up(db) {
    await ensureCollection(
      db,
      'cp_communities',
      tenantScoped(['name', 'order', 'createdAt'], { name: str, order: int, createdAt: date }),
    );
    await db.collection('cp_communities').createIndexes([
      { key: { tenantId: 1, nameKey: 1 }, name: 'one_name', unique: true },
      { key: { tenantId: 1, order: 1 }, name: 'in_order' },
    ]);
    await ensureCollection(
      db,
      'cp_posts',
      tenantScoped(['format', 'state', 'title', 'text', 'createdAt'], {
        format: str,
        state: { enum: ['draft', 'scheduled', 'published', 'hidden'] },
        title: str,
        text: str,
        publishAt: nullable(date),
        publishedAt: nullable(date),
        createdAt: date,
      }),
    );
    await db.collection('cp_posts').createIndexes([
      { key: { tenantId: 1, state: 1, publishedAt: -1, _id: -1 }, name: 'newest' },
      { key: { tenantId: 1, communityIds: 1, publishedAt: -1 }, name: 'in_a_community' },
      { key: { tenantId: 1, state: 1, publishAt: 1 }, name: 'due' },
      { key: { tenantId: 1, 'tell.state': 1 }, name: 'to_tell' },
    ]);
    await ensureCollection(
      db,
      'cp_media',
      tenantScoped(['kind', 'mimeType', 'size', 'createdAt'], {
        kind: str,
        mimeType: str,
        size: int,
        createdAt: date,
      }),
    );
    await db.collection('cp_media').createIndex({ tenantId: 1, postId: 1 }, { name: 'of_a_post' });
    // One line per member and post: seen, reaction, saved, pinned.
    await ensureCollection(
      db,
      'cp_marks',
      tenantScoped(['postId', 'userId', 'seenAt'], { postId: str, userId: str, seenAt: date }),
    );
    await db.collection('cp_marks').createIndexes([
      { key: { tenantId: 1, postId: 1, userId: 1 }, name: 'one', unique: true },
      { key: { tenantId: 1, userId: 1, savedAt: -1 }, name: 'saved' },
      { key: { tenantId: 1, userId: 1, pinnedAt: -1 }, name: 'pinned' },
    ]);
    await ensureCollection(
      db,
      'cp_comments',
      tenantScoped(['postId', 'authorId', 'text', 'createdAt'], {
        postId: str,
        authorId: str,
        text: str,
        createdAt: date,
      }),
    );
    await db.collection('cp_comments').createIndexes([
      { key: { tenantId: 1, postId: 1, _id: -1 }, name: 'under_a_post' },
      { key: { tenantId: 1, authorId: 1, createdAt: -1 }, name: 'by' },
    ]);
    // What a member follows or doesn't want to hear about. Nobody else ever sees it.
    await ensureCollection(db, 'cp_members', tenantScoped(['userId'], { userId: str }));
    await db
      .collection('cp_members')
      .createIndex({ tenantId: 1, userId: 1 }, { name: 'one', unique: true });
    await ensureCollection(db, 'cp_settings', tenantScoped([], {}));
    // A comment under one can be reported.
    await ensureCollection(
      db,
      'network_reports',
      tenantScoped(['reporterId', 'targetType', 'targetId', 'reason', 'status', 'createdAt'], {
        reporterId: str,
        targetType: {
          enum: [
            'user',
            'status',
            'community',
            'message',
            'post',
            'comment',
            'live',
            'live_comment',
            'job',
            'job_comment',
            'cpost_comment',
          ],
        },
        targetId: str,
        reason: str,
        status: { enum: ['open', 'actioned', 'dismissed'] },
        createdAt: date,
      }),
    );
  },
};
