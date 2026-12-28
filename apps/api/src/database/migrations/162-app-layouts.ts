import type { Migration } from './runner.js';

/** What the full SampConnect shows per connected app (docs/app-layout.md). */
export const appLayoutsMigration: Migration = {
  id: '162-app-layouts',
  async up(db) {
    await db.collection('app_layouts').createIndex({ app: 1 }, { name: 'by_app' });
  },
};
