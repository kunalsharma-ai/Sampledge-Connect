'use client';
import * as React from 'react';
import { ArrowLeft, RotateCcw, X } from 'lucide-react';
import {
  LEARN_SOURCES,
  dayThere,
  isSummerTime,
  learnNorm,
  nextClockChange,
  zoneClock,
  zoneDifference,
  zoneOffsetMinutes,
  type LearnCountry,
  type LearnHit,
  type LearnIndex,
  type LearnSourceId,
} from '@sampledge/contracts';
import { Button, Input, StateView } from '@sampledge/ui';
import { calendarFormat, hoursShown, useNow } from '@/lib/calendy';
import { Flag } from '../brain/geo/geo-visuals';
import { START_LAYERS } from './explorer';
import { LearnSearch } from './learn-ui';
import { WorldMap } from './world-map';

/**
 * Languages, Currency and World Clock (docs/learning-hub.md → Topics): the country records read
 * from the other side, so every country is in them by the same rule.
 */
function Page({
  title,
  text,
  sources,
  onBack,
  children,
}: {
  title: string;
  text: string;
  sources: LearnSourceId[];
  onBack: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-7xl p-4 md:p-6">
      <Button size="sm" variant="ghost" onClick={onBack}>
        <ArrowLeft aria-hidden /> Back
      </Button>
      <h1 className="mt-2 text-h1 text-text">{title}</h1>
      <p className="mt-1 max-w-3xl text-body text-text-muted">{text}</p>
      {children}
      <p className="mt-6 text-meta font-normal text-text-subtle">
        Source: {sources.map((s) => LEARN_SOURCES[s].name).join(', ')}. Checked{' '}
        {LEARN_SOURCES[sources[0]!].checked}.
      </p>
    </div>
  );
}

interface Topic {
  id: string;
  name: string;
  /** In front of the name: a currency's sign. */
  sign?: string;
  detail?: string;
  /** Where it is used, by kind of use. */
  uses: { title: string; places: { c: LearnCountry; share?: number }[] }[];
  count: number;
}
const byPeople = (a: { c: LearnCountry }, b: { c: LearnCountry }) =>
  (b.c.pop?.v ?? 0) - (a.c.pop?.v ?? 0);

function languages(countries: LearnCountry[]): Topic[] {
  const kinds = [
    ['official', 'Official in'],
    ['regional', 'Recognized in some regions or uses of'],
    ['spoken', 'Widely spoken in'],
  ] as const;
  const all = new Map<string, Topic>();
  for (const [kind, title] of kinds)
    for (const c of countries)
      for (const l of c.langs[kind]) {
        const t = all.get(l.name) ?? { id: l.name, name: l.name, uses: [], count: 0 };
        all.set(l.name, t);
        let use = t.uses.find((u) => u.title === title);
        if (!use) t.uses.push((use = { title, places: [] }));
        use.places.push({ c, share: l.share });
        t.count++;
      }
  return [...all.values()];
}
function currencies(countries: LearnCountry[]): Topic[] {
  const all = new Map<string, Topic>();
  for (const c of countries)
    for (const m of c.cur) {
      const t: Topic = all.get(m.code) ?? {
        id: m.code,
        name: m.name,
        sign: m.symbol ?? m.code,
        detail: `Code ${m.code}`,
        uses: [{ title: 'Used in', places: [] }],
        count: 0,
      };
      all.set(m.code, t);
      t.uses[0]!.places.push({ c });
      t.count++;
    }
  return [...all.values()];
}

/** Every language or every currency, and the places that use it. */
export function TopicList({
  kind,
  countries,
  onBack,
  onCountry,
}: {
  kind: 'languages' | 'money';
  countries: LearnCountry[];
  onBack: () => void;
  onCountry: (code: string) => void;
}) {
  const [q, setQ] = React.useState('');
  const [sort, setSort] = React.useState<'count' | 'name'>('count');
  const word = learnNorm(q);
  const all = React.useMemo(
    () => (kind === 'languages' ? languages(countries) : currencies(countries)),
    [kind, countries],
  );
  const list = all
    .filter(
      (t) =>
        !word ||
        learnNorm(t.name).includes(word) ||
        learnNorm(t.id) === word ||
        t.uses.some((u) => u.places.some((p) => learnNorm(p.c.name).startsWith(word))),
    )
    .sort((a, b) => (sort === 'count' && b.count - a.count) || a.name.localeCompare(b.name));
  const one = list.length === 1;
  const what =
    kind === 'languages' ? (one ? 'language' : 'languages') : one ? 'currency' : 'currencies';
  return (
    <Page
      title={kind === 'languages' ? 'Languages' : 'Currency'}
      text={
        kind === 'languages'
          ? 'Where each language is official, recognized or widely spoken. Percentages are estimates of how many people there use it.'
          : 'Every currency in use, its sign and the places that pay with it. We don’t show exchange rates.'
      }
      sources={kind === 'languages' ? ['cldr', 'constitution'] : ['cldr', 'sampconnect']}
      onBack={onBack}
    >
      <div className="mt-4 flex flex-wrap gap-2">
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={
            kind === 'languages' ? 'Find a language or country' : 'Find a currency or country'
          }
          aria-label={
            kind === 'languages' ? 'Find a language or country' : 'Find a currency or country'
          }
          className="max-w-xs"
        />
        <select
          aria-label="Sort by"
          className="h-10 rounded-md border border-input-border bg-input px-3 text-label text-text"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
        >
          <option value="count">Most places first</option>
          <option value="name">Name, A to Z</option>
        </select>
      </div>
      <p role="status" className="mt-4 text-label font-normal text-text-muted">
        {list.length} {what}
      </p>
      {list.length ? (
        <ul data-testid="learn-topics" className="mt-3 grid items-start gap-3 md:grid-cols-2">
          {list.map((t) => (
            <li key={t.id}>
              <TopicCard topic={t} open={list.length === 1} onCountry={onCountry} />
            </li>
          ))}
        </ul>
      ) : (
        <StateView state="empty" title="Nothing matches" description="Try another name." />
      )}
    </Page>
  );
}

