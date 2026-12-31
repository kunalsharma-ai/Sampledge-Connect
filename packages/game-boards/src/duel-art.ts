/** Parts all duels are drawn with (docs/games-duels.md): people with joints, bars, clouds, light. */
import { SEATS, Glitter, ball, round, type PaintOptions } from './live-paint.js';
import type { Ctx } from './kit.js';

export type P2 = readonly [number, number];
export const INK = '#1e1b3a';
export const TAU = Math.PI * 2;
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (t: number) => {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return k * k * (3 - 2 * k);
};
/** Always the same "chance" for the same number, for grass, stars and windows. */
export const some = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
export const down = (c: Ctx, y0: number, y1: number, ...stops: (readonly [number, string])[]) => {
  const g = c.createLinearGradient(0, y0, 0, y1);
  for (const [k, color] of stops) g.addColorStop(k, color);
  return g;
};
export const glow = (c: Ctx, x: number, y: number, r: number, rgb: string, a = 1) => {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
};
export const oval = (c: Ctx, x: number, y: number, rx: number, ry: number, color: string | CanvasGradient, turn = 0) => {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, 7);
  c.fill();
}; // prettier-ignore
export const shape = (c: Ctx, dots: readonly P2[], color: string | CanvasGradient, line = 0) => {
  c.beginPath();
  for (const [x, y] of dots) c.lineTo(x, y);
  c.closePath();
  c.fillStyle = color;
  c.fill();
  if (!line) return;
  c.strokeStyle = INK;
  c.lineWidth = line;
  c.lineJoin = 'round';
  c.stroke();
};
export const cloud = (c: Ctx, x: number, y: number, r: number, color: string) => {
  c.fillStyle = color;
  c.beginPath();
  for (const [dx, dy, k] of [[-1.1, 0.12, 0.55], [-0.45, -0.25, 0.75], [0.3, -0.35, 0.85], [1, 0.05, 0.6]] as const) {
    c.moveTo(x + (dx + k) * r, y + dy * r);
    c.arc(x + dx * r, y + dy * r, k * r, 0, 7);
  }
  c.fill();
  round(c, x - r * 1.6, y + r * 0.05, r * 3.2, r * 0.6, r * 0.3);
  c.fill();
}; // prettier-ignore

/** Painted once per size, then only copied. */
export class Backdrop {
  private cv: HTMLCanvasElement | null = null;
  private key = '';
  get(w: number, h: number, key: string, draw: (c: Ctx, w: number, h: number) => void) {
    const k = `${w}x${h}:${key}`;
    if (!this.cv || this.key !== k) {
      this.cv ??= document.createElement('canvas');
      this.cv.width = Math.max(1, Math.round(w));
      this.cv.height = Math.max(1, Math.round(h));
      draw(this.cv.getContext('2d')!, this.cv.width, this.cv.height);
      this.key = k;
    }
    return this.cv;
  }
}

/** Shake, sparks and the camera, the same in every duel. */
export class Show {
  readonly glitter = new Glitter();
  shake = 0;
  cam: { x: number; w: number } | null = null;
  constructor(readonly o: PaintOptions) {}
  hit(k: number) {
    this.shake = Math.max(this.shake, k);
  }
  jolt(dt: number, time: number): P2 {
    this.shake = Math.max(0, this.shake - dt / 360);
    const j = this.o.calm() ? 0 : this.shake;
    return [Math.sin(time / 15) * j, Math.cos(time / 12) * j];
  }
  /** Follows two players on a street of width `W`, closer when they are close. */
  follow(a: number, b: number, W: number, least: number, more: number, dt: number) {
    const want = Math.min(W, Math.max(least, Math.abs(a - b) + more));
    const mid = Math.min(W - want / 2, Math.max(want / 2, (a + b) / 2));
    const k = dt ? 1 - Math.exp(-dt / 240) : 1;
    this.cam = this.cam
      ? { x: mix(this.cam.x, mid, k), w: mix(this.cam.w, want, k) }
      : { x: mid, w: want };
    return this.cam;
  }
}

// ---------------------------------------------------------------- people

