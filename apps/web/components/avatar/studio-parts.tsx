'use client';
import * as React from 'react';
import { cn } from '@sampledge/ui';

/** A small round choice, used all over the 3D studio. */
export function Pill({
  on,
  children,
  ...p
}: { on?: boolean; role?: 'tab' | 'radio' } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-selected={p.role === 'tab' ? on : undefined}
      aria-checked={p.role === 'radio' ? on : undefined}
      aria-pressed={p.role ? undefined : on}
      {...p}
      className={cn(
        'shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-small font-semibold transition-colors',
        on
          ? 'border-accent bg-accent text-accent-fg'
          : 'border-border bg-surface-raised text-text-muted hover:border-accent hover:text-text',
        p.className,
      )}
    >
      {children}
    </button>
  );
}
