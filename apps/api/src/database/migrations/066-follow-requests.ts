import type { Migration } from './runner.js';
import { date, ensureCollection, str, tenantScoped } from './001-initial.js';

/**
 * Private accounts (Instagram style): requests to follow a private account wait in
 * network_follow_requests until the owner approves or declines. Notifications gain
 * follow_request and follow_accepted. The notification kind is checked by the API contract
 * (NotificationKindSchema), so the database only requires a string: later kinds need no
 * migration.
 */
export const followRequestsMigration: Migration = {
  id: '066-follow-requests',
  async up(db) {
    await ensureCollection(
      db,
      'network_follow_requests',
      tenantScoped(['followerId', 'targetId', 'createdAt'], {
        followerId: str,
        targetId: str,
        createdAt: date,
      }),
    );
    await db.collection('network_follow_requests').createIndexes([
      { key: { tenantId: 1, followerId: 1, targetId: 1 }, name: 'one_request', unique: true },
      { key: { tenantId: 1, targetId: 1, createdAt: -1 }, name: 'incoming' },
    ]);
    // Relax the notification kind to any string (the contract validates it).
    const info = await db.listCollections({ name: 'notifications' }).next();
    const validator = (info as { options?: { validator?: Record<string, unknown> } } | null)
      ?.options?.validator;
    const schema = validator?.$jsonSchema as { properties?: Record<string, unknown> } | undefined;
    if (schema?.properties?.kind) {
      schema.properties.kind = { bsonType: 'string', maxLength: 40 };
      await db.command({ collMod: 'notifications', validator });
    }
  },
};
