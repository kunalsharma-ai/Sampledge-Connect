'use client';
import * as React from 'react';
import {
  CalendarDays,
  Check,
  Globe2,
  MapPin,
  Play,
  Settings2,
  Sparkles,
  Trophy,
  UsersRound,
} from 'lucide-react';
import {
  BRAIN_CATEGORIES,
  DIVISION_GAMES,
  LEAGUE_UP,
  RANKING_INFO,
  RANKING_LEAGUES,
  rankingPeriod,
  type RankedPerson,
  type RankingBoardId,
  type RankingCircle,
  type RankingHome,
  type RankingPeriod,
  type RankingPrefs,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, StateView, Switch, cn, useToast } from '@sampledge/ui';
import {
  useRanking,
  useRankingsApi,
  useRankingsNav,
  type RankingsTarget,
  type RankingsView,
} from '@/lib/rankings';
import { PointsNote } from '../rewards/policy';
import { GrowthDialog } from './growth-dialog';
import { BOARD_LOOK, Counting, Face, Row, Stage, hasPoints, nameOfRow, scoreText } from './kit';
import { PERIOD_WORD, rankLine } from './rank-card';

const PERIOD: Record<RankingPeriod, string> = {
  day: 'Today',
  week: 'This week',
  month: 'This month',
  all: 'All time',
};
const VIEWS: Record<RankingsView, string> = {
  boards: '🏆 Boards',
  league: '💎 My league',
  daily: '🎯 Today’s challenge',
  following: '👀 Following',
};

/**
 * Rankings (docs/rankings.md): the boards of every section in one place, the weekly league, the
 * challenge of the day and the people whose growth you follow.
 */
export function RankingsScreen({
  target,
  onTarget,
}: {
  target: RankingsTarget | null;
  onTarget: () => void;
}) {
  const { data: home, error, reload } = useRanking('home', (a) => a.home());
  const [view, setView] = React.useState<RankingsView>('boards');
  const [board, setBoard] = React.useState<RankingBoardId>('overall');
  const [only, setOnly] = React.useState<{ game?: string; skill?: string }>({});
  const [person, setPerson] = React.useState<RankedPerson | null>(null);
  const [settings, setSettings] = React.useState(false);
  const top = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    if (!target) return;
    setView(target.view ?? 'boards');
    if (target.board) setBoard(target.board);
    setOnly({ game: target.game, skill: target.skill });
    top.current?.scrollTo?.({ top: 0 });
    onTarget();
  }, [target, onTarget]);
  const boards = home?.boards ?? [];
  const shown = boards.includes(board) ? board : boards[0];
  const views = (Object.keys(VIEWS) as RankingsView[]).filter(
    (v) => !(v === 'league' && !home?.leagues) && !(v === 'daily' && !home?.daily),
  );
  const at = views.includes(view) ? view : 'boards';
  return (
    <main
      ref={top}
      data-testid="rankings"
      className="min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-bg pb-24 md:pb-6"
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-3 sm:p-6">
        <header
          className="relative overflow-hidden rounded-3xl p-5 text-white shadow-lg sm:p-7"
          style={{ backgroundImage: BOARD_LOOK[shown ?? 'overall'] }}
        >
          <span aria-hidden className="absolute -end-10 -top-16 size-52 rounded-full bg-white/10" />
          <span
            aria-hidden
            className="absolute -bottom-20 end-44 size-44 rounded-full bg-white/10"
          />
          <div className="relative flex flex-wrap items-center gap-4">
            <Trophy
              aria-hidden
              className="sc-trophy size-14 text-[#FDE047] sm:size-16"
              strokeWidth={1.5}
            />
            <div className="min-w-0 flex-1 basis-56">
              <h1 className="font-display text-h2 font-black">Rankings</h1>
              <p className="text-label font-normal">
                Play, learn, keep your streak, and see how everybody grows.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSettings(true)}
              disabled={!home}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white px-4 text-label font-bold text-[#3B0764] hover:bg-white/90"
            >
              <Settings2 aria-hidden className="size-4" /> How others see me
            </button>
          </div>
          {home?.playedToday.count ? (
            <div className="relative mt-4 flex items-center gap-3 rounded-2xl bg-white/15 px-3 py-2">
              <span className="flex">
                {home.playedToday.people.slice(0, 5).map((p, i) => (
                  <span
                    key={p.id}
                    className={cn('rounded-full ring-2 ring-white', i > 0 && '-ms-2')}
                  >
                    <Face p={p} size="sm" />
                  </span>
                ))}
              </span>
              <p className="text-label font-semibold" data-testid="played-today">
                {home.playedToday.count === 1
                  ? '1 connection played today'
                  : `${home.playedToday.count} connections played today`}
              </p>
            </div>
          ) : null}
          <div className="relative mt-3">
            <PointsNote onColour about="all" />
          </div>
        </header>

        {error && !home ? (
          <StateView
            state="error"
            title="Rankings didn’t load"
            description={error}
            action={<Button onClick={() => void reload()}>Try again</Button>}
          />
        ) : !home ? (
          <Waiting />
        ) : !shown ? (
          <StateView
            state="empty"
            title="Rankings are switched off"
            description="Your SampCoins, streaks and badges go on as before."
          />
        ) : (
          <>
            {views.length > 1 ? (
              <Pills
                label="Rankings"
                value={at}
                onChange={setView}
                options={views.map((v) => ({ id: v, label: VIEWS[v] }))}
                big
              />
            ) : null}
            {at === 'boards' ? (
              <Boards
                home={home}
                board={shown}
                only={only}
                onBoard={(b) => {
                  setBoard(b);
                  setOnly({});
                }}
                onOnly={setOnly}
                onOpen={setPerson}
                onSettings={() => setSettings(true)}
              />
            ) : at === 'league' ? (
              <League onOpen={setPerson} />
            ) : at === 'daily' ? (
              <Daily onOpen={setPerson} />
            ) : (
              <Following onOpen={setPerson} onBoards={() => setView('boards')} />
            )}
          </>
        )}
      </div>
      {person ? <GrowthDialog person={person} onClose={() => setPerson(null)} /> : null}
      {settings && home ? (
        <PrefsDialog home={home} onClose={() => setSettings(false)} onSaved={() => void reload()} />
      ) : null}
    </main>
  );
}

