'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import {
  Building2, Globe, Landmark, Leaf, Map as MapIcon, Palette, ScrollText, Shuffle, Sparkles,
  UsersRound, Utensils,
} from 'lucide-react'; // prettier-ignore
import {
  GEO_LANDMARKS,
  LEARN_CONTINENTS,
  LEARN_MISSING,
  LEARN_SOURCES,
  isSummerTime,
  learnIntro,
  learnNumber,
  learnPaletteOf,
  learnPictureSource,
  learnRank,
  learnShort,
  learnStatus,
  learnThe,
  zoneClock,
  zoneOffsetMinutes,
  type LearnCountry,
  type LearnLanguage,
  type LearnShelf,
  type LearnSourceId,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { hoursShown } from '@/lib/calendy';
import { loadPictures, loadWorld, useLoaded, usePlace } from '@/lib/learning';
import { AnalogFace } from '../calendy/clock';
import { Flag, LandmarkArt } from '../brain/geo/geo-visuals';
import { Count, Reveal, Section, Shelf, Tabs, Tint, Waiting, Words } from './kit';
import { Out, ReportButton, Pic, SaveButton, ThingCard } from './library';
import { pickFinds } from './peek';
import { CountryCities, CountryRegions } from './regions';
import { ShelfPart } from './shelves';

/** The outline of a country's main part, from the same borders as the globe. */
export function Shape({
  code,
  mark,
  className,
}: {
  code: string;
  /** A light on this place, [lat, lon]. */
  mark?: [number, number];
  className?: string;
}) {
  const world = useLoaded(loadWorld).data;
  const s = world?.shapes.find((x) => x.code === code);
  if (!s) return null;
  let [w, so, e, n] = s.main;
  // Its main part and the islands close to it.
  const rings = s.rings.filter((r) => {
    const x = r[0]!;
    const y = r[1]!;
    return x >= s.main[0] - 3 && x <= s.main[2] + 3 && y >= s.main[1] - 3 && y <= s.main[3] + 3;
  });
  for (const r of rings)
    for (let i = 0; i < r.length; i += 2) {
      w = Math.min(w, r[i]!);
      e = Math.max(e, r[i]!);
      so = Math.min(so, r[i + 1]!);
      n = Math.max(n, r[i + 1]!);
    }
  const k = Math.cos((((so + n) / 2) * Math.PI) / 180);
  const pad = Math.max(n - so, (e - w) * k) * 0.04;
  const d = rings
    .map((r) => {
      let p = '';
      for (let i = 0; i < r.length; i += 2)
        p += `${i ? 'L' : 'M'}${(r[i]! * k).toFixed(3)} ${(-r[i + 1]!).toFixed(3)}`;
      return `${p}Z`;
    })
    .join('');
  return (
    <svg
      aria-hidden
      viewBox={`${w * k - pad} ${-n - pad} ${(e - w) * k + pad * 2} ${n - so + pad * 2}`}
      className={className}
    >
      <path
        d={d}
        fill="currentColor"
        fillOpacity=".22"
        fillRule="evenodd"
        stroke="currentColor"
        strokeOpacity=".85"
        strokeWidth="1.4"
        vectorEffect="non-scaling-stroke"
        className="lh-draw"
      />
      {mark ? (
        <>
          <circle
            cx={mark[1] * k}
            cy={-mark[0]}
            r={pad * 1.5}
            fill="var(--lh-bright)"
            opacity=".35"
            className="lh-star"
          />
          <circle
            cx={mark[1] * k}
            cy={-mark[0]}
            r={pad * 0.6}
            fill="var(--lh-bright)"
            stroke="#fff"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        </>
      ) : null}
    </svg>
  );
}

export function Card({
  title,
  source,
  children,
  className,
}: {
  title: string;
  source: LearnSourceId | LearnSourceId[];
  children: React.ReactNode;
  className?: string;
}) {
  const ids = Array.isArray(source) ? source : [source];
  return (
    <Reveal as="section" className={cn('lh-card p-5', className)}>
      <h2 className="text-h3 text-text">{title}</h2>
      <div className="mt-3">{children}</div>
      <p className="mt-4 text-meta font-normal text-text-subtle">
        Source: {ids.map((i) => LEARN_SOURCES[i].name).join(', ')}
      </p>
    </Reveal>
  );
}
export function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="divide-y divide-border">
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 py-2 text-label">
          <dt className="shrink-0 font-normal text-text-muted">{k}</dt>
          <dd
            className={cn('min-w-0 text-right', v ? 'text-text' : 'font-normal text-text-subtle')}
          >
            {v || LEARN_MISSING}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function LanguageList({ title, items }: { title: string; items: LearnLanguage[] }) {
  if (!items.length) return null;
  return (
    <div className="mb-3">
      <h3 className="text-label font-normal text-text-muted">{title}</h3>
      <ul className="mt-1.5 flex flex-wrap gap-2">
        {items.map((l) => (
          <li key={l.name} className="lh-soft rounded-full px-3 py-1 text-label text-text">
            {l.name}
            {l.share ? <span className="font-normal text-text-muted"> {l.share}%</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

const offset = (min: number) => {
  const a = Math.abs(min);
  return `UTC${min < 0 ? '−' : '+'}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, '0')}` : ''}`;
};
/** Zones that share the same time now are one row, so the United States shows 7 rows, not 29. */
export function Clocks({ zones }: { zones: string[] }) {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const rows = new Map<string, { min: number; summer: boolean; zones: string[] }>();
  for (const z of zones) {
    const min = zoneOffsetMinutes(now, z);
    const summer = isSummerTime(now, z);
    const k = `${min}${summer}`;
    const r = rows.get(k) ?? { min, summer, zones: [] };
    r.zones.push(z);
    rows.set(k, r);
  }
  if (!rows.size) return <p className="text-label font-normal text-text-subtle">{LEARN_MISSING}</p>;
  return (
    <ul className="divide-y divide-border">
      {[...rows.values()]
        .sort((a, b) => a.min - b.min)
        .map((r) => {
          const c = zoneClock(now, r.zones[0]!, hoursShown());
          const places = r.zones.map((z) => z.split('/').pop()!.replaceAll('_', ' '));
          return (
            <li
              key={`${r.min}${r.summer}`}
              className="flex items-center justify-between gap-4 py-2"
            >
              <span className="lh-fill size-12 shrink-0 rounded-full">
                <AnalogFace clock={c} className="size-full" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-label text-text">
                  {offset(r.min)}
                  {r.summer ? ', daylight saving time' : ''}
                </span>
                <span className="line-clamp-2 text-meta font-normal text-text-muted">
                  {places.join(', ')}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-body font-semibold tabular-nums text-text">
                  {c.hour}:{c.minute} {c.period}
                </span>
                <span className="block text-meta font-normal text-text-muted">
                  {new Intl.DateTimeFormat('en', {
                    timeZone: r.zones[0],
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  }).format(now)}
                </span>
              </span>
            </li>
          );
        })}
    </ul>
  );
}

/** The top of a country's or a city's page, in the colours it has on the globe. */
export function PlaceHero({
  q,
  flag,
  title,
  text,
  badge,
  intro,
  art,
  back,
  children,
}: {
  /** Whose picture lies behind. */
  q?: string;
  flag: string;
  title: string;
  text?: string;
  badge: string;
  intro: string;
  art: React.ReactNode;
  back: React.ReactNode;
  children: React.ReactNode;
}) {
  const made = useLoaded(loadPictures).data?.credits[q ?? ''];
  return (
    <header className="lh-hero rounded-3xl p-5 md:p-8">
      {q && made ? (
        <span className="absolute inset-0 -z-10">
          <Pic q={q} kind="page" className="size-full" />
          <span
            aria-hidden
            className="absolute inset-0 bg-[var(--lh-deep)]/75 lg:bg-transparent lg:bg-gradient-to-r lg:from-[var(--lh-deep)] lg:from-30% lg:via-[var(--lh-deep)]/85 lg:to-[var(--lh-deep)]/40"
          />
        </span>
      ) : (
        <span aria-hidden className="lh-hero-light" />
      )}
      <div className="flex flex-wrap items-center gap-2">{back}</div>
      <div className="mt-5 grid items-center gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <span className="lh-flag block w-36 shrink-0 md:w-44">
              <Flag code={flag} alt={`Flag of ${title}`} className="shadow-2xl" />
            </span>
            <div className="min-w-0">
              <h1 className="text-display text-white">
                <Words text={title} />
              </h1>
              {text ? <p className="mt-1 text-body text-white/90">{text}</p> : null}
              <p className="mt-2 inline-block rounded-full bg-white/15 px-3 py-1 text-label text-white">
                {badge}
              </p>
            </div>
          </div>
          <p className="mt-4 max-w-2xl text-body text-white/95">{intro}</p>
          <div className="mt-5 flex flex-wrap gap-2">{children}</div>
        </div>
        <div className="flex min-h-40 items-center justify-center">{art}</div>
      </div>
      {q && made ? (
        <p className="mt-4 text-right">
          <a
            href={learnPictureSource(made[2])}
            target="_blank"
            rel="noreferrer"
            className="inline-block max-w-full truncate rounded-lg bg-black/65 px-2 py-1 text-meta font-normal text-white hover:underline"
          >
            Photo: {made[0]}, {made[1]}
          </a>
        </p>
      ) : null}
    </header>
  );
}
export const HERO_BUTTON = 'border border-white/35 text-white hover:bg-white/15 hover:text-white';

export function BigFacts({ rows }: { rows: [string, React.ReactNode, string?][] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {rows.map(([k, v, note], i) => (
        <Reveal key={k} i={i} from="zoom" className="lh-card overflow-hidden p-4">
          <span aria-hidden className="lh-line absolute inset-x-0 top-0 h-1" />
          <dt className="text-label font-normal text-text-muted">{k}</dt>
          <dd
            className={cn(
              'mt-1 break-words',
              v ? 'text-h2 text-text' : 'text-label font-normal text-text-subtle',
            )}
          >
            {v || LEARN_MISSING}
          </dd>
          {note ? <dd className="mt-0.5 text-meta font-normal text-text-muted">{note}</dd> : null}
        </Reveal>
      ))}
    </dl>
  );
}

const TABS = [
  { id: 'overview', label: 'Overview', icon: <Sparkles aria-hidden /> },
  { id: 'regions', label: 'Regions and cities', icon: <MapIcon aria-hidden /> },
  { id: 'heritage', label: 'Landmarks', icon: <Landmark aria-hidden /> },
  { id: 'food', label: 'Food', icon: <Utensils aria-hidden /> },
  { id: 'culture', label: 'Culture', icon: <Palette aria-hidden /> },
  { id: 'nature', label: 'Nature', icon: <Leaf aria-hidden /> },
  { id: 'people', label: 'People', icon: <UsersRound aria-hidden /> },
  { id: 'history', label: 'History', icon: <ScrollText aria-hidden /> },
  { id: 'sources', label: 'Sources', icon: <Building2 aria-hidden /> },
] as const;
export type CountryTab = (typeof TABS)[number]['id'];
const PART: Partial<Record<CountryTab, [title: string, text: string]>> = {
  heritage: ['Landmarks and World Heritage', 'Best known first'],
  food: ['On the table', 'Dishes, drinks and spices that come from here'],
  culture: ['Traditions', 'Festivals, holidays, music, dance, clothing and crafts'],
  nature: [
    'Nature and wildlife',
    'Animals that live only here, mountains, rivers, lakes and parks',
  ],
  people: ['People born here', 'Within today’s borders. People from the past and their work.'],
  history: ['States of the past', 'States that had their capital in what is now this country'],
};
/** Not in any source we can check yet: said openly instead of guessed. */
const NOT_YET =
  'national emblem, national day, national animal, bird and flower, and international dialing prefix';

export function CountryPage({
  country: c,
  countries,
  byCode,
  back,
  tab: start = 'overview',
  onTab,
  onCountry,
  onMap,
  onSurprise,
  onContinent,
}: {
  country: LearnCountry;
  countries: LearnCountry[];
  byCode: Map<string, LearnCountry>;
  back: React.ReactNode;
  tab?: CountryTab;
  onTab: (t: CountryTab) => void;
  onCountry: (code: string) => void;
  onMap: (region?: string) => void;
  onSurprise: () => void;
  onContinent: (id: keyof typeof LEARN_CONTINENTS) => void;
}) {
  const nameOf = (x: string) => byCode.get(x)?.name;
  const areaRank = learnRank(countries, c, 'area');
  const popRank = learnRank(countries, c, 'pop');
  const place = usePlace(c.code);
  const capital = useLoaded(loadPictures).data?.capitals[c.code];
  const density = c.pop && c.area ? c.pop.v / c.area : null;
  const part = PART[start];
  const things = part ? (place.data?.shelves[start as LearnShelf] ?? []) : [];
  const s = place.data?.symbols;
  const finds = place.data ? pickFinds(place.data.shelves, 12) : [];
  const waiting = !place.data && !place.error;
  return (
    <Tint
      palette={learnPaletteOf(c.code)}
      data-testid="learn-country"
      className="lh-page mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6"
    >
      <PlaceHero
        q={capital}
        flag={c.code}
        title={c.name}
        text={[...new Set([c.official, c.native[0]?.name])]
          .filter((n) => n && n !== c.name)
          .join(' · ')}
        badge={learnStatus(c, nameOf)}
        intro={learnIntro(c, nameOf)}
        art={
          <Shape code={c.code} mark={c.capitals[0]?.at} className="max-h-64 w-full text-white" />
        }
        back={
          <>
            {back}
            {c.continents.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => onContinent(k)}
                className="rounded-full border border-white/35 px-3 py-1.5 text-label text-white hover:bg-white/15"
              >
                {LEARN_CONTINENTS[k].name}
              </button>
            ))}
          </>
        }
      >
        <Button
          size="sm"
          onClick={() => onMap()}
          className="bg-white text-[var(--lh-deep)] hover:bg-white/90"
        >
          <Globe aria-hidden /> See it on the globe
        </Button>
        <SaveButton onDark item={{ kind: 'country', id: c.code, name: c.name, cc: c.code }} />
        <Button size="sm" variant="ghost" onClick={onSurprise} className={HERO_BUTTON}>
          <Shuffle aria-hidden /> Surprise me
        </Button>
      </PlaceHero>

      <Tabs
        label={`About ${c.name}`}
        tabs={TABS as unknown as { id: CountryTab; label: string; icon: React.ReactNode }[]}
        value={start}
        onChange={onTab}
        className="sticky top-0 z-20 bg-bg/90 backdrop-blur"
      />

      <div key={start} className="lh-page space-y-5">
        {start === 'overview' ? (
          <>
            <BigFacts
              rows={[
                [
                  c.capitals.length > 1 ? 'Capitals' : 'Capital',
                  c.capitals.map((x) => x.name).join(', '),
                  c.capitals.find((x) => x.note)?.note,
                ],
                [
                  'People',
                  c.pop ? <Count value={c.pop.v} show={learnShort} /> : '',
                  c.pop ? `${c.pop.y}${popRank ? `, number ${popRank} among countries` : ''}` : '',
                ],
                [
                  'Area',
                  c.area ? <Count value={c.area} show={(n) => `${learnShort(n)} km²`} /> : '',
                  areaRank ? `Number ${areaRank} among countries` : '',
                ],
                [
                  'GDP',
                  c.gdp ? <Count value={c.gdp.v} show={(n) => `$${learnShort(n)}`} /> : '',
                  c.gdp ? `${c.gdp.y}, current US dollars` : '',
                ],
              ]}
            />
            {waiting ? (
              <Waiting className="h-60" />
            ) : finds.length ? (
              <Section title={`Discover ${learnThe(c.name)}`}>
                <Shelf label={`Things to discover in ${c.name}`}>
                  {finds.map(([t, shelf]) => (
                    <li key={t.q} className="flex w-56">
                      <ThingCard t={t} shelf={shelf} />
                    </li>
                  ))}
                </Shelf>
              </Section>
            ) : null}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="At a glance" source={['countries', 'countrycoder', 'wikidata']}>
                <Rows
                  rows={[
                    ['Official name', c.official],
                    ['Government', s?.government.join(', ').replace(/^./, (x) => x.toUpperCase())],
                    ['National motto', s?.motto.join(' · ')],
                    ['National anthem', s?.anthem.join(' · ')],
                    ...(c.status === 'un'
                      ? ([['In the United Nations since', s?.un]] as [string, React.ReactNode][])
                      : []),
                    ['Region', c.sub],
                    [
                      'People per km²',
                      density ? (density < 10 ? density.toFixed(1) : learnNumber(density)) : '',
                    ],
                    ['Calling code', c.call.join(', ')],
                    ['ISO codes', [c.code, c.a3, c.num].filter(Boolean).join(' · ')],
                    ['Internet domain', c.tld],
                    ['Drives on the', c.drive],
                    ['Coast', c.landlocked ? 'None, landlocked' : 'Yes'],
                  ]}
                />
              </Card>
              <div className="space-y-4">
                <Card title="Time now" source="tzdb">
                  <Clocks zones={c.zones} />
                </Card>
                <Card title="Currency" source={['cldr', 'sampconnect']}>
                  <Money c={c} countries={countries} />
                </Card>
              </div>
              <Card title="Languages" source={['cldr', 'constitution']}>
                {c.langs.official.length || c.langs.regional.length || c.langs.spoken.length ? (
                  <>
                    <LanguageList title="Official" items={c.langs.official} />
                    <LanguageList
                      title="Also recognized, in some regions or uses"
                      items={c.langs.regional}
                    />
                    <LanguageList title="Widely spoken" items={c.langs.spoken} />
                    <p className="text-meta font-normal text-text-muted">
                      Percentages are estimates of how many people use a language. Many people use
                      more than one.
                    </p>
                  </>
                ) : (
                  <Missing />
                )}
              </Card>
              <Card title="Neighbours" source="sampconnect">
                {c.borders.length ? (
                  <ul className="flex flex-wrap gap-2">
                    {c.borders.map((b) => {
                      const n = byCode.get(b);
                      return n ? (
                        <li key={b}>
                          <button
                            type="button"
                            onClick={() => onCountry(b)}
                            className="flex items-center gap-2 rounded-xl border border-border bg-surface-raised px-3 py-2 text-label text-text hover:border-border-strong"
                          >
                            <Flag code={b} className="w-7 rounded-sm" alt="" /> {n.name}
                          </button>
                        </li>
                      ) : null;
                    })}
                  </ul>
                ) : (
                  <p className="text-label font-normal text-text-muted">No land borders.</p>
                )}
              </Card>
            </div>
          </>
        ) : start === 'regions' ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card
              title="Regions"
              source={['iso', 'cldr', 'geoboundaries', 'naturalearth']}
              className="lg:col-span-2"
            >
              <CountryRegions key={c.code} code={c.code} name={c.name} onPick={onMap} />
            </Card>
            <Card title="Largest urban areas" source="naturalearth">
              {c.cities.length ? (
                <>
                  <ol className="space-y-3">
                    {c.cities.map((x, i) => (
                      <li key={x.name} className="text-label">
                        <span className="flex justify-between gap-3">
                          <span className="truncate text-text">{x.name}</span>
                          <span className="shrink-0 font-normal tabular-nums text-text-muted">
                            {learnNumber(x.pop)}
                          </span>
                        </span>
                        <span
                          aria-hidden
                          className="lh-line lh-grow mt-1 block h-2 rounded-full"
                          style={
                            {
                              width: `${Math.max(2, (x.pop / c.cities[0]!.pop) * 100)}%`,
                              '--i': i,
                            } as React.CSSProperties
                          }
                        />
                      </li>
                    ))}
                  </ol>
                  <p className="mt-3 text-meta font-normal text-text-muted">
                    Estimated people in the whole urban area. The source doesn’t state a year.
                  </p>
                </>
              ) : (
                <Missing />
              )}
            </Card>
            <Card title="Cities and towns" source="geonames">
              <CountryCities key={c.code} code={c.code} />
            </Card>
          </div>
        ) : part ? (
          <Section title={part[0]} text={part[1]}>
            {start === 'heritage' ? <Marks code={c.code} /> : null}
            {waiting ? (
              <Waiting className="h-72" />
            ) : place.error ? (
              <StateView
                state="error"
                title="This part could not be loaded"
                description="Check your connection and try again."
                action={<Button onClick={place.retry}>Try again</Button>}
              />
            ) : things.length ? (
              <div className="space-y-5">
                <ShelfPart
                  key={c.code}
                  shelf={start as Exclude<LearnShelf, 'space' | 'science'>}
                  list={things}
                />
                <p className="text-meta font-normal text-text-subtle">
                  Source: Wikidata (CC0), Wikimedia Commons. Checked{' '}
                  {LEARN_SOURCES.wikidata.checked}. It isn’t a full list.
                </p>
              </div>
            ) : (
              <StateView
                state="empty"
                title={LEARN_MISSING}
                description={`Our sources don’t name anything here for ${learnThe(c.name)} yet.`}
              />
            )}
          </Section>
        ) : (
          <SourceList c={c} />
        )}
      </div>
    </Tint>
  );
}

const Missing = () => <p className="text-label font-normal text-text-subtle">{LEARN_MISSING}</p>;
export function Money({ c, countries }: { c: LearnCountry; countries: LearnCountry[] }) {
  if (!c.cur.length) return <Missing />;
  return (
    <ul className="space-y-3">
      {c.cur.map((x) => {
        const n = countries.filter(
          (o) => o.code !== c.code && o.cur.some((y) => y.code === x.code),
        ).length;
        return (
          <li key={x.code} className="flex items-center gap-4">
            <span className="lh-fill flex h-14 min-w-14 items-center justify-center rounded-full px-3 text-h2 shadow-md ring-2 ring-[var(--lh-bright)]/60">
              {x.symbol ?? x.code}
            </span>
            <span>
              <span className="block text-body font-semibold text-text">{x.name}</span>
              <span className="block text-label font-normal text-text-muted">
                Code {x.code}.{' '}
                {n ? `Also used in ${n} other ${n === 1 ? 'place' : 'places'}.` : 'Used only here.'}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
function Marks({ code }: { code: string }) {
  const marks = GEO_LANDMARKS.filter((m) => m.country === code);
  if (!marks.length) return null;
  return (
    <ul className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {marks.map((m, i) => (
        <Reveal as="li" key={m.id} i={i} className="lh-card overflow-hidden">
          <LandmarkArt id={m.id} className="rounded-none shadow-none ring-0" />
          <p className="px-4 pt-3 text-label text-text">
            {m.name}, {m.place}
          </p>
          <p className="px-4 pb-4 text-label font-normal text-text-muted">
            {m.fact} {inConnect('Illustration drawn for SampConnect.')}
          </p>
        </Reveal>
      ))}
    </ul>
  );
}
function SourceList({ c }: { c: LearnCountry }) {
  const used: LearnSourceId[] = [
    'countries', 'cldr', 'tzdb', 'sampconnect', 'naturalearth', 'countrycoder', 'flags', 'iso',
    'geoboundaries', 'geonames', 'wikidata', 'commons',
    ...(c.pop?.src === 'worldbank' || c.gdp ? (['worldbank'] as const) : []),
  ]; // prettier-ignore
  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <section className="lh-card p-5">
        <h2 className="text-h3 text-text">Where these facts come from</h2>
        <ul className="mt-3 divide-y divide-border">
          {used.map((id) => {
            const s = LEARN_SOURCES[id];
            return (
              <li key={id} className="py-2.5 text-label font-normal text-text-muted">
                <span className="text-text">
                  {s.url ? <Out href={s.url}>{s.name}</Out> : s.name}
                </span>
                <span className="block">{s.gives}.</span>
                <span className="block text-meta font-normal">
                  {s.licence}. Checked {s.checked}.
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="rounded-2xl border border-dashed border-border-strong p-5">
        <h2 className="text-h3 text-text">{LEARN_MISSING}</h2>
        <p className="mt-2 text-label font-normal text-text-muted">
          We only show facts we can trace to a source. Still to come for {learnThe(c.name)}:{' '}
          {NOT_YET}.
        </p>
        <div className="mt-3">
          <ReportButton about={c.name} item={`country:${c.code}`} />
        </div>
      </section>
    </div>
  );
}
