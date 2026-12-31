'use client';
import * as React from 'react';
import { MapPin, Pause, Play } from 'lucide-react';
import type { LearnCountry } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { eclipsesAfter, moonCovered, seenFrom, shadowAtMoon, sunFrom, MOON_R, type Eclipse } from '@/lib/eclipses'; // prettier-ignore
import { loadCountries } from '@/lib/learning';
import type { EclipseClock } from './eclipse';
import type { SpaceEngine } from './engine';
import { Head, Item, Para, Source, fieldClass, num } from './parts';

/** The words, the clock and the small pictures of Eclipses (docs/solar-system.md → Eclipses). */

const TYPE = { total: 'Total', annular: 'Annular', partial: 'Partial', penumbral: 'Penumbral' };
export const eclipseName = (e: Eclipse) =>
  `${TYPE[e.type]} ${e.kind === 'solar' ? 'solar' : 'lunar'} eclipse`;
export const eclipseDay = (e: Eclipse) =>
  new Date(e.peak).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' });
export const eclipseHour = (ms: number) =>
  new Date(ms).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hour12: false });
export const share = (k: number) => (k >= 0.9995 ? '100%' : `${num(Math.min(99.9, k * 100), k > 0.99 ? 1 : 0)}%`); // prettier-ignore
export const eclipsePlace = ([lat, lon]: [number, number]) =>
  `${Math.abs(Math.round(lat))}° ${lat < 0 ? 'south' : 'north'}, ${Math.abs(Math.round(lon))}° ${lon < 0 ? 'west' : 'east'}`;
const WHAT: Record<string, string> = {
  'solar:total': 'The Moon covers the whole Sun, but only along a narrow path. Beside it people see part of it.',
  'solar:annular': 'The Moon is too far away to cover the whole Sun, so a bright ring stays round it.',
  'solar:partial': 'The middle of the Moon’s shadow passes beside the Earth, so nobody sees the whole Sun covered.',
  'lunar:total': 'The whole Moon goes through the shadow of the Earth and turns red.',
  'lunar:partial': 'Only a part of the Moon goes through the full shadow of the Earth.',
  'lunar:penumbral': 'The Moon only goes through the part shadow and gets a little greyer. It is hard to notice.',
}; // prettier-ignore
export const eclipseWords = (e: Eclipse) => WHAT[`${e.kind}:${e.type}`]!;
export const EYES = 'Never look at the Sun without certified eclipse glasses, also when only a thin piece of it is left. Sunglasses are not enough.'; // prettier-ignore

/** The Sun as it stands in the sky of one place, with the Moon before it at its real size. */
export function SunFace({ at, ms, size }: { at: [number, number]; ms: number; size: number }) {
  const id = React.useId();
  const x = sunFrom(at, ms);
  const k = 30 / x.sun;
  const full = x.covered >= 0.9995;
  return (
    <svg aria-hidden viewBox="-50 -50 100 100" width={size} height={size} className="shrink-0 rounded-full bg-[#050816]">
      <defs>
        <radialGradient id={id}>
          <stop offset="0.45" stopColor={full ? '#dfe8ff' : '#ffc857'} stopOpacity={full ? 0.95 : 0.5} />
          <stop offset="1" stopColor={full ? '#8fb4ff' : '#ff9a3d'} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle r="50" fill={`url(#${id})`} />
      <circle r="30" fill="#ffd45e" />
      <circle cx={x.x * k} cy={-x.y * k} r={x.moon * k} fill="#070a18" />
    </svg>
  );
} // prettier-ignore
/** The Moon in the shadow of the Earth. */
export function MoonFace({ ms, size }: { ms: number; size: number }) {
  const id = React.useId();
  const s = shadowAtMoon(ms);
  const k = 30 / MOON_R;
  // Moves from right to left through the shadow, as seen from the north; the height is its real one.
  const before = shadowAtMoon(ms - 6e5);
  const side = Math.hypot(s.off[0], s.off[1]) * Math.sign(s.off[0] * (s.off[0] - before.off[0]) + s.off[1] * (s.off[1] - before.off[1]) || 1); // prettier-ignore
  return (
    <svg aria-hidden viewBox="-50 -50 100 100" width={size} height={size} className="shrink-0 rounded-full bg-[#050816]">
      <defs><clipPath id={id}><circle r="30" /></clipPath></defs>
      <circle r="30" fill="#e6e8f0" />
      <g clipPath={`url(#${id})`}>
        <circle cx={side * k} cy={s.off[2] * k} r={s.part * k} fill="#3a4060" opacity="0.28" />
        <circle cx={side * k} cy={s.off[2] * k} r={s.full * k} fill="#8c2f16" opacity="0.92" />
      </g>
    </svg>
  );
} // prettier-ignore
export const EclipseFace = ({ e, ms, size }: { e: Eclipse; ms: number; size: number }) =>
  e.kind === 'solar' ? (
    <SunFace at={e.at!} ms={ms} size={size} />
  ) : (
    <MoonFace ms={ms} size={size} />
  );

