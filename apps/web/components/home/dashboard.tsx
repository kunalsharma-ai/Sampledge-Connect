'use client';
import * as React from 'react';
import { animate, motion, useReducedMotion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import { CircleCheck, CloudOff } from 'lucide-react';
import { greetingFor, welcomeLine } from '@sampledge/contracts';
import { SECTION_COLORS, sectionGradient, type SectionId } from '@sampledge/design-tokens';
import { Avatar, Badge, Skeleton, cn } from '@sampledge/ui';

/**
 * Building blocks of the Home activity dashboards (work and personal space). Each block
 * carries a section colour identity (SECTION_COLORS) so people can tell what a tile is about
 * before reading it. All motion is short, runs once and is skipped when reduced motion is on.
 */

/** A number that counts up to its value, and smoothly to each new value after that. */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = React.useState(reduce ? value : 0);
  const from = React.useRef(reduce ? value : 0);
  React.useEffect(() => {
    if (reduce) {
      setShown(value);
      from.current = value;
      return;
    }
    const controls = animate(from.current, value, {
      duration: Math.min(1.1, 0.35 + Math.abs(value - from.current) * 0.04),
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setShown(Math.round(v)),
    });
    from.current = value;
    return () => controls.stop();
  }, [value, reduce]);
  return (
    <span className={cn('tabular-nums', className)} aria-label={String(value)}>
      <span aria-hidden>{shown}</span>
    </span>
  );
}

/** Rounded tile in a section's gradient with a white icon. */
export function SectionIcon({
  section,
  icon: Icon,
  size = 'md',
}: {
  section: SectionId;
  icon: LucideIcon;
  size?: 'sm' | 'md';
}) {
  return (
    <span
      className={cn(
        'sc-icon-anim grid shrink-0 place-items-center rounded-xl text-white shadow-sm',
        size === 'sm' ? 'size-7 rounded-lg' : 'size-9',
      )}
      style={{
        backgroundImage: `linear-gradient(135deg, ${SECTION_COLORS[section].from}, ${SECTION_COLORS[section].to}, ${SECTION_COLORS[section].from})`,
      }}
      aria-hidden
    >
      <Icon className={cn('sc-icon-anim__glyph', size === 'sm' ? 'size-3.5' : 'size-4.5')} />
    </span>
  );
}

const rise = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0 },
};

/** Stagger container: children using <Rise> appear one after another on first paint. */
export function Stagger({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : 'hidden'}
      animate="show"
      transition={{ staggerChildren: 0.05 }}
    >
      {children}
    </motion.div>
  );
}

export function Rise({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      variants={rise}
      transition={{ type: 'spring', stiffness: 260, damping: 26 }}
    >
      {children}
    </motion.div>
  );
}

/** Greeting hero: avatar with a gradient ring, personal greeting, summary and quick actions. */
export function HomeHero({
  name,
  avatarSrc,
  context,
  statusLine,
  summary,
  offline,
  actions,
  side,
  help,
  onAvatarClick,
}: {
  name: string;
  avatarSrc?: string;
  /** Tapping your photo opens your profile. */
  onAvatarClick?: () => void;
  /** Small line above the greeting, e.g. the date and the organization or Connect ID. */
  context: string;
  statusLine?: string | null;
  summary: string[];
  offline: boolean;
  actions?: React.ReactNode;
  side?: React.ReactNode;
  help?: React.ReactNode;
}) {
  const [now] = React.useState(() => new Date());
  const g = greetingFor(name, null, now);
  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-border bg-surface p-6 shadow-md sm:p-8"
      data-testid="home-hero"
    >
      <div
        aria-hidden
        className="sc-orb pointer-events-none absolute -right-20 -top-24 size-80 rounded-full opacity-40 blur-3xl"
        style={{ background: sectionGradient('home') }}
      />
      <div
        aria-hidden
        className="sc-orb pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full opacity-25 blur-3xl"
        style={{ background: sectionGradient('statuses'), animationDelay: '-6s' }}
      />
      <div aria-hidden className="sc-grid-bg pointer-events-none absolute inset-0 opacity-40" />
      <div className="relative flex flex-wrap items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-4 sm:gap-5">
          <span
            className="hidden shrink-0 rounded-full p-[3px] sm:block"
            style={{ background: sectionGradient('statuses') }}
          >
            {onAvatarClick ? (
              <button
                type="button"
                onClick={onAvatarClick}
                data-testid="home-avatar"
                className="block rounded-full bg-surface p-[2px] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span aria-hidden>
                  <Avatar name={name} src={avatarSrc} size="lg" />
                </span>
                <span className="sr-only">View your profile</span>
              </button>
            ) : (
              <span className="block rounded-full bg-surface p-[2px]">
                <Avatar name={name} src={avatarSrc} size="lg" />
              </span>
            )}
          </span>
          <div className="min-w-0">
            <p className="text-meta uppercase tracking-wide text-text-subtle">{context}</p>
            <div className="mt-1 flex items-center gap-2.5">
              <h1 className="font-display text-h1 text-text" data-testid="home-greeting">
                {g.text.replace(`, ${g.first}!`, ', ')}
                <span className="sc-gradient-text">{g.first}</span>!
              </h1>
              {help}
            </div>
            <p className="mt-1 text-body text-text-muted">
              {summary.length
                ? `You have ${summary.join(', ')}.`
                : `${welcomeLine(g.part, now.getDate())} You’re all caught up.`}
            </p>
            {statusLine ? (
              <p className="mt-1 truncate text-label font-normal text-text-subtle">{statusLine}</p>
            ) : null}
            {offline ? (
              <Badge tone="warning" className="mt-3 gap-1">
                <CloudOff className="size-3.5" aria-hidden /> Offline: showing what’s saved on this
                device
              </Badge>
            ) : null}
          </div>
        </div>
        {side}
      </div>
      {actions ? <div className="relative mt-5 flex flex-wrap gap-2">{actions}</div> : null}
    </section>
  );
}

