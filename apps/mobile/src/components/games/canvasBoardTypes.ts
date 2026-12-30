import type {
  ChessState,
  Difficulty,
  LiveGameId,
  LiveInputMessage,
  LiveSnap,
  Scene,
} from '@sampledge/contracts';
import type { ChessBoardState, Exhibit, LudoBoardState, SceneParts } from '@sampledge/game-boards';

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
/** A live game (docs/games-live.md): against somebody, or the computer on this phone. */
export interface LiveBoardProps {
  game: LiveGameId;
  seat: 0 | 1;
  names: [string, string];
  practice?: Difficulty;
  /** Highest the picture may be. */
  maxHeight: number;
  onInput?: (m: Omit<LiveInputMessage, 'roomId'>) => void;
  /** Hears the server's pictures; gives back how to stop. */
  listen?: (fn: (s: LiveSnap) => void) => () => void;
  /** A finger plays: the page should not scroll meanwhile. */
  onHold?: (on: boolean) => void;
}
export interface SceneTableProps {
  /** Game id, for its room and pieces. */
  game: string;
  scene: Scene;
  disabled: boolean;
  onAction: (a: unknown) => void;
  /** Which parts of the scene the 3D picture shows. */
  onShows: (p: SceneParts) => void;
  /** No 3D on this phone: show the flat scene. */
  onFailed: () => void;
}
export interface ExhibitFrameProps {
  /** undefined: its files are still loading. */
  show: Exhibit | undefined;
  label: string;
  /** Height as a share of the width. */
  ratio?: number;
  maxHeight?: number;
  onPick?: (id: string) => void;
  onDrop?: (i: number, x: number, y: number, travel: number) => void;
  /** A finger drags in the picture: the page should not scroll meanwhile. */
  onHold?: (on: boolean) => void;
  onFailed: () => void;
  /** Zoom buttons (the globe). */
  zoom?: boolean;
}
export type { Exhibit, SceneParts };
