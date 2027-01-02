import Storage from 'expo-sqlite/kv-store';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, Platform, useColorScheme } from 'react-native';
import { setRegion } from '@sampledge/i18n';
import { useReducedMotion } from 'react-native-reanimated';
import { themeSource, type OrgBranding } from '../lib/branding';
import {
  effectiveAppearanceMode,
  FONT_SCALE,
  msUntilScheduleSwitch,
  type Appearance,
} from '@sampledge/contracts';
import type { ResolvedZone } from '@sampledge/design-tokens';
import type { ZoneId } from '@sampledge/contracts';
import {
  customTheme,
  moreContrast,
  motion,
  paletteOfTheme,
  paletteThemeId,
  THEMES,
  type CustomBrand,
  type PaletteId,
  type Theme,
  type ThemeId,
} from './themes';

/**
 * 'system' follows the OS: Midnight Executive in dark mode, Arctic Professional in light mode.
 * 'org' is the organization's branded theme (from the server).
 */
export type ThemePreference = ThemeId | 'system' | 'org';

interface ThemeContextValue {
  theme: Theme;
  /** The app's own theme, also inside a panel with a look of its own (docs/trinity-themes.md). */
  baseTheme: Theme;
  /** The panel this is in, when it has a look of its own. */
  zone: { id: ZoneId; look: ResolvedZone } | null;
  /** More contrast is on, here or on the phone. */
  highContrast: boolean;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
  /** Palette and light/dark/system mode, as the header switcher shows them. */
  appearance: Appearance;
  /** Applies a palette and mode on this device (callers sync it to the account). */
  setAppearance: (a: Appearance) => void;
  /** An occasion's colours for now (docs/occasion-themes.md); your own stay saved. */
  setGuestPalette: (p: PaletteId | null) => void;
  brand: CustomBrand;
  setBrand: (b: CustomBrand) => void;
  /** The organization's branding from the server, or null when it has none (or signed out). */
  org: OrgBranding | null;
  setOrg: (b: OrgBranding | null) => void;
  /** True when the organization's theme is showing because of its settings or your choice. */
  orgThemeActive: boolean;
  /** Durations to use for animations; all 0 when reduced motion is on. */
  motion: { fast: number; base: number; slow: number };
  reducedMotion: boolean;
  /** Interface settings from Appearance (text size, bubbles, corners, density, motion...). */
  prefs: AppearancePrefs;
  /** Multiplier for text sizes (Settings → Appearance → Text size). */
  textScale: number;
}

/** Everything in Appearance besides palette and mode. */
export type AppearancePrefs = Omit<Appearance, 'palette' | 'mode'>;

const PREF_KEY = 'theme.preference';
const BRAND_KEY = 'theme.brand';
const ORG_KEY = 'theme.org';
const SYSTEM_PALETTE_KEY = 'theme.systemPalette';
const PREFS_KEY = 'theme.prefs';
const DEFAULT_BRAND: CustomBrand = { primary: '#5B8CFF', secondary: '#8B5CF6', dark: true };

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = Storage.getItemSync(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** The phone's own contrast setting (Increase Contrast on iPhone, High contrast text on Android). */
function useDeviceContrast(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    if (!ios && Platform.OS !== 'android') return;
    void (
      ios
        ? AccessibilityInfo.isDarkerSystemColorsEnabled()
        : AccessibilityInfo.isHighTextContrastEnabled()
    )
      .then(setOn)
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener(
      ios ? 'darkerSystemColorsChanged' : 'highTextContrastChanged',
      setOn,
    );
    return () => sub.remove();
  }, []);
  return on;
}

