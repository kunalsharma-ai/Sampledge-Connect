'use client';
import * as React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import {
  LEARN_CONTINENTS,
  LEARN_IUCN,
  LEARN_KINDS,
  LEARN_SOURCES,
  learnNorm,
  learnNumber,
  learnSize,
  learnYear,
  learnYears,
  type LearnContinent,
  type LearnShelf,
  type LearnThing,
} from '@sampledge/contracts';
import { Button, Input, StateView, cn } from '@sampledge/ui';
import { loadShelf, useLoaded } from '@/lib/learning';
import { Flag } from '../brain/geo/geo-visuals';
import { DotMap } from './dot-map';
import { LearnPage, Press, Reveal, Section, Shelf, Tabs, Waiting, useCategory } from './kit';
import { KIND_ICON, Pic, ThingCard, matchThing, thingLine, useLibrary } from './library';

/**
 * The library's pages (docs/learning-hub.md → Library). They share search and filters; each has a
 * layout that fits what it is about: a lit map and a mosaic for heritage, a table laid by
 * continent for food, a year of festivals, a slider through history, faces, sizes, a timeline.
 */
export const SELECT =
  'h-11 min-w-0 max-w-full rounded-xl border border-input-border bg-input px-3 text-label text-text';
export const Sources = ({ ids }: { ids: (keyof typeof LEARN_SOURCES)[] }) => (
  <p className="text-meta font-normal text-text-subtle">
    Source: {ids.map((s) => `${LEARN_SOURCES[s].name} (${LEARN_SOURCES[s].licence})`).join(', ')}.
    Checked {LEARN_SOURCES[ids[0]!].checked}.
  </p>
);

const GRID = 'grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4';
const STEP = 24;
/** The rest of a list, a page at a time. */
export function More<T>({
  list,
  step = STEP,
  children,
}: {
  list: T[];
  step?: number;
  children: (shown: T[]) => React.ReactNode;
}) {
  const [n, setN] = React.useState(step);
  React.useEffect(() => setN(step), [list, step]);
  return (
    <>
      {children(list.slice(0, n))}
      {list.length > n ? (
        <div className="mt-5 flex justify-center">
          <Button variant="secondary" onClick={() => setN((x) => x + step * 2)}>
            Show more ({learnNumber(list.length - n)} left)
          </Button>
        </div>
      ) : null}
    </>
  );
}

export function ShelfPage({
  shelf,
  start,
  onBack,
}: {
  shelf: Exclude<LearnShelf, 'space' | 'science'>;
  /** One country's part of it. */
  start?: string;
  onBack: () => void;
}) {
  const { data, error, retry } = useLoaded(loadShelf(shelf));
  const { byCode, open } = useLibrary();
  const c = useCategory(shelf);
  const [q, setQ] = React.useState('');
  const [cc, setCc] = React.useState(start ?? '');
  const [kind, setKind] = React.useState('');
  const word = learnNorm(React.useDeferredValue(q));
  const places = React.useMemo(
    () =>
      [...new Set((data ?? []).flatMap((t) => t.cc))]
        .filter((x) => byCode.has(x))
        .sort((a, b) => byCode.get(a)!.name.localeCompare(byCode.get(b)!.name)),
    [data, byCode],
  );
  const kinds = Object.entries(LEARN_KINDS[shelf]);
  const list = React.useMemo(
    () =>
      (data ?? []).filter(
        (t) => (!cc || t.cc.includes(cc)) && (!kind || t.kind === kind) && matchThing(t, word),
      ),
    [data, cc, kind, word],
  );
  const Show = SHOW[shelf];
  return (
    <LearnPage
      category={shelf}
      onBack={onBack}
      art={
        shelf === 'heritage' || shelf === 'nature' ? (
          <DotMap
            things={list}
            palette={c.palette}
            onDark
            label={`World map with ${learnNumber(list.length)} places`}
            onPick={(t) => open(t, shelf)}
          />
        ) : undefined
      }
      tools={
        <div className="flex flex-wrap gap-2">
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={`Search ${c.label.toLowerCase()}`}
            aria-label={`Search ${c.label}`}
            className="h-11 w-full max-w-64 rounded-xl"
            data-testid="learn-shelf-search"
          />
          <select
            aria-label="Country"
            value={cc}
            onChange={(e) => setCc(e.target.value)}
            className={cn(SELECT, 'w-full max-w-64')}
          >
            <option value="">The whole world</option>
            {places.map((x) => (
              <option key={x} value={x}>
                {byCode.get(x)!.name}
              </option>
            ))}
          </select>
        </div>
      }
    >
      {kinds.length > 1 ? (
        <Tabs
          label={`Kinds of ${c.label.toLowerCase()}`}
          value={kind}
          onChange={setKind}
          tabs={[
            { id: '', label: 'All' },
            ...kinds
              .filter(([id]) => !data || data.some((t) => t.kind === id))
              .map(([id, [, many]]) => {
                const Icon = KIND_ICON[id];
                return { id, label: many, icon: Icon ? <Icon aria-hidden /> : undefined };
              }),
          ]}
        />
      ) : null}
      {data ? (
        <>
          <p role="status" className="text-label font-normal text-text-muted">
            {learnNumber(list.length)} {list.length === 1 ? 'entry' : 'entries'}
            {cc ? ` for ${byCode.get(cc)?.name}` : ''}
          </p>
          {list.length ? (
            <Show key={`${kind}${cc}`} list={list} kind={kind} plain={!!cc || !!word} />
          ) : (
            <StateView
              state="empty"
              title="Nothing matches"
              description="Try another word, another kind or the whole world."
            />
          )}
        </>
      ) : error ? (
        <StateView
          state="error"
          title="This part could not be loaded"
          description="Check your connection and try again."
          action={<Button onClick={retry}>Try again</Button>}
        />
      ) : (
        <div className={GRID}>
          <Waiting n={8} className="h-64" />
        </div>
      )}
      <Sources ids={['wikidata', 'commons']} />
    </LearnPage>
  );
}

