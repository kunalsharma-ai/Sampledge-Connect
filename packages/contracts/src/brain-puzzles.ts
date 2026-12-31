import type { BrainCategoryId } from './brain-arena.js';

/**
 * The puzzles of Brain Arena that run on the Games engine (docs/gaming-center.md → Two divisions):
 * their ids, saved games and results stayed as they were when they moved here, only the division
 * changed. Everything that keeps Your Games and Brain Arena apart asks `sectionOfGame` or uses
 * `BRAIN_SECTION`.
 */
export const BRAIN_PUZZLES: Record<string, BrainCategoryId> = {
  sudoku: 'logic',
  nonogram: 'logic',
  mines: 'logic',
  blockfit: 'logic',
  slide: 'logic',
  lights: 'logic',
  chesspuzzles: 'logic',
  merge: 'math',
  memory: 'memory',
  sequence: 'memory',
  maze: 'attention',
  wordsearch: 'attention',
  oddone: 'attention',
  jigdi: 'attention',
  crossword: 'language',
  wordconnect: 'language',
};
export const isBrainPuzzle = (id: string): boolean => Object.hasOwn(BRAIN_PUZZLES, id);

/** Game ids of Brain Arena, for database filters: `{ game: { $regex: BRAIN_SECTION } }`. */
export const BRAIN_SECTION = new RegExp(`^(?:brain-|(?:${Object.keys(BRAIN_PUZZLES).join('|')})$)`);

/** The division of the Gaming Center a game belongs to. */
export const sectionOfGame = (id: string): 'games' | 'brain' =>
  BRAIN_SECTION.test(id) ? 'brain' : 'games';

/**
 * May somebody with these divisions play it with others? The puzzles are also open to people who
 * have Your Games only: they had them before the puzzles moved.
 */
export const gameOpenIn = (sections: readonly ('games' | 'brain')[], id: string): boolean =>
  sections.includes(sectionOfGame(id)) || (isBrainPuzzle(id) && sections.includes('games'));
