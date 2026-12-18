import type * as React from 'react';
import type { BrainCategoryId } from '@sampledge/contracts';

/** Ways an extra page can move round the arena. */
export interface ArenaNav {
  /** Open an arena category page. */
  arena: (id: BrainCategoryId) => void;
  /** Open a game's page (level picker, best, leaderboard). */
  game: (id: string) => void;
}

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
  open: (go: ArenaNav) => React.ReactNode;
}

export const ARENA_EXTRA_TILES: ArenaExtraTile[] = [];
