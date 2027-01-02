'use client';
import * as React from 'react';
import {
  DEFAULT_APP_FONT,
  DEVICE_APP_FONT,
  FONT_SCALE,
  appFont,
  effectiveAppearanceMode,
  msUntilScheduleSwitch,
  type Appearance,
} from '@sampledge/contracts';
import {
  DEFAULT_THEME,
  createBrandTheme,
  PALETTES,
  PALETTE_IDS,
  THEME_IDS,
  getTheme,
  moreContrast,
  paletteOf,
  paletteTheme,
  themeToCssVars,
  type BrandThemeInput,
  type ColorMode,
  type PaletteId,
  type Theme,
  type ThemeId,
} from '@sampledge/design-tokens';
import { PREFS_STORAGE_KEY } from './storage-keys.js';

export const THEME_STORAGE_KEY = 'sampledge.theme';
export const BRAND_STORAGE_KEY = 'sampledge.brand';
/** 'system' when the app follows the device's light/dark setting. */
export const MODE_STORAGE_KEY = 'sampledge.themeMode';
export { PREFS_STORAGE_KEY };

export type AppearancePaletteId = PaletteId | 'brand' | 'custom';
export type AppearanceModeId = 'light' | 'dark' | 'system';
/** Palette and mode, plus the optional settings from Settings → Appearance. */
export type AppearanceChoice = Omit<Appearance, 'palette' | 'mode'> & {
  palette: AppearancePaletteId;
  mode: AppearanceModeId;
};
export type AppearancePrefs = Omit<AppearanceChoice, 'palette' | 'mode'>;

