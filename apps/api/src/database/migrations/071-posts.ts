import type { Migration } from './runner.js';
import { date, ensureCollection, int, nullable, str, tenantScoped } from './001-initial.js';

const strArr = { bsonType: 'array', items: str };

/**
 * Posts (docs/posts.md): posts, reactions, comments (with one level of replies), comment likes,
 * reposts and saves, all in the network tenant. Also lets the notifications collection hold
 * any kind: the API validates kinds with the contract, so new kinds don't need a migration.
 */
export const postsMigration: Migration = {
  id: '071-posts',
  async up(db) {
    await ensureCollection(
      db,
      'posts',
      tenantScoped(
        ['authorId', 'clientPostId', 'format', 'status', 'text', 'audience', 'createdAt'],
        {
          authorId: str,
          clientPostId: str,
          format: {
            enum: [
              'text',
              'photo',
              'carousel',
              'video',
              'reel',
              'audio',
              'document',
              'link',
              'article',
              'poll',
              'event',
              'celebration',
            ],
          },
          status: { enum: ['draft', 'scheduled', 'published', 'failed'] },
          title: { bsonType: 'string', maxLength: 200 },
          text: { bsonType: 'string', maxLength: 40000 },
          media: { bsonType: 'array', maxItems: 10 },
          coverId: nullable(str),
          link: nullable(str),
          hashtags: strArr,
          mentionIds: strArr,
          audience: { enum: ['public', 'followers', 'connections', 'selected', 'only_me'] },
          userIds: strArr,
          controls: { bsonType: 'object' },
          quoteOf: nullable(str),
          pinnedAt: nullable(date),
          archivedAt: nullable(date),
          publishAt: nullable(date),
          feedKey: nullable(str),
          createdAt: date,
          editedAt: nullable(date),
        },
      ),
    );
    await db.collection('posts').createIndexes([
      { key: { tenantId: 1, clientPostId: 1 }, name: 'client_id', unique: true },
      { key: { tenantId: 1, authorId: 1, feedKey: -1 }, name: 'by_author' },
      { key: { tenantId: 1, authorId: 1, status: 1, _id: -1 }, name: 'by_author_status' },
      { key: { tenantId: 1, audience: 1, feedKey: -1 }, name: 'discover' },
      { key: { tenantId: 1, hashtags: 1, feedKey: -1 }, name: 'by_tag' },
      { key: { tenantId: 1, mentionIds: 1, feedKey: -1 }, name: 'by_mention' },
      { key: { tenantId: 1, quoteOf: 1 }, name: 'by_quote' },
      // The scheduler's sweep.
      {
        key: { status: 1, publishAt: 1 },
        name: 'due',
        partialFilterExpression: { status: 'scheduled' },
      },
    ]);

    await ensureCollection(
      db,
      'post_poll_votes',
      tenantScoped(['postId', 'userId', 'options', 'createdAt'], {
        postId: str,
        userId: str,
        options: { bsonType: 'array', items: int },
        createdAt: date,
      }),
    );
    await db
      .collection('post_poll_votes')
      .createIndexes([{ key: { tenantId: 1, postId: 1, userId: 1 }, name: 'one', unique: true }]);

    await ensureCollection(
      db,
      'post_hashtag_sets',
      tenantScoped(['userId', 'name', 'tags', 'updatedAt'], {
        userId: str,
        name: str,
        category: str,
        tags: strArr,
        updatedAt: date,
      }),
    );
    await db
      .collection('post_hashtag_sets')
      .createIndexes([{ key: { tenantId: 1, userId: 1, name: 1 }, name: 'one', unique: true }]);

    await ensureCollection(
      db,
      'post_reactions',
      tenantScoped(['postId', 'userId', 'authorId', 'reaction', 'createdAt'], {
        postId: str,
        userId: str,
        authorId: str,
        reaction: { enum: ['like', 'love', 'celebrate', 'support', 'insightful', 'funny'] },
        createdAt: date,
      }),
    );
    await db.collection('post_reactions').createIndexes([
      { key: { tenantId: 1, postId: 1, userId: 1 }, name: 'one', unique: true },
      { key: { tenantId: 1, postId: 1, createdAt: -1 }, name: 'by_post' },
      { key: { tenantId: 1, userId: 1 }, name: 'by_user' },
    ]);

    await ensureCollection(
      db,
      'post_comments',
      tenantScoped(['postId', 'postAuthorId', 'clientCommentId', 'authorId', 'text', 'createdAt'], {
        postId: str,
        postAuthorId: str,
        clientCommentId: str,
        parentId: nullable(str),
        authorId: str,
        text: { bsonType: 'string', maxLength: 1250 },
        mentionIds: strArr,
        likeCount: int,
        replyCount: int,
        createdAt: date,
        editedAt: nullable(date),
      }),
    );
    await db.collection('post_comments').createIndexes([
      { key: { tenantId: 1, clientCommentId: 1 }, name: 'client_id', unique: true },
      { key: { tenantId: 1, postId: 1, parentId: 1, _id: 1 }, name: 'by_post' },
      { key: { tenantId: 1, authorId: 1 }, name: 'by_author' },
    ]);

    await ensureCollection(
      db,
      'post_comment_likes',
      tenantScoped(['commentId', 'postId', 'userId', 'createdAt'], {
        commentId: str,
        postId: str,
        userId: str,
        createdAt: date,
      }),
    );
    await db.collection('post_comment_likes').createIndexes([
      { key: { tenantId: 1, commentId: 1, userId: 1 }, name: 'one', unique: true },
      { key: { tenantId: 1, postId: 1 }, name: 'by_post' },
    ]);

    for (const name of ['post_reposts', 'post_saves'] as const) {
      await ensureCollection(
        db,
        name,
        tenantScoped(['postId', 'userId', 'createdAt'], {
          postId: str,
          userId: str,
          createdAt: date,
        }),
      );
      await db.collection(name).createIndexes([
        { key: { tenantId: 1, postId: 1, userId: 1 }, name: 'one', unique: true },
        { key: { tenantId: 1, userId: 1, _id: -1 }, name: 'by_user' },
      ]);
    }

    // Posts and comments can be reported.
    await ensureCollection(
      db,
      'network_reports',
      tenantScoped(['reporterId', 'targetType', 'targetId', 'reason', 'status', 'createdAt'], {
        reporterId: str,
        targetType: { enum: ['user', 'status', 'community', 'message', 'post', 'comment'] },
        targetId: str,
        reason: str,
        status: { enum: ['open', 'actioned', 'dismissed'] },
        createdAt: date,
      }),
    );

    // Any notification kind (the contract validates it). Same idea as the follow-requests
    // migration, so whichever runs first leaves the same validator.
    await ensureCollection(
      db,
      'notifications',
      tenantScoped(['userId', 'kind', 'messageId', 'actorId', 'preview', 'createdAt'], {
        userId: str,
        kind: str,
        conversationId: nullable(str),
        messageId: str,
        actorId: str,
        postId: nullable(str),
        preview: { bsonType: 'string', maxLength: 200 },
        createdAt: date,
        readAt: nullable(date),
      }),
    );
  },
};
