/** The sports games' worlds (docs/games-sports.md). */
import {
  BAG,
  CUES,
  HOOP,
  LANE,
  PIN_SPOTS,
  RALLY,
  bagBoard,
  bagThrow,
  bowlBumpers,
  cueLeft,
  golfCourse,
  golfMover,
  hoopThrow,
  hoopX,
  type BagState,
  type BowlState,
  type CueState,
  type GolfState,
  type HoopState,
  type RallyState,
} from '@sampledge/contracts';
import type { Aim } from '../aim.js';
import { disc, lerp, oval, rr, text, type Ctx } from '../kit.js';
import type { Project, Sprite, Thing, World } from '../world.js';
import { explorer, explorerParts, PICKUPS } from './action.js';
import { BALLS, SHIRTS, SKINS } from './sports-look.js';

const ROOM = { sky: ['#1e1b4b', '#312e81', '#4c1d95'], sun: '#fff4dc', ground: '#6d5a8a', power: 2.3, fill: 1.7, from: [5, 16, 5] as const }; // prettier-ignore
/** Dots along a line, every `gap` metres. */
const dots = (m: string, x: number, z: number, dx: number, dz: number, far: number, gap: number, y: number, only?: '2d' | '3d'): Thing[] =>
  Array.from({ length: Math.max(0, Math.floor(far / gap)) }, (_, i) => ({ m, x: x + dx * (i + 1) * gap, y, z: z + dz * (i + 1) * gap, only })); // prettier-ignore
/** How far the cue has been drawn back, or its stroke. */
const pullBack = (a: Aim) => 0.4 + a.power * 1.5;

// ---------------------------------------------------------------- Pocket Pool, Carrom Club

