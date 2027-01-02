import { z } from 'zod';
import { HomePrefsSchema } from './home.js';
import { ChatDisplaySchema } from './chat-display.js';
import { IconPrefsSchema } from './iconverse.js';
import { MenuOrderSchema } from './menu-order.js';
import { CreativePrefsSchema } from './creative.js';
import { StickerPrefsSchema } from './stickers.js';
import { TrinitySchema } from './trinity.js';
import { LaunchGreetingPrefsSchema, SeasonPrefsSchema } from './seasons.js';

/**
 * A person's app appearance, chosen from the header and synced to all of their devices
 * (`appearance:changed`). The palette picks the colours; the mode picks light, dark, or the
 * device's own setting. 'brand' uses the organization's branded colours.
 * Palette ids match `PALETTE_IDS` in @sampledge/design-tokens (plus 'brand').
 */
export const APPEARANCE_PALETTES = [
  'connect',
  'sapphire',
  'royal',
  'emerald',
  'rose',
  'amber',
  'ocean',
  'sunset',
  'violet',
  'lime',
  'tropical',
  'gold',
  'aurora',
  'purple',
  'ruby',
  'sakura',
  'coral',
  'forest',
  'cyber',
  'lavender',
  'mocha',
  'glacier',
  'mono',
  'brand',
  /** Your own primary and secondary colours (`custom`). */
  'custom',
] as const;
export type AppearancePalette = (typeof APPEARANCE_PALETTES)[number];
export const APPEARANCE_MODES = ['light', 'dark', 'system'] as const;
export type AppearanceMode = (typeof APPEARANCE_MODES)[number];

const Hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/)
  .transform((v) => v.toUpperCase());
const Clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 07:00');

export const APPEARANCE_DENSITIES = ['comfortable', 'compact'] as const;
export const APPEARANCE_FONT_SIZES = ['small', 'medium', 'large', 'xlarge'] as const;
export const APPEARANCE_BUBBLE_STYLES = ['classic', 'rounded', 'soft', 'square'] as const;
export const APPEARANCE_CORNERS = ['sharp', 'standard', 'round'] as const;
export const APPEARANCE_MOTION = ['system', 'full', 'reduced'] as const;
export const APPEARANCE_SIDEBARS = ['glass', 'solid', 'tinted'] as const;
/** Stronger text and outlines. 'system' follows the device's own contrast setting. */
export const APPEARANCE_CONTRAST = ['system', 'more', 'standard'] as const;
/** How times, dates and numbers are written; unset follows the device and language. */
export const CLOCK_FORMATS = ['12h', '24h'] as const;
export const DATE_ORDERS = ['dmy', 'mdy', 'ymd'] as const;
export const NUMBER_STYLES = ['comma', 'indian', 'dot', 'space'] as const;
export type AppearanceContrast = (typeof APPEARANCE_CONTRAST)[number];
export type DateOrder = (typeof DATE_ORDERS)[number];
export type NumberStyle = (typeof NUMBER_STYLES)[number];
/** Someone's own choices for times, dates and numbers. */
export interface RegionChoice {
  clock?: (typeof CLOCK_FORMATS)[number] | null;
  dateOrder?: DateOrder | null;
  numbers?: NumberStyle | null;
}
export type AppearanceDensity = (typeof APPEARANCE_DENSITIES)[number];
export type AppearanceFontSize = (typeof APPEARANCE_FONT_SIZES)[number];
export type AppearanceBubbleStyle = (typeof APPEARANCE_BUBBLE_STYLES)[number];
export type AppearanceCorners = (typeof APPEARANCE_CORNERS)[number];
export type AppearanceMotion = (typeof APPEARANCE_MOTION)[number];
export type AppearanceSidebar = (typeof APPEARANCE_SIDEBARS)[number];

/** Text size multipliers (web root font size and phone text). */
export const FONT_SCALE: Record<AppearanceFontSize, number> = {
  small: 0.9,
  medium: 1,
  large: 1.1,
  xlarge: 1.22,
};

/**
 * A person's app appearance, synced to all of their devices (`appearance:changed`). `palette`
 * and `mode` come from the header switcher; everything else from Settings → Appearance &
 * Personalisation, and is optional (missing means the default). PUT merges, so an older app
 * that only knows palette and mode keeps the rest.
 */
