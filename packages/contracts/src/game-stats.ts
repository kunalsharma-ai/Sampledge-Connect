/**
 * Game statistics (docs/games-hub.md → Statistics). One place for how a result is counted and
 * how every percentage is worked out, used by My stats, the company leaderboard, player cards,
 * missions and competitive records, on the server, the web and the phone.
 *
 * - Every number comes from the score rows the server writes after checking a finished game (one
 *   row per person per game, so a game can never count twice).
 * - A completed game is a win, a loss or a draw. A game left early is counted apart and never
 *   changes a percentage.
 * - Win rate = wins ÷ completed games × 100. No completed games = 0%.
 */

/** How one person's game ended. `left` = quit, removed or never finished: not a completed game. */
export const GAME_OUTCOMES = ['win', 'loss', 'draw', 'left'] as const;
export type GameOutcomeKind = (typeof GAME_OUTCOMES)[number];

/** `part` of `whole` as a percentage with one decimal; 0 when there is nothing to divide by. */
export function pctOf(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0;
  return Math.min(100, Math.round((part / whole) * 1000) / 10);
}
/** Win rate: wins ÷ (wins + losses + draws) × 100, one decimal. */
export const winRateOf = (wins: number, losses: number, draws: number): number =>
  pctOf(wins, wins + losses + draws);

/** "66.7%", "50%" (no needless .0). */
export const fmtPct = (v: number): string => `${Number.isInteger(v) ? v : v.toFixed(1)}%`;
/** "4:07", "1:02:09"; "–" when unknown. */
export function fmtPlayTime(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms <= 0) return '–';
  const s = Math.round(ms / 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return h
    ? `${h}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`
    : `${Math.floor(s / 60)}:${p(s % 60)}`;
}

/**
 * How a multiplayer game ended for one player.
 * - Tied at the top = a draw for the people who tied and a loss for everyone else.
 * - Leaving a match that went on without you is a loss (so quitting never protects a win rate).
 * - Being removed by the host, or a match that ran out unplayed, isn't a completed game.
 */
export function roomOutcomeFor(
  r: { winners: string[]; draw: boolean; leftBy?: string | null; unfinished?: boolean },
  userId: string,
  status?: 'joined' | 'left' | 'removed' | string,
): GameOutcomeKind {
  if (status === 'removed') return 'left';
  if (r.unfinished) return 'left';
  if (status === 'left' || r.leftBy === userId) return 'loss';
  const top = r.winners.includes(userId);
  if (r.draw) return top || !r.winners.length ? 'draw' : 'loss';
  return top ? 'win' : 'loss';
}

/** Ways to play without another person: never in a record against people. */
export const ALONE_MODES = ['solo', 'computer', 'daily'] as const;

/** How a score row counts, also for rows written before outcomes were stored. */
export function outcomeOf(row: {
  outcome?: GameOutcomeKind | null;
  won: boolean;
  draw: boolean;
  lost?: boolean;
}): GameOutcomeKind {
  if (row.outcome) return row.outcome;
  if (row.draw) return 'draw';
  if (row.won) return 'win';
  return row.lost === false ? 'left' : 'loss';
}

/** The numbers behind a player's record, for all games or one. */
export interface GameTally {
  /** Everything started and recorded, games left early included. */
  played: number;
  /** wins + losses + draws. */
  completed: number;
  wins: number;
  losses: number;
  draws: number;
  leftEarly: number;
  winRate: number;
  lossRate: number;
  drawRate: number;
  /** Wins in a row right now, and the longest run ever. A draw or a loss ends a run. */
  winStreak: number;
  bestWinStreak: number;
  bestScore: number;
  /** Average score of completed games. */
  avgScore: number;
  /** Average and fastest play time of completed solo and computer games (null = none timed). */
  avgTimeMs: number | null;
  /** Fastest win. */
  bestTimeMs: number | null;
  /** Average share of right answers (0-100), for games that have answers. */
  accuracy: number | null;
  /** Average reaction time (ms), for games that measure it. */
  reactionMs: number | null;
}

