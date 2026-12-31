import { BRAIN_PUZZLES, perfCategoryForGame, type BrainRun } from '@sampledge/contracts';
import type { GameScoreDoc } from '../database/documents.js';

/** What a solved puzzle counts as: a full-length round. */
const PUZZLE_ITEMS = 12;

export function scoreRowToRun(r: GameScoreDoc): BrainRun | null {
  const category = perfCategoryForGame(r.game, BRAIN_PUZZLES[r.game]);
  if (!category) return null;
  const st = r.stats ?? {};
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  let right = n(r.right) ?? n(st.right) ?? n(st.correct) ?? 0;
  let wrong = n(r.wrong) ?? n(st.wrong) ?? n(st.errors) ?? 0;
  const secs = n(st.secs);
  // A puzzle has no list of answers: solving it is a whole round done well, not solving it a miss.
  if (BRAIN_PUZZLES[r.game] && !right && !wrong) {
    if (r.won) right = PUZZLE_ITEMS;
    else wrong = PUZZLE_ITEMS;
  }
  return {
    id: r._id,
    game: r.game,
    category,
    difficulty: r.difficulty ?? 'easy',
    right: Math.min(right, 100_000),
    wrong: Math.min(wrong, 100_000),
    elapsedMs: Math.min(n(r.elapsedMs) ?? (secs != null ? secs * 1000 : 60_000), 6 * 3_600_000),
    wpm: n(st.wpm) == null ? null : Math.min(n(st.wpm)!, 250),
    completed: r.won || (!r.lost && right >= wrong),
    points: Math.max(0, r.points),
    at: r.at,
  };
}
