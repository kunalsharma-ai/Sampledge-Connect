'use client';
import * as React from 'react';
import { LayoutGrid, List, Search, SlidersHorizontal, X } from 'lucide-react';
import type { ConnectPeoplePage } from '@sampledge/contracts';
import { Button, Input, StateView, cn } from '@sampledge/ui';
import { useConnectPages } from '@/lib/connect';
import { isConnect } from '@/lib/connect-mode';
import { useNetwork } from '@/lib/network';
import { LoadMore } from '../connect/load-more';
import { MainAction } from './connect';
import {
  MoreActions,
  PeopleBox,
  PeopleSkeleton,
  PersonItem,
  PersonTile,
  TILES,
} from './person-card';

/**
 * Everyone in the Network (docs/discovery.md → Everyone): cards or an A to Z list with a letter
 * bar, page after page as you scroll. The same in SampConnect's own app and in the panels.
 */

const ALL_FILTERS = [
  ['title', 'Designation'],
  ['company', 'Organisation or team'],
  ['interest', 'Interest or skill'],
  ['city', 'City'],
] as const;
type Filters = Partial<Record<(typeof ALL_FILTERS)[number][0], string>>;

const LETTERS = ['', ...'abcdefghijklmnopqrstuvwxyz', '#'];
const VIEW_KEY = 'sampconnect.network-view';

