import { describe, expect, it } from 'vitest';
import { KEY, STEP_MS, type GameRun } from './games-adventure.js';
import { CANVAS_RULES } from './games-canvas.js';
import {
  ARCHERY,
  BRICK,
  BUBBLE,
  CENTER_IDS,
  MAZE,
  PARK,
  RANGE,
  archerySway,
  bayAt,
  brickAt,
  brickHalf,
  bubbleGroup,
  bubblePath,
  dronePlace,
  flyCourse,
  flyGateY,
  mazeMap,
  mazeXY,
  parkLot,
  rangeX,
  ringGap,
  spaceBoss,
  stackX,
  timingHalf,
  type ArcheryState,
  type BrickState,
  type BubbleState,
  type FlyState,
  type ChaseState,
  type ParkState,
  type RangeState,
  type SpaceState,
  type StackState,
  type TapState,
  type TimingState,
} from './games-center.js';
import {
  isleCompass,
  isleMap,
  isleSteps,
  junglePath,
  peakHint,
  peakPlays,
  peaksDeck,
  vineEnd,
  JUNGLE,
  type IsleState,
  type JungleState,
  type PeaksState,
} from './games-explore.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';

/** Held keys, one move, or nothing. */
type Move = number | object | null;

const bots: Record<string, (s: never) => Move> = {
  /** Under the ball, a little to the side so it flies towards the nearest brick. */
  brickbreak(s: BrickState) {
    const b = s.balls.filter((o) => o.vy > 0).sort((p, q) => q.y - p.y)[0];
    if (!b) return null;
    let x = b.x + (b.vx / b.vy) * (BRICK.paddle - b.y);
    while (x < 0 || x > 800) x = x < 0 ? -x : 1600 - x;
    const i = s.bricks.findLastIndex(Boolean);
    const o = brickAt(i);
    const [dx, dy] = [o.x + 31 - x, BRICK.paddle - o.y];
    const off = Math.max(-0.8, Math.min(0.8, dx / Math.sqrt(dx * dx + dy * dy)));
    return { x: Math.round(Math.max(0, Math.min(800, x - (off / 0.85) * brickHalf(s)))) };
  },
  bubbleshoot(s: BubbleState) {
    if (s.fly) return null;
    let best = { v: -1, x: 400, y: 100 };
    for (let k = -30; k <= 30; k++) {
      const [x, y] = [400 + k * 13, 460 - Math.max(70, 330 - Math.abs(k) * 9)];
      const { to } = bubblePath(s, x, y);
      if (to < 0) continue;
      const n = bubbleGroup(s, to, s.now).length;
      const v = (n >= 3 ? n * 10 : n * 3) + 20 - Math.floor(to / BUBBLE.cols);
      if (v > best.v) best = { v, x, y };
    }
    return s.ax === best.x && s.ay === best.y ? { fire: 1 } : { x: best.x, y: best.y };
  },
  mazechase(s: ChaseState) {
    const m = mazeMap(s.seed, 'easy');
    const id = (c: number, r: number) => r * MAZE.cols + c;
    const start = id(s.me.c + (s.me.p > 0.5 ? s.me.dx : 0), s.me.r + (s.me.p > 0.5 ? s.me.dy : 0));
    const ways = [[-1, 0, 'left'], [1, 0, 'right'], [0, -1, 'up'], [0, 1, 'down']] as const; // prettier-ignore
    // Where a wisp could be before me, on the ways of the maze.
    const soon = new Map<number, number>();
    for (const w of s.power ? [] : s.wisps.filter((o) => o.rest < 40)) {
      const list = [[id(w.c, w.r), 0], [id(w.c + w.dx, w.r + w.dy), 0]]; // prettier-ignore
      for (const [k, n] of list) {
        if (!m.open[k!] || (soon.get(k!) ?? 99) <= n!) continue;
        soon.set(k!, n!);
        for (const [x, y] of ways) list.push([k! + x + y * MAZE.cols, n! + 1]);
      }
    }
    const danger = (k: number, n: number) => (n + 1) * 0.8 + 1 > (soon.get(k) ?? 99);
    const first = new Map<number, string>([[start, '']]);
    const todo = [[start, 0]];
    let safe = '';
    for (const [k, n] of todo) {
      if (n && !s.got.includes(k!)) return { go: first.get(k!) };
      if (n) safe = first.get(k!)!;
      for (const [x, y, go] of ways) {
        const to = k! + x + y * MAZE.cols;
        if (!m.open[to] || first.has(to) || danger(to, n!)) continue;
        first.set(to, first.get(k!) || go);
        todo.push([to, n! + 1]);
      }
    }
    return safe ? { go: safe } : null;
  },
  spacedefend(s: SpaceState) {
    const near = s.bolts.filter((b) => b.y > 270 && b.y < 470 && Math.abs(b.x + b.vx * 20 - s.x) < 44); // prettier-ignore
    if (near.length) {
      const b = near.sort((p, q) => q.y - p.y)[0]!;
      const right = s.x > b.x ? s.x < 740 : s.x < 60;
      return right ? KEY.right : KEY.left;
    }
    const alive = s.drones.flatMap((hp, i) => (hp ? [dronePlace(s, i)] : []));
    const o = alive.sort((p, q) => q.y - p.y || Math.abs(p.x - s.x) - Math.abs(q.x - s.x))[0];
    if (!o) return 0;
    // Where it will be when a shot gets there.
    const dx = o.x - s.x;
    return Math.abs(dx) < (spaceBoss(s) ? 30 : 10) ? 0 : dx > 0 ? KEY.right : KEY.left;
  },
  tapflyer(s: FlyState) {
    const c = flyCourse(s.seed, s.difficulty);
    const g = c.gates[s.gate];
    const y = g ? flyGateY(g, s.tick) : 260;
    return s.y > y + c.gap / 2 - 48 && s.vy > -60 ? { go: 'flap' } : s.on ? null : { go: 'flap' };
  },
  stacktower(s: StackState) {
    const x = stackX(s, s.tick) - s.blocks.at(-1)!.x;
    return Math.abs(x) < 5 ? { go: 'drop' } : null;
  },
  quicktap(s: TapState) {
    const o = s.things.find((t) => t.k !== 'bomb' && s.tick - t.at > 16);
    return o ? { hit: o.i } : null;
  },
  timing(s: TimingState) {
    return ringGap(s.p, s.zone) < timingHalf(s) * 0.6 ? { go: 'stop' } : null;
  },
  /** Along the middle, round the corner, and straight in. */
  parking(s: ParkState) {
    const lot = parkLot(s.seed, s.difficulty, s.lot);
    const b = bayAt(lot.target);
    const up = lot.target < PARK.bays;
    const [bx, by] = [b.x + PARK.w / 2, b.y + PARK.h / 2];
    const way = up ? -1 : 1;
    const stop = Math.abs(by - s.y);
    if (stop < 6 && Math.abs(s.hx) < 0.2) return Math.abs(s.v) < 5 ? 0 : s.v > 0 ? KEY.down : KEY.up;
    // The heading it wants: ahead until the corner, then towards the middle line of the bay.
    const turning = s.x > bx - PARK.radius - 1;
    const wantX = turning ? Math.max(-0.35, Math.min(0.35, (bx - s.x) / 45)) : 1;
    const wantY = turning ? way : Math.max(-0.3, Math.min(0.3, (275 - s.y) / 60));
    const cross = s.hx * wantY - s.hy * wantX;
    const fast = turning ? Math.min(60, 12 + stop * 0.9) : 90;
    return (cross > 0.04 ? KEY.right : cross < -0.04 ? KEY.left : 0) | (s.v < fast ? KEY.up : s.v > fast + 14 ? KEY.down : 0); // prettier-ignore
  }, // prettier-ignore
  archery(s: ArcheryState) {
    if (s.fly) return null;
    const x = Math.round(ARCHERY.x - s.wind);
    if (s.ax !== x || s.ay !== ARCHERY.y) return { x, y: ARCHERY.y };
    const w = archerySway(s, s.tick);
    return Math.abs(w.x) + Math.abs(w.y) < 12 || s.tick - s.from > 400 ? { fire: 1 } : null;
  },
  targetrange(s: RangeState) {
    if (s.fill || s.tick % 14) return null;
    const o = s.things.find((t) => t.k !== 'owl' && rangeX(t, s.tick) > 40 && rangeX(t, s.tick) < 760); // prettier-ignore
    return o ? { x: Math.round(rangeX(o, s.tick)), y: RANGE.rails[o.rail]!, fire: 1 } : null;
  },
  /** Jumps just before what lies there or the water, and lets go when the vine is far out. */
  junglevine(s: JungleState) {
    if (s.vine >= 0) return vineEnd(s, s.vine, s.tick).p > 0.75 && s.tick - s.since < 90 ? { go: 'jump' } : null; // prettier-ignore
    if (!s.ground || s.tick < s.wait) return null;
    const c = junglePath(s.seed, s.difficulty);
    const me = s.d + JUNGLE.x;
    const o = c.things.find((t) => t.x > me && t.k !== 'bird');
    const l = c.land.find((q) => me <= q.to)!;
    return (o && o.x - me < c.speed * 0.42) || (l.to < c.goal && l.to - me < 12)
      ? { go: 'jump' }
      : null;
  },
  /** Knows the map: to the nearest relic round the pits, then home. */
  islandquest(s: IsleState) {
    if (s.tick < s.wait || s.tick % 6) return null;
    const m = isleMap(s.seed, s.difficulty);
    const left = m.relics.filter((i) => !s.found.includes(i));
    const here = isleSteps(m, s.me, m.pits);
    const to = left.sort((p, q) => here[p]! - here[q]!)[0] ?? m.boat;
    const far = isleSteps(m, to, m.pits);
    for (const [go, by] of [['left', -1], ['right', 1], ['up', -16], ['down', 16]] as const)
      if (far[s.me + by]! >= 0 && far[s.me + by]! < far[s.me]!) return { go };
    return null;
  }, // prettier-ignore
  cardpeaks(s: PeaksState) {
    if (s.tick % 40) return null;
    const i = peakHint(s);
    return i >= 0 ? { pick: i } : { go: 'deal' };
  },
};

