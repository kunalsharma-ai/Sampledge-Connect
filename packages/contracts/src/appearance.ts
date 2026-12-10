import { z } from 'zod';

/**
 * A person's app appearance, chosen from the header and synced to all of their devices
 * (`appearance:changed`). The palette picks the colours; the mode picks light, dark, or the
 * device's own setting. 'brand' uses the organization's branded colours.
 * Palette ids match `PALETTE_IDS` in @sampledge/design-tokens (plus 'brand').
 */
export const APPEARANCE_PALETTES = [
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
] as const;
export type AppearancePalette = (typeof APPEARANCE_PALETTES)[number];
export const APPEARANCE_MODES = ['light', 'dark', 'system'] as const;
export type AppearanceMode = (typeof APPEARANCE_MODES)[number];

export const AppearanceSchema = z
  .object({
    palette: z.enum(APPEARANCE_PALETTES),
    mode: z.enum(APPEARANCE_MODES),
  })
  .strict();
export type Appearance = z.infer<typeof AppearanceSchema>;

export const DEFAULT_APPEARANCE: Appearance = { palette: 'sapphire', mode: 'dark' };

/** GET /v1/me/appearance: null until the person picks something (devices keep their own). */
export interface AppearanceState {
  appearance: Appearance | null;
}
