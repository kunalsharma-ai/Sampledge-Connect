'use client';
import * as React from 'react';
import { ChevronLeft, ChevronRight, RotateCcw, Search, X } from 'lucide-react';
import {
  CENTER_PLAYERS,
  CENTER_SHOW,
  CENTER_SORTS,
  CENTER_TIMES,
  NO_CENTER_FILTER,
  centerCategories,
  categoriesOf,
  filterCenter,
  genresIn,
  isFiltering,
  newestGames,
  recommendedGames,
  type CenterFacts,
  type CenterFilter,
  type Division,
  type GamesDiscover,
  type HubGame,
} from '@sampledge/contracts';
import { Button, StateView, cn, useToast } from '@sampledge/ui';
import { useGamesApi } from '@/lib/games-hub';
import { CenterCard } from './game-card';
import './gaming-center.css';

const PAGE = 24;
/** What was searched for stays while a game is open. */
const kept: Partial<Record<Division, CenterFilter>> = {};

/**
 * Search, filters and shelves of one division (docs/gaming-center.md → Play). The search comes
 * first; `children` (your unfinished games, today's challenges) stay between it and the shelves.
 */
export function Browse({
  division,
  games,
  discover,
  best,
  onOpen,
  onPlay,
  children,
}: {
  division: Division;
  games: HubGame[];
  discover: GamesDiscover | null | undefined;
  /** Your best result by game. */
  best?: (id: string) => string | undefined;
  onOpen: (g: HubGame) => void;
  onPlay: (g: HubGame) => void;
  children?: React.ReactNode;
}) {
  const [f, setFilter] = React.useState<CenterFilter>(kept[division] ?? NO_CENTER_FILTER);
  const setF: typeof setFilter = (next) =>
    setFilter((x) => (kept[division] = typeof next === 'function' ? next(x) : next));
  const [shown, setShown] = React.useState(PAGE);
  const set = (p: Partial<CenterFilter>) => {
    setF((x) => ({ ...x, ...p }));
    setShown(PAGE);
  };
  const [favs, toggle] = useFavourites(discover?.favourites);
  const facts: CenterFacts = React.useMemo(
    () => ({
      plays: new Map((discover?.popular ?? []).map((p) => [p.game, p.plays])),
      recent: discover?.recent ?? [],
      favourites: favs,
    }),
    [discover, favs],
  );
  const q = React.useDeferredValue(f.q);
  const results = React.useMemo(
    () => filterCenter(games, { ...f, q }, facts),
    [games, f, q, facts],
  );
  const filtering = isFiltering(f);
  const newest = React.useMemo(() => newestGames(games), [games]);
  const newIds = React.useMemo(() => new Set(newest.map((g) => g.id)), [newest]);
  const by = (ids: readonly string[]) => ids.flatMap((id) => games.find((g) => g.id === id) ?? []);
  const popular = by((discover?.popular ?? []).map((p) => p.game)).slice(0, 12);
  const shelves = centerCategories(division).filter((c) =>
    games.some((g) => categoriesOf(g).includes(c.id)),
  );
  const card = (g: HubGame, wide = false, ribbon?: string) => (
    <CenterCard
      key={g.id}
      game={g}
      wide={wide}
      onOpen={onOpen}
      onPlay={onPlay}
      favourite={favs.has(g.id)}
      onFavourite={toggle}
      ribbon={ribbon ?? (newIds.has(g.id) ? 'New' : undefined)}
      best={best?.(g.id)}
    />
  );
  return (
    <div className="flex flex-col gap-6" data-testid="center-browse">
      <section
        className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-3 sm:p-4"
        aria-label="Search and filters"
      >
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-4 top-1/2 size-[18px] -translate-y-1/2 text-text-subtle"
            aria-hidden
          />
          <input
            value={f.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder={`Search ${games.length} games`}
            data-shortcut="app.findHere"
            type="search"
            className="h-12 w-full rounded-xl border border-border bg-bg pe-11 ps-11 text-body text-text outline-none focus:border-accent [&::-webkit-search-cancel-button]:hidden"
            aria-label="Search games"
            data-testid="games-search"
          />
          {f.q ? (
            <button
              type="button"
              onClick={() => set({ q: '' })}
              aria-label="Clear the search"
              className="absolute end-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-text-muted hover:bg-surface-raised"
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        <Chips label="Category" testId="center-categories">
          <Pill on={f.category === 'all'} onClick={() => set({ category: 'all' })}>
            All games
          </Pill>
          {shelves.map((c) => (
            <Pill
              key={c.id}
              on={f.category === c.id}
              onClick={() => set({ category: f.category === c.id ? 'all' : c.id })}
              testId={`category-${c.id}`}
            >
              <span aria-hidden>{c.emoji}</span> {c.title}
            </Pill>
          ))}
        </Chips>
        <div className="flex flex-wrap items-center gap-2">
          <Chips label="Show">
            {CENTER_SHOW.map((x) => (
              <Pill
                key={x.id}
                small
                on={f.show === x.id}
                onClick={() => set({ show: x.id })}
                testId={`show-${x.id}`}
              >
                {x.title}
              </Pill>
            ))}
          </Chips>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-1 sm:flex-wrap sm:justify-end">
            <Pick
              label="Players"
              value={f.players}
              onChange={(players) => set({ players })}
              list={CENTER_PLAYERS}
            />
            <Pick
              label="Length"
              value={f.time}
              onChange={(time) => set({ time })}
              list={CENTER_TIMES}
            />
            <Pick
              label="Difficulty"
              value={f.levels}
              onChange={(levels) => set({ levels })}
              list={LEVELS}
            />
            {division === 'games' ? (
              <Pick
                label="Kind"
                value={f.kind}
                onChange={(kind) => set({ kind })}
                list={[
                  { id: 'all' as const, title: 'Any kind' },
                  ...genresIn(games).map((k) => ({ id: k.id, title: k.title })),
                ]}
              />
            ) : null}
            <Pick
              label="Order"
              value={f.sort}
              onChange={(sort) => set({ sort })}
              list={CENTER_SORTS}
            />
          </div>
        </div>
        {filtering ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <p className="text-label text-text" role="status" data-testid="games-count">
              {results.length} {results.length === 1 ? 'game' : 'games'} found
            </p>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => set(NO_CENTER_FILTER)}
              data-testid="games-reset"
            >
              <RotateCcw /> Reset filters
            </Button>
          </div>
        ) : null}
      </section>

      {filtering ? null : (
        <>
          {children}
          <Shelf title="Favourites" games={by([...favs])} render={(g) => card(g, true)} />
          <Shelf title="Recently played" games={by(facts.recent)} render={(g) => card(g, true)} />
          <Shelf
            title="Recommended for you"
            sub="From the kinds of game you play"
            games={recommendedGames(games, facts).slice(0, 12)}
            render={(g) => card(g, true)}
          />
          <Shelf
            title="Most played"
            sub="In the last 30 days"
            games={popular}
            render={(g, i) => card(g, true, i < 3 ? `#${i + 1}` : undefined)}
          />
        </>
      )}

      <section aria-label={filtering ? 'Results' : 'All games'} className="flex flex-col gap-3">
        {filtering ? null : <ShelfTitle title="All games" sub={`${games.length} to play`} />}
        {results.length ? (
          <>
            <div
              className="grid grid-cols-1 gap-4 min-[430px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              data-testid="games-grid"
            >
              {results.slice(0, shown).map((g) => card(g))}
            </div>
            {results.length > shown ? (
              <Button
                variant="secondary"
                className="self-center"
                onClick={() => setShown((n) => n + PAGE)}
                data-testid="games-more"
              >
                Show {Math.min(PAGE, results.length - shown)} more
              </Button>
            ) : null}
          </>
        ) : (
          <StateView
            state="empty"
            title="No game matches"
            description={
              f.show === 'favourites' && !favs.size
                ? 'Tap the star on a game and it is kept here.'
                : f.show === 'popular' && !facts.plays.size
                  ? 'Nothing was played in the last 30 days yet. Be the first.'
                  : 'Try another word, or take a filter away.'
            }
            action={
              <Button size="sm" onClick={() => set(NO_CENTER_FILTER)}>
                <RotateCcw /> Reset filters
              </Button>
            }
          />
        )}
      </section>
    </div>
  );
}

const LEVELS = [
  { id: 'all', title: 'Any difficulty' },
  { id: 'levels', title: 'Easy to Impossible (6 levels)' },
  { id: 'one', title: 'One level for all' },
] as const;

/** Stars, kept on the server; the click counts at once. */
function useFavourites(saved: readonly string[] | undefined) {
  const api = useGamesApi();
  const { toast } = useToast();
  const [favs, setFavs] = React.useState<ReadonlySet<string>>(() => new Set(saved ?? []));
  React.useEffect(() => setFavs(new Set(saved ?? [])), [saved]);
  const toggle = React.useCallback(
    (g: HubGame, on: boolean) => {
      const put = (yes: boolean) =>
        setFavs((s) => {
          const n = new Set(s);
          if (yes) n.add(g.id);
          else n.delete(g.id);
          return n;
        });
      put(on);
      void api.setFavourite(g.id, on).catch((e) => {
        toast({ title: (e as Error).message, tone: 'danger' });
        put(!on);
      });
    },
    [api, toast],
  );
  return [favs, toggle] as const;
}

function Chips({
  label,
  children,
  testId,
}: {
  label: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <div
      className="sc-scroll-fade-x scrollbar-none -mx-1 flex gap-2 overflow-x-auto px-1 py-0.5"
      role="group"
      aria-label={label}
      data-testid={testId}
    >
      {children}
    </div>
  );
}
function Pill({
  on,
  onClick,
  children,
  testId,
  small,
}: {
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
  testId?: string;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      data-testid={testId}
      className={cn(
        'shrink-0 rounded-full border transition',
        small ? 'min-h-8 px-3 text-meta' : 'min-h-9 px-3.5 text-label',
        on
          ? 'border-accent bg-accent text-accent-fg'
          : 'border-border bg-bg text-text hover:border-accent',
      )}
    >
      {children}
    </button>
  );
}
function Pick<T extends string>({
  label,
  value,
  onChange,
  list,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  list: readonly { id: T; title: string }[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      aria-label={label}
      data-testid={`filter-${label.toLowerCase()}`}
      className={cn(
        'h-10 min-w-0 rounded-xl border bg-bg px-2.5 text-label text-text sm:max-w-44',
        list[0]!.id === value ? 'border-border' : 'border-accent',
      )}
    >
      {list.map((x) => (
        <option key={x.id} value={x.id}>
          {x.title}
        </option>
      ))}
    </select>
  );
}

export function ShelfTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2.5">
      <h2 className="font-display text-title font-medium text-text">{title}</h2>
      {sub ? <span className="text-meta text-text-muted">{sub}</span> : null}
    </div>
  );
}

function Shelf({
  title,
  sub,
  games,
  render,
}: {
  title: string;
  sub?: string;
  games: HubGame[];
  render: (g: HubGame, i: number) => React.ReactNode;
}) {
  const row = React.useRef<HTMLDivElement>(null);
  if (!games.length) return null;
  const move = (d: number) =>
    row.current?.scrollBy({ left: d * row.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="flex flex-col gap-1" aria-label={title}>
      <div className="flex items-center justify-between gap-3">
        <ShelfTitle title={title} sub={sub} />
        {games.length > 4 ? (
          <div className="hidden gap-1 sm:flex">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`${title}: back`}
              onClick={() => move(-1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={`${title}: more`}
              onClick={() => move(1)}
            >
              <ChevronRight />
            </Button>
          </div>
        ) : null}
      </div>
      <div
        ref={row}
        className="sc-scroll-fade-x -mx-2 flex snap-x gap-4 overflow-x-auto px-2 pb-4 pt-2 scroll-px-2"
      >
        {games.map(render)}
      </div>
    </section>
  );
}
