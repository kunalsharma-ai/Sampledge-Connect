'use client';
import * as React from 'react';
import {
  LEARN_MISSING,
  learnKinds,
  learnNorm,
  learnNumber,
  type LearnRegion,
} from '@sampledge/contracts';
import { Button, Input, cn } from '@sampledge/ui';
import { useRegions, type RegionMap } from '@/lib/learning';

/**
 * A country's own states, provinces, prefectures or other regions and its cities
 * (docs/learning-hub.md → Regions). The same parts for every country, in that country's words.
 */
const matches = (q: string, ...names: (string | undefined)[]) =>
  !q || names.some((n) => n && learnNorm(n).includes(q));

export function RegionBrowser({
  regions,
  onPick,
  compact,
}: {
  regions: LearnRegion[];
  onPick: (id: string) => void;
  /** One narrow column, for the panel on the map. */
  compact?: boolean;
}) {
  const [q, setQ] = React.useState('');
  const word = learnNorm(q);
  const list = regions.filter((r) => matches(word, r.name, r.local, r.seat, r.type));
  return (
    <>
      {regions.length > 12 ? (
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a region"
          aria-label="Find a region"
          className="mb-2"
        />
      ) : null}
      <ul
        data-testid="learn-regions"
        className={cn(
          'grid gap-2',
          compact ? 'max-h-64 overflow-y-auto' : 'sm:grid-cols-2 lg:grid-cols-3',
        )}
      >
        {list.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => onPick(r.id)}
              className="h-full w-full rounded-xl border border-border bg-surface-raised px-3 py-2 text-left hover:border-border-strong"
            >
              <span className="block text-label text-text">{r.name}</span>
              <span className="block text-meta font-normal text-text-muted">
                {[r.type, r.seat && r.seat !== r.name ? r.seat : ''].filter(Boolean).join(' · ')}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {!list.length ? (
        <p className="text-label font-normal text-text-muted">No region matches “{q}”.</p>
      ) : null}
    </>
  );
}

/** Where the borders come from: named with their year, because borders of regions change. */
export function bordersFrom(map: RegionMap): string {
  const b = map.borders;
  if (!b) return 'We have no borders for these regions yet.';
  const year = b.year ? ` Borders as of ${b.year}.` : '';
  return b.name === b.from
    ? `Borders: ${b.name}, ${b.licence}.${year}`
    : `Borders: ${b.name}, from ${b.from}, ${b.licence}.${year}`;
}

export function RegionFacts({
  region: r,
  map,
  onOwn,
  plain,
}: {
  region: LearnRegion;
  map: RegionMap;
  onOwn: (code: string) => void;
  /** Its name already stands above. */
  plain?: boolean;
}) {
  const at = map.regions.indexOf(r);
  const cities = map.cities.filter((c) => c[4] === at).slice(0, 15);
  return (
    <>
      {plain ? null : (
        <>
          <h2 className="mt-3 text-h3 text-text">{r.name}</h2>
          <p className="text-label font-normal text-text-muted">
            {[r.type, r.local].filter(Boolean).join(' · ')}
          </p>
        </>
      )}
      {r.note ? (
        <p className="mt-2 rounded-lg bg-surface-raised px-3 py-2 text-label font-normal text-text-muted">
          {r.note}
        </p>
      ) : null}
      {r.own ? (
        <Button className="mt-3 w-full" onClick={() => onOwn(r.own!)}>
          {r.name} has its own page
        </Button>
      ) : (
        <>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-label">
            <dt className="font-normal text-text-muted">Capital or centre</dt>
            <dd className={cn('text-right', r.seat ? 'text-text' : 'font-normal text-text-subtle')}>
              {r.seat ?? LEARN_MISSING}
            </dd>
            {r.code ? (
              <>
                <dt className="font-normal text-text-muted">ISO code</dt>
                <dd className="text-right text-text">{r.code}</dd>
              </>
            ) : null}
          </dl>
          <h3 className="mt-4 text-label text-text">Cities and towns</h3>
          {cities.length ? (
            <CityRows cities={cities} />
          ) : (
            <p className="mt-1 text-label font-normal text-text-subtle">{LEARN_MISSING}</p>
          )}
        </>
      )}
      {r.parts ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-label text-text">
            {r.parts.length} smaller {r.parts.length === 1 ? 'part' : 'parts'}
          </summary>
          <p className="mt-1 text-label font-normal text-text-muted">{r.parts.join(', ')}</p>
        </details>
      ) : null}
      <p className="mt-3 text-meta font-normal text-text-subtle">
        Sources: ISO 3166-2, GeoNames. {bordersFrom(map)}
      </p>
    </>
  );
}

