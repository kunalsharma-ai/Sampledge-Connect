/**
 * Computer opponents for the Games hub (docs/games-hub.md). They run on the player's own
 * device (no load on the server): given the game state, the computer's seat and a difficulty,
 * each returns a legal move. Easy makes mistakes on purpose; Hard looks further ahead. The
 * server still replays the whole game with the same rules before it records a result.
 */
import { chessLegalMoves, chessPlay, type ChessState } from './games-chess.js';
import {
  PARTY_RULES,
  dominoFits,
  ludoMoves,
  type DominoState,
  type FleetState,
  type LudoState,
} from './games-party.js';
import {
  C4_COLS,
  C4_ROWS,
  GAME_RULES,
  RPS_PICKS,
  checkersMoves,
  type CheckersState,
  type DotsState,
  type MemoryState,
  type RpsState,
  type TicTacToeState,
  type WordState,
} from './games-rules.js';
import { byLevel, difficultyRank, type Difficulty } from './games-solo.js';

export type Bot = (state: any, seat: number, level: Difficulty, rand: () => number) => unknown;
import { STRATEGY_BOTS } from './games-strategy.js';

const any = <T>(xs: T[], rand: () => number): T => xs[Math.floor(rand() * xs.length)]!;
/** Chance of playing a random legal move instead of the best one. */
const slip = (level: Difficulty) => byLevel(level, 0.6, 0.45, 0.12, 0, 0, 0);
/** Beginner and Easy computers play loosely. */
const loose = (level: Difficulty) => difficultyRank(level) <= 1;

// ---------------------------------------------------------------- Tic-tac-toe

const TTT = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];
function tttScore(cells: (number | null)[], me: number, turn: number, depth: number): number {
  for (const l of TTT) {
    const v = cells[l[0]!];
    if (v !== null && v !== undefined && l.every((i) => cells[i] === v))
      return v === me ? 10 - depth : depth - 10;
  }
  const free = cells.map((c, i) => (c === null ? i : -1)).filter((i) => i >= 0);
  if (!free.length) return 0;
  const scores = free.map((i) => {
    cells[i] = turn;
    const s = tttScore(cells, me, 1 - turn, depth + 1);
    cells[i] = null;
    return s;
  });
  return turn === me ? Math.max(...scores) : Math.min(...scores);
}
const tictactoe: Bot = (s: TicTacToeState, seat, level, rand) => {
  const free = s.cells.map((c, i) => (c === null ? i : -1)).filter((i) => i >= 0);
  if (rand() < slip(level) + (loose(level) ? 0.15 : 0)) return { cell: any(free, rand) };
  const cells = [...s.cells];
  let best = -Infinity;
  let picks: number[] = [];
  for (const i of free) {
    cells[i] = seat;
    const v = tttScore(cells, seat, 1 - seat, 1);
    cells[i] = null;
    if (v > best) {
      best = v;
      picks = [i];
    } else if (v === best) picks.push(i);
  }
  return { cell: any(picks, rand) };
};

// ---------------------------------------------------------------- Four in a row

