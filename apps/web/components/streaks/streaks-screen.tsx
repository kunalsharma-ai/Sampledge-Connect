'use client';
import * as React from 'react';
import {
  Award,
  BarChart3,
  CalendarDays,
  Check,
  Crown,
  Flame,
  Gift,
  Hourglass,
  Info,
  Medal,
  PauseCircle,
  RotateCcw,
  Settings2,
  Shield,
  Share2,
  Snowflake,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  type ShareStreakInput,
  ALL_TIME_BOARDS,
  BADGE_GROUPS,
  MAX_BREAK_DAYS,
  REWARD_BADGES,
  STREAK_BOARD_INFO,
  STREAK_INFO,
  type ActivityDay,
  type BadgeInfo,
  type DailyMission,
  type EarnedBadge,
  type FriendStreakView,
  activityInfo,
  rankBadge,
  rankBadgeId,
  type StreakBoard,
  type StreakBoardCircle,
  type StreakBoardPeriod,
  type StreakLeaderboard,
  type StreakPrefs,
  type StreakView,
  type StreaksOverview,
  streakName,
} from '@sampledge/contracts';
import {
  Switch,
  Avatar,
  Button,
  Dialog,
  DialogContent,
  StateView,
  cn,
  useToast,
  PersonLink,
} from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useConversations, useEngine } from '@/lib/engine';
import { LockerTab } from './locker';
import { FlameBadge, canRestore, fmtDay, restoreText } from './flame';
import {
  CalendarSection,
  ChallengesTab,
  CompanySettings,
  OverallCard,
  RankLadder,
} from './journey';
import { useRewards, useStreakDetails, useStreaks, useStreaksApi } from '@/lib/streaks';
import {
  DetailProvider,
  MilestonesBoard,
  RewardsTab,
  StreakStats,
  useDetail,
  type Detail,
} from './details';
import { avatarUrl, conversationTitle } from '../workspace/helpers';

type Tab =
  'today' | 'challenges' | 'rewards' | 'boards' | 'badges' | 'locker' | 'year' | 'settings';
export type StreakTarget = DailyMission['open'];

/**
 * Streaks & Rewards (docs/streaks.md): your flames, today's missions, every streak with its
 * last two weeks, friend streaks, XP and level, badges, leaderboards, your year and the
 * settings that keep it kind (reminders, privacy, break mode).
 */
/** Share a streak, badge or level as a 24-hour status (the server writes the words). */
function useShareAchievement() {
  const api = useStreaksApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState<string | null>(null);
  const share = async (key: string, input: ShareStreakInput) => {
    setBusy(key);
    try {
      await api.share(input);
      toast({
        tone: 'success',
        title: 'Shared to your status',
        description: 'Your connections can see it for 24 hours.',
      });
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  return { share, busy };
}

/** What a notification's subject opens (messageId of streak/reward notifications). */
function detailForSubject(subject: string): { tab: Tab; detail: Detail | null } {
  const [k, id] = [subject.split(':')[0], subject.slice(subject.indexOf(':') + 1)];
  if (k === 'badge') return { tab: 'badges', detail: { kind: 'badge', id } };
  if (k === 'challenge') return { tab: 'challenges', detail: null };
  if (k === 'climb') return { tab: 'boards', detail: null };
  if ((k === 'streak' || k === 'expire') && (id === 'overall' || id in STREAK_INFO))
    return { tab: 'today', detail: { kind: 'streak', streak: id as never } };
  if (k === 'lvl') return { tab: 'rewards', detail: { kind: 'level' } };
  if (k === 'redeem') return { tab: 'rewards', detail: { kind: 'txn', id } };
  return { tab: 'today', detail: null };
}

export function StreaksScreen({
  onOpen,
  focus,
  onFocused,
  onGame,
}: {
  onOpen?: (t: StreakTarget, id?: string) => void;
  /** A notification's subject (badge:…, streak:…, redeem:…) to open. */
  focus?: string | null;
  onFocused?: () => void;
  /** Open the Games hub (Resume an unfinished game). */
  onGame?: (sessionId?: string) => void;
}) {
  const { data, error, reload, setData } = useStreaks();
  const rewards = useRewards();
  const details = useStreakDetails();
  const reloadAll = React.useCallback(async () => {
    await Promise.all([reload(), rewards.reload(), details.reload()]);
  }, [reload, rewards, details]);
  const go = React.useCallback((_to: 'games', id?: string) => onGame?.(id), [onGame]);
  return (
    <DetailProvider
      overview={data}
      rewards={rewards.data}
      rewardsError={rewards.error}
      details={details.data}
      reload={reloadAll}
      go={onGame ? go : undefined}
    >
      <StreaksBody
        data={data}
        error={error}
        reload={reload}
        setData={setData}
        onOpen={onOpen}
        focus={focus}
        onFocused={onFocused}
      />
    </DetailProvider>
  );
}

function StreaksBody({
  data,
  error,
  reload,
  setData,
  onOpen,
  focus,
  onFocused,
}: {
  data: StreaksOverview | null;
  error: string | null;
  reload: () => Promise<void>;
  setData: React.Dispatch<React.SetStateAction<StreaksOverview | null>>;
  onOpen?: (t: StreakTarget, id?: string) => void;
  focus?: string | null;
  onFocused?: () => void;
}) {
  const [tab, setTab] = React.useState<Tab>('today');
  const { open } = useDetail();
  React.useEffect(() => {
    if (!focus) return;
    const f = detailForSubject(focus);
    setTab(f.tab);
    if (f.detail) open(f.detail);
    onFocused?.();
  }, [focus, open, onFocused]);
  return (
    <main className="min-h-0 flex-1 overflow-y-auto" data-testid="streaks-screen">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-4 sm:p-6">
        <Hero data={data} tab={tab} setTab={setTab} />
        {error && !data ? (
          <StateView state="error" title="Streaks didn’t load" description={error} />
        ) : null}
        {!data && !error ? <Skeleton /> : null}
        {data && !data.enabled ? (
          <p className="rounded-2xl border border-border bg-surface p-4 text-label text-text">
            Streaks are paused for everyone right now. Nothing counts and nothing is lost until they
            are back.
          </p>
        ) : null}
        {data && tab === 'today' ? <TodayTab data={data} onOpen={onOpen} reload={reload} /> : null}
        {data && tab === 'challenges' ? <ChallengesTab data={data} /> : null}
        {data && tab === 'rewards' ? <RewardsTab /> : null}
        {data && tab === 'boards' ? <BoardsTab data={data} /> : null}
        {data && tab === 'badges' ? <BadgesTab data={data} /> : null}
        {data && tab === 'locker' ? <LockerTab /> : null}
        {data && tab === 'year' ? <YearTab data={data} /> : null}
        {data && tab === 'settings' ? <SettingsTab data={data} setData={setData} /> : null}
      </div>
    </main>
  );
}

function Skeleton() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="h-40 animate-pulse rounded-2xl bg-surface-raised" />
      ))}
    </div>
  );
}

