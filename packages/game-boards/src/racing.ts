/** Racing: the score line for both pictures, and the 2D picture (docs/games-racing.md). */
import {
  KEY,
  RACES,
  TICKS_PER_SEC,
  rcClock,
  rcDriftGoal,
  rcPlace,
  rcRoad,
  rcSpeed,
  type RaceState,
} from '@sampledge/contracts';
import { H, W, disc, lerp, oval, rr, sky, text, type Ctx } from './kit.js';
import { getLook } from './look.js';
import type { Frame, Painter } from './realtime.js';
import { BACK, PAINTS, RIVAL_COLORS, RoadView, TRAFFIC_COLORS, landOf, scenery, shade, type Spot } from './road-view.js'; // prettier-ignore

const HORIZON = 185;
const EYE = 3.4;
const BEHIND = 7;
const F = 520;

/** A vehicle seen from behind, `u` px a metre, standing on x, y. */
function rear(c: Ctx, x: number, y: number, u: number, color: string, kind: 'car' | 'van' | 'truck' | 'bike' | 'open', tilt = 0, brake = false) {
  if (u < 1.5) return;
  c.save();
  c.translate(x, y);
  oval(c, 0, 0, u * (kind === 'bike' ? 0.5 : 1.15), u * 0.16, 'rgba(0,0,0,.35)');
  c.rotate(tilt);
  const lamp = brake ? '#ff5a5a' : '#e11d2e';
  if (kind === 'bike') {
    rr(c, -0.13 * u, -0.72 * u, 0.26 * u, 0.72 * u, 0.1 * u, '#14161a');
    rr(c, -0.24 * u, -1.05 * u, 0.48 * u, 0.4 * u, 0.12 * u, color);
    rr(c, -0.28 * u, -1.5 * u, 0.56 * u, 0.6 * u, 0.2 * u, '#1f2937');
    disc(c, 0, -1.66 * u, 0.2 * u, color);
    rr(c, -0.12 * u, -0.95 * u, 0.24 * u, 0.1 * u, 2, lamp);
  } else {
    const tall = kind === 'truck' ? 3.4 : kind === 'van' ? 2.05 : kind === 'open' ? 0.95 : 1.3;
    const half = kind === 'truck' ? 1.22 : 0.95;
    for (const k of [-1, 1]) rr(c, (k * half * 0.8 - 0.17) * u, -0.42 * u, 0.34 * u, 0.42 * u, 0.06 * u, '#14161a');
    if (kind === 'car') {
      c.beginPath();
      c.moveTo(-0.78 * u, -0.8 * u);
      c.lineTo(-0.56 * u, -tall * u);
      c.lineTo(0.56 * u, -tall * u);
      c.lineTo(0.78 * u, -0.8 * u);
      c.fillStyle = shade(color, 0.8);
      c.fill();
      c.beginPath();
      c.moveTo(-0.66 * u, -0.86 * u);
      c.lineTo(-0.5 * u, -(tall - 0.08) * u);
      c.lineTo(0.5 * u, -(tall - 0.08) * u);
      c.lineTo(0.66 * u, -0.86 * u);
      c.fillStyle = '#16243a';
      c.fill();
    }
    if (kind === 'open') {
      rr(c, -0.75 * u, -1.05 * u, 1.5 * u, 0.12 * u, 2, color);
      disc(c, 0, -0.98 * u, 0.2 * u, '#f8fafc');
    }
    const body = kind === 'car' || kind === 'open' ? 0.62 : tall - 0.25;
    rr(c, -half * u, -(body + 0.25) * u, half * 2 * u, body * u, 0.14 * u, kind === 'truck' ? '#e8edf3' : color);
    if (kind === 'truck') rr(c, -half * u, -1.4 * u, half * 2 * u, 0.5 * u, 0, color);
    if (kind === 'van') rr(c, -0.7 * u, -1.75 * u, 1.4 * u, 0.55 * u, 0.08 * u, '#16243a');
    for (const k of [-1, 1]) rr(c, (k * (half - 0.26) - 0.2) * u, -0.72 * u, 0.4 * u, 0.15 * u, 2, lamp);
    rr(c, -0.28 * u, -0.52 * u, 0.56 * u, 0.16 * u, 2, '#f8fafc');
  }
  c.restore();
} // prettier-ignore

