import type { Migration } from './runner.js';

/** Tickets & Help, roles and activity in Business (docs/support-tickets.md, docs/business-roles.md). */
export const supportTicketsMigration: Migration = {
  id: '240-support-tickets',
  async up(db) {
    await db.collection('business_roles').createIndex({ tenantId: 1, name: 1 }, { name: 'list' });
    await db
      .collection('business_access')
      .createIndex({ tenantId: 1, roleId: 1 }, { name: 'role' });
    await db.collection('business_activity').createIndexes([
      { key: { tenantId: 1, at: -1 }, name: 'list' },
      { key: { at: 1 }, name: 'gone', expireAfterSeconds: 365 * 86_400 },
    ]);
    await db.collection('support_desks').createIndexes([
      { key: { tenantId: 1 }, name: 'one_per_workspace', unique: true },
      { key: { slug: 1 }, name: 'by_address', unique: true },
    ]);
    await db.collection('support_tickets').createIndexes([
      { key: { tenantId: 1, number: 1 }, name: 'number', unique: true },
      { key: { tenantId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, status: 1, updatedAt: -1 }, name: 'list' },
      { key: { tenantId: 1, updatedAt: 1, _id: 1 }, name: 'changes' },
      { key: { tenantId: 1, createdAt: 1 }, name: 'made' },
      { key: { tenantId: 1, contactId: 1 }, name: 'contact' },
      { key: { tenantId: 1, 'customer.email': 1 }, name: 'email' },
      { key: { status: 1, dueAt: 1 }, name: 'late' },
      {
        key: { closesAt: 1 },
        name: 'to_close',
        partialFilterExpression: { closesAt: { $gt: new Date(0) } },
      },
    ]);
    await db.collection('support_ticket_messages').createIndexes([
      { key: { tenantId: 1, ticketId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, ticketId: 1, at: 1 }, name: 'history' },
    ]);
    await db.collection('help_articles').createIndex({ tenantId: 1, updatedAt: -1 }, { name: 'list' }); // prettier-ignore
  },
};
