'use client';
import * as React from 'react';
import {
  Activity,
  ArrowRight,
  CalendarCheck,
  CircleCheck,
  Clapperboard,
  Crown,
  Flame,
  Hash,
  Lightbulb,
  Lock,
  MessagesSquare,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import {
  HUB_DONUTS,
  SIDE_LEAD,
  durationText,
  hubSections,
  sideClusters,
  sideMetrics,
  sideStack,
  sideTrends,
  type HubDataSectionId,
  type HubFinding,
  type HubGap,
  type HubMetricId,
  type HubSectionData,
  type InsightAchievement,
} from '@sampledge/contracts';
import { Badge, Button, Card, cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useInsights, type InsightsSelection } from '@/lib/insights';
import { AchievementsTimeline } from '../celebrations/achievements';
import { CalendarGrid, HourHeatmap, Ring, SERIES_COLORS, fmtNum } from './charts';
import { ContentBrowser, StoryList } from './content';
import { GroupsPanel } from './groups';
import {
  BarsPanel,
  BreakdownPanel,
  Empty,
  Metric,
  Panel,
  TrendPanel,
  longDate,
  useHub,
} from './parts';

/** The body of each data section. Every section shares one rhythm, with its own contents. */

/** Colour of a figure family, the same wherever it shows. */
const FAMILY: Partial<Record<HubDataSectionId, string>> = {
  audience: SERIES_COLORS[0],
  networking: SERIES_COLORS[0],
  social: SERIES_COLORS[2],
  engagement: SERIES_COLORS[2],
  content: SERIES_COLORS[2],
  stories: SERIES_COLORS[5],
  communication: SERIES_COLORS[4],
  calls: SERIES_COLORS[4],
  groups: SERIES_COLORS[4],
  productivity: SERIES_COLORS[1],
  streaks: SERIES_COLORS[3],
  rewards: SERIES_COLORS[3],
};

const has = (d: HubSectionData, id: HubMetricId) => !!d.metrics[id];

function MetricStrip({ d, ids, color }: { d: HubSectionData; ids: HubMetricId[]; color: string }) {
  const list = ids.filter((id) => has(d, id));
  if (!list.length) return null;
  return (
    <Card className="grid grid-cols-2 gap-1 p-2 sm:grid-cols-3 xl:grid-cols-4">
      {list.map((id) => (
        <Metric key={id} id={id} v={d.metrics[id]!} color={color} />
      ))}
    </Card>
  );
}

export function SectionBody({
  d,
  sel,
  join,
}: {
  d: HubSectionData;
  sel: InsightsSelection;
  /** Shown where social figures would be, for a work account that hasn't joined. */
  join: React.ReactNode;
}) {
  const { side } = useHub();
  if (d.section === 'overview') return <Overview d={d} join={join} />;
  if (d.section === 'insights') return <Findings d={d} join={join} />;
  const color = FAMILY[d.section] ?? 'var(--sc-color-accent)';
  const ids = sideMetrics(d.section, side).filter((id) => has(d, id));
  if (!ids.length) return <>{join}</>;
  const extra = (Object.keys(d.metrics) as HubMetricId[]).filter((id) => !ids.includes(id));
  const stack = sideStack(d.section, side);
  const b = d.breakdowns;
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {ids.slice(0, 4).map((id) => (
          <Metric key={id} id={id} v={d.metrics[id]!} lead color={color} />
        ))}
      </div>
      <Extras d={d} sel={sel} place="top" />
      <TrendPanel metrics={sideTrends(d.section, side)} values={d.metrics} colorOf={() => color} />
      <MetricStrip d={d} ids={[...ids.slice(4), ...extra]} color={color} />
      {/* A panel left alone in the last row takes the whole row. */}
      <div className="grid gap-4 xl:grid-cols-2 xl:[&>*:last-child:nth-child(odd)]:col-span-2">
        {stack ? (
          <BarsPanel
            title={stack.title}
            metrics={stack.metrics}
            values={d.metrics}
            stacked={!stack.side}
          />
        ) : null}
        {Object.entries(b).map(([k, x]) => (
          <BreakdownPanel key={k} b={x} form={HUB_DONUTS.has(k) ? 'donut' : 'bars'} />
        ))}
        {Object.entries(d.heatmaps)
          .filter(([, h]) => h.grid.flat().some((n) => n))
          .map(([k, h]) => (
            <Panel key={k} title={h.title} subtitle={`By weekday and hour in ${d.tz}`}>
              <HourHeatmap grid={h.grid} noun={h.noun} />
            </Panel>
          ))}
      </div>
      {d.calendar?.days.length ? <CalendarPanel d={d} /> : null}
      <Extras d={d} sel={sel} place="bottom" />
    </>
  );
}

