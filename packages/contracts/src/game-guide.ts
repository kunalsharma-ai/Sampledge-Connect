/**
 * The Game Guide (docs/game-guide.md): one page per game, for every game in the hub and the Brain
 * Arena. Words are written here; every number that depends on the level is read from the real
 * rules (a fresh game is dealt on each level), so the guide can't drift from the game.
 */
import { CHESS_PUZZLE_MIX } from './games-chess-puzzles.js';
import { DIFFICULTIES, DIFFICULTY_LABELS, difficultyRank, type Difficulty } from './games-solo.js';
import {
  AWAY_MS,
  HUB_GAMES,
  LOBBY_TTL_MS,
  ROOM_IDLE_MS,
  anyGameById,
  listedHubGames,
  maxComputers,
  roomComputersOk,
  soloRules,
  type HubGame,
  type RoomKind,
  computerMoves,
} from './games-hub.js';
import { isLiveGame } from './games-live-base.js';
import { matchableGame } from './games-match.js';
import { computerScore } from './games-computer.js';
import { RACE_KINDS, RACE_MS } from './games-race.js';
import { BRAIN_GAMES } from './brain-registry.js';
import { BATTLE_MS } from './brain-battle.js';
import { ARENA_MS } from './games-3d.js';
import {
  TICKS_PER_SEC,
  cqCourse,
  fcItems,
  fcTarget,
  hhTime,
  sgCourse,
  tdCourse,
} from './games-adventure.js';
import { bounceCourse, dashCourse, stormNeed, stormTicks, voyageNeed } from './games-action.js';
import {
  ARCHERY,
  BRICK,
  BUBBLE,
  MAZE,
  RANGE,
  TAP as TAP_GAME,
  archeryNeed,
  bubbleMisses,
  flyCourse,
  parkLots,
  parkSecs,
  rangeNeed,
  spaceWaves,
  stackGoal,
  tapNeed,
  timingGoal,
} from './games-center.js';
import { JUNGLE, PEAKS, isleMap, isleSecs, junglePath, peaksNeed } from './games-explore.js';
import { bowlBumpers, bowlNeed, golfLimit, golfPar } from './games-table.js';
import { RALLY, bagNeed, hoopNeed } from './games-throw.js';
import { tilesTicks } from './games-tiles.js';
import { RACES, RACE_IDS, rcDriftGoal, rcNeed, rcRoad, type RaceId } from './games-racing.js';
import { snClient, snPass, srDay, stRound } from './games-style.js';
import { GEO_LEVELS, SPRINT_TARGET } from './brain-geo.js';
import { mathSprintTarget } from './brain-math.js';
import { TYPING_TARGETS } from './brain-typing.js';
import {
  CHAIN_MAX_WORDS,
  CHAIN_TURN_MS,
  SCRAMBLE_ROUND_MS,
  SKETCH_CHOOSE_MS,
  SKETCH_DRAW_MS,
  TEAM_SUDOKU_MISTAKES,
  TOT_VOTE_MS,
  TRUTHS_VOTE_MS,
  TRUTHS_WRITE_MS,
  WHO_VOTE_MS,
  WHO_WRITE_MS,
} from './games-party.js';
import { RPS_TARGET, WORD_MAX_MISSES } from './games-rules.js';
import { MATH_MS, ODD_MS, RAPID_MS } from './games-solo-quick.js';
import { POP_MS } from './games-arcade.js';
import { guestGameOk } from './game-guests.js';

export interface GameGuide {
  id: string;
  title: string;
  emoji: string;
  objective: string;
  rules: string[];
  controls: string[];
  scoring: string[];
  winning: string;
  /** One row per thing that changes with the level; `values` follow DIFFICULTIES. */
  levels: { label: string; values: string[] }[];
  time: string;
  multiplayer: string[];
  computer: string[];
  tips: string[];
}

type Read = (s: any, d: Difficulty) => string | number; // eslint-disable-line @typescript-eslint/no-explicit-any
interface Entry {
  goal: string;
  controls: string[];
  scoring: string[];
  win: string;
  time?: string;
  tips: string[];
  /** Label → what a fresh game on that level says. */
  facts?: Record<string, Read>;
}

const secs = (ms: number) => {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
};
const limit = (ms: number | null | undefined) => (ms ? secs(ms) : 'No limit');
const ticks = (n: number) => secs((n / TICKS_PER_SEC) * 1000);
const n = (v: number) => v.toLocaleString('en-IN');
const board: Read = (s) => `${s.w} × ${s.h}`;
const square: Read = (s) => `${s.n} × ${s.n}`;
const lives: Read = (s) => s.lives;
const TAP = 'Tap or click.';
const ARROWS = 'Arrow keys or W A S D; on a phone, the arrow buttons.';
const NUMBERS = 'Tap an answer, or press its number key.';
const CLOCK_SCORE = 'Every second takes a point off, and a finished game always earns something.';
const NO_CLOCK = 'No time limit. Your time only affects the score.';

/** The road of a race on one level. */
const RACE = Object.fromEntries(
  RACE_IDS.map((race) => [race, (difficulty: Difficulty) => rcRoad({ race, seed: 7, difficulty })]),
) as Record<RaceId, (d: Difficulty) => ReturnType<typeof rcRoad>>;

