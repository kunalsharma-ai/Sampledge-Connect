/**
 * Kitchen Rush: one kitchen, two cooks and the same orders. Boards and stoves are for both; each has a
 * plate of their own. Together they cook for the stars, and who served more is the chef of the day.
 * From above, y down.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js';
import { EVERY, REST, better, duelStart, endRound, gate, less, stick, turnTo, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const KITCHEN = {
  w: 180,
  h: 112,
  /** Where the cooks can walk, and the block in the middle where they can't. */
  x0: 16,
  x1: 164,
  y0: 19,
  y1: 97,
  block: { x: 79, y: 34, w: 22, h: 48 },
  r: 5,
  v: 54,
  dash: 135,
  time: sec(100),
  reach: 15,
  chop: sec(1.6),
  cook: sec(4),
  burn: sec(11),
  wait: sec(40),
  /** Coins of both together for one, two and three stars. */
  stars: [15, 30, 48],
} as const;
/** What can be in a dish, one bit each. */
export const FOOD = { tomato: 1, lettuce: 2, bun: 4, meat: 8 } as const;
/** In a hand: a food, with RAW on top as long as it isn't ready; BURNT; or a plate with its foods. */
export const RAW = 16;
export const BURNT = 32;
export const PLATE = 64;
export const DISHES = [
  { name: 'Salad', has: 3, coins: 5 },
  { name: 'Burger', has: 12, coins: 5 },
  { name: 'Garden burger', has: 14, coins: 8 },
  { name: 'Tomato burger', has: 13, coins: 8 },
] as const;
export type StationKind = 'crate' | 'board' | 'stove' | 'plate' | 'serve';
export interface Station {
  kind: StationKind;
  x: number;
  y: number;
  /** The food in a crate, or whose plate it is, or which board or stove. */
  n: number;
}
export const STATIONS: readonly Station[] = [
  { kind: 'crate', x: 90, y: 40, n: FOOD.tomato },
  { kind: 'crate', x: 90, y: 52, n: FOOD.lettuce },
  { kind: 'crate', x: 90, y: 64, n: FOOD.bun },
  { kind: 'crate', x: 90, y: 76, n: FOOD.meat },
  { kind: 'board', x: 62, y: 9, n: 0 },
  { kind: 'board', x: 118, y: 9, n: 1 },
  { kind: 'stove', x: 30, y: 9, n: 2 },
  { kind: 'stove', x: 150, y: 9, n: 3 },
  { kind: 'plate', x: 7, y: 58, n: 0 },
  { kind: 'plate', x: 173, y: 58, n: 1 },
  { kind: 'serve', x: 90, y: 106, n: 0 },
];
export interface Cook {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  hand: number;
  /** What lies on the own plate. */
  dish: number;
  cool: number;
  /** Steps since something went wrong. */
  oops: number;
}
export interface KitchenState extends DuelState {
  seed: number;
  /** How many orders there were. */
  made: number;
  p: Cook[];
  /** Boards and stoves: what lies there, and for how long. */
  on: [food: number, steps: number][];
  /** Dish and the steps it still waits. */
  orders: [dish: number, left: number][];
}
const one = (i: number): Cook => ({ x: i ? 140 : 40, y: 62, vx: 0, vy: 0, a: i ? Math.PI : 0, hand: 0, dish: 0, cool: 0, oops: 99 }); // prettier-ignore
const order = (seed: number, n: number): [number, number] => [
  // Easy ones first.
  n < 2 ? n : Math.floor(chance((seed % 991) + n * 3, 7) * DISHES.length),
  KITCHEN.wait,
];
/** What is ready on a board or a stove; 0 as long as it isn't. */
export const kitchenReady = (n: number, [food, steps]: readonly [number, number]) =>
  !food ? 0 : n < 2 ? (steps >= KITCHEN.chop ? food : 0) : steps >= KITCHEN.burn ? BURNT : steps >= KITCHEN.cook ? food : 0; // prettier-ignore
