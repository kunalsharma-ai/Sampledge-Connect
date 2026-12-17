import { z } from 'zod';

// ─── Text & Status Studio (docs/text-studio.md) ───────────────────────────────
//
// One design model for creative text: a canvas (aspect, background, particles) holding up to
// 24 layers (text, emoji/sticker, shape). Every layer has its own font, weight, colour fill
// (solid, gradient, metallic, neon...), outline, shadow, glow, 3D depth, text box, curve, and an
// entrance / continuous / exit animation with timing controls. Statuses carry a design
// (NetworkStatus.design); web, phone and exports all draw it with @sampledge/text-studio, so
// what you see in the editor is what viewers see and what PNG/JPG/GIF/MP4 files contain.
//
// Everything here is data: the renderer turns animation keyframes into frames. Fonts are
// OFL/Apache web fonts served from /fonts/studio/ and loaded only when a design uses them.
// Console admins narrow fonts and animations per plan or workspace through entitlements
// (choices `studioFonts`, `studioAnimations`), and the server refuses designs that use
// anything the poster's plan leaves out.

// ─── canvas sizes ─────────────────────────────────────────────────────────────

export const STUDIO_ASPECTS = ['9:16', '1:1', '4:5', '16:9', 'custom'] as const;
export type StudioAspect = (typeof STUDIO_ASPECTS)[number];
/** Logical canvas width; heights follow the aspect. Exports scale from this. */
export const STUDIO_WIDTH = 1080;
export const STUDIO_ASPECT_INFO: Record<
  Exclude<StudioAspect, 'custom'>,
  { label: string; use: string; w: number; h: number }
> = {
  '9:16': { label: 'Story 9:16', use: 'Stories and status', w: 1080, h: 1920 },
  '1:1': { label: 'Square 1:1', use: 'Square posts', w: 1080, h: 1080 },
  '4:5': { label: 'Portrait 4:5', use: 'Portrait posts', w: 1080, h: 1350 },
  '16:9': { label: 'Landscape 16:9', use: 'Video and banners', w: 1920, h: 1080 },
};
export function studioSize(d: Pick<StudioDesign, 'aspect' | 'w' | 'h'>): { w: number; h: number } {
  if (d.aspect === 'custom')
    return { w: clampInt(d.w ?? 1080, 320, 2160), h: clampInt(d.h ?? 1080, 320, 3840) };
  const a = STUDIO_ASPECT_INFO[d.aspect];
  return { w: a.w, h: a.h };
}
const clampInt = (n: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, n)));

// ─── fonts ────────────────────────────────────────────────────────────────────

export const STUDIO_FONT_CATEGORIES = [
  'modern',
  'elegant',
  'bold',
  'handwritten',
  'fun',
  'mono',
] as const;
export type StudioFontCategory = (typeof STUDIO_FONT_CATEGORIES)[number];
export const STUDIO_FONT_CATEGORY_LABELS: Record<StudioFontCategory, string> = {
  modern: 'Modern',
  elegant: 'Elegant',
  bold: 'Bold & display',
  handwritten: 'Handwritten',
  fun: 'Fun & retro',
  mono: 'Typewriter',
};

export interface StudioFont {
  id: string;
  label: string;
  /** CSS family name the renderer registers (prefixed so it never clashes with app fonts). */
  family: string;
  category: StudioFontCategory;
  /** Weights shipped (300-900); italic weights end in `i`. File: /fonts/studio/<id>-<w>.woff2 */
  files: readonly string[];
  /** Fallback stack while loading or offline. */
  fallback: string;
}

const F = (
  id: string,
  label: string,
  category: StudioFontCategory,
  files: string,
  fallback: string,
): StudioFont => ({ id, label, family: `sc-${id}`, category, files: files.split(' '), fallback });
const SANS = 'system-ui, sans-serif';
const SERIF = 'Georgia, serif';
const HAND = 'cursive';
const MONO = 'ui-monospace, monospace';

export const STUDIO_FONTS: readonly StudioFont[] = [
  F('inter', 'Inter', 'modern', '300 400 400i 500 600 700 700i 800 900', SANS),
  F('poppins', 'Poppins', 'modern', '300 400 400i 500 600 700 700i 800 900', SANS),
  F('montserrat', 'Montserrat', 'modern', '300 400 400i 500 600 700 700i 800 900', SANS),
  F('outfit', 'Outfit', 'modern', '300 400 500 600 700 800 900', SANS),
  F('dm-sans', 'DM Sans', 'modern', '300 400 400i 500 600 700 700i 800 900', SANS),
  F('space-grotesk', 'Space Grotesk', 'modern', '300 400 500 600 700', SANS),
  F('playfair-display', 'Playfair', 'elegant', '400 400i 500 600 700 700i 800 900', SERIF),
  F('lora', 'Lora', 'elegant', '400 400i 500 600 700 700i', SERIF),
  F('cormorant-garamond', 'Cormorant', 'elegant', '300 400 400i 500 600 700 700i', SERIF),
  F('dm-serif-display', 'DM Serif', 'elegant', '400 400i', SERIF),
  F('cinzel', 'Cinzel', 'elegant', '400 500 600 700 800 900', SERIF),
  F('abril-fatface', 'Abril', 'elegant', '400', SERIF),
  F('bebas-neue', 'Bebas', 'bold', '400', SANS),
  F('anton', 'Anton', 'bold', '400', SANS),
  F('archivo-black', 'Archivo Black', 'bold', '400', SANS),
  F('oswald', 'Oswald', 'bold', '300 400 500 600 700', SANS),
  F('bungee', 'Bungee', 'bold', '400', SANS),
  F('pacifico', 'Pacifico', 'handwritten', '400', HAND),
  F('dancing-script', 'Dancing', 'handwritten', '400 500 600 700', HAND),
  F('caveat', 'Caveat', 'handwritten', '400 500 600 700', HAND),
  F('permanent-marker', 'Marker', 'handwritten', '400', HAND),
  F('satisfy', 'Satisfy', 'handwritten', '400', HAND),
  F('lobster', 'Lobster', 'handwritten', '400', HAND),
  F('great-vibes', 'Great Vibes', 'handwritten', '400', HAND),
  F('fredoka', 'Fredoka', 'fun', '300 400 500 600 700', SANS),
  F('righteous', 'Righteous', 'fun', '400', SANS),
  F('bangers', 'Bangers', 'fun', '400', SANS),
  F('audiowide', 'Audiowide', 'fun', '400', SANS),
  F('monoton', 'Monoton', 'fun', '400', SANS),
  F('press-start-2p', 'Pixel', 'fun', '400', MONO),
  F('rubik-glitch', 'Glitch', 'fun', '400', SANS),
  F('jetbrains-mono', 'JetBrains Mono', 'mono', '300 400 400i 500 600 700 700i 800', MONO),
  F('space-mono', 'Space Mono', 'mono', '400 400i 700 700i', MONO),
];
export const STUDIO_FONT_IDS = STUDIO_FONTS.map((f) => f.id);
const FONT_BY_ID = new Map(STUDIO_FONTS.map((f) => [f.id, f]));
export const studioFont = (id: string): StudioFont => FONT_BY_ID.get(id) ?? STUDIO_FONTS[0]!;

/** The shipped file closest to the asked weight/style, e.g. `poppins-700i`. */
export function studioFontFile(id: string, weight: number, italic: boolean): string {
  const f = studioFont(id);
  const pick = (it: boolean) =>
    f.files
      .filter((x) => x.endsWith('i') === it)
      .map((x) => Number.parseInt(x, 10))
      .sort((a, b) => Math.abs(a - weight) - Math.abs(b - weight))[0];
  const w = (italic ? pick(true) : undefined) ?? pick(false) ?? 400;
  const it = italic && f.files.includes(`${w}i`);
  return `${f.id}-${w}${it ? 'i' : ''}`;
}

// ─── colours ──────────────────────────────────────────────────────────────────

const HEX = z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/, 'a #RRGGBB colour');

/** A fill for text, boxes and backgrounds. `none` = transparent (outline-only text). */
export const StudioFillSchema = z.discriminatedUnion('k', [
  z.object({ k: z.literal('none') }),
  z.object({ k: z.literal('solid'), c: HEX }),
  z.object({
    k: z.literal('grad'),
    stops: z.array(HEX).min(2).max(8),
    /** Degrees, 0 = left to right. */
    angle: z.number().min(0).max(360).default(90),
    /** Radial instead of linear. */
    radial: z.boolean().default(false),
  }),
]);
export type StudioFill = z.infer<typeof StudioFillSchema>;

