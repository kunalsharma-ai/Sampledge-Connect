'use client';
import * as React from 'react';
import { useReducedMotion } from 'motion/react';
import { cn } from '@sampledge/ui';
import { BRAND, LOGO_GEOMETRY, logoVariant, type LogoVariant } from '@sampledge/design-tokens';

/**
 * The official SampConnect logo: green speech bubble, white "S", gold dot (shapes and
 * colours from @sampledge/design-tokens BRAND / LOGO_GEOMETRY / LOGO_VARIANTS). Every logo
 * in the web app comes from this file.
 */
const G = LOGO_GEOMETRY;

function MarkShapes({ v, gid, sClass }: { v: LogoVariant; gid: string; sClass?: string }) {
  return (
    <>
      <path className="sc-logo__bubble" d={G.bubble} fill={`url(#b${gid})`} />
      <path
        className={sClass}
        d={G.s}
        fill="none"
        stroke={v.s}
        strokeWidth={G.sWidth}
        strokeLinecap="round"
        pathLength={100}
      />
    </>
  );
}

function Gradients({ v, gid }: { v: LogoVariant; gid: string }) {
  return (
    <>
      <linearGradient id={`t${gid}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={v.tile[0]} />
        <stop offset="1" stopColor={v.tile[1]} />
      </linearGradient>
      <linearGradient id={`b${gid}`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={v.bubble[0]} />
        <stop offset="1" stopColor={v.bubble[1]} />
      </linearGradient>
    </>
  );
}

/** Static logo. `tile` draws the rounded app-icon tile behind the bubble. */
export function LogoMark({
  className,
  variant = 'classic',
  tile = true,
}: {
  className?: string;
  variant?: string;
  tile?: boolean;
}) {
  const gid = React.useId().replace(/:/g, '');
  const v = logoVariant(variant);
  return (
    <svg viewBox={G.viewBox} className={cn('size-8', className)} aria-hidden>
      <defs>
        <Gradients v={v} gid={gid} />
      </defs>
      {tile ? (
        <rect
          width="120"
          height="120"
          rx="34"
          fill={`url(#t${gid})`}
          stroke="rgba(6,40,29,0.12)"
          strokeWidth="1.5"
        />
      ) : null}
      <g transform={tile ? 'translate(15 15) scale(0.75)' : undefined}>
        <MarkShapes v={v} gid={gid} />
        <circle
          cx={G.dot.cx}
          cy={G.dot.cy}
          r={G.dot.r}
          fill={v.dot}
          stroke={v.dotRing}
          strokeWidth={G.dot.ring}
        />
      </g>
    </svg>
  );
}

/**
 * Animated logo for loading states, sign-in and the welcome greeting.
 * - `intro`: the tile pops in, the bubble grows from its tail, the S writes itself and the
 *   gold dot drops in with a bounce; then a soft shine passes now and then.
 * - `loading`: a light runs along the S, the bubble breathes and the dot sends out ripples,
 *   for as long as the work takes (no minimum time).
 * - `celebrate`: intro, then the bubble keeps a gentle bounce (welcome greeting).
 * SVG + CSS transforms/opacity only; everything holds still under prefers-reduced-motion.
 */
export function AnimatedLogo({
  className,
  mode = 'loading',
  label,
  variant = 'classic',
}: {
  className?: string;
  mode?: 'intro' | 'loading' | 'celebrate';
  /** Accessible name; omit when a visible label sits next to it. */
  label?: string;
  variant?: string;
}) {
  const gid = React.useId().replace(/:/g, '');
  const v = logoVariant(variant);
  return (
    <svg
      viewBox="-14 -14 148 148"
      className={cn('sc-logo size-14 overflow-visible', `sc-logo--${mode}`, className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <Gradients v={v} gid={gid} />
        <linearGradient id={`s${gid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`h${gid}`}>
          <stop offset="0" stopColor={BRAND.greenBright} stopOpacity="0.9" />
          <stop offset="0.6" stopColor={BRAND.mint} stopOpacity="0.35" />
          <stop offset="1" stopColor={BRAND.gold} stopOpacity="0" />
        </radialGradient>
        <clipPath id={`c${gid}`}>
          <rect width="120" height="120" rx="34" />
        </clipPath>
      </defs>
      <circle className="sc-logo__halo" cx="60" cy="60" r="70" fill={`url(#h${gid})`} />
      <g className="sc-logo__tile">
        <rect
          width="120"
          height="120"
          rx="34"
          fill={`url(#t${gid})`}
          stroke="rgba(6,40,29,0.12)"
          strokeWidth="1.5"
        />
        <g clipPath={`url(#c${gid})`}>
          <rect
            className="sc-logo__sheen"
            x="-70"
            y="-10"
            width="46"
            height="140"
            fill={`url(#s${gid})`}
          />
        </g>
        <g transform="translate(15 15) scale(0.75)">
          <g className="sc-logo__bubble-wrap">
            <MarkShapes v={v} gid={gid} sClass="sc-logo__s" />
          </g>
          <circle
            className="sc-logo__ripple"
            cx={G.dot.cx}
            cy={G.dot.cy}
            r={G.dot.r}
            fill="none"
            stroke={v.dot}
            strokeWidth="3"
          />
          <circle
            className="sc-logo__dot"
            cx={G.dot.cx}
            cy={G.dot.cy}
            r={G.dot.r}
            fill={v.dot}
            stroke={v.dotRing}
            strokeWidth={G.dot.ring}
          />
        </g>
      </g>
    </svg>
  );
}

export function Wordmark({ className, animated }: { className?: string; animated?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      {animated ? <AnimatedLogo mode="intro" className="size-9" /> : <LogoMark />}
      <span className="font-display text-[17px] font-bold tracking-tight text-text">
        Samp<span className="sc-brand-text font-semibold">Connect</span>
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
          'absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#0F6B4F] via-[#12825C] to-[#F5B83D]',
          known ? 'transition-[width] duration-300' : 'sc-progress-indeterminate w-1/3',
        )}
        style={known ? { width: `${Math.max(2, Math.min(100, progress * 100))}%` } : undefined}
      />
    </div>
  );
}

const CONFETTI_COLORS = [
  '#12825C',
  '#F5B83D',
  '#8FE0B6',
  '#0EA5A0',
  '#F97316',
  '#EC4899',
  '#6366F1',
];

/**
 * A short burst of brand-coloured confetti (welcome greeting, celebrations). Runs once,
 * about a second; renders nothing under reduced motion.
 */
export function Confetti({ count = 26, className }: { count?: number; className?: string }) {
  const reduce = useReducedMotion();
  const [bits] = React.useState(() =>
    Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 90 + Math.random() * 120;
      return {
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist * 0.7 - 40,
        r: Math.random() * 360,
        c: CONFETTI_COLORS[i % CONFETTI_COLORS.length]!,
        round: i % 3 === 0,
        d: Math.random() * 0.15,
      };
    }),
  );
  if (reduce) return null;
  return (
    <div className={cn('pointer-events-none absolute left-1/2 top-24 z-20', className)} aria-hidden>
      {bits.map((b, i) => (
        <span
          key={i}
          className={cn(
            'sc-confetti absolute block',
            b.round ? 'size-3 rounded-full' : 'h-3.5 w-2 rounded-[3px]',
          )}
          style={
            {
              background: b.c,
              '--x': `${b.x}px`,
              '--y': `${b.y}px`,
              '--r': `${b.r}deg`,
              animationDelay: `${0.35 + b.d}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
