import { z } from 'zod';

/** VibeLive creator badges (docs/vibelive.md → Creator pages): earned, never sold. */

export const LiveBadgeRulesSchema = z.object({
  risingBroadcasts: z.number().int().min(1).max(1000).default(3),
  topicBroadcasts: z.number().int().min(1).max(1000).default(5),
  communityFollowers: z.number().int().min(1).max(100_000).default(10),
  topViewers: z.number().int().min(1).max(1_000_000).default(500),
});
export type LiveBadgeRules = z.infer<typeof LiveBadgeRulesSchema>;
export type LiveBadgeId = 'rising' | 'community' | 'education' | 'gaming' | 'top' | 'featured';
/** What each badge says, and what it takes: shown to everybody. */
export const liveBadges = (
  r: LiveBadgeRules,
): { id: LiveBadgeId; label: string; rule: string }[] => [
  {
    id: 'rising',
    label: 'Rising Creator',
    rule: `${r.risingBroadcasts} broadcasts of 5 minutes or more with viewers in 30 days`,
  },
  {
    id: 'community',
    label: 'Community Host',
    rule: `A community room with ${r.communityFollowers} followers`,
  },
  {
    id: 'education',
    label: 'Education Host',
    rule: `${r.topicBroadcasts} educational broadcasts of 5 minutes or more with viewers`,
  },
  {
    id: 'gaming',
    label: 'Gaming Host',
    rule: `${r.topicBroadcasts} gaming broadcasts of 5 minutes or more with viewers`,
  },
  { id: 'top', label: 'Top Broadcaster', rule: `${r.topViewers} viewers in 30 days` },
  { id: 'featured', label: 'Featured Creator', rule: 'Chosen by the SampConnect team' },
];
/** Broadcasts shorter than this don't count towards a badge. */
export const LIVE_BADGE_MIN_SECONDS = 300;
export function earnedLiveBadges(
  n: {
    recent: number;
    educational: number;
    gaming: number;
    roomFollowers: number;
    recentViewers: number;
    featured: boolean;
  },
  r: LiveBadgeRules,
): LiveBadgeId[] {
  return (
    [
      ['rising', n.recent >= r.risingBroadcasts],
      ['community', n.roomFollowers >= r.communityFollowers],
      ['education', n.educational >= r.topicBroadcasts],
      ['gaming', n.gaming >= r.topicBroadcasts],
      ['top', n.recentViewers >= r.topViewers],
      ['featured', n.featured],
    ] as [LiveBadgeId, boolean][]
  ).flatMap(([id, ok]) => (ok ? [id] : []));
}
