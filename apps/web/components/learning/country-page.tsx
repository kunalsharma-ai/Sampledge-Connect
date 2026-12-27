'use client';
import * as React from 'react';
import { ArrowLeft, ExternalLink, Globe, Shuffle } from 'lucide-react';
import {
  GEO_LANDMARKS,
  LEARN_CONTINENTS,
  LEARN_MISSING,
  LEARN_SOURCES,
  isSummerTime,
  learnIntro,
  learnNumber,
  learnRank,
  learnShort,
  learnStatus,
  zoneClock,
  zoneOffsetMinutes,
  type LearnCountry,
  type LearnLanguage,
  type LearnSourceId,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { loadWorld, useLoaded } from '@/lib/learning';
import { Flag, LandmarkArt } from '../brain/geo/geo-visuals';
import { CountryCities, CountryRegions } from './regions';

/** The outline of a country's main part, from the same borders as the globe. */
function Shape({ code, className }: { code: string; className?: string }) {
  const world = useLoaded(loadWorld).data;
  const s = world?.shapes.find((x) => x.code === code);
  if (!s) return null;
  const [w, so, e, n] = s.main;
  const k = Math.cos((((so + n) / 2) * Math.PI) / 180);
  const pad = Math.max(n - so, (e - w) * k) * 0.04;
  const d = s.rings
    .filter((r) => {
      const x = r[0]!;
      const y = r[1]!;
      return x >= w - 3 && x <= e + 3 && y >= so - 3 && y <= n + 3;
    })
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
      <path d={d} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

function Card({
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
    <section className={cn('rounded-2xl border border-border bg-surface p-5', className)}>
      <h2 className="text-h3 text-text">{title}</h2>
      <div className="mt-3">{children}</div>
      <p className="mt-4 text-meta font-normal text-text-subtle">
        Source: {ids.map((i) => LEARN_SOURCES[i].name).join(', ')}
      </p>
    </section>
  );
}
function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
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
function LanguageList({ title, items }: { title: string; items: LearnLanguage[] }) {
  if (!items.length) return null;
  return (
    <div className="mb-3">
      <h3 className="text-label font-normal text-text-muted">{title}</h3>
      <ul className="mt-1.5 flex flex-wrap gap-2">
        {items.map((l) => (
          <li
            key={l.name}
            className="rounded-full bg-surface-raised px-3 py-1 text-label text-text"
          >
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
function Clocks({ zones }: { zones: string[] }) {
  const [now, setNow] = React.useState(() => new Date());
  React.useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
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
          const c = zoneClock(now, r.zones[0]!, '12');
          const places = r.zones.map((z) => z.split('/').pop()!.replaceAll('_', ' '));
          return (
            <li
              key={`${r.min}${r.summer}`}
              className="flex items-center justify-between gap-4 py-2"
            >
              <span className="min-w-0">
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

/** Not in any source we can check yet: said openly instead of guessed. */
const NOT_YET = [
  'National emblem',
  'National anthem',
  'National day',
  'Government type',
  'National animal, bird and flower',
  'International dialing prefix',
];

export function CountryPage({
  country: c,
  countries,
  byCode,
  onBack,
  onCountry,
  onMap,
  onSurprise,
  onContinent,
}: {
  country: LearnCountry;
  countries: LearnCountry[];
  byCode: Map<string, LearnCountry>;
  onBack: () => void;
  onCountry: (code: string) => void;
  onMap: (region?: string) => void;
  onSurprise: () => void;
  onContinent: (id: keyof typeof LEARN_CONTINENTS) => void;
}) {
  const nameOf = (x: string) => byCode.get(x)?.name;
  const areaRank = learnRank(countries, c, 'area');
  const popRank = learnRank(countries, c, 'pop');
  const marks = GEO_LANDMARKS.filter((m) => m.country === c.code);
  const top = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    top.current?.scrollIntoView?.({ block: 'start' });
  }, [c.code]);
  const used = new Set<LearnSourceId>([
    'countries',
    'cldr',
    'tzdb',
    'sampconnect',
    'naturalearth',
    'countrycoder',
    'flags',
    'iso',
    'geoboundaries',
    'geonames',
  ]);
  if (c.pop?.src === 'worldbank' || c.gdp) used.add('worldbank');
  const people = c.pop ? `${c.pop.y}${popRank ? `, number ${popRank} among countries` : ''}` : '';
  const density = c.pop && c.area ? c.pop.v / c.area : null;

  return (
    <article ref={top} data-testid="learn-country" className="mx-auto w-full max-w-6xl p-4 md:p-6">
      <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0a1a4f] via-[#143a9c] to-[#1d7fd1] p-5 text-white md:p-8">
        <Shape
          code={c.code}
          className="pointer-events-none absolute -right-4 top-1/2 h-[118%] max-w-[60%] -translate-y-1/2 text-white/[0.13]"
        />
        <div className="relative flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            onClick={onBack}
            className="text-white hover:bg-white/15 hover:text-white"
          >
            <ArrowLeft aria-hidden /> Back
          </Button>
          {c.continents.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => onContinent(k)}
              className="rounded-full border border-white/35 px-3 py-1 text-label text-white hover:bg-white/15"
            >
              {LEARN_CONTINENTS[k].name}
            </button>
          ))}
        </div>
        <div className="relative mt-5 flex flex-col gap-5 md:flex-row md:items-center">
          <Flag
            code={c.code}
            alt={`Flag of ${c.name}`}
            className="w-36 shrink-0 shadow-xl md:w-48"
          />
          <div className="min-w-0">
            <h1 className="text-display text-white">{c.name}</h1>
            <p className="mt-1 text-body text-sky-100">
              {[...new Set([c.official, c.native[0]?.name])]
                .filter((n) => n && n !== c.name)
                .join(' · ')}
            </p>
            <p className="mt-2 inline-block rounded-full bg-white/15 px-3 py-1 text-label text-white">
              {learnStatus(c, nameOf)}
            </p>
            <p className="mt-3 max-w-2xl text-body text-sky-50">{learnIntro(c, nameOf)}</p>
          </div>
        </div>
        <div className="relative mt-5 flex flex-wrap gap-2">
          <Button onClick={() => onMap()} className="bg-white text-[#0a1a4f] hover:bg-sky-100">
            <Globe aria-hidden /> See it on the globe
          </Button>
          <Button
            variant="ghost"
            onClick={onSurprise}
            className="text-white hover:bg-white/15 hover:text-white"
          >
            <Shuffle aria-hidden /> Surprise me
          </Button>
        </div>
      </header>

      <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            [
              'Capital',
              c.capitals.map((x) => x.name).join(', '),
              c.capitals.find((x) => x.note)?.note ?? '',
            ],
            ['People', c.pop ? learnShort(c.pop.v) : '', people],
            [
              'Area',
              c.area ? `${learnShort(c.area)} km²` : '',
              areaRank ? `Number ${areaRank} among countries` : '',
            ],
            [
              'GDP',
              c.gdp ? `$${learnShort(c.gdp.v)}` : '',
              c.gdp ? `${c.gdp.y}, current US dollars` : '',
            ],
          ] as const
        ).map(([k, v, note]) => (
          <div key={k} className="rounded-2xl border border-border bg-surface p-4">
            <dt className="text-label font-normal text-text-muted">{k}</dt>
            <dd
              className={cn(
                'mt-1',
                v ? 'text-h3 text-text' : 'text-label font-normal text-text-subtle',
              )}
            >
              {v || LEARN_MISSING}
            </dd>
            {note ? <dd className="mt-0.5 text-meta font-normal text-text-muted">{note}</dd> : null}
          </div>
        ))}
      </dl>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="At a glance" source={['countries', 'countrycoder']}>
          <Rows
            rows={[
              ['Official name', c.official],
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
        <Card title="Time now" source="tzdb">
          <Clocks zones={c.zones} />
        </Card>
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
                Percentages are estimates of how many people use a language. Many people use more
                than one.
              </p>
            </>
          ) : (
            <p className="text-label font-normal text-text-subtle">{LEARN_MISSING}</p>
          )}
        </Card>
        <Card title="Currency" source={['cldr', 'sampconnect']}>
          {c.cur.length ? (
            <ul className="space-y-3">
              {c.cur.map((x) => (
                <li key={x.code} className="flex items-center gap-4">
                  <span className="flex h-14 min-w-14 items-center justify-center rounded-2xl bg-accent-soft px-3 text-h2 text-accent">
                    {x.symbol ?? x.code}
                  </span>
                  <span>
                    <span className="block text-body font-semibold text-text">{x.name}</span>
                    <span className="block text-label font-normal text-text-muted">
                      Code {x.code}. Also used in{' '}
                      {(() => {
                        const n = countries.filter(
                          (o) => o.code !== c.code && o.cur.some((y) => y.code === x.code),
                        ).length;
                        return n ? `${n} other ${n === 1 ? 'place' : 'places'}` : 'no other place';
                      })()}
                      .
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-label font-normal text-text-subtle">{LEARN_MISSING}</p>
          )}
        </Card>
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
              <ol className="space-y-2">
                {c.cities.map((x) => (
                  <li key={x.name} className="text-label">
                    <span className="flex justify-between gap-3">
                      <span className="truncate text-text">{x.name}</span>
                      <span className="shrink-0 font-normal tabular-nums text-text-muted">
                        {learnNumber(x.pop)}
                      </span>
                    </span>
                    <span
                      aria-hidden
                      className="mt-1 block h-1.5 rounded-full bg-accent"
                      style={{ width: `${Math.max(2, (x.pop / c.cities[0]!.pop) * 100)}%` }}
                    />
                  </li>
                ))}
              </ol>
              <p className="mt-3 text-meta font-normal text-text-muted">
                Estimated people in the whole urban area. The source doesn’t state a year.
              </p>
            </>
          ) : (
            <p className="text-label font-normal text-text-subtle">{LEARN_MISSING}</p>
          )}
        </Card>
        <Card title="Cities and towns" source="geonames">
          <CountryCities key={c.code} code={c.code} />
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
        {marks.length ? (
          <Card title="Landmarks" source="sampconnect" className="lg:col-span-2">
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {marks.map((m) => (
                <li key={m.id}>
                  <LandmarkArt id={m.id} />
                  <p className="mt-2 text-label text-text">
                    {m.name}, {m.place}
                  </p>
                  <p className="text-label font-normal text-text-muted">{m.fact}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-meta font-normal text-text-muted">
              Illustrations drawn for SampConnect.
            </p>
          </Card>
        ) : null}
        <section className="rounded-2xl border border-dashed border-border-strong p-5">
          <h2 className="text-h3 text-text">{LEARN_MISSING}</h2>
          <p className="mt-2 text-label font-normal text-text-muted">
            We only show facts we can trace to a source. Still to come for {c.name}:{' '}
            {NOT_YET.join(', ').toLowerCase()}, culture, food and history.
          </p>
        </section>
        <section className="rounded-2xl border border-border p-5">
          <h2 className="text-h3 text-text">Sources</h2>
          <ul className="mt-2 space-y-1.5">
            {[...used].map((id) => {
              const s = LEARN_SOURCES[id];
              return (
                <li key={id} className="text-meta font-normal text-text-muted">
                  {s.url ? (
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-text underline"
                    >
                      {s.name} <ExternalLink className="size-3" aria-hidden />
                    </a>
                  ) : (
                    <span className="text-text">{s.name}</span>
                  )}{' '}
                  {s.licence}. Checked {s.checked}.
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </article>
  );
}
