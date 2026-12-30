'use client';
import * as React from 'react';
import {
  LEARN_CONTINENTS,
  LEARN_SOURCES,
  learnNorm,
  learnNumber,
  type LearnContinent,
  type LearnCountry,
  type LearnCoverage,
  type LearnShelf,
} from '@sampledge/contracts';
import { Button, Input, StateView, cn } from '@sampledge/ui';
import { loadCountries, loadCoverage, loadLibraryCounts, useLoaded } from '@/lib/learning';

/** The facts every country page shows; the same list for all, so gaps can be compared. */
const FACTS: [string, (c: LearnCountry) => boolean][] = [
  ['Capital', (c) => c.capitals.length > 0],
  ['People', (c) => !!c.pop],
  ['Area', (c) => !!c.area],
  ['GDP', (c) => !!c.gdp],
  ['Currency', (c) => c.cur.length > 0],
  ['Official language', (c) => c.langs.official.length > 0],
  ['Calling code', (c) => c.call.length > 0],
  ['Time zone', (c) => c.zones.length > 0],
  ['Cities', (c) => c.cities.length > 0],
  ['Map outline', (c) => !!c.map],
];
interface Row {
  c: LearnCountry;
  v: LearnCoverage;
  missing: string[];
  /** Things in the library, and shelves without any. */
  things: number;
  empty: LearnShelf[];
  /** Filled share of the facts, the borders and the capitals of regions. */
  share: number;
}
const rowOf = (
  c: LearnCountry,
  v: LearnCoverage,
  has: Partial<Record<LearnShelf, number>>,
): Row => {
  const missing = FACTS.filter(([, has]) => !has(c)).map(([name]) => name);
  const want = FACTS.length + v.regions + v.need;
  const empty = SHELVES.filter((k) => !has[k]);
  const things = Object.values(has).reduce((n, x) => n + x, 0);
  return {
    c,
    v,
    missing,
    things,
    empty,
    share: (FACTS.length - missing.length + v.drawn + v.seats) / want,
  };
};
/** The library's shelves that belong to places. */
const SHELVES: LearnShelf[] = ['heritage', 'food', 'culture', 'nature', 'people', 'history'];
type Sort = 'gaps' | 'name' | 'cities' | 'library';

/**
 * Console → Learning Hub → Coverage (docs/learning-hub.md → Coverage): what we have for
 * every country and what is missing, counted from the same files people read.
 */
