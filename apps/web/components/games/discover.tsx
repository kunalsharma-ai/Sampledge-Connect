'use client';
import * as React from 'react';
import {
  Box,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Gamepad2,
  Heart,
  History,
  Play,
  Puzzle,
  Search,
  Sparkles,
  Star,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import {
  CATEGORY_LOOKS,
  HUB_CATEGORIES,
  HUB_GAME_BY_ID,
  HUB_MODE_LABELS,
  filterHubGames,
  genresIn,
  mixGames,
  type GameGenre,
  hubGameTitle,
  type GamesHub,
  type HubCategory,
  type HubGame,
  type HubMode,
  type UnfinishedGame,
} from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { useGamesApi } from '@/lib/games-hub';
import { ContinuePlaying } from './continue-playing';
import { GameOfTheDayCard } from './missions';
import { GameArt, GameCard, lean, upright } from './game-art';
import { WORLDS_3D } from '@sampledge/game-boards/look';
import './games.css';
import { prefersReducedMotion } from '@/lib/motion-pref';

type Sort = 'recommended' | 'popular' | 'newest' | 'quick' | 'az';
const SORTS: Record<Sort, string> = {
  recommended: 'Recommended',
  popular: 'Most played',
  newest: 'Newest',
  quick: 'Quickest',
  az: 'A to Z',
};
const minutesOf = (g: HubGame) => parseInt(g.minutes, 10) || 99;
const isMulti = (g: HubGame) => g.modes.some((m) => m === 'two' || m === 'group' || m === 'teams');

/**
 * The Games dashboard (docs/games-hub.md → Dashboard): a featured hero, today's challenges,
 * search with filters and sort, category cards with their own look and rows to discover games
 * (Favourites, Recently played, Trending, Most played, Recently added, Multiplayer, Quick,
 * Brain training, Recommended).
 */
export function DiscoverTab({
  hub,
  onOpen,
  onDaily,
  onRoom,
  onResume,
  openRooms,
}: {
  hub: GamesHub;
  onOpen: (g: HubGame) => void;
  onDaily: (g: HubGame) => void;
  onRoom: (roomId: string) => void;
  onResume: (x: UnfinishedGame) => void;
  /** Open games anyone can join (rendered by the hub). */
  openRooms: React.ReactNode;
}) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [q, setQ] = React.useState('');
  const [category, setCategory] = React.useState<HubCategory | 'all'>('all');
  const [mode, setMode] = React.useState<HubMode | 'all'>('all');
  const [genre, setGenre] = React.useState<GameGenre | 'all'>('all');
  const [players, setPlayers] = React.useState<'all' | 'solo' | 'multi'>('all');
  const [sort, setSort] = React.useState<Sort>('recommended');
  const [favs, setFavs] = React.useState<Set<string>>(
    () => new Set(hub.discover?.favourites ?? []),
  );
  React.useEffect(
    () => setFavs(new Set(hub.discover?.favourites ?? [])),
    [hub.discover?.favourites],
  );
  const { session } = useAuth();
  const me = session!.user.userId;

  const visible = React.useMemo(
    () =>
      hub.games.filter((g) => !g.retired && !hub.settings.hiddenCategories.includes(g.category)),
    [hub.games, hub.settings.hiddenCategories],
  );
  const byId = (ids: string[]) =>
    ids.map((id) => visible.find((g) => g.id === id)).filter((g): g is HubGame => !!g);
  const d = hub.discover;
  const plays = new Map((d?.popular ?? []).map((p) => [p.game, p.plays]));
  const favourites = byId([...favs]);
  const recent = byId(d?.recent ?? []);
  const trending = byId((d?.trending ?? []).map((t) => t.game));
  const popular = byId((d?.popular ?? []).map((p) => p.game));
  const newest = [...visible]
    .filter((g) => g.addedAt)
    .sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''));
  // Recommended: games from the categories you play most that you haven't played lately.
  const recommended = React.useMemo(() => {
    const score = new Map<HubCategory, number>();
    for (const g of recent) score.set(g.category, (score.get(g.category) ?? 0) + 1);
    const seen = new Set(recent.map((g) => g.id));
    return visible
      .filter((g) => !seen.has(g.id))
      .sort(
        (a, b) =>
          (score.get(b.category) ?? 0) - (score.get(a.category) ?? 0) ||
          Number(!!b.featured) - Number(!!a.featured) ||
          (plays.get(b.id) ?? 0) - (plays.get(a.id) ?? 0),
      )
      .slice(0, 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, d]);

  const filtering =
    !!q ||
    category !== 'all' ||
    genre !== 'all' ||
    mode !== 'all' ||
    players !== 'all' ||
    sort !== 'recommended';
  const results = React.useMemo(() => {
    const list = filterHubGames(visible, { q, category, mode, players, genre });
    const rec = new Map(recommended.map((g, i) => [g.id, i]));
    const cmp: Record<Sort, (a: HubGame, b: HubGame) => number> = {
      recommended: (a, b) => (rec.get(a.id) ?? 99) - (rec.get(b.id) ?? 99),
      popular: (a, b) => (plays.get(b.id) ?? 0) - (plays.get(a.id) ?? 0),
      newest: (a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''),
      quick: (a, b) => minutesOf(a) - minutesOf(b),
      az: (a, b) => a.title.localeCompare(b.title),
    };
    return [...list].sort(cmp[sort]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, q, category, genre, mode, players, sort, recommended]);

  const toggleFav = (g: HubGame, on: boolean) => {
    setFavs((s) => {
      const n = new Set(s);
      if (on) n.add(g.id);
      else n.delete(g.id);
      return n;
    });
    void api.setFavourite(g.id, on).catch((e) => {
      toast({ title: (e as Error).message, tone: 'danger' });
      setFavs((s) => {
        const n = new Set(s);
        if (on) n.delete(g.id);
        else n.add(g.id);
        return n;
      });
    });
  };
  const card = (g: HubGame, extra?: { badge?: string; sub?: string; size?: 'sm' | 'lg' }) => (
    <GameCard
      key={g.id}
      game={g}
      onOpen={onOpen}
      favourite={favs.has(g.id)}
      onFavourite={toggleFav}
      size={extra?.size ?? 'lg'}
      badge={extra?.badge}
      sub={extra?.sub}
    />
  );

  const invites = hub.rooms.filter(
    (r) => r.status === 'lobby' && r.members.some((m) => m.status === 'invited' && m.userId === me),
  );
  // The newest first, and few enough to look at.
  const featured = newest
    .filter((g) => g.featured)
    .concat(visible.filter((g) => g.featured && !g.addedAt))
    .slice(0, 8);
  const newIds = new Set(newest.slice(0, 8).map((g) => g.id));

  return (
    <div className="flex flex-col gap-7" data-testid="games-discover">
      {featured.length ? <Hero games={featured} onOpen={onOpen} /> : null}
      {!filtering ? <GameOfTheDayCard onPlay={onOpen} /> : null}
      <ContinuePlaying onResume={onResume} onStarted={onResume} />
      {invites.length ? (
        <section className="flex flex-col gap-2">
          {invites.map((r) => (
            <button
              key={r.roomId}
              type="button"
              onClick={() => onRoom(r.roomId)}
              className="flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent-soft px-4 py-3 text-left transition hover:shadow-md"
            >
              <span className="text-2xl">{HUB_GAME_BY_ID[r.game]?.emoji}</span>
              <span className="flex-1 text-body">
                <b>You’re invited</b> to {hubGameTitle(r.game)} ·{' '}
                {r.members.filter((m) => m.status === 'joined').length} joined
              </span>
              <span className="text-label font-semibold text-accent">Open</span>
            </button>
          ))}
        </section>
      ) : null}

      {hub.settings.dailyChallenges && hub.daily.games.length ? (
        <section className="sc-game-row">
          <RowTitle
            icon={<CalendarCheck />}
            title="Today’s challenges"
            sub={`${hub.daily.streak ? `🔥 ${hub.daily.streak}-day streak · ` : ''}Same puzzle for everyone, new every day.`}
          />
          <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3">
            {hub.daily.games.map((x) => {
              const g = HUB_GAME_BY_ID[x.game];
              if (!g) return null;
              return (
                <button
                  key={x.game}
                  type="button"
                  disabled={x.done}
                  onClick={() => onDaily(g)}
                  onPointerMove={lean}
                  onPointerLeave={upright}
                  className="sc-game-card group relative h-36 overflow-hidden rounded-2xl text-left text-white shadow-md"
                  style={{ ['--game-glow' as string]: CATEGORY_LOOKS[g.category].accent }}
                  data-testid={`daily-${x.game}`}
                >
                  <GameArt game={g} className="absolute inset-0" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-3">
                    <div className="text-title font-bold drop-shadow">{g.title}</div>
                    <div className="text-meta opacity-90">
                      {x.done
                        ? `Done · score ${x.score}${x.rank ? ` · #${x.rank} today` : ''}`
                        : `${x.players} played today`}
                    </div>
                  </div>
                  <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-meta font-bold text-slate-900">
                    {x.done ? (
                      '✓ Done'
                    ) : (
                      <>
                        <Play className="size-3" /> Play
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={`Search ${visible.length} games`}
              data-shortcut="app.findHere"
              className="h-11 w-full rounded-full border border-border bg-surface pl-9 pr-4 text-body outline-none focus:border-accent"
              aria-label="Search games"
              data-testid="games-search"
            />
          </div>
          <Select value={players} onChange={setPlayers} label="Players">
            <option value="all">Any players</option>
            <option value="solo">Single player</option>
            <option value="multi">Multiplayer</option>
          </Select>
          <Select value={mode} onChange={setMode} label="Mode">
            <option value="all">Any mode</option>
            {Object.entries(HUB_MODE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select value={sort} onChange={setSort} label="Sort">
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>
        <div
          className="sc-scroll-fade-x flex gap-2 overflow-x-auto pb-1"
          role="tablist"
          aria-label="Categories"
        >
          <CategoryChip active={category === 'all'} onClick={() => setCategory('all')}>
            ✨ All games
          </CategoryChip>
          {HUB_CATEGORIES.filter((c) => !hub.settings.hiddenCategories.includes(c.id)).map((c) => (
            <CategoryChip
              key={c.id}
              active={category === c.id}
              onClick={() => setCategory(category === c.id ? 'all' : c.id)}
              look={CATEGORY_LOOKS[c.id]}
            >
              {c.emoji} {c.title}
            </CategoryChip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Kind of game">
          <span className="mr-1 text-meta font-semibold text-text-muted">Kind of game</span>
          {genresIn(visible).map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={genre === k.id}
              onClick={() => setGenre(genre === k.id ? 'all' : k.id)}
              className={cn(
                'h-8 rounded-full border px-3 text-meta font-semibold transition',
                genre === k.id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text hover:border-accent',
              )}
              data-testid={`kind-${k.id}`}
            >
              {k.emoji} {k.title}
            </button>
          ))}
        </div>
      </section>

      {filtering ? (
        <section>
          <RowTitle
            icon={<Gamepad2 />}
            title={`${results.length} game${results.length === 1 ? '' : 's'}`}
            sub={category !== 'all' ? CATEGORY_LOOKS[category].tagline : undefined}
          />
          {results.length ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {results.map((g) =>
                card(g, { size: 'sm', badge: newIds.has(g.id) ? 'New' : undefined }),
              )}
            </div>
          ) : (
            <StateView
              state="empty"
              title="No games match"
              description="Try another word or filter."
            />
          )}
        </section>
      ) : (
        <>
          <Row
            icon={<Star />}
            title="Your favourites"
            sub="Tap the star on any game"
            games={favourites}
            render={(g) => card(g)}
          />
          <Row icon={<History />} title="Recently played" games={recent} render={(g) => card(g)} />
          <Row
            icon={<Sparkles />}
            title="Recommended for you"
            sub="Based on what you play"
            games={recommended}
            render={(g) => card(g)}
          />
          <Row
            icon={<TrendingUp />}
            title="Trending this week"
            games={trending}
            render={(g) => {
              const t = d?.trending.find((x) => x.game === g.id);
              return card(g, { badge: t ? `▲ ${t.plays} plays` : 'Trending' });
            }}
          />
          <Row
            icon={<Flame />}
            title="Most played"
            sub="In your workspace, last 30 days"
            games={popular}
            render={(g) => {
              const i = popular.indexOf(g);
              return card(g, {
                badge: i < 3 ? `#${i + 1}` : undefined,
                sub: `${plays.get(g.id) ?? 0} plays`,
              });
            }}
          />
          <Row
            icon={<Heart />}
            title="Recently added"
            games={newest}
            render={(g) => card(g, { badge: 'New' })}
          />
          <Row
            icon={<Box />}
            title="3D worlds"
            sub="Every game plays in 3D or 2D"
            games={mixGames(
              visible.filter((g) => WORLDS_3D.includes(g.id)),
              '3d',
            )}
            render={(g) => card(g)}
          />
          <Row
            icon={<Users />}
            title="Play with others"
            games={mixGames(visible.filter(isMulti), 'others')}
            render={(g) => card(g)}
          />
          <Row
            icon={<Zap />}
            title="Quick games"
            sub="Done in 3 minutes or less"
            games={mixGames(
              visible.filter((g) => minutesOf(g) <= 3),
              'quick',
            )}
            render={(g) => card(g)}
          />
          <Row
            icon={<Puzzle />}
            title="Puzzles and brain training"
            games={visible.filter((g) => g.category === 'brain' || g.category === 'jigsaw')}
            render={(g) => card(g)}
          />
          <section className="sc-game-row">
            <RowTitle icon={<Gamepad2 />} title="Browse by category" />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {HUB_CATEGORIES.filter((c) => !hub.settings.hiddenCategories.includes(c.id)).map(
                (c) => {
                  const look = CATEGORY_LOOKS[c.id];
                  const n = visible.filter((g) => g.category === c.id).length;
                  if (!n) return null;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategory(c.id)}
                      className="sc-game-card relative overflow-hidden rounded-2xl p-4 text-left shadow-sm"
                      style={{
                        background: `linear-gradient(135deg, ${look.from}, ${look.to})`,
                        color: look.ink,
                        ['--game-glow' as string]: look.accent,
                      }}
                      data-testid={`category-${c.id}`}
                    >
                      <div className="absolute -right-2 -top-3 text-6xl opacity-30">{c.emoji}</div>
                      <div className="relative text-title font-bold">{c.title}</div>
                      <div className="relative text-meta opacity-90">{look.tagline}</div>
                      <div className="relative mt-3 inline-flex rounded-full bg-white/25 px-2.5 py-0.5 text-meta font-semibold">
                        {n} games
                      </div>
                    </button>
                  );
                },
              )}
            </div>
          </section>
        </>
      )}
      {openRooms}
    </div>
  );
}

function Select<T extends string>({
  value,
  onChange,
  label,
  children,
}: {
  value: T;
  onChange: (v: T) => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className="h-11 rounded-full border border-border bg-surface px-3 text-label"
      aria-label={label}
    >
      {children}
    </select>
  );
}

function CategoryChip({
  active,
  onClick,
  look,
  children,
}: {
  active: boolean;
  onClick: () => void;
  look?: (typeof CATEGORY_LOOKS)[HubCategory];
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'shrink-0 rounded-full border px-4 py-1.5 text-label font-semibold transition',
        active && look && 'border-transparent text-white shadow-md',
        active && !look && 'border-accent bg-accent text-accent-fg shadow-md',
        !active && 'border-border bg-surface hover:border-accent',
      )}
      style={
        active && look
          ? { background: `linear-gradient(135deg, ${look.from}, ${look.to})` }
          : undefined
      }
    >
      {children}
    </button>
  );
}

export function RowTitle({
  icon,
  title,
  sub,
}: {
  icon: React.ReactNode;
  title: string;
  sub?: string;
}) {
  return (
    <div className="mb-3 flex items-baseline gap-2">
      <span className="self-center text-accent [&_svg]:size-5">{icon}</span>
      <h2 className="text-title font-bold">{title}</h2>
      {sub ? <span className="text-meta text-text-muted">{sub}</span> : null}
    </div>
  );
}

/** A horizontal row of cards with scroll buttons; hidden when empty. */
function Row({
  icon,
  title,
  sub,
  games,
  render,
}: {
  icon: React.ReactNode;
  title: string;
  sub?: string;
  games: HubGame[];
  render: (g: HubGame) => React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  if (!games.length) return null;
  const scroll = (dir: number) =>
    ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="sc-game-row" aria-label={title}>
      <div className="flex items-center">
        <div className="flex-1">
          <RowTitle icon={icon} title={title} sub={sub} />
        </div>
        {games.length > 3 ? (
          <div className="mb-3 hidden gap-1 sm:flex">
            <Button
              size="icon-sm"
              variant="secondary"
              aria-label={`Scroll ${title} left`}
              onClick={() => scroll(-1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              size="icon-sm"
              variant="secondary"
              aria-label={`Scroll ${title} right`}
              onClick={() => scroll(1)}
            >
              <ChevronRight />
            </Button>
          </div>
        ) : null}
      </div>
      <div
        ref={ref}
        className="sc-scroll-fade-x flex snap-x -mx-2 -mt-3 gap-3 overflow-x-auto px-2 pb-4 pt-3 scroll-px-2 [&>*]:snap-start"
      >
        {games.map(render)}
      </div>
    </section>
  );
}

/** Featured games, one big slide at a time (moves on every 7 s unless you hover). */
function Hero({ games, onOpen }: { games: HubGame[]; onOpen: (g: HubGame) => void }) {
  const [i, setI] = React.useState(0);
  const [hold, setHold] = React.useState(false);
  React.useEffect(() => {
    if (hold || games.length < 2) return;
    if (prefersReducedMotion()) return;
    const id = setInterval(() => setI((x) => (x + 1) % games.length), 7000);
    return () => clearInterval(id);
  }, [hold, games.length]);
  const g = games[i % games.length]!;
  const look = CATEGORY_LOOKS[g.category];
  return (
    <section
      className="relative h-56 overflow-hidden rounded-3xl shadow-lg sm:h-64"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      aria-roledescription="carousel"
      aria-label="Featured games"
      data-testid="games-hero"
    >
      <div
        key={g.id}
        className="sc-game-hero-slide absolute inset-0"
        style={{ background: `linear-gradient(120deg, ${look.from}, ${look.to})` }}
      >
        <div className="absolute inset-y-0 right-0 w-full sm:w-[58%] [mask-image:linear-gradient(to_right,transparent,black_30%)]">
          <GameArt game={g} />
        </div>
        <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/20 to-transparent" />
        <div className="absolute inset-y-0 left-0 flex max-w-md flex-col justify-center gap-2 p-6 text-white sm:p-8">
          <span
            className="w-fit rounded-full px-2.5 py-0.5 text-meta font-bold"
            style={{ background: look.accent, color: '#0F172A' }}
          >
            {g.addedAt ? 'New · Featured' : 'Featured'}
          </span>
          <div className="text-2xl font-extrabold drop-shadow sm:text-3xl">
            {g.emoji} {g.title}
          </div>
          <div className="line-clamp-2 text-body opacity-90">{g.blurb}</div>
          <div className="mt-1 flex items-center gap-3">
            <Button onClick={() => onOpen(g)} data-testid="hero-play">
              <Play /> Play
            </Button>
            <span className="inline-flex items-center gap-1 text-meta opacity-90">
              <Clock className="size-3.5" /> {g.minutes}
            </span>
          </div>
        </div>
      </div>
      {games.length > 1 ? (
        <div className="absolute bottom-2 right-3 flex">
          {games.map((x, k) => (
            <button
              key={x.id}
              type="button"
              aria-label={`Show ${x.title}`}
              aria-current={k === i}
              onClick={() => setI(k)}
              className="grid h-6 min-w-6 place-items-center"
            >
              <span
                className={cn(
                  'h-2 rounded-full transition-all',
                  k === i ? 'w-6 bg-white' : 'w-2 bg-white/60',
                )}
              />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
