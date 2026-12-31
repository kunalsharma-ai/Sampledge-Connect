/**
 * Tower Guard: each one keeps a road of their own. Towers stop what walks down to the castle, and
 * a raid sends some of it to the other side. Ten hearts; who has none left loses.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, fx, sec } from './games-live-base.js';
import { BTN_MORE, EVERY, REST, better, duelStart, endRound, gate, less, nudge, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const TOWER = {
  /** One side; the other one is its mirror. */
  w: 92,
  h: 108,
  road: [[24, -6], [24, 28], [68, 28], [68, 57], [24, 57], [24, 85], [46, 85], [46, 100]], // prettier-ignore
  spots: [[46, 12], [46, 42], [84, 42], [46, 71], [9, 71], [69, 82]], // prettier-ignore
  hearts: 10,
  time: sec(150),
  gold: 130,
  /** Coins a second, without raids. */
  pay: 6,
  most: 999,
  raid: 45,
  raidWait: sec(5),
  wave: sec(11),
  /** Never more than so many on one road. */
  crowd: 10,
} as const;
/** By kind, 1 to 3: arrows, cannon, frost. */
export const TOWER_KINDS = [
  { cost: 0, hit: 0, every: 1, reach: 0, wide: 0 },
  { cost: 50, hit: 5, every: 26, reach: 31, wide: 0 },
  { cost: 80, hit: 11, every: 74, reach: 28, wide: 13 },
  { cost: 65, hit: 3, every: 48, reach: 28, wide: 9 },
] as const;
export const TOWER_TOP = 3;
/** Walker, runner, giant: strength, speed (tenths a step, and when cold), coins, hearts they take. */
export const FOES = [
  { hp: 15, v: [3, 1], coins: 5, hearts: 1 },
  { hp: 10, v: [4, 2], coins: 4, hearts: 1 },
  { hp: 62, v: [2, 1], coins: 14, hearts: 2 },
] as const;
/** How far down the road (tenths), strength left and at first, and the kind plus 4 for every step it stays cold. */
export type Foe = [d: number, hp: number, full: number, kind: number];
export const foeKind = (f: Foe) => f[3] % 4;
export const foeCold = (f: Foe) => f[3] >> 2;
/** Kind, level, steps until the next shot. */
export type Tower = [kind: number, level: number, wait: number];
export interface TowerSide {
  hearts: number;
  gold: number;
  /** Raids sent: each one pays a little for ever. */
  raids: number;
  rest: number;
  at: number;
  wait: number;
  b: Tower[];
  f: Foe[];
  /** On the way in, as kinds. */
  q: number[];
}
export interface TowerState extends DuelState {
  wave: number;
  p: TowerSide[];
}
const legs = TOWER.road.slice(1).map((b, i) => {
  const a = TOWER.road[i]!;
  return { a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]) };
});
/** How long the road is. */
export const TOWER_ROAD = legs.reduce((n, l) => n + l.len, 0);
/** Where on the picture of one side somebody is who has gone `d`. */
export function towerAt(d: number): { x: number; y: number } {
  let left = Math.max(0, d / 10);
  for (const { a, b, len } of legs) {
    if (left <= len) {
      const k = left / len;
      return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k };
    }
    left -= len;
  }
  const e = TOWER.road.at(-1)!;
  return { x: e[0], y: e[1] };
}
export const towerReach = (t: Tower) => TOWER_KINDS[t[0]]!.reach + (t[1] - 1) * 3;
/** What the next level of a tower costs; null when there is none. */
export const towerCost = (t: Tower, kind: number): number | null => {
  if (!t[0]) return TOWER_KINDS[kind]!.cost;
  if (t[0] !== kind || t[1] >= TOWER_TOP) return null;
  return Math.round(TOWER_KINDS[kind]!.cost * (0.6 + t[1] * 0.5));
};
/** The one a tower shoots at: the furthest it can reach. */
export function towerAim(side: TowerSide, n: number): Foe | null {
  const [x, y] = TOWER.spots[n]!;
  const reach = towerReach(side.b[n]!);
  let best: Foe | null = null;
  for (const f of side.f) {
    if (f[0] < 60 || (best && best[0] >= f[0])) continue;
    const p = towerAt(f[0]);
    if (Math.hypot(p.x - x, p.y - y) <= reach) best = f;
  }
  return best;
}
const one = (hearts: number): TowerSide => ({
  hearts,
  gold: TOWER.gold,
  raids: 0,
  rest: 0,
  at: 1,
  wait: 0,
  b: TOWER.spots.map((): Tower => [0, 0, 0]),
  f: [],
  q: [],
});
const strength = (wave: number) => 1 + wave * 0.42 + Math.max(0, wave - 4) ** 2 * 0.2;

