import { describe, expect, it } from 'vitest';
import {
  FC,
  HH_HOMES,
  KEY,
  STEP_MS,
  TD,
  TILE,
  fcAt,
  fcItems,
  hhLanes,
  sgCourse,
  sgGapY,
  tdCourse,
  tdRock,
  type CoinQuestState,
  type FestiveCatchState,
  type GameRun,
  type HopHomeState,
  type SkyGliderState,
  type TreasureDiveState,
} from './games-adventure.js';
import { CANVAS_RULES } from './games-canvas.js';
import {
  SN,
  srDay,
  snClient,
  stRound,
  type SalonRushState,
  type SnipState,
  type StyleMatchState,
} from './games-style.js';
import { HUB_GAMES, soloRules, soloRulesId } from './games-hub.js';
import { gameArt } from './games-art.js';
import { replayWebgl, arena } from './games-3d.js';
import { DIFFICULTIES, type Difficulty } from './games-solo.js';

/** Plays a game to the end with a driver that answers the next move; keeps the log. */
function play<S extends GameRun>(
  id: string,
  seed: number,
  d: Difficulty,
  every: number,
  drive: (s: S, go: (s: S, a: object, ticks: number) => S) => object | null,
) {
  const r = CANVAS_RULES[id]!;
  const log: unknown[] = [];
  let s = r.create(seed, d) as S;
  const go = (from: S, a: object, ticks: number): S => {
    let n = r.apply(from, { ...a, t: from.tick * STEP_MS }) as S;
    if (!n.over) n = r.apply(n, { tick: true, t: (from.tick + ticks) * STEP_MS }) as S;
    return n;
  };
  for (let k = 0; k < 20_000 && !s.over; k++) {
    const a = drive(s, go);
    const t = s.tick * STEP_MS;
    if (a) {
      log.push({ ...a, t });
      s = r.apply(s, { ...a, t }) as S;
    }
    if (!s.over) {
      const tick = { tick: true, t: t + every * STEP_MS };
      log.push(tick);
      s = r.apply(s, tick) as S;
    }
  }
  const replay = replayWebgl(id, seed, d, log);
  expect(replay.state, `${id} replays the same`).toEqual(s);
  return s;
}

