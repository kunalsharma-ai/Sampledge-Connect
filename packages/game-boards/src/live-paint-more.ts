import {
  GRID,
  GRID_CIRCUITS,
  GRID_DOTS,
  GRID_ORBS,
  STAND,
  gridTrack,
  type BotsState,
  type GridCar,
  type GridState,
} from '@sampledge/contracts';
import type { Ctx } from './kit.js';
import { Glitter, SEATS, ball, round, type LivePaint, type PaintOptions } from './live-paint.js'; // prettier-ignore

/** A name over a car or a bot, readable on any ground. */
const say = (c: Ctx, text: string, x: number, y: number, size: number, color: string) => {
  c.font = `500 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.lineWidth = size * 0.34;
  c.strokeStyle = 'rgba(2,6,23,.75)';
  c.strokeText(text, x, y);
  c.fillStyle = color;
  c.fillText(text, x, y);
};

// ---------------------------------------------------------------- Grid Rivals

/** The land under a circuit never changes: painted once, then moved about. */
function land(track: number): HTMLCanvasElement {
  const k = 2;
  const { w: W, h: H } = GRID;
  const m = 90;
  const cv = document.createElement('canvas');
  cv.width = (W + 2 * m) * k;
  cv.height = (H + 2 * m) * k;
  const c = cv.getContext('2d')!;
  c.scale(k, k);
  c.translate(m, m);
  const dots = gridTrack(track);
  const look = [
    { a: '#4d9a4a', b: '#458f43', tree: ['#2f6b35', '#5fae55'] },
    { a: '#d9b077', b: '#d2a669', tree: ['#8a6a35', '#b98d4a'] },
    { a: '#4a9488', b: '#438a7e', tree: ['#1f5f57', '#58b3a3'] },
  ][track % GRID_CIRCUITS]!;
  c.fillStyle = look.a;
  c.fillRect(-m, -m, W + 2 * m, H + 2 * m);
  c.fillStyle = look.b;
  for (let x = -m; x < W + m; x += 44) c.fillRect(x, -m, 22, H + 2 * m);
  const path = () => {
    c.beginPath();
    dots.forEach((d) => c.lineTo(d.x, d.y));
    c.closePath();
  };
  c.lineJoin = c.lineCap = 'round';
  const line = (width: number, color: string) => {
    path();
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  };
  line(GRID.road * 2 + 22, 'rgba(15,23,42,.16)');
  line(GRID.road * 2 + 7, '#f8fafc');
  c.setLineDash([11, 11]);
  c.lineCap = 'butt';
  line(GRID.road * 2 + 7, '#dc2626');
  c.setLineDash([]);
  line(GRID.road * 2, '#3b4252');
  line(GRID.road * 2 - 6, '#454d5f');
  c.setLineDash([12, 16]);
  line(1.2, 'rgba(255,255,255,.4)');
  c.setLineDash([]);
  // Start and finish.
  const s = dots[0]!;
  c.save();
  c.translate(s.x, s.y);
  c.rotate(s.a);
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 2; j++) {
      c.fillStyle = (i + j) % 2 ? '#0f172a' : '#f8fafc';
      c.fillRect(j * 6 - 6, -GRID.road + i * 6, 6, 6);
    }
  c.restore();
  // Trees and stands where no road is.
  let n = 7 + track;
  const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 190; i++) {
    const x = -m + rand() * (W + 2 * m);
    const y = -m + rand() * (H + 2 * m);
    const r = 6 + rand() * 8;
    if (dots.some((d) => Math.hypot(d.x - x, d.y - y) < GRID.road + r + 9)) continue;
    c.fillStyle = 'rgba(15,23,42,.24)';
    c.beginPath();
    c.ellipse(x + r * 0.45, y + r * 0.55, r, r * 0.9, 0, 0, 7);
    c.fill();
    ball(c, x, y, r, look.tree[1]!, look.tree[0]!);
  }
  return cv;
}

export function gridPaint(o: PaintOptions): LivePaint {
  const glitter = new Glitter();
  const marks: { x: number; y: number; life: number; a: number }[] = [];
  let ground: { track: number; cv: HTMLCanvasElement } | null = null;
  let cam: { x: number; y: number } | null = null;
  // On a phone the picture is nearly square, so the road ahead has room.
  const narrow = o.narrow;
  const car = (c: Ctx, q: GridCar, i: number, time: number) => {
    const col = SEATS[i % SEATS.length]!;
    c.save();
    c.globalAlpha = q.out ? 0.35 : 1;
    c.fillStyle = 'rgba(2,6,23,.32)';
    c.save();
    c.translate(q.x + 2, q.y + 3);
    c.rotate(q.a);
    round(c, -10, -5.5, 20, 11, 4);
    c.fill();
    c.restore();
    c.translate(q.x, q.y);
    c.rotate(q.a);
    if (q.boost) {
      const f = 9 + Math.sin(time / 24) * 3;
      const g = c.createLinearGradient(-10, 0, -10 - f * 1.7, 0);
      g.addColorStop(0, '#fef9c3');
      g.addColorStop(0.35, '#38bdf8');
      g.addColorStop(1, 'rgba(37,99,235,0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-9, -3.5);
      c.lineTo(-10 - f * 1.7, 0);
      c.lineTo(-9, 3.5);
      c.fill();
    }
    c.fillStyle = '#0f172a';
    for (const [x, y] of [[-8, -6.8], [4, -6.4], [-8, 4], [4, 3.8]] as const) {
      round(c, x, y, 5, 2.7, 1);
      c.fill();
    } // prettier-ignore
    const g = c.createLinearGradient(0, -6, 0, 6);
    g.addColorStop(0, col.light);
    g.addColorStop(0.35, col.body);
    g.addColorStop(1, col.dark);
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-9.5, -4.2);
    c.quadraticCurveTo(0, -5.8, 6, -3.6);
    c.quadraticCurveTo(12, -2, 12, 0);
    c.quadraticCurveTo(12, 2, 6, 3.6);
    c.quadraticCurveTo(0, 5.8, -9.5, 4.2);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(255,255,255,.75)';
    c.fillRect(-9, -0.8, 19, 1.6);
    c.fillStyle = '#0b1220';
    round(c, -4, -3, 7.5, 6, 2.4);
    c.fill();
    c.fillStyle = 'rgba(186,230,253,.85)';
    round(c, 0.2, -2.4, 2.6, 4.8, 1.2);
    c.fill();
    c.fillStyle = col.dark;
    round(c, -11.5, -5.4, 2.6, 10.8, 1);
    c.fill();
    c.restore();
  };
  return {
    ratio: narrow ? 0.98 : 1.62,
    at: (x, y) => ({ x, y }),
    fx([, what, x, y]) {
      if (what === 'orb') {
        glitter.burst(x, y, 12, 60, ['#5eead4', '#fff', '#a7f3d0'], 1.4);
        glitter.ring(x, y, 20, '#99f6e4', 420);
      } else if (what === 'hit') glitter.burst(x, y, 6, 55, ['#fde047', '#fff'], 1);
      else if (what === 'boost') glitter.ring(x, y, 24, '#7dd3fc', 380);
      else if (what === 'lap' || what === 'finish')
        glitter.burst(x, y, what === 'lap' ? 18 : 50, 90, ['#fde047', '#f472b6', '#22d3ee', '#fff'], 1.8); // prettier-ignore
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as GridState;
      if (ground?.track !== s.track % GRID_CIRCUITS)
        ground = { track: s.track % GRID_CIRCUITS, cv: land(s.track % GRID_CIRCUITS) };
      const me = s.c[o.seat]!;
      const wide = narrow ? 215 : 330;
      const k = w / wide;
      const tall = h / k;
      const ahead = o.calm() ? 0 : narrow ? 30 : 44;
      const goal = {
        x: me.x + Math.cos(me.a) * ahead * Math.min(1, me.v / 90),
        y: me.y + Math.sin(me.a) * ahead * Math.min(1, me.v / 90),
      };
      if (!cam || Math.hypot(cam.x - goal.x, cam.y - goal.y) > 200) cam = { ...goal };
      const f = 1 - Math.exp(-dt / 170);
      cam.x += (goal.x - cam.x) * f;
      cam.y += (goal.y - cam.y) * f;
      const edge = 60;
      const x0 = Math.min(GRID.w + edge - wide, Math.max(-edge, cam.x - wide / 2));
      const y0 = Math.min(GRID.h + edge - tall, Math.max(-edge, cam.y - tall / 2));
      c.save();
      c.scale(k, k);
      c.translate(-x0, -y0);
      c.drawImage(ground.cv, -90, -90, GRID.w + 180, GRID.h + 180);
      const dots = gridTrack(s.track);
      // Tyre marks.
      for (const q of s.c)
        if (!q.out && q.v > 40 && Math.abs(Math.sin(q.a - q.d)) > 0.13)
          marks.push({
            x: q.x - Math.cos(q.a) * 7,
            y: q.y - Math.sin(q.a) * 7,
            life: 2200,
            a: q.a,
          });
      while (marks.length > 240) marks.shift();
      c.fillStyle = '#0b1220';
      for (const q of marks) {
        q.life -= dt;
        if (q.life <= 0) continue;
        c.globalAlpha = (q.life / 2200) * 0.28;
        for (const n of [-4, 4]) {
          c.beginPath();
          c.arc(q.x - Math.sin(q.a) * n, q.y + Math.cos(q.a) * n, 1.3, 0, 7);
          c.fill();
        }
      }
      c.globalAlpha = 1;
      GRID_ORBS.forEach(([i, side], n) => {
        if (s.orbs[n]) return;
        const p = dots[i]!;
        const x = p.x - Math.sin(p.a) * side;
        const y = p.y + Math.cos(p.a) * side;
        const r = 5 + (o.calm() ? 0 : Math.sin(time / 180 + n) * 0.7);
        const g = c.createRadialGradient(x, y, 1, x, y, 13);
        g.addColorStop(0, 'rgba(94,234,212,.85)');
        g.addColorStop(1, 'rgba(45,212,191,0)');
        c.fillStyle = g;
        c.fillRect(x - 13, y - 13, 26, 26);
        ball(c, x, y, r, '#f0fdfa', '#14b8a6');
      });
      const order = s.c.map((_, i) => i).filter((i) => i !== o.seat);
      for (const i of [...order, o.seat]) {
        const q = s.c[i]!;
        car(c, q, i, time);
        if (q.off && q.v > 25 && !o.calm()) glitter.burst(q.x, q.y, 1, 20, ['#a16207', '#d6d3d1'], 1.4); // prettier-ignore
      }
      glitter.draw(c, dt);
      for (const i of [...order, o.seat]) {
        const q = s.c[i]!;
        if (!q.out)
          say(c, i === o.seat ? 'You' : o.names[i]!, q.x, q.y - 12.5, narrow ? 6.5 : 7, '#fff');
      }
      c.restore();

      // The whole circuit, small.
      const u = Math.min(w / 100, 7);
      const mw = u * (narrow ? 27 : 19);
      const mk = mw / GRID.w;
      const mh = GRID.h * mk;
      c.save();
      c.translate(u * 2.4, h - mh - u * 2.4);
      c.fillStyle = 'rgba(2,6,23,.6)';
      round(c, -u, -u, mw + 2 * u, mh + 2 * u, u * 1.4);
      c.fill();
      c.beginPath();
      for (let i = 0; i < GRID_DOTS; i += 3) c.lineTo(dots[i]!.x * mk, dots[i]!.y * mk);
      c.closePath();
      c.strokeStyle = 'rgba(248,250,252,.8)';
      c.lineWidth = u * 0.7;
      c.stroke();
      for (const i of [...order, o.seat]) {
        const q = s.c[i]!;
        if (q.out) continue;
        c.fillStyle = SEATS[i % SEATS.length]!.body;
        c.strokeStyle = '#fff';
        c.lineWidth = u * 0.3;
        c.beginPath();
        c.arc(q.x * mk, q.y * mk, u * (i === o.seat ? 1.35 : 0.95), 0, 7);
        c.fill();
        c.stroke();
      }
      c.restore();
      // Energy: marks where a boost is paid for.
      // Between the small map and the sound button.
      const bx = mw + u * 7;
      const bw = Math.min(w * 0.84 - bx, u * 46);
      const by = h - u * 5.6;
      c.fillStyle = 'rgba(2,6,23,.6)';
      round(c, bx, by, bw, u * 3, u * 1.5);
      c.fill();
      const full = Math.max(u * 3, bw * (me.en / 100));
      const g = c.createLinearGradient(bx, 0, bx + bw, 0);
      g.addColorStop(0, '#14b8a6');
      g.addColorStop(1, '#38bdf8');
      c.fillStyle = me.en >= GRID.boost ? g : '#64748b';
      round(c, bx, by, full, u * 3, u * 1.5);
      c.fill();
      c.fillStyle = '#fff';
      for (const n of [1, 2]) c.fillRect(bx + (bw * GRID.boost * n) / 100, by, u * 0.3, u * 3);
    },
  };
}
// ---------------------------------------------------------------- Last Bot Standing

export function botsPaint(o: PaintOptions): LivePaint {
  const glitter = new Glitter();
  const stars = Array.from({ length: 90 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 0.3 + Math.random() * 0.9,
    p: Math.random() * 7,
  }));
  let shake = 0;
  // Seen from a little to the front: the platform has depth.
  const flat = 0.8;
  const R = STAND.size;
  const wide = o.narrow ? 216 : 300;
  const ratio = o.narrow ? 1.06 : 1.5;
  return {
    ratio,
    at: (x, y) => ({ x, y }),
    fx([, what, x, y0]) {
      const y = y0 * flat;
      if (what === 'punch') {
        shake = 1;
        glitter.burst(x, y, 20, 110, ['#fde047', '#fff', '#fb923c'], 1.3);
        glitter.ring(x, y, 24, '#fff', 380);
      } else if (what === 'hit') glitter.burst(x, y, 7, 60, ['#fff', '#c4b5fd'], 0.9);
      else if (what === 'dash') glitter.ring(x, y, 15, '#67e8f9', 300);
      else if (what === 'fall') {
        glitter.burst(x, y, 26, 80, ['#22d3ee', '#a78bfa', '#fff'], 1.2);
        glitter.ring(x, y, 30, '#f472b6', 600);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as BotsState;
      const k = w / wide;
      const calm = o.calm();
      shake = Math.max(0, shake - dt / 260);
      const j = calm ? 0 : shake;
      const sky = c.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, w * 0.75);
      sky.addColorStop(0, '#312e81');
      sky.addColorStop(0.55, '#1e1b4b');
      sky.addColorStop(1, '#0a0a24');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#e0e7ff';
      for (const q of stars) {
        c.globalAlpha = calm ? 0.6 : 0.35 + 0.35 * Math.sin(time / 600 + q.p);
        c.beginPath();
        c.arc(q.x * w, q.y * h, q.r * k * 0.6, 0, 7);
        c.fill();
      }
      c.globalAlpha = 1;
      c.save();
      c.translate(w / 2 + Math.sin(time / 14) * j * 5, h * 0.485 + Math.cos(time / 11) * j * 4);
      c.scale(k, k);
      const disc = (r: number, y: number, fill: string | CanvasGradient) => {
        c.fillStyle = fill;
        c.beginPath();
        c.ellipse(0, y, r, r * flat, 0, 0, 7);
        c.fill();
      };
      const r = Math.max(0.1, s.size);
      // Who falls is behind the platform when it is on the far side.
      const falls = (far: boolean) =>
        s.b.forEach((b, i) => {
          if (b.on || b.fell > 45 || b.fell < 1 || b.y < 0 !== far) return;
          const t = b.fell / 45;
          bot(b.x * (1 + t * 0.12), b.y * flat + t * t * 70, 1 - t * 0.75, 1 - t, i, b, 0);
        });
      const bot = (x: number, y: number, size: number, alpha: number, i: number, b: BotsState['b'][number], lift: number) => {
        const col = SEATS[i % SEATS.length]!;
        const q = STAND.r * size;
        c.save();
        c.globalAlpha = alpha;
        c.translate(x, y - lift);
        const lean = Math.max(-0.35, Math.min(0.35, b.vx / 260));
        c.rotate(lean);
        // The glowing rim it floats on.
        const g = c.createRadialGradient(0, q * 0.55, 0, 0, q * 0.55, q * 1.35);
        g.addColorStop(0, `rgba(${col.glow},.95)`);
        g.addColorStop(1, `rgba(${col.glow},0)`);
        c.fillStyle = g;
        c.beginPath();
        c.ellipse(0, q * 0.55, q * 1.35, q * 0.75, 0, 0, 7);
        c.fill();
        c.fillStyle = col.dark;
        c.beginPath();
        c.ellipse(0, q * 0.3, q, q * 0.62, 0, 0, 7);
        c.fill();
        ball(c, 0, -q * 0.08, q * 0.94, col.light, col.body);
        c.fillStyle = '#0b1220';
        round(c, -q * 0.62, -q * 0.36, q * 1.24, q * 0.56, q * 0.28);
        c.fill();
        const look = Math.max(-1, Math.min(1, b.vx / 90)) * q * 0.14;
        c.fillStyle = b.dash ? '#fde047' : '#a5f3fc';
        for (const e of [-0.27, 0.27]) {
          c.beginPath();
          c.arc(e * q + look, -q * 0.08, q * 0.13, 0, 7);
          c.fill();
        }
        c.strokeStyle = col.light;
        c.lineWidth = q * 0.1;
        c.beginPath();
        c.moveTo(0, -q * 0.95);
        c.lineTo(lean * -q, -q * 1.35);
        c.stroke();
        ball(c, lean * -q, -q * 1.42, q * 0.16, '#fff', '#facc15');
        c.restore();
      }; // prettier-ignore
      falls(true);
      // The part that has gone still shows as a thin line.
      c.strokeStyle = 'rgba(165,180,252,.22)';
      c.lineWidth = 0.8;
      c.setLineDash([3, 4]);
      c.beginPath();
      c.ellipse(0, 0, R, R * flat, 0, 0, 7);
      c.stroke();
      c.setLineDash([]);
      if (s.size > 0.5) {
        const glow = c.createRadialGradient(0, 10, r * 0.6, 0, 10, r * 1.18 + 5);
        glow.addColorStop(0, 'rgba(34,211,238,.5)');
        glow.addColorStop(1, 'rgba(34,211,238,0)');
        disc(r * 1.18 + 5, 10, glow);
        disc(r, 9, '#1e1b4b');
        disc(r, 6, '#3730a3');
        const top = c.createRadialGradient(-r * 0.3, -r * 0.35, 0, 0, 0, r);
        top.addColorStop(0, '#8b7cf6');
        top.addColorStop(0.7, '#6353d8');
        top.addColorStop(1, '#4c3fb5');
        disc(r, 0, top);
        c.save();
        c.beginPath();
        c.ellipse(0, 0, r, r * flat, 0, 0, 7);
        c.clip();
        c.strokeStyle = 'rgba(255,255,255,.16)';
        c.lineWidth = 0.8;
        for (const q of [26, 54, 82]) {
          c.beginPath();
          c.ellipse(0, 0, q, q * flat, 0, 0, 7);
          c.stroke();
        }
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          c.beginPath();
          c.moveTo(Math.cos(a) * 26, Math.sin(a) * 26 * flat);
          c.lineTo(Math.cos(a) * R, Math.sin(a) * R * flat);
          c.stroke();
        }
        c.restore();
        const hot = s.phase === 'play' && s.left < STAND.shrink;
        c.strokeStyle = hot && !calm ? `rgba(251,113,133,${0.65 + 0.35 * Math.sin(time / 110)})` : hot ? '#fb7185' : '#67e8f9'; // prettier-ignore
        c.lineWidth = 2;
        c.beginPath();
        c.ellipse(0, 0, r, r * flat, 0, 0, 7);
        c.stroke();
      }
      const on = s.b.map((b, i) => ({ b, i })).filter((q) => q.b.on).sort((p, q) => p.b.y - q.b.y); // prettier-ignore
      for (const { b } of on) {
        c.fillStyle = 'rgba(2,6,23,.35)';
        c.beginPath();
        c.ellipse(b.x, b.y * flat + 3.4, STAND.r, STAND.r * 0.62, 0, 0, 7);
        c.fill();
      }
      for (const { b, i } of on) {
        // A trail behind a dash.
        if (b.dash)
          for (let n = 3; n; n--) {
            c.globalAlpha = 0.13 * (4 - n);
            c.fillStyle = SEATS[i % SEATS.length]!.light;
            c.beginPath();
            c.ellipse(b.x - b.vx * 0.022 * n, (b.y - b.vy * 0.022 * n) * flat - 1, STAND.r * (1 - n * 0.12), STAND.r * (0.85 - n * 0.1), 0, 0, 7); // prettier-ignore
            c.fill();
          }
        c.globalAlpha = 1;
        const lift = 2 + (calm ? 0 : Math.sin(time / 260 + i * 2) * 0.8);
        bot(b.x, b.y * flat, 1, 1, i, b, lift);
        if (i === o.seat) {
          // Your dash: a ring that fills.
          c.strokeStyle = b.cool ? 'rgba(255,255,255,.55)' : '#fde047';
          c.lineWidth = 1.5;
          c.beginPath();
          const part = 1 - b.cool / STAND.cool;
          c.ellipse(
            b.x,
            b.y * flat + 3,
            12,
            8.4,
            0,
            -Math.PI / 2,
            -Math.PI / 2 + part * Math.PI * 2,
          );
          c.stroke();
        }
      }
      falls(false);
      glitter.draw(c, dt);
      for (const { b, i } of on)
        say(c, i === o.seat ? 'You' : o.names[i]!, b.x, b.y * flat - 16.5, o.narrow ? 6.6 : 7, '#fff'); // prettier-ignore
      c.restore();
    },
  };
}
