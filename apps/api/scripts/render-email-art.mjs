/**
 * Draws the pictures used in emails (apps/api/assets/email/*.png, logo.gif) from the shapes below.
 * They are transparent and sit on the coloured top of the email, so they suit any brand colour.
 *
 *   node apps/api/scripts/render-email-art.mjs [name …]     needs Playwright with Chromium, and ffmpeg
 *
 * Run it only after changing a drawing; the PNGs are committed.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = fileURLToPath(new URL('../assets/email/', import.meta.url));
const W = 480;
const H = 300;

const defs = `<defs>
${[
  ['w', '#FFFFFF', '#DFE8F1'],
  ['w2', '#F4F8FB', '#C9D6E4'],
  ['gold', '#FFDE85', '#F0A521'],
  ['navy', '#3B4C66', '#141F33'],
  ['green', '#4ADE9B', '#07875A'],
  ['red', '#FF8A8F', '#D92747'],
  ['blue', '#7CB8FF', '#2F6BE8'],
  ['violet', '#B9A5FF', '#6D4AE0'],
]
  .map(
    ([id, a, b]) =>
      `<linearGradient id="${id}" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`,
  )
  .join('')}
<filter id="sh" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#06121F" flood-opacity=".32"/></filter>
<filter id="s1" x="-40%" y="-40%" width="180%" height="190%"><feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#06121F" flood-opacity=".28"/></filter>
</defs>`;

// ─── parts ──────────────────────────────────────────────────────────────────
const g = (x, y, s, body, rot = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">${body}</g>`;
const box = (x, y, w, h, r, fill = 'url(#w)', extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${extra}/>`;
const line = (d, color, w = 8, extra = '') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const dot = (x, y, r, fill, extra = '') =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const spark = (x, y, s, fill = '#FFFFFF', o = 0.9) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -10 C1.5 -3 3 -1.5 10 0 C3 1.5 1.5 3 0 10 C-1.5 3 -3 1.5 -10 0 C-3 -1.5 -1.5 -3 0 -10Z" fill="${fill}" opacity="${o}"/>`;
const SH = 'filter="url(#sh)"';
const S1 = 'filter="url(#s1)"';

/** Rings, sparkles and dots behind every drawing. */
const scene = (seed = 0) => {
  const f = seed % 2 ? -1 : 1;
  const x = (v) => 240 + f * v;
  return `${dot(240, 152, 138, '#FFFFFF', 'opacity=".07"')}${dot(240, 152, 104, '#FFFFFF', 'opacity=".09"')}
${spark(x(-168), 74, 1.3)}${spark(x(176), 112, 1.0, '#FFDE85', 1)}${spark(x(150), 236, 0.8)}${spark(x(-150), 232, 0.9, '#FFDE85', 1)}
${dot(x(-196), 150, 4, '#FFFFFF', 'opacity=".55"')}${dot(x(128), 40, 5, '#FFDE85')}${dot(x(204), 190, 5, '#FFFFFF', 'opacity=".45"')}${dot(x(-112), 34, 3.5, '#FFFFFF', 'opacity=".7"')}
<circle cx="${x(196)}" cy="58" r="8" fill="none" stroke="#FFFFFF" stroke-width="3" opacity=".5"/><circle cx="${x(-190)}" cy="214" r="7" fill="none" stroke="#FFDE85" stroke-width="3" opacity=".9"/>`;
};

