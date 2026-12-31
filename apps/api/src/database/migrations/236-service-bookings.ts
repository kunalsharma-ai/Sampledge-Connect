import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';

/** Business → Bookings (docs/bookings.md). A booking also keeps the time in its person's calendar. */
export const serviceBookingsMigration: Migration = {
  id: '236-service-bookings',
  async up(db) {
    await ensureCollection(
      db,
      'calendar_blocks',
      tenantScoped(['startsAt', 'endsAt', 'allDay', 'title', 'source', 'createdAt', 'updatedAt'], {
        userId: nullable(str),
        startsAt: date,
        endsAt: date,
        allDay: { bsonType: 'bool' },
        title: { bsonType: 'string', maxLength: 300 },
        source: { enum: ['manual', 'sampforce', 'feed', 'business'] },
        sampforceBlockId: nullable(str),
        feedId: nullable(str),
        serviceBookingId: nullable(str),
        createdBy: nullable(str),
        createdAt: date,
        updatedAt: date,
      }),
    );
    await db.collection('calendar_blocks').createIndex(
      { tenantId: 1, serviceBookingId: 1 },
      {
        name: 'by_service_booking',
        unique: true,
        partialFilterExpression: { serviceBookingId: { $gt: '' } },
      },
    );
    // Migration 234 made these in a form exact lookups can't use (docs/monitoring.md).
    for (const f of ['birthday', 'anniversary']) {
      await db
        .collection('crm_contacts')
        .createIndex(
          { tenantId: 1, [f]: 1 },
          { name: `of_${f}`, partialFilterExpression: { [f]: { $gt: '' } } },
        );
      if (await db.collection('crm_contacts').indexExists(`by_${f}`))
        await db.collection('crm_contacts').dropIndex(`by_${f}`);
    }
    await db.collection('booking_desks').createIndexes([
      { key: { tenantId: 1 }, name: 'one_per_workspace', unique: true },
      { key: { slug: 1 }, name: 'by_address', unique: true },
    ]);
    await db
      .collection('bookable_services')
      .createIndex({ tenantId: 1, createdAt: 1 }, { name: 'list' });
    await db.collection('service_bookings').createIndexes([
      { key: { tenantId: 1, number: -1 }, name: 'number', unique: true },
      { key: { tenantId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, startsAt: 1 }, name: 'by_time' },
      { key: { tenantId: 1, status: 1, startsAt: 1 }, name: 'by_status' },
      { key: { tenantId: 1, contactId: 1, startsAt: -1 }, name: 'of_contact' },
      { key: { personId: 1, startsAt: -1 }, name: 'of_person' },
      {
        key: { remindAt: 1 },
        name: 'to_remind',
        partialFilterExpression: { remindAt: { $type: 'date' } },
      },
    ]);
  },
};
