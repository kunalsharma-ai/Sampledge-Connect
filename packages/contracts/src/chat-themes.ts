import { z } from 'zod';
import { CHAT_THEME_LIBRARY } from './chat-theme-library.js';

/**
 * Chat themes: how conversations look (background and your message bubbles), chosen per person
 * and synced to all of their devices. They sit on top of the app theme (Midnight Executive,
 * Arctic Professional, …) and adapt to its light or dark mode. Owners and admins can set the
 * organization default and limit the choice.
 *
 * The visuals for each id live in @sampledge/design-tokens (`CHAT_THEME_VISUALS`).
 */
export const CHAT_THEME_CATEGORIES = [
  'classic',
  'gradient',
  'nature',
  'minimal',
  'abstract',
  'emoji',
  'premium',
  'solid',
  'office',
  'pattern',
  'color',
] as const;
export type ChatThemeCategory = (typeof CHAT_THEME_CATEGORIES)[number];

export const CHAT_THEMES = [
  { id: 'default', name: 'App theme', category: 'classic', description: 'Follows your app theme' },
  {
    id: 'executive-navy',
    name: 'Executive Navy',
    category: 'classic',
    description: 'Deep navy, crisp blue bubbles',
  },
  {
    id: 'graphite',
    name: 'Graphite',
    category: 'classic',
    description: 'Neutral charcoal and steel',
  },
  {
    id: 'slate-teal',
    name: 'Slate Teal',
    category: 'classic',
    description: 'Calm slate with teal',
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    category: 'classic',
    description: 'Black, white and grey only',
  },
  {
    id: 'skyline-office',
    name: 'Skyline Office',
    category: 'office',
    description: 'City skyline through the window',
  },
  {
    id: 'boardroom',
    name: 'Boardroom',
    category: 'office',
    description: 'Long table and tall windows',
  },
  { id: 'library', name: 'Library', category: 'office', description: 'Quiet shelves of books' },
  {
    id: 'open-studio',
    name: 'Open Studio',
    category: 'office',
    description: 'Desks, lamps and plants',
  },
  {
    id: 'glass-atrium',
    name: 'Glass Atrium',
    category: 'office',
    description: 'Steel-framed glass panes',
  },
  {
    id: 'corner-office',
    name: 'Corner Office',
    category: 'office',
    description: 'Skyline at dusk',
  },
  { id: 'blueprint', name: 'Blueprint', category: 'pattern', description: 'Fine engineering grid' },
  { id: 'linen', name: 'Linen', category: 'pattern', description: 'Soft woven texture' },
  { id: 'ledger', name: 'Ledger', category: 'pattern', description: 'Ruled notebook lines' },
  { id: 'hexagon', name: 'Hexagon', category: 'pattern', description: 'Light honeycomb' },
  { id: 'dot-matrix', name: 'Dot Matrix', category: 'pattern', description: 'Even dot grid' },
  { id: 'aurora', name: 'Aurora', category: 'color', description: 'Soft blue-violet glow' },
  { id: 'sandstone', name: 'Sandstone', category: 'color', description: 'Warm stone and bronze' },
  { id: 'evergreen', name: 'Evergreen', category: 'color', description: 'Forest green and sage' },
  { id: 'burgundy-club', name: 'Burgundy Club', category: 'color', description: 'Wine and brass' },
  ...CHAT_THEME_LIBRARY,
] as const satisfies readonly {
  id: string;
  name: string;
  category: ChatThemeCategory;
  description: string;
}[];

export const CHAT_THEME_IDS = CHAT_THEMES.map((t) => t.id) as unknown as readonly [
  (typeof CHAT_THEMES)[number]['id'],
  ...(typeof CHAT_THEMES)[number]['id'][],
];
export type ChatThemeId = (typeof CHAT_THEMES)[number]['id'];
export const ChatThemeIdSchema = z.enum(CHAT_THEME_IDS);
export const DEFAULT_CHAT_THEME: ChatThemeId = 'default';

