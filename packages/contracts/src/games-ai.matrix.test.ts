import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BOTS,
  BOT_CANDIDATES,
  DIFFICULTIES,
  HUB_GAMES,
  computerMoves,
  ROOM_RULES,
  botMove,
  botSeat,
  seededRandom,
  versusRules,
  type Difficulty,
  type VersusState,
} from './index.js';

/**
 * Strength and reliability matrix for the computer opponents (docs/games-ai.md → Test
 * matrix). Slow, so it runs only on demand:
 *
 *   BOT_MATRIX=out.md [BOT_GAMES=chess,flip] npx vitest run src/games-ai.matrix.test.ts
 *
 * Every game × every level plays whole games against a random player and against the Medium
 * computer (the computer always moves second), and records results, think time, any illegal
 * suggestion the safety net had to replace, and any turn where it had no move.
 */
const OUT = process.env.BOT_MATRIX;
const ONLY = process.env.BOT_GAMES?.split(',');
const HEAVY = new Set(['chess', 'connect4', 'checkers', 'flip', 'seedsow']);

function legalMoves(s: VersusState, seat: number) {
  const rules = ROOM_RULES[s.kind]!;
  return (BOT_CANDIDATES[s.kind]!(s.g, seat) ?? []).filter((m) => {
    try {
      rules.play(s.g as never, seat, m);
      return true;
    } catch {
      return false;
    }
  });
}

interface Row {
  w: number;
  d: number;
  l: number;
  ms: number[];
  illegal: number;
  stuck: number;
  rounds: number;
}
function series(kind: string, level: Difficulty, n: number, player: Difficulty | 'random'): Row {
  const row: Row = { w: 0, d: 0, l: 0, ms: [], illegal: 0, stuck: 0, rounds: 0 };
  const vr = versusRules(kind as never, 2);
  const rules = ROOM_RULES[kind]!;
  for (let k = 0; k < n; k++) {
    const rand = seededRandom(9000 + k * 31);
    let s = vr.create(500 + k, level);
    for (let step = 0; step < 4000 && !vr.status(s).done; step++) {
      const seat = botSeat(s);
      let a: { seat?: number; move?: unknown; t: number; tick?: boolean };
      if (seat === null && !rules.toMove(s.g as never).length)
        a = { tick: true, t: rules.deadline!(s.g as never)! };
      else if (seat === null) {
        const move =
          player === 'random'
            ? (legalMoves(s, 0)[Math.floor(rand() * legalMoves(s, 0).length)] ?? null)
            : BOTS[kind]!(s.g, 0, player, rand);
        a = { move, t: step };
      } else {
        // What the computer suggests, and whether the rules accept it as it is.
        const probe = seededRandom(step + k);
        try {
          rules.play(s.g as never, seat, BOTS[kind]!(s.g, seat, level, probe));
        } catch {
          row.illegal++;
        }
        const at = performance.now();
        const m = botMove(s, rand);
        row.ms.push(performance.now() - at);
        if (!m) {
          row.stuck++;
          break;
        }
        a = { seat: m.seat, move: m.move, t: step };
      }
      s = vr.apply(s, a);
    }
    const o = rules.outcome(s.g as never);
    if (!o) row.stuck++;
    else if (o.draw || !o.winners.length) row.d++;
    else if (o.winners[0] === 1) row.w++;
    else row.l++;
    row.rounds++;
  }
  return row;
}

const pct = (r: Row) => Math.round((100 * (r.w + r.d / 2)) / Math.max(1, r.rounds));
const wdl = (r: Row) => `${r.w}-${r.d}-${r.l} (${pct(r)}%)`;

describe.skipIf(!OUT)('computer strength matrix', () => {
  for (const g of HUB_GAMES.filter(computerMoves)) {
    if (ONLY && !ONLY.includes(g.id)) continue;
    it(
      g.id,
      () => {
        const kind = g.room!;
        const lines = [
          `### ${g.title} (\`${g.id}\`)`,
          '',
          '| Level | vs random player W-D-L (score) | vs Medium computer W-D-L (score) | Avg think | Slowest | Illegal suggestions | Stuck turns |',
          '| --- | --- | --- | --- | --- | --- | --- |',
        ];
        for (const level of DIFFICULTIES) {
          const top = HEAVY.has(kind) && (level === 'expert' || level === 'impossible');
          const n = HEAVY.has(kind) ? (top ? 4 : 8) : 24;
          const a = series(kind, level, n, 'random');
          const b = series(kind, level, n, 'medium');
          const ms = [...a.ms, ...b.ms];
          const avg = ms.reduce((x, y) => x + y, 0) / Math.max(1, ms.length);
          lines.push(
            `| ${level} | ${wdl(a)} | ${wdl(b)} | ${avg.toFixed(0)} ms | ${Math.max(...ms).toFixed(0)} ms | ${a.illegal + b.illegal} | ${a.stuck + b.stuck} |`,
          );
          expect(a.stuck + b.stuck, `${g.id} ${level}`).toBe(0);
        }
        appendFileSync(OUT!, lines.join('\n') + '\n\n');
      },
      3_600_000,
    );
  }
});