/** The thing in front of a cook that Use is for. */
export function kitchenNear(r: Cook, seat: number): Station | null {
  let best: Station | null = null;
  let far = 1e9;
  for (const q of STATIONS) {
    if (q.kind === 'plate' && q.n !== seat) continue;
    // Crates are reached over the edge of the block.
    const d = Math.hypot(q.x - r.x, q.y - r.y) - (q.kind === 'crate' ? 3 : 0);
    if (d < KITCHEN.reach && d < far) {
      far = d;
      best = q;
    }
  }
  return best;
}
const blocked = (x: number, y: number) => {
  const { block: b, r } = KITCHEN;
  return x > b.x - r && x < b.x + b.w + r && y > b.y - r && y < b.y + b.h + r;
};
/** Straight over, without walking into the block. */
const open = (ax: number, ay: number, bx: number, by: number) => {
  for (let k = 1; k < 16; k++)
    if (blocked(ax + ((bx - ax) * k) / 16, ay + ((by - ay) * k) / 16)) return false;
  return true;
};
const CORNERS = [[71, 26], [109, 26], [71, 90], [109, 90]] as const; // prettier-ignore

export const kitchenrush: DuelRules<KitchenState> = {
  create: (score, left, seed = 0) => ({
    ...duelStart(score, left ?? KITCHEN.time),
    round: 1,
    seed,
    made: 3,
    p: [one(0), one(1)],
    on: [[0, 0], [0, 0], [0, 0], [0, 0]],
    orders: [0, 1, 2].map((n) => order(seed, n)),
  }), // prettier-ignore
  step(s, pads) {
    if (!gate(s, null)) return;
    for (const q of s.on) if (q[0]) q[1] += 1;
    s.on.forEach((q, n) => {
      if (n < 2 ? q[0] && q[1] === KITCHEN.chop : q[0] && q[1] === KITCHEN.cook)
        fx(s, 'lap', STATIONS[4 + n]!.x, STATIONS[4 + n]!.y);
      else if (n > 1 && q[0] && q[1] === KITCHEN.burn)
        fx(s, 'burn', STATIONS[4 + n]!.x, STATIONS[4 + n]!.y);
    });
    s.orders.forEach((q, n) => {
      if (--q[1] > 0) return;
      s.orders[n] = order(s.seed, s.made);
      s.made += 1;
    });
    const use = (i: number) => {
      const r = s.p[i]!;
      const q = kitchenNear(r, i);
      if (!q) return;
      const ok = (what: 'tag' | 'crate' | 'land' = 'tag') => fx(s, what, q.x, q.y);
      const no = () => {
        r.oops = 0;
        fx(s, 'wall', q.x, q.y);
      };
      if (q.kind === 'crate') {
        if (r.hand) {
          // Back into its crate.
          if ((r.hand & ~RAW) !== q.n || (r.hand !== FOOD.bun && !(r.hand & RAW))) return no();
          r.hand = 0;
          return ok();
        }
        r.hand = q.n === FOOD.bun ? FOOD.bun : q.n | RAW;
        return ok('crate');
      }
      if (q.kind === 'board' || q.kind === 'stove') {
        const spot = s.on[q.n]!;
        if (!spot[0]) {
          const fits = q.kind === 'board' ? FOOD.tomato | FOOD.lettuce : FOOD.meat;
          if (!(r.hand & RAW) || !(r.hand & fits)) return no();
          s.on[q.n] = [r.hand & ~RAW, 0];
          r.hand = 0;
          return ok('land');
        }
        const done = kitchenReady(q.n, spot);
        if (!done || r.hand) return no();
        r.hand = done;
        s.on[q.n] = [0, 0];
        return ok();
      }
      if (q.kind === 'plate') {
        if (r.hand & PLATE) {
          r.dish = r.hand & 15;
          r.hand = 0;
          return ok('land');
        }
        if (!r.hand) {
          if (!r.dish) return no();
          r.hand = PLATE | r.dish;
          r.dish = 0;
          return ok();
        }
        if (r.hand & (RAW | BURNT) || r.dish & r.hand) return no();
        r.dish |= r.hand;
        r.hand = 0;
        return ok('land');
      }
      const n = s.orders.findIndex(([d]) => DISHES[d]!.has === (r.hand & 15));
      if (!(r.hand & PLATE) || n < 0) return no();
      s.score[i]! += DISHES[s.orders[n]![0]]!.coins;
      r.hand = 0;
      s.orders[n] = order(s.seed, s.made);
      s.made += 1;
      fx(s, 'catch', q.x, q.y);
    };
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      const m = stick(p);
      r.cool = less(r.cool);
      r.oops = Math.min(99, r.oops + 1);
      const fast = r.cool > 48;
      if (p.hit & LIVE_BTN.bolt && !r.cool) {
        r.cool = 60;
        const go = Math.hypot(m.x, m.y) > 0.2 ? Math.atan2(m.y, m.x) : r.a;
        r.vx = Math.cos(go) * KITCHEN.dash;
        r.vy = Math.sin(go) * KITCHEN.dash;
        fx(s, 'dash', r.x, r.y);
      } else if (!fast) {
        r.vx += (m.x * KITCHEN.v - r.vx) * 0.24;
        r.vy += (m.y * KITCHEN.v - r.vy) * 0.24;
      }
      if (Math.hypot(m.x, m.y) > 0.2) r.a = turnTo(r.a, Math.atan2(m.y, m.x), 0.25);
      const nx = clamp(r.x + r.vx / LIVE_HZ, KITCHEN.x0, KITCHEN.x1);
      if (!blocked(nx, r.y)) r.x = nx;
      const ny = clamp(r.y + r.vy / LIVE_HZ, KITCHEN.y0, KITCHEN.y1);
      if (!blocked(r.x, ny)) r.y = ny;
      if (p.hit & LIVE_BTN.guard) {
        // Into the bin: what is in the hand, or else what is on the plate.
        if (r.hand || r.dish) fx(s, 'swish', r.x, r.y);
        if (r.hand) r.hand = 0;
        else r.dish = 0;
      }
    });
    // Who is first when both reach for the same thing changes every step.
    for (const i of s.t % 2 ? [1, 0] : [0, 1]) if ((pads[i] ?? NO_PAD).hit & LIVE_BTN.punch) use(i);
    if (s.left <= 0) endRound(s, better(s.score[0]!, s.score[1]!), false);
  },
  bot(s, seat, k, prev) {
    if (s.phase !== 'play') return REST;
    const every = Math.max(3, EVERY[k]! >> 1);
    if (s.t % every) return { ...prev, b: 0 };
    const me = s.p[seat]!;
    const c = chance(s.t, seat + 21);
    // Stands and thinks.
    if (chance(Math.floor(s.t / 40), seat + 3) < [0.42, 0.3, 0.2, 0.11, 0.05, 0][k]!) return REST;
    const at = (f: (q: Station) => boolean) => STATIONS.filter(f).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0]; // prettier-ignore
    // A button is let go before it is pressed again.
    const bin = { x: 0, y: 0, b: prev.b ? 0 : LIVE_BTN.guard };
    let to: Station | undefined;
    const plate = me.hand & PLATE ? me.hand & 15 : me.dish;
    // Which order: one that still fits what lies there, and is worth it.
    const value = ([d, left]: [number, number]) =>
      (k > 2 ? DISHES[d]!.coins : 0) +
      (DISHES[d]!.has & me.hand & 15 ? 4 : 0) -
      (left < 400 ? 6 : 0);
    const wanted = s.orders
      .filter(([d]) => (plate & ~DISHES[d]!.has) === 0)
      .sort((a, b) => value(b) - value(a));
    const goal = wanted[0] ? DISHES[wanted[0][0]]!.has : 0;
    if (me.hand & PLATE) {
      if (!s.orders.some(([d]) => DISHES[d]!.has === plate))
        to = at((q) => q.kind === 'plate' && q.n === seat); // prettier-ignore
      else to = at((q) => q.kind === 'serve');
    } else if (!goal) return bin;
    else if (me.hand === BURNT) return bin;
    else if (me.hand & RAW) {
      const kind = me.hand & FOOD.meat ? 'stove' : 'board';
      to = at((q) => q.kind === kind && !s.on[q.n]![0]);
      if (!to) {
        // All taken: wait by the nearest, or clear away what burnt.
        to = at((q) => q.kind === kind);
        if (to && c < 0.02 + k * 0.01) return bin;
      }
    } else if (me.hand) {
      if (me.hand & plate || !(me.hand & goal)) return bin;
      to = at((q) => q.kind === 'plate' && q.n === seat);
    } else if (plate === goal) to = at((q) => q.kind === 'plate' && q.n === seat);
    else {
      const miss = goal & ~plate;
      to = at((q) => (q.kind === 'board' || q.kind === 'stove') && (kitchenReady(q.n, s.on[q.n]!) & miss) > 0); // prettier-ignore
      if (!to) {
        const coming = s.on.reduce((n, q) => n | q[0], 0);
        const next = [FOOD.meat, FOOD.tomato, FOOD.lettuce, FOOD.bun].find((f) => f & miss && !(f & coming)); // prettier-ignore
        // A burnt one blocks the stove.
        const black = at((q) => q.kind === 'stove' && kitchenReady(q.n, s.on[q.n]!) === BURNT);
        // Something ready that nobody fetches: away with it, if the place is needed.
        const kind = next === FOOD.meat ? 'stove' : 'board';
        const full = next && next !== FOOD.bun && !at((q) => q.kind === kind && !s.on[q.n]![0]);
        const old = full
          ? at((q) => q.kind === kind && !!kitchenReady(q.n, s.on[q.n]!))
          : undefined;
        to = black ?? old ?? (next ? at((q) => q.kind === 'crate' && q.n === next) : at((q) => (q.kind === 'board' || q.kind === 'stove') && (s.on[q.n]![0] & miss) > 0)); // prettier-ignore
      }
    }
    if (!to) return REST;
    const near = kitchenNear(me, seat);
    if (near === to) {
      const wait = to.kind !== 'crate' && to.kind !== 'plate' && to.kind !== 'serve' && s.on[to.n]![0] && (!kitchenReady(to.n, s.on[to.n]!) || me.hand); // prettier-ignore
      return { x: 0, y: 0, b: prev.b || wait || c > 0.35 + k * 0.13 ? 0 : LIVE_BTN.punch };
    }
    // Round the block: by the corner that makes the shortest way.
    let gx = to.kind === 'crate' ? (me.x < 90 ? 73 : 107) : to.x;
    let gy = to.y;
    if (!open(me.x, me.y, gx, gy)) {
      let best = 1e9;
      for (const [x, y] of CORNERS) {
        if (!open(me.x, me.y, x, y)) continue;
        const d = Math.hypot(x - me.x, y - me.y);
        const way = d + Math.hypot(to.x - x, to.y - y) + (open(x, y, to.x, to.y) ? 0 : 60);
        // Standing in it: on to the next.
        if (d < 3 || way >= best) continue;
        best = way;
        gx = x;
        gy = y;
      }
    }
    const a = Math.atan2(gy - me.y, gx - me.x) + (c - 0.5) * (5 - k) * 0.12;
    const v = [0.55, 0.68, 0.78, 0.87, 0.95, 1][k]!;
    const far = Math.hypot(gx - me.x, gy - me.y);
    return { x: Math.cos(a) * v, y: Math.sin(a) * v, b: k > 2 && far > 55 && !me.cool ? LIVE_BTN.bolt : 0 }; // prettier-ignore
  },
  spots: (s) => s.p,
  pad: (s, i) => {
    const r = s.p[i]!;
    return { x: clamp(r.vx / KITCHEN.v, -1, 1), y: clamp(r.vy / KITCHEN.v, -1, 1), b: 0 };
  },
  reason: (s) => (s.won === null ? 'both served the same' : 'served for more coins'),
};
/** The stars both earned together. */
export const kitchenStars = (s: KitchenState) =>
  KITCHEN.stars.filter((n) => s.score[0]! + s.score[1]! >= n).length;
