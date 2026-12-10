/**
 * SampConnect app icon variations, all drawn from the official logo: the green speech bubble
 * with a white "S" and a gold dot (the mark on Kunal's SampConnect website). Only colours and
 * finishes change, so every variation stays recognisably SampConnect.
 *
 * `appIconSvg(id)` returns a 1024×1024 SVG. `rounded: false` gives a full-bleed square for
 * iOS (the system rounds it) and Android adaptive icon foregrounds. `animate: true` adds the
 * colour animation of the "Living colours" icons (SMIL, for <img> on the web); phones play
 * them by cross-fading `frame` renders. Home-screen icons are always still pictures.
 */

import { BRAND, LOGO_GEOMETRY } from './brand.js';

/**
 * The mark as one colour with the S cut out (Android themed icons, monochrome uses). For the
 * logo in its colourways use `logoSvg` from brand.ts.
 */
export function logoKnockoutSvg(opts: { size?: number; color?: string } = {}): string {
  const m = LOGO_GEOMETRY;
  const c = opts.color ?? '#FFFFFF';
  const size = opts.size ?? 120;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${m.viewBox}"><defs><mask id="sck"><rect width="120" height="120" fill="#FFFFFF"/><path d="${m.s}" fill="none" stroke="#000000" stroke-width="${m.sWidth}" stroke-linecap="round"/></mask></defs><path d="${m.bubble}" fill="${c}" mask="url(#sck)"/><circle cx="${m.dot.cx}" cy="${m.dot.cy}" r="${m.dot.r}" fill="${c}"/></svg>`;
}

type Finish = 'gloss' | 'depth' | 'neon' | 'glass' | 'carbon' | 'metal' | 'sticker';

interface IconColours {
  /** Tile fill: one colour or gradient stops (top-left to bottom-right). */
  bg: string[];
  /** Bubble fill: one colour or gradient stops (top to bottom). */
  bubble: string[];
  /** The S stroke. */
  s: string;
  dot: string;
  /** Ring round the dot (defaults to white). */
  ring?: string;
}

interface IconDesign extends IconColours {
  finish?: Finish;
  /** Hide the dot (minimalist). */
  noDot?: boolean;
  /** Line art: the bubble is drawn as an outline. */
  outline?: boolean;
  /** Colour animation ("Living colours"): later frames the icon cycles through in the app. */
  frames?: Partial<IconColours>[];
}

const W = '#FFFFFF';
const G = BRAND.green;
const GB = BRAND.greenBright;
const GOLD = BRAND.gold;
const MINT = BRAND.mint;

