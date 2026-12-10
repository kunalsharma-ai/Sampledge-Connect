/**
 * SampConnect app icon variations, all drawn from the official logo: the white "S" mark and the
 * amber dot on a rounded square (marketing/sampconnect-logo.svg). Only colours and finishes
 * change, so every variation stays recognisably SampConnect.
 *
 * `appIconSvg(id)` returns a 1024×1024 SVG. `rounded: false` gives a full-bleed square for
 * iOS (the system rounds it) and Android adaptive icon foregrounds.
 */

/** The official S mark (64-unit logo grid). */
const S_PATH =
  'M20 22a10 10 0 0 1 10-10h14v8H30a2 2 0 0 0 0 4h4a10 10 0 0 1 0 20H20v-8h14a2 2 0 0 0 0-4h-4a10 10 0 0 1-10-10z';

interface IconDesign {
  /** Tile fill: one colour or gradient stops (top-left to bottom-right). */
  bg: string[];
  /** Mark fill: one colour or gradient stops (top to bottom). */
  mark: string[];
  dot: string;
  /** Optional finish drawn over the tile. */
  finish?: 'gloss' | 'depth' | 'neon' | 'glass' | 'carbon' | 'metal';
  /** Hide the dot (minimalist). */
  noDot?: boolean;
  /** Outline only (neon). */
  outline?: boolean;
}

export const APP_ICON_DESIGNS: Record<string, IconDesign> = {
  original: { bg: ['#3B82F6', '#7C3AED'], mark: ['#FFFFFF'], dot: '#F59E0B' },
  dark: {
    bg: ['#0B1220', '#1E293B'],
    mark: ['#93B4FF', '#A78BFA'],
    dot: '#F59E0B',
    finish: 'gloss',
  },
  light: { bg: ['#FFFFFF', '#EEF2FF'], mark: ['#3B82F6', '#7C3AED'], dot: '#F59E0B' },
  black: { bg: ['#000000', '#111111'], mark: ['#FFFFFF'], dot: '#F59E0B' },
  minimal: { bg: ['#4F6BF5'], mark: ['#FFFFFF'], dot: '#FFFFFF', noDot: true },
  blue: { bg: ['#2563EB', '#1D4ED8'], mark: ['#FFFFFF'], dot: '#FBBF24' },
  purple: { bg: ['#8B5CF6', '#6D28D9'], mark: ['#FFFFFF'], dot: '#FBBF24' },
  green: { bg: ['#10B981', '#047857'], mark: ['#FFFFFF'], dot: '#FDE047' },
  teal: { bg: ['#14B8A6', '#0F766E'], mark: ['#FFFFFF'], dot: '#FBBF24' },
  red: { bg: ['#EF4444', '#B91C1C'], mark: ['#FFFFFF'], dot: '#FDE047' },
  pink: { bg: ['#EC4899', '#BE185D'], mark: ['#FFFFFF'], dot: '#FDE047' },
  orange: { bg: ['#FB923C', '#EA580C'], mark: ['#FFFFFF'], dot: '#1E3A8A' },
  sunset: { bg: ['#F472B6', '#FB7185', '#F59E0B'], mark: ['#FFFFFF'], dot: '#7C3AED' },
  ocean: { bg: ['#22D3EE', '#2563EB', '#1E3A8A'], mark: ['#FFFFFF'], dot: '#FBBF24' },
  aurora: { bg: ['#34D399', '#06B6D4', '#8B5CF6'], mark: ['#FFFFFF'], dot: '#FDE047' },
  pastel: { bg: ['#E9D5FF', '#CFFAFE'], mark: ['#6D5BD0'], dot: '#F59E0B' },
  gold: {
    bg: ['#141414', '#000000'],
    mark: ['#FDE9A8', '#D4AF37', '#9C7A2B'],
    dot: '#F5D77A',
    finish: 'gloss',
  },
  silver: {
    bg: ['#F3F4F6', '#9CA3AF', '#D1D5DB'],
    mark: ['#FFFFFF', '#E5E7EB'],
    dot: '#F59E0B',
    finish: 'metal',
  },
  'rose-gold': {
    bg: ['#F7D9D3', '#E8B4A6', '#B76E5D'],
    mark: ['#FFFFFF'],
    dot: '#7C2D12',
    finish: 'metal',
  },
  depth: {
    bg: ['#4F8BFF', '#6D3FE0'],
    mark: ['#FFFFFF', '#E2E8F0'],
    dot: '#F59E0B',
    finish: 'depth',
  },
  neon: {
    bg: ['#0A0420', '#140A35'],
    mark: ['#22D3EE'],
    dot: '#F472B6',
    finish: 'neon',
    outline: true,
  },
  glass: {
    bg: ['#60A5FA', '#A78BFA', '#F472B6'],
    mark: ['#FFFFFF'],
    dot: '#FDE047',
    finish: 'glass',
  },
  corporate: { bg: ['#1E2A4A', '#0F1A33'], mark: ['#E5E7EB', '#A3AEC2'], dot: '#94A3B8' },
  carbon: { bg: ['#1F2125', '#0E0F11'], mark: ['#FFFFFF'], dot: '#F59E0B', finish: 'carbon' },
};