/** Where the shot meets its first piece, and where that piece would go. */
function guide(s: CueState, x: number, z: number, a: Aim) {
  const t = CUES[s.game];
  const [dx, dz] = [Math.cos(a.turn), Math.sin(a.turn)];
  let far = Infinity;
  let hit: CueState['balls'][number] | null = null;
  for (const o of s.balls) {
    if (!o.on || o.k === 0) continue;
    const along = (o.x - x) * dx + (o.y - z) * dz;
    const off = Math.abs((o.x - x) * dz - (o.y - z) * dx);
    const r = t.r + t.cue;
    if (along <= 0 || off >= r) continue;
    const d = along - Math.sqrt(r * r - off * off);
    if (d < far) [far, hit] = [d, o];
  }
  const wall = Math.min(
    dx ? ((dx > 0 ? t.w - t.cue : t.cue - t.w) - x) / dx : Infinity,
    dz ? ((dz > 0 ? t.h - t.cue : t.cue - t.h) - z) / dz : Infinity,
  );
  if (wall < far) [far, hit] = [wall, null];
  return { dx, dz, far, hit, gx: x + dx * far, gz: z + dz * far };
}
const cueWorld = (g: 'pool' | 'carrom'): World<CueState> => {
  const t = CUES[g];
  const flatR = t.r;
  const pieces: Record<string, Sprite> = {};
  for (let n = 0; n < 16; n++)
    pieces[`ball-${n}`] = (c, u) => {
      const r = 0.25 * u;
      oval(c, 0.05 * u, 0.07 * u, r, r, 'rgba(0,0,0,.3)');
      disc(c, 0, 0, r, n > 8 || !n ? '#fbfdff' : BALLS[n]!);
      if (n > 8) {
        c.save();
        c.beginPath();
        c.arc(0, 0, r, 0, 7);
        c.clip();
        c.fillStyle = BALLS[n]!;
        c.fillRect(-r, -r * 0.52, r * 2, r * 1.04);
        c.restore();
      }
      if (n) {
        disc(c, 0, 0, r * 0.46, '#fbfdff');
        text(c, String(n), 0, 0.5, r * 0.62, '#111827');
      }
      disc(c, -r * 0.35, -r * 0.4, r * 0.2, 'rgba(255,255,255,.7)');
    };
  const chip =
    (fill: string, ring: string, r: number): Sprite =>
    (c, u) => {
      oval(c, 0.05 * u, 0.07 * u, r * u, r * u, 'rgba(0,0,0,.28)');
      disc(c, 0, 0, r * u, fill);
      c.lineWidth = Math.max(1.5, 0.04 * u);
      c.strokeStyle = ring;
      c.beginPath();
      c.arc(0, 0, r * u * 0.66, 0, 7);
      c.stroke();
      disc(c, 0, 0, r * u * 0.22, ring);
    };
  return {
    back: () => ROOM,
    things({ s, p, k, aim, time }) {
      const out: Thing[] = [{ m: `${g}-table`, x: 0, y: 0, z: 0 }];
      const name = (n: number) => g === 'pool' ? `ball-${n}` : n === 0 ? 'striker' : n === 8 ? 'queen' : n < 8 ? 'piece-you' : 'piece-them'; // prettier-ignore
      const up = g === 'pool' ? t.r : 0;
      const mine = s.phase === 'aim' && s.turn === 0 && aim;
      for (const [i, b] of s.balls.entries()) {
        if (!b.on) continue;
        const was = p.balls[i]!;
        let [x, z] = was.on ? [lerp(was.x, b.x, k), lerp(was.y, b.y, k)] : [b.x, b.y];
        if (!b.k && mine && g === 'carrom') x = aim.at * CUES.carrom.reach;
        out.push({ m: name(b.k), x, y: up, z, rx: g === 'pool' ? z / t.r : 0, rz: g === 'pool' ? -x / t.r : 0 }); // prettier-ignore
        // Yours glow softly while you aim.
        const target = cueLeft(s, 0) || g === 'carrom' ? b.k > 0 && b.k < 8 : b.k === 8;
        if (mine && target && Math.sin(time / 260) > 0.2) out.push({ m: 'glow', x, y: 0, z });
      }
      if (!mine) return out;
      const [x, z] = [g === 'carrom' ? aim.at * CUES.carrom.reach : s.balls[0]!.x, s.balls[0]!.y];
      const q = guide(s, x, z, aim);
      const short = ['expert', 'impossible'].includes(s.difficulty) ? 2.4 : 99;
      out.push(...dots('dot', x, z, q.dx, q.dz, Math.min(q.far, short), 0.42, up || 0.1));
      if (q.far < short) out.push({ m: 'ghost', x: q.gx, y: 0, z: q.gz, s: t.cue / 0.25 });
      if (q.hit && q.far < short && ['beginner', 'easy', 'medium'].includes(s.difficulty)) {
        const [ex, ez] = [q.hit.x - q.gx, q.hit.y - q.gz];
        const n = Math.hypot(ex, ez) || 1;
        out.push(...dots('dot-own', q.hit.x, q.hit.y, ex / n, ez / n, s.difficulty === 'medium' ? 1.4 : 3.2, 0.4, up || 0.1)); // prettier-ignore
      }
      if (g === 'pool') out.push({ m: 'cue', x: x - q.dx * pullBack(aim), y: 0.42, z: z - q.dz * pullBack(aim), ry: Math.atan2(-q.dx, -q.dz), rx: -0.07, rz: 0 }); // prettier-ignore
      return out;
    },
    camera: () => g === 'pool'
      ? { x: 0, y: 18, z: 12, tx: 0, ty: 0, tz: 0.2, fov: 42 }
      : { x: 0, y: 14.4, z: 8.8, tx: 0, ty: 0, tz: 0.1, fov: 46 }, // prettier-ignore
    flat: { kind: 'top', scale: g === 'pool' ? 29 : 33, lift: 0, drop: 44, given: true },
    sprites: {
      ...pieces,
      'piece-you': chip('#f5e9d0', '#b08d4f', flatR),
      'piece-them': chip('#262626', '#8a8a8a', flatR),
      queen: chip('#dc2626', '#fecaca', flatR),
      striker: chip('#2563eb', '#dbeafe', 0.33),
      dot: (c, u) => disc(c, 0, 0, 0.055 * u, 'rgba(255,255,255,.9)'),
      'dot-own': (c, u) => disc(c, 0, 0, 0.06 * u, '#fde047'),
      ghost: ringOf('#ffffff', 0.25),
      glow: ringOf('rgba(253,224,71,.8)', 0.33),
      cue(c, u, w) {
        c.rotate(-(w.ry ?? 0));
        rr(c, -0.06 * u, 0.36 * u, 0.12 * u, 7 * u, 0.05 * u, '#e7c08a');
        rr(c, -0.09 * u, 5.4 * u, 0.18 * u, 2.4 * u, 0.06 * u, '#3f1d0b');
        rr(c, -0.06 * u, 0.3 * u, 0.12 * u, 0.12 * u, 1, '#38bdf8');
      },
      'pool-table'(c, u) {
        rr(c, -12.1 * u, -6.6 * u, 24.2 * u, 13.2 * u, 16, '#6b3a1a');
        rr(c, -11.3 * u, -5.8 * u, 22.6 * u, 11.6 * u, 8, '#0a5c3d');
        rr(c, -11 * u, -5.5 * u, 22 * u, 11 * u, 2, '#12895d');
        for (const y of [-1, 1]) for (const [x, h] of [[-11.05, 5.55], [0, 5.72], [11.05, 5.55]] as const) disc(c, x * u, y * h * u, 0.54 * u, '#0a0a0a'); // prettier-ignore
      },
      'carrom-table'(c, u) {
        rr(c, -6.4 * u, -6.4 * u, 12.8 * u, 12.8 * u, 14, '#4a2511');
        rr(c, -5.5 * u, -5.5 * u, 11 * u, 11 * u, 2, '#e8c48a');
        c.strokeStyle = '#7c2d12';
        c.lineWidth = 1.5;
        for (const q of [-1, 1])
          for (const z of [3.45, 4.05]) {
            c.beginPath();
            c.moveTo(-3.5 * u, q * z * u);
            c.lineTo(3.5 * u, q * z * u);
            c.moveTo(q * z * u, -3.5 * u);
            c.lineTo(q * z * u, 3.5 * u);
            c.stroke();
          }
        for (const r of [1.4, 0.46]) {
          c.beginPath();
          c.arc(0, 0, r * u, 0, 7);
          c.stroke();
        }
        for (const x of [-1, 1])
          for (const y of [-1, 1]) {
            disc(c, x * 5.2 * u, y * 5.2 * u, 0.46 * u, '#1c1917');
            disc(c, x * 3.5 * u, y * 3.75 * u, 0.27 * u, '#b91c1c');
            disc(c, x * 3.75 * u, y * 3.5 * u, 0.27 * u, '#b91c1c');
          }
      },
    },
    bursts(e, s) {
      if (e.k === 'place') return { x: e.x / 100, y: 0.4, z: 0, color: '#fde047', n: 0 };
      if (e.k === 'clean') return { x: 0, y: 1, z: 0, color: '#fde047', n: 26 };
      return e.k === 'stage' && s.over ? { x: 0, y: 1, z: 0, color: '#fde047', n: 90, speed: 10 } : null; // prettier-ignore
    },
  };
};
function ringOf(color: string, r: number): Sprite {
  return (c: Ctx, u) => {
    c.lineWidth = Math.max(1.5, 0.05 * u);
    c.strokeStyle = color;
    c.beginPath();
    c.arc(0, 0, r * u, 0, 7);
    c.stroke();
  };
}
export const poolWorld = cueWorld('pool');
export const carromWorld = cueWorld('carrom');

