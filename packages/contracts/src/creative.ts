import { z } from 'zod';

/**
 * Creative Studio (docs/creative-studio.md): emoji art, stickers and cards sent in chats.
 * Everything rides on an ordinary message as `metadata.creative`; `content.text` always holds
 * a plain version, so search, notifications, the archive and older apps keep working.
 */

/** Where the emoji pictures are served from, on the web address of this SampConnect. */
export const EMOJI_ART_BASE = '/creative/emoji';
export const EMOJI_ART_STYLES = ['3d', 'anim'] as const;
/** `3d` = a 3D picture; `anim` = a 3D picture that really moves (never a still one). */
export type EmojiArtStyle = (typeof EMOJI_ART_STYLES)[number];

/** File name of an emoji's pictures: its code points without the text/picture mark (FE0F). */
export function emojiKey(emoji: string): string {
  return [...emoji]
    .map((c) => c.codePointAt(0)!.toString(16).padStart(4, '0'))
    .filter((h) => h !== 'fe0f')
    .join('-');
}
export const emojiArtPath = (emoji: string, style: EmojiArtStyle): string =>
  `${EMOJI_ART_BASE}/${style}/${emojiKey(emoji)}.webp`;

/** How an emoji moves in the chat, on top of its own animation. */
export const EMOJI_EFFECTS = [
  { id: 'none', name: 'Still' },
  { id: 'bounce', name: 'Bounce' },
  { id: 'float', name: 'Float' },
  { id: 'spin', name: 'Spin' },
  { id: 'pulse', name: 'Pulse' },
  { id: 'wiggle', name: 'Wiggle' },
] as const;
export type EmojiEffect = (typeof EMOJI_EFFECTS)[number]['id'];
const EFFECT_IDS = EMOJI_EFFECTS.map((x) => x.id) as [EmojiEffect, ...EmojiEffect[]];

