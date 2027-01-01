import type { Migration } from './runner.js';

/** The newest published terms, offers and privacy texts (docs/legal-texts.md). */
export const legalTextsMigration: Migration = {
  id: '241-legal-texts',
  async up(db) {
    await db.collection('legal_texts').createIndex({ version: -1 }, { name: 'newest' });
  },
};
