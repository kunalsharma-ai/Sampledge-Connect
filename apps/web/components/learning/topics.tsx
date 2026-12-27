'use client';
import * as React from 'react';
import { ArrowLeftRight, RotateCcw, X } from 'lucide-react';
import {
  LEARN_MISSING,
  dayThere,
  isSummerTime,
  learnNorm,
  learnShort,
  nextClockChange,
  zoneClock,
  zoneDifference,
  zoneOffsetMinutes,
  type LearnCountry,
  type LearnHit,
  type LearnIndex,
} from '@sampledge/contracts';
import { Input, StateView, cn } from '@sampledge/ui';
import { calendarFormat, hoursShown, useNow } from '@/lib/calendy';
import { AnalogFace } from '../calendy/clock';
import { Flag } from '../brain/geo/geo-visuals';
import { sunIsUp } from './city-page';
import { START_LAYERS } from './explorer';
import { LearnPage, Reveal, Section } from './kit';
import { LearnSearch } from './learn-ui';
import { More, SELECT, Sources } from './shelves';
import { WorldMap } from './world-map';

/**
 * Languages, Currency and World Clock (docs/learning-hub.md → Topics): the country records read
 * from the other side, so every country is in them by the same rule.
 */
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
  const label = kind === 'languages' ? 'Find a language or country' : 'Find a currency or country';
  const what =
    kind === 'languages' ? (one ? 'language' : 'languages') : one ? 'currency' : 'currencies';
  return (
    <LearnPage
      category={kind}
      onBack={onBack}
      text={
        kind === 'languages'
          ? 'Where each language is official, recognized or widely spoken. Percentages are estimates of how many people there use it.'
          : 'Every currency in use, its sign and the places that pay with it.'
      }
      tools={
        <div className="flex flex-wrap gap-2">
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={label}
            aria-label={label}
            className="h-11 w-full max-w-64 rounded-xl"
          />
          <select
            aria-label="Sort by"
            className={SELECT}
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
          >
            <option value="count">Most places first</option>
            <option value="name">Name, A to Z</option>
          </select>
        </div>
      }
    >
      {word ? null : kind === 'languages' ? (
        <Section
          title="Languages that travel far"
          text="The larger the circle, the more countries and territories use it"
        >
          <Bubbles list={all} onPick={(t) => setQ(t.name)} />
        </Section>
      ) : (
        <Section
          title="Compare two currencies"
          text="Who uses them, and where. We don’t show exchange rates: they change by the minute and we have no checked live source for them."
        >
          <Compare list={all} onCountry={onCountry} />
        </Section>
      )}
      <Section title={`${list.length} ${what}`}>
        {list.length ? (
          <More list={list} step={30}>
            {(shown) => (
              <ul data-testid="learn-topics" className="grid items-start gap-3 md:grid-cols-2">
                {shown.map((t, i) => (
                  <Reveal as="li" key={t.id} i={i % 2}>
                    <TopicCard topic={t} open={one} onCountry={onCountry} />
                  </Reveal>
                ))}
              </ul>
            )}
          </More>
        ) : (
          <StateView state="empty" title="Nothing matches" description="Try another name." />
        )}
      </Section>
      <Sources ids={kind === 'languages' ? ['cldr', 'constitution'] : ['cldr', 'sampconnect']} />
    </LearnPage>
  );
}

function Bubbles({ list, onPick }: { list: Topic[]; onPick: (t: Topic) => void }) {
  const top = [...list].sort((a, b) => b.count - a.count).slice(0, 22);
  // Large ones in the middle, small ones round them.
  const order = top.reduce<Topic[]>((l, t, i) => (i % 2 ? [...l, t] : [t, ...l]), []);
  return (
    <ul className="lh-hero flex flex-wrap items-center justify-center gap-2.5 rounded-3xl p-5">
      {order.map((t, i) => {
        const size = 62 + Math.sqrt(t.count / top[0]!.count) * 88;
        return (
          <Reveal as="li" key={t.id} i={i % 9} from="zoom">
            <button
              type="button"
              onClick={() => onPick(t)}
              className="flex flex-col items-center justify-center rounded-full border border-white/30 bg-white/12 p-1 text-center text-white transition-transform hover:scale-105 hover:bg-white/25"
              style={{ width: size, height: size }}
            >
              <span className="max-w-full truncate text-label">{t.name}</span>
              <span className="text-meta font-normal tabular-nums">{t.count}</span>
            </button>
          </Reveal>
        );
      })}
    </ul>
  );
}

