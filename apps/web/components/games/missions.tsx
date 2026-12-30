'use client';
import * as React from 'react';
import { CalendarClock, Gift, Sparkles, Star, Target, TrendingUp, Trophy } from 'lucide-react';
import {
  DEFAULT_MISSION_SETTINGS,
  fmtPct,
  HUB_GAME_BY_ID,
  MISSION_PERIOD_LABELS,
  MISSION_PERIODS,
  MISSION_TEMPLATES,
  hubGameTitle,
  type GameOfTheDayView,
  type GamingDashboard,
  type HubGame,
  type MissionSettings,
  type MissionView,
  type PeriodStats,
} from '@sampledge/contracts';
import { Button, StateView, Switch, cn, useToast, PersonLink } from '@sampledge/ui';
import { rankStep } from '@/lib/player-ranks';
import { useCompetitionLive } from '@/lib/game-competition';
import { PerformanceDashboard } from '../brain/performance/progress';
import { useMissionsApi, type MissionsAdminView } from '@/lib/game-missions';

function Card({
  title,
  icon,
  aside,
  children,
  className,
}: {
  title: string;
  icon?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-2xl border border-border bg-surface p-4', className)}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-title font-bold [&_svg]:size-5">
          {icon}
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** "5h 12m left", refreshed every minute. */
export function useTimeLeft(endsAt: string | undefined) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!endsAt) return '';
  const ms = Math.max(0, Date.parse(endsAt) - now);
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return d ? `${d}d ${h}h left` : h ? `${h}h ${m}m left` : `${m}m left`;
}

const DIFF_COLOURS: Record<string, string> = {
  easy: 'bg-emerald-600 text-white',
  medium: 'bg-amber-400 text-slate-900',
  hard: 'bg-rose-600 text-white',
};

// ---------------------------------------------------------------- Game of the Day