// ---------------------------------------------------------------- Mini Golf

/** A box lying over x, y, w, h (one corner and size) with this height. */
const slab = (m: string, [x, y, w, h]: readonly number[], tall: number, up = 0): Thing => ({ m, x: x! + w! / 2, y: up, z: y! + h! / 2, s: h!, wide: w! / h!, tall: tall / h! }); // prettier-ignore
export const golfWorld: World<GolfState> = {
  back: () => ({ sky: ['#38bdf8', '#a5e3fb', '#e7f9ee'], sun: '#fff5d8', ground: '#86c98a', power: 2.7, fill: 1.6, from: [-7, 16, 6] }), // prettier-ignore
  things({ s, p, k, aim, tick }) {
    const h = golfCourse(s.seed, s.difficulty)[s.hole]!;
    const out: Thing[] = [slab('lawn', [-34, -24, 68, 44], 0.1, -0.12)];
    const xs = h.walls.flatMap((w) => [w[0], w[2]]);
    const ys = h.walls.flatMap((w) => [w[1], w[3]]);
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    out.push(slab('green', [x0, y0, Math.max(...xs) - x0, Math.max(...ys) - y0], 0.08, -0.05));
    for (const q of h.slope ?? []) {
      out.push(slab('slope', q, 0.02, 0));
      const turn = -Math.atan2(q[5], q[4]);
      for (let i = 0; i < 12; i++) out.push({ m: 'arrow', x: q[0] + ((i % 4) + 0.5) * (q[2] / 4), y: 0.02, z: q[1] + (Math.floor(i / 4) + 0.5) * (q[3] / 3), ry: turn }); // prettier-ignore
    }
    for (const q of h.sand ?? []) out.push(slab('sand', q, 0.02, 0.002));
    for (const q of h.water ?? []) out.push(slab('water', q, 0.02, 0.002));
    for (const [a, b, c, d] of h.walls) {
      const n = Math.hypot(c - a, d - b);
      out.push({ m: 'fence', x: (a + c) / 2, y: 0.18, z: (b + d) / 2, ry: -Math.atan2(d - b, c - a), s: 0.22, wide: (n + 0.2) / 0.22, tall: 2 }); // prettier-ignore
    }
    for (const m of h.movers ?? []) {
      const [x, y] = golfMover(m, tick);
      out.push({ m: 'block', x, y: 0.35, z: y, s: m[3] * 2, wide: m[2] / m[3], tall: 0.7 / (m[3] * 2) }); // prettier-ignore
    }
    for (let i = 0; i < 12; i++) out.push({ m: 'pine', x: -16.5 + i * 3 + Math.sin(i * 5) * 0.8, y: 0, z: -9.4 - Math.abs(Math.sin(i * 3)) * 3, s: 0.9 + Math.abs(Math.sin(i * 7)) * 0.7 }); // prettier-ignore
    out.push({ m: 'hole', x: h.cup[0], y: 0, z: h.cup[1] });
    const same = p.hole === s.hole && p.phase !== 'in';
    const [x, z] = same ? [lerp(p.ball.x, s.ball.x, k), lerp(p.ball.y, s.ball.y, k)] : [s.ball.x, s.ball.y]; // prettier-ignore
    // The flag steps aside when the ball is close.
    if (Math.hypot(x - h.cup[0], z - h.cup[1]) > 1.6) out.push({ m: 'flag', x: h.cup[0], y: 0, z: h.cup[1] }); // prettier-ignore
    if (s.phase !== 'in') out.push({ m: 'golfball', x, y: 0.21, z, rx: z * 5, rz: -x * 5 });
    if (aim && s.phase === 'aim') out.push(...dots('dot', x, z, Math.cos(aim.turn), Math.sin(aim.turn), 0.8 + aim.power * 6, 0.42, 0.2)); // prettier-ignore
    return out;
  },
  camera: () => ({ x: 0, y: 18, z: 12.4, tx: 0, ty: 0, tz: 0, fov: 42 }),
  flat: { kind: 'top', scale: 31, lift: 0, drop: 38, given: true },
  sprites: {
    ...Object.fromEntries(
      (
        [
          ['lawn', '#2f9e58'],
          ['green', '#4cc27a'],
          ['sand', '#f1d79a'],
          ['water', '#38bdf8'],
          ['slope', '#3aa86a'],
          ['fence', '#b7791f'],
          ['block', '#ef4444'],
        ] as const
      ).map(([m, fill]) => [
        m,
        ((c, u, t) => {
          // Turned first, then stretched (`tall` is only for the third dimension).
          c.scale(1 / (t.wide ?? 1), 1 / (t.tall ?? 1));
          c.rotate(-(t.ry ?? 0));
          c.scale(t.wide ?? 1, 1);
          rr(c, -u / 2, -u / 2, u, u, 0, fill);
        }) as Sprite,
      ]),
    ),
    arrow(c, u, t) {
      c.rotate(-(t.ry ?? 0));
      text(c, '›', 0, 0, 1 * u, '#d9f99d');
    },
    hole(c, u) {
      disc(c, 0, 0, 0.48 * u, '#f8fafc');
      disc(c, 0, 0, 0.42 * u, '#0b1210');
    },
    flag(c, u) {
      rr(c, -0.04 * u, -1.9 * u, 0.08 * u, 1.9 * u, 0, '#f8fafc');
      rr(c, 0.04 * u, -1.9 * u, 0.8 * u, 0.5 * u, 2, '#ef4444');
    },
    golfball(c, u) {
      oval(c, 0.04 * u, 0.07 * u, 0.21 * u, 0.21 * u, 'rgba(0,0,0,.3)');
      disc(c, 0, 0, 0.21 * u, '#fff');
    },
    pine(c, u) {
      disc(c, 0, 0, 0.8 * u, '#1f6b45');
      disc(c, 0, -0.1 * u, 0.5 * u, '#2f8757');
    },
    dot: (c, u) => disc(c, 0, 0, 0.07 * u, '#fff'),
  },
  bursts(e, s) {
    const at = { x: s.ball.x, y: 0.5, z: s.ball.y };
    if (e.k === 'home' || e.k === 'clean') return { ...at, color: '#fde047', n: e.k === 'clean' ? 80 : 36, speed: 7 }; // prettier-ignore
    if (e.k === 'slip') return { ...at, color: '#bae6fd', n: 30, speed: 5 };
    return e.k === 'stage' ? { ...at, color: '#fde047', n: 90, speed: 10 } : null;
  },
};

