import type { ChessState, Difficulty } from '@sampledge/contracts';
import type { ChessBoardState, LudoBoardState } from '@sampledge/game-boards';

export interface CanvasBoardProps {
  /** The solo rules id (e.g. coinquest, festivecatch/lights). */
  rules: string;
  state: unknown;
  /** Play time in ms. */
  elapsed: () => number;
  /** A move; `t` is the play time it was made at. */
  onAction: (a: unknown) => void;
  locked: boolean;
  label: string;
}
export type LudoBoardProps = LudoBoardState & { onMove: (move: unknown) => void };
/** A chess move to work out: the board does it, where the code runs fastest. */
export interface ChessThought {
  key: string;
  g: ChessState;
  level: Difficulty;
  seed: number;
  /** Longest it may take. */
  ms: number;
}
export interface ChessTableProps {
  state: Omit<ChessBoardState, 'now'>;
  /** The clock the game's times are in. */
  now: () => number;
  onMove: (move: unknown) => void;
  think?: ChessThought | null;
  onThought?: (key: string, move: unknown) => void;
}
