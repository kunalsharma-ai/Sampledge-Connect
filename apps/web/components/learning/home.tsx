'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import {
  ArrowRight,
  Bookmark,
  CalendarRange,
  Earth as Earth3d,
  Flame,
  Globe,
  Orbit,
  Play,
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
  LEARN_SUBJECTS,
  learnBannerShown,
  learnHome,
  learnNextLesson,
  learnNorm,
  learnNumber,
  learnOfDay,
  learnShort,
  learnWeekOf,
  type LearnArticle,
  type LearnCategory,
  type LearnCity,
  type LearnCountry,
  type LearnGroup,
  type LearnHomeId,
  type LearnItem,
  type LearnMe,
  type LearnShelf,
  type LearnSubjectId,
  type LearnSubjectIndex,
  type LearnThing,
  type LearnTrend,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { localDay } from '@/lib/games-hub';
import { loadCities, loadFacts, loadHighlights, loadSubjects, useLoaded } from '@/lib/learning';
import { Flag, LandmarkArt } from '../brain/geo/geo-visuals';
import { FeatureHelp } from '../feature-help';
import { KnowledgeBoard } from './board';
import { START_LAYERS, type Focus } from './explorer';
import { FactCard, mixFacts } from './facts';
import { LAB_NAMES } from './lab-names';
import { Scene } from './cover';
import { Backdrop, Count, Press, Reveal, Ring, Section, Shelf, Tabs, Tint, Waiting, Words, paletteVars, useKit } from './kit'; // prettier-ignore
import { ModuleTile } from './learn-ui';
import { SaveButton } from './library';
import { useMine } from './me';
import { ItemRow } from './my-learning';
import type { RoundAsk } from './quiz';
import { ShareCardButton } from './share-card';
import { Poster } from './shelves';
import { SolarInvite } from './solar/invite';
import { SubjectArt } from './subject-art';
import { ReadCard, factCard } from './subjects';
import { LivePreview } from './live-preview';
import { No3d, WorldMap, use3d } from './world-map';
import { RankCard } from '../rankings/rank-card';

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
  onRead: (id: string) => void;
  onSession: (id: LearnSubjectId) => void;
  onLab: (id: LearnSubjectId) => void;
  onMine: () => void;
  onWorld: () => void;
  onEarth: () => void;
  onInteractive: () => void;
}
const HERO_LAYERS = { ...START_LAYERS, names: false, capitals: false };

export function Home(p: HomeProps) {
  const { policy, categories } = useKit();
  const solar = categories.some((c) => c.id === 'solar' && c.on);
  const open = categories.filter((c) => c.on && c.group === 'subjects');
  const today = localDay();
  const quick = learnOfDay(open, today, 2);
  const parts: Record<LearnHomeId, () => React.ReactNode> = {
    spark: () => <Spark {...p} today={today} />,
    // These two stand on the Knowledge Hub's page.
    news: () => null,
    books: () => null,
    challenge: () => <Challenge {...p} today={today} />,
    progress: () => <Progress {...p} today={today} />,
    subjects: () => <Subjects {...p} />,
    labs: () => <Labs {...p} today={today} />,
    foryou: () => <ForYou {...p} today={today} />,
    today: () => <Today {...p} today={today} />,
    board: () => (
      <Section title={LEARN_HOME.board} text="Only people who chose to be on it">
        <KnowledgeBoard />
      </Section>
    ),
    featured: () => <Featured {...p} today={today} />,
    categories: () => <Categories {...p} />,
    facts: () => <Facts {...p} today={today} />,
    trending: () => <Trending {...p} />,
    stories: () => <Stories {...p} />,
  };
  const shown = learnHome(policy, 'discovery').filter(
    (id) => p.canQuiz || !['challenge', 'progress', 'board'].includes(id),
  );
  return (
    <div className="lh-page mx-auto w-full max-w-7xl space-y-12 p-4 md:p-6">
      <Banner {...p} today={today} />
      <Earth {...p} solar={solar} />
      {solar ? (
        <SolarInvite
          onOpen={(x) => (x ? p.onItem({ kind: 'space', ...x }) : p.onCategory('solar'))}
        />
      ) : null}
      <Doors {...p} solar={solar} />
      <RankCard board="learning" />
      <section
        aria-labelledby="learn-session"
        className="lh-hero flex flex-col rounded-3xl lg:min-h-[32rem] lg:flex-row lg:items-center"
        style={paletteVars('cosmos')}
      >
        <span className="lh-hero-light" aria-hidden />
        <Backdrop kind="stars" />
        <div className="relative z-20 flex min-w-0 flex-col justify-center gap-4 p-6 md:p-10 lg:w-[54%]">
          <h2 id="learn-session" className="lh-shine w-fit text-h1">
            Two minutes a day. A world of ideas.
          </h2>
          <p className="max-w-lg text-body text-white/95">
            Facts with their sources, things you can move, short readings and quizzes in{' '}
            {open.length} subjects.
          </p>
          {quick ? (
            <Button
              size="lg"
              onClick={() => p.onSession(quick.id as LearnSubjectId)}
              data-testid="learn-start"
              className="w-fit bg-white text-[var(--lh-deep)] hover:bg-white/90"
            >
              <Play aria-hidden /> Today’s quick session
            </Button>
          ) : null}
        </div>
        <Drums onOpen={p.onCategory} />
      </section>
      {shown.map((id) => (
        <React.Fragment key={id}>{parts[id]()}</React.Fragment>
      ))}
    </div>
  );
}