// ─── hero ─────────────────────────────────────────────────────────────────────

function LevelRing({ data }: { data: StreaksOverview }) {
  const x = data.xp;
  const span = (x.nextLevel ?? x.total) - x.levelStart || 1;
  const pct = x.nextLevel ? Math.min(1, (x.total - x.levelStart) / span) : 1;
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-3">
      <span className="relative inline-flex size-20 items-center justify-center">
        <svg viewBox="0 0 80 80" className="absolute inset-0 -rotate-90">
          <circle
            cx="40"
            cy="40"
            r={r}
            stroke="rgba(255,255,255,.25)"
            strokeWidth="7"
            fill="none"
          />
          <circle
            cx="40"
            cy="40"
            r={r}
            stroke="white"
            strokeWidth="7"
            fill="none"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
            className="transition-[stroke-dashoffset] duration-1000 ease-out"
          />
        </svg>
        <span className="text-center leading-none">
          <span className="block text-[10px] font-semibold uppercase opacity-80">Level</span>
          <span className="text-2xl font-black">{x.level}</span>
        </span>
      </span>
      <div className="min-w-0 flex-1 text-meta">
        <p className="text-label font-bold">
          {x.tier.emoji} {x.tier.title}
        </p>
        <p className="opacity-90">
          {x.total.toLocaleString()} XP
          {x.nextLevel
            ? ` · ${(x.nextLevel - x.total).toLocaleString()} to level ${x.level + 1}`
            : ''}
        </p>
        <div className="mt-1 h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-white/25">
          <div
            className="h-full rounded-full bg-white transition-[width] duration-700"
            style={{ width: `${Math.min(100, (x.today / x.cap) * 100)}%` }}
          />
        </div>
        <p className="mt-0.5 text-[11px] opacity-80">
          Today {x.today}/{x.cap} XP
        </p>
      </div>
    </div>
  );
}

function Hero({
  data,
  tab,
  setTab,
}: {
  data: StreaksOverview | null;
  tab: Tab;
  setTab: (t: Tab) => void;
}) {
  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'today', label: 'Today', icon: <Flame /> },
    {
      id: 'challenges',
      label: `Challenges${data?.challenges.length ? ` (${data.challenges.filter((c) => c.status === 'active').length})` : ''}`,
      icon: <Target />,
    },
    { id: 'rewards', label: 'Rewards', icon: <Gift /> },
    { id: 'boards', label: 'Leaderboards', icon: <Trophy /> },
    { id: 'badges', label: `Badges${data ? ` (${data.badges.length})` : ''}`, icon: <Award /> },
    { id: 'locker', label: 'Locker', icon: <Gift /> },
    { id: 'year', label: 'Calendar', icon: <CalendarDays /> },
    { id: 'settings', label: 'Settings', icon: <Settings2 /> },
  ];
  const { share, busy: shareBusy } = useShareAchievement();
  const { open } = useDetail();
  const kept = data?.streaks.filter((s) => s.current > 0).length ?? 0;
  const o = data?.overall;
  return (
    <div className="sc-hero-shift relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#f97316] via-[#ec4899] to-[#7c3aed] p-5 text-white shadow-lg sm:p-7">
      <div className="pointer-events-none absolute -right-10 -top-10 size-56 rounded-full bg-white/10 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-16 left-1/3 size-56 rounded-full bg-yellow-300/20 blur-3xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => open({ kind: 'streak', streak: 'overall' })}
            title="Current streak details"
            className="rounded-full transition hover:scale-105 active:scale-95"
          >
            <FlameBadge
              days={data?.flame ?? 0}
              mood={
                !data?.flame
                  ? 'out'
                  : o?.status === 'done'
                    ? 'lit'
                    : o?.status === 'frozen'
                      ? 'frozen'
                      : 'risk'
              }
            />
          </button>
          <div>
            <div className="flex items-center gap-2 text-meta font-semibold uppercase tracking-widest opacity-90">
              <Sparkles className="size-4" /> Streaks & Rewards
            </div>
            <h1 className="mt-1 text-display font-black leading-tight">
              {data?.flame
                ? `${data.flame}-day streak`
                : o?.longest
                  ? 'Light your flame again'
                  : 'Light your first flame'}
            </h1>
            <p className="mt-1 max-w-xl text-body opacity-90">
              {data
                ? kept
                  ? `${data.rank ? `${data.rank.emoji} ${data.rank.title} · ` : ''}${kept} activity streak${kept === 1 ? '' : 's'} alive${
                      data.friends.length
                        ? ` · ${data.friends.length} friend streak${data.friends.length === 1 ? '' : 's'}`
                        : ''
                    }. Keep them going for badges and XP.`
                  : 'Share a status, play a game or chat with a friend today to start a streak.'
                : 'Loading…'}
            </p>
            {data?.breakMode ? (
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-meta font-semibold">
                <PauseCircle className="size-4" /> On a break until {fmtDay(data.breakMode.until)}
              </span>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {data && data.flame > 0 ? (
            <button
              type="button"
              disabled={shareBusy === 'flame'}
              onClick={() => void share('flame', { what: 'flame' })}
              className="flex items-center gap-1.5 rounded-full bg-white/20 px-4 py-2 text-label font-semibold text-white transition hover:bg-white/30 disabled:opacity-60"
            >
              <Share2 className="size-4" /> Share
            </button>
          ) : null}
          {data ? (
            <button
              type="button"
              onClick={() => open({ kind: 'level' })}
              title="Level and points details"
              className="rounded-2xl p-1 text-left transition hover:bg-white/10"
            >
              <LevelRing data={data} />
            </button>
          ) : null}
        </div>
      </div>
      <div className="relative mt-5 flex flex-wrap gap-1.5" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'flex items-center gap-1.5 rounded-full px-4 py-1.5 text-label font-semibold transition [&_svg]:size-4',
              tab === t.id
                ? 'bg-white text-[#db2777] shadow'
                : 'bg-white/15 text-white hover:bg-white/25',
            )}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── today ────────────────────────────────────────────────────────────────────

function TodayTab({
  data,
  onOpen,
  reload,
}: {
  data: StreaksOverview;
  onOpen?: (t: StreakTarget, id?: string) => void;
  reload: () => Promise<void>;
}) {
  const live = data.streaks.filter((s) => !s.off);
  return (
    <div className="flex flex-col gap-5">
      <OverallCard data={data} reload={reload} onOpen={onOpen} />
      <RankLadder data={data} />
      <StreakStats />
      <section>
        <SectionTitle
          icon={<Target />}
          title="Today’s missions"
          hint="Done in your own time zone, midnight to midnight"
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {data.missions.map((m, i) => (
            <MissionCard key={m.id} m={m} i={i} onOpen={onOpen} />
          ))}
        </div>
      </section>
      <section>
        <SectionTitle
          icon={<Flame />}
          title="Activity streaks"
          hint="Each one is separate from your SampConnect streak"
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {live.map((s, i) => (
            <StreakCard key={s.kind} s={s} i={i} reload={reload} rules={data.rules} />
          ))}
        </div>
      </section>
      <MilestonesBoard />
      <section className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <div>
          <SectionTitle
            icon={<Flame />}
            title="Friend streaks"
            hint="You both message each other every day"
          />
          <FriendList friends={data.friends} onOpen={onOpen} />
        </div>
        <div>
          <SectionTitle icon={<Award />} title="Latest badges" />
          {data.badges.length ? (
            <div className="grid grid-cols-3 gap-2">
              {data.badges.slice(0, 6).map((b) => (
                <BadgeTile key={b.id} b={b} earned />
              ))}
            </div>
          ) : (
            <Empty text="Your first badge comes with a 3-day streak." />
          )}
          <div className="mt-3 flex items-center gap-2 rounded-2xl border border-border bg-surface p-3 text-meta text-text-muted">
            <Zap className="size-4 text-[#f59e0b]" />
            Win run {data.winRun} · best {data.bestWinRun} (games against people or the computer)
          </div>
        </div>
      </section>
      <HowItWorks data={data} />
    </div>
  );
}

function SectionTitle({
  icon,
  title,
  hint,
}: {
  icon: React.ReactNode;
  title: string;
  hint?: string;
}) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
      <h2 className="flex items-center gap-1.5 text-title font-bold text-text [&_svg]:size-5 [&_svg]:text-[#f97316]">
        {icon}
        {title}
      </h2>
      {hint ? <span className="text-meta text-text-muted">{hint}</span> : null}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-2xl border border-dashed border-border p-4 text-center text-meta text-text-muted">
      {text}
    </p>
  );
}

