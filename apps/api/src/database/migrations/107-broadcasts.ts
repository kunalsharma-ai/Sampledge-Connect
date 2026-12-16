import type { Migration } from './runner.js';

/**
 * Business → Broadcasts (docs/broadcasts.md): audiences, templates, broadcasts, one row per
 * recipient per run (unique: never two messages to one contact in one run), suppressions.
 */
export const broadcastsMigration: Migration = {
  id: '107-broadcasts',
  async up(db) {
    await db
      .collection('marketing_audiences')
      .createIndexes([{ key: { tenantId: 1, createdAt: -1 }, name: 'by_date' }]);
    await db.collection('marketing_audience_members').createIndexes([
      { key: { tenantId: 1, audienceId: 1, contactId: 1 }, name: 'one_per_list', unique: true },
      { key: { tenantId: 1, contactId: 1 }, name: 'by_contact' },
    ]);
    await db
      .collection('marketing_templates')
      .createIndexes([{ key: { tenantId: 1, channel: 1, updatedAt: -1 }, name: 'by_channel' }]);
    await db.collection('broadcasts').createIndexes([
      { key: { tenantId: 1, updatedAt: -1 }, name: 'by_date' },
      {
        key: { status: 1, nextRunAt: 1 },
        name: 'due',
        partialFilterExpression: { status: { $in: ['scheduled', 'sending'] } },
      },
    ]);
    await db.collection('marketing_sends').createIndexes([
      {
        key: { tenantId: 1, broadcastId: 1, run: 1, contactId: 1 },
        name: 'one_per_contact_per_run',
        unique: true,
      },
      { key: { tenantId: 1, broadcastId: 1, status: 1 }, name: 'by_status' },
      {
        key: { status: 1, dueAt: 1 },
        name: 'due',
        partialFilterExpression: { status: { $in: ['queued', 'sending'] } },
      },
      {
        key: { providerMessageId: 1 },
        name: 'by_provider_id',
        partialFilterExpression: { providerMessageId: { $type: 'string' } },
      },
      { key: { tenantId: 1, contactId: 1, sentAt: -1 }, name: 'frequency' },
      { key: { tenantId: 1, channel: 1, to: 1, sentAt: -1 }, name: 'by_address' },
    ]);
    await db.collection('marketing_suppressions').createIndexes([
      { key: { tenantId: 1, channel: 1, address: 1 }, name: 'one_per_address', unique: true },
      { key: { tenantId: 1, at: -1 }, name: 'by_date' },
    ]);
    await db.collection('marketing_settings').createIndexes([
      { key: { tenantId: 1 }, name: 'one_per_workspace', unique: true },
      { key: { webhookKey: 1 }, name: 'by_webhook_key', unique: true },
    ]);
  },
};
