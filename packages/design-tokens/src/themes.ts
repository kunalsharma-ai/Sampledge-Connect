import { contrastRatio, ensureContrast, mix, pickForeground, withAlpha } from './color.js';

export const THEME_IDS = [
  'midnight-executive',
  'arctic-professional',
  'royal-graphite',
  'emerald-enterprise',
  'royal-ivory',
  'emerald-mist',
  'rose-noir',
  'rose-blush',
  'amber-ember',
  'amber-sand',
  'ocean-abyss',
  'ocean-breeze',
  'sunset-glow',
  'sunset-peach',
  'violet-neon',
  'violet-haze',
  'lime-electric',
  'lime-fresh',
  'tropical-night',
  'tropical-day',
  'gold-noir',
  'gold-ivory',
  'aurora-night',
  'aurora-dawn',
  'purple-midnight',
  'purple-lilac',
  'ruby-night',
  'ruby-rose',
  'sakura-night',
  'sakura-bloom',
  'coral-deep',
  'coral-shore',
  'forest-night',
  'forest-moss',
  'cyber-neon',
  'cyber-pop',
  'lavender-dusk',
  'lavender-mist',
  'mocha-dark',
  'mocha-latte',
  'glacier-night',
  'glacier-ice',
  'mono-carbon',
  'mono-paper',
  'connect-night',
  'connect-day',
  'custom-brand',
] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export type BuiltInThemeId = Exclude<ThemeId, 'custom-brand'>;
export const DEFAULT_THEME: BuiltInThemeId = 'connect-day';
export const DEFAULT_LIGHT_THEME: BuiltInThemeId = 'connect-day';

/**
 * Semantic color roles. Components only use these names, never raw hex,
 * so every theme (including organization brand themes) restyles the whole app.
 */
export interface ThemeColors {
  bg: string;
  /** Subtle vignette used behind the workspace. */
  bgGradientFrom: string;
  bgGradientTo: string;
  surface: string;
  surfaceRaised: string;
  surfaceSunken: string;
  /** Translucent surface for glass panels (used with backdrop-filter). */
  surfaceGlass: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  accent: string;
  accentHover: string;
  accentFg: string;
  accentSoft: string;
  accent2: string;
  accent2Soft: string;
  ring: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
  /** Own-message bubble. */
  bubbleOwn: string;
  bubbleOwnFg: string;
  bubbleOther: string;
  shadowColor: string;
}

export interface Theme {
  id: ThemeId;
  name: string;
  description: string;
  mode: 'dark' | 'light';
  colors: ThemeColors;
}

export interface ThemeSeed {
  bg: string;
  surface: string;
  accent: string;
  accent2: string;
  text: string;
}

export function buildColors(seed: ThemeSeed, mode: 'dark' | 'light'): ThemeColors {
  const dark = mode === 'dark';
  const { bg, surface, accent, accent2, text } = seed;
  const accentFg = pickForeground(accent, '#FFFFFF', dark ? bg : text);
  const ownFg = accentFg;
  return {
    bg,
    bgGradientFrom: dark ? mix(bg, accent, 0.1) : mix(bg, accent, 0.05),
    bgGradientTo: dark ? mix(bg, accent2, 0.08) : mix(bg, accent2, 0.04),
    surface,
    surfaceRaised: dark ? mix(surface, text, 0.05) : '#FFFFFF',
    surfaceSunken: dark ? mix(surface, bg, 0.55) : mix(bg, text, 0.025),
    surfaceGlass: withAlpha(surface, dark ? 0.72 : 0.78),
    border: dark ? mix(surface, text, 0.1) : mix(bg, text, 0.09),
    borderStrong: dark ? mix(surface, text, 0.2) : mix(bg, text, 0.18),
    text,
    textMuted: mix(text, surface, dark ? 0.3 : 0.28),
    textSubtle: readableSubtle(
      text,
      [
        surface,
        bg,
        dark ? mix(surface, text, 0.05) : '#FFFFFF',
        dark ? mix(surface, bg, 0.55) : mix(bg, text, 0.025),
      ],
      dark,
    ),
    accent,
    accentHover: dark ? mix(accent, '#FFFFFF', 0.12) : mix(accent, '#000000', 0.12),
    accentFg,
    accentSoft: withAlpha(accent, dark ? 0.16 : 0.1),
    accent2,
    accent2Soft: withAlpha(accent2, dark ? 0.16 : 0.1),
    ring: withAlpha(accent, 0.55),
    success: dark ? '#34D399' : '#047857',
    warning: dark ? '#FBBF24' : '#B45309',
    danger: dark ? '#F87171' : '#B91C1C',
    info: dark ? '#60A5FA' : '#1D4ED8',
    bubbleOwn: accent,
    bubbleOwnFg: ownFg,
    bubbleOther: dark ? mix(surface, text, 0.06) : mix(bg, text, 0.04),
    shadowColor: dark ? '#000000' : mix(text, accent, 0.2),
  };
}

