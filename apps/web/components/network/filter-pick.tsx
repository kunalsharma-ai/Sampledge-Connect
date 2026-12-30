'use client';
import * as React from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import {
  PEOPLE_FILTER_LABELS,
  STATUS_FILTERS,
  STATUS_FILTER_LABELS,
  joinValues,
  type PeopleOption,
  type PeopleSetup,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useNet } from '@/lib/network';
import { Flag } from '../auth/country';
import { type PeopleQuery, type PickKey } from './filters';

/**
 * One filter of the panel: closed it says what is chosen, open it is a list to search and to tick.
 * The values come from the people themselves, so none of them leads to an empty page.
 */
export function FilterPick({
  id,
  query,
  setup,
  onChange,
}: {
  id: PickKey;
  query: PeopleQuery;
  setup: PeopleSetup;
  onChange: (values: string[]) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const chosen = query.picks[id] ?? [];
  const countries = query.picks.countries ?? [];
  const regions = query.picks.regions ?? [];
  // A state belongs to a country, a city to both.
  const needs = (id === 'regions' || id === 'cities') && !countries.length;
  const fixed: PeopleOption[] | null =
    id === 'status'
      ? STATUS_FILTERS.map((s) => ({ value: s, label: STATUS_FILTER_LABELS[s], count: 0 }))
      : id === 'attributes'
        ? setup.attributes
            .filter((a) => !query.segment || a.group === query.segment)
            .map((a) => ({ value: a.id, label: a.label, count: 0 }))
        : null;
  const from = new URLSearchParams({ field: id });
  if (id === 'regions' || id === 'cities') from.set('countries', joinValues(countries));
  if (id === 'cities' && regions.length) from.set('regions', joinValues(regions));
  const asked = useNet<PeopleOption[]>(
    open && !fixed && !needs ? `/v1/connect/people/options?${from}` : null,
    ['config'],
  );
  const known = fixed ?? asked.data;
  return (
    <PickRow
      id={id}
      label={PEOPLE_FILTER_LABELS[id]}
      chosen={chosen}
      known={known}
      needs={needs}
      open={open}
      onOpen={setOpen}
      onChange={onChange}
      nameOf={(v) => labelOf(id, v, setup)}
      flags={id === 'countries'}
    />
  );
}

/** The row itself, for every list of filters (people and jobs). */
export function PickRow({
  id,
  label,
  chosen,
  known,
  needs = false,
  open,
  onOpen,
  onChange,
  nameOf,
  flags = false,
}: {
  id: string;
  label: string;
  chosen: string[];
  /** The values to choose from; undefined while they load. */
  known: PeopleOption[] | null | undefined;
  /** A country has to be chosen first. */
  needs?: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  onChange: (values: string[]) => void;
  nameOf: (value: string) => string;
  flags?: boolean;
}) {
  const [find, setFind] = React.useState('');
  const options = [
    // What was chosen stays there to be taken away.
    ...chosen
      .filter((v) => known && !known.some((o) => o.value === v))
      .map((v) => ({ value: v, label: nameOf(v), count: 0 })),
    ...(known ?? []),
  ].filter((o) => o.label.toLowerCase().includes(find.trim().toLowerCase()));
  const flip = (v: string) =>
    onChange(chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v]);
  return (
    <div className="border-b border-border last:border-0">
      <button
        type="button"
        aria-expanded={open}
        disabled={needs}
        onClick={() => onOpen(!open)}
        data-testid={`filter-${id}`}
        className="flex min-h-12 w-full items-center gap-2 rounded-lg px-1 text-start disabled:opacity-60"
      >
        <span className="shrink-0 text-label font-medium text-text">{label}</span>
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-end text-meta',
            chosen.length ? 'font-semibold text-accent' : 'text-text-subtle',
          )}
        >
          {needs
            ? 'Choose a country first'
            : chosen.length
              ? chosen.map((v) => nameOf(v)).join(', ')
              : 'Any'}
        </span>
        <ChevronDown
          className={cn(
            'size-4 shrink-0 text-text-subtle transition-transform',
            open && 'rotate-180',
          )}
          aria-hidden
        />
      </button>
      {open && !needs ? (
        <div className="mb-3 rounded-xl border border-border bg-surface-sunken/50 p-1.5">
          {(known?.length ?? 0) > 7 ? (
            <div className="relative mb-1">
              <Search
                className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-text-subtle"
                aria-hidden
              />
              <input
                type="search"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                aria-label={`Find in ${label}`}
                placeholder="Find"
                className="h-9 w-full rounded-lg border border-border bg-surface pe-2 ps-8 text-meta text-text placeholder:text-text-subtle focus-visible:border-accent focus-visible:outline-none"
              />
            </div>
          ) : null}
          <div role="group" aria-label={label} className="max-h-52 overflow-y-auto">
            {options.map((o) => {
              const on = chosen.includes(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => flip(o.value)}
                  className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-start text-meta text-text hover:bg-surface"
                >
                  <span
                    aria-hidden
                    className={cn(
                      'grid size-[18px] shrink-0 place-items-center rounded-md border',
                      on
                        ? 'border-accent bg-accent text-accent-fg'
                        : 'border-border-strong bg-surface',
                    )}
                  >
                    {on ? <Check className="size-3" /> : null}
                  </span>
                  {flags ? <Flag code={o.value} className="h-3 w-[18px]" /> : null}
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.count ? (
                    <span className="shrink-0 tabular-nums text-text-subtle">{o.count}</span>
                  ) : null}
                </button>
              );
            })}
            {options.length ? null : (
              <p className="px-2 py-2.5 text-meta text-text-subtle">
                {known ? 'Nothing here yet' : 'Loading'}
              </p>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const names = new Intl.DisplayNames(['en'], { type: 'region' });
/** How a chosen value is written: "in" → "India", "open_to_work" → "Open to work". */
export function labelOf(id: PickKey, v: string, setup?: PeopleSetup): string {
  if (id === 'countries') return names.of(v) ?? v;
  if (id === 'status') return STATUS_FILTER_LABELS[v as keyof typeof STATUS_FILTER_LABELS] ?? v;
  if (id === 'attributes')
    return setup?.attributes.find((a) => a.id === v)?.label ?? v.replace(/-/g, ' ');
  return v.replace(/(^|[\s/-])\p{L}/gu, (c) => c.toUpperCase());
}
