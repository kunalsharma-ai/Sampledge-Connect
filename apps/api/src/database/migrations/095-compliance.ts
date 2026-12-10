import type { Migration } from './runner.js';

/**
 * Security & Compliance (docs/compliance.md): the encrypted archive and its chain state,
 * legal holds, backups, evidence exports, compliance roles, incidents, console legal requests,
 * and the audit-log hash chain. Existing audit entries are queued for sealing.
 */
export const complianceMigration: Migration = {
  id: '095-compliance',
  async up(db) {
    await db.collection('compliance_archive').createIndexes([
      { key: { tenantId: 1, conversationId: 1, seq: 1 }, name: 'chain', unique: true },
      { key: { tenantId: 1, messageId: 1, seq: 1 }, name: 'message_versions' },
      { key: { tenantId: 1, senderId: 1, conversationId: 1 }, name: 'by_sender' },
      { key: { tenantId: 1, keyVersion: 1 }, name: 'by_key' },
      { key: { tenantId: 1, capturedAt: 1 }, name: 'by_capture' },
    ]);
    await db
      .collection('compliance_archive_state')
      .createIndex({ tenantId: 1, conversationId: 1 }, { unique: true, name: 'conversation' });
    await db
      .collection('compliance_grants')
      .createIndex({ tenantId: 1, userId: 1 }, { unique: true });
    await db.collection('compliance_policies').createIndex({ tenantId: 1 }, { unique: true });
    await db
      .collection('legal_holds')
      .createIndexes([{ key: { tenantId: 1, status: 1, createdAt: -1 } }, { key: { status: 1 } }]);
    await db
      .collection('compliance_backup_runs')
      .createIndexes([{ key: { tenantId: 1, startedAt: -1 } }, { key: { expiresAt: 1 } }]);
    await db.collection('compliance_restores').createIndex({ tenantId: 1, at: -1 });
    await db
      .collection('evidence_exports')
      .createIndexes([
        { key: { tenantId: 1, requestedAt: -1 } },
        { key: { status: 1, expiresAt: 1 } },
      ]);
    await db.collection('security_incidents').createIndex({ tenantId: 1, detectedAt: -1 });
    await db
      .collection('legal_requests')
      .createIndexes([{ key: { createdAt: -1 } }, { key: { tenantId: 1, createdAt: -1 } }]);
    await db
      .collection('platform_legal_grants')
      .createIndex({ tenantId: 1, userId: 1 }, { unique: true });
    // Audit hash chain: queue every existing entry for sealing, and find unsealed ones fast.
    const audit = db.collection('audit_logs');
    await audit.updateMany({ sealed: { $exists: false } }, { $set: { sealed: false } });
    await audit.createIndexes([
      {
        key: { tenantId: 1, chainSeq: 1 },
        name: 'audit_chain',
        partialFilterExpression: { sealed: true },
      },
      {
        key: { tenantId: 1, at: 1, _id: 1 },
        name: 'audit_unsealed',
        partialFilterExpression: { sealed: false },
      },
    ]);
  },
};
