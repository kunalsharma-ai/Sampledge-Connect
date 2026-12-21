import type { Migration } from './runner.js';

/**
 * GIF safety (docs/gifs.md → Safety): reported GIFs and GIFs a workspace blocked, plus an index
 * so "Popular in your workspace" reads only recent GIF messages.
 */
export const gifSafetyMigration: Migration = {
  id: '131-gif-safety',
  async up(db) {
    await db.collection('gif_reports').createIndexes([
      { key: { tenantId: 1, gifId: 1, reporterId: 1 }, name: 'one_per_reporter', unique: true },
      { key: { tenantId: 1, status: 1, createdAt: -1 }, name: 'by_status' },
    ]);
    await db.collection('gif_blocks').createIndexes([
      { key: { tenantId: 1, gifId: 1 }, name: 'one_per_gif', unique: true },
      { key: { tenantId: 1, blockedAt: -1 }, name: 'newest' },
    ]);
    await db.collection('messages').createIndex(
      { tenantId: 1, 'metadata.gif.source': 1, createdAt: -1 },
      {
        name: 'gif_messages',
        partialFilterExpression: { 'metadata.gif.source': { $exists: true } },
      },
    );
  },
};
