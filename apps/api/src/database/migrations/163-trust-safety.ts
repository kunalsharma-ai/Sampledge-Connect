import type { Migration } from './runner.js';

/**
 * Trust & Safety (docs/safety.md): appeals get the new statuses and a conversation, and the
 * collections for appeal links, appeal files and allowed texts. Nobody's standing changes:
 * violations from before don't count towards the three stages, running suspensions keep their end.
 */
export const trustSafetyMigration: Migration = {
  id: '163-trust-safety',
  async up(db) {
    const appeals = db.collection('safety_appeals');
    await appeals.updateMany({ thread: { $exists: false } }, [
      {
        $set: {
          status: {
            $switch: {
              branches: [
                { case: { $eq: ['$status', 'pending'] }, then: 'submitted' },
                { case: { $eq: ['$status', 'accepted'] }, then: 'approved' },
              ],
              default: '$status',
            },
          },
          updatedAt: { $ifNull: ['$decidedAt', '$createdAt'] },
          thread: [
            {
              at: '$createdAt',
              from: 'person',
              by: '',
              text: { $ifNull: ['$message', ''] },
              files: [],
            },
          ],
        },
      },
    ]);
    // Points were a score; now they count violations, and the earlier ones don't count.
    await db
      .collection('safety_accounts')
      .updateMany({ lock: { $exists: false } }, { $set: { points: 0 } });
    await db
      .collection('safety_accounts')
      .createIndexes([{ key: { 'lock.until': 1 }, name: 'by_lock_end', sparse: true }]);
    await db
      .collection('safety_violations')
      .createIndexes([{ key: { tenantId: 1, userId: 1, strike: 1, at: -1 }, name: 'by_strike' }]);
    await db
      .collection('safety_tokens')
      .createIndexes([{ key: { expiresAt: 1 }, name: 'ttl', expireAfterSeconds: 0 }]);
    await db
      .collection('safety_releases')
      .createIndexes([{ key: { expiresAt: 1 }, name: 'ttl', expireAfterSeconds: 0 }]);
    await db
      .collection('safety_appeal_files')
      .createIndexes([{ key: { appealId: 1, createdAt: 1 }, name: 'by_appeal' }]);
    await db.collection('partner_safety_outbox').createIndexes([
      { key: { status: 1, nextAttemptAt: 1 }, name: 'by_due' },
      { key: { partnerId: 1, status: 1 }, name: 'by_partner' },
    ]);
  },
};
