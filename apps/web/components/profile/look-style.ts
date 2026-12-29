import type * as React from 'react';
import {
  DEFAULT_MODE_LOOKS,
  modeColors,
  type ModeLook,
  type ProfileMode,
} from '@sampledge/contracts';
import { ensureContrast, type Theme } from '@sampledge/design-tokens';

/**
 * How a profile's own look (palette, accent, cards, shape, pattern) is drawn: CSS variables and
 * data attributes on the profile, styled in globals.css (.sc-look). docs/identity.md.
 */
export function lookStyle(look: ModeLook | undefined, mode: ProfileMode, theme?: Theme) {
  const l = look ?? DEFAULT_MODE_LOOKS[mode];
  const { colors, accent: picked, ink } = modeColors(l);
  // Links in the look's accent stay readable on the theme or panel around them.
  const accent = theme
    ? ensureContrast(picked, theme.colors.surface, 4.5, theme.colors.text)
    : picked;
  const [a, b, c] = colors;
  return {
    look: l,
    gradient: `linear-gradient(135deg, ${a}, ${b} 55%, ${c})`,
    bar: `linear-gradient(90deg, ${a}, ${b}, ${c})`,
    wash: `radial-gradient(60% 60% at 25% 10%, ${b} 0%, transparent 70%), radial-gradient(45% 45% at 85% 0%, ${c} 0%, transparent 70%)`,
    ink,
    accent,
    /** Spread on the element that holds the content. */
    attrs: {
      'data-look-cards': l.cards,
      'data-look-shape': l.shape,
      'data-look-pattern': l.pattern,
      style: {
        '--sc-color-accent': accent,
        '--sc-color-accent-hover': accent,
        '--sc-color-accent-soft': `color-mix(in srgb, ${accent} 16%, transparent)`,
        '--sc-look-a': a,
        '--sc-look-b': b,
        '--sc-look-c': c,
      } as React.CSSProperties,
    },
  };
}
