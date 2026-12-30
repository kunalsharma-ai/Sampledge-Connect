'use client';
import { AnimatedLogo } from '../brand';
import * as React from 'react';
import { Check, FileText, ImagePlus, LoaderCircle, Paperclip, Search, X } from 'lucide-react';
import {
  addDays,
  dayDiff,
  journeyTheme,
  type JourneyFile,
  type JourneyPerson,
  type JourneyPrefs,
} from '@sampledge/contracts';
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  Input,
  StateView,
  cn,
  useToast,
  type ButtonProps,
} from '@sampledge/ui';
import { dayText } from '@/lib/calendy';
import { toApiUrl } from '@/lib/config';
import { useJourneyFiles, useJourneyPicture } from '@/lib/journey';
import { EmojiPicker } from '../workspace/emoji-picker';

// ─── the person's look ───────────────────────────────────────────────────────

const bright = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (x: number) => ((x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255) > 0.3;
};
/** Colours, cards and light or dark of My Journey, as attributes for an element. */
export function lookProps(look: JourneyPrefs['look']) {
  const t = journeyTheme(look.theme);
  const primary = look.primary ?? t.primary;
  const own = look.primary || look.secondary;
  return {
    'data-cards': look.cards,
    'data-bg': look.background,
    ...(look.mode === 'app'
      ? {}
      : { 'data-theme': look.mode === 'dark' ? 'midnight-executive' : 'arctic-professional' }),
    style: {
      '--jy-p': primary,
      '--jy-s': look.secondary ?? t.secondary,
      '--jy-a': look.accent ?? t.accent,
      '--jy-sky-a': own ? primary : t.sky[0],
      '--jy-sky-b': own ? (look.secondary ?? t.secondary) : t.sky[1],
    } as React.CSSProperties,
  };
}
export const LookContext = React.createContext<JourneyPrefs['look'] | null>(null);
/** A dialog in the person's look (dialogs are drawn outside the screen). */
export function JDialog({
  open = true,
  onClose,
  title,
  description,
  wide,
  children,
  testId,
}: {
  open?: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  wide?: boolean;
  children: React.ReactNode;
  testId?: string;
}) {
  const look = React.useContext(LookContext);
  const p = look ? lookProps(look) : null;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={title}
        description={description}
        className={cn(
          'jy !fixed !bg-surface',
          wide ? 'w-[min(860px,calc(100vw-1.5rem))]' : 'w-[min(560px,calc(100vw-1.5rem))]',
        )}
        data-testid={testId}
        {...p}
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}
export function JButton({ className, ...p }: ButtonProps) {
  const look = React.useContext(LookContext);
  const c = look?.primary ?? journeyTheme(look?.theme ?? '').primary;
  return <Button {...p} data-light={bright(c) || undefined} className={cn('jy-btn', className)} />;
}

// ─── layout ──────────────────────────────────────────────────────────────────

