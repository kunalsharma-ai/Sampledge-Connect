/**
 * Kingdom Cards: four open cards each, and crystals to pay for them. A card needs a moment before it
 * works, so everybody sees it coming and may answer: a wall, a mirror, or arrows on a dragon.
 */
import { LIVE_BTN, NO_PAD, chance, clamp, fx, sec } from './games-live-base.js';
import { BTN_MORE, EVERY, REST, better, duelStart, endRound, gate, less, roundsReason, type DuelRules, type DuelState } from './games-duel-kit.js'; // prettier-ignore

export const CARDS = {
  hp: 30,
  mana: 10,
  /** Steps for one crystal, at first and in the last twenty seconds. */
  fill: 54,
  toWin: 2,
  rounds: 3,
  time: sec(55),
  hand: 4,
  /** On the table at once. */
  table: 3,
  wall: 7,
  wallStays: sec(5),
  mirrorStays: sec(2.6),
  /** Until the next card may follow. */
  breath: 16,
} as const;
/** `wind`: steps until it works. `hit`: how much an attack takes. */
export const DECK = [
  { name: 'Knight', cost: 3, wind: 80, hit: 5 },
  { name: 'Arrows', cost: 2, wind: 36, hit: 2 },
  { name: 'Dragon', cost: 6, wind: 165, hit: 12 },
  { name: 'Wall', cost: 2, wind: 14, hit: 0 },
  { name: 'Fire', cost: 4, wind: 74, hit: 3 },
  { name: 'Potion', cost: 3, wind: 66, hit: 0 },
  { name: 'Thief', cost: 2, wind: 58, hit: 1 },
  { name: 'Mirror', cost: 3, wind: 14, hit: 0 },
] as const;
export const CARD = { knight: 0, arrows: 1, dragon: 2, wall: 3, fire: 4, potion: 5, thief: 6, mirror: 7 } as const; // prettier-ignore
export interface Ruler {
  hp: number;
  mana: number;
  hand: number[];
  /** On the table: card, steps until it works. */
  q: [card: number, wait: number][];
  /** What the wall still holds, and how long it stands. */
  wall: number;
  wallFor: number;
  mirror: number;
  /** Harm the fire still does, a point at a time. */
  burn: number;
  rest: number;
  /** Steps since something hurt. */
  sore: number;
}
export interface CardsState extends DuelState {
  seed: number;
  p: Ruler[];
}
/** The next card: never a third one of a kind in the hand. */
const deal = (hand: readonly number[], salt: number) => {
  let c = Math.floor(chance(salt % 9973, 3) * DECK.length);
  while (hand.filter((x) => x === c).length > 0) c = (c + 1) % DECK.length;
  return c;
};
const one = (salt: number): Ruler => {
  // Both start with the same: something to strike with and something to hold.
  const hand: number[] = [CARD.knight, CARD.wall];
  while (hand.length < CARDS.hand) hand.push(deal(hand, salt + hand.length * 7));
  return { hp: CARDS.hp, mana: 4, hand, q: [], wall: 0, wallFor: 0, mirror: 0, burn: 0, rest: 0, sore: 99 }; // prettier-ignore
};
export const CARD_BITS = [LIVE_BTN.punch, LIVE_BTN.bolt, LIVE_BTN.guard, BTN_MORE] as const;