/** Organization rules for chat themes (owners and admins). */
export const ChatThemePolicySchema = z.object({
  /** What people see until they choose. */
  defaultThemeId: ChatThemeIdSchema.default('default'),
  /** Themes people may choose; null means all. Always includes the default. */
  allowed: z.array(ChatThemeIdSchema).min(1).max(CHAT_THEMES.length).nullable().default(null),
  /**
   * People may use their own picture as a chat background (kept on their device). Missing
   * means allowed; check it with `customImagesAllowed(policy)`.
   */
  allowCustomImages: z.boolean().optional(),
});
export type ChatThemePolicy = z.infer<typeof ChatThemePolicySchema>;
export const DEFAULT_CHAT_THEME_POLICY: ChatThemePolicy = {
  defaultThemeId: 'default',
  allowed: null,
  allowCustomImages: true,
};

export const CHAT_BACKGROUND_FILTERS = [
  'none',
  'mono',
  'sepia',
  'vivid',
  'fade',
  'noir',
  'cool',
] as const;
export type ChatBackgroundFilter = (typeof CHAT_BACKGROUND_FILTERS)[number];

/**
 * A personal chat background picture. It never leaves the device: each app keeps the picture
 * and these settings in local storage, for all chats or for one conversation.
 */
export const ChatBackgroundAdjustSchema = z.object({
  /** Crop center, 0 (left/top) to 1 (right/bottom). */
  focusX: z.number().min(0).max(1).default(0.5),
  focusY: z.number().min(0).max(1).default(0.5),
  zoom: z.number().min(1).max(3).default(1),
  /** Gaussian blur in CSS pixels. */
  blur: z.number().min(0).max(24).default(0),
  /** Wash in the app background color, 0 to 0.8, so messages stay readable. */
  dim: z.number().min(0).max(0.8).default(0.25),
  /** The picture's own opacity over the chat background color. */
  opacity: z.number().min(0.2).max(1).default(1),
  brightness: z.number().min(-1).max(1).default(0),
  contrast: z.number().min(-1).max(1).default(0),
  saturation: z.number().min(-1).max(1).default(0),
  /** Negative is cooler, positive is warmer. */
  warmth: z.number().min(-1).max(1).default(0),
  filter: z.enum(CHAT_BACKGROUND_FILTERS).default('none'),
});
export type ChatBackgroundAdjust = z.infer<typeof ChatBackgroundAdjustSchema>;
export const DEFAULT_CHAT_BACKGROUND_ADJUST: ChatBackgroundAdjust =
  ChatBackgroundAdjustSchema.parse({});
/** Longest edge of a prepared background picture, in pixels. */
export const CHAT_BACKGROUND_MAX_EDGE = 2560;

export const customImagesAllowed = (p: Pick<ChatThemePolicy, 'allowCustomImages'>) =>
  p.allowCustomImages !== false;

export const CHAT_THEME_CATEGORY_LABELS: Record<ChatThemeCategory, string> = {
  classic: 'Classic',
  gradient: 'Gradients',
  nature: 'Nature',
  minimal: 'Minimal',
  abstract: 'Abstract & art',
  emoji: 'Emoji',
  premium: 'Premium',
  solid: 'Solid colours',
  office: 'Office scenes',
  pattern: 'Patterns',
  color: 'Colour washes',
};

const HexSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Use a colour like #1A2B3C')
  .transform((v) => v.toUpperCase());

/** Ids of your own themes ("My themes"): 8 to 32 lowercase letters and digits. */
export const MY_CHAT_THEME_ID = /^[a-z0-9]{8,32}$/;
/** A theme choice: a library theme id, or `my:<id>` for one of your own themes. */
export const ChatThemeChoiceSchema = z.union([
  ChatThemeIdSchema,
  z.string().regex(/^my:[a-z0-9]{8,32}$/, 'Unknown chat theme'),
]);
export type ChatThemeChoice = z.infer<typeof ChatThemeChoiceSchema>;
export const isMyChatTheme = (c: string): c is `my:${string}` => c.startsWith('my:');
export const myChatThemeChoice = (id: string): ChatThemeChoice => `my:${id}`;

