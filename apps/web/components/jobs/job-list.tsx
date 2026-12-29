'use client';
import * as React from 'react';
import { Bookmark, Clock3, House, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import {
  JOB_EXPERIENCE,
  JOB_TYPES,
  WORK_MODES,
  countryByCode,
  joinValues,
  type JobCard as JobCardData,
  type JobPage,
  type PeopleOption,
  type SavedSearch,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Skeleton, StateView, cn } from '@sampledge/ui';
import {
  NO_JOB_SEARCH,
  jobAsked,
  jobFilterCount,
  jobQueryString,
  jobFromQueryString,
  useJobsApi,
  useJobsChanged,
  useJobsData,
  type JobSearch,
} from '@/lib/jobs';
import { useNet } from '@/lib/network';
import { LoadMore } from '../connect/load-more';
import { useAct } from '../network/connect';
import { PickRow } from '../network/filter-pick';
import { SHEET } from '../network/filters';
import { JobCard } from './job-card';

const chip =
  'flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta transition-[color,background-color,border-color,transform] active:scale-95';
const on = 'border-accent bg-accent text-accent-fg';
const off = 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text';
const flip = <T,>(list: T[], v: T) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
const optionsOf = (o: Record<string, string>): PeopleOption[] =>
  Object.entries(o).map(([value, label]) => ({ value, label, count: 0 }));
const words = (v: string) => v.replace(/(^|[\s/-])\p{L}/gu, (c) => c.toUpperCase());

/** One tap each; everything else waits behind the filters button. */
export function JobChips({
  value: q,
  onChange,
}: {
  value: JobSearch;
  onChange: (q: JobSearch) => void;
}) {
  const list = [
    {
      id: 'remote',
      label: 'Remote',
      icon: House,
      on: q.modes.includes('remote'),
      next: { ...q, modes: flip(q.modes, 'remote' as const) },
    },
    {
      id: 'full-time',
      label: 'Full-time',
      on: q.types.includes('full_time'),
      next: { ...q, types: flip(q.types, 'full_time' as const) },
    },
    {
      id: 'part-time',
      label: 'Part-time',
      on: q.types.includes('part_time'),
      next: { ...q, types: flip(q.types, 'part_time' as const) },
    },
    {
      id: 'internship',
      label: 'Internship',
      on: q.types.includes('internship'),
      next: { ...q, types: flip(q.types, 'internship' as const) },
    },
    {
      id: 'recent',
      label: 'Recently posted',
      icon: Clock3,
      on: q.days === 7,
      next: { ...q, days: q.days === 7 ? null : 7 },
    },
  ];
  return (
    <div
      role="group"
      aria-label="Quick filters"
      className="scroll-fade-x -mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {list.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={c.on}
          onClick={() => onChange(c.next)}
          data-testid={`job-chip-${c.id}`}
          className={cn(chip, c.on ? on : off)}
        >
          {c.icon ? <c.icon className="size-3.5" aria-hidden /> : null} {c.label}
        </button>
      ))}
    </div>
  );
}