export const kingdomcards: DuelRules<CardsState> = {
  create: (score, _left, seed = 0) => ({
    ...duelStart(score, CARDS.time),
    seed,
    p: [one(seed), one(seed)],
  }),
  step(s, pads) {
    const fresh = () => {
      s.p = [one(s.seed + s.round * 31), one(s.seed + s.round * 31)];
    };
    if (!gate(s, { ...CARDS, fresh })) return;
    const at = (i: number) => (i ? 60 : -60);
    const hurt = (i: number, n: number, through = false) => {
      const r = s.p[i]!;
      const held = through ? 0 : Math.min(r.wall, n);
      r.wall -= held;
      if (held) fx(s, 'block', at(i), 0);
      if (n > held) {
        r.hp -= n - held;
        r.sore = 0;
        fx(s, 'break', at(i), 0);
      }
    };
    const works: [number, number][] = [];
    s.p.forEach((r, i) => {
      const p = pads[i] ?? NO_PAD;
      r.rest = less(r.rest);
      r.sore = Math.min(99, r.sore + 1);
      r.mirror = less(r.mirror);
      r.wallFor = less(r.wallFor);
      if (!r.wallFor) r.wall = 0;
      r.mana = Math.min(CARDS.mana, r.mana + (s.left < sec(20) ? 1.7 : 1) / CARDS.fill);
      if (r.burn && s.t % 45 === 0) {
        r.burn -= 1;
        r.hp -= 1;
        r.sore = 0;
        fx(s, 'burn', at(i), 0);
      }
      for (const q of r.q) if (!--q[1]) works.push([i, q[0]]);
      r.q = r.q.filter((q) => q[1] > 0);
      CARD_BITS.forEach((bit, n) => {
        if (!(p.hit & bit) || r.rest) return;
        const c = r.hand[n]!;
        if (r.mana < DECK[c]!.cost || r.q.length >= CARDS.table) return fx(s, 'wall', at(i), 1);
        r.mana -= DECK[c]!.cost;
        r.rest = CARDS.breath;
        r.q.push([c, DECK[c]!.wind]);
        r.hand[n] = -1;
        r.hand[n] = deal(r.hand, s.t * 3 + n + s.seed);
        fx(s, 'throw', at(i), 0);
      });
    });
    // Walls and mirrors stand before anything strikes in the same moment.
    works.sort((a, b) => Number(DECK[b[1]]!.wind === 14) - Number(DECK[a[1]]!.wind === 14));
    for (const [i, c] of works) {
      const r = s.p[i]!;
      const o = s.p[1 - i]!;
      if (c === CARD.wall) {
        r.wall = CARDS.wall;
        r.wallFor = CARDS.wallStays;
        fx(s, 'ward', at(i), 0);
      } else if (c === CARD.mirror) {
        r.mirror = CARDS.mirrorStays;
        fx(s, 'parry', at(i), 0);
      } else if (c === CARD.potion) {
        r.hp = Math.min(CARDS.hp, r.hp + 5);
        r.burn = 0;
        fx(s, 'orb', at(i), 0);
      } else {
        // A mirror sends it home.
        const back = o.mirror > 0;
        const to = back ? i : 1 - i;
        const t = s.p[to]!;
        if (back) {
          o.mirror = 0;
          fx(s, 'parry', at(1 - i), 0);
        }
        if (c === CARD.arrows) {
          const d = t.q.find((q) => q[0] === CARD.dragon);
          if (d) {
            t.q = t.q.filter((q) => q !== d);
            fx(s, 'ko', at(to), 1);
          }
          fx(s, 'shot', at(i), 0);
        } else fx(s, c === CARD.dragon ? 'roar' : c === CARD.fire ? 'fire' : c === CARD.thief ? 'dash' : 'slash', at(to), 0); // prettier-ignore
        hurt(to, DECK[c]!.hit, c === CARD.fire);
        if (c === CARD.fire) t.burn = Math.min(8, t.burn + 4);
        if (c === CARD.thief) {
          const n = Math.min(2, t.mana);
          t.mana -= n;
          const w = s.p[1 - to]!;
          w.mana = Math.min(CARDS.mana, w.mana + n);
        }
      }
    }
    const [a, b] = s.p as [Ruler, Ruler];
    if (s.left > 0 && a.hp > 0 && b.hp > 0) return;
    a.hp = Math.max(0, a.hp);
    b.hp = Math.max(0, b.hp);
    if (!a.hp || !b.hp) fx(s, 'ko', at(a.hp ? 1 : 0), 0);
    endRound(s, better(a.hp, b.hp));
  },
  bot(s, seat, k, prev) {
    if (s.phase !== 'play' || s.t % (EVERY[k]! + 2) || prev.b) return REST;
    const me = s.p[seat]!;
    const o = s.p[1 - seat]!;
    if (me.rest) return REST;
    const c = chance(s.t, seat + 51);
    const smart = 0.1 + k * 0.175;
    const has = (card: number) => {
      const n = me.hand.indexOf(card);
      return n >= 0 && me.mana >= DECK[card]!.cost && me.q.length < CARDS.table ? n : -1;
    };
    const press = (n: number) => ({ x: 0, y: 0, b: CARD_BITS[n]! });
    // Answer what is coming.
    const big = o.q.filter((q) => DECK[q[0]]!.hit >= 3).sort((a, b) => a[1] - b[1])[0];
    if (big && c < smart) {
      const [card, wait] = big;
      const n = has(CARD.mirror);
      if (n >= 0 && !me.mirror && wait > 14 && wait < 14 + CARDS.mirrorStays * 0.8 && DECK[card]!.hit >= 5) return press(n); // prettier-ignore
      const a = has(CARD.arrows);
      if (card === CARD.dragon && a >= 0 && wait > 40) return press(a);
      const w = has(CARD.wall);
      if (card !== CARD.fire && w >= 0 && !me.wall && !me.mirror && wait > 14 && wait < 150) return press(w); // prettier-ignore
    }
    // Good ones keep two crystals for an answer.
    const save = k >= 4 && !o.q.length && o.mana > 5 && me.mana < 7 ? 1 : 0;
    let best = 0;
    let pick = -1;
    me.hand.forEach((card, n) => {
      const d = DECK[card]!;
      if (me.mana < d.cost + save || me.q.length >= CARDS.table) return;
      let v: number = d.hit / d.cost + 0.4;
      if (card === CARD.dragon) v = o.hand.includes(CARD.arrows) && o.mana >= 2 ? 0.5 : 2.2;
      else if (card === CARD.wall) v = 0.15;
      else if (card === CARD.mirror) v = 0.1;
      else if (card === CARD.fire) v = 1.6 + (o.wall ? 0.8 : 0);
      else if (card === CARD.potion) v = me.hp < CARDS.hp - 5 ? 1.3 + (me.burn ? 0.5 : 0) : 0.05;
      else if (card === CARD.thief) v = o.mana > 2 ? 1.5 : 0.4;
      if (o.mirror && d.hit) v *= card === CARD.arrows ? 0.9 : 0.1;
      if (o.wall && (card === CARD.knight || card === CARD.dragon)) v *= 0.45;
      if (DECK[card]!.hit >= o.hp) v += 3;
      // Weak ones play what comes.
      v = v * smart + chance(s.t + n * 7, seat + 19) * (1 - smart) * 2;
      if (v > best) {
        best = v;
        pick = n;
      }
    });
    if (pick < 0 || c > 0.12 + k * 0.17 || (k > 2 && best < 0.35 && me.mana < CARDS.mana - 1)) return REST; // prettier-ignore
    return press(pick);
  },
  spots: () => [],
  pad: () => REST,
  reason: roundsReason,
};
export const cardsSide = (hp: number) => clamp(hp / CARDS.hp, 0, 1);
