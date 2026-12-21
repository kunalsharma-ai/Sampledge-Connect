import type { Migration } from './runner.js';

/** Avatar reactions (docs/avatar-studio.md): daily send counts behind the Trending tab. */
export const avatarReactionsMigration: Migration = {
  id: '132-avatar-reactions',
  async up(db) {
    await db
      .collection('avatar_sticker_stats')
      .createIndexes([
        { key: { tenantId: 1, day: 1, sticker: 1 }, name: 'one_per_day', unique: true },
      ]);
  },
};