export const THEME_SEEDS: Record<Exclude<ThemeId, 'custom-brand'>, ThemeSeed> = {
  'midnight-executive': {
    bg: '#080F1F',
    surface: '#111C30',
    accent: '#5B8CFF',
    accent2: '#8B5CF6',
    text: '#F8FAFC',
  },
  'arctic-professional': {
    bg: '#F6F8FC',
    surface: '#FFFFFF',
    accent: '#2563EB',
    accent2: '#0D9488',
    text: '#0F172A',
  },
  'royal-graphite': {
    bg: '#121318',
    surface: '#1D2029',
    accent: '#9B8CFF',
    accent2: '#D4B483',
    text: '#F5F5F7',
  },
  'emerald-enterprise': {
    bg: '#071C1A',
    surface: '#10302B',
    accent: '#34D399',
    accent2: '#5EEAD4',
    text: '#ECFDF5',
  },
  'royal-ivory': {
    bg: '#F7F6FA',
    surface: '#FFFFFF',
    accent: '#6D5BD0',
    accent2: '#8A6A2E',
    text: '#17151F',
  },
  'emerald-mist': {
    bg: '#F2FAF7',
    surface: '#FFFFFF',
    accent: '#047857',
    accent2: '#0F766E',
    text: '#0B2420',
  },
  'rose-noir': {
    bg: '#1A0E14',
    surface: '#2A1620',
    accent: '#FB7185',
    accent2: '#F0ABFC',
    text: '#FFF1F4',
  },
  'rose-blush': {
    bg: '#FFF6F8',
    surface: '#FFFFFF',
    accent: '#BE185D',
    accent2: '#9333EA',
    text: '#2A0E1A',
  },
  'amber-ember': {
    bg: '#17110A',
    surface: '#261C10',
    accent: '#F59E0B',
    accent2: '#FB923C',
    text: '#FFF8EB',
  },
  'amber-sand': {
    bg: '#FBF7EF',
    surface: '#FFFFFF',
    accent: '#B45309',
    accent2: '#C2410C',
    text: '#231A0B',
  },
  'ocean-abyss': {
    bg: '#04141C',
    surface: '#0B2430',
    accent: '#22D3EE',
    accent2: '#38BDF8',
    text: '#ECFEFF',
  },
  'ocean-breeze': {
    bg: '#F1F9FC',
    surface: '#FFFFFF',
    accent: '#0E7490',
    accent2: '#0369A1',
    text: '#082F3A',
  },
  'sunset-glow': {
    bg: '#1A0F14',
    surface: '#2A1820',
    accent: '#FF7A59',
    accent2: '#FFB547',
    text: '#FFF4EE',
  },
  'sunset-peach': {
    bg: '#FFF6F1',
    surface: '#FFFFFF',
    accent: '#C2410C',
    accent2: '#B45309',
    text: '#2A140A',
  },
  'violet-neon': {
    bg: '#0E0A1F',
    surface: '#1A1433',
    accent: '#A78BFA',
    accent2: '#F472B6',
    text: '#F5F3FF',
  },
  'violet-haze': {
    bg: '#F7F5FF',
    surface: '#FFFFFF',
    accent: '#6D28D9',
    accent2: '#DB2777',
    text: '#1E1240',
  },
  'lime-electric': {
    bg: '#0B130A',
    surface: '#142113',
    accent: '#A3E635',
    accent2: '#22D3EE',
    text: '#F7FEE7',
  },
  'lime-fresh': {
    bg: '#F7FCEF',
    surface: '#FFFFFF',
    accent: '#4D7C0F',
    accent2: '#0E7490',
    text: '#1A2E05',
  },
  'tropical-night': {
    bg: '#061A1A',
    surface: '#0D2B2A',
    accent: '#2DD4BF',
    accent2: '#FB7185',
    text: '#F0FDFA',
  },
  'tropical-day': {
    bg: '#F0FDFA',
    surface: '#FFFFFF',
    accent: '#0F766E',
    accent2: '#E11D48',
    text: '#042F2E',
  },
  'gold-noir': {
    bg: '#13100A',
    surface: '#211B10',
    accent: '#E9B949',
    accent2: '#C084FC',
    text: '#FFFBEB',
  },
  'gold-ivory': {
    bg: '#FFFBF0',
    surface: '#FFFFFF',
    accent: '#8A6116',
    accent2: '#7E22CE',
    text: '#2B1D05',
  },
  'aurora-night': {
    bg: '#071420',
    surface: '#0E2232',
    accent: '#34D399',
    accent2: '#818CF8',
    text: '#ECFEFF',
  },
  'aurora-dawn': {
    bg: '#F2FBF9',
    surface: '#FFFFFF',
    accent: '#047857',
    accent2: '#4F46E5',
    text: '#06281F',
  },
  'purple-midnight': {
    bg: '#120B1E',
    surface: '#1F1430',
    accent: '#C084FC',
    accent2: '#60A5FA',
    text: '#FAF5FF',
  },
  'purple-lilac': {
    bg: '#FAF5FF',
    surface: '#FFFFFF',
    accent: '#7E22CE',
    accent2: '#1D4ED8',
    text: '#2E1065',
  },
  'ruby-night': {
    bg: '#1A0A0D',
    surface: '#2A1116',
    accent: '#F43F5E',
    accent2: '#FBBF24',
    text: '#FFF1F2',
  },
  'ruby-rose': {
    bg: '#FFF5F6',
    surface: '#FFFFFF',
    accent: '#BE123C',
    accent2: '#B45309',
    text: '#2D0A12',
  },
  'sakura-night': {
    bg: '#1C1018',
    surface: '#2C1A26',
    accent: '#F9A8D4',
    accent2: '#A5B4FC',
    text: '#FDF2F8',
  },
  'sakura-bloom': {
    bg: '#FFF7FB',
    surface: '#FFFFFF',
    accent: '#BE185D',
    accent2: '#6D28D9',
    text: '#3B0A24',
  },
  'coral-deep': {
    bg: '#1A1111',
    surface: '#2A1B1A',
    accent: '#FB923C',
    accent2: '#38BDF8',
    text: '#FFF7ED',
  },
  'coral-shore': {
    bg: '#FFF8F3',
    surface: '#FFFFFF',
    accent: '#C2410C',
    accent2: '#0369A1',
    text: '#2A140A',
  },
  'forest-night': {
    bg: '#0A140E',
    surface: '#132219',
    accent: '#4ADE80',
    accent2: '#FACC15',
    text: '#F0FDF4',
  },
  'forest-moss': {
    bg: '#F3F8F2',
    surface: '#FFFFFF',
    accent: '#15803D',
    accent2: '#A16207',
    text: '#0B2414',
  },
  'cyber-neon': {
    bg: '#0B0716',
    surface: '#170F2A',
    accent: '#F0ABFC',
    accent2: '#22D3EE',
    text: '#FDF4FF',
  },
  'cyber-pop': {
    bg: '#FDF4FF',
    surface: '#FFFFFF',
    accent: '#A21CAF',
    accent2: '#0E7490',
    text: '#2A0A33',
  },
  'lavender-dusk': {
    bg: '#14121F',
    surface: '#211E33',
    accent: '#B4A7F5',
    accent2: '#F5B4D0',
    text: '#F5F3FF',
  },
  'lavender-mist': {
    bg: '#F8F7FF',
    surface: '#FFFFFF',
    accent: '#5B4FC4',
    accent2: '#B83280',
    text: '#1D1840',
  },
  'mocha-dark': {
    bg: '#15100C',
    surface: '#241B15',
    accent: '#D4A373',
    accent2: '#E9C46A',
    text: '#FDF8F3',
  },
  'mocha-latte': {
    bg: '#FAF6F1',
    surface: '#FFFFFF',
    accent: '#7C4A21',
    accent2: '#8A6116',
    text: '#24160C',
  },
  'glacier-night': {
    bg: '#08121C',
    surface: '#102030',
    accent: '#7DD3FC',
    accent2: '#A5F3FC',
    text: '#F0F9FF',
  },
  'glacier-ice': {
    bg: '#F3FAFF',
    surface: '#FFFFFF',
    accent: '#0369A1',
    accent2: '#0E7490',
    text: '#082436',
  },
  'mono-carbon': {
    bg: '#0E0F12',
    surface: '#1A1C21',
    accent: '#E5E7EB',
    accent2: '#94A3B8',
    text: '#F9FAFB',
  },
  'mono-paper': {
    bg: '#F5F6F7',
    surface: '#FFFFFF',
    accent: '#111827',
    accent2: '#475569',
    text: '#0B0D10',
  },
  // The colours of the official logo, as on the public website.
  'connect-night': {
    bg: '#06201A',
    surface: '#0D3128',
    accent: '#3DDC9A',
    accent2: '#FFCB45',
    text: '#F0FDF6',
  },
  'connect-day': {
    bg: '#F0FAF4',
    surface: '#FFFFFF',
    accent: '#0B7A54',
    accent2: '#B04A08',
    text: '#06281D',
  },
};

