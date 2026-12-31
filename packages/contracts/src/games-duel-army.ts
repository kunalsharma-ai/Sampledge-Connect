/**
 * Army Lanes: three roads between two castles. Bread fills up, soldiers cost bread, and each kind is
 * twice as good against one other kind. Bring the other castle down. `d` counts from the own castle.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, fx, sec } from './games-live-base.js';
import { BTN_MORE, EVERY, REST, better, duelStart, endRound, gate, less, nudge, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const ARMY = {
  /** From gate to gate. */
  w: 180,
  castle: 100,
  time: sec(100),
  /** From here on bread comes twice as fast. */
  rush: sec(35),
  bread: 10,
  /** Steps for one bread. */
  bake: 62,
  most: 8,
} as const;
/** Spear, archer, rider, giant. `beats`: twice the harm to that kind. */
export const TROOPS = [
  { name: 'Spear', cost: 3, hp: 32, hit: 8, every: 42, reach: 10, v: 19, beats: 2 },
  { name: 'Archer', cost: 3, hp: 18, hit: 6, every: 46, reach: 46, v: 18, beats: 3 },
  { name: 'Rider', cost: 4, hp: 30, hit: 10, every: 38, reach: 10, v: 36, beats: 1 },
  { name: 'Giant', cost: 7, hp: 96, hit: 17, every: 74, reach: 12, v: 11, beats: 0 },
] as const;
/** How far from the own castle, strength, kind, lane, steps until the next blow. */
export type Troop = [d: number, hp: number, kind: number, lane: number, wait: number];
export interface ArmySide {
  hp: number;
  bread: number;
  lane: number;
  wait: number;
  u: Troop[];
}
export interface ArmyState extends DuelState {
  p: ArmySide[];
}
const one = (hp: number): ArmySide => ({ hp, bread: 6, lane: 1, wait: 0, u: [] });
const BITS = [LIVE_BTN.punch, LIVE_BTN.bolt, LIVE_BTN.guard, BTN_MORE] as const;

