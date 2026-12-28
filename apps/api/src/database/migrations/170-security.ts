import type { Migration } from './runner.js';

/** Malware and link protection (docs/security.md): records, verdicts, rulings and the queue. */
export const securityMigration: Migration = {
  id: '170-security',
  async up(db) {
    await db.collection('security_threats').createIndexes([
      { key: { tenantId: 1, _id: -1 }, name: 'by_workspace' },
      { key: { tenantId: 1, userId: 1, _id: -1 }, name: 'by_person' },
      { key: { key: 1, tenantId: 1, userId: 1 }, name: 'by_subject' },
      { key: { ref: 1 }, name: 'by_ref', unique: true },
      { key: { status: 1, _id: -1 }, name: 'by_status' },
      { key: { at: 1 }, name: 'by_time' },
      {
        key: { 'quarantine.until': 1 },
        name: 'quarantine',
        partialFilterExpression: { 'quarantine.until': { $type: 'date' } },
      },
    ]);
    await db
      .collection('security_files')
      // A year without being seen again: forgotten, and checked from the start next time.
      .createIndexes([{ key: { at: 1 }, name: 'ttl', expireAfterSeconds: 365 * 86_400 }]);
    await db
      .collection('security_links')
      .createIndexes([{ key: { expiresAt: 1 }, name: 'ttl', expireAfterSeconds: 0 }]);
    await db
      .collection('security_days')
      .createIndexes([{ key: { tenantId: 1, day: 1 }, name: 'by_workspace' }]);
    await db.collection('security_pending').createIndexes([
      { key: { nextAt: 1 }, name: 'due' },
      { key: { at: 1 }, name: 'ttl', expireAfterSeconds: 2 * 86_400 },
    ]);
    // Taking a file back finds every copy of it.
    await db.collection('attachments').createIndexes([
      {
        key: { sha256: 1 },
        name: 'by_fingerprint',
        partialFilterExpression: { sha256: { $gt: '' } },
      },
    ]);
  },
};
