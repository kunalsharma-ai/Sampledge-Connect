import type { Migration } from './runner.js';
import { date, ensureCollection, str, tenantScoped } from './001-initial.js';

/**
 * Workspace admin delegation and the integrations hub (docs/workspace-admins.md,
 * docs/integration-hub.md): member groups, who may use each integration, and personal
 * SampForce keys (calendar_keys.userId).
 */
export const workspaceAdminsMigration: Migration = {
  id: '100-workspace-admins',
  async up(db) {
    await ensureCollection(
      db,
      'member_groups',
      tenantScoped(['name', 'memberIds', 'createdAt', 'updatedAt'], {
        name: { bsonType: 'string', maxLength: 60 },
        description: { bsonType: 'string', maxLength: 200 },
        color: str,
        memberIds: { bsonType: 'array', items: str },
        createdBy: str,
        createdAt: date,
        updatedAt: date,
      }),
    );
    await db
      .collection('member_groups')
      .createIndexes([{ key: { tenantId: 1, name: 1 } }, { key: { tenantId: 1, memberIds: 1 } }]);
    await ensureCollection(
      db,
      'integration_access',
      tenantScoped(['integrationId', 'enabled', 'mode', 'updatedAt'], {
        integrationId: str,
        enabled: { bsonType: 'bool' },
        mode: { enum: ['everyone', 'selected', 'admins'] },
        userIds: { bsonType: 'array', items: str },
        groupIds: { bsonType: 'array', items: str },
        disabledFeatures: { bsonType: 'array', items: str },
        updatedBy: str,
        updatedAt: date,
      }),
    );
    await db
      .collection('integration_access')
      .createIndex({ tenantId: 1, integrationId: 1 }, { unique: true });
    await db.collection('calendar_keys').createIndex({ tenantId: 1, userId: 1 });
    await db.collection('memberships').createIndex({ tenantId: 1, 'adminAccess.level': 1 });
  },
};