function run(id: string, seed: number, d: Difficulty, bot: (s: never) => Move) {
  const r = CANVAS_RULES[id]!;
  const log: object[] = [];
  let s = r.create(seed, d) as GameRun;
  let last = '';
  while (!s.over) {
    const t = s.tick * STEP_MS;
    const m = bot(s as never);
    const act = typeof m === 'number' ? (m === s.keys ? null : { keys: m }) : m;
    // A finger that stays where it is sends nothing.
    const same = act && 'x' in act && !('fire' in act) && JSON.stringify(act) === last;
    if (act && !same) {
      last = JSON.stringify(act);
      log.push({ ...act, t });
      s = r.apply(s, { ...act, t }) as GameRun;
    }
    if (!s.over) s = r.apply(s, { tick: true, t: t + STEP_MS }) as GameRun;
  }
  // The server only gets the moves and one last step.
  let again = r.create(seed, d) as GameRun;
  for (const a of log) again = r.apply(again, a) as GameRun;
  if (!again.over) again = r.apply(again, { tick: true, t: s.lastT }) as GameRun;
  expect(again).toEqual(s);
  expect(Number.isInteger(s.pts)).toBe(true);
  return s;
}

describe('games of the Gaming Center', () => {
  it.each(CENTER_IDS)(
    '%s: can be won on every level, and doing nothing never wins',
    (id) => {
      for (const d of DIFFICULTIES) {
        const runs = [3, 21, 77].map((q) => run(id, q, d, bots[id]!));
        const wins = runs.filter((s) => s.over === 'won').length;
        if (process.env.SHOW) console.log(id, d, wins, runs.map((s) => `${s.over}/${Math.round(s.tick / 50)}s/${s.lives}/${s.pts}/${s.coins}`).join(' ')); // prettier-ignore
        expect(wins, `${id} ${d}`).toBeGreaterThanOrEqual(1);
      }
      expect(run(id, 5, 'medium', () => null).over).toBe('lost');
      // Eighteen whole games, each played twice.
    },
    60_000,
  );
  it('refuses moves that do not exist', () => {
    for (const id of CENTER_IDS) {
      const r = CANVAS_RULES[id]!;
      expect(() => r.apply(r.create(1, 'easy'), { fly: 1, t: 0 }), id).toThrow();
      expect(() => r.apply(r.create(1, 'easy'), { x: 1.5, y: -4, t: 0 }), id).toThrow();
    }
  });
  it('every corner of a maze can be reached, and none is a dead end', () => {
    for (let seed = 1; seed < 30; seed++) {
      const m = mazeMap(seed, 'easy');
      const seen = [1 + MAZE.cols];
      for (const k of seen) {
        const next = [k - 1, k + 1, k - MAZE.cols, k + MAZE.cols].filter((n) => m.open[n]);
        expect(next.length).toBeGreaterThan(1);
        for (const n of next) if (!seen.includes(n)) seen.push(n);
      }
      expect(seen.length).toBe(m.lights + 1);
    }
  });
});
