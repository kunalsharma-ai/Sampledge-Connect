/** The flat pictures and controls of Jungle Adventure, Island Exploration and Card Peaks. */
import {
  BIRD_Y,
  ISLE,
  JUNGLE,
  PEAKS,
  TICKS_PER_SEC,
  isleCompass,
  isleMap,
  islePits,
  isleSecs,
  isleXY,
  junglePath,
  peakFree,
  peakXY,
  peakPlays,
  peaksDeck,
  peaksNeed,
  rankOf,
  suitOf,
  vineEnd,
  type GameRun,
  type IsleState,
  type JungleState,
  type PeaksState,
} from '@sampledge/contracts';
import { ARROWS, bar, chips, hint } from './action.js';
import { H, W, disc, hills, lerp, oval, rr, sky, text, type Ctx } from './kit.js';
import { getLook } from './look.js';
import type { Painter } from './realtime.js';

const lives = (n: number) => '❤️'.repeat(Math.max(0, Math.min(6, n))) || '0';
const blinks = (s: GameRun) => s.tick < s.safe && s.tick % 12 < 6;
const line = (c: Ctx, points: number[], fill: string, w: number) => {
  c.strokeStyle = fill;
  c.lineWidth = w;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(points[0]!, points[1]!);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
  c.stroke();
};

// ------------------------------------------------------------- Jungle Adventure

