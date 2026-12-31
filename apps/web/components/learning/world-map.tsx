'use client';
import * as React from 'react';
import {
  LEARN_PALETTES,
  learnPaletteOf,
  whatIsAt,
  type LearnBox,
  type LearnCountry,
  type LearnRegion,
  type LearnSpot,
} from '@sampledge/contracts';
import { StateView, Button, cn, useTheme } from '@sampledge/ui';
import { loadCities, loadPhysical, loadWorld, useLoaded, useRegions } from '@/lib/learning';
import { prefersReducedMotion } from '@/lib/motion-pref';
import { NO_INSET, type Inset } from './view-inset';
import { Flag } from '../brain/geo/geo-visuals';
import {
  PICTURE_OF,
  addNature,
  buildPaths,
  loadPicture,
  shapeBoxes,
  type LabelData,
  type MapLayers,
  type MapStyle,
  type Pictures,
} from './map-paint';
import type { SkyThemeId } from './globe-fx-themes';
import './immersive.css';
import type { EffectLevel, EngineInput, MapDot, MapEngine } from './map-engine';

export type { MapLayers, MapStyle } from './map-paint';
export type { EffectLevel, MapDot } from './map-engine';
export type { SkyThemeId } from './globe-fx-themes';

/** What a country or region wears on the globe, the same as on its page. */
const coloursOf = (id: string | null): [string, string] => {
  const p = LEARN_PALETTES[learnPaletteOf(id ?? '')];
  return [p.spark, p.bright];
};
export interface WorldMapHandle {
  /** Fly to a country, a point, or (null) back to the whole world. */
  go(
    to:
      | { country: LearnCountry }
      | { region: string }
      | { at: [number, number]; span: number }
      | null,
  ): void;
  zoom(factor: number): void;
}
const NO_DOTS: MapDot[] = [];
export type Marker = { at: [number, number]; name: string };

/** The middle and width of a country's main part, or a small window around its marker. */
export function countryView(
  c: LearnCountry,
  boxes: Map<string, [number, number, number, number]> | null,
): { at: [number, number]; span: number } {
  const b = boxes?.get(c.code);
  if (!b) return { at: c.at, span: 6 };
  return boxView(b, 1.4);
}
function boxView(b: LearnBox, least: number): { at: [number, number]; span: number } {
  const lat = (b[1] + b[3]) / 2;
  const span = Math.max(b[3] - b[1], (b[2] - b[0]) * Math.cos((lat * Math.PI) / 180), least);
  return { at: [lat, (b[0] + b[2]) / 2], span: Math.min(95, span * 1.15) };
}

/** 3D needs WebGL 2; everything else gets the flat map with the same layers. */
let can3d: boolean | null = null;
export async function globeWorks(): Promise<boolean> {
  // A "no" is asked again next time: a browser that has just restarted its graphics says no for a moment.
  if (!can3d) can3d = (await import('@sampledge/game-boards/three')).webglSupport() === 'ok';
  return can3d;
}

/**
 * Whether the flat map stands in for the globe. A globe that worked and was lost (the browser took its
 * graphics away) comes back by itself, twice; after that the person can ask for it.
 */
export function use3d() {
  const [no3d, setNo3d] = React.useState(false);
  const tries = React.useRef(0);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const lost = React.useCallback(() => {
    setNo3d(true);
    if (can3d && tries.current++ < 2)
      timer.current = setTimeout(() => setNo3d(false), 1500 * tries.current);
  }, []);
  const retry = React.useCallback(() => {
    clearTimeout(timer.current);
    can3d = null;
    setNo3d(false);
  }, []);
  return { no3d, lost, retry };
}
/** Says why the map is flat and offers the globe again. */
export function No3d({ onRetry, className }: { onRetry: () => void; className?: string }) {
  return (
    <p
      role="status"
      data-testid="learn-no3d"
      className={cn(
        'xp-glass rounded-xl px-3 py-1.5 text-center text-meta font-normal text-slate-100',
        className,
      )}
    >
      Your browser can’t show 3D right now, so you see the flat map. Turn on graphics acceleration
      in its settings, or{' '}
      <button type="button" onClick={onRetry} className="underline underline-offset-2">
        try 3D again
      </button>
      .
    </p>
  );
}

/**
 * The interactive world, as a globe or a flat map (docs/learning-hub.md → The map). Works with a
 * mouse, touch and the keyboard; everything it opens can also be reached from the country list.
 */
