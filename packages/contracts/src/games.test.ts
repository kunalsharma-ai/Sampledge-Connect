import { describe, expect, it } from 'vitest';
import {
  GAME_CATALOG,
  GAME_KINDS,
  GAME_RULES,
  GameMoveError,
  QUIZ_QUESTIONS,
  WORD_BANK,
  applyGameAction,
  chessLegalMoves,
  chessPlay,
  chessSetup,
  checkersMoves,
  gameOf,
  gameStandings,
  newGameRecord,
  publicGame,
  seededRandom,
  type ChessState,
  type GameRecord,
} from './index.js';

const NOW = new Date('2026-12-16T10:00:00Z');
const A = 'user-a';
const B = 'user-b';
const C = 'user-c';

const sq = (name: string) => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]!);
function chessMoves(s: ChessState, ...moves: string[]): ChessState {
  for (const m of moves)
    s = chessPlay(s, {
      from: sq(m.slice(0, 2)),
      to: sq(m.slice(2, 4)),
      promotion: (m[4] as 'q') ?? undefined,
    });
  return s;
}

function started(kind: (typeof GAME_KINDS)[number], players = [A, B]): GameRecord {
  let g = newGameRecord({
    kind,
    hostId: players[0]!,
    invited: players.slice(1),
    seed: 42,
    now: NOW,
  });
  for (const p of players.slice(1)) g = applyGameAction(g, p, { action: 'join' }, NOW).game;
  expect(g.status).toBe('active');
  return g;
}
const move = (g: GameRecord, by: string, m: unknown) =>
  applyGameAction(g, by, { action: 'move', move: m, version: g.version }, NOW).game;

describe('catalogue', () => {
  it('has rules, a title and player limits for every game', () => {
    for (const k of GAME_KINDS) {
      expect(GAME_RULES[k]).toBeDefined();
      expect(GAME_CATALOG[k].title.length).toBeGreaterThan(2);
      expect(GAME_CATALOG[k].minPlayers).toBeLessThanOrEqual(GAME_CATALOG[k].maxPlayers);
    }
  });
  it('quiz questions have four distinct options and a valid answer', () => {
    expect(QUIZ_QUESTIONS.length).toBeGreaterThanOrEqual(60);
    for (const q of QUIZ_QUESTIONS) {
      expect(new Set(q.options).size).toBe(4);
      expect(q.a).toBeGreaterThanOrEqual(0);
    }
  });
  it('words are plain capital letters', () => {
    for (const list of Object.values(WORD_BANK))
      for (const w of list) expect(w).toMatch(/^[A-Z]{4,20}$/);
  });
});

describe('lifecycle', () => {
  it('a one-to-one challenge starts when the other person accepts', () => {
    const g = newGameRecord({ kind: 'tictactoe', hostId: A, invited: [B], seed: 1, now: NOW });
    expect(publicGame(g).status).toBe('waiting');
    expect(() => applyGameAction(g, C, { action: 'join' }, NOW)).toThrow(GameMoveError);
    const r = applyGameAction(g, B, { action: 'join' }, NOW);
    expect(r.events).toEqual(['joined', 'started']);
    expect(publicGame(r.game).toMove).toEqual([A]);
  });
  it('declining ends a challenge', () => {
    const g = newGameRecord({ kind: 'chess', hostId: A, invited: [B], seed: 1, now: NOW });
    expect(applyGameAction(g, B, { action: 'decline' }, NOW).game.status).toBe('declined');
  });
  it('an open group game waits for the host to start once enough joined', () => {
    let g = newGameRecord({ kind: 'quiz', hostId: A, invited: [], seed: 1, now: NOW });
    expect(() => applyGameAction(g, A, { action: 'start' }, NOW)).toThrow(/At least 2/);
    g = applyGameAction(g, B, { action: 'join' }, NOW).game;
    g = applyGameAction(g, C, { action: 'join' }, NOW).game;
    expect(g.status).toBe('waiting');
    expect(() => applyGameAction(g, B, { action: 'start' }, NOW)).toThrow(/Only the person/);
    g = applyGameAction(g, A, { action: 'start' }, NOW).game;
    expect(g.status).toBe('active');
    expect(publicGame(g).toMove).toEqual([A, B, C]);
  });
  it('the host can cancel before it starts', () => {
    const g = newGameRecord({ kind: 'dots', hostId: A, invited: [], seed: 1, now: NOW });
    expect(applyGameAction(g, A, { action: 'cancel' }, NOW).game.status).toBe('cancelled');
  });
  it('refuses moves out of turn, by outsiders and from a stale version', () => {
    const g = started('tictactoe');
    expect(() => move(g, B, { cell: 0 })).toThrow(/not your turn/);
    expect(() => move(g, C, { cell: 0 })).toThrow(/not playing/);
    const g2 = move(g, A, { cell: 0 });
    expect(() =>
      applyGameAction(g2, B, { action: 'move', move: { cell: 1 }, version: g.version }, NOW),
    ).toThrow(/moved on/);
  });
  it('resigning hands the win to the other player', () => {
    const g = applyGameAction(started('chess'), A, { action: 'resign' }, NOW).game;
    expect(g.status).toBe('finished');
    expect(g.result).toMatchObject({ winners: [B], reason: 'resigned', resignedBy: A });
  });
  it('the public view rides on metadata and parses back', () => {
    const view = publicGame(started('connect4'));
    expect(gameOf({ metadata: { game: JSON.parse(JSON.stringify(view)) } })?.kind).toBe('connect4');
    expect(gameOf({ metadata: {} })).toBeNull();
  });
  it('standings count wins, draws and losses', () => {
    let g = started('tictactoe');
    for (const [by, cell] of [
      [A, 0],
      [B, 3],
      [A, 1],
      [B, 4],
      [A, 2],
    ] as const)
      g = move(g, by, { cell });
    expect(g.result?.winners).toEqual([A]);
    const t = gameStandings([publicGame(g), publicGame(g)]);
    expect(t[0]).toMatchObject({ userId: A, wins: 2, losses: 0 });
    expect(t[1]).toMatchObject({ userId: B, wins: 0, losses: 2 });
  });
});