interface ThemeContextValue {
  themeId: ThemeId;
  theme: Theme;
  /** The app's own theme, also inside a zone with a look of its own. */
  baseTheme: Theme;
  /** Higher contrast is on (chosen, or asked for by the device). */
  highContrast: boolean;
  setTheme: (id: ThemeId) => void;
  /** Palette and light/dark/system mode, as the header switcher shows them. */
  appearance: AppearanceChoice;
  /** Applies a palette and mode on this device (callers sync it to the account). */
  setAppearance: (a: AppearanceChoice) => void;
  /**
   * A palette worn for a while over the person's own (occasion themes, only when they asked for
   * it); null puts theirs back. Never saved: `appearance` keeps saying what they chose.
   * `mode` also replaces light or dark; left out, theirs stays.
   */
  setGuestPalette: (p: PaletteId | null, mode?: ColorMode) => void;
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

/** Another theme for everything inside (a zone). null keeps the one around it. */
export function ThemeScope({
  theme,
  children,
}: {
  theme: Theme | null;
  children: React.ReactNode;
}) {
  const outer = useTheme();
  const value = React.useMemo(
    () => (theme ? { ...outer, theme } : { ...outer, theme: outer.baseTheme }),
    [outer, theme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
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
/** Sign-in and sign-up wear the logo's green until this device has a look of its own. */
const SIGNED_OUT_THEME: ThemeId = 'emerald-mist';
const SIGNED_OUT_PATHS = /^\/(login|signup|register|forgot-password|reset-password|activate)(\/|$)/;
const PAIRS = PALETTE_IDS.map((p) => [PALETTES[p].dark, PALETTES[p].light]);
export const themeInitScript = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');var ok=${JSON.stringify(THEME_IDS)};if(ok.indexOf(t)<0)t=${SIGNED_OUT_PATHS}.test(location.pathname)?'${SIGNED_OUT_THEME}':'${DEFAULT_THEME}';if(localStorage.getItem('${MODE_STORAGE_KEY}')==='system'){var d=matchMedia('(prefers-color-scheme: dark)').matches;var P=${JSON.stringify(PAIRS)};for(var i=0;i<P.length;i++)if(P[i].indexOf(t)>=0)t=P[i][d?0:1];}document.documentElement.setAttribute('data-theme',t);var p=JSON.parse(localStorage.getItem('${PREFS_STORAGE_KEY}')||'{}');var r=document.documentElement;var F=${JSON.stringify(FONT_SCALE)};if(p.fontSize&&F[p.fontSize])r.style.fontSize=(F[p.fontSize]*100)+'%';if(/^[a-z0-9-]+$/.test(p.font||'')&&p.font!=='${DEFAULT_APP_FONT}'){var f=p.font;r.style.setProperty('--sc-app-font','sc-'+f);var l=document.createElement('link');l.id='sc-font-'+f;l.rel='stylesheet';l.href='/fonts/app/'+f+'.css';document.head.appendChild(l);}['density','bubbleStyle','corners','motion','sidebar'].forEach(function(k){if(p[k])r.setAttribute('data-'+k.toLowerCase(),p[k]);});if(p.effects===false)r.setAttribute('data-effects','off');if(p.sectionColors===false)r.setAttribute('data-section-colors','off');}catch(e){}})();`;

function prefersDark(): boolean {
  try {
    return matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

/** The theme for a palette and mode (system resolves against the device). */
export function resolveAppearance(a: AppearanceChoice, dark = prefersDark()): ThemeId {
  if (a.palette === 'brand' || a.palette === 'custom') return 'custom-brand';
  return paletteTheme(a.palette, effectiveAppearanceMode(a, dark));
}

const CONTRAST_QUERY = '(prefers-contrast: more)';
/** Higher contrast: chosen, or asked for by the device and not turned off here. */
function wantsContrast(p: AppearancePrefs): boolean {
  if (p.contrast === 'more' || p.contrast === 'standard') return p.contrast === 'more';
  try {
    return matchMedia(CONTRAST_QUERY).matches;
  } catch {
    return false;
  }
}

/** Loads the stylesheet of an app font (its letters come only when something is written in them). */
export function loadAppFont(id: string) {
  if (id === DEVICE_APP_FONT) return;
  if (document.getElementById(`sc-font-${id}`)) return;
  const l = document.createElement('link');
  l.id = `sc-font-${id}`;
  l.rel = 'stylesheet';
  l.href = `/fonts/app/${id}.css`;
  document.head.append(l);
}

/** The family of an app font, for `font-family`. */
export const appFontFamily = (id: string) =>
  id === DEVICE_APP_FONT ? 'var(--sc-font-device)' : `sc-${id}`;

/** Puts the interface settings on <html>, where globals.css reads them. */
export function applyPrefsToDocument(p: AppearancePrefs) {
  const root = document.documentElement;
  root.style.fontSize =
    p.fontSize && p.fontSize !== 'medium' ? `${FONT_SCALE[p.fontSize] * 100}%` : '';
  const font = appFont(p.font).id;
  if (font === DEFAULT_APP_FONT) root.style.removeProperty('--sc-app-font');
  else {
    loadAppFont(font);
    root.style.setProperty('--sc-app-font', appFontFamily(font));
  }
  const attrs: [string, string | null | undefined][] = [
    ['data-density', p.density],
    ['data-bubblestyle', p.bubbleStyle],
    ['data-corners', p.corners],
    ['data-motion', p.motion],
    ['data-contrast', wantsContrast(p) ? 'more' : undefined],
    ['data-sidebar', p.sidebar],
    ['data-effects', p.effects === false ? 'off' : undefined],
    ['data-section-colors', p.sectionColors === false ? 'off' : undefined],
  ];
  for (const [k, v] of attrs) {
    if (v) root.setAttribute(k, v);
    else root.removeAttribute(k);
  }
}

function readPrefs(): AppearancePrefs {
  try {
    const v = JSON.parse(safeGet(PREFS_STORAGE_KEY) ?? '{}') as AppearancePrefs;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function applyToDocument(theme: Theme, contrast: boolean) {
  const root = document.documentElement;
  root.setAttribute('data-theme', theme.id);
  root.style.colorScheme = theme.mode;
  const vars = themeToCssVars(contrast ? moreContrast(theme) : theme);
  // Built-in themes come from the stylesheet; brand themes and higher contrast need inline vars.
  for (const k of Object.keys(vars)) root.style.removeProperty(k);
  if (contrast || theme.id === 'custom-brand')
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
  const [prefs, setPrefs] = React.useState<AppearancePrefs>({});
  // The palette when it isn't one of the built-in ones ('custom' or 'brand').
  const [special, setSpecial] = React.useState<'custom' | null>(null);
  // Light, dark or system for your own colours.
  const [customMode, setCustomMode] = React.useState<AppearanceModeId>('dark');
  const [clock, setClock] = React.useState(0);
  const [guest, setGuest] = React.useState<{ palette: PaletteId; mode?: ColorMode } | null>(null);
  const setGuestPalette = React.useCallback(
    (palette: PaletteId | null, mode?: ColorMode) => setGuest(palette ? { palette, mode } : null),
    [],
  );
  const [contrast, setContrast] = React.useState(false);
  const first = React.useRef(true);

  React.useEffect(() => {
    const stored = safeGet(THEME_STORAGE_KEY);
    const followSystem = safeGet(MODE_STORAGE_KEY) === 'system';
    const p = readPrefs();
    setPrefs(p);
    applyPrefsToDocument(p);
    setSystem(followSystem);
    if (
      stored === 'custom-brand' &&
      p.custom &&
      safeGet(`${PREFS_STORAGE_KEY}.palette`) === 'custom'
    )
      setSpecial('custom');
    if (isThemeId(stored)) {
      const pal = paletteOf(stored);
      const cm = safeGet(`${PREFS_STORAGE_KEY}.customMode`);
      if (cm === 'light' || cm === 'dark' || cm === 'system') setCustomMode(cm);
      setThemeId(
        (followSystem || p.schedule) && pal
          ? resolveAppearance({
              palette: pal.palette,
              mode: followSystem ? 'system' : pal.mode,
              schedule: p.schedule,
            })
          : stored,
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

  const own = React.useMemo(() => {
    if (special === 'custom' && prefs.custom && themeId === 'custom-brand') {
      const mode = effectiveAppearanceMode(
        { mode: customMode, schedule: prefs.schedule },
        prefersDark(),
      );
      return {
        ...createBrandTheme({ ...prefs.custom, mode }),
        name: 'Your colours',
        description: 'Your own colours.',
      };
    }
    return getTheme(themeId, brand ?? undefined);
    // `clock` re-evaluates scheduled and system modes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeId, brand, special, prefs.custom, prefs.schedule, customMode, clock]);
  const theme = React.useMemo(
    () => (guest ? getTheme(paletteTheme(guest.palette, guest.mode ?? own.mode)) : own),
    [guest, own],
  );

  React.useEffect(() => {
    const on = () => {
      setContrast(wantsContrast(prefs));
      applyPrefsToDocument(prefs);
    };
    setContrast(wantsContrast(prefs));
    if (prefs.contrast === 'more' || prefs.contrast === 'standard') return;
    let mq: MediaQueryList | null = null;
    try {
      mq = matchMedia(CONTRAST_QUERY);
    } catch {
      /* no media queries */
    }
    mq?.addEventListener('change', on);
    return () => mq?.removeEventListener('change', on);
  }, [prefs]);

  React.useEffect(() => {
    const root = document.documentElement;
    if (!first.current) {
      // Smooth color crossfade on theme change (disabled under reduced motion via CSS).
      root.classList.add('sc-theme-transition');
      const t = setTimeout(() => root.classList.remove('sc-theme-transition'), 300);
      applyToDocument(theme, contrast);
      return () => clearTimeout(t);
    }
    first.current = false;
    applyToDocument(theme, contrast);
  }, [theme, contrast]);

  const setTheme = React.useCallback((id: ThemeId) => {
    setSystem(false);
    setSpecial(null);
    safeSet(MODE_STORAGE_KEY, null);
    setThemeId(id);
    safeSet(THEME_STORAGE_KEY, id);
  }, []);

  const setAppearance = React.useCallback((a: AppearanceChoice) => {
    const { palette, mode, ...rest } = a;
    // Fields a caller leaves out keep their value; null clears them.
    const next: AppearancePrefs = { ...readPrefs(), ...rest };
    for (const k of Object.keys(next) as (keyof AppearancePrefs)[])
      if (next[k] === undefined || next[k] === null) delete next[k];
    setPrefs(next);
    safeSet(PREFS_STORAGE_KEY, JSON.stringify(next));
    applyPrefsToDocument(next);
    const full = { ...next, palette, mode };
    const id = resolveAppearance(full);
    setSystem(mode === 'system');
    safeSet(MODE_STORAGE_KEY, mode === 'system' ? 'system' : null);
    if (palette === 'custom' && next.custom) {
      setSpecial('custom');
      safeSet(`${PREFS_STORAGE_KEY}.palette`, 'custom');
      safeSet(`${PREFS_STORAGE_KEY}.customMode`, mode);
    } else {
      setSpecial(null);
      safeSet(`${PREFS_STORAGE_KEY}.palette`, null);
    }
    setCustomMode(mode);
    setThemeId(id);
    safeSet(THEME_STORAGE_KEY, id);
  }, []);
  // Following the device or a schedule: switch when the OS goes light or dark, or the clock
  // reaches the next switch time.
  React.useEffect(() => {
    if (!system && !prefs.schedule && customMode !== 'system') return;
    let mq: MediaQueryList | null = null;
    try {
      mq = matchMedia('(prefers-color-scheme: dark)');
    } catch {
      /* no media queries */
    }
    const on = () => {
      setClock((c) => c + 1);
      setThemeId((cur) => {
        const p = paletteOf(cur);
        return p
          ? resolveAppearance(
              { palette: p.palette, mode: system ? 'system' : p.mode, schedule: prefs.schedule },
              mq?.matches ?? true,
            )
          : cur;
      });
    };
    if (system || customMode === 'system') mq?.addEventListener('change', on);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = () => {
      const ms = msUntilScheduleSwitch(prefs);
      if (ms !== null)
        timer = setTimeout(() => {
          on();
          arm();
        }, ms);
    };
    arm();
    return () => {
      mq?.removeEventListener('change', on);
      if (timer) clearTimeout(timer);
    };
  }, [system, prefs, customMode]);

  const appearance = React.useMemo<AppearanceChoice>(() => {
    if (special === 'custom')
      return { ...prefs, palette: 'custom', mode: system ? 'system' : customMode };
    const p = paletteOf(themeId);
    if (!p)
      return { ...prefs, palette: 'brand', mode: system ? 'system' : (brand?.mode ?? 'dark') };
    // With a schedule the stored mode is what the header last chose.
    return { ...prefs, palette: p.palette, mode: system ? 'system' : p.mode };
  }, [themeId, system, brand, prefs, special, customMode]);
  const setBrand = React.useCallback((b: BrandThemeInput | null) => {
    setBrandState(b);
    safeSet(BRAND_STORAGE_KEY, b ? JSON.stringify(b) : null);
  }, []);

  const value = React.useMemo(
    () => ({
      themeId,
      theme,
      baseTheme: theme,
      highContrast: contrast,
      setTheme,
      appearance,
      setAppearance,
      setGuestPalette,
      brand,
      setBrand,
    }),
    [
      themeId,
      theme,
      contrast,
      setTheme,
      appearance,
      setAppearance,
      setGuestPalette,
      brand,
      setBrand,
    ],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