function c4Drop(cells: number[], col: number, who: number): number {
  for (let r = C4_ROWS - 1; r >= 0; r--) {
    const i = r * C4_COLS + col;
    if (cells[i] === -1) {
      cells[i] = who;
      return i;
    }
  }
  return -1;
}
function c4Wins(cells: number[], i: number): boolean {
  const who = cells[i];
  const r0 = Math.floor(i / C4_COLS);
  const c0 = i % C4_COLS;
  for (const [dr, dc] of [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ] as const) {
    let n = 1;
    for (const sgn of [1, -1]) {
      let r = r0 + dr * sgn;
      let c = c0 + dc * sgn;
      while (r >= 0 && r < C4_ROWS && c >= 0 && c < C4_COLS && cells[r * C4_COLS + c] === who) {
        n++;
        r += dr * sgn;
        c += dc * sgn;
      }
    }
    if (n >= 4) return true;
  }
  return false;
}
function c4Eval(cells: number[], me: number): number {
  let score = 0;
  for (let r = 0; r < C4_ROWS; r++) if (cells[r * C4_COLS + 3] === me) score += 3;
  const lines: [number, number][] = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  for (let r = 0; r < C4_ROWS; r++)
    for (let c = 0; c < C4_COLS; c++)
      for (const [dr, dc] of lines) {
        const er = r + dr * 3;
        const ec = c + dc * 3;
        if (er < 0 || er >= C4_ROWS || ec < 0 || ec >= C4_COLS) continue;
        let mine = 0;
        let theirs = 0;
        for (let k = 0; k < 4; k++) {
          const v = cells[(r + dr * k) * C4_COLS + c + dc * k];
          if (v === me) mine++;
          else if (v !== -1) theirs++;
        }
        if (mine && !theirs) score += mine === 3 ? 6 : mine === 2 ? 2 : 0;
        if (theirs && !mine) score -= theirs === 3 ? 8 : theirs === 2 ? 2 : 0;
      }
  return score;
}
function c4Search(
  cells: number[],
  depth: number,
  alpha: number,
  beta: number,
  who: number,
  me: number,
): number {
  const order = [3, 2, 4, 1, 5, 0, 6];
  let moved = false;
  for (const col of order) {
    const i = c4Drop(cells, col, who);
    if (i < 0) continue;
    moved = true;
    let v: number;
    if (c4Wins(cells, i)) v = who === me ? 10_000 + depth : -10_000 - depth;
    else if (depth <= 1) v = c4Eval(cells, me);
    else v = c4Search(cells, depth - 1, alpha, beta, 1 - who, me);
    cells[i] = -1;
    if (who === me) {
      if (v > alpha) alpha = v;
    } else if (v < beta) beta = v;
    if (alpha >= beta) break;
  }
  if (!moved) return 0;
  return who === me ? alpha : beta;
}
const connect4: Bot = (s, seat, level, rand) => {
  const cells = (s.cells as (number | null)[]).map((v) => (v === null ? -1 : v));
  const cols = Array.from({ length: C4_COLS }, (_, c) => c).filter((c) => cells[c] === -1);
  if (rand() < slip(level)) return { col: any(cols, rand) };
  const depth = byLevel(level, 1, 2, 4, 6, 7, 8);
  let best = -Infinity;
  let picks: number[] = [];
  for (const col of cols) {
    const i = c4Drop(cells, col, seat);
    const v = c4Wins(cells, i)
      ? 100_000
      : c4Search(cells, depth - 1, -Infinity, Infinity, 1 - seat, seat);
    cells[i] = -1;
    if (v > best) {
      best = v;
      picks = [col];
    } else if (v === best) picks.push(col);
  }
  return { col: any(picks, rand) };
};

// ---------------------------------------------------------------- Chess