// ---------------------------------------------------------------- Tenpin Bowling

export const bowlWorld: World<BowlState> = {
  back: () => ({ sky: ['#1e1b4b', '#3b1d63', '#581c87'], sun: '#ffe9d0', ground: '#7c5a8a', power: 2.1, fill: 1.8, from: [4, 14, 8] }), // prettier-ignore
  things({ s, p, k, aim }) {
    const out: Thing[] = [{ m: 'lane', x: 0, y: 0, z: 0 }];
    if (bowlBumpers(s.difficulty)) out.push({ m: 'bumper', x: -1.32, y: 0, z: 0 }, { m: 'bumper', x: 1.32, y: 0, z: 0 }); // prettier-ignore
    const same = p.phase === s.phase && s.phase === 'roll';
    for (const [i, d] of s.list.entries()) {
      if (!d.on) continue;
      const was = p.list[i]!;
      const [x, z] = same ? [lerp(was.x, d.x, k), lerp(was.y, d.y, k)] : [d.x, d.y];
      if (d.k) {
        if (s.phase === 'clear' && s.down.includes(d.k)) continue;
        const spot = PIN_SPOTS[d.k - 1]!;
        const [mx, mz] = [x - spot[0], z - spot[1]];
        const tip = s.down.includes(d.k) ? Math.min(1.5, Math.hypot(mx, mz) * 5) : 0;
        const n = Math.hypot(mx, mz) || 1;
        out.push({ m: 'pin', x, y: tip ? 0.05 : 0, z, rx: (mz / n) * tip, rz: (-mx / n) * tip });
      } else if (s.phase !== 'clear') {
        const at = s.phase === 'aim' ? (aim?.at ?? 0) * LANE.reach : x;
        out.push({ m: 'bowl', x: at, y: LANE.r, z: s.phase === 'aim' ? 0 : z, rx: z * 5 });
        if (s.phase === 'aim' && aim) {
          for (let q = 1; q < 16; q++) {
            // The line bends with the spin you give it (the lane's own pull is yours to judge).
            const run = q * 0.62;
            const v = LANE.max * (0.5 + aim.power * 0.5);
            const sec = run / v;
            out.push({ m: 'dot', x: at + aim.turn * 0.2 * run + 0.75 * aim.spin * sec * sec, y: 0.05, z: -0.4 - run }); // prettier-ignore
          }
        }
      }
    }
    return out;
  },
  camera: ({ s, p, k }) => {
    const roll = s.phase !== 'aim';
    const b = s.list[0]!;
    const y = roll && b.on && p.list[0]!.on ? lerp(p.list[0]!.y, b.y, k) : roll ? -14 : 0;
    const z = Math.max(-11.5, Math.min(0, y));
    return { x: 0, y: 1.75, z: z + 3.6, tx: 0, ty: 0.25, tz: z - 8, fov: 42 };
  },
  camera2(f) {
    return { ...this.camera(f), y: 1.45 };
  },
  flat: { kind: 'chase', horizon: 0.26, zoom: 1 },
  under(c, f, to) {
    const quad = (x0: number, x1: number, z0: number, z1: number, fill: string) => {
      const pts = [to(x0, 0, z0), to(x1, 0, z0), to(x1, 0, z1), to(x0, 0, z1)];
      if (pts.some((q) => !q)) return;
      c.fillStyle = fill;
      c.beginPath();
      pts.forEach((q, i) => (i ? c.lineTo(q!.x, q!.y) : c.moveTo(q!.x, q!.y)));
      c.fill();
    };
    const front = Math.min(3, f.s.phase === 'aim' ? 2.2 : this.camera(f).z - 1.3);
    quad(-7, 7, -21, front, '#1e1b4b');
    quad(-1.6, 1.6, -21, front, '#3f3f46');
    for (let i = 0; i < 10; i++) quad(-1.05 + i * 0.21, -1.05 + (i + 1) * 0.21, -21, front, i % 2 ? '#e0a96b' : '#d79c5b'); // prettier-ignore
    const a = to(-4, 2.6, -21);
    const b = to(4, 0, -21);
    if (a && b) rr(c, a.x, a.y, b.x - a.x, b.y - a.y, 4, '#111827');
  },
  sprites: {
    pin(c, u, t) {
      // A falling pin leans over, then lies flat.
      const tip = Math.min(1.45, Math.hypot(t.rx ?? 0, t.rz ?? 0));
      if (!t.rz) c.rotate(tip);
      oval(c, 0, -0.17 * u, 0.12 * u, 0.18 * u, '#fdfdfd');
      rr(c, -0.055 * u, -0.46 * u, 0.11 * u, 0.24 * u, 2, '#fdfdfd');
      rr(c, -0.06 * u, -0.41 * u, 0.12 * u, 0.045 * u, 0, '#dc2626');
      oval(c, 0, -0.5 * u, 0.075 * u, 0.09 * u, '#fdfdfd');
    },
    bowl(c, u, t) {
      disc(c, 0, 0, 0.2 * u, '#7c3aed');
      const q = Math.sin(t.rx ?? 0) * 0.1;
      for (const x of [-0.05, 0.05]) disc(c, x * u, (q - 0.04) * u, 0.025 * u, '#0f172a');
      disc(c, -0.07 * u, -0.09 * u, 0.04 * u, 'rgba(255,255,255,.5)');
    },
    dot: (c, u) => disc(c, 0, 0, 0.035 * u, '#fff'),
  },
  bursts(e) {
    const at = { x: 0, y: 0.6, z: -18 };
    if (e.k === 'clean') return { ...at, color: '#fde047', n: 90, speed: 8 };
    if (e.k === 'home') return { ...at, color: '#4ade80', n: 50, speed: 6 };
    if (e.k === 'knock' && e.x > 60)
      return { ...at, color: '#ffffff', n: 8, speed: 3, shake: 0.12 };
    return e.k === 'stage' ? { ...at, color: '#fde047', n: 100, speed: 9 } : null;
  },
};

