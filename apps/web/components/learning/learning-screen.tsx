'use client';
import * as React from 'react';
import { ArrowLeft, Globe, Shuffle } from 'lucide-react';
import {
  GEO_LANDMARKS,
  LEARN_GROUPS,
  LEARN_MODULES,
  learnNorm,
  learnNumber,
  learnOfDay,
  learnShort,
  type LearnContinent,
  type LearnCountry,
  type LearnGroup,
  type LearnHit,
  type LearnModuleId,
} from '@sampledge/contracts';
import { Button, Input, StateView, cn } from '@sampledge/ui';
import { useFeatureShown } from '@/lib/features';
import { localDay } from '@/lib/games-hub';
import { loadCountries, useLearnIndex, useLoaded } from '@/lib/learning';
import { Flag, LandmarkArt } from '../brain/geo/geo-visuals';
import { FeatureHelp } from '../feature-help';
import { CountryPage } from './country-page';
import { Explorer, START_LAYERS, surprise, type Focus } from './explorer';
import { ContinentChips, CountryCard, LearnSearch, ModuleTile } from './learn-ui';
import { TopicList, WorldClockPage } from './topics';
import { WorldMap, type MapStyle } from './world-map';

type View =
  | { at: 'home' }
  | { at: 'globe'; focus: Focus; style?: MapStyle }
  | { at: 'countries' | 'flags'; continent: LearnContinent | null }
  | { at: 'time' | 'languages' | 'money' }
  | { at: 'country'; code: string };

const VIEWS: View['at'][] = ['home', 'globe', 'countries', 'flags', 'time', 'languages', 'money', 'country']; // prettier-ignore
const KEEP = 'sc.learn.view';
const kept = (): View => {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEEP) ?? 'null') as View | null;
    if (v && VIEWS.includes(v.at)) return v;
  } catch {
    // Private windows may refuse storage; start on the first page.
  }
  return { at: 'home' };
};

/** Learning Hub (docs/learning-hub.md): explore the world, on the Connect side. */
export function LearningScreen({
  onOpenBrain,
  onLeave,
  globe: allowed = true,
}: {
  onOpenBrain?: () => void;
  /** The phone app's Back button, pressed on the first page. */
  onLeave?: () => void;
  globe?: boolean;
}) {
  const [trail, setTrail] = React.useState<View[]>(() => [kept()]);
  const view = trail.at(-1)!;
  const { data: countries, error, retry } = useLoaded(loadCountries);
  const [withCities, setCities] = React.useState(false);
  const index = useLearnIndex(countries, withCities);
  const globe = useFeatureShown('learning.globe') && allowed;
  const byCode = React.useMemo(
    () => new Map((countries ?? []).map((c) => [c.code, c])),
    [countries],
  );
  React.useEffect(() => {
    try {
      sessionStorage.setItem(KEEP, JSON.stringify(view));
    } catch {
      // Not kept; a refresh starts on the first page.
    }
  }, [view]);

  const go = (v: View) => setTrail((t) => [...t.slice(-30), v]);
  const back = () => setTrail((t) => (t.length > 1 ? t.slice(0, -1) : [{ at: 'home' }]));
  const open = (h: LearnHit) =>
    h.kind === 'country'
      ? go({ at: 'country', code: h.country.code })
      : h.kind === 'region'
        ? go({ at: 'globe', focus: { kind: 'country', code: h.country.code, region: h.id } })
        : h.kind === 'city'
          ? go({ at: 'globe', focus: { kind: 'city', city: h.city } })
          : go({ at: 'countries', continent: h.id });
  React.useEffect(() => {
    if (!onLeave) return;
    const on = () => (trail.length > 1 || view.at !== 'home' ? back() : onLeave());
    window.addEventListener('learn:back', on);
    return () => window.removeEventListener('learn:back', on);
  });
  // A new page starts at its top.
  const page = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [view]);
  const needCities = React.useCallback(() => setCities(true), []);

  if (!countries)
    return error ? (
      <StateView
        state="error"
        title="Learning Hub could not be loaded"
        description="Check your connection and try again."
        action={<Button onClick={retry}>Try again</Button>}
      />
    ) : (
      <StateView state="loading" title="Opening Learning Hub…" />
    );

  const lucky = () => void surprise(countries).then((focus) => go({ at: 'globe', focus }));
  if (view.at === 'globe')
    return (
      <Explorer
        countries={countries}
        index={index}
        byCode={byCode}
        start={view.focus}
        startStyle={view.style}
        flatOnly={!globe}
        onCities={needCities}
        onBack={back}
        onOpenCountry={(code) => go({ at: 'country', code })}
        onOpenContinent={(continent) => go({ at: 'countries', continent })}
      />
    );
  const country = view.at === 'country' ? byCode.get(view.code) : undefined;
  return (
    <div ref={page} className="min-h-0 flex-1 overflow-y-auto" data-testid="learning-hub">
      {country ? (
        <CountryPage
          country={country}
          countries={countries}
          byCode={byCode}
          onBack={back}
          onCountry={(code) => go({ at: 'country', code })}
          onMap={(region) =>
            go({ at: 'globe', focus: { kind: 'country', code: country.code, region } })
          }
          onSurprise={lucky}
          onContinent={(continent) => go({ at: 'countries', continent })}
        />
      ) : view.at === 'time' ? (
        <WorldClockPage
          countries={countries}
          index={index}
          onSearch={needCities}
          onBack={back}
          onCountry={(code) => go({ at: 'country', code })}
        />
      ) : view.at === 'languages' || view.at === 'money' ? (
        <TopicList
          key={view.at}
          kind={view.at}
          countries={countries}
          onBack={back}
          onCountry={(code) => go({ at: 'country', code })}
        />
      ) : view.at === 'countries' || view.at === 'flags' ? (
        <Gallery
          key={view.at}
          flags={view.at === 'flags'}
          start={view.continent}
          countries={countries}
          byCode={byCode}
          onBack={back}
          onOpen={(code) => go({ at: 'country', code })}
        />
      ) : (
        <Home
          countries={countries}
          byCode={byCode}
          globe={globe}
          search={
            <LearnSearch
              index={index}
              onOpen={open}
              onFocus={needCities}
              onDark
              className="w-full max-w-lg"
            />
          }
          onCountry={(code) => go({ at: 'country', code })}
          onGlobe={(focus) => go({ at: 'globe', focus })}
          onSurprise={lucky}
          onModule={(id) => {
            if (id === 'globe') go({ at: 'globe', focus: null });
            else if (id === 'atlas') go({ at: 'globe', focus: null, style: 'physical' });
            else if (id === 'countries' || id === 'flags') go({ at: id, continent: null });
            else if (id === 'time' || id === 'languages' || id === 'money') go({ at: id });
            else if (id === 'challenges') onOpenBrain?.();
          }}
          canPlay={!!onOpenBrain}
        />
      )}
    </div>
  );
}

