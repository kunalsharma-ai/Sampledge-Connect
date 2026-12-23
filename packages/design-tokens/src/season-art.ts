/**
 * Original drawings for the occasion themes (docs/occasion-themes.md), shared by web and phone.
 * Each shape is a 24×24 picture; a fill of 0, 1 or 2 is one of the season's three colours.
 */
export interface SeasonPath {
  d: string;
  fill?: 0 | 1 | 2 | string;
  stroke?: 0 | 1 | 2 | string;
  width?: number;
  opacity?: number;
}
export type SeasonShape =
  | 'flake'
  | 'heart'
  | 'petal'
  | 'leaf'
  | 'kite'
  | 'bat'
  | 'sky-lantern'
  | 'paper'
  | 'puff'
  | 'star'
  | 'spark'
  | 'bulb'
  | 'diya'
  | 'lantern'
  | 'flag'
  | 'pumpkin'
  | 'marigold';

const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;

export const SEASON_SHAPES: Record<SeasonShape, SeasonPath[]> = {
  flake: [
    {
      d: 'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M12 6 9.5 3.8M12 6l2.5-2.2M12 18l-2.5 2.2M12 18l2.5 2.2M6.8 9l-3.2.6M6.8 9 5.8 5.9M17.2 15l3.2-.6M17.2 15l1 3.1M6.8 15l-3.2-.6M6.8 15l-1 3.1M17.2 9l3.2.6M17.2 9l1-3.1',
      stroke: 2,
      width: 1.5,
    },
  ],
  heart: [
    {
      d: 'M12 21C4 15 2 11 2 7.6A5.1 5.1 0 0 1 12 6a5.1 5.1 0 0 1 10 1.6C22 11 20 15 12 21Z',
      fill: 0,
    },
    { d: 'M6.5 6.2c-1.4.3-2 1.4-2 2.6', stroke: '#ffffff', width: 1.4, opacity: 0.7 },
  ],
  petal: [
    { d: 'M12 2c6 4 8 9 5 14-2 4-8 6-10 6-1-6-2-14 5-20Z', fill: 0 },
    { d: 'M12 4c-2 6-3 11-4.5 17', stroke: 1, width: 0.8, opacity: 0.6 },
  ],
  leaf: [
    { d: 'M4 20C2 9 9 3 21 3c0 12-6 19-17 17Z', fill: 0 },
    { d: 'M4 20C9 14 13 10 18 6', stroke: 1, width: 1 },
  ],
  kite: [
    { d: 'M12 1 20 9 12 18 4 9Z', fill: 0 },
    { d: 'M12 1v17L4 9Z', fill: 1 },
    { d: 'M12 18c2 1.5-2 2.5 0 5', stroke: 2, width: 1.2 },
  ],
  bat: [
    {
      d: 'M12 9l1.2-2 .8 2c3-3 6-3.5 9-2-2 1-2.5 3-2.5 5-2-1-3.5-.5-4.5 1.5-1-1-2-.5-4 3.5-2-4-3-4.5-4-3.5-1-2-2.5-2.5-4.5-1.5 0-2-.5-4-2.5-5 3-1.5 6-1 9 2l.8-2Z',
      fill: 1,
    },
  ],
  'sky-lantern': [
    { d: 'M6 4h12l1 13c-2 2-12 2-14 0Z', fill: 0 },
    { d: 'M9 6h6l.6 9.5H8.4Z', fill: 1, opacity: 0.8 },
    { d: 'M9.5 18.5h5l-.5 2h-4Z', fill: 2 },
  ],
  paper: [{ d: 'M5 6l13-3 1 11-13 5Z', fill: 0 }],
  puff: [
    { d: circle(12, 12, 11), fill: 0, opacity: 0.25 },
    { d: circle(12, 12, 7), fill: 0, opacity: 0.35 },
  ],
  star: [{ d: 'M12 2l2.8 6.7 7.2.6-5.5 4.7 1.7 7L12 17.2 5.8 21l1.7-7L2 9.3l7.2-.6Z', fill: 2 }],
  spark: [{ d: 'M12 2c.8 6 3 9 10 10-7 1-9.2 4-10 10-.8-6-3-9-10-10 7-1 9.2-4 10-10Z', fill: 2 }],
  bulb: [
    { d: 'M9.5 1h5v5h-5Z', fill: '#94A3B8' },
    { d: 'M12 5c4 0 6 4 6 8s-3 8-6 10c-3-2-6-6-6-10s2-8 6-8Z', fill: 0 },
    { d: 'M9.5 9c-1 1.5-1.2 3-1 5', stroke: '#ffffff', width: 1.3, opacity: 0.75 },
  ],
  diya: [
    { d: 'M12 1c2.5 3 3.5 5 3.5 7a3.5 3.5 0 0 1-7 0c0-2 1-4 3.5-7Z', fill: '#FBBF24' },
    { d: 'M12 5c1 1.3 1.5 2.3 1.5 3.3a1.5 1.5 0 0 1-3 0c0-1 .5-2 1.5-3.3Z', fill: '#FFFBEB' },
    { d: 'M1.5 12c4 1.5 17 1.5 21 0-1 6-5 9-10.5 9S2.5 18 1.5 12Z', fill: 0 },
    { d: 'M5 15.5c4 1.5 10 1.5 14 0', stroke: 2, width: 1.2 },
  ],
  lantern: [
    { d: 'M12 0v3', stroke: 1, width: 1.2 },
    { d: 'M8 3h8l1 2H7Z', fill: 1 },
    { d: 'M6 5h12l2 6-2 7H6l-2-7Z', fill: 0 },
    { d: 'M9.5 7h5l1 4-1 5h-5l-1-5Z', fill: 2, opacity: 0.9 },
    { d: 'M7 18h10l-1 2H8ZM12 20v4', fill: 1, stroke: 1, width: 1 },
  ],
  flag: [{ d: 'M3 1h18L12 20Z', fill: 0 }],
  pumpkin: [
    { d: 'M11 5c0-2 1-3 3-3.5l.5 2C13.5 4 13 4.5 13 5.5Z', fill: '#15803D' },
    { d: 'M12 5c8-1 11 3 11 8s-4 9-11 9S1 18 1 13s3-9 11-8Z', fill: 0 },
    {
      d: 'M6 11l3 2.5H5ZM18 11l-3 2.5h4ZM6 16.5c4 2.5 8 2.5 12 0-1 4-11 4-12 0Z',
      fill: '#3B0764',
    },
  ],
  marigold: [
    { d: circle(12, 12, 10), fill: 0 },
    { d: circle(12, 12, 6.5), fill: 1 },
    { d: circle(12, 12, 3), fill: 0 },
  ],
};

