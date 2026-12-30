/**
 * The 3D look of the card art, the result and the badges (docs/games-hub.md → Look): the same flat
 * shapes, given a side and a shadow. No picture is loaded and no 3D engine is needed.
 */
import { gameArtSplit, type ArtShape } from './games-art.js';
import type { HubGame } from './games-hub.js';

/** A colour towards black (k < 0) or white (k > 0). Anything that is not #rgb or #rrggbb stays. */
export function artShade(color: string, k: number): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color);
  if (!m) return color;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  const to = k < 0 ? 0 : 255;
  return `#${[0, 2, 4]
    .map((i) => {
      const v = parseInt(h.slice(i, i + 2), 16);
      return Math.round(v + (to - v) * Math.abs(k))
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;
}

/** The side of a thing: its own outline, darker. Shapes one can see through have none. */
function side(s: ArtShape): ArtShape | null {
  if ((s.o ?? 1) < 0.75) return null;
  const dark = (c: string | undefined) => (c && c !== 'none' ? artShade(c, -0.5) : c);
  if (s.k === 'text') return { ...s, fill: artShade(s.fill ?? '#FFFFFF', -0.55) };
  if (s.k === 'rect') return { ...s, fill: dark(s.fill)! };
  return { ...s, fill: dark(s.fill), stroke: dark(s.stroke) } as ArtShape;
}

export interface Art3d {
  /** The wall behind. */
  back: ArtShape[];
  /** The sides, to draw once per step of `depth` below the front. */
  side: ArtShape[];
  front: ArtShape[];
  /** How far down each copy of the sides goes, deepest first (in the art's own units). */
  depth: readonly number[];
}

export function gameArt3d(game: HubGame): Art3d {
  const { back, front } = gameArtSplit(game);
  // A road or a field fills the whole card: it has no side to show.
  const things = front.filter((s) => !(s.k === 'rect' && s.w >= 150));
  return { back, side: solid(things), front, depth: [3, 1.5] };
}
const solid = (l: ArtShape[]) => l.map(side).filter((s): s is ArtShape => !!s);

export type Outcome = 'win' | 'loss' | 'draw';
export interface Prize {
  shapes: ArtShape[];
  side: ArtShape[];
  /** Light behind it. */
  glow: string;
}
const path = (d: string, fill: string, o?: number): ArtShape => ({ k: 'path', d, fill, o });
const disc = (x: number, y: number, r: number, fill: string, o?: number): ArtShape => ({ k: 'circle', x, y, r, fill, o }); // prettier-ignore

/** What stands on the result card, in a box of 120 × 120: a cup, a medal, two coins. */
export function prizeArt(outcome: Outcome): Prize {
  if (outcome === 'win') {
    const cup = [
      // Handles, then the bowl in three tones, so that it looks round.
      path('M30,24 C6,22 8,58 40,62 L40,54 C20,50 18,32 32,33 Z', '#D97706'),
      path('M90,24 C114,22 112,58 80,62 L80,54 C100,50 102,32 88,33 Z', '#B45309'),
      path('M28,14 H92 C92,52 82,72 60,74 C38,72 28,52 28,14 Z', '#F59E0B'),
      path('M28,14 H56 C54,40 54,62 58,74 C38,72 28,52 28,14 Z', '#FBBF24'),
      path('M36,18 H46 C45,38 46,52 50,64 C40,56 36,40 36,18 Z', '#FEF3C7', 0.9),
      path('M54,72 H66 L68,90 H52 Z', '#D97706'),
      path('M54,72 H59 L58,90 H52 Z', '#FBBF24'),
      path('M40,90 H80 L84,100 H36 Z', '#F59E0B'),
      path('M32,100 H88 V112 H32 Z', '#7C2D12'),
      path('M32,100 H88 V103 H32 Z', '#C2410C'),
    ];
    return {
      side: solid(cup),
      shapes: [...cup, path('M60,26 L64,36 L75,37 L67,44 L70,55 L60,49 L50,55 L53,44 L45,37 L56,36 Z', '#FFFBEB')], // prettier-ignore
      glow: '#FBBF24',
    };
  }
  if (outcome === 'draw') {
    const coins = [disc(42, 58, 32, '#0EA5E9'), disc(78, 62, 32, '#8B5CF6')];
    return {
      side: solid(coins),
      shapes: [
        coins[0]!,
        disc(42, 58, 25, '#38BDF8'),
        path('M20,46 A25,25 0 0 1 46,33 L44,40 A18,18 0 0 0 26,50 Z', '#E0F2FE', 0.85),
        coins[1]!,
        disc(78, 62, 25, '#A78BFA'),
        path('M56,50 A25,25 0 0 1 82,37 L80,44 A18,18 0 0 0 62,54 Z', '#EDE9FE', 0.85),
        path('M68,55 H88 V60 H68 Z M68,65 H88 V70 H68 Z', '#FFFFFF'),
      ],
      glow: '#A78BFA',
    };
  }
  const medal = [
    path('M34,4 H54 L66,44 H50 Z', '#4F46E5'),
    path('M86,4 H66 L54,44 H70 Z', '#6366F1'),
    disc(60, 70, 34, '#94A3B8'),
  ];
  return {
    side: solid(medal),
    shapes: [
      ...medal,
      disc(60, 70, 27, '#CBD5E1'),
      path('M37,58 A27,27 0 0 1 64,43 L62,50 A20,20 0 0 0 43,62 Z', '#FFFFFF', 0.9),
      { k: 'path', d: 'M48,71 L57,80 L74,60', fill: 'none', stroke: '#475569', sw: 7 },
    ],
    glow: '#818CF8',
  };
}

/** The rim, face and shine of a badge's medallion. The same badge always has the same colours. */
export function medalTone(id: string): { rim: string; face: string; light: string } {
  const tones = [
    ['#B45309', '#F59E0B'],
    ['#4338CA', '#818CF8'],
    ['#0F766E', '#2DD4BF'],
    ['#BE185D', '#F472B6'],
    ['#0369A1', '#38BDF8'],
    ['#6D28D9', '#A78BFA'],
  ] as const;
  const [rim, face] =
    tones[[...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % tones.length]!;
  return { rim, face, light: artShade(face, 0.6) };
}

/** The short line on a card: how many can play and how it is drawn. Live boards are flat. */
export function cardLabel(g: HubGame): string {
  const { min, max } = g.players;
  const many = max > 1 && g.modes.some((m) => m === 'two' || m === 'group' || m === 'teams');
  return `${many ? `👥 ${min === max ? max : `${min}–${max}`}` : 'Solo'} · ${g.room === 'live' ? 'Live' : '3D'}`;
}