describe('connect four', () => {
  it('stacks discs and finds four in a column', () => {
    let g = started('connect4');
    for (let i = 0; i < 3; i++) {
      g = move(g, A, { col: 0 });
      g = move(g, B, { col: 1 });
    }
    g = move(g, A, { col: 0 });
    expect(g.result?.winners).toEqual([A]);
    expect(g.result?.reason).toBe('four in a row');
  });
});

describe('chess', () => {
  it('starts with 20 legal moves', () => {
    expect(chessLegalMoves(chessSetup())).toHaveLength(20);
  });
  it('fool’s mate is checkmate for Black', () => {
    const s = chessMoves(chessSetup(), 'f2f3', 'e7e5', 'g2g4', 'd8h4');
    expect(s.result).toEqual({ winner: 'b', reason: 'checkmate' });
    expect(s.history).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
  });
  it('castles king side and moves the rook', () => {
    const s = chessMoves(chessSetup(), 'e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1');
    expect(s.board[sq('g1')]).toBe('K');
    expect(s.board[sq('f1')]).toBe('R');
    expect(s.history.at(-1)).toBe('O-O');
    expect(s.castling).toBe('kq');
  });
  it('takes en passant', () => {
    const s = chessMoves(chessSetup(), 'e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6');
    expect(s.board[sq('d5')]).toBe('');
    expect(s.board[sq('d6')]).toBe('P');
    expect(s.history.at(-1)).toBe('exd6');
  });
  it('promotes a pawn', () => {
    const s = chessMoves(
      chessSetup(),
      'a2a4',
      'b7b5',
      'a4b5',
      'a7a6',
      'b5a6',
      'c8b7',
      'a6b7',
      'b8c6',
    );
    const p = chessMoves(s, 'b7a8n');
    expect(p.board[sq('a8')]).toBe('N');
    expect(p.history.at(-1)).toBe('bxa8=N');
  });
  it('refuses a move that leaves your king in check', () => {
    const pinned = chessMoves(chessSetup(), 'e2e4', 'f7f5', 'd1h5');
    expect(() => chessMoves(pinned, 'g7g6')).not.toThrow();
    expect(() => chessMoves(pinned, 'a7a6')).toThrow();
  });
  it('the view hides nothing a player needs and drops the repetition table', () => {
    const v = GAME_RULES.chess.view(chessSetup()) as Record<string, unknown>;
    expect(v.board).toBeDefined();
    expect(v.seen).toBeUndefined();
  });
});