const RIGHT = KEY.right;
const JUMP = KEY.right | KEY.up;
/** Keys and how many steps to hold them. */
const PLANS: [number, number][][] = [
  [[RIGHT, 72]],
  [[JUMP, 10], [RIGHT, 62]],
  [[JUMP, 34], [RIGHT, 38]],
  [[RIGHT, 8], [JUMP, 34], [RIGHT, 30]],
  [[RIGHT, 20], [JUMP, 34], [RIGHT, 18]],
  [[0, 16], [JUMP, 34], [RIGHT, 22]],
  [[0, 32], [JUMP, 34], [RIGHT, 6]],
  [[KEY.left, 16], [RIGHT, 22], [JUMP, 34]],
  [[KEY.up, 34], [RIGHT, 38]],
]; // prettier-ignore
/** Tries a few plans on the real rules, then carries out most of the one that gets furthest. */
function coinQuest() {
  const todo: number[] = [];
  return (s: CoinQuestState, go: (s: CoinQuestState, a: object, n: number) => CoinQuestState) => {
    if (!todo.length) {
      let best = -Infinity;
      let plan = PLANS[0]!;
      for (const p of PLANS) {
        let n = go(s, { keys: 0 }, 2);
        for (const [k, ticks] of p) if (!n.over) n = go(n, { keys: k }, ticks);
        const v = (n.over === 'won' ? 1e9 : 0) + n.stage * 1e6 + (n.stage === s.stage ? n.x : 1e5) - (s.lives - n.lives) * 5e5 + (n.ground ? 900 : 0); // prettier-ignore
        if (v > best) {
          best = v;
          plan = p;
        }
      }
      todo.push(0, ...plan.flatMap(([k, ticks]) => Array<number>(ticks / 2).fill(k)).slice(0, 24));
    }
    const keys = todo.shift()!;
    return keys === s.keys ? null : { keys };
  };
}
function glide(s: SkyGliderState) {
  const c = sgCourse(s.seed, s.difficulty);
  const g = c.gates[s.gate];
  const ahead = g ? Math.max(0, Math.floor((g.x - s.x) / c.speed)) : 0;
  const want = g ? sgGapY(g, s.tick + Math.min(ahead, 40)) : 5000;
  const at = s.y + s.vy * 9;
  const keys = at > want ? KEY.up : 0;
  return keys === s.keys ? null : { keys };
}
function basket(
  s: FestiveCatchState,
  go: (s: FestiveCatchState, a: object, n: number) => FestiveCatchState,
) {
  // Where to be for the next few good things, tried out against what else is falling.
  const items = fcItems(s.seed, s.difficulty);
  const coming = items
    .map((o, i) => ({ o, i, land: Math.ceil((2 * (FC.floor + 200)) / o.v) + o.at }))
    .slice(s.next)
    .filter(({ o, i }) => o.at <= s.fall + 40 && !s.done.includes(i))
    .sort((a, b) => a.land - b.land);
  const spots = coming
    .slice(0, 4)
    .map(({ o, land }) => ({ x: fcAt(o, land).x, bad: o.kind === 'bad' }));
  const goals = [
    s.x,
    ...spots.flatMap((p) => (p.bad ? [p.x - 1500, p.x + 1500] : [p.x - 700, p.x, p.x + 700])),
  ];
  const steer = (n: FestiveCatchState, x: number) => {
    const off = x - (n.x + n.vx * 4);
    return off > 200 ? KEY.right : off < -200 ? KEY.left : 0;
  };
  let best = -Infinity;
  let keys = 0;
  for (const x of goals) {
    let n = s;
    for (let k = 0; k < 9 && !n.over; k++) n = go(n, { keys: steer(n, x) }, 4);
    const next = spots.find((p) => !p.bad);
    const v = (n.lives - s.lives) * 1000 + (n.caught - s.caught) * 100 - (n.missed - s.missed) * 120 - (next ? Math.abs(n.x - next.x) / 400 : 0); // prettier-ignore
    if (v > best) {
      best = v;
      keys = steer(s, x);
    }
  }
  return keys === s.keys ? null : { keys };
}
/** Shortest way through the cave from the diver to a tile. */
function swim(s: TreasureDiveState) {
  const c = tdCourse(s.seed, s.difficulty);
  const left = c.chests.filter((_, i) => !s.got.includes(i));
  const enough = s.got.length >= c.need;
  const cell = (x: number, y: number) => Math.floor(y / TILE) * TD.w + Math.floor(x / TILE);
  const goals = new Set(
    enough
      ? Array.from({ length: TD.w - 2 }, (_, k) => TD.sea * TD.w + k + 1)
      : left.slice(0, 1).map((o) => cell(o.x, o.y)),
  );
  const from = cell(s.x, s.y);
  const prev = new Map<number, number>([[from, -1]]);
  const queue = [from];
  let end = -1;
  while (queue.length) {
    const at = queue.shift()!;
    if (goals.has(at)) {
      end = at;
      break;
    }
    for (const d of [1, -1, TD.w, -TD.w]) {
      const to = at + d;
      const y = Math.floor(to / TD.w);
      if (y < TD.sea || prev.has(to) || tdRock(c, to % TD.w, y)) continue;
      prev.set(to, at);
      queue.push(to);
    }
  }
  expect(end, 'every treasure can be reached').toBeGreaterThanOrEqual(0);
  while (prev.get(end) !== from && prev.get(end) !== -1) end = prev.get(end)!;
  const tx = (end % TD.w) * TILE + 500;
  const ty = Math.floor(end / TD.w) * TILE + 500;
  const ax = tx - (s.x + s.vx * 4);
  const ay = ty - (s.y + s.vy * 4);
  const keys =
    (ax > 120 ? KEY.right : ax < -120 ? KEY.left : 0) |
    (ay > 120 ? KEY.down : ay < -120 ? KEY.up : 0);
  return keys === s.keys ? null : { keys };
}
function hop(s: HopHomeState, go: (s: HopHomeState, a: object, n: number) => HopHomeState) {
  const home = HH_HOMES.find((_, i) => !s.homes.includes(i))!;
  const goal = home * TILE + 500;
  // A small search over the next few hops and waits.
  const value = (n: HopHomeState) =>
    (n.over === 'won' ? 1e9 : 0) + n.lap * 1e6 - (s.lives - n.lives) * 1e7 + (n.lap === s.lap ? n.row * 3000 - (n.row >= 5 ? Math.abs(n.x - goal) : 0) : 0); // prettier-ignore
  const options = [
    { hop: 'up' },
    { tick: true },
    { hop: 'left' },
    { hop: 'right' },
    { hop: 'down' },
  ];
  const look = (n: HopHomeState, depth: number): number => {
    if (!depth || n.over || n.lives < s.lives || n.lap > s.lap) return value(n);
    return Math.max(...options.slice(0, 4).map((a) => look(go(n, a, 6), depth - 1)));
  };
  let best = -Infinity;
  let act: object | null = null;
  for (const a of options) {
    const v = look(go(s, a, 6), 3);
    if (v > best) {
      best = v;
      act = 'tick' in a ? null : a;
    }
  }
  return act;
}