const VALUE: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
function chessEval(s: ChessState, me: 'w' | 'b'): number {
  if (s.result) return s.result.winner === null ? 0 : s.result.winner === me ? 100_000 : -100_000;
  let v = 0;
  s.board.forEach((p, i) => {
    if (!p) return;
    const lower = p.toLowerCase();
    const r = Math.floor(i / 8);
    const c = i % 8;
    const centre = 3.5 - Math.max(Math.abs(3.5 - r), Math.abs(3.5 - c));
    let val =
      VALUE[lower]! +
      (lower === 'n' || lower === 'b' ? centre * 8 : lower === 'p' ? centre * 3 : 0);
    if (lower === 'p') val += (p === 'P' ? 6 - r : r - 1) * 6;
    v += (p === p.toUpperCase() ? 'w' : 'b') === me ? val : -val;
  });
  return v;
}
function chessSearch(
  s: ChessState,
  depth: number,
  alpha: number,
  beta: number,
  me: 'w' | 'b',
  budget: { n: number },
): number {
  if (depth === 0 || s.result || budget.n <= 0) return chessEval(s, me);
  const moves = chessLegalMoves(s).sort(
    (a, b) => (s.board[b.to] ? 1 : 0) - (s.board[a.to] ? 1 : 0),
  );
  const maxi = s.turn === me;
  for (const m of moves) {
    budget.n--;
    const v = chessSearch(
      chessPlay(s, { ...m, promotion: m.promotion ?? 'q' }),
      depth - 1,
      alpha,
      beta,
      me,
      budget,
    );
    if (maxi) alpha = Math.max(alpha, v);
    else beta = Math.min(beta, v);
    if (alpha >= beta) break;
  }
  return maxi ? alpha : beta;
}
const chess: Bot = (s: ChessState, _seat, level, rand) => {
  const moves = chessLegalMoves(s);
  if (!moves.length) return null;
  if (rand() < slip(level)) {
    const m = any(moves, rand);
    return { from: m.from, to: m.to, promotion: 'q' };
  }
  const depth = byLevel(level, 1, 1, 2, 3, 3, 3);
  // Node budgets keep a reply to a couple of seconds on a phone; Expert and Impossible search
  // more of the tree and never pick a weaker move at random.
  const budget = { n: byLevel(level, 3_000, 6_000, 6_000, 25_000, 30_000, 36_000) };
  const noise = difficultyRank(level) >= 4 ? 0 : 4;
  let best = -Infinity;
  let picks: typeof moves = [];
  for (const m of moves) {
    const v =
      chessSearch(
        chessPlay(s, { ...m, promotion: m.promotion ?? 'q' }),
        depth - 1,
        -Infinity,
        Infinity,
        s.turn,
        budget,
      ) +
      rand() * noise;
    if (v > best) {
      best = v;
      picks = [m];
    } else if (v === best) picks.push(m);
  }
  const m = any(picks, rand);
  return { from: m.from, to: m.to, promotion: 'q' };
};

// ---------------------------------------------------------------- Checkers

const ckRules = GAME_RULES.checkers;
function ckEval(s: CheckersState, me: number): number {
  if (s.winner !== null) return s.winner === me ? 10_000 : -10_000;
  let v = 0;
  for (const p of s.board) {
    if (!p) continue;
    const owner = p.toLowerCase() === 'a' ? 0 : 1;
    const val = p === p.toUpperCase() ? 170 : 100;
    v += owner === me ? val : -val;
  }
  return v;
}
function ckSearch(
  s: CheckersState,
  depth: number,
  alpha: number,
  beta: number,
  me: number,
  budget: { n: number },
): number {
  if (depth === 0 || s.winner !== null || s.draw || budget.n <= 0) return ckEval(s, me);
  const moves = checkersMoves(s);
  const maxi = s.turn === me;
  for (const m of moves) {
    budget.n--;
    const v = ckSearch(
      ckRules.play(s, s.turn, { from: m.from, to: m.to }),
      depth - 1,
      alpha,
      beta,
      me,
      budget,
    );
    if (maxi) alpha = Math.max(alpha, v);
    else beta = Math.min(beta, v);
    if (alpha >= beta) break;
  }
  return maxi ? alpha : beta;
}
const checkers: Bot = (s: CheckersState, seat, level, rand) => {
  const moves = checkersMoves(s);
  if (!moves.length) return null;
  if (rand() < slip(level)) {
    const m = any(moves, rand);
    return { from: m.from, to: m.to };
  }
  const depth = byLevel(level, 1, 2, 4, 6, 7, 8);
  const budget = { n: byLevel(level, 20_000, 20_000, 20_000, 20_000, 40_000, 60_000) };
  let best = -Infinity;
  let picks: typeof moves = [];
  for (const m of moves) {
    const v = ckSearch(
      ckRules.play(s, seat, { from: m.from, to: m.to }),
      depth - 1,
      -Infinity,
      Infinity,
      seat,
      budget,
    );
    if (v > best) {
      best = v;
      picks = [m];
    } else if (v === best) picks.push(m);
  }
  const m = any(picks, rand);
  return { from: m.from, to: m.to };
};

// ---------------------------------------------------------------- Dots and boxes

