import { z } from 'zod';

/**
 * Game resume (docs/games-hub.md → Resume): how far an unfinished solo or vs-computer game got.
 * The device works it out from the game state it already holds and sends it with each save, so
 * the server never replays a game just to show a progress bar. It is display only: points are
 * still checked by replaying the move log once, at the finish.
 */
export const SoloProgressSchema = z.object({
  /** 0-100, or null when the game has no natural end point (endless modes, versus). */
  pct: z.number().min(0).max(100).nullable(),
  /** "Level 3", "Question 4 of 10", "Hard"… */
  level: z.string().max(40).nullable(),
  /** Score so far (higher is better). */
  score: z.number().int().min(0).max(100_000_000).nullable(),
  /** A few words: "41 of 81 squares filled", "Move 12". */
  stage: z.string().max(80).nullable(),
  /** Questions answered / total, when the game has questions. */
  done: z.number().int().min(0).max(100_000).nullable().default(null),
  total: z.number().int().min(0).max(100_000).nullable().default(null),
  /** Seconds left on a game clock, when the game has one. */
  timeLeft: z.number().int().min(0).max(86_400).nullable().default(null),
});
export type SoloProgress = z.infer<typeof SoloProgressSchema>;

export const EMPTY_PROGRESS: SoloProgress = {
  pct: 0,
  level: null,
  score: 0,
  stage: 'Not started',
  done: null,
  total: null,
  timeLeft: null,
};

const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const arr = (v: unknown): unknown[] | null => (Array.isArray(v) ? v : null);
const pctOf = (a: number, b: number) =>
  b > 0 ? Math.max(0, Math.min(100, Math.round((a / b) * 100))) : 0;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Progress of a game from its state. Pure and cheap; works on any solo rules state by its
 * shape, so new games get a sensible line without extra code.
 */
