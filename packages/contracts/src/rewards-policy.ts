import { LOCKER_ITEMS } from './streaks.js';

/**
 * The rules for points (docs/streaks.md → What points are for). Points are earned in SampConnect
 * and used in SampConnect: for a new look, a streak freeze, and for what MADP puts into Rewards &
 * Benefits (docs/rewards-benefits.md). They are no money: never withdrawn, sold, sent to somebody
 * else or mixed with the survey rewards of a panel. Kunal decided so on 30 December 2026; until then
 * they could not be used for anything outside the app. The words are true with Rewards & Benefits
 * switched on and off.
 */
/** Raised with the words: everybody sees the notice once more. */
export const REWARDS_POLICY_VERSION = '2026-12-30';
export const REWARDS_POLICY_TITLE = 'HOW YOUR POINTS WORK';
export const REWARDS_POLICY_TEXT =
  'You earn points in SampConnect with games, streaks, Brain Arena and other activities. You can use them only inside SampConnect: for a new look, a streak freeze, and for the rewards shown in Rewards & Benefits while it is open. Points have no cash value. They cannot be withdrawn, sold, sent to somebody else or turned into money. Survey rewards are separate.';
export const GAME_REWARDS_TITLE = 'PLAY FAIR, COLLECT POINTS';
export const GAME_REWARDS_TEXT =
  'Points for games and activities are given by our server after it has checked the result. They have no cash value and are separate from the rewards for surveys. What they can be used for is shown in Rewards & Benefits while it is open.';
/** Permanent labels. */
export const POINTS_LABEL = 'Points have no cash value';
export const GAME_POINTS_LABEL = 'Game Points';
export const SURVEY_REWARDS_LABEL = 'Survey Rewards';
export const SURVEY_REWARDS_NOTE = 'Separate, on your panel';

/** Every row of the ledger carries this: these points and survey rewards never share a ledger. */
export const ENGAGEMENT_LEDGER = { ledger: 'engagement' } as const;
export type EngagementLedger = typeof ENGAGEMENT_LEDGER;

/** What the Unlock shop of Streaks sells: a look, a streak freeze, bringing a streak back. */
export function isInAppUse(item: string): boolean {
  return /^(freeze|recover):[a-z0-9_-]+$/.test(item) || LOCKER_ITEMS.some((i) => i.id === item);
}

/**
 * Addresses that would move points out of SampConnect or to somebody else. None exists; the server
 * answers all of them with the policy, whatever the method, so nobody finds one by trying. Rewards &
 * Benefits has an address of its own (/v1/benefits) and gives only what MADP put there.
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
