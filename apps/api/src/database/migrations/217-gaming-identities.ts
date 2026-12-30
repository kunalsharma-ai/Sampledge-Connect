import { randomBytes } from 'node:crypto';
import { playerIdFrom } from '@sampledge/contracts';
import type { Migration } from './runner.js';

/**
 * One gaming name per person in all of SampConnect, and a Player ID (docs/gaming-profile.md).
 * Names chosen before were unique per workspace only: of two equal ones the older keeps it, the
 * other still plays under theirs and is asked to pick a new one. Can run again.
 */
export const gamingIdentitiesMigration: Migration = {
  id: '217-gaming-identities',
  async up(db) {
    const all = db.collection('gaming_identities');
    await all.createIndexes([
      { key: { tenantId: 1, userId: 1 }, name: 'once', unique: true },
      { key: { playerId: 1 }, name: 'player_id', unique: true },
      {
        key: { key: 1 },
        name: 'name',
        unique: true,
        partialFilterExpression: { key: { $type: 'string' } },
      },
      { key: { 'held.key': 1 }, name: 'held', sparse: true },
    ]);
    const named = db
      .collection('game_prefs')
      .find(
        { gamerKey: { $gt: '' } },
        { projection: { tenantId: 1, userId: 1, gamerName: 1, gamerKey: 1 } },
      )
      .sort({ _id: 1 });
    for await (const p of named) {
      const taken = await all.findOne({ key: p.gamerKey }, { projection: { _id: 1 } });
      const now = new Date();
      await all.updateOne(
        { tenantId: p.tenantId, userId: p.userId },
        {
          $setOnInsert: {
            _id: `gi-${randomBytes(12).toString('hex')}` as never,
            playerId: playerIdFrom(randomBytes(8)),
            ...(taken ? {} : { name: p.gamerName, key: p.gamerKey, namedAt: now }),
            changedAt: [],
            held: [],
            card: null,
            createdAt: now,
            updatedAt: now,
          },
        },
        { upsert: true },
      );
    }
  },
};