/** Most themes and per-chat choices a person keeps. */
export const MY_CHAT_THEMES_MAX = 60;
export const PER_CHAT_THEMES_MAX = 1000;
export const CHAT_THEME_FAVOURITES_MAX = 100;
/** Imported pictures: JPEG, PNG or WebP, prepared on the device (2560 px, JPEG) before upload. */
export const CHAT_THEME_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
/** What people may pick on their device (HEIC where the device can decode it). */
export const CHAT_THEME_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
export const CHAT_THEME_IMAGE_PICK_MAX_BYTES = 25 * 1024 * 1024;

export const EMOJI_DENSITIES = ['sparse', 'normal', 'dense'] as const;

/** The background of one of your own themes. */
export const CustomChatBackgroundSchema = z.discriminatedUnion('kind', [
  /** A library theme, with your own bubble colours on top. */
  z.object({ kind: z.literal('preset'), presetId: ChatThemeIdSchema }),
  z.object({ kind: z.literal('solid'), color: HexSchema }),
  z.object({
    kind: z.literal('gradient'),
    colors: z.array(HexSchema).min(2).max(4),
    /** CSS angle: 0 is bottom to top, 90 left to right, 180 top to bottom. */
    angle: z.number().int().min(0).max(360).default(160),
  }),
  z.object({
    kind: z.literal('emoji'),
    emojis: z.array(z.string().min(1).max(16)).min(1).max(12),
    color: HexSchema,
    /** Optional second colour for a gradient behind the emoji. */
    color2: HexSchema.optional(),
    density: z.enum(EMOJI_DENSITIES).default('normal'),
  }),
  z.object({
    kind: z.literal('image'),
    /** From POST /v1/me/chat-theme-images. */
    imageId: z.string().regex(/^[a-f0-9]{32}$/),
    adjust: ChatBackgroundAdjustSchema.default(DEFAULT_CHAT_BACKGROUND_ADJUST),
  }),
]);
export type CustomChatBackground = z.infer<typeof CustomChatBackgroundSchema>;

/** Your own colours for message bubbles and the chat accent. Text colours are optional and
 * are corrected on display when they would be hard to read. */
export const ChatBubbleColorsSchema = z
  .object({
    own: HexSchema.optional(),
    ownText: HexSchema.optional(),
    other: HexSchema.optional(),
    otherText: HexSchema.optional(),
    accent: HexSchema.optional(),
  })
  .strict();
export type ChatBubbleColors = z.infer<typeof ChatBubbleColorsSchema>;

/** PUT /v1/me/chat-themes/:id body (and each entry of "My themes"). */
export const SaveCustomChatThemeSchema = z.object({
  name: z.string().trim().min(1).max(40),
  background: CustomChatBackgroundSchema,
  bubbles: ChatBubbleColorsSchema.default({}),
});
export type SaveCustomChatTheme = z.input<typeof SaveCustomChatThemeSchema>;