function dotsSides(s: DotsState, b: number): number {
  const z = s.size;
  const r = Math.floor(b / z);
  const c = b % z;
  return [
    s.h[r * z + c],
    s.h[(r + 1) * z + c],
    s.v[r * (z + 1) + c],
    s.v[r * (z + 1) + c + 1],
  ].filter((x) => x !== null).length;
}
function dotsBoxesOf(s: DotsState, kind: 'h' | 'v', i: number): number[] {
  const z = s.size;
  if (kind === 'h') {
    const r = Math.floor(i / z);
    const c = i % z;
    return [r > 0 ? (r - 1) * z + c : -1, r < z ? r * z + c : -1].filter((b) => b >= 0);
  }
  const r = Math.floor(i / (z + 1));
  const c = i % (z + 1);
  return [c > 0 ? r * z + c - 1 : -1, c < z ? r * z + c : -1].filter((b) => b >= 0);
}
const dots: Bot = (s: DotsState, _seat, level, rand) => {
  const free: { kind: 'h' | 'v'; i: number }[] = [
    ...s.h.map((x, i) => (x === null ? { kind: 'h' as const, i } : null)),
    ...s.v.map((x, i) => (x === null ? { kind: 'v' as const, i } : null)),
  ].filter((x): x is { kind: 'h' | 'v'; i: number } => !!x);
  if (rand() < slip(level)) return any(free, rand);
  const closes = free.filter((m) => dotsBoxesOf(s, m.kind, m.i).some((b) => dotsSides(s, b) === 3));
  if (closes.length) return any(closes, rand);
  const safe = free.filter((m) => dotsBoxesOf(s, m.kind, m.i).every((b) => dotsSides(s, b) < 2));
  if (safe.length && !loose(level)) return any(safe, rand);
  // Give away as little as possible.
  const cost = (m: { kind: 'h' | 'v'; i: number }) =>
    dotsBoxesOf(s, m.kind, m.i).filter((b) => dotsSides(s, b) === 2).length;
  const least = Math.min(...free.map(cost));
  return any(
    free.filter((m) => cost(m) === least),
    rand,
  );
};

// ---------------------------------------------------------------- Rock paper scissors

const rps: Bot = (s: RpsState, seat, level, rand) => {
  if (loose(level) || !s.rounds.length) return { pick: any([...RPS_PICKS], rand) };
  // Counter what the other player picks most (never peeks at this round).
  const theirs = s.rounds.map((r) => r.picks[1 - seat]!);
  const counts = RPS_PICKS.map((p) => theirs.filter((x) => x === p).length);
  const likely = RPS_PICKS[counts.indexOf(Math.max(...counts))]!;
  const counter = { rock: 'paper', paper: 'scissors', scissors: 'rock' } as const;
  return {
    pick:
      rand() < byLevel(level, 0, 0, 0.5, 0.75, 0.85, 0.95)
        ? counter[likely]
        : any([...RPS_PICKS], rand),
  };
};

// ---------------------------------------------------------------- Memory match

const memory: Bot = (s: MemoryState, _seat, level, rand) => {
  const open = s.matched
    .map((m, i) => (m === null ? i : -1))
    .filter((i) => i >= 0 && !s.flipped.includes(i));
  const recall = byLevel(level, 0.1, 0.2, 0.5, 0.85, 0.95, 1);
  if (s.flipped.length === 1) {
    const first = s.flipped[0]!;
    const twin = open.find((i) => s.deck[i] === s.deck[first]);
    if (twin !== undefined && rand() < recall) return { card: twin };
    return { card: any(open, rand) };
  }
  // Remembers a pair it has seen (most recently shown ones first).
  const seen = s.shown.filter((i) => s.matched[i] === null);
  for (const a of seen) {
    const twin = open.find((i) => i !== a && s.deck[i] === s.deck[a]);
    if (twin !== undefined && rand() < recall) return { card: a };
  }
  return { card: any(open, rand) };
};

// ---------------------------------------------------------------- Guess the word

