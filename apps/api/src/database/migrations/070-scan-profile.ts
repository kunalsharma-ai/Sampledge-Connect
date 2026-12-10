import type { Migration } from './runner.js';
import { date, ensureCollection, int, nullable, str, tenantScoped } from './001-initial.js';

/**
 * Scan Profile: personal QR cards (`scan_cards`, code unique across all tenants because the
 * public link carries only the code), visit and share events for the owner's insights
 * (`scan_events`, kept 400 days) and the cards each person scanned (`scan_saved`).
 */
export const scanProfileMigration: Migration = {
  id: '070-scan-profile',
  async up(db) {
    await ensureCollection(
      db,
      'scan_cards',
      tenantScoped(
        ['userId', 'code', 'active', 'access', 'show', 'design', 'revision', 'createdAt'],
        {
          userId: str,
          code: { bsonType: 'string', pattern: '^[a-z2-9]{10}$' },
          active: { bsonType: 'bool' },
          access: { enum: ['everyone', 'signed_in'] },
          show: { bsonType: 'object' },
          insights: { bsonType: 'bool' },
          insightDetails: { bsonType: 'bool' },
          message: { bsonType: 'string', maxLength: 300 },
          design: { bsonType: 'object' },
          revision: int,
          createdAt: date,
          updatedAt: date,
        },
      ),
    );
    await db.collection('scan_cards').createIndexes([
      { key: { code: 1 }, name: 'unique_code', unique: true },
      { key: { tenantId: 1, userId: 1 }, name: 'one_per_person', unique: true },
    ]);

    await ensureCollection(
      db,
      'scan_events',
      tenantScoped(['ownerId', 'kind', 'at'], {
        ownerId: str,
        code: str,
        kind: { enum: ['visit', 'share', 'contact'] },
        source: nullable({ enum: ['qr', 'link', 'app'] }),
        channel: nullable(str),
        visitor: nullable(str),
        device: nullable({ enum: ['mobile', 'tablet', 'desktop'] }),
        os: nullable(str),
        region: nullable({ bsonType: 'string', maxLength: 40 }),
        at: date,
      }),
    );
    await db.collection('scan_events').createIndexes([
      { key: { tenantId: 1, ownerId: 1, at: -1 }, name: 'by_owner_time' },
      { key: { at: 1 }, name: 'ttl', expireAfterSeconds: 400 * 86_400 },
    ]);

    await ensureCollection(
      db,
      'scan_saved',
      tenantScoped(['userId', 'code', 'displayName', 'saved', 'scannedAt'], {
        userId: str,
        code: str,
        displayName: { bsonType: 'string', maxLength: 120 },
        headline: nullable(str),
        organizationName: nullable(str),
        avatarUrl: nullable(str),
        saved: { bsonType: 'bool' },
        scannedAt: date,
        count: int,
      }),
    );
    await db.collection('scan_saved').createIndexes([
      { key: { tenantId: 1, userId: 1, code: 1 }, name: 'one_per_card', unique: true },
      { key: { tenantId: 1, userId: 1, scannedAt: -1 }, name: 'recent' },
    ]);
  },
};
