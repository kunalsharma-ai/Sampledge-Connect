'use client';
import * as React from 'react';
import { Check, ChevronDown, Globe2, Search } from 'lucide-react';
import { countryByCode, searchCountries, type LearnNewsStart } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { Flag } from '../auth/country';
import { countryName } from './follow';

/**
 * The country of the news (docs/learning-hub.md → News → Countries): every country of the world with
 * its flag and a search. Those with stories now stand first and say how many; the others say that
 * there are none.
 */
export function CountryPicker({
  value,
  counts,
  onPick,
}: {
  value: string;
  counts: LearnNewsStart['countries'];
  onPick: (code: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const [at, setAt] = React.useState(0);
  const box = React.useRef<HTMLDivElement>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const id = React.useId();
  const n = React.useMemo(() => new Map(counts.map((c) => [c.id, c.n])), [counts]);
  const rows = React.useMemo(() => {
    const found = searchCountries(q).map((c) => c.code);
    // Without a search the ones with news come first, most stories first.
    const sorted = q.trim() ? found : [...found].sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || countryName(a).localeCompare(countryName(b))); // prettier-ignore
    return q.trim() ? sorted : ['', ...sorted];
  }, [q, n]);
  const show = (o: boolean) => {
    setOpen(o);
    setQ('');
    setAt(0);
    if (!o) button.current?.focus();
  };
  const pick = (code: string) => {
    show(false);
    onPick(code);
  };
  React.useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  React.useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt((x) => Math.max(0, Math.min(rows.length - 1, x + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (rows[at] !== undefined) pick(rows[at]!);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      show(false);
    }
  };
  const mark = (code: string) => (code ? <Flag code={code} className="h-5 w-[1.875rem]" /> : <Globe2 aria-hidden className="size-5 text-text-muted" />); // prettier-ignore
  return (
    <div ref={box} className="relative min-w-0 flex-1 md:w-72 md:flex-none">
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Country: ${value ? countryName(value) : 'All countries'}`}
        onClick={() => (open ? show(false) : setOpen(true))}
        data-testid="news-country"
        className="flex h-12 w-full items-center gap-3 rounded-2xl border-2 border-[var(--lh-accent)] bg-surface px-4 text-body font-semibold text-text shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {mark(value)}
        <span className="min-w-0 flex-1 truncate text-left">{value ? countryName(value) : 'All countries'}</span>
        <ChevronDown aria-hidden className={cn('size-5 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-40 mt-2 w-full min-w-[17rem] overflow-hidden rounded-2xl border border-border bg-surface shadow-xl" data-testid="news-country-list">
          <label className="relative block border-b border-border">
            <span className="sr-only">Find a country</span>
            <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
            <input autoFocus type="search" role="combobox" aria-expanded aria-controls={id} aria-activedescendant={rows.length ? `${id}-${at}` : undefined} value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={keys} placeholder="Find a country" className="h-12 w-full bg-transparent pl-11 pr-4 text-body text-text outline-none placeholder:text-text-subtle" />
          </label>
          <ul ref={list} id={id} role="listbox" aria-label="Countries" className="max-h-[min(22rem,50vh)] overflow-y-auto p-1">
            {rows.map((code, i) => {
              const k = n.get(code) ?? 0;
              return (
                <li key={code || 'all'} id={`${id}-${i}`} role="option" aria-selected={code === value} onPointerMove={() => setAt(i)} onClick={() => pick(code)} className={cn('flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-label text-text', i === at && 'bg-surface-raised')}>
                  {mark(code)}
                  <span className={cn('min-w-0 flex-1 truncate', code && !k && 'font-normal text-text-muted')}>{code ? countryName(code) : 'All countries'}</span>
                  <span className="shrink-0 text-meta font-normal text-text-muted">{code ? (k ? `${k} ${k === 1 ? 'story' : 'stories'}` : 'none now') : ''}</span>
                  {code === value ? <Check aria-hidden className="size-4 shrink-0" /> : null}
                </li>
              );
            })}
            {rows.length ? null : <li className="px-3 py-4 text-label font-normal text-text-muted">No country with this name</li>}
          </ul>
        </div>
      ) : null}
    </div>
  ); // prettier-ignore
}

/** The countries people ask for most, one press away. */
const OFTEN = ['IN', 'US', 'GB', 'CA', 'AU'];
export function CountryChips({
  value,
  counts,
  own,
  onPick,
}: {
  value: string;
  counts: LearnNewsStart['countries'];
  own: string | null;
  onPick: (code: string) => void;
}) {
  const list = [...new Set([...(own ? [own] : []), ...(value ? [value] : []), ...OFTEN, ...counts.slice(0, 5).map((c) => c.id)])].filter((c) => countryByCode(c)).slice(0, 9); // prettier-ignore
  const chip = (code: string, on: boolean, children: React.ReactNode) => (
    <li key={code || 'all'} className="shrink-0">
      <button type="button" aria-pressed={on} onClick={() => onPick(code)} className={cn('flex min-h-10 items-center gap-2 rounded-full border px-3.5 text-label outline-none focus-visible:ring-2 focus-visible:ring-ring', on ? 'border-transparent bg-button text-button-fg' : 'border-border bg-surface text-text hover:border-border-strong')}>{children}</button>
    </li>
  ); // prettier-ignore
  return (
    <ul aria-label="Countries" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
      {chip('', !value, <><Globe2 aria-hidden className="size-4" /> All</>)}
      {list.map((c) => chip(c, c === value, <><Flag code={c} className="h-3.5 w-[1.3rem]" /> {countryName(c)}</>))}
    </ul>
  ); // prettier-ignore
}
