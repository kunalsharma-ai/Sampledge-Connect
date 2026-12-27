/** The four action games' worlds (docs/games-action.md). */
import {
  DASH,
  STORM,
  bounceCourse,
  dashCourse,
  ledgeX,
  seededRandom,
  voyageCourse,
  voyageX,
  type BounceState,
  type DashState,
  type StormState,
  type VoyageState,
} from '@sampledge/contracts';
import { H, W, disc, lerp, oval, rr, text, type Ctx } from '../kit.js';
import type { Sprite, Thing, World } from '../world.js';

const emoji =
  (e: string, size: number): Sprite =>
  (c, u) =>
    text(c, e, 0, 0, size * u);
export const PICKUPS: Record<string, Sprite> = {
  coin: (c, u, t) => {
    const w = Math.max(0.18, Math.abs(Math.cos(t.ry ?? 0)));
    oval(c, 0, 0, 0.36 * u * w, 0.36 * u, '#d97706');
    oval(c, 0, 0, 0.27 * u * w, 0.27 * u, '#fde047');
  },
  gem: (c, u) => jewel(c, u, '#22d3ee', '#a5f3fc'),
  ruby: (c, u) => jewel(c, u, '#ec4899', '#fbcfe8'),
  star: emoji('⭐', 0.8),
  heart: emoji('❤️', 0.95),
  shield: emoji('🛡️', 0.95),
  double: emoji('✨', 1),
  magnet: emoji('🧲', 0.95),
  slow: emoji('⏳', 0.95),
  boost: emoji('🚀', 1.1),
  bubble(c, u, _t, time) {
    c.lineWidth = Math.max(2, 0.07 * u);
    c.strokeStyle = `rgba(125,211,252,${0.65 + Math.sin(time / 120) * 0.25})`;
    c.beginPath();
    c.arc(0, 0, 1.05 * u, 0, 7);
    c.stroke();
  },
};
function jewel(c: Ctx, u: number, a: string, b: string) {
  for (const [w, fill] of [[1, a], [0.5, b]] as const) {
    c.beginPath();
    c.moveTo(0, -0.5 * u);
    c.lineTo(0.34 * u * w, 0);
    c.lineTo(0, 0.5 * u);
    c.lineTo(-0.34 * u * w, 0);
    c.fillStyle = fill;
    c.fill();
  }
} // prettier-ignore
/** The explorer from behind (2D). `rx` is how far a leg swings, `tall` squashes for a slide. */
export const explorer: Sprite = (c, u, t) => {
  const run = t.rx ?? 0;
  oval(c, 0, 0, 0.42 * u, 0.1 * u, 'rgba(0,0,0,.3)');
  for (const k of [-1, 1]) rr(c, (k * 0.17 - 0.1) * u, (-0.62 - Math.max(0, k * run) * 0.25) * u, 0.2 * u, 0.6 * u, 0.06 * u, '#a16207'); // prettier-ignore
  for (const k of [-1, 1]) rr(c, (k * 0.36 - 0.08) * u, (-1.22 + k * run * 0.14) * u, 0.16 * u, 0.5 * u, 0.07 * u, '#0f766e'); // prettier-ignore
  rr(c, -0.3 * u, -1.28 * u, 0.6 * u, 0.72 * u, 0.12 * u, '#0d9488');
  rr(c, -0.22 * u, -1.2 * u, 0.44 * u, 0.5 * u, 0.08 * u, '#7c4a21');
  disc(c, 0, -1.48 * u, 0.22 * u, '#e2a876');
  oval(c, 0, -1.58 * u, 0.4 * u, 0.09 * u, '#b7791f');
  rr(c, -0.22 * u, -1.84 * u, 0.44 * u, 0.26 * u, 0.1 * u, '#b7791f');
  rr(c, -0.22 * u, -1.67 * u, 0.44 * u, 0.07 * u, 0, '#dc2626');
};
/** The explorer in 3D: six parts, `turn` = the way it faces, `swing` = legs, `low` = sliding. */
export function explorerParts(x: number, y: number, z: number, turn: number, swing: number, low = false): Thing[] {
  const [sn, cs] = [Math.sin(turn), Math.cos(turn)];
  const at = (dx: number, dy: number, dz: number) => ({ x: x + dx * cs + dz * sn, y: y + dy, z: z - dx * sn + dz * cs });
  const hip = low ? 0.3 : 0.62;
  const back = low ? 1.15 : 0.1;
  const top = at(0, hip + Math.cos(back) * 0.52, Math.sin(back) * 0.52);
  const arm = (k: number) => ({ ...top, x: top.x + k * 0.37 * cs, z: top.z - k * 0.37 * sn });
  return [
    { m: 'hero-body', ...at(0, hip, 0), ry: turn, rx: low ? back : -back, only: '3d' },
    { m: 'hero-leg', ...at(-0.16, hip, 0), ry: turn, rx: low ? 1.5 : swing, only: '3d' },
    { m: 'hero-leg', ...at(0.16, hip, 0), ry: turn, rx: low ? 1.3 : -swing, only: '3d' },
    { m: 'hero-arm', ...arm(-1), ry: turn, rx: low ? 2.4 : -swing * 1.1, only: '3d' },
    { m: 'hero-arm', ...arm(1), ry: turn, rx: low ? 2.4 : swing * 1.1, only: '3d' },
  ];
} // prettier-ignore
const blink = (s: { tick: number; safe: number; over: unknown }, time: number) =>
  s.tick < s.safe && !s.over && Math.floor(time / 80) % 2 === 1;
