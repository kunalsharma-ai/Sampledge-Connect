/**
 * Races (docs/multiplayer.md → Races): the games for one person, played against others. Everyone
 * gets the same puzzle (seed and level) on their own screen, plays it with the solo rules and
 * sends the move log once; the server replays it and the best checked score wins. The same idea
 * as the 3D Arena (games-3d.ts) and brain battles (brain-battle.ts), for every other solo game.
 *
 * A `quick` race is one made by Find an Opponent: nobody should sit and wait ten minutes there,
 * so somebody who never starts is out after a minute, and once a run is in the others get a
 * little longer and no more. The other two kinds of race follow the same clock (`quickEnds`…).
 */
import type { ArenaRun } from './games-3d.js';
import type { RoomRules } from './games-party.js';
import { GameMoveError, topSeats, type GameOutcome } from './games-rules.js';
import { SCENE, type Scene } from './games-scene.js';
import { DIFFICULTIES, clone, isInt, tOf, type Difficulty, type SoloRules } from './games-solo.js';

const fail = (msg: string): never => {
  throw new GameMoveError(msg);
};

// ---------------------------------------------------------------- the quick clock

/** A quick race: who hasn't started by now is out. */
export const QUICK_BEGIN_MS = 60_000;
/** A quick race: time the others still get once somebody's run is in. */
export const QUICK_AFTER_MS = 90_000;

export interface QuickRace {
  quick?: boolean;
  startedAt: number;
  ends: number;
  began: (number | null)[];
  runs: (ArenaRun | null)[];
  out: number[];
  over: boolean;
}
export const raceWaiting = (s: Pick<QuickRace, 'runs' | 'out'>) =>
  s.runs.map((_, k) => k).filter((k) => !s.runs[k] && !s.out.includes(k));
const idle = (s: QuickRace) => raceWaiting(s).filter((k) => s.began[k] === null);

export function raceDeadline(s: QuickRace): number | null {
  if (s.over) return null;
  return s.quick && idle(s).length ? Math.min(s.ends, s.startedAt + QUICK_BEGIN_MS) : s.ends;
}
/** Call after a run went in (mutates the copy a rule is working on). */
export function raceAfterRun(n: QuickRace, at: number) {
  if (!raceWaiting(n).length) n.over = true;
  else if (n.quick) n.ends = Math.min(n.ends, at + QUICK_AFTER_MS);
}
export function raceTick<S extends QuickRace>(s: S, now: number): S {
  const at = raceDeadline(s);
  if (at === null || now < at) return s;
  const n = clone(s);
  if (now < n.ends) {
    for (const k of idle(n)) n.runs[k] = { score: 0, won: false, summary: 'Didn’t start' };
    raceAfterRun(n, now);
  } else n.over = true;
  return n;
}
/** Best checked score; nobody wins when nobody scored. */
export function raceOutcome(s: Pick<QuickRace, 'over' | 'runs'>): GameOutcome | null {
  if (!s.over) return null;
  const scores = s.runs.map((r) => r?.score ?? 0);
  const w = topSeats(scores);
  return {
    winners: scores.every((x) => x === 0) ? [] : w,
    draw: w.length > 1,
    scores,
    reason: 'best checked score',
  };
}

// ---------------------------------------------------------------- the solo games as a race

export const RACE_MS = 15 * 60_000;
export const RACE_MAX_LOG = 12_000;
export const RACE_SLACK_MS = 60_000;

export interface SoloRaceState extends QuickRace {
  /** The game (HUB_GAMES id). */
  game: string;
  /** Its solo rules. */
  rules: string;
  seed: number;
  difficulty: Difficulty;
  live: number[];
}
export type SoloRaceView = Omit<SoloRaceState, 'out' | 'startedAt'>;

/** Finds a game's solo rules. Filled in by games-hub.ts, which knows the games (no import circle). */
type RaceBook = (game: string, variant: unknown) => { id: string; rules: SoloRules } | null;
let book: RaceBook = () => null;
export const setRaceBook = (f: RaceBook) => {
  book = f;
};
let byId: (rules: string) => SoloRules | null = () => null;
export const setRaceRules = (f: (rules: string) => SoloRules | null) => {
  byId = f;
};

