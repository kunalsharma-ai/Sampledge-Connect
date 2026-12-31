'use client';
import * as React from 'react';
import { useAgain } from '@/lib/again';
import {
  Banknote,
  Bookmark,
  Clock3,
  GraduationCap,
  House,
  MapPin,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  JOB_CATEGORIES,
  JOB_CURRENCIES,
  JOB_EDUCATION,
  JOB_EXPERIENCE,
  JOB_LEVELS,
  JOB_PAY,
  JOB_TYPES,
  JOB_YES,
  WORK_MODES,
  countryByCode,
  joinValues,
  type JOB_OPTION_FIELDS,
  type JobCard as JobCardData,
  type JobPage,
  type PeopleOption,
  type SavedSearch,
} from '@sampledge/contracts';
import { Button, Dialog, DialogContent, Skeleton, StateView, cn } from '@sampledge/ui';
import {
  JOB_LISTS,
  NO_JOB_SEARCH,
  YES_TEXT,
  jobAsked,
  jobFilterCount,
  jobFromQueryString,
  jobQueryString,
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
import { Chips, Nothing, PickOne, field, mainBtn, sideBtn } from './looks';

const flip = <T,>(list: T[], v: T) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
const optionsOf = (o: Record<string, string>): PeopleOption[] =>
  Object.entries(o).map(([value, label]) => ({ value, label, count: 0 }));
const words = (v: string) => v.replace(/(^|[\s/-])\p{L}/gu, (c) => c.toUpperCase());
const EXPERIENCE = Object.fromEntries(
  Object.entries(JOB_EXPERIENCE).map(([k, v]) => [k, v.label]),
) as Record<keyof typeof JOB_EXPERIENCE, string>;
export const JOB_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(18.5rem,100%),1fr))] gap-4';
const DAYS: Record<string, string> = {
  '1': 'Last 24 hours',
  '7': 'Last 7 days',
  '30': 'Last 30 days',
};
/** How each filter says what is chosen in it. */
const NAMES: { [K in (typeof JOB_LISTS)[number]]: (v: string) => string } = {
  categories: (v) => JOB_CATEGORIES[v as 'it'] ?? v,
  countries: (v) => countryByCode(v)?.name ?? v,
  states: words,
  cities: words,
  types: (v) => JOB_TYPES[v as 'contract'] ?? v,
  modes: (v) => WORK_MODES[v as 'remote'] ?? v,
  experience: (v) => EXPERIENCE[v as 'fresher'] ?? v,
  levels: (v) => JOB_LEVELS[v as 'mid'] ?? v,
  education: (v) => JOB_EDUCATION[v as 'any'] ?? v,
  industries: words,
  companies: words,
  functions: words,
  skills: words,
  pay: (v) => JOB_PAY[v as 'hidden'] ?? v,
};

const chip =
  'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4';

/** One tap each; everything else waits behind the filters button. */
export function JobChips({
  value: q,
  onChange,
}: {
  value: JobSearch;
  onChange: (q: JobSearch) => void;
}) {
  const yes = (k: 'urgent' | 'fresher' | 'easy', icon: typeof House) => ({
    id: k,
    label: YES_TEXT[k],
    icon,
    on: q.yes.includes(k),
    next: { ...q, yes: flip(q.yes, k) },
  });
  const type = (id: string, v: 'full_time' | 'part_time' | 'internship') => ({
    id,
    label: JOB_TYPES[v],
    icon: null,
    on: q.types.includes(v),
    next: { ...q, types: flip(q.types, v) },
  });
  const list = [
    {
      id: 'remote',
      label: 'Work from home',
      icon: House,
      on: q.modes.includes('remote'),
      next: { ...q, modes: flip(q.modes, 'remote' as const) },
    },
    type('full-time', 'full_time'),
    type('part-time', 'part_time'),
    type('internship', 'internship'),
    yes('fresher', GraduationCap),
    yes('urgent', Zap),
    {
      id: 'recent',
      label: 'Last 7 days',
      icon: Clock3,
      on: q.days === 7,
      next: { ...q, days: q.days === 7 ? null : 7 },
    },
  ];
  return (
    <div
      role="group"
      aria-label="Quick filters"
      className="scroll-fade-x -mx-1 flex gap-2 overflow-x-auto px-1 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {list.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={c.on}
          onClick={() => onChange(c.next)}
          data-testid={`job-chip-${c.id}`}
          className={cn(
            chip,
            c.on
              ? 'jb-main border-transparent font-semibold'
              : 'border-border bg-surface font-medium text-text hover:border-[var(--jm)]',
          )}
        >
          {c.icon ? <c.icon aria-hidden /> : null} {c.label}
        </button>
      ))}
    </div>
  );
}

