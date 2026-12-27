/**
 * Chess puzzles (docs/games-hub.md → Chess puzzles): find the only move that mates. Five in a
 * run, harder on higher levels; the same five for everyone in the daily challenge and in a room.
 */
import { CHESS_PUZZLES } from './games-chess-puzzle-list.js';
import { chessFromFen, chessPlay, type ChessMove, type ChessState } from './games-chess.js';
import { byLevel, clock, fail, isInt, tOf, type Difficulty, type SoloRules } from './games-solo.js';
import { seededRandom } from './games-rules.js';

export { CHESS_PUZZLES };
const LIVES = 3;
/** Mates in how many, puzzle by puzzle. */
export const CHESS_PUZZLE_MIX: Record<Difficulty, readonly (1 | 2 | 3)[]> = {
  beginner: [1, 1, 1, 1, 1],
  easy: [1, 1, 1, 2, 2],
  medium: [1, 2, 2, 2, 2],
  hard: [2, 2, 2, 3, 3],
  expert: [2, 3, 3, 3, 3],
  impossible: [3, 3, 3, 3, 3],
};
export interface ChessPuzzleState {
  level: Difficulty;
  /** Which puzzles: mate in n, and its number in the list. */
  run: [mates: 1 | 2 | 3, index: number][];
  at: number;
  g: ChessState;
  /** Your moves made in this puzzle. */
  made: number;
  lives: number;
  solved: number;
  score: number;
  /** Help taken or a wrong move in this puzzle: it is worth half. */
  marked: boolean;
  /** Last answer, for the board to show. */
  said: 'right' | 'wrong' | 'solved' | null;
  hint: { from: number; to: number } | null;
  t: number;
  /** When this puzzle was opened. */
  since: number;
  over: boolean;
}
const sq = (n: string) => 'abcdefgh'.indexOf(n[0]!) + (8 - Number(n[1])) * 8;
const move = (m: string): ChessMove => ({
  from: sq(m),
  to: sq(m.slice(2)),
  ...(m[4] ? { promotion: m[4] as 'q' } : {}),
});
export function chessPuzzle(mates: 1 | 2 | 3, index: number) {
  const [fen, line] = CHESS_PUZZLES[mates - 1]![index]!.split(';') as [string, string];
  return { fen, line: line.split(' ').map(move) };
}
const open = (s: ChessPuzzleState, at: number, t: number): ChessPuzzleState => ({
  ...s,
  at,
  g: chessFromFen(chessPuzzle(...s.run[at]!).fen),
  made: 0,
  marked: false,
  said: null,
  hint: null,
  since: t,
});

export const chessPuzzles: SoloRules<ChessPuzzleState> = {
  create(seed, level) {
    const rand = seededRandom(seed);
    const used = new Set<string>();
    const run = CHESS_PUZZLE_MIX[level].map((n): [1 | 2 | 3, number] => {
      const all = CHESS_PUZZLES[n - 1]!.length;
      let i = Math.floor(rand() * all);
      while (used.has(`${n}.${i}`)) i = (i + 1) % all;
      used.add(`${n}.${i}`);
      return [n, i];
    });
    const s = { level, run, at: 0, lives: LIVES, solved: 0, score: 0, t: 0, over: false };
    return open(s as unknown as ChessPuzzleState, 0, 0);
  },
  /** `{from, to, promotion}`, `{hint}`, `{skip}`, and `{next}` after a solved puzzle (the board sends it once the mate has been seen). */
  apply(s, a) {
    if (s.over) fail('The game is over');
    const t = tOf(a);
    if (t < s.t) fail('Moves are out of order');
    const puzzle = chessPuzzle(...s.run[s.at]!);
    const last = s.at + 1 >= s.run.length;
    const on = (n: ChessPuzzleState) => (last ? { ...n, over: true } : open(n, n.at + 1, t));
    if (a?.tick) return { ...s, t };
    if (s.said === 'solved') {
      if (!a?.next) fail('This one is solved. Go on to the next');
      return on({ ...s, t });
    }
    if (a?.hint)
      return {
        ...s,
        t,
        marked: true,
        hint: { from: puzzle.line[s.made * 2]!.from, to: puzzle.line[s.made * 2]!.to },
      };
    if (a?.skip) {
      const lives = s.lives - 1;
      return lives > 0 ? on({ ...s, t, lives }) : { ...s, t, lives, over: true };
    }
    if (!isInt(a?.from, 0, 63) || !isInt(a?.to, 0, 63)) fail('Pick a square');
    let g: ChessState;
    try {
      g = chessPlay(s.g, { from: a.from, to: a.to, promotion: a.promotion ?? 'q' });
    } catch (e) {
      return fail(e instanceof Error ? e.message : 'That move isn’t allowed');
    }
    const want = puzzle.line[s.made * 2]!;
    const right =
      want.from === a.from && want.to === a.to && (want.promotion ?? 'q') === (a.promotion ?? 'q');
    // Any mate is an answer, not only the one in the book.
    if (g.result?.reason === 'checkmate') {
      const mates = s.run[s.at]![0];
      const quick = Math.max(0, 40 * mates - Math.floor((t - s.since) / 1000));
      const worth = 100 * mates + quick;
      return {
        ...s,
        t,
        g,
        made: s.made + 1,
        solved: s.solved + 1,
        score: s.score + (s.marked ? Math.round(worth / 2) : worth),
        said: 'solved',
        hint: null,
      };
    }
    if (!right) {
      const lives = s.lives - 1;
      return { ...s, t, lives, marked: true, said: 'wrong', hint: null, over: lives <= 0 };
    }
    return {
      ...s,
      t,
      g: chessPlay(g, puzzle.line[s.made * 2 + 1]!),
      made: s.made + 1,
      said: 'right',
      hint: null,
    };
  },
  status(s) {
    const need = byLevel(s.level, 3, 3, 4, 4, 4, 4);
    return {
      done: s.over,
      won: s.over && s.solved >= need,
      score: s.score,
      summary: `Solved ${s.solved} of ${s.run.length}${s.over && s.solved < need ? ` (${need} wins)` : ''}`,
    };
  },
  scene: (s, t) => ({
    stats: [
      { label: 'Puzzle', value: `${s.at + 1} of ${s.run.length}` },
      { label: 'Score', value: String(s.score) },
      { label: 'Time', value: clock(t) },
    ],
  }),
};