/** The clock of the eclipse on screen: from its first to its last minute. */
export function EclipseBar({ engine, e }: { engine: React.RefObject<SpaceEngine | null>; e: Eclipse }) {
  const [now, setNow] = React.useState<Pick<EclipseClock, 'ms' | 'run'>>({ ms: e.from, run: true });
  React.useEffect(() => {
    const look = () => {
      const c = engine.current?.eclipse();
      if (c?.id === e.id) setNow((n) => (n.ms === c.ms && n.run === c.run ? n : { ms: c.ms, run: c.run }));
    };
    look();
    const t = setInterval(look, 200);
    return () => clearInterval(t);
  }, [engine, e]);
  const set = (ms: number, run: boolean) => {
    engine.current?.moment(ms, run);
    setNow({ ms, run });
  };
  const k = e.kind === 'solar' ? sunFrom(e.at!, now.ms).covered : moonCovered(now.ms);
  const words = e.kind === 'solar' ? `Sun ${share(k)} covered` : k > 0 ? `Moon ${share(k)} in full shadow` : 'Moon in part shadow';
  return (
    <div className="xp-glass flex w-full max-w-xl items-center gap-2.5 rounded-2xl p-1.5 pr-3" role="group" aria-label="Time of the eclipse" data-testid="solar-eclipse-bar">
      <button type="button" aria-label={now.run ? 'Stop the eclipse' : 'Let the eclipse run'} onClick={() => set(now.ms, !now.run)} className="flex size-10 shrink-0 items-center justify-center rounded-xl text-text hover:bg-white/15 [&_svg]:size-4.5">
        {now.run ? <Pause aria-hidden /> : <Play aria-hidden />}
      </button>
      <EclipseFace e={e} ms={now.ms} size={44} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-label tabular-nums text-text"><span data-testid="solar-eclipse-time">{eclipseHour(now.ms)}</span> <span className="font-normal text-text-muted">{words}</span></p>
        <input type="range" aria-label="Moment of the eclipse" aria-valuetext={`${eclipseHour(now.ms)}, ${words}`} min={e.from} max={e.to} step={60_000} value={now.ms} onChange={(x) => set(Number(x.target.value), false)} className="sol-range block h-5 w-full" />
      </div>
    </div>
  );
} // prettier-ignore

const KEEP = 'sc.learn.solar.from';
type Capital = { code: string; name: string; country: string; at: [number, number] };
const homeCode = () => {
  try {
    return localStorage.getItem(KEEP) ?? new Intl.Locale(navigator.language).region ?? '';
  } catch {
    return '';
  }
};

