/**
 * The Games hub (docs/games-hub.md): a catalogue of single-player, versus-computer and
 * multiplayer games, daily challenges, rooms for playing with colleagues or connections,
 * leaderboards and achievements. Light on the server by design: single-player and computer
 * games run on the device and the server only replays the compact action log once at the end;
 * multiplayer rooms keep one small document per game and move on with the shared rules.
 */
import type { GameAchievement } from './game-achievements.js';
import { z } from 'zod';
import { ClientIdSchema, ServerIdSchema } from './ids.js';
import { CHESS_LEVELS } from './games-chess.js';
import { BOTS, BOT_CANDIDATES } from './games-ai.js';
import { TRIVIA_CATEGORY_NAMES, type TriviaCategory } from './games-hub-content.js';
import { PARTY_RULES, SCRAMBLE_ROUND_MS, type RoomRules, type SceneCtx } from './games-party.js';
import {
  GAME_RULES,
  GameMoveError,
  seededRandom,
  topSeats,
  type GameOutcome,
  type GameRules,
} from './games-rules.js';
import type { Scene } from './games-scene.js';
import type { GameOutcomeKind, GameTally } from './game-stats.js';
import { SoloProgressSchema, type SoloProgress } from './games-resume.js';
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  PUZZLE_RULES,
  byLevel,
  difficultyRank,
  clone,
  type Difficulty,
  type SoloRules,
  type SoloStatus,
} from './games-solo.js';
import { QUICK_RULES, triviaSolo } from './games-solo-quick.js';
import { JIGDI_VARIANTS, NEW_PUZZLE_RULES } from './games-puzzles.js';
import { ARENA_RULES, WEBGL_RULES } from './games-3d.js';
import { FESTIVE_THEMES } from './games-adventure.js';
import { CANVAS_RULES } from './games-canvas.js';
import { DASH_THEMES } from './games-action.js';
import { TILE_TABLES } from './games-tiles.js';
import { RACE_SKIES } from './games-racing.js';
import { BRAIN_BATTLE_RULES } from './brain-battle.js';
import { LIVE_RULES, liveReport, type LiveSimReport, type LiveRoomState } from './games-live.js';
import { RACE_KINDS, RACE_RULES, setRaceBook, setRaceRules } from './games-race.js';
import {
  BATTLE_AGAIN_MS,
  BATTLE_FULL_MS,
  BATTLE_GONE_MS,
  battleWaitMs,
  COUNTDOWN_MS,
  MATCH_AWAY_MS,
  type RoomMatchView,
  type RoomMatch,
} from './games-match.js';
import { brainGame, brainRules } from './brain-registry.js';
import { ARCADE_RULES } from './games-arcade.js';
import { SPORTS_RULES } from './games-sports.js';
import { STRATEGY_ROOM_RULES, flood } from './games-strategy.js';
import { QUIZ_FORMATS, QUIZ_RULES, QUIZ_TOPICS, QUIZ_VARIANTS } from './games-quiz.js';

export { DIFFICULTIES, DIFFICULTY_LABELS, byLevel, difficultyRank, type Difficulty };

// ---------------------------------------------------------------- the catalogue

export const HUB_CATEGORIES = [
  { id: 'arcade3d', title: '3D & WebGL', emoji: '🕹️' },
  { id: 'arcade', title: 'Arcade', emoji: '🎮' },
  { id: 'adventure', title: 'Adventure', emoji: '🗺️' },
  { id: 'style', title: 'Style & grooming', emoji: '💇' },
  { id: 'jigsaw', title: 'Jigdi & jigsaw', emoji: '🖼️' },
  { id: 'brain', title: 'Brain & puzzles', emoji: '🧩' },
  { id: 'trivia', title: 'Trivia & knowledge', emoji: '🧠' },
  { id: 'social', title: 'Multiplayer & social', emoji: '🎲' },
  { id: 'strategy', title: 'Strategy', emoji: '♟️' },
  { id: 'racing', title: 'Racing', emoji: '🏎️' },
  { id: 'sports', title: 'Sports', emoji: '⚽' },
  { id: 'casual', title: 'Quick & casual', emoji: '⚡' },
  { id: 'team', title: 'Team building', emoji: '🤝' },
] as const;
export type HubCategory = (typeof HUB_CATEGORIES)[number]['id'];

/** Kinds of game people filter by (a game can be several). Kunal's list, 2026-12-18. */
export const GAME_GENRES = [
  { id: 'arcade', title: 'Arcade', emoji: '🕹️' },
  { id: 'strategy', title: 'Strategy', emoji: '♟️' },
  { id: 'puzzle', title: 'Puzzle', emoji: '🧩' },
  { id: 'brain', title: 'Brain', emoji: '🧠' },
  { id: 'memory', title: 'Memory', emoji: '🃏' },
  { id: 'multiplayer', title: 'Multiplayer', emoji: '👥' },
  { id: 'competitive', title: 'Competitive', emoji: '🏆' },
  { id: 'trivia', title: 'Trivia & quiz', emoji: '❓' },
  { id: 'word', title: 'Word', emoji: '🔤' },
  { id: 'casual', title: 'Casual', emoji: '☕' },
  { id: 'reaction', title: 'Reaction', emoji: '⚡' },
  { id: '3d', title: '3D', emoji: '🧊' },
  { id: 'webgl', title: 'WebGL', emoji: '✨' },
  { id: 'adventure', title: 'Adventure', emoji: '🗺️' },
  { id: 'racing', title: 'Racing', emoji: '🏎️' },
  { id: 'action', title: 'Action', emoji: '🔥' },
  { id: 'sports', title: 'Sports', emoji: '⚽' },
  { id: 'style', title: 'Style', emoji: '💇' },
] as const;
export type GameGenre = (typeof GAME_GENRES)[number]['id'];
const GENRE_IDS: Partial<Record<GameGenre, readonly string[]>> = {
  racing: ['dragrace'],
  action: ['neonrush', 'coinquest', 'skyglider', 'hophome'],
  sports: ['penalty', 'superover'],
  arcade: [
    'blockdrop',
    'blockfit',
    'reaction',
    'merge',
    'maze',
    'glowworm',
    'poprush',
    'gemswap',
    'dragrace',
  ],
  strategy: [
    'chess',
    'checkers',
    'fleet',
    'dots',
    'fourinrow',
    'ludo',
    'dominoes',
    'tictactoe',
    'flip',
    'seedsow',
    'flood',
  ],
  puzzle: [
    'flood',
    'jigdi',
    'nonogram',
    'maze',
    'sudoku',
    'teamsudoku',
    'mines',
    'slide',
    'lights',
    'crossword',
    'wordsearch',
    'solitaire',
    'blockfit',
    'merge',
  ],
  brain: [
    'quickmath',
    'sequence',
    'oddone',
    'numberguess',
    'nonogram',
    'sudoku',
    'lights',
    'mines',
    'slide',
  ],
  memory: ['memory', 'sequence', 'guesswho'],
  word: [
    'wordconnect',
    'wordsearch',
    'crossword',
    'scramble',
    'scramblebattle',
    'wordchain',
    'wordguess',
    'vocab',
  ],
  casual: ['rps', 'thisorthat', 'truths', 'numberguess', 'solitaire', 'sketch'],
  reaction: [
    'reaction',
    'rapidfire',
    'quickmath',
    'sequence',
    'oddone',
    'poprush',
    'penalty',
    'superover',
    'dragrace',
  ],
};
/** The kinds of game a game is (for the dashboard's filters and its info card). */
export function gameGenres(g: HubGame): GameGenre[] {
  const out = new Set<GameGenre>(g.genres ?? []);
  for (const [genre, ids] of Object.entries(GENRE_IDS))
    if (ids!.includes(g.id)) out.add(genre as GameGenre);
  const multi = g.modes.some((m) => m === 'two' || m === 'group' || m === 'teams');
  if (multi) out.add('multiplayer');
  if (multi || g.modes.includes('computer') || g.daily) out.add('competitive');
  if (g.category === 'trivia' || g.room === 'trivia') out.add('trivia');
  if (g.category === 'casual') out.add('casual');
  return GAME_GENRES.map((x) => x.id).filter((x) => out.has(x));
}

export const HUB_MODES = ['solo', 'computer', 'two', 'group', 'teams'] as const;
export type HubMode = (typeof HUB_MODES)[number];
export const HUB_MODE_LABELS: Record<HubMode, string> = {
  solo: 'Solo',
  computer: 'Vs computer',
  two: 'Two players',
  group: 'Group',
  teams: 'Team vs team',
};

export const ROOM_RULES = {
  ...GAME_RULES,
  ...PARTY_RULES,
  ...ARENA_RULES,
  ...BRAIN_BATTLE_RULES,
  ...STRATEGY_ROOM_RULES,
  ...RACE_RULES,
  ...LIVE_RULES,
} as Record<string, GameRules & Partial<Pick<RoomRules, 'scene'>>>;
export type RoomKind =
  | keyof typeof GAME_RULES
  | keyof typeof PARTY_RULES
  | keyof typeof ARENA_RULES
  | keyof typeof BRAIN_BATTLE_RULES
  | keyof typeof STRATEGY_ROOM_RULES
  | keyof typeof RACE_RULES
  | keyof typeof LIVE_RULES;

export interface HubGame {
  id: string;
  title: string;
  emoji: string;
  blurb: string;
  category: HubCategory;
  modes: HubMode[];
  /** Players in a room (two/group/teams). */
  players: { min: number; max: number };
  /** Rough length. */
  minutes: string;
  /** Easy / Medium / Hard offered (solo and computer). */
  difficulty: boolean;
  colors: [string, string];
  howTo: string[];
  /** Extra words for search. */
  tags: string[];
  /** Single-player rules id (solo mode). */
  solo?: string;
  /** Rules for rooms and computer games. */
  room?: RoomKind;
  /** Room settings this game always uses (trivia category…). */
  settings?: Record<string, unknown>;
  /**
   * Saved as you play and resumed later on any device (docs/games-hub.md → Resume). Every game
   * you can play alone or against the computer; timed games pause their clock while away.
   */
  resumable?: boolean;
  featured?: boolean;
  /** Part of the daily challenges. */
  daily?: boolean;
  /**
   * Ways to play one game (Jigdi: Classic, Timed, Rotating…). Each is `solo/<variant id>` in the
   * rules; the first is the default and the daily challenge.
   */
  variants?: readonly { id: string; title: string; emoji: string; blurb: string }[];
  /**
   * Draws itself instead of a scene: 'jigdi' (web and phone boards), 'webgl' (Three.js 3D
   * games; docs/games-3d.md), 'canvas' (the adventure and style games,
   * drawn by @sampledge/game-boards on web and phone; docs/games-adventure.md).
   */
  board?: 'jigdi' | 'webgl' | 'canvas';
  /** Added to the hub on this day (Recently added). */
  addedAt?: string;
  /** Extra kinds of game for filters (e.g. '3d', 'webgl'); the rest come from `gameGenres`. */
  genres?: readonly GameGenre[];
  /**
   * Variants picked as two or more choices (Quiz arena: format, then topic); the variant id is
   * the chosen option ids joined with '.'. Rooms only use axes marked `rooms`.
   */
  axes?: readonly {
    label: string;
    options: readonly {
      id: string;
      title: string;
      emoji: string;
      blurb?: string;
      solo?: boolean;
    }[];
  }[];
  /**
   * Folded into another game (the Quiz arena): not listed in the hub, but its id still opens,
   * plays, resumes and earns rewards, so old links and saved games keep working.
   */
  retired?: { into: string };
}

const g = (
  x: Omit<HubGame, 'tags' | 'difficulty'> & { tags?: string[]; difficulty?: boolean },
): HubGame => ({
  difficulty: false,
  tags: [],
  ...x,
  resumable: !!x.solo || x.modes.includes('computer'),
});
const ONE = { min: 1, max: 1 };
const trivia = (
  cat: TriviaCategory,
  emoji: string,
  colors: [string, string],
  extra: Partial<HubGame> = {},
): HubGame =>
  g({
    id: `trivia-${cat}`,
    title: `${TRIVIA_CATEGORY_NAMES[cat]} quiz`,
    emoji,
    blurb: `10 ${TRIVIA_CATEGORY_NAMES[cat].toLowerCase()} questions. Quick answers score more.`,
    category: cat === 'workplace' ? 'team' : 'trivia',
    modes: ['solo', 'group', 'teams'],
    players: { min: 2, max: 20 },
    minutes: '3 min',
    difficulty: true,
    colors,
    howTo: [
      'Pick one of four answers.',
      'Right answers score 100, plus up to 50 for speed.',
      'In a group, the first right answer earns 20 more.',
    ],
    tags: ['quiz', 'trivia', cat],
    solo: `trivia-${cat}`,
    room: 'trivia',
    settings: { category: cat },
    retired: { into: 'quiz' },
    ...extra,
  });

/** The adventure and style games: solo or a race on the same course (docs/games-adventure.md). */
const canvasGame = (
  x: Omit<HubGame, 'difficulty' | 'modes' | 'players' | 'room' | 'solo' | 'board'>,
): HubGame =>
  g({
    ...x,
    modes: ['solo', 'two', 'group'],
    players: { min: 2, max: 8 },
    difficulty: true,
    solo: x.id,
    room: 'arena',
    settings: { game: x.id },
    board: 'canvas',
    addedAt: x.addedAt ?? '2026-12-23',
  });

