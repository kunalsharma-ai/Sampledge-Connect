/** Tug Titans, Orbit Duel, Paint Wars and Head Football (docs/games-duels.md). */
import {
  FOOT,
  ORBIT,
  PAINT,
  PAINT_BLOCKS,
  TUG,
  paintTiles,
  tugOff,
  type FootballState,
  type Footballer,
  type OrbitState,
  type PaintState,
  type TugState,
  type Tugger,
} from '@sampledge/contracts';
import type { Ctx } from './kit.js';
import { SEATS, ball, round, type LivePaint, type PaintOptions } from './live-paint.js';
import { Backdrop, INK, Show, TAU, cloud, down, ease, face, glow, hud, limb, mix, oval, pale, person, shape, some, stride, text, you, type P2 } from './duel-art.js'; // prettier-ignore

const same = (x: number, y: number) => ({ x, y });
const GOLD = '#facc15';
const SKIN = ['#f2c29b', '#b97a50'] as const;

// ---------------------------------------------------------------- Tug Titans

export function tugPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const W = o.narrow ? 176 : 208;
  const H = o.narrow ? 134 : 124;
  const floor = H - 38;
  const mid = W / 2;
  /** One step of the ribbon on the picture. */
  const K = 0.72;
  const strain = [0, 0];
  let flash = 0;
  const titan = (c: Ctx, r: Tugger, i: number, x: number, won: boolean, time: number, dt: number) => {
    const col = SEATS[i]!;
    const f = i ? -1 : 1;
    const pull = r.pulled < 16 && r.how ? 1 - ease(r.pulled / 16) : 0;
    const want = r.heave ? 1 : Math.max(pull, r.dig ? 0.55 : 0);
    strain[i] = mix(strain[i]!, want, 1 - Math.exp(-dt / 60));
    const k = strain[i]!;
    const slip = r.slip ? ease(Math.min(1, r.slip / 10)) : 0;
    oval(c, x, floor + 1, 19, 3.6, 'rgba(30,20,10,.3)');
    if (r.dig) for (const d of [-9, 4]) oval(c, x + d * f, floor + 0.6, 6, 2.2, '#7c4a1e');
    c.save();
    c.translate(x, floor);
    c.scale(f, 1);
    if (won) c.translate(0, -Math.abs(Math.sin(time / 130)) * 7);
    if (slip) c.rotate(-0.42 * slip);
    const shake = o.calm() ? 0 : Math.sin(time / 28) * 0.5 * k;
    const hand = (dx: number): P2 => won ? [dx, -22] : [dx + shake, 3.5 - k * 1.5];
    person(
      c,
      {
        hip: 19 - k * 5 - (r.dig ? 2 : 0),
        lean: won ? 0 : -0.22 - k * 0.42 + slip * 0.5,
        hf: hand(won ? 7 : 16),
        hb: hand(won ? -8 : 10),
        ff: [won ? 5 : 9 + k * 4, slip * -7],
        fb: [won ? -5 : -5 - k * 3, 0],
        head: won ? 0 : -k * 0.15,
      },
      {
        skin: SKIN[i]!,
        top: col.body,
        topDark: col.dark,
        legs: i ? '#78350f' : '#1e293b',
        boot: '#451a03',
        glove: '#fcd34d',
        bulk: 1.62,
        head(d) {
          d.scale(1.25, 1.25);
          face(d, SKIN[i]!, r.slip > 0);
          if (i) {
            // A horned helmet and a red beard.
            shape(d, [[-5, -3], [5.6, -3.4], [6.4, 1.6], [3, 4], [0, 2.6], [-3.4, 3.6]], '#c2410c', 0.7);
            shape(d, [[-6.2, -6], [-5, -11], [1, -12.6], [5.6, -10.6], [6.4, -6.6]], '#94a3b8', 0.8);
            shape(d, [[-4.4, -10], [-9.4, -12], [-9.8, -17], [-6.4, -13.6], [-2.6, -12]], '#fef3c7', 0.7);
            shape(d, [[3.4, -11.4], [8.6, -12.6], [9.8, -17.4], [5.2, -14.8], [1.6, -12.6]], '#fef3c7', 0.7);
          } else {
            shape(d, [[-6, -4.4], [-6.4, -9.6], [-1, -12.4], [5.4, -10.6], [5.6, -8], [-2, -7.6]], '#1f2937', 0.7);
            oval(d, -6.6, -12, 2.8, 2.8, '#1f2937');
            d.fillStyle = '#f8fafc';
            round(d, -5.9, -9, 11.6, 2.3, 1);
            d.fill();
          }
        },
        chest(d) {
          d.fillStyle = GOLD;
          round(d, -6.8, -1.4, 13.4, 3.4, 1.2);
          d.fill();
          oval(d, 0.6, 0.3, 2.4, 2.4, '#fef08a');
        },
      },
    );
    if (slip || r.heave > 12) {
      for (let n = 0; n < 3; n++) oval(c, 13 + n * 3, -52 + n * 6, 1.1, 1.9, '#7dd3fc', 0.5);
    }
    c.restore();
  }; // prettier-ignore
  return {
    ratio: W / H,
    at: (x) => ({ x: mid + x, y: floor - 30 }),
    fx([, what, x]) {
      const at = mid + x * 0.95;
      if (what === 'punch') {
        flash = 1;
        g.burst(at - Math.sign(x) * 6, floor - 24, 14, 50, [GOLD, '#fff'], 1);
      } else if (what === 'roar') {
        show.hit(1.3);
        g.burst(at, floor - 4, 34, 90, ['#a16207', '#fde68a', '#fff'], 1.6);
        g.ring(at, floor - 24, 34, '#fff', 420);
      } else if (what === 'block') g.ring(at, floor - 20, 24, '#93c5fd', 420);
      else if (what === 'swish') g.burst(at, floor - 2, 8, 34, ['#a16207', '#d6b48a'], 1.2);
      else if (what === 'ko') {
        show.hit(1.6);
        g.burst(mid, floor, 70, 110, ['#6b3f16', '#8b5a2b', '#d6b48a', GOLD], 1.9);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as TugState;
      const k = w / W;
      flash = Math.max(0, flash - dt / 260);
      const bg = back.get(w, h, 'tug', (d) => {
        d.scale(k, k);
        d.fillStyle = down(d, 0, floor, [0, '#38bdf8'], [0.6, '#bae6fd'], [1, '#fef9c3']);
        d.fillRect(0, 0, W, H);
        glow(d, W * 0.8, 26, 46, '255,251,214', 0.9);
        for (const [x, y, r] of [[24, 34, 8], [66, 22, 5], [W - 26, 46, 6]] as const) cloud(d, x, y, r, '#fff');
        for (let i = 0; i < 9; i++) shape(d, [[i * 28 - 26, floor], [i * 28 - 2, floor - 24 - some(i) * 18], [i * 28 + 22, floor]], i % 2 ? '#86c98a' : '#6fb87a');
        // Tents with flags, and people who watch.
        for (const [x, col] of [[20, '#f43f5e'], [W - 20, '#8b5cf6'], [54, '#f59e0b'], [W - 56, '#14b8a6']] as const) {
          shape(d, [[x - 13, floor - 4], [x, floor - 33], [x + 13, floor - 4]], col);
          shape(d, [[x - 4, floor - 4], [x, floor - 33], [x + 4, floor - 4]], '#fff7ed');
          shape(d, [[x, floor - 39], [x + 7, floor - 36.5], [x, floor - 34]], col);
          d.fillStyle = INK;
          d.fillRect(x - 0.4, floor - 39, 0.8, 7);
        }
        for (let i = 0; i < W / 5; i++) {
          const y = floor - 7 - some(i + 9) * 4;
          oval(d, i * 5 + 2, y + 5, 3.2, 5, ['#f472b6', '#60a5fa', '#fbbf24', '#34d399', '#a78bfa'][i % 5]!);
          oval(d, i * 5 + 2, y - 1.4, 2.3, 2.5, ['#f2c29b', '#8d5a3b', '#d6a07a'][i % 3]!);
        }
        d.fillStyle = down(d, floor - 3, H, [0, '#65a30d'], [1, '#3f6212']);
        d.fillRect(0, floor - 3, W, H);
        for (let i = 0; i < 70; i++) {
          d.fillStyle = i % 2 ? '#84cc16' : '#4d7c0f';
          d.fillRect(some(i) * W, floor - 1 + some(i + 50) * (H - floor), 2.4, 0.9);
        }
        oval(d, mid, floor + 7, 27, 7, '#5b3413');
        oval(d, mid, floor + 6.2, 24.6, 5.6, '#7c4a1e');
        oval(d, mid - 6, floor + 5, 8, 1.6, '#a16207');
      }); // prettier-ignore
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(jx * 1.6, jy * 1.6);
      const x = mid + s.x * K;
      // The two lines the ribbon must cross.
      for (const i of [0, 1]) {
        const at = mid + (i ? 1 : -1) * TUG.line * K;
        c.fillStyle = '#fff';
        c.fillRect(at - 0.7, floor - 1, 1.4, 14);
        c.fillStyle = INK;
        c.fillRect(at - 0.5, floor - 17, 1, 17);
        shape(c, [[at, floor - 17], [at + (i ? 9 : -9), floor - 14], [at, floor - 11]], SEATS[i]!.body, 0.5); // prettier-ignore
      }
      const winner = s.phase === 'over' ? s.won : s.phase === 'point' ? s.last : null;
      const gap = o.narrow ? 50 : 60;
      const hands = floor - 31;
      const ends = [x - gap, x + gap] as const;
      if (winner === null || s.phase === 'point') {
        const slack = 1.5 + Math.sin(time / 90) * (o.calm() ? 0 : 0.5);
        const line = (width: number, color: string, dash: number[] = []) => {
          c.strokeStyle = color;
          c.lineWidth = width;
          c.lineCap = 'round';
          c.setLineDash(dash);
          c.beginPath();
          c.moveTo(ends[0] - 12, hands + 12);
          c.quadraticCurveTo(ends[0] - 2, hands + 1, ends[0] + 8, hands);
          c.quadraticCurveTo(x, hands + slack, ends[1] - 8, hands);
          c.quadraticCurveTo(ends[1] + 2, hands + 1, ends[1] + 12, hands + 12);
          c.stroke();
          c.setLineDash([]);
        };
        line(4, INK);
        line(2.8, '#e7c48a');
        line(2.8, 'rgba(146,84,28,.65)', [1.2, 2.6]);
        shape(c, [[x - 2.6, hands - 2.4], [x + 2.6, hands - 2.4], [x + 3.4, hands + 13], [x, hands + 9.4], [x - 3.4, hands + 13]], '#ef4444', 0.8); // prettier-ignore
      }
      s.p.forEach((r, i) =>
        titan(c, r, i, ends[i]!, winner === i && s.phase !== 'ready', time, dt),
      );
      g.draw(c, dt, 90);
      you(c, ends[o.seat]!, floor - 64, 0.95, time, o.seat, 13);
      // The beat: two marks run to the middle and meet there.
      if (s.phase !== 'over') {
        const y = H - 11;
        const half = o.narrow ? 46 : 54;
        const off = s.phase === 'play' ? tugOff(s) : -99;
        const step = half / (TUG.slow / 2);
        const me = s.p[o.seat]!;
        c.fillStyle = 'rgba(15,23,42,.78)';
        round(c, mid - half - 6, y - 8, half * 2 + 12, 16, 8);
        c.fill();
        c.fillStyle = 'rgba(74,222,128,.4)';
        round(c, mid - TUG.good * step, y - 5.5, TUG.good * step * 2, 11, 4);
        c.fill();
        c.fillStyle = Math.abs(off) <= TUG.perfect ? '#fef08a' : '#4ade80';
        round(c, mid - TUG.perfect * step, y - 6.5, TUG.perfect * step * 2, 13, 4);
        c.fill();
        const d = Math.min(half, Math.abs(off) * step);
        for (const f of [-1, 1]) {
          c.fillStyle = off > 0 ? 'rgba(255,255,255,.35)' : '#fff';
          round(c, mid + f * d - 1.6, y - 7, 3.2, 14, 1.6);
          c.fill();
        }
        if (me.pulled < 34 && s.phase === 'play') {
          const words = [
            'Off the beat',
            'Good',
            me.combo > 1 ? `Perfect ×${me.combo}` : 'Perfect!',
          ];
          text(c, words[me.how]!, mid, floor - 46, 9, ['#fca5a5', '#bbf7d0', '#fef08a'][me.how]!);
        }
      }
      c.restore();
      hud(
        c,
        w,
        s.p.map((r) => ({
          bar: r.grip / 100,
          small: r.power / TUG.full,
          note: r.power >= TUG.full ? 'Heave ready!' : r.dig ? 'Dug in' : '',
        })),
      );
    },
  };
}