export function WorldMap({
  countries,
  flat,
  style,
  layers,
  selected,
  region = null,
  marker = null,
  onPick,
  onNo3d,
  handle,
  small,
  spin,
  sky = 'space',
  effects = 'rich',
  clouds = true,
  dots = NO_DOTS,
  dot = null,
  when = null,
  day,
  onDot,
  inset = NO_INSET,
  className,
}: {
  countries: LearnCountry[];
  flat: boolean;
  style: MapStyle;
  layers: MapLayers;
  selected: string | null;
  /** The chosen region of the selected country. */
  region?: string | null;
  marker?: Marker | null;
  onPick: (spot: LearnSpot, region: string | null) => void;
  /** 3D can't run here (or stopped): show the flat map instead. */
  onNo3d: () => void;
  handle?: React.Ref<WorldMapHandle>;
  small?: boolean;
  spin?: boolean;
  /** Colours of the sky round the globe, how much moves, and whether clouds drift by. */
  sky?: SkyThemeId;
  effects?: EffectLevel;
  clouds?: boolean;
  /** Things to find on it, and the chosen one. */
  dots?: MapDot[];
  dot?: string | null;
  onDot?: (id: string) => void;
  /** The moment the sun is drawn for; null = now. */
  when?: number | null;
  /** A satellite's picture of one day, over the map. */
  day?: HTMLImageElement | null;
  /** What floating panels cover. */
  inset?: Inset;
  className?: string;
}) {
  const { theme } = useTheme();
  const dark = theme.mode === 'dark';
  const host = React.useRef<HTMLDivElement>(null);
  const engine = React.useRef<MapEngine | null>(null);
  const [ready, setReady] = React.useState(0);
  const world = useLoaded(loadWorld);
  const nature = useLoaded(loadPhysical, layers.nature || style === 'physical').data;
  const cities = useLoaded(loadCities, layers.cities).data;
  const regions = useRegions(small ? null : selected).data;
  const [loaded, setPictures] = React.useState<Pictures>({});
  const [tip, setTip] = React.useState<{
    spot: LearnSpot;
    region?: LearnRegion;
    x: number;
    y: number;
    dot?: MapDot | null;
  } | null>(null);
  const pictures = React.useMemo<Pictures>(
    () => (day ? { ...loaded, day } : loaded),
    [loaded, day],
  );
  const hoverRegion = tip?.region?.id ?? null;
  const byCode = React.useMemo(() => new Map(countries.map((c) => [c.code, c])), [countries]);

  const paths = React.useMemo(
    () => (world.data ? buildPaths(world.data, countries) : null),
    [world.data, countries],
  );
  const data = React.useRef<LabelData | null>(null);
  if (world.data)
    data.current = { countries, cities: cities ?? [], nature, world: world.data, regions };

  // Pictures are only downloaded for the style on screen, smaller ones for small screens.
  const wanted = [PICTURE_OF[style], layers.night ? ('night' as const) : null].filter((x) => !!x);
  const key = wanted.join();
  React.useEffect(() => {
    let live = true;
    const size = small || Math.max(window.innerWidth, window.innerHeight) < 1100 ? 2048 : 4096;
    for (const name of wanted)
      if (!pictures[name])
        loadPicture(name, size).then(
          (img) => live && setPictures((p) => ({ ...p, [name]: img })),
          () => undefined,
        );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, small]);

  const colours = React.useMemo(() => coloursOf(selected), [selected]);
  const regionColours = React.useMemo(() => coloursOf(region), [region]);
  const options = { style, layers, dark, selected, region, hoverRegion, marker, pictures, colours, regionColours, sky, clouds, dots, dot, when }; // prettier-ignore
  /** The region at a point, when its country is the selected one. */
  const regionAt = (spot: LearnSpot, at?: [number, number]) =>
    at && layers.regions && regions?.world && spot.code === regions.code
      ? whatIsAt(regions.world, ...at).code
      : null;
  const latest = React.useRef({ options, onPick, onNo3d, onDot, regionAt });
  latest.current = { options, onPick, onNo3d, onDot, regionAt };

  React.useEffect(() => {
    if (!paths || !world.data || !host.current) return;
    let gone = false;
    const el = host.current;
    const input: EngineInput = {
      host: el,
      paths,
      world: world.data,
      data: () => data.current!,
      options: latest.current.options,
      onDot: (id) => latest.current.onDot?.(id),
      onHover: (spot, x, y, at, dot) => {
        if (spot && dot) return setTip({ spot, x, y, dot });
        if (!spot || !(spot.code || spot.area)) return setTip(null);
        const id = latest.current.regionAt(spot, at);
        setTip({ spot, region: id ? data.current!.regions!.byId.get(id) : undefined, x, y });
      },
      onPick: (spot, at) => latest.current.onPick(spot, latest.current.regionAt(spot, at)),
      onLost: () => latest.current.onNo3d(),
      small,
      spin,
      still: prefersReducedMotion(),
      effects,
    };
    const make = async () => {
      if (!flat && !(await globeWorks())) {
        latest.current.onNo3d();
        return;
      }
      const create = flat
        ? (await import('./flat-map')).createFlatMap
        : (await import('./globe')).createGlobe;
      if (gone) return;
      try {
        engine.current = create({ ...input, options: latest.current.options });
        setReady((n) => n + 1);
      } catch {
        if (!flat) latest.current.onNo3d();
      }
    };
    void make();
    return () => {
      gone = true;
      engine.current?.dispose();
      engine.current = null;
    };
  }, [paths, world.data, flat, small, spin, effects]);

  React.useEffect(() => {
    engine.current?.set({
      style,
      layers,
      dark,
      selected,
      region,
      hoverRegion,
      marker,
      pictures,
      colours,
      regionColours,
      sky,
      clouds,
      dots,
      dot,
      when,
    });
  }, [ready, style, layers, dark, selected, region, hoverRegion, marker, pictures, colours, regionColours, sky, clouds, dots, dot, when]); // prettier-ignore
  React.useEffect(() => {
    if (paths && nature) {
      addNature(paths, nature);
      engine.current?.redraw();
    }
  }, [ready, paths, nature]);
  React.useEffect(() => engine.current?.set({}), [ready, cities, regions]);
  React.useEffect(() => engine.current?.inset(inset), [ready, inset]);

  // Asked to go somewhere before the map (or the region's borders) was ready: go once it is.
  const pending = React.useRef<Parameters<WorldMapHandle['go']>[0]>(null);
  const goTo = (to: Parameters<WorldMapHandle['go']>[0]) => {
    pending.current = null;
    if (!engine.current || !world.data) pending.current = to;
    else if (to && 'region' in to) {
      const shape = regions?.world?.shapes.find((s) => s.code === to.region);
      const home = selected ? byCode.get(selected) : undefined;
      if (shape) engine.current.fly(boxView(shape.main, 0.25));
      else if (!regions) pending.current = to;
      // We have no border for it: its country then.
      else if (home) engine.current.fly(countryView(home, shapeBoxes(world.data)));
    } else
      engine.current.fly(
        to && 'country' in to ? countryView(to.country, shapeBoxes(world.data)) : to,
      );
  };
  const goLatest = React.useRef(goTo);
  goLatest.current = goTo;
  React.useImperativeHandle(
    handle,
    () => ({ go: (to) => goLatest.current(to), zoom: (f) => engine.current?.zoom(f) }),
    [],
  );
  React.useEffect(() => {
    if (ready && pending.current) goLatest.current(pending.current);
  }, [ready, world.data, regions]);

  const keys = (e: React.KeyboardEvent) => {
    const m = engine.current;
    if (!m || e.ctrlKey || e.metaKey || e.altKey) return;
    const step = 0.18;
    const run = {
      ArrowLeft: () => m.nudge(-step, 0),
      ArrowRight: () => m.nudge(step, 0),
      ArrowUp: () => m.nudge(0, -step),
      ArrowDown: () => m.nudge(0, step),
      '+': () => m.zoom(1.5),
      '=': () => m.zoom(1.5),
      '-': () => m.zoom(1 / 1.5),
      '0': () => m.fly(null),
      Enter: () => {
        const at = m.centre();
        if (!world.data) return;
        const spot = whatIsAt(world.data, ...at);
        onPick(spot, regionAt(spot, at));
      },
    }[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  };

  const country = tip?.spot.code ? byCode.get(tip.spot.code) : undefined;
  return (
    <div
      ref={host}
      role="application"
      aria-label="World map. Arrow keys move, plus and minus zoom, zero shows the whole world, Enter opens the country or region in the middle."
      tabIndex={0}
      onKeyDown={keys}
      data-testid="world-map"
      data-ready={ready > 0}
      data-view={flat ? '2d' : '3d'}
      className={cn(
        'relative h-full w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        className,
      )}
    >
      {world.error ? (
        <StateView
          state="error"
          title="The map could not be loaded"
          className="absolute inset-0"
          action={<Button onClick={world.retry}>Try again</Button>}
        />
      ) : !ready ? (
        <StateView
          state="loading"
          title="Loading the world…"
          className="absolute inset-0 [&_h3]:text-white"
        />
      ) : null}
      {tip ? (
        <div
          className="pointer-events-none absolute z-20 max-w-64 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-950/90 px-3 py-2 text-label text-white shadow-lg"
          style={{
            left: Math.max(90, Math.min((host.current?.clientWidth ?? 0) - 90, tip.x)),
            top: Math.max(64, tip.y - 14),
          }}
        >
          {tip.dot ? <span>{tip.dot.name}</span> : null}
          <span className={cn('flex items-center gap-2', tip.dot && 'hidden')}>
            {country ? <Flag code={country.code} className="w-6 rounded-sm" /> : null}
            {tip.region ? `${tip.region.name}, ` : ''}
            {country?.name ?? tip.spot.area?.name}
          </span>
          {tip.spot.area && !tip.dot ? (
            <span className="mt-0.5 block text-meta font-normal text-slate-300">
              {country ? `${tip.spot.area.name}. ` : ''}
              {tip.spot.area.text}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
