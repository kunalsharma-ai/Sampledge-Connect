import { PUCK, RING, type LiveFx, type LiveSim, type PuckState, type Robo, type RoboState } from '@sampledge/contracts'; // prettier-ignore
import type { Ctx } from './kit.js';

/** How the live games look (docs/games-live.md). `live.ts` works out where everything is. */
export interface LivePaint {
  /** Width by height of the picture. */
  ratio: number;
  /** `at` gives a place in the game for one on the picture (0…1). */
  at(x: number, y: number): { x: number; y: number };
  draw(c: Ctx, w: number, h: number, s: LiveSim, dt: number, time: number): void;
  /** Something happened, once. */
  fx(f: LiveFx): void;
}
export interface PaintOptions {
  seat: number;
  names: string[];
  /** Less movement. */
  calm: () => boolean;
  /** A narrow screen: the picture is higher, and shows less around you. */
  narrow?: boolean;
}
/** The colour of every seat; the first two are the sides of a duel. */
export const SEATS = [
  { body: '#4f46e5', light: '#a5b4fc', dark: '#312e81', glow: '129,140,248' },
  { body: '#ea580c', light: '#fdba74', dark: '#7c2d12', glow: '251,146,60' },
  { body: '#0d9488', light: '#99f6e4', dark: '#134e4a', glow: '45,212,191' },
  { body: '#db2777', light: '#fbcfe8', dark: '#831843', glow: '244,114,182' },
  { body: '#ca8a04', light: '#fef08a', dark: '#713f12', glow: '250,204,21' },
  { body: '#0284c7', light: '#bae6fd', dark: '#0c4a6e', glow: '56,189,248' },
  { body: '#dc2626', light: '#fecaca', dark: '#7f1d1d', glow: '248,113,113' },
  { body: '#64748b', light: '#f1f5f9', dark: '#1e293b', glow: '203,213,225' },
] as const;
export const SIDES = [SEATS[0], SEATS[1]] as const;

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  r: number;
  color: string;
}
interface Ripple {
  x: number;
  y: number;
  life: number;
  max: number;
  size: number;
  color: string;
}
export class Glitter {
  sparks: Spark[] = [];
  rings: Ripple[] = [];
  burst(x: number, y: number, n: number, speed: number, colors: string[], r = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random());
      const max = 260 + Math.random() * 320;
      this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, r: r * (0.6 + Math.random()), color: colors[i % colors.length]! }); // prettier-ignore
    }
    if (this.sparks.length > 220) this.sparks.splice(0, this.sparks.length - 220);
  }
  ring(x: number, y: number, size: number, color: string, max = 380) {
    this.rings.push({ x, y, life: max, max, size, color });
  }
  draw(c: Ctx, dt: number, fall = 0) {
    c.save();
    for (const p of this.sparks) {
      p.life -= dt;
      p.x += (p.vx * dt) / 1000;
      p.y += (p.vy * dt) / 1000;
      p.vy += (fall * dt) / 1000;
      c.globalAlpha = Math.max(0, p.life / p.max);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, 7);
      c.fill();
    }
    for (const q of this.rings) {
      q.life -= dt;
      const k = 1 - Math.max(0, q.life) / q.max;
      c.globalAlpha = 1 - k;
      c.strokeStyle = q.color;
      c.lineWidth = 1.6 * (1 - k) + 0.3;
      c.beginPath();
      c.arc(q.x, q.y, 2 + q.size * k, 0, 7);
      c.stroke();
    }
    c.restore();
    this.sparks = this.sparks.filter((p) => p.life > 0);
    this.rings = this.rings.filter((q) => q.life > 0);
  }
}
export const round = (c: Ctx, x: number, y: number, w: number, h: number, r: number) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
};
export const ball = (c: Ctx, x: number, y: number, r: number, inner: string, outer: string) => {
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
};

// ---------------------------------------------------------------- Puck Clash