const stopsXml = (stops: string[]) =>
  stops
    .map(
      (c, i) =>
        `<stop offset="${Math.round((i / Math.max(1, stops.length - 1)) * 100) / 100}" stop-color="${c}"/>`,
    )
    .join('');

/**
 * The icon as SVG. `size` is the pixel size; the art is laid out on the 64-unit logo grid.
 * With `rounded: false` the tile fills the square (for platforms that mask icons themselves);
 * with `safe` the mark is shrunk into the adaptive-icon safe zone (Android foregrounds).
 */
export function appIconSvg(
  id: string,
  opts: { size?: number; rounded?: boolean; safe?: boolean; transparent?: boolean } = {},
): string {
  const d = APP_ICON_DESIGNS[id] ?? APP_ICON_DESIGNS.original!;
  const size = opts.size ?? 1024;
  const rx = opts.rounded === false ? 0 : 14;
  const p = `i${id.replace(/[^a-z0-9]/gi, '')}`;
  const defs: string[] = [
    `<linearGradient id="${p}bg" x1="0" y1="0" x2="1" y2="1">${stopsXml(d.bg)}</linearGradient>`,
    `<linearGradient id="${p}mk" x1="0" y1="0" x2="0" y2="1">${stopsXml(d.mark)}</linearGradient>`,
  ];
  const tile = opts.transparent
    ? ''
    : `<rect width="64" height="64" rx="${rx}" fill="url(#${p}bg)"/>`;
  let under = '';
  let over = '';
  if (d.finish === 'gloss')
    over += `<path d="M0 ${rx} a${rx} ${rx} 0 0 1 ${rx} -${rx} h${64 - 2 * rx} a${rx} ${rx} 0 0 1 ${rx} ${rx} v10 C46 28 18 20 0 30 Z" fill="#FFFFFF" opacity="0.08"/>`;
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
    under += `<rect x="9" y="9" width="46" height="46" rx="12" fill="#FFFFFF" opacity="0.22" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="0.8"/>`;
    over += `<path d="M10 20 a10 10 0 0 1 10 -10 h24 C36 14 20 14 10 26 Z" fill="#FFFFFF" opacity="0.25"/>`;
  }
  if (d.finish === 'depth') {
    defs.push(
      `<filter id="${p}sd" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2.2" stdDeviation="1.6" flood-color="#0B1220" flood-opacity="0.45"/></filter>`,
    );
    over += `<rect x="0.6" y="0.6" width="62.8" height="62.8" rx="${Math.max(0, rx - 0.6)}" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1.2"/>`;
  }
  if (d.finish === 'neon')
    defs.push(
      `<filter id="${p}gl" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`,
    );
  const filter =
    d.finish === 'depth'
      ? ` filter="url(#${p}sd)"`
      : d.finish === 'neon'
        ? ` filter="url(#${p}gl)"`
        : '';
  const mark = d.outline
    ? `<path d="${S_PATH}" fill="none" stroke="url(#${p}mk)" stroke-width="2.2" stroke-linejoin="round"${filter}/>`
    : `<path d="${S_PATH}" fill="url(#${p}mk)"${filter}/>`;
  const dot = d.noDot
    ? ''
    : `<circle cx="46" cy="46" r="6" fill="${d.dot}"${d.finish === 'neon' ? filter : ''}/>`;
  // Android adaptive icons keep only the middle 66%: shrink the mark to fit.
  const content = `${mark}${dot}`;
  const placed = opts.safe
    ? `<g transform="translate(32 32) scale(0.62) translate(-32 -31)">${content}</g>`
    : content;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><defs>${defs.join('')}</defs>${tile}${under}${placed}${over}</svg>`;
}

/** The main colour of an icon's tile (Android adaptive background, PWA theme colour). */
export function appIconBackground(id: string): string {
  const d = APP_ICON_DESIGNS[id] ?? APP_ICON_DESIGNS.original!;
  return d.bg[Math.floor((d.bg.length - 1) / 2)]!;
}