// ---------------------------------------------------------------- Orbit Duel

export function orbitPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const trails: P2[][] = [[], []];
  return {
    ratio: ORBIT.w / ORBIT.h,
    at: same,
    fx([, what, x, y]) {
      if (what === 'boom') {
        show.hit(1);
        g.burst(x, y, 34, 90, ['#fff', '#fde047', '#fb923c', '#ef4444'], 1.3);
        g.ring(x, y, 24, '#fff', 380);
      } else if (what === 'hit') g.burst(x, y, 8, 40, ['#fdba74', '#fff'], 0.8);
      else if (what === 'block') {
        g.ring(x, y, 13, '#67e8f9', 320);
        g.burst(x, y, 10, 60, ['#67e8f9', '#fff'], 0.8);
      } else if (what === 'wall') g.burst(x, y, 7, 40, ['#a5b4fc'], 0.8);
      else if (what === 'bolt') g.burst(x, y, 12, 40, ['#f0abfc', '#fff'], 0.9);
      else if (what === 'ko') {
        show.hit(1.8);
        g.burst(x, y, 80, 130, ['#fff', '#fde047', '#fb923c', '#f472b6', '#67e8f9'], 1.6);
        g.ring(x, y, 60, '#fff', 700);
        g.ring(x, y, 36, '#fde047', 560);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as OrbitState;
      const k = w / ORBIT.w;
      const mx = ORBIT.w / 2;
      const my = ORBIT.h / 2;
      const bg = back.get(w, h, 'orbit', (d) => {
        d.scale(k, k);
        d.fillStyle = down(d, 0, ORBIT.h, [0, '#1e1b4b'], [0.5, '#312e81'], [1, '#4a1d6e']);
        d.fillRect(0, 0, ORBIT.w, ORBIT.h);
        glow(d, 34, 24, 60, '56,189,248', 0.3);
        glow(d, 168, 98, 66, '244,114,182', 0.32);
        glow(d, 150, 16, 40, '129,140,248', 0.35);
        for (let i = 0; i < 150; i++) {
          const r = 0.2 + some(i + 3) * 0.55;
          oval(d, some(i) * ORBIT.w, some(i + 400) * ORBIT.h, r, r, `rgba(255,255,255,${0.35 + some(i + 90) * 0.6})`); // prettier-ignore
        }
        // A far moon with its own shade.
        ball(d, 22, 100, 8, '#e2e8f0', '#64748b');
        oval(d, 19, 98, 1.8, 1.4, 'rgba(71,85,105,.5)');
        oval(d, 25, 103, 1.3, 1, 'rgba(71,85,105,.5)');
        // Where the pull is strong.
        for (const r of [28, 43, 60]) {
          d.strokeStyle = `rgba(165,180,252,${0.34 - r / 240})`;
          d.lineWidth = 0.5;
          d.setLineDash([2, 3]);
          d.beginPath();
          d.arc(mx, my, r, 0, 7);
          d.stroke();
        }
        d.setLineDash([]);
      });
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(jx * 1.6, jy * 1.6);
      // The planet turns: its bands and storms run over it.
      const R = ORBIT.planet;
      glow(c, mx, my, R * 2.4, '251,146,60', 0.55);
      const ring = (front: boolean) => {
        c.strokeStyle = 'rgba(254,215,170,.85)';
        c.lineWidth = 2.2;
        c.beginPath();
        c.ellipse(mx, my, R * 1.72, R * 0.46, -0.32, front ? 0 : Math.PI, front ? Math.PI : TAU);
        c.stroke();
        c.strokeStyle = 'rgba(251,146,60,.8)';
        c.lineWidth = 0.8;
        c.beginPath();
        c.ellipse(mx, my, R * 1.9, R * 0.55, -0.32, front ? 0 : Math.PI, front ? Math.PI : TAU);
        c.stroke();
      };
      ring(false);
      c.save();
      c.beginPath();
      c.arc(mx, my, R, 0, 7);
      c.clip();
      ball(c, mx, my, R * 1.5, '#ffedd5', '#ea580c');
      c.translate(mx, my);
      c.rotate(-0.32);
      for (const [y, tall, col] of [
        [-8, 2.6, '#fdba74'],
        [-3, 3.4, '#9a3412'],
        [2.6, 2.2, '#fde68a'],
        [6.6, 3, '#b45309'],
      ] as const) {
        // prettier-ignore
        c.fillStyle = col;
        c.globalAlpha = 0.5;
        c.fillRect(-R, y, R * 2, tall);
      }
      c.globalAlpha = 0.75;
      const spin = o.calm() ? 0 : ((time / 90) % (R * 4)) - R * 2;
      oval(c, spin, 1, 3.6, 2, '#fff7ed');
      c.globalAlpha = 1;
      c.restore();
      const g2 = c.createRadialGradient(mx - R * 0.5, my - R * 0.5, R * 0.5, mx, my, R);
      g2.addColorStop(0, 'rgba(0,0,0,0)');
      g2.addColorStop(1, 'rgba(60,10,40,.42)');
      oval(c, mx, my, R, R, g2);
      ring(true);
      for (const q of s.q) {
        const col = SEATS[q.by]!;
        const a = Math.atan2(q.vy, q.vx);
        const long = q.seek ? 12 : 8;
        const gl = c.createLinearGradient(
          q.x,
          q.y,
          q.x - Math.cos(a) * long,
          q.y - Math.sin(a) * long,
        );
        gl.addColorStop(0, `rgba(${col.glow},.95)`);
        gl.addColorStop(1, `rgba(${col.glow},0)`);
        c.strokeStyle = gl;
        c.lineWidth = q.seek ? 3.4 : 2.2;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(q.x, q.y);
        c.lineTo(q.x - Math.cos(a) * long, q.y - Math.sin(a) * long);
        c.stroke();
        glow(c, q.x, q.y, q.seek ? 7 : 4.5, col.glow, 0.9);
        oval(c, q.x, q.y, q.seek ? 2.3 : 1.4, q.seek ? 2.3 : 1.4, '#fff');
        if (q.seek) {
          c.strokeStyle = '#f0abfc';
          c.lineWidth = 0.7;
          c.beginPath();
          c.arc(q.x, q.y, 4 + Math.sin(time / 60), 0, 7);
          c.stroke();
        }
      }
      s.p.forEach((r, i) => {
        const col = SEATS[i]!;
        const tr = trails[i]!;
        if (s.phase === 'ready') tr.length = 0;
        tr.push([r.x, r.y]);
        if (tr.length > 26) tr.shift();
        for (let n = 1; n < tr.length; n++) {
          c.strokeStyle = `rgba(${col.glow},${(n / tr.length) * 0.5})`;
          c.lineWidth = (n / tr.length) * 2.4;
          c.beginPath();
          c.moveTo(...tr[n - 1]!);
          c.lineTo(...tr[n]!);
          c.stroke();
        }
        if (!r.hp && s.phase !== 'play') return;
        c.save();
        if (r.safe) pale(c, time, o.calm());
        c.translate(r.x, r.y);
        c.rotate(r.a);
        c.scale(1.2, 1.2);
        if (r.burn) {
          const f = 5 + (o.calm() ? 0 : Math.sin(time / 22) * 2);
          shape(
            c,
            [
              [-4, -2],
              [-5 - f, 0],
              [-4, 2],
            ],
            '#fb923c',
          );
          shape(
            c,
            [
              [-4, -1.1],
              [-4.5 - f * 0.55, 0],
              [-4, 1.1],
            ],
            '#fef9c3',
          );
        }
        shape(
          c,
          [
            [-1, -2],
            [-5.4, -6.4],
            [-3.4, -1.4],
          ],
          col.dark,
          0.6,
        );
        shape(
          c,
          [
            [-1, 2],
            [-5.4, 6.4],
            [-3.4, 1.4],
          ],
          col.dark,
          0.6,
        );
        shape(c, [[8, 0], [2.6, -3], [-4, -2.8], [-3, 0], [-4, 2.8], [2.6, 3]], down(c, -3, 3, [0, col.light], [0.6, col.body]), 0.7); // prettier-ignore
        oval(c, 2, 0, 2.2, 1.5, '#e0f2fe');
        oval(c, 2.5, -0.5, 1, 0.5, '#fff');
        c.restore();
        if (r.shield) {
          c.globalAlpha = Math.min(1, r.shield / 10);
          c.strokeStyle = '#67e8f9';
          c.lineWidth = 1.2;
          c.fillStyle = 'rgba(103,232,249,.22)';
          c.beginPath();
          c.arc(r.x, r.y, 10.5, 0, 7);
          c.fill();
          c.stroke();
          c.globalAlpha = 1;
        }
      });
      g.draw(c, dt);
      const me = s.p[o.seat]!;
      you(c, me.x, me.y - 11, 0.7, time, o.seat);
      c.restore();
      hud(
        c,
        w,
        s.p.map((r) => ({
          hearts: [r.hp, ORBIT.hp],
          note: [r.seek ? '' : 'Seeker', r.shieldCool ? '' : 'Shield'].filter(Boolean).join(' + '),
        })),
      );
    },
  };
}