export const STUDIO_COLOR_GROUPS = ['basic', 'pastel', 'neon', 'dark'] as const;
export type StudioColorGroup = (typeof STUDIO_COLOR_GROUPS)[number];
export const STUDIO_COLORS: Record<StudioColorGroup, readonly string[]> = {
  basic: [
    '#FFFFFF',
    '#000000',
    '#F43F5E',
    '#F97316',
    '#F59E0B',
    '#EAB308',
    '#22C55E',
    '#10B981',
    '#14B8A6',
    '#06B6D4',
    '#0EA5E9',
    '#3B82F6',
    '#6366F1',
    '#8B5CF6',
    '#A855F7',
    '#D946EF',
    '#EC4899',
    '#78716C',
  ],
  pastel: [
    '#FECDD3',
    '#FED7AA',
    '#FEF08A',
    '#D9F99D',
    '#BBF7D0',
    '#A7F3D0',
    '#99F6E4',
    '#BAE6FD',
    '#BFDBFE',
    '#C7D2FE',
    '#DDD6FE',
    '#F5D0FE',
    '#FBCFE8',
    '#F5F5F4',
  ],
  neon: [
    '#39FF14',
    '#00FFF0',
    '#00E5FF',
    '#FF00E6',
    '#FF2079',
    '#FFF000',
    '#FF6B00',
    '#B026FF',
    '#7DF9FF',
    '#CCFF00',
  ],
  dark: [
    '#0F172A',
    '#1E293B',
    '#111827',
    '#1F2937',
    '#3F0D12',
    '#3B0764',
    '#052E16',
    '#082F49',
    '#422006',
    '#18181B',
  ],
};

export const STUDIO_FILL_GROUPS = [
  'two',
  'three',
  'multi',
  'rainbow',
  'neon',
  'metallic',
  'pastel',
  'holo',
] as const;
export type StudioFillGroup = (typeof STUDIO_FILL_GROUPS)[number];
export const STUDIO_FILL_GROUP_LABELS: Record<StudioFillGroup, string> = {
  two: 'Two-colour',
  three: 'Three-colour',
  multi: 'Multi-colour',
  rainbow: 'Rainbow',
  neon: 'Neon',
  metallic: 'Metallic',
  pastel: 'Pastel',
  holo: 'Holographic',
};
export interface StudioFillPreset {
  id: string;
  label: string;
  group: StudioFillGroup;
  fill: StudioFill;
}
const G = (
  id: string,
  label: string,
  group: StudioFillGroup,
  stops: string,
  angle = 90,
): StudioFillPreset => ({
  id,
  label,
  group,
  fill: { k: 'grad', stops: stops.split(' '), angle, radial: false },
});
export const STUDIO_FILL_PRESETS: readonly StudioFillPreset[] = [
  G('sunset', 'Sunset', 'two', '#FF5F6D #FFC371'),
  G('ocean', 'Ocean', 'two', '#2193B0 #6DD5ED'),
  G('mint', 'Mint', 'two', '#00B09B #96C93D'),
  G('berry', 'Berry', 'two', '#8E2DE2 #F000FF'),
  G('peach', 'Peach', 'two', '#FF9A8B #FF6A88'),
  G('sky', 'Sky', 'two', '#56CCF2 #2F80ED'),
  G('lime', 'Lime', 'two', '#A8FF78 #78FFD6'),
  G('royal', 'Royal', 'two', '#141E30 #4B6CB7'),
  G('flame', 'Flame', 'three', '#F12711 #F5AF19 #FFF200'),
  G('aurora', 'Aurora', 'three', '#00F5A0 #00D9F5 #7B61FF'),
  G('dusk', 'Dusk', 'three', '#2C3E50 #FD746C #FF9068'),
  G('tropic', 'Tropic', 'three', '#11998E #38EF7D #F9F871'),
  G('candy', 'Candy', 'three', '#FF61D2 #FE9090 #FFD166'),
  G('galaxy', 'Galaxy', 'three', '#0F0C29 #302B63 #A26BFA'),
  G('festival', 'Festival', 'multi', '#FF0080 #FF8C00 #FFE53B #40E0D0 #7B2FF7'),
  G('carnival', 'Carnival', 'multi', '#F72585 #B5179E #7209B7 #4361EE #4CC9F0'),
  G('spring', 'Spring', 'multi', '#F9D423 #FF4E50 #FC913A #A8E6CF'),
  G('rainbow', 'Rainbow', 'rainbow', '#FF0000 #FF8A00 #FFE500 #22C55E #00B3FF #4F46E5 #C026D3'),
  G('rainbow-soft', 'Soft rainbow', 'rainbow', '#FFADAD #FFD6A5 #FDFFB6 #CAFFBF #9BF6FF #BDB2FF'),
  G('neon-pink', 'Neon pink', 'neon', '#FF00E6 #FF2079'),
  G('neon-cyber', 'Cyber', 'neon', '#00FFF0 #B026FF'),
  G('neon-acid', 'Acid', 'neon', '#CCFF00 #39FF14'),
  G('neon-laser', 'Laser', 'neon', '#FF2079 #FFF000 #00E5FF'),
  G('gold', 'Gold', 'metallic', '#7A5418 #F7D774 #B8860B #FFF1B8 #9A6B1F', 100),
  G('rose-gold', 'Rose gold', 'metallic', '#8C5A4F #F4C4B3 #B76E79 #FFE4DC', 100),
  G('silver', 'Silver', 'metallic', '#6B7280 #F3F4F6 #9CA3AF #FFFFFF #4B5563', 100),
  G('chrome', 'Chrome', 'metallic', '#1F2937 #E5E7EB #FFFFFF #6B7280 #F9FAFB #111827', 180),
  G('bronze', 'Bronze', 'metallic', '#5C3A1E #D99B5B #8B5A2B #F0C08A', 100),
  G('pastel-dream', 'Dream', 'pastel', '#FBC2EB #A6C1EE'),
  G('pastel-cream', 'Cream', 'pastel', '#FFECD2 #FCB69F'),
  G('pastel-lilac', 'Lilac', 'pastel', '#E0C3FC #8EC5FC'),
  G('holo', 'Holo', 'holo', '#FF9AF5 #A0F1FF #FFF6A0 #B8A0FF #9AFFC8', 120),
  G('opal', 'Opal', 'holo', '#E3FDF5 #FFE6FA #D2F0FF #FFF6D9 #E8DAFF', 120),
  G('fire', 'Fire', 'three', '#7F0000 #FF3D00 #FFC400', 270),
  G('ice', 'Ice', 'three', '#E0F7FF #7DD3FC #2563EB', 270),
];
const FILL_PRESET = new Map(STUDIO_FILL_PRESETS.map((p) => [p.id, p.fill]));
export const studioFillPreset = (id: string): StudioFill =>
  FILL_PRESET.get(id) ?? { k: 'solid', c: '#FFFFFF' };

// ─── animations ───────────────────────────────────────────────────────────────

/**
 * One keyframe. Times are 0..1 of the phase. Units: x/y in em of the layer's font size,
 * r/rx/ry/sk degrees, b blur in logical px, hue degrees, shift 0..1 of the gradient, glow a
 * multiplier of the layer's glow, clip 0..1 revealed from the start, ul underline 0..1,
 * sx/sy shadow offset in em. Missing values mean the resting value.
 */
export interface StudioKeyframe {
  at: number;
  o?: number;
  x?: number;
  y?: number;
  s?: number;
  sx2?: number;
  sy2?: number;
  r?: number;
  rx?: number;
  ry?: number;
  sk?: number;
  b?: number;
  hue?: number;
  shift?: number;
  glow?: number;
  clip?: number;
  ul?: number;
  shx?: number;
  shy?: number;
}
export type StudioEase = 'linear' | 'in' | 'out' | 'inOut' | 'back' | 'elastic' | 'bounce' | 'step';
export type StudioAnimPhase = 'in' | 'loop' | 'out';
/** What one animation moves: the whole block, each word, or each letter. */
export type StudioAnimUnit = 'block' | 'word' | 'letter';
/** Extra drawing the renderer adds on top of keyframes. */
export type StudioAnimFx =
  'glitch' | 'flicker' | 'sweep' | 'shimmer' | 'jitter' | 'scatter' | 'wave' | 'magnet';

export interface StudioAnimPreset {
  id: string;
  label: string;
  phase: StudioAnimPhase;
  unit: StudioAnimUnit;
  frames: readonly StudioKeyframe[];
  ease: StudioEase;
  /** Default length of one run in ms. */
  ms: number;
  /** Default gap between units in ms (word/letter). */
  stagger?: number;
  fx?: StudioAnimFx;
  /** Loops: plays back and forth instead of restarting. */
  alternate?: boolean;
}

const K = (at: number, v: Omit<StudioKeyframe, 'at'> = {}): StudioKeyframe => ({ at, ...v });
const A = (
  id: string,
  label: string,
  phase: StudioAnimPhase,
  unit: StudioAnimUnit,
  ease: StudioEase,
  ms: number,
  frames: StudioKeyframe[],
  more: Partial<StudioAnimPreset> = {},
): StudioAnimPreset => ({ id, label, phase, unit, ease, ms, frames, ...more });
/** Mirror an entrance into an exit. */
const out = (frames: StudioKeyframe[]) =>
  frames.map((f) => ({ ...f, at: 1 - f.at })).sort((a, b) => a.at - b.at);

