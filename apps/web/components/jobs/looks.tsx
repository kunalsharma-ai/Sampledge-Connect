'use client';
import * as React from 'react';
import {
  BriefcaseBusiness,
  Building2,
  ChartColumn,
  ChartNoAxesCombined,
  Check,
  Code2,
  GraduationCap,
  Headphones,
  HeartPulse,
  Landmark,
  Megaphone,
  Palette,
  Plus,
  Search,
  Settings2,
  UsersRound,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  APPLICATION_STATUS,
  type ApplicationStatus,
  type JobBrand,
  type JobCategory,
  type JobState,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { toApiUrl } from '@/lib/config';
import { STATE_TEXT } from '@/lib/jobs';

/** What every Jobs screen is made of (app/jobs.css, docs/jobs.md). */

export const CATEGORY_LOOK: Record<JobCategory, { icon: LucideIcon; c: string; c2: string }> = {
  it: { icon: Code2, c: '#1741c9', c2: '#3a6bff' },
  research: { icon: Search, c: '#065f5b', c2: '#0a857b' },
  business: { icon: ChartNoAxesCombined, c: '#0f4c63', c2: '#0e7490' },
  sales: { icon: Megaphone, c: '#a8230f', c2: '#d1440c' },
  finance: { icon: Landmark, c: '#065f46', c2: '#0a8056' },
  hr: { icon: UsersRound, c: '#8a1250', c2: '#c81e68' },
  operations: { icon: Settings2, c: '#29335c', c2: '#4a5b8f' },
  support: { icon: Headphones, c: '#3528b8', c2: '#5d5cf0' },
  design: { icon: Palette, c: '#5a1fc4', c2: '#9333ea' },
  health: { icon: HeartPulse, c: '#a50e5c', c2: '#d42472' },
  data: { icon: ChartColumn, c: '#0b4f78', c2: '#0b78a8' },
  engineering: { icon: Wrench, c: '#7a3b05', c2: '#b45309' },
  education: { icon: GraduationCap, c: '#1e3a8a', c2: '#3b5bdb' },
  other: { icon: BriefcaseBusiness, c: '#9a1f3d', c2: '#d63a3a' },
};
export const catStyle = (k: JobCategory, n?: number) =>
  ({
    '--c': CATEGORY_LOOK[k].c,
    '--c2': CATEGORY_LOOK[k].c2,
    ...(n === undefined ? {} : { '--n': Math.min(n, 8) }),
  }) as React.CSSProperties;

/** The company's logo on white, or its first letters. Never a made-up picture. */
export function CompanyLogo({
  brand,
  name,
  className,
}: {
  brand?: Pick<JobBrand, 'logoUrl'> | null;
  name: string;
  className?: string;
}) {
  const [bad, setBad] = React.useState<string | null>(null);
  const url = brand?.logoUrl ?? null;
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-[52px] shrink-0 place-items-center overflow-hidden rounded-[26%] bg-white text-[18px] font-extrabold text-[#1d3a9e] shadow-[0_1px_3px_rgb(15_26_51/0.15),0_0_0_1px_rgb(15_26_51/0.07)]',
        className,
      )}
    >
      {url && url !== bad ? (
        <img
          src={toApiUrl(url)}
          alt=""
          className="size-full object-contain p-[12%]"
          onError={() => setBad(url)}
        />
      ) : name.trim() ? (
        name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => Array.from(w)[0]?.toUpperCase() ?? '')
          .join('')
      ) : (
        <Building2 className="size-1/2" />
      )}
    </span>
  );
}

