/**
 * Games hub scenes (docs/games-hub.md). Most hub games draw themselves the same way on web and
 * phone: a pure `scene()` function turns the game state into cells, buttons and lines of text,
 * and each app has one generic renderer. Tapping something sends its `action` back to the
 * game's rules (solo games on the device, room games through the server).
 */

export interface SceneCell {
  /** Text or emoji in the cell. */
  text?: string;
  /** Small text in the corner (Sudoku pencil marks, crossword numbers). */
  corner?: string;
  bg?: string;
  fg?: string;
  /** Outline colour (selection, last move). */
  ring?: string;
  bold?: boolean;
  /** Fully round (discs, pads) instead of a rounded square. */
  round?: boolean;
  /** Dimmed (used, out of play). */
  dim?: boolean;
  /** What tapping the cell does; absent = not tappable. */
  action?: unknown;
  /** Second action for a long press / right click (flagging a mine). */
  alt?: unknown;
  /** Thick borders between Sudoku boxes: which sides. */
  edges?: { t?: boolean; r?: boolean; b?: boolean; l?: boolean };
}

export interface SceneGrid {
  cols: number;
  rows: number;
  cells: SceneCell[];
  /** Gap between cells in px (default 4). */
  gap?: number;
  /** Background behind the cells. */
  bg?: string;
  /** Text size relative to the cell (default 0.5). */
  fontScale?: number;
  /** Larger cells where there is room: whole words, people to tap. */
  big?: boolean;
  /** Caption above the grid ("Your fleet", "Their waters"). */
  label?: string;
  /** Every other row and column is a thin one: posts and lines (Dots and boxes in 3D). */
  thin?: boolean;
  /** The whole board is one answer: tapping it does this (shown small, side by side). */
  choice?: { action?: unknown; tone?: 'good' | 'bad' };
}

export interface SceneButton {
  label: string;
  action: unknown;
  /** primary = accent, good = green, bad = red, plain = neutral. */
  tone?: 'primary' | 'good' | 'bad' | 'plain';
  disabled?: boolean;
  /** Highlighted (picked answer, selected tile). */
  selected?: boolean;
  /** Text under the label. */
  hint?: string;
  /** Colour swatch for the button (pattern games). */
  color?: string;
}

export interface SceneInput {
  placeholder: string;
  /** Action key the typed text goes in: `{ [key]: text }`. */
  key: string;
  maxLength: number;
  /** Extra fields sent with the text. */
  extra?: Record<string, unknown>;
  /** Big multiline box (statements, facts). */
  multiline?: boolean;
  /** Several boxes sent together as an array under `key` (Two truths and a lie). */
  count?: number;
  /** Labels for each box when `count` is set. */
  labels?: string[];
  /** With `count`: also ask which box is the odd one (sent as `pick`). */
  pickLabel?: string;
  submitLabel?: string;
}

export interface SceneStat {
  label: string;
  value: string;
  color?: string;
}

export interface SceneMark {
  /** Path on the web app, such as `/logos/x.svg`: one shape, 24 by 24, drawn in `color`. */
  src: string;
  color: string;
  bg: string;
  /** What a screen reader says. Never gives the answer away. */
  alt: string;
  /** Tiles of a `side` by `side` grid laid over the drawing that are covered. */
  cover?: { side: number; cells: number[] };
  /** Round pieces rubbed out: centre and radius as a share of the width. */
  gaps?: { x: number; y: number; r: number }[];
}

/**
 * What happens on the pitch, for the 3D picture of the three timing sports (packages/game-boards
 * three/arena.ts). Times are play time (ms), `now` included; `shot.n` counts up, so each one plays
 * once. The flat picture draws the same moment from `grids`.
 */
export type SceneStage =
  | {
      kind: 'penalty';
      now: number;
      phase: 'aim' | 'power' | 'keep' | 'done';
      aim: number | null;
      /** When this phase began, how long the meter takes up and down, its green band. */
      from: number;
      period: number;
      sweet: [number, number];
      kickMs: number;
      hint: number | null;
      you: (boolean | null)[];
      them: (boolean | null)[];
      shot: PenaltyShot | null;
    }
  | {
      kind: 'cricket';
      now: number;
      /** When the ball leaves the bowler's hand, and how long it takes to the bat. */
      release: number | null;
      travel: number;
      line: 'off' | 'middle' | 'leg';
      length: 'full' | 'good' | 'short';
      shot: CricketStroke | null;
    }
  | {
      kind: 'drag';
      now: number;
      green: number;
      launched: boolean;
      /** How far down the strip (0..1). */
      you: number;
      rival: number;
      gear: number;
      revs: number;
      band: [number, number];
      nitro: boolean;
      over: boolean;
      won: boolean;
    };
