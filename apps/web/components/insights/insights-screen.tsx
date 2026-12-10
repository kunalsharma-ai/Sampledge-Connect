'use client';
import * as React from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  CircleHelp,
  CloudOff,
  Crown,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Globe2,
  Heart,
  Lock,
  MessageCircle,
  Minus,
  MousePointerClick,
  RefreshCw,
  Repeat2,
  Sparkles,
  Trophy,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import {
  INSIGHT_DEFINITIONS,
  INSIGHT_PERIODS,
  INSIGHT_PERIOD_LABEL,
  compactNumber,
  defaultGranularity,
  insightChange,
  rollupDays,
  type InsightAchievement,
  type InsightContent,
  type InsightDay,
  type InsightDayMetric,
  type InsightGranularity,
  type InsightPeriod,
  type InsightTotals,
  type InsightsDashboard,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  Skeleton,
  StateView,
  cn,
  useToast,
} from '@sampledge/ui';
import { useNet, useNetwork } from '@/lib/network';
import { useAuth } from '@/lib/auth';
import { AchievementsTimeline } from '../celebrations/achievements';
import type { NetworkLinkStatus } from '@sampledge/contracts';
import {
  useContentInsights,
  useInsights,
  useReportDownload,
  type InsightsSelection,
} from '@/lib/insights';
import { FeatureHelp } from '../feature-help';
import {
  AnimatedNumber,
  BarChart,
  Donut,
  HBars,
  HourHeatmap,
  SERIES_COLORS,
  Sparkline,
  TrendChart,
  fmtNum,
} from './charts';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'audience', label: 'Followers & audience' },
  { id: 'content', label: 'Content' },
  { id: 'profile', label: 'Profile' },
  { id: 'status', label: 'Status' },
  { id: 'achievements', label: 'Achievements' },
] as const;
type Tab = (typeof TABS)[number]['id'];

const METRICS: { id: InsightDayMetric; label: string }[] = [
  { id: 'followers', label: 'Followers' },
  { id: 'impressions', label: 'Impressions' },
  { id: 'engagements', label: 'Engagements' },
  { id: 'profileVisits', label: 'Profile visits' },
  { id: 'statusViews', label: 'Status views' },
  { id: 'reactions', label: 'Likes & reactions' },
];

const pctText = (v: number | null) => (v === null ? '–' : `${v}%`);

function dateLabel(d: string, g: InsightGranularity) {
  const dt = new Date(`${d}T12:00:00Z`);
  if (g === 'month')
    return dt.toLocaleDateString([], { month: 'short', year: '2-digit', timeZone: 'UTC' });
  if (g === 'quarter') return `Q${Math.floor(dt.getUTCMonth() / 3) + 1} ${dt.getUTCFullYear()}`;
  return dt.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' });
}
const longDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/**
 * Analytics & Insights: a person's own performance in SampConnect Network (followers,
 * profile, statuses, posts, audience, achievements), for any period, compared with the one
 * before. Every number comes from recorded activity (docs/insights.md).
 */
/**
 * The same insights in both accounts: a personal session reads its own, a work session reads
 * the SampConnect Network profile it is linked to. A work account that has not joined yet gets
 * one button to join (nothing is counted for a profile that does not exist).
 */
export function InsightsScreen({ workSpace = false }: { workSpace?: boolean }) {
  const auth = useAuth();
  const link = useNet<NetworkLinkStatus>(workSpace ? '/v1/network/link' : null, ['profile']);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  if (!workSpace || link.data?.linked) return <InsightsDashboardScreen />;
  return (
    <main
      className="flex min-w-0 flex-1 items-center justify-center overflow-y-auto p-6"
      data-testid="insights-join"
    >
      <div className="w-full max-w-lg rounded-3xl border border-border bg-surface p-8 text-center shadow-lg">
        <span className="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-accent-2 text-accent-fg shadow-md">
          <BarChart3 className="size-7" aria-hidden />
        </span>
        <h1 className="font-display text-h3 text-text">Analytics & Insights</h1>
        {!link.data ? (
          <p className="mt-2 text-body text-text-subtle">
            {link.loading
              ? 'Checking your account…'
              : 'Couldn’t check your account. Try again when you’re online.'}
          </p>
        ) : !link.data.allowed ? (
          <p className="mt-2 text-body text-text-subtle">
            {link.data.reason ?? 'SampConnect Network is turned off for your organization.'}
          </p>
        ) : (
          <>
            <p className="mt-2 text-body text-text-subtle">
              Your followers, profile visits, status views and post reach are counted on your
              SampConnect Network profile, and show here and in your personal space. Join the
              network to start seeing them.
            </p>
            {error ? <p className="mt-3 text-meta text-danger">{error}</p> : null}
            <Button
              className="mt-5"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  // Joining opens your personal space; insights show here from then on too.
                  await auth.enterNetwork();
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Joining…' : 'Join SampConnect Network'}
            </Button>
          </>
        )}
      </div>
    </main>
  );
}

