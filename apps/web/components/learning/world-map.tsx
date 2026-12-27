'use client';
import * as React from 'react';
import type { LearnCountry, LearnSpot } from '@sampledge/contracts';
import { StateView, Button, cn, useTheme } from '@sampledge/ui';
import { loadCities, loadPhysical, loadWorld, useLoaded } from '@/lib/learning';
import { prefersReducedMotion } from '@/lib/motion-pref';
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
import type { EngineInput, MapEngine } from './map-engine';

export type { MapLayers, MapStyle } from './map-paint';
export interface WorldMapHandle {
  /** Fly to a country, a point, or (null) back to the whole world. */
  go(to: { country: LearnCountry } | { at: [number, number]; span: number } | null): void;
  zoom(factor: number): void;
}
export type Marker = { at: [number, number]; name: string };

/** The middle and width of a country's main part, or a small window around its marker. */
export function countryView(
  c: LearnCountry,
  boxes: Map<string, [number, number, number, number]> | null,
): { at: [number, number]; span: number } {
  const b = boxes?.get(c.code);
  if (!b) return { at: c.at, span: 6 };
  const lat = (b[1] + b[3]) / 2;
  const span = Math.max(b[3] - b[1], (b[2] - b[0]) * Math.cos((lat * Math.PI) / 180), 1.4);
  return { at: [lat, (b[0] + b[2]) / 2], span: Math.min(95, span * 1.15) };
}

/** 3D needs WebGL 2; everything else gets the flat map with the same layers. */
let can3d: boolean | null = null;
export async function globeWorks(): Promise<boolean> {
  if (can3d == null) can3d = (await import('../games/webgl/kit')).webglSupport() === 'ok';
  return can3d;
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
  marker = null,
  onPick,
  onNo3d,
  handle,
  small,
  spin,
  className,
}: {
  countries: LearnCountry[];
  flat: boolean;
  style: MapStyle;
  layers: MapLayers;
  selected: string | null;
  marker?: Marker | null;
  onPick: (spot: LearnSpot, at: [number, number]) => void;
  /** 3D can't run here (or stopped): show the flat map instead. */
  onNo3d: () => void;
  handle?: React.Ref<WorldMapHandle>;
  small?: boolean;
  spin?: boolean;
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
  const [pictures, setPictures] = React.useState<Pictures>({});
  const [tip, setTip] = React.useState<{ spot: LearnSpot; x: number; y: number } | null>(null);
  const byCode = React.useMemo(() => new Map(countries.map((c) => [c.code, c])), [countries]);

  const paths = React.useMemo(
    () => (world.data ? buildPaths(world.data, countries) : null),
    [world.data, countries],
  );
  const data = React.useRef<LabelData | null>(null);
  if (world.data) data.current = { countries, cities: cities ?? [], nature, world: world.data };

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

  const options = { style, layers, dark, selected, marker, pictures };
  const latest = React.useRef({ options, onPick, onNo3d });
  latest.current = { options, onPick, onNo3d };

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
      onHover: (spot, x, y) => setTip(spot && (spot.code || spot.area) ? { spot, x, y } : null),
      onPick: (spot, at) => latest.current.onPick(spot, at),
      onLost: () => latest.current.onNo3d(),
      small,
      spin,
      still: prefersReducedMotion(),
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
  }, [paths, world.data, flat, small, spin]);

  React.useEffect(() => {
    engine.current?.set({ style, layers, dark, selected, marker, pictures });
  }, [ready, style, layers, dark, selected, marker, pictures]);
  React.useEffect(() => {
    if (paths && nature) {
      addNature(paths, nature);
      engine.current?.redraw();
    }
  }, [ready, paths, nature]);
  React.useEffect(() => engine.current?.set({}), [ready, cities]);

  // Asked to go somewhere before the map was ready: go once it is.
  const pending = React.useRef<Parameters<WorldMapHandle['go']>[0]>(null);
  React.useImperativeHandle(
    handle,
    () => ({
      go(to) {
        if (!engine.current || !world.data) {
          pending.current = to;
          return;
        }
        engine.current.fly(
          to && 'country' in to ? countryView(to.country, shapeBoxes(world.data)) : to,
        );
      },
      zoom: (f) => engine.current?.zoom(f),
    }),
    [world.data],
  );
  React.useEffect(() => {
    const to = pending.current;
    if (!ready || !to || !world.data) return;
    pending.current = null;
    engine.current?.fly('country' in to ? countryView(to.country, shapeBoxes(world.data)) : to);
  }, [ready, world.data]);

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
      Enter: async () => {
        const { whatIsAt } = await import('@sampledge/contracts');
        const at = m.centre();
        if (world.data) onPick(whatIsAt(world.data, ...at), at);
      },
    }[e.key];
    if (!run) return;
    e.preventDefault();
    void run();
  };

  const country = tip?.spot.code ? byCode.get(tip.spot.code) : undefined;
  return (
    <div
      ref={host}
      role="application"
      aria-label="World map. Arrow keys move, plus and minus zoom, zero shows the whole world, Enter opens the country in the middle."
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
          <span className="flex items-center gap-2">
            {country ? <Flag code={country.code} className="w-6 rounded-sm" /> : null}
            {country?.name ?? tip.spot.area?.name}
          </span>
          {tip.spot.area ? (
            <span className="mt-0.5 block text-caption font-normal text-slate-300">
              {country ? `${tip.spot.area.name}. ` : ''}
              {tip.spot.area.text}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
