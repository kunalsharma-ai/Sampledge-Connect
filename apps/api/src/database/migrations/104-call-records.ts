import type { Migration } from './runner.js';

/** Call Recordings & Transcripts (docs/call-records.md). */
export const callRecordsMigration: Migration = {
  id: '104-call-records',
  async up(db) {
    await db.collection('call_records').createIndexes([
      { key: { tenantId: 1, callId: 1 }, name: 'one_per_call', unique: true },
      { key: { tenantId: 1, viewerIds: 1, createdAt: -1 }, name: 'mine' },
      { key: { tenantId: 1, conversationId: 1, createdAt: -1 }, name: 'by_conversation' },
      {
        key: { 'session.lastSeenAt': 1 },
        name: 'sessions',
        partialFilterExpression: { session: { $type: 'object' } },
      },
    ]);
    await db.collection('call_record_uploads').createIndexes([
      { key: { tenantId: 1, fileId: 1 }, name: 'one_per_file', unique: true },
      { key: { lastChunkAt: 1 }, name: 'stale' },
    ]);
    await db.collection('call_transcripts').createIndexes([
      { key: { tenantId: 1, recordId: 1 }, name: 'one_per_record', unique: true },
      { key: { status: 1, runAfter: 1 }, name: 'queue' },
    ]);
    await db.collection('call_notes').createIndexes([
      { key: { tenantId: 1, recordId: 1, createdAt: 1 }, name: 'by_record' },
      { key: { tenantId: 1, authorId: 1, updatedAt: -1 }, name: 'mine' },
      {
        key: { tenantId: 1, authorId: 1, clientId: 1 },
        name: 'client_id',
        unique: true,
        partialFilterExpression: { clientId: { $type: 'string' } },
      },
      {
        key: { remindAt: 1 },
        name: 'due',
        partialFilterExpression: { remindedAt: null, remindAt: { $type: 'date' } },
      },
    ]);
  },
};
