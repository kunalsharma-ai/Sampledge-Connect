/**
 * The official SampConnect logo (from Kunal's website page, marketing/showcase): a green
 * speech bubble with a white "S" and a gold dot. Every logo in the product (web, phone,
 * app icons, favicons, splash) is drawn from these shapes, so there is one source of truth.
 * Geometry is on a 120 x 120 grid.
 */
export const BRAND = {
  green: '#0F6B4F',
  greenBright: '#12825C',
  gold: '#F5B83D',
  mint: '#8FE0B6',
  deep: '#06281D',
} as const;

export const LOGO_GEOMETRY = {
  viewBox: '0 0 120 120',
  /** Speech bubble with its tail at the bottom left. */
  bubble:
    'M60 12 C 90 12, 108 30, 108 54 C 108 78, 90 94, 62 94 C 56 94, 50 93, 45 91 L 22 104 L 29 85 C 18 77, 12 66, 12 54 C 12 30, 30 12, 60 12 Z',
  /** The "S", drawn as one stroke (so it can be animated as a line drawing). */
  s: 'M73 38 C 69 31, 49 30, 47 40 C 45 50, 75 49, 73 61 C 71 72, 51 72, 46 65',
  sWidth: 11,
  dot: { cx: 92, cy: 24, r: 10, ring: 3 },
} as const;

/** Colours of one logo variant: tile (background), bubble, S, dot and the ring around the dot. */
export interface LogoVariant {
  id: string;
  name: string;
  /** Tile background: one colour, or two for a diagonal gradient. */
  tile: [string, string];
  bubble: [string, string];
  s: string;
  dot: string;
  dotRing: string;
}

/**
 * Logo colourways for app icon themes and in-app logo styles. "classic" is the official one
 * (white tile, green bubble); the others keep the same shapes in different colours.
 */
export const LOGO_VARIANTS: LogoVariant[] = [
  {
    id: 'classic',
    name: 'Classic',
    tile: ['#FFFFFF', '#FFFFFF'],
    bubble: [BRAND.green, BRAND.green],
    s: '#FFFFFF',
    dot: BRAND.gold,
    dotRing: '#FFFFFF',
  },
  {
    id: 'emerald',
    name: 'Emerald',
    tile: [BRAND.greenBright, BRAND.green],
    bubble: ['#FFFFFF', '#FFFFFF'],
    s: BRAND.green,
    dot: BRAND.gold,
    dotRing: BRAND.green,
  },
  {
    id: 'midnight',
    name: 'Midnight',
    tile: ['#0B1F17', '#020A07'],
    bubble: [BRAND.greenBright, BRAND.green],
    s: '#FFFFFF',
    dot: BRAND.gold,
    dotRing: '#0B1F17',
  },
  {
    id: 'mint',
    name: 'Mint',
    tile: ['#E9FBF2', BRAND.mint],
    bubble: [BRAND.green, BRAND.green],
    s: '#FFFFFF',
    dot: BRAND.gold,
    dotRing: '#E9FBF2',
  },
  {
    id: 'gold',
    name: 'Gold',
    tile: ['#FFD27A', BRAND.gold],
    bubble: [BRAND.green, BRAND.deep],
    s: '#FFFFFF',
    dot: '#FFFFFF',
    dotRing: BRAND.green,
  },
  {
    id: 'aurora',
    name: 'Aurora',
    tile: ['#12825C', '#2563EB'],
    bubble: ['#FFFFFF', '#E0F2FE'],
    s: BRAND.green,
    dot: BRAND.gold,
    dotRing: '#FFFFFF',
  },
  {
    id: 'sunset',
    name: 'Sunset',
    tile: ['#F97316', '#DB2777'],
    bubble: ['#FFFFFF', '#FFF1E6'],
    s: '#C2410C',
    dot: BRAND.gold,
    dotRing: '#FFFFFF',
  },
  {
    id: 'royal',
    name: 'Royal',
    tile: ['#4F46E5', '#7C3AED'],
    bubble: ['#FFFFFF', '#EDE9FE'],
    s: '#4F46E5',
    dot: BRAND.gold,
    dotRing: '#FFFFFF',
  },
  {
    id: 'ocean',
    name: 'Ocean',
    tile: ['#0891B2', '#1D4ED8'],
    bubble: ['#FFFFFF', '#E0F2FE'],
    s: '#0E7490',
    dot: BRAND.gold,
    dotRing: '#FFFFFF',
  },
  {
    id: 'rose',
    name: 'Rose',
    tile: ['#FB7185', '#E11D48'],
    bubble: ['#FFFFFF', '#FFE4E6'],
    s: '#BE123C',
    dot: BRAND.gold,
    dotRing: '#FFFFFF',
  },
  {
    id: 'graphite',
    name: 'Graphite',
    tile: ['#3F3F46', '#18181B'],
    bubble: ['#FAFAFA', '#E4E4E7'],
    s: '#18181B',
    dot: BRAND.gold,
    dotRing: '#3F3F46',
  },
  {
    id: 'mono',
    name: 'Mono',
    tile: ['#FFFFFF', '#F4F4F5'],
    bubble: ['#18181B', '#18181B'],
    s: '#FFFFFF',
    dot: '#18181B',
    dotRing: '#FFFFFF',
  },
];

export function logoVariant(id: string | null | undefined): LogoVariant {
  return LOGO_VARIANTS.find((v) => v.id === id) ?? LOGO_VARIANTS[0]!;
}

/**
 * A standalone SVG string of the logo, e.g. for app icons, favicons and e-mails.
 * `tile` false draws the bubble alone on a transparent background.
 */
export function logoSvg(variantId = 'classic', { size = 512, tile = true, radius = 0.3 } = {}) {
  const v = logoVariant(variantId);
  const g = LOGO_GEOMETRY;
  const inner = (scale: number) => {
    const off = (120 - 120 * scale) / 2;
    return `<g transform="translate(${off} ${off}) scale(${scale})">
<path d="${g.bubble}" fill="url(#b-${v.id})"/>
<path d="${g.s}" fill="none" stroke="${v.s}" stroke-width="${g.sWidth}" stroke-linecap="round"/>
<circle cx="${g.dot.cx}" cy="${g.dot.cy}" r="${g.dot.r}" fill="${v.dot}" stroke="${v.dotRing}" stroke-width="${g.dot.ring}"/>
</g>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}">
<defs>
<linearGradient id="t-${v.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${v.tile[0]}"/><stop offset="1" stop-color="${v.tile[1]}"/></linearGradient>
<linearGradient id="b-${v.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${v.bubble[0]}"/><stop offset="1" stop-color="${v.bubble[1]}"/></linearGradient>
</defs>
${tile ? `<rect width="120" height="120" rx="${120 * radius}" fill="url(#t-${v.id})"/>\n${inner(0.74)}` : inner(1)}
</svg>`;
}
