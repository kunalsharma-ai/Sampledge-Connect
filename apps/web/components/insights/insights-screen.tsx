'use client';
import * as React from 'react';
import { isConnect } from '@/lib/connect';
import {
  ArrowLeft,
  BarChart3,
  CircleHelp,
  CloudOff,
  Download,
  GitCompareArrows,
  RefreshCw,
} from 'lucide-react';
import {
  HUB_GROUPS,
  INSIGHT_DEFINITIONS,
  INSIGHT_PERIOD_LABEL,
  hubDataSections,
  hubLiveChanges,
  hubMetric,
  hubSections,
  sideMetrics,
  type HubDataSectionId,
  type HubMetricId,
  type HubMetricValue,
  type HubSectionData,
  type HubSectionId,
  type HubSide,
  type NetworkLinkStatus,
} from '@sampledge/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Skeleton,
  StateView,
  cn,
  useToast,
} from '@sampledge/ui';
import { useNet, useNetwork } from '@/lib/network';
import { useAuth } from '@/lib/auth';
import { useHubAccess, useHubSection, type InsightsSelection } from '@/lib/insights';
import { FeatureHelp } from '../feature-help';
import { SectionIcon } from '../section/section-identity';
import { GoalsSection } from './goals';
import { Hero, type LiveNews } from './hero';
import { HUB_ICONS, HubIcon, Look } from './look';
import { HubContext, MetricDialog, longDate } from './parts';
import { PeriodPicker } from './period-picker';
import { ReportsSection } from './reports';
import { SectionBody } from './sections';

const isData = (id: HubSectionId): id is HubDataSectionId => id !== 'goals' && id !== 'reports';

/** Remembered for this tab, so a refresh comes back to the same place. */
const PLACE_KEY = 'sampledge.insights.place';
/** Personal and social figures only; work figures are in Work Analytics (docs/analytics.md). */
const SIDE: HubSide = 'social';
/** SAM Connect has no calls, own posts, stories or groups, so nothing is counted for them. */
const NOT_IN_CONNECT: string[] = ['calls', 'groups', 'content', 'stories', 'social'];
const sectionsHere = () =>
  hubSections(SIDE).filter((s) => !isConnect() || !NOT_IN_CONNECT.includes(s.id));
