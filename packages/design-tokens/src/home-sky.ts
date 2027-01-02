import type { MoodThemeId } from './mood-themes.js';
import { MOOD_THEMES } from './mood-themes.js';
import { contrastRatio } from './color.js';

/**
 * The view from Home (docs/home.md → The view): the sky of this hour over hills in the colours of
 * your mood. Web and phone draw the same picture from these numbers.
 */
export interface HomeSky {
  /** Sky from the top to the horizon. */
  sky: [string, string, string];
  /** Where the sun (or the moon) stands, 0 to 1 across and down. */
  light: { kind: 'sun' | 'moon'; x: number; y: number; color: string };
  /** 0 by day, 1 in the dark. */
  stars: number;
  /** Far to near. */
  hills: [string, string, string];
  /** Windows are lit from dusk to dawn. */
  windows: boolean;
}

/** Hour of the day, then the sky at that hour. Between two hours the colours are mixed. */
const SKIES: [number, [string, string, string]][] = [
  [0, ['#03201a', '#0a3b30', '#14594a']],
  [5, ['#0a3b30', '#6a4427', '#e58a4a']],
  [6.5, ['#0d5a43', '#b56a2c', '#ffc76a']],
  [9, ['#0a6a49', '#12906a', '#a9f0cd']],
  [13, ['#08734b', '#16996b', '#b9f3d6']],
  [16.5, ['#0b6a4c', '#6b8a3c', '#ffcb45']],
  [18.5, ['#5a2a18', '#c4500f', '#ffab45']],
  [20, ['#0a3b30', '#5a3a22', '#c4702f']],
  [24, ['#03201a', '#0a3b30', '#14594a']],
];

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** `k` of the way from `a` to `b`. */
export function mixHex(a: string, b: string, k: number): string {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i]! - v) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** A colour made deep enough for white words (the full-colour cards on Home). */
export function deepEnough(color: string): string {
  let c = color;
  while (contrastRatio(c, '#ffffff') < 4.8) c = mixHex(c, '#3a1a00', 0.06);
  return c;
}

/** Sun from 6 to 18:30, the moon for the rest. Both rise on the left side of the free corner. */
function lightAt(hour: number): HomeSky['light'] {
  const day = hour >= 6 && hour < 18.5;
  const k = day ? (hour - 6) / 12.5 : ((hour - 18.5 + 24) % 24) / 11.5;
  const low = Math.abs(k - 0.5) * 2;
  return {
    kind: day ? 'sun' : 'moon',
    x: 0.5 + k * 0.24,
    y: 0.68 - Math.sin(k * Math.PI) * 0.46,
    color: day ? mixHex('#fff3c4', '#ffb35c', low) : '#f4ffe9',
  };
}

export function homeSky(now: Date, mood: MoodThemeId = 'default'): HomeSky {
  const hour = now.getHours() + now.getMinutes() / 60;
  const at = SKIES.findIndex(([h], i) => hour >= h && hour < SKIES[i + 1]![0]);
  const [h0, from] = SKIES[at]!;
  const [h1, to] = SKIES[at + 1]!;
  const k = (hour - h0) / (h1 - h0);
  const sky = from.map((c, i) => mixHex(c, to[i]!, k)) as HomeSky['sky'];
  const dark =
    hour < 5 || hour >= 20
      ? 1
      : hour < 6.5
        ? 1 - (hour - 5) / 1.5
        : hour > 18.5
          ? (hour - 18.5) / 1.5
          : 0;
  const scene = MOOD_THEMES[mood].scene;
  return {
    sky,
    light: lightAt(hour),
    stars: dark,
    // Far hills take the colour of the air.
    hills: [
      mixHex(scene[2], sky[2], 0.42),
      mixHex(scene[1], sky[1], 0.18 + dark * 0.2),
      mixHex(scene[0], '#021711', 0.12 + dark * 0.4),
    ],
    windows: dark > 0.2,
  };
}

/** The pieces of the view, in a box of 1200 by 200 (hills) and percent (stars). */
export const HOME_VIEW = {
  hills: [
    'M0 96C150 30 290 50 430 88s250 20 390-22 270-18 380 26v108H0Z',
    'M0 138c170-50 330-40 500-6s330 8 450-24 180-20 250-2v94H0Z',
    'M0 176c210-34 400-22 610-4s400 2 590-22v50H0Z',
  ],
  cloud: 'M18 40h84a15 15 0 0 0 2-30 22 22 0 0 0-41-5 17 17 0 0 0-28 9A14 14 0 0 0 18 40Z',
  /** Left, top, size, wall, roof. */
  houses: [
    [586, 140, 1, '#fff4dc', '#e0601f'],
    [628, 143, 0.8, '#ffe1b0', '#0b7a54'],
    [834, 131, 0.95, '#fff4dc', '#f0a020'],
    [1010, 104, 0.75, '#ffe9c8', '#e0601f'],
    [1046, 102, 0.9, '#fff4dc', '#0f766e'],
  ] as [number, number, number, string, string][],
  /** Left, top, size. */
  trees: [
    [545, 138, 0.9],
    [662, 146, 1.1],
    [800, 138, 1],
    [872, 126, 0.8],
    [1086, 104, 1],
    [1116, 106, 0.7],
  ] as [number, number, number][],
  /** Left and top in percent, size in px. */
  stars: Array.from({ length: 26 }, (_, i) => [
    (i * 37 + 9) % 100,
    (i * 23 + 5) % 56,
    i % 5 === 0 ? 3 : 2,
  ]) as [number, number, number][],
};
