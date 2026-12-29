/**
 * The official SampConnect logo, "Together" (Kunal, 2026-12-29; it replaced the green bubble
 * with an S, which looked too much like Skype): two people linking arms, one green, one gold to
 * orange. Every logo in the product (web, phone, desktop, app icons, favicons, splash, emails)
 * is drawn from these shapes, so there is one source of truth. Geometry is on a 120 x 120 grid.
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
  /** The person on the left: arms as one stroke, and the head. Drawn last, whole, on top. */
  left: { body: 'M17 57 V59 A29 29 0 0 0 75 59 V57', head: { cx: 41, cy: 31, r: 13 } },
  /** The person on the right, drawn first: one arm passes behind the left person's. */
  right: { body: 'M45 57 V59 A29 29 0 0 0 103 59 V57', head: { cx: 79, cy: 31, r: 13 } },
  width: 13,
  /** Length of an arms stroke, for dash animations where pathLength isn't available. */
  length: 95.1,
  /** Where the arms meet. */
  hands: { cx: 60, cy: 84 },
  /** The middle of the drawing (the head side is lighter), for centring it on tiles. */
  middle: { cx: 60, cy: 56 },
  /** The gradient line of each person (userSpaceOnUse). */
  leftGradient: { x1: 24, y1: 16, x2: 62, y2: 96 },
  rightGradient: { x1: 52, y1: 16, x2: 98, y2: 92 },
} as const;

/** Colours of one logo variant: tile (background) and the two people. */
export interface LogoVariant {
  id: string;
  name: string;
  /** Tile background: one colour, or two for a diagonal gradient. */
  tile: [string, string];
  /** The person on the left, head to foot. */
  left: [string, string];
  /** The person on the right, head to foot. */
  right: [string, string];
}

/**
 * Logo colourways for app icon themes and in-app logo styles. "classic" is the official one
 * (white tile, a green and an orange person); the others keep the same shapes in different colours.
 */
export const LOGO_VARIANTS: LogoVariant[] = [
  {
    id: 'classic',
    name: 'Classic',
    tile: ['#FFFFFF', '#FFFFFF'],
    left: ['#2BDCA6', '#0A8060'],
    right: ['#FFCB52', '#FF8A2E'],
  },
  {
    id: 'emerald',
    name: 'Emerald',
    tile: [BRAND.greenBright, BRAND.green],
    left: ['#FFFFFF', '#E3F8EE'],
    right: ['#FFD873', BRAND.gold],
  },
  {
    id: 'midnight',
    name: 'Midnight',
    tile: ['#0D3B2C', '#04140E'],
    left: ['#45E8B2', '#12A878'],
    right: ['#FFCB52', '#FF7A45'],
  },
  {
    id: 'mint',
    name: 'Mint',
    tile: ['#E9FBF2', BRAND.mint],
    left: [BRAND.greenBright, '#0A5A42'],
    right: ['#FFA63D', '#E2551B'],
  },
  {
    id: 'gold',
    name: 'Gold',
    tile: ['#FFD27A', BRAND.gold],
    left: [BRAND.green, BRAND.deep],
    right: ['#FFFFFF', '#FFF6E0'],
  },
  {
    id: 'aurora',
    name: 'Aurora',
    tile: [BRAND.greenBright, '#2563EB'],
    left: ['#FFFFFF', '#E0F2FE'],
    right: ['#FFD873', BRAND.gold],
  },
  {
    id: 'sunset',
    name: 'Sunset',
    tile: ['#EA580C', '#DB2777'],
    left: ['#FFFFFF', '#FFF1E6'],
    right: ['#FFE680', '#FFD23F'],
  },
  {
    id: 'royal',
    name: 'Royal',
    tile: ['#4F46E5', '#7C3AED'],
    left: ['#FFFFFF', '#EDE9FE'],
    right: ['#FFD873', BRAND.gold],
  },
  {
    id: 'ocean',
    name: 'Ocean',
    tile: ['#0891B2', '#1D4ED8'],
    left: ['#FFFFFF', '#E0F2FE'],
    right: ['#FFD873', BRAND.gold],
  },
  {
    id: 'rose',
    name: 'Rose',
    tile: ['#F43F5E', '#BE123C'],
    left: ['#FFFFFF', '#FFE4E6'],
    right: ['#FFE680', '#FFD23F'],
  },
  {
    id: 'graphite',
    name: 'Graphite',
    tile: ['#3F3F46', '#18181B'],
    left: ['#FAFAFA', '#E4E4E7'],
    right: ['#FFD873', BRAND.gold],
  },
  {
    id: 'mono',
    name: 'Mono',
    tile: ['#FFFFFF', '#F4F4F5'],
    left: ['#18181B', '#18181B'],
    right: ['#A1A1AA', '#71717A'],
  },
];