export const towerguard: DuelRules<TowerState> = {
  create: (score, left) => ({
    ...duelStart(left === undefined ? [TOWER.hearts, TOWER.hearts] : score, left ?? TOWER.time),
    round: 1,
    // Going on after a break: the roads are empty, and there are coins to build again.
    wave: left === undefined ? 0 : Math.floor((TOWER.time - left) / TOWER.wave),
    p: [0, 1].map((i) => {
      const r = one(left === undefined ? TOWER.hearts : score[i]!);
      if (left !== undefined) r.gold += Math.round(((TOWER.time - left) / LIVE_HZ) * 8);
      return r;
    }),
  }),
  step(s, pads) {
    if (!gate(s, null)) return;
    const spent = TOWER.time - s.left;
    if (spent % TOWER.wave === sec(1)) {
      s.wave += 1;
      const w = s.wave;
      const come = Array.from({ length: Math.min(7, 2 + Math.ceil(w * 0.6)) }, (_, n) =>
        w > 2 && n % 5 === 4 ? 2 : (n + w) % 3 === 2 ? 1 : 0,
      );
      for (const r of s.p) r.q.push(...come);
      fx(s, 'roar', TOWER.w, 0);
    }
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      const flip = (x: number) => (i ? TOWER.w * 2 - x : x);
      r.rest = less(r.rest);
      if (s.left % LIVE_HZ === 0) r.gold = Math.min(TOWER.most, r.gold + TOWER.pay + r.raids);
      const go = nudge(r, p, 13);
      if (go) {
        const [x, y] = TOWER.spots[r.at]!;
        // The nearest spot that way, as it is seen on this side.
        const dx = i ? -go.x : go.x;
        let best = 1e9;
        let to = r.at;
        TOWER.spots.forEach(([a, b], n) => {
          if (n === r.at) return;
          const far = Math.hypot(a - x, b - y);
          const along = ((a - x) * dx + (b - y) * go.y) / far;
          if (along > 0.35 && far / along < best) {
            best = far / along;
            to = n;
          }
        });
        r.at = to;
      }
      const [x, y] = TOWER.spots[r.at]!;
      const want = p.hit & LIVE_BTN.punch ? 1 : p.hit & LIVE_BTN.bolt ? 2 : p.hit & LIVE_BTN.guard ? 3 : 0; // prettier-ignore
      if (want) {
        const t = r.b[r.at]!;
        const cost = towerCost(t, want);
        if (cost !== null && r.gold >= cost) {
          r.gold -= cost;
          r.b[r.at] = [want, t[1] + 1, 0];
          fx(s, t[1] ? 'boost' : 'crate', flip(x), y);
        } else fx(s, 'wall', flip(x), y);
      }
      if (p.hit & BTN_MORE) {
        const o = s.p[1 - i]!;
        if (!r.rest && r.gold >= TOWER.raid) {
          r.gold -= TOWER.raid;
          r.raids += 1;
          r.rest = TOWER.raidWait;
          o.q.push(1, 1, ...(s.wave > 3 ? [2] : [1]));
          fx(s, 'tag', flip(x), y);
        } else fx(s, 'wall', flip(x), y);
      }
      // In they come, one after the other.
      if (r.q.length && r.f.length < TOWER.crowd && s.t % 34 === 0) {
        const kind = r.q.shift()!;
        const hp = Math.round(FOES[kind]!.hp * strength(s.wave));
        r.f.push([0, hp, hp, kind]);
      }
      for (const f of r.f) {
        const cold = foeCold(f);
        f[0] += FOES[foeKind(f)]!.v[cold ? 1 : 0];
        if (cold) f[3] -= 4;
      }
      r.b.forEach((t, n) => {
        if (!t[0]) return;
        t[2] = less(t[2]);
        if (t[2]) return;
        const f = towerAim(r, n);
        if (!f) return;
        const kind = TOWER_KINDS[t[0]]!;
        t[2] = kind.every;
        const hit = Math.round(kind.hit * [1, 1.8, 3][t[1] - 1]!);
        const at = towerAt(f[0]);
        for (const g of r.f) {
          const q = towerAt(g[0]);
          if (g !== f && Math.hypot(q.x - at.x, q.y - at.y) > kind.wide) continue;
          g[1] -= hit;
          if (t[0] === 3) g[3] = foeKind(g) + 4 * (70 + t[1] * 20);
        }
        if (t[0] === 2) fx(s, 'boom', flip(at.x), at.y);
      });
      r.f = r.f.filter((f) => {
        if (f[1] <= 0) {
          r.gold = Math.min(TOWER.most, r.gold + FOES[foeKind(f)]!.coins);
          const at = towerAt(f[0]);
          fx(s, 'hit', flip(at.x), at.y);
          return false;
        }
        if (f[0] < TOWER_ROAD * 10) return true;
        r.hearts = Math.max(0, r.hearts - FOES[foeKind(f)]!.hearts);
        fx(s, 'break', flip(46), 100);
        return false;
      });
    });
    s.score = s.p.map((r) => r.hearts);
    if (s.left > 0 && s.p.every((r) => r.hearts > 0)) return;
    fx(s, 'ko', TOWER.w, 60);
    const [a, b] = s.p as [TowerSide, TowerSide];
    // Level on hearts: who sent more raids was the braver one.
    endRound(s, better(a.hearts, b.hearts) ?? better(a.raids, b.raids), false);
  },
  bot(s, seat, k, prev) {
    if (s.phase !== 'play') return REST;
    if (s.t % (EVERY[k]! + 4)) return { x: 0, y: 0, b: 0 };
    if (prev.b) return REST;
    const me = s.p[seat]!;
    const c = chance(s.t, seat + 31);
    // Slow ones often don't think of it.
    if (c > 0.16 + k * 0.17) return REST;
    // Which spots first, and what goes there.
    const plan: [number, number][] = [[1, 1], [3, 2], [1, 1], [2, 3], [3, 2], [4, 1], [0, 1], [5, 2], [2, 3], [4, 1], [1, 1], [3, 2], [0, 1], [5, 2]]; // prettier-ignore
    const built = TOWER.spots.map(() => 0);
    let next: [number, number] | null = null;
    // Weaker ones put things where little passes by, or build what doesn't help much.
    const every = [1, 2, 2, 3, 5, 99][k]!;
    for (const [i, [n, kind]] of plan.entries()) {
      built[n]! += 1;
      const at = k < 5 && i % every === every - 1 ? [0, 5, 4, 0, 4, 5][n]! : n;
      if (me.b[at]![1] >= built[n]!) continue;
      next = [at, me.b[at]![0] || (k < 3 && i % (every + 1) === 1 ? 3 : kind)];
      break;
    }
    // Now and then something cheap, wherever they happen to stand.
    if (chance(s.t, seat + 91) < [0.5, 0.4, 0.1, 0.06, 0.03, 0][k]!) {
      const kind = 1 + Math.floor(chance(s.t, seat + 13) * 3);
      if ((towerCost(me.b[me.at]!, kind) ?? 1e9) <= me.gold)
        return { x: 0, y: 0, b: [0, LIVE_BTN.punch, LIVE_BTN.bolt, LIVE_BTN.guard][kind]! };
      return { x: chance(s.t, 3) - 0.5 < 0 ? -1 : 1, y: 0, b: 0 };
    }
    // Is the road under control? Then the other one gets some more.
    const deep = me.f.reduce((n, f) => Math.max(n, f[0]), 0) / TOWER_ROAD / 10;
    const strong = me.b.reduce((n, t) => n + t[1], 0);
    const calm = strong >= 3 + s.wave * 0.45 && deep < 0.75;
    if (k > 0 && calm && !me.rest && me.gold >= TOWER.raid && chance(s.t, seat + 77) < 0.35)
      return { x: 0, y: 0, b: BTN_MORE }; // prettier-ignore
    if (!next) return me.gold > 200 && !me.rest ? { x: 0, y: 0, b: BTN_MORE } : REST;
    const cost = towerCost(me.b[next[0]]!, next[1]) ?? 0;
    // And they sit on their coins for a while.
    if (me.gold < cost + [170, 135, 100, 58, 20, 0][k]!) return REST;
    if (me.at === next[0]) return { x: 0, y: 0, b: [0, LIVE_BTN.punch, LIVE_BTN.bolt, LIVE_BTN.guard][next[1]]! }; // prettier-ignore
    // Straight there when that works, else some way round.
    const [ax, ay] = TOWER.spots[me.at]!;
    const [bx, by] = TOWER.spots[next[0]]!;
    const far = Math.hypot(bx - ax, by - ay);
    const off = (chance(s.t, seat + 5) - 0.5) * 1.6;
    const a = Math.atan2((by - ay) / far, (bx - ax) / far) + off * off * Math.sign(off);
    return { x: Math.cos(a) * (seat ? -1 : 1), y: Math.sin(a), b: 0 };
  },
  spots: () => [],
  pad: () => REST,
  reason: (s) =>
    s.won === null
      ? 'both castles stood the same'
      : s.p[0]!.hearts === s.p[1]!.hearts
        ? 'the same hearts, but more raids'
        : 'the castle that stood better',
};
