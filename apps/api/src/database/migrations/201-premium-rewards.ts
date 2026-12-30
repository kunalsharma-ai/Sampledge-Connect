import { ensureCollection, tenantScoped } from './001-initial.js';
import type { Migration } from './runner.js';

/**
 * Rewards & Benefits, second part (docs/rewards-benefits.md): kinds of offers, who they are for,
 * campaigns, more ways to a free turn, and what happened to a reward step by step. Rewards and games
 * from before get the values they behaved like.
 */
export const premiumRewardsMigration: Migration = {
  id: '201-premium-rewards',
  async up(db) {
    await ensureCollection(db, 'rb_campaigns', tenantScoped([], {}));
    const audience = { groups: [], others: false, people: [] };
    const rewards = db.collection('rb_rewards');
    await rewards.updateMany({ offer: { $exists: false } }, [
      {
        $set: {
          offer: {
            $cond: [
              { $and: [{ $ne: ['$delivery', 'link'] }, { $ne: ['$worth', null] }] },
              'gift_card',
              'deal',
            ],
          },
          currency: { $ifNull: ['$worth.currency', 'INR'] },
          publishedAt: { $cond: ['$on', '$createdAt', null] },
          percent: null,
          minSpend: null,
          maxOff: null,
          tag: 'none',
          art: 'gift',
          colors: ['#FF4F7B', '#8D1168'],
          useFrom: null,
          useTo: null,
          teaser: false,
          audience: { $literal: audience },
          campaignId: null,
          notify: { $literal: { on: false, title: '', text: '' } },
        },
      },
    ]);
    await db.collection('rb_games').updateMany(
      { every: { $exists: false } },
      {
        $set: {
          every: 'day',
          needs: 3,
          bonus: 0,
          teaser: false,
          audience,
          campaignId: null,
          'parts.$[].points': 0,
          'parts.$[].art': null,
          'parts.$[].from': null,
          'parts.$[].to': null,
        },
      },
    );
    await db
      .collection('rb_orders')
      .createIndex(
        { tenantId: 1, 'help.at': -1 },
        { name: 'help', partialFilterExpression: { 'help.at': { $exists: true } } },
      );
  },
};
