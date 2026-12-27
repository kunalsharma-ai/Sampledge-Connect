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
} from '@sampledge/contracts';
import { Button, Input, StateView, cn } from '@sampledge/ui';
import { loadCountries, loadCoverage, useLoaded } from '@/lib/learning';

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
  /** Filled share of the facts, the borders and the capitals of regions. */
  share: number;
}
const rowOf = (c: LearnCountry, v: LearnCoverage): Row => {
  const missing = FACTS.filter(([, has]) => !has(c)).map(([name]) => name);
  const want = FACTS.length + v.regions + v.need;
  return { c, v, missing, share: (FACTS.length - missing.length + v.drawn + v.seats) / want };
};
type Sort = 'gaps' | 'name' | 'cities';

/**
 * Console → Features & modules → Learning Hub (docs/learning-hub.md → Coverage): what we have for
 * every country and what is missing, counted from the same files people read.
 */
export function LearningTab() {
  const countries = useLoaded(loadCountries);
  const coverage = useLoaded(loadCoverage);
  const [q, setQ] = React.useState('');
  const [continent, setContinent] = React.useState<LearnContinent | ''>('');
  const [sort, setSort] = React.useState<Sort>('gaps');
  const rows = React.useMemo(() => {
    const by = new Map((coverage.data ?? []).map((v) => [v.code, v]));
    return (countries.data ?? []).flatMap((c) => {
      const v = by.get(c.code);
      return v ? [rowOf(c, v)] : [];
    });
  }, [countries.data, coverage.data]);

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
        What the Learning Hub knows about every country, by the same measure for all. Gaps are shown
        to people as “Information not yet available”. To switch the hub or its 3D globe off, open
        Feature management.
      </p>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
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
        </select>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[56rem] text-left text-label">
          <thead className="bg-surface-raised text-meta text-text-muted">
            <tr>
              {['Country', 'Complete', 'Facts missing', 'Borders', 'Capitals', 'Cities'].map(
                (h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {list.map(({ c, v, missing, share }) => (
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
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p role="status" className="text-meta font-normal text-text-muted">
        {list.length} {list.length === 1 ? 'place' : 'places'}. All sources were last checked on
        {LEARN_SOURCES.countries.checked}. Culture, food, history and heritage are not collected yet
        for any country.
      </p>
    </div>
  );
}
