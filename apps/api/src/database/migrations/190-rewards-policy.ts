import type { Migration } from './runner.js';

/** As it was on 29 December 2026; 200 changed the rule. */
const ENGAGEMENT_LEDGER = { ledger: 'engagement', redeemable: false } as const;

/**
 * SampConnect's rewards are never redeemable (docs/streaks.md → Not redeemable). Every row says so,
 * also the older ones, and the database itself refuses a row that says anything else. A row without
 * the marks is let through: the version before this one may still write while the new one starts.
 */
export const rewardsPolicyMigration: Migration = {
  id: '190-rewards-policy',
  async up(db) {
    await db
      .collection('reward_ledger')
      .updateMany({ ledger: { $exists: false } }, { $set: { ...ENGAGEMENT_LEDGER } });
    await db.command({
      collMod: 'reward_ledger',
      validator: {
        ledger: { $in: [ENGAGEMENT_LEDGER.ledger, null] },
        redeemable: { $in: [ENGAGEMENT_LEDGER.redeemable, null] },
      },
      validationLevel: 'strict',
      validationAction: 'error',
    });
  },
};
