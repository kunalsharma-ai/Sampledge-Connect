import { mix } from './color.js';

/**
 * Artwork for the chat theme library (gradients, nature, minimal, abstract, emoji, premium and
 * solid colours). Everything is plain SVG built from code, so it needs no downloads, works
 * offline, scales to any screen and looks the same on the web and on phones (react-native-svg).
 *
 * Each theme has its own colours (unlike the classic themes, which tint the app theme). In dark
 * app mode the colours are dimmed, the way phone wallpapers are, so chats stay easy on the eyes.
 */

/** A colour transform: identity in light mode, dimming in dark mode. */
export type Tone = (hex: string) => string;

export interface ArtLayer {
  svg: string;
  /** cover: fill the area (cropped, bottom kept); tile: repeat at `size`. */
  fit: 'cover' | 'tile';
  size?: [number, number];
}

export interface RichChatVisual {
  /** Background colours (one = solid), top-left to bottom-right along `angle`. */
  stops: string[];
  /** CSS gradient angle in degrees (180 = top to bottom). */
  angle?: number;
  /** Art drawn over the background, back to front. */
  art?: (t: Tone, dark: boolean) => ArtLayer[];
  /** Own-bubble colour in light and dark app modes. */
  bubble: { light: string; dark: string };
  /** Web only: the background slowly moves (respects reduced motion). */
  animated?: 'shift' | 'drift';
  /** Already dark: don't dim further in dark mode. */
  dark?: boolean;
}

const svg = (w: number, h: number, body: string, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"${extra}>${body}</svg>`;
const cover = (body: string, w = 1600, h = 1200): ArtLayer => ({
  svg: svg(w, h, body, ' preserveAspectRatio="xMidYMax slice"'),
  fit: 'cover',
});
const tile = (w: number, h: number, body: string): ArtLayer => ({
  svg: svg(w, h, body),
  fit: 'tile',
  size: [w, h],
});

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
const f = (n: number) => Math.round(n * 10) / 10;

/** A soft ridge line across the width (for hills, dunes, mountains, waves). */
function ridge(
  seed: number,
  y: number,
  amp: number,
  w = 1600,
  h = 1200,
  steps = 8,
  sharp = false,
): string {
  const r = rng(seed);
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) pts.push([(w / steps) * i, y + (r() - 0.5) * 2 * amp]);
  let d = `M0 ${h} L0 ${f(pts[0]![1])}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1]!;
    const [x1, y1] = pts[i]!;
    if (sharp) {
      const mx = (x0 + x1) / 2;
      const my = Math.min(y0, y1) - amp * (0.4 + r() * 0.8);
      d += ` L${f(mx)} ${f(my)} L${f(x1)} ${f(y1)}`;
    } else {
      const mx = (x0 + x1) / 2;
      d += ` Q${f(x0 + (x1 - x0) * 0.25)} ${f(y0)} ${f(mx)} ${f((y0 + y1) / 2)} T${f(x1)} ${f(y1)}`;
    }
  }
  return `${d} L${w} ${h} Z`;
}

function stars(seed: number, n: number, w: number, h: number, color: string, maxR = 1.8) {
  const r = rng(seed);
  let out = '';
  for (let i = 0; i < n; i++)
    out += `<circle cx="${f(r() * w)}" cy="${f(r() * h)}" r="${f(0.4 + r() * maxR)}" fill="${color}" opacity="${f(0.35 + r() * 0.65)}"/>`;
  return out;
}

function lin(id: string, stops: string[], x2 = 0, y2 = 1) {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops
    .map((c, i) => `<stop offset="${f(i / Math.max(1, stops.length - 1))}" stop-color="${c}"/>`)
    .join('')}</linearGradient>`;
}
function rad(id: string, color: string, opacity = 1) {
  return `<radialGradient id="${id}"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
}

function pines(seed: number, y: number, color: string, scale: number, w = 1600) {
  const r = rng(seed);
  let out = '';
  let x = -20;
  while (x < w + 40) {
    const h = (90 + r() * 120) * scale;
    const b = h * 0.38;
    const base = y + r() * 30 * scale;
    out += `<path d="M${f(x)} ${f(base - h)} L${f(x + b)} ${f(base)} L${f(x - b)} ${f(base)} Z" fill="${color}"/>`;
    x += b * (0.9 + r() * 0.8);
  }
  return out;
}

function cloud(x: number, y: number, s: number, color: string, opacity = 1) {
  return `<g fill="${color}" opacity="${opacity}"><ellipse cx="${x}" cy="${y}" rx="${70 * s}" ry="${34 * s}"/><circle cx="${f(x - 34 * s)}" cy="${f(y - 14 * s)}" r="${f(30 * s)}"/><circle cx="${f(x + 10 * s)}" cy="${f(y - 30 * s)}" r="${f(40 * s)}"/><circle cx="${f(x + 46 * s)}" cy="${f(y - 10 * s)}" r="${f(28 * s)}"/></g>`;
}

function flower(x: number, y: number, s: number, petal: string, center: string) {
  let p = '';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    p += `<ellipse cx="${f(x + Math.cos(a) * 9 * s)}" cy="${f(y + Math.sin(a) * 9 * s)}" rx="${f(7 * s)}" ry="${f(5 * s)}" transform="rotate(${f((a * 180) / Math.PI)} ${f(x + Math.cos(a) * 9 * s)} ${f(y + Math.sin(a) * 9 * s)})" fill="${petal}"/>`;
  }
  return `${p}<circle cx="${x}" cy="${y}" r="${f(5 * s)}" fill="${center}"/>`;
}

function leaf(x: number, y: number, s: number, rot: number, color: string, vein: string) {
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)}) scale(${f(s)})"><path d="M0 -60 C38 -40 40 20 0 60 C-40 20 -38 -40 0 -60 Z" fill="${color}"/><path d="M0 -55 L0 58" stroke="${vein}" stroke-width="3" fill="none"/>${[
    -30, -10, 10, 30,
  ]
    .map(
      (v) =>
        `<path d="M0 ${v} L22 ${v - 16} M0 ${v} L-22 ${v - 16}" stroke="${vein}" stroke-width="2" fill="none"/>`,
    )
    .join('')}</g>`;
}

function maple(x: number, y: number, s: number, rot: number, color: string) {
  return `<path transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)}) scale(${f(s)})" d="M0 -30 L6 -14 L18 -20 L14 -4 L28 -2 L16 8 L20 20 L4 14 L2 30 L-2 30 L-4 14 L-20 20 L-16 8 L-28 -2 L-14 -4 L-18 -20 L-6 -14 Z" fill="${color}"/>`;
}