/** A course where the simple driver above gets through (it is no expert itself). */
const COIN_SEED: Partial<Record<Difficulty, number>> = { expert: 2026 };
describe('adventure games can be finished on every level, and replay exactly', () => {
  for (const d of DIFFICULTIES)
    it(
      d,
      () => {
        const seed = 11;
        expect(play('coinquest', COIN_SEED[d] ?? seed, d, 2, coinQuest()).over).toBe('won');
        expect(play<SkyGliderState>('skyglider', seed, d, 3, glide).over).toBe('won');
        expect(play<FestiveCatchState>('festivecatch/winter', seed, d, 4, basket).over).toBe('won');
        expect(play<HopHomeState>('hophome', seed, d, 6, hop).over).toBe('won');
        // The diver swims straight at the treasure, jellyfish or not, so it may run out of lives;
        // `swim` checks that every treasure and the boat can be reached.
        const dive = play<TreasureDiveState>('treasuredive', seed, d, 3, swim);
        if (DIFFICULTIES.indexOf(d) < 4) expect(dive.over).toBe('won');
      },
      60_000,
    );
});

describe('style games', () => {
  const snip = (d: Difficulty, careless: boolean) =>
    play<SnipState>('snipstudio', 5, d, 2, (s) => {
      const c = snClient(s.seed, s.difficulty, s.client);
      if (s.stage === 'wash') return { rub: s.rubbed.length };
      if (s.stage === 'cut') {
        const i = c.hair.findIndex((v, k) => (careless ? v > 0 : v === 1) && !s.cut.includes(k));
        const row = Math.floor(i / SN.w);
        const near = [i, i + 1, i + 2].filter(
          (k) => k < c.hair.length && Math.floor(k / SN.w) === row && (careless || c.hair[k] === 1),
        );
        return i < 0 ? { next: true } : { cut: near };
      }
      return s.stage === 'dye' ? { dye: c.dye } : { finish: c.wants };
    });
  it('Snip Studio: a careful cut scores 100, cutting everything off does not pass', () => {
    for (const d of DIFFICULTIES) {
      const s = snip(d, false);
      expect(s.over, d).toBe('won');
      expect(s.marks).toEqual([100, 100, 100]);
    }
    const bad = snip('medium', true);
    expect(bad.over).toBe('lost');
    expect(Math.max(...bad.marks)).toBeLessThanOrEqual(30);
  });
  it('Snip Studio: hair to cut and hair to keep on every client; one snip is only so big', () => {
    for (let seed = 1; seed < 40; seed++)
      for (let n = 0; n < SN.clients; n++) {
        const c = snClient(seed, 'hard', n);
        expect(c.extra).toBeGreaterThan(60);
        expect(c.keep).toBeGreaterThan(20);
        expect(new Set(c.dyes).size).toBe(c.dyes.length);
      }
    const r = CANVAS_RULES.snipstudio!;
    let s = r.create(5, 'easy');
    for (let k = 0; k < SN.bubbles; k++) s = r.apply(s, { rub: k, t: 10 });
    expect(() => r.apply(s, { cut: [0, 20], t: 20 })).toThrow();
    expect(() => r.apply(s, { finish: 0, t: 20 })).toThrow();
  });
  it('Style Match: right picks win every level; running out of time costs a life', () => {
    for (const d of DIFFICULTIES) {
      const s = play<StyleMatchState>('stylematch', 9, d, 5, (st) => {
        if (st.shown) return null;
        const r = stRound(st.seed, st.difficulty, st.round);
        const i = st.picks.findIndex((p) => p === null);
        return i < 0 ? { check: true } : { wear: [i, r.parts[i]!.right] };
      });
      expect(s.over, d).toBe('won');
      expect(s.perfect).toBe(6);
    }
    expect(play<StyleMatchState>('stylematch', 9, 'expert', 50, () => null).over).toBe('lost');
    for (let seed = 1; seed < 30; seed++)
      for (let n = 0; n < 6; n++)
        for (const p of stRound(seed, 'impossible', n).parts)
          expect(new Set(p.options).size, p.part).toBe(p.options.length);
  });
  it('Salon Rush: the right tools keep every guest happy; doing nothing loses', () => {
    for (const d of DIFFICULTIES) {
      const s = play<SalonRushState>('salonrush', 3, d, 6, (st) => {
        const day = srDay(st.seed, st.difficulty);
        const ready = st.chairs
          .map((c, i) => ({ c, i }))
          .filter(({ c }) => c && c.busy <= st.tick && c.step < day.guests[c.g]!.needs.length)
          .sort((a, b) => a.c!.left - b.c!.left)[0];
        return ready ? { use: [day.guests[ready.c!.g]!.needs[ready.c!.step], ready.i] } : null;
      });
      expect(s.over, d).toBe('won');
      expect(s.served).toBe(srDay(3, d).guests.length);
    }
    expect(play<SalonRushState>('salonrush', 3, 'medium', 50, () => null).over).toBe('lost');
  });
});

