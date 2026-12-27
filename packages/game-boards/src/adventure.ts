import {
  CQ,
  FC,
  FESTIVE_THEMES,
  HH,
  HH_HOMES,
  KEY,
  SG,
  TD,
  TILE,
  cqCourse,
  cqFoeX,
  cqTimeLeft,
  CQ_STAGES,
  fcAt,
  FC_POWERS,
  fcItems,
  fcPct,
  fcPull,
  fcTarget,
  fcTimes,
  type FcPower,
  hhLanes,
  hhThings,
  hhTime,
  sgCourse,
  sgGapY,
  sweep,
  tdCourse,
  tickSecs,
  type CoinQuestState,
  type FestiveCatchState,
  type HopHomeState,
  type SkyGliderState,
  type TreasureDiveState,
} from '@sampledge/contracts';
import { H, W, cloud, disc, hills, hud, lerp, oval, rr, sky, text, type Ctx } from './kit.js';
import type { Painter } from './realtime.js';

const ARROWS = {
  ArrowLeft: KEY.left,
  a: KEY.left,
  ArrowRight: KEY.right,
  d: KEY.right,
  ArrowUp: KEY.up,
  w: KEY.up,
  ' ': KEY.up,
  ArrowDown: KEY.down,
  s: KEY.down,
};
const LEFT_RIGHT: Painter<never>['pad'] = [
  ['◀', 'Left', KEY.left, 'left'],
  ['▶', 'Right', KEY.right, 'left'],
];
/** Words for what happened, above the middle of the 3D picture. */
const say =
  (words: Record<string, string>): Painter<never>['say'] =>
  (e, sp) => {
    if (words[e.k]) sp.label(W / 2, H * 0.3, words[e.k]!);
  };
const GOLD = ['#fde047', '#facc15', '#fff7c2'];
const RED = ['#fb7185', '#e11d48', '#fecdd3'];

// ---------------------------------------------------------------- Coin Quest

const Q = 42; // pixels per tile
const LOOKS = [
  { sky: ['#7dd3fc', '#e0f2fe', '#fef9c3'], hill: '#86efac', near: '#4ade80', soil: '#a16207', dark: '#854d0e', top: '#22c55e', crate: '#d97706' },
  { sky: ['#1e1b4b', '#312e81', '#4c1d95'], hill: '#3730a3', near: '#4338ca', soil: '#475569', dark: '#334155', top: '#a78bfa', crate: '#7c3aed' },
  { sky: ['#fbcfe8', '#fef3c7', '#bae6fd'], hill: '#ffffff', near: '#fce7f3', soil: '#e2e8f0', dark: '#cbd5e1', top: '#f9a8d4', crate: '#f59e0b' },
]; // prettier-ignore

/** Pip, a small fox with a green scarf. `run` swings the legs. */
function pip(
  c: Ctx,
  x: number,
  y: number,
  face: number,
  run: number,
  air: boolean,
  blink: boolean,
) {
  c.save();
  c.translate(x, y);
  c.scale(face, 1);
  c.lineCap = 'round';
  // tail
  c.fillStyle = '#ea580c';
  c.beginPath();
  c.moveTo(-8, -10);
  c.quadraticCurveTo(-26, -14 + Math.sin(run) * 3, -22, -28);
  c.quadraticCurveTo(-12, -22, -6, -16);
  c.fill();
  disc(c, -21, -25, 4, '#fff7ed');
  // legs
  c.strokeStyle = '#7c2d12';
  c.lineWidth = 5;
  const sw = air ? 5 : Math.sin(run) * 6;
  c.beginPath();
  c.moveTo(-4, -8);
  c.lineTo(-4 - sw, air ? -3 : 0);
  c.moveTo(5, -8);
  c.lineTo(5 + sw, air ? -4 : 0);
  c.stroke();
  // body, scarf, head
  rr(c, -10, -22, 20, 16, 8, '#f97316');
  oval(c, 3, -12, 5, 5, '#fff7ed');
  c.fillStyle = '#f97316';
  c.beginPath();
  c.moveTo(-9, -36);
  c.lineTo(-7, -44);
  c.lineTo(-1, -38);
  c.lineTo(6, -38);
  c.lineTo(11, -44);
  c.lineTo(13, -34);
  c.quadraticCurveTo(14, -22, 2, -21);
  c.quadraticCurveTo(-10, -22, -9, -36);
  c.fill();
  oval(c, 7, -25, 6, 4, '#fff7ed');
  disc(c, 12, -27, 2, '#1f2937');
  if (blink) {
    c.strokeStyle = '#1f2937';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(3, -31);
    c.lineTo(7, -31);
    c.stroke();
  } else disc(c, 5, -31, 2.1, '#1f2937');
  rr(c, -9, -22, 19, 5, 2.5, '#16a34a');
  rr(c, -13, -21, 6, 11, 3, '#15803d');
  c.restore();
}
/** A Boing: a round purple hopper with springy feet. */
function boing(c: Ctx, x: number, y: number, time: number) {
  const b = Math.abs(Math.sin(time / 170)) * 3;
  oval(c, x + 7, y + 28, 6, 3, '#581c87');
  oval(c, x + 23, y + 28, 6, 3, '#581c87');
  c.fillStyle = '#a855f7';
  c.beginPath();
  c.ellipse(x + 15, y + 15 + b / 2, 15, 13 - b / 2, 0, 0, 7);
  c.fill();
  oval(c, x + 15, y + 7 + b, 9, 3, 'rgba(255,255,255,.35)');
  disc(c, x + 10, y + 14 + b / 2, 4, '#fff');
  disc(c, x + 20, y + 14 + b / 2, 4, '#fff');
  disc(c, x + 10, y + 15 + b / 2, 2, '#1e1b4b');
  disc(c, x + 20, y + 15 + b / 2, 2, '#1e1b4b');
}
function coin(c: Ctx, x: number, y: number, time: number, r = 9) {
  const w = Math.abs(Math.cos(time / 260 + x / 90)) * r + 1.5;
  oval(c, x, y, w, r, '#ca8a04');
  oval(c, x, y, Math.max(1, w - 2), r - 2, '#fde047');
  if (w > r * 0.6) text(c, '★', x, y + 0.5, r, '#ca8a04');
}
function gem(c: Ctx, x: number, y: number, time: number) {
  const b = Math.sin(time / 240) * 3;
  c.fillStyle = '#22d3ee';
  c.beginPath();
  c.moveTo(x, y - 11 + b);
  c.lineTo(x + 10, y - 2 + b);
  c.lineTo(x, y + 11 + b);
  c.lineTo(x - 10, y - 2 + b);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,.6)';
  c.beginPath();
  c.moveTo(x, y - 11 + b);
  c.lineTo(x - 10, y - 2 + b);
  c.lineTo(x - 2, y - 2 + b);
  c.fill();
}
/** The left edge of the picture for a hero at `x` (pixels). */
const camera = (x: number, width: number) => Math.max(0, Math.min(width - W, x - W * 0.38));

