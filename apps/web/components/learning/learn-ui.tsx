'use client';
import * as React from 'react';
import {
  Atom,
  BookOpen,
  Brain,
  BrainCircuit,
  Building2,
  Calculator,
  Compass,
  Anchor,
  MountainSnow,
  CalendarDays,
  Clock,
  Coins,
  Earth,
  Flag as FlagIcon,
  Gamepad2,
  Globe,
  HandCoins,
  HeartPulse,
  Landmark,
  LibraryBig,
  Languages,
  Leaf,
  Lightbulb,
  Map as MapIcon,
  MessagesSquare,
  Mountain,
  Newspaper,
  PawPrint,
  Palette,
  PartyPopper,
  Rocket,
  ScrollText,
  Search,
  Sparkles,
  Sprout,
  Star,
  Telescope,
  Thermometer,
  UsersRound,
  Utensils,
  Waves,
  Wrench,
  X,
  type LucideIcon,
  Orbit,
} from 'lucide-react';
import {
  LEARN_FIELDS,
  LEARN_KINDS,
  LEARN_SUBJECTS,
  CLIMATE_THINGS,
  GALAXY_THINGS,
  MOUNTAIN_MAKINGS,
  MOUNTAIN_PLACES,
  MOUNTAIN_STOPS,
  OCEAN_LIFE,
  OCEAN_PLACES,
  SOLAR_BODIES,
  SPACE_MISSIONS,
  SPACE_PLACES,
  learnNorm,
  learnSearch,
  type LearnHit,
  type LearnIndex,
  type LearnModuleId,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { loadSearch, loadSubjects, useLoaded, type SearchRow } from '@/lib/learning';
import { Flag } from '../brain/geo/geo-visuals';
import { paletteVars, useCategory, useKit } from './kit';

/** Everything in Solar Explorer, for the search box: what it opens, its name, what it is. */
const SOLAR_ROWS: SearchRow[] = [
  ['', 'Solar Explorer', 'solar', 'The Solar System in 3D, with every planet', ''],
  ['', 'Solar System', 'solar', 'Open Solar Explorer', ''],
  ...SOLAR_BODIES.map((b): SearchRow => [b.id, b.name, 'solar', b.type, '']),
  ...SPACE_MISSIONS.map((m): SearchRow => [
    `mission:${m.id}`,
    m.name,
    'solar',
    'Space mission',
    '',
  ]),
  ...SPACE_PLACES.map((p): SearchRow => [p.id, p.name, 'solar', 'Solar System and space', '']),
];

/** The same for Ocean Explorer. */
const OCEAN_ROWS: SearchRow[] = [
  ['', 'Ocean Explorer', 'ocean', 'The sea floor in 3D and a dive', ''],
  ...OCEAN_PLACES.map((p): SearchRow => [`place:${p.id}`, p.name, 'ocean', p.kind, p.text]),
  ...OCEAN_LIFE.map((l): SearchRow => [`life:${l.id}`, l.name, 'ocean', 'Life in the sea', l.text]),
];

/** The same for Mountain Explorer. */
const MOUNTAIN_ROWS: SearchRow[] = [
  ['', 'Mountain Explorer', 'mountains', 'Real mountains in 3D and a climb', ''],
  ...MOUNTAIN_PLACES.map((p): SearchRow => [`peak:${p.id}`, p.name, 'mountains', p.kind, p.text]),
  ...MOUNTAIN_STOPS.map((s): SearchRow => [`stop:${s.id}`, s.name, 'mountains', 'On the climb', s.text]), // prettier-ignore
  ...MOUNTAIN_MAKINGS.map((m): SearchRow => [`make:${m.id}`, m.name, 'mountains', 'How mountains are made', m.text]), // prettier-ignore
];

/** And for Galaxy Explorer. */
const GALAXY_ROWS: SearchRow[] = [
  ['', 'Galaxy Explorer', 'galaxy', 'Galaxies, nebulae, stars and black holes in 3D', ''],
  ...GALAXY_THINGS.map((t): SearchRow => [t.id, t.name, 'galaxy', t.kind, t.text]),
];

/** And for Climate Explorer. */
const CLIMATE_ROWS: SearchRow[] = [
  ['', 'Climate Explorer', 'climate', 'Warming, ice, seasons, rising seas and storms in 3D', ''],
  ...CLIMATE_THINGS.map((t): SearchRow => [t.id, t.name, 'climate', t.kind, t.text]),
];

/** Each category's sign (docs/learning-hub.md → Design). */
export const MODULE_ICON: Record<LearnModuleId, LucideIcon> = {
  'sub-science': Atom,
  'sub-space': Telescope,
  'sub-geography': Compass,
  'sub-history': Landmark,
  'sub-ai': BrainCircuit,
  'sub-body': HeartPulse,
  'sub-nature': PawPrint,
  'sub-ocean': Waves,
  'sub-mind': Brain,
  'sub-business': Building2,
  'sub-finance': HandCoins,
  'sub-maths': Calculator,
  'sub-cultures': PartyPopper,
  'sub-inventions': Wrench,
  'sub-general': Lightbulb,
  'sub-future': Rocket,
  'sub-environment': Sprout,
  'sub-growth': MessagesSquare,
  news: Newspaper,
  books: LibraryBig,
  globe: Globe,
  earth: Earth,
  ocean: Anchor,
  mountains: MountainSnow,
  countries: BookOpen,
  flags: FlagIcon,
  atlas: Mountain,
  time: Clock,
  heritage: Landmark,
  history: ScrollText,
  culture: Palette,
  food: Utensils,
  languages: Languages,
  people: UsersRound,
  money: Coins,
  science: Atom,
  solar: Orbit,
  space: Telescope,
  nature: Leaf,
  inventions: Lightbulb,
  galaxy: Telescope,
  climate: Thermometer,
  facts: Sparkles,
  challenges: Gamepad2,
  daily: CalendarDays,
  paths: MapIcon,
};

/** A category's sign; one made in the console gets a star. */
export function ModuleTile({
  id,
  bare,
  className,
}: {
  id: string;
  /** Only the sign, in the colour around it. */
  bare?: boolean;
  className?: string;
}) {
  const Icon = MODULE_ICON[id as LearnModuleId] ?? Star;
  const c = useCategory(id);
  if (bare) return <Icon aria-hidden className={cn('size-6', className)} strokeWidth={2} />;
  return (
    <span
      aria-hidden
      style={paletteVars(c.palette)}
      className={cn(
        'lh lh-fill flex size-12 shrink-0 items-center justify-center rounded-2xl shadow-md',
        className,
      )}
    >
      <Icon className="lh-wag size-6" strokeWidth={2} />
    </span>
  );
}

/** Ideas under an empty search box: regions, a comparison, questions. */
const IDEAS = [
  'Octopus',
  'Inflation',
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
  onThing,
  onFocus,
  placeholder = 'Search facts, topics, places or ask',
  className,
  onDark,
  ideas = true,
}: {
  index: LearnIndex | null;
  onOpen: (hit: LearnHit) => void;
  /** Also finds dishes, people, monuments, topics…, and opens them with this. */
  onThing?: (row: SearchRow) => void;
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
  const [used, setUsed] = React.useState(false);
  const loaded = useLoaded(loadSearch, used && !!onThing).data;
  const taught = useLoaded(loadSubjects, used && !!onThing).data;
  const { categories } = useKit();
  const solar = categories.some((c) => c.id === 'solar' && c.on);
  const ocean = categories.some((c) => c.id === 'ocean' && c.on);
  const mountains = categories.some((c) => c.id === 'mountains' && c.on);
  const galaxy = categories.some((c) => c.id === 'galaxy' && c.on);
  const climate = categories.some((c) => c.id === 'climate' && c.on);
  const rows = React.useMemo(() => {
    const names = new Map(categories.filter((c) => c.on && c.group === 'subjects').map((c) => [c.id, c.label])); // prettier-ignore
    const lessons = [...(taught?.reads ?? []), ...(taught?.facts ?? [])];
    return [
      ...LEARN_SUBJECTS.flatMap((s): SearchRow[] => names.has(s.id) ? [[s.id, names.get(s.id)!, 'subject', 'Subject', '']] : []), // prettier-ignore
      ...lessons.flatMap((x): SearchRow[] => names.has(x.subject) ? [[x.id, x.title, 'src' in x ? 'subfact' : 'read', names.get(x.subject)!, 'src' in x ? x.text : x.lead]] : []), // prettier-ignore
      ...(solar ? SOLAR_ROWS : []),
      ...(ocean ? OCEAN_ROWS : []),
      ...(mountains ? MOUNTAIN_ROWS : []),
      ...(galaxy ? GALAXY_ROWS : []),
      ...(climate ? CLIMATE_ROWS : []),
      ...(loaded ?? []),
    ];
  }, [categories, solar, ocean, mountains, galaxy, climate, loaded, taught]);
  const hits = React.useMemo<Hit[]>(() => {
    const places = found?.hits ?? [];
    const things = onThing ? findThings(rows, slow) : [];
    // Both kinds get room; what starts with the words comes first.
    return [...places.slice(0, things.length ? 5 : 8), ...things];
  }, [found, rows, slow, onThing]);
  React.useEffect(() => setAt(0), [slow]);
  React.useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  /**
   * The row under the finger. More rows arrive while files load and can move the list between press and
   * release: then the click belongs to the row that was pressed, not to what lies there now.
   */
  const pressed = React.useRef<{ hit: Hit; x: number; y: number } | null>(null);
  const release = (e: React.MouseEvent) => {
    const p = pressed.current;
    pressed.current = null;
    // Pulled away before letting go: no choice was made.
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 12) pick(p.hit);
  };
  const pick = (h: Hit) => {
    setOpen(false);
    setQ('');
    field.current?.blur();
    if (h.kind === 'thing') onThing?.(h.row);
    else onOpen(h);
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
        aria-label={'Search the Discovery Hub'}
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
          setUsed(true);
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
          onClick={release}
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
                h.kind === 'thing'
                  ? h.row.slice(0, 3).join(' ')
                  : h.kind === 'country'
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
              onPointerDown={(e) => (pressed.current = { hit: h, x: e.clientX, y: e.clientY })}
              // From the keyboard or a screen reader (no count of clicks); else `release` takes it.
              onClick={(e) => e.detail === 0 && pick(h)}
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
              Nothing found for “{q.trim()}”. Try a country, a city, a dish, a person or a monument.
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
type Hit = LearnHit | ThingHit;
interface ThingHit {
  kind: 'thing';
  row: SearchRow;
}
const norms = new WeakMap<SearchRow[], string[]>();
/** Up to six things whose name starts with the words, then those that have them further on (facts and readings also in their text). */
function findThings(rows: SearchRow[], text: string): ThingHit[] {
  const word = learnNorm(text);
  if (word.length < 2) return [];
  let names = norms.get(rows);
  if (!names)
    norms.set(
      rows,
      (names = rows.map((r) =>
        learnNorm(r[2] === 'subfact' || r[2] === 'read' ? `${r[1]} ${r[4]}` : r[1]),
      )),
    );
  const first: number[] = [];
  const later: number[] = [];
  for (const [i, n] of names.entries()) {
    if (n.startsWith(word)) first.push(i);
    else if (n.includes(` ${word}`)) later.push(i);
    if (first.length === 6) break;
  }
  return [...first, ...later].slice(0, 6).map((i) => ({ kind: 'thing', row: rows[i]! }));
}
function HitRow({ hit }: { hit: Hit }) {
  if (hit.kind === 'thing') {
    const [q, name, shelf, kind] = hit.row;
    return (
      <>
        <ModuleTile
          id={
            shelf === 'topic'
              ? 'science'
              : shelf === 'subject' || shelf === 'read' || shelf === 'subfact'
                ? q.split(':')[0]!
                : shelf
          }
          className="size-8 rounded-lg shadow-none"
        />
        <Two
          a={name}
          b={
            shelf === 'topic'
              ? LEARN_FIELDS[kind as keyof typeof LEARN_FIELDS]
              : shelf === 'read'
                ? `Reading, ${kind}`
                : shelf === 'subfact'
                  ? `Fact, ${kind}`
                  : shelf === 'solar' ||
                      shelf === 'ocean' ||
                      shelf === 'mountains' ||
                      shelf === 'galaxy' ||
                      shelf === 'climate' ||
                      shelf === 'subject'
                    ? kind
                    : (LEARN_KINDS[shelf][kind]?.[0] ?? '')
          }
        />
      </>
    );
  }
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