interface ShowProps {
  list: LearnThing[];
  /** '' = all kinds */
  kind: string;
  /** Filtered to something small: the plain grid is clearer. */
  plain: boolean;
}
export const Cards = ({ list, shelf }: { list: LearnThing[]; shelf: LearnShelf }) => (
  <More list={list}>
    {(shown) => (
      <ul className={GRID}>
        {shown.map((t, i) => (
          <Reveal as="li" key={t.q} i={i % 4}>
            <ThingCard t={t} shelf={shelf} />
          </Reveal>
        ))}
      </ul>
    )}
  </More>
);

/** A large picture with its words on it. */
export function Poster({
  t,
  shelf,
  className,
}: {
  t: LearnThing;
  shelf: LearnShelf;
  className?: string;
}) {
  const { open, byCode } = useLibrary();
  const place = t.cc.length === 1 ? byCode.get(t.cc[0]!) : undefined;
  return (
    <Press
      tilt
      onClick={() => open(t, shelf)}
      data-testid="learn-card"
      className={cn('min-h-48', className)}
    >
      <Pic q={t.q} kind={t.kind} className="absolute inset-0 !block size-full" />
      <span
        aria-hidden
        className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent"
      />
      <span className="absolute inset-x-0 bottom-0 block p-4 text-white">
        <span className="line-clamp-2 text-h3">{t.name}</span>
        <span className="mt-1 flex items-center gap-2 text-label font-normal text-white/90">
          {place ? <Flag code={place.code} className="w-5 shrink-0 rounded-[2px]" alt="" /> : null}
          <span className="line-clamp-1">
            {[place?.name, thingLine(t, shelf)].filter(Boolean).join(' · ')}
          </span>
        </span>
      </span>
    </Press>
  );
}

// ─── heritage: a mosaic ─────────────────────────────────────────────────────

function Heritage({ list, plain }: ShowProps) {
  if (plain || list.length < 9) return <Cards list={list} shelf="heritage" />;
  return (
    <>
      <ul className="grid auto-rows-[13rem] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {list.slice(0, 8).map((t, i) => (
          <Reveal
            as="li"
            key={t.q}
            i={i}
            from="zoom"
            className={cn(
              'flex',
              i === 0 && 'sm:col-span-2 sm:row-span-2',
              i === 3 && 'lg:row-span-2',
              i === 7 && 'sm:max-lg:col-span-2',
            )}
          >
            <Poster t={t} shelf="heritage" className="h-full" />
          </Reveal>
        ))}
      </ul>
      <Section title="More places" text="Best known first">
        <Cards list={list.slice(8)} shelf="heritage" />
      </Section>
    </>
  );
}

