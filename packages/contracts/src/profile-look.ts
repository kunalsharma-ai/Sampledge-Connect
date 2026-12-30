import { z } from 'zod';
import type { CoverFraming } from './profile-cover.js';

/**
 * Avatar & Cover Studio (docs/avatar-cover-studio.md). A design is a short recipe of ids; the
 * picture itself is drawn in the app and saved as an ordinary profile photo or cover, so every
 * list, chat and older app shows it without knowing about the studio.
 */

export const LOOK_FRAMES = [
  { id: 'none', name: 'None' },
  { id: 'royal', name: 'Royal' },
  { id: 'neon', name: 'Neon' },
  { id: 'rainbow', name: 'Rainbow' },
  { id: 'minimal', name: 'Minimal' },
  { id: 'gaming', name: 'Gaming' },
  { id: 'party', name: 'Party' },
  { id: 'lotus', name: 'Lotus' },
  { id: 'pro', name: 'Pro' },
  { id: 'orbit', name: 'Orbit' },
] as const;
export type LookFrameId = (typeof LOOK_FRAMES)[number]['id'];

/** How the photo moves on the profile page. Lists and chats always show it still. */
export const LOOK_MOTIONS = [
  { id: 'none', name: 'Still' },
  { id: 'float', name: 'Float' },
  { id: 'pulse', name: 'Breathe' },
  { id: 'glow', name: 'Glow' },
] as const;
export type LookMotionId = (typeof LOOK_MOTIONS)[number]['id'];

export const LOOK_PALETTES = {
  blue: ['#1c35c4', '#3f8cff', '#a5dcff'],
  violet: ['#4a1fa8', '#9a5cf6', '#ecc2ff'],
  teal: ['#04545e', '#10a3a0', '#9df5e2'],
  coral: ['#a82650', '#ff6f61', '#ffd0a8'],
  amber: ['#9a3f06', '#f28a1c', '#ffe39a'],
  green: ['#0a5a3c', '#22a86b', '#c3f7b8'],
  pink: ['#96206e', '#ee5fb0', '#ffd3ee'],
  navy: ['#141c4a', '#3a55a8', '#b3ccff'],
  rose: ['#7a1a3a', '#d6476f', '#ffc6d6'],
  sand: ['#6b4a1c', '#c99a4a', '#fff0c8'],
} as const satisfies Record<string, readonly [string, string, string]>;
export type LookPaletteId = keyof typeof LOOK_PALETTES;
export const LOOK_PALETTE_IDS = Object.keys(LOOK_PALETTES) as LookPaletteId[];

const ids = <T extends { id: string }>(list: readonly T[]) =>
  list.map((x) => x.id) as [T['id'], ...T['id'][]];

/** A design from the collection (`anime-street-spark`), `initials` or `upload`. */
export const LookDesignIdSchema = z
  .string()
  .max(60)
  .regex(/^[a-z0-9][a-z0-9-]*$/);

export const PhotoLookSchema = z.object({
  design: LookDesignIdSchema,
  palette: z.enum(LOOK_PALETTE_IDS as [LookPaletteId, ...LookPaletteId[]]),
  frame: z.enum(ids(LOOK_FRAMES)),
  motion: z.enum(ids(LOOK_MOTIONS)),
});
export type PhotoLook = z.infer<typeof PhotoLookSchema>;

export const COVER_TEXT_ALIGNS = ['left', 'center', 'right'] as const;
export const CoverLookSchema = z.object({
  design: LookDesignIdSchema,
  palette: z.enum(LOOK_PALETTE_IDS as [LookPaletteId, ...LookPaletteId[]]),
  /** Words drawn on the cover; none when missing. */
  text: z.string().trim().max(40).nullable().default(null),
  align: z.enum(COVER_TEXT_ALIGNS).default('left'),
});
export type CoverLook = z.infer<typeof CoverLookSchema>;

/** Older photos and covers kept for you. The oldest one you didn't pin makes room for the next. */
export const WARDROBE_LIMITS = { photo: 20, cover: 6 } as const;
export type WardrobeKind = keyof typeof WARDROBE_LIMITS;

export interface WardrobeItem {
  id: string;
  kind: WardrobeKind;
  name: string | null;
  pinned: boolean;
  photo: PhotoLook | null;
  cover: CoverLook | null;
  framing: CoverFraming | null;
  savedAt: string;
}

export const LOOK_FAVOURITES_MAX = 100;
export const LOOK_RECENT_MAX = 12;

/** GET /v1/me/look: only ever about yourself. */
export interface LookState {
  photo: PhotoLook | null;
  cover: CoverLook | null;
  /** Newest first. */
  wardrobe: WardrobeItem[];
  favourites: string[];
  recent: string[];
}

export const SetLookFavouriteSchema = z.object({ design: LookDesignIdSchema, on: z.boolean() });
export const UpdateWardrobeItemSchema = z.object({
  name: z.string().trim().max(40).nullable().optional(),
  pinned: z.boolean().optional(),
});

/** Ten matching sets: photo background, frame, movement and cover together. */
export const LOOK_IDENTITIES = [
  { id: 'professional', name: 'Professional', palette: 'navy', frame: 'pro', motion: 'none', cover: 'biz' }, // prettier-ignore
  { id: 'gamer', name: 'Gamer', palette: 'violet', frame: 'gaming', motion: 'glow', cover: 'neon' },
  { id: 'anime', name: 'Anime world', palette: 'pink', frame: 'neon', motion: 'float', cover: 'sakura' }, // prettier-ignore
  { id: 'nature', name: 'Nature', palette: 'green', frame: 'minimal', motion: 'none', cover: 'forest' }, // prettier-ignore
  { id: 'festival', name: 'Festival', palette: 'rose', frame: 'lotus', motion: 'glow', cover: 'diwali' }, // prettier-ignore
  { id: 'luxury', name: 'Luxury', palette: 'sand', frame: 'royal', motion: 'none', cover: 'lux' },
  { id: 'space', name: 'Space', palette: 'violet', frame: 'orbit', motion: 'float', cover: 'space' }, // prettier-ignore
  { id: 'party', name: 'Party', palette: 'coral', frame: 'party', motion: 'pulse', cover: 'bday' },
  { id: 'calm', name: 'Calm', palette: 'teal', frame: 'minimal', motion: 'none', cover: 'minimal' },
  { id: 'colourful', name: 'Colourful', palette: 'amber', frame: 'rainbow', motion: 'pulse', cover: 'holi' }, // prettier-ignore
] as const satisfies readonly {
  id: string;
  name: string;
  palette: LookPaletteId;
  frame: LookFrameId;
  motion: LookMotionId;
  cover: string;
}[];