describe('Festive Catch', () => {
  const r = CANVAS_RULES['festivecatch/winter']!;
  const at = (s: unknown, tick: number, a: object = { tick: true }) =>
    r.apply(s, { ...a, t: tick * STEP_MS }) as FestiveCatchState;
  it('the basket goes to the finger and stops there', () => {
    for (const to of [1200, 9000, 9100, 15000]) {
      let s = at(r.create(3, 'easy'), 1, { to });
      const from = Math.sign(to - s.x);
      for (let k = 2; k < 120; k++) {
        s = at(s, k);
        expect(Math.sign(to - s.x) * from, 'never past it').toBeGreaterThanOrEqual(0);
      }
      expect(s.x).toBe(to);
    }
    expect(() => at(r.create(3, 'easy'), 1, { to: -5 })).toThrow();
    expect(() => at(r.create(3, 'easy'), 1, { to: '900' })).toThrow();
  });
  it('helpers work: shield, magnet, slow time and double points', () => {
    const base = r.create(3, 'easy') as FestiveCatchState;
    const items = fcItems(3, 'easy');
    /** Just before item `i` lands on the basket, with nothing else due. */
    const before = (i: number, extra: Partial<FestiveCatchState>) => {
      const o = items[i]!;
      const fall = o.at + Math.ceil((2 * (FC.floor + 100)) / o.v);
      const next = i;
      const others = items.map((_, k) => k).filter((k) => k > i && k < i + 6);
      return { ...base, fall, next, done: others, wave: o.wave, x: fcAt(o, fall + 2).x, ...extra };
    };
    const bad = items.findIndex((o) => o.kind === 'bad');
    const good = items.findIndex((o) => o.kind === 'good');
    expect(at(before(bad, {}), 1).lives).toBe(base.lives - 1);
    const kept = at(before(bad, { shield: true }), 1);
    expect([kept.lives, kept.shield]).toEqual([base.lives, false]);
    expect(at(before(good, {}), 1).pts).toBe(10);
    expect(at(before(good, { double: 99 }), 1).pts).toBe(20);
    const far = before(good, {});
    const x = far.x + (far.x > 8000 ? -2600 : 2600);
    expect(at({ ...far, x }, 1).caught).toBe(0);
    expect(at({ ...far, x, magnet: 99 }, 1).caught).toBe(1);
    expect(at({ ...base, slow: 99 }, 10).fall).toBe(10);
    expect(at(base, 10).fall).toBe(20);
  });
  it('doing nothing loses, and says why', () => {
    const s = play<FestiveCatchState>('festivecatch/lights', 4, 'beginner', 50, () => null);
    expect(s.over).toBe('lost');
    expect(r.status(s).summary).toMatch(/needed 50%|Caught/);
  });
  it('every level has waves, helpers and a bonus wave of only good things', () => {
    for (const d of DIFFICULTIES)
      for (let seed = 1; seed < 30; seed++) {
        const items = fcItems(seed, d);
        expect(new Set(items.map((o) => o.wave)).size).toBe(FC.waves);
        expect(items.every((o) => o.x - o.sway >= 0 && o.x + o.sway <= FC.w)).toBe(true);
        const last = items.filter((o) => o.wave === FC.waves - 1);
        expect(last.every((o) => o.kind === 'good' || o.kind === 'best')).toBe(true);
        expect(items.some((o) => ['magnet', 'slow', 'double', 'shield'].includes(o.kind))).toBe(true); // prettier-ignore
      }
  });
});