export const THEMES: Record<Exclude<ThemeId, 'custom-brand'>, Theme> = {
  'midnight-executive': {
    id: 'midnight-executive',
    name: 'Midnight Executive',
    description: 'Premium dark workspace.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['midnight-executive'], 'dark'),
  },
  'arctic-professional': {
    id: 'arctic-professional',
    name: 'Arctic Professional',
    description: 'Clean business workspace.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['arctic-professional'], 'light'),
  },
  'royal-graphite': {
    id: 'royal-graphite',
    name: 'Royal Graphite',
    description: 'Graphite surfaces with violet and champagne accents.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['royal-graphite'], 'dark'),
  },
  'emerald-enterprise': {
    id: 'emerald-enterprise',
    name: 'Emerald Enterprise',
    description: 'Deep green workspace with emerald accents.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['emerald-enterprise'], 'dark'),
  },
  'royal-ivory': {
    id: 'royal-ivory',
    name: 'Royal Ivory',
    description: 'Ivory surfaces with violet and gold accents.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['royal-ivory'], 'light'),
  },
  'emerald-mist': {
    id: 'emerald-mist',
    name: 'Emerald Mist',
    description: 'Fresh light workspace with emerald accents.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['emerald-mist'], 'light'),
  },
  'rose-noir': {
    id: 'rose-noir',
    name: 'Rose Noir',
    description: 'Deep plum workspace with rose accents.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['rose-noir'], 'dark'),
  },
  'rose-blush': {
    id: 'rose-blush',
    name: 'Rose Blush',
    description: 'Soft blush workspace with rose and violet accents.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['rose-blush'], 'light'),
  },
  'amber-ember': {
    id: 'amber-ember',
    name: 'Amber Ember',
    description: 'Warm dark workspace with amber accents.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['amber-ember'], 'dark'),
  },
  'amber-sand': {
    id: 'amber-sand',
    name: 'Amber Sand',
    description: 'Warm light workspace with amber accents.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['amber-sand'], 'light'),
  },
  'ocean-abyss': {
    id: 'ocean-abyss',
    name: 'Ocean Abyss',
    description: 'Deep sea workspace with cyan accents.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['ocean-abyss'], 'dark'),
  },
  'ocean-breeze': {
    id: 'ocean-breeze',
    name: 'Ocean Breeze',
    description: 'Airy light workspace with teal accents.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['ocean-breeze'], 'light'),
  },
  'sunset-glow': {
    id: 'sunset-glow',
    name: 'Sunset Glow',
    description: 'Sunset palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['sunset-glow'], 'dark'),
  },
  'sunset-peach': {
    id: 'sunset-peach',
    name: 'Sunset Peach',
    description: 'Sunset palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['sunset-peach'], 'light'),
  },
  'violet-neon': {
    id: 'violet-neon',
    name: 'Violet Neon',
    description: 'Neon Violet palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['violet-neon'], 'dark'),
  },
  'violet-haze': {
    id: 'violet-haze',
    name: 'Violet Haze',
    description: 'Neon Violet palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['violet-haze'], 'light'),
  },
  'lime-electric': {
    id: 'lime-electric',
    name: 'Electric Lime',
    description: 'Electric Lime palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['lime-electric'], 'dark'),
  },
  'lime-fresh': {
    id: 'lime-fresh',
    name: 'Fresh Lime',
    description: 'Electric Lime palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['lime-fresh'], 'light'),
  },
  'tropical-night': {
    id: 'tropical-night',
    name: 'Tropical Night',
    description: 'Tropical palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['tropical-night'], 'dark'),
  },
  'tropical-day': {
    id: 'tropical-day',
    name: 'Tropical Day',
    description: 'Tropical palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['tropical-day'], 'light'),
  },
  'gold-noir': {
    id: 'gold-noir',
    name: 'Gold Noir',
    description: 'Royal Gold palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['gold-noir'], 'dark'),
  },
  'gold-ivory': {
    id: 'gold-ivory',
    name: 'Gold Ivory',
    description: 'Royal Gold palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['gold-ivory'], 'light'),
  },
  'aurora-night': {
    id: 'aurora-night',
    name: 'Aurora Night',
    description: 'Aurora palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['aurora-night'], 'dark'),
  },
  'aurora-dawn': {
    id: 'aurora-dawn',
    name: 'Aurora Dawn',
    description: 'Aurora palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['aurora-dawn'], 'light'),
  },
  'purple-midnight': {
    id: 'purple-midnight',
    name: 'Midnight Purple',
    description: 'Midnight Purple palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['purple-midnight'], 'dark'),
  },
  'purple-lilac': {
    id: 'purple-lilac',
    name: 'Lilac',
    description: 'Midnight Purple palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['purple-lilac'], 'light'),
  },
  'ruby-night': {
    id: 'ruby-night',
    name: 'Ruby Night',
    description: 'Ruby palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['ruby-night'], 'dark'),
  },
  'ruby-rose': {
    id: 'ruby-rose',
    name: 'Ruby Rose',
    description: 'Ruby palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['ruby-rose'], 'light'),
  },
  'sakura-night': {
    id: 'sakura-night',
    name: 'Sakura Night',
    description: 'Cherry Blossom palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['sakura-night'], 'dark'),
  },
  'sakura-bloom': {
    id: 'sakura-bloom',
    name: 'Sakura Bloom',
    description: 'Cherry Blossom palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['sakura-bloom'], 'light'),
  },
  'coral-deep': {
    id: 'coral-deep',
    name: 'Coral Deep',
    description: 'Coral Reef palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['coral-deep'], 'dark'),
  },
  'coral-shore': {
    id: 'coral-shore',
    name: 'Coral Shore',
    description: 'Coral Reef palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['coral-shore'], 'light'),
  },
  'forest-night': {
    id: 'forest-night',
    name: 'Forest Night',
    description: 'Forest palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['forest-night'], 'dark'),
  },
  'forest-moss': {
    id: 'forest-moss',
    name: 'Forest Moss',
    description: 'Forest palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['forest-moss'], 'light'),
  },
  'cyber-neon': {
    id: 'cyber-neon',
    name: 'Cyber Neon',
    description: 'Cyberpunk palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['cyber-neon'], 'dark'),
  },
  'cyber-pop': {
    id: 'cyber-pop',
    name: 'Cyber Pop',
    description: 'Cyberpunk palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['cyber-pop'], 'light'),
  },
  'lavender-dusk': {
    id: 'lavender-dusk',
    name: 'Lavender Dusk',
    description: 'Lavender palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['lavender-dusk'], 'dark'),
  },
  'lavender-mist': {
    id: 'lavender-mist',
    name: 'Lavender Mist',
    description: 'Lavender palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['lavender-mist'], 'light'),
  },
  'mocha-dark': {
    id: 'mocha-dark',
    name: 'Dark Mocha',
    description: 'Mocha palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['mocha-dark'], 'dark'),
  },
  'mocha-latte': {
    id: 'mocha-latte',
    name: 'Latte',
    description: 'Mocha palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['mocha-latte'], 'light'),
  },
  'glacier-night': {
    id: 'glacier-night',
    name: 'Glacier Night',
    description: 'Glacier palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['glacier-night'], 'dark'),
  },
  'glacier-ice': {
    id: 'glacier-ice',
    name: 'Glacier Ice',
    description: 'Glacier palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['glacier-ice'], 'light'),
  },
  'mono-carbon': {
    id: 'mono-carbon',
    name: 'Carbon',
    description: 'Monochrome palette, dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['mono-carbon'], 'dark'),
  },
  'mono-paper': {
    id: 'mono-paper',
    name: 'Paper',
    description: 'Monochrome palette, light.',
    mode: 'light',
    colors: buildColors(THEME_SEEDS['mono-paper'], 'light'),
  },
  'connect-night': {
    id: 'connect-night',
    name: 'SampConnect Night',
    description: 'Deep green with mint and gold, the logo after dark.',
    mode: 'dark',
    colors: buildColors(THEME_SEEDS['connect-night'], 'dark'),
  },
  'connect-day': {
    id: 'connect-day',
    name: 'SampConnect Day',
    description: 'The green and gold of the logo on bright mint. Default.',
    mode: 'light',
    // White messages on the mint chat wallpaper.
    colors: { ...buildColors(THEME_SEEDS['connect-day'], 'light'), bubbleOther: '#FFFFFF' },
  },
};

