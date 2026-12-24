'use client';
import * as React from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from 'lucide-react';
import {
  addDays,
  defaultGranularity,
  hubChange,
  hubMetric,
  hubSections,
  hubValueText,
  rollupSeries,
  type HubBreakdown,
  type HubMetricId,
  type HubMetricValue,
  type HubSectionId,
  type HubSide,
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
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <Card className={cn('min-w-0 p-5', className)} data-testid={testId}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="font-display text-h4 text-text">{title}</h2>
          {subtitle ? <p className="text-meta text-text-subtle">{subtitle}</p> : null}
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
      <span className="flex size-11 items-center justify-center rounded-full bg-accent-soft text-accent">
        <Icon className="size-5" />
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

/** One figure. `lead` cards are larger and carry their trend; clicking opens its details. */
export function Metric({
  id,
  v,
  lead,
  color = 'var(--sc-color-accent)',
}: {
  id: HubMetricId;
  v: HubMetricValue;
  lead?: boolean;
  color?: string;
}) {
  const hub = useHub();
  const info = hubMetric(id);
  const spark = v.series && v.series.length > 1 && v.series.some((x) => x);
  return (
    <button
      type="button"
      onClick={() => hub.openMetric(id, v)}
      data-testid={`metric-${id}`}
      className={cn(
        'group relative flex min-w-0 flex-col overflow-hidden text-left outline-none transition duration-200 focus-visible:ring-2 focus-visible:ring-accent',
        lead
          ? 'rounded-2xl border border-border bg-surface p-4 shadow-sm hover:-translate-y-0.5 hover:border-border-strong hover:shadow-lg'
          : 'rounded-xl p-3 hover:bg-surface-raised',
      )}
      style={
        lead
          ? {
              backgroundImage: `linear-gradient(150deg, color-mix(in oklab, ${color} 13%, transparent), transparent 55%)`,
            }
          : undefined
      }
    >
      <span className="flex w-full items-center gap-2 text-meta text-text-muted">
        <span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
        <span className="truncate">{info.label}</span>
      </span>
      <span className="mt-1.5 flex w-full flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={cn('font-display tabular-nums text-text', lead ? 'text-h1' : 'text-h3')}>
          {v.value === null ? (
            '–'
          ) : (
            <AnimatedNumber value={v.value} format={(n) => hubValueText(n, info.unit)} />
          )}
        </span>
        {hub.compare ? <Change id={id} v={v} /> : null}
      </span>
      {lead ? (
        <span className="mt-2 flex h-7 w-full items-end justify-between gap-3">
          <span className="hidden truncate text-meta text-text-subtle sm:block">
            {hub.compare && v.previous !== null
              ? `was ${hubValueText(v.previous, info.unit)}`
              : info.level
                ? 'now'
                : hub.range.label}
          </span>
          {spark ? <Sparkline values={v.series!} color={color} /> : null}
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
  colorOf,
  className,
}: {
  title?: string;
  metrics: readonly HubMetricId[];
  values: Partial<Record<HubMetricId, HubMetricValue>>;
  colorOf?: (id: HubMetricId) => string;
  className?: string;
}) {
  const hub = useHub();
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
    <Card className={cn('min-w-0 p-5', className)} data-testid="trend-panel">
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
                  ? 'border-accent bg-accent-soft text-accent'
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
            <MetricTrend key={id} id={id} v={v} g={g} color={colorOf?.(id)} />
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
