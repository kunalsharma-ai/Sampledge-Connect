'use client';
import * as React from 'react';
import {
  BarChart3,
  CircleHelp,
  Clapperboard,
  CloudOff,
  Download,
  Flame,
  GitCompareArrows,
  Heart,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  MessagesSquare,
  Newspaper,
  PhoneCall,
  RefreshCw,
  FileBarChart,
  ShieldCheck,
  Target,
  Trophy,
  UserSearch,
  Users,
  UsersRound,
  Waypoints,
} from 'lucide-react';
import {
  HUB_GROUPS,
  INSIGHT_DEFINITIONS,
  RETENTION_CHOICES,
  hubDataSections,
  hubMetric,
  hubSections,
  sideMetrics,
  type HubAccess,
  type HubDataSectionId,
  type HubMetricId,
  type HubMetricValue,
  type HubSectionData,
  type HubSectionId,
  type HubSide,
  type InsightPolicy,
  type NetworkLinkStatus,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  Skeleton,
  StateView,
  Switch,
  cn,
  useToast,
} from '@sampledge/ui';
import { useNet, useNetwork } from '@/lib/network';
import { useAuth } from '@/lib/auth';
import { useHubAccess, useHubAction, useHubSection, type InsightsSelection } from '@/lib/insights';
import { FeatureHelp } from '../feature-help';
import { SectionIcon } from '../section/section-identity';
import { GoalsSection } from './goals';
import { HubContext, MetricDialog, longDate } from './parts';
import { PeriodPicker } from './period-picker';
import { ReportsSection } from './reports';
import { SectionBody } from './sections';

const ICONS: Record<HubSectionId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  insights: Lightbulb,
  social: Newspaper,
  audience: Users,
  content: BarChart3,
  engagement: Heart,
  stories: Clapperboard,
  networking: Waypoints,
  communication: MessagesSquare,
  calls: PhoneCall,
  groups: UsersRound,
  productivity: ListChecks,
  streaks: Flame,
  rewards: Trophy,
  goals: Target,
  reports: FileBarChart,
};
const isData = (id: HubSectionId): id is HubDataSectionId => id !== 'goals' && id !== 'reports';

/** Remembered for this tab, so a refresh comes back to the same place. */
const placeKey = (side: HubSide) =>
  side === 'work' ? 'sampledge.insights.place.work' : 'sampledge.insights.place';
interface Place {
  section: HubSectionId;
  sel: InsightsSelection;
  compare: boolean;
}
function savedPlace(side: HubSide): Place {
  const start: Place = { section: 'overview', sel: { period: 'last_30_days' }, compare: true };
  try {
    const p = JSON.parse(sessionStorage.getItem(placeKey(side)) ?? 'null') as Place | null;
    return p && hubSections(side).some((s) => s.id === p.section) && p.sel?.period
      ? { ...start, ...p }
      : start;
  } catch {
    return start;
  }
}

/**
 * Analytics & Insights: a person's own activity in SampConnect, in sections, for any period,
 * compared with the one before. Every number comes from recorded activity (docs/insights.md).
 *
 * Each side of the Work | Connect switch has its own: `work` counts the workspace account only
 * (chats, calls, meetings, tasks, approvals), `social` the personal account only (followers,
 * posts, stories, streaks and personal chats). Neither shows the other's figures.
 */