const Waiting = () => (
  <div aria-busy="true" className="flex flex-col gap-3">
    <div className="h-56 animate-pulse rounded-3xl bg-surface-raised" />
    {[0, 1, 2, 3].map((i) => (
      <div key={i} className="h-16 animate-pulse rounded-2xl bg-surface-raised" />
    ))}
  </div>
);

function Pills<T extends string>({
  label,
  options,
  value,
  onChange,
  big,
}: {
  label: string;
  options: { id: T; label: React.ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  big?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="scroll-fade-x -mx-1 flex gap-1.5 overflow-x-auto px-1 py-1"
    >
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-full border transition-colors',
            big ? 'min-h-10 px-4 text-label font-bold' : 'min-h-8 px-3 text-meta font-semibold',
            value === o.id
              ? 'border-accent bg-accent text-accent-fg'
              : 'border-border bg-surface text-text hover:bg-surface-raised',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const byTitle = <T extends { title: string }>(l: readonly T[]) =>
  [...l].sort((a, b) => a.title.localeCompare(b.title));
const GAME_LIST = byTitle(DIVISION_GAMES.games);
const BRAIN_LIST = byTitle(DIVISION_GAMES.brain);
const SKILLS = BRAIN_CATEGORIES.filter((c) => c.id !== 'battles');
const select =
  'h-10 min-w-0 max-w-full flex-1 basis-40 rounded-xl border border-border bg-surface px-3 text-label text-text sm:flex-none';

function Boards({
  home,
  board,
  only,
  onBoard,
  onOnly,
  onOpen,
  onSettings,
}: {
  home: RankingHome;
  board: RankingBoardId;
  only: { game?: string; skill?: string };
  onBoard: (b: RankingBoardId) => void;
  onOnly: (o: { game?: string; skill?: string }) => void;
  onOpen: (p: RankedPerson) => void;
  onSettings: () => void;
}) {
  const [wanted, setPeriod] = React.useState<RankingPeriod>('week');
  const [circle, setCircle] = React.useState<RankingCircle>(
    home.everyone ? 'everyone' : 'connections',
  );
  const [improvedOn, setImproved] = React.useState(false);
  const [limit, setLimit] = React.useState(25);
  const info = RANKING_INFO[board];
  const improved = improvedOn && board === 'overall';
  const period = improved ? 'week' : rankingPeriod(board, wanted);
  const q = { board, period, circle, improved, limit, ...only };
  const { data, error, reload } = useRanking(JSON.stringify(q), (a) => a.board(q));
  React.useEffect(() => setLimit(25), [board, wanted, circle, improvedOn, only]);
  const circles = [
    ...(home.everyone
      ? [
          {
            id: 'everyone' as const,
            label: (
              <>
                <Globe2 aria-hidden className="size-3.5" /> Everyone
              </>
            ),
          },
        ]
      : []),
    {
      id: 'connections' as const,
      label: (
        <>
          <UsersRound aria-hidden className="size-3.5" /> My connections
        </>
      ),
    },
    ...(home.countries
      ? [
          {
            id: 'country' as const,
            label: (
              <>
                <MapPin aria-hidden className="size-3.5" /> My country
              </>
            ),
          },
        ]
      : []),
  ];
  const rows = data?.rows ?? [];
  const rest = rows.length > 2 ? rows.slice(3) : rows;
  const away = !!data?.me && !rows.some((r) => r.me);
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Board" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {home.boards.map((b) => (
          <button
            key={b}
            type="button"
            aria-pressed={b === board}
            data-testid={`board-${b}`}
            onClick={() => onBoard(b)}
            className={cn(
              'flex min-h-12 flex-1 items-center gap-2 rounded-2xl border-2 px-3 text-start text-label font-bold transition',
              b === board
                ? 'border-transparent text-white shadow-md'
                : 'border-border bg-surface text-text hover:border-border-strong',
            )}
            style={b === board ? { backgroundImage: BOARD_LOOK[b] } : undefined}
          >
            <span aria-hidden className="text-2xl">
              {RANKING_INFO[b].emoji}
            </span>
            {RANKING_INFO[b].title}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {improved || info.periods.length < 2 ? null : (
          <Pills
            label="Period"
            value={period}
            onChange={setPeriod}
            options={info.periods.map((p) => ({ id: p, label: PERIOD[p] }))}
          />
        )}
        {circles.length > 1 ? (
          <Pills label="Who" value={circle} onChange={setCircle} options={circles} />
        ) : null}
        {board === 'overall' ? (
          <button
            type="button"
            aria-pressed={improved}
            onClick={() => setImproved((x) => !x)}
            className={cn(
              'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-meta font-semibold',
              improved
                ? 'border-accent bg-accent text-accent-fg'
                : 'border-border bg-surface text-text hover:bg-surface-raised',
            )}
          >
            <Sparkles aria-hidden className="size-3.5" /> Most improved
          </button>
        ) : null}
      </div>
      {board === 'games' || board === 'brain' ? (
        <div className="flex flex-wrap gap-2">
          {board === 'brain' ? (
            <select
              aria-label="Skill"
              className={select}
              value={only.skill ?? ''}
              onChange={(e) => onOnly({ skill: e.target.value || undefined })}
            >
              <option value="">All skills</option>
              {SKILLS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.emoji} {c.short}
                </option>
              ))}
            </select>
          ) : null}
          <select
            aria-label="Game"
            className={select}
            value={only.game ?? ''}
            onChange={(e) => onOnly({ game: e.target.value || undefined })}
          >
            <option value="">All games</option>
            {(board === 'brain' ? BRAIN_LIST : GAME_LIST).map((g) => (
              <option key={g.id} value={g.id}>
                {g.emoji} {g.title}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <p className="text-meta text-text-muted">
        {improved
          ? 'Who earned the most more than in the week before. Everybody starts from their own week.'
          : info.how}
      </p>
      {error && !data ? (
        <StateView
          state="error"
          title="This board didn’t load"
          description={error}
          action={<Button onClick={() => void reload()}>Try again</Button>}
        />
      ) : !data ? (
        <Waiting />
      ) : (
        <>
          <div
            data-testid="my-rank"
            className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-accent bg-accent-soft p-4"
          >
            <span className="font-display text-h2 font-black text-text">
              {data.me ? (
                <>
                  #<Counting n={data.me.rank} />
                </>
              ) : (
                <span aria-hidden>🚀</span>
              )}
            </span>
            <div className="min-w-0 flex-1 basis-48">
              <p className="text-label font-bold text-text">
                {data.hidden
                  ? 'You are not on the boards'
                  : data.me
                    ? `You, ${improved ? 'this week' : PERIOD_WORD[period]}: ${scoreText(board, data.me.score)}`
                    : 'You are not on this board yet'}
                {data.percent !== null ? (
                  <span className="ms-2 rounded-full bg-accent px-2 py-0.5 text-meta text-accent-fg">
                    Top {data.percent}%
                  </span>
                ) : null}
              </p>
              <p className="text-meta text-text-muted">
                {data.hidden
                  ? 'Switch yourself on any time. Your scores are kept.'
                  : rankLine(data)}
              </p>
            </div>
            {data.hidden ? <Button onClick={onSettings}>Join the boards</Button> : null}
            {data.me && hasPoints(board) ? <PointsNote about="all" /> : null}
          </div>
          {circle === 'country' && !home.prefs.country ? (
            <p className="rounded-2xl border border-dashed border-border-strong p-4 text-label font-normal text-text-muted">
              Only people who chose to be on their country’s board are here.{' '}
              <button
                type="button"
                onClick={onSettings}
                className="font-semibold text-accent underline underline-offset-2"
              >
                Show me there too
              </button>
            </p>
          ) : null}
          {!rows.length ? (
            <StateView
              state="empty"
              title={
                circle === 'country' && !data.country
                  ? 'We don’t know your country yet'
                  : 'Be the first on this board'
              }
              description={
                circle === 'country' && !data.country
                  ? 'Add it to your profile and this board opens.'
                  : 'Nobody has a score here yet. The first place is free.'
              }
            />
          ) : (
            <>
              {rows.length > 2 ? <Stage board={board} rows={rows} onOpen={onOpen} /> : null}
              <ol className="flex flex-col gap-2" aria-label={`${info.title} ranking`}>
                {rest.map((r, i) => (
                  <Row
                    key={r.id}
                    board={board}
                    r={r}
                    onOpen={onOpen}
                    delay={Math.min(i, 12) * 30}
                  />
                ))}
              </ol>
              {away && data.around.length ? (
                <>
                  <p aria-hidden className="text-center text-title text-text-subtle">
                    ⋯
                  </p>
                  <ol className="flex flex-col gap-2" aria-label="Around you">
                    {data.around.map((r) => (
                      <Row key={r.id} board={board} r={r} onOpen={onOpen} />
                    ))}
                  </ol>
                </>
              ) : null}
              {rows.length >= limit && limit < 100 ? (
                <Button
                  variant="secondary"
                  className="self-center"
                  onClick={() => setLimit((n) => Math.min(100, n + 25))}
                >
                  Show more
                </Button>
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  );
}

function League({ onOpen }: { onOpen: (p: RankedPerson) => void }) {
  const { data, error } = useRanking('league', (a) => a.league());
  if (error && !data)
    return <StateView state="error" title="Your league didn’t load" description={error} />;
  if (!data) return <Waiting />;
  const mine = RANKING_LEAGUES[data.tier]!;
  const above = RANKING_LEAGUES[data.tier + 1];
  const left = Math.max(0, Date.parse(data.endsAt) - Date.now());
  const days = Math.floor(left / 86_400_000);
  const hours = Math.floor((left % 86_400_000) / 3_600_000);
  const me = data.me;
  return (
    <div className="flex flex-col gap-3" data-testid="league">
      <section
        className="rounded-3xl p-5 text-white shadow-lg"
        style={{ backgroundImage: BOARD_LOOK.overall }}
      >
        <ol className="flex items-end justify-between gap-1" aria-label="Leagues">
          {RANKING_LEAGUES.map((l, i) => (
            <li
              key={l.id}
              aria-current={i === data.tier || undefined}
              className={cn(
                'flex min-w-0 flex-1 flex-col items-center gap-1 text-center text-meta',
                i === data.tier ? 'font-black' : 'text-white/85',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'grid place-items-center rounded-full bg-white/15',
                  i === data.tier
                    ? 'sc-trophy size-16 text-4xl ring-4 ring-[#FDE047]'
                    : 'size-10 text-xl',
                )}
              >
                {l.emoji}
              </span>
              <span className="w-full truncate">{l.title}</span>
            </li>
          ))}
        </ol>
        <h2 className="mt-4 font-display text-h3 font-black">{mine.title} league</h2>
        <p className="text-label font-normal">
          {above
            ? `The best ${LEAGUE_UP} go up to ${above.title} on Monday. Nobody goes down.`
            : 'The highest league. Keep your place among the best.'}
        </p>
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-meta font-bold">
          <CalendarDays aria-hidden className="size-3.5" />
          {days ? `${days} day${days === 1 ? '' : 's'} ` : ''}
          {hours} h left
        </p>
      </section>
      {data.last ? (
        <p className="rounded-2xl border border-border bg-surface p-3 text-label font-normal text-text">
          {data.last.up
            ? `🎉 Last week you were #${data.last.rank} and moved up. Congratulations!`
            : `Last week you were #${data.last.rank}. A new week, a new chance.`}
        </p>
      ) : null}
      {me && above ? (
        <p className="text-label font-semibold text-text" data-testid="league-line">
          {me.score && me.rank <= LEAGUE_UP
            ? `You are #${me.rank}: on the way up to ${above.title}!`
            : me.score
              ? `You are #${me.rank}. The first ${LEAGUE_UP} go up.`
              : 'Earn your first SampCoins this week to join the race.'}
        </p>
      ) : null}
      <ol className="flex flex-col gap-2" aria-label={`${mine.title} league`}>
        {data.rows.map((r, i) => (
          <React.Fragment key={r.id}>
            <Row board="overall" r={r} onOpen={onOpen} delay={Math.min(i, 12) * 30} />
            {i === LEAGUE_UP - 1 && above && data.rows.length > LEAGUE_UP ? (
              <li className="flex items-center gap-3 py-1 text-meta font-bold text-success">
                <span aria-hidden className="h-px flex-1 bg-success" />
                Up to {above.title} {above.emoji}
                <span aria-hidden className="h-px flex-1 bg-success" />
              </li>
            ) : null}
          </React.Fragment>
        ))}
      </ol>
      <PointsNote about="all" className="self-start" />
    </div>
  );
}

function Daily({ onOpen }: { onOpen: (p: RankedPerson) => void }) {
  const nav = useRankingsNav();
  const { data, error } = useRanking('daily', (a) => a.daily());
  if (error && !data)
    return <StateView state="error" title="Today’s challenge didn’t load" description={error} />;
  if (!data) return <Waiting />;
  return (
    <div className="flex flex-col gap-3" data-testid="daily-challenge">
      <section
        className="flex flex-wrap items-center gap-4 rounded-3xl p-5 text-white shadow-lg"
        style={{ backgroundImage: BOARD_LOOK.games }}
      >
        <span aria-hidden className="sc-trophy text-6xl">
          {data.emoji}
        </span>
        <div className="min-w-0 flex-1 basis-52">
          <p className="text-meta font-bold text-white/90">
            One game a day, the same for everybody
          </p>
          <h2 className="font-display text-h2 font-black">{data.title}</h2>
          <p className="text-label font-normal">
            {data.friendCount
              ? `${data.friendCount} of your connections played it today`
              : 'Be the first of your connections today'}
          </p>
        </div>
        {data.done ? (
          <span className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/20 px-5 text-label font-bold">
            <Check aria-hidden className="size-5" /> Done
            {data.me ? `, you are #${data.me.rank}` : ''}
          </span>
        ) : nav ? (
          <button
            type="button"
            onClick={() => nav.playDaily(data.game)}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 text-body font-black text-[#312E81] shadow-lg transition hover:scale-105"
          >
            <Play aria-hidden className="size-5 fill-current" /> Play now
          </button>
        ) : null}
      </section>
      {data.friends.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Connections who played today">
          {data.friends.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onOpen(p)}
                className="flex min-h-10 items-center gap-2 rounded-full border border-border bg-surface py-1 pe-3 ps-1 text-meta font-semibold text-text hover:bg-surface-raised"
              >
                <Face p={p} size="sm" /> {p.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {data.rows.length ? (
        <ol className="flex flex-col gap-2" aria-label="Today’s results">
          {data.rows.map((r) => (
            <Row key={r.id} board="games" r={r} onOpen={onOpen} />
          ))}
          {data.me && !data.rows.some((r) => r.me) ? (
            <Row board="games" r={data.me} onOpen={onOpen} />
          ) : null}
        </ol>
      ) : (
        <StateView
          state="empty"
          title="Nobody has finished it yet"
          description="The first place of today is free."
        />
      )}
      <PointsNote className="self-start" />
    </div>
  );
}

function Following({
  onOpen,
  onBoards,
}: {
  onOpen: (p: RankedPerson) => void;
  onBoards: () => void;
}) {
  const { data, error } = useRanking('following', (a) => a.following());
  if (error && !data)
    return <StateView state="error" title="This didn’t load" description={error} />;
  if (!data) return <Waiting />;
  if (!data.people.length)
    return (
      <StateView
        state="empty"
        title="Follow somebody’s growth"
        description="Tap a person on any board and choose “Follow growth”. Only you see whom you follow."
        action={<Button onClick={onBoards}>See the boards</Button>}
      />
    );
  const top = Math.max(1, data.mine, ...data.people.map((p) => p.points));
  return (
    <div className="flex flex-col gap-2" data-testid="following">
      <p className="text-label font-normal text-text-muted">
        SampCoins this week, beside yours: <b className="text-text">{data.mine.toLocaleString()}</b>
        . Only you see whom you follow.
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {data.people.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => onOpen(p)}
              className="flex w-full flex-col gap-2 rounded-2xl border border-border bg-surface p-3 text-start transition hover:-translate-y-px hover:shadow-md"
            >
              <span className="flex items-center gap-3">
                <Face p={p} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label font-bold text-text">
                    {nameOfRow(p)}
                  </span>
                  <span className="block text-meta text-text-muted">
                    Level {p.level} · 🔥 {p.streak}
                  </span>
                </span>
                <span className="text-end">
                  <span className="block text-label font-black tabular-nums text-text">
                    {p.points.toLocaleString()}
                  </span>
                  <span className="block text-meta text-text-muted">
                    {p.change > 0 ? `+${p.change.toLocaleString()} on last week` : 'this week'}
                  </span>
                </span>
              </span>
              {[[p.points, '#7C3AED'] as const, [data.mine, '#F59E0B'] as const].map(
                ([n, c], i) => (
                  <span
                    key={i}
                    aria-hidden
                    className="h-1.5 overflow-hidden rounded-full bg-surface-raised"
                  >
                    <span
                      className="block h-full rounded-full transition-[width] duration-700"
                      style={{ width: `${(n / top) * 100}%`, background: c }}
                    />
                  </span>
                ),
              )}
            </button>
          </li>
        ))}
      </ul>
      <PointsNote about="all" className="self-start" />
    </div>
  );
}

function PrefsDialog({
  home,
  onClose,
  onSaved,
}: {
  home: RankingHome;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useRankingsApi();
  const { toast } = useToast();
  const [prefs, setPrefs] = React.useState<RankingPrefs>(home.prefs);
  const set = (k: keyof RankingPrefs, on: boolean) => {
    const before = prefs;
    setPrefs({ ...prefs, [k]: on });
    api.setPrefs({ [k]: on }).then(
      (p) => {
        setPrefs(p);
        onSaved();
      },
      (e: Error) => {
        setPrefs(before);
        toast({ title: e.message, tone: 'danger' });
      },
    );
  };
  const line = (k: keyof RankingPrefs, title: string, text: string, off = false) => (
    <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-3">
      <span className="min-w-0 flex-1">
        <span className="block text-label font-bold text-text">{title}</span>
        <span className="block text-meta text-text-muted">{text}</span>
      </span>
      <Switch checked={prefs[k]} disabled={off} onChange={(on) => set(k, on)} label={title} />
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="How others see me" description="On all rankings, in every section.">
        <div className="flex flex-col gap-2" data-testid="rank-prefs">
          {home.masked ? (
            <p className="rounded-2xl bg-accent-soft p-3 text-label font-normal text-text">
              People you are not connected to see you as <b>{home.playsAs.name}</b>.
              {home.playsAs.chosen ? '' : ' You can choose your own player name in Games.'} Your
              connections see your name.
            </p>
          ) : null}
          {line(
            'show',
            'Show me on the rankings',
            'Off: nobody sees you on any board, and you lose nothing. Your scores are kept.',
          )}
          {home.masked
            ? line(
                'realName',
                'Show my real name and photo to everybody',
                'Off: only your connections see them.',
                !prefs.show,
              )
            : null}
          {home.countries
            ? line(
                'country',
                'Put me on my country’s board',
                'Others there can tell which country you are from.',
                !prefs.show,
              )
            : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
