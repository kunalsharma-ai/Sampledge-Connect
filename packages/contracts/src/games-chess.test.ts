import { describe, expect, it } from 'vitest';
import {
  CHESS_STRENGTH,
  ChessEngine,
  DIFFICULTIES,
  ROOM_RULES,
  botMove,
  chessFromFen,
  chessLegalMoves,
  chessPlay,
  chessSetup,
  chessThink,
  replaySolo,
  seededRandom,
  versusRules,
  type ChessState,
  type Difficulty,
  type VersusState,
} from './index.js';

const KIWI = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -';
const ENDGAME = '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -';
const PROMOTE = 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -';
const sq = (n: string) => 'abcdefgh'.indexOf(n[0]!) + (8 - Number(n[1])) * 8;
const say = (m: { from: number; to: number } | null) => m && `${'abcdefgh'[m.from & 7]}${8 - (m.from >> 3)}${'abcdefgh'[m.to & 7]}${8 - (m.to >> 3)}`; // prettier-ignore

describe('chess computer: moves', () => {
  // Published counts of every position reachable in n moves.
  const COUNTS: [string, string, number[]][] = [
    ['start', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', [20, 400, 8902, 197281]],
    ['castling, pins and en passant', KIWI, [48, 2039, 97862]],
    ['pawn endgame', ENDGAME, [14, 191, 2812, 43238]],
    ['promotions', PROMOTE, [6, 264, 9467]],
  ];
  for (const [name, fen, counts] of COUNTS)
    it(`counts every position: ${name}`, () => {
      const e = new ChessEngine().load(chessFromFen(fen));
      counts.forEach((n, i) => expect(e.perft(i + 1), `${i + 1} moves`).toBe(n));
      // The game's own rules agree.
      const walk = (s: ChessState, d: number): number => {
        const ms = chessLegalMoves(s);
        return d === 1 ? ms.length : ms.reduce((a, m) => a + walk({ ...chessPlay(s, m), result: null }, d - 1), 0); // prettier-ignore
      };
      expect(walk(chessFromFen(fen), 2)).toBe(counts[1]);
    });
});

describe('chess computer: play', () => {
  const best = (fen: string, level: Difficulty) =>
    say(chessThink(chessFromFen(fen), level, seededRandom(3), 60_000));
  it('finds mates', () => {
    // Back rank; mate in two by a rook lift; smothered mate.
    expect(best('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - -', 'medium')).toBe('d1d8');
    expect(best('kbK5/pp6/1P6/8/8/8/8/R7 w - -', 'hard')).toBe('a1a6');
    expect(best('6rk/6pp/8/6N1/8/8/8/6K1 w - -', 'expert')).toBe('g5f7');
  });
  it('wins material and does not give it away', () => {
    // A knight fork of king and queen.
    expect(best('q3k3/8/8/1N6/8/8/8/4K3 w - -', 'hard')).toBe('b5c7');
    // The pawn is defended: the queen must not take it.
    expect(best('4k3/8/2p5/3p4/8/8/3Q4/4K3 w - -', 'medium')).not.toBe('d2d5');
  });
  it('never makes an illegal move and never fails, on every level', () => {
    const rand = seededRandom(9);
    for (const level of DIFFICULTIES)
      for (const fen of [KIWI, ENDGAME, PROMOTE, '8/P7/8/8/8/8/8/k1K5 w - -']) {
        const s = chessFromFen(fen);
        const m = chessThink(s, level, rand, 200)!;
        expect(() => chessPlay(s, m), `${level} ${fen}`).not.toThrow();
      }
  });
  it('avoids a draw by repetition when it is winning', () => {
    let s = chessFromFen('7k/8/8/8/8/1Q6/8/K7 w - -');
    for (const m of ['b3a3', 'h8g7', 'a3b3', 'g7h8', 'b3a3', 'h8g7', 'a3b3'])
      s = chessPlay(s, { from: sq(m), to: sq(m.slice(2)) });
    // Black going back to h8 would be the third time.
    s = chessPlay(s, { from: sq('g7'), to: sq('f6') });
    for (let k = 0; k < 40 && !s.result; k++)
      s = chessPlay(s, chessThink(s, 'hard', seededRandom(k), 60_000)!);
    expect(s.result).toEqual({ winner: 'w', reason: 'checkmate' });
  }, 30_000);
  it('each level beats the one below it', () => {
    // From different openings, both colours; adjudicated by material after 60 moves.
    const score = (a: Difficulty, b: Difficulty, games: number) => {
      let points = 0;
      for (let g = 0; g < games; g++) {
        const rand = seededRandom(100 + g);
        let s = chessSetup();
        for (let k = 0; k < 120 && !s.result; k++) {
          const strong = (s.turn === 'w') === (g % 2 === 0);
          s = chessPlay(s, chessThink(s, strong ? a : b, rand, 60_000)!);
        }
        const v = s.result ? 0 : new ChessEngine().load({ ...s, turn: g % 2 === 0 ? 'w' : 'b' }).evaluate();
        const won = s.result?.winner ? (s.result.winner === 'w') === (g % 2 === 0) : v > 200;
        const lost = s.result?.winner ? !won : v < -200;
        points += won ? 1 : lost ? 0 : 0.5;
      } // prettier-ignore
      return points / games;
    };
    expect(score('easy', 'beginner', 6)).toBeGreaterThan(0.6);
    expect(score('medium', 'easy', 6)).toBeGreaterThan(0.6);
    expect(score('hard', 'medium', 4)).toBeGreaterThan(0.6);
  }, 120_000);
  it('levels get deeper', () => {
    const d = DIFFICULTIES.map((l) => CHESS_STRENGTH[l]);
    for (let i = 1; i < d.length; i++) {
      expect(d[i]!.depth).toBeGreaterThan(d[i - 1]!.depth);
      expect(d[i]!.nodes).toBeGreaterThan(d[i - 1]!.nodes);
      expect(d[i]!.noise).toBeLessThanOrEqual(d[i - 1]!.noise);
    }
  });
});

describe('chess against the computer: colour, clock, undo', () => {
  const rules = versusRules('chess');
  const g = (s: VersusState) => s.g as ChessState;
  const me = (move: unknown, t = 0) => ({ seat: 0, move, t });
  const mv = (n: string) => ({ from: sq(n), to: sq(n.slice(2)) });

  it('plays Black when you choose it, and the computer opens', () => {
    let s = rules.create(1, 'medium');
    s = rules.apply(s, me({ setup: { white: 1 } }));
    const m = botMove(s, seededRandom(1))!;
    expect(m.seat).toBe(1);
    s = rules.apply(s, { ...m, t: 10 });
    expect(ROOM_RULES.chess!.toMove(s.g as never)).toEqual([0]);
    // Too late to change it now, and the computer's first move stays.
    expect(() => rules.apply(s, me({ setup: { white: 0 } }))).toThrow();
    expect(() => rules.apply(s, me({ undo: true }))).toThrow();
  });
  it('takes moves back and plays them again', () => {
    let s = rules.create(1, 'easy');
    const log: unknown[] = [];
    const go = (a: { seat: number; move: unknown; t: number }) => {
      log.push(a);
      s = rules.apply(s, a);
    };
    go(me(mv('e2e4'), 10));
    go({ seat: 1, move: mv('d7d5'), t: 20 });
    go(me(mv('e4d5'), 30));
    go({ seat: 1, move: mv('d8d5'), t: 40 });
    const full = g(s);
    go(me({ undo: true }, 50));
    expect(g(s).history).toEqual(['e4', 'd5']);
    expect(g(s).captured).toEqual({ w: [], b: [] });
    go(me({ undo: true }, 60));
    expect(g(s).board).toEqual(chessSetup().board);
    expect(g(s).castling).toBe('KQkq');
    expect(() => rules.apply(s, me({ undo: true }))).toThrow();
    go(me({ redo: true }, 70));
    go(me({ redo: true }, 80));
    expect(g(s).board).toEqual(full.board);
    expect(g(s).history).toEqual(full.history);
    expect(g(s).seen).toEqual(full.seen);
    // A new move forgets what was taken back; the win is worth less.
    go(me({ undo: true }, 90));
    go(me(mv('b1c3'), 100));
    expect(() => rules.apply(s, me({ redo: true }))).toThrow();
    expect(g(s).undos).toBe(3);
    expect(replaySolo('vs:chess', 1, 'easy', log).state).toEqual(s);
  });
  it('has no undo on the top level or in a room', () => {
    let s = rules.create(1, 'impossible');
    s = rules.apply(s, me(mv('e2e4')));
    expect(() => rules.apply(s, me({ undo: true }))).toThrow();
    const room = ROOM_RULES.chess!;
    const r = room.play(room.setup(2, () => 0) as never, 0, mv('e2e4'));
    expect(() => room.play(r as never, 0, { undo: true })).toThrow();
    expect(() => room.play(r as never, 0, { setup: { white: 1 } })).toThrow();
  });
  it('runs the clock, adds the increment and loses on time', () => {
    let s = rules.apply(rules.create(1, 'easy'), me({ setup: { clock: '3+2' } }));
    s = rules.apply(s, me(mv('e2e4'), 5_000)); // the first move starts the clocks
    expect(g(s).clock!.left).toEqual([182_000, 180_000]);
    s = rules.apply(s, { seat: 1, move: mv('e7e5'), t: 6_000 });
    expect(g(s).clock!.left).toEqual([182_000, 181_000]);
    expect(() => rules.apply(s, { tick: true, t: 187_000 })).toThrow();
    const out = rules.apply(s, { tick: true, t: 188_001 });
    expect(rules.status(out)).toMatchObject({ done: true, won: false });
    expect(g(out).result).toEqual({ winner: 'b', reason: 'time' });
    // A move sent after the flag fell doesn't save you.
    expect(g(rules.apply(s, me(mv('g1f3'), 200_000))).result?.reason).toBe('time');
  });
});
