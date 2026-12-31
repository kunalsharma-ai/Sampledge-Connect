'use client';
import * as React from 'react';
import { inConnect } from '@/lib/connect-mode';
import { ArrowLeft } from 'lucide-react';
import {
  LEARN_LIBRARY,
  isLearnSubject,
  type LearnArticle,
  type LearnCity,
  type LearnContinent,
  type LearnCountry,
  type LearnHubId,
  type LearnHit,
  type LearnItem,
  type LearnShelf,
  type LearnSubjectId,
  type LearnTrend,
} from '@sampledge/contracts';
import { Button, StateView } from '@sampledge/ui';
import { useFeatureShown } from '@/lib/features';
import {
  loadCities,
  loadCountries,
  loadShelf,
  useLearnIndex,
  useLoaded,
  type SearchRow,
} from '@/lib/learning';
import { ArticleList, ArticlePage, OwnCategoryPage } from './articles';
import { ArticleView } from './article';
import { BookPage, BooksPage, CollectionPage, type BookFind } from './books';
import { CityPage, cityId } from './city-page';
import { CountryPage, HERO_BUTTON, type CountryTab } from './country-page';
import { useLearnDesk } from './desk';
import { Explorer, surprise, type Focus } from './explorer';
import type { FindId } from './finds';
import { FactsPage } from './facts';
import { Gallery } from './gallery';
import { Home, InteractivePage, WorldLanding } from './home';
import { HubBar, type HubEntry } from './hub-bar';
import { KitRoot, Section, useKit } from './kit';
import { KnowledgeHome } from './knowledge';
import { LearnSearch } from './learn-ui';
import { LibraryWindow, useLibrary } from './library';
import { LearnMine, useMine, type LearnCall } from './me';
import { MyLearningPage } from './my-learning';
import { MyNotesPage } from './my-notes';
import { MyReadingPage } from './my-reading';
import { NewsPage, type NewsFind } from './news';
import { PathPage, PathsPage } from './paths';
import { QuizPage, Round, type RoundAsk } from './quiz';
import { Reader, type Place } from './reader';
import { ReadingRoot, type ReadingWays } from './reading';
import { SciencePage } from './science';
import { ShelfPage } from './shelves';
import { SpacePage } from './space';
import { ReadPage, SessionPage, SubjectPage, subjectOf } from './subjects';
import { TopicList, WorldClockPage } from './topics';
import type { MapStyle } from './world-map';

/** Its own download: only people who learn a language pay for it. */
const LanguageUniverse = React.lazy(() =>
  import('./languages/universe').then((m) => ({ default: m.LanguageUniverse })),
);
/** Its own download: only people who open space pay for it. */
const SolarPage = React.lazy(() => import('./solar/solar-page'));
const OceanPage = React.lazy(() => import('./ocean/ocean-page'));
const MountainPage = React.lazy(() => import('./mountain/mountain-page'));
const GalaxyPage = React.lazy(() => import('./galaxy/galaxy-page'));
const ClimatePage = React.lazy(() => import('./climate/climate-page'));

type ShelfId = Exclude<LearnShelf, 'space' | 'science'>;
type View =
  | { at: 'home' | 'time' | 'languages' | 'money' | 'space' | 'daily' | 'paths' | 'mine' }
  | { at: 'globe'; focus: Focus; style?: MapStyle; earth?: true; find?: FindId }
  | { at: 'countries' | 'flags'; continent: LearnContinent | null }
  | { at: 'country'; code: string; tab?: CountryTab }
  | { at: 'city'; city: LearnCity }
  | { at: 'shelf'; shelf: ShelfId; cc?: string }
  | {
      at: 'science' | 'facts' | 'solar' | 'ocean' | 'mountains' | 'galaxy' | 'climate';
      start?: string;
    }
  | { at: 'round'; ask: RoundAsk }
  | { at: 'subject'; id: LearnSubjectId; start?: string }
  | { at: 'session'; id: LearnSubjectId }
  | { at: 'world' | 'interactive' }
  | { at: 'news'; find?: NewsFind }
  | { at: 'story'; id: string }
  | { at: 'books'; find?: BookFind }
  | { at: 'reading'; tab?: string }
  | { at: 'reader'; id: string; start?: Place }
  | { at: 'collection' | 'path' | 'own' | 'article' | 'read' | 'book'; id: string };

