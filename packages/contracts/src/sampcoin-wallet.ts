import { BENEFIT_SOURCE_LABELS, type BenefitWallet } from './benefits.js';
import { addDays } from './insights.js';
import { rewardCategoryInfo, type RewardTxnStatus, type RewardsSummary } from './rewards.js';

/** What the wallet shows, the same with Rewards & Benefits open or closed. */
export interface CoinWallet {
  /** Can be used now. */
  usable: number;
  available: number;
  /** From before Rewards & Benefits opened, over the limit for them: for looks and freezes only. */
  locked: number;
  earned: number;
  redeemed: number;
  pending: number;
  expired: number;
  expiry: string;
  sources: { id: string; label: string; n: number }[];
}
export const walletOfBenefits = (w: BenefitWallet): CoinWallet => ({
  ...w,
  sources: w.sources.map((s) => ({ id: s.id, label: BENEFIT_SOURCE_LABELS[s.id], n: s.points })),
});
export const walletOfRewards = (r: RewardsSummary): CoinWallet => ({
  usable: r.available,
  available: r.available,
  locked: 0,
  earned: r.lifetime,
  redeemed: r.redeemed,
  pending: r.pending.points,
  expired: r.lapsed,
  expiry: r.expiryNote,
  sources: [
    ...r.byCategory.map((c) => ({ id: c.id, label: rewardCategoryInfo(c.id).title, n: c.points })),
    ...(r.earlier ? [{ id: 'earlier', label: 'Before the history began', n: r.earlier }] : []),
  ]
    .filter((s) => s.n > 0)
    .sort((x, y) => y.n - x.n),
});

/** The periods of the history. `days` counts back from today, today included. */
export const COIN_PERIODS = [
  { id: 'all', label: 'Any time', days: 0 },
  { id: 'week', label: 'Last 7 days', days: 7 },
  { id: 'month', label: 'Last 30 days', days: 30 },
  { id: 'quarter', label: 'Last 90 days', days: 90 },
] as const;
export type CoinPeriod = (typeof COIN_PERIODS)[number]['id'];
export function coinPeriodFrom(id: CoinPeriod, today: string): string | undefined {
  const days = COIN_PERIODS.find((p) => p.id === id)?.days ?? 0;
  return days ? addDays(today, 1 - days) : undefined;
}

export const COIN_STATUS_LABELS: Record<RewardTxnStatus, string> = {
  completed: 'Completed',
  pending: 'Pending',
  failed: 'Failed',
};
