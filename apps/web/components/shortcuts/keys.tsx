'use client';
import * as React from 'react';
import { comboLabel, type ShortcutActionId } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { isMac, useShortcutKey } from '@/lib/shortcuts';

/** A key combo drawn as keycaps: ⌘ ⇧ F on a Mac, Ctrl Shift F elsewhere. */
export function Keys({
  combo,
  className,
  size = 'md',
  mac: forceMac,
}: {
  combo: string | null;
  className?: string;
  size?: 'sm' | 'md';
  /** Draw the keys for a Mac (true) or Windows/Linux (false) instead of this computer's. */
  mac?: boolean;
}) {
  const [here, setHere] = React.useState(false);
  React.useEffect(() => setHere(isMac()), []);
  const mac = forceMac ?? here;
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

/**
 * A tooltip line with the key that does the same thing: "Search in this chat  Alt ⇧ F".
 * Shows only the label when the shortcut is off or has no key.
 */
export function ShortcutHint({ label, id }: { label: React.ReactNode; id: ShortcutActionId }) {
  const combo = useShortcutKey(id);
  return (
    <span className="inline-flex items-center gap-2">
      {label}
      {combo ? <Keys combo={combo} size="sm" /> : null}
    </span>
  );
}

/** The keys of an action at the end of a menu row (nothing when it is off or unset). */
export function ShortcutKeys({ id, className }: { id: ShortcutActionId; className?: string }) {
  const combo = useShortcutKey(id);
  return combo ? (
    <Keys combo={combo} size="sm" className={cn('ms-auto shrink-0', className)} />
  ) : null;
}
