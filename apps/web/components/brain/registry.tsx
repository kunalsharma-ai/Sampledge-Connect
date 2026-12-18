'use client';
import * as React from 'react';
import type { BrainGame, Difficulty } from '@sampledge/contracts';

/** What every arena game board gets (docs/brain-arena.md → Adding games). */
export interface BrainBoardProps {
  game: BrainGame;
  difficulty: Difficulty;
  variant: string | null;
  /** Back to the game's page. */
  onExit: () => void;
  /** Play again with the same settings (a fresh run). */
  onAgain?: () => void;
}

/**
 * Game id → board. Areas add one line each. Games without a board of their own play through
 * the shared scene board (the rules' `scene()`), so every registered game is playable.
 */
export const BRAIN_BOARDS: Record<
  string,
  React.LazyExoticComponent<React.ComponentType<BrainBoardProps>>
> = {
  'brain-typing': React.lazy(() => import('./typing/typing-board')),
  'brain-quickcalc': React.lazy(() => import('./math/math-board')),
  'brain-chain': React.lazy(() => import('./math/math-board')),
  'brain-tables': React.lazy(() => import('./math/math-board')),
  'brain-sequence': React.lazy(() => import('./math/math-board')),
  'brain-missing': React.lazy(() => import('./math/math-board')),
  'brain-percent': React.lazy(() => import('./math/math-board')),
  'brain-fractions': React.lazy(() => import('./math/math-board')),
  'brain-target': React.lazy(() => import('./math/math-board')),
  'brain-advanced': React.lazy(() => import('./math/math-board')),
  // Other arena areas add their boards here (one line each).
};
export const SceneBrainBoard = React.lazy(() => import('./scene-board'));

export function boardFor(id: string) {
  return BRAIN_BOARDS[id] ?? SceneBrainBoard;
}