export function puckPaint(o: PaintOptions): LivePaint {
  const { w: W, h: H } = PUCK;
  const rim = 7;
  const glitter = new Glitter();
  const trail: { x: number; y: number }[] = [];
  let shake = 0;
  let glow: [number, number] = [0, 0];
  // The one who looks is always at the bottom.
  const flip = o.seat === 1;
  const X = (x: number) => (flip ? W - x : x);
  const Y = (y: number) => (flip ? H - y : y);
  return {
    ratio: (W + 2 * rim) / (H + 2 * rim),
    at: (x, y) => ({ x: x * (W + 2 * rim) - rim, y: y * (H + 2 * rim) - rim }),
    fx([, what, fx0, fy0]) {
      const x = X(fx0);
      const y = Y(fy0);
      if (what === 'hit') {
        glitter.burst(x, y, 7, 45, ['#fff', '#a5f3fc'], 0.7);
        glitter.ring(x, y, 8, '#e0f2fe', 260);
      } else if (what === 'wall') glitter.burst(x, y, 4, 30, ['#67e8f9', '#fff'], 0.6);
      else if (what === 'goal') {
        const top = y < H / 2;
        glow = top ? [1, glow[1]] : [glow[0], 1];
        shake = 1;
        glitter.burst(x, y, 46, 95, ['#fde047', '#fff', '#f472b6', '#22d3ee'], 1.1);
        glitter.ring(x, y, 46, '#fde047', 700);
      } else if (what === 'go') glitter.ring(W / 2, H / 2, 34, '#fff', 500);
    },
    draw(c, w, _h, sim, dt, time) {
      const s = sim as PuckState;
      const k = w / (W + 2 * rim);
      shake = Math.max(0, shake - dt / 420);
      glow = [Math.max(0, glow[0] - dt / 1400), Math.max(0, glow[1] - dt / 1400)];
      c.save();
      c.scale(k, k);
      // The frame.
      const frame = c.createLinearGradient(0, 0, W + 2 * rim, H + 2 * rim);
      frame.addColorStop(0, '#1e3a8a');
      frame.addColorStop(0.5, '#0f172a');
      frame.addColorStop(1, '#155e75');
      c.fillStyle = frame;
      round(c, 0, 0, W + 2 * rim, H + 2 * rim, 11);
      c.fill();
      const j = o.calm() ? 0 : shake * 1.6;
      c.translate(rim + Math.sin(time / 17) * j, rim + Math.cos(time / 13) * j);
      // Ice, brighter in the middle, with the light of the lamps above it.
      const ice = c.createRadialGradient(W / 2, H / 2, 8, W / 2, H / 2, H * 0.62);
      ice.addColorStop(0, '#f5fdff');
      ice.addColorStop(0.7, '#d3f1fb');
      ice.addColorStop(1, '#a9dcef');
      c.fillStyle = ice;
      round(c, 0, 0, W, H, 6);
      c.fill();
      c.save();
      c.clip();
      c.globalAlpha = 0.4;
      c.fillStyle = '#fff';
      for (const [x, tilt] of [[18, 26], [58, 20]] as const) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x + 13, 0);
        c.lineTo(x + 13 - tilt, H);
        c.lineTo(x - tilt, H);
        c.fill();
      } // prettier-ignore
      c.globalAlpha = 0.1;
      c.fillStyle = '#0e7490';
      for (let y = 8; y < H; y += 8)
        for (let x = 6; x < W; x += 8) c.fillRect(x - 0.35, y - 0.35, 0.7, 0.7);
      c.restore();
      const mine = SIDES[o.seat]!;
      const theirs = SIDES[1 - o.seat]!;
      // Lines.
      c.lineWidth = 0.9;
      c.strokeStyle = 'rgba(14,116,144,.55)';
      c.beginPath();
      c.moveTo(0, H / 2);
      c.lineTo(W, H / 2);
      c.stroke();
      c.beginPath();
      c.arc(W / 2, H / 2, 15, 0, 7);
      c.stroke();
      for (const [y, side, lit] of [[0, theirs, glow[0]], [H, mine, glow[1]]] as const) {
        c.strokeStyle = `rgba(${side.glow},.8)`;
        c.beginPath();
        c.arc(W / 2, y, PUCK.goal + 5, y ? Math.PI : 0, y ? 2 * Math.PI : Math.PI);
        c.stroke();
        // The goal: a lit slot in the rim.
        const gy = y ? H - 0.5 : -rim + 1.5;
        c.fillStyle = '#020617';
        round(c, W / 2 - PUCK.goal, gy, PUCK.goal * 2, rim - 1, 2);
        c.fill();
        c.fillStyle = `rgba(${side.glow},${0.55 + 0.45 * lit})`;
        c.fillRect(W / 2 - PUCK.goal, y ? H - 0.7 : -0.7, PUCK.goal * 2, 1.4);
        if (lit > 0) {
          const g = c.createRadialGradient(W / 2, y, 2, W / 2, y, 62);
          g.addColorStop(0, `rgba(253,224,71,${0.75 * lit})`);
          g.addColorStop(1, 'rgba(253,224,71,0)');
          c.fillStyle = g;
          c.fillRect(0, y ? H - 62 : 0, W, 62);
        }
      } // prettier-ignore
      // The puck: a trail, a shadow, a dark disc with a shine.
      const px = X(s.puck.x);
      const py = Y(s.puck.y);
      if (s.phase === 'play' && dt) trail.push({ x: px, y: py });
      while (trail.length > (s.phase === 'play' ? 14 : 0)) trail.shift();
      const speed = Math.hypot(s.puck.vx, s.puck.vy);
      if (speed > 60)
        trail.forEach((t, i) => {
          c.globalAlpha = (i / trail.length) * Math.min(0.35, speed / 900);
          c.fillStyle = speed > 220 ? '#f97316' : '#0891b2';
          c.beginPath();
          c.arc(t.x, t.y, PUCK.puck * (0.35 + (0.6 * i) / trail.length), 0, 7);
          c.fill();
        });
      c.globalAlpha = 1;
      const disc = (x: number, y: number, r: number, draw: () => void) => {
        c.fillStyle = 'rgba(8,47,73,.28)';
        c.beginPath();
        c.ellipse(x + 1.3, y + 2.2, r, r, 0, 0, 7);
        c.fill();
        draw();
      };
      if (s.phase !== 'over') {
        const pulse = s.phase === 'play' ? 1 : 1 + Math.sin(time / 130) * 0.08;
        disc(px, py, PUCK.puck * pulse, () => {
          ball(c, px, py, PUCK.puck * pulse, '#475569', '#020617');
          c.strokeStyle = 'rgba(255,255,255,.35)';
          c.lineWidth = 0.6;
          c.beginPath();
          c.arc(px, py, PUCK.puck * 0.62, 0, 7);
          c.stroke();
        });
      }
      s.m.forEach((m, i) => {
        const side = SIDES[i]!;
        const x = X(m.x);
        const y = Y(m.y);
        const r = PUCK.mallet;
        disc(x, y, r, () => {
          ball(c, x, y, r, side.light, side.body);
          c.strokeStyle = side.dark;
          c.lineWidth = 0.7;
          c.stroke();
          ball(c, x, y, r * 0.72, side.body, side.dark);
          ball(c, x, y - 1, r * 0.46, '#fff', side.light);
        });
        if (i === o.seat) {
          c.strokeStyle = `rgba(${side.glow},${0.5 + 0.25 * Math.sin(time / 260)})`;
          c.lineWidth = 0.9;
          c.beginPath();
          c.arc(x, y, r + 2, 0, 7);
          c.stroke();
        }
      });
      glitter.draw(c, dt);
      c.restore();
    },
  };
}