/** Emoji scattered on a staggered grid, each slightly rotated, as a repeating tile. */
export function emojiTile(
  glyphs: readonly string[],
  density: 'sparse' | 'normal' | 'dense' = 'normal',
  opacity = 0.55,
): ArtLayer {
  const cell = density === 'dense' ? 56 : density === 'sparse' ? 104 : 76;
  const size = density === 'dense' ? 26 : density === 'sparse' ? 36 : 30;
  const cols = 4;
  const rows = 4;
  const r = rng(glyphs.join('').length * 31 + cell);
  let body = '';
  let k = 0;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const g = glyphs[k++ % glyphs.length]!;
      const cx = x * cell + (y % 2 ? cell / 2 : 0) + cell / 4;
      const cy = y * cell + cell / 2;
      const rot = Math.round((r() - 0.5) * 50);
      body += `<text x="${f(cx)}" y="${f(cy)}" font-size="${size}" text-anchor="middle" dominant-baseline="central" transform="rotate(${rot} ${f(cx)} ${f(cy)})" opacity="${opacity}" font-family="Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif">${g}</text>`;
    }
  return tile(cols * cell, rows * cell, body);
}

export const EMOJI_SETS = {
  'emoji-smileys': ['😀', '😍', '😎', '🤩', '😂', '🥳', '😇', '🙂', '😜', '🤗', '😊', '🥰'],
  'emoji-hearts': ['❤️', '💖', '💜', '💙', '💚', '🧡', '💛', '💕', '💞', '💗', '✨', '💌'],
  'emoji-nature': ['🌿', '🌸', '🌻', '🍀', '🌷', '☀️', '🌈', '🍃', '🌼', '🌵', '🌙', '🦋'],
  'emoji-travel': ['✈️', '🗺️', '🏝️', '🚗', '🧳', '🗼', '🏔️', '🚂', '⛵', '📸', '🌍', '🏖️'],
  'emoji-food': ['🍕', '🍔', '🍩', '🍣', '🌮', '🍓', '🍰', '🍜', '🥐', '🍦', '🍉', '☕'],
  'emoji-party': ['🎉', '🎈', '🎁', '🥳', '🎊', '🍾', '🎂', '✨', '🪅', '🎆', '🥂', '🎀'],
  'emoji-animals': ['🐶', '🐱', '🐼', '🦊', '🐨', '🐵', '🐰', '🦁', '🐧', '🐯', '🐻', '🐸'],
  'emoji-sports': ['⚽', '🏀', '🏏', '🎾', '🏆', '🏈', '🏐', '🥇', '🏓', '⛳', '🏸', '🚴'],
  'emoji-work': ['💼', '💻', '📈', '☕', '📅', '✅', '📝', '💡', '📊', '🖇️', '📌', '🚀'],
  'emoji-space': ['🚀', '🪐', '⭐', '🌙', '🛸', '☄️', '🌌', '👩‍🚀', '🌟', '🔭', '🌎', '✨'],
} as const;

function emojiTheme(
  id: keyof typeof EMOJI_SETS,
  stops: string[],
  bubble: { light: string; dark: string },
): RichChatVisual {
  return {
    stops,
    angle: 160,
    bubble,
    art: (_t, dark) => [emojiTile(EMOJI_SETS[id], 'normal', dark ? 0.42 : 0.6)],
  };
}

const B = (light: string, dark = light) => ({ light, dark });

// ----- Nature scenes -----

const alpine = (t: Tone): ArtLayer[] => [
  cover(
    `<defs>${rad('sun', t('#FFF4D6'), 0.95)}</defs>` +
      `<circle cx="1180" cy="300" r="260" fill="url(#sun)"/><circle cx="1180" cy="300" r="70" fill="${t('#FFF7E0')}"/>` +
      `<path d="${ridge(4, 560, 150, 1600, 1200, 6, true)}" fill="${t('#A9B8D6')}"/>` +
      `<path d="${ridge(9, 700, 120, 1600, 1200, 7, true)}" fill="${t('#7D8FB8')}"/>` +
      `<path d="${ridge(15, 860, 90, 1600, 1200, 8, true)}" fill="${t('#55678F')}"/>` +
      `<path d="${ridge(21, 1010, 40, 1600, 1200, 6)}" fill="${t('#3A4868')}"/>` +
      `<path d="M300 470 L360 560 L320 548 L290 590 L262 545 L232 560 Z M960 420 L1030 520 L990 505 L960 545 L930 505 L890 520 Z" fill="${t('#FFFFFF')}" opacity="0.85"/>`,
  ),
];

const dunes = (t: Tone): ArtLayer[] => [
  cover(
    `<defs>${rad('s', t('#FFE7B0'), 0.9)}</defs><circle cx="420" cy="360" r="300" fill="url(#s)"/><circle cx="420" cy="360" r="90" fill="${t('#FFF1C9')}"/>` +
      `<path d="${ridge(3, 760, 80, 1600, 1200, 4)}" fill="${t('#E9B872')}"/>` +
      `<path d="${ridge(8, 880, 70, 1600, 1200, 4)}" fill="${t('#D99A55')}"/>` +
      `<path d="${ridge(12, 1010, 60, 1600, 1200, 3)}" fill="${t('#C07C3E')}"/>`,
  ),
];

const beach = (t: Tone): ArtLayer[] => [
  cover(
    `<circle cx="1260" cy="260" r="90" fill="${t('#FFE58A')}"/>` +
      cloud(380, 240, 1.4, t('#FFFFFF'), 0.9) +
      cloud(860, 170, 1, t('#FFFFFF'), 0.75) +
      `<rect x="0" y="640" width="1600" height="560" fill="${t('#2FA6C9')}"/>` +
      `<rect x="0" y="640" width="1600" height="60" fill="${t('#5BC4DF')}"/>` +
      [700, 760, 820]
        .map(
          (y, i) =>
            `<path d="M0 ${y} q100 -18 200 0 t200 0 t200 0 t200 0 t200 0 t200 0 t200 0 t200 0" stroke="${t('#FFFFFF')}" stroke-width="5" fill="none" opacity="${0.5 - i * 0.12}"/>`,
        )
        .join('') +
      `<path d="M0 1200 L0 940 Q420 860 820 930 T1600 900 L1600 1200 Z" fill="${t('#F3D9A4')}"/>` +
      `<path d="M0 960 Q420 880 820 950 T1600 920" stroke="${t('#FFFFFF')}" stroke-width="10" fill="none" opacity="0.7"/>` +
      // A palm.
      `<path d="M1300 1100 Q1320 940 1270 800" stroke="${t('#6B4A2B')}" stroke-width="22" fill="none" stroke-linecap="round"/>` +
      [
        [-160, -40],
        [-120, 60],
        [140, -50],
        [120, 60],
        [0, -120],
      ]
        .map(
          ([dx, dy]) =>
            `<path d="M1270 800 Q${1270 + dx! * 0.5} ${800 + dy! - 60} ${1270 + dx!} ${800 + dy!}" stroke="${t('#2F7D4A')}" stroke-width="26" fill="none" stroke-linecap="round"/>`,
        )
        .join(''),
  ),
];

