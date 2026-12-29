'use client';
import * as React from 'react';
import { useReducedMotion } from 'motion/react';
import { AnimatedLogo, cn, LogoMark, logoPagePaint, useLogoLook } from '@sampledge/ui';

export { AnimatedLogo, LogoMark };

/**
 * The logo with the name: "Samp" stays quiet, "Connect" is bold and green. `animated`: the
 * people link arms, the letters of Connect jump in one by one, and a gold light runs along them
 * now and then. Sized by the font size (22px unless set).
 */
export function Wordmark({ className, animated }: { className?: string; animated?: boolean }) {
  const look = useLogoLook();
  return (
    <span
      dir="ltr"
      // The name takes the colour of the logo's first person; the official green is in globals.css.
      style={
        look.id === 'classic'
          ? undefined
          : ({ '--sc-l': logoPagePaint(look, 'left', 1) } as React.CSSProperties)
      }
      className={cn(
        'sc-wordmark inline-flex items-center whitespace-nowrap font-display text-[22px] leading-tight text-text',
        animated && 'sc-wordmark--in',
        className,
      )}
    >
      <span className="sr-only">SampConnect</span>
      <span aria-hidden className="inline-flex items-center">
        {animated ? (
          <AnimatedLogo mode="intro" tile={false} className="sc-wordmark__mark" />
        ) : (
          <LogoMark tile={false} className="sc-wordmark__mark" />
        )}
        <span className="sc-wordmark__samp">Samp</span>
        {[...'Connect'].map((l, i) => (
          <span key={i} className="sc-wordmark__l" style={{ '--i': i } as React.CSSProperties}>
            {l}
          </span>
        ))}
      </span>
    </span>
  );
}

/**
 * The name at the foot of a menu or panel, so SampConnect signs every part of the app.
 * Hidden for an organization that uses its own brand (`data-own-brand`, lib/org-branding.tsx).
 */
export function BrandFoot({ className }: { className?: string }) {
  return (
    <div className={cn('sc-sign flex shrink-0 items-center justify-center py-2.5', className)}>
      <Wordmark animated className="text-[14px]" />
    </div>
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