function MissionCard({
  m,
  i,
  onOpen,
}: {
  m: DailyMission;
  i: number;
  onOpen?: (t: StreakTarget, id?: string) => void;
}) {
  const pct = Math.min(1, m.progress / m.goal);
  return (
    <div
      className={cn(
        'sc-pop-in group relative overflow-hidden rounded-2xl border p-4 transition hover:-translate-y-0.5 hover:shadow-md',
        m.done ? 'border-[#10b981]/40 bg-[#10b981]/10' : 'border-border bg-surface',
      )}
      style={{ animationDelay: `${i * 60}ms` }}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-3xl">{m.emoji}</span>
        <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-bold text-text">
          +{m.xp} XP
        </span>
      </div>
      <p className="mt-2 text-label font-semibold text-text">{m.title}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-raised">
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-700',
            m.done ? 'bg-[#10b981]' : 'bg-[#f97316]',
          )}
          style={{ width: `${pct * 100}%` }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between text-meta">
        <span className="text-text-muted">
          {m.progress}/{m.goal}
        </span>
        {m.done ? (
          <span className="flex items-center gap-1 font-semibold text-success">
            <Check className="size-4" /> Done
          </span>
        ) : onOpen ? (
          <button
            type="button"
            className="font-semibold text-accent hover:underline"
            onClick={() => onOpen(m.open, m.id.startsWith('friend:') ? m.id.slice(7) : undefined)}
          >
            Go →
          </button>
        ) : null}
      </div>
    </div>
  );
}

const STATUS_LOOK: Record<
  StreakView['status'],
  { label: string; cls: string; icon: React.ReactNode }
> = {
  done: {
    label: 'Done today',
    cls: 'bg-success/15 text-text [&_svg]:text-success',
    icon: <Check />,
  },
  at_risk: {
    label: 'Ends tonight',
    cls: 'bg-warning/15 text-text [&_svg]:text-warning',
    icon: <Hourglass />,
  },
  frozen: {
    label: 'Freeze will cover it',
    cls: 'bg-[#0ea5e9]/15 text-text [&_svg]:text-[#0ea5e9]',
    icon: <Snowflake />,
  },
  paused: { label: 'Paused', cls: 'bg-surface-raised text-text-muted', icon: <PauseCircle /> },
  protected: {
    label: 'Protected day',
    cls: 'bg-[#a5b4fc]/30 text-text',
    icon: <Shield />,
  },
  lost: { label: 'Ended', cls: 'bg-surface-raised text-text-muted', icon: <RotateCcw /> },
  none: { label: 'Not started', cls: 'bg-surface-raised text-text-muted', icon: <Sparkles /> },
};

