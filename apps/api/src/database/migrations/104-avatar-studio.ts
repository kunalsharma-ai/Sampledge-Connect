import type { Migration } from './runner.js';

/** Avatar Studio (docs/avatar-studio.md): one document per person. */
export const avatarStudioMigration: Migration = {
  id: '104-avatar-studio',
  async up(db) {
    await db
      .collection('avatar_studios')
      .createIndexes([{ key: { tenantId: 1, userId: 1 }, name: 'one_per_person', unique: true }]);
  },
};
