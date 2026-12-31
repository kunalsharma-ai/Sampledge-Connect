'use client';
import * as React from 'react';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { cn } from '../cn.js';
import { Button } from './button.js';
import { AnimatedLogo, LogoMark } from './logo.js';

/**
 * The one way SampConnect shows that it is working (docs/loading.md): the official logo.
 * - `LogoSpinner`: beside words, in buttons and on pictures.
 * - `LogoLoader`: a page, a section, a window or a card that has nothing to show yet.
 * - `Loadable`: loading, failed with "Try again", and the content, in one.
 * Lists and cards whose shape is known show `Skeleton` instead.
 *
 * Quick work shows nothing: they come up after 180 ms, by CSS, so no timer and no flash. Motion
 * is transform and opacity only, and stops with "reduce motion". An organization with its own
 * brand gets a plain sign instead of our logo.
 */
export function LogoSpinner({
  className,
  label,
  now,
}: {
  className?: string;
  /** Said to screen readers; leave it out when words stand beside it. */
  label?: string;
  /** At once, for the answer to a press. */
  now?: boolean;
}) {
  return (
    <span
      role={label ? 'status' : undefined}
      aria-hidden={label ? undefined : true}
      data-logo-loader=""
      className={cn(
        'relative inline-flex size-4 shrink-0 items-center justify-center',
        !now && 'sc-wait-in',
        className,
      )}
    >
      {label ? <span className="sr-only">{label}</span> : null}
      <LogoMark className="sc-sign sc-wait !size-full" />
      <LoaderCircle
        aria-hidden
        className="sc-unsign !size-full animate-spin motion-reduce:animate-none"
      />
    </span>
  );
}

const SIZES = {
  sm: { box: 'gap-2.5 py-4', logo: 'size-8', words: 'text-meta' },
  md: { box: 'gap-3 py-10', logo: 'size-12', words: 'text-label font-normal' },
  lg: { box: 'gap-4 py-12', logo: 'size-16', words: 'text-label font-normal' },
} as const;

export function LogoLoader({
  label = 'Loading…',
  silent,
  size = 'md',
  row,
  now,
  slowAfter = 10_000,
  className,
  children,
}: {
  /** What is being loaded, in words. */
  label?: string;
  /** The words are only for screen readers. */
  silent?: boolean;
  size?: keyof typeof SIZES;
  /** Logo and words side by side. */
  row?: boolean;
  /** Without the short wait, where the page would be empty otherwise. */
  now?: boolean;
  /** After this long it says that the connection may be slow; 0 never. */
  slowAfter?: number;
  className?: string;
  children?: React.ReactNode;
}) {
  const s = SIZES[size];
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => {
    if (!slowAfter) return;
    const t = setTimeout(() => setSlow(true), slowAfter);
    return () => clearTimeout(t);
  }, [slowAfter]);
  return (
    <div
      role="status"
      aria-live="polite"
      data-logo-loader=""
      className={cn(
        'flex items-center justify-center text-center text-text-muted',
        row ? 'flex-row' : 'flex-col',
        s.box,
        !now && 'sc-wait-in',
        className,
      )}
    >
      <AnimatedLogo className={cn('sc-sign', s.logo)} />
      <LoaderCircle
        aria-hidden
        className="sc-unsign size-6 animate-spin motion-reduce:animate-none"
      />
      <span className={cn(silent ? 'sr-only' : s.words)}>{label}</span>
      {children}
      {slow ? (
        <span className="sc-arrive text-meta text-text-subtle">
          Still working. Your connection may be slow.
        </span>
      ) : null}
    </div>
  );
}

/**
 * Something that has to be fetched first. What is there already stays on the screen while newer
 * data comes, and also when that fails.
 */
export function Loadable({
  ready,
  error,
  onRetry,
  label,
  skeleton,
  size,
  className,
  children,
}: {
  ready: boolean;
  /** Why it failed, in words for the person. */
  error?: string | null;
  onRetry?: () => void;
  label?: string;
  /** The shape of what comes, for lists and cards. */
  skeleton?: React.ReactNode;
  size?: keyof typeof SIZES;
  className?: string;
  children: React.ReactNode;
}) {
  if (ready) return <>{children}</>;
  if (error)
    return (
      <div
        role="alert"
        className={cn(
          'sc-arrive flex flex-col items-center gap-3 px-6 py-10 text-center text-label font-normal text-text-muted',
          className,
        )}
      >
        <CircleAlert className="size-6 text-danger" aria-hidden />
        <span className="max-w-sm">{error}</span>
        {onRetry ? (
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </div>
    );
  if (skeleton)
    return (
      <div role="status" className={className}>
        <span className="sr-only">{label ?? 'Loading…'}</span>
        {skeleton}
      </div>
    );
  return <LogoLoader label={label} size={size} className={className} />;
}
