'use client';
import * as React from 'react';
import {
  Bell,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Flame,
  Megaphone,
  Radio,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  COUNTRY_CODES,
  WORLD_CATEGORIES,
  WORLD_REGIONS,
  addDaysYmd,
  addMonthsYmd,
  countriesOfRegion,
  countryFlag,
  countryName,
  type WorldCategory,
  type WorldEvent,
  type WorldHoliday,
  type WorldList,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { calendarFormat, dayText, todayYmd } from '@/lib/calendy';
import { useHolidays, useWorldHome, useWorldList, type WorldActions } from '@/lib/world';
import { selectClass } from '../workspace/work-ui';
import { EventCard } from './world-card';
import { CountriesField } from './publish';

export interface DiscoverFilters {
  q: string;
  category: WorldCategory | '';
  region: string;
  country: string;
  when: string;
  sort: string;
  list: WorldList;
  organizer: { userId: string; name: string } | null;
}
export const NO_FILTERS: DiscoverFilters = {
  q: '',
  category: '',
  region: '',
  country: '',
  when: 'upcoming',
  sort: 'soon',
  list: 'all',
  organizer: null,
};

const WHENS = [
  ['now', 'On now'],
  ['today', 'Today'],
  ['week', 'This week'],
  ['month', 'This month'],
  ['upcoming', 'Any time ahead'],
  ['past', 'Past'],
] as const;
const LISTS: [WorldList, string][] = [
  ['all', 'Everything'],
  ['public', 'Public'],
  ['organization', 'My organization'],
  ['team', 'My teams'],
  ['shared', 'Shared with me'],
  ['invited', 'Invitations'],
  ['going', 'I’m going'],
  ['saved', 'Saved'],
  ['following', 'People I follow'],
  ['mine', 'Published by me'],
];
const COUNTRIES = COUNTRY_CODES.map((c) => ({ code: c, name: countryName(c) })).sort((a, b) =>
  a.name.localeCompare(b.name),
);

/** The world turning, drawn with lines so it stays sharp and light. */
function Globe() {
  return (
    <svg
      viewBox="0 0 220 220"
      className="absolute -right-6 -top-8 size-[250px] opacity-70"
      aria-hidden
    >
      <defs>
        <radialGradient id="ev-sea" cx="35%" cy="30%" r="75%">
          <stop offset="0" stopColor="#5eead4" stopOpacity="0.55" />
          <stop offset="1" stopColor="#0f172a" stopOpacity="0.1" />
        </radialGradient>
      </defs>
      <circle cx="110" cy="110" r="92" fill="url(#ev-sea)" stroke="#fff" strokeOpacity="0.5" />
      <g fill="none" stroke="#fff" strokeOpacity="0.35">
        {[24, 52, 78].map((rx) => (
          <ellipse key={rx} cx="110" cy="110" rx={rx} ry="92" />
        ))}
        {[-55, -28, 0, 28, 55].map((y) => (
          <ellipse
            key={y}
            cx="110"
            cy={110 + y}
            rx={Math.sqrt(92 * 92 - y * y)}
            ry={Math.sqrt(92 * 92 - y * y) * 0.13}
          />
        ))}
      </g>
      <g className="ev-globe">
        <ellipse
          cx="110"
          cy="110"
          rx="106"
          ry="40"
          fill="none"
          stroke="#fcd34d"
          strokeOpacity="0.7"
          strokeDasharray="3 7"
        />
        <circle cx="216" cy="110" r="5" fill="#fcd34d" />
        <circle cx="4" cy="110" r="3.5" fill="#fff" />
      </g>
    </svg>
  );
}

/** "What's Happening Worldwide?": public events, and what other countries celebrate. */
export function Discover({
  filters: f,
  onFilters,
  onOpen,
  actions,
  countries,
  onRemember,
  onPublish,
}: {
  filters: DiscoverFilters;
  onFilters: (f: DiscoverFilters) => void;
  onOpen: (e: WorldEvent) => void;
  actions: WorldActions;
  /** Whose public holidays to open with. */
  countries: string[];
  /** Put a holiday on your own calendar. */
  onRemember: (h: WorldHoliday) => void;
  onPublish?: () => void;
}) {
  const set = (p: Partial<DiscoverFilters>) => onFilters({ ...f, ...p });
  const [typed, setTyped] = React.useState(f.q);
  React.useEffect(() => setTyped(f.q), [f.q]);
  const latest = React.useRef(f);
  latest.current = f;
  React.useEffect(() => {
    if (typed === latest.current.q) return;
    const t = setTimeout(() => onFilters({ ...latest.current, q: typed }), 300);
    return () => clearTimeout(t);
  }, [typed, onFilters]);
  const filtered =
    !!(f.q || f.category || f.region || f.country || f.organizer) ||
    f.when !== 'upcoming' ||
    f.sort !== 'soon' ||
    f.list !== 'all';
  const home = useWorldHome(true);
  const query = new URLSearchParams({
    when: f.organizer && f.when === 'upcoming' ? 'any' : f.when,
    sort: f.sort,
    list: f.list,
    tz: calendarFormat.zone,
    ...(f.q ? { q: f.q } : {}),
    ...(f.category ? { category: f.category } : {}),
    ...(f.region ? { region: f.region } : {}),
    ...(f.country ? { country: f.country } : {}),
    ...(f.organizer ? { organizer: f.organizer.userId } : {}),
  });
  const list = useWorldList<WorldEvent>(filtered ? `/discover?${query}` : null);
  const save = (e: WorldEvent) => void actions.mine(e, { saved: !e.mine.saved });
  const h = home.data;
  const empty = h && !h.featured.length && !h.now.length && !h.soon.length;
  const inRegion = f.region ? new Set(countriesOfRegion(f.region)) : null;
  const sel = cn(selectClass, 'h-9 w-auto max-w-[190px] shrink-0 rounded-full');
  return (
    <div className="h-full overflow-y-auto" data-testid="world-discover">
      <section className="ev-world relative isolate overflow-hidden px-4 pb-5 pt-6 text-white sm:px-6">
        <Globe />
        <div className="relative max-w-2xl">
          <h2 className="font-display text-[1.7rem] font-extrabold leading-tight sm:text-[2.1rem]">
            What’s Happening Worldwide?
          </h2>
          <p className="mt-1 text-label font-normal text-white/90">
            {h?.total
              ? `${h.total.toLocaleString()} public ${h.total === 1 ? 'event' : 'events'} coming up${h.countries.length ? ` in ${h.countries.length} ${h.countries.length === 1 ? 'country' : 'countries'}` : ''}, in your own time.`
              : 'Festivals, launches, meetups and holidays, in your own time.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
              <span className="sr-only">Search events</span>
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="Search events, cities or organizers"
                data-testid="world-search"
                className="h-11 w-full rounded-full bg-white pl-10 pr-4 text-body text-slate-900 shadow-lg outline-none placeholder:text-slate-500 focus-visible:ring-2 focus-visible:ring-amber-300"
              />
            </label>
            {onPublish ? (
              <button
                type="button"
                onClick={onPublish}
                className="flex h-11 items-center gap-2 rounded-full bg-amber-300 px-5 text-label font-bold text-amber-950 shadow-lg transition hover:bg-amber-200"
              >
                <Megaphone className="size-4" /> Publish an event
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <div className="z-10 flex flex-col gap-2 border-b border-border bg-bg/90 px-4 py-2.5 backdrop-blur-lg sm:sticky sm:top-0 sm:px-6">
        <div
          className="scroll-fade-x flex gap-1.5 overflow-x-auto pb-0.5"
          role="group"
          aria-label="Category"
        >
          {WORLD_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={f.category === c.id}
              onClick={() => set({ category: f.category === c.id ? '' : c.id })}
              className={cn(
                'flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-meta',
                f.category === c.id
                  ? 'border-accent bg-accent text-accent-fg'
                  : 'border-border bg-surface text-text hover:border-border-strong',
              )}
            >
              <span aria-hidden>{c.emoji}</span> {c.label}
            </button>
          ))}
        </div>
        <div className="scroll-fade-x flex items-center gap-1.5 overflow-x-auto sm:flex-wrap">
          <select
            aria-label="Which events"
            className={sel}
            value={f.list}
            onChange={(e) => set({ list: e.target.value as WorldList })}
          >
            {LISTS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="When"
            className={sel}
            value={f.when}
            onChange={(e) => set({ when: e.target.value })}
          >
            {WHENS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Region"
            className={sel}
            value={f.region}
            onChange={(e) => set({ region: e.target.value, country: '' })}
          >
            <option value="">All regions</option>
            {WORLD_REGIONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Country"
            className={sel}
            value={f.country}
            onChange={(e) => set({ country: e.target.value })}
            data-testid="world-country"
          >
            <option value="">All countries</option>
            {COUNTRIES.filter((c) => !inRegion || inRegion.has(c.code)).map((c) => (
              <option key={c.code} value={c.code}>
                {countryFlag(c.code)} {c.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Order"
            className={sel}
            value={f.sort}
            onChange={(e) => set({ sort: e.target.value })}
          >
            <option value="soon">Soonest first</option>
            <option value="trending">Trending</option>
            <option value="new">Newest first</option>
          </select>
          {f.organizer ? (
            <button
              type="button"
              onClick={() => set({ organizer: null })}
              className="flex h-9 items-center gap-1.5 rounded-full bg-accent-soft px-3 text-meta text-text"
            >
              By {f.organizer.name} <X className="size-3.5" />
            </button>
          ) : null}
          {filtered ? (
            <Button size="sm" variant="ghost" onClick={() => onFilters(NO_FILTERS)}>
              Clear
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-9 px-4 py-6 sm:px-6">
        {filtered ? (
          list.items?.length ? (
            <div>
              <Grid events={list.items} onOpen={onOpen} onSave={save} />
              {list.next ? (
                <div className="mt-5 flex justify-center">
                  <Button variant="secondary" disabled={list.busy} onClick={() => void list.more()}>
                    Show more
                  </Button>
                </div>
              ) : null}
            </div>
          ) : list.busy ? (
            <StateView state="loading" title="Looking around the world" />
          ) : (
            <StateView
              state={list.online && !list.error ? 'empty' : list.online ? 'error' : 'offline'}
              title={
                list.online && !list.error
                  ? 'Nothing here with these filters'
                  : 'Couldn’t load events'
              }
              description={
                list.error ??
                (list.online ? 'Try another country or a longer period.' : 'You are offline.')
              }
              action={
                <Button variant="secondary" onClick={() => onFilters(NO_FILTERS)}>
                  Clear filters
                </Button>
              }
            />
          )
        ) : !h ? (
          <StateView
            state={home.error ? 'error' : home.online ? 'loading' : 'offline'}
            title={home.error ? 'Couldn’t load events' : undefined}
            description={home.error}
          />
        ) : empty ? (
          <StateView
            state="empty"
            title="No public events yet"
            description={
              onPublish
                ? 'Be the first: publish something for everyone.'
                : 'They appear here as soon as someone publishes one.'
            }
          />
        ) : (
          <>
            <Shelf
              title="Featured"
              icon={Sparkles}
              events={h.featured}
              wide
              {...{ onOpen, save }}
            />
            <Shelf title="Happening now" icon={Radio} events={h.now} {...{ onOpen, save }} />
            <Shelf
              title="Trending"
              icon={Flame}
              // One or two events are not a trend: they are in "Coming up" anyway.
              events={h.trending.length > 2 ? h.trending : []}
              onAll={() => set({ sort: 'trending' })}
              {...{ onOpen, save }}
            />
            <Shelf
              title="Coming up"
              icon={CalendarPlus}
              events={h.soon}
              onAll={() => set({ list: 'public' })}
              {...{ onOpen, save }}
            />
            {h.countries.length ? (
              <section aria-label="Around the world">
                <h3 className="mb-3 font-display text-title font-bold text-text">
                  Around the world
                </h3>
                <div className="flex flex-wrap gap-2">
                  {h.countries.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => set({ country: c.code })}
                      className="flex items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-2 text-label font-normal text-text shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <span className="text-lg leading-none">{countryFlag(c.code)}</span>
                      {countryName(c.code)}
                      <span className="text-meta tabular-nums text-text-muted">{c.count}</span>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
          </>
        )}
        <Holidays
          start={f.country ? [f.country] : countries}
          key={f.country || countries.join()}
          onRemember={onRemember}
        />
      </div>
    </div>
  );
}

function Grid({
  events,
  onOpen,
  onSave,
}: {
  events: WorldEvent[];
  onOpen: (e: WorldEvent) => void;
  onSave: (e: WorldEvent) => void;
}) {
  return (
    <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))]">
      {events.map((e) => (
        <EventCard key={e.eventId} e={e} onOpen={onOpen} onSave={onSave} />
      ))}
    </div>
  );
}

/** A row of cards you can swipe. */
function Shelf({
  title,
  icon: Icon,
  events,
  wide = false,
  onAll,
  onOpen,
  save,
}: {
  title: string;
  icon: typeof Flame;
  events: WorldEvent[];
  wide?: boolean;
  onAll?: () => void;
  onOpen: (e: WorldEvent) => void;
  save: (e: WorldEvent) => void;
}) {
  if (!events.length) return null;
  return (
    <section aria-label={title}>
      <div className="mb-3 flex items-center gap-2">
        <Icon className="size-5 text-accent" aria-hidden />
        <h3 className="font-display text-title font-bold text-text">{title}</h3>
        {onAll ? (
          <Button size="sm" variant="ghost" className="ms-auto" onClick={onAll}>
            See all
          </Button>
        ) : null}
      </div>
      <div className="-mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-4 pt-1">
        {events.map((e) => (
          <EventCard
            key={e.eventId}
            e={e}
            wide={wide}
            onOpen={onOpen}
            onSave={save}
            className={cn('shrink-0 snap-start', wide ? 'w-[min(420px,86vw)]' : 'w-[260px]')}
          />
        ))}
      </div>
    </section>
  );
}

const TYPE: Record<WorldHoliday['type'], { label: string; tone: string }> = {
  public: { label: 'Public holiday', tone: 'bg-accent text-accent-fg' },
  bank: { label: 'Bank holiday', tone: 'bg-accent-soft text-text' },
  school: { label: 'School holiday', tone: 'bg-surface-raised text-text' },
  optional: { label: 'Optional holiday', tone: 'bg-surface-raised text-text' },
  observance: { label: 'Observance', tone: 'bg-surface-raised text-text-muted' },
};

/** Each country's own holidays, a month at a time. */
function Holidays({
  start,
  onRemember,
}: {
  start: string[];
  onRemember: (h: WorldHoliday) => void;
}) {
  const [picked, setPicked] = React.useState(start.slice(0, 5));
  const [month, setMonth] = React.useState(`${todayYmd(new Date()).slice(0, 7)}-01`);
  const q = useHolidays(picked, month, addDaysYmd(addMonthsYmd(month, 1), -1));
  const data = q.data ?? (q.loading ? q.last : undefined);
  if (data?.off) return null;
  const days = new Map<string, WorldHoliday[]>();
  for (const h of data?.items ?? []) days.set(h.date, [...(days.get(h.date) ?? []), h]);
  return (
    <section
      aria-label="Holidays by country"
      className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
      data-testid="world-holidays"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-display text-title font-bold text-text">Holidays by country</h3>
        <div className="ms-auto flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Previous month"
            onClick={() => setMonth(addMonthsYmd(month, -1))}
          >
            <ChevronLeft />
          </Button>
          <span className="min-w-[120px] text-center text-label text-text">
            {dayText(month, { month: 'long', year: 'numeric' })}
          </span>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Next month"
            onClick={() => setMonth(addMonthsYmd(month, 1))}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
      <div className="mt-3 max-w-md">
        <CountriesField label="Countries" value={picked} onChange={setPicked} max={5} />
      </div>
      {days.size ? (
        <ul className="mt-4 grid gap-x-8 lg:grid-cols-2">
          {[...days].flatMap(([d, list]) =>
            list.map((h, i) => (
              <li
                key={`${d}${h.country}${h.name}`}
                className="group flex items-center gap-3 border-b border-border py-2.5"
              >
                <span
                  className={cn(
                    'w-11 shrink-0 text-center leading-tight',
                    i && 'invisible lg:visible',
                  )}
                >
                  <span className="block font-display text-title font-bold text-text">
                    {Number(d.slice(8))}
                  </span>
                  <span className="block text-[11px] text-text-muted">
                    {dayText(d, { weekday: 'short' })}
                  </span>
                </span>
                <span className="text-xl" title={countryName(h.country)}>
                  {countryFlag(h.country)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-label text-text">{h.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
                    <span className={cn('rounded-full px-2 py-0.5 font-medium', TYPE[h.type].tone)}>
                      {TYPE[h.type].label}
                    </span>
                    {countryName(h.country)}
                    {h.days > 1 ? ` · ${h.days} days` : ''}
                  </span>
                </span>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Remind me of ${h.name}`}
                  title="Add to my calendar with a reminder"
                  onClick={() => onRemember(h)}
                >
                  <Bell />
                </Button>
              </li>
            )),
          )}
        </ul>
      ) : (
        <p className="mt-4 text-label font-normal text-text-muted">
          {!picked.length
            ? 'Add a country to see its holidays.'
            : q.error
              ? 'Holidays couldn’t be loaded. Try again in a moment.'
              : q.loading
                ? 'Loading holidays…'
                : 'No holidays this month.'}
        </p>
      )}
      {data?.source ? (
        <p className="mt-3 text-meta text-text-subtle">
          {data.source} Dates that follow the moon can move by a day.
        </p>
      ) : null}
    </section>
  );
}
