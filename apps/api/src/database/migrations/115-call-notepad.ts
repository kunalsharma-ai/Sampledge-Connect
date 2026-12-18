import type { Migration } from './runner.js';

/**
 * Call notepad, live transcript and encrypted call text (docs/call-records.md): live transcript
 * lines per record, and the blind search indexes of sealed notes and transcripts.
 */
export const callNotepadMigration: Migration = {
  id: '115-call-notepad',
  async up(db) {
    await db.collection('call_live_lines').createIndexes([
      { key: { tenantId: 1, recordId: 1, atMs: 1 }, name: 'by_record' },
      { key: { tenantId: 1, callId: 1 }, name: 'by_call' },
    ]);
    await db
      .collection('call_notes')
      .createIndexes([{ key: { tenantId: 1, words: 1 }, name: 'words', sparse: true }]);
    await db
      .collection('call_transcripts')
      .createIndexes([{ key: { tenantId: 1, words: 1 }, name: 'words', sparse: true }]);
  },
};
