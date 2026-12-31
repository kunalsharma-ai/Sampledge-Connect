'use client';
import * as React from 'react';
import {
  PEOPLE_SEGMENT_LABELS,
  type ConnectPeoplePage,
  type NetworkView,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useConnectPages } from '@/lib/connect';
import { useNetwork } from '@/lib/network';
import { useProfileViewer } from '../profile/profile-viewer';
import { LoadMore } from '../connect/load-more';
import { NO_QUERY, isAsked, queryString, type PeopleQuery } from './filters';
import {
  ClassicTiles,
  Deck,
  PhotoCards,
  QuickRows,
  RowCards,
  SplitList,
  StageSkeleton,
} from './look-lists';
import {
  BubbleCloud,
  BubbleSkeleton,
  Carousel,
  GallerySkeleton,
  PassportCards,
  PassportSkeleton,
} from './look-more';
import { NobodyHere } from './nobody-here';
import { metOf } from './look-homes';
import { PeopleSkeleton } from './person-card';

/**
 * Everyone in the Network (docs/discovery.md → Everyone) in the look somebody picked, page after page
 * as you scroll. The same in SampConnect's own app and in the panels.
 */

const LETTERS = ['', ...'abcdefghijklmnopqrstuvwxyz', '#'];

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

/** What to do when nobody fits: one step that usually helps. */
const hint = (q: PeopleQuery) =>
  q.picks.cities?.length
    ? 'Take the city away to look in the whole state.'
    : q.picks.regions?.length
      ? 'Take the state away to look in the whole country.'
      : q.picks.countries?.length
        ? 'Take the country away to look everywhere.'
        : q.segment
          ? 'Look under Everyone, or try another word.'
          : 'Try a shorter word, or take a filter away.';

/** The shape of the look that is coming. */
function LookSkeleton({ view }: { view: NetworkView }) {
  return view === 'gallery' ? (
    <GallerySkeleton />
  ) : view === 'deck' || view === 'carousel' ? (
    <StageSkeleton />
  ) : view === 'passport' ? (
    <PassportSkeleton />
  ) : view === 'bubbles' ? (
    <BubbleSkeleton />
  ) : (
    <PeopleSkeleton view={view === 'classic' ? 'grid' : 'list'} />
  );
}

