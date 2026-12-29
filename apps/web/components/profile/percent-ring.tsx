'use client';
import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@sampledge/ui';

/** How much of a profile is done. */
export function PercentRing({ percent, className }: { percent: number; className?: string }) {
  const reduce = useReducedMotion();
  const all = 2 * Math.PI * 16;
  return (
    <span
      role="img"
      aria-label={`${percent}% complete`}
      className={cn('relative grid size-12 shrink-0 place-items-center', className)}
    >
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle
          cx="18"
          cy="18"
          r="16"
          fill="none"
          strokeWidth="3"
          className="stroke-surface-sunken"
        />
        <motion.circle
          cx="18"
          cy="18"
          r="16"
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          className="stroke-accent"
          strokeDasharray={all}
          initial={reduce ? false : { strokeDashoffset: all }}
          animate={{ strokeDashoffset: all * (1 - percent / 100) }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
          opacity={percent ? 1 : 0}
        />
      </svg>
      <span className="text-[12px] font-bold tabular-nums text-text">{percent}%</span>
    </span>
  );
}