/** Today's featured game with countdown, points, players and today's board. */
export function GameOfTheDayCard({ onPlay }: { onPlay: (g: HubGame) => void }) {
  const api = useMissionsApi();
  const read = React.useCallback(() => api.gameOfTheDay(), [api]);
  const { data: g } = useCompetitionLive(read);
  const left = useTimeLeft(g?.endsAt);
  if (!g) return null;
  const game = HUB_GAME_BY_ID[g.game];
  return (
    <section
      className="relative overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-br from-amber-50 to-orange-50 p-5 text-slate-900"
      aria-labelledby="gotd-title"
      data-testid="game-of-the-day"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-4">
          <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white/80 text-4xl shadow-sm">
            <span aria-hidden>{g.emoji}</span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-meta font-semibold uppercase tracking-widest text-amber-700">
              <Star className="size-4" aria-hidden /> Game of the Day
              {g.pinned ? ' · picked by your team' : ''}
            </div>
            <h2 id="gotd-title" className="text-headline font-black">
              {g.title}
            </h2>
            <p className="max-w-xl text-body text-slate-600">{g.blurb}</p>
            <div className="mt-2 flex flex-wrap gap-2 text-meta">
              <span className="rounded-full bg-white/70 px-2 py-0.5">⏱ {g.minutes}</span>
              <span className="rounded-full bg-white/70 px-2 py-0.5">
                {g.difficulty
                  ? `Easy ${g.points.easy} · Medium ${g.points.medium} · Hard ${g.points.hard} SC`
                  : `${g.points.medium} SC`}
              </span>
              {g.bonus ? (
                <span className="rounded-full bg-white/70 px-2 py-0.5">
                  +{g.bonus} mission bonus
                </span>
              ) : null}
              <span className="rounded-full bg-white/70 px-2 py-0.5">
                {g.players} {g.players === 1 ? 'player' : 'players'} today
              </span>
              <span className="rounded-full bg-white/70 px-2 py-0.5 font-semibold" aria-live="off">
                <CalendarClock className="mr-1 inline size-3.5" aria-hidden />
                {left}
              </span>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Button onClick={() => game && onPlay(game)} disabled={!game}>
            {g.mine.played ? 'Play again' : 'Play now'}
          </Button>
          {g.mine.played ? (
            <span className="text-meta text-slate-600">
              Your best today: {g.mine.best}
              {g.mine.rank ? ` · #${g.mine.rank}` : ''}
            </span>
          ) : null}
        </div>
      </div>
      {g.board.length ? (
        <ol className="mt-4 grid gap-1 sm:grid-cols-2 lg:grid-cols-5" aria-label="Today’s board">
          {g.board.slice(0, 5).map((r) => (
            <li
              key={r.userId}
              className={cn(
                'flex items-center justify-between gap-2 rounded-xl bg-white/70 px-3 py-1.5 text-meta',
                r.me && 'ring-2 ring-amber-500',
              )}
            >
              <span className="truncate">
                <b>#{r.rank}</b> {r.me ? 'You' : <PersonLink userId={r.userId} name={r.name} />}
              </span>
              <span className="tabular-nums">{r.points} SC</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-meta text-slate-600">No one has played yet today. Be the first.</p>
      )}
    </section>
  );
}

// ---------------------------------------------------------------- missions

function MissionRow({
  m,
  onClaim,
  busy,
}: {
  m: MissionView;
  onClaim: (m: MissionView) => void;
  busy: boolean;
}) {
  const left = useTimeLeft(m.endsAt);
  return (
    <li
      className="flex flex-col gap-2 rounded-2xl border border-border bg-surface-raised p-3"
      data-testid="mission"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="text-2xl" aria-hidden>
            {m.emoji}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{m.title}</span>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-meta capitalize',
                  DIFF_COLOURS[m.difficulty],
                )}
              >
                {m.difficulty}
              </span>
            </div>
            <p className="text-meta text-text-muted">{m.description}</p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="font-bold tabular-nums">+{m.points}</div>
          <div className="text-meta text-text-muted">SampCoins</div>
        </div>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-border"
        role="progressbar"
        aria-label={`${m.title} progress`}
        aria-valuemin={0}
        aria-valuemax={m.target}
        aria-valuenow={m.progress}
      >
        <div
          className={cn(
            'h-full rounded-full',
            m.status === 'active' ? 'bg-indigo-500' : 'bg-emerald-500',
          )}
          style={{ width: `${m.percent}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-meta text-text-muted">
        <span className="tabular-nums">
          {m.progress} / {m.target} · {m.percent}%
        </span>
        {m.status === 'claimed' ? (
          <span className="font-semibold text-emerald-600">Claimed ✓</span>
        ) : m.status === 'complete' ? (
          <Button size="sm" onClick={() => onClaim(m)} disabled={busy}>
            <Gift /> Claim {m.points} SC
          </Button>
        ) : (
          <span>{left}</span>
        )}
      </div>
    </li>
  );
}

export function MissionsTab() {
  const api = useMissionsApi();
  const { toast } = useToast();
  const read = React.useCallback(() => api.missions(), [api]);
  const { data, error, setData } = useCompetitionLive(read);
  const [busy, setBusy] = React.useState<string | null>(null);
  if (error && !data)
    return <StateView state="error" title="Missions didn’t load" description={error} />;
  if (!data) return <div className="p-10 text-center text-text-muted">Loading missions…</div>;
  if (!data.enabled)
    return (
      <StateView
        state="empty"
        title="Missions are off"
        description="Your workspace owner has switched missions off."
      />
    );
  const claim = async (m: MissionView) => {
    setBusy(m.key);
    try {
      const r = await api.claim(m.key);
      setData({
        ...data,
        budget: r.budget,
        missions: data.missions.map((x) => (x.key === m.key ? r.mission : x)),
      });
      toast({
        title: r.credited ? `+${r.credited} SC added to your wallet` : 'Already claimed',
        tone: 'success',
      });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const ready = data.missions.filter((m) => m.status === 'complete').length;
  return (
    <div className="flex flex-col gap-5" data-testid="missions-tab">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
        <div>
          <h2 className="flex items-center gap-2 text-title font-bold">
            <Target className="size-5" aria-hidden /> Missions
          </h2>
          <p className="text-meta text-text-muted">
            Optional goals that refresh every day, week and month. Progress comes from games the
            server checked, and nothing is lost if you skip one.
          </p>
        </div>
        <div className="text-right text-meta">
          <div>
            <b className="tabular-nums">{data.budget.used}</b> / {data.budget.limit} SC this month
          </div>
          {ready ? (
            <div className="font-semibold text-emerald-600">{ready} ready to claim</div>
          ) : null}
        </div>
      </div>
      {MISSION_PERIODS.map((p) => {
        const list = data.missions.filter((m) => m.period === p);
        if (!list.length) return null;
        return (
          <Card key={p} title={MISSION_PERIOD_LABELS[p]} icon={<Sparkles />}>
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((m) => (
                <MissionRow key={m.key} m={m} onClaim={claim} busy={busy === m.key} />
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- dashboard

function Delta({ now, before, label }: { now: number; before: number; label: string }) {
  const d = now - before;
  return (
    <div className="rounded-xl bg-surface-raised p-3">
      <div className="text-meta text-text-muted">{label}</div>
      <div className="text-title font-bold tabular-nums">{now}</div>
      <div
        className={cn(
          'text-meta tabular-nums',
          d > 0 ? 'text-emerald-600' : d < 0 ? 'text-text-muted' : 'text-text-muted',
        )}
      >
        {d > 0 ? `▲ ${d}` : d < 0 ? `▼ ${-d}` : '='} vs before
      </div>
    </div>
  );
}

function Compare({ title, now, before }: { title: string; now: PeriodStats; before: PeriodStats }) {
  return (
    <div>
      <div className="mb-2 text-label font-semibold">{title}</div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Delta label="Played" now={now.played} before={before.played} />
        <Delta label="Wins" now={now.wins} before={before.wins} />
        <Delta label="SampCoins" now={now.points} before={before.points} />
        <Delta label="Win %" now={now.winRate} before={before.winRate} />
      </div>
    </div>
  );
}

/** Personal gaming dashboard: own numbers only, compared with your own past. */
export function GamingDashboardPanel({ onMissions }: { onMissions: () => void }) {
  const api = useMissionsApi();
  const read = React.useCallback(() => api.dashboard(), [api]);
  const { data: d } = useCompetitionLive<GamingDashboard>(read);
  if (!d) return <div className="p-6 text-center text-text-muted">Loading your dashboard…</div>;
  const tile = (label: string, value: React.ReactNode, sub?: string) => (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="text-meta text-text-muted">{label}</div>
      <div className="text-headline font-black tabular-nums">{value}</div>
      {sub ? <div className="text-meta text-text-muted">{sub}</div> : null}
    </div>
  );
  return (
    <div className="flex flex-col gap-4" data-testid="gaming-dashboard">
      <h2 className="text-headline font-black">Welcome back, {d.name} 👋</h2>
      <PerformanceDashboard />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tile(
          'Rank this week',
          d.rank.week ? `#${d.rank.week}` : '–',
          d.rank.players ? `of ${d.rank.players} players` : undefined,
        )}
        {tile('Rank this month', d.rank.month ? `#${d.rank.month}` : '–')}
        {tile('Available SampCoins', d.points.available, 'to spend on rewards')}
        {tile('Lifetime SampCoins', d.points.lifetime, `competitive net ${d.points.competitive}`)}
        {tile('Playing streak', `${d.streak.current}d`, `longest ${d.streak.best} days`)}
        {tile(
          '1v1 record',
          `${d.record.wins}–${d.record.losses}`,
          `${fmtPct(d.record.winRate)} wins · ${d.record.draws} draws`,
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title="Active missions"
          icon={<Target />}
          aside={
            <Button size="sm" variant="ghost" onClick={onMissions}>
              {d.claimable ? `${d.claimable} to claim` : 'All missions'}
            </Button>
          }
        >
          {d.missions.length ? (
            <ul className="flex flex-col gap-2">
              {d.missions.slice(0, 4).map((m) => (
                <li key={m.key} className="flex items-center gap-3">
                  <span aria-hidden>{m.emoji}</span>
                  <span className="min-w-0 flex-1 truncate text-body">{m.title}</span>
                  <span className="text-meta tabular-nums text-text-muted">
                    {m.status === 'complete' ? 'Ready' : `${m.progress}/${m.target}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-meta text-text-muted">
              All done for now. New missions arrive tomorrow.
            </p>
          )}
        </Card>
        <Card title="How you’re doing" icon={<TrendingUp />}>
          <ul className="mb-3 flex list-disc flex-col gap-1 pl-5 text-body">
            {d.insights.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <Compare title="This week vs last week" now={d.week.now} before={d.week.before} />
          <div className="mt-3">
            <Compare title="This month vs last month" now={d.month.now} before={d.month.before} />
          </div>
        </Card>
        <Card title="Recent wins" icon={<Trophy />}>
          {d.victories.length ? (
            <ul className="flex flex-col gap-1.5 text-body">
              {d.victories.map((v) => (
                <li key={v.id} className="flex justify-between gap-2">
                  <span className="truncate">🏆 {v.title}</span>
                  <span className="text-meta tabular-nums text-text-muted">+{v.points}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-meta text-text-muted">No wins yet this month.</p>
          )}
          {d.bestGame ? (
            <p className="mt-2 text-meta text-text-muted">
              Best game lately: {d.bestGame.title} ({d.bestGame.wins} wins)
            </p>
          ) : null}
        </Card>
        <Card title="Badges and challengers" icon={<Sparkles />}>
          {d.achievements.length ? (
            <ul className="mb-3 flex flex-wrap gap-2">
              {d.achievements.map((a) => (
                <li key={a.id} className="rounded-full bg-surface-raised px-3 py-1 text-meta">
                  {a.emoji} {a.title}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-3 text-meta text-text-muted">Your next badge is a game away.</p>
          )}
          {d.suggested.length ? (
            <>
              <div className="text-label font-semibold">
                Fair matches for {hubGameTitle(d.suggested[0]!.game)}
              </div>
              <ul className="mt-1 flex flex-wrap gap-2">
                {d.suggested.map((s) => (
                  <li key={s.userId} className="rounded-full bg-surface-raised px-3 py-1 text-meta">
                    {s.name} · {rankStep('games', s.tier).title}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- owner settings

export function MissionsAdmin() {
  const api = useMissionsApi();
  const { toast } = useToast();
  const [v, setV] = React.useState<MissionsAdminView | null>(null);
  const [draft, setDraft] = React.useState<MissionSettings | null>(null);
  const [pinDay, setPinDay] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [pinGame, setPinGame] = React.useState('');
  React.useEffect(() => {
    void api.admin().then((x) => {
      setV(x);
      setDraft(x.settings);
    });
  }, [api]);
  if (!v || !draft) return null;
  const set = (p: Partial<MissionSettings>) => setDraft({ ...draft, ...p });
  const save = async (next = draft) => {
    try {
      const r = await api.setAdmin(next);
      setV(r);
      setDraft(r.settings);
      toast({ title: `Missions saved (version ${r.version})`, tone: 'success' });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };
  const pin = async (game: string | null, day = pinDay) => {
    try {
      const r = await api.pin(day, game);
      setV(r);
      setDraft(r.settings);
      toast({
        title: game ? `${hubGameTitle(game)} pinned for ${day}` : 'Pin removed',
        tone: 'success',
      });
    } catch (e) {
      toast({ title: (e as Error).message, tone: 'danger' });
    }
  };
  return (
    <Card title="Missions and Game of the Day" icon={<Target />}>
      <div className="grid gap-4 lg:grid-cols-2" data-testid="missions-admin">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span>
              <span className="block font-semibold">Missions</span>
              <span className="text-meta text-text-muted">
                Optional daily, weekly and monthly goals that pay into the rewards wallet.
              </span>
            </span>
            <Switch
              label="Missions"
              checked={draft.enabled}
              onChange={(x) => set({ enabled: x })}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>
              <span className="block font-semibold">Game of the Day</span>
              <span className="text-meta text-text-muted">
                One featured game each day, with its own board, at the top of Play.
              </span>
            </span>
            <Switch
              label="Game of the Day"
              checked={draft.gameOfTheDay}
              onChange={(x) => set({ gameOfTheDay: x })}
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {MISSION_PERIODS.map((p) => (
              <label key={p} className="flex flex-col gap-1 text-meta">
                {MISSION_PERIOD_LABELS[p]}
                <input
                  type="number"
                  min={0}
                  max={5}
                  className="rounded-lg border border-border bg-surface px-2 py-1"
                  value={draft.counts[p]}
                  onChange={(e) =>
                    set({ counts: { ...draft.counts, [p]: Number(e.target.value) || 0 } })
                  }
                />
              </label>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-meta">
            Most mission SampCoins per person per month
            <input
              type="number"
              min={0}
              max={DEFAULT_MISSION_SETTINGS.monthlyBudget}
              className="rounded-lg border border-border bg-surface px-2 py-1"
              value={draft.monthlyBudget}
              onChange={(e) => set({ monthlyBudget: Number(e.target.value) || 0 })}
            />
          </label>
          <p className="text-meta text-text-muted">
            You can make a mission pay less than SampConnect set, not more: SampCoins can be used
            for vouchers.
          </p>
          <div className="rounded-xl bg-surface-raised p-3">
            <div className="text-label font-semibold">Pin a Game of the Day</div>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1 text-meta">
                Date
                <input
                  type="date"
                  className="rounded-lg border border-border bg-surface px-2 py-1"
                  value={pinDay}
                  onChange={(e) => setPinDay(e.target.value)}
                />
              </label>
              <label className="flex flex-col gap-1 text-meta">
                Game
                <select
                  className="rounded-lg border border-border bg-surface px-2 py-1"
                  value={pinGame}
                  onChange={(e) => setPinGame(e.target.value)}
                >
                  <option value="">Choose a game</option>
                  {v.gotdGames.map((g) => (
                    <option key={g} value={g}>
                      {hubGameTitle(g)}
                    </option>
                  ))}
                </select>
              </label>
              <Button size="sm" disabled={!pinGame} onClick={() => void pin(pinGame)}>
                Pin
              </Button>
            </div>
            {Object.keys(draft.featured).length ? (
              <ul className="mt-2 flex flex-col gap-1 text-meta">
                {Object.entries(draft.featured)
                  .sort()
                  .map(([day, g]) => (
                    <li key={day} className="flex items-center justify-between gap-2">
                      <span>
                        {day}: {hubGameTitle(g)}
                      </span>
                      <Button size="sm" variant="ghost" onClick={() => void pin(null, day)}>
                        Remove
                      </Button>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="mt-2 text-meta text-text-muted">
                Nothing pinned: a game is picked for each day automatically.
              </p>
            )}
          </div>
        </div>
        <div>
          <div className="mb-2 text-label font-semibold">Mission list</div>
          <ul className="flex max-h-[420px] flex-col gap-1 overflow-y-auto pr-1">
            {MISSION_TEMPLATES.map((m) => {
              const on = !draft.disabled.includes(m.id);
              return (
                <li key={m.id} className="flex items-center gap-2 text-meta">
                  <input
                    type="checkbox"
                    aria-label={`${m.title} on`}
                    checked={on}
                    onChange={(e) =>
                      set({
                        disabled: e.target.checked
                          ? draft.disabled.filter((x) => x !== m.id)
                          : [...draft.disabled, m.id],
                      })
                    }
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {m.emoji} {m.title}{' '}
                    <span className="text-text-muted">({MISSION_PERIOD_LABELS[m.period]})</span>
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={m.points}
                    aria-label={`${m.title} SC`}
                    className="w-16 rounded-lg border border-border bg-surface px-1 py-0.5 text-right"
                    value={draft.points[m.id] ?? m.points}
                    onChange={(e) =>
                      set({ points: { ...draft.points, [m.id]: Number(e.target.value) || 0 } })
                    }
                  />
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span className="text-meta text-text-muted">
          {v.version ? `Version ${v.version}` : 'Defaults in use'}
          {v.history[0] ? ` · last saved by ${v.history[0].by}` : ''}. Every change is in the audit
          log.
        </span>
        <Button onClick={() => void save()}>Save missions</Button>
      </div>
    </Card>
  );
}