export function JobFilterButton({
  value,
  onChange,
}: {
  value: JobSearch;
  onChange: (q: JobSearch) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const n = jobFilterCount(value);
  return (
    <>
      <Button
        variant="secondary"
        aria-haspopup="dialog"
        aria-label={n ? `Job filters, ${n} in use` : 'Job filters'}
        onClick={() => setOpen(true)}
        data-testid="job-filters"
        className="h-11 shrink-0 rounded-full px-3.5"
      >
        <SlidersHorizontal /> <span className="hidden sm:inline">Filters</span>
        {n ? (
          <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold text-accent-fg">
            {n}
          </span>
        ) : null}
      </Button>
      {open ? (
        <JobFilters value={value} onChange={onChange} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

function PlacePick({
  id,
  label,
  query,
  onChange,
}: {
  id: 'countries' | 'states' | 'cities';
  label: string;
  query: JobSearch;
  onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const needs = id !== 'countries' && !query.countries.length;
  const p = new URLSearchParams({ field: id });
  if (id !== 'countries') p.set('countries', joinValues(query.countries));
  if (id === 'cities' && query.states.length) p.set('states', joinValues(query.states));
  const { data } = useJobsData<PeopleOption[]>(open && !needs ? `/options?${p}` : null);
  return (
    <PickRow
      id={id}
      label={label}
      chosen={query[id]}
      known={data}
      needs={needs}
      open={open}
      onOpen={setOpen}
      onChange={onChange}
      nameOf={(v) => (id === 'countries' ? (countryByCode(v)?.name ?? v) : words(v))}
      flags={id === 'countries'}
    />
  );
}
function FixedPick({
  id,
  label,
  from,
  chosen,
  onChange,
}: {
  id: string;
  label: string;
  from: Record<string, string>;
  chosen: string[];
  onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <PickRow
      id={id}
      label={label}
      chosen={chosen}
      known={optionsOf(from)}
      open={open}
      onOpen={setOpen}
      onChange={onChange}
      nameOf={(v) => from[v] ?? v}
    />
  );
}

function JobFilters({
  value,
  onChange,
  onClose,
}: {
  value: JobSearch;
  onChange: (q: JobSearch) => void;
  onClose: () => void;
}) {
  const [d, setD] = React.useState(value);
  const act = useAct();
  const saved = useNet<SavedSearch[]>('/v1/network/saved-searches', ['savedSearches']);
  const mine = (saved.data ?? []).filter((x) => x.kind === 'jobs');
  const box = 'size-[18px] accent-[rgb(var(--color-accent))]';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title="Job filters"
        className={SHEET}
        bodyClassName="flex min-h-0 flex-1 flex-col"
        data-testid="job-filters-panel"
      >
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            onChange(d);
            onClose();
          }}
        >
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 pb-4">
            {mine.length ? (
              <section aria-label="Saved job searches">
                <h3 className="mb-1 text-meta font-semibold text-text-muted">Saved searches</h3>
                <ul className="flex flex-col gap-1">
                  {mine.map((x) => (
                    <li key={x.id} className="flex items-center gap-1 rounded-xl bg-surface-sunken">
                      <button
                        type="button"
                        onClick={() => {
                          onChange(jobFromQueryString(x.query));
                          onClose();
                        }}
                        className="min-h-10 min-w-0 flex-1 truncate rounded-xl px-3 text-start text-meta text-text"
                      >
                        {x.name}
                      </button>
                      <Button
                        type="button"
                        size="icon-sm"
                        variant="ghost"
                        className="rounded-full"
                        aria-label={`Delete ${x.name}`}
                        onClick={() =>
                          void act('DELETE', `saved-searches/${x.id}`, 'Delete a saved search', [
                            'savedSearches',
                          ])
                        }
                      >
                        <Trash2 />
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <div>
              <PlacePick
                id="countries"
                label="Country"
                query={d}
                onChange={(countries) => setD({ ...d, countries, states: [], cities: [] })}
              />
              <PlacePick
                id="states"
                label="State"
                query={d}
                onChange={(states) => setD({ ...d, states, cities: [] })}
              />
              <PlacePick
                id="cities"
                label="City"
                query={d}
                onChange={(cities) => setD({ ...d, cities })}
              />
              <FixedPick
                id="types"
                label="Job type"
                from={JOB_TYPES}
                chosen={d.types}
                onChange={(v) => setD({ ...d, types: v as JobSearch['types'] })}
              />
              <FixedPick
                id="modes"
                label="Work mode"
                from={WORK_MODES}
                chosen={d.modes}
                onChange={(v) => setD({ ...d, modes: v as JobSearch['modes'] })}
              />
              <FixedPick
                id="job-experience"
                label="Experience"
                from={JOB_EXPERIENCE}
                chosen={d.experience}
                onChange={(v) => setD({ ...d, experience: v as JobSearch['experience'] })}
              />
            </div>
            <label className="flex items-center justify-between gap-3 px-1 text-label font-medium text-text">
              Posted
              <select
                value={d.days ?? ''}
                onChange={(e) => setD({ ...d, days: Number(e.target.value) || null })}
                className="h-9 rounded-full border border-border bg-surface px-3 text-meta font-normal text-text"
              >
                <option value="">Any time</option>
                <option value="1">Last 24 hours</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
              </select>
            </label>
            <label className="flex items-center gap-2.5 px-1 text-label font-normal text-text">
              <input
                type="checkbox"
                className={box}
                checked={d.paid}
                onChange={(e) => setD({ ...d, paid: e.target.checked })}
              />
              Only jobs that say the pay
            </label>
          </div>
          <div className="flex gap-2 border-t border-border pt-4">
            <Button
              type="button"
              variant="ghost"
              className="rounded-full"
              onClick={() => setD({ ...NO_JOB_SEARCH, text: d.text, sort: d.sort })}
            >
              Clear
            </Button>
            <Button type="submit" className="flex-1 rounded-full" data-testid="job-filters-show">
              Show jobs
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function JobSearchBox({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search
        className="pointer-events-none absolute start-4 top-1/2 size-[18px] -translate-y-1/2 text-text-subtle"
        aria-hidden
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Job, skill, company or city"
        aria-label="Search jobs"
        data-testid="job-search"
        data-shortcut="app.findHere"
        maxLength={80}
        className="h-11 w-full rounded-full border border-border bg-surface pe-3 ps-11 text-label font-normal text-text shadow-sm transition-shadow placeholder:text-text-subtle focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/15"
      />
    </div>
  );
}

/** Pages of jobs; an answer for an older search never replaces a newer one. */
function useJobPages(query: string) {
  const { call } = useJobsApi();
  const [items, setItems] = React.useState<JobCardData[] | null>(null);
  const [total, setTotal] = React.useState<number | null>(null);
  const [next, setNext] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const run = React.useRef(0);
  const load = React.useCallback(
    async (cursor: string | null) => {
      const id = cursor ? run.current : ++run.current;
      setBusy(true);
      try {
        const p = await call<JobPage>('GET', `?${query}${cursor ? `&cursor=${cursor}` : ''}`);
        if (id !== run.current) return;
        if (!cursor) setTotal(p.total);
        setItems((old) => (cursor && old ? [...old, ...p.items] : p.items));
        setNext(p.next);
        setError(null);
      } catch (e) {
        if (id === run.current) setError((e as Error).message);
      } finally {
        if (id === run.current) setBusy(false);
      }
    },
    [call, query],
  );
  React.useEffect(() => {
    setItems(null);
    void load(null);
  }, [load]);
  useJobsChanged(() => void load(null));
  return {
    items,
    total,
    error,
    busy,
    more: next ? () => void load(next) : null,
    reload: () => void load(null),
  };
}

/** The jobs themselves, with how many there are, the order and what is filtered. */
export function JobResults({
  query: asked,
  onQuery,
  onOpen,
  onPost,
}: {
  query: JobSearch;
  onQuery: (q: JobSearch) => void;
  onOpen: (jobId: string) => void;
  /** null: posting is switched off. */
  onPost: (() => void) | null;
}) {
  const act = useAct();
  // One question when the typing pauses, not one per letter.
  const wanted = jobQueryString(asked);
  const [query, setQuery] = React.useState(wanted);
  React.useEffect(() => {
    const id = setTimeout(() => setQuery(wanted), 250);
    return () => clearTimeout(id);
  }, [wanted]);
  const { items, total, error, busy, more, reload } = useJobPages(`limit=24&${query}`);
  const text = asked.text.trim();
  const drop = (k: 'countries' | 'states' | 'cities', v: string) =>
    onQuery({
      ...asked,
      [k]: asked[k].filter((x) => x !== v),
      ...(k === 'countries' ? { states: [], cities: [] } : {}),
    });
  const inUse: { key: string; label: string; remove: () => void }[] = [
    ...(asked.by
      ? [
          {
            key: 'by',
            label: `Jobs of ${asked.by.name}`,
            remove: () => onQuery({ ...asked, by: null }),
          },
        ]
      : []),
    ...asked.countries.map((v) => ({
      key: v,
      label: countryByCode(v)?.name ?? v,
      remove: () => drop('countries', v),
    })),
    ...asked.states.map((v) => ({
      key: `s${v}`,
      label: words(v),
      remove: () => drop('states', v),
    })),
    ...asked.cities.map((v) => ({
      key: `c${v}`,
      label: words(v),
      remove: () => drop('cities', v),
    })),
    ...asked.types.map((v) => ({
      key: v,
      label: JOB_TYPES[v],
      remove: () => onQuery({ ...asked, types: flip(asked.types, v) }),
    })),
    ...asked.modes.map((v) => ({
      key: v,
      label: WORK_MODES[v],
      remove: () => onQuery({ ...asked, modes: flip(asked.modes, v) }),
    })),
    ...asked.experience.map((v) => ({
      key: `e${v}`,
      label: JOB_EXPERIENCE[v],
      remove: () => onQuery({ ...asked, experience: flip(asked.experience, v) }),
    })),
    ...(asked.paid
      ? [{ key: 'paid', label: 'Says the pay', remove: () => onQuery({ ...asked, paid: false }) }]
      : []),
  ];
  const save = () => {
    const name =
      [text, ...inUse.map((x) => x.label), asked.days ? 'Recently posted' : '']
        .filter(Boolean)
        .join(', ')
        .slice(0, 60) || 'My jobs search';
    void act(
      'POST',
      'saved-searches',
      'Save this search',
      ['savedSearches'],
      {
        name: name.length < 2 ? `Search ${name}` : name,
        kind: 'jobs',
        query: jobQueryString({ ...asked, by: null }),
      },
      'Saved. You find it under Filters.',
    );
  };
  return (
    <section aria-label="Jobs" data-testid="job-results" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2
          aria-live="polite"
          className={cn(
            'min-w-0 truncate text-label font-semibold text-text',
            text && 'max-sm:basis-full',
          )}
        >
          {text ? `${text} –` : jobAsked(asked) ? 'Results' : 'Latest jobs'}
          {total !== null ? (
            <span className="ms-1.5 font-normal text-text-subtle">
              {text
                ? `${total.toLocaleString()} ${total === 1 ? 'job' : 'jobs'} found`
                : total.toLocaleString()}
            </span>
          ) : null}
        </h2>
        <select
          aria-label="Order of jobs"
          value={asked.sort === 'best' && !text ? 'newest' : asked.sort}
          onChange={(e) => onQuery({ ...asked, sort: e.target.value as JobSearch['sort'] })}
          className="h-9 rounded-full border border-border bg-surface px-3 text-meta text-text"
        >
          {text ? <option value="best">Best match</option> : null}
          <option value="newest">Newest</option>
          <option value="deadline">Closing soon</option>
        </select>
      </div>
      {jobAsked(asked) ? (
        <div
          role="group"
          aria-label="Job filters in use"
          className="flex flex-wrap items-center gap-1.5"
        >
          {inUse.map((x) => (
            <button
              key={x.key}
              type="button"
              onClick={x.remove}
              aria-label={`Remove filter ${x.label}`}
              className="flex h-7 max-w-full items-center gap-1 rounded-full bg-accent-soft pe-2 ps-3 text-meta text-text"
            >
              <span className="truncate">{x.label}</span>
              <X className="size-3.5 shrink-0" aria-hidden />
            </button>
          ))}
          <Button
            size="sm"
            variant="ghost"
            className="rounded-full"
            onClick={save}
            data-testid="save-job-search"
          >
            <Bookmark /> Save search
          </Button>
          {inUse.length || asked.days ? (
            <Button
              size="sm"
              variant="ghost"
              className="rounded-full"
              onClick={() => onQuery({ ...NO_JOB_SEARCH, text: asked.text, sort: asked.sort })}
            >
              Clear all
            </Button>
          ) : null}
        </div>
      ) : null}
      {error && !items ? (
        <StateView
          state="error"
          title="This could not load"
          description={error}
          action={<Button onClick={reload}>Try again</Button>}
        />
      ) : !items ? (
        <div className={GRID} aria-hidden>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-52 rounded-2xl" />
          ))}
        </div>
      ) : items.length ? (
        <>
          <ul
            className={cn(GRID, 'animate-[sc-fade-in_180ms_ease-out] motion-reduce:animate-none')}
          >
            {items.map((j) => (
              <li key={j.jobId} className="min-w-0">
                <JobCard job={j} onOpen={() => onOpen(j.jobId)} />
              </li>
            ))}
          </ul>
          <LoadMore more={more} busy={busy} error={error} />
        </>
      ) : (
        <StateView
          state="empty"
          title={jobAsked(asked) ? 'No job found' : 'No jobs yet'}
          description={
            jobAsked(asked)
              ? 'Try another word, or take a filter away.'
              : 'Be the first: tell people who you are looking for.'
          }
          action={
            jobAsked(asked) ? (
              <Button variant="secondary" onClick={() => onQuery(NO_JOB_SEARCH)}>
                Clear search
              </Button>
            ) : onPost ? (
              <Button onClick={onPost}>Post a job</Button>
            ) : undefined
          }
        />
      )}
    </section>
  );
}
const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(19rem,100%),1fr))] gap-3';