// ---------------------------------------------------------------- Hoop Hero

const flight = (n: number, at: (t: number) => [number, number, number], m = 'dot'): Thing[] =>
  Array.from({ length: n }, (_, i) => {
    const [x, y, z] = at((i + 1) * 0.07);
    return { m, x, y, z, s: 1.1 };
  });
/** How much of the path is shown: all of it, half, or just the start. */
const shown = (d: string) => (d === 'beginner' ? 14 : d === 'easy' ? 10 : d === 'medium' ? 7 : 4);
export const hoopWorld: World<HoopState> = {
  back: () => ({ ...ROOM, sky: ['#0f172a', '#1e293b', '#334155'], from: [4, 13, 6] }),
  things({ s, p, k, aim, time }) {
    const out: Thing[] = [{ m: 'court', x: 0, y: 0, z: 0 }, { m: 'hoop', x: hoopX(s), y: 0, z: -HOOP.z }]; // prettier-ignore
    const z = -(HOOP.z - s.dist);
    if (s.ball) {
      const [a, b] = [p.ball ?? s.ball, s.ball];
      const t = time / 160;
      out.push({ m: 'basketball', x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: -lerp(a.z, b.z, k), rx: t });
      out.push({ m: 'shade', x: b.x, y: 0.02, z: -b.z, only: '2d' });
    } else {
      out.push({ m: 'basketball', x: s.x, y: 1.9 - (aim?.pulled ? aim.power * 0.25 : 0), z, rx: 0.4 });
      if (aim) {
        const v = hoopThrow(aim.turn, aim.power);
        out.push(...flight(shown(s.difficulty), (t) => [s.x + v.vx * t, 1.9 + v.vy * t - (HOOP.g * t * t) / 2, z - v.vz * t])); // prettier-ignore
      }
    }
    return out;
  }, // prettier-ignore
  camera: ({ s }) => ({ x: s.x * 0.85, y: 2.75, z: -(HOOP.z - s.dist) + 3.1, tx: s.x * 0.35, ty: 2.55, tz: -HOOP.z, fov: 50 }), // prettier-ignore
  flat: { kind: 'chase', horizon: 0.5, zoom: 0.95 },
  under(c, _f, to) {
    const a = to(0, 0, -HOOP.z - 4.8);
    if (!a) return;
    c.fillStyle = '#334155';
    c.fillRect(0, a.y - 5.2 * a.u, 800, 5.2 * a.u);
    for (let i = 0; i < 60; i++) {
      // The crowd: shirts of every colour.
      const [x, y] = [((i % 20) * 42 + 14 + Math.floor(i / 20) * 18) % 830, a.y - (3.4 - Math.floor(i / 20) * 1.1) * a.u]; // prettier-ignore
      rr(c, x - 0.3 * a.u, y, 0.6 * a.u, 0.75 * a.u, 0.16 * a.u, SHIRTS[(i * 7) % 5]!);
      disc(c, x, y - 0.12 * a.u, 0.2 * a.u, SKINS[(i * 5) % 4]!);
    }
    c.fillStyle = '#d99a5b';
    c.fillRect(0, a.y, 800, 500);
    const [p, q] = [to(-2.1, 0, -8.2), to(2.1, 0, -8.2)];
    const [r, t] = [to(-2.1, 0, -3.4), to(2.1, 0, -3.4)];
    if (p && q && r && t) {
      c.fillStyle = '#1d4ed8';
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(q.x, q.y);
      c.lineTo(t.x, t.y);
      c.lineTo(r.x, r.y);
      c.fill();
    }
  },
  sprites: {
    dot: (c, u) => disc(c, 0, 0, 0.05 * u, 'rgba(255,255,255,.9)'),
    shade: (c, u) => oval(c, 0, 0, 0.22 * u, 0.06 * u, 'rgba(0,0,0,.35)'),
    basketball(c, u, t) {
      disc(c, 0, 0, 0.24 * u, '#ea7a2a');
      c.strokeStyle = '#3f1d0b';
      c.lineWidth = Math.max(1, 0.018 * u);
      c.beginPath();
      c.arc(0, 0, 0.24 * u, 0, 7);
      c.moveTo(-0.24 * u, 0);
      c.quadraticCurveTo(0, Math.sin(t.rx ?? 0) * 0.2 * u, 0.24 * u, 0);
      c.moveTo(0, -0.24 * u);
      c.lineTo(0, 0.24 * u);
      c.stroke();
    },
    hoop(c, u) {
      rr(c, -0.1 * u, -3 * u, 0.2 * u, 3 * u, 0, '#475569');
      rr(c, -u, -4.2 * u, 2 * u, 1.3 * u, 4, '#f8fafc');
      c.lineWidth = Math.max(2, 0.05 * u);
      c.strokeStyle = '#ef4444';
      c.strokeRect(-0.36 * u, -3.68 * u, 0.72 * u, 0.5 * u);
      c.strokeStyle = 'rgba(241,245,249,.9)';
      c.lineWidth = 1.5;
      for (let i = -3; i <= 3; i++) {
        c.beginPath();
        c.moveTo(i * 0.13 * u, -3.03 * u);
        c.lineTo(i * 0.08 * u, -2.58 * u);
        c.stroke();
      }
      c.lineWidth = Math.max(3, 0.07 * u);
      c.strokeStyle = '#f97316';
      c.beginPath();
      c.ellipse(0, -3.05 * u, 0.42 * u, 0.1 * u, 0, 0, 7);
      c.stroke();
    },
  },
  bursts(e, s) {
    const at = { x: hoopX(s), y: 2.8, z: -HOOP.z };
    if (e.k === 'clean') return { ...at, color: '#fde047', n: 50, speed: 5 };
    if (e.k === 'coin') return { ...at, color: '#fdba74', n: 26, speed: 4 };
    return e.k === 'stage' ? { ...at, color: '#fde047', n: 90, speed: 9 } : null;
  },
};

