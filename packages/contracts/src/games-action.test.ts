import { describe, expect, it } from 'vitest';
import {
  ACTION_IDS,
  DASH,
  STORM,
  bounceCourse,
  dashCourse,
  ledgeX,
  voyageCourse,
  voyageX,
  type BounceState,
  type DashState,
  type StormState,
  type VoyageState,
} from './games-action.js';
import { KEY, STEP_MS, type GameRun } from './games-adventure.js';
import { CANVAS_RULES } from './games-canvas.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';

type Move = number | object | null;

/** Looks one row ahead, picks the easiest lane and jumps or slides in time. */
export function dashBot(s: DashState): Move {
  const c = dashCourse(s.seed, s.difficulty);
  if (s.fall) return null;
  const pit = c.pits.find((p) => p.z + p.len > s.z);
  const row = c.rows[s.row];
  const dRow = row ? row.z - 0.7 - s.z : 999;
  const dPit = pit ? pit.z - s.z : 999;
  if (dPit < s.v * 0.08 && dPit > -0.5 && s.y <= 0) return { go: 'jump' };
  if (!row || dRow > s.v * 0.95 || dPit < dRow) return null;
  const cost = (i: number) => {
    const b = row.lanes[i]!;
    const far = Math.abs(i - s.lane);
    // Passing through the lane between two counts too.
    return (b === 'pillar' ? 99 : b ? 1.5 : 0) + far;
  };
  const best = [0, 1, 2].sort((a, b) => cost(a) - cost(b))[0]!;
  if (best !== s.lane) return { go: best < s.lane ? 'left' : 'right' };
  const b = row.lanes[s.lane]!;
  if (b === 'low' && dRow < s.v * 0.16 && s.y <= 0) return { go: 'jump' };
  if (b === 'beam' && dRow < s.v * 0.25 && s.slide < 8) return { go: 'slide' };
  return null;
}
const steer = (dx: number, dy: number, slack = 0.35) =>
  (dx > slack ? KEY.right : dx < -slack ? KEY.left : 0) | (dy > slack ? KEY.up : dy < -slack ? KEY.down : 0); // prettier-ignore
