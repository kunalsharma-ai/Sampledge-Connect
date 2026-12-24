'use client';
import * as React from 'react';
import { cn } from '@sampledge/ui';
import { prefersReducedMotion } from '@/lib/motion-pref';

export { canRestore, restoreText } from '@sampledge/contracts';

/**
 * lit: kept today. risk: still to do today (it burns low). frozen: a freeze is covering a
 * missed day. out: no streak. ending and rising play once: a streak that ended goes out in
 * smoke, a restored one lights up again.
 */
export type FlameMood = 'lit' | 'risk' | 'frozen' | 'out' | 'ending' | 'rising';

/** Counts up (or down) to a number once. Reduced motion shows the number straight away. */
export function CountUp({ from = 0, to, ms = 900 }: { from?: number; to: number; ms?: number }) {
  const [n, setN] = React.useState(to);
  React.useEffect(() => {
    if (from === to || prefersReducedMotion()) return setN(to);
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      setN(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [from, to, ms]);
  return <>{n.toLocaleString()}</>;
}

/** An animated flame with a number in it (CSS only: transform and opacity). */
export function FlameBadge({
  days,
  size = 96,
  mood = days > 0 ? 'lit' : 'out',
  children,
}: {
  days: number;
  size?: number;
  mood?: FlameMood;
  /** Shown instead of the plain number (a counting one). */
  children?: React.ReactNode;
}) {
  const id = React.useId();
  const ice = mood === 'frozen';
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${days} day streak`}
      data-mood={mood}
    >
      {mood === 'ending' ? (
        <span className="absolute inset-x-0 top-0 h-1/2" aria-hidden>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="sc-smoke absolute left-1/2 top-1/2 rounded-full bg-white/40"
              style={{
                width: size * 0.22,
                height: size * 0.22,
                animationDelay: `${0.9 + i * 0.35}s`,
                marginLeft: size * (-0.11 + (i - 1) * 0.12),
              }}
            />
          ))}
        </span>
      ) : null}
      <svg
        viewBox="0 0 64 64"
        className={cn(
          'absolute inset-0 size-full',
          mood === 'lit' && 'sc-flame drop-shadow-lg',
          mood === 'risk' && 'sc-flame-risk',
          mood === 'out' && 'opacity-60 grayscale',
          mood === 'ending' && 'sc-flame-ending',
          mood === 'rising' && 'sc-flame-rising drop-shadow-lg',
        )}
        aria-hidden
      >
        <defs>
          <linearGradient id={`${id}o`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor={ice ? '#2563eb' : '#f43f5e'} />
            <stop offset="0.55" stopColor={ice ? '#0ea5e9' : '#f97316'} />
            <stop offset="1" stopColor={ice ? '#bae6fd' : '#fbbf24'} />
          </linearGradient>
          <linearGradient id={`${id}i`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor={ice ? '#38bdf8' : '#fb923c'} />
            <stop offset="1" stopColor={ice ? '#f0f9ff' : '#fef08a'} />
          </linearGradient>
        </defs>
        <path
          d="M32 3c3 9 15 15 15 31a15 15 0 1 1-30 0c0-7 3-11 6-14 0 5 2 8 5 9-1-10 1-19 4-26z"
          fill={`url(#${id}o)`}
        />
        <path
          className={mood === 'lit' || mood === 'rising' ? 'sc-flame-core' : undefined}
          d="M32 26c2 6 9 9 9 17a9 9 0 1 1-18 0c0-4 2-7 4-8 0 3 1 5 3 6 0-6 1-11 2-15z"
          fill={`url(#${id}i)`}
        />
      </svg>
      <span
        className="relative mt-[28%] font-black tabular-nums text-white drop-shadow"
        style={{ fontSize: size * (days > 99 ? 0.22 : 0.28) }}
      >
        {children ?? days}
      </span>
    </span>
  );
}

/** Time left until a moment, once a minute: "5 h 12 min". Null when it is over. */
export function useTimeLeft(iso: string | null | undefined): string | null {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!iso) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [iso]);
  if (!iso) return null;
  const min = Math.ceil((Date.parse(iso) - now) / 60_000);
  if (min <= 0) return null;
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

export function fmtDay(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
