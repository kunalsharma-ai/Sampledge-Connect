import type { Migration } from './runner.js';

/** Partner support conversations (docs/sampcrew-partner.md → Support conversations): one per partner question. */
export const partnerConversationsMigration: Migration = {
  id: '142-partner-conversations',
  async up(db) {
    await db
      .collection('partner_conversations')
      .createIndexes([
        { key: { partnerId: 1, tenantId: 1, ref: 1 }, name: 'by_ref', unique: true },
      ]);
  },
};
