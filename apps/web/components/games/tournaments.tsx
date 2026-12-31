'use client';
import * as React from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Crown,
  Medal,
  Play,
  Plus,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import {
  DEFAULT_TOURNAMENT_SETTINGS,
  BRAIN_GAMES,
  HUB_GAMES,
  STAKES,
  STAKES_LABELS,
  TOURNAMENT_FORMAT_LABELS,
  TOURNAMENT_FORMATS,
  TOURNAMENT_HOURS,
  anyGameById,
  hubGameTitle,
  matchableGame,
  uuidv7,
  type CupSection,
  type Stakes,
  type TournamentFormat,
  type TournamentMatchView,
  type TournamentSettings,
  type TournamentView,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, Switch, cn } from '@sampledge/ui';
import { useCompetitionLive } from '@/lib/game-competition';
import { useTournamentsApi, type TournamentsAdminView } from '@/lib/game-tournaments';
import './match/match.css';
import { useTimeLeft } from './missions';
import { Card, useAct } from './teams';

const HOURS: Record<number, string> = { 24: '1 day', 48: '2 days', 72: '3 days', 168: '1 week' };
const MEDALS = ['🥇', '🥈', '🥉'];
const STATUS: Record<TournamentView['status'], string> = {
  registering: 'Sign-up open',
  running: 'Live',
  finished: 'Finished',
  cancelled: 'Cancelled',
};
const STATUS_CLASS: Record<TournamentView['status'], string> = {
  registering: 'bg-amber-400 text-slate-900',
  running: 'bg-rose-600 text-white',
  finished: 'bg-emerald-600 text-white',
  cancelled: 'bg-slate-600 text-white',
};
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

// ---------------------------------------------------------------- tab

/** Games → Tournaments: the season board, open/live/finished tournaments, and each bracket. */
export function TournamentsTab({
  focus,
  section: only = 'games',
  onPlay,
}: {
  focus?: string | null;
  /** Games and Brain Arena each show their own cups. */
  section?: CupSection;
  /** Opens this game to play it. */
  onPlay?: (game: string) => void;
}) {
  const api = useTournamentsApi();
  const read = React.useCallback(() => api.list(), [api]);
  const { data, error, reload } = useCompetitionLive(read);
  const [open, setOpen] = React.useState<string | null>(focus ?? null);
  const [creating, setCreating] = React.useState(false);
  React.useEffect(() => {
    if (focus) setOpen(focus);
  }, [focus]);
  if (open)
    return (
      <TournamentPage
        id={open}
        onPlay={onPlay}
        onBack={() => {
          setOpen(null);
          void reload();
        }}
      />
    );
  if (error && !data)
    return (
      <StateView
        state="error"
        title="Tournaments didn’t load"
        description={error}
        action={
          <Button size="sm" variant="secondary" onClick={() => void reload()}>
            Try again
          </Button>
        }
      />
    );
  if (!data) return <StateView state="loading" title="Loading tournaments…" />;
  const here = (list: TournamentView[]) => list.filter((t) => t.section === only);
  const weekly = here([...data.running, ...data.open]).filter((t) => t.official);
  const running = here(data.running).filter((t) => !t.official);
  const signUp = here(data.open).filter((t) => !t.official);
  const finished = here(data.finished);
  const section = (title: string, list: TournamentView[], empty: string, id: string) => (
    <Card title={title} icon={<Trophy />} testId={id}>
      {list.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {list.map((t) => (
            <TournamentRow key={t.id} t={t} onOpen={() => setOpen(t.id)} />
          ))}
        </ul>
      ) : (
        <p className="text-body text-text-muted">{empty}</p>
      )}
    </Card>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-3" data-testid="tournaments-tab">
      <div className="flex flex-col gap-4 lg:col-span-2">
        {!data.settings.enabled ? (
          <StateView
            state="empty"
            title="Tournaments are off"
            description="The workspace owner has turned tournaments off in Game settings."
          />
        ) : (
          <>
            {weekly.length ? (
              <CupBanners cups={weekly} onOpen={setOpen} onPlay={onPlay} onChanged={reload} />
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-body text-text-muted">
                Sign up, play the game during each round, and your best verified result counts.
              </p>
              {data.canCreate ? (
                <Button size="sm" onClick={() => setCreating(true)}>
                  <Plus className="size-4" /> New tournament
                </Button>
              ) : null}
            </div>
            {section(
              'Live now',
              running,
              'No tournament is running right now.',
              'tournaments-live',
            )}
            {section(
              'Sign-up open',
              signUp,
              data.canCreate
                ? data.everyone
                  ? 'Nobody has made a cup of their own right now. Make one, and everybody can sign up.'
                  : 'Nothing to sign up for yet. Set one up for your colleagues!'
                : 'Nothing to sign up for yet.',
              'tournaments-open',
            )}
            {finished.length
              ? section('Recent results', finished, '', 'tournaments-finished')
              : null}
          </>
        )}
      </div>
      <SeasonCard />
      {creating ? (
        <CreateTournament
          settings={data.settings}
          section={only}
          everyone={data.everyone}
          onClose={() => setCreating(false)}
          onSaved={(t) => {
            setCreating(false);
            setOpen(t.id);
          }}
        />
      ) : null}
    </div>
  );
}

/** The weekly cups of a section, with one button that does the next thing. */
function CupBanners({
  cups,
  onOpen,
  onPlay,
  onChanged,
}: {
  cups: TournamentView[];
  onOpen: (id: string) => void;
  onPlay?: (game: string) => void;
  onChanged: () => unknown;
}) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2" data-testid="weekly-cups">
      {cups.map((t) => (
        <CupBanner key={t.id} t={t} onOpen={onOpen} onPlay={onPlay} onChanged={onChanged} />
      ))}
    </ul>
  );
}

