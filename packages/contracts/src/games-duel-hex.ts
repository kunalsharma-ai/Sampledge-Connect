/**
 * Hex Empire: a small land of six-sided fields. Villages and the castle raise soldiers; hold the
 * button and lead them over the border. Take the other castle, or have more land at the end.
 */
import { LIVE_BTN, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js';
import { EVERY, REST, better, duelStart, endRound, gate, less, nudge, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const HEX = {
  cols: 11,
  rows: 8,
  time: sec(100),
  most: 89,
  /** Steps between two soldiers: castle and villages, and all other land. */
  grow: 54,
  slow: sec(9),
  /** Steps from one field to the next. */
  walk: 9,
  call: sec(1.5),
} as const;
export const HEX_CELLS = HEX.cols * HEX.rows;
/** What a field is; `who`: 0, 1, or 2 for nobody. */
export type HexKind = 'land' | 'town' | 'castle' | 'rock';
export interface HexField {
  who: number;
  kind: HexKind;
  men: number;
}
const KINDS: HexKind[] = ['land', 'town', 'castle', 'rock'];
export interface HexState extends DuelState {
  /** Two letters a field: what and whose, and how many soldiers. */
  g: string;
  /** Where each one looks. `led`: steps since they led soldiers. */
  p: { at: number; wait: number; call: number }[];
}
export const hexRead = (g: string): HexField[] =>
  Array.from({ length: HEX_CELLS }, (_, n) => {
    const v = g.charCodeAt(n * 2) - 48;
    return {
      who: v % 3,
      kind: KINDS[Math.floor(v / 3)]!,
      men: menOf(g.charCodeAt(n * 2 + 1) - 35),
    };
  });
/** One letter is left out: it would need a second one on the way. */
const menOf = (v: number) => (v > 57 ? v - 1 : v);
const LETTER = (n: number) => String.fromCharCode(n);
const write = (f: HexField[]) =>
  f.map((q) => LETTER(48 + KINDS.indexOf(q.kind) * 3 + q.who) + LETTER(35 + (q.men >= 57 ? q.men + 1 : q.men))).join(''); // prettier-ignore
/** The field that way, or -1. Every second row stands half a field to the right. */
export function hexNext(at: number, x: number, y: number): number {
  const c = at % HEX.cols;
  const r = Math.floor(at / HEX.cols);
  if (Math.abs(y) < 0.42) {
    const to = c + Math.sign(x);
    return to < 0 || to >= HEX.cols ? -1 : at + Math.sign(x);
  }
  const row = r + Math.sign(y);
  if (row < 0 || row >= HEX.rows) return -1;
  const odd = r % 2;
  // Straight up or down: a zigzag, so one comes back to the same column.
  const col = Math.abs(x) < 0.3 ? c : x > 0 ? c + odd : c - 1 + odd;
  return col < 0 || col >= HEX.cols ? -1 : row * HEX.cols + col;
}
/** Six ways, as a stick. */
export const HEX_WAYS = [[1, 0], [-1, 0], [0.5, 0.86], [-0.5, 0.86], [0.5, -0.86], [-0.5, -0.86]] as const; // prettier-ignore
const HOME = [HEX.cols * 4 + 1, HEX.cols * 3 + HEX.cols - 2] as const;
/** The same land for both, turned round. */
function land(seed: number): HexField[] {
  const f: HexField[] = Array.from({ length: HEX_CELLS }, () => ({ who: 2, kind: 'land', men: 0 }));
  const near = new Set(HOME.flatMap((h) => [h, ...HEX_WAYS.map(([x, y]) => hexNext(h, x, y))]));
  let towns = 0;
  let rocks = 0;
  for (let k = 0; k < 400 && (towns < 4 || rocks < 5); k++) {
    const n = Math.floor(chance(seed + k, 7) * (HEX_CELLS / 2));
    const twin = HEX_CELLS - 1 - n;
    if (near.has(n) || near.has(twin) || f[n]!.kind !== 'land') continue;
    // No two of them side by side: there is always a way round.
    if (HEX_WAYS.some(([x, y]) => f[hexNext(n, x, y)] && f[hexNext(n, x, y)]!.kind !== 'land')) continue;
    if (HEX_WAYS.some(([x, y]) => hexNext(n, x, y) === twin)) continue;
    const town = towns < 4;
    const men = town ? 7 + Math.floor(chance(seed + k, 13) * 5) : 0;
    for (const q of [n, twin]) f[q] = { who: 2, kind: town ? 'town' : 'rock', men };
    if (town) towns += 1;
    else rocks += 1;
  }
  HOME.forEach((h, i) => (f[h] = { who: i, kind: 'castle', men: 8 }));
  return f;
} // prettier-ignore
const owned = (f: HexField[], i: number) => f.filter((q) => q.who === i).length;

/** Leads all but one (or half) from one field to the next. True when they arrive as owners. */
function lead(s: HexState, f: HexField[], i: number, from: number, to: number, half = false) {
  const a = f[from]!;
  const b = f[to]!;
  if (a.who !== i || a.men < 2 || b.kind === 'rock') return false;
  const n = half ? Math.floor(a.men / 2) : a.men - 1;
  a.men -= n;
  if (b.who === i) {
    b.men = Math.min(HEX.most, b.men + n);
    return true;
  }
  if (n <= b.men) {
    b.men -= n;
    fx(s, 'block', to, 0);
    return false;
  }
  b.men = n - b.men;
  const was = b.who;
  b.who = i;
  fx(s, b.kind === 'castle' ? 'ko' : b.kind === 'town' ? 'catch' : was < 2 ? 'slash' : 'land', to, i); // prettier-ignore
  return true;
}

export const hexempire: DuelRules<HexState> = {
  create(score, left, seed = 0) {
    const f = land(seed);
    // Going on after a break: as much land as before, from their own castle on.
    if (left !== undefined)
      score.forEach((n, i) => {
        const all = [HOME[i]!];
        for (let k = 0; k < all.length && owned(f, i) < n; k++)
          for (const [x, y] of HEX_WAYS) {
            const to = hexNext(all[k]!, x, y);
            if (to < 0 || f[to]!.who !== 2 || f[to]!.kind === 'rock' || owned(f, i) >= n) continue;
            f[to]!.who = i;
            f[to]!.men = 3;
            all.push(to);
          }
      });
    return {
      ...duelStart([owned(f, 0), owned(f, 1)], left ?? HEX.time),
      round: 1,
      g: write(f),
      p: HOME.map((at) => ({ at, wait: 0, call: 0 })),
    };
  },
  step(s, pads) {
    if (!gate(s, null)) return;
    const f = hexRead(s.g);
    const spent = HEX.time - s.left;
    for (const q of f)
      if (q.who < 2 && q.men < HEX.most && spent % (q.kind === 'land' ? HEX.slow : HEX.grow) === 0)
        q.men += 1;
    // Who moves first in the same step changes every step.
    for (const i of s.t % 2 ? [1, 0] : [0, 1]) {
      const r = s.p[i]!;
      const p = pads[i] ?? NO_PAD;
      r.call = less(r.call);
      if (p.hit & LIVE_BTN.guard && !r.call && f[r.at]!.who === i) {
        r.call = HEX.call;
        for (const [x, y] of HEX_WAYS) {
          const to = hexNext(r.at, x, y);
          if (to >= 0 && f[to]!.who === i) lead(s, f, i, to, r.at);
        }
        fx(s, 'tag', r.at, i);
      }
      const go = nudge(r, p, HEX.walk);
      if (!go) continue;
      const to = hexNext(r.at, go.x, go.y);
      if (to < 0) continue;
      const half = !!(p.b & LIVE_BTN.bolt);
      if (!half && !(p.b & LIVE_BTN.punch)) r.at = to;
      else if (lead(s, f, i, r.at, to, half)) r.at = to;
    }
    s.g = write(f);
    s.score = [owned(f, 0), owned(f, 1)];
    const fallen = HOME.findIndex((h, i) => f[h]!.who !== i);
    if (fallen < 0 && s.left > 0) return;
    const men = [0, 1].map((i) => f.reduce((n, q) => n + (q.who === i ? q.men : 0), 0));
    endRound(s, fallen >= 0 ? ((1 - fallen) as 0 | 1) : (better(s.score[0]!, s.score[1]!) ?? better(men[0]!, men[1]!)), false); // prettier-ignore
  },
  bot(s, seat, k, prev) {
    if (s.phase !== 'play') return REST;
    // Let go of the stick in between: every push is one field.
    if (prev.x || prev.y || prev.b || s.t % [21, 16, 12, 8, 6, 4][k]!) return REST;
    if (chance(s.t, seat + 61) > 0.5 + k * 0.1) return REST;
    const f = hexRead(s.g);
    const me = s.p[seat]!;
    const foe = HOME[1 - seat]!;
    const home = HOME[seat]!;
    /** Steps from everywhere to `to`, round the rocks. */
    const field = (to: number[]) => {
      const d = new Array<number>(HEX_CELLS).fill(99);
      const all = [...to];
      for (const n of to) d[n] = 0;
      for (let i = 0; i < all.length; i++)
        for (const [x, y] of HEX_WAYS) {
          const n = hexNext(all[i]!, x, y);
          if (n < 0 || d[n] !== 99 || f[n]!.kind === 'rock') continue;
          d[n] = d[all[i]!]! + 1;
          all.push(n);
        }
      return d;
    };
    const step = (d: number[], from: number, b: number) => {
      let best = d[from]!;
      let go: LiveWay = REST;
      HEX_WAYS.forEach(([x, y], i) => {
        const n = hexNext(from, x, y);
        if (n < 0 || f[n]!.kind === 'rock') return;
        // Of two that are as near, over free land.
        const v = d[n]! - (f[n]!.who === 2 && f[n]!.kind === 'land' ? 0.5 : 0) + i * 0.01;
        if (v < best) {
          best = v;
          go = { x, y, b };
        }
      });
      return go;
    };
    // Whom to lead: the most men, and rather those close by.
    const away = field([me.at]);
    let from = -1;
    let top = 0;
    f.forEach((q, n) => {
      if (q.who !== seat || q.men < 2) return;
      const v = q.men - away[n]! * 0.8 - (n === home && k > 2 ? 2 : 0);
      if (v > top || from < 0) {
        top = v;
        from = n;
      }
    });
    if (from < 0) return REST;
    const men = f[from]!.men;
    if (from !== me.at && f[me.at]!.men < men * 0.7) {
      const d = field([from]);
      return step(d, me.at, 0);
    }
    const at = f[me.at]!.who === seat && f[me.at]!.men > 1 ? me.at : from;
    if (at !== me.at) return step(field([at]), me.at, 0);
    const have = f[at]!.men - 1;
    // Somebody strong close to the castle: back home.
    const near = field([home]);
    const danger = k > 1 ? f.reduce((n, q, i) => (q.who === 1 - seat && near[i]! < 4 ? Math.max(n, q.men - near[i]!) : n), 0) : 0; // prettier-ignore
    if (danger > f[home]!.men && near[at]! > 0) return step(near, at, LIVE_BTN.punch);
    const far = field([at]);
    let goal = -1;
    let most = -1e9;
    f.forEach((q, n) => {
      if (q.who === seat || q.kind === 'rock' || far[n]! > 20) return;
      const need = q.men + (q.who === 1 - seat ? far[n]! * 0.5 : 0);
      let v = q.kind === 'town' ? 9 : q.who === 2 ? 3 : 4.2;
      if (n === foe) v = have > need + 5 ? 60 : k > 2 && s.left < sec(45) ? 7 : 1;
      if (have <= need) v -= 9;
      v -= far[n]! * 1.35;
      v += (chance(s.t + n, seat + 71) - 0.5) * [9, 6.5, 4.5, 2.5, 1.2, 0.3][k]!;
      if (v > most) {
        most = v;
        goal = n;
      }
    });
    if (goal < 0) return REST;
    // Too few for anything: wait for more, or call the neighbours.
    if (most < -5 && k > 1 && !me.call) return { x: 0, y: 0, b: LIVE_BTN.guard };
    return step(field([goal]), at, LIVE_BTN.punch);
  },
  spots: () => [],
  pad: () => REST,
  reason: (s) =>
    s.won === null ? 'the same amount of land' : s.left > 0 ? 'the castle was taken' : 'more land',
};
type LiveWay = { x: number; y: number; b: number };
export const hexMen = (n: number) => clamp(n, 0, HEX.most);