export function EclipsePanel({ list, chosen, onOpen }: { list: Eclipse[]; chosen: Eclipse; onOpen: (id: string) => void }) {
  const [capitals, setCapitals] = React.useState<Capital[]>([]);
  const [code, setCode] = React.useState(homeCode);
  React.useEffect(() => {
    let live = true;
    void loadCountries().then(
      (all: LearnCountry[]) =>
        live &&
        setCapitals(
          all
            .flatMap((c) => {
              const x = c.capitals.find((y) => y.at);
              return x ? [{ code: c.code, name: x.name, country: c.name, at: x.at! }] : [];
            })
            .sort((a, b) => a.country.localeCompare(b.country)),
        ),
      () => undefined, // The rest of the page does without it.
    );
    return () => {
      live = false;
    };
  }, []);
  const home = capitals.find((c) => c.code === code);
  const seen = React.useMemo(() => new Map(home ? [chosen, ...list].map((e) => [e.id, seenFrom(e, home.at)]) : []), [home, list, chosen]);
  const says = (e: Eclipse) => {
    const s = seen.get(e.id);
    if (!home) return null;
    if (!s) return `Not seen from ${home.name}`;
    if (e.kind === 'solar') return `${share(s.covered)} of the Sun covered in ${home.name} at ${eclipseHour(s.ms)}`;
    return s.covered > 0 ? `${share(s.covered)} in full shadow in ${home.name} at ${eclipseHour(s.ms)}` : `Moon a little greyer in ${home.name} at ${eclipseHour(s.ms)}`;
  };
  return (
    <div className="space-y-3.5" data-testid="solar-eclipses">
      <section className="sol-card space-y-2.5 p-4">
        <div className="flex items-center gap-3.5">
          <EclipseFace e={chosen} ms={chosen.peak} size={76} />
          <div className="min-w-0">
            <h2 className="text-h3 text-text">{eclipseName(chosen)}</h2>
            <p className="text-label font-normal text-text-muted">{eclipseDay(chosen)}, greatest at {eclipseHour(chosen.peak)} your time</p>
          </div>
        </div>
        <Para>{eclipseWords(chosen)}</Para>
        {home ? <p className="flex items-start gap-2 text-label text-[#ffd9a0]" data-testid="solar-eclipse-seen"><MapPin aria-hidden className="mt-0.5 size-4 shrink-0" /> {says(chosen)}</p> : null}
      </section>
      {capitals.length ? (
        <label className="block space-y-1.5">
          <span className="text-label text-text-muted">What is seen from the capital of</span>
          <select value={home ? code : ''} data-testid="solar-eclipse-from" onChange={(x) => { setCode(x.target.value); try { localStorage.setItem(KEEP, x.target.value); } catch { /* It is asked again next time. */ } }} className={fieldClass}>
            <option value="">Choose a country</option>
            {capitals.map((c) => <option key={c.code} value={c.code}>{c.country} ({c.name})</option>)}
          </select>
        </label>
      ) : null}
      <p className="rounded-xl border border-[#ffc857]/50 bg-[#ffc857]/10 px-3.5 py-3 text-label font-normal text-[#ffe6b0]">{EYES}</p>
      <Head>Coming up</Head>
      <div className="space-y-2">
        {list.map((e) => (
          <Item key={e.id} aria-pressed={e.id === chosen.id} onClick={() => onOpen(e.id)} art={<EclipseFace e={e} ms={e.peak} size={44} />} title={eclipseName(e)} text={[eclipseDay(e), says(e)].filter(Boolean).join('. ')} />
        ))}
      </div>
      <Para>Times are in the time of this device. Another part of a country can see more or less than its capital. Clouds are not known.</Para>
      <Para>Calculated on your device: the real places and sizes of the Sun, the Earth and the Moon. In the picture the Moon stands much nearer to the Earth than it really does, and the edges of the shadows in space are drawn.</Para>
      <Source s={{ name: 'NASA, eclipse safety', url: 'https://science.nasa.gov/eclipses/safety/' }} className={cn('pt-1')} />
    </div>
  );
} // prettier-ignore

/** The coming ones, worked out once. */
export const comingEclipses = () => eclipsesAfter(Date.now(), 12);