function scenic(c: Ctx, kind: string, x: number, y: number, u: number, night: boolean, snow: boolean) {
  if (u < 1.2 || x < -260 || x > W + 260) return;
  if (kind === 'tower') {
    rr(c, x - 4.5 * u, y - 18 * u, 9 * u, 18 * u, 2, night ? '#1c2440' : '#5b6b80');
    if (u > 2.5)
      for (let r = 0; r < 6; r++)
        for (let q = 0; q < 4; q++) {
          c.fillStyle = night ? ((q * 7 + r * 3) % 5 < 3 ? '#ffd98a' : '#27324a') : '#a9c4e0';
          c.fillRect(x + (q * 2 - 3.6) * u, y - (16.5 - r * 2.6) * u, 1.2 * u, 1.4 * u);
        }
  } else if (kind === 'tree') {
    rr(c, x - 0.25 * u, y - 2.4 * u, 0.5 * u, 2.4 * u, 1, '#7a5230');
    for (const [a, b, r] of [[0, 3.8, 1.8], [-1, 3, 1.2], [1, 3, 1.2]] as const) disc(c, x + a * u, y - b * u, r * u, snow ? '#e6eff8' : night ? '#1f4a2b' : '#3f9142');
  } else if (kind === 'pine') {
    rr(c, x - 0.2 * u, y - 1.4 * u, 0.4 * u, 1.4 * u, 1, '#6b4526');
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      c.moveTo(x - (1.8 - i * 0.4) * u, y - (1 + i * 1.5) * u);
      c.lineTo(x, y - (3.6 + i * 1.5) * u);
      c.lineTo(x + (1.8 - i * 0.4) * u, y - (1 + i * 1.5) * u);
      c.fillStyle = snow ? '#eef4fb' : night ? '#16402a' : ['#1f6b45', '#26784d', '#2f8757'][i]!;
      c.fill();
    }
  } else if (kind === 'palm' || kind === 'cactus') {
    rr(c, x - 0.35 * u, y - (kind === 'palm' ? 6 : 3.4) * u, 0.7 * u, (kind === 'palm' ? 6 : 3.4) * u, 0.3 * u, kind === 'palm' ? '#9a6b3f' : '#4b8f4a');
    if (kind === 'palm') for (let i = 0; i < 5; i++) oval(c, x + (i - 2) * 0.9 * u, y - (6.2 - Math.abs(i - 2) * 0.35) * u, 1.3 * u, 0.32 * u, '#3a9a52', (i - 2) * 0.35);
    else for (const k of [-1, 1]) (rr(c, x + (k > 0 ? 0.2 : -1.4) * u, y - 2 * u, 1.2 * u, 0.45 * u, 0.2 * u, '#4b8f4a'), rr(c, x + (k * 1.2 - 0.2) * u, y - 3 * u, 0.45 * u, 1.3 * u, 0.2 * u, '#4b8f4a'));
  } else if (kind === 'rock') oval(c, x, y - 0.6 * u, 1.8 * u, 1.3 * u, snow ? '#dfe8f2' : '#8f8172');
  else if (kind === 'lamp') {
    rr(c, x - 0.09 * u, y - 7.2 * u, 0.18 * u, 7.2 * u, 0, '#5b6472');
    const k = x < W / 2 ? 1 : -1;
    if (night) disc(c, x + k * 1.4 * u, y - 7 * u, 1.6 * u, 'rgba(255,225,150,.35)');
    rr(c, x + (k > 0 ? 0 : -1.8) * u, y - 7.2 * u, 1.8 * u, 0.2 * u, 1, night ? '#ffe7ad' : '#94a3b8');
  } else if (kind === 'stand') {
    for (let i = 0; i < 4; i++) rr(c, x - 5 * u, y - (1.5 + i * 1.3) * u, 10 * u, 1.3 * u, 0, i % 2 ? '#cbd5e1' : '#94a3b8');
    rr(c, x - 5.4 * u, y - 7.4 * u, 10.8 * u, 0.4 * u, 1, '#e11d48');
  } else {
    rr(c, x - 0.1 * u, y - 2.4 * u, 0.2 * u, 2.4 * u, 0, '#64748b');
    rr(c, x - 1.4 * u, y - 3.6 * u, 2.8 * u, 1.3 * u, 2, '#1d4ed8');
    text(c, '❯❯❯', x, y - 2.9 * u, 0.9 * u, '#fff');
  }
} // prettier-ignore