function InsightsDashboardScreen() {
  const [sel, setSel] = React.useState<InsightsSelection>({ period: 'last_30_days' });
  const [tab, setTab] = React.useState<Tab>('overview');
  const [help, setHelp] = React.useState(false);
  const [openContent, setOpenContent] = React.useState<InsightContent | null>(null);
  const { data, loading, reload } = useInsights(sel);
  const { online } = useNetwork();

  return (
    <main
      className="flex min-w-0 flex-1 flex-col overflow-y-auto pb-16 md:pb-0"
      data-testid="insights-screen"
    >
      <header className="sticky top-0 z-20 shrink-0 border-b border-border bg-surface/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-3 px-4 pt-4 sm:px-6">
          <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent-2 text-accent-fg shadow-md">
            <BarChart3 className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-h3 text-text">Analytics & Insights</h1>
              <FeatureHelp id="insights" />
            </div>
            <p className="text-meta text-text-subtle">
              {data
                ? `${longDate(data.range.from)} – ${longDate(data.range.to)} · vs ${longDate(data.range.compareFrom)} – ${longDate(data.range.compareTo)} · updated ${new Date(data.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                : 'Your followers, reach and engagement'}
            </p>
          </div>
          {!online ? (
            <Badge tone="warning" className="gap-1">
              <CloudOff className="size-3.5" aria-hidden /> Offline: last synced
            </Badge>
          ) : null}
          <PeriodPicker sel={sel} onChange={setSel} />
          <ReportMenu sel={sel} disabled={!online} />
          <Button
            variant="ghost"
            size="icon"
            aria-label="How we count"
            onClick={() => setHelp(true)}
          >
            <CircleHelp className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh"
            disabled={!online}
            onClick={() => void reload()}
          >
            <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
          </Button>
        </div>
        <nav
          className="mx-auto flex w-full max-w-7xl gap-1 overflow-x-auto px-4 pt-3 sm:px-6"
          role="tablist"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'relative shrink-0 rounded-t-md px-3 pb-2.5 pt-1.5 text-label transition-colors',
                tab === t.id ? 'text-text' : 'text-text-muted hover:text-text',
              )}
            >
              {t.label}
              {tab === t.id ? (
                <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-accent to-accent-2" />
              ) : null}
            </button>
          ))}
        </nav>
      </header>

      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {!data && loading ? <LoadingGrid /> : null}
        {!data && !loading ? (
          <StateView
            state={online ? 'error' : 'offline'}
            title="Insights need a connection the first time"
            description="Once loaded, they stay on this device and show offline."
            className="py-16"
          />
        ) : null}
        {data ? (
          <div key={tab} className="animate-[sc-fade-in_300ms_ease-out] space-y-6">
            {tab === 'overview' ? (
              <Overview d={data} onOpen={setOpenContent} onTab={setTab} />
            ) : null}
            {tab === 'audience' ? <Audience d={data} /> : null}
            {tab === 'content' ? <ContentTab d={data} onOpen={setOpenContent} /> : null}
            {tab === 'profile' ? <ProfileTab d={data} /> : null}
            {tab === 'status' ? <StatusTab d={data} onOpen={setOpenContent} /> : null}
            {tab === 'achievements' ? <AchievementsTab d={data} /> : null}
            <p className="text-center text-meta text-text-subtle">
              {data.dataSince
                ? `Recorded since ${longDate(data.dataSince.slice(0, 10))} · days and hours in ${data.tz}. Updates live as activity happens.`
                : 'No activity recorded yet. Numbers appear as soon as people follow you, visit your profile or view your statuses.'}
            </p>
          </div>
        ) : null}
      </div>

      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent
          title="How we count"
          description="Every figure comes from real activity on SampConnect. Nothing is estimated."
        >
          <dl className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
            {INSIGHT_DEFINITIONS.map((x) => (
              <div key={x.metric}>
                <dt className="text-label text-text">{x.metric}</dt>
                <dd className="text-meta text-text-muted">{x.definition}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>
      <ContentDialog content={openContent} onClose={() => setOpenContent(null)} />
    </main>
  );
}

function LoadingGrid() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-40 rounded-2xl" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

// ─── header controls ─────────────────────────────────────────────────────────

function PeriodPicker({
  sel,
  onChange,
}: {
  sel: InsightsSelection;
  onChange: (s: InsightsSelection) => void;
}) {
  const today = new Date().toLocaleDateString('en-CA');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor="insights-period">
        Period
      </label>
      <select
        id="insights-period"
        value={sel.period}
        onChange={(e) => {
          const period = e.target.value as InsightPeriod;
          onChange(
            period === 'custom'
              ? {
                  period,
                  from:
                    sel.from ?? new Date(Date.now() - 13 * 86_400_000).toLocaleDateString('en-CA'),
                  to: sel.to ?? today,
                }
              : { period },
          );
        }}
        className="h-9 rounded-md border border-border bg-surface-raised px-3 text-label text-text"
      >
        {INSIGHT_PERIODS.map((p) => (
          <option key={p} value={p}>
            {INSIGHT_PERIOD_LABEL[p]}
          </option>
        ))}
      </select>
      {sel.period === 'custom' ? (
        <>
          <input
            type="date"
            aria-label="From"
            max={sel.to ?? today}
            value={sel.from ?? ''}
            onChange={(e) => onChange({ ...sel, from: e.target.value })}
            className="h-9 rounded-md border border-border bg-surface-raised px-2 text-label text-text"
          />
          <span className="text-meta text-text-subtle">to</span>
          <input
            type="date"
            aria-label="To"
            min={sel.from}
            max={today}
            value={sel.to ?? ''}
            onChange={(e) => onChange({ ...sel, to: e.target.value })}
            className="h-9 rounded-md border border-border bg-surface-raised px-2 text-label text-text"
          />
        </>
      ) : null}
    </div>
  );
}

function ReportMenu({ sel, disabled }: { sel: InsightsSelection; disabled: boolean }) {
  const [open, setOpen] = React.useState(false);
  const [preset, setPreset] = React.useState<'current' | InsightPeriod>('current');
  const [busy, setBusy] = React.useState<string | null>(null);
  const download = useReportDownload();
  const { toast } = useToast();
  const go = async (format: 'pdf' | 'xlsx' | 'csv') => {
    setBusy(format);
    try {
      await download(preset === 'current' ? sel : { period: preset }, format);
      setOpen(false);
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <Button variant="secondary" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
        <Download className="size-4" /> Download report
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          title="Download a report"
          description="Follower growth, engagement, content, profile, audience, achievements and comparisons."
        >
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Report period">
              {(
                [
                  ['current', 'Current selection'],
                  ['previous_week', 'Weekly'],
                  ['previous_month', 'Monthly'],
                  ['previous_quarter', 'Quarterly'],
                  ['previous_year', 'Yearly'],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  role="radio"
                  aria-checked={preset === v}
                  onClick={() => setPreset(v)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-meta',
                    preset === v
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border text-text-muted hover:text-text',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  ['pdf', 'PDF', 'Charts and summary', FileText],
                  ['xlsx', 'Excel', 'One sheet per section', FileSpreadsheet],
                  ['csv', 'CSV', 'Plain data', FileSpreadsheet],
                ] as const
              ).map(([f, label, hint, Icon]) => (
                <button
                  key={f}
                  onClick={() => void go(f)}
                  disabled={!!busy}
                  className="flex flex-col items-start gap-1 rounded-xl border border-border bg-surface-raised p-3 text-left transition hover:-translate-y-0.5 hover:border-accent hover:shadow-md disabled:opacity-60"
                >
                  <Icon className={cn('size-5 text-accent', busy === f && 'animate-pulse')} />
                  <span className="text-label text-text">{label}</span>
                  <span className="text-meta text-text-subtle">{hint}</span>
                </button>
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ─── shared pieces ──────────────────────────────────────────────────────────

function Change({
  now,
  before,
  invert,
  suffix = 'vs previous',
}: {
  now: number | null;
  before: number | null;
  invert?: boolean;
  suffix?: string;
}) {
  if (now === null || before === null) return <span className="text-meta text-text-subtle">–</span>;
  const c = insightChange(now, before);
  if (c === null)
    return (
      <span className="text-meta text-text-subtle">{now ? 'New this period' : 'No change'}</span>
    );
  const good = invert ? c < 0 : c > 0;
  const Icon = c === 0 ? Minus : c > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-meta font-medium tabular-nums',
        c === 0
          ? 'bg-surface-sunken text-text-muted'
          : good
            ? 'bg-success/15 text-success'
            : 'bg-danger/15 text-danger',
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {c > 0 ? '+' : ''}
      {c}% <span className="sr-only">{suffix}</span>
    </span>
  );
}

function Kpi({
  label,
  icon: Icon,
  metric,
  d,
  spark,
  percent,
  tone = 0,
  hint,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  metric: keyof InsightTotals;
  d: InsightsDashboard;
  spark?: InsightDayMetric;
  percent?: boolean;
  tone?: number;
  hint?: string;
}) {
  const now = d.totals[metric];
  const before = d.previous[metric];
  const color = SERIES_COLORS[tone % SERIES_COLORS.length]!;
  return (
    <Card
      className="group relative overflow-hidden p-4 transition hover:-translate-y-0.5 hover:shadow-lg"
      data-testid={`kpi-${metric}`}
    >
      <div
        className="pointer-events-none absolute -right-8 -top-10 size-28 rounded-full opacity-15 blur-2xl transition group-hover:opacity-30"
        style={{ background: color }}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-meta text-text-subtle">
          <span
            className="flex size-7 items-center justify-center rounded-lg"
            style={{ background: `color-mix(in oklab, ${color} 18%, transparent)`, color }}
          >
            <Icon className="size-4" />
          </span>
          {label}
        </span>
        {spark ? <Sparkline values={d.daily.map((x) => x[spark])} color={color} /> : null}
      </div>
      <p className="mt-2 font-display text-h2 tabular-nums text-text">
        {now === null ? (
          '–'
        ) : (
          <AnimatedNumber value={now} format={(n) => (percent ? `${n.toFixed(1)}%` : fmtNum(n))} />
        )}
      </p>
      <div className="mt-1 flex items-center gap-2">
        <Change now={now} before={before} />
        <span className="truncate text-meta text-text-subtle">
          {hint ?? `was ${before === null ? '–' : percent ? `${before}%` : fmtNum(before)}`}
        </span>
      </div>
    </Card>
  );
}

function Section({
  title,
  subtitle,
  children,
  action,
  className,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn('p-5', className)}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-display text-h4 text-text">{title}</h2>
          {subtitle ? <p className="text-meta text-text-subtle">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

function Empty({
  icon: Icon,
  title,
  text,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  text: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
      <Icon className="size-8 text-text-subtle" />
      <p className="text-label text-text">{title}</p>
      <p className="max-w-md text-meta text-text-muted">{text}</p>
    </div>
  );
}

function Granularity({
  value,
  onChange,
}: {
  value: InsightGranularity;
  onChange: (g: InsightGranularity) => void;
}) {
  return (
    <div
      className="flex rounded-md border border-border p-0.5"
      role="radiogroup"
      aria-label="Group by"
    >
      {(['day', 'week', 'month', 'quarter'] as const).map((g) => (
        <button
          key={g}
          role="radio"
          aria-checked={value === g}
          onClick={() => onChange(g)}
          className={cn(
            'rounded px-2 py-1 text-meta capitalize',
            value === g ? 'bg-accent-soft text-accent' : 'text-text-muted hover:text-text',
          )}
        >
          {g === 'day'
            ? 'Daily'
            : g === 'week'
              ? 'Weekly'
              : g === 'month'
                ? 'Monthly'
                : 'Quarterly'}
        </button>
      ))}
    </div>
  );
}

function useBuckets(d: InsightsDashboard) {
  const [g, setG] = React.useState<InsightGranularity>(defaultGranularity(d.range.days));
  React.useEffect(() => setG(defaultGranularity(d.range.days)), [d.range.days]);
  const cur = rollupDays(d.daily, g);
  const prev = rollupDays(d.previousDaily, g);
  return { g, setG, cur, prev };
}

// ─── Overview ───────────────────────────────────────────────────────────────

function Hero({ d }: { d: InsightsDashboard }) {
  const t = d.totals;
  const best = d.achievements.find((a) => a.inPeriod) ?? d.achievements.find((a) => a.earnedAt);
  const lines: string[] = [];
  if (t.followersGained)
    lines.push(
      `You gained ${fmtNum(t.followersGained)} new follower${t.followersGained === 1 ? '' : 's'}`,
    );
  const imp = insightChange(t.impressions, d.previous.impressions);
  if (imp !== null && imp !== 0)
    lines.push(`Impressions ${imp > 0 ? 'up' : 'down'} ${Math.abs(imp)}%`);
  const eng = insightChange(t.engagements, d.previous.engagements);
  if (eng !== null && eng !== 0)
    lines.push(`Engagement ${eng > 0 ? 'up' : 'down'} ${Math.abs(eng)}%`);
  const pv = insightChange(t.profileVisits, d.previous.profileVisits);
  if (pv !== null && pv !== 0)
    lines.push(`Profile visits ${pv > 0 ? 'up' : 'down'} ${Math.abs(pv)}%`);
  return (
    <section
      className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-accent via-accent to-accent-2 p-6 text-accent-fg shadow-xl sm:p-8"
      data-testid="insights-hero"
    >
      <div className="pointer-events-none absolute -right-16 -top-24 size-80 rounded-full bg-white/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-1/3 size-72 rounded-full bg-white/10 blur-3xl" />
      <div className="relative grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <p className="text-label uppercase tracking-wider opacity-80">{d.range.label}</p>
          <p className="mt-2 font-display text-[44px] font-semibold leading-none tabular-nums">
            <AnimatedNumber value={t.followers} />
            <span className="ml-3 text-h4 font-medium opacity-85">followers</span>
          </p>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-body">
            <span className="rounded-full bg-white/20 px-2.5 py-0.5 tabular-nums">
              {t.netFollowers >= 0 ? '+' : ''}
              {fmtNum(t.netFollowers)} net
            </span>
            {t.audienceGrowthPct !== null ? (
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 tabular-nums">
                {t.audienceGrowthPct >= 0 ? '+' : ''}
                {t.audienceGrowthPct}% audience growth
              </span>
            ) : null}
          </p>
          <ul className="mt-4 space-y-1 text-body opacity-95">
            {lines.length ? (
              lines.map((l) => (
                <li key={l} className="flex items-center gap-2">
                  <Sparkles className="size-4 shrink-0" /> {l} vs the previous period.
                </li>
              ))
            ) : (
              <li className="opacity-85">No change from the previous period yet.</li>
            )}
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-3 self-center">
          {(
            [
              ['Impressions', t.impressions],
              ['Reach', t.reach],
              ['Engagements', t.engagements],
              ['Profile visits', t.profileVisits],
            ] as const
          ).map(([l, v]) => (
            <div key={l} className="rounded-xl bg-white/15 p-3 backdrop-blur">
              <p className="text-meta opacity-80">{l}</p>
              <p className="font-display text-h3 tabular-nums">
                <AnimatedNumber value={v} format={compactNumber} />
              </p>
            </div>
          ))}
          {best ? (
            <div className="col-span-2 flex items-center gap-3 rounded-xl bg-white/15 p-3 backdrop-blur">
              <Trophy className="size-6 shrink-0" />
              <div className="min-w-0">
                <p className="truncate text-label">{best.title}</p>
                <p className="truncate text-meta opacity-80">{best.description}</p>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function Overview({
  d,
  onOpen,
  onTab,
}: {
  d: InsightsDashboard;
  onOpen: (c: InsightContent) => void;
  onTab: (t: Tab) => void;
}) {
  const [metric, setMetric] = React.useState<InsightDayMetric>('followers');
  const [compare, setCompare] = React.useState(true);
  const { g, setG, cur, prev } = useBuckets(d);
  const mlabel = METRICS.find((m) => m.id === metric)!.label;
  const monthly = rollupDays(d.daily, 'month');
  return (
    <>
      <Hero d={d} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi d={d} label="Followers" icon={Users} metric="followers" spark="followers" tone={0} />
        <Kpi
          d={d}
          label="New followers"
          icon={UserPlus}
          metric="followersGained"
          spark="followersGained"
          tone={2}
          hint={`${fmtNum(d.totals.followersLost)} unfollowed`}
        />
        <Kpi
          d={d}
          label="Impressions"
          icon={Eye}
          metric="impressions"
          spark="impressions"
          tone={1}
        />
        <Kpi d={d} label="Reach" icon={Globe2} metric="reach" tone={4} hint="unique people" />
        <Kpi
          d={d}
          label="Engagements"
          icon={Zap}
          metric="engagements"
          spark="engagements"
          tone={3}
        />
        <Kpi
          d={d}
          label="Engagement rate"
          icon={Heart}
          metric="engagementRate"
          percent
          tone={5}
          hint="engagements ÷ impressions"
        />
        <Kpi
          d={d}
          label="Profile visits"
          icon={MousePointerClick}
          metric="profileVisits"
          spark="profileVisits"
          tone={0}
        />
        <Kpi
          d={d}
          label="Content views"
          icon={BarChart3}
          metric="contentViews"
          tone={1}
          hint="post + status views"
        />
      </div>

      <Section
        title="Performance over time"
        subtitle={compare ? `${mlabel}: this period (solid) and the previous one (dashed)` : mlabel}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Granularity value={g} onChange={setG} />
            <label className="flex items-center gap-1.5 text-meta text-text-muted">
              <input
                type="checkbox"
                checked={compare}
                onChange={(e) => setCompare(e.target.checked)}
                className="accent-[var(--sc-color-accent)]"
              />
              Compare
            </label>
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Metric">
          {METRICS.map((m) => (
            <button
              key={m.id}
              role="radio"
              aria-checked={metric === m.id}
              onClick={() => setMetric(m.id)}
              className={cn(
                'rounded-full border px-3 py-1 text-meta transition',
                metric === m.id
                  ? 'border-transparent bg-gradient-to-r from-accent to-accent-2 text-accent-fg shadow'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
        <TrendChart
          testId="insights-trend"
          labels={cur.map((x) => x.date)}
          formatLabel={(l) => dateLabel(l, g)}
          series={[
            { label: mlabel, values: cur.map((x) => x[metric]), area: true },
            ...(compare
              ? [
                  {
                    label: `Previous: ${mlabel}`,
                    values: prev.map((x) => x[metric]),
                    dashed: true,
                    color: 'var(--sc-color-text-subtle)',
                  },
                ]
              : []),
          ]}
        />
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Engagement mix" subtitle="What people did with your content">
          {d.engagementMix.length ? (
            <Donut
              centerLabel="engagements"
              items={d.engagementMix.map((m) => ({ label: m.label, value: m.count }))}
            />
          ) : (
            <Empty
              icon={Heart}
              title="No engagements in this period"
              text="Likes, comments, replies, shares and saves on your posts and statuses show here."
            />
          )}
        </Section>
        <Section
          title="This period vs previous"
          subtitle={`${longDate(d.range.compareFrom)} – ${longDate(d.range.compareTo)}`}
        >
          <Comparison d={d} />
        </Section>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section
          title={monthly.length > 1 ? 'Monthly engagement' : 'Engagement and impressions'}
          subtitle="Bars by month in this period"
        >
          <BarChart
            labels={(monthly.length > 1 ? monthly : cur).map((x) => x.date)}
            formatLabel={(l) => dateLabel(l, monthly.length > 1 ? 'month' : g)}
            series={[
              {
                label: 'Impressions',
                values: (monthly.length > 1 ? monthly : cur).map((x) => x.impressions),
                color: 'var(--sc-color-accent-2)',
              },
              {
                label: 'Engagements',
                values: (monthly.length > 1 ? monthly : cur).map((x) => x.engagements),
                color: 'var(--sc-color-accent)',
              },
            ]}
          />
        </Section>
        <Section
          title="Best content"
          subtitle="Ranked by engagements, then impressions"
          action={
            <Button variant="link" size="sm" onClick={() => onTab('content')}>
              See all
            </Button>
          }
        >
          <ContentList
            items={[...d.topPosts, ...d.topStatuses]
              .sort((a, b) => b.engagements - a.engagements || b.impressions - a.impressions)
              .slice(0, 5)}
            onOpen={onOpen}
          />
        </Section>
      </div>
    </>
  );
}

const COMPARE_ROWS: [keyof InsightTotals, string][] = [
  ['followersGained', 'New followers'],
  ['impressions', 'Impressions'],
  ['reach', 'Reach'],
  ['engagements', 'Engagements'],
  ['profileVisits', 'Profile visits'],
  ['statusViews', 'Status views'],
  ['reactions', 'Likes & reactions'],
  ['commentsAndReplies', 'Comments & replies'],
  ['shares', 'Shares & reposts'],
];

function Comparison({ d }: { d: InsightsDashboard }) {
  return (
    <table className="w-full text-meta" data-testid="insights-compare">
      <thead>
        <tr className="text-left text-text-subtle">
          <th className="pb-2 font-normal">Metric</th>
          <th className="pb-2 text-right font-normal">Now</th>
          <th className="pb-2 text-right font-normal">Before</th>
          <th className="pb-2 text-right font-normal">Change</th>
        </tr>
      </thead>
      <tbody>
        {COMPARE_ROWS.map(([k, label]) => (
          <tr key={k} className="border-t border-border">
            <td className="py-2 text-text">{label}</td>
            <td className="py-2 text-right tabular-nums text-text">
              {fmtNum(d.totals[k] as number)}
            </td>
            <td className="py-2 text-right tabular-nums text-text-muted">
              {fmtNum(d.previous[k] as number)}
            </td>
            <td className="py-2 text-right">
              <Change now={d.totals[k] as number} before={d.previous[k] as number} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ─── Audience ───────────────────────────────────────────────────────────────

const flag = (code: string) =>
  code.length === 2
    ? String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
    : '🌐';

function Audience({ d }: { d: InsightsDashboard }) {
  const { g, setG, cur } = useBuckets(d);
  const t = d.totals;
  const a = d.audience;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi d={d} label="Total followers" icon={Users} metric="followers" spark="followers" />
        <Kpi d={d} label="Followers gained" icon={UserPlus} metric="followersGained" tone={2} />
        <Kpi d={d} label="Unfollows" icon={ArrowDownRight} metric="followersLost" tone={5} />
        <Kpi
          d={d}
          label="Audience growth"
          icon={ArrowUpRight}
          metric="audienceGrowthPct"
          percent
          tone={1}
          hint={`${t.netFollowers >= 0 ? '+' : ''}${fmtNum(t.netFollowers)} net followers`}
        />
      </div>
      <Section
        title="Follower growth"
        subtitle="Total followers at the end of each day, week or month"
        action={<Granularity value={g} onChange={setG} />}
      >
        <TrendChart
          testId="insights-followers"
          labels={cur.map((x) => x.date)}
          formatLabel={(l) => dateLabel(l, g)}
          series={[{ label: 'Followers', values: cur.map((x) => x.followers), area: true }]}
        />
      </Section>
      <Section title="Gained and lost" subtitle="New followers above the line, unfollows below">
        <BarChart
          labels={cur.map((x) => x.date)}
          formatLabel={(l) => dateLabel(l, g)}
          series={[
            {
              label: 'Gained',
              values: cur.map((x) => x.followersGained),
              color: 'var(--sc-color-success)',
            },
            {
              label: 'Lost',
              values: cur.map((x) => -x.followersLost),
              color: 'var(--sc-color-danger)',
            },
          ]}
        />
      </Section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section
          title="Where your followers are"
          subtitle={
            a.withLocation
              ? `${fmtNum(a.withLocation)} of ${fmtNum(a.followers)} followers show a location publicly`
              : 'From the location people show publicly on their profile'
          }
        >
          {a.countries.length ? (
            <HBars
              items={a.countries.slice(0, 10).map((c) => ({
                key: c.key,
                label: (
                  <span>
                    <span className="mr-2">{flag(c.key)}</span>
                    {c.label}
                  </span>
                ),
                value: c.count,
              }))}
              suffix={(v) => `${Math.round((v / Math.max(1, a.withLocation)) * 100)}%`}
            />
          ) : (
            <Empty
              icon={Globe2}
              title="No locations to show yet"
              text="When your followers add a public location to their profile, countries and cities appear here. Nobody's private details are ever shown."
            />
          )}
          {a.cities.length ? (
            <div className="mt-6">
              <p className="mb-2 text-label text-text">Top cities</p>
              <HBars
                items={a.cities
                  .filter((c) => c.key !== 'other')
                  .map((c) => ({ key: c.key, label: c.label, value: c.count }))}
                color="var(--sc-color-accent-2)"
              />
              {a.cities.some((c) => c.key === 'other') ? (
                <p className="mt-2 text-meta text-text-subtle">
                  {fmtNum(a.cities.find((c) => c.key === 'other')!.count)} more followers in cities
                  with fewer than 3 people, not shown separately for privacy.
                </p>
              ) : null}
            </div>
          ) : null}
        </Section>
        <Section
          title="Who engages"
          subtitle="People who viewed or interacted, by how they're connected to you"
        >
          {a.segments.some((s) => s.count) ? (
            <HBars
              items={a.segments.map((s) => ({
                key: s.key,
                label: s.label,
                value: s.count,
                note: `· ${fmtNum(s.interactions)} interactions`,
              }))}
              color="var(--sc-color-success)"
            />
          ) : (
            <Empty
              icon={Users}
              title="No interactions yet"
              text="Once people view your statuses or interact with your content, you'll see which groups engage most."
            />
          )}
        </Section>
      </div>
      <Section
        title="When your audience is active"
        subtitle={`Interactions by day and hour, in ${d.tz}`}
      >
        <HourHeatmap grid={a.activeHours} />
      </Section>
    </>
  );
}

// ─── Content ────────────────────────────────────────────────────────────────

function ContentList({
  items,
  onOpen,
  testId,
}: {
  items: InsightContent[];
  onOpen: (c: InsightContent) => void;
  testId?: string;
}) {
  if (!items.length)
    return (
      <Empty
        icon={Sparkles}
        title="Nothing to rank yet"
        text="Your posts and statuses with views or engagement in this period show here."
      />
    );
  return (
    <ul className="divide-y divide-border" data-testid={testId}>
      {items.map((c, i) => (
        <li key={c.subjectId}>
          <button
            onClick={() => onOpen(c)}
            className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-surface-raised"
          >
            <span
              className={cn(
                'flex size-8 shrink-0 items-center justify-center rounded-lg font-display text-label',
                i === 0
                  ? 'bg-gradient-to-br from-warning to-accent text-accent-fg'
                  : 'bg-surface-sunken text-text-muted',
              )}
            >
              {i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-label text-text">
                {c.deleted ? (
                  <span className="italic text-text-subtle">Deleted {c.subjectType}</span>
                ) : (
                  c.text ||
                  `${c.format === 'image' ? 'Photo' : c.format === 'video' ? 'Video' : 'Text'} ${c.subjectType}`
                )}
              </span>
              <span className="text-meta text-text-subtle">
                {c.subjectType === 'status' ? 'Status' : 'Post'} · {c.format}
                {c.createdAt
                  ? ` · ${new Date(c.createdAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}`
                  : ''}
              </span>
            </span>
            <span className="hidden gap-4 text-meta tabular-nums text-text-muted sm:flex">
              <span className="flex items-center gap-1">
                <Eye className="size-3.5" />
                {compactNumber(c.impressions)}
              </span>
              <span className="flex items-center gap-1">
                <Heart className="size-3.5" />
                {compactNumber(c.reactions)}
              </span>
              <span className="flex items-center gap-1">
                <MessageCircle className="size-3.5" />
                {compactNumber(c.comments)}
              </span>
              <span className="flex items-center gap-1">
                <Repeat2 className="size-3.5" />
                {compactNumber(c.shares)}
              </span>
            </span>
            <Badge tone="accent" className="tabular-nums">
              {pctText(c.engagementRate)}
            </Badge>
          </button>
        </li>
      ))}
    </ul>
  );
}

function HighlightCard({
  label,
  icon: Icon,
  c,
  value,
  onOpen,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  c: InsightContent | null;
  value: (c: InsightContent) => string;
  onOpen: (c: InsightContent) => void;
}) {
  return (
    <button
      disabled={!c}
      onClick={() => c && onOpen(c)}
      className="flex flex-col items-start gap-2 rounded-xl border border-border bg-surface p-4 text-left transition enabled:hover:-translate-y-0.5 enabled:hover:border-accent enabled:hover:shadow-lg disabled:opacity-60"
    >
      <span className="flex items-center gap-2 text-meta text-text-subtle">
        <Icon className="size-4 text-accent" /> {label}
      </span>
      {c ? (
        <>
          <span className="line-clamp-2 text-label text-text">
            {c.deleted ? 'Deleted' : c.text || c.format}
          </span>
          <span className="font-display text-h4 tabular-nums text-text">{value(c)}</span>
        </>
      ) : (
        <span className="text-meta text-text-muted">Nothing yet in this period</span>
      )}
    </button>
  );
}

function ContentTab({ d, onOpen }: { d: InsightsDashboard; onOpen: (c: InsightContent) => void }) {
  const h = d.highlights;
  const t = d.totals;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          d={d}
          label="Post impressions"
          icon={Eye}
          metric="postImpressions"
          spark="postImpressions"
          tone={1}
        />
        <Kpi d={d} label="Post reach" icon={Globe2} metric="postReach" tone={4} />
        <Kpi
          d={d}
          label="Likes & reactions"
          icon={Heart}
          metric="reactions"
          spark="reactions"
          tone={5}
        />
        <Kpi
          d={d}
          label="Comments & replies"
          icon={MessageCircle}
          metric="commentsAndReplies"
          spark="comments"
          tone={0}
        />
        <Kpi
          d={d}
          label="Shares & reposts"
          icon={Repeat2}
          metric="shares"
          spark="shares"
          tone={2}
        />
        <Kpi d={d} label="Saves" icon={Award} metric="saves" spark="saves" tone={3} />
        <Kpi d={d} label="Link clicks" icon={MousePointerClick} metric="linkClicks" tone={4} />
        <Kpi
          d={d}
          label="Reach engagement rate"
          icon={Zap}
          metric="reachEngagementRate"
          percent
          tone={1}
          hint="engagements ÷ reach"
        />
      </div>
      <Section title="Highlights" subtitle="Your best content in this period">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <HighlightCard
            label="Most liked post"
            icon={Heart}
            c={h.mostLikedPost}
            value={(c) => `${fmtNum(c.reactions)} likes`}
            onOpen={onOpen}
          />
          <HighlightCard
            label="Most viewed post"
            icon={Eye}
            c={h.mostViewedPost}
            value={(c) => `${fmtNum(c.views || c.impressions)} views`}
            onOpen={onOpen}
          />
          <HighlightCard
            label="Most commented"
            icon={MessageCircle}
            c={h.mostCommentedPost}
            value={(c) => `${fmtNum(c.comments)} comments`}
            onOpen={onOpen}
          />
          <HighlightCard
            label="Most shared"
            icon={Repeat2}
            c={h.mostSharedPost}
            value={(c) => `${fmtNum(c.shares)} shares`}
            onOpen={onOpen}
          />
          <HighlightCard
            label="Highest impressions"
            icon={Sparkles}
            c={h.highestImpressionPost}
            value={(c) => `${fmtNum(c.impressions)} impressions`}
            onOpen={onOpen}
          />
          <HighlightCard
            label="Best video"
            icon={Zap}
            c={h.bestVideo}
            value={(c) => `${Math.round(c.videoWatchSeconds / 60)} min watched`}
            onOpen={onOpen}
          />
          <HighlightCard
            label="Best status"
            icon={Crown}
            c={h.bestStatus}
            value={(c) => `${fmtNum(c.views)} views · ${fmtNum(c.engagements)} eng.`}
            onOpen={onOpen}
          />
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
            <span className="flex items-center gap-2 text-meta text-text-subtle">
              <BarChart3 className="size-4 text-accent" /> Best format
            </span>
            {h.bestFormat ? (
              <>
                <span className="text-label capitalize text-text">{h.bestFormat.format} posts</span>
                <span className="font-display text-h4 tabular-nums text-text">
                  {h.bestFormat.avgEngagements} eng. / post
                </span>
              </>
            ) : (
              <span className="text-meta text-text-muted">Nothing yet in this period</span>
            )}
          </div>
        </div>
      </Section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Section
          title="Top posts"
          subtitle={`${fmtNum(t.postsPublished)} published in this period`}
        >
          {d.topPosts.length ? (
            <ContentList items={d.topPosts} onOpen={onOpen} testId="top-posts" />
          ) : (
            <Empty
              icon={FileText}
              title="No post activity in this period"
              text="When you publish posts in your feed, impressions, reach, likes, comments, reposts, saves and watch time for each post appear here."
            />
          )}
        </Section>
        <Section title="Top statuses">
          <ContentList items={d.topStatuses} onOpen={onOpen} testId="top-statuses" />
        </Section>
      </div>
      {d.formats.length ? (
        <Section title="Content formats" subtitle="Average engagements per post by format">
          <HBars
            items={d.formats.map((f) => ({
              key: f.format,
              label: <span className="capitalize">{f.format}</span>,
              value: f.avgEngagements,
              note: `· ${f.items} posts · ${pctText(f.engagementRate)}`,
            }))}
          />
        </Section>
      ) : null}
      {d.reactionTypes.length ? (
        <Section title="Reactions">
          <Donut
            centerLabel="reactions"
            items={d.reactionTypes.map((r) => ({ label: r.label, value: r.count }))}
          />
        </Section>
      ) : null}
    </>
  );
}

// ─── Profile and Status ───────────────────────────────────────────────────────

function ProfileTab({ d }: { d: InsightsDashboard }) {
  const { g, setG, cur } = useBuckets(d);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          d={d}
          label="Profile visits"
          icon={MousePointerClick}
          metric="profileVisits"
          spark="profileVisits"
        />
        <Kpi
          d={d}
          label="Unique visitors"
          icon={Users}
          metric="uniqueProfileVisitors"
          tone={1}
          hint="never named"
        />
        <Kpi
          d={d}
          label="Search appearances"
          icon={Eye}
          metric="profileImpressions"
          spark="profileImpressions"
          tone={4}
        />
        <Kpi
          d={d}
          label="Follower conversion"
          icon={UserPlus}
          metric="followerConversion"
          percent
          tone={2}
          hint="new followers ÷ visits"
        />
        <Kpi
          d={d}
          label="Connection requests"
          icon={UserPlus}
          metric="connectionRequests"
          tone={3}
        />
        <Kpi d={d} label="New connections" icon={Users} metric="connectionsGained" tone={0} />
        <Kpi
          d={d}
          label="Profile link clicks"
          icon={MousePointerClick}
          metric="profileLinkClicks"
          tone={5}
        />
        <Kpi d={d} label="New followers" icon={Heart} metric="followersGained" tone={1} />
      </div>
      <Section
        title="Profile visibility"
        subtitle="Visits and search appearances over time"
        action={<Granularity value={g} onChange={setG} />}
      >
        <TrendChart
          labels={cur.map((x) => x.date)}
          formatLabel={(l) => dateLabel(l, g)}
          series={[
            { label: 'Profile visits', values: cur.map((x) => x.profileVisits), area: true },
            { label: 'Search appearances', values: cur.map((x) => x.profileImpressions) },
          ]}
        />
      </Section>
      <Section title="What people opened on your profile">
        {d.profileLinks.length ? (
          <HBars
            items={d.profileLinks.map((l) => ({ key: l.key, label: l.label, value: l.count }))}
            color="var(--sc-color-accent-2)"
          />
        ) : (
          <Empty
            icon={MousePointerClick}
            title="No profile clicks in this period"
            text="Clicks on your website, social links, Message and Connect buttons show here."
          />
        )}
      </Section>
    </>
  );
}

function StatusTab({ d, onOpen }: { d: InsightsDashboard; onOpen: (c: InsightContent) => void }) {
  const { g, setG, cur } = useBuckets(d);
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi d={d} label="Statuses posted" icon={Sparkles} metric="statusesPublished" />
        <Kpi
          d={d}
          label="Status views"
          icon={Eye}
          metric="statusViews"
          spark="statusViews"
          tone={1}
        />
        <Kpi d={d} label="Unique viewers" icon={Users} metric="uniqueStatusViewers" tone={4} />
        <Kpi
          d={d}
          label="Status interactions"
          icon={MessageCircle}
          metric="statusInteractions"
          tone={2}
          hint="likes, replies, comments, shares"
        />
      </div>
      <Section title="Status views over time" action={<Granularity value={g} onChange={setG} />}>
        <TrendChart
          labels={cur.map((x) => x.date)}
          formatLabel={(l) => dateLabel(l, g)}
          series={[
            {
              label: 'Status views',
              values: cur.map((x) => x.statusViews),
              area: true,
              color: 'var(--sc-color-accent-2)',
            },
          ]}
        />
      </Section>
      <Section title="Your statuses" subtitle="Open one to see how it performed">
        <ContentList items={d.topStatuses} onOpen={onOpen} />
      </Section>
    </>
  );
}

// ─── Achievements ──────────────────────────────────────────────────────────

const TIER: Record<InsightAchievement['tier'], string> = {
  bronze: 'from-[#c2803e] to-[#f0b27a]',
  silver: 'from-[#8e9aaf] to-[#dfe6f0]',
  gold: 'from-[#d4a017] to-[#ffe082]',
  platinum: 'from-[#6d5bd0] to-[#7ee8fa]',
};

function AchievementsTab({ d }: { d: InsightsDashboard }) {
  const { session } = useAuth();
  const earned = d.achievements.filter((a) => a.earnedAt);
  const next = d.achievements.filter((a) => !a.earnedAt);
  const r = d.records;
  const month = (m: string) =>
    new Date(`${m}-15T00:00:00Z`).toLocaleDateString([], {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  return (
    <>
      {/* Your own achievements (added by you, milestones, birthdays): docs/celebrations.md */}
      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <AchievementsTimeline userId={session!.user.userId} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {(
          [
            [
              'Best month for engagement',
              r.bestMonth ? `${month(r.bestMonth.month)}` : null,
              r.bestMonth ? `${fmtNum(r.bestMonth.engagements)} engagements` : null,
            ],
            [
              'Best month for followers',
              r.bestFollowerMonth ? month(r.bestFollowerMonth.month) : null,
              r.bestFollowerMonth ? `${fmtNum(r.bestFollowerMonth.gained)} new followers` : null,
            ],
            [
              'Best month for impressions',
              r.bestImpressionMonth ? month(r.bestImpressionMonth.month) : null,
              r.bestImpressionMonth
                ? `${fmtNum(r.bestImpressionMonth.impressions)} impressions`
                : null,
            ],
          ] as const
        ).map(([label, v, sub]) => (
          <Card key={label} className="p-4">
            <p className="flex items-center gap-2 text-meta text-text-subtle">
              <Crown className="size-4 text-warning" /> {label}
            </p>
            <p className="mt-1 font-display text-h3 text-text">{v ?? '–'}</p>
            <p className="text-meta text-text-muted">{sub ?? 'Not enough history yet'}</p>
          </Card>
        ))}
      </div>
      <Section
        title="Earned"
        subtitle={`${earned.length} achievement${earned.length === 1 ? '' : 's'}`}
      >
        {earned.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="achievements">
            {earned.map((a) => (
              <div
                key={a.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3"
              >
                <span
                  className={cn(
                    'sc-badge-shine flex size-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-white shadow-lg',
                    TIER[a.tier],
                  )}
                >
                  <Trophy className="size-7 drop-shadow" />
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-label text-text">
                    {a.title}
                    {a.inPeriod ? <Badge tone="success">New</Badge> : null}
                  </p>
                  <p className="text-meta text-text-muted">{a.description}</p>
                  <p className="text-meta capitalize text-text-subtle">
                    {a.tier} ·{' '}
                    {new Date(a.earnedAt!).toLocaleDateString([], {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            icon={Trophy}
            title="Your first badge is close"
            text="Achievements come from real milestones: your first follower, 100 profile visits, a status seen 10 times and more."
          />
        )}
      </Section>
      {next.length ? (
        <Section title="Up next">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {next.map((a) => (
              <div
                key={a.id}
                className="flex items-center gap-3 rounded-xl border border-dashed border-border p-3"
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-text-subtle">
                  <Lock className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-label text-text">{a.title}</p>
                  {a.progress ? (
                    <>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-sunken">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-accent to-accent-2"
                          style={{
                            width: `${Math.min(100, (a.progress.current / a.progress.target) * 100)}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1 text-meta tabular-nums text-text-subtle">
                        {fmtNum(a.progress.current)} / {fmtNum(a.progress.target)}
                      </p>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}

// ─── one post or status ──────────────────────────────────────────────────────

function ContentDialog({
  content,
  onClose,
}: {
  content: InsightContent | null;
  onClose: () => void;
}) {
  const { data } = useContentInsights(content?.subjectType ?? 'status', content?.subjectId ?? null);
  const c = data?.content ?? content;
  return (
    <Dialog open={!!content} onOpenChange={(o) => !o && onClose()}>
      {c ? (
        <DialogContent
          title={c.subjectType === 'status' ? 'Status insights' : 'Post insights'}
          description={c.deleted ? 'This was deleted. Its numbers are kept.' : c.text || c.format}
          className="max-w-2xl"
        >
          <div className="space-y-4" data-testid="content-insights">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ['Impressions', c.impressions],
                  ['Reach', c.reach],
                  [c.subjectType === 'status' ? 'Views' : 'Views', c.views],
                  ['Likes & reactions', c.reactions],
                  ['Comments & replies', c.comments],
                  ['Shares', c.shares],
                  ['Saves', c.saves],
                  ['Engagement rate', c.engagementRate],
                ] as const
              ).map(([l, v]) => (
                <div key={l} className="rounded-lg bg-surface-raised p-2.5">
                  <p className="text-meta text-text-subtle">{l}</p>
                  <p className="font-display text-h4 tabular-nums text-text">
                    {l === 'Engagement rate'
                      ? pctText(v as number | null)
                      : fmtNum((v as number) ?? 0)}
                  </p>
                </div>
              ))}
            </div>
            {data?.timeline.length ? (
              <div>
                <p className="mb-1 text-label text-text">Performance since it was published</p>
                <TrendChart
                  height={200}
                  labels={data.timeline.map((p) => p.at)}
                  formatLabel={(l) =>
                    l.includes('T')
                      ? new Date(`${l}:00`).toLocaleString([], {
                          day: 'numeric',
                          month: 'short',
                          hour: 'numeric',
                        })
                      : dateLabel(l, 'day')
                  }
                  series={[
                    {
                      label: 'Impressions',
                      values: data.timeline.map((p) => p.impressions),
                      area: true,
                      color: 'var(--sc-color-accent-2)',
                    },
                    {
                      label: 'Engagements',
                      values: data.timeline.map((p) => p.engagements),
                      color: 'var(--sc-color-accent)',
                    },
                  ]}
                />
              </div>
            ) : (
              <p className="text-meta text-text-muted">
                {data ? 'No views or engagement yet.' : 'Loading…'}
              </p>
            )}
            {data?.segments.some((s) => s.count) ? (
              <div>
                <p className="mb-2 text-label text-text">Who engaged</p>
                <HBars
                  items={data.segments
                    .filter((s) => s.count)
                    .map((s) => ({ key: s.key, label: s.label, value: s.count }))}
                  color="var(--sc-color-success)"
                />
              </div>
            ) : null}
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

export type { InsightDay };
