import type { Migration } from './runner.js';

/**
 * Team status moved from Connect to Work (docs/navigation.md). A place the console gave it
 * counted among Connect's sections and would put it at a random spot in Work, so it is cleared;
 * its name and on/off choice stay.
 */
export const teamStatusWorkMigration: Migration = {
  id: '141-team-status-work',
  async up(db) {
    await db
      .collection<{ _id: string; sectionId?: string; order: number | null }>('section_layout')
      .updateMany(
        { $or: [{ _id: 'team-status' }, { sectionId: 'team-status' }], order: { $ne: null } },
        { $set: { order: null } },
      );
  },
};