/** Jump to a letter: the whole alphabet on one line, which slides on a phone. */
function LetterBar({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div
      role="group"
      aria-label="Names that start with"
      data-testid="letter-bar"
      className="flex gap-0.5 overflow-x-auto pb-1"
    >
      {LETTERS.map((l) => (
        <button
          key={l || 'all'}
          type="button"
          aria-pressed={value === l}
          aria-label={l === '' ? 'All names' : l === '#' ? 'Other names' : l.toUpperCase()}
          onClick={() => onChange(value === l ? '' : l)}
          className={cn(
            'h-8 min-w-7 shrink-0 rounded-lg px-1 text-meta transition-colors lg:flex-1',
            value === l
              ? 'bg-accent text-accent-fg'
              : 'text-text-muted hover:bg-surface-raised hover:text-text',
          )}
        >
          {l === '' ? 'All' : l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

/** The letter a name is listed under, the way the server sorts it. */
const letterOf = (name: string) => {
  const c = name
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .charAt(0)
    .toUpperCase();
  return /^[A-Z]$/.test(c) ? c : '#';
};

export function Everyone({
  onMessage,
  search = true,
  topic = '',
  onSearching,
}: {
  /** Null while messages are switched off. */
  onMessage: ((id: string) => void) | null;
  /** False where the page has its own search box. */
  search?: boolean;
  /** Only people with this interest or skill (a category chip). */
  topic?: string;
  /** Told when somebody searches or filters, so the page can put the rest away. */
  onSearching?: (on: boolean) => void;
}) {
  const FILTERS = React.useMemo(
    () => ALL_FILTERS.filter(([k]) => k !== 'company' || !isConnect()),
    [],
  );
  const [typed, setTyped] = React.useState('');
  const [filters, setFilters] = React.useState<Filters>({});
  const [showFilters, setShowFilters] = React.useState(false);
  const [sort, setSort] = React.useState<'newest' | 'name'>('newest');
  const [letter, setLetter] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [view, setView] = React.useState<'names' | 'cards'>(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === 'names' ? 'names' : 'cards';
    } catch {
      return 'cards';
    }
  });
  const show = (v: 'names' | 'cards') => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* storage blocked: it is only remembered until the page closes */
    }
  };
  // One question when the typing pauses, not one per letter.
  React.useEffect(() => {
    const id = setTimeout(() => {
      const q = new URLSearchParams();
      if (typed.trim()) q.set('q', typed.trim());
      for (const [k] of FILTERS) if (filters[k]?.trim()) q.set(k, filters[k]!.trim());
      if (topic) q.set('interest', topic);
      setQuery(q.toString());
    }, 250);
    return () => clearTimeout(id);
  }, [typed, filters, topic]);
  const told = React.useRef(onSearching);
  told.current = onSearching;
  React.useEffect(() => told.current?.(!!query), [query]);
  const { items, first, error, busy, more, reload } = useConnectPages<
    ConnectPeoplePage['items'][number],
    ConnectPeoplePage
  >(
    `people?limit=48&sort=${sort}${letter ? `&letter=${encodeURIComponent(letter)}` : ''}${query ? `&${query}` : ''}`,
  );
  const used = FILTERS.filter(([k]) => filters[k]?.trim()).length;
  // Somebody accepted, removed or blocked: the page shows it without a new search.
  const net = useNetwork();
  React.useEffect(
    () =>
      net.subscribe(
        ['connections', 'requests', 'blocks', 'follows', 'config'],
        () => void reload(),
      ),
    [net, reload],
  );
  return (
    <>
      {search ? (
        <div>
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-text-subtle"
                aria-hidden
              />
              <input
                type="search"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Name, skill, interest or work"
                aria-label="Search people"
                data-testid="connect-search"
                maxLength={80}
                className="h-10 w-full rounded-full border border-border bg-surface pe-3 ps-11 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              />
            </div>
            <Button
              variant="secondary"
              aria-expanded={showFilters}
              aria-label={used ? `Filters, ${used} in use` : 'Filters'}
              onClick={() => setShowFilters(!showFilters)}
              className="h-10 shrink-0 rounded-full"
            >
              <SlidersHorizontal /> <span className="hidden sm:inline">Filters</span>
              {used ? (
                <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-fg">
                  {used}
                </span>
              ) : null}
            </Button>
          </div>
          {showFilters ? (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {FILTERS.map(([k, label]) => (
                <label key={k} className="flex flex-col gap-1 text-meta text-text-muted">
                  {label}
                  <Input
                    value={filters[k] ?? ''}
                    maxLength={60}
                    onChange={(e) => setFilters({ ...filters, [k]: e.target.value })}
                  />
                </label>
              ))}
              {used ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="justify-self-start"
                  onClick={() => setFilters({})}
                >
                  <X /> Clear filters
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <section aria-label="People">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <h2 aria-live="polite" className="text-label font-semibold text-text">
            {topic && !typed
              ? topic
              : query
                ? 'Results'
                : letter
                  ? `Names with ${letter.toUpperCase()}`
                  : 'Everyone'}
            {typeof first?.total === 'number' ? (
              <span className="ms-1.5 font-normal text-text-subtle">
                {first.total.toLocaleString()}
              </span>
            ) : null}
          </h2>
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Show as"
              className="flex rounded-full border border-border p-0.5"
            >
              {(
                [
                  ['names', 'Names', List],
                  ['cards', 'Cards', LayoutGrid],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  aria-label={label}
                  title={label}
                  onClick={() => {
                    show(id);
                    // An A to Z list starts in that order; cards start with who is new.
                    setSort(id === 'names' ? 'name' : 'newest');
                    setLetter('');
                  }}
                  className={cn(
                    'grid size-7 place-items-center rounded-full',
                    view === id ? 'bg-accent-soft text-text' : 'text-text-muted hover:text-text',
                  )}
                >
                  <Icon className="size-4" aria-hidden />
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-meta text-text-muted">
              <span className="sr-only">Sort</span>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
                className="h-8 rounded-full border border-border bg-surface px-2.5 text-meta text-text"
              >
                <option value="name">A to Z</option>
                <option value="newest">Recently joined</option>
              </select>
            </label>
          </div>
        </div>
        {view === 'names' ? <LetterBar value={letter} onChange={setLetter} /> : null}
        {error && !items ? (
          <StateView
            state="error"
            title="This could not load"
            description={error}
            action={<Button onClick={() => void reload()}>Try again</Button>}
          />
        ) : !items ? (
          <PeopleSkeleton tiles={view === 'cards'} />
        ) : items.length ? (
          <>
            {view === 'cards' ? (
              <ul className={TILES}>
                {items.map((p) => (
                  <li key={p.person.userId}>
                    <PersonTile
                      person={p.person}
                      relation={{ ...p.relationship, mutualConnections: p.mutual }}
                      card={p.card}
                      onMessage={onMessage}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <PeopleBox label="People">
                {items.map((p, i) => {
                  const head = sort === 'name' ? letterOf(p.person.displayName) : '';
                  const before = items[i - 1];
                  const starts = head && (!before || letterOf(before.person.displayName) !== head);
                  return (
                    <React.Fragment key={p.person.userId}>
                      {starts ? (
                        <li className="bg-surface-sunken px-4 py-1 text-[12px] font-semibold text-text-subtle first:rounded-t-2xl">
                          {head}
                        </li>
                      ) : null}
                      <PersonItem
                        person={p.person}
                        card={p.card}
                        relation={{ ...p.relationship, mutualConnections: p.mutual }}
                        testId="connect-person"
                      >
                        <MainAction
                          person={p.person}
                          relation={p.relationship}
                          onMessage={onMessage}
                          className="rounded-full"
                        />
                        <MoreActions person={p.person} relation={p.relationship} />
                      </PersonItem>
                    </React.Fragment>
                  );
                })}
              </PeopleBox>
            )}
            <LoadMore more={more} busy={busy} error={error} />
          </>
        ) : (
          <StateView
            state="empty"
            title={
              query ? 'Nobody found' : letter ? 'No names with this letter' : 'Nobody here yet'
            }
            description={
              query
                ? 'Check the spelling, or clear a filter.'
                : letter
                  ? 'Choose another letter, or All.'
                  : 'People appear here as they join.'
            }
          />
        )}
      </section>
    </>
  );
}
