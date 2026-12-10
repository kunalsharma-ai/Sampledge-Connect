import type { Migration } from './runner.js';
import { date, ensureCollection, nullable, str, tenantScoped } from './001-initial.js';

/**
 * Issue #143: SampConnect Network events in the notification inbox (connection requests,
 * accepted requests, new followers, direct messages). Those without a conversation store
 * conversationId null. Also gives network profiles the photo of the account behind them
 * (issue #143, "My status" showed initials only).
 */
export const networkNotificationsMigration: Migration = {
  id: '062-network-notifications',
  async up(db) {
    await ensureCollection(
      db,
      'notifications',
      tenantScoped(['userId', 'kind', 'messageId', 'actorId', 'preview', 'createdAt'], {
        userId: str,
        kind: {
          enum: [
            'mention',
            'reply',
            'alert',
            'task',
            'approval',
            'request',
            'connected',
            'follow',
            'message',
          ],
        },
        conversationId: nullable(str),
        messageId: str,
        actorId: str,
        preview: { bsonType: 'string', maxLength: 200 },
        createdAt: date,
        readAt: nullable(date),
      }),
    );

    // Backfill profile photos: the network account's own photo, else its organization photo.
    const profiles = db.collection<{
      _id: string;
      tenantId: string;
      userId: string;
      homeTenantId: string | null;
      homeUserId: string | null;
    }>('network_profiles');
    const users = db.collection<{ _id: string; tenantId: string; avatarKey?: string | null }>(
      'users',
    );
    for await (const p of profiles.find(
      {},
      { projection: { tenantId: 1, userId: 1, homeTenantId: 1, homeUserId: 1 } },
    )) {
      const own = await users.findOne(
        { tenantId: p.tenantId, _id: p.userId },
        { projection: { avatarKey: 1 } },
      );
      const home =
        !own?.avatarKey && p.homeTenantId && p.homeUserId
          ? await users.findOne(
              { tenantId: p.homeTenantId, _id: p.homeUserId },
              { projection: { avatarKey: 1 } },
            )
          : null;
      const avatarUrl = own?.avatarKey
        ? `/v1/avatars/${p.tenantId}/${own.avatarKey}`
        : home?.avatarKey
          ? `/v1/avatars/${p.homeTenantId}/${home.avatarKey}`
          : null;
      await profiles.updateOne({ _id: p._id }, { $set: { avatarUrl } });
      await users.updateOne(
        { tenantId: p.tenantId, _id: p.userId },
        {
          $set: {
            linkedAvatarUrl: home?.avatarKey
              ? `/v1/avatars/${p.homeTenantId}/${home.avatarKey}`
              : null,
          },
        },
      );
    }
  },
};