// ─── food: a table laid by continent ────────────────────────────────────────

const CONTINENTS = (Object.keys(LEARN_CONTINENTS) as LearnContinent[]).filter((k) => k !== 'AN');
function Food({ list, plain, kind }: ShowProps) {
  const { byCode, open } = useLibrary();
  if (plain) return <Cards list={list} shelf="food" />;
  const spices = list.filter((t) => t.kind === 'spice');
  return (
    <>
      {spices.length ? (
        <Section
          title="Spices and herbs"
          text="Small things that changed trade routes and kitchens"
        >
          <ul className="flex flex-wrap gap-2.5">
            {spices.map((t, i) => (
              <Reveal as="li" key={t.q} i={i % 9} from="zoom">
                <Press
                  onClick={() => open(t, 'food')}
                  className="!flex !w-auto items-center gap-2.5 !rounded-full py-1.5 pl-1.5 pr-4"
                >
                  <Pic q={t.q} kind="spice" className="size-10 rounded-full [&_svg]:size-5" />
                  <span className="text-label text-text">{t.name}</span>
                </Press>
              </Reveal>
            ))}
          </ul>
        </Section>
      ) : null}
      {kind === 'spice'
        ? null
        : CONTINENTS.map((k) => {
            const here = list.filter(
              (t) => t.kind === 'food' && t.cc.length && byCode.get(t.cc[0]!)?.continents[0] === k,
            );
            return here.length ? (
              <Section
                key={k}
                title={LEARN_CONTINENTS[k].name}
                text={`${learnNumber(here.length)} dishes. Best known first.`}
              >
                <Shelf label={`Dishes of ${LEARN_CONTINENTS[k].name}`}>
                  {here.slice(0, 24).map((t) => (
                    <li key={t.q} className="flex w-56">
                      <ThingCard t={t} shelf="food" />
                    </li>
                  ))}
                </Shelf>
              </Section>
            ) : null;
          })}
      <Section title="The whole menu">
        <Cards list={list.filter((t) => t.kind === 'food')} shelf="food" />
      </Section>
    </>
  );
}

// ─── culture: a year of days, and shelves ───────────────────────────────────

