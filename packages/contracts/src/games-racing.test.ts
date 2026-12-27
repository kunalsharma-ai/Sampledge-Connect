import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { KEY, STEP_MS } from './games-adventure.js';
import { CANVAS_RULES } from './games-canvas.js';
import {
  RACES,
  RACE_IDS,
  RACE_SKIES,
  RC_SEG,
  rcAt,
  rcRoad,
  type RaceId,
  type RaceState,
} from './games-racing.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';

/** A steady driver: looks ahead, keeps to the open side, brakes for sharp bends, uses nitro. */
export function driver(s: RaceState): number {
  const r = RACES[s.race];
  const road = rcRoad(s);
  const bend = rcAt(road, 'bend', s.z + s.v * 0.5);
  const lanes = Array.from({ length: r.lanes }, (_, k) => ((k + 0.5) / r.lanes) * 2 * r.half - r.half); // prettier-ignore
  let best = -Infinity;
  let goal = 0;
  let danger = 0;
  for (const x of lanes) {
    let v = -Math.abs(x - s.x) * 1.2;
    for (const o of s.cars) {
      const dz = o.z - s.z;
      if (dz < -7) continue;
      const secs = Math.max(0.1, dz - 5) / Math.max(1, s.v - o.v);
      if (secs < 3 && Math.abs(o.x - x) < 2.5) v -= 60 / Math.max(0.3, secs);
      // Don't cut across a car that is beside us on the way there.
      const between = o.x > Math.min(x, s.x) - 1 && o.x < Math.max(x, s.x) + 1;
      if (secs < 0.55 && between && Math.abs(o.x - s.x) > 1.5) v -= 90;
      if (dz > 0 && Math.abs(o.x - s.x) < 2.1 && secs < 1.1) danger = 1;
    }
    for (const o of s.rivals) {
      const dz = o.z - s.z;
      if (dz > 0 && dz < 30 && o.v < s.v + 4 && Math.abs(o.x - x) < 2.4) v -= 90 / Math.max(4, dz);
    }
    for (const [i, o] of road.things.entries()) {
      const dz = o.z - s.z;
      if (dz < 0 || dz > 80 || s.got.includes(i) || Math.abs(o.x - x) > 2.4) continue;
      v += o.k === 'rock' || o.k === 'cone' ? -400 / Math.max(5, dz) : o.k === 'nitro' ? 6 : 1.5;
    }
    if (v > best) [best, goal] = [v, x];
  }
  const push = rcAt(road, 'bend', s.z) * s.v * s.v * 0.34;
  const off = goal - (s.x + s.vx * 0.12) + push * 0.14;
  let keys = off > 0.35 ? KEY.right : off < -0.35 ? KEY.left : 0;
  if (s.race === 'driftpass' && Math.abs(bend) > 0.003 && s.v > 24 && Math.abs(s.x) < r.half * 0.7)
    return (bend > 0 ? KEY.right : KEY.left) | KEY.down;
  if (danger > 0.55 || Math.abs(bend) * s.v * s.v * 0.34 > r.steer * 1.05) keys |= KEY.down;
  else if (s.nitro > 5 && Math.abs(bend) < 0.004 && !danger) keys |= KEY.up;
  return keys;
}
function run(id: string, seed: number, d: Difficulty, drive: (s: RaceState) => number) {
  const r = CANVAS_RULES[id]!;
  const log: object[] = [];
  let s = r.create(seed, d) as RaceState;
  while (!s.over) {
    const t = s.tick * STEP_MS;
    const keys = drive(s);
    if (keys !== s.keys) {
      log.push({ keys, t });
      s = r.apply(s, { keys, t }) as RaceState;
    }
    s = r.apply(s, { tick: true, t: t + 60 }) as RaceState;
  }
  // The server only gets the keys and one last step.
  let again = r.create(seed, d) as RaceState;
  for (const a of log) again = r.apply(again, a) as RaceState;
  again = r.apply(again, { tick: true, t: s.lastT }) as RaceState;
  expect(again).toEqual(s);
  return s;
}

describe('racing', () => {
  it.each(RACE_IDS)('%s: a steady driver can win, and doing nothing never does', (id) => {
    const require = createRequire(import.meta.url);
    const seeds = [3, 77];
    for (const d of ['beginner', 'medium', 'impossible'] as const) {
      const wins = seeds.map((q) => run(id, q, d, driver)).filter((s) => s.over === 'won').length;
      if (d !== 'impossible') expect(wins, `${id} ${d}`).toBe(seeds.length);
    }
    expect(run(id, 5, 'medium', () => 0).over).toBe('lost');
  });
  it('roads close up, start straight and never leave a row without a way through', () => {
    for (const id of RACE_IDS)
      for (const difficulty of DIFFICULTIES) {
        const road = rcRoad({ race: id as RaceId, seed: 11, difficulty });
        expect(road.bend.length * RC_SEG).toBe(RACES[id].lap);
        expect(road.bend.slice(0, 20).every((b) => b === 0)).toBe(true);
        expect(Math.abs(road.high.at(-1)!)).toBeLessThan(0.5);
        const rows = new Map<number, number>();
        for (const o of road.things)
          if (o.k === 'rock' || o.k === 'cone') rows.set(o.z, (rows.get(o.z) ?? 0) + 1);
        for (const n of rows.values()) expect(n).toBeLessThan(RACES[id].lanes);
      }
  });
  it('rain and snow give less grip', () => {
    const slide = (sky: string) => {
      const r = CANVAS_RULES[`cityrace/${sky}`]!;
      let s = r.create(4, 'easy') as RaceState;
      s = r.apply(s, { tick: true, t: 6000 }) as RaceState;
      const x = s.x;
      s = r.apply(s, { keys: KEY.right, t: 6000 }) as RaceState;
      return (r.apply(s, { tick: true, t: 6300 }) as RaceState).x - x;
    };
    expect(slide('rain')).toBeLessThan(slide('day'));
    expect(slide('snow')).toBeLessThan(slide('rain'));
  });
  it('every weather has rules', () => {
    for (const id of RACE_IDS) for (const k of RACE_SKIES) expect(CANVAS_RULES[`${id}/${k.id}`]).toBeTruthy();
  }); // prettier-ignore
});
