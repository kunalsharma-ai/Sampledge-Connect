import { describe, expect, it } from 'vitest';
import { ENGAGEMENT_LEDGER, isInAppUse, isRewardWayOut } from './rewards-policy.js';
import { REDEEMABLE_ITEMS } from './rewards.js';
import { SAM_FAQ, SAM_TERMS } from './sam-terms.js';
import { HELP_FAQS } from './help-faq.js';
import { REWARDS_POLICY_TEXT } from './rewards-policy.js';

describe('points are no money', () => {
  it('knows every way out of the points area, and leaves the rest of the app alone', () => {
    for (const p of [
      '/api/v1/rewards/redeem',
      '/v1/rewards/withdraw',
      '/v1/rewards/transfer?to=x',
      '/v1/points/convert',
      '/v1/games/cashout',
      '/v1/games/cash-out',
      '/v1/streaks/exchange',
      '/v1/rewards/gift-cards',
      '/v1/panel-network/admin/payouts',
      '/v1//rewards//redeem/',
      '/v1/tournaments/64/payout',
    ])
      expect(isRewardWayOut(p), p).toBe(true);
    for (const p of [
      '/v1/rewards/unlock',
      '/v1/rewards/summary',
      '/v1/streaks/checkin/restore',
      '/v1/auth/launch/exchange',
      '/v1/auth/social/exchange',
      '/v1/calls/transfer',
      '/v1/games/solo',
      '/v1/panel-network/me',
      '/v1/benefits/rewards/64/take',
      '/v1/panel-network/admin/benefits/rewards',
    ])
      expect(isRewardWayOut(p), p).toBe(false);
  });

  it('lets points become only something inside the app', () => {
    for (const i of REDEEMABLE_ITEMS) expect(isInAppUse(i.id)).toBe(true);
    expect(isInAppUse('freeze:daily')).toBe(true);
    for (const x of ['cash', 'giftcard:50', 'survey-points', '', 'freeze:'])
      expect(isInAppUse(x), x).toBe(false);
    expect(ENGAGEMENT_LEDGER).toEqual({ ledger: 'engagement' });
  });

  it('is said in full in the terms, the questions and the help', () => {
    expect(SAM_TERMS.flatMap((s) => s.points)).toContain(REWARDS_POLICY_TEXT);
    expect(SAM_FAQ.some((f) => f.answer.includes(REWARDS_POLICY_TEXT))).toBe(true);
    expect(HELP_FAQS.some((f) => f.answer.includes(REWARDS_POLICY_TEXT))).toBe(true);
  });
});