export const STUDIO_ANIMATIONS: readonly StudioAnimPreset[] = [
  // Entrance
  A('fade-in', 'Fade in', 'in', 'block', 'out', 700, [K(0, { o: 0 }), K(1)]),
  A('zoom-in', 'Zoom in', 'in', 'block', 'out', 700, [K(0, { o: 0, s: 0.3 }), K(1)]),
  A('slide-in', 'Slide in', 'in', 'block', 'out', 700, [K(0, { o: 0, y: 1.2 }), K(1)]),
  A('bounce-in', 'Bounce in', 'in', 'block', 'bounce', 1000, [
    K(0, { o: 0, y: -3 }),
    K(0.2, { o: 1, y: -3 }),
    K(1),
  ]),
  A('typewriter', 'Typewriter', 'in', 'letter', 'step', 60, [K(0, { o: 0 }), K(1)], {
    stagger: 70,
  }),
  A('letters', 'Letter by letter', 'in', 'letter', 'out', 450, [K(0, { o: 0, y: 0.6 }), K(1)], {
    stagger: 45,
  }),
  A('words', 'Word by word', 'in', 'word', 'out', 550, [K(0, { o: 0, y: 0.5, b: 6 }), K(1)], {
    stagger: 160,
  }),
  A('pop-in', 'Pop in', 'in', 'block', 'back', 600, [K(0, { o: 0, s: 0 }), K(1)]),
  A(
    'elastic-in',
    'Elastic',
    'in',
    'letter',
    'elastic',
    1100,
    [K(0, { o: 0, s: 0.2 }), K(0.15, { o: 1 }), K(1)],
    { stagger: 40 },
  ),
  A('flip-in', 'Flip in', 'in', 'letter', 'out', 700, [K(0, { o: 0, rx: -90 }), K(1)], {
    stagger: 50,
  }),
  A('rotate-in', 'Rotate in', 'in', 'block', 'out', 800, [K(0, { o: 0, r: -180, s: 0.4 }), K(1)]),
  A('blur-in', 'Blur reveal', 'in', 'block', 'out', 900, [K(0, { o: 0, b: 24, s: 1.08 }), K(1)]),
  A(
    'glitch-in',
    'Glitch reveal',
    'in',
    'block',
    'linear',
    900,
    [
      K(0, { o: 0 }),
      K(0.1, { o: 1, x: 0.15, hue: 90 }),
      K(0.25, { x: -0.12, sk: 12 }),
      K(0.4, { x: 0.08, hue: -60 }),
      K(0.55, { x: 0, sk: -6 }),
      K(0.7, { x: -0.04 }),
      K(1),
    ],
    { fx: 'glitch' },
  ),
  A(
    'light-sweep',
    'Light sweep',
    'in',
    'block',
    'inOut',
    1200,
    [K(0, { clip: 0, shift: 0 }), K(1, { clip: 1, shift: 1 })],
    { fx: 'sweep' },
  ),
  A(
    'neon-in',
    'Neon reveal',
    'in',
    'letter',
    'linear',
    700,
    [
      K(0, { o: 0, glow: 0 }),
      K(0.2, { o: 1, glow: 1.5 }),
      K(0.3, { o: 0.2 }),
      K(0.45, { o: 1 }),
      K(0.6, { o: 0.4 }),
      K(1, { o: 1, glow: 1 }),
    ],
    { stagger: 60 },
  ),
  A(
    'stagger-in',
    'Staggered rise',
    'in',
    'letter',
    'back',
    650,
    [K(0, { o: 0, y: 1.5, r: 12 }), K(1)],
    { stagger: 35 },
  ),
  A(
    'drop-in',
    'Drop in',
    'in',
    'word',
    'bounce',
    900,
    [K(0, { o: 0, y: -4 }), K(0.25, { o: 1, y: -4 }), K(1)],
    { stagger: 120 },
  ),
  A('spread-in', 'Spread', 'in', 'block', 'out', 900, [K(0, { o: 0, sx2: 0.2 }), K(1)]),

  // Continuous
  A('float', 'Floating', 'loop', 'block', 'inOut', 3000, [
    K(0, { y: 0 }),
    K(0.5, { y: -0.25 }),
    K(1, { y: 0 }),
  ]),
  A('pulse', 'Pulse', 'loop', 'block', 'inOut', 1200, [K(0), K(0.5, { s: 1.08 }), K(1)]),
  A('breathe', 'Breathing', 'loop', 'block', 'inOut', 4000, [
    K(0, { o: 1, s: 1 }),
    K(0.5, { o: 0.75, s: 0.97 }),
    K(1, { o: 1, s: 1 }),
  ]),
  A('neon-glow', 'Neon glow', 'loop', 'block', 'inOut', 1600, [
    K(0, { glow: 0.6 }),
    K(0.5, { glow: 1.6 }),
    K(1, { glow: 0.6 }),
  ]),
  A('rainbow-cycle', 'Rainbow cycle', 'loop', 'block', 'linear', 4000, [
    K(0, { hue: 0 }),
    K(1, { hue: 360 }),
  ]),
  A('gradient-flow', 'Gradient flow', 'loop', 'block', 'linear', 3000, [
    K(0, { shift: 0 }),
    K(1, { shift: 1 }),
  ]),
  A(
    'shimmer',
    'Shimmer',
    'loop',
    'block',
    'linear',
    2200,
    [K(0, { shift: 0 }), K(1, { shift: 1 })],
    { fx: 'shimmer' },
  ),
  A('blink', 'Blinking', 'loop', 'block', 'step', 1000, [
    K(0, { o: 1 }),
    K(0.5, { o: 0.15 }),
    K(1, { o: 1 }),
  ]),
  A(
    'wave',
    'Waving',
    'loop',
    'letter',
    'inOut',
    1400,
    [K(0, { y: 0 }), K(0.5, { y: -0.3 }), K(1, { y: 0 })],
    { stagger: 70, fx: 'wave' },
  ),
  A('spin-3d', '3D rotation', 'loop', 'block', 'linear', 4000, [
    K(0, { ry: 0 }),
    K(1, { ry: 360 }),
  ]),
  A('spin', 'Spin', 'loop', 'block', 'linear', 8000, [K(0, { r: 0 }), K(1, { r: 360 })]),
  A('particles', 'Floating particles', 'loop', 'block', 'linear', 3000, [K(0), K(1)]),
  A('outline-glow', 'Glowing outline', 'loop', 'block', 'inOut', 1800, [
    K(0, { glow: 0.3 }),
    K(0.5, { glow: 1.8 }),
    K(1, { glow: 0.3 }),
  ]),
  A(
    'liquid',
    'Liquid',
    'loop',
    'letter',
    'inOut',
    2000,
    [
      K(0, { sk: 0, sy2: 1 }),
      K(0.25, { sk: 8, sy2: 1.08 }),
      K(0.75, { sk: -8, sy2: 0.94 }),
      K(1, { sk: 0, sy2: 1 }),
    ],
    { stagger: 90 },
  ),
  A('moving-shadow', 'Moving shadow', 'loop', 'block', 'inOut', 3000, [
    K(0, { shx: -0.12, shy: 0.08 }),
    K(0.5, { shx: 0.12, shy: 0.08 }),
    K(1, { shx: -0.12, shy: 0.08 }),
  ]),
  A('underline', 'Animated underline', 'loop', 'block', 'inOut', 2400, [
    K(0, { ul: 0 }),
    K(0.45, { ul: 1 }),
    K(0.8, { ul: 1 }),
    K(1, { ul: 0 }),
  ]),
  A('holo-shift', 'Holographic', 'loop', 'block', 'linear', 3500, [
    K(0, { hue: 0, shift: 0 }),
    K(1, { hue: 360, shift: 1 }),
  ]),
  A('swing', 'Swing', 'loop', 'block', 'inOut', 2000, [
    K(0, { r: -4 }),
    K(0.5, { r: 4 }),
    K(1, { r: -4 }),
  ]),
  A('jello', 'Jelly', 'loop', 'block', 'inOut', 1600, [
    K(0),
    K(0.3, { sx2: 1.12, sy2: 0.88 }),
    K(0.45, { sx2: 0.92, sy2: 1.08 }),
    K(0.6, { sx2: 1.04, sy2: 0.96 }),
    K(1),
  ]),
  A('heartbeat', 'Heartbeat', 'loop', 'block', 'out', 1300, [
    K(0),
    K(0.14, { s: 1.12 }),
    K(0.28),
    K(0.42, { s: 1.12 }),
    K(0.7),
    K(1),
  ]),

  // Exit
  A('fade-out', 'Fade out', 'out', 'block', 'in', 600, out([K(0, { o: 0 }), K(1)])),
  A('zoom-out', 'Zoom out', 'out', 'block', 'in', 600, out([K(0, { o: 0, s: 1.8 }), K(1)])),
  A('slide-out', 'Slide out', 'out', 'block', 'in', 600, out([K(0, { o: 0, y: -1.2 }), K(1)])),
  A('flip-out', 'Flip out', 'out', 'letter', 'in', 600, out([K(0, { o: 0, rx: 90 }), K(1)]), {
    stagger: 40,
  }),
  A(
    'rotate-out',
    'Rotate out',
    'out',
    'block',
    'in',
    700,
    out([K(0, { o: 0, r: 180, s: 0.3 }), K(1)]),
  ),
  A('blur-out', 'Blur out', 'out', 'block', 'in', 700, out([K(0, { o: 0, b: 24 }), K(1)])),
  A('dissolve', 'Dissolve', 'out', 'letter', 'in', 500, out([K(0, { o: 0, b: 4 }), K(1)]), {
    stagger: 30,
    fx: 'scatter',
  }),
  A(
    'disintegrate',
    'Particle disintegration',
    'out',
    'letter',
    'in',
    900,
    out([K(0, { o: 0, y: -2, x: 0.8, b: 8, r: 40 }), K(1)]),
    { stagger: 30, fx: 'scatter' },
  ),
  A(
    'glitch-out',
    'Glitch out',
    'out',
    'block',
    'linear',
    700,
    out([
      K(0, { o: 0 }),
      K(0.3, { o: 1, x: -0.1, hue: 120 }),
      K(0.5, { x: 0.12, sk: -10 }),
      K(0.7, { x: -0.06 }),
      K(1),
    ]),
    { fx: 'glitch' },
  ),
  A(
    'letters-out',
    'Letter by letter',
    'out',
    'letter',
    'in',
    350,
    out([K(0, { o: 0, y: -0.6 }), K(1)]),
    { stagger: 35 },
  ),
];