interface Place {
  section: HubSectionId;
  sel: InsightsSelection;
  compare: boolean;
}
function savedPlace(): Place {
  const start: Place = { section: 'overview', sel: { period: 'last_30_days' }, compare: true };
  try {
    const p = JSON.parse(sessionStorage.getItem(PLACE_KEY) ?? 'null') as Place | null;
    return p && sectionsHere().some((s) => s.id === p.section) && p.sel?.period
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
 * On the Connect side: it counts the personal account only (followers, posts, stories, streaks
 * and personal chats). Work's figures are in Work Analytics (docs/analytics.md).
 */
export function InsightsScreen({ workSpace = false }: { workSpace?: boolean }) {
  const [{ section, sel, compare }, setPlace] = React.useState(savedPlace);
  const move = React.useCallback((p: Partial<Place>) => setPlace((x) => ({ ...x, ...p })), []);
  React.useEffect(() => {
    try {
      sessionStorage.setItem(PLACE_KEY, JSON.stringify({ section, sel, compare }));
    } catch {
      // private window: only the memory of the place is lost
    }
  }, [section, sel, compare]);
  const [from, setFrom] = React.useState<HubDataSectionId>('overview');
  /** The period a chart was opened from, to go back to. */
  const [wide, setWide] = React.useState<InsightsSelection | null>(null);
  const [help, setHelp] = React.useState(false);
  const [metric, setMetric] = React.useState<{ id: HubMetricId; v: HubMetricValue } | null>(null);
  const access = useHubAccess(SIDE);
  const { online } = useNetwork();
  const { toast } = useToast();
  const top = React.useRef<HTMLElement>(null);

  const dataId = isData(section) ? section : null;
  const { data: fresh, loading, recount } = useHubSection(dataId, sel, SIDE);
  // A new period keeps the last figures on screen, dimmed, until its own arrive.
  const [last, setLast] = React.useState<HubSectionData | null>(null);
  React.useEffect(() => {
    if (fresh) setLast(fresh);
  }, [fresh]);
  const data = fresh ?? (last?.section === dataId ? last : null);
  const [counting, setCounting] = React.useState(false);
  // What moved since the count that was on screen before, until you go somewhere else.
  const [live, setLive] = React.useState<LiveNews | null>(null);
  const counted = React.useRef<HubSectionData | null>(null);
  React.useEffect(() => setLive(null), [section, sel]);
  React.useEffect(() => {
    if (!fresh) return;
    const before = counted.current;
    counted.current = fresh;
    const changes = hubLiveChanges(before, fresh);
    if (changes.length) setLive({ since: before!.generatedAt, changes });
  }, [fresh]);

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
            side: SIDE,
            range: data.range,
            compare,
            go,
            zoom: (a: string, b: string) => {
              setWide((w) => w ?? sel);
              move({ sel: { period: 'custom', from: a, to: b } });
            },
            openMetric: (id: HubMetricId, v: HubMetricValue) => setMetric({ id, v }),
          }
        : null,
    [data, compare, go, move, sel],
  );
  const info = sectionsHere().find((s) => s.id === section)!;

  return (
    <main
      ref={top}
      className="sc-ins flex min-w-0 flex-1 flex-col overflow-y-auto pb-16 md:pb-0"
      data-testid="insights-screen"
    >
      <header className="sc-screen-header sticky top-0 z-20 shrink-0 border-b border-border bg-surface/80 backdrop-blur-xl">
        <div className="mx-auto w-full max-w-[1440px] space-y-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <SectionIcon section="insights" icon={BarChart3} size={40} interactive />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-display text-h3 text-text">
                  {isConnect() ? 'Insights' : 'Analytics & Insights'}
                </h1>
                <FeatureHelp id="insights" />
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
              <PeriodPicker
                sel={sel}
                onChange={(s) => {
                  setWide(null);
                  move({ sel: s });
                }}
                id="insights-period"
              />
              {wide ? (
                <button
                  type="button"
                  onClick={() => {
                    move({ sel: wide });
                    setWide(null);
                  }}
                  className="sc-ins-vivid flex h-8 items-center gap-1.5 rounded-md px-2.5 text-meta"
                >
                  <ArrowLeft className="size-3.5" /> Back to{' '}
                  {INSIGHT_PERIOD_LABEL[wide.period].toLowerCase()}
                </button>
              ) : null}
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
            {sectionsHere().map((s) => {
              const Icon = HUB_ICONS[s.id as HubSectionId];
              return (
                <Look key={s.id} section={s.id as HubSectionId} className="shrink-0">
                  <button
                    aria-current={s.id === section ? 'page' : undefined}
                    onClick={() => go(s.id as HubSectionId)}
                    className={cn(
                      'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-meta transition',
                      s.id === section
                        ? 'sc-ins-vivid border-transparent'
                        : 'border-border text-text-muted hover:text-text',
                    )}
                  >
                    <Icon className={cn('size-3.5', s.id !== section && 'text-accent')} /> {s.short}
                  </button>
                </Look>
              );
            })}
          </nav>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1440px] flex-1 items-start gap-6 px-4 py-5 sm:px-6">
        <nav
          aria-label="Sections"
          className="sticky top-36 hidden max-h-[calc(100vh-13rem)] w-56 shrink-0 space-y-4 overflow-y-auto xl:block"
        >
          {HUB_GROUPS.filter((g) => sectionsHere().some((s) => s.group === g.id)).map((g) => (
            <div key={g.id}>
              <p className="mb-1 px-3 text-meta text-text-subtle">{g.label}</p>
              {sectionsHere()
                .filter((s) => s.group === g.id)
                .map((s) => {
                  const on = s.id === section;
                  return (
                    <Look key={s.id} section={s.id as HubSectionId}>
                      <button
                        aria-current={on ? 'page' : undefined}
                        data-testid={`insights-nav-${s.id}`}
                        onClick={() => go(s.id as HubSectionId)}
                        className={cn(
                          'group flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-label transition',
                          on
                            ? 'sc-ins-vivid shadow-md'
                            : 'text-text-muted hover:bg-accent-soft hover:text-text',
                        )}
                      >
                        <HubIcon section={s.id as HubSectionId} size={26} />
                        <span className="truncate">{s.label}</span>
                      </button>
                    </Look>
                  );
                })}
            </div>
          ))}
        </nav>

        <Look section={section} className="min-w-0 flex-1 space-y-4">
          <Hero
            key={section}
            info={info}
            d={isData(section) ? (data ?? undefined) : undefined}
            compare={compare}
            live={live}
            online={online}
            onOpen={(id) => setMetric({ id, v: data!.metrics[id]! })}
          />
          {section === 'goals' ? (
            <GoalsSection
              side={SIDE}
              linked={access.data?.social !== 'not_linked'}
              online={online}
            />
          ) : section === 'reports' ? (
            <ReportsSection
              side={SIDE}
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
                <SectionBody
                  d={data}
                  sel={sel}
                  join={
                    <Look section="social">
                      <JoinCard workSpace={workSpace} />
                    </Look>
                  }
                />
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
        </Look>
      </div>

      <HowWeCount open={help} section={section} onClose={() => setHelp(false)} />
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
    <section
      className="sc-ins-vivid relative isolate overflow-hidden rounded-3xl p-5 shadow-lg sm:p-7"
      data-testid="insights-join"
    >
      <span className="sc-ins-orb -right-10 -top-24 size-72" aria-hidden />
      <div className="flex flex-wrap items-center gap-5">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="font-display text-h3">Switch on your social figures</h2>
          <p className="mt-1 max-w-2xl text-label">
            {allowed
              ? 'Followers, posts and stories belong to a SampConnect Network profile. Join, and they are counted here from then on. Your work figures are in Work Analytics.'
              : (link.data?.reason ?? 'SampConnect Network is turned off for your organization.')}
          </p>
          {error ? (
            <p role="alert" className="mt-2 text-label font-semibold">
              {error}
            </p>
          ) : null}
        </div>
        {allowed && link.data ? (
          <Button
            variant="secondary"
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
      </div>
      <ul className="mt-5 flex flex-wrap gap-2" aria-label="What is counted after joining">
        {(['audience', 'social', 'engagement', 'stories', 'networking', 'content'] as const).map(
          (id, i) => (
            <li
              key={id}
              className="sc-ins-rise flex items-center gap-2 rounded-xl bg-black/25 py-1.5 pl-1.5 pr-3 text-meta"
              style={{ ['--i' as string]: i }}
            >
              <HubIcon section={id} size={28} />
              {sectionsHere().find((s) => s.id === id)!.label}
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function HowWeCount({
  open,
  section,
  onClose,
}: {
  open: boolean;
  section: HubSectionId;
  onClose: () => void;
}) {
  const [picked, setPicked] = React.useState<HubDataSectionId>('overview');
  React.useEffect(() => {
    if (open) setPicked(isData(section) ? section : 'overview');
  }, [open, section]);
  const ids = sideMetrics(picked, SIDE);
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
          {sectionsHere()
            .filter((s) => hubDataSections(SIDE).includes(s.id as HubDataSectionId))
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
