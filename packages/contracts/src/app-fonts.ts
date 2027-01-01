import { FONT_FILES } from './app-fonts-data.js';

/**
 * The app's letters (docs/appearance.md → The font). Everybody starts with the device's own
 * font and can pick another in Settings → Appearance; only the picked one is downloaded. The files and the list are
 * made by scripts/app-fonts.py.
 */
export const APP_FONT_GROUPS = [
  { id: 'simple', name: 'Simple' },
  { id: 'friendly', name: 'Friendly' },
  { id: 'modern', name: 'Modern' },
  { id: 'classic', name: 'Classic' },
  { id: 'handwriting', name: 'Handwriting' },
  { id: 'reading', name: 'Easy to read' },
  { id: 'hindi', name: 'Hindi' },
  { id: 'typewriter', name: 'Typewriter' },
] as const;
export type AppFontGroup = (typeof APP_FONT_GROUPS)[number]['id'];

export interface AppFont {
  /** Also the folder of its files (`/fonts/app/<id>`). */
  id: string;
  name: string;
  group: AppFontGroup;
  /** How much larger it is drawn, so that small letters are as tall as those of Poppins. */
  scale: number;
  /** It has a medium weight; without one, headings differ by size alone. */
  medium: boolean;
  /** Hindi and other Devanagari are in the font itself. */
  hindi: boolean;
}

/** The device's own font: nothing is downloaded. */
export const DEVICE_APP_FONT = 'device';
export const DEFAULT_APP_FONT = DEVICE_APP_FONT;

export const APP_FONTS: readonly AppFont[] = [
  {
    id: DEVICE_APP_FONT,
    name: 'Device font',
    group: 'simple',
    scale: 1,
    medium: true,
    hindi: true,
  },
  ...FONT_FILES,
];

/** The font of an id; an unknown one (from a newer app) is the default. */
export function appFont(id: string | null | undefined): AppFont {
  return APP_FONTS.find((f) => f.id === id) ?? APP_FONTS[0]!;
}

/** The fonts of one group (Hindi: all that have it) whose name has these words. */
export function findAppFonts(group: AppFontGroup | null, words = ''): AppFont[] {
  const q = words.trim().toLowerCase();
  return APP_FONTS.filter(
    (f) =>
      (!group || f.group === group || (group === 'hindi' && f.hindi)) &&
      f.name.toLowerCase().includes(q),
  );
}
