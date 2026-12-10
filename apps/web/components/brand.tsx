'use client';
import * as React from 'react';
import { cn } from '@sampledge/ui';

/**
 * The SampConnect mark (marketing/sampconnect-logo.svg): a gradient tile with the "S" and the
 * amber dot. Every logo in the app comes from here, so swapping in the official assets is a
 * change to this file only.
 */
const S_PATH =
  'M20 22a10 10 0 0 1 10-10h14v8H30a2 2 0 0 0 0 4h4a10 10 0 0 1 0 20H20v-8h14a2 2 0 0 0 0-4h-4a10 10 0 0 1-10-10z';
const BLUE = '#3B82F6';
const VIOLET = '#7C3AED';
const AMBER = '#F59E0B';

export function LogoMark({ className }: { className?: string }) {
  const id = React.useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 64 64" className={cn('size-8', className)} aria-hidden>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={BLUE} />
          <stop offset="1" stopColor={VIOLET} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#g${id})`} />
      <path d={S_PATH} fill="#fff" />
      <circle cx="46" cy="46" r="6" fill={AMBER} />
    </svg>
  );
}

/**
 * Animated mark for loading states and the sign-in pages.
 * - `intro`: the S draws itself once, then the tile shimmers now and then.
 * - `loading`: a light runs around the S and the dot pulses, for as long as the work takes.
 * Lightweight (SVG + CSS transforms/opacity only) and still under prefers-reduced-motion.
 */
export function AnimatedLogo({
  className,
  mode = 'loading',
  label,
}: {
  className?: string;
  mode?: 'intro' | 'loading';
  /** Accessible name; omit when a visible label sits next to it. */
  label?: string;
}) {
  const id = React.useId().replace(/:/g, '');
  return (
    <svg
      viewBox="-8 -8 80 80"
      className={cn('sc-logo size-14 overflow-visible', `sc-logo--${mode}`, className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={BLUE} />
          <stop offset="1" stopColor={VIOLET} />
        </linearGradient>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`c${id}`}>
          <rect width="64" height="64" rx="16" />
        </clipPath>
      </defs>
      <circle className="sc-logo__halo" cx="32" cy="32" r="34" fill={`url(#g${id})`} />
      <g className="sc-logo__tile">
        <rect width="64" height="64" rx="16" fill={`url(#g${id})`} />
        <g clipPath={`url(#c${id})`}>
          <rect
            className="sc-logo__sheen"
            x="-40"
            y="-8"
            width="28"
            height="80"
            fill={`url(#s${id})`}
          />
        </g>
        <path className="sc-logo__s-fill" d={S_PATH} fill="#fff" />
        <path
          className="sc-logo__s-line"
          d={S_PATH}
          fill="none"
          stroke="#fff"
          strokeWidth="1.6"
          strokeLinejoin="round"
          pathLength={100}
        />
      </g>
      <circle
        className="sc-logo__ripple"
        cx="46"
        cy="46"
        r="6"
        fill="none"
        stroke={AMBER}
        strokeWidth="2"
      />
      <circle className="sc-logo__dot" cx="46" cy="46" r="6" fill={AMBER} />
    </svg>
  );
}

export function Wordmark({ className, animated }: { className?: string; animated?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      {animated ? <AnimatedLogo mode="intro" className="size-9" /> : <LogoMark />}
      <span className="font-display text-[17px] font-bold tracking-tight text-text">
        Samp<span className="sc-gradient-text font-semibold">Connect</span>
      </span>
    </span>
  );
}

/**
 * Full-screen loading state with the animated mark. Shown only while real work is pending
 * (no minimum time). An indeterminate bar, or a real one when `progress` (0..1) is known.
 */
export function BrandLoader({
  label,
  progress,
  className,
}: {
  label: string;
  progress?: number | null;
  className?: string;
}) {
  return (
    <div
      className={cn('flex h-dvh flex-col items-center justify-center gap-5', className)}
      role="status"
      aria-live="polite"
    >
      <AnimatedLogo className="size-20" />
      <div className="flex flex-col items-center gap-3">
        <p className="text-label font-normal text-text-muted">{label}</p>
        <ProgressLine progress={progress} />
      </div>
    </div>
  );
}

/** Small inline loader (panels, lists, uploads). */
export function InlineBrandLoader({ label, className }: { label: string; className?: string }) {
  return (
    <div
      className={cn('flex items-center justify-center gap-3 py-8', className)}
      role="status"
      aria-live="polite"
    >
      <AnimatedLogo className="size-9" />
      <span className="text-label font-normal text-text-muted">{label}</span>
    </div>
  );
}

export function ProgressLine({ progress }: { progress?: number | null }) {
  const known = typeof progress === 'number';
  return (
    <div
      className="relative h-1 w-40 overflow-hidden rounded-full bg-border"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={known ? Math.round(progress * 100) : undefined}
    >
      <div
        className={cn(
          'absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#3B82F6] via-[#7C3AED] to-[#F59E0B]',
          known ? 'transition-[width] duration-300' : 'sc-progress-indeterminate w-1/3',
        )}
        style={known ? { width: `${Math.max(2, Math.min(100, progress * 100))}%` } : undefined}
      />
    </div>
  );
}
