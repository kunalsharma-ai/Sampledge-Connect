'use client';
import * as React from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flag,
  History,
  Hourglass,
  Medal,
  RotateCcw,
  Snowflake,
  Ticket,
  Trash2,
} from 'lucide-react';
import {
  ACTIVITY_IDS,
  activityInfo,
  addDays,
  nextRank,
  overallWords,
  type ActivityDay,
  type Challenge,
  type ChallengeLevel,
  type CompanyEngagementView,
  type DailyMission,
  type StreakChallengeView,
  type StreakEvent,
  type StreaksOverview,
  streakName,
} from '@sampledge/contracts';
import { Button, StateView, Switch, cn, useToast } from '@sampledge/ui';
import { useStreakHistory, useStreaksApi } from '@/lib/streaks';
import { ChallengeForm, newChallenge } from './challenge-form';
import { ChallengePeopleLine } from './duels';
import { useDetail } from './details';
import {
  CountUp,
  FlameBadge,
  canRestore,
  fmtDay,
  restoreText,
  useTimeLeft,
  type FlameMood,
} from './flame';
import { Emblem } from '../ranks/emblem';
import { StatePill } from './moment';

// ─── the SampConnect streak ───────────────────────────────────────────────────

const card = 'rounded-2xl border border-border bg-surface shadow-sm';

function moodOf(o: StreaksOverview['overall']): FlameMood {
  if (o.status === 'done') return 'lit';
  if (o.status === 'frozen') return 'frozen';
  if (o.current > 0) return 'risk';
  return 'out';
}