const GUIDE: Record<string, Entry> = {
  // ------------------------------------------------------------ action
  templedash: {
    goal: 'Run to the gate at the end of the temple.',
    controls: [
      'Lanes: ← → or A D. Jump: ↑, W or Space. Slide: ↓ or S.',
      'On a phone: swipe, or use the buttons under the picture.',
    ],
    scoring: [
      'Coin 10, gem 50, up to ×5 for coins in a row. Every obstacle passed 5.',
      'Reaching the gate adds 400, plus 150 for each life left.',
    ],
    win: 'Reach the gate with at least one life left.',
    tips: [
      'The coins always lead through a gap: follow them when it gets fast.',
      'Press down in the air to land early and slide at once.',
    ],
    facts: { Lives: lives, Distance: (_s, d) => `${n(dashCourse(7, d).goal)} m` },
  },
  starvoyager: {
    goal: 'Fly through enough rings and dock at the station.',
    controls: ['Arrow keys or W A S D. The ship also follows a finger or a held mouse button.'],
    scoring: [
      'Ring 40, up to ×5 without missing one, doubled while you boost. Crystal 10.',
      'Docking adds 400, plus 100 for each life left.',
    ],
    win: 'Reach the station with the rings your level asks for.',
    tips: [
      'The crystals mark the line from one ring to the next.',
      'The yellow ring is always the next one.',
    ],
    facts: { Lives: lives, 'Rings needed': (s) => voyageNeed(s) },
  },
  skybounce: {
    goal: 'Bounce up to the finish height before time runs out.',
    controls: ['Steer: ← → or A D, or hold the left or right half of the picture.'],
    scoring: [
      'Star 10, gem 40, more in a row. New ledge 5. Popped cloud 60.',
      'Finishing adds 300, 150 for each life left and 5 for each second left.',
    ],
    win: 'Reach the height with at least one life left.',
    tips: [
      'Leaving on one side is often the shortest way across.',
      'Look where you will land, not where you are.',
    ],
    facts: { Lives: lives, Height: (_s, d) => `${bounceCourse(7, d).goal} m` },
  },
  stormsurvivor: {
    goal: 'Last until the storm is over and collect enough crystals.',
    controls: ['Arrow keys or W A S D, or run towards your finger.'],
    scoring: [
      'Crystal 50. Every rock and lightning bolt you get away from 5. Each wave 100.',
      'Lasting it out adds 300, plus 100 for each life left.',
    ],
    win: 'Stay alive to the end with the crystals your level asks for.',
    tips: [
      'Lightning aims at where you stand: keep moving.',
      'Stay near the middle, so there is always a way out.',
    ],
    facts: {
      Lives: lives,
      'Crystals needed': (_s, d) => stormNeed(d),
      Length: (_s, d) => ticks(stormTicks(d)),
    },
  },
  // ------------------------------------------------------------ sports
  pool: {
    goal: 'Pot your seven plain balls and then the black.',
    controls: [
      'Pull back on the picture and let go: the further back, the harder.',
      'Keyboard: ← → aim, ↑ ↓ power, Space plays. The same buttons are under the picture.',
    ],
    scoring: [
      'Each ball 100, plus 25 for every one in a row.',
      'Winning adds 400, plus 60 for each stripe still on the table.',
    ],
    win: 'Pot the black after all your plain balls.',
    time: '30 seconds for a shot. Three missed turns in a row lose the frame.',
    tips: [
      'Soft shots keep the white near your next ball.',
      'The yellow dots show where your ball will go (not on Hard and up).',
    ],
    facts: {
      'Computer’s aim': (_s, d) =>
        ['Shaky', 'Unsteady', 'Fair', 'Good', 'Very good', 'Nearly perfect'][
          DIFFICULTIES.indexOf(d)
        ]!,
    },
  },
  carrom: {
    goal: 'Pocket your six light pieces before the computer pockets its dark ones.',
    controls: [
      'Pull back on the picture and let go: the further back, the harder.',
      'Keyboard: ← → aim, ↑ ↓ power, Space plays. The same buttons are under the picture.',
      'Move the striker with A D or the slider.',
    ],
    scoring: [
      'Each piece 100, plus 25 for every one in a row. The queen 150.',
      'Winning adds 400, plus 60 for each dark piece left.',
    ],
    win: 'Be the first with none of your pieces left.',
    time: '30 seconds for a shot. Three missed turns in a row lose the game.',
    tips: [
      'Move the striker first: a straight shot beats a thin cut.',
      'Leave the queen until it is easy.',
    ],
    facts: {
      'Computer’s aim': (_s, d) =>
        ['Shaky', 'Unsteady', 'Fair', 'Good', 'Very good', 'Nearly perfect'][
          DIFFICULTIES.indexOf(d)
        ]!,
    },
  },
  bowling: {
    goal: 'Knock down as many pins as you can in ten frames.',
    controls: [
      'Pull back on the picture and let go: the further back, the harder.',
      'Keyboard: ← → aim, ↑ ↓ power, Space plays. The same buttons are under the picture.',
      'Set where you stand and the spin with the sliders under the picture.',
    ],
    scoring: [
      'Real tenpin scoring: a strike adds the next two balls, a spare the next one.',
      'Your points are ten times the score on the sheet.',
    ],
    win: 'Reach the score your level asks for.',
    time: '25 seconds for a ball.',
    tips: [
      'Hit just beside the front pin, not straight on.',
      'For a spare, stand in line with the pins that are left.',
    ],
    facts: {
      'Score to win': (_s, d) => bowlNeed(d),
      Gutters: (_s, d) => (bowlBumpers(d) ? 'Bumpers' : 'Open'),
    },
  },
  minigolf: {
    goal: 'Finish nine holes in as few strokes as you can.',
    controls: [
      'Pull back on the picture and let go: the further back, the harder.',
      'Keyboard: ← → aim, ↑ ↓ power, Space plays. The same buttons are under the picture.',
    ],
    scoring: [
      'Par on a hole 150, 60 more for each stroke under. Hole in one 400.',
      'Finishing within the limit adds 400.',
    ],
    win: 'Finish the round within the strokes your level allows.',
    time: '45 seconds for a stroke.',
    tips: ['Wait for the red block to move away.', 'A slow ball drops in, a fast one jumps over.'],
    facts: { 'Strokes allowed': (_s, d) => golfLimit(d), Par: () => golfPar },
  },
  hoops: {
    goal: 'Make enough baskets before the time is up.',
    controls: [
      'Pull back on the picture and let go: the further back, the harder.',
      'Keyboard: ← → aim, ↑ ↓ power, Space plays. The same buttons are under the picture.',
    ],
    scoring: ['Two-point shot 20, three-point shot 30, swish 10 more, and up to 25 more in a row.'],
    win: 'Make the baskets your level asks for.',
    time: '75 seconds.',
    tips: [
      'The dots show the start of the flight. The rest is up to you.',
      'The same power always carries the same distance: remember it.',
    ],
    facts: {
      'Baskets needed': (_s, d) => hoopNeed(d),
      Hoop: (_s, d) => (difficultyRank(d) > 2 ? 'Moves' : 'Still'),
    },
  },
  bullseye: {
    goal: 'Score with twelve bean bags.',
    controls: [
      'Pull back on the picture and let go: the further back, the harder.',
      'Keyboard: ← → aim, ↑ ↓ power, Space plays. The same buttons are under the picture.',
    ],
    scoring: ['The middle is worth 10, then 8, 6, 4 and 2. Your points are ten times that.'],
    win: 'Reach the score your level asks for.',
    time: '20 seconds for a throw.',
    tips: [
      'Watch the windsock before every throw.',
      'The board stays at one distance for two throws: use the first to learn it.',
    ],
    facts: {
      'Score to win': (_s, d) => bagNeed(d),
      Board: (_s, d) => (difficultyRank(d) > 1 ? 'Moves' : 'Still'),
    },
  },
  pingpong: {
    goal: 'Win the match against the computer.',
    controls: [
      'Move: ← → or A D, or put your finger where the bat should be.',
      'Hit hard: hold ↑, W or Space.',
    ],
    scoring: [
      'Every point 100 and more for a long rally. Every hit 5.',
      'Winning adds 300, and 40 for each point you are ahead.',
    ],
    win: 'First to seven with two points more (eleven at the latest).',
    tips: [
      'Go to the ring first, then lean to the side the computer is not on.',
      'Hard shots win points, but only on a high ball.',
    ],
    facts: {
      'Computer’s speed': (_s, d) =>
        ['Slow', 'Easy', 'Steady', 'Quick', 'Fast', 'Lightning'][DIFFICULTIES.indexOf(d)]!,
      'Points to win': () => RALLY.pingpong.to,
    },
  },
  badminton: {
    goal: 'Win the match against the computer.',
    controls: ['Run: arrow keys or W A S D, or run towards your finger.'],
    scoring: [
      'Every point 100 and more for a long rally. Every hit 5.',
      'Winning adds 300, and 40 for each point you are ahead.',
    ],
    win: 'First to seven with two points more (eleven at the latest).',
    tips: [
      'Go back to the middle after every shot.',
      'A short one after a deep one is hard to reach.',
    ],
    facts: {
      'Computer’s speed': (_s, d) =>
        ['Slow', 'Easy', 'Steady', 'Quick', 'Fast', 'Lightning'][DIFFICULTIES.indexOf(d)]!,
      'Points to win': () => RALLY.badminton.to,
    },
  },
  mahjong: {
    goal: 'Take away all the tiles, two of a kind at a time.',
    controls: [
      'Tap or click a tile, then its twin.',
      'Keyboard: arrows move, Space picks, H is a hint and X shuffles.',
    ],
    scoring: [
      'Pair 20, and 5 more for each quick pair in a row.',
      'Clearing the table adds 200, 2 for each second left and 30 for each unused hint and shuffle.',
    ],
    win: 'Clear the table before time runs out.',
    tips: [
      'Open the long rows and the high stacks first.',
      'When three of a kind are free, take the two that open the most.',
    ],
    facts: {
      'Different faces': (s) => new Set(s.faces).size,
      Hints: (s) => s.hints,
      Shuffles: (s) => s.mixes,
      Time: (s) => ticks(tilesTicks(s)),
    },
  },
  // ------------------------------------------------------------ racing
  cityrace: {
    goal: 'Finish two laps of the city in a winning place.',
    controls: [
      'Steer: ← → or A D. Brake: ↓ or S. Nitro: Space, ↑ or W.',
      'On a phone: hold the left or right half of the picture, or use the buttons under it.',
    ],
    scoring: [
      'Coin 10. Your final place adds the most: 80 for each rival behind you, and 200 more for winning.',
    ],
    win: 'Take the flag in the place your level asks for.',
    time: 'About two minutes.',
    tips: [
      'Brake before the bend, not in it.',
      'Keep the nitro for a straight with a rival just ahead.',
    ],
    facts: {
      'Place needed': (_s, d) => ['', '1st', 'Top 2', 'Top 3'][rcNeed(d)]!,
      'Computer drivers': () => RACES.cityrace.rivals,
    },
  },
  formula: {
    goal: 'Finish two laps of the fast circuit in a winning place.',
    controls: [
      'Steer: ← → or A D. Brake: ↓ or S. Nitro: Space, ↑ or W.',
      'On a phone: hold the left or right half of the picture, or use the buttons under it.',
    ],
    scoring: [
      'Coin 10. Your final place adds the most: 80 for each rival behind you, and 200 more for winning.',
    ],
    win: 'Take the flag in the place your level asks for.',
    time: 'About two minutes.',
    tips: [
      'Small touches: these cars turn far quicker than the road cars.',
      'One trip over the grass costs more than any corner taken slowly.',
    ],
    facts: {
      'Place needed': (_s, d) => ['', '1st', 'Top 2', 'Top 3'][rcNeed(d)]!,
      'Computer drivers': () => RACES.formula.rivals,
    },
  },
  highwayrush: {
    goal: 'Reach the end of the highway before the clock or your lives run out.',
    controls: [
      'Steer: ← → or A D. Brake: ↓ or S. Nitro: Space, ↑ or W.',
      'On a phone: hold the left or right half of the picture, or use the buttons under it.',
    ],
    scoring: ['Near miss 15, times the misses in a row. Coin 10.'],
    win: 'Reach the end of the road.',
    time: 'About two minutes.',
    tips: [
      'Look two cars ahead and pick your gap early.',
      'Near misses fill the nitro, so brave driving also makes you faster.',
    ],
    facts: {
      Lives: lives,
      'Time at the start': (_s, d) => ticks(RACE.highwayrush(d).ticks),
      'Extra time per checkpoint': (_s, d) => ticks(RACE.highwayrush(d).bonus),
    },
  },
  motorush: {
    goal: 'Ride through the traffic to the end of the road before time runs out.',
    controls: [
      'Steer: ← → or A D. Brake: ↓ or S. Nitro: Space, ↑ or W.',
      'On a phone: hold the left or right half of the picture, or use the buttons under it.',
    ],
    scoring: ['Near miss 15, times the misses in a row. Coin 10. Passing a rider scores too.'],
    win: 'Reach the end of the road.',
    time: 'About two minutes.',
    tips: [
      'The bike fits between two cars in neighbouring lanes.',
      'Use nitro only when the next gap is already clear.',
    ],
    facts: {
      Lives: lives,
      'Time at the start': (_s, d) => ticks(RACE.motorush(d).ticks),
      'Extra time per checkpoint': (_s, d) => ticks(RACE.motorush(d).bonus),
    },
  },
  driftpass: {
    goal: 'Bank enough drift points on the way down the pass.',
    controls: [
      'Steer: ← → or A D. Brake: ↓ or S. Nitro: Space, ↑ or W.',
      'Drift: hold ↓ or S while you steer in a bend.',
      'On a phone: hold the left or right half of the picture, or use the buttons under it.',
    ],
    scoring: [
      'A drift grows while you slide and is banked when you straighten up.',
      'Drifts linked one after the other are worth up to twice as much.',
    ],
    win: 'Reach the goal before the finish line.',
    time: 'About two minutes.',
    tips: [
      'Start the drift as the bend begins, and let go of the brake when it opens.',
      'Bank a big drift early instead of risking the edge.',
    ],
    facts: { 'Drift points needed': (_s, d) => n(rcDriftGoal(d)) },
  },
  dunerally: {
    goal: 'Cross the dunes and reach the flag in time.',
    controls: [
      'Steer: ← → or A D. Brake: ↓ or S. Nitro: Space, ↑ or W.',
      'On a phone: hold the left or right half of the picture, or use the buttons under it.',
    ],
    scoring: ['Coin 10, a clean landing 30. Passing a buggy scores too.'],
    win: 'Reach the flag with at least one life left.',
    time: 'About two minutes.',
    tips: [
      'A ramp carries you over the rocks behind it.',
      'The sand beside the track is slower, but safer than a rock.',
    ],
    facts: {
      Lives: lives,
      'Time at the start': (_s, d) => ticks(RACE.dunerally(d).ticks),
      'Extra time per checkpoint': (_s, d) => ticks(RACE.dunerally(d).bonus),
    },
  },
  timetrial: {
    goal: 'Drive two laps faster than the medal times.',
    controls: [
      'Steer: ← → or A D. Brake: ↓ or S. Nitro: Space, ↑ or W.',
      'On a phone: hold the left or right half of the picture, or use the buttons under it.',
    ],
    scoring: ['A medal, a clean run and every coin add points.'],
    win: 'Beat the time your level asks for: bronze on Beginner and Easy, silver on Medium and Hard, gold above that.',
    time: 'About two minutes.',
    tips: [
      'Use the first lap to learn where the cones are.',
      'Cut a bend from outside to inside and out again: it is the shortest fast line.',
    ],
    facts: {
      Gold: (_s, d) => ticks(RACE.timetrial(d).medals[0]),
      Bronze: (_s, d) => ticks(RACE.timetrial(d).medals[2]),
    },
  },
  // ------------------------------------------------------------ adventure & style
  coinquest: {
    goal: 'Run through three stages, collect coins and reach each gate in time.',
    controls: [
      'Move: ← → or A D. Jump: ↑, W or Space; hold for a higher jump.',
      'On a phone: the left, right and jump buttons under the picture.',
    ],
    scoring: [
      'Coin 10, gem 50, a Boing bounce 40 (times the bounces in a row, up to ×5), ? box 60.',
      'Each stage 300 plus 5 for every second left. Finishing adds 200 for each life left.',
    ],
    win: 'Reach the gate in all three stages before you run out of lives.',
    tips: [
      'Touch the half-way flag before you try anything risky: you restart there.',
      'Bounce from Boing to Boing without landing. The fifth bounce is worth five times the first.',
    ],
    facts: { Lives: lives, 'Time per stage': (_s, d) => ticks(cqCourse(7, d, 0).ticks) },
  },
  skyglider: {
    goal: 'Fly the glider through every cloud gate to the end of the course.',
    controls: ['Hold ↑, W, Space or the screen to climb. Let go to glide down.'],
    scoring: [
      'Star 10, big star 40, up to ×5 as you collect them in a row. Each gate 25.',
      'Reaching the end adds 500, plus 200 for each life left.',
    ],
    win: 'Clear every gate with at least one life left.',
    time: 'The course sets the pace: about two minutes.',
    tips: [
      'Short taps keep you steadier than one long hold.',
      'Aim for the gate first and the stars second: a lost life costs far more than a star.',
    ],
    facts: { Lives: lives, Gates: (_s, d) => sgCourse(7, d).gates.length },
  },
  festivecatch: {
    goal: 'Catch the good things falling from the sky and let the bad ones go.',
    controls: [
      'Slide the basket with ← → or A D. With a mouse or a finger, press and move: the basket follows.',
    ],
    scoring: [
      'Good thing 10, shining one 50, up to ×5 as you catch them in a row.',
      'A wave without a miss adds 100. In the bonus wave everything pays double and a miss costs nothing.',
      'Winning adds 300, plus 100 for each life left.',
    ],
    win: 'Catch the level’s share of the good things with a life left.',
    time: 'Three waves, each faster than the last, then a bonus wave.',
    tips: [
      'The next good thing is always within reach of the last: keep moving towards it.',
      'Missing one ends your streak but costs no life. A bad one does.',
      '🧲 pulls good things in, ⏳ slows the sky, ✖️2️⃣ doubles points and 🛡️ takes one bad hit for you.',
    ],
    facts: {
      Lives: lives,
      'Things falling': (_s, d) => fcItems(7, d).length,
      'Share to catch': (_s, d) => `${fcTarget(d)}%`,
    },
  },
  treasuredive: {
    goal: 'Collect enough treasure from the cave and swim back to the boat.',
    controls: ['Swim with the arrow keys or W A S D; on a phone, the direction pad.'],
    scoring: [
      'Treasure 60, plus 5 for every step of depth.',
      'Getting back adds 300, 150 for each life left and 100 for each extra treasure, plus time under two minutes.',
    ],
    win: 'Be back at the surface with the treasure the level asks for.',
    time: 'Your air is the clock. Bubble pots give half a tank and the surface fills it.',
    tips: [
      'Turn back when half your air is gone.',
      'Learn where the bubble pots are on the way down, and use them on the way up.',
    ],
    facts: {
      Lives: lives,
      Air: (s) => ticks(s.air),
      'Treasure needed': (_s, d) => tdCourse(7, d).need,
    },
  },
  hophome: {
    goal: 'Take three frogs across the road and the river to their doorways.',
    controls: ['Hop with the arrow keys or W A S D, the direction pad, or a swipe.'],
    scoring: [
      'New row 10, coin 30, getting home 150 plus 3 for every second left.',
      'All three home adds 200 for each life left.',
    ],
    win: 'Get all three frogs into empty doorways.',
    tips: [
      'Wait on the grass in the middle and plan the river before you hop.',
      'Ride a log sideways to line up with a doorway.',
    ],
    facts: { Lives: lives, 'Time per frog': (_s, d) => ticks(hhTime(d)) },
  },
  snipstudio: {
    goal: 'Give three clients the haircut in their picture.',
    controls: [
      'Drag with a mouse or finger to wash and cut.',
      'Tap a colour and a finishing touch when the cut is done.',
    ],
    scoring: [
      'Each client is marked out of 100: cut 70, colour 15, finish 15. The mark counts double, plus 2 for every second left.',
      'Passing the day adds 200.',
    ],
    win: 'Your average mark over three clients must reach the level’s pass mark.',
    tips: [
      'Go slowly near the dotted line. Cutting inside it takes marks off.',
      'Use big strokes far from the line first, then short ones along it.',
    ],
    facts: {
      'Pass mark': (_s, d) => snPass(d),
      'Time per client': (_s, d) => ticks(snClient(7, d, 0).ticks),
    },
  },
  stylematch: {
    goal: 'Remember a look and dress six guests to match.',
    controls: ['Tap a piece to put it on, then press Ready. Peek opens the card again.'],
    scoring: [
      'Each right piece 20. A perfect look adds 60 and 3 for every second left, less 20 for each peek.',
      'Dressing all six adds 200, plus 100 for each life left.',
    ],
    win: 'Dress six guests before you run out of lives. A look under two thirds right costs one.',
    tips: [
      'Say the pieces to yourself from top to bottom while the card is open.',
      'One peek costs less than a lost life.',
    ],
    facts: {
      Lives: lives,
      'Pieces to match': (_s, d) => stRound(7, d, 0).parts.length,
      'Time per guest': (_s, d) => ticks(stRound(7, d, 0).ticks),
    },
  },
  salonrush: {
    goal: 'Give every guest the treatments they ask for before their patience runs out.',
    controls: [
      'Tap a tool, then a chair. On a keyboard, press the tool’s number, then the chair’s.',
    ],
    scoring: [
      'Right tool 10. A happy guest 40, plus 10 for each happy guest in a row (up to 50) and up to 40 for patience left.',
      'Finishing the day adds 200, plus 100 for each life left.',
    ],
    win: 'Serve everyone on the list with a life left.',
    time: 'Each guest has their own patience, shown over the chair.',
    tips: [
      'Look at every chair before you pick a tool: one tool often helps two guests.',
      'Help the guest with the least patience first.',
    ],
    facts: {
      Lives: lives,
      Guests: (_s, d) => srDay(7, d).guests.length,
      Chairs: (s) => s.chairs.length,
    },
  },
  // ------------------------------------------------------------ 3D
  brickbreak: {
    goal: 'Clear the whole wall of bricks.',
    controls: ['Move: ← → or A D, or slide your finger.'],
    scoring: [
      'Brick 10, up to five times more for a long run without the paddle.',
      'Something caught 25. Clearing the wall adds 200, 100 for each life left and 2 for each second left.',
    ],
    win: 'Break every brick with a life left.',
    time: `At most ${BRICK.time / 60} minutes.`,
    tips: [
      'Hit the ball with the edge of the paddle to send it sideways.',
      'Open a hole at the side: a ball above the wall does the work for you.',
    ],
    facts: { 'Lives at the start': (s) => s.lives, Bricks: (s) => s.bricks.filter(Boolean).length },
  },
  bubbleshoot: {
    goal: 'Pop every bubble before they reach the line.',
    controls: ['Aim: slide your finger and let go, or ← →. Shoot: Space or ↑. Swap: S or ↓.'],
    scoring: [
      'Popped bubble 10, fallen bubble 20, up to ×5 for pops in a row.',
      'Clearing the board adds 300 and 2 for each second left.',
    ],
    win: 'Clear the board, with no more rows to come.',
    time: `At most ${BUBBLE.time / 60} minutes.`,
    tips: [
      'Aim for bubbles that hold others up: everything below falls.',
      'Use the walls to reach behind a colour.',
    ],
    facts: {
      'Shots until a new row': (s) => bubbleMisses(s.difficulty),
      'Extra rows': (s) => s.rows,
    },
  },
  mazechase: {
    goal: 'Collect every light in the maze.',
    controls: ['Go: the arrow keys or W A S D, or swipe.'],
    scoring: [
      'Light 10, big light 50.',
      'Scared wisps 100, 200, 300… for each one caught in a row.',
      'Clearing the maze adds 300, 100 for each life left and 2 for each second left.',
    ],
    win: 'Collect all the lights with a life left.',
    time: `At most ${MAZE.time / 60} minutes.`,
    tips: [
      'Keep the big lights for when the wisps are close.',
      'Turn early: a turn you ask for waits for the next corner.',
    ],
    facts: { 'Lives at the start': (s) => s.lives, Wisps: (s) => s.wisps.length },
  },
  spacedefend: {
    goal: 'Stop every wave, then the mothership.',
    controls: ['Move: ← → or A D, or slide your finger. You shoot by yourself.'],
    scoring: [
      'Drone 20, up to ×5 in a row. The mothership 500.',
      'Each wave 100. Winning adds 300 and 100 for each life left.',
    ],
    win: 'Beat the mothership with a life left.',
    time: 'As long as the waves last.',
    tips: ['Clear one side first: the drones turn later.', 'Look at the bolts, not at the drones.'],
    facts: { 'Lives at the start': (s) => s.lives, Waves: (s) => spaceWaves(s.difficulty) },
  },
  tapflyer: {
    goal: 'Fly through every gate to the end.',
    controls: ['Flap: tap the picture, Space, Enter or ↑.'],
    scoring: ['Gate 15 and star 20.', 'Reaching the end adds 200 and 100 for each life left.'],
    win: 'Reach the end of the course with a life left.',
    time: 'The course moves at its own pace.',
    tips: [
      'Many small flaps are safer than one late one.',
      'Look at the next gap as soon as you are through this one.',
    ],
    facts: {
      'Lives at the start': (s) => s.lives,
      Gates: (s) => flyCourse(s.seed, s.difficulty).gates.length,
    },
  },
  stacktower: {
    goal: 'Build the tower to the last floor.',
    controls: ['Drop: tap the picture, Space, Enter or ↓.'],
    scoring: [
      'Floor 10. A perfect one 30, up to ×5 in a row.',
      'Finishing adds 200, 100 for each life left and the width that is left.',
    ],
    win: 'Reach the last floor before the lives or the tower run out.',
    time: 'No clock. The block gets quicker with every floor.',
    tips: [
      'Watch the edge of the tower, not the block.',
      'Wait one more swing instead of a rushed drop.',
    ],
    facts: { 'Lives at the start': (s) => s.lives, Floors: (s) => stackGoal(s.difficulty) },
  },
  quicktap: {
    goal: 'Tap enough stars before the time is up.',
    controls: ['Tap a star. With keys: the arrows move the marker, Space or Enter taps.'],
    scoring: [
      'Star 15, gold star 40, less when you are slow, and up to ×5 in a row.',
      'Winning adds 200 and 50 for each life left.',
    ],
    win: 'Reach the hits you need, with a life left at the end.',
    time: `${TAP_GAME.secs} seconds.`,
    tips: [
      'Keep your eyes on the middle and see the rest from there.',
      'Better one star less than a trap.',
    ],
    facts: { 'Lives at the start': (s) => s.lives, 'Hits you need': (s) => tapNeed(s.difficulty) },
  },
  timing: {
    goal: 'Stop the hand in the green often enough.',
    controls: ['Stop: tap the picture, Space or Enter.'],
    scoring: [
      'Green 20, the yellow middle 40, up to ×5 in a row.',
      'Finishing adds 200 and 100 for each life left.',
    ],
    win: 'Make all the hits with a life left.',
    time: 'No clock, but the hand gets faster.',
    tips: ['Press a moment before the green.', 'Let it go round once more if you are not sure.'],
    facts: {
      'Lives at the start': (s) => s.lives,
      'Hits you need': (s) => timingGoal(s.difficulty),
    },
  },
  parking: {
    goal: 'Park the yellow car in the green bay, lot after lot.',
    controls: ['Drive: ↑ or W. Brake and reverse: ↓ or S. Steer: ← → or A D.'],
    scoring: [
      'Each lot 100, and 5 for each second left.',
      'Finishing adds 200 and 100 for each life left.',
    ],
    win: 'Park in every lot with a life left.',
    time: 'Every lot has its own clock.',
    tips: [
      'Swing out wide before you turn in.',
      'Go slowly: straightening up takes less time than a bump.',
    ],
    facts: {
      'Lives at the start': (s) => s.lives,
      Lots: (s) => parkLots(s.difficulty),
      'Seconds for each lot': (s) => parkSecs(s.difficulty),
    },
  },
  archery: {
    goal: 'Score enough rings with nine arrows.',
    controls: ['Aim: slide your finger and let go, or the arrow keys. Shoot: Space or Enter.'],
    scoring: ['Ring × 10, and 50 more for a 10.', 'Reaching the rings you need adds 200.'],
    win: 'Reach the rings you need with nine arrows.',
    time: `${ARCHERY.secs} seconds for each arrow.`,
    tips: [
      'Read the flag before every arrow: the wind changes.',
      'Wait until the sight comes back over the middle.',
    ],
    facts: { 'Rings you need': (s) => archeryNeed(s.difficulty) },
  },
  targetrange: {
    goal: 'Hit enough targets before the stall closes.',
    controls: [
      'Throw: tap a target. With keys: the arrows aim, Space or Enter throws, R fills the basket.',
    ],
    scoring: [
      'Target 20, gold 50, up to ×5 in a row.',
      'Winning adds 200 and 50 for each life left.',
    ],
    win: 'Reach the hits you need, with a life left at the end.',
    time: `${RANGE.secs} seconds.`,
    tips: ['Fill the basket when no target is near.', 'Wait for the target to come to you.'],
    facts: {
      'Lives at the start': (s) => s.lives,
      'Hits you need': (s) => rangeNeed(s.difficulty),
    },
  },
  junglevine: {
    goal: 'Get through the jungle to the temple.',
    controls: [
      'Tap the picture, or press Space, Enter or the up arrow: jump, and let go of a vine.',
    ],
    scoring: [
      'Fruit 10. Catching a vine 30, letting go 10.',
      'Reaching the temple adds 200 and 100 for each life left.',
    ],
    win: 'Reach the temple with a life left.',
    time: `${JUNGLE.hang} seconds. A vine holds you for eight.`,
    tips: [
      'Let go near the far end of the swing.',
      'A bird only touches you if you jump: keep running.',
    ],
    facts: { Lives: lives, 'Rivers to cross': (_s, d) => junglePath(7, d).land.length - 1 },
  },
  islandquest: {
    goal: 'Find every relic on the island and get back to the boat before dark.',
    controls: [
      'Walk with the arrow keys or W A S D, the buttons, or by tapping the side you want to go to.',
    ],
    scoring: [
      'Relic 100, shell 20.',
      'Getting back adds 200, 50 for each life left and 5 for each second of daylight.',
    ],
    win: 'Stand at the boat with every relic.',
    time: 'Daylight is the clock.',
    tips: [
      'If the compass goes up, you went the wrong way.',
      'With a ⚠ beside you, go back a step and walk round. There is always a way without a pit.',
    ],
    facts: {
      Lives: lives,
      Relics: (_s, d) => isleMap(7, d).relics.length,
      Daylight: (_s, d) => `${isleSecs(d)} s`,
    },
  },
  cardpeaks: {
    goal: 'Clear enough cards from the three peaks.',
    controls: [
      'Tap a card to play it, tap the pile to turn one. With keys: ← → choose, Space or Enter plays, ↓ turns a card.',
    ],
    scoring: [
      'Each card 10, up to ×5 in a long run. The top of a peak 50 more.',
      'Reaching the goal adds 150. Clearing everything adds 300 and 20 for each card left in the pile.',
    ],
    win: 'Clear the number of cards the level asks for. The round goes on until nothing fits.',
    time: `${PEAKS.secs / 60} minutes.`,
    tips: [
      'Look one card ahead: play the one that leaves another to follow.',
      'Wait a few seconds and the cards that fit light up.',
    ],
    facts: { 'Cards to clear': (_s, d) => peaksNeed(d) },
  },
  'brain-codebreaker': {
    goal: 'Find the hidden row of colours.',
    controls: ['Tap colours, or press their numbers. Enter checks, Backspace takes one back.'],
    scoring: [
      'Finding the code earns the level’s points, more for every row left and for being quick.',
    ],
    win: 'Find the code before the rows run out.',
    tips: [
      'Start with colours you can tell apart later, not at random.',
      'Every new row should still fit all the marks above it.',
    ],
    facts: {
      Places: (s) => s.code.length,
      Colours: (s) => s.colours,
      Rows: (s) => s.tries,
      'A colour more than once': (s) => (s.repeats ? 'Yes' : 'No'),
    },
  },
  'brain-river': {
    goal: 'Bring everyone to the far bank.',
    controls: ['Tap who goes, or press the numbers. Then Go across, or Enter.'],
    scoring: [
      'Getting everyone across earns the level’s points, more for fewer crossings and for being quick.',
      'Each slip takes off a tenth of the level’s points.',
    ],
    win: 'Everyone across within the crossings (or minutes) and slips you have.',
    tips: [
      'Taking somebody back again is often the trick.',
      'Before you go, look at who stays behind.',
    ],
    facts: { 'Detours allowed': (s) => s.p.limit - s.p.best, Slips: (s) => s.slips },
  },
  'brain-logicgrid': {
    goal: 'Work out who goes with what.',
    controls: ['Tap a square once for ✗, twice for ✓. Check, or Enter, looks at your answer.'],
    scoring: [
      'Solving it earns the level’s points, more for getting it right first time and for being quick.',
    ],
    win: 'Get every ✓ right before the checks run out.',
    tips: [
      'Start with the clues that rule something out for one person.',
      'Go through the clues again after every ✓.',
    ],
    facts: {
      People: (s) => s.names.length,
      'Things to work out': (s) => s.topics.length,
      Checks: (s) => s.tries,
    },
  },
  neonrush: {
    goal: 'Race through all seven zones without crashing.',
    controls: ['Steer: ← → or A D, or swipe. Jump: ↑, W or Space, or tap.'],
    scoring: [
      'Orb 10, high orb 25, up to ×5 with a combo, and twice that while ×2 is on.',
      'Each zone 250 (bonus zones 150). Finishing adds 1,000, plus 200 for each shield left.',
    ],
    win: 'Clear all seven zones. One crash without a shield ends the run.',
    time: 'The track sets the pace, and every zone is faster.',
    tips: [
      'Look two rows ahead, not at your car.',
      'Keep a shield for the last zones instead of risking it for orbs.',
    ],
    facts: { 'Shields at the start': (s) => s.shield },
  },
  colorclash: {
    goal: 'Pick the right object in 20 rounds of colours, shapes and patterns.',
    controls: ['Tap or click an object, or press its number key.'],
    scoring: ['Right answer 100 plus speed, up to double with ten right in a row.'],
    win: 'Get through all 20 rounds with a life left.',
    tips: [
      'Read the question first: it changes every round.',
      'Every colour has its own symbol. Use it when two colours look close.',
    ],
    facts: { Lives: lives, 'Time per round (level 1)': (s) => secs(s.rounds[0].limit) },
  },
  mindmatrix: {
    goal: 'Solve memory and shape challenges before the timer runs out.',
    controls: ['Tap or click tiles and shapes. Drag to turn the view when counting cubes.'],
    scoring: ['Harder and faster answers score more, and a streak raises every answer.'],
    win: 'Get through all 16 challenges with a life left.',
    tips: [
      'For sequences, say a word for each tile in time with the lights.',
      'For counting, count column by column. Hidden cubes sit under the ones you see.',
    ],
    facts: { Lives: lives, 'First challenge time': (s) => secs(s.ch[0].limit) },
  },
  // ------------------------------------------------------------ puzzles
  jigdi: {
    goal: 'Put the picture back together.',
    controls: ['Drag a piece onto the board. Tap a turned piece to rotate it.'],
    scoring: [
      'A base for the level, less a second each, 60 for a hint and 4 for a wrong drop.',
      'Unfinished pictures earn 10 for each piece placed.',
    ],
    win: 'Place every piece.',
    time: 'No limit, except in the Timed way to play.',
    tips: ['Corners and edges first.', 'Then work on one colour or object at a time.'],
    facts: {
      Pieces: (s) => s.cols * s.rows,
      'Turned pieces': (s) => (s.rotating ? 'Yes' : 'No'),
      Hints: (s) => (s.hintLeft >= 99 ? 'No limit' : s.hintLeft),
      'Picture to look at': (s) => (s.preview ? 'Yes' : 'No'),
    },
  },
  nonogram: {
    goal: 'Use the number clues to find the hidden picture.',
    controls: [
      'Tap to fill. Right-click, long-press or press X to mark a square empty (F to fill).',
    ],
    scoring: [`A base for the level, less 60 for each mistake. ${CLOCK_SCORE}`],
    win: 'Fill exactly the right squares before you run out of mistakes.',
    time: NO_CLOCK,
    tips: [
      'Start with the biggest numbers: they overlap themselves.',
      'Mark the empty squares too. They solve the crossing lines.',
    ],
    facts: {
      Grid: board,
      'Mistakes allowed': (s) => (s.maxMistakes >= 99 ? 'No limit' : s.maxMistakes - 1),
      'Wrong fills shown': (s) => (s.assist ? 'At once' : 'Only when you check'),
    },
  },
  blockfit: {
    goal: 'Fit shapes on the board and clear full rows and columns.',
    controls: ['Tap a shape (or press 1, 2 or 3), then tap where its top-left square goes.'],
    scoring: [
      'A point for each square placed.',
      'Clearing lines scores much more for several at once, and clearing on turn after turn adds a combo bonus.',
    ],
    win: 'Reach the level’s goal before no shape fits.',
    time: 'No time limit.',
    tips: ['Keep room for a 3 × 3 block.', 'Set up two lines and clear them with one shape.'],
    facts: {
      Board: square,
      Goal: (s) => n(s.target),
      'Falling stones': (s) => (s.stoneEvery ? `Every ${s.stoneEvery} shapes` : 'None'),
    },
  },
  maze: {
    goal: 'Find the way out of the maze.',
    controls: [ARROWS],
    scoring: [
      'A base for the level, less 2 for each second and 3 for each step beyond the shortest way.',
    ],
    win: 'Reach the door, with every key if there are keys.',
    tips: ['Keep a hand on one wall when you are lost.', 'Fetch the keys on the way, not after.'],
    facts: {
      Maze: board,
      Keys: (s) => s.keys.length || 'None',
      'You can see': (s) =>
        s.fog
          ? s.fog === 1
            ? 'One square around you'
            : `${s.fog} squares around you`
          : 'The whole maze',
      Time: (s) => limit(s.limitMs),
    },
  },
  wordconnect: {
    goal: 'Find every hidden word using the letters on the wheel.',
    controls: ['Tap the letters in order and press Enter, or type the word.'],
    scoring: [
      'A base for the level plus 25 for each bonus word, less 40 for a hint and 5 for a wrong word. Every second takes a point off.',
      'If time runs out: 20 for each word found and 10 for each bonus word.',
    ],
    win: 'Find all the words on the board.',
    tips: [
      'Look for word endings: S, ED, ER.',
      'Find the short words first. They fill in letters.',
    ],
    facts: {
      Letters: (s) => s.letters.length,
      Words: (s) => s.targets.length,
      Hints: (s) => s.hintLeft || 'None',
      Time: (s) => limit(s.limitMs),
    },
  },
  sudoku: {
    goal: 'Fill the grid so every row, column and box holds 1 to 9 once.',
    controls: ['Tap a square, then a number. Or move with the arrow keys and type the number.'],
    scoring: [`A base for the level, less 50 for each mistake. ${CLOCK_SCORE}`],
    win: 'Fill the grid before you run out of mistakes.',
    time: NO_CLOCK,
    tips: [
      'Look for a row, column or box with only one or two gaps.',
      'Pick one number and check every box for it.',
    ],
    facts: {
      'Empty squares': (s) => s.puzzle.filter((v: number) => !v).length,
      'Mistakes that end it': (s) => s.maxMistakes,
    },
  },
  mines: {
    goal: 'Open every safe square without hitting a mine.',
    controls: ['Tap to open. Long-press, right-click or switch to flag mode to plant a flag.'],
    scoring: [`A base for the level. ${CLOCK_SCORE}`],
    win: 'Open every square that has no mine.',
    time: NO_CLOCK,
    tips: [
      'When a number touches as many closed squares as its value, they are all mines.',
      'Start from the edges of the open area and work along it.',
    ],
    facts: { Board: board, Mines: (s) => s.n },
  },
  merge: {
    goal: 'Join equal tiles until you make the target tile.',
    controls: [ARROWS],
    scoring: ['Each join scores the value of the new tile.'],
    win: 'Make the target tile. You can play on for a higher score.',
    time: 'No time limit.',
    tips: ['Keep your biggest tile in a corner.', 'Use two directions most of the time.'],
    facts: { Board: square, Target: (s) => n(s.target) },
  },
  memory: {
    goal: 'Find all the matching pairs.',
    controls: ['Tap two cards to turn them over.'],
    scoring: [
      `On your own: a base for the level, less 10 for each turn. ${CLOCK_SCORE}`,
      'With others: one point for each pair.',
    ],
    win: 'On your own, find every pair. With others, hold the most pairs at the end.',
    time: NO_CLOCK,
    tips: [
      'Turn a new card first. If you know its pair, take it.',
      'Go through the board in order so places are easier to remember.',
    ],
    facts: { 'Cards (on your own)': (s) => s.cards.length },
  },
  wordsearch: {
    goal: 'Find every listed word in the letter grid.',
    controls: ['Tap the first letter of a word, then its last letter.'],
    scoring: [`A base for the level. ${CLOCK_SCORE}`],
    win: 'Find all the words.',
    time: NO_CLOCK,
    tips: ['Search for rare letters: Q, Z, X, J.', 'Check the diagonals on the harder levels.'],
    facts: { Grid: square, Words: (s) => s.words.length },
  },
  lights: {
    goal: 'Switch every light off.',
    controls: ['Tap a light. It and its neighbours flip.'],
    scoring: [`A base for the level, less 25 for each tap over the par. ${CLOCK_SCORE}`],
    win: 'All lights off.',
    time: NO_CLOCK,
    tips: [
      'Work down from the top: use each row to switch off the row above.',
      'Tapping the same light twice does nothing, and order doesn’t matter.',
    ],
    facts: { Board: square, Par: (s) => `${s.par} taps` },
  },
  crossword: {
    goal: 'Answer every clue.',
    controls: ['Pick a clue, type the answer and press Enter.'],
    scoring: [
      `A base for the level, less 30 for a wrong answer and 150 for an answer you reveal. ${CLOCK_SCORE}`,
    ],
    win: 'Solve every clue.',
    time: NO_CLOCK,
    tips: ['Start with the clues you are sure of.', 'Crossing letters often settle a doubt.'],
    facts: { Clues: (s) => s.entries.length },
  },
  slide: {
    goal: 'Put the numbers in order with the gap last.',
    controls: ['Tap a tile next to the gap, or use the arrow keys or W A S D.'],
    scoring: [`A base for the level, less 2 for each move. ${CLOCK_SCORE}`],
    win: 'Every number in order.',
    time: NO_CLOCK,
    tips: ['Finish the top row, then the left column, then repeat on the smaller square.'],
    facts: { Board: square },
  },
  flood: {
    goal: 'Turn the whole board into one colour.',
    controls: ['Tap a colour, or press its number key.'],
    scoring: [
      'A full board 200, plus 60 for each move left.',
      'Otherwise a point for each percent you covered.',
    ],
    win: 'Cover the board before the moves run out.',
    time: 'No time limit, only a move limit.',
    tips: ['Head for the middle first.', 'Pick the colour that opens the most new edges.'],
    facts: { Board: square, Colours: (s) => s.colors },
  },
  // ------------------------------------------------------------ quick games
  sequence: {
    goal: 'Repeat a growing row of colours.',
    controls: ['Watch, press “I’m ready”, then tap the pads.'],
    scoring: ['50 for each colour in the longest row you repeat.'],
    win: 'Repeat a row of 8 or more.',
    time: 'No time limit. One wrong pad ends the game.',
    tips: ['Group the colours in threes.', 'Say them out loud or hum a note for each.'],
    facts: { Pads: (s) => s.pads, 'Each colour shows for': (s) => `${s.showMs / 1000} s` },
  },
  oddone: {
    goal: 'Find the picture that is a little different.',
    controls: [TAP],
    scoring: ['10 times the grid size for each find. A wrong tap costs 10.'],
    win: 'Find 12 or more.',
    time: `${secs(ODD_MS)} for the whole game.`,
    tips: ['Don’t read each picture. Relax your eyes and let the odd one stand out.'],
    facts: { 'First grid': (s) => `${s.size} × ${s.size}` },
  },
  glowworm: {
    goal: 'Eat orbs and grow without hitting anything.',
    controls: [ARROWS],
    scoring: [
      'Orb 10, plus 5 for every five squares of length.',
      'On Impossible an orb that fades costs 5.',
    ],
    win: 'Eat 15 orbs or more.',
    time: 'No time limit.',
    tips: ['Leave yourself a way out before you turn.', 'Follow the walls when you are long.'],
    facts: {
      'A step every': (s) => `${s.stepMs / 1000} s`,
      Edges: (s) => (s.wrap ? 'Wrap round' : 'Walls'),
      'New stone': (s) => (s.stonesEvery ? `Every ${s.stonesEvery} orbs` : 'None'),
    },
  },
  poprush: {
    goal: 'Pop balloons and stars, and leave the bombs alone.',
    controls: [TAP],
    scoring: [
      'Balloon 10, ice 20, star 30, up to ×4 with a combo.',
      'Bomb −25 and a life. Empty square −2.',
    ],
    win: 'Pop 25 or more with a life left.',
    time: `${secs(POP_MS)} for the whole game.`,
    tips: ['Protect the combo: a missed balloon ends it.', 'Look before you tap a new square.'],
    facts: { Board: square, Lives: lives },
  },
  gemswap: {
    goal: 'Make lines of three or more to reach the target.',
    controls: ['Tap a gem, then the one next to it.'],
    scoring: [
      '10 a gem, 40 more for each gem beyond three in a line, and more again in a chain reaction.',
      'A broken stone 50. Each move left at the end 60.',
    ],
    win: 'Reach the target and break every stone before the moves run out.',
    time: 'No time limit, only a move limit.',
    tips: ['Swap low on the board: more falls, so more chains.', 'Break the stones early.'],
    facts: {
      Moves: (s) => s.moves,
      Target: (s) => n(s.target),
      Colours: (s) => s.colors,
      Stones: (s) => s.stones || 'None',
    },
  },
  puckclash: {
    goal: 'Put the puck in the other goal more often than your opponent.',
    controls: [
      'Mouse or finger: the mallet follows it. Keyboard: arrow keys or W A S D.',
      'You always play from the bottom of the table.',
    ],
    scoring: ['Every goal counts 1.'],
    win: 'First to 7 goals, or more goals after 2 minutes. Level: the next goal within 30 seconds wins.',
    time: 'Two minutes, and up to 30 seconds more when it is level.',
    tips: [
      'Stay between the puck and your goal; go back there after every shot.',
      'Shots off the side wall are harder to read.',
      'Keep the puck longer than 7 seconds and it is thrown out of your half.',
    ],
  },
  roboring: {
    goal: 'Take all the power from the other robot, twice.',
    controls: [
      'Move: ← → or A D. Jump: ↑ or W. Block: hold ↓, S or L. Punch: J or Space. Bolt: K.',
      'On a phone: the buttons under the ring.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win two rounds. When the time is up, the robot with more power left wins the round.',
    time: '45 seconds a round, at most three rounds.',
    tips: [
      'Three punches in a row knock the other robot down.',
      'Block a bolt or jump over it; both cost less than being hit.',
      'Watch your energy: without it neither bolts nor blocks work.',
    ],
  },
  tagtitans: {
    goal: 'Knock out both fighters of the other side.',
    controls: [
      'Move: ← → or A D. Jump: ↑ or W. Punch: J or Space. Power move: K. Block: hold L or ↓. Change fighter: I or E.',
      'On a phone: the buttons under the ring.',
    ],
    scoring: ['Every fighter you knock out counts 1.'],
    win: 'First to knock out both. At the bell the side with more knock-outs wins, then the one with more power left.',
    time: 'A minute and 50 seconds, one round.',
    tips: [
      'Change fighter while you still have power: the one outside gets some of it back.',
      'Volt is best against somebody who misses, Boulder against somebody who blocks.',
      'The third punch in a row throws the other one up.',
    ],
  },
  bladeduel: {
    goal: 'Take all five hearts of the other fighter.',
    controls: [
      'Move: ← → or A D. High cut: J or Space. Low cut: K. Parry: L or ↓. Dash: ↑, W or I.',
      'On a phone: the buttons under the bridge.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win three rounds. When the time is up, more hearts win the round.',
    time: '30 seconds a round, at most five rounds.',
    tips: [
      'High beats low, low beats the parry, the parry beats high.',
      'A cut on a stunned fighter takes two hearts.',
      'Cuts, parries and dashes use breath, the green bar. Step back to get it again.',
    ],
  },
  wizardclash: {
    goal: 'Take all the power from the other wizard, twice.',
    controls: [
      'Fly: the arrow keys or W A S D. Fire: J or Space. Ice: K. Lightning: I. Shield: hold L.',
      'On a phone: the stick on the left and four buttons.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win two rounds. When the time is up, the wizard with more power left wins the round.',
    time: '45 seconds a round, at most three rounds.',
    tips: [
      'Raise the shield at the last moment and the spell flies back.',
      'Ice first, then lightning: a slow wizard doesn’t get out of the circle.',
      'Keep some mana for the shield.',
    ],
  },
  tankarena: {
    goal: 'Hit the other tank five times, twice.',
    controls: [
      'Drive: the arrow keys or W A S D. Fire: J or Space. Mine: K. Boost: L.',
      'On a phone: the stick on the left and three buttons.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win two rounds. When the time is up, the tank with fewer hits wins the round.',
    time: '45 seconds a round, at most three rounds, each on another ground.',
    tips: [
      'A shell bounces off a wall twice: shoot round the corner.',
      'A mine takes two hearts. Leave it where they must drive.',
      'Your own shell can hit you once it has bounced.',
    ],
  },
  skyjoust: {
    goal: 'Meet the other rider from above.',
    controls: [
      'Steer: ← → or A D. Flap: Space, ↑ or W. Dive: ↓, S or L. Fire: J or K.',
      'On a phone: the buttons under the sky.',
    ],
    scoring: ['Every joust won counts 1.'],
    win: 'First to five jousts, or more jousts after 90 seconds. Level: the next joust wins.',
    time: '90 seconds, and a little more when it is level.',
    tips: [
      'Short, quick flaps keep you just above the other lance.',
      'The sky goes round: fly out on the left and you are back on the right.',
      'Fire makes them fall. Then come down on them.',
    ],
  },
  fortfight: {
    goal: 'Hit the crown of the other fort four times, twice.',
    controls: [
      'Aim: ← → or A D. Throw: hold Space or J and let go. Three stones: K. Shield: L or ↓.',
      'On a phone: the buttons under the field.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win two rounds. When the time is up, the fort with more of its crown left wins the round.',
    time: '50 seconds a round, at most three rounds.',
    tips: [
      'Your first stone shows you the wind. Correct the second.',
      'Break the wall under the crown: it comes down and is easier to hit.',
      'Raise the shield when three stones are on the way.',
    ],
  },
  monstermash: {
    goal: 'Take all the power from the other giant, twice.',
    controls: [
      'Walk: ← → or A D. Claw: J or Space. House: K, once to lift, again to throw. Stomp: ↑. Block: hold L or ↓. Beam: I or E.',
      'On a phone: the buttons under the town.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win two rounds. When the time is up, the giant with more power left wins the round.',
    time: '48 seconds a round, at most three rounds.',
    tips: [
      'A thrown house hits from far away. A stomp stops somebody who is lifting one.',
      'Being hit fills your rage as well: a beam can turn the round.',
      'The beam can be blocked. Fire it when they are busy.',
    ],
  },
  dodgestorm: {
    goal: 'Hit the other player three times, twice.',
    controls: [
      'Run: the arrow keys or W A S D. Throw: hold Space or J and let go. Catch: K. Dash: L.',
      'On a phone: the stick on the left and three buttons.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win two rounds. When the time is up, more hearts win the round.',
    time: '45 seconds a round, at most three rounds.',
    tips: [
      'Move while you let go: the ball goes the way you run.',
      'A catch costs the thrower a heart, and the ball is yours.',
      'There are three balls. Holding two on your side means the other one can only wait.',
    ],
  },
  tugtitans: {
    goal: 'Drag the ribbon over your own flag, twice.',
    controls: [
      'Pull: Space or J, when the two marks meet in the green. Dig in: hold L or ↓. Great heave: K.',
      'On a phone: three buttons under the picture.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win two rounds. When the time is up, the side the ribbon hangs on takes the round.',
    time: '40 seconds a round, at most three rounds. The beat gets quicker.',
    tips: [
      'Perfect pulls in a row pull harder each time.',
      'Heave while the other one slips, never while they are dug in.',
      'Is their power full? Dig in between two beats.',
    ],
  },
  orbitduel: {
    goal: 'Hit the other ship four times, twice.',
    controls: [
      'Fly: the arrow keys or W A S D. Fire: hold Space or J. Seeker: K. Shield: L.',
      'On a phone: the stick on the left and three buttons.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win two rounds. When the time is up, more hearts win the round.',
    time: '50 seconds a round, at most three rounds.',
    tips: [
      'You keep flying without the motor. Push sideways to stay up, not away from the planet.',
      'Shots bend: aim past the planet to hit somebody behind it.',
      'The shield sends shots back. Wait for the seeker, then raise it.',
    ],
  },
  paintwars: {
    goal: 'Have more floor in your colour when the time is up.',
    controls: [
      'Run: the arrow keys or W A S D. Spray: hold Space or J. Paint bomb: K, when the bar is full.',
      'On a phone: the stick on the left and two buttons.',
    ],
    scoring: ['The score is how much of the floor is yours, in percent.'],
    win: 'More floor after one minute.',
    time: 'One minute.',
    tips: [
      'Paint over the other colour: that counts twice, you gain and they lose.',
      'Spray fills up faster while you stand on your own colour.',
      'Keep the bomb for the last ten seconds, or for when they are close.',
    ],
  },
  headfootball: {
    goal: 'Score more goals than the other big head.',
    controls: [
      'Run: ← → or A D. Jump: ↑ or W. Kick: Space or J. Power shot: K, then kick.',
      'On a phone: two arrows and three buttons.',
    ],
    scoring: ['Every goal counts 1.'],
    win: 'First to five goals, or more goals after 90 seconds. Level: the next goal wins.',
    time: '90 seconds, and 30 more when it is level.',
    tips: [
      'Stay behind the ball. When it is past you, run back and kick: the heel gets it too.',
      'Jump at a high ball: a header while you rise goes far.',
      'You have three seconds for the kick after K.',
    ],
  },
  towerguard: {
    goal: 'Keep your castle standing longer than the other one.',
    controls: [
      'Choose a place: the arrow keys or W A S D. Arrows: Space or J. Cannon: K. Frost: L. Raid: I.',
      'On a phone: the stick on the left and four buttons with their price.',
    ],
    scoring: ['The score is the hearts of each castle.'],
    win: 'The other castle has no hearts left, or fewer than yours when the time is up. With the same hearts, more raids win.',
    time: 'Two and a half minutes. Every wave is stronger.',
    tips: [
      'The two places in the middle reach the road twice.',
      'A cannon hits everybody close together: slow them down with frost first.',
      'An early raid pays for itself in the long run.',
    ],
  },
  armylanes: {
    goal: 'Bring down the other castle, or hurt it more than yours is hurt.',
    controls: [
      'Road: ↑ ↓ or W S. Spear: Space or J. Archer: K. Rider: L. Giant: I.',
      'On a phone: two arrows and four buttons with their price.',
    ],
    scoring: ['The score is how much of each castle still stands.'],
    win: 'The other castle falls, or stands worse when the time is up.',
    time: '100 seconds.',
    tips: [
      'Wait for their soldier, then send the one that beats it.',
      'Put archers behind a giant.',
      'An empty road is the shortest way to the castle.',
    ],
  },
  kingdomcards: {
    goal: 'Take all hearts of the other ruler, twice.',
    controls: [
      'Keys 1 to 4 play that card. J K L I work too.',
      'On a phone: the four buttons under your cards.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win two rounds. When the time is up, more hearts win the round.',
    time: '55 seconds a round, at most three rounds.',
    tips: [
      'The other one’s cards lie open too: look before you play a dragon.',
      'Fire goes through a wall, and a potion puts it out.',
      'Keep two crystals for an answer.',
    ],
  },
  hexempire: {
    goal: 'Take the other castle, or own more land.',
    controls: [
      'Look round: the arrow keys or W A S D. Lead soldiers: hold Space or J and move. Half of them: hold K. Call the neighbours: L.',
      'On a phone: the stick on the left and three buttons.',
    ],
    scoring: ['The score is the number of fields you own.'],
    win: 'Take the castle, or have more fields after 100 seconds. With the same land, more soldiers win.',
    time: '100 seconds.',
    tips: [
      'Take villages early, they raise soldiers as fast as the castle.',
      'Call brings together everybody next to you.',
      'Leave somebody at home: a castle with one soldier falls at once.',
    ],
  },
  kitchenrush: {
    goal: 'Serve what the guests ordered, and fill the three stars together.',
    controls: [
      'Walk: the arrow keys or W A S D. Use: Space or J. Dash: K. Bin: L.',
      'On a phone: the stick on the left and three buttons.',
    ],
    scoring: [
      'Salad and burger bring 5 coins, garden burger and tomato burger 8.',
      '15, 30 and 48 coins of both together make one, two and three stars.',
    ],
    win: 'The stars are for both. Who served for more coins is the chef of the day and wins.',
    time: '100 seconds.',
    tips: [
      'Put the meat on first, it takes longest.',
      'Boards and stoves are for both: share them, or you both wait.',
      'Is something burnt? Take it off and throw it in the bin.',
    ],
  },
  escaperooms: {
    goal: 'Get out of the last room first.',
    controls: [
      'Walk: the arrow keys or W A S D. Search, pull, press, open: Space or J. Hint: K.',
      'On a phone: the stick on the left and two buttons.',
    ],
    scoring: ['Every room you leave counts 1.'],
    win: 'First out of the sixth room, or further on when the time is up.',
    time: 'Two and a half minutes.',
    tips: [
      'Hot means right beside it. Two warm answers often leave only one place.',
      'The covered sign is the one that is nowhere else on the picture.',
      'A mistake costs a second and starts the row again.',
    ],
  },
  shadowheist: {
    goal: 'Bring more to your van than the other thief.',
    controls: [
      'Sneak: the arrow keys or W A S D. Whistle: Space or J. Smoke: K. Dash: L.',
      'On a phone: the stick on the left and three buttons.',
    ],
    scoring: ['A gem counts 1, a vase 2, the crown 3, once it is in your van.'],
    win: 'More points after 95 seconds.',
    time: '95 seconds.',
    tips: [
      'A full bag makes you slow. Go home twice rather than once too late.',
      'Guards don’t see through walls or smoke.',
      'Nobody is caught in the ring round their own van: whistle from there.',
    ],
  },
  beatstage: {
    goal: 'Hit more notes on the beat than the other dancer.',
    controls: [
      'The keys 1 to 4, or D F J K, or the arrow keys: one for each lane.',
      'On a phone: four coloured buttons.',
    ],
    scoring: [
      'Perfect 2, good 1. From ten in a row it counts double, from twenty three times, from thirty four times.',
    ],
    win: 'More points at the end of the song.',
    time: '66 seconds.',
    tips: [
      'Listen: the notes fall on the drum.',
      'Don’t press when there is no note, it ends your run.',
      'Fog covers only the top. Look at the line.',
    ],
  },
  gridrivals: {
    goal: 'Be the first over the line after three laps.',
    controls: [
      'Steer: ← → or A D. Boost: Space, J or ↑. Brake: ↓ or S. The car drives by itself.',
      'On a phone: the buttons under the track.',
    ],
    scoring: ['The place at the finish counts: with four cars 3, 2, 1 and 0 points.'],
    win: 'Finish first. When the time is up, the car that got furthest wins.',
    time: 'Two and a half minutes at most. After the first car the others have 15 seconds.',
    tips: [
      'A boost costs 34 energy. Use it on a straight, not in a corner.',
      'Close behind another car you are faster: that is the slipstream.',
      'An orb is back five seconds after somebody took it.',
    ],
  },
  lastbot: {
    goal: 'Stay on the platform longer than everybody else.',
    controls: [
      'Glide: the arrow keys or W A S D. Dash: Space or J.',
      'On a phone: the stick on the left and the Dash button.',
    ],
    scoring: ['Every round won counts 1.'],
    win: 'Win two rounds. After five rounds the most rounds win.',
    time: 'After 44 seconds nothing is left of the platform.',
    tips: [
      'Get between the middle and the others, then push outwards.',
      'A dash that misses carries you a long way: not towards the edge.',
      'Let others fight at the edge and stay near the middle.',
    ],
  },
  penalty: {
    goal: 'Win the shootout: score more than you let in.',
    controls: ['Tap a part of the goal (or keys 1 to 6), then tap to stop the meter or to dive.'],
    scoring: ['Goal 100, or 120 with perfect power. Save 80. Winning adds 200.'],
    win: 'Score more goals than the computer.',
    time: 'Each kick has a short moment to react.',
    tips: [
      'Change sides: from Hard up the keeper learns your favourite.',
      'Top corners need perfect power.',
    ],
    facts: {
      'Meter swing': (s) => `${s.period / 1000} s`,
      'Time to dive': (s) => `${s.kickMs / 1000} s`,
    },
  },
  superover: {
    goal: 'Chase the target in six balls.',
    controls: [
      'Press Face, then pick a shot as the ball arrives. Space or Enter also faces the ball.',
    ],
    scoring: [
      '20 a run, 10 more for perfect timing.',
      'Winning adds 150, plus 40 for each ball left.',
    ],
    win: 'Reach the target in six balls. Losing two wickets ends the over.',
    time: 'Six balls. Each comes when you press Face.',
    tips: [
      'Read the length first, then the line.',
      'You don’t need a six every ball. Count what is left.',
    ],
    facts: { Target: (s) => `${s.target} runs` },
  },
  dragrace: {
    goal: 'Beat the other car to the line.',
    controls: ['One button (or Space or Enter): go, then shift. Nitro has its own button.'],
    scoring: ['The faster you finish, the more you score. Winning adds 200.'],
    win: 'Cross the line before your rival.',
    time: 'One race, start to finish.',
    tips: ['Watch the needle, not the car.', 'Use nitro in a gear you shift well.'],
    facts: { 'Rival’s time': (s) => `${s.rival.toFixed(1)} s` },
  },
  quiz: {
    goal: 'Answer as many questions right as you can.',
    controls: [NUMBERS],
    scoring: [
      'Classic: right 100, plus up to 50 for speed on levels with a clock.',
      `Rapid fire: right +10, wrong −5, for ${secs(RAPID_MS)}.`,
      'Survival: 100 plus speed, times your streak (up to ×4).',
      'In a group: right 100 plus up to 50 for speed, and 20 more for the first right answer.',
    ],
    win: 'Classic: 7 of 10 right. Rapid fire: 10 right. Survival: 10 right. In a group, the highest score.',
    tips: [
      'In Survival, keep the 50/50 for a question late in a streak.',
      'In Rapid fire, skip fast: a wrong guess costs half a right one.',
    ],
    facts: {
      'Time per question (Classic)': (s) => (s.limit ? `${s.limit} s` : 'No limit'),
      'One wrong answer ends it': (s) => (s.suddenDeath ? 'Yes' : 'No'),
    },
  },
  quickmath: {
    goal: 'Solve as many sums as you can in a minute.',
    controls: [NUMBERS],
    scoring: ['Right +10, wrong −5.'],
    win: '15 right or more.',
    time: `${secs(MATH_MS)} for the whole game.`,
    tips: ['Check the last digit first: it rules out most answers.'],
    facts: { 'First sum': (s) => s.q },
  },
  vocab: {
    goal: 'Pick the meaning of ten words.',
    controls: [TAP],
    scoring: ['100 for each right meaning.'],
    win: '7 right or more.',
    time: 'No time limit.',
    tips: ['Look for a part of the word you know.'],
  },
  reaction: {
    goal: 'Tap as soon as the light turns green.',
    controls: ['Tap anywhere, or press Space or Enter.'],
    scoring: ['1,000 less your average in milliseconds, and less 50 for each false start.'],
    win: 'Average under 350 ms over five rounds.',
    time: 'Five rounds.',
    tips: ['Rest your finger on the screen or key.', 'Don’t guess. A false start costs 50.'],
  },
  numberguess: {
    goal: 'Find the secret number.',
    controls: ['Type a number and press Enter.'],
    scoring: ['100 for each try left, counting the one you used.'],
    win: 'Guess it before the tries run out.',
    time: 'No time limit.',
    tips: ['Always guess the middle of what is left.'],
    facts: { 'Numbers from 1 to': (s) => n(s.max), Tries: (s) => s.maxTries },
  },
  scramble: {
    goal: 'Unscramble the letters into words.',
    controls: ['Type the word and press Enter. Hint shows the next letter, Skip moves on.'],
    scoring: ['100 a word, less 30 for each hint (never under 20).'],
    win: '7 words or more.',
    time: 'No time limit.',
    tips: ['Look for pairs that go together: TH, CH, ST, ER.'],
    facts: { 'Letters in the first word': (s) => s.words[0].length },
  },
  blockdrop: {
    goal: 'Stack the falling blocks into full rows.',
    controls: [
      '← → move, ↑ or R turn, ↓ move down, Space drop. On a phone, the buttons under the board.',
    ],
    scoring: ['1, 2, 3 or 4 rows at once: 100, 300, 500 or 800, times the speed level.'],
    win: 'Clear 20 rows.',
    time: 'No time limit, but it speeds up every 10 rows.',
    tips: ['Keep the stack flat.', 'Leave one column open for the long piece.'],
    facts: { 'Starting speed': (s) => s.startLevel },
  },
  solitaire: {
    goal: 'Move all 52 cards home, ace to king in each suit.',
    controls: ['Tap a card, then where it goes. Tap Draw for new cards.'],
    scoring: [
      'Card home 10, card turned over 5, card from the draw pile 5. Taking a card back from home −15.',
      'Finishing adds 700 less your seconds.',
    ],
    win: 'All 52 cards home.',
    time: NO_CLOCK,
    tips: ['Turn over the face-down cards first.', 'Don’t empty a column without a king for it.'],
    facts: {
      'Cards per draw': (s) => s.draw,
      'Times through the pile': (s) => (s.redeals === null ? 'No limit' : s.redeals + 1),
    },
  },
  // ------------------------------------------------------------ against others
  chess: {
    goal: 'Trap the other king.',
    controls: [
      'Tap a piece to see its moves, then tap a square, or drag the piece there.',
      'With a keyboard: arrow keys to move, Enter to pick up and put down.',
      'In 3D, drag beside the pieces to turn the board. Scroll or pinch to come closer.',
    ],
    scoring: [
      'A win is what counts. SampCoins depend on the level.',
      'Each undo or hint takes a tenth off a win against the computer. The top level has neither.',
    ],
    win: 'Checkmate, or the other side running out of time. Stalemate, repetition and too few pieces are draws.',
    time: 'None, or a clock from 1 to 30 minutes each.',
    tips: [
      'Bring out knights and bishops early and castle.',
      'Before each move, ask what it leaves open.',
    ],
  },
  chesspuzzles: {
    goal: 'Find the move that forces checkmate, five times.',
    controls: ['Tap a piece, then a square, or drag it. The other side answers by itself.'],
    scoring: [
      '100 for each move of the mate, plus up to 40 more per move for answering quickly.',
      'A hint or a wrong move halves that puzzle.',
    ],
    win: 'Solve four of the five (three on Beginner and Easy) with a life left.',
    tips: [
      'Look at every check first, then at every capture.',
      'In longer mates the first move is often a quiet one that takes away the last way out.',
    ],
    facts: {
      Lives: (s) => s.lives,
      'Longest mate': (_s, d) => `${Math.max(...CHESS_PUZZLE_MIX[d])} moves`,
    },
  },
  checkers: {
    goal: 'Take all the other pieces, or leave them without a move.',
    controls: ['Tap a piece, then the square it goes to.'],
    scoring: ['A win is what counts. SampCoins depend on the level.'],
    win: 'The player who can’t move loses. 40 moves without a capture is a draw.',
    tips: [
      'Keep your back row as long as you can.',
      'Jumps are compulsory: use that to pull pieces away.',
    ],
  },
  tictactoe: {
    goal: 'Get three in a row.',
    controls: ['Tap an empty square.'],
    scoring: ['A win is what counts. SampCoins depend on the level.'],
    win: 'Three in a row. A full board is a draw.',
    tips: ['Take the centre, then the corners.', 'Make two threats at once.'],
  },
  fourinrow: {
    goal: 'Get four discs in a line.',
    controls: ['Tap a column to drop a disc.'],
    scoring: ['A win is what counts. SampCoins depend on the level.'],
    win: 'Four in a line, in any direction. A full board is a draw.',
    tips: ['Play the middle columns.', 'Before you drop, check what the square above gives away.'],
  },
  flip: {
    goal: 'Have the most discs when nobody can move.',
    controls: ['Tap a marked square.'],
    scoring: ['One point for each of your discs at the end.'],
    win: 'Most discs. The same number is a draw.',
    tips: ['Corners can never flip.', 'Early on, fewer discs often means more moves.'],
  },
  seedsow: {
    goal: 'Collect the most seeds in your store.',
    controls: ['Tap one of your six pits.'],
    scoring: ['One point for each seed in your store.'],
    win: 'Most seeds. The same number is a draw.',
    tips: [
      'Look for a pit that ends in your store: you go again.',
      'Empty pits near you set up captures.',
    ],
  },
  ludo: {
    goal: 'Bring all four tokens home first.',
    controls: [
      'Tap Roll, then the token to move.',
      'On the web you can turn the camera, or switch to a flat board.',
    ],
    scoring: ['Your place counts, not points.'],
    win: 'First with all four tokens home.',
    tips: ['Bring tokens out early.', 'Stop on a ☆ square when a rival is close behind.'],
  },
  dominoes: {
    goal: 'Empty your hand first.',
    controls: ['Tap a tile. If it fits both ends, pick the end.'],
    scoring: ['Playing your last tile scores the pips left in the other hands.'],
    win: 'Play your last tile, or hold the fewest pips when nobody can play.',
    tips: ['Play heavy tiles and doubles early.', 'Remember what the others had to draw on.'],
  },
  wordguess: {
    goal: 'Uncover the hidden word, letter by letter.',
    controls: ['Tap a letter, or type the whole word to solve it.'],
    scoring: [
      'One point for each place a letter appears.',
      'Solving gives 5, plus one for each letter still hidden.',
    ],
    win: `Most points when the word is found. ${WORD_MAX_MISSES} misses between you ends the game.`,
    tips: ['Start with E, A, R, I and O.', 'Solve early: hidden letters are worth points.'],
  },
  rps: {
    goal: `Win ${RPS_TARGET} rounds.`,
    controls: ['Tap rock, paper or scissors.'],
    scoring: ['One point for each round.'],
    win: `First to ${RPS_TARGET}, or the leader after 15 rounds.`,
    tips: ['Don’t repeat yourself. From Medium up the computer looks for habits.'],
  },
  fleet: {
    goal: 'Sink all five ships.',
    controls: ['Tap Shuffle until you like your fleet, then Ready. Tap a square to fire.'],
    scoring: ['Sinking the fleet is what counts.'],
    win: 'Sink every ship before yours are gone.',
    tips: ['Fire in a chessboard pattern.', 'After a hit, try the four squares around it.'],
  },
  dots: {
    goal: 'Close more boxes than anyone else.',
    controls: ['Tap a line between two dots.'],
    scoring: ['One point for each box. Closing one gives you another turn.'],
    win: 'Most boxes when all are taken.',
    tips: ['Don’t draw the third side of a box.', 'Give away the shortest chain when you must.'],
  },
  wordchain: {
    goal: 'Keep the chain going longer than the others.',
    controls: ['Type a word and press Enter.'],
    scoring: [
      `One point for each word you add. They only decide the game if the chain gets to ${CHAIN_MAX_WORDS} words.`,
    ],
    win: 'Last player with a life left. You start with three.',
    time: `${secs(CHAIN_TURN_MS)} a turn.`,
    tips: ['End your word on a hard letter: X, Y, K.'],
  },
  sketch: {
    goal: 'Draw a word so the others can guess it, and guess theirs.',
    controls: ['Draw with a mouse or finger. Type guesses in the box.'],
    scoring: [
      'A right guess 50, plus up to 100 for speed. The drawer gets 25 for each right guess.',
    ],
    win: 'Highest score when everyone has drawn.',
    time: `${secs(SKETCH_CHOOSE_MS)} to choose a word, ${secs(SKETCH_DRAW_MS)} to draw.`,
    tips: ['Draw the big shape first.', 'Guess often. Wrong guesses cost nothing.'],
  },
  scramblebattle: {
    goal: 'Unscramble the word before the others.',
    controls: ['Type the word and press Enter.'],
    scoring: ['First right answer 150, others 100.'],
    win: 'Highest score after 8 words.',
    time: `${secs(SCRAMBLE_ROUND_MS)} a word.`,
    tips: ['Try common endings first: ING, ER, ED.'],
  },
  truths: {
    goal: 'Hide your lie, and spot everyone else’s.',
    controls: ['Write three sentences and mark the lie. Tap to vote.'],
    scoring: ['Spot a lie 100. Fool someone 50.'],
    win: 'Highest score when everyone’s turn is over.',
    time: `${secs(TRUTHS_WRITE_MS)} to write, ${secs(TRUTHS_VOTE_MS)} for each vote.`,
    tips: ['Make the truths odd and the lie ordinary.'],
  },
  guesswho: {
    goal: 'Work out who wrote each answer.',
    controls: ['Type your answer, then tap a name for each one.'],
    scoring: ['Right guess 100. Each wrong guess about you gives you 30.'],
    win: 'Highest score at the end.',
    time: `${secs(WHO_WRITE_MS)} to write, ${secs(WHO_VOTE_MS)} for each guess.`,
    tips: ['Write something true that people wouldn’t expect of you.'],
  },
  thisorthat: {
    goal: 'Pick what most people pick.',
    controls: [TAP],
    scoring: ['With the majority 100. An even split 50 for everyone.'],
    win: 'Highest score at the end.',
    time: `${secs(TOT_VOTE_MS)} for each choice.`,
    tips: ['Think about the room, not about yourself.'],
  },
  teamsudoku: {
    goal: 'Solve one Sudoku together.',
    controls: ['Tap a square, then a number. Everyone sees it at once.'],
    scoring: ['10 for each square you fill right.'],
    win: `Fill the grid together. ${TEAM_SUDOKU_MISTAKES} mistakes between you ends it.`,
    tips: ['Split the boxes between you.', 'Say which number you are working on in the chat.'],
  },
};

/** How each computer plays, following DIFFICULTIES (docs/games-ai.md; tested in games-ai.test.ts). */
const COMPUTER: Partial<Record<RoomKind, string[]>> = {
  wordchain: ['Knows short words, often stuck', 'Knows short words, sometimes stuck', 'Knows most words', 'Quick, and picks a harder letter for you', 'Rarely stuck, leaves you hard letters', 'Never stuck, always leaves you the hardest letter'],
  scramblebattle: ['About 27 seconds a word', 'About 21 seconds a word', 'About 15 seconds a word', 'About 10 seconds a word', 'About 6 seconds a word', 'About 4 seconds a word'],
  teamsudoku: ['Fills a square every 8 seconds', 'Fills a square every 10 seconds', 'Fills a square every 13 seconds', 'Fills a square every 17 seconds', 'Fills a square every 22 seconds', 'Fills a square every 30 seconds'],
  tictactoe: ['Mostly random', 'Sees some wins and blocks', 'Always wins or blocks when it can', 'Nearly perfect', 'Perfect', 'Perfect, and sets traps'],
  connect4: ['Looks 1 move ahead', 'Looks 2 moves ahead', 'Looks 4 moves ahead', 'Looks 6 moves ahead', 'Looks up to 9 moves ahead', 'Looks up to 12 moves ahead'],
  chess: ['Looks 1 move ahead, often careless', 'Looks 2 moves ahead, with slips', 'Looks 3 moves ahead', 'Looks 5 moves ahead', 'Looks up to 8 moves ahead', 'Looks as far as time allows, often 10 moves'],
  checkers: ['Looks 1 move ahead', 'Looks 2 moves ahead', 'Looks 4 moves ahead', 'Looks 6 moves ahead', 'Looks up to 8 moves ahead', 'Looks up to 10 moves ahead'],
  flip: ['Looks 1 move ahead, often careless', 'Looks 1 move ahead', 'Looks 2 moves ahead', 'Looks 3 moves ahead', 'Looks 5 moves ahead and solves the end', 'Looks 6 moves ahead and solves the end'],
  seedsow: ['Looks 1 move ahead', 'Looks 2 moves ahead', 'Looks 4 moves ahead', 'Looks 6 moves ahead', 'Looks up to 9 moves ahead', 'Looks up to 12 moves ahead'],
  dots: ['Mostly random', 'Misses some boxes', 'Takes boxes and avoids gifts', 'Also solves the end', 'Solves the end earlier', 'Solves the end earliest'],
  memory: ['Remembers about a third of the cards', 'Remembers under half', 'Remembers most cards', 'Forgets few cards', 'Forgets almost nothing', 'Never forgets a card it has seen'],
  wordguess: ['Guesses common letters loosely', 'Guesses common letters', 'Guesses from words that fit', 'Usually picks the best letter', 'Picks the best letter', 'Picks the best letter and solves at once'],
  fleet: ['Fires at random', 'Sometimes follows a hit', 'Follows every hit', 'Follows the line of a ship', 'Aims where ships are most likely', 'Aims where ships are most likely'],
  ludo: ['Moves at random', 'Grabs captures', 'Moves the best runner', 'Keeps tokens out of reach', 'Thinks about your next roll', 'Also plans its bonus rolls'],
  dominoes: ['Plays at random', 'Plays heavy tiles', 'Keeps its options open', 'Blocks your numbers', 'Blocks your numbers', 'Blocks hardest near the end'],
  rps: ['Random', 'Random', 'Counters your favourite', 'Learns what you play next', 'Uses the habit that has worked', 'Uses the habit that has worked'],
}; // prettier-ignore

/** The Brain Arena shares three engines, so scoring and winning come from the engine. */
function brainEntry(g: HubGame): Entry {
  const rules = soloRules(g.solo ?? g.id);
  const s = rules?.create(7, 'medium') as Record<string, any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
  const base = {
    goal: g.blurb,
    controls: ['Tap or click an answer. Where there is a box, type the answer and press Enter.'],
    tips: ['Get it right first, then get fast: accuracy is worth more than speed.'],
  };
  if (s?.cfg) {
    const cfg = s.cfg as {
      totalMs?: number;
      suddenDeath?: boolean;
      penalty: boolean;
      winShare: number;
    };
    const total = (d: Difficulty) => (rules!.create(7, d) as { items: unknown[] }).items.length;
    return {
      ...base,
      scoring: [
        'Each right answer earns the level’s points, up to half as much again for speed and up to 30% more for a streak.',
        ...(cfg.penalty ? ['A wrong pick takes off a quarter of those points.'] : []),
      ],
      win: cfg.suddenDeath
        ? 'Get it right first time.'
        : cfg.totalMs
          ? 'At least 8 right, and twice as many right as wrong.'
          : `Get ${Math.round(cfg.winShare * 100)}% right.`,
      facts: {
        ...(cfg.totalMs ? {} : { Questions: (_s, d) => total(d) }),
        'Points for a right answer': (x) => x.cfg.points,
        [cfg.totalMs ? 'Time for the game' : 'Time per question']: (x) =>
          limit(x.cfg.totalMs || x.items[0]?.limitMs || x.cfg.limitMs),
      },
    };
  }
  if (g.id === 'brain-typing' || g.id === 'brain-orgtyping')
    return {
      ...base,
      controls: ['Type on your keyboard. Backspace fixes a mistake.'],
      scoring: ['Ten points for each word per minute, after mistakes.'],
      win: 'Reach the level’s speed and accuracy.',
      time: 'You choose the length. The clock starts with your first key.',
      facts: {
        'Words per minute': (_s, d) => TYPING_TARGETS[d].wpm,
        Accuracy: (_s, d) => `${TYPING_TARGETS[d].accuracy}%`,
      },
      tips: [
        'Look at the next word, not at your fingers.',
        'Slow down a little: mistakes cost speed.',
      ],
    };
  if (s && 'perQMs' in s) {
    const sprint = s.roundMs !== null;
    return {
      ...base,
      scoring: [
        'A right answer is 100, plus 20 for each level up, and up to half as much again for speed.',
      ],
      win: sprint
        ? 'Reach the level’s number of right answers with 80% accuracy.'
        : 'Get 70% right. On Impossible one wrong answer ends the round.',
      facts: sprint
        ? {
            'Time for the round': (x) => limit(x.roundMs),
            'Right answers to win': (_x, d) => mathSprintTarget(d),
          }
        : { Questions: (x) => x.qs.length, 'Time per question': (x) => limit(x.perQMs) },
    };
  }
  if (s && 'clues' in s) {
    const sprint = s.endT !== null;
    return {
      ...base,
      controls: ['Tap or click an answer or the map. From Expert up, some answers are typed.'],
      scoring: [
        'A right answer is 100, up to 40 more for speed and 40 for a streak, all times the level. Extra clues cost 12 each.',
        'From Hard up, a wrong answer takes points off.',
      ],
      win: sprint
        ? 'Reach the level’s number of flags before the clock runs out.'
        : 'Get 60% right with a life left.',
      facts: sprint
        ? {
            'Time for the game': (x) => limit(x.endT),
            'Flags to win': (_x, d) => SPRINT_TARGET(d),
          }
        : {
            Questions: (x) => x.qs.length,
            Lives: (x) => x.lives ?? 'No limit',
            'Time per question': (_x, d) => limit(GEO_LEVELS[d].limitMs),
            'Points multiplied by': (_x, d) => GEO_LEVELS[d].mult,
          },
    };
  }
  // Company quiz: the questions, and so the numbers, are the workspace’s own.
  return {
    ...base,
    scoring: ['Each right answer earns points, with more for speed.'],
    win: 'Get 70% right.',
    time: 'Set by the pack your workspace made.',
  };
}

function multiplayerOf(g: HubGame): string[] {
  const modes = g.modes.filter((m) => m === 'two' || m === 'group' || m === 'teams');
  if (!modes.length || !g.room) return ['A game for one. Compare scores on the leaderboard.'];
  const { min, max } = g.players;
  const out = [
    min === max || max === 2
      ? 'Two players.'
      : `${min} to ${max} players in one game${modes.includes('teams') ? ', alone or in teams' : ''}.`,
  ];
  const same = RACE_KINDS.includes(g.room);
  if (same)
    out.push(
      `Everyone plays the same ${g.room === 'race' ? 'puzzle' : 'course'} at the same time on their own screen, one try each. The best checked score wins. The match stays open for ${secs(g.room === 'arena' ? ARENA_MS : g.room === 'race' ? RACE_MS : BATTLE_MS)}.`,
    );
  if (matchableGame(g))
    out.push(
      'Find an Opponent looks for somebody who wants to play now, also when you don’t know each other. They see your player name, avatar and results, nothing else.',
    );
  out.push(
    'The same top score is a draw. Leaving before the end counts as a loss.',
    `A player who is gone for ${secs(AWAY_MS)} shows as away.${same ? '' : ` A game nobody plays for ${ROOM_IDLE_MS / 86_400_000} days closes without a result.`} A waiting room closes after ${LOBBY_TTL_MS / 3_600_000} hours.`,
  );
  if (guestGameOk(g))
    out.push(
      'The host can invite friends without an account by a private link. Guests’ scores are not kept.',
    );
  if (roomComputersOk(g)) out.push('The host can fill empty seats with computers.');
  return out;
}

/** The rules the computer's score is read from: the game's first way to play. */
const markRules = (g: HubGame) =>
  g.variants && !g.id.startsWith('brain-') ? `${g.solo}/${g.variants[0]!.id}` : g.solo!;

function computerOf(g: HubGame): string[] {
  if (isLiveGame(g.id))
    return [
      'Play with the computer on six levels, from Beginner to Impossible.',
      'That game runs on your own device and doesn’t count for SampCoins or rankings. Matches against people do.',
    ];
  if (!g.modes.includes('computer'))
    return [
      g.modes.some((m) => m === 'two' || m === 'group' || m === 'teams')
        ? 'No computer player: practise on your own, or play with people.'
        : 'You play against the game itself, not against a computer player.',
    ].map((x) => (g.modes.includes('solo') ? x : 'No computer player: this one needs people.'));
  if (!computerMoves(g))
    return [
      'The computer has a score to beat on the same game you play. It goes up with every level.',
      computerScore(markRules(g), 'medium') === null
        ? 'In this game its mark is the goal of the game itself: reach it and you win.'
        : 'You see its score before you start. Beat it and you win.',
    ];
  if (g.room === 'teamsudoku')
    return [
      'The computer is your partner: it fills a right square every now and then, and you win together.',
      'You need to fill at least a fifth of the squares yourself for a win. The more you fill, up to half, the more points you get.',
      'On higher levels the Sudoku is harder and the partner helps less.',
    ];
  const most = maxComputers(g);
  return [
    most > 1 ? `Play against 1 to ${most} computers.` : 'Play against one computer.',
    'It follows the same rules as you and only uses what a player at the table can see.',
    'On Beginner and Easy it makes mistakes on purpose. On Expert and Impossible it always plays its best move.',
  ];
}

/** The guide for one game, or null for an unknown id. */
export function gameGuide(id: string): GameGuide | null {
  const g = anyGameById(id);
  if (!g) return null;
  const e = GUIDE[g.id] ?? (g.id.startsWith('brain-') ? brainEntry(g) : null);
  if (!e) return null;
  const rules = g.solo ? soloRules(g.solo) : null;
  const levels: GameGuide['levels'] = [];
  if (g.difficulty) {
    const fresh = rules ? DIFFICULTIES.map((d) => rules.create(7, d)) : null;
    for (const [label, read] of Object.entries(e.facts ?? {}))
      if (fresh || read.length > 1)
        levels.push({ label, values: DIFFICULTIES.map((d, i) => String(read(fresh?.[i], d))) });
    const bot = computerMoves(g) && g.room ? COMPUTER[g.room] : null;
    if (bot) levels.push({ label: 'The computer', values: bot });
    else if (g.modes.includes('computer') && g.solo) {
      const id = markRules(g);
      levels.push({
        label: 'The computer',
        values: DIFFICULTIES.map((d) => {
          const mark = computerScore(id, d);
          return mark === null ? 'The game’s goal' : `${mark} points`;
        }),
      });
    }
  }
  const perLevel = levels.filter((l) => /^(Time|First challenge)/.test(l.label));
  return {
    id: g.id,
    title: g.title,
    emoji: g.emoji,
    objective: e.goal,
    rules: g.howTo,
    controls: e.controls,
    scoring: e.scoring,
    winning: e.win,
    levels,
    time:
      e.time ??
      (perLevel.length
        ? 'Depends on the level: see the table.'
        : g.modes.includes('solo')
          ? 'No time limit.'
          : 'No time limit on a turn.'),
    multiplayer: multiplayerOf(g),
    computer: computerOf(g),
    tips: e.tips,
  };
}

/** Everything the guide covers, hub games first. */
export const guideGames = (): HubGame[] => [...listedHubGames(HUB_GAMES), ...BRAIN_GAMES];

/** Things that work the same in every game. */
export const GUIDE_BASICS: { title: string; lines: string[] }[] = [
  {
    title: 'Levels',
    lines: [
      `Six levels: ${DIFFICULTIES.map((d) => DIFFICULTY_LABELS[d]).join(', ')}. Higher levels earn more SampCoins.`,
    ],
  },
  {
    title: 'Pause and save',
    lines: [
      'Games on your own and against the computer save as you play. Carry on later on any device from Continue playing.',
      'Pausing stops the clock. Games with other people can’t be paused.',
    ],
  },
  {
    title: 'Fair results',
    lines: [
      'The server plays every finished game again from its moves. Only results that check out count.',
      'Win rate is games won out of games completed, draws included. Leaving a game on your own doesn’t change it. Leaving a match against people counts as a loss.',
    ],
  },
  {
    title: 'Sound and screen',
    lines: ['Every game can be muted, and on the web shown full screen.'],
  },
];