export function logoVariant(id: string | null | undefined): LogoVariant {
  return LOGO_VARIANTS.find((v) => v.id === id) ?? LOGO_VARIANTS[0]!;
}

/**
 * The two people as SVG markup, for icons and other pictures made of strings. `left` and
 * `right` are paints (a colour or a url(#gradient)); `grow` makes strokes and heads thicker
 * (stickers).
 * `gap` keeps the two apart where the arms cross, for drawings in one colour.
 */
export function logoPeople(
  left: string,
  right: string,
  { grow = 0, width = LOGO_GEOMETRY.width as number, classes = false, gap = false } = {},
): string {
  const one = (side: 'left' | 'right', paint: string) => {
    const f = LOGO_GEOMETRY[side];
    return `<g${classes ? ` class="${side}"` : ''}><path${classes ? ' class="arms"' : ''} d="${f.body}" fill="none" stroke="${paint}" stroke-width="${width + grow}" stroke-linecap="round"/>${classes ? '<g class="ball">' : ''}<circle${classes ? ' class="head"' : ''} cx="${f.head.cx}" cy="${f.head.cy}" r="${f.head.r + grow / 2}" fill="${paint}"/>${classes ? '</g>' : ''}</g>`;
  };
  if (gap) {
    // The right arm passes behind the left one with a little space around it.
    const cut = `<mask id="weave" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120"><rect width="120" height="120" fill="#fff"/><path d="${LOGO_GEOMETRY.left.body}" fill="none" stroke="#000" stroke-width="${width + 5}" stroke-linecap="round"/></mask>`;
    return `${cut}<g mask="url(#weave)">${one('right', right)}</g>${one('left', left)}`;
  }
  return one('right', right) + one('left', left);
}

/** The transform that puts the mark on a 120 x 120 tile. */
export const LOGO_ON_TILE = 'translate(12 15.2) scale(0.8)';

/** The attributes of a person's gradient line. */
export function logoGradientLine(side: 'left' | 'right'): string {
  const g = side === 'left' ? LOGO_GEOMETRY.leftGradient : LOGO_GEOMETRY.rightGradient;
  return `gradientUnits="userSpaceOnUse" x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"`;
}

/**
 * A standalone SVG string of the logo, e.g. for app icons, favicons and e-mails.
 * `tile` false draws the people alone on a transparent background. `animated` adds the motion
 * (two balls bounce in, arms grow from them and link, then they nod to each other) for <img> use.
 */
export function logoSvg(
  variantId = 'classic',
  { size = 512, tile = true, radius = 0.3, animated = false } = {},
) {
  const v = logoVariant(variantId);
  const people = logoPeople(`url(#l-${v.id})`, `url(#r-${v.id})`, { classes: animated });
  const placed = tile ? `<g transform="${LOGO_ON_TILE}">${people}</g>` : people;
  const L = LOGO_GEOMETRY.length;
  const motion = `<style>
.arms{stroke-dasharray:${L} 300;animation:reach .6s .6s cubic-bezier(.5,0,.2,1) both}
.right>.arms{animation-name:reach-back}
.ball{animation:ball .95s .1s linear both}
.right>.ball{animation-delay:.24s}
.head{animation:nod 2.6s 1.9s ease-in-out infinite}
.right .head{animation-delay:2.2s}
@keyframes ball{0%{transform:translateY(-70px);opacity:0;animation-timing-function:ease-in}20%{opacity:1}42%{transform:none;animation-timing-function:ease-out}62%{transform:translateY(-22px);animation-timing-function:ease-in}80%{transform:none;animation-timing-function:ease-out}90%{transform:translateY(-6px);animation-timing-function:ease-in}}
@keyframes reach{0%{stroke-dashoffset:${L};stroke-opacity:0}4%{stroke-opacity:1}}
@keyframes reach-back{0%{stroke-dashoffset:-${L};stroke-opacity:0}4%{stroke-opacity:1}}
@keyframes nod{0%,60%,100%{transform:none}30%{transform:translateY(-7px)}}
@media (prefers-reduced-motion:reduce){.arms,.ball,.head{animation:none!important}}
</style>
`;
  const stops = (c: [string, string]) =>
    `<stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}">
${animated ? motion : ''}<defs>
<linearGradient id="t-${v.id}" x1="0" y1="0" x2="1" y2="1">${stops(v.tile)}
<linearGradient id="l-${v.id}" ${logoGradientLine('left')}>${stops(v.left)}
<linearGradient id="r-${v.id}" ${logoGradientLine('right')}>${stops(v.right)}
</defs>
${tile ? `<rect width="120" height="120" rx="${120 * radius}" fill="url(#t-${v.id})"/>\n` : ''}${placed}
</svg>`;
}