function TopicCard({
  topic: t,
  open,
  onCountry,
}: {
  topic: Topic;
  open: boolean;
  onCountry: (code: string) => void;
}) {
  const [shown, setShown] = React.useState(open);
  const first = [...t.uses[0]!.places].sort(byPeople);
  return (
    <details
      open={shown || open}
      onToggle={(e) => setShown(e.currentTarget.open)}
      className="rounded-2xl border border-border bg-surface"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl p-4 hover:bg-surface-raised">
        {t.sign ? (
          <span className="flex h-12 min-w-12 items-center justify-center rounded-xl bg-accent-soft px-2 text-h3 text-accent">
            {t.sign}
          </span>
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold text-text">{t.name}</span>
          <span className="block text-label font-normal text-text-muted">
            {[t.detail, `${t.count} ${t.count === 1 ? 'place' : 'places'}`]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        <span aria-hidden className="flex shrink-0 -space-x-2">
          {first.slice(0, 3).map(({ c }) => (
            <Flag key={c.code} code={c.code} className="w-9 rounded-sm shadow" alt="" />
          ))}
        </span>
      </summary>
      {shown || open ? (
        <div className="space-y-3 border-t border-border p-4">
          {t.uses.map((u) => (
            <div key={u.title}>
              <h2 className="text-label font-normal text-text-muted">{u.title}</h2>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {[...u.places].sort(byPeople).map(({ c, share }) => (
                  <li key={c.code}>
                    <button
                      type="button"
                      onClick={() => onCountry(c.code)}
                      className="flex items-center gap-2 rounded-xl border border-border bg-surface-raised px-2.5 py-1.5 text-label text-text hover:border-border-strong"
                    >
                      <Flag code={c.code} className="w-6 rounded-sm" alt="" /> {c.name}
                      {share ? <span className="font-normal text-text-muted">{share}%</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </details>
  );
}

// ─── World Clock ────────────────────────────────────────────────────────────

interface Clock {
  name: string;
  code: string;
  zone: string;
}
/** Only on this device: which places somebody compares is theirs. */
const KEEP = 'sc.learn.clocks';
const MOST = 8;
const keptClocks = (): Clock[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEEP) ?? '[]') as Clock[];
    return Array.isArray(v) ? v.filter((c) => c?.zone && c.name && c.code).slice(0, MOST) : [];
  } catch {
    return [];
  }
};
const CLOCK_LAYERS = { ...START_LAYERS, names: false, capitals: false, night: true };
const offsetText = (min: number) => {
  const a = Math.abs(min);
  return `UTC${min < 0 ? '−' : '+'}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, '0')}` : ''}`;
};
const ignore = () => undefined;

export function WorldClockPage({
  countries,
  index,
  onSearch,
  onBack,
  onCountry,
}: {
  countries: LearnCountry[];
  index: LearnIndex | null;
  /** Cities load when somebody searches. */
  onSearch: () => void;
  onBack: () => void;
  onCountry: (code: string) => void;
}) {
  const real = useNow(1000);
  const [shift, setShift] = React.useState(0);
  const [clocks, setClocks] = React.useState<Clock[]>(keptClocks);
  const now = new Date(real.getTime() + shift * 60_000);
  const minute = Math.floor(now.getTime() / 60_000);
  const mine = calendarFormat.zone;
  const hours = hoursShown();
  const save = (next: Clock[]) => {
    setClocks(next);
    try {
      localStorage.setItem(KEEP, JSON.stringify(next));
    } catch {
      // Not kept; the clocks stay until the page closes.
    }
  };
  const add = (h: LearnHit) => {
    if (h.kind === 'continent') return;
    const zones = h.country.zones;
    const zone = h.kind === 'city' ? h.city.zone : zones[0];
    // A country or region with several time zones opens its page, where all of them are listed.
    if (!zone || (h.kind !== 'city' && zones.length > 1)) return onCountry(h.country.code);
    const name = h.kind === 'city' ? h.city.name : h.kind === 'region' ? h.name : h.country.name;
    if (clocks.some((c) => c.name === name && c.zone === zone) || clocks.length >= MOST) return;
    save([...clocks, { name, code: h.country.code, zone }]);
  };
  // Every place on earth, by the time it is there now.
  const rows = React.useMemo(() => {
    const at = new Date(minute * 60_000);
    const known = new Map<string, number>();
    const by = new Map<number, { zone: string; places: LearnCountry[] }>();
    for (const c of countries)
      for (const z of c.zones) {
        let min = known.get(z);
        if (min == null) known.set(z, (min = zoneOffsetMinutes(at, z)));
        const r = by.get(min) ?? { zone: z, places: [] };
        by.set(min, r);
        if (!r.places.includes(c)) r.places.push(c);
      }
    return [...by].sort((a, b) => a[0] - b[0]);
  }, [countries, minute]);
  const time = (zone: string) => {
    const c = zoneClock(now, zone, hours);
    return `${c.hour}:${c.minute}${c.period ? ` ${c.period}` : ''}`;
  };
  const day = (zone: string) =>
    new Intl.DateTimeFormat('en', {
      timeZone: zone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(now);

  return (
    <Page
      title="World Clock"
      text="The time everywhere, right now or at any hour you choose. Daylight saving time is counted in."
      sources={['tzdb']}
      onBack={onBack}
    >
      <div
        aria-label="Day and night right now"
        className="mt-4 h-52 overflow-hidden rounded-2xl border border-border bg-[#030817] sm:h-72"
      >
        <WorldMap
          countries={countries}
          flat
          small
          style="satellite"
          layers={CLOCK_LAYERS}
          selected={null}
          onNo3d={ignore}
          onPick={(spot) => (spot.code ? onCountry(spot.code) : undefined)}
        />
      </div>
      <section className="mt-5 rounded-2xl border border-border bg-surface p-4 md:p-5">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <h2 className="text-h3 text-text">Compare places</h2>
            <p className="text-label font-normal text-text-muted">
              Your time: {time(mine)}, {day(mine)}
            </p>
          </div>
          <LearnSearch
            index={index}
            onOpen={add}
            onFocus={onSearch}
            ideas={false}
            placeholder="Add a city or country"
            className="w-full max-w-sm"
          />
          <div className="w-full max-w-xs">
            <label htmlFor="learn-shift" className="flex justify-between text-label text-text">
              {shift
                ? `${Math.abs(shift) / 60} h ${shift > 0 ? 'from now' : 'ago'}`
                : 'Now. Slide to look ahead'}
              {shift ? (
                <button
                  type="button"
                  onClick={() => setShift(0)}
                  className="flex items-center gap-1 text-meta text-accent"
                >
                  <RotateCcw className="size-3" aria-hidden /> Now
                </button>
              ) : null}
            </label>
            <input
              id="learn-shift"
              type="range"
              min={-1440}
              max={1440}
              step={30}
              value={shift}
              onChange={(e) => setShift(Number(e.target.value))}
              className="mt-2 w-full accent-accent"
            />
          </div>
        </div>
        {clocks.length ? (
          <ul data-testid="learn-clocks" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {clocks.map((c) => {
              const change = nextClockChange(now, c.zone);
              return (
                <li
                  key={`${c.name}${c.zone}`}
                  className="relative rounded-xl border border-border bg-surface-raised p-3"
                >
                  <span className="flex items-center gap-2 pr-8 text-label text-text">
                    <Flag code={c.code} className="w-7 rounded-sm" alt="" /> {c.name}
                  </span>
                  <span className="mt-2 block text-h2 tabular-nums text-text">{time(c.zone)}</span>
                  <span className="block text-meta font-normal text-text-muted">
                    {[day(c.zone), dayThere(now, c.zone, mine), zoneDifference(now, c.zone, mine)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <span className="block text-meta font-normal text-text-muted">
                    {isSummerTime(now, c.zone) ? 'Daylight saving time. ' : ''}
                    {change
                      ? `Clocks change on ${new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', timeZone: c.zone }).format(change.at)}.`
                      : ''}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${c.name}`}
                    onClick={() => save(clocks.filter((x) => x !== c))}
                    className="absolute right-1.5 top-1.5 flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-4 text-label font-normal text-text-muted">
            Add up to {MOST} places to see their clocks side by side. They stay on this device.
          </p>
        )}
      </section>
      <h2 className="mt-6 text-h2 text-text">Every time zone</h2>
      <ul
        data-testid="learn-zones"
        className="mt-3 divide-y divide-border rounded-2xl border border-border bg-surface"
      >
        {rows.map(([min, { zone, places }]) => (
          <li key={min} className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-5">
            <span className="w-36 shrink-0">
              <span className="block text-h3 tabular-nums text-text">{time(zone)}</span>
              <span className="block text-meta font-normal text-text-muted">
                {offsetText(min)} · {day(zone)}
              </span>
            </span>
            <span className="flex min-w-0 flex-wrap gap-1.5">
              {places.map((c) => (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => onCountry(c.code)}
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-label font-normal text-text hover:bg-surface-raised"
                >
                  <Flag code={c.code} className="w-5 rounded-[2px]" alt="" /> {c.name}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Page>
  );
}
