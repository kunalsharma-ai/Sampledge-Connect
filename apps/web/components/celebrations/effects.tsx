'use client';
import * as React from 'react';
import { cn } from '@sampledge/ui';

const reduced = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Confetti on a canvas: one burst, then a gentle drizzle while `running`. Light on the CPU
 * (one canvas, at most ~160 pieces, paused when the tab is hidden) and off for reduced motion.
 */
export function Confetti({
  colors,
  running = true,
  burst = 120,
  className,
}: {
  colors: readonly string[];
  running?: boolean;
  burst?: number;
  className?: string;
}) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas || reduced()) return;
    const ctx = canvas.getContext('2d')!;
    let w = 0;
    let h = 0;
    const fit = () => {
      const r = canvas.getBoundingClientRect();
      w = r.width;
      h = r.height;
      canvas.width = w * devicePixelRatio;
      canvas.height = h * devicePixelRatio;
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    type P = {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      vr: number;
      s: number;
      c: string;
      shape: number;
    };
    const make = (fromTop: boolean): P => ({
      x: fromTop ? Math.random() * w : w / 2 + (Math.random() - 0.5) * w * 0.3,
      y: fromTop ? -10 : h * 0.35,
      vx: fromTop ? (Math.random() - 0.5) * 0.6 : (Math.random() - 0.5) * 9,
      vy: fromTop ? 1 + Math.random() * 1.5 : -6 - Math.random() * 6,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.2,
      s: 5 + Math.random() * 6,
      c: colors[Math.floor(Math.random() * colors.length)]!,
      shape: Math.floor(Math.random() * 3),
    });
    let parts: P[] = Array.from({ length: burst }, () => make(false));
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(2, (t - last) / 16.7);
      last = t;
      ctx.clearRect(0, 0, w, h);
      if (running && parts.length < 160 && Math.random() < 0.35) parts.push(make(true));
      parts = parts.filter((p) => p.y < h + 20);
      for (const p of parts) {
        p.vy += 0.12 * dt;
        p.vx *= 0.99;
        p.vy = Math.min(p.vy, 3.2);
        p.x += p.vx * dt + Math.sin(p.y / 30) * 0.4;
        p.y += p.vy * dt;
        p.r += p.vr * dt;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        if (p.shape === 0) ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        else if (p.shape === 1) {
          ctx.beginPath();
          ctx.arc(0, 0, p.s / 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(0, -p.s / 2);
          ctx.lineTo(p.s / 2, p.s / 2);
          ctx.lineTo(-p.s / 2, p.s / 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (document.visibilityState === 'visible' && (running || parts.length))
        raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const vis = () => {
      cancelAnimationFrame(raf);
      if (document.visibilityState === 'visible') {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', vis);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener('visibilitychange', vis);
    };
  }, [colors, running, burst]);
  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn('pointer-events-none absolute inset-0 h-full w-full', className)}
    />
  );
}

/** Balloons drifting up behind the content. */
export function Balloons({ colors, count = 7 }: { colors: readonly string[]; count?: number }) {
  const items = React.useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: `${(i * 97) % 100}%`,
        size: 34 + ((i * 13) % 22),
        dur: `${12 + ((i * 7) % 9)}s`,
        delay: `${-((i * 3.1) % 12)}s`,
        color: colors[i % colors.length]!,
      })),
    [colors, count],
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {items.map((b, i) => (
        <span
          key={i}
          className="sc-balloon absolute bottom-[-120px]"
          style={{ left: b.left, ['--dur' as string]: b.dur, ['--delay' as string]: b.delay }}
        >
          <svg width={b.size} height={b.size * 2} viewBox="0 0 40 80">
            <ellipse cx="20" cy="22" rx="17" ry="21" fill={b.color} opacity=".92" />
            <ellipse
              cx="14"
              cy="14"
              rx="4"
              ry="7"
              fill="#fff"
              opacity=".45"
              transform="rotate(-25 14 14)"
            />
            <path d="M17 43l3-4 3 4z" fill={b.color} />
            <path
              d="M20 44q-4 10 2 18t-1 16"
              stroke="#ffffff"
              strokeOpacity=".6"
              strokeWidth="1"
              fill="none"
            />
          </svg>
        </span>
      ))}
    </div>
  );
}

/** Twinkling sparkles scattered over an area. */
export function Sparkles({ color = '#ffffff', count = 18 }: { color?: string; count?: number }) {
  const items = React.useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        left: `${(i * 53) % 100}%`,
        top: `${(i * 37) % 100}%`,
        size: 6 + ((i * 7) % 10),
        delay: `${(i * 0.37) % 2.4}s`,
      })),
    [count],
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {items.map((s, i) => (
        <svg
          key={i}
          className="sc-twinkle absolute"
          style={{ left: s.left, top: s.top, animationDelay: s.delay }}
          width={s.size}
          height={s.size}
          viewBox="0 0 10 10"
        >
          <path d="M5 0Q5.6 4.4 10 5Q5.6 5.6 5 10Q4.4 5.6 0 5Q4.4 4.4 5 0Z" fill={color} />
        </svg>
      ))}
    </div>
  );
}

/** A profile photo in the birthday frame: a turning gradient ring and a little crown. */
export function BirthdayFrame({
  colors,
  size,
  children,
  crown = true,
}: {
  colors: readonly string[];
  size: number;
  children: React.ReactNode;
  crown?: boolean;
}) {
  const ring = Math.max(3, Math.round(size / 22));
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span
        aria-hidden
        className="sc-spin-slow absolute inset-0 rounded-full"
        style={{ background: `conic-gradient(${[...colors, colors[0]].join(',')})` }}
      />
      <span className="absolute overflow-hidden rounded-full bg-bg" style={{ inset: ring }}>
        <span className="flex h-full w-full items-center justify-center">{children}</span>
      </span>
      {crown ? (
        <span
          aria-hidden
          className="sc-float absolute -top-[18%] left-1/2 -ml-[14%] select-none"
          style={{ fontSize: size * 0.28 }}
        >
          👑
        </span>
      ) : null}
    </span>
  );
}

/** A small "🎂 Birthday" pill for profiles and lists. */
export function BirthdayBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-pink-500 via-fuchsia-500 to-amber-400 px-2 py-0.5 text-meta font-semibold text-white shadow-sm',
        className,
      )}
    >
      🎂 Birthday today
    </span>
  );
}