export interface Look {
  skin: string;
  top: string;
  topDark: string;
  legs: string;
  boot: string;
  glove: string;
  /** Broader arms, legs and chest. */
  bulk: number;
  head(c: Ctx): void;
  /** Drawn over the chest. */
  chest?(c: Ctx): void;
  /** Held in the front hand; turned with `aim`. */
  hold?(c: Ctx): void;
}
export interface Pose {
  /** Hips over the ground, and how far they lean forward (radians). */
  hip: number;
  lean: number;
  /** Hands, from the shoulders; feet, from the ground under the hips. Forward is +x, up is -y. */
  hf: P2;
  hb: P2;
  ff: P2;
  fb: P2;
  /** Turn of what the front hand holds. */
  aim?: number;
  head?: number;
}
/** Two bones from a to b, with a knee or an elbow. */
export function limb(c: Ctx, a: P2, b: P2, len: number, bend: number, w: number, color: string, end?: string) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const d = Math.min(len * 1.98, Math.hypot(dx, dy) || 0.01);
  const up = Math.sqrt(Math.max(0, len * len - (d * d) / 4)) * bend;
  const l = Math.hypot(dx, dy) || 0.01;
  const mx = a[0] + dx / 2 + (dy / l) * up;
  const my = a[1] + dy / 2 - (dx / l) * up;
  c.lineCap = c.lineJoin = 'round';
  const line = (width: number, col: string) => {
    c.strokeStyle = col;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(a[0], a[1]);
    c.lineTo(mx, my);
    c.lineTo(b[0], b[1]);
    c.stroke();
  };
  line(w + 1.3, INK);
  line(w, color);
  if (!end) return;
  c.strokeStyle = end;
  c.beginPath();
  c.moveTo(mix(mx, b[0], 0.25), mix(my, b[1], 0.25));
  c.lineTo(b[0], b[1]);
  c.stroke();
} // prettier-ignore
const fist = (c: Ctx, [x, y]: P2, r: number, color: string) => {
  oval(c, x, y, r + 0.65, r + 0.65, INK);
  ball(c, x, y, r, '#ffffff', color);
  oval(c, x, y, r * 0.86, r * 0.86, color);
  oval(c, x - r * 0.3, y - r * 0.35, r * 0.34, r * 0.24, 'rgba(255,255,255,.6)');
};
/** A person, some 40 high, standing at 0,0 and looking to the right. */
export function person(c: Ctx, p: Pose, l: Look) {
  const b = l.bulk;
  const leg = 11 + (b - 1) * 2;
  const foot = ([x, y]: P2) => {
    c.fillStyle = l.boot;
    c.strokeStyle = INK;
    c.lineWidth = 0.7;
    round(c, x - 2.6 * b, y - 3.6, 7.6 * b, 3.9, 1.6);
    c.fill();
    c.stroke();
  };
  const top: P2 = [Math.sin(p.lean) * 15, -p.hip - Math.cos(p.lean) * 15];
  const at = ([x, y]: P2): P2 => [top[0] + x, top[1] + y];
  limb(c, [-1.6 * b, -p.hip], [p.fb[0], p.fb[1] - 3], leg, 1, 4.6 * b, l.legs, l.boot);
  foot(p.fb);
  limb(c, [top[0] - 2.5 * b, top[1] + 1], at(p.hb), 8.6 + b, -1, 3.8 * b, l.topDark, l.skin);
  fist(c, at(p.hb), 2.6 * b, l.glove);
  limb(c, [1.6 * b, -p.hip], [p.ff[0], p.ff[1] - 3], leg, 1, 4.9 * b, l.legs, l.boot);
  foot(p.ff);
  c.save();
  c.translate(0, -p.hip);
  c.rotate(p.lean);
  const g = c.createLinearGradient(-7 * b, 0, 7 * b, 0);
  g.addColorStop(0, l.topDark);
  g.addColorStop(0.55, l.top);
  c.fillStyle = g;
  c.strokeStyle = INK;
  c.lineWidth = 0.9;
  c.beginPath();
  c.moveTo(-3.9 * b, 2);
  c.quadraticCurveTo(-5 * b, -8, -6.4 * b, -14);
  c.quadraticCurveTo(0, -19, 6.4 * b, -14);
  c.quadraticCurveTo(6 * b, -7, 4.1 * b, 2);
  c.quadraticCurveTo(0, 4, -3.9 * b, 2);
  c.fill();
  c.stroke();
  l.chest?.(c);
  c.translate(1 + 0.4 * b, -17.5);
  c.rotate((p.head ?? 0) - p.lean * 0.6);
  l.head(c);
  c.restore();
  const h = at(p.hf);
  if (l.hold) {
    c.save();
    c.translate(h[0], h[1]);
    c.rotate(p.aim ?? 0);
    l.hold(c);
    c.restore();
  }
  limb(c, [top[0] + 2.2 * b, top[1] + 1.4], h, 8.6 + b, -1, 4.1 * b, l.top, l.skin);
  fist(c, h, 2.9 * b, l.glove);
}
/** Feet of somebody who walks; `x` is where they are, so feet never slide. */
export const stride = (x: number, f: number, v: number, wide = 4): { ff: P2; fb: P2 } => {
  if (Math.abs(v) < 12) return { ff: [wide, 0], fb: [-wide, 0] };
  const a = (x * f) / 5.4;
  const step = (k: number): P2 => [Math.cos(a + k) * -6.5, Math.min(0, Math.sin(a + k) * -4.5)];
  return { ff: step(0), fb: step(Math.PI) };
};
export const face = (c: Ctx, skin: string, sore = false) => {
  c.strokeStyle = INK;
  c.lineWidth = 0.8;
  c.fillStyle = skin;
  c.beginPath();
  c.ellipse(0.4, -4.6, 5.6, 6, 0, 0, 7);
  c.fill();
  c.stroke();
  if (sore) {
    c.lineWidth = 0.9;
    c.beginPath();
    c.moveTo(1.6, -6.4);
    c.lineTo(3.8, -4.6);
    c.moveTo(3.8, -6.4);
    c.lineTo(1.6, -4.6);
    c.stroke();
  } else {
    oval(c, 2.9, -5.2, 1.05, 1.5, '#fff');
    oval(c, 3.3, -5, 0.7, 1, INK);
    c.beginPath();
    c.moveTo(1.2, -7.6);
    c.lineTo(4.6, -6.9);
    c.stroke();
  }
};