/**
 * Colour palettes for the header switcher: each has a dark and a light theme, so light/dark
 * mode and the palette are chosen independently. 'brand' is the organization's colours.
 */
export const PALETTE_IDS = [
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
] as const;
export type PaletteId = (typeof PALETTE_IDS)[number];
export type ColorMode = 'light' | 'dark';

export const PALETTES: Record<
  PaletteId,
  { name: string; dark: BuiltInThemeId; light: BuiltInThemeId }
> = {
  connect: { name: 'SampConnect', dark: 'connect-night', light: 'connect-day' },
  sapphire: { name: 'Sapphire', dark: 'midnight-executive', light: 'arctic-professional' },
  royal: { name: 'Royal', dark: 'royal-graphite', light: 'royal-ivory' },
  emerald: { name: 'Emerald', dark: 'emerald-enterprise', light: 'emerald-mist' },
  rose: { name: 'Rose', dark: 'rose-noir', light: 'rose-blush' },
  amber: { name: 'Amber', dark: 'amber-ember', light: 'amber-sand' },
  ocean: { name: 'Ocean', dark: 'ocean-abyss', light: 'ocean-breeze' },
  sunset: { name: 'Sunset', dark: 'sunset-glow', light: 'sunset-peach' },
  violet: { name: 'Neon Violet', dark: 'violet-neon', light: 'violet-haze' },
  lime: { name: 'Electric Lime', dark: 'lime-electric', light: 'lime-fresh' },
  tropical: { name: 'Tropical', dark: 'tropical-night', light: 'tropical-day' },
  gold: { name: 'Royal Gold', dark: 'gold-noir', light: 'gold-ivory' },
  aurora: { name: 'Aurora', dark: 'aurora-night', light: 'aurora-dawn' },
  purple: { name: 'Midnight Purple', dark: 'purple-midnight', light: 'purple-lilac' },
  ruby: { name: 'Ruby', dark: 'ruby-night', light: 'ruby-rose' },
  sakura: { name: 'Cherry Blossom', dark: 'sakura-night', light: 'sakura-bloom' },
  coral: { name: 'Coral Reef', dark: 'coral-deep', light: 'coral-shore' },
  forest: { name: 'Forest', dark: 'forest-night', light: 'forest-moss' },
  cyber: { name: 'Cyberpunk', dark: 'cyber-neon', light: 'cyber-pop' },
  lavender: { name: 'Lavender', dark: 'lavender-dusk', light: 'lavender-mist' },
  mocha: { name: 'Mocha', dark: 'mocha-dark', light: 'mocha-latte' },
  glacier: { name: 'Glacier', dark: 'glacier-night', light: 'glacier-ice' },
  mono: { name: 'Monochrome', dark: 'mono-carbon', light: 'mono-paper' },
};

