/** Kitchen Rush, Escape Rooms, Shadow Heist and Beat Stage (docs/games-duels.md). */
import {
  BEAT,
  BURNT,
  DISHES,
  ESCAPE,
  ESCAPE_ROOMS,
  FOOD,
  HEIST,
  HEIST_WALLS,
  KITCHEN,
  LOOT,
  PLATE,
  RAW,
  STATIONS,
  VAN,
  beatNote,
  beatNow,
  beatTimes,
  kitchenNear,
  kitchenReady,
  kitchenStars,
  roomAnswer,
  roomHidden,
  roomLight,
  roomNear,
  roomOpen,
  roomSpots,
  roomWarm,
  type BeatState,
  type EscapeState,
  type HeistState,
  type KitchenState,
} from '@sampledge/contracts';
import type { Ctx } from './kit.js';
import { SEATS, ball, round, type LivePaint, type PaintOptions } from './live-paint.js';
import { Backdrop, INK, Show, TAU, down, ease, face, glow, hud, mix, oval, person, shape, some, stride, text, you, type P2 } from './duel-art.js'; // prettier-ignore

const same = (x: number, y: number) => ({ x, y });
const GOLD = '#facc15';
const SKIN = ['#f2c29b', '#b97a50'] as const;
const box = (c: Ctx, x: number, y: number, w: number, h: number, r: number, color: string | CanvasGradient, line = 0.7) => {
  c.fillStyle = color;
  round(c, x, y, w, h, r);
  c.fill();
  if (!line) return;
  c.strokeStyle = INK;
  c.lineWidth = line;
  c.stroke();
}; // prettier-ignore
const star = (c: Ctx, x: number, y: number, r: number, color: string, line = r * 0.16) =>
  shape(c, Array.from({ length: 10 }, (_, n): P2 => [x + Math.sin((n * TAU) / 10) * (n % 2 ? r * 0.45 : r), y - Math.cos((n * TAU) / 10) * (n % 2 ? r * 0.45 : r)]), color, line); // prettier-ignore
