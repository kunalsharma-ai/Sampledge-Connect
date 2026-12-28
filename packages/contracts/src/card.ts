import { z } from 'zod';
import { LibraryIdSchema } from './creative-library.js';
import { greetingOccasion } from './greetings.js';
import { STUDIO_FONT_IDS } from './text-studio.js';
import {
  brandMedia,
  CardBrandSchema,
  CreativeMediaPathSchema,
  EMOJI_EFFECT_IDS,
  EmojiCharSchema,
  EMOJI_ART_STYLES,
} from './creative-base.js';

/**
 * Studio cards (docs/creative-studio.md → Cards). A card is data: one or two pages of layers on
 * a 360 × 480 sheet, how it opens, what falls or floats over it, and a tune. The message
 * carries the whole card; `card-studio.ts` turns it into the same drawing on web and phone.
 */
export const CARD_W = 360;
export const CARD_H = 480;
export const CARD_LAYERS_MAX = 24;
export const CARD_TEXT_MAX = 600;

export const CARD_STYLES = [
  { id: 'luxury', name: 'Luxury' },
  { id: 'minimalist', name: 'Minimalist' },
  { id: 'traditional', name: 'Traditional Indian' },
  { id: 'corporate', name: 'Corporate' },
  { id: 'modern3d', name: 'Modern 3D' },
  { id: 'celebration', name: 'Animated celebration' },
  { id: 'romantic', name: 'Romantic' },
  { id: 'nature', name: 'Nature' },
  { id: 'typography', name: 'Typography' },
] as const;
export type CardStyleId = (typeof CARD_STYLES)[number]['id'];

/** What happens when somebody taps the card. */
export const CARD_OPENINGS = [
  { id: 'none', name: 'Already open', pages: 1 },
  { id: 'envelope', name: 'Envelope', pages: 1 },
  { id: 'gift', name: '3D gift box', pages: 1 },
  { id: 'book', name: 'Folded card', pages: 2 },
  { id: 'doors', name: 'Two doors', pages: 2 },
  { id: 'candles', name: 'Blow out the candles', pages: 2 },
] as const;
export type CardOpening = (typeof CARD_OPENINGS)[number]['id'];

/** What moves over the whole card. `fall` and `rise` use any emoji you choose. */
export const CARD_AMBIENTS = [
  { id: 'none', name: 'Nothing' },
  { id: 'confetti', name: 'Confetti' },
  { id: 'fireworks', name: 'Fireworks' },
  { id: 'sparkle', name: 'Sparkles' },
  { id: 'glow', name: 'Soft lights' },
  { id: 'snow', name: 'Snow' },
  { id: 'rain', name: 'Rain' },
  { id: 'rays', name: 'Turning rays' },
  { id: 'fall', name: 'Falling emoji' },
  { id: 'rise', name: 'Rising emoji' },
] as const;
export type CardAmbient = (typeof CARD_AMBIENTS)[number]['id'];