// ---------------------------------------------------------------- Bean Bag Bullseye

export const bagWorld: World<BagState> = {
  back: () => ({ sky: ['#38bdf8', '#a5e3fb', '#fef3c7'], sun: '#fff5d8', ground: '#86c98a', power: 2.6, fill: 1.6, from: [-6, 14, 7] }), // prettier-ignore
  things(f) {
    const { s, p, k, aim, time } = f;
    const t = bagBoard(s);
    const out: Thing[] = [{ m: 'meadow', x: 0, y: 0, z: 0 }, { m: 'target', x: t.x, y: BAG.y, z: -t.z }]; // prettier-ignore
    for (let i = 0; i < 9; i++) out.push({ m: 'pine', x: -14 + i * 3.6, y: 0, z: -17 - (i % 3) * 2, s: 1.3 }); // prettier-ignore
    const blow = t.wind / 5;
    out.push({ m: 'windsock', x: -2.6, y: 0, z: -4.4, ry: t.wind < 0 ? Math.PI : 0, rz: Math.sin(time / 200) * 0.04, wide: 0.5 + Math.abs(blow) * 0.6 }); // prettier-ignore
    const here = s.marks.slice(-3);
    for (const m of here) if (m.points) out.push({ m: 'bag', x: t.x + m.x, y: BAG.y + m.y, z: -t.z + 0.06, rx: 1.4, s: 0.9 }); // prettier-ignore
    if (s.bag) {
      const a = p.bag ?? s.bag;
      out.push({ m: 'bag', x: lerp(a.x, s.bag.x, k), y: lerp(a.y, s.bag.y, k), z: -lerp(a.z, s.bag.z, k), rx: time / 130, rz: time / 210 }); // prettier-ignore
    } else {
      out.push({ m: 'bag', x: 0, y: 1.2, z: 0 });
      if (aim) {
        const v = bagThrow(aim.turn, aim.power);
        out.push(...flight(shown(s.difficulty), (q) => [v.vx * q, 1.2 + v.vy * q - (BAG.g * q * q) / 2, -v.vz * q])); // prettier-ignore
      }
    }
    return out;
  },
  camera: () => ({ x: 0, y: 2.1, z: 2.9, tx: 0, ty: 1.55, tz: -7, fov: 46 }),
  camera2: () => ({ x: 0, y: 2.1, z: 4.2, tx: 0, ty: 0, tz: 0 }),
  flat: { kind: 'chase', horizon: 0.42, zoom: 1.25 },
  under(c) {
    c.fillStyle = '#59b05f';
    c.fillRect(0, 210, 800, 300);
    c.fillStyle = '#6cc072';
    for (const y of [240, 300, 390]) c.fillRect(0, y, 800, (y - 200) * 0.16);
  },
  sprites: {
    dot: (c, u) => disc(c, 0, 0, 0.05 * u, 'rgba(255,255,255,.95)'),
    pine(c, u) {
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.moveTo((-1 + i * 0.25) * u, (-0.7 - i * 0.8) * u);
        c.lineTo(0, (-2.2 - i * 0.8) * u);
        c.lineTo((1 - i * 0.25) * u, (-0.7 - i * 0.8) * u);
        c.fillStyle = ['#1f6b45', '#26784d', '#2f8757'][i]!;
        c.fill();
      }
    },
    target(c, u) {
      for (const x of [-1.1, 1.1]) rr(c, (x - 0.08) * u, 1.2 * u, 0.16 * u, 0.9 * u, 0, '#5b3716');
      rr(c, -1.45 * u, -1.45 * u, 2.9 * u, 2.9 * u, 4, '#7c4a21');
      ['#ffffff', '#38bdf8', '#22c55e', '#f59e0b', '#ef4444'].forEach((q, i) => disc(c, 0, 0, 1.25 * (1 - i * 0.2) * u, q)); // prettier-ignore
    },
    bag(c, u) {
      oval(c, 0, 0, 0.16 * u, 0.13 * u, '#7c3aed');
      disc(c, 0, 0, 0.05 * u, '#fde047');
    },
    windsock(c, u, t) {
      rr(c, -0.04 * u, -2.6 * u, 0.08 * u, 2.6 * u, 0, '#e2e8f0');
      const k = t.ry ? -1 : 1;
      for (let i = 0; i < 4; i++) rr(c, (k > 0 ? 0.05 + i * 0.24 : -0.3 - i * 0.24) * u, (-2.58 + i * 0.02) * u, 0.25 * u, (0.3 - i * 0.04) * u, 2, i % 2 ? '#fff' : '#ef4444'); // prettier-ignore
    },
  },
  bursts(e, s) {
    const t = bagBoard(s);
    const at = { x: t.x, y: BAG.y, z: -t.z + 0.4 };
    if (e.k === 'clean') return { ...at, color: '#fde047', n: 60, speed: 6 };
    if (e.k === 'coin') return { ...at, color: '#ddd6fe', n: 16, speed: 3 };
    return e.k === 'stage' ? { ...at, color: '#fde047', n: 90, speed: 9 } : null;
  },
};