function hud({ c, s, sparks }: Frame<RaceState>) {
  void sparks;
  const road = rcRoad(s);
  const r = RACES[s.race];
  const chip = (x: number, y: number, w: number, big: string, small: string, fill = 'rgba(15,23,42,.66)') => {
    rr(c, x, y, w, 46, 14, fill);
    text(c, small, x + w / 2, y + 12, 11, 'rgba(255,255,255,.75)', 'center', 700);
    text(c, big, x + w / 2, y + 30, 20);
  }; // prettier-ignore
  const race = s.tick - 100;
  let x = 12;
  const next = (w: number, big: string, small: string, fill?: string) => {
    chip(x, 12, w, big, small, fill);
    x += w + 8;
  };
  if (r.rivals && !r.traffic && !r.rocks) next(86, rcPlace(s.place), `of ${s.rivals.length + 1}`, s.place === 1 ? 'rgba(202,138,4,.9)' : undefined); // prettier-ignore
  if (s.race === 'driftpass') next(128, `${Math.round(s.drift)}`, `drift of ${rcDriftGoal(s.difficulty)}`); // prettier-ignore
  next(92, String(Math.round(s.pts)), 'points');
  if (r.lives > 1) next(r.lives > 3 ? 116 : 92, '❤️'.repeat(Math.max(0, Math.min(5, s.lives))), 'lives'); // prettier-ignore
  const low = s.left < 8 * TICKS_PER_SEC;
  if (s.race === 'timetrial') {
    const m = road.medals.findIndex((t) => s.tick <= t);
    chip(W - 124, 12, 112, rcClock(race), m < 0 ? 'no medal' : `${['🥇', '🥈', '🥉'][m]} ${rcClock(road.medals[m]! - 100)}`); // prettier-ignore
  } else if (road.gates.length)
    chip(W - 104, 12, 92, `${Math.ceil(s.left / TICKS_PER_SEC)}`, 'seconds', low ? 'rgba(220,38,38,.9)' : undefined); // prettier-ignore
  else chip(W - 104, 12, 92, rcClock(race), `lap ${Math.min(r.laps, s.gate + 1)}/${r.laps}`);

  // Speed and nitro, bottom left; how far along, at the bottom.
  rr(c, 12, H - 74, 150, 62, 16, 'rgba(15,23,42,.66)');
  text(c, String(rcSpeed(s)), 78, H - 50, 30, s.boost ? '#7dd3fc' : '#fff', 'right');
  text(c, 'km/h', 84, H - 46, 13, 'rgba(255,255,255,.8)', 'left', 700);
  rr(c, 24, H - 28, 126, 8, 4, 'rgba(255,255,255,.2)');
  if (s.nitro > 1) rr(c, 24, H - 28, (126 * s.nitro) / 100, 8, 4, s.boost ? '#7dd3fc' : '#0ea5e9');
  rr(c, 200, H - 20, 400, 7, 4, 'rgba(15,23,42,.5)');
  rr(c, 200, H - 20, Math.max(7, 400 * Math.min(1, s.z / road.goal)), 7, 4, '#fde047');
  for (const g of road.gates) disc(c, 200 + (400 * g) / road.goal, H - 16.5, 4, s.z >= g ? '#22c55e' : '#fff'); // prettier-ignore
  for (const o of s.rivals)
    disc(c, 200 + 400 * Math.min(1, o.z / road.goal), H - 16.5, 4, '#f97316');
  disc(c, 200 + 400 * Math.min(1, s.z / road.goal), H - 16.5, 6, '#fff');

  if (s.hot > 20)
    text(c, `DRIFT ${Math.round(s.hot)}${s.chain ? ` × ${1 + Math.min(4, s.chain) * 0.25}` : ''}`, W / 2, 100, 30, '#fde047'); // prettier-ignore
  else if (s.chain > 1 && r.traffic) text(c, `Near miss × ${s.chain}`, W / 2, 92, 20, '#a5f3fc');
  if (s.off && s.tick > 110) text(c, 'Off the road!', W / 2, 128, 20, '#fca5a5');
  // The start lights.
  if (s.tick < 130) {
    const go = s.tick >= 100;
    rr(c, W / 2 - 92, 120, 184, 60, 18, 'rgba(15,23,42,.85)');
    for (let i = 0; i < 3; i++) disc(c, W / 2 - 56 + i * 56, 150, 20, go ? '#22c55e' : s.tick > i * 33 ? '#ef4444' : '#3f3f46'); // prettier-ignore
  }
}