function Compare({ list, onCountry }: { list: Topic[]; onCountry: (code: string) => void }) {
  const names = [...list].sort((a, b) => a.name.localeCompare(b.name));
  const [pair, setPair] = React.useState(() => {
    const top = [...list].sort((a, b) => b.count - a.count);
    return [top[0]!.id, top[1]!.id];
  });
  const most = Math.max(...pair.map((id) => list.find((t) => t.id === id)!.count));
  return (
    <div className="relative grid gap-4 md:grid-cols-2" data-testid="learn-compare">
      {pair.map((id, side) => {
        const t = list.find((x) => x.id === id)!;
        const at = [...t.uses[0]!.places].sort(byPeople);
        const people = at.reduce((n, p) => n + (p.c.pop?.v ?? 0), 0);
        return (
          <div key={side} className="lh-hero rounded-3xl p-5">
            <select
              aria-label={side ? 'Second currency' : 'First currency'}
              value={id}
              onChange={(e) => setPair((p) => p.map((x, i) => (i === side ? e.target.value : x)))}
              className={cn(SELECT, 'w-full')}
            >
              {names.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name} ({n.id})
                </option>
              ))}
            </select>
            <div className="mt-5 flex items-center gap-4">
              <span
                key={id}
                className="lh-pop flex size-24 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#fde68a] to-[#b7791f] px-1 text-h1 text-[#422006] shadow-xl ring-4 ring-[#fcd34d]/50"
              >
                {t.sign}
              </span>
              <dl className="min-w-0 flex-1 space-y-1 text-label">
                {(
                  [
                    ['Code', t.id],
                    ['Used in', `${t.count} ${t.count === 1 ? 'place' : 'places'}`],
                    ['People living there', people ? `about ${learnShort(people)}` : LEARN_MISSING],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="font-normal text-white/80">{k}</dt>
                    <dd className="text-right text-white">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <span aria-hidden className="mt-4 block h-2.5 rounded-full bg-white/15">
              <span
                className="block h-full rounded-full bg-[var(--lh-bright)] transition-[width] duration-700"
                style={{ width: `${Math.max(2, (t.count / most) * 100)}%` }}
              />
            </span>
            <ul className="mt-4 flex flex-wrap gap-2">
              {at.slice(0, 10).map(({ c }) => (
                <li key={c.code}>
                  <button
                    type="button"
                    onClick={() => onCountry(c.code)}
                    aria-label={c.name}
                    title={c.name}
                    className="block rounded-sm ring-white hover:ring-2"
                  >
                    <Flag code={c.code} className="w-10 rounded-sm" alt="" />
                  </button>
                </li>
              ))}
              {at.length > 10 ? (
                <li className="self-center text-label font-normal text-white/85">
                  and {at.length - 10} more
                </li>
              ) : null}
            </ul>
          </div>
        );
      })}
      <button
        type="button"
        aria-label="Swap the two currencies"
        onClick={() => setPair(([a, b]) => [b!, a!])}
        className="lh-fill absolute left-1/2 top-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full shadow-xl ring-4 ring-bg"
      >
        <ArrowLeftRight aria-hidden className="size-5 max-md:rotate-90" />
      </button>
    </div>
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
      className="lh-card"
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl p-4 hover:bg-surface-raised">
        {t.sign ? (
          <span className="flex h-12 min-w-12 items-center justify-center rounded-full lh-fill px-2 text-h3">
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
  /** For the sun; places added before this was kept have none. */
  at?: [number, number];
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
    const at = h.kind === 'city' ? h.city.at : h.country.capitals[0]?.at;
    save([...clocks, { name, code: h.country.code, zone, ...(at ? { at } : {}) }]);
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

  const [open, setOpen] = React.useState<Set<number>>(new Set());
  const local = zoneClock(now, mine, hours);
  return (
    <LearnPage
      category="time"
      onBack={onBack}
      text="The time everywhere, right now or at any hour you choose. Daylight saving time is counted in."
      art={
        <div className="flex items-center justify-center gap-5">
          <AnalogFace clock={local} numerals className="size-40 shrink-0 md:size-48" />
          <div>
            <p className="text-label font-normal text-white/85">Your time</p>
            <p className="text-h1 tabular-nums text-white">{time(mine)}</p>
            <p className="text-label font-normal text-white/85">{day(mine)}</p>
          </div>
        </div>
      }
    >
      <div
        aria-label="Day and night right now"
        className="h-52 overflow-hidden rounded-3xl border border-border bg-[#030817] sm:h-80"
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
      <Section
        title="Compare places"
        text={`Add up to ${MOST} places. They stay on this device.`}
        action={
          <LearnSearch
            index={index}
            onOpen={add}
            onFocus={onSearch}
            ideas={false}
            placeholder="Add a city or country"
            className="w-full sm:w-80"
          />
        }
      >
        <div className="lh-card mb-4 p-4">
          <label htmlFor="learn-shift" className="flex justify-between text-label text-text">
            {shift
              ? `${Math.abs(shift) / 60} h ${shift > 0 ? 'from now' : 'ago'}`
              : 'Now. Slide to look ahead or back.'}
            {shift ? (
              <button
                type="button"
                onClick={() => setShift(0)}
                className="lh-text flex items-center gap-1 text-label"
              >
                <RotateCcw className="size-3.5" aria-hidden /> Now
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
            className="mt-2 h-8 w-full accent-[var(--lh-accent)]"
          />
        </div>
        {clocks.length ? (
          <ul data-testid="learn-clocks" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {clocks.map((c) => {
              const change = nextClockChange(now, c.zone);
              const up = c.at ? sunIsUp(c.at, now) : null;
              return (
                <li
                  key={`${c.name}${c.zone}`}
                  className={cn(
                    'lh-pop relative overflow-hidden rounded-3xl p-4 text-center text-white',
                    up === null
                      ? 'lh-fill'
                      : up
                        ? 'bg-gradient-to-b from-[#0b5fa5] to-[#1f6f8b]'
                        : 'bg-gradient-to-b from-[#070b24] to-[#27235f]',
                  )}
                >
                  <span className="flex items-center justify-center gap-2 px-8 text-label">
                    <Flag code={c.code} className="w-7 shrink-0 rounded-sm" alt="" />
                    <span className="min-w-0 truncate">{c.name}</span>
                  </span>
                  <AnalogFace
                    clock={zoneClock(now, c.zone, hours)}
                    className="mx-auto mt-3 size-32"
                  />
                  <span className="mt-2 block text-h2 tabular-nums">{time(c.zone)}</span>
                  <span className="block text-meta font-normal text-white/90">
                    {[day(c.zone), dayThere(now, c.zone, mine), zoneDifference(now, c.zone, mine)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <span className="block text-meta font-normal text-white/90">
                    {[
                      up === null ? '' : up ? 'Sun is up.' : 'Sun is down.',
                      isSummerTime(now, c.zone) ? 'Daylight saving time.' : '',
                      change
                        ? `Clocks change on ${new Intl.DateTimeFormat('en', { day: 'numeric', month: 'long', timeZone: c.zone }).format(change.at)}.`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${c.name}`}
                    onClick={() => save(clocks.filter((x) => x !== c))}
                    className="absolute right-2 top-2 flex size-9 items-center justify-center rounded-full text-white hover:bg-white/20"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-2xl border border-dashed border-border-strong p-5 text-label font-normal text-text-muted">
            No places yet. Search above to add the first one.
          </p>
        )}
      </Section>
      <Section title="Every time zone" text="From the first place to see a new day to the last">
        <ul data-testid="learn-zones" className="lh-card divide-y divide-border overflow-hidden">
          {[...rows].reverse().map(([min, { zone, places }]) => {
            const c = zoneClock(now, zone, '24');
            const h = Number(c.hour) + Number(c.minute) / 60;
            return (
              <li key={min} className="flex flex-col gap-2 p-4 sm:flex-row sm:gap-5">
                <span className="w-40 shrink-0">
                  <span className="block text-h3 tabular-nums text-text">{time(zone)}</span>
                  <span className="block text-meta font-normal text-text-muted">
                    {offsetText(min)} · {day(zone)}
                  </span>
                  <span
                    aria-hidden
                    className="relative mt-2 block h-1.5 rounded-full bg-gradient-to-r from-[#27235f] via-[#fbbf24] to-[#27235f]"
                  >
                    <span
                      className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-text"
                      style={{ left: `${(h / 24) * 100}%` }}
                    />
                  </span>
                </span>
                <span className="flex min-w-0 flex-wrap content-start gap-1.5">
                  {(open.has(min) ? places : places.slice(0, 14)).map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => onCountry(c.code)}
                      className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-label font-normal text-text hover:bg-surface-raised"
                    >
                      <Flag code={c.code} className="w-5 rounded-[2px]" alt="" /> {c.name}
                    </button>
                  ))}
                  {places.length > 14 && !open.has(min) ? (
                    <button
                      type="button"
                      onClick={() => setOpen(new Set(open).add(min))}
                      className="lh-text rounded-lg px-2 py-1 text-label hover:bg-surface-raised"
                    >
                      {places.length - 14} more
                    </button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      </Section>
      <Sources ids={['tzdb']} />
    </LearnPage>
  );
}
