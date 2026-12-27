import { describe, expect, it } from 'vitest';
import {
  CHESS_PUZZLES,
  CHESS_PUZZLE_MIX,
  ChessEngine,
  DIFFICULTIES,
  chessFromFen,
  chessLegalMoves,
  chessPlay,
  chessPuzzle,
  chessPuzzles as rules,
  replaySolo,
  type ChessMove,
  type ChessPuzzleState,
} from './index.js';

/** Does this move force mate within n? Tries every answer (on the fast board). */
function proves(fen: string, n: number): string[] {
  const e = new ChessEngine().load(chessFromFen(fen));
  const legal = () => e.moves().filter((m) => e.make(m) && (e.unmake(), true));
  const forces = (m: number, k: number): boolean => {
    if (!e.make(m)) return false;
    const replies = legal();
    const ok = !replies.length
      ? e.inCheck()
      : k > 1 &&
        replies.every((r) => {
          e.make(r);
          const yes = e.moves().some((x) => forces(x, k - 1));
          e.unmake();
          return yes;
        });
    e.unmake();
    return ok;
  };
  return legal()
    .filter((m) => forces(m, n))
    .map((m) => `${m & 63}.${(m >> 6) & 63}.${(m >> 12) & 7 ? 'pnbrqk'[((m >> 12) & 7) - 1] : ''}`);
}
const key = (m: ChessMove) => `${m.from}.${m.to}.${m.promotion ?? ''}`;

describe('chess puzzles', () => {
  it('every line is legal and ends in mate after the promised number of moves', () => {
    CHESS_PUZZLES.forEach((list, k) => {
      expect(list.length).toBeGreaterThan(40);
      expect(new Set(list).size).toBe(list.length);
      list.forEach((_, i) => {
        const p = chessPuzzle((k + 1) as 1, i);
        let s = chessFromFen(p.fen);
        for (const m of p.line) s = chessPlay(s, m);
        expect(s.result?.reason, list[i]).toBe('checkmate');
        expect(p.line.length).toBe(k * 2 + 1);
      });
    });
  }, 20_000);
  it('only one first move mates in one or two', () => {
    for (const n of [1, 2] as const)
      CHESS_PUZZLES[n - 1]!.forEach((_, i) => {
        const p = chessPuzzle(n, i);
        expect(proves(p.fen, n), p.fen).toEqual([key(p.line[0]!)]);
      });
  }, 60_000);
  it('and in three (a sample; the rest were proven when they were made)', () => {
    for (const i of [0, 9, 18, 27]) {
      const p = chessPuzzle(3, i);
      expect(proves(p.fen, 3), p.fen).toEqual([key(p.line[0]!)]);
    }
  }, 60_000);

  const solve = (s: ChessPuzzleState) => {
    const p = chessPuzzle(...s.run[s.at]!);
    return p.line[s.made * 2]!;
  };
  it('can be won on every level, and replays to the same score', () => {
    for (const level of DIFFICULTIES) {
      let s = rules.create(5, level);
      expect(s.run.map((r) => r[0])).toEqual(CHESS_PUZZLE_MIX[level]);
      const log: unknown[] = [];
      for (let t = 1000; !rules.status(s).done; t += 1000) {
        const a = { ...(s.said === 'solved' ? { next: true } : solve(s)), t };
        log.push(a);
        s = rules.apply(s, a);
      }
      expect(rules.status(s)).toMatchObject({ done: true, won: true });
      expect(replaySolo('chesspuzzles', 5, level, log).status).toEqual(rules.status(s));
    }
  });
  it('a wrong move costs a life and half the points, three end the run', () => {
    let s = rules.create(8, 'easy');
    const right = solve(s);
    const wrong = chessLegalMoves(s.g).find((m) => {
      const n = chessPlay(s.g, m);
      return key(m) !== key(right) && n.result?.reason !== 'checkmate';
    })!;
    const before = s.g.board;
    s = rules.apply(s, { ...wrong, t: 1000 });
    expect(s).toMatchObject({ lives: 2, said: 'wrong', marked: true });
    expect(s.g.board).toEqual(before);
    s = rules.apply(s, { ...right, t: 2000 });
    expect(s.said).toBe('solved');
    expect(s.score).toBeLessThanOrEqual(70);
    s = rules.apply(s, { next: true, t: 3000 });
    s = rules.apply(s, { skip: true, t: 4000 });
    s = rules.apply(s, { skip: true, t: 5000 });
    expect(rules.status(s)).toMatchObject({ done: true, won: false });
  });
  it('refuses moves that are not chess', () => {
    const s = rules.create(8, 'easy');
    expect(() => rules.apply(s, { from: 99, to: 2 })).toThrow();
    expect(() => rules.apply(s, { next: true })).toThrow();
  });
});
