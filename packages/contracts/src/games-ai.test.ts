import { afterEach, describe, expect, it } from 'vitest';
import {
  BOTS,
  BOT_CANDIDATES,
  BOT_THINK_MS,
  DIFFICULTIES,
  HUB_GAMES,
  computerMoves,
  ROOM_RULES,
  botMove,
  botSeat,
  botWait,
  computerMove,
  replaySolo,
  scrambleWords,
  seededRandom,
  soloRules,
  versusRules,
  type Difficulty,
  type MemoryState,
  type VersusState,
  type WordState,
} from './index.js';

/**
 * The computer opponent in every Games hub game, on every level (docs/games-ai.md). The full
 * strength matrix (many games per level, against a random player and the Medium computer) is
 * games-ai.matrix.test.ts, run on demand.
 */
const VS_GAMES = HUB_GAMES.filter(computerMoves);
/** Searches deep enough that whole games on the top levels belong in the matrix run. */
const HEAVY = new Set(['chess', 'connect4', 'checkers', 'flip', 'seedsow']);

/** A player who picks any legal move. */
function randomMove(s: VersusState, seat: number, rand: () => number): unknown {
  const rules = ROOM_RULES[s.kind]!;
  const legal = (BOT_CANDIDATES[s.kind]!(s.g, seat) ?? []).filter((m) => {
    try {
      rules.play(s.g as never, seat, m);
      return true;
    } catch {
      return false;
    }
  });
  return legal[Math.floor(rand() * legal.length)] ?? null;
}

interface Played {
  state: VersusState;
  log: unknown[];
  botMoves: number;
  slowest: number;
}
/** Plays the player (seat 0, random or a computer) against the computer at `level`. */
function playOut(
  game: string,
  kind: string,
  level: Difficulty,
  seed: number,
  opts: { maxBotMoves?: number; player?: Difficulty } = {},
): Played {
  const rules = versusRules(kind as never, 2);
  const rand = seededRandom(seed * 7 + 1);
  let s = rules.create(seed, level);
  const log: unknown[] = [];
  let botMoves = 0;
  let slowest = 0;
  for (let k = 0; k < 3000 && !rules.status(s).done; k++) {
    const seat = botSeat(s);
    let a: { seat?: number; move?: unknown; t: number; tick?: boolean };
    if (seat === null && !ROOM_RULES[kind]!.toMove(s.g as never).length) {
      // Between two rounds nobody moves: the clock does.
      a = { tick: true, t: ROOM_RULES[kind]!.deadline!(s.g as never)! };
    } else if (seat === null) {
      // The player's turn: the computer must not move for them.
      expect(ROOM_RULES[kind]!.toMove(s.g as never), `${game} ${level}`).toContain(0);
      const move = opts.player ? BOTS[kind]!(s.g, 0, opts.player, rand) : randomMove(s, 0, rand);
      a = { move, t: k * 10 };
    } else {
      expect(seat, `${game}: computer seat`).toBe(1);
      const at = performance.now();
      const m = botMove(s, rand);
      slowest = Math.max(slowest, performance.now() - at);
      expect(m, `${game} ${level}: the computer always has a move on its turn`).not.toBeNull();
      a = { seat: m!.seat, move: m!.move, t: k * 10 };
      if (opts.maxBotMoves && ++botMoves > opts.maxBotMoves) break;
    }
    a.t = Math.max(a.t, s.lastT);
    log.push(a);
    s = rules.apply(s, a);
  }
  return { state: s, log, botMoves, slowest };
}