const VIEWS: View['at'][] = [
  'home', 'globe', 'countries', 'flags', 'time', 'languages', 'money', 'country', 'city', 'shelf',
  'space', 'science', 'facts', 'daily', 'paths', 'path', 'mine', 'own', 'article',
  'solar', 'ocean', 'mountains', 'galaxy', 'climate', 'subject', 'session', 'read', 'world', 'interactive',
]; // prettier-ignore
/** Pages of the Knowledge Hub; `own` and `article` belong to both. */
const READING: View['at'][] = ['home', 'news', 'story', 'books', 'book', 'collection', 'reader', 'reading', 'own', 'article']; // prettier-ignore
/** My Notes is a section of its own, with the Knowledge Hub's books behind it. */
export type LibraryId = LearnHubId | 'notes' | 'languages';
const views = (hub: LibraryId) => (hub === 'discovery' ? VIEWS : READING);
const KEEP = { knowledge: 'sc.learn.reading', notes: 'sc.learn.notes', discovery: 'sc.learn.view' };
const keep = (hub: Exclude<LibraryId, 'languages'>) => KEEP[hub];
const kept = (hub: Exclude<LibraryId, 'languages'>): View => {
  try {
    const v = JSON.parse(sessionStorage.getItem(keep(hub)) ?? 'null') as View | null;
    if (v && views(hub).includes(v.at)) return v;
  } catch {
    // Private windows may refuse storage; start on the first page.
  }
  return { at: 'home' };
};
const isShelf = (id: string): id is ShelfId =>
  id in LEARN_LIBRARY && id !== 'space' && id !== 'science';

interface ScreenProps {
  hub: LibraryId;
  /** Asks the server as the signed-in person; null without an account. */
  call: LearnCall | null;
  onOpenBrain?: () => void;
  /** Opens My Notes, where this person has it. */
  onNotes?: () => void;
  /** The phone app's Back button, pressed on the first page. */
  onLeave?: () => void;
  globe?: boolean;
  quiz?: boolean;
}
/** One hub of My Library (docs/learning-hub.md → Two hubs): to read, or to explore. */
export function LearningScreen(p: ScreenProps) {
  const desk = useLearnDesk(p.call);
  return (
    <KitRoot policy={desk.policy}>
      <LearnMine call={p.call}>
        {p.hub === 'languages' ? (
          <React.Suspense
            fallback={<StateView state="loading" title="Opening Language Universe…" />}
          >
            <LanguageUniverse onLeave={p.onLeave} />
          </React.Suspense>
        ) : (
          <Hub {...p} {...desk} hub={p.hub} />
        )}
      </LearnMine>
    </KitRoot>
  );
}