/** Fixed luck for scenery number i. */
const dice = Array.from({ length: 512 }, (_, i) => seededRandom(i * 7919 + 13)());
const roll = (i: number) => dice[((i % 512) + 512) % 512]!;

// ---------------------------------------------------------------- Temple Dash

const DASH_LOOKS = {
  jungle: { sky: ['#2f7fc1', '#8fd0e8', '#d9f2dc'], sun: '#fff1cf', ground: '#3f7d3a', path: ['#a8a78d', '#97977c'], edge: '#7c8f55', low: '#3f7d3a', stone: '#8b8f74', trim: '#5d7a3a' },
  canyon: { sky: ['#e07a3f', '#f7b26a', '#ffe3b0'], sun: '#ffe0a8', ground: '#c96a35', path: ['#e0a870', '#cf9458'], edge: '#9a4a25', low: '#c96a35', stone: '#b45309', trim: '#7c2d12' },
  frost: { sky: ['#0d1b4c', '#2c5aa0', '#a9dcf5'], sun: '#dcecff', ground: '#cfe6f7', path: ['#d6ecfb', '#bfdff4'], edge: '#4d7fae', low: '#b8d8ee', stone: '#7fb4dc', trim: '#3b6ea1' },
} as const; // prettier-ignore

export const templeWorld: World<DashState> = {
  back: (s) => {
    const l = DASH_LOOKS[s.theme];
    return { sky: l.sky, sun: l.sun, ground: l.ground, fog: [38, 92], snow: s.theme === 'frost', from: [8, 17, 7] }; // prettier-ignore
  },
  things({ s, p, k, time }) {
    const c = dashCourse(s.seed, s.difficulty);
    const z = p.z > s.z ? s.z : lerp(p.z, s.z, k);
    const out: Thing[] = [{ m: `floor-${s.theme}`, x: 0, y: -1.5, z: -30, only: '3d' }];
    for (let i = Math.floor((z - 7) / 2); i < (z + 92) / 2; i++) {
      const mid = i * 2 + 1;
      if (c.pits.some((o) => mid > o.z - 0.2 && mid < o.z + o.len + 0.2)) continue;
      if (i * 2 < c.goal + 30) out.push({ m: `path-${s.theme}`, x: 0, y: 0, z: z - mid, only: '3d' }); // prettier-ignore
    }
    for (let i = Math.floor((z - 6) / 4); i < (z + 92) / 4; i++)
      for (const q of [-1, 1]) {
        const r = roll(i * 2 + (q > 0 ? 1 : 0));
        if (r < 0.62)
          out.push({ m: `side-${s.theme}`, x: q * (6.4 + roll(i * 3 + 7) * 8), y: -1.4, z: z - i * 4 - r * 3, s: 0.8 + r, ry: r * 9 }); // prettier-ignore
        else if (r > 0.86) out.push({ m: 'torch', x: q * 4.1, y: 0, z: z - i * 4 });
      }
    if (c.goal - z < 92) out.push({ m: 'gate', x: 0, y: 0, z: z - c.goal });
    for (let i = Math.max(0, s.row - 1); i < c.rows.length; i++) {
      const row = c.rows[i]!;
      if (row.z > z + 90) break;
      if (row.z < z - 1.4) continue;
      row.lanes.forEach((b, at) => {
        if (b) out.push({ m: `${b}-${s.theme}`, x: DASH.lanes[at]!, y: 0, z: z - row.z });
      });
    }
    for (let i = s.next; i < c.things.length; i++) {
      const o = c.things[i]!;
      if (o.z > z + 80) break;
      if (s.got.includes(i)) continue;
      out.push({ m: o.k, x: DASH.lanes[o.lane]!, y: o.y + 0.1 + (o.k === 'coin' ? 0 : Math.sin(time / 260 + i) * 0.12), z: z - o.z, ry: time / 380 + o.z * 0.25 }); // prettier-ignore
    }
    const x = lerp(p.x, s.x, k);
    const y = s.fall ? -((40 - s.fall) / 40) * 6 : lerp(p.y, s.y, k);
    if (!blink(s, time)) {
      const swing = s.y > 0 ? 0.9 : Math.sin(z * 1.25) * 0.95;
      out.push(...explorerParts(x, y, 0, (s.x - DASH.lanes[s.lane]!) * 0.14, swing, s.slide > 0 && s.y <= 0)); // prettier-ignore
      out.push({ m: 'explorer', x, y, z: 0, rx: swing, tall: s.slide > 0 && s.y <= 0 ? 0.55 : 1, only: '2d' }); // prettier-ignore
    }
    if (s.shield) out.push({ m: 'bubble', x, y: y + 0.85, z: 0, ry: time / 300 });
    return out;
  },
  camera: ({ s, p, k }) => {
    const x = lerp(p.x, s.x, k);
    return { x: x * 0.62, y: 4.1, z: 6.4, tx: x * 0.45, ty: 1.1, tz: -7, fov: 60 };
  },
  flat: { kind: 'chase', horizon: 0.3, zoom: 0.58 },
  under(c, { s, p, k }, to) {
    const l = DASH_LOOKS[s.theme];
    const course = dashCourse(s.seed, s.difficulty);
    const z = p.z > s.z ? s.z : lerp(p.z, s.z, k);
    c.fillStyle = l.low;
    c.fillRect(0, H * 0.3, W, H);
    for (let i = Math.ceil((z + 100) / 2); i >= Math.floor((z - 3.6) / 2); i--) {
      const mid = i * 2 + 1;
      if (course.pits.some((o) => mid > o.z - 0.2 && mid < o.z + o.len + 0.2)) continue;
      const quad = (x0: number, x1: number, y0: number, y1: number, fill: string) => {
        const pts = [to(x0, y0, z - i * 2 - 2), to(x1, y1, z - i * 2 - 2), to(x1, y1, z - i * 2), to(x0, y0, z - i * 2)]; // prettier-ignore
        if (pts.some((q) => !q)) return;
        c.fillStyle = fill;
        c.beginPath();
        pts.forEach((q, n) => (n ? c.lineTo(q!.x, q!.y + 0.6) : c.moveTo(q!.x, q!.y)));
        c.fill();
      };
      const a = to(-3.7, 0, z - i * 2);
      const b = to(3.7, 0, z - i * 2);
      if (a && b) {
        c.fillStyle = l.edge;
        c.fillRect(a.x, a.y, b.x - a.x, a.u * 0.8);
      }
      quad(-3.7, 3.7, 0, 0, l.edge);
      for (const x of DASH.lanes) quad(x - 1.05, x + 1.05, 0, 0, l.path[i & 1]!);
    }
  },
  sprites: {
    ...PICKUPS,
    explorer,
    ...Object.fromEntries(
      (['jungle', 'canyon', 'frost'] as const).flatMap((t) => {
        const l = DASH_LOOKS[t];
        const low: Sprite = (c, u) => {
          rr(c, -u, -0.85 * u, 2 * u, 0.85 * u, 0.06 * u, l.stone);
          rr(c, -1.06 * u, -0.95 * u, 2.12 * u, 0.18 * u, 0.05 * u, l.trim);
        };
        const beam: Sprite = (c, u) => {
          for (const k of [-1, 1]) rr(c, (k - 0.1) * u, -2.6 * u, 0.2 * u, 2.6 * u, 0, l.trim);
          rr(c, -1.1 * u, -2.5 * u, 2.2 * u, 1.15 * u, 0.08 * u, l.stone);
          rr(c, -0.8 * u, -2.25 * u, 1.6 * u, 0.6 * u, 0.06 * u, l.trim);
        };
        const pillar: Sprite = (c, u) => {
          rr(c, -0.8 * u, -2.8 * u, 1.6 * u, 2.8 * u, 0.06 * u, l.stone);
          rr(c, -u, -3.05 * u, 2 * u, 0.36 * u, 0.05 * u, l.trim);
          rr(c, -u, -0.4 * u, 2 * u, 0.4 * u, 0.05 * u, l.trim);
          for (const k of [-1, 1]) disc(c, k * 0.36 * u, -1.9 * u, 0.16 * u, l.trim);
          rr(c, -0.4 * u, -1.3 * u, 0.8 * u, 0.22 * u, 0.05 * u, '#1f2937');
        };
        const side: Sprite = (c, u) => {
          if (t === 'jungle') {
            rr(c, -0.2 * u, -3 * u, 0.4 * u, 3 * u, 0, '#7a5230');
            for (const [x, y, r] of [[0, 3.8, 1.35], [-1, 3, 0.95], [1, 3, 1]] as const) disc(c, x * u, -y * u, r * u, '#2f8a43'); // prettier-ignore
          } else if (t === 'canyon') {
            rr(c, -1.1 * u, -3.4 * u, 2.2 * u, 3.4 * u, 0.2 * u, '#b4532a');
            rr(c, -1.3 * u, -4 * u, 2.6 * u, 0.8 * u, 0.2 * u, '#9a3f1d');
          } else {
            c.beginPath();
            c.moveTo(-0.9 * u, 0);
            c.lineTo(0, -4.2 * u);
            c.lineTo(0.9 * u, 0);
            c.fillStyle = '#e2f3fd';
            c.fill();
          }
        };
        return [[`low-${t}`, low], [`beam-${t}`, beam], [`pillar-${t}`, pillar], [`side-${t}`, side]]; // prettier-ignore
      }),
    ),
    torch(c, u, _t, time) {
      rr(c, -0.17 * u, -1.9 * u, 0.34 * u, 1.9 * u, 0, '#4b5563');
      oval(c, 0, -2.25 * u, 0.2 * u, (0.36 + Math.sin(time / 90) * 0.05) * u, '#ff9d2e');
    },
    gate(c, u) {
      for (const k of [-1, 1]) rr(c, (k * 4.4 - 0.6) * u, -5.2 * u, 1.2 * u, 5.2 * u, 0, '#a8a29e');
      rr(c, -5.3 * u, -5.9 * u, 10.6 * u, 1.1 * u, 0.1 * u, '#78716c');
      text(c, '⭐', 0, -5.35 * u, 0.9 * u);
    },
  },
  bursts(e, s) {
    const at = { x: e.x / 100, y: 1, z: -0.6 };
    if (e.k === 'coin') return { ...at, color: '#ffd257', n: 7, speed: 3 };
    if (e.k === 'gem') return { ...at, color: '#22d3ee', n: 18 };
    if (e.k === 'land') return { ...at, y: 0.1, color: '#e7e5d8', n: 10, speed: 3 };
    if (e.k === 'hurt' || e.k === 'block') return { ...at, color: '#ff8a5c', n: 28, speed: 7, shake: 0.6 }; // prettier-ignore
    if (e.k === 'stage' && s.over) return { ...at, y: 3, color: '#fde047', n: 70, speed: 10 };
    return ['heart', 'shield', 'double', 'magnet'].includes(e.k) ? { ...at, color: '#a5f3fc', n: 24 } : null; // prettier-ignore
  },
};

