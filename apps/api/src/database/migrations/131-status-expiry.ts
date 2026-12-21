import {
  STATUS_EXPIRING_SOON_MIN_LIFE_MS,
  STATUS_EXPIRING_SOON_MS,
  STATUS_PURGE_GRACE_SECONDS,
} from '@sampledge/contracts';
import type { Migration } from './runner.js';

/**
 * Status duration and countdown (docs/network.md → Duration and countdown).
 * - The TTL index now removes a status an hour after it ends (it was at the moment it ended),
 *   so the expiry sweep can mark it expired and tell every device first. Every read already
 *   filters on expiresAt, so an ended status is never shown or served in that hour.
 * - Partial indexes for the sweep (sweepAt) and the "expiring soon" reminder (soonAt): only
 *   statuses still waiting are in them, so each pass is a short index scan.
 * - Live statuses get their sweep fields.
 */
export const statusExpiryMigration: Migration = {
  id: '131-status-expiry',
  async up(db) {
    const col = db.collection('network_statuses');
    const indexes = await col.indexes().catch(() => []);
    const ttl = indexes.find((i) => i.name === 'expire');
    if (ttl && ttl.expireAfterSeconds !== STATUS_PURGE_GRACE_SECONDS)
      await db.command({
        collMod: 'network_statuses',
        index: { name: 'expire', expireAfterSeconds: STATUS_PURGE_GRACE_SECONDS },
      });
    else if (!ttl)
      await col.createIndex(
        { expiresAt: 1 },
        { name: 'expire', expireAfterSeconds: STATUS_PURGE_GRACE_SECONDS },
      );
    await col.createIndexes([
      {
        key: { sweepAt: 1 },
        name: 'expiry_sweep',
        partialFilterExpression: { sweepAt: { $type: 'date' } },
      },
      {
        key: { soonAt: 1 },
        name: 'expiring_soon',
        partialFilterExpression: { soonAt: { $type: 'date' } },
      },
    ]);
    const now = Date.now();
    const live = col.find(
      { expiresAt: { $gt: new Date(now) }, sweepAt: { $exists: false } },
      { projection: { createdAt: 1, expiresAt: 1 } },
    );
    for await (const s of live) {
      const end = (s.expiresAt as Date).getTime();
      const life = end - (s.createdAt as Date).getTime();
      const soon = end - STATUS_EXPIRING_SOON_MS;
      await col.updateOne(
        { _id: s._id },
        {
          $set: {
            sweepAt: s.expiresAt,
            soonAt: life >= STATUS_EXPIRING_SOON_MIN_LIFE_MS && soon > now ? new Date(soon) : null,
            expiredAt: null,
          },
        },
      );
    }
  },
};
