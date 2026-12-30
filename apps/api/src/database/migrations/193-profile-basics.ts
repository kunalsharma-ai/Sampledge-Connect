import type { Migration } from './runner.js';

/**
 * Basic information and attributes (docs/profiles.md): who still waits for their panel's answers, and
 * whose profile carries an attribute MADP renamed or closed.
 */
export const profileBasicsMigration: Migration = {
  id: '193-profile-basics',
  async up(db) {
    await db
      .collection('panel_people')
      .createIndex({ basicsAt: 1, state: 1 }, { name: 'basics_wanted' });
    await db.collection('users').createIndexes([
      { key: { 'profileIdentity.primary': 1 }, name: 'attribute_primary', sparse: true },
      { key: { 'profileIdentity.secondary': 1 }, name: 'attribute_secondary', sparse: true },
    ]);
  },
};