/** The built-in theme for a palette in a mode. */
export function paletteTheme(palette: PaletteId, mode: ColorMode): BuiltInThemeId {
  return (PALETTES[palette] ?? PALETTES.connect)[mode];
}

/** Which palette and mode a built-in theme belongs to (null for the brand theme). */
export function paletteOf(id: ThemeId): { palette: PaletteId; mode: ColorMode } | null {
  for (const p of PALETTE_IDS) {
    if (PALETTES[p].dark === id) return { palette: p, mode: 'dark' };
    if (PALETTES[p].light === id) return { palette: p, mode: 'light' };
  }
  return null;
}

export interface BrandThemeInput {
  primary: string;
  secondary: string;
  mode: 'dark' | 'light';
  /** Shown in the workspace switcher. Stored per tenant (white-label). */
  logoUrl?: string;
  workspaceName?: string;
}

/**
 * Theme 5: organization-controlled brand theme. Neutral surfaces are tinted
 * slightly toward the brand primary, and brand colors are nudged until they
 * meet WCAG 1.4.11 (3:1 for UI components) against the surface.
 */
export function createBrandTheme(input: BrandThemeInput): Theme {
  const dark = input.mode === 'dark';
  const bg = dark ? mix('#0B0E14', input.primary, 0.06) : mix('#F7F8FA', input.primary, 0.025);
  const surface = dark ? mix('#151922', input.primary, 0.07) : '#FFFFFF';
  const text = dark ? '#F5F7FA' : '#0F172A';
  const toward = dark ? '#FFFFFF' : '#000000';
  const accent = ensureContrast(input.primary, surface, 3, toward);
  const accent2 = ensureContrast(input.secondary, surface, 3, toward);
  return {
    id: 'custom-brand',
    name: input.workspaceName ? `${input.workspaceName} brand` : 'Custom Brand',
    description: 'Organization brand colors.',
    mode: input.mode,
    colors: buildColors({ bg, surface, accent, accent2, text }, input.mode),
  };
}