export const coinQuestPainter = (): Painter<CoinQuestState> => {
  let cam = 0;
  let banner = 0;
  let stage = -1;
  return {
    label: 'Coin Quest',
    scene: 'world',
    say: say({ gem: '+50', box: '+60', stomp: 'Boing!', flag: 'Restart point!' }),
    keys: ARROWS,
    pad: [...LEFT_RIGHT, ['⤒ Jump', 'Jump', KEY.up, 'right', true]],
    fx(e, sp) {
      const x = (e.x / TILE) * Q - cam;
      const y = (e.y / TILE) * Q;
      if (e.k === 'coin') sp.burst(x, y, GOLD, 7, 90);
      else if (e.k === 'gem') (sp.burst(x, y, ['#22d3ee', '#a5f3fc'], 14), sp.label(x, y, '+50'));
      else if (e.k === 'box') (sp.burst(x, y, GOLD, 12), sp.label(x, y - 10, '+60'));
      else if (e.k === 'stomp') (sp.burst(x + 15, y, ['#c084fc', '#f5d0fe'], 14), sp.label(x + 15, y - 14, 'Boing!')); // prettier-ignore
      else if (e.k === 'hurt') sp.burst(x + 13, y + 20, RED, 18);
      else if (e.k === 'flag') sp.label(x, y - 20, 'Restart point!');
      else if (e.k === 'stage') sp.burst(W / 2, 160, ['#fde047', '#f472b6', '#38bdf8', '#4ade80'], 40, 320); // prettier-ignore
    },
    draw({ c, s, p, k, dt, time, tick, sparks }) {
      const same = p.stage === s.stage && Math.abs(p.x - s.x) < 2000;
      const hx = ((same ? lerp(p.x, s.x, k) : s.x) / TILE) * Q;
      const hy = ((same ? lerp(p.y, s.y, k) : s.y) / TILE) * Q;
      const old = cam;
      cam = camera(hx, CQ.w * Q);
      const L = LOOKS[s.stage]!;
      const course = cqCourse(s.seed, s.difficulty, s.stage);
      sky(c, L.sky);
      if (s.stage === 0) disc(c, 660, 90, 38, '#fef08a');
      if (s.stage === 1)
        for (let i = 0; i < 9; i++) {
          // lanterns
          const x = ((i * 190 - cam * 0.35) % (W + 200) + W + 200) % (W + 200) - 60; // prettier-ignore
          c.strokeStyle = 'rgba(255,255,255,.25)';
          c.beginPath();
          c.moveTo(x, 0);
          c.lineTo(x, 60 + (i % 3) * 34);
          c.stroke();
          disc(c, x, 72 + (i % 3) * 34, 26, 'rgba(253,224,71,.16)');
          rr(c, x - 8, 60 + (i % 3) * 34, 16, 22, 6, '#fde047');
        }
      else
        for (let i = 0; i < 6; i++) {
          const x = ((i * 210 - cam * 0.2 - time / 90) % (W + 160) + W + 160) % (W + 160) - 90; // prettier-ignore
          cloud(c, x, 60 + (i % 3) * 44, 0.8 + (i % 2) * 0.5);
        }
      hills(c, cam * 0.35, 380, 150, L.hill);
      hills(c, cam * 0.6 + 400, 430, 110, L.near);
      c.save();
      c.translate(-cam, 0);
      const from = Math.floor(cam / Q);
      for (let col = from; col <= from + Math.ceil(W / Q); col++)
        for (let row = 0; row < CQ.h; row++) {
          const v = course.tiles[row * CQ.w + col];
          if (!v) continue;
          const x = col * Q;
          const y = row * Q;
          const above = row > 0 ? course.tiles[(row - 1) * CQ.w + col] : 0;
          if (v === 1) {
            c.fillStyle = L.soil;
            c.fillRect(x, y, Q + 0.5, Q + 0.5);
            c.fillStyle = L.dark;
            c.fillRect(x + ((col * 13 + row * 7) % 26), y + 20, 8, 5);
            c.fillRect(x + ((col * 5 + row * 17) % 30), y + 33, 6, 4);
            if (above !== 1) {
              c.fillStyle = L.top;
              c.fillRect(x, y, Q + 0.5, 9);
              for (let g = 0; g < 4; g++) disc(c, x + 5 + g * 10.5, y + 9, 5, L.top);
            }
          } else if (v === 2) {
            rr(c, x, y, Q + 0.5, 13, 5, L.crate);
            c.fillStyle = 'rgba(255,255,255,.35)';
            c.fillRect(x + 3, y + 2, Q - 6, 3);
          } else if (v === 3 || v === 4) {
            const spent = v === 4 && s.boxes.includes(row * CQ.w + col);
            rr(
              c,
              x + 1,
              y + 1,
              Q - 2,
              Q - 2,
              6,
              v === 4 ? (spent ? '#94a3b8' : '#facc15') : L.crate,
            );
            c.strokeStyle = 'rgba(15,23,42,.35)';
            c.lineWidth = 2;
            c.stroke();
            if (v === 4 && !spent)
              text(c, '?', x + Q / 2, y + Q / 2 + Math.sin(time / 200) * 2, 26, '#854d0e');
            else if (v === 3) {
              c.beginPath();
              c.moveTo(x + 7, y + 7);
              c.lineTo(x + Q - 7, y + Q - 7);
              c.moveTo(x + Q - 7, y + 7);
              c.lineTo(x + 7, y + Q - 7);
              c.stroke();
            }
          } else {
            c.fillStyle = '#be123c';
            for (let g = 0; g < 3; g++) {
              c.beginPath();
              c.moveTo(x + g * 14, y + Q);
              c.lineTo(x + 7 + g * 14, y + 10);
              c.lineTo(x + 14 + g * 14, y + Q);
              c.fill();
            }
          }
        }
      course.coins.forEach((o, i) => {
        const x = (o.x / TILE) * Q;
        if (x < cam - 20 || x > cam + W + 20 || s.got.includes(i)) return;
        if (o.gem) gem(c, x, (o.y / TILE) * Q, time);
        else coin(c, x, (o.y / TILE) * Q, time);
      });
      // Restart flag and the gate.
      const fx = (course.mid.x / TILE) * Q;
      const fy = ((course.mid.y + CQ.ph) / TILE) * Q;
      rr(c, fx, fy - 74, 5, 74, 2, '#f8fafc');
      c.fillStyle = s.mid ? '#22c55e' : '#94a3b8';
      c.beginPath();
      c.moveTo(fx + 5, fy - 72);
      c.quadraticCurveTo(fx + 24, fy - 68 + Math.sin(time / 180) * 4, fx + 38, fy - 60);
      c.lineTo(fx + 5, fy - 46);
      c.fill();
      const gx = (course.goal / TILE) * Q;
      const ground = course.tiles.findIndex((v, i) => v === 1 && i % CQ.w === Math.floor(course.goal / TILE)); // prettier-ignore
      const gy = Math.floor(ground / CQ.w) * Q;
      c.strokeStyle = '#facc15';
      c.lineWidth = 10;
      c.beginPath();
      c.arc(gx + 34, gy - 62, 34, Math.PI, 0);
      c.moveTo(gx, gy);
      c.lineTo(gx, gy - 62);
      c.moveTo(gx + 68, gy);
      c.lineTo(gx + 68, gy - 62);
      c.stroke();
      c.fillStyle = `rgba(254,240,138,${0.35 + Math.sin(time / 200) * 0.12})`;
      c.fillRect(gx + 5, gy - 62, 58, 62);
      text(c, '⭐', gx + 34, gy - 98, 26);
      course.foes.forEach((f, i) => {
        if (s.gone.includes(i)) return;
        const x = (cqFoeX(f, Math.floor(tick)) / TILE) * Q;
        if (x > cam - 40 && x < cam + W + 40) boing(c, x, (f.y / TILE) * Q, time + i * 90);
      });
      if (s.tick >= s.safe || Math.floor(time / 90) % 2)
        pip(c, hx + (CQ.pw / TILE) * Q * 0.5, hy + (CQ.ph / TILE) * Q, s.face, (hx / Q) * 4.2, !s.ground, Math.floor(time / 150) % 22 === 0); // prettier-ignore
      c.restore();
      sparks.draw(c, dt, old - cam);
    },
    hud({ c, s, dt }) {
      if (stage !== s.stage) {
        stage = s.stage;
        banner = 2200;
      }
      hud(c, `🪙 ${s.coins}   ${s.pts}`, `⏱ ${cqTimeLeft(s)}`, s.lives);
      if ((banner -= dt) > 0) {
        c.globalAlpha = Math.min(1, banner / 500);
        rr(c, W / 2 - 170, 84, 340, 54, 27, 'rgba(15,23,42,.7)');
        text(c, `Stage ${s.stage + 1}: ${CQ_STAGES[s.stage]}`, W / 2, 111, 26);
        c.globalAlpha = 1;
      }
    },
  };
};