export const AppearanceSchema = z
  .object({
    palette: z.enum(APPEARANCE_PALETTES),
    mode: z.enum(APPEARANCE_MODES),
    /** Switch light/dark by the clock (wins over `mode` while set). */
    schedule: z.object({ light: Clock, dark: Clock }).strict().nullable().optional(),
    /** Colours for palette 'custom'. */
    custom: z.object({ primary: Hex, secondary: Hex }).strict().nullable().optional(),
    density: z.enum(APPEARANCE_DENSITIES).nullable().optional(),
    fontSize: z.enum(APPEARANCE_FONT_SIZES).nullable().optional(),
    /** The app's letters: an id of APP_FONTS (app-fonts.ts). Unknown ones show as the default. */
    font: z
      .string()
      .regex(/^[a-z0-9-]{1,40}$/)
      .nullable()
      .optional(),
    bubbleStyle: z.enum(APPEARANCE_BUBBLE_STYLES).nullable().optional(),
    corners: z.enum(APPEARANCE_CORNERS).nullable().optional(),
    motion: z.enum(APPEARANCE_MOTION).nullable().optional(),
    contrast: z.enum(APPEARANCE_CONTRAST).nullable().optional(),
    /** 12- or 24-hour times, the order of numeric dates, and how numbers are grouped. */
    clock: z.enum(CLOCK_FORMATS).nullable().optional(),
    dateOrder: z.enum(DATE_ORDERS).nullable().optional(),
    numbers: z.enum(NUMBER_STYLES).nullable().optional(),
    sidebar: z.enum(APPEARANCE_SIDEBARS).nullable().optional(),
    /** Soft background glows and texture behind the app. */
    effects: z.boolean().nullable().optional(),
    /** Each section in its own colours (on by default). Off = your palette's accent everywhere. */
    sectionColors: z.boolean().nullable().optional(),
    /** The preset from the gallery that set these (shown as "In use"). */
    presetId: z.string().max(40).nullable().optional(),
    /** Your app icon (see APP_ICONS). Each phone applies it when you choose it there. */
    appIcon: z.string().max(40).nullable().optional(),
    /** Home dashboard: clock format and look (mood-driven or fixed). See home.ts. */
    home: HomePrefsSchema.nullable().optional(),
    /** Chat display: wrap text, snippet language auto-detect, message language labels. */
    chat: ChatDisplaySchema.nullable().optional(),
    /** Sticker picker: recently sent and favourite stickers (see stickers.ts). */
    stickers: StickerPrefsSchema.nullable().optional(),
    /** Creative Studio: recents, favourites, collections and skin tone (see creative.ts). */
    creative: CreativePrefsSchema.nullable().optional(),
    /** Your own order of the Work, Connect and Business menus (see menu-order.ts). */
    menuOrder: MenuOrderSchema.nullable().optional(),
    /** Occasion themes: automatic, one you picked, or off; how much moves (see seasons.ts). */
    season: SeasonPrefsSchema.nullable().optional(),
    /** The greeting when SampConnect opens (docs/occasion-themes.md). */
    launchGreeting: LaunchGreetingPrefsSchema.nullable().optional(),
    /** Your own look for each panel (Trinity Theme Studio, see trinity.ts). */
    trinity: TrinitySchema.nullable().optional(),
    /** Your icons: packs, single icons, colours and motion (Iconverse Studio, iconverse.ts). */
    icons: IconPrefsSchema.nullable().optional(),
  })
  .strict();
export type Appearance = z.infer<typeof AppearanceSchema>;
export type AppearanceInput = z.input<typeof AppearanceSchema>;

/** PUT /v1/me/appearance: palette and mode, plus any of the other fields (merged). */
export const AppearancePatchSchema = AppearanceSchema.partial().strict();
export type AppearancePatch = z.infer<typeof AppearancePatchSchema>;

export const DEFAULT_APPEARANCE: Appearance = { palette: 'connect', mode: 'light' };

/** Defaults for the optional fields, for display. */
export const APPEARANCE_DEFAULTS = {
  density: 'comfortable',
  fontSize: 'medium',
  font: 'device',
  bubbleStyle: 'classic',
  corners: 'standard',
  motion: 'system',
  contrast: 'system',
  sidebar: 'glass',
  effects: true,
  sectionColors: true,
} as const satisfies Partial<Appearance>;

/** GET /v1/me/appearance: null until the person picks something (devices keep their own). */
export interface AppearanceState {
  appearance: Appearance | null;
}

/** Minutes since midnight for "HH:MM". */
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * The light or dark mode in effect: the schedule when set (light from `light` until `dark`),
 * else the mode, with 'system' resolved by the device.
 */
export function effectiveAppearanceMode(
  a: Pick<Appearance, 'mode' | 'schedule'>,
  deviceDark: boolean,
  now: Date = new Date(),
): 'light' | 'dark' {
  if (a.schedule) {
    const m = now.getHours() * 60 + now.getMinutes();
    const l = minutes(a.schedule.light);
    const d = minutes(a.schedule.dark);
    const light = l <= d ? m >= l && m < d : m >= l || m < d;
    return light ? 'light' : 'dark';
  }
  if (a.mode === 'system') return deviceDark ? 'dark' : 'light';
  return a.mode;
}

