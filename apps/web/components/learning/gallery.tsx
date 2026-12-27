'use client';
import * as React from 'react';
import {
  LEARN_CONTINENTS,
  learnNorm,
  learnNumber,
  learnPaletteOf,
  learnShort,
  learnStatus,
  type LearnContinent,
  type LearnCountry,
} from '@sampledge/contracts';
import { Input, StateView, cn } from '@sampledge/ui';
import { Flag } from '../brain/geo/geo-visuals';
import { LearnPage, Press, Reveal, Tabs, Tint } from './kit';
import { More, SELECT } from './shelves';

type Sort = 'name' | 'pop' | 'area';
/** Every country and territory, as cards with a fact or as a wall of flags. */
export function Gallery({
  flags,
  start,
  countries,
  byCode,
  onBack,
  onOpen,
}: {
  flags: boolean;
  start: LearnContinent | null;
  countries: LearnCountry[];
  byCode: Map<string, LearnCountry>;
  onBack: () => void;
  onOpen: (code: string) => void;
}) {
  const [continent, setContinent] = React.useState<LearnContinent | 'all'>(start ?? 'all');
  const [q, setQ] = React.useState('');
  const [sort, setSort] = React.useState<Sort>('name');
  const [only, setOnly] = React.useState<'all' | 'countries' | 'territories'>('all');
  const nameOf = (c: string) => byCode.get(c)?.name;
  const word = learnNorm(React.useDeferredValue(q));
  const list = React.useMemo(() => {
    const starts = (c: LearnCountry) => +!learnNorm(c.name).startsWith(word);
    return countries
      .filter(
        (c) =>
          (continent === 'all' || c.continents.includes(continent)) &&
          (only === 'all' || (only === 'territories') === (c.status === 'territory')) &&
          (!word ||
            [c.name, c.official, ...c.aka, ...c.names].some((n) => learnNorm(n).includes(word))),
      )
      .sort((a, b) =>
        sort === 'name'
          ? starts(a) - starts(b)
          : sort === 'pop'
            ? (b.pop?.v ?? 0) - (a.pop?.v ?? 0)
            : (b.area ?? 0) - (a.area ?? 0),
      );
  }, [countries, continent, only, word, sort]);
  const factOf = (c: LearnCountry) =>
    sort === 'pop' && c.pop
      ? `${learnShort(c.pop.v)} people`
      : sort === 'area' && c.area
        ? `${learnNumber(c.area)} km²`
        : (c.capitals[0]?.name ?? learnStatus(c, nameOf));
  return (
    <LearnPage
      category={flags ? 'flags' : 'countries'}
      title={flags ? 'Flags of the World' : 'Countries and territories'}
      onBack={onBack}
      tools={
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a country"
          aria-label="Find a country"
          className="max-w-sm"
        />
      }
    >
      <Tabs
        label="Continent"
        value={continent}
        onChange={setContinent}
        tabs={[
          { id: 'all', label: 'All' },
          ...(Object.keys(LEARN_CONTINENTS) as LearnContinent[]).map((id) => ({
            id,
            label: LEARN_CONTINENTS[id].name,
          })),
        ]}
      />
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Show"
          className={SELECT}
          value={only}
          onChange={(e) => setOnly(e.target.value as typeof only)}
        >
          <option value="all">Countries and territories</option>
          <option value="countries">Countries only</option>
          <option value="territories">Territories only</option>
        </select>
        <select
          aria-label="Sort by"
          className={SELECT}
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
        >
          <option value="name">Name, A to Z</option>
          <option value="pop">Most people first</option>
          <option value="area">Largest first</option>
        </select>
        <p className="ml-auto text-label font-normal text-text-muted" role="status">
          {list.length} {list.length === 1 ? 'place' : 'places'}
        </p>
      </div>
      {list.length ? (
        <More list={list}>
          {(shown) => (
            <ul
              className={cn(
                'grid gap-3 md:gap-4',
                flags
                  ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6'
                  : 'grid-cols-2 lg:grid-cols-4',
              )}
            >
              {shown.map((c, i) => (
                <Reveal
                  as="li"
                  key={c.code}
                  i={i % 6}
                  from={flags ? 'zoom' : 'up'}
                  className="flex"
                >
                  <Tint palette={learnPaletteOf(c.code)} className="flex w-full">
                    <Press
                      tilt
                      onClick={() => onOpen(c.code)}
                      data-testid="learn-country-card"
                      className={cn('h-full', flags ? 'p-3 text-center' : '')}
                    >
                      {flags ? (
                        <>
                          <Flag code={c.code} alt="" className="lh-zoom shadow-md" />
                          <span className="mt-2 block text-label text-text">{c.name}</span>
                        </>
                      ) : (
                        <>
                          <span className="lh-hero block h-16" aria-hidden />
                          <span className="block px-4 pb-4">
                            <Flag
                              code={c.code}
                              className="relative z-10 -mt-8 w-20 shadow-lg"
                              alt=""
                            />
                            <span className="mt-2 block truncate text-body font-semibold text-text">
                              {c.name}
                            </span>
                            <span className="block truncate text-label font-normal text-text-muted">
                              {factOf(c)}
                            </span>
                          </span>
                        </>
                      )}
                    </Press>
                  </Tint>
                </Reveal>
              ))}
            </ul>
          )}
        </More>
      ) : (
        <StateView
          state="empty"
          title="No place matches"
          description="Try another name or continent."
        />
      )}
    </LearnPage>
  );
}
