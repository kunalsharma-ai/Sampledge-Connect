'use client';
import * as React from 'react';
import {
  ArrowRight,
  Bookmark,
  Flame,
  Globe,
  Orbit,
  Shuffle,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  GEO_LANDMARKS,
  LEARN_GROUPS,
  LEARN_HOME,
  LEARN_PATHS,
  LEARN_QUIZZES,
  LEARN_QUIZ_IDS,
  learnBannerShown,
  learnHome,
  learnNextLesson,
  learnNumber,
  learnOfDay,
  learnShort,
  type LearnArticle,
  type LearnCategory,
  type LearnCity,
  type LearnCountry,
  type LearnGroup,
  type LearnHomeId,
  type LearnItem,
  type LearnShelf,
  type LearnThing,
  type LearnTrend,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { localDay } from '@/lib/games-hub';
import { loadCities, loadFacts, loadHighlights, useLoaded } from '@/lib/learning';
import { Flag, LandmarkArt } from '../brain/geo/geo-visuals';
import { FeatureHelp } from '../feature-help';
import { START_LAYERS, type Focus } from './explorer';
import { FactCard, mixFacts } from './facts';
import { Backdrop, Count, Press, Reveal, Ring, Section, Shelf, Tint, Waiting, Words, paletteVars, useKit } from './kit'; // prettier-ignore
import { ModuleTile } from './learn-ui';
import { useMine } from './me';
import { ItemRow } from './my-learning';
import { QUIZ_ICON, type RoundAsk } from './quiz';
import { Poster } from './shelves';
import { SolarInvite } from './solar/invite';
import { WorldMap } from './world-map';

/** The hub's first page (docs/learning-hub.md → First page). The console orders its sections. */
export interface HomeProps {
  countries: LearnCountry[];
  byCode: Map<string, LearnCountry>;
  globe: boolean;
  search: React.ReactNode;
  articles: LearnArticle[];
  trending: LearnTrend[];
  /** Brain Arena is there for this person. */
  canPlay: boolean;
  /** Quizzes and paths are part of this person's plan. */
  canQuiz: boolean;
  onCountry: (code: string) => void;
  onCity: (c: LearnCity) => void;
  onGlobe: (focus: Focus) => void;
  onSurprise: () => void;
  onCategory: (id: string) => void;
  onArticle: (id: string) => void;
  onItem: (i: LearnItem) => void;
  onRound: (r: RoundAsk) => void;
  onPath: (id: string) => void;
  onMine: () => void;
}
const HERO_LAYERS = { ...START_LAYERS, names: false, capitals: false };

export function Home(p: HomeProps) {
  const { policy, motion, categories } = useKit();
  const solar = categories.some((c) => c.id === 'solar' && c.on);
  const [no3d, setNo3d] = React.useState(false);
  const today = localDay();
  const parts: Record<LearnHomeId, () => React.ReactNode> = {
    today: () => <Today {...p} today={today} />,
    featured: () => <Featured {...p} today={today} />,
    progress: () => <Progress {...p} today={today} />,
    categories: () => <Categories {...p} />,
    facts: () => <Facts {...p} today={today} />,
    trending: () => <Trending {...p} />,
    challenge: () => <Challenge {...p} today={today} />,
    stories: () => <Stories {...p} />,
  };
  return (
    <div className="lh-page mx-auto w-full max-w-7xl space-y-9 p-4 md:p-6">
      <Banner {...p} today={today} />
      <section
        className="relative isolate flex min-h-[36rem] flex-col overflow-hidden rounded-3xl bg-[#030817] text-white lg:min-h-[34rem] lg:flex-row"
        style={paletteVars('ocean')}
      >
        <Backdrop kind="stars" />
        <div className="relative z-10 flex flex-col justify-center gap-4 p-6 md:p-10 lg:w-[52%]">
          <h1 className="flex items-center gap-2 text-display text-white">
            <span>
              <Words text="Welcome to Learning Hub" />
            </span>
            <FeatureHelp id="learning-hub" />
          </h1>
          <p className="lh-shine w-fit text-h3">Your World of Knowledge Starts Here.</p>
          <p className="max-w-lg text-body text-slate-200">
            Explore countries, discover cultures, understand history, learn fascinating facts and
            expand your knowledge of the world.
          </p>
          {p.search}
          <div className={cn('flex flex-wrap gap-2', solar && 'sm:grid sm:w-fit sm:grid-cols-2')}>
            <Button
              size="lg"
              onClick={() => p.onGlobe(null)}
              data-testid="learn-explore"
              className="bg-white text-[#0a1a4f] hover:bg-sky-100"
            >
              <Globe aria-hidden /> Explore the globe
            </Button>
            {solar ? (
              <Button
                size="lg"
                onClick={() => p.onCategory('solar')}
                data-testid="learn-solar-open"
                className="bg-[#6d4be0] text-white hover:bg-[#5b3cc4]"
              >
                <Orbit aria-hidden /> Solar System
              </Button>
            ) : null}
            <Button
              size="lg"
              variant="ghost"
              onClick={p.onSurprise}
              className="border border-white/30 text-white hover:bg-white/15 hover:text-white"
            >
              <Shuffle aria-hidden /> Surprise me
            </Button>
            <Button
              size="lg"
              variant="ghost"
              onClick={p.onMine}
              data-testid="learn-mine"
              className="border border-white/30 text-white hover:bg-white/15 hover:text-white"
            >
              <Bookmark aria-hidden /> My learning
            </Button>
          </div>
        </div>
        <div className="relative h-80 shrink-0 lg:absolute lg:inset-y-0 lg:right-0 lg:h-auto lg:w-[54%] lg:[mask-image:linear-gradient(90deg,transparent,#000_24%)]">
          <WorldMap
            countries={p.countries}
            flat={!p.globe || no3d}
            style="satellite"
            layers={HERO_LAYERS}
            selected={null}
            onNo3d={() => setNo3d(true)}
            small
            spin={motion !== 'off'}
            effects={
              motion === 'full' && policy.effects.ambient
                ? 'rich'
                : motion === 'off'
                  ? 'off'
                  : 'light'
            }
            onPick={(spot) =>
              spot.code ? p.onGlobe({ kind: 'country', code: spot.code }) : undefined
            }
          />
        </div>
      </section>
      {solar ? (
        <SolarInvite
          onOpen={(x) => (x ? p.onItem({ kind: 'space', ...x }) : p.onCategory('solar'))}
        />
      ) : null}
      {learnHome(policy)
        .filter((id) => p.canQuiz || (id !== 'challenge' && id !== 'progress'))
        .map((id) => (
          <React.Fragment key={id}>{parts[id]()}</React.Fragment>
        ))}
    </div>
  );
}
type Part = HomeProps & { today: string };

function Banner({ today, onCategory, onCountry }: Part) {
  const b = useKit().policy.banner;
  const [shut, setShut] = React.useState(false);
  if (shut || !learnBannerShown(b, today)) return null;
  const country = /^country:([A-Z]{2})$/.exec(b.opens)?.[1];
  return (
    <aside
      className="lh-hero flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl p-4 pr-14"
      style={paletteVars(b.palette)}
      data-testid="learn-banner"
    >
      <span aria-hidden className="lh-hero-light" />
      <div className="min-w-0 flex-1">
        <p className="text-h3 text-white">{b.title}</p>
        {b.text ? <p className="text-label font-normal text-white/90">{b.text}</p> : null}
      </div>
      {b.opens ? (
        <Button
          size="sm"
          className="bg-white text-[var(--lh-deep)] hover:bg-white/90"
          onClick={() => (country ? onCountry(country) : onCategory(b.opens))}
        >
          Open <ArrowRight aria-hidden />
        </Button>
      ) : null}
      <button
        type="button"
        aria-label="Close this message"
        onClick={() => setShut(true)}
        className="absolute right-2 top-2 flex size-10 items-center justify-center rounded-full hover:bg-white/20"
      >
        <X aria-hidden className="size-4" />
      </button>
    </aside>
  );
}

// ─── today ──────────────────────────────────────────────────────────────────

function Today({ countries, byCode, onCountry, today }: Part) {
  const { policy } = useKit();
  const known = React.useMemo(() => countries.filter((c) => c.status === 'un'), [countries]);
  const chosen = (kind: 'country' | 'flag') =>
    byCode.get(policy.daily.find((d) => d.date === today && d.kind === kind)?.country ?? '');
  const ofDay = chosen('country') ?? learnOfDay(known, today);
  const flagOfDay = chosen('flag') ?? learnOfDay(known, today, 3);
  const wonder = learnOfDay(GEO_LANDMARKS, today)!;
  return (
    <Section title={LEARN_HOME.today}>
      <div className="grid gap-4 lg:grid-cols-3">
        <Reveal className="flex">
          <Press tilt onClick={() => onCountry(wonder.country)}>
            <LandmarkArt
              id={wonder.id}
              className="lh-zoom aspect-[2/1] rounded-none object-cover shadow-none ring-0"
            />
            <span className="block p-4">
              <span className="lh-text block text-label">Landmark of the day</span>
              <span className="mt-1 block text-h3 text-text">{wonder.name}</span>
              <span className="mt-1 block text-label font-normal text-text-muted">
                {wonder.place}, {byCode.get(wonder.country)?.name}. {wonder.fact}
              </span>
            </span>
          </Press>
        </Reveal>
        {ofDay ? (
          <Reveal i={1} className="flex">
            <Tint palette="emerald" className="flex w-full">
              <Press
                tilt
                onClick={() => onCountry(ofDay.code)}
                className="lh-fill !flex flex-col !border-transparent p-5"
              >
                <span className="text-label text-white/90">Country of the day</span>
                <span className="mt-4 flex items-center gap-4">
                  <Flag code={ofDay.code} className="w-28 shadow-xl" alt="" />
                  <span className="text-h2 text-white">{ofDay.name}</span>
                </span>
                <span className="mt-4 block text-body font-normal text-white/95">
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
                <span className="mt-auto flex items-center gap-1.5 pt-4 text-label text-white">
                  Discover it <ArrowRight aria-hidden className="size-4" />
                </span>
              </Press>
            </Tint>
          </Reveal>
        ) : null}
        {flagOfDay ? (
          <Reveal i={2} className="flex">
            <FlagOfDay key={flagOfDay.code} country={flagOfDay} pool={known} onOpen={onCountry} />
          </Reveal>
        ) : null}
      </div>
    </Section>
  );
}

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
    <Tint
      palette="carnival"
      className="lh-card flex w-full flex-col p-5"
      data-testid="learn-flag-day"
    >
      <p className="lh-text text-label">Flag of the day</p>
      <div className="mt-4 flex items-center gap-4">
        <span className="lh-flag w-28 shrink-0">
          <Flag code={country.code} className="shadow-lg" alt="Which country has this flag?" />
        </span>
        <p className="text-h3 text-text" aria-live="polite">
          {picked
            ? picked === country.code
              ? `Right, it is ${country.name}.`
              : `It is ${country.name}.`
            : 'Whose flag is this?'}
        </p>
      </div>
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        {picked ? (
          <Button className="lh-fill lh-pop hover:opacity-90" onClick={() => onOpen(country.code)}>
            Read about {country.name}
          </Button>
        ) : (
          choices.map((c) => (
            <Button key={c.code} variant="secondary" onClick={() => setPicked(c.code)}>
              {c.name}
            </Button>
          ))
        )}
      </div>
    </Tint>
  );
}

