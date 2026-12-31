'use client';
import * as React from 'react';
import {
  LEARN_CONTINENTS,
  LEARN_MISSING,
  learnNumber,
  learnShort,
  type LearnCountry,
  type LearnWorld,
} from '@sampledge/contracts';
import { loadWorld, useLoaded } from '@/lib/learning';
import { Flag } from '../brain/geo/geo-visuals';

/**
 * Two countries side by side (docs/learning-hub.md → World Explorer): their shapes at one scale, and
 * the figures the hub has for both. A figure we don't have says so, and gets no bar.
 */
const RAD = Math.PI / 180;
/** The main part of a country, in kilometres round its middle: flat enough for a drawing. */
function outline(world: LearnWorld, code: string) {
  const s = world.shapes.find((x) => x.code === code);
  if (!s) return null;
  const [w, south, e, north] = s.main;
  const mid = (south + north) / 2;
  const kx = 111.32 * Math.cos(mid * RAD);
  const d = s.rings
    // What lies far from the main part would make both drawings tiny.
    .filter((r) => r[0]! >= w - 1 && r[0]! <= e + 1 && r[1]! >= south - 1 && r[1]! <= north + 1)
    .map((r) => {
      let p = '';
      for (let i = 0; i < r.length; i += 2)
        p += `${i ? 'L' : 'M'}${((r[i]! - (w + e) / 2) * kx).toFixed(1)} ${((mid - r[i + 1]!) * 111.32).toFixed(1)}`; // prettier-ignore
      return `${p}Z`;
    })
    .join('');
  return { d, reach: Math.max((e - w) * kx, (north - south) * 111.32) / 2 };
}

