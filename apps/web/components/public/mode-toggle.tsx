'use client';
import { useT } from '@sampledge/i18n/react';
import * as React from 'react';
import { Moon, Sun } from 'lucide-react';
import { APPEARANCE_UNSYNCED_KEY } from '@sampledge/contracts';
import { paletteOf } from '@sampledge/design-tokens';
import { cn, useTheme, type AppearanceChoice } from '@sampledge/ui';

/**
 * One-tap light/dark switch for the public pages (landing, pricing, sign-in). Keeps the chosen
 * colour palette and marks the look as "not yet saved", so it is sent to the account at sign-in
 * like the Theme picker's choices.
 */
export function ModeToggle({ className }: { className?: string }) {
  const t = useT();
  const { appearance, setAppearance, theme } = useTheme();
  const dark = theme.mode === 'dark';
  const flip = () => {
    setAppearance({
      ...appearance,
      // The colours on the page, also when they are not a choice yet (signed-out-look.ts).
      palette: paletteOf(theme.id)?.palette ?? appearance.palette,
      schedule: null,
      mode: dark ? 'light' : 'dark',
    } as AppearanceChoice);
    try {
      localStorage.setItem(APPEARANCE_UNSYNCED_KEY, '1');
    } catch {
      /* private mode: applies for this visit only */
    }
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label={t('Dark mode')}
      data-testid="mode-toggle"
      onClick={flip}
      className={cn(
        'sc-mode-toggle relative inline-flex h-9 w-[68px] shrink-0 items-center rounded-full border border-border bg-surface/80 p-1 backdrop-blur transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <Sun className="absolute start-2 size-4 text-[#F5B83D]" aria-hidden />
      <Moon className="absolute end-2 size-4 text-accent" aria-hidden />
      <span
        aria-hidden
        className={cn(
          'relative z-10 flex size-7 items-center justify-center rounded-full shadow-md transition-transform duration-500 [transition-timing-function:cubic-bezier(.34,1.56,.64,1)]',
          dark
            ? 'translate-x-[30px] bg-[linear-gradient(145deg,#1E293B,#0B1220)] rtl:-translate-x-[30px]'
            : 'translate-x-0 bg-[linear-gradient(145deg,#FFF7DB,#F5B83D)]',
        )}
      >
        {dark ? (
          <Moon className="size-3.5 text-[#C7D2FE]" />
        ) : (
          <Sun className="size-3.5 text-[#92600E]" />
        )}
      </span>
    </button>
  );
}