// ─── featured places ────────────────────────────────────────────────────────

function Featured({ byCode, today, onCountry, onCity }: Part) {
  const { featured } = useKit().policy;
  const { data, error } = useLoaded(loadHighlights);
  const cities = useLoaded(loadCities, featured.cities.length > 0).data;
  const picks = React.useMemo(() => {
    if (!data) return [];
    const from: [LearnShelf, number][] = [
      ['heritage', 0], ['nature', 1], ['food', 2], ['heritage', 5], ['culture', 3], ['nature', 7],
      ['food', 8],
    ]; // prettier-ignore
    const out: [LearnThing, LearnShelf][] = [];
    const used = new Set<string>();
    for (const [shelf, salt] of from) {
      const t = learnOfDay(
        (data[shelf] ?? []).filter((x) => !used.has(x.cc[0]!)),
        today,
        salt,
      );
      if (!t) continue;
      used.add(t.cc[0]!);
      out.push([t, shelf]);
    }
    return out;
  }, [data, today]);
  const chosen = featured.countries.flatMap((c) => byCode.get(c) ?? []);
  const towns = featured.cities.flatMap(
    ([name, cc]) => cities?.find((c) => c.name === name && c.country === cc) ?? [],
  );
  if (error && !chosen.length) return null;
  return (
    <Section
      title={LEARN_HOME.featured}
      text={
        chosen.length || towns.length
          ? 'Chosen by the SampConnect team'
          : 'Another choice every day, from all over the world'
      }
    >
      {chosen.length || towns.length ? (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-4">
          {chosen.map((c, i) => (
            <Reveal as="li" key={c.code} i={i}>
              <Press tilt onClick={() => onCountry(c.code)} className="h-full p-4">
                <Flag code={c.code} alt="" className="w-28 shadow-lg" />
                <span className="mt-auto pt-3 block text-h3 text-text">{c.name}</span>
                <span className="block text-label font-normal text-text-muted">
                  {c.capitals[0]?.name}
                </span>
              </Press>
            </Reveal>
          ))}
          {towns.map((c, i) => (
            <Reveal as="li" key={`${c.name}${c.country}`} i={chosen.length + i} className="flex">
              <Press tilt onClick={() => onCity(c)} className="lh-fill h-full min-h-40 p-4">
                <span className="mt-auto block text-h3 text-white">{c.name}</span>
                <span className="block text-label font-normal text-white/90">
                  {byCode.get(c.country)?.name}
                </span>
              </Press>
            </Reveal>
          ))}
        </ul>
      ) : null}
      {picks.length && (chosen.length || towns.length) ? (
        <p className="mb-3 mt-6 text-label font-normal text-text-muted">
          Another choice every day, from all over the world
        </p>
      ) : null}
      {picks.length ? (
        <ul className="grid auto-rows-[12.5rem] grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {picks.map(([t, shelf], i) => (
            <Reveal
              as="li"
              key={t.q}
              i={i}
              from="zoom"
              className={cn('flex', !i && 'sm:col-span-2 sm:row-span-2')}
            >
              <ShelfTint shelf={shelf}>
                <Poster t={t} shelf={shelf} className="h-full" />
              </ShelfTint>
            </Reveal>
          ))}
        </ul>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Waiting n={4} className="h-52" />
        </div>
      )}
    </Section>
  );
}
const ShelfTint = ({ shelf, children }: { shelf: string; children: React.ReactNode }) => {
  const c = useKit().categories.find((x) => x.id === shelf);
  return (
    <Tint palette={c?.palette ?? 'ocean'} className="flex w-full">
      {children}
    </Tint>
  );
};

