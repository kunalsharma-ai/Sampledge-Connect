import * as React from 'react';
import { BrainPerformanceCenter } from './performance/performance-center';

/**
 * Extra tiles on the Brain & Skills Arena landing (docs/brain-arena.md → Adding games), for
 * areas that are a page of their own rather than a game (e.g. the Brain Performance Center).
 * Add one entry; the landing shows it under the hero.
 */
export interface ArenaExtraTile {
  id: string;
  title: string;
  blurb: string;
  emoji: string;
  colors: [string, string];
  /** The page it opens (rendered inside the arena, with a Back button above it). */
  open: () => React.ReactNode;
}

export const ARENA_EXTRA_TILES: ArenaExtraTile[] = [
  {
    id: 'performance',
    title: 'Brain Performance Center',
    blurb:
      'Your game-based performance score, level, category scores, progress and leaderboard (private until you opt in)',
    emoji: '🧠',
    colors: ['#8B5CF6', '#EC4899'],
    open: () => React.createElement(BrainPerformanceCenter),
  },
];
