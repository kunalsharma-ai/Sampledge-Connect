import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';

/**
 * Live calendar (docs/calendar.md → Personal booking link): one personal link per person,
 * files clients attach to a booking, outside calendars read by their iCal address, and busy
 * blocks those calendars create (source `feed`).
 */
export const liveCalendarMigration: Migration = {
  id: '095-live-calendar',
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
        source: { enum: ['manual', 'sampforce', 'feed'] },
        sampforceBlockId: nullable(str),
        feedId: nullable(str),
        createdBy: nullable(str),
        createdAt: date,
        updatedAt: date,
      }),
    );
    await db
      .collection('calendar_blocks')
      .createIndex(
        { tenantId: 1, feedId: 1 },
        { name: 'by_feed', partialFilterExpression: { feedId: { $type: 'string' } } },
      );

    await ensureCollection(
      db,
      'booking_profiles',
      tenantScoped(['userId', 'handle', 'enabled', 'createdAt', 'updatedAt'], {
        userId: str,
        handle: { bsonType: 'string', pattern: '^[a-z0-9-]{3,40}$' },
        enabled: { bsonType: 'bool' },
        intro: { bsonType: 'string', maxLength: 600 },
        pageIds: { bsonType: 'array', maxItems: 12, items: str },
        createdAt: date,
        updatedAt: date,
      }),
    );
    await db.collection('booking_profiles').createIndexes([
      { key: { handle: 1 }, name: 'unique_handle', unique: true },
      { key: { tenantId: 1, userId: 1 }, name: 'one_per_person', unique: true },
    ]);

    await ensureCollection(
      db,
      'booking_files',
      tenantScoped(['bookingPageId', 'fileName', 'mimeType', 'sizeBytes', 'createdAt'], {
        bookingPageId: str,
        meetingId: nullable(str),
        fileName: { bsonType: 'string', maxLength: 200 },
        mimeType: str,
        sizeBytes: { bsonType: ['int', 'long'], minimum: 1 },
        storageKey: nullable(str),
        createdAt: date,
      }),
    );
    await db.collection('booking_files').createIndexes([
      { key: { tenantId: 1, meetingId: 1 }, name: 'by_meeting' },
      // Files never used in a booking are removed after a day.
      { key: { meetingId: 1, createdAt: 1 }, name: 'unclaimed' },
    ]);

    await ensureCollection(
      db,
      'calendar_feeds',
      tenantScoped(['userId', 'provider', 'url', 'status', 'createdAt'], {
        userId: str,
        provider: { enum: ['google', 'outlook', 'apple', 'other'] },
        name: { bsonType: 'string', maxLength: 60 },
        /** Sealed (SETTINGS_ENCRYPTION_KEY): the address is a secret. */
        url: str,
        addressHint: str,
        status: { enum: ['ok', 'error', 'pending'] },
        error: nullable(str),
        lastSyncAt: nullable(date),
        nextSyncAt: nullable(date),
        busyCount: { bsonType: ['int', 'long'] },
        createdAt: date,
      }),
    );
    await db.collection('calendar_feeds').createIndexes([
      { key: { tenantId: 1, userId: 1 }, name: 'by_person' },
      { key: { nextSyncAt: 1 }, name: 'due' },
    ]);
  },
};