function CityRows({ cities, where }: { cities: RegionMap['cities']; where?: LearnRegion[] }) {
  return (
    <ul className={cn('mt-1 divide-y divide-border', where && 'gap-x-6 sm:columns-2')}>
      {cities.map((c) => (
        <li
          key={`${c[0]}${c[1]}${c[2]}`}
          className="flex break-inside-avoid items-baseline justify-between gap-3 py-1.5 text-label"
        >
          <span className="min-w-0 text-text">
            {c[0]}
            {where?.[c[4]] && where[c[4]]!.name !== c[0] ? (
              <span className="font-normal text-text-muted">, {where[c[4]]!.name}</span>
            ) : null}
          </span>
          <span className="shrink-0 font-normal tabular-nums text-text-muted">
            {learnNumber(c[3])}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The two parts of a country's page: its regions, and its cities and towns. */
export function CountryRegions({
  code,
  name,
  onPick,
}: {
  code: string;
  name: string;
  onPick: (id: string) => void;
}) {
  const { data: map, error, retry } = useRegions(code);
  if (!map)
    return error ? (
      <p className="text-label font-normal text-text-muted">
        This part could not be loaded.{' '}
        <Button size="sm" variant="secondary" onClick={retry}>
          Try again
        </Button>
      </p>
    ) : (
      <p role="status" className="text-label font-normal text-text-muted">
        Loading…
      </p>
    );
  const lost = map.regions.filter((r) => !r.at).length;
  return map.regions.length ? (
    <>
      <p className="mb-3 text-body text-text">
        {name} has {learnKinds(map.regions)}.
      </p>
      <RegionBrowser regions={map.regions} onPick={onPick} />
      <p className="mt-3 text-meta font-normal text-text-muted">
        {bordersFrom(map)}
        {map.borders && lost
          ? ` ${lost} of them ${lost === 1 ? 'is' : 'are'} not drawn on the map.`
          : ''}
      </p>
    </>
  ) : (
    <p className="text-label font-normal text-text-muted">
      The international list of regions, ISO 3166-2, names none for {name}.
    </p>
  );
}

const STEP = 20;
export function CountryCities({ code }: { code: string }) {
  const { data: map } = useRegions(code);
  const [q, setQ] = React.useState('');
  const [shown, setShown] = React.useState(STEP);
  if (!map) return null;
  if (!map.cities.length)
    return <p className="text-label font-normal text-text-subtle">{LEARN_MISSING}</p>;
  const word = learnNorm(q);
  const list = map.cities.filter((c) => matches(word, c[0], map.regions[c[4]]?.name));
  return (
    <>
      {map.cities.length > STEP ? (
        <Input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setShown(STEP);
          }}
          placeholder="Find a city or a region"
          aria-label="Find a city or a region"
          className="mb-2 max-w-xs"
        />
      ) : null}
      <CityRows cities={list.slice(0, shown)} where={map.regions} />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p role="status" className="text-meta font-normal text-text-muted">
          {Math.min(shown, list.length)} of {learnNumber(list.length)}. People inside the city
          limits; the source doesn’t state a year for each.
        </p>
        {list.length > shown ? (
          <Button size="sm" variant="secondary" onClick={() => setShown((n) => n + STEP * 2)}>
            Show more
          </Button>
        ) : null}
      </div>
    </>
  );
}