function Home({
  countries,
  byCode,
  globe,
  search,
  canPlay,
  onCountry,
  onGlobe,
  onSurprise,
  onModule,
}: {
  countries: LearnCountry[];
  byCode: Map<string, LearnCountry>;
  globe: boolean;
  search: React.ReactNode;
  canPlay: boolean;
  onCountry: (code: string) => void;
  onGlobe: (focus: Focus) => void;
  onSurprise: () => void;
  onModule: (id: LearnModuleId) => void;
}) {
  const [no3d, setNo3d] = React.useState(false);
  const today = localDay();
  const known = React.useMemo(() => countries.filter((c) => c.status === 'un'), [countries]);
  const ofDay = learnOfDay(known, today);
  const flagOfDay = learnOfDay(known, today, 3);
  const wonder = learnOfDay(GEO_LANDMARKS, today)!;
  const mods = LEARN_MODULES.filter((m) => m.id !== 'challenges' || canPlay);
  const ready = mods.filter((m) => 'ready' in m);
  const next = mods.filter((m) => !('ready' in m));
  return (
    <div className="mx-auto w-full max-w-7xl space-y-8 p-4 md:p-6">
      <section className="relative flex min-h-[34rem] flex-col overflow-hidden rounded-3xl bg-[#030817] text-white lg:min-h-[32rem] lg:flex-row">
        <div className="relative z-10 flex flex-col justify-center gap-4 p-6 md:p-10 lg:w-[52%]">
          <h1 className="flex items-center gap-2 text-display text-white">
            <span>Welcome to Learning Hub</span>
            <FeatureHelp id="learning-hub" />
          </h1>
          <p className="text-h3 text-sky-200">Your World of Knowledge Starts Here.</p>
          <p className="max-w-lg text-body text-slate-200">
            Explore countries, discover cultures, understand history, learn fascinating facts and
            expand your knowledge of the world.
          </p>
          {search}
          <div className="flex flex-wrap gap-2">
            <Button
              size="lg"
              onClick={() => onGlobe(null)}
              data-testid="learn-explore"
              className="bg-white text-[#0a1a4f] hover:bg-sky-100"
            >
              <Globe aria-hidden /> Explore the globe
            </Button>
            <Button
              size="lg"
              variant="ghost"
              onClick={onSurprise}
              className="border border-white/30 text-white hover:bg-white/15 hover:text-white"
            >
              <Shuffle aria-hidden /> Surprise me
            </Button>
          </div>
        </div>
        <div className="relative h-80 shrink-0 lg:absolute lg:h-auto lg:inset-y-0 lg:right-0 lg:w-[54%]">
          <WorldMap
            countries={countries}
            flat={!globe || no3d}
            style="satellite"
            layers={HERO_LAYERS}
            selected={null}
            onNo3d={() => setNo3d(true)}
            small
            spin
            onPick={(spot) =>
              spot.code ? onGlobe({ kind: 'country', code: spot.code }) : undefined
            }
          />
        </div>
      </section>

      <section aria-labelledby="learn-today">
        <h2 id="learn-today" className="text-h2 text-text">
          New today
        </h2>
        <div className="mt-3 grid gap-4 lg:grid-cols-3">
          <button
            type="button"
            onClick={() => onCountry(wonder.country)}
            className="overflow-hidden rounded-2xl border border-border bg-surface text-left transition-shadow hover:shadow-lg"
          >
            <LandmarkArt
              id={wonder.id}
              className="aspect-[2/1] rounded-none object-cover shadow-none ring-0"
            />
            <span className="block p-4">
              <span className="block text-label font-normal text-text-muted">
                Landmark of the day
              </span>
              <span className="mt-1 block text-h3 text-text">{wonder.name}</span>
              <span className="mt-1 block text-label font-normal text-text-muted">
                {wonder.place}, {byCode.get(wonder.country)?.name}. {wonder.fact}
              </span>
            </span>
          </button>
          {ofDay ? (
            <button
              type="button"
              onClick={() => onCountry(ofDay.code)}
              className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface p-4 text-left transition-shadow hover:shadow-lg"
            >
              <span className="text-label font-normal text-text-muted">Country of the day</span>
              <span className="mt-3 flex items-center gap-3">
                <Flag code={ofDay.code} className="w-20" alt="" />
                <span className="text-h3 text-text">{ofDay.name}</span>
              </span>
              <span className="mt-3 block text-label font-normal text-text-muted">
                {[
                  ofDay.capitals[0] && `The capital is ${ofDay.capitals[0].name}.`,
                  ofDay.pop && `About ${learnShort(ofDay.pop.v)} people live there.`,
                  ofDay.langs.official[0] &&
                    `${ofDay.langs.official[0].name} is ${ofDay.langs.official.length > 1 ? 'one of the official languages' : 'the official language'}.`,
                  ofDay.cur[0] && `People pay with the ${ofDay.cur[0].name}.`,
                ]
                  .filter(Boolean)
                  .join(' ')}
              </span>
            </button>
          ) : null}
          {flagOfDay ? (
            <FlagOfDay key={flagOfDay.code} country={flagOfDay} pool={known} onOpen={onCountry} />
          ) : null}
        </div>
      </section>

      {(Object.keys(LEARN_GROUPS) as LearnGroup[]).map((g) => {
        const list = ready.filter((m) => m.group === g);
        return list.length ? (
          <section key={g} aria-label={LEARN_GROUPS[g]}>
            <h2 className="text-h2 text-text">{LEARN_GROUPS[g]}</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {list.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onModule(m.id)}
                  data-testid={`learn-module-${m.id}`}
                  className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4 text-left transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md"
                >
                  <ModuleTile id={m.id} />
                  <span>
                    <span className="block text-body font-semibold text-text">{m.label}</span>
                    <span className="block text-label font-normal text-text-muted">{m.text}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null;
      })}

      <section aria-labelledby="learn-next" className="pb-4">
        <h2 id="learn-next" className="text-h2 text-text">
          Coming next
        </h2>
        <ul className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {next.map((m) => (
            <li key={m.id} className="flex items-center gap-3">
              <ModuleTile id={m.id} className="size-9 rounded-lg opacity-70 shadow-none" />
              <span className="min-w-0">
                <span className="block text-label text-text">{m.label}</span>
                <span className="block text-meta font-normal text-text-muted">{m.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
const HERO_LAYERS = { ...START_LAYERS, names: false, capitals: false };

/** Guess first, then read: three names, one is right. */
function FlagOfDay({
  country,
  pool,
  onOpen,
}: {
  country: LearnCountry;
  pool: LearnCountry[];
  onOpen: (code: string) => void;
}) {
  const [picked, setPicked] = React.useState<string | null>(null);
  const choices = React.useMemo(() => {
    const near = pool.filter(
      (c) => c.code !== country.code && c.continents[0] === country.continents[0],
    );
    const others = [1, 2].map((salt) => learnOfDay(near, localDay(), salt)!);
    return [...new Set([country, ...others])].sort((a, b) => a.name.localeCompare(b.name));
  }, [country, pool]);
  return (
    <div className="rounded-2xl border border-border bg-surface p-4" data-testid="learn-flag-day">
      <p className="text-label font-normal text-text-muted">Flag of the day</p>
      <div className="mt-3 flex items-center gap-3">
        <Flag code={country.code} className="w-24 shrink-0" alt="Which country has this flag?" />
        <p className="text-h3 text-text" aria-live="polite">
          {picked
            ? picked === country.code
              ? `Right, it is ${country.name}.`
              : `It is ${country.name}.`
            : 'Whose flag is this?'}
        </p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {picked ? (
          <Button size="sm" onClick={() => onOpen(country.code)}>
            Read about {country.name}
          </Button>
        ) : (
          choices.map((c) => (
            <Button key={c.code} size="sm" variant="secondary" onClick={() => setPicked(c.code)}>
              {c.name}
            </Button>
          ))
        )}
      </div>
    </div>
  );
}

type Sort = 'name' | 'pop' | 'area';
/** Every country and territory, as cards with a fact or as a wall of flags. */
function Gallery({
  flags,
  start,
  countries,
  byCode,
  onBack,
  onOpen,
}: {
  flags: boolean;
  start: LearnContinent | null;
  countries: LearnCountry[];
  byCode: Map<string, LearnCountry>;
  onBack: () => void;
  onOpen: (code: string) => void;
}) {
  const [continent, setContinent] = React.useState(start);
  const [q, setQ] = React.useState('');
  const [sort, setSort] = React.useState<Sort>('name');
  const [only, setOnly] = React.useState<'all' | 'countries' | 'territories'>('all');
  const nameOf = (c: string) => byCode.get(c)?.name;
  const word = learnNorm(q);
  const starts = (c: LearnCountry) => +!learnNorm(c.name).startsWith(word);
  const list = countries
    .filter(
      (c) =>
        (!continent || c.continents.includes(continent)) &&
        (only === 'all' || (only === 'territories') === (c.status === 'territory')) &&
        (!word ||
          [c.name, c.official, ...c.aka, ...c.names].some((n) => learnNorm(n).includes(word))),
    )
    .sort((a, b) =>
      sort === 'name'
        ? starts(a) - starts(b)
        : sort === 'pop'
          ? (b.pop?.v ?? 0) - (a.pop?.v ?? 0)
          : (b.area ?? 0) - (a.area ?? 0),
    );
  const select = 'h-10 rounded-md border border-input-border bg-input px-3 text-label text-text';
  return (
    <div className="mx-auto w-full max-w-7xl p-4 md:p-6">
      <Button size="sm" variant="ghost" onClick={onBack}>
        <ArrowLeft aria-hidden /> Back
      </Button>
      <h1 className="mt-2 text-h1 text-text">
        {flags ? 'Flags of the World' : 'Countries and territories'}
      </h1>
      <div className="mt-4 flex flex-wrap gap-2">
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a country"
          aria-label="Find a country"
          className="max-w-xs"
        />
        <select
          aria-label="Show"
          className={select}
          value={only}
          onChange={(e) => setOnly(e.target.value as typeof only)}
        >
          <option value="all">Countries and territories</option>
          <option value="countries">Countries only</option>
          <option value="territories">Territories only</option>
        </select>
        <select
          aria-label="Sort by"
          className={select}
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
        >
          <option value="name">Name, A to Z</option>
          <option value="pop">Most people first</option>
          <option value="area">Largest first</option>
        </select>
      </div>
      <div className="mt-3">
        <ContinentChips value={continent} onChange={setContinent} />
      </div>
      <p className="mt-4 text-label font-normal text-text-muted" role="status">
        {list.length} {list.length === 1 ? 'place' : 'places'}
      </p>
      {list.length ? (
        <div
          className={cn(
            'mt-3 grid gap-3',
            flags
              ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
          )}
        >
          {list.map((c) =>
            flags ? (
              <button
                key={c.code}
                type="button"
                onClick={() => onOpen(c.code)}
                className="rounded-xl border border-border bg-surface p-3 text-center text-label text-text transition-shadow hover:shadow-md"
              >
                <Flag code={c.code} alt="" />
                <span className="mt-2 block">{c.name}</span>
              </button>
            ) : (
              <CountryCard
                key={c.code}
                country={c}
                nameOf={nameOf}
                fact={
                  sort === 'pop' && c.pop
                    ? `${learnShort(c.pop.v)} people`
                    : sort === 'area' && c.area
                      ? `${learnNumber(c.area)} km²`
                      : undefined
                }
                onOpen={() => onOpen(c.code)}
              />
            ),
          )}
        </div>
      ) : (
        <StateView
          state="empty"
          title="No place matches"
          description="Try another name or continent."
        />
      )}
    </div>
  );
}