/** Premium effects combine a look (fill, glow...) with animations and particles. */
export interface StudioEffect {
  id: string;
  label: string;
  /** Style changes applied when chosen (the person can change them afterwards). */
  look: Partial<StudioTextStyle>;
  in?: string;
  loop?: string;
  particles?: StudioParticles;
  /** Background suggestion for previews. */
  bg: string;
}
export const STUDIO_PARTICLES = [
  'none',
  'sparkle',
  'confetti',
  'embers',
  'snow',
  'bubbles',
  'stars',
  'smoke',
  'hearts',
] as const;
export type StudioParticles = (typeof STUDIO_PARTICLES)[number];
export const STUDIO_PARTICLE_LABELS: Record<StudioParticles, string> = {
  none: 'None',
  sparkle: 'Sparkles',
  confetti: 'Confetti',
  embers: 'Embers',
  snow: 'Snow',
  bubbles: 'Bubbles',
  stars: 'Stars',
  smoke: 'Smoke',
  hearts: 'Hearts',
};

const fillOf = (id: string) => studioFillPreset(id);
export const STUDIO_EFFECTS: readonly StudioEffect[] = [
  {
    id: 'fx-fire',
    label: 'Fire',
    look: { fill: fillOf('fire'), glow: { c: '#FF6A00', size: 28 } },
    in: 'blur-in',
    loop: 'gradient-flow',
    particles: 'embers',
    bg: '#1a0500',
  },
  {
    id: 'fx-ice',
    label: 'Ice',
    look: {
      fill: fillOf('ice'),
      glow: { c: '#7DD3FC', size: 22 },
      outline: { c: '#FFFFFF', w: 2 },
    },
    in: 'zoom-in',
    loop: 'shimmer',
    particles: 'snow',
    bg: '#06243a',
  },
  {
    id: 'fx-electric',
    label: 'Electric',
    look: { fill: { k: 'solid', c: '#E0F2FE' }, glow: { c: '#38BDF8', size: 30 } },
    in: 'glitch-in',
    loop: 'neon-glow',
    particles: 'sparkle',
    bg: '#020617',
  },
  {
    id: 'fx-neon-sign',
    label: 'Neon sign',
    look: {
      fill: { k: 'solid', c: '#FFE4FB' },
      glow: { c: '#FF00E6', size: 34 },
      outline: { c: '#FF00E6', w: 3 },
    },
    in: 'neon-in',
    loop: 'neon-glow',
    bg: '#12001a',
  },
  {
    id: 'fx-gold',
    label: 'Golden reveal',
    look: { fill: fillOf('gold'), shadow: { c: '#00000099', blur: 12, x: 0, y: 6 } },
    in: 'light-sweep',
    loop: 'shimmer',
    particles: 'sparkle',
    bg: '#1c1406',
  },
  {
    id: 'fx-chrome',
    label: 'Chrome',
    look: {
      fill: fillOf('chrome'),
      outline: { c: '#111827', w: 2 },
      shadow: { c: '#00000080', blur: 8, x: 0, y: 4 },
    },
    in: 'zoom-in',
    loop: 'shimmer',
    bg: '#0b0f19',
  },
  {
    id: 'fx-rainbow-wave',
    label: 'Rainbow wave',
    look: { fill: fillOf('rainbow') },
    in: 'letters',
    loop: 'wave',
    bg: '#111827',
  },
  {
    id: 'fx-liquid',
    label: 'Liquid type',
    look: { fill: fillOf('aurora') },
    in: 'blur-in',
    loop: 'liquid',
    particles: 'bubbles',
    bg: '#031d2e',
  },
  {
    id: 'fx-extrude',
    label: '3D extrusion',
    look: { fill: { k: 'solid', c: '#FDE047' }, depth: { c: '#B45309', d: 14 } },
    in: 'pop-in',
    loop: 'swing',
    bg: '#7c2d12',
  },
  {
    id: 'fx-magnetic',
    label: 'Magnetic',
    look: { fill: fillOf('neon-cyber') },
    in: 'stagger-in',
    loop: 'jello',
    bg: '#0f0c29',
  },
  {
    id: 'fx-smoke',
    label: 'Smoke reveal',
    look: { fill: { k: 'solid', c: '#F5F5F4' }, glow: { c: '#A8A29E', size: 18 } },
    in: 'blur-in',
    loop: 'breathe',
    particles: 'smoke',
    bg: '#1c1917',
  },
  {
    id: 'fx-sparkle',
    label: 'Sparkle',
    look: { fill: fillOf('rose-gold') },
    in: 'pop-in',
    loop: 'pulse',
    particles: 'sparkle',
    bg: '#3b0764',
  },
  {
    id: 'fx-confetti',
    label: 'Confetti',
    look: { fill: fillOf('festival') },
    in: 'bounce-in',
    loop: 'heartbeat',
    particles: 'confetti',
    bg: '#1e1b4b',
  },
  {
    id: 'fx-trail',
    label: 'Particle trail',
    look: { fill: fillOf('neon-laser'), glow: { c: '#FFF000', size: 16 } },
    in: 'letters',
    loop: 'float',
    particles: 'stars',
    bg: '#020617',
  },
  {
    id: 'fx-retro',
    label: 'Retro',
    look: {
      fill: fillOf('sunset'),
      depth: { c: '#7C3AED', d: 10 },
      outline: { c: '#1E1B4B', w: 3 },
    },
    in: 'drop-in',
    loop: 'float',
    bg: '#2e1065',
  },
  {
    id: 'fx-cinematic',
    label: 'Cinematic title',
    look: { fill: fillOf('silver'), letterSpacing: 0.35, case: 'upper' },
    in: 'spread-in',
    loop: 'breathe',
    bg: '#000000',
  },
];

export const STUDIO_ANIM_GROUPS = ['entrance', 'continuous', 'exit', 'premium'] as const;
export type StudioAnimGroup = (typeof STUDIO_ANIM_GROUPS)[number];
export const STUDIO_ANIM_GROUP_LABELS: Record<StudioAnimGroup, string> = {
  entrance: 'Entrance',
  continuous: 'Continuous',
  exit: 'Exit',
  premium: 'Creative & premium',
};
const ANIM_BY_ID = new Map(STUDIO_ANIMATIONS.map((a) => [a.id, a]));
export const studioAnim = (id: string | null | undefined) => (id ? ANIM_BY_ID.get(id) : undefined);
export const studioEffect = (id: string | null | undefined) =>
  id ? STUDIO_EFFECTS.find((e) => e.id === id) : undefined;
/** Every id an admin can allow or hide: animations and premium effects. */
export const STUDIO_ANIMATION_CHOICES: { id: string; label: string; group: StudioAnimGroup }[] = [
  ...STUDIO_ANIMATIONS.map((a) => ({
    id: a.id,
    label: a.label,
    group: (a.phase === 'in'
      ? 'entrance'
      : a.phase === 'loop'
        ? 'continuous'
        : 'exit') as StudioAnimGroup,
  })),
  ...STUDIO_EFFECTS.map((e) => ({ id: e.id, label: e.label, group: 'premium' as const })),
];

// ─── layer style ──────────────────────────────────────────────────────────────

export const STUDIO_BOXES = [
  'none',
  'solid',
  'rounded',
  'pill',
  'glass',
  'outline',
  'highlight',
  'marker',
  'bubble',
  'callout',
  'badge',
  'frame',
] as const;
export type StudioBox = (typeof STUDIO_BOXES)[number];
export const STUDIO_BOX_LABELS: Record<StudioBox, string> = {
  none: 'None',
  solid: 'Block',
  rounded: 'Rounded',
  pill: 'Pill',
  glass: 'Glass',
  outline: 'Border',
  highlight: 'Highlight',
  marker: 'Marker',
  bubble: 'Speech bubble',
  callout: 'Callout',
  badge: 'Badge',
  frame: 'Frame',
};

export const STUDIO_CASES = ['none', 'upper', 'lower', 'title'] as const;