export function voyageBot(s: VoyageState): Move {
  const c = voyageCourse(s.seed, s.difficulty);
  const ring = c.things.find((o) => o.k === 'ring' && o.z > s.z);
  const secs = ring ? (ring.z - s.z) / s.v : 1;
  // Along the line of crystals, a little ahead.
  const lead = c.things.find((o) => o.k === 'crystal' && o.z > s.z + s.v * 0.12);
  let [tx, ty] = !ring ? [0, 0] : lead && lead.z < ring.z ? [lead.x, lead.y] : [ring.x, ring.y];
  for (const [i, o] of c.things.entries()) {
    if (o.k !== 'rock' || o.z < s.z - 1 || o.z > s.z + s.v * 0.6 || s.got.includes(i)) continue;
    const ox = voyageX(o, s.tick + ((o.z - s.z) / s.v) * 50);
    if (Math.abs(ox - s.x) < o.r + 1 && Math.abs(o.y - s.y) < o.r + 1 && secs > 0.25)
      [tx, ty] = [s.x + (s.x > ox ? 3 : -3), s.y + (s.y > o.y ? 3 : -3)];
  }
  return steer(tx - s.x - s.vx * 0.12, ty - s.y - s.vy * 0.12);
}
export function bounceBot(s: BounceState): Move {
  const c = bounceCourse(s.seed, s.difficulty);
  // How high this hop still goes, and the best ledge it can come down on.
  const peak = s.y + (s.vy > 0 ? (s.vy * s.vy) / 60 : 0);
  let best = -1;
  let goal = 0;
  for (let i = Math.max(0, s.from - 6); i < c.ledges.length; i++) {
    const o = c.ledges[i]!;
    if (o.y > peak - 0.15) break;
    if (s.gone.includes(i)) continue;
    const fall = Math.sqrt((2 * (peak - o.y)) / 30) + Math.max(0, s.vy) / 30;
    const secs = s.vy > 0 ? fall : (s.vy + Math.sqrt(s.vy * s.vy + 60 * Math.max(0, s.y - o.y))) / 30; // prettier-ignore
    if (o.y > s.y && s.vy <= 0) continue;
    const x = ledgeX(o, s.tick + secs * 50);
    let dx = x - s.x;
    if (dx > 6.4) dx -= 12.8;
    if (dx < -6.4) dx += 12.8;
    if (Math.abs(dx) < 8.2 * secs + o.w * 0.6 && i > best) [best, goal] = [i, dx];
  }
  return steer(goal - s.vx * 0.1, 0, 0.2);
}
export function stormBot(s: StormState): Move {
  let [best, keys] = [-Infinity, 0];
  for (const [dx, dy, k] of [[0, 0, 0], [1, 0, 2], [-1, 0, 1], [0, 1, 8], [0, -1, 4], [0.7, 0.7, 10], [-0.7, 0.7, 9], [0.7, -0.7, 6], [-0.7, -0.7, 5]] as const) {
    let v = 0;
    for (const q of [0.12, 0.3, 0.55, 0.85]) {
      let [x, y] = [s.x + dx * 7.2 * q, s.y + dy * 7.2 * q];
      const out = Math.sqrt(x * x + y * y);
      if (out > STORM.r - 0.5) [x, y] = [(x / out) * (STORM.r - 0.5), (y / out) * (STORM.r - 0.5)];
      v -= (x * x + y * y) * 0.004;
      for (const o of s.things) {
        const [ox, oy, r] =
          o.k === 'bolt' ? [o.x, o.y, s.tick + q * 50 < o.at - 30 ? 0 : STORM.bolt] : o.k === 'rock' ? [o.x + o.vx * q, o.y + o.vy * q, o.r] : [o.x, o.y, 1.6];
        const away = Math.sqrt((x - ox) * (x - ox) + (y - oy) * (y - oy)) - r - 0.6;
        if (r && away < 1.2) v -= (1.2 - away) * 6;
      }
      const gem = s.gems.map((g) => Math.sqrt((g.x - x) * (g.x - x) + (g.y - y) * (g.y - y))).sort((a, b) => a - b)[0];
      if (gem !== undefined) v -= gem * 0.25;
    }
    if (v > best) [best, keys] = [v, k];
  }
  return keys;
} // prettier-ignore
export const ACTION_BOTS = {
  templedash: dashBot,
  starvoyager: voyageBot,
  skybounce: bounceBot,
  stormsurvivor: stormBot,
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
  }
  // The server only gets the moves and one last step.
  let again = r.create(seed, d) as GameRun;
  for (const a of log) again = r.apply(again, a) as GameRun;
  again = r.apply(again, { tick: true, t: s.lastT }) as GameRun;
  expect(again).toEqual(s);
  return s;
}

describe('action games', () => {
  it.each(ACTION_IDS)('%s: a careful player can win, and doing nothing never does', (id) => {
    const seeds = [3, 21, 77];
    for (const d of DIFFICULTIES) {
      const runs = seeds.map((q) => run(id, q, d, ACTION_BOTS[id]!));
      const wins = runs.filter((s) => s.over === 'won').length;
      console.log(id, d, wins, runs.map((s) => `${s.over}/${Math.round(s.tick / 50)}s/${s.lives}/${s.pts}`).join(' ')); // prettier-ignore
      expect(wins, `${id} ${d}`).toBeGreaterThanOrEqual(d === 'beginner' || d === 'easy' ? 3 : 1);
    }
    expect(run(id, 5, 'medium', () => null).over).toBe('lost');
  });
  it('the temple always leaves a lane to get through', () => {
    for (const d of DIFFICULTIES)
      for (const seed of [1, 2, 3])
        for (const r of dashCourse(seed, d).rows)
          expect(r.lanes.some((b) => b !== 'pillar')).toBe(true);
  });
  it('a jump clears every pit at the speed it is met', () => {
    for (const d of DIFFICULTIES) {
      const { pits } = dashCourse(9, d);
      const s = CANVAS_RULES.templedash!.create(9, d) as DashState;
      const air = (2 * DASH.jump) / DASH.gravity;
      for (const p of pits) expect(p.len).toBeLessThan((s.v / 0.8) * 0.7 * air);
    }
  });
});
