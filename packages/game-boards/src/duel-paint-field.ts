/** Wizard Clash, Tank Arena, Sky Joust, Fort Fight and Dodge Storm: the whole field is in sight. */
import {
  CRATE,
  DODGE,
  FORT,
  JOUST,
  JOUST_CLOUDS,
  TANK,
  TANK_CRATES,
  TANK_WALLS,
  WIZ,
  armX,
  crownY,
  fortSpeed,
  fortX,
  tankGround,
  type DodgeState,
  type FortState,
  type JoustState,
  type Rider,
  type TankState,
  type WizState,
  type Wizard,
} from '@sampledge/contracts';
import type { Ctx } from './kit.js';
import { SEATS, ball, round, type LivePaint, type PaintOptions } from './live-paint.js';
import { Backdrop, INK, Show, TAU, cloud, crownShape, down, ease, face, glow, hud, limb, mix, oval, person, shape, some, stride, text, you, type P2 } from './duel-art.js'; // prettier-ignore

const same = (x: number, y: number) => ({ x, y });
const GOLD = '#facc15';

// ---------------------------------------------------------------- Wizard Clash

function wizard(c: Ctx, q: Wizard, i: number, time: number, won: boolean) {
  const s = SEATS[i]!;
  const f = i ? -1 : 1;
  const cast = q.cast ? ease(q.cast / 8) : 0;
  c.save();
  c.translate(q.x, q.y + 6);
  // The stone they stand on.
  oval(c, 0, 9, 13, 3.4, 'rgba(15,23,42,.18)');
  shape(
    c,
    [
      [-12, 0],
      [12, 0],
      [7, 7],
      [1, 11],
      [-6, 7],
    ],
    '#a78bfa',
    0.8,
  );
  oval(c, 0, 0, 12.4, 3.2, '#ddd6fe');
  c.scale(f, 1);
  c.scale(0.72, 0.72);
  const sway = Math.sin(time / 300 + i) * 1.4;
  const robe = down(c, -30, 0, [0, s.body], [1, s.dark]);
  const hand: P2 = won ? [6, -44] : [mix(9, 16, cast), mix(-19, -25, cast)];
  limb(c, [-2, -25], [-7, -14 + sway * 0.4], 8, -1, 4.6, s.dark);
  c.fillStyle = robe;
  c.strokeStyle = INK;
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-5, -28);
  c.quadraticCurveTo(-8, -12, -10 - sway, 1);
  c.quadraticCurveTo(-4, -2, 0, 1.6);
  c.quadraticCurveTo(5, -2, 9 - sway, 1);
  c.quadraticCurveTo(8, -14, 5, -28);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = GOLD;
  c.fillRect(-7, -14, 13.6, 2.4);
  for (const [x, y] of [
    [-3, -6],
    [3, -9],
    [1, -20],
  ] as const)
    oval(c, x, y, 0.9, 0.9, '#fef9c3');
  c.save();
  c.translate(1, -28);
  face(c, i ? '#d9a077' : '#f2c29b', q.hurt > 6);
  // Beard and hat.
  if (i)
    shape(
      c,
      [
        [-2, -1.4],
        [5.6, -1.4],
        [3.4, 6],
        [1.6, 10],
      ],
      '#f8fafc',
      0.7,
    );
  c.fillStyle = robe;
  c.beginPath();
  c.moveTo(-10, -7.4);
  c.quadraticCurveTo(0, -11.4, 10.4, -7.4);
  c.quadraticCurveTo(5, -6, 0, -6);
  c.quadraticCurveTo(-5, -6, -10, -7.4);
  c.fill();
  c.stroke();
  c.beginPath();
  c.moveTo(-6, -9);
  c.quadraticCurveTo(-3, -18, -8 - sway, -26);
  c.quadraticCurveTo(4, -20, 6.4, -9);
  c.closePath();
  c.fill();
  c.stroke();
  oval(c, 0, -13, 1.6, 1.6, GOLD);
  c.restore();
  // The staff.
  c.strokeStyle = '#78350f';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(hand[0] - 2, hand[1] + 16);
  c.lineTo(hand[0] + 2, hand[1] - 14);
  c.stroke();
  const orb = q.cast ? { fire: '251,146,60', ice: '125,211,252', zap: '250,204,21' }[q.spell] : s.glow; // prettier-ignore
  glow(c, hand[0] + 2, hand[1] - 16, 9 + cast * 8, orb, 0.9);
  ball(c, hand[0] + 2, hand[1] - 16, 3, '#fff', `rgb(${orb})`);
  limb(c, [2, -25], hand, 9, -1, 5, s.body);
  oval(c, hand[0], hand[1], 2.6, 2.6, i ? '#d9a077' : '#f2c29b');
  c.restore();
  if (q.slow) {
    c.fillStyle = 'rgba(186,230,253,.45)';
    c.strokeStyle = '#7dd3fc';
    c.lineWidth = 0.8;
    c.beginPath();
    for (let k = 0; k < 6; k++) c.lineTo(q.x + Math.cos((k / 6) * TAU) * 13, q.y - 4 + Math.sin((k / 6) * TAU) * 17); // prettier-ignore
    c.closePath();
    c.fill();
    c.stroke();
  }
  if (q.g) {
    const young = q.g <= WIZ.mirror;
    c.strokeStyle = young ? '#fde047' : '#c4b5fd';
    c.lineWidth = young ? 2 : 1.3;
    c.fillStyle = young ? 'rgba(253,224,71,.2)' : 'rgba(196,181,253,.24)';
    c.beginPath();
    c.arc(q.x, q.y - 3, 17 + Math.sin(time / 70) * 0.6, 0, 7);
    c.fill();
    c.stroke();
  }
}
export function wizardPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  return {
    ratio: o.narrow ? 1.36 : 1.72,
    at: same,
    fx([, what, x, y]) {
      if (what === 'burn') {
        show.hit(0.6);
        g.burst(x, y, 20, 80, ['#fde047', '#fb923c', '#f43f5e', '#fff'], 1.1);
        g.ring(x, y, 18, '#fff', 280);
      } else if (what === 'boom') {
        show.hit(1);
        g.burst(x, y, 30, 100, ['#fef08a', '#fff', '#c4b5fd'], 1.1);
        g.ring(x, y, WIZ.zapR + 6, '#fde047', 360);
      } else if (what === 'fire') g.burst(x, y, 6, 40, ['#fb923c', '#fde047'], 0.9);
      else if (what === 'ice') g.burst(x, y, 8, 40, ['#bae6fd', '#fff'], 0.9);
      else if (what === 'parry') {
        g.ring(x, y, 24, '#fde047', 340);
        g.burst(x, y, 20, 90, ['#fde047', '#fff'], 0.9);
      } else if (what === 'block') g.burst(x, y, 9, 50, ['#c4b5fd', '#fff'], 0.9);
      else if (what === 'ko') {
        show.hit(1.2);
        g.burst(x, y, 60, 120, ['#c4b5fd', '#fde047', '#fff', '#f472b6'], 1.4);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as WizState;
      const k = w / WIZ.w;
      const bg = back.get(w, h, 'wiz', (d, W, H) => {
        d.fillStyle = down(d, 0, H, [0, '#6d5ce7'], [0.45, '#c4b5fd'], [0.8, '#fbcfe8'], [1, '#fff1f2']); // prettier-ignore
        d.fillRect(0, 0, W, H);
        d.fillStyle = '#fff';
        for (let i = 0; i < 46; i++) d.fillRect(W * some(i), H * 0.45 * some(i + 60), 1.6, 1.6);
        oval(d, W * 0.5, H * 0.24, H * 0.13, H * 0.13, '#fffbeb');
        glow(d, W * 0.5, H * 0.24, H * 0.4, '255,251,235', 0.6);
        // Islands that hang in the air.
        for (const [x, y, r] of [[0.16, 0.36, 0.07], [0.84, 0.32, 0.08], [0.36, 0.55, 0.045], [0.68, 0.58, 0.05]] as const) {
          shape(d, [[W * (x - r), H * y], [W * (x + r), H * y], [W * (x + r * 0.4), H * (y + r * 1.6)], [W * x, H * (y + r * 2.4)], [W * (x - r * 0.5), H * (y + r * 1.4)]], '#8b7ae0');
          oval(d, W * x, H * y, W * r, H * r * 0.42, '#86efac');
          d.fillStyle = '#a78bfa';
          d.fillRect(W * (x - 0.012), H * (y - 0.13), W * 0.024, H * 0.13);
          shape(d, [[W * (x - 0.02), H * (y - 0.13)], [W * x, H * (y - 0.21)], [W * (x + 0.02), H * (y - 0.13)]], '#f472b6');
        }
        // The gorge.
        shape(d, [[0, H], [0, H * 0.74], [W * 0.2, H * 0.8], [W * 0.38, H * 0.9], [W * 0.43, H]], '#7c6fd6');
        shape(d, [[W, H], [W, H * 0.74], [W * 0.8, H * 0.8], [W * 0.62, H * 0.9], [W * 0.57, H]], '#7c6fd6');
        shape(d, [[0, H * 0.75], [W * 0.2, H * 0.81], [W * 0.38, H * 0.91], [W * 0.2, H * 0.85], [0, H * 0.8]], '#86efac');
        shape(d, [[W, H * 0.75], [W * 0.8, H * 0.81], [W * 0.62, H * 0.91], [W * 0.8, H * 0.85], [W, H * 0.8]], '#86efac');
      }); // prettier-ignore
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(jx * 1.8, h / k - WIZ.h - 1 + jy * 1.8);
      for (let i = 0; i < 5; i++) {
        const x = ((time / (90 + i * 20) + i * 55) % (WIZ.w + 60)) - 30;
        cloud(c, x, WIZ.h - 6 + (i % 3) * 3, 7, 'rgba(255,255,255,.55)');
      }
      for (const z of s.zaps) {
        const near = Math.min(1, z.at / WIZ.zapAt);
        if (z.at < WIZ.zapAt) {
          c.strokeStyle = `rgba(253,224,71,${0.5 + near * 0.5})`;
          c.lineWidth = 1.2;
          c.setLineDash([4, 3]);
          c.beginPath();
          c.arc(z.x, z.y, WIZ.zapR, time / 200, time / 200 + TAU);
          c.stroke();
          c.setLineDash([]);
          c.fillStyle = `rgba(253,224,71,${0.12 + near * 0.22})`;
          c.beginPath();
          c.arc(z.x, z.y, WIZ.zapR * near, 0, 7);
          c.fill();
        } else {
          for (const [lw, color] of [[4.5, 'rgba(253,224,71,.6)'], [1.8, '#fff']] as const) {
            c.strokeStyle = color;
            c.lineWidth = lw;
            c.lineJoin = 'miter';
            c.beginPath();
            c.moveTo(z.x + 12, -40);
            for (let q = 1; q < 7; q++) c.lineTo(z.x + 12 - q * 2 + (q % 2 ? 7 : -5) * some(q + z.at), -40 + ((z.y + 40) * q) / 7);
            c.lineTo(z.x, z.y);
            c.stroke();
          }
          glow(c, z.x, z.y, WIZ.zapR + 8, '254,240,138', 0.9);
        }
      } // prettier-ignore
      const winner = s.phase === 'over' ? s.won : s.phase === 'point' ? s.last : null;
      s.p.forEach((q, i) => wizard(c, q, i, time, winner === i && q.hp > 0));
      for (const q of s.shots) {
        const dir = Math.sign(q.vx);
        if (q.k === 'fire') {
          for (let i = 6; i > 0; i--) oval(c, q.x - dir * i * 2.8, q.y + Math.sin(time / 40 + i) * 1.2, 4 - i * 0.5, 3.4 - i * 0.45, i > 3 ? 'rgba(244,63,94,.5)' : 'rgba(251,146,60,.75)'); // prettier-ignore
          glow(c, q.x, q.y, 11, '251,146,60', 0.8);
          ball(c, q.x, q.y, 3.8, '#fef9c3', '#f97316');
        } else {
          glow(c, q.x, q.y, 14, '125,211,252', 0.9);
          c.save();
          c.translate(q.x, q.y);
          c.rotate(time / 200);
          for (let i = 0; i < 3; i++) {
            c.rotate(TAU / 6);
            shape(
              c,
              [
                [0, -7.4],
                [2, 0],
                [0, 7.4],
                [-2, 0],
              ],
              '#e0f2fe',
              0.5,
            );
          }
          c.restore();
        }
      }
      g.draw(c, dt, 40);
      const me = s.p[o.seat]!;
      you(c, me.x, me.y - 32, 0.72, time, o.seat);
      c.restore();
      hud(c, w, s.p.map((q) => ({ bar: q.hp / WIZ.hp, small: q.mp / WIZ.mp, smallColor: ['#e9d5ff', '#9333ea'] }))); // prettier-ignore
    },
  };
}