export const StudioTextStyleSchema = z.object({
  font: z.string().max(40).default('inter'),
  weight: z.number().int().min(100).max(900).default(700),
  italic: z.boolean().default(false),
  underline: z.boolean().default(false),
  strike: z.boolean().default(false),
  case: z.enum(STUDIO_CASES).default('none'),
  /** Logical px on the 1080-wide canvas. */
  size: z.number().min(12).max(400).default(84),
  /** em */
  letterSpacing: z.number().min(-0.2).max(1.5).default(0),
  lineHeight: z.number().min(0.7).max(3).default(1.2),
  align: z.enum(['left', 'center', 'right']).default('center'),
  fill: StudioFillSchema.default({ k: 'solid', c: '#FFFFFF' }),
  opacity: z.number().min(0).max(1).default(1),
  outline: z
    .object({ c: HEX, w: z.number().min(0.5).max(30) })
    .nullable()
    .default(null),
  shadow: z
    .object({
      c: HEX,
      blur: z.number().min(0).max(80),
      x: z.number().min(-60).max(60),
      y: z.number().min(-60).max(60),
    })
    .nullable()
    .default(null),
  glow: z
    .object({ c: HEX, size: z.number().min(1).max(80) })
    .nullable()
    .default(null),
  /** 3D extrusion depth in px and its colour. */
  depth: z
    .object({ c: HEX, d: z.number().min(1).max(40) })
    .nullable()
    .default(null),
  box: z.enum(STUDIO_BOXES).default('none'),
  boxFill: StudioFillSchema.default({ k: 'solid', c: '#000000' }),
  boxOpacity: z.number().min(0).max(1).default(0.6),
  /** -100..100: bend the line into an arc; ±100 is a full circle. */
  curve: z.number().min(-100).max(100).default(0),
  vertical: z.boolean().default(false),
});
export type StudioTextStyle = z.infer<typeof StudioTextStyleSchema>;

/** Colour or style for part of a text: characters [from, to). */
export const StudioRunSchema = z.object({
  from: z.number().int().min(0).max(1000),
  to: z.number().int().min(1).max(1000),
  fill: StudioFillSchema.optional(),
  weight: z.number().int().min(100).max(900).optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
});
export type StudioRun = z.infer<typeof StudioRunSchema>;

export const StudioAnimSchema = z.object({
  in: z.string().max(40).nullable().default(null),
  loop: z.string().max(40).nullable().default(null),
  out: z.string().max(40).nullable().default(null),
  /** Premium effect this came from, if any (for admin rules and the gallery tick). */
  effect: z.string().max(40).nullable().default(null),
  /** ms before the entrance starts. */
  delay: z.number().int().min(0).max(20_000).default(0),
  /** Multiplies every animation's length: 0.25 = 4x faster, 3 = 3x slower. */
  speed: z.number().min(0.25).max(4).default(1),
  /** ms override for the entrance length (null = preset). */
  inMs: z.number().int().min(50).max(10_000).nullable().default(null),
  outMs: z.number().int().min(50).max(10_000).nullable().default(null),
  /** Gap between letters or words in ms (null = preset). */
  stagger: z.number().int().min(0).max(1000).nullable().default(null),
  /** Split override: animate by block, word or letter. */
  unit: z.enum(['auto', 'block', 'word', 'letter']).default('auto'),
  /** 0..2 how strong the moves are. */
  intensity: z.number().min(0).max(2).default(1),
  /** Continuous animation: loop forever, or a number of runs. */
  loopForever: z.boolean().default(true),
  repeat: z.number().int().min(1).max(50).default(3),
  /** Play letters/words from the end, or from the middle out. */
  direction: z.enum(['forward', 'reverse', 'center', 'random']).default('forward'),
  /** Override easing (null = preset). */
  ease: z
    .enum(['linear', 'in', 'out', 'inOut', 'back', 'elastic', 'bounce', 'step'])
    .nullable()
    .default(null),
  /** Particles drawn around the layer. */
  particles: z.enum(STUDIO_PARTICLES).default('none'),
});
export type StudioAnim = z.infer<typeof StudioAnimSchema>;

export const STUDIO_SHAPES = [
  'circle',
  'square',
  'rounded',
  'star',
  'heart',
  'burst',
  'arrow',
  'line',
  'ring',
  'blob',
  'triangle',
  'diamond',
] as const;
export type StudioShape = (typeof STUDIO_SHAPES)[number];

export const StudioLayerSchema = z.object({
  id: z.string().min(1).max(40),
  kind: z.enum(['text', 'sticker', 'shape']),
  /** Centre, logical px. */
  x: z.number().min(-2000).max(6000),
  y: z.number().min(-2000).max(6000),
  /** Wrap width for text, size for stickers/shapes (logical px). */
  w: z.number().min(10).max(4000),
  h: z.number().min(10).max(4000).default(200),
  rotation: z.number().min(-360).max(360).default(0),
  scale: z.number().min(0.1).max(8).default(1),
  hidden: z.boolean().default(false),
  locked: z.boolean().default(false),
  /** Text, or the emoji of a sticker. */
  text: z.string().max(700).default(''),
  runs: z.array(StudioRunSchema).max(60).default([]),
  shape: z.enum(STUDIO_SHAPES).nullable().default(null),
  style: StudioTextStyleSchema.default(StudioTextStyleSchema.parse({})),
  anim: StudioAnimSchema.default(StudioAnimSchema.parse({})),
});
export type StudioLayer = z.infer<typeof StudioLayerSchema>;
export type StudioLayerInput = z.input<typeof StudioLayerSchema>;

export const STUDIO_PATTERNS = [
  'none',
  'dots',
  'grid',
  'stripes',
  'waves',
  'rays',
  'bokeh',
  'noise',
] as const;
export type StudioPattern = (typeof STUDIO_PATTERNS)[number];

export const StudioBackgroundSchema = z.object({
  fill: StudioFillSchema.default({
    k: 'grad',
    stops: ['#7B61FF', '#00D9F5'],
    angle: 135,
    radial: false,
  }),
  /** A picture (uploaded status media id, or a same-origin URL in drafts). */
  imageId: z.string().max(80).nullable().default(null),
  imageUrl: z.string().max(2000).nullable().default(null),
  /** Darken a picture so text stays readable. */
  dim: z.number().min(0).max(0.9).default(0.25),
  pattern: z.enum(STUDIO_PATTERNS).default('none'),
  patternColor: HEX.default('#FFFFFF'),
  /** Slowly move the pattern / gradient. */
  animated: z.boolean().default(false),
  particles: z.enum(STUDIO_PARTICLES).default('none'),
});
export type StudioBackground = z.infer<typeof StudioBackgroundSchema>;

export const StudioDesignSchema = z.object({
  v: z.literal(1).default(1),
  aspect: z.enum(STUDIO_ASPECTS).default('9:16'),
  w: z.number().int().min(320).max(2160).optional(),
  h: z.number().int().min(320).max(3840).optional(),
  /** Timeline length in ms; exits play before the end. */
  duration: z.number().int().min(2000).max(30_000).default(7000),
  background: StudioBackgroundSchema.default(StudioBackgroundSchema.parse({})),
  layers: z.array(StudioLayerSchema).min(1).max(24),
});
export type StudioDesign = z.infer<typeof StudioDesignSchema>;
export type StudioDesignInput = z.input<typeof StudioDesignSchema>;

/** The words of a design, top to bottom, for search, notifications and screen readers. */
export function studioPlainText(d: Pick<StudioDesign, 'layers'>): string {
  return d.layers
    .filter((l) => l.kind === 'text' && !l.hidden && l.text.trim())
    .sort((a, b) => a.y - b.y)
    .map((l) => l.text.trim())
    .join('\n')
    .slice(0, 700);
}

/** Fonts and animation/effect ids a design uses (for loading and admin checks). */
export function studioDesignUses(d: Pick<StudioDesign, 'layers'>): {
  fonts: string[];
  animations: string[];
} {
  const fonts = new Set<string>();
  const animations = new Set<string>();
  for (const l of d.layers) {
    if (l.kind === 'text') fonts.add(l.style.font);
    for (const id of [l.anim.in, l.anim.loop, l.anim.out, l.anim.effect])
      if (id) animations.add(id);
  }
  return { fonts: [...fonts], animations: [...animations] };
}

let seq = 0;
export const studioLayerId = () => `l${Date.now().toString(36)}${(seq++).toString(36)}`;

export function studioTextLayer(
  text: string,
  over: Partial<Omit<StudioLayer, 'style' | 'anim'>> & {
    style?: Partial<StudioTextStyle>;
    anim?: Partial<StudioAnim>;
  } = {},
): StudioLayer {
  const { style, anim, ...rest } = over;
  return StudioLayerSchema.parse({
    id: studioLayerId(),
    kind: 'text',
    x: 540,
    y: 960,
    w: 900,
    h: 200,
    text,
    ...rest,
    style: { ...style },
    anim: { ...anim },
  });
}

// ─── templates ────────────────────────────────────────────────────────────────

export const STUDIO_TEMPLATE_CATEGORIES = [
  'minimal',
  'modern',
  'corporate',
  'luxury',
  'neon',
  'gradient',
  'bold',
  'quotes',
  'promo',
  'business',
  'product',
  'welcome',
  'celebration',
  'birthday',
  'festival',
  'offers',
  'events',
  'news',
  'social',
] as const;
export type StudioTemplateCategory = (typeof STUDIO_TEMPLATE_CATEGORIES)[number];
export const STUDIO_TEMPLATE_CATEGORY_LABELS: Record<StudioTemplateCategory, string> = {
  minimal: 'Minimalist',
  modern: 'Modern',
  corporate: 'Corporate',
  luxury: 'Luxury',
  neon: 'Neon',
  gradient: 'Gradient',
  bold: 'Bold type',
  quotes: 'Quotes',
  promo: 'Promotions',
  business: 'Business updates',
  product: 'Product news',
  welcome: 'Welcome',
  celebration: 'Celebration',
  birthday: 'Birthday',
  festival: 'Festivals',
  offers: 'Offers',
  events: 'Events',
  news: 'News',
  social: 'Social',
};