export function JobFilterButton({
  value,
  onChange,
  className,
}: {
  value: JobSearch;
  onChange: (q: JobSearch) => void;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const n = jobFilterCount(value);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={n ? `Filters ${n} in use` : 'Filters'}
        onClick={() => setOpen(true)}
        data-testid="job-filters"
        className={cn(sideBtn, 'shrink-0 border-border', className)}
      >
        <SlidersHorizontal aria-hidden /> <span className="hidden sm:inline">Filters</span>
        {n ? (
          <span className="jb-main grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[13px] font-bold">
            {n}
          </span>
        ) : null}
      </button>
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
  id: (typeof JOB_OPTION_FIELDS)[number];
  label: string;
  query: JobSearch;
  onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const needs = (id === 'states' || id === 'cities') && !query.countries.length;
  const p = new URLSearchParams({ field: id });
  if (id === 'states' || id === 'cities') p.set('countries', joinValues(query.countries));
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
  const { call } = useJobsApi();
  const saved = useNet<SavedSearch[]>('/v1/network/saved-searches', ['savedSearches']);
  const mine = (saved.data ?? []).filter((x) => x.kind === 'jobs');
  // How many there would be, before the panel closes.
  const asked = jobQueryString(d);
  const [n, setN] = React.useState<number | null>(null);
  React.useEffect(() => {
    let gone = false;
    const id = setTimeout(() => {
      call<JobPage>('GET', `?limit=1&${asked}`)
        .then((p) => !gone && setN(p.total))
        .catch(() => !gone && setN(null));
    }, 300);
    return () => {
      gone = true;
      clearTimeout(id);
    };
  }, [call, asked]);
  const fixed = (
    id: 'categories' | 'types' | 'modes' | 'experience' | 'levels' | 'education' | 'pay',
    label: string,
    from: Record<string, string>,
  ) => (
    <FixedPick
      id={id === 'experience' ? 'job-experience' : id}
      label={label}
      from={from}
      chosen={d[id]}
      onChange={(v) => setD({ ...d, [id]: v })}
    />
  );
  const real = (id: 'companies' | 'industries' | 'functions' | 'skills', label: string) => (
    <PlacePick id={id} label={label} query={d} onChange={(v) => setD({ ...d, [id]: v })} />
  );
  const amount = (k: 'payMin' | 'payMax', label: string) => (
    <input
      inputMode="numeric"
      aria-label={label}
      placeholder={label}
      value={d[k]}
      onChange={(e) => setD({ ...d, [k]: e.target.value.replace(/\D/g, '').slice(0, 9) })}
      className={cn(field, 'min-h-11 px-3')}
    />
  );
  const title = 'mb-2 px-1 text-[14.5px] font-bold text-text';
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
          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-1 pb-4">
            {mine.length ? (
              <section aria-label="Saved job searches">
                <h3 className={title}>Saved searches</h3>
                <ul className="flex flex-col gap-1.5">
                  {mine.map((x) => (
                    <li
                      key={x.id}
                      className="flex items-center gap-1 rounded-full bg-surface-sunken pe-1"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onChange(jobFromQueryString(x.query));
                          onClose();
                        }}
                        className="min-h-11 min-w-0 flex-1 truncate rounded-full px-4 text-start text-[14.5px] text-text"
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
            <div role="group" aria-label="Only">
              <Chips
                label="Only jobs that are"
                from={
                  Object.fromEntries(
                    JOB_YES.filter((k) => k !== 'saved').map((k) => [k, YES_TEXT[k]]),
                  ) as Record<(typeof JOB_YES)[number], string>
                }
                value={d.yes.filter((k) => k !== 'saved')}
                onChange={(yes) =>
                  setD({ ...d, yes: d.yes.includes('saved') ? [...yes, 'saved'] : yes })
                }
              />
            </div>
            <div>
              {fixed('categories', 'Category', JOB_CATEGORIES)}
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
              {fixed('types', 'Employment', JOB_TYPES)}
              {fixed('modes', 'Office or home', WORK_MODES)}
              {fixed('experience', 'Experience', EXPERIENCE)}
              {fixed('levels', 'Level', JOB_LEVELS)}
              {fixed('education', 'Education', JOB_EDUCATION)}
              {real('skills', 'Skills')}
              {real('functions', 'Kind of work')}
              {real('companies', 'Company')}
              {real('industries', 'Industry')}
              {fixed('pay', 'Pay', JOB_PAY)}
            </div>
            <section aria-label="Your own pay range">
              <h3 className={title}>Or your own pay, for a year</h3>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_88px] gap-2">
                {amount('payMin', 'From')}
                {amount('payMax', 'To')}
                <PickOne
                  aria-label="Currency"
                  from={JOB_CURRENCIES}
                  value={d.currency}
                  empty={null}
                  onChange={(currency) => setD({ ...d, currency })}
                  className="min-h-11 px-2"
                />
              </div>
            </section>
            <section aria-label="Posted">
              <h3 className={title}>Posted</h3>
              <Chips
                label="Posted"
                one
                from={DAYS}
                value={d.days ? [String(d.days)] : []}
                onChange={(v) => setD({ ...d, days: Number(v[0]) || null })}
              />
            </section>
          </div>
          <div className="flex gap-2 border-t border-border pt-4">
            <button
              type="button"
              className={sideBtn}
              onClick={() => setD({ ...NO_JOB_SEARCH, text: d.text, sort: d.sort })}
            >
              Clear
            </button>
            <button
              type="submit"
              className={cn(mainBtn, 'flex-1')}
              data-testid="job-filters-show"
              aria-live="polite"
            >
              {n === null
                ? 'Show jobs'
                : n === 1
                  ? 'Show 1 job'
                  : `Show ${n.toLocaleString()} jobs`}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const pill =
  'min-h-12 w-full rounded-full border border-border bg-surface pe-4 ps-12 text-[16px] text-text transition-[border-color,box-shadow] placeholder:text-text-subtle focus-visible:border-[var(--jm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
/** What and where; a place is one of those with a job in them. */
export function JobSearchBar({
  value,
  onChange,
}: {
  value: JobSearch;
  onChange: (q: JobSearch) => void;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <label className="relative min-w-0 flex-1">
        <Search
          className="pointer-events-none absolute start-4.5 top-1/2 size-[19px] -translate-y-1/2 text-text-muted"
          aria-hidden
        />
        <input
          type="search"
          value={value.text}
          onChange={(e) =>
            onChange({ ...value, text: e.target.value, sort: e.target.value ? value.sort : 'best' })
          }
          placeholder="Job, skill, company or city"
          aria-label="Search jobs"
          data-testid="job-search"
          data-shortcut="app.findHere"
          maxLength={80}
          className={pill}
        />
      </label>
      <PlaceBox value={value} onChange={onChange} />
      <JobFilterButton
        value={value}
        onChange={onChange}
        className="min-h-12 max-sm:w-12 max-sm:px-0"
      />
    </div>
  );
}
function PlaceBox({ value, onChange }: { value: JobSearch; onChange: (q: JobSearch) => void }) {
  const [text, setText] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [at, setAt] = React.useState(0);
  const id = React.useId();
  const cities = useJobsData<PeopleOption[]>(open ? '/options?field=cities' : null).data;
  const states = useJobsData<PeopleOption[]>(open ? '/options?field=states' : null).data;
  const lands = useJobsData<PeopleOption[]>(open ? '/options?field=countries' : null).data;
  const seen = text.trim().toLowerCase();
  const list = (
    [
      ['cities', cities],
      ['states', states],
      ['countries', lands],
    ] as const
  )
    .flatMap(([k, from]) =>
      (from ?? []).map((o) => ({ k, value: o.value, label: NAMES[k](o.value), count: o.count })),
    )
    .filter((o) => !value[o.k].includes(o.value) && o.label.toLowerCase().includes(seen))
    .slice(0, 7);
  const pick = (o: (typeof list)[number]) => {
    onChange({ ...value, [o.k]: [...value[o.k], o.value] });
    setText('');
    setOpen(false);
  };
  return (
    <div className="relative hidden w-[clamp(180px,27%,320px)] shrink-0 @min-[700px]/jb:block">
      <MapPin
        className="pointer-events-none absolute start-4.5 top-1/2 size-[19px] -translate-y-1/2 text-text-muted"
        aria-hidden
      />
      <input
        role="combobox"
        aria-expanded={open && list.length > 0}
        aria-controls={id}
        aria-activedescendant={open && list[at] ? `${id}-${at}` : undefined}
        aria-label="City, state or country"
        placeholder="City or country"
        value={text}
        maxLength={60}
        data-testid="job-place"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setText(e.target.value);
          setAt(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (!list.length) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length);
          }
          if (e.key === 'Enter' && list[at]) {
            e.preventDefault();
            pick(list[at]);
          }
        }}
        className={pill}
      />
      {open && list.length ? (
        <ul
          id={id}
          role="listbox"
          aria-label="Places with jobs"
          className="jb-drop absolute inset-x-0 top-[calc(100%+6px)] z-30 rounded-3xl border border-border bg-surface p-2 shadow-lg"
        >
          {list.map((o, i) => (
            <li
              key={o.k + o.value}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o);
              }}
              onMouseEnter={() => setAt(i)}
              className={cn(
                'flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-2xl px-3 text-[15px] text-text',
                i === at && 'bg-surface-sunken',
              )}
            >
              <span className="min-w-0 truncate">{o.label}</span>
              {o.count ? <span className="text-[14px] text-text-muted">{o.count}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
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
  const again = useAgain();
  React.useEffect(() => {
    if (!again(load)) setItems(null);
    void load(null);
  }, [load, again]);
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

/** What is filtered, one chip each, to take away one by one. */
function inUseOf(q: JobSearch, on: (q: JobSearch) => void) {
  const money = [q.payMin, q.payMax].map((v) => (v ? Number(v).toLocaleString('en-IN') : ''));
  return [
    ...(q.by
      ? [{ key: 'by', label: `Jobs of ${q.by.name}`, remove: () => on({ ...q, by: null }) }]
      : []),
    ...(q.company
      ? [{ key: 'company', label: q.company.name, remove: () => on({ ...q, company: null }) }]
      : []),
    ...JOB_LISTS.flatMap((k) =>
      (q[k] as string[]).map((v) => ({
        key: `${k}-${v}`,
        label: NAMES[k](v),
        remove: () =>
          on({
            ...q,
            [k]: (q[k] as string[]).filter((x) => x !== v),
            ...(k === 'countries' ? { states: [], cities: [] } : {}),
          }),
      })),
    ),
    ...q.yes.map((k) => ({
      key: k,
      label: YES_TEXT[k],
      remove: () => on({ ...q, yes: flip(q.yes, k) }),
    })),
    ...(q.days
      ? [
          {
            key: 'days',
            label: DAYS[String(q.days)] ?? `Last ${q.days} days`,
            remove: () => on({ ...q, days: null }),
          },
        ]
      : []),
    ...(q.payMin || q.payMax
      ? [
          {
            key: 'own-pay',
            label: `${q.currency} ${money[0] && money[1] ? `${money[0]} to ${money[1]}` : money[0] ? `from ${money[0]}` : `up to ${money[1]}`}`,
            remove: () => on({ ...q, payMin: '', payMax: '' }),
          },
        ]
      : []),
  ];
}

/** The jobs themselves, with how many there are, the order and what is filtered. */
export function JobResults({
  query: asked,
  onQuery,
  onOpen,
  onApply,
  onPost,
}: {
  query: JobSearch;
  onQuery: (q: JobSearch) => void;
  onOpen: (jobId: string) => void;
  onApply?: (jobId: string) => void;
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
  const inUse = inUseOf(asked, onQuery);
  const savedOnly = asked.yes.length === 1 && asked.yes[0] === 'saved' && inUse.length === 1;
  const save = () => {
    const name =
      [text, ...inUse.map((x) => x.label)].filter(Boolean).join(', ').slice(0, 60) ||
      'My jobs search';
    void act(
      'POST',
      'saved-searches',
      'Save this search',
      ['savedSearches'],
      {
        name: name.length < 2 ? `Search ${name}` : name,
        kind: 'jobs',
        query: jobQueryString({ ...asked, by: null, company: null }),
      },
      'Saved. You find it under Filters.',
    );
  };
  return (
    <section aria-label="Jobs" data-testid="job-results" className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          aria-live="polite"
          className="min-w-0 break-words font-display text-[20px] font-extrabold text-[color:var(--jm-ink)]"
        >
          {total === null
            ? 'Jobs'
            : `${total.toLocaleString()} ${total === 1 ? 'job' : 'jobs'}${text ? ` for “${text}”` : ''}`}
        </h2>
        <select
          aria-label="Order of jobs"
          value={asked.sort === 'best' && !text ? 'newest' : asked.sort}
          onChange={(e) => onQuery({ ...asked, sort: e.target.value as JobSearch['sort'] })}
          className="min-h-11 cursor-pointer rounded-full border border-border bg-surface px-4 text-[14.5px] text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {text ? <option value="best">Best match</option> : null}
          <option value="newest">Newest</option>
          <option value="deadline">Closing soon</option>
          <option value="pay">Highest pay</option>
        </select>
      </div>
      {jobAsked(asked) && !savedOnly ? (
        <div
          role="group"
          aria-label="Job filters in use"
          className="flex flex-wrap items-center gap-2"
        >
          {inUse.map((x) => (
            <button
              key={x.key}
              type="button"
              onClick={x.remove}
              aria-label={`Remove filter ${x.label}`}
              className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--jm)_11%,transparent)] pe-2.5 ps-3.5 text-[14px] font-medium text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="truncate">{x.label}</span>
              <X className="size-4 shrink-0" aria-hidden />
            </button>
          ))}
          {inUse.length > 1 ? (
            <button
              type="button"
              className={cn(chip, 'border-transparent font-semibold text-text hover:underline')}
              onClick={() => onQuery({ ...NO_JOB_SEARCH, text: asked.text, sort: asked.sort })}
              data-testid="job-clear-all"
            >
              Clear all
            </button>
          ) : null}
          <button
            type="button"
            className={cn(
              chip,
              'border-transparent font-semibold text-[color:var(--jm-ink)] hover:underline',
            )}
            onClick={save}
            data-testid="save-job-search"
          >
            <Bookmark aria-hidden /> Save search
          </button>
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
        <CardsLoading />
      ) : items.length ? (
        <>
          <JobGrid jobs={items} onOpen={onOpen} onApply={onApply} />
          <LoadMore more={more} busy={busy} error={error} />
        </>
      ) : savedOnly ? (
        <Nothing
          icon={Bookmark}
          title="Nothing saved yet"
          text="Press the bookmark on a job and it waits for you here."
        />
      ) : (
        <Nothing
          icon={jobAsked(asked) ? Search : Banknote}
          title={jobAsked(asked) ? 'No job found' : 'No jobs yet'}
          text={
            jobAsked(asked)
              ? 'Try another word, or take a filter away.'
              : 'Be the first: tell people who you are looking for.'
          }
        >
          {jobAsked(asked) ? (
            <button type="button" className={sideBtn} onClick={() => onQuery(NO_JOB_SEARCH)}>
              Clear search
            </button>
          ) : onPost ? (
            <button type="button" className={mainBtn} onClick={onPost}>
              Post a job
            </button>
          ) : null}
        </Nothing>
      )}
    </section>
  );
}
export const CardsLoading = ({ n = 3 }: { n?: number }) => (
  <div className={JOB_GRID} aria-hidden>
    {Array.from({ length: n }, (_, i) => (
      <Skeleton key={i} className="h-[380px] rounded-3xl" />
    ))}
  </div>
);
export const JobGrid = ({
  jobs,
  onOpen,
  onApply,
}: {
  jobs: JobCardData[];
  onOpen: (jobId: string) => void;
  onApply?: (jobId: string) => void;
}) => (
  <ul className={JOB_GRID}>
    {jobs.map((j, i) => (
      <li key={j.jobId} className="min-w-0">
        <JobCard
          job={j}
          index={i % 12}
          onOpen={() => onOpen(j.jobId)}
          onApply={onApply && (() => onApply(j.jobId))}
        />
      </li>
    ))}
  </ul>
);