// ---------------------------------------------------------------- Tank Arena

const GROUND = [
  { a: '#a3d977', b: '#98d06b', wall: ['#e2a76f', '#b8733c'], dot: '#6faf4a' },
  { a: '#f3d9a4', b: '#eed097', wall: ['#d6c3a5', '#a08562'], dot: '#d3ae6b' },
  { a: '#e3f1fb', b: '#d6e9f7', wall: ['#a9c3dd', '#6f8fb2'], dot: '#b4d2ea' },
] as const;
export function tankPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const marks: { x: number; y: number; a: number; life: number }[] = [];
  const rim = 5;
  return {
    ratio: (TANK.w + rim * 2) / (TANK.h + rim * 2),
    at: same,
    fx([, what, x, y]) {
      if (what === 'boom') {
        show.hit(1);
        g.burst(x, y, 34, 80, ['#fef08a', '#fb923c', '#f43f5e', '#57534e'], 1.6);
        g.ring(x, y, 22, '#fff', 340);
      } else if (what === 'shot') g.burst(x, y, 7, 36, ['#fff', '#fde047'], 0.9);
      else if (what === 'crate') g.burst(x, y, 18, 55, ['#d97706', '#fcd34d', '#92400e'], 1.3);
      else if (what === 'wall') g.burst(x, y, 6, 34, ['#fff', '#fde68a'], 0.7);
      else if (what === 'boost') g.ring(x, y, 14, '#7dd3fc', 300);
      else if (what === 'ko') {
        show.hit(1.3);
        g.burst(x, y, 60, 110, ['#fef08a', '#fb923c', '#fff', '#57534e'], 1.8);
        g.ring(x, y, 44, '#fde047', 600);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as TankState;
      const n = tankGround(s.round);
      const look = GROUND[n]!;
      const k = w / (TANK.w + rim * 2);
      const bg = back.get(w, h, `tank${n}`, (d) => {
        d.scale(k, k);
        d.fillStyle = '#475569';
        d.fillRect(0, 0, TANK.w + 20, TANK.h + 20);
        d.translate(rim, rim);
        d.fillStyle = look.a;
        round(d, 0, 0, TANK.w, TANK.h, 4);
        d.fill();
        d.fillStyle = look.b;
        for (let x = 0; x < TANK.w; x += 19)
          for (let y = 0; y < TANK.h; y += 19) if ((x + y) % 38 === 0) d.fillRect(x, y, Math.min(19, TANK.w - x), Math.min(19, TANK.h - y)); // prettier-ignore
        for (let i = 0; i < 70; i++) oval(d, some(i) * TANK.w, some(i + 90) * TANK.h, 0.6 + some(i + 7), 0.6, look.dot); // prettier-ignore
        for (const [x, y, bw, bh] of TANK_WALLS[n]!) {
          d.fillStyle = 'rgba(15,23,42,.25)';
          d.fillRect(x + 2, y + 3, bw, bh);
          d.fillStyle = look.wall[1];
          d.fillRect(x, y, bw, bh + 1);
          d.fillStyle = look.wall[0];
          d.fillRect(x, y - 2.4, bw, bh);
          d.strokeStyle = look.wall[1];
          d.lineWidth = 0.6;
          for (let yy = 0; yy < bh; yy += 4) {
            d.beginPath();
            d.moveTo(x, y - 2.4 + yy);
            d.lineTo(x + bw, y - 2.4 + yy);
            for (let xx = (yy / 4) % 2 ? 2 : 5; xx < bw; xx += 6) {
              d.moveTo(x + xx, y - 2.4 + yy);
              d.lineTo(x + xx, y - 2.4 + Math.min(bh, yy + 4));
            }
            d.stroke();
          }
        }
      });
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(rim + jx * 1.5, rim + jy * 1.5);
      if (s.phase === 'play' && dt)
        for (const t of s.p) if (Math.abs(t.v) > 12 && Math.floor(time / 60) !== Math.floor((time - dt) / 60)) marks.push({ x: t.x, y: t.y, a: t.a, life: 2600 }); // prettier-ignore
      if (s.phase === 'ready') marks.length = 0;
      for (const m of marks) {
        m.life -= dt;
        c.save();
        c.globalAlpha = Math.max(0, m.life / 2600) * 0.24;
        c.translate(m.x, m.y);
        c.rotate(m.a);
        c.fillStyle = '#44403c';
        c.fillRect(-1, -6, 1.8, 3);
        c.fillRect(-1, 3, 1.8, 3);
        c.restore();
      }
      while (marks[0] && marks[0].life <= 0) marks.shift();
      TANK_CRATES[n]!.forEach(([x, y], i) => {
        if (!(s.crates & (1 << i))) return;
        c.fillStyle = 'rgba(15,23,42,.25)';
        c.fillRect(x - CRATE + 1.6, y - CRATE + 2.4, CRATE * 2, CRATE * 2);
        c.fillStyle = '#d97706';
        c.strokeStyle = '#78350f';
        c.lineWidth = 0.8;
        round(c, x - CRATE, y - CRATE - 1, CRATE * 2, CRATE * 2, 1);
        c.fill();
        c.stroke();
        c.beginPath();
        c.moveTo(x - CRATE + 1, y - CRATE);
        c.lineTo(x + CRATE - 1, y + CRATE - 2);
        c.moveTo(x + CRATE - 1, y - CRATE);
        c.lineTo(x - CRATE + 1, y + CRATE - 2);
        c.stroke();
      });
      for (const m of s.mines) {
        const on = m.at > 45 && Math.floor(time / 170) % 2;
        // The other one's mine is harder to see once it is armed.
        c.globalAlpha = m.by === o.seat || m.at < 45 ? 1 : 0.45;
        oval(c, m.x, m.y, 4, 3.6, INK);
        oval(c, m.x, m.y - 0.6, 3.2, 2.7, '#64748b');
        oval(c, m.x, m.y - 0.9, 1.2, 1.1, on ? '#f43f5e' : '#fecdd3');
        c.globalAlpha = 1;
      }
      s.p.forEach((t, i) => {
        const col = SEATS[i]!;
        const dead = t.hp <= 0;
        c.save();
        c.translate(t.x, t.y);
        if (t.hurt && !dead && Math.floor(time / 60) % 2) c.globalAlpha = 0.45;
        c.save();
        c.rotate(t.a);
        c.fillStyle = 'rgba(15,23,42,.28)';
        round(c, -6.5, -5, 15, 13, 2);
        c.fill();
        for (const y of [-7.4, 3.8]) {
          c.fillStyle = '#292524';
          round(c, -7.6, y, 15.2, 3.7, 1.6);
          c.fill();
          c.fillStyle = '#78716c';
          const roll = ((t.x * Math.cos(t.a) + t.y * Math.sin(t.a)) % 3 + 3) % 3; // prettier-ignore
          for (let x = -7 - roll + 3; x < 6.6; x += 3) c.fillRect(x, y + 0.5, 1.1, 2.7);
        }
        const body = c.createLinearGradient(0, -5, 0, 5);
        body.addColorStop(0, dead ? '#78716c' : col.light);
        body.addColorStop(0.4, dead ? '#57534e' : col.body);
        body.addColorStop(1, dead ? '#292524' : col.dark);
        c.fillStyle = body;
        c.strokeStyle = INK;
        c.lineWidth = 0.7;
        round(c, -6.6, -4.8, 13.4, 9.6, 2.4);
        c.fill();
        c.stroke();
        if (t.boost > TANK.boostCool - 26) {
          c.fillStyle = '#38bdf8';
          shape(
            c,
            [
              [-7, -3],
              [-14 - Math.sin(time / 20) * 2, 0],
              [-7, 3],
            ],
            '#7dd3fc',
          );
        }
        const kick = Math.max(0, t.cool - 20) * 0.4;
        c.fillStyle = dead ? '#292524' : col.dark;
        round(c, 1 - kick, -1.5, 10.5, 3, 1);
        c.fill();
        c.stroke();
        round(c, 9.6 - kick, -2, 2.6, 4, 0.8);
        c.fill();
        c.stroke();
        c.restore();
        ball(c, 0, -0.6, 3.9, dead ? '#a8a29e' : '#fff', dead ? '#44403c' : col.body);
        c.strokeStyle = INK;
        c.lineWidth = 0.6;
        c.stroke();
        if (!dead) shape(c, [[0, -3], [0.8, -1.3], [2.4, -1.1], [1.2, 0.1], [1.5, 1.8], [0, 1], [-1.5, 1.8], [-1.2, 0.1], [-2.4, -1.1], [-0.8, -1.3]], '#fff'); // prettier-ignore
        c.restore();
        if (dead) glow(c, t.x, t.y - 3 + Math.sin(time / 90), 9, '251,146,60', 0.6);
      });
      for (const q of s.shells) {
        const a = Math.atan2(q.vy, q.vx);
        const own = SEATS[q.by]!;
        c.strokeStyle = `rgba(${own.glow},.6)`;
        c.lineWidth = 2;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(q.x, q.y);
        c.lineTo(q.x - Math.cos(a) * 7, q.y - Math.sin(a) * 7);
        c.stroke();
        oval(c, q.x, q.y, 2.3, 2.3, INK);
        oval(c, q.x, q.y, 1.6, 1.6, q.n ? '#fde047' : '#fff');
      }
      g.draw(c, dt);
      const me = s.p[o.seat]!;
      you(c, me.x, me.y - 11, 0.62, time, o.seat);
      c.restore();
      hud(c, w, s.p.map((t, i) => ({ hearts: [t.hp, TANK.hp], note: i === o.seat && !t.mine ? 'Mine ready' : '' }))); // prettier-ignore
    },
  };
}