export interface StudioTemplate {
  id: string;
  label: string;
  category: StudioTemplateCategory;
  design: StudioDesignInput;
}

type TL = {
  t: string;
  y: number;
  size?: number;
  font?: string;
  weight?: number;
  fill?: StudioFill | string;
  w?: number;
  x?: number;
  in?: string;
  loop?: string;
  out?: string;
  delay?: number;
  box?: StudioBox;
  boxFill?: string;
  boxOpacity?: number;
  ls?: number;
  case?: StudioTextStyle['case'];
  italic?: boolean;
  glow?: string;
  outline?: string;
  shadow?: boolean;
  depth?: string;
  curve?: number;
  rot?: number;
  particles?: StudioParticles;
  effect?: string;
  align?: StudioTextStyle['align'];
};
const toFill = (f: StudioFill | string | undefined): StudioFill =>
  !f
    ? { k: 'solid', c: '#FFFFFF' }
    : typeof f === 'string'
      ? f.startsWith('#')
        ? { k: 'solid', c: f }
        : studioFillPreset(f)
      : f;
let tplSeq = 0;
function tl(o: TL): StudioLayerInput {
  return {
    id: `t${tplSeq++}`,
    kind: 'text',
    x: o.x ?? 540,
    y: o.y,
    w: o.w ?? 920,
    rotation: o.rot ?? 0,
    text: o.t,
    style: {
      font: o.font ?? 'poppins',
      weight: o.weight ?? 700,
      size: o.size ?? 84,
      fill: toFill(o.fill),
      letterSpacing: o.ls ?? 0,
      case: o.case ?? 'none',
      italic: o.italic ?? false,
      align: o.align ?? 'center',
      box: o.box ?? 'none',
      boxFill: { k: 'solid', c: o.boxFill ?? '#000000' },
      boxOpacity: o.boxOpacity ?? 0.6,
      glow: o.glow ? { c: o.glow, size: 26 } : null,
      outline: o.outline ? { c: o.outline, w: 3 } : null,
      shadow: o.shadow ? { c: '#00000088', blur: 18, x: 0, y: 8 } : null,
      depth: o.depth ? { c: o.depth, d: 12 } : null,
      curve: o.curve ?? 0,
    },
    anim: {
      in: o.in ?? 'fade-in',
      loop: o.loop ?? null,
      out: o.out ?? null,
      delay: o.delay ?? 0,
      particles: o.particles ?? 'none',
      effect: o.effect ?? null,
    },
  };
}
function sticker(
  emoji: string,
  x: number,
  y: number,
  size = 180,
  loop: string | null = 'float',
  delay = 0,
): StudioLayerInput {
  return {
    id: `t${tplSeq++}`,
    kind: 'sticker',
    x,
    y,
    w: size,
    h: size,
    text: emoji,
    anim: { in: 'pop-in', loop, delay },
  };
}
function shape(
  s: StudioShape,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  rot = 0,
  opacity = 1,
): StudioLayerInput {
  return {
    id: `t${tplSeq++}`,
    kind: 'shape',
    shape: s,
    x,
    y,
    w,
    h,
    rotation: rot,
    style: { fill: toFill(fill), opacity },
    anim: { in: 'zoom-in' },
  };
}
const bg = (
  fill: StudioFill | string,
  more: Partial<z.input<typeof StudioBackgroundSchema>> = {},
) => ({
  fill:
    typeof fill === 'string'
      ? fill.startsWith('#')
        ? { k: 'solid' as const, c: fill }
        : studioFillPreset(fill)
      : fill,
  ...more,
});
const T = (
  id: string,
  label: string,
  category: StudioTemplateCategory,
  background: ReturnType<typeof bg>,
  layers: StudioLayerInput[],
): StudioTemplate => ({
  id,
  label,
  category,
  design: { aspect: '9:16', duration: 7000, background, layers },
});

