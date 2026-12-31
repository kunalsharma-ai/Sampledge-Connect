/**
 * Tag Titans: every player has a pair. Volt is quick, Boulder is strong; one fights while the other
 * gets power back outside. Who knocks out both wins. Side view, y up.
 */
import { LIVE_BTN, LIVE_HZ, NO_PAD, chance, clamp, fx, sec, type LiveInput, type LivePad } from './games-live-base.js'; // prettier-ignore
import { BTN_MORE, EVERY, REST, apart, better, drop, duelStart, endRound, gate, less, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const TAG = { w: 220, body: 11, hp: 80, en: 100, time: sec(110), cool: 170 } as const;
/** Volt, Boulder. */
export const PAIR = [
  { name: 'Volt', v: 92, dmg: 6, reach: 28, jab: 18, cost: 35, soak: 1 },
  { name: 'Boulder', v: 63, dmg: 9, reach: 30, jab: 25, cost: 45, soak: 0.78 },
] as const;
export type TagAct = 'idle' | 'jab' | 'power' | 'hurt' | 'broken' | 'down' | 'enter';
const LASTS = { idle: 0, jab: 0, power: 34, hurt: 14, broken: 44, down: 46, enter: 20 } as const;
export interface TagSide {
  x: number;
  y: number;
  vx: number;
  vy: number;
  f: number;
  /** Who of the pair is in the ring. */
  a: number;
  hp: number[];
  en: number;
  act: TagAct;
  at: number;
  guard: boolean;
  used: boolean;
  combo: number;
  link: number;
  safe: number;
  /** Until they may change again. */
  cool: number;
}
export interface TagState extends DuelState {
  p: TagSide[];
}
const side = (i: number, down: number): TagSide => ({
  x: i ? 150 : 70,
  y: 0,
  vx: 0,
  vy: 0,
  f: i ? -1 : 1,
  a: down ? 1 : 0,
  hp: [down ? 0 : TAG.hp, down > 1 ? 0 : TAG.hp],
  en: 55,
  act: 'idle',
  at: 0,
  guard: false,
  used: false,
  combo: 0,
  link: 0,
  safe: 0,
  cool: 60,
});
const act = (r: TagSide, a: TagAct) => {
  r.act = a;
  r.at = 0;
  r.used = false;
  r.guard = false;
};
const lasts = (r: TagSide) => (r.act === 'jab' ? PAIR[r.a]!.jab : LASTS[r.act]);
function hit(s: TagState, i: number, dmg: number, push: number, dir: number, floor: boolean) {
  const r = s.p[i]!;
  if (r.guard && r.f === -dir) {
    r.en = Math.max(0, r.en - dmg * 1.9);
    r.hp[r.a] = Math.max(1, r.hp[r.a]! - dmg * 0.15);
    r.vx = dir * push * 0.5;
    fx(s, 'block', r.x + r.f * TAG.body, r.y + 18);
    if (r.en <= 0) {
      act(r, 'broken');
      fx(s, 'break', r.x, r.y + 18);
    }
    return true;
  }
  r.hp[r.a] = Math.max(0, r.hp[r.a]! - dmg * PAIR[r.a]!.soak);
  const ko = r.hp[r.a]! <= 0;
  act(r, floor || ko ? 'down' : 'hurt');
  if (r.act === 'down') r.safe = LASTS.down + 26;
  r.vx = dir * push;
  if (floor || ko) r.vy = 80;
  fx(s, floor ? 'smash' : 'punch', r.x - dir * TAG.body, r.y + 20);
  if (ko) {
    s.score[1 - i]! += 1;
    fx(s, 'ko', r.x, 20);
  }
  return false;
}
const move = (r: TagSide) => {
  r.x = clamp(r.x + r.vx / LIVE_HZ, TAG.body, TAG.w - TAG.body);
  drop(r, 300);
  if (r.act === 'down' && r.y <= 0) r.vx *= 0.9;
};
function change(s: TagState, i: number, from: number) {
  const r = s.p[i]!;
  r.a = 1 - r.a;
  act(r, 'enter');
  r.safe = 26;
  r.cool = TAG.cool;
  r.combo = 0;
  r.x = clamp(from, TAG.body, TAG.w - TAG.body);
  r.y = 34;
  r.vy = -20;
  fx(s, 'tag', r.x, 30);
}

export const tagtitans: DuelRules<TagState> = {
  create: (score, left) => ({
    ...duelStart(score, left ?? TAG.time),
    round: 1,
    p: [side(0, score[1]!), side(1, score[0]!)],
  }),
  step(s, pads) {
    if (!gate(s, null, () => s.p.forEach(move))) return;
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      const o = s.p[1 - i]!;
      const me = PAIR[r.a]!;
      r.at += 1;
      r.safe = less(r.safe);
      r.cool = less(r.cool);
      if (r.link && --r.link === 0) r.combo = 0;
      // The one outside gets a little power back.
      const rest = 1 - r.a;
      if (r.hp[rest]! > 0) r.hp[rest] = Math.min(TAG.hp, r.hp[rest]! + 0.028);
      if (r.act !== 'idle' && r.at >= lasts(r)) {
        if (r.act === 'down' && r.hp[r.a]! <= 0) change(s, i, i ? TAG.w - 24 : 24);
        else act(r, 'idle');
      }
      const free = r.act === 'idle';
      const ground = r.y <= 0;
      if (free && ground) r.f = o.x >= r.x ? 1 : -1;
      r.guard = !!(p.b & LIVE_BTN.guard) && free && ground && r.en > 0;
      r.en = clamp(r.en + (r.guard ? -0.2 : 0.25), 0, TAG.en);
      if (free && !r.guard) {
        if (p.hit & BTN_MORE && !r.cool && r.hp[rest]! > 0) change(s, i, r.x - r.f * 16);
        else if (p.hit & LIVE_BTN.punch) act(r, 'jab');
        else if (p.hit & LIVE_BTN.bolt && ground && r.en >= me.cost) {
          r.en -= me.cost;
          act(r, 'power');
          fx(s, r.a ? 'jump' : 'dash', r.x, 4);
        } else if (p.hit & LIVE_BTN.jump && ground) {
          r.vy = r.a ? 142 : 168;
          r.y = 0.01;
          fx(s, 'jump', r.x, 0);
        }
      }
      const walk = clamp(p.x, -1, 1);
      if (r.act === 'idle' && !r.guard) r.vx = walk * me.v * (walk * r.f < 0 ? 0.8 : 1);
      else if (r.act === 'jab') r.vx = r.at < 8 ? r.f * 38 : 0;
      else if (r.act === 'power' && !r.a) {
        // Volt flies feet first.
        if (r.at === 5) {
          r.y = 0.01;
          r.vy = 70;
        }
        r.vx = r.at > 4 && r.at < 24 ? r.f * 185 : r.vx * 0.8;
      } else r.vx *= 0.86;
      move(r);
    });
    const [a, b] = s.p as [TagSide, TagSide];
    if (Math.abs(a.y - b.y) < 26 && a.act !== 'down' && b.act !== 'down')
      apart(a, b, 2 * TAG.body, TAG.body, TAG.w - TAG.body);
    // Both are looked at before either counts, so a trade is a trade.
    const lands = s.p.map((r, i) => {
      const o = s.p[1 - i]!;
      if (r.used || o.safe) return false;
      const ahead = (o.x - r.x) * r.f;
      const near = ahead > -4 && Math.abs(o.y - r.y) < 26;
      if (r.act === 'jab') {
        const from = r.a ? 8 : 5;
        return near && r.at >= from && r.at <= from + 4 && ahead < PAIR[r.a]!.reach;
      }
      if (r.act === 'enter') return near && r.at > 4 && r.at < 14 && ahead < 24;
      if (r.act !== 'power') return false;
      if (!r.a) return near && r.at > 5 && r.at < 24 && ahead < 22;
      // Boulder shakes the floor on both sides: jump over it.
      return r.at >= 17 && r.at <= 20 && o.y < 5 && Math.abs(o.x - r.x) < 58;
    });
    const facing = s.p.map((r, i) =>
      r.act === 'power' && r.a ? Math.sign(s.p[1 - i]!.x - r.x) || 1 : r.f,
    );
    s.p.forEach((r) => {
      if (r.act === 'power' && r.a && r.at === 17) fx(s, 'boom', r.x, 2);
    });
    const kind = s.p.map((r) => ({ act: r.act, a: r.a }));
    lands.forEach((yes, i) => {
      if (!yes || s.phase !== 'play') return;
      const r = s.p[i]!;
      const dir = facing[i]!;
      if (kind[i]!.act === 'jab') {
        const third = r.combo >= 2;
        const blocked = hit(s, 1 - i, PAIR[kind[i]!.a]!.dmg * (third ? 1.7 : 1), third ? 150 : 50, dir, third); // prettier-ignore
        r.combo = blocked || third ? 0 : r.combo + 1;
        r.link = r.combo ? 36 : 0;
        if (blocked) r.vx = -dir * 40;
      } else if (kind[i]!.act === 'enter') hit(s, 1 - i, 6, 70, dir, false);
      else hit(s, 1 - i, kind[i]!.a ? 17 : 14, 160, dir, true);
      r.used = true;
    });
    const out = s.score.findIndex((n) => n >= 2);
    if (out >= 0) {
      const both = s.score[0]! >= 2 && s.score[1]! >= 2;
      return endRound(s, both ? null : (out as 0 | 1), false);
    }
    if (s.left > 0) return;
    const sum = (r: TagSide) => Math.round(r.hp[0]! + r.hp[1]!);
    endRound(s, better(s.score[0]!, s.score[1]!) ?? better(sum(a), sum(b)), false);
  },
  bot(s, seat, k, prev) {
    if (s.t % EVERY[k]!) return { ...prev, b: prev.b & LIVE_BTN.guard };
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    if (s.phase !== 'play') return REST;
    const d = Math.abs(o.x - me.x);
    const to = Math.sign(o.x - me.x) || 1;
    const c = chance(s.t, seat + 11);
    const c2 = chance(s.t, seat + 31);
    const smart = 0.2 + k * 0.15;
    const rest = me.hp[1 - me.a]!;
    // The tired one goes out in good time.
    if (!me.cool && rest > me.hp[me.a]! + 18 && c2 < smart && d > 26)
      return { x: 0, y: 0, b: BTN_MORE };
    if (o.act === 'power' && o.a && d < 62 && o.at < 14 && c < smart) return { x: -to, y: 0, b: LIVE_BTN.jump }; // prettier-ignore
    if (((o.act === 'jab' && d < 34) || (o.act === 'power' && !o.a && d < 80)) && c < smart && me.en > 20) return { x: 0, y: 0, b: LIVE_BTN.guard }; // prettier-ignore
    if (o.safe) return { x: d < 46 ? -to * 0.6 : 0, y: 0, b: 0 };
    if (d < PAIR[me.a]!.reach - 1) {
      if (me.a && me.en > 60 && c2 < smart * 0.3) return { x: 0, y: 0, b: LIVE_BTN.bolt };
      return { x: to, y: 0, b: c < 0.3 + smart * 0.7 ? LIVE_BTN.punch : 0 };
    }
    if (me.en >= PAIR[me.a]!.cost && c2 < smart * 0.45 && d < (me.a ? 50 : 72) && !o.guard)
      return { x: 0, y: 0, b: LIVE_BTN.bolt };
    if (d < 60 && c > 0.95) return { x: to, y: 0, b: LIVE_BTN.jump };
    return { x: c < 0.1 ? -to : to, y: 0, b: 0 };
  },
  spots: (s) => s.p,
  pad: (s, i) => {
    const r = s.p[i]!;
    return {
      x: r.act === 'idle' ? clamp(r.vx / PAIR[r.a]!.v, -1, 1) : 0,
      y: 0,
      b: r.guard ? LIVE_BTN.guard : 0,
    };
  },
  reason: (s) =>
    s.won === null
      ? 'both pairs were equally strong'
      : s.score[s.won]! >= 2
        ? 'both opponents knocked out'
        : 'more power left when the time was up',
};
