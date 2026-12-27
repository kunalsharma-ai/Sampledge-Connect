'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Box,
  Check,
  Layers,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Minus,
  MoonStar,
  Plus,
  RotateCcw,
  Shuffle,
  X,
} from 'lucide-react';
import {
  GEO_LANDMARKS,
  LEARN_CONTINENTS,
  LEARN_MISSING,
  learnNumber,
  learnShort,
  learnKinds,
  learnStatus,
  learnThe,
  type LearnArea,
  type LearnCity,
  type LearnCountry,
  type LearnHit,
  type LearnIndex,
  type LearnRegion,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { loadCities, useRegions, type RegionMap } from '@/lib/learning';
import { Flag, LandmarkArt } from '../brain/geo/geo-visuals';
import { LearnSearch } from './learn-ui';
import { RegionBrowser, RegionFacts } from './regions';
import {
  WorldMap,
  type MapLayers,
  type MapStyle,
  type Marker,
  type WorldMapHandle,
} from './world-map';

export type Focus =
  | { kind: 'country'; code: string; landmark?: string; region?: string }
  | { kind: 'city'; city: LearnCity }
  | null;

const STYLES: { id: MapStyle; label: string }[] = [
  { id: 'satellite', label: 'Satellite' },
  { id: 'political', label: 'Political' },
  { id: 'physical', label: 'Physical' },
  { id: 'terrain', label: 'Terrain' },
];
const LAYERS: { id: keyof MapLayers; label: string }[] = [
  { id: 'borders', label: 'Country borders' },
  { id: 'names', label: 'Country names' },
  { id: 'regions', label: 'States and regions' },
  { id: 'capitals', label: 'Capitals' },
  { id: 'cities', label: 'Cities' },
  { id: 'nature', label: 'Rivers, lakes and mountains' },
];
export const START_LAYERS: MapLayers = {
  borders: true,
  names: true,
  capitals: true,
  regions: true,
  cities: false,
  nature: false,
  night: false,
};

/** Somewhere to go when you have a free minute: a country, a well-known city or a landmark. */
export async function surprise(countries: LearnCountry[]): Promise<NonNullable<Focus>> {
  const any = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;
  const roll = Math.random();
  if (roll < 0.3) {
    const m = any(GEO_LANDMARKS);
    return { kind: 'country', code: m.country, landmark: m.id };
  }
  if (roll < 0.55)
    try {
      const known = new Set(countries.map((c) => c.code));
      return {
        kind: 'city',
        city: any((await loadCities()).filter((c) => c.rank <= 3 && known.has(c.country))),
      };
    } catch {
      // The cities file didn't arrive: a country will do.
    }
  return { kind: 'country', code: any(countries.filter((c) => c.map)).code };
}

/** World Explorer: the whole screen is the map (docs/learning-hub.md → World Explorer). */
export function Explorer({
  countries,
  index,
  byCode,
  start,
  startStyle,
  flatOnly,
  onCities,
  onBack,
  onOpenCountry,
  onOpenContinent,
}: {
  countries: LearnCountry[];
  index: LearnIndex | null;
  byCode: Map<string, LearnCountry>;
  start: Focus;
  startStyle?: MapStyle;
  /** The 3D globe is switched off for this person. */
  flatOnly: boolean;
  onCities: () => void;
  onBack: () => void;
  onOpenCountry: (code: string) => void;
  onOpenContinent: (id: keyof typeof LEARN_CONTINENTS) => void;
}) {
  const [focus, setFocus] = React.useState<Focus>(start);
  const [area, setArea] = React.useState<LearnArea | null>(null);
  const [flat, setFlat] = React.useState(flatOnly);
  const [no3d, setNo3d] = React.useState(false);
  const [style, setStyle] = React.useState<MapStyle>(startStyle ?? 'satellite');
  const [layers, setLayers] = React.useState<MapLayers>({
    ...START_LAYERS,
    nature: startStyle === 'physical',
  });
  const [menu, setMenu] = React.useState(false);
  const [full, setFull] = React.useState(false);
  const map = React.useRef<WorldMapHandle>(null);
  const root = React.useRef<HTMLDivElement>(null);
  const isFlat = flat || no3d || flatOnly;

  const country = focus?.kind === 'country' ? byCode.get(focus.code) : undefined;
  const city = focus?.kind === 'city' ? focus.city : undefined;
  const regionId = focus?.kind === 'country' ? (focus.region ?? null) : null;
  const regions = useRegions(country?.code);
  const region = regionId ? regions.data?.byId.get(regionId) : undefined;
  const marker = React.useMemo<Marker | null>(
    () =>
      city
        ? { at: city.at, name: city.name }
        : country && !country.map
          ? { at: country.at, name: country.name }
          : null,
    [city, country],
  );
  // Go where the focus is; again when the kind of map changes, because it starts afresh.
  React.useEffect(() => {
    if (country && regionId) map.current?.go({ region: regionId });
    else if (country) map.current?.go({ country });
    else if (city) map.current?.go({ at: city.at, span: 9 });
  }, [country, regionId, city, isFlat]);
  React.useEffect(() => {
    const on = () => setFull(document.fullscreenElement === root.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);

  const open = (h: LearnHit) => {
    setArea(null);
    if (h.kind === 'continent') onOpenContinent(h.id);
    else if (h.kind === 'city') setFocus({ kind: 'city', city: h.city });
    else
      setFocus({
        kind: 'country',
        code: h.country.code,
        region: h.kind === 'region' ? h.id : undefined,
      });
  };
  const clear = () => {
    setFocus(null);
    setArea(null);
  };
  const noNo3d = React.useCallback(() => setNo3d(true), []);
  const tool =
    'flex size-10 items-center justify-center rounded-xl border border-white/20 bg-slate-950/70 text-white backdrop-blur hover:bg-slate-800/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300';

  return (
    <div
      ref={root}
      data-testid="learn-explorer"
      className="relative flex min-h-0 flex-1 overflow-hidden bg-[#030817]"
    >
      <WorldMap
        countries={countries}
        flat={isFlat}
        style={style}
        layers={layers}
        selected={country?.code ?? null}
        region={regionId}
        marker={marker}
        handle={map}
        spin={!start}
        // On a phone the panel takes the lower part, so the place stays in sight above it.
        className={country || city || area ? 'max-md:h-[57%]' : undefined}
        onNo3d={noNo3d}
        onPick={(spot, picked) => {
          setMenu(false);
          setArea(spot.area);
          if (spot.code)
            setFocus({ kind: 'country', code: spot.code, region: picked ?? undefined });
          else setFocus(null);
        }}
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start gap-2 p-3 [&>*]:pointer-events-auto">
        <button
          type="button"
          className={cn(tool, 'shrink-0')}
          onClick={onBack}
          aria-label="Back to Learning Hub"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <LearnSearch
          index={index}
          onOpen={open}
          onFocus={onCities}
          onDark
          className="min-w-0 max-w-md flex-1"
        />
        <span className="hidden flex-1 md:block" />
        <button
          type="button"
          className={cn(tool, 'w-auto shrink-0 gap-2 px-3 text-label')}
          data-testid="learn-surprise"
          onClick={() => {
            setArea(null);
            void surprise(countries).then(setFocus);
          }}
        >
          <Shuffle className="size-4" aria-hidden />
          <span className="hidden sm:inline">Surprise me</span>
          <span className="sr-only sm:hidden">Surprise me</span>
        </button>
      </div>

      <div className="absolute right-3 top-16 z-20 flex flex-col gap-2">
        {!flatOnly ? (
          <button
            type="button"
            className={tool}
            disabled={no3d}
            aria-label={isFlat ? 'Show the 3D globe' : 'Show the flat map'}
            title={no3d ? 'This device can’t show the 3D globe' : isFlat ? '3D globe' : 'Flat map'}
            data-testid="learn-3d"
            onClick={() => setFlat((f) => !f)}
          >
            {isFlat ? (
              <Box className="size-5" aria-hidden />
            ) : (
              <MapIcon className="size-5" aria-hidden />
            )}
          </button>
        ) : null}
        <button
          type="button"
          className={tool}
          aria-label="Zoom in"
          onClick={() => map.current?.zoom(1.7)}
        >
          <Plus className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          className={tool}
          aria-label="Zoom out"
          onClick={() => map.current?.zoom(1 / 1.7)}
        >
          <Minus className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          className={tool}
          aria-label="Show the whole world"
          onClick={() => {
            clear();
            map.current?.go(null);
          }}
        >
          <RotateCcw className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          className={cn(tool, layers.night && 'bg-sky-700')}
          aria-label="Day and night"
          aria-pressed={layers.night}
          title="Day and night right now"
          onClick={() => setLayers((l) => ({ ...l, night: !l.night }))}
        >
          <MoonStar className="size-5" aria-hidden />
        </button>
        <div className="relative">
          <button
            type="button"
            className={cn(tool, menu && 'bg-sky-700')}
            aria-label="Map style and layers"
            aria-expanded={menu}
            data-testid="learn-layers"
            onClick={() => setMenu((m) => !m)}
          >
            <Layers className="size-5" aria-hidden />
          </button>
          {menu ? (
            <div className="absolute right-12 top-0 w-64 rounded-xl border border-white/20 bg-slate-950/90 p-3 text-white shadow-xl">
              <p className="mb-2 text-label">Map style</p>
              <div className="grid grid-cols-2 gap-2">
                {STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={style === s.id}
                    onClick={() => setStyle(s.id)}
                    className={cn(
                      'h-9 rounded-lg border text-label',
                      style === s.id
                        ? 'border-sky-300 bg-sky-700'
                        : 'border-white/20 hover:bg-white/10',
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <p className="mb-1 mt-4 text-label">Show</p>
              {LAYERS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="checkbox"
                  aria-checked={layers[l.id]}
                  onClick={() => setLayers((x) => ({ ...x, [l.id]: !x[l.id] }))}
                  className="flex w-full items-center gap-2 rounded-lg px-1 py-1.5 text-left text-label font-normal hover:bg-white/10"
                >
                  <span
                    aria-hidden
                    className={cn(
                      'flex size-4 shrink-0 items-center justify-center rounded border',
                      layers[l.id] ? 'border-sky-300 bg-sky-600' : 'border-white/50',
                    )}
                  >
                    {layers[l.id] ? <Check className="size-3" /> : null}
                  </span>
                  {l.label}
                </button>
              ))}
              <p className="mt-3 text-meta font-normal text-slate-300">
                Dashed lines are disputed borders. The map takes no side.
              </p>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className={tool}
          aria-label={full ? 'Leave full screen' : 'Full screen'}
          onClick={() =>
            void (full ? document.exitFullscreen() : root.current?.requestFullscreen?.())?.catch(
              () => undefined,
            )
          }
        >
          {full ? (
            <Minimize2 className="size-5" aria-hidden />
          ) : (
            <Maximize2 className="size-5" aria-hidden />
          )}
        </button>
      </div>

      {country || city || area ? (
        <aside
          aria-live="polite"
          data-testid="learn-panel"
          className="absolute inset-x-3 bottom-3 z-20 max-h-[42%] overflow-y-auto rounded-2xl border border-border bg-surface p-4 shadow-2xl md:inset-x-auto md:bottom-auto md:left-3 md:top-20 md:max-h-[calc(100%-6.5rem)] md:w-80"
        >
          <button
            type="button"
            aria-label="Close"
            onClick={clear}
            className="absolute right-2 top-2 flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-surface-raised"
          >
            <X className="size-4" aria-hidden />
          </button>
          {area ? (
            <AreaNote
              area={area}
              byCode={byCode}
              onOpen={(code) => setFocus({ kind: 'country', code })}
            />
          ) : null}
          {country && region ? (
            <RegionPeek
              region={region}
              country={country}
              map={regions.data!}
              onCountry={() => setFocus({ kind: 'country', code: country.code })}
              onOwn={(code) => onOpenCountry(code)}
              onOpen={() => onOpenCountry(country.code)}
            />
          ) : country ? (
            <CountryPeek
              regions={regions.data}
              onRegion={(id) => setFocus({ kind: 'country', code: country.code, region: id })}
              country={country}
              byCode={byCode}
              landmark={focus?.kind === 'country' ? focus.landmark : undefined}
              onOpen={() => onOpenCountry(country.code)}
            />
          ) : city ? (
            <CityPeek
              city={city}
              country={byCode.get(city.country)}
              onOpen={() => onOpenCountry(city.country)}
            />
          ) : null}
        </aside>
      ) : null}
      {no3d ? (
        <p
          role="status"
          className="absolute bottom-3 right-3 z-10 max-w-60 rounded-lg bg-slate-950/80 px-3 py-2 text-meta font-normal text-slate-200"
        >
          This device can’t show the 3D globe, so you see the flat map.
        </p>
      ) : null}
    </div>
  );
}

function AreaNote({
  area,
  byCode,
  onOpen,
}: {
  area: LearnArea;
  byCode: Map<string, LearnCountry>;
  onOpen: (code: string) => void;
}) {
  return (
    <div className="mb-3 mr-8 rounded-xl border border-border bg-surface-raised p-3">
      <p className="text-label text-text">{area.name}</p>
      <p className="mt-1 text-label font-normal text-text-muted">{area.text}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {area.countries.map((c) => (
          <Button key={c} size="sm" variant="secondary" onClick={() => onOpen(c)}>
            {byCode.get(c)?.name ?? c}
          </Button>
        ))}
      </div>
    </div>
  );
}

function CountryPeek({
  country: c,
  byCode,
  landmark,
  regions,
  onRegion,
  onOpen,
}: {
  country: LearnCountry;
  byCode: Map<string, LearnCountry>;
  landmark?: string;
  regions: RegionMap | null;
  onRegion: (id: string) => void;
  onOpen: () => void;
}) {
  const mark = GEO_LANDMARKS.find((m) => m.id === landmark);
  const rows: [string, string][] = [
    ['Capital', c.capitals.map((x) => x.name).join(', ')],
    ['People', c.pop ? `${learnShort(c.pop.v)} (${c.pop.y})` : ''],
    ['Area', c.area ? `${learnNumber(c.area)} km²` : ''],
    ['Currency', c.cur.map((x) => `${x.name} (${x.code})`).join(', ')],
    ['Languages', c.langs.official.map((x) => x.name).join(', ')],
    ['Calling code', c.call.join(', ')],
  ];
  return (
    <>
      <div className="flex items-center gap-3 pr-8">
        <Flag code={c.code} className="w-16 shrink-0" alt={`Flag of ${c.name}`} />
        <div className="min-w-0">
          <h2 className="text-h3 text-text">{c.name}</h2>
          <p className="text-label font-normal text-text-muted">
            {learnStatus(c, (x) => byCode.get(x)?.name)}
            {c.continents.length
              ? ` · ${c.continents.map((k) => LEARN_CONTINENTS[k].name).join(', ')}`
              : ''}
          </p>
        </div>
      </div>
      {mark ? (
        <figure className="mt-3">
          <LandmarkArt id={mark.id} />
          <figcaption className="mt-2 text-label font-normal text-text-muted">
            <span className="font-semibold text-text">
              {mark.name}, {mark.place}.
            </span>{' '}
            {mark.fact}
          </figcaption>
        </figure>
      ) : null}
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-label">
        {rows.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="font-normal text-text-muted">{k}</dt>
            <dd className={cn('text-right', v ? 'text-text' : 'font-normal text-text-subtle')}>
              {v || LEARN_MISSING}
            </dd>
          </React.Fragment>
        ))}
      </dl>
      <Button className="mt-4 w-full" onClick={onOpen} data-testid="learn-open-country">
        Open the country page
      </Button>
      {regions?.regions.length ? (
        <section className="mt-4 border-t border-border pt-3">
          <h3 className="text-label text-text">{learnKinds(regions.regions)}</h3>
          <p className="mb-2 text-meta font-normal text-text-muted">
            {regions.world ? 'Press one here or on the map.' : 'Press one to read about it.'}
          </p>
          <RegionBrowser regions={regions.regions} onPick={onRegion} compact />
        </section>
      ) : null}
    </>
  );
}

function RegionPeek({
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
  return (
    <div data-testid="learn-region">
      <button
        type="button"
        onClick={onCountry}
        className="mr-8 flex items-center gap-2 rounded-md text-label text-text-muted hover:text-text"
      >
        <ArrowLeft className="size-4" aria-hidden />
        <Flag code={c.code} className="w-7 rounded-sm" alt="" /> {c.name}
      </button>
      <RegionFacts region={r} map={map} onOwn={onOwn} />
      <Button className="mt-4 w-full" variant="secondary" onClick={onOpen}>
        Open the page of {learnThe(c.name)}
      </Button>
    </div>
  );
}

function CityPeek({
  city,
  country,
  onOpen,
}: {
  city: LearnCity;
  country?: LearnCountry;
  onOpen: () => void;
}) {
  const [lat, lon] = city.at;
  const rows: [string, string][] = [
    ['Region', city.region ?? ''],
    ['People, estimate', city.pop ? learnNumber(city.pop) : ''],
    [
      'Coordinates',
      `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`,
    ],
    [
      'Time now',
      city.zone
        ? new Intl.DateTimeFormat(undefined, {
            timeZone: city.zone,
            weekday: 'short',
            hour: 'numeric',
            minute: '2-digit',
          }).format(new Date())
        : '',
    ],
  ];
  return (
    <>
      <div className="flex items-center gap-3 pr-8">
        <Flag code={city.country} className="w-12 shrink-0" alt="" />
        <div className="min-w-0">
          <h2 className="text-h3 text-text">{city.name}</h2>
          <p className="text-label font-normal text-text-muted">
            {city.capital === 2 ? 'Capital of' : 'City in'} {country?.name ?? city.country}
          </p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-label">
        {rows.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="font-normal text-text-muted">{k}</dt>
            <dd className={cn('text-right', v ? 'text-text' : 'font-normal text-text-subtle')}>
              {v || LEARN_MISSING}
            </dd>
          </React.Fragment>
        ))}
      </dl>
      <p className="mt-2 text-meta font-normal text-text-subtle">
        Source: Natural Earth. The estimate covers the urban area and has no stated year.
      </p>
      {country ? (
        <Button className="mt-4 w-full" onClick={onOpen}>
          About {country.name}
        </Button>
      ) : null}
    </>
  );
}