const waves = (t: Tone): ArtLayer[] => {
  const cols = ['#CFEFFF', '#9ED8F6', '#62B6E8', '#3C8FD3', '#2A6CB4', '#1E4E8C'];
  return [
    cover(
      cols
        .map((c, i) => {
          const y = 260 + i * 160;
          return `<path d="M0 ${y} C200 ${y - 70} 400 ${y + 70} 600 ${y} S1000 ${y - 70} 1200 ${y} S1500 ${y + 60} 1600 ${y - 10} L1600 1200 L0 1200 Z" fill="${t(c)}"/>`;
        })
        .join(''),
    ),
  ];
};

const forest = (t: Tone): ArtLayer[] => [
  cover(
    `<path d="${ridge(2, 600, 60, 1600, 1200, 5)}" fill="${t('#B9D3C5')}"/>` +
      pines(5, 700, t('#8DB4A1'), 0.8) +
      `<rect x="0" y="700" width="1600" height="500" fill="${t('#8DB4A1')}"/>` +
      pines(7, 860, t('#5E8F78'), 1.1) +
      `<rect x="0" y="860" width="1600" height="340" fill="${t('#5E8F78')}"/>` +
      pines(11, 1040, t('#2F5D4A'), 1.4) +
      `<rect x="0" y="1040" width="1600" height="160" fill="${t('#2F5D4A')}"/>` +
      `<rect x="0" y="640" width="1600" height="120" fill="${t('#FFFFFF')}" opacity="0.18"/>`,
  ),
];

const meadow = (t: Tone): ArtLayer[] => {
  const r = rng(17);
  let flowers = '';
  const petals = ['#F472B6', '#FBBF24', '#FFFFFF', '#A78BFA', '#FB7185'];
  for (let i = 0; i < 70; i++) {
    const y = 900 + r() * 290;
    flowers += flower(
      f(r() * 1600),
      f(y),
      0.6 + (y - 900) / 300,
      t(petals[i % petals.length]!),
      t('#F59E0B'),
    );
  }
  return [
    cover(
      cloud(300, 220, 1.2, t('#FFFFFF'), 0.85) +
        cloud(1200, 300, 1, t('#FFFFFF'), 0.7) +
        `<path d="${ridge(6, 720, 60, 1600, 1200, 4)}" fill="${t('#9BD17A')}"/>` +
        `<path d="${ridge(10, 860, 50, 1600, 1200, 4)}" fill="${t('#6DB65B')}"/>` +
        flowers,
    ),
  ];
};

const botanical = (t: Tone): ArtLayer[] => {
  const r = rng(23);
  let leaves = '';
  const greens = ['#2F855A', '#38A169', '#276749', '#48BB78'];
  for (let i = 0; i < 22; i++)
    leaves += leaf(
      r() * 1600,
      r() * 1200,
      1.6 + r() * 1.8,
      r() * 360,
      t(greens[i % greens.length]!),
      t('#C6F6D5'),
    );
  return [cover(leaves)];
};

const clouds = (t: Tone): ArtLayer[] => {
  const r = rng(41);
  let c = '';
  for (let i = 0; i < 12; i++)
    c += cloud(f(r() * 1600), f(150 + r() * 950), 0.9 + r() * 1.6, t('#FFFFFF'), 0.55 + r() * 0.4);
  return [cover(c)];
};

const sunrise = (t: Tone): ArtLayer[] => [
  cover(
    `<defs>${rad('g', t('#FFE6A3'), 0.9)}</defs><circle cx="800" cy="820" r="520" fill="url(#g)"/>` +
      Array.from({ length: 14 }, (_, i) => {
        const a = Math.PI + (i / 13) * Math.PI;
        return `<line x1="800" y1="820" x2="${f(800 + Math.cos(a) * 900)}" y2="${f(820 + Math.sin(a) * 900)}" stroke="${t('#FFFFFF')}" stroke-width="14" opacity="0.12"/>`;
      }).join('') +
      `<circle cx="800" cy="820" r="150" fill="${t('#FFD26A')}"/>` +
      `<path d="${ridge(13, 840, 50, 1600, 1200, 4)}" fill="${t('#E07A5F')}"/>` +
      `<path d="${ridge(19, 960, 40, 1600, 1200, 4)}" fill="${t('#9C4F5A')}"/>` +
      `<path d="${ridge(29, 1080, 30, 1600, 1200, 3)}" fill="${t('#5D3550')}"/>`,
  ),
];

const sunsetLake = (t: Tone): ArtLayer[] => [
  cover(
    `<circle cx="800" cy="640" r="140" fill="${t('#FFB36B')}"/>` +
      `<path d="${ridge(31, 660, 70, 1600, 1200, 5, true)}" fill="${t('#5A3A6E')}"/>` +
      `<rect x="0" y="700" width="1600" height="500" fill="${t('#3E2D5C')}"/>` +
      Array.from(
        { length: 9 },
        (_, i) =>
          `<rect x="${f(800 - (130 - i * 12))}" y="${730 + i * 34}" width="${f((130 - i * 12) * 2)}" height="8" rx="4" fill="${t('#FFB36B')}" opacity="${f(0.75 - i * 0.07)}"/>`,
      ).join(''),
  ),
];

const galaxy = (t: Tone): ArtLayer[] => [
  cover(
    `<defs>${rad('n1', t('#7C3AED'), 0.7)}${rad('n2', t('#EC4899'), 0.55)}${rad('n3', t('#06B6D4'), 0.45)}</defs>` +
      `<ellipse cx="600" cy="500" rx="700" ry="300" fill="url(#n1)" transform="rotate(-20 600 500)"/>` +
      `<ellipse cx="1050" cy="700" rx="520" ry="260" fill="url(#n2)" transform="rotate(-20 1050 700)"/>` +
      `<ellipse cx="400" cy="850" rx="420" ry="200" fill="url(#n3)"/>` +
      stars(3, 260, 1600, 1200, '#FFFFFF', 2.2),
  ),
];

const starryNight = (t: Tone): ArtLayer[] => [
  cover(
    stars(9, 180, 1600, 800, '#FFFFFF', 1.6) +
      `<defs>${rad('m', t('#FFF7D6'), 0.5)}</defs><circle cx="1200" cy="260" r="200" fill="url(#m)"/>` +
      `<circle cx="1200" cy="260" r="70" fill="${t('#FFF4C2')}"/><circle cx="1228" cy="244" r="64" fill="${t('#1B2550')}"/>` +
      `<path d="${ridge(37, 940, 70, 1600, 1200, 5)}" fill="${t('#1A2147')}"/>` +
      `<path d="${ridge(43, 1060, 50, 1600, 1200, 4)}" fill="${t('#111733')}"/>`,
  ),
];

