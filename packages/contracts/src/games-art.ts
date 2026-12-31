/**
 * Card art for the Games dashboard (docs/games-hub.md → Look). Each category has its own look
 * (colours, pattern, type of glow) and each game a small picture of how it plays, drawn from
 * shapes so the web and the phone show the same art with one tiny SVG renderer each.
 */
import { HUB_GAMES, type HubCategory, type HubGame } from './games-hub.js';
import { seededRandom } from './games-rules.js';

export interface CategoryLook {
  /** Card background gradient (top-left → bottom-right). */
  from: string;
  to: string;
  /** Accent for chips, glows and the board frame. */
  accent: string;
  /** Text on the card. */
  ink: string;
  /** Background pattern drawn behind the art. */
  pattern: 'dots' | 'grid' | 'waves' | 'rays' | 'diamonds' | 'confetti' | 'hex' | 'horizon';
  /** One line under the category name. */
  tagline: string;
  /** Board skin for scene games in this category. */
  board: { bg: string; frame: string; cell: string; glow: string };
}

export const CATEGORY_LOOKS: Record<HubCategory, CategoryLook> = {
  arcade: {
    from: '#0F172A',
    to: '#7C3AED',
    accent: '#22D3EE',
    ink: '#FFFFFF',
    pattern: 'hex',
    tagline: 'Fast hands, bright lights',
    board: { bg: '#0F172A', frame: '#7C3AED', cell: '#1E293B', glow: '#22D3EE' },
  },
  racing: {
    from: '#0F172A',
    to: '#DC2626',
    accent: '#FDE047',
    ink: '#FFFFFF',
    pattern: 'horizon',
    tagline: 'Lights out, foot down',
    board: { bg: '#0F172A', frame: '#DC2626', cell: '#1E293B', glow: '#FDE047' },
  },
  sports: {
    from: '#15803D',
    to: '#0369A1',
    accent: '#BBF7D0',
    ink: '#FFFFFF',
    pattern: 'waves',
    tagline: 'Pick your shot, win the match',
    board: { bg: '#F0FDF4', frame: '#16A34A', cell: '#FFFFFF', glow: '#86EFAC' },
  },
  arcade3d: {
    from: '#0B1026',
    to: '#7E22CE',
    accent: '#22D3EE',
    ink: '#FFFFFF',
    pattern: 'horizon',
    tagline: 'Real 3D worlds, right in the app',
    board: { bg: '#0B1026', frame: '#22D3EE', cell: '#1E1B4B', glow: '#E879F9' },
  },
  adventure: {
    from: '#0EA5E9',
    to: '#15803D',
    accent: '#FDE047',
    ink: '#FFFFFF',
    pattern: 'waves',
    tagline: 'Run, jump, fly and dive',
    board: { bg: '#F0F9FF', frame: '#0EA5E9', cell: '#FFFFFF', glow: '#FDE047' },
  },
  style: {
    from: '#F43F5E',
    to: '#7C3AED',
    accent: '#FBCFE8',
    ink: '#FFFFFF',
    pattern: 'confetti',
    tagline: 'Cut, colour and dress to impress',
    board: { bg: '#FFF1F2', frame: '#F43F5E', cell: '#FFFFFF', glow: '#FBCFE8' },
  },
  jigsaw: {
    from: '#FB923C',
    to: '#DB2777',
    accent: '#FDE68A',
    ink: '#FFFFFF',
    pattern: 'confetti',
    tagline: 'Real pieces, gorgeous pictures',
    board: { bg: '#FFF7ED', frame: '#F97316', cell: '#FFFFFF', glow: '#FDBA74' },
  },
  brain: {
    from: '#4338CA',
    to: '#0EA5E9',
    accent: '#A5F3FC',
    ink: '#FFFFFF',
    pattern: 'grid',
    tagline: 'Logic, numbers and clever moves',
    board: { bg: '#EEF2FF', frame: '#4F46E5', cell: '#FFFFFF', glow: '#A5B4FC' },
  },
  trivia: {
    from: '#7C3AED',
    to: '#F472B6',
    accent: '#FBCFE8',
    ink: '#FFFFFF',
    pattern: 'rays',
    tagline: 'Know it, beat the clock',
    board: { bg: '#FAF5FF', frame: '#9333EA', cell: '#FFFFFF', glow: '#E9D5FF' },
  },
  social: {
    from: '#059669',
    to: '#84CC16',
    accent: '#FEF08A',
    ink: '#FFFFFF',
    pattern: 'dots',
    tagline: 'Play together, laugh together',
    board: { bg: '#F0FDF4', frame: '#16A34A', cell: '#FFFFFF', glow: '#BBF7D0' },
  },
  strategy: {
    from: '#1E293B',
    to: '#B45309',
    accent: '#FCD34D',
    ink: '#FFFFFF',
    pattern: 'diamonds',
    tagline: 'Think three moves ahead',
    board: { bg: '#1E293B', frame: '#F59E0B', cell: '#334155', glow: '#FCD34D' },
  },
  casual: {
    from: '#06B6D4',
    to: '#8B5CF6',
    accent: '#FEF9C3',
    ink: '#FFFFFF',
    pattern: 'waves',
    tagline: 'Quick fun in a minute or two',
    board: { bg: '#ECFEFF', frame: '#0891B2', cell: '#FFFFFF', glow: '#A5F3FC' },
  },
  team: {
    from: '#E11D48',
    to: '#F59E0B',
    accent: '#FFE4E6',
    ink: '#FFFFFF',
    pattern: 'hex',
    tagline: 'Bond with your team',
    board: { bg: '#FFF1F2', frame: '#E11D48', cell: '#FFFFFF', glow: '#FECDD3' },
  },
};

/** A shape in a 160 × 100 picture. */
export type ArtShape =
  | {
      k: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      r?: number;
      fill: string;
      o?: number;
      rot?: number;
    }
  | {
      k: 'circle';
      x: number;
      y: number;
      r: number;
      fill: string;
      o?: number;
      stroke?: string;
      sw?: number;
    }
  | { k: 'path'; d: string; fill?: string; stroke?: string; sw?: number; o?: number }
  | {
      k: 'text';
      x: number;
      y: number;
      t: string;
      size: number;
      fill: string;
      bold?: boolean;
      o?: number;
    };

const R = (
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  r = 3,
  o?: number,
  rot?: number,
): ArtShape => ({
  k: 'rect',
  x,
  y,
  w,
  h,
  r,
  fill,
  o,
  rot,
});
const C = (
  x: number,
  y: number,
  r: number,
  fill: string,
  o?: number,
  stroke?: string,
  sw?: number,
): ArtShape => ({
  k: 'circle',
  x,
  y,
  r,
  fill,
  o,
  stroke,
  sw,
});
const T = (
  x: number,
  y: number,
  t: string,
  size: number,
  fill = '#fff',
  bold = true,
  o?: number,
): ArtShape => ({
  k: 'text',
  x,
  y,
  t,
  size,
  fill,
  bold,
  o,
});

const P = (d: string, fill?: string, stroke?: string, sw?: number, o?: number): ArtShape => ({
  k: 'path',
  d,
  fill: fill ?? 'none',
  ...(stroke ? { stroke, sw } : {}),
  ...(o === undefined ? {} : { o }),
});

/** Background pattern shapes for a category look. */
function patternShapes(look: CategoryLook, seed: number): ArtShape[] {
  const rand = seededRandom(seed);
  const out: ArtShape[] = [];
  const w = '#FFFFFF';
  switch (look.pattern) {
    case 'dots':
      for (let y = 6; y < 100; y += 12)
        for (let x = 6 + ((y / 12) % 2) * 6; x < 160; x += 12) out.push(C(x, y, 1.6, w, 0.18));
      break;
    case 'grid':
      for (let x = 0; x <= 160; x += 16) out.push(R(x, 0, 0.8, 100, w, 0, 0.12));
      for (let y = 0; y <= 100; y += 16) out.push(R(0, y, 160, 0.8, w, 0, 0.12));
      break;
    case 'waves':
      for (let k = 0; k < 4; k++)
        out.push({
          k: 'path',
          d: `M0,${60 + k * 12} Q40,${48 + k * 12} 80,${60 + k * 12} T160,${60 + k * 12}`,
          stroke: w,
          sw: 2,
          o: 0.15,
        });
      break;
    case 'rays':
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        out.push({
          k: 'path',
          d: `M80,50 L${80 + Math.cos(a) * 200},${50 + Math.sin(a) * 200} L${80 + Math.cos(a + 0.18) * 200},${50 + Math.sin(a + 0.18) * 200} Z`,
          fill: w,
          o: 0.08,
        });
      }
      break;
    case 'diamonds':
      for (let y = 0; y < 110; y += 20)
        for (let x = (y / 20) % 2 ? 10 : 0; x < 170; x += 20)
          out.push(R(x, y, 7, 7, w, 1, 0.1, 45));
      break;
    case 'confetti':
      for (let k = 0; k < 26; k++)
        out.push(
          R(
            rand() * 160,
            rand() * 100,
            3 + rand() * 4,
            2,
            ['#FDE68A', '#FFFFFF', '#FBCFE8', '#A7F3D0'][k % 4]!,
            1,
            0.5,
            rand() * 180,
          ),
        );
      break;
    case 'horizon':
      // A synthwave floor: lines running to a vanishing point, and a sun.
      out.push(C(80, 46, 18, '#F472B6', 0.35));
      for (let k = -8; k <= 8; k++)
        out.push({
          k: 'path',
          d: `M80,52 L${80 + k * 26},100`,
          stroke: '#22D3EE',
          sw: 0.8,
          o: 0.35,
        });
      for (let k = 0; k < 6; k++) {
        const y = 54 + k * k * 1.6 + k * 2;
        out.push(R(0, y, 160, 0.7, '#22D3EE', 0, 0.3));
      }
      break;
    case 'hex':
      for (let y = 0; y < 110; y += 18)
        for (let x = (y / 18) % 2 ? 10 : 0; x < 170; x += 20)
          out.push({
            k: 'path',
            d: `M${x},${y - 6} l5,3 v6 l-5,3 l-5,-3 v-6 Z`,
            stroke: w,
            sw: 0.8,
            o: 0.16,
          });
      break;
  }
  return out;
}

const PALETTE = [
  '#F43F5E',
  '#F59E0B',
  '#22C55E',
  '#3B82F6',
  '#A855F7',
  '#EC4899',
  '#14B8A6',
  '#FACC15',
];