// ---------------------------------------------------------------- Sky Glider

export const skyGliderPainter = (): Painter<SkyGliderState> => {
  const X = (v: number, at: number) => ((v - at + SG.px) / SG.w) * W;
  const Y = (v: number) => (v / SG.h) * H;
  let camX = 0;
  const trail: { x: number; y: number }[] = [];
  return {
    label: 'Sky Glider',
    scene: 'world',
    say: say({ gem: 'Big star!', hurt: 'Bump!' }),
    keys: { ArrowUp: KEY.up, w: KEY.up, ' ': KEY.up },
    pad: [['⤒ Hold to climb', 'Climb', KEY.up, 'right', true]],
    touch: () => KEY.up,
    fx(e, sp) {
      const x = X(e.x, camX);
      const y = Y(e.y);
      if (e.k === 'coin') sp.burst(x, y, GOLD, 8, 110);
      else if (e.k === 'gem') (sp.burst(x, y, GOLD, 18), sp.label(x, y - 12, 'Big star!'));
      else if (e.k === 'hurt')
        (sp.burst(x, y, ['#fff', '#cbd5e1', '#94a3b8'], 22), sp.label(x, y - 24, 'Bump!')); // prettier-ignore
      else if (e.k === 'gate') sp.label(x, y - 24, '+25', '#bbf7d0');
    },
    draw({ c, s, p, k, dt, time, tick, sparks }) {
      const x = lerp(p.x, s.x, k);
      const y = lerp(p.y, s.y, k);
      const course = sgCourse(s.seed, s.difficulty);
      const old = camX;
      camX = x;
      // Morning to evening as you fly.
      const day = Math.min(1, x / course.goal);
      sky(c, day < 0.4 ? ['#38bdf8', '#bae6fd', '#fef3c7'] : day < 0.75 ? ['#818cf8', '#fbcfe8', '#fde68a'] : ['#1e1b4b', '#7c3aed', '#fb7185']); // prettier-ignore
      disc(c, 640, 110 + day * 250, 40, day < 0.75 ? '#fef9c3' : '#fdba74');
      hills(c, (x / SG.w) * W * 0.25, 440, 170, 'rgba(255,255,255,.35)');
      hills(c, (x / SG.w) * W * 0.5 + 200, 470, 120, 'rgba(255,255,255,.55)');
      for (let i = 0; i < 5; i++) {
        const cx = ((i * 230 - (x / SG.w) * W * 0.35) % (W + 180) + W + 180) % (W + 180) - 100; // prettier-ignore
        cloud(c, cx, 70 + ((i * 97) % 300), 0.7, 'rgba(255,255,255,.4)');
      }
      for (const [i, g] of course.gates.entries()) {
        const gx = X(g.x, x);
        if (gx > W + 40 || gx < -120) continue;
        const mid = Y(sgGapY(g, Math.floor(tick)));
        const gap = Y(g.gap);
        const w = (SG.gateW / SG.w) * W;
        for (const [a, b] of [
          [0, mid - gap / 2],
          [mid + gap / 2, H],
        ] as const) {
          // prettier-ignore
          const grad = c.createLinearGradient(gx, 0, gx + w, 0);
          grad.addColorStop(0, '#f8fafc');
          grad.addColorStop(1, '#c7d2fe');
          rr(c, gx, a, w, b - a, 18, '#fff');
          c.fillStyle = grad;
          c.fill();
          // Puffy ends round the gap, and edges you can see against any sky.
          const edge = a === 0 ? b : a;
          for (let q = 0; q < 3; q++) disc(c, gx + (w * (q + 0.5)) / 3, edge + (a === 0 ? -6 : 6), w / 4.2, '#eef2ff'); // prettier-ignore
        }
        if (g.v) text(c, '↕', gx + w / 2, mid - gap / 2 - 24, 20, '#6366f1');
        if (i === course.gates.length - 1) text(c, 'Last gate', gx + w / 2, 24, 14, '#4338ca');
      }
      course.stars.forEach((o, i) => {
        const sx = X(o.x, x);
        if (sx < -20 || sx > W + 20 || s.got.includes(i)) return;
        const b = Math.sin(time / 220 + i) * 3;
        if (o.big) disc(c, sx, Y(o.y) + b, 20, 'rgba(254,240,138,.4)');
        text(c, '⭐', sx, Y(o.y) + b, o.big ? 34 : 22);
      });
      const fin = X(course.goal, x);
      if (fin < W + 60) {
        for (let q = 0; q < 20; q++) {
          c.fillStyle = q % 2 ? '#fff' : '#0f172a';
          c.fillRect(fin, q * 25, 12, 25);
          c.fillStyle = q % 2 ? '#0f172a' : '#fff';
          c.fillRect(fin + 12, q * 25, 12, 25);
        }
      }
      // The glider and its ribbon.
      const gx = X(x, x);
      const gy = Y(y);
      if (dt) trail.unshift({ x: x, y: gy });
      trail.length = Math.min(trail.length, 26);
      c.lineWidth = 5;
      c.lineCap = 'round';
      for (let i = 1; i < trail.length; i++) {
        c.strokeStyle = `rgba(244,63,94,${0.5 * (1 - i / trail.length)})`;
        c.beginPath();
        c.moveTo(X(trail[i - 1]!.x, x) - 22, trail[i - 1]!.y);
        c.lineTo(X(trail[i]!.x, x) - 22, trail[i]!.y);
        c.stroke();
      }
      if (s.tick >= s.safe || Math.floor(time / 90) % 2) {
        c.save();
        c.translate(gx, gy);
        c.rotate(Math.max(-0.5, Math.min(0.5, s.vy / 200)));
        const wing = (d: string, fill: string) => {
          const q = new Path2D(d);
          c.fillStyle = fill;
          c.fill(q);
          c.strokeStyle = '#1e3a8a';
          c.lineWidth = 1.6;
          c.lineJoin = 'round';
          c.stroke(q);
        };
        wing('M-26,-14 L30,0 L-18,4 Z', '#ffffff');
        wing('M-18,4 L30,0 L-12,16 Z', '#fda4af');
        wing('M-18,4 L30,0 L-20,8 Z', '#e0e7ff');
        c.restore();
      }
      sparks.draw(c, dt, X(0, x) - X(0, old));
    },
    hud({ c, s }) {
      const course = sgCourse(s.seed, s.difficulty);
      const day = Math.min(1, s.x / course.goal);
      rr(c, 150, H - 20, 500, 8, 4, 'rgba(15,23,42,.35)');
      rr(c, 150, H - 20, 500 * day, 8, 4, '#fde047');
      text(c, '🪂', 150 + 500 * day, H - 18, 18);
      hud(c, `⭐ ${s.coins}   ${s.pts}`, s.streak >= 5 ? `× ${Math.min(5, 1 + Math.floor(s.streak / 5))}` : `${s.gate}/${course.gates.length}`, s.lives); // prettier-ignore
    },
  };
};