export function Card({
  title,
  hint,
  action,
  children,
  className,
  testId,
}: {
  title?: React.ReactNode;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section className={cn('jy-card p-4 sm:p-5', className)} data-testid={testId}>
      {title || action ? (
        <header className="mb-3 flex flex-wrap items-start gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-body font-semibold text-text">{title}</h2>
            {hint ? <p className="mt-0.5 text-meta text-text-muted">{hint}</p> : null}
          </div>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}
export function Page({
  title,
  text,
  action,
  children,
}: {
  title: string;
  text?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-h2 text-text">{title}</h1>
          {text ? <p className="text-label font-normal text-text-muted">{text}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}
export function Tile({
  icon,
  color,
  size = 40,
  className,
}: {
  icon: string;
  color: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn('jy-tile', className)}
      style={
        { '--c': color, width: size, height: size, fontSize: size * 0.48 } as React.CSSProperties
      }
    >
      {icon}
    </span>
  );
}
export function Empty({
  icon,
  title,
  text,
  action,
}: {
  icon: string;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <span className="relative mb-1">
        <Tile icon={icon} color="var(--jy-p)" size={64} />
        <AnimatedLogo mode="intro" className="sc-sign absolute -bottom-2 -end-3 size-9" />
      </span>
      <h3 className="text-h3 text-text">{title}</h3>
      <p className="max-w-sm text-label font-normal text-text-muted">{text}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
/** Loading and error of something read from the server. */
export function Waiting({ error, retry }: { error: string | null; retry: () => void }) {
  return error ? (
    <StateView
      state="error"
      title="This didn’t load"
      description={error}
      action={
        <Button size="sm" variant="secondary" onClick={retry}>
          Try again
        </Button>
      }
    />
  ) : (
    <div className="grid gap-3" role="status" aria-label="Loading">
      {[0, 1, 2].map((i) => (
        <div key={i} className="jy-card h-20 animate-pulse" />
      ))}
    </div>
  );
}

// ─── marks ───────────────────────────────────────────────────────────────────

export function Ring({
  value,
  size = 72,
  width = 8,
  color = 'var(--jy-p)',
  to,
  children,
  label,
}: {
  /** 0 to 100, or null when there is nothing to measure. */
  value: number | null;
  size?: number;
  width?: number;
  color?: string;
  /** Second colour of the gradient. */
  to?: string;
  children?: React.ReactNode;
  label: string;
}) {
  const id = React.useId();
  const r = (size - width) / 2;
  const c = 2 * Math.PI * r;
  return (
    <span
      role="img"
      aria-label={`${label}: ${value === null ? 'nothing yet' : `${value}%`}`}
      className="relative inline-grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="jy-ring -rotate-90" aria-hidden>
        <defs>
          <linearGradient id={id}>
            <stop stopColor={color} />
            <stop offset="1" stopColor={to ?? color} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={width}
          stroke="currentColor"
          opacity={0.14}
        />
        {value ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={width}
            strokeLinecap="round"
            stroke={`url(#${id})`}
            strokeDasharray={c}
            strokeDashoffset={c * (1 - Math.min(100, value) / 100)}
          />
        ) : null}
      </svg>
      <span className="absolute inset-0 grid place-items-center text-center">{children}</span>
    </span>
  );
}
export function Bar({
  value,
  color = 'var(--jy-p)',
  label,
  className,
}: {
  value: number;
  color?: string;
  label: string;
  className?: string;
}) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('jy-bar h-2 overflow-hidden rounded-full', className)}
      style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}
    >
      <span style={{ width: `${v}%`, background: color }} />
    </div>
  );
}
export function Flame({ size = 48, cold = false }: { size?: number; cold?: boolean }) {
  const id = React.useId();
  return (
    <svg
      viewBox="0 0 48 56"
      width={size}
      height={(size * 56) / 48}
      aria-hidden
      className={cold ? 'opacity-45 grayscale' : 'jy-flame'}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#facc15" />
          <stop offset=".5" stopColor="#fb923c" />
          <stop offset="1" stopColor="#e11d48" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id})`}
        d="M25 1c2 9-4 13-8 19-2-3-3-5-3-8C7 18 3 26 3 34c0 12 9 21 21 21s21-9 21-21c0-13-12-19-20-33Z"
      />
      <path fill="#fef3c7" opacity=".9" d="M25 28c1 5-8 9-8 17 0 5 3 8 7 8s8-3 8-8c0-7-6-9-7-17Z" />
    </svg>
  );
}

/** What a mark on a chart says when it is pointed at or focused. */
function useTip() {
  const [tip, setTip] = React.useState<{ x: number; y: number; text: string } | null>(null);
  const on = (text: string) => ({
    onPointerEnter: (e: React.PointerEvent<Element>) => show(e.currentTarget, text),
    onPointerLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent<Element>) => show(e.currentTarget, text),
    onBlur: () => setTip(null),
  });
  const show = (el: Element, text: string) => {
    const box = el.closest('[data-chart]')!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setTip({
      x: Math.max(60, Math.min(box.width - 60, r.left - box.left + r.width / 2)),
      y: r.top - box.top,
      text,
    });
  };
  const node = tip ? (
    <span
      role="status"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-border bg-surface-raised px-2 py-1 text-meta text-text shadow-md"
      style={{ left: tip.x, top: tip.y - 6 }}
    >
      {tip.text}
    </span>
  ) : null;
  return { on, node };
}
/** Columns over time: one measure, one colour, the value on hover. */
export function Columns({
  rows,
  max,
  height = 120,
  color = 'var(--jy-p)',
  label,
}: {
  rows: { id: string; label: string; value: number | null; tip: string }[];
  max?: number;
  height?: number;
  color?: string;
  label: string;
}) {
  const { on, node } = useTip();
  const top = max ?? Math.max(1, ...rows.map((r) => r.value ?? 0));
  const every = Math.ceil(rows.length / 12);
  return (
    <div data-chart role="group" aria-label={label} className="relative">
      {node}
      <div className="flex items-end gap-[2px]" style={{ height }}>
        {rows.map((r) => (
          <div
            key={r.id}
            tabIndex={0}
            role="img"
            aria-label={r.tip}
            className="group flex h-full min-w-0 flex-1 items-end justify-center rounded-sm hover:bg-surface-raised/60"
            {...on(r.tip)}
          >
            <span
              className="w-full max-w-6 rounded-t-[4px]"
              style={{
                height: r.value ? `${Math.max(3, (r.value / top) * 100)}%` : 2,
                background: r.value ? color : 'var(--sc-color-border-strong)',
              }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] border-t border-border pt-1" aria-hidden>
        {rows.map((r, i) => (
          <span
            key={r.id}
            className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-meta text-text-subtle"
          >
            {i % every === 0 ? r.label : ''}
          </span>
        ))}
      </div>
    </div>
  );
}
/** A line over time with a crosshair. */
export function Line({
  rows,
  min = 0,
  max = 100,
  color = 'var(--jy-p)',
  label,
}: {
  rows: { id: string; label: string; value: number | null; tip: string }[];
  min?: number;
  max?: number;
  color?: string;
  label: string;
}) {
  const id = React.useId();
  const [at, setAt] = React.useState<number | null>(null);
  const W = 600;
  const H = 150;
  const x = (i: number) => (rows.length > 1 ? (i / (rows.length - 1)) * W : W / 2);
  const y = (v: number) => H - 8 - ((v - min) / (max - min)) * (H - 18);
  const pts = rows.flatMap((r, i) => (r.value === null ? [] : [[x(i), y(r.value)] as const]));
  const d = pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`).join('');
  const hit = at === null ? null : rows[at];
  const move = (i: number) => {
    // The nearest day that has a value.
    let best: number | null = null;
    rows.forEach((r, k) => {
      if (r.value !== null && (best === null || Math.abs(k - i) < Math.abs(best - i))) best = k;
    });
    setAt(best);
  };
  return (
    <div
      className="relative"
      role="img"
      tabIndex={0}
      aria-label={`${label}. ${hit ? hit.tip : `${pts.length} points`}`}
      onPointerMove={(e) => {
        const b = e.currentTarget.getBoundingClientRect();
        move(Math.round(((e.clientX - b.left) / b.width) * (rows.length - 1)));
      }}
      onPointerLeave={() => setAt(null)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') move((at ?? -1) + 1);
        if (e.key === 'ArrowLeft') move((at ?? rows.length) - 1);
      }}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="block h-36 w-full"
        aria-hidden
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor={color} stopOpacity=".28" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[min, (min + max) / 2, max].map((v) => (
          <line
            key={v}
            x1="0"
            x2={W}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--sc-color-border)"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {pts.length > 1 ? (
          <path d={`${d}L${pts.at(-1)![0]} ${H}L${pts[0]![0]} ${H}Z`} fill={`url(#${id})`} />
        ) : null}
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {at !== null ? (
          <line
            x1={x(at)}
            x2={x(at)}
            y1="0"
            y2={H}
            stroke="var(--sc-color-text-subtle)"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
      </svg>
      {(at !== null && hit?.value !== null
        ? [at]
        : pts.length === 1
          ? [rows.findIndex((r) => r.value !== null)]
          : []
      ).map((i) => (
        <span
          key={i}
          className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface"
          style={{
            background: color,
            left: `${(x(i) / W) * 100}%`,
            top: `${(y(rows[i]!.value!) / H) * 9}rem`,
          }}
        />
      ))}
      {hit ? (
        <span
          className="pointer-events-none absolute -top-2 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-surface-raised px-2 py-1 text-meta text-text shadow-md"
          style={{ left: `${Math.max(12, Math.min(88, (x(at!) / W) * 100))}%` }}
        >
          {hit.tip}
        </span>
      ) : null}
      <div className="mt-1 flex justify-between text-meta text-text-subtle" aria-hidden>
        <span>{rows[0]?.label}</span>
        <span>{rows.at(-1)?.label}</span>
      </div>
    </div>
  );
}
/** Days as squares, a week a column; darker means more of the day was done. */
export function Heat({
  days,
  weekStart,
  onPick,
}: {
  days: { date: string; planned: number; done: number }[];
  weekStart: number;
  onPick?: (date: string) => void;
}) {
  const { on, node } = useTip();
  const lead = days.length
    ? (new Date(`${days[0]!.date}T00:00:00Z`).getUTCDay() - weekStart + 7) % 7
    : 0;
  return (
    <div data-chart className="relative">
      {node}
      <div className="overflow-x-auto pb-1" tabIndex={0} aria-label="Each day of the period">
        <div className="grid w-max grid-flow-col grid-rows-7 gap-[3px]">
          {Array.from({ length: lead }, (_, i) => (
            <span key={i} className="size-3.5" />
          ))}
          {days.map((d) => {
            const k = d.planned ? d.done / d.planned : 0;
            const level = !d.done ? 0 : k >= 1 ? 4 : k >= 0.66 ? 3 : k >= 0.33 ? 2 : 1;
            const tip = `${dayText(d.date, { day: 'numeric', month: 'short', year: 'numeric' })}: ${
              d.planned ? `${d.done} of ${d.planned} done` : 'nothing planned'
            }`;
            const T = onPick ? 'button' : 'span';
            return (
              <T
                key={d.date}
                {...(onPick ? { type: 'button' as const, onClick: () => onPick(d.date) } : {})}
                aria-label={tip}
                className="size-3.5 rounded-[4px]"
                style={{
                  background: level
                    ? `color-mix(in srgb, var(--jy-good) ${[0, 30, 52, 76, 100][level]}%, var(--sc-color-surface))`
                    : 'color-mix(in srgb, var(--sc-color-text) 9%, transparent)',
                }}
                {...on(tip)}
              />
            );
          })}
        </div>
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-meta text-text-subtle">
        Less
        {[30, 52, 76, 100].map((n) => (
          <span
            key={n}
            className="size-3 rounded-[3px]"
            style={{
              background: `color-mix(in srgb, var(--jy-good) ${n}%, var(--sc-color-surface))`,
            }}
          />
        ))}
        All done
      </p>
    </div>
  );
}