// ---------------------------------------------------------------- Paint Wars

export function paintPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const rim = 7;
  const top = 15;
  const T = PAINT.tile;
  const wet = typeof document === 'undefined' ? null : document.createElement('canvas');
  let was = '';
  /** The painted floor, drawn again only when a tile changed. */
  const floor = (s: PaintState, k: number) => {
    const key = `${k}:${s.g}`;
    if (!wet || was === key) return wet;
    was = key;
    wet.width = Math.round(PAINT.w * k);
    wet.height = Math.round(PAINT.h * k);
    const d = wet.getContext('2d')!;
    d.scale(k, k);
    d.beginPath();
    d.rect(0, 0, PAINT.w, PAINT.h);
    d.clip();
    const t = paintTiles(s.g);
    for (const i of [0, 1]) {
      const col = SEATS[i]!;
      // First a darker edge, then the paint over it: neighbours flow together.
      for (const [grow, color] of [[1.3, col.dark], [0.55, col.body]] as const) {
        d.fillStyle = color;
        d.globalAlpha = grow > 1 ? 0.35 : 1;
        d.beginPath();
        t.forEach((q, n) => {
          if (q !== String(i)) return;
          const x = ((n % PAINT.cols) + 0.5) * T;
          const y = (Math.floor(n / PAINT.cols) + 0.5) * T;
          const r = T / 2 + grow + some(n) * 0.9;
          d.roundRect(x - r, y - r, r * 2, r * 2, r * 0.75);
        });
        d.fill();
      }
      d.globalAlpha = 0.5;
      d.fillStyle = col.light;
      t.forEach((q, n) => {
        if (q !== String(i) || some(n + 7) < 0.62) return;
        const x = ((n % PAINT.cols) + 0.2 + some(n + 1) * 0.5) * T;
        const y = (Math.floor(n / PAINT.cols) + 0.25 + some(n + 2) * 0.4) * T;
        d.beginPath();
        d.ellipse(x, y, 1.5, 0.7, -0.5, 0, 7);
        d.fill();
      });
      d.globalAlpha = 1;
    }
    return wet;
  }; // prettier-ignore
  return {
    ratio: (PAINT.w + rim * 2) / (PAINT.h + rim + top),
    at: same,
    fx([, what, x, y]) {
      if (what === 'punch') {
        show.hit(0.5);
        g.burst(x, y, 20, 70, ['#fff', '#a5b4fc', '#fdba74'], 1.4);
      } else if (what === 'hit') g.burst(x, y, 6, 34, ['#fff'], 0.9);
      else if (what === 'boom') {
        show.hit(1.4);
        g.burst(x, y, 60, 130, ['#fff', '#a5b4fc', '#fdba74', GOLD], 2);
        g.ring(x, y, 30, '#fff', 420);
      } else if (what === 'ko') {
        show.hit(1);
        g.burst(x, y, 40, 100, ['#fff', GOLD, '#f472b6'], 1.8);
        g.ring(x, y, 20, '#fff', 380);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as PaintState;
      const k = w / (PAINT.w + rim * 2);
      const bg = back.get(w, h, 'paint', (d) => {
        d.scale(k, k);
        d.fillStyle = '#334155';
        d.fillRect(0, 0, 300, 200);
        d.fillStyle = '#475569';
        for (let i = -10; i < 40; i++) shape(d, [[i * 9, 0], [i * 9 + 4, 0], [i * 9 - 16, 20 + PAINT.h * 2], [i * 9 - 20, 20 + PAINT.h * 2]], 'rgba(255,255,255,.05)'); // prettier-ignore
        d.translate(rim, top);
        d.fillStyle = INK;
        round(d, -2, -2, PAINT.w + 4, PAINT.h + 4, 4);
        d.fill();
        for (let r = 0; r < PAINT.rows; r++)
          for (let q = 0; q < PAINT.cols; q++) {
            d.fillStyle = (r + q) % 2 ? '#f1f5f9' : '#e2e8f0';
            d.fillRect(q * T, r * T, T, T);
          }
      });
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      c.translate(rim + jx * 1.4, top + jy * 1.4);
      const f = floor(s, k);
      if (f) c.drawImage(f, 0, 0, PAINT.w, PAINT.h);
      for (const q of s.q) {
        const col = SEATS[q.by]!;
        oval(c, q.x, q.y + 3, 2.6, 1.3, 'rgba(15,23,42,.25)');
        for (let n = 3; n >= 0; n--) oval(c, q.x - (q.vx / 150) * n * 2.6, q.y - 2 - (q.vy / 150) * n * 2.6, 2.9 - n * 0.55, 2.9 - n * 0.55, n ? col.body : col.light); // prettier-ignore
      }
      const winner = s.phase === 'over' ? s.won : s.phase === 'point' ? s.last : null;
      const block = (n: number) => {
        const [bx, by, bw, bh] = PAINT_BLOCKS[n]!;
        const x = bx * T;
        const y = by * T;
        const bwT = bw * T;
        const bhT = bh * T;
        c.fillStyle = 'rgba(15,23,42,.28)';
        round(c, x + 1.6, y + 1.6, bwT, bhT, 3);
        c.fill();
        // A big paint pot, seen a little from the front.
        const col = ['#f43f5e', '#22c55e', '#eab308', '#06b6d4', '#a855f7'][n]!;
        const cx = x + bwT / 2;
        c.fillStyle = down(c, y - 4, y + bhT, [0, '#e2e8f0'], [1, '#94a3b8']);
        c.strokeStyle = INK;
        c.lineWidth = 0.8;
        round(c, x + 0.6, y - 2, bwT - 1.2, bhT + 1.4, 4);
        c.fill();
        c.stroke();
        c.fillStyle = col;
        c.fillRect(x + 1, y + 4.4, bwT - 2, 5);
        oval(c, cx, y - 1, bwT / 2 - 0.4, 3.8, INK);
        oval(c, cx, y - 1, bwT / 2 - 1.2, 3.1, col);
        oval(c, cx - 1.8, y - 1.7, 2.4, 0.9, 'rgba(255,255,255,.65)');
      };
      const player = (i: number) => {
        const r = s.p[i]!;
        const col = SEATS[i]!;
        if (r.out) {
          // Only a splash is left, for two seconds.
          for (let n = 0; n < 7; n++) oval(c, r.x + Math.cos(n * 0.9) * (4 + some(n) * 5), r.y + Math.sin(n * 0.9) * (3 + some(n + 4) * 3), 3, 2.3, SEATS[1 - i]!.body); // prettier-ignore
          text(c, String(Math.ceil(r.out / 60)), r.x, r.y + 3, 9);
          return;
        }
        const face0 = Math.cos(r.a) < -0.05 ? -1 : 1;
        oval(c, r.x, r.y + 4.6, 6.6, 2.5, 'rgba(15,23,42,.32)');
        c.save();
        c.translate(r.x, r.y + 5);
        c.scale(face0 * 0.52, 0.52);
        if (r.safe) pale(c, time, o.calm());
        const tilt = Math.asin(Math.sin(r.a));
        const win = winner === i;
        person(
          c,
          {
            hip: 18,
            lean: 0.12,
            hf: win ? [6, -17] : [11, 5 + tilt * 7],
            hb: win ? [-7, -16] : [6, 8],
            aim: win ? -1 : tilt * 0.9,
            ...stride(r.x * 0.8 + r.y * 0.8 * face0, face0, Math.hypot(r.vx, r.vy) > 12 ? 60 : 0),
          },
          {
            skin: SKIN[i]!,
            top: '#f8fafc',
            topDark: '#cbd5e1',
            legs: col.body,
            boot: col.dark,
            glove: SKIN[i]!,
            bulk: 1.12,
            head(d) {
              face(d, SKIN[i]!, r.hit > 1);
              shape(d, [[-6, -6.4], [-5.6, -11.6], [0, -13.6], [5.4, -11.8], [5.8, -8], [10, -7.4], [9.6, -6.2]], col.body, 0.8); // prettier-ignore
              for (let n = 0; n < r.hit; n++)
                oval(d, -3 + n * 3.4, -3 + n * 1.4, 2.2, 1.9, SEATS[1 - i]!.body);
            },
            chest(d) {
              d.fillStyle = col.body;
              round(d, -5, -9, 9.6, 11, 2);
              d.fill();
              d.fillRect(-4.4, -14, 1.7, 6);
              d.fillRect(2.4, -14, 1.7, 6);
            },
            hold(d) {
              // The paint gun, with its tank on top.
              d.strokeStyle = INK;
              d.lineWidth = 0.8;
              d.fillStyle = '#475569';
              round(d, -4, -3, 17, 5, 1.6);
              d.fill();
              d.stroke();
              d.fillStyle = col.light;
              round(d, -1, -9, 9, 6.4, 2);
              d.fill();
              d.stroke();
              d.fillStyle = col.body;
              const full = (r.ink / PAINT.ink) * 5.4;
              d.fillRect(-0.4, -3.1 - full, 7.8, full);
            },
          },
        );
        c.restore();
        if (r.bomb >= PAINT.bomb) {
          c.strokeStyle = GOLD;
          c.lineWidth = 1;
          c.setLineDash([2.4, 2]);
          c.beginPath();
          c.ellipse(r.x, r.y + 4, 9.5, 4.6, 0, time / 300, time / 300 + TAU);
          c.stroke();
          c.setLineDash([]);
        }
      };
      [
        ...s.p.map((q, i) => ({ y: q.y, draw: () => player(i) })),
        ...PAINT_BLOCKS.map(([, y, , bh], i) => ({ y: (y + bh) * T - 4, draw: () => block(i) })),
      ]
        .sort((a, b) => a.y - b.y)
        .forEach((q) => q.draw());
      g.draw(c, dt);
      const me = s.p[o.seat]!;
      if (!me.out) you(c, me.x, me.y - 22, 0.64, time, o.seat, 9);
      // How much of the floor is whose.
      c.translate(0, -top);
      const [a = 0, b = 0] = s.score;
      c.fillStyle = 'rgba(15,23,42,.8)';
      round(c, 60, 3.4, PAINT.w - 120, 7.2, 3.6);
      c.fill();
      const long = PAINT.w - 122;
      c.fillStyle = SEATS[0]!.body;
      round(c, 61, 4.4, Math.max(5, (long * a) / 100), 5.2, 2.6);
      c.fill();
      c.fillStyle = SEATS[1]!.body;
      const lb = Math.max(5, (long * b) / 100);
      round(c, 61 + long - lb, 4.4, lb, 5.2, 2.6);
      c.fill();
      c.restore();
      hud(
        c,
        w,
        s.p.map((r) => ({
          small: r.bomb / PAINT.bomb,
          note: r.bomb >= PAINT.bomb ? 'Bomb ready!' : '',
        })),
      );
    },
  };
}

