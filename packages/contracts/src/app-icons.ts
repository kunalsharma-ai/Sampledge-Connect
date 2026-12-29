/**
 * SampConnect app icons: colour and style variations of the official logo (Together:
 * two people linking arms). The artwork for each id is drawn by `appIconSvg` in
 * @sampledge/design-tokens; PNGs for the phones and the web are generated from it
 * (scripts/generate-app-icons.mjs).
 *
 * `native` is the alternate icon name on iOS and the Android activity alias (PascalCase).
 * Never rename an id or native name: phones look icons up by them.
 */
export const APP_ICON_GROUPS = ['classic', 'colour', 'premium', 'living'] as const;
export type AppIconGroup = (typeof APP_ICON_GROUPS)[number];
export const APP_ICON_GROUP_LABELS: Record<AppIconGroup, string> = {
  classic: 'Classic',
  colour: 'Colour variations',
  premium: 'Premium designs',
  living: 'Living colours',
};

/** Groups whose icons animate their colours inside the app (still on the home screen). */
export const APP_ICON_ANIMATED_GROUPS: readonly AppIconGroup[] = ['living'];

export const APP_ICONS = [
  {
    id: 'original',
    native: null,
    name: 'Original',
    group: 'classic',
    description: 'The official logo: a green and an orange person on white',
  },
  {
    id: 'brand',
    native: 'Brand',
    name: 'Brand green',
    group: 'classic',
    description: 'White and gold on SampConnect green',
  },
  {
    id: 'dark',
    native: 'Dark',
    name: 'Dark mode',
    group: 'classic',
    description: 'Green and orange on deep night green',
  },
  {
    id: 'light',
    native: 'Light',
    name: 'Mint white',
    group: 'classic',
    description: 'Soft mint tile, deep green and orange',
  },
  {
    id: 'black',
    native: 'Black',
    name: 'Black',
    group: 'classic',
    description: 'Jet black with white and gold',
  },
  {
    id: 'minimal',
    native: 'Minimal',
    name: 'Minimalist',
    group: 'classic',
    description: 'Flat green, no dot',
  },
  {
    id: 'mono',
    native: 'Mono',
    name: 'Monochrome',
    group: 'classic',
    description: 'Charcoal and grey on white',
  },
  {
    id: 'green',
    native: 'Green',
    name: 'Emerald',
    group: 'colour',
    description: 'Fresh emerald gradient',
  },
  {
    id: 'mint',
    native: 'Mint',
    name: 'Mint',
    group: 'colour',
    description: 'Mint tile, brand green and white',
  },
  {
    id: 'forest',
    native: 'Forest',
    name: 'Forest',
    group: 'colour',
    description: 'Deep forest with mint and gold',
  },
  { id: 'blue', native: 'Blue', name: 'Blue', group: 'colour', description: 'Bright royal blue' },
  {
    id: 'sky',
    native: 'Sky',
    name: 'Sky',
    group: 'colour',
    description: 'Pale sky with ocean blue and orange',
  },
  { id: 'purple', native: 'Purple', name: 'Purple', group: 'colour', description: 'Rich violet' },
  {
    id: 'lavender',
    native: 'Lavender',
    name: 'Lavender',
    group: 'colour',
    description: 'Soft lilac with violet and orange',
  },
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
    id: 'lemon',
    native: 'Lemon',
    name: 'Sunshine',
    group: 'colour',
    description: 'Brand gold with green and coral',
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
    description: 'Mint, teal and violet',
  },
  {
    id: 'pastel',
    native: 'Pastel',
    name: 'Pastel',
    group: 'colour',
    description: 'Blush, lilac and aqua',
  },
  {
    id: 'gold',
    native: 'Gold',
    name: 'Gold premium',
    group: 'premium',
    description: 'Black tile, polished gold',
  },
  {
    id: 'emerald-gold',
    native: 'EmeraldGold',
    name: 'Emerald & gold',
    group: 'premium',
    description: 'Brand green with polished gold',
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
    description: 'Raised figures with light and shadow',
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
    id: 'outline',
    native: 'Outline',
    name: 'Line art',
    group: 'premium',
    description: 'Clean green outline on white',
  },
  {
    id: 'sticker',
    native: 'Sticker',
    name: 'Sticker',
    group: 'premium',
    description: 'Die-cut sticker on gold',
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
    description: 'Carbon weave with green and gold',
  },
  {
    id: 'rainbow',
    native: 'Rainbow',
    name: 'Rainbow',
    group: 'living',
    description: 'Bubble cycles through the rainbow',
  },
  {
    id: 'heartbeat',
    native: 'Heartbeat',
    name: 'Heartbeat',
    group: 'living',
    description: 'Brand green that gently pulses',
  },
  {
    id: 'northern-lights',
    native: 'NorthernLights',
    name: 'Northern lights',
    group: 'living',
    description: 'Shifting aurora colours',
  },
  {
    id: 'sunrise',
    native: 'Sunrise',
    name: 'Sunrise',
    group: 'living',
    description: 'Night to dawn to golden morning',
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