export const STUDIO_TEMPLATES: readonly StudioTemplate[] = [
  T('minimal-white', 'Clean note', 'minimal', bg('#F8FAFC'), [
    tl({
      t: 'Less, but better.',
      y: 900,
      font: 'playfair-display',
      size: 96,
      fill: '#0F172A',
      in: 'words',
    }),
    tl({
      t: '— a quiet reminder',
      y: 1080,
      font: 'inter',
      weight: 400,
      size: 40,
      fill: '#64748B',
      delay: 900,
    }),
  ]),
  T('minimal-mono', 'Mono line', 'minimal', bg('#111111'), [
    tl({
      t: 'focus mode: on',
      y: 960,
      font: 'jetbrains-mono',
      weight: 500,
      size: 72,
      fill: '#F5F5F4',
      in: 'typewriter',
      loop: 'underline',
    }),
  ]),
  T(
    'modern-split',
    'Modern stack',
    'modern',
    bg('carnival', { pattern: 'grid', patternColor: '#FFFFFF' }),
    [
      tl({ t: 'NEW', y: 720, font: 'outfit', weight: 900, size: 220, ls: 0.1, in: 'stagger-in' }),
      tl({
        t: 'CHAPTER',
        y: 920,
        font: 'outfit',
        weight: 300,
        size: 120,
        ls: 0.3,
        in: 'spread-in',
        delay: 400,
      }),
      tl({
        t: 'starts today',
        y: 1120,
        font: 'dancing-script',
        size: 96,
        fill: '#FFF000',
        in: 'letters',
        delay: 900,
      }),
    ],
  ),
  T('modern-glass', 'Glass card', 'modern', bg('aurora', { animated: true }), [
    tl({
      t: 'Building something new',
      y: 960,
      font: 'space-grotesk',
      size: 76,
      box: 'glass',
      boxFill: '#FFFFFF',
      boxOpacity: 0.18,
      in: 'blur-in',
      loop: 'float',
    }),
  ]),
  T('corporate-update', 'Team update', 'corporate', bg('royal'), [
    tl({
      t: 'Q4 UPDATE',
      y: 640,
      font: 'montserrat',
      weight: 800,
      size: 54,
      ls: 0.25,
      fill: '#93C5FD',
      in: 'slide-in',
    }),
    tl({
      t: 'Revenue up 32%',
      y: 880,
      font: 'montserrat',
      weight: 800,
      size: 110,
      in: 'words',
      delay: 300,
    }),
    tl({
      t: 'Thank you, team, for an outstanding quarter.',
      y: 1120,
      font: 'inter',
      weight: 400,
      size: 46,
      fill: '#E2E8F0',
      delay: 900,
    }),
    shape('line', 540, 1260, 300, 10, '#60A5FA'),
  ]),
  T(
    'corporate-hiring',
    'We’re hiring',
    'corporate',
    bg('#0B1220', { pattern: 'dots', patternColor: '#3B82F6' }),
    [
      tl({
        t: 'We’re hiring',
        y: 820,
        font: 'dm-sans',
        weight: 800,
        size: 130,
        fill: 'sky',
        in: 'pop-in',
      }),
      tl({
        t: 'Product Designer · Remote',
        y: 1000,
        font: 'dm-sans',
        weight: 500,
        size: 52,
        box: 'pill',
        boxFill: '#2563EB',
        boxOpacity: 1,
        in: 'slide-in',
        delay: 500,
      }),
    ],
  ),
  T(
    'luxury-gold',
    'Gold edition',
    'luxury',
    bg('#0A0A0A', { pattern: 'rays', patternColor: '#B8860B' }),
    [
      tl({
        t: 'Exclusive',
        y: 860,
        font: 'cinzel',
        weight: 700,
        size: 130,
        fill: 'gold',
        in: 'light-sweep',
        loop: 'shimmer',
        effect: 'fx-gold',
        particles: 'sparkle',
        shadow: true,
      }),
      tl({
        t: 'MEMBERS ONLY',
        y: 1040,
        font: 'cormorant-garamond',
        weight: 500,
        size: 48,
        ls: 0.4,
        fill: '#E7D6A5',
        delay: 900,
      }),
    ],
  ),
  T('luxury-rose', 'Rose gold', 'luxury', bg('#2A1215'), [
    tl({
      t: 'Timeless',
      y: 940,
      font: 'great-vibes',
      weight: 400,
      size: 190,
      fill: 'rose-gold',
      in: 'blur-in',
      loop: 'breathe',
      particles: 'sparkle',
    }),
  ]),
  T('neon-open', 'Open late', 'neon', bg('#0B0014', { pattern: 'grid', patternColor: '#FF00E6' }), [
    tl({
      t: 'OPEN',
      y: 860,
      font: 'monoton',
      weight: 400,
      size: 220,
      fill: '#FFE4FB',
      glow: '#FF00E6',
      outline: '#FF00E6',
      in: 'neon-in',
      loop: 'neon-glow',
      effect: 'fx-neon-sign',
    }),
    tl({
      t: 'late tonight',
      y: 1080,
      font: 'pacifico',
      weight: 400,
      size: 90,
      fill: '#C4F5FF',
      glow: '#00E5FF',
      in: 'neon-in',
      delay: 700,
      loop: 'neon-glow',
    }),
  ]),
  T('neon-cyber', 'Cyber', 'neon', bg('#020617'), [
    tl({
      t: 'SYSTEM ONLINE',
      y: 960,
      font: 'audiowide',
      weight: 400,
      size: 100,
      fill: 'neon-cyber',
      glow: '#00FFF0',
      in: 'glitch-in',
      loop: 'holo-shift',
    }),
  ]),
  T('gradient-hello', 'Gradient hello', 'gradient', bg('sunset', { animated: true }), [
    tl({
      t: 'hello, world',
      y: 960,
      font: 'fredoka',
      weight: 700,
      size: 150,
      in: 'bounce-in',
      loop: 'wave',
    }),
  ]),
  T('gradient-holo', 'Holographic', 'gradient', bg('#0F0F1A'), [
    tl({
      t: 'Feeling holo',
      y: 960,
      font: 'outfit',
      weight: 900,
      size: 160,
      fill: 'holo',
      in: 'zoom-in',
      loop: 'holo-shift',
    }),
  ]),
  T('bold-poster', 'Poster', 'bold', bg('#FDE047'), [
    tl({ t: 'BIG', y: 620, font: 'anton', weight: 400, size: 360, fill: '#111827', in: 'drop-in' }),
    tl({
      t: 'NEWS',
      y: 960,
      font: 'anton',
      weight: 400,
      size: 360,
      fill: '#DC2626',
      in: 'drop-in',
      delay: 250,
    }),
    tl({
      t: 'swipe for more →',
      y: 1300,
      font: 'space-mono',
      weight: 700,
      size: 46,
      fill: '#111827',
      delay: 900,
      loop: 'pulse',
    }),
  ]),
  T('bold-outline', 'Outline type', 'bold', bg('#18181B'), [
    tl({
      t: 'MAKE IT',
      y: 820,
      font: 'bebas-neue',
      weight: 400,
      size: 220,
      fill: { k: 'none' },
      outline: '#FFFFFF',
      in: 'slide-in',
    }),
    tl({
      t: 'HAPPEN',
      y: 1040,
      font: 'bebas-neue',
      weight: 400,
      size: 220,
      fill: 'flame',
      in: 'slide-in',
      delay: 300,
      loop: 'gradient-flow',
    }),
  ]),
  T('quote-serif', 'Quote', 'quotes', bg('pastel-cream'), [
    tl({ t: '“', y: 620, font: 'playfair-display', size: 300, fill: '#C2410C', in: 'pop-in' }),
    tl({
      t: 'The best way to predict the future is to create it.',
      y: 960,
      font: 'playfair-display',
      weight: 500,
      italic: true,
      size: 72,
      fill: '#431407',
      in: 'words',
    }),
    tl({
      t: 'Peter Drucker',
      y: 1260,
      font: 'inter',
      weight: 600,
      size: 40,
      ls: 0.2,
      case: 'upper',
      fill: '#9A3412',
      delay: 1600,
    }),
  ]),
  T('quote-dark', 'Night quote', 'quotes', bg('galaxy', { particles: 'stars' }), [
    tl({
      t: 'Stay curious.',
      y: 960,
      font: 'cormorant-garamond',
      weight: 600,
      size: 140,
      fill: 'pastel-lilac',
      in: 'blur-in',
      loop: 'float',
    }),
  ]),
  T(
    'promo-sale',
    'Flash sale',
    'promo',
    bg('#DC2626', { pattern: 'stripes', patternColor: '#FFFFFF' }),
    [
      tl({
        t: 'FLASH',
        y: 720,
        font: 'bungee',
        weight: 400,
        size: 170,
        fill: '#FDE047',
        depth: '#7F1D1D',
        in: 'pop-in',
        loop: 'heartbeat',
      }),
      tl({
        t: 'SALE',
        y: 920,
        font: 'bungee',
        weight: 400,
        size: 210,
        fill: '#FFFFFF',
        depth: '#7F1D1D',
        in: 'pop-in',
        delay: 200,
      }),
      tl({
        t: 'today only',
        y: 1140,
        font: 'permanent-marker',
        weight: 400,
        size: 80,
        box: 'marker',
        boxFill: '#111827',
        boxOpacity: 1,
        delay: 700,
        rot: -4,
      }),
    ],
  ),
  T('promo-launch', 'Launch', 'promo', bg('#0B1220'), [
    sticker('🚀', 540, 560, 260, 'float'),
    tl({
      t: 'We’re live!',
      y: 900,
      font: 'poppins',
      weight: 800,
      size: 140,
      fill: 'aurora',
      in: 'stagger-in',
      loop: 'gradient-flow',
    }),
    tl({
      t: 'Tap to try it now',
      y: 1100,
      font: 'poppins',
      weight: 500,
      size: 52,
      box: 'pill',
      boxFill: '#22C55E',
      boxOpacity: 1,
      delay: 800,
      loop: 'pulse',
    }),
  ]),
  T('business-milestone', 'Milestone', 'business', bg('mint'), [
    tl({
      t: '10,000',
      y: 860,
      font: 'outfit',
      weight: 900,
      size: 230,
      in: 'zoom-in',
      shadow: true,
    }),
    tl({ t: 'customers and counting', y: 1060, font: 'outfit', weight: 500, size: 60, delay: 500 }),
    sticker('🎉', 820, 620, 160, 'swing', 400),
  ]),
  T('business-hours', 'Opening hours', 'business', bg('#FFFBEB'), [
    tl({
      t: 'Open today',
      y: 760,
      font: 'lora',
      weight: 700,
      size: 110,
      fill: '#78350F',
      in: 'slide-in',
    }),
    tl({
      t: '9:00 AM – 7:00 PM',
      y: 940,
      font: 'lora',
      weight: 500,
      size: 70,
      fill: '#92400E',
      box: 'outline',
      boxFill: '#92400E',
      boxOpacity: 1,
      delay: 400,
    }),
  ]),
  T('product-new', 'New feature', 'product', bg('berry'), [
    tl({
      t: 'NEW FEATURE',
      y: 700,
      font: 'inter',
      weight: 800,
      size: 50,
      ls: 0.3,
      box: 'badge',
      boxFill: '#FFFFFF',
      boxOpacity: 0.25,
      in: 'pop-in',
    }),
    tl({
      t: 'Animated text is here',
      y: 940,
      font: 'poppins',
      weight: 800,
      size: 120,
      in: 'letters',
      loop: 'shimmer',
    }),
  ]),
  T(
    'product-version',
    'Version drop',
    'product',
    bg('#111827', { pattern: 'dots', patternColor: '#A855F7' }),
    [
      tl({
        t: 'v2.0',
        y: 900,
        font: 'space-grotesk',
        weight: 700,
        size: 300,
        fill: 'neon-cyber',
        in: 'glitch-in',
        loop: 'neon-glow',
        glow: '#B026FF',
      }),
    ],
  ),
  T('welcome-team', 'Welcome aboard', 'welcome', bg('ocean', { particles: 'confetti' }), [
    tl({
      t: 'Welcome aboard!',
      y: 880,
      font: 'pacifico',
      weight: 400,
      size: 140,
      in: 'letters',
      loop: 'float',
      shadow: true,
    }),
    tl({ t: 'So glad you’re here', y: 1080, font: 'poppins', weight: 500, size: 56, delay: 1200 }),
  ]),
  T('welcome-sign', 'Hello sign', 'welcome', bg('#FDF2F8'), [
    sticker('👋', 540, 640, 240, 'swing'),
    tl({
      t: 'Hi there',
      y: 960,
      font: 'fredoka',
      weight: 700,
      size: 170,
      fill: 'candy',
      in: 'bounce-in',
    }),
  ]),
  T(
    'celebrate-win',
    'We did it',
    'celebration',
    bg('festival', { particles: 'confetti', animated: true }),
    [
      tl({
        t: 'WE DID IT!',
        y: 960,
        font: 'bangers',
        weight: 400,
        size: 200,
        fill: '#FFFFFF',
        depth: '#4C1D95',
        in: 'pop-in',
        loop: 'heartbeat',
        particles: 'confetti',
        effect: 'fx-confetti',
      }),
    ],
  ),
  T('celebrate-thanks', 'Thank you', 'celebration', bg('#1E1B4B', { particles: 'sparkle' }), [
    tl({
      t: 'Thank you',
      y: 940,
      font: 'great-vibes',
      weight: 400,
      size: 200,
      fill: 'gold',
      in: 'light-sweep',
      loop: 'shimmer',
    }),
  ]),
  T('birthday-classic', 'Happy birthday', 'birthday', bg('candy', { particles: 'confetti' }), [
    sticker('🎂', 540, 560, 260, 'float'),
    tl({
      t: 'Happy Birthday',
      y: 900,
      font: 'lobster',
      weight: 400,
      size: 140,
      in: 'letters',
      loop: 'wave',
      shadow: true,
    }),
    tl({ t: 'Make a wish ✨', y: 1100, font: 'poppins', weight: 600, size: 56, delay: 1400 }),
  ]),
  T('birthday-neon', 'Birthday neon', 'birthday', bg('#0B0014'), [
    tl({
      t: 'B-DAY',
      y: 900,
      font: 'monoton',
      weight: 400,
      size: 200,
      fill: '#FFE4FB',
      glow: '#FF2079',
      in: 'neon-in',
      loop: 'neon-glow',
    }),
    sticker('🎈', 300, 1240, 180, 'float'),
    sticker('🎁', 780, 1240, 180, 'float', 300),
  ]),
  T(
    'festival-diwali',
    'Diwali',
    'festival',
    bg('#1C0A00', { particles: 'sparkle', pattern: 'bokeh', patternColor: '#F59E0B' }),
    [
      sticker('🪔', 540, 620, 240, 'pulse'),
      tl({
        t: 'Happy Diwali',
        y: 920,
        font: 'cinzel',
        weight: 700,
        size: 120,
        fill: 'gold',
        in: 'light-sweep',
        loop: 'shimmer',
        particles: 'sparkle',
      }),
      tl({
        t: 'May light lead the way',
        y: 1080,
        font: 'cormorant-garamond',
        weight: 600,
        italic: true,
        size: 64,
        fill: '#FDE68A',
        delay: 1000,
      }),
    ],
  ),
  T(
    'festival-holi',
    'Holi',
    'festival',
    bg('festival', { particles: 'confetti', animated: true }),
    [
      tl({
        t: 'Happy Holi',
        y: 960,
        font: 'bangers',
        weight: 400,
        size: 200,
        fill: 'rainbow',
        in: 'bounce-in',
        loop: 'rainbow-cycle',
        outline: '#FFFFFF',
      }),
    ],
  ),
  T('festival-newyear', 'New year', 'festival', bg('#020617', { particles: 'stars' }), [
    tl({
      t: '2027',
      y: 860,
      font: 'outfit',
      weight: 900,
      size: 300,
      fill: 'gold',
      in: 'zoom-in',
      loop: 'shimmer',
      particles: 'confetti',
    }),
    tl({
      t: 'Happy New Year',
      y: 1080,
      font: 'dancing-script',
      weight: 700,
      size: 100,
      delay: 700,
    }),
  ]),
  T('festival-christmas', 'Christmas', 'festival', bg('#14532D', { particles: 'snow' }), [
    sticker('🎄', 540, 620, 260, 'swing'),
    tl({
      t: 'Merry Christmas',
      y: 940,
      font: 'great-vibes',
      weight: 400,
      size: 150,
      in: 'letters',
      loop: 'float',
    }),
  ]),
  T('festival-eid', 'Eid', 'festival', bg('#0C1A3A', { particles: 'stars' }), [
    sticker('🌙', 540, 620, 240, 'float'),
    tl({
      t: 'Eid Mubarak',
      y: 940,
      font: 'playfair-display',
      weight: 700,
      size: 130,
      fill: 'gold',
      in: 'light-sweep',
      loop: 'shimmer',
    }),
  ]),
  T('offer-percent', '50% off', 'offers', bg('#111827'), [
    tl({
      t: '50%',
      y: 820,
      font: 'archivo-black',
      weight: 400,
      size: 320,
      fill: 'flame',
      in: 'zoom-in',
      loop: 'pulse',
    }),
    tl({
      t: 'OFF EVERYTHING',
      y: 1060,
      font: 'oswald',
      weight: 700,
      size: 90,
      ls: 0.15,
      box: 'solid',
      boxFill: '#F97316',
      boxOpacity: 1,
      delay: 400,
    }),
  ]),
  T('offer-code', 'Promo code', 'offers', bg('pastel-dream'), [
    tl({ t: 'Use code', y: 820, font: 'poppins', weight: 500, size: 64, fill: '#1E1B4B' }),
    tl({
      t: 'HELLO20',
      y: 980,
      font: 'jetbrains-mono',
      weight: 800,
      size: 140,
      fill: '#1E1B4B',
      box: 'outline',
      boxFill: '#1E1B4B',
      boxOpacity: 1,
      in: 'typewriter',
      loop: 'underline',
    }),
  ]),
  T('event-invite', 'Event invite', 'events', bg('dusk'), [
    tl({
      t: 'YOU’RE INVITED',
      y: 640,
      font: 'montserrat',
      weight: 600,
      size: 52,
      ls: 0.35,
      in: 'fade-in',
    }),
    tl({
      t: 'Launch Night',
      y: 860,
      font: 'playfair-display',
      weight: 800,
      size: 150,
      in: 'words',
      delay: 300,
    }),
    tl({
      t: 'Fri 20 Dec · 7 PM',
      y: 1060,
      font: 'montserrat',
      weight: 500,
      size: 56,
      box: 'pill',
      boxFill: '#FFFFFF',
      boxOpacity: 0.2,
      delay: 900,
    }),
  ]),
  T(
    'event-countdown',
    'Countdown',
    'events',
    bg('#0F172A', { pattern: 'rays', patternColor: '#38BDF8' }),
    [
      tl({
        t: '3 DAYS TO GO',
        y: 960,
        font: 'bebas-neue',
        weight: 400,
        size: 200,
        fill: 'sky',
        in: 'stagger-in',
        loop: 'pulse',
        glow: '#38BDF8',
      }),
    ],
  ),
  T('news-breaking', 'Breaking', 'news', bg('#F8FAFC'), [
    tl({
      t: 'BREAKING',
      y: 700,
      font: 'oswald',
      weight: 700,
      size: 70,
      ls: 0.2,
      box: 'solid',
      boxFill: '#DC2626',
      boxOpacity: 1,
      in: 'slide-in',
      loop: 'blink',
    }),
    tl({
      t: 'Our new office opens in Pune',
      y: 920,
      font: 'lora',
      weight: 700,
      size: 96,
      fill: '#0F172A',
      in: 'words',
      delay: 300,
    }),
  ]),
  T('news-headline', 'Headline', 'news', bg('#0F172A'), [
    tl({
      t: 'Today’s headline',
      y: 960,
      font: 'dm-serif-display',
      weight: 400,
      size: 130,
      fill: '#F8FAFC',
      box: 'highlight',
      boxFill: '#2563EB',
      boxOpacity: 1,
      in: 'light-sweep',
    }),
  ]),
  T('social-vibes', 'Good vibes', 'social', bg('tropic', { particles: 'bubbles' }), [
    tl({
      t: 'good vibes only',
      y: 960,
      font: 'caveat',
      weight: 700,
      size: 150,
      in: 'letters',
      loop: 'wave',
    }),
    sticker('🌴', 820, 1240, 180, 'swing'),
  ]),
  T('social-mood', 'Mood', 'social', bg('#FFE4E6'), [
    tl({
      t: 'current mood:',
      y: 820,
      font: 'space-mono',
      weight: 400,
      size: 52,
      fill: '#881337',
      in: 'typewriter',
    }),
    tl({
      t: 'coffee & code',
      y: 980,
      font: 'pacifico',
      weight: 400,
      size: 120,
      fill: 'peach',
      in: 'blur-in',
      delay: 1200,
      loop: 'float',
    }),
    sticker('☕', 540, 1240, 180, 'float', 1500),
  ]),
  T('social-curved', 'Circle text', 'social', bg('galaxy'), [
    tl({
      t: '• STAY WEIRD • STAY KIND • STAY WEIRD ',
      y: 960,
      font: 'space-grotesk',
      weight: 700,
      size: 60,
      ls: 0.1,
      curve: 100,
      w: 640,
      in: 'fade-in',
      loop: 'spin',
      fill: 'holo',
    }),
    sticker('🌀', 540, 960, 200, 'pulse'),
  ]),
];