const DOT: Record<StreakView['recent'][number]['state'], string> = {
  done: 'bg-[#f97316]',
  frozen: 'bg-[#38bdf8]',
  paused: 'bg-border-strong',
  recovered: 'bg-[#10b981]',
  protected: 'bg-[#a5b4fc]',
  missed: 'bg-surface-raised',
  today: 'bg-transparent ring-2 ring-[#f97316]/60',
};

function StreakCard({
  s,
  i,
  reload,
  rules,
}: {
  s: StreakView;
  i: number;
  reload: () => Promise<void>;
  rules: StreaksOverview['rules'];
}) {
  const api = useStreaksApi();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const look = STATUS_LOOK[s.status];
  const next = s.nextMilestone;
  const { share, busy: shareBusy } = useShareAchievement();
  const { open } = useDetail();
  const restore = async () => {
    setBusy(true);
    try {
      await api.restore(s.kind);
      await reload();
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="sc-pop-in relative overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
      style={{ animationDelay: `${i * 50}ms` }}
      data-testid={`streak-${s.kind}`}
    >
      <div
        className="pointer-events-none absolute -right-8 -top-8 size-28 rounded-full opacity-15 blur-xl"
        style={{ background: s.color }}
      />
      <div className="relative flex items-start justify-between gap-3">
        <button
          type="button"
          onClick={() => open({ kind: 'streak', streak: s.kind })}
          title={`${s.title} details`}
          className="flex items-center gap-3 rounded-xl text-left"
        >
          <span
            className="flex size-12 items-center justify-center rounded-2xl text-2xl shadow-inner"
            style={{ background: `${s.color}22` }}
          >
            {s.emoji}
          </span>
          <div>
            <p className="text-label font-bold text-text hover:underline">{s.title}</p>
            <span
              className={cn(
                'mt-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold [&_svg]:size-3',
                look.cls,
              )}
            >
              {look.icon}
              {look.label}
            </span>
          </div>
        </button>
        <button
          type="button"
          className="text-right"
          onClick={() => open({ kind: 'streak', streak: s.kind })}
          title={`${s.title}: ${s.current} days, best ${s.longest}`}
        >
          <p className="flex items-center justify-end gap-1 text-3xl font-black text-text">
            {s.current > 0 ? (
              <Flame
                className={cn(
                  'size-6 text-[#f97316]',
                  s.status === 'at_risk' ? 'sc-flame-risk' : 'sc-flame',
                )}
              />
            ) : null}
            {s.current}
          </p>
          <p className="text-[11px] text-text-muted">
            {s.lost && s.current === 0 ? `ended at ${s.lost.length}` : `best ${s.longest}`}
          </p>
        </button>
      </div>
      {/* Small day marks: clicking one opens that day (keyboard: the month calendar in details). */}
      <div
        className="relative mt-3 flex cursor-pointer gap-1"
        role="img"
        aria-label={`Last 14 days: ${s.recent.filter((d) => d.state !== 'missed').length} active`}
        onClick={(e) => {
          const day = (e.target as HTMLElement).closest<HTMLElement>('[data-day]')?.dataset.day;
          if (day) open({ kind: 'day', day });
        }}
      >
        {s.recent.map((d) => (
          <span
            key={d.day}
            data-day={d.day}
            title={`${fmtDay(d.day)}: ${d.state}`}
            className="group flex h-6 flex-1 items-center"
          >
            <span
              className={cn(
                'h-2.5 w-full rounded-full transition group-hover:scale-y-150',
                DOT[d.state],
              )}
            />
          </span>
        ))}
      </div>
      <div className="relative mt-3 flex items-center justify-between text-meta text-text-muted">
        <button
          type="button"
          className="flex items-center gap-1 hover:text-text"
          onClick={() => open({ kind: 'option', id: 'freeze' })}
        >
          <Snowflake className="size-3.5 text-[#38bdf8]" />
          {s.freezes}/{rules.freeze.max} freezes
        </button>
        {next ? (
          <button
            type="button"
            className="hover:text-text hover:underline"
            onClick={() => open({ kind: 'milestone', id: `${s.kind}-${next}` })}
          >
            {next - s.current} to {next}-day badge
          </button>
        ) : (
          <span>All milestones reached 👑</span>
        )}
      </div>
      {s.perDay > 1 && s.status !== 'done' ? (
        <p className="relative mt-1 text-meta text-text-muted">
          Today {s.todayCount}/{s.perDay}
        </p>
      ) : null}
      {s.restore ? (
        <div className="relative mt-3 rounded-xl bg-[#f97316]/10 p-2.5 text-meta">
          <p className="font-semibold text-text">Restore your {s.restore.length}-day streak</p>
          <p className="text-text-muted">
            {s.restore.available ? restoreText(rules.recovery, s) : s.restore.reason}
          </p>
          {canRestore(rules.recovery.method, s) ? (
            <Button size="sm" className="mt-2" loading={busy} onClick={() => void restore()}>
              <RotateCcw className="size-4" />{' '}
              {rules.recovery.method === 'approval' ? 'Ask to restore' : 'Restore streak'}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="relative mt-2 flex items-end justify-between gap-2">
        <p className="text-[11px] leading-snug text-text-muted">{s.rule}</p>
        {s.current > 0 ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Share your ${streakName(s.title)}`}
            loading={shareBusy === s.kind}
            onClick={() =>
              void share(s.kind, {
                what: 'streak',
                kind: s.kind as Exclude<typeof s.kind, 'overall'>,
              })
            }
          >
            <Share2 className="size-4" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function FriendList({
  friends,
  onOpen,
}: {
  friends: FriendStreakView[];
  onOpen?: (t: StreakTarget, id?: string) => void;
}) {
  if (!friends.length)
    return (
      <Empty text="Message a friend and get a reply the same day to start a friend streak 🔥" />
    );
  const words: Record<FriendStreakView['status'], string> = {
    done: 'Both done today',
    at_risk: 'Ends tonight, say hi',
    waiting_them: 'Waiting for their message',
    waiting_you: 'Your turn to message',
    none: '',
  };
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
      {friends.map((f) => (
        <li key={f.conversationId}>
          <button
            type="button"
            onClick={() => onOpen?.('messages', f.conversationId)}
            className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-surface-raised"
          >
            <Avatar name={f.name} src={avatarUrl(f.avatarUrl)} userId={f.otherUserId} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-label font-semibold text-text">
                <PersonLink userId={f.otherUserId} name={f.name} />
              </p>
              <p
                className={cn(
                  'text-meta',
                  f.status === 'at_risk' || f.status === 'waiting_you'
                    ? 'text-warning'
                    : 'text-text-muted',
                )}
              >
                {words[f.status]}
              </p>
            </div>
            <span className="flex items-center gap-1 text-title font-black text-text">
              {f.status === 'at_risk' ? '⏳' : null}
              <Flame className="sc-flame size-5 text-[#f97316]" />
              {f.current}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function HowItWorks({ data }: { data: StreaksOverview }) {
  const r = data.rules;
  const [open, setOpen] = React.useState(false);
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between text-left"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 text-label font-bold text-text">
          <Info className="size-4 text-accent" /> How streaks work (fair rules)
        </span>
        <span className="text-meta text-accent">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open ? (
        <ul className="mt-3 grid gap-2 text-meta text-text-muted sm:grid-cols-2">
          <li>
            🔥 Your SampConnect streak grows by one each day you finish{' '}
            {r.overallNeeds === 1 ? 'an activity' : `${r.overallNeeds} activities`} below. Miss a
            day and it ends. Opening the app alone doesn’t keep it.
          </li>
          <li>
            🕛 A day is midnight to midnight in your time zone.
            {r.graceHour
              ? ` Anything before ${r.graceHour} AM still counts for the day before when that saves your streak.`
              : ''}{' '}
            Changing time zone never costs you a day.
          </li>
          <li>
            ✅ Only real actions count, once each: the server checks them. Reactions alone, very
            short or repeated messages and your own posts don’t.
          </li>
          {r.freeze.enabled ? (
            <li>
              ❄️ Every {r.freeze.every} days kept earns a freeze (hold up to {r.freeze.max}). A
              missed day uses one automatically. You can also get one for {r.freeze.cost} points.
            </li>
          ) : null}
          {r.recovery.enabled ? (
            <li>
              🦅 Lost a streak? For {r.recovery.windowDays} days you can bring it back{' '}
              {r.recovery.method === 'activity'
                ? `by finishing ${r.recovery.needs} in one day`
                : r.recovery.method === 'points'
                  ? `for ${r.recovery.cost} points`
                  : r.recovery.method === 'token'
                    ? `with a recovery token (one every ${r.recovery.tokenEvery} days in a row)`
                    : 'by asking SampConnect'}
              . Once every {r.recovery.cooldownDays} days. The history always shows both.
            </li>
          ) : null}
          <li>
            🛡️ If SampConnect is down or under maintenance, that day is protected for everyone.
          </li>
          <li>🏅 Ranks, badges and your level are yours for good, also when a streak ends.</li>
          <li>
            ⏸️ Break mode pauses everything for up to {MAX_BREAK_DAYS} days. Holidays never cost you
            a streak.
          </li>
          <li>
            ⚡ XP is capped at {r.points.dailyCap} a day, so nobody needs to grind. Rewards are
            badges, levels and looks, never money.
          </li>
          <li>
            🔔 At most one reminder a day, only for streaks of 3+ days, at the hour you choose. Turn
            it off any time.
          </li>
          {r.activities.map((a) => (
            <li key={a.id}>
              {a.emoji} <b>{a.title}:</b> {a.rule} {a.points ? `+${a.points}` : ''}
              {a.overall ? '' : ' (doesn’t keep the SampConnect streak)'}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

// ─── leaderboards ─────────────────────────────────────────────────────────────

function Chips<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'rounded-full border px-3 py-1 text-meta font-semibold transition',
            value === o.id
              ? 'border-transparent bg-accent text-accent-fg shadow'
              : 'border-border bg-surface text-text-muted hover:text-text',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Places gained or lost since yesterday. */
function Move({ n }: { n: number | null }) {
  if (n === null) return <span className="w-9 text-center text-[11px] text-text-muted">new</span>;
  if (!n) return <span className="w-9 text-center text-[11px] text-text-muted">–</span>;
  return (
    <span
      className={cn(
        'w-9 text-center text-[11px] font-bold',
        n > 0 ? 'text-success' : 'text-danger',
      )}
      aria-label={n > 0 ? `Up ${n}` : `Down ${-n}`}
    >
      {n > 0 ? '▲' : '▼'} {Math.abs(n)}
    </span>
  );
}

function BoardsTab({ data: me }: { data: StreaksOverview }) {
  const { session } = useAuth();
  const { directory } = useEngine();
  const groups = (useConversations() ?? []).filter((c) => c.kind !== 'dm' && !c.archivedAt);
  const api = useStreaksApi();
  const [board, setBoard] = React.useState<StreakBoard>('xp');
  const [period, setPeriod] = React.useState<StreakBoardPeriod>('week');
  const [circle, setCircle] = React.useState<StreakBoardCircle>('workspace');
  const [group, setGroup] = React.useState('');
  const allTime = ALL_TIME_BOARDS.includes(board);
  const needGroup = circle === 'group' && !group;
  const [data, setData] = React.useState<StreakLeaderboard | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    setData(null);
    if (needGroup) return;
    api
      .leaderboard({ board, period, circle, ...(circle === 'group' ? { group } : {}) })
      .then((d) => live && (setData(d), setError(null)))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [api, board, period, circle, group, needGroup]);
  const medal = ['🥇', '🥈', '🥉'];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
        <Chips
          label="Board"
          value={board}
          onChange={setBoard}
          options={(Object.keys(STREAK_BOARD_INFO) as StreakBoard[]).map((b) => ({
            id: b,
            label: `${STREAK_BOARD_INFO[b].emoji} ${STREAK_BOARD_INFO[b].title}`,
          }))}
        />
        <div className="flex flex-wrap gap-4">
          {allTime ? null : (
            <Chips
              label="Period"
              value={period}
              onChange={setPeriod}
              options={[
                { id: 'day', label: 'Today' },
                { id: 'week', label: 'This week' },
                { id: 'month', label: 'This month' },
                { id: 'all', label: 'All time' },
              ]}
            />
          )}
          <Chips
            label="Circle"
            value={circle}
            onChange={setCircle}
            options={[
              { id: 'workspace', label: 'My workspace' },
              { id: 'connections', label: 'My connections' },
              { id: 'group', label: 'A group' },
              ...(me.rules.boards.everyone ? [{ id: 'everyone' as const, label: 'Everyone' }] : []),
            ]}
          />
          {circle === 'group' ? (
            <select
              aria-label="Group"
              value={group}
              onChange={(e) => setGroup(e.target.value)}
              className="rounded-md border border-border bg-surface px-2 py-1 text-meta text-text"
            >
              <option value="">Pick a group</option>
              {groups.map((c) => (
                <option key={c.conversationId} value={c.conversationId}>
                  {conversationTitle(c, session!.user.userId, directory)}
                </option>
              ))}
            </select>
          ) : null}
        </div>
        <p className="text-[11px] text-text-muted">
          Only names, photos and verified scores are shown. People choose which boards they appear
          on.
        </p>
      </div>
      {error ? (
        <StateView state="error" title="Leaderboard didn’t load" description={error} />
      ) : null}
      {needGroup ? (
        <Empty text="Pick a group or channel you are in to compare with its members." />
      ) : null}
      {!data && !error && !needGroup ? <Skeleton /> : null}
      {data ? (
        <>
          {data.rows.length >= 3 ? (
            <div className="grid grid-cols-3 items-end gap-3">
              {[1, 0, 2].map((idx) => {
                const r = data.rows[idx]!;
                return (
                  <div
                    key={r.userId}
                    className={cn(
                      'sc-pop-in flex flex-col items-center rounded-2xl border border-border bg-surface p-3 text-center shadow-sm',
                      idx === 0 && 'pb-6 pt-5 ring-2 ring-[#fbbf24]/60',
                    )}
                    style={{ animationDelay: `${idx * 90}ms` }}
                  >
                    <span className="text-3xl">{medal[idx]}</span>
                    <Avatar
                      profileId={r.userId}
                      name={r.name}
                      src={avatarUrl(r.avatarUrl)}
                      size={idx === 0 ? 'lg' : 'md'}
                    />
                    <p className="mt-1 line-clamp-1 text-label font-bold text-text">
                      {r.me ? 'You' : <PersonLink userId={r.userId} name={r.name} />}
                    </p>
                    {r.title ? (
                      <p className="line-clamp-1 text-[11px] text-text-muted">
                        {r.title.emoji} {r.title.title}
                      </p>
                    ) : null}
                    <p className="text-meta font-semibold text-accent">
                      {r.score.toLocaleString()} {STREAK_BOARD_INFO[board].unit}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : null}
          <ol className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {data.rows.length === 0 ? (
              <li className="p-6 text-center text-meta text-text-muted">
                No scores yet in this circle. Be the first!
              </li>
            ) : null}
            {data.rows.map((r) => (
              <li
                key={r.userId}
                className={cn('flex items-center gap-3 px-4 py-2.5', r.me && 'bg-accent/10')}
              >
                <span className="w-8 text-center text-label font-black text-text-muted">
                  {medal[r.rank - 1] ?? r.rank}
                </span>
                <Move n={r.move} />
                <Avatar profileId={r.userId} name={r.name} src={avatarUrl(r.avatarUrl)} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-semibold text-text">
                    {r.me ? `${r.name} (you)` : <PersonLink userId={r.userId} name={r.name} />}
                    {r.handle ? (
                      <span className="ms-1 font-normal text-text-muted">@{r.handle}</span>
                    ) : null}
                  </span>
                  <span className="block truncate text-[11px] text-text-muted">
                    {r.title ? `${r.title.emoji} ${r.title.title} · ` : ''}
                    🏅 {r.badges}
                  </span>
                </span>
                {r.streak ? (
                  <span className="hidden text-meta font-semibold text-text sm:inline">
                    🔥 {r.streak}
                  </span>
                ) : null}
                <span className="rounded-full bg-surface-raised px-2 py-0.5 text-[11px] text-text-muted">
                  Lv {r.level}
                </span>
                <span className="w-16 text-right text-label font-bold text-text">
                  {r.score.toLocaleString()}
                </span>
              </li>
            ))}
          </ol>
          {data.me && !data.rows.some((r) => r.me) ? (
            <p className="text-center text-meta text-text-muted">
              You are #{data.me.rank} with {data.me.score} {STREAK_BOARD_INFO[board].unit}.
            </p>
          ) : null}
          {data.hiddenByPrefs ? (
            <p className="text-center text-meta text-text-muted">
              Your settings keep you off this board. Change it in Settings.
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

// ─── badges ───────────────────────────────────────────────────────────────────

const RARITY: Record<BadgeInfo['rarity'], string> = {
  common: 'ring-border',
  rare: 'ring-[#38bdf8]/70',
  epic: 'ring-[#a855f7]/70 shadow-[0_0_18px_rgba(168,85,247,.35)]',
  legendary: 'ring-[#fbbf24] shadow-[0_0_24px_rgba(251,191,36,.5)]',
};

function BadgeTile({
  b,
  earned,
  onShare,
}: {
  b: BadgeInfo | EarnedBadge;
  earned: boolean;
  onShare?: () => void;
}) {
  const { open } = useDetail();
  return (
    <div
      title={b.description}
      role="button"
      tabIndex={0}
      onClick={() => open({ kind: 'badge', id: b.id })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open({ kind: 'badge', id: b.id });
        }
      }}
      className={cn(
        'group relative flex cursor-pointer flex-col items-center gap-1 rounded-2xl bg-surface p-3 text-center ring-2 transition hover:-translate-y-0.5',
        earned ? RARITY[b.rarity] : 'opacity-45 grayscale ring-border',
      )}
    >
      <span
        className={cn(
          'flex size-12 items-center justify-center rounded-full text-2xl',
          earned && 'sc-badge-shine',
        )}
        style={{ background: `${b.color}26` }}
      >
        {b.emoji}
      </span>
      <p className="line-clamp-2 text-[11px] font-semibold leading-tight text-text">{b.title}</p>
      <p className="text-[10px] capitalize text-text-muted">
        {earned && 'earnedAt' in b ? fmtDay(b.earnedAt.slice(0, 10)) : b.rarity}
      </p>
      {earned && onShare ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onShare();
          }}
          aria-label={`Share the ${b.title} badge`}
          className="absolute right-1.5 top-1.5 rounded-full p-1 text-text-muted opacity-0 transition hover:bg-surface-raised hover:text-text focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Share2 className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

function BadgesTab({ data }: { data: StreaksOverview }) {
  const earned = data.badges;
  const have = new Map(earned.map((b) => [b.id, b]));
  const { share } = useShareAchievement();
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface p-4">
        <Medal className="size-6 text-[#f59e0b]" />
        <p className="text-label text-text">
          <b>{earned.length}</b> badge{earned.length === 1 ? '' : 's'} earned. Badges are cosmetic:
          they show on your profile if you allow it.
        </p>
      </div>
      {BADGE_GROUPS.map((g) => {
        // Ranks and challenges are set in the Console; what you earned stays as it was.
        const list: BadgeInfo[] =
          g.id === 'ranks'
            ? [
                ...data.ranks.map((x) => have.get(rankBadgeId(x.days)) ?? rankBadge(x)),
                ...earned.filter(
                  (b) =>
                    b.group === 'ranks' && !data.ranks.some((x) => rankBadgeId(x.days) === b.id),
                ),
              ]
            : g.id === 'challenges'
              ? earned.filter((b) => b.group === 'challenges')
              : REWARD_BADGES.filter((b) => b.group === g.id);
        if (!list.length) return null;
        return (
          <section key={g.id}>
            <SectionTitle
              icon={<Crown />}
              title={g.title}
              hint={`${list.filter((b) => have.has(b.id)).length}/${list.length}`}
            />
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
              {list.map((b) => (
                <BadgeTile
                  key={b.id}
                  b={have.get(b.id) ?? b}
                  earned={have.has(b.id)}
                  onShare={() => void share(b.id, { what: 'badge', badgeId: b.id })}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ─── your year ────────────────────────────────────────────────────────────────

function YearTab({ data }: { data: StreaksOverview }) {
  const api = useStreaksApi();
  const { open } = useDetail();
  const [days, setDays] = React.useState<ActivityDay[] | null>(null);
  React.useEffect(() => {
    void api
      .activity()
      .then(setDays)
      .catch(() => setDays([]));
  }, [api]);
  if (!days) return <Skeleton />;
  const by = new Map(days.map((d) => [d.day, d]));
  const today = new Date();
  const end = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 7 * 52 - ((end.getUTCDay() + 6) % 7));
  const cells: { day: string; xp: number }[] = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const k = d.toISOString().slice(0, 10);
    cells.push({ day: k, xp: by.get(k)?.xp ?? 0 });
  }
  const max = Math.max(1, ...cells.map((c) => c.xp));
  const shade = (xp: number) =>
    xp === 0
      ? 'bg-surface-raised'
      : xp < max * 0.25
        ? 'bg-[#fdba74]'
        : xp < max * 0.5
          ? 'bg-[#fb923c]'
          : xp < max * 0.75
            ? 'bg-[#f97316]'
            : 'bg-[#c2410c]';
  const totals = new Map<string, number>();
  for (const d of days)
    for (const [k, v] of Object.entries(d.counts)) totals.set(k, (totals.get(k) ?? 0) + (v ?? 0));
  const activeDays = days.filter((d) => d.xp > 0 || Object.keys(d.counts).length).length;
  return (
    <div className="flex flex-col gap-4">
      <CalendarSection data={data} days={days} />
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat icon={<CalendarDays />} label="Active days" value={activeDays} />
        <Stat icon={<Zap />} label="XP this year" value={days.reduce((n, d) => n + d.xp, 0)} />
        <Stat
          icon={<BarChart3 />}
          label="Actions counted"
          value={[...totals.values()].reduce((a, b) => a + b, 0)}
        />
        <Stat
          icon={<Flame />}
          label="Best day"
          value={days.reduce((m, d) => Math.max(m, d.xp), 0)}
          suffix=" XP"
        />
      </div>
      <div className="overflow-x-auto rounded-2xl border border-border bg-surface p-4">
        <div
          className="grid w-max grid-flow-col gap-[3px]"
          style={{ gridTemplateRows: 'repeat(7, 12px)' }}
          role="img"
          aria-label={`Activity over the last year: ${cells.filter((c) => c.xp > 0).length} active days`}
          onClick={(e) => {
            const day = (e.target as HTMLElement).closest<HTMLElement>('[data-day]')?.dataset.day;
            if (day) open({ kind: 'day', day });
          }}
        >
          {cells.map((c) => (
            <span
              key={c.day}
              data-day={c.day}
              title={`${fmtDay(c.day)}: ${c.xp} XP`}
              className={cn(
                'size-3 cursor-pointer rounded-[3px] transition hover:scale-150 hover:ring-1 hover:ring-text',
                shade(c.xp),
              )}
            />
          ))}
        </div>
        <p className="mt-2 text-[11px] text-text-muted">
          Each square is a day. Darker means more XP. Tap a day to see what counted.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {[...data.rules.activities.map((a) => a.id), 'friend' as const].map((k) => (
          <div
            key={k}
            className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3"
          >
            <span className="text-2xl">{k === 'friend' ? '🔥' : activityInfo(k).emoji}</span>
            <div>
              <p className="text-label font-semibold text-text">
                {k === 'friend' ? 'Friend chats' : activityInfo(k).title}
              </p>
              <p className="text-meta text-text-muted">{totals.get(k) ?? 0} counted this year</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  suffix = '',
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  suffix?: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 [&_svg]:size-5 [&_svg]:text-[#f97316]">
      {icon}
      <p className="mt-2 text-2xl font-black text-text">
        {value.toLocaleString()}
        {suffix}
      </p>
      <p className="text-meta text-text-muted">{label}</p>
    </div>
  );
}

// ─── settings ─────────────────────────────────────────────────────────────────

function Row({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-label font-semibold text-text">{title}</p>
        {body ? <p className="text-meta text-text-muted">{body}</p> : null}
      </div>
      {children}
    </div>
  );
}

function SettingsTab({
  data,
  setData,
}: {
  data: StreaksOverview;
  setData: React.Dispatch<React.SetStateAction<StreaksOverview | null>>;
}) {
  const api = useStreaksApi();
  const { toast } = useToast();
  const { session } = useAuth();
  const isOwner = session?.user.role === 'owner';
  const [breakDays, setBreakDays] = React.useState(7);
  const p = data.prefs;
  const save = async (patch: Partial<StreakPrefs>) => {
    setData((d) => (d ? { ...d, prefs: { ...d.prefs, ...patch } } : d));
    try {
      const prefs = await api.setPrefs(patch);
      setData((d) => (d ? { ...d, prefs } : d));
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    }
  };
  const brk = async (on: boolean) => {
    try {
      setData(on ? await api.startBreak(breakDays) : await api.endBreak());
    } catch (e) {
      toast({ tone: 'danger', title: (e as Error).message });
    }
  };
  const select = 'rounded-md border border-border bg-surface px-2 py-1.5 text-label text-text';
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-2xl border border-border bg-surface px-4 py-2">
        <h3 className="pt-2 text-label font-bold text-text">Privacy</h3>
        <div className="divide-y divide-border">
          <Row
            title="Who sees my streaks and level"
            body="On your profile. Blocked people never see them."
          >
            <select
              className={select}
              value={p.visibility}
              onChange={(e) =>
                void save({ visibility: e.target.value as StreakPrefs['visibility'] })
              }
            >
              <option value="everyone">Everyone</option>
              <option value="connections">Connections and colleagues</option>
              <option value="only_me">Only me</option>
            </select>
          </Row>
          <Row title="Show my badges on my profile">
            <Switch
              label="Show badges"
              checked={p.showBadges}
              onChange={(v) => void save({ showBadges: v })}
            />
          </Row>
          <Row title="Leaderboards" body="Which boards you appear on.">
            <select
              className={select}
              value={p.leaderboard}
              onChange={(e) =>
                void save({ leaderboard: e.target.value as StreakPrefs['leaderboard'] })
              }
            >
              <option value="everyone">All boards</option>
              <option value="connections">Workspace and connections only</option>
              <option value="off">Don’t show me</option>
            </select>
          </Row>
          <Row title="Friend streak flames in chats">
            <Switch
              label="Friend streaks"
              checked={p.friendStreaks}
              onChange={(v) => void save({ friendStreaks: v })}
            />
          </Row>
        </div>
      </section>
      <section className="rounded-2xl border border-border bg-surface px-4 py-2">
        <h3 className="pt-2 text-label font-bold text-text">Reminders and celebrations</h3>
        <div className="divide-y divide-border">
          <Row
            title="Streak reminders"
            body="One a day at most, only when a streak of 3+ days ends tonight."
          >
            <Switch
              label="Streak reminders"
              checked={p.reminders}
              onChange={(v) => void save({ reminders: v })}
            />
          </Row>
          <Row title="Reminder time" body="In your time zone.">
            <select
              className={select}
              disabled={!p.reminders}
              value={p.reminderHour}
              onChange={(e) => void save({ reminderHour: Number(e.target.value) })}
            >
              {Array.from({ length: 18 }, (_, i) => i + 6).map((h) => (
                <option key={h} value={h}>
                  {h === 12 ? '12 PM' : h > 12 ? `${h - 12} PM` : `${h} AM`}
                </option>
              ))}
            </select>
          </Row>
          <Row
            title="Leaderboard news"
            body="Once a week at most, when you climb the board with everyone."
          >
            <Switch
              label="Leaderboard news"
              checked={p.boardAlerts}
              onChange={(v) => void save({ boardAlerts: v })}
            />
          </Row>
          <Row title="Celebration screens" body="Confetti when you hit a milestone or level up.">
            <Switch
              label="Celebrations"
              checked={p.celebrations}
              onChange={(v) => void save({ celebrations: v })}
            />
          </Row>
        </div>
      </section>
      <section className="rounded-2xl border border-border bg-surface px-4 py-2">
        <h3 className="pt-2 text-label font-bold text-text">Streaks I track</h3>
        <div className="divide-y divide-border">
          {data.streaks
            .map((x) => x.kind as keyof typeof STREAK_INFO)
            .map((k) => (
              <Row key={k} title={`${STREAK_INFO[k].emoji} ${STREAK_INFO[k].title}`}>
                <Switch
                  label={STREAK_INFO[k].title}
                  checked={!p.off.includes(k)}
                  onChange={(v) =>
                    void save({ off: v ? p.off.filter((x) => x !== k) : [...p.off, k] })
                  }
                />
              </Row>
            ))}
        </div>
      </section>
      {isOwner ? <CompanySettings /> : null}
      <section className="rounded-2xl border border-border bg-surface p-4">
        <h3 className="flex items-center gap-2 text-label font-bold text-text">
          <PauseCircle className="size-4 text-accent" /> Break mode
        </h3>
        <p className="mt-1 text-meta text-text-muted">
          Going on holiday or need time off? Pause every streak for up to {MAX_BREAK_DAYS} days. No
          reminders, and nothing is lost. After a break, the next one is available a week later.
        </p>
        {data.breakMode ? (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-accent/10 p-3">
            <p className="text-label text-text">On a break until {fmtDay(data.breakMode.until)}</p>
            <Button size="sm" variant="secondary" onClick={() => void brk(false)}>
              End break
            </Button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select
              className={select}
              value={breakDays}
              onChange={(e) => setBreakDays(Number(e.target.value))}
            >
              {Array.from({ length: MAX_BREAK_DAYS }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d} day{d === 1 ? '' : 's'}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              onClick={() => void brk(true)}
              disabled={!!data.breakNextAllowed && data.today < data.breakNextAllowed}
            >
              Start break
            </Button>
            {data.breakNextAllowed && data.today < data.breakNextAllowed ? (
              <span className="text-meta text-text-muted">
                Next break from {fmtDay(data.breakNextAllowed)}
              </span>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
