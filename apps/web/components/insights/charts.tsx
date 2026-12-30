'use client';
import * as React from 'react';
import { smoothPath } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { prefersReducedMotion } from '@/lib/motion-pref';

/**
 * Small SVG charts for Analytics & Insights: theme-aware (CSS variables), responsive, and
 * every point readable by hover or keyboard (exact numbers in a tooltip), with a table
 * fallback for screen readers.
 */

const nf = new Intl.NumberFormat();
export const fmtNum = (n: number) => nf.format(Math.round(n * 10) / 10);

/** Chart colours, told apart by colour-blind readers in this order (globals.css). */
export const SERIES_COLORS = [
  'var(--sc-viz-1)',
  'var(--sc-viz-2)',
  'var(--sc-viz-3)',
  'var(--sc-viz-4)',
  'var(--sc-viz-5)',
  'var(--sc-viz-6)',
];

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = React.useRef<T>(null);
  const [w, setW] = React.useState(600);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(160, e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function niceMax(n: number) {
  // Four steps, each a whole number, so a count's axis never reads 1.3 or 3.8.
  if (n <= 40) return Math.max(1, Math.ceil(n / 4)) * 4;
  const p = 10 ** Math.floor(Math.log10(n / 4));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((x) => x * p * 4 >= n)! * p * 4;
}

export interface Series {
  label: string;
  values: number[];
  color?: string;
  /** A dashed comparison line (the previous period). */
  dashed?: boolean;
  /** Filled area under the line. */
  area?: boolean;
}

/** Line/area chart with a hover crosshair and tooltip. */
export function TrendChart({
  labels,
  series,
  height = 240,
  formatLabel = (s) => s,
  formatValue = fmtNum,
  onPick,
  smooth = false,
  testId,
}: {
  labels: string[];
  series: Series[];
  height?: number;
  formatLabel?: (s: string, i: number) => string;
  formatValue?: (n: number) => string;
  /** Clicking a point (or Enter on it) opens it. */
  onPick?: (i: number) => void;
  /** Curves through the points, with a beat on the latest one. */
  smooth?: boolean;
  testId?: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = React.useState<number | null>(null);
  const id = React.useId().replace(/:/g, '');
  const padL = 48;
  const padR = 12;
  const padT = 12;
  const padB = 26;
  const iw = width - padL - padR;
  const ih = height - padT - padB;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const n = Math.max(1, labels.length);
  const x = (i: number) => padL + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => padT + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const labelIdx =
    n <= 8
      ? labels.map((_, i) => i)
      : [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round((3 * (n - 1)) / 4), n - 1];

  const pointAt = (e: React.MouseEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const i = n === 1 ? 0 : Math.round(((px - padL) / iw) * (n - 1));
    return Math.max(0, Math.min(n - 1, i));
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => setHover(pointAt(e));
  // A finger has no hover: the first tap reads a point, a second on the same one opens it.
  const reading = React.useRef(false);

  return (
    <div ref={ref} className="relative w-full" data-testid={testId}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={series.map((s) => s.label).join(', ')}
        tabIndex={0}
        onPointerDown={(e) => {
          reading.current = e.pointerType === 'touch' && hover !== pointAt(e);
          setHover(pointAt(e));
        }}
        onPointerMove={onMove}
        onPointerLeave={(e) => e.pointerType !== 'touch' && setHover(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
          if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? n) - 1));
          if (e.key === 'Enter' && hover !== null) onPick?.(hover);
        }}
        onClick={(e) => !reading.current && onPick?.(pointAt(e))}
        className={cn(
          'block touch-pan-y rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent',
          onPick && 'cursor-pointer',
        )}
      >
        <defs>
          {series.map((s, si) => (
            <linearGradient key={si} id={`${id}-g${si}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={s.color ?? SERIES_COLORS[si]} stopOpacity={0.35} />
              <stop offset="100%" stopColor={s.color ?? SERIES_COLORS[si]} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={padL}
              x2={width - padR}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--sc-color-border)"
              strokeDasharray={t ? '3 4' : undefined}
            />
            <text
              x={padL - 6}
              y={y(t) + 3}
              textAnchor="end"
              className="fill-text-subtle text-[10px] tabular-nums"
            >
              {formatValue(t)}
            </text>
          </g>
        ))}
        {series.map((s, si) => {
          const color = s.color ?? SERIES_COLORS[si];
          if (!s.values.length) return null;
          const pts = s.values.map((v, i) => [x(i), y(v)] as [number, number]);
          const line = smooth ? smoothPath(pts) : `M${pts.join(' L')}`;
          const end = pts.at(-1)!;
          return (
            <g key={si}>
              {s.area ? (
                <path
                  d={`${line} L${end[0]},${y(0)} L${x(0)},${y(0)} Z`}
                  fill={`url(#${id}-g${si})`}
                  className="animate-[sc-fade-in_600ms_ease-out]"
                />
              ) : null}
              <path
                d={line}
                fill="none"
                stroke={color}
                strokeWidth={s.dashed ? 1.5 : smooth ? 3 : 2.25}
                strokeDasharray={s.dashed ? '5 5' : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={s.dashed ? 0.7 : 1}
                pathLength={s.dashed ? undefined : 1}
                className={s.dashed ? undefined : 'sc-insight-draw'}
              />
              {smooth && !s.dashed ? (
                <>
                  <circle className="sc-chart-end" cx={end[0]} cy={end[1]} r={5} fill={color} />
                  <circle
                    cx={end[0]}
                    cy={end[1]}
                    r={4.5}
                    fill={color}
                    stroke="var(--sc-color-surface)"
                    strokeWidth={2}
                  />
                </>
              ) : null}
            </g>
          );
        })}
        {labelIdx.map((i) => (
          <text
            key={i}
            x={x(i)}
            y={height - 8}
            textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
            className="fill-text-subtle text-[10px]"
          >
            {formatLabel(labels[i] ?? '', i)}
          </text>
        ))}
        {hover !== null ? (
          <g>
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={padT}
              y2={padT + ih}
              stroke="var(--sc-color-border-strong)"
            />
            {series.map((s, si) =>
              s.values[hover] !== undefined ? (
                <circle
                  key={si}
                  cx={x(hover)}
                  cy={y(s.values[hover]!)}
                  r={4}
                  fill="var(--sc-color-surface)"
                  stroke={s.color ?? SERIES_COLORS[si]}
                  strokeWidth={2}
                />
              ) : null,
            )}
          </g>
        ) : null}
      </svg>
      {hover !== null ? (
        <div
          role="status"
          className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-lg border border-border bg-surface-raised/95 px-3 py-2 text-meta shadow-lg backdrop-blur"
          style={{
            left: Math.min(Math.max(0, x(hover) + 12), width - 170),
          }}
        >
          <p className="mb-1 font-medium text-text">{formatLabel(labels[hover] ?? '', hover)}</p>
          {series.map((s, si) => (
            <p key={si} className="flex items-center justify-between gap-3 text-text-muted">
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block size-2 rounded-full"
                  style={{ background: s.color ?? SERIES_COLORS[si] }}
                />
                {s.label}
              </span>
              <span className="tabular-nums text-text">
                {s.values[hover] === undefined ? '–' : formatValue(s.values[hover]!)}
              </span>
            </p>
          ))}
        </div>
      ) : null}
      <table className="sr-only">
        <thead>
          <tr>
            <th>Date</th>
            {series.map((s) => (
              <th key={s.label}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((l, i) => (
            <tr key={l + i}>
              <td>{formatLabel(l, i)}</td>
              {series.map((s) => (
                <td key={s.label}>{s.values[i] ?? ''}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Bars with hover values: grouped, diverging (negative values) or stacked. */
export function BarChart({
  labels,
  series,
  height = 220,
  formatLabel = (s) => s,
  formatValue = fmtNum,
  stacked = false,
  onPick,
}: {
  labels: string[];
  series: Series[];
  height?: number;
  formatLabel?: (s: string, i: number) => string;
  formatValue?: (n: number) => string;
  stacked?: boolean;
  onPick?: (i: number) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = React.useState<number | null>(null);
  const padL = 40;
  const padT = 10;
  const padB = 24;
  const iw = width - padL - 8;
  const ih = height - padT - padB;
  const all = stacked
    ? labels.map((_, i) => series.reduce((t, s) => t + (s.values[i] ?? 0), 0))
    : series.flatMap((s) => s.values);
  const maxPos = niceMax(Math.max(1, ...all));
  const minNeg = Math.min(0, ...all);
  const neg = minNeg < 0 ? niceMax(-minNeg) : 0;
  const total = maxPos + neg;
  const zero = padT + (maxPos / total) * ih;
  const n = Math.max(1, labels.length);
  const slot = iw / n;
  const across = stacked ? 1 : series.length;
  const bw = Math.max(2, Math.min(22, (slot * 0.7) / across));
  const labelIdx = n <= 12 ? labels.map((_, i) => i) : [0, Math.floor(n / 2), n - 1];
  return (
    <div ref={ref} className="relative w-full">
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={series.map((s) => s.label).join(', ')}
        className="block"
      >
        <line x1={padL} x2={width - 8} y1={zero} y2={zero} stroke="var(--sc-color-border-strong)" />
        <text x={padL - 6} y={padT + 8} textAnchor="end" className="fill-text-subtle text-[10px]">
          {formatValue(maxPos)}
        </text>
        {neg ? (
          <text
            x={padL - 6}
            y={padT + ih}
            textAnchor="end"
            className="fill-text-subtle text-[10px]"
          >
            -{fmtNum(neg)}
          </text>
        ) : null}
        {labels.map((l, i) => (
          <g
            key={l + i}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
            onClick={() => onPick?.(i)}
            className={onPick && 'cursor-pointer'}
          >
            <rect
              x={padL + i * slot}
              y={padT}
              width={slot}
              height={ih}
              fill={hover === i ? 'var(--sc-color-surface-raised)' : 'transparent'}
            />
            {series.map((s, si) => {
              const v = s.values[i] ?? 0;
              const h = (Math.abs(v) / total) * ih;
              const bx = padL + i * slot + (slot - bw * across) / 2 + (stacked ? 0 : si * bw);
              const under = stacked
                ? (series.slice(0, si).reduce((t, x) => t + (x.values[i] ?? 0), 0) / total) * ih
                : 0;
              // A sliver of surface between stacked parts keeps them apart without colour.
              const gap = stacked && under && h > 3 ? 1.5 : 0;
              return (
                <rect
                  key={si}
                  x={bx}
                  y={v >= 0 ? zero - h - under : zero}
                  width={bw - 1}
                  height={Math.max(v ? 1.5 : 0, h - gap)}
                  rx={Math.min(3, bw / 3)}
                  fill={s.color ?? SERIES_COLORS[si]}
                  data-down={v < 0 ? '' : undefined}
                  style={{ ['--i' as string]: i }}
                  className="sc-chart-bar origin-bottom animate-[sc-fade-in_500ms_ease-out]"
                />
              );
            })}
          </g>
        ))}
        {labelIdx.map((i) => (
          <text
            key={i}
            // The last label ends at the edge, so a long one isn't cut off.
            x={i === n - 1 && n > 12 ? width - 4 : padL + i * slot + slot / 2}
            y={height - 6}
            textAnchor={i === n - 1 && n > 12 ? 'end' : 'middle'}
            className="fill-text-subtle text-[10px]"
          >
            {formatLabel(labels[i] ?? '', i)}
          </text>
        ))}
      </svg>
      {hover !== null ? (
        <div
          role="status"
          className="pointer-events-none absolute top-1 z-10 min-w-32 rounded-lg border border-border bg-surface-raised/95 px-3 py-2 text-meta shadow-lg"
          style={{ left: Math.min(padL + hover * slot + slot, width - 150) }}
        >
          <p className="mb-1 font-medium text-text">{formatLabel(labels[hover] ?? '', hover)}</p>
          {series.map((s, si) => (
            <p key={si} className="flex items-center justify-between gap-3 text-text-muted">
              <span className="flex items-center gap-1.5">
                <span
                  className="size-2 rounded-full"
                  style={{ background: s.color ?? SERIES_COLORS[si] }}
                />
                {s.label}
              </span>
              <span className="tabular-nums text-text">{formatValue(s.values[hover] ?? 0)}</span>
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Donut with a centre total; slices are hoverable and listed beside it. */
export function Donut({
  items,
  size = 168,
  centerLabel,
}: {
  items: { label: string; value: number; color?: string }[];
  size?: number;
  centerLabel: string;
}) {
  const [hover, setHover] = React.useState<number | null>(null);
  const total = items.reduce((t, i) => t + Math.max(0, i.value), 0);
  const r = size / 2 - 12;
  const c = 2 * Math.PI * r;
  let acc = 0;
  const shown = hover !== null ? items[hover] : null;
  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={centerLabel}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--sc-color-surface-sunken)"
          strokeWidth={18}
        />
        {total
          ? items.map((it, i) => {
              const len = (Math.max(0, it.value) / total) * c;
              const off = acc;
              acc += len;
              return (
                <circle
                  key={it.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={it.color ?? SERIES_COLORS[i % SERIES_COLORS.length]}
                  strokeWidth={hover === i ? 22 : 18}
                  strokeDasharray={`${Math.max(0, len - 2)} ${c}`}
                  strokeDashoffset={-off}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  onPointerEnter={() => setHover(i)}
                  onPointerLeave={() => setHover(null)}
                  className="sc-chart-slice transition-[stroke-width] duration-200"
                />
              );
            })
          : null}
        <text
          x="50%"
          y="47%"
          textAnchor="middle"
          className="fill-text font-display text-[22px] font-extrabold tabular-nums"
        >
          {fmtNum(shown ? shown.value : total)}
        </text>
        <text x="50%" y="60%" textAnchor="middle" className="fill-text-subtle text-[11px]">
          {shown ? shown.label : centerLabel}
        </text>
      </svg>
      <ul className="min-w-40 flex-1 space-y-1.5 text-meta">
        {items.map((it, i) => (
          <li
            key={it.label}
            className={cn(
              'flex items-center justify-between gap-3 rounded-md px-2 py-1',
              hover === i && 'bg-surface-raised',
            )}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
          >
            <span className="flex items-center gap-2 text-text-muted">
              <span
                className="size-2.5 rounded-sm"
                style={{ background: it.color ?? SERIES_COLORS[i % SERIES_COLORS.length] }}
              />
              {it.label}
            </span>
            <span className="tabular-nums text-text">
              {fmtNum(it.value)}
              <span className="ml-1.5 text-text-subtle">
                {total ? Math.round((it.value / total) * 100) : 0}%
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal bars with labels, for countries, cities and segments. */
export function HBars({
  items,
  color = 'var(--sc-color-accent)',
  suffix,
  formatValue = fmtNum,
}: {
  items: { key: string; label: React.ReactNode; value: number; note?: string }[];
  color?: string;
  suffix?: (v: number) => string;
  formatValue?: (n: number) => string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-2.5">
      {items.map((it) => (
        <li key={it.key} className="text-meta">
          <div className="mb-1 flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-text">{it.label}</span>
            <span className="shrink-0 tabular-nums text-text-muted">
              {formatValue(it.value)}
              {suffix ? <span className="ml-1 text-text-subtle">{suffix(it.value)}</span> : null}
              {it.note ? <span className="ml-1 text-text-subtle">{it.note}</span> : null}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-sunken">
            <div
              className="sc-fill h-full rounded-full transition-[width] duration-700 ease-out"
              style={{ width: `${(it.value / max) * 100}%`, background: color }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A tiny line for KPI cards. */
export function Sparkline({
  values,
  color = 'var(--sc-color-accent)',
}: {
  values: number[];
  color?: string;
}) {
  const w = 96;
  const h = 28;
  if (values.length < 2) return <svg width={w} height={h} aria-hidden />;
  const max = Math.max(1, ...values);
  const min = Math.min(...values);
  const span = Math.max(1, max - min);
  const pts = values.map(
    (v, i) => `${(i / (values.length - 1)) * w},${h - 2 - ((v - min) / span) * (h - 4)}`,
  );
  return (
    <svg width={w} height={h} aria-hidden className="overflow-visible">
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Weekday × hour activity grid. */
export function HourHeatmap({ grid, noun = 'interactions' }: { grid: number[][]; noun?: string }) {
  const max = Math.max(1, ...grid.flat());
  const [hover, setHover] = React.useState<[number, number] | null>(null);
  return (
    <div
      className="overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-accent"
      tabIndex={0}
      role="group"
      aria-label="Chart, scrolls sideways on a narrow screen"
    >
      <div className="inline-grid w-full min-w-[440px] grid-cols-[36px_repeat(24,minmax(12px,1fr))] gap-[3px] text-[10px] text-text-subtle">
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className="text-center">
            {h % 3 === 0 ? h : ''}
          </span>
        ))}
        {grid.map((row, d) => (
          <React.Fragment key={d}>
            <span className="self-center">{DAYS[d]}</span>
            {row.map((v, h) => (
              <span
                key={h}
                title={`${DAYS[d]} ${h}:00 · ${v}`}
                onPointerEnter={() => setHover([d, h])}
                onPointerLeave={() => setHover(null)}
                className="sc-chart-cell aspect-square rounded-[4px] transition-transform hover:scale-110"
                style={{
                  ['--i' as string]: h + d,
                  background: v
                    ? `color-mix(in oklab, var(--sc-color-accent) ${15 + (v / max) * 85}%, transparent)`
                    : 'var(--sc-color-surface-sunken)',
                }}
              />
            ))}
          </React.Fragment>
        ))}
      </div>
      <p className="mt-2 text-meta text-text-muted" role="status">
        {hover
          ? `${DAYS[hover[0]]} ${String(hover[1]).padStart(2, '0')}:00–${String(hover[1] + 1).padStart(2, '0')}:00 · ${grid[hover[0]]![hover[1]]} ${noun}`
          : 'Point at a square to read it.'}
      </p>
    </div>
  );
}

/** One square per day, a column per week (up to a year). Clicking a day opens it. */
export function CalendarGrid({
  days,
  noun,
  onPick,
}: {
  days: { day: string; value: number }[];
  noun: string;
  onPick?: (day: string) => void;
}) {
  const [hover, setHover] = React.useState<string | null>(null);
  const scroller = React.useRef<HTMLDivElement>(null);
  // The latest weeks are the ones people look for.
  React.useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [days.length]);
  const by = new Map(days.map((d) => [d.day, d.value]));
  const max = Math.max(1, ...days.map((d) => d.value));
  const today = new Date().toLocaleDateString('en-CA');
  const first = days[0]?.day ?? today;
  const at = (day: string, n: number) =>
    new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  // At least half a year, so a new account still reads as a calendar.
  const from = [first, at(today, -181)].sort()[0]!;
  const start = at(from, -new Date(`${from}T00:00:00Z`).getUTCDay());
  const cells: string[] = [];
  for (let d = start; d <= today; d = at(d, 1)) cells.push(d);
  const weeks = Math.ceil(cells.length / 7);
  const text = (d: string) =>
    new Date(`${d}T12:00:00Z`).toLocaleDateString([], {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  return (
    <div>
      <div ref={scroller} className="overflow-x-auto pb-1">
        <div
          className="grid grid-flow-col grid-rows-7 gap-[3px]"
          style={{
            gridTemplateColumns: `repeat(${weeks}, minmax(11px, 1fr))`,
            minWidth: weeks * 14,
          }}
        >
          {cells.map((d) => {
            const v = by.get(d) ?? 0;
            return (
              <button
                key={d}
                type="button"
                aria-label={`${text(d)}: ${fmtNum(v)} ${noun}`}
                tabIndex={v ? 0 : -1}
                onPointerEnter={() => setHover(d)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(d)}
                onClick={() => v && onPick?.(d)}
                className={cn(
                  'aspect-square max-h-5 rounded-[3px] outline-none focus-visible:ring-2 focus-visible:ring-accent',
                  v && onPick ? 'cursor-pointer hover:brightness-110' : 'cursor-default',
                )}
                style={{
                  background: v
                    ? `color-mix(in oklab, var(--sc-color-accent) ${22 + Math.sqrt(v / max) * 78}%, var(--sc-color-surface-sunken))`
                    : 'var(--sc-color-surface-sunken)',
                }}
              />
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-meta text-text-muted" role="status">
        {hover
          ? `${text(hover)} · ${fmtNum(by.get(hover) ?? 0)} ${noun}`
          : `${text(cells[0]!)} to today`}
      </p>
    </div>
  );
}

/** A progress ring with whatever belongs in the middle. */
export function Ring({
  percent,
  size = 88,
  stroke = 9,
  color = 'var(--sc-color-accent)',
  track = 'var(--sc-color-surface-sunken)',
  label,
  children,
}: {
  percent: number;
  size?: number;
  stroke?: number;
  color?: string;
  /** The part of the ring still to fill. */
  track?: string;
  label: string;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const p = Math.min(100, Math.max(0, percent));
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {p > 0 ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${p} 100`}
            className="transition-[stroke-dasharray] duration-700 ease-out"
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children}
      </div>
    </div>
  );
}

/** A number that counts up when it first appears or changes. */
export function AnimatedNumber({
  value,
  format = fmtNum,
}: {
  value: number;
  format?: (n: number) => string;
}) {
  const [shown, setShown] = React.useState(value);
  const from = React.useRef(0);
  React.useEffect(() => {
    const reduce = prefersReducedMotion();
    if (reduce) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 900);
      const eased = 1 - (1 - p) ** 3;
      setShown(a + (value - a) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(Number.isInteger(value) ? Math.round(shown) : shown)}</>;
}