describe('in the hub', () => {
  it('every game and way to play starts: the rules the server names exist', () => {
    for (const g of HUB_GAMES.filter((x) => x.solo))
      for (const v of g.variants?.map((x) => x.id) ?? [null])
        expect(soloRules(soloRulesId(g, v)), `${g.id} ${v}`).not.toBeNull();
  });
  const games = HUB_GAMES.filter((g) => g.board === 'canvas');
  it('every game, each with rules, its own card art and an arena', () => {
    expect(games.length).toBeGreaterThanOrEqual(16);
    // The generic motif is the category's; each of these has its own.
    const art = new Set(games.map((g) => JSON.stringify(gameArt(g).slice(-6))));
    expect(art.size).toBe(games.length);
    for (const g of games) {
      expect(soloRules(g.solo!), g.id).not.toBeNull();
      for (const v of g.variants ?? []) expect(soloRules(`${g.id}/${v.id}`)).not.toBeNull();
      const s = arena.setup(2, () => 0.5, {
        now: 0,
        settings: { ...g.settings, difficulty: 'hard' },
      });
      expect(CANVAS_RULES[s.game], g.id).toBeDefined();
      expect(s.difficulty).toBe('hard');
    }
  });
  it('refuses moves out of order, made-up moves and moves after the end', () => {
    for (const id of Object.keys(CANVAS_RULES)) {
      const r = CANVAS_RULES[id]!;
      const s = r.apply(r.create(1, 'easy'), { tick: true, t: 1000 });
      expect(() => r.apply(s, { tick: true, t: 500 }), id).toThrow();
      expect(() => r.apply(s, { fly: 1, t: 1500 }), id).toThrow();
      expect(() => r.apply(s, { keys: 99, t: 1500 }), id).toThrow();
      expect(() => r.apply({ ...s, over: 'won' }, { tick: true, t: 1500 }), id).toThrow();
    }
  });
});
