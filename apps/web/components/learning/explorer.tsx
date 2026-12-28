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
  type LearnArea,
  type LearnCity,
  type LearnCountry,
  type LearnHit,
  type LearnIndex,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { loadCities, useRegions, type SearchRow } from '@/lib/learning';
import { useKit } from './kit';
import { LearnSearch } from './learn-ui';
import { CityPeek, CountryPeek, RegionPeek } from './peek';
import { SKY_THEMES } from './globe-fx-themes';
import {
  WorldMap,
  type EffectLevel,
  type SkyThemeId,
  type MapLayers,
  type MapStyle,
  type Marker,
  type WorldMapHandle,
} from './world-map';

export type Focus =
  | { kind: 'country'; code: string; landmark?: string; region?: string }
  | { kind: 'city'; city: LearnCity }
  /** One thing from the library, where it stands. */
  | { kind: 'spot'; at: [number, number]; name: string }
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

const EFFECTS: { id: EffectLevel; label: string }[] = [
  { id: 'rich', label: 'All' },
  { id: 'light', label: 'Few' },
  { id: 'off', label: 'None' },
];
/** How this person likes the globe, kept on this device: it depends on how fast that is. */
interface GlobeLook {
  sky: SkyThemeId;
  effects: EffectLevel;
  clouds: boolean;
}
const LOOK_KEY = 'sc.learn.globe';
const keptLook = (): GlobeLook => {
  const standard: GlobeLook = { sky: 'space', effects: 'rich', clouds: true };
  try {
    const l = { ...standard, ...(JSON.parse(localStorage.getItem(LOOK_KEY) ?? '{}') as object) };
    return SKY_THEMES.some((t) => t.id === l.sky) && EFFECTS.some((e) => e.id === l.effects)
      ? l
      : standard;
  } catch {
    return standard;
  }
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
  onOpenCity,
  onThing,
  onVisit,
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
  onOpenCity: (city: LearnCity) => void;
  onThing: (row: SearchRow) => void;
  onVisit: (focus: NonNullable<Focus>) => void;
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
  const [look, setLook] = React.useState<GlobeLook>(keptLook);
  const change = (p: Partial<GlobeLook>) =>
    setLook((l) => {
      const next = { ...l, ...p };
      try {
        localStorage.setItem(LOOK_KEY, JSON.stringify(next));
      } catch {
        // Kept until the page closes.
      }
      return next;
    });
  const { motion, policy } = useKit();
  const effects: EffectLevel =
    motion === 'off' || !policy.effects.ambient
      ? 'off'
      : motion === 'calm' && look.effects === 'rich'
        ? 'light'
        : look.effects;
  const [menu, setMenu] = React.useState(false);
  const [full, setFull] = React.useState(false);
  const map = React.useRef<WorldMapHandle>(null);
  const root = React.useRef<HTMLDivElement>(null);
  const isFlat = flat || no3d || flatOnly;

  const country = focus?.kind === 'country' ? byCode.get(focus.code) : undefined;
  const city = focus?.kind === 'city' ? focus.city : undefined;
  const spot = focus?.kind === 'spot' ? focus : undefined;
  const regionId = focus?.kind === 'country' ? (focus.region ?? null) : null;
  const regions = useRegions(country?.code);
  const region = regionId ? regions.data?.byId.get(regionId) : undefined;
  const marker = React.useMemo<Marker | null>(
    () =>
      city
        ? { at: city.at, name: city.name }
        : spot
          ? { at: spot.at, name: spot.name }
          : country && !country.map
            ? { at: country.at, name: country.name }
            : null,
    [city, country, spot],
  );
  // Go where the focus is; again when the kind of map changes, because it starts afresh.
  React.useEffect(() => {
    if (country && regionId) map.current?.go({ region: regionId });
    else if (country) map.current?.go({ country });
    else if (city) map.current?.go({ at: city.at, span: 9 });
    else if (spot) map.current?.go({ at: spot.at, span: 12 });
  }, [country, regionId, city, spot, isFlat]);
  const visited = React.useRef(onVisit);
  visited.current = onVisit;
  React.useEffect(() => {
    if (focus) visited.current(focus);
  }, [focus]);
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
        sky={look.sky}
        clouds={look.clouds}
        effects={effects}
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
          aria-label="Back to My Learning Hub"
        >
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <LearnSearch
          index={index}
          onOpen={open}
          onThing={onThing}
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
            <div className="absolute right-12 top-0 lh-pop max-h-[calc(100dvh-11rem)] w-64 origin-top-right overflow-y-auto rounded-xl border border-white/20 bg-slate-950/95 p-3 text-white shadow-xl">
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
              {!isFlat ? (
                <>
                  <p className="mb-2 mt-4 text-label">Sky</p>
                  <div role="radiogroup" aria-label="Sky" className="grid grid-cols-4 gap-2">
                    {SKY_THEMES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={look.sky === t.id}
                        aria-label={t.label}
                        title={t.label}
                        onClick={() => change({ sky: t.id as SkyThemeId })}
                        className={cn(
                          'h-10 rounded-lg border-2',
                          look.sky === t.id ? 'border-white' : 'border-white/20',
                        )}
                        style={{
                          background: `linear-gradient(135deg, ${t.nebula[0]}, ${t.air}, ${t.nebula[1]})`,
                        }}
                      />
                    ))}
                  </div>
                  <p className="mb-2 mt-4 text-label">Moving effects</p>
                  <div role="radiogroup" aria-label="Moving effects" className="flex gap-2">
                    {EFFECTS.map((e) => (
                      <button
                        key={e.id}
                        type="button"
                        role="radio"
                        aria-checked={look.effects === e.id}
                        onClick={() => change({ effects: e.id })}
                        className={cn(
                          'h-9 flex-1 rounded-lg border text-label',
                          look.effects === e.id
                            ? 'border-sky-300 bg-sky-700'
                            : 'border-white/20 hover:bg-white/10',
                        )}
                      >
                        {e.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={look.clouds}
                    onClick={() => change({ clouds: !look.clouds })}
                    className="mt-1 flex w-full items-center gap-2 rounded-lg px-1 py-1.5 text-left text-label font-normal hover:bg-white/10"
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'flex size-4 shrink-0 items-center justify-center rounded border',
                        look.clouds ? 'border-sky-300 bg-sky-600' : 'border-white/50',
                      )}
                    >
                      {look.clouds ? <Check className="size-3" /> : null}
                    </span>
                    Clouds
                  </button>
                  <p className="mt-1 text-meta font-normal text-slate-300">
                    Clouds, satellites and trails are decoration, not live data. From a chosen
                    country, trails lead to its land neighbours.
                  </p>
                </>
              ) : null}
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
          className="absolute inset-x-3 bottom-3 z-20 lh-page max-h-[42%] overflow-y-auto overflow-x-hidden rounded-2xl border border-border bg-surface p-4 shadow-2xl md:inset-x-auto md:bottom-auto md:left-3 md:top-20 md:max-h-[calc(100%-6.5rem)] md:w-96"
        >
          <div className="sticky top-0 z-10 flex h-0 justify-end">
            <button
              type="button"
              aria-label="Close"
              onClick={clear}
              className="flex size-9 shrink-0 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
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
              landmark={focus?.kind === 'country' ? focus.landmark : undefined}
              onOpen={() => onOpenCountry(country.code)}
            />
          ) : city ? (
            <CityPeek
              city={city}
              country={byCode.get(city.country)}
              onOpen={() => onOpenCity(city)}
              onCountry={() => onOpenCountry(city.country)}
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
