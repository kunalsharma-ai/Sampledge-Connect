import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str } from './001-initial.js';

/**
 * Plan expiry (docs/plan-expiry.md). platform_settings gains `plan-expiry` (the Console Admin's default rules);
 * plan_expiry_events records each stage once per organization and end date, so reminders, emails and audit entries
 * are never sent twice, however many servers run the sweep.
 */
export const planExpiryMigration: Migration = {
  id: '151-plan-expiry',
  async up(db) {
    await ensureCollection(db, 'platform_settings', {
      bsonType: 'object',
      required: ['_id', 'updatedAt'],
      properties: {
        _id: {
          enum: [
            'permissions',
            'activity',
            'content',
            'signup',
            'storage',
            'game-rewards',
            'safety',
            'health-alerts',
            'maintenance',
            'engagement',
            'plan-expiry',
          ],
        },
        content: { bsonType: ['object', 'null'] },
        storage: { bsonType: ['object', 'null'] },
        gameRewards: { bsonType: 'array', items: { bsonType: 'object' } },
        engagement: { bsonType: 'array', items: { bsonType: 'object' } },
        protectedWindows: { bsonType: 'array', items: { bsonType: 'object' } },
        safety: { bsonType: ['object', 'null'] },
        healthAlerts: { bsonType: ['object', 'null'] },
        maintenance: { bsonType: ['object', 'null'] },
        planExpiry: { bsonType: ['object', 'null'] },
        version: { bsonType: ['int', 'long', 'double'] },
        workspaceSignup: { bsonType: 'bool' },
        updatedAt: date,
        updatedBy: nullable(str),
      },
    });
    await ensureCollection(db, 'plan_expiry_events', {
      bsonType: 'object',
      required: ['_id', 'tenantId', 'key', 'kind', 'at'],
      properties: {
        _id: str,
        tenantId: str,
        key: str,
        kind: { enum: ['reminder', 'expired', 'locked', 'renewed'] },
        endsAt: { bsonType: ['date', 'null'] },
        at: date,
      },
    });
    await db.collection('plan_expiry_events').createIndexes([
      { key: { tenantId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, at: -1 }, name: 'recent' },
    ]);
    await db
      .collection('tenants')
      .createIndex(
        { 'partnerPlan.endsAt': 1 },
        {
          name: 'partner_plan_end',
          partialFilterExpression: { 'partnerPlan.endsAt': { $type: 'date' } },
        },
      );
  },
};
