'use client';
import * as React from 'react';
import {
  Atom,
  BookOpen,
  CalendarDays,
  Clock,
  Coins,
  Flag as FlagIcon,
  Gamepad2,
  Globe,
  Landmark,
  Languages,
  Leaf,
  Lightbulb,
  Map as MapIcon,
  Mountain,
  Palette,
  ScrollText,
  Search,
  Sparkles,
  Telescope,
  UsersRound,
  Utensils,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  LEARN_CONTINENTS,
  learnSearch,
  learnStatus,
  type LearnContinent,
  type LearnCountry,
  type LearnHit,
  type LearnIndex,
  type LearnModuleId,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { Flag } from '../brain/geo/geo-visuals';

/** Each module's symbol and colours (docs/learning-hub.md → Modules). */
export const MODULE_LOOK: Record<LearnModuleId, { icon: LucideIcon; tone: string }> = {
  globe: { icon: Globe, tone: 'from-blue-700 to-sky-400' },
  countries: { icon: BookOpen, tone: 'from-indigo-700 to-blue-400' },
  flags: { icon: FlagIcon, tone: 'from-rose-700 to-orange-400' },
  atlas: { icon: Mountain, tone: 'from-emerald-700 to-lime-500' },
  time: { icon: Clock, tone: 'from-slate-700 to-sky-500' },
  heritage: { icon: Landmark, tone: 'from-amber-700 to-yellow-400' },
  history: { icon: ScrollText, tone: 'from-stone-700 to-amber-500' },
  culture: { icon: Palette, tone: 'from-fuchsia-700 to-pink-400' },
  food: { icon: Utensils, tone: 'from-orange-700 to-amber-400' },
  languages: { icon: Languages, tone: 'from-violet-700 to-indigo-400' },
  people: { icon: UsersRound, tone: 'from-cyan-700 to-teal-400' },
  money: { icon: Coins, tone: 'from-green-700 to-emerald-400' },
  science: { icon: Atom, tone: 'from-sky-700 to-cyan-400' },
  space: { icon: Telescope, tone: 'from-purple-800 to-violet-400' },
  nature: { icon: Leaf, tone: 'from-green-800 to-lime-500' },
  inventions: { icon: Lightbulb, tone: 'from-yellow-700 to-amber-400' },
  facts: { icon: Sparkles, tone: 'from-pink-700 to-rose-400' },
  challenges: { icon: Gamepad2, tone: 'from-indigo-700 to-violet-400' },
  daily: { icon: CalendarDays, tone: 'from-blue-700 to-indigo-400' },
  paths: { icon: MapIcon, tone: 'from-teal-700 to-emerald-400' },
};

export function ModuleTile({ id, className }: { id: LearnModuleId; className?: string }) {
  const { icon: Icon, tone } = MODULE_LOOK[id];
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-md',
        tone,
        className,
      )}
    >
      <Icon className="size-5" strokeWidth={2.2} />
    </span>
  );
}

/** Ideas under an empty search box: regions, a comparison, questions. */
const IDEAS = [
  'Capital cities of Canada',
  'Provinces of China',
  'Compare cities in Australia and Germany',
  'Which countries use the Euro?',
  'Time difference between Nairobi and Tokyo',
];

/**
 * Search with suggestions as you type. Works like a combobox: arrows choose, Enter opens, Escape
 * closes. Everything runs on this device.
 */