export function LearningCoverage() {
  const countries = useLoaded(loadCountries);
  const coverage = useLoaded(loadCoverage);
  const library = useLoaded(loadLibraryCounts).data;
  const [q, setQ] = React.useState('');
  const [continent, setContinent] = React.useState<LearnContinent | ''>('');
  const [sort, setSort] = React.useState<Sort>('gaps');
  const rows = React.useMemo(() => {
    const by = new Map((coverage.data ?? []).map((v) => [v.code, v]));
    return (countries.data ?? []).flatMap((c) => {
      const v = by.get(c.code);
      return v ? [rowOf(c, v, library?.[c.code] ?? {})] : [];
    });
  }, [countries.data, coverage.data, library]);

  if (!rows.length)
    return countries.error || coverage.error ? (
      <StateView
        state="error"
        title="Coverage could not be loaded"
        action={
          <Button
            onClick={() => {
              countries.retry();
              coverage.retry();
            }}
          >
            Try again
          </Button>
        }
      />
    ) : (
      <StateView state="loading" title="Counting…" />
    );

  const sum = (f: (r: Row) => number) => rows.reduce((n, r) => n + f(r), 0);
  const word = learnNorm(q);
  const list = rows
    .filter(
      (r) =>
        (!continent || r.c.continents.includes(continent)) &&
        (!word || learnNorm(r.c.name).includes(word) || r.c.code.toLowerCase() === word),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.c.name.localeCompare(b.c.name)
        : sort === 'cities'
          ? b.v.cities - a.v.cities
          : sort === 'library'
            ? a.things - b.things
            : a.share - b.share,
    );
  const totals: [string, string][] = [
    ['Countries and territories', learnNumber(rows.length)],
    ['With every fact', learnNumber(rows.filter((r) => !r.missing.length).length)],
    [
      'Regions with borders',
      `${learnNumber(sum((r) => r.v.drawn))} of ${learnNumber(sum((r) => r.v.regions))}`,
    ],
    [
      'Regions with a capital',
      `${learnNumber(sum((r) => r.v.seats))} of ${learnNumber(sum((r) => r.v.need))}`,
    ],
    ['Cities and towns', learnNumber(sum((r) => r.v.cities))],
    ['With something on every shelf', learnNumber(rows.filter((r) => !r.empty.length).length)],
  ];
  const select = 'h-10 rounded-md border border-input-border bg-input px-3 text-label text-text';
  const of = (n: number, all: number) => (
    <span className={cn(n < all ? 'text-warning' : 'text-text')}>
      {all ? `${n} of ${all}` : 'None listed'}
    </span>
  );
  return (
    <div data-testid="learning-coverage" className="space-y-4">
      <p className="max-w-3xl text-label font-normal text-text-muted">
        What the Discovery Hub knows about every country, by the same measure for all. Gaps are
        shown to people as “Information not yet available”.
      </p>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {totals.map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border bg-surface p-3">
            <dt className="text-meta font-normal text-text-muted">{k}</dt>
            <dd className="mt-1 text-h3 tabular-nums text-text">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a country"
          aria-label="Find a country"
          className="max-w-56"
        />
        <select
          aria-label="Continent"
          className={select}
          value={continent}
          onChange={(e) => setContinent(e.target.value as LearnContinent | '')}
        >
          <option value="">All continents</option>
          {(Object.keys(LEARN_CONTINENTS) as LearnContinent[]).map((k) => (
            <option key={k} value={k}>
              {LEARN_CONTINENTS[k].name}
            </option>
          ))}
        </select>
        <select
          aria-label="Sort by"
          className={select}
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
        >
          <option value="gaps">Most missing first</option>
          <option value="name">Name, A to Z</option>
          <option value="cities">Most cities first</option>
          <option value="library">Fewest library entries first</option>
        </select>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[72rem] text-left text-label">
          <thead className="bg-surface-raised text-meta text-text-muted">
            <tr>
              {[
                'Country',
                'Complete',
                'Facts missing',
                'Borders',
                'Capitals',
                'Cities',
                'Library',
                'Empty shelves',
              ].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {list.map(({ c, v, missing, share, things, empty }) => (
              <tr key={c.code}>
                <th scope="row" className="px-3 py-2 text-text">
                  {c.name}
                </th>
                <td className="px-3 py-2">
                  <span className="flex items-center gap-2 tabular-nums text-text">
                    <span aria-hidden className="h-1.5 w-16 rounded-full bg-surface-raised">
                      <span
                        className="block h-full rounded-full bg-accent"
                        style={{ width: `${share * 100}%` }}
                      />
                    </span>
                    {Math.floor(share * 100)}%
                  </span>
                </td>
                <td className="px-3 py-2 font-normal text-text-muted">
                  {missing.join(', ') || 'None'}
                </td>
                <td className="px-3 py-2 font-normal tabular-nums">{of(v.drawn, v.regions)}</td>
                <td className="px-3 py-2 font-normal tabular-nums">{of(v.seats, v.need)}</td>
                <td className="px-3 py-2 font-normal tabular-nums text-text">
                  {learnNumber(v.cities)}
                </td>
                <td className="px-3 py-2 font-normal tabular-nums text-text">
                  {learnNumber(things)}
                </td>
                <td className="px-3 py-2 font-normal text-text-muted">
                  {empty.map((k) => k).join(', ') || 'None'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p role="status" className="text-meta font-normal text-text-muted">
        {list.length} {list.length === 1 ? 'place' : 'places'}
      </p>
      <section className="space-y-3">
        <h2 className="text-h3 text-text">Sources</h2>
        <p className="max-w-3xl text-label font-normal text-text-muted">
          The facts are files that come with every SampConnect version. They are collected again
          when a version is made, never in the background, so nothing can fail while people read.
        </p>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[44rem] text-left text-label">
            <thead className="bg-surface-raised text-meta text-text-muted">
              <tr>
                {['Source', 'What it gives', 'Licence', 'Last checked'].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {Object.entries(LEARN_SOURCES).map(([id, x]) => (
                <tr key={id}>
                  <th scope="row" className="px-3 py-2 text-text">
                    {x.url ? (
                      <a
                        href={x.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-accent underline underline-offset-2"
                      >
                        {x.name}
                      </a>
                    ) : (
                      x.name
                    )}
                  </th>
                  <td className="px-3 py-2 font-normal text-text-muted">{x.gives}</td>
                  <td className="px-3 py-2 font-normal text-text-muted">{x.licence}</td>
                  <td className="px-3 py-2 font-normal tabular-nums text-text">{x.checked}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