export const APP_ICON_DESIGNS: Record<string, IconDesign> = {
  // Classic
  original: { bg: [W, '#F2F8F5'], bubble: [G], s: W, dot: GOLD },
  brand: { bg: [GB, G], bubble: [W], s: G, dot: GOLD, finish: 'gloss' },
  dark: { bg: ['#0A2A1F', '#04140E'], bubble: ['#1FA374', G], s: W, dot: GOLD, ring: '#04140E' },
  light: { bg: ['#F3FCF7', '#CFF3E0'], bubble: [GB, G], s: W, dot: GOLD },
  black: { bg: ['#141414', '#000000'], bubble: [W], s: '#000000', dot: GOLD, ring: '#000000' },
  minimal: { bg: [GB], bubble: [W], s: GB, dot: W, noDot: true },
  mono: { bg: [W], bubble: ['#1F2937', '#111111'], s: W, dot: '#9CA3AF' },
  // Colour variations: white bubble on a coloured tile, S in the tile's deep tone
  green: { bg: ['#34D399', GB], bubble: [W], s: G, dot: GOLD },
  mint: { bg: [MINT, '#5FCB98'], bubble: [G], s: W, dot: GOLD },
  forest: {
    bg: ['#14532D', '#052E16'],
    bubble: ['#A7F3D0', '#4ADE80'],
    s: '#052E16',
    dot: GOLD,
    ring: '#052E16',
  },
  blue: { bg: ['#3B82F6', '#1D4ED8'], bubble: [W], s: '#1D4ED8', dot: GOLD },
  sky: { bg: ['#E0F2FE', '#7DD3FC'], bubble: ['#0284C7', '#0369A1'], s: W, dot: GOLD },
  purple: { bg: ['#8B5CF6', '#6D28D9'], bubble: [W], s: '#6D28D9', dot: GOLD },
  lavender: { bg: ['#F5F3FF', '#DDD6FE'], bubble: ['#7C3AED', '#6D28D9'], s: W, dot: GOLD },
  teal: { bg: ['#2DD4BF', '#0F766E'], bubble: [W], s: '#0F766E', dot: GOLD },
  red: { bg: ['#F87171', '#B91C1C'], bubble: [W], s: '#B91C1C', dot: '#FDE047' },
  pink: { bg: ['#F472B6', '#BE185D'], bubble: [W], s: '#BE185D', dot: '#FDE047' },
  orange: { bg: ['#FDBA74', '#EA580C'], bubble: [W], s: '#EA580C', dot: G },
  lemon: { bg: ['#FDE68A', GOLD], bubble: [G], s: W, dot: W, ring: G },
  sunset: { bg: ['#F472B6', '#FB7185', '#F59E0B'], bubble: [W], s: '#E11D48', dot: '#7C3AED' },
  ocean: { bg: ['#22D3EE', '#2563EB', '#1E3A8A'], bubble: [W], s: '#1E40AF', dot: GOLD },
  aurora: { bg: [MINT, '#06B6D4', '#8B5CF6'], bubble: [W], s: G, dot: GOLD },
  pastel: {
    bg: ['#FCE7F3', '#E9D5FF', '#CFFAFE'],
    bubble: ['#A78BFA', '#8B5CF6'],
    s: W,
    dot: GOLD,
  },
  // Premium designs
  gold: {
    bg: ['#141414', '#000000'],
    bubble: ['#FDE9A8', '#D4AF37', '#9C7A2B'],
    s: '#141414',
    dot: '#F5D77A',
    ring: '#000000',
    finish: 'gloss',
  },
  'emerald-gold': {
    bg: [G, '#06392A'],
    bubble: ['#FDE9A8', GOLD, '#B7862A'],
    s: '#06392A',
    dot: W,
    ring: GOLD,
    finish: 'gloss',
  },
  silver: {
    bg: ['#F3F4F6', '#9CA3AF', '#D1D5DB'],
    bubble: [W, '#E5E7EB'],
    s: '#4B5563',
    dot: GOLD,
    finish: 'metal',
  },
  'rose-gold': {
    bg: ['#F7D9D3', '#E8B4A6', '#B76E5D'],
    bubble: [W],
    s: '#B76E5D',
    dot: '#7C2D12',
    finish: 'metal',
  },
  depth: { bg: [GB, '#0A4F3A'], bubble: [W, '#DDEFE6'], s: G, dot: GOLD, finish: 'depth' },
  neon: {
    bg: ['#06231A', '#020B08'],
    bubble: ['#34F5B0'],
    s: '#34F5B0',
    dot: GOLD,
    ring: '#020B08',
    finish: 'neon',
    outline: true,
  },
  glass: { bg: ['#34D399', '#06B6D4', '#8B5CF6'], bubble: [W], s: G, dot: GOLD, finish: 'glass' },
  outline: { bg: [W, '#F2F8F5'], bubble: [G], s: G, dot: GOLD, outline: true },
  sticker: { bg: ['#FDE68A', GOLD], bubble: [G], s: W, dot: '#E11D48', finish: 'sticker' },
  corporate: {
    bg: ['#1E2A4A', '#0F1A33'],
    bubble: ['#E5E7EB', '#A3AEC2'],
    s: '#1E2A4A',
    dot: GOLD,
    ring: '#0F1A33',
  },
  carbon: {
    bg: ['#1F2125', '#0E0F11'],
    bubble: [GB, G],
    s: W,
    dot: GOLD,
    ring: '#0E0F11',
    finish: 'carbon',
  },
  // Living colours: animated in the app, the first colours on the home screen
  rainbow: {
    bg: [W, '#F5F5F5'],
    bubble: [GB, G],
    s: W,
    dot: GOLD,
    frames: [
      { bubble: ['#3B82F6', '#6D28D9'], dot: '#F472B6' },
      { bubble: ['#EC4899', '#E11D48'], dot: '#FDE047' },
      { bubble: ['#F59E0B', '#EA580C'], dot: '#22C55E' },
    ],
  },
  heartbeat: {
    bg: [GB, G],
    bubble: [W],
    s: G,
    dot: GOLD,
    frames: [{ bg: ['#34D399', GB], dot: '#FDE047' }],
  },
  'northern-lights': {
    bg: ['#0B1D3A', '#064E3B'],
    bubble: [MINT, '#34D399'],
    s: '#0B1D3A',
    dot: GOLD,
    ring: '#0B1D3A',
    frames: [
      { bg: ['#1E1B4B', '#0E7490'], bubble: ['#A5F3FC', '#22D3EE'] },
      { bg: ['#3B0764', '#0B1D3A'], bubble: ['#F0ABFC', '#C084FC'] },
    ],
  },
  sunrise: {
    bg: ['#1E1B4B', '#7C3AED'],
    bubble: [W],
    s: '#7C3AED',
    dot: GOLD,
    frames: [
      { bg: ['#F472B6', '#FB7185'], s: '#E11D48' },
      { bg: ['#FDE68A', GOLD], s: G, dot: '#E11D48' },
    ],
  },
};