// ─── progress ───────────────────────────────────────────────────────────────

function Progress({ today, onMine, onItem, onPath, onCategory }: Part) {
  const { me, call, ready } = useMine();
  const [n] = me.days[today] ?? [0, 0];
  const goal = me.prefs.goal;
  const going = LEARN_PATHS.filter((p) => me.paths[p.id]?.length && learnNextLesson(p, me.paths[p.id])); // prettier-ignore
  const path = going[0];
  if (!ready) return <Waiting className="h-40" />;
  return (
    <Section
      title={LEARN_HOME.progress}
      text={
        call ? 'Only you can see this' : 'On this device only. Sign in to have quizzes counted.'
      }
      action={
        <Button size="sm" variant="secondary" onClick={onMine}>
          My learning <ArrowRight aria-hidden />
        </Button>
      }
    >
      <Tint palette="teal" className="grid gap-4 lg:grid-cols-3">
        <Reveal className="lh-card flex items-center gap-5 p-5">
          <Ring part={goal ? n / goal : 0} size={92} label={`${n} questions answered today`}>
            <span className="text-h2">{n}</span>
          </Ring>
          <div className="min-w-0">
            <p className="text-body font-semibold text-text">
              {goal ? `${Math.min(n, goal)} of ${goal} questions today` : `${n} questions today`}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-label font-normal text-text-muted">
              <Flame aria-hidden className="size-4" />
              {me.streak.now
                ? `${me.streak.now} ${me.streak.now === 1 ? 'day' : 'days in a row'}`
                : 'Answer one question to start a run of days'}
            </p>
          </div>
        </Reveal>
        <Reveal i={1} className="flex">
          <Press
            onClick={() => (path ? onPath(path.id) : onCategory('paths'))}
            className="!flex items-center gap-4 p-5"
          >
            <ModuleTile id={path?.look ?? 'paths'} />
            <span className="min-w-0">
              <span className="block text-body font-semibold text-text">
                {path ? path.label : 'Start a learning path'}
              </span>
              <span className="block text-label font-normal text-text-muted">
                {path
                  ? `Next: ${learnNextLesson(path, me.paths[path.id])!.label}`
                  : 'Short courses that remember your place'}
              </span>
            </span>
          </Press>
        </Reveal>
        <Reveal i={2}>
          {me.recent[0] ? (
            <div className="grid gap-2">
              {me.recent.slice(0, 2).map((r) => (
                <ItemRow key={`${r.kind}${r.id}`} item={r} onOpen={onItem} />
              ))}
            </div>
          ) : (
            <p className="flex h-full items-center rounded-2xl border border-dashed border-border-strong p-5 text-label font-normal text-text-muted">
              What you open shows up here, so you can go on where you stopped.
            </p>
          )}
        </Reveal>
      </Tint>
    </Section>
  );
}

