'use client';
import * as React from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  CalendarDays,
  ChartNoAxesCombined,
  Clock,
  CloudOff,
  FileText,
  Hash,
  Hourglass,
  ListChecks,
  Lock,
  MessagesSquare,
  PhoneCall,
  RefreshCw,
  Stamp,
  Trophy,
  Users,
} from 'lucide-react';
import {
  ANALYTICS_RANGES,
  trend,
  type AnalyticsRange,
  type AnalyticsResponse,
} from '@sampledge/contracts';
import { Avatar, Badge, Button, Card, Skeleton, StateView, cn, PersonLink } from '@sampledge/ui';
import { useAnalytics } from '@/lib/analytics';
import type { DirectoryEntry } from '@/lib/engine';
import { avatarOf, nameOf } from './helpers';
import { FeatureHelp } from '../feature-help';
import { AnimatedNumber, BarChart, Donut, Ring, SERIES_COLORS } from '../insights/charts';
import type { ModuleId } from './modules';

const RANGE_LABEL: Record<AnalyticsRange, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
};
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const nf = new Intl.NumberFormat();

const dayLabel = (d: string, long = false) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(long ? { weekday: 'short' } : {}),
    timeZone: 'UTC',
  });

function hours(min: number) {
  if (min < 60) return `${min} min`;
  const h = min / 60;
  return `${h < 10 ? h.toFixed(1) : Math.round(h)} h`;
}

type Day = AnalyticsResponse['daily'][number];
type Figure = Exclude<keyof Day, 'date'>;

/**
 * One look per figure, the same on its card, in the chart and in the table. White text reads at
 * 4.5:1 or better on both ends of every gradient.
 */
const FIGURES: {
  id: Figure;
  label: string;
  /** What it means when only your own activity is shown. */
  mine?: string;
  icon: React.ComponentType<{ className?: string }>;
  from: string;
  to: string;
}[] = [
  { id: 'messages', label: 'Messages', icon: MessagesSquare, from: '#3730A3', to: '#7C3AED' },
  {
    id: 'activePeople',
    label: 'Active people',
    mine: 'Conversations you posted in',
    icon: Users,
    from: '#075985',
    to: '#0E7490',
  },
  { id: 'callMinutes', label: 'Time in calls', icon: PhoneCall, from: '#6B21A8', to: '#C026D3' },
  { id: 'meetings', label: 'Meetings', icon: CalendarDays, from: '#9F1239', to: '#E11D48' },
  { id: 'filesShared', label: 'Files shared', icon: FileText, from: '#7C2D12', to: '#C2410C' },
  {
    id: 'tasksCompleted',
    label: 'Tasks completed',
    icon: ListChecks,
    from: '#14532D',
    to: '#15803D',
  },
  {
    id: 'approvalsDecided',
    label: 'Approvals decided',
    icon: Stamp,
    from: '#134E4A',
    to: '#0F766E',
  },
];
const figureText = (id: Figure, n: number) =>
  id === 'callMinutes' ? hours(Math.round(n)) : nf.format(Math.round(n));

/**
 * Work Analytics (docs/analytics.md): the Work side's own section. Activity over 7, 30 or 90
 * days: messages, people, calls, meetings, files, tasks and approvals. Owners and admins switch
 * between the whole organization and their own activity; everyone else sees their own. Personal
 * and social figures are never here: they are Insights, on the Connect side.
 */
