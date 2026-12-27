'use client';
import * as React from 'react';
import {
  LEARN_FILES,
  learnCity,
  learnFile,
  learnIndex,
  learnRegionFile,
  readWorld,
  type LearnCity,
  type LearnCityRow,
  type LearnCountry,
  type LearnCoverage,
  type LearnIndex,
  type LearnRegion,
  type LearnRegionRow,
  type LearnRegionsFile,
  type LearnTopo,
  type LearnWorld,
} from '@sampledge/contracts';

/**
 * The Learning Hub's files on the web (docs/learning-hub.md → Data). Each is downloaded when it is
 * first needed, once per page load, and the browser keeps it until the data version changes.
 */
export interface LearnPhysical {
  rivers: { n: string; r: number; l: [number, number][][] }[];
  lakes: { n: string; r: number; p: [number, number][][] }[];
  /** name, lon, lat, kind, rank */
  labels: [string, number, number, string, number][];
  /** name, lon, lat, metres */
  peaks: [string, number, number, number][];
}

const get = async <T>(path: string): Promise<T> => {
  const r = await fetch(learnFile(path), { cache: 'force-cache' });
  if (!r.ok) throw new Error('The learning data could not be loaded');
  return r.json() as Promise<T>;
};
const once = <T>(load: () => Promise<T>) => {
  let kept: Promise<T> | null = null;
  return () =>
    (kept ??= load().catch((e: unknown) => {
      // Offline or an update in between: the next look tries again.
      kept = null;
      throw e;
    }));
};
export const loadCountries = once(() => get<LearnCountry[]>(LEARN_FILES.countries));
export const loadWorld = once(async (): Promise<LearnWorld> =>
  readWorld(await get<LearnTopo>(LEARN_FILES.world)),
);
export const loadPhysical = once(() => get<LearnPhysical>(LEARN_FILES.physical));
export const loadCities = once(async (): Promise<LearnCity[]> =>
  (await get<LearnCityRow[]>(LEARN_FILES.cities)).map(learnCity),
);

export const loadRegionRows = once(() => get<LearnRegionRow[]>(LEARN_FILES.regions));
export const loadCoverage = once(() => get<LearnCoverage[]>(LEARN_FILES.coverage));

/** One country's regions with their borders read; `world.shapes[].code` is the region's id. */
export interface RegionMap extends Omit<LearnRegionsFile, 'topo'> {
  code: string;
  byId: Map<string, LearnRegion>;
  world: LearnWorld | null;
}
const regionLoads = new Map<string, () => Promise<RegionMap>>();
/** The same function for the same country, so it can be given to `useLoaded`. */
export function loadRegions(code: string): () => Promise<RegionMap> {
  let load = regionLoads.get(code);
  if (!load) {
    load = once(async () => {
      const { topo, ...file } = await get<LearnRegionsFile>(learnRegionFile(code));
      return {
        ...file,
        code,
        byId: new Map(file.regions.map((r) => [r.id, r])),
        world: topo && readWorld(topo),
      };
    });
    regionLoads.set(code, load);
  }
  return load;
}
const nothing = () => new Promise<never>(() => undefined);
/** The regions of a country, or null while they load or when there is no country. */
export function useRegions(code: string | null | undefined) {
  const { data, error, retry } = useLoaded(code ? loadRegions(code) : nothing, !!code);
  return { data: data && data.code === code ? data : null, error, retry };
}

export function useLoaded<T>(load: () => Promise<T>, when = true) {
  const [state, set] = React.useState<{ data: T | null; error: string | null }>({
    data: null,
    error: null,
  });
  const [tries, setTries] = React.useState(0);
  React.useEffect(() => {
    if (!when) return;
    let live = true;
    load().then(
      (data) => live && set({ data, error: null }),
      (e: Error) => live && set({ data: null, error: e.message }),
    );
    return () => {
      live = false;
    };
  }, [load, when, tries]);
  return { ...state, retry: () => setTries((n) => n + 1) };
}

/** Search over countries at once, and over cities and regions as soon as their files are here. */
export function useLearnIndex(
  countries: LearnCountry[] | null,
  withCities: boolean,
): LearnIndex | null {
  const cities = useLoaded(loadCities, withCities).data;
  const regions = useLoaded(loadRegionRows, withCities).data;
  return React.useMemo(
    () => (countries ? learnIndex(countries, cities ?? [], regions ?? []) : null),
    [countries, cities, regions],
  );
}