export function getTheme(id: ThemeId, brand?: BrandThemeInput): Theme {
  if (id === 'custom-brand') {
    return createBrandTheme(brand ?? { primary: '#5B8CFF', secondary: '#8B5CF6', mode: 'dark' });
  }
  return THEMES[id];
}

const kebab = (s: string) => s.replace(/[A-Z0-9]/g, (m) => `-${m.toLowerCase()}`);

/** CSS custom properties for a theme, e.g. { '--sc-color-bg': '#080F1F', ... }. */
export function themeToCssVars(theme: Theme): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(theme.colors)) out[`--sc-color-${kebab(k)}`] = v;
  return out;
}

/** Shadows tinted for a theme. */
export function shadowVars(theme: Theme): Record<string, string> {
  const c = theme.colors;
  const dark = theme.mode === 'dark';
  return {
    '--sc-shadow-sm': `0 1px 2px ${c.shadowColor}1F`,
    '--sc-shadow-md': dark
      ? `0 1px 0 0 rgb(255 255 255 / 4%) inset, 0 8px 24px -8px ${c.shadowColor}99`
      : `0 1px 2px ${c.shadowColor}14, 0 8px 24px -12px ${c.shadowColor}29`,
    '--sc-shadow-lg': dark
      ? `0 1px 0 0 rgb(255 255 255 / 5%) inset, 0 24px 48px -16px ${c.shadowColor}B3`
      : `0 2px 4px ${c.shadowColor}0F, 0 24px 48px -20px ${c.shadowColor}40`,
  };
}

