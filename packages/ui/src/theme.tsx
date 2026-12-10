'use client';
import * as React from 'react';
import {
  DEFAULT_THEME,
  PALETTES,
  PALETTE_IDS,
  THEME_IDS,
  getTheme,
  paletteOf,
  paletteTheme,
  themeToCssVars,
  type BrandThemeInput,
  type PaletteId,
  type Theme,
  type ThemeId,
} from '@sampledge/design-tokens';

export const THEME_STORAGE_KEY = 'sampledge.theme';
export const BRAND_STORAGE_KEY = 'sampledge.brand';
/** 'system' when the app follows the device's light/dark setting. */
export const MODE_STORAGE_KEY = 'sampledge.themeMode';

export type AppearancePaletteId = PaletteId | 'brand';
export type AppearanceModeId = 'light' | 'dark' | 'system';
export interface AppearanceChoice {
  palette: AppearancePaletteId;
  mode: AppearanceModeId;
}

interface ThemeContextValue {
  themeId: ThemeId;
  theme: Theme;
  setTheme: (id: ThemeId) => void;
  /** Palette and light/dark/system mode, as the header switcher shows them. */
  appearance: AppearanceChoice;
  /** Applies a palette and mode on this device (callers sync it to the account). */
  setAppearance: (a: AppearanceChoice) => void;
  /** Organization brand (white-label). Set by the tenant's branding settings. */
  brand: BrandThemeInput | null;
  setBrand: (brand: BrandThemeInput | null) => void;
}

const ThemeContext = React.createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const ctx = React.useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}

function isThemeId(v: unknown): v is ThemeId {
  return typeof v === 'string' && (THEME_IDS as readonly string[]).includes(v);
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode); preference lasts for this session only */
  }
}

/**
 * Inline this in <head> (before paint) so the persisted theme applies without a flash.
 * Kept tiny and dependency-free on purpose.
 */
const PAIRS = PALETTE_IDS.map((p) => [PALETTES[p].dark, PALETTES[p].light]);
export const themeInitScript = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');var ok=${JSON.stringify(THEME_IDS)};if(ok.indexOf(t)<0)t='${DEFAULT_THEME}';if(localStorage.getItem('${MODE_STORAGE_KEY}')==='system'){var d=matchMedia('(prefers-color-scheme: dark)').matches;var P=${JSON.stringify(PAIRS)};for(var i=0;i<P.length;i++)if(P[i].indexOf(t)>=0)t=P[i][d?0:1];}document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

function prefersDark(): boolean {
  try {
    return matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

/** The theme for a palette and mode (system resolves against the device). */
export function resolveAppearance(a: AppearanceChoice, dark = prefersDark()): ThemeId {
  if (a.palette === 'brand') return 'custom-brand';
  const mode = a.mode === 'system' ? (dark ? 'dark' : 'light') : a.mode;
  return paletteTheme(a.palette, mode);
}

function applyToDocument(theme: Theme) {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme.id);
  root.style.colorScheme = theme.mode;
  const vars = themeToCssVars(theme);
  // Built-in themes come from the stylesheet; only brand themes need inline vars.
  for (const k of Object.keys(vars)) root.style.removeProperty(k);
  if (theme.id === 'custom-brand')
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
}

export function ThemeProvider({
  children,
  defaultTheme = DEFAULT_THEME,
}: {
  children: React.ReactNode;
  defaultTheme?: ThemeId;
}) {
  const [themeId, setThemeId] = React.useState<ThemeId>(defaultTheme);
  const [brand, setBrandState] = React.useState<BrandThemeInput | null>(null);
  const [system, setSystem] = React.useState(false);
  const first = React.useRef(true);

  React.useEffect(() => {
    const stored = safeGet(THEME_STORAGE_KEY);
    const followSystem = safeGet(MODE_STORAGE_KEY) === 'system';
    setSystem(followSystem);
    if (isThemeId(stored)) {
      const p = paletteOf(stored);
      setThemeId(
        followSystem && p ? resolveAppearance({ palette: p.palette, mode: 'system' }) : stored,
      );
    }
    const b = safeGet(BRAND_STORAGE_KEY);
    if (b) {
      try {
        setBrandState(JSON.parse(b) as BrandThemeInput);
      } catch {
        safeSet(BRAND_STORAGE_KEY, null);
      }
    }
  }, []);

  const theme = React.useMemo(() => getTheme(themeId, brand ?? undefined), [themeId, brand]);

  React.useEffect(() => {
    const root = document.documentElement;
    if (!first.current) {
      // Smooth color crossfade on theme change (disabled under reduced motion via CSS).
      root.classList.add('sc-theme-transition');
      const t = setTimeout(() => root.classList.remove('sc-theme-transition'), 300);
      applyToDocument(theme);
      return () => clearTimeout(t);
    }
    first.current = false;
    applyToDocument(theme);
  }, [theme]);

  const setTheme = React.useCallback((id: ThemeId) => {
    setSystem(false);
    safeSet(MODE_STORAGE_KEY, null);
    setThemeId(id);
    safeSet(THEME_STORAGE_KEY, id);
  }, []);

  const setAppearance = React.useCallback((a: AppearanceChoice) => {
    const id = resolveAppearance(a);
    setSystem(a.mode === 'system');
    safeSet(MODE_STORAGE_KEY, a.mode === 'system' ? 'system' : null);
    setThemeId(id);
    safeSet(THEME_STORAGE_KEY, id);
  }, []);

  // Following the device: switch when the OS goes light or dark.
  React.useEffect(() => {
    if (!system) return;
    let mq: MediaQueryList;
    try {
      mq = matchMedia('(prefers-color-scheme: dark)');
    } catch {
      return;
    }
    const on = () =>
      setThemeId((cur) => {
        const p = paletteOf(cur);
        return p ? resolveAppearance({ palette: p.palette, mode: 'system' }, mq.matches) : cur;
      });
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [system]);

  const appearance = React.useMemo<AppearanceChoice>(() => {
    const p = paletteOf(themeId);
    if (!p) return { palette: 'brand', mode: system ? 'system' : (brand?.mode ?? 'dark') };
    return { palette: p.palette, mode: system ? 'system' : p.mode };
  }, [themeId, system, brand]);
  const setBrand = React.useCallback((b: BrandThemeInput | null) => {
    setBrandState(b);
    safeSet(BRAND_STORAGE_KEY, b ? JSON.stringify(b) : null);
  }, []);

  const value = React.useMemo(
    () => ({ themeId, theme, setTheme, appearance, setAppearance, brand, setBrand }),
    [themeId, theme, setTheme, appearance, setAppearance, brand, setBrand],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
