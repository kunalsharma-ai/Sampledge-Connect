import { z } from 'zod';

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
  { id: 'jump', name: 'Jump' },
  { id: 'dance', name: 'Dance' },
  { id: 'swing', name: 'Swing' },
  { id: 'sway', name: '3D sway' },
  { id: 'shake', name: 'Shake' },
  { id: 'tada', name: 'Ta-da' },
  { id: 'zoom', name: 'Zoom' },
] as const;
export type EmojiEffect = (typeof EMOJI_EFFECTS)[number]['id'];
export const EMOJI_EFFECT_IDS = EMOJI_EFFECTS.map((x) => x.id) as [EmojiEffect, ...EmojiEffect[]];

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

export const CREATIVE_MEDIA_PATTERN =
  '/v1/creative/media/[A-Za-z0-9_-]{32}/[a-f0-9]{24}\\.[a-f0-9]{24}';
/**
 * A picture somebody uploaded to the studio. The link is signed by the server, can't be
 * guessed and never changes, so it opens in every chat, also across organizations. Links to
 * anywhere else are refused.
 */
export const CreativeMediaPathSchema = z
  .string()
  .max(200)
  .regex(new RegExp(`^${CREATIVE_MEDIA_PATTERN}$`), 'Not a studio picture');

/**
 * The company strip at the foot of a card. With `org` the server fills in the name, logo and
 * colour from the organization itself, and only for people its rules allow, so nobody can sign
 * as another company. Without it, they are the sender's own (personal accounts).
 */
export const CREATIVE_LOGO_PATTERN = '/v1/branding/logo/[a-f0-9]{24}\\?v=[A-Za-z0-9_-]{8,24}';
export const CardBrandSchema = z
  .object({
    org: z.boolean().default(false),
    name: z.string().trim().max(60).default(''),
    logo: z
      .string()
      .max(200)
      .regex(
        new RegExp(`^(?:${CREATIVE_MEDIA_PATTERN}|${CREATIVE_LOGO_PATTERN})$`),
        'Not a studio picture',
      )
      .optional(),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i, 'Not a colour')
      .default('#12825c'),
    /** A line under the name: "Asha Rao, Sales Director". */
    sign: z.string().trim().max(80).default(''),
  })
  .strict();
export type CardBrand = z.infer<typeof CardBrandSchema>;
/** Height of the strip on a card that is 360 wide. */
export const CARD_BRAND_H = 40;
/** The uploaded logo on a strip (an organization's own logo is not an upload). */
export const brandMedia = (b?: CardBrand): string[] =>
  b?.logo?.startsWith('/v1/creative/') ? [b.logo] : [];
/** The strip in words, for search and email. */
export const brandText = (b?: CardBrand): string =>
  b ? [b.name, b.sign].filter(Boolean).join(' · ') : '';
