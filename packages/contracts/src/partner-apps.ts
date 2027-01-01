import { z } from 'zod';

/**
 * The Samp apps people can chat in (docs/app-chats.md → Adding an app). SampForce, SampCrew, SampBidx, SampTrek, Samp360 DIY, MADP and
 * SampBuzz come with SampConnect; every other app is added in the SampConnect Console with a name, a logo and a colour, and needs no
 * new version of SampConnect. The server, web and phone keep the current list here, so any code can name an app.
 */
/**
 * The sounds an app's switch can play (docs/app-chats.md → Switch sounds), synthesised for SampConnect by
 * scripts/make-ringtones.mjs --only=switch. The Console picks one per app.
 */
export const PARTNER_APP_SOUNDS = {
  'app-bolt': 'Spark',
  'app-crew': 'Together',
  'app-gavel': 'Deal',
  'app-trail': 'Path',
  'app-glow': 'Glow',
  'app-spring': 'Spring',
  'app-wave': 'Wave',
  'app-crystal': 'Crystal',
} as const;
export type PartnerAppSound = keyof typeof PARTNER_APP_SOUNDS;
const SOUND_IDS = Object.keys(PARTNER_APP_SOUNDS) as [PartnerAppSound, ...PartnerAppSound[]];

export interface PartnerAppInfo {
  /** Its id everywhere: in chats, keys and links. Never changes. */
  key: string;
  name: string;
  /** Start and end of the app's gradient; white text is readable on both. */
  colors: readonly [string, string];
  /** Played when somebody switches a chat to this app. */
  sound: PartnerAppSound;
  /** The uploaded logo's address, or null for the official logo (or the app's initial when there is none). */
  logo: string | null;
}

export const BUILT_IN_PARTNER_APPS: readonly PartnerAppInfo[] = [
  {
    key: 'sampforce',
    sound: 'app-bolt',
    name: 'SampForce',
    colors: ['#d92d20', '#a3180f'],
    logo: null,
  },
  {
    key: 'sampcrew',
    sound: 'app-crew',
    name: 'SampCrew',
    colors: ['#7e22ce', '#5b21b6'],
    logo: null,
  },
  {
    key: 'sampbidx',
    sound: 'app-gavel',
    name: 'SampBidx',
    colors: ['#c2500a', '#96390a'],
    logo: null,
  },
  {
    key: 'samptrek',
    sound: 'app-trail',
    name: 'SampTrek',
    colors: ['#b026c9', '#7e1b9c'],
    logo: null,
  },
  {
    key: 'samp360diy',
    sound: 'app-wave',
    name: 'Samp360 DIY',
    colors: ['#8b2bea', '#3f4fd8'],
    logo: null,
  },
  {
    // MADP's own team. The members of its panels have a connection of their own (docs/panel-network.md).
    key: 'madp',
    sound: 'app-crystal',
    name: 'MADP',
    colors: ['#1f5fe0', '#6d3fd6'],
    logo: null,
  },
  {
    key: 'sampbuzz',
    sound: 'app-spring',
    name: 'SampBuzz',
    colors: ['#4f46e5', '#2563eb'],
    logo: null,
  },
];

/** Names a side of a chat already has. */
const RESERVED = ['sc', 'social', 'sampconnect', 'network', 'work', 'personal'];
export const PartnerAppKeySchema = z
  .string()
  .regex(/^[a-z][a-z0-9]{2,23}$/, 'small letters and digits only, 3 to 24, starting with a letter')
  .refine((k) => !RESERVED.includes(k), 'is already used by SampConnect itself');
export const isPartnerAppKey = (v: unknown): v is string =>
  PartnerAppKeySchema.safeParse(v).success;

let list: readonly PartnerAppInfo[] = BUILT_IN_PARTNER_APPS;
let byKey = new Map(list.map((a) => [a.key, a]));
const listeners = new Set<() => void>();

/** Replaces the list (what the server says now). */
export function setPartnerApps(next: readonly PartnerAppInfo[]) {
  if (JSON.stringify(next) === JSON.stringify(list)) return;
  list = next;
  byKey = new Map(next.map((a) => [a.key, a]));
  for (const fn of listeners) fn();
}
/** In the order the switch shows them. The same array until the list changes. */
export const partnerApps = (): readonly PartnerAppInfo[] => list;
export function subscribePartnerApps(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** An app that is not in the list yet (just added, or this device was offline) still has a name and a colour. */
export const partnerApp = (key: string): PartnerAppInfo =>
  byKey.get(key) ?? {
    key,
    name: key.charAt(0).toUpperCase() + key.slice(1),
    colors: ['#475569', '#334155'],
    sound: 'app-glow',
    logo: null,
  };
export const partnerAppName = (key: string): string => partnerApp(key).name;

/* ---------- Colours ---------- */

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (c: number[]) =>
  `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** Contrast of white text on a colour (WCAG). */
export function whiteContrast(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}
/** The gradient made from one brand colour, darkened just enough for white text (4.5:1). */
export function appColors(hex: string): [string, string] {
  let c = rgb(hex);
  while (whiteContrast(hexOf(c)) < 4.6) c = c.map((v) => v * 0.96);
  return [hexOf(c), hexOf(c.map((v) => v * 0.74))];
}

/* ---------- Console ---------- */

export const PARTNER_APP_LOGO_MAX_BYTES = 256 * 1024;
const Name = z.string().trim().min(2).max(24);
const Color = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'a colour like #0ea5e9')
  .transform((c) => c.toLowerCase());
/** A square picture. Phones can't draw SVG files here, so the Console turns those into PNG first. */
const Logo = z
  .string()
  .max(Math.ceil((PARTNER_APP_LOGO_MAX_BYTES * 4) / 3) + 64, 'must be 256 KB or smaller')
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/, 'must be a PNG, JPEG or WebP');

export const CreatePartnerAppSchema = z.object({
  key: PartnerAppKeySchema,
  name: Name,
  color: Color,
  sound: z.enum(SOUND_IDS).default('app-glow'),
  logo: Logo.nullable().default(null),
});
export type CreatePartnerAppInput = z.input<typeof CreatePartnerAppSchema>;
/** `logo: null` goes back to the official logo or the initial. */
export const UpdatePartnerAppSchema = z.object({
  name: Name.optional(),
  color: Color.optional(),
  sound: z.enum(SOUND_IDS).optional(),
  logo: Logo.nullable().optional(),
});
export type UpdatePartnerAppInput = z.input<typeof UpdatePartnerAppSchema>;

export interface PartnerAppView extends PartnerAppInfo {
  /** Comes with SampConnect: can be restyled, never removed. */
  builtIn: boolean;
  /** Added by mistake and never given a key: may still be removed. */
  removable: boolean;
}
