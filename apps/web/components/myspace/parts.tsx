'use client';
import * as React from 'react';
import { ArrowRight, type LucideIcon } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '@sampledge/ui';

/** Each MySpace widget's own gradient: social, colourful, readable on light and dark. */
export const MYSPACE_COLORS = {
  stories: ['#C026D3', '#F59E0B'],
  actions: ['#7C3AED', '#EC4899'],
  'for-you': ['#E11D48', '#F97316'],
  mission: ['#2563EB', '#7C3AED'],
  feed: ['#0EA5E9', '#6366F1'],
  radar: ['#059669', '#06B6D4'],
  friends: ['#DB2777', '#F97316'],
  messages: ['#2563EB', '#0891B2'],
  games: ['#7C3AED', '#22C55E'],
  streaks: ['#F97316', '#EF4444'],
  avatar: ['#8B5CF6', '#EC4899'],
  communities: ['#0D9488', '#84CC16'],
  discover: ['#F59E0B', '#EC4899'],
  achievements: ['#D97706', '#FACC15'],
  insights: ['#4F46E5', '#06B6D4'],
  circles: ['#E11D48', '#A855F7'],
  memories: ['#9333EA', '#F472B6'],
  events: ['#0891B2', '#22C55E'],
} as const satisfies Record<string, readonly [string, string]>;
export type MySpaceTone = keyof typeof MYSPACE_COLORS;

export const gradientOf = (tone: MySpaceTone, angle = 135) =>
  `linear-gradient(${angle}deg, ${MYSPACE_COLORS[tone][0]}, ${MYSPACE_COLORS[tone][1]})`;

/** A glossy gradient tile with a white icon. */
export function ToneIcon({
  tone,
  icon: Icon,
  size = 'md',
}: {
  tone: MySpaceTone;
  icon: LucideIcon;
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative grid shrink-0 place-items-center overflow-hidden text-white shadow-sm',
        size === 'sm'
          ? 'size-7 rounded-lg'
          : size === 'lg'
            ? 'size-12 rounded-2xl'
            : 'size-9 rounded-xl',
      )}
      style={{ backgroundImage: gradientOf(tone) }}
    >
      <span className="absolute inset-x-0 top-0 h-1/2 bg-white/20" />
      <Icon
        className={cn(
          'relative',
          size === 'sm' ? 'size-3.5' : size === 'lg' ? 'size-6' : 'size-4.5',
        )}
      />
    </span>
  );
}

/** A MySpace card: gradient icon, title, optional count and a link to the full section. */
export function MyCard({
  tone,
  icon,
  title,
  subtitle,
  count,
  action,
  extra,
  children,
  className,
  testId,
  bodyClassName,
}: {
  tone: MySpaceTone;
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  count?: number | null;
  action?: { label: string; run: () => void } | null;
  /** Small controls in the header (tabs, chips). */
  extra?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  testId?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      data-testid={testId}
      className={cn(
        'sc-myspace-card relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition-shadow duration-300 hover:shadow-md',
        className,
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-1"
        style={{ backgroundImage: gradientOf(tone, 90) }}
      />
      <header className="flex items-center gap-2.5 px-4 pb-2 pt-4 sm:px-5">
        <ToneIcon tone={tone} icon={icon} size="sm" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-body font-semibold text-text">
            {title}
            {count ? (
              <span
                className="ms-2 inline-grid h-5 min-w-5 place-items-center rounded-full px-1.5 align-middle text-meta font-semibold tabular-nums text-white"
                style={{ backgroundImage: gradientOf(tone, 90) }}
              >
                {count > 99 ? '99+' : count}
              </span>
            ) : null}
          </h2>
          {subtitle ? <p className="truncate text-meta text-text-subtle">{subtitle}</p> : null}
        </div>
        {extra}
        {action ? (
          <button
            onClick={action.run}
            className="group inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-meta font-medium text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
          >
            {action.label}
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100" />
          </button>
        ) : null}
      </header>
      <div className={cn('min-w-0 px-4 pb-4 sm:px-5 sm:pb-5', bodyClassName)}>{children}</div>
    </section>
  );
}

/** Small empty line inside a card, with an optional action. */
export function CardEmpty({
  emoji,
  text,
  action,
}: {
  emoji: string;
  text: string;
  action?: { label: string; run: () => void };
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl bg-surface-sunken/50 px-3 py-5 text-center">
      <span className="text-2xl" aria-hidden>
        {emoji}
      </span>
      <p className="text-meta text-text-muted">{text}</p>
      {action ? (
        <button
          onClick={action.run}
          className="rounded-full bg-accent px-3 py-1 text-meta font-semibold text-accent-fg transition-transform hover:scale-[1.03]"
        >
          {action.label}
        </button>
      ) : null}
    </div>
  );
}

/** Grey shimmer rows while a widget loads. */
export function CardLoading({ rows = 3 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-10 animate-pulse rounded-xl bg-surface-sunken/70" />
      ))}
    </div>
  );
}

export function CardError({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-danger/10 px-3 py-2 text-meta text-danger">
      <span className="flex-1">{text}</span>
      {retry ? (
        <button onClick={retry} className="font-semibold underline-offset-2 hover:underline">
          Try again
        </button>
      ) : null}
    </div>
  );
}

/** A thin animated progress bar in a tone's gradient. */
export function Meter({ value, tone, label }: { value: number; tone: MySpaceTone; label: string }) {
  const reduce = useReducedMotion();
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2 overflow-hidden rounded-full bg-surface-sunken"
    >
      <motion.div
        className="h-full rounded-full"
        style={{ backgroundImage: gradientOf(tone, 90) }}
        initial={reduce ? false : { width: 0 }}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      />
    </div>
  );
}

/** Compact relative time: now, 5m, 3h, 2d. */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)}d`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/** A row of tappable chips (tabs inside a card). */
export function Chips<T extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  items: readonly { id: T; label: string }[];
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-none scroll-fade-x"
    >
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          className={cn(
            'shrink-0 rounded-full border px-3 py-1 text-meta font-medium transition-colors',
            value === it.id
              ? 'border-transparent bg-text text-bg'
              : 'border-border text-text-muted hover:bg-surface-raised hover:text-text',
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
