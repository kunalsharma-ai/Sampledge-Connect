'use client';
import * as React from 'react';
import {
  Activity, Building, Droplets, Flame, FlameKindling, Gem, Landmark, List, Mountain, Palmtree, Radio, Sun, Tornado, Trees, Waves, type LucideIcon,
} from 'lucide-react'; // prettier-ignore
import {
  EARTH_FEEDS,
  EARTH_KINDS,
  EARTH_LAYERS,
  learnNorm,
  learnNumber,
  quakeWord,
  type EarthEvent,
  type EarthKind,
  type EarthLayerId,
  type EarthNow,
  type LearnShelf,
  type LearnThing,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { API_URL } from '@/lib/config';
import { loadShelf } from '@/lib/learning';
import type { HudFact } from './immersive';
import { useKit } from './kit';
import { KIND_ICON, itemOf, kindName, thingLine } from './library';
import type { MapDot } from './map-engine';
import { useMine } from './me';

/**
 * What can be found on the globe (docs/learning-hub.md → Earth Explorer): reports of today from the
 * USGS and NASA, and mountains, rivers and famous places from the library. Reports and reference are
 * never mixed in one list, and each says where it comes from.
 */
export interface Find {
  id: string;
  name: string;
  at: [number, number];
  colour: string;
  size: number;
  beat?: boolean;
  path?: [number, number][];
  line: string;
  /** How wide a piece of the Earth to show, in degrees. */
  span: number;
  event?: EarthEvent;
  thing?: { t: LearnThing; shelf: LearnShelf };
}
type Live = 'now' | EarthKind;
interface Set {
  label: string;
  icon: LucideIcon;
  colour: string;
  live?: Live;
  shelf?: LearnShelf;
  pick?: (t: LearnThing, i: number) => boolean;
}
const kind = (label: string, icon: LucideIcon, colour: string, k: string): Set => ({ label, icon, colour, shelf: 'nature', pick: (t) => t.kind === k }); // prettier-ignore
export const FINDS = {
  now: { label: 'Live now', icon: Radio, colour: '#ff5d8f', live: 'now' },
  quakes: { label: 'Earthquakes', icon: Activity, colour: EARTH_KINDS.quake.colour, live: 'quake' },
  fires: { label: 'Fires', icon: FlameKindling, colour: EARTH_KINDS.fire.colour, live: 'fire' },
  storms: { label: 'Storms', icon: Tornado, colour: EARTH_KINDS.storm.colour, live: 'storm' },
  active: { label: 'Active volcanoes', icon: Flame, colour: EARTH_KINDS.volcano.colour, live: 'volcano' },
  mountains: kind('Mountains', Mountain, '#e6d3b8', 'mountain'),
  volcanoes: kind('Famous volcanoes', Flame, '#ff8a5c', 'volcano'),
  rivers: kind('Rivers', Waves, '#6fc3ff', 'river'),
  lakes: kind('Lakes', Droplets, '#5be0e6', 'lake'),
  deserts: kind('Deserts', Sun, '#ffc861', 'desert'),
  forests: kind('Forests', Trees, '#6fdc8c', 'forest'),
  islands: kind('Islands', Palmtree, '#a5f0c5', 'island'),
  parks: kind('National parks', Trees, '#b7e36a', 'park'),
  landmarks: { label: 'Landmarks', icon: Building, colour: '#ffd166', shelf: 'heritage', pick: (t) => t.kind === 'landmark' },
  heritage: { label: 'World Heritage', icon: Landmark, colour: '#f7a8ff', shelf: 'heritage', pick: (t) => t.kind === 'heritage' },
  hidden: { label: 'Hidden places', icon: Gem, colour: '#8affc1', shelf: 'heritage', pick: (t, i) => i > 900 && t.kind === 'heritage' && t.text.length > 25 },
} as const satisfies Record<string, Set>; // prettier-ignore
export type FindId = keyof typeof FINDS;
export const EARTH_FINDS: FindId[] = ['now', 'quakes', 'active', 'fires', 'storms', 'mountains', 'volcanoes', 'rivers', 'lakes', 'deserts', 'forests', 'islands']; // prettier-ignore
export const WORLD_FINDS: FindId[] = ['landmarks', 'heritage', 'hidden', 'mountains', 'rivers', 'islands', 'parks']; // prettier-ignore
const MOST = 160;

const HOUR = 3_600_000;
const SPAN: Record<string, number> = { mountain: 7, volcano: 7, river: 26, lake: 12, desert: 26, forest: 14, island: 14, park: 9 }; // prettier-ignore

function ofEvent(e: EarthEvent, now: number): Find {
  const k = EARTH_KINDS[e.kind];
  return {
    id: e.id,
    name: e.mag === undefined ? e.name : `M ${e.mag.toFixed(1)}, ${e.name}`,
    at: e.at,
    colour: k.colour,
    size: e.mag === undefined ? 11 : 7 + Math.max(0, e.mag - 2.5) * 3.4,
    beat: e.kind === 'storm' || now - Date.parse(e.when) < 6 * HOUR,
    path: e.path,
    line: `${k.one}, ${ago(e.when, now)}`,
    span: e.kind === 'storm' ? 34 : e.kind === 'fire' ? 9 : 18,
    event: e,
  };
}
const ofThing = (t: LearnThing, shelf: LearnShelf, colour: string): Find => ({
  id: t.q,
  name: t.name,
  at: t.at!,
  colour,
  size: 10,
  line: thingLine(t, shelf),
  span: SPAN[t.kind] ?? 5,
  thing: { t, shelf },
});
export function ago(iso: string, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (min < 60) return min < 2 ? 'just now' : `${min} minutes ago`;
  const h = Math.round(min / 60);
  if (h < 48) return h === 1 ? 'an hour ago' : `${h} hours ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
}

/** The reports, asked for again every five minutes while they are on the globe. */
export function useEarthNow(on: boolean) {
  const { call } = useMine();
  const [state, set] = React.useState<{ now: EarthNow | null; failed: boolean }>({
    now: null,
    failed: false,
  });
  const [tries, setTries] = React.useState(0);
  React.useEffect(() => {
    if (!on || !call) return;
    let live = true;
    const ask = () => {
      if (document.hidden) return;
      call<EarthNow>('GET', '/v1/learning/earth').then(
        (now) => live && set({ now, failed: false }),
        () => live && set((s) => ({ ...s, failed: true })),
      );
    };
    ask();
    const t = setInterval(ask, EARTH_FEEDS.usgs.every);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [on, call, tries]);
  return { ...state, can: !!call, retry: () => setTries((n) => n + 1) };
}

export interface Finds {
  id: FindId;
  list: Find[];
  loading: boolean;
  /** Nothing could be loaded. */
  failed: boolean;
  retry: () => void;
  now: EarthNow | null;
}
export function useFinds(id: FindId | null): Finds | null {
  const set: Set | null = id && FINDS[id];
  const live = set?.live;
  const earth = useEarthNow(!!live);
  const [shelf, setShelf] = React.useState<{ of: LearnShelf; all: LearnThing[] } | null>(null);
  const [broken, setBroken] = React.useState(false);
  const [tries, setTries] = React.useState(0);
  const from = set?.shelf;
  React.useEffect(() => {
    if (!from) return;
    let here = true;
    setBroken(false);
    loadShelf(from)().then(
      (all) => here && setShelf({ of: from, all }),
      () => here && setBroken(true),
    );
    return () => {
      here = false;
    };
  }, [from, tries]);
  const list = React.useMemo<Find[]>(() => {
    if (!set) return [];
    if (live) {
      const now = Date.now();
      const all = (earth.now?.events ?? []).filter((e) => live === 'now' || e.kind === live);
      return all.map((e) => ofEvent(e, now)).sort((a, b) => b.size - a.size);
    }
    if (shelf?.of !== from) return [];
    const found = shelf!.all.filter((t, i) => t.at && set.pick!(t, i));
    // A new handful of hidden places every day, the same for everybody.
    const day = Math.floor(Date.now() / 86_400_000);
    const some = id === 'hidden' ? found.filter((_, i) => (i * 7 + day) % 5 === 0) : found;
    return some.slice(0, MOST).map((t) => ofThing(t, from!, set.colour));
  }, [id, set, live, earth.now, shelf, from]);
  return React.useMemo(
    () =>
      id && {
        id,
        list,
        loading: live ? earth.can && !earth.now && !earth.failed : !broken && shelf?.of !== from,
        failed: live ? !earth.can || (earth.failed && !earth.now) : broken,
        retry: live ? earth.retry : () => setTries((n) => n + 1),
        now: live ? earth.now : null,
      },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, list, live, earth.now, earth.failed, earth.can, broken, shelf, from],
  );
}
export const dotsOf = (list: readonly Find[]): MapDot[] =>
  list.map(({ id, at, name, colour, size, beat, path }) => ({ id, at, name, colour, size, beat, path })); // prettier-ignore

/** What the small card says about it. */
export function aboutFind(f: Find): { text: string; stats: [string, string][]; facts: HudFact[]; more: string } {
  const e = f.event;
  if (!e) {
    const { t, shelf } = f.thing!;
    return {
      text: [kindName(t, shelf), f.line].filter((x, i, l) => x && l.indexOf(x) === i).join(' · '),
      stats: [],
      facts: t.text ? [{ text: `${t.text}${/[.…!?]$/.test(t.text) ? '' : '.'}`, source: 'Wikidata' }] : [],
      more: 'Read more',
    };
  }
  const when = new Date(e.when).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const source = EARTH_FEEDS[e.from].name;
  if (e.kind === 'quake')
    return {
      text: `${f.line}.`,
      stats: [['Magnitude', e.mag!.toFixed(1)], ['Depth', e.depth === undefined ? 'Not known' : `${learnNumber(Math.round(e.depth))} km`], ['Your time', when]],
      facts: [
        { text: `Magnitude ${e.mag!.toFixed(1)} is a ${quakeWord(e.mag!)} earthquake. The first figures are checked and can still change.`, source },
        { title: 'How strong is one step?', text: 'One whole step up the scale shakes the ground about ten times as much and sets free about 32 times the energy.', source },
      ],
      more: 'Open the report',
    };
  return {
    text: `${EARTH_KINDS[e.kind].one}. Last reported ${ago(e.when)}.`,
    stats: [['Last report', when], ...(e.path ? [['Its way', `${e.path.length} positions`] as [string, string]] : [])],
    facts: [{ text: 'NASA lists it as still open. The point is roughly where it was last reported, for general information; it is not an official report and does not show how large it is. For warnings, listen to your local authorities.', source }],
    more: 'Open the report',
  };
} // prettier-ignore

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** One line under the globe: what the points are, how new they are, and the way to the list. */
export function FindNote({ finds, onList }: { finds: Finds; onList: () => void }) {
  const set: Set = FINDS[finds.id];
  const { now } = finds;
  const feeds = now
    ? (['usgs', 'eonet'] as const).filter((id) =>
        set.live === 'now' ? true : set.live === 'quake' ? id === 'usgs' : id === 'eonet',
      )
    : [];
  return (
    <div
      role="status"
      data-testid="learn-finds"
      className="xp-glass flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-xl px-3 py-1.5 text-center text-meta font-normal text-slate-100"
    >
      {finds.loading ? (
        'Asking for the latest reports…'
      ) : finds.failed ? (
        <span>
          {set.live ? 'The live reports can’t be reached right now.' : 'This could not be loaded.'}{' '}
          <button type="button" className="underline underline-offset-2" onClick={finds.retry}>
            Try again
          </button>
        </span>
      ) : (
        <>
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden
              className={cn('size-2 rounded-full', set.live && 'animate-pulse')}
              style={{ background: set.colour }}
            />
            {set.live ? (
              <span>
                {feeds.map((id) => {
                  const f = now!.feeds[id];
                  return (
                    <span key={id} className="mr-2">
                      {EARTH_FEEDS[id].name}:{' '}
                      {f.at
                        ? `${id === 'usgs' ? 'live' : 'updated hourly'}, ${clock(f.at)}${f.ok ? '' : ', no answer since'}`
                        : 'no answer right now'}
                    </span>
                  );
                })}
              </span>
            ) : (
              <span>
                {finds.id === 'hidden'
                  ? 'World Heritage few people look up, others every day'
                  : 'Best known first'}
                . Source: Wikidata
              </span>
            )}
          </span>
          {finds.list.length ? (
            <button
              type="button"
              onClick={onList}
              data-testid="learn-find-list"
              className="flex items-center gap-1 rounded-lg bg-white/15 px-2 py-1 text-label text-white hover:bg-white/25"
            >
              <List aria-hidden className="size-4" /> List of {finds.list.length}
            </button>
          ) : (
            <span>Nothing is reported right now.</span>
          )}
        </>
      )}
    </div>
  );
}

/** The same points as a list: to read, to search, and for the keyboard. */
export function FindList({ finds, onPick }: { finds: Finds; onPick: (f: Find) => void }) {
  const [q, setQ] = React.useState('');
  const set: Set = FINDS[finds.id];
  const word = learnNorm(q);
  const rows = finds.list.filter((f) => !word || learnNorm(`${f.name} ${f.line}`).includes(word));
  return (
    <div className="space-y-3">
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label={`Search in ${set.label}`}
        placeholder={`Search in ${set.label}`}
        className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-label font-normal text-text"
      />
      {rows.length ? (
        <ul className="divide-y divide-border">
          {rows.map((f) => {
            const Icon = f.thing ? (KIND_ICON[f.thing.t.kind] ?? set.icon) : iconOf(f.event!.kind);
            return (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => onPick(f)}
                  className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left hover:bg-surface-raised"
                >
                  <span
                    aria-hidden
                    className="flex size-9 shrink-0 items-center justify-center rounded-full text-[#0b1437]"
                    style={{ background: f.colour }}
                  >
                    <Icon className="size-4.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-label text-text">{f.name}</span>
                    <span className="block text-meta font-normal text-text-muted">{f.line}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <StateView
          state="empty"
          title="Nothing found"
          action={q ? <Button onClick={() => setQ('')}>Clear the search</Button> : undefined}
        />
      )}
    </div>
  );
}
const EVENT_ICON: Record<EarthKind, LucideIcon> = { quake: Activity, volcano: Flame, fire: FlameKindling, storm: Tornado, flood: Waves, ice: Droplets, other: Radio }; // prettier-ignore
export const iconOf = (k: EarthKind) => EVENT_ICON[k];
export const saveOf = (f: Find) => (f.thing ? itemOf(f.thing.t, f.thing.shelf) : undefined);

// ─── a satellite's picture of one day ───────────────────────────────────────

export interface Satellite {
  img: HTMLImageElement | null;
  day: string | null;
  state: 'off' | 'loading' | 'on' | 'failed';
}
export function useSatellite(layer: EarthLayerId | null, tries: number): Satellite {
  const [s, set] = React.useState<Satellite & { of: EarthLayerId | null }>({ of: null, img: null, day: null, state: 'off' }); // prettier-ignore
  React.useEffect(() => {
    if (!layer) return set({ of: null, img: null, day: null, state: 'off' });
    const stop = new AbortController();
    let url = '';
    set((was) => ({ ...was, of: layer, state: 'loading' }));
    const wide = Math.max(window.innerWidth, window.innerHeight) >= 1100 ? 4096 : 2048;
    void (async () => {
      try {
        const r = await fetch(`${API_URL}/v1/learning/earth/pictures/${layer}?w=${wide}`, { signal: stop.signal }); // prettier-ignore
        if (!r.ok) throw new Error(String(r.status));
        url = URL.createObjectURL(await r.blob());
        const img = new Image();
        img.src = url;
        await img.decode();
        if (!stop.signal.aborted)
          set({ of: layer, img, day: r.headers.get('x-picture-day'), state: 'on' });
      } catch {
        if (!stop.signal.aborted) set({ of: layer, img: null, day: null, state: 'failed' });
      } finally {
        if (url) URL.revokeObjectURL(url);
      }
    })();
    return () => stop.abort();
  }, [layer, tries]);
  return s;
}
export function SatelliteNote({
  layer,
  sat,
  onRetry,
}: {
  layer: EarthLayerId;
  sat: Satellite;
  onRetry: () => void;
}) {
  const l = EARTH_LAYERS[layer];
  return (
    <p
      role="status"
      data-testid="learn-satellite"
      data-state={sat.state}
      className="xp-glass max-w-xl rounded-xl px-3 py-1.5 text-center text-meta font-normal text-slate-100"
    >
      {sat.state === 'loading' ? (
        `${l.label}: getting the picture…`
      ) : sat.state === 'failed' ? (
        <>
          {l.label}: NASA’s picture can’t be reached right now.{' '}
          <button type="button" className="underline underline-offset-2" onClick={onRetry}>
            Try again
          </button>
        </>
      ) : (
        <>
          <strong>
            {l.label}, {sat.day ? longDay(sat.day) : 'a recent day'}, not live.
          </strong>{' '}
          <span className="max-sm:hidden">{l.text}</span> Imagery: NASA&apos;s Global Imagery Browse
          Services (GIBS), part of ESDIS
        </>
      )}
    </p>
  );
}
const longDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); // prettier-ignore

// ─── the sun at another hour, on another day ────────────────────────────────

const SEASONS = { today: 'Today', '03-20': 'March', '06-21': 'June', '09-22': 'September', '12-21': 'December' } as const; // prettier-ignore
export interface SunTime {
  /** null = this very moment. */
  when: number | null;
  day: keyof typeof SEASONS;
  hour: number;
  playing: boolean;
  set: (p: { day?: keyof typeof SEASONS; hour?: number }) => void;
  play: (on: boolean) => void;
  now: () => void;
}
export function useSunTime(): SunTime {
  const nowHour = () => (Date.now() % 86_400_000) / HOUR;
  const [s, setS] = React.useState<{ day: keyof typeof SEASONS; hour: number } | null>(null);
  const [playing, setPlaying] = React.useState(false);
  React.useEffect(() => {
    if (!playing) return;
    // One day passes in 24 seconds.
    const t = setInterval(
      () => setS((x) => ({ day: x?.day ?? 'today', hour: ((x?.hour ?? nowHour()) + 0.05) % 24 })),
      50,
    );
    return () => clearInterval(t);
  }, [playing]);
  const day = s?.day ?? 'today';
  const hour = s?.hour ?? nowHour();
  const start =
    day === 'today'
      ? Math.floor(Date.now() / 86_400_000) * 86_400_000
      : Date.parse(`${new Date().getUTCFullYear()}-${day}T00:00:00Z`);
  return {
    when: s ? start + hour * HOUR : null,
    day,
    hour,
    playing,
    set: (p) => setS((x) => ({ day: x?.day ?? 'today', hour: x?.hour ?? nowHour(), ...p })),
    play: setPlaying,
    now: () => {
      setPlaying(false);
      setS(null);
    },
  };
}
export function SunPanel({ sun }: { sun: SunTime }) {
  const { motion } = useKit();
  const min = Math.floor(sun.hour * 60);
  const at = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  return (
    <div className="xp-pop xp-glass xp-rise text-white" data-testid="learn-sun">
      <p className="text-label">Day and night</p>
      <p className="mt-1 text-meta font-normal text-slate-200">
        {sun.when === null
          ? 'The sun stands where it is at this moment.'
          : `Calculated for ${sun.day === 'today' ? 'today' : `${Number(sun.day.slice(3))} ${SEASONS[sun.day]}`}, ${at} UTC.`}
      </p>
      <label className="mt-3 block text-label">
        Hour (UTC): {at}
        <input
          type="range"
          min={0}
          max={23.95}
          step={0.05}
          value={sun.hour}
          aria-valuetext={`${at} UTC`}
          onChange={(e) => {
            sun.play(false);
            sun.set({ hour: Number(e.target.value) });
          }}
          className="mt-2 w-full accent-[#ffd166]"
        />
      </label>
      <p className="mb-2 mt-3 text-label">Time of the year</p>
      <div role="radiogroup" aria-label="Time of the year" className="grid grid-cols-2 gap-2">
        {(Object.keys(SEASONS) as (keyof typeof SEASONS)[]).map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={sun.day === d}
            onClick={() => sun.set({ day: d })}
            className={cn(
              'h-9 rounded-lg border text-label',
              sun.day === d ? 'border-teal-300 bg-teal-700' : 'border-white/20 hover:bg-white/10',
            )}
          >
            {SEASONS[d]}
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        {motion !== 'off' ? (
          <button
            type="button"
            aria-pressed={sun.playing}
            onClick={() => sun.play(!sun.playing)}
            className="h-10 flex-1 rounded-xl bg-white text-label text-[#10194a] hover:bg-teal-100"
          >
            {sun.playing ? 'Pause' : 'Play a day'}
          </button>
        ) : null}
        <button
          type="button"
          onClick={sun.now}
          disabled={sun.when === null}
          className="h-10 flex-1 rounded-xl bg-white/10 text-label hover:bg-white/25 disabled:opacity-50"
        >
          Back to now
        </button>
      </div>
      <p className="mt-3 text-meta font-normal text-slate-300">
        In June the north pole has light all day, in December the south pole.
      </p>
    </div>
  );
}
