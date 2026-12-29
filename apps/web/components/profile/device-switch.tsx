'use client';
import * as React from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { cn } from '@sampledge/ui';

/** Phone or computer width for a preview. */
export function DeviceSwitch({
  wide,
  onChange,
}: {
  wide: boolean;
  onChange: (w: boolean) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Screen" className="flex rounded-full bg-surface-sunken p-1">
      {(
        [
          [false, 'Phone', Smartphone],
          [true, 'Computer', Monitor],
        ] as const
      ).map(([w, label, Icon]) => (
        <button
          key={label}
          type="button"
          role="radio"
          aria-checked={wide === w}
          onClick={() => onChange(w)}
          className={cn(
            'flex h-9 items-center gap-1.5 rounded-full px-3 text-[12.5px] transition-colors',
            wide === w ? 'bg-surface font-medium text-text shadow-sm' : 'text-text-muted',
          )}
        >
          <Icon className="size-3.5" aria-hidden /> {label}
        </button>
      ))}
    </div>
  );
}
