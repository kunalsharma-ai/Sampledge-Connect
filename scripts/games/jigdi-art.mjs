#!/usr/bin/env node
/**
 * Draws the Jigdi picture packs (docs/games-hub.md → Jigdi). Every picture is original art made
 * in code here (no downloaded images), rendered once to:
 *   apps/web/public/games/jigdi/<id>.webp   (1200×900, loaded lazily per puzzle)
 *   apps/web/public/games/jigdi/thumbs/<id>.webp (320×240)
 *   apps/mobile/assets/games/jigdi/<id>.jpg (1200×900)
 * Run: node scripts/games/jigdi-art.mjs   (needs packages/contracts built for the list of ids)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const req = createRequire(path.join(root, 'packages/contracts/package.json'));
const { Resvg } = req('@resvg/resvg-js');
const sharp = (await import(process.env.SHARP_MODULE ?? 'sharp')).default;
const { JIGDI_ART } = await import(path.join(root, 'packages/contracts/dist/index.js'));

const W = 1200;
const H = 900;
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const f = (n) => Math.round(n * 10) / 10;
const lin = (id, stops, x2 = 0, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops
    .map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`)
    .join('')}</linearGradient>`;
const rad = (id, stops, cx = 0.5, cy = 0.5, r = 0.5) =>
  `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops
    .map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`)
    .join('')}</radialGradient>`;
/** resvg reads only whole-number hsl(), so colours are written as hex. */
const hslHex = (h, s, l) => {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const c = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return `#${[c(0), c(8), c(4)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
const svg = (defs, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs>${body}</svg>`;
/** A jagged ridge from x=0 to W around height y. */
const ridge = (r, y, amp, steps, fill, extra = '') => {
  let d = `M0,${H} L0,${y}`;
  for (let i = 1; i <= steps; i++) d += ` L${f((i / steps) * W)},${f(y + (r() - 0.5) * amp * 2)}`;
  return `<path d="${d} L${W},${H} Z" fill="${fill}" ${extra}/>`;
};
const wave = (y, amp, len, phase, fill, extra = '') => {
  let d = `M0,${H} L0,${y}`;
  for (let x = 0; x <= W; x += 20)
    d += ` L${x},${f(y + Math.sin((x / len) * Math.PI * 2 + phase) * amp)}`;
  return `<path d="${d} L${W},${H} Z" fill="${fill}" ${extra}/>`;
};
const stars = (r, n, maxY = H, color = '#fff') =>
  Array.from({ length: n }, () => {
    const s = r() * 2.2 + 0.4;
    return `<circle cx="${f(r() * W)}" cy="${f(r() * maxY)}" r="${f(s)}" fill="${color}" opacity="${f(0.3 + r() * 0.7)}"/>`;
  }).join('');
const pine = (x, y, h, c) =>
  `<path d="M${x},${y - h} L${x - h * 0.32},${y - h * 0.35} L${x - h * 0.16},${y - h * 0.35} L${x - h * 0.4},${y} L${x + h * 0.4},${y} L${x + h * 0.16},${y - h * 0.35} L${x + h * 0.32},${y - h * 0.35} Z" fill="${c}"/>`;
const cloud = (x, y, s, c = '#fff', o = 0.9) =>
  `<g fill="${c}" opacity="${o}"><ellipse cx="${x}" cy="${y}" rx="${60 * s}" ry="${26 * s}"/><ellipse cx="${x - 40 * s}" cy="${y + 6 * s}" rx="${42 * s}" ry="${20 * s}"/><ellipse cx="${x + 44 * s}" cy="${y + 8 * s}" rx="${46 * s}" ry="${18 * s}"/><ellipse cx="${x + 8 * s}" cy="${y - 18 * s}" rx="${36 * s}" ry="${24 * s}"/></g>`;

const ART = {
  'alpine-dawn'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sky)"/><circle cx="820" cy="300" r="90" fill="url(#sun)"/>`;
    b += cloud(260, 170, 1.4, '#FFE4E6', 0.8) + cloud(980, 120, 1, '#FED7AA', 0.7);
    b += ridge(r, 380, 70, 9, '#7C83C9');
    // Snowy peaks.
    const peaks = [
      [150, 300, 260],
      [480, 250, 300],
      [820, 330, 240],
      [1080, 270, 260],
    ];
    for (const [x, y, w] of peaks) {
      b += `<path d="M${x - w},620 L${x},${y} L${x + w},620 Z" fill="#4C5AA6"/>`;
      b += `<path d="M${x - w * 0.3},${y + 90} L${x},${y} L${x + w * 0.3},${y + 90} L${x + w * 0.12},${y + 70} L${x},${y + 100} L${x - w * 0.14},${y + 72} Z" fill="#F8FAFC"/>`;
    }
    b += ridge(r, 560, 30, 14, '#2F6B5E');
    for (let i = 0; i < 46; i++)
      b += pine(f(r() * W), f(620 + r() * 60), f(60 + r() * 70), i % 2 ? '#14532D' : '#166534');
    b += `<rect y="660" width="${W}" height="240" fill="url(#lake)"/>`;
    for (let i = 0; i < 40; i++)
      b += `<rect x="${f(r() * W)}" y="${f(680 + r() * 200)}" width="${f(40 + r() * 120)}" height="2" fill="#fff" opacity="${f(0.15 + r() * 0.3)}"/>`;
    b += `<path d="M0,900 L0,820 Q200,780 380,830 T760,820 T1200,800 L1200,900 Z" fill="#3F2A1D"/>`;
    for (let i = 0; i < 30; i++)
      b += `<circle cx="${f(r() * W)}" cy="${f(845 + r() * 50)}" r="${f(3 + r() * 6)}" fill="${['#FDE047', '#F472B6', '#FFFFFF', '#A78BFA'][i % 4]}"/>`;
    return svg(
      lin('sky', ['#FDA4AF', '#FDBA74', '#FDE68A', '#BAE6FD']) +
        rad('sun', [
          [0, '#FFFBEB'],
          [0.6, '#FDE68A'],
          [1, '#FDBA74', 0],
        ]) +
        lin('lake', ['#60A5FA', '#1E3A8A']),
      b,
    );
  },
  'lotus-lake'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#water)"/>`;
    for (let i = 0; i < 70; i++)
      b += `<ellipse cx="${f(r() * W)}" cy="${f(r() * H)}" rx="${f(30 + r() * 80)}" ry="${f(6 + r() * 10)}" fill="none" stroke="#A5F3FC" stroke-opacity="${f(0.15 + r() * 0.3)}" stroke-width="2"/>`;
    for (let i = 0; i < 26; i++) {
      const x = r() * W;
      const y = r() * H;
      const s = 40 + r() * 70;
      const a = r() * 360;
      b += `<g transform="translate(${f(x)},${f(y)}) rotate(${f(a)})"><path d="M0,0 L${f(s)},-8 A${f(s)},${f(s * 0.8)} 0 1 1 ${f(s)},8 Z" fill="${['#15803D', '#16A34A', '#22C55E'][i % 3]}"/><path d="M0,0 L${f(s * 0.9)},0" stroke="#14532D" stroke-width="2"/></g>`;
    }
    for (let i = 0; i < 9; i++) {
      const x = 80 + r() * (W - 160);
      const y = 80 + r() * (H - 160);
      let petals = '';
      for (let k = 0; k < 10; k++)
        petals += `<ellipse cx="0" cy="-34" rx="14" ry="36" transform="rotate(${k * 36})" fill="url(#petal)"/>`;
      for (let k = 0; k < 6; k++)
        petals += `<ellipse cx="0" cy="-22" rx="10" ry="24" transform="rotate(${k * 60 + 30})" fill="#FBCFE8"/>`;
      b += `<g transform="translate(${f(x)},${f(y)}) scale(${f(0.8 + r() * 0.7)})">${petals}<circle r="12" fill="#FACC15"/></g>`;
    }
    for (let i = 0; i < 4; i++) {
      const x = r() * W;
      const y = r() * H * 0.8;
      b += `<g transform="translate(${f(x)},${f(y)}) rotate(${f(r() * 60 - 30)})"><rect x="-3" y="-30" width="6" height="60" rx="3" fill="#1E40AF"/><ellipse cx="-18" cy="-14" rx="18" ry="6" fill="#BFDBFE" opacity=".8"/><ellipse cx="18" cy="-14" rx="18" ry="6" fill="#BFDBFE" opacity=".8"/><ellipse cx="-16" cy="-2" rx="15" ry="5" fill="#BFDBFE" opacity=".8"/><ellipse cx="16" cy="-2" rx="15" ry="5" fill="#BFDBFE" opacity=".8"/></g>`;
    }
    return svg(
      lin('water', ['#0E7490', '#155E75', '#164E63'], 1, 1) + lin('petal', ['#F9A8D4', '#DB2777']),
      b,
    );
  },
  'autumn-woods'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sky)"/>`;
    b += ridge(r, 420, 40, 10, '#FDBA74', 'opacity=".6"');
    const colors = ['#EA580C', '#F59E0B', '#DC2626', '#FACC15', '#B45309', '#F97316'];
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < 14; i++) {
        const x = r() * W;
        const base = 520 + layer * 90;
        const h = 160 + r() * 140;
        b += `<rect x="${f(x - 7)}" y="${f(base - h * 0.5)}" width="14" height="${f(h * 0.5 + 40)}" fill="#57351E"/>`;
        for (let k = 0; k < 7; k++)
          b += `<circle cx="${f(x + (r() - 0.5) * 120)}" cy="${f(base - h * 0.55 + (r() - 0.5) * 110)}" r="${f(36 + r() * 40)}" fill="${colors[Math.floor(r() * colors.length)]}" opacity="${f(0.75 + r() * 0.25)}"/>`;
      }
    }
    b += `<path d="M520,900 C560,760 620,700 600,600 L640,600 C680,700 760,780 820,900 Z" fill="#D6B48A"/>`;
    for (let i = 0; i < 160; i++) {
      const x = r() * W;
      const y = 640 + r() * 260;
      b += `<ellipse cx="${f(x)}" cy="${f(y)}" rx="7" ry="3.5" transform="rotate(${f(r() * 180)} ${f(x)} ${f(y)})" fill="${colors[i % colors.length]}"/>`;
    }
    return svg(lin('sky', ['#FEF3C7', '#FED7AA', '#FCA5A5']), b);
  },
  'coral-reef'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sea)"/>`;
    for (let i = 0; i < 8; i++)
      b += `<path d="M${f(100 + i * 150)},0 L${f(160 + i * 150)},0 L${f(300 + i * 120)},700 L${f(240 + i * 120)},700 Z" fill="#fff" opacity=".06"/>`;
    b += `<path d="M0,900 L0,760 Q300,700 600,770 T1200,740 L1200,900 Z" fill="#FCD34D"/>`;
    const coral = ['#F43F5E', '#FB923C', '#C026D3', '#F472B6', '#FACC15'];
    for (let i = 0; i < 16; i++) {
      const x = r() * W;
      const y = 760 + r() * 80;
      const c = coral[i % coral.length];
      const branch = (x0, y0, len, ang, depth) => {
        if (depth === 0) return '';
        const x1 = x0 + Math.cos(ang) * len;
        const y1 = y0 + Math.sin(ang) * len;
        return (
          `<path d="M${f(x0)},${f(y0)} L${f(x1)},${f(y1)}" stroke="${c}" stroke-width="${depth * 5}" stroke-linecap="round"/>` +
          branch(x1, y1, len * 0.75, ang - 0.4 - r() * 0.3, depth - 1) +
          branch(x1, y1, len * 0.75, ang + 0.4 + r() * 0.3, depth - 1)
        );
      };
      b += branch(x, y, 60 + r() * 40, -Math.PI / 2, 4);
    }
    const fish = ['#F97316', '#FACC15', '#22D3EE', '#A3E635', '#F43F5E', '#818CF8'];
    for (let i = 0; i < 22; i++) {
      const x = r() * W;
      const y = 80 + r() * 560;
      const s = 0.6 + r() * 1.1;
      const dir = r() < 0.5 ? 1 : -1;
      const c = fish[i % fish.length];
      b += `<g transform="translate(${f(x)},${f(y)}) scale(${f(s * dir)},${f(s)})"><path d="M-30,0 Q0,-26 30,0 Q0,26 -30,0 Z" fill="${c}"/><path d="M-28,0 L-52,-16 L-52,16 Z" fill="${c}"/><path d="M-6,-18 L2,0 L-6,18" stroke="#fff" stroke-width="5" fill="none" opacity=".8"/><circle cx="18" cy="-4" r="4" fill="#0F172A"/></g>`;
    }
    for (let i = 0; i < 40; i++)
      b += `<circle cx="${f(r() * W)}" cy="${f(r() * 700)}" r="${f(3 + r() * 9)}" fill="none" stroke="#E0F2FE" stroke-width="2" opacity=".6"/>`;
    return svg(lin('sea', ['#22D3EE', '#0284C7', '#1E3A8A']), b);
  },
  lighthouse(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sky)"/><circle cx="300" cy="420" r="110" fill="#FDE68A" opacity=".9"/>`;
    b += cloud(700, 160, 1.6, '#FBCFE8', 0.7) + cloud(250, 220, 1.1, '#FED7AA', 0.7);
    b += `<path d="M820,330 L1200,230 L1200,330 Z" fill="#FEF9C3" opacity=".35"/><path d="M820,330 L380,250 L380,320 Z" fill="#FEF9C3" opacity=".25"/>`;
    b += `<path d="M640,900 L700,560 Q800,520 900,540 L1200,520 L1200,900 Z" fill="#44403C"/><path d="M700,560 Q800,520 900,540 L1200,520 L1200,580 L700,600 Z" fill="#65A30D"/>`;
    for (let k = 0; k < 6; k++)
      b += `<path d="M${780 + k * 2},${560 - k * 36} L${860 - k * 2},${560 - k * 36} L${856 - k * 2},${524 - k * 36} L${784 + k * 2},${524 - k * 36} Z" fill="${k % 2 ? '#F8FAFC' : '#DC2626'}"/>`;
    b += `<rect x="792" y="300" width="56" height="40" fill="#FEF08A"/><path d="M780,300 L820,262 L860,300 Z" fill="#1F2937"/><rect x="778" y="340" width="84" height="8" fill="#1F2937"/>`;
    b += `<rect y="600" width="${W}" height="300" fill="url(#sea)"/>`;
    for (let i = 0; i < 6; i++)
      b += wave(640 + i * 45, 8, 140 + i * 20, i, i % 2 ? '#0EA5E9' : '#0369A1', 'opacity=".45"');
    for (let i = 0; i < 8; i++) {
      const x = 100 + r() * 600;
      const y = 120 + r() * 200;
      b += `<path d="M${f(x - 14)},${f(y)} Q${f(x - 7)},${f(y - 8)} ${f(x)},${f(y)} Q${f(x + 7)},${f(y - 8)} ${f(x + 14)},${f(y)}" stroke="#1F2937" stroke-width="3" fill="none"/>`;
    }
    return svg(
      lin('sky', ['#7C3AED', '#EC4899', '#FB923C', '#FDE68A']) + lin('sea', ['#0EA5E9', '#082F49']),
      b,
    );
  },
  'tropical-bay'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sky)"/><circle cx="950" cy="160" r="70" fill="#FEF08A"/>`;
    b += cloud(300, 140, 1.3) + cloud(640, 90, 0.9) + cloud(1050, 260, 1);
    b += `<rect y="420" width="${W}" height="300" fill="url(#sea)"/>`;
    for (let i = 0; i < 30; i++)
      b += `<rect x="${f(r() * W)}" y="${f(440 + r() * 260)}" width="${f(30 + r() * 90)}" height="3" fill="#fff" opacity="${f(0.2 + r() * 0.4)}"/>`;
    for (let i = 0; i < 4; i++) {
      const x = 150 + r() * 900;
      const y = 470 + r() * 120;
      b += `<path d="M${f(x - 40)},${f(y)} L${f(x + 40)},${f(y)} L${f(x + 30)},${f(y + 16)} L${f(x - 30)},${f(y + 16)} Z" fill="#7C2D12"/><path d="M${f(x)},${f(y - 4)} L${f(x)},${f(y - 90)} L${f(x + 46)},${f(y - 10)} Z" fill="${['#F8FAFC', '#FB7185', '#FACC15', '#38BDF8'][i]}"/>`;
    }
    b += `<path d="M0,900 L0,680 Q400,620 800,700 T1200,660 L1200,900 Z" fill="#FDE68A"/><path d="M0,690 Q400,630 800,710 T1200,670" stroke="#fff" stroke-width="10" fill="none" opacity=".7"/>`;
    const palm = (x, y, h, lean) => {
      let p = `<path d="M${x},${y} Q${x + lean * 0.5},${y - h * 0.6} ${x + lean},${y - h}" stroke="#78350F" stroke-width="18" fill="none" stroke-linecap="round"/>`;
      const tx = x + lean;
      const ty = y - h;
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        p += `<path d="M${tx},${ty} Q${f(tx + Math.cos(a) * 80)},${f(ty + Math.sin(a) * 40 - 40)} ${f(tx + Math.cos(a) * 150)},${f(ty + Math.sin(a) * 60 + 20)}" stroke="${k % 2 ? '#15803D' : '#22C55E'}" stroke-width="22" fill="none" stroke-linecap="round"/>`;
      }
      return (
        p +
        `<circle cx="${tx}" cy="${ty + 10}" r="12" fill="#713F12"/><circle cx="${tx + 16}" cy="${ty + 14}" r="11" fill="#713F12"/>`
      );
    };
    b += palm(140, 860, 380, 90) + palm(1060, 840, 330, -70) + palm(930, 880, 260, -40);
    for (let i = 0; i < 12; i++)
      b += `<circle cx="${f(r() * W)}" cy="${f(760 + r() * 120)}" r="${f(5 + r() * 6)}" fill="${['#FB7185', '#F472B6', '#FFFFFF'][i % 3]}"/>`;
    return svg(
      lin('sky', ['#38BDF8', '#BAE6FD', '#FEF9C3']) + lin('sea', ['#2DD4BF', '#0891B2', '#155E75']),
      b,
    );
  },
  'neon-city'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(r, 90, 320)}<circle cx="980" cy="140" r="60" fill="#F5F3FF"/><circle cx="960" cy="128" r="60" fill="#312E81" opacity=".25"/>`;
    const neon = ['#F0ABFC', '#22D3EE', '#FDE047', '#FB7185', '#A3E635'];
    let x = 0;
    while (x < W) {
      const w = 70 + r() * 110;
      const h = 240 + r() * 420;
      const top = 700 - h;
      const c = ['#1E1B4B', '#312E81', '#3B0764', '#172554'][Math.floor(r() * 4)];
      b += `<rect x="${f(x)}" y="${f(top)}" width="${f(w - 6)}" height="${f(h)}" fill="${c}"/>`;
      for (let wy = top + 16; wy < 690; wy += 22)
        for (let wx = x + 10; wx < x + w - 20; wx += 18)
          if (r() < 0.55)
            b += `<rect x="${f(wx)}" y="${f(wy)}" width="9" height="12" fill="${r() < 0.8 ? '#FDE68A' : neon[Math.floor(r() * neon.length)]}" opacity="${f(0.5 + r() * 0.5)}"/>`;
      if (r() < 0.45)
        b += `<rect x="${f(x + 8)}" y="${f(top + 30 + r() * 100)}" width="${f(w - 24)}" height="22" rx="6" fill="none" stroke="${neon[Math.floor(r() * neon.length)]}" stroke-width="4"/>`;
      x += w;
    }
    b += `<rect y="700" width="${W}" height="200" fill="url(#ref)"/>`;
    for (let i = 0; i < 60; i++)
      b += `<rect x="${f(r() * W)}" y="${f(710 + r() * 180)}" width="${f(20 + r() * 80)}" height="3" fill="${neon[i % neon.length]}" opacity="${f(0.2 + r() * 0.5)}"/>`;
    return svg(
      lin('sky', ['#0B1026', '#3B0764', '#BE185D']) + lin('ref', ['#3B0764', '#020617']),
      b,
    );
  },
  'old-town'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${cloud(300, 110, 1.2)}${cloud(900, 80, 1)}`;
    const walls = [
      '#F87171',
      '#FBBF24',
      '#34D399',
      '#60A5FA',
      '#F472B6',
      '#A78BFA',
      '#FB923C',
      '#2DD4BF',
    ];
    let x = -20;
    let k = 0;
    while (x < W) {
      const w = 120 + r() * 60;
      const h = 380 + r() * 180;
      const top = 720 - h;
      const c = walls[k++ % walls.length];
      b += `<rect x="${f(x)}" y="${f(top)}" width="${f(w)}" height="${f(h)}" fill="${c}"/>`;
      b += `<path d="M${f(x - 10)},${f(top)} L${f(x + w / 2)},${f(top - 70 - r() * 40)} L${f(x + w + 10)},${f(top)} Z" fill="#7F1D1D"/>`;
      for (let wy = top + 40; wy < 640; wy += 80)
        for (let wx = x + 20; wx < x + w - 40; wx += 50)
          b += `<rect x="${f(wx)}" y="${f(wy)}" width="28" height="44" rx="12" fill="#E0F2FE" stroke="#fff" stroke-width="5"/><rect x="${f(wx - 4)}" y="${f(wy + 44)}" width="36" height="8" fill="#78350F"/><circle cx="${f(wx + 6)}" cy="${f(wy + 40)}" r="5" fill="#EC4899"/><circle cx="${f(wx + 20)}" cy="${f(wy + 42)}" r="5" fill="#FDE047"/>`;
      b += `<rect x="${f(x + w / 2 - 22)}" y="650" width="44" height="70" rx="20" fill="#422006"/>`;
      x += w;
    }
    b += `<rect y="720" width="${W}" height="180" fill="#A8A29E"/>`;
    for (let row = 0; row < 6; row++)
      for (let col = 0; col < 30; col++)
        b += `<rect x="${col * 42 + (row % 2) * 21 - 10}" y="${730 + row * 28}" width="36" height="22" rx="8" fill="${r() < 0.5 ? '#D6D3D1' : '#78716C'}"/>`;
    for (let line = 0; line < 2; line++) {
      const y = 150 + line * 60;
      b += `<path d="M0,${y} Q600,${y + 60} 1200,${y}" stroke="#1F2937" stroke-width="2" fill="none"/>`;
      for (let i = 0; i < 24; i++) {
        const t = i / 24;
        const fx = t * 1200;
        const fy = y + 4 * 60 * t * (1 - t);
        b += `<path d="M${f(fx)},${f(fy)} L${f(fx + 24)},${f(fy + 2)} L${f(fx + 12)},${f(fy + 30)} Z" fill="${walls[i % walls.length]}"/>`;
      }
    }
    return svg(lin('sky', ['#7DD3FC', '#E0F2FE']), b);
  },
  'bridge-dusk'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(r, 40, 220)}<circle cx="600" cy="520" r="120" fill="#FDBA74" opacity=".9"/>`;
    b += ridge(r, 500, 40, 30, '#4C1D95', 'opacity=".7"');
    let x = 0;
    while (x < W) {
      const w = 40 + r() * 50;
      const h = 60 + r() * 160;
      b += `<rect x="${f(x)}" y="${f(560 - h)}" width="${f(w - 4)}" height="${f(h)}" fill="#2E1065"/>`;
      for (let i = 0; i < 6; i++)
        b += `<rect x="${f(x + 6 + r() * (w - 16))}" y="${f(560 - h + 10 + r() * (h - 20))}" width="4" height="6" fill="#FDE68A"/>`;
      x += w;
    }
    b += `<rect y="560" width="${W}" height="340" fill="url(#water)"/>`;
    for (const tx of [300, 900]) {
      b += `<rect x="${tx - 18}" y="250" width="36" height="420" fill="#B91C1C"/><rect x="${tx - 30}" y="330" width="60" height="14" fill="#991B1B"/><rect x="${tx - 30}" y="420" width="60" height="14" fill="#991B1B"/>`;
    }
    b += `<path d="M0,420 Q150,560 300,255 Q600,560 900,255 Q1050,560 1200,420" stroke="#DC2626" stroke-width="8" fill="none"/>`;
    for (let i = 1; i < 60; i++) {
      const x0 = i * 20;
      const seg =
        x0 < 300 ? [0, 300, 420, 255] : x0 < 900 ? [300, 900, 255, 255] : [900, 1200, 255, 420];
      const t = (x0 - seg[0]) / (seg[1] - seg[0]);
      const yc = (1 - t) * (1 - t) * seg[2] + 2 * t * (1 - t) * 560 + t * t * seg[3];
      b += `<path d="M${x0},${f(yc)} L${x0},590" stroke="#F87171" stroke-width="2" opacity=".8"/>`;
    }
    b += `<rect y="585" width="${W}" height="22" fill="#7F1D1D"/>`;
    for (let i = 0; i < 30; i++) b += `<circle cx="${i * 42 + 10}" cy="580" r="5" fill="#FEF08A"/>`;
    for (let i = 0; i < 80; i++)
      b += `<rect x="${f(r() * W)}" y="${f(620 + r() * 270)}" width="${f(20 + r() * 70)}" height="3" fill="${['#FDBA74', '#F9A8D4', '#FDE68A'][i % 3]}" opacity="${f(0.2 + r() * 0.5)}"/>`;
    return svg(
      lin('sky', ['#1E1B4B', '#7E22CE', '#F472B6', '#FDBA74']) +
        lin('water', ['#6D28D9', '#1E1B4B']),
      b,
    );
  },
  'diwali-lamps'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#bg)"/>`;
    // Rangoli.
    const cx = 600;
    const cy = 420;
    const cols = ['#F43F5E', '#F59E0B', '#22C55E', '#3B82F6', '#A855F7', '#FDE047'];
    for (let ring = 6; ring >= 1; ring--) {
      const n = ring * 6;
      for (let k = 0; k < n; k++)
        b += `<ellipse cx="${cx}" cy="${cy - ring * 38}" rx="${10 + ring * 2}" ry="${22 + ring * 3}" transform="rotate(${f((k / n) * 360)} ${cx} ${cy})" fill="${cols[(ring + k) % cols.length]}" opacity=".9"/>`;
    }
    b += `<circle cx="${cx}" cy="${cy}" r="40" fill="#FDE047"/><circle cx="${cx}" cy="${cy}" r="20" fill="#DC2626"/>`;
    // Marigold garlands.
    for (let g = 0; g < 2; g++) {
      const y = 60 + g * 40;
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        b += `<circle cx="${f(t * W)}" cy="${f(y + 4 * 80 * t * (1 - t))}" r="14" fill="${i % 2 ? '#F97316' : '#FACC15'}"/>`;
      }
    }
    // Diyas.
    for (let i = 0; i < 14; i++) {
      const x = 50 + (i % 7) * 180 + (i > 6 ? 90 : 0);
      const y = i > 6 ? 840 : 760;
      b += `<circle cx="${x}" cy="${y - 50}" r="60" fill="url(#glow)"/><path d="M${x - 50},${y - 20} Q${x},${y + 40} ${x + 50},${y - 20} Z" fill="#B45309"/><path d="M${x - 50},${y - 20} L${x + 50},${y - 20}" stroke="#FDE68A" stroke-width="5"/><path d="M${x},${y - 70} Q${x + 14},${y - 40} ${x},${y - 24} Q${x - 14},${y - 40} ${x},${y - 70} Z" fill="#FDE047"/><path d="M${x},${y - 56} Q${x + 6},${y - 40} ${x},${y - 30} Q${x - 6},${y - 40} ${x},${y - 56} Z" fill="#FFF7ED"/>`;
    }
    b += stars(r, 50, 300, '#FDE68A');
    return svg(
      lin('bg', ['#3B0764', '#4C0519', '#1C1917']) +
        rad('glow', [
          [0, '#FDE047', 0.7],
          [1, '#F97316', 0],
        ]),
      b,
    );
  },
  'kite-sky'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${cloud(200, 200, 1.4)}${cloud(800, 150, 1.2)}${cloud(1080, 380, 0.9)}`;
    const kc = [
      ['#EF4444', '#FACC15'],
      ['#3B82F6', '#F472B6'],
      ['#22C55E', '#F97316'],
      ['#A855F7', '#FDE047'],
      ['#EC4899', '#22D3EE'],
      ['#F97316', '#1D4ED8'],
    ];
    for (let i = 0; i < 14; i++) {
      const x = 60 + r() * 1080;
      const y = 60 + r() * 480;
      const s = 0.6 + r() * 0.9;
      const [a, c] = kc[i % kc.length];
      const rot = r() * 40 - 20;
      b += `<g transform="translate(${f(x)},${f(y)}) rotate(${f(rot)}) scale(${f(s)})"><path d="M0,-70 L52,0 L0,80 L-52,0 Z" fill="${a}"/><path d="M0,-70 L52,0 L0,0 Z" fill="${c}"/><path d="M0,0 L-52,0 L0,80 Z" fill="${c}"/><path d="M0,-70 L0,80 M-52,0 L52,0" stroke="#fff" stroke-width="3"/><path d="M0,80 Q30,130 -10,170 Q-40,210 10,250" stroke="#1F2937" stroke-width="2" fill="none"/>${[0, 1, 2].map((k) => `<path d="M${-6 + k * 4},${110 + k * 45} l12,-8 l0,16 Z" fill="${k % 2 ? a : c}"/>`).join('')}</g>`;
    }
    let x = -10;
    while (x < W) {
      const w = 90 + r() * 80;
      const h = 120 + r() * 120;
      const c = ['#FDE68A', '#FCA5A5', '#C4B5FD', '#A7F3D0', '#FED7AA'][Math.floor(r() * 5)];
      b += `<rect x="${f(x)}" y="${f(900 - h)}" width="${f(w)}" height="${f(h)}" fill="${c}"/><rect x="${f(x - 4)}" y="${f(900 - h - 12)}" width="${f(w + 8)}" height="14" fill="#9A3412"/>`;
      for (let wx = x + 14; wx < x + w - 30; wx += 36)
        b += `<rect x="${f(wx)}" y="${f(900 - h + 30)}" width="20" height="28" fill="#1E3A8A" opacity=".7"/>`;
      x += w;
    }
    return svg(lin('sky', ['#0EA5E9', '#7DD3FC', '#FEF3C7']), b);
  },
  'lantern-night'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(r, 160, 600)}`;
    b += ridge(r, 620, 40, 12, '#0F172A');
    b += `<rect y="660" width="${W}" height="240" fill="url(#river)"/>`;
    for (let i = 0; i < 36; i++) {
      const x = r() * W;
      const y = 40 + r() * 600;
      const s = 0.4 + r() * (y / 600) * 1.1;
      b += `<g transform="translate(${f(x)},${f(y)}) scale(${f(s)})"><circle r="70" fill="url(#glow)"/><path d="M-26,-34 Q0,-44 26,-34 L22,30 Q0,38 -22,30 Z" fill="url(#lan)"/><rect x="-14" y="30" width="28" height="6" fill="#7C2D12"/></g>`;
      b += `<rect x="${f(x - 10)}" y="${f(690 + r() * 190)}" width="20" height="3" fill="#FDBA74" opacity=".4"/>`;
    }
    return svg(
      lin('sky', ['#020617', '#1E1B4B', '#4C1D95']) +
        lin('river', ['#312E81', '#020617']) +
        lin('lan', ['#FEF08A', '#FB923C', '#DC2626']) +
        rad('glow', [
          [0, '#FDBA74', 0.55],
          [1, '#FB923C', 0],
        ]),
      b,
    );
  },
  'ringed-planet'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#space)"/>${stars(r, 320)}`;
    b += `<circle cx="300" cy="200" r="260" fill="url(#neb)"/><circle cx="1000" cy="750" r="300" fill="url(#neb2)"/>`;
    b += `<ellipse cx="640" cy="470" rx="430" ry="90" fill="none" stroke="url(#ring)" stroke-width="40" transform="rotate(-18 640 470)" opacity=".85"/>`;
    b += `<circle cx="640" cy="470" r="220" fill="url(#planet)"/>`;
    for (let i = 0; i < 6; i++)
      b += `<ellipse cx="640" cy="${400 + i * 30}" rx="${f(210 - Math.abs(i - 2.5) * 20)}" ry="10" fill="#fff" opacity=".12"/>`;
    b += `<path d="M260,560 A430,90 0 0 0 1020,380" stroke="url(#ring)" stroke-width="40" fill="none" transform="rotate(-18 640 470)" opacity=".9"/>`;
    b += `<circle cx="180" cy="720" r="50" fill="#A5B4FC"/><circle cx="168" cy="708" r="12" fill="#818CF8"/><circle cx="1060" cy="160" r="28" fill="#FCA5A5"/>`;
    return svg(
      lin('space', ['#020617', '#1E1B4B', '#0F172A'], 1, 1) +
        rad('neb', [
          [0, '#C026D3', 0.45],
          [1, '#C026D3', 0],
        ]) +
        rad('neb2', [
          [0, '#0EA5E9', 0.4],
          [1, '#0EA5E9', 0],
        ]) +
        rad(
          'planet',
          [
            [0, '#FDE68A'],
            [0.5, '#F59E0B'],
            [1, '#9A3412'],
          ],
          0.35,
          0.3,
          0.8,
        ) +
        lin('ring', ['#FDE68A', '#F472B6', '#A78BFA'], 1, 0),
      b,
    );
  },
  aurora(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#sky)"/>${stars(r, 220, 520)}`;
    for (let k = 0; k < 5; k++) {
      let d = `M0,${200 + k * 40}`;
      for (let x = 0; x <= W; x += 40)
        d += ` L${x},${f(200 + k * 40 + Math.sin(x / 160 + k) * 70 + Math.sin(x / 57 + k * 2) * 20)}`;
      b += `<path d="${d}" stroke="${['#22C55E', '#4ADE80', '#2DD4BF', '#A78BFA', '#F0ABFC'][k]}" stroke-width="${70 - k * 8}" fill="none" opacity="${0.35 - k * 0.04}" stroke-linecap="round"/>`;
    }
    b += ridge(r, 600, 60, 8, '#CBD5E1') + ridge(r, 680, 40, 10, '#E2E8F0');
    for (let i = 0; i < 30; i++)
      b += pine(f(r() * W), f(720 + r() * 60), f(50 + r() * 60), '#0F172A');
    b += `<rect x="760" y="700" width="140" height="90" fill="#7C2D12"/><path d="M740,705 L830,640 L920,705 Z" fill="#F8FAFC"/><rect x="790" y="725" width="30" height="26" fill="#FDE047"/><rect x="845" y="725" width="30" height="26" fill="#FDE047"/>`;
    b += `<path d="M0,900 L0,800 Q600,760 1200,810 L1200,900 Z" fill="#F8FAFC"/>`;
    return svg(lin('sky', ['#020617', '#0C4A6E', '#134E4A']), b);
  },
  'galaxy-swirl'(r) {
    let b = `<rect width="${W}" height="${H}" fill="url(#bg)"/>${stars(r, 260)}`;
    b += `<circle cx="600" cy="450" r="360" fill="url(#core)"/>`;
    const cols = ['#F0ABFC', '#A5B4FC', '#67E8F9', '#FDE68A', '#FFFFFF'];
    for (let arm = 0; arm < 3; arm++)
      for (let i = 0; i < 420; i++) {
        const t = i / 420;
        const a = arm * ((Math.PI * 2) / 3) + t * Math.PI * 3.2;
        const rr = 20 + t * 400;
        const x = 600 + Math.cos(a) * rr + (r() - 0.5) * 60 * t;
        const y = 450 + Math.sin(a) * rr * 0.62 + (r() - 0.5) * 40 * t;
        b += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(0.8 + r() * 2.8 * (1 - t))}" fill="${cols[Math.floor(r() * cols.length)]}" opacity="${f(0.4 + r() * 0.6)}"/>`;
      }
    b += `<circle cx="200" cy="740" r="380" fill="url(#neb)"/><circle cx="1040" cy="170" r="360" fill="url(#neb2)"/><circle cx="1050" cy="760" r="300" fill="url(#neb3)"/><circle cx="160" cy="140" r="260" fill="url(#neb3)"/>`;
    return svg(
      rad('neb3', [
        [0, '#F59E0B', 0.3],
        [1, '#F59E0B', 0],
      ]) +
        rad('bg', [
          [0, '#312E81'],
          [0.6, '#1E1B4B'],
          [1, '#0B1026'],
        ]) +
        rad('core', [
          [0, '#FEF3C7', 0.95],
          [0.2, '#F0ABFC', 0.5],
          [1, '#6D28D9', 0],
        ]) +
        rad('neb', [
          [0, '#EC4899', 0.55],
          [1, '#EC4899', 0],
        ]) +
        rad('neb2', [
          [0, '#06B6D4', 0.55],
          [1, '#06B6D4', 0],
        ]),
      b,
    );
  },
  'candy-mosaic'(r) {
    const cols = [
      '#F472B6',
      '#FB7185',
      '#FDBA74',
      '#FDE047',
      '#86EFAC',
      '#5EEAD4',
      '#7DD3FC',
      '#A5B4FC',
      '#C4B5FD',
      '#F0ABFC',
    ];
    let b = `<rect width="${W}" height="${H}" fill="#FFF1F2"/>`;
    const s = 60;
    const hh = s * Math.sqrt(3);
    for (let row = -1; row < H / (hh / 2) + 1; row++)
      for (let col = -1; col < W / (s * 3) + 1; col++) {
        const cx = col * s * 3 + (row % 2) * s * 1.5;
        const cy = row * (hh / 2);
        const pts = Array.from(
          { length: 6 },
          (_, k) =>
            `${f(cx + Math.cos((k * Math.PI) / 3) * s)},${f(cy + Math.sin((k * Math.PI) / 3) * s)}`,
        ).join(' ');
        const c = cols[Math.floor(r() * cols.length)];
        b += `<polygon points="${pts}" fill="${c}" stroke="#fff" stroke-width="5"/>`;
        if (r() < 0.35)
          b += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(10 + r() * 14)}" fill="#fff" opacity=".7"/>`;
        else if (r() < 0.3)
          b += `<path d="M${f(cx - 20)},${f(cy)} L${f(cx + 20)},${f(cy)} M${f(cx)},${f(cy - 20)} L${f(cx)},${f(cy + 20)}" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".7"/>`;
      }
    return svg('', b);
  },
  'paper-waves'(r) {
    const cols = [
      '#1E3A8A',
      '#1D4ED8',
      '#2563EB',
      '#0EA5E9',
      '#22D3EE',
      '#67E8F9',
      '#A5F3FC',
      '#FDE68A',
      '#FDBA74',
      '#FB7185',
    ];
    let b = `<rect width="${W}" height="${H}" fill="#0F172A"/>`;
    for (let k = 0; k < cols.length; k++) {
      const y = 80 + k * 82;
      b += wave(y + 8, 30 + r() * 30, 300 + r() * 300, r() * 6, '#000', 'opacity=".25"');
      b += wave(y, 30 + r() * 30, 300 + r() * 300, r() * 6, cols[cols.length - 1 - k]);
    }
    b += `<circle cx="920" cy="150" r="80" fill="#FEF3C7"/>`;
    return svg('', b);
  },
  prism(r) {
    let b = '';
    const n = 12;
    const m = 9;
    const pts = [];
    for (let y = 0; y <= m; y++)
      for (let x = 0; x <= n; x++)
        pts.push([
          (x / n) * W + (x > 0 && x < n ? (r() - 0.5) * 60 : 0),
          (y / m) * H + (y > 0 && y < m ? (r() - 0.5) * 60 : 0),
        ]);
    const at = (x, y) => pts[y * (n + 1) + x];
    const hue = (x, y) => {
      const h = (x / W) * 300 + (y / H) * 60;
      return hslHex(h % 360, 0.7 + r() * 0.2, 0.45 + r() * 0.2);
    };
    for (let y = 0; y < m; y++)
      for (let x = 0; x < n; x++) {
        const a = at(x, y);
        const bb = at(x + 1, y);
        const c = at(x, y + 1);
        const d = at(x + 1, y + 1);
        for (const tri of [
          [a, bb, d],
          [a, d, c],
        ]) {
          const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
          const cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
          b += `<polygon points="${tri.map((p) => `${f(p[0])},${f(p[1])}`).join(' ')}" fill="${hue(cx, cy)}" stroke="#fff" stroke-opacity=".15"/>`;
        }
      }
    return svg('', b);
  },
};