export const CARD_FRAMES = [
  { id: 'none', name: 'No frame' },
  { id: 'line', name: 'Fine line' },
  { id: 'double', name: 'Double line' },
  { id: 'deco', name: 'Art deco' },
  { id: 'corners', name: 'Ornate corners' },
  { id: 'scallop', name: 'Scallops' },
  { id: 'dots', name: 'Pearls' },
  { id: 'toran', name: 'Marigold toran' },
  { id: 'bunting', name: 'Bunting' },
  { id: 'lights', name: 'String lights' },
  { id: 'leaves', name: 'Leaves' },
] as const;
export const CARD_PATTERNS = [
  { id: 'none', name: 'Plain' },
  { id: 'dots', name: 'Dots' },
  { id: 'stripes', name: 'Stripes' },
  { id: 'mandala', name: 'Mandala' },
  { id: 'jaali', name: 'Jaali lattice' },
  { id: 'waves', name: 'Waves' },
  { id: 'hearts', name: 'Hearts' },
  { id: 'stars', name: 'Stars' },
  { id: 'burst', name: 'Sunburst' },
  { id: 'hills', name: 'Hills' },
  { id: 'split', name: 'Colour block' },
] as const;
export const CARD_DECORS = [
  { id: 'divider', name: 'Divider' },
  { id: 'flourish', name: 'Flourish' },
  { id: 'panel', name: 'Panel' },
  { id: 'circle', name: 'Circle' },
  { id: 'ribbon', name: 'Ribbon' },
  { id: 'rangoli', name: 'Rangoli' },
  { id: 'laurel', name: 'Laurel' },
  { id: 'heart', name: 'Heart' },
  { id: 'star', name: 'Star' },
  { id: 'sprig', name: 'Sprig' },
  { id: 'balloon', name: 'Balloon' },
] as const;
/** Objects built in real 3D that turn slowly. */
export const CARD_OBJECTS = [
  { id: 'cake', name: 'Cake', still: '🎂' },
  { id: 'gift', name: 'Gift box', still: '🎁' },
  { id: 'heart', name: 'Heart', still: '❤️' },
  { id: 'star', name: 'Star', still: '⭐' },
  { id: 'coin', name: 'Medal', still: '🏅' },
  { id: 'cube', name: 'Picture cube', still: '🎁' },
  { id: 'orbit', name: 'Carousel', still: '🎠' },
  { id: 'lantern', name: 'Lantern', still: '🏮' },
  { id: 'tree', name: 'Tree', still: '🎄' },
] as const;
export const CARD_TEXT_EFFECTS = [
  { id: 'none', name: 'Plain' },
  { id: 'shadow', name: 'Soft shadow' },
  { id: 'glow', name: 'Glow' },
  { id: 'neon', name: 'Neon' },
  { id: 'gold', name: 'Gold foil' },
  { id: 'shimmer', name: 'Shimmer' },
  { id: 'outline', name: 'Outline' },
  { id: 'block', name: '3D letters' },
] as const;
export const CARD_ENTRANCES = [
  { id: 'none', name: 'At once' },
  { id: 'fade', name: 'Fade in' },
  { id: 'up', name: 'Rise' },
  { id: 'zoom', name: 'Pop' },
  { id: 'flip', name: '3D flip' },
  { id: 'wipe', name: 'Write on' },
] as const;
export const CARD_SHAPES = [
  { id: 'free', name: 'As it is' },
  { id: 'rounded', name: 'Rounded' },
  { id: 'circle', name: 'Circle' },
  { id: 'arch', name: 'Arch' },
  { id: 'heart', name: 'Heart' },
  { id: 'polaroid', name: 'Polaroid' },
] as const;
/** Tunes made for the studio, or old enough to belong to everybody (docs → Licences). */
export const CARD_TUNES = [
  { id: 'none', name: 'No music' },
  { id: 'birthday', name: 'Happy Birthday' },
  { id: 'music-box', name: 'Music box' },
  { id: 'canon', name: 'Canon in D' },
  { id: 'joy', name: 'Ode to Joy' },
  { id: 'jingle', name: 'Jingle Bells' },
  { id: 'auld', name: 'Auld Lang Syne' },
  { id: 'utsav', name: 'Utsav (festive)' },
  { id: 'raga', name: 'Evening raga' },
  { id: 'lullaby', name: 'Lullaby' },
  { id: 'fanfare', name: 'Bright fanfare' },
] as const;
export type CardTune = (typeof CARD_TUNES)[number]['id'];
export const cardTunePath = (id: CardTune): string => `/creative/music/${id}.mp3`;

type Ids<T extends readonly { id: string }[]> = [T[number]['id'], ...T[number]['id'][]];
const ids = <const T extends readonly { id: string }[]>(list: T) =>
  z.enum(list.map((x) => x.id) as Ids<T>);

export const CardColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i, 'Not a colour');
const place = {
  id: z.string().regex(/^[a-z0-9]{1,12}$/),
  /** The middle of the layer; it may hang over the edge. */
  x: z.number().min(-180).max(540),
  y: z.number().min(-240).max(720),
  w: z.number().min(10).max(720),
  rot: z.number().min(-180).max(180).default(0),
  move: z.enum(EMOJI_EFFECT_IDS).default('none'),
  enter: ids(CARD_ENTRANCES).default('none'),
};
const art = { e: EmojiCharSchema, s: z.enum(EMOJI_ART_STYLES).default('3d') };

export const CardTextLayerSchema = z
  .object({
    ...place,
    k: z.literal('text'),
    text: z.string().max(CARD_TEXT_MAX),
    font: z.enum(STUDIO_FONT_IDS as [string, ...string[]]),
    size: z.number().min(6).max(140),
    weight: z.number().int().min(300).max(900).default(400),
    italic: z.boolean().default(false),
    color: CardColorSchema,
    align: z.enum(['left', 'center', 'right']).default('center'),
    fx: ids(CARD_TEXT_EFFECTS).default('none'),
    line: z.number().min(0.7).max(2.4).default(1.3),
    gap: z.number().min(-3).max(16).default(0),
  })
  .strict();
export const CardArtLayerSchema = z.object({ ...place, k: z.literal('art'), ...art }).strict();
export const CardPictureLayerSchema = z
  .object({
    ...place,
    k: z.literal('pic'),
    img: CreativeMediaPathSchema,
    shape: ids(CARD_SHAPES).default('rounded'),
    /** Height for its width; 1 is square. */
    ratio: z.number().min(0.2).max(4).default(1),
  })
  .strict();
