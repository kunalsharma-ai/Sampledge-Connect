import type { Migration } from './runner.js';

/** Business → Loyalty & Feedback (docs/loyalty.md). */
export const loyaltyMigration: Migration = {
  id: '238-loyalty',
  async up(db) {
    await db.collection('loyalty_programs').createIndexes([
      { key: { tenantId: 1 }, name: 'one_per_workspace', unique: true },
      { key: { slug: 1 }, name: 'by_address', unique: true },
    ]);
    await db.collection('loyalty_members').createIndexes([
      { key: { tenantId: 1, contactId: 1 }, name: 'of_contact', unique: true },
      { key: { tenantId: 1, code: 1 }, name: 'by_code', unique: true },
      { key: { tenantId: 1, earned: -1 }, name: 'list' },
      {
        key: { personId: 1 },
        name: 'of_person',
        partialFilterExpression: { personId: { $gt: '' } },
      },
    ]);
    await db.collection('loyalty_entries').createIndexes([
      { key: { tenantId: 1, memberId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, memberId: 1, at: -1 }, name: 'history' },
      { key: { tenantId: 1, at: 1 }, name: 'by_time' },
    ]);
    await db.collection('loyalty_claims').createIndexes([
      { key: { tenantId: 1, memberId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, state: 1, at: 1 }, name: 'to_hand_over' },
    ]);
    await db.collection('business_feedback').createIndexes([
      {
        key: { tenantId: 1, about: 1, refId: 1 },
        name: 'asked_once',
        unique: true,
        partialFilterExpression: { refId: { $gt: '' } },
      },
      { key: { tenantId: 1, answeredAt: -1 }, name: 'answers' },
      { key: { tenantId: 1, contactId: 1, sentAt: -1 }, name: 'of_contact' },
      {
        key: { sendAt: 1 },
        name: 'to_send',
        partialFilterExpression: { sendAt: { $type: 'date' } },
      },
    ]);
    // What changed since the last look.
    for (const c of ['shop_orders', 'service_bookings'])
      await db.collection(c).createIndex({ tenantId: 1, updatedAt: 1 }, { name: 'by_change' });
    await db
      .collection('external_conversations')
      .createIndex({ tenantId: 1, resolvedAt: 1 }, { name: 'by_resolved' });
  },
};