describe('checkers', () => {
  it('forces a capture and chains jumps', () => {
    const r = GAME_RULES.checkers;
    let s = r.setup(2, Math.random);
    s = { ...s, board: Array(64).fill(''), turn: 0 };
    s.board[sq('c3')] = 'a';
    s.board[sq('d4')] = 'b';
    s.board[sq('d6')] = 'b';
    s.board[sq('h8')] = 'b';
    const moves = checkersMoves(s);
    expect(moves.every((m) => m.capture !== null)).toBe(true);
    s = r.play(s, 0, { from: sq('c3'), to: sq('e5') });
    expect(s.chain).toBe(sq('e5'));
    expect(r.toMove(s)).toEqual([0]);
    s = r.play(s, 0, { from: sq('e5'), to: sq('c7') });
    expect(s.board[sq('d6')]).toBe('');
    expect(s.turn).toBe(1);
  });
});

describe('dots and boxes', () => {
  it('closing a box scores and keeps the turn', () => {
    let g = started('dots');
    const z = 4;
    g = move(g, A, { kind: 'h', i: 0 });
    g = move(g, B, { kind: 'h', i: z });
    g = move(g, A, { kind: 'v', i: 0 });
    g = move(g, B, { kind: 'v', i: 1 });
    const b = publicGame(g).board as { boxes: (number | null)[]; scores: number[] };
    expect(b.boxes[0]).toBe(1);
    expect(b.scores).toEqual([0, 1]);
    expect(publicGame(g).toMove).toEqual([B]);
  });
});

describe('rock paper scissors', () => {
  it('keeps picks secret until both chose, first to 3 wins', () => {
    let g = started('rps');
    g = move(g, A, { pick: 'rock' });
    const v = publicGame(g);
    expect(JSON.stringify(v.board)).not.toContain('rock');
    expect(v.toMove).toEqual([B]);
    g = move(g, B, { pick: 'scissors' });
    for (let i = 0; i < 2; i++) {
      g = move(g, A, { pick: 'paper' });
      g = move(g, B, { pick: 'rock' });
    }
    expect(g.result?.winners).toEqual([A]);
  });
});

describe('quiz', () => {
  it('hides the answer, scores right answers and the fastest', () => {
    let g = started('quiz', [A, B, C]);
    const view = publicGame(g).board as { current: { q: string } };
    const q = QUIZ_QUESTIONS.find((x) => x.q === view.current.q)!;
    expect(JSON.stringify(publicGame(g).board)).not.toContain('"a":');
    g = move(g, B, { answer: q.a });
    g = move(g, A, { answer: q.a });
    g = move(g, C, { answer: (q.a + 1) % 4 });
    const b = publicGame(g).board as { scores: number[]; history: unknown[]; index: number };
    expect(b.scores).toEqual([10, 15, 0]);
    expect(b.index).toBe(1);
  });
  it('the host can move on when someone is slow', () => {
    let g = started('quiz', [A, B]);
    expect(() => move(g, A, { next: true })).toThrow(/Answer first/);
    g = move(g, A, { answer: 0 });
    expect(() => move(g, B, { next: true })).toThrow(/Only the host/);
    g = move(g, A, { next: true });
    expect((publicGame(g).board as { index: number }).index).toBe(1);
  });
});

describe('guess the word', () => {
  it('never reveals the word while playing, and a miss passes the turn', () => {
    let g = started('wordguess');
    const word = (g.state as { word: string }).word;
    expect(JSON.stringify(publicGame(g).board)).not.toContain(word);
    const miss = 'QXZJ'.split('').find((l) => !word.includes(l))!;
    g = move(g, A, { letter: miss });
    expect(publicGame(g).toMove).toEqual([B]);
    g = move(g, B, { solve: word });
    expect(g.result?.winners).toEqual([B]);
    expect((publicGame(g).board as { word: string }).word).toBe(word);
  });
});

describe('memory match', () => {
  it('shows only turned cards and keeps the turn on a pair', () => {
    let g = started('memory');
    const deck = (g.state as { deck: string[] }).deck;
    const visible = () =>
      (publicGame(g).board as { cards: { face: string | null }[] }).cards.filter((c) => c.face)
        .length;
    expect(visible()).toBe(0);
    const j = deck.indexOf(deck[0]!, 1);
    g = move(g, A, { card: 0 });
    expect(visible()).toBe(1);
    g = move(g, A, { card: j });
    expect(publicGame(g).toMove).toEqual([A]);
    expect((g.state as { scores: number[] }).scores).toEqual([1, 0]);
  });
});

describe('seeded random', () => {
  it('is repeatable', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