const northernLights = (t: Tone): ArtLayer[] => [
  cover(
    `<defs>${lin('a1', [t('#34D399'), t('#22D3EE'), t('#34D39900')], 1, 0)}${lin('a2', [t('#A78BFA'), t('#34D399'), t('#A78BFA00')], 1, 0)}</defs>` +
      stars(51, 120, 1600, 700, '#FFFFFF', 1.4) +
      `<path d="M-100 420 C300 220 600 520 900 300 S1400 260 1700 380 L1700 520 C1400 420 1100 520 800 480 S200 560 -100 600 Z" fill="url(#a1)" opacity="0.55"/>` +
      `<path d="M-100 560 C300 380 700 640 1000 450 S1500 470 1700 520 L1700 640 C1300 600 1000 680 700 640 S200 700 -100 720 Z" fill="url(#a2)" opacity="0.45"/>` +
      `<path d="${ridge(57, 980, 50, 1600, 1200, 6, true)}" fill="${t('#E6EEF7')}"/>` +
      pines(61, 1100, t('#14304A'), 0.9),
  ),
];

const autumn = (t: Tone): ArtLayer[] => {
  const r = rng(71);
  let leaves = '';
  const c = ['#E76F51', '#F4A261', '#E9C46A', '#C0392B', '#D35400'];
  for (let i = 0; i < 16; i++)
    leaves += maple(r() * 240, r() * 240, 0.7 + r() * 0.6, r() * 360, t(c[i % c.length]!)).replace(
      'fill=',
      'opacity="0.8" fill=',
    );
  return [tile(240, 240, leaves)];
};

// ----- Minimal -----

const geo = (t: Tone): ArtLayer[] => [
  tile(
    80,
    80,
    `<path d="M0 40 L40 0 L80 40 L40 80 Z" fill="none" stroke="${t('#B8BEC8')}" stroke-width="1"/><circle cx="40" cy="40" r="3" fill="${t('#B8BEC8')}"/>`,
  ),
];
const triangles = (t: Tone): ArtLayer[] => [
  tile(
    60,
    52,
    `<path d="M0 52 L30 0 L60 52 Z M30 0 L60 52" fill="none" stroke="${t('#C9CED6')}" stroke-width="1"/>`,
  ),
];
const grain = (t: Tone): ArtLayer[] => {
  const r = rng(83);
  let d = '';
  for (let i = 0; i < 220; i++)
    d += `<rect x="${f(r() * 120)}" y="${f(r() * 120)}" width="1.2" height="1.2" fill="${t(r() > 0.5 ? '#8A8F98' : '#FFFFFF')}" opacity="${f(0.15 + r() * 0.3)}"/>`;
  return [tile(120, 120, d)];
};
const arches = (t: Tone): ArtLayer[] => [
  tile(
    90,
    120,
    `<path d="M10 120 L10 55 A35 35 0 0 1 80 55 L80 120" fill="none" stroke="${t('#9AA0A8')}" stroke-width="1.4"/><path d="M25 120 L25 60 A20 20 0 0 1 65 60 L65 120" fill="none" stroke="${t('#9AA0A8')}" stroke-width="1" opacity="0.6"/>`,
  ),
];
const terrazzo = (t: Tone): ArtLayer[] => {
  const r = rng(97);
  const c = ['#E07A5F', '#81B29A', '#F2CC8F', '#3D405B', '#C9ADA7'];
  let d = '';
  for (let i = 0; i < 26; i++) {
    const x = r() * 200;
    const y = r() * 200;
    const s = 3 + r() * 8;
    d += `<path d="M${f(x)} ${f(y)} l${f(s)} ${f(s * 0.3)} l${f(-s * 0.4)} ${f(s)} l${f(-s * 0.9)} ${f(-s * 0.4)} Z" fill="${t(c[i % c.length]!)}" opacity="0.55"/>`;
  }
  return [tile(200, 200, d)];
};
const fineLines = (t: Tone): ArtLayer[] => [
  tile(
    200,
    40,
    `<path d="M0 20 C50 4 50 36 100 20 S150 4 200 20" fill="none" stroke="${t('#AEB4BD')}" stroke-width="1"/>`,
  ),
];
const linenWeave = (t: Tone): ArtLayer[] => [
  tile(
    8,
    8,
    `<path d="M0 0H8M0 4H8" stroke="${t('#CDBFA6')}" stroke-width="0.8"/><path d="M0 0V8M4 0V8" stroke="${t('#D8CBB4')}" stroke-width="0.6"/>`,
  ),
];

// ----- Abstract -----