export const armylanes: DuelRules<ArmyState> = {
  create: (score, left) => ({
    ...duelStart(left === undefined ? [ARMY.castle, ARMY.castle] : score, left ?? ARMY.time),
    round: 1,
    p: [0, 1].map((i) => one(left === undefined ? ARMY.castle : score[i]!)),
  }),
  step(s, pads) {
    if (!gate(s, null)) return;
    const x = (i: number, d: number) => (i ? ARMY.w - d : d);
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      const go = nudge(r, { ...p, x: 0 }, 13);
      if (go) r.lane = Math.min(2, Math.max(0, r.lane + Math.sign(go.y)));
      r.bread = Math.min(ARMY.bread, r.bread + (s.left < ARMY.rush ? 2 : 1) / ARMY.bake);
      BITS.forEach((bit, kind) => {
        if (!(p.hit & bit)) return;
        if (r.bread < TROOPS[kind]!.cost || r.u.length >= ARMY.most) return fx(s, 'wall', x(i, 4), r.lane); // prettier-ignore
        r.bread -= TROOPS[kind]!.cost;
        r.u.push([2, TROOPS[kind]!.hp, kind, r.lane, 0]);
        fx(s, kind === 3 ? 'roar' : 'tag', x(i, 8), r.lane);
      });
    });
    // Everybody strikes on what the picture shows, then the harm is done: no side is first.
    const harm: [Troop, number, number, number][] = [];
    const castle = [0, 0];
    s.p.forEach((r, i) => {
      const o = s.p[1 - i]!;
      for (const u of r.u) {
        const kind = TROOPS[u[2]]!;
        u[4] = less(u[4]);
        let foe: Troop | null = null;
        let gap = 1e9;
        for (const e of o.u) {
          const far = ARMY.w - e[0] - u[0];
          if (e[3] === u[3] && far > -14 && far < gap) {
            gap = far;
            foe = e;
          }
        }
        const wall = ARMY.w - 6 - u[0];
        if (foe && gap <= kind.reach) {
          if (u[4]) continue;
          u[4] = kind.every;
          harm.push([foe, kind.hit * (kind.beats === foe[2] ? 2 : 1), x(1 - i, foe[0]), u[3]]);
          // A giant hits all who stand there.
          if (u[2] === 3) for (const e of o.u) if (e !== foe && e[3] === u[3] && Math.abs(e[0] - foe[0]) < 14) harm.push([e, kind.hit, x(1 - i, e[0]), u[3]]); // prettier-ignore
        } else if (wall <= kind.reach) {
          if (u[4]) continue;
          u[4] = kind.every;
          castle[1 - i]! += kind.hit * 0.75;
          fx(s, 'smash', x(1 - i, 0), u[3]);
        } else {
          // Not through the one in front.
          const ahead = r.u.some((e) => e !== u && e[3] === u[3] && e[0] > u[0] && e[0] - u[0] < 9);
          if (!ahead) u[0] += kind.v / LIVE_HZ;
        }
      }
    });
    for (const [e, n, at, lane] of harm) {
      e[1] -= n;
      fx(s, e[1] <= 0 ? 'land' : 'punch', at, lane);
    }
    s.p.forEach((r, i) => {
      r.u = r.u.filter((u) => u[1] > 0);
      r.hp = Math.max(0, r.hp - castle[i]!);
    });
    s.score = s.p.map((r) => Math.ceil(r.hp));
    if (s.left > 0 && s.p.every((r) => r.hp > 0)) return;
    const [a, b] = s.p as [ArmySide, ArmySide];
    if (a.hp <= 0 || b.hp <= 0) fx(s, 'ko', a.hp <= 0 ? 0 : ARMY.w, 1);
    endRound(s, better(a.hp, b.hp), false);
  },
  bot(s, seat, k, prev) {
    if (s.phase !== 'play' || s.t % (EVERY[k]! + 3) || prev.b) return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    const c = chance(s.t, seat + 41);
    if (c > 0.22 + k * 0.16) return REST;
    const smart = chance(Math.floor(s.t / 90), seat + 9) < 0.12 + k * 0.17;
    const worth = (r: ArmySide, l: number) =>
      r.u.reduce((n, u) => n + (u[3] === l ? (TROOPS[u[2]]!.cost * u[1]) / TROOPS[u[2]]!.hp : 0), 0); // prettier-ignore
    // The lane where the other one is furthest ahead; else the one that is free.
    let lane = Math.floor(chance(Math.floor(s.t / 150), seat + 3) * 3);
    let kind = Math.floor(chance(Math.floor(s.t / 70), seat + 13) * 3.4);
    if (smart) {
      const need = [0, 1, 2].map((l) => {
        const near = o.u.reduce((n, u) => (u[3] === l ? Math.max(n, u[0]) : n), 0);
        return (worth(o, l) - worth(me, l)) * (0.6 + near / ARMY.w);
      });
      const top = Math.max(...need);
      if (top > 0.4) {
        lane = need.indexOf(top);
        const e = o.u.filter((u) => u[3] === lane).sort((a, b) => b[0] - a[0])[0]!;
        kind = TROOPS.findIndex((t) => t.beats === e[2]);
        // Too dear to wait for: something that stands.
        if (kind === 3 && e[0] > 90) kind = 0;
      } else {
        lane = need.indexOf(Math.min(...need));
        // Bread for an answer stays in the bag, until there is plenty.
        if (me.bread < ARMY.bread - 1.5) return REST;
        kind = c < 0.4 ? 3 : 2;
      }
    }
    if (me.bread < TROOPS[kind]!.cost || me.u.length >= ARMY.most) return REST;
    if (lane !== me.lane) return { x: 0, y: Math.sign(lane - me.lane), b: 0 };
    return { x: 0, y: 0, b: BITS[kind]! };
  },
  spots: () => [],
  pad: () => REST,
  reason: (s) =>
    s.won === null
      ? 'both castles stood the same'
      : Math.min(...s.score) <= 0
        ? 'the castle fell'
        : 'the castle that stood better',
};