export const race: RoomRules<SoloRaceState> = {
  setup(seats, rand, opts) {
    const now = opts?.now ?? Date.now();
    const game = String(opts?.settings?.game ?? '');
    const found = book(game, opts?.settings?.variant) ?? fail('This game isn’t available');
    const d = opts?.settings?.difficulty;
    return {
      game,
      rules: found.id,
      seed: Math.floor(rand() * 2 ** 31),
      difficulty: (DIFFICULTIES as readonly unknown[]).includes(d) ? (d as Difficulty) : 'medium',
      quick: !!opts?.settings?.quick,
      startedAt: now,
      ends: now + RACE_MS,
      runs: Array(seats).fill(null),
      live: Array(seats).fill(0),
      began: Array(seats).fill(null),
      out: [],
      over: false,
    };
  },
  toMove: (s) => (s.over ? [] : raceWaiting(s)),
  play(
    s,
    seat,
    move: { begin?: boolean; forfeit?: boolean; live?: unknown; log?: unknown; at?: number },
  ) {
    if (s.over) fail('The match is over');
    if (s.runs[seat]) fail('Your game is already in');
    const at = typeof move?.at === 'number' ? move.at : Date.now();
    const n = clone(s);
    if (move?.begin) {
      if (n.began[seat] === null) n.began[seat] = at;
      return n;
    }
    if (move?.forfeit) {
      n.runs[seat] = { score: 0, won: false, summary: 'Gave up' };
      raceAfterRun(n, at);
      return n;
    }
    if (move?.live !== undefined) {
      if (!isInt(move.live, 0, 100_000_000)) fail('Send a score');
      n.live[seat] = move.live as number;
      return n;
    }
    if (!Array.isArray(move?.log) || move.log.length > RACE_MAX_LOG) fail('Send your game');
    const log = move.log as unknown[];
    const rules = byId(n.rules) ?? fail('This game isn’t available');
    let st: unknown;
    let lastT = 0;
    try {
      st = rules.create(n.seed, n.difficulty);
      for (const a of log) {
        const t = tOf(a);
        if (t + 5 < lastT) fail('Out of order');
        lastT = Math.max(lastT, t);
        st = rules.apply(st, a);
      }
    } catch (e) {
      if (e instanceof GameMoveError) fail(`This game can’t be scored: ${e.message}`);
      throw e;
    }
    const status = rules.status(st);
    if (!status.done) fail('Finish your game first');
    // Not longer than the time since it began, and not started over to fish for a better score.
    const from = n.began[seat] ?? n.startedAt;
    if (lastT > at - from + 10_000) fail('This game can’t be scored: the clock doesn’t add up');
    if (n.began[seat] !== null && at - from > lastT + RACE_SLACK_MS)
      fail('This game can’t be scored: it was started over');
    n.runs[seat] = { score: status.score, won: status.won, summary: status.summary };
    n.live[seat] = status.score;
    raceAfterRun(n, at);
    return n;
  },
  deadline: raceDeadline,
  tick: raceTick,
  drop(s, seat) {
    const n = clone(s);
    n.out.push(seat);
    if (!raceWaiting(n).length) n.over = true;
    return n;
  },
  view: ({ out: _out, startedAt: _s, ...v }): SoloRaceView => v,
  scores: (s) => s.runs.map((r) => r?.score ?? 0),
  outcome: raceOutcome,
  describe: (s) => `${s.runs.filter(Boolean).length} of ${s.runs.length} finished`,
  scene(v: SoloRaceView, seat, ctx): Scene {
    const mine = v.runs[seat];
    return {
      status: v.over
        ? 'Match over'
        : mine
          ? 'Your score is in. Waiting for the others'
          : 'Same puzzle for everyone: the best score wins',
      statusTone: mine || v.over ? 'good' : 'info',
      deadline: v.over ? undefined : v.ends,
      stats: v.runs.map((r, k) => ({
        label: `${r ? '✅ ' : '🎮 '}${ctx.names[k]}`,
        value: r ? `${r.score} · ${r.summary}` : `${v.live[k] ?? 0} live`,
        color: SCENE.seats[k % 8],
      })),
    };
  },
};
export const RACE_RULES = { race } satisfies Record<string, RoomRules>;

/** Room games where everyone plays alone at the same time: no turns, one score each. */
export const RACE_KINDS: readonly string[] = ['race', 'arena', 'brainbattle'];
