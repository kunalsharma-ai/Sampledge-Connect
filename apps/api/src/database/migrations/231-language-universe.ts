import type { Migration } from './runner.js';

/** Language Universe (docs/language-universe.md → Data). */
export const languageUniverseMigration: Migration = {
  id: '231-language-universe',
  async up(db) {
    const entries = db.collection('lu_entries');
    await entries.createIndex({ lang: 1, kind: 1, key: 1 }, { name: 'list' });
    await entries.createIndex({ state: 1, updatedAt: -1 }, { name: 'todo' });
    await db.collection('lu_audio').createIndex({ entry: 1, ok: 1 }, { name: 'of' });
    await db.collection('lu_reports').createIndex({ open: -1, createdAt: -1 }, { name: 'open' });
    await db.collection('lu_reports').createIndex({ owner: 1, createdAt: -1 }, { name: 'by' });
    await db.collection('lu_log').createIndex({ at: -1 }, { name: 'new' });
    await db.collection('lu_me').createIndex({ updatedAt: -1 }, { name: 'active' });
    await db.collection('lu_cards').createIndex({ owner: 1, lang: 1, due: 1 }, { name: 'due' });
    await db.collection('lu_rounds').createIndex({ owner: 1, createdAt: -1 }, { name: 'mine' });
    await db
      .collection('lu_rounds')
      .createIndex({ createdAt: 1 }, { name: 'gone', expireAfterSeconds: 3 * 86_400 });
  },
};