/** Where the streak stands today, what is left to do, and what comes next. */
export function OverallCard({
  data,
  reload,
  onOpen,
}: {
  data: StreaksOverview;
  reload: () => Promise<void>;
  onOpen?: (t: DailyMission['open'], id?: string) => void;
}) {
  const api = useStreaksApi();
  const { toast } = useToast();
  const { open } = useDetail();
  const [busy, setBusy] = React.useState(false);
  const o = data.overall;
  const left = useTimeLeft(data.endsAt);
  const next = nextRank(data);
  const from = data.rank && data.rank.days <= o.current ? data.rank.days : 0;
  const mission = data.missions.find((m) => !m.done);
  const kept = o.status === 'done';
  const { recovery } = data.rules;
  const words = overallWords(data);
  const place = (days: number) => data.ranks.filter((r) => r.days <= days).length;
  const restore = async () => {
    setBusy(true);
    try {
      await api.restore('overall');
      await reload();
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const pct = next ? Math.max(4, ((o.current - from) / (next.days - from)) * 100) : 100;
  return (
    <section
      className={cn(card, 'overflow-hidden')}
      data-testid="overall-streak"
      data-status={o.status}
    >
      <div className="grid gap-5 p-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="flex items-start gap-4">
          <button
            type="button"
            onClick={() => open({ kind: 'streak', streak: 'overall' })}
            title="SampConnect streak details"
            className="shrink-0 transition hover:scale-105"
          >
            <FlameBadge days={o.current} size={104} mood={moodOf(o)}>
              <CountUp to={o.current} />
            </FlameBadge>
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-title font-black text-text">{words.title}</h2>
            <p className="mt-0.5 text-body text-text-muted">{words.body}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {!kept && o.current > 0 && left && o.status !== 'paused' ? (
                <StatePill className="bg-warning/15 text-text">
                  <Hourglass className="size-3 text-warning" /> {left} left today
                </StatePill>
              ) : null}
              {data.todayDone.needs > 1 ? (
                <StatePill className="bg-surface-raised text-text">
                  {data.todayDone.done}/{data.todayDone.needs} activities today
                </StatePill>
              ) : null}
              {data.rules.freeze.enabled ? (
                <StatePill className="bg-[#0ea5e9]/15 text-text">
                  <Snowflake className="size-3 text-[#0ea5e9]" /> {o.freezes}/
                  {data.rules.freeze.max} freezes
                </StatePill>
              ) : null}
              {recovery.enabled && recovery.method === 'token' ? (
                <StatePill className="bg-[#a855f7]/15 text-text">
                  <Ticket className="size-3 text-[#a855f7]" /> {data.tokens} recovery token
                  {data.tokens === 1 ? '' : 's'}
                </StatePill>
              ) : null}
              {data.rules.event ? (
                <StatePill className="bg-[#f59e0b]/20 text-text">
                  ⚡ {data.rules.event.title}: {data.rules.event.multiplierPct / 100}× SampCoins
                </StatePill>
              ) : null}
            </div>
            {!kept && mission && onOpen && o.status !== 'paused' ? (
              <Button
                size="sm"
                className="mt-3"
                onClick={() =>
                  onOpen(
                    mission.open,
                    mission.id.startsWith('friend:') ? mission.id.slice(7) : undefined,
                  )
                }
              >
                {mission.emoji} {mission.title}
              </Button>
            ) : null}
            {o.restore ? (
              <div className="mt-3 rounded-xl bg-[#f97316]/10 p-3 text-meta">
                <p className="font-semibold text-text">
                  Bring back your {o.restore.length}-day streak
                </p>
                <p className="text-text-muted">
                  {o.restore.available ? restoreText(recovery, o) : o.restore.reason}
                </p>
                {canRestore(recovery.method, o) ? (
                  <Button size="sm" className="mt-2" loading={busy} onClick={() => void restore()}>
                    <RotateCcw className="size-4" />
                    {recovery.method === 'approval' ? 'Ask to restore' : 'Restore streak'}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        <div className="flex flex-col justify-between gap-3">
          <Week data={data} />
          <dl className="grid grid-cols-3 gap-2 text-center">
            {(
              [
                ['Longest', o.longest],
                ['Active days', o.totalDays],
                ['Completed', o.completedRuns],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-surface-raised p-2">
                <dd className="text-title font-black tabular-nums text-text">{v}</dd>
                <dt className="text-[11px] text-text-muted">{k}</dt>
              </div>
            ))}
          </dl>
        </div>
      </div>
      <div className="border-t border-border px-5 py-3">
        <div className="flex items-center justify-between gap-3 text-meta">
          <span className="flex items-center gap-2 text-label font-bold text-text">
            {data.rank ? <Emblem system="streak" art={place(data.rank.days)} size={34} /> : null}
            {data.rank?.title ?? 'No title yet'}
          </span>
          {next ? (
            <span className="flex items-center gap-2 text-right text-text-muted">
              {next.title} at {next.days} days
              <Emblem system="streak" art={place(next.days)} size={28} className="opacity-70" />
            </span>
          ) : null}
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-raised">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#fbbf24] via-[#f97316] to-[#ec4899] transition-[width] duration-1000"
            style={{ width: `${pct}%` }}
          />
        </div>
        {o.lastAt ? (
          <p className="mt-1.5 text-[11px] text-text-muted">
            Last activity counted{' '}
            {new Date(o.lastAt).toLocaleString([], {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
            })}{' '}
            · days follow {data.tz.replace(/_/g, ' ')}
          </p>
        ) : null}
      </div>
    </section>
  );
}

const DAY_CLS: Record<string, string> = {
  done: 'bg-[#f97316] text-white',
  frozen: 'bg-[#0ea5e9] text-white',
  recovered: 'bg-[#10b981] text-white',
  protected: 'bg-[#c7d2fe] text-[#1e1b4b]',
  paused: 'bg-[#a78bfa] text-white',
  broken: 'bg-[#475569] text-white',
  missed: 'bg-surface-raised text-text-muted',
  today: 'ring-2 ring-[#f97316] text-text',
};
const DAY_MARK: Record<string, string> = {
  done: '🔥',
  frozen: '❄️',
  recovered: '🦅',
  protected: '🛡️',
  paused: '⏸',
  broken: '💔',
};

/** Monday to Sunday of this week. */
function Week({ data }: { data: StreaksOverview }) {
  const { open } = useDetail();
  const dow = (new Date(`${data.today}T12:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(data.today, -dow);
  const state = new Map(data.overall.recent.map((d) => [d.day, d.state]));
  return (
    <div className="grid grid-cols-7 gap-1.5" aria-label="This week">
      {Array.from({ length: 7 }, (_, i) => {
        const day = addDays(monday, i);
        const st = day > data.today ? 'later' : (state.get(day) ?? 'missed');
        return (
          <button
            key={day}
            type="button"
            disabled={st === 'later'}
            onClick={() => open({ kind: 'day', day })}
            title={fmtDay(day)}
            className="flex flex-col items-center gap-1 text-[11px] text-text-muted"
          >
            {new Date(`${day}T12:00:00Z`).toLocaleDateString([], {
              weekday: 'narrow',
              timeZone: 'UTC',
            })}
            <span
              className={cn(
                'flex size-9 items-center justify-center rounded-full text-sm transition',
                st === 'later' ? 'border border-dashed border-border' : DAY_CLS[st],
                st !== 'later' && 'hover:scale-110',
              )}
            >
              {DAY_MARK[st] ?? Number(day.slice(8))}
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ─── ranks ────────────────────────────────────────────────────────────────────

/** Every rank with its badge, the date it was earned, and how far the next one is. */
export function RankLadder({ data }: { data: StreaksOverview }) {
  const { open } = useDetail();
  const cur = data.overall.current;
  return (
    <section data-testid="ranks">
      <h2 className="mb-2 flex items-center gap-1.5 text-title font-bold text-text">
        <Medal className="size-5 text-[#f97316]" /> Streak titles
        <span className="text-meta font-normal text-text-muted">
          Yours for good once you reach them
        </span>
      </h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {data.ranks.map((r, i) => {
          const now = data.rank?.days === r.days;
          const pct = r.earnedAt ? 100 : Math.min(99, (cur / r.days) * 100);
          return (
            <button
              key={r.days}
              type="button"
              onClick={() => open({ kind: 'badge', id: `rank-${r.days}` })}
              title={r.description}
              className={cn(
                'sc-pop-in flex flex-col items-center rounded-2xl border bg-surface p-3 text-center transition hover:-translate-y-0.5 hover:shadow-md',
                now ? 'border-transparent ring-2' : 'border-border',
              )}
              style={{
                animationDelay: `${i * 40}ms`,
                ...(now ? ({ '--tw-ring-color': r.color } as React.CSSProperties) : {}),
              }}
            >
              <Emblem
                system="streak"
                art={i + 1}
                size={64}
                className={r.earnedAt ? undefined : 'opacity-45 grayscale'}
              />
              <span className="mt-1.5 text-[11px] font-bold leading-tight text-text">
                {r.title}
              </span>
              <span className="text-[11px] text-text-muted">
                {r.earnedAt ? fmtDay(r.earnedAt.slice(0, 10)) : `${r.days} days`}
              </span>
              <span className="mt-auto w-full pt-1.5">
                <span className="block h-1 overflow-hidden rounded-full bg-surface-raised">
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${pct}%`, background: r.color }}
                  />
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ─── challenges ───────────────────────────────────────────────────────────────

const LEVEL: Record<ChallengeLevel, { label: string; cls: string }> = {
  beginner: { label: 'Beginner', cls: 'bg-[#22c55e]/15 text-text' },
  intermediate: { label: 'Intermediate', cls: 'bg-[#0ea5e9]/15 text-text' },
  advanced: { label: 'Advanced', cls: 'bg-[#f59e0b]/20 text-text' },
  exclusive: { label: 'Exclusive', cls: 'bg-[#a855f7]/20 text-text' },
};
const REPEAT = { day: 'Every day', week: 'Every week', month: 'Every month', once: 'One time' };

export function ChallengesTab({ data }: { data: StreaksOverview }) {
  const open = data.challenges.filter((c) => c.status === 'active');
  const done = data.challenges.filter((c) => c.status === 'completed');
  if (!data.challenges.length)
    return (
      <StateView
        state="empty"
        title="No challenges right now"
        description="New ones show up here when they start."
      />
    );
  return (
    <div className="flex flex-col gap-5" data-testid="challenges">
      {open.length ? <ChallengeGrid title="In progress" list={open} today={data.today} /> : null}
      {done.length ? <ChallengeGrid title="Completed" list={done} today={data.today} /> : null}
    </div>
  );
}

function ChallengeGrid({
  title,
  list,
  today,
}: {
  title: string;
  list: StreakChallengeView[];
  today: string;
}) {
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-1.5 text-title font-bold text-text">
        <Flag className="size-5 text-[#f97316]" /> {title}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((c, i) => {
          const left = Math.round((Date.parse(c.end) - Date.parse(today)) / 86_400_000);
          return (
            <article
              key={c.id}
              className={cn(card, 'sc-pop-in flex flex-col p-4')}
              style={{ animationDelay: `${i * 50}ms` }}
              data-testid={`challenge-${c.id}`}
            >
              <div className="flex items-start gap-3">
                <span
                  className="flex size-12 shrink-0 items-center justify-center rounded-2xl text-2xl"
                  style={{ background: `${c.color}22` }}
                >
                  {c.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-label font-bold text-text">{c.title}</h3>
                  <p className="text-meta text-text-muted">{c.description}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <StatePill className={LEVEL[c.level].cls}>{LEVEL[c.level].label}</StatePill>
                <StatePill className="bg-surface-raised text-text-muted">
                  {REPEAT[c.repeat]}
                </StatePill>
                {c.company ? (
                  <StatePill className="bg-accent/15 text-text">Your company</StatePill>
                ) : null}
                {c.points ? (
                  <StatePill className="bg-warning/15 text-text">+{c.points} SC</StatePill>
                ) : null}
                {c.badge ? (
                  <StatePill className="bg-warning/15 text-text">🏅 Badge</StatePill>
                ) : null}
              </div>
              <div className="mt-auto pt-3">
                <div className="mb-1 flex justify-between text-meta">
                  <span className="font-semibold text-text">
                    {c.progress.toLocaleString()}/{c.goal.toLocaleString()} · {c.pct}%
                  </span>
                  <span className="text-text-muted">
                    {c.status === 'completed'
                      ? '✓ Completed'
                      : left <= 0
                        ? 'Ends today'
                        : `Ends ${fmtDay(c.end)}`}
                  </span>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-surface-raised"
                  role="progressbar"
                  aria-valuenow={c.pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={c.title}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-700"
                    style={{ width: `${c.pct}%`, background: c.color }}
                  />
                </div>
              </div>
              <ChallengePeopleLine id={c.id} />
            </article>
          );
        })}
      </div>
    </section>
  );
}

// ─── calendar and history ─────────────────────────────────────────────────────

const EVENT: Record<StreakEvent['type'], { icon: string; words: string }> = {
  milestone: { icon: '🔥', words: 'reached' },
  rank: { icon: '🏅', words: 'earned a title at' },
  broken: { icon: '💔', words: 'ended at' },
  frozen: { icon: '❄️', words: 'saved by a freeze at' },
  recovered: { icon: '🦅', words: 'brought back at' },
  corrected: { icon: '🛠️', words: 'corrected to' },
};
const METHOD = {
  activity: 'by activity',
  points: 'with SampCoins',
  token: 'with a recovery token',
  approval: 'approved by SampConnect',
};

/** A month of the SampConnect streak, and everything that ever happened to your streaks. */
export function CalendarSection({ data, days }: { data: StreaksOverview; days: ActivityDay[] }) {
  const { open } = useDetail();
  const { data: h } = useStreakHistory();
  const [month, setMonth] = React.useState(data.today.slice(0, 7));
  const rules = data.rules;
  const by = React.useMemo(() => new Map(days.map((d) => [d.day, d])), [days]);
  const marks = React.useMemo(() => {
    const m = new Map<string, string>();
    for (const e of h?.events ?? [])
      if (e.streak === 'overall' && (e.type === 'broken' || e.type === 'frozen'))
        m.set(e.day, e.type);
    for (const d of data.overall.recent)
      if (d.state !== 'missed' && d.state !== 'done') m.set(d.day, d.state);
    return m;
  }, [h, data]);
  const stateOf = (day: string) => {
    const counts = by.get(day)?.counts;
    const done =
      rules.activities.filter(
        (a) =>
          a.overall && ((counts as Record<string, number> | undefined)?.[a.id] ?? 0) >= a.perDay,
      ).length >= rules.overallNeeds;
    return done ? 'done' : (marks.get(day) ?? 'missed');
  };
  const firstDay = new Date(`${month}-01T12:00:00Z`);
  const lead = (firstDay.getUTCDay() + 6) % 7;
  const total = new Date(
    Date.UTC(firstDay.getUTCFullYear(), firstDay.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const shift = (n: number) => {
    const d = new Date(Date.UTC(firstDay.getUTCFullYear(), firstDay.getUTCMonth() + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const cells = Array.from(
    { length: total },
    (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`,
  );
  const active = cells.filter((d) => d <= data.today && stateOf(d) === 'done').length;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={cn(card, 'p-4')} data-testid="month-calendar">
        <div className="mb-3 flex items-center justify-between">
          <Button size="sm" variant="ghost" aria-label="Month before" onClick={() => shift(-1)}>
            <ChevronLeft className="size-4" />
          </Button>
          <h2 className="flex items-center gap-2 text-label font-bold text-text">
            <CalendarDays className="size-4 text-[#f97316]" />
            {firstDay.toLocaleDateString([], { month: 'long', year: 'numeric', timeZone: 'UTC' })}
            <span className="font-normal text-text-muted">· {active} active days</span>
          </h2>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Month after"
            disabled={month >= data.today.slice(0, 7)}
            onClick={() => shift(1)}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-text-muted">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i}>
              {new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString([], {
                weekday: 'short',
                timeZone: 'UTC',
              })}
            </span>
          ))}
          {Array.from({ length: lead }, (_, i) => (
            <span key={`x${i}`} />
          ))}
          {cells.map((d) => {
            const later = d > data.today;
            const st = later ? '' : stateOf(d);
            return (
              <button
                key={d}
                type="button"
                disabled={later}
                onClick={() => open({ kind: 'day', day: d })}
                aria-label={`${fmtDay(d)}${st ? `: ${st}` : ''}`}
                className={cn(
                  'flex aspect-square items-center justify-center rounded-lg text-label font-semibold transition',
                  later ? 'text-text-muted opacity-40' : cn(DAY_CLS[st], 'hover:scale-105'),
                )}
              >
                {DAY_MARK[st] && st !== 'done' ? DAY_MARK[st] : Number(d.slice(8))}
              </button>
            );
          })}
        </div>
        <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-text-muted">
          <span>🟧 Done</span>
          <span>❄️ Freeze</span>
          <span>💔 Streak ended</span>
          <span>🦅 Recovered</span>
          <span>🛡️ Protected</span>
        </p>
      </section>
      <section className={cn(card, 'flex flex-col p-4')} data-testid="streak-history">
        <h2 className="mb-2 flex items-center gap-2 text-label font-bold text-text">
          <History className="size-4 text-[#f97316]" /> Streak history
        </h2>
        {!h ? <div className="h-40 animate-pulse rounded-xl bg-surface-raised" /> : null}
        {h && !h.events.length ? (
          <p className="text-meta text-text-muted">
            Ranks, freezes, breaks and recoveries show up here. Nothing is ever removed.
          </p>
        ) : null}
        <ol className="flex max-h-80 flex-col gap-1 overflow-y-auto">
          {h?.events.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                onClick={() => open({ kind: 'day', day: e.day })}
                className="flex w-full items-start gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-surface-raised"
              >
                <span className="text-lg">{EVENT[e.type].icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-label font-semibold text-text">
                    {e.title} {EVENT[e.type].words} {e.length} day{e.length === 1 ? '' : 's'}
                  </span>
                  <span className="block text-meta text-text-muted">{e.detail}</span>
                </span>
                <span className="shrink-0 text-meta text-text-muted">{fmtDay(e.day)}</span>
              </button>
            </li>
          ))}
        </ol>
        {h?.recoveries.length ? (
          <>
            <h3 className="mb-1 mt-3 text-label font-bold text-text">Recoveries</h3>
            <ol className="flex flex-col gap-1">
              {h.recoveries.slice(0, 8).map((r) => (
                <li key={r.id} className="flex items-center gap-2 px-2 text-meta text-text-muted">
                  <span className="min-w-0 flex-1">
                    {r.emoji} {r.length}-day {streakName(r.title)} {METHOD[r.method]}
                    {r.method === 'points' ? ` (${r.cost})` : ''}
                    {r.note ? `: ${r.note}` : ''}
                  </span>
                  <StatePill
                    className={
                      r.status === 'done'
                        ? 'bg-success/15 text-text'
                        : r.status === 'pending'
                          ? 'bg-warning/15 text-text'
                          : 'bg-surface-raised text-text-muted'
                    }
                  >
                    {{ done: 'Restored', pending: 'Waiting', declined: 'Declined' }[r.status]}
                  </StatePill>
                </li>
              ))}
            </ol>
          </>
        ) : null}
      </section>
    </div>
  );
}

// ─── a company's own settings ─────────────────────────────────────────────────

/** Only the workspace owner gets this (the server refuses everybody else). */
export function CompanySettings() {
  const api = useStreaksApi();
  const { toast } = useToast();
  const [view, setView] = React.useState<CompanyEngagementView | null>(null);
  const [edit, setEdit] = React.useState<Challenge | null>(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    void api
      .company()
      .then(setView)
      .catch(() => setView(null));
  }, [api]);
  if (!view) return null;
  const { settings: s, may } = view;
  const save = async (next: typeof s) => {
    setBusy(true);
    try {
      setView(await api.setCompany(next));
      return true;
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={cn(card, 'p-4 lg:col-span-2')} data-testid="company-streaks">
      <h3 className="text-label font-bold text-text">Your company</h3>
      <p className="text-meta text-text-muted">
        Only you, the workspace owner, see this. It applies to everyone in this workspace.
      </p>
      <div className="mt-3 flex items-center justify-between gap-4 border-t border-border pt-3">
        <span className="min-w-0">
          <span className="block text-label font-semibold text-text">
            Achievements visible outside the company
          </span>
          <span className="block text-meta text-text-muted">
            Off: only colleagues see each other’s streaks, badges and level, whatever people chose.
          </span>
        </span>
        <Switch
          label="Achievements visible outside the company"
          checked={s.outside}
          disabled={busy}
          onChange={(outside) => void save({ ...s, outside })}
        />
      </div>
      {may.board ? (
        <div className="mt-3 flex items-center justify-between gap-4 border-t border-border pt-3">
          <span className="text-label font-semibold text-text">Company leaderboard</span>
          <Switch
            label="Company leaderboard"
            checked={s.board}
            disabled={busy}
            onChange={(board) => void save({ ...s, board })}
          />
        </div>
      ) : null}
      {may.activities ? (
        <div className="mt-3 border-t border-border pt-3">
          <p className="text-label font-semibold text-text">What counts in this workspace</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {ACTIVITY_IDS.filter((a) => a !== 'login').map((a) => {
              const on = !s.off.includes(a);
              const i = activityInfo(a);
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={on}
                  disabled={busy}
                  onClick={() =>
                    void save({ ...s, off: on ? [...s.off, a] : s.off.filter((x) => x !== a) })
                  }
                  className={cn(
                    'rounded-full border px-3 py-1 text-meta font-semibold transition',
                    on
                      ? 'border-transparent bg-accent text-accent-fg'
                      : 'border-border text-text-muted line-through',
                  )}
                >
                  {i.emoji} {i.title}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {may.challenges ? (
        <div className="mt-3 border-t border-border pt-3">
          <div className="flex items-center justify-between">
            <p className="text-label font-semibold text-text">Company challenges</p>
            <Button size="sm" variant="secondary" onClick={() => setEdit(newChallenge())}>
              New challenge
            </Button>
          </div>
          {s.challenges.map((c) => (
            <div key={c.id} className="mt-2 flex items-center gap-2 text-label">
              <span>{c.emoji}</span>
              <span className="min-w-0 flex-1 truncate text-text">{c.title}</span>
              <StatePill className="bg-surface-raised capitalize text-text-muted">
                {c.status}
              </StatePill>
              <Button size="sm" variant="ghost" onClick={() => setEdit(c)}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Remove ${c.title}`}
                disabled={busy}
                onClick={() =>
                  void save({ ...s, challenges: s.challenges.filter((x) => x.id !== c.id) })
                }
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
          {edit ? (
            <ChallengeForm
              noPoints
              value={edit}
              busy={busy}
              onCancel={() => setEdit(null)}
              onSave={async (c) => {
                const has = s.challenges.some((x) => x.id === c.id);
                const ok = await save({
                  ...s,
                  challenges: has
                    ? s.challenges.map((x) => (x.id === c.id ? c : x))
                    : [...s.challenges, c],
                });
                if (ok) setEdit(null);
              }}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
