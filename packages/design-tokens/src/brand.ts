/**
 * The official SampConnect logo, "The Connect C" (Kunal, 2026-12-29; it replaced the green
 * bubble with an S, which looked too much like Skype): an open C, the C of Connect, and a
 * gold spark that clicks into its gap and completes the circle. Every logo in the product
 * (web, phone, desktop, app icons, favicons, splash, emails) is drawn from these shapes, so
 * there is one source of truth. Geometry is on a 120 x 120 grid.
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
  /** The C, one stroke from its top end round to its bottom end (so it can draw itself). */
  c: 'M85.5 35.24 A37 37 0 1 0 85.5 84.76',
  cWidth: 20,
  /** Length of that stroke, for dash animations where pathLength isn't available. */
  cLength: 178.3,
  /** Middle of the C: the spark travels round this point. */
  center: { cx: 58, cy: 60 },
  /** The spark at rest, in the gap of the C. */
  dot: { cx: 98.5, cy: 60, r: 11.5 },
} as const;

/** Colours of one logo variant: tile (background), the C and the spark. */
export interface LogoVariant {
  id: string;
  name: string;
  /** Tile background: one colour, or two for a diagonal gradient. */
  tile: [string, string];
  mark: [string, string];
  dot: string;
}

/**
 * Logo colourways for app icon themes and in-app logo styles. "classic" is the official one
 * (white tile, green C, gold spark); the others keep the same shapes in different colours.
 */
export const LOGO_VARIANTS: LogoVariant[] = [
  {
    id: 'classic',
    name: 'Classic',
    tile: ['#FFFFFF', '#FFFFFF'],
    mark: ['#27D19A', '#0A6B50'],
    dot: '#FFB52E',
  },
  {
    id: 'emerald',
    name: 'Emerald',
    tile: [BRAND.greenBright, BRAND.green],
    mark: ['#FFFFFF', '#E3F8EE'],
    dot: BRAND.gold,
  },
  {
    id: 'midnight',
    name: 'Midnight',
    tile: ['#0D3B2C', '#04140E'],
    mark: ['#45E8B2', '#12A878'],
    dot: '#FFB52E',
  },
  {
    id: 'mint',
    name: 'Mint',
    tile: ['#E9FBF2', BRAND.mint],
    mark: [BRAND.greenBright, '#0A5A42'],
    dot: '#E07A00',
  },
  {
    id: 'gold',
    name: 'Gold',
    tile: ['#FFD27A', BRAND.gold],
    mark: [BRAND.green, BRAND.deep],
    dot: '#FFFFFF',
  },
  {
    id: 'aurora',
    name: 'Aurora',
    tile: [BRAND.greenBright, '#2563EB'],
    mark: ['#FFFFFF', '#E0F2FE'],
    dot: BRAND.gold,
  },
  {
    id: 'sunset',
    name: 'Sunset',
    tile: ['#EA580C', '#DB2777'],
    mark: ['#FFFFFF', '#FFF1E6'],
    dot: '#FFE066',
  },
  {
    id: 'royal',
    name: 'Royal',
    tile: ['#4F46E5', '#7C3AED'],
    mark: ['#FFFFFF', '#EDE9FE'],
    dot: BRAND.gold,
  },
  {
    id: 'ocean',
    name: 'Ocean',
    tile: ['#0891B2', '#1D4ED8'],
    mark: ['#FFFFFF', '#E0F2FE'],
    dot: BRAND.gold,
  },
  {
    id: 'rose',
    name: 'Rose',
    tile: ['#F43F5E', '#BE123C'],
    mark: ['#FFFFFF', '#FFE4E6'],
    dot: '#FFE066',
  },
  {
    id: 'graphite',
    name: 'Graphite',
    tile: ['#3F3F46', '#18181B'],
    mark: ['#FAFAFA', '#E4E4E7'],
    dot: BRAND.gold,
  },
  {
    id: 'mono',
    name: 'Mono',
    tile: ['#FFFFFF', '#F4F4F5'],
    mark: ['#18181B', '#18181B'],
    dot: '#71717A',
  },
];

export function logoVariant(id: string | null | undefined): LogoVariant {
  return LOGO_VARIANTS.find((v) => v.id === id) ?? LOGO_VARIANTS[0]!;
}

/**
 * A standalone SVG string of the logo, e.g. for app icons, favicons and e-mails.
 * `tile` false draws the C and its spark alone on a transparent background. `animated` adds
 * the motion (the spark draws the C, clicks in, then goes round now and then) for <img> use.
 */
export function logoSvg(
  variantId = 'classic',
  { size = 512, tile = true, radius = 0.3, animated = false } = {},
) {
  const v = logoVariant(variantId);
  const g = LOGO_GEOMETRY;
  const inner = (scale: number) => {
    const off = Math.round((120 - 120 * scale) * 50) / 100;
    return `<g transform="translate(${off} ${off}) scale(${scale})">
<path class="c" d="${g.c}" pathLength="100" fill="none" stroke="url(#m-${v.id})" stroke-width="${g.cWidth}" stroke-linecap="round"/>
${animated ? `<circle class="r" cx="${g.dot.cx}" cy="${g.dot.cy}" r="${g.dot.r}" fill="none" stroke="${v.dot}" stroke-width="3" opacity="0"/>\n` : ''}<circle class="d" cx="${g.dot.cx}" cy="${g.dot.cy}" r="${g.dot.r}" fill="${v.dot}"/>
</g>`;
  };
  const motion = `<style>
.c{stroke-dasharray:100 200;animation:draw .85s .15s cubic-bezier(.5,0,.3,1) both}
.d{transform-box:view-box;transform-origin:${g.center.cx}px ${g.center.cy}px;animation:fly 1s .1s cubic-bezier(.5,0,.25,1) both,round 4.5s 2.4s cubic-bezier(.6,0,.3,1) infinite}
.r{transform-box:view-box;transform-origin:${g.dot.cx}px ${g.dot.cy}px;animation:ring 4.5s 1.05s ease-out infinite}
@keyframes draw{from{stroke-dashoffset:100;opacity:0}8%{opacity:1}to{stroke-dashoffset:0}}
@keyframes fly{from{transform:rotate(-20deg);opacity:0}10%{opacity:1}to{transform:rotate(-360deg)}}
@keyframes round{0%{transform:rotate(0)}30%,100%{transform:rotate(-360deg)}}
@keyframes ring{0%{transform:scale(1);opacity:.9}20%,100%{transform:scale(2.8);opacity:0}}
@media (prefers-reduced-motion:reduce){.c,.d,.r{animation:none}}
</style>
`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}">
${animated ? motion : ''}<defs>
<linearGradient id="t-${v.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${v.tile[0]}"/><stop offset="1" stop-color="${v.tile[1]}"/></linearGradient>
<linearGradient id="m-${v.id}" x1="0.2" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${v.mark[0]}"/><stop offset="1" stop-color="${v.mark[1]}"/></linearGradient>
</defs>
${tile ? `<rect width="120" height="120" rx="${120 * radius}" fill="url(#t-${v.id})"/>\n${inner(0.74)}` : inner(1)}
</svg>`;
}