export function soloProgress(
  rules: string,
  state: unknown,
  status: { score: number; done: boolean },
  elapsedMs = 0,
): SoloProgress {
  const s = (state ?? {}) as Record<string, unknown>;
  const score = Math.max(0, Math.round(status.score || 0));
  const out = (p: Partial<SoloProgress>): SoloProgress => ({
    pct: status.done ? 100 : null,
    level: typeof s.difficulty === 'string' ? cap(s.difficulty) : null,
    score,
    stage: null,
    done: null,
    total: null,
    timeLeft: null,
    ...p,
  });
  // Stage 1 puzzles (games-puzzles.ts).
  if (rules.startsWith('jigdi')) {
    const placed = arr(s.placed) ? (s.placed as boolean[]).filter(Boolean).length : 0;
    const total = arr(s.placed) ? (s.placed as boolean[]).length : 0;
    const levels = n(s.levels) ?? 1;
    const lvl = n(s.level) ?? 0;
    return out({
      pct: total ? Math.round(((lvl + placed / total) / levels) * 100) : null,
      stage: `${placed} of ${total} pieces${levels > 1 ? ` · picture ${lvl + 1} of ${levels}` : ''}`,
      done: placed,
      total,
    });
  }
  if (rules === 'nonogram' && arr(s.sol) && arr(s.cells)) {
    const need = (s.sol as number[]).filter(Boolean).length;
    const right = (s.cells as number[]).filter((v, i) => v === 1 && (s.sol as number[])[i]).length;
    return out({ pct: pctOf(right, need), stage: `${right} of ${need} squares painted` });
  }
  if (rules === 'blockfit') return out({ stage: `${n(s.lines) ?? 0} lines cleared`, pct: null });
  if (rules === 'maze') {
    const keys = arr(s.keys) ? (s.keys as unknown[]).length : 0;
    const got = arr(s.got) ? (s.got as unknown[]).length : 0;
    return out({
      stage: keys
        ? `${got} of ${keys} keys · ${n(s.steps) ?? 0} steps`
        : `${n(s.steps) ?? 0} steps`,
    });
  }
  if (rules === 'wordconnect' && arr(s.found)) {
    const found = (s.found as boolean[]).filter(Boolean).length;
    const total = (s.found as boolean[]).length;
    return out({
      pct: pctOf(found, total),
      stage: `${found} of ${total} words`,
      done: found,
      total,
    });
  }
  if (rules.startsWith('vs:')) {
    const moves = n(s.moves) ?? 0;
    return out({
      level: typeof s.level === 'string' ? cap(s.level) : null,
      stage: moves ? `Move ${moves + 1}` : 'Your first move',
      score: null,
    });
  }
  // Sudoku: filled squares.
  if (arr(s.puzzle) && arr(s.grid) && arr(s.solution)) {
    const puzzle = s.puzzle as number[];
    const grid = s.grid as number[];
    const sol = s.solution as number[];
    const blanks = puzzle.filter((v) => !v).length;
    const filled = grid.filter((v, i) => !puzzle[i] && v && v === sol[i]).length;
    return out({
      pct: pctOf(filled, blanks),
      stage: `${filled} of ${blanks} squares filled`,
      done: filled,
      total: blanks,
    });
  }
  // Mine finder: safe squares opened.
  if (arr(s.open) && n(s.n) !== null && n(s.w) !== null) {
    const open = (s.open as boolean[]).filter(Boolean).length;
    const safe = n(s.w)! * (n(s.h) ?? 0) - n(s.n)!;
    return out({ pct: pctOf(open, safe), stage: `${open} of ${safe} safe squares open` });
  }
  // Word search: words found.
  if (arr(s.words) && arr(s.found)) {
    const found = (s.found as boolean[]).filter(Boolean).length;
    const total = (s.words as unknown[]).length;
    return out({
      pct: pctOf(found, total),
      stage: `${found} of ${total} words`,
      done: found,
      total,
    });
  }
  // Memory: pairs matched.
  if (arr(s.matched) && arr(s.cards)) {
    const m = (s.matched as boolean[]).filter(Boolean).length;
    const total = (s.cards as unknown[]).length;
    return out({
      pct: pctOf(m, total),
      stage: `${m / 2} of ${total / 2} pairs`,
      done: m / 2,
      total: total / 2,
    });
  }
  // Crossword: entries solved is not tracked, letters are: show the clue count.
  if (arr(s.entries) && arr(s.letters)) {
    const entries = s.entries as { solved?: boolean; done?: boolean; filled?: string }[];
    const solved = entries.filter((e) => e.solved || e.done).length;
    return out({
      pct: pctOf(solved, entries.length),
      stage: `${solved} of ${entries.length} words`,
      done: solved,
      total: entries.length,
    });
  }
  // Slide puzzle: tiles in place.
  if (arr(s.tiles) && n(s.n) !== null) {
    const tiles = s.tiles as number[];
    const ok = tiles.filter((v, i) => v === i + 1).length;
    return out({
      pct: pctOf(ok, tiles.length - 1),
      stage: `${ok} of ${tiles.length - 1} tiles in place · ${n(s.moves) ?? 0} moves`,
    });
  }
  // Light switch: lights off.
  if (arr(s.on) && n(s.presses) !== null) {
    const on = s.on as boolean[];
    const off = on.filter((v) => !v).length;
    return out({ pct: pctOf(off, on.length), stage: `${on.length - off} lights still on` });
  }
  // Number merge: the biggest tile towards the target.
  if (arr(s.cells) && n(s.target) !== null) {
    const top = Math.max(0, ...(s.cells as number[]));
    return out({
      pct: top ? pctOf(Math.log2(top), Math.log2(n(s.target)!)) : 0,
      stage: `Best tile ${top} of ${n(s.target)}`,
    });
  }
  // Solitaire: cards on the foundations.
  if (arr(s.found) && arr(s.tab)) {
    const home = (s.found as number[][]).reduce((a, f) => a + f.length, 0);
    return out({ pct: pctOf(home, 52), stage: `${home} of 52 cards home`, done: home, total: 52 });
  }
  // Word scramble: rounds.
  if (arr(s.words) && arr(s.shown)) {
    const total = (s.words as unknown[]).length;
    const i = Math.min(n(s.i) ?? 0, total);
    return out({
      pct: pctOf(i, total),
      level: `Word ${Math.min(i + 1, total)} of ${total}`,
      done: i,
      total,
    });
  }
  // Quizzes and word power: questions.
  if ((arr(s.qs) || arr(s.words)) && n(s.i) !== null) {
    const total = ((s.qs ?? s.words) as unknown[]).length;
    const i = Math.min(n(s.i)!, total);
    const limit = n(s.limit);
    if (s.rapid && limit) {
      const left = Math.max(0, Math.round(limit - elapsedMs / 1000));
      return out({
        pct: pctOf(limit * 1000 - left * 1000, limit * 1000),
        stage: `${i} answered · ${left}s left`,
        done: i,
        total,
        timeLeft: left,
        level: null,
      });
    }
    return out({
      pct: pctOf(i, total),
      level: `Question ${Math.min(i + 1, total)} of ${total}`,
      stage: `${n(s.correct) ?? 0} right so far`,
      done: i,
      total,
    });
  }
  // Reaction time: rounds.
  if (arr(s.times) && n(s.round) !== null) {
    const r = n(s.round)!;
    return out({ pct: pctOf(r, 5), level: `Round ${Math.min(r + 1, 5)} of 5`, done: r, total: 5 });
  }
  // Number guess: tries used.
  if (n(s.tries) !== null && n(s.maxTries) !== null) {
    return out({
      pct: pctOf(n(s.tries)!, n(s.maxTries)!),
      stage: `${n(s.tries)} of ${n(s.maxTries)} tries`,
      level: `1 to ${n(s.max) ?? '?'}`,
    });
  }
  // Sequence memory: length reached.
  if (arr(s.seq) && n(s.pads) !== null) {
    const len = (s.seq as unknown[]).length;
    return out({ level: `Level ${len}`, stage: `Sequence of ${len}` });
  }
  // Block drop: level and lines.
  if (arr(s.board) && n(s.lines) !== null) {
    return out({ level: `Level ${n(s.level) ?? 1}`, stage: `${n(s.lines)} lines cleared` });
  }
  // Timed rounds (quick maths 60 s, pattern match 45 s).
  if (n(s.correct) !== null || n(s.hits) !== null) {
    const ms = n(s.hits) !== null ? 45_000 : 60_000;
    const left = Math.max(0, Math.round((ms - elapsedMs) / 1000));
    return out({
      pct: pctOf(ms - left * 1000, ms),
      level: n(s.level) !== null ? `Level ${n(s.level)}` : null,
      stage: `${left}s left`,
      timeLeft: left,
    });
  }
  return out({});
}
