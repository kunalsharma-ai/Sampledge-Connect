/**
 * SampConnect app icons: colour and style variations of the official logo (the S mark and its
 * amber dot on a rounded square). The artwork for each id is drawn by `appIconSvg` in
 * @sampledge/design-tokens; PNGs for the phones and the web are generated from it
 * (apps/mobile/scripts/generate-app-icons.mjs).
 *
 * `native` is the alternate icon name on iOS and the Android activity alias (PascalCase).
 * Never rename an id or native name: phones look icons up by them.
 */
export const APP_ICON_GROUPS = ['classic', 'colour', 'premium'] as const;
export type AppIconGroup = (typeof APP_ICON_GROUPS)[number];
export const APP_ICON_GROUP_LABELS: Record<AppIconGroup, string> = {
  classic: 'Classic',
  colour: 'Colour variations',
  premium: 'Premium designs',
};

export const APP_ICONS = [
  {
    id: 'original',
    native: null,
    name: 'Original',
    group: 'classic',
    description: 'Blue to violet, the official icon',
  },
  {
    id: 'dark',
    native: 'Dark',
    name: 'Dark mode',
    group: 'classic',
    description: 'Deep navy with a glowing mark',
  },
  {
    id: 'light',
    native: 'Light',
    name: 'White',
    group: 'classic',
    description: 'White tile, blue mark',
  },
  {
    id: 'black',
    native: 'Black',
    name: 'Black',
    group: 'classic',
    description: 'Jet black, white mark',
  },
  {
    id: 'minimal',
    native: 'Minimal',
    name: 'Minimalist',
    group: 'classic',
    description: 'Flat, single colour, no dot',
  },
  { id: 'blue', native: 'Blue', name: 'Blue', group: 'colour', description: 'Bright royal blue' },
  { id: 'purple', native: 'Purple', name: 'Purple', group: 'colour', description: 'Rich violet' },
  { id: 'green', native: 'Green', name: 'Green', group: 'colour', description: 'Emerald green' },
  { id: 'teal', native: 'Teal', name: 'Teal', group: 'colour', description: 'Calm teal' },
  { id: 'red', native: 'Red', name: 'Red', group: 'colour', description: 'Bold red' },
  { id: 'pink', native: 'Pink', name: 'Pink', group: 'colour', description: 'Hot pink' },
  {
    id: 'orange',
    native: 'Orange',
    name: 'Orange',
    group: 'colour',
    description: 'Warm tangerine',
  },
  {
    id: 'sunset',
    native: 'Sunset',
    name: 'Sunset gradient',
    group: 'colour',
    description: 'Pink, coral and amber',
  },
  {
    id: 'ocean',
    native: 'Ocean',
    name: 'Ocean gradient',
    group: 'colour',
    description: 'Cyan into deep blue',
  },
  {
    id: 'aurora',
    native: 'Aurora',
    name: 'Aurora gradient',
    group: 'colour',
    description: 'Green, teal and violet',
  },
  {
    id: 'pastel',
    native: 'Pastel',
    name: 'Pastel',
    group: 'colour',
    description: 'Soft lilac and mint',
  },
  {
    id: 'gold',
    native: 'Gold',
    name: 'Gold premium',
    group: 'premium',
    description: 'Black tile, polished gold mark',
  },
  {
    id: 'silver',
    native: 'Silver',
    name: 'Silver',
    group: 'premium',
    description: 'Brushed silver metal',
  },
  {
    id: 'rose-gold',
    native: 'RoseGold',
    name: 'Rose gold',
    group: 'premium',
    description: 'Blush and copper sheen',
  },
  {
    id: 'depth',
    native: 'Depth',
    name: '3D',
    group: 'premium',
    description: 'Raised mark with light and shadow',
  },
  {
    id: 'neon',
    native: 'Neon',
    name: 'Neon',
    group: 'premium',
    description: 'Glowing neon outline at night',
  },
  {
    id: 'glass',
    native: 'Glass',
    name: 'Glass',
    group: 'premium',
    description: 'Frosted glass over colour',
  },
  {
    id: 'corporate',
    native: 'Corporate',
    name: 'Corporate',
    group: 'premium',
    description: 'Navy and silver, understated',
  },
  {
    id: 'carbon',
    native: 'Carbon',
    name: 'Carbon',
    group: 'premium',
    description: 'Carbon weave with an amber dot',
  },
] as const satisfies readonly {
  id: string;
  native: string | null;
  name: string;
  group: AppIconGroup;
  description: string;
}[];
export type AppIconId = (typeof APP_ICONS)[number]['id'];
export const APP_ICON_IDS = APP_ICONS.map((i) => i.id) as readonly AppIconId[];
export const DEFAULT_APP_ICON: AppIconId = 'original';
export const isAppIconId = (v: unknown): v is AppIconId =>
  typeof v === 'string' && (APP_ICON_IDS as readonly string[]).includes(v);
export const appIconById = (id: string | null | undefined) =>
  APP_ICONS.find((i) => i.id === id) ?? APP_ICONS[0];