export function CountryCompare({
  a,
  b,
  countries,
  onChange,
  onShow,
}: {
  a: LearnCountry;
  b: LearnCountry;
  countries: LearnCountry[];
  onChange: (code: string) => void;
  onShow: (code: string) => void;
}) {
  const world = useLoaded(loadWorld).data;
  const shapes = React.useMemo(() => world && [a, b].map((c) => outline(world, c.code)), [world, a, b]); // prettier-ignore
  const reach = Math.max(...(shapes ?? []).map((s) => s?.reach ?? 0), 1) * 1.08;
  const colour = (c: LearnCountry) => (c === a ? '#f59e0b' : '#3b82f6');
  const disputed = !!world?.areas.some((x) => x.countries.includes(a.code) || x.countries.includes(b.code));
  const list = React.useMemo(() => [...countries].sort((x, y) => x.name.localeCompare(y.name)), [countries]); // prettier-ignore
  const per = (c: LearnCountry, x?: number, y?: number) => (x && y ? x / y : undefined);
  const bars: [string, (c: LearnCountry) => number | undefined, (n: number, c: LearnCountry) => string][] = [
    ['Area', (c) => c.area, (n) => `${learnShort(n)} km²`],
    ['People', (c) => c.pop?.v, (n, c) => `${learnShort(n)} (${c.pop!.y})`],
    ['People on each km²', (c) => per(c, c.pop?.v, c.area), (n) => learnNumber(n < 10 ? Math.round(n * 10) / 10 : Math.round(n))],
    ['Economy (GDP, US$)', (c) => c.gdp?.v, (n, c) => `${learnShort(n)} (${c.gdp!.y})`],
    ['GDP for each person, US$', (c) => per(c, c.gdp?.v, c.pop?.v), (n) => learnNumber(Math.round(n))],
    ['Land neighbours', (c) => c.borders.length, (n) => String(n)],
  ]; // prettier-ignore
  const words: [string, (c: LearnCountry) => string][] = [
    ['Capital', (c) => c.capitals.map((x) => x.name).join(', ')],
    ['Continent', (c) => c.continents.map((k) => LEARN_CONTINENTS[k].name).join(', ')],
    ['Official languages', (c) => c.langs.official.map((l) => l.name).join(', ')],
    ['Currency', (c) => c.cur.map((x) => x.name).join(', ')],
    ['Traffic drives', (c) => (c.drive ? `on the ${c.drive}` : '')],
  ];
  const area = [a.area, b.area];
  const [big, small] = (area[0] ?? 0) >= (area[1] ?? 0) ? [a, b] : [b, a];
  const times = area[0] && area[1] ? Math.max(...(area as number[])) / Math.min(...(area as number[])) : 0; // prettier-ignore
  return (
    <div className="space-y-4" data-testid="learn-compare">
      <div className="grid grid-cols-2 gap-3">
        {[a, b].map((c, i) => (
          <div key={i} className="rounded-xl border border-border p-2 text-center">
            <svg viewBox={`${-reach} ${-reach} ${2 * reach} ${2 * reach}`} role="img" aria-label={`Shape of ${c.name}`} className="aspect-square w-full">
              {shapes?.[i] ? <path d={shapes[i]!.d} fill={colour(c)} fillRule="evenodd" stroke="currentColor" strokeWidth={reach / 160} className="text-text" /> : null}
            </svg>
            <button type="button" onClick={() => onShow(c.code)} className="mt-1 inline-flex max-w-full items-center gap-2 text-label text-text hover:underline">
              <Flag code={c.code} alt="" className="w-6 shrink-0 rounded-sm" /> <span className="truncate">{c.name}</span>
            </button>
          </div>
        ))}
      </div>
      <p className="text-meta font-normal text-text-muted">
        Both shapes are drawn at the same scale{shapes?.some((s) => !s) ? '; one is too small for our map' : ''}.
        {disputed ? ' Disputed areas are in neither drawing; the map takes no side.' : ''}
        {times ? ` ${big.name} is ${times < 1.05 ? 'about as large as' : `${learnNumber(times < 10 ? Math.round(times * 10) / 10 : Math.round(times))} times as large as`} ${small.name}.` : ''}
      </p>
      <label className="block text-label text-text">
        Compare {a.name} with
        <select value={b.code} onChange={(e) => onChange(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-border bg-surface px-3 text-label font-normal text-text">
          {list.filter((c) => c.code !== a.code).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </label>
      <dl className="space-y-3">
        {bars.map(([label, get, show]) => {
          const v = [get(a), get(b)];
          const most = Math.max(v[0] ?? 0, v[1] ?? 0, 1e-9);
          return (
            <div key={label}>
              <dt className="text-label font-normal text-text-muted">{label}</dt>
              {[a, b].map((c, i) => (
                <dd key={i} className="mt-1 flex items-center gap-2">
                  <Flag code={c.code} alt={c.name} className="w-5 shrink-0 rounded-[2px]" />
                  <span aria-hidden className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-raised">
                    <span className="block h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${((v[i] ?? 0) / most) * 100}%`, background: colour(c) }} />
                  </span>
                  <span className="w-36 shrink-0 text-right text-label tabular-nums text-text">{v[i] === undefined ? LEARN_MISSING : show(v[i]!, c)}</span>
                </dd>
              ))}
            </div>
          );
        })}
        {words.map(([label, get]) => (
          <div key={label}>
            <dt className="text-label font-normal text-text-muted">{label}</dt>
            {[a, b].map((c, i) => (
              <dd key={i} className="mt-1 flex items-start gap-2 text-label text-text">
                <Flag code={c.code} alt={c.name} className="mt-0.5 w-5 shrink-0 rounded-[2px]" /> {get(c) || LEARN_MISSING}
              </dd>
            ))}
          </div>
        ))}
      </dl>
      <p className="border-t border-border pt-3 text-meta font-normal text-text-subtle">
        Sources: World Bank (people and GDP, year in brackets), world-countries (area, neighbours), Natural Earth (shapes).
      </p>
    </div>
  );
} // prettier-ignore
