import type { Migration } from './runner.js';

/**
 * Rewards wallet (docs/streaks.md → Rewards wallet): one row per credit, cap cut, redemption
 * or refund. `once` makes every credit idempotent; `mine` serves the history newest first;
 * `pending` lets the sweep finish redemptions a crash left half-way.
 */
export const rewardsWalletMigration: Migration = {
  id: '111-rewards-wallet',
  async up(db) {
    await db.collection('reward_ledger').createIndexes([
      { key: { tenantId: 1, userId: 1, key: 1 }, name: 'once', unique: true },
      { key: { tenantId: 1, userId: 1, at: -1 }, name: 'mine' },
      { key: { tenantId: 1, userId: 1, day: 1 }, name: 'by_day' },
      {
        key: { status: 1, at: 1 },
        name: 'pending',
        partialFilterExpression: { status: 'pending' },
      },
    ]);
  },
};