describe('the computer in every game, on every level', () => {
  for (const g of VS_GAMES)
    for (const level of DIFFICULTIES) {
      const heavy = HEAVY.has(g.room!) && (level === 'expert' || level === 'impossible');
      it(`${g.id} · ${level}: takes its turns with legal moves${heavy ? ' (opening)' : ' to the end, twice'}`, () => {
        for (const seed of heavy ? [11] : [11, 12]) {
          const p = playOut(g.id, g.room!, level, seed, heavy ? { maxBotMoves: 4 } : {});
          // A computer never holds the screen for long, even on the hardest level.
          expect(p.slowest, `${g.id} ${level}`).toBeLessThan(BOT_THINK_MS[level] + 1500);
          if (heavy) continue;
          const rules = versusRules(g.room!, 2);
          expect(rules.status(p.state).done, `${g.id} ${level} finished`).toBe(true);
          // The server replays the same log to the same result.
          const replay = replaySolo(`vs:${g.id}`, seed, level, p.log);
          expect(replay.status).toEqual(rules.status(p.state));
        }
      }, 60_000);
    }
});

describe('turns, restarts and modes', () => {
  it('never moves for the player and waits for them at the start', () => {
    for (const g of VS_GAMES) {
      const s = versusRules(g.room!, 2).create(5, 'hard');
      const seat = botSeat(s);
      // Fleet strike starts with both getting ready: the computer readies only its own fleet.
      if (seat !== null) expect(seat, g.id).toBe(1);
      const m = botMove(s, seededRandom(1));
      if (m) expect(m.seat, g.id).toBe(1);
    }
  });

  it('starts cleanly after a restart or a new game', () => {
    for (const g of VS_GAMES) {
      const rules = versusRules(g.room!, 2);
      const first = playOut(g.id, g.room!, 'medium', 3, { maxBotMoves: 3 });
      expect(first.log.length, g.id).toBeGreaterThan(0);
      // Restart = a fresh game from a new seed: nothing carries over.
      const again = rules.create(4, 'medium');
      expect(again.moves).toBe(0);
      expect(rules.status(again).done).toBe(false);
      const p = playOut(g.id, g.room!, 'medium', 4, { maxBotMoves: 3 });
      expect(p.log.length, g.id).toBeGreaterThan(0);
    }
  });

  it('answers only when it is the computer’s turn, also in rock paper scissors', () => {
    const rules = versusRules('rps', 2);
    let s = rules.create(1, 'impossible');
    // Both pick at once: the computer picks for seat 1 only, and never sees seat 0's pick.
    const m = botMove(s, seededRandom(2))!;
    expect(m.seat).toBe(1);
    s = rules.apply(s, { seat: 1, move: m.move });
    expect(botSeat(s)).toBeNull();
    expect(botMove(s, seededRandom(2))).toBeNull();
  });

  it('a game that is over gets no more computer moves', () => {
    const p = playOut('tictactoe', 'tictactoe', 'impossible', 2);
    expect(versusRules('tictactoe', 2).status(p.state).done).toBe(true);
    expect(botSeat(p.state)).toBeNull();
    expect(botMove(p.state, seededRandom(1))).toBeNull();
  });
});

describe('safety net', () => {
  const real = BOTS.tictactoe!;
  afterEach(() => {
    BOTS.tictactoe = real;
  });
  it('plays a legal move if a computer ever suggests an illegal one or fails', () => {
    const rules = versusRules('tictactoe', 2);
    let s = rules.create(1, 'hard');
    s = rules.apply(s, { move: { cell: 4 } });
    for (const broken of [
      () => ({ cell: 4 }),
      () => ({ cell: 99 }),
      () => null,
      () => {
        throw new Error('boom');
      },
    ]) {
      BOTS.tictactoe = broken;
      const m = botMove(s, seededRandom(3))!;
      expect(m.seat).toBe(1);
      expect(() => rules.apply(s, m)).not.toThrow();
    }
  });
});

