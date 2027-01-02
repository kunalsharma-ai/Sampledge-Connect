'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { Check } from 'lucide-react';
import { APPEARANCE_UNSYNCED_KEY } from '@sampledge/contracts';
import {
  PALETTES,
  PALETTE_IDS,
  THEMES,
  paletteOf,
  paletteTheme,
  type PaletteId,
} from '@sampledge/design-tokens';
import { cn, useTheme, type AppearanceChoice } from '@sampledge/ui';

/**
 * Every colour palette as a row of glossy swatches. A tap restyles the page at once (current
 * light/dark kept) and is saved to the account at sign-in, like the Theme picker.
 */
export function PaletteStrip({
  className,
  size = 'md',
}: {
  className?: string;
  size?: 'sm' | 'md';
}) {
  const t = useT();
  const { appearance, setAppearance, theme } = useTheme();
  const mode = theme.mode === 'dark' ? 'dark' : 'light';
  const pick = (palette: PaletteId) => {
    setAppearance({
      ...appearance,
      schedule: null,
      palette,
      presetId: null,
      custom: null,
    } as AppearanceChoice);
    try {
      localStorage.setItem(APPEARANCE_UNSYNCED_KEY, '1');
    } catch {
      /* private mode */
    }
  };
  return (
    <div
      role="radiogroup"
      aria-label={t('Colour palettes')}
      className={cn('flex flex-wrap gap-2.5', className)}
      data-testid="palette-strip"
    >
      {PALETTE_IDS.map((id) => {
        const c = THEMES[paletteTheme(id, mode)].colors;
        const on = (paletteOf(theme.id)?.palette ?? appearance.palette) === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={t(PALETTES[id].name)}
            title={t(PALETTES[id].name)}
            onClick={() => pick(id)}
            className={cn(
              'sc-swatch relative rounded-full transition-transform duration-300 hover:-translate-y-1 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
              size === 'sm' ? 'size-7' : 'size-10',
              on && 'scale-110 ring-2 ring-text ring-offset-2 ring-offset-bg',
            )}
            style={{
              background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,.75), transparent 38%), conic-gradient(from 210deg, ${c.accent}, ${c.accent2}, ${c.bg}, ${c.accent})`,
            }}
          >
            {on ? (
              <Check
                className="absolute inset-0 m-auto size-4 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,.6)]"
                aria-hidden
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