// ---------------------------------------------------------------- Festive Catch

const SEASONS = {
  winter: { sky: ['#1e3a8a', '#3b82f6', '#dbeafe'], ground: '#f8fafc', flake: '#ffffff' },
  lights: { sky: ['#1e1b4b', '#581c87', '#b45309'], ground: '#78350f', flake: '#fde047' },
  colours: { sky: ['#f472b6', '#fde68a', '#a7f3d0'], ground: '#65a30d', flake: '#f43f5e' },
  harvest: { sky: ['#fb923c', '#fde68a', '#fef9c3'], ground: '#a16207', flake: '#b45309' },
  newyear: { sky: ['#0f172a', '#312e81', '#be185d'], ground: '#1e293b', flake: '#38bdf8' },
} as const;
export const festiveCatchPainter = (): Painter<FestiveCatchState> => {
  const X = (v: number) => (v / FC.w) * W;
  const Y = (v: number) => (v / FC.h) * H;
  let squash = 0;
  let banner: { text: string; sub: string; left: number } | null = null;
  return {
    label: 'Festive Catch',
    scene: 'festivecatch',
    mood: 'happy',
    keys: { ArrowLeft: KEY.left, a: KEY.left, ArrowRight: KEY.right, d: KEY.right },
    pad: [
      ['◀', 'Left', KEY.left, 'left'],
      ['▶', 'Right', KEY.right, 'right'],
    ],
    // The basket goes to the finger (or the held mouse) and stops there.
    point: (at) => ({
      to: Math.max(0, Math.min(FC.w, Math.round(((at.x / W) * FC.w) / 100) * 100)),
    }),
    lift: { to: null },
    fx(e, sp, s) {
      const x = X(e.x);
      const y = Y(e.y);
      if (e.k === 'coin' || e.k === 'gem') {
        squash = 1;
        sp.burst(x, y, e.k === 'gem' ? GOLD : ['#fff', '#fde68a', '#fb7185'], e.k === 'gem' ? 20 : 8, 120); // prettier-ignore
        const n = (e.k === 'gem' ? 50 : 10) * fcTimes(s) * (s.double > s.tick ? 2 : 1) * (s.wave === FC.waves - 1 ? 2 : 1); // prettier-ignore
        sp.label(x, y - 24, e.k === 'gem' ? `Wonderful! +${n}` : `+${n}`, e.k === 'gem' ? '#fde047' : '#fff'); // prettier-ignore
        if (s.streak > 0 && s.streak % 6 === 0 && s.streak <= 24)
          banner = { text: `Points ×${fcTimes(s)}`, sub: `${s.streak} in a row`, left: 900 };
      } else if (e.k === 'hurt') (sp.burst(x, y, RED, 20), sp.label(x, y - 20, 'Ouch!', '#fecdd3'));
      else if (e.k === 'heart') sp.label(x, y - 20, 'Extra life!', '#fecdd3');
      else if (e.k === 'block') sp.label(x, y - 20, 'Blocked!', '#bae6fd');
      else if (e.k in FC_POWERS)
        sp.label(x, y - 20, `${FC_POWERS[e.k as FcPower].title}!`, '#a7f3d0');
      else if (e.k === 'miss') sp.burst(x, y, ['#94a3b8'], 5, 70);
      else if (e.k === 'clean') banner = { text: 'Clean wave!', sub: '+100', left: 1300 };
      else if (e.k === 'wave')
        banner =
          s.wave === FC.waves - 1
            ? { text: 'Bonus wave!', sub: 'Everything pays double', left: 1900 }
            : { text: `Wave ${s.wave + 1}`, sub: 'Faster now', left: 1600 };
      else if (e.k === 'stage') sp.burst(W / 2, 200, ['#fde047', '#f472b6', '#38bdf8', '#4ade80'], 50, 340); // prettier-ignore
    },
    hud({ c, s, dt }) {
      const theme = FESTIVE_THEMES.find((t) => t.id === s.theme)!;
      const seen = s.caught + s.missed;
      const pct = seen ? fcPct(s) : 100;
      const goal = fcTarget(s.difficulty);
      hud(c, `${theme.emoji} ${s.caught}   ${s.pts}${fcTimes(s) > 1 ? `  ×${fcTimes(s)}` : ''}`, `Wave ${Math.min(FC.waves, s.wave + 1)}/${FC.waves}   ${pct}%`, s.lives); // prettier-ignore
      // How much you caught against how much you need.
      rr(c, W - 172, 52, 160, 8, 4, 'rgba(15,23,42,.55)');
      rr(c, W - 172, 52, 1.6 * pct, 8, 4, pct >= goal ? '#4ade80' : '#fb923c');
      rr(c, W - 173 + 1.6 * goal, 48, 3, 16, 1.5, '#fff');
      let px = 14;
      for (const id of ['magnet', 'slow', 'double'] as const) {
        const left = s[id] - s.tick;
        if (left <= 0) continue;
        rr(c, px, 54, 62, 30, 15, 'rgba(15,23,42,.6)');
        text(
          c,
          FC_POWERS[id].emoji,
          px + (id === 'double' ? 24 : 17),
          69,
          id === 'double' ? 13 : 16,
        );
        rr(c, px + 34, 66, 22, 6, 3, 'rgba(255,255,255,.25)');
        rr(c, px + 34, 66, (22 * left) / FC_POWERS[id].ticks, 6, 3, '#fde047');
        px += 68;
      }
      if (banner && (banner.left -= dt) > 0) {
        c.globalAlpha = Math.min(1, banner.left / 300);
        c.lineWidth = 8;
        c.lineJoin = 'round';
        c.strokeStyle = 'rgba(15,23,42,.55)';
        c.font = '900 46px system-ui,sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.strokeText(banner.text, W / 2, 170);
        text(c, banner.text, W / 2, 170, 46, '#fff', 'center', 900);
        text(c, banner.sub, W / 2, 210, 20, '#fde68a');
        c.globalAlpha = 1;
      }
    },
    draw({ c, s, p, k, dt, time, sparks }) {
      const L = SEASONS[s.theme];
      const theme = FESTIVE_THEMES.find((t) => t.id === s.theme)!;
      sky(c, [...L.sky]);
      if (s.theme === 'lights' || s.theme === 'newyear') {
        // A string of lights.
        c.strokeStyle = 'rgba(255,255,255,.35)';
        c.lineWidth = 2;
        c.beginPath();
        for (let i = 0; i <= 20; i++) c.lineTo(i * 40, 58 + Math.sin(i * 0.9) * 12);
        c.stroke();
        for (let i = 0; i <= 20; i++) {
          const on = Math.floor(time / 400 + i) % 3 === 0;
          const fill = ['#fde047', '#f472b6', '#38bdf8', '#4ade80'][i % 4]!;
          if (on) disc(c, i * 40, 64 + Math.sin(i * 0.9) * 12, 12, `${fill}55`);
          disc(c, i * 40, 64 + Math.sin(i * 0.9) * 12, 5, fill);
        }
      } else for (let i = 0; i < 4; i++) cloud(c, ((i * 240 + time / 60) % 960) - 100, 80 + (i % 2) * 50, 1, 'rgba(255,255,255,.5)'); // prettier-ignore
      hills(c, 100, 440, 140, `${L.ground}99`);
      // Drifting snow, sparks, petals or leaves.
      for (let i = 0; i < 34; i++) {
        const y = (i * 71 + (time / 1000) * (22 + (i % 5) * 9)) % (H + 20);
        const x = (i * 137 + Math.sin(time / 900 + i) * 24 + W) % W;
        c.globalAlpha = 0.55;
        disc(c, x, y - 10, 1.5 + (i % 3), L.flake);
        c.globalAlpha = 1;
      }
      c.fillStyle = L.ground;
      c.fillRect(0, Y(FC.floor) + 34, W, H);
      const items = fcItems(s.seed, s.difficulty);
      const fall = lerp(p.fall, s.fall, k);
      for (let i = s.next; i < items.length && items[i]!.at <= fall; i++) {
        if (s.done.includes(i)) continue;
        const o = items[i]!;
        const at = fcAt(o, fall, fcPull(s));
        const x = X(at.x);
        const y = Y(at.y);
        if (o.kind === 'best') disc(c, x, y, 28 + Math.sin(time / 120) * 3, 'rgba(253,224,71,.35)');
        if (o.kind === 'bad') disc(c, x, y, 24, 'rgba(15,23,42,.45)');
        const power = o.kind in FC_POWERS ? FC_POWERS[o.kind as FcPower] : null;
        if (power) disc(c, x, y, 26 + Math.sin(time / 120) * 2, 'rgba(56,189,248,.75)');
        c.save();
        c.translate(x, y);
        c.rotate(Math.sin(time / 300 + i) * 0.3);
        text(c, power ? power.emoji : o.kind === 'heart' ? '❤️' : o.kind === 'best' ? theme.best : o.kind === 'bad' ? theme.bad : theme.good[o.look]!, 0, 0, power ? (o.kind === 'double' ? 18 : 28) : 36); // prettier-ignore
        c.restore();
      }
      // The basket.
      const bx = X(lerp(p.x, s.x, k));
      const by = Y(FC.floor);
      const bw = X(FC.basket);
      squash = Math.max(0, squash - dt / 160);
      c.save();
      c.translate(bx, by + 34);
      c.rotate((s.vx / 230) * 0.12);
      c.scale(1 + squash * 0.1, 1 - squash * 0.14);
      c.strokeStyle = '#92400e';
      c.lineWidth = 5;
      c.beginPath();
      c.arc(0, -36, bw / 2 - 5, Math.PI, 0);
      c.stroke();
      c.fillStyle = '#d97706';
      c.beginPath();
      c.moveTo(-bw / 2, -40);
      c.lineTo(bw / 2, -40);
      c.lineTo(bw / 2 - 11, 0);
      c.lineTo(-bw / 2 + 11, 0);
      c.fill();
      c.strokeStyle = '#92400e';
      c.lineWidth = 2;
      for (let q = 1; q < 4; q++) {
        c.beginPath();
        c.moveTo(-bw / 2 + q * 3, -40 + q * 10);
        c.lineTo(bw / 2 - q * 3, -40 + q * 10);
        c.stroke();
      }
      for (let q = -4; q <= 4; q++) {
        c.beginPath();
        c.moveTo(q * 11, -38);
        c.lineTo(q * 9, -2);
        c.stroke();
      }
      rr(c, -bw / 2 - 3, -44, bw + 6, 9, 4.5, '#b45309');
      rr(c, -10, -34, 20, 14, 5, '#e11d48');
      c.restore();
      sparks.draw(c, dt);
      if (s.shield) {
        disc(c, bx, by + 6, 64, 'rgba(56,189,248,.18)');
        c.strokeStyle = 'rgba(125,211,252,.8)';
        c.lineWidth = 3;
        c.stroke();
      }
    },
  };
};