/**
 * The Earth in 3D, first on the page (docs/learning-hub.md → First page): it turns by itself, a drag
 * turns it, a press opens the country. The three explorers stand beside it.
 */
function Earth(p: HomeProps & { solar: boolean }) {
  const { policy, motion } = useKit();
  const { no3d, lost, retry } = use3d();
  const quiet = 'border border-white/30 text-white hover:bg-white/15 hover:text-white';
  return (
    <section
      aria-labelledby="learn-hub-title"
      data-testid="learn-world"
      // The search list may hang over the edge, so only the picture is clipped.
      className="relative isolate flex min-h-[36rem] flex-col rounded-3xl bg-[#030817] text-white lg:min-h-[36rem] lg:flex-row"
      style={paletteVars('ocean')}
    >
      <span aria-hidden className="absolute inset-0 -z-10 overflow-hidden rounded-3xl">
        <Backdrop kind="stars" />
      </span>
      <div className="relative z-20 flex min-w-0 flex-col justify-center gap-4 p-6 md:p-10 lg:w-[52%]">
        <h1 id="learn-hub-title" className="flex items-center gap-2 text-display text-white">
          <span>
            <Words text="Discovery Hub" />
          </span>
          <FeatureHelp id="learning-hub" />
        </h1>
        <p className="lh-shine w-fit text-h3">Your world of knowledge starts here.</p>
        <p className="max-w-lg text-body text-slate-200">
          Fly through space, turn the Earth and open every country, with its cities, food, clocks
          and history. Press the globe anywhere.
        </p>
        {p.search}
        <div className="grid gap-2 sm:w-fit sm:grid-cols-2 sm:[&>button]:justify-start">
          {p.solar ? (
            <Button
              size="lg"
              onClick={() => p.onCategory('solar')}
              data-testid="learn-solar-open"
              className="bg-[#6d4be0] text-white hover:bg-[#5b3cc4]"
            >
              <Orbit aria-hidden /> Solar System Explorer
            </Button>
          ) : null}
          <Button
            size="lg"
            onClick={p.onEarth}
            data-testid="learn-earth-open"
            className="bg-[#0f766e] text-white hover:bg-[#115e59]"
          >
            <Earth3d aria-hidden /> Earth Explorer
          </Button>
          <Button
            size="lg"
            onClick={() => p.onGlobe(null)}
            data-testid="learn-explore"
            className="bg-white text-[#0a1a4f] hover:bg-sky-100"
          >
            <Globe aria-hidden /> World Explorer
          </Button>
          <Button size="lg" variant="ghost" onClick={p.onSurprise} className={quiet}>
            <Shuffle aria-hidden /> Surprise me
          </Button>
          <Button size="lg" variant="ghost" onClick={p.onMine} data-testid="learn-mine" className={quiet}>
            <Bookmark aria-hidden /> My progress
          </Button>
        </div>
      </div>
      <div className="relative h-80 shrink-0 overflow-hidden rounded-t-3xl max-lg:order-first lg:absolute lg:inset-y-0 lg:right-0 lg:h-auto lg:w-[54%] lg:rounded-tl-none lg:rounded-r-3xl lg:[mask-image:linear-gradient(90deg,transparent,#000_24%)]">
        <WorldMap
          countries={p.countries}
          flat={!p.globe || no3d}
          style="satellite"
          layers={HERO_LAYERS}
          selected={null}
          onNo3d={lost}
          small
          spin={motion !== 'off'}
          effects={motion === 'full' && policy.effects.ambient ? 'rich' : motion === 'off' ? 'off' : 'light'}
          onPick={(spot) =>
            spot.code ? p.onGlobe({ kind: 'country', code: spot.code }) : undefined
          }
        />
        {p.globe && no3d ? (
          <No3d onRetry={retry} className="absolute inset-x-4 bottom-4 lg:left-1/4" />
        ) : null}
      </div>
    </section>
  ); // prettier-ignore
}