const blobs = (t: Tone): ArtLayer[] => [
  cover(
    `<path d="M200 300 C380 120 620 180 640 380 C660 580 420 700 260 620 C100 540 40 460 200 300 Z" fill="${t('#F9A8D4')}" opacity="0.8"/>` +
      `<path d="M1100 160 C1300 80 1500 220 1460 420 C1420 620 1180 640 1060 520 C940 400 940 230 1100 160 Z" fill="${t('#93C5FD')}" opacity="0.8"/>` +
      `<path d="M700 760 C900 640 1160 720 1180 900 C1200 1080 940 1160 760 1100 C580 1040 520 880 700 760 Z" fill="${t('#FDE68A')}" opacity="0.8"/>` +
      `<circle cx="1400" cy="980" r="120" fill="${t('#A7F3D0')}" opacity="0.85"/><circle cx="160" cy="1000" r="90" fill="${t('#C4B5FD')}" opacity="0.85"/>`,
  ),
];
const cubes = (t: Tone): ArtLayer[] => [
  tile(
    60,
    104,
    `<path d="M30 0 L60 17 L30 34 L0 17 Z" fill="${t('#E5E7EB')}"/><path d="M0 17 L30 34 L30 69 L0 52 Z" fill="${t('#9CA3AF')}"/><path d="M60 17 L30 34 L30 69 L60 52 Z" fill="${t('#6B7280')}"/>` +
      `<path d="M0 52 L30 69 L0 86 Z M60 52 L30 69 L60 86 Z" fill="${t('#E5E7EB')}"/><path d="M0 86 L30 69 L30 104 L0 104 Z" fill="${t('#6B7280')}"/><path d="M60 86 L30 69 L30 104 L60 104 Z" fill="${t('#9CA3AF')}"/>`,
  ),
];
const fluid = (t: Tone): ArtLayer[] => [
  cover(
    `<defs>${rad('a', t('#F472B6'))}${rad('b', t('#60A5FA'))}${rad('c', t('#FBBF24'))}${rad('d', t('#34D399'))}</defs>` +
      `<circle cx="300" cy="300" r="620" fill="url(#a)" opacity="0.85"/><circle cx="1300" cy="250" r="600" fill="url(#b)" opacity="0.85"/>` +
      `<circle cx="1200" cy="1050" r="620" fill="url(#c)" opacity="0.8"/><circle cx="350" cy="1050" r="560" fill="url(#d)" opacity="0.75"/>`,
  ),
];
const memphis = (t: Tone): ArtLayer[] => [
  tile(
    200,
    200,
    `<path d="M20 30 l20 -20 l20 20 l20 -20" fill="none" stroke="${t('#F472B6')}" stroke-width="5" stroke-linecap="round"/>` +
      `<circle cx="150" cy="40" r="14" fill="none" stroke="${t('#60A5FA')}" stroke-width="5"/>` +
      `<path d="M120 150 l24 -40 l24 40 Z" fill="${t('#FBBF24')}"/>` +
      `<rect x="30" y="120" width="30" height="30" fill="${t('#34D399')}" transform="rotate(20 45 135)"/>` +
      `<path d="M90 90 h18 M99 81 v18" stroke="${t('#111827')}" stroke-width="4" stroke-linecap="round"/>` +
      `<circle cx="180" cy="180" r="4" fill="${t('#111827')}"/><circle cx="12" cy="185" r="4" fill="${t('#111827')}"/>`,
  ),
];
const digital = (t: Tone): ArtLayer[] => {
  let g = '';
  for (let i = -12; i <= 12; i++)
    g += `<line x1="${800 + i * 30}" y1="700" x2="${800 + i * 260}" y2="1200" stroke="${t('#F0ABFC')}" stroke-width="2" opacity="0.7"/>`;
  for (let k = 0; k < 9; k++) {
    const y = 700 + Math.pow(k / 8, 1.8) * 500;
    g += `<line x1="0" y1="${f(y)}" x2="1600" y2="${f(y)}" stroke="${t('#F0ABFC')}" stroke-width="2" opacity="0.7"/>`;
  }
  return [
    cover(
      `<defs>${lin('sun', [t('#FDE047'), t('#F472B6')])}</defs>` +
        stars(13, 90, 1600, 600, '#FFFFFF', 1.3) +
        `<circle cx="800" cy="560" r="220" fill="url(#sun)"/>` +
        [600, 640, 675, 705]
          .map(
            (y, i) =>
              `<rect x="560" y="${y}" width="480" height="${6 + i * 2}" fill="${t('#2E1065')}"/>`,
          )
          .join('') +
        `<rect x="0" y="700" width="1600" height="500" fill="${t('#2E1065')}"/>` +
        g,
    ),
  ];
};
const glassOrbs = (t: Tone): ArtLayer[] => [
  cover(
    [
      [300, 320, 220],
      [1250, 260, 260],
      [900, 860, 300],
      [250, 980, 160],
    ]
      .map(
        ([x, y, r]) =>
          `<circle cx="${x}" cy="${y}" r="${r}" fill="${t('#FFFFFF')}" opacity="0.18" stroke="${t('#FFFFFF')}" stroke-opacity="0.55" stroke-width="3"/><ellipse cx="${x! - r! * 0.35}" cy="${y! - r! * 0.4}" rx="${r! * 0.3}" ry="${r! * 0.14}" fill="${t('#FFFFFF')}" opacity="0.35" transform="rotate(-30 ${x! - r! * 0.35} ${y! - r! * 0.4})"/>`,
      )
      .join(''),
  ),
];
const circuit = (t: Tone): ArtLayer[] => [
  tile(
    160,
    160,
    `<g stroke="${t('#2DD4BF')}" stroke-width="2" fill="none" opacity="0.55"><path d="M0 40 H50 L70 60 H160"/><path d="M40 0 V30 L60 50 V100 L80 120 V160"/><path d="M110 0 V40 L130 60 V160"/><path d="M0 120 H40 L60 140 H100"/></g>` +
      `<g fill="${t('#5EEAD4')}"><circle cx="50" cy="40" r="4"/><circle cx="60" cy="100" r="4"/><circle cx="130" cy="60" r="4"/><circle cx="100" cy="140" r="4"/></g>`,
  ),
];
const ribbons = (t: Tone): ArtLayer[] => [
  cover(
    `<defs>${lin('r1', [t('#8B5CF6'), t('#EC4899')], 1, 0)}${lin('r2', [t('#06B6D4'), t('#3B82F6')], 1, 0)}${lin('r3', [t('#F59E0B'), t('#EF4444')], 1, 0)}</defs>` +
      `<path d="M-100 300 C300 100 700 600 1100 300 S1600 200 1700 300" stroke="url(#r1)" stroke-width="120" fill="none" stroke-linecap="round" opacity="0.85"/>` +
      `<path d="M-100 700 C400 500 800 1000 1200 700 S1600 600 1700 720" stroke="url(#r2)" stroke-width="100" fill="none" stroke-linecap="round" opacity="0.8"/>` +
      `<path d="M-100 1050 C300 900 800 1250 1700 980" stroke="url(#r3)" stroke-width="80" fill="none" stroke-linecap="round" opacity="0.8"/>`,
  ),
];
const bokeh = (t: Tone): ArtLayer[] => {
  const r = rng(101);
  const c = ['#F472B6', '#60A5FA', '#FBBF24', '#A78BFA', '#34D399'];
  let d = `<defs>${c.map((x, i) => rad(`k${i}`, t(x), 0.75)).join('')}</defs>`;
  for (let i = 0; i < 40; i++)
    d += `<circle cx="${f(r() * 1600)}" cy="${f(r() * 1200)}" r="${f(30 + r() * 110)}" fill="url(#k${i % c.length})" opacity="${f(0.4 + r() * 0.6)}"/>`;
  return [cover(d)];
};
const topography = (t: Tone): ArtLayer[] => {
  let d = '';
  for (const [cx, cy, n] of [
    [300, 300, 9],
    [1200, 800, 11],
    [1350, 200, 6],
  ] as const) {
    const r = rng(cx + cy);
    for (let k = 1; k <= n; k++) {
      const rr = k * 38;
      const pts = Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        const w = rr * (0.85 + r() * 0.3);
        return [cx + Math.cos(a) * w * 1.3, cy + Math.sin(a) * w];
      });
      d += `<path d="M${pts.map((p) => `${f(p[0]!)} ${f(p[1]!)}`).join(' L')} Z" fill="none" stroke="${t('#A3A88F')}" stroke-width="1.6" stroke-linejoin="round"/>`;
    }
  }
  return [cover(d)];
};

// ----- Premium -----