export function AnalyticsScreen({
  me,
  isAdmin,
  directory,
  onOpenConversation,
  onOpenModule,
}: {
  me: string;
  isAdmin: boolean;
  directory: Map<string, DirectoryEntry>;
  onOpenConversation: (id: string) => void;
  onOpenModule: (id: ModuleId) => void;
}) {
  const [range, setRange] = React.useState<AnalyticsRange>('30d');
  const [scope, setScope] = React.useState<'org' | 'me'>(isAdmin ? 'org' : 'me');
  const [figure, setFigure] = React.useState<Figure>('messages');
  const { data, error, loading, online, refresh } = useAnalytics(range, scope);
  const chart = React.useRef<HTMLDivElement>(null);
  const pick = (id: Figure) => {
    setFigure(id);
    chart.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };

  return (
    <main
      className="flex min-w-0 flex-1 flex-col overflow-y-auto pb-16 md:pb-0"
      data-testid="analytics-screen"
    >
      <div className="mx-auto w-full max-w-[1320px] space-y-5 px-4 py-5 sm:px-6">
        <header
          className="relative isolate overflow-hidden rounded-3xl p-5 text-white shadow-lg sm:p-7"
          data-testid="analytics-hero"
        >
          <div className="sc-hero-bg" aria-hidden />
          <div className="flex flex-wrap items-center gap-3">
            <span className="sc-glass-tile flex size-12 shrink-0 items-center justify-center rounded-2xl">
              <ChartNoAxesCombined className="size-6" aria-hidden />
            </span>
            <div className="sc-hero-text min-w-0 flex-1 basis-56">
              <div className="flex min-w-0 items-center gap-2">
                <h1 className="font-display text-h2 text-white">Work Analytics</h1>
                <FeatureHelp id="analytics" />
              </div>
              <p className="text-meta text-white">
                {scope === 'org' ? 'How your organization works' : 'Your own work'}
                {`, ${RANGE_LABEL[range].toLowerCase()}`}
                {data
                  ? `. Updated ${new Date(data.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                  : ''}
              </p>
            </div>
            {!online ? (
              <Badge tone="warning" className="gap-1">
                <CloudOff className="size-3.5" aria-hidden /> Offline: last synced
              </Badge>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              {isAdmin ? (
                <Segmented
                  label="Whose activity"
                  value={scope}
                  onChange={setScope}
                  options={[
                    { value: 'org', label: 'Organization' },
                    { value: 'me', label: 'Just me' },
                  ]}
                />
              ) : null}
              <Segmented
                label="Period"
                value={range}
                onChange={setRange}
                options={ANALYTICS_RANGES.map((x) => ({
                  value: x,
                  label: x.replace('d', ' days'),
                }))}
              />
              <button
                onClick={() => void refresh()}
                disabled={!online || loading}
                aria-label="Refresh"
                className="rounded-lg bg-black/25 p-2 text-white transition hover:bg-black/40 disabled:opacity-60"
              >
                <RefreshCw className={cn('size-4', loading && online && 'animate-spin')} />
              </button>
            </div>
          </div>
          {data ? <Highlights data={data} /> : null}
        </header>

        {!data && error ? (
          <StateView
            state={online ? 'error' : 'offline'}
            title="Work Analytics needs a connection the first time"
            description={error}
            className="py-16"
          />
        ) : null}
        {!data && !error ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="h-36 rounded-2xl" />
            ))}
          </div>
        ) : null}
        {data ? (
          <>
            <section
              aria-label="Totals"
              className="grid grid-cols-2 gap-3 lg:grid-cols-4"
              data-testid="analytics-tiles"
            >
              {FIGURES.map((f, i) => (
                <Tile
                  key={f.id}
                  index={i}
                  label={(scope === 'me' && f.mine) || f.label}
                  icon={f.icon}
                  from={f.from}
                  to={f.to}
                  now={data.totals[f.id]}
                  before={data.previous[f.id]}
                  format={(n) => figureText(f.id, n)}
                  series={data.daily.map((d) => d[f.id])}
                  hint={
                    f.id === 'tasksCompleted'
                      ? `${nf.format(data.totals.tasksCreated)} created`
                      : f.id === 'callMinutes'
                        ? `${nf.format(data.work.calls)} ${data.work.calls === 1 ? 'call' : 'calls'}`
                        : undefined
                  }
                  on={figure === f.id}
                  onPick={() => pick(f.id)}
                />
              ))}
              <Tile
                index={FIGURES.length}
                label="Median time to decide"
                icon={Hourglass}
                from="#1E293B"
                to="#475569"
                now={data.totals.medianApprovalHours}
                format={(n) => `${Math.round(n * 10) / 10} h`}
                hint="From request to decision"
                onPick={() => onOpenModule('approvals')}
              />
            </section>

            <div ref={chart} className="scroll-mt-4">
              <DailyChart
                data={data}
                figure={figure}
                onFigure={setFigure}
                rangeLabel={RANGE_LABEL[range]}
                scope={scope}
              />
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
              <TasksPanel
                data={data}
                className="lg:col-span-2"
                onOpen={() => onOpenModule('tasks')}
              />
              <ApprovalsPanel data={data} onOpen={() => onOpenModule('approvals')} />
            </div>

            <div className="grid gap-5 lg:grid-cols-5">
              <Heatmap data={data} mine={scope === 'me'} className="lg:col-span-3" />
              <KindSplit data={data} className="lg:col-span-2" />
            </div>

            <div className={cn('grid gap-5', scope === 'org' && 'lg:grid-cols-2')}>
              <TopConversations data={data} onOpen={onOpenConversation} />
              {scope === 'org' ? <TopPeople data={data} directory={directory} me={me} /> : null}
            </div>
            <p className="text-meta text-text-subtle">
              Only this workspace’s activity is counted. Your personal and social activity is in
              Connect, under Insights. Deleted messages, system notices and recordings aren’t
              counted. Direct messages are only ever counted together, never named. Times are in
              your time zone ({data.tz}).
            </p>
          </>
        ) : null}
      </div>
    </main>
  );
}

function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-black/25 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'rounded-lg px-3 py-1.5 text-meta font-medium transition',
            value === o.value ? 'bg-white text-[#312E81] shadow' : 'text-white hover:bg-white/15',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** What stands out in the period, in words. Only said when the numbers show it. */
function Highlights({ data }: { data: AnalyticsResponse }) {
  const t = data.totals;
  const best = data.daily.reduce((a, b) => (b.messages > a.messages ? b : a));
  const hour = data.heatmap
    .flatMap((row, d) => row.map((n, h) => ({ d, h, n })))
    .reduce((a, b) => (b.n > a.n ? b : a));
  const worked = data.daily.filter((d) => d.messages || d.tasksCompleted || d.callMinutes).length;
  const top = data.topConversations.find((c) => c.conversationId);
  const items = [
    best.messages
      ? {
          icon: Trophy,
          label: 'Busiest day',
          value: dayLabel(best.date, true),
          note: `${nf.format(best.messages)} messages`,
        }
      : null,
    hour.n
      ? {
          icon: Clock,
          label: 'Peak hour',
          value: `${WEEKDAYS[hour.d]}, ${hourText(hour.h)}`,
          note: `${nf.format(hour.n)} messages`,
        }
      : null,
    top
      ? {
          icon: Hash,
          label: 'Busiest place',
          value: top.name,
          note: `${nf.format(top.messages)} messages`,
        }
      : null,
    {
      icon: CalendarCheck,
      label: 'Active days',
      value: `${worked} of ${data.daily.length}`,
      note: t.messages
        ? `${nf.format(Math.round(t.messages / Math.max(1, worked)))} messages a day`
        : 'Nothing yet',
    },
  ].filter((x) => x !== null);
  return (
    <ul className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="analytics-highlights">
      {items.map((x) => (
        <li key={x.label} className="flex min-w-0 items-center gap-3 rounded-2xl bg-black/25 p-3">
          <x.icon className="size-5 shrink-0 text-white" aria-hidden />
          <span className="min-w-0">
            <span className="block text-meta text-white">{x.label}</span>
            <span className="block truncate font-display text-h4 text-white">{x.value}</span>
            <span className="block truncate text-meta text-white">{x.note}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
const hourText = (h: number) => new Date(2026, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' });

function Tile({
  label,
  icon: Icon,
  from,
  to,
  now,
  before,
  format,
  series,
  hint,
  on = false,
  index,
  onPick,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  from: string;
  to: string;
  now: number | null;
  before?: number;
  format: (n: number) => string;
  series?: number[];
  hint?: string;
  /** Its history is the one in the chart below. */
  on?: boolean;
  index: number;
  onPick: () => void;
}) {
  const pct = now !== null && before !== undefined ? trend(now, before) : null;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={series ? on : undefined}
      className={cn(
        'group relative isolate flex min-h-36 flex-col overflow-hidden rounded-2xl p-4 text-left text-white shadow-md outline-none transition duration-200 hover:-translate-y-0.5 hover:shadow-xl focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg motion-reduce:transform-none',
        on && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
      )}
      style={{
        background: `linear-gradient(135deg, ${from}, ${to})`,
        animation: `sc-fade-in 400ms ease-out ${index * 45}ms both`,
      }}
    >
      <Icon className="absolute -right-3 -top-3 -z-10 size-20 opacity-15 transition-transform duration-300 group-hover:scale-110 motion-reduce:transform-none" />
      <span className="flex items-start gap-2 text-meta font-medium">
        <Icon className="mt-px size-4 shrink-0" /> {label}
      </span>
      <span className="mt-1 font-display text-h1 tabular-nums">
        {now === null ? '–' : <AnimatedNumber value={now} format={format} />}
      </span>
      <span className="mt-auto flex items-end justify-between gap-2 pt-2 text-meta">
        <span className="min-w-0">
          {pct !== null ? (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-black/25 px-2 py-0.5 font-medium tabular-nums">
              {pct === 0 ? null : pct > 0 ? (
                <ArrowUpRight className="size-3.5" aria-hidden />
              ) : (
                <ArrowDownRight className="size-3.5" aria-hidden />
              )}
              {pct > 0 ? '+' : ''}
              {pct}%<span className="sr-only"> since the period before</span>
            </span>
          ) : before === 0 && now ? (
            <span className="rounded-full bg-black/25 px-2 py-0.5 font-medium">New</span>
          ) : null}
          {hint ? <span className="mt-1 block">{hint}</span> : null}
        </span>
        {series?.some((x) => x) ? <Spark values={series} /> : null}
      </span>
    </button>
  );
}

/** The card's own small area chart, in white. Every value is in the chart below. */
function Spark({ values }: { values: number[] }) {
  const w = 88;
  const h = 32;
  const max = Math.max(1, ...values);
  const pts = values.map(
    (v, i) => `${(i / Math.max(1, values.length - 1)) * w},${h - 2 - (v / max) * (h - 5)}`,
  );
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="hidden h-8 w-22 shrink-0 overflow-visible min-[420px]:block"
      aria-hidden
    >
      <polygon points={`0,${h} ${pts.join(' ')} ${w},${h}`} fill="#fff" opacity={0.22} />
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke="#fff"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PanelHead({
  title,
  note,
  action,
}: {
  title: string;
  note?: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-h4 text-text">{title}</h2>
        {note ? <p className="text-meta text-text-subtle">{note}</p> : null}
      </div>
      {action ? (
        <Button variant="ghost" size="sm" onClick={action.onClick}>
          {action.label} <ArrowRight className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}

const Stat = ({ label, value, alert }: { label: string; value: number; alert?: boolean }) => (
  <div className="rounded-xl bg-surface-raised px-3 py-2">
    <dt className="text-meta text-text-subtle">{label}</dt>
    <dd
      className={cn(
        'font-display text-h3 tabular-nums',
        alert && value ? 'text-danger' : 'text-text',
      )}
    >
      {nf.format(value)}
    </dd>
  </div>
);

function TasksPanel({
  data,
  className,
  onOpen,
}: {
  data: AnalyticsResponse;
  className?: string;
  onOpen: () => void;
}) {
  const w = data.work;
  // Ninety days are read by week; shorter periods day by day.
  const step = data.range === '90d' ? 7 : 1;
  const rows: { date: string; created: number; completed: number }[] = [];
  data.daily.forEach((d, i) => {
    if (i % step === 0) rows.push({ date: d.date, created: 0, completed: 0 });
    rows.at(-1)!.created += d.tasksCreated;
    rows.at(-1)!.completed += d.tasksCompleted;
  });
  const any = rows.some((x) => x.created || x.completed);
  return (
    <Card className={cn('min-w-0 p-5', className)} data-testid="analytics-tasks">
      <PanelHead
        title="Tasks created and completed"
        note={step === 7 ? 'Per week' : 'Per day'}
        action={{ label: 'Open Tasks', onClick: onOpen }}
      />
      <div className="flex flex-col gap-5 md:flex-row md:items-center">
        <div className="min-w-0 flex-1">
          {any ? (
            <>
              <BarChart
                height={200}
                labels={rows.map((x) => x.date)}
                formatLabel={(l) => dayLabel(l)}
                series={[
                  { label: 'Created', values: rows.map((x) => x.created), color: SERIES_COLORS[0] },
                  {
                    label: 'Completed',
                    values: rows.map((x) => x.completed),
                    color: SERIES_COLORS[1],
                  },
                ]}
              />
              <ul className="mt-2 flex gap-4 text-meta text-text-muted">
                {[
                  ['Created', data.totals.tasksCreated],
                  ['Completed', data.totals.tasksCompleted],
                ].map(([l, n], i) => (
                  <li key={l} className="flex items-center gap-1.5">
                    <span
                      className="size-2.5 rounded-sm"
                      style={{ background: SERIES_COLORS[i] }}
                    />
                    {l} <span className="tabular-nums text-text">{nf.format(n as number)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="flex h-40 items-center justify-center rounded-xl bg-surface-sunken/60 px-6 text-center text-meta text-text-muted">
              No tasks were created or completed in this period.
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-4 md:w-44 md:flex-col">
          <Ring
            size={112}
            stroke={11}
            color={SERIES_COLORS[1]}
            percent={w.tasksDue ? (w.tasksOnTime / w.tasksDue) * 100 : 0}
            label={
              w.tasksDue
                ? `${w.tasksOnTime} of ${w.tasksDue} tasks with a due date finished on time`
                : 'No finished task had a due date'
            }
          >
            <span className="font-display text-h3 tabular-nums text-text">
              {w.tasksDue ? `${Math.round((w.tasksOnTime / w.tasksDue) * 100)}%` : '–'}
            </span>
            <span className="text-meta text-text-subtle">on time</span>
          </Ring>
          <dl className="grid flex-1 grid-cols-2 gap-2 md:w-full">
            <Stat label="Open now" value={w.tasksOpen} />
            <Stat label="Overdue" value={w.tasksOverdue} alert />
          </dl>
        </div>
      </div>
    </Card>
  );
}

function ApprovalsPanel({ data, onOpen }: { data: AnalyticsResponse; onOpen: () => void }) {
  const w = data.work;
  const decided = w.approved + w.rejected;
  return (
    <Card className="flex min-w-0 flex-col p-5" data-testid="analytics-approvals">
      <PanelHead
        title="Approvals"
        note="Decided in this period"
        action={{ label: 'Open', onClick: onOpen }}
      />
      <div className="flex flex-1 items-center justify-center py-2">
        <Ring
          size={136}
          stroke={13}
          color={SERIES_COLORS[4]}
          percent={decided ? (w.approved / decided) * 100 : 0}
          label={decided ? `${w.approved} of ${decided} approved` : 'Nothing decided'}
        >
          <span className="font-display text-h2 tabular-nums text-text">
            {decided ? `${Math.round((w.approved / decided) * 100)}%` : '–'}
          </span>
          <span className="text-meta text-text-subtle">approved</span>
        </Ring>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Approved" value={w.approved} />
        <Stat label="Rejected" value={w.rejected} />
        <Stat label="Waiting" value={w.approvalsPending} />
      </dl>
    </Card>
  );
}

function DailyChart({
  data,
  figure,
  onFigure,
  rangeLabel,
  scope,
}: {
  data: AnalyticsResponse;
  figure: Figure;
  onFigure: (f: Figure) => void;
  rangeLabel: string;
  scope: 'org' | 'me';
}) {
  const [hover, setHover] = React.useState<number | null>(null);
  const [table, setTable] = React.useState(false);
  const days = data.daily;
  const f = FIGURES.find((x) => x.id === figure)!;
  const nameFor = (x: (typeof FIGURES)[number]) =>
    x.id === 'activePeople' && scope === 'me' ? 'Conversations' : x.label;
  const max = Math.max(1, ...days.map((d) => d[figure]));
  const nice = niceMax(max);
  const ticks = [0, nice / 2, nice];
  const labelEvery = Math.ceil(days.length / 8);
  const h = hover !== null ? days[hover] : null;
  const total = days.reduce((n, d) => n + d[figure], 0);
  const busiest = days.reduce((a, b) => (b[figure] > a[figure] ? b : a));

  return (
    <Card className="p-5" data-testid="analytics-daily">
      <div className="mb-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-h4 text-text">{nameFor(f)} per day</h2>
          <p className="text-meta text-text-subtle">{rangeLabel}</p>
        </div>
        <button
          onClick={() => setTable((v) => !v)}
          aria-pressed={table}
          className="rounded-md px-2.5 py-1 text-meta font-medium text-accent hover:bg-surface-raised"
        >
          {table ? 'Show chart' : 'Show table'}
        </button>
      </div>
      {table ? (
        <div className="max-h-80 overflow-auto">
          <table className="w-full min-w-[720px] text-left text-meta">
            <thead className="sticky top-0 bg-surface text-text-subtle">
              <tr>
                <th className="py-1.5 font-medium">Day</th>
                {FIGURES.map((x) => (
                  <th key={x.id} className="py-1.5 pl-3 text-right font-medium">
                    {nameFor(x)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums text-text">
              {[...days].reverse().map((d) => (
                <tr key={d.date} className="border-t border-border">
                  <td className="py-1.5">{dayLabel(d.date, true)}</td>
                  {FIGURES.map((x) => (
                    <td key={x.id} className="py-1.5 pl-3 text-right">
                      {figureText(x.id, d[x.id])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div
            className="mb-5 flex gap-1.5 overflow-x-auto pb-1 scroll-fade-x"
            role="tablist"
            aria-label="Figure"
          >
            {FIGURES.map((x) => (
              <button
                key={x.id}
                role="tab"
                aria-selected={x.id === figure}
                onClick={() => onFigure(x.id)}
                className={cn(
                  'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-meta transition',
                  x.id === figure
                    ? 'border-transparent text-white'
                    : 'border-border text-text-muted hover:border-border-strong hover:text-text',
                )}
                style={
                  x.id === figure
                    ? { background: `linear-gradient(135deg, ${x.from}, ${x.to})` }
                    : undefined
                }
              >
                <x.icon className="size-3.5" /> {nameFor(x)}
              </button>
            ))}
          </div>
          {!total ? (
            <p className="flex h-56 items-center justify-center rounded-xl bg-surface-sunken/60 text-meta text-text-muted">
              Nothing recorded in this period.
            </p>
          ) : (
            <div className="relative">
              <div className="flex h-60 gap-2">
                <div
                  className="flex w-12 shrink-0 flex-col-reverse justify-between text-right text-meta tabular-nums text-text-subtle"
                  aria-hidden
                >
                  {ticks.map((v) => (
                    <span key={v} className="-my-2 whitespace-nowrap leading-4">
                      {figure === 'callMinutes' ? hours(v) : nf.format(v)}
                    </span>
                  ))}
                </div>
                <div
                  className="relative flex flex-1 items-end border-b border-border"
                  role="img"
                  aria-label={`${nameFor(f)} per day, ${rangeLabel}. Busiest day ${dayLabel(
                    busiest.date,
                    true,
                  )} with ${figureText(figure, busiest[figure])}. Use Show table for every value.`}
                  onMouseLeave={() => setHover(null)}
                >
                  {[0.5, 1].map((y) => (
                    <span
                      key={y}
                      className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border"
                      style={{ bottom: `${y * 100}%` }}
                      aria-hidden
                    />
                  ))}
                  {days.map((d, i) => (
                    <div
                      key={d.date}
                      className="group relative flex h-full flex-1 items-end justify-center px-px"
                      onMouseEnter={() => setHover(i)}
                    >
                      <div
                        className={cn(
                          'w-full max-w-7 rounded-t-[4px] bg-accent transition-all duration-500 ease-out motion-reduce:transition-none',
                          hover !== null && hover !== i && 'opacity-50',
                        )}
                        style={{
                          height: d[figure] ? `max(3px, ${(d[figure] / nice) * 100}%)` : 0,
                        }}
                      />
                    </div>
                  ))}
                  {h ? (
                    <div
                      className="pointer-events-none absolute top-0 z-10 w-max rounded-lg border border-border bg-surface px-3 py-2 text-meta shadow-lg"
                      style={{
                        left: `${((hover! + 0.5) / days.length) * 100}%`,
                        transform: `translateX(${hover! < days.length / 2 ? '12px' : 'calc(-100% - 12px)'})`,
                      }}
                    >
                      <p className="mb-1 font-medium text-text">{dayLabel(h.date, true)}</p>
                      {FIGURES.map((x) => (
                        <p
                          key={x.id}
                          className={cn(
                            'flex justify-between gap-5 tabular-nums',
                            x.id === figure ? 'font-medium text-text' : 'text-text-muted',
                          )}
                        >
                          <span>{nameFor(x)}</span>
                          <span>{figureText(x.id, h[x.id])}</span>
                        </p>
                      ))}
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="relative ml-14 mt-1.5 h-4 text-meta text-text-subtle" aria-hidden>
                {days.map((d, i) =>
                  (days.length - 1 - i) % labelEvery === 0 ? (
                    <span
                      key={d.date}
                      className={cn(
                        'absolute whitespace-nowrap',
                        i === days.length - 1 ? '-translate-x-full' : '-translate-x-1/2',
                      )}
                      style={{
                        left: `${((i + (i === days.length - 1 ? 1 : 0.5)) / days.length) * 100}%`,
                      }}
                    >
                      {dayLabel(d.date)}
                    </span>
                  ) : null,
                )}
              </div>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function niceMax(n: number) {
  const p = 10 ** Math.floor(Math.log10(n));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= n) return Math.max(2, m * p);
  return n;
}

function Heatmap({
  data,
  mine,
  className,
}: {
  data: AnalyticsResponse;
  mine: boolean;
  className?: string;
}) {
  const max = Math.max(1, ...data.heatmap.flat());
  const [hover, setHover] = React.useState<{ d: number; h: number } | null>(null);
  // Monday first reads better for work weeks.
  const order = [1, 2, 3, 4, 5, 6, 0];
  const busiest = data.heatmap
    .flatMap((row, d) => row.map((n, h) => ({ d, h, n })))
    .reduce((a, b) => (b.n > a.n ? b : a));
  return (
    <Card className={cn('p-5', className)} data-testid="analytics-heatmap">
      <h2 className="font-display text-h4 text-text">
        {mine ? 'When you message' : 'When people message'}
      </h2>
      <p className="mb-4 text-meta text-text-subtle">
        {busiest.n
          ? `Busiest: ${WEEKDAYS[busiest.d]} around ${hourText(busiest.h)}`
          : 'No messages in this period'}
      </p>
      <div
        role="img"
        aria-label={`Messages by weekday and hour. ${busiest.n ? `Busiest ${WEEKDAYS[busiest.d]} at ${hourText(busiest.h)} with ${busiest.n}.` : ''}`}
        className="relative"
        onMouseLeave={() => setHover(null)}
      >
        <div className="grid grid-cols-[2.5rem_repeat(24,minmax(0,1fr))] gap-[2px]">
          {order.map((d) => (
            <React.Fragment key={d}>
              <span className="pr-1 text-meta leading-4 text-text-subtle" aria-hidden>
                {WEEKDAYS[d]}
              </span>
              {data.heatmap[d]!.map((n, h) => (
                <span
                  key={h}
                  onMouseEnter={() => setHover({ d, h })}
                  className={cn(
                    'aspect-square min-h-3 rounded-[3px]',
                    n ? 'bg-accent' : 'bg-surface-sunken',
                    hover?.d === d && hover.h === h && 'ring-2 ring-text',
                  )}
                  style={n ? { opacity: 0.18 + 0.82 * (n / max) } : undefined}
                />
              ))}
            </React.Fragment>
          ))}
          <span />
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h} className="text-center text-[10px] text-text-subtle" aria-hidden>
              {h % 6 === 0 ? h : ''}
            </span>
          ))}
        </div>
        <p className="mt-3 h-4 text-meta tabular-nums text-text-muted" aria-live="polite">
          {hover
            ? `${WEEKDAYS[hover.d]} ${hourText(hover.h)}: ${nf.format(data.heatmap[hover.d]![hover.h]!)} messages`
            : 'Stronger colour means more messages. Hover a square for the count.'}
        </p>
      </div>
    </Card>
  );
}

function KindSplit({ data, className }: { data: AnalyticsResponse; className?: string }) {
  const k = data.byKind;
  const items = [
    { label: 'Channels', value: k.channel, color: SERIES_COLORS[0] },
    { label: 'Groups', value: k.group, color: SERIES_COLORS[1] },
    { label: 'Direct messages', value: k.dm, color: SERIES_COLORS[2] },
  ];
  return (
    <Card className={cn('p-5', className)} data-testid="analytics-kinds">
      <PanelHead title="Where conversations happen" note="Share of messages" />
      {items.some((x) => x.value) ? (
        <Donut items={items} centerLabel="messages" />
      ) : (
        <p className="text-meta text-text-muted">No messages in this period.</p>
      )}
    </Card>
  );
}

function TopConversations({
  data,
  onOpen,
}: {
  data: AnalyticsResponse;
  onOpen: (id: string) => void;
}) {
  const max = Math.max(1, ...data.topConversations.map((c) => c.messages));
  return (
    <Card className="p-5" data-testid="analytics-conversations">
      <h2 className="mb-4 font-display text-h4 text-text">Busiest conversations</h2>
      {data.topConversations.length === 0 ? (
        <p className="text-meta text-text-muted">No messages in this period.</p>
      ) : (
        <ul className="space-y-3">
          {data.topConversations.map((c) => {
            const Icon =
              c.kind === 'channel_private'
                ? Lock
                : c.kind === 'channel_public'
                  ? Hash
                  : c.kind === 'group'
                    ? Users
                    : MessagesSquare;
            const body = (
              <>
                <div className="mb-1 flex items-center gap-2">
                  <Icon className="size-4 shrink-0 text-text-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-label text-text">{c.name}</span>
                  <span className="text-meta tabular-nums text-text-muted">
                    {nf.format(c.messages)} · {c.people} {c.people === 1 ? 'person' : 'people'}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                  <div
                    className="sc-fill h-full rounded-full sc-gradient-bar"
                    style={{ width: `${(c.messages / max) * 100}%` }}
                  />
                </div>
              </>
            );
            return (
              <li key={c.conversationId ?? 'dm'}>
                {c.conversationId ? (
                  <button
                    onClick={() => onOpen(c.conversationId!)}
                    className="-mx-2 block w-[calc(100%+1rem)] rounded-md px-2 py-1 text-left hover:bg-surface-raised"
                  >
                    {body}
                  </button>
                ) : (
                  <div className="py-1">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function TopPeople({
  data,
  directory,
  me,
}: {
  data: AnalyticsResponse;
  directory: Map<string, DirectoryEntry>;
  me: string;
}) {
  const max = Math.max(1, ...data.topPeople.map((p) => p.messages));
  return (
    <Card className="p-5" data-testid="analytics-people">
      <h2 className="mb-4 font-display text-h4 text-text">Most active people</h2>
      {data.topPeople.length === 0 ? (
        <p className="text-meta text-text-muted">No messages in this period.</p>
      ) : (
        <ol className="space-y-3">
          {data.topPeople.map((p, i) => (
            <li key={p.userId} className="flex items-center gap-3">
              <span className="w-4 text-meta tabular-nums text-text-subtle">{i + 1}</span>
              <Avatar
                name={nameOf(p.userId, directory)}
                src={avatarOf(p.userId, directory)}
                size="sm"
                userId={p.userId}
              />
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-label text-text">
                    <PersonLink userId={p.userId} name={nameOf(p.userId, directory)} />
                    {p.userId === me ? <span className="text-text-subtle"> (you)</span> : null}
                  </span>
                  <span className="text-meta tabular-nums text-text-muted">
                    {nf.format(p.messages)} messages
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunken">
                  <div
                    className="sc-fill h-full rounded-full sc-gradient-bar"
                    style={{ width: `${(p.messages / max) * 100}%` }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
