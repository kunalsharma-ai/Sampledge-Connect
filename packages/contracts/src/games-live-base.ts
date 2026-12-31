/** What all live games share (docs/games-live.md). */

/** Steps a second. */
export const LIVE_HZ = 60;
export const LIVE_STEP_MS = 1000 / LIVE_HZ;
/** Pictures of the game a second, from the server. */
export const LIVE_SNAP_HZ = 20;
/** A device that has nothing new says so this often. */
export const LIVE_BEAT_MS = 100;
/** Nothing heard from a player for this long: the game stops and waits for them. */
export const LIVE_SILENT_MS = 2_500;
/** As long as it waits for one player in a whole match, all breaks together. */
export const LIVE_WAIT_MS = 20_000;
/** A match is over by then, whatever happens. */
export const LIVE_MAX_MS = 6 * 60_000;

/** The duels of games-duels.ts. */
export const DUEL_IDS = [
  'tagtitans',
  'bladeduel',
  'wizardclash',
  'tankarena',
  'skyjoust',
  'fortfight',
  'monstermash',
  'dodgestorm',
  'tugtitans',
  'orbitduel',
  'paintwars',
  'headfootball',
  'towerguard',
  'armylanes',
  'kingdomcards',
  'hexempire',
  'kitchenrush',
  'escaperooms',
  'shadowheist',
  'beatstage',
] as const;
export type DuelId = (typeof DUEL_IDS)[number];
export const isDuel = (id: string): id is DuelId => (DUEL_IDS as readonly string[]).includes(id);
export const LIVE_GAMES = ['puckclash', 'roboring', 'gridrivals', 'lastbot', ...DUEL_IDS] as const;
export type LiveGameId = (typeof LIVE_GAMES)[number];
/** With two the match stands still for a lost connection; with more the others play on. */
export const liveDuel = (id: LiveGameId) => id !== 'gridrivals' && id !== 'lastbot';
export const isLiveGame = (id: string): id is LiveGameId =>
  (LIVE_GAMES as readonly string[]).includes(id);

/** What a player does now. Puck Clash: where the mallet should go. Robo Ring: x -1…1 and buttons. */
export interface LiveInput {
  x: number;
  y: number;
  /** Buttons held down (LIVE_BTN added up). */
  b: number;
}
export const LIVE_BTN = { jump: 1, punch: 2, bolt: 4, guard: 8 } as const;
/** What a step gets for each seat: `hit` = buttons pressed since the step before. */
export interface LivePad extends LiveInput {
  hit: number;
}
export const NO_PAD: LivePad = { x: 0, y: 0, b: 0, hit: 0 };

/** A sound and some sparks, once: [number, what, x, y]. */
export type LiveFx = [number, 'hit' | 'wall' | 'goal' | 'punch' | 'block' | 'bolt' | 'break' | 'ko' | 'jump' | 'go' | 'boost' | 'orb' | 'lap' | 'finish' | 'dash' | 'fall' | 'swish' | 'slash' | 'parry' | 'smash' | 'tag' | 'fire' | 'ice' | 'zap' | 'burn' | 'boom' | 'shot' | 'crate' | 'flap' | 'throw' | 'land' | 'ward' | 'roar' | 'catch' | 'note', number, number]; // prettier-ignore

export interface LiveBase {
  /** Steps so far. */
  t: number;
  phase: 'ready' | 'play' | 'point' | 'over';
  /** Steps until the next phase (ready, point). */
  wait: number;
  /** Goals, rounds won, or laps (places at the end). */
  score: number[];
  /** Steps left on the clock. */
  left: number;
  fx: LiveFx[];
  fn: number;
  /** Set once it is over: the seat that won, or null when it is shared. */
  won: number | null;
}
export const sec = (n: number) => Math.round(n * LIVE_HZ);
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const fx = (s: LiveBase, what: LiveFx[1], x: number, y: number) => {
  s.fn += 1;
  s.fx.push([s.fn, what, Math.round(x), Math.round(y)]);
  if (s.fx.length > 6) s.fx.shift();
};
/** The same "chance" for the same step, for the computer player only. */
export const chance = (t: number, salt: number) => {
  const v = Math.sin(t * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