const deco = (t: Tone): ArtLayer[] => [
  tile(
    120,
    60,
    `<g fill="none" stroke="${t('#D4AF37')}" stroke-width="1.4" opacity="0.75">` +
      [0, 120]
        .map((x) =>
          [12, 24, 36, 48, 60]
            .map((r) => `<path d="M${x - r} 60 A${r} ${r} 0 0 1 ${x + r} 60"/>`)
            .join(''),
        )
        .join('') +
      [12, 24, 36, 48]
        .map((r) => `<path d="M${60 - r} 30 A${r} ${r} 0 0 1 ${60 + r} 30"/>`)
        .join('') +
      `</g>`,
  ),
];
const cyberpunk = (t: Tone): ArtLayer[] => {
  const r = rng(131);
  let city = '';
  let x = 0;
  while (x < 1600) {
    const w = 60 + r() * 110;
    const h = 260 + r() * 520;
    city += `<rect x="${f(x)}" y="${f(1200 - h)}" width="${f(w - 8)}" height="${f(h)}" fill="${t('#140A2E')}"/>`;
    for (let wy = 1200 - h + 20; wy < 1180; wy += 26)
      for (let wx = x + 10; wx < x + w - 20; wx += 18)
        if (r() > 0.62)
          city += `<rect x="${f(wx)}" y="${f(wy)}" width="8" height="12" fill="${t(r() > 0.5 ? '#F472B6' : '#22D3EE')}" opacity="0.9"/>`;
    x += w;
  }
  return [
    cover(
      `<defs>${rad('glow', t('#F472B6'), 0.55)}</defs><ellipse cx="800" cy="760" rx="900" ry="360" fill="url(#glow)"/>` +
        `<path d="M0 520 H1600" stroke="${t('#22D3EE')}" stroke-width="3" opacity="0.5"/>` +
        city,
    ),
  ];
};
const glassPanes = (t: Tone): ArtLayer[] => [
  cover(
    [
      [180, 160, 520, 380, -8],
      [760, 260, 600, 420, 6],
      [380, 640, 560, 380, 4],
      [1040, 760, 460, 340, -6],
    ]
      .map(
        ([x, y, w, h, a]) =>
          `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="48" fill="${t('#FFFFFF')}" opacity="0.16" stroke="${t('#FFFFFF')}" stroke-opacity="0.5" stroke-width="2" transform="rotate(${a} ${x! + w! / 2} ${y! + h! / 2})"/>`,
      )
      .join(''),
  ),
];
const marble = (t: Tone): ArtLayer[] => {
  const r = rng(149);
  let d = '';
  for (let i = 0; i < 14; i++) {
    const y = r() * 1200;
    d += `<path d="M-50 ${f(y)} C${f(300 + r() * 200)} ${f(y - 200 + r() * 400)} ${f(900 + r() * 200)} ${f(y - 200 + r() * 400)} 1650 ${f(y + (r() - 0.5) * 400)}" stroke="${t(i % 3 ? '#9CA3AF' : '#E5E7EB')}" stroke-width="${f(0.8 + r() * 2.4)}" fill="none" opacity="${f(0.15 + r() * 0.35)}"/>`;
  }
  return [cover(d)];
};
const damask = (t: Tone): ArtLayer[] => [
  tile(
    64,
    64,
    `<path d="M32 4 L60 32 L32 60 L4 32 Z" fill="none" stroke="${t('#D4AF37')}" stroke-width="1" opacity="0.55"/><circle cx="32" cy="32" r="4" fill="${t('#D4AF37')}" opacity="0.55"/>`,
  ),
];
const sheen = (t: Tone): ArtLayer[] => [
  cover(
    `<defs>${lin('sh', [t('#FFFFFF00'), t('#FFFFFF'), t('#FFFFFF00')], 1, 1)}</defs>` +
      `<rect x="-400" y="300" width="2400" height="260" fill="url(#sh)" opacity="0.35" transform="rotate(-25 800 600)"/>` +
      `<rect x="-400" y="720" width="2400" height="120" fill="url(#sh)" opacity="0.25" transform="rotate(-25 800 600)"/>`,
  ),
];
const goldLines = (t: Tone): ArtLayer[] => [
  tile(
    100,
    100,
    `<path d="M0 50 L50 0 L100 50 L50 100 Z M25 50 L50 25 L75 50 L50 75 Z" fill="none" stroke="${t('#E2C275')}" stroke-width="1" opacity="0.5"/>`,
  ),
];
const auroraFlow = (t: Tone): ArtLayer[] => [
  cover(
    `<defs>${rad('x', t('#34D399'), 0.7)}${rad('y', t('#8B5CF6'), 0.7)}${rad('z', t('#22D3EE'), 0.6)}</defs>` +
      `<ellipse cx="400" cy="400" rx="700" ry="320" fill="url(#x)"/><ellipse cx="1200" cy="600" rx="720" ry="340" fill="url(#y)"/><ellipse cx="700" cy="1000" rx="680" ry="300" fill="url(#z)"/>` +
      stars(171, 80, 1600, 1200, '#FFFFFF', 1.2),
  ),
];

const solid = (hex: string, bubbleLight: string, bubbleDark = bubbleLight): RichChatVisual => ({
  stops: [hex],
  bubble: B(bubbleLight, bubbleDark),
});