/** Theme choice is a device preference kept outside the account cache, so it survives sign-out. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const reducedMotion = useReducedMotion();
  const deviceContrast = useDeviceContrast();
  const [preference, setPref] = useState<ThemePreference>(() =>
    readJson<ThemePreference>(PREF_KEY, 'system'),
  );
  const [brand, setBrandState] = useState<CustomBrand>(() => readJson(BRAND_KEY, DEFAULT_BRAND));
  // The palette 'Match device' uses (SampConnect Night / SampConnect Day unless another was chosen).
  const [systemPalette, setSystemPalette] = useState<PaletteId>(() =>
    readJson<PaletteId>(SYSTEM_PALETTE_KEY, 'connect'),
  );
  const [org, setOrgState] = useState<OrgBranding | null>(() =>
    readJson<OrgBranding | null>(ORG_KEY, null),
  );
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => readJson(PREFS_KEY, {}));
  const { clock: clockFormat, dateOrder, numbers } = prefs;
  // Before the screens under it draw, so the first times are already right.
  useMemo(
    () => setRegion({ clock: clockFormat, dateOrder, numbers }),
    [clockFormat, dateOrder, numbers],
  );
  const [guest, setGuestPalette] = useState<PaletteId | null>(null);
  // Re-render when a light/dark schedule switches.
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const ms = msUntilScheduleSwitch(prefs);
    if (ms == null) return;
    const t = setTimeout(() => setClock((n) => n + 1), Math.min(ms, 2 ** 31 - 1));
    return () => clearTimeout(t);
  }, [prefs, clock]);
  const [chosen, setChosen] = useState(() => {
    try {
      return Storage.getItemSync(PREF_KEY) !== null;
    } catch {
      return false;
    }
  });

  const setPreference = useCallback((p: ThemePreference) => {
    setPref(p);
    setChosen(true);
    Storage.setItemSync(PREF_KEY, JSON.stringify(p));
  }, []);
  const setAppearance = useCallback(
    (a: Appearance) => {
      const { palette, mode, ...rest } = a;
      const extra = Object.fromEntries(
        Object.entries(rest).filter(([, v]) => v !== null && v !== undefined),
      ) as AppearancePrefs;
      setPrefs(extra);
      Storage.setItemSync(PREFS_KEY, JSON.stringify(extra));
      if (palette === 'custom' && a.custom) {
        const b = {
          primary: a.custom.primary,
          secondary: a.custom.secondary,
          dark: mode !== 'light',
        };
        setBrandState(b);
        Storage.setItemSync(BRAND_KEY, JSON.stringify(b));
        return setPreference('custom');
      }
      if (palette === 'brand' || palette === 'custom') return setPreference('org');
      // A schedule keeps the light/dark you picked as the stored mode (it only decides which
      // shows when); turning it into 'system' would send "follow the device" back to your
      // account and repaint your other devices.
      if (mode === 'system') {
        setSystemPalette(palette);
        Storage.setItemSync(SYSTEM_PALETTE_KEY, JSON.stringify(palette));
        return setPreference('system');
      }
      setPreference(paletteThemeId(palette, mode));
    },
    [setPreference],
  );
  const setOrg = useCallback((b: OrgBranding | null) => {
    setOrgState(b);
    try {
      if (b) Storage.setItemSync(ORG_KEY, JSON.stringify(b));
      else Storage.removeItemSync(ORG_KEY);
    } catch {
      // The web preview's store may not be ready when the app starts; the server sends it again.
    }
  }, []);
  const setBrand = useCallback((b: CustomBrand) => {
    setBrandState(b);
    Storage.setItemSync(BRAND_KEY, JSON.stringify(b));
  }, []);

  const value = useMemo<ThemeContextValue>(() => {
    const source = themeSource(org, preference, chosen);
    const deviceDark = scheme !== 'light';
    // A light/dark schedule decides the mode (and 'system' follows the device).
    const scheduled = prefs.schedule
      ? effectiveAppearanceMode({ mode: 'system', schedule: prefs.schedule }, deviceDark)
      : null;
    const own = paletteOfTheme(preference as ThemeId);
    const chosenTheme =
      source === 'org' && org
        ? customTheme({
            primary: org.primary,
            secondary: org.secondary,
            dark: org.dark,
            workspaceName: org.organizationName,
          })
        : preference === 'custom'
          ? customTheme(scheduled ? { ...brand, dark: scheduled === 'dark' } : brand)
          : preference === 'system'
            ? THEMES[paletteThemeId(systemPalette, scheduled ?? (deviceDark ? 'dark' : 'light'))]
            : preference === 'org'
              ? scheme === 'light'
                ? THEMES['connect-day']
                : THEMES['connect-night']
              : scheduled && own
                ? THEMES[paletteThemeId(own.palette, scheduled)]
                : THEMES[preference];
    // Never over a company's own colours.
    const theme =
      guest && source !== 'org' && preference !== 'org'
        ? THEMES[paletteThemeId(guest, chosenTheme.dark ? 'dark' : 'light')]
        : chosenTheme;
    const base: Appearance =
      source === 'org' || preference === 'org'
        ? { palette: 'brand', mode: theme.dark ? 'dark' : 'light' }
        : preference === 'custom'
          ? {
              palette: 'custom',
              mode: brand.dark ? 'dark' : 'light',
              custom: { primary: brand.primary, secondary: brand.secondary },
            }
          : preference === 'system'
            ? { palette: systemPalette, mode: 'system' }
            : own
              ? { palette: own.palette, mode: own.mode }
              : { palette: 'connect', mode: 'dark' };
    const appearance: Appearance = { ...prefs, ...base };
    const reduced =
      prefs.motion === 'reduced' || (prefs.motion !== 'full' && reducedMotion) || false;
    const contrast = prefs.contrast === 'more' || (prefs.contrast !== 'standard' && deviceContrast);
    const shown = contrast ? moreContrast(theme) : theme;
    return {
      theme: shown,
      baseTheme: shown,
      zone: null,
      highContrast: contrast,
      preference,
      setPreference,
      appearance,
      setAppearance,
      setGuestPalette,
      brand,
      setBrand,
      org,
      setOrg,
      orgThemeActive: source === 'org',
      reducedMotion: reduced,
      motion: reduced ? { fast: 0, base: 0, slow: 0 } : motion,
      prefs,
      textScale: FONT_SCALE[prefs.fontSize ?? 'medium'],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clock re-evaluates the schedule
  }, [
    preference,
    brand,
    org,
    chosen,
    scheme,
    reducedMotion,
    deviceContrast,
    systemPalette,
    prefs,
    guest,
    clock,
    setPreference,
    setAppearance,
    setBrand,
    setOrg,
  ]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Replaces some colors for everything inside (a conversation's chat theme). */
export function ThemeOverride({
  colors,
  dark,
  children,
}: {
  colors: Partial<Theme['colors']> | null;
  /** Set when the colors turn light into dark, or the other way round. */
  dark?: boolean;
  children: ReactNode;
}) {
  const outer = useTheme();
  const value = useMemo(
    () =>
      colors
        ? {
            ...outer,
            theme: {
              ...outer.theme,
              dark: dark ?? outer.theme.dark,
              colors: { ...outer.theme.colors, ...colors },
            },
          }
        : outer,
    [outer, colors, dark],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Everything inside takes a panel's theme; null goes back to the app's own. */
export function ZoneOverride({
  zone,
  theme,
  children,
}: {
  zone: ThemeContextValue['zone'];
  theme: Theme | null;
  children: ReactNode;
}) {
  const outer = useTheme();
  const value = useMemo(
    () =>
      zone && theme
        ? { ...outer, theme, zone }
        : outer.zone
          ? { ...outer, theme: outer.baseTheme, zone: null }
          : outer,
    [outer, zone, theme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
