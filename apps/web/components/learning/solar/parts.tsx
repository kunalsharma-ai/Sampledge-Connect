'use client';
import * as React from 'react';
import { ExternalLink, Heart } from 'lucide-react';
import {
  SOLAR_SOURCES, SPACE_FACTS, SPACE_SOURCES, learnFile, solarBody, type SolarSource,
} from '@sampledge/contracts'; // prettier-ignore
import { cn } from '@sampledge/ui';
import { useMine } from '../me';
import { SOLAR_MAPS } from './maps';
import './solar.css';

/** Small pieces all panels of the solar system share. */

const fmt = (digits: number) => new Intl.NumberFormat('en', { maximumFractionDigits: digits });
/** As many digits as the size of the number asks for. */
export const num = (n: number, digits?: number) =>
  fmt(digits ?? (Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2)).format(n);
const UP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** 5.97 × 10²⁴ */
export const big = (n: number) => {
  const e = Math.floor(Math.log10(n));
  return `${fmt(2).format(n / 10 ** e)} × 10${[...String(e)].map((d) => UP[Number(d)]).join('')}`;
};
export const lightTime = (s: number) =>
  s < 60 ? `${num(s, 1)} seconds`
  : s < 7200 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`
  : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`; // prettier-ignore
export const spinText = (h: number) =>
  Math.abs(h) < 48 ? `${num(Math.abs(h), 1)} hours` : `${num(Math.abs(h) / 24, 1)} Earth days`;
export const yearText = (d: number) =>
  d < 700 ? `${num(d, 0)} Earth days` : `${num(d / 365.25, d < 7300 ? 1 : 0)} Earth years`;
export const dateText = (iso: string) =>
  iso.length === 7
    ? new Date(`${iso}-15T00:00:00Z`).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }) // prettier-ignore
    : new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); // prettier-ignore

/** Colours of one world for everything inside. */
export const worldVars = (id: string | undefined): React.CSSProperties => {
  const b = id ? solarBody(id) : undefined;
  return b ? ({ '--sol-c': b.colour, '--sol-d': b.deep } as React.CSSProperties) : {};
};

/** A small ball with the body's real map, for menus, tables and questions. */
export function Globe({ id, size, turn, className }: { id: string; size: number; turn?: boolean; className?: string }) {
  const b = solarBody(id);
  if (!b) return null;
  const map = id === 'venus' || id === 'titan' ? null : SOLAR_MAPS[id];
  const ring = (front: boolean) =>
    id === 'saturn' ? (
      <svg viewBox="-50 -50 100 100" className="pointer-events-none absolute -inset-[62%] size-[224%]">
        <path d={front ? 'M-46 0A46 13 0 0 0 46 0' : 'M-46 0A46 13 0 0 1 46 0'} transform="rotate(-16)" fill="none" stroke={front ? '#f1dfae' : '#a8935f'} strokeWidth="7" />
      </svg>
    ) : null;
  return (
    <span aria-hidden className={cn('sol-ball', className)} data-sun={b.kind === 'star' || undefined} data-turn={(turn && !!map) || undefined} style={{ ...worldVars(id), width: size, height: size, boxShadow: `0 0 ${Math.round(size / 4)}px ${b.colour}55` }}>
      {ring(false)}
      <i style={map ? { backgroundImage: `url(${learnFile(`/learn/solar/${id}-small.webp`)})` } : { background: `linear-gradient(170deg, ${b.colour}, color-mix(in srgb, ${b.colour} 62%, ${b.deep}) 45%, ${b.colour} 62%, ${b.deep})` }} />
      {ring(true)}
    </span>
  );
} // prettier-ignore

export const sourceOf = (id: string): SolarSource =>
  (SOLAR_SOURCES as Record<string, SolarSource>)[id] ??
  (SPACE_SOURCES as Record<string, SolarSource>)[id]!;

