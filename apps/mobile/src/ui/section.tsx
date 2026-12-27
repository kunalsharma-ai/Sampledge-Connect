import {
  SECTION_IDENTITIES,
  sectionColors,
  sectionKeyFor,
  type SectionColors,
  type SectionKey,
  type IconBase,
  type SectionSpace,
} from '@sampledge/design-tokens';
import { useMemo, type ComponentType, type ReactNode } from 'react';
import { isNetworkTenant } from '../auth/session';
import { useApp } from '../state/AppProvider';
import { ThemeOverride, useTheme } from '../theme/ThemeProvider';
import { alpha } from '../theme/themes';

/**
 * Section looks on the phone (docs/section-looks.md): the same identities as the web, from
 * design-tokens section-identity.ts. Work uses deeper tones, Network warmer, brighter ones.
 * Colours are accents only; surfaces, text and bubbles keep following your theme. With
 * Appearance → Section colours off, every section uses your palette's accent.
 */

export function useSectionSpace(): SectionSpace {
  const { session } = useApp();
  return session && isNetworkTenant(session) ? 'network' : 'work';
}

export interface SectionLook extends SectionColors {
  key: SectionKey;
  /** Section colours are on (Appearance → Section colours). */
  on: boolean;
  /** Gradient stops for tiles and bars (your accent when section colours are off). */
  stops: [string, string, string];
}

/** A section's colours on the current theme. `id` may be a tab, route or module id. */
export function useSectionLook(id: string, space?: SectionSpace): SectionLook {
  const { theme, appearance, zone } = useTheme();
  const ctxSpace = useSectionSpace();
  const sp = space ?? ctxSpace;
  const on = appearance.sectionColors !== false;
  const key = sectionKeyFor(id);
  const c = theme.colors;
  return useMemo(() => {
    const s = sectionColors(key, sp, {
      dark: theme.dark,
      surface: c.surface,
      // A panel with its own look can have a background harder to read on.
      surfaceRaised: zone?.look.hardest.slice(0, 7) ?? c.surfaceRaised,
    });
    if (!on)
      return {
        ...s,
        key,
        on,
        ink: c.accent,
        inkFg: c.onAccent,
        soft: alpha(c.accent, theme.dark ? 0.18 : 0.12),
        glow: alpha(c.accent, 0.4),
        stops: [c.accent, c.accent, c.accentSecondary],
      };
    // An icon colour picked for the panel goes for the 3D tiles too.
    const v = zone?.look.vars;
    if (v?.['--sec-via'])
      return { ...s, key, on, stops: [v['--sec-from']!, v['--sec-via'], v['--sec-to']!] };
    return { ...s, key, on, stops: [s.from, s.via, s.to] };
  }, [
    key,
    sp,
    theme.dark,
    c.surface,
    c.surfaceRaised,
    c.accent,
    c.accentSecondary,
    c.onAccent,
    on,
    zone,
  ]);
}

/** The colours a customized icon falls back to in a section (docs/iconverse.md). */
export function useSectionIconBase(id: string): IconBase {
  const look = useSectionLook(id);
  const { theme } = useTheme();
  return useMemo(
    () => ({
      main: look.ink,
      second: look.stops[2],
      third: look.stops[0],
      ink: look.ink,
      fg: look.inkFg,
      surface: theme.colors.surface,
      text: theme.colors.text,
      dark: theme.dark,
    }),
    [look, theme],
  );
}

export function sectionMotionOf(id: string) {
  return SECTION_IDENTITIES[sectionKeyFor(id)].motion;
}

/**
 * Gives a screen its section's accent: everything inside that uses the theme accent (chips,
 * buttons, links, spinners) takes the section colour. Chat bubbles, surfaces and text keep
 * your theme. Does nothing when section colours are off, or in a panel with a look of its own
 * (docs/trinity-themes.md), which keeps its accent.
 */
export function SectionScope({ section, children }: { section: string; children: ReactNode }) {
  const look = useSectionLook(section);
  const { zone } = useTheme();
  const colors = useMemo(
    () => (look.on && !zone ? { accent: look.ink, onAccent: look.inkFg } : null),
    [look.on, look.ink, look.inkFg, zone],
  );
  return <ThemeOverride colors={colors}>{children}</ThemeOverride>;
}

/** Wraps a screen component in its section's scope. */
export function withSection<P extends object>(section: string, Screen: ComponentType<P>) {
  function SectionScreen(props: P) {
    return (
      <SectionScope section={section}>
        <Screen {...props} />
      </SectionScope>
    );
  }
  SectionScreen.displayName = `Section(${section})`;
  return SectionScreen;
}
