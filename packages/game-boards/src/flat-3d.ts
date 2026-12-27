/**
 * The 2D pictures of Neon Rush, Color Clash and Mind Matrix (docs/games-3d.md). Their scenes were
 * made in 3D first; this draws the same run on a plain canvas, for whoever picks 2D and for
 * devices without WebGL. The overlay with the score, the question and the clock is the same.
 */
import {
  CC_COLORS,
  CC_GAP,
  CC_PATTERNS,
  CC_SHAPES,
  MM_GAP,
  MM_LEVELS,
  NR_FINISH,
  NR_LANES,
  NR_ROW,
  NR_SEG_LEN,
  NR_STEP,
  NR_ZONES,
  NR_JUMP,
  ccAdvance,
  ccLevel,
  mmAdvance,
  mmLevel,
  nrAdvance,
  nrLaserMask,
  nrMult,
  nrRow,
  nrScore,
  nrSliderLane,
  nrSpeed,
  type CcObj,
  type ColorClashState,
  type MindMatrixState,
  type NeonRushState,
  type Voxel,
  type WebglGameId,
} from '@sampledge/contracts';
import { disc, el, oval, reduced, rr, text, type Ctx } from './kit.js';

export interface FlatOptions {
  host: HTMLElement;
  now(): number;
  act(action: unknown): void;
  ended(): void;
  hud(h: Record<string, unknown>): void;
  locked(): boolean;
}
export interface FlatView {
  set(state: unknown): void;
  key(e: KeyboardEvent): unknown;
  dispose(): void;
}
interface Pen {
  c: Ctx;
  w: number;
  h: number;
  dt: number;
  time: number;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const pop = (v: number) => {
  const k = clamp01(v);
  return 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
};

/** The canvas, its loop and the sparks. `draw` works in the size of the box on the page. */
function board(host: HTMLElement, draw: (p: Pen) => void) {
  const canvas = el('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none';
  canvas.dataset.testid = 'flat-canvas';
  host.append(canvas);
  const c = canvas.getContext('2d')!;
  let raf = 0;
  let last = 0;
  const bits: { x: number; y: number; vx: number; vy: number; life: number; fill: string }[] = [];
  const frame = (time: number) => {
    raf = requestAnimationFrame(frame);
    const [w, h] = [host.clientWidth, host.clientHeight];
    if (!w || !h || document.hidden) return;
    const k = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) {
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(h * k);
    }
    const dt = Math.min(0.05, (time - (last || time)) / 1000);
    last = time;
    c.setTransform(k, 0, 0, k, 0, 0);
    draw({ c, w, h, dt, time });
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i]!;
      b.life -= dt * 1.5;
      if (b.life <= 0) {
        bits.splice(i, 1);
        continue;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy += 420 * dt;
      c.globalAlpha = b.life;
      disc(c, b.x, b.y, 3.5 * b.life + 1, b.fill);
    }
    c.globalAlpha = 1;
  };
  raf = requestAnimationFrame(frame);
  return {
    canvas,
    burst(x: number, y: number, fill: string, n = 18, speed = 240) {
      if (reduced()) return;
      for (let i = 0; i < n && bits.length < 240; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.4 + Math.random() * 0.7);
        bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0.7 + Math.random() * 0.3, fill }); // prettier-ignore
      }
    },
    at(e: PointerEvent | MouseEvent) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    },
    stop() {
      cancelAnimationFrame(raf);
      canvas.remove();
    },
  };
}
const night = (p: Pen, stops: readonly string[]) => {
  const g = p.c.createLinearGradient(0, 0, 0, p.h);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  p.c.fillStyle = g;
  p.c.fillRect(0, 0, p.w, p.h);
};
/** Tells the game that the run is over, once, after the last picture has been seen. */
function finisher(o: FlatOptions, wait: number) {
  let at = 0;
  let done = false;
  return (over: boolean) => {
    if (!over || done) return;
    at ||= performance.now();
    if (performance.now() - at < wait) return;
    done = true;
    o.ended();
  };
}

// ---------------------------------------------------------------- Neon Rush