// ---------------------------------------------------------------- Robo Ring

/** Where the parts of a robot are, for what it does. Forward is +x. */
function pose(r: Robo, time: number, moving: boolean) {
  const bob = Math.sin(time / 230 + r.x) * 0.5;
  const p = {
    lean: 0,
    lift: bob,
    front: [9, 21 + bob] as [number, number],
    back: [6, 19 + bob] as [number, number],
    legs: moving && r.y <= 0 ? Math.sin(r.x / 4.2) * 5 : 0,
    tuck: r.y > 0 ? 1 : 0,
    turn: 0,
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  if (r.guard) {
    p.front = [9.5, 27];
    p.back = [8, 20];
    p.lean = -0.06;
  } else if (r.act === 'punch') {
    const out = r.at < 5 ? -0.35 * (r.at / 5) : r.at < 10 ? 1 : Math.max(0, 1 - (r.at - 10) / 9);
    const big = r.combo >= 2 && !r.used;
    const odd = r.combo % 2 === 1;
    const to: [number, number] = [9 + 15 * out, big ? 24 + 8 * out : 22];
    if (odd) p.back = to;
    else p.front = to;
    p.lean = 0.2 * out;
  } else if (r.act === 'bolt') {
    const out = r.at < 9 ? -0.3 : Math.max(0, 1 - (r.at - 9) / 14);
    p.front = [10 + 9 * out, 17];
    p.back = [9 + 9 * out, 14];
    p.lean = 0.12 * out;
  } else if (r.act === 'hurt') {
    const k = 1 - r.at / 13;
    p.lean = -0.38 * k;
    p.front = [7, 14];
    p.back = [3, 12];
  } else if (r.act === 'broken') {
    p.lean = Math.sin(time / 120) * 0.12;
    p.front = [6, 8];
    p.back = [2, 7];
  } else if (r.act === 'down') {
    // On the back, and up again at the end; for good when there is no power left.
    const up = r.hp > 0 ? ease(Math.max(0, (r.at - 30) / 12)) : 0;
    p.turn = -1.5 * ease(Math.min(1, r.at / 9)) * (1 - Math.min(1, up));
    p.front = [6, 26];
    p.back = [2, 24];
  }
  return p;
}
function drawRobo(c: Ctx, r: Robo, i: number, time: number, won: boolean) {
  const side = SIDES[i]!;
  const p = pose(r, time, Math.abs(r.vx) > 12);
  if (won) {
    p.front = [7, 38 + Math.sin(time / 110) * 2];
    p.back = [-5, 38 + Math.cos(time / 110) * 2];
  }
  c.save();
  // Shadow on the floor.
  c.fillStyle = 'rgba(2,6,23,.45)';
  c.beginPath();
  c.ellipse(r.x, 0.5, 11 - Math.min(5, r.y / 8), 2, 0, 0, 7);
  c.fill();
  c.translate(r.x, -r.y);
  c.scale(r.f, -1);
  if (r.act === 'down') c.translate(0, 4 * Math.min(1, r.at / 9));
  c.rotate(-p.turn);
  if (r.safe && r.act !== 'down') c.globalAlpha = 0.6 + 0.35 * Math.sin(time / 45);
  const tube = (x1: number, y1: number, x2: number, y2: number, w: number, color: string) => {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  };
  const limb = (a: [number, number], b: [number, number], bend: number, w: number, color: string) => {
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2 + bend;
    tube(a[0], a[1], mx, my, w, color);
    tube(mx, my, b[0], b[1], w, color);
    ball(c, mx, my, w * 0.62, '#cbd5e1', '#475569');
  }; // prettier-ignore
  const leg = (dir: number, color: string) => {
    const foot: [number, number] = [dir * 4 + p.legs * dir, 1.6 + p.tuck * 5];
    limb([dir * 2.4, 11 + p.lift], foot, 0, 3.4, color);
    c.fillStyle = side.dark;
    round(c, foot[0] - 2.6, foot[1] - 1.8, 7, 3.6, 1.5);
    c.fill();
  };
  const glove = ([x, y]: [number, number], front: boolean) => {
    ball(c, x, y, 4, side.light, front ? side.body : side.dark);
    c.fillStyle = 'rgba(255,255,255,.55)';
    c.fillRect(x - 1.6, y + 1, 2.4, 0.9);
  };
  leg(-1, '#334155');
  c.save();
  c.translate(0, 11);
  c.rotate(-p.lean);
  c.translate(0, -11);
  // Far arm, behind the body.
  limb([-1, 23 + p.lift], p.back, -1.6, 2.9, '#334155');
  glove(p.back, false);
  c.restore();
  leg(1, '#64748b');
  c.save();
  c.translate(0, 11);
  c.rotate(-p.lean);
  c.translate(0, -11 + p.lift);
  // Hips, chest, head.
  c.fillStyle = '#334155';
  round(c, -4.4, 9, 8.8, 4.5, 2);
  c.fill();
  const steel = c.createLinearGradient(-8, 0, 8, 0);
  steel.addColorStop(0, side.dark);
  steel.addColorStop(0.55, side.body);
  steel.addColorStop(1, side.light);
  c.fillStyle = steel;
  c.beginPath();
  c.moveTo(-5, 12);
  c.lineTo(5.4, 12);
  c.quadraticCurveTo(9, 19, 7.6, 25.6);
  c.quadraticCurveTo(0, 28.6, -7.4, 25.6);
  c.quadraticCurveTo(-8.6, 19, -5, 12);
  c.fill();
  c.strokeStyle = 'rgba(2,6,23,.4)';
  c.lineWidth = 0.6;
  c.stroke();
  // The core shines with the energy that is left.
  const e = r.en / RING.energy;
  const core = c.createRadialGradient(2.4, 20, 0.2, 2.4, 20, 5.5);
  core.addColorStop(0, `rgba(254,249,195,${0.35 + 0.65 * e})`);
  core.addColorStop(0.5, `rgba(250,204,21,${0.15 + 0.65 * e})`);
  core.addColorStop(1, 'rgba(250,204,21,0)');
  c.fillStyle = core;
  c.fillRect(-4, 13.5, 13, 13);
  c.fillStyle = '#475569';
  c.fillRect(-1.8, 26, 3.8, 3);
  c.fillStyle = steel;
  round(c, -5.4, 28, 11.6, 9.4, 3.4);
  c.fill();
  c.stroke();
  c.fillStyle = '#020617';
  round(c, -1.6, 30.8, 7.4, 3.8, 1.6);
  c.fill();
  const hurt = r.act === 'hurt' || r.act === 'broken' || r.act === 'down';
  c.fillStyle = hurt ? '#f87171' : '#67e8f9';
  round(c, 1.2, 31.8, 3.6, hurt ? 0.9 : 1.8, 0.8);
  c.fill();
  c.strokeStyle = side.light;
  c.lineWidth = 0.8;
  c.beginPath();
  c.moveTo(-3, 37);
  c.lineTo(-4.4, 41);
  c.stroke();
  ball(c, -4.4, 41.4, 1.1, '#fff', side.light);
  c.translate(0, -p.lift);
  limb([1, 23 + p.lift], p.front, -2, 3.3, '#64748b');
  glove(p.front, true);
  c.restore();
  if (r.guard) {
    c.strokeStyle = `rgba(103,232,249,${0.55 + 0.25 * Math.sin(time / 60)})`;
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(1, 19, 18, -0.95, 0.95);
    c.stroke();
    c.strokeStyle = 'rgba(103,232,249,.18)';
    c.lineWidth = 5;
    c.stroke();
  }
  if (r.act === 'bolt' && r.at < 10) {
    const g = c.createRadialGradient(9, 16, 0, 9, 16, 9);
    g.addColorStop(0, 'rgba(254,240,138,.95)');
    g.addColorStop(1, `rgba(${side.glow},0)`);
    c.fillStyle = g;
    c.fillRect(0, 6, 19, 20);
  }
  if (r.act === 'broken')
    for (let k = 0; k < 3; k++) {
      const a = time / 180 + (k * Math.PI * 2) / 3;
      ball(c, Math.cos(a) * 8, 43 + Math.sin(a) * 2, 1.1, '#fef9c3', '#facc15');
    }
  c.restore();
}

export function roboPaint(o: PaintOptions): LivePaint {
  const glitter = new Glitter();
  let shake = 0;
  let cam: { x: number; w: number } = { x: RING.w / 2, w: RING.w };
  // Someone in the stands moves now and then; the same people in every match.
  const crowd = Array.from({ length: 46 }, (_, i) => ({
    x: i * 6.2 - 40 + ((i * 37) % 5),
    y: 55 + ((i * 53) % 9),
    r: 2.6 + ((i * 17) % 4) / 3,
    hue: (i * 47) % 360,
  }));
  const say = (c: Ctx, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center') => {
    c.font = `500 ${size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    c.textAlign = align;
    c.fillStyle = color;
    c.fillText(text, x, y);
  }; // prettier-ignore
  return {
    ratio: 16 / 10,
    at: (x, y) => ({ x, y }),
    fx([, what, x, y]) {
      const Y = -y;
      if (what === 'punch') {
        shake = Math.max(shake, 0.5);
        glitter.burst(x, Y, 14, 70, ['#fff', '#fde047', '#fb923c'], 0.9);
        glitter.ring(x, Y, 14, '#fef08a', 260);
      } else if (what === 'block') {
        glitter.burst(x, Y, 8, 45, ['#67e8f9', '#fff'], 0.7);
        glitter.ring(x, Y, 10, '#67e8f9', 260);
      } else if (what === 'break') {
        shake = Math.max(shake, 0.6);
        glitter.burst(x, Y, 22, 80, ['#67e8f9', '#e0f2fe', '#fff'], 0.9);
      } else if (what === 'bolt') glitter.burst(x, Y, 8, 40, ['#fde047', '#fff'], 0.7);
      else if (what === 'jump') glitter.burst(x, -0.5, 5, 22, ['#94a3b8', '#cbd5e1'], 0.8);
      else if (what === 'ko') {
        shake = 1;
        glitter.burst(x, Y, 60, 120, ['#fde047', '#fff', '#f472b6', '#22d3ee'], 1.2);
        glitter.ring(x, Y, 60, '#fff', 700);
      }
    },
    draw(c, w, h, sim, dt, time) {
      const s = sim as RoboState;
      const [a, b] = s.r as [Robo, Robo];
      // The picture closes in when they are close to each other.
      const want = Math.min(RING.w + 8, Math.max(128, Math.abs(a.x - b.x) + 84));
      const half = want / 2 - 4;
      const mid = Math.min(RING.w - half, Math.max(half, (a.x + b.x) / 2));
      const ease = dt ? 1 - Math.exp(-dt / 260) : 1;
      cam = { x: cam.x + (mid - cam.x) * ease, w: cam.w + (want - cam.w) * ease };
      shake = Math.max(0, shake - dt / 380);
      const j = o.calm() ? 0 : shake;
      const k = w / cam.w;
      const floor = h * 0.8;
      c.save();
      const sky = c.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0b1026');
      sky.addColorStop(0.6, '#1e1b4b');
      sky.addColorStop(1, '#0b1026');
      c.fillStyle = sky;
      c.fillRect(0, 0, w, h);
      // The stands move less than the ring: that gives depth.
      c.save();
      c.translate(w / 2 - (cam.x - RING.w / 2) * k * 0.35, floor);
      c.scale(k * 0.8, k * 0.8);
      c.translate(-RING.w / 2, 0);
      for (const p of crowd) {
        const hop = o.calm() ? 0 : Math.max(0, Math.sin(time / 210 + p.hue)) * (s.phase === 'point' ? 3 : 0.7); // prettier-ignore
        c.fillStyle = `hsl(${p.hue} 30% 26%)`;
        c.beginPath();
        c.arc(p.x, -p.y - hop, p.r, 0, 7);
        c.fill();
        round(c, p.x - p.r * 1.5, -p.y - hop + p.r * 0.9, p.r * 3, 9, 2.4);
        c.fill();
      }
      const wall = c.createLinearGradient(0, -52, 0, 0);
      wall.addColorStop(0, '#312e81');
      wall.addColorStop(1, '#0f172a');
      c.fillStyle = wall;
      c.fillRect(-90, -50, RING.w + 180, 60);
      c.fillStyle = 'rgba(165,180,252,.8)';
      c.fillRect(-90, -50.6, RING.w + 180, 1);
      c.restore();
      // Lamps.
      for (const [x, color] of [[0.2, '129,140,248'], [0.5, '255,255,255'], [0.8, '251,146,60']] as const) {
        const g = c.createLinearGradient(w * x, 0, w * x, floor);
        g.addColorStop(0, `rgba(${color},.2)`);
        g.addColorStop(1, `rgba(${color},0)`);
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(w * x - w * 0.015, 0);
        c.lineTo(w * x + w * 0.015, 0);
        c.lineTo(w * x + w * 0.17, floor);
        c.lineTo(w * x - w * 0.17, floor);
        c.fill();
      } // prettier-ignore
      c.translate(w / 2 + Math.sin(time / 15) * j * 5, floor + Math.cos(time / 12) * j * 4);
      c.scale(k, k);
      c.translate(-cam.x, 0);
      // The ring: a floor seen from a little above, posts and ropes.
      const mat = c.createLinearGradient(0, -7, 0, 14);
      mat.addColorStop(0, '#334155');
      mat.addColorStop(0.35, '#64748b');
      mat.addColorStop(1, '#1e293b');
      c.fillStyle = mat;
      c.beginPath();
      c.moveTo(4, -7);
      c.lineTo(RING.w - 4, -7);
      c.lineTo(RING.w + 12, 13);
      c.lineTo(-12, 13);
      c.fill();
      c.fillStyle = '#4338ca';
      c.fillRect(-12, 13, RING.w + 24, 5);
      c.fillStyle = '#020617';
      c.fillRect(-60, 18, RING.w + 120, 30);
      c.strokeStyle = 'rgba(255,255,255,.14)';
      c.lineWidth = 0.6;
      c.beginPath();
      c.ellipse(RING.w / 2, 3, 34, 6, 0, 0, 7);
      c.stroke();
      for (const [y, color] of [[-14, '#f43f5e'], [-22, '#f8fafc'], [-30, '#38bdf8']] as const) {
        c.strokeStyle = color;
        c.globalAlpha = 0.75;
        c.lineWidth = 1.1;
        c.beginPath();
        c.moveTo(4, y);
        c.lineTo(RING.w - 4, y);
        c.stroke();
      } // prettier-ignore
      c.globalAlpha = 1;
      for (const x of [2, RING.w - 6]) {
        c.fillStyle = '#e2e8f0';
        round(c, x, -36, 4, 31, 1.6);
        c.fill();
        ball(c, x + 2, -37, 2.6, '#fff', '#facc15');
      }
      const winner = s.phase === 'point' ? s.last : s.phase === 'over' ? s.won : null;
      // The one who is hit is behind the one who hits.
      const order = a.act === 'punch' || a.act === 'bolt' ? [1, 0] : [0, 1];
      for (const i of order) drawRobo(c, s.r[i]!, i, time, winner === i && s.r[i]!.act === 'idle');
      for (const q of s.bolts) {
        const side = SIDES[q.by]!;
        const g = c.createRadialGradient(q.x, -q.y, 0.5, q.x, -q.y, 8);
        g.addColorStop(0, '#fff');
        g.addColorStop(0.3, '#fde047');
        g.addColorStop(1, `rgba(${side.glow},0)`);
        c.fillStyle = g;
        c.fillRect(q.x - 9, -q.y - 9, 18, 18);
        c.strokeStyle = `rgba(${side.glow},.8)`;
        c.lineWidth = 1.4;
        c.beginPath();
        for (let n = 0; n < 5; n++)
          c.lineTo(q.x - Math.sign(q.v) * n * 4, -q.y + Math.sin(time / 30 + n * 2) * 2.2);
        c.stroke();
      }
      glitter.draw(c, dt, 120);
      // Which one is yours.
      const me = s.r[o.seat]!;
      const up = -me.y - 47 + Math.sin(time / 200) * 0.8;
      c.fillStyle = '#fff';
      c.beginPath();
      c.moveTo(me.x - 3, up);
      c.lineTo(me.x + 3, up);
      c.lineTo(me.x, up + 3.6);
      c.fill();
      say(c, 'You', me.x, up - 1.6, 5, '#fff');
      c.restore();

      // Power and energy, always the same size on the screen.
      const u = Math.min(w / 100, 7);
      const bw = Math.min(w * 0.4, 300);
      s.r.forEach((r, i) => {
        const side = SIDES[i]!;
        const x0 = i ? w - u * 3 - bw : u * 3;
        const y = u * 3;
        const bar = (top: number, tall: number, part: number, from: string, to: string) => {
          c.fillStyle = 'rgba(2,6,23,.65)';
          round(c, x0, top, bw, tall, tall / 2);
          c.fill();
          if (part <= 0.004) return;
          const g = c.createLinearGradient(0, top, 0, top + tall);
          g.addColorStop(0, from);
          g.addColorStop(1, to);
          c.fillStyle = g;
          const lw = Math.max(tall, bw * part);
          round(c, i ? x0 + bw - lw : x0, top, lw, tall, tall / 2);
          c.fill();
        };
        const p = r.hp / RING.hp;
        bar(y, u * 3.2, p, p < 0.3 ? '#fda4af' : side.light, p < 0.3 ? '#e11d48' : side.body);
        bar(y + u * 4, u * 1.4, r.en / RING.energy, '#fef08a', '#eab308');
      });
    },
  };
}