// ─── saved designs (drafts, my templates, colour themes) ──────────────────────

export const STUDIO_DESIGN_KINDS = ['draft', 'template'] as const;
export type StudioDesignKind = (typeof STUDIO_DESIGN_KINDS)[number];

export const SaveStudioDesignSchema = z.object({
  kind: z.enum(STUDIO_DESIGN_KINDS),
  name: z.string().trim().min(1).max(80),
  design: StudioDesignSchema,
});
export type SaveStudioDesign = z.input<typeof SaveStudioDesignSchema>;

export interface SavedStudioDesign {
  designId: string;
  kind: StudioDesignKind;
  name: string;
  design: StudioDesign;
  createdAt: string;
  updatedAt: string;
}

/** Your saved colours, gradients and favourite fonts, synced across devices. */
export const StudioPrefsSchema = z.object({
  favouriteFonts: z.array(z.string().max(40)).max(40).default([]),
  recentColors: z.array(HEX).max(24).default([]),
  savedFills: z
    .array(z.object({ name: z.string().trim().min(1).max(40), fill: StudioFillSchema }))
    .max(40)
    .default([]),
});
export type StudioPrefs = z.infer<typeof StudioPrefsSchema>;

/** Export formats and what each holds. */
export const STUDIO_EXPORTS = ['png', 'jpg', 'gif', 'mp4'] as const;
export type StudioExport = (typeof STUDIO_EXPORTS)[number];
