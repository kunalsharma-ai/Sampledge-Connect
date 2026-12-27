'use client';
import * as React from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import {
  GEO_LANDMARKS,
  LEARN_CONTINENTS,
  LEARN_MISSING,
  learnDistance,
  learnKinds,
  learnNumber,
  learnPaletteOf,
  learnShort,
  learnStatus,
  learnThe,
  whatIsAt,
  type LearnCity,
  type LearnCountry,
  type LearnRegion,
  type LearnShelf,
  type LearnThing,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { loadPictures, useLoaded, usePlace, type RegionMap } from '@/lib/learning';
import { hoursShown } from '@/lib/calendy';
import { Flag, LandmarkArt } from '../brain/geo/geo-visuals';
import { Count, Reveal, Shelf, Tint, Waiting, Words, useKit } from './kit';
import { Pic, useLibrary } from './library';
import { RegionBrowser, RegionFacts } from './regions';

/**
 * The panels beside the globe (docs/learning-hub.md → World Explorer): each country and region has
 * its own colours, the same it wears on the map, and unfolds in steps.
 */
function Head({
  q,
  kind,
  title,
  text,
  flag,
  top,
}: {
  /** Whose picture lies behind the name. */
  q?: string;
  kind: string;
  title: string;
  text: string;
  flag: string;
  top?: React.ReactNode;
}) {
  return (
    <div className="lh-hero -mx-4 -mt-4 mb-4 min-h-40 p-4 pr-12">
      {q ? (
        <span aria-hidden className="absolute inset-0 -z-10 opacity-60">
          <Pic q={q} kind={kind} className="size-full" />
          <span className="absolute inset-0 bg-gradient-to-t from-[var(--lh-deep)] via-[var(--lh-deep)]/60 to-transparent" />
        </span>
      ) : (
        <span aria-hidden className="lh-hero-light" />
      )}
      {top}
      <div className="mt-12 flex items-end gap-3">
        <Flag code={flag} alt={`Flag`} className="lh-flag w-16 shrink-0 shadow-lg" />
        <div className="min-w-0">
          <h2 className="text-h2 text-white">
            <Words text={title} />
          </h2>
          <p className="text-label font-normal text-white/90">{text}</p>
        </div>
      </div>
    </div>
  );
}

function Tiles({ rows }: { rows: [string, React.ReactNode, string?][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2">
      {rows.map(([k, v, note], i) => (
        <Reveal key={k} i={i} from="zoom" className="lh-soft rounded-xl p-3">
          <dt className="text-meta font-normal text-text-muted">{k}</dt>
          <dd
            className={cn(
              v ? 'text-body font-semibold text-text' : 'text-label font-normal text-text-subtle',
            )}
          >
            {v || LEARN_MISSING}
          </dd>
          {note ? <dd className="text-meta font-normal text-text-muted">{note}</dd> : null}
        </Reveal>
      ))}
    </dl>
  );
}

const SHOWN: LearnShelf[] = ['heritage', 'food', 'culture', 'nature', 'people'];
function Finds({ things, label }: { things: [LearnThing, LearnShelf][]; label: string }) {
  const { open } = useLibrary();
  return (
    <Shelf label={label}>
      {things.map(([t, shelf]) => (
        <li key={t.q} className="w-32">
          <button
            type="button"
            onClick={() => open(t, shelf)}
            className="lh-card lh-press block w-full"
          >
            <Pic q={t.q} kind={t.kind} className="aspect-[4/3] w-full" />
            <span className="line-clamp-2 p-2 text-meta text-text">{t.name}</span>
          </button>
        </li>
      ))}
    </Shelf>
  );
}

/** The best known of each shelf in turn, so a country isn't all castles. */
export const pickFinds = (
  shelves: Partial<Record<LearnShelf, LearnThing[]>>,
  most: number,
): [LearnThing, LearnShelf][] => {
  const out: [LearnThing, LearnShelf][] = [];
  for (let i = 0; i < 6 && out.length < most; i++)
    for (const s of SHOWN) {
      const t = shelves[s]?.[i];
      if (t && out.length < most) out.push([t, s]);
    }
  return out;
};

export function CountryPeek({
  country: c,
  landmark,
  regions,
  onRegion,
  onOpen,
}: {
  country: LearnCountry;
  landmark?: string;
  regions: RegionMap | null;
  onRegion: (id: string) => void;
  onOpen: () => void;
}) {
  const { byCode } = useLibrary();
  const place = usePlace(c.code);
  const capital = useLoaded(loadPictures).data?.capitals[c.code];
  const mark = GEO_LANDMARKS.find((m) => m.id === landmark);
  const finds = place.data ? pickFinds(place.data.shelves, 10) : [];
  return (
    <Tint palette={learnPaletteOf(c.code)}>
      <Head
        q={capital}
        kind="page"
        flag={c.code}
        title={c.name}
        text={[
          learnStatus(c, (x) => byCode.get(x)?.name),
          ...c.continents.map((k) => LEARN_CONTINENTS[k].name),
        ].join(' · ')}
      />
      <Tiles
        rows={[
          ['Capital', c.capitals.map((x) => x.name).join(', ')],
          [
            'People',
            c.pop ? <Count value={c.pop.v} show={learnShort} /> : '',
            c.pop ? String(c.pop.y) : '',
          ],
          [
            'Area',
            c.area ? (
              <>
                <Count value={c.area} show={learnShort} /> km²
              </>
            ) : (
              ''
            ),
          ],
          ['Currency', c.cur.map((x) => x.name).join(', '), c.cur.map((x) => x.code).join(', ')],
        ]}
      />
      <Button
        className="lh-fill mt-3 w-full hover:opacity-90"
        onClick={onOpen}
        data-testid="learn-open-country"
      >
        Open the country page <ArrowRight aria-hidden />
      </Button>
      {mark ? (
        <figure className="mt-4">
          <LandmarkArt id={mark.id} />
          <figcaption className="mt-2 text-label font-normal text-text-muted">
            <span className="font-semibold text-text">
              {mark.name}, {mark.place}.
            </span>{' '}
            {mark.fact}
          </figcaption>
        </figure>
      ) : null}
      {place.data ? (
        finds.length ? (
          <section className="mt-4">
            <h3 className="mb-1 text-label text-text">Discover {learnThe(c.name)}</h3>
            <Finds things={finds} label={`Things to discover in ${c.name}`} />
          </section>
        ) : null
      ) : place.error ? null : (
        <div className="mt-4 flex gap-3">
          <Waiting n={2} className="h-32 flex-1" />
        </div>
      )}
      {regions?.regions.length ? (
        <section className="mt-3 border-t border-border pt-3">
          <h3 className="text-label text-text">{learnKinds(regions.regions)}</h3>
          <p className="mb-2 text-meta font-normal text-text-muted">
            {regions.world ? 'Press one here or on the map.' : 'Press one to read about it.'}
          </p>
          <RegionBrowser regions={regions.regions} onPick={onRegion} compact />
        </section>
      ) : null}
    </Tint>
  );
}

/** What the library has inside a region's borders. */
export function useInside(code: string, region: LearnRegion, map: RegionMap) {
  const place = usePlace(region.own ? null : code).data;
  return React.useMemo(() => {
    if (!place || !map.world) return [];
    const out: [LearnThing, LearnShelf][] = [];
    for (const shelf of ['heritage', 'nature', 'food', 'culture'] as const)
      for (const t of place.shelves[shelf] ?? [])
        if (t.at && whatIsAt(map.world, ...t.at).code === region.id) out.push([t, shelf]);
    return out;
  }, [place, map, region]);
}
export function RegionPeek({
  region: r,
  country: c,
  map,
  onCountry,
  onOwn,
  onOpen,
}: {
  region: LearnRegion;
  country: LearnCountry;
  map: RegionMap;
  onCountry: () => void;
  onOwn: (code: string) => void;
  onOpen: () => void;
}) {
  const inside = useInside(c.code, r, map);
  return (
    <Tint palette={learnPaletteOf(r.id)} data-testid="learn-region">
      <Head
        q={inside[0]?.[0].q}
        kind={inside[0]?.[0].kind ?? 'page'}
        flag={c.code}
        title={r.name}
        text={[r.type, r.local].filter(Boolean).join(' · ')}
        top={
          <button
            type="button"
            onClick={onCountry}
            className="flex items-center gap-2 rounded-md text-label text-white hover:underline"
          >
            <ArrowLeft className="size-4" aria-hidden /> {c.name}
          </button>
        }
      />
      {inside.length ? (
        <section className="mb-3">
          <h3 className="mb-1 text-label text-text">Inside {r.name}</h3>
          <Finds things={inside.slice(0, 14)} label={`Sights and nature in ${r.name}`} />
        </section>
      ) : null}
      <RegionFacts region={r} map={map} onOwn={onOwn} plain />
      <Button className="mt-4 w-full" variant="secondary" onClick={onOpen}>
        Open the page of {learnThe(c.name)}
      </Button>
    </Tint>
  );
}

/** Sights and nature of its country within `km`, nearest first. */
export const nearThings = (
  at: [number, number],
  shelves: Partial<Record<LearnShelf, LearnThing[]>> | undefined,
  km: number,
) =>
  (['heritage', 'nature'] as const)
    .flatMap((s) => (shelves?.[s] ?? []).map((t) => [t, s] as [LearnThing, LearnShelf]))
    .filter(([t]) => t.at)
    .map(([t, s]) => ({ t, s, km: learnDistance(at, t.at!) }))
    .filter((x) => x.km <= km)
    .sort((a, b) => a.km - b.km);

export function CityPeek({
  city,
  country,
  onOpen,
  onCountry,
}: {
  city: LearnCity;
  country?: LearnCountry;
  onOpen: () => void;
  onCountry: () => void;
}) {
  const [lat, lon] = city.at;
  const place = usePlace(city.country).data;
  const near = nearThings(city.at, place?.shelves, 60);
  const capital = useLoaded(loadPictures).data?.capitals[city.country];
  const { motion } = useKit();
  return (
    <Tint palette={learnPaletteOf(city.name)} data-motion-level={motion}>
      <Head
        q={city.capital === 2 ? capital : near[0]?.t.q}
        kind="page"
        flag={city.country}
        title={city.name}
        text={`${city.capital === 2 ? 'Capital of' : 'City in'} ${country?.name ?? city.country}`}
      />
      <Tiles
        rows={[
          ['Region', city.region ?? ''],
          ['People, estimate', city.pop ? <Count value={city.pop} show={learnNumber} /> : ''],
          [
            'Time now',
            city.zone
              ? new Intl.DateTimeFormat(undefined, {
                  timeZone: city.zone,
                  weekday: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                  hour12: hoursShown() === '12',
                }).format(new Date())
              : '',
          ],
          [
            'Coordinates',
            `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`,
          ],
        ]}
      />
      <Button
        className="lh-fill mt-3 w-full hover:opacity-90"
        onClick={onOpen}
        data-testid="learn-open-city"
      >
        Open the city page <ArrowRight aria-hidden />
      </Button>
      {near.length ? (
        <section className="mt-4">
          <h3 className="mb-1 text-label text-text">Near {city.name}</h3>
          <Finds
            things={near.slice(0, 12).map((x) => [x.t, x.s])}
            label={`Sights near ${city.name}`}
          />
        </section>
      ) : null}
      <p className="mt-3 text-meta font-normal text-text-subtle">
        Source: Natural Earth. The estimate covers the urban area and has no stated year.
      </p>
      {country ? (
        <Button className="mt-3 w-full" variant="secondary" onClick={onCountry}>
          About {learnThe(country.name)}
        </Button>
      ) : null}
    </Tint>
  );
}