// ---------------------------------------------------------------- Star Voyager

export const voyageWorld: World<VoyageState> = {
  back: () => ({ sky: ['#050316', '#1a1147', '#3b1d63', '#0b0a2a'], sun: '#fff0dd', ground: '#4338ca', power: 2.8, fill: 1.1, stars: true, from: [9, 12, 10] }), // prettier-ignore
  things({ s, p, k, time, tick }) {
    const c = voyageCourse(s.seed, s.difficulty);
    const z = lerp(p.z, s.z, k);
    const out: Thing[] = [
      { m: 'planet', x: -62, y: 26, z: -170 + z * 0.008, s: 14, only: '3d' },
      { m: 'moon', x: 66, y: -20, z: -190 + z * 0.012, s: 9, only: '3d' },
    ];
    for (let i = 0; i < 60; i++) {
      const dz = ((roll(i) * 160 - z * 1.0) % 160 + 160) % 160; // prettier-ignore
      out.push({ m: 'dust', x: (roll(i + 60) - 0.5) * 44, y: (roll(i + 130) - 0.5) * 28, z: 8 - dz, only: '3d' }); // prettier-ignore
    }
    const next = c.things.findIndex((o) => o.k === 'ring' && o.z > s.z);
    for (let i = s.next; i < c.things.length; i++) {
      const o = c.things[i]!;
      if (o.z > z + 150) break;
      // What is behind you would only be in the way.
      if (o.z < z - 1.5) continue;
      const got = s.got.includes(i);
      if (got && o.k !== 'ring') continue;
      const m = o.k === 'crystal' ? 'gem' : o.k === 'ring' ? (got ? 'ring-on' : i === next ? 'ring-next' : 'ring') : o.k; // prettier-ignore
      const turn = o.k === 'rock' ? { rx: time / 900 + i, ry: i } : o.k === 'ring' ? {} : { ry: time / 420 + i }; // prettier-ignore
      out.push({ m, x: voyageX(o, tick), y: o.y, z: z - o.z, s: o.k === 'ring' || o.k === 'rock' ? o.r : 1.15, ...turn }); // prettier-ignore
    }
    if (c.goal - z < 170) out.push({ m: 'station', x: 0, y: 0, z: z - c.goal });
    const [x, y] = [lerp(p.x, s.x, k), lerp(p.y, s.y, k)];
    if (!blink(s, time)) out.push({ m: 'ship', x, y, z: 0, rz: -s.vx * 0.045, rx: s.vy * 0.03, ry: -s.vx * 0.015 }); // prettier-ignore
    if (s.shield) out.push({ m: 'bubble', x, y, z: 0, s: 1.35, ry: time / 300 });
    return out;
  },
  camera: ({ s, p, k }) => {
    const [x, y] = [lerp(p.x, s.x, k), lerp(p.y, s.y, k)];
    return { x: x * 0.72, y: y * 0.7 + 1.7, z: 8.2, tx: x * 0.8, ty: y * 0.8 + 0.3, tz: -14, fov: s.boost ? 68 : 58 }; // prettier-ignore
  },
  flat: { kind: 'chase', horizon: 0.42, zoom: 0.8 },
  under(c, { s, time, p, k }) {
    const z = lerp(p.z, s.z, k);
    disc(c, 140, 110, 46, '#fb923c');
    oval(c, 140, 110, 84, 14, 'rgba(253,230,138,.6)', -0.25);
    disc(c, 690, 330, 26, '#5eead4');
    for (let i = 0; i < 90; i++) {
      // Stars run out from the middle.
      const q = (roll(i + 7) + z * 0.0035) % 1;
      const a = roll(i + 99) * Math.PI * 2;
      const r = q * q * 560;
      disc(c, W / 2 + Math.cos(a) * r, H * 0.42 + Math.sin(a) * r, 0.7 + q * 1.8, `rgba(255,255,255,${0.35 + 0.5 * Math.abs(Math.sin(time / 700 + i))})`); // prettier-ignore
    }
  },
  sprites: {
    ...PICKUPS,
    ship(c, u, _t, time) {
      for (const k of [-1, 1]) {
        oval(
          c,
          k * 0.34 * u,
          0.12 * u,
          0.13 * u,
          (0.3 + Math.sin(time / 40) * 0.06) * u,
          '#67e8f9',
        );
        c.beginPath();
        c.moveTo(k * 0.2 * u, -0.12 * u);
        c.lineTo(k * 1.35 * u, 0.2 * u);
        c.lineTo(k * 0.25 * u, 0.22 * u);
        c.fillStyle = '#6366f1';
        c.fill();
        rr(c, (k * 1.3 - 0.05) * u, -0.18 * u, 0.1 * u, 0.42 * u, 0, '#f43f5e');
      }
      oval(c, 0, 0, 0.34 * u, 0.3 * u, '#e2e8f0');
      oval(c, 0, -0.12 * u, 0.18 * u, 0.13 * u, '#38bdf8');
    },
    ...Object.fromEntries(
      [
        ['ring', '#a78bfa'],
        ['ring-on', '#4ade80'],
        ['ring-next', '#fde047'],
      ].map(([m, color]) => [
        m,
        ((c, u) => {
          c.lineWidth = Math.max(2, 0.17 * u);
          c.strokeStyle = color!;
          c.beginPath();
          c.arc(0, 0, u, 0, 7);
          c.stroke();
        }) as Sprite,
      ]),
    ),
    rock(c, u, t) {
      c.rotate((t.rx ?? 0) * 0.4);
      c.beginPath();
      for (let i = 0; i < 9; i++) {
        const r = u * (0.82 + roll(i + Math.round((t.ry ?? 0) * 3)) * 0.3);
        c.lineTo(Math.cos((i / 9) * 6.283) * r, Math.sin((i / 9) * 6.283) * r);
      }
      c.fillStyle = '#8b7d74';
      c.fill();
      disc(c, -0.25 * u, -0.2 * u, 0.24 * u, '#5b5049');
      disc(c, 0.35 * u, 0.25 * u, 0.16 * u, '#5b5049');
    },
    station(c, u) {
      c.lineWidth = 1.6 * u;
      c.strokeStyle = '#e2e8f0';
      c.beginPath();
      c.arc(0, 0, 7 * u, 0, 7);
      c.stroke();
      c.lineWidth = 0.5 * u;
      c.strokeStyle = '#38bdf8';
      c.stroke();
    },
  },
  bursts(e, s) {
    const at = { x: s.x, y: s.y, z: -1 };
    if (e.k === 'gate') return { ...at, color: '#fde047', n: 26, speed: 8 };
    if (e.k === 'gem') return { ...at, color: '#22d3ee', n: 10 };
    if (e.k === 'hurt' || e.k === 'block') return { ...at, color: '#ff8a5c', n: 40, speed: 10, shake: 0.9 }; // prettier-ignore
    if (e.k === 'stage') return { ...at, z: -6, color: '#7dd3fc', n: 80, speed: 14 };
    return ['heart', 'shield', 'air'].includes(e.k) ? { ...at, color: '#a5f3fc', n: 24 } : null;
  },
};