/** Milliseconds until the schedule next switches (for a timer), or null without one. */
export function msUntilScheduleSwitch(
  a: Pick<Appearance, 'schedule'>,
  now: Date = new Date(),
): number | null {
  if (!a.schedule) return null;
  const m = now.getHours() * 60 + now.getMinutes();
  const next = [minutes(a.schedule.light), minutes(a.schedule.dark)]
    .map((t) => (t - m + 1440) % 1440 || 1440)
    .sort((x, y) => x - y)[0]!;
  return (next * 60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 50;
}

/** The gallery of ready-made app looks (Settings → Appearance → Presets). */
export const APPEARANCE_PRESETS = [
  {
    id: 'original',
    name: 'SampConnect Original',
    description: 'The green and gold of the logo, bright and friendly.',
    palette: 'connect',
    mode: 'light',
    bubbleStyle: 'rounded',
  },
  {
    id: 'ocean-blue',
    name: 'Ocean Blue',
    description: 'Fresh sea blues for a bright day.',
    palette: 'ocean',
    mode: 'light',
    bubbleStyle: 'rounded',
  },
  {
    id: 'midnight-black',
    name: 'Premium Dark Graphite',
    description: 'True dark with quiet greys.',
    palette: 'mono',
    mode: 'dark',
    bubbleStyle: 'soft',
  },
  {
    id: 'royal-purple',
    name: 'Royal Purple',
    description: 'Regal violet with soft glow.',
    palette: 'royal',
    mode: 'dark',
    bubbleStyle: 'rounded',
  },
  {
    id: 'emerald-green',
    name: 'Emerald Green',
    description: 'Deep greens, easy on the eyes.',
    palette: 'emerald',
    mode: 'dark',
    bubbleStyle: 'classic',
  },
  {
    id: 'sunset-orange',
    name: 'Sunset Orange & Pink',
    description: 'Warm coral and amber light.',
    palette: 'sunset',
    mode: 'light',
    bubbleStyle: 'rounded',
  },
  {
    id: 'rose-pink',
    name: 'Rose Pink',
    description: 'Soft rose for a gentle feel.',
    palette: 'rose',
    mode: 'light',
    bubbleStyle: 'soft',
  },
  {
    id: 'minimal-grey',
    name: 'Minimal Grey',
    description: 'Neutral and distraction-free.',
    palette: 'mono',
    mode: 'light',
    bubbleStyle: 'square',
  },
  {
    id: 'premium-gold',
    name: 'Premium Gold',
    description: 'Black and champagne gold.',
    palette: 'gold',
    mode: 'dark',
    bubbleStyle: 'soft',
  },
  {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    description: 'Electric neon on deep night.',
    palette: 'cyber',
    mode: 'dark',
    bubbleStyle: 'square',
  },
  {
    id: 'corporate',
    name: 'Professional Corporate',
    description: 'Clean business blue on white.',
    palette: 'glacier',
    mode: 'light',
    bubbleStyle: 'classic',
  },
  {
    id: 'soft-pastel',
    name: 'Soft Pastel',
    description: 'Lavender and blush pastels.',
    palette: 'lavender',
    mode: 'light',
    bubbleStyle: 'rounded',
  },
  {
    id: 'forest-retreat',
    name: 'Forest Retreat',
    description: 'Moss and pine, grounded and calm.',
    palette: 'forest',
    mode: 'dark',
    bubbleStyle: 'soft',
  },
  {
    id: 'mocha-cafe',
    name: 'Mocha Café',
    description: 'Coffee browns and cream.',
    palette: 'mocha',
    mode: 'light',
    bubbleStyle: 'rounded',
  },
  {
    id: 'sakura',
    name: 'Sakura',
    description: 'Cherry blossom pinks.',
    palette: 'sakura',
    mode: 'light',
    bubbleStyle: 'soft',
  },
  {
    id: 'ruby-night',
    name: 'Ruby Night',
    description: 'Rich crimson after dark.',
    palette: 'ruby',
    mode: 'dark',
    bubbleStyle: 'classic',
  },
  {
    id: 'royal-blue-white',
    name: 'Royal Blue & White',
    description: 'Clean white with confident royal blue.',
    palette: 'sapphire',
    mode: 'light',
    bubbleStyle: 'rounded',
  },
  {
    id: 'midnight-electric',
    name: 'Midnight Black & Electric Blue',
    description: 'Near-black night with electric blue light.',
    palette: 'glacier',
    mode: 'dark',
    bubbleStyle: 'classic',
  },
  {
    id: 'purple-violet',
    name: 'Purple & Violet',
    description: 'Deep purple with glowing violet.',
    palette: 'violet',
    mode: 'dark',
    bubbleStyle: 'soft',
  },
  {
    id: 'teal-aqua',
    name: 'Teal & Aqua',
    description: 'Bright aqua and calm teal.',
    palette: 'tropical',
    mode: 'light',
    bubbleStyle: 'rounded',
  },
] as const satisfies readonly {
  id: string;
  name: string;
  description: string;
  palette: AppearancePalette;
  mode: 'light' | 'dark';
  bubbleStyle: AppearanceBubbleStyle;
}[];
export type AppearancePreset = (typeof APPEARANCE_PRESETS)[number];

/** The colour themes offered on the sign-in screens (Kunal's list), in order. */
export const SIGN_IN_PRESET_IDS = [
  'original',
  'royal-blue-white',
  'midnight-electric',
  'purple-violet',
  'teal-aqua',
  'sunset-orange',
  'emerald-green',
  'midnight-black',
] as const satisfies readonly AppearancePreset['id'][];

/**
 * Set on a device when someone picks a look before signing in; the app sends that look to the
 * account at the next sign-in (and clears the flag), so the choice is kept everywhere.
 */
export const APPEARANCE_UNSYNCED_KEY = 'sampconnect.appearance.unsynced';
