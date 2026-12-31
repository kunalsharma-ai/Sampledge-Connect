'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Box,
  Check,
  Clock,
  ChevronDown,
  ChevronUp,
  Compass,
  Layers,
  Map as MapIcon,
  Minus,
  MoonStar,
  PanelRight,
  Plus,
  RotateCcw,
  Scale,
  Satellite as SatelliteIcon,
  Shuffle,
  Users,
  X,
} from 'lucide-react';
import {
  EARTH_LAYERS,
  EARTH_LAYER_IDS,
  GEO_LANDMARKS,
  LEARN_CONTINENTS,
  LEARN_PALETTES,
  LEARN_SOURCES,
  learnAbout,
  learnNumber,
  learnPaletteOf,
  learnShort,
  learnStatus,
  type EarthLayerId,
  type LearnContinent,
  type LearnArea,
  type LearnCity,
  type LearnCountry,
  type LearnHit,
  type LearnIndex,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { loadCities, loadFacts, useLoaded, useRegions, type SearchRow } from '@/lib/learning';
import { Flag } from '../brain/geo/geo-visuals';
import { CONTINENT_COLOURS, CONTINENT_SPAN } from './continents';
import { EARTH_FINDS, FINDS, FindList, FindNote, SatelliteNote, SunPanel, WORLD_FINDS, aboutFind, dotsOf, iconOf, saveOf, useFinds, useSatellite, useSunTime, type Find, type FindId } from './finds'; // prettier-ignore
import { HideTool, HudCard, Immersive, ShowTools, Tool, ViewTools, useInset, useTour, type HudFact } from './immersive'; // prettier-ignore
import { useKit } from './kit';
import { KIND_ICON, Pic, useLibrary } from './library';
import { LearnSearch } from './learn-ui';
import { CountryCompare } from './country-compare';
import { CityPeek, CountryPeek, RegionPeek } from './peek';
import { SKY_THEMES } from './globe-fx-themes';
import {
  No3d,
  WorldMap,
  use3d,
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
const GLOBE_LAYERS: { id: keyof MapLayers; label: string }[] = [
  { id: 'markers', label: 'Beating country markers' },
];
export const START_LAYERS: MapLayers = {
  borders: true,
  names: true,
  capitals: true,
  regions: true,
  cities: false,
  nature: false,
  night: false,
  markers: true,
  towers: false,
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

/** World Explorer: the map fills the screen, everything else floats on it (docs/learning-hub.md). */
export function Explorer({
  countries,
  index,
  byCode,
  start,
  startStyle,
  earth,
  find,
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
  /** Earth Explorer: the planet itself, with day and night, rivers and mountains, without borders. */
  earth?: boolean;
  /** What stands on the globe at the start. */
  find?: FindId;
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
  const { no3d, lost, retry } = use3d();
  const [style, setStyle] = React.useState<MapStyle>(startStyle ?? 'satellite');
  const [layers, setLayers] = React.useState<MapLayers>({
    ...START_LAYERS,
    nature: startStyle === 'physical' || !!earth,
    ...(earth
      ? { borders: false, names: false, capitals: false, markers: false, night: true }
      : {}),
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
  const [continent, setContinent] = React.useState<LearnContinent | null>(null);
  const effects: EffectLevel =
    motion === 'off' || !policy.effects.ambient
      ? 'off'
      : motion === 'calm' && look.effects === 'rich'
        ? 'light'
        : look.effects;
  /** One box of settings is open at a time. */
  const [box, setBox] = React.useState<'layers' | 'sun' | 'sky' | null>(null);
  const menu = box !== null;
  const setMenu = (on: boolean) => setBox(on ? 'layers' : null);
  // What is to be found on the globe: today's reports, mountains, landmarks.
  const [findId, setFindId] = React.useState<FindId | null>(find ?? (earth ? 'now' : null));
  const finds = useFinds(findId);
  const [found, setFound] = React.useState<Find | null>(null);
  const dots = React.useMemo(() => dotsOf(finds?.list ?? []), [finds]);
  const [satId, setSatId] = React.useState<EarthLayerId | null>(null);
  const [satTries, setSatTries] = React.useState(0);
  const sat = useSatellite(satId, satTries);
  const sun = useSunTime();
  const library = useLibrary();
  /** The panel with everything about a place; the small card is there without it. */
  const [side, setSide] = React.useState(false);
  /** The country the chosen one is compared with. */
  const [versus, setVersus] = React.useState<string | null>(null);
  const [tall, setTall] = React.useState(false);
  const [hidden, setHidden] = React.useState(false);
  const map = React.useRef<WorldMapHandle>(null);
  const root = React.useRef<HTMLDivElement>(null);
  const free = React.useRef<HTMLDivElement>(null);
  const inset = useInset(root, free, hidden);
  const name = earth ? 'Earth Explorer' : 'World Explorer';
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
  const toFind = (f: Find) => {
    setArea(null);
    setContinent(null);
    setFocus(null);
    setSide(false);
    setMenu(false);
    setFound(f);
    map.current?.go({ at: f.at, span: f.span });
  };
  React.useEffect(() => {
    setVersus(null);
    if (focus) setFound(null);
  }, [focus]);
  const visited = React.useRef(onVisit);
  visited.current = onVisit;
  React.useEffect(() => {
    if (focus) visited.current(focus);
  }, [focus]);
  // The tour goes to well-known and little-known places alike, in a new order every time.
  const stops = React.useMemo(() => {
    const list = countries.filter((c) => c.map && (c.status === 'un' || c.status === 'observer'));
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j]!, list[i]!];
    }
    return list;
  }, [countries]);
  // With points on the globe, the tour goes from one to the next.
  const seen = finds?.list.slice(0, 20) ?? [];
  const length = seen.length || stops.length;
  const tour = useTour(length, (i) => {
    if (seen.length) {
      setHidden(false);
      return toFind(seen[i % seen.length]!);
    }
    setArea(null);
    setContinent(null);
    setSide(false);
    setHidden(false);
    setMenu(false);
    setFocus({ kind: 'country', code: stops[i]!.code });
  });
  const chooseFinds = (id: FindId) => {
    tour.stop();
    setFound(null);
    setFocus(null);
    setArea(null);
    setContinent(null);
    setSide(false);
    setMenu(false);
    setFindId((was) => (was === id ? null : id));
    map.current?.go(null);
  };
  const toContinent = (id: LearnContinent) => {
    tour.stop();
    setArea(null);
    setFocus(null);
    setFound(null);
    setSide(false);
    setMenu(false);
    setContinent(id);
    const c = LEARN_CONTINENTS[id];
    map.current?.go({ at: c.at, span: CONTINENT_SPAN[id] });
  };

  const known = useLoaded(loadFacts, !!country).data;
  const facts = React.useMemo<HudFact[]>(() => {
    if (!country) return [];
    const more = (known ?? []).filter((f) => f.cc === country.code);
    return [...learnAbout(country, countries), ...more].map((f) => ({
      title: f.title,
      text: f.text,
      source: LEARN_SOURCES[f.source].name,
    }));
  }, [country, countries, known]);

  const open = (h: LearnHit) => {
    tour.stop();
    setContinent(null);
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
    tour.stop();
    setFound(null);
    setContinent(null);
    setFocus(null);
    setArea(null);
  };
  const has = !!(country || city || area);
  const panel = (has || (!!finds?.list.length && !found)) && side;
  const world = countries.filter((c) => c.continents[0] === continent);
  /** A neighbour to start with, or the most crowded country. */
  const rival = (c: LearnCountry) =>
    [...countries]
      .filter((x) => x.code !== c.code && x.map)
      .sort(
        (x, y) =>
          +c.borders.includes(y.code) - +c.borders.includes(x.code) ||
          (y.pop?.v ?? 0) - (x.pop?.v ?? 0),
      )[0]!.code;
  const other = country && versus ? byCode.get(versus) : undefined;
  const card = () => {
    if (panel || menu) return null;
    const shared = { tour, length, onClose: clear };
    if (found) {
      const about = aboutFind(found);
      const { event, thing } = found;
      const Icon = event ? iconOf(event.kind) : (KIND_ICON[thing!.t.kind] ?? Compass);
      return (
        <HudCard
          key={found.id}
          {...shared}
          id={found.id}
          title={found.name}
          {...about}
          colour={found.colour}
          art={thing ? <Pic q={thing.t.q} kind={thing.t.kind} className="size-12 rounded-xl" /> : <span className="flex size-11 items-center justify-center rounded-full text-[#0b1437]" style={{ background: found.colour }}><Icon aria-hidden className="size-6" /></span>}
          save={saveOf(found)}
          onMore={() => {
            tour.stop();
            if (thing) library.open(thing.t, thing.shelf);
            else window.open(event!.url, '_blank', 'noopener,noreferrer');
          }}
          data-testid="learn-card"
        />
      );
    }
    if (area) return <HudCard key={area.name} {...shared} id={area.name} title={area.name} text="Status disputed" colour="#ffd166" facts={[{ text: area.text, source: LEARN_SOURCES.naturalearth.name }]} more="See who claims it" onMore={() => setSide(true)} data-testid="learn-card" />;
    if (country) {
      const p = LEARN_PALETTES[learnPaletteOf(country.code)];
      const stats: [string, string][] = [
        ['Capital', country.capitals.map((x) => x.name).join(', ')],
        ['People', country.pop ? learnShort(country.pop.v) : ''],
        ['Area', country.area ? `${learnShort(country.area)} km²` : ''],
      ];
      return (
        <HudCard
          key={`${country.code}${regionId}`}
          {...shared}
          id={`${country.code}${regionId}`}
          title={region?.name ?? country.name}
          text={region ? `${region.type}, ${country.name}` : [learnStatus(country, (x) => byCode.get(x)?.name), ...country.continents.map((k) => LEARN_CONTINENTS[k].name)].join(' · ')}
          colour={p.bright}
          art={<Flag code={country.code} alt="" className="w-12 rounded-md shadow-lg" />}
          stats={region ? [] : stats.filter((x) => x[1])}
          facts={facts}
          more={region ? 'About this region' : 'Read more'}
          onMore={() => { tour.stop(); setSide(true); }}
          extra={region ? undefined : <button type="button" data-testid="learn-compare-open" onClick={() => { tour.stop(); setVersus(rival(country)); setSide(true); }} className="flex h-10 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-label text-white hover:bg-white/25"><Scale aria-hidden className="size-4" /> Compare</button>}
          data-testid="learn-card"
        />
      );
    }
    if (city) return <HudCard key={city.name} {...shared} id={`${city.name}${city.at}`} title={city.name} text={`${city.capital === 2 ? 'Capital of' : 'City in'} ${byCode.get(city.country)?.name ?? city.country}`} colour="#7bcfff" art={<Flag code={city.country} alt="" className="w-12 rounded-md shadow-lg" />} stats={city.pop ? [['People, estimate', learnShort(city.pop)]] : []} facts={[]} onMore={() => setSide(true)} data-testid="learn-card" />;
    if (continent) {
      const people = world.reduce((n, c) => n + (c.pop?.v ?? 0), 0);
      const top = [...world].sort((a, b) => (b.pop?.v ?? 0) - (a.pop?.v ?? 0))[0];
      const wide = [...world].sort((a, b) => (b.area ?? 0) - (a.area ?? 0))[0];
      return (
        <HudCard
          key={continent}
          {...shared}
          id={continent}
          title={LEARN_CONTINENTS[continent].name}
          text="Press a beating point to open its country."
          colour={CONTINENT_COLOURS[continent]}
          stats={[['Places', learnNumber(world.length)], ...(people ? [['People', learnShort(people)] as [string, string]] : [])]}
          facts={[
            ...(top?.pop ? [{ title: 'Most people', text: `${top.name}, with about ${learnShort(top.pop.v)} in ${top.pop.y}.`, source: LEARN_SOURCES[top.pop.src].name }] : []),
            ...(wide?.area && world.length > 1 ? [{ title: 'Largest', text: `${wide.name}, with ${learnShort(wide.area)} km².`, source: LEARN_SOURCES.countries.name }] : []),
          ]}
          more="All its countries"
          onMore={() => onOpenContinent(continent)}
          data-testid="learn-card"
        />
      );
    }
    return null;
  }; // prettier-ignore

  return (
    <Immersive
      ref={root}
      data-testid="learn-explorer"
      onEscape={() => (menu ? setMenu(false) : hidden ? setHidden(false) : setSide(false))}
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
        // Real clouds and drawn ones are never mixed.
        clouds={look.clouds && satId !== 'photo'}
        dots={dots}
        dot={found?.id ?? null}
        onDot={(id) => {
          tour.stop();
          const f = finds?.list.find((x) => x.id === id);
          if (f) toFind(f);
        }}
        when={sun.when}
        day={sat.img}
        effects={effects}
        inset={inset}
        className="absolute inset-0"
        onNo3d={lost}
        onPick={(spot, picked) => {
          tour.stop();
          setMenu(false);
          setContinent(null);
          setFound(null);
          setArea(spot.area);
          if (spot.code)
            setFocus({ kind: 'country', code: spot.code, region: picked ?? undefined });
          else setFocus(null);
        }}
      />
      {hidden ? (
        <ShowTools onShow={() => setHidden(false)} />
      ) : (
        <div className="xp-hud" data-panel={panel ? '' : undefined}>
          <header className="xp-top relative z-10">
            <Tool label={'Back to the Discovery Hub'} onClick={onBack}>
              <ArrowLeft aria-hidden />
            </Tool>
            <h1 className="xp-large xp-glass flex h-11 shrink-0 items-center rounded-2xl px-4 text-label font-semibold text-white">
              {name}
            </h1>
            <h1 className="xp-small sr-only">{name}</h1>
            <LearnSearch
              index={index}
              onOpen={open}
              onThing={onThing}
              onFocus={onCities}
              onDark
              placeholder="Search the world"
              className="min-w-0 max-w-md flex-1"
            />
            <span className="xp-large !pointer-events-none flex-1" />
            {has || (finds?.list.length && !found) ? (
              <Tool
                label={side ? 'Hide the information' : 'Show the information'}
                aria-expanded={side}
                className="xp-large"
                onClick={() => setSide((x) => !x)}
              >
                <PanelRight aria-hidden />
              </Tool>
            ) : null}
            <ViewTools onClear={() => setHidden(true)} />
          </header>

          <div ref={free} className="xp-free !pointer-events-none" />
          {card()}

          <div className="xp-tools" role="group" aria-label="View">
            {!flatOnly ? (
              <Tool
                label={isFlat ? 'Show the 3D globe' : 'Show the flat map'}
                title={isFlat ? '3D globe' : 'Flat map'}
                data-testid="learn-3d"
                onClick={() => (no3d ? retry() : setFlat((f) => !f))}
              >
                {isFlat ? <Box aria-hidden /> : <MapIcon aria-hidden />}
              </Tool>
            ) : null}
            <Tool label="Zoom in" onClick={() => map.current?.zoom(1.7)}>
              <Plus aria-hidden />
            </Tool>
            <Tool label="Zoom out" onClick={() => map.current?.zoom(1 / 1.7)}>
              <Minus aria-hidden />
            </Tool>
            <Tool
              label="Show the whole world"
              onClick={() => {
                clear();
                map.current?.go(null);
              }}
            >
              <RotateCcw aria-hidden />
            </Tool>
            <Tool
              label="Day and night"
              title="Day and night right now"
              aria-pressed={layers.night}
              onClick={() => setLayers((l) => ({ ...l, night: !l.night }))}
            >
              <MoonStar aria-hidden />
            </Tool>
            {earth ? (
              <>
                <Tool
                  label="Move the sun"
                  title="Another hour or season"
                  aria-expanded={box === 'sun'}
                  data-testid="learn-sun-open"
                  onClick={() => {
                    setLayers((l) => ({ ...l, night: true }));
                    setBox((b) => (b === 'sun' ? null : 'sun'));
                  }}
                >
                  <Clock aria-hidden />
                </Tool>
                <Tool
                  label="Satellite data"
                  title="Real clouds, rain and temperature"
                  aria-expanded={box === 'sky'}
                  data-testid="learn-satellite-open"
                  onClick={() => setBox((b) => (b === 'sky' ? null : 'sky'))}
                >
                  <SatelliteIcon aria-hidden />
                </Tool>
              </>
            ) : null}
            {!isFlat && !earth ? (
              <Tool
                label="Population towers"
                aria-pressed={!!layers.towers}
                data-testid="learn-towers"
                onClick={() => setLayers((l) => ({ ...l, towers: !l.towers }))}
              >
                <Users aria-hidden />
              </Tool>
            ) : null}
            <Tool
              label="Map style and layers"
              aria-expanded={box === 'layers'}
              data-testid="learn-layers"
              onClick={() => setBox((b) => (b === 'layers' ? null : 'layers'))}
            >
              <Layers aria-hidden />
            </Tool>
            <HideTool className="xp-small" onHide={() => setHidden(true)} />
            {box === 'sun' ? <SunPanel sun={sun} /> : null}
            {box === 'sky' ? (
              <div className="xp-pop xp-glass xp-rise text-white" data-testid="learn-sky">
                <p className="text-label">What satellites measured</p>
                <p className="mt-1 text-meta font-normal text-slate-300">
                  From NASA, one day at a time. The day stands under the globe. It is not live.
                </p>
                <div role="radiogroup" aria-label="Satellite data" className="mt-3 space-y-2">
                  {[null, ...EARTH_LAYER_IDS].map((id) => (
                    <button
                      key={id ?? 'none'}
                      type="button"
                      role="radio"
                      aria-checked={satId === id}
                      onClick={() => setSatId(id)}
                      className={cn(
                        'flex min-h-10 w-full items-center rounded-lg border px-3 py-1.5 text-left text-label',
                        satId === id
                          ? 'border-sky-300 bg-sky-700'
                          : 'border-white/20 hover:bg-white/10',
                      )}
                    >
                      {id ? EARTH_LAYERS[id].label : 'None: the map as it is'}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {box === 'layers' ? (
              <div className="xp-pop xp-glass xp-rise text-white">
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
                {[...LAYERS, ...(isFlat ? [] : GLOBE_LAYERS)].map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    role="checkbox"
                    aria-checked={!!layers[l.id]}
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

          <div className="xp-dock">
            {layers.towers && !isFlat ? (
              <p className="xp-glass rounded-xl px-3 py-1.5 text-center text-meta font-normal text-slate-100">
                The taller the tower, the more people. Heights are to scale. Source: World Bank.
              </p>
            ) : null}
            {satId ? (
              <SatelliteNote layer={satId} sat={sat} onRetry={() => setSatTries((n) => n + 1)} />
            ) : null}
            {finds && !found ? (
              <FindNote
                finds={finds}
                onList={() => {
                  tour.stop();
                  setSide(true);
                }}
              />
            ) : null}
            {no3d && !flatOnly ? <No3d onRetry={retry} /> : null}
            {flatOnly ? (
              <p className="xp-glass rounded-xl px-3 py-1.5 text-center text-meta font-normal text-slate-100">
                The 3D globe is switched off here, so you see the flat map.
              </p>
            ) : null}
            <nav aria-label="Places to explore" className="xp-row xp-glass">
              <button
                type="button"
                aria-pressed={tour.on}
                data-testid="learn-tour"
                onClick={() => (tour.on ? tour.stop() : tour.start())}
                className="xp-chip bg-gradient-to-br from-[#5b3cc4] to-[#1f6fc9]"
                style={{ '--xp-c': '#7bcfff' } as React.CSSProperties}
              >
                {tour.on ? (
                  <X aria-hidden className="size-6" />
                ) : (
                  <Compass aria-hidden className="size-6" />
                )}
                <span className="text-meta">{tour.on ? 'End tour' : 'Tour'}</span>
              </button>
              <button
                type="button"
                data-testid="learn-surprise"
                className="xp-chip"
                onClick={() => {
                  tour.stop();
                  setContinent(null);
                  setArea(null);
                  void surprise(countries).then(setFocus);
                }}
              >
                <Shuffle aria-hidden className="size-6" />
                <span className="text-meta">Surprise me</span>
              </button>
              {(earth ? EARTH_FINDS : WORLD_FINDS).map((id) => {
                const { label, icon: Icon, colour } = FINDS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={findId === id}
                    data-testid={`learn-find-${id}`}
                    onClick={() => chooseFinds(id)}
                    className="xp-chip"
                    style={{ '--xp-c': colour } as React.CSSProperties}
                  >
                    <Icon aria-hidden className="size-6" style={{ color: colour }} />
                    <span className="whitespace-nowrap text-meta">{label}</span>
                  </button>
                );
              })}
              {(Object.keys(LEARN_CONTINENTS) as LearnContinent[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={continent === id}
                  onClick={() => toContinent(id)}
                  className="xp-chip"
                  style={{ '--xp-c': CONTINENT_COLOURS[id] } as React.CSSProperties}
                >
                  <ContinentDot colour={CONTINENT_COLOURS[id]} />
                  <span className="whitespace-nowrap text-meta">{LEARN_CONTINENTS[id].name}</span>
                </button>
              ))}
            </nav>
          </div>

          {panel ? (
            <aside
              aria-label="Information"
              data-testid="learn-panel"
              data-tall={tall || undefined}
              className="xp-panel !border-border bg-surface text-text"
            >
              <div className="flex h-12 shrink-0 items-center gap-1 border-b border-border px-2">
                <p className="min-w-0 flex-1 truncate px-2 text-label text-text">
                  {region?.name ??
                    country?.name ??
                    city?.name ??
                    area?.name ??
                    (finds ? FINDS[finds.id].label : '')}
                </p>
                <PanelButton
                  label={tall ? 'Smaller panel' : 'Larger panel'}
                  className="xp-small"
                  onClick={() => setTall((t) => !t)}
                >
                  {tall ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
                </PanelButton>
                <PanelButton label="Close" onClick={() => setSide(false)}>
                  <X aria-hidden />
                </PanelButton>
              </div>
              <div className="xp-scroll min-h-0 flex-1 p-4">
                {!has && finds ? <FindList finds={finds} onPick={toFind} /> : null}
                {area ? (
                  <AreaNote
                    area={area}
                    byCode={byCode}
                    onOpen={(code) => setFocus({ kind: 'country', code })}
                  />
                ) : null}
                {country && other ? (
                  <CountryCompare
                    a={country}
                    b={other}
                    countries={countries}
                    onChange={setVersus}
                    onShow={(code) => setFocus({ kind: 'country', code })}
                  />
                ) : country && region ? (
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
              </div>
            </aside>
          ) : null}
        </div>
      )}
    </Immersive>
  );
}

const ContinentDot = ({ colour }: { colour: string }) => (
  <span
    aria-hidden
    className="block size-6 rounded-full"
    style={{
      background: `radial-gradient(circle at 32% 28%, #fff, ${colour} 38%, color-mix(in srgb, ${colour} 40%, #050a20))`,
      boxShadow: `0 0 14px ${colour}66`,
    }}
  />
);
function PanelButton({
  label,
  className,
  children,
  ...rest
}: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-xl text-text hover:bg-surface-raised [&_svg]:size-4.5',
        className,
      )}
    >
      {children}
    </button>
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
    <div className="mb-3 rounded-xl border border-border bg-surface-raised p-3">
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