// ---------------------------------------------------------------- Sky Joust

function rider(c: Ctx, r: Rider, i: number, time: number) {
  const s = SEATS[i]!;
  const skin = i ? '#34d399' : '#f472b6';
  const deep = i ? '#047857' : '#be185d';
  const beat = r.flap < 16 ? Math.sin((r.flap / 16) * Math.PI) : 0;
  const wing = r.stun ? 0.7 : mix(-0.75, 0.95, r.flap < 6 ? 1 - beat * 0.2 : beat) + Math.sin(time / 260 + i) * 0.12; // prettier-ignore
  c.save();
  c.scale(r.f, 1);
  c.rotate(Math.max(-0.35, Math.min(0.4, -r.vy / 260)));
  if (r.gone) c.rotate(time / 90);
  c.lineCap = c.lineJoin = 'round';
  const flap = (color: string, x: number, k: number) => {
    c.save();
    c.translate(x, -2);
    c.scale(1, k);
    const y = wing * 15;
    shape(c, [[-3, 0], [-9, y * 0.95 - 3], [-19, y + 2], [-14, y * 0.6 + 3], [-11.5, y * 0.55 + 5], [-7, 4], [4, 2]], color, 0.8); // prettier-ignore
    c.restore();
  };
  flap(deep, 3, 0.8);
  // Tail, body, neck, head.
  for (const [lw, color] of [
    [4.4, INK],
    [3, skin],
  ] as const) {
    c.strokeStyle = color;
    c.lineWidth = lw;
    c.beginPath();
    c.moveTo(-7, 1);
    c.quadraticCurveTo(-15, 5, -19, -1 + Math.sin(time / 200) * 2);
    c.stroke();
  }
  shape(
    c,
    [
      [-18, -3],
      [-23.6, -3.4],
      [-19, 1.6],
    ],
    deep,
    0.6,
  );
  c.strokeStyle = INK;
  c.lineWidth = 0.8;
  c.fillStyle = skin;
  c.beginPath();
  c.ellipse(-1, 1, 9.4, 5.6, 0, 0, 7);
  c.fill();
  c.stroke();
  oval(c, 0, 3.4, 6.6, 2.8, '#fef3c7');
  for (const x of [-5, 2]) limb(c, [x, 5], [x + 1, 9.4], 2.6, 1, 2.2, deep);
  limb(c, [6, -1], [12, -7], 5, -0.6, 4.4, skin);
  c.lineWidth = 0.8;
  c.strokeStyle = INK;
  c.fillStyle = skin;
  round(c, 9, -11.6, 11, 6.6, 3);
  c.fill();
  c.stroke();
  for (const x of [9.6, 12])
    shape(
      c,
      [
        [x, -11],
        [x - 3.4, -15.4],
        [x + 1.8, -11.6],
      ],
      '#fef3c7',
      0.5,
    );
  oval(c, 13.6, -9.6, 1.5, 1.7, '#fff');
  oval(c, 14, -9.5, 0.8, 1, r.stun ? '#f43f5e' : INK);
  oval(c, 18.6, -9, 0.6, 0.6, INK);
  // The rider with the lance.
  limb(c, [-1, -5], [2, 2], 5, 1, 3, '#475569');
  c.fillStyle = s.body;
  round(c, -4.6, -14, 7.4, 9.6, 2.6);
  c.fill();
  c.stroke();
  c.save();
  c.translate(-0.6, -14);
  c.scale(0.68, 0.68);
  ball(c, 0.4, -4.6, 6, '#f8fafc', '#94a3b8');
  c.stroke();
  c.fillStyle = INK;
  round(c, 0.4, -6.4, 6, 2.4, 1);
  c.fill();
  shape(
    c,
    [
      [-1, -10],
      [-7, -16],
      [-5, -9],
    ],
    s.light,
    0.7,
  );
  c.restore();
  c.strokeStyle = INK;
  c.lineWidth = 2.6;
  c.beginPath();
  c.moveTo(-6, -8);
  c.lineTo(23, -4.6);
  c.stroke();
  c.strokeStyle = s.light;
  c.lineWidth = 1.5;
  c.stroke();
  shape(
    c,
    [
      [22, -6.4],
      [28, -4],
      [22, -2.8],
    ],
    '#f8fafc',
    0.6,
  );
  limb(c, [0, -11], [5, -6.8], 4, -1, 2.8, s.dark);
  flap(skin, 0, 1);
  if (r.hot) {
    const k = Math.min(1, (26 - r.hot) / 6);
    for (let q = 0; q < 11; q++) {
      const d = (q / 10) * 40 * k;
      oval(c, 20 + d, -7 + Math.sin(time / 28 + q * 1.7) * (1 + d * 0.12), 2.2 + d * 0.13, 2 + d * 0.12, ['rgba(254,240,138,.9)', 'rgba(251,146,60,.8)', 'rgba(244,63,94,.65)'][q % 3]!); // prettier-ignore
    }
  }
  c.restore();
}
export function joustPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  return {
    ratio: o.narrow ? 1.42 : 1.64,
    at: same,
    fx([, what, x, y]) {
      const Y = -y;
      if (what === 'flap') g.burst(x, Y + 5, 3, 20, ['#fff'], 1);
      else if (what === 'parry') {
        show.hit(0.6);
        g.burst(x, Y, 24, 110, ['#fff', '#fde047'], 1);
        g.ring(x, Y, 22, '#fde047', 320);
      } else if (what === 'burn') g.burst(x, Y, 16, 60, ['#fde047', '#fb923c', '#f43f5e'], 1.2);
      else if (what === 'ko') {
        show.hit(1);
        g.burst(x, Y, 46, 115, ['#fff', '#fde047', '#f472b6', '#34d399'], 1.4);
        g.ring(x, Y, 40, '#fff', 520);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as JoustState;
      const k = w / JOUST.w;
      const bg = back.get(w, h, 'joust', (d, W, H) => {
        d.fillStyle = down(d, 0, H, [0, '#3b9eff'], [0.55, '#a5dcff'], [1, '#fff3d6']);
        d.fillRect(0, 0, W, H);
        glow(d, W * 0.83, H * 0.2, H * 0.4, '255,249,196', 1);
        oval(d, W * 0.83, H * 0.2, H * 0.08, H * 0.08, '#fffbeb');
        for (let i = 0; i < 6; i++) cloud(d, W * some(i + 2), H * (0.12 + some(i + 9) * 0.4), H * 0.05 * (0.7 + some(i)), 'rgba(255,255,255,.5)');
        // A castle far below.
        d.fillStyle = '#93b7e8';
        for (const [x, bw, bh] of [[0.4, 0.05, 0.3], [0.46, 0.09, 0.2], [0.56, 0.05, 0.34], [0.35, 0.05, 0.16]] as const) {
          d.fillRect(W * x, H * (0.92 - bh), W * bw, H * bh);
          shape(d, [[W * (x - 0.008), H * (0.92 - bh)], [W * (x + bw / 2), H * (0.84 - bh)], [W * (x + bw + 0.008), H * (0.92 - bh)]], '#f9a8d4');
          d.fillStyle = '#93b7e8';
        }
        for (let i = 0; i < 8; i++) oval(d, W * (i / 7), H, W * 0.12, H * (0.12 + 0.07 * some(i + 4)), i % 2 ? '#bbf7d0' : '#a7e8bb');
      }); // prettier-ignore
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(jx * 1.6, h / k + jy * 1.6);
      const puff = (x: number, y: number, half: number) => {
        const bob = o.calm() ? 0 : Math.sin(time / 800 + x) * 0.6;
        cloud(c, x, -y + 4 + bob, half * 0.62, 'rgba(100,140,200,.32)');
        cloud(c, x, -y + 2 + bob, half * 0.62, '#fff');
      };
      for (const [x, y, half] of JOUST_CLOUDS) puff(x, y, half);
      for (let x = -10; x < JOUST.w + 30; x += 32) cloud(c, x, -1 + Math.sin(x) * 2, 13, '#fff');
      s.p.forEach((r, i) => {
        if (r.gone && r.y < -25) return;
        for (const dx of [-JOUST.w, 0, JOUST.w]) {
          if (r.x + dx < -30 || r.x + dx > JOUST.w + 30) continue;
          c.save();
          c.translate(r.x + dx, -r.y);
          if (r.safe && !r.gone) c.globalAlpha = 0.6 + 0.35 * Math.sin(time / 45);
          rider(c, r, i, time);
          c.restore();
        }
      });
      g.draw(c, dt, 60);
      const me = s.p[o.seat]!;
      if (!me.gone) you(c, me.x, -me.y - 26, 0.7, time, o.seat);
      c.restore();
      hud(c, w, s.p.map((r) => ({ small: 1 - r.flame / JOUST.flameCool, smallColor: ['#fde68a', '#f97316'], note: r.flame ? '' : 'Fire ready' }))); // prettier-ignore
    },
  };
}