interface DeskProps {
  articles: LearnArticle[];
  trending: LearnTrend[];
  seen: (topic: string) => void;
}
function Hub(p: ScreenProps & DeskProps & { hub: Exclude<LibraryId, 'languages'> }) {
  const [trail, setTrail] = React.useState<View[]>(() => [kept(p.hub)]);
  const view = trail.at(-1)!;
  const { data: countries, error, retry } = useLoaded(loadCountries);
  const byCode = React.useMemo(
    () => new Map((countries ?? []).map((c) => [c.code, c])),
    [countries],
  );
  React.useEffect(() => {
    // A round is over when the page closes; the person comes back to where it was started.
    if (view.at === 'round') return;
    // Which news somebody looked for or read is kept nowhere, not even here.
    const v: View = view.at === 'story' || view.at === 'news' ? { at: 'news' } : view;
    try {
      sessionStorage.setItem(keep(p.hub), JSON.stringify(v));
    } catch {
      // Not kept; a refresh starts on the first page.
    }
  }, [view, p.hub]);
  const go = (v: View) => setTrail((t) => [...t.slice(-30), v]);
  const root = (v: View) => setTrail([v]);
  const back = () => setTrail((t) => (t.length > 1 ? t.slice(0, -1) : [{ at: 'home' }]));
  const { onLeave } = p;
  React.useEffect(() => {
    if (!onLeave) return;
    const on = () => (trail.length > 1 || view.at !== 'home' ? back() : onLeave());
    window.addEventListener('learn:back', on);
    return () => window.removeEventListener('learn:back', on);
  });

  if (p.hub !== 'discovery')
    return <Knowledge {...p} view={view} go={go} root={root} back={back} byCode={byCode} />;
  if (!countries)
    return error ? (
      <StateView
        state="error"
        title="The Discovery Hub could not be loaded"
        description="Check your connection and try again."
        action={<Button onClick={retry}>Try again</Button>}
      />
    ) : (
      <StateView state="loading" title="Opening the Discovery Hub…" />
    );
  return (
    <LibraryWindow
      byCode={byCode}
      onCountry={(code) => go({ at: 'country', code })}
      onMap={(at, name) => go({ at: 'globe', focus: { kind: 'spot', at, name } })}
      onSeen={p.seen}
    >
      <Pages
        {...p}
        countries={countries}
        byCode={byCode}
        view={view}
        go={go}
        root={root}
        back={back}
        onTab={(tab) =>
          setTrail((t) => [...t.slice(0, -1), { ...(t.at(-1) as View & { at: 'country' }), tab }])
        }
      />
    </LibraryWindow>
  );
}

/** Starts every new page at its top. */
function useTop(where: string) {
  const page = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (page.current) page.current.scrollTop = 0;
  }, [where]);
  return page;
}

function Knowledge({
  hub,
  onNotes,
  view,
  go,
  root,
  back,
  articles,
  byCode,
}: DeskProps &
  Pick<ScreenProps, 'hub' | 'onNotes'> & {
    view: View;
    go: (v: View) => void;
    root: (v: View) => void;
    back: () => void;
    byCode: Map<string, LearnCountry>;
  }) {
  const { categories } = useKit();
  const find = JSON.stringify(view);
  const page = useTop(find);
  const on = (id: string) => categories.some((c) => c.id === id && c.on);
  const own = categories.filter((c) => c.on && !c.module && c.hub === 'knowledge');
  const toNotes = React.useRef(onNotes);
  toNotes.current = onNotes;
  const hasNotes = !!onNotes;
  const ways = React.useMemo<ReadingWays>(
    () => ({
      story: (id) => go({ at: 'story', id }),
      book: (id) => go({ at: 'book', id }),
      read: (id, part, at = 0, letter) =>
        go({ at: 'reader', id, ...(part === undefined ? {} : { start: { part, at, letter } }) }),
      news: (f) => go({ at: 'news', find: f }),
      books: (f) => go({ at: 'books', find: f }),
      collection: (id) => go({ at: 'collection', id }),
      mine: (tab) => go({ at: 'reading', tab }),
      notes:
        hub === 'notes'
          ? () => root({ at: 'home' })
          : hasNotes
            ? () => {
                // On its first page, not in the book that was open there last.
                try {
                  sessionStorage.removeItem(KEEP.notes);
                } catch {
                  // Then it opens where it was.
                }
                toNotes.current?.();
              }
            : undefined,
    }),
    // `go` only changes the trail.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hub, hasNotes],
  );
  const entries: HubEntry[] = [
    { id: 'home', label: 'Home', go: () => root({ at: 'home' }) },
    ...(on('news') ? [{ id: 'news', label: 'Daily News', go: () => root({ at: 'news' }) }] : []),
    ...(on('books') ? [{ id: 'books', label: 'E-Books', go: () => root({ at: 'books' }) }] : []),
    ...own.map((c) => ({ id: c.id, label: c.label, go: () => root({ at: 'own', id: c.id }) })),
    { id: 'reading', label: 'My Reading', go: () => root({ at: 'reading' }) },
  ];
  const article = view.at === 'article' ? articles.find((a) => a.id === view.id) : undefined;
  const at =
    view.at === 'story' ? 'news'
    : view.at === 'book' || view.at === 'collection' ? 'books'
    : view.at === 'own' ? view.id
    : view.at === 'article' ? (article?.category ?? '')
    : view.at; // prettier-ignore
  const closed = (view.at === 'news' || view.at === 'story' ? !on('news') : ['books', 'book', 'collection', 'reader'].includes(view.at) && !on('books')); // prettier-ignore
  const body = () => {
    if (hub === 'notes' && (closed || view.at === 'home'))
      return <MyNotesPage booksOpen={on('books')} />;
    if (closed) return <KnowledgeHome />;
    switch (view.at) {
      case 'news':
        return <NewsPage find={view.find ?? {}} />;
      case 'story':
        return <ArticleView key={find} id={view.id} onBack={back} />;
      case 'books':
        return <BooksPage key={find} find={view.find ?? {}} />;
      case 'book':
        return <BookPage key={view.id} id={view.id} onBack={back} />;
      case 'collection':
        return <CollectionPage key={view.id} id={view.id} />;
      case 'reading':
        return <MyReadingPage key={find} tab={view.tab} />;
      case 'own':
        return (
          <OwnCategoryPage
            id={view.id}
            articles={articles}
            onBack={back}
            onArticle={(id) => go({ at: 'article', id })}
          />
        );
      case 'article':
        if (article)
          return (
            <ArticlePage
              article={article}
              byCode={byCode}
              onBack={back}
              onCountry={() => undefined}
            />
          );
    }
    return <KnowledgeHome />;
  };
  return (
    <ReadingRoot ways={ways}>
      {view.at === 'reader' && !closed ? (
        <Reader key={find} id={view.id} start={view.start} onBack={back} />
      ) : (
        <>
          {hub === 'notes' ? null : <HubBar hub="knowledge" entries={entries} at={at} />}
          <div
            ref={page}
            className="relative min-h-0 flex-1 overflow-y-auto overflow-x-clip"
            data-testid="learning-hub"
          >
            {body()}
          </div>
        </>
      )}
    </ReadingRoot>
  );
}