function neonRush(o: FlatOptions): FlatView {
  let s: NeonRushState | null = null;
  let lane = 1;
  let shake = 0;
  let hudAt = 0;
  let flash = 0;
  const heard = new Set<string>();
  const finish = finisher(o, 1300);
  const b = board(o.host, (p) => {
    const { c, w, h, dt, time } = p;
    if (!s) return night(p, ['#0B1026', '#140A2E']);
    const t = o.now();
    nrAdvance(s, t);
    const over = s.crashed || s.finished;
    finish(over);
    const zone = Math.min(Math.floor(s.d / NR_SEG_LEN), NR_ZONES.length - 1);
    const look = NR_ZONES[zone]!.look;
    const speed = nrSpeed(s.difficulty, zone);
    const frac = over ? 0 : clamp01(t / NR_STEP - s.tick);
    const d = s.d + frac * speed;
    lane += (s.lane - lane) * Math.min(1, dt * 14);
    shake = Math.max(0, shake - dt);
    flash = Math.max(0, flash - dt * 2);

    c.save();
    if (shake > 0 && !reduced()) c.translate((Math.random() - 0.5) * shake * 16, (Math.random() - 0.5) * shake * 16); // prettier-ignore
    night(p, [look.sky, look.fog, look.sky]);
    const horizon = h * 0.36;
    // A striped sun, stars and a skyline.
    for (let i = 0; i < 50; i++) disc(c, (i * 173.3) % w, (i * 97.7) % horizon, 0.6 + (i % 3) * 0.5, 'rgba(255,255,255,.55)'); // prettier-ignore
    const R = Math.min(w, h) * 0.2;
    const sun = c.createLinearGradient(0, horizon - R, 0, horizon);
    sun.addColorStop(0, look.edge);
    sun.addColorStop(1, look.glow);
    c.save();
    c.beginPath();
    c.rect(0, 0, w, horizon);
    c.clip();
    c.beginPath();
    c.arc(w / 2, horizon, R, 0, 7);
    c.fillStyle = sun;
    c.fill();
    c.fillStyle = look.fog;
    for (let i = 0; i < 5; i++) c.fillRect(w / 2 - R, horizon - R * (0.12 + i * 0.17), R * 2, R * (0.06 - i * 0.008)); // prettier-ignore
    for (let i = 0; i < 26; i++) {
      const bw = w / 22;
      const x = ((i * bw - (lane - 1) * 14) % (w + bw * 2)) - bw;
      const tall = h * (0.03 + ((i * 37) % 11) * 0.011);
      c.fillStyle = i % 2 ? '#0a0a1f' : '#11112b';
      c.fillRect(x, horizon - tall, bw - 2, tall);
      c.fillStyle = i % 3 ? look.glow : look.edge;
      c.globalAlpha = 0.5;
      for (let q = 0; q < 3; q++) c.fillRect(x + 4 + q * bw * 0.27, horizon - tall + 6, 3, 3);
      c.globalAlpha = 1;
    }
    c.restore();

    // The road: x in lanes, z in centimetres ahead.
    const eye = 620; // the camera is this far behind the ship
    const near = h * 0.92 - horizon;
    const deep = (z: number) => eye / Math.max(60, z + eye);
    const X = (x: number, z: number) => w / 2 + (x - 1 - (lane - 1) * 0.35) * Math.min(w * 0.27, h * 0.44) * deep(z); // prettier-ignore
    const Y = (z: number, up = 0) => horizon + near * deep(z) - up * h * 0.24 * deep(z);
    const quad = (x0: number, x1: number, z0: number, z1: number, fill: string) => {
      c.beginPath();
      c.moveTo(X(x0, z0), Y(z0));
      c.lineTo(X(x1, z0), Y(z0));
      c.lineTo(X(x1, z1), Y(z1));
      c.lineTo(X(x0, z1), Y(z1));
      c.fillStyle = fill;
      c.fill();
    };
    c.fillStyle = look.sky;
    c.fillRect(0, horizon, w, h - horizon);
    c.lineWidth = 1;
    c.strokeStyle = look.edge;
    // The ground grid runs past.
    for (let i = 0; i < 26; i++) {
      const z = i * 700 - (d % 700) - 300;
      c.globalAlpha = 0.45 * deep(z) + 0.05;
      c.beginPath();
      c.moveTo(0, Y(z));
      c.lineTo(w, Y(z));
      c.stroke();
    }
    c.globalAlpha = 0.25;
    for (let i = -12; i <= 14; i++) {
      c.beginPath();
      c.moveTo(X(i, 16000), Y(16000));
      c.lineTo(X(i, -350), Y(-350));
      c.stroke();
    }
    c.globalAlpha = 1;
    quad(-0.55, 2.55, -420, 18000, 'rgba(5,6,20,.86)');
    for (let i = 0; i <= NR_LANES; i++) {
      const side = i === 0 || i === NR_LANES;
      c.strokeStyle = look.glow;
      c.lineWidth = side ? 4 : 1.5;
      c.globalAlpha = side ? 1 : 0.5;
      c.beginPath();
      c.moveTo(X(i - 0.5, 18000), Y(18000));
      c.lineTo(X(i - 0.5, -420), Y(-420));
      c.stroke();
    }
    c.globalAlpha = 1;

    const box = (l: number, z: number, tall: number, front: string, top: string, half = 0.44) => {
      const [x0, x1, y0, y1] = [X(l - half, z), X(l + half, z), Y(z), Y(z, tall)];
      const back = z + 160;
      c.fillStyle = top;
      c.beginPath();
      c.moveTo(x0, y1);
      c.lineTo(x1, y1);
      c.lineTo(X(l + half, back), Y(back, tall));
      c.lineTo(X(l - half, back), Y(back, tall));
      c.fill();
      c.fillStyle = front;
      c.fillRect(x0, y1, x1 - x0, y0 - y1);
      c.strokeStyle = top;
      c.lineWidth = Math.max(1, 3 * deep(z));
      c.strokeRect(x0, y1, x1 - x0, y0 - y1);
    };
    const r0 = Math.max(1, Math.floor(d / NR_ROW) - 0);
    const ship = () => {
      const air = s!.air > s!.tick ? Math.sin(((s!.air - s!.tick - frac) / NR_JUMP) * Math.PI) : 0;
      const x = X(lane, 0);
      const y = Y(0, 0.16 + Math.max(0, air) * 0.75) + Math.sin(time / 180) * 2;
      const u = Math.min(w * 0.27, h * 0.44) * 0.36;
      oval(c, x, Y(0) + 2, u * 0.85, u * 0.16, 'rgba(0,0,0,.45)');
      if (s!.crashed) return;
      if (s!.safe > s!.tick && Math.floor(time / 80) % 2) return;
      c.save();
      c.translate(x, y);
      c.rotate((s!.lane - lane) * 0.35);
      for (const k of [-1, 1]) {
        const f = u * (0.5 + Math.random() * 0.25);
        const g = c.createLinearGradient(0, 0, 0, f);
        g.addColorStop(0, '#fff');
        g.addColorStop(0.35, look.glow);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g;
        c.beginPath();
        c.ellipse(k * u * 0.4, u * 0.18, u * 0.13, f, 0, 0, Math.PI);
        c.fill();
      }
      const shape = (pts: number[], fill: string) => {
        c.beginPath();
        for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i]! * u, pts[i + 1]! * u);
        c.closePath();
        c.fillStyle = fill;
        c.fill();
      };
      shape([-1, 0.2, -0.3, -0.25, 0.3, -0.25, 1, 0.2, 0.45, 0.26, -0.45, 0.26], '#334155');
      shape([-0.38, 0.22, -0.2, -0.5, 0.2, -0.5, 0.38, 0.22], '#e2e8f0');
      shape([-0.18, -0.08, -0.1, -0.42, 0.1, -0.42, 0.18, -0.08], '#22d3ee');
      shape([-1, 0.2, -0.86, -0.12, -0.78, 0.2], look.edge);
      shape([1, 0.2, 0.86, -0.12, 0.78, 0.2], look.edge);
      if (s!.shield > 0) {
        c.strokeStyle = `rgba(103,232,249,${0.6 + Math.sin(time / 160) * 0.25})`;
        c.lineWidth = 3;
        c.beginPath();
        c.ellipse(0, -u * 0.05, u * 1.2, u * 0.72, 0, 0, 7);
        c.stroke();
      }
      c.restore();
    };
    let drawn = false;
    for (let r = r0 + 11; r >= r0; r--) {
      const row = nrRow(s.seed, s.difficulty, r);
      const z = row.z - d;
      if (z < -380) continue;
      if (z < 0 && !drawn) ((drawn = true), ship());
      c.globalAlpha = clamp01((15400 - z) / 2600);
      if (row.kind === 'wall')
        for (let l = 0; l < 3; l++) row.mask & (1 << l) && box(l, z, 0.85, '#7f1d3f', '#fb7185');
      else if (row.kind === 'hurdle')
        for (let l = 0; l < 3; l++) row.mask & (1 << l) && box(l, z, 0.3, '#92400e', '#fbbf24');
      else if (row.kind === 'slider')
        box(nrSliderLane(row, s.tick), z, 0.7, '#4c1d95', '#c084fc'); // prettier-ignore
      else if (row.kind === 'laser') {
        const lit = nrLaserMask(row, s.tick);
        for (let l = 0; l < 3; l++) {
          c.fillStyle = '#64748b';
          for (const k of [-0.46, 0.46]) c.fillRect(X(l + k, z) - 3 * deep(z), Y(z, 0.95), 6 * deep(z), Y(z) - Y(z, 0.95)); // prettier-ignore
          if (!(lit & (1 << l))) continue;
          for (let q = 0; q < 4; q++) {
            c.strokeStyle = q % 2 ? '#fecaca' : '#ef4444';
            c.lineWidth = Math.max(1, 5 * deep(z));
            c.beginPath();
            c.moveTo(X(l - 0.44, z), Y(z, 0.15 + q * 0.22));
            c.lineTo(X(l + 0.44, z), Y(z, 0.15 + q * 0.22));
            c.stroke();
          }
        }
      }
      const got = s.ev.some((e) => e.r === r && e.k === row.pickup);
      if (row.pickup && !got && z > -60) {
        const x = X(row.pickupLane, z);
        const y = Y(z, row.pickup === 'high' ? 0.85 : 0.3) + Math.sin(time / 200 + r) * 4 * deep(z);
        const u = Math.min(w, h) * 0.055 * deep(z);
        const fill = { orb: '#fde047', high: '#fb923c', shield: '#22d3ee', x2: '#e879f9' }[row.pickup]; // prettier-ignore
        c.save();
        c.globalAlpha *= 0.3;
        disc(c, x, y, u * 1.7, fill);
        c.restore();
        disc(c, x, y, u, fill);
        disc(c, x - u * 0.3, y - u * 0.3, u * 0.32, '#fff');
        if (row.pickup === 'x2' || row.pickup === 'shield') text(c, row.pickup === 'x2' ? '×2' : '🛡', x, y + 1, u * 1.15, '#1e1b4b'); // prettier-ignore
      }
      c.globalAlpha = 1;
    }
    if (!drawn) ship();
    if (NR_FINISH - d < 15000) {
      const z = NR_FINISH - d;
      for (let i = 0; i < 12; i++) quad(-0.5 + i * 0.25, -0.25 + i * 0.25, z, z + 300, i % 2 ? '#fff' : '#111827'); // prettier-ignore
    }
    for (const e of s.ev) {
      const k = `${e.k}.${e.r}.${e.at}`;
      if (heard.has(k)) continue;
      heard.add(k);
      if (s.tick - e.at > 60) continue;
      const [x, y] = [X(lane, 0), Y(0, 0.3)];
      if (e.k === 'crash') ((shake = 0.8), b.burst(x, y, '#f43f5e', 60, 420), b.burst(x, y, '#fde68a', 30, 300)); // prettier-ignore
      else if (e.k === 'hit') ((shake = 0.35), (flash = 1), b.burst(x, y, '#67e8f9', 30, 340));
      else if (e.k !== 'zone') b.burst(x, y, e.k === 'x2' ? '#e879f9' : e.k === 'shield' ? '#22d3ee' : '#facc15', 14); // prettier-ignore
    }
    if (flash > 0) {
      c.fillStyle = `rgba(103,232,249,${flash * 0.25})`;
      c.fillRect(0, 0, w, h);
    }
    c.restore();
    if (time - hudAt < 100) return;
    hudAt = time;
    o.hud({
      score: nrScore(s),
      metres: Math.floor(s.d / 100),
      zone,
      zoneTitle: NR_ZONES[zone]!.title,
      bonus: NR_ZONES[zone]!.bonus,
      progress: Math.min(1, s.d / NR_FINISH),
      mult: nrMult(s.streak),
      shield: s.shield,
      x2: s.x2 > s.tick ? Math.ceil(((s.x2 - s.tick) * NR_STEP) / 1000) : 0,
      crashed: s.crashed,
      finished: s.finished,
      speed: Math.round((speed * 50 * 3.6) / 100),
    });
  });
  const send = (move: 'left' | 'right' | 'jump') => {
    if (s && !s.crashed && !s.finished && !o.locked()) o.act({ move });
  };
  let from: { x: number; y: number } | null = null;
  b.canvas.addEventListener('pointerdown', (e) => (from = { x: e.clientX, y: e.clientY }));
  b.canvas.addEventListener('pointerup', (e) => {
    if (!from) return;
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    from = null;
    if (Math.abs(dx) > 30 && Math.abs(dx) > Math.abs(dy)) send(dx < 0 ? 'left' : 'right');
    else if (dy < -30 || (Math.abs(dx) < 12 && Math.abs(dy) < 12)) send('jump');
  });
  return {
    set: (x) => (s = structuredClone(x as NeonRushState)),
    key(e) {
      if (!s || s.crashed || s.finished) return null;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === 'ArrowLeft' || k === 'a') return { move: 'left' };
      if (k === 'ArrowRight' || k === 'd') return { move: 'right' };
      if (k === 'ArrowUp' || k === 'w' || k === ' ') return { move: 'jump' };
      return null;
    },
    dispose: b.stop,
  };
}

