'use client';
import * as React from 'react';
import { Check } from 'lucide-react';
import { LOOK_PALETTE_IDS, type LookPaletteId } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { paletteCss } from '@/lib/look/render';

export const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';

export function Chip({
  on,
  children,
  ...rest
}: { on: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={on}
      {...rest}
      className={cn(
        'flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-label transition-colors',
        focus,
        on
          ? 'border-accent bg-accent-soft font-semibold text-accent'
          : 'border-border text-text-muted hover:text-text',
      )}
    >
      {children}
    </button>
  );
}

/** A row that scrolls sideways inside itself, never the page. */
export const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div
    role="group"
    aria-label={label}
    className="flex shrink-0 gap-2 overflow-x-auto px-4 pb-2.5 pt-0.5 [scrollbar-width:thin] md:px-5"
  >
    {children}
  </div>
);

export const Label = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-1.5 text-label font-semibold text-text">{children}</p>
);

export function Swatches({
  value,
  onChange,
}: {
  value: LookPaletteId | null;
  onChange: (p: LookPaletteId) => void;
}) {
  return (
    <div className="grid grid-cols-5 gap-2" role="group" aria-label="Colour">
      {LOOK_PALETTE_IDS.map((id) => (
        <button
          key={id}
          type="button"
          aria-label={id}
          title={id}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            'grid h-9 place-items-center rounded-xl text-white ring-offset-2 ring-offset-surface',
            focus,
            value === id && 'ring-2 ring-accent',
          )}
          style={{ background: paletteCss(id) }}
        >
          {value === id ? <Check className="size-4 drop-shadow" aria-hidden /> : null}
        </button>
      ))}
    </div>
  );
}
