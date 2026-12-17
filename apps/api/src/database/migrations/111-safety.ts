import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str } from './001-initial.js';

/**
 * Platform safety (docs/safety.md): dictionaries, cases with unique case numbers, account
 * standing, violations, appeals and the safety audit trail. All global (console-owned).
 */
export const safetyMigration: Migration = {
  id: '111-safety',
  async up(db) {
    // platform_settings gains `safety` (console rules, ladder, retention) and its version.
    await ensureCollection(db, 'platform_settings', {
      bsonType: 'object',
      required: ['_id', 'updatedAt'],
      properties: {
        _id: {
          enum: [
            'permissions',
            'activity',
            'content',
            'signup',
            'storage',
            'game-rewards',
            'safety',
          ],
        },
        content: { bsonType: ['object', 'null'] },
        storage: { bsonType: ['object', 'null'] },
        gameRewards: { bsonType: 'array', items: { bsonType: 'object' } },
        safety: { bsonType: ['object', 'null'] },
        version: { bsonType: ['int', 'long', 'double'] },
        workspaceSignup: { bsonType: 'bool' },
        updatedAt: date,
        updatedBy: nullable(str),
      },
    });
    await db.collection('safety_terms').createIndexes([
      { key: { tenantId: 1, language: 1, key: 1 }, name: 'by_key' },
      { key: { category: 1, language: 1 }, name: 'by_category' },
    ]);
    await db.collection('safety_cases').createIndexes([
      { key: { caseNo: 1 }, name: 'case_no', unique: true },
      { key: { targetKey: 1, status: 1 }, name: 'by_target' },
      { key: { status: 1, priority: 1, createdAt: -1 }, name: 'by_queue' },
      { key: { 'subject.tenantId': 1, 'subject.userId': 1, createdAt: -1 }, name: 'by_subject' },
      { key: { evidenceExpiresAt: 1 }, name: 'by_evidence_expiry', sparse: true },
    ]);
    await db.collection('safety_accounts').createIndexes([
      { key: { email: 1 }, name: 'by_email' },
      { key: { updatedAt: -1 }, name: 'by_updated' },
    ]);
    await db.collection('safety_violations').createIndexes([
      { key: { tenantId: 1, userId: 1, at: -1 }, name: 'by_person' },
      { key: { at: -1 }, name: 'by_date' },
      { key: { decision: 1, at: -1 }, name: 'by_decision' },
    ]);
    await db.collection('safety_appeals').createIndexes([
      { key: { appealNo: 1 }, name: 'appeal_no', unique: true },
      { key: { status: 1, createdAt: -1 }, name: 'by_status' },
      { key: { tenantId: 1, userId: 1, createdAt: -1 }, name: 'by_person' },
    ]);
    await db.collection('safety_audit').createIndexes([
      { key: { at: -1 }, name: 'by_date' },
      { key: { caseNo: 1 }, name: 'by_case' },
      { key: { 'subject.tenantId': 1, 'subject.userId': 1, at: -1 }, name: 'by_subject' },
    ]);
  },
};
