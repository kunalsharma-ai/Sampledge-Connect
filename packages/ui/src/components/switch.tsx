import * as React from 'react';
import { cn } from '../cn.js';

/**
 * The one on/off switch for the whole app. The thumb sits inside a flex track (no absolute
 * positioning), so it can never slide out of the track, and it moves the right way in
 * right-to-left languages.
 */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
  size = 'md',
  className,
  ...rest
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Accessible name, read out by screen readers. */
  label: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'aria-checked'>) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cn(
        'inline-flex shrink-0 select-none items-center rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-5 w-9' : 'h-6 w-11',
        checked ? 'bg-accent' : 'bg-border-strong',
        className,
      )}
      {...rest}
    >
      <span
        aria-hidden
        className={cn(
          'block rounded-full bg-white shadow transition-transform motion-reduce:transition-none',
          size === 'sm' ? 'size-4' : 'size-5',
          checked
            ? size === 'sm'
              ? 'translate-x-4 rtl:-translate-x-4'
              : 'translate-x-5 rtl:-translate-x-5'
            : 'translate-x-0',
        )}
      />
    </button>
  );
}