export function Everyone({
  onMessage,
  query: asked,
  onQuery,
  view,
}: {
  /** Null while messages are switched off. */
  onMessage: ((id: string) => void) | null;
  query: PeopleQuery;
  onQuery: (q: PeopleQuery) => void;
  view: NetworkView;
}) {
  const [letter, setLetter] = React.useState('');
  // One question when the typing pauses, not one per letter.
  const wanted = queryString(asked);
  const [query, setQuery] = React.useState(wanted);
  React.useEffect(() => {
    const id = setTimeout(() => setQuery(wanted), 250);
    return () => clearTimeout(id);
  }, [wanted]);
  const byName = asked.sort === 'name';
  React.useEffect(() => {
    if (!byName) setLetter('');
  }, [byName]);
  const { items, first, error, busy, more, reload } = useConnectPages<
    ConnectPeoplePage['items'][number],
    ConnectPeoplePage
  >(`people?limit=48&${query}${letter ? `&letter=${encodeURIComponent(letter)}` : ''}`);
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
  const { editProfile } = useProfileViewer();
  const sensitive = asked.segment === 'caregiver' || asked.segment === 'patient';
  const filtered = isAsked(asked);
  const met = React.useMemo(() => (items ?? []).map(metOf), [items]);
  const foot = <LoadMore more={more} busy={busy} error={error} />;
  return (
    <section aria-label="People" data-testid="everyone">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-1">
        <h2
          aria-live="polite"
          className={cn(
            'min-w-0 truncate font-display text-h3 font-extrabold text-text',
            // A phone gives the words a line of their own.
            (asked.text.trim() || asked.segment) && 'max-sm:basis-full',
          )}
        >
          {asked.text.trim()
            ? `${asked.text.trim()} –`
            : asked.segment && !letter
              ? PEOPLE_SEGMENT_LABELS[asked.segment]
              : filtered
                ? 'Results'
                : letter
                  ? `Names with ${letter.toUpperCase()}`
                  : 'Everyone'}
          {typeof first?.total === 'number' ? (
            <span className="ms-1.5 font-normal text-text-subtle">
              {asked.text.trim()
                ? `${first.total.toLocaleString()} ${first.total === 1 ? 'person' : 'people'} found`
                : first.total.toLocaleString()}
            </span>
          ) : null}
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          <select
            aria-label="Order"
            value={asked.sort === 'best' && !asked.text.trim() ? 'newest' : asked.sort}
            onChange={(e) => onQuery({ ...asked, sort: e.target.value as PeopleQuery['sort'] })}
            className="h-9 rounded-full border border-border bg-surface px-3 text-meta text-text"
          >
            {asked.text.trim() ? <option value="best">Best match</option> : null}
            <option value="newest">Recently joined</option>
            <option value="name">A to Z</option>
          </select>
        </div>
      </div>
      {sensitive ? (
        <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl bg-accent-soft px-4 py-2.5 text-meta text-text">
          <span className="min-w-0 flex-1 basis-56">
            Only people who chose to be here are shown. You can join, and leave again at any time.
          </span>
          <Button
            size="sm"
            variant="secondary"
            className="rounded-full"
            onClick={() => editProfile('identity')}
            data-testid="join-segment"
          >
            Show me here
          </Button>
        </p>
      ) : null}
      {byName ? <LetterBar value={letter} onChange={setLetter} /> : null}
      {error && !items ? (
        <StateView
          state="error"
          title="This could not load"
          description={error}
          action={<Button onClick={() => void reload()}>Try again</Button>}
        />
      ) : !items ? (
        <LookSkeleton view={view} />
      ) : items.length ? (
        <div
          key={view}
          className="animate-[sc-fade-in_180ms_ease-out] motion-reduce:animate-none"
          data-view={view}
        >
          {view === 'split' ? (
            <SplitList items={met} onMessage={onMessage} foot={foot} />
          ) : view === 'deck' ? (
            // Its own pages: the next people are fetched before they are on top.
            <Deck key={query + letter} items={met} onMessage={onMessage} more={more} busy={busy} />
          ) : view === 'carousel' ? (
            <Carousel
              key={query + letter}
              items={met}
              onMessage={onMessage}
              more={more}
              busy={busy}
            />
          ) : (
            <>
              {view === 'passport' ? (
                <PassportCards items={met} onMessage={onMessage} />
              ) : view === 'bubbles' ? (
                <BubbleCloud items={met} onMessage={onMessage} />
              ) : view === 'gallery' ? (
                <PhotoCards items={met} onMessage={onMessage} />
              ) : view === 'classic' ? (
                <ClassicTiles items={met} onMessage={onMessage} />
              ) : view === 'quick' ? (
                <QuickRows items={met} onMessage={onMessage} letterOf={byName ? letterOf : null} />
              ) : (
                <RowCards items={met} onMessage={onMessage} />
              )}
              {foot}
            </>
          )}
        </div>
      ) : (
        <NobodyHere
          title={
            filtered ? 'Nobody found' : letter ? 'No names with this letter' : 'Nobody here yet'
          }
          description={
            filtered
              ? sensitive
                ? 'Only people who chose to be here are shown.'
                : hint(asked)
              : letter
                ? 'Choose another letter, or All.'
                : 'People appear here as they join.'
          }
          action={
            filtered ? (
              <Button
                variant="secondary"
                onClick={() => onQuery({ ...NO_QUERY, sort: asked.sort })}
              >
                Clear filters
              </Button>
            ) : undefined
          }
        />
      )}
    </section>
  );
}