export const CardDecorLayerSchema = z
  .object({
    ...place,
    k: z.literal('decor'),
    d: ids(CARD_DECORS),
    color: CardColorSchema,
    /** Height of a panel. */
    h: z.number().min(4).max(480).optional(),
    alpha: z.number().min(0.05).max(1).default(1),
  })
  .strict();
export const CardObjectLayerSchema = z
  .object({
    ...place,
    k: z.literal('obj'),
    o: ids(CARD_OBJECTS),
    a: CardColorSchema,
    b: CardColorSchema,
    /** Emoji on its sides, for the ones that show pictures. */
    e: z.array(EmojiCharSchema).max(6).default([]),
  })
  .strict();
export const CardLayerSchema = z.discriminatedUnion('k', [
  CardTextLayerSchema,
  CardArtLayerSchema,
  CardPictureLayerSchema,
  CardDecorLayerSchema,
  CardObjectLayerSchema,
]);
export type CardLayer = z.infer<typeof CardLayerSchema>;
export type CardTextLayer = z.infer<typeof CardTextLayerSchema>;

export const CardPageSchema = z
  .object({
    colors: z.array(CardColorSchema).min(1).max(3),
    /** Degrees; -1 spreads from the middle. */
    angle: z.number().int().min(-1).max(360).default(160),
    img: CreativeMediaPathSchema.optional(),
    pattern: ids(CARD_PATTERNS).default('none'),
    ink: CardColorSchema.default('#ffffff'),
    frame: ids(CARD_FRAMES).default('none'),
    frameColor: CardColorSchema.default('#d4a94e'),
    layers: z.array(CardLayerSchema).max(CARD_LAYERS_MAX),
  })
  .strict();
export type CardPage = z.infer<typeof CardPageSchema>;

export const CardDesignSchema = z
  .object({
    v: z.literal(1),
    title: z.string().trim().min(1).max(80),
    occasion: LibraryIdSchema.optional(),
    style: ids(CARD_STYLES).default('minimalist'),
    pages: z.array(CardPageSchema).min(1).max(2),
    opening: ids(CARD_OPENINGS).default('none'),
    ambient: ids(CARD_AMBIENTS).default('none'),
    /** For falling and rising emoji. */
    ambientArt: z.array(EmojiCharSchema).max(4).default([]),
    /** Envelope, gift box and confetti colours. */
    accent: CardColorSchema.default('#c2185b'),
    accent2: CardColorSchema.default('#ffd166'),
    tune: ids(CARD_TUNES).default('none'),
    /** Fill `{name}` and `{from}` in the texts. */
    to: z.string().trim().max(60).default(''),
    from: z.string().trim().max(80).default(''),
    brand: CardBrandSchema.optional(),
  })
  .strict()
  .refine((c) => c.pages.length >= cardPagesFor(c.opening), 'This opening needs a second page')
  .refine(
    (c) => new Set(c.pages.flatMap((p) => p.layers.map((l) => l.id))).size === cardLayerCount(c),
    'Two layers have the same id',
  );
export type CardDesign = z.infer<typeof CardDesignSchema>;

const cardLayerCount = (c: { pages: { layers: unknown[] }[] }) =>
  c.pages.reduce((n, p) => n + p.layers.length, 0);
export const cardPagesFor = (o: CardOpening): number =>
  CARD_OPENINGS.find((x) => x.id === o)?.pages ?? 1;

/** Puts the names in. A line that greets nobody ("Dear ,") is left out. */
export function fillCardText(text: string, names: { to?: string; from?: string }): string {
  return text
    .split('\n')
    .filter((l) => !((l.includes('{name}') && !names.to) || (l.includes('{from}') && !names.from)))
    .join('\n')
    .replaceAll('{name}', names.to ?? '')
    .replaceAll('{from}', names.from ?? '');
}

/** The words on a card, page by page: what search, notifications and older apps show. */
export function cardText(c: CardDesign): string {
  const words = c.pages.slice(0, cardPagesFor(c.opening)).flatMap((p) =>
    p.layers
      .filter((l): l is CardTextLayer => l.k === 'text')
      .sort((a, b) => a.y - b.y)
      .map((l) =>
        fillCardText(l.text, c)
          .replace(/\s*\n\s*/g, ' ')
          .trim(),
      ),
  );
  const emoji = (c.occasion && greetingOccasion(c.occasion)?.emoji) || '💌';
  return `${emoji} ${[...new Set(words.filter(Boolean))].join('\n') || c.title}`.slice(0, 3000);
}

/** The uploaded pictures on a card. */
export const cardMedia = (c: CardDesign): string[] => [
  ...new Set([
    ...brandMedia(c.brand),
    ...c.pages.flatMap((p) => [
      ...(p.img ? [p.img] : []),
      ...p.layers.flatMap((l) => (l.k === 'pic' ? [l.img] : [])),
    ]),
  ]),
];