const GAME_LIST: HubGame[] = [
  // New games of the Gaming Center (2026-12-31, docs/games-center.md).
  canvasGame({
    id: 'brickbreak',
    title: 'Brick Breaker',
    emoji: '🧱',
    blurb: 'Bounce the ball off your paddle and clear the whole wall of bricks.',
    category: 'arcade',
    minutes: '2 min',
    colors: ['#312E81', '#F472B6'],
    howTo: [
      'Move the paddle with ← → or A D, or slide your finger.',
      'Where the ball meets the paddle decides where it flies next.',
      'Bricks with lines need more than one hit.',
      'Catch what falls: a wide paddle, three balls, a slow ball or one more life.',
    ],
    tags: ['bricks', 'breakout', 'paddle', 'ball', 'brick breaker'],
    genres: ['arcade', 'reaction', 'action'],
    featured: true,
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'bubbleshoot',
    title: 'Bubble Shooter',
    emoji: '🫧',
    blurb: 'Match three bubbles of one colour and bring the whole ceiling down.',
    category: 'arcade',
    minutes: '2 min',
    colors: ['#0369A1', '#22C55E'],
    howTo: [
      'Aim with your finger and let go, or turn with ← → and shoot with Space.',
      'Three or more alike pop. Bubbles left hanging fall and score double.',
      'Swap the bubble with the next one: the swap button or S.',
      'Shots that pop nothing bring a new row. Keep the bubbles above the line.',
    ],
    tags: ['bubbles', 'bubble pop', 'match three', 'colours', 'shooter'],
    genres: ['arcade', 'puzzle', 'casual'],
    featured: true,
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'mazechase',
    title: 'Maze Chase',
    emoji: '👻',
    blurb: 'Light the maze while the wisps chase you, then turn around and chase them.',
    category: 'arcade',
    minutes: '2 min',
    colors: ['#1E1B4B', '#F59E0B'],
    howTo: [
      'Go with the arrow keys or W A S D, or swipe. You keep going until a wall.',
      'Collect every small light to clear the maze.',
      'A big light scares the wisps for a while: catch them for extra points.',
      'A wisp that is not scared costs a life.',
    ],
    tags: ['maze', 'chase', 'ghosts', 'dots', 'labyrinth'],
    genres: ['arcade', 'action', 'reaction'],
    featured: true,
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'spacedefend',
    title: 'Space Defender',
    emoji: '👾',
    blurb: 'Hold the line against waves of drones, and then the mothership.',
    category: 'arcade',
    minutes: '2 min',
    colors: ['#020617', '#7C3AED'],
    howTo: [
      'Move with ← → or A D, or slide your finger. Your ship shoots by itself.',
      'Clear every wave before the drones come down to you.',
      'Stay clear of the pink bolts. A shield takes one hit.',
      'The last wave is the mothership.',
    ],
    tags: ['space', 'invaders', 'shooter', 'aliens', 'ship', 'waves'],
    genres: ['arcade', 'action', 'reaction'],
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'tapflyer',
    title: 'Tap Flyer',
    emoji: '🐤',
    blurb: 'One tap, one flap. Fly through every gap and pick up the stars.',
    category: 'casual',
    minutes: '1 min',
    colors: ['#38BDF8', '#F97316'],
    howTo: [
      'Tap the picture or press Space to flap. Let go and you sink.',
      'Fly through the gaps without touching the posts or the ground.',
      'A star waits in every gap.',
      'From the harder levels on, some gates move up and down.',
    ],
    tags: ['flappy', 'bird', 'tap', 'fly', 'one button', 'obstacles'],
    genres: ['arcade', 'casual', 'reaction'],
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'stacktower',
    title: 'Stack Tower',
    emoji: '🏗️',
    blurb: 'Drop each floor right on top of the last and build up to the stars.',
    category: 'casual',
    minutes: '1 min',
    colors: ['#6366F1', '#F0ABFC'],
    howTo: [
      'Tap, or press Space, when the moving block is over the tower.',
      'What hangs over is cut off, so the next floor is narrower.',
      'A perfect drop cuts nothing and scores more in a row.',
      'Miss the tower and you lose a life.',
    ],
    tags: ['stack', 'tower', 'blocks', 'build', 'one button', 'timing'],
    genres: ['arcade', 'casual', 'reaction'],
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'quicktap',
    title: 'Quick Tap',
    emoji: '👆',
    blurb: 'Stars pop up everywhere. Tap them fast and leave the traps alone.',
    category: 'casual',
    minutes: '45 s',
    colors: ['#7E22CE', '#22C55E'],
    howTo: [
      'Tap a star before its ring runs out. Quicker is worth more.',
      'Gold stars are worth the most and leave the soonest.',
      'Leave the black ones with a ✖: they cost a life.',
      'With keys: the arrows move the marker, Space taps.',
    ],
    tags: ['tap', 'reaction', 'fast', 'whack', 'speed'],
    genres: ['casual', 'reaction', 'arcade'],
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'timing',
    title: 'Timing Challenge',
    emoji: '⏱️',
    blurb: 'Stop the hand in the green, again and again, while it gets faster.',
    category: 'casual',
    minutes: '1 min',
    colors: ['#134E4A', '#FACC15'],
    howTo: [
      'Tap, or press Space, when the hand is in the green part.',
      'The yellow middle is perfect and worth twice as much.',
      'Every hit moves the green and makes it smaller.',
      'A miss costs a life.',
    ],
    tags: ['timing', 'stop', 'clock', 'one button', 'precision'],
    genres: ['casual', 'reaction'],
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'parking',
    title: 'Parking Challenge',
    emoji: '🅿️',
    blurb: 'Steer into the green bay without a scratch, before the time runs out.',
    category: 'racing',
    minutes: '2 min',
    colors: ['#334155', '#22C55E'],
    howTo: [
      'Drive with ↑, brake and reverse with ↓, and steer with ← →. On a phone use the buttons.',
      'Bring the whole car into the green bay and stop there.',
      'Cars, cones and kerbs cost a life.',
      'The more time is left, the more you score.',
    ],
    tags: ['parking', 'car', 'drive', 'steer', 'reverse'],
    genres: ['racing', 'casual'],
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'archery',
    title: 'Archery',
    emoji: '🏹',
    blurb: 'Nine arrows, a swaying bow and the wind. Can you find the gold?',
    category: 'sports',
    minutes: '1 min',
    colors: ['#0EA5E9', '#EF4444'],
    howTo: [
      'Aim with your finger and let go to shoot, or use the arrow keys and Space.',
      'The bow sways a little. Shoot when it is where you want it.',
      'The flag shows the wind: aim a little against it.',
      'The gold middle is 10. You need enough rings from nine arrows to win.',
    ],
    tags: ['archery', 'bow', 'arrow', 'target', 'wind'],
    genres: ['sports', 'casual'],
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'targetrange',
    title: 'Target Range',
    emoji: '🎯',
    blurb: 'Throw at the moving targets of a fairground stall. Spare the owls!',
    category: 'sports',
    minutes: '50 s',
    colors: ['#7C2D12', '#FACC15'],
    howTo: [
      'Tap a target to throw, or aim with the arrow keys and press Space.',
      'Six balls in the basket. Fill it with the basket button or R.',
      'Small gold targets are worth the most.',
      'Hitting an owl costs a life.',
    ],
    tags: ['target', 'throw', 'fair', 'carnival', 'aim'],
    genres: ['sports', 'arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'junglevine',
    title: 'Jungle Adventure',
    emoji: '🌴',
    blurb: 'Run through the jungle, jump the logs and swing from vine to vine over the rivers.',
    category: 'adventure',
    minutes: '1 min',
    colors: ['#166534', '#F59E0B'],
    howTo: [
      'You run by yourself. Tap the picture, or press Space, to jump.',
      'At a river, jump to the vine. Tap again to let go: far out on the swing takes you furthest.',
      'Jump over snakes and logs. Stay on the ground under a bird.',
      'Collect fruit on the way. Falling in or being bitten costs a life.',
    ],
    tags: ['jungle', 'vine', 'swing', 'run', 'jump', 'explorer'],
    genres: ['adventure', 'action', 'arcade'],
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'islandquest',
    title: 'Island Exploration',
    emoji: '🏝️',
    blurb: 'Uncover a new island step by step, find its lost relics and sail home before dark.',
    category: 'adventure',
    minutes: '2 min',
    colors: ['#0369A1', '#FBBF24'],
    howTo: [
      'Walk with the arrow keys or the buttons, or tap the side you want to go to.',
      'The compass counts the steps to the nearest relic. Fewer steps: you are getting closer.',
      'The ⚠ says how many hidden pits are right beside you. Falling in costs a life.',
      'Trees are slow to walk through. Shells are extra points.',
      'When every relic is found, get back to the boat before dark.',
    ],
    tags: ['island', 'explore', 'treasure', 'compass', 'map', 'search'],
    genres: ['adventure', 'strategy'],
    addedAt: '2026-12-31',
  }),
  canvasGame({
    id: 'cardpeaks',
    title: 'Card Peaks',
    emoji: '🃏',
    blurb: 'Clear three peaks of cards, always one higher or one lower. Long runs pay the most.',
    category: 'casual',
    minutes: '4 min',
    colors: ['#0F766E', '#4338CA'],
    howTo: [
      'Tap an open card that is one higher or one lower than the card beside the pile. Colours don’t matter.',
      'An ace goes on a king and on a two.',
      'Cards turn over when nothing lies on them any more.',
      'Nothing fits? Turn a card from the pile. That ends your run.',
    ],
    tags: ['cards', 'solitaire', 'patience', 'peaks', 'run'],
    genres: ['casual', 'strategy'],
    addedAt: '2026-12-31',
  }),
  // Action (2026-12-27, docs/games-action.md).
  canvasGame({
    id: 'templedash',
    title: 'Temple Dash',
    emoji: '🏃',
    blurb: 'Run through a crumbling temple: change lanes, jump the gaps and slide under the beams.',
    category: 'adventure',
    minutes: '2 min',
    colors: ['#15803D', '#B45309'],
    howTo: [
      'Change lane with ← →, jump with ↑ or Space and slide with ↓. On a phone, swipe.',
      'Jump low walls and holes, slide under beams, and go round the pillars.',
      'Coins are 10 and gems 50, worth up to five times more in a row.',
      'Magnets, shields and double points help you to the gate at the end.',
    ],
    tags: ['runner', 'endless runner', 'temple', 'run', 'jump', 'slide', 'obstacle'],
    genres: ['action', 'arcade', '3d', 'reaction'],
    variants: DASH_THEMES,
    featured: true,
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'starvoyager',
    title: 'Star Voyager',
    emoji: '🚀',
    blurb: 'Fly through glowing rings and dodge drifting rocks on the way to the space station.',
    category: 'adventure',
    minutes: '2 min',
    colors: ['#312E81', '#DB2777'],
    howTo: [
      'Fly with the arrow keys or WASD, or let the ship follow your finger.',
      'Rings are 40 points, and up to five times more when you miss none.',
      'Rocks cost a life. A shield takes one hit for you, and a boost doubles the rings.',
      'Reach the station with enough rings to win.',
    ],
    tags: ['space', 'fly', 'ship', 'rings', 'asteroids', 'flying'],
    genres: ['action', 'arcade', '3d', 'reaction'],
    featured: true,
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'skybounce',
    title: 'Sky Bounce',
    emoji: '🦊',
    blurb: 'Bounce from ledge to ledge, up and up, until you are above the clouds.',
    category: 'adventure',
    minutes: '1 min',
    colors: ['#0EA5E9', '#22C55E'],
    howTo: [
      'You bounce by yourself. Steer with ← → or by holding a side of the picture.',
      'Leave on one side and you come in on the other.',
      'Sandy ledges break after one bounce, blue ones move, and springs throw you high.',
      'Land on storm clouds from above to pop them. Falling costs a life.',
    ],
    tags: ['jump', 'platform', 'bounce', 'climb', 'jumping'],
    genres: ['action', 'arcade', '3d', 'reaction'],
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'stormsurvivor',
    title: 'Storm Survivor',
    emoji: '⛈️',
    blurb: 'Lightning, rolling rocks and a whirlwind that follows you. Last until the sky clears.',
    category: 'adventure',
    minutes: '1 min',
    colors: ['#1E293B', '#CA8A04'],
    howTo: [
      'Run with the arrow keys or WASD, or towards your finger.',
      'Leave the yellow circles before the lightning strikes.',
      'Pick up enough crystals before the storm is over.',
      'Four waves, each one faster. Shields, hearts and slow time help.',
    ],
    tags: ['survival', 'dodge', 'storm', 'lightning', 'arena'],
    genres: ['action', 'arcade', '3d', 'reaction'],
    addedAt: '2026-12-27',
  }),
  // Sports (2026-12-27, docs/games-sports.md).
  canvasGame({
    id: 'pool',
    title: 'Pocket Pool',
    emoji: '🎱',
    blurb:
      'A full frame of pool against the computer: plain balls for you, stripes for it, the black last.',
    category: 'sports',
    minutes: '4 min',
    colors: ['#0F766E', '#6B21A8'],
    howTo: [
      'Pull back on the picture and let go. Or turn with ← →, set the power with ↑ ↓ and press Space.',
      'Pot your seven plain balls, then the black. A pot gives you another shot.',
      'Hitting a stripe first or potting the white is a foul and ends your turn.',
      'Potting the black too early loses the frame.',
    ],
    tags: ['pool', 'billiards', 'snooker', '8 ball', 'cue', 'pockets'],
    genres: ['sports', '3d', 'arcade', 'strategy'],
    featured: true,
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'carrom',
    title: 'Carrom Club',
    emoji: '🟠',
    blurb: 'Flick the striker, pocket your light pieces first and take the queen for a bonus.',
    category: 'sports',
    minutes: '3 min',
    colors: ['#B45309', '#7C2D12'],
    howTo: [
      'Move the striker along the line, then pull back and let go. On a keyboard: A D to move, ← → to aim, ↑ ↓ for power, Space to flick.',
      'Pocket your six light pieces before the computer pockets its dark ones.',
      'A pocketed piece gives you another turn. The red queen is worth 150.',
      'Pocket the striker and one of your pieces comes back.',
    ],
    tags: ['carrom', 'carom', 'board', 'striker', 'queen', 'flick'],
    genres: ['sports', '3d', 'arcade', 'strategy'],
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'bowling',
    title: 'Tenpin Bowling',
    emoji: '🎳',
    blurb: 'Ten frames, real scoring, strikes and spares. Read the lane and bend the ball.',
    category: 'sports',
    minutes: '3 min',
    colors: ['#7C3AED', '#DC2626'],
    howTo: [
      'Pull back and let go, or set your place, aim, power and spin and press Bowl.',
      'A strike counts the next two balls as well, a spare the next one.',
      'The arrows show how the lane pulls the ball. Aim or spin against it.',
      'Beginner and Easy have bumpers instead of gutters.',
    ],
    tags: ['bowling', 'pins', 'strike', 'spare', 'tenpin'],
    genres: ['sports', '3d', 'arcade'],
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'minigolf',
    title: 'Mini Golf',
    emoji: '⛳',
    blurb: 'Nine little holes with sand, ponds, slopes and sliding gates.',
    category: 'sports',
    minutes: '4 min',
    colors: ['#16A34A', '#0EA5E9'],
    howTo: [
      'Pull back on the picture and let go. Or turn with ← →, set the power with ↑ ↓ and press Space.',
      'Use the walls: a good bounce saves a stroke.',
      'Sand slows the ball, slopes push it, and water costs a stroke.',
      'Finish the round within the strokes your level allows.',
    ],
    tags: ['golf', 'putt', 'crazy golf', 'holes', 'par'],
    genres: ['sports', '3d', 'arcade'],
    featured: true,
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'hoops',
    title: 'Hoop Hero',
    emoji: '🏀',
    blurb: '75 seconds on the court. Find your range and keep the net swinging.',
    category: 'sports',
    minutes: '75 s',
    colors: ['#EA580C', '#1D4ED8'],
    howTo: [
      'Pull back on the picture and let go. Or turn with ← →, set the power with ↑ ↓ and press Space.',
      'A clean basket is a swish and pays more. So do baskets in a row.',
      'You shoot from a new place after every basket.',
      'From Hard up the hoop slides from side to side.',
    ],
    tags: ['basketball', 'hoop', 'shoot', 'three pointer'],
    genres: ['sports', '3d', 'arcade', 'reaction'],
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'bullseye',
    title: 'Bean Bag Bullseye',
    emoji: '🎯',
    blurb: 'Twelve bean bags, one board, and a breeze that will not keep still.',
    category: 'sports',
    minutes: '2 min',
    colors: ['#DC2626', '#0284C7'],
    howTo: [
      'Pull back on the picture and let go. Or turn with ← →, set the power with ↑ ↓ and press Space.',
      'The middle is 10 points, the outer ring 2.',
      'Read the wind at the top right and aim against it.',
      'From Medium up the board slides while you aim.',
    ],
    tags: ['target', 'throw', 'aim', 'precision', 'bean bag'],
    genres: ['sports', '3d', 'arcade'],
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'pingpong',
    title: 'Table Tennis',
    emoji: '🏓',
    blurb: 'Fast rallies against the computer. First to seven, two points clear.',
    category: 'sports',
    minutes: '2 min',
    colors: ['#1D4ED8', '#DC2626'],
    howTo: [
      'Get your bat to the ball with ← →, or put your finger where you want it. You hit by yourself.',
      'Keep moving as you hit to send the ball to that side.',
      'Hold ↑ (or Hard) to hit it hard. On a low ball that can go long.',
      'The rally gets faster the longer it lasts.',
    ],
    tags: ['ping pong', 'table tennis', 'racket', 'rally'],
    genres: ['sports', '3d', 'arcade', 'reaction'],
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'badminton',
    title: 'Badminton',
    emoji: '🏸',
    blurb: 'Cover the whole court, lift it deep and smash when it is high.',
    category: 'sports',
    minutes: '3 min',
    colors: ['#15803D', '#0F766E'],
    howTo: [
      'Run with the arrow keys or WASD, or towards your finger. You hit by yourself.',
      'Be in the ring when the shuttle comes down.',
      'Move left or right as you hit to aim. Forward plays it hard when it is high, back drops it short.',
      'First to seven, two points clear.',
    ],
    tags: ['badminton', 'shuttle', 'racket', 'smash', 'rally'],
    genres: ['sports', '3d', 'arcade', 'reaction'],
    addedAt: '2026-12-27',
  }),
  // Mahjong Pairs (2026-12-27, docs/games-sports.md).
  canvasGame({
    id: 'mahjong',
    title: 'Mahjong Pairs',
    emoji: '🀄',
    blurb: 'Find matching tiles that are free on one side and clear the table layer by layer.',
    category: 'strategy',
    minutes: '5 min',
    colors: ['#0F766E', '#DC2626'],
    howTo: [
      'Tap two tiles with the same face to take them away.',
      'A tile is free when nothing lies on it and its left or right side is open.',
      'Pairs taken quickly one after the other are worth more.',
      'Hints show a pair and Shuffle lays the tiles out again. Every deal can be solved.',
    ],
    tags: ['mahjong', 'tiles', 'solitaire', 'pairs', 'matching'],
    genres: ['strategy', 'puzzle', 'brain', 'casual'],
    variants: TILE_TABLES,
    addedAt: '2026-12-27',
  }),
  // Racing (2026-12-27, docs/games-racing.md): one engine, seven kinds of race.
  canvasGame({
    id: 'cityrace',
    title: 'City Circuit',
    emoji: '🏎️',
    blurb:
      'Two laps through the city against five drivers. Corner cleanly, save your nitro, take the flag.',
    category: 'racing',
    minutes: '2 min',
    colors: ['#2563EB', '#F97316'],
    howTo: [
      'Your car pulls away by itself. Steer with ← → (or A / D), or hold the left or right half of the picture.',
      'Brake with ↓ or S before a sharp bend. Space or ↑ fires the nitro you have saved.',
      'Coins are 10 points, a blue canister fills the nitro, and every car you pass is worth more.',
      'Finish in the top three to win. On Expert it takes second place, on Impossible only first.',
    ],
    tags: ['racing', 'cars', 'street', 'circuit', 'driving', 'nitro'],
    genres: ['racing', '3d', 'arcade', 'reaction'],
    variants: RACE_SKIES,
    featured: true,
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'formula',
    title: 'Formula Sprint',
    emoji: '🏁',
    blurb: 'Open-wheel cars, huge speed and seven rivals. Two laps, no room for mistakes.',
    category: 'racing',
    minutes: '2 min',
    colors: ['#DC2626', '#1E293B'],
    howTo: [
      'Steer with ← → (or A / D). These cars turn quickly, so use small touches.',
      'Leaving the road costs two thirds of your speed. Brake with ↓ before the tight bends.',
      'Follow close behind a rival, then use nitro (Space or ↑) to pass on the straight.',
      'Finish in the top three to win. On Expert it takes second place, on Impossible only first.',
    ],
    tags: ['racing', 'cars', 'formula', 'open wheel', 'circuit', 'driving', 'speed'],
    genres: ['racing', '3d', 'arcade', 'reaction'],
    variants: RACE_SKIES,

    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'highwayrush',
    title: 'Highway Rush',
    emoji: '🚗',
    blurb:
      'Weave through busy traffic to the next checkpoint. The closer you pass, the more it pays.',
    category: 'racing',
    minutes: '2 min',
    colors: ['#0EA5E9', '#475569'],
    howTo: [
      'Steer with ← → (or A / D) and brake with ↓. Space or ↑ is nitro.',
      'Passing close to a car is a near miss: 15 points, more for each one in a row, and a little nitro.',
      'A crash costs one of three lives and nearly all of your speed.',
      'Every checkpoint adds time. Reach the end before the clock or your lives run out.',
    ],
    tags: ['racing', 'cars', 'traffic', 'highway', 'endless', 'driving', 'obstacle avoidance'],
    genres: ['racing', '3d', 'arcade', 'reaction'],
    variants: RACE_SKIES,
    featured: true,
    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'motorush',
    title: 'Moto Rush',
    emoji: '🏍️',
    blurb: 'A fast motorcycle, narrow gaps and three riders to beat.',
    category: 'racing',
    minutes: '2 min',
    colors: ['#EA580C', '#0F766E'],
    howTo: [
      'Lean with ← → (or A / D). The bike is thin, so it fits between the lanes.',
      'Near misses pay more in a row and fill the nitro. Fire it with Space or ↑.',
      'A crash costs one of three lives. Hearts on the road give one back.',
      'Reach the end of the road before the clock runs out.',
    ],
    tags: ['racing', 'motorcycle', 'bike', 'traffic', 'driving', 'speed'],
    genres: ['racing', '3d', 'arcade', 'reaction'],
    variants: RACE_SKIES,

    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'driftpass',
    title: 'Drift Pass',
    emoji: '🌀',
    blurb: 'A mountain road made for sliding. Link your drifts and hold them as long as you dare.',
    category: 'racing',
    minutes: '2 min',
    colors: ['#7C3AED', '#DB2777'],
    howTo: [
      'In a bend, hold ↓ (or S) while you steer to start a drift.',
      'Points pile up while you slide and are banked when you straighten up. Link drifts for a bonus.',
      'Leave the road and the drift you were building is lost.',
      'Bank enough drift points before the finish. The level sets how many.',
    ],
    tags: ['racing', 'cars', 'drift', 'mountain', 'driving', 'skill'],
    genres: ['racing', '3d', 'arcade', 'reaction'],
    variants: RACE_SKIES,

    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'dunerally',
    title: 'Dune Rally',
    emoji: '🏜️',
    blurb: 'Off the tarmac: ramps, rocks and deep sand, with three buggies on your tail.',
    category: 'racing',
    minutes: '2 min',
    colors: ['#D97706', '#92400E'],
    howTo: [
      'Steer with ← → (or A / D), brake with ↓, nitro with Space or ↑.',
      'Drive onto a ramp to fly over rocks. A clean landing is a bonus.',
      'Rocks cost one of four lives. The sand beside the track is slower, but you can use it.',
      'Pass the checkpoints in time and reach the flag.',
    ],
    tags: ['racing', 'off-road', 'rally', 'buggy', 'desert', 'jump', 'driving'],
    genres: ['racing', '3d', 'arcade', 'reaction'],
    variants: RACE_SKIES,

    addedAt: '2026-12-27',
  }),
  canvasGame({
    id: 'timetrial',
    title: 'Time Trial',
    emoji: '⏱️',
    blurb: 'Just you, the cones and the clock. Find the perfect line for gold.',
    category: 'racing',
    minutes: '2 min',
    colors: ['#0D9488', '#1D4ED8'],
    howTo: [
      'Steer with ← → (or A / D), brake with ↓, nitro with Space or ↑.',
      'Every cone you hit slows you down. A clean run is a bonus.',
      'Two laps of the same road: learn it on the first, attack on the second.',
      'Beat the bronze time to win. Medium and Hard ask for silver, Expert and Impossible for gold.',
    ],
    tags: ['racing', 'cars', 'time attack', 'cones', 'driving', 'precision'],
    genres: ['racing', '3d', 'arcade', 'reaction'],
    variants: RACE_SKIES,

    addedAt: '2026-12-27',
  }),
  // Adventure and style games (2026-12-23, docs/games-adventure.md): animated boards on web and phone.
  canvasGame({
    id: 'coinquest',
    title: 'Coin Quest',
    emoji: '🦊',
    blurb: 'Run, jump and bounce through three hand-made worlds. Grab every coin on the way.',
    category: 'adventure',
    minutes: '4 min',
    colors: ['#38BDF8', '#16A34A'],
    howTo: [
      'Run with ← → (or A / D). Jump with ↑, W or Space; hold it for a higher jump.',
      'Coins are 10 points, gems 50. Bump a ? box from below for three coins.',
      'Bounce on a Boing from above. Bounces in a row without landing are worth up to five times more. Touching one from the side costs a life, and so do thorns and falling.',
      'The flag half way is your restart point. Reach the gate before the time runs out, three stages in a row.',
    ],
    tags: ['platformer', 'jump', 'run', 'coins', 'adventure', 'arcade', 'collect'],
    genres: ['adventure', 'arcade', 'reaction'],
    featured: true,
  }),
  canvasGame({
    id: 'skyglider',
    title: 'Sky Glider',
    emoji: '🪂',
    blurb: 'Fly a paper glider through drifting cloud gates and scoop up the stars.',
    category: 'adventure',
    minutes: '2 min',
    colors: ['#0EA5E9', '#6366F1'],
    howTo: [
      'Hold ↑, W, Space or the screen to climb. Let go to glide down.',
      'Fly through the gap in every cloud gate. Hitting a cloud costs a life.',
      'Stars are 10 points and big stars 40, worth up to five times more in a row. Every gate you clear is 25.',
      'From Medium up, some gates drift up and down.',
    ],
    tags: ['flying', 'fly', 'plane', 'endless', 'arcade', 'stars'],
    genres: ['adventure', 'arcade', 'reaction'],
  }),
  canvasGame({
    id: 'festivecatch',
    title: 'Festive Catch',
    emoji: '🎁',
    blurb:
      'Presents, sweets, fruit and colours fall from the sky. Pick a season and catch them all.',
    category: 'adventure',
    minutes: '2 min',
    colors: ['#DC2626', '#F59E0B'],
    howTo: [
      'Slide the basket with ← → (or A / D), or press and move: it follows your finger or mouse.',
      'Good things are 10 points and the shining one 50, worth up to five times more in a row.',
      'The odd one out (a rock, a cracker, a bee) costs a life. A heart gives one back.',
      'Catch the helpers: a magnet, slow time, double points and a shield.',
      'Three waves, each faster, then a bonus wave. Catch enough of the good things to win: half on Beginner, three quarters on Impossible.',
    ],
    tags: ['catch', 'festival', 'christmas', 'diwali', 'holi', 'harvest', 'new year', 'seasonal'],
    genres: ['adventure', 'casual', 'arcade', 'reaction'],
    variants: FESTIVE_THEMES,
  }),
  canvasGame({
    id: 'treasuredive',
    title: 'Treasure Dive',
    emoji: '🤿',
    blurb: 'Dive a winding sea cave for treasure and get back to the boat before your air is gone.',
    category: 'adventure',
    minutes: '3 min',
    colors: ['#0891B2', '#1E3A8A'],
    howTo: [
      'Swim with the arrow keys, WASD or the pad.',
      'Collect the treasure you need, then swim back up to the boat. Deeper treasure is worth more, and extra treasure is a bonus.',
      'Watch your air. Bubble pots give half a tank, and the surface fills it. Out of air costs a life.',
      'Jellyfish sting: go round them.',
    ],
    tags: ['treasure', 'swim', 'dive', 'sea', 'hunt', 'explore', 'maze'],
    genres: ['adventure', 'arcade'],
  }),
  canvasGame({
    id: 'hophome',
    title: 'Hop Home',
    emoji: '🐸',
    blurb: 'Hop over busy roads and floating logs to get three frogs safely home.',
    category: 'adventure',
    minutes: '3 min',
    colors: ['#65A30D', '#0D9488'],
    howTo: [
      'Hop with the arrow keys, WASD, the pad or a swipe.',
      'Cars cost a life. On the river stay on the logs: the water and the edges cost a life too.',
      'Every new row is 10 points, coins on the grass 30, and getting home 150 plus time left.',
      'Finish in an empty doorway. Three frogs home and you win.',
    ],
    tags: ['frog', 'cross', 'road', 'river', 'hop', 'obstacle', 'arcade'],
    genres: ['adventure', 'arcade', 'reaction'],
  }),
  canvasGame({
    id: 'snipstudio',
    title: 'Snip Studio',
    emoji: '💈',
    blurb:
      'Wash, trim, colour and finish. Turn three shaggy clients into the picture they brought.',
    category: 'style',
    minutes: '4 min',
    colors: ['#F43F5E', '#7C3AED'],
    howTo: [
      'Rub away all the bubbles to wash.',
      'Drag the scissors over the hair outside the dotted line. Cutting inside the line costs marks.',
      'When nine tenths of the extra hair is gone, go on to colour, then the finishing touch. Pick what the picture shows.',
      'Each client is marked out of 100: 70 for the cut, 15 for the colour, 15 for the finish. Your average decides if you win.',
    ],
    tags: ['grooming', 'hair', 'barber', 'salon', 'beard', 'makeover', 'santa'],
    genres: ['style', 'casual'],
    featured: true,
  }),
  canvasGame({
    id: 'stylematch',
    title: 'Style Match',
    emoji: '👗',
    blurb: 'Study the look, then dress each guest for their event from memory.',
    category: 'style',
    minutes: '4 min',
    colors: ['#EC4899', '#8B5CF6'],
    howTo: [
      'Look at the card: outfit, colour, hat, neck, glasses and hair.',
      'The card closes after a few seconds (on Beginner it stays open). You can peek twice a round, for 20 points each.',
      'Pick every piece, then press Ready. A perfect look earns 60 more plus time left.',
      'Under two thirds right costs a life. Dress six guests to win.',
    ],
    tags: ['dress up', 'fashion', 'outfit', 'memory', 'makeover', 'avatar', 'styling'],
    genres: ['style', 'memory', 'casual'],
  }),
  canvasGame({
    id: 'salonrush',
    title: 'Salon Rush',
    emoji: '💇',
    blurb:
      'A full waiting room and only a few chairs. Give everyone what they need before they leave.',
    category: 'style',
    minutes: '3 min',
    colors: ['#14B8A6', '#DB2777'],
    howTo: [
      'Each guest shows what they need next. Pick that tool, then tap their chair (or press the tool and chair numbers).',
      'The right tool is 10 points. The wrong one uses up three seconds of their patience.',
      'Happy guests in a row are worth more, and so is patience left over.',
      'A guest who runs out of patience costs a life. Serve everyone to win.',
    ],
    tags: ['salon', 'grooming', 'time', 'management', 'customers', 'makeover'],
    genres: ['style', 'reaction', 'casual'],
  }),
  // 3D & WebGL (2026-12-18, docs/games-3d.md): drawn with Three.js.
  g({
    id: 'neonrush',
    title: 'Neon Rush 3D',
    emoji: '🏎️',
    blurb: 'Race a neon track through seven glowing zones. Dodge, jump and grab every orb.',
    category: 'arcade3d',
    modes: ['solo', 'two', 'group'],
    players: { min: 2, max: 8 },
    minutes: '3 min',
    difficulty: true,
    colors: ['#22D3EE', '#C026D3'],
    howTo: [
      'Steer with ← → (or A / D, or swipe). Jump with ↑, W or Space (or tap).',
      'Walls block a lane: change lanes. Low bars: jump. Sliding blocks and laser gates move, so watch their rhythm.',
      'Orbs build a combo up to ×5. Gold high orbs need a jump. ×2 doubles points for 10 seconds; a shield takes one hit.',
      'Clear all seven zones (with two bonus rounds) to finish. Speed rises in every zone.',
      'Impossible: no shields, two-lane lasers and fast sliders from the first zone.',
    ],
    tags: ['3d', 'webgl', 'runner', 'racing', 'arcade', 'neon', 'reaction'],
    genres: ['3d', 'webgl', 'arcade', 'reaction'],
    solo: 'neonrush',
    room: 'arena',
    settings: { game: 'neonrush' },
    board: 'webgl',
    featured: true,
    addedAt: '2026-12-18',
  }),
  g({
    id: 'colorclash',
    title: 'Color Clash 3D',
    emoji: '🎨',
    blurb:
      'Spinning 3D shapes in colour, pattern and form. Match, spot the odd one, finish the pattern.',
    category: 'arcade3d',
    modes: ['solo', 'two', 'group'],
    players: { min: 2, max: 8 },
    minutes: '4 min',
    difficulty: true,
    colors: ['#F97316', '#7C3AED'],
    howTo: [
      'Each round asks one thing: find the exact match, the odd one out, what comes next, or mix two objects.',
      'Every colour also has a name and its own symbol (● Red, ■ Blue, ▲ Green…), so you never need to tell colours apart by eye.',
      'Click or tap an object, or press its number key. Quick right answers score more; streaks multiply.',
      'A wrong pick or running out of time costs a life. Four levels of five rounds.',
      'Impossible: the target hides after a moment, more look-alikes, less time.',
    ],
    tags: ['3d', 'webgl', 'colour', 'color', 'pattern', 'shapes', 'match', 'puzzle'],
    genres: ['3d', 'webgl', 'puzzle', 'brain', 'reaction'],
    solo: 'colorclash',
    room: 'arena',
    settings: { game: 'colorclash' },
    board: 'webgl',
    featured: true,
    addedAt: '2026-12-18',
  }),
  g({
    id: 'mindmatrix',
    title: 'Mind Matrix 3D',
    emoji: '🧠',
    blurb:
      'A floating 3D matrix tests memory, patterns and spatial sense. Four levels, sixteen challenges.',
    category: 'arcade3d',
    modes: ['solo', 'two', 'group'],
    players: { min: 2, max: 8 },
    minutes: '6 min',
    difficulty: true,
    colors: ['#0EA5E9', '#4F46E5'],
    howTo: [
      'Sequence: watch the tiles light up, then tap them in the same order.',
      'Pattern: remember the lit tiles, then tap all of them.',
      'Rotate: pick the shape that is the same as the model, only turned. Mirror images are traps.',
      'Count: count the cubes. Drag to turn the view; every cube sits on the one below.',
      'Answer before the timer runs out. Impossible: sequences are tapped back in reverse.',
    ],
    tags: ['3d', 'webgl', 'memory', 'brain', 'logic', 'spatial', 'sequence', 'puzzle'],
    genres: ['3d', 'webgl', 'brain', 'memory', 'puzzle'],
    solo: 'mindmatrix',
    room: 'arena',
    settings: { game: 'mindmatrix' },
    board: 'webgl',
    featured: true,
    addedAt: '2026-12-18',
  }),
  // Jigdi & jigsaw (2026-12-18)
  g({
    id: 'jigdi',
    title: 'Jigdi',
    emoji: '🧩',
    blurb: 'Real jigsaw pieces. Drag, snap and watch the picture come together.',
    category: 'jigsaw',
    modes: ['solo'],
    players: ONE,
    minutes: '8 min',
    difficulty: true,
    colors: ['#F97316', '#DB2777'],
    howTo: [
      'Drag a piece from the tray onto the board. It snaps in when it is in the right place.',
      'Start with the corners and the straight edges.',
      'Rotating pieces: tap a piece to turn it upright before placing it.',
      'Hints light up where a piece goes. Undo takes the last piece back.',
      'Impossible: 108 turned pieces and no picture to look at.',
    ],
    tags: ['jigsaw', 'jigdi', 'puzzle', 'picture', 'pieces', 'photo'],
    solo: 'jigdi',
    variants: JIGDI_VARIANTS,
    board: 'jigdi',
    featured: true,
    daily: true,
    addedAt: '2026-12-18',
  }),
  // Brain & puzzles
  g({
    id: 'nonogram',
    title: 'Nonogram',
    emoji: '🎨',
    blurb: 'Use the number clues to paint the hidden pixel picture.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '8 min',
    difficulty: true,
    colors: ['#4338CA', '#0EA5E9'],
    howTo: [
      'Each number is a run of filled squares in that row or column, in order.',
      'Runs are separated by at least one empty square.',
      'Mark squares you know are empty with ✕ (right-click or long-press).',
      'Wrong fills cost a life. Impossible: no checking until you press Check.',
    ],
    tags: ['picross', 'griddlers', 'logic', 'pixel', 'picture'],
    solo: 'nonogram',
    addedAt: '2026-12-18',
  }),
  g({
    id: 'blockfit',
    title: 'Block fit',
    emoji: '🟪',
    blurb: 'Place shapes on the board and clear full rows and columns. Nothing falls.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '5 min',
    difficulty: true,
    colors: ['#7C3AED', '#F43F5E'],
    howTo: [
      'Pick one of the three shapes, then tap where its top-left square goes.',
      'A full row or column clears. Clearing several at once scores much more.',
      'The game ends when none of your shapes fit. Reach the goal to win.',
      'Expert and Impossible: stones drop onto the board every few turns.',
    ],
    tags: ['blocks', 'puzzle', 'shapes', 'lines'],
    solo: 'blockfit',
    addedAt: '2026-12-18',
  }),
  g({
    id: 'maze',
    title: 'Maze runner',
    emoji: '🧭',
    blurb: 'Find your way out. Higher levels add keys, loops and fog.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '3 min',
    difficulty: true,
    colors: ['#0F766E', '#1E3A8A'],
    howTo: [
      'Move with the arrow keys or the buttons.',
      'Hard and up: collect every 🔑 before the door opens.',
      'Expert and Impossible: you only see the squares around you, and the clock runs.',
      'Fewer steps and less time score more.',
    ],
    tags: ['maze', 'labyrinth', 'path', 'logic'],
    solo: 'maze',
    addedAt: '2026-12-18',
  }),
  g({
    id: 'wordconnect',
    title: 'Word connect',
    emoji: '🔤',
    blurb: 'Join letters from the wheel to fill every word on the board.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '5 min',
    difficulty: true,
    colors: ['#059669', '#CA8A04'],
    howTo: [
      'Tap letters in order to spell a word, then press Enter (or type it).',
      'Every word on the board uses only the wheel’s letters.',
      'Other real words count as bonus words.',
      'Impossible: words of 4+ letters, no hints, and 2½ minutes.',
    ],
    tags: ['words', 'anagram', 'vocabulary', 'spelling'],
    solo: 'wordconnect',
    addedAt: '2026-12-18',
  }),
  g({
    id: 'sudoku',
    title: 'Sudoku',
    emoji: '🔢',
    blurb: 'Fill the grid so every row, column and box has 1 to 9.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '10 min',
    difficulty: true,
    colors: ['#4F46E5', '#7C3AED'],
    howTo: [
      'Tap a square, then a number.',
      'Each row, column and 3×3 box holds 1–9 once.',
      'Five mistakes and the puzzle is over.',
    ],
    tags: ['numbers', 'logic', 'puzzle'],
    solo: 'sudoku',
    resumable: true,
    featured: true,
    daily: true,
  }),
  g({
    id: 'chess',
    title: 'Chess',
    emoji: '♟️',
    blurb: 'The full game in 3D or 2D. Six computer levels, clocks, and boards to choose from.',
    category: 'strategy',
    modes: ['computer', 'two'],
    players: { min: 2, max: 2 },
    minutes: '20+ min',
    difficulty: true,
    colors: ['#334155', '#0F766E'],
    howTo: [
      'Tap a piece to see where it can go, or drag it there.',
      'Checkmate the other king to win.',
      'In 3D, drag beside the pieces to walk round the board and scroll or pinch to come closer.',
      'Play White or Black, with or without a clock. Undo and hints lower the points for a win.',
    ],
    tags: ['board', 'strategy'],
    room: 'chess',
    featured: true,
  }),
  canvasGame({
    id: 'chesspuzzles',
    title: 'Chess puzzles',
    emoji: '♞',
    blurb: 'Find the one move that forces checkmate. Five positions, from mate in one to three.',
    category: 'strategy',
    minutes: '5 min',
    colors: ['#7C3AED', '#334155'],
    howTo: [
      'Tap a piece, then the square it goes to. The other side answers by itself.',
      'Each puzzle says how many moves you have until mate.',
      'A wrong move costs one of three lives. A hint or a wrong move halves that puzzle’s points.',
      'There is a new set every day in the daily challenge, the same for everyone.',
    ],
    tags: ['chess', 'checkmate', 'tactics', 'board', 'puzzle', 'daily'],
    genres: ['strategy', 'puzzle'],
    daily: true,
    featured: true,
  }),
  g({
    id: 'mines',
    title: 'Mine finder',
    emoji: '💣',
    blurb: 'Open every safe square. Numbers tell you how many mines touch it.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '5 min',
    difficulty: true,
    colors: ['#475569', '#0EA5E9'],
    howTo: [
      'Tap to open a square; the first one is always safe.',
      'A number shows how many mines touch that square.',
      'Long-press or right-click to plant a flag.',
    ],
    tags: ['logic', 'minesweeper', 'puzzle'],
    solo: 'mines',
    resumable: true,
  }),
  g({
    id: 'merge',
    title: 'Number merge',
    emoji: '🟪',
    blurb: 'Slide the tiles, join equal numbers and climb as high as you can.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '10 min',
    difficulty: true,
    colors: ['#6366F1', '#EC4899'],
    howTo: [
      'Slide every tile with the arrows or arrow keys.',
      'Two equal tiles join into one worth double.',
      'The game ends when nothing can move.',
    ],
    tags: ['numbers', 'tiles', 'puzzle'],
    solo: 'merge',
    resumable: true,
    featured: true,
  }),
  g({
    id: 'memory',
    title: 'Memory match',
    emoji: '🃏',
    blurb: 'Flip two cards at a time and find every pair.',
    category: 'brain',
    modes: ['solo', 'computer', 'two', 'group'],
    players: { min: 2, max: 4 },
    minutes: '4 min',
    difficulty: true,
    colors: ['#DB2777', '#F59E0B'],
    howTo: [
      'Turn over two cards.',
      'A pair stays face up (and in a game with others, you go again).',
    ],
    tags: ['cards', 'memory', 'concentration'],
    solo: 'memory',
    room: 'memory',
    resumable: true,
  }),
  g({
    id: 'wordsearch',
    title: 'Word search',
    emoji: '🔍',
    blurb: 'Find the hidden words on a theme.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '5 min',
    difficulty: true,
    colors: ['#0891B2', '#22C55E'],
    howTo: [
      'Tap the first letter of a word, then its last letter.',
      'Harder levels hide words diagonally and backwards.',
    ],
    tags: ['words', 'vocabulary'],
    solo: 'wordsearch',
    resumable: true,
  }),
  g({
    id: 'lights',
    title: 'Light switch',
    emoji: '💡',
    blurb: 'A logic puzzle: switch every light off.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '3 min',
    difficulty: true,
    colors: ['#CA8A04', '#F97316'],
    howTo: [
      'Tapping a light flips it and the lights next to it.',
      'Turn them all off in as few taps as you can.',
    ],
    tags: ['logic', 'puzzle'],
    solo: 'lights',
    resumable: true,
    daily: true,
  }),
  g({
    id: 'crossword',
    title: 'Mini crossword',
    emoji: '📝',
    blurb: 'A fresh small crossword with friendly clues.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '6 min',
    difficulty: true,
    colors: ['#1D4ED8', '#0EA5E9'],
    howTo: ['Pick a clue, type the answer and check it.', 'Crossing answers fill each other in.'],
    tags: ['words', 'clues', 'puzzle'],
    solo: 'crossword',
    resumable: true,
    featured: true,
    daily: true,
  }),
  g({
    id: 'slide',
    title: 'Slide puzzle',
    emoji: '🔲',
    blurb: 'Slide the numbered tiles back into order.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '5 min',
    difficulty: true,
    colors: ['#7C3AED', '#2563EB'],
    howTo: ['Tap a tile next to the gap to slide it.', 'Get 1, 2, 3… in order with the gap last.'],
    tags: ['numbers', 'puzzle', 'logic'],
    solo: 'slide',
    resumable: true,
  }),
  g({
    id: 'sequence',
    title: 'Sequence memory',
    emoji: '🟥',
    blurb: 'Watch the colours, then repeat them. It gets longer each time.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '2 min',
    difficulty: true,
    colors: ['#EF4444', '#3B82F6'],
    howTo: [
      'Remember the order of the colours.',
      'Tap the pads in the same order.',
      'One more colour every round.',
    ],
    tags: ['memory', 'brain training'],
    solo: 'sequence',
  }),
  g({
    id: 'oddone',
    title: 'Pattern match',
    emoji: '👀',
    blurb: 'Spot the one that’s different, as fast as you can.',
    category: 'brain',
    modes: ['solo'],
    players: ONE,
    minutes: '45 s',
    difficulty: true,
    colors: ['#14B8A6', '#6366F1'],
    howTo: ['One picture is slightly different.', 'Tap it. The grid grows as you go.'],
    tags: ['pattern', 'brain training', 'speed'],
    solo: 'oddone',
  }),
  // Arcade (docs/games-hub.md → Arcade)
  g({
    id: 'glowworm',
    title: 'Glow worm',
    emoji: '🐛',
    blurb: 'Steer a glowing worm to the orbs. Every orb makes you longer.',
    category: 'arcade',
    modes: ['solo'],
    players: ONE,
    minutes: '2-5 min',
    difficulty: true,
    colors: ['#0E7490', '#22C55E'],
    howTo: [
      'Arrow keys, WASD or the arrows turn the worm.',
      'Eat ✦ orbs to grow. Hitting a wall, a stone or yourself ends the run.',
      'Beginner: the edges wrap round. Hard and up: stones appear as you grow. Impossible: orbs fade after 5 seconds.',
    ],
    tags: ['snake', 'worm', 'arcade', 'classic'],
    solo: 'glowworm',
    addedAt: '2026-12-18',
  }),
  g({
    id: 'poprush',
    title: 'Pop rush',
    emoji: '🎈',
    blurb: 'Balloons pop up all over the board. Tap them fast, never the bombs.',
    category: 'arcade',
    modes: ['solo'],
    players: ONE,
    minutes: '45 s',
    difficulty: true,
    colors: ['#DB2777', '#F59E0B'],
    howTo: [
      'Tap 🎈 (+10) and ⭐ (+30) before they vanish.',
      '💣 costs a life and 25 points; 3 lives. Tapping an empty square costs 2.',
      'Five in a row raises the combo (up to ×4). Hard and up: 🧊 needs two taps.',
    ],
    tags: ['whack', 'tap', 'reflex', 'speed'],
    solo: 'poprush',
    addedAt: '2026-12-18',
  }),
  g({
    id: 'gemswap',
    title: 'Gem swap',
    emoji: '💎',
    blurb:
      'Swap neighbouring gems to make lines of three. Reach the target before your moves run out.',
    category: 'arcade',
    modes: ['solo'],
    players: ONE,
    minutes: '4 min',
    difficulty: true,
    colors: ['#7C3AED', '#EC4899'],
    howTo: [
      'Tap a gem, then a neighbour, to swap them. Only swaps that make a line count.',
      'Longer lines and chain reactions score more. Moves left at the end earn a bonus.',
      'Hard and up: 🪨 stones block the board. A match next to one breaks it, and all must go.',
    ],
    tags: ['match three', 'jewels', 'gems', 'swap'],
    solo: 'gemswap',
    resumable: true,
    addedAt: '2026-12-18',
  }),
  // Strategy (docs/games-hub.md → Strategy)
  g({
    id: 'flip',
    title: 'Flip',
    emoji: '⚫',
    blurb: 'Trap your rival’s discs between yours to turn them your colour. Most discs wins.',
    category: 'strategy',
    modes: ['computer', 'two'],
    players: { min: 2, max: 2 },
    minutes: '8 min',
    difficulty: true,
    colors: ['#14532D', '#22C55E'],
    howTo: [
      'Place a disc so a straight line of the other colour sits between it and one of yours.',
      'Every trapped disc flips to your colour, in all eight directions.',
      'No legal move? You pass. When neither can move, most discs wins.',
      'Corners can never flip: they’re worth fighting for. Expert and up: the computer looks several moves ahead.',
    ],
    tags: ['reversi', 'othello', 'discs', 'board game'],
    room: 'flip',
    addedAt: '2026-12-18',
  }),
  g({
    id: 'seedsow',
    title: 'Seed sow',
    emoji: '🌰',
    blurb: 'Sow seeds round the board, land in your store to go again, capture across.',
    category: 'strategy',
    modes: ['computer', 'two'],
    players: { min: 2, max: 2 },
    minutes: '6 min',
    difficulty: true,
    colors: ['#92400E', '#F59E0B'],
    howTo: [
      'Pick one of your six pits: its seeds are sown one by one to the right, into your store too (never theirs).',
      'Last seed in your store: go again.',
      'Last seed in an empty pit of yours: capture it and the seeds across from it.',
      'When a side runs out, the rest go to their owner. Most seeds in store wins.',
    ],
    tags: ['mancala', 'kalah', 'seeds', 'board game', 'count'],
    room: 'seedsow',
    addedAt: '2026-12-18',
  }),
  g({
    id: 'flood',
    title: 'Colour flood',
    emoji: '🌊',
    blurb:
      'Grow your colour from one corner until it covers the board, in as few moves as you can.',
    category: 'strategy',
    modes: ['solo'],
    players: ONE,
    minutes: '3 min',
    difficulty: true,
    colors: ['#2563EB', '#EC4899'],
    howTo: [
      'Your area starts in the top-left corner.',
      'Pick a colour: your area takes it and joins every touching square of that colour.',
      'Cover the whole board before the moves run out. Moves to spare score more.',
      'Impossible: black walls split the board and the limit is tighter than a greedy player can manage.',
    ],
    tags: ['flood fill', 'colours', 'planning', 'puzzle'],
    solo: 'flood',
    addedAt: '2026-12-18',
  }),
  // Sports (docs/games-hub.md → Sports & racing)
  g({
    id: 'puckclash',
    title: 'Puck Clash',
    emoji: '🏒',
    blurb: 'Live table hockey: both play at the same moment. First to seven goals wins.',
    category: 'sports',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '3 min',
    colors: ['#0E7490', '#DB2777'],
    howTo: [
      'Drag your mallet with a finger or the mouse; on a keyboard use the arrow keys or W A S D.',
      'Hit the puck into the goal on the other side. You can’t cross the middle line.',
      'First to 7 goals, or more goals after 2 minutes. The puck gets faster in the last 30 seconds.',
      'Level at the end: the next goal within 30 seconds wins.',
    ],
    tags: ['air hockey', 'hockey', 'live', 'real time', 'table'],
    room: 'live',
    settings: { game: 'puckclash' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-30',
  }),
  g({
    id: 'roboring',
    title: 'Robo Ring',
    emoji: '🤖',
    blurb: 'Live robot boxing: punch, block, jump and throw energy bolts. Best of three rounds.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '3 min',
    colors: ['#4338CA', '#EA580C'],
    howTo: [
      'Move with the arrows or A and D, jump with W or the up arrow. On a phone use the buttons.',
      'J punches: three hits in a row knock the other robot down. K throws a bolt and costs energy.',
      'Hold L or the down arrow to block. Blocking uses energy; without energy the guard breaks.',
      'A round ends when a robot is out of power or after 45 seconds. Two rounds win the match.',
    ],
    tags: ['fighting', 'boxing', 'robots', 'live', 'real time', 'duel'],
    room: 'live',
    settings: { game: 'roboring' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-30',
  }),
  g({
    id: 'tagtitans',
    title: 'Tag Titans',
    emoji: '🤼',
    blurb:
      'Live tag-team fighting: fast Volt and strong Boulder on your side. Change fighter at the right moment.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '3 min',
    colors: ['#7C3AED', '#F59E0B'],
    howTo: [
      'Move with the arrows, jump with ↑. J punches, K is the power move, L or ↓ blocks.',
      'I changes fighter: the one outside gets some power back.',
      'Volt is quick and flies in with a kick. Boulder is slow and shakes the floor.',
      'Knock out both fighters of the other side, or have more power left at the bell.',
    ],
    tags: ['fighting', 'tag team', 'wrestling', 'boxing', 'pair', 'double', 'live', 'real time'],
    room: 'live',
    settings: { game: 'tagtitans' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'bladeduel',
    title: 'Blade Duel',
    emoji: '⚔️',
    blurb:
      'A live sword duel on a garden bridge. High beats low, low beats the parry, the parry beats high.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '3 min',
    colors: ['#DB2777', '#0EA5E9'],
    howTo: [
      'J is the high cut, K the low cut, L or ↓ the parry, ↑ a dash.',
      'High beats low, low beats the parry, the parry beats high.',
      'A parried fighter stands stunned for a moment: that cut takes two hearts.',
      'Five hearts a round. Three rounds win the duel.',
    ],
    tags: ['fighting', 'sword', 'samurai', 'fencing', 'duel', 'reaction', 'live', 'real time'],
    room: 'live',
    settings: { game: 'bladeduel' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'wizardclash',
    title: 'Wizard Clash',
    emoji: '🧙',
    blurb:
      'Live magic duel over a gorge: fire, ice, lightning and a shield that throws spells back.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '3 min',
    colors: ['#6D28D9', '#EC4899'],
    howTo: [
      'Fly with the arrows or W A S D, on a phone with the stick.',
      'J fire hurts, K ice slows, I lightning strikes where your rival is standing: move out of the circle.',
      'L raises the shield. In its first moment it throws the spell back.',
      'Spells cost mana, which comes back by itself. Two rounds win.',
    ],
    tags: ['fighting', 'magic', 'wizard', 'spells', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'wizardclash' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'tankarena',
    title: 'Tank Arena',
    emoji: '🛡️',
    blurb: 'Live tank battle on three grounds. Shells bounce off walls, crates break, mines wait.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '3 min',
    colors: ['#15803D', '#F97316'],
    howTo: [
      'Drive with the arrows or W A S D, on a phone with the stick.',
      'J or Space fires. A shell bounces off walls twice, and yours can hit you too.',
      'K lays a mine, L is a short boost.',
      'Five hits take a tank out. Two rounds win.',
    ],
    tags: ['tank', 'fighting', 'battle', 'shooting', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'tankarena' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'skyjoust',
    title: 'Sky Joust',
    emoji: '🐉',
    blurb: 'Live dragon riders in the sky. Whoever is higher when they meet wins the joust.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '2 min',
    colors: ['#0284C7', '#DB2777'],
    howTo: [
      'Flap with Space or ↑, steer with ← and →, dive with ↓.',
      'When two riders meet, the higher lance wins.',
      'J breathes fire: it knocks the other dragon down for a moment.',
      'First to five jousts. Level after 90 seconds: one golden joust.',
    ],
    tags: ['fighting', 'dragon', 'flying', 'joust', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'skyjoust' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'fortfight',
    title: 'Fort Fight',
    emoji: '🏰',
    blurb: 'Live catapults: aim, watch the wind, break the walls and hit the crown.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '2 min',
    colors: ['#B45309', '#0EA5E9'],
    howTo: [
      '← and → set the angle. Hold Space to draw, let go to throw.',
      'The wind changes every round and carries the stones.',
      'K loads three stones, L raises a shield for a moment.',
      'Four hits on the crown win a round. Two rounds win.',
    ],
    tags: ['catapult', 'castle', 'aim', 'fighting', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'fortfight' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'monstermash',
    title: 'Monster Mash',
    emoji: '🦖',
    blurb: 'Two live giants in a toy town: claws, stomps, thrown houses and a great beam.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '3 min',
    colors: ['#4F46E5', '#EA580C'],
    howTo: [
      'J claws, ↑ stomps: the shock runs along the street.',
      'K lifts a house and throws it.',
      'L or ↓ blocks. Hits fill your rage; when it is full, I fires the beam.',
      'Two rounds win. Nobody in the town is hurt: it is made of toys.',
    ],
    tags: ['fighting', 'monster', 'kaiju', 'giant', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'monstermash' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'dodgestorm',
    title: 'Dodge Storm',
    emoji: '🤾',
    blurb: 'Live dodgeball for two: draw, throw, dodge and catch.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '2 min',
    colors: ['#E11D48', '#2563EB'],
    howTo: [
      'Run with the arrows or W A S D, on a phone with the stick.',
      'You pick balls up by running over them. Hold Space for power, let go to throw.',
      'K catches: a caught ball costs the thrower a heart, and it is yours.',
      'L dashes. Three hearts a round, two rounds win.',
    ],
    tags: ['dodgeball', 'sport', 'throwing', 'fighting', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'dodgestorm' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'tugtitans',
    title: 'Tug Titans',
    emoji: '🪢',
    blurb: 'Live tug of war: pull on the beat, dig in, and heave the other one into the mud.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '2 min',
    colors: ['#CA8A04', '#7C3AED'],
    howTo: [
      'Two marks run together. Press Space or J when they meet in the green.',
      'Good pulls fill your power. When it is full, K is the great heave.',
      'Hold L or ↓ to dig in: a heave hardly moves you, but you can’t pull.',
      'Off the beat you slip. Two rounds win.',
    ],
    tags: ['tug of war', 'rope', 'rhythm', 'strength', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'tugtitans' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'orbitduel',
    title: 'Orbit Duel',
    emoji: '🚀',
    blurb: 'A live ship duel round a planet that pulls at you and bends every shot.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '3 min',
    colors: ['#312E81', '#F97316'],
    howTo: [
      'Fly with the arrows or W A S D, on a phone with the stick. The planet pulls: don’t fall in.',
      'Hold Space to fire. Shots bend round the planet.',
      'K sends a seeker that follows the other ship. L raises a shield that throws shots back.',
      'Four hits take a ship out. Two rounds win.',
    ],
    tags: ['space', 'ships', 'shooter', 'gravity', 'planet', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'orbitduel' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'paintwars',
    title: 'Paint Wars',
    emoji: '🎨',
    blurb: 'Live: colour the floor by running over it. More floor after one minute wins.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '1 min',
    colors: ['#4F46E5', '#EA580C'],
    howTo: [
      'Run with the arrows or W A S D, on a phone with the stick. Where you run, the floor gets your colour.',
      'On your own colour you are quick, on the other one slow.',
      'Hold Space to spray. Three splashes take the other player out for two seconds.',
      'New floor fills your bomb. K drops it.',
    ],
    tags: ['paint', 'colour', 'color', 'territory', 'floor', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'paintwars' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'headfootball',
    title: 'Head Football',
    emoji: '⚽',
    blurb: 'Live football for two big heads: kick, header, and a burning power shot.',
    category: 'sports',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '2 min',
    colors: ['#16A34A', '#1D4ED8'],
    howTo: [
      'Run with ← and →, jump with ↑ or W.',
      'Space or J kicks. The ball also bounces off your head.',
      'When the bar is full press K, then kick: the power shot burns and knocks a keeper over.',
      'First to five goals. Level after 90 seconds: the next goal wins.',
    ],
    tags: ['football', 'soccer', 'goal', 'sport', 'heads', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'headfootball' },
    genres: ['sports', 'arcade'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'towerguard',
    title: 'Tower Guard',
    emoji: '🏰',
    blurb: 'Live tower defence for two: build towers on your road and send raids down theirs.',
    category: 'strategy',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '3 min',
    colors: ['#15803D', '#EA580C'],
    howTo: [
      'Choose a place with the arrows or the stick and build there: arrows, a cannon or frost.',
      'Press the same button on a tower to make it stronger, up to level 3.',
      'A raid sends runners to the other side and pays you a little more every second.',
      'Whoever reaches your castle takes hearts. Out of ten, more left wins.',
    ],
    tags: ['tower defence', 'towers', 'castle', 'build', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'towerguard' },
    genres: ['strategy', 'arcade'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'armylanes',
    title: 'Army Lanes',
    emoji: '🛡️',
    blurb: 'Three roads, four kinds of soldiers: send the right one and take their castle.',
    category: 'strategy',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '2 min',
    colors: ['#4338CA', '#DC2626'],
    howTo: [
      'Choose a road with ↑ and ↓. Bread fills up by itself and pays for soldiers.',
      'A spear stops a rider, a rider catches an archer, an archer brings down a giant, a giant crushes spears.',
      'Who gets through hits the castle.',
      'In the last 35 seconds bread comes twice as fast.',
    ],
    tags: ['army', 'soldiers', 'lanes', 'castle', 'war', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'armylanes' },
    genres: ['strategy', 'arcade'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'kingdomcards',
    title: 'Kingdom Cards',
    emoji: '🃏',
    blurb: 'A quick card battle: you see every card coming, so answer it in time.',
    category: 'strategy',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '3 min',
    colors: ['#6D28D9', '#DB2777'],
    howTo: [
      'Four open cards lie in front of you. Crystals fill up and pay for them.',
      'A card needs a moment before it works. A wall holds it off, a mirror sends it back.',
      'Arrows bring down a dragon that is still on its way.',
      'Out of hearts you lose the round. Two rounds win.',
    ],
    tags: ['cards', 'deck', 'kings', 'dragon', 'battle', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'kingdomcards' },
    genres: ['strategy'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'hexempire',
    title: 'Hex Empire',
    emoji: '🗺️',
    blurb: 'Lead your soldiers over a small land of hexagons and take the other castle.',
    category: 'strategy',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '2 min',
    colors: ['#0E7490', '#CA8A04'],
    howTo: [
      'Your castle and villages raise soldiers all the time.',
      'Hold Space (Lead) and move: all but one go along. Hold K for half of them.',
      'You take a field when you bring more than stand there.',
      'Take the other castle to win at once, or have more land after 100 seconds.',
    ],
    tags: ['hexagon', 'map', 'land', 'conquer', 'territory', 'empire', 'duel', 'live', 'real time'],
    room: 'live',
    settings: { game: 'hexempire' },
    genres: ['strategy'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'kitchenrush',
    title: 'Kitchen Rush',
    emoji: '🍔',
    blurb: 'Two cooks, one kitchen: earn the stars together and see who serves more.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '2 min',
    colors: ['#B45309', '#16A34A'],
    howTo: [
      'Take food from the crates in the middle. Chop tomato and lettuce on a board, fry meat on a stove.',
      'Put it all on your own plate at the side, take the plate and bring it to Serve.',
      'The orders at the top are for both. Meat left too long burns.',
      'Your coins count together for the stars. Who served for more is the chef of the day.',
    ],
    tags: ['cooking', 'kitchen', 'burger', 'food', 'restaurant', 'together', 'live', 'real time'],
    room: 'live',
    settings: { game: 'kitchenrush' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'escaperooms',
    title: 'Escape Rooms',
    emoji: '🗝️',
    blurb:
      'Six locked rooms, the same for both: find the key, pull the levers, remember the lights.',
    category: 'strategy',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '2 min',
    colors: ['#7C3AED', '#B45309'],
    howTo: [
      'Key: search the furniture. Hot, warm or cold tells how close you are.',
      'Levers: pull them in the order of the picture. One sign is covered, work it out.',
      'Lights: watch, then press them in the same order.',
      'Stuck? Ask for a hint. First out of the last room wins.',
    ],
    tags: ['escape', 'puzzle', 'clues', 'rooms', 'key', 'memory', 'live', 'real time'],
    room: 'live',
    settings: { game: 'escaperooms' },
    genres: ['strategy', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'shadowheist',
    title: 'Shadow Heist',
    emoji: '🕵️',
    blurb: 'A museum at night: sneak past the guards, fill your bag and get back to your van.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '2 min',
    colors: ['#1E3A8A', '#BE185D'],
    howTo: [
      'Walk over a treasure to take it, three at most. The crown counts three.',
      'Bring it to your own van: only then it counts.',
      'Stay out of the light. Too long in it and you lose the bag.',
      'Smoke hides you. A whistle calls a guard, best to where the other thief is.',
    ],
    tags: ['stealth', 'museum', 'thief', 'guards', 'treasure', 'sneak', 'live', 'real time'],
    room: 'live',
    settings: { game: 'shadowheist' },
    genres: ['arcade', 'strategy'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'beatstage',
    title: 'Beat Stage',
    emoji: '🎵',
    blurb: 'Notes fall to the beat: hit them on the line, keep the run going and win the dance.',
    category: 'arcade',
    modes: ['two'],
    players: { min: 2, max: 2 },
    minutes: '1 min',
    colors: ['#BE185D', '#7C3AED'],
    howTo: [
      'Four lanes, four buttons: press when the note is on the line.',
      'Perfect counts 2, good counts 1. Ten in a row double it, then three and four times.',
      'Every fifteen in a row blow fog over the other stage.',
      'More points at the end of the song win.',
    ],
    tags: ['music', 'rhythm', 'dance', 'beat', 'song', 'notes', 'live', 'real time'],
    room: 'live',
    settings: { game: 'beatstage' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-31',
  }),
  g({
    id: 'gridrivals',
    title: 'Grid Rivals',
    emoji: '🏎️',
    blurb: 'A live race for two to eight: three laps, orbs, boosts and slipstreams.',
    category: 'racing',
    modes: ['two', 'group'],
    players: { min: 2, max: 8 },
    minutes: '2 min',
    colors: ['#0F766E', '#F59E0B'],
    howTo: [
      'The car drives by itself. Steer with the arrows or A and D, on a phone with the buttons.',
      'Collect the glowing orbs for energy. Space or the Boost button turns it into speed.',
      'Brake with the down arrow before a tight corner. Grass makes you slow.',
      'Three laps. After the first car is home the others have 15 seconds.',
    ],
    tags: ['racing', 'cars', 'race', 'live', 'real time', 'group'],
    room: 'live',
    settings: { game: 'gridrivals' },
    genres: ['racing', 'arcade', 'reaction'],
    addedAt: '2026-12-30',
  }),
  g({
    id: 'lastbot',
    title: 'Last Bot Standing',
    emoji: '🛸',
    blurb: 'A live brawl for two to eight on a platform that shrinks. Push the others off!',
    category: 'arcade',
    modes: ['two', 'group'],
    players: { min: 2, max: 8 },
    minutes: '3 min',
    colors: ['#6D28D9', '#0891B2'],
    howTo: [
      'Glide with the arrows or W A S D, on a phone with the stick.',
      'Space or the Dash button shoots you forward: hit somebody and they fly.',
      'The platform gets smaller. Who falls off is out until the next round.',
      'The last one on it takes the round. Two rounds win, five at most.',
    ],
    tags: ['battle', 'arena', 'robots', 'live', 'real time', 'group', 'party'],
    room: 'live',
    settings: { game: 'lastbot' },
    genres: ['arcade', 'reaction'],
    addedAt: '2026-12-30',
  }),
  g({
    id: 'penalty',
    title: 'Penalty shootout',
    emoji: '⚽',
    blurb: 'Pick your spot, time the power, then dive to save. Five each, then sudden death.',
    category: 'sports',
    modes: ['solo'],
    players: ONE,
    minutes: '2 min',
    difficulty: true,
    colors: ['#15803D', '#0EA5E9'],
    howTo: [
      'Shooting: tap a spot in the goal, then stop the power meter in the green band.',
      'Top corners with perfect power are almost unstoppable. Too hard over the bar, too soft is easy to save.',
      'Keeping: watch the kicker (👀 shows his lean) and dive before the kick.',
      'Hard and up: the keeper learns your favourite side. Impossible: the lean can be a dummy.',
    ],
    tags: ['football', 'soccer', 'penalties', 'goalkeeper'],
    solo: 'penalty',
    addedAt: '2026-12-18',
  }),
  g({
    id: 'superover',
    title: 'Super over',
    emoji: '🏏',
    blurb: 'Six balls, two wickets, one target. Time each ball and pick the right shot.',
    category: 'sports',
    modes: ['solo'],
    players: ONE,
    minutes: '2 min',
    difficulty: true,
    colors: ['#B45309', '#16A34A'],
    howTo: [
      'Press Face, read the ball (line, length, pace) and hit as it reaches the bat.',
      'Drive full balls, cut wide or short ones outside off, pull short ones at you. Loft for six, but mistime it and you’re caught.',
      'Leave balls outside off. Miss a straight one and you’re bowled.',
      'Expert and up: some slower balls look quick.',
    ],
    tags: ['cricket', 'batting', 'chase', 'timing'],
    solo: 'superover',
    addedAt: '2026-12-18',
  }),
  g({
    id: 'dragrace',
    title: 'Drag race',
    emoji: '🏎️',
    blurb: 'Launch on green and shift in the green zone, five times. Beat the rival to the line.',
    category: 'racing',
    modes: ['solo'],
    players: ONE,
    minutes: '30 s',
    difficulty: true,
    colors: ['#DC2626', '#111827'],
    howTo: [
      'Wait for the lights. Go on green: too early costs half a second.',
      'Shift when the rev counter is in the green zone. Early or on the limiter costs time.',
      'Nitro once, from 3rd gear, makes that gear quicker.',
      'Impossible: every gear has its own zone, and a jump start disqualifies you.',
    ],
    tags: ['racing', 'cars', 'reaction', 'gears'],
    solo: 'dragrace',
    genres: ['reaction'],
    addedAt: '2026-12-18',
  }),
  // Trivia & knowledge: one Quiz arena (the older quiz cards below are retired into it).
  g({
    id: 'quiz',
    title: 'Quiz arena',
    emoji: '🧠',
    blurb: 'Every quiz in one place: pick a format and a topic, play alone or as a group.',
    category: 'trivia',
    modes: ['solo', 'group', 'teams'],
    players: { min: 2, max: 20 },
    minutes: '1-5 min',
    difficulty: true,
    colors: ['#7C3AED', '#2563EB'],
    howTo: [
      'Classic: 10 questions, faster right answers score more.',
      'Rapid fire: as many as you can in 60 seconds. Right +10, wrong −5.',
      'Survival: lives run out on wrong answers; 3 right in a row raises the multiplier (up to ×4). One 50/50 per game.',
      'In a group, the host picks the topic; the first right answer earns 20 more.',
    ],
    tags: ['quiz', 'trivia', 'general knowledge', 'rapid fire', 'survival', 'team quiz'],
    solo: 'quiz',
    room: 'trivia',
    settings: { category: 'mixed', count: 12, seconds: 20 },
    variants: QUIZ_VARIANTS,
    axes: [
      { label: 'Format', options: QUIZ_FORMATS },
      { label: 'Topic', options: QUIZ_TOPICS },
    ],
    featured: true,
    daily: true,
    addedAt: '2026-12-18',
  }),
  trivia('general', '🌍', ['#7C3AED', '#2563EB']),
  trivia('science', '🔬', ['#0891B2', '#10B981']),
  trivia('business', '💼', ['#B45309', '#F59E0B']),
  trivia('technology', '💻', ['#2563EB', '#06B6D4']),
  trivia('sports', '🏏', ['#16A34A', '#84CC16']),
  trivia('history', '🏛️', ['#92400E', '#D97706']),
  g({
    id: 'rapidfire',
    title: 'Rapid fire',
    emoji: '⏱️',
    blurb: 'As many questions as you can in 60 seconds.',
    category: 'trivia',
    modes: ['solo', 'group', 'teams'],
    players: { min: 2, max: 20 },
    minutes: '1 min',
    colors: ['#DC2626', '#F97316'],
    howTo: ['Right +10, wrong −5.', 'In a group: 15 questions, 8 seconds each.'],
    tags: ['quiz', 'speed', 'trivia'],
    solo: 'rapidfire',
    room: 'trivia',
    settings: { category: 'mixed', count: 15, seconds: 8 },
    retired: { into: 'quiz' },
  }),
  g({
    id: 'quickmath',
    title: 'Quick maths',
    emoji: '➗',
    blurb: 'Mental maths against the clock.',
    category: 'casual',
    modes: ['solo'],
    players: ONE,
    minutes: '1 min',
    difficulty: true,
    colors: ['#0F766E', '#22C55E'],
    howTo: ['Pick the right answer.', 'Right +10, wrong −5, 60 seconds.'],
    tags: ['numbers', 'brain training', 'speed'],
    solo: 'quickmath',
  }),
  g({
    id: 'vocab',
    title: 'Word power',
    emoji: '📚',
    blurb: 'Do you know what these words mean?',
    category: 'trivia',
    modes: ['solo'],
    players: ONE,
    minutes: '3 min',
    colors: ['#9333EA', '#DB2777'],
    howTo: ['Pick the meaning of each word.', '10 words, 100 points each.'],
    tags: ['vocabulary', 'words', 'language'],
    solo: 'vocab',
  }),
  // Multiplayer & social
  g({
    id: 'tictactoe',
    title: 'Tic-tac-toe',
    emoji: '❌',
    blurb: 'Three in a row. Quick and classic.',
    category: 'social',
    modes: ['computer', 'two'],
    players: { min: 2, max: 2 },
    minutes: '1 min',
    difficulty: true,
    colors: ['#F97316', '#EF4444'],
    howTo: ['Take turns placing X and O.', 'Three in a row wins.'],
    tags: ['noughts and crosses', 'quick'],
    room: 'tictactoe',
  }),
  g({
    id: 'fourinrow',
    title: 'Four in a row',
    emoji: '🔴',
    blurb: 'Drop discs and line up four before your rival.',
    category: 'social',
    modes: ['computer', 'two'],
    players: { min: 2, max: 2 },
    minutes: '5 min',
    difficulty: true,
    colors: ['#EAB308', '#DC2626'],
    howTo: ['Drop a disc into a column.', 'Four in a line across, down or diagonally wins.'],
    tags: ['connect', 'discs'],
    room: 'connect4',
    featured: true,
  }),
  g({
    id: 'ludo',
    title: 'Ludo',
    emoji: '🎲',
    blurb: 'Roll, race your four tokens home and send rivals back to base.',
    category: 'social',
    modes: ['computer', 'two', 'group'],
    players: { min: 2, max: 4 },
    minutes: '20 min',
    difficulty: true,
    colors: ['#DC2626', '#2563EB'],
    howTo: [
      'Roll a 6 to bring a token out.',
      'Land on a rival to send it home (not on a ☆ square).',
      'A 6, a capture or reaching home gives another roll.',
    ],
    tags: ['dice', 'board', 'family'],
    room: 'ludo',
    featured: true,
  }),
  g({
    id: 'dominoes',
    title: 'Dominoes',
    emoji: '🁫',
    blurb: 'Match the ends and be first to play every tile.',
    category: 'social',
    modes: ['computer', 'two', 'group'],
    players: { min: 2, max: 4 },
    minutes: '8 min',
    difficulty: true,
    colors: ['#1F2937', '#64748B'],
    howTo: [
      'Play a tile that matches an end of the line.',
      'No match? Draw from the boneyard, or pass when it’s empty.',
      'Empty your hand first, or hold the fewest pips when it’s blocked.',
    ],
    tags: ['tiles', 'classic'],
    room: 'dominoes',
  }),
  g({
    id: 'wordchain',
    title: 'Word chain',
    emoji: '🔗',
    blurb: 'Each word starts with the last letter of the one before.',
    category: 'social',
    modes: ['computer', 'group'],
    players: { min: 2, max: 8 },
    minutes: '5 min',
    difficulty: true,
    colors: ['#0EA5E9', '#6366F1'],
    howTo: [
      'Your word must start with the last letter of the previous word.',
      '30 seconds a turn, three lives each.',
      'Others can reject a word that isn’t real.',
    ],
    tags: ['words', 'association', 'party'],
    room: 'wordchain',
  }),
  g({
    id: 'wordguess',
    title: 'Guess the word',
    emoji: '🔤',
    blurb: 'Take turns guessing letters of a hidden word.',
    category: 'social',
    modes: ['computer', 'two', 'group'],
    players: { min: 2, max: 6 },
    minutes: '3 min',
    difficulty: true,
    colors: ['#059669', '#84CC16'],
    howTo: [
      'Guess a letter on your turn; a hit keeps your turn.',
      'Solve the whole word for a bonus.',
    ],
    tags: ['words', 'letters'],
    room: 'wordguess',
  }),
  g({
    id: 'sketch',
    title: 'Sketch and guess',
    emoji: '✏️',
    blurb: 'One person draws, everyone else races to guess.',
    category: 'social',
    modes: ['group', 'teams'],
    players: { min: 2, max: 10 },
    minutes: '8 min',
    colors: ['#F472B6', '#8B5CF6'],
    howTo: [
      'The drawer picks a word and draws it live.',
      'Guess in the box: faster guesses score more.',
      'Everyone takes a turn at drawing.',
    ],
    tags: ['drawing', 'pictures', 'party'],
    room: 'sketch',
    featured: true,
  }),
  g({
    id: 'rps',
    title: 'Rock paper scissors',
    emoji: '✊',
    blurb: 'Pick in secret, reveal together. First to 3.',
    category: 'casual',
    modes: ['computer', 'two'],
    players: { min: 2, max: 2 },
    minutes: '1 min',
    difficulty: true,
    colors: ['#EC4899', '#8B5CF6'],
    howTo: [
      'Rock beats scissors, scissors beat paper, paper beats rock.',
      'First to 3 round wins.',
    ],
    tags: ['quick', 'hand game'],
    room: 'rps',
  }),
  g({
    id: 'scramblebattle',
    title: 'Scramble battle',
    emoji: '🔀',
    blurb: 'Everyone races to unscramble the same word.',
    category: 'social',
    modes: ['computer', 'group', 'teams'],
    players: { min: 2, max: 20 },
    minutes: '4 min',
    difficulty: true,
    colors: ['#F59E0B', '#EF4444'],
    howTo: ['8 scrambled words, 30 seconds each.', 'First right answer 150, others 100.'],
    tags: ['words', 'speed', 'party'],
    room: 'scramblebattle',
  }),
  // Strategy
  g({
    id: 'checkers',
    title: 'Checkers',
    emoji: '⛀',
    blurb: 'Jump and capture. Reach the far side to crown a king.',
    category: 'strategy',
    modes: ['computer', 'two'],
    players: { min: 2, max: 2 },
    minutes: '10 min',
    difficulty: true,
    colors: ['#B91C1C', '#1F2937'],
    howTo: [
      'Move diagonally forward.',
      'Jumping is compulsory and jumps chain.',
      'Reach the far row to crown a king.',
    ],
    tags: ['draughts', 'board'],
    room: 'checkers',
  }),
  g({
    id: 'fleet',
    title: 'Fleet strike',
    emoji: '🚢',
    blurb: 'Hide your fleet, then hunt theirs square by square.',
    category: 'strategy',
    modes: ['computer', 'two'],
    players: { min: 2, max: 2 },
    minutes: '10 min',
    difficulty: true,
    colors: ['#1D4ED8', '#0F172A'],
    howTo: [
      'Shuffle your fleet until you like it, then tap Ready.',
      'Take turns firing at the other grid.',
      'Sink all five ships to win.',
    ],
    tags: ['sea battle', 'ships', 'naval'],
    room: 'fleet',
    featured: true,
  }),
  g({
    id: 'dots',
    title: 'Dots and boxes',
    emoji: '🔳',
    blurb: 'Draw lines, close boxes, earn another turn.',
    category: 'strategy',
    modes: ['computer', 'two', 'group'],
    players: { min: 2, max: 4 },
    minutes: '5 min',
    difficulty: true,
    colors: ['#2563EB', '#06B6D4'],
    howTo: ['Draw one line on your turn.', 'Close a box to claim it and go again.'],
    tags: ['lines', 'paper game'],
    room: 'dots',
  }),
  // Quick & casual
  g({
    id: 'reaction',
    title: 'Reaction time',
    emoji: '⚡',
    blurb: 'Wait for green, then tap as fast as you can.',
    category: 'casual',
    modes: ['solo'],
    players: ONE,
    minutes: '1 min',
    colors: ['#16A34A', '#DC2626'],
    howTo: [
      'Tap to start, wait for green, tap!',
      'Too soon is a false start.',
      'Your average of 5 rounds counts.',
    ],
    tags: ['speed', 'reflex'],
    solo: 'reaction',
  }),
  g({
    id: 'numberguess',
    title: 'Number guess',
    emoji: '🎯',
    blurb: 'Higher or lower? Find the secret number.',
    category: 'casual',
    modes: ['solo'],
    players: ONE,
    minutes: '1 min',
    difficulty: true,
    colors: ['#9333EA', '#3B82F6'],
    howTo: ['Guess a number; we say higher or lower.', 'Fewer tries score more.'],
    tags: ['numbers', 'logic'],
    solo: 'numberguess',
    resumable: true,
  }),
  g({
    id: 'scramble',
    title: 'Word scramble',
    emoji: '🔀',
    blurb: 'Unscramble 10 words. Hints if you’re stuck.',
    category: 'casual',
    modes: ['solo'],
    players: ONE,
    minutes: '3 min',
    difficulty: true,
    colors: ['#F59E0B', '#F97316'],
    howTo: ['Type the word the letters make.', 'A hint shows the next letter (−30).'],
    tags: ['words', 'anagram'],
    solo: 'scramble',
    resumable: true,
    daily: true,
  }),
  g({
    id: 'blockdrop',
    title: 'Block drop',
    emoji: '🧱',
    blurb: 'Turn and drop the falling blocks to clear full lines.',
    category: 'casual',
    modes: ['solo'],
    players: ONE,
    minutes: '5 min',
    difficulty: true,
    colors: ['#06B6D4', '#A855F7'],
    howTo: [
      'Move ◀ ▶, turn ⟳, drop ⤓ (arrow keys and space on a keyboard).',
      'Fill a whole row to clear it.',
      'It speeds up every 10 lines.',
    ],
    tags: ['falling blocks', 'arcade'],
    solo: 'blockdrop',
    featured: true,
  }),
  g({
    id: 'solitaire',
    title: 'Solitaire',
    emoji: '🂡',
    blurb: 'Classic Klondike: build the four piles from Ace to King.',
    category: 'casual',
    modes: ['solo'],
    players: ONE,
    minutes: '10 min',
    difficulty: true,
    colors: ['#166534', '#15803D'],
    howTo: [
      'Tap a card, then where it goes.',
      'Build down in alternating colours; Kings go in empty columns.',
      'Hard deals three at a time.',
    ],
    tags: ['cards', 'patience', 'klondike'],
    solo: 'solitaire',
    resumable: true,
  }),
  // Team building
  trivia('workplace', '🏢', ['#0F766E', '#0EA5E9']),
  g({
    id: 'teamquiz',
    title: 'Team quiz battle',
    emoji: '🏆',
    blurb: 'Split into teams and battle on mixed questions.',
    category: 'team',
    modes: ['teams'],
    players: { min: 2, max: 20 },
    minutes: '4 min',
    colors: ['#B91C1C', '#1D4ED8'],
    howTo: [
      'The host splits everyone into teams.',
      'Every right answer adds to your team’s score.',
    ],
    tags: ['quiz', 'teams', 'competition'],
    room: 'trivia',
    settings: { category: 'mixed', count: 12, seconds: 20 },
    retired: { into: 'quiz' },
  }),
  g({
    id: 'truths',
    title: 'Two truths and a lie',
    emoji: '🤥',
    blurb: 'Share three facts about you. Can they spot the lie?',
    category: 'team',
    modes: ['group', 'teams'],
    players: { min: 3, max: 12 },
    minutes: '8 min',
    colors: ['#F97316', '#DB2777'],
    howTo: [
      'Write two true things and one lie.',
      'Everyone votes on each person’s lie.',
      'Spot it for 100; fool someone for 50.',
    ],
    tags: ['icebreaker', 'get to know'],
    room: 'truths',
  }),
  g({
    id: 'guesswho',
    title: 'Guess the colleague',
    emoji: '🕵️',
    blurb: 'Answer a fun question, then guess who wrote each answer.',
    category: 'team',
    modes: ['group', 'teams'],
    players: { min: 3, max: 12 },
    minutes: '6 min',
    colors: ['#0D9488', '#6366F1'],
    howTo: [
      'Everyone answers the same light question.',
      'Answers show without names: guess who wrote each.',
      'Only what you type in the game is used, never profiles.',
    ],
    tags: ['icebreaker', 'get to know', 'team'],
    room: 'guesswho',
  }),
  g({
    id: 'thisorthat',
    title: 'This or that',
    emoji: '⚖️',
    blurb: 'Quick picks. Score by thinking like the room.',
    category: 'team',
    modes: ['group', 'teams'],
    players: { min: 2, max: 30 },
    minutes: '3 min',
    colors: ['#22C55E', '#0EA5E9'],
    howTo: ['Pick one of two.', 'Match the majority for 100.'],
    tags: ['icebreaker', 'poll', 'quick'],
    room: 'thisorthat',
  }),
  g({
    id: 'teamsudoku',
    title: 'Team Sudoku',
    emoji: '🧩',
    blurb: 'Solve one Sudoku together, live.',
    category: 'team',
    modes: ['computer', 'group'],
    players: { min: 2, max: 8 },
    minutes: '10 min',
    difficulty: true,
    colors: ['#4F46E5', '#14B8A6'],
    howTo: [
      'Everyone fills the same grid at once.',
      'The team shares 8 mistakes.',
      'With the computer: it is your partner and fills a square now and then.',
    ],
    tags: ['collaborative', 'puzzle', 'co-op'],
    room: 'teamsudoku',
  }),
];

/** Group games that are just as good for two. */
const ALSO_FOR_TWO = ['quiz', 'wordchain', 'scramblebattle', 'teamsudoku'];
/** Is the computer an opponent that moves here (games-ai.ts), or a score to beat? */
export const computerMoves = (g: Pick<HubGame, 'room'>): boolean => !!g.room && !!BOTS[g.room];
/**
 * Every game can be played with somebody (docs/multiplayer.md): the ones for one person as a race
 * on the same puzzle, and against the computer everywhere you can play alone.
 */
function withOpponents(x: HubGame): HubGame {
  const modes = new Set(x.modes);
  const race = !!x.solo && !x.room;
  if (race) modes.add('two').add('group');
  if (ALSO_FOR_TWO.includes(x.id)) modes.add('two');
  if (x.solo && !computerMoves(x)) modes.add('computer');
  return {
    ...x,
    modes: HUB_MODES.filter((m) => modes.has(m)),
    ...(race
      ? { room: 'race' as const, players: { min: 2, max: 8 }, settings: { game: x.id } }
      : {}),
  };
}
export const HUB_GAMES: HubGame[] = GAME_LIST.map(withOpponents);

export const HUB_GAME_BY_ID: Record<string, HubGame> = Object.fromEntries(
  HUB_GAMES.map((x) => [x.id, x]),
);

/** Search and filter the catalogue. */
/** A list in its own steady order per row, so rows on the dashboard don't all open the same. */
export function mixGames(games: readonly HubGame[], row: string): HubGame[] {
  const at = (g: HubGame) =>
    [...(row + g.id)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
  return [...games].sort((a, b) => at(a) - at(b));
}
export function filterHubGames(
  games: HubGame[],
  f: {
    q?: string;
    category?: HubCategory | 'all';
    mode?: HubMode | 'all';
    players?: 'solo' | 'multi' | 'all';
    /** Kind of game (GAME_GENRES), e.g. 'word' or 'reaction'. */
    genre?: GameGenre | 'all';
  },
): HubGame[] {
  const q = (f.q ?? '').trim().toLowerCase();
  return games.filter(
    (x) =>
      (!q || [x.title, x.blurb, ...x.tags].some((t) => t.toLowerCase().includes(q))) &&
      (!f.category || f.category === 'all' || x.category === f.category) &&
      (!f.mode || f.mode === 'all' || x.modes.includes(f.mode)) &&
      (!f.players ||
        f.players === 'all' ||
        (f.players === 'solo'
          ? x.modes.some((m) => m === 'solo' || m === 'computer')
          : x.modes.some((m) => m === 'two' || m === 'group' || m === 'teams'))) &&
      (!f.genre || f.genre === 'all' || gameGenres(x).includes(f.genre)),
  );
}

/** The kinds that at least one of these games is, in GAME_GENRES order (for filter chips). */
export function genresIn(games: HubGame[]): (typeof GAME_GENRES)[number][] {
  const have = new Set(games.flatMap(gameGenres));
  return GAME_GENRES.filter((x) => have.has(x.id));
}

// ---------------------------------------------------------------- single-player rules

/**
 * A room game against the computer, played on the device: seat 0 is you, the others are the
 * computer. Every computer move is in the log too, so the server can replay the whole game
 * cheaply (it checks each move is legal; it never runs the computer itself).
 */
export interface VersusState {
  kind: RoomKind;
  seats: number;
  level: Difficulty;
  g: unknown;
  moves: number;
  lastT: number;
}
/** Room games whose moves carry the time (`at`). */
const CLOCKED: readonly RoomKind[] = ['wordchain', 'scramblebattle', 'teamsudoku'];
/** In Team Sudoku the computer is a partner: you win together, and your share is what counts. */
function partnerStatus(s: VersusState, reason: string | null, solved: boolean) {
  const [mine = 0, its = 0] = (s.g as { scores: number[] }).scores;
  const share = Math.min(1, (2 * mine) / Math.max(1, mine + its));
  const score = solved ? Math.round(byLevel(s.level, 60, 100, 200, 300, 450, 700) * share) : 0;
  return {
    done: reason !== null,
    // Watching the computer do it is no win.
    won: solved && share >= 0.4,
    score,
    summary:
      reason === null
        ? `${mine / 10} squares by you, ${its / 10} by the computer`
        : `${reason[0]!.toUpperCase()}${reason.slice(1)}: ${mine / 10} squares by you, ${its / 10} by the computer`,
  };
}
export function versusRules(kind: RoomKind, seats = 2): SoloRules<VersusState> {
  const rules = ROOM_RULES[kind]!;
  const self: SoloRules<VersusState> = {
    create(seed, level) {
      return {
        kind,
        seats,
        level,
        g: rules.setup(seats, seededRandom(seed), { now: 0, settings: { solo: level } }),
        moves: 0,
        lastT: 0,
      };
    },
    apply(s, a) {
      if (rules.outcome(s.g as never)) throw new GameMoveError('The game is over');
      const t = typeof a?.t === 'number' ? Math.max(s.lastT, a.t) : s.lastT;
      // Someone ran out of time (games with a clock).
      if (a?.tick) {
        const at = rules.deadline?.(s.g as never) ?? null;
        if (at === null || at > t || !rules.tick) throw new GameMoveError('Time isn’t up yet');
        return { ...s, g: rules.tick(s.g as never, t), lastT: t };
      }
      const seat = typeof a?.seat === 'number' ? a.seat : 0;
      if (!Number.isInteger(seat) || seat < 0 || seat >= s.seats)
        throw new GameMoveError('Unknown seat');
      const may = rules.mayAct
        ? rules.mayAct(s.g as never, seat, a?.move)
        : rules.toMove(s.g as never).includes(seat);
      if (!may) throw new GameMoveError('It’s not your turn');
      const n = clone(s);
      // Games with a clock read the time from the move: here it is the time on this game's clock.
      const move = CLOCKED.includes(kind) ? { ...a?.move, at: t } : (a?.move ?? {});
      n.g = rules.play(n.g as never, seat, move, t);
      n.moves += 1;
      n.lastT = t;
      return n;
    },
    status(s) {
      const o = rules.outcome(s.g as never);
      if (kind === 'teamsudoku') return partnerStatus(s, o?.reason ?? null, !!o?.winners.length);
      const won = !!o && o.winners.length === 1 && o.winners[0] === 0;
      // Tied at the top with the computer; two computers tying above you is a loss.
      const draw = !!o && !won && (!o.winners.length || (o.draw && o.winners.includes(0)));
      const worth = rules.worth?.(s.g as never) ?? 1;
      const base = Math.round(byLevel(s.level, 60, 100, 200, 300, 450, 700) * worth);
      return {
        done: !!o,
        won,
        score: won ? base : draw ? Math.round(base / 3) : 0,
        summary: !o
          ? `${s.moves} moves`
          : won
            ? `You won (${o.reason})`
            : draw
              ? `Draw (${o.reason})`
              : `Computer won (${o.reason})`,
      };
    },
    scene: () => ({}),
  };
  return self;
}

/** The computer's seat when it is the computer's turn in a versus game, else null. */
export function botSeat(s: VersusState): number | null {
  const rules = ROOM_RULES[s.kind];
  if (!rules || !BOTS[s.kind] || rules.outcome(s.g as never)) return null;
  // Seat 0 is always the player: the computer never moves for them.
  const seat = rules.toMove(s.g as never).find((k) => k > 0 && k < s.seats);
  return seat ?? null;
}

/**
 * How long the computer thinks before its move, at `now` on the game's clock (docs/games-ai.md).
 * In games against the clock this is what makes it strong or weak.
 */
export function botWait(s: VersusState, seed: number, now: number): number {
  const jitter = ((seed >>> 0) + s.moves * 97) % 400;
  if (s.kind === 'wordchain') return byLevel(s.level, 5200, 4200, 3300, 2500, 1800, 1200) + jitter;
  if (s.kind === 'scramblebattle') {
    const g = s.g as { i: number; ends: number; solved: number[] };
    const luck = seededRandom((seed ^ ((g.i + 1) * 2654435761)) >>> 0)();
    const think = byLevel(s.level, 27_000, 21_000, 15_000, 10_000, 6500, 3600) * (0.65 + luck * 0.7); // prettier-ignore
    const wait = Math.max(400, g.ends - SCRAMBLE_ROUND_MS + think - now);
    // Once you have the word nobody waits long.
    return g.solved.includes(0) ? Math.min(wait, 1500) : wait;
  }
  if (s.kind === 'teamsudoku') {
    // A square every so often, on a beat of its own, however fast you are.
    const beat = byLevel(s.level, 8000, 10_000, 13_000, 17_000, 22_000, 30_000);
    return beat - ((now + 300) % beat) + 300;
  }
  return 450 + jitter;
}

/**
 * Games whose computers can fill several seats at a table: each works out a move in a few
 * milliseconds, so rooms can have them too (docs/games-hub.md → Computer players).
 */
const TABLE_BOTS: readonly RoomKind[] = ['ludo', 'dominoes', 'memory', 'dots'];
export const maxComputers = (g: Pick<HubGame, 'room' | 'players'>): number =>
  g.room && TABLE_BOTS.includes(g.room) ? Math.min(3, g.players.max - 1) : 1;
/** Can the host put computers in this game's rooms? */
export const roomComputersOk = (g: Pick<HubGame, 'room'> | null | undefined): boolean =>
  !!g?.room && TABLE_BOTS.includes(g.room);

/** Any seat's computer move: checked against the rules, with another legal move as the fallback. */
export function computerMove(
  kind: RoomKind,
  g: unknown,
  seat: number,
  level: Difficulty,
  rand: () => number,
): unknown {
  const rules = ROOM_RULES[kind]!;
  const legal = (move: unknown) => {
    if (move === null || move === undefined) return false;
    try {
      rules.play(g as never, seat, move);
      return true;
    } catch {
      return false;
    }
  };
  let move: unknown = null;
  try {
    move = BOTS[kind]!(g, seat, level, rand);
  } catch {
    move = null;
  }
  if (legal(move)) return move;
  const options = BOT_CANDIDATES[kind]?.(g, seat) ?? [];
  const start = Math.floor(rand() * Math.max(1, options.length));
  for (let k = 0; k < options.length; k++) {
    const m = options[(start + k) % options.length];
    if (legal(m)) return m;
  }
  return null;
}

/**
 * The computer's move in a versus game, or null when it isn't its turn. The move is checked
 * against the rules first: if a computer ever came up with one the rules refuse (or failed),
 * it plays another legal move instead, so the game never gets stuck on the computer's turn.
 */
export function botMove(
  s: VersusState,
  rand: () => number,
): { seat: number; move: unknown } | null {
  const seat = botSeat(s);
  if (seat === null) return null;
  const move = computerMove(s.kind, s.g, seat, s.level, rand);
  return move === null ? null : { seat, move };
}

/** A level's name in one game (chess has its own names for its computers). */
export const levelName = (game: string, d: Difficulty): string =>
  game === 'chess' ? CHESS_LEVELS[d] : DIFFICULTY_LABELS[d];

/** Games two people can share on one device: nothing on the board is secret. */
export const LOCAL_ROOMS: readonly RoomKind[] = ['chess', 'checkers', 'connect4', 'tictactoe', 'dots', 'flip', 'seedsow']; // prettier-ignore
export const localGameOk = (g: Pick<HubGame, 'room'>) => !!g.room && LOCAL_ROOMS.includes(g.room);

const SOLO_TRIVIA: Record<string, SoloRules> = Object.fromEntries(
  (
    [
      'general',
      'science',
      'business',
      'technology',
      'sports',
      'history',
      'workplace',
    ] as TriviaCategory[]
  ).map((c) => [`trivia-${c}`, triviaSolo(c, false)]),
);

/** The rules a new solo game is started with. The server names them here and nowhere else. */
export const soloRulesId = (g: Pick<HubGame, 'solo'>, variant: string | null) =>
  variant ? `${g.solo!}/${variant}` : g.solo!;

/** Every single-player rule set by id (`vs:<kind>` = against the computer). */
export function soloRules(id: string): SoloRules | null {
  if (id.startsWith('vs:')) {
    // `vs:ludo` = you and one computer, `vs:ludo/4` = a table of four.
    const [name, table] = id.slice(3).split('/');
    const game = HUB_GAME_BY_ID[name!];
    if (!game?.room || !computerMoves(game) || !game.modes.includes('computer')) return null;
    const seats = table === undefined ? 2 : Number(table);
    if (!Number.isInteger(seats) || seats < 2 || seats > 1 + maxComputers(game)) return null;
    return versusRules(game.room, seats);
  }
  // Brain & Skills Arena games (docs/brain-arena.md) share this pipeline.
  if (id.startsWith('brain-')) return brainRules(id);
  if (id === 'rapidfire') return triviaSolo('mixed', true);
  if (id.startsWith('quiz/')) return QUIZ_RULES[id] ?? null;
  // Quiz arena without a variant plays Classic on every topic.
  if (id === 'quiz') return QUIZ_RULES['quiz/classic.mixed']!;
  // A game with seasons, without one named: its first.
  if (id === 'festivecatch') return CANVAS_RULES[`festivecatch/${FESTIVE_THEMES[0].id}`]!;
  // Jigdi without a variant (older callers) plays Classic.
  if (id === 'jigdi') return NEW_PUZZLE_RULES['jigdi/classic']!;
  return (
    (WEBGL_RULES as Record<string, SoloRules>)[id] ??
    CANVAS_RULES[id] ??
    (ARCADE_RULES as Record<string, SoloRules>)[id] ??
    (SPORTS_RULES as Record<string, SoloRules>)[id] ??
    (id === 'flood' ? (flood as SoloRules) : null) ??
    NEW_PUZZLE_RULES[id] ??
    (PUZZLE_RULES as Record<string, SoloRules>)[id] ??
    (QUICK_RULES as Record<string, SoloRules>)[id] ??
    SOLO_TRIVIA[id] ??
    null
  );
}

/** One of a game's ways to play that a race can use (your own photo stays yours: not in Jigdi). */
const raceVariant = (g: HubGame, asked: unknown): string | null => {
  const all = (g.variants ?? []).filter((v) => v.id !== 'custom');
  return (all.find((v) => v.id === asked) ?? all[0])?.id ?? null;
};
setRaceRules(soloRules);
setRaceBook((game, variant) => {
  const g = HUB_GAME_BY_ID[game];
  if (!g?.solo) return null;
  const id = soloRulesId(g, raceVariant(g, variant));
  const rules = soloRules(id);
  return rules ? { id, rules } : null;
});

/** Replays a single-player log. Throws GameMoveError on an illegal or out-of-order action. */
export function replaySolo(
  id: string,
  seed: number,
  difficulty: Difficulty,
  log: unknown[],
): { state: unknown; status: SoloStatus } {
  const rules = soloRules(id);
  if (!rules) throw new GameMoveError('Unknown game');
  let s = rules.create(seed, difficulty);
  let lastT = 0;
  for (const a of log) {
    const t = (a as { t?: unknown })?.t;
    if (typeof t === 'number') {
      if (t + 5 < lastT) throw new GameMoveError('Out of order');
      lastT = Math.max(lastT, t);
    }
    s = rules.apply(s, a);
  }
  return { state: s, status: rules.status(s) };
}

// ---------------------------------------------------------------- daily challenges

export const DAILY_GAMES = HUB_GAMES.filter((x) => x.daily).map((x) => x.id);
/** Today's date (YYYY-MM-DD) in a time zone, for daily challenges. */
export function dayKey(d: Date, timeZone = 'UTC'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}
/** The same puzzle for everyone in a workspace on a given day. */
export function dailySeed(scope: string, day: string, game: string): number {
  let h = 2166136261;
  for (const ch of `${scope}|${day}|${game}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 2 ** 31;
}
export const DAILY_DIFFICULTY: Difficulty = 'medium';

// ---------------------------------------------------------------- rooms (multiplayer)

export const ROOM_STATUSES = ['lobby', 'active', 'finished', 'cancelled', 'expired'] as const;
export type RoomStatus = (typeof ROOM_STATUSES)[number];
export const SEAT_STATUSES = ['invited', 'joined', 'declined', 'left', 'removed'] as const;
export type SeatStatus = (typeof SEAT_STATUSES)[number];

/** A lobby that never starts closes after this; a game nobody touches ends after ROOM_IDLE_MS. */
export const LOBBY_TTL_MS = 24 * 3600_000;
export const ROOM_IDLE_MS = 7 * 24 * 3600_000;
/** Someone not seen for this long shows as away (reconnecting). */
export const AWAY_MS = 45_000;

export interface RoomMember {
  userId: string;
  status: SeatStatus;
  team: number | null;
  /** Their seat once the game starts. */
  seat: number | null;
  invitedBy: string | null;
  at: string;
  seenAt: string | null;
  /**
   * Not an account: a computer the host added, or a friend who came in by the room's guest link
   * (docs/game-guests.md). Their id means nothing outside this room; `name` is what to show.
   * `player` is only in views: somebody you don't know (docs/multiplayer.md).
   */
  kind?: 'computer' | 'guest' | 'player';
  name?: string;
}
export const isAccount = (m: Pick<RoomMember, 'kind'>) => !m.kind;
/** A guest link for people without an account: only in this room, until it ends. */
export interface RoomGuestLink {
  nonce: string;
  expiresAt: number;
}
export interface RoomGuestMessage {
  id: string;
  /** A member's id. */
  by: string;
  name: string;
  text: string;
  at: string;
}

export interface RoomRecord {
  game: string;
  kind: RoomKind;
  mode: Exclude<HubMode, 'solo' | 'computer'>;
  hostId: string;
  visibility: 'private' | 'public';
  title: string | null;
  settings: Record<string, unknown>;
  min: number;
  max: number;
  teamNames: string[];
  members: RoomMember[];
  status: RoomStatus;
  seed: number;
  state: unknown;
  /** Seat order once started (user ids). */
  seats: string[];
  version: number;
  moves: number;
  lastMove: { by: string; text: string | null; at: string } | null;
  result: RoomResult | null;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  /** When the game's timer runs out (epoch ms) or the lobby/room expires. */
  deadlineAt: number | null;
  activityAt: string;
  /** When the computer whose turn it is moves (epoch ms). */
  computerAt?: number | null;
  /** Matches with somebody you don't know: time for one turn, and when this one ends. */
  turnMs?: number | null;
  turnAt?: number | null;
  match?: RoomMatch | null;
  battle?: RoomBattle | null;
  connect?: RoomConnect | null;
}
/**
 * Two players were put together (docs/multiplayer.md → From yes to the first move): the game
 * begins when both have the room on their screen, and not at all when one never comes.
 */
export interface RoomConnect {
  /** Whose screen is there. */
  here: string[];
  /** Not both by then: no game, nobody loses anything. */
  until: number;
}
/**
 * The waiting part of a Battle Room (docs/multiplayer.md): a room for three or more, or two teams,
 * that begins by itself. Only while it is in the lobby.
 */
export interface RoomBattle {
  /** Free places go to whoever presses Quick battle. */
  fill: boolean;
  /** Who pressed Ready. */
  ready: string[];
  /** When it begins with the players it has; null: not enough yet. */
  startAt: number | null;
  /** When it closes if it never begins. */
  until: number;
}

export const RoomResultSchema = z.object({
  winners: z.array(ServerIdSchema),
  draw: z.boolean(),
  scores: z.record(z.string(), z.number()).nullable(),
  teamScores: z.array(z.number()).nullable(),
  winningTeams: z.array(z.number()),
  reason: z.string(),
  leftBy: ServerIdSchema.nullable(),
  /** Nobody finished it (no moves for a week): not a win or a loss in anyone's statistics. */
  unfinished: z.boolean().optional(),
});
export type RoomResult = z.infer<typeof RoomResultSchema>;

/** What a member sees (per person: hidden hands and fleets stay hidden). */
export interface RoomView {
  roomId: string;
  game: string;
  kind: RoomKind;
  mode: RoomRecord['mode'];
  hostId: string;
  visibility: RoomRecord['visibility'];
  title: string | null;
  settings: Record<string, unknown>;
  min: number;
  max: number;
  teamNames: string[];
  members: (RoomMember & { away: boolean })[];
  status: RoomStatus;
  seats: string[];
  mySeat: number | null;
  toMove: string[];
  board: unknown;
  version: number;
  moves: number;
  lastMove: RoomRecord['lastMove'];
  result: RoomResult | null;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  deadlineAt: number | null;
  /** Server clock (epoch ms) when this view was made, so devices can show fair countdowns. */
  serverNow: number;
  /** The room is open to people with its guest link (the link itself only goes to the host). */
  guestLink?: { expiresAt: number } | null;
  /** Messages in a room with guests (docs/game-guests.md). */
  guestChat?: RoomGuestMessage[];
  /** The rematch, for guests who stay on this page. */
  nextRoomId?: string | null;
  /** Competitive match (challenge, team battle, tournament): what it's played for. */
  competition?: import('./game-competition.js').RoomCompetition | null;
  /** Players who may not know each other (docs/multiplayer.md). */
  match?: RoomMatchView | null;
  battle?: RoomBattle | null;
  /** Both are being brought into the room: whose screen is there already. */
  connect?: { me: boolean; them: boolean; until: number } | null;
}

/** What a finished match gave the person who asks, and why. */
export interface RoomReward {
  points: number;
  why: string | null;
}

export const ROOM_ACTIONS = [
  'join',
  'decline',
  'leave',
  'start',
  'cancel',
  'invite',
  'remove',
  'team',
  'computer',
  'move',
  'tick',
  'rematch',
  'ready',
  'unready',
  'fill',
] as const;
export type RoomAction = (typeof ROOM_ACTIONS)[number];

export const CreateRoomRequestSchema = z.object({
  clientId: ClientIdSchema,
  game: z.string().min(1).max(40),
  mode: z.enum(['two', 'group', 'teams']),
  visibility: z.enum(['private', 'public']).default('private'),
  invite: z.array(ServerIdSchema).max(29).default([]),
  /** For team games: team per invited person (same order as `invite`), and the host's team. */
  teams: z.array(z.number().int().min(0).max(3)).max(29).optional(),
  hostTeam: z.number().int().min(0).max(3).optional(),
  teamNames: z.array(z.string().trim().min(1).max(24)).min(2).max(4).optional(),
  settings: z.record(z.string(), z.unknown()).default({}),
  maxPlayers: z.number().int().min(2).max(30).optional(),
  /** Computers in the room from the start (Ludo, Dominoes, Memory, Dots). */
  computers: z.number().int().min(0).max(3).default(0),
  /** You will share a guest link, so a two-player game may start without anyone invited. */
  guests: z.boolean().default(false),
  title: z.string().trim().max(60).nullable().optional(),
});
export type CreateRoomRequest = z.input<typeof CreateRoomRequestSchema>;

/**
 * Quick match (docs/games-hub.md → Quick match): join someone already waiting for this two-player
 * game, or open a game others can join and wait for them.
 */
export const QuickMatchRequestSchema = z.object({
  clientId: ClientIdSchema,
  game: z.string().min(1).max(40),
});
export type QuickMatchRequest = z.input<typeof QuickMatchRequestSchema>;

export const RoomActionRequestSchema = z.object({
  action: z.enum(ROOM_ACTIONS),
  move: z.unknown().optional(),
  version: z.number().int().nonnegative().optional(),
  userIds: z.array(ServerIdSchema).max(29).optional(),
  userId: ServerIdSchema.optional(),
  team: z.number().int().min(0).max(3).optional(),
});
export type RoomActionRequest = z.input<typeof RoomActionRequestSchema>;

export const RoomReportRequestSchema = z.object({
  reason: z.enum(['offensive', 'cheating', 'harassment', 'spam', 'other']),
  details: z.string().trim().max(500).optional(),
  userId: ServerIdSchema.optional(),
});

/** Strokes for Sketch and guess: points are 0..1000 on both axes. */
export const StrokeSchema = z.object({
  c: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  w: z.number().int().min(1).max(40),
  p: z.array(z.number().int().min(0).max(1000)).min(2).max(400),
});
export type Stroke = z.infer<typeof StrokeSchema>;
export const DrawRequestSchema = z.object({
  round: z.number().int().min(0),
  strokes: z.array(StrokeSchema).max(20).default([]),
  clear: z.boolean().optional(),
});

export function newRoom(input: {
  game: HubGame;
  mode: RoomRecord['mode'];
  hostId: string;
  hostTeam?: number;
  visibility: RoomRecord['visibility'];
  invite: { userId: string; team: number | null }[];
  settings: Record<string, unknown>;
  max: number;
  teamNames: string[];
  title: string | null;
  seed: number;
  now: Date;
}): RoomRecord {
  const at = input.now.toISOString();
  return {
    game: input.game.id,
    kind: input.game.room!,
    mode: input.mode,
    hostId: input.hostId,
    visibility: input.visibility,
    title: input.title,
    settings: { ...input.settings, ...(input.game.settings ?? {}) },
    min: input.mode === 'two' ? 2 : input.game.players.min,
    max: input.max,
    teamNames: input.teamNames,
    members: [
      {
        userId: input.hostId,
        status: 'joined',
        team: input.mode === 'teams' ? (input.hostTeam ?? 0) : null,
        seat: null,
        invitedBy: null,
        at,
        seenAt: at,
      },
      ...input.invite
        .filter((m) => m.userId !== input.hostId)
        .map((m) => ({
          userId: m.userId,
          status: 'invited' as const,
          team: input.mode === 'teams' ? (m.team ?? 1) : null,
          seat: null,
          invitedBy: input.hostId,
          at,
          seenAt: null,
        })),
    ],
    status: 'lobby',
    seed: input.seed,
    state: null,
    seats: [],
    version: 0,
    moves: 0,
    lastMove: null,
    result: null,
    createdAt: at,
    startedAt: null,
    endedAt: null,
    deadlineAt: input.now.getTime() + LOBBY_TTL_MS,
    activityAt: at,
  };
}

/** The level a room's computers play at. Dots stops at Medium: higher levels think for longer. */
export function computerLevel(r: Pick<RoomRecord, 'settings' | 'kind'>): Difficulty {
  const d = DIFFICULTIES.find((x) => x === r.settings.difficulty) ?? 'medium';
  return r.kind === 'dots' && DIFFICULTIES.indexOf(d) > 2 ? 'medium' : d;
}
const COMPUTER_NAMES = ['Robo Ruby', 'Robo Ollie', 'Robo Kit'];
/** A computer waits about this long before it moves, so people can follow the game. */
export const COMPUTER_MOVE_MS = 1100;
/** A computer takes a free seat. `id` is a new id for it. */
export function addComputer(r: RoomRecord, id: string, now: Date): void {
  const taken = r.members.filter((m) => m.kind === 'computer' && m.status === 'joined');
  if (!roomComputersOk(HUB_GAME_BY_ID[r.game]))
    throw new GameMoveError('This game has no computer players in rooms');
  if (taken.length >= COMPUTER_NAMES.length) throw new GameMoveError('That’s enough computers');
  if (joinedOf(r).length >= r.max) throw new GameMoveError('This room is full');
  r.members.push({
    userId: id,
    status: 'joined',
    team: null,
    seat: null,
    invitedBy: r.hostId,
    at: now.toISOString(),
    seenAt: null,
    kind: 'computer',
    name: COMPUTER_NAMES.find((n) => !taken.some((m) => m.name === n))!,
  });
}

const joinedOf = (r: RoomRecord) => r.members.filter((m) => m.status === 'joined');

/** How many are in each team of a Battle Room. */
const teamSizes = (r: RoomRecord) =>
  r.teamNames.map((_, t) => joinedOf(r).filter((m) => (m.team ?? 0) === t).length);
/** The team with fewer players; `not`: without counting this one. */
function smallerTeam(r: RoomRecord, not?: string): number {
  const size = r.teamNames.map(
    (_, t) => joinedOf(r).filter((m) => m.userId !== not && (m.team ?? 0) === t).length,
  );
  return size.indexOf(Math.min(...size));
}
/** May this Battle Room begin now? Teams have to be the same size. */
export function battleProblem(r: RoomRecord): string | null {
  const n = joinedOf(r).length;
  if (n < Math.max(2, r.min)) return `At least ${Math.max(2, r.min)} players are needed`;
  if (r.mode === 'teams' && new Set(teamSizes(r)).size > 1)
    return 'Both teams need the same number of players';
  return null;
}
/** Sets when a Battle Room begins, after somebody came, went or pressed Ready. */
function armBattle(n: RoomRecord, ms: number): void {
  const b = n.battle!;
  const here = joinedOf(n);
  b.ready = b.ready.filter((u) => here.some((m) => m.userId === u));
  const ok = !battleProblem(n);
  if (!ok) b.startAt = null;
  else if (here.length >= n.max) b.startAt = Math.min(b.startAt ?? Infinity, ms + BATTLE_FULL_MS);
  else if (here.every((m) => !isAccount(m) || b.ready.includes(m.userId)))
    b.startAt = Math.min(b.startAt ?? Infinity, ms + BATTLE_AGAIN_MS);
  // Two against two waits for its four; everybody for themselves goes on with those who came.
  else if (b.fill && n.mode !== 'teams')
    b.startAt = Math.max(
      ms + BATTLE_FULL_MS,
      Math.min(b.startAt ?? Infinity, ms + battleWaitMs(here.length)),
    );
  else b.startAt = null;
  n.deadlineAt = b.startAt ?? b.until;
}

export type RoomEvent =
  | 'joined'
  | 'declined'
  | 'left'
  | 'removed'
  | 'invited'
  | 'started'
  | 'cancelled'
  | 'moved'
  | 'finished'
  | 'expired'
  | 'team';

function teamsOk(r: RoomRecord): string | null {
  if (r.mode !== 'teams') return null;
  const used = new Set(joinedOf(r).map((m) => m.team ?? 0));
  return used.size >= 2 ? null : 'Put people in at least two teams';
}

function outcomeToResult(r: RoomRecord, o: GameOutcome, leftBy: string | null = null): RoomResult {
  const scores = o.scores
    ? Object.fromEntries(r.seats.map((u, i) => [u, o.scores![i] ?? 0]))
    : null;
  let teamScores: number[] | null = null;
  let winningTeams: number[] = [];
  let winners = o.winners.map((s) => r.seats[s]!).filter(Boolean);
  if (r.mode === 'teams') {
    const teamOf = (u: string) => r.members.find((m) => m.userId === u)?.team ?? 0;
    teamScores = r.teamNames.map(() => 0);
    if (o.scores) r.seats.forEach((u, i) => (teamScores![teamOf(u)]! += o.scores![i] ?? 0));
    else o.winners.forEach((s) => (teamScores![teamOf(r.seats[s]!)]! += 1));
    const playing = [...new Set(r.seats.map(teamOf))];
    winningTeams = topSeats(teamScores, playing);
    // Teams level at the top drew: nobody won (docs/games-hub.md → Statistics).
    if (winningTeams.length > 1) winningTeams = [];
    winners = r.seats.filter((u) => winningTeams.includes(teamOf(u)));
  }
  return {
    winners,
    draw: r.mode === 'teams' ? !winningTeams.length : o.draw,
    scores,
    teamScores,
    winningTeams,
    reason: o.reason,
    leftBy,
  };
}

/**
 * Applies one action to a room. Pure: returns the new record and what happened, or throws
 * GameMoveError with a message for the person. `now` is the server clock.
 */
/** Nobody has a turn that can run out: everybody plays at the same time. */
const clockless = (kind: string) => kind === 'live' || RACE_KINDS.includes(kind);

/** A match somebody left sooner than this never really began. */
export const REAL_MATCH_MS = 30_000;
/** Moves a turn-based match needs before somebody leaving it counts. */
export const REAL_MATCH_MOVES = 4;

/**
 * Somebody left before the match really began (docs/multiplayer.md → Points): too soon, or before
 * the players made a few moves. It pays nobody, so a friend who gives up at
 * once is no way to collect points. Pure.
 */
export function leftTooEarly(
  r: Pick<RoomRecord, 'kind' | 'moves' | 'startedAt' | 'endedAt' | 'result'>,
): boolean {
  if (!r.result?.leftBy || !r.startedAt || !r.endedAt) return false;
  if (Date.parse(r.endedAt) - Date.parse(r.startedAt) < REAL_MATCH_MS) return true;
  return !clockless(r.kind) && r.moves < REAL_MATCH_MOVES;
}

export function applyRoomAction(
  r: RoomRecord,
  actorId: string,
  req: RoomActionRequest,
  now: Date,
  /** Set by the server: a guest coming in by the room's link, or the id for a new computer. */
  extra: {
    guest?: { name: string };
    newId?: string;
    /** Let in by the server: from the Gaming Arena or with the room's code. */
    open?: boolean;
    /** With `join`: they already said that they want to play (the rematch). */
    ready?: boolean;
    /** With `tick`: players whose connection is gone. */
    gone?: string[];
    /** With `tick`: how a live game stands, from the server that runs it (games-live.ts). */
    live?: LiveSimReport;
    /** With `tick`: this player has the room on the screen. */
    here?: boolean;
  } = {},
): { room: RoomRecord; events: RoomEvent[]; touched: string[] } {
  const rules = ROOM_RULES[r.kind]!;
  const n: RoomRecord = clone(r);
  const events: RoomEvent[] = [];
  const touched: string[] = [];
  const at = now.toISOString();
  const ms = now.getTime();
  const me = n.members.find((m) => m.userId === actorId);
  const host = actorId === n.hostId;
  const err = (msg: string): never => {
    throw new GameMoveError(msg);
  };
  const finish = (o: GameOutcome, leftBy: string | null = null, unfinished = false) => {
    n.status = 'finished';
    n.result = { ...outcomeToResult(n, o, leftBy), ...(unfinished ? { unfinished } : {}) };
    n.endedAt = at;
    n.deadlineAt = null;
    events.push('finished');
  };
  const settle = () => {
    // Timed games move on by themselves; then the outcome.
    if (n.status !== 'active') return;
    const o = rules.outcome(n.state as never);
    if (o) return finish(o);
    n.deadlineAt = rules.deadline?.(n.state as never) ?? ms + ROOM_IDLE_MS;
    n.computerAt = null;
    if (computerTurn() !== null) {
      n.computerAt = ms + COMPUTER_MOVE_MS;
      n.deadlineAt = Math.min(n.deadlineAt, n.computerAt);
    }
    if (n.turnMs && !clockless(n.kind)) {
      // Placing the fleet is one turn, however often it is shuffled.
      const placing = n.kind === 'fleet' && (n.state as { phase?: string }).phase === 'place';
      if (!placing || !n.turnAt) n.turnAt = ms + n.turnMs;
      n.deadlineAt = Math.min(n.deadlineAt, n.turnAt);
    }
  };
  /** Nobody won and nobody lost. */
  const noGame = (reason: string, leftBy: string | null = null) =>
    finish({ winners: [], draw: true, scores: null, reason }, leftBy, true);
  /** The seat to move when it's a computer's. */
  const computerTurn = (): number | null => {
    const robots = n.members.filter((m) => m.kind === 'computer' && m.status === 'joined');
    if (!robots.length) return null;
    const seat = rules
      .toMove(n.state as never)
      .find((s) => robots.some((m) => m.userId === n.seats[s]));
    return seat ?? null;
  };
  const start = () => {
    if (n.battle) n.battle = { ...n.battle, startAt: null };
    n.connect = null;
    const joined = joinedOf(n);
    if (joined.length < n.min) err(`At least ${n.min} players are needed`);
    const t = teamsOk(n);
    if (t) err(t);
    n.status = 'active';
    // Team games seat players alternately by team so turns take turns between teams.
    const order =
      n.mode === 'teams' ? [...joined].sort((a, b) => (a.team ?? 0) - (b.team ?? 0)) : joined;
    n.seats = order.map((m) => m.userId);
    n.members.forEach(
      (m) => (m.seat = n.seats.indexOf(m.userId) >= 0 ? n.seats.indexOf(m.userId) : null),
    );
    // A match counts down first: its clocks start when the countdown ends.
    const wait = n.match ? COUNTDOWN_MS : 0;
    n.state = rules.setup(n.seats.length, seededRandom(n.seed), {
      now: ms + wait,
      settings: n.settings,
    });
    n.startedAt = new Date(ms + wait).toISOString();
    events.push('started');
    settle();
    if (n.turnAt && n.status === 'active') {
      // The room looks again when the first turn is over, not 3-2-1 before that.
      if (n.deadlineAt === n.turnAt) n.deadlineAt += wait;
      n.turnAt += wait;
    }
  };
  const leaveMidGame = (userId: string, how: 'left' | 'removed' | 'time' | 'gone') => {
    const seat = n.seats.indexOf(userId);
    // Found each other, and one is off before it began: no win to give away.
    if (n.match && n.match.source !== 'invite' && n.seats.length === 2 && n.moves < 2)
      return noGame('a player left before it began', userId);
    const rest = n.members.filter((m) => m.status === 'joined' && m.userId !== userId);
    // One team is empty: the other one won.
    const teams = new Set(rest.map((m) => m.team ?? 0));
    if (n.match && n.mode === 'teams' && rest.length && teams.size === 1)
      return finish(
        {
          winners: rest.map((m) => n.seats.indexOf(m.userId)),
          draw: false,
          scores: null,
          reason: 'the other team left',
        },
        userId,
      );
    // Computers don't play on among themselves once the last person has gone.
    const people = rest.some((m) => m.kind !== 'computer');
    if (rules.drop && n.seats.length > 2 && rest.length >= 2 && people) {
      n.state = rules.drop(n.state as never, seat);
      settle();
      return;
    }
    const stillIn = new Set(
      n.members.filter((m) => m.status === 'joined' && m.userId !== userId).map((m) => m.userId),
    );
    const others = n.seats
      .map((u, i) => (stillIn.has(u) ? i : -1))
      .filter((i) => i >= 0 && i !== seat);
    const scores = rules.scores?.(n.state as never) ?? null;
    const winners = others.length === 1 ? others : scores ? topSeats(scores, others) : [];
    finish(
      {
        winners,
        draw: false,
        scores,
        reason:
          how === 'removed'
            ? 'a player was removed'
            : how === 'time'
              ? 'ran out of time'
              : how === 'gone'
                ? 'lost the connection'
                : others.length === 1
                  ? 'resigned'
                  : 'a player left',
      },
      userId,
    );
  };

  /** Somebody goes before it begins: the room lives on, with another host when that was the host. */
  const leaveLobby = (userId: string) => {
    n.members.find((m) => m.userId === userId)!.status = 'left';
    const next = joinedOf(n).find(isAccount);
    if (!next) {
      n.status = 'cancelled';
      n.endedAt = at;
      n.deadlineAt = null;
      events.push('cancelled');
      return;
    }
    if (n.hostId === userId) n.hostId = next.userId;
    events.push('left');
    armBattle(n, ms);
  };

  /** These players are out: their turn ran out, or their connection. */
  const dropOut = (users: string[], how: 'time' | 'gone') => {
    const still = n.seats.filter((u) =>
      n.members.some((m) => m.userId === u && m.status === 'joined'),
    );
    if (still.every((u) => users.includes(u)))
      return noGame(how === 'time' ? 'nobody played' : 'everybody left');
    for (const u of users) {
      if (n.status !== 'active') return;
      n.members.find((m) => m.userId === u)!.status = 'left';
      leaveMidGame(u, how);
    }
  };

  const allReady = () =>
    !!n.battle &&
    !battleProblem(n) &&
    joinedOf(n).every((m) => !isAccount(m) || n.battle!.ready.includes(m.userId));

  switch (req.action) {
    case 'join': {
      if (n.status !== 'lobby') err('This game has already started');
      if (me?.status === 'joined') return { room: r, events, touched };
      if (me?.status === 'removed') err('The host removed you from this room');
      if (!me && n.visibility !== 'public' && !extra.guest && !extra.open)
        err('This room is invite-only');
      if (joinedOf(n).length >= n.max) err('This room is full');
      if (me) {
        me.status = 'joined';
        me.at = at;
        me.seenAt = at;
        if (n.battle && n.mode === 'teams') {
          me.team = null;
          me.team = smallerTeam(n, actorId);
        }
      } else
        n.members.push({
          userId: actorId,
          status: 'joined',
          // A Battle Room fills the smaller team.
          team: n.mode !== 'teams' ? null : n.battle ? smallerTeam(n) : 1,
          seat: null,
          invitedBy: null,
          at,
          seenAt: at,
          ...(extra.guest ? { kind: 'guest' as const, name: extra.guest.name } : {}),
        });
      events.push('joined');
      touched.push(actorId);
      // Everyone invited is in (two-player games start right away).
      if (n.mode === 'two' && joinedOf(n).length === 2 && !n.connect) start();
      else if (n.battle) {
        if (extra.ready) n.battle.ready.push(actorId);
        armBattle(n, ms);
        if (extra.ready && joinedOf(n).length >= n.max && allReady()) start();
      }
      break;
    }
    case 'decline': {
      if (!me || me.status !== 'invited') err('There’s no invite to decline');
      me!.status = 'declined';
      me!.at = at;
      events.push('declined');
      touched.push(actorId);
      if (
        n.mode === 'two' &&
        n.status === 'lobby' &&
        !n.members.some((m) => m.status === 'invited') &&
        n.visibility === 'private'
      ) {
        n.status = 'cancelled';
        n.endedAt = at;
        n.deadlineAt = null;
        events.push('cancelled');
      }
      break;
    }
    case 'leave': {
      if (!me || me.status !== 'joined') err('You’re not in this room');
      if (n.status === 'lobby') {
        if (n.battle) leaveLobby(actorId);
        else if (host || n.connect) {
          n.status = 'cancelled';
          n.endedAt = at;
          n.deadlineAt = null;
          events.push('cancelled');
        } else {
          me!.status = 'left';
          events.push('left');
        }
      } else if (n.status === 'active') {
        me!.status = 'left';
        events.push('left');
        leaveMidGame(actorId, 'left');
      } else err('This game is over');
      touched.push(actorId);
      break;
    }
    case 'start': {
      if (n.status !== 'lobby') err('This game has already started');
      if (!host) err('Only the host can start');
      const problem = n.battle ? battleProblem(n) : null;
      if (problem) err(problem);
      start();
      break;
    }
    case 'ready':
    case 'unready': {
      if (n.status !== 'lobby' || !n.battle) err('This game has already started');
      if (me?.status !== 'joined') err('Join the room first');
      const on = req.action === 'ready';
      if (n.battle!.ready.includes(actorId) === on) return { room: r, events, touched };
      n.battle!.ready = on
        ? [...n.battle!.ready, actorId]
        : n.battle!.ready.filter((u) => u !== actorId);
      armBattle(n, ms);
      if (allReady()) start();
      break;
    }
    case 'fill': {
      // Only through the match service, which knows whether strangers may play this game.
      if (!extra.open) err('That isn’t possible in this game');
      if (n.status !== 'lobby' || !n.battle) err('This game has already started');
      if (!host) err('Only the host can do that');
      if (n.battle!.fill) return { room: r, events, touched };
      n.battle!.fill = true;
      armBattle(n, ms);
      break;
    }
    case 'cancel': {
      if (n.status !== 'lobby') err('Only a game that hasn’t started can be cancelled');
      if (!host) err('Only the host can cancel');
      n.status = 'cancelled';
      n.endedAt = at;
      n.deadlineAt = null;
      events.push('cancelled');
      break;
    }
    case 'invite': {
      if (n.status !== 'lobby') err('Invite people before the game starts');
      if (!me || me.status !== 'joined') err('Join the room first');
      if (!host && n.visibility === 'private') err('Only the host can invite to this room');
      const ids = [...new Set(req.userIds ?? [])].filter((u) => u !== actorId);
      if (!ids.length) err('Pick someone to invite');
      for (const u of ids) {
        const m = n.members.find((x) => x.userId === u);
        if (m?.status === 'joined' || m?.status === 'invited') continue;
        if (m) {
          m.status = 'invited';
          m.at = at;
          m.invitedBy = actorId;
        } else
          n.members.push({
            userId: u,
            status: 'invited',
            team: n.mode === 'teams' ? (req.team ?? 1) : null,
            seat: null,
            invitedBy: actorId,
            at,
            seenAt: null,
          });
        touched.push(u);
      }
      if (n.members.filter((m) => m.status === 'joined' || m.status === 'invited').length > n.max)
        err(`This room has ${n.max} places`);
      if (touched.length) events.push('invited');
      break;
    }
    case 'remove': {
      if (!host) err('Only the host can remove people');
      const m = n.members.find((x) => x.userId === req.userId);
      if (!m || m.userId === actorId) err('Pick someone in the room');
      if (m!.status !== 'joined' && m!.status !== 'invited') err('They’re not in the room');
      const wasPlaying = n.status === 'active' && m!.status === 'joined';
      m!.status = 'removed';
      m!.at = at;
      events.push('removed');
      touched.push(m!.userId);
      if (n.status === 'lobby' && n.battle) armBattle(n, ms);
      if (wasPlaying) leaveMidGame(m!.userId, 'removed');
      break;
    }
    case 'computer': {
      if (n.status !== 'lobby') err('Add computers before the game starts');
      if (!host) err('Only the host can add computers');
      if (n.mode === 'teams') err('Computers don’t play in teams');
      addComputer(n, extra.newId ?? err('No id for the computer'), now);
      events.push('joined');
      break;
    }
    case 'team': {
      if (n.status !== 'lobby' || n.mode !== 'teams') err('Teams are picked in the lobby');
      const target = req.userId ?? actorId;
      if (target !== actorId && !host) err('Only the host can move other people');
      const m = n.members.find((x) => x.userId === target);
      if (!m) err('Pick someone in the room');
      const team = req.team ?? 0;
      if (team >= n.teamNames.length) err('Pick a team');
      if (n.battle && m!.team !== team && teamSizes(n)[team]! >= n.max / n.teamNames.length)
        err('This team is full');
      m!.team = team;
      if (n.battle) armBattle(n, ms);
      events.push('team');
      break;
    }
    case 'move': {
      if (n.status !== 'active') err('This game isn’t being played');
      const seat = n.seats.indexOf(actorId);
      if (seat < 0 || me?.status !== 'joined') err('You’re not playing in this game');
      if (req.version !== undefined && req.version !== r.version)
        err('The game moved on. Have a look and try again');
      // Timed games: let the clock catch up first.
      if (rules.tick && rules.deadline) {
        const d = rules.deadline(n.state as never);
        if (d !== null && d <= ms) n.state = rules.tick(n.state as never, ms);
      }
      const move = { ...((req.move as Record<string, unknown>) ?? {}), at: ms };
      const may = rules.mayAct
        ? rules.mayAct(n.state as never, seat, move)
        : rules.toMove(n.state as never).includes(seat);
      if (!may) err('It’s not your turn');
      n.state = rules.play(n.state as never, seat, move, ms);
      n.moves += 1;
      n.lastMove = { by: actorId, text: rules.describe?.(n.state as never) ?? null, at };
      events.push('moved');
      settle();
      break;
    }
    case 'tick': {
      if (n.status === 'lobby' && n.battle) {
        // Who is not at the device any more gives the place back.
        const off = joinedOf(n).filter(
          (m) => isAccount(m) && ms - Date.parse(m.seenAt ?? m.at) > BATTLE_GONE_MS,
        );
        for (const m of off) if ((n.status as RoomStatus) === 'lobby') leaveLobby(m.userId);
        if ((n.status as RoomStatus) !== 'lobby') break;
        // A place that came free starts the wait again, so this is asked after it.
        if (!off.length && n.battle.startAt !== null && n.battle.startAt <= ms) {
          start();
          break;
        }
        if (n.battle.until > ms) {
          if (!off.length) return { room: r, events, touched };
          break;
        }
      }
      if (
        extra.here &&
        n.status === 'lobby' &&
        n.connect &&
        n.connect.until > ms &&
        me?.status === 'joined' &&
        !n.connect.here.includes(actorId)
      ) {
        n.connect.here.push(actorId);
        const joined = joinedOf(n);
        if (joined.length === 2 && joined.every((m) => n.connect!.here.includes(m.userId))) start();
        break;
      }
      if (
        n.status === 'lobby' &&
        n.deadlineAt !== null &&
        (n.battle?.until ?? n.deadlineAt) <= ms
      ) {
        n.status = 'expired';
        n.endedAt = at;
        n.deadlineAt = null;
        events.push('expired');
        break;
      }
      if (n.status !== 'active') return { room: r, events, touched };
      if (extra.live) {
        if (n.kind !== 'live') return { room: r, events, touched };
        n.state = liveReport(n.state as LiveRoomState, extra.live);
        // It has begun: from here leaving is losing.
        n.moves = Math.max(2, n.moves + 1);
        settle();
        break;
      }
      const gone = (extra.gone ?? []).filter((u) =>
        n.members.some((m) => m.userId === u && m.status === 'joined' && n.seats.includes(u)),
      );
      if (gone.length) {
        if (RACE_KINDS.includes(n.kind)) {
          // Their own screen went away: whoever finished keeps the score.
          const open = rules.toMove(n.state as never).map((s) => n.seats[s]!);
          const lost = gone.filter((u) => open.includes(u));
          if (!lost.length) return { room: r, events, touched };
          for (const u of lost)
            if (!rules.outcome(n.state as never))
              n.state = rules.play(
                n.state as never,
                n.seats.indexOf(u),
                { forfeit: true, at: ms },
                ms,
              );
          settle();
        } else dropOut(gone, 'gone');
        events.push('moved');
        break;
      }
      if (n.turnAt && n.turnAt <= ms && !clockless(n.kind)) {
        dropOut(
          rules.toMove(n.state as never).map((s) => n.seats[s]!),
          'time',
        );
        events.push('moved');
        break;
      }
      if (n.computerAt && n.computerAt <= ms) {
        const seat = computerTurn();
        if (seat !== null) {
          const rand = seededRandom((n.seed ^ ((n.version + 1) * 2654435761)) >>> 0);
          const move = computerMove(n.kind, n.state, seat, computerLevel(n), rand);
          // No legal move at all can't happen in these games; giving up the seat keeps it going.
          if (move === null) return { room: r, events, touched };
          n.state = rules.play(n.state as never, seat, move, ms);
          n.moves += 1;
          n.lastMove = {
            by: n.seats[seat]!,
            text: rules.describe?.(n.state as never) ?? null,
            at,
          };
        }
        events.push('moved');
        settle();
        break;
      }
      const d = rules.deadline?.(n.state as never) ?? null;
      if (d !== null && d <= ms && rules.tick) {
        n.state = rules.tick(n.state as never, ms);
        events.push('moved');
        settle();
      } else if (d === null && n.deadlineAt !== null && n.deadlineAt <= ms) {
        // Nobody played for a week: it ends on the current scores.
        const scores = rules.scores?.(n.state as never) ?? null;
        finish(
          {
            winners: scores ? topSeats(scores) : [],
            draw: !scores,
            scores,
            reason: 'no moves for a week',
          },
          null,
          true,
        );
      } else return { room: r, events, touched };
      break;
    }
    case 'rematch':
      err('Ask for a rematch from the room screen');
  }
  n.version += 1;
  n.activityAt = at;
  return { room: n, events, touched };
}

/** The room as one member sees it. */
export function roomView(roomId: string, r: RoomRecord, viewer: string, now: Date): RoomView {
  const rules = ROOM_RULES[r.kind]!;
  const seat = r.seats.indexOf(viewer);
  const ms = now.getTime();
  return {
    roomId,
    game: r.game,
    kind: r.kind,
    mode: r.mode,
    hostId: r.hostId,
    visibility: r.visibility,
    title: r.title,
    settings: r.settings,
    min: r.min,
    max: r.max,
    teamNames: r.teamNames,
    members: r.members.map((m) => ({
      ...m,
      away:
        m.status === 'joined' &&
        (!m.seenAt || ms - Date.parse(m.seenAt) > (r.match ? MATCH_AWAY_MS : AWAY_MS)),
    })),
    status: r.status,
    seats: r.seats,
    mySeat: seat >= 0 ? seat : null,
    toMove:
      r.status === 'active' && r.state !== null
        ? rules
            .toMove(r.state as never)
            .map((s) => r.seats[s]!)
            .filter(Boolean)
        : [],
    board: r.state === null ? null : rules.view(r.state as never, seat >= 0 ? seat : 0),
    version: r.version,
    moves: r.moves,
    lastMove: r.lastMove,
    result: r.result,
    createdAt: r.createdAt,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    deadlineAt:
      r.status === 'active'
        ? (rules.deadline?.(r.state as never) ?? r.computerAt ?? null)
        : r.deadlineAt,
    serverNow: ms,
    ...(r.battle ? { battle: r.battle } : {}),
    ...(r.connect && r.status !== 'active' && r.status !== 'finished'
      ? {
          connect: {
            me: r.connect.here.includes(viewer),
            them: r.connect.here.some((u) => u !== viewer),
            until: r.connect.until,
          },
        }
      : {}),
  };
}

/** Scene for a room game that draws with scenes (games-party.ts). Null for the classic boards. */
export function roomScene(
  v: RoomView,
  ctx: Omit<SceneCtx, 'myTurn'> & { me: string },
): Scene | null {
  const rules = ROOM_RULES[v.kind];
  if (!rules?.scene || v.board === null) return null;
  return rules.scene(v.board, v.mySeat ?? 0, { ...ctx, myTurn: v.toMove.includes(ctx.me) });
}

// ---------------------------------------------------------------- solo sessions

export const StartSoloRequestSchema = z.object({
  clientId: ClientIdSchema,
  game: z.string().min(1).max(40),
  /** 'computer' plays a room game against the computer on the device. */
  mode: z.enum(['solo', 'computer']).default('solo'),
  difficulty: z.enum(DIFFICULTIES).default('medium'),
  /** Computers at the table (games for more than two: Ludo, Dominoes, Memory, Dots). */
  computers: z.number().int().min(1).max(3).default(1),
  /** Play today's daily challenge for this game. */
  daily: z.boolean().default(false),
  /** One of the game's variants (Jigdi: classic, timed…); default the first. */
  variant: z
    .string()
    .regex(/^[a-z0-9]+(?:[-.][a-z0-9]+)*$/)
    .max(40)
    .optional(),
  /** Your local date (YYYY-MM-DD) for the daily challenge; within a day of the server's. */
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export type StartSoloRequest = z.input<typeof StartSoloRequestSchema>;

/** Biggest action log the server replays. */
export const MAX_SOLO_LOG = 30_000;
/**
 * A progress save. With `from`, `log` holds only the actions after the first `from` ones (the
 * server appends them when it already has exactly `from`, else answers 409 with `logLength`
 * and the device sends the whole log). `progress` is what the Resume list shows.
 */
export const SoloProgressRequestSchema = z.object({
  log: z.array(z.unknown()).max(MAX_SOLO_LOG),
  elapsedMs: z.number().int().min(0),
  from: z.number().int().min(0).max(MAX_SOLO_LOG).optional(),
  progress: SoloProgressSchema.optional(),
});
export const SoloFinishRequestSchema = z.object({
  log: z.array(z.unknown()).max(MAX_SOLO_LOG),
  elapsedMs: z.number().int().min(0),
  /** Gave up or quit: recorded as played, not won. */
  abandon: z.boolean().default(false),
});

export interface SoloSession {
  sessionId: string;
  game: string;
  /** Rules id: the game's solo rules, or `vs:<game>` against the computer. */
  rules: string;
  mode: 'solo' | 'computer';
  difficulty: Difficulty;
  seed: number;
  daily: string | null;
  status: 'playing' | 'finished' | 'abandoned';
  log: unknown[];
  elapsedMs: number;
  result:
    | (SoloStatus & {
        points: number;
        rank: number | null;
        /** How the points were worked out (absent on older games). */
        reward?: import('./games-rewards.js').GameRewardBreakdown | null;
      })
    | null;
  /** How far it got (Resume list); null before the first save. */
  progress: SoloProgress | null;
  startedAt: string;
  updatedAt: string;
}

/** Start the same game again from the beginning (the old one ends as restarted, 0 points). */
export const RestartSoloRequestSchema = z.object({ clientId: ClientIdSchema });

/** At most this many unfinished games are kept per person (each is one small document). */
export const MAX_UNFINISHED_GAMES = 30;

/** An unfinished game in the Resume list. */
export interface UnfinishedGame {
  sessionId: string;
  game: string;
  mode: 'solo' | 'computer';
  difficulty: Difficulty;
  /** Daily challenge day, if it is one (resumable only that day). */
  daily: string | null;
  progress: SoloProgress | null;
  elapsedMs: number;
  moves: number;
  startedAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------- scores, points, achievements

/** Points for the overall leaderboard. */
export function pointsFor(r: {
  mode: HubMode | 'daily';
  won: boolean;
  draw: boolean;
  difficulty?: Difficulty | null;
  team?: boolean;
}): number {
  const bonus = r.difficulty ? byLevel(r.difficulty, 0, 0, 5, 10, 15, 25) : 0;
  switch (r.mode) {
    case 'solo':
      return r.won ? 10 + bonus : 2;
    case 'daily':
      return r.won ? 20 : 5;
    case 'computer':
      return r.won ? 10 + bonus : r.draw ? 4 : 1;
    default:
      return r.won ? (r.team ? 12 : 15) : r.draw ? 6 : 3;
  }
}

export const LEADERBOARD_PERIODS = ['week', 'month', 'all'] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];
export const LeaderboardQuerySchema = z.object({
  period: z.enum(LEADERBOARD_PERIODS).default('week'),
  game: z.string().max(40).optional(),
  scope: z.enum(['people', 'teams']).default('people'),
  /** Daily challenge board for one day (YYYY-MM-DD). */
  day: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export interface LeaderboardRow {
  rank: number;
  /** Person (people) or team name (teams). */
  id: string;
  name?: string;
  points: number;
  wins: number;
  played: number;
  /** Best score in a single game (game boards). */
  best: number | null;
  me: boolean;
}

/** Your record for all games, one game or one way of playing (docs/games-hub.md → Statistics). */
export interface GameStats {
  /** All your games together. */
  record: GameTally;
  /** The same by who you played: alone, the computer, other people. */
  byMode: { solo: GameTally; computer: GameTally; people: GameTally };
  /** Your best single result by reward points. */
  bestPerformance: {
    game: string;
    score: number;
    points: number;
    difficulty: Difficulty | null;
    at: string;
  } | null;
  played: number;
  wins: number;
  draws: number;
  points: number;
  pointsThisWeek: number;
  rankThisWeek: number | null;
  streak: number;
  bestStreak: number;
  dailyToday: string[];
  favourite: string | null;
  perGame: (GameTally & { game: string; best: number })[];
}

export interface MyGames {
  stats: GameStats;
  achievements: (GameAchievement & {
    earnedAt: string | null;
    /** How far you are towards the target. */
    have: number;
  })[];
  history: {
    id: string;
    game: string;
    mode: HubMode | 'daily';
    won: boolean;
    draw: boolean;
    outcome: GameOutcomeKind;
    difficulty: Difficulty | null;
    score: number;
    points: number;
    summary: string;
    with: string[];
    /** Player names of people you met in a match (their ids open nothing). */
    withNames?: Record<string, string>;
    at: string;
  }[];
  /** Unfinished games you can resume, last played first. */
  saved: UnfinishedGame[];
  prefs: GamePrefs;
}

export const GamePrefsSchema = z.object({
  /** Show me on leaderboards (others still see their own). */
  leaderboards: z.boolean().default(true),
  /** Let people invite me to games. */
  invites: z.enum(['everyone', 'connections', 'nobody']).default('everyone'),
  /**
   * Ready to play (docs/multiplayer.md → Available to play), apart from being online: others see
   * you as available, and you are asked when somebody is waiting for the game you are playing.
   */
  available: z.boolean().default(true),
  /** Not on the list of online players, and nobody can challenge you (docs/multiplayer.md). */
  hidden: z.boolean().default(false),
  /** Players who don't know you see your photo instead of your avatar. */
  showPhoto: z.boolean().default(false),
  /** Everybody sees my real name on boards, not only my connections (docs/rankings.md). */
  realName: z.boolean().default(false),
  /** I am on the ranking of my country. */
  countryBoard: z.boolean().default(false),
  /** Tell me, at most once a day, when players are waiting for a game. */
  matchNudges: z.boolean().default(true),
  /** Tell me what each finished game earned (quiet, no pop-up on the phone). */
  pointAlerts: z.boolean().default(true),
  /** Tell me when I enter the top 10, reach #1 or someone overtakes me. */
  rankAlerts: z.boolean().default(true),
  /** Tournaments, team invites and team battles (docs/game-tournaments.md, docs/game-teams.md). */
  competitionAlerts: z.boolean().default(true),
  /** When someone cheers one of my moments (docs/game-fame.md). */
  cheerAlerts: z.boolean().default(true),
  /**
   * Others may watch my public matches (docs/multiplayer.md → Watching). Only when everybody in
   * the match said yes.
   */
  watchable: z.boolean().default(false),
});
export type GamePrefs = z.infer<typeof GamePrefsSchema>;

// ---------------------------------------------------------------- player names

/**
 * Your gaming name (docs/games-hub.md → Player names): shown instead of your profile name in
 * lobbies, rooms, leaderboards, game chat and match history. Unique in the workspace (ignoring
 * case, spaces, dots, dashes and underscores) and checked against a list of words not allowed.
 */
export const GAMER_NAME_MIN = 3;
export const GAMER_NAME_MAX = 20;
export const SetGamerNameRequestSchema = z.object({
  /** null clears it (your profile name shows again). */
  name: z.string().max(60).nullable(),
});
export type SetGamerNameRequest = z.infer<typeof SetGamerNameRequestSchema>;
export interface GamerNames {
  /** userId → gaming name, for everyone in the workspace who set one. */
  names: Record<string, string>;
  mine: string | null;
}
/** The form two names compare in: same key = same name. */
export const gamerNameKey = (name: string) =>
  name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s._-]+/g, '')
    .replace(/0/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4|@/g, 'a')
    .replace(/5|\$/g, 's')
    .replace(/7/g, 't');
// Words a gaming name may not contain (checked on the key, so l33t spellings count too), and
// names that would pretend to be the app or staff.
const GAMER_NAME_BLOCKED = [
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'pussy',
  'whore',
  'slut',
  'bastard',
  'asshole',
  'nigger',
  'nigga',
  'faggot',
  'retard',
  'nazi',
  'hitler',
  'porn',
  'penis',
  'vagina',
  'chutiya',
  'madarchod',
  'bhenchod',
  'behenchod',
  'gandu',
  'randi',
  'bhosdi',
];
// Short words that are also parts of ordinary words (grape, peacock): blocked as a whole word only.
const GAMER_NAME_BLOCKED_WORDS = ['dick', 'cock', 'rape', 'sex', 'lund', 'chod', 'ass', 'cum'];
const GAMER_NAME_RESERVED = [
  'admin',
  'administrator',
  'moderator',
  'sampconnect',
  'sampledge',
  'system',
  'support',
  'computer',
  'official',
  'staff',
];
/** Rude words, on the form of `gamerNameKey`: inside a longer word, or only as a whole word. */
export const isRudeKey = (key: string) => GAMER_NAME_BLOCKED.some((w) => key.includes(w));
export const isRudeWord = (key: string) => GAMER_NAME_BLOCKED_WORDS.includes(key);
/** Why a gaming name can't be used, or null when it can (same check on the device and server). */
export function gamerNameProblem(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (name.length < GAMER_NAME_MIN) return `Use at least ${GAMER_NAME_MIN} characters`;
  if (name.length > GAMER_NAME_MAX) return `Use at most ${GAMER_NAME_MAX} characters`;
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]*$/u.test(name))
    return 'Use letters, numbers, spaces, dots, dashes or underscores, starting with a letter or number';
  const key = gamerNameKey(name);
  const words = name.split(/[\s._-]+/).map(gamerNameKey);
  if (isRudeKey(key) || words.some(isRudeWord)) return 'That name isn’t allowed. Pick another one';
  if (GAMER_NAME_RESERVED.some((w) => key === w || key.startsWith(w)))
    return 'That name is reserved. Pick another one';
  return null;
}
/** Tidy spacing the way the server stores it. */
export const cleanGamerName = (raw: string) => raw.trim().replace(/\s+/g, ' ');

// ---------------------------------------------------------------- who you can invite

/**
 * Why someone is on your invite list (docs/games-hub.md → "Who you can invite").
 * Work account: every active colleague. Network account: connections, colleagues from your
 * own organization, people who follow you, and people you already share a chat with.
 */
export type InviteReason = 'colleague' | 'connection' | 'follower' | 'chat';
export interface InvitablePerson {
  userId: string;
  displayName: string;
  /** Network @ID, when the account has one. */
  handle: string | null;
  title: string | null;
  avatarUrl: string | null;
  reason: InviteReason;
}
export interface InvitablePeople {
  account: 'work' | 'network';
  people: InvitablePerson[];
  /** People who would qualify but turned off "Let people invite me to games". */
  notTakingInvites: number;
}
export const INVITE_REASON_LABEL: Record<InviteReason, string> = {
  colleague: 'Colleague',
  connection: 'Connection',
  follower: 'Follows you',
  chat: 'In a chat with you',
};

// ---------------------------------------------------------------- admin (workspace owner)

export const GamesSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  /** Games switched off for this workspace. */
  disabledGames: z.array(z.string()).default([]),
  /** Categories hidden from the hub. */
  hiddenCategories: z
    .array(z.enum(HUB_CATEGORIES.map((c) => c.id) as [HubCategory, ...HubCategory[]]))
    .default([]),
  /** Lower player limits per game (never above the game's own). */
  maxPlayers: z.record(z.string(), z.number().int().min(2).max(30)).default({}),
  publicRooms: z.boolean().default(true),
  /** Hosts may share a guest link so friends without an account can join a game. */
  guestLinks: z.boolean().default(true),
  /** People may share their own scores and achievements outside by link (docs/game-sharing.md). */
  sharing: z.boolean().default(true),
  leaderboards: z.boolean().default(true),
  dailyChallenges: z.boolean().default(true),
  /** Seconds somebody has to answer a challenge (docs/multiplayer.md). */
  challengeSeconds: z.number().int().min(15).max(300).default(45),
});
export type GamesSettings = z.infer<typeof GamesSettingsSchema>;
export const DEFAULT_GAMES_SETTINGS: GamesSettings = GamesSettingsSchema.parse({});

/** Games to list in the hub (retired games still open by id but aren't shown). */
export const listedHubGames = <T extends Pick<HubGame, 'retired'>>(games: readonly T[]): T[] =>
  games.filter((x) => !x.retired);

/** Games this workspace offers, in catalogue order. */
export function enabledHubGames(s: GamesSettings): HubGame[] {
  if (!s.enabled) return [];
  return HUB_GAMES.filter(
    (x) =>
      !s.disabledGames.includes(x.id) &&
      // A retired game follows the game it was folded into (Quiz arena).
      !(x.retired && s.disabledGames.includes(x.retired.into)) &&
      !s.hiddenCategories.includes(x.category),
  ).map((x) =>
    s.maxPlayers[x.id]
      ? {
          ...x,
          players: {
            ...x.players,
            max: Math.max(x.players.min, Math.min(x.players.max, s.maxPlayers[x.id]!)),
          },
        }
      : x,
  );
}

export interface GamesHub {
  settings: GamesSettings;
  games: HubGame[];
  daily: {
    day: string;
    games: {
      game: string;
      done: boolean;
      score: number | null;
      rank: number | null;
      players: number;
    }[];
    streak: number;
  };
  rooms: RoomView[];
  openRooms: RoomView[];
  me: {
    points: number;
    pointsThisWeek: number;
    rankThisWeek: number | null;
    wins: number;
    played: number;
    streak: number;
  };
  top: LeaderboardRow[];
  /** People in the workspace who played this week. */
  activePlayers: number;
  /** Discovery rows (docs/games-hub.md → Discover). Absent from older servers. */
  discover?: GamesDiscover;
}

/** What the Games dashboard rows are built from. */
export interface GamesDiscover {
  /** Most played in this workspace in the last 30 days. */
  popular: { game: string; plays: number; players: number }[];
  /** Played more this week than last week. */
  trending: { game: string; plays: number; growth: number }[];
  /** Games you finished lately, newest first. */
  recent: string[];
  /** Games you starred. */
  favourites: string[];
}

export const SetFavouriteRequestSchema = z.object({
  game: z.string().min(1).max(40),
  on: z.boolean(),
});
export const MAX_FAVOURITE_GAMES = 60;

export interface GamesActivity {
  days: { day: string; games: number; players: number }[];
  perGame: { game: string; plays: number; players: number }[];
  rooms: { open: number; active: number };
  reports: {
    id: string;
    roomId: string;
    game: string;
    reason: string;
    details: string | null;
    reporterId: string;
    userId: string | null;
    status: 'open' | 'dismissed' | 'closed';
    createdAt: string;
  }[];
}

/** A Games hub game or a Brain Arena game (brain battles are hub rooms too). */
export function anyGameById(id: string): HubGame | undefined {
  return HUB_GAME_BY_ID[id] ?? (brainGame(id) as HubGame | null) ?? undefined;
}

/** Has the six levels: of the game, or of the computer in a live game. */
export const hasLevels = (g: HubGame): boolean => g.difficulty || g.room === 'live';

export function hubGameTitle(id: string): string {
  return HUB_GAME_BY_ID[id]?.title ?? brainGame(id)?.title ?? id;
}