export function InsightsScreen({
  side = 'social',
  workSpace = false,
}: {
  side?: HubSide;
  workSpace?: boolean;
}) {
  const work = side === 'work';
  const sections = React.useMemo(() => hubSections(side), [side]);
  const [{ section, sel, compare }, setPlace] = React.useState(() => savedPlace(side));
  const move = React.useCallback((p: Partial<Place>) => setPlace((x) => ({ ...x, ...p })), []);
  React.useEffect(() => {
    try {
      sessionStorage.setItem(placeKey(side), JSON.stringify({ section, sel, compare }));
    } catch {
      // private window: only the memory of the place is lost
    }
  }, [side, section, sel, compare]);
  const [from, setFrom] = React.useState<HubDataSectionId>('overview');
  const [help, setHelp] = React.useState(false);
  const [rules, setRules] = React.useState(false);
  const [metric, setMetric] = React.useState<{ id: HubMetricId; v: HubMetricValue } | null>(null);
  const access = useHubAccess(side);
  const { online } = useNetwork();
  const { toast } = useToast();
  const top = React.useRef<HTMLElement>(null);

  const dataId = isData(section) ? section : null;
  const { data: fresh, loading, recount } = useHubSection(dataId, sel, side);
  // A new period keeps the last figures on screen, dimmed, until its own arrive.
  const [last, setLast] = React.useState<HubSectionData | null>(null);
  React.useEffect(() => {
    if (fresh) setLast(fresh);
  }, [fresh]);
  const data = fresh ?? (last?.section === dataId ? last : null);
  const [counting, setCounting] = React.useState(false);

  const go = React.useCallback(
    (id: HubSectionId) => {
      if (isData(section)) setFrom(section);
      move({ section: id });
      top.current?.scrollTo({ top: 0 });
    },
    [move, section],
  );
  const nav = React.useMemo(
    () =>
      data
        ? {
            side,
            range: data.range,
            compare,
            go,
            zoom: (a: string, b: string) => move({ sel: { period: 'custom', from: a, to: b } }),
            openMetric: (id: HubMetricId, v: HubMetricValue) => setMetric({ id, v }),
          }
        : null,
    [data, side, compare, go, move],
  );
  const info = sections.find((s) => s.id === section)!;

  return (
    <main
      ref={top}
      className="flex min-w-0 flex-1 flex-col overflow-y-auto pb-16 md:pb-0"
      data-testid={work ? 'work-insights-screen' : 'insights-screen'}
    >
      <header className="sc-screen-header sticky top-0 z-20 shrink-0 border-b border-border bg-surface/80 backdrop-blur-xl">
        <div className="mx-auto w-full max-w-[1440px] space-y-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <SectionIcon
              section={work ? 'analytics' : 'insights'}
              icon={work ? ListChecks : BarChart3}
              size={40}
              interactive
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-display text-h3 text-text">
                  {work ? 'My work insights' : 'Analytics & Insights'}
                </h1>
                <FeatureHelp id={work ? 'analytics' : 'insights'} />
              </div>
              <p className="truncate text-meta text-text-subtle">
                {data && isData(section)
                  ? `${longDate(data.range.from)} to ${longDate(data.range.to)}, updated ${new Date(data.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                  : info.blurb}
              </p>
            </div>
            {!online ? (
              <Badge tone="warning" className="gap-1">
                <CloudOff className="size-3.5" aria-hidden /> Offline
              </Badge>
            ) : null}
            {work && access.data?.canEditPolicy ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Workspace rules"
                title="Workspace rules"
                onClick={() => setRules(true)}
              >
                <ShieldCheck className="size-4" />
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              aria-label="How we count"
              title="How we count"
              onClick={() => setHelp(true)}
            >
              <CircleHelp className="size-4" />
            </Button>
            {dataId ? (
              <>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Count again"
                  title="Count again"
                  disabled={!online || counting}
                  onClick={async () => {
                    setCounting(true);
                    try {
                      await recount();
                    } catch (e) {
                      toast({
                        title: 'Couldn’t refresh',
                        description: (e as Error).message,
                        tone: 'danger',
                      });
                    } finally {
                      setCounting(false);
                    }
                  }}
                >
                  <RefreshCw className={cn('size-4', counting && 'animate-spin')} />
                </Button>
                <Button variant="secondary" size="sm" onClick={() => go('reports')}>
                  <Download className="size-4" /> <span className="hidden sm:inline">Export</span>
                  <span className="sr-only sm:hidden">Export</span>
                </Button>
              </>
            ) : null}
          </div>
          {dataId ? (
            <div className="flex flex-wrap items-center gap-2">
              <PeriodPicker sel={sel} onChange={(s) => move({ sel: s })} id="insights-period" />
              <button
                type="button"
                aria-pressed={compare}
                onClick={() => move({ compare: !compare })}
                className={cn(
                  'flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-meta transition',
                  compare
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border text-text-muted hover:text-text',
                )}
              >
                <GitCompareArrows className="size-3.5" /> Compare
              </button>
            </div>
          ) : null}
          <nav
            aria-label="Sections"
            className="-mb-1 flex gap-1.5 overflow-x-auto pb-1 xl:hidden scroll-fade-x"
          >
            {sections.map((s) => {
              const Icon = ICONS[s.id as HubSectionId];
              return (
                <button
                  key={s.id}
                  aria-current={s.id === section ? 'page' : undefined}
                  onClick={() => go(s.id as HubSectionId)}
                  className={cn(
                    'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-meta transition',
                    s.id === section
                      ? 'border-transparent bg-accent text-accent-fg'
                      : 'border-border text-text-muted hover:text-text',
                  )}
                >
                  <Icon className="size-3.5" /> {s.short}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 items-start gap-6 px-4 py-5 sm:px-6">
        <nav
          aria-label="Sections"
          className="sticky top-36 hidden max-h-[calc(100vh-13rem)] w-52 shrink-0 space-y-4 overflow-y-auto xl:block"
        >
          {HUB_GROUPS.filter((g) => sections.some((s) => s.group === g.id)).map((g) => (
            <div key={g.id}>
              <p className="mb-1 px-3 text-meta text-text-subtle">{g.label}</p>
              {sections
                .filter((s) => s.group === g.id)
                .map((s) => {
                  const Icon = ICONS[s.id as HubSectionId];
                  const on = s.id === section;
                  return (
                    <button
                      key={s.id}
                      aria-current={on ? 'page' : undefined}
                      data-testid={`insights-nav-${s.id}`}
                      onClick={() => go(s.id as HubSectionId)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left text-label transition',
                        on
                          ? 'bg-accent-soft text-accent'
                          : 'text-text-muted hover:bg-surface-raised hover:text-text',
                      )}
                    >
                      <Icon className="size-4 shrink-0" />
                      <span className="truncate">{s.label}</span>
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="min-w-0 flex-1 space-y-4">
          <div>
            <h2 className="font-display text-h2 text-text">{info.label}</h2>
            <p className="text-label text-text-muted">{info.blurb}</p>
          </div>
          {section === 'goals' ? (
            <GoalsSection
              side={side}
              linked={access.data?.social !== 'not_linked'}
              online={online}
            />
          ) : section === 'reports' ? (
            <ReportsSection
              side={side}
              access={access.data}
              sel={sel}
              first={from}
              online={online}
            />
          ) : nav && data ? (
            <HubContext.Provider value={nav}>
              <div
                key={section}
                aria-busy={!fresh}
                className={cn(
                  'animate-[sc-fade-in_300ms_ease-out] space-y-4 transition-opacity',
                  !fresh && 'opacity-50',
                )}
              >
                <SectionBody d={data} sel={sel} join={<JoinCard workSpace={workSpace} />} />
                <ul className="space-y-1 border-t border-border pt-3 text-meta text-text-subtle">
                  {data.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                  <li>Days and hours are in {data.tz}. Only you see these numbers.</li>
                </ul>
              </div>
              <MetricDialog open={metric} onClose={() => setMetric(null)} />
            </HubContext.Provider>
          ) : loading ? (
            <Loading />
          ) : (
            <StateView
              state={online ? 'error' : 'offline'}
              title={
                online
                  ? 'These numbers couldn’t be loaded'
                  : 'This needs a connection the first time'
              }
              description={
                online
                  ? 'Check the dates, or try again in a moment.'
                  : 'Once loaded, a section stays on this device and shows offline.'
              }
              className="py-16"
            />
          )}
        </div>
      </div>

      <HowWeCount side={side} open={help} section={section} onClose={() => setHelp(false)} />
      {rules && access.data?.policy ? (
        <RulesDialog policy={access.data.policy} onClose={() => setRules(false)} />
      ) : null}
    </main>
  );
}

function Loading() {
  return (
    <div className="space-y-4" aria-label="Loading">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-2xl" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
      </div>
    </div>
  );
}

/** For a work account without a SampConnect Network profile: what is missing, and one button. */
function JoinCard({ workSpace }: { workSpace: boolean }) {
  const auth = useAuth();
  const link = useNet<NetworkLinkStatus>(workSpace ? '/v1/network/link' : null, ['profile']);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const allowed = link.data?.allowed !== false;
  return (
    <Card
      className="flex flex-wrap items-center gap-4 border-accent/40 bg-accent-soft/60 p-5"
      data-testid="insights-join"
    >
      <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-accent-2 text-accent-fg">
        <UserSearch className="size-6" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="font-display text-h4 text-text">
          Followers, posts and stories aren’t counted yet
        </h2>
        <p className="text-meta text-text-muted">
          {allowed
            ? 'They belong to a SampConnect Network profile. Join, and they show here. Your work figures are in Work Analytics.'
            : (link.data?.reason ?? 'SampConnect Network is turned off for your organization.')}
        </p>
        {error ? <p className="mt-1 text-meta text-danger">{error}</p> : null}
      </div>
      {allowed && link.data ? (
        <Button
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              // Joining opens your personal space; the figures show here from then on too.
              await auth.enterNetwork();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Join SampConnect Network
        </Button>
      ) : null}
    </Card>
  );
}

function HowWeCount({
  side,
  open,
  section,
  onClose,
}: {
  side: HubSide;
  open: boolean;
  section: HubSectionId;
  onClose: () => void;
}) {
  const [picked, setPicked] = React.useState<HubDataSectionId>('overview');
  React.useEffect(() => {
    if (open) setPicked(isData(section) ? section : 'overview');
  }, [open, section]);
  const ids = sideMetrics(picked, side);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="How we count"
        description="Every figure comes from real activity on SampConnect. Nothing is estimated, and no message is ever read to make one."
      >
        <select
          aria-label="Section"
          value={picked}
          onChange={(e) => setPicked(e.target.value as HubDataSectionId)}
          className="mb-3 h-9 w-full rounded-md border border-border bg-surface-raised px-2 text-label text-text"
        >
          {hubSections(side)
            .filter((s) => hubDataSections(side).includes(s.id as HubDataSectionId))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
        </select>
        <dl className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
          {ids.length
            ? ids.map((id) => (
                <div key={id}>
                  <dt className="text-label text-text">{hubMetric(id).label}</dt>
                  <dd className="text-meta text-text-muted">{hubMetric(id).how}</dd>
                </div>
              ))
            : INSIGHT_DEFINITIONS.map((x) => (
                <div key={x.metric}>
                  <dt className="text-label text-text">{x.metric}</dt>
                  <dd className="text-meta text-text-muted">{x.definition}</dd>
                </div>
              ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}

/** The workspace's own limits on analytics. Owner only; the server checks again. */
function RulesDialog({ policy, onClose }: { policy: InsightPolicy; onClose: () => void }) {
  const [p, setP] = React.useState(policy);
  const [busy, setBusy] = React.useState(false);
  const act = useHubAction('work');
  const { toast } = useToast();
  const select =
    'mt-1 h-10 w-full rounded-md border border-border bg-surface-raised px-3 text-label text-text';
  const shorter =
    p.retentionMonths !== null &&
    (policy.retentionMonths === null || p.retentionMonths < policy.retentionMonths);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Workspace rules for analytics"
        description="These apply to everyone in this workspace. Changes are written to the audit log."
        data-testid="insights-rules"
      >
        <div className="space-y-5">
          <label className="block text-label text-text">
            Who can download reports
            <select
              className={select}
              value={p.exports}
              onChange={(e) => setP({ ...p, exports: e.target.value as InsightPolicy['exports'] })}
            >
              <option value="everyone">Everyone, their own activity</option>
              <option value="admins">Only the owner and admins</option>
              <option value="nobody">Nobody</option>
            </select>
          </label>
          <div className="flex items-center gap-3 text-label text-text">
            <Switch
              checked={p.groupReports}
              onChange={(groupReports) => setP({ ...p, groupReports })}
              label="Group admins can open their group’s report"
            />
            Group admins can open their group’s report
          </div>
          <label className="block text-label text-text">
            Keep daily summaries for
            <select
              className={select}
              value={p.retentionMonths ?? ''}
              onChange={(e) =>
                setP({
                  ...p,
                  retentionMonths: (e.target.value
                    ? Number(e.target.value)
                    : null) as InsightPolicy['retentionMonths'],
                })
              }
            >
              <option value="">As long as the chats exist</option>
              {RETENTION_CHOICES.map((m) => (
                <option key={m} value={m}>
                  {m} months
                </option>
              ))}
            </select>
            {shorter ? (
              <span className="mt-1 block text-meta text-warning">
                Older summaries are deleted within a day. The messages themselves are kept.
              </span>
            ) : null}
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await act<HubAccess>('PUT', 'policy', p, ['access']);
                  onClose();
                  toast({ title: 'Workspace rules saved', tone: 'success' });
                } catch (e) {
                  toast({
                    title: 'Couldn’t save the rules',
                    description: (e as Error).message,
                    tone: 'danger',
                  });
                } finally {
                  setBusy(false);
                }
              }}
            >
              Save rules
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