// ---------------------------------------------------------------- Table Tennis, Badminton

/** Fills a piece of floor `x` metres to both sides of the middle, from z0 to z1. */
const quads = (c: Ctx, to: Project) => (x: number, z0: number, z1: number, y: number, fill: string) => {
  const pts = [to(-x, y, z0), to(x, y, z0), to(x, y, z1), to(-x, y, z1)];
  if (pts.some((q) => !q)) return;
  c.fillStyle = fill;
  c.beginPath();
  pts.forEach((q, i) => (i ? c.lineTo(q!.x, q!.y) : c.moveTo(q!.x, q!.y)));
  c.fill();
}; // prettier-ignore
/** The table hides the legs of whoever stands behind it, so it is drawn after them. */
const tableTop = (c: Ctx, to: Project) => {
  const { w, l } = RALLY.pingpong;
  const quad = quads(c, to);
  const [a, b] = [to(-w, 0, -l), to(w, -1.3, -l)];
  if (a && b) {
    c.fillStyle = '#4a1a0b';
    c.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
  }
  quad(w, -l, l, 0, '#ffffff');
  quad(w - 0.05, -l + 0.05, l - 0.05, 0, '#1d4ed8');
  quad(0.015, -l, l, 0, '#ffffff');
};
const rallyWorld = (g: 'pingpong' | 'badminton'): World<RallyState> => {
  const r = RALLY[g];
  const tt = g === 'pingpong';
  return {
    back: () => ({ ...ROOM, sky: tt ? ['#0f172a', '#1e3a5f', '#334155'] : ['#0f172a', '#134e4a', '#1f5f4a'], from: [4, 14, 6] }), // prettier-ignore
    things({ s, p, k, time }) {
      const out: Thing[] = [{ m: tt ? 'tt-table' : 'bad-court', x: 0, y: 0, z: 0, paint: tt ? tableTop : undefined }]; // prettier-ignore
      const [x, z] = [lerp(p.x, s.x, k), -lerp(p.z, s.z, k)];
      const [cx, cz] = [lerp(p.cx, s.cx, k), -lerp(p.cz, s.cz, k)];
      const hit = (n: number) => (n ? Math.sin((n / 14) * Math.PI) : 0);
      const run = s.x !== p.x || s.z !== p.z ? Math.sin(time / 60) * 0.8 : 0;
      if (tt) {
        out.push({ m: 'robot', x: cx * 0.8, y: -1.25, z: cz - 0.5, s: 1.05, ry: 0 });
        out.push({ m: 'paddle-them', x: cx, y: 0.3, z: cz, rx: hit(s.cswing) * 0.9, rz: 0.5, s: 1.15 });
        out.push({ m: 'paddle', x, y: 0.28, z, rx: -hit(s.swing) * 0.9, rz: -0.5, s: 1.25 });
      } else {
        out.push({ m: 'robot', x: cx, y: 0, z: cz, s: 0.95 });
        out.push({ m: 'racket', x: cx + 0.45, y: 1.1, z: cz + 0.1, rx: hit(s.cswing) * 1.2, rz: -0.35 });
        out.push(...explorerParts(x, 0, z, 0, run));
        out.push({ m: 'explorer', x, y: 0, z, rx: run, only: '2d' });
        out.push({ m: 'racket', x: x + 0.45, y: 1.0, z: z - 0.1, rx: -hit(s.swing) * 1.3, rz: -0.35 });
      }
      if (s.ball) {
        const [a, b] = [p.ball ?? s.ball, s.ball];
        const [bx, by, bz] = [lerp(a.x, b.x, k), lerp(a.y, b.y, k), -lerp(a.z, b.z, k)];
        out.push({ m: tt ? 'pingball' : 'shuttle', x: bx, y: by + 0.05, z: bz, rx: tt ? 0 : Math.atan2(b.vy, b.vz) - Math.PI / 2, s: tt ? 1 : 1.5 });
        out.push({ m: 'shade', x: bx, y: 0.01, z: bz, only: '2d' });
        // Where it will come down on your side.
        if (s.by === 1 && !s.bounced) out.push({ m: s.land.fast ? 'spot-hot' : 'spot', x: s.land.x, y: 0, z: -s.land.z, s: tt ? 0.6 : 1.3 });
      }
      return out;
    }, // prettier-ignore
    camera: ({ s, p, k }) => {
      const x = lerp(p.x, s.x, k);
      return tt
        ? { x: x * 0.35, y: 1.95, z: 5.4, tx: x * 0.15, ty: 0, tz: -0.6, fov: 46 }
        : { x: x * 0.3, y: 6.2, z: 11.6, tx: x * 0.15, ty: 0.7, tz: -0.4, fov: 42 };
    },
    camera2: ({ s, p, k }) => ({
      x: lerp(p.x, s.x, k) * 0.15,
      y: tt ? 2.3 : 5,
      z: tt ? 8.5 : 17,
      tx: 0,
      ty: 0,
      tz: 0,
    }),
    flat: { kind: 'chase', horizon: tt ? 0.05 : 0.02, zoom: tt ? 1.3 : 1.15 },
    under(c, _f, to) {
      const quad = quads(c, to);
      if (tt) return quad(9, -8, 4, -1.3, '#7c2d12');
      quad(9, -11, 8, 0, '#14532d');
      quad(r.w + 0.05, -r.l - 0.05, r.l + 0.05, 0, '#ffffff');
      quad(r.w, -r.l, r.l, 0, '#15803d');
      for (const z of [-2, 2]) quad(r.w, z - 0.04, z + 0.04, 0, '#ffffff');
    },
    sprites: {
      ...PICKUPS,
      explorer,
      robot(c, u) {
        for (const k of [-0.2, 0.2]) rr(c, (k - 0.1) * u, -0.5 * u, 0.2 * u, 0.5 * u, 0, '#475569');
        rr(c, -0.36 * u, -1.22 * u, 0.72 * u, 0.74 * u, 0.08 * u, '#4f46e5');
        rr(c, -0.31 * u, -1.74 * u, 0.62 * u, 0.47 * u, 0.1 * u, '#e2e8f0');
        rr(c, -0.25 * u, -1.64 * u, 0.5 * u, 0.26 * u, 0.06 * u, '#0f172a');
        for (const k of [-1, 1]) disc(c, k * 0.12 * u, -1.51 * u, 0.05 * u, '#67e8f9');
      },
      // The net is drawn with everything else, so players and ball pass behind and in front.
      'tt-table'(c, u) {
        c.fillStyle = 'rgba(226,232,240,.4)';
        c.fillRect(-1.62 * u, -0.28 * u, 3.24 * u, 0.28 * u);
        c.fillStyle = '#f8fafc';
        c.fillRect(-1.62 * u, -0.3 * u, 3.24 * u, 0.04 * u);
      },
      'bad-court'(c, u) {
        c.fillStyle = 'rgba(226,232,240,.35)';
        c.fillRect(-2.8 * u, -1.55 * u, 5.6 * u, 0.76 * u);
        c.fillStyle = '#f8fafc';
        c.fillRect(-2.8 * u, -1.58 * u, 5.6 * u, 0.07 * u);
        for (const k of [-2.8, 2.8])
          rr(c, (k - 0.04) * u, -1.6 * u, 0.08 * u, 1.6 * u, 0, '#e2e8f0');
      },
      paddle: bat('#dc2626'),
      'paddle-them': bat('#2563eb'),
      racket(c, u) {
        rr(c, -0.03 * u, -0.5 * u, 0.06 * u, 0.55 * u, 0, '#0f172a');
        c.lineWidth = Math.max(2, 0.05 * u);
        c.strokeStyle = '#f43f5e';
        c.beginPath();
        c.ellipse(0, -0.78 * u, 0.24 * u, 0.29 * u, 0, 0, 7);
        c.fillStyle = 'rgba(255,255,255,.35)';
        c.fill();
        c.stroke();
      },
      pingball: (c, u) => disc(c, 0, 0, Math.max(3, 0.075 * u), '#fffbeb'),
      shuttle(c, u) {
        disc(c, 0, 0, Math.max(3, 0.07 * u), '#fff');
        c.beginPath();
        c.moveTo(-0.04 * u, 0);
        c.lineTo(-0.15 * u, -0.24 * u);
        c.lineTo(0.15 * u, -0.24 * u);
        c.lineTo(0.04 * u, 0);
        c.fillStyle = 'rgba(255,255,255,.85)';
        c.fill();
      },
      shade: (c, u) => oval(c, 0, 0, 0.09 * u, 0.03 * u, 'rgba(0,0,0,.4)'),
      spot: ellipseOf('#fde047'),
      'spot-hot': ellipseOf('#fb923c'),
    },
    bursts(e, s) {
      if (e.k === 'stomp') return { x: s.ball?.x ?? 0, y: 1, z: -(s.ball?.z ?? 0), color: '#fdba74', n: 16, speed: 4 }; // prettier-ignore
      if (e.k === 'coin') return { x: 0, y: 1.2, z: -r.l, color: '#fde047', n: 30, speed: 5 };
      return e.k === 'stage' ? { x: 0, y: 1.5, z: 0, color: '#fde047', n: 90, speed: 9 } : null;
    },
  };
};
function bat(fill: string): Sprite {
  return (c, u) => {
    rr(c, -0.04 * u, -0.05 * u, 0.08 * u, 0.24 * u, 0, '#b7791f');
    oval(c, 0, -0.2 * u, 0.22 * u, 0.24 * u, fill);
    oval(c, 0, -0.2 * u, 0.18 * u, 0.2 * u, 'rgba(0,0,0,.15)');
  };
}
function ellipseOf(color: string): Sprite {
  return (c, u) => {
    c.lineWidth = 3;
    c.strokeStyle = color;
    c.beginPath();
    c.ellipse(0, 0, 0.35 * u, 0.13 * u, 0, 0, 7);
    c.stroke();
  };
}
export const pingpongWorld = rallyWorld('pingpong');
export const badmintonWorld = rallyWorld('badminton');
