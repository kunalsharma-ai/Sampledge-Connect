/**
 * The official logos of the Sampledge apps SampConnect works with (SampForce, SampCrew,
 * SampCode, SampBidx, SampTrek, Talk2Tax, Samp360 DIY, MADP, SampBuzz). The files are Kunal's official artwork, unchanged:
 * - web: `/apps/<key>/icon.svg`, `logo-dark.svg`, `logo-light.svg` (animated with CSS inside the
 *   file, still when the device asks for less motion) plus `icon.png`, `logo-dark.png`,
 *   `logo-light.png` for still pictures;
 * - phone: the same PNGs in `apps/mobile/assets/apps/<key>/`, animated by the app.
 * `logo-dark` is made for dark backgrounds and `logo-light` for light ones.
 * Every place that names one of these apps shows its logo through `SampAppLogo` (web and phone).
 */
export const SAMP_APP_KEYS = [
  'sampforce',
  'sampcrew',
  'sampcode',
  'sampbidx',
  'samptrek',
  'talk2tax',
  'samp360diy',
  'madp',
  'sampbuzz',
] as const;
export type SampAppKey = (typeof SAMP_APP_KEYS)[number];

export interface SampAppBrand {
  key: SampAppKey;
  /** Official spelling. */
  name: string;
  /** The line under the name in the full logo. */
  tagline: string;
  /** Full logo width ÷ height (both variants are the same size). Null: only a mark was supplied, so its name is written beside it. */
  logoAspect: number | null;
  /** A simpler mark was supplied for sizes under 24 px (`icon-small`). */
  small?: true;
  /** Main colour of the artwork, for glows and accents. */
  glow: string;
}

export const SAMP_APP_BRANDS: Record<SampAppKey, SampAppBrand> = {
  sampforce: {
    key: 'sampforce',
    name: 'SampForce',
    tagline: 'Sell. Close. Grow.',
    logoAspect: 1422 / 384,
    glow: '#F04438',
  },
  sampcrew: {
    key: 'sampcrew',
    name: 'SampCrew',
    tagline: 'People, simplified.',
    logoAspect: 1458 / 384,
    glow: '#C084FC',
  },
  sampcode: {
    key: 'sampcode',
    name: 'SampCode',
    tagline: 'Write. Run. Ship.',
    logoAspect: 1416 / 384,
    glow: '#6366F1',
  },
  sampbidx: {
    key: 'sampbidx',
    name: 'SampBidx',
    tagline: 'Bid smart. Win more.',
    logoAspect: 1518 / 384,
    glow: '#F97316',
  },
  samptrek: {
    key: 'samptrek',
    name: 'SampTrek',
    tagline: 'Projects on track.',
    logoAspect: 1434 / 384,
    glow: '#D946EF',
  },
  talk2tax: {
    key: 'talk2tax',
    name: 'Talk2Tax',
    tagline: 'Talk. File. Relax.',
    logoAspect: 1404 / 384,
    glow: '#0EA5E9',
  },
  samp360diy: {
    key: 'samp360diy',
    name: 'Samp360 DIY',
    tagline: 'Sample and fieldwork, on autopilot.',
    logoAspect: 6561 / 1640,
    glow: '#8B2BEA',
  },
  madp: {
    key: 'madp',
    name: 'MADP',
    tagline: 'Master Audience Data Platform.',
    logoAspect: null,
    glow: '#7C3AED',
  },
  sampbuzz: {
    key: 'sampbuzz',
    name: 'SampBuzz',
    tagline: 'Marketing OS.',
    logoAspect: 394 / 86,
    small: true,
    glow: '#2563EB',
  },
};

/**
 * Which Sampledge app a name, id or logo path means, or null. Accepts the many spellings used
 * around the code: `SampForce`, `Samptrek`, `SampTrek-E`, `SampBidX`, `sampledge.sampcode`,
 * `sampforce.calendar`, `/apps/sampcrew.svg`... MADP is four letters that other words can hold, so it must stand alone.
 */
export function sampAppKey(value: string | null | undefined): SampAppKey | null {
  if (!value) return null;
  const v = value.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (const k of SAMP_APP_KEYS) if (k !== 'madp' && v.includes(k)) return k;
  if (v.startsWith('samp360')) return 'samp360diy';
  if (/(^|[^a-z0-9])madp([^a-z0-9]|$)/i.test(value)) return 'madp';
  return null;
}

/** Web paths of an app's official files. */
export function sampAppAssets(key: SampAppKey) {
  const base = `/apps/${key}`;
  return {
    icon: `${base}/icon.svg`,
    iconStill: `${base}/icon.png`,
    logo: { dark: `${base}/logo-dark.svg`, light: `${base}/logo-light.svg` },
    /** The mark for sizes under 24 px, still. Null: the normal one is used. */
    small: SAMP_APP_BRANDS[key].small ? `${base}/icon-small.svg` : null,
    logoStill: { dark: `${base}/logo-dark.png`, light: `${base}/logo-light.png` },
  };
}

/**
 * True when an app's stored logo is the official one (or none), so the official animated logo
 * is shown. A logo an admin uploaded themselves always wins.
 */
export function usesOfficialLogo(logo: string | null | undefined): boolean {
  return !logo || logo.startsWith('/apps/') || logo.startsWith('/integrations/');
}