const webDir = path.join(root, 'apps/web/public/games/jigdi');
const mobDir = path.join(root, 'apps/mobile/assets/games/jigdi');
mkdirSync(path.join(webDir, 'thumbs'), { recursive: true });
mkdirSync(mobDir, { recursive: true });
let seed = 2026;
for (const a of JIGDI_ART) {
  const draw = ART[a.id];
  if (!draw) throw new Error(`No art for ${a.id}`);
  const png = new Resvg(draw(rng(seed++)), { fitTo: { mode: 'width', value: W } }).render().asPng();
  await sharp(png)
    .webp({ quality: 82 })
    .toFile(path.join(webDir, `${a.id}.webp`));
  await sharp(png)
    .resize(320, 240)
    .webp({ quality: 75 })
    .toFile(path.join(webDir, 'thumbs', `${a.id}.webp`));
  await sharp(png)
    .jpeg({ quality: 80, mozjpeg: true })
    .toFile(path.join(mobDir, `${a.id}.jpg`));
  process.stdout.write(`${a.id} `);
}
writeFileSync(
  path.join(mobDir, 'index.ts'),
  `// Generated by scripts/games/jigdi-art.mjs. Original art, see that script.\n/* eslint-disable */\nexport const JIGDI_IMAGES: Record<string, number> = {\n${JIGDI_ART.map((a) => `  ${/^[a-z]+$/.test(a.id) ? a.id : `'${a.id}'`}: require('./${a.id}.jpg'),`).join('\n')}\n};\n`,
);
console.log('\ndone');