/**
 * The subjects on two drums that turn against each other. Drag to spin, press to open. For the eye
 * only: the same subjects stand in the list below, where a keyboard and a screen reader find them.
 */
function Drums({ onOpen }: { onOpen: (id: string) => void }) {
  const { categories } = useKit();
  const list = categories.filter((c) => c.group === 'subjects' && c.on);
  const turn = React.useRef<HTMLDivElement>(null);
  const drag = React.useRef({ from: 0, at: 0, moved: false, down: false });
  if (list.length < 6) return null;
  const half = Math.ceil(list.length / 2);
  return (
    <div
      aria-hidden
      data-testid="learn-drums"
      className="lh-drums relative h-[18.5rem] w-full min-w-0 shrink-0 lg:w-auto lg:shrink lg:flex-1 cursor-grab touch-pan-y select-none overflow-hidden rounded-3xl [mask-image:linear-gradient(90deg,transparent,#000_14%_86%,transparent)] [perspective:1100px] active:cursor-grabbing lg:h-[34rem]"
      onPointerDown={(e) => (drag.current = { ...drag.current, from: e.clientX, down: true, moved: false })}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d.down || Math.abs(e.clientX - d.from) < 6) return;
        d.moved = true;
        turn.current?.style.setProperty('--turn', `${d.at + (e.clientX - d.from) * 0.4}deg`);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        if (d.moved) d.at += (e.clientX - d.from) * 0.4;
        d.down = false;
      }}
      onPointerLeave={() => (drag.current.down = false)}
    >
      <div ref={turn} className="absolute left-1/2 top-1/2 h-0 w-0 scale-[.6] [transform-style:preserve-3d] lg:scale-100">
        <span className="absolute -left-20 -top-20 size-40 rounded-full bg-[radial-gradient(circle_at_35%_30%,#fff,var(--lh-spark)_35%,var(--lh-mid)_75%)] opacity-90 shadow-[0_0_90px_30px_var(--lh-spark)]" />
        {[list.slice(0, half), list.slice(half)].map((row, k) => (
          <div
            key={k}
            className="[transform-style:preserve-3d]"
            style={{ transform: `translateY(${k ? 14 : -182}px) rotateY(calc(var(--turn, 0deg) * ${k ? -1 : 1}))` }}
          >
            <div className="lh-drum" data-back={k ? 'yes' : 'no'}>
              {row.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  tabIndex={-1}
                  onClick={() => (drag.current.moved ? undefined : onOpen(c.id))}
                  className="lh-hero -left-[4.25rem] top-0 flex h-[10.5rem] w-[8.5rem] flex-col items-center justify-between rounded-2xl border border-white/30 p-3 text-center shadow-xl"
                  style={{ ...paletteVars(c.palette), '--at': `${(360 / row.length) * i}deg`, '--far': `${Math.max(205, row.length * 24)}px` } as React.CSSProperties}
                >
                  <SubjectArt id={c.id as LearnSubjectId} className="w-full" />
                  <span className="text-label leading-tight text-white">{c.label}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  ); // prettier-ignore
}

/** Loads what is heavy only when somebody gets close to it. */
function Near({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    const o = new IntersectionObserver(([e]) => e!.isIntersecting && setNear(true), {
      rootMargin: '400px',
    });
    if (ref.current) o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return (
    <div ref={ref} className={className}>
      {near ? children : null}
    </div>
  );
}

/** The four parts of the hub, each behind a picture. */
function Doors(p: HomeProps & { solar: boolean }) {
  const { categories } = useKit();
  const on = (id: string) => categories.some((c) => c.id === id && c.on);
  const doors = [
    { id: 'world', title: 'Explore World', text: 'Every country, city, flag and landmark', art: { hero: 'globe', side: ['compass'], scene: 'clouds', tone: 'lagoon' }, go: p.onWorld, on: on('globe') || on('countries') },
    { id: 'solar', title: 'Explore Solar System', text: 'Fly from the Sun to distant stars', art: { hero: 'planet', side: ['rocket'], scene: 'space', tone: 'royal' }, go: () => p.onCategory('solar'), on: p.solar },
    { id: 'facts', title: 'Amazing Facts', text: 'Discoveries with their sources', art: { hero: 'bulb', side: ['magnifier'], scene: 'rays', tone: 'gold' }, go: () => p.onCategory('facts'), on: on('facts') },
    { id: 'interactive', title: 'Interactive Exploration', text: 'Things to move, quizzes and journeys', art: { hero: 'headgears', side: ['target'], scene: 'cogs', tone: 'wine' }, go: p.onInteractive, on: true },
  ] as const; // prettier-ignore
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="discovery-doors">
      {doors.filter((d) => d.on).map((d, i) => (
        <Reveal as="li" key={d.id} i={i} className="flex">
          <button type="button" onClick={d.go} data-testid={`door-${d.id}`} className="cv-tilt relative isolate flex h-52 w-full flex-col justify-end overflow-hidden rounded-3xl p-5 text-left text-white outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:h-72">
            {d.id === 'world' || d.id === 'solar' ? (
              <LivePreview kind={d.id} />
            ) : (
              <Scene {...d.art} sizes="260px" className="cv-slow cv-lift !absolute inset-0 -z-20" />
            )}
            <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/60 via-30% to-transparent to-60%" />
            <span className="text-h3 text-white">{d.title}</span>
            <span className="text-label font-normal text-white/90">{d.text}</span>
          </button>
        </Reveal>
      ))}
    </ul>
  ); // prettier-ignore
}

/** Explore World: the globe, places of the day and everything about countries and cultures. */
export function WorldLanding(p: HomeProps) {
  const today = localDay();
  return (
    <div
      className="lh-page mx-auto w-full max-w-7xl space-y-12 p-4 md:p-6"
      data-testid="world-landing"
    >
      <h1 className="sr-only">Explore World</h1>
      <LivingGlobe {...p} />
      <Today {...p} today={today} />
      <Featured {...p} today={today} />
      <Categories {...p} only={['explore', 'cultures']} />
    </div>
  );
}
/** Interactive Exploration: illustrations to move, quizzes, challenges and journeys. */
export function InteractivePage(p: HomeProps) {
  const today = localDay();
  return (
    <div
      className="lh-page mx-auto w-full max-w-7xl space-y-12 p-4 md:p-6"
      data-testid="interactive-page"
    >
      <header>
        <h1 className="text-h1 text-text">Interactive Exploration</h1>
        <p className="text-body text-text-muted">
          Things to move, questions to answer and journeys that remember your place.
        </p>
      </header>
      <Labs {...p} today={today} />
      {p.canQuiz ? <Challenge {...p} today={today} /> : null}
      {p.canQuiz ? <Progress {...p} today={today} /> : null}
      <Categories {...p} only={['practice']} />
      <Subjects {...p} />
    </div>
  );
}

/** The globe at the top of Explore World. */
function LivingGlobe(p: HomeProps) {
  const { policy, motion } = useKit();
  const { no3d, lost, retry } = use3d();
  return (
      <section
        aria-labelledby="learn-world"
        data-testid="learn-world"
        className="relative isolate flex flex-col overflow-hidden rounded-3xl bg-[#030817] text-white lg:min-h-[26rem] lg:flex-row"
        style={paletteVars('ocean')}
      >
        <Backdrop kind="stars" />
        <div className="relative z-10 flex flex-col justify-center gap-4 p-6 md:p-10 lg:w-[48%]">
          <h2 id="learn-world" className="text-h1 text-white">
            <Words text="The whole world, one turn away" />
          </h2>
          <p className="max-w-md text-body text-slate-200">
            Every country, region and city, with its flag, food, clocks and history. Press the globe
            anywhere.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" onClick={() => p.onGlobe(null)} className="bg-white text-[#0a1a4f] hover:bg-sky-100">
              <Globe aria-hidden /> Open World Explorer
            </Button>
            <Button size="lg" variant="ghost" onClick={p.onSurprise} className="border border-white/30 text-white hover:bg-white/15 hover:text-white">
              <Shuffle aria-hidden /> Surprise me
            </Button>
          </div>
        </div>
        <Near className="relative h-80 shrink-0 lg:absolute lg:inset-y-0 lg:right-0 lg:h-auto lg:w-[56%] lg:[mask-image:linear-gradient(90deg,transparent,#000_24%)]">
          <WorldMap
            countries={p.countries}
            flat={!p.globe || no3d}
            style="satellite"
            layers={HERO_LAYERS}
            selected={null}
            onNo3d={lost}
            small
            spin={motion !== 'off'}
            effects={motion === 'full' && policy.effects.ambient ? 'rich' : motion === 'off' ? 'off' : 'light'}
            onPick={(spot) =>
              spot.code ? p.onGlobe({ kind: 'country', code: spot.code }) : undefined
            }
          />
          {p.globe && no3d ? (
            <No3d onRetry={retry} className="absolute inset-x-4 bottom-4 lg:left-1/4" />
          ) : null}
        </Near>
      </section>
  ); // prettier-ignore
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

// ─── fact of the day ────────────────────────────────────────────────────────

/** Subjects that the console shows, by id. */
const useSubjects = () => {
  const { categories } = useKit();
  return React.useMemo(
    () => new Map(categories.filter((c) => c.on && c.group === 'subjects').map((c) => [c.id, c])),
    [categories],
  );
};
function Spark({ today, onCategory, onSession }: Part) {
  const { data, error } = useLoaded(loadSubjects);
  const shown = useSubjects();
  const { motion } = useKit();
  const [more, setMore] = React.useState(0);
  const list = React.useMemo(() => (data?.facts ?? []).filter((f) => shown.has(f.subject)), [data, shown]); // prettier-ignore
  const f = learnOfDay(list, today, more);
  if (error || (data && !f)) return null;
  if (!f) return <Waiting className="h-80" />;
  const c = shown.get(f.subject)!;
  return (
    <section
      aria-label={LEARN_HOME.spark}
      style={paletteVars(c.palette)}
      className="lh lh-hero rounded-3xl"
      data-testid="learn-fact-day"
    >
      <span aria-hidden className="lh-hero-light" />
      <Backdrop kind="rays" />
      <div
        key={f.id}
        className="lh-story-next flex flex-col gap-6 p-6 md:p-10 lg:flex-row lg:items-center"
      >
        <SubjectArt id={f.subject} live={motion === 'full'} className="mx-auto h-44 shrink-0 md:h-56 lg:h-72" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-label text-white">
            <span className="rounded-full bg-white/20 px-3 py-1">
              {more ? 'One more fact' : 'Fact of the day'}
            </span>
            {c.label}
          </p>
          <h2 className="mt-3 text-display text-white">{f.title}</h2>
          <p className="mt-3 max-w-2xl text-h3 font-normal leading-relaxed text-white">{f.text}</p>
          <p className="mt-3 text-meta font-normal text-white/90">
            Source:{' '}
            {f.src.map(([name, url], i) => (
              <React.Fragment key={url}>
                {i ? '; ' : null}
                <a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                  {name}
                </a>
              </React.Fragment>
            ))}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => onSession(f.subject)} className="bg-white text-[var(--lh-deep)] hover:bg-white/90">
              <Play aria-hidden /> More like this
            </Button>
            <SaveButton onDark item={{ kind: 'fact', id: f.id, name: f.title, shelf: f.subject }} />
            <ShareCardButton onDark card={factCard(f, c)} />
            <Button size="sm" variant="ghost" onClick={() => setMore((n) => n + 1)} className="border border-white/35 text-white hover:bg-white/15 hover:text-white">
              <Shuffle aria-hidden /> Another fact
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onCategory(f.subject)} className="border border-white/35 text-white hover:bg-white/15 hover:text-white">
              Open the subject <ArrowRight aria-hidden />
            </Button>
          </div>
        </div>
      </div>
    </section>
  ); // prettier-ignore
}

// ─── the 18 subjects ────────────────────────────────────────────────────────

const STATES = { all: 'All', new: 'Not started', going: 'In progress', done: 'Finished', liked: 'My interests' } as const; // prettier-ignore
function Subjects({ onCategory }: HomeProps) {
  const { categories } = useKit();
  const { me } = useMine();
  const [show, setShow] = React.useState<keyof typeof STATES>('all');
  const [word, setWord] = React.useState('');
  const all = categories.filter((c) => c.on && c.group === 'subjects');
  const partOf = (id: string) => {
    const path = LEARN_PATHS.find((p) => p.id === id)!;
    return path.lessons.filter((l) => me.paths[id]?.includes(l.id)).length;
  };
  const list = all.filter((c) => {
    const n = partOf(c.id);
    const fits = show === 'all' || (show === 'new' ? !n : show === 'going' ? n > 0 && n < 6 : show === 'done' ? n === 6 : me.prefs.interests.includes(c.id)); // prettier-ignore
    return fits && learnNorm(`${c.label} ${c.text}`).includes(learnNorm(word));
  });
  if (!all.length) return null;
  const whole = list.length === 18;
  return (
    <Section
      title="18 subjects, one curious mind"
      text="Each has facts, something to try, two readings, an infographic, cards and a quiz"
      data-testid="learn-subjects"
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Find a subject"
          placeholder="Find a subject"
          value={word}
          onChange={(e) => setWord(e.target.value)}
          className="h-10 w-full rounded-full border border-input-border bg-input px-4 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-60"
        />
        <Tabs
          label="Show subjects"
          className="min-w-0 max-w-full flex-1"
          value={show}
          onChange={setShow}
          tabs={(Object.keys(STATES) as (keyof typeof STATES)[]).map((id) => ({ id, label: STATES[id] }))}
        />
      </div>
      {list.length ? (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
          {list.map((c, i) => (
            <Reveal as="li" key={c.id} i={i % 4} from="zoom" className={cn('flex', whole && (i === 0 || i === 11) && 'lg:col-span-2')}>
              <SubjectCard c={c} n={partOf(c.id)} wide={whole && (i === 0 || i === 11)} onOpen={() => onCategory(c.id)} />
            </Reveal>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-border-strong p-10 text-center">
          <SubjectArt id="sub-mind" className="lh-fill h-28 rounded-2xl px-4" />
          <p className="text-body text-text">
            {word ? `No subject matches “${word}”.` : show === 'liked' ? 'You have not picked any interests yet. You can do it under “Picked for you” or in My progress.' : show === 'done' ? 'No finished journey yet. The first one takes about fifteen minutes.' : 'Nothing here right now.'}
          </p>
          <Button variant="secondary" onClick={() => { setWord(''); setShow('all'); }}>
            Show all subjects
          </Button>
        </div>
      )}
    </Section>
  ); // prettier-ignore
}
function SubjectCard({
  c,
  n,
  wide,
  onOpen,
}: {
  c: LearnCategory;
  n: number;
  wide: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid={`learn-module-${c.id}`}
      style={paletteVars(c.palette)}
      className="lh lh-hero lh-press lh-tilt flex min-h-56 w-full flex-col rounded-3xl p-4 md:p-5"
    >
      <Backdrop kind={c.backdrop} />
      <SubjectArt id={c.id as LearnSubjectId} className={cn('lh-zoom mx-auto h-24 md:h-32', wide && 'lg:-mb-28 lg:mr-0 lg:h-52')} />
      <span className="mt-auto block pt-3">
        <span className="block text-body font-bold leading-tight text-white md:text-h3">
          {c.label}
        </span>
        <span className="mt-0.5 block text-label font-normal text-white/90 max-sm:hidden">
          {c.text}
        </span>
      </span>
      <span className="mt-3 flex items-center gap-2 text-meta text-white">
        <span aria-hidden className="flex flex-1 gap-1">
          {Array.from({ length: 6 }, (_, i) => (
            <span
              key={i}
              className={cn('h-1.5 flex-1 rounded-full', i < n ? 'bg-[var(--lh-bright)]' : 'bg-white/25')}
            />
          ))}
        </span>
        <span>
          {n === 6 ? 'Finished' : `${n}/6`}
          <span className="sr-only"> steps done</span>
        </span>
      </span>
    </button>
  ); // prettier-ignore
}

// ─── try it yourself ────────────────────────────────────────────────────────

const SubjectLab = React.lazy(() => import('./labs'));
function Labs({ today, onLab }: Part) {
  const shown = useSubjects();
  const ids = LEARN_SUBJECTS.map((s) => s.id).filter((id) => shown.has(id));
  const [picked, pick] = React.useState<LearnSubjectId | null>(null);
  const id = picked ?? learnOfDay(ids, today, 4);
  if (!id) return null;
  return (
    <Section title={LEARN_HOME.labs} text="An illustration you can move. There is one in every subject.">
      <Tint palette={shown.get(id)!.palette} className="lh-card p-4 md:p-6" data-testid="learn-lab-day">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-h2 text-text">{LAB_NAMES[id][0]}</h3>
            <p className="text-label font-normal text-text-muted">{LAB_NAMES[id][1]}</p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => onLab(id)}>
            {shown.get(id)!.label} <ArrowRight aria-hidden />
          </Button>
        </div>
        <Near className="min-h-80">
          <React.Suspense fallback={<div className="lh-wait h-80" />}>
            <SubjectLab id={id} />
          </React.Suspense>
        </Near>
      </Tint>
      <div className="mt-3">
        <Shelf label="More to try">
          {ids.map((x) => (
            <li key={x}>
              <button
                type="button"
                aria-pressed={x === id}
                onClick={() => pick(x)}
                style={paletteVars(shown.get(x)!.palette)}
                className={cn(
                  'lh flex h-12 items-center gap-2 whitespace-nowrap rounded-full border pl-1.5 pr-4 text-label transition-colors',
                  x === id ? 'lh-fill border-transparent' : 'border-border bg-surface text-text hover:border-border-strong',
                )}
              >
                <span className="lh-fill flex size-9 items-center justify-center rounded-full">
                  <ModuleTile id={x} bare className="size-4" />
                </span>
                {LAB_NAMES[x][0]}
              </button>
            </li>
          ))}
        </Shelf>
      </div>
    </Section>
  ); // prettier-ignore
}

// ─── picked for you ─────────────────────────────────────────────────────────

type Hint = LearnSubjectIndex['reads'][number] & { why: string };
/** Unread readings, each with the plain reason it is here. Worked out on this device. */
export function hintsFor(
  reads: LearnSubjectIndex['reads'],
  me: Pick<LearnMe, 'paths' | 'prefs' | 'recent'>,
  nameOf: (id: string) => string | undefined,
  today: string,
): Hint[] {
  const nth = new Map<string, number>();
  const fresh = reads.filter((r) => {
    const n = (nth.get(r.subject) ?? 0) + 1;
    nth.set(r.subject, n);
    return nameOf(r.subject) && !me.paths[r.subject]?.includes(`read-${n}`);
  });
  const out: Hint[] = [];
  const add = (r: Hint | undefined) => {
    if (r && out.length < 4 && !out.some((x) => x.id === r.id)) out.push(r);
  };
  const last = me.recent.find((r) => r.shelf?.startsWith('sub-'));
  if (last) {
    const r = fresh.find((x) => x.subject === last.shelf && x.id !== last.id);
    add(r && { ...r, why: `Because you opened “${last.name}”` });
  }
  for (const id of me.prefs.interests) {
    const r = fresh.find((x) => x.subject === id && !out.some((o) => o.id === x.id));
    add(r && { ...r, why: `You like ${nameOf(id)}` });
  }
  for (let salt = 0; out.length < 4 && salt < 24; salt++) {
    const r = learnOfDay(fresh, today, salt);
    if (r && !out.some((x) => x.subject === r.subject)) add({ ...r, why: 'Something new to you' });
  }
  return out;
}
function ForYou({ today, onRead }: Part) {
  const { data, error } = useLoaded(loadSubjects);
  const { me, prefs, ready } = useMine();
  const shown = useSubjects();
  const list = data && ready ? hintsFor(data.reads, me, (id) => shown.get(id)?.label, today) : null;
  const liked = new Set(me.prefs.interests);
  if (error) return null;
  return (
    <Section title={LEARN_HOME.foryou} text="From what you like and what you opened. The reason stands on each card." data-testid="learn-foryou">
      {list?.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-strong p-5 text-body text-text">
          You have read everything there is. That is rare. New readings come with the next version.
        </p>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {list ? (
            list.map((r, i) => (
              <Reveal as="li" key={r.id} i={i % 2} from={i % 2 ? 'right' : 'left'} className="flex flex-col gap-1.5">
                <p className="flex items-center gap-1.5 text-meta text-text-muted">
                  <Sparkles aria-hidden className="size-3.5" /> {r.why}
                </p>
                <ReadCard read={r} onOpen={() => onRead(r.id)} />
              </Reveal>
            ))
          ) : (
            <Waiting n={4} className="h-40" />
          )}
        </ul>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="What do you like?">
        <span className="mr-1 text-label text-text">What do you like?</span>
        {[...shown.values()].map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={liked.has(c.id)}
            onClick={() =>
              prefs({
                interests: liked.has(c.id)
                  ? me.prefs.interests.filter((x) => x !== c.id)
                  : [...me.prefs.interests, c.id],
              })
            }
            style={paletteVars(c.palette)}
            className={cn(
              'lh min-h-9 rounded-full border px-3.5 text-label transition-colors',
              liked.has(c.id) ? 'lh-fill border-transparent' : 'border-border bg-surface text-text hover:border-border-strong',
            )}
          >
            {c.label}
          </button>
        ))}
      </div>
    </Section>
  ); // prettier-ignore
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
          ? inConnect('Chosen by the SampConnect team')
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
  const { categories } = useKit();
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
          My progress <ArrowRight aria-hidden />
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
                {path
                  ? (categories.find((c) => c.id === path.id)?.label ?? path.label)
                  : 'Start a learning journey'}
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

function Categories({ onCategory, canPlay, canQuiz, only }: HomeProps & { only?: LearnGroup[] }) {
  const { categories } = useKit();
  const { me } = useMine();
  const liked = new Set(me.prefs.interests);
  return (
    <div className="space-y-7">
      {(Object.keys(LEARN_GROUPS) as LearnGroup[])
        .filter((g) => g !== 'subjects' && g !== 'reading' && (!only || only.includes(g)))
        .map((g) => {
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
  const shown = useSubjects();
  const daily = !!me.dailyDone && me.dailyDone >= today;
  const week = learnWeekOf(today);
  const weekly = !!me.weeklyDone && me.weeklyDone >= week;
  const left = 7 - Math.round((Date.parse(today) - Date.parse(week)) / 86_400_000);
  const quick = learnOfDay([...shown.values()], today, 5);
  const cards = [
    {
      id: 'daily', palette: 'sunset', icon: Sparkles, title: 'Daily challenge',
      text: daily ? 'You have done it. A new one starts tomorrow.' : 'Ten questions, the same for everybody, once a day.',
      note: daily ? '' : 'Counts on the leaderboard', done: daily,
      play: () => onRound({ quiz: 'mixed', level: 'intermediate', daily: true }),
    },
    {
      id: 'weekly', palette: 'plum', icon: CalendarRange, title: 'Weekly challenge',
      text: weekly ? 'You have done it. A new one starts on Monday.' : 'One question from each of the 18 subjects. Stop and go on when you like.',
      note: weekly ? '' : left === 1 ? 'Last day' : `${left} days left`, done: weekly,
      play: () => onRound({ quiz: 'weekly', level: 'intermediate' }),
    },
  ] as const; // prettier-ignore
  return (
    <Section
      title={LEARN_HOME.challenge}
      action={
        <Button size="sm" variant="secondary" onClick={() => onCategory('daily')}>
          All quizzes <ArrowRight aria-hidden />
        </Button>
      }
    >
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {cards.map((c, i) => (
          <Reveal key={c.id} i={i} className="flex">
            <div
              className="lh lh-hero flex min-h-64 w-full flex-col rounded-3xl p-6"
              style={paletteVars(c.palette)}
            >
              <span aria-hidden className="lh-hero-light" />
              <Backdrop kind={i ? 'arcs' : 'rays'} />
              <div className="flex items-start justify-between gap-3">
                <c.icon aria-hidden className="size-12" strokeWidth={1.4} />
                {c.note ? (
                  <span className="rounded-full bg-white/20 px-3 py-1 text-meta text-white">
                    {c.note}
                  </span>
                ) : null}
              </div>
              <h3 className="mt-4 text-h2 text-white">{c.title}</h3>
              <p className="mt-1 text-body text-white/95">{c.text}</p>
              <Button
                size="lg"
                disabled={c.done}
                onClick={c.play}
                data-testid={`learn-home-${c.id}`}
                className="mt-auto w-full bg-white text-[var(--lh-deep)] hover:bg-white/90"
              >
                {c.done ? 'Done' : 'Start'}
              </Button>
            </div>
          </Reveal>
        ))}
        {quick ? (
          <Reveal i={2} className="flex md:max-lg:col-span-2">
            <Tint palette={quick.palette} className="flex w-full">
              <Press
                tilt
                onClick={() => onRound({ quiz: quick.id as LearnSubjectId, level: 'intermediate', path: quick.id, lesson: 'quiz' })}
                className="min-h-64"
              >
                <span className="lh-hero flex flex-1 items-center justify-center p-4">
                  <SubjectArt id={quick.id as LearnSubjectId} className="h-28" />
                </span>
                <span className="block p-5">
                  <span className="lh-text block text-label">Today’s quick quiz</span>
                  <span className="block text-h3 text-text">{quick.label}</span>
                  <span className="block text-label font-normal text-text-muted">
                    Ten questions, about two minutes
                  </span>
                </span>
              </Press>
            </Tint>
          </Reveal>
        ) : null}
      </div>
    </Section>
  ); // prettier-ignore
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