// ---------------------------------------------------------------- over the picture

export const text = (c: Ctx, t: string, x: number, y: number, size: number, color = '#fff', align: CanvasTextAlign = 'center', line = true) => {
  c.font = `500 ${size}px Poppins, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  c.textAlign = align;
  c.lineJoin = 'round';
  if (line) {
    c.lineWidth = size * 0.3;
    c.strokeStyle = 'rgba(15,23,42,.8)';
    c.strokeText(t, x, y);
  }
  c.fillStyle = color;
  c.fillText(t, x, y);
}; // prettier-ignore
/** How wide one unit of the bars at the top is. */
const unit = (w: number) => Math.max(w / 130, Math.min(w / 92, 5));
/** The arrow over the one who is you, never outside the picture and never under the bars. */
/** `under`: how much of the top the bars at the sides take, in hundredths of the width. */
export const you = (
  c: Ctx,
  x: number,
  top: number,
  k: number,
  time: number,
  seat = 0,
  under = 11.5,
) => {
  // prettier-ignore
  const m = c.getTransform();
  const w = c.canvas.width;
  const u = unit(w);
  const at = (m.a * x + m.e) / w;
  const free = u * (at < 0.44 || at > 0.56 ? under : 1.5) + 15 * k * m.d;
  const y = Math.max(top, (free - m.f) / m.d);
  const b = Math.sin(time / 190) * 1.2 * k;
  shape(c, [[x - 4 * k, y - 5 * k + b], [x + 4 * k, y - 5 * k + b], [x, y + b]], '#fff', k * 0.8); // prettier-ignore
  text(c, 'You', x, y - 7 * k + b, 7 * k, SEATS[seat]!.light);
};
/** Somebody who can't be hit just now: blinks, or stays pale with "less movement". */
export const pale = (c: Ctx, time: number, calm: boolean) => {
  if (calm || Math.floor(time / 75) % 3 === 0) c.globalAlpha *= 0.4;
};
export interface HudSide {
  /** 0 … 1. */
  bar?: number;
  /** A second bar over the first (the partner outside). */
  bar2?: number;
  hearts?: [have: number, all: number];
  /** A thin bar below: energy, mana, rage. */
  small?: number;
  smallColor?: readonly [string, string];
  note?: string;
}
/** Bars at the top, the same size on every screen. Seat 0 left, seat 1 right. */
export function hud(c: Ctx, w: number, sides: readonly HudSide[]) {
  const u = unit(w);
  const bw = Math.min(w * 0.38, 270 * Math.max(1, u / 5));
  sides.forEach((q, i) => {
    const col = SEATS[i]!;
    const x0 = i ? w - u * 2.6 - bw : u * 2.6;
    const bar = (y: number, tall: number, k: number, from: string, to: string, width = bw) => {
      const x = i ? x0 + bw - width : x0;
      c.fillStyle = 'rgba(15,23,42,.72)';
      round(c, x - u * 0.45, y - u * 0.45, width + u * 0.9, tall + u * 0.9, tall / 2 + u * 0.45);
      c.fill();
      if (k < 0.004) return;
      const lw = Math.max(tall, width * Math.min(1, k));
      c.fillStyle = down(c, y, y + tall, [0, from], [1, to]);
      round(c, i ? x + width - lw : x, y, lw, tall, tall / 2);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,.35)';
      round(c, (i ? x + width - lw : x) + tall / 3, y + tall * 0.16, Math.max(0, lw - tall * 0.66), tall * 0.24, tall * 0.12);
      c.fill();
    }; // prettier-ignore
    let y = u * 2.6;
    if (q.bar !== undefined) {
      const low = q.bar < 0.28;
      bar(y, u * 3.2, q.bar, low ? '#fecdd3' : col.light, low ? '#e11d48' : col.body);
      y += u * 4.9;
    }
    if (q.bar2 !== undefined) {
      bar(y, u * 1.7, q.bar2, col.light, col.body, bw * 0.55);
      y += u * 3.3;
    }
    if (q.hearts) {
      const [have, all] = q.hearts;
      const s = Math.min(u * 4.6, bw / all / 1.15);
      for (let k = 0; k < all; k++) {
        const x = i ? x0 + bw - (k + 0.5) * s * 1.15 : x0 + (k + 0.5) * s * 1.15;
        heart(c, x, y + s * 0.5, s * 0.5, k < have ? '#f43f5e' : 'rgba(15,23,42,.55)');
      }
      y += s * 1.3;
    }
    if (q.small !== undefined) {
      const [a, b] = q.smallColor ?? ['#fef08a', '#eab308'];
      bar(y, u * 1.3, q.small, a, b, bw * 0.8);
      y += u * 3;
    }
    if (q.note) text(c, q.note, i ? x0 + bw : x0, y + u * 2.4, u * 2.7, '#fef9c3', i ? 'right' : 'left'); // prettier-ignore
  });
}
export const heart = (c: Ctx, x: number, y: number, r: number, color: string) => {
  c.beginPath();
  c.moveTo(x, y + r);
  c.bezierCurveTo(x - r * 1.9, y - r * 0.25, x - r * 0.95, y - r * 1.45, x, y - r * 0.45);
  c.bezierCurveTo(x + r * 0.95, y - r * 1.45, x + r * 1.9, y - r * 0.25, x, y + r);
  c.fillStyle = color;
  c.fill();
  c.strokeStyle = '#fff';
  c.lineWidth = r * 0.17;
  c.stroke();
};
export const crownShape = (c: Ctx, x: number, y: number, r: number) =>
  shape(c, [[x - r, y + r * 0.6], [x - r * 1.1, y - r * 0.6], [x - r * 0.5, y], [x, y - r], [x + r * 0.5, y], [x + r * 1.1, y - r * 0.6], [x + r, y + r * 0.6]], '#facc15', r * 0.14); // prettier-ignore