// ---------------------------------------------------------------- Fort Fight

export function fortPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const trail: { x: number; y: number; life: number }[] = [];
  return {
    ratio: o.narrow ? 1.5 : 1.8,
    at: same,
    fx([, what, x, y]) {
      const Y = -y;
      if (what === 'crate') {
        show.hit(0.6);
        g.burst(x, Y, 26, 75, ['#d6d3d1', '#a8a29e', '#fff', '#fcd34d'], 1.8);
      } else if (what === 'wall') g.burst(x, Y, 12, 55, ['#d6d3d1', '#fff'], 1.3);
      else if (what === 'smash') {
        show.hit(1);
        g.burst(x, Y, 36, 110, [GOLD, '#fff', '#f472b6'], 1.6);
        g.ring(x, Y, 28, GOLD, 420);
      } else if (what === 'land') g.burst(x, Y, 9, 40, ['#a3e635', '#84cc16', '#d9f99d'], 1.4);
      else if (what === 'block') {
        g.ring(x, Y, 18, '#67e8f9', 320);
        g.burst(x, Y, 14, 60, ['#67e8f9', '#fff'], 1.1);
      } else if (what === 'ko') {
        show.hit(1.4);
        g.burst(x, Y, 70, 130, [GOLD, '#fff', '#f472b6', '#22d3ee'], 2);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as FortState;
      const k = w / FORT.w;
      const bg = back.get(w, h, 'fort', (d, W, H) => {
        d.fillStyle = down(d, 0, H * 0.9, [0, '#4facfe'], [0.6, '#bfe8ff'], [1, '#fff7e0']);
        d.fillRect(0, 0, W, H);
        glow(d, W * 0.5, H * 0.2, H * 0.34, '255,249,196', 0.9);
        oval(d, W * 0.5, H * 0.2, H * 0.07, H * 0.07, '#fffbeb');
        for (let i = 0; i < 7; i++) shape(d, [[W * (i / 6 - 0.16), H * 0.86], [W * (i / 6), H * (0.4 + 0.18 * some(i + 3))], [W * (i / 6 + 0.16), H * 0.86]], i % 2 ? '#a5c8f0' : '#b7d6f5'); // prettier-ignore
        for (let i = 0; i < 9; i++) oval(d, W * (i / 8), H * 0.92, W * 0.13, H * (0.12 + 0.08 * some(i)), i % 2 ? '#a7e58f' : '#95d97b'); // prettier-ignore
        d.fillStyle = down(d, H * 0.86, H, [0, '#7cc957'], [1, '#4c9a34']);
        d.fillRect(0, H * 0.88, W, H * 0.12);
      });
      c.drawImage(bg, 0, 0);
      for (let i = 0; i < 4; i++) {
        const v = (s.wind || 2) * 1.6;
        const x = (((time / 1000) * v * k * 0.6 + i * w * 0.3) % (w * 1.2) + w * 1.2) % (w * 1.2) - w * 0.1; // prettier-ignore
        cloud(c, x, h * (0.1 + 0.07 * (i % 3)), h * 0.045, 'rgba(255,255,255,.9)');
      }
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.translate(0, h * 0.89);
      c.scale(k, k);
      c.translate(jx * 1.8, jy * 1.8);
      // Whoever plays the right side still sees left as left: both see the same field.
      s.p.forEach((f, i) => {
        const col = SEATS[i]!;
        f.c.forEach((blocks, n) => {
          const x = fortX(i, n) - FORT.block / 2;
          blocks.forEach((hp, row) => {
            const y = -(row + 1) * FORT.block;
            c.fillStyle = down(c, y, y + FORT.block, [0, '#f1ebe0'], [1, '#c9bda8']);
            c.fillRect(x, y, FORT.block, FORT.block);
            c.strokeStyle = '#8a7c66';
            c.lineWidth = 0.6;
            c.strokeRect(x, y, FORT.block, FORT.block);
            c.beginPath();
            c.moveTo(x, y + 4.5);
            c.lineTo(x + FORT.block, y + 4.5);
            c.moveTo(x + 4.5, y);
            c.lineTo(x + 4.5, y + 4.5);
            c.stroke();
            if (hp < FORT.hp) {
              c.strokeStyle = '#44403c';
              c.lineWidth = 0.8;
              c.beginPath();
              c.moveTo(x + 1, y + 1);
              c.lineTo(x + 4, y + 4);
              c.lineTo(x + 3, y + 6);
              c.lineTo(x + 7.6, y + 8.4);
              c.moveTo(x + 4, y + 4);
              c.lineTo(x + 8, y + 2);
              c.stroke();
            }
          });
          if (n !== FORT.crown && blocks.length) {
            // Battlements and a roof for the two tall ones.
            const y = -blocks.length * FORT.block;
            if (n === 1 || n === 3)
              shape(c, [[x - 0.8, y], [x + 4.5, y - 9], [x + 9.8, y]], col.body, 0.7); // prettier-ignore
            else
              for (const dx of [0, 3.4, 6.8]) {
                c.fillStyle = '#e3d9c6';
                c.fillRect(x + dx, y - 2.6, 2.2, 2.8);
              }
          }
        });
        const cx = fortX(i, FORT.crown);
        const cy = -crownY(f);
        if (f.crown) {
          // A little ruler under the crown.
          const jump = o.calm() ? 0 : Math.abs(Math.sin(time / 260 + i)) * 1.2;
          c.fillStyle = col.body;
          c.strokeStyle = INK;
          c.lineWidth = 0.7;
          round(c, cx - 3.6, cy - 2 - jump, 7.2, 7, 2.4);
          c.fill();
          c.stroke();
          oval(c, cx, cy - 4.4 - jump, 3.1, 3.1, i ? '#d9a077' : '#f2c29b');
          const f2 = i ? -1 : 1;
          oval(c, cx + f2 * 1.2, cy - 4.8 - jump, 0.55, 0.8, INK);
          crownShape(c, cx, cy - 8.6 - jump, 3.4);
        } else {
          c.strokeStyle = '#fff';
          c.lineWidth = 1;
          c.beginPath();
          c.moveTo(cx, cy + 5);
          c.lineTo(cx, cy - 10);
          c.stroke();
          shape(
            c,
            [
              [cx, cy - 10],
              [cx + 9, cy - 7 + Math.sin(time / 140)],
              [cx, cy - 4],
            ],
            '#fff',
            0.5,
          );
        }
        if (f.ward) {
          c.fillStyle = 'rgba(103,232,249,.22)';
          c.strokeStyle = `rgba(103,232,249,${0.7 + 0.3 * Math.sin(time / 60)})`;
          c.lineWidth = 1.6;
          c.beginPath();
          c.arc(cx, -14, 50, Math.PI * 0.92, Math.PI * 2.08);
          c.fill();
          c.stroke();
        }
        // The catapult.
        const ax = armX(i);
        const d = i ? -1 : 1;
        c.save();
        c.translate(ax, 0);
        c.scale(d, 1);
        c.lineCap = 'round';
        const swing = f.held ? -0.5 - f.pull * 0.75 : f.thrown < 14 ? mix(0.95, -0.35, f.thrown / 14) : -0.35; // prettier-ignore
        c.save();
        c.translate(-1, -9);
        c.rotate(swing);
        for (const [lw, color] of [
          [3.4, INK],
          [2.2, '#b45309'],
        ] as const) {
          c.strokeStyle = color;
          c.lineWidth = lw;
          c.beginPath();
          c.moveTo(0, 5);
          c.lineTo(0, -13);
          c.stroke();
        }
        oval(c, 0, -14, 3.6, 2.4, '#78350f');
        if (!f.cool) for (let q = 0; q < (f.load ? 3 : 1); q++) ball(c, (q - (f.load ? 1 : 0)) * 2.6, -16.6, 2.6, '#e7e5e4', '#57534e'); // prettier-ignore
        c.restore();
        shape(
          c,
          [
            [-9, -2.4],
            [9, -2.4],
            [3, -11],
            [-3, -11],
          ],
          '#d97706',
          0.8,
        );
        for (const x of [-7, 7]) {
          oval(c, x, -2.2, 3.4, 3.4, INK);
          oval(c, x, -2.2, 2.4, 2.4, '#fbbf24');
          oval(c, x, -2.2, 0.8, 0.8, INK);
        }
        c.restore();
        if (i !== o.seat || s.phase === 'point' || s.phase === 'over') return;
        // Where it aims: the first part of the way, for the one who aims.
        const a = (f.a * Math.PI) / 180;
        const v = fortSpeed(f.held ? f.pull : 0.45);
        c.fillStyle = f.held ? '#fff' : 'rgba(255,255,255,.75)';
        for (let q = 1; q < 9; q++) {
          const t = q * 0.075;
          const x = ax + d * 4 + d * Math.cos(a) * v * t + (s.wind * t * t) / 2;
          const y = 14 + Math.sin(a) * v * t - (FORT.g * t * t) / 2;
          oval(c, x, -y, 1.5 - q * 0.1, 1.5 - q * 0.1, f.held ? '#fff' : 'rgba(255,255,255,.75)');
        }
        const pw = 30;
        c.fillStyle = 'rgba(15,23,42,.7)';
        round(c, ax - pw / 2 - 1, 4, pw + 2, 6, 3);
        c.fill();
        const hue = down(c, 5, 9, [0, '#fef08a'], [1, f.pull > 0.8 ? '#ef4444' : '#f97316']);
        c.fillStyle = hue;
        if (f.pull > 0.03) {
          round(c, ax - pw / 2, 5, Math.max(4, pw * f.pull), 4, 2);
          c.fill();
        }
      });
      for (const q of s.stones) if (dt) trail.push({ x: q.x, y: -q.y, life: 340 });
      for (const q of trail) {
        q.life -= dt;
        oval(c, q.x, q.y, 1.8 * Math.max(0, q.life / 340), 1.8 * Math.max(0, q.life / 340), 'rgba(255,255,255,.75)'); // prettier-ignore
      }
      while (trail[0] && trail[0].life <= 0) trail.shift();
      for (const q of s.stones) {
        oval(c, q.x, -q.y, 3.5, 3.5, INK);
        ball(c, q.x, -q.y, 2.9, '#f5f5f4', '#57534e');
      }
      g.draw(c, dt, 150);
      you(c, armX(o.seat), -34, 0.95, time, o.seat);
      c.restore();
      const n = Math.round(Math.abs(s.wind) / 3);
      const arrow = n ? (s.wind > 0 ? '→' : '←').repeat(Math.max(1, Math.min(4, n))) : '';
      const u = Math.max(w / 130, Math.min(w / 92, 5));
      text(c, n ? `Wind ${arrow}` : 'No wind', w / 2, u * 5, u * 3, '#fff');
      hud(c, w, s.p.map((f) => ({
        hearts: [f.crown, FORT.crownHp],
        note: f.load ? 'Next: three stones' : [!f.triple && 'Triple', !f.wardCool && 'Shield'].filter(Boolean).join(' + ') + (!f.triple || !f.wardCool ? ' ready' : ''),
      }))); // prettier-ignore
    },
  };
}