describe('plays fair', () => {
  it('Memory: never turns a twin it hasn’t seen, always one it remembers (Impossible)', () => {
    const base: MemoryState = {
      deck: ['A', 'B', 'C', 'D', 'A', 'B', 'C', 'D'],
      matched: Array(8).fill(null),
      flipped: [0],
      shown: [],
      turn: 1,
      scores: [0, 0],
      seenAt: [1, -1, -1, -1, -1, -1, -1, -1],
      turned: 1,
    };
    let twin = 0;
    for (let k = 0; k < 60; k++)
      if ((BOTS.memory!(base, 1, 'impossible', seededRandom(k)) as { card: number }).card === 4)
        twin++;
    // The twin (card 4) is face down and unseen: it is found only by luck (1 in 7).
    expect(twin).toBeLessThan(25);
    const seen = { ...base, seenAt: [1, -1, -1, -1, 0, -1, -1, -1] };
    for (let k = 0; k < 20; k++)
      expect(BOTS.memory!(seen, 1, 'impossible', seededRandom(k))).toEqual({ card: 4 });
  });

  it('Guess the word: solves only when one word from the hint fits what is shown', () => {
    const s: WordState = {
      word: 'PENGUIN',
      hint: 'Animal',
      guessed: [],
      misses: 0,
      turn: 1,
      scores: [0, 0],
      solvedBy: null,
      last: null,
    };
    for (let k = 0; k < 20; k++) {
      const m = BOTS.wordguess!(s, 1, 'impossible', seededRandom(k)) as { solve?: string };
      expect(m.solve).toBeUndefined();
    }
    const nearly = { ...s, guessed: ['P', 'E', 'N', 'G', 'U'] };
    expect(BOTS.wordguess!(nearly, 1, 'impossible', seededRandom(1))).toEqual({ solve: 'PENGUIN' });
  });
});

describe('levels really differ', () => {
  const record = (
    game: string,
    kind: string,
    level: Difficulty,
    n: number,
    player?: Difficulty,
  ) => {
    const r = { won: 0, lost: 0, drawn: 0 };
    for (let k = 0; k < n; k++) {
      const p = playOut(game, kind, level, 100 + k, { player });
      const o = ROOM_RULES[kind]!.outcome(p.state.g as never)!;
      if (o.draw || !o.winners.length) r.drawn++;
      else if (o.winners[0] === 1) r.won++;
      else r.lost++;
    }
    return r;
  };

  it('Rock paper scissors: higher levels learn a player’s habits', () => {
    // A player who cycles rock → paper → scissors, and one who mostly throws rock.
    const habits: ((k: number, rand: () => number) => string)[] = [
      (k) => ['rock', 'paper', 'scissors'][k % 3]!,
      (_k, rand) => (rand() < 0.7 ? 'rock' : rand() < 0.5 ? 'paper' : 'scissors'),
    ];
    for (const habit of habits) {
      const score = (level: Difficulty) => {
        let won = 0;
        for (let g = 0; g < 10; g++) {
          const rules = versusRules('rps', 2);
          const rand = seededRandom(g + 1);
          let s = rules.create(g, level);
          for (let k = 0; !rules.status(s).done; k++) {
            s = rules.apply(s, { seat: 0, move: { pick: habit(k, rand) } });
            if (!rules.status(s).done) s = rules.apply(s, botMove(s, rand)!);
          }
          if (ROOM_RULES.rps!.outcome(s.g as never)!.winners[0] === 1) won++;
        }
        return won;
      };
      expect(score('impossible')).toBeGreaterThan(score('easy'));
      // First to 3 wins, so there are only a few rounds to learn from.
      expect(score('impossible')).toBeGreaterThanOrEqual(6);
    }
  });

  it('Tic-tac-toe: Impossible never loses; perfect play against itself is a draw', () => {
    expect(record('tictactoe', 'tictactoe', 'impossible', 20).lost).toBe(0);
    expect(record('tictactoe', 'tictactoe', 'impossible', 4, 'impossible').drawn).toBe(4);
    // Easy can be beaten by a random player.
    expect(record('tictactoe', 'tictactoe', 'easy', 30).lost).toBeGreaterThan(0);
  });

  for (const [game, kind, n] of [
    ['fourinrow', 'connect4', 6],
    ['dots', 'dots', 6],
    ['memory', 'memory', 10],
    ['wordguess', 'wordguess', 10],
    ['fleet', 'fleet', 10],
    ['checkers', 'checkers', 4],
  ] as const)
    it(`${game}: Hard beats Easy more often than not`, () => {
      // Hard plays seat 1 against Easy (seat 0, moving first).
      const r = record(game, kind, 'hard', n, 'easy');
      expect(r.won, JSON.stringify(r)).toBeGreaterThan(r.lost);
    }, 60_000);
});