// ---------------------------------------------------------------- Head Football

export function footballPaint(o: PaintOptions): LivePaint {
  const show = new Show(o);
  const back = new Backdrop();
  const g = show.glitter;
  const low = 15;
  const H = FOOT.h + low;
  const at = (x: number, y: number) => ({ x, y: FOOT.h - y });
  let spin = 0;
  let cheer = 0;
  const kid = (c: Ctx, r: Footballer, i: number, s: FootballState, time: number, won: boolean) => {
    const col = SEATS[i]!;
    const dir = i ? -1 : 1;
    const y = FOOT.h - r.y;
    oval(c, r.x, FOOT.h + 1.4, 11 - r.y * 0.07, 2.4, 'rgba(6,40,20,.35)');
    c.save();
    c.translate(r.x, y);
    c.scale(dir, 1);
    if (r.hot) glow(c, 0, -14, 24, '251,146,60', 0.6 + Math.sin(time / 60) * 0.2);
    if (r.stun) c.rotate(-0.35);
    const run = Math.abs(r.vx) > 14 && r.y <= 0;
    const a = (r.x * dir) / 4.6;
    const kick = r.kick ? ease(1 - Math.abs(r.kick - 7) / 7) : 0;
    const back0: P2 = run ? [-4 + Math.cos(a) * -5, Math.min(-1.4, Math.sin(a) * -4)] : [-4, -1.4];
    const front: P2 = kick ? [mix(3, 15, kick), mix(-1.4, -9, kick)] : run ? [2 + Math.cos(a + 3.1) * -5, Math.min(-1.4, Math.sin(a + 3.1) * -4)] : [3.4, -1.4]; // prettier-ignore
    const boot = ([x, by]: P2, turn: number) => {
      c.save();
      c.translate(x, by);
      c.rotate(turn);
      c.fillStyle = col.dark;
      c.strokeStyle = INK;
      c.lineWidth = 0.7;
      round(c, -3, -2.4, 8.4, 4, 1.8);
      c.fill();
      c.stroke();
      c.fillStyle = '#fff';
      c.fillRect(-1.6, 0.8, 6, 0.8);
      c.restore();
    };
    limb(c, [-1.6, -7], back0, 4, 1, 3, '#f8fafc');
    boot(back0, 0);
    c.fillStyle = down(c, -13, -4, [0, col.body], [1, col.dark]);
    c.strokeStyle = INK;
    c.lineWidth = 0.8;
    round(c, -5, -13, 10, 9, 3.2);
    c.fill();
    c.stroke();
    limb(c, [1.6, -7], front, 4 + kick * 4, 1, 3.2, '#f8fafc');
    boot(front, -kick * 0.7);
    // The big head.
    c.translate(0, -FOOT.head);
    c.rotate(won ? Math.sin(time / 120) * 0.2 : (r.vx * dir) / 900);
    c.save();
    c.scale(1.62, 1.62);
    c.translate(-0.4, 4.6);
    face(c, SKIN[i]!, r.stun > 0);
    oval(c, -3.4, -4, 1.3, 1.7, SKIN[i]!);
    if (r.stun <= 0) {
      c.strokeStyle = INK;
      c.lineWidth = 0.6;
      c.beginPath();
      if (won) c.arc(3, -2.6, 1.6, 0, Math.PI);
      else c.arc(3.2, -1.2, 1.5, Math.PI * 1.15, Math.PI * 1.85);
      c.stroke();
    }
    if (i)
      shape(c, [[-5.4, -3.6], [-6.4, -8], [-4, -11.4], [-2.6, -9.8], [-0.4, -12.6], [1, -10.2], [3.6, -12], [4.2, -9.6], [6.2, -9], [4.8, -7.2], [-1.6, -7.6]], '#18181b', 0.6); // prettier-ignore
    else {
      shape(c, [[-5.4, -3], [-6.4, -8], [-2.6, -11.6], [3, -11.4], [6.6, -9.6], [4, -8], [-1.4, -8]], '#d97706', 0.6); // prettier-ignore
      c.fillStyle = '#fff';
      round(c, -5.6, -8.4, 11.2, 1.5, 0.7);
      c.fill();
    }
    c.restore();
    if (r.stun) for (let n = 0; n < 3; n++) text(c, '★', Math.cos(time / 160 + n * 2.1) * 10, -12 + Math.sin(time / 160 + n * 2.1) * 3, 6, GOLD, 'center', false); // prettier-ignore
    c.restore();
  };
  return {
    ratio: FOOT.w / H,
    at,
    fx([, what, x, gy]) {
      const y = FOOT.h - gy;
      if (what === 'goal') {
        show.hit(1.6);
        cheer = 1;
        for (const cx of [x, FOOT.w / 2])
          g.burst(cx, y - 20, 60, 130, [GOLD, '#fff', '#f472b6', '#22d3ee', '#4ade80'], 1.6);
      } else if (what === 'boom') {
        show.hit(1.2);
        g.burst(x, y, 34, 110, ['#fff', '#fde047', '#fb923c', '#ef4444'], 1.6);
        g.ring(x, y, 26, '#fde047', 380);
      } else if (what === 'smash') {
        show.hit(1.3);
        g.burst(x, y, 34, 100, ['#fff', GOLD], 1.4);
      } else if (what === 'punch') {
        show.hit(0.35);
        g.burst(x, y, 12, 60, ['#fff', '#bbf7d0'], 1);
      } else if (what === 'hit') g.ring(x, y, 8, '#fff', 220);
      else if (what === 'wall') g.burst(x, y, 5, 26, ['#bbf7d0'], 0.8);
      else if (what === 'block') g.burst(x, y, 6, 40, ['#fff'], 0.8);
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as FootballState;
      const k = w / FOOT.w;
      cheer = Math.max(0, cheer - dt / 1700);
      const bg = back.get(w, h, 'foot', (d) => {
        d.scale(k, k);
        d.fillStyle = down(d, 0, 70, [0, '#1e3a8a'], [1, '#60a5fa']);
        d.fillRect(0, 0, FOOT.w, H);
        // Floodlights.
        for (const x of [24, FOOT.w - 24]) {
          glow(d, x, 13, 44, '255,255,240', 0.55);
          d.fillStyle = '#1e293b';
          d.fillRect(x - 0.8, 13, 1.6, 60);
          round(d, x - 9, 7, 18, 9, 1.6);
          d.fill();
          for (let n = 0; n < 8; n++) oval(d, x - 6 + (n % 4) * 4, 9.6 + Math.floor(n / 4) * 3.8, 1.4, 1.4, '#fffbeb');
        }
        d.fillStyle = '#1e2a5e';
        d.fillRect(0, 44, FOOT.w, 50);
      }); // prettier-ignore
      c.drawImage(bg, 0, 0);
      const [jx, jy] = show.jolt(dt, time);
      c.save();
      c.scale(k, k);
      // The crowd jumps after a goal.
      for (let row = 0; row < 4; row++)
        for (let n = 0; n < 34; n++) {
          const id = row * 40 + n;
          const up =
            cheer && !o.calm() ? Math.abs(Math.sin(time / 90 + some(id) * 6)) * 4 * cheer : 0;
          const x = n * 6.1 + (row % 2) * 3;
          const y = 52 + row * 9.4 - up;
          oval(c, x, y + 5, 2.9, 4.2, ['#f472b6', '#818cf8', '#fbbf24', '#34d399', '#fb923c', '#e2e8f0'][Math.floor(some(id + 5) * 6)]!); // prettier-ignore
          oval(c, x, y, 2, 2.1, ['#f2c29b', '#8d5a3b', '#d6a07a'][id % 3]!);
        }
      // In the shade, so that ball and players stand out.
      c.fillStyle = 'rgba(15,23,60,.45)';
      c.fillRect(-4, 44, FOOT.w + 8, 46);
      c.fillStyle = '#0f172a';
      c.fillRect(0, 88, FOOT.w, 10);
      for (let n = 0; n < 7; n++) {
        c.fillStyle = [SEATS[0]!.body, '#0ea5e9', SEATS[1]!.body, '#16a34a'][n % 4]!;
        c.fillRect(n * 29 + 1, 89.2, 27, 7.6);
        text(
          c,
          ['GOAL!', '⚽', 'KICK', '★'][n % 4]!,
          n * 29 + 14.5,
          95,
          5.4,
          '#fff',
          'center',
          false,
        );
      }
      c.fillStyle = down(c, 97, H, [0, '#4ade80'], [1, '#15803d']);
      c.fillRect(0, 97, FOOT.w, H);
      c.fillStyle = 'rgba(255,255,255,.11)';
      for (let n = 0; n < 6; n++) shape(c, [[n * 36 + 8, 97], [n * 36 + 24, 97], [n * 36 + 20, H], [n * 36 - 2, H]], 'rgba(255,255,255,.12)'); // prettier-ignore
      c.strokeStyle = 'rgba(255,255,255,.8)';
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(0, FOOT.h + 2);
      c.lineTo(FOOT.w, FOOT.h + 2);
      c.moveTo(FOOT.w / 2, 97);
      c.lineTo(FOOT.w / 2, H);
      c.stroke();
      c.translate(jx * 1.6, jy * 1.6);
      const goal = (i: number, front: boolean) => {
        c.save();
        if (i) {
          c.translate(FOOT.w, 0);
          c.scale(-1, 1);
        }
        const y = FOOT.h - FOOT.bar;
        if (!front) {
          c.strokeStyle = 'rgba(255,255,255,.55)';
          c.lineWidth = 0.4;
          c.beginPath();
          for (let n = 0; n <= FOOT.goal; n += 3.4) {
            c.moveTo(n, y);
            c.lineTo(n, FOOT.h);
          }
          for (let n = 0; n <= FOOT.bar; n += 3.6) {
            c.moveTo(0, y + n);
            c.lineTo(FOOT.goal, y + n);
          }
          c.stroke();
        } else {
          c.strokeStyle = INK;
          c.lineCap = 'round';
          for (const [width, color] of [[3.6, INK], [2.4, '#f8fafc']] as const) {
            c.strokeStyle = color;
            c.lineWidth = width;
            c.beginPath();
            c.moveTo(0, y - 2);
            c.lineTo(FOOT.goal, y);
            c.lineTo(FOOT.goal, FOOT.h + 1);
            c.stroke();
          } // prettier-ignore
        }
        c.restore();
      };
      goal(0, false);
      goal(1, false);
      const b = s.b;
      const by = FOOT.h - b.y;
      const winner = s.phase === 'over' ? s.won : s.rest ? s.last : null;
      s.p.forEach((r, i) => kid(c, r, i, s, time, winner === i));
      oval(c, b.x, FOOT.h + 1.6, Math.max(2, 5 - b.y * 0.03), 1.4, 'rgba(6,40,20,.35)');
      if (s.burn) {
        const a = Math.atan2(-b.vy, b.vx);
        for (let n = 7; n > 0; n--) oval(c, b.x - Math.cos(a) * n * 4.2, by - Math.sin(a) * n * 4.2, 6.4 - n * 0.7, 6.4 - n * 0.7, n > 4 ? 'rgba(239,68,68,.45)' : n > 2 ? 'rgba(251,146,60,.65)' : 'rgba(253,224,71,.8)'); // prettier-ignore
        glow(c, b.x, by, 16, '253,186,116', 0.8);
      }
      spin += (b.vx * dt) / 5200;
      oval(c, b.x, by, FOOT.ball + 0.7, FOOT.ball + 0.7, INK);
      ball(c, b.x, by, FOOT.ball, '#ffffff', '#cbd5e1');
      c.save();
      c.beginPath();
      c.arc(b.x, by, FOOT.ball, 0, 7);
      c.clip();
      c.translate(b.x, by);
      c.rotate(spin);
      const five = (x: number, y: number, r: number) => shape(c, Array.from({ length: 5 }, (_, n): P2 => [x + Math.sin((n * TAU) / 5) * r, y - Math.cos((n * TAU) / 5) * r]), '#1e293b'); // prettier-ignore
      five(0, 0, 1.9);
      for (let n = 0; n < 5; n++)
        five(Math.sin((n * TAU) / 5) * 4.9, -Math.cos((n * TAU) / 5) * 4.9, 1.7);
      c.restore();
      goal(0, true);
      goal(1, true);
      g.draw(c, dt, 60);
      const me = s.p[o.seat]!;
      you(c, me.x, FOOT.h - me.y - 34, 0.8, time, o.seat, 9);
      c.restore();
      hud(
        c,
        w,
        s.p.map((r) => ({
          small: r.hot ? 1 : r.power / FOOT.full,
          smallColor: r.hot ? (['#fde047', '#ef4444'] as const) : undefined,
          note: r.hot ? 'Kick now!' : r.power >= FOOT.full ? 'Power shot ready' : '',
        })),
      );
    },
  };
}