function CalendarPanel({ d }: { d: HubSectionData }) {
  const hub = useHub();
  return (
    <Panel title="Activity calendar" subtitle={`${d.calendar!.title} per day`}>
      <CalendarGrid
        days={d.calendar!.days}
        noun={d.calendar!.noun}
        onPick={(day) => hub.zoom(day, day)}
      />
    </Panel>
  );
}

function Extras({
  d,
  sel,
  place,
}: {
  d: HubSectionData;
  sel: InsightsSelection;
  place: 'top' | 'bottom';
}) {
  if (place === 'top') {
    if (d.section === 'streaks') return <Streaks d={d} />;
    return null;
  }
  switch (d.section) {
    case 'social':
      return <ContentBrowser sel={sel} type="post" title="Your posts" />;
    case 'content':
      return (
        <>
          <Topics d={d} />
          <ContentBrowser sel={sel} type="all" title="All content" />
        </>
      );
    case 'stories':
      return <StoryList d={d} />;
    case 'groups':
      return <GroupsPanel d={d} sel={sel} />;
    case 'calls':
      return <Meetings d={d} />;
    case 'rewards':
      return <Rewards d={d} sel={sel} />;
    default:
      return null;
  }
}

// ─── overview ────────────────────────────────────────────────────────────────

function Overview({ d, join }: { d: HubSectionData; join: React.ReactNode }) {
  const hub = useHub();
  const { side } = hub;
  const linked = side === 'work' || d.social === 'linked';
  const colors: Partial<Record<HubMetricId, string>> = {
    followers: FAMILY.audience,
    engagements: FAMILY.engagement,
    messagesSent: FAMILY.communication,
    callSeconds: FAMILY.calls,
    tasksCompleted: FAMILY.productivity,
    meetingsAttended: FAMILY.groups,
    streakCurrent: FAMILY.streaks,
  };
  // Without a profile there is little to draw yet, so the way to get there comes first.
  const quiet = !linked && !d.findings?.length;
  return (
    <>
      {linked ? null : join}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {SIDE_LEAD[side]
          .filter((id) => has(d, id))
          .map((id) => (
            <Metric key={id} id={id} v={d.metrics[id]!} lead color={colors[id]} />
          ))}
      </div>
      <div className={quiet ? 'hidden' : 'grid gap-4 xl:grid-cols-3'}>
        <TrendPanel
          className="xl:col-span-2"
          title="Over time"
          metrics={sideTrends('overview', side)}
          values={d.metrics}
        />
        <Panel
          title="Worth knowing"
          subtitle="Found in your own numbers"
          action={
            <Button variant="ghost" size="sm" onClick={() => hub.go('insights')}>
              All <ArrowRight className="size-4" />
            </Button>
          }
        >
          {d.findings?.length ? (
            <ul className="space-y-3">
              {d.findings.map((f) => (
                <li key={f.id}>
                  <FindingRow f={f} />
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              icon={Lightbulb}
              title="No patterns yet"
              text="Insights show here once there is enough activity to be sure of them."
            />
          )}
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {sideClusters(side)
          .filter((c) => (linked || !c.social) && c.ids.some((id) => has(d, id)))
          .map((c) => (
            <Card key={c.section} className="p-3">
              <button
                type="button"
                onClick={() => hub.go(c.section)}
                className="group flex w-full items-center justify-between rounded-lg px-3 py-2 text-left hover:bg-surface-raised"
              >
                <span className="font-display text-h4 text-text">{c.title}</span>
                <ArrowRight className="size-4 text-text-subtle transition group-hover:translate-x-0.5 group-hover:text-accent" />
              </button>
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                {c.ids
                  .filter((id) => has(d, id))
                  .map((id) => (
                    <Metric key={id} id={id} v={d.metrics[id]!} color={FAMILY[c.section]} />
                  ))}
              </div>
            </Card>
          ))}
        <BreakdownPanel b={d.breakdowns.actions} form="donut" />
        <BreakdownPanel b={d.breakdowns.engagementMix} form="donut" />
      </div>
    </>
  );
}

// ─── smart insights ──────────────────────────────────────────────────────────

const TONE: Record<HubFinding['tone'], { icon: typeof TrendingUp; cls: string }> = {
  up: { icon: TrendingUp, cls: 'bg-success/15 text-success' },
  down: { icon: TrendingDown, cls: 'bg-danger/15 text-danger' },
  record: { icon: Trophy, cls: 'bg-warning/15 text-warning' },
  pattern: { icon: Activity, cls: 'bg-accent-soft text-accent' },
  idea: { icon: Lightbulb, cls: 'bg-accent-soft text-accent' },
};

function FindingRow({ f }: { f: HubFinding }) {
  const hub = useHub();
  const { icon: Icon, cls } = TONE[f.tone];
  return (
    <button
      type="button"
      onClick={() => hub.go(f.section)}
      className="flex w-full gap-3 rounded-xl p-2 text-left transition hover:bg-surface-raised"
    >
      <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', cls)}>
        <Icon className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-label text-text">{f.title}</span>
        <span className="block text-meta text-text-muted">{f.detail}</span>
      </span>
    </button>
  );
}

const AREAS: [HubFinding['area'] | 'all', string][] = [
  ['all', 'All'],
  ['growth', 'Growth'],
  ['engagement', 'Engagement'],
  ['content', 'Content'],
  ['networking', 'Networking'],
  ['activity', 'Activity'],
];

function Findings({ d, join }: { d: HubSectionData; join: React.ReactNode }) {
  const hub = useHub();
  const [area, setArea] = React.useState<HubFinding['area'] | 'all'>('all');
  const all = d.findings ?? [];
  const list = all.filter((f) => area === 'all' || f.area === area);
  return (
    <>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Kind of insight">
        {AREAS.filter(([id]) => id === 'all' || all.some((f) => f.area === id)).map(
          ([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={area === id}
              onClick={() => setArea(id)}
              className={cn(
                'rounded-full border px-3 py-1 text-meta transition',
                area === id
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border text-text-muted hover:text-text',
              )}
            >
              {label}
            </button>
          ),
        )}
      </div>
      {list.length ? (
        <div className="grid gap-4 lg:grid-cols-2" data-testid="findings">
          {list.map((f) => {
            const { icon: Icon, cls } = TONE[f.tone];
            return (
              <Card key={f.id} className="flex flex-col gap-3 p-5">
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      'flex size-10 shrink-0 items-center justify-center rounded-xl',
                      cls,
                    )}
                  >
                    <Icon className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-display text-h4 text-text">{f.title}</h2>
                    <p className="text-meta text-text-muted">{f.detail}</p>
                  </div>
                </div>
                <dl className="mt-auto flex flex-wrap gap-2">
                  {f.evidence.map((e) => (
                    <div key={e.label} className="rounded-lg bg-surface-raised px-3 py-1.5">
                      <dt className="text-meta text-text-subtle">{e.label}</dt>
                      <dd className="text-label tabular-nums text-text">{e.value}</dd>
                    </div>
                  ))}
                </dl>
                <Button
                  variant="link"
                  size="sm"
                  className="self-start"
                  onClick={() => hub.go(f.section)}
                >
                  See {hubSections(hub.side).find((s) => s.id === f.section)?.label}{' '}
                  <ArrowRight className="size-4" />
                </Button>
              </Card>
            );
          })}
        </div>
      ) : (
        <Empty
          icon={Lightbulb}
          title="Nothing certain enough to say yet"
          text="An insight only shows when your own activity backs it up. What is still needed is listed below."
        />
      )}
      {hub.side === 'work' || d.social === 'linked' ? null : join}
      {d.gaps?.length ? <Gaps gaps={d.gaps} /> : null}
    </>
  );
}

function Gaps({ gaps }: { gaps: HubGap[] }) {
  return (
    <Panel
      title="Not enough data yet"
      subtitle="What each of these needs before it can tell you something"
    >
      <ul className="grid gap-3 md:grid-cols-2">
        {gaps.map((g) => (
          <li
            key={g.id}
            className="flex items-center gap-3 rounded-xl border border-dashed border-border p-3"
          >
            <Ring
              percent={(g.have / g.target) * 100}
              size={48}
              stroke={5}
              label={`${g.have} of ${g.target}`}
            >
              <span className="text-meta tabular-nums text-text">
                {g.have}/{g.target}
              </span>
            </Ring>
            <div className="min-w-0">
              <p className="text-label text-text">{g.title}</p>
              <p className="text-meta text-text-muted">{g.need}</p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ─── content ─────────────────────────────────────────────────────────────────

function Topics({ d }: { d: HubSectionData }) {
  return (
    <Panel title="Topics" subtitle="Your hashtags, by the interactions their posts got">
      {d.topics?.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-label">
            <thead>
              <tr className="text-left text-meta text-text-subtle">
                <th className="pb-2 font-normal">Topic</th>
                <th className="pb-2 text-right font-normal">Posts</th>
                <th className="pb-2 text-right font-normal">Interactions</th>
                <th className="pb-2 text-right font-normal">Average per post</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {d.topics.slice(0, 10).map((t) => (
                <tr key={t.tag}>
                  <td className="py-2 text-text">#{t.tag}</td>
                  <td className="py-2 text-right tabular-nums text-text-muted">{t.posts}</td>
                  <td className="py-2 text-right tabular-nums text-text-muted">
                    {fmtNum(t.engagements)}
                  </td>
                  <td className="py-2 text-right tabular-nums text-text">
                    {fmtNum(t.avgEngagements)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          icon={Hash}
          title="No topics in this period"
          text="Add hashtags to your posts to see which subjects your audience responds to."
        />
      )}
    </Panel>
  );
}

// ─── calls ───────────────────────────────────────────────────────────────────

function Meetings({ d }: { d: HubSectionData }) {
  const { session } = useAuth();
  return (
    <Panel title="Meetings that took place" subtitle="Who came is a number, never a list of names">
      {d.meetings?.length ? (
        <ul className="divide-y divide-border">
          {d.meetings.slice(0, 15).map((m) => (
            <li key={m.meetingId} className="flex items-center gap-3 py-2.5">
              <Ring
                percent={m.invited ? (m.joined / m.invited) * 100 : 0}
                size={42}
                stroke={5}
                label={`${m.joined} of ${m.invited} joined`}
                color={SERIES_COLORS[4]}
              >
                <span className="text-[11px] tabular-nums text-text">
                  {m.joined}/{m.invited}
                </span>
              </Ring>
              <div className="min-w-0 flex-1">
                <p className="truncate text-label text-text">{m.title}</p>
                <p className="text-meta text-text-subtle">
                  {new Date(m.startsAt).toLocaleString([], {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                  {m.organizer ? ' · you organized it' : ''}
                </p>
              </div>
              <Badge tone={m.attended ? 'success' : 'neutral'}>
                {m.attended ? durationText(m.seconds) : 'Missed'}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          icon={CalendarCheck}
          title="No meetings took place in this period"
          text={
            session
              ? 'A meeting counts once someone joins its call. Schedule one from Calendar.'
              : ''
          }
        />
      )}
    </Panel>
  );
}

// ─── streaks and rewards ─────────────────────────────────────────────────────

function Streaks({ d }: { d: HubSectionData }) {
  const streaks = d.streaks ?? [];
  const missions = d.missions ?? [];
  const done = missions.filter((m) => m.done).length;
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Panel title="Your streaks" className="xl:col-span-2">
        {streaks.some((s) => s.longest) ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {streaks
              .filter((s) => s.longest)
              .map((s) => (
                <li
                  key={s.kind}
                  className="flex items-center gap-3 rounded-xl bg-surface-raised p-3"
                >
                  <Ring
                    percent={
                      s.nextMilestone ? (s.current / s.nextMilestone) * 100 : s.current ? 100 : 0
                    }
                    size={56}
                    stroke={6}
                    color={s.color}
                    label={`${s.title}: ${s.current} days`}
                  >
                    <span aria-hidden className="text-lg">
                      {s.emoji}
                    </span>
                  </Ring>
                  <div className="min-w-0">
                    <p className="text-label text-text">{s.title}</p>
                    <p className="text-meta text-text-muted">
                      {s.current} now · {s.longest} at best
                    </p>
                    <p className="text-meta text-text-subtle">
                      {s.nextMilestone && s.current
                        ? `${s.nextMilestone - s.current} more to ${s.nextMilestone} days`
                        : `${s.totalDays} ${s.totalDays === 1 ? 'day' : 'days'} counted`}
                    </p>
                  </div>
                </li>
              ))}
          </ul>
        ) : (
          <Empty
            icon={Flame}
            title="No streak yet"
            text="Share a status, post, play or comment two days in a row to start one."
          />
        )}
      </Panel>
      <Panel title="Today’s challenges" subtitle={`${done} of ${missions.length} done`}>
        <ul className="space-y-2">
          {missions.map((m) => (
            <li key={m.id} className="flex items-center gap-2.5 text-label">
              <span
                aria-hidden
                className={cn(
                  'flex size-7 shrink-0 items-center justify-center rounded-full',
                  m.done ? 'bg-success/15 text-success' : 'bg-surface-sunken',
                )}
              >
                {m.done ? <CircleCheck className="size-4" /> : m.emoji}
              </span>
              <span
                className={cn(
                  'min-w-0 flex-1 truncate',
                  m.done ? 'text-text-subtle line-through' : 'text-text',
                )}
              >
                {m.title}
              </span>
              <span className="tabular-nums text-meta text-text-subtle">
                {Math.min(m.progress, m.goal)}/{m.goal}
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

const TIER: Record<InsightAchievement['tier'], string> = {
  bronze: 'from-[#c2803e] to-[#f0b27a]',
  silver: 'from-[#8e9aaf] to-[#dfe6f0]',
  gold: 'from-[#d4a017] to-[#ffe082]',
  platinum: 'from-[#6d5bd0] to-[#7ee8fa]',
};

function Rewards({ d, sel }: { d: HubSectionData; sel: InsightsSelection }) {
  const { session } = useAuth();
  const badges = d.badges ?? [];
  return (
    <>
      <Panel
        title="Your badges"
        subtitle={`${badges.length} earned with streaks, posts, games and community`}
      >
        {badges.length ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {badges.map((b) => (
              <li key={b.id} className="flex items-center gap-3 rounded-xl bg-surface-raised p-3">
                <span aria-hidden className="text-2xl">
                  {b.emoji}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-label text-text">{b.title}</p>
                  <p className="text-meta text-text-muted">{b.description}</p>
                  {b.earnedAt ? (
                    <p className="text-meta text-text-subtle">
                      {longDate(b.earnedAt.slice(0, 10))}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            icon={Trophy}
            title="Your first badge is close"
            text="Badges come from real activity: a 3-day streak, your first post, your first win."
          />
        )}
      </Panel>
      {d.social === 'linked' ? <Milestones sel={sel} /> : null}
      {/* Your own achievements (added by you, milestones, birthdays): docs/celebrations.md */}
      <Card className="p-5">
        <AchievementsTimeline userId={session!.user.userId} />
      </Card>
    </>
  );
}

/** Audience milestones and best months (docs/insights.md → Achievements). */
function Milestones({ sel }: { sel: InsightsSelection }) {
  const { data } = useInsights(sel);
  if (!data) return null;
  const earned = data.achievements.filter((a) => a.earnedAt);
  const next = data.achievements.filter((a) => !a.earnedAt);
  const r = data.records;
  const month = (m: string) =>
    new Date(`${m}-15T00:00:00Z`).toLocaleDateString([], {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  const months = [
    r.bestMonth && [
      'Best month for interactions',
      month(r.bestMonth.month),
      r.bestMonth.engagements,
    ],
    r.bestFollowerMonth && [
      'Best month for new followers',
      month(r.bestFollowerMonth.month),
      r.bestFollowerMonth.gained,
    ],
    r.bestImpressionMonth && [
      'Best month for impressions',
      month(r.bestImpressionMonth.month),
      r.bestImpressionMonth.impressions,
    ],
  ].filter((x): x is [string, string, number] => !!x);
  return (
    <Panel
      title="Audience milestones"
      subtitle="Reached with followers, visits and views, all time"
    >
      {months.length ? (
        <dl className="mb-4 grid gap-3 sm:grid-cols-3">
          {months.map(([label, m, n]) => (
            <div key={label} className="rounded-xl bg-surface-raised p-3">
              <dt className="flex items-center gap-1.5 text-meta text-text-subtle">
                <Crown className="size-3.5 text-warning" /> {label}
              </dt>
              <dd className="text-label text-text">
                {m} <span className="text-text-muted">({fmtNum(n)})</span>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="achievements">
        {earned.map((a) => (
          <li key={a.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
            <span
              className={cn(
                'sc-badge-shine flex size-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-white shadow',
                TIER[a.tier],
              )}
            >
              <Trophy className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-label text-text">
                {a.title} {a.inPeriod ? <Badge tone="success">New</Badge> : null}
              </p>
              <p className="text-meta text-text-subtle">{longDate(a.earnedAt!.slice(0, 10))}</p>
            </div>
          </li>
        ))}
        {next.map((a) => (
          <li
            key={a.id}
            className="flex items-center gap-3 rounded-xl border border-dashed border-border p-3"
          >
            <Ring
              percent={a.progress ? (a.progress.current / a.progress.target) * 100 : 0}
              size={44}
              stroke={5}
              label={`${a.title}: ${a.progress?.current ?? 0} of ${a.progress?.target ?? 0}`}
            >
              <Lock className="size-4 text-text-subtle" />
            </Ring>
            <div className="min-w-0">
              <p className="text-label text-text">{a.title}</p>
              {a.progress ? (
                <p className="text-meta tabular-nums text-text-subtle">
                  {fmtNum(a.progress.current)} of {fmtNum(a.progress.target)}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
