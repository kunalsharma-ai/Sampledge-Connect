import { date, ensureCollection, int, str, tenantScoped } from './001-initial.js';
import type { Migration } from './runner.js';

/**
 * Rewards & Benefits (docs/rewards-benefits.md): what points can be used for, run from MADP. The
 * mark "not redeemable" on the points of 190 is no longer asked for; that they are SampConnect's own
 * points, and never survey rewards, still is.
 */
export const rewardsBenefitsMigration: Migration = {
  id: '200-rewards-benefits',
  async up(db) {
    await db.command({
      collMod: 'reward_ledger',
      validator: { ledger: { $in: ['engagement', null] } },
      validationLevel: 'strict',
      validationAction: 'error',
    });
    await db
      .collection('reward_ledger')
      .createIndex({ tenantId: 1, userId: 1, type: 1, at: -1 }, { name: 'by_type' });
    for (const name of ['rb_settings', 'rb_categories', 'rb_brands', 'rb_games', 'rb_pictures'])
      await ensureCollection(db, name, tenantScoped([], {}));
    await db
      .collection('rb_brands')
      .createIndex({ tenantId: 1, nameKey: 1 }, { name: 'one_name', unique: true });
    await ensureCollection(
      db,
      'rb_rewards',
      tenantScoped(['title', 'points', 'given', 'createdAt'], {
        title: str,
        points: int,
        given: { bsonType: 'int', minimum: 0 },
        createdAt: date,
      }),
    );
    await ensureCollection(
      db,
      'rb_codes',
      tenantScoped(['rewardId', 'codeEnc', 'hash', 'lastDay', 'state'], {
        rewardId: str,
        codeEnc: str,
        hash: str,
        lastDay: str,
        state: { enum: ['free', 'given', 'removed'] },
      }),
    );
    await db.collection('rb_codes').createIndexes([
      { key: { tenantId: 1, hash: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, rewardId: 1, state: 1, lastDay: 1, _id: 1 }, name: 'next_free' },
      // One code per order, whatever is tried again.
      {
        key: { tenantId: 1, orderId: 1 },
        name: 'one_order',
        unique: true,
        partialFilterExpression: { orderId: { $exists: true } },
      },
    ]);
    await ensureCollection(
      db,
      'rb_plays',
      tenantScoped(['gameId', 'userId', 'clientId', 'state', 'at'], {
        gameId: str,
        userId: str,
        clientId: str,
        state: { enum: ['drawing', 'sealed', 'open', 'failed'] },
        at: date,
      }),
    );
    await db.collection('rb_plays').createIndexes([
      { key: { tenantId: 1, userId: 1, clientId: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, userId: 1, gameId: 1, at: -1 }, name: 'mine' },
      { key: { tenantId: 1, gameId: 1, at: -1 }, name: 'of_a_game' },
      { key: { tenantId: 1, state: 1, at: 1 }, name: 'unfinished' },
    ]);
    await ensureCollection(
      db,
      'rb_orders',
      tenantScoped(['ref', 'userId', 'clientId', 'rewardId', 'points', 'state', 'at'], {
        ref: str,
        userId: str,
        clientId: str,
        rewardId: str,
        points: { bsonType: 'int', minimum: 0 },
        state: { enum: ['pending', 'waiting', 'ready', 'used', 'expired', 'failed'] },
        at: date,
      }),
    );
    await db.collection('rb_orders').createIndexes([
      { key: { tenantId: 1, userId: 1, clientId: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, ref: 1 }, name: 'one_ref', unique: true },
      { key: { tenantId: 1, userId: 1, _id: -1 }, name: 'mine' },
      { key: { tenantId: 1, at: -1 }, name: 'newest' },
      { key: { tenantId: 1, rewardId: 1, at: -1 }, name: 'of_a_reward' },
      { key: { tenantId: 1, state: 1, until: 1 }, name: 'due' },
      { key: { tenantId: 1, ipHash: 1, at: -1 }, name: 'same_address' },
    ]);
    await ensureCollection(
      db,
      'rb_clicks',
      tenantScoped(['rewardId', 'userId', 'at'], { rewardId: str, userId: str, at: date }),
    );
    await db.collection('rb_clicks').createIndexes([
      { key: { tenantId: 1, rewardId: 1, at: -1 }, name: 'of_an_offer' },
      { key: { tenantId: 1, userId: 1 }, name: 'by' },
    ]);
    await ensureCollection(db, 'rb_members', tenantScoped(['userId'], { userId: str }));
    await db
      .collection('rb_members')
      .createIndex({ tenantId: 1, userId: 1 }, { name: 'one', unique: true });
  },
};