const MONTHS = 'January February March April May June July August September October November December'.split(' '); // prettier-ignore
export function HolidayYear({ list }: { list: LearnThing[] }) {
  const { open, byCode } = useLibrary();
  const [month, setMonth] = React.useState(MONTHS[new Date().getMonth()]!);
  const days = list
    .filter((t) => t.day?.startsWith(`${month} `))
    .sort((a, b) => Number(a.day!.split(' ')[1]) - Number(b.day!.split(' ')[1]));
  return (
    <div data-testid="learn-year">
      <Tabs
        label="Month"
        value={month}
        onChange={setMonth}
        tabs={MONTHS.map((m) => ({ id: m, label: m }))}
      />
      {days.length ? (
        <ul key={month} className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {days.map((t, i) => (
            <Reveal as="li" key={t.q} i={i}>
              <Press onClick={() => open(t, 'culture')} className="!flex h-full items-stretch">
                <span className="lh-fill flex w-16 shrink-0 flex-col items-center justify-center">
                  <span className="text-meta font-normal">{month.slice(0, 3)}</span>
                  <span className="text-h1 tabular-nums">{t.day!.split(' ')[1]}</span>
                </span>
                <span className="min-w-0 p-3">
                  <span className="line-clamp-2 text-body font-semibold text-text">{t.name}</span>
                  <span className="line-clamp-1 text-label font-normal text-text-muted">
                    {t.cc
                      .slice(0, 3)
                      .map((x) => byCode.get(x)?.name)
                      .filter(Boolean)
                      .join(', ')}
                    {t.cc.length > 3 ? ` and ${t.cc.length - 3} more` : ''}
                  </span>
                </span>
              </Press>
            </Reveal>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-label font-normal text-text-muted">
          No holiday with a fixed date in {month} is on this list.
        </p>
      )}
    </div>
  );
}
function Culture({ list, plain, kind }: ShowProps) {
  const holidays = list.filter((t) => t.kind === 'holiday' || t.kind === 'festival');
  const dated = holidays.some((t) => t.day);
  return (
    <>
      {dated && (!kind || kind === 'holiday') ? (
        <Section title="A year around the world" text="Holidays with a fixed date, by month">
          <HolidayYear list={holidays} />
        </Section>
      ) : null}
      {kind || plain ? (
        <Cards list={list} shelf="culture" />
      ) : (
        Object.entries(LEARN_KINDS.culture).map(([id, [, many]]) => {
          const here = list.filter((t) => t.kind === id);
          return here.length ? (
            <Section key={id} title={many} text={`${learnNumber(here.length)} entries`}>
              <Shelf label={many}>
                {here.slice(0, 20).map((t) => (
                  <li key={t.q} className="flex w-60">
                    <Poster t={t} shelf="culture" className="h-64" />
                  </li>
                ))}
              </Shelf>
            </Section>
          ) : null;
        })
      )}
    </>
  );
}

// ─── history: slide through time ────────────────────────────────────────────

/** The slider gives recent centuries more room: its position is not the year itself. */
const LAST = 2000;
const yearAt = (p: number) => Math.round((LAST - 7000 * (1 - p / 1000) ** 2.4) / 5) * 5;
const placeOf = (y: number) => Math.round(1000 * (1 - ((LAST - y) / 7000) ** (1 / 2.4)));
function History({ list, plain }: ShowProps) {
  const { byCode, open } = useLibrary();
  const [at, setAt] = React.useState(() => placeOf(1500));
  const year = yearAt(at);
  const alive = list.filter(
    (t) => t.from !== undefined && t.to !== undefined && t.from <= year && t.to >= year,
  );
  if (plain && list.length < 5) return <Cards list={list} shelf="history" />;
  return (
    <>
      <Section
        title="Who was there in…"
        text="Slide to a year. Each bar is a state on this list, from its first year to its last."
      >
        <div className="lh-card p-4 md:p-6" data-testid="learn-timeline">
          <p className="lh-text text-center text-display tabular-nums" aria-live="polite">
            {learnYear(year)}
          </p>
          <input
            type="range"
            min={0}
            max={1000}
            value={at}
            onChange={(e) => setAt(Number(e.target.value))}
            aria-label="Year"
            aria-valuetext={learnYear(year)}
            className="mt-3 h-11 w-full accent-[var(--lh-accent)]"
          />
          <div className="flex justify-between text-meta font-normal text-text-muted">
            <span>{learnYear(yearAt(0))}</span>
            <span>{LAST}</span>
          </div>
          {alive.length ? (
            <ul className="mt-4 space-y-2">
              {alive
                .slice(0, 14)
                .sort((a, b) => a.from! - b.from!)
                .map((t) => {
                  const a = Math.max(0, placeOf(t.from!)) / 10;
                  const b = Math.min(1000, placeOf(Math.min(LAST, t.to!))) / 10;
                  return (
                    <li key={t.q}>
                      <button
                        type="button"
                        onClick={() => open(t, 'history')}
                        className="block w-full rounded-lg text-left hover:bg-surface-raised"
                      >
                        <span className="flex items-baseline justify-between gap-3 px-1 text-label">
                          <span className="min-w-0 truncate text-text">{t.name}</span>
                          <span className="shrink-0 font-normal text-text-muted">
                            {learnYears(t)}
                          </span>
                        </span>
                        <span className="relative mt-1 block h-3 rounded-full bg-surface-raised">
                          <span
                            className="lh-line absolute inset-y-0 rounded-full"
                            style={{ left: `${a}%`, width: `${Math.max(1, b - a)}%` }}
                          />
                          <span
                            aria-hidden
                            className="absolute -inset-y-1 w-0.5 bg-text"
                            style={{ left: `${at / 10}%` }}
                          />
                        </span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          ) : (
            <p className="mt-4 text-center text-label font-normal text-text-muted">
              No state on this list existed in {learnYear(year)}. That says something about the
              list, not about the people who lived then.
            </p>
          )}
          {alive.length > 14 ? (
            <p className="mt-3 text-meta font-normal text-text-muted">
              And {alive.length - 14} more on this list.
            </p>
          ) : null}
        </div>
      </Section>
      {plain
        ? null
        : CONTINENTS.map((k) => {
            const here = list.filter((t) => byCode.get(t.cc[0]!)?.continents[0] === k);
            return here.length ? (
              <Section key={k} title={LEARN_CONTINENTS[k].name} text={`${here.length} past states`}>
                <Shelf label={`Past states of ${LEARN_CONTINENTS[k].name}`}>
                  {here.slice(0, 20).map((t) => (
                    <li key={t.q} className="flex w-60">
                      <ThingCard t={t} shelf="history" />
                    </li>
                  ))}
                </Shelf>
              </Section>
            ) : null;
          })}
      <Section title="From first to last">
        <Cards list={[...list].sort((a, b) => (a.from ?? 0) - (b.from ?? 0))} shelf="history" />
      </Section>
    </>
  );
}

// ─── people: faces ──────────────────────────────────────────────────────────

export function Face({ t }: { t: LearnThing }) {
  const { open, byCode } = useLibrary();
  const place = byCode.get(t.cc[0] ?? '');
  return (
    <button
      type="button"
      onClick={() => open(t, 'people')}
      data-testid="learn-card"
      className="lh-press group flex w-full flex-col items-center rounded-2xl border border-transparent p-3 !text-center"
    >
      <span className="lh-line rounded-full p-1">
        <Pic q={t.q} kind={t.kind} className="size-28 rounded-full ring-4 ring-surface" />
      </span>
      <span className="mt-3 line-clamp-2 text-body font-semibold text-text">{t.name}</span>
      <span className="lh-text text-label">{learnYears(t)}</span>
      <span className="mt-0.5 flex items-center gap-1.5 text-label font-normal text-text-muted">
        {place ? <Flag code={place.code} className="w-5 rounded-[2px]" alt="" /> : null}
        {LEARN_KINDS.people[t.kind]![0]}
      </span>
    </button>
  );
}
const Faces = ({ list }: { list: LearnThing[] }) => (
  <More list={list}>
    {(shown) => (
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {shown.map((t, i) => (
          <Reveal as="li" key={t.q} i={i % 6} from="zoom">
            <Face t={t} />
          </Reveal>
        ))}
      </ul>
    )}
  </More>
);
function People({ list, kind, plain }: ShowProps) {
  if (kind || plain) return <Faces list={list} />;
  return Object.entries(LEARN_KINDS.people).map(([id, [, many]]) => {
    const here = list.filter((t) => t.kind === id);
    return here.length ? (
      <Section key={id} title={many} text={`${here.length} people`}>
        <Shelf label={many}>
          {here.slice(0, 18).map((t) => (
            <li key={t.q} className="w-44">
              <Face t={t} />
            </li>
          ))}
        </Shelf>
      </Section>
    ) : null;
  });
}

// ─── nature: statuses and sizes ─────────────────────────────────────────────

const RISK = ['CR', 'EN', 'VU'] as const;
const SIZED: [string, string][] = [
  ['mountain', 'Mountains, by height'],
  ['river', 'Rivers, by length'],
  ['lake', 'Lakes, by area'],
  ['desert', 'Deserts, by area'],
  ['island', 'Islands, by area'],
];
export function Sizes({ list, title }: { list: LearnThing[]; title: string }) {
  const { open } = useLibrary();
  const top = [...list].filter((t) => t.size).sort((a, b) => b.size! - a.size!).slice(0, 8); // prettier-ignore
  if (top.length < 3) return null;
  return (
    <Reveal className="lh-card p-4">
      <h3 className="text-h3 text-text">{title}</h3>
      <ol className="mt-3 space-y-2.5">
        {top.map((t, i) => (
          <li key={t.q}>
            <button
              type="button"
              onClick={() => open(t, 'nature')}
              className="block w-full text-left"
            >
              <span className="flex justify-between gap-3 text-label">
                <span className="min-w-0 truncate text-text">{t.name}</span>
                <span className="shrink-0 font-normal tabular-nums text-text-muted">
                  {learnSize(t)}
                </span>
              </span>
              <span className="mt-1 block h-2.5 rounded-full bg-surface-raised">
                <span
                  className="lh-line lh-grow block h-full rounded-full"
                  style={
                    {
                      width: `${(t.size! / top[0]!.size!) * 100}%`,
                      '--i': i,
                    } as React.CSSProperties
                  }
                />
              </span>
            </button>
          </li>
        ))}
      </ol>
    </Reveal>
  );
}
function Nature({ list, kind, plain }: ShowProps) {
  const risk = list.filter((t) => (RISK as readonly string[]).includes(t.iucn ?? ''));
  const sizes = SIZED.filter(([k]) => !kind || kind === k);
  return (
    <>
      {sizes.length && list.some((t) => t.size) ? (
        <Section title="How they compare" text="The largest on this list that have a measurement">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {sizes.map(([k, title]) => (
              <Sizes key={k} title={title} list={list.filter((t) => t.kind === k)} />
            ))}
          </div>
        </Section>
      ) : null}
      {risk.length && !plain ? (
        <Section
          title="Under threat"
          text="Species with a high risk of dying out in the wild (IUCN)"
        >
          <Shelf label="Species under threat">
            {risk
              .slice(0, 30)
              .sort((a, b) => RISK.indexOf(a.iucn as 'CR') - RISK.indexOf(b.iucn as 'CR'))
              .map((t) => (
                <li key={t.q} className="flex w-60">
                  <ThingCard t={t} shelf="nature" />
                </li>
              ))}
          </Shelf>
          <p className="mt-1 text-meta font-normal text-text-muted">
            {RISK.map((r) => `${r}: ${LEARN_IUCN[r].toLowerCase()}`).join(' · ')}
          </p>
        </Section>
      ) : null}
      <Section title={kind ? LEARN_KINDS.nature[kind]![1] : 'Everything in nature'}>
        <Cards list={list} shelf="nature" />
      </Section>
    </>
  );
}

// ─── inventions: a line through time ────────────────────────────────────────

function Inventions({ list }: ShowProps) {
  const [down, setDown] = React.useState(true);
  const sorted = React.useMemo(
    () =>
      [...list]
        .filter((t) => t.from !== undefined)
        .sort((a, b) => (down ? a.from! - b.from! : b.from! - a.from!)),
    [list, down],
  );
  return (
    <Section
      title="Through time"
      text="The year and the maker Wikidata credits. Many ideas had several people behind them."
      action={
        <Button size="sm" variant="secondary" onClick={() => setDown((d) => !d)}>
          {down ? <ArrowDown aria-hidden /> : <ArrowUp aria-hidden />}
          {down ? 'Oldest first' : 'Newest first'}
        </Button>
      }
    >
      <More list={sorted} step={20}>
        {(shown) => (
          <ol className="relative space-y-4 pl-6 md:pl-0">
            <span
              aria-hidden
              className="lh-line absolute inset-y-0 left-1.5 w-1 rounded-full md:left-1/2 md:-translate-x-1/2"
            />
            {shown.map((t, i) => (
              <Reveal
                as="li"
                key={t.q}
                from={i % 2 ? 'right' : 'left'}
                className={cn('relative md:w-1/2', i % 2 ? 'md:ml-auto md:pl-10' : 'md:pr-10')}
              >
                <span
                  aria-hidden
                  className={cn(
                    'lh-fill absolute -left-[1.45rem] top-6 size-4 rounded-full ring-4 ring-bg',
                    i % 2 ? 'md:-left-2' : 'md:-right-2 md:left-auto',
                  )}
                />
                <ThingCard t={t} shelf="inventions" wide />
              </Reveal>
            ))}
          </ol>
        )}
      </More>
    </Section>
  );
}

const SHOW: Record<Exclude<LearnShelf, 'space' | 'science'>, (p: ShowProps) => React.ReactNode> = {
  heritage: Heritage,
  food: Food,
  culture: Culture,
  history: History,
  people: People,
  nature: Nature,
  inventions: Inventions,
};
/** The same layouts for one country's part of a shelf. */
export const ShelfPart = ({ shelf, list }: { shelf: keyof typeof SHOW; list: LearnThing[] }) => {
  const Show = SHOW[shelf];
  return <Show list={list} kind="" plain />;
};
