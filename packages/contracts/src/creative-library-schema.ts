import { z } from 'zod';
import { CARD_AMBIENTS, CARD_TUNES, CardColorSchema, CardDesignSchema } from './card.js';
import { EmojiCharSchema } from './creative-base.js';
import {
  LibraryIdSchema,
  type LibraryDesign,
  type LibraryKind,
  type LibraryOccasion,
  type LibrarySticker,
} from './creative-library.js';
import { StickerSpecSchema, type CreativeMessage } from './creative.js';
import { GREETING_TONES, GreetingCategorySchema, type GreetingTone } from './greetings.js';
import { HtmlCardSchema } from './html-card.js';

export const OCCASION_OBJECTS = [
  { id: 'gift', name: 'Gift box' },
  { id: 'cake', name: 'Cake with candles' },
  { id: 'heart', name: 'Heart' },
  { id: 'star', name: 'Star' },
  { id: 'coin', name: 'Medal' },
  { id: 'cube', name: 'Photo cube' },
  { id: 'orbit', name: 'Circling emoji' },
  { id: 'lantern', name: 'Lantern' },
  { id: 'tree', name: 'Tree' },
] as const;

const ids = <T extends string>(list: readonly { id: T }[]) =>
  z.enum(list.map((x) => x.id) as [T, ...T[]]);

export const LibraryOccasionSchema = z
  .object({
    id: LibraryIdSchema,
    name: z.string().trim().min(2, 'Give the occasion a name').max(60),
    category: GreetingCategorySchema,
    emoji: EmojiCharSchema,
    months: z.array(z.number().int().min(1).max(12)).max(12).default([]),
    titles: z.array(z.string().trim().min(1).max(80)).min(1, 'Write at least one headline').max(6),
    messages: z
      .array(
        z
          .object({
            tone: z.enum(GREETING_TONES.map((t) => t.id) as [GreetingTone, ...GreetingTone[]]),
            text: z.string().trim().min(1).max(400),
          })
          .strict(),
      )
      .min(1, 'Write at least one message')
      .max(6),
    keywords: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
    quiet: z.boolean().default(false),
    look: z
      .object({
        a: CardColorSchema,
        b: CardColorSchema,
        c: CardColorSchema,
        art: z.array(EmojiCharSchema).length(5, 'Choose five emoji'),
        ambient: ids(CARD_AMBIENTS).default('none'),
        fall: z.array(EmojiCharSchema).max(4).default([]),
        obj: ids(OCCASION_OBJECTS).default('gift'),
        tune: ids(CARD_TUNES).default('none'),
      })
      .strict(),
  })
  .strict();

export const LibraryDesignSchema = z
  .object({
    id: LibraryIdSchema,
    name: z.string().trim().min(2, 'Give the design a name').max(60),
    occasionId: LibraryIdSchema,
    creative: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('card'), card: CardDesignSchema }).strict(),
      z.object({ kind: z.literal('html'), card: HtmlCardSchema }).strict(),
    ]),
  })
  .strict();

export const LibraryStickerSchema = z
  .object({
    id: LibraryIdSchema,
    name: z.string().trim().min(2, 'Give the sticker a name').max(60),
    pack: z.string().trim().min(2, 'Choose a pack').max(30),
    spec: StickerSpecSchema,
  })
  .strict();

export const LIBRARY_SCHEMAS = {
  occasion: LibraryOccasionSchema,
  design: LibraryDesignSchema,
  sticker: LibraryStickerSchema,
} as const;

/** One line of the Console's list. */
export type LibraryEntry = {
  live: boolean;
  updatedAt: string;
} & (
  | { kind: 'occasion'; data: LibraryOccasion }
  | { kind: 'design'; data: LibraryDesign }
  | { kind: 'sticker'; data: LibrarySticker }
);
export interface LibraryEntryList {
  entries: LibraryEntry[];
}
/** GET /v1/platform/creative-library/from-link: a design somebody made in the studio. */
export interface LibraryFromLink {
  creative: CreativeMessage;
}
/** PUT /v1/platform/creative-library/:kind/:id */
export const SaveLibraryEntrySchema = z.object({ live: z.boolean(), data: z.unknown() }).strict();
export const isLibraryKind = (k: string): k is LibraryKind => k in LIBRARY_SCHEMAS;