/**
 * The quietest text tone that is still readable at small sizes: as close to the surface as
 * possible while keeping 4.5:1 (WCAG AA) against every background it is drawn on.
 */
function readableSubtle(text: string, backgrounds: string[], dark: boolean): string {
  for (let t = dark ? 0.45 : 0.42; t > 0; t -= 0.01) {
    const c = mix(text, backgrounds[0]!, t);
    if (backgrounds.every((b) => contrastRatio(c, b) >= 4.6)) return c;
  }
  return text;
}

/** The colours {@link strongerInk} works from: every background text is drawn on, and the inks. */
interface InkInput {
  backgrounds: readonly string[];
  text: string;
  textMuted: string;
  textSubtle: string;
  dark: boolean;
}

/**
 * Text and outlines for higher contrast, for any theme (docs/appearance.md): quiet text reaches
 * 7:1 (WCAG AAA) on every background, main text 12:1, outlines 3:1. Shared by web and phone.
 */
export function strongerInk({ backgrounds, text, textMuted, textSubtle, dark }: InkInput) {
  const ink = dark ? '#FFFFFF' : '#000000';
  const reach = (color: string, min: number) =>
    backgrounds.reduce((c, bg) => ensureContrast(c, bg, min, ink), color);
  const line = reach(mix(backgrounds[0]!, ink, 0.3), 3);
  return {
    text: reach(text, 12),
    textMuted: reach(textMuted, 8),
    textSubtle: reach(textSubtle, 7),
    border: line,
    borderStrong: reach(line, 4.5),
  };
}

/** The same theme with higher contrast: stronger ink, solid panels, a clear focus ring. */
export function moreContrast(theme: Theme): Theme {
  const c = theme.colors;
  return {
    ...theme,
    colors: {
      ...c,
      ...strongerInk({
        backgrounds: [c.surface, c.bg, c.surfaceRaised, c.surfaceSunken],
        text: c.text,
        textMuted: c.textMuted,
        textSubtle: c.textSubtle,
        dark: theme.mode === 'dark',
      }),
      surfaceGlass: c.surface,
      ring: c.accent,
    },
  };
}