// ─── fields ──────────────────────────────────────────────────────────────────

export const fieldClass =
  'w-full rounded-md border border-border bg-surface px-3 py-2 text-label font-normal text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--jy-p)]';
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block min-w-0', className)}>
      <span className="mb-1 block text-label text-text">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-meta text-text-muted">{hint}</span> : null}
    </label>
  );
}
/** The same for something that isn't one input (chips, days). */
export function Group({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="min-w-0">
      <p className="mb-1 text-label text-text">{label}</p>
      {children}
      {hint ? <p className="mt-1 text-meta text-text-muted">{hint}</p> : null}
    </div>
  );
}
export function Select<T extends string | number>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { id: T; name: string }[];
  label?: string;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(options.find((o) => String(o.id) === e.target.value)!.id)}
      className={cn(fieldClass, 'h-10 py-0', className)}
    >
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}
export function Num({
  value,
  onChange,
  label,
  min = 0,
  max,
  step = 'any',
  placeholder,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  label?: string;
  min?: number;
  max?: number;
  step?: number | 'any';
  placeholder?: string;
}) {
  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      className={cn(fieldClass, 'h-10 py-0')}
    />
  );
}
export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { id: T; name: string }[];
  /** One choice, or several. */
  value: T | readonly T[];
  onChange: (id: T) => void;
  label: string;
}) {
  const many = Array.isArray(value);
  return (
    <div role={many ? 'group' : 'radiogroup'} aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = many ? (value as readonly T[]).includes(o.id) : value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            {...(many ? { 'aria-pressed': on } : { role: 'radio', 'aria-checked': on })}
            onClick={() => onChange(o.id)}
            className="jy-chip min-h-8 rounded-full px-3 py-1 text-meta transition-colors hover:text-text"
          >
            {o.name}
          </button>
        );
      })}
    </div>
  );
}
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: readonly { id: T; name: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="scroll-fade-x flex max-w-full gap-1.5 overflow-x-auto"
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className="jy-chip min-h-9 shrink-0 rounded-full px-3.5 text-label font-normal transition-colors hover:text-text"
        >
          {t.name}
        </button>
      ))}
    </div>
  );
}
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const weekdaysFrom = (start: number) =>
  Array.from({ length: 7 }, (_, i) => ({ id: (start + i) % 7, name: WEEKDAYS[(start + i) % 7]! }));