export function Source({ s, className }: { s: Pick<SolarSource, 'name' | 'url'> & { checked?: string }; className?: string }) {
  return (
    <p className={cn('text-meta font-normal text-text-subtle', className)}>
      Source:{' '}
      <a href={s.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-text">
        {s.name}
        <ExternalLink aria-hidden className="ml-1 inline size-3" />
      </a>
      {s.checked ? `. Checked ${dateText(s.checked)}.` : ''}
    </p>
  );
} // prettier-ignore

export function Rows({ rows }: { rows: (readonly [label: string, value: React.ReactNode, note?: React.ReactNode] | null)[] }) {
  return (
    <dl className="sol-card divide-y divide-[#2a3566]">
      {rows.map((r) =>
        r ? (
          <div key={r[0]} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-baseline gap-3 px-3.5 py-2.5">
            <dt className="text-label font-normal text-text-muted">{r[0]}</dt>
            <dd className="min-w-0 text-right text-label font-semibold tabular-nums text-text">
              {r[1]}
              {r[2] ? <span className="block text-meta font-normal text-text-subtle">{r[2]}</span> : null}
            </dd>
          </div>
        ) : null,
      )}
    </dl>
  );
} // prettier-ignore

export const Para = ({ children }: { children: React.ReactNode }) => (
  <p className="text-body text-[#dbe2fb]">{children}</p>
);
export const Head = ({ children }: { children: React.ReactNode }) => (
  <h3 className="pt-1 text-h3 text-text">{children}</h3>
);

/** A row that opens something. */
export function Item({ onClick, art, title, text, end, colour, ...rest }: { onClick: () => void; art?: React.ReactNode; title: string; text?: string; end?: React.ReactNode; colour?: string } & Pick<React.AriaAttributes, 'aria-pressed'>) {
  return (
    <button type="button" onClick={onClick} {...rest} style={colour ? ({ '--sol-c': colour } as React.CSSProperties) : undefined} className="sol-card sol-press flex w-full items-center gap-3 p-3 text-left aria-pressed:border-[var(--sol-c)]">
      {art ? <span className="flex size-11 shrink-0 items-center justify-center">{art}</span> : colour ? <span aria-hidden className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: colour }} /> : null}
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold text-text">{title}</span>
        {text ? <span className="mt-0.5 line-clamp-2 block text-label font-normal text-text-muted">{text}</span> : null}
      </span>
      {end}
    </button>
  );
} // prettier-ignore

/** Keeps something in the person's own list of the Learning Hub. */
export function Keep({ id, name, small }: { id: string; name: string; small?: boolean }) {
  const { has, toggle } = useMine();
  const item = { kind: 'space' as const, id, name: name.length > 160 ? `${name.slice(0, 159)}…` : name, shelf: 'solar' };
  const on = has(item);
  const what = id.startsWith('fact:') ? 'this fact' : name;
  return (
    <button type="button" aria-pressed={on} aria-label={on ? `Remove ${what} from your favourites` : `Save ${what} to your favourites`} onClick={() => toggle(item)} className={cn('flex shrink-0 items-center justify-center rounded-full border border-border text-text-muted hover:border-[var(--sol-c)] hover:text-text', small ? 'size-9' : 'size-10', on && 'border-[#ff7fa8] text-[#ff9dbc]')}>
      <Heart aria-hidden className={cn('size-4.5', on && 'fill-current')} />
    </button>
  );
} // prettier-ignore

/** A set of choices in one row that wraps. */
export function Choices<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[] }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)} className={cn('min-h-9 rounded-full border px-3.5 text-label', value === id ? 'border-transparent bg-[#5b3cc4] text-white' : 'border-border bg-surface text-text-muted hover:text-text')}>
          {text}
        </button>
      ))}
    </div>
  );
} // prettier-ignore

export const fieldClass =
  'h-11 w-full rounded-xl border border-border bg-surface px-3 text-body text-text';

/** The whole words of a kept fact, `fact:<id>` or `fact:<world>:<number>`. */
export function factText(id: string): string | undefined {
  const [, x = '', nth] = id.split(':');
  if (nth) return solarBody(x)?.facts[Number(nth)]?.text;
  const f = SPACE_FACTS.find((f) => f.id === x);
  return f && `${f.ask} ${f.text}`;
}
