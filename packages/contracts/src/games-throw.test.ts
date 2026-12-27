import { describe, expect, it } from 'vitest';
import { KEY, STEP_MS, type GameRun } from './games-adventure.js';
import { CANVAS_RULES } from './games-canvas.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';
import {
  BAG,
  HOOP,
  RALLY,
  bagBoard,
  bagThrow,
  hoopThrow,
  hoopX,
  type BagState,
  type HoopState,
  type RallyState,
} from './games-throw.js';

type Move = number | object | null;
/** Works out the throw; a real player's hand is less steady, hence `shake`. */
export const hoopBot = (s: HoopState): Move => {
  if (s.ball || s.tick % 40) return null;
  let [best, shot] = [99, { turn: 0, power: 0.5 }];
  for (let power = 0.2; power <= 1; power += 0.004) {
    const v = hoopThrow(0, power);
    const t = (v.vy + Math.sqrt(Math.max(0, v.vy * v.vy - 2 * HOOP.g * (HOOP.y - 1.9)))) / HOOP.g;
    const off = Math.abs(v.vz * t - s.dist);
    if (off >= best) continue;
    const x = hoopX({ difficulty: s.difficulty, tick: s.tick + Math.round(t * 50) });
    [best, shot] = [off, { turn: Math.max(-1, Math.min(1, (x - s.x) / t / hoopThrow(1, power).vx)), power }]; // prettier-ignore
  }
  return { shot };
};
export const bagBot = (s: BagState): Move => {
  if (s.bag || s.tick - s.safe < 30) return null;
  let [best, shot] = [99, { turn: 0, power: 0.5 }];
  const now = bagBoard(s);
  for (let power = 0; power <= 1; power += 0.004) {
    const v = bagThrow(0, power);
    const t = now.z / v.vz;
    const off = Math.abs(1.2 + v.vy * t - (BAG.g * t * t) / 2 - now.y);
    if (off >= best) continue;
    const at = bagBoard({ ...s, tick: s.tick + Math.round(t * 50) });
    const need = (at.x - (at.wind * t * t) / 2) / t;
    [best, shot] = [off, { turn: Math.max(-1, Math.min(1, need / bagThrow(1, power).vx)), power }];
  }
  return { shot };
};
/** Runs to where the ball will come, then plays away from the computer. */
export const rallyBot = (s: RallyState): Move => {
  if (!s.ball || s.by === 0) return Math.abs(s.x) > 0.3 ? (s.x > 0 ? KEY.left : KEY.right) : 0;
  const c = RALLY[s.game];
  const b = s.ball;
  const x = s.game === 'badminton' ? s.land.x : b.x + b.vx * Math.max(0, (-c.you - b.z) / b.vz);
  const [dx, dz] = [x - s.x, s.land.z - s.z];
  let k = dx > 0.2 ? KEY.right : dx < -0.2 ? KEY.left : 0;
  if (s.game === 'badminton') k |= dz > 0.25 ? KEY.up : dz < -0.25 ? KEY.down : 0;
  else k |= KEY.up;
  // In place: lean to the side the computer is not on, just as the ball arrives.
  const soon = s.game === 'badminton' ? b.vy < 0 && b.y < 2 : Math.abs(b.z) > c.you - 0.5;
  if (soon && Math.abs(dx) < 0.4) k = (k & 12) | (s.cx > 0 ? KEY.left : KEY.right);
  return k;
};
export const THROW_BOTS = {
  hoops: hoopBot,
  bullseye: bagBot,
  pingpong: rallyBot,
  badminton: rallyBot,
} as unknown as Record<string, (s: GameRun) => Move>;

function run(id: string, seed: number, d: Difficulty, bot: (s: GameRun) => Move) {
  const r = CANVAS_RULES[id]!;
  const log: object[] = [];
  let s = r.create(seed, d) as GameRun;
  while (!s.over) {
    const t = s.tick * STEP_MS;
    const m = bot(s);
    const act = typeof m === 'number' ? (m === s.keys ? null : { keys: m }) : m;
    if (act) {
      log.push({ ...act, t });
      s = r.apply(s, { ...act, t }) as GameRun;
    }
    s = r.apply(s, { tick: true, t: t + 40 }) as GameRun;
    if (s.tick > 50 * 60 * 20) throw new Error('never ends');
  }
  let again = r.create(seed, d) as GameRun;
  for (const a of log) again = r.apply(again, a) as GameRun;
  again = r.apply(again, { tick: true, t: s.lastT }) as GameRun;
  expect(again).toEqual(s);
  return s;
}

describe('throwing and rallying sports', () => {
  it.each(Object.keys(THROW_BOTS))('%s: can be won, and doing nothing never does', (id) => {
    for (const d of DIFFICULTIES) {
      const runs = [3, 21, 77, 90].map((q) => run(id, q, d, THROW_BOTS[id]!));
      const wins = runs.filter((s) => s.over === 'won').length;
      console.log(id, d, wins, runs.map((s) => `${s.over}/${Math.round(s.tick / 50)}s/${s.pts}/${CANVAS_RULES[id]!.status(s).summary}`).join(' | ')); // prettier-ignore
      expect(wins, `${id} ${d}`).toBeGreaterThan(d === 'beginner' || d === 'easy' ? 2 : 0);
    }
    expect(run(id, 5, 'medium', () => null).over).toBe('lost');
  });
  it('throws that are not throws are refused', () => {
    for (const id of ['hoops', 'bullseye'])
      for (const shot of [null, {}, { turn: 2, power: 0.5 }, { turn: 0, power: NaN }])
        expect(() => CANVAS_RULES[id]!.apply(CANVAS_RULES[id]!.create(1, 'easy'), { shot, t: 0 })).toThrow(); // prettier-ignore
  });
});