function Pages({
  view,
  go,
  root,
  back,
  onTab,
  countries,
  byCode,
  articles,
  trending,
  seen,
  globe: allowed = true,
  quiz: mayQuiz = true,
  onOpenBrain,
}: ScreenProps &
  DeskProps & {
    view: View;
    go: (v: View) => void;
    root: (v: View) => void;
    back: () => void;
    onTab: (t: CountryTab) => void;
    countries: LearnCountry[];
    byCode: Map<string, LearnCountry>;
  }) {
  const [withCities, setCities] = React.useState(false);
  const index = useLearnIndex(countries, withCities);
  const needCities = React.useCallback(() => setCities(true), []);
  const { visit, lesson } = useMine();
  const { categories } = useKit();
  const library = useLibrary();
  const [oops, setOops] = React.useState('');
  const globe = useFeatureShown('learning.globe') && allowed;
  const quiz = useFeatureShown('learning.quiz') && mayQuiz;

  const where = `${view.at} ${'code' in view ? view.code : 'id' in view ? view.id : 'shelf' in view ? view.shelf : 'city' in view ? cityId(view.city) : ''}`;
  const page = useTop(where);
  React.useEffect(() => setOops(''), [where]);

  // What was opened: for the person's own list, and as a plain count without a name.
  const notes = React.useRef({ visit, seen });
  notes.current = { visit, seen };
  const opened = React.useCallback((what: { country?: LearnCountry; city?: LearnCity }) => {
    const { country, city } = what;
    if (country) {
      notes.current.visit({ kind: 'country', id: country.code, name: country.name, shelf: 'countries', cc: country.code }); // prettier-ignore
      notes.current.seen(`country:${country.code}`);
    } else if (city)
      notes.current.visit({ kind: 'city', id: cityId(city), name: city.name, cc: city.country });
  }, []);
  React.useEffect(() => {
    if (view.at === 'country') opened({ country: byCode.get(view.code) });
    else if (view.at === 'city') opened({ city: view.city });
    else if (view.at === 'shelf') notes.current.seen(view.shelf);
    else if (view.at === 'own' || view.at === 'subject') notes.current.seen(view.id);
    else if (
      ![
        'home',
        'mine',
        'round',
        'path',
        'article',
        'read',
        'session',
        'world',
        'interactive',
      ].includes(view.at)
    )
      // prettier-ignore
      notes.current.seen(view.at);
    // Only when another page opens, not when its tab changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [where]);

  const toCountry = (code: string) => go({ at: 'country', code });
  const toCity = (city: LearnCity) => go({ at: 'city', city });
  const lucky = () => void surprise(countries).then((focus) => go({ at: 'globe', focus }));
  const toSolar = (start?: string) => {
    // Opened anew it starts with the whole system, not where the last visit ended.
    try {
      if (!start) sessionStorage.removeItem('sc.learn.solar');
    } catch {
      // Nothing was kept then.
    }
    go({ at: 'solar', start });
  };
  const category = (id: string) => {
    if (isLearnSubject(id)) go({ at: 'subject', id });
    else if (id === 'globe') go({ at: 'globe', focus: null });
    else if (id === 'earth') go({ at: 'globe', focus: null, earth: true });
    else if (id === 'atlas') go({ at: 'globe', focus: null, style: 'physical' });
    else if (id === 'countries' || id === 'flags') go({ at: id, continent: null });
    else if (id === 'time' || id === 'languages' || id === 'money' || id === 'space')
      go({ at: id });
    else if (id === 'solar') toSolar();
    else if (id === 'ocean' || id === 'mountains' || id === 'galaxy' || id === 'climate')
      go({ at: id });
    else if (id === 'science' || id === 'facts') go({ at: id });
    else if (id === 'daily' || id === 'paths') go({ at: id });
    else if (id === 'challenges') onOpenBrain?.();
    else if (isShelf(id)) go({ at: 'shelf', shelf: id });
    else if (categories.some((c) => c.id === id && !c.module)) go({ at: 'own', id });
  };
  const gone = (name: string) => setOops(`${name} could not be opened. Try again in a moment.`);
  const thing = (q: string, name: string, shelf: LearnShelf) =>
    loadShelf(shelf)().then(
      (list) => {
        const t = list.find((x) => x.q === q);
        if (t) library.open(t, shelf);
        else gone(name);
      },
      () => gone(name),
    );
  const item = (i: LearnItem) => {
    if (i.kind === 'country') toCountry(i.id);
    else if (i.kind === 'topic') go({ at: 'science', start: i.id });
    else if (i.kind === 'subject') category(i.id);
    else if (i.kind === 'read') go({ at: 'read', id: i.id });
    else if (i.kind === 'fact' && isLearnSubject(subjectOf(i.id)))
      go({ at: 'subject', id: subjectOf(i.id), start: i.id });
    else if (i.kind === 'fact') go({ at: 'facts', start: i.id });
    else if (i.kind === 'space') toSolar(i.id);
    else if (i.kind === 'ocean') go({ at: 'ocean', start: i.id });
    else if (i.kind === 'mountain') go({ at: 'mountains', start: i.id });
    else if (i.kind === 'galaxy') go({ at: 'galaxy', start: i.id });
    else if (i.kind === 'climate') go({ at: 'climate', start: i.id });
    else if (i.kind === 'article')
      if (articles.some((a) => a.id === i.id)) go({ at: 'article', id: i.id });
      else setOops(`“${i.name}” is no longer published.`);
    else if (i.kind === 'city')
      loadCities().then(
        (all) => {
          const c = all.find((x) => cityId(x) === i.id);
          if (c) toCity(c);
          else gone(i.name);
        },
        () => gone(i.name),
      );
    else if (i.shelf && i.shelf in LEARN_LIBRARY) void thing(i.id, i.name, i.shelf as LearnShelf);
  };
  const row = ([q, name, shelf]: SearchRow) =>
    shelf === 'topic'
      ? go({ at: 'science', start: q })
      : shelf === 'solar'
        ? toSolar(q || undefined)
        : shelf === 'ocean' || shelf === 'mountains' || shelf === 'galaxy' || shelf === 'climate'
          ? go({ at: shelf, start: q || undefined })
          : shelf === 'subject'
            ? category(q)
            : shelf === 'read'
              ? go({ at: 'read', id: q })
              : shelf === 'subfact'
                ? go({ at: 'subject', id: subjectOf(q), start: q })
                : void thing(q, name, shelf);
  const hit = (h: LearnHit) =>
    h.kind === 'country'
      ? toCountry(h.country.code)
      : h.kind === 'region'
        ? go({ at: 'globe', focus: { kind: 'country', code: h.country.code, region: h.id } })
        : h.kind === 'city'
          ? toCity(h.city)
          : go({ at: 'countries', continent: h.id });
  const round = (ask: RoundAsk) => go({ at: 'round', ask });
  const subjectQuiz = (id: LearnSubjectId) =>
    round({ quiz: id, level: 'intermediate', path: id, lesson: 'quiz' });
  /** A subject's journey is walked on the subject's own page. */
  const path = (id: string) => (isLearnSubject(id) ? category(id) : go({ at: 'path', id }));

  if (view.at === 'globe')
    return (
      <Explorer
        key={`${view.earth}${view.find}${JSON.stringify(view.focus)}`}
        countries={countries}
        index={index}
        byCode={byCode}
        start={view.focus}
        startStyle={view.style}
        earth={view.earth}
        find={view.find}
        flatOnly={!globe}
        onCities={needCities}
        onBack={back}
        onOpenCountry={toCountry}
        onOpenContinent={(continent) => go({ at: 'countries', continent })}
        onOpenCity={toCity}
        onThing={row}
        onVisit={(f) => {
          if (f.kind === 'country') opened({ country: byCode.get(f.code) });
          else if (f.kind === 'city') opened({ city: f.city });
        }}
      />
    );

  if (view.at === 'solar')
    return (
      <React.Suspense fallback={<StateView state="loading" title="Opening Solar Explorer…" />}>
        <SolarPage
          key={view.start}
          start={view.start}
          deep={globe}
          quiz={quiz}
          onBack={back}
          onRound={round}
        />
      </React.Suspense>
    );

  if (view.at === 'ocean')
    return (
      <React.Suspense fallback={<StateView state="loading" title="Opening Ocean Explorer…" />}>
        <OceanPage key={view.start} start={view.start} deep={globe} onBack={back} />
      </React.Suspense>
    );

  if (view.at === 'mountains')
    return (
      <React.Suspense fallback={<StateView state="loading" title="Opening Mountain Explorer…" />}>
        <MountainPage key={view.start} start={view.start} deep={globe} onBack={back} />
      </React.Suspense>
    );

  if (view.at === 'galaxy')
    return (
      <React.Suspense fallback={<StateView state="loading" title="Opening Galaxy Explorer…" />}>
        <GalaxyPage key={view.start} start={view.start} deep={globe} onBack={back} />
      </React.Suspense>
    );

  if (view.at === 'climate')
    return (
      <React.Suspense fallback={<StateView state="loading" title="Opening Climate Explorer…" />}>
        <ClimatePage key={view.start} start={view.start} deep={globe} onBack={back} />
      </React.Suspense>
    );

  const backButton = (
    <Button size="sm" variant="ghost" onClick={back} className={HERO_BUTTON}>
      <ArrowLeft aria-hidden /> Back
    </Button>
  );
  const home: React.ComponentProps<typeof Home> = {
    countries,
    byCode,
    globe,
    canPlay: !!onOpenBrain,
    canQuiz: quiz,
    search: (
      <LearnSearch
        index={index}
        onOpen={hit}
        onThing={row}
        onFocus={needCities}
        onDark
        className="w-full max-w-lg"
      />
    ),
    articles,
    trending,
    onCountry: toCountry,
    onCity: toCity,
    onGlobe: (focus) => go({ at: 'globe', focus }),
    onEarth: () => category('earth'),
    onSolar: toSolar,
    onOcean: (start) => go({ at: 'ocean', start }),
    onMountains: (start) => go({ at: 'mountains', start }),
    onGalaxy: (start) => go({ at: 'galaxy', start }),
    onClimate: (start) => go({ at: 'climate', start }),
    onFind: (find, earth) => go({ at: 'globe', focus: null, find, ...(earth ? { earth } : {}) }),
    onSurprise: lucky,
    onCategory: category,
    onArticle: (id) => go({ at: 'article', id }),
    onItem: item,
    onRound: round,
    onPath: path,
    onRead: (id) => go({ at: 'read', id }),
    onLab: (id) => go({ at: 'subject', id, start: 'lab' }),
    onSession: (id) => go({ at: 'session', id }),
    onMine: () => go({ at: 'mine' }),
    onWorld: () => go({ at: 'world' }),
    onInteractive: () => go({ at: 'interactive' }),
  };
  const first = () => <Home {...home} />;
  const on = (id: string) => categories.some((c) => c.id === id && c.on);
  const entries: HubEntry[] = [
    { id: 'home', label: 'Home', go: () => root({ at: 'home' }) },
    ...(['globe', 'countries', 'atlas', 'heritage'].some(on) ? [{ id: 'world', label: 'Explore World', go: () => root({ at: 'world' }) }] : []),
    ...(on('earth') ? [{ id: 'earth', label: 'Earth', go: () => category('earth') }] : []),
    ...(on('solar') ? [{ id: 'solar', label: 'Solar System', go: () => category('solar') }] : []),
    ...(on('facts') ? [{ id: 'facts', label: 'Amazing Facts', go: () => root({ at: 'facts' }) }] : []),
    { id: 'interactive', label: 'Interactive', go: () => root({ at: 'interactive' }) },
    { id: 'mine', label: 'My Progress', go: () => root({ at: 'mine' }) },
  ]; // prettier-ignore
  const at = ['home', 'facts', 'mine', 'world', 'interactive'].includes(view.at)
    ? view.at
    : ['daily', 'paths', 'path', 'round', 'subject', 'session', 'read'].includes(view.at)
      ? 'interactive'
      : ['space', 'science', 'own', 'article'].includes(view.at)
        ? ''
        : 'world';
  const render = () => {
    if (!quiz && ['daily', 'paths', 'path', 'round'].includes(view.at)) return first();
    switch (view.at) {
      case 'country': {
        const country = byCode.get(view.code);
        if (!country) break;
        return (
          <CountryPage
            key={country.code}
            country={country}
            countries={countries}
            byCode={byCode}
            back={backButton}
            tab={view.tab}
            onTab={onTab}
            onCountry={toCountry}
            onMap={(region) =>
              go({ at: 'globe', focus: { kind: 'country', code: country.code, region } })
            }
            onSurprise={lucky}
            onContinent={(continent) => go({ at: 'countries', continent })}
          />
        );
      }
      case 'city': {
        const country = byCode.get(view.city.country);
        if (!country) break;
        return (
          <CityPage
            key={cityId(view.city)}
            city={view.city}
            country={country}
            countries={countries}
            back={backButton}
            onCity={toCity}
            onCountry={() => toCountry(country.code)}
            onFood={() => go({ at: 'country', code: country.code, tab: 'food' })}
            onMap={() => go({ at: 'globe', focus: { kind: 'city', city: view.city } })}
          />
        );
      }
      case 'time':
        return (
          <WorldClockPage
            countries={countries}
            index={index}
            onSearch={needCities}
            onBack={back}
            onCountry={toCountry}
          />
        );
      case 'languages':
      case 'money':
        return (
          <TopicList
            key={view.at}
            kind={view.at}
            countries={countries}
            onBack={back}
            onCountry={toCountry}
          />
        );
      case 'countries':
      case 'flags':
        return (
          <Gallery
            key={`${view.at}${view.continent}`}
            flags={view.at === 'flags'}
            start={view.continent}
            countries={countries}
            byCode={byCode}
            onBack={back}
            onOpen={toCountry}
          />
        );
      case 'shelf':
        return <ShelfPage key={view.shelf} shelf={view.shelf} start={view.cc} onBack={back} />;
      case 'space':
        return <SpacePage onBack={back} onSolar={() => category('solar')} />;
      case 'science':
        return <SciencePage key={view.start} start={view.start} onBack={back} />;
      case 'facts':
        return (
          <FactsPage key={view.start} start={view.start} onBack={back} onCountry={toCountry} />
        );
      case 'daily':
        return <QuizPage onBack={back} onRound={round} />;
      case 'world':
        return <WorldLanding {...home} />;
      case 'interactive':
        return <InteractivePage {...home} />;
      case 'round':
        return <Round key={JSON.stringify(view.ask)} ask={view.ask} onLeave={back} />;
      case 'paths':
        return <PathsPage onBack={back} onPath={path} />;
      case 'subject':
        return (
          <SubjectPage
            key={view.id}
            id={view.id}
            start={view.start}
            canQuiz={quiz}
            onBack={back}
            onSession={() => go({ at: 'session', id: view.id })}
            onRead={(id) => go({ at: 'read', id })}
            onQuiz={() => subjectQuiz(view.id)}
            onSubject={category}
            onCategory={category}
          />
        );
      case 'session':
        return (
          <SessionPage
            key={view.id}
            id={view.id}
            canQuiz={quiz}
            onBack={back}
            onQuiz={() => subjectQuiz(view.id)}
          />
        );
      case 'read':
        return (
          <ReadPage
            key={view.id}
            id={view.id}
            onBack={back}
            onRead={(id) => go({ at: 'read', id })}
            onSubject={() => category(subjectOf(view.id))}
          />
        );
      case 'path':
        return (
          <PathPage
            id={view.id}
            onBack={back}
            onStep={(path, l) => {
              if ('quiz' in l.open) return round({ ...l.open, path: path.id, lesson: l.id });
              lesson(path.id, l.id);
              if ('subject' in l.open)
                go({ at: 'subject', id: l.open.subject, start: l.open.part });
              else if ('topic' in l.open) go({ at: 'science', start: l.open.topic });
              else category(l.open.page);
            }}
          />
        );
      case 'mine':
        return (
          <MyLearningPage
            onBack={back}
            onOpen={item}
            onPath={path}
            onQuiz={quiz ? () => go({ at: 'daily' }) : undefined}
          />
        );
      case 'own':
        return (
          <OwnCategoryPage
            id={view.id}
            articles={articles}
            onBack={back}
            onArticle={(id) => go({ at: 'article', id })}
          />
        );
      case 'article': {
        const article = articles.find((a) => a.id === view.id);
        if (!article) break;
        return (
          <ArticlePage article={article} byCode={byCode} onBack={back} onCountry={toCountry} />
        );
      }
    }
    return first();
  };
  // What the team wrote about this category or country stands under its page.
  const about =
    view.at === 'country'
      ? articles.filter((a) => a.countries.includes(view.code))
      : view.at === 'shelf'
        ? articles.filter((a) => a.category === view.shelf)
        : view.at === 'subject'
          ? articles.filter((a) => a.category === view.id)
          : ['countries', 'flags', 'time', 'languages', 'money', 'space', 'science', 'facts'].includes(view.at) // prettier-ignore
            ? articles.filter((a) => a.category === view.at)
            : [];
  return (
    <>
      <HubBar hub="discovery" entries={entries} at={at} />
      <div
        ref={page}
        className="relative min-h-0 flex-1 overflow-y-auto overflow-x-clip"
        data-testid="learning-hub"
        data-keep={view.at === 'home' ? '' : undefined}
      >
        {oops ? (
          <p
            role="alert"
            className="mx-auto mt-4 w-[calc(100%-2rem)] max-w-7xl rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-label text-text"
          >
            {oops}
          </p>
        ) : null}
        {render()}
        {about.length ? (
          <Section
            title={inConnect('From the SampConnect team')}
            className="mx-auto w-full max-w-7xl px-4 pb-8 md:px-6"
          >
            <ArticleList list={about.slice(0, 6)} onArticle={(id) => go({ at: 'article', id })} />
          </Section>
        ) : null}
      </div>
    </>
  );
}