describe('several computers at one table', () => {
  for (const game of ['ludo', 'dominoes', 'memory', 'dots'])
    for (const seats of [3, 4])
      it(`${game} with ${seats} players plays to the end`, () => {
        const rules = soloRules(`vs:${game}/${seats}`)!;
        let s = rules.create(77 + seats, 'easy') as VersusState;
        const rand = seededRandom(5);
        for (let i = 0; i < 4000 && !rules.status(s).done; i++) {
          // Seat 0 is played by the same bot; the others through the game's own turn order.
          const m = botMove(s, rand) ?? {
            seat: 0,
            move: computerMove(s.kind, s.g, 0, 'easy', rand),
          };
          s = rules.apply(s, { seat: m.seat, move: m.move, t: i * 1000 }) as VersusState;
        }
        expect(rules.status(s).done).toBe(true);
      });
});

describe('word chain, scramble and Team Sudoku with the computer', () => {
  it('says no to letters that are no word, and takes your word otherwise', () => {
    const rules = versusRules('wordchain');
    let s = rules.create(3, 'hard');
    const { letter } = s.g as { letter: string };
    s = rules.apply(s, { move: { word: `${letter}bcdfgz` }, t: 1000 });
    expect(botMove(s, seededRandom(1))).toEqual({ seat: 1, move: { reject: true } });
    s = rules.apply(s, { seat: 1, move: { reject: true }, t: 2000 });
    expect((s.g as { lives: number[] }).lives).toEqual([2, 3]);
  });
  it('is quicker on every level, and never waits past the clock when you are done', () => {
    const wait = (kind: 'wordchain' | 'scramblebattle', d: Difficulty) =>
      botWait(versusRules(kind).create(9, d), 9, 0);
    for (const kind of ['wordchain', 'scramblebattle'] as const) {
      const all = DIFFICULTIES.map((d) => wait(kind, d));
      expect(all).toEqual([...all].sort((a, b) => b - a));
    }
    const rules = versusRules('scramblebattle');
    const s = rules.create(9, 'beginner');
    const { words, i } = s.g as { words: string[]; i: number };
    const mine = rules.apply(s, { move: { answer: words[i] }, t: 2000 });
    expect(botWait(mine, 9, 2000)).toBeLessThanOrEqual(1500);
  });
  it('Team Sudoku: together you win, watching is not enough', () => {
    const rules = versusRules('teamsudoku');
    const solve = (mine: (k: number) => boolean) => {
      let s = rules.create(4, 'easy');
      for (let k = 0; !rules.status(s).done; k++) {
        const m = botMove(s, seededRandom(k))!;
        s = rules.apply(s, { seat: mine(k) ? 0 : 1, move: m.move, t: k * 1000 });
      }
      return rules.status(s);
    };
    expect(solve(() => false)).toMatchObject({ won: false, score: 0 });
    expect(solve((k) => k % 2 === 0)).toMatchObject({ won: true, score: 100 });
  });
});

describe('words to unscramble', () => {
  it('there are enough on every level', () => {
    for (const d of DIFFICULTIES)
      for (let seed = 0; seed < 20; seed++)
        expect(new Set(scrambleWords(seed, d, 10)).size, d).toBe(10);
  });
});
