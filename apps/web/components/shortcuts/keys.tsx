'use client';
import * as React from 'react';
import { comboLabel } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { isMac } from '@/lib/shortcuts';

/** A key combo drawn as keycaps: ⌘ ⇧ F on a Mac, Ctrl Shift F elsewhere. */
export function Keys({
  combo,
  className,
  size = 'md',
}: {
  combo: string | null;
  className?: string;
  size?: 'sm' | 'md';
}) {
  const [mac, setMac] = React.useState(false);
  React.useEffect(() => setMac(isMac()), []);
  const parts = comboLabel(combo, mac);
  if (!parts.length) return null;
  return (
    <span
      className={cn('inline-flex items-center gap-1', className)}
      aria-label={parts.join(' + ')}
    >
      {parts.map((p, i) => (
        <kbd
          key={i}
          className={cn(
            'inline-flex min-w-[1.6rem] items-center justify-center rounded-md border border-border-strong bg-surface-raised font-mono font-semibold text-text shadow-[0_2px_0_var(--sc-color-border-strong)]',
            size === 'sm' ? 'h-5 px-1 text-[11px]' : 'h-7 px-1.5 text-meta',
          )}
        >
          {p}
        </kbd>
      ))}
    </span>
  );
}
