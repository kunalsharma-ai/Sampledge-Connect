'use client';
import * as React from 'react';

/**
 * Map and outline files for the Geography & Flags arenas (built by scripts/brain-geo/build-map.mjs
 * from Natural Earth). Fetched once per page load and shared by every board.
 */
export interface GeoWorld {
  w: number;
  h: number;
  sphere: string;
  graticule: string;
  /** Countries that aren't in the games (territories, Greenland…), drawn grey. */
  others: string[];
  countries: Record<
    string,
    {
      d: string;
      /** Main body bounds [x, y, w, h] in map units. */
      box: [number, number, number, number];
      /** Capital city in map units. */
      cap: [number, number];
      /** Too small to tap: a dot here. */
      dot?: [number, number];
    }
  >;
}
export type GeoOutlines = Record<string, string>;

const cache: { world?: Promise<GeoWorld>; outlines?: Promise<GeoOutlines> } = {};
const load = <T>(url: string): Promise<T> =>
  fetch(url, { cache: 'force-cache' }).then((r) => {
    if (!r.ok) throw new Error('The map could not be loaded');
    return r.json() as Promise<T>;
  });

function useAsset<T>(
  key: 'world' | 'outlines',
  url: string,
): { data: T | null; error: string | null } {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    const p = (cache[key] ??= load(url) as never) as Promise<T>;
    p.then((d) => live && setData(d)).catch((e: Error) => {
      delete cache[key];
      if (live) setError(e.message);
    });
    return () => {
      live = false;
    };
  }, [key, url]);
  return { data, error };
}

export const useGeoWorld = () => useAsset<GeoWorld>('world', '/brain/geo/world.json');
export const useGeoOutlines = () => useAsset<GeoOutlines>('outlines', '/brain/geo/outlines.json');
/** Flags come from country-flag-icons (MIT), copied to /flags at build time (scripts/copy-flags.mjs). */
export const flagUrl = (code: string) => `/flags/${code.toUpperCase()}.svg`;

/** Map units for a [lat, lon] (the same Natural Earth projection the map was built with). */
export function geoProject(world: GeoWorld, lat: number, lon: number): [number, number] {
  // d3.geoNaturalEarth1 fitted to the sphere: recover scale from the map size.
  const l = (lon * Math.PI) / 180;
  const p = (lat * Math.PI) / 180;
  const p2 = p * p;
  const p4 = p2 * p2;
  const x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
  const y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
  // Full extent of the projection: x in ±2.7379, y in ±1.4224 (radians on the unit sphere).
  const pad = 4;
  const k = Math.min((world.w - 2 * pad) / (2 * 2.7379), (world.h - 2 * pad) / (2 * 1.4224));
  return [world.w / 2 + x * k, world.h / 2 - y * k];
}

const flagText = new Map<string, Promise<string>>();
/** The flags' drawings for the 3D pictures; undefined until all are here, null if one can't be had. */
export function useFlagSvgs(codes: readonly string[]): string[] | null | undefined {
  const key = codes.join();
  const [got, setGot] = React.useState<{ key: string; svgs: string[] | null } | null>(null);
  React.useEffect(() => {
    if (!key) return;
    let live = true;
    const one = (c: string) => {
      let p = flagText.get(c);
      if (!p) {
        p = fetch(flagUrl(c), { cache: 'force-cache' }).then((r) => {
          if (!r.ok) throw new Error('No flag');
          return r.text();
        });
        flagText.set(c, p);
        p.catch(() => flagText.delete(c));
      }
      return p;
    };
    Promise.all(key.split(',').map(one))
      .then((svgs) => live && setGot({ key, svgs }))
      .catch(() => live && setGot({ key, svgs: null }));
    return () => {
      live = false;
    };
  }, [key]);
  return got?.key === key ? got.svgs : undefined;
}