// ─── categories ─────────────────────────────────────────────────────────────

function Categories({ onCategory, canPlay, canQuiz }: HomeProps) {
  const { categories } = useKit();
  const { me } = useMine();
  const liked = new Set(me.prefs.interests);
  return (
    <div className="space-y-7">
      {(Object.keys(LEARN_GROUPS) as LearnGroup[]).map((g) => {
        const list = categories
          .filter(
            (c) =>
              c.on &&
              c.group === g &&
              (c.id !== 'challenges' || canPlay) &&
              (canQuiz || (c.id !== 'daily' && c.id !== 'paths')),
          )
          .sort((a, b) => +liked.has(b.id) - +liked.has(a.id));
        return list.length ? (
          <Section key={g} title={LEARN_GROUPS[g]}>
            <ul className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
              {list.map((c, i) => (
                <Reveal
                  as="li"
                  key={c.id}
                  i={i % 4}
                  className={cn('flex', !i && list.length % 4 === 3 && 'lg:col-span-2')}
                >
                  <CategoryCard c={c} onOpen={() => onCategory(c.id)} />
                </Reveal>
              ))}
            </ul>
          </Section>
        ) : null;
      })}
    </div>
  );
}
export function CategoryCard({ c, onOpen }: { c: LearnCategory; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid={`learn-module-${c.id}`}
      style={paletteVars(c.palette)}
      className="lh lh-hero lh-press lh-tilt flex min-h-36 w-full flex-col justify-between rounded-2xl p-4"
    >
      <Backdrop kind={c.backdrop} />
      <span
        aria-hidden
        className="lh-wag flex size-12 items-center justify-center rounded-2xl bg-white/15"
      >
        <ModuleTile id={c.id} bare />
      </span>
      <span className="mt-4 block">
        <span className="block text-h3 text-white">{c.label}</span>
        <span className="block text-label font-normal text-white/90">{c.text}</span>
      </span>
    </button>
  );
}