const marks = {
  check: line('M-12 1 L-4 9 L12 -8', '#FFF', 6.5),
  cross: line('M-9 -9 L9 9 M9 -9 L-9 9', '#FFF', 6.5),
  pause: line('M-6 -9 V9 M6 -9 V9', '#FFF', 6.5),
  bang: `${line('M0 -11 V2', '#FFF', 6.5)}${dot(0, 11, 3.6, '#FFF')}`,
  plus: line('M0 -11 V11 M-11 0 H11', '#FFF', 6.5),
  redo: `${line('M10 -5 A11.5 11.5 0 1 0 11 5', '#FFF', 5)}<path d="M15 -13 L13 1 L2 -7Z" fill="#FFF"/>`,
  arrow: line('M-11 0 H10 M2 -8 L10 0 L2 8', '#FFF', 6),
  star: '<path d="M0 -13 L3.8 -4.6 L13 -3.8 L6 2.3 L8.2 11.4 L0 6.6 L-8.2 11.4 L-6 2.3 L-13 -3.8 L-3.8 -4.6Z" fill="#FFF"/>',
};
/** The warning sign of Trust & Safety, the same as in the app. */
const hazard = (x, y, s) =>
  g(
    x,
    y,
    s,
    `<path ${SH} d="M0 -74 C6 -74 11 -71 14 -66 L84 54 C91 66 82 80 68 80 H-68 C-82 80 -91 66 -84 54 L-14 -66 C-11 -71 -6 -74 0 -74Z" fill="url(#red)" stroke="#FFF" stroke-width="8" stroke-linejoin="round"/>${line('M0 -26 V22', '#FFF', 15)}${dot(0, 50, 9, '#FFF')}`,
  );
const crest = (x, y, s, fill, body) =>
  g(
    x,
    y,
    s,
    `<path ${SH} d="M0 -88 C26 -70 52 -62 78 -60 V-4 C78 44 46 76 0 94 C-46 76 -78 44 -78 -4 V-60 C-52 -62 -26 -70 0 -88Z" fill="url(#${fill})" stroke="#FFF" stroke-width="8" stroke-linejoin="round"/>${body}`,
  );
