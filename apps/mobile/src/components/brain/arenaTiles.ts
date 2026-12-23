import type { Href } from 'expo-router';

/**
 * Extra tiles on the phone's Brain & Skills Arena landing (docs/brain-arena.md → Adding games),
 * for areas that are a screen of their own rather than a game (e.g. the Brain Performance
 * Center). Add one entry pointing at your route; the landing shows it under the hero.
 * Arena links: `/brain?category=<id>` opens an arena, `/brain/game?id=<brain-id>` a game.
 */
export interface ArenaExtraTile {
  id: string;
  title: string;
  blurb: string;
  emoji: string;
  colors: [string, string];
  href: Href;
}

export const ARENA_EXTRA_TILES: ArenaExtraTile[] = [
  {
    id: 'performance',
    title: 'Brain Performance Center',
    blurb: 'Your score, level, categories, progress and leaderboard (private until you opt in)',
    emoji: '🧠',
    colors: ['#8B5CF6', '#EC4899'],
    href: '/brain/performance',
  },
  {
    id: 'guide',
    title: 'Game guide',
    blurb: 'Rules, controls, scoring, levels and tips for every game in the arena',
    emoji: '📖',
    colors: ['#0EA5E9', '#10B981'],
    href: '/games/guide?scope=brain',
  },
];