// ─── facts, trending, challenges, stories ───────────────────────────────────

function Facts({ today, onCountry, onCategory }: Part) {
  const { data, error } = useLoaded(loadFacts);
  const list = React.useMemo(() => {
    const out: typeof data = [];
    for (const f of mixFacts(data ?? [], `home ${today}`))
      if (out.length < 3 && !out.some((x) => x.kind === f.kind)) out.push(f);
    return out;
  }, [data, today]);
  if (error) return null;
  return (
    <Section
      title={LEARN_HOME.facts}
      text="Three new cards every day"
      action={
        <Button size="sm" variant="secondary" onClick={() => onCategory('facts')}>
          More facts <ArrowRight aria-hidden />
        </Button>
      }
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data ? (
          list.map((f, i) => (
            <Reveal
              as="li"
              key={f.id}
              i={i}
              from="flip"
              className={cn(i === 2 && 'sm:max-lg:hidden')}
            >
              <FactCard fact={f} onCountry={onCountry} />
            </Reveal>
          ))
        ) : (
          <Waiting n={3} className="h-64" />
        )}
      </ul>
    </Section>
  );
}

/** Only what enough people really opened in the last seven days; otherwise it isn't there. */
function Trending({ trending, byCode, onCountry, onCategory }: HomeProps) {
  const { categories } = useKit();
  const list = trending
    .flatMap((t) => {
      const country = t.topic.startsWith('country:') ? byCode.get(t.topic.slice(8)) : undefined;
      const category = country ? undefined : categories.find((c) => c.id === t.topic && c.on);
      return country || category ? [{ ...t, country, category }] : [];
    })
    .slice(0, 8);
  if (!list.length) return null;
  return (
    <Section title={LEARN_HOME.trending} text="Counted without names over the last seven days">
      <Shelf label={LEARN_HOME.trending}>
        {list.map((t) => (
          <li key={t.topic} className="w-52">
            <Press
              onClick={() => (t.country ? onCountry(t.country.code) : onCategory(t.topic))}
              className="h-full p-4"
            >
              {t.country ? (
                <Flag code={t.country.code} className="w-16" alt="" />
              ) : (
                <ModuleTile id={t.topic} />
              )}
              <span className="mt-3 block text-body font-semibold text-text">
                {t.country?.name ?? t.category!.label}
              </span>
              <span className="flex items-center gap-1.5 text-label font-normal text-text-muted">
                <TrendingUp aria-hidden className="size-4" />
                <Count value={t.n} show={learnNumber} /> opens
              </span>
            </Press>
          </li>
        ))}
      </Shelf>
    </Section>
  );
}