export function LearnSearch({
  index,
  onOpen,
  onFocus,
  placeholder = 'Search countries, regions, cities or ask',
  className,
  onDark,
  ideas = true,
}: {
  index: LearnIndex | null;
  onOpen: (hit: LearnHit) => void;
  /** Cities load the first time somebody searches. */
  onFocus?: () => void;
  placeholder?: string;
  className?: string;
  onDark?: boolean;
  /** Example questions while the box is empty. */
  ideas?: boolean;
}) {
  const [q, setQ] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [at, setAt] = React.useState(0);
  const id = React.useId();
  const box = React.useRef<HTMLDivElement>(null);
  const field = React.useRef<HTMLInputElement>(null);
  const slow = React.useDeferredValue(q);
  const found = React.useMemo(
    () => (index && slow.trim() ? learnSearch(index, slow, { limit: 8 }) : null),
    [index, slow],
  );
  const hits = found?.hits ?? [];
  React.useEffect(() => setAt(0), [slow]);
  React.useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const pick = (h: LearnHit) => {
    setOpen(false);
    setQ('');
    field.current?.blur();
    onOpen(h);
  };
  return (
    <div ref={box} className={cn('relative', className)}>
      <Search
        aria-hidden
        className={cn(
          'pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2',
          onDark ? 'text-slate-300' : 'text-text-subtle',
        )}
      />
      <input
        ref={field}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open && hits.length ? `${id}-${at}` : undefined}
        aria-label="Search Learning Hub"
        autoComplete="off"
        value={q}
        placeholder={placeholder}
        data-testid="learn-search"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          onFocus?.();
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
            const n = hits.length;
            if (n) setAt((i) => (i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
          } else if (e.key === 'Enter' && index && q.trim()) {
            e.preventDefault();
            // A fast typist is ahead of the list: then search what is in the box.
            const h = slow === q ? hits[at] : learnSearch(index, q, { limit: 1 }).hits[0];
            if (h) pick(h);
          }
        }}
        className={cn(
          'h-11 w-full rounded-xl border pl-9 pr-9 text-body shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          onDark
            ? 'border-white/25 bg-slate-950/90 text-white placeholder:text-slate-300'
            : 'border-input-border bg-input text-text placeholder:text-text-subtle',
        )}
      />
      {q ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setQ('');
            field.current?.focus();
          }}
          className={cn(
            'absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md',
            onDark ? 'text-slate-200 hover:bg-white/15' : 'text-text-muted hover:bg-surface-raised',
          )}
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
      {open && (ideas || q.trim()) ? (
        <div
          id={`${id}-list`}
          role="listbox"
          aria-label="Search results"
          className="absolute inset-x-0 top-full z-40 mt-2 max-h-[min(26rem,60vh)] overflow-y-auto rounded-xl border border-border bg-surface p-2 text-left text-text shadow-xl"
        >
          {found?.answer ? (
            <div
              role="note"
              data-testid="learn-answer"
              className="mb-1 rounded-lg bg-accent-soft px-3 py-2"
            >
              <p className="text-body font-semibold">{found.answer.title}</p>
              <p className="text-label font-normal text-text-muted">{found.answer.text}</p>
            </div>
          ) : null}
          {hits.map((h, i) => (
            <button
              key={
                h.kind === 'country'
                  ? h.country.code
                  : h.kind === 'city'
                    ? `${h.city.name}${h.city.at}`
                    : h.id
              }
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              type="button"
              onPointerMove={() => setAt(i)}
              onClick={() => pick(h)}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left',
                i === at && 'bg-surface-raised',
              )}
            >
              <HitRow hit={h} />
            </button>
          ))}
          {q.trim() && found && !hits.length && !found.answer ? (
            <p className="px-3 py-4 text-label font-normal text-text-muted">
              Nothing found for “{q.trim()}”. Try a country, a region, a city or a capital.
            </p>
          ) : null}
          {!q.trim()
            ? IDEAS.map((x) => (
                <button
                  key={x}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => {
                    setQ(x);
                    field.current?.focus();
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-label font-normal text-text-muted hover:bg-surface-raised"
                >
                  <Search className="size-4" aria-hidden />
                  {x}
                </button>
              ))
            : null}
        </div>
      ) : null}
    </div>
  );
}
function HitRow({ hit }: { hit: LearnHit }) {
  if (hit.kind === 'continent')
    return (
      <>
        <Globe className="size-6 text-accent" aria-hidden />
        <Two a={hit.name} b="Continent" />
      </>
    );
  const country = hit.country;
  return (
    <>
      <Flag code={country.code} className="w-8 shrink-0 rounded-sm" alt="" />
      {hit.kind === 'city' ? (
        <Two
          a={hit.city.name}
          b={`${hit.city.capital === 2 ? 'Capital of' : 'City in'} ${country.name}`}
        />
      ) : hit.kind === 'region' ? (
        <Two a={hit.name} b={`${hit.type}, ${country.name}`} />
      ) : (
        <Two
          a={country.name}
          b={country.capitals[0] ? `Capital: ${country.capitals[0].name}` : ''}
        />
      )}
    </>
  );
}
const Two = ({ a, b }: { a: string; b: string }) => (
  <span className="min-w-0">
    <span className="block truncate text-label text-text">{a}</span>
    <span className="block truncate text-meta font-normal text-text-muted">{b}</span>
  </span>
);

export function ContinentChips({
  value,
  onChange,
}: {
  value: LearnContinent | null;
  onChange: (v: LearnContinent | null) => void;
}) {
  const all: [LearnContinent | null, string][] = [
    [null, 'All'],
    ...(Object.keys(LEARN_CONTINENTS) as LearnContinent[]).map(
      (k) => [k, LEARN_CONTINENTS[k].name] as [LearnContinent, string],
    ),
  ];
  return (
    <div role="group" aria-label="Continent" className="flex flex-wrap gap-2">
      {all.map(([k, label]) => (
        <button
          key={label}
          type="button"
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={cn(
            'h-9 rounded-full border px-4 text-label transition-colors',
            value === k
              ? 'border-transparent bg-button text-button-fg'
              : 'border-border bg-surface text-text-muted hover:border-border-strong hover:text-text',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function CountryCard({
  country,
  nameOf,
  fact,
  onOpen,
}: {
  country: LearnCountry;
  nameOf: (code: string) => string | undefined;
  fact?: string;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="learn-country-card"
      className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3 text-left transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md"
    >
      <Flag code={country.code} className="w-14 shrink-0" alt="" />
      <span className="min-w-0">
        <span className="block truncate text-body font-semibold text-text">{country.name}</span>
        <span className="block truncate text-label font-normal text-text-muted">
          {fact ?? country.capitals[0]?.name ?? learnStatus(country, nameOf)}
        </span>
      </span>
    </button>
  );
}