const pad = (stops: string[], n: number) =>
  Array.from(
    { length: n },
    (_, i) =>
      stops[Math.min(stops.length - 1, Math.round((i * (stops.length - 1)) / Math.max(1, n - 1)))]!,
  );

/** The colours of one animation frame (0 is the icon's own colours). */
function frameColours(d: IconDesign, frame: number): IconColours {
  const f = frame > 0 ? d.frames?.[(frame - 1) % d.frames.length] : undefined;
  return {
    bg: f?.bg ?? d.bg,
    bubble: f?.bubble ?? d.bubble,
    s: f?.s ?? d.s,
    dot: f?.dot ?? d.dot,
    ring: f?.ring ?? d.ring,
  };
}

/** Number of colour frames an icon has (1 = still). */
export function appIconFrameCount(id: string): number {
  const d = APP_ICON_DESIGNS[id];
  return d?.frames ? d.frames.length + 1 : 1;
}

const ANIM_SECONDS = 2.4;

/** SMIL attribute animation through every frame and back to the first. */
function anim(attr: string, values: string[]): string {
  if (values.every((v) => v === values[0])) return '';
  return `<animate attributeName="${attr}" values="${[...values, values[0]].join(';')}" dur="${ANIM_SECONDS * values.length}s" repeatCount="indefinite"/>`;
}

function gradient(idName: string, frames: string[][], dir: string, animate: boolean): string {
  const n = Math.max(...frames.map((f) => f.length));
  const padded = frames.map((f) => pad(f, n));
  const stops = Array.from({ length: n }, (_, i) => {
    const off = Math.round((i / Math.max(1, n - 1)) * 100) / 100;
    const vals = padded.map((f) => f[i]!);
    return `<stop offset="${off}" stop-color="${vals[0]}">${animate ? anim('stop-color', vals) : ''}</stop>`;
  }).join('');
  return `<linearGradient id="${idName}" ${dir}>${stops}</linearGradient>`;
}

/**
 * The icon as SVG. `size` is the pixel size; the tile is laid out on a 64-unit grid with the
 * mark (120-unit grid) centred on it. With `rounded: false` the tile fills the square (for
 * platforms that mask icons themselves); with `safe` the mark is shrunk into the adaptive-icon
 * safe zone (Android foregrounds). `frame` picks a colour frame of a Living colours icon;
 * `animate` cycles through them (web).
 */