// ---------------------------------------------------------------- Sky Bounce

export const bounceWorld: World<BounceState> = {
  back: () => ({ sky: ['#3b82f6', '#93c5fd', '#e0f2fe', '#fef3c7'], sun: '#fff6dc', ground: '#86efac', fill: 1.7 }), // prettier-ignore
  things({ s, p, k, time, tick }) {
    const c = bounceCourse(s.seed, s.difficulty);
    const cam = this.camera({ s, p, k, time, tick }).ty;
    const out: Thing[] = [];
    for (let i = Math.floor(cam / 5) - 4; i < cam / 5 + 5; i++) {
      const r = roll(i);
      out.push({ m: r < 0.25 ? 'isle' : 'puff', x: (roll(i + 40) - 0.5) * 32, y: i * 5 + cam * 0.2 - ((cam * 0.2) % 5), z: -11 - r * 8, s: 1.6 + r * 1.6 }); // prettier-ignore
    }
    for (const [i, o] of c.ledges.entries()) {
      if (o.y > cam + 11) break;
      if (o.y < cam - 11 || s.gone.includes(i)) continue;
      out.push({ m: `ledge-${o.k}`, x: ledgeX(o, tick), y: o.y, z: 0, wide: o.w });
    }
    for (const [i, o] of c.stars.entries()) {
      if (o.y > cam + 11) break;
      if (o.y > cam - 11 && !s.got.includes(i)) out.push({ m: o.big ? 'ruby' : 'star', x: o.x, y: o.y, z: 0, ry: Math.sin(time / 420 + i) * 0.8 }); // prettier-ignore
    }
    for (const [i, o] of c.foes.entries()) {
      if (o.y > cam + 11) break;
      if (o.y > cam - 11 && !s.popped.includes(i)) out.push({ m: 'storm', x: ledgeX(o, tick), y: o.y + Math.sin(time / 300 + i) * 0.08, z: 0, s: 0.9 }); // prettier-ignore
    }
    const cross = Math.abs(s.x - p.x) > 3;
    const y = p.y > s.y + 3 ? s.y : lerp(p.y, s.y, k);
    if (!blink(s, time)) {
      const squash = s.vy > 11 ? 1.12 : s.vy < -9 ? 1.08 : 1;
      out.push({ m: 'bop', x: cross ? s.x : lerp(p.x, s.x, k), y, z: 0.05, ry: s.vx * 0.09, tall: squash, wide: 2 - squash }); // prettier-ignore
    }
    return out;
  },
  camera: ({ s, p, k }) => {
    const y = p.y > s.y + 3 ? s.y : lerp(p.y, s.y, k);
    const at = Math.max(3.4, y * 0.55 + s.top * 0.45);
    return { x: 0, y: at + 0.6, z: 15.5, tx: 0, ty: at, tz: 0, fov: 44 };
  },
  flat: { kind: 'front', scale: 41 },
  sprites: {
    ...PICKUPS,
    bop(c, u, t) {
      const look = Math.max(-1, Math.min(1, (t.ry ?? 0) * 2)) * 0.08;
      for (const k of [-1, 1]) {
        c.beginPath();
        c.moveTo(k * 0.12 * u, -0.8 * u);
        c.lineTo(k * 0.36 * u, -1.18 * u);
        c.lineTo(k * 0.42 * u, -0.62 * u);
        c.fillStyle = '#ea580c';
        c.fill();
        oval(c, k * 0.24 * u, -0.05 * u, 0.17 * u, 0.09 * u, '#7c2d12');
      }
      oval(c, 0, -0.47 * u, 0.48 * u, 0.46 * u, '#f97316');
      oval(c, look * u, -0.34 * u, 0.3 * u, 0.27 * u, '#fed7aa');
      for (const k of [-1, 1]) {
        oval(c, (k * 0.16 + look) * u, -0.62 * u, 0.12 * u, 0.14 * u, '#fff');
        oval(c, (k * 0.16 + look * 1.6) * u, -0.62 * u, 0.06 * u, 0.08 * u, '#0f172a');
      }
    },
    ...Object.fromEntries(
      (
        [
          ['solid', '#4ade80', '#92603a'],
          ['move', '#60a5fa', '#1e40af'],
          ['crack', '#fcd9a4', '#c08457'],
          ['spring', '#4ade80', '#92603a'],
        ] as const
      ).map(([m, top, body]) => [
        `ledge-${m}`,
        ((c, u) => {
          rr(c, -0.9 * u, 0.1 * u, 1.8 * u, 0.36 * u, 0.16 * u, body);
          rr(c, -u, -0.02 * u, 2 * u, 0.22 * u, 0.11 * u, top);
          if (m === 'crack') {
            c.strokeStyle = '#7c4a21';
            c.lineWidth = 2;
            c.beginPath();
            c.moveTo(-0.2 * u, 0);
            c.lineTo(0, 0.16 * u);
            c.lineTo(-0.08 * u, 0.44 * u);
            c.stroke();
          }
          if (m === 'spring') {
            rr(c, -0.28 * u, -0.2 * u, 0.56 * u, 0.2 * u, 0, '#cbd5e1');
            rr(c, -0.42 * u, -0.32 * u, 0.84 * u, 0.14 * u, 0.06 * u, '#ef4444');
          }
        }) as Sprite,
      ]),
    ),
    storm(c, u) {
      for (const [x, y, r] of [[0, 0, 0.55], [-0.5, 0.08, 0.38], [0.5, 0.08, 0.4]] as const) disc(c, x * u, y * u, r * u, '#475569'); // prettier-ignore
      for (const k of [-1, 1]) oval(c, k * 0.18 * u, 0, 0.08 * u, 0.11 * u, '#fde047');
      text(c, '⚡', 0, 0.62 * u, 0.5 * u);
    },
    puff(c, u) {
      for (const [x, y, r] of [[0, 0, 0.6], [-0.6, 0.1, 0.4], [0.6, 0.1, 0.44]] as const) disc(c, x * u, y * u, r * u, 'rgba(255,255,255,.75)'); // prettier-ignore
    },
    isle(c, u) {
      c.globalAlpha = 0.3;
      c.beginPath();
      c.moveTo(-1.8 * u, 0);
      c.lineTo(0, 2.6 * u);
      c.lineTo(1.8 * u, 0);
      c.fillStyle = '#92603a';
      c.fill();
      oval(c, 0, 0, 1.9 * u, 0.4 * u, '#4ade80');
      c.globalAlpha = 1;
    },
  },
  bursts(e) {
    const at = { x: e.x / 100, y: e.y / 100, z: 0.3 };
    if (e.k === 'hop') return { ...at, color: '#bbf7d0', n: 6, speed: 2.4 };
    if (e.k === 'air') return { ...at, color: '#fca5a5', n: 24, speed: 6 };
    if (e.k === 'box') return { ...at, color: '#fcd9a4', n: 18, speed: 4 };
    if (e.k === 'coin' || e.k === 'gem') return { ...at, color: '#fde047', n: 9, speed: 3 };
    if (e.k === 'stomp') return { ...at, color: '#cbd5e1', n: 24 };
    if (e.k === 'hurt') return { ...at, color: '#ff8a5c', n: 26, shake: 0.5 };
    return e.k === 'stage' ? { ...at, color: '#fde047', n: 80, speed: 9 } : null;
  },
};