/** Big counter tile in a section's colour. null value shows a skeleton while loading. */
export function StatTile({
  section,
  icon,
  label,
  value,
  sub,
  danger,
  onClick,
  testId,
}: {
  section: SectionId;
  icon: LucideIcon;
  label: string;
  value: number | null;
  sub: string;
  danger?: boolean;
  onClick?: () => void;
  testId?: string;
}) {
  const color = SECTION_COLORS[section].from;
  return (
    <Rise>
      <button
        onClick={onClick}
        data-testid={testId}
        className="group relative w-full overflow-hidden rounded-2xl border border-border bg-surface p-4 text-left transition-[border-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        style={{ ['--tile' as string]: color }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute -right-8 -top-8 size-24 rounded-full opacity-15 blur-xl transition-opacity group-hover:opacity-30"
          style={{ background: sectionGradient(section) }}
        />
        <span className="relative flex items-center gap-2.5">
          <SectionIcon section={section} icon={icon} size="sm" />
          <span className="text-meta text-text-subtle">{label}</span>
        </span>
        {value === null ? (
          <Skeleton className="mt-3 h-8 w-12" />
        ) : (
          <CountUp value={value} className="relative mt-2 block font-display text-h1 text-text" />
        )}
        <span className={cn('relative text-meta', danger ? 'text-danger' : 'text-text-subtle')}>
          {sub}
        </span>
      </button>
    </Rise>
  );
}

/** A dashboard card with a section-coloured header icon and an optional "see all" link. */
export function DashPanel({
  section,
  icon,
  title,
  action,
  count,
  children,
  testId,
  help,
}: {
  section: SectionId;
  icon: LucideIcon;
  title: string;
  action?: { label: string; run: () => void };
  count?: number;
  children: React.ReactNode;
  testId?: string;
  help?: React.ReactNode;
}) {
  return (
    <Rise>
      <section
        className="rounded-2xl border border-border bg-surface p-4 shadow-sm"
        data-testid={testId}
      >
        <div className="mb-2 flex items-center gap-2.5 px-1">
          <SectionIcon section={section} icon={icon} size="sm" />
          <h2 className="text-label text-text">{title}</h2>
          {help}
          {count ? (
            <span
              className="rounded-full px-1.5 text-meta font-medium tabular-nums text-white"
              style={{ background: SECTION_COLORS[section].from }}
            >
              {count}
            </span>
          ) : null}
          {action ? (
            <button onClick={action.run} className="ml-auto text-meta text-accent hover:underline">
              {action.label}
            </button>
          ) : null}
        </div>
        {children}
      </section>
    </Rise>
  );
}

export function EmptyLine({ text, icon: Icon = CircleCheck }: { text: string; icon?: LucideIcon }) {
  return (
    <p className="flex items-center gap-2 px-2 py-4 text-label font-normal text-text-subtle">
      <Icon className="size-4 text-success" aria-hidden /> {text}
    </p>
  );
}

export function LoadingLines() {
  return (
    <div className="flex flex-col gap-2 px-2 py-1">
      <Skeleton className="h-9" />
      <Skeleton className="h-9" />
    </div>
  );
}

/** Segmented pill switch (e.g. Direct / Channels). */
export function Segments<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string; count?: number }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="mb-1 flex gap-1 rounded-full bg-surface-sunken p-1"
    >
      {options.map((o) => (
        <button
          key={o.id}
          role="tab"
          aria-selected={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'relative flex-1 rounded-full px-3 py-1 text-meta transition-colors',
            value === o.id ? 'text-text' : 'text-text-subtle hover:text-text',
          )}
        >
          {value === o.id ? (
            <motion.span
              layoutId={`seg-${label}`}
              className="absolute inset-0 rounded-full bg-surface shadow-sm"
              transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            />
          ) : null}
          <span className="relative">
            {o.label}
            {o.count ? ` · ${o.count}` : ''}
          </span>
        </button>
      ))}
    </div>
  );
}

/** One row of the merged activity timeline. */
export function TimelineRow({
  section,
  icon,
  title,
  detail,
  when,
  onClick,
  unread,
}: {
  section: SectionId;
  icon: LucideIcon;
  title: React.ReactNode;
  detail?: string | null;
  when: string;
  onClick?: () => void;
  unread?: boolean;
}) {
  return (
    <li className="relative pl-9">
      <span aria-hidden className="absolute bottom-0 left-[13px] top-0 w-px bg-border" />
      <span className="absolute left-0 top-2">
        <SectionIcon section={section} icon={icon} size="sm" />
      </span>
      <button
        onClick={onClick}
        className="w-full rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-raised"
      >
        <span className="flex items-center gap-2 text-label text-text">
          <span className="min-w-0 flex-1 truncate">{title}</span>
          {unread ? (
            <span className="size-2 shrink-0 rounded-full bg-accent" aria-label="New" />
          ) : null}
          <span className="shrink-0 text-meta font-normal text-text-subtle">{when}</span>
        </span>
        {detail ? (
          <span className="mt-0.5 line-clamp-1 block text-meta text-text-muted">{detail}</span>
        ) : null}
      </button>
    </li>
  );
}
