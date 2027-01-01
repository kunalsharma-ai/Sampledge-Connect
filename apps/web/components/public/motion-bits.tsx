'use client';
import * as React from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import { cn } from '@sampledge/ui';

/** Fades and lifts its children in the first time they scroll into view. */
export function Reveal({
  children,
  delay = 0,
  className,
  y = 28,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
  y?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y, filter: 'blur(6px)' }}
      whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      viewport={{ once: true, margin: '0px 0px -80px 0px' }}
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/**
 * A step counter 0..n-1 that advances every `ms` while `ref` is on screen and loops.
 * It starts at 0 as on the server; with reduced motion it then rests on the last step, so every
 * part of the scene is shown.
 */
export function useLoopStep(n: number, ms: number, hold = 2) {
  const ref = React.useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: '-40px' });
  const reduce = useReducedMotion();
  const [step, setStep] = React.useState(0);
  React.useEffect(() => {
    if (reduce) {
      setStep(n - 1);
      return;
    }
    if (!inView) return;
    const id = window.setInterval(() => setStep((s) => (s + 1) % (n + hold)), ms);
    return () => window.clearInterval(id);
  }, [inView, reduce, n, ms, hold]);
  return { ref, step: Math.min(step, n - 1) };
}

/** Card whose soft spotlight follows the pointer and that tilts a little in 3D. */
export function SpotCard({
  children,
  className,
  tilt = true,
}: {
  children: React.ReactNode;
  className?: string;
  tilt?: boolean;
}) {
  const reduce = useReducedMotion();
  const ref = React.useRef<HTMLDivElement>(null);
  const onMove = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--x', `${x * 100}%`);
    el.style.setProperty('--y', `${y * 100}%`);
    if (tilt && !reduce && e.pointerType === 'mouse')
      el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 6}deg) rotateY(${(x - 0.5) * 8}deg)`;
  };
  const onLeave = () => {
    if (ref.current) ref.current.style.transform = '';
  };
  return (
    <div
      ref={ref}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      className={cn(
        'group relative overflow-hidden rounded-3xl border border-border bg-surface/70 backdrop-blur-xl transition-[transform,border-color,box-shadow] duration-300 ease-out hover:border-accent/50 hover:shadow-[0_30px_60px_-30px_rgba(0,0,0,.55)]',
        className,
      )}
    >
      <div
        aria-hidden
        className="sc-l-spot pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
      />
      <div className="relative h-full">{children}</div>
    </div>
  );
}

/** Round gradient avatar with initials (illustrations only, fictional people). */
export function Face({
  name,
  from,
  to,
  className,
}: {
  name: string;
  from: string;
  to: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-semibold text-white shadow-[inset_0_2px_0_rgba(255,255,255,.35)]',
        className,
      )}
      style={{ background: `linear-gradient(145deg, ${from}, ${to})` }}
    >
      {name}
    </span>
  );
}
