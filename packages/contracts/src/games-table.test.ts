import { describe, expect, it } from 'vitest';
import { STEP_MS, type GameRun } from './games-adventure.js';
import { CANVAS_RULES } from './games-canvas.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';
import {
  GOLF,
  LANE,
  PIN_SPOTS,
  bowlFrames,
  bowlPull,
  bowlScore,
  cuePlan,
  golfCourse,
  golfRoll,
  type BowlState,
  type CueState,
  type Disc,
  type GolfState,
} from './games-table.js';

type Move = object | null;
export const cueBot = (s: CueState): Move => {
  if (s.phase !== 'aim' || s.turn !== 0 || s.tick - s.since < 20) return null;
  const { dx, dy, power, at } = cuePlan(s, 0);
  return { shot: { dx, dy, power, at } };
};
/** Tries shots in its head and plays the one that gets furthest along the way round. */
export const golfBot = (s: GolfState): Move => {
  if (s.phase !== 'aim' || s.tick - s.since < 20) return null;
  const h = golfCourse(s.seed, s.difficulty)[s.hole]!;
  const stops = [...h.way, h.cup];
  const d = (a: { x: number; y: number }, [x, y]: readonly [number, number]) => Math.sqrt((a.x - x) ** 2 + (a.y - y) ** 2); // prettier-ignore
  const seen = (a: { x: number; y: number }, b: readonly [number, number]) =>
    h.walls.every(([x1, y1, x2, y2]) => {
      const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px); // prettier-ignore
      return !(side(a.x, a.y, b[0], b[1], x1, y1) * side(a.x, a.y, b[0], b[1], x2, y2) < 0 && side(x1, y1, x2, y2, a.x, a.y) * side(x1, y1, x2, y2, b[0], b[1]) < 0); // prettier-ignore
    });
  const left = (b: Disc) => {
    let best = 99;
    for (let i = stops.length - 1; i >= 0; i--) {
      if (!seen(b, stops[i]!)) continue;
      let sum = d(b, stops[i]!);
      for (let j = i; j < stops.length - 1; j++) sum += d({ x: stops[j]![0], y: stops[j]![1] }, stops[j + 1]!); // prettier-ignore
      best = Math.min(best, sum);
    }
    return best;
  };
  let [value, shot] = [Infinity, { dx: 1, dy: 0, power: 0.5 }];
  const goals = stops.filter((q) => seen(s.ball, q));
  const angles = Array.from({ length: 36 }, (_, i) => (i / 36) * Math.PI * 2);
  for (const q of goals) for (const e of [-0.04, -0.015, 0, 0.015, 0.04]) angles.push(Math.atan2(q[1] - s.ball.y, q[0] - s.ball.x) + e); // prettier-ignore
  for (const a of angles)
    for (const power of [0.25, 0.4, 0.55, 0.7, 0.9]) {
      const b = { ...s.ball, vx: Math.cos(a) * power * GOLF.max, vy: Math.sin(a) * power * GOLF.max }; // prettier-ignore
      let end = 'go';
      let t = s.tick;
      while (end === 'go' && t < s.tick + 500) end = golfRoll(h, b, ++t);
      const v = end === 'in' ? -1 : end === 'wet' ? 90 : left(b);
      if (v < value) [value, shot] = [v, { dx: Math.cos(a), dy: Math.sin(a), power }];
    }
  return { shot };
};
export const bowlBot = (s: BowlState): Move => {
  if (s.phase !== 'aim' || s.tick - s.since < 20) return null;
  const up = PIN_SPOTS.filter((_, i) => !s.down.includes(i + 1));
  if (up.length === 10)
    return { shot: { dx: -0.0128, dy: -1, power: 0.9, at: 0.5 }, spin: -0.02 - bowlPull(s) };
  const x = up.reduce((a, p) => a + p[0], 0) / up.length;
  return {
    spin: -bowlPull(s),
    shot: { dx: 0, dy: -1, power: 0.8, at: Math.max(-1, Math.min(1, x / LANE.reach)) },
  };
};
export const TABLE_BOTS = {
  pool: cueBot,
  carrom: cueBot,
  minigolf: golfBot,
  bowling: bowlBot,
} as unknown as Record<string, (s: GameRun) => Move>;

function run(id: string, seed: number, d: Difficulty, bot: (s: GameRun) => Move) {
  const r = CANVAS_RULES[id]!;
  const log: object[] = [];
  let s = r.create(seed, d) as GameRun;
  while (!s.over) {
    const t = s.tick * STEP_MS;
    const act = bot(s);
    if (act) {
      log.push({ ...act, t });
      s = r.apply(s, { ...act, t }) as GameRun;
    }
    s = r.apply(s, { tick: true, t: t + 100 }) as GameRun;
    if (s.tick > 60 * 50 * 30) throw new Error('never ends');
  }
  const start = performance.now();
  let again = r.create(seed, d) as GameRun;
  for (const a of log) again = r.apply(again, a) as GameRun;
  again = r.apply(again, { tick: true, t: s.lastT }) as GameRun;
  expect(again).toEqual(s);
  return { s, ms: performance.now() - start };
}

describe('table and lane sports', () => {
  it.each(Object.keys(TABLE_BOTS))(
    '%s: can be won, and doing nothing never does',
    (id) => {
      for (const d of DIFFICULTIES) {
        const runs = [3, 21, 77, 90].map((q) => run(id, q, d, TABLE_BOTS[id]!));
        const wins = runs.filter((x) => x.s.over === 'won').length;
        console.log(id, d, wins, runs.map(({ s, ms }) => `${s.over}/${Math.round(s.tick / 50)}s/${s.pts}/${id === 'minigolf' ? (s as GolfState).card.join('') : id === 'bowling' ? bowlScore((s as BowlState).balls) : (s as CueState).shots}/${ms.toFixed(0)}ms`).join(' ')); // prettier-ignore
        if (d === 'beginner' || d === 'easy') expect(wins, `${id} ${d}`).toBeGreaterThan(1);
      }
      expect(run(id, 5, 'medium', () => null).s.over).toBe('lost');
    },
    120_000,
  );
  it('counts strikes and spares like a real score sheet', () => {
    expect(bowlScore(Array(12).fill(10))).toBe(300);
    expect(bowlScore([10, 3, 4])).toBe(24);
    expect(bowlScore([6, 4, 5, 2])).toBe(22);
    expect(bowlScore(Array(21).fill(5))).toBe(150);
    expect(bowlFrames([10, 3]).map((f) => f.total)).toEqual([null, null]);
  });
  it('shots that are not shots are refused', () => {
    for (const id of Object.keys(TABLE_BOTS)) {
      const s = CANVAS_RULES[id]!.create(1, 'easy');
      for (const shot of [
        null,
        {},
        { dx: 0, dy: 0, power: 1 },
        { dx: 1, dy: 0, power: 2 },
        { dx: NaN, dy: 1, power: 1 },
      ])
        // prettier-ignore
        expect(() => CANVAS_RULES[id]!.apply(s, { shot, t: 0 })).toThrow();
    }
  });
});