const plate = (c: Ctx, t: string, x: number, y: number, size: number, color = '#fff') => {
  c.font = `500 ${size}px Poppins, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const w = c.measureText(t).width + size * 1.1;
  box(c, x - w / 2, y - size * 0.98, w, size * 1.42, size * 0.6, 'rgba(15,23,42,.85)', 0);
  text(c, t, x, y + size * 0.1, size, color, 'center', false);
};
/** A bar that fills up. */
const gauge = (c: Ctx, x: number, y: number, w: number, k: number, color: string) => {
  box(c, x - w / 2 - 0.5, y - 0.5, w + 1, 3, 1.5, 'rgba(15,23,42,.8)', 0);
  box(c, x - w / 2, y, Math.max(2, w * Math.min(1, k)), 2, 1, color, 0);
};

// ---------------------------------------------------------------- Kitchen Rush

/** One food, about 9 across. `cut`: chopped or cooked. */
function food(c: Ctx, f: number, x: number, y: number, k: number, cut: boolean) {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.strokeStyle = INK;
  c.lineWidth = 0.6;
  if (f === FOOD.tomato) {
    if (cut) for (const [dx, dy] of [[-2.4, 0.8], [2.2, 1], [0, -1.6]] as const) {
      oval(c, dx, dy, 3, 2.4, INK);
      oval(c, dx, dy, 2.5, 1.9, '#ef4444');
      oval(c, dx, dy, 1.3, 0.9, '#fecaca');
    } else {
      oval(c, 0, 0.4, 4.6, 4.2, INK);
      ball(c, 0, 0.4, 4, '#fca5a5', '#dc2626');
      star(c, 0, -2.8, 2.2, '#16a34a', 0.3);
    }
  } else if (f === FOOD.lettuce) {
    if (cut) for (const [dx, dy, r] of [[-3, 0.6, 0.4], [0, -0.8, -0.3], [2.8, 0.9, 0.7]] as const) {
      oval(c, dx, dy, 3, 1.5, '#15803d', r);
      oval(c, dx, dy, 2.4, 1, '#86efac', r);
    } else {
      for (const [dx, dy] of [[-2.2, 0.6], [2.2, 0.6], [0, -1.6], [0, 1.6]] as const) oval(c, dx, dy, 3.2, 2.9, '#15803d');
      for (const [dx, dy] of [[-1.8, 0.4], [1.8, 0.4], [0, -1.2], [0, 1.4]] as const) oval(c, dx, dy, 2.5, 2.2, '#4ade80');
      oval(c, 0, 0.2, 1.6, 1.5, '#dcfce7');
    }
  } else if (f === FOOD.bun) {
    box(c, -4.6, 1, 9.2, 2.8, 1.2, '#d97706', 0.6);
    c.fillStyle = '#f59e0b';
    c.beginPath();
    c.moveTo(-4.8, 0.6);
    c.quadraticCurveTo(-4.6, -4.4, 0, -4.4);
    c.quadraticCurveTo(4.6, -4.4, 4.8, 0.6);
    c.closePath();
    c.fill();
    c.stroke();
    for (const dx of [-2, 0.2, 2.2]) oval(c, dx, -2.2, 0.5, 0.35, '#fef3c7');
  } else {
    const [a, b] = f === BURNT ? ['#334155', '#0f172a'] : cut ? ['#b45309', '#5b2a0c'] : ['#fda4af', '#be123c'];
    oval(c, 0, 0.3, 4.9, 3.5, INK);
    oval(c, 0, 0.3, 4.3, 2.9, b!);
    oval(c, 0, -0.4, 3.9, 2.3, a!);
    if (cut) for (const dx of [-1.8, 0, 1.8]) box(c, dx - 0.35, -2, 0.7, 3.2, 0.3, 'rgba(30,10,0,.55)', 0);
  }
  c.restore();
} // prettier-ignore
function dish(c: Ctx, has: number, x: number, y: number, k: number, color = '#fff') {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  oval(c, 0, 1.6, 8, 3.8, INK);
  oval(c, 0, 1.3, 7.4, 3.4, color);
  oval(c, 0, 1.1, 5.4, 2.3, '#f1f5f9');
  const all = [FOOD.bun, FOOD.meat, FOOD.lettuce, FOOD.tomato].filter((f) => f & has);
  all.forEach((f, n) => food(c, f, (n - (all.length - 1) / 2) * 3.1, -0.4 - (n % 2) * 2, 0.72, true)); // prettier-ignore
  c.restore();
}
const inHand = (c: Ctx, hand: number, x: number, y: number, k: number) => {
  if (hand & PLATE) dish(c, hand & 15, x, y, k);
  else if (hand === BURNT) food(c, BURNT, x, y, k, true);
  else if (hand) food(c, hand & 15, x, y, k, !(hand & RAW));
};
export function kitchenPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const top = 24;
  const W = KITCHEN.w;
  const H = KITCHEN.h + top;
  return {
    ratio: W / H,
    at: same,
    fx([, what, x, y]) {
      if (what === 'catch') {
        g.burst(x, y - 6, 40, 80, [GOLD, '#fff', '#4ade80'], 1.6);
        g.ring(x, y - 6, 24, GOLD, 460);
      } else if (what === 'burn') g.burst(x, y - 4, 24, 40, ['#475569', '#1e293b', '#fb923c'], 2);
      else if (what === 'lap') g.ring(x, y, 14, '#fff', 420);
      else if (what === 'wall') g.burst(x, y, 6, 30, ['#f87171'], 1);
      else if (what === 'swish') g.burst(x, y, 12, 36, ['#94a3b8', '#cbd5e1'], 1.2);
      else if (what === 'dash') g.burst(x, y + 4, 8, 28, ['#fff'], 1.3);
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as KitchenState;
      const k = w / W;
      const bg = back.get(w, h, 'kitchen', (d) => {
        d.scale(k, k);
        d.fillStyle = '#7c2d12';
        d.fillRect(0, 0, W, H);
        d.translate(0, top);
        for (let r = 0; r < 12; r++) for (let q = 0; q < 18; q++) {
          d.fillStyle = (r + q) % 2 ? '#fef3e2' : '#fbd9b0';
          d.fillRect(q * 10, r * 10, 10, 10);
        }
        // Worktops along the walls and in the middle.
        const top0 = (x: number, y: number, ww: number, hh: number, lip = 4) => {
          box(d, x, y, ww, hh + lip, 2.4, '#92400e', 0.8);
          box(d, x, y, ww, hh, 2.4, down(d, y, y + hh, [0, '#f8fafc'], [1, '#cbd5e1']), 0.8);
        };
        d.fillStyle = 'rgba(124,45,18,.16)';
        d.fillRect(0, 13, W, 6);
        top0(-3, -4, W + 6, 17);
        top0(-4, 16, 14, 92);
        top0(W - 10, 16, 14, 92);
        top0(-3, 103, W + 6, 14);
        const b = KITCHEN.block;
        oval(d, b.x + b.w / 2, b.y + b.h + 3, b.w * 0.75, 4, 'rgba(124,45,18,.2)');
        top0(b.x, b.y, b.w, b.h);
        for (const q of STATIONS) {
          if (q.kind === 'crate') {
            box(d, q.x - 8.4, q.y - 5.2, 16.8, 10.4, 1.6, '#b45309', 0.7);
            box(d, q.x - 7, q.y - 4, 14, 8, 1, '#78350f', 0);
          } else if (q.kind === 'board') {
            box(d, q.x - 10, q.y - 7, 20, 11.6, 2, '#d6a75c', 0.7);
            box(d, q.x + 11.6, q.y - 6, 1.8, 6.4, 0.6, '#e2e8f0', 0.5);
            box(d, q.x + 11.5, q.y, 2, 4, 0.8, '#1e293b', 0);
          } else if (q.kind === 'stove') {
            box(d, q.x - 11, q.y - 8.4, 22, 13.6, 2, '#334155', 0.7);
            oval(d, q.x, q.y - 1.6, 7.6, 5.4, '#0f172a');
            for (const e of [-7, 7]) oval(d, q.x + e, q.y + 3.6, 1, 1, '#f97316');
          } else if (q.kind === 'plate') {
            const col = SEATS[q.n]!;
            box(d, q.x - 7, q.y - 11, 14, 22, 3, col.light, 0.8);
          } else {
            box(d, q.x - 19, q.y - 4.6, 38, 11, 3, '#16a34a', 0.8);
            box(d, q.x - 17, q.y - 3, 34, 7.6, 2, '#4ade80', 0);
            text(d, 'Serve', q.x, q.y + 3, 6.2, '#fff');
          }
        }
      }); // prettier-ignore
      c.drawImage(bg, 0, 0);
      c.save();
      c.scale(k, k);
      c.translate(0, top);
      const near = kitchenNear(s.p[o.seat]!, o.seat);
      for (const q of STATIONS) {
        const hot = q === near && s.phase === 'play';
        if (hot) {
          const [rx, ry] = q.kind === 'serve' ? [21, 8] : q.kind === 'plate' ? [9.4, 13] : q.kind === 'crate' ? [10, 6.8] : [13, 9]; // prettier-ignore
          c.strokeStyle = '#fff';
          c.lineWidth = 1.6;
          round(c, q.x - rx, q.y - ry - (q.kind === 'crate' ? 0 : 1), rx * 2, ry * 2, 3);
          c.stroke();
          c.strokeStyle = SEATS[o.seat]!.body;
          c.lineWidth = 0.8;
          c.stroke();
        }
        if (q.kind === 'crate')
          for (const [dx, dy] of [[-3.6, 0.6], [3.6, 0.6], [0, -1.2]] as const) food(c, q.n, q.x + dx, q.y + dy, 0.72, false); // prettier-ignore
        else if (q.kind === 'plate') dish(c, s.p[q.n]!.dish, q.x, q.y, 0.92);
        else if (q.kind !== 'serve') {
          const on = s.on[q.n]!;
          if (!on[0]) continue;
          const ready = kitchenReady(q.n, on);
          if (q.kind === 'stove') {
            if (ready !== BURNT) glow(c, q.x, q.y - 2, 13, '251,146,60', 0.55);
            oval(c, q.x, q.y - 1.6, 7, 4.6, '#64748b');
            oval(c, q.x, q.y - 1.6, 5.8, 3.7, '#1e293b');
          }
          const hop = o.calm() || ready ? 0 : Math.abs(Math.sin(time / 90)) * 1.2;
          food(c, ready || on[0], q.x, q.y - 1.6 - hop, 1.05, !!ready);
          const full = q.kind === 'board' ? KITCHEN.chop : KITCHEN.cook;
          if (!ready) gauge(c, q.x, q.y + 6.4, 16, on[1] / full, '#38bdf8');
          else if (ready === BURNT || q.kind === 'stove') {
            const left = 1 - (on[1] - KITCHEN.cook) / (KITCHEN.burn - KITCHEN.cook);
            gauge(c, q.x, q.y + 6.4, 16, Math.max(0, left), left > 0.35 ? '#4ade80' : '#f43f5e');
          }
          if (ready && ready !== BURNT) star(c, q.x + 9, q.y - 7, 2.6, GOLD);
          if (ready === BURNT || (!ready && q.kind === 'stove'))
            for (let n = 0; n < 3; n++) {
              const t = o.calm() ? 0.4 : (time / 900 + n / 3) % 1;
              oval(c, q.x + Math.sin(t * 5 + n) * 3, q.y - 6 - t * 12, 2 + t * 2, 2 + t * 2, ready === BURNT ? `rgba(30,41,59,${0.6 * (1 - t)})` : `rgba(255,255,255,${0.6 * (1 - t)})`); // prettier-ignore
            }
        }
      }
      const winner = s.phase === 'over' ? s.won : s.phase === 'point' ? s.last : null;
      [0, 1].sort((a, b) => s.p[a]!.y - s.p[b]!.y).forEach((i) => {
        const r = s.p[i]!;
        const col = SEATS[i]!;
        const f = Math.cos(r.a) < -0.05 ? -1 : 1;
        const win = winner === i;
        const shake = r.oops < 14 && !o.calm() ? Math.sin(r.oops * 1.6) * 1.2 : 0;
        oval(c, r.x, r.y + 4.8, 6.4, 2.3, 'rgba(124,45,18,.35)');
        c.save();
        c.translate(r.x + shake, r.y + 5);
        c.scale(f * 0.54, 0.54);
        const full = !!r.hand;
        person(
          c,
          {
            hip: 18,
            lean: 0.08,
            hf: win ? [7, -18] : full ? [9, 2] : [6, 8],
            hb: win ? [-7, -17] : full ? [6, 3] : [-3, 9],
            ...stride(r.x * 0.8 + r.y * 0.8 * f, f, Math.hypot(r.vx, r.vy) > 10 ? 60 : 0),
          },
          {
            skin: SKIN[i]!,
            top: '#ffffff',
            topDark: '#dbe3ec',
            legs: '#334155',
            boot: '#0f172a',
            glove: SKIN[i]!,
            bulk: 1.15,
            head(d) {
              face(d, SKIN[i]!, r.oops < 20);
              if (i) shape(d, [[1.4, -2.4], [6, -2.6], [5, -1], [2, -1]], '#18181b');
              // The tall hat.
              box(d, -5.6, -13.4, 11, 5.4, 1.4, col.body, 0.7);
              for (const [dx, dy, q] of [[-3.8, -17, 3.6], [0.4, -18.6, 4.2], [4.2, -16.6, 3.4]] as const) oval(d, dx, dy, q + 0.4, q + 0.4, INK);
              for (const [dx, dy, q] of [[-3.8, -17, 3.6], [0.4, -18.6, 4.2], [4.2, -16.6, 3.4]] as const) oval(d, dx, dy, q, q, '#fff');
            },
            chest(d) {
              box(d, -5.4, -9, 10.6, 11.4, 2, col.body, 0.6);
              for (const q of [-7, -3.4]) oval(d, 0.6, q, 0.7, 0.7, '#fff');
            },
          },
        );
        c.restore();
        if (full && !win) inHand(c, r.hand, r.x + f * 6.5, r.y - 6.5, 0.8);
      }); // prettier-ignore
      g.draw(c, dt, 50);
      const me = s.p[o.seat]!;
      you(c, me.x, me.y - 26, 0.6, time, o.seat, 13);
      // The orders, and the stars of both together.
      c.translate(0, -top);
      const room = 37;
      s.orders.forEach(([d, left], n) => {
        const x = W / 2 + (n - 1) * (room + 2);
        const hurry = left < 420;
        box(c, x - room / 2, 1.6, room, 20.4, 2.6, hurry ? '#fee2e2' : '#fffbeb', 0.8);
        const q = DISHES[d]!;
        const all = [FOOD.bun, FOOD.meat, FOOD.lettuce, FOOD.tomato].filter((f) => f & q.has);
        all.forEach((f, m) => food(c, f, x + (m - (all.length - 1) / 2) * 9.6, 7.4, 0.84, true));
        text(c, q.name, x, 16.6, 4, '#1e293b', 'center', false);
        text(c, String(q.coins), x + room / 2 - 2, 6.4, 5, '#a16207', 'right', false);
        gauge(c, x, 18.2, room - 6, left / KITCHEN.wait, hurry ? '#ef4444' : '#22c55e');
      });
      const have = kitchenStars(s);
      const sum = s.score[0]! + s.score[1]!;
      for (let n = 0; n < 3; n++) star(c, 7 + n * 8, 8, 3.8, n < have ? GOLD : 'rgba(255,255,255,.28)', 0.4); // prettier-ignore
      text(c, 'Together', W - 3, 8, 5, '#fed7aa', 'right', false);
      text(c, have < 3 ? `${sum} of ${KITCHEN.stars[have]!}` : `${sum}`, W - 3, 15.4, 6.4, '#fde68a', 'right', false); // prettier-ignore
      c.restore();
    },
  };
}

// ---------------------------------------------------------------- Escape Rooms

const SIGN = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7', '#f97316', '#06b6d4', '#ec4899', '#94a3b8'] as const; // prettier-ignore
/** Every colour has a shape too, for who can't tell colours apart. */
function sign(c: Ctx, n: number, x: number, y: number, r: number) {
  const col = SIGN[n]!;
  const ring = (k: number, turn = 0) => shape(c, Array.from({ length: k }, (_, q): P2 => [x + Math.sin((q / k) * TAU + turn) * r, y - Math.cos((q / k) * TAU + turn) * r]), col, r * 0.18); // prettier-ignore
  if (n === 0) {
    oval(c, x, y, r * 0.95, r * 0.95, INK);
    oval(c, x, y, r * 0.78, r * 0.78, col);
  } else if (n === 1) ring(3);
  else if (n === 2) ring(4, TAU / 8);
  else if (n === 3) star(c, x, y, r * 1.1, col);
  else if (n === 4) ring(4);
  else ring(6);
}
function thing(c: Ctx, n: number, x: number, y: number, open: boolean) {
  oval(c, x, y + 7, 9, 2.6, 'rgba(15,10,30,.35)');
  const wood = down(c, y - 8, y + 8, [0, '#d6904a'], [1, '#8a4b1c']);
  if (n % 9 === 0) {
    box(c, x - 9, y - 3, 18, 10.4, 1.6, wood);
    box(c, x - 9, y - (open ? 9.6 : 6.4), 18, 5, 2, '#b45309');
    box(c, x - 1.6, y - 2.6, 3.2, 3.8, 0.8, GOLD);
  } else if (n % 9 === 1) {
    box(c, x - 4.4, y, 8.8, 7.4, 1.4, '#c2410c');
    for (const a of [-1.1, -0.5, 0, 0.5, 1.1]) oval(c, x + Math.sin(a) * 5, y - 3 - Math.cos(a) * 4, 1.9, 4.8, a ? '#22c55e' : '#15803d', a);
  } else if (n % 9 === 2) {
    box(c, x - 8.6, y - 9, 17.2, 16.4, 1.2, wood);
    for (const dy of [-7, 0.2]) for (let q = 0; q < 5; q++) box(c, x - 6.8 + q * 2.8, y + dy, 2.2, 5.8, 0.4, SIGN[(q + (dy > 0 ? 3 : 0)) % 7]!, 0.3);
  } else if (n % 9 === 3) {
    for (const dy of [-6, 0]) box(c, x - 6.4, y + dy, 12.8, 7.2, 2.4, wood);
    for (const dy of [-3.2, 3]) box(c, x - 6.8, y + dy, 13.6, 1.5, 0.5, '#475569', 0);
  } else if (n % 9 === 4) {
    box(c, x - 6, y - 11, 12, 18.4, 3, wood);
    oval(c, x, y - 5.6, 4.2, 4.2, '#fff7ed');
    c.strokeStyle = INK;
    c.lineWidth = 0.7;
    c.beginPath();
    c.moveTo(x, y - 8.4);
    c.lineTo(x, y - 5.6);
    c.lineTo(x + 2, y - 4.6);
    c.stroke();
    oval(c, x, y + 3.6, 1.8, 1.8, GOLD);
  } else if (n % 9 === 5) {
    shape(c, [[x - 3, y - 8], [x + 3, y - 8], [x + 2.4, y - 5], [x + 6.4, y + 1], [x + 3, y + 7], [x - 3, y + 7], [x - 6.4, y + 1], [x - 2.4, y - 5]], '#38bdf8', 0.7);
    shape(c, [[x - 6, y - 0.4], [x + 6, y - 0.4], [x + 5, y + 3], [x - 5, y + 3]], '#e0f2fe');
  } else if (n % 9 === 6) {
    box(c, x - 9, y - 7, 18, 9, 3, '#be185d');
    box(c, x - 7, y - 0.6, 14, 6, 2, '#f472b6');
    for (const q of [-9.6, 6]) box(c, x + q, y - 3, 3.6, 10, 1.6, '#9d174d');
  } else if (n % 9 === 7) {
    box(c, x - 8, y - 6, 16, 13.4, 1, '#d6a75c');
    shape(c, [[x - 8, y - 6], [x + 8, y - 6], [x + 5, y - 9.6], [x - 5, y - 9.6]], '#fcd9a0', 0.6);
    box(c, x - 1.6, y - 6, 3.2, 13.4, 0, '#b45309', 0);
  } else {
    box(c, x - 1, y - 6, 2, 12, 0.6, '#475569', 0.4);
    oval(c, x, y + 6.6, 5, 1.6, '#475569');
    shape(c, [[x - 3.4, y - 12], [x + 3.4, y - 12], [x + 7, y - 4], [x - 7, y - 4]], '#fde68a', 0.7);
    glow(c, x, y - 4, 12, '253,230,138', 0.35);
  }
} // prettier-ignore
export function escapePaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const top = 13;
  const W = ESCAPE.w * 2 + 2;
  const H = ESCAPE.h + top;
  /** How far each door stands open on the picture. */
  const gate = [0, 0];
  const WALL = ['#7c3aed', '#0f766e', '#1d4ed8', '#b45309', '#be185d', '#334155'] as const;
  return {
    ratio: W / H,
    at: same,
    fx([, what, x, y]) {
      if (what === 'orb') g.burst(x, y, 16, 50, [GOLD, '#fff'], 1.2);
      else if (what === 'tag') {
        g.burst(x, y, 40, 80, [GOLD, '#4ade80', '#fff'], 1.5);
        g.ring(x, y, 26, '#4ade80', 460);
      } else if (what === 'zap') {
        show.hit(0.5);
        g.burst(x, y - 6, 18, 60, ['#f87171', '#fff'], 1.2);
      } else if (what === 'crate') g.burst(x, y, 10, 30, ['#d6b48a'], 1.1);
      else if (what === 'catch') g.burst(x, y, 34, 80, [GOLD, '#fff', '#a5b4fc'], 1.5);
      else if (what === 'swish') g.burst(x, y - 10, 6, 24, ['#cbd5e1'], 1);
      else if (what === 'ko') show.hit(1);
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as EscapeState;
      const k = w / W;
      const bg = back.get(w, h, `escape${s.p[0]!.room}-${s.p[1]!.room}`, (d) => {
        d.scale(k, k);
        d.fillStyle = '#0f172a';
        d.fillRect(0, 0, W, H);
        for (const i of [0, 1]) {
          d.save();
          d.translate(i * (ESCAPE.w + 2), top);
          const wall = WALL[s.p[i]!.room % WALL.length]!;
          d.beginPath();
          d.rect(0, 0, ESCAPE.w, ESCAPE.h);
          d.clip();
          // Boards on the floor.
          for (let r = 0; r < 9; r++) {
            d.fillStyle = r % 2 ? '#c98f55' : '#d59d63';
            d.fillRect(0, 22 + r * 10, ESCAPE.w, 10);
            d.fillStyle = 'rgba(80,40,10,.25)';
            d.fillRect(0, 22 + r * 10, ESCAPE.w, 0.5);
            d.fillRect((r * 37) % 80, 22 + r * 10, 0.5, 10);
            d.fillRect(((r * 37) % 80) + 44, 22 + r * 10, 0.5, 10);
          }
          box(d, 14, 34, ESCAPE.w - 28, 60, 6, 'rgba(255,255,255,.14)', 0);
          d.fillStyle = wall;
          d.fillRect(0, 0, ESCAPE.w, 22);
          for (let n = 0; n < 12; n++) {
            d.fillStyle = 'rgba(255,255,255,.09)';
            d.fillRect(n * 9, 0, 4, 22);
          }
          d.fillStyle = 'rgba(15,10,30,.35)';
          d.fillRect(0, 20.4, ESCAPE.w, 1.6);
          d.restore();
        }
      });
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(jx, jy);
      s.p.forEach((r, i) => {
        const col = SEATS[i]!;
        const mine = i === o.seat;
        const { kind, things, need } = ESCAPE_ROOMS[r.room]!;
        const spots = roomSpots(things);
        const answer = roomAnswer(s.seed, r.room);
        const open = roomOpen(r);
        c.save();
        c.translate(i * (ESCAPE.w + 2), top);
        // The door.
        gate[i] = mix(gate[i]!, open ? 1 : 0, 1 - Math.exp(-dt / 160));
        box(c, 36.6, 1.4, 18.8, 21, 1.6, '#3f2a14', 0.8);
        if (open) {
          box(c, 38.4, 3.2, 15.2, 19, 1, '#fef9c3', 0);
          glow(c, 46, 16, 20, '254,249,195', 0.7);
        }
        c.save();
        c.translate(38.4, 0);
        c.scale(1 - gate[i]! * 0.82, 1);
        box(c, 0, 3.2, 15.2, 19, 1, down(c, 3, 22, [0, '#b45309'], [1, '#7c2d12']), 0.7);
        box(c, 2.4, 5.4, 10.4, 6, 0.8, '#92400e', 0.4);
        oval(c, 12.6, 14, 1.1, 1.1, GOLD);
        c.restore();
        // What the picture on the wall tells.
        const light = kind === 'lights' ? roomLight(s.seed, r) : -1;
        if (kind === 'levers') {
          const hide = roomHidden(s.seed, r.room);
          const show0 = answer.map((n, q) => (q === hide && !(mine && r.tip) ? -1 : n));
          const half = Math.ceil(need / 2);
          for (const side of [0, 1]) {
            const part = side ? show0.slice(half) : show0.slice(0, half);
            const x0 = side ? 58 : 2;
            box(c, x0, 3.4, 32, 12.4, 1.6, '#fffbeb', 0.7);
            part.forEach((n, q) => {
              const x = x0 + 16 + (q - (part.length - 1) / 2) * 10;
              const at = q + (side ? half : 0);
              if (at < r.done) c.globalAlpha = 0.3;
              if (n < 0) text(c, '?', x, 13, 9, '#1e293b', 'center', false);
              else sign(c, n, x, 9.7, 3.7);
              c.globalAlpha = 1;
            });
          }
        } else {
          const say = kind === 'key' ? ['Find', 'the key'] : light === -2 ? ['Your', 'turn'] : ['Watch', 'closely'];
          for (const side of [0, 1]) {
            const x0 = side ? 60 : 4;
            box(c, x0, 3.8, 28, 11.6, 1.6, light === -2 ? '#bbf7d0' : '#fffbeb', 0.7);
            text(c, say[side]!, x0 + 14, 12, 6, '#1e293b', 'center', false);
          }
        } // prettier-ignore
        const near = mine && s.phase === 'play' && !r.busy ? roomNear(r) : -1;
        const tip = mine && r.tip && !open ? answer[Math.min(r.done, need - 1)]! : -1;
        const draw: [number, () => void][] = spots.map((q, n) => [
          q.y + 5,
          () => {
            const seen = !!(r.seen & (1 << n));
            if (kind === 'key') {
              thing(c, n, q.x, q.y, seen || (r.busy > 0 && r.at === n));
              if (seen) {
                const warm = roomWarm(s.seed, r.room, n);
                plate(c, warm === 4 ? 'Key!' : warm === 3 ? 'Hot' : warm === 2 ? 'Warm' : 'Cold', q.x, q.y + 12.6, 5, warm > 3 ? '#fde047' : warm === 3 ? '#fca5a5' : warm === 2 ? '#fed7aa' : '#bae6fd'); // prettier-ignore
              }
            } else if (kind === 'levers') {
              const down0 = answer.indexOf(n) < r.done;
              oval(c, q.x, q.y + 6, 8, 2.6, 'rgba(15,10,30,.35)');
              box(c, q.x - 7, q.y - 1, 14, 7.6, 2, '#475569');
              const a = down0 ? 0.8 : -0.8;
              c.strokeStyle = INK;
              c.lineWidth = 3;
              c.lineCap = 'round';
              c.beginPath();
              c.moveTo(q.x, q.y + 1);
              c.lineTo(q.x + Math.sin(a) * 9, q.y + 1 - Math.cos(a) * 9);
              c.stroke();
              c.strokeStyle = '#cbd5e1';
              c.lineWidth = 1.7;
              c.stroke();
              sign(c, n, q.x + Math.sin(a) * 10, q.y - Math.cos(a) * 10, 4.4);
            } else {
              const on = light === n || (r.at === n && light === -2 && r.done > 0);
              if (on) glow(c, q.x, q.y, 17, '253,224,71', 0.85);
              box(c, q.x - 9, q.y - 7, 18, 14, 3, on ? '#fef08a' : '#64748b', 0.9);
              box(c, q.x - 6.8, q.y - 5.2, 13.6, 10.4, 2, on ? '#fde047' : '#94a3b8', 0);
            }
            if (n === near && !open && !(kind === 'key' && seen)) {
              const b = o.calm() ? 0 : Math.sin(time / 170) * 0.7;
              c.strokeStyle = '#fff';
              c.lineWidth = 1.3;
              c.setLineDash([4, 2.4]);
              round(c, q.x - 12 - b / 2, q.y - 12 - b / 2, 24 + b, 23 + b, 5);
              c.stroke();
              c.setLineDash([]);
            }
            if (n === tip) {
              const y = q.y - 15 + (o.calm() ? 0 : Math.sin(time / 120) * 1.6);
              shape(
                c,
                [
                  [q.x - 4, y - 5],
                  [q.x + 4, y - 5],
                  [q.x, y],
                ],
                GOLD,
                0.8,
              );
            }
          },
        ]);
        draw.push([
          r.y,
          () => {
            const f = r.vx < -4 ? -1 : 1;
            const win = s.phase !== 'play' && s.phase !== 'ready' && s.last === i;
            const shake = r.lock && !o.calm() ? Math.sin(r.lock * 1.3) : 0;
            oval(c, r.x, r.y + 0.6, 5.6, 2, 'rgba(15,10,30,.35)');
            c.save();
            c.translate(r.x + shake, r.y + 0.6);
            c.scale(f * 0.5, 0.5);
            person(
              c,
              {
                hip: 18.4,
                lean: r.busy ? 0.3 : 0.06,
                hf: win ? [6, -18] : r.busy ? [9 + Math.sin(time / 60) * 2, 6] : [6, 8],
                hb: win ? [-7, -17] : [-4, 8],
                ...stride(r.x + r.y, f, Math.hypot(r.vx, r.vy) > 10 ? 60 : 0),
              },
              {
                skin: SKIN[i]!,
                top: col.body,
                topDark: col.dark,
                legs: '#1e293b',
                boot: '#78350f',
                glove: SKIN[i]!,
                bulk: 1.1,
                head(d) {
                  face(d, SKIN[i]!, r.lock > 0);
                  // A detective's hat.
                  shape(d, [[-7.6, -7.4], [7.8, -7.4], [6, -9.2], [4.6, -13.4], [-4.6, -13.4], [-6, -9.2]], '#a16207', 0.7); // prettier-ignore
                  d.fillStyle = INK;
                  d.fillRect(-5.4, -9.8, 10.8, 1.5);
                },
              },
            );
            c.restore();
            if (r.busy) gauge(c, r.x, r.y - 27, 14, 1 - r.busy / ESCAPE.look, GOLD);
            if (mine && s.phase === 'play' && !r.busy) {
              const b = o.calm() ? 0 : Math.sin(time / 190) * 0.8;
              shape(c, [[r.x - 2.4, r.y - 28 + b], [r.x + 2.4, r.y - 28 + b], [r.x, r.y - 25 + b]], '#fff', 0.6); // prettier-ignore
            }
          },
        ]);
        draw.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f());
        if (open && mine) {
          const b = o.calm() ? 0 : Math.sin(time / 130) * 1.6;
          shape(
            c,
            [
              [41.6, 30 + b],
              [50.4, 30 + b],
              [46, 24.6 + b],
            ],
            '#4ade80',
            0.9,
          );
        }
        c.restore();
        // Over the room: who, and how many rooms are behind them.
        const x0 = i * (ESCAPE.w + 2) + ESCAPE.w / 2;
        for (let n = 0; n < ESCAPE_ROOMS.length; n++) {
          const x = x0 + (n - (ESCAPE_ROOMS.length - 1) / 2) * 9.4;
          const over = n < s.score[i]!;
          box(c, x - 3.8, 2.6, 7.6, 8, 1.4, over ? '#4ade80' : n === r.room ? col.body : '#334155', 0.5); // prettier-ignore
          text(c, over ? '✓' : String(n + 1), x, 8.8, 5.4, over ? '#14532d' : '#fff', 'center', false); // prettier-ignore
        }
        if (mine) {
          const ready = !r.next;
          text(c, ready ? 'Hint' : `${Math.ceil(r.next / 60)} s`, i ? W - 3 : 3, 9.4, 5, ready ? '#fde047' : '#64748b', i ? 'right' : 'left', false); // prettier-ignore
        }
      });
      g.draw(c, dt, 40);
      c.restore();
    },
  };
}

// ---------------------------------------------------------------- Shadow Heist

const jewel = (c: Ctx, x: number, y: number, worth: number, k: number) => {
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  if (worth === 3) {
    shape(
      c,
      [
        [-5, 3.4],
        [-6, -3],
        [-2.6, 0],
        [0, -5],
        [2.6, 0],
        [6, -3],
        [5, 3.4],
      ],
      GOLD,
      0.7,
    );
    for (const q of [-3, 0, 3]) oval(c, q, 2, 0.9, 0.9, q ? '#38bdf8' : '#ef4444');
  } else if (worth === 2) {
    shape(c, [[-1.6, -5.4], [1.6, -5.4], [1.4, -3.4], [4.4, 0], [2, 4.6], [-2, 4.6], [-4.4, 0], [-1.4, -3.4]], '#2dd4bf', 0.7); // prettier-ignore
    shape(
      c,
      [
        [-4, -0.6],
        [4, -0.6],
        [3.4, 1.8],
        [-3.4, 1.8],
      ],
      GOLD,
    );
  } else {
    shape(
      c,
      [
        [-4.4, -1.2],
        [-2.4, -4],
        [2.4, -4],
        [4.4, -1.2],
        [0, 4.6],
      ],
      '#f472b6',
      0.7,
    );
    shape(
      c,
      [
        [-1.8, -1.2],
        [0, -4],
        [1.8, -1.2],
        [0, 4.4],
      ],
      '#fbcfe8',
    );
  }
  c.restore();
};
export function heistPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const top = 15;
  const rim = 4;
  const W = HEIST.w + rim * 2;
  const H = HEIST.h + top + rim;
  return {
    ratio: W / H,
    at: same,
    fx([, what, x, y]) {
      if (what === 'orb') g.burst(x, y, 20, 54, ['#fff', '#f9a8d4', GOLD], 1.2);
      else if (what === 'catch') {
        g.burst(x, y, 40, 80, [GOLD, '#4ade80', '#fff'], 1.6);
        g.ring(x, y, 24, GOLD, 460);
      } else if (what === 'ward') for (const q of [14, 30, 46]) g.ring(x, y, q, '#67e8f9', 420 + q * 6);
      else if (what === 'break') {
        show.hit(1.2);
        g.burst(x, y, 30, 80, ['#ef4444', '#3b82f6', '#fff'], 1.5);
      } else if (what === 'land') g.burst(x, y, 26, 44, ['#cbd5e1', '#94a3b8'], 2.4);
      else if (what === 'dash') g.burst(x, y + 3, 8, 26, ['#a5b4fc'], 1.1);
    }, // prettier-ignore
    draw(c, w, h, sim, dt, time) {
      const s = sim as HeistState;
      const k = w / W;
      const bg = back.get(w, h, 'heist', (d) => {
        d.scale(k, k);
        d.fillStyle = '#0b1026';
        d.fillRect(0, 0, W, H);
        d.translate(rim, top);
        for (let r = 0; r < 12; r++) for (let q = 0; q < 19; q++) {
          d.fillStyle = (r + q) % 2 ? '#2b3466' : '#323c74';
          d.fillRect(q * 10, r * 10, 10, Math.min(10, HEIST.h - r * 10));
        }
        box(d, 30, 50, HEIST.w - 60, 14, 0, 'rgba(190,24,93,.4)', 0);
        box(d, 88, 6, 14, HEIST.h - 12, 0, 'rgba(190,24,93,.4)', 0);
        VAN.forEach((v, i) => {
          const col = SEATS[i]!;
          glow(d, v.x, v.y, 24, col.glow, 0.55);
          d.strokeStyle = col.light;
          d.lineWidth = 0.8;
          d.setLineDash([3, 2]);
          d.beginPath();
          d.arc(v.x, v.y, 13, 0, 7);
          d.stroke();
          d.setLineDash([]);
          box(d, v.x - 6.6, v.y - 10.4, 13.2, 20.8, 3, down(d, v.y - 10, v.y + 10, [0, col.light], [1, col.body]), 0.8);
          box(d, v.x - 5, v.y + 3.6, 10, 4.4, 1.2, '#0f172a', 0);
          box(d, v.x - 4.8, v.y - 8, 9.6, 8.6, 1, col.dark, 0.4);
        });
        for (const [x, y] of LOOT) {
          oval(d, x, y + 3, 7.4, 3.6, 'rgba(5,8,25,.5)');
          oval(d, x, y + 2, 6.6, 3.2, '#94a3b8');
          oval(d, x, y + 1.2, 5.6, 2.5, '#e2e8f0');
        }
      }); // prettier-ignore
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(rim + jx, top + jy);
      // The light of each guard, cut off by the walls.
      const inWall = (x: number, y: number) =>
        x < 0 || y < 0 || x > HEIST.w || y > HEIST.h || HEIST_WALLS.some(([a, b, p, q]) => x > a && x < a + p && y > b && y < b + q); // prettier-ignore
      const alarm = s.p.some((r) => r.lit > 0 && !r.out);
      for (const q of s.g) {
        const dots: P2[] = [[q.x, q.y]];
        for (let n = -9; n <= 9; n++) {
          const a = q.a + (n / 9) * HEIST.wide;
          let d = 4;
          while (d < HEIST.see && !inWall(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d)) d += 2;
          dots.push([q.x + Math.cos(a) * d, q.y + Math.sin(a) * d]);
        }
        const light = c.createRadialGradient(q.x, q.y, 2, q.x, q.y, HEIST.see);
        const rgb = alarm ? '248,113,113' : '254,240,138';
        light.addColorStop(0, `rgba(${rgb},.8)`);
        light.addColorStop(1, `rgba(${rgb},.12)`);
        shape(c, dots, light);
      }
      LOOT.forEach(([x, y, worth], n) => {
        if (s.loot[n]) return;
        const up = o.calm() ? 0 : Math.sin(time / 320 + n) * 0.9;
        glow(c, x, y - 2, 11, '255,255,255', 0.3);
        jewel(c, x, y - 3 + up, worth, 1.05);
        if (worth > 1) text(c, String(worth), x + 7, y + 4, 5, '#fef08a');
      });
      const people: [number, () => void][] = [];
      for (const [x, y, ww, hh] of HEIST_WALLS)
        people.push([y + hh, () => {
          c.fillStyle = 'rgba(5,8,25,.45)';
          c.fillRect(x + 1.4, y + 2.4, ww, hh);
          box(c, x, y - 5, ww, hh + 5, 1.4, '#475569', 0.8);
          box(c, x, y - 5, ww, hh, 1.4, down(c, y - 5, y + hh - 5, [0, '#e2e8f0'], [1, '#a8b3c7']), 0.8);
          if (ww > hh) {
            box(c, x + 4, y - 2.4, ww - 8, hh - 5, 1, '#fef3c7', 0.5);
            shape(c, [[x + 6, y + hh - 9], [x + 10, y - 0.6], [x + 14, y + hh - 9]], '#0ea5e9');
            oval(c, x + 16, y + 0.6, 1.4, 1.4, '#f97316');
          } else for (const dy of [2, 13, 24]) box(c, x + 1.8, y - 5 + dy, ww - 3.6, 6, 1, '#94a3b8', 0.4);
        }]); // prettier-ignore
      s.g.forEach((q, n) =>
        people.push([q.y, () => {
          const f = Math.cos(q.a) < 0 ? -1 : 1;
          oval(c, q.x, q.y + 4.6, 5.8, 2, 'rgba(5,8,25,.5)');
          c.save();
          c.translate(q.x, q.y + 5);
          c.scale(f * 0.5, 0.5);
          person(
            c,
            { hip: 18, lean: 0.04, hf: [10, 4 + Math.sin(q.a) * 5], hb: [-3, 9], aim: Math.asin(Math.sin(q.a)), ...stride(q.x + q.y, f, 60) },
            {
              skin: ['#f2c29b', '#8d5a3b', '#d6a07a'][n]!, top: '#1d4ed8', topDark: '#1e3a8a', legs: '#1e293b', boot: '#0f172a', glove: '#e2e8f0', bulk: 1.3,
              head(d) {
                face(d, ['#f2c29b', '#8d5a3b', '#d6a07a'][n]!);
                shape(d, [[-6.4, -7], [-6, -12], [0, -14], [6, -12], [6.4, -8], [10, -6.8], [9.6, -5.6], [0, -7]], '#1e3a8a', 0.7);
                star(d, 2.6, -10.4, 1.7, GOLD, 0.2);
              },
              hold(d) {
                box(d, -1, -1.7, 9, 3.4, 1, '#334155');
                box(d, 7, -2.6, 3, 5.2, 1, GOLD);
              },
            },
          );
          c.restore();
          if (q.ear) text(c, '?', q.x, q.y - 21, 9, '#67e8f9');
        }]),
      ); // prettier-ignore
      s.p.forEach((r, i) =>
        people.push([r.y, () => {
          const col = SEATS[i]!;
          if (r.out) {
            plate(c, 'Caught!', r.x, r.y - 6, 6.4, '#fca5a5');
            return;
          }
          const f = Math.cos(r.a) < -0.05 ? -1 : 1;
          const win = s.phase !== 'play' && s.phase !== 'ready' && s.last === i;
          oval(c, r.x, r.y + 4.6, 5.6, 2, 'rgba(5,8,25,.5)');
          c.save();
          c.translate(r.x, r.y + 5);
          c.scale(f * 0.48, 0.48);
          person(
            c,
            { hip: win ? 18.5 : 15.6, lean: win ? 0 : 0.32, hf: win ? [6, -18] : [8, 7], hb: win ? [-7, -17] : [2, 9], ...stride(r.x * 0.9 + r.y * 0.9 * f, f, Math.hypot(r.vx, r.vy) > 9 ? 60 : 0) },
            {
              skin: SKIN[i]!, top: '#27272a', topDark: '#111113', legs: '#27272a', boot: col.dark, glove: col.body, bulk: 1.05,
              head(d) {
                face(d, SKIN[i]!);
                shape(d, [[-6, -3.4], [-6.4, -9.6], [0, -13], [5.8, -10], [6, -7], [-1, -7], [-1, -3]], '#27272a', 0.7);
                shape(d, [[-0.6, -7], [6.4, -7], [6.2, -3.4], [0, -3.4]], col.body, 0.6);
                for (const q of [1.6, 4.4]) oval(d, q, -5.2, 1, 1.2, '#fff');
                for (const q of [1.9, 4.7]) oval(d, q, -5.1, 0.5, 0.7, INK);
              },
              chest(d) {
                shape(d, [[-6, -15], [6, -15], [5, -11.6], [-5, -11.6]], col.body, 0.5);
                if (!r.bag.length) return;
                const z = 0.8 + r.bag.length * 0.25;
                oval(d, -9, -8, 6.4 * z, 7 * z, INK);
                oval(d, -9, -8, 5.8 * z, 6.4 * z, '#b45309');
                oval(d, -10, -10, 2, 2.4, '#f59e0b');
              },
            },
          );
          c.restore();
          if (r.lit > 1) gauge(c, r.x, r.y - 23, 14, r.lit / HEIST.caught, '#ef4444');
        }]),
      ); // prettier-ignore
      people.sort((a, b) => a[0] - b[0]).forEach(([, f]) => f());
      for (const q of s.smoke)
        for (let n = 0; n < 9; n++) {
          const a = n * 0.7 + (o.calm() ? 0 : time / 2600);
          const d = n ? HEIST.smokeR * 0.55 : 0;
          const fade = Math.min(1, q.left / 30);
          oval(c, q.x + Math.cos(a) * d, q.y + Math.sin(a) * d * 0.85, 8.4, 7.4, `rgba(203,213,225,${0.42 * fade})`); // prettier-ignore
        }
      g.draw(c, dt);
      const me = s.p[o.seat]!;
      if (!me.out) you(c, me.x, me.y - (me.lit > 1 ? 27 : 22), 0.62, time, o.seat, 8);
      c.translate(-rim, -top);
      // What is in each bag, and the two tricks of the one who plays here.
      s.p.forEach((r, i) => {
        const x = (d: number) => (i ? W - d : d);
        for (let n = 0; n < HEIST.bag; n++) {
          box(c, x(9 + n * 12) - 5, 2.4, 10, 10.4, 2, 'rgba(255,255,255,.14)', 0);
          if (r.bag[n]) jewel(c, x(9 + n * 12), 7.6, r.bag[n]!, 0.82);
        }
        if (i !== o.seat) return;
        const what = [r.whistle ? '' : 'Whistle', r.smoke ? '' : 'Smoke'].filter(Boolean).join(' + '); // prettier-ignore
        text(c, what, x(44), 9.8, 5.4, '#a5f3fc', i ? 'right' : 'left', false);
      });
      c.restore();
    },
  };
}

// ---------------------------------------------------------------- Beat Stage

const LANES = ['#f43f5e', '#22d3ee', '#a3e635', '#facc15'] as const;
export function beatPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const W = o.narrow ? 150 : 210;
  const H = o.narrow ? 150 : 126;
  const mid = W / 2;
  const lane = o.narrow ? 19 : 18;
  const line = H - 20;
  const roof = 15;
  const X = (l: number) => mid + (l - 1.5) * lane;
  const lit = [0, 0, 0, 0];
  let word = '';
  let wordAge = 0;
  const floor = o.narrow ? 86 : H - 14;
  const kx = (i: number) => (i ? W - (o.narrow ? 16 : 32) : o.narrow ? 16 : 32);
  return {
    ratio: W / H,
    at: same,
    fx([, what, , y]) {
      const i = Math.floor(y / 100);
      const l = Math.floor((y % 100) / 10);
      if (i !== o.seat) return;
      if (what === 'note') {
        lit[l] = 1;
        const best = y % 10 === 2;
        word = best ? 'Perfect!' : 'Good';
        wordAge = 0;
        g.burst(X(l), line, best ? 22 : 12, best ? 80 : 50, [LANES[l]!, '#fff'], best ? 1.4 : 1.1);
        if (best) g.ring(X(l), line, 16, '#fff', 300);
      } else if (what === 'swish') {
        word = 'Miss';
        wordAge = 0;
      } else if (what === 'orb') {
        show.hit(0.8);
        word = 'Fog for them!';
        wordAge = -500;
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as BeatState;
      const k = w / W;
      wordAge += dt;
      const now = beatNow(s);
      const beat = s.phase === 'play' ? 1 - ((now / (BEAT.half * 2)) % 1) : 0.5;
      const pump = o.calm() ? 0 : beat * beat;
      const bg = back.get(w, h, 'beat', (d) => {
        d.scale(k, k);
        d.fillStyle = down(d, 0, H, [0, '#1e1b4b'], [0.6, '#581c87'], [1, '#be185d']);
        d.fillRect(0, 0, W, H);
        for (let n = 0; n < 5; n++) {
          const x = ((n + 0.5) * W) / 5;
          const col = LANES[n % 4]!;
          d.globalAlpha = 0.17;
          shape(d, [[x - 3, 0], [x + 3, 0], [x + (some(n) - 0.5) * 90 + 26, H], [x + (some(n) - 0.5) * 90 - 26, H]], col);
          d.globalAlpha = 1;
        }
        // The stage, and the hands of those who watch.
        d.fillStyle = down(d, floor - 6, H, [0, '#4c1d95'], [1, '#1e1b4b']);
        d.fillRect(0, floor - 5, W, H);
        d.fillStyle = '#c084fc';
        d.fillRect(0, floor - 5.6, W, 1);
      }); // prettier-ignore
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(jx, jy);
      // Loudspeakers that move with the bass.
      for (const i of [0, 1]) {
        const x = i ? W - 9 : 9;
        const y = o.narrow ? 112 : 44;
        if (o.narrow) continue;
        box(c, x - 8, y - 14, 16, 30, 2, '#0f172a', 0.8);
        oval(c, x, y + 5, 6 + pump * 0.9, 6 + pump * 0.9, '#475569');
        oval(c, x, y + 5, 3 + pump * 0.6, 3 + pump * 0.6, '#94a3b8');
        oval(c, x, y - 7.6, 3.4, 3.4, '#475569');
      }
      const winner = s.phase === 'over' ? s.won : s.phase === 'point' ? s.last : null;
      s.p.forEach((r, i) => {
        const col = SEATS[i]!;
        const f = i ? -1 : 1;
        const step = Math.floor(now / (BEAT.half * 2));
        const cheer = winner === i;
        const last = r.tap.indexOf(Math.min(...r.tap));
        const hot = r.since < 26 && r.how > 0;
        const arms: [P2, P2][] = [[[9, -16], [-6, 6]], [[12, 2], [-12, -2]], [[7, 6], [-8, -16]], [[6, -20], [-7, -20]]]; // prettier-ignore
        const [hf, hb] = cheer ? arms[3]! : hot ? arms[last]! : [[6, 6 - pump * 3] as P2, [-5, 7 - pump * 3] as P2]; // prettier-ignore
        const size = o.narrow ? 0.62 : 0.94;
        glow(c, kx(i), floor, 30, col.glow, 0.35 + pump * 0.25);
        oval(c, kx(i), floor + 1, 13 * size, 3, 'rgba(10,5,30,.5)');
        c.save();
        c.translate(kx(i), floor + 0.6 - (cheer ? pump * 5 : 0));
        c.scale(f * size, size);
        if (r.how === 0 && r.since < 16) c.rotate(-0.16);
        person(
          c,
          { hip: 18.6 - pump * 2.6, lean: (step % 2 ? 0.12 : -0.1) * (hot ? 1.6 : 1), hf, hb, ff: [step % 2 ? 7 : 4, 0], fb: [step % 2 ? -4 : -7, 0], head: step % 2 ? 0.12 : -0.12 }, // prettier-ignore
          {
            skin: SKIN[i]!,
            top: col.body,
            topDark: col.dark,
            legs: '#f8fafc',
            boot: GOLD,
            glove: SKIN[i]!,
            bulk: 1.12,
            head(d) {
              face(d, SKIN[i]!, r.how === 0 && r.since < 16);
              if (i) for (const [dx, dy] of [[-5, -9], [-1.6, -11.6], [2.4, -11.2], [-6.4, -4.6]] as const) oval(d, dx, dy, 3.4, 3.2, '#18181b'); // prettier-ignore
              else shape(d, [[-6.4, -3], [-7, -10], [-1, -14.4], [6, -10.8], [5, -8], [-2, -8.4], [-3, -2]], '#db2777', 0.7); // prettier-ignore
              // Headphones.
              d.strokeStyle = '#0f172a';
              d.lineWidth = 1.7;
              d.beginPath();
              d.arc(-0.4, -5.6, 7.4, -2.7, -0.5);
              d.stroke();
              oval(d, -2, -4.6, 2.5, 3, '#0f172a');
              oval(d, -2, -4.6, 1.5, 2, GOLD);
            },
            chest(d) {
              star(d, 0.6, -7.6, 3.4, GOLD, 0.4);
            },
          },
        );
        c.restore();
        if (r.fog && i !== o.seat) for (let n = 0; n < 5; n++) oval(c, kx(i) + (n - 2) * 6, floor - 34 - (n % 2) * 5, 6, 5, 'rgba(203,213,225,.45)'); // prettier-ignore
      });
      // The four lanes in front of it all.
      const left = X(0) - lane / 2;
      box(c, left - 2, roof - 2, lane * 4 + 4, H - roof + 6, 4, 'rgba(9,6,30,.9)', 0);
      for (let l = 0; l < 4; l++) {
        lit[l] = Math.max(0, lit[l]! - dt / 200);
        const x = X(l);
        const pressed = s.p[o.seat]!.tap[l]! < 7;
        c.globalAlpha = 0.1 + (pressed ? 0.25 : 0) + lit[l]! * 0.3;
        c.fillStyle = LANES[l]!;
        c.fillRect(x - lane / 2 + 0.6, roof, lane - 1.2, H - roof);
        c.globalAlpha = 1;
        c.strokeStyle = LANES[l]!;
        c.lineWidth = 1.5;
        round(c, x - 7.4, line - 4.6, 14.8, 9.2, 4.4);
        c.stroke();
        if (pressed) {
          c.globalAlpha = 0.5;
          c.fill();
          c.globalAlpha = 1;
        }
        if (!o.narrow)
          text(c, String(l + 1), x, H - 4.4, 6, 'rgba(255,255,255,.75)', 'center', false);
      }
      const me = s.p[o.seat]!;
      const speed = (line - roof) / BEAT.fall;
      c.save();
      c.beginPath();
      c.rect(left, roof, lane * 4, H);
      c.clip();
      for (let n = Math.floor(now / BEAT.half) - 1; n * BEAT.half < now + BEAT.fall; n++) {
        const l = beatNote(s.seed, n);
        if (l < 0 || me.got.includes(n)) continue;
        const d = n * BEAT.half - now;
        if (d < -BEAT.good * 1.6) continue;
        const y = line - d * speed;
        c.globalAlpha = d < -BEAT.good ? 0.3 : 1;
        box(c, X(l) - 7, y - 3.8, 14, 7.6, 3.6, down(c, y - 4, y + 4, [0, '#fff'], [0.35, LANES[l]!], [1, LANES[l]!]), 0.8); // prettier-ignore
        c.globalAlpha = 1;
      }
      if (me.fog) {
        const thick = Math.min(1, me.fog / 24);
        for (let n = 0; n < 16; n++) {
          const x = left + (n % 4) * lane + 9 + Math.sin(time / 700 + n) * (o.calm() ? 0 : 3);
          oval(c, x, roof + 6 + Math.floor(n / 4) * 11, 13, 9, `rgba(203,213,225,${0.62 * thick})`);
        }
      }
      c.restore();
      g.draw(c, dt, 60);
      if (wordAge < 420 && word) {
        const q = ease(Math.max(0, wordAge) / 420);
        c.globalAlpha = 1 - q * 0.8;
        text(c, word, mid, line - 20 - q * 7, word.length > 8 ? 8 : 9.6, word === 'Miss' ? '#fca5a5' : word === 'Good' ? '#bae6fd' : '#fef08a'); // prettier-ignore
        c.globalAlpha = 1;
      }
      if (me.run > 4) {
        const times = beatTimes(me.run);
        plate(c, `${me.run} in a row${times > 1 ? ` · ×${times}` : ''}`, mid, roof + 7, 6, times > 1 ? '#fde047' : '#fff'); // prettier-ignore
      }
      c.restore();
      hud(
        c,
        w,
        s.p.map((r) => ({ small: (r.run % BEAT.run) / BEAT.run, note: r.fog ? 'Fog!' : '' })),
      );
    },
  };
}