export interface PenaltyShot {
  n: number;
  /** You kicked (or the computer did). */
  you: boolean;
  /** 0 left, 1 middle, 2 right; `dive` null = the keeper stood still. */
  col: number;
  top: boolean;
  dive: number | null;
  end: 'goal' | 'save' | 'over' | 'wide';
}
export interface CricketStroke {
  n: number;
  shot: string | null;
  runs: number;
  end: 'hit' | 'missed' | 'bowled' | 'caught' | 'left';
}

export interface Scene {
  /** One line of what is going on ("Your move", "Wait for green…"). */
  status?: string;
  /** Tone of the status line. */
  statusTone?: 'info' | 'good' | 'bad' | 'warn';
  stats?: SceneStat[];
  /** A question or prompt shown big. */
  prompt?: string;
  /** Facts the question is about (clues, statements), shown right under the prompt. */
  clues?: string[];
  /** Small text above the prompt (category, round). */
  promptLabel?: string;
  /** Keep two boards side by side on phones too (Find the difference). */
  gridsSideBySide?: boolean;
  /** Boards, side by side on wide screens. */
  grids?: SceneGrid[];
  /** Answer buttons, hand tiles, pads. */
  buttons?: SceneButton[];
  /** wheel = letters round a circle (Word connect). */
  buttonLayout?: 'grid' | 'row' | 'list' | 'pads' | 'wheel';
  input?: SceneInput;
  /** Controls under the board (arrows, rotate, hint, new deal). */
  controls?: SceneButton[];
  /** Lines of text (round results, feed of guesses), newest last. */
  lines?: { text: string; tone?: 'info' | 'good' | 'bad' | 'muted' }[];
  /** Big emoji or symbol in the middle (reaction pad, dice). */
  hero?: { text: string; bg?: string; fg?: string; action?: unknown; caption?: string };
  /** The same moment for the 3D pitch (three timing sports). */
  stage?: SceneStage;
  /** A drawing served by the web app (Logo Challenge), whole or partly covered. */
  mark?: SceneMark;
  /** Keyboard keys → actions (web arrow keys, letters). */
  keys?: Record<string, unknown>;
  /** Milliseconds until the device should send `tickAction` (falling blocks, timers). */
  tickMs?: number;
  tickAction?: unknown;
  /** When the room's timer runs out (epoch ms), for a countdown. */
  deadline?: number | null;
  /** The scene shows a running clock: redraw it a few times a second. */
  clock?: boolean;
  /**
   * A short tune to play once when `id` changes (Brain Arena sound games). Apps synthesise the
   * tones on the device; they also show a "Play again" button that replays it locally.
   */
  sound?: { id: string; notes: { hz: number; ms: number }[] };
  /** Show the drawing canvas (Sketch and guess); `canDraw` = you are drawing. */
  canvas?: { canDraw: boolean; round: number };
}

/**
 * Something to put on the 3D table. Scores and a status line alone are not: a race while everyone
 * plays their own run, or a live game that is over, would show an empty table with its host.
 */
export const sceneHasTable = (s: Scene): boolean =>
  !!(s.grids?.length || s.buttons?.length || s.hero || s.prompt || s.clues?.length || s.input || s.stage || s.mark); // prettier-ignore

/** Shared colours for scenes, readable on light and dark backgrounds. */
export const SCENE = {
  board: '#1E293B',
  cell: '#334155',
  cellLight: '#F8FAFC',
  ink: '#0F172A',
  white: '#FFFFFF',
  accent: '#6366F1',
  good: '#16A34A',
  bad: '#DC2626',
  warn: '#F59E0B',
  muted: '#94A3B8',
  seats: ['#3B82F6', '#EF4444', '#22C55E', '#F59E0B', '#A855F7', '#EC4899', '#14B8A6', '#F97316'],
} as const;