export const STATUS_COLOR: Record<ApplicationStatus, string> = {
  new: '#1d4ed8',
  viewed: '#0e6f94',
  review: '#4338ca',
  shortlisted: '#0f766e',
  assessment: '#a16207',
  interview: '#7c3aed',
  interviewed: '#6d28d9',
  selected: '#047857',
  rejected: '#b3173a',
  withdrawn: '#526077',
};
const STATE_COLOR: Record<JobState, string> = {
  open: '#047857',
  review: '#a16207',
  paused: '#b45309',
  closed: '#526077',
  expired: '#526077',
  archived: '#526077',
  removed: '#b3173a',
};
function Pill({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span
      style={{ '--c': color } as React.CSSProperties}
      className="jb-ink inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[color-mix(in_srgb,var(--c)_14%,transparent)] px-3 text-[13px] font-bold"
    >
      <span className="size-2 rounded-full bg-current" aria-hidden />
      {children}
    </span>
  );
}
/** `own`: seen by who applied, for whom a new application is a sent one. */
export const StatusPill = ({ status, own }: { status: ApplicationStatus; own?: boolean }) => (
  <Pill color={STATUS_COLOR[status]}>
    {own && status === 'new' ? 'Submitted' : APPLICATION_STATUS[status]}
  </Pill>
);
export const StatePill = ({ state }: { state: JobState }) => (
  <Pill color={STATE_COLOR[state]}>{STATE_TEXT[state]}</Pill>
);

/** Thin circles on a coloured field; only to look at. */
export const Rings = ({ faint }: { faint?: boolean }) => (
  <svg
    aria-hidden
    className={cn('jb-rings', faint && 'opacity-50')}
    viewBox="0 0 400 200"
    preserveAspectRatio="xMaxYMid slice"
    fill="none"
    stroke="#fff"
  >
    <circle cx="330" cy="70" r="62" strokeOpacity=".42" />
    <circle cx="330" cy="70" r="104" strokeOpacity=".26" />
    <circle cx="330" cy="70" r="152" strokeOpacity=".16" />
  </svg>
);

