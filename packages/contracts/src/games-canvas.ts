/**
 * The games `@sampledge/game-boards` draws (docs/games-adventure.md), by rules id. This file is
 * also all of contracts that the phone's board bundle needs, so keep its imports small.
 */
import { ACTION_RULES } from './games-action.js';
import { ADVENTURE_RULES } from './games-adventure.js';
import { chessPuzzles } from './games-chess-puzzles.js';
import type { SoloRules } from './games-solo.js';
import { RACING_RULES } from './games-racing.js';
import { STYLE_RULES } from './games-style.js';

export const CANVAS_RULES: Record<string, SoloRules> = {
  ...ADVENTURE_RULES,
  ...STYLE_RULES,
  ...RACING_RULES,
  ...ACTION_RULES,
  chesspuzzles: chessPuzzles,
};

// What the boards read besides the rules (the phone bundle resolves contracts to this file).
export * from './games-action.js';
export * from './games-adventure.js';
export * from './games-racing.js';
export * from './games-style.js';
export * from './games-chess-puzzles.js';
export { avatarDataUrl } from './avatar-art.js';
export type { AvatarSpec } from './avatar.js';
export type { SoloRules } from './games-solo.js';
export {
  LUDO_BASE,
  LUDO_GOAL,
  LUDO_HOME_COL,
  LUDO_SAFE,
  LUDO_TRACK,
  ludoAbs,
  ludoMoves,
  type LudoState,
} from './games-party.js';
export {
  chessColorOf,
  chessFromFen,
  chessFlagAt,
  chessLegalMoves,
  chessSeat,
  chessTimes,
  inCheck,
  squareName,
  type ChessColor,
  type ChessMove,
  type ChessState,
} from './games-chess.js';
export { chessThink } from './games-chess-engine.js';
export { seededRandom } from './games-rules.js';
export type { Difficulty } from './games-solo.js';