/** An explorer with a hat; `y` is where the feet are. */
function runner(c: Ctx, x: number, y: number, step: number, hang: boolean, air: boolean) {
  const swing = hang || air ? 0.7 : Math.sin(step) * 0.9;
  line(c, [x, y - 20, x + swing * 11, y - 9, x + swing * 13 - 3, y - 1], '#7c2d12', 6);
  line(c, [x, y - 20, x - swing * 11, y - 10, x - swing * 13 - 3, y - 2], '#9a3412', 6);
  rr(c, x - 8, y - 37, 16, 20, 6, '#f59e0b');
  rr(c, x - 14, y - 36, 7, 14, 3, '#92400e');
  if (hang) line(c, [x + 2, y - 33, x + 2, y - 54], '#fcd9b6', 5);
  else
    line(c, [x + 2, y - 32, x + 10, y - 26 - swing * 5, x + 16, y - 31 - swing * 4], '#fcd9b6', 5);
  disc(c, x + 1, y - 43, 8, '#fcd9b6');
  oval(c, x + 1, y - 48, 14, 3.4, '#78350f');
  rr(c, x - 6, y - 57, 14, 10, 5, '#92400e');
  disc(c, x + 5, y - 43, 1.4, '#1f2937');
}
const jungle = (): Painter<JungleState> => ({
  label: 'Jungle Adventure',
  mood: 'happy',
  keys: {},
  pad: [],
  press: () => ({ go: 'jump' }),
  moves: [{ label: 'Jump', name: 'Jump, or let go of the vine', keys: [' ', 'Enter', 'ArrowUp', 'w'], act: () => ({ go: 'jump' }), main: true }], // prettier-ignore
  fx(e, sp) {
    if (e.k === 'coin') sp.burst(e.x, e.y, ['#fb7185', '#fde047'], 8, 110);
    else if (e.k === 'gate') sp.burst(e.x, e.y, ['#bbf7d0', '#4ade80'], 10, 120);
    else if (e.k === 'hurt') sp.label(e.x, 250, 'Ouch!', '#fecaca');
  },
  draw({ c, s, p, k, time, tick, sparks, dt }) {
    const path = junglePath(s.seed, s.difficulty);
    const calm = getLook().calm;
    // Back on the bank after a fall: no long slide in between.
    const jumped = Math.abs(s.d - p.d) > 60;
    const d = jumped ? s.d : lerp(p.d, s.d, k);
    const y = jumped ? s.y : lerp(p.y, s.y, k);
    sky(c, ['#fef9c3', '#bbf7d0', '#4ade80']);
    disc(c, 640, 110, 44, 'rgba(255,255,255,.55)');
    hills(c, d * 0.15, 330, 110, '#86efac');
    for (let i = 0; i < 9; i++) {
      const x = (((i * 130 - d * 0.35) % 1170) + 1170) % 1170 - 140; // prettier-ignore
      rr(c, x + 20, 90 + (i % 3) * 30, 16, 330, 6, '#166534');
      for (const q of [-34, 0, 34]) oval(c, x + 28 + q, 100 + (i % 3) * 30 + Math.abs(q) * 0.3, 38, 24, '#15803d'); // prettier-ignore
    }
    rr(c, 0, 418, W, H - 418, 0, '#0ea5e9');
    for (let i = 0; i < 12; i++) {
      const x = ((((i * 74 - d) % 888) + 888) % 888) - 40;
      const w = calm ? 0 : Math.sin(time / 400 + i) * 3;
      line(c, [x, 440 + (i % 3) * 18 + w, x + 26, 440 + (i % 3) * 18 + w], 'rgba(255,255,255,.45)', 3); // prettier-ignore
    }
    for (const l of path.land) {
      const [a, b] = [l.from - d, l.to - d];
      if (b < -20 || a > W + 20) continue;
      const from = Math.max(-20, a);
      const to = Math.min(W + 20, b);
      rr(c, from, JUNGLE.ground, to - from, H - JUNGLE.ground + 20, 12, '#854d0e');
      rr(c, from, JUNGLE.ground, to - from, 20, 10, '#22c55e');
      for (let x = Math.ceil((from + d) / 38) * 38 - d; x < to - 12; x += 38) line(c, [x, JUNGLE.ground + 3, x + 4, JUNGLE.ground - 7, x + 8, JUNGLE.ground + 3], '#16a34a', 3); // prettier-ignore
    }
    const goal = path.goal - d;
    if (goal < W + 160) {
      for (const [i, w] of [150, 118, 86].entries()) rr(c, goal + 40 - w / 2, JUNGLE.ground - 34 - i * 34, w, 35, 5, ['#a8a29e', '#b8b2ad', '#d6d3d1'][i]!); // prettier-ignore
      rr(c, goal + 24, JUNGLE.ground - 46, 32, 46, 8, '#292524');
      text(c, '☀', goal + 40, JUNGLE.ground - 86, 26, '#f59e0b');
    }
    for (const i of path.vines.keys()) {
      const e = vineEnd(s, i, s.vine === i ? lerp(tick - 1, tick, k) : tick);
      const x = e.x - d;
      const top = path.vines[i]!.x - d;
      if (x < -150 || top > W + 150) continue;
      const breeze = s.vine === i || calm ? 0 : Math.sin(time / 500 + i) * 3;
      c.strokeStyle = '#166534';
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(top, e.y - 250);
      c.quadraticCurveTo((top + x) / 2 + breeze, e.y - 120, x, e.y + 8);
      c.stroke();
      for (const q of [0.35, 0.6, 0.85]) oval(c, lerp(top, x, q) + 7, lerp(e.y - 250, e.y, q), 9, 4, '#4ade80', 0.5); // prettier-ignore
      disc(c, x, e.y + 8, 7, '#15803d');
      if (i === s.next || i === s.vine) {
        c.strokeStyle = 'rgba(253,224,71,.9)';
        c.lineWidth = 3;
        c.beginPath();
        c.arc(x, e.y + 8, 13, 0, Math.PI * 2);
        c.stroke();
      }
    }
    for (const [i, f] of path.fruit.entries()) {
      const x = f.x - d;
      if (x < -20 || x > W + 20 || s.got.includes(i)) continue;
      const q = f.y + (calm ? 0 : Math.sin(time / 260 + i) * 3);
      disc(c, x, q, 9, '#f43f5e');
      disc(c, x - 3, q - 3, 2.6, 'rgba(255,255,255,.7)');
      oval(c, x + 4, q - 10, 5, 2.6, '#16a34a', -0.5);
    }
    for (const [i, o] of path.things.entries()) {
      const x = o.x - d;
      if (x < -50 || x > W + 50) continue;
      c.globalAlpha = s.hits.includes(i) ? 0.45 : 1;
      if (o.k === 'log') {
        rr(c, x - 17, JUNGLE.ground - 40, 34, 40, 8, '#78350f');
        oval(c, x, JUNGLE.ground - 38, 16, 7, '#d6a26a');
        oval(c, x, JUNGLE.ground - 38, 8, 3.5, '#a16207');
      } else if (o.k === 'snake') {
        const w = calm ? 0 : Math.sin(time / 140 + i) * 2;
        line(c, [x + 20, JUNGLE.ground - 5, x + 10, JUNGLE.ground - 10 - w, x, JUNGLE.ground - 5, x - 10, JUNGLE.ground - 9 + w, x - 15, JUNGLE.ground - 17], '#7e22ce', 9); // prettier-ignore
        disc(c, x - 16, JUNGLE.ground - 19, 7, '#a855f7');
        disc(c, x - 18, JUNGLE.ground - 21, 2, '#fff');
      } else {
        const by = JUNGLE.ground - BIRD_Y - 13;
        const w = calm ? 5 : Math.sin(time / 80) * 11;
        oval(c, x, by, 17, 10, '#dc2626');
        line(c, [x - 2, by, x + 6, by - w, x + 16, by - w * 0.6], '#1d4ed8', 7);
        disc(c, x - 14, by - 6, 7, '#ef4444');
        line(c, [x - 20, by - 5, x - 26, by - 2], '#facc15', 5);
        disc(c, x - 16, by - 8, 1.7, '#fff');
      }
      c.globalAlpha = 1;
    }
    if (!blinks(s)) runner(c, JUNGLE.x, y, d / 15, s.vine >= 0, !s.ground);
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    chips(c, [[String(s.pts), 'points'], [String(s.coins), 'fruit'], [lives(s.lives), 'lives']], [String(Math.max(0, Math.ceil(JUNGLE.hang - s.tick / TICKS_PER_SEC))), 'seconds']); // prettier-ignore
    bar(c, s.d / junglePath(s.seed, s.difficulty).goal);
    if (s.vine >= 0 && s.right <= 2)
      hint(c, 'Tap again to let go. Further out is further over.', 90);
    else if (s.tick < 220)
      hint(c, 'Tap or press Space to jump. At the river, jump to the vine.', 90);
  },
});