const lockMark = `${line('M-20 -8 V-24 A20 20 0 0 1 20 -24 V-8', '#FFF', 10)}${box(-34, -10, 68, 52, 12, '#FFF')}${dot(0, 12, 7, '#141F33')}${line('M0 14 V26', '#141F33', 6)}`;
const badge = (x, y, fill, mark, s = 1) =>
  g(
    x,
    y,
    s,
    `<g ${S1}>${dot(0, 0, 29, '#FFFFFF')}${dot(0, 0, 24, `url(#${fill})`)}</g>${marks[mark]}`,
  );

const person = (x, y, s, color, ring = '#FFFFFF') =>
  g(
    x,
    y,
    s,
    `<g ${SH}>${dot(0, 0, 44, ring)}</g><clipPath id="p${x}${y}"><circle r="38"/></clipPath><g clip-path="url(#p${x}${y})">${dot(0, 0, 38, `url(#${color})`)}${dot(0, -8, 14, '#FFF')}<ellipse cx="0" cy="34" rx="26" ry="22" fill="#FFF"/></g>`,
  );
/** The official SampConnect logo (LOGO_GEOMETRY in design-tokens) on its white tile. */
const LOGO_PEOPLE = `<linearGradient id="sc-l" gradientUnits="userSpaceOnUse" x1="24" y1="16" x2="62" y2="96"><stop offset="0" stop-color="#2BDCA6"/><stop offset="1" stop-color="#0A8060"/></linearGradient><linearGradient id="sc-r" gradientUnits="userSpaceOnUse" x1="52" y1="16" x2="98" y2="92"><stop offset="0" stop-color="#FFCB52"/><stop offset="1" stop-color="#FF8A2E"/></linearGradient><path d="M45 57 V59 A29 29 0 0 0 103 59 V57" fill="none" stroke="url(#sc-r)" stroke-width="13" stroke-linecap="round"/><circle cx="79" cy="31" r="13" fill="url(#sc-r)"/><path d="M17 57 V59 A29 29 0 0 0 75 59 V57" fill="none" stroke="url(#sc-l)" stroke-width="13" stroke-linecap="round"/><circle cx="41" cy="31" r="13" fill="url(#sc-l)"/>`;
const logoTile = (x, y, s) =>
  g(
    x,
    y,
    s,
    `<g transform="translate(-52 -52) scale(0.867)"><rect ${SH} width="120" height="120" rx="34" fill="#FFFFFF"/><g transform="translate(12 15.2) scale(0.8)">${LOGO_PEOPLE}</g></g>`,
  );
/** A speech bubble without a logo, for organizations that hide the SampConnect name. */
const plainBubble = (x, y, s) =>
  g(
    x,
    y,
    s,
    `<g transform="translate(-60 -56)"><path ${SH} d="M60 12 C 90 12, 108 30, 108 54 C 108 78, 90 94, 62 94 C 56 94, 50 93, 45 91 L 22 104 L 29 85 C 18 77, 12 66, 12 54 C 12 30, 30 12, 60 12 Z" fill="url(#navy)" stroke="#FFFFFF" stroke-width="7" paint-order="stroke"/>${[38, 60, 82].map((cx, i) => dot(cx, 53, 7, i === 1 ? 'url(#gold)' : '#FFFFFF')).join('')}</g>`,
  );
const envelope = (letter = '') => `
<path ${SH} d="M150 132 L240 66 L330 132 V226 a14 14 0 0 1 -14 14 H164 a14 14 0 0 1 -14 -14Z" fill="url(#w2)"/>
<path d="M154 134 L240 72 L326 134 L240 200Z" fill="#9FB2C8"/>
<g ${S1}>${box(172, 58, 136, 130, 12)}</g>${letter}
<path d="M150 138 L228 194 a20 20 0 0 0 24 0 L330 138 V226 a14 14 0 0 1 -14 14 H164 a14 14 0 0 1 -14 -14Z" fill="url(#w)"/>
${line('M156 233 L216 187 M324 233 L264 187', '#C3D0DE', 4)}`;
const letterLines = (y) =>
  `${box(196, y, 88, 9, 4.5, '#C9D6E4')}${box(196, y + 18, 60, 9, 4.5, '#DCE5EE')}`;
const calendar = (inner, top = 'red') => `<g ${SH}>${box(152, 62, 176, 174, 22)}</g>
<path d="M152 106 V84 a22 22 0 0 1 22 -22 H306 a22 22 0 0 1 22 22 V106Z" fill="url(#${top})"/>
${[190, 290].map((x) => `<g ${S1}>${box(x - 6, 46, 12, 34, 6)}</g>`).join('')}${inner}`;
const days = (hot, color = 'gold') =>
  [0, 1, 2]
    .flatMap((r) =>
      [0, 1, 2, 3].map((c) =>
        r * 4 + c === hot
          ? `<g ${S1}>${box(170 + c * 37 - 3, 122 + r * 35 - 3, 34, 32, 9, `url(#${color})`)}</g>`
          : box(170 + c * 37, 122 + r * 35, 28, 26, 7, '#D6E0EA'),
      ),
    )
    .join('');
const shield = (
  fill,
  mark,
) => `<g ${SH}><path d="M240 48 C266 66 292 72 320 73 V142 C320 194 286 226 240 246 C194 226 160 194 160 142 V73 C188 72 214 66 240 48Z" fill="url(#w)"/></g>
<path d="M240 66 C262 80 284 86 305 88 V142 C305 184 278 210 240 228 C202 210 175 184 175 142 V88 C196 86 218 80 240 66Z" fill="url(#${fill})"/>${mark}`;
const padlock = (
  open = false,
) => `${line(open ? 'M200 128 V96 a40 40 0 0 1 78 -12' : 'M200 128 V100 a40 40 0 0 1 80 0 V128', '#FFFFFF', 20)}${line(open ? 'M200 128 V96 a40 40 0 0 1 78 -12' : 'M200 128 V100 a40 40 0 0 1 80 0 V128', '#B9C8D8', 9)}
<g ${SH}>${box(168, 122, 144, 116, 26)}</g>${box(180, 134, 120, 92, 18, 'url(#gold)')}
${dot(240, 172, 13, '#233048')}<path d="M233 176 H247 L251 204 H229Z" fill="#233048"/>`;
const screen = (
  inner,
) => `<g ${SH}>${box(120, 66, 240, 152, 18, 'url(#navy)')}</g>${box(130, 76, 220, 132, 10)}${inner}
<path ${S1} d="M94 218 H386 L374 236 a10 10 0 0 1 -8 4 H114 a10 10 0 0 1 -8 -4Z" fill="url(#w2)"/>${box(210, 218, 60, 8, 4, '#A9BACB')}`;
const clock = (
  x,
  y,
  r,
  fill = 'url(#w)',
) => `<g ${SH}>${dot(x, y, r, 'url(#gold)')}</g>${dot(x, y, r * 0.8, fill)}
${[0, 90, 180, 270].map((a) => `<rect x="${x - 3}" y="${y - r * 0.7}" width="6" height="${r * 0.16}" rx="3" fill="#8FA3B8" transform="rotate(${a} ${x} ${y})"/>`).join('')}
${line(`M${x} ${y} V${y - r * 0.46}`, '#1E2B40', r * 0.1)}${line(`M${x} ${y} L${x + r * 0.32} ${y + r * 0.2}`, '#1E2B40', r * 0.1)}${dot(x, y, r * 0.09, '#E5484D')}`;
const building = `<g ${SH}>${box(176, 70, 128, 170, 14)}${box(132, 132, 60, 108, 12, 'url(#w2)')}${box(288, 118, 60, 122, 12, 'url(#w2)')}</g>
${[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => box(194 + c * 34, 92 + r * 32, 24, 20, 5, (r + c) % 3 === 1 ? 'url(#gold)' : '#B7C7D8'))).join('')}
${[0, 1, 2].map((r) => box(144, 150 + r * 28, 20, 16, 4, r === 1 ? 'url(#gold)' : '#A9BACB') + box(316, 138 + r * 28, 20, 16, 4, r === 0 ? 'url(#gold)' : '#A9BACB')).join('')}
${box(222, 196, 36, 44, 8, 'url(#navy)')}${box(108, 236, 264, 10, 5, '#FFFFFF')}`;
const crown = (x, y, s) =>
  g(
    x,
    y,
    s,
    `<g ${S1}><path d="M-38 22 L-46 -18 L-20 0 L0 -30 L20 0 L46 -18 L38 22Z" fill="url(#gold)" stroke="#FFF" stroke-width="6" stroke-linejoin="round" paint-order="stroke"/></g>${dot(-46, -20, 6, '#FFF')}${dot(46, -20, 6, '#FFF')}${dot(0, -32, 7, '#FFF')}${box(-36, 12, 72, 9, 4, '#D98E12')}`,
  );
const plane = (x, y, s, rot = 0) =>
  g(
    x,
    y,
    s,
    `<g ${SH}><path d="M-86 6 L92 -72 L44 84 L4 34Z" fill="url(#w)"/></g><path d="M92 -72 L4 34 L-10 82 L-28 22Z" fill="#B7C7D8"/><path d="M92 -72 L4 34 L44 84Z" fill="#F7FAFC"/><path d="M4 34 L-10 82 L16 50Z" fill="#8FA3B8"/>`,
    rot,
  );
const confetti = [
  [128, 92, 20, 'gold'],
  [150, 208, -30, 'blue'],
  [346, 86, 40, 'red'],
  [362, 176, -20, 'gold'],
  [118, 158, 60, 'red'],
  [320, 42, 10, 'violet'],
  [176, 38, -35, 'blue'],
  [340, 232, 25, 'green'],
]
  .map(
    ([x, y, a, c]) =>
      `<rect x="-5" y="-9" width="10" height="18" rx="3" fill="url(#${c})" transform="translate(${x} ${y}) rotate(${a})"/>`,
  )
  .join('');
const codeTiles = (y, fills) =>
  fills
    .map(
      (f, i) =>
        `<g ${S1}>${box(142 + i * 51, y, 43, 56, 12, f ? 'url(#gold)' : 'url(#w)')}</g>${dot(163.5 + i * 51, y + 28, 7, '#1E2B40')}`,
    )
    .join('');
const key = (x, y, s, rot) =>
  g(
    x,
    y,
    s,
    `<g ${SH}><path fill-rule="evenodd" d="M-44 -34 a34 34 0 1 0 28 54 H28 V40 H48 V20 H60 V34 H80 V-14 H-14 A34 34 0 0 0 -44 -34Z M-44 -12 a13 13 0 1 1 0 26 a13 13 0 0 1 0 -26Z" fill="url(#gold)" stroke="#FFFFFF" stroke-width="7" stroke-linejoin="round" paint-order="stroke"/></g>`,
    rot,
  );
const pulse = (color, d) =>
  `${box(148, 94, 184, 96, 8, '#EEF3F8')}${[118, 142, 166].map((y) => line(`M154 ${y} H326`, '#DCE5EE', 2)).join('')}${line(d, color, 7)}`;
const ticket = `<g ${SH} transform="rotate(-8 240 150)"><path d="M138 92 H342 a14 14 0 0 1 14 14 V130 a20 20 0 0 0 0 40 V194 a14 14 0 0 1 -14 14 H138 a14 14 0 0 1 -14 -14 V170 a20 20 0 0 0 0 -40 V106 a14 14 0 0 1 14 -14Z" fill="url(#w)"/>
<path d="M286 100 V200" stroke="#B7C7D8" stroke-width="4" stroke-dasharray="8 9"/>${box(152, 116, 74, 12, 6, 'url(#gold)')}${box(152, 142, 112, 9, 4.5, '#C9D6E4')}${box(152, 162, 86, 9, 4.5, '#DCE5EE')}
<path d="M320 126 L325.500 138 L338 139 L328.500 147.500 L331.500 160 L320 153.500 L308.500 160 L311.500 147.500 L302 139 L314.500 138Z" fill="url(#gold)"/></g>`;

// ─── drawings ───────────────────────────────────────────────────────────────
const art = {
  organization: scene() + building + crown(240, 50, 0.74) + badge(344, 104, 'green', 'check', 0.9),
  'super-admin':
    scene(1) +
    shield('blue', `<g transform="translate(240 150) scale(3.300)">${marks.star}</g>`) +
    crown(240, 42, 0.7),
  admin:
    scene() +
    person(158, 176, 0.9, 'violet') +
    person(322, 176, 0.9, 'blue') +
    person(240, 142, 1.4, 'green') +
    key(296, 222, 0.72, -20),
  team:
    scene(1) +
    logoTile(240, 150, 1.62) +
    person(130, 104, 0.76, 'blue') +
    person(352, 128, 0.8, 'violet') +
    person(142, 212, 0.62, 'gold'),
  'team-plain':
    scene(1) +
    plainBubble(240, 150, 1.62) +
    person(130, 104, 0.76, 'blue') +
    person(352, 128, 0.8, 'violet') +
    person(142, 212, 0.62, 'gold'),
  guest: scene() + ticket + person(346, 214, 0.74, 'blue') + badge(140, 82, 'green', 'plus', 0.8),
  console:
    scene(1) +
    screen(
      `${box(130, 76, 54, 132, 10, '#DCE5EE')}${[92, 114, 136, 158].map((y, i) => box(140, y, 34, 10, 5, i === 1 ? 'url(#green)' : '#AEBECE')).join('')}${[104, 138, 172].map((y, i) => line(`M202 ${y} H332`, '#CBD7E3', 8) + `<g ${S1}>${dot([300, 236, 276][i], y, 12, ['url(#green)', 'url(#gold)', 'url(#blue)'][i])}</g>`).join('')}`,
    ),
  'invitation-new':
    scene() + envelope(`${logoTile(240, 104, 0.52)}`) + badge(328, 84, 'green', 'redo', 1.05),
  'invitation-new-plain':
    scene() + envelope(letterLines(82)) + badge(328, 84, 'green', 'redo', 1.05),
  'invitation-ended':
    scene(1) +
    `<g ${SH}>${box(172, 48, 136, 20, 10, 'url(#gold)')}${box(172, 226, 136, 20, 10, 'url(#gold)')}<path d="M188 68 H292 C292 112 258 128 252 147 C258 166 292 182 292 226 H188 C188 182 222 166 228 147 C222 128 188 112 188 68Z" fill="#F7FAFC" fill-opacity=".94"/></g><path d="M200 226 C204 200 226 192 240 178 C254 192 276 200 280 226Z" fill="url(#gold)"/>${line('M240 150 V176', '#F0A521', 4, 'stroke-dasharray="1 9"')}${badge(322, 190, 'red', 'cross', 0.95)}`,
  reminder:
    scene() +
    `${line('M196 222 L180 240 M284 222 L300 240', '#FFFFFF', 13)}<g ${S1}><path d="M160 96 a34 34 0 0 1 50 -42Z M320 96 a34 34 0 0 0 -50 -42Z" fill="url(#red)" stroke="#FFF" stroke-width="5" paint-order="stroke"/></g>${clock(240, 150, 84)}`,
  active:
    scene(1) +
    confetti +
    `<g ${SH}>${dot(240, 150, 86, '#FFFFFF')}</g>${dot(240, 150, 72, 'url(#green)')}${line('M206 152 L230 176 L276 126', '#FFFFFF', 18)}`,
  paused: scene() + padlock() + badge(314, 116, 'red', 'pause', 1.05),
  restored: scene(1) + confetti + padlock(true) + badge(316, 208, 'green', 'check', 1.05),
  'confirm-email': scene() + envelope(letterLines(82)) + badge(324, 88, 'green', 'check', 1.15),
  password: scene(1) + padlock() + key(332, 206, 0.66, -28),
  'password-new':
    scene() +
    key(236, 128, 1.32, -24) +
    `<g ${SH}>${box(140, 196, 200, 46, 23)}</g>${[172, 200, 228, 256, 284].map((x) => dot(x, 219, 7, '#1E2B40')).join('')}${line('M308 208 V230', '#07875A', 4)}`,
  code:
    scene(1) +
    `<g ${SH}><path d="M126 60 H354 a22 22 0 0 1 22 22 V186 a22 22 0 0 1 -22 22 H214 L176 242 V208 H126 a22 22 0 0 1 -22 -22 V82 a22 22 0 0 1 22 -22Z" fill="url(#navy)" stroke="#FFF" stroke-width="7" paint-order="stroke"/></g>${g(-24, 0, 1.06, codeTiles(100, [0, 0, 1, 0]))}`,
  'new-device':
    scene() +
    screen(`${person(240, 134, 0.78, 'blue', '#DCE5EE')}${box(206, 180, 68, 9, 4.5, '#C9D6E4')}`) +
    g(
      338,
      86,
      0.36,
      `<g transform="translate(-240 -150)">${shield('gold', `<g transform="translate(240 150) scale(3.400)">${marks.bang}</g>`)}</g>`,
    ),
  meeting:
    scene(1) +
    calendar(days(6)) +
    person(334, 206, 0.78, 'blue') +
    person(146, 206, 0.66, 'violet'),
  'meeting-changed': scene() + calendar(days(9), 'blue') + badge(326, 204, 'gold', 'redo', 1.15),
  'meeting-cancelled':
    scene(1) + calendar(days(-1), 'navy') + badge(326, 204, 'red', 'cross', 1.15),
  'meeting-soon': scene() + calendar(days(5), 'red') + clock(326, 194, 48),
  'meeting-code':
    scene(1) +
    ticket +
    `<g transform="translate(26 124) scale(.89)">${codeTiles(76, [0, 1, 0, 0])}</g>`,
  booking:
    scene() +
    calendar(days(6, 'green'), 'green') +
    person(146, 196, 0.8, 'gold') +
    badge(326, 204, 'green', 'check', 1.1),
  connect:
    scene(1) +
    `${line('M160 150 H320', '#FFFFFF', 7, 'stroke-dasharray="1 16"')}${person(140, 150, 1.28, 'blue')}${person(340, 150, 1.28, 'violet')}${logoTile(240, 148, 0.78)}`,
  problem:
    scene() +
    screen(pulse('#E5484D', 'M154 150 H196 L210 114 L228 182 L244 104 L260 164 L270 150 H326')) +
    badge(350, 78, 'red', 'bang', 1.1),
  recovered:
    scene(1) +
    screen(pulse('#07A06B', 'M154 158 L186 146 L214 152 L246 132 L278 138 L326 108')) +
    badge(350, 78, 'green', 'check', 1.1),
  'safety-warning': scene() + hazard(240, 150, 1.12),
  'safety-locked':
    scene(1) + crest(240, 150, 1.12, 'red', lockMark) + badge(332, 214, 'navy', 'pause'),
  'safety-banned':
    scene() +
    crest(240, 150, 1.12, 'navy', line('M-26 -26 L26 26 M26 -26 L-26 26', '#FF8A8F', 14)) +
    badge(332, 214, 'red', 'bang'),
  'safety-restored':
    scene(1) + confetti + crest(240, 150, 1.12, 'green', line('M-30 2 L-8 24 L32 -20', '#FFF', 14)),
  'safety-appeal':
    scene() +
    `<g ${SH}>${box(160, 62, 160, 184, 16)}</g>${[96, 122, 148].map((y) => line(`M186 ${y} H294`, '#C3D0DE', 9)).join('')}${line('M186 174 H246', '#C3D0DE', 9)}` +
    crest(312, 194, 0.56, 'violet', line('M-30 2 L-8 24 L32 -20', '#FFF', 16)),
  'safety-alert':
    scene(1) +
    crest(222, 152, 1.08, 'navy', '') +
    hazard(222, 146, 0.52) +
    badge(322, 84, 'red', 'bang', 1.15),
  sent:
    scene() +
    `${line('M96 236 C140 262 176 226 204 196', '#FFFFFF', 5, 'stroke-dasharray="1 13"')}${plane(256, 138, 1.12)}`,
};

/**
 * The official logo on white, for the top of the email: whole for a while, then it takes a bow
 * (two balls bounce in, the arms link) and stays. It starts whole for apps that show one frame.
 */
const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 6 104 100" width="132" height="127">${LOGO_PEOPLE}</svg>`;

const only = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
const shoot = async (name, svg, width, height) => {
  if (only.length && !only.includes(name)) return;
  await page.setViewportSize({ width, height });
  await page.setContent(`<style>*{margin:0}svg{display:block}</style>${svg}`);
  writeFileSync(join(out, `${name}.png`), await page.screenshot({ omitBackground: true }));
};
for (const [name, body] of Object.entries(art))
  await shoot(
    name,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${defs}${body}</svg>`,
    W,
    H,
  );
if (!only.length || only.includes('logo')) {
  const dir = mkdtempSync(join(tmpdir(), 'logo-'));
  await page.setViewportSize({ width: 132, height: 127 });
  await page.setContent(`<style>*{margin:0}body{background:#fff}svg{display:block}</style>${logo}`);
  const L = 95.1;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const fall = (t) => {
    // drop, one bounce, rest
    if (t < 0.5) return -75 * (1 - (t / 0.5) ** 2);
    const u = (t - 0.5) / 0.5;
    return -24 * 4 * u * (1 - u);
  };
  const FRAMES = 34; // 20 a second: 1.7 s of motion
  for (let f = 0; f < FRAMES; f++) {
    const s = f / 20;
    await page.evaluate(
      ({ heads, reach, L, nod }) => {
        // Drawn right person first, then left.
        document.querySelectorAll('svg circle').forEach((c, i) => {
          c.setAttribute('transform', `translate(0 ${heads[i] + nod[i]})`);
        });
        document.querySelectorAll('svg path').forEach((p, i) => {
          p.setAttribute('stroke-dasharray', `${L} 300`);
          p.setAttribute('stroke-dashoffset', String((i ? 1 : -1) * L * (1 - reach)));
          p.setAttribute('stroke-opacity', reach > 0.02 ? '1' : '0');
        });
      },
      {
        heads: [fall(clamp((s - 0.12) / 0.6)), fall(clamp(s / 0.6))],
        nod: [1.3, 1.1].map((at) => -7 * Math.sin(Math.PI * clamp((s - at) / 0.32))),
        reach: 1 - (1 - clamp((s - 0.6) / 0.4)) ** 2,
        L,
      },
    );
    await page.screenshot({ path: join(dir, `${String(f).padStart(3, '0')}.png`) });
  }
  const list = [FRAMES - 1, ...Array(FRAMES).keys(), FRAMES - 1]
    .map((f, i, a) => {
      const hold = i === 0 ? 1.2 : i === a.length - 1 ? 5 : 0.05;
      return `file '${String(f).padStart(3, '0')}.png'\nduration ${hold}`;
    })
    .join('\n');
  writeFileSync(
    join(dir, 'list.txt'),
    `${list}\nfile '${String(FRAMES - 1).padStart(3, '0')}.png'\n`,
  );
  execFileSync('ffmpeg', [
    ...['-y', '-loglevel', 'error', '-f', 'concat', '-i', join(dir, 'list.txt')],
    ...['-vf', 'split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none'],
    ...['-fps_mode', 'passthrough', '-loop', '2', join(out, 'logo.gif')],
  ]);
  rmSync(dir, { recursive: true });
}
await browser.close();
