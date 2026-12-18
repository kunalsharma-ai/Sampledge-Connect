'use client';
import * as React from 'react';
import { BarChart3, Info, Settings2, Trophy } from 'lucide-react';
import {
  CHALLENGE_LENGTHS,
  PERF_CATEGORY_INFO,
  PERF_LEVELS,
  PERF_LEVEL_INFO,
  PERF_MODE_COLORS,
  PERF_MODE_LABELS,
  challengeLabel,
  type BrainPerfMe,
  type PerfCategory,
  type PerfMode,
} from '@sampledge/contracts';
import { Dialog, DialogContent, StateView, cn } from '@sampledge/ui';
import { useBrainPerfApi, useBrainPerfLive } from '@/lib/brain-performance';
import {
  CategoryCard,
  ScoreRing,
  Section,
  Stat,
  TrendChart,
  fmtMs,
  pct,
  useCountUp,
} from './parts';
import { PerfLeaderboard } from './leaderboard';
import { PerfAdmin } from './admin';
import './performance.css';

type Tab = 'overview' | 'leaderboard' | 'admin';

/**
 * EMPLOYEE INTELLIGENCE & BRAIN PERFORMANCE CENTER (docs/brain-performance.md). Work side only,
 * inside the Brain & Skills Arena. `onPractise` opens the arena on a category and mode.
 */
export function BrainPerformanceCenter({
  onPractise,
}: {
  onPractise?: (category: PerfCategory, mode: PerfMode) => void;
}) {
  const api = useBrainPerfApi();
  const { data, error, reload } = useBrainPerfLive(api.me);
  const [tab, setTab] = React.useState<Tab>('overview');
  if (error)
    return <StateView state="error" title="Couldn't load your dashboard" description={error} />;
  if (!data) return <StateView state="loading" title="Loading your performance…" />;
  const tabs: [Tab, string, React.ReactNode][] = [
    ['overview', 'My performance', <BarChart3 key="o" className="size-4" />],
    ['leaderboard', 'Leaderboard', <Trophy key="l" className="size-4" />],
    ...(data.canManage || data.canReport
      ? ([['admin', 'Rules & reports', <Settings2 key="a" className="size-4" />]] as [
          Tab,
          string,
          React.ReactNode,
        ][])
      : []),
  ];
  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 md:p-6"
      data-testid="brain-performance"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-meta font-semibold uppercase tracking-[0.2em] text-accent">
            Employee Intelligence &amp; Brain Performance Center
          </div>
          <h1 className="text-title font-extrabold">Brain Performance Center</h1>
          <p className="flex items-center gap-1.5 text-meta text-text-muted">
            <span className="bp-pulse inline-block size-2 rounded-full bg-success" aria-hidden />{' '}
            Live dashboard · updates after every arena game
          </p>
        </div>
        <nav className="flex gap-1 rounded-full border border-border bg-surface p-1" role="tablist">
          {tabs.map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-label font-semibold',
                tab === id ? 'bg-accent text-accent-fg' : 'text-text-muted hover:text-text',
              )}
            >
              {icon}
              {label}
            </button>
          ))}
        </nav>
      </header>
      {!data.rules.enabled ? (
        <div className="rounded-2xl border border-warning/40 bg-warning/10 p-3 text-label">
          Performance tracking is paused by your workspace. Games you play now still earn points but
          don&apos;t change these scores.
        </div>
      ) : null}
      {tab === 'overview' ? <Overview data={data} onPractise={onPractise} /> : null}
      {tab === 'leaderboard' ? <PerfLeaderboard me={data} onPrefs={reload} /> : null}
      {tab === 'admin' ? <PerfAdmin me={data} /> : null}
      <p className="text-center text-meta text-text-subtle">{data.disclaimer}</p>
    </div>
  );
}

