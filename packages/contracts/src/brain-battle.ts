/**
 * Brain battles (docs/brain-arena.md → Brain battles): challenge colleagues or connections to
 * the same arena round. It is a Games hub room (kind `brainbattle`), so invites, the lobby,
 * room chat, match results and leaderboards all come from the hub.
 *
 * Everyone plays the same seed, level and way to play on their own device; each person's log is
 * replayed once on the server with the arena game's own rules (`brainRules`) and the best checked
 * score wins. A room never keeps a run's log, only the checked score. Same clock checks as the
 * 3D Arena: a run can't take longer than the time since it began, and can't be started over.
 */
import type { BrainGame } from './brain-arena.js';
import { brainGame, brainRules, BRAIN_GAMES } from './brain-registry.js';
import type { ArenaRun } from './games-3d.js';
import type { RoomRules } from './games-party.js';
import { GameMoveError, topSeats, type GameOutcome } from './games-rules.js';
import { raceAfterRun, raceDeadline, raceTick } from './games-race.js';
import { SCENE, type Scene } from './games-scene.js';
import { DIFFICULTIES, clone, isInt, tOf, type Difficulty } from './games-solo.js';

const fail = (msg: string): never => {
  throw new GameMoveError(msg);
};

/** How long a battle stays open once it starts. */
export const BATTLE_MS = 15 * 60_000;
/** Longest run log accepted (a 10-minute typing test is a few thousand keys). */
export const BATTLE_MAX_LOG = 12_000;
/** Time allowed around a run for loading, the countdown and sending it. */
export const BATTLE_SLACK_MS = 60_000;

/** The way to play a battle uses: the one asked for when valid, else the game's default. */
export function battleVariant(g: BrainGame, asked: unknown): string | null {
  if (!g.variantPattern && !g.variants?.length) return null;
  const v = typeof asked === 'string' ? asked : null;
  const ok = (x: string) =>
    g.variantPattern
      ? new RegExp(`^(?:${g.variantPattern})$`).test(x)
      : !!g.variants?.some((y) => y.id === x);
  if (v && ok(v)) return v;
  return g.defaultVariant ?? g.variants?.[0]?.id ?? null;
}

export const battleRulesId = (game: string, variant: string | null) =>
  variant ? `${game}/${variant}` : game;

export interface BrainBattleState {
  game: string;
  variant: string | null;
  rules: string;
  seed: number;
  difficulty: Difficulty;
  startedAt: number;
  ends: number;
  runs: (ArenaRun | null)[];
  live: number[];
  began: (number | null)[];
  out: number[];
  over: boolean;
  /** Made by Find an Opponent: the short clock of games-race.ts. */
  quick?: boolean;
}
/** What every device sees (the room's `board`). */
export type BrainBattleView = Pick<
  BrainBattleState,
  'game' | 'variant' | 'rules' | 'seed' | 'difficulty' | 'ends' | 'runs' | 'live' | 'began' | 'over'
>;

const scoresOf = (s: BrainBattleState) => s.runs.map((r) => r?.score ?? 0);
const waiting = (s: BrainBattleState) =>
  s.runs.map((_, k) => k).filter((k) => !s.runs[k] && !s.out.includes(k));

export const brainbattle: RoomRules<BrainBattleState> = {
  setup(seats, rand, opts) {
    const g = brainGame(String(opts?.settings?.game ?? '')) ?? BRAIN_GAMES[0]!;
    const now = opts?.now ?? Date.now();
    const d = String(opts?.settings?.difficulty ?? '');
    const variant = battleVariant(g, opts?.settings?.variant);
    return {
      game: g.id,
      variant,
      rules: battleRulesId(g.id, variant),
      seed: Math.floor(rand() * 2 ** 31),
      difficulty: (DIFFICULTIES as readonly string[]).includes(d) ? (d as Difficulty) : 'medium',
      startedAt: now,
      ends: now + BATTLE_MS,
      runs: Array(seats).fill(null),
      live: Array(seats).fill(0),
      began: Array(seats).fill(null),
      out: [],
      over: false,
      ...(opts?.settings?.quick ? { quick: true } : {}),
    };
  },
  toMove: (s) => (s.over ? [] : waiting(s)),
  play(
    s,
    seat,
    move: { begin?: boolean; forfeit?: boolean; live?: unknown; log?: unknown; at?: number },
  ) {
    if (s.over) fail('The battle is over');
    if (s.runs[seat]) fail('Your run is already in');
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
    if (!Array.isArray(move?.log) || move.log.length > BATTLE_MAX_LOG) fail('Send your run');
    const log = move.log as unknown[];
    const rules = brainRules(n.rules);
    if (!rules) fail('This game isn’t available');
    let st: unknown;
    try {
      st = rules!.create(n.seed, n.difficulty);
      for (const a of log) st = rules!.apply(st, a);
    } catch (e) {
      if (e instanceof GameMoveError) fail(`This run can’t be scored: ${e.message}`);
      throw e;
    }
    const status = rules!.status(st);
    if (!status.done) fail('Finish your run first');
    const lastT = log.reduce<number>((x, a) => Math.max(x, tOf(a)), 0);
    const from = n.began[seat] ?? n.startedAt;
    if (lastT > at - from + 10_000) fail('This run can’t be scored: the clock doesn’t add up');
    if (n.began[seat] !== null && at - from > lastT + BATTLE_SLACK_MS)
      fail('This run can’t be scored: it was started over');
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
    if (!waiting(n).length) n.over = true;
    return n;
  },
  view: (s): BrainBattleView => ({
    game: s.game,
    variant: s.variant,
    rules: s.rules,
    seed: s.seed,
    difficulty: s.difficulty,
    ends: s.ends,
    runs: s.runs,
    live: s.live,
    began: s.began,
    over: s.over,
  }),
  scores: scoresOf,
  outcome: (s): GameOutcome | null => {
    if (!s.over) return null;
    const scores = scoresOf(s);
    const w = topSeats(scores);
    return {
      winners: scores.every((x) => x === 0) ? [] : w,
      draw: w.length > 1,
      scores,
      reason: 'best checked score',
    };
  },
  describe: (s) => `${s.runs.filter(Boolean).length} of ${s.runs.length} runs in`,
  scene(v: Record<string, unknown>, seat, ctx): Scene {
    const runs = v.runs as (ArenaRun | null)[];
    const live = v.live as number[];
    const mine = runs[seat];
    return {
      status: v.over
        ? 'Battle over'
        : mine
          ? 'Your run is in. Waiting for the others'
          : 'Press “Play your run”: everyone gets the same round',
      statusTone: mine || v.over ? 'good' : 'info',
      deadline: v.over ? undefined : (v.ends as number),
      stats: runs.map((r, k) => ({
        label: `${r ? '✅ ' : '🧠 '}${ctx.names[k]}`,
        value: r ? `${r.score} · ${r.summary}` : `${live[k] ?? 0} live`,
        color: SCENE.seats[k % 8],
      })),
    };
  },
};
export const BRAIN_BATTLE_RULES = { brainbattle } satisfies Record<string, RoomRules>;