export const CustomChatThemeSchema = SaveCustomChatThemeSchema.extend({
  id: z.string().regex(MY_CHAT_THEME_ID),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CustomChatTheme = z.infer<typeof CustomChatThemeSchema>;

/** GET /v1/me/chat-theme */
export const ChatThemeStateSchema = z.object({
  /** Your choice for all chats; null means the organization default. */
  themeId: ChatThemeChoiceSchema.nullable(),
  policy: ChatThemePolicySchema,
  /** The theme in effect for all chats (your choice when still allowed, else the default). */
  effective: ChatThemeChoiceSchema,
  /** Your theme for single conversations (wins over themeId). Personal: nobody else sees it. */
  perChat: z.record(z.string(), ChatThemeChoiceSchema).default({}),
  /** Your own themes: imported pictures, solid colours, gradients, emoji, custom bubbles. */
  mine: z.array(CustomChatThemeSchema).default([]),
  favourites: z.array(ChatThemeChoiceSchema).default([]),
});
export type ChatThemeState = z.infer<typeof ChatThemeStateSchema>;

/** PUT /v1/me/chat-theme and PUT /v1/me/chat-theme/chats/:conversationId (null resets). */
export const SetChatThemeRequestSchema = z.object({ themeId: ChatThemeChoiceSchema.nullable() });
/** PUT /v1/me/chat-theme/favourites */
export const SetChatThemeFavouritesSchema = z.object({
  favourites: z.array(ChatThemeChoiceSchema).max(CHAT_THEME_FAVOURITES_MAX),
});
/** POST /v1/me/chat-theme-images response. */
export interface ChatThemeImageUpload {
  imageId: string;
  /** Path under the API (no session needed; the key is unguessable). */
  url: string;
}
export const chatThemeImagePath = (tenantId: string, imageId: string) =>
  `/v1/chat-theme-images/${tenantId}/${imageId}`;

/** Whether the organization lets you pick this library theme. */
export function chatThemeAllowed(id: ChatThemeId, policy: ChatThemePolicy): boolean {
  return !policy.allowed || policy.allowed.includes(id) || id === policy.defaultThemeId;
}

/** The theme someone sees: their choice if the organization still allows it, else the default. */
export function effectiveChatTheme(
  choice: ChatThemeId | null | undefined,
  policy: ChatThemePolicy,
): ChatThemeId {
  if (choice && chatThemeAllowed(choice, policy)) return choice;
  return policy.defaultThemeId;
}

/**
 * What a conversation shows, from your choices: your theme for that chat, else your theme for
 * all chats, else the organization default. A choice that no longer works (a deleted theme, a
 * theme the organization stopped offering, or a picture while pictures are switched off) is
 * skipped.
 */
export function resolveChatThemeChoice(
  state: Pick<ChatThemeState, 'themeId' | 'policy' | 'perChat' | 'mine'>,
  conversationId?: string | null,
  shared?: SharedChatTheme | null,
): ChatThemeChoice {
  if (shared) state = { ...state, mine: mineWithShared(state.mine, shared) };
  const usable = (c: ChatThemeChoice | null | undefined): c is ChatThemeChoice => {
    if (!c) return false;
    if (isMyChatTheme(c)) {
      const t = state.mine.find((m) => `my:${m.id}` === c);
      if (!t) return false;
      if (t.background.kind === 'image' && !customImagesAllowed(state.policy)) return false;
      if (t.background.kind === 'preset' && !chatThemeAllowed(t.background.presetId, state.policy))
        return false;
      return true;
    }
    return chatThemeAllowed(c as ChatThemeId, state.policy);
  };
  const perChat = conversationId ? state.perChat[conversationId] : null;
  if (usable(perChat)) return perChat;
  if (shared && usable(SHARED_CHAT_THEME_CHOICE)) return SHARED_CHAT_THEME_CHOICE;
  if (usable(state.themeId)) return state.themeId;
  return state.policy.defaultThemeId;
}

// ---------- Shared theme for one chat (docs/chat-themes.md → Theme for both) ----------

/**
 * A theme someone applied for everyone in a chat. It is a full theme definition (a library
 * theme is `{ kind: 'preset' }`), so the others can draw it without the setter's My themes.
 */
export const SharedChatThemeSchema = SaveCustomChatThemeSchema.extend({
  setBy: z.string(),
  updatedAt: z.string(),
});
export type SharedChatTheme = z.infer<typeof SharedChatThemeSchema>;

/** PUT /v1/conversations/:id/theme. `theme: null` (or DELETE) removes the shared theme. */
export const SetSharedChatThemeSchema = z.object({
  theme: SaveCustomChatThemeSchema.nullable(),
});
export type SetSharedChatTheme = z.input<typeof SetSharedChatThemeSchema>;

/** The id the shared theme takes among "my" themes, so the usual look code can draw it. */
export const SHARED_CHAT_THEME_ID = 'sharedchat';
export const SHARED_CHAT_THEME_CHOICE: ChatThemeChoice = `my:${SHARED_CHAT_THEME_ID}`;
export const isSharedChatThemeChoice = (c: string | null | undefined) =>
  c === SHARED_CHAT_THEME_CHOICE;

/** Your themes plus the chat's shared one (as `my:sharedchat`). */
export function mineWithShared(
  mine: readonly CustomChatTheme[],
  shared: SharedChatTheme | null | undefined,
): CustomChatTheme[] {
  const rest = mine.filter((m) => m.id !== SHARED_CHAT_THEME_ID);
  if (!shared) return rest;
  return [
    ...rest,
    {
      id: SHARED_CHAT_THEME_ID,
      name: shared.name,
      background: shared.background,
      bubbles: shared.bubbles,
      createdAt: shared.updatedAt,
      updatedAt: shared.updatedAt,
    },
  ];
}

/** The theme definition to share for a choice: a library theme or one of your own. */
export function shareableChatTheme(
  choice: ChatThemeChoice,
  mine: readonly CustomChatTheme[],
): SaveCustomChatTheme | null {
  if (isMyChatTheme(choice)) {
    const m = mine.find((x) => `my:${x.id}` === choice);
    return m ? { name: m.name, background: m.background, bubbles: m.bubbles } : null;
  }
  const lib = CHAT_THEMES.find((t) => t.id === choice);
  if (!lib) return null;
  return { name: lib.name, background: { kind: 'preset', presetId: lib.id }, bubbles: {} };
}

/** The custom theme behind a `my:` choice, if any. */
export function myChatTheme(
  mine: readonly CustomChatTheme[],
  choice: string | null | undefined,
): CustomChatTheme | null {
  if (!choice || !isMyChatTheme(choice)) return null;
  return mine.find((m) => `my:${m.id}` === choice) ?? null;
}

/** A random id for a new theme of your own. */
export function newMyChatThemeId(): string {
  const a = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 16; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

type M5 = number[][];
const ID5 = (): M5 => [0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].map((c) => (r === c ? 1 : 0)));
/** a after b: apply b first, then a. */
function mul(a: M5, b: M5): M5 {
  return a.map((row) => [0, 1, 2, 3, 4].map((c) => row.reduce((s, v, k) => s + v * b[k]![c]!, 0)));
}
function rgb(rows: [number[], number[], number[]], offsets: [number, number, number] = [0, 0, 0]) {
  const m = ID5();
  rows.forEach((r, i) => {
    m[i] = [r[0]!, r[1]!, r[2]!, 0, offsets[i]!];
  });
  return m;
}
const LR = 0.2126;
const LG = 0.7152;
const LB = 0.0722;
function saturate(s: number): M5 {
  return rgb([
    [LR + (1 - LR) * s, LG - LG * s, LB - LB * s],
    [LR - LR * s, LG + (1 - LG) * s, LB - LB * s],
    [LR - LR * s, LG - LG * s, LB + (1 - LB) * s],
  ]);
}
function contrast(k: number): M5 {
  const o = 0.5 * (1 - k);
  return rgb(
    [
      [k, 0, 0],
      [0, k, 0],
      [0, 0, k],
    ],
    [o, o, o],
  );
}
function scale(r: number, g: number, b: number, o: [number, number, number] = [0, 0, 0]): M5 {
  return rgb(
    [
      [r, 0, 0],
      [0, g, 0],
      [0, 0, b],
    ],
    o,
  );
}
const SEPIA = rgb([
  [0.393, 0.769, 0.189],
  [0.349, 0.686, 0.168],
  [0.272, 0.534, 0.131],
]);
const PRESET: Record<ChatBackgroundFilter, () => M5> = {
  none: ID5,
  mono: () => saturate(0),
  sepia: () => SEPIA,
  vivid: () => mul(contrast(1.1), saturate(1.5)),
  fade: () => mul(scale(0.88, 0.88, 0.88, [0.08, 0.08, 0.08]), saturate(0.8)),
  noir: () => mul(contrast(1.4), saturate(0)),
  cool: () => mul(scale(0.92, 1, 1.08, [0, 0, 0.03]), saturate(0.95)),
};

/**
 * The colour edits of a chat background picture as one SVG feColorMatrix (4x5, row major, 20
 * numbers, channels 0 to 1). Web and mobile both use it, so the picture looks the same
 * everywhere. Order: brightness, contrast, saturation, warmth, then the filter preset.
 * Opacity, blur and dim are applied separately.
 */
export function chatBackgroundColorMatrix(
  a: Pick<ChatBackgroundAdjust, 'brightness' | 'contrast' | 'saturation' | 'warmth' | 'filter'>,
): number[] {
  const b = a.brightness * 0.35;
  let m = scale(1, 1, 1, [b, b, b]);
  m = mul(contrast(1 + a.contrast * 0.8), m);
  m = mul(saturate(1 + a.saturation), m);
  const w = a.warmth;
  m = mul(scale(1 + w * 0.1, 1, 1 - w * 0.1, [w * 0.06, w * 0.01, -w * 0.06]), m);
  m = mul(PRESET[a.filter](), m);
  return m.slice(0, 4).flatMap((row) => row.map((v) => Math.round(v * 10000) / 10000));
}

/** True when the colour edits change nothing (so apps can skip the filter). */
export function isNeutralChatBackground(
  a: Pick<ChatBackgroundAdjust, 'brightness' | 'contrast' | 'saturation' | 'warmth' | 'filter'>,
): boolean {
  return !a.brightness && !a.contrast && !a.saturation && !a.warmth && a.filter === 'none';
}

/**
 * One change to your chat themes, as apps queue it offline. `applyChatThemeChange` updates a
 * local copy the way the server will, and `chatThemeChangeRequest` is the call that saves it.
 */
export type ChatThemeChange =
  | { op: 'all'; themeId: ChatThemeChoice | null }
  | { op: 'chat'; conversationId: string; themeId: ChatThemeChoice | null }
  | { op: 'resetChats' }
  | { op: 'saveMine'; theme: CustomChatTheme }
  | { op: 'deleteMine'; id: string }
  | { op: 'favourites'; favourites: ChatThemeChoice[] };

type ThemeCopy = Pick<ChatThemeState, 'themeId' | 'perChat' | 'mine' | 'favourites'>;

export function applyChatThemeChange<T extends ThemeCopy>(s: T, c: ChatThemeChange): T {
  switch (c.op) {
    case 'all':
      return { ...s, themeId: c.themeId };
    case 'chat': {
      const perChat = { ...s.perChat };
      if (c.themeId) perChat[c.conversationId] = c.themeId;
      else delete perChat[c.conversationId];
      return { ...s, perChat };
    }
    case 'resetChats':
      return { ...s, perChat: {} };
    case 'saveMine': {
      const i = s.mine.findIndex((m) => m.id === c.theme.id);
      const mine = [...s.mine];
      if (i >= 0) mine[i] = c.theme;
      else mine.push(c.theme);
      return { ...s, mine };
    }
    case 'deleteMine': {
      const choice = `my:${c.id}`;
      const perChat = Object.fromEntries(Object.entries(s.perChat).filter(([, v]) => v !== choice));
      return {
        ...s,
        mine: s.mine.filter((m) => m.id !== c.id),
        perChat,
        favourites: s.favourites.filter((f) => f !== choice),
        themeId: s.themeId === choice ? null : s.themeId,
      };
    }
    case 'favourites':
      return { ...s, favourites: c.favourites };
  }
}

/** The queue key (later changes with the same key replace earlier ones) and the API call. */
export function chatThemeChangeRequest(c: ChatThemeChange): {
  key: string;
  method: 'PUT' | 'DELETE';
  path: string;
  body?: unknown;
} {
  switch (c.op) {
    case 'all':
      return {
        key: 'my-chat-theme',
        method: 'PUT',
        path: '/v1/me/chat-theme',
        body: { themeId: c.themeId },
      };
    case 'chat':
      return {
        key: `my-chat-theme:chat:${c.conversationId}`,
        method: c.themeId ? 'PUT' : 'DELETE',
        path: `/v1/me/chat-theme/chats/${encodeURIComponent(c.conversationId)}`,
        body: c.themeId ? { themeId: c.themeId } : undefined,
      };
    case 'resetChats':
      return {
        key: 'my-chat-theme:reset-chats',
        method: 'DELETE',
        path: '/v1/me/chat-theme/chats',
      };
    case 'saveMine':
      return {
        key: `my-chat-theme:mine:${c.theme.id}`,
        method: 'PUT',
        path: `/v1/me/chat-themes/${c.theme.id}`,
        body: { name: c.theme.name, background: c.theme.background, bubbles: c.theme.bubbles },
      };
    case 'deleteMine':
      return {
        key: `my-chat-theme:mine:${c.id}`,
        method: 'DELETE',
        path: `/v1/me/chat-themes/${c.id}`,
      };
    case 'favourites':
      return {
        key: 'my-chat-theme:favourites',
        method: 'PUT',
        path: '/v1/me/chat-theme/favourites',
        body: { favourites: c.favourites },
      };
  }
}