/** The library's visuals by theme id (ids from CHAT_THEME_LIBRARY in @sampledge/contracts). */
export const RICH_CHAT_VISUALS: Record<string, RichChatVisual> = {
  // Gradients
  'grad-indigo-dream': {
    stops: ['#4F7CFF', '#7C5CFF', '#B06CFF'],
    angle: 155,
    bubble: B('#3730A3', '#6366F1'),
  },
  'grad-peach-glow': {
    stops: ['#FF8FB1', '#FFA987', '#FFC46B'],
    angle: 160,
    bubble: B('#BE185D', '#DB2777'),
  },
  'grad-black-gold': {
    stops: ['#0B0B0F', '#2A2216', '#B8892D'],
    angle: 165,
    bubble: B('#A57A1F', '#B8892D'),
    dark: true,
  },
  'grad-lagoon': {
    stops: ['#34D399', '#2DD4BF', '#22D3EE'],
    angle: 150,
    bubble: B('#0F766E', '#0D9488'),
  },
  'grad-sunset': {
    stops: ['#FDBA74', '#FB7185', '#A855F7'],
    angle: 170,
    bubble: B('#9D174D', '#BE185D'),
  },
  'grad-deep-ocean': {
    stops: ['#0B2447', '#19376D', '#2F80ED'],
    angle: 170,
    bubble: B('#1D4ED8', '#2563EB'),
    dark: true,
  },
  'grad-neon-pulse': {
    stops: ['#FF2E97', '#7A2BFF', '#00E5FF'],
    angle: 135,
    bubble: B('#6D28D9', '#7C3AED'),
  },
  'grad-pastel-sky': {
    stops: ['#E9D5FF', '#CFFAFE', '#FBCFE8'],
    angle: 150,
    bubble: B('#7C3AED', '#8B5CF6'),
  },
  'grad-midnight-plum': {
    stops: ['#14061F', '#2D0F3F', '#4C1D57'],
    angle: 170,
    bubble: B('#86198F', '#A21CAF'),
    dark: true,
  },
  'grad-prism': {
    stops: ['#F87171', '#FBBF24', '#34D399', '#60A5FA', '#A78BFA'],
    angle: 135,
    bubble: B('#4338CA', '#4F46E5'),
  },
  'grad-cotton-candy': {
    stops: ['#FBC2EB', '#A6C1EE'],
    angle: 160,
    bubble: B('#BE185D', '#DB2777'),
  },
  'grad-mango': {
    stops: ['#FDE047', '#FDBA74', '#FB923C'],
    angle: 165,
    bubble: B('#C2410C', '#EA580C'),
  },
  'grad-steel': {
    stops: ['#CBD5E1', '#94A3B8', '#64748B'],
    angle: 170,
    bubble: B('#1E293B', '#334155'),
  },
  'grad-berry': {
    stops: ['#F43F5E', '#C026D3', '#7C3AED'],
    angle: 150,
    bubble: B('#701A75', '#86198F'),
  },
  'grad-mint': {
    stops: ['#D1FAE5', '#A7F3D0', '#99F6E4'],
    angle: 160,
    bubble: B('#047857', '#059669'),
  },
  'grad-emerald-night': {
    stops: ['#022C22', '#064E3B', '#0F766E'],
    angle: 165,
    bubble: B('#059669', '#10B981'),
    dark: true,
  },
  // Nature
  'nature-alpine': {
    stops: ['#BFD7F5', '#F8D9C4'],
    angle: 180,
    art: alpine,
    bubble: B('#334E8C', '#4A68B0'),
  },
  'nature-dunes': {
    stops: ['#FBD6A1', '#F6B26B'],
    angle: 180,
    art: dunes,
    bubble: B('#9A4A12', '#B45309'),
  },
  'nature-beach': {
    stops: ['#8FD3F4', '#D7F0FB'],
    angle: 180,
    art: beach,
    bubble: B('#0369A1', '#0284C7'),
  },
  'nature-waves': {
    stops: ['#E6F6FF', '#CFEFFF'],
    angle: 180,
    art: waves,
    bubble: B('#1E40AF', '#2563EB'),
  },
  'nature-forest': {
    stops: ['#DDEBE3', '#C9DED3'],
    angle: 180,
    art: forest,
    bubble: B('#22543D', '#2F855A'),
  },
  'nature-meadow': {
    stops: ['#BEE3F8', '#E6F6FF'],
    angle: 180,
    art: meadow,
    bubble: B('#2F855A', '#38A169'),
  },
  'nature-botanical': {
    stops: ['#1F4D3A', '#14532D'],
    angle: 160,
    art: botanical,
    bubble: B('#166534', '#15803D'),
    dark: true,
  },
  'nature-clouds': {
    stops: ['#7DB9F2', '#BFE0FB'],
    angle: 180,
    art: clouds,
    bubble: B('#1D4ED8', '#2563EB'),
  },
  'nature-sunrise': {
    stops: ['#FDE2C3', '#F9B48A', '#F28B82'],
    angle: 180,
    art: sunrise,
    bubble: B('#9C4F5A', '#B85D6A'),
  },
  'nature-sunset-lake': {
    stops: ['#F8A170', '#C4618A', '#5B3A7A'],
    angle: 180,
    art: sunsetLake,
    bubble: B('#6D28D9', '#7C3AED'),
  },
  'nature-galaxy': {
    stops: ['#0B0620', '#1A0B3D', '#0B1030'],
    angle: 160,
    art: galaxy,
    bubble: B('#7C3AED', '#8B5CF6'),
    dark: true,
  },
  'nature-starry-night': {
    stops: ['#0F1638', '#1B2550', '#2A3570'],
    angle: 180,
    art: starryNight,
    bubble: B('#3B4BA8', '#4C5DC4'),
    dark: true,
  },
  'nature-northern-lights': {
    stops: ['#04121F', '#0A2238', '#0E3550'],
    angle: 180,
    art: northernLights,
    bubble: B('#0F766E', '#0D9488'),
    dark: true,
  },
  'nature-autumn': {
    stops: ['#FFF4E0', '#FDE8CC'],
    angle: 160,
    art: autumn,
    bubble: B('#B45309', '#C2410C'),
  },
  // Minimal
  'min-paper': solid('#FBFBF8', '#2563EB', '#3B82F6'),
  'min-soft-grey': solid('#ECEEF2', '#374151', '#4B5563'),
  'min-cream': solid('#F7F1E3', '#8A6D3B', '#A27F45'),
  'min-beige': { stops: ['#EADFCB'], art: linenWeave, bubble: B('#7C5A3A', '#8F6A45') },
  'min-geo': { stops: ['#F4F5F7'], art: geo, bubble: B('#334155', '#475569') },
  'min-triangles': { stops: ['#F7F7F9'], art: triangles, bubble: B('#1F2937', '#374151') },
  'min-grain': { stops: ['#EFEDE8'], art: grain, bubble: B('#44403C', '#57534E') },
  'min-arches': { stops: ['#F2F2F2'], art: arches, bubble: B('#111827', '#1F2937') },
  'min-terrazzo': { stops: ['#F6F1EA'], art: terrazzo, bubble: B('#3D405B', '#4F5375') },
  'min-lines': { stops: ['#F5F7FA'], art: fineLines, bubble: B('#0F766E', '#0D9488') },
  // Abstract
  'abs-blobs': {
    stops: ['#FDF2F8', '#EFF6FF'],
    angle: 150,
    art: blobs,
    bubble: B('#7C3AED', '#8B5CF6'),
  },
  'abs-cubes': { stops: ['#E5E7EB'], art: cubes, bubble: B('#1F2937', '#374151') },
  'abs-fluid': {
    stops: ['#FCE7F3', '#E0F2FE'],
    angle: 150,
    art: fluid,
    bubble: B('#9D174D', '#BE185D'),
  },
  'abs-memphis': { stops: ['#FFF8EC'], art: memphis, bubble: B('#DB2777', '#EC4899') },
  'abs-digital': {
    stops: ['#120530', '#3B0764'],
    angle: 180,
    art: digital,
    bubble: B('#A21CAF', '#C026D3'),
    dark: true,
  },
  'abs-glass': {
    stops: ['#6366F1', '#A855F7', '#EC4899'],
    angle: 140,
    art: glassOrbs,
    bubble: B('#312E81', '#3730A3'),
  },
  'abs-circuit': {
    stops: ['#042F2E', '#0B3B3A'],
    angle: 160,
    art: circuit,
    bubble: B('#0F766E', '#14B8A6'),
    dark: true,
  },
  'abs-ribbons': {
    stops: ['#FAFAFF', '#F1F5F9'],
    angle: 160,
    art: ribbons,
    bubble: B('#4338CA', '#4F46E5'),
  },
  'abs-bokeh': {
    stops: ['#0B1020', '#1A1F3A'],
    angle: 160,
    art: bokeh,
    bubble: B('#6D28D9', '#7C3AED'),
    dark: true,
  },
  'abs-topography': { stops: ['#F3F1E7'], art: topography, bubble: B('#4D5B2E', '#5F6F38') },
  // Emoji
  'emoji-smileys': emojiTheme('emoji-smileys', ['#FFF7D6', '#FFE9A8'], B('#B45309', '#C2410C')),
  'emoji-hearts': emojiTheme('emoji-hearts', ['#FFE4EC', '#FFD1DF'], B('#BE123C', '#E11D48')),
  'emoji-nature': emojiTheme('emoji-nature', ['#E7F8EC', '#D3F2DD'], B('#15803D', '#16A34A')),
  'emoji-travel': emojiTheme('emoji-travel', ['#E0F2FE', '#DBEAFE'], B('#0369A1', '#0284C7')),
  'emoji-food': emojiTheme('emoji-food', ['#FFF1E6', '#FFE4CC'], B('#C2410C', '#EA580C')),
  'emoji-party': emojiTheme('emoji-party', ['#F3E8FF', '#FCE7F3'], B('#7E22CE', '#9333EA')),
  'emoji-animals': emojiTheme('emoji-animals', ['#FEF3C7', '#ECFCCB'], B('#4D7C0F', '#65A30D')),
  'emoji-sports': emojiTheme('emoji-sports', ['#DCFCE7', '#D1FAE5'], B('#166534', '#15803D')),
  'emoji-work': emojiTheme('emoji-work', ['#EEF2FF', '#E0E7FF'], B('#3730A3', '#4338CA')),
  'emoji-space': {
    ...emojiTheme('emoji-space', ['#0B1030', '#1E1B4B'], B('#6D28D9', '#7C3AED')),
    dark: true,
  },
  // Premium
  'prem-black-gold': {
    stops: ['#0A0A0A', '#17130B'],
    angle: 170,
    art: deco,
    bubble: B('#9C7A2B', '#B08D3A'),
    dark: true,
  },
  'prem-cyberpunk': {
    stops: ['#0D0221', '#261447', '#3B0F5C'],
    angle: 180,
    art: cyberpunk,
    bubble: B('#BE185D', '#DB2777'),
    dark: true,
  },
  'prem-glass': {
    stops: ['#0EA5E9', '#6366F1', '#A855F7'],
    angle: 135,
    art: glassPanes,
    bubble: B('#1E3A8A', '#1E40AF'),
  },
  'prem-onyx': {
    stops: ['#0E0F12', '#1C1F26'],
    angle: 160,
    art: marble,
    bubble: B('#4B5563', '#6B7280'),
    dark: true,
  },
  'prem-velvet': {
    stops: ['#2E0A3B', '#4A1260'],
    angle: 160,
    art: damask,
    bubble: B('#86198F', '#A21CAF'),
    dark: true,
  },
  'prem-rose-gold': {
    stops: ['#F7D9D3', '#E8B4A6', '#C98B7A'],
    angle: 135,
    art: sheen,
    bubble: B('#9F4A3A', '#B4584A'),
  },
  'prem-emerald-luxe': {
    stops: ['#03301F', '#065F46'],
    angle: 160,
    art: goldLines,
    bubble: B('#047857', '#059669'),
    dark: true,
  },
  'prem-dynamic': {
    stops: ['#6366F1', '#EC4899', '#F59E0B', '#10B981', '#6366F1'],
    angle: 120,
    animated: 'shift',
    bubble: B('#312E81', '#3730A3'),
  },
  'prem-aurora-flow': {
    stops: ['#020617', '#0B1B33'],
    angle: 180,
    art: auroraFlow,
    animated: 'drift',
    bubble: B('#0F766E', '#0D9488'),
    dark: true,
  },
  // Solid colours
  'solid-white': solid('#FFFFFF', '#2563EB', '#3B82F6'),
  'solid-black': { ...solid('#0B0B0F', '#3B82F6'), dark: true },
  'solid-grey': solid('#9CA3AF', '#1F2937', '#374151'),
  'solid-charcoal': { ...solid('#2B2F36', '#3B82F6'), dark: true },
  'solid-blue': solid('#3B82F6', '#1E3A8A', '#1E40AF'),
  'solid-navy': { ...solid('#1E2A4A', '#3B82F6'), dark: true },
  'solid-sky': solid('#BAE6FD', '#0369A1', '#0284C7'),
  'solid-teal': solid('#0F766E', '#134E4A', '#115E59'),
  'solid-green': solid('#22C55E', '#14532D', '#166534'),
  'solid-mint': solid('#BBF7D0', '#15803D', '#16A34A'),
  'solid-olive': solid('#5F6B3A', '#2F3A12', '#3B4A16'),
  'solid-red': solid('#EF4444', '#7F1D1D', '#991B1B'),
  'solid-maroon': { ...solid('#6B1D2A', '#BE123C'), dark: true },
  'solid-pink': solid('#EC4899', '#831843', '#9D174D'),
  'solid-blush': solid('#FBCFE8', '#BE185D', '#DB2777'),
  'solid-purple': solid('#8B5CF6', '#3B0764', '#4C1D95'),
  'solid-lavender': solid('#DDD6FE', '#6D28D9', '#7C3AED'),
  'solid-yellow': solid('#FACC15', '#713F12', '#854D0E'),
  'solid-butter': solid('#FEF3C7', '#B45309', '#C2410C'),
  'solid-orange': solid('#F97316', '#7C2D12', '#9A3412'),
  'solid-peach': solid('#FED7AA', '#C2410C', '#EA580C'),
  'solid-beige': solid('#E9DCC6', '#7C5A3A', '#8F6A45'),
  'solid-brown': { ...solid('#6F4E37', '#3F2A1D'), dark: true },
  'solid-midnight': { ...solid('#0B1220', '#3B82F6'), dark: true },
};

/** The light/dark tone transform: dark mode dims light colours, like a phone wallpaper. */
export function richTone(dark: boolean, alreadyDark = false): Tone {
  if (!dark || alreadyDark) return (c) => c;
  return (c) =>
    c.length === 9 ? mix(c.slice(0, 7), '#070A12', 0.6) + c.slice(7) : mix(c, '#070A12', 0.6);
}