export const racingPainter = (label: string): Painter<RaceState> => {
  const view = new RoadView(44);
  let lean = 0;
  let camX = 0;
  return {
    label,
    scene: 'racing',
    mood: 'fast',
    keys: { ArrowLeft: KEY.left, a: KEY.left, ArrowRight: KEY.right, d: KEY.right, ArrowUp: KEY.up, w: KEY.up, ' ': KEY.up, ArrowDown: KEY.down, s: KEY.down }, // prettier-ignore
    pad: [
      ['◀', 'Steer left', KEY.left, 'left'],
      ['▶', 'Steer right', KEY.right, 'left'],
      ['🛑', 'Brake or drift', KEY.down, 'right'],
      ['🚀 Nitro', 'Nitro', KEY.up, 'right', true],
    ],
    // Hold either side of the picture to steer.
    touch: ({ x }) => (x < W / 2 ? KEY.left : KEY.right),
    fx(e, sp) {
      const at = (words: string, fill?: string) => sp.label(W / 2, H * 0.56, words, fill);
      if (e.k === 'near') at(`Near miss! +${15 * e.x}`, '#a5f3fc');
      else if (e.k === 'clean') at(`+${e.x}`, '#fde047');
      else if (e.k === 'gate') at(`Up to ${rcPlace(e.x)}!`, '#bbf7d0');
      else if (e.k === 'flag') at('Checkpoint!', '#7dd3fc');
      else if (e.k === 'air') at('Nitro!', '#7dd3fc');
      else if (e.k === 'heart') at('+1 life', '#fda4af');
      else if (e.k === 'hurt') at('Crash!', '#fca5a5');
      else if (e.k === 'miss') at('Cone!', '#fdba74');
      else if (e.k === 'land') at('Nice jump! +30', '#fde047');
    },
    hud,
    draw(f) {
      const { c, s, p, k, dt, time, sparks } = f;
      const r = RACES[s.race];
      const road = rcRoad(s);
      const land = landOf(s.race, s.sky);
      const night = s.sky === 'night';
      const z = lerp(p.z, s.z, k);
      const x = lerp(p.x, s.x, k);
      const y = lerp(p.y, s.y, k);
      view.set(s, z);
      camX = x * 0.9;
      const eye = EYE + y * 0.4;
      const px = (q: Spot) => {
        const u = F / (q.f + BEHIND);
        return { x: W / 2 + (q.x - camX) * u, y: HORIZON + (eye - q.y) * u, u };
      };
      sky(c, [land.sky[0]!, land.sky[1]!, land.sky[2]!, land.sky[2]!]);
      const bend = view.nodes[BACK + 12]!.a;
      if (s.sky !== 'rain') disc(c, 610 - bend * 160, 70, 30, night ? '#eef2ff' : '#fff6cf');
      c.fillStyle = land.far;
      c.beginPath();
      c.moveTo(0, H);
      for (let i = -2; i <= 20; i++) {
        const mx = i * 50 - ((bend * 220) % 50);
        c.lineTo(mx, HORIZON - 8 - (((((i + Math.round(z / 900)) * 37) % 41) + 41) % 41));
      }
      c.lineTo(W, H);
      c.fill();
      c.fillStyle = land.ground;
      c.fillRect(0, HORIZON + 2, W, H);
      // The road from far to near.
      const quad = (a: Spot, b: Spot, l: number, q: number, fill: string) => {
        const [a1, a2, b1, b2] = [side(a, l), side(a, q), side(b, l), side(b, q)].map(px) as [ReturnType<typeof px>, ReturnType<typeof px>, ReturnType<typeof px>, ReturnType<typeof px>]; // prettier-ignore
        if (Math.max(a1.y, a2.y) < HORIZON - 60) return;
        c.fillStyle = fill;
        c.beginPath();
        c.moveTo(a1.x, a1.y + 1.2);
        c.lineTo(a2.x, a2.y + 1.2);
        c.lineTo(b2.x, b2.y - 0.6);
        c.lineTo(b1.x, b1.y - 0.6);
        c.fill();
      };
      const side = (q: Spot, d: number): Spot => ({ x: q.x + Math.cos(q.a) * d, y: q.y, f: q.f - Math.sin(q.a) * d, a: q.a }); // prettier-ignore
      const first = Math.floor(z / 5);
      const frac = z / 5 - first;
      const far = 43;
      const things: { d: number; draw(): void }[] = [];
      for (let i = far - 1; i >= -1; i--) {
        // Pieces start on whole multiples of 5 m, so the stripes move with the road.
        const a = view.at((first + i) * 5 + (i < 0 ? frac * 5 : 0), 0);
        const b = view.at((first + i + 1) * 5, 0);
        if (!a || !b || a.f < -BEHIND + 1.2) continue;
        const n = first + i;
        const dark = n % 4 < 2;
        // The land beside the road: a band across the whole picture.
        const ya = px(a).y;
        const yb = Math.max(px(side(b, -r.half - 0.9)).y, px(side(b, r.half + 0.9)).y);
        c.fillStyle = dark ? land.ground : shade(land.ground, 0.93);
        if (ya > yb) c.fillRect(0, yb - 0.6, W, (i <= 0 ? H : ya) - yb + 1.2);
        quad(a, b, -r.half - 0.9, r.half + 0.9, land.kerb[dark ? 0 : 1]);
        quad(a, b, -r.half, r.half, dark ? land.road : shade(land.road, 1.06));
        if (s.race !== 'dunerally' && dark)
          for (let q = 1; q < r.lanes; q++) {
            const lx = (q / r.lanes) * 2 * r.half - r.half;
            quad(a, b, lx - 0.09, lx + 0.09, land.line);
          }
      }
      const put = (
        oz: number,
        ox: number,
        up: number,
        draw: (q: ReturnType<typeof px>) => void,
      ) => {
        const q = view.at(oz, ox, up);
        if (q && q.f > -BEHIND + 1.5) things.push({ d: q.f, draw: () => draw(px(q)) });
      };
      for (const o of scenery(land, r.half, z - 4, z + 190))
        put(o.z, o.x, 0, (q) => scenic(c, o.kind, q.x, q.y, q.u * o.size, night, s.sky === 'snow'));
      for (let i = Math.max(0, s.next - 1); i < road.things.length; i++) {
        const o = road.things[i]!;
        if (o.z > z + 170) break;
        if (o.z < z - 3 || (s.got.includes(i) && o.k !== 'ramp' && o.k !== 'rock')) continue;
        put(o.z, o.x, 0, ({ x: ax, y: ay, u }) => {
          if (u < 2) return;
          if (o.k === 'rock')
            (oval(c, ax, ay - 0.5 * u, 1.1 * u, 0.9 * u, '#6d5a48'), oval(c, ax - 0.2 * u, ay - 0.75 * u, 0.6 * u, 0.4 * u, '#94806a')); // prettier-ignore
          else if (o.k === 'ramp')
            (rr(c, ax - 1.7 * u, ay - 0.9 * u, 3.4 * u, 0.9 * u, 2, '#8a5a2b'), text(c, '▲ ▲', ax, ay - 0.45 * u, 0.7 * u, '#fde047')); // prettier-ignore
          else if (o.k === 'cone') {
            c.beginPath();
            c.moveTo(ax - 0.4 * u, ay);
            c.lineTo(ax, ay - 1.2 * u);
            c.lineTo(ax + 0.4 * u, ay);
            c.fillStyle = '#f97316';
            c.fill();
            rr(c, ax - 0.24 * u, ay - 0.65 * u, 0.48 * u, 0.2 * u, 0, '#fff');
          } else if (o.k === 'coin') {
            const w = Math.abs(Math.cos(time / 300 + i));
            oval(c, ax, ay - 0.9 * u, 0.55 * u * Math.max(0.2, w), 0.55 * u, '#d97706');
            oval(c, ax, ay - 0.9 * u, 0.42 * u * Math.max(0.15, w), 0.42 * u, '#fde047');
          } else text(c, o.k === 'heal' ? '❤️' : '🚀', ax, ay - 1 * u, 1.5 * u);
        });
      }
      for (const [i, o] of s.rivals.entries()) put(o.z, o.x, 0, (q) => rear(c, q.x, q.y, q.u, RIVAL_COLORS[i % RIVAL_COLORS.length]!, s.race === 'motorush' ? 'bike' : s.race === 'formula' ? 'open' : 'car')); // prettier-ignore
      for (const o of s.cars) put(o.z - o.v * 0.02 * (1 - k), o.x, 0, (q) => rear(c, q.x, q.y, q.u, TRAFFIC_COLORS[o.look]!, o.look === 5 ? 'truck' : o.look === 2 || o.look === 4 ? 'van' : 'car')); // prettier-ignore
      if (road.goal - z < 180) put(road.goal, 0, 0, ({ x: ax, y: ay, u }) => {
        const w = (r.half + 1.4) * u;
        rr(c, ax - w, ay - 6.5 * u, w * 2, 1.7 * u, 2, '#111827');
        for (const q of [-1, 1]) rr(c, ax + q * w - 0.2 * u, ay - 6.5 * u, 0.4 * u, 6.5 * u, 0, '#475569');
        text(c, '🏁 FINISH 🏁', ax, ay - 5.6 * u, 1.2 * u);
      }); // prettier-ignore
      const gate = road.gates[s.gate];
      if (gate) put(gate, 0, 0, ({ x: ax, y: ay, u }) => {
        const w = (r.half + 1.4) * u;
        rr(c, ax - w, ay - 6 * u, w * 2, 1.2 * u, 2, '#0891b2');
        for (const q of [-1, 1]) rr(c, ax + q * w - 0.2 * u, ay - 6 * u, 0.4 * u, 6 * u, 0, '#0e7490');
        text(c, 'CHECKPOINT', ax, ay - 5.35 * u, 0.9 * u);
      }); // prettier-ignore
      const dir = (s.keys & KEY.right ? 1 : 0) - (s.keys & KEY.left ? 1 : 0);
      lean = lerp(lean, dir, Math.min(1, dt / 90));
      things.push({
        d: 0,
        draw() {
          if (r.lives > 1 && s.tick < s.safe && !s.over && Math.floor(time / 80) % 2) return;
          const q = px({ x, y, f: 0, a: 0 });
          if (y > 0) oval(c, q.x, q.y + y * q.u, q.u, q.u * 0.15, 'rgba(0,0,0,.3)');
          if (s.boost) for (const g of [-0.45, 0.45]) oval(c, q.x + g * q.u, q.y - 0.35 * q.u, 0.16 * q.u, (0.4 + Math.sin(time / 30) * 0.12) * q.u, '#38bdf8'); // prettier-ignore
          rear(c, q.x, q.y + (s.off ? Math.sin(time / 30) * 1.6 : 0), q.u, PAINTS[getLook().paint ?? 0] ?? PAINTS[0]!, s.race === 'motorush' ? 'bike' : s.race === 'formula' || s.race === 'dunerally' ? 'open' : 'car', lean * (s.race === 'motorush' ? 0.42 : s.drifting ? 0.16 : 0.05), !!(s.keys & KEY.down)); // prettier-ignore
        },
      });
      things.sort((a, b) => b.d - a.d);
      for (const t of things) t.draw();
      if (night) {
        const g = c.createRadialGradient(W / 2, H * 0.8, 60, W / 2, H * 0.62, 430);
        g.addColorStop(0, 'rgba(5,8,22,0)');
        g.addColorStop(1, 'rgba(5,8,22,.45)');
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
      }
      if (s.sky === 'rain' || s.sky === 'snow')
        for (let i = 0; i < 70; i++) {
          const wx = (i * 137 + time * (s.sky === 'rain' ? 0.05 : 0.03)) % W;
          const wy = (i * 211 + time * (s.sky === 'rain' ? 0.9 : 0.16)) % H;
          if (s.sky === 'snow') disc(c, wx, wy, 1.5 + (i % 3), 'rgba(255,255,255,.85)');
          else rr(c, wx, wy, 1.5, 16, 1, 'rgba(219,234,254,.5)');
        }
      sparks.draw(c, dt);
    },
  };
};
