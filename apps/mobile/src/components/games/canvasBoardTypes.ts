import type { LudoBoardState } from '@sampledge/game-boards';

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