// ------------------------------------------------------------- Island Exploration

const LAND = {
  sea: '#0ea5e9',
  sand: '#fde68a',
  grass: '#86efac',
  trees: '#4ade80',
  rock: '#a7f3d0',
};
const isle = (): Painter<IsleState> => ({
  label: 'Island Exploration',
  mood: 'calm',
  keys: ARROWS,
  tap: (bit) => ({ go: bit === 1 ? 'left' : bit === 2 ? 'right' : bit === 4 ? 'up' : 'down' }),
  pad: [
    ['◀', 'Left', 1, 'left'],
    ['▶', 'Right', 2, 'left'],
    ['▲', 'Up', 4, 'right'],
    ['▼', 'Down', 8, 'right'],
  ],
  press({ x, y }, s) {
    const me = isleXY(s.me);
    const [dx, dy] = [x - me.x, y - me.y];
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return null;
    return {
      go: Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down',
    };
  },
  fx(e, sp) {
    if (e.k === 'gem') {
      sp.burst(e.x, e.y, ['#fde047', '#fff', '#f59e0b'], 20);
      sp.label(W / 2, 250, 'You found a relic!', '#78350f');
    } else if (e.k === 'coin') sp.burst(e.x, e.y, ['#fbcfe8', '#fff'], 9, 110);
    else if (e.k === 'hurt') sp.label(e.x, e.y - 20, 'A pit!', '#991b1b');
  },
  draw({ c, s, p, k, time, sparks, dt }) {
    const m = isleMap(s.seed, s.difficulty);
    const calm = getLook().calm;
    sky(c, ['#38bdf8', '#0284c7']);
    const half = ISLE.cell / 2;
    for (const [i, t] of m.tiles.entries()) {
      const { x, y } = isleXY(i);
      const seen = s.seen.includes(i);
      if (!seen) {
        rr(c, x - half + 1, y - half + 1, ISLE.cell - 2, ISLE.cell - 2, 9, (i + Math.floor(i / ISLE.cols)) % 2 ? '#e0f2fe' : '#f0f9ff'); // prettier-ignore
        continue;
      }
      rr(c, x - half, y - half, ISLE.cell, ISLE.cell, 4, LAND[t]);
      if (t === 'sea') {
        const w = calm ? 0 : Math.sin(time / 500 + i) * 2;
        line(c, [x - 12, y + w, x - 4, y - 3 + w, x + 4, y + w, x + 12, y - 3 + w], 'rgba(255,255,255,.6)', 2.4); // prettier-ignore
      } else if (t === 'rock') {
        oval(c, x, y + 12, 18, 6, 'rgba(15,23,42,.18)');
        c.beginPath();
        c.moveTo(x - 18, y + 13);
        c.lineTo(x - 8, y - 14);
        c.lineTo(x + 5, y - 5);
        c.lineTo(x + 10, y - 11);
        c.lineTo(x + 18, y + 13);
        c.closePath();
        c.fillStyle = '#78716c';
        c.fill();
        line(c, [x - 8, y - 14, x - 3, y + 2], '#d6d3d1', 3);
      } else if (t === 'trees') {
        for (const [tx, ty] of [[-10, 2], [9, -4], [2, 10]] as const) {
          rr(c, x + tx - 2, y + ty, 4, 10, 2, '#78350f');
          disc(c, x + tx, y + ty - 3, 9, '#15803d');
          disc(c, x + tx - 2, y + ty - 6, 4, '#22c55e');
        } // prettier-ignore
      } else if (t === 'grass') {
        line(c, [x - 8, y + 6, x - 6, y, x - 4, y + 6], '#22c55e', 2);
        line(c, [x + 6, y - 4, x + 8, y - 10, x + 10, y - 4], '#22c55e', 2);
      } else for (const q of [-10, 3, 12]) disc(c, x + q, y + ((q * 7) % 13), 1.6, '#d97706');
      if (s.known.includes(i)) {
        oval(c, x, y + 3, 17, 12, '#451a03');
        text(c, '✖', x, y + 4, 16, '#fca5a5');
      }
      if (m.shells.includes(i) && !s.shells.includes(i)) text(c, '🐚', x, y, 22);
      if (s.found.includes(i)) text(c, '🏺', x, y - 1, 22);
      if (i === m.boat) {
        c.beginPath();
        c.moveTo(x - 18, y + 4);
        c.lineTo(x + 18, y + 4);
        c.lineTo(x + 11, y + 15);
        c.lineTo(x - 11, y + 15);
        c.closePath();
        c.fillStyle = '#b45309';
        c.fill();
        line(c, [x, y + 4, x, y - 17], '#78350f', 3);
        c.beginPath();
        c.moveTo(x + 2, y - 17);
        c.lineTo(x + 15, y);
        c.lineTo(x + 2, y);
        c.closePath();
        c.fillStyle = '#fff';
        c.fill();
      }
    }
    const [a, b] = [isleXY(p.me), isleXY(s.me)];
    const [x, y] = [lerp(a.x, b.x, k), lerp(a.y, b.y, k)];
    oval(c, x, y + 14, 12, 4, 'rgba(15,23,42,.25)');
    rr(c, x - 8, y - 2, 16, 16, 6, '#dc2626');
    disc(c, x, y - 7, 8, '#fcd9b6');
    oval(c, x, y - 11, 14, 4, '#a16207');
    rr(c, x - 7, y - 19, 14, 9, 5, '#ca8a04');
    disc(c, x + s.dx * 4 - 2, y - 6 + s.dy, 1.3, '#1f2937');
    disc(c, x + s.dx * 4 + 2, y - 6 + s.dy, 1.3, '#1f2937');
    // Evening comes.
    const late = s.tick / (isleSecs(s.difficulty) * TICKS_PER_SEC);
    if (late > 0.6) {
      c.fillStyle = `rgba(49,46,129,${Math.min(0.32, (late - 0.6) * 0.8)})`;
      c.fillRect(0, 0, W, H);
    }
    const soft = islePits(s);
    if (soft) {
      const up = y < 130 ? 34 : -34;
      rr(c, x - 17, y + up - 13, 34, 26, 9, '#b91c1c');
      text(c, `⚠${soft}`, x, y + up + 1, 15);
    }
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    const m = isleMap(s.seed, s.difficulty);
    const all = s.found.length === m.relics.length;
    const left = Math.max(0, Math.ceil(isleSecs(s.difficulty) - s.tick / TICKS_PER_SEC));
    chips(c, [[`🧭 ${isleCompass(s)}`, all ? 'to the boat' : 'to a relic'], [`${s.found.length}/${m.relics.length}`, 'relics'], [String(s.pts), 'points'], [lives(s.lives), 'lives']], [String(left), 'daylight', left < 15]); // prettier-ignore
    if (all) hint(c, 'All found! Back to the boat before dark.', 478);
    else if (s.tick < 250) hint(c, 'The compass counts the steps to the nearest relic. ⚠ means pits beside you.', 478); // prettier-ignore
  },
});

