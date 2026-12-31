/**
 * Earth Explorer's reports about the planet (docs/learning-hub.md → Earth Explorer): earthquakes from
 * the USGS, open natural events from NASA EONET and daily satellite pictures from NASA GIBS. The server
 * asks for them; a browser never talks to those services. Nothing is ever made up: when a service does
 * not answer, the page says so.
 */
export const EARTH_KINDS = {
  quake: { label: 'Earthquakes', one: 'Earthquake', colour: '#ff5d5d' },
  volcano: { label: 'Volcanoes', one: 'Volcano', colour: '#ff9b3d' },
  fire: { label: 'Fires', one: 'Fire', colour: '#ffcf4a' },
  storm: { label: 'Storms', one: 'Storm', colour: '#6fd6ff' },
  flood: { label: 'Floods', one: 'Flood', colour: '#5b8cff' },
  ice: { label: 'Icebergs and sea ice', one: 'Ice', colour: '#e8f6ff' },
  other: { label: 'Other events', one: 'Event', colour: '#c9a2ff' },
} as const;
export type EarthKind = keyof typeof EARTH_KINDS;
export type EarthFeedId = 'usgs' | 'eonet';

export interface EarthEvent {
  id: string;
  kind: EarthKind;
  name: string;
  /** [lat, lon] */
  at: [number, number];
  /** When it happened, or was last reported. */
  when: string;
  /** Strength of an earthquake, and how deep it was in kilometres. */
  mag?: number;
  depth?: number;
  /** Where a storm has been, oldest first. */
  path?: [number, number][];
  /** The report itself, on the site of who made it. */
  url: string;
  from: EarthFeedId;
}

export const EARTH_FEEDS = {
  usgs: {
    name: 'U.S. Geological Survey',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson',
    home: 'https://earthquake.usgs.gov/earthquakes/map/',
    gives: 'Earthquakes of magnitude 2.5 and more in the last 24 hours',
    every: 5 * 60_000,
  },
  eonet: {
    name: 'NASA EONET',
    url: 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=500',
    home: 'https://eonet.gsfc.nasa.gov',
    gives:
      'Fires, storms, volcanoes and ice that were reported in the last 30 days and are still open',
    every: 60 * 60_000,
  },
} as const satisfies Record<EarthFeedId, object>;
/** At most so many of one kind: more would only cover the globe. */
export const EARTH_MOST = 150;

/** One day of a satellite's measurements, laid over the globe. */
export const EARTH_LAYERS = {
  photo: {
    label: 'Satellite photo',
    text: 'The Earth with its real clouds, put together from one day of satellite passes. Where the sun does not rise it stays black.',
    // The newest satellite first; an older one stands in when it has nothing for the day.
    layers: [
      'VIIRS_NOAA21_CorrectedReflectance_TrueColor',
      'VIIRS_NOAA20_CorrectedReflectance_TrueColor',
    ],
    type: 'jpeg',
    whole: true,
  },
  rain: {
    label: 'Rain and snowfall',
    text: 'How hard it rained or snowed, measured from space at the start of the day (UTC).',
    layers: ['IMERG_Precipitation_Rate'],
    type: 'png',
    whole: false,
  },
  sea: {
    label: 'Sea temperature',
    text: 'How warm the surface of the sea was that day.',
    layers: ['GHRSST_L4_MUR_Sea_Surface_Temperature'],
    type: 'png',
    whole: false,
  },
  land: {
    label: 'Land temperature',
    text: 'How warm the ground itself was by day. It is not the air temperature of a weather report. Under clouds nothing could be measured.',
    layers: ['VIIRS_NOAA21_Land_Surface_Temp_Day', 'VIIRS_NOAA20_Land_Surface_Temp_Day'],
    type: 'png',
    whole: false,
  },
  snow: {
    label: 'Snow cover',
    text: 'Where snow and ice lay on the ground, in pink. Under clouds, and where the sun does not rise, nothing could be measured.',
    layers: ['VIIRS_NOAA21_NDSI_Snow_Cover', 'VIIRS_NOAA20_NDSI_Snow_Cover'],
    type: 'png',
    whole: false,
  },
} as const satisfies Record<string, EarthLayer>;
interface EarthLayer {
  label: string;
  text: string;
  layers: readonly string[];
  type: 'jpeg' | 'png';
  /** Covers the whole globe, so nothing is seen below it. */
  whole: boolean;
}
export type EarthLayerId = keyof typeof EARTH_LAYERS;
export const EARTH_LAYER_IDS = Object.keys(EARTH_LAYERS) as EarthLayerId[];
export const EARTH_WIDTHS = [2048, 4096] as const;
export type EarthWidth = (typeof EARTH_WIDTHS)[number];

/** `GET /v1/learning/earth` */
export interface EarthNow {
  events: EarthEvent[];
  /** When each service last answered; `ok` false: the last try failed. */
  feeds: Record<EarthFeedId, { at: string | null; ok: boolean }>;
}

export const earthPictureUrl = (layer: string, day: string, width: EarthWidth) =>
  `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?${new URLSearchParams({
    SERVICE: 'WMS',
    REQUEST: 'GetMap',
    VERSION: '1.1.1',
    LAYERS: layer,
    STYLES: '',
    SRS: 'EPSG:4326',
    BBOX: '-180,-90,180,90',
    WIDTH: String(width),
    HEIGHT: String(width / 2),
    FORMAT: layer.includes('TrueColor') ? 'image/jpeg' : 'image/png',
    TRANSPARENT: layer.includes('TrueColor') ? 'FALSE' : 'TRUE',
    TIME: day,
  }).toString()}`;

