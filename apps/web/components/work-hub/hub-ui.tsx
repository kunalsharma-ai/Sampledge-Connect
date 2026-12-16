'use client';
import * as React from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, CalendarClock, ChevronsUp, Minus } from 'lucide-react';
import {
  taskProgress,
  type BoardColor,
  type BoardLabel,
  type Task,
  type TaskPriority,
  type TaskStatus,
} from '@sampledge/contracts';
import { Avatar, cn } from '@sampledge/ui';
import type { DirectoryEntry } from '@/lib/engine';
import { avatarOf, nameOf } from '../workspace/helpers';

/** Board and label colours (hex so they read the same in light and dark themes). */
export const BOARD_HEX: Record<BoardColor, string> = {
  emerald: '#10B981',
  teal: '#14B8A6',
  sky: '#0EA5E9',
  indigo: '#6366F1',
  violet: '#8B5CF6',
  rose: '#F43F5E',
  amber: '#F59E0B',
  slate: '#64748B',
};

const LABEL_FALLBACK: BoardColor[] = [
  'sky',
  'violet',
  'emerald',
  'amber',
  'rose',
  'teal',
  'indigo',
];
export function labelColor(name: string, labels: BoardLabel[] = []): string {
  const own = labels.find((l) => l.name.toLowerCase() === name.toLowerCase());
  if (own) return BOARD_HEX[own.color];
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return BOARD_HEX[LABEL_FALLBACK[h % LABEL_FALLBACK.length]!];
}

export function LabelChip({
  name,
  labels,
  onRemove,
  className,
}: {
  name: string;
  labels?: BoardLabel[];
  onRemove?: () => void;
  className?: string;
}) {
  const color = labelColor(name, labels);
  return (
    <span
      className={cn(
        'inline-flex max-w-[160px] items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4',
        className,
      )}
      style={{ background: `${color}22`, color, boxShadow: `inset 0 0 0 1px ${color}44` }}
    >
      <span className="size-1.5 shrink-0 rounded-full" style={{ background: color }} />
      <span className="truncate">{name}</span>
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove label ${name}`}
          className="-mr-0.5 rounded-full px-0.5 opacity-70 hover:opacity-100"
        >
          ×
        </button>
      ) : null}
    </span>
  );
}

export const STATUS_META: Record<TaskStatus, { label: string; color: string }> = {
  open: { label: 'To do', color: '#64748B' },
  in_progress: { label: 'In progress', color: '#0EA5E9' },
  review: { label: 'In review', color: '#8B5CF6' },
  blocked: { label: 'Blocked', color: '#F43F5E' },
  done: { label: 'Done', color: '#10B981' },
  cancelled: { label: 'Cancelled', color: '#94A3B8' },
};

export function StatusPill({ status, className }: { status: TaskStatus; className?: string }) {
  const m = STATUS_META[status];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold leading-4',
        className,
      )}
      style={{ background: `${m.color}1f`, color: m.color }}
    >
      <span className="size-1.5 rounded-full" style={{ background: m.color }} />
      {m.label}
    </span>
  );
}

export const PRIORITY_META: Record<
  TaskPriority,
  { label: string; color: string; icon: React.ComponentType<{ className?: string }> }
> = {
  urgent: { label: 'Urgent', color: '#EF4444', icon: ChevronsUp },
  high: { label: 'High', color: '#F59E0B', icon: ArrowUp },
  normal: { label: 'Normal', color: '#64748B', icon: Minus },
  low: { label: 'Low', color: '#94A3B8', icon: ArrowDown },
};

export function PriorityIcon({
  priority,
  withLabel = false,
}: {
  priority: TaskPriority;
  withLabel?: boolean;
}) {
  const m = PRIORITY_META[priority];
  const Icon = m.icon;
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold"
      style={{ color: m.color }}
      title={`${m.label} priority`}
    >
      <Icon className="size-3.5" />
      {withLabel ? m.label : <span className="sr-only">{m.label} priority</span>}
    </span>
  );
}

/** Due date chip: red when late, amber today, muted otherwise. */
export function DueChip({
  iso,
  done,
  compact,
}: {
  iso: string | null;
  done?: boolean;
  compact?: boolean;
}) {
  if (!iso) return null;
  const d = new Date(iso);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day - startToday) / 86_400_000);
  const late = !done && d.getTime() < now.getTime();
  const text =
    diff === 0
      ? 'Today'
      : diff === 1
        ? 'Tomorrow'
        : diff === -1
          ? 'Yesterday'
          : d.toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
              ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
            });
  const tone = done
    ? 'text-text-subtle'
    : late
      ? 'bg-danger/12 text-danger'
      : diff === 0
        ? 'bg-warning/15 text-warning'
        : 'text-text-muted';
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-4',
        tone,
      )}
      title={d.toLocaleString()}
    >
      {late ? <AlertTriangle className="size-3" /> : <CalendarClock className="size-3" />}
      {compact ? text : late ? `${text} · late` : text}
    </span>
  );
}

/** Small ring showing checklist / manual progress. */
export function ProgressRing({ value, size = 22 }: { value: number; size?: number }) {
  const r = (size - 4) / 2;
  const c = 2 * Math.PI * r;
  const color = value >= 100 ? '#10B981' : value >= 50 ? '#0EA5E9' : '#F59E0B';
  return (
    <span className="relative inline-flex shrink-0" title={`${value}% done`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={3}
          className="text-border"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(100, value) / 100)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 400ms ease' }}
        />
      </svg>
      <span className="sr-only">{value}% done</span>
    </span>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  const color = value >= 100 ? '#10B981' : value >= 50 ? '#0EA5E9' : '#F59E0B';
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-border/70', className)}>
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${Math.min(100, value)}%`, background: color }}
      />
    </div>
  );
}