export function appIconSvg(
  id: string,
  opts: {
    size?: number;
    rounded?: boolean;
    safe?: boolean;
    transparent?: boolean;
    frame?: number;
    animate?: boolean;
  } = {},
): string {
  const d = APP_ICON_DESIGNS[id] ?? APP_ICON_DESIGNS.original!;
  const size = opts.size ?? 1024;
  const rx = opts.rounded === false ? 0 : 14;
  const p = `i${id.replace(/[^a-z0-9]/gi, '')}${opts.frame ? `f${opts.frame}` : ''}`;
  const animate = !!opts.animate && !!d.frames?.length;
  const all = animate
    ? Array.from({ length: appIconFrameCount(id) }, (_, i) => frameColours(d, i))
    : [frameColours(d, opts.frame ?? 0)];
  const c = all[0]!;
  const m = LOGO_GEOMETRY;
  const defs: string[] = [
    gradient(
      `${p}bg`,
      all.map((f) => f.bg),
      'x1="0" y1="0" x2="1" y2="1"',
      animate,
    ),
    gradient(
      `${p}bu`,
      all.map((f) => f.bubble),
      'x1="0" y1="0" x2="0" y2="1"',
      animate,
    ),
  ];
  const tile = opts.transparent
    ? ''
    : `<rect width="64" height="64" rx="${rx}" fill="url(#${p}bg)"/>`;
  let under = '';
  let over = '';
  if (d.finish === 'gloss')
    over += `<path d="M0 ${rx} a${rx} ${rx} 0 0 1 ${rx} -${rx} h${64 - 2 * rx} a${rx} ${rx} 0 0 1 ${rx} ${rx} v10 C46 28 18 20 0 30 Z" fill="#FFFFFF" opacity="0.1"/>`;
  if (d.finish === 'metal') {
    defs.push(
      `<linearGradient id="${p}sh" x1="0" y1="0" x2="1" y2="0.6"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0"/><stop offset="0.45" stop-color="#FFFFFF" stop-opacity="0.55"/><stop offset="0.55" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>`,
    );
    over += `<rect width="64" height="64" rx="${rx}" fill="url(#${p}sh)"/>`;
  }
  if (d.finish === 'carbon') {
    defs.push(
      `<pattern id="${p}cb" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="2" height="2" fill="#FFFFFF" opacity="0.05"/><rect x="2" y="2" width="2" height="2" fill="#FFFFFF" opacity="0.05"/></pattern>`,
    );
    under += `<rect width="64" height="64" rx="${rx}" fill="url(#${p}cb)"/>`;
  }
  if (d.finish === 'glass') {
    under += `<rect x="8" y="8" width="48" height="48" rx="13" fill="#FFFFFF" opacity="0.22" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="0.8"/>`;
    over += `<path d="M9 21 a12 12 0 0 1 12 -12 h22 C36 14 20 14 9 27 Z" fill="#FFFFFF" opacity="0.25"/>`;
  }
  if (d.finish === 'depth') {
    defs.push(
      `<filter id="${p}sd" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#04140E" flood-opacity="0.45"/></filter>`,
    );
    over += `<rect x="0.6" y="0.6" width="62.8" height="62.8" rx="${Math.max(0, rx - 0.6)}" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1.2"/>`;
  }
  if (d.finish === 'sticker')
    defs.push(
      `<filter id="${p}st" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="4" stdDeviation="3" flood-color="#000000" flood-opacity="0.3"/></filter>`,
    );
  if (d.finish === 'neon')
    defs.push(
      `<filter id="${p}gl" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    );
  const filter =
    d.finish === 'depth'
      ? ` filter="url(#${p}sd)"`
      : d.finish === 'neon'
        ? ` filter="url(#${p}gl)"`
        : d.finish === 'sticker'
          ? ` filter="url(#${p}st)"`
          : '';
  const sAnim = animate
    ? anim(
        'stroke',
        all.map((f) => f.s),
      )
    : '';
  const dotAnim = animate
    ? anim(
        'fill',
        all.map((f) => f.dot),
      )
    : '';
  const bubble = d.outline
    ? `<path d="${m.bubble}" fill="none" stroke="url(#${p}bu)" stroke-width="7" stroke-linejoin="round"/>`
    : d.finish === 'sticker'
      ? `<path d="${m.bubble}" fill="url(#${p}bu)" stroke="#FFFFFF" stroke-width="9" stroke-linejoin="round" paint-order="stroke"/>`
      : `<path d="${m.bubble}" fill="url(#${p}bu)"/>`;
  const s = `<path d="${m.s}" fill="none" stroke="${c.s}" stroke-width="${d.outline ? 9 : m.sWidth}" stroke-linecap="round">${sAnim}</path>`;
  const dot = d.noDot
    ? ''
    : `<circle cx="${m.dot.cx}" cy="${m.dot.cy}" r="${m.dot.r}" fill="${c.dot}" stroke="${c.ring ?? '#FFFFFF'}" stroke-width="${m.dot.ring}">${dotAnim}</circle>`;
  // The mark is ~70% of the tile; Android adaptive icons keep only the middle 66%: shrink to fit.
  const scale = opts.safe ? 0.27 : 0.4;
  const placed = `<g transform="translate(32 32) scale(${scale}) translate(-60 -58)"${filter}>${bubble}${s}${dot}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><defs>${defs.join('')}</defs>${tile}${under}${placed}${over}</svg>`;
}

/** The main colour of an icon's tile (Android adaptive background, PWA theme colour). */
export function appIconBackground(id: string): string {
  const d = APP_ICON_DESIGNS[id] ?? APP_ICON_DESIGNS.original!;
  return d.bg[Math.floor((d.bg.length - 1) / 2)]!;
}
