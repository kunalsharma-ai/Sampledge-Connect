/**
 * The games `@sampledge/game-boards` draws (docs/games-adventure.md), by rules id. This file is
 * also most of what the phone's board bundle needs (games-boards.ts), so keep its imports small.
 */
import { ACTION_RULES } from './games-action.js';
import { ADVENTURE_RULES } from './games-adventure.js';
import { CENTER_RULES } from './games-center.js';
import { chessPuzzles } from './games-chess-puzzles.js';
import type { SoloRules } from './games-solo.js';
import { RACING_RULES } from './games-racing.js';
import { TABLE_RULES } from './games-table.js';
import { THROW_RULES } from './games-throw.js';
import { TILES_RULES } from './games-tiles.js';
import { STYLE_RULES } from './games-style.js';

export const CANVAS_RULES: Record<string, SoloRules> = {
  ...ADVENTURE_RULES,
  ...STYLE_RULES,
  ...RACING_RULES,
  ...ACTION_RULES,
  ...TABLE_RULES,
  ...THROW_RULES,
  ...TILES_RULES,
  ...CENTER_RULES,
  chesspuzzles: chessPuzzles,
};

// What the boards read besides the rules (the phone bundle resolves contracts to games-boards.ts).
export * from './games-action.js';
export * from './games-adventure.js';
export * from './games-center.js';
export * from './games-explore.js';
export * from './games-racing.js';
export * from './games-style.js';
export * from './games-table.js';
export * from './games-throw.js';
export * from './games-tiles.js';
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