/** A small picture of how a game plays (its own motif, not just an emoji). */
function motif(g: HubGame, seed: number): ArtShape[] {
  const rand = seededRandom(seed);
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)]!;
  const grid = (
    n: number,
    x0: number,
    y0: number,
    s: number,
    fill: (i: number) => string,
    gap = 1.5,
  ) => {
    const out: ArtShape[] = [
      R(x0 - 3, y0 - 3, n * s + 6 - gap, n * s + 6 - gap, '#0F172A', 4, 0.25),
    ];
    for (let i = 0; i < n * n; i++)
      out.push(R(x0 + (i % n) * s, y0 + Math.floor(i / n) * s, s - gap, s - gap, fill(i), 1.5));
    return out;
  };
  const id = g.id;
  if (id === 'brickbreak')
    return [
      ...[0, 1, 2].flatMap((r) =>
        [0, 1, 2, 3, 4]
          .filter((n) => r < 2 || n !== 3)
          .map((n) => R(26 + n * 22, 14 + r * 11, 20, 9, ['#F472B6', '#FACC15', '#38BDF8'][r]!, 2)),
      ),
      { k: 'path', d: 'M78,80 L101,44', stroke: '#FFFFFF', sw: 1.4, o: 0.45 },
      C(101, 43, 5, '#F8FAFC'),
      R(56, 82, 44, 7, '#E2E8F0', 3.5),
    ];
  if (id === 'bubbleshoot') {
    const f = ['#EF4444', '#3B82F6', '#22C55E', '#EAB308', '#A855F7'];
    return [
      ...[0, 1, 2].flatMap((r) =>
        Array.from({ length: 6 - r }, (_, n) =>
          C(38 + n * 17 + r * 8.5, 18 + r * 15, 8, f[(n + r * 2) % 5]!),
        ),
      ),
      { k: 'path', d: 'M80,84 L64,58', stroke: '#FFFFFF', sw: 1.6, o: 0.5 },
      C(80, 86, 9, '#EF4444'),
      C(77, 83, 2.6, '#FFFFFF', 0.7),
    ];
  }
  if (id === 'mazechase')
    return [
      R(24, 14, 112, 12, '#4338CA', 5),
      R(24, 74, 50, 12, '#4338CA', 5),
      R(88, 74, 48, 12, '#4338CA', 5),
      ...[76, 90, 104].map((x) => C(x, 50, 2.6, '#E0E7FF')),
      C(120, 50, 5.5, '#FDE047'),
      R(50, 41, 18, 18, '#FBBF24', 6),
      R(54, 46, 11, 7, '#0F172A', 3),
      {
        k: 'path',
        d: 'M22,60 L22,48 Q22,39 31,39 Q40,39 40,48 L40,60 L34,55 L31,60 L27,55 Z',
        fill: '#F472B6',
      },
      C(28, 48, 2.4, '#FFFFFF'),
      C(35, 48, 2.4, '#FFFFFF'),
    ];
  if (id === 'spacedefend')
    return [
      ...[0, 1].flatMap((r) =>
        [0, 1, 2, 3].flatMap((n) => [
          R(35 + n * 25, 20 + r * 17, 16, 6, ['#F472B6', '#34D399'][r]!, 3),
          C(43 + n * 25, 20 + r * 17, 4, '#BAE6FD'),
        ]),
      ),
      R(79, 54, 2.6, 9, '#67E8F9', 1),
      { k: 'path', d: 'M80,68 L93,90 L80,85 L67,90 Z', fill: '#E2E8F0' },
      C(80, 79, 3, '#38BDF8'),
      C(108, 62, 3, '#FB7185'),
    ];
  if (id === 'tapflyer')
    return [
      R(98, 8, 20, 28, '#CA8A04', 3),
      R(98, 66, 20, 26, '#CA8A04', 3),
      R(95, 30, 26, 8, '#EAB308', 3),
      R(95, 64, 26, 8, '#EAB308', 3),
      T(108, 56, '⭐', 12),
      { k: 'path', d: 'M50,50 L36,42 L44,58 Z', fill: '#C2410C' },
      C(56, 50, 11, '#F97316'),
      C(60, 46, 3, '#FFFFFF'),
      { k: 'path', d: 'M66,48 L74,51 L66,54 Z', fill: '#FACC15' },
    ];
  if (id === 'stacktower')
    return [
      R(50, 80, 60, 11, '#38BDF8', 2),
      R(50, 68, 58, 11, '#818CF8', 2),
      R(54, 56, 54, 11, '#C084FC', 2),
      R(54, 44, 48, 11, '#F472B6', 2),
      R(76, 18, 48, 11, '#FDE047', 2),
      { k: 'path', d: 'M132,23 L142,23 M58,23 L68,23', stroke: '#FFFFFF', sw: 2, o: 0.7 },
    ];
  if (id === 'quicktap')
    return [
      ...[0, 1, 2, 3].map((n) =>
        R(36 + (n % 2) * 52, 30 + Math.floor(n / 2) * 38, 38, 12, '#0F172A', 6, 0.75),
      ),
      C(55, 28, 12, '#22C55E'),
      T(55, 33, '★', 14, '#14532D'),
      C(107, 66, 12, '#FDE047'),
      T(107, 71, '★', 14, '#B45309'),
      T(120, 90, '👆', 18),
    ];
  if (id === 'timing')
    return [
      C(80, 50, 36, '#0F172A', 0.8),
      C(80, 50, 29, 'none', 1, '#64748B', 7),
      { k: 'path', d: 'M94.5,24.9 A29,29 0 0 1 108.8,46', stroke: '#22C55E', sw: 7 },
      { k: 'path', d: 'M80,50 L101,31', stroke: '#F8FAFC', sw: 3 },
      C(80, 50, 6, '#FDE047'),
    ];
  if (id === 'parking')
    return [
      R(22, 12, 116, 78, '#334155', 5),
      ...[34, 62, 90, 118].map((x) => R(x, 16, 1.6, 32, '#E2E8F0', 0.8)),
      R(65, 17, 23, 30, '#22C55E', 2, 0.85),
      T(76.5, 38, 'P', 15, '#FFFFFF', false),
      R(41, 18, 14, 27, '#3B82F6', 4),
      R(97, 18, 14, 27, '#EF4444', 4),
      R(66, 58, 16, 28, '#FACC15', 4),
      R(69, 64, 10, 6, '#0F172A', 1.5),
    ];
  if (id === 'archery')
    return [
      C(72, 50, 35, '#F8FAFC'),
      C(72, 50, 27, '#1F2937'),
      C(72, 50, 20, '#38BDF8'),
      C(72, 50, 13, '#EF4444'),
      C(72, 50, 6, '#FDE047'),
      { k: 'path', d: 'M74,49 L132,18', stroke: '#92400E', sw: 3 },
      { k: 'path', d: 'M122,16 L138,12 L132,27 Z', fill: '#F43F5E' },
    ];
  if (id === 'targetrange')
    return [
      R(20, 12, 120, 72, '#92400E', 4),
      ...[0, 1, 2, 3, 4, 5].map((n) =>
        R(20 + n * 20, 10, 20, 12, n % 2 ? '#FFFFFF' : '#DC2626', 3),
      ),
      R(20, 66, 120, 5, '#451A03', 1),
      ...[48, 112].flatMap((x) => [
        C(x, 48, 13, '#DC2626'),
        C(x, 48, 9, '#FFFFFF'),
        C(x, 48, 4.5, '#DC2626'),
      ]),
      T(80, 60, '🦉', 22),
      C(112, 84, 5, '#FB7185'),
    ];
  if (id === 'junglevine')
    return [
      R(0, 80, 52, 20, '#854D0E', 3),
      R(108, 80, 52, 20, '#854D0E', 3),
      R(0, 78, 52, 6, '#4ADE80', 3),
      R(108, 78, 52, 6, '#4ADE80', 3),
      R(52, 90, 56, 10, '#38BDF8', 1),
      { k: 'path', d: 'M80,0 Q74,28 62,50', stroke: '#4ADE80', sw: 4 },
      C(62, 51, 5, '#FDE047'),
      T(62, 72, '🐒', 24),
      T(128, 78, '🛕', 24),
      C(96, 40, 4, '#F43F5E'),
      C(108, 34, 4, '#F43F5E'),
    ];
  if (id === 'islandquest')
    return [
      { k: 'path', d: 'M22,66 Q30,28 78,26 Q132,24 140,58 Q142,86 88,88 Q28,90 22,66 Z', fill: '#FDE68A' }, // prettier-ignore
      { k: 'path', d: 'M40,62 Q48,38 80,38 Q120,36 124,58 Q124,76 86,77 Q42,78 40,62 Z', fill: '#4ADE80' }, // prettier-ignore
      T(62, 62, '🌴', 24),
      T(106, 66, '🏺', 20),
      { k: 'path', d: 'M34,74 L52,72 L70,74 L86,66', stroke: '#B45309', sw: 2.4 },
      C(134, 20, 12, '#FFFFFF'),
      { k: 'path', d: 'M134,11 L138,20 L134,29 L130,20 Z', fill: '#DC2626' },
    ];
  if (id === 'cardpeaks')
    return [
      ...[32, 80, 128].flatMap((x) => [
        R(x - 9, 14, 18, 25, '#6366F1', 3),
        R(x - 21, 28, 18, 25, '#818CF8', 3),
        R(x + 3, 28, 18, 25, '#818CF8', 3),
      ]),
      ...['7', '8', '9', '10', 'J'].flatMap((n, i) => [
        R(14 + i * 28, 46, 22, 30, '#FFFFFF', 3),
        T(25 + i * 28, 66, n, 13, i % 2 ? '#DC2626' : '#0F172A'),
      ]),
    ];
  if (id === 'neonrush') {
    // A glowing runner on a three-lane track, orbs ahead and a wall to dodge.
    const lane = (x: number) => ({
      k: 'path' as const,
      d: `M80,40 L${x},100`,
      stroke: '#E879F9',
      sw: 1.6,
      o: 0.9,
    });
    return [
      { k: 'path', d: 'M80,40 L20,100 L140,100 Z', fill: '#1E1B4B', o: 0.75 },
      lane(20),
      lane(60),
      lane(100),
      lane(140),
      R(84, 48, 10, 8, '#F43F5E', 1.5),
      C(76, 56, 2.6, '#FACC15'),
      C(72, 64, 3.2, '#FACC15'),
      C(68, 74, 3.8, '#FACC15'),
      { k: 'path', d: 'M74,96 L80,80 L86,96 Z', fill: '#22D3EE', stroke: '#FFFFFF', sw: 1 },
      C(80, 92, 9, '#22D3EE', 0.25),
    ];
  }
  if (id === 'colorclash') {
    // Three shapes with their colour symbols: a cube, a sphere and a pyramid.
    return [
      {
        k: 'path',
        d: 'M30,44 l16,-9 l16,9 v20 l-16,9 l-16,-9 Z',
        fill: '#3B82F6',
        stroke: '#FFFFFF',
        sw: 1.2,
      },
      { k: 'path', d: 'M30,44 l16,9 l16,-9 M46,53 v20', stroke: '#FFFFFF', sw: 1, o: 0.7 },
      T(46, 66, '■', 10),
      C(82, 52, 15, '#EF4444', 1, '#FFFFFF', 1.2),
      C(77, 47, 4, '#FFFFFF', 0.45),
      T(82, 57, '●', 11),
      { k: 'path', d: 'M118,34 L136,70 L100,70 Z', fill: '#22C55E', stroke: '#FFFFFF', sw: 1.2 },
      T(118, 64, '▲', 10),
      R(26, 80, 112, 6, '#FFFFFF', 3, 0.25),
    ];
  }
  if (id === 'mindmatrix') {
    // An isometric 3 × 3 matrix with a few lit tiles and a cube floating above.
    const out: ArtShape[] = [];
    for (let i = 0; i < 9; i++) {
      const cx = 80 + ((i % 3) - Math.floor(i / 3)) * 15;
      const cy = 52 + ((i % 3) + Math.floor(i / 3)) * 8.5;
      const lit = i === 1 || i === 4 || i === 6;
      out.push({
        k: 'path',
        d: `M${cx},${cy - 8} l14,8 l-14,8 l-14,-8 Z`,
        fill: lit ? '#22D3EE' : '#312E81',
        stroke: '#A5B4FC',
        sw: 0.8,
      });
    }
    out.push(
      {
        k: 'path',
        d: 'M80,14 l10,6 v12 l-10,6 l-10,-6 v-12 Z',
        fill: '#E879F9',
        stroke: '#FFFFFF',
        sw: 1,
      },
      { k: 'path', d: 'M70,20 l10,6 l10,-6 M80,26 v12', stroke: '#FFFFFF', sw: 0.8, o: 0.7 },
      C(80, 52, 30, '#22D3EE', 0.08),
    );
    return out;
  }
  const path = (d: string, fill: string, stroke?: string, sw = 1, o = 1): ArtShape => ({
    k: 'path',
    d,
    fill,
    ...(stroke ? { stroke, sw } : {}),
    o,
  });
  if (g.category === 'racing' && g.board === 'canvas') {
    // The road running away to the horizon, with this race's own machine and scenery.
    const [ground, road, car, extra] = (
      {
        cityrace: ['#334155', '#475569', '#2563EB', 'city'],
        formula: ['#15803D', '#3F3F46', '#DC2626', 'open'],
        highwayrush: ['#4D7C0F', '#52525B', '#0EA5E9', 'traffic'],
        motorush: ['#0F766E', '#3F3F46', '#EA580C', 'bike'],
        driftpass: ['#4C1D95', '#57534E', '#DB2777', 'drift'],
        dunerally: ['#D97706', '#B45309', '#FDE047', 'dune'],
        timetrial: ['#0F766E', '#475569', '#1D4ED8', 'clock'],
      } as Record<string, [string, string, string, string]>
    )[id]!;
    const back: ArtShape[] =
      extra === 'city'
        ? [14, 30, 47, 104, 120, 136].map((x, k) => R(x, 20 + ((k * 7) % 13), 13, 34, '#1E293B', 1))
        : extra === 'dune'
          ? [path('M0,50 q30,-24 60,0 q30,-18 60,0 q20,-12 40,0 v6 H0 Z', '#F59E0B')]
          : [
              path(
                'M0,50 L26,28 L48,46 L84,22 L112,46 L134,30 L160,50 Z',
                '#1E3A5F',
                undefined,
                1,
                0.7,
              ),
            ];
    const machine: ArtShape[] =
      extra === 'bike'
        ? [
            R(77, 72, 6, 20, '#0F172A', 3),
            R(71, 62, 18, 14, car, 5),
            C(80, 56, 6, '#F8FAFC'),
            R(75, 78, 10, 3, '#FCA5A5', 1),
          ]
        : extra === 'open'
          ? [
              R(56, 74, 11, 16, '#0F172A', 3),
              R(93, 74, 11, 16, '#0F172A', 3),
              R(70, 68, 20, 20, car, 5),
              R(58, 62, 44, 5, car, 2),
              C(80, 68, 5, '#F8FAFC'),
            ]
          : [
              R(58, 80, 9, 11, '#0F172A', 2),
              R(93, 80, 9, 11, '#0F172A', 2),
              path('M62,72 L67,59 H93 L98,72 Z', '#0F172A', car, 2),
              R(56, 70, 48, 16, car, 4),
              R(59, 74, 9, 4, '#FCA5A5', 1),
              R(92, 74, 9, 4, '#FCA5A5', 1),
              R(73, 77, 14, 5, '#F8FAFC', 1),
            ];
    return [
      ...back,
      R(0, 50, 160, 50, ground),
      path('M70,50 h20 L146,100 H14 Z', road, '#F8FAFC', 1.5),
      path('M80,53 v5 M80,63 v8', 'none', '#FDE047', 2),
      ...(extra === 'traffic' ? [R(62, 54, 10, 8, '#F97316', 2), R(92, 58, 13, 10, '#A3E635', 2)] : []),
      ...(extra === 'dune' ? [path('M108,74 l16,-10 l12,10 Z', '#78350F'), C(34, 70, 6, '#78350F')] : []),
      ...(extra === 'drift' ? [path('M20,98 q22,-22 40,-14 M36,100 q22,-18 40,-12', 'none', '#0F172A', 3, 0.7)] : []),
      ...(extra === 'clock' ? [path('M36,84 l5,-14 l5,14 Z M116,84 l5,-14 l5,14 Z', '#F97316'), T(134, 28, '⏱️', 18)] : []),
      ...machine,
    ]; // prettier-ignore
  }
  if (id === 'templedash')
    return [
      path('M66,30 h28 L136,100 H24 Z', '#D6D3C4', '#5F6B46', 2),
      path('M75,30 L60,100 M85,30 L100,100', 'none', '#8B8F74', 1.4),
      path('M52,72 h28 v14 h-32 Z', '#8B8F74', '#4D7C0F', 2),
      R(97, 38, 3, 24, '#7C5A30'), R(118, 38, 3, 24, '#7C5A30'), R(95, 38, 28, 10, '#4D7C0F', 2),
      T(82, 66, '🏃', 24),
      C(80, 38, 3.4, '#FDE047'), C(81, 30, 2.6, '#FDE047'),
      C(16, 34, 14, '#2F8A43'), R(14, 44, 4, 30, '#7A5230'), C(146, 30, 14, '#2F8A43'), R(144, 42, 4, 30, '#7A5230'),
    ]; // prettier-ignore
  if (id === 'starvoyager')
    return [
      ...[[14, 14], [40, 30], [66, 12], [120, 16], [148, 34], [20, 78], [134, 86], [96, 90]].map(([x, y]) => C(x!, y!, 1.2, '#FFFFFF', 0.9)),
      C(30, 34, 12, '#FB923C'), path('M12,38 q18,8 36,-8', 'none', '#FDE68A', 2.4),
      path('M96,24 a22,22 0 1 0 0.1,0 Z', 'none', '#FDE047', 5),
      path('M128,30 a9,9 0 1 0 0.1,0 Z', 'none', '#A78BFA', 3),
      path('M60,84 L84,58 L90,82 L78,80 Z', '#E2E8F0', '#6366F1', 2), path('M60,84 l-10,6 l8,-14 Z', '#67E8F9'),
      path('M128,70 l10,-6 l10,6 l-2,12 l-12,2 Z', '#8B7D74'),
    ]; // prettier-ignore
  if (id === 'skybounce')
    return [
      C(26, 24, 10, '#FFFFFF', 0.8), C(38, 26, 8, '#FFFFFF', 0.8), C(132, 40, 10, '#FFFFFF', 0.8), C(120, 42, 8, '#FFFFFF', 0.8),
      R(18, 86, 40, 7, '#4ADE80', 3), R(64, 68, 34, 7, '#60A5FA', 3), R(106, 82, 34, 7, '#FCD9A4', 3), R(92, 26, 34, 7, '#4ADE80', 3),
      path('M72,66 q-20,-30 6,-34', 'none', '#FFFFFF', 1.6, 0.8),
      T(82, 44, '🦊', 22), T(110, 22, '⭐', 12), T(38, 80, '⭐', 11),
    ]; // prettier-ignore
  if (id === 'stormsurvivor')
    return [
      path('M20,70 a60,24 0 1 0 120,0 a60,24 0 1 0 -120,0 Z', '#84A35A', '#A8A29E', 3),
      C(48, 20, 13, '#475569'), C(66, 16, 16, '#475569'), C(86, 20, 13, '#475569'), C(112, 18, 12, '#475569'),
      path('M70,28 l-12,20 h9 l-7,20 l20,-26 h-10 l8,-14 Z', '#FDE047'),
      path('M46,72 a16,6 0 1 0 32,0 a16,6 0 1 0 -32,0 Z', 'none', '#FDE047', 2.4),
      T(106, 80, '🏃', 20), path('M126,58 l5,-7 l5,7 l-5,7 Z', '#22D3EE'),
    ]; // prettier-ignore
  if (id === 'pool')
    return [
      R(14, 22, 132, 62, '#6B3A1A', 6), R(21, 29, 118, 48, '#12895D', 3),
      ...[[22, 30], [80, 29], [138, 30], [22, 76], [80, 77], [138, 76]].map(([x, y]) => C(x!, y!, 4.6, '#0A0A0A')),
      path('M8,74 L52,58', 'none', '#E7C08A', 3), C(58, 56, 5, '#FFFFFF'),
      ...([[96, 52, '#F59E0B'], [106, 46, '#2563EB'], [106, 58, '#DC2626'], [116, 40, '#7C3AED'], [116, 52, '#111827'], [116, 64, '#0D9488']] as const).map(([x, y, c]) => C(x, y, 5, c)),
    ]; // prettier-ignore
  if (id === 'carrom')
    return [
      R(38, 8, 84, 84, '#4A2511', 5), R(45, 15, 70, 70, '#E8C48A', 2),
      ...[[48, 18], [112, 18], [48, 82], [112, 82]].map(([x, y]) => C(x!, y!, 5, '#1C1917')),
      path('M56,72 h48 M56,76 h48', 'none', '#7C2D12', 1), path('M66,50 a14,14 0 1 0 28,0 a14,14 0 1 0 -28,0 Z', 'none', '#7C2D12', 1.2),
      C(80, 50, 4.4, '#DC2626'), C(72, 46, 4.4, '#FFFBEB'), C(88, 46, 4.4, '#262626'), C(80, 59, 4.4, '#FFFBEB'), C(72, 55, 4.4, '#262626'), C(88, 55, 4.4, '#FFFBEB'),
      C(80, 74, 6, '#2563EB'), C(80, 74, 3, '#DBEAFE'),
    ]; // prettier-ignore
  if (id === 'bowling')
    return [
      path('M66,22 h28 L128,100 H32 Z', '#E0A96B', '#7C2D12', 2), path('M76,22 L62,100 M84,22 L98,100', 'none', '#C68642', 1.2),
      ...[[70, 24], [77, 24], [84, 24], [91, 24], [73.5, 30], [80.5, 30], [87.5, 30]].flatMap(([x, y]) => [R(x! - 2.4, y! - 9, 4.8, 12, '#FFFFFF', 2.4), R(x! - 2.4, y! - 6, 4.8, 1.6, '#DC2626')]),
      C(82, 74, 13, '#7C3AED'), C(78, 69, 1.8, '#0F172A'), C(84, 68, 1.8, '#0F172A'), C(82, 73, 1.8, '#0F172A'),
    ]; // prettier-ignore
  if (id === 'minigolf')
    return [
      path('M14,60 h76 v-34 h54 v60 H14 Z', '#4CC27A', '#B7791F', 4), R(40, 66, 26, 14, '#F1D79A', 6), R(98, 62, 24, 14, '#38BDF8', 7),
      C(128, 40, 5, '#0B1210'), path('M128,40 V12', 'none', '#FFFFFF', 2), path('M128,12 l16,6 l-16,6 Z', '#EF4444'),
      C(26, 72, 4.4, '#FFFFFF'), path('M31,70 L84,58', 'none', '#FFFFFF', 1.6, 0.8),
    ]; // prettier-ignore
  if (id === 'hoops')
    return [
      R(94, 10, 46, 32, '#FFFFFF', 3), path('M108,20 h18 v13 h-18 Z', 'none', '#EF4444', 2),
      path('M102,43 h30', 'none', '#F97316', 4), path('M104,45 l5,20 M112,45 l2,20 M122,45 l-2,20 M130,45 l-5,20 M106,53 h22 M108,60 h18', 'none', '#FFFFFF', 1.2),
      path('M34,76 Q66,-8 108,34', 'none', '#FFFFFF', 1.6, 0.6),
      C(38, 74, 14, '#EA7A2A'), path('M24,74 h28 M38,60 v28 M29,63 q8,11 0,22 M47,63 q-8,11 0,22', 'none', '#3F1D0B', 1.4),
    ]; // prettier-ignore
  if (id === 'bullseye')
    return [
      R(66, 10, 72, 72, '#7C4A21', 4), ...(['#FFFFFF', '#38BDF8', '#22C55E', '#F59E0B', '#EF4444'] as const).map((c, i) => C(102, 46, 32 - i * 6.2, c)),
      R(72, 82, 5, 16, '#5B3716'), R(127, 82, 5, 16, '#5B3716'),
      path('M20,82 Q46,10 94,42', 'none', '#FFFFFF', 1.6, 0.7), path('M12,80 q12,-10 22,0 q-10,12 -22,0 Z', '#7C3AED', '#FDE047', 1.4), path('M96,40 q6,-6 12,0 q-5,7 -12,0 Z', '#7C3AED', '#FDE047', 1.2),
    ]; // prettier-ignore
  if (id === 'pingpong')
    return [
      path('M46,36 h68 L146,88 H14 Z', '#1D4ED8', '#FFFFFF', 2.4), path('M80,36 V88', 'none', '#FFFFFF', 1.4),
      path('M30,58 h100 v-9 h-100 Z', '#E2E8F0', '#FFFFFF', 1, 0.6),
      C(46, 68, 14, '#DC2626'), path('M37,79 l-9,12', 'none', '#B7791F', 5), C(112, 30, 9, '#0F172A'), path('M118,37 l6,7', 'none', '#B7791F', 3.4),
      C(84, 40, 4, '#FFFFFF'), path('M88,36 q10,-8 18,-6', 'none', '#FFFFFF', 1.4, 0.7),
    ]; // prettier-ignore
  if (id === 'badminton')
    return [
      path('M50,34 h60 L142,94 H18 Z', '#15803D', '#FFFFFF', 2.2), path('M40,54 h80 M80,54 V94', 'none', '#FFFFFF', 1.4), path('M26,58 v-22 h108 v22', 'none', '#E2E8F0', 2), R(27, 36, 106, 9, '#E2E8F0', 0, 0.4),
      path('M44,56 a13,16 -30 1 0 1,0 Z', 'none', '#F43F5E', 3), path('M38,84 l-8,14', 'none', '#0F172A', 3),
      path('M100,14 l16,-6 l2,14 Z', '#FFFFFF', '#CBD5E1', 1), C(99, 18, 4, '#F8FAFC'),
    ]; // prettier-ignore
  if (id === 'mahjong')
    return [[36, 34], [66, 34], [96, 34], [51, 56], [81, 56], [66, 12]].flatMap(([x, y], i) => [
      R(x! + 3, y! + 3, 26, 34, '#0F9F6E', 4), R(x!, y!, 26, 34, '#FFFDF5', 4),
      ...(i % 3 === 0 ? [C(x! + 13, y! + 17, 7, '#C81E3A'), C(x! + 13, y! + 17, 3.4, '#FFFDF5')] : i % 3 === 1 ? [R(x! + 7, y! + 8, 3.4, 18, '#15803D', 1.6), R(x! + 15, y! + 8, 3.4, 18, '#15803D', 1.6)] : [T(x! + 13, y! + 23, '✿', 17, '#DB2777')]),
    ]); // prettier-ignore
  if (id === 'coinquest')
    // A little fox jumping between ledges, coins and a bouncy Boing.
    return [
      R(14, 80, 52, 24, '#15803D', 3),
      R(14, 80, 52, 6, '#4ADE80', 3),
      R(98, 68, 50, 36, '#15803D', 3),
      R(98, 68, 50, 6, '#4ADE80', 3),
      C(62, 38, 5, '#FACC15', 1, '#FFFFFF', 1),
      C(80, 32, 5, '#FACC15', 1, '#FFFFFF', 1),
      C(98, 38, 5, '#FACC15', 1, '#FFFFFF', 1),
      path('M70,54 l3,-9 l5,6 h6 l5,-6 l3,9 v9 a9,9 0 0 1 -22,0 Z', '#F97316', '#7C2D12'),
      path('M75,63 a6,5 0 0 0 12,0 Z', '#FFFFFF'),
      C(76, 57, 1.5, '#0F172A'),
      C(86, 57, 1.5, '#0F172A'),
      path('M112,68 a12,13 0 0 1 24,0 Z', '#A855F7', '#FFFFFF'),
      C(120, 62, 2, '#FFFFFF'),
      C(128, 62, 2, '#FFFFFF'),
    ];
  if (id === 'skyglider')
    // A paper glider between two cloud gates.
    return [
      C(122, 22, 13, '#FFFFFF', 0.95),
      C(134, 14, 14, '#FFFFFF', 0.95),
      C(112, 12, 11, '#FFFFFF', 0.95),
      C(120, 92, 14, '#FFFFFF', 0.95),
      C(134, 100, 15, '#FFFFFF', 0.95),
      C(108, 100, 11, '#FFFFFF', 0.95),
      path('M30,62 L88,40 L62,76 Z', '#FFFFFF', '#1E3A8A'),
      path('M88,40 L52,66 L62,76 Z', '#C7D2FE', '#1E3A8A'),
      path('M20,70 q-8,4 -12,2', 'none', '#FFFFFF', 1.6, 0.7),
      T(98, 62, '⭐', 12),
      T(116, 58, '⭐', 12),
    ];
  if (id === 'festivecatch')
    return [
      T(44, 34, '🎁', 18),
      T(80, 24, '🪔', 16),
      T(116, 38, '🍎', 17),
      T(66, 56, '🎈', 15),
      T(100, 62, '🌸', 14),
      path('M50,76 h60 l-8,24 h-44 Z', '#B45309', '#FDE68A', 1.4),
      path('M50,76 q30,-26 60,0', 'none', '#B45309', 3),
      path('M55,86 h50 M58,94 h44', 'none', '#FDE68A', 1.2, 0.8),
    ];
  if (id === 'treasuredive')
    return [
      path('M0,30 q20,-8 40,0 t40,0 t40,0 t40,0 V110 H0 Z', '#0C4A6E', undefined, 1, 0.55),
      path('M52,26 h42 l-8,12 h-26 Z', '#B45309', '#FFFFFF'),
      T(104, 66, '🤿', 24),
      path('M30,82 h30 v18 h-30 Z', '#92400E', '#FDE68A', 1.4),
      path('M30,82 a15,10 0 0 1 30,0 Z', '#B45309', '#FDE68A', 1.4),
      C(45, 89, 3, '#FDE047'),
      C(86, 52, 3, '#BAE6FD', 0.9),
      C(80, 44, 2, '#BAE6FD', 0.9),
      path(
        'M124,88 a9,9 0 0 1 18,0 Z M126,88 v9 M132,88 v11 M138,88 v9',
        '#F0ABFC',
        '#F0ABFC',
        1.4,
      ),
    ];
  if (id === 'hophome')
    return [
      R(10, 22, 140, 22, '#0284C7', 3),
      R(28, 27, 40, 12, '#92400E', 5),
      R(98, 27, 34, 12, '#92400E', 5),
      R(10, 48, 140, 14, '#4ADE80', 3),
      R(10, 66, 140, 26, '#334155', 3),
      path('M18,79 h16 M46,79 h16 M74,79 h16 M102,79 h16 M130,79 h12', 'none', '#FDE047', 1.4),
      T(120, 88, '🚗', 17),
      T(48, 88, '🚕', 17),
      T(82, 60, '🐸', 20),
    ];
  if (id === 'snipstudio')
    return [
      path('M52,60 a28,30 0 0 1 56,0 l6,12 h-14 l-20,8 l-20,-8 h-14 Z', '#7C2D12'),
      C(80, 64, 19, '#F0C09E'),
      path('M58,44 q22,-22 44,0', 'none', '#FFFFFF', 2, 0.95),
      C(73, 62, 2, '#0F172A'),
      C(87, 62, 2, '#0F172A'),
      path('M73,71 q7,6 14,0', 'none', '#9F1239', 2),
      T(124, 48, '✂️', 22),
      T(34, 92, '🫧', 18),
    ];
  if (id === 'stylematch')
    return [
      R(22, 22, 46, 66, '#FFFFFF', 5, 0.95),
      C(45, 42, 10, '#E5AE86'),
      path('M29,82 q0,-26 16,-26 t16,26 Z', '#DB2777'),
      T(45, 34, '👒', 15),
      T(96, 48, '👗', 24),
      T(126, 48, '🎩', 20),
      T(96, 84, '🧣', 20),
      T(126, 84, '🕶️', 20),
    ];
  if (id === 'salonrush')
    return [
      R(20, 84, 120, 8, '#FFFFFF', 4, 0.35),
      ...[38, 80, 122].flatMap((x, k): ArtShape[] => [
        path(
          `M${x - 13},86 v-18 q0,-8 8,-8 h10 q8,0 8,8 v18 Z`,
          ['#F472B6', '#2DD4BF', '#A78BFA'][k]!,
          '#FFFFFF',
        ),
        C(x, 52, 10, ['#C48258', '#F0C09E', '#7F4A2C'][k]!),
        path(`M${x - 11},52 a11,12 0 0 1 22,0 Z`, ['#1C1A1A', '#A2391F', '#3B2A20'][k]!),
      ]),
      T(38, 30, '🧴', 15),
      T(80, 30, '✂️', 15),
      T(122, 30, '💨', 15),
    ];
  if (id === 'jigdi') {
    // Interlocking pieces, one lifting out.
    const piece = (x: number, y: number, c: string, o = 1): ArtShape => ({
      k: 'path',
      d: `M${x},${y} h12 c0,-6 10,-6 10,0 h12 v12 c6,0 6,10 0,10 v12 h-12 c0,6 -10,6 -10,0 h-12 v-12 c-6,0 -6,-10 0,-10 Z`,
      fill: c,
      stroke: '#FFFFFF',
      sw: 1.5,
      o,
    });
    return [
      piece(44, 30, '#FDE68A'),
      piece(78, 30, '#F9A8D4'),
      piece(44, 64, '#A7F3D0'),
      piece(96, 50, '#93C5FD', 0.95),
    ];
  }
  if (id === 'sudoku' || id === 'teamsudoku') {
    const out = grid(3, 52, 22, 19, () => '#FFFFFF');
    for (let i = 0; i < 9; i++)
      if (rand() < 0.7)
        out.push(
          T(
            52 + (i % 3) * 19 + 9,
            22 + Math.floor(i / 3) * 19 + 13,
            String(1 + Math.floor(rand() * 9)),
            11,
            '#4338CA',
          ),
        );
    return out;
  }
  if (id === 'nonogram') {
    const pic = [0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0];
    const out = grid(5, 60, 22, 12, (i) => (pic[i] ? '#1E1B4B' : '#FFFFFF'));
    ['3', '2 2', '5', '3', '1'].forEach((t, r) => out.push(T(50, 31 + r * 12, t, 7, '#E0E7FF')));
    return out;
  }
  if (id === 'mines')
    return grid(4, 58, 18, 16, (i) => (i % 5 === 0 ? '#CBD5E1' : '#94A3B8')).concat([
      T(66, 31, '1', 10, '#2563EB'),
      T(98, 63, '💣', 11),
      T(82, 47, '🚩', 10),
    ]);
  if (id === 'merge' || id === 'blockfit' || id === 'blockdrop') {
    const cols = id === 'merge' ? ['#FDE68A', '#FDBA74', '#F87171', '#C084FC'] : PALETTE;
    const out = grid(4, 56, 18, 16, (i) => (rand() < 0.55 ? pick(cols) : '#FFFFFF33'));
    if (id === 'merge') out.push(T(72, 35, '2048', 7, '#7C2D12'));
    return out;
  }
  if (id === 'slide')
    return grid(3, 54, 20, 19, (i) => (i === 8 ? '#00000022' : '#FFFFFF')).concat(
      Array.from({ length: 8 }, (_, i) =>
        T(54 + (i % 3) * 19 + 9, 20 + Math.floor(i / 3) * 19 + 13, String(i + 1), 10, '#6D28D9'),
      ),
    );
  if (id === 'lights') return grid(4, 56, 18, 16, () => (rand() < 0.5 ? '#FDE047' : '#1E293B'));
  if (id === 'crossword' || id === 'wordsearch')
    return grid(5, 52, 14, 14, () =>
      rand() < 0.2 && id === 'crossword' ? '#0F172A' : '#FFFFFF',
    ).concat(
      Array.from({ length: 6 }, () =>
        T(
          52 + Math.floor(rand() * 5) * 14 + 7,
          14 + Math.floor(rand() * 5) * 14 + 10,
          pick(['A', 'E', 'S', 'T', 'R', 'O']),
          9,
          '#0F172A',
        ),
      ),
    );
  if (id === 'maze') {
    const out: ArtShape[] = [R(50, 14, 60, 72, '#0F172A', 4, 0.35)];
    const lines = [
      'M54,18 h52 v20 h-20 v14 h20 v30 h-52 v-20 h16',
      'M70,18 v20 h-12',
      'M88,52 v-14',
      'M74,82 v-16 h16',
    ];
    for (const d of lines) out.push({ k: 'path', d, stroke: '#A5F3FC', sw: 3, fill: 'none' });
    out.push(T(62, 76, '🧭', 10), T(98, 30, '🔑', 9), T(98, 76, '🚪', 9));
    return out;
  }
  if (id === 'wordconnect') {
    const out: ArtShape[] = [C(80, 52, 30, '#FFFFFF', 0.9)];
    const letters = ['W', 'O', 'R', 'D', 'S'];
    letters.forEach((l, k) => {
      const a = (k / letters.length) * Math.PI * 2 - Math.PI / 2;
      out.push(T(80 + Math.cos(a) * 20, 56 + Math.sin(a) * 20, l, 11, '#065F46'));
    });
    out.push({
      k: 'path',
      d: 'M80,32 L99,46 L92,69',
      stroke: '#F59E0B',
      sw: 3,
      fill: 'none',
      o: 0.8,
    });
    return out;
  }
  if (id === 'memory' || id === 'solitaire') {
    const out: ArtShape[] = [];
    for (let k = 0; k < 4; k++)
      out.push(
        R(
          46 + k * 18,
          26 + (k % 2) * 6,
          24,
          34,
          k % 2 ? '#FFFFFF' : g.colors[1],
          4,
          1,
          -12 + k * 8,
        ),
      );
    out.push(
      T(72, 50, id === 'memory' ? '🍎' : '♠', 12, '#0F172A'),
      T(108, 56, id === 'memory' ? '🍎' : '♥', 12, '#DC2626'),
    );
    return out;
  }
  if (id === 'chess' || id === 'chesspuzzles' || id === 'checkers') {
    const out = grid(
      4,
      56,
      18,
      16,
      (i) => ((i + Math.floor(i / 4)) % 2 ? '#78350F' : '#FDE68A'),
      0,
    );
    out.push(
      T(72, 33, id === 'checkers' ? '⛀' : '♞', 16, '#111827'),
      T(104, 66, id === 'checkers' ? '⛂' : id === 'chess' ? '♛' : '♚', 16, '#FFFFFF'),
    );
    return out;
  }
  if (id === 'tictactoe') {
    const X = (x: number, y: number): ArtShape => ({ k: 'path', d: `M${x - 6},${y - 6} L${x + 6},${y + 6} M${x + 6},${y - 6} L${x - 6},${y + 6}`, stroke: '#F43F5E', sw: 4 }); // prettier-ignore
    const O = (x: number, y: number) => [C(x, y, 7.5, '#0EA5E9'), C(x, y, 4, '#FFFFFF')];
    return [
      R(47, 17, 66, 66, '#FFFFFF', 7),
      ...[69, 91].flatMap((v) => [
        R(v - 1, 21, 2, 58, '#94A3B8', 1),
        R(51, v - 31, 58, 2, '#94A3B8', 1),
      ]),
      X(58, 28),
      ...O(80, 28),
      X(80, 50),
      ...O(58, 72),
      X(102, 72),
    ];
  }
  if (id === 'fourinrow' || id === 'dots') {
    const out: ArtShape[] = [R(50, 18, 60, 66, '#1D4ED8', 6, 0.85)];
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 4; c++)
        out.push(
          C(
            60 + c * 14,
            28 + r * 15,
            5.5,
            r > 1 && rand() < 0.6 ? pick(['#F43F5E', '#FACC15']) : '#FFFFFF',
          ),
        );
    return out;
  }
  if (id === 'fleet')
    return grid(4, 56, 18, 16, () => '#0EA5E9').concat([
      T(72, 34, '🚢', 11),
      T(88, 66, '💥', 11),
      C(104, 34, 4, '#FFFFFF'),
    ]);
  if (id === 'ludo' || id === 'dominoes' || id === 'rps')
    return [
      R(48, 20, 64, 64, '#FFFFFF', 8, 0.95),
      R(48, 20, 32, 32, '#EF4444', 6),
      R(80, 52, 32, 32, '#22C55E', 6),
      C(64, 68, 8, '#3B82F6'),
      C(96, 36, 8, '#FACC15'),
      T(80, 57, id === 'rps' ? '✊' : '🎲', 14),
    ];
  if (id === 'sequence' || id === 'oddone' || id === 'reaction') {
    const out: ArtShape[] = [];
    const cols = ['#EF4444', '#3B82F6', '#22C55E', '#FACC15'];
    cols.forEach((c, k) =>
      out.push(R(54 + (k % 2) * 28, 20 + Math.floor(k / 2) * 30, 24, 26, c, 8, k === 1 ? 1 : 0.85)),
    );
    if (id === 'reaction') out.push(C(80, 50, 18, '#22C55E', 1, '#FFFFFF', 3), T(80, 55, 'TAP', 9));
    return out;
  }
  if (id === 'sketch')
    return [
      R(50, 18, 60, 64, '#FFFFFF', 6),
      { k: 'path', d: 'M60,66 C70,30 90,70 100,34', stroke: '#E11D48', sw: 4, fill: 'none' },
      T(98, 74, '✏️', 12),
    ];
  if (id === 'glowworm')
    // A glowing worm curling towards an orb on a dark grid.
    return [
      ...grid(6, 44, 16, 12, (i) => ((i + Math.floor(i / 6)) % 2 ? '#0B1220' : '#111B33'), 1),
      ...[0, 1, 2, 3, 4, 5].map((k) =>
        C(52 + k * 9, 52 + (k % 2) * 4, 5 - k * 0.3, '#34D399', 1 - k * 0.1),
      ),
      C(52, 52, 5.5, '#22D3EE'),
      C(110, 30, 5, '#FDE047'),
      C(110, 30, 9, '#FACC15', 0.25),
    ];
  if (id === 'poprush')
    return [
      ...grid(3, 50, 16, 20, () => '#1E293B', 3),
      T(60, 32, '🎈', 12),
      T(100, 52, '⭐', 12),
      T(80, 72, '💣', 12),
      T(100, 32, '🎈', 12),
    ];
  if (id === 'gemswap') {
    const cols = ['#EF4444', '#F59E0B', '#22C55E', '#3B82F6', '#A855F7'];
    return [
      ...grid(5, 50, 16, 13, (i) => cols[(i * 7 + Math.floor(i / 5) * 3) % 5]!, 2),
      R(73, 28, 26, 13, '#FFFFFF', 4, 0.25),
      T(80, 92, '⇄', 10),
    ];
  }
  if (id === 'puckclash')
    // An ice table from above: two mallets, the puck and its trail.
    return [
      R(38, 24, 84, 62, '#0B2A3A', 8),
      R(41, 27, 78, 56, '#E0F7FF', 6),
      R(79.2, 27, 1.6, 56, '#38BDF8', 0, 0.7),
      { k: 'circle', x: 80, y: 55, r: 11, fill: 'none', stroke: '#38BDF8', sw: 1.4, o: 0.7 },
      R(39, 43, 4, 24, '#DB2777', 2),
      R(117, 43, 4, 24, '#0E7490', 2),
      C(74, 50, 3, '#0F172A', 0.12),
      C(80, 47, 3.4, '#0F172A', 0.25),
      C(87, 44, 4.4, '#0F172A'),
      C(58, 58, 8, '#DB2777'),
      C(58, 57, 4, '#FBCFE8'),
      C(103, 46, 8, '#0E7490'),
      C(103, 45, 4, '#A5F3FC'),
    ];
  if (id === 'roboring') {
    // Two robots, glove to glove, on a lit floor.
    const robo = (x: number, dir: 1 | -1, body: string, light: string): ArtShape[] => [
      R(x - 9, 70, 6, 12, '#1E293B', 2),
      R(x + 3, 70, 6, 12, '#1E293B', 2),
      R(x - 11, 48, 22, 23, body, 5),
      R(x - 8, 32, 16, 14, light, 5),
      R(x - 5 + dir * 2, 37, 9, 4, '#0F172A', 2),
      C(x, 59, 4, '#FDE68A'),
      R(dir > 0 ? x + 9 : x - 21, 52, 12, 5, '#1E293B', 2),
      C(x + dir * 22, 54, 5.5, light),
    ];
    return [
      R(30, 82, 100, 5, '#0F172A', 2, 0.5),
      ...robo(54, 1, '#4338CA', '#A5B4FC'),
      ...robo(106, -1, '#EA580C', '#FED7AA'),
      T(80, 44, '⚡', 12),
    ];
  }
  if (id === 'tagtitans') {
    // Two pairs in the ring, ropes behind.
    const man = (
      x: number,
      y: number,
      k: number,
      d: 1 | -1,
      body: string,
      skin: string,
      hair: string,
    ): ArtShape[] => [
      P(
        `M${x - 4 * k},${y + 16 * k} L${x - 7 * k},${y + 30 * k} M${x + 4 * k},${y + 16 * k} L${x + 8 * k},${y + 30 * k}`,
        undefined,
        '#1E293B',
        5 * k,
      ),
      R(x - 9 * k, y - 2 * k, 18 * k, 20 * k, body, 6 * k),
      P(
        `M${x + d * 6 * k},${y + 3 * k} L${x + d * 20 * k},${y + 1 * k} M${x - d * 6 * k},${y + 4 * k} L${x + d * 9 * k},${y + 11 * k}`,
        undefined,
        skin,
        5 * k,
      ),
      C(x + d * 21 * k, y + 1 * k, 4.6 * k, '#FACC15'),
      C(x + d * 10 * k, y + 11 * k, 4.2 * k, '#FACC15'),
      C(x, y - 10 * k, 7.6 * k, skin),
      P(
        `M${x - 8 * k},${y - 11 * k} L${x - 6 * k},${y - 20 * k} L${x - 1 * k},${y - 16 * k} L${x + 4 * k},${y - 21 * k} L${x + 8 * k},${y - 11 * k} Z`,
        hair,
      ),
      C(x + d * 3.4 * k, y - 9 * k, 1.3 * k, '#0F172A'),
    ];
    return [
      P('M6,88 L154,88 L148,78 L12,78 Z', '#FBBF24'),
      ...[40, 51, 62].map((y, i) => R(8, y, 144, 2, ['#38BDF8', '#FFFFFF', '#F43F5E'][i]!, 1)),
      ...man(26, 50, 0.72, 1, '#0EA5E9', '#D9A077', '#78350F'),
      ...man(134, 50, 0.72, -1, '#F97316', '#F2C29B', '#FDE047'),
      ...man(58, 52, 1.12, 1, '#0891B2', '#F2C29B', '#FDE047'),
      ...man(104, 52, 1.12, -1, '#EA580C', '#C48F68', '#57534E'),
      P(
        'M81,34 L85,44 L95,42 L88,50 L94,59 L84,56 L79,66 L77,55 L66,56 L74,49 L68,40 L78,44 Z',
        '#FFFFFF',
      ),
    ];
  }
  if (id === 'bladeduel') {
    // Two fighters, blades crossed, in front of a big sun.
    const man = (x: number, d: 1 | -1, body: string, hat: string): ArtShape[] => [
      P(`M${x},66 L${x - d * 11},86 M${x},66 L${x + d * 10},86`, undefined, '#1E1B4B', 6),
      P(`M${x - 8},44 L${x + 8},44 L${x + 9},69 L${x - 9},69 Z`, body),
      R(x - 9, 61, 18, 3, '#FDE68A', 1),
      P(`M${x + d * 3},48 L${x + d * 17},50`, undefined, body, 5.5),
      P(`M${x + d * 16},52 L${x + d * 34},20`, undefined, '#F8FAFC', 3),
      P(`M${x + d * 13},47 L${x + d * 20},52`, undefined, '#FACC15', 3),
      C(x, 36, 7, '#F2C29B'),
      P(`M${x - 13},35 L${x},23 L${x + 13},35 Z`, hat),
      C(x + d * 3.6, 38, 1.2, '#0F172A'),
    ];
    return [
      C(80, 48, 34, '#FFF1F2'),
      C(80, 48, 40, '#FFFFFF', 0.25),
      R(6, 84, 148, 6, '#C2703D', 2),
      ...man(50, 1, '#0891B2', '#EAB308'),
      ...man(110, -1, '#EA580C', '#7C2D12'),
      P(
        'M80,20 L83,28 L91,24 L86,32 L94,36 L85,37 L87,46 L80,40 L73,46 L75,37 L66,36 L74,32 L69,24 L77,28 Z',
        '#FDE047',
      ),
      ...[
        [18, 24],
        [30, 44],
        [134, 22],
        [146, 48],
        [60, 14],
        [108, 12],
      ].map(([x, y]) => C(x!, y!, 2.6, '#F9A8D4')),
    ];
  }
  if (id === 'wizardclash') {
    const mage = (x: number, d: 1 | -1, robe: string, orb: string): ArtShape[] => [
      P(`M${x - 7},48 L${x + 7},48 L${x + 14},86 L${x - 14},86 Z`, robe),
      R(x - 9, 60, 18, 3, '#FACC15', 1),
      C(x, 42, 7.5, '#F2C29B'),
      C(x + d * 3, 42, 1.3, '#0F172A'),
      P(`M${x - 14},38 L${x + 14},38 L${x + 6},34 L${x - d * 4},10 L${x - 7},34 Z`, robe),
      C(x, 32, 2, '#FACC15'),
      P(`M${x + d * 6},54 L${x + d * 19},50`, undefined, robe, 5.5),
      P(`M${x + d * 20},72 L${x + d * 20},34`, undefined, '#78350F', 2.6),
      C(x + d * 20, 31, 8, orb, 0.4),
      C(x + d * 20, 31, 4.6, orb),
    ];
    return [
      ...mage(32, 1, '#0891B2', '#FB923C'),
      ...mage(128, -1, '#C2410C', '#7DD3FC'),
      C(68, 44, 8, '#F97316'),
      C(65, 44, 5, '#FEF08A'),
      P('M60,38 L44,36 L58,44 L46,50 L62,50 Z', '#FB923C', undefined, undefined, 0.85),
      P('M92,36 L94,44 L101,48 L94,52 L92,60 L89,52 L82,48 L89,44 Z', '#E0F2FE'),
      P('M84,12 L74,28 L81,28 L77,40 L90,23 L83,23 Z', '#FDE047'),
    ];
  }
  if (id === 'tankarena') {
    // From above: two tanks, a wall, a shell that bounces.
    const tank = (x: number, y: number, d: 1 | -1, body: string, light: string): ArtShape[] => [
      R(x - 17, y - 15, 34, 7, '#292524', 3),
      R(x - 17, y + 8, 34, 7, '#292524', 3),
      R(x - 15, y - 10, 30, 20, body, 5),
      R(d > 0 ? x + 2 : x - 26, y - 3, 24, 6, '#1E293B', 2),
      C(x, y, 8, light),
      C(x, y, 5, body),
    ];
    return [
      R(8, 20, 144, 68, '#A3D977', 8),
      R(72, 20, 14, 28, '#B8733C', 2),
      R(72, 18, 14, 27, '#E2A76F', 2),
      R(100, 72, 14, 14, '#D97706', 2),
      P('M101,73 L113,85 M113,73 L101,85', undefined, '#78350F', 1.6),
      ...tank(36, 66, 1, '#0891B2', '#A5F3FC'),
      ...tank(124, 40, -1, '#EA580C', '#FED7AA'),
      P('M64,62 L92,26 L104,36', undefined, '#FFFFFF', 1.8, 0.8),
      C(64, 62, 4, '#0F172A'),
      C(64, 62, 2.4, '#FDE047'),
      C(88, 70, 5, '#475569'),
      C(88, 70, 2, '#F43F5E'),
    ];
  }
  if (id === 'skyjoust') {
    const rider = (
      x: number,
      y: number,
      d: 1 | -1,
      skin: string,
      deep: string,
      knight: string,
    ): ArtShape[] => [
      P(`M${x - d * 6},${y} Q${x - d * 26},${y + 12} ${x - d * 32},${y - 3}`, undefined, skin, 5),
      P(
        `M${x - d * 2},${y - 2} L${x - d * 26},${y - 24} L${x - d * 21},${y - 10} L${x - d * 13},${y - 9} L${x + d * 6},${y + 3} Z`,
        deep,
      ),
      P(`M${x + d * 8},${y} L${x + d * 20},${y - 10}`, undefined, skin, 7),
      R(x - 14, y - 7, 28, 15, skin, 7),
      R(d > 0 ? x + 14 : x - 32, y - 17, 18, 10, skin, 4),
      C(x + d * 22, y - 13, 1.8, '#0F172A'),
      R(x - 6, y - 22, 12, 16, knight, 4),
      C(x, y - 26, 6, '#F1F5F9'),
      R(d > 0 ? x : x - 6, y - 28, 6, 3, '#0F172A', 1),
      P(`M${x - d * 8},${y - 13} L${x + d * 40},${y - 7}`, undefined, '#FDE68A', 2.6),
    ];
    return [
      C(126, 20, 11, '#FEF9C3'),
      ...[
        [24, 84, 15],
        [44, 88, 13],
        [112, 86, 15],
        [136, 82, 14],
        [80, 92, 11],
      ].map(([x, y, r]) => C(x!, y!, r!, '#FFFFFF', 0.92)),
      ...rider(46, 44, 1, '#F472B6', '#BE185D', '#0891B2'),
      ...rider(114, 66, -1, '#34D399', '#047857', '#EA580C'),
    ];
  }
  if (id === 'fortfight') {
    const fort = (x: number, d: 1 | -1, roof: string): ArtShape[] => [
      ...[0, 1, 2].map((k) =>
        R(
          x - 21 + k * 14,
          74 - (k === 1 ? 28 : 16),
          14,
          k === 1 ? 40 : 28,
          k === 1 ? '#E7DFCF' : '#D6CBB6',
          1,
        ),
      ),
      R(x - 3, 56, 6, 9, '#475569', 3),
      P(
        `M${x - 22},58 L${x - 14},45 L${x - 6},58 Z M${x + 6},58 L${x + 14},45 L${x + 22},58 Z`,
        roof,
      ),
      P(
        `M${x - 8},44 L${x - 9},32 L${x - 4},38 L${x},29 L${x + 4},38 L${x + 9},32 L${x + 8},44 Z`,
        '#FACC15',
      ),
      P(`M${x + d * 30},84 L${x + d * 24},62`, undefined, '#92400E', 3.4),
      R(x + d * 30 - 8, 80, 16, 5, '#B45309', 2),
      C(x + d * 30 - 5, 86, 3.4, '#1E293B'),
      C(x + d * 30 + 5, 86, 3.4, '#1E293B'),
    ];
    return [
      P('M0,86 Q80,76 160,86 L160,100 L0,100 Z', '#65A30D'),
      ...fort(28, 1, '#0891B2'),
      ...fort(132, -1, '#EA580C'),
      P('M54,58 Q82,6 122,34', undefined, '#FFFFFF', 1.8, 0.75),
      C(82, 24, 5.4, '#57534E'),
      C(80.4, 22.4, 2, '#E7E5E4'),
      P(
        'M116,24 L120,30 L127,27 L123,33 L129,38 L121,37 L118,43 L116,36 L109,36 L115,32 Z',
        '#FDE047',
      ),
    ];
  }
  if (id === 'monstermash') {
    const giant = (x: number, d: 1 | -1, skin: string, dark: string, belly: string): ArtShape[] => [
      P(`M${x - d * 8},74 Q${x - d * 30},84 ${x - d * 36},68`, undefined, dark, 8),
      ...[0, 1, 2].map((k) =>
        P(
          `M${x - d * 11},${38 + k * 11} L${x - d * 21},${40 + k * 11} L${x - d * 11},${47 + k * 11} Z`,
          '#22D3EE',
        ),
      ),
      R(x - 13, 76, 11, 12, dark, 3),
      R(x + 2, 76, 11, 12, skin, 3),
      R(x - 14, 40, 28, 42, skin, 13),
      R(x - 7 + d * 3, 50, 15, 28, belly, 7),
      C(x + d * 2, 32, 12, skin),
      R(d > 0 ? x + 2 : x - 20, 29, 18, 11, skin, 4),
      R(d > 0 ? x + 6 : x - 19, 36, 13, 2.4, '#FFFFFF', 1),
      C(x + d * 5, 26, 3.4, '#FFFFFF'),
      C(x + d * 6, 26, 1.7, '#0F172A'),
      P(`M${x + d * 8},50 L${x + d * 23},45`, undefined, skin, 7),
    ];
    const home = (x: number, h: number, c: string): ArtShape[] => [
      R(x, 88 - h, 15, h, c, 1),
      P(`M${x - 2},${88 - h} L${x + 7.5},${80 - h} L${x + 17},${88 - h} Z`, '#B45309'),
      R(x + 3, 92 - h, 3.6, 4, '#FFFBEB', 0.5),
      R(x + 8.6, 92 - h, 3.6, 4, '#FFFBEB', 0.5),
    ];
    return [
      ...home(2, 24, '#FDA4AF'),
      ...home(142, 28, '#93C5FD'),
      ...home(72, 17, '#FDE68A'),
      R(0, 87, 160, 5, '#64748B', 0),
      ...giant(44, 1, '#818CF8', '#4338CA', '#E0E7FF'),
      ...giant(116, -1, '#FB923C', '#C2410C', '#FFEDD5'),
      P(
        'M80,26 L84,36 L94,33 L88,42 L95,50 L84,48 L80,58 L76,48 L65,50 L72,42 L66,33 L76,36 Z',
        '#FEF08A',
      ),
    ];
  }
  if (id === 'dodgestorm') {
    const kid = (x: number, d: 1 | -1, shirt: string, hair: string): ArtShape[] => [
      P(`M${x - 3},66 L${x - 9},84 M${x + 3},66 L${x + 10},82`, undefined, '#F8FAFC', 6),
      R(x - 9, 44, 18, 25, shirt, 6),
      T(x, 61, d > 0 ? '9' : '7', 11),
      P(
        `M${x + d * 7},49 L${x + d * 21},${d > 0 ? 36 : 47} M${x - d * 7},49 L${x - d * 15},58`,
        undefined,
        '#E7B08A',
        5,
      ),
      C(x, 35, 8.6, '#E7B08A'),
      P(`M${x - 9},34 Q${x - 8},24 ${x},24 Q${x + 9},24 ${x + 9},33 Z`, hair),
      R(x - 9, 30, 18, 3, shirt, 1),
      C(x + d * 4, 37, 1.4, '#0F172A'),
    ];
    const ball = (x: number, y: number, r: number, c: string): ArtShape[] => [
      C(x, y, r, c),
      P(`M${x - r},${y} Q${x},${y - r * 0.8} ${x + r},${y}`, undefined, '#FFFFFF', 1.6, 0.9),
    ];
    return [
      P('M4,90 L156,90 L142,72 L18,72 Z', '#FCD9A8'),
      R(79, 72, 2.4, 18, '#FFFFFF', 0),
      ...kid(34, 1, '#0891B2', '#92400E'),
      ...kid(126, -1, '#EA580C', '#27272A'),
      P('M60,40 L78,43 M58,47 L76,49', undefined, '#FFFFFF', 2, 0.7),
      ...ball(90, 46, 8.5, '#EF4444'),
      ...ball(70, 82, 5.5, '#22C55E'),
      ...ball(98, 84, 5.5, '#EAB308'),
    ];
  }
  if (id === 'tugtitans') {
    const titan = (x: number, d: 1 | -1, shirt: string, skin: string): ArtShape[] => [
      P(`M${x},66 L${x + d * 13},84 M${x - d * 3},66 L${x - d * 6},85`, undefined, '#1E293B', 9),
      P(`M${x + d * 6},68 L${x - d * 10},68 L${x - d * 20},40 L${x - d * 2},36 Z`, shirt),
      P(`M${x - d * 8},46 L${x + d * 10},53`, undefined, skin, 7),
      C(x - d * 13, 30, 9.5, skin),
      C(x - d * 9, 29, 1.5, '#0F172A'),
      R(x - d * 13 - 10, 21, 20, 4, shirt, 2),
      C(x + d * 11, 53, 4.4, '#FCD34D'),
    ];
    return [
      P('M4,92 L156,92 L146,80 L14,80 Z', '#65A30D'),
      P('M56,86 Q80,78 104,86 Q80,95 56,86 Z', '#7C4A1E'),
      P('M44,53 Q80,57 116,53', undefined, '#E7C48A', 4.5),
      P('M50,53 Q80,57 110,53', undefined, '#92541C', 1.4, 0.7),
      ...titan(34, 1, '#4F46E5', '#F2C29B'),
      ...titan(126, -1, '#EA580C', '#B97A50'),
      P('M77,54 L84,54 L85,71 L80.5,66 L76,71 Z', '#EF4444'),
    ];
  }
  if (id === 'orbitduel') {
    const ship = (x: number, y: number, a: number, body: string, light: string): ArtShape[] => {
      const at = (px: number, py: number) =>
        `${(x + px * Math.cos(a) - py * Math.sin(a)).toFixed(1)},${(y + px * Math.sin(a) + py * Math.cos(a)).toFixed(1)}`;
      return [
        P(`M${at(-8, -4)} L${at(-20, 0)} L${at(-8, 4)} Z`, '#FDE047'),
        P(`M${at(0, -4)} L${at(-12, -13)} L${at(-8, 0)} L${at(-12, 13)} L${at(0, 4)} Z`, body),
        P(`M${at(17, 0)} L${at(4, -6.5)} L${at(-9, -5)} L${at(-9, 5)} L${at(4, 6.5)} Z`, light),
        P(`M${at(9, 0)} L${at(3, -3)} L${at(0, 0)} L${at(3, 3)} Z`, '#0EA5E9'),
      ];
    };
    return [
      C(22, 20, 1.2, '#FFFFFF'),
      C(60, 12, 0.9, '#FFFFFF'),
      C(118, 16, 1.3, '#FFFFFF'),
      C(146, 40, 1, '#FFFFFF'),
      C(12, 58, 1, '#FFFFFF'),
      C(98, 88, 1.1, '#FFFFFF'),
      C(80, 50, 20, '#F97316'),
      P('M62,44 Q80,52 98,44 L99,50 Q80,58 61,50 Z', '#FDBA74', undefined, undefined, 0.8),
      P('M64,60 Q80,67 96,60', undefined, '#9A3412', 3, 0.6),
      P('M48,59 Q44,66 62,63 Q92,57 110,44 Q118,36 104,38', undefined, '#FED7AA', 3.4),
      ...ship(34, 74, -0.75, '#312E81', '#A5B4FC'),
      ...ship(126, 26, 2.4, '#9A3412', '#FDBA74'),
      P('M52,56 Q58,38 72,24', undefined, '#A5B4FC', 2, 0.8),
      C(74, 22, 3, '#FFFFFF'),
    ];
  }
  if (id === 'paintwars') {
    const kid = (x: number, d: 1 | -1, shirt: string, skin: string): ArtShape[] => [
      P(`M${x - 4},66 L${x - 9},82 M${x + 4},66 L${x + 9},82`, undefined, shirt, 6.5),
      R(x - 9, 44, 18, 24, '#F8FAFC', 6),
      R(x - 6, 52, 12, 16, shirt, 3),
      C(x, 34, 9, skin),
      P(
        `M${x - 9.5},31 Q${x - 8},21 ${x},21 Q${x + 9},21 ${x + 9.5},31 L${x + d * 17},32 L${x + d * 9},28 Z`,
        shirt,
      ),
      C(x + d * 4, 35.5, 1.5, '#0F172A'),
      P(`M${x + d * 6},52 L${x + d * 18},55`, undefined, skin, 5),
      R(d > 0 ? x + 14 : x - 34, 49, 20, 6, '#334155', 2),
      R(d > 0 ? x + 17 : x - 28, 41, 11, 9, shirt, 3),
    ];
    return [
      P('M4,92 L156,92 L146,70 L14,70 Z', '#E2E8F0'),
      P('M4,92 L80,92 Q70,86 84,82 Q72,76 82,70 L14,70 Z', '#4F46E5'),
      P('M156,92 L92,92 Q100,86 90,82 Q102,76 94,70 L146,70 Z', '#EA580C'),
      ...kid(34, 1, '#4F46E5', '#F2C29B'),
      ...kid(126, -1, '#EA580C', '#B97A50'),
      C(78, 47, 7, '#818CF8'),
      C(69, 50, 3.6, '#818CF8'),
      C(88, 56, 6, '#FB923C'),
      C(96, 53, 3.2, '#FB923C'),
      C(82, 34, 3, '#818CF8'),
      C(90, 66, 2.6, '#FB923C'),
    ];
  }
  if (id === 'headfootball') {
    const head = (
      x: number,
      y: number,
      d: 1 | -1,
      shirt: string,
      skin: string,
      hair: string,
    ): ArtShape[] => [
      P(
        `M${x - 3},${y + 24} L${x - 8},${y + 33} M${x + 3},${y + 24} L${x + d * 15},${y + 28}`,
        undefined,
        '#F8FAFC',
        5,
      ),
      R(x - 8, y + 14, 16, 13, shirt, 5),
      C(x, y, 18, skin),
      P(
        `M${x - 18},${y - 2} Q${x - 18},${y - 22} ${x},${y - 21} Q${x + 18},${y - 22} ${x + 18},${y - 4} Q${x},${y - 12} ${x - 18},${y - 2} Z`,
        hair,
      ),
      C(x + d * 8, y, 3.4, '#FFFFFF'),
      C(x + d * 9, y + 0.5, 1.9, '#0F172A'),
      P(`M${x + d * 3},${y - 6} L${x + d * 12},${y - 4}`, undefined, '#0F172A', 2),
      P(
        `M${x + d * 5},${y + 10} Q${x + d * 9},${y + 7} ${x + d * 12},${y + 9}`,
        undefined,
        '#0F172A',
        1.8,
      ),
    ];
    return [
      P('M4,92 L156,92 L146,78 L14,78 Z', '#22C55E'),
      P('M6,40 L20,40 L20,88 M6,40 L6,88', undefined, '#F8FAFC', 3),
      P('M140,40 L154,40 L154,88 M140,40 L140,88', undefined, '#F8FAFC', 3),
      ...head(46, 50, 1, '#4F46E5', '#F2C29B', '#D97706'),
      ...head(114, 50, -1, '#EA580C', '#B97A50', '#18181B'),
      P('M66,34 L74,30 M66,40 L73,38', undefined, '#FDE047', 2.4),
      C(84, 26, 10, '#FFFFFF'),
      P('M84,21 L88.8,24.5 L87,30 L81,30 L79.2,24.5 Z', '#1E293B'),
      P(
        'M84,21 L84,16 M88.8,24.5 L93.6,22.6 M87,30 L90,34.4 M81,30 L78,34.4 M79.2,24.5 L74.4,22.6',
        undefined,
        '#1E293B',
        1.5,
      ),
    ];
  }
  if (id === 'towerguard') {
    const tower = (x: number, y: number, roof: string): ArtShape[] => [
      P(`M${x - 11},${y} L${x - 8.5},${y - 24} L${x + 8.5},${y - 24} L${x + 11},${y} Z`, '#CBD5E1'),
      R(x - 11, y - 30, 22, 7, roof, 2.5),
      R(x - 2.5, y - 14, 5, 8, '#334155', 2),
    ];
    const foe = (x: number, y: number, c: string): ArtShape[] => [
      C(x, y, 6.5, c),
      C(x - 2.3, y - 1, 1.9, '#FFFFFF'),
      C(x + 2.3, y - 1, 1.9, '#FFFFFF'),
      C(x - 2, y - 0.6, 0.9, '#0F172A'),
      C(x + 2.6, y - 0.6, 0.9, '#0F172A'),
    ];
    return [
      P('M4,92 L156,92 L150,18 L10,18 Z', '#4ADE80', undefined, undefined, 0.35),
      P(
        'M6,34 L112,34 Q126,34 126,48 Q126,62 112,62 L48,62 Q36,62 36,74 L36,92',
        undefined,
        '#8A6A3B',
        17,
      ),
      P(
        'M6,34 L112,34 Q126,34 126,48 Q126,62 112,62 L48,62 Q36,62 36,74 L36,92',
        undefined,
        '#ECD6A4',
        13.5,
      ),
      ...foe(24, 34, '#16A34A'),
      ...foe(48, 33, '#DB2777'),
      ...foe(118, 45, '#7C3AED'),
      ...tower(82, 53, '#EA580C'),
      ...tower(140, 88, '#4F46E5'),
      ...tower(66, 90, '#0284C7'),
      C(97, 38, 3, '#1E293B'),
      P('M66,46 L70,53 L66,60 L62,53 Z', '#BAE6FD'),
    ];
  }
  if (id === 'armylanes') {
    const man = (x: number, y: number, d: 1 | -1, shirt: string, skin: string): ArtShape[] => [
      P(
        `M${x - 4},${y - 12} L${x - 7},${y} M${x + 4},${y - 12} L${x + 7},${y}`,
        undefined,
        '#334155',
        5,
      ),
      R(x - 7, y - 30, 14, 20, shirt, 5),
      C(x, y - 36, 7, skin),
      P(
        `M${x - 8},${y - 36} Q${x - 8},${y - 47} ${x},${y - 47} Q${x + 8},${y - 47} ${x + 8},${y - 36} Z`,
        '#CBD5E1',
      ),
      P(`M${x - d * 12},${y - 21} L${x + d * 27},${y - 21}`, undefined, '#92400E', 2.6),
      P(`M${x + d * 26},${y - 25} L${x + d * 35},${y - 21} L${x + d * 26},${y - 17} Z`, '#F1F5F9'),
      C(x + d * 6, y - 21, 3.2, skin),
      C(x + d * 3, y - 35, 1.2, '#0F172A'),
    ];
    const wall = (x: number, c: string): ArtShape[] => [
      R(x, 26, 22, 66, '#94A3B8'),
      R(x, 20, 6, 8, '#94A3B8'),
      R(x + 8, 20, 6, 8, '#94A3B8'),
      R(x + 16, 20, 6, 8, '#94A3B8'),
      R(x + 5, 66, 12, 26, c, 5),
      P(`M${x + 11},20 L${x + 11},4 L${x + 23},8 L${x + 11},12`, c, '#1E293B', 1),
    ];
    return [
      P('M4,92 L156,92 L146,76 L14,76 Z', '#65A30D'),
      R(20, 81, 120, 8, '#ECD6A4', 3),
      ...wall(2, '#4F46E5'),
      ...wall(136, '#EA580C'),
      ...man(44, 87, 1, '#4F46E5', '#F2C29B'),
      ...man(116, 87, -1, '#EA580C', '#B97A50'),
      P(
        'M80,54 L83,62 L91,60 L86,66 L92,72 L83,71 L80,79 L77,71 L68,72 L74,66 L69,60 L77,62 Z',
        '#FDE047',
      ),
    ];
  }
  if (id === 'kingdomcards') {
    const card = (x: number, y: number, back: string, inside: string): ArtShape[] => [
      R(x - 19, y - 27, 38, 54, '#FFFBEB', 5),
      R(x - 16, y - 24, 32, 48, back, 3),
      C(x, y - 2, 14, inside, 0.45),
    ];
    return [
      ...card(34, 58, '#4F46E5', '#C7D2FE'),
      P('M32,66 L32,42 L34,37 L36,42 L36,66 Z', '#F8FAFC'),
      P('M26,66 L42,66', undefined, '#FACC15', 3.4),
      P('M34,68 L34,75', undefined, '#92400E', 3),
      ...card(126, 58, '#0E7490', '#A5F3FC'),
      C(126, 54, 11, '#FACC15'),
      C(126, 54, 8, '#CFFAFE'),
      P('M126,65 L126,74', undefined, '#B45309', 3.4),
      P('M121,56 L128,48', undefined, '#FFFFFF', 2),
      R(56, 18, 48, 68, '#FFFBEB', 6),
      R(60, 22, 40, 60, '#B91C1C', 4),
      P(
        'M64,54 L68,36 L76,46 L84,34 L88,46 L98,49 L97,55 L88,57 L92,72 L70,72 L72,60 Z',
        '#FCA5A5',
      ),
      P('M73,72 L76,60 L85,60 L88,72 Z', '#FDE68A'),
      C(88, 50, 2, '#0F172A'),
      P('M95,56 L104,60 L96,63 L91,58 Z', '#FB923C'),
      P('M68,16 L70,4 L76,10 L80,1 L84,10 L90,4 L92,16 Z', '#FACC15'),
    ];
  }
  if (id === 'hexempire') {
    const hex = (c: number, r: number, [top, side]: readonly [string, string]): ArtShape[] => {
      const x = 26 + c * 27 + (r % 2) * 13.5;
      const y = 24 + r * 22;
      const six = (d: number) =>
        `M${x},${y - 14 + d} L${x + 12.4},${y - 7 + d} L${x + 12.4},${y + 7 + d} L${x},${y + 14 + d} L${x - 12.4},${y + 7 + d} L${x - 12.4},${y - 7 + d} Z`;
      return [P(six(4), side), P(six(0), top)];
    };
    const blue = ['#818CF8', '#3730A3'] as const;
    const red = ['#FB923C', '#9A3412'] as const;
    const free = ['#D9E8C0', '#7F9B5C'] as const;
    const castle = (x: number, y: number, c: string): ArtShape[] => [
      R(x - 9, y - 9, 18, 13, '#F1F5F9'),
      P(
        `M${x - 11},${y - 8} L${x - 7},${y - 18} L${x - 3},${y - 8} Z M${x + 3},${y - 8} L${x + 7},${y - 18} L${x + 11},${y - 8} Z`,
        c,
      ),
      R(x - 2.5, y - 3, 5, 7, '#1E293B', 2),
    ];
    const map = ['bbffr', 'bbfrr', 'bfffr', 'bfrr'];
    return [
      ...map.flatMap((row, r) =>
        [...row].flatMap((q, c) => hex(c, r, q === 'b' ? blue : q === 'r' ? red : free)),
      ),
      ...castle(39.5, 49, '#4F46E5'),
      ...castle(120.5, 49, '#DC2626'),
      P('M74,24 L80,14 L86,24 Z', '#64748B'),
      P('M77.6,18 L80,14 L82.4,18 Z', '#FFFFFF'),
      P('M56,68 L92,68 M85,61 L93,68 L85,75', undefined, '#FFFFFF', 4),
    ];
  }
  if (id === 'kitchenrush') {
    const cook = (x: number, d: 1 | -1, c: string, skin: string): ArtShape[] => [
      P(`M${x - 11},92 L${x - 9},58 Q${x},52 ${x + 9},58 L${x + 11},92 Z`, '#F8FAFC'),
      R(x - 7, 64, 14, 28, c, 3),
      C(x, 45, 10.5, skin),
      R(x - 10, 33, 20, 7, c, 2),
      C(x - 6, 27, 6.5, '#FFFFFF'),
      C(x + 1, 23, 7.5, '#FFFFFF'),
      C(x + 7, 27, 6, '#FFFFFF'),
      C(x + d * 4, 45, 1.6, '#0F172A'),
      P(`M${x + d * 8},63 L${x + d * 23},66`, undefined, '#F8FAFC', 6),
      C(x + d * 25, 66, 3.6, skin),
    ];
    return [
      R(4, 78, 152, 14, '#92400E', 3),
      ...cook(34, 1, '#4F46E5', '#F2C29B'),
      ...cook(126, -1, '#EA580C', '#B97A50'),
      R(56, 74, 48, 8, '#F8FAFC', 4),
      P('M61,72 L99,72 Q99,64 95,64 L65,64 Q61,64 61,72 Z', '#D97706'),
      R(60, 58, 40, 8, '#78350F', 4),
      P('M59,58 Q64,64 69,58 Q74,64 80,58 Q86,64 91,58 Q96,64 101,58 L99,54 L61,54 Z', '#4ADE80'),
      R(62, 50, 36, 5, '#EF4444', 2),
      P('M60,50 Q60,30 80,30 Q100,30 100,50 Z', '#F59E0B'),
      C(72, 40, 1.4, '#FEF3C7'),
      C(80, 36, 1.4, '#FEF3C7'),
      C(88, 41, 1.4, '#FEF3C7'),
      P('M80,4 L83,12 L91,12 L85,17 L87,25 L80,20 L73,25 L75,17 L69,12 L77,12 Z', '#FACC15'),
      P('M54,14 L56,19 L61,19 L57,22 L59,27 L54,24 L49,27 L51,22 L47,19 L52,19 Z', '#FACC15'),
      P(
        'M106,14 L108,19 L113,19 L109,22 L111,27 L106,24 L101,27 L103,22 L99,19 L104,19 Z',
        '#FACC15',
      ),
    ];
  }
  if (id === 'escaperooms') {
    return [
      R(10, 74, 140, 18, '#B45309', 3),
      R(56, 10, 48, 76, '#3F2A14', 4),
      R(61, 15, 38, 71, '#FEF9C3'),
      P('M99,15 L118,8 L118,92 L99,86 Z', '#B45309'),
      C(103, 52, 2.2, '#FACC15'),
      P('M80,30 L66,86 L94,86 Z', '#FDE68A', undefined, undefined, 0.8),
      R(14, 20, 34, 24, '#FFFBEB', 3),
      C(22, 32, 4.4, '#EF4444'),
      P('M31,27 L36,36 L26,36 Z', '#3B82F6'),
      R(38, 27.6, 8, 8, '#22C55E', 1),
      R(16, 60, 34, 24, '#B45309', 3),
      P('M16,62 Q16,50 24,50 L42,50 Q50,50 50,62 Z', '#D6904A'),
      R(29, 60, 8, 9, '#FACC15', 2),
      C(134, 32, 10, '#FACC15'),
      C(134, 32, 4.5, '#7C3AED'),
      R(131.5, 40, 5, 30, '#FACC15', 1),
      R(136, 56, 8, 4.6, '#FACC15', 1),
      R(136, 63, 6, 4.6, '#FACC15', 1),
    ];
  }
  if (id === 'shadowheist') {
    return [
      R(4, 82, 152, 10, '#0F172A', 2),
      P('M138,34 L54,18 L46,92 L104,92 Z', '#FEF08A', undefined, undefined, 0.4),
      R(66, 62, 28, 22, '#E2E8F0', 2),
      R(62, 58, 36, 6, '#F8FAFC', 2),
      P('M66,56 L62,34 L72,43 L80,26 L88,43 L98,34 L94,56 Z', '#FACC15'),
      C(72, 51, 2.2, '#EF4444'),
      C(80, 51, 2.2, '#38BDF8'),
      C(88, 51, 2.2, '#EF4444'),
      // The thief, on tiptoe.
      P('M22,70 L16,88 M32,70 L40,88', undefined, '#18181B', 7),
      P('M17,72 L20,48 Q29,42 37,50 L37,72 Z', '#27272A'),
      C(32, 36, 10.5, '#F2C29B'),
      P('M21,37 Q20,23 33,24 Q43,25 43,33 L30,33 L29,41 Z', '#27272A'),
      R(28, 32, 15, 7, '#4F46E5', 2),
      C(34, 35.4, 1.7, '#FFFFFF'),
      C(40, 35.4, 1.7, '#FFFFFF'),
      P('M35,54 L50,50', undefined, '#27272A', 6),
      C(52, 49, 3.6, '#4F46E5'),
      C(12, 56, 10, '#B45309'),
      // The guard with the lamp.
      P('M134,70 L130,90 M144,70 L148,90', undefined, '#1E293B', 7),
      R(129, 42, 20, 30, '#1D4ED8', 6),
      C(139, 32, 9.5, '#B97A50'),
      P('M129,29 Q130,18 140,18 Q149,18 149,29 L126,30 Z', '#1E3A8A'),
      C(134, 33, 1.4, '#0F172A'),
      R(120, 46, 14, 6, '#334155', 2),
    ];
  }
  if (id === 'beatstage') {
    const lane = ['#F43F5E', '#22D3EE', '#A3E635', '#FACC15'];
    const kid = (x: number, d: 1 | -1, c: string, skin: string, hair: string): ArtShape[] => [
      P(`M${x - 4},68 L${x - 9},88 M${x + 4},68 L${x + 10},86`, undefined, '#F8FAFC', 6),
      R(x - 8, 44, 16, 26, c, 6),
      P(`M${x - 6},50 L${x - 18},38 M${x + 6},50 L${x + 17},32`, undefined, c, 5),
      C(x - 19, 37, 3.4, skin),
      C(x + 18, 31, 3.4, skin),
      C(x, 33, 9.5, skin),
      P(
        `M${x - 10},33 Q${x - 10},20 ${x},21 Q${x + 10},20 ${x + 10},33 L${x + 6},28 L${x - 6},28 Z`,
        hair,
      ),
      P(`M${x - 10},33 Q${x},14 ${x + 10},33`, undefined, '#0F172A', 2.4),
      C(x - d * 9, 34, 3.6, '#FACC15'),
      C(x + d * 4, 34, 1.4, '#0F172A'),
    ];
    return [
      P('M30,0 L42,0 L70,92 L10,92 Z', '#F43F5E', undefined, undefined, 0.2),
      P('M118,0 L130,0 L150,92 L92,92 Z', '#22D3EE', undefined, undefined, 0.2),
      R(4, 84, 152, 8, '#4C1D95', 3),
      R(52, 6, 56, 84, '#0B0724', 5),
      ...lane.flatMap((c, n) => [
        R(54.4 + n * 13, 8, 12, 80, c, 2, 0.16),
        C(60.4 + n * 13, 78, 4.6, 'none', undefined, c, 1.8),
      ]),
      R(55, 52, 11, 7, '#F43F5E', 3.5),
      R(68, 24, 11, 7, '#22D3EE', 3.5),
      R(81, 38, 11, 7, '#A3E635', 3.5),
      R(94, 64, 11, 7, '#FACC15', 3.5),
      R(94, 14, 11, 7, '#FACC15', 3.5),
      ...kid(26, 1, '#4F46E5', '#F2C29B', '#DB2777'),
      ...kid(134, -1, '#EA580C', '#B97A50', '#18181B'),
    ];
  }
  if (id === 'gridrivals') {
    // Three cars side by side out of a chequered start.
    const car = (x: number, y: number, body: string, light: string): ArtShape[] => [
      R(x - 15, y - 9, 8, 4, '#0F172A', 1.5),
      R(x + 6, y - 9, 8, 4, '#0F172A', 1.5),
      R(x - 15, y + 5, 8, 4, '#0F172A', 1.5),
      R(x + 6, y + 5, 8, 4, '#0F172A', 1.5),
      R(x - 18, y - 6, 36, 12, body, 6),
      R(x - 5, y - 4, 11, 8, light, 3),
      R(x - 20, y - 7, 4, 14, light, 1.5),
    ];
    return [
      R(8, 20, 144, 62, '#334155', 10),
      ...[0, 1, 2, 3, 4, 5].flatMap((k) => [
        R(24, 21 + k * 10, 5, 10, k % 2 ? '#F8FAFC' : '#0F172A'),
        R(29, 21 + k * 10, 5, 10, k % 2 ? '#0F172A' : '#F8FAFC'),
      ]),
      R(44, 40, 14, 2, '#F8FAFC', 1, 0.6),
      R(44, 61, 14, 2, '#F8FAFC', 1, 0.6),
      ...car(118, 32, '#F59E0B', '#FEF3C7'),
      ...car(94, 51, '#0EA5E9', '#E0F2FE'),
      ...car(72, 70, '#E11D48', '#FFE4E6'),
      C(136, 62, 5, '#5EEAD4'),
      C(136, 62, 2.4, '#F0FDFA'),
    ];
  }
  if (id === 'lastbot') {
    // Three hover bots on a glowing disc in space.
    const bot = (x: number, y: number, body: string, light: string): ArtShape[] => [
      C(x, y + 5, 12, '#020617', 0.35),
      C(x, y, 12, body),
      C(x, y - 2, 8, light),
      R(x - 6, y - 5, 12, 5, '#0F172A', 2.5),
      C(x - 2.6, y - 2.5, 1.2, '#FDE68A'),
      C(x + 2.6, y - 2.5, 1.2, '#FDE68A'),
    ];
    return [
      C(80, 56, 44, '#22D3EE', 0.3),
      C(80, 56, 39, '#4C1D95'),
      C(80, 54, 36, '#8B5CF6'),
      C(80, 54, 21, '#C4B5FD', 0.35),
      ...bot(63, 48, '#0891B2', '#A5F3FC'),
      ...bot(92, 66, '#EA580C', '#FED7AA'),
      ...bot(127, 34, '#BE185D', '#FBCFE8'),
      T(82, 42, '💥', 13),
    ];
  }
  if (id === 'penalty')
    return [
      {
        k: 'path',
        d: 'M40,30 L120,30 L120,74 M40,30 L40,74',
        stroke: '#FFFFFF',
        sw: 3,
        fill: 'none',
      },
      ...[0, 1, 2, 3].map((k) => ({
        k: 'path' as const,
        d: `M${50 + k * 20},30 L${50 + k * 20},74`,
        stroke: '#FFFFFF',
        sw: 0.6,
        o: 0.5,
      })),
      T(100, 44, '🧤', 12),
      C(70, 86, 7, '#FFFFFF'),
      T(70, 90, '⚽', 11),
    ];
  if (id === 'superover')
    return [
      R(66, 14, 28, 78, '#D9C08A', 4),
      R(70, 18, 20, 4, '#FFFFFF', 1, 0.8),
      R(70, 84, 20, 4, '#FFFFFF', 1, 0.8),
      T(80, 44, '🔴', 9),
      T(80, 80, '🏏', 14),
      T(118, 34, '6', 18, '#FDE047'),
    ];
  if (id === 'dragrace')
    return [
      R(20, 64, 120, 14, '#1F2937', 2),
      R(20, 82, 120, 14, '#1F2937', 2),
      { k: 'path', d: 'M20,80 L140,80', stroke: '#F8FAFC', sw: 1, o: 0.6 },
      T(64, 75, '🏎️', 12),
      T(44, 93, '🚙', 11),
      T(132, 75, '🏁', 10),
      C(70, 32, 6, '#EF4444'),
      C(86, 32, 6, '#EF4444'),
      C(102, 32, 6, '#22C55E'),
    ];
  if (id === 'flip')
    return [
      ...grid(5, 50, 14, 14, () => '#166534', 1.5),
      C(71, 35, 5.5, '#0F172A'),
      C(85, 35, 5.5, '#F8FAFC'),
      C(71, 49, 5.5, '#F8FAFC'),
      C(85, 49, 5.5, '#0F172A'),
      C(99, 49, 5.5, '#0F172A'),
      T(118, 24, '↻', 12),
    ];
  if (id === 'seedsow')
    return [
      R(24, 30, 112, 44, '#78350F', 14),
      R(28, 36, 14, 32, '#451A03', 7),
      R(118, 36, 14, 32, '#451A03', 7),
      ...[0, 1, 2, 3, 4].flatMap((k) => [
        C(54 + k * 13, 44, 5, '#92400E'),
        C(54 + k * 13, 60, 5, '#92400E'),
      ]),
      ...[0, 1, 2].map((k) => C(52 + k * 2, 59 + (k % 2) * 2, 1.3, '#FDE68A')),
    ];
  if (id === 'flood') {
    const cols = ['#EF4444', '#F59E0B', '#22C55E', '#3B82F6', '#A855F7'];
    return grid(
      6,
      46,
      14,
      11,
      (i) =>
        i % 6 < 3 - Math.floor(i / 6) / 2 ? '#3B82F6' : cols[(i * 5 + Math.floor(i / 6)) % 5]!,
      0.5,
    );
  }
  if (id === 'quiz')
    // Quiz arena: a stage with three podium blocks, a big question bubble and the three formats.
    return [
      R(34, 66, 28, 18, '#C0C7D4', 3),
      R(66, 56, 28, 28, '#FBBF24', 3),
      R(98, 72, 28, 12, '#D97706', 3),
      T(48, 79, '2', 9, '#334155'),
      T(80, 74, '1', 11, '#78350F'),
      T(112, 81, '3', 8, '#FFFFFF'),
      R(54, 12, 52, 30, '#FFFFFF', 10),
      { k: 'path', d: 'M74,42 L80,50 L86,42 Z', fill: '#FFFFFF' },
      T(80, 34, '?', 20, '#6D28D9'),
      T(28, 30, '⏱️', 11),
      T(132, 30, '❤️', 11),
      T(132, 54, '🎯', 10),
    ];
  if (g.category === 'trivia' || g.room === 'trivia' || id === 'vocab' || id === 'quickmath') {
    const out: ArtShape[] = [
      R(46, 16, 68, 20, '#FFFFFF', 6),
      T(80, 30, id === 'quickmath' ? '7 × 8 = ?' : '?', 11, '#6D28D9'),
    ];
    for (let k = 0; k < 4; k++)
      out.push(
        R(
          46 + (k % 2) * 36,
          42 + Math.floor(k / 2) * 20,
          32,
          16,
          k === 2 ? '#22C55E' : '#FFFFFF',
          5,
          k === 2 ? 1 : 0.85,
        ),
      );
    return out;
  }
  if (id === 'scramble' || id === 'scramblebattle' || id === 'wordchain' || id === 'wordguess')
    return ['L', 'E', 'T', 'T', 'E', 'R']
      .map((l, k) => R(42 + k * 13, 40 + (k % 2 ? -5 : 5), 12, 14, '#FFFFFF', 3))
      .concat(
        ['L', 'E', 'T', 'T', 'E', 'R'].map((l, k) =>
          T(48 + k * 13, 51 + (k % 2 ? -5 : 5), l, 9, '#0F172A'),
        ),
      );
  if (id === 'numberguess')
    return [
      C(80, 50, 26, '#FFFFFF', 0.95),
      T(80, 56, '?', 22, g.colors[0]),
      T(56, 28, '↑', 12),
      T(104, 78, '↓', 12),
    ];
  // Team games and anything else: chat bubbles with faces.
  return [
    R(46, 22, 44, 26, '#FFFFFF', 8),
    R(70, 54, 44, 26, '#FFFFFF', 8, 0.9),
    T(60, 40, '🙂', 11),
    T(98, 72, '😄', 11),
    T(76, 40, '…', 11, '#64748B'),
  ];
}

/** Everything a card picture is made of: pattern, glow and the game's motif. */
export function gameArt(game: HubGame | string): ArtShape[] {
  const g = typeof game === 'string' ? HUB_GAMES.find((x) => x.id === game) : game;
  if (!g) return [];
  const { back, front } = gameArtSplit(g);
  return [...back, ...front];
}

/** The same in two parts: the wall, and what stands in front of it (games-art-3d.ts). */
export function gameArtSplit(g: HubGame): { back: ArtShape[]; front: ArtShape[] } {
  const seed = [...g.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const look = CATEGORY_LOOKS[g.category];
  return {
    back: [...patternShapes(look, seed), C(80, 50, 46, look.accent, 0.18)],
    front: motif(g, seed),
  };
}

/** "Beginner – Impossible" style label for a card. */
export const LEVELS_LABEL = 'Beginner → Impossible';