/** What a page of Jobs begins with. */
export function PageHead({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h2 className="break-words font-display text-[28px] font-black leading-[1.1] text-[color:var(--jm-ink)] @min-[700px]/jb:text-[36px]">
          {title}
        </h2>
        {text ? <p className="mt-1 text-[16px] text-text-muted">{text}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** Steps on a line: done, now, still to come. */
export function Steps({
  steps,
  at,
  seen,
  onStep,
  label,
}: {
  steps: readonly { id: string; label: string; icon: LucideIcon }[];
  at: number;
  seen: number;
  onStep: (i: number) => void;
  label: string;
}) {
  const edge = `${50 / steps.length}%`;
  return (
    <div>
      <ol aria-label={label} className="relative grid auto-cols-fr grid-flow-col">
        <li
          role="presentation"
          className="absolute top-[18px] h-1 overflow-hidden rounded-full bg-border @min-[700px]/jb:top-5"
          style={{ insetInline: edge }}
        >
          <span
            className="jb-main block h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${(at / Math.max(1, steps.length - 1)) * 100}%` }}
          />
        </li>
        {steps.map((s, i) => (
          <li key={s.id} className="relative min-w-0">
            <button
              type="button"
              disabled={i > seen}
              aria-current={i === at ? 'step' : undefined}
              aria-label={`Step ${i + 1}: ${s.label}${i < at ? ', done' : ''}`}
              onClick={() => onStep(i)}
              data-testid={`step-${s.id}`}
              className="group mx-auto flex w-full min-w-0 flex-col items-center gap-1.5 rounded-xl focus-visible:outline-none disabled:cursor-default"
            >
              <span
                className={cn(
                  'grid size-10 place-items-center rounded-full group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-bg @min-[700px]/jb:size-11 [&_svg]:size-[18px]',
                  i === at
                    ? 'jb-main outline outline-4 outline-[color-mix(in_srgb,var(--jm)_16%,var(--sc-color-bg))]'
                    : i < at
                      ? 'border border-success/40 bg-[color-mix(in_srgb,var(--sc-color-success)_14%,var(--sc-color-surface))] text-success'
                      : 'border border-border bg-surface text-text-muted',
                )}
              >
                {i < at ? <Check strokeWidth={2.6} aria-hidden /> : <s.icon aria-hidden />}
              </span>
              <span
                className={cn(
                  'hidden max-w-full truncate px-1 text-[14px] @min-[700px]/jb:block',
                  i === at ? 'font-bold text-text' : 'font-medium text-text-muted',
                )}
              >
                {s.label}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[14.5px] font-bold text-[color:var(--jm-ink)] @min-[700px]/jb:hidden">
        Step {at + 1} of {steps.length}: {steps[at]!.label}
      </p>
    </div>
  );
}

/** A round icon in the colours of the side one is on. */
export const RoundIcon = ({ icon: Icon, className }: { icon: LucideIcon; className?: string }) => (
  <span
    className={cn(
      'grid size-14 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--jm)_11%,transparent)] text-[color:var(--jm-ink)]',
      className,
    )}
  >
    <Icon className="size-[46%]" aria-hidden />
  </span>
);

/** Nothing here yet, and what to do about it. */
export function Nothing({
  icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn(card, 'flex flex-col items-center gap-2 px-5 py-10 text-center')}>
      <RoundIcon icon={icon} className="mb-1 size-16" />
      <h3 className="font-display text-[22px] font-extrabold text-text">{title}</h3>
      <p className="max-w-[46ch] text-[16px] text-text-muted">{text}</p>
      {children ? <div className="mt-2 flex flex-wrap justify-center gap-2">{children}</div> : null}
    </div>
  );
}

/** Something worked out. */
export const Tick = () => (
  <span className="jb-main jb-pop grid size-[84px] place-items-center rounded-full">
    <Check className="size-10" strokeWidth={2.8} aria-hidden />
  </span>
);

/** A number; with `onClick` it filters the list under it. */
export function NumberTile({
  n,
  label,
  color,
  icon: Icon,
  on,
  onClick,
}: {
  n: number;
  label: string;
  color: string;
  icon: LucideIcon;
  on?: boolean;
  onClick?: () => void;
}) {
  const Of = onClick ? 'button' : 'div';
  return (
    <Of
      {...(onClick ? { type: 'button' as const, onClick, 'aria-pressed': !!on } : {})}
      style={{ '--c': color, '--c2': color } as React.CSSProperties}
      className={cn(
        'jb-card grid min-w-0 grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 rounded-[22px] border px-3.5 py-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        on ? 'jb-main border-transparent' : 'border-border bg-surface text-text',
        onClick && !on && 'hover:border-[var(--c)]',
      )}
    >
      <span
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-full',
          on ? 'bg-white/20' : 'jb-soft',
        )}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 font-display text-[26px] font-black leading-none tabular-nums">
        {n.toLocaleString()}
      </span>
      <span className={cn('col-span-2 text-[14px] leading-tight', !on && 'text-text-muted')}>
        {label}
      </span>
    </Of>
  );
}
export const TILES =
  'grid grid-cols-2 gap-2.5 @min-[560px]/jb:grid-cols-4 @min-[920px]/jb:grid-cols-7 @max-[920px]/jb:[&>:last-child:nth-child(odd)]:col-span-2';

export const mainBtn =
  'jb-main inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:pointer-events-none disabled:opacity-60 [&_svg]:size-[18px] [&_svg]:shrink-0';
export const sideBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border-strong bg-surface px-4 text-[15px] font-semibold text-text transition-colors hover:border-[var(--jm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-60 [&_svg]:size-[18px] [&_svg]:shrink-0';
/** On a coloured field. */
export const whiteBtn =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-5 text-[15px] font-bold text-[#16213f] transition-colors hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#1d3a9e] [&_svg]:size-[18px]';
export const card = 'jb-card rounded-3xl border border-border bg-surface';

// ─── fields ──────────────────────────────────────────────────────────────────

export const field =
  'min-h-12 w-full min-w-0 rounded-2xl border border-border-strong bg-surface px-3.5 text-[15px] font-normal text-text placeholder:text-text-subtle transition-[border-color,box-shadow] focus-visible:border-[var(--jm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-danger';

export function Line({
  id,
  label,
  needed,
  hint,
  error,
  wide,
  children,
}: {
  id: string;
  label: string;
  needed?: boolean;
  hint?: string;
  error?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn('flex min-w-0 flex-col gap-1.5', wide && '@min-[560px]/jb:col-span-2')}
      data-field={id}
      data-bad={error ? '' : undefined}
    >
      <label htmlFor={`job-${id}`} className="text-[14.5px] font-bold text-text">
        {label}
        {needed ? (
          <span className="ms-1 text-danger" aria-label="needed">
            *
          </span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p id={`job-${id}-error`} role="alert" className="text-[14px] font-semibold text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[13.5px] text-text-muted">{hint}</p>
      ) : null}
    </div>
  );
}
export const wire = (id: string, error?: string) => ({
  id: `job-${id}`,
  'data-testid': `job-${id}`,
  'aria-invalid': error ? (true as const) : undefined,
  'aria-describedby': error ? `job-${id}-error` : undefined,
});

export function PickOne({
  from,
  value,
  onChange,
  empty = 'Choose…',
  className,
  ...rest
}: {
  from: Record<string, string> | readonly string[];
  value: string;
  onChange: (v: string) => void;
  /** null: something is always chosen. */
  empty?: string | null;
} & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value'>) {
  const list = Array.isArray(from)
    ? (from as readonly string[]).map((v) => [v, v] as const)
    : Object.entries(from as Record<string, string>);
  return (
    <select
      {...rest}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(field, 'cursor-pointer', className)}
    >
      {empty === null ? null : <option value="">{empty}</option>}
      {list.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

const chip =
  'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4';
/** Several of a list, one tap each. */
export function Chips<K extends string>({
  from,
  value,
  onChange,
  label,
  one,
}: {
  from: Record<K, string>;
  value: K[];
  onChange: (v: K[]) => void;
  label: string;
  one?: boolean;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {(Object.keys(from) as K[]).map((k) => {
        const on = value.includes(k);
        return (
          <button
            key={k}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== k) : one ? [k] : [...value, k])}
            className={cn(
              chip,
              on
                ? 'jb-main border-transparent'
                : 'border-border-strong bg-surface text-text hover:border-[var(--jm)]',
            )}
          >
            {on ? <Check aria-hidden /> : null}
            {from[k]}
          </button>
        );
      })}
    </div>
  );
}

/** Words of one's own: Enter or a comma adds one. */
export function Tags({
  id,
  value,
  onChange,
  max,
  placeholder,
  error,
}: {
  id: string;
  value: string[];
  onChange: (v: string[]) => void;
  max: number;
  placeholder?: string;
  error?: string;
}) {
  const [text, setText] = React.useState('');
  const add = (raw: string) => {
    const next = raw
      .split(/[,\n]/)
      .map((x) => x.trim().slice(0, 80))
      .filter(Boolean);
    const seen = new Set(value.map((x) => x.toLowerCase()));
    const fresh = next.filter((x) => !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()));
    if (fresh.length) onChange([...value, ...fresh].slice(0, max));
    setText('');
  };
  return (
    <div className="flex flex-col gap-2">
      {value.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((v) => (
            <li
              key={v}
              className="inline-flex min-h-9 max-w-full items-center rounded-lg bg-surface-sunken ps-3 text-[14px] font-semibold text-text"
            >
              <span className="min-w-0 truncate">{v}</span>
              <button
                type="button"
                aria-label={`Take ${v} away`}
                onClick={() => onChange(value.filter((x) => x !== v))}
                className="grid size-9 place-items-center rounded-lg text-text-muted hover:text-danger"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <input
          {...wire(id, error)}
          value={text}
          placeholder={value.length >= max ? 'That is enough' : placeholder}
          disabled={value.length >= max}
          onChange={(e) =>
            e.target.value.includes(',') ? add(e.target.value) : setText(e.target.value)
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(text);
            }
          }}
          onBlur={() => add(text)}
          className={field}
        />
        <button
          type="button"
          aria-label="Add it"
          onClick={() => add(text)}
          className={cn(sideBtn, 'w-12 shrink-0 px-0')}
        >
          <Plus aria-hidden />
        </button>
      </div>
    </div>
  );
}