export type SeasonMove = 'fall' | 'rise' | 'sway' | 'fly' | 'burst' | 'twinkle';
export interface SeasonScene {
  /** Hung along the top edge, small. */
  garland: SeasonShape;
  /** A few of these move slowly across the screen. */
  piece: SeasonShape;
  move: SeasonMove;
  count: number;
}
/** What each effect (contracts seasons.ts) draws. Few pieces, so it stays light and calm. */
export const SEASON_SCENES: Record<string, SeasonScene> = {
  snow: { garland: 'bulb', piece: 'flake', move: 'fall', count: 14 },
  diyas: { garland: 'diya', piece: 'spark', move: 'rise', count: 10 },
  fireworks: { garland: 'star', piece: 'spark', move: 'burst', count: 4 },
  colours: { garland: 'flag', piece: 'puff', move: 'rise', count: 10 },
  tricolour: { garland: 'flag', piece: 'petal', move: 'fall', count: 9 },
  crescent: { garland: 'lantern', piece: 'star', move: 'twinkle', count: 10 },
  spooky: { garland: 'pumpkin', piece: 'bat', move: 'fly', count: 5 },
  hearts: { garland: 'heart', piece: 'heart', move: 'rise', count: 10 },
  petals: { garland: 'marigold', piece: 'petal', move: 'fall', count: 11 },
  leaves: { garland: 'leaf', piece: 'leaf', move: 'fall', count: 10 },
  kites: { garland: 'flag', piece: 'kite', move: 'sway', count: 5 },
  confetti: { garland: 'flag', piece: 'paper', move: 'fall', count: 14 },
  lanterns: { garland: 'lantern', piece: 'sky-lantern', move: 'rise', count: 8 },
};

/** The same scattering every time, so nothing jumps between renders. */
export function seasonScatter(i: number, salt = 0): number {
  const x = Math.sin((i + 1) * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}
/** The three colours in another order for each piece, so they vary. */
export const seasonColor = (
  fill: 0 | 1 | 2 | string | undefined,
  colors: readonly string[],
  turn = 0,
) => (typeof fill === 'number' ? colors[(fill + turn) % 3]! : (fill ?? 'none'));