// ------------------------------------------------------------- Card Peaks

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['♠', '♥', '♣', '♦'];
function back(c: Ctx, x: number, y: number) {
  const [w, h] = [PEAKS.w, PEAKS.h];
  rr(c, x - w / 2, y - h / 2, w, h, 8, '#fff');
  rr(c, x - w / 2 + 3, y - h / 2 + 3, w - 6, h - 6, 6, '#4338ca');
  // Our own back: three peaks.
  line(c, [x - 20, y + 12, x - 10, y - 8, x, y + 8, x + 10, y - 8, x + 20, y + 12], '#a5b4fc', 3);
  disc(c, x, y - 20, 4, '#fde047');
}
function face(c: Ctx, x: number, y: number, card: number, ring?: string) {
  const [w, h] = [PEAKS.w, PEAKS.h];
  const suit = suitOf(card);
  const ink = suit % 2 ? '#dc2626' : '#0f172a';
  if (ring) rr(c, x - w / 2 - 4, y - h / 2 - 4, w + 8, h + 8, 11, ring);
  rr(c, x - w / 2, y - h / 2, w, h, 8, '#cbd5e1');
  rr(c, x - w / 2 + 1, y - h / 2 + 1, w - 2, h - 2, 7, '#fff');
  text(c, RANKS[rankOf(card)]!, x - w / 2 + 17, y - h / 2 + 18, 23, ink);
  text(c, SUITS[suit]!, x + w / 2 - 16, y - h / 2 + 18, 20, ink);
  text(c, SUITS[suit]!, x, y + 16, 38, ink);
}
const peaks = (): Painter<PeaksState> => ({
  label: 'Card Peaks',
  mood: 'calm',
  keys: { ArrowLeft: 1, a: 1, ArrowRight: 2, d: 2 },
  tap: (bit) => ({ go: bit === 1 ? 'left' : 'right' }),
  pad: [],
  press({ x, y }, s) {
    const on = (px: number, py: number) => Math.abs(x - px) <= PEAKS.w / 2 + 4 && Math.abs(y - py) <= PEAKS.h / 2 + 4; // prettier-ignore
    if (on(PEAKS.pile, PEAKS.y)) return { go: 'deal' };
    for (let i = PEAKS.cards - 1; i >= 0; i--) {
      const p = peakXY(i);
      if (!s.gone[i] && on(p.x, p.y)) return peakFree(s, i) ? { pick: i } : null;
    }
    return null;
  },
  moves: [
    { label: '', name: 'Play this card', keys: [' ', 'Enter'], act: (s) => ({ pick: s.cur }) },
    { label: 'Turn a card', name: 'Turn a card', keys: ['ArrowDown', 's', 't'], act: () => ({ go: 'deal' }), main: true }, // prettier-ignore
  ],
  fx(e, sp, s) {
    if (e.k === 'gem') sp.burst(e.x, e.y, ['#fde047', '#fff', '#f472b6'], 24);
    else if (e.k === 'coin') sp.burst(e.x, e.y, ['#fde047', '#fff'], 9, 120);
    if (e.k === 'coin' && s.chain >= 5 && s.chain % 5 === 0)
      sp.label(W / 2, 350, `${s.chain} in a row!`, '#fde047');
  },
  draw({ c, s, time, sparks, dt }) {
    sky(c, ['#0f766e', '#115e59', '#134e4a']);
    for (const x of [178, 400, 622]) {
      c.beginPath();
      c.moveTo(x - 170, 320);
      c.lineTo(x, 66);
      c.lineTo(x + 170, 320);
      c.closePath();
      c.fillStyle = 'rgba(255,255,255,.05)';
      c.fill();
    }
    const deck = peaksDeck(s.seed, s.difficulty);
    const plays = peakPlays(s);
    // Stuck for a while: the cards that fit light up.
    const last = s.ev.findLast((e) => e.k !== 'miss')?.at ?? 0;
    const help = s.tick - last > 6 * TICKS_PER_SEC && !s.over;
    for (let i = 0; i < PEAKS.cards; i++) {
      if (s.gone[i]) continue;
      const { x, y } = peakXY(i);
      if (!peakFree(s, i)) back(c, x, y);
      else face(c, x, y, deck[i]!, help && plays.includes(i) ? '#fde047' : i === s.cur ? 'rgba(255,255,255,.6)' : undefined); // prettier-ignore
    }
    if (s.pile) {
      for (let q = Math.min(3, s.pile) - 1; q >= 0; q--)
        back(c, PEAKS.pile - q * 4, PEAKS.y - q * 2);
      const glow = help && !plays.length && !getLook().calm ? Math.sin(time / 200) * 3 : 0;
      disc(c, PEAKS.pile, PEAKS.y + 26, 15 + glow, 'rgba(15,23,42,.8)');
      text(c, String(s.pile), PEAKS.pile, PEAKS.y + 27, 16);
    } else {
      rr(c, PEAKS.pile - 31, PEAKS.y - 44, 62, 88, 8, 'rgba(0,0,0,.2)');
      text(c, 'empty', PEAKS.pile, PEAKS.y, 14, 'rgba(255,255,255,.75)');
    }
    face(c, PEAKS.open, PEAKS.y, s.open);
    const up = RANKS[(rankOf(s.open) + 1) % 13]!;
    const down = RANKS[(rankOf(s.open) + 12) % 13]!;
    text(c, `Play ${down} or ${up}`, PEAKS.open + 52, PEAKS.y, 18, '#fff', 'left');
    sparks.draw(c, dt);
  },
  hud({ c, s }) {
    const left = Math.max(0, Math.ceil(PEAKS.secs - s.tick / TICKS_PER_SEC));
    chips(c, [[String(s.pts), 'points'], [`${s.coins}/${peaksNeed(s.difficulty)}`, 'cleared'], [String(s.chain), 'in a row']], [String(left), 'seconds', left < 20]); // prettier-ignore
    if (s.tick < 260 && !s.coins)
      hint(c, 'Tap a card one higher or one lower than the open one.', 346);
  },
});

export const explorePainters = { junglevine: jungle, islandquest: isle, cardpeaks: peaks };
