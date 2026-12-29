import { LOCKER_ITEMS } from './streaks.js';

/**
 * The rewards policy (docs/streaks.md → Not redeemable). Everything earned in SampConnect, now or in
 * a feature that comes later, is for use inside SampConnect only: no cash value, never withdrawn,
 * transferred, exchanged or converted, and never part of the survey rewards of a panel. Kunal gave
 * the wording on 2026-12-29: change a text only when he does.
 */
/** Raised with the words: everybody sees the notice once more. */
export const REWARDS_POLICY_VERSION = '2026-12-29';
export const REWARDS_POLICY_TITLE = 'IMPORTANT REWARDS POLICY';
export const REWARDS_POLICY_TEXT =
  'All rewards, points, coins, bonuses, streaks, and achievements earned through SAM Connect are exclusively for in-app engagement and participation purposes. They have no monetary value and cannot be redeemed, withdrawn, transferred, exchanged, or converted into cash, survey incentives, gift cards, or any other external benefits.';
export const GAME_REWARDS_TITLE = 'IMPORTANT: GAME REWARDS ARE FOR FUN & ENGAGEMENT ONLY!';
export const GAME_REWARDS_TEXT =
  'Points, rewards, bonuses, and streaks earned through games and in-app activities are exclusively for engagement and participation within SAM Connect. They have no cash value and cannot be redeemed, withdrawn, transferred, or exchanged for survey incentives or other monetary rewards. Survey completion rewards are separate and follow their own applicable reward and redemption policies.';
/** Permanent labels. */
export const NON_REDEEMABLE_LABEL = 'NON-REDEEMABLE SAM CONNECT REWARDS';
export const GAME_POINTS_LABEL = 'Non-Redeemable Game Points';
export const SURVEY_REWARDS_LABEL = 'Redeemable Survey Rewards';
export const SURVEY_REWARDS_NOTE = 'Subject to survey reward eligibility';

/**
 * Every row of the rewards ledger carries this. The types ask for it on each insert, so a new game
 * or activity can't write points of another kind, and the database refuses anything else
 * (migration 190).
 */
export const ENGAGEMENT_LEDGER = { ledger: 'engagement', redeemable: false } as const;
export type EngagementLedger = typeof ENGAGEMENT_LEDGER;

/** What points can be used for: a look from the Locker, a streak freeze, bringing a streak back. */
export function isInAppUse(item: string): boolean {
  return /^(freeze|recover):[a-z0-9_-]+$/.test(item) || LOCKER_ITEMS.some((i) => i.id === item);
}

/**
 * Addresses that would move rewards out of SampConnect or to somebody else. None exists; the server
 * answers all of them with the policy, whatever the method, so nobody finds one by trying.
 */
const POINTS_AREA =
  /^\/v1\/(?:rewards?|points|coins|wallet|streaks|games?|game-[a-z-]+|games-[a-z-]+|brain[a-z-]*|achievements|challenges|missions|tournaments|learning|referrals|panel-network)(?:\/|$)/i;
const WAY_OUT =
  /(?:^|[/_-])(?:redeem|redemptions?|withdraw(?:als?)?|cash-?out|pay-?outs?|transfer|convert|exchange|gift-?cards?|vouchers?|incentives?)(?:$|[/_-])/i;
export const isRewardWayOut = (path: string): boolean => {
  const p = path
    .split('?')[0]!
    .replace(/\/+/g, '/')
    .replace(/^\/api(?=\/)/, '');
  return POINTS_AREA.test(p) && WAY_OUT.test(p);
};