// ---------------------------------------------------------------- Color Clash

const shade = (hex: string, k: number) => {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${v.map((x) => Math.round(k < 0 ? x * (1 + k) : x + (255 - x) * k)).join(',')})`;
};
/** One object (colour, shape and pattern) in a box of size `r` round 0, 0. */
function thing(c: Ctx, x: CcObj, r: number, time: number) {
  const color = CC_COLORS[x.c]!;
  const id = CC_SHAPES[x.s]!.id;
  const path = new Path2D();
  const poly = (...pts: number[]) => {
    for (let i = 0; i < pts.length; i += 2) path[i ? 'lineTo' : 'moveTo'](pts[i]! * r, pts[i + 1]! * r); // prettier-ignore
    path.closePath();
  };
  if (id === 'cube') path.roundRect(-r * 0.78, -r * 0.78, r * 1.56, r * 1.56, r * 0.2);
  else if (id === 'sphere') path.arc(0, 0, r * 0.88, 0, 7);
  else if (id === 'pyramid') poly(0, -0.95, 0.95, 0.75, -0.95, 0.75);
  else if (id === 'torus') {
    path.arc(0, 0, r * 0.9, 0, Math.PI * 2);
    path.moveTo(r * 0.42, 0);
    path.arc(0, 0, r * 0.42, 0, Math.PI * 2, true);
  } else if (id === 'gem') poly(-0.5, -0.7, 0.5, -0.7, 0.95, -0.18, 0, 0.95, -0.95, -0.18);
  else {
    path.moveTo(-r * 0.7, -r * 0.6);
    path.ellipse(0, -r * 0.6, r * 0.7, r * 0.28, 0, Math.PI, 0);
    path.lineTo(r * 0.7, r * 0.6);
    path.ellipse(0, r * 0.6, r * 0.7, r * 0.28, 0, 0, Math.PI);
    path.closePath();
  }
  const g = c.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, shade(color.hex, 0.35));
  g.addColorStop(0.5, color.hex);
  g.addColorStop(1, shade(color.hex, -0.35));
  c.save();
  c.shadowColor = color.hex;
  c.shadowBlur = r * 0.35;
  c.fillStyle = g;
  c.fill(path, 'evenodd');
  c.shadowBlur = 0;
  c.clip(path, 'evenodd');
  c.fillStyle = 'rgba(255,255,255,.62)';
  const kind = CC_PATTERNS[x.p]!.id;
  const run = ((time / 90) % 20) / 20;
  if (kind === 'stripes')
    for (let i = -6; i < 7; i++) {
      c.save();
      c.rotate(0.7);
      c.fillRect((i + run) * r * 0.42, -r * 1.6, r * 0.18, r * 3.2);
      c.restore();
    }
  else if (kind === 'dots')
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) disc(c, (i + (j % 2 ? 0.5 : 0)) * r * 0.42, j * r * 0.36, r * 0.1, 'rgba(255,255,255,.75)'); // prettier-ignore
  else if (kind === 'checks')
    for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) if ((i + j) % 2) c.fillRect(i * r * 0.32, j * r * 0.32, r * 0.32, r * 0.32); // prettier-ignore
  if (id === 'gem') {
    c.strokeStyle = 'rgba(255,255,255,.7)';
    c.lineWidth = r * 0.05;
    c.stroke(new Path2D(`M${-r} ${-r * 0.18}H${r}M${-r * 0.4} ${-r * 0.18}L0 ${r}L${r * 0.4} ${-r * 0.18}L0 ${-r * 0.75}Z`)); // prettier-ignore
  } else if (id === 'cylinder') oval(c, 0, -r * 0.6, r * 0.7, r * 0.28, 'rgba(255,255,255,.35)');
  else if (id === 'pyramid') {
    c.fillStyle = 'rgba(0,0,0,.18)';
    c.fill(new Path2D(`M0 ${-r * 0.95}L${r * 0.95} ${r * 0.75}H${r * 0.2}Z`));
  } else oval(c, -r * 0.34, -r * 0.5, r * 0.3, r * 0.14, 'rgba(255,255,255,.55)', -0.5);
  c.restore();
}
function colorClash(o: FlatOptions): FlatView {
  let s: ColorClashState | null = null;
  let hudAt = 0;
  let hover: number | null = null;
  let places: { x: number; y: number; r: number }[] = [];
  let told = '';
  const finish = finisher(o, 1100);
  const live = () => !!s && s.lives > 0 && s.i < s.rounds.length && !o.locked() && o.now() >= s.at;
  const b = board(o.host, (p) => {
    const { c, w, h, time } = p;
    night(p, ['#1b1147', '#3b1172', '#0f172a']);
    for (let i = 0; i < 16; i++) disc(c, ((i * 211 + time / (40 + i * 3)) % (w + 80)) - 40, (i * 137) % h, 14 + (i % 5) * 9, `hsla(${i * 47},90%,70%,.07)`); // prettier-ignore
    if (!s) return;
    const t = o.now();
    ccAdvance(s, t);
    const over = s.lives <= 0 || s.i >= s.rounds.length;
    finish(over);
    const idx = (t < s.at || over) && s.last ? s.last[0] : s.i;
    const r = s.rounds[idx];
    if (!r) return;
    const since = (t - (idx === s.i ? s.at : s.at - CC_GAP)) / 1000;
    const result = idx !== s.i && s.last ? s.last[1] : null;
    const top = r.type === 'match' && r.target ? [r.target] : r.seq;
    const cards = top.length + (r.type === 'next' ? 1 : 0);
    const upper = h * 0.2;
    const split = cards ? h * 0.5 : h * 0.24;
    if (cards) {
      const u = Math.min(w / (cards + 0.6), split - upper);
      const hide = r.hideAfter !== null && idx === s.i && since * 1000 > r.hideAfter;
      for (let i = 0; i < cards; i++) {
        const x = w / 2 + (i - (cards - 1) / 2) * u * (r.type === 'mix' ? 1.5 : 1);
        const y = upper + (split - upper) / 2;
        const k = pop(since / 0.4);
        rr(c, x - u * 0.44, y - u * 0.44, u * 0.88, u * 0.88, u * 0.16, 'rgba(255,255,255,.1)');
        c.save();
        c.translate(x, y);
        c.scale(k, k);
        if (!top[i] || hide) text(c, '?', 0, 2, u * 0.5, '#fde68a');
        else thing(c, top[i]!, u * 0.32, time);
        c.restore();
      }
      if (r.type === 'mix') text(c, '+', w / 2, upper + (split - upper) / 2, u * 0.34, '#fff');
    }
    // The answers, in the rows that give the biggest pictures.
    const n = r.options.length;
    const [aw, ah] = [w * 0.94, h * 0.91 - split];
    let cols = 1;
    let size = 0;
    for (let k = 1; k <= n; k++) {
      const u = Math.min(aw / k, ah / Math.ceil(n / k));
      if (u > size) [size, cols] = [u, k];
    }
    const rows = Math.ceil(n / cols);
    places = r.options.map((_, i) => {
      const row = Math.floor(i / cols);
      const wide = row === rows - 1 ? n - row * cols : cols;
      return { x: w / 2 + ((i % cols) - (wide - 1) / 2) * size, y: split + (ah - rows * size) / 2 + (row + 0.5) * size, r: size / 2 }; // prettier-ignore
    });
    r.options.forEach((x, i) => {
      const q = places[i]!;
      const drift = s!.difficulty === 'impossible' && idx === s!.i ? size * 0.05 : 0;
      const bad = result !== null && i === result && result !== r.answer;
      const right = result !== null && i === r.answer;
      const k = pop((since - i * 0.05) / 0.4) * (hover === i && live() ? 1.08 : 1);
      c.save();
      c.translate(q.x + Math.sin(time / 700 + i) * drift + (bad ? Math.sin(time / 18) * 4 : 0), q.y + Math.sin(time / 450 + i * 0.8) * size * 0.02); // prettier-ignore
      c.scale(k, k);
      rr(c, -size * 0.44, -size * 0.44, size * 0.88, size * 0.88, size * 0.14, right ? 'rgba(34,197,94,.45)' : bad ? 'rgba(239,68,68,.45)' : hover === i && live() ? 'rgba(255,255,255,.24)' : 'rgba(255,255,255,.12)'); // prettier-ignore
      if (right || bad) {
        c.lineWidth = 4;
        c.strokeStyle = right ? '#4ade80' : '#f87171';
        c.stroke();
      }
      thing(c, x, size * 0.31, time + i * 200);
      text(c, String(i + 1), -size * 0.34, -size * 0.33, Math.max(11, size * 0.11), 'rgba(255,255,255,.85)'); // prettier-ignore
      c.restore();
    });
    const key = s.last ? s.last.join() : '';
    if (key !== told) {
      told = key;
      const q = s.last && places[s.rounds[s.last[0]]!.answer];
      if (q && idx === s.last![0]) b.burst(q.x, q.y, s.last![1] === r.answer ? '#4ade80' : '#f87171', 26); // prettier-ignore
    }
    if (time - hudAt < 80) return;
    hudAt = time;
    const cur = s.rounds[s.i];
    o.hud({
      prompt: r.prompt,
      type: cur?.type ?? null,
      level: Math.min(ccLevel(s.i), 3) + 1,
      round: Math.min(s.i + 1, s.rounds.length),
      rounds: s.rounds.length,
      lives: s.lives,
      score: s.pts,
      streak: s.streak,
      timer: cur && t >= s.at && !over ? clamp01(1 - (t - s.at) / cur.limit) : null,
      options: cur && t >= s.at ? cur.options : [],
    });
  });
  const under = (e: PointerEvent | MouseEvent) => {
    const a = b.at(e);
    const i = places.findIndex((q) => Math.abs(q.x - a.x) < q.r && Math.abs(q.y - a.y) < q.r);
    return i < 0 ? null : i;
  };
  b.canvas.addEventListener('pointermove', (e) => {
    hover = under(e);
    b.canvas.style.cursor = hover !== null && live() ? 'pointer' : 'default';
  });
  b.canvas.addEventListener('click', (e) => {
    const i = under(e);
    if (i !== null && live()) o.act({ pick: i });
  });
  return {
    set: (x) => (s = structuredClone(x as ColorClashState)),
    key(e) {
      const n = Number(e.key);
      if (!live() || !Number.isInteger(n) || n < 1 || n > s!.rounds[s!.i]!.options.length) return null; // prettier-ignore
      return { pick: n - 1 };
    },
    dispose: b.stop,
  };
}

// ---------------------------------------------------------------- Mind Matrix

/** Cubes seen from above and the side, back ones first. */
function cubes(c: Ctx, v: readonly Voxel[], u: number, color: (i: number) => string) {
  const at = (x: number, y: number, z: number) => [(x - z) * 0.866 * u, ((x + z) * 0.5 - y) * u] as const; // prettier-ignore
  const all = v.flatMap((q) => [at(q[0], q[1], q[2]), at(q[0] + 1, q[1] + 1, q[2] + 1), at(q[0] + 1, q[1], q[2]), at(q[0], q[1], q[2] + 1)]); // prettier-ignore
  const mid = (k: 0 | 1) => (Math.min(...all.map((a) => a[k])) + Math.max(...all.map((a) => a[k]))) / 2; // prettier-ignore
  const [ox, oy] = [mid(0), mid(1)];
  const face = (pts: (readonly [number, number])[], fill: string) => {
    c.beginPath();
    for (const [x, y] of pts) c.lineTo(x - ox, y - oy);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,.55)';
    c.lineWidth = Math.max(1, u * 0.05);
    c.lineJoin = 'round';
    c.stroke();
  };
  [...v.keys()]
    .sort((a, b) => v[a]![0] + v[a]![1] + v[a]![2] - (v[b]![0] + v[b]![1] + v[b]![2]))
    .forEach((i) => {
      const [x, y, z] = v[i]!;
      const hex = color(i);
      face([at(x, y + 1, z), at(x + 1, y + 1, z), at(x + 1, y + 1, z + 1), at(x, y + 1, z + 1)], shade(hex, 0.3)); // prettier-ignore
      face([at(x, y + 1, z + 1), at(x + 1, y + 1, z + 1), at(x + 1, y, z + 1), at(x, y, z + 1)], hex); // prettier-ignore
      face([at(x + 1, y + 1, z), at(x + 1, y + 1, z + 1), at(x + 1, y, z + 1), at(x + 1, y, z)], shade(hex, -0.35)); // prettier-ignore
    });
}
const HUES = ['#38bdf8', '#e879f9', '#facc15', '#4ade80', '#fb7185'];
/** A quarter turn round the upright axis. */
const quarter = (v: readonly Voxel[], k: number): Voxel[] =>
  v.map(
    ([x, y, z]) =>
      [
        [x, y, z],
        [z, y, -x],
        [-x, y, -z],
        [-z, y, x],
      ][k % 4] as Voxel,
  );
function mindMatrix(o: FlatOptions): FlatView {
  let s: MindMatrixState | null = null;
  let hudAt = 0;
  let hover: number | null = null;
  let turn = 0;
  let places: { x: number; y: number; w: number; h: number }[] = [];
  let told = '';
  const finish = finisher(o, 1200);
  const cur = () => (s && s.lives > 0 ? s.ch[s.i] : undefined);
  const live = () => !!cur() && !o.locked() && o.now() >= s!.at + cur()!.showMs;
  const b = board(o.host, (p) => {
    const { c, w, h, time } = p;
    night(p, ['#04122e', '#0a2a55', '#0f172a']);
    c.strokeStyle = 'rgba(56,189,248,.12)';
    c.lineWidth = 1;
    for (let x = (time / 60) % 44; x < w; x += 44) (c.beginPath(), c.moveTo(x, 0), c.lineTo(x, h), c.stroke()); // prettier-ignore
    for (let y = 0; y < h; y += 44) (c.beginPath(), c.moveTo(0, y), c.lineTo(w, y), c.stroke());
    if (!s) return;
    const t = o.now();
    mmAdvance(s, t);
    const over = s.lives <= 0 || s.i >= s.ch.length;
    finish(over);
    const idx = (t < s.at || over) && s.last ? s.last[0] : s.i;
    const q = s.ch[idx];
    if (!q) return;
    const mine = idx === s.i;
    const since = t - (mine ? s.at : s.at - MM_GAP);
    const watching = mine && since < q.showMs;
    const [top, foot] = [h * 0.27, h * 0.92];
    const scale = pop(since / 450);
    places = [];
    if (q.type === 'sequence' || q.type === 'pattern') {
      const u = Math.min((w * 0.9) / q.n, (foot - top) / q.n);
      const [x0, y0] = [w / 2 - (u * q.n) / 2, top + (foot - top - u * q.n) / 2];
      rr(c, x0 - 8, y0 - 8, u * q.n + 16, u * q.n + 16, 18, 'rgba(2,6,23,.75)');
      c.strokeStyle = '#22d3ee';
      c.lineWidth = 2;
      c.stroke();
      const lit = new Set<number>();
      if (watching) {
        if (q.type === 'pattern') {
          if (since > 250) q.cells.forEach((x) => lit.add(x));
        } else {
          const step = (q.showMs - 400) / q.cells.length;
          const k = Math.floor(since / step);
          if (q.cells[k] !== undefined && since - k * step < step * 0.75) lit.add(q.cells[k]);
        }
      }
      const wrong = s.last && s.last[0] === idx && s.last[1] === 0 ? s.last[2] : -1;
      for (let i = 0; i < q.n * q.n; i++) {
        const [x, y] = [x0 + (i % q.n) * u, y0 + Math.floor(i / q.n) * u];
        places.push({ x, y, w: u, h: u });
        const on = lit.has(i);
        const tapped = mine && s.taps.includes(i);
        const fill = on ? '#22d3ee' : i === wrong ? '#ef4444' : tapped ? '#4ade80' : !mine && q.cells.includes(i) ? '#0e7490' : hover === i && live() ? '#4f46e5' : '#1e3a8a'; // prettier-ignore
        c.save();
        c.translate(x + u / 2, y + u / 2);
        const k = scale * (on || tapped ? 1.05 : 1);
        c.scale(k, k);
        rr(c, -u * 0.43, -u * 0.36, u * 0.86, u * 0.86, u * 0.16, shade(fill, -0.5));
        if (on) ((c.shadowColor = fill), (c.shadowBlur = u * 0.5));
        rr(c, -u * 0.43, -u * (on || tapped ? 0.5 : 0.44), u * 0.86, u * 0.86, u * 0.16, fill);
        c.shadowBlur = 0;
        rr(c, -u * 0.34, -u * 0.36, u * 0.68, u * 0.14, u * 0.07, 'rgba(255,255,255,.2)');
        c.restore();
      }
    } else if (q.type === 'rotate') {
      const big = Math.min((foot - top) * 0.13, w * 0.07);
      const cy = top + (foot - top) * 0.27;
      c.save();
      c.translate(w / 2, cy);
      c.scale(scale, scale);
      cubes(c, quarter(q.shape, turn), big, () => HUES[0]!);
      c.restore();
      text(c, 'MODEL  ·  tap to turn it', w / 2, top + 4, 13, '#bae6fd');
      const n = q.options.length;
      const u = Math.min((w * 0.96) / n, (foot - top) * 0.46);
      const last = s.last && s.last[0] === idx ? s.last : null;
      q.options.forEach((v, i) => {
        const x = w / 2 + (i - n / 2) * u;
        const y = foot - u;
        places.push({ x, y, w: u, h: u });
        const good = !mine && last && i === q.answer;
        rr(c, x + 5, y + 5, u - 10, u - 10, 16, good ? 'rgba(34,197,94,.45)' : hover === i && live() ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.1)'); // prettier-ignore
        const long = Math.max(3, ...v.map((a) => Math.max(...a) - 0)) + 1;
        c.save();
        c.translate(x + u / 2, y + u / 2);
        c.scale(scale, scale);
        cubes(c, v, (u * 0.5) / long, () => HUES[1 + (i % 4)]!);
        c.restore();
        text(c, String(i + 1), x + 20, y + 22, 15, '#fff');
      });
    } else {
      const stack: Voxel[] = [];
      const hue: number[] = [];
      q.heights.forEach((n, i) => {
        for (let k = 0; k < n; k++) (stack.push([i % q.g, k, Math.floor(i / q.g)]), hue.push(i + k)); // prettier-ignore
      });
      const tall = Math.max(...q.heights, 1);
      const u = Math.min((w * 0.8) / (q.g * 1.74), (foot - top) / (q.g + tall + 0.4));
      c.save();
      c.translate(w / 2, (top + foot) / 2);
      c.scale(scale, scale);
      cubes(c, turned(stack, turn, q.g), u, (i) => HUES[hue[i]! % 5]!);
      c.restore();
      text(c, 'Tap the stack to look from another side', w / 2, foot + 2, 13, '#bae6fd');
    }
    const key = s.last ? s.last.join() : '';
    if (key !== told) {
      told = key;
      if (key && !mine) b.burst(w / 2, (top + foot) / 2, s.last![1] === 1 ? '#4ade80' : '#f87171', 40, 380); // prettier-ignore
    }
    if (time - hudAt < 80) return;
    hudAt = time;
    const now = s.ch[s.i];
    o.hud({
      prompt: now?.prompt ?? '',
      type: now?.type ?? null,
      level: Math.min(mmLevel(s.i), MM_LEVELS - 1) + 1,
      levels: MM_LEVELS,
      index: Math.min(s.i + 1, s.ch.length),
      total: s.ch.length,
      lives: s.lives,
      score: s.pts,
      watching: !!now && watching && !over,
      timer: now && t >= s.at + now.showMs && !over ? clamp01(1 - (t - s.at - now.showMs) / now.limit) : null, // prettier-ignore
      watchLeft: now && watching ? clamp01(1 - since / Math.max(1, now.showMs)) : null,
      tapped: s.taps.length,
      need: now && (now.type === 'sequence' || now.type === 'pattern') ? now.cells.length : 0,
      numbers: now?.type === 'count' && t >= s.at ? now.numbers : [],
      choices: now?.type === 'rotate' && t >= s.at ? now.options.length : 0,
    });
  });
  const under = (e: PointerEvent | MouseEvent) => {
    const a = b.at(e);
    const i = places.findIndex((q) => a.x >= q.x && a.x < q.x + q.w && a.y >= q.y && a.y < q.y + q.h); // prettier-ignore
    return i < 0 ? null : i;
  };
  b.canvas.addEventListener('pointermove', (e) => {
    hover = under(e);
    b.canvas.style.cursor = live() && hover !== null ? 'pointer' : 'default';
  });
  b.canvas.addEventListener('click', (e) => {
    const c = cur();
    const i = under(e);
    if (i === null) {
      if (c?.type === 'rotate' || c?.type === 'count') turn++;
    } else if (live()) o.act(c!.type === 'rotate' ? { pick: i } : { tile: i });
  });
  return {
    set: (x) => (s = structuredClone(x as MindMatrixState)),
    key(e) {
      const c = cur();
      const n = Number(e.key);
      if (!live() || !Number.isInteger(n) || n < 1) return null;
      const max = c!.type === 'rotate' ? c!.options.length : c!.type === 'count' ? c!.numbers.length : 0; // prettier-ignore
      return n <= max ? { pick: n - 1 } : null;
    },
    dispose: b.stop,
  };
}
/** The stack from another side, still on its own square. */
const turned = (v: readonly Voxel[], k: number, g: number): Voxel[] =>
  v.map(([x, y, z]) => {
    const [a, b] = [g - 1 - x, g - 1 - z];
    return [[x, y, z], [z, y, a], [a, y, b], [b, y, x]][k % 4] as Voxel;
  }); // prettier-ignore

const FLAT: Record<WebglGameId, (o: FlatOptions) => FlatView> = {
  neonrush: neonRush,
  colorclash: colorClash,
  mindmatrix: mindMatrix,
};
export const mountFlat = (game: WebglGameId, o: FlatOptions): FlatView => FLAT[game](o);