/** One emoji: letters and markup are refused, so it can never be used to slip in a path. */
export const EmojiCharSchema = z
  .string()
  .min(1)
  .max(40)
  .refine(
    (s) => /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3)/u.test(s),
    'Not an emoji',
  )
  .refine((s) => !/[\p{L}\s<>"'/\\.]/u.test(s.replace('\u2139', '')), 'Not an emoji');

export const MAX_EMOJI_ART = 12;
export const EmojiArtItemSchema = z
  .object({ e: EmojiCharSchema, s: z.enum(EMOJI_ART_STYLES) })
  .strict();
export type EmojiArtItem = z.infer<typeof EmojiArtItemSchema>;

export const EmojiArtMessageSchema = z
  .object({
    kind: z.literal('emoji'),
    items: z.array(EmojiArtItemSchema).min(1).max(MAX_EMOJI_ART),
    effect: z.enum(EFFECT_IDS).default('none'),
  })
  .strict();

export const CreativeMessageSchema = z.discriminatedUnion('kind', [EmojiArtMessageSchema]);
export type CreativeMessage = z.infer<typeof CreativeMessageSchema>;
export type CreativeMessageInput = z.input<typeof CreativeMessageSchema>;
export type EmojiArtMessage = z.infer<typeof EmojiArtMessageSchema>;

/** What a message shows, or null for messages that aren't from the studio. */
export function creativeOf(m: { metadata?: Record<string, unknown> }): CreativeMessage | null {
  if (!m.metadata?.creative) return null;
  const r = CreativeMessageSchema.safeParse(m.metadata.creative);
  return r.success ? r.data : null;
}

/** The plain text of an emoji message: the emoji, then the words on their own line. */
export const emojiArtText = (items: readonly EmojiArtItem[], words = ''): string =>
  [items.map((x) => x.e).join(''), words.trim()].filter(Boolean).join('\n');
/** The words under the emoji (empty when there are none), from the message's text. */
export function emojiArtWords(text: string): string {
  const i = text.indexOf('\n');
  return i < 0 ? '' : text.slice(i + 1);
}

/**
 * The text stored with a studio message. The server writes it, so what search, notifications
 * and older apps show always matches what the message draws.
 */
export function creativeText(c: { items: readonly EmojiArtItem[] }, text: string): string {
  return emojiArtText(c.items, emojiArtWords(text));
}

/**
 * Your recents, favourites and collections. A reference is a letter and what it points at:
 * `e:😀` a plain emoji, `3:😀` its 3D picture, `a:😀` its animated picture. They are part of
 * your appearance, so they follow you to every device and queue offline.
 */
export const CREATIVE_RECENT_MAX = 32;
export const CREATIVE_FAVOURITES_MAX = 120;
export const CREATIVE_COLLECTIONS_MAX = 12;
export const CREATIVE_COLLECTION_ITEMS_MAX = 60;
export const CreativeRefSchema = z
  .string()
  .min(3)
  .max(48)
  .regex(/^[a-z0-9]:/);
export const CreativeCollectionSchema = z
  .object({
    id: z.string().min(1).max(24),
    name: z.string().trim().min(1).max(32),
    refs: z.array(CreativeRefSchema).max(CREATIVE_COLLECTION_ITEMS_MAX).default([]),
  })
  .strict();
export type CreativeCollection = z.infer<typeof CreativeCollectionSchema>;
export const CreativePrefsSchema = z
  .object({
    recent: z.array(CreativeRefSchema).max(CREATIVE_RECENT_MAX).default([]),
    favourites: z.array(CreativeRefSchema).max(CREATIVE_FAVOURITES_MAX).default([]),
    collections: z.array(CreativeCollectionSchema).max(CREATIVE_COLLECTIONS_MAX).default([]),
    /** Skin tone for people and hands: 0 = the usual yellow, 1 (light) to 5 (dark). */
    tone: z.number().int().min(0).max(5).default(0),
  })
  .strict();
export type CreativePrefs = z.infer<typeof CreativePrefsSchema>;
export const EMPTY_CREATIVE_PREFS: CreativePrefs = {
  recent: [],
  favourites: [],
  collections: [],
  tone: 0,
};

export const emojiRef = (emoji: string, style?: EmojiArtStyle | null): string =>
  `${style === '3d' ? '3' : style === 'anim' ? 'a' : 'e'}:${emoji}`;
/** The emoji a reference points at, or null for other kinds. */
export function emojiOfRef(ref: string): { e: string; s: EmojiArtStyle | null } | null {
  const e = ref.slice(2);
  if (!e || !EmojiCharSchema.safeParse(e).success) return null;
  if (ref.startsWith('e:')) return { e, s: null };
  if (ref.startsWith('3:')) return { e, s: '3d' };
  if (ref.startsWith('a:')) return { e, s: 'anim' };
  return null;
}

export const pushCreativeRecent = (p: CreativePrefs, ref: string): CreativePrefs => ({
  ...p,
  recent: [ref, ...p.recent.filter((r) => r !== ref)].slice(0, CREATIVE_RECENT_MAX),
});
export const toggleCreativeFavourite = (p: CreativePrefs, ref: string): CreativePrefs => ({
  ...p,
  favourites: p.favourites.includes(ref)
    ? p.favourites.filter((r) => r !== ref)
    : [ref, ...p.favourites].slice(0, CREATIVE_FAVOURITES_MAX),
});
/** Adds to a collection, or takes it out when it is already there. */
export const toggleInCollection = (p: CreativePrefs, id: string, ref: string): CreativePrefs => ({
  ...p,
  collections: p.collections.map((c) =>
    c.id !== id
      ? c
      : {
          ...c,
          refs: c.refs.includes(ref)
            ? c.refs.filter((r) => r !== ref)
            : [ref, ...c.refs].slice(0, CREATIVE_COLLECTION_ITEMS_MAX),
        },
  ),
});
