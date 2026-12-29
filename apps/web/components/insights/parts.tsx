'use client';
import { AnimatedLogo } from '../brand';
import * as React from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Minus,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import {
  HUB_UPDATE_LABEL,
  addDays,
  defaultGranularity,
  hubChange,
  hubMetric,
  hubUpdates,
  hubValueText,
  rollupSeries,
  smoothPath,
  type HubBreakdown,
  type HubMetricId,
  type HubMetricValue,
  type HubSectionId,
  type HubSide,
  type HubUpdate,
  type InsightGranularity,
  type ResolvedPeriod,
} from '@sampledge/contracts';
import { Button, Card, Dialog, DialogContent, cn } from '@sampledge/ui';
import {
  AnimatedNumber,
  BarChart,
  Donut,
  HBars,
  SERIES_COLORS,
  Sparkline,
  TrendChart,
  fmtNum,
} from './charts';
import { hubSections } from './here';
import { HUB_ICONS, Look, useOffScreen } from './look';

/** Building blocks every Analytics & Insights section uses (docs/insights.md). */

export const longDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
export function dateLabel(d: string, g: InsightGranularity) {
  const dt = new Date(`${d}T12:00:00Z`);
  if (g === 'month')
    return dt.toLocaleDateString([], { month: 'short', year: '2-digit', timeZone: 'UTC' });
  if (g === 'quarter') return `Q${Math.floor(dt.getUTCMonth() / 3) + 1} ${dt.getUTCFullYear()}`;
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** What the whole screen shares: the period, comparing or not, and how to move around. */
export interface HubNav {
  /** Work or Connect: every figure on screen is this side's. */
  side: HubSide;
  range: ResolvedPeriod;
  compare: boolean;
  go: (section: HubSectionId) => void;
  /** Shows a stretch of days as the period (clicking a point in a chart). */
  zoom: (from: string, to: string) => void;
  openMetric: (id: HubMetricId, value: HubMetricValue) => void;
}
export const HubContext = React.createContext<HubNav | null>(null);
export const useHub = () => React.useContext(HubContext)!;

export function Panel({
  title,
  subtitle,
  action,
  className,
  children,
  testId,
  icon: Icon,
}: {
  title: string;
  icon?: LucideIcon;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
  testId?: string;
}) {
  const [ref, off] = useOffScreen<HTMLDivElement>();
  return (
    <Card
      ref={ref}
      data-off-screen={off}
      className={cn('sc-ins-panel min-w-0 p-5', className)}
      data-testid={testId}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          {Icon ? (
            <span className="sc-ins-vivid flex size-10 shrink-0 items-center justify-center rounded-xl">
              <Icon className="size-5" aria-hidden />
            </span>
          ) : null}
          <div className="min-w-0">
            <h2 className="font-display text-h4 text-text">{title}</h2>
            {subtitle ? <p className="text-meta text-text-subtle">{subtitle}</p> : null}
          </div>
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

export function Empty({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-8 text-center">
      <span className="sc-ins-vivid relative flex size-12 items-center justify-center rounded-2xl shadow-lg">
        <Icon className="size-5" />
        <AnimatedLogo mode="intro" className="sc-sign absolute -bottom-2 -end-3 size-7" />
      </span>
      <p className="text-label text-text">{title}</p>
      <p className="max-w-md text-meta text-text-muted">{text}</p>
      {action}
    </div>
  );
}

/** The change since the period before. No percentage without something to compare with. */
export function Change({ id, v }: { id: HubMetricId; v: HubMetricValue }) {
  const c = hubChange(id, v);
  if (!c) return null;
  const Icon = c.direction === 0 ? Minus : c.direction > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-meta font-medium tabular-nums',
        c.good === null
          ? 'bg-surface-sunken text-text-muted'
          : c.good
            ? 'bg-success/15 text-success'
            : 'bg-danger/15 text-danger',
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {c.text}
      <span className="sr-only"> since the previous period</span>
    </span>
  );
}

/**
 * A change on any background: a white pill, dark green for good news and dark red for bad.
 * `labelled` says which kind it is in words, so colour is never the only sign.
 */
export function ChangePill({ u, labelled }: { u: HubUpdate; labelled?: boolean }) {
  const Icon = { up: ArrowUpRight, down: ArrowDownRight, new: Sparkles, same: Minus }[u.kind];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2 py-0.5 text-meta font-semibold tabular-nums shadow-sm ring-1 ring-black/10',
        u.good === null ? 'text-[#374151]' : u.good ? 'text-[#0B6B3A]' : 'text-[#B3122B]',
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {labelled ? HUB_UPDATE_LABEL[u.kind] : null}
      {labelled && (u.kind === 'new' || u.kind === 'same') ? null : ` ${u.change}`}
      <span className="sr-only"> since the previous period</span>
    </span>
  );
}

/**
 * A leading figure: a strong gradient in its own section's colours, a number that counts up and
 * its real history along the bottom. Clicking opens its details.
 */
export function LeadMetric({
  id,
  v,
  index,
  other,
}: {
  id: HubMetricId;
  v: HubMetricValue;
  index: number;
  /** The second half of the section's colours, for neighbours of the same section. */
  other?: boolean;
}) {
  const hub = useHub();
  const info = hubMetric(id);
  const Icon = HUB_ICONS[info.section];
  const change = hub.compare ? hubUpdates({ [id]: v })[0] : undefined;
  const history = v.series && v.series.filter((x) => x).length > 2 ? v.series : null;
  const [ref, off] = useOffScreen<HTMLButtonElement>();
  return (
    <Look section={info.section} className="min-w-0">
      <button
        ref={ref}
        type="button"
        onClick={() => hub.openMetric(id, v)}
        data-testid={`metric-${id}`}
        data-off-screen={off}
        data-other={other ? '' : undefined}
        style={{ ['--i' as string]: index }}
        className="sc-ins-vivid sc-ins-rise sc-ins-lift sc-ins-sheen relative isolate flex h-full min-h-44 w-full flex-col overflow-hidden rounded-2xl p-4 text-left shadow-md outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
      >
        <span className="sc-ins-orb -right-10 -top-14 size-40" aria-hidden />
        <span className="flex w-full items-center gap-2 text-label">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-black/25">
            <Icon className="size-4" aria-hidden />
          </span>
          <span className="min-w-0 truncate">{info.label}</span>
        </span>
        <span className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span key={v.value} className="sc-ins-bump font-display text-display tabular-nums">
            {v.value === null ? (
              '–'
            ) : (
              <AnimatedNumber value={v.value} format={(n) => hubValueText(n, info.unit)} />
            )}
          </span>
          {change ? <ChangePill u={change} /> : null}
        </span>
        <span className="text-meta">
          {hub.compare && v.previous !== null
            ? `${hubValueText(v.previous, info.unit)} before`
            : info.level || !v.series
              ? 'now'
              : hub.range.label}
        </span>
        {history ? <History values={history} /> : null}
      </button>
    </Look>
  );
}

/** A figure's days as a white curve along the bottom of its tile. */
function History({ values }: { values: number[] }) {
  const top = Math.max(...values);
  const low = Math.min(0, ...values);
  const pts = values.map(
    (v, i) =>
      [(i / (values.length - 1)) * 200, 46 - ((v - low) / (top - low || 1)) * 40] as [
        number,
        number,
      ],
  );
  const line = smoothPath(pts);
  return (
    <svg
      viewBox="0 0 200 48"
      preserveAspectRatio="none"
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-14 w-full"
    >
      <path d={`${line} L200,48 L0,48 Z`} fill="rgb(255 255 255 / 0.16)" />
      <path
        d={line}
        fill="none"
        stroke="rgb(255 255 255 / 0.85)"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** One figure among others; clicking opens its details. */
export function Metric({ id, v }: { id: HubMetricId; v: HubMetricValue }) {
  const hub = useHub();
  const info = hubMetric(id);
  const spark = v.series && v.series.length > 1 && v.series.some((x) => x);
  return (
    <button
      type="button"
      onClick={() => hub.openMetric(id, v)}
      data-testid={`metric-${id}`}
      className="flex min-w-0 flex-col rounded-xl p-3 text-left outline-none transition hover:bg-accent-soft focus-visible:ring-2 focus-visible:ring-accent"
    >
      <span className="w-full truncate text-meta text-text-muted">{info.label}</span>
      <span className="mt-1 flex w-full flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-display text-h3 tabular-nums text-text">
          {v.value === null ? (
            '–'
          ) : (
            <AnimatedNumber value={v.value} format={(n) => hubValueText(n, info.unit)} />
          )}
        </span>
        {hub.compare ? <Change id={id} v={v} /> : null}
      </span>
      {spark ? (
        <span className="mt-1 h-7">
          <Sparkline values={v.series!} />
        </span>
      ) : null}
    </button>
  );
}

export function GranularityPicker({
  value,
  days,
  onChange,
}: {
  value: InsightGranularity;
  days: number;
  onChange: (g: InsightGranularity) => void;
}) {
  // Only sizes that give more than one bar.
  const list = (
    [
      ['day', 'Daily', 1],
      ['week', 'Weekly', 7],
      ['month', 'Monthly', 31],
      ['quarter', 'Quarterly', 92],
    ] as const
  ).filter(([, , n]) => days > n);
  if (list.length < 2) return null;
  return (
    <div
      className="flex rounded-lg bg-surface-sunken p-0.5"
      role="radiogroup"
      aria-label="Group by"
    >
      {list.map(([g, label]) => (
        <button
          key={g}
          role="radio"
          aria-checked={value === g}
          onClick={() => onChange(g)}
          className={cn(
            'rounded-md px-2.5 py-1 text-meta transition',
            value === g ? 'bg-surface text-text shadow-sm' : 'text-text-muted hover:text-text',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const bucketEnd = (points: { date: string }[], i: number, to: string) =>
  points[i + 1] ? addDays(points[i + 1]!.date, -1) : to;

/** One metric over time with the period before as a dashed line. */
export function MetricTrend({
  id,
  v,
  height = 240,
  g,
  color = 'var(--sc-color-accent)',
  onZoom,
}: {
  id: HubMetricId;
  v: HubMetricValue;
  height?: number;
  g: InsightGranularity;
  color?: string;
  onZoom?: () => void;
}) {
  const hub = useHub();
  const info = hubMetric(id);
  const cur = rollupSeries(hub.range.from, v.series!, g, info.level);
  const prev =
    hub.compare && v.previousSeries?.length
      ? rollupSeries(hub.range.compareFrom, v.previousSeries, g, info.level)
      : [];
  return (
    <TrendChart
      smooth
      height={height}
      labels={cur.map((p) => p.date)}
      formatLabel={(l) => dateLabel(l, g)}
      formatValue={(n) => hubValueText(n, info.unit)}
      onPick={
        hub.range.days > 1
          ? (i) => {
              hub.zoom(cur[i]!.date, bucketEnd(cur, i, hub.range.to));
              onZoom?.();
            }
          : undefined
      }
      series={[
        { label: info.label, values: cur.map((p) => p.value), area: true, color },
        ...(prev.length
          ? [
              {
                label: 'Previous period',
                values: prev.slice(0, cur.length).map((p) => p.value),
                dashed: true,
                color: 'var(--sc-color-text-subtle)',
              },
            ]
          : []),
      ]}
    />
  );
}

/** Switch between a few related metrics on one chart. */
export function TrendPanel({
  title,
  metrics,
  values,
  className,
}: {
  title?: string;
  metrics: readonly HubMetricId[];
  values: Partial<Record<HubMetricId, HubMetricValue>>;
  className?: string;
}) {
  const hub = useHub();
  const [ref, off] = useOffScreen<HTMLDivElement>();
  const list = metrics.filter((m) => values[m]?.series);
  const [picked, setPicked] = React.useState<HubMetricId | null>(null);
  const [g, setG] = React.useState<InsightGranularity>(defaultGranularity(hub.range.days));
  React.useEffect(() => setG(defaultGranularity(hub.range.days)), [hub.range.days]);
  const id = picked && list.includes(picked) ? picked : list[0];
  if (!id) return null;
  const v = values[id]!;
  const info = hubMetric(id);
  const empty = !v.series!.some((x) => x) && !(hub.compare && v.previousSeries?.some((x) => x));
  return (
    <Look section={info.section} className={cn('min-w-0', className)}>
      <Card
        ref={ref}
        data-off-screen={off}
        className="sc-ins-panel h-full min-w-0 p-5"
        data-testid="trend-panel"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-meta text-text-subtle">{title ?? info.label}</p>
            <p className="flex items-baseline gap-2">
              <span className="font-display text-h1 tabular-nums text-text">
                {hubValueText(v.value, info.unit)}
              </span>
              {hub.compare ? <Change id={id} v={v} /> : null}
            </p>
          </div>
          <GranularityPicker value={g} days={hub.range.days} onChange={setG} />
        </div>
        {list.length > 1 ? (
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 scroll-fade-x" role="tablist">
            {list.map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={m === id}
                onClick={() => setPicked(m)}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1 text-meta transition',
                  m === id
                    ? 'sc-ins-vivid border-transparent'
                    : 'border-border text-text-muted hover:border-border-strong hover:text-text',
                )}
              >
                {hubMetric(m).label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="mt-4">
          {empty ? (
            <p className="flex h-40 items-center justify-center rounded-xl bg-surface-sunken/60 px-6 text-center text-meta text-text-muted">
              Nothing recorded in this period yet. {info.how}
            </p>
          ) : hub.range.days < 2 ? (
            <HBars
              formatValue={(n) => hubValueText(n, info.unit)}
              items={[
                { key: 'now', label: longDate(hub.range.from), value: v.value ?? 0 },
                ...(hub.compare && v.previous !== null
                  ? [{ key: 'before', label: longDate(hub.range.compareFrom), value: v.previous }]
                  : []),
              ]}
            />
          ) : (
            <>
              <MetricTrend key={id} id={id} v={v} g={g} />
              {hub.compare && v.previousSeries?.length ? (
                <p className="mt-1 flex items-center gap-1.5 text-meta text-text-subtle">
                  <span className="w-5 border-t-2 border-dashed border-text-subtle" aria-hidden />
                  {longDate(hub.range.compareFrom)} to {longDate(hub.range.compareTo)}
                </p>
              ) : null}
            </>
          )}
        </div>
      </Card>
    </Look>
  );
}

/** Several metrics stacked (or side by side) per day, week or month. */
export function BarsPanel({
  title,
  subtitle,
  metrics,
  values,
  stacked,
  className,
}: {
  title: string;
  subtitle?: string;
  metrics: readonly HubMetricId[];
  values: Partial<Record<HubMetricId, HubMetricValue>>;
  stacked?: boolean;
  className?: string;
}) {
  const hub = useHub();
  const g = defaultGranularity(hub.range.days);
  // The colour belongs to the metric, whichever of them have data.
  const list = metrics
    .map((m, i) => ({ m, color: SERIES_COLORS[i % SERIES_COLORS.length]! }))
    .filter(({ m }) => values[m]?.series?.some((x) => x));
  if (!list.length || hub.range.days < 2) return null;
  const series = list.map(({ m, color }) => ({
    label: hubMetric(m).label,
    color,
    points: rollupSeries(hub.range.from, values[m]!.series!, g, hubMetric(m).level),
  }));
  const points = series[0]!.points;
  return (
    <Panel title={title} subtitle={subtitle} className={className}>
      <BarChart
        stacked={stacked}
        labels={points.map((p) => p.date)}
        formatLabel={(l) => dateLabel(l, g)}
        onPick={(i) => hub.zoom(points[i]!.date, bucketEnd(points, i, hub.range.to))}
        series={series.map((s) => ({
          label: s.label,
          color: s.color,
          values: s.points.map((p) => p.value),
        }))}
      />
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-meta text-text-muted">
        {list.map(({ m, color }) => (
          <li key={m} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: color }} />
            {hubMetric(m).label}
            <span className="tabular-nums text-text">
              {hubValueText(values[m]!.value, hubMetric(m).unit)}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Parts of a whole as a donut (few parts) or as bars. */
export function BreakdownPanel({
  b,
  form = 'bars',
  className,
  limit = 8,
}: {
  b: HubBreakdown | undefined;
  form?: 'donut' | 'bars';
  className?: string;
  limit?: number;
}) {
  const items = b?.items.filter((i) => i.count > 0) ?? [];
  if (!b || !items.length) return null;
  const total = items.reduce((n, i) => n + i.count, 0);
  // A donut stays readable with up to six parts: the rest become one.
  const slices =
    items.length > 6
      ? [
          ...items.slice(0, 5),
          { key: 'rest', label: 'Other', count: items.slice(5).reduce((n, i) => n + i.count, 0) },
        ]
      : items;
  return (
    <Panel title={b.title} subtitle={b.note} className={className}>
      {form === 'donut' ? (
        <Donut
          items={slices.map((i) => ({ label: i.label, value: i.count }))}
          centerLabel="in total"
        />
      ) : (
        <HBars
          items={items.slice(0, limit).map((i) => ({ key: i.key, label: i.label, value: i.count }))}
          suffix={
            b.title.startsWith('Average') ? undefined : (n) => `${Math.round((n / total) * 100)}%`
          }
        />
      )}
    </Panel>
  );
}

/** Everything about one figure: chart, best day, comparison and how it is counted. */
export function MetricDialog({
  open,
  onClose,
}: {
  open: { id: HubMetricId; v: HubMetricValue } | null;
  onClose: () => void;
}) {
  const hub = useHub();
  const [g, setG] = React.useState<InsightGranularity>(defaultGranularity(hub.range.days));
  React.useEffect(() => setG(defaultGranularity(hub.range.days)), [hub.range.days, open?.id]);
  if (!open) return null;
  const { id, v } = open;
  const info = hubMetric(id);
  const best =
    v.series && !info.level
      ? v.series.reduce((top, x, i) => (x > v.series![top]! ? i : top), 0)
      : null;
  const place = hubSections(hub.side).find((s) => s.id === info.section);
  const facts: [string, string][] = [
    ['This period', hubValueText(v.value, info.unit)],
    ['Previous period', hubValueText(v.previous, info.unit)],
    ...(v.series && !info.level && hub.range.days > 1
      ? ([
          ['Average a day', hubValueText((v.value ?? 0) / hub.range.days, info.unit)],
          [
            'Best day',
            best !== null && v.series[best]
              ? `${dateLabel(addDays(hub.range.from, best), 'day')}: ${hubValueText(v.series[best]!, info.unit)}`
              : '–',
          ],
        ] as [string, string][])
      : []),
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={info.label}
        description={`${longDate(hub.range.from)} to ${longDate(hub.range.to)}`}
        className="w-[min(760px,calc(100vw-2rem))]"
        data-testid="metric-dialog"
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-baseline gap-2">
              <span className="font-display text-display text-text">
                {hubValueText(v.value, info.unit)}
              </span>
              <Change id={id} v={v} />
            </p>
            {v.series ? (
              <GranularityPicker value={g} days={hub.range.days} onChange={setG} />
            ) : null}
          </div>
          {v.series && hub.range.days > 1 ? (
            <>
              <MetricTrend id={id} v={v} g={g} height={260} onZoom={onClose} />
              <p className="text-meta text-text-subtle">
                Choose a point to look at that {g === 'day' ? 'day' : g} on its own.
              </p>
            </>
          ) : v.value !== null && v.previous !== null ? (
            <HBars
              formatValue={(n) => hubValueText(n, info.unit)}
              items={[
                {
                  key: 'now',
                  label: `${longDate(hub.range.from)} to ${longDate(hub.range.to)}`,
                  value: v.value,
                },
                {
                  key: 'before',
                  label: `${longDate(hub.range.compareFrom)} to ${longDate(hub.range.compareTo)}`,
                  value: v.previous,
                },
              ]}
            />
          ) : null}
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {facts.map(([l, x]) => (
              <div key={l} className="rounded-lg bg-surface-raised p-2.5">
                <dt className="text-meta text-text-subtle">{l}</dt>
                <dd className="text-label tabular-nums text-text">{x}</dd>
              </div>
            ))}
          </dl>
          <div className="rounded-xl border border-border p-3">
            <p className="text-label text-text">How this is counted</p>
            <p className="mt-0.5 text-meta text-text-muted">{info.how}</p>
          </div>
          {place ? (
            <div className="flex justify-end">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose();
                  hub.go(info.section);
                }}
              >
                Open {place.label} <ArrowRight className="size-4" />
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { fmtNum };
