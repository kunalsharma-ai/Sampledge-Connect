import {
  SECTION_IDENTITIES,
  sectionColors,
  sectionKeyFor,
  type SectionColors,
  type SectionKey,
  type SectionSpace,
} from '@sampledge/design-tokens';
import { useMemo } from 'react';
import { isNetworkTenant } from '../auth/session';
import { useApp } from '../state/AppProvider';
import { useTheme } from '../theme/ThemeProvider';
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
  const { theme, appearance } = useTheme();
  const ctxSpace = useSectionSpace();
  const sp = space ?? ctxSpace;
  const on = appearance.sectionColors !== false;
  const key = sectionKeyFor(id);
  const c = theme.colors;
  return useMemo(() => {
    const s = sectionColors(key, sp, {
      dark: theme.dark,
      surface: c.surface,
      surfaceRaised: c.surfaceRaised,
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
  ]);
}

export function sectionMotionOf(id: string) {
  return SECTION_IDENTITIES[sectionKeyFor(id)].motion;
}