function CupBanner({
  t,
  onOpen,
  onPlay,
  onChanged,
}: {
  t: TournamentView;
  onOpen: (id: string) => void;
  onPlay?: (game: string) => void;
  onChanged: () => unknown;
}) {
  const api = useTournamentsApi();
  const act = useAct();
  const [busy, setBusy] = React.useState(false);
  const left = useTimeLeft(t.status === 'running' ? t.endsAt : t.startsAt);
  const best = t.format === 'score';
  const join = async () => {
    setBusy(true);
    const r = await act(
      () => api.act(t.id, 'join'),
      best ? 'You’re in! Your best result of the week counts' : 'You’re in! It starts on Friday',
    );
    setBusy(false);
    if (r) void onChanged();
  };
  return (
    <li
      className={cn(
        'sc-cup flex min-w-0 flex-col gap-3 rounded-3xl p-4 text-white',
        best ? 'sc-cup-week' : 'sc-cup-duel',
      )}
      data-testid={`cup-${t.format}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="sc-cup-icon" aria-hidden>
          {anyGameById(t.game)?.emoji ?? '🏆'}
        </span>
        <span className="min-w-0">
          <span className="block text-meta font-bold uppercase tracking-wide opacity-90">
            {best ? 'Weekly cup' : 'Friday knockout'}
          </span>
          <span className="block truncate text-title font-black">{hubGameTitle(t.game)}</span>
        </span>
      </div>
      <p className="text-label opacity-95">
        {best ? 'Your best result this week counts.' : 'One against one, a new round every day.'}{' '}
        {t.playerCount} {t.playerCount === 1 ? 'player' : 'players'}
        {left ? ` · ${best ? left : `starts in ${left.replace(' left', '')}`}` : ''}
      </p>
      <p className="text-meta opacity-90">{prizeLine(t)}</p>
      <div className="mt-auto flex flex-wrap gap-2">
        {t.canJoin ? (
          <button type="button" className="sc-cup-go" disabled={busy} onClick={() => void join()}>
            Sign up
          </button>
        ) : t.joined && t.status === 'running' && onPlay ? (
          <button type="button" className="sc-cup-go" onClick={() => onPlay(t.game)}>
            <Play className="size-4" /> Play now
          </button>
        ) : t.joined ? (
          <span className="rounded-full bg-white/20 px-3 py-2 text-label font-bold">
            ✓ You’re in
          </span>
        ) : null}
        <button type="button" className="sc-cup-more" onClick={() => onOpen(t.id)}>
          {best ? 'Standings' : t.status === 'running' ? 'Bracket' : 'Details'}
        </button>
      </div>
    </li>
  );
}

const prizeLine = (t: TournamentView) =>
  t.prizes.some(Boolean)
    ? `${t.prizes.map((p, i) => `${MEDALS[i]} ${p}`).join('  ')} SC${
        t.minPlayed ? ` when ${t.minPlayed} or more people play` : ''
      }`
    : 'For fun, without SampCoins';

/** This week's cups of a section on its first page and in the Gaming Arena. */
export function WeeklyCups({
  section,
  onOpen,
  onPlay,
}: {
  section: CupSection;
  onOpen: (id: string) => void;
  onPlay?: (game: string) => void;
}) {
  const api = useTournamentsApi();
  const read = React.useCallback(() => api.list(), [api]);
  const { data, reload } = useCompetitionLive(read);
  const cups = data
    ? [...data.running, ...data.open].filter((t) => t.official && t.section === section)
    : [];
  if (!data?.settings.enabled || !cups.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-title font-bold">
        <Trophy className="size-5 text-accent" /> Cups of this week
      </h2>
      <CupBanners cups={cups} onOpen={onOpen} onPlay={onPlay} onChanged={reload} />
    </section>
  );
}

function TournamentRow({ t, onOpen }: { t: TournamentView; onOpen: () => void }) {
  const left = useTimeLeft(
    t.status === 'running' ? t.endsAt : t.status === 'registering' ? t.startsAt : undefined,
  );
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-col gap-1 rounded-xl border border-border bg-surface-raised p-3 text-left hover:border-border-strong"
      >
        <span className="flex items-center justify-between gap-2">
          <span className="truncate font-semibold">{t.name}</span>
          <span className={cn('rounded-full px-2 text-meta font-bold', STATUS_CLASS[t.status])}>
            {STATUS[t.status]}
          </span>
        </span>
        <span className="text-meta text-text-muted">
          {hubGameTitle(t.game)} · {TOURNAMENT_FORMAT_LABELS[t.format]} · {t.playerCount}/
          {t.maxPlayers} players{t.joined ? ' · You’re in' : ''}
        </span>
        <span className="text-meta text-text-muted">
          {t.podium[0]
            ? `🏆 ${t.podium[0].name}`
            : t.status === 'registering'
              ? `Starts ${when(t.startsAt)}${left ? ` · ${left}` : ''}`
              : left
                ? `Ends in ${left.replace(' left', '')}`
                : ''}
          {t.prizes[0] ? ` · Prizes ${t.prizes.filter(Boolean).join(' / ')} SC` : ''}
        </span>
      </button>
    </li>
  );
}

// ---------------------------------------------------------------- season

function SeasonCard() {
  const api = useTournamentsApi();
  const read = React.useCallback(() => api.season(), [api]);
  const { data: s } = useCompetitionLive(read);
  const left = useTimeLeft(s?.endsAt);
  if (!s || !s.enabled) return null;
  return (
    <Card
      title={s.label}
      icon={<CalendarClock />}
      testId="season-card"
      className="self-start"
      aside={<span className="text-meta text-text-muted">{left}</span>}
    >
      <p className="mb-3 text-meta text-text-muted">
        Season SampCoins are every verified game SampCoin you earn this season. When it ends the top
        three win {s.prizes.join(' / ')} SC.
      </p>
      {s.rows.length ? (
        <ol className="flex flex-col gap-1">
          {s.rows.map((r) => (
            <li
              key={r.userId}
              className={cn(
                'flex items-center gap-2 rounded-lg px-2 py-1.5',
                r.me && 'bg-accent-soft',
              )}
            >
              <span className="w-7 text-center font-black tabular-nums">
                {r.rank <= 3 ? MEDALS[r.rank - 1] : r.rank}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{r.me ? 'You' : r.name}</span>
              <span className="font-bold tabular-nums">{r.points}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-body text-text-muted">Nobody has season SampCoins yet.</p>
      )}
      {s.me && !s.rows.some((r) => r.me) ? (
        <p className="mt-2 rounded-lg bg-accent-soft px-2 py-1.5 text-label">
          You’re #{s.me.rank} with {s.me.points} SC.
        </p>
      ) : null}
      {s.past.length ? (
        <div className="mt-4">
          <div className="mb-1 text-label font-semibold">Past champions</div>
          <ul className="flex flex-col gap-1 text-meta">
            {s.past.map((p) => (
              <li key={p.key}>
                <span className="font-semibold">{p.label}:</span>{' '}
                {p.champions.map((c) => `${MEDALS[c.place - 1]} ${c.name}`).join('  ')}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

// ---------------------------------------------------------------- page

function TournamentPage({
  id,
  onPlay,
  onBack,
}: {
  id: string;
  onPlay?: (game: string) => void;
  onBack: () => void;
}) {
  const api = useTournamentsApi();
  const act = useAct();
  const read = React.useCallback(() => api.view(id), [api, id]);
  const { data: t, error, reload } = useCompetitionLive(read);
  const left = useTimeLeft(
    t?.status === 'running'
      ? (t.rounds?.[t.rounds.length - 1]?.endsAt ?? t.endsAt)
      : t?.status === 'registering'
        ? t.startsAt
        : undefined,
  );
  const back = (
    <Button variant="ghost" size="sm" onClick={onBack} className="self-start">
      <ArrowLeft className="size-4" /> All tournaments
    </Button>
  );
  if (error && !t)
    return (
      <div className="flex flex-col gap-3">
        {back}
        <StateView
          state="error"
          title="This tournament didn’t load"
          description={error}
          action={
            <Button size="sm" variant="secondary" onClick={() => void reload()}>
              Try again
            </Button>
          }
        />
      </div>
    );
  if (!t) return <StateView state="loading" title="Loading tournament…" />;
  const run = (a: 'join' | 'leave' | 'cancel' | 'start', ok: string) =>
    void act(() => api.act(t.id, a), ok).then(() => reload());
  return (
    <div className="flex flex-col gap-4" data-testid="tournament-page">
      {back}
      <section className="rounded-3xl bg-gradient-to-br from-[#B45309] via-[#7C3AED] to-[#0F172A] p-5 text-white shadow-lg">
        {/* The buttons stay on the left: notices come in at the top right and would cover them. */}
        <div className="flex flex-col items-start gap-4">
          <div className="min-w-0">
            <span
              className={cn('rounded-full px-2 py-0.5 text-meta font-bold', STATUS_CLASS[t.status])}
            >
              {STATUS[t.status]}
              {left ? ` · ${left}` : ''}
            </span>
            <h1 className="mt-2 text-display font-black leading-tight">🏟️ {t.name}</h1>
            <p className="opacity-90">
              {hubGameTitle(t.game)} · {TOURNAMENT_FORMAT_LABELS[t.format]} ·{' '}
              {t.format === 'knockout' ? `${HOURS[t.hours]} per round` : HOURS[t.hours]} ·{' '}
              {t.official ? t.playerCount : `${t.playerCount}/${t.maxPlayers}`} players · by{' '}
              {t.createdByName}
            </p>
            {t.description ? <p className="mt-1 max-w-xl opacity-90">{t.description}</p> : null}
            <p className="mt-2 text-label opacity-90">
              {prizeLine(t)}
              {t.preview
                ? ` · each match: win +${t.preview.win}${t.preview.deducts ? `, loss −${t.preview.loss}` : ''}`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {t.canJoin ? (
              <Button onClick={() => run('join', 'You’re in! Good luck')}>Sign up</Button>
            ) : t.joined && t.status === 'registering' ? (
              <Button variant="secondary" onClick={() => run('leave', 'You left')}>
                Leave
              </Button>
            ) : t.status === 'running' && t.joined && !t.mine?.out && onPlay ? (
              <Button onClick={() => onPlay(t.game)}>
                <Play className="size-4" /> Play now
              </Button>
            ) : null}
            {t.canManage && t.status === 'registering' ? (
              <Button variant="secondary" onClick={() => run('start', 'Tournament started')}>
                Start now
              </Button>
            ) : null}
            {t.canManage && (t.status === 'registering' || t.status === 'running') ? (
              <Button
                variant="ghost"
                className="text-white"
                onClick={() => {
                  if (window.confirm(`Cancel ${t.name}? Prizes won’t be paid.`))
                    run('cancel', 'Tournament cancelled');
                }}
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </div>
      </section>
      {t.podium.length ? (
        <div className="grid gap-2 sm:grid-cols-3" data-testid="tournament-podium">
          {t.podium.map((p) => (
            <div
              key={p.place}
              className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4"
            >
              <span className="text-4xl">{MEDALS[p.place - 1]}</span>
              <span>
                <span className="block font-bold">{p.name}</span>
                <span className="text-meta text-text-muted">
                  {p.prize ? `+${p.prize} SC` : `Place ${p.place}`}
                </span>
              </span>
            </div>
          ))}
        </div>
      ) : null}
      {t.mine?.match && t.status === 'running' ? (
        <p className="rounded-xl bg-accent-soft p-3 text-body" data-testid="tournament-mine">
          <Swords className="mr-1 inline size-4" />
          Your match:{' '}
          {[t.mine.match.a, t.mine.match.b]
            .map((s) => (s ? `${s.name} (${s.best ?? 'not played yet'})` : 'a bye'))
            .join(' vs ')}
          . Play {hubGameTitle(t.game)} before the round ends: your best result counts.
        </p>
      ) : t.mine?.out ? (
        <p className="rounded-xl bg-surface-raised p-3 text-body text-text-muted">
          You’re out of this one. Thanks for playing!
        </p>
      ) : null}
      {t.rounds?.length ? (
        <Card title="Bracket" icon={<Swords />} testId="bracket">
          <div className="flex gap-4 overflow-x-auto pb-2">
            {t.rounds.map((r) => (
              <div key={r.n} className="flex min-w-56 flex-col gap-2">
                <div className="text-label font-bold">{r.label}</div>
                <div className="text-meta text-text-muted">until {when(r.endsAt)}</div>
                {r.matches.map((m) => (
                  <MatchBox key={m.id} m={m} />
                ))}
              </div>
            ))}
          </div>
        </Card>
      ) : null}
      {t.standings ? (
        <Card title="Standings" icon={<Medal />} testId="standings">
          {t.standings.length ? (
            <ol className="flex flex-col gap-1">
              {t.standings.map((r) => (
                <li
                  key={r.userId}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-2 py-1.5',
                    r.me && 'bg-accent-soft',
                  )}
                >
                  <span className="w-7 text-center font-black">
                    {r.rank <= 3 ? MEDALS[r.rank - 1] : r.rank}
                  </span>
                  <span className="flex-1 font-medium">{r.me ? 'You' : r.name}</span>
                  <span className="text-meta text-text-muted">{r.played} played</span>
                  <span className="w-12 text-right font-bold tabular-nums">{r.best}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-body text-text-muted">Nobody has played yet.</p>
          )}
        </Card>
      ) : null}
      <Card title={`Players (${t.playerCount})`} icon={<Users />}>
        {t.players?.length ? (
          <ul className="flex flex-wrap gap-2">
            {t.players.map((p) => (
              <li
                key={p.userId}
                className={cn(
                  'rounded-full border border-border px-3 py-1 text-label',
                  p.out && 'opacity-50 line-through',
                )}
              >
                {p.seed ? <span className="mr-1 text-text-muted">#{p.seed}</span> : null}
                {p.name}
                {p.place === 1 ? <Crown className="ml-1 inline size-3 text-amber-500" /> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-text-muted">Nobody has signed up yet.</p>
        )}
      </Card>
    </div>
  );
}

function MatchBox({ m }: { m: TournamentMatchView }) {
  const row = (s: TournamentMatchView['a']) => (
    <div
      className={cn(
        'flex items-center justify-between gap-2 px-2 py-1',
        s && m.winner === s.userId && 'font-bold',
        s && m.winner && m.winner !== s.userId && 'opacity-60',
      )}
    >
      <span className="truncate">{s ? s.name : 'Bye'}</span>
      <span className="tabular-nums">{s ? (s.best ?? '–') : ''}</span>
    </div>
  );
  return (
    <div
      className={cn(
        'rounded-xl border bg-surface-raised text-label',
        m.status === 'live' ? 'border-rose-500' : 'border-border',
      )}
      data-testid="bracket-match"
    >
      {row(m.a)}
      <div className="border-t border-border" />
      {row(m.b)}
      {m.why && m.why !== 'score' ? (
        <div className="border-t border-border px-2 py-0.5 text-meta text-text-muted">
          {m.why === 'bye'
            ? 'Through with a bye'
            : m.why === 'walkover'
              ? 'Only one played'
              : m.why === 'seed'
                ? 'Neither played: higher seed goes through'
                : 'Same score: earlier wins'}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- create

function CreateTournament({
  settings,
  section,
  everyone,
  onClose,
  onSaved,
}: {
  settings: TournamentSettings;
  section: CupSection;
  /** For everybody on SampConnect: a cup for fun, without points. */
  everyone: boolean;
  onClose: () => void;
  onSaved: (t: TournamentView) => void;
}) {
  const api = useTournamentsApi();
  const act = useAct();
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const games = React.useMemo(
    () =>
      everyone
        ? (section === 'brain' ? BRAIN_GAMES : HUB_GAMES).filter((g) => matchableGame(g))
        : HUB_GAMES,
    [everyone, section],
  );
  const [game, setGame] = React.useState(games[0]!.id);
  const [format, setFormat] = React.useState<TournamentFormat>('knockout');
  const [stakes, setStakes] = React.useState<Stakes>('medium');
  const [hours, setHours] = React.useState<number>(24);
  const [maxPlayers, setMaxPlayers] = React.useState(16);
  const [prizes, setPrizes] = React.useState(() =>
    [300, 150, 75].map((p) => Math.min(p, settings.maxPrize)),
  );
  const [startsAt, setStartsAt] = React.useState(() => {
    const d = new Date(Date.now() + 3_600_000);
    d.setMinutes(0, 0, 0);
    const off = d.getTimezoneOffset() * 60_000;
    return new Date(d.getTime() - off).toISOString().slice(0, 16);
  });
  const [busy, setBusy] = React.useState(false);
  const clientId = React.useMemo(() => uuidv7(), []);
  const field = 'h-10 rounded-md border border-border bg-surface px-3';
  const save = async () => {
    setBusy(true);
    const r = await act(
      () =>
        api.create({
          clientId,
          name: name.trim(),
          description: description.trim(),
          game,
          format,
          stakes,
          hours,
          maxPlayers,
          prizes,
          startsAt: new Date(startsAt).toISOString(),
        }),
      'Tournament created',
    );
    setBusy(false);
    if (r) onSaved(r);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Set up a tournament" className="max-w-xl">
        <div className="flex flex-col gap-3" data-testid="tournament-form">
          <label className="flex flex-col gap-1">
            <span className="text-label font-semibold">Name</span>
            <input
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder="Friday Sudoku Cup"
              className={field}
            />
          </label>
          {everyone ? (
            <p className="rounded-xl bg-accent-soft p-3 text-label">
              Everybody can sign up. It is for fun: no SampCoins are won or lost.
            </p>
          ) : (
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">About it (optional)</span>
              <input
                value={description}
                maxLength={300}
                onChange={(e) => setDescription(e.target.value)}
                className={field}
              />
            </label>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">Game</span>
              <select value={game} onChange={(e) => setGame(e.target.value)} className={field}>
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.emoji} {g.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">Format</span>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as TournamentFormat)}
                className={field}
              >
                {TOURNAMENT_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {TOURNAMENT_FORMAT_LABELS[f]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">Starts</span>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className={field}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">
                {format === 'knockout' ? 'Each round lasts' : 'Runs for'}
              </span>
              <select
                value={hours}
                onChange={(e) => setHours(Number(e.target.value))}
                className={field}
              >
                {TOURNAMENT_HOURS.map((h) => (
                  <option key={h} value={h}>
                    {HOURS[h]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label font-semibold">Most players</span>
              <input
                type="number"
                min={2}
                max={settings.maxPlayers}
                value={maxPlayers}
                onChange={(e) =>
                  setMaxPlayers(
                    Math.max(2, Math.min(settings.maxPlayers, Number(e.target.value) || 2)),
                  )
                }
                className={field}
              />
            </label>
            {format === 'knockout' && !everyone ? (
              <label className="flex flex-col gap-1">
                <span className="text-label font-semibold">Match stakes</span>
                <select
                  value={stakes}
                  onChange={(e) => setStakes(e.target.value as Stakes)}
                  className={field}
                >
                  {STAKES.map((s) => (
                    <option key={s} value={s}>
                      {STAKES_LABELS[s]}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          {everyone ? null : (
            <div>
              <div className="mb-1 text-label font-semibold">
                Prizes (SampCoins, at most {settings.maxPrize} each)
              </div>
              <div className="grid grid-cols-3 gap-2">
                {prizes.map((p, i) => (
                  <label key={i} className="flex items-center gap-1">
                    <span>{MEDALS[i]}</span>
                    <input
                      type="number"
                      min={0}
                      max={settings.maxPrize}
                      value={p}
                      aria-label={`Prize for place ${i + 1}`}
                      onChange={(e) =>
                        setPrizes(
                          prizes.map((x, j) =>
                            j === i
                              ? Math.max(
                                  0,
                                  Math.min(settings.maxPrize, Number(e.target.value) || 0),
                                )
                              : x,
                          ),
                        )
                      }
                      className={cn(field, 'w-full')}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
          <p className="text-meta text-text-muted">
            {format === 'knockout'
              ? 'Players are seeded by season SampCoins. Each round, the better best result in the game goes through.' +
                (everyone ? '' : ' Match SampCoins follow the workspace’s tournament rules.')
              : 'Everyone plays during the window; the best single result ranks.' +
                (everyone ? '' : ' Only prizes are paid.')}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={name.trim().length < 3} loading={busy} onClick={() => void save()}>
              Create tournament
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- owner rules

export function TournamentsAdmin() {
  const api = useTournamentsApi();
  const act = useAct();
  const [v, setV] = React.useState<TournamentsAdminView | null>(null);
  const [d, setD] = React.useState<TournamentSettings | null>(null);
  React.useEffect(() => {
    void api.admin().then((x) => {
      setV(x);
      setD(x.settings);
    });
  }, [api]);
  if (!v || !d) return null;
  const num = (label: string, value: number, min: number, max: number, on: (n: number) => void) => (
    <label className="flex flex-col gap-1 text-meta">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        className="rounded-lg border border-border bg-surface px-2 py-1"
        value={value}
        onChange={(e) => on(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
      />
    </label>
  );
  return (
    <Card title="Tournaments and seasons" icon={<Trophy />} testId="tournaments-admin">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span>
              <span className="block font-semibold">Tournaments</span>
              <span className="text-meta text-text-muted">
                Knockout brackets and best-score events with prizes.
              </span>
            </span>
            <Switch
              label="Tournaments"
              checked={d.enabled}
              onChange={(x) => setD({ ...d, enabled: x })}
            />
          </div>
          <label className="flex flex-col gap-1 text-meta">
            Who can set up a tournament
            <select
              className="rounded-lg border border-border bg-surface px-2 py-1"
              value={d.whoCanCreate}
              onChange={(e) =>
                setD({ ...d, whoCanCreate: e.target.value as TournamentSettings['whoCanCreate'] })
              }
            >
              <option value="admins">Only the owner and admins</option>
              <option value="everyone">Everyone</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {num(
              'Highest prize per place',
              d.maxPrize,
              0,
              DEFAULT_TOURNAMENT_SETTINGS.maxPrize,
              (n) => setD({ ...d, maxPrize: n }),
            )}
            {num('Most players', d.maxPlayers, 4, 128, (n) => setD({ ...d, maxPlayers: n }))}
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <span>
              <span className="block font-semibold">Seasons</span>
              <span className="text-meta text-text-muted">
                A season board of verified SampCoins; prizes for the top three when it ends.
              </span>
            </span>
            <Switch
              label="Seasons"
              checked={d.seasons.enabled}
              onChange={(x) => setD({ ...d, seasons: { ...d.seasons, enabled: x } })}
            />
          </div>
          <label className="flex flex-col gap-1 text-meta">
            Season length
            <select
              className="rounded-lg border border-border bg-surface px-2 py-1"
              value={d.seasons.length}
              onChange={(e) =>
                setD({
                  ...d,
                  seasons: { ...d.seasons, length: e.target.value as 'month' | 'quarter' },
                })
              }
            >
              <option value="quarter">Quarter (3 months)</option>
              <option value="month">Calendar month</option>
            </select>
          </label>
          <div className="grid grid-cols-4 gap-2">
            {d.seasons.prizes.map((p, i) =>
              num(
                `${MEDALS[i]} prize`,
                p,
                0,
                DEFAULT_TOURNAMENT_SETTINGS.seasons.prizes[i] ?? 0,
                (n) =>
                  setD({
                    ...d,
                    seasons: {
                      ...d.seasons,
                      prizes: d.seasons.prizes.map((x, j) => (j === i ? n : x)),
                    },
                  }),
              ),
            )}
            {num('Board size', d.seasons.top, 3, 50, (n) =>
              setD({ ...d, seasons: { ...d.seasons, top: n } }),
            )}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-meta text-text-muted">
          {v.version ? `Version ${v.version}` : 'Using the defaults'}
          {v.history[0]
            ? ` · last changed by ${v.history[0].by}, ${new Date(v.history[0].at).toLocaleString()}`
            : ''}
        </span>
        <Button
          size="sm"
          onClick={() =>
            void act(() => api.setAdmin(d), 'Tournament rules saved').then((r) => {
              if (!r) return;
              setV(r);
              setD(r.settings);
            })
          }
        >
          Save tournament rules
        </Button>
      </div>
    </Card>
  );
}