/** What the database adds up; the percentages are always worked out here. */
export interface GameTallyParts {
  wins: number;
  losses: number;
  draws: number;
  leftEarly: number;
  bestScore?: number | null;
  scoreSum?: number | null;
  avgTimeMs?: number | null;
  bestTimeMs?: number | null;
  /** 0..1 */
  accuracy?: number | null;
  reactionMs?: number | null;
  winStreak?: number | null;
  bestWinStreak?: number | null;
}
export function tallyOf(p: GameTallyParts): GameTally {
  const completed = p.wins + p.losses + p.draws;
  const wins = p.wins;
  return {
    played: completed + p.leftEarly,
    completed,
    wins,
    losses: p.losses,
    draws: p.draws,
    leftEarly: p.leftEarly,
    winRate: pctOf(wins, completed),
    lossRate: pctOf(p.losses, completed),
    drawRate: pctOf(p.draws, completed),
    winStreak: p.winStreak ?? 0,
    // A run can't be longer than the wins it is made of.
    bestWinStreak: Math.min(wins, p.bestWinStreak ?? 0),
    bestScore: Math.max(0, p.bestScore ?? 0),
    avgScore: completed ? Math.round(((p.scoreSum ?? 0) / completed) * 10) / 10 : 0,
    avgTimeMs: p.avgTimeMs ? Math.round(p.avgTimeMs) : null,
    bestTimeMs: p.bestTimeMs ? Math.round(p.bestTimeMs) : null,
    accuracy:
      p.accuracy === null || p.accuracy === undefined
        ? null
        : Math.round(Math.max(0, Math.min(1, p.accuracy)) * 1000) / 10,
    reactionMs: p.reactionMs ? Math.round(p.reactionMs) : null,
  };
}

/** Current and best win runs of a list of games, oldest first. */
export function winRuns(outcomes: readonly GameOutcomeKind[]): { current: number; best: number } {
  let current = 0;
  let best = 0;
  for (const o of outcomes) {
    current = o === 'win' ? current + 1 : 0;
    best = Math.max(best, current);
  }
  return { current, best };
}

/** Average reaction time a finished game measured (Reaction time, arena reaction games). */
export function gameReactionMs(state: unknown): number | null {
  const s = state as { times?: unknown; delays?: unknown } | null;
  if (!s || !Array.isArray(s.times) || !Array.isArray(s.delays) || !s.times.length) return null;
  const t = s.times.filter((x): x is number => typeof x === 'number' && x > 0);
  return t.length ? Math.round(t.reduce((a, b) => a + b, 0) / t.length) : null;
}

/** "Won", "Lost", "Draw", "Left early". */
export const OUTCOME_LABELS: Record<GameOutcomeKind, string> = {
  win: 'Won',
  loss: 'Lost',
  draw: 'Draw',
  left: 'Left early',
};

/** The rows every record card shows, in order; rows a game doesn't measure are left out. */
export function recordRows(t: GameTally): { label: string; value: string }[] {
  const n = (v: number) => v.toLocaleString('en-US');
  return [
    { label: 'Completed games', value: n(t.completed) },
    { label: 'Left early', value: n(t.leftEarly) },
    { label: 'Win streak now', value: n(t.winStreak) },
    { label: 'Best win streak', value: n(t.bestWinStreak) },
    { label: 'Highest score', value: n(t.bestScore) },
    { label: 'Average score', value: n(t.avgScore) },
    ...(t.avgTimeMs ? [{ label: 'Average time', value: fmtPlayTime(t.avgTimeMs) }] : []),
    ...(t.bestTimeMs ? [{ label: 'Fastest win', value: fmtPlayTime(t.bestTimeMs) }] : []),
    ...(t.accuracy !== null ? [{ label: 'Accuracy', value: fmtPct(t.accuracy) }] : []),
    ...(t.reactionMs ? [{ label: 'Reaction time', value: `${n(t.reactionMs)} ms` }] : []),
  ];
}