// ---------------------------------------------------------------- Dodge Storm

export function dodgePaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const rim = 9;
  const spin = [0, 0, 0];
  const COLORS = ['#ef4444', '#22c55e', '#eab308'];
  return {
    ratio: (DODGE.w + rim * 2) / (DODGE.h + rim * 2 + 8),
    at: same,
    fx([, what, x, y]) {
      if (what === 'punch') {
        show.hit(0.8);
        g.burst(x, y, 24, 90, ['#fff', '#fde047', '#fb7185'], 1.2);
        g.ring(x, y, 20, '#fff', 300);
      } else if (what === 'catch') {
        show.hit(0.4);
        g.ring(x, y, 22, '#4ade80', 420);
        g.ring(x, y, 14, '#fff', 320);
        g.burst(x, y, 20, 70, ['#4ade80', '#fff'], 1);
      } else if (what === 'wall') g.burst(x, y, 5, 30, ['#fff'], 0.8);
      else if (what === 'dash') g.burst(x, y, 9, 40, ['#fff', '#fde68a'], 0.9);
      else if (what === 'ko') {
        show.hit(1.2);
        g.burst(x, y, 60, 120, [GOLD, '#fff', '#f472b6', '#22d3ee'], 1.5);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as DodgeState;
      const k = w / (DODGE.w + rim * 2);
      const top = rim + 8;
      const bg = back.get(w, h, 'dodge', (d) => {
        d.scale(k, k);
        d.fillStyle = '#fcd9a8';
        d.fillRect(0, 0, 300, 200);
        d.fillStyle = '#f5cb92';
        for (let y = 0; y < 140; y += 8) d.fillRect(0, y, 300, 4);
        d.strokeStyle = 'rgba(154,88,30,.28)';
        d.lineWidth = 0.4;
        for (let y = 0; y < 140; y += 4)
          for (let x = (y * 7) % 23; x < 240; x += 31) {
            d.beginPath();
            d.moveTo(x, y);
            d.lineTo(x, y + 4);
            d.stroke();
          }
        d.translate(rim, top);
        for (const i of [0, 1]) {
          d.globalAlpha = 0.2;
          d.fillStyle = SEATS[i]!.body;
          d.fillRect((i * DODGE.w) / 2, 0, DODGE.w / 2, DODGE.h);
          d.globalAlpha = 1;
        }
        d.strokeStyle = '#fff';
        d.lineWidth = 1.6;
        d.strokeRect(0, 0, DODGE.w, DODGE.h);
        d.beginPath();
        d.moveTo(DODGE.w / 2, 0);
        d.lineTo(DODGE.w / 2, DODGE.h);
        d.stroke();
        d.beginPath();
        d.arc(DODGE.w / 2, DODGE.h / 2, 15, 0, 7);
        d.stroke();
      });
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(rim + jx * 1.6, top + jy * 1.6);
      const balls = (n: number) => {
        const q = s.b[n]!;
        const v = Math.hypot(q.vx, q.vy);
        spin[n]! += (v * dt) / 3200;
        if (q.by >= 0) {
          const a = Math.atan2(q.vy, q.vx);
          for (let i = 1; i < 6; i++) oval(c, q.x - Math.cos(a) * i * 3.4, q.y - 3 - Math.sin(a) * i * 3.4, 3.6 - i * 0.5, 3.6 - i * 0.5, `rgba(${SEATS[q.by]!.glow},${0.5 - i * 0.08})`); // prettier-ignore
        }
        oval(c, q.x + 0.6, q.y + 2.2, 3.7, 2, 'rgba(67,20,7,.3)');
        const y = q.y - 2.4;
        oval(c, q.x, y, 4.3, 4.3, INK);
        ball(c, q.x, y, 3.7, '#fff', COLORS[n]!);
        c.save();
        c.beginPath();
        c.arc(q.x, y, 3.7, 0, 7);
        c.clip();
        c.strokeStyle = 'rgba(255,255,255,.85)';
        c.lineWidth = 1.1;
        c.translate(q.x, y);
        c.rotate(spin[n]!);
        c.beginPath();
        c.ellipse(0, 0, 1.5, 4, 0, 0, 7);
        c.stroke();
        c.restore();
      };
      const winner = s.phase === 'over' ? s.won : s.phase === 'point' ? s.last : null;
      const things = [
        ...s.p.map((q, i) => ({ y: q.y, draw: () => player(i) })),
        ...s.b.map((q, i) => ({ y: q.y, draw: () => balls(i) })),
      ];
      const player = (i: number) => {
        const r = s.p[i]!;
        const col = SEATS[i]!;
        const dir = i ? -1 : 1;
        const sore = r.safe > 34 || r.hp <= 0;
        oval(c, r.x, r.y + 5, 7.4, 2.8, 'rgba(67,20,7,.3)');
        if (r.pull) {
          c.strokeStyle = r.pull >= DODGE.full ? '#f43f5e' : GOLD;
          c.lineWidth = 1.7;
          c.beginPath();
          c.arc(r.x, r.y - 4, 13, -Math.PI / 2, -Math.PI / 2 + (r.pull / DODGE.full) * TAU);
          c.stroke();
        }
        if (r.grab) {
          c.strokeStyle = '#4ade80';
          c.lineWidth = 1.8;
          c.beginPath();
          c.arc(r.x, r.y - 4, 12.5, dir > 0 ? -1 : Math.PI - 1, dir > 0 ? 1 : Math.PI + 1);
          c.stroke();
        }
        c.save();
        c.translate(r.x, r.y + 5);
        c.scale(dir * 0.56, 0.56);
        if (r.safe && r.hp > 0) c.globalAlpha = 0.6 + 0.35 * Math.sin(time / 42);
        if (r.dash) c.globalAlpha = 0.65;
        if (r.hp <= 0) {
          c.translate(0, -5);
          c.rotate(-1.5);
        }
        const walk = Math.abs(r.vx) + Math.abs(r.vy);
        const win = winner === i;
        const thrown = Math.max(0, 1 - r.thrown / 12);
        const pull = r.pull / DODGE.full;
        const reach: P2 = win ? [6, -16] : r.grab ? [12, -2] : r.has >= 0 ? [mix(10, -9, pull), mix(2, -11, pull)] : [mix(7, 15, thrown), mix(5, -5, thrown)]; // prettier-ignore
        person(
          c,
          {
            hip: 18,
            lean: r.grab ? 0.16 : 0.08 + thrown * 0.35 - pull * 0.25,
            hf: reach,
            hb: win ? [-7, -16] : r.grab ? [11, 3] : [4, 6],
            ...stride(r.x * 0.7 + r.y * dir * 0.7, dir, walk > 14 ? 60 : 0),
          },
          {
            skin: i ? '#c48f68' : '#f2c29b',
            top: col.body,
            topDark: col.dark,
            legs: '#f8fafc',
            boot: col.dark,
            glove: i ? '#c48f68' : '#f2c29b',
            bulk: 1.12,
            head(d) {
              face(d, i ? '#c48f68' : '#f2c29b', sore);
              // Hair, and a band around it.
              shape(d, [[-5.8, -4], [-6.4, -10], [-1, -13], [5, -11.6], [5.6, -8.6], [-2, -8.4]], i ? '#27272a' : '#92400e', 0.7); // prettier-ignore
              d.fillStyle = col.light;
              round(d, -5.6, -9.4, 11.4, 2.2, 1);
              d.fill();
            },
            chest(d) {
              text(d, i ? '7' : '9', -0.5, -4.4, 8, '#fff', 'center', false);
            },
          },
        );
        c.restore();
      };
      things.sort((a, b) => a.y - b.y).forEach((q) => q.draw());
      g.draw(c, dt);
      const me = s.p[o.seat]!;
      you(c, me.x, me.y - 24, 0.66, time, o.seat);
      c.restore();
      hud(
        c,
        w,
        s.p.map((r) => ({ hearts: [r.hp, DODGE.hp] })),
      );
    },
  };
}