// ---------------------------------------------------------------- Storm Survivor

export const stormWorld: World<StormState> = {
  back: () => ({ sky: ['#1e1b3a', '#3d3a63', '#6d6a94'], sun: '#dfe6ff', ground: '#44403c', power: 1.9, fill: 1.5, fog: [34, 80] }), // prettier-ignore
  things({ s, p, k, time }) {
    const out: Thing[] = [{ m: 'arena', x: 0, y: 0, z: 0 }];
    for (let i = 0; i < 14; i++) out.push({ m: 'storm', x: (i - 6.5) * 4.6, y: 1 + (i % 3) * 2.4, z: -14 - (i % 5) * 2.6, s: 2.4 + (i % 3), only: '3d' }); // prettier-ignore
    for (const o of s.gems) {
      const m = o.k === 'gem' ? 'gem' : o.k;
      if (o.until - s.tick > 100 || Math.floor(time / 120) % 2) out.push({ m, x: o.x, y: 0.8 + Math.sin(time / 260 + o.x) * 0.12, z: o.y, ry: time / 420, s: 1.2 }); // prettier-ignore
    }
    for (const o of s.things) {
      if (o.k === 'bolt') {
        const left = o.at - s.tick;
        if (left > 0) {
          out.push({ m: 'mark', x: o.x, y: 0, z: o.y, s: 1 + (left / STORM.warn) * 0.5 });
          out.push({ m: 'mark-in', x: o.x, y: 0, z: o.y, s: Math.max(0.05, 1 - left / STORM.warn) }); // prettier-ignore
        } else out.push({ m: 'bolt', x: o.x, y: 0, z: o.y });
      } else if (o.k === 'rock') {
        const v = Math.sqrt(o.vx * o.vx + o.vy * o.vy);
        const back = (1 - k) * 0.02;
        out.push({ m: 'rock', x: o.x - o.vx * back, y: o.r, z: o.y - o.vy * back, s: o.r, ry: Math.atan2(o.vx, o.vy), rx: ((s.tick + k - o.at) * 0.02 * v) / o.r }); // prettier-ignore
      } else out.push({ m: 'wind', x: o.x, y: 0, z: o.y, ry: time / 70 });
    }
    const [x, y] = [lerp(p.x, s.x, k), lerp(p.y, s.y, k)];
    const moving = s.x !== p.x || s.y !== p.y;
    const swing = moving ? Math.sin(time / 65) * 0.9 : 0;
    if (!blink(s, time)) {
      out.push(...explorerParts(x, 0, y, Math.atan2(-s.fx, -s.fy), swing));
      out.push({ m: 'explorer', x, y: 0, z: y, rx: swing, only: '2d' });
    }
    if (s.shield) out.push({ m: 'bubble', x, y: 0.85, z: y, ry: time / 300 });
    return out;
  },
  camera: ({ s, p, k }) => {
    const [x, y] = [lerp(p.x, s.x, k), lerp(p.y, s.y, k)];
    return { x: x * 0.5, y: 13.5, z: y * 0.5 + 10.6, tx: x * 0.5, ty: 0, tz: y * 0.5 - 0.6, fov: 54 }; // prettier-ignore
  },
  flat: { kind: 'top', scale: 33, lift: 0.7 },
  sprites: {
    ...PICKUPS,
    explorer,
    arena(c, u) {
      oval(c, 0, 0.25 * u, 11.9 * u, 11.9 * u, '#57534e');
      oval(c, 0, 0, 11.7 * u, 11.7 * u, '#84a35a');
      oval(c, 0, 0, 7.5 * u, 7.5 * u, '#93b565');
      oval(c, 0, 0, 3.5 * u, 3.5 * u, '#a3c474');
      for (let i = 0; i < 16; i++) rr(c, (Math.cos((i * Math.PI) / 8) * 11.5 - 0.35) * u, (Math.sin((i * Math.PI) / 8) * 11.5 - 0.5) * u, 0.7 * u, 0.8 * u, 4, '#a8a29e'); // prettier-ignore
    },
    mark(c, u) {
      c.lineWidth = 3;
      c.strokeStyle = '#fde047';
      c.beginPath();
      c.arc(0, 0, STORM.bolt * u, 0, 7);
      c.stroke();
    },
    'mark-in': (c, u) => disc(c, 0, 0, STORM.bolt * u, 'rgba(250,204,21,.35)'),
    bolt(c, u) {
      disc(c, 0, 0, STORM.bolt * u, 'rgba(255,251,230,.7)');
      c.beginPath();
      c.moveTo(0.3 * u, -9 * u);
      c.lineTo(-0.5 * u, -4 * u);
      c.lineTo(0.3 * u, -4.4 * u);
      c.lineTo(0, 0);
      c.lineTo(0.9 * u, -5.2 * u);
      c.lineTo(0.1 * u, -4.8 * u);
      c.lineTo(0.8 * u, -9 * u);
      c.fillStyle = '#fde047';
      c.fill();
    },
    rock: (c, u, t) => {
      voyageWorld.sprites.rock!(c, u, { ...t, ry: 1 }, 0);
    },
    wind(c, u, _t, time) {
      for (let i = 5; i >= 0; i--)
        oval(c, Math.sin(time / 90 + i) * 0.16 * u, -i * 0.42 * u, (0.3 + i * 0.17) * u, (0.1 + i * 0.05) * u, i % 2 ? 'rgba(203,213,225,.85)' : 'rgba(148,163,184,.85)'); // prettier-ignore
    },
  },
  bursts(e) {
    const at = { x: e.x / 100, y: 0.6, z: e.y / 100 };
    if (e.k === 'stomp') return { ...at, color: '#fde047', n: 24, speed: 7, shake: 0.35 };
    if (e.k === 'gem') return { ...at, color: '#22d3ee', n: 20 };
    if (e.k === 'hurt' || e.k === 'block') return { ...at, color: '#ff8a5c', n: 32, speed: 7, shake: 0.6 }; // prettier-ignore
    if (e.k === 'stage') return { ...at, y: 3, color: '#fde047', n: 80, speed: 10 };
    return ['heart', 'shield', 'slow'].includes(e.k) ? { ...at, color: '#a5f3fc', n: 24 } : null;
  },
};