export const flip = <T,>(l: readonly T[], x: T) =>
  l.includes(x) ? l.filter((y) => y !== x) : [...l, x];

const COLORS = [
  '#10b981',
  '#14b8b8',
  '#0ea5e9',
  '#2563eb',
  '#8b5cf6',
  '#a78bfa',
  '#ec4899',
  '#e0457b',
  '#f9703e',
  '#f59e0b',
  '#d4a017',
  '#64748b',
];
export function ColorPick({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="Colour">
      {COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className="grid size-7 place-items-center rounded-full"
          style={{ background: c }}
        >
          {value === c ? <Check className="size-4 text-white" /> : null}
        </button>
      ))}
      <input
        type="color"
        aria-label="Another colour"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-7 w-9 cursor-pointer rounded border border-border bg-transparent"
      />
    </div>
  );
}
export function IconPick({
  value,
  color,
  onChange,
}: {
  value: string;
  color: string;
  onChange: (e: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <span className="relative inline-block">
      <button
        type="button"
        data-emoji-toggle
        aria-label="Choose an icon"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Tile icon={value} color={color} size={52} />
      </button>
      {open ? (
        <EmojiPicker
          className="left-0 top-full mt-2"
          onPick={(e) => {
            onChange(e);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </span>
  );
}

// ─── pictures and files ──────────────────────────────────────────────────────

export function Picture({
  fileId,
  alt,
  className,
}: {
  fileId: string;
  alt: string;
  className?: string;
}) {
  const { src, failed } = useJourneyPicture(fileId);
  if (failed)
    return (
      <span
        className={cn(
          'grid min-h-24 place-items-center bg-surface-sunken text-meta text-text-subtle',
          className,
        )}
      >
        Picture not available
      </span>
    );
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} className={className} />
  ) : (
    <span className={cn('block min-h-24 animate-pulse bg-surface-sunken', className)} />
  );
}
export function PicturePick({
  value,
  onChange,
  label = 'Add a picture',
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  label?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      {value ? (
        <>
          <Picture fileId={value} alt="" className="h-16 w-24 rounded-lg object-cover" />
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>
            <X /> Remove
          </Button>
        </>
      ) : (
        <UploadButton
          accept="image/png,image/jpeg,image/webp,image/gif"
          onDone={(f) => onChange(f.fileId)}
        >
          <ImagePlus /> {label}
        </UploadButton>
      )}
    </div>
  );
}
export function UploadButton({
  accept,
  onDone,
  children,
  multiple,
}: {
  accept?: string;
  onDone: (f: JourneyFile) => void;
  children: React.ReactNode;
  multiple?: boolean;
}) {
  const files = useJourneyFiles();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const ref = React.useRef<HTMLInputElement>(null);
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={busy}
        onClick={() => ref.current?.click()}
      >
        {busy ? <LoaderCircle className="animate-spin" /> : null}
        {children}
      </Button>
      <input
        ref={ref}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={async (e) => {
          const list = [...(e.target.files ?? [])];
          e.target.value = '';
          setBusy(true);
          try {
            for (const f of list) onDone(await files.upload(f));
          } catch (err) {
            toast({ title: (err as Error).message, tone: 'danger' });
          }
          setBusy(false);
        }}
      />
    </>
  );
}
export function FileList({
  files,
  onRemove,
}: {
  files: JourneyFile[];
  onRemove?: (id: string) => void;
}) {
  const api = useJourneyFiles();
  const { toast } = useToast();
  return (
    <ul className="flex flex-col gap-1">
      {files.map((f) => (
        <li key={f.fileId} className="flex items-center gap-2 text-label font-normal">
          {f.mimeType.startsWith('image/') ? (
            <Picture fileId={f.fileId} alt="" className="size-9 !min-h-0 rounded object-cover" />
          ) : (
            <FileText className="size-5 text-text-muted" />
          )}
          <button
            type="button"
            className="min-w-0 flex-1 truncate text-start text-text hover:underline"
            onClick={() =>
              void api
                .save(`files/${f.fileId}`, f.fileName)
                .catch((e: Error) => toast({ title: e.message, tone: 'danger' }))
            }
          >
            {f.fileName}
          </button>
          <span className="text-meta text-text-subtle">
            {f.sizeBytes < 1024 * 1024
              ? `${Math.max(1, Math.round(f.sizeBytes / 1024))} KB`
              : `${(f.sizeBytes / 1024 / 1024).toFixed(1)} MB`}
          </span>
          {onRemove ? (
            <button
              type="button"
              aria-label={`Remove ${f.fileName}`}
              onClick={() => onRemove(f.fileId)}
            >
              <X className="size-4 text-text-muted hover:text-text" />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
export const AttachIcon = Paperclip;

// ─── people ──────────────────────────────────────────────────────────────────

export function Face({
  person,
  size = 'sm',
}: {
  person: Pick<JourneyPerson, 'name' | 'avatarUrl'> & { key: string | null };
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  return (
    <Avatar
      name={person.name}
      who={person.key?.split(':').at(-1)}
      src={person.avatarUrl ? toApiUrl(person.avatarUrl) : null}
      size={size}
      profile={false}
    />
  );
}
export function PeoplePick({
  people,
  picked,
  onChange,
  max,
}: {
  people: JourneyPerson[];
  picked: string[];
  onChange: (keys: string[]) => void;
  max: number;
}) {
  const [q, setQ] = React.useState('');
  const shown = people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  if (!people.length)
    return (
      <p className="rounded-lg bg-surface-sunken p-3 text-meta text-text-muted">
        Nobody to choose yet. Connect with people and they appear here.
      </p>
    );
  return (
    <div>
      <div className="relative">
        <Search className="absolute start-3 top-3 size-4 text-text-subtle" />
        <Input
          aria-label="Search people"
          placeholder="Search connections and colleagues"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="ps-9"
        />
      </div>
      <ul className="mt-2 max-h-52 overflow-y-auto">
        {shown.map((p) => {
          const on = picked.includes(p.key);
          return (
            <li key={p.key}>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-surface-raised">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={!on && picked.length >= max}
                  onChange={() => onChange(flip(picked, p.key))}
                  className="size-4 accent-[var(--jy-p)]"
                />
                <Face person={p} />
                <span className="truncate text-label font-normal text-text">{p.name}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="text-meta text-text-subtle">
        {picked.length} chosen, up to {max}
      </p>
    </div>
  );
}

// ─── words ───────────────────────────────────────────────────────────────────

export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const shortDay = (d: string) => dayText(d, { day: 'numeric', month: 'short' });
export const longDay = (d: string) =>
  dayText(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export function whenText(d: string, today: string): string {
  const n = dayDiff(today, d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n < 0) return `${-n} days ago`;
  return n < 15 ? `In ${n} days` : shortDay(d);
}
/** The same inside a sentence: "in 3 days", but "Jul 15". */
export const whenIn = (d: string, today: string) =>
  whenText(d, today).replace(/^(Today|Tomorrow|Yesterday|In )/, (w) => w.toLowerCase());
export const lastDays = (today: string, n: number) =>
  Array.from({ length: n }, (_, i) => addDays(today, i - n + 1));
/** A row id made on this device. */
export const rowId = () => Math.random().toString(36).slice(2, 12);

/** Asks once more before something is deleted. */
export function Confirm({
  title,
  text,
  yes,
  onYes,
  onClose,
}: {
  title: string;
  text: string;
  yes: string;
  onYes: () => void;
  onClose: () => void;
}) {
  return (
    <JDialog title={title} onClose={onClose}>
      <p className="text-label font-normal text-text-muted">{text}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Keep it
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            onYes();
            onClose();
          }}
        >
          {yes}
        </Button>
      </div>
    </JDialog>
  );
}