function Challenge({ today, onRound, onCategory }: Part) {
  const { me } = useMine();
  const did = !!me.dailyDone && me.dailyDone >= today;
  const subject = learnOfDay(LEARN_QUIZ_IDS.slice(1), today, 5)!;
  const Icon = QUIZ_ICON[subject];
  return (
    <Section title={LEARN_HOME.challenge}>
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Reveal className="flex">
          <div
            className="lh-hero flex w-full flex-wrap items-center gap-5 rounded-3xl p-6"
            style={paletteVars('sunset')}
          >
            <span aria-hidden className="lh-hero-light" />
            <Sparkles aria-hidden className="size-14 shrink-0" strokeWidth={1.3} />
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-h2 text-white">Today’s challenge</p>
              <p className="mt-1 text-body text-white/95">
                {did
                  ? 'You have done it. A new one starts tomorrow.'
                  : 'Ten questions, the same for everybody, once a day.'}
              </p>
            </div>
            <Button
              size="lg"
              disabled={did}
              onClick={() => onRound({ quiz: 'mixed', level: 'intermediate', daily: true })}
              className="bg-white text-[var(--lh-deep)] hover:bg-white/90"
            >
              {did ? 'Done' : 'Start'}
            </Button>
          </div>
        </Reveal>
        <Reveal i={1} className="flex">
          <Tint palette="violet" className="flex w-full flex-col gap-3">
            <Press
              onClick={() => onRound({ quiz: subject, level: 'beginner' })}
              className="!flex flex-1 items-center gap-4 p-4"
            >
              <span className="lh-fill flex size-12 shrink-0 items-center justify-center rounded-2xl">
                <Icon aria-hidden className="lh-wag size-6" />
              </span>
              <span>
                <span className="block text-body font-semibold text-text">
                  {LEARN_QUIZZES[subject].label}
                </span>
                <span className="block text-label font-normal text-text-muted">
                  Today’s subject for a quick round
                </span>
              </span>
            </Press>
            <Button variant="secondary" onClick={() => onCategory('daily')}>
              All quizzes <ArrowRight aria-hidden />
            </Button>
          </Tint>
        </Reveal>
      </div>
    </Section>
  );
}

function Stories({ articles, onArticle }: HomeProps) {
  const list = [...articles].sort((a, b) => +b.pinned - +a.pinned).slice(0, 6);
  if (!list.length) return null;
  return (
    <Section title={LEARN_HOME.stories}>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((a, i) => (
          <Reveal as="li" key={a.id} i={i % 3} className="flex">
            <ArticleCard a={a} onOpen={() => onArticle(a.id)} />
          </Reveal>
        ))}
      </ul>
    </Section>
  );
}
export function ArticleCard({ a, onOpen }: { a: LearnArticle; onOpen: () => void }) {
  const c = useKit().categories.find((x) => x.id === a.category);
  return (
    <Tint palette={c?.palette ?? 'ocean'} className="flex w-full">
      <Press onClick={onOpen} className="p-5" data-testid="learn-article-card">
        <span aria-hidden className="lh-line absolute inset-x-0 top-0 h-1.5" />
        <span className="lh-text block text-label">{c?.label}</span>
        <span className="mt-1 block text-h3 text-text">{a.title}</span>
        <span className="mt-1 line-clamp-3 text-label font-normal text-text-muted">
          {a.summary}
        </span>
      </Press>
    </Tint>
  );
}