// ---------------------------------------------------------------- Treasure Dive

export const treasureDivePainter = (): Painter<TreasureDiveState> => {
  const T = W / TD.w; // pixels per tile
  const P = (v: number) => (v / TILE) * T;
  let cam = 0;
  return {
    label: 'Treasure Dive',
    scene: 'world',
    say: say({ gem: 'Treasure!', air: 'Air!' }),
    keys: ARROWS,
    pad: [...LEFT_RIGHT, ['▲', 'Up', KEY.up, 'right'], ['▼', 'Down', KEY.down, 'right']],
    fx(e, sp) {
      const x = P(e.x);
      const y = P(e.y) - cam;
      if (e.k === 'gem') (sp.burst(x, y, GOLD, 22), sp.label(x, y - 20, 'Treasure!'));
      else if (e.k === 'air')
        (sp.burst(x, y, ['#bae6fd', '#fff'], 16), sp.label(x, y - 20, 'Air!')); // prettier-ignore
      else if (e.k === 'hurt') sp.burst(x, y, RED, 18);
    },
    draw({ c, s, p, k, dt, time, tick, sparks }) {
      const near = Math.abs(p.y - s.y) < 2000;
      const x = P(near ? lerp(p.x, s.x, k) : s.x);
      const y = P(near ? lerp(p.y, s.y, k) : s.y);
      const course = tdCourse(s.seed, s.difficulty);
      const old = cam;
      cam = Math.max(0, Math.min(TD.h * T - H, y - H * 0.45));
      const sea = TD.sea * T - 18;
      const deep = Math.min(1, cam / (TD.h * T - H));
      sky(c, ['#7dd3fc', '#e0f2fe']);
      cloud(c, 120, 40 - cam, 1);
      cloud(c, 560, 60 - cam, 1.2);
      const g = c.createLinearGradient(0, 0, 0, H);
      const mix = (a: number[], b: number[], q: number) => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i]!, q))).join(',')})`; // prettier-ignore
      g.addColorStop(0, mix([14, 165, 233], [12, 35, 80], deep));
      g.addColorStop(1, mix([3, 105, 161], [8, 15, 45], deep));
      c.fillStyle = g;
      c.fillRect(0, Math.max(0, sea - cam), W, H);
      // Light from above.
      c.globalAlpha = 0.12 * (1 - deep);
      c.fillStyle = '#fff';
      for (let i = 0; i < 5; i++) {
        c.beginPath();
        c.moveTo(i * 180 + 40, sea - cam);
        c.lineTo(i * 180 + 90, sea - cam);
        c.lineTo(i * 180 + 10 + Math.sin(time / 1400 + i) * 40, H);
        c.lineTo(i * 180 - 90 + Math.sin(time / 1400 + i) * 40, H);
        c.fill();
      }
      c.globalAlpha = 1;
      c.save();
      c.translate(0, -cam);
      // Surface and the boat.
      c.fillStyle = 'rgba(255,255,255,.55)';
      c.beginPath();
      for (let q = 0; q <= W; q += 16) c.lineTo(q, sea + Math.sin(q / 40 + time / 400) * 4);
      for (let q = W; q >= 0; q -= 16) c.lineTo(q, sea + 5 + Math.sin(q / 40 + time / 400) * 4);
      c.fill();
      const by = sea - 4 + Math.sin(time / 500) * 4;
      c.fillStyle = '#b45309';
      c.beginPath();
      c.moveTo(340, by - 26);
      c.lineTo(470, by - 26);
      c.quadraticCurveTo(458, by + 8, 430, by + 8);
      c.lineTo(372, by + 8);
      c.quadraticCurveTo(350, by + 8, 340, by - 26);
      c.fill();
      rr(c, 338, by - 32, 134, 8, 4, '#fef3c7');
      rr(c, 402, by - 100, 5, 70, 2, '#78350f');
      c.fillStyle = s.got.length >= course.need ? '#22c55e' : '#f43f5e';
      c.beginPath();
      c.moveTo(407, by - 98);
      c.quadraticCurveTo(440, by - 90 + Math.sin(time / 200) * 4, 456, by - 78);
      c.lineTo(407, by - 62);
      c.fill();
      const from = Math.max(TD.sea, Math.floor(cam / T));
      for (let row = from; row < Math.min(TD.h, from + 12); row++)
        for (let col = 0; col < TD.w; col++) {
          if (!course.rock[row * TD.w + col]) continue;
          const rx = col * T;
          const ry = row * T;
          c.fillStyle = (col * 7 + row * 5) % 3 ? '#475569' : '#3f4c61';
          c.fillRect(rx, ry, T + 0.5, T + 0.5);
          disc(c, rx + 14 + ((col * 11) % 20), ry + 20 + ((row * 7) % 14), 5, 'rgba(15,23,42,.25)');
          if (!course.rock[(row - 1) * TD.w + col]) {
            rr(c, rx, ry, T + 0.5, 9, 4, '#f59e0b');
            if ((col * 3 + row) % 4 === 0) {
              // Weed that sways.
              c.strokeStyle = ['#22c55e', '#f472b6', '#a78bfa'][(col + row) % 3]!;
              c.lineWidth = 5;
              c.lineCap = 'round';
              for (let q = 0; q < 3; q++) {
                c.beginPath();
                c.moveTo(rx + 12 + q * 11, ry);
                c.quadraticCurveTo(rx + 12 + q * 11, ry - 14, rx + 12 + q * 11 + Math.sin(time / 500 + q + col) * 8, ry - 26 - q * 4); // prettier-ignore
                c.stroke();
              }
            }
          }
        }
      course.chests.forEach((o, i) => {
        if (s.got.includes(i)) return;
        const cx = P(o.x);
        const cy = P(o.y) + 8;
        disc(c, cx, cy, 34 + Math.sin(time / 300 + i) * 3, 'rgba(253,224,71,.18)');
        rr(c, cx - 19, cy - 6, 38, 22, 4, '#92400e');
        c.fillStyle = '#b45309';
        c.beginPath();
        c.ellipse(cx, cy - 6, 19, 12, 0, Math.PI, 0);
        c.fill();
        c.fillStyle = '#fde047';
        c.fillRect(cx - 19, cy - 8, 38, 4);
        rr(c, cx - 4, cy - 9, 8, 11, 2, '#fde047');
      });
      course.air.forEach((o, i) => {
        const cx = P(o.x);
        const cy = P(o.y) + 12;
        rr(c, cx - 14, cy, 28, 14, 6, s.used.includes(i) ? '#64748b' : '#0ea5e9');
        if (s.used.includes(i)) return;
        for (let q = 0; q < 4; q++) {
          const up = (time / 14 + q * 24) % 90;
          c.globalAlpha = 1 - up / 90;
          disc(c, cx + Math.sin(up / 9 + q) * 7, cy - up, 5 + (q % 2) * 3, 'rgba(224,242,254,.85)');
        }
        c.globalAlpha = 1;
      });
      for (const j of course.jelly) {
        const jx = P(j.x + sweep(j.span, j.v, Math.floor(tick), j.phase));
        const jy = P(j.y) + Math.sin(time / 300) * 3;
        disc(c, jx, jy, 32, 'rgba(240,171,252,.18)');
        c.strokeStyle = '#f0abfc';
        c.lineWidth = 3;
        for (let q = -2; q <= 2; q++) {
          c.beginPath();
          c.moveTo(jx + q * 6, jy + 2);
          c.quadraticCurveTo(
            jx + q * 6 + Math.sin(time / 160 + q) * 5,
            jy + 14,
            jx + q * 7,
            jy + 27,
          );
          c.stroke();
        }
        c.fillStyle = '#e879f9';
        c.beginPath();
        c.ellipse(jx, jy + 3, 18, 18, 0, Math.PI, 0);
        c.fill();
        disc(c, jx - 6, jy - 4, 2.4, '#4a044e');
        disc(c, jx + 6, jy - 4, 2.4, '#4a044e');
      }
      // The diver.
      if (s.tick >= s.safe || Math.floor(time / 90) % 2) {
        c.save();
        c.translate(x, y);
        c.scale(s.face, 1);
        c.rotate(Math.max(-0.7, Math.min(0.7, s.vy / 110)));
        const kick = Math.sin(time / 90) * (Math.abs(s.vx) + Math.abs(s.vy) > 10 ? 7 : 2);
        c.strokeStyle = '#0f172a';
        c.lineWidth = 5;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(-12, 2);
        c.lineTo(-24, 2 + kick);
        c.moveTo(-12, 5);
        c.lineTo(-24, 6 - kick);
        c.stroke();
        oval(c, -29, 2 + kick, 7, 3.5, '#facc15');
        oval(c, -29, 7 - kick, 7, 3.5, '#facc15');
        rr(c, -14, -13, 18, 8, 4, '#94a3b8');
        rr(c, -14, -6, 26, 14, 7, '#0f172a');
        rr(c, -8, -3, 14, 4, 2, '#22d3ee');
        disc(c, 15, -3, 9, '#e5ae86');
        rr(c, 13, -8, 12, 8, 4, '#22d3ee');
        c.strokeStyle = '#0f172a';
        c.lineWidth = 2;
        c.stroke();
        c.restore();
        for (let q = 0; q < 3; q++) {
          const up = (time / 12 + q * 30) % 90;
          c.globalAlpha = 0.7 * (1 - up / 90);
          disc(c, x + s.face * 20 + Math.sin(up / 8) * 4, y - 14 - up, 3 + q, '#e0f2fe');
        }
        c.globalAlpha = 1;
      }
      c.restore();
      sparks.draw(c, dt);
      void old;
    },
    hud({ c, s, time }) {
      const course = tdCourse(s.seed, s.difficulty);
      const air = Math.max(0, s.air / course.airTicks);
      rr(c, W - 34, 60, 18, 200, 9, 'rgba(15,23,42,.6)');
      rr(c, W - 31, 63 + 194 * (1 - air), 12, 194 * air, 6, air < 0.25 ? (Math.floor(time / 200) % 2 ? '#fb7185' : '#e11d48') : '#38bdf8'); // prettier-ignore
      text(c, '🫧', W - 25, 276, 18);
      if (s.got.length >= course.need && !s.over) {
        rr(c, W / 2 - 150, 60, 300, 40, 20, 'rgba(22,163,74,.9)');
        text(c, '⬆ Back to the boat!', W / 2, 80, 20);
      } else {
        // Points towards the nearest treasure that isn't on screen.
        const next = course.chests.filter((_, i) => !s.got.includes(i)).sort((a, b) => Math.abs(a.y - s.y) - Math.abs(b.y - s.y))[0]; // prettier-ignore
        const ny = next ? P(next.y) - Math.max(0, Math.min(TD.h * T - H, P(s.y) - H * 0.45)) : 0;
        if (next && (ny < 0 || ny > H)) text(c, ny < 0 ? '▲' : '▼', P(next.x), ny < 0 ? 62 : H - 22, 24, '#fde047'); // prettier-ignore
      }
      hud(c, `💰 ${s.got.length}/${course.need}   ${s.pts}`, `${Math.max(0, Math.round(s.y / TILE) - TD.sea)} m`, s.lives); // prettier-ignore
    },
  };
};

// ---------------------------------------------------------------- Hop Home

function frog(c: Ctx, x: number, y: number, size: number, turn: number, hop: number) {
  c.save();
  c.translate(x, y);
  c.rotate(turn);
  const k = (size / 40) * (1 + hop * 0.25);
  c.scale(k, k);
  const leg = hop * 7;
  c.strokeStyle = '#15803d';
  c.lineWidth = 5;
  c.lineCap = 'round';
  c.beginPath();
  for (const sx of [-1, 1]) {
    c.moveTo(sx * 8, 7);
    c.lineTo(sx * 15, 11 + leg);
    c.moveTo(sx * 8, -5);
    c.lineTo(sx * 14, -10 - leg / 2);
  }
  c.stroke();
  oval(c, 0, 1, 12, 14, '#22c55e');
  oval(c, 0, 4, 7, 8, '#86efac');
  for (const sx of [-1, 1]) {
    disc(c, sx * 6, -11, 5, '#22c55e');
    disc(c, sx * 6, -12, 3.4, '#fff');
    disc(c, sx * 6, -13, 1.8, '#0f172a');
  }
  c.restore();
}
export const hopHomePainter = (): Painter<HopHomeState> => {
  const RH = H / HH.h; // a row
  const CW = W / HH.w; // a column
  const P = (v: number) => (v / TILE) * CW;
  const Y = (row: number) => H - (row + 0.5) * RH;
  let hop = 0;
  let sx = -1;
  let sy = -1;
  let at = '';
  return {
    label: 'Hop Home',
    scene: 'world',
    say: say({ coin: '+30', hurt: 'Splat!', stage: 'Home!' }),
    keys: { ...ARROWS },
    pad: [
      ...LEFT_RIGHT,
      ['▼', 'Back', KEY.down, 'right'],
      ['▲ Hop', 'Hop forward', KEY.up, 'right', true],
    ],
    tap: (bit) => ({ hop: bit === KEY.left ? 'left' : bit === KEY.right ? 'right' : bit === KEY.down ? 'down' : 'up' }), // prettier-ignore
    swipe: true,
    fx(e, sp) {
      const x = P(e.x);
      const y = Y(e.y / TILE);
      if (e.k === 'coin') (sp.burst(x, y, GOLD, 10), sp.label(x, y - 14, '+30'));
      else if (e.k === 'hurt') (sp.burst(x, y, RED, 18), sp.label(x, y - 16, 'Splat!'));
      else if (e.k === 'stage') (sp.burst(x, y, ['#4ade80', '#fde047', '#fff'], 30, 240), sp.label(x, y + 30, 'Home!')); // prettier-ignore
    },
    draw({ c, s, dt, time, tick, sparks }) {
      const lanes = hhLanes(s.seed, s.difficulty, s.lap);
      const now = Math.floor(tick);
      lanes.forEach((l, row) => {
        const y = H - (row + 1) * RH;
        if (l.kind === 'road') {
          c.fillStyle = '#334155';
          c.fillRect(0, y, W, RH + 1);
          c.fillStyle = 'rgba(253,224,71,.55)';
          if (lanes[row + 1]?.kind === 'road')
            for (let q = 0; q < 14; q++) c.fillRect(q * 62 + 8, y - 1.5, 30, 3);
        } else if (l.kind === 'river') {
          c.fillStyle = row % 2 ? '#0284c7' : '#0369a1';
          c.fillRect(0, y, W, RH + 1);
          c.strokeStyle = 'rgba(255,255,255,.25)';
          c.lineWidth = 2;
          for (let q = 0; q < 9; q++) {
            const x = (((q * 100 + (time / 1000) * l.v * 0.9) % 900) + 900) % 900 - 50; // prettier-ignore
            c.beginPath();
            c.arc(x, y + RH * 0.62, 12, Math.PI * 1.15, Math.PI * 1.85);
            c.stroke();
          }
        } else {
          c.fillStyle = l.kind === 'home' ? '#166534' : row % 2 ? '#4ade80' : '#22c55e';
          c.fillRect(0, y, W, RH + 1);
          if (l.kind === 'grass')
            for (let q = 0; q < 13; q++) text(c, ['🌼', '🌱', '🍀', ''][(q * 5 + row) % 4]!, q * CW + 14, y + RH * 0.6, 12); // prettier-ignore
        }
        if (l.kind === 'home') {
          for (let q = 0; q < HH.w; q++) if (!HH_HOMES.includes(q as never)) (disc(c, q * CW + CW * 0.3, y + RH * 0.5, 17, '#15803d'), disc(c, q * CW + CW * 0.75, y + RH * 0.45, 16, '#14532d')); // prettier-ignore
          HH_HOMES.forEach((h, i) => {
            rr(c, h * CW + 6, y + 3, CW - 12, RH - 3, 8, '#fef3c7');
            c.strokeStyle = '#b45309';
            c.lineWidth = 3;
            c.stroke();
            if (s.homes.includes(i)) frog(c, h * CW + CW / 2, y + RH * 0.55, 26, 0, 0);
            else {
              c.globalAlpha = 0.6 + Math.sin(time / 250) * 0.3;
              text(c, '🏠', h * CW + CW / 2, y + RH * 0.55, 22);
              c.globalAlpha = 1;
            }
          });
        }
        for (const [i, x] of hhThings(l, now).entries()) {
          const px = P(x);
          const len = l.len * CW;
          if (l.kind === 'river') {
            rr(c, px, y + 6, len, RH - 12, 13, '#92400e');
            rr(c, px + 3, y + 9, len - 6, 6, 3, '#b45309');
            c.strokeStyle = '#78350f';
            c.lineWidth = 2;
            for (let q = 30; q < len - 14; q += 46) {
              c.beginPath();
              c.moveTo(px + q, y + RH / 2 + 4);
              c.lineTo(px + q + 22, y + RH / 2 + 4);
              c.stroke();
            }
            disc(c, px + len - 11, y + RH / 2, 9, '#d6a56b');
            disc(c, px + len - 11, y + RH / 2, 4, '#92400e');
          } else {
            const fill = ['#ef4444', '#3b82f6', '#f59e0b', '#a855f7', '#14b8a6'][
              (row * 3 + i) % 5
            ]!;
            const w = len - 6;
            const face = l.v > 0 ? 1 : -1;
            c.save();
            c.translate(px + len / 2, y + RH / 2);
            c.scale(face, 1);
            rr(c, -w / 2 + 6, -RH / 2 + 4, 11, 5, 2, '#0f172a');
            rr(c, w / 2 - 18, -RH / 2 + 4, 11, 5, 2, '#0f172a');
            rr(c, -w / 2 + 6, RH / 2 - 9, 11, 5, 2, '#0f172a');
            rr(c, w / 2 - 18, RH / 2 - 9, 11, 5, 2, '#0f172a');
            rr(c, -w / 2, -RH / 2 + 7, w, RH - 14, 9, fill);
            rr(c, w / 2 - 24, -RH / 2 + 10, 10, RH - 20, 4, 'rgba(224,242,254,.9)');
            rr(
              c,
              -w / 2 + 8,
              -RH / 2 + 11,
              Math.max(6, w - 40),
              RH - 22,
              5,
              'rgba(255,255,255,.25)',
            );
            disc(c, w / 2 - 3, -7, 3, '#fef08a');
            disc(c, w / 2 - 3, 7, 3, '#fef08a');
            c.restore();
          }
        }
        l.coins.forEach((col, i) => {
          if (l.coins.indexOf(col) === i && !s.got.includes(s.lap * 1000 + row * 20 + col))
            coin(c, col * CW + CW / 2, y + RH / 2, time, 11);
        });
      });
      // The frog glides from tile to tile.
      const tx = P(s.x);
      const ty = Y(s.row);
      const key = `${s.lap}.${s.lives}`;
      if (sx < 0 || at !== key) (sx = tx, sy = ty, at = key); // prettier-ignore
      const pull = Math.min(1, dt / 45);
      hop = Math.min(1, (Math.abs(tx - sx) + Math.abs(ty - sy)) / 30);
      sx = lanes[s.row]!.kind === 'river' && Math.abs(ty - sy) < 2 ? tx : lerp(sx, tx, pull);
      sy = lerp(sy, ty, pull);
      const turn = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[s.face];
      oval(c, sx, sy + 13, 13, 5, 'rgba(15,23,42,.3)');
      frog(c, sx, sy - hop * 9, 36, turn, hop);
      sparks.draw(c, dt);
    },
    hud({ c, s }) {
      const left = tickSecs(hhTime(s.difficulty) - (s.tick - s.from));
      hud(c, `🐸 ${s.homes.length}/${HH.laps}   ${s.pts}`, `⏱ ${left}`, s.lives, H - 46);
    },
  };
};