function Overview({
  data,
  onPractise,
}: {
  data: BrainPerfMe;
  onPractise?: (category: PerfCategory, mode: PerfMode) => void;
}) {
  const s = data.snapshot;
  const lvl = PERF_LEVEL_INFO[s.level.level];
  const next = s.level.next ? PERF_LEVEL_INFO[s.level.next] : null;
  const index = useCountUp(s.index);
  const [period, setPeriod] = React.useState<'weekly' | 'monthly'>('weekly');
  const [how, setHow] = React.useState(false);
  const T = s.totals;
  return (
    <>
      {/* 1. Personal performance overview */}
      <section
        className="bp-hero rounded-[2rem] border border-border p-5 md:p-8"
        style={{ ['--bp-a' as string]: lvl.colors[0], ['--bp-b' as string]: lvl.colors[1] }}
        data-testid="bp-hero"
      >
        <div className="relative grid items-center gap-6 lg:grid-cols-[1fr_auto_1fr]">
          <div className="grid grid-cols-2 gap-3">
            <Stat
              icon="🪙"
              label="Total game points"
              value={T.points.toLocaleString('en')}
              delay={80}
            />
            <Stat icon="🎯" label="Overall accuracy" value={pct(T.accuracy)} delay={140} />
            <Stat icon="🎮" label="Games completed" value={T.runs} delay={200} />
            <Stat icon="⏱️" label="Practice hours" value={T.hours} delay={260} />
            <Stat icon="⚡" label="Avg response" value={fmtMs(T.avgResponseMs)} delay={320} />
            <Stat
              icon="🔥"
              label="Practice streak"
              value={`${T.streak} day${T.streak === 1 ? '' : 's'}`}
              hint={`Best ${T.bestStreak}`}
              delay={380}
            />
          </div>
          <div className="flex flex-col items-center gap-2 text-center">
            <div className="text-meta font-bold uppercase tracking-[0.25em] text-text-muted">
              Game-based brain performance
            </div>
            <ScoreRing id="hero" value={s.index} colors={lvl.colors} size={250} stroke={18}>
              <div>
                <div
                  className="text-[3.25rem] font-black leading-none tabular-nums"
                  data-testid="bp-index"
                >
                  {s.index == null ? '–' : Math.round(index)}
                  <span className="text-title font-bold text-text-muted">/100</span>
                </div>
                <div
                  className="mt-1 text-meta font-extrabold uppercase tracking-widest"
                  style={{ color: lvl.colors[0] }}
                >
                  {lvl.label} level
                </div>
              </div>
            </ScoreRing>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span
                className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-label font-bold text-white shadow"
                style={{ background: `linear-gradient(90deg, ${lvl.colors[0]}, ${lvl.colors[1]})` }}
              >
                {lvl.badge} {lvl.label}
              </span>
              <span
                className="rounded-full border border-border bg-surface px-3 py-1 text-label"
                title={data.iqStyleLabel}
                data-testid="bp-iq"
              >
                IQ-style <b className="tabular-nums">{s.iqStyle ?? '–'}</b>
              </span>
            </div>
            <p className="max-w-xs text-meta text-text-muted">
              {data.iqStyleLabel}
              {s.provisional ? ' · early estimate: play more categories for a steadier score' : ''}
            </p>
            <button
              type="button"
              onClick={() => setHow(true)}
              className="inline-flex items-center gap-1 text-meta font-semibold text-accent hover:underline"
            >
              <Info className="size-3.5" /> How is this worked out?
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Stat
              icon="🏆"
              label="Current ranking"
              value={data.rank ? `#${data.rank.rank}` : '–'}
              hint={
                data.rank
                  ? `of ${data.rank.of}${data.rank.optedIn ? '' : ' · only you see this'}`
                  : 'Leaderboard off'
              }
              delay={120}
            />
            <Stat
              icon="⭐"
              label="Personal best"
              value={T.personalBest ?? '–'}
              hint="Best single game score"
              delay={180}
            />
            <Stat
              icon="📈"
              label="Improvement"
              value={
                T.improvementPct == null
                  ? '–'
                  : `${T.improvementPct > 0 ? '+' : ''}${T.improvementPct}%`
              }
              hint="Last 30 days vs the 30 before"
              delay={240}
            />
            <Stat
              icon="🎖️"
              label="Highest achievement"
              value={
                <span className="text-body">
                  {s.highestAchievement
                    ? `${s.highestAchievement.emoji} ${s.highestAchievement.title}`
                    : '–'}
                </span>
              }
              delay={300}
            />
          </div>
        </div>
        {/* Level ladder */}
        <div
          className="relative mt-6 rounded-2xl border border-border bg-surface/70 p-4 backdrop-blur"
          data-testid="bp-levels"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-label font-semibold">
              {next ? (
                <>
                  Next: {next.badge} {next.label} · {Math.round(s.level.progress * 100)}%
                </>
              ) : (
                'Top level reached'
              )}
            </div>
            {s.level.needs.length ? (
              <div className="text-meta text-text-muted">
                Still needed: {s.level.needs.join(' · ')}
              </div>
            ) : null}
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-border">
            <div
              className="bp-bar h-full rounded-full"
              style={{
                width: `${Math.round(s.level.progress * 100)}%`,
                background: `linear-gradient(90deg, ${lvl.colors[0]}, ${(next ?? lvl).colors[1]})`,
              }}
            />
          </div>
          <ol className="mt-3 grid grid-cols-7 gap-1">
            {PERF_LEVELS.map((l, i) => {
              const info = PERF_LEVEL_INFO[l];
              const here = PERF_LEVELS.indexOf(s.level.level);
              return (
                <li
                  key={l}
                  className="flex flex-col items-center gap-1 text-center"
                  title={`${info.label}: index ${data.rules.levels[l].minIndex}+, ${data.rules.levels[l].minPoints.toLocaleString('en')} points`}
                >
                  <span
                    className={cn(
                      'grid size-9 place-items-center rounded-full text-lg',
                      i <= here ? 'shadow-md' : 'opacity-40 grayscale',
                    )}
                    style={{
                      background: `linear-gradient(135deg, ${info.colors[0]}, ${info.colors[1]})`,
                    }}
                  >
                    {info.badge}
                  </span>
                  <span
                    className={cn(
                      'text-[10px] leading-tight',
                      i === here ? 'font-bold' : 'text-text-muted',
                    )}
                  >
                    {l === 'genius' ? 'Genius-Level' : info.label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* 2. Intelligence categories */}
      <Section
        title="Intelligence categories"
        subtitle="Each category is scored on its own, from your recent games"
      >
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {s.categories.map((c, i) => (
            <CategoryCard
              key={c.category}
              c={c}
              delay={i * 70}
              onPractise={
                onPractise ? () => onPractise(c.category, c.hardestMode ?? 'easy') : undefined
              }
            />
          ))}
        </div>
      </Section>

      {/* 3. Difficulty progression */}
      <Section
        title="Difficulty progression"
        subtitle="Different arena games cleared on each mode (70%+ accuracy)"
        testId="bp-modes"
      >
        <div className="grid gap-3 md:grid-cols-4">
          {s.modes.map((m, i) => (
            <div
              key={m.mode}
              className="bp-card rounded-2xl border border-border bg-surface p-4"
              style={{ animationDelay: `${i * 80}ms` }}
            >
              <div className="flex items-center justify-between">
                <span className="text-label font-bold">{PERF_MODE_LABELS[m.mode]}</span>
                <span className="text-title font-extrabold tabular-nums">{m.pct}%</span>
              </div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-border">
                <div
                  className="bp-bar h-full rounded-full"
                  style={{
                    width: `${m.pct}%`,
                    background: `linear-gradient(90deg, ${PERF_MODE_COLORS[m.mode][0]}, ${PERF_MODE_COLORS[m.mode][1]})`,
                  }}
                />
              </div>
              <div className="mt-1 text-meta text-text-muted">
                {m.cleared} of {m.total} games · {m.runs} played · timer {data.rules.timers[m.mode]}
                s
              </div>
            </div>
          ))}
        </div>
        <p className="text-meta text-text-muted">
          Challenge lengths: {CHALLENGE_LENGTHS.map((c) => challengeLabel(c)).join(' · ')}
        </p>
      </Section>

      {/* 4. Performance analytics */}
      <Section
        title="Performance analytics"
        subtitle="Average game score with accuracy behind it"
        right={
          <div className="flex gap-1 rounded-full border border-border bg-surface p-1">
            {(['weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                aria-pressed={period === p}
                className={cn(
                  'rounded-full px-3 py-1 text-meta font-semibold capitalize',
                  period === p ? 'bg-accent text-accent-fg' : 'text-text-muted',
                )}
              >
                {p}
              </button>
            ))}
          </div>
        }
      >
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <TrendChart
              key={period}
              points={period === 'weekly' ? s.weekly : s.monthly}
              label={`${period} performance`}
            />
          </div>
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
            <div className="text-label font-semibold">Index history</div>
            <Spark values={data.history.map((h) => h.index)} />
            <div className="grid grid-cols-2 gap-2 text-meta">
              {(period === 'weekly' ? s.weekly : s.monthly).slice(-2).map((p, i) => (
                <div key={p.from} className="rounded-xl bg-surface-raised p-2">
                  <div className="text-text-muted">
                    {i ? 'This' : 'Previous'} {period === 'weekly' ? 'week' : 'month'}
                  </div>
                  <div className="text-label font-bold">{p.runs} games</div>
                  <div className="text-text-muted">
                    {pct(p.accuracy)} · {fmtMs(p.avgSolveMs)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Section>

      {/* 5. Achievements */}
      <Section
        title="Achievements"
        subtitle={`${s.achievements.filter((a) => a.earned).length} of ${s.achievements.length} earned`}
        testId="bp-achievements"
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {s.achievements.map((a, i) => (
            <div
              key={a.id}
              className={cn(
                'flex flex-col items-center gap-1 rounded-2xl border border-border p-3 text-center',
                a.earned ? 'bp-badge-earned bg-surface' : 'bg-surface/50',
              )}
              style={{ animationDelay: `${i * 50}ms` }}
              title={a.description}
            >
              <span className={cn('text-3xl', !a.earned && 'opacity-40 grayscale')}>{a.emoji}</span>
              <span className="text-meta font-bold">{a.title}</span>
              {a.earned ? (
                <span className="text-[10px] font-semibold uppercase text-success">Earned</span>
              ) : (
                <div className="h-1 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="bp-bar h-full bg-accent"
                    style={{ width: `${Math.round(a.progress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </Section>

      {/* 7. Recommended practice (6 = leaderboard tab) */}
      <Section title="Recommended practice" subtitle="Picked from your actual results">
        <div className="grid gap-3 md:grid-cols-3">
          {s.recommended.map((t) => {
            const info = PERF_CATEGORY_INFO[t.category];
            return (
              <div
                key={t.category}
                className="bp-card flex items-center gap-3 rounded-2xl border border-border bg-surface p-4"
                style={{ ['--bp-a' as string]: info.colors[0] }}
              >
                <span
                  className="grid size-12 shrink-0 place-items-center rounded-2xl text-2xl"
                  style={{
                    background: `linear-gradient(135deg, ${info.colors[0]}, ${info.colors[1]})`,
                  }}
                >
                  {info.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-label font-bold">
                    {info.label} · {PERF_MODE_LABELS[t.mode]}
                  </div>
                  <div className="text-meta text-text-muted">{t.reason}</div>
                </div>
                {onPractise ? (
                  <button
                    type="button"
                    onClick={() => onPractise(t.category, t.mode)}
                    className="rounded-full bg-accent px-3 py-1 text-meta font-semibold text-accent-fg"
                  >
                    Play
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </Section>

      <Dialog open={how} onOpenChange={setHow}>
        <DialogContent title="How your scores are worked out">
          <HowItWorks data={data} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function Spark({ values }: { values: (number | null)[] }) {
  const v = values.filter((x): x is number => x != null);
  if (v.length < 2)
    return (
      <p className="text-meta text-text-muted">
        Your daily index appears here after two days of play.
      </p>
    );
  const w = 260;
  const h = 70;
  const min = Math.min(...v) - 2;
  const max = Math.max(...v) + 2;
  const d = v
    .map(
      (x, i) => `${i ? 'L' : 'M'}${(i / (v.length - 1)) * w},${h - ((x - min) / (max - min)) * h}`,
    )
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-16 w-full" role="img" aria-label="Index history">
      <path
        className="bp-line"
        d={d}
        fill="none"
        stroke="var(--sc-color-accent)"
        strokeWidth={2.5}
      />
    </svg>
  );
}

function HowItWorks({ data }: { data: BrainPerfMe }) {
  const r = data.rules;
  return (
    <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto text-label">
      <p>
        <b>1. Each game.</b> Only games the server has replayed count. A game scores{' '}
        {r.accuracyWeight}% on accuracy and {100 - r.accuracyWeight}% on pace (correct answers, or
        words, per minute against the expected pace for that category and mode), so a 30-second
        round and a 10-minute session are compared fairly. Harder modes reach higher: Easy tops out
        at 70, Medium 82, Hard 92, Impossible 100. Games with fewer than 12 answers count a little
        less.
      </p>
      <p>
        <b>2. Category scores.</b> Your latest {r.runsPerCategory} games per category in the last{' '}
        {r.windowDays} days, recent games weighted more (half weight after 21 days). Fewer than 3
        games is shown as an early estimate.
      </p>
      <p>
        <b>3. Brain Performance Index.</b> The average of the categories you played, times a
        coverage factor (1 category 70%, 2 80%, 3 90%, 4 or more 100%).
      </p>
      <p>
        <b>4. IQ-style score</b> = 70 + 0.6 × index (so 70 to 130). It&apos;s a game scale for fun,{' '}
        <b>not a validated IQ result</b>.
      </p>
      <p>
        <b>5. Levels</b> need every threshold at once, so one lucky game can&apos;t make you an
        Expert, and old games drop out of the window so no label is permanent:
      </p>
      <table className="w-full text-meta">
        <thead>
          <tr className="text-left text-text-muted">
            <th>Level</th>
            <th>Index</th>
            <th>Games</th>
            <th>Points</th>
            <th>Categories</th>
          </tr>
        </thead>
        <tbody>
          {PERF_LEVELS.map((l) => (
            <tr key={l}>
              <td>
                {PERF_LEVEL_INFO[l].badge} {PERF_LEVEL_INFO[l].label}
              </td>
              <td>{r.levels[l].minIndex}+</td>
              <td>{r.levels[l].minRuns}+</td>
              <td>{r.levels[l].minPoints.toLocaleString('en')}+</td>
              <td>{r.levels[l].minCategories}+</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <b>Points</b> are your Brain Arena points in the one rewards wallet, and <b>ranking</b> only
        includes people who chose to appear on leaderboards. Nobody, including admins, can edit a
        score. Rules version {r.version}.
      </p>
      <p className="text-text-muted">{data.disclaimer}</p>
    </div>
  );
}