const FREQ = 'EARIOTNSLCUDPMHGBFYWKVXZJQ';
const wordguess: Bot = (s: WordState, _seat, level, rand) => {
  const left = FREQ.split('').filter((l) => !s.guessed.includes(l));
  if (loose(level)) return { letter: any(left, rand) };
  const known = [...s.word].filter((l) => s.guessed.includes(l)).length / s.word.length;
  if (
    difficultyRank(level) >= 3 &&
    known >= byLevel(level, 1, 1, 1, 0.75, 0.6, 0.5) &&
    rand() < 0.7
  )
    return { solve: s.word };
  return {
    letter:
      rand() < byLevel(level, 0.7, 0.7, 0.7, 0.9, 0.95, 1)
        ? left[0]!
        : any(left.slice(0, 10), rand),
  };
};

// ---------------------------------------------------------------- Fleet strike

const fleet: Bot = (s: FleetState, seat, level, rand) => {
  if (s.phase === 'place') return { ready: true };
  const shots = s.shots[seat]!;
  const free = shots.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0);
  if (loose(level) && rand() < byLevel(level, 0.8, 0.6, 0, 0, 0, 0))
    return { cell: any(free, rand) };
  const sunk = new Set(s.ships[1 - seat]!.filter((sh) => sh.every((i) => shots[i] === 2)).flat());
  const hits = shots.map((x, i) => (x === 2 && !sunk.has(i) ? i : -1)).filter((i) => i >= 0);
  const near = (i: number) => {
    const r = Math.floor(i / 10);
    const c = i % 10;
    return [
      r > 0 ? i - 10 : -1,
      r < 9 ? i + 10 : -1,
      c > 0 ? i - 1 : -1,
      c < 9 ? i + 1 : -1,
    ].filter((j) => j >= 0 && !shots[j]);
  };
  const targets = [...new Set(hits.flatMap(near))];
  if (targets.length) return { cell: any(targets, rand) };
  // Hunting: a checkerboard pattern finds every ship sooner.
  const pattern =
    difficultyRank(level) >= 3
      ? free.filter((i) => (Math.floor(i / 10) + (i % 10)) % 2 === 0)
      : free;
  return { cell: any(pattern.length ? pattern : free, rand) };
};

// ---------------------------------------------------------------- Ludo

const ludo: Bot = (s: LudoState, seat, level, rand) => {
  if (s.dice === null) return { roll: true };
  const moves = ludoMoves(s, seat, s.dice);
  if (loose(level) || rand() < slip(level)) return { token: any(moves, rand) };
  const rules = PARTY_RULES.ludo;
  let best = -Infinity;
  let pick = moves[0]!;
  for (const t of moves) {
    const before = s.tokens.map((x) => [...x]);
    const after = rules.play(s, seat, { token: t });
    let v = 0;
    after.tokens.forEach((toks, k) => {
      if (k === seat) return;
      toks.forEach((p, j) => {
        if (p === -1 && before[k]![j]! >= 0) v += 60; // captured
      });
    });
    const p0 = s.tokens[seat]![t]!;
    const p1 = after.tokens[seat]![t]!;
    if (p0 < 0) v += 40; // leaves base
    if (p1 === 56) v += 50;
    if (p1 > 50) v += 20; // safe in the home column
    v += p1 * 0.5;
    if (v > best) {
      best = v;
      pick = t;
    }
  }
  return { token: pick };
};

// ---------------------------------------------------------------- Dominoes

const dominoes: Bot = (s: DominoState, seat, level, rand) => {
  const hand = s.hands[seat]!;
  const playable = hand
    .map((t, i) => ({ t, i, ends: dominoFits(s.line, t) }))
    .filter((x) => x.ends.length);
  if (!playable.length) return s.bone.length ? { draw: true } : { pass: true };
  const choice = loose(level)
    ? any(playable, rand)
    : playable.sort((a, b) => b.t[0] + b.t[1] - (a.t[0] + a.t[1]))[0]!;
  return { tile: choice.i, end: choice.ends[0] };
};

/** Games you can play against the computer, and its move-maker. */
export const BOTS: Record<string, Bot> = {
  ...STRATEGY_BOTS,
  tictactoe,
  connect4,
  chess,
  checkers,
  dots,
  rps,
  memory,
  wordguess,
  fleet,
  ludo,
  dominoes,
};