// ─── reading what the services send ─────────────────────────────────────────

const rec = (x: unknown): Record<string, unknown> =>
  x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const words = (x: unknown, most: number) =>
  typeof x === 'string'
    ? x
        .replace(/<[^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, most)
    : '';
const num = (x: unknown): number | undefined =>
  typeof x === 'number' && Number.isFinite(x) ? x : undefined;
/** A web address, of one site if asked for; anything else is dropped. */
const learnHttpUrl = (x: unknown, site?: string): string | null => {
  try {
    const u = new URL(typeof x === 'string' ? x : '');
    const its = !site || u.hostname === site || u.hostname.endsWith(`.${site}`);
    return its && /^https?:$/.test(u.protocol) && !u.username ? u.href : null;
  } catch {
    return null;
  }
};
/** [lon, lat] as GeoJSON writes it, turned round; null when it is no place on Earth. */
const place = (x: unknown): [number, number] | null => {
  const [lon, lat] = list(x).map(num);
  return lat === undefined || lon === undefined || Math.abs(lat) > 90 || Math.abs(lon) > 360
    ? null
    : [lat, ((((lon + 180) % 360) + 360) % 360) - 180];
};
const date = (x: unknown): string | null => {
  const d = typeof x === 'number' || typeof x === 'string' ? new Date(x) : null;
  return d && !Number.isNaN(+d) ? d.toISOString() : null;
};

/** The USGS summary feed (GeoJSON). Throws when it is something else. */
export function readQuakes(json: unknown): EarthEvent[] {
  const all = rec(json).features;
  if (!Array.isArray(all)) throw new Error('Not an earthquake feed');
  return all
    .flatMap((f): EarthEvent[] => {
      const p = rec(rec(f).properties);
      const where = list(rec(rec(f).geometry).coordinates);
      const at = place(where);
      const when = date(p.time);
      const id = words(rec(f).id, 60);
      const mag = num(p.mag);
      const url = learnHttpUrl(p.url, 'usgs.gov');
      // Blasts in quarries are in the feed too.
      if (!at || !when || !id || !url || mag === undefined || p.type !== 'earthquake') return [];
      const depth = num(where[2]);
      return [{ id: `usgs:${id}`, kind: 'quake', name: words(p.place, 120) || 'Earthquake', at, when, mag, ...(depth === undefined ? {} : { depth: Math.max(0, depth) }), url, from: 'usgs' }];
    })
    .sort((a, b) => b.mag! - a.mag!)
    .slice(0, EARTH_MOST);
} // prettier-ignore

const EONET_KIND: Record<string, EarthKind> = {
  wildfires: 'fire',
  severeStorms: 'storm',
  volcanoes: 'volcano',
  floods: 'flood',
  seaLakeIce: 'ice',
};
/** NASA EONET, version 3. Earthquakes are left to the USGS, so none is counted twice. */
export function readEonet(json: unknown): EarthEvent[] {
  const all = rec(json).events;
  if (!Array.isArray(all)) throw new Error('Not an event feed');
  const n = new Map<EarthKind, number>();
  return all
    .flatMap((e): EarthEvent[] => {
      const x = rec(e);
      const cat = words(rec(list(x.categories)[0]).id, 40);
      const marks = list(x.geometry)
        .map((g) => ({ type: rec(g).type, at: place(rec(g).coordinates), when: date(rec(g).date) }))
        .filter((g): g is { type: 'Point'; at: [number, number]; when: string } => g.type === 'Point' && !!g.at && !!g.when)
        .sort((a, b) => a.when.localeCompare(b.when));
      const last = marks.at(-1);
      const id = words(x.id, 60);
      // Fires that are lit on purpose, to clear dry wood, are in the list too: they say so.
      const name = words(x.title, 140).replace(/^Prescribed Fire(?: Rx)?\b/i, 'Planned burn:');
      if (!last || !id || !name || x.closed || cat === 'earthquakes' || cat === 'manmade') return [];
      const kind = EONET_KIND[cat] ?? 'other';
      const url = list(x.sources).map((s) => learnHttpUrl(rec(s).url)).find((u) => !!u) ?? EARTH_FEEDS.eonet.home;
      return [{ id: `eonet:${id}`, kind, name, at: last.at, when: last.when, ...(kind === 'storm' && marks.length > 1 ? { path: marks.slice(-60).map((m) => m.at) } : {}), url, from: 'eonet' }];
    })
    .sort((a, b) => b.when.localeCompare(a.when))
    .filter((e) => {
      const k = (n.get(e.kind) ?? 0) + 1;
      n.set(e.kind, k);
      return k <= EARTH_MOST;
    });
} // prettier-ignore

/** What a magnitude means, in the words of the USGS's magnitude classes. */
export const quakeWord = (mag: number) =>
  mag >= 8 ? 'great' : mag >= 7 ? 'major' : mag >= 6 ? 'strong' : mag >= 5 ? 'moderate' : mag >= 4 ? 'light' : 'minor'; // prettier-ignore

/** Days to try for a picture, newest first: a day is only whole once it is over everywhere. */
export const earthDays = (now: number) =>
  [1, 2, 3, 4].map((n) => new Date(now - n * 86_400_000).toISOString().slice(0, 10));