export function Avatars({
  ids,
  directory,
  max = 3,
  size = 'sm',
}: {
  ids: string[];
  directory: Map<string, DirectoryEntry>;
  max?: number;
  size?: 'xs' | 'sm' | 'md';
}) {
  if (!ids.length) return null;
  return (
    <span
      className="flex shrink-0 -space-x-1.5"
      title={ids.map((id) => nameOf(id, directory)).join(', ')}
    >
      {ids.slice(0, max).map((id) => (
        <Avatar
          key={id}
          name={nameOf(id, directory)}
          src={avatarOf(id, directory)}
          size={size === 'md' ? 'sm' : 'xs'}
          className="ring-2 ring-surface"
          userId={id}
        />
      ))}
      {ids.length > max ? (
        <span className="z-10 flex size-6 items-center justify-center rounded-full bg-surface-raised text-[10px] font-semibold text-text-muted ring-2 ring-surface">
          +{ids.length - max}
        </span>
      ) : null}
    </span>
  );
}

export const progressOf = (t: Task) => taskProgress(t);

/** A rounded segmented control (views, ranges). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  size = 'md',
}: {
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: string; icon?: React.ComponentType<{ className?: string }> }[];
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-surface-raised/70 p-0.5"
    >
      {options.map((o) => {
        const on = o.id === value;
        const Icon = o.icon;
        return (
          <button
            key={o.id}
            role="tab"
            type="button"
            aria-selected={on}
            aria-label={o.label}
            title={Icon ? o.label : undefined}
            onClick={() => onChange(o.id)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md font-medium transition-all',
              size === 'sm' ? 'h-7 px-2 text-meta' : 'h-8 px-2.5 text-label',
              on
                ? 'bg-surface text-text shadow-sm ring-1 ring-border'
                : 'text-text-muted hover:text-text',
            )}
          >
            {Icon ? <Icon className="size-4" /> : null}
            <span className={Icon ? 'hidden lg:inline' : undefined}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** A KPI tile for the overview and reports. */
export function Kpi({
  label,
  value,
  hint,
  color,
  icon: Icon,
  onClick,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  color: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'group relative flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border border-border bg-surface p-4 text-left shadow-sm transition-all',
        onClick && 'hover:-translate-y-0.5 hover:shadow-md',
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -right-6 -top-6 size-24 rounded-full opacity-15 blur-xl transition-opacity group-hover:opacity-25"
        style={{ background: color }}
      />
      <span
        className="flex size-10 shrink-0 items-center justify-center rounded-lg"
        style={{ background: `${color}1f` }}
      >
        <Icon className="size-5" style={{ color }} />
      </span>
      <span className="min-w-0">
        <span className="block font-display text-h2 leading-tight tabular-nums text-text">
          {value}
        </span>
        <span className="block truncate text-meta text-text-muted">{label}</span>
        {hint ? <span className="block truncate text-[11px] text-text-subtle">{hint}</span> : null}
      </span>
    </Tag>
  );
}

export const minutesLabel = (m: number) => {
  if (!m) return '0m';
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h ? `${h}h${r ? ` ${r}m` : ''}` : `${r}m`;
};

/** Start of a local day. */
export const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
