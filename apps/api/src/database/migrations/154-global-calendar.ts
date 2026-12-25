import type { Migration } from './runner.js';

/** Shared events, what people do with them, and their files (docs/global-calendar.md). */
export const globalCalendarMigration: Migration = {
  id: '154-global-calendar',
  async up(db) {
    await db.collection('world_events').createIndexes([
      // The calendar and Discover: by audience, soonest first; `nextStart` is null when it is over.
      { key: { scope: 1, status: 1, nextStart: 1 }, name: 'by_scope' },
      { key: { scope: 1, status: 1, score: -1 }, name: 'by_score' },
      { key: { tenantId: 1, scope: 1, lastAt: 1 }, name: 'by_tenant' },
      { key: { userIds: 1, lastAt: 1 }, name: 'by_invited' },
      { key: { ownerId: 1, lastAt: 1 }, name: 'by_owner' },
      // Repeating events whose current day is over move on to the next one.
      {
        key: { nextEnd: 1 },
        name: 'to_roll',
        partialFilterExpression: { nextEnd: { $type: 'date' } },
      },
    ]);
    await db.collection('world_event_people').createIndexes([
      { key: { eventId: 1, userId: 1 }, name: 'person', unique: true },
      { key: { userId: 1, updatedAt: -1 }, name: 'mine' },
      { key: { eventId: 1, answer: 1, updatedAt: 1 }, name: 'answers' },
      {
        key: { nextRemindAt: 1 },
        name: 'remind_due',
        partialFilterExpression: { nextRemindAt: { $type: 'date' } },
      },
    ]);
    await db
      .collection('world_event_comments')
      .createIndex({ eventId: 1, createdAt: -1 }, { name: 'by_event' });
    await db.collection('world_event_reports').createIndexes([
      { key: { eventId: 1, userId: 1 }, name: 'once', unique: true },
      { key: { openAt: 1 }, name: 'open', partialFilterExpression: { openAt: { $type: 'date' } } },
    ]);
    await db.collection('world_follows').createIndexes([
      { key: { userId: 1, organizerId: 1 }, name: 'pair', unique: true },
      { key: { organizerId: 1 }, name: 'followers' },
    ]);
    await db.collection('calendar_files').createIndexes([
      { key: { eventId: 1 }, name: 'by_event' },
      { key: { userId: 1, createdAt: -1 }, name: 'by_person' },
    ]);
  },
};
