'use client';
import * as React from 'react';
import {
  ArrowRight,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  UserRoundCog,
  X,
} from 'lucide-react';
import {
  LEARN_LANGS,
  LEARN_NEWS_MAIN,
  LEARN_NEWS_REFRESH_MS,
  learnNewsLangs,
  learnNewsToday,
  type LearnLang,
  type LearnNewsCat,
  type LearnNewsItem,
  type LearnNewsPage,
  type LearnNewsStart,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { query, useAsk, useSettled } from './ask';
import { Personalise, countryName, langName } from './follow';
import { Reveal, Waiting } from './kit';
import { useMine } from './me';
import { CountryChips, CountryPicker } from './news-country';
import { NewsPhotos } from './news-photo';
import { useReading } from './reading';
import { SELECT } from './shelves';
import { StoryLead, StoryRow, StoryTile, newsTime } from './story';

/**
 * Daily Global News (docs/learning-hub.md → News): one page with a country, a category, a language
 * and a search, which change what is below them at once. Stories live in this page's memory only.
 */
export { newsTime };
export const SignIn = ({ what }: { what: string }) => (
  <StateView state="empty" title={`Sign in to open ${what}`} />
);
type NewsCat = LearnNewsCat | 'breaking';
export interface NewsFind {
  cat?: NewsCat;
  q?: string;
  topic?: string;
  country?: string;
}
interface Chosen {
  country: string;
  cat: NewsCat | '';
  source: string;
  topic: string;
  word: string;
}
/** What was chosen last, so that the way back from a story leads to the same place. Not stored. */
let last: { find: string; chosen: Chosen } | null = null;

export function NewsPage({ find }: { find: NewsFind }) {
  const { call } = useMine();
  const { start } = useReading();
  const s = start.data;
  if (!call) return <SignIn what="the news" />;
  if (start.error)
    return <StateView state="error" title="The news could not be loaded" description={start.error} action={<Button onClick={start.again}>Try again</Button>} />; // prettier-ignore
  if (s && !s.on) return <StateView state="empty" title="News is switched off right now" />;
  return (
    <div className="lh-page mx-auto w-full max-w-7xl px-4 pb-14 pt-5 md:px-6" data-testid="learn-page-news">
      {s ? <News key={JSON.stringify(find)} find={find} start={s} /> : <Loading />}
    </div>
  ); // prettier-ignore
}
const Loading = () => (
  <div role="status" aria-label="Loading the news">
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <Waiting className="h-[23rem] rounded-2xl lg:h-[28rem]" />
      <div className="grid gap-4"><Waiting n={3} className="h-32 rounded-2xl" /></div>
    </div>
    <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4"><Waiting n={4} className="h-72 rounded-2xl" /></div>
  </div>
); // prettier-ignore

/** Asks again every half hour while the page is looked at, and when somebody comes back to it. */
function useFresh(again: () => void) {
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    let at = Date.now();
    const look = () => {
      if (document.visibilityState !== 'visible') return;
      tick(); // "Updated 3 minutes ago"
      if (Date.now() - at < LEARN_NEWS_REFRESH_MS) return;
      at = Date.now();
      again();
    };
    const timer = setInterval(look, 60_000);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [again]);
}

/** One list of stories. More of the same goes under what is there; a new question starts over. */
function useStories(ask: Record<string, string>) {
  const { call } = useMine();
  const key = JSON.stringify(ask);
  const page = useAsk<LearnNewsPage>(`news${query(ask)}`);
  const p = page.data;
  const [extra, setExtra] = React.useState<{ key: string; at: string | null; items: LearnNewsItem[]; page: number; more: boolean } | null>(null); // prettier-ignore
  const [loading, setLoading] = React.useState(false);
  const [oops, setOops] = React.useState('');
  const under = extra?.key === key && extra.at === p?.updatedAt ? extra : null;
  const known = new Set(p?.items.map((x) => x.id));
  const items = [...(p?.items ?? []), ...(under?.items ?? []).filter((x) => !known.has(x.id))];
  const loadMore = () => {
    const at = (under?.page ?? 0) + 1;
    setLoading(true);
    setOops('');
    call!<LearnNewsPage>('GET', `/v1/learning/news${query({ ...ask, page: at })}`)
      .then(
        (x) => setExtra({ key, at: p?.updatedAt ?? null, items: [...(under?.items ?? []), ...x.items], page: at, more: x.more }), // prettier-ignore
        (e: Error) => setOops(e.message),
      )
      .finally(() => setLoading(false));
  };
  return { page, items, more: under ? under.more : !!p?.more, loadMore, loading, oops };
}

function News({ find, start: s }: { find: NewsFind; start: LearnNewsStart }) {
  const { call } = useMine();
  const { start, cat: nameOf } = useReading();
  const key0 = JSON.stringify(find);
  const [c, setC] = React.useState<Chosen>(
    () =>
    last?.find === key0
      ? last.chosen
      : { country: find.country ?? (find.topic || find.q ? '' : (s.country ?? '')), cat: find.cat ?? '', source: '', topic: find.topic ?? '', word: find.q ?? '' }, // prettier-ignore
  );
  const put = (p: Partial<Chosen>) => setC((x) => ({ ...x, ...p }));
  React.useEffect(() => {
    last = { find: key0, chosen: c };
  }, [key0, c]);
  const q = useSettled(c.word.trim());
  const langs = learnNewsLangs(s);
  const ask = { langs: langs.join(','), country: c.country, cat: c.cat, source: c.source, topic: c.topic, q }; // prettier-ignore
  const { page, items, more, loadMore, loading, oops: moreOops } = useStories(ask);
  const p = page.data;
  const { again } = page;
  const startAgain = start.again;
  const refresh = React.useCallback(() => {
    again();
    startAgain();
  }, [again, startAgain]);
  useFresh(refresh);

  const [oops, setOops] = React.useState('');
  const [tools, setTools] = React.useState(!!(c.word || c.source));
  const setDefault = (country: string | null) => {
    start.set((x) => ({ ...x, country }));
    call!('PATCH', '/v1/learning/news/country', { country }).catch((e: Error) => {
      setOops(e.message);
      startAgain();
    });
  };
  const setLang = (v: string) => {
    if (v === 'own') return;
    const chosen = v ? { langs: [v as LearnLang], english: false } : { langs: [], english: true };
    start.set((x) => ({ ...x, chosen: v ? chosen : null }));
    call!('PATCH', '/v1/learning/news/prefs', chosen).catch((e: Error) => {
      setOops(e.message);
      startAgain();
    });
  };

  const counts = new Map(p?.cats.map((x) => [x.id, x.n]));
  const offered = new Set(s.cats.map((x) => x.id));
  const main: NewsCat[] = ['breaking', ...LEARN_NEWS_MAIN.filter((x) => offered.has(x))];
  const cats = [...main, ...s.cats.map((x) => x.id).filter((x) => !main.includes(x) && (counts.get(x) || c.cat === x))]; // prettier-ignore
  const catName = (id: NewsCat) => (id === 'breaking' ? 'Breaking' : nameOf(id));
  const changed = !!(c.country || c.cat || c.source || c.topic || c.word);
  const reset = () => setC({ country: '', cat: '', source: '', topic: '', word: '' });
  const place = c.country ? countryName(c.country) : '';
  const oneLang = s.chosen?.langs.length === 1 && !(s.chosen.english && s.chosen.langs[0] !== 'en');
  const pubs = s.sources.filter((x) => x.n || x.id === c.source);
  /** Beside the country on a wide screen; behind one button on a phone, so that the news comes first. */
  const controls = (at: string) => (
    <>
      <label className="relative col-span-2 min-w-0 flex-1">
        <span className="sr-only">Search the news</span>
        <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
        <input type="search" value={c.word} maxLength={80} onChange={(e) => put({ word: e.target.value })} placeholder="Search the news" data-testid={`news-search-${at}`} className="h-12 w-full rounded-2xl border border-input-border bg-input pl-11 pr-4 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
      </label>
      <select aria-label="Language of the news" value={oneLang ? s.chosen!.langs[0] : s.chosen?.langs.length ? 'own' : ''} onChange={(e) => setLang(e.target.value)} data-testid={`news-lang-${at}`} className={cn(SELECT, 'h-12 w-full min-w-0 rounded-2xl md:w-44')}>
        <option value="">My languages</option>
        {!oneLang && s.chosen?.langs.length ? <option value="own">{langs.slice(0, 2).map(langName).join(', ')}{langs.length > 2 ? ` +${langs.length - 2}` : ''}</option> : null}
        {[...s.langs].sort((x, y) => y.n - x.n).map((l) => <option key={l.id} value={l.id} lang={l.id}>{langName(l.id)}{l.n ? ` (${l.n})` : ''}</option>)}
      </select>
      <select aria-label="Publisher" value={c.source} onChange={(e) => put({ source: e.target.value })} className={cn(SELECT, 'h-12 w-full min-w-0 rounded-2xl md:w-44')}>
        <option value="">All publishers</option>
        {pubs.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.n})</option>)}
      </select>
    </>
  ); // prettier-ignore
  const front = !c.word.trim();
  // What the console put on top stays there; everything else is of the last day, or below it.
  const today = items.filter((x) => x.featured || learnNewsToday(x));
  const week = items.filter((x) => !today.includes(x));
  // The first picture of the page is a real one when one of the newest stories brought it.
  const lead = front ? (today.find((x) => x.featured) ?? today.slice(0, 8).find((x) => x.picture) ?? today[0]) : undefined; // prettier-ignore
  const rest = today.filter((x) => x !== lead);
  const side = front ? rest.slice(0, 3) : [];
  const grid = rest.slice(side.length);
  return (
    <NewsPhotos items={[...(lead ? [lead] : []), ...rest, ...week]}>
      <header>
        <h1 className="font-display text-[1.75rem] font-extrabold leading-tight text-text md:text-[2.6rem]">Daily Global News</h1>
        <div className="flex min-h-10 items-center justify-between gap-3 text-meta font-normal text-text-muted md:text-label">
          <p className="min-w-0">
            {new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · last 7 days
          </p>
          <p role="status" className="flex shrink-0 items-center gap-1" data-testid="news-updated">
            {p?.updatedAt ? <span title={new Date(p.updatedAt).toLocaleString()}>Updated {newsTime(p.updatedAt).toLowerCase()}<span className="max-md:hidden">, checks every 30 minutes</span></span> : 'Reading the feeds…'}
            <Button size="icon" variant="ghost" aria-label="Look for new stories now" onClick={refresh}><RefreshCw aria-hidden className={cn(page.stale && 'animate-spin')} /></Button>
          </p>
        </div>
      </header>

      <div className="mt-1 flex items-center gap-2 md:mt-3">
        <CountryPicker value={c.country} counts={s.countries} onPick={(country) => put({ country })} />
        <Button size="icon" variant="secondary" aria-label="Search, language and publisher" aria-expanded={tools} onClick={() => setTools(!tools)} data-testid="news-tools" className="size-12 shrink-0 rounded-2xl xl:hidden"><SlidersHorizontal aria-hidden /></Button>
        <div className="hidden min-w-0 flex-1 gap-2 xl:flex">{controls('wide')}</div>
      </div>
      {tools ? <div className="mt-2 grid grid-cols-2 gap-2 xl:hidden">{controls('phone')}</div> : null}
      <div className="mt-3"><CountryChips value={c.country} counts={s.countries} own={s.country} onPick={(country) => put({ country })} /></div>
      {changed || c.country !== (s.country ?? '') ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {c.country !== (s.country ?? '') ? (
            <Button size="sm" variant="secondary" onClick={() => setDefault(c.country || null)} data-testid="news-default"><Star aria-hidden /> Make {place || 'All countries'} my default</Button>
          ) : null}
          {changed ? <Button size="sm" variant="ghost" onClick={reset} data-testid="news-reset"><RotateCcw aria-hidden /> Reset</Button> : null}
        </div>
      ) : null}

      <nav aria-label="Categories" className="-mx-4 mt-3 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] md:mx-0 md:px-0">
        <ul className="flex gap-1" data-testid="news-cats">
          {(['', ...cats] as (NewsCat | '')[]).map((id) => {
            const on = id === c.cat;
            const n = id ? counts.get(id) : p?.all;
            return (
              <li key={id || 'top'} className="shrink-0">
                <button type="button" aria-pressed={on} onClick={() => put({ cat: id })} className={cn('flex min-h-11 items-center gap-1.5 whitespace-nowrap border-b-[3px] px-3 text-label outline-none focus-visible:rounded-lg focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', on ? 'border-[var(--lh-accent)] font-bold text-text' : 'border-transparent font-normal text-text-muted hover:text-text')}>
                  {id ? catName(id) : 'Top stories'}{n ? <span className="text-meta font-normal tabular-nums text-text-muted">{n}</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {c.topic ? <p className="mt-4"><Button size="sm" variant="secondary" onClick={() => put({ topic: '' })}>{c.topic} <X aria-hidden /><span className="sr-only">: no longer only this topic</span></Button></p> : null}
      {oops || moreOops ? <p role="alert" className="mt-3 text-label text-danger">{oops || moreOops}</p> : null}
      <div className="mt-5 space-y-6">
        <Instead lang={p?.instead} langs={langs} />
        {page.error ? (
          <StateView state="error" title="The news could not be loaded" description={page.error} action={<Button onClick={page.again}>Try again</Button>} />
        ) : !p ? <Loading /> : items.length ? (
          <div aria-busy={page.stale} className={cn('transition-opacity', page.stale && 'opacity-60')} data-testid="news-list">
            {lead ? (
              <div className={cn('grid grid-cols-1 gap-5', side.length && 'lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]')}>
                <StoryLead item={lead} />
                {side.length === 1 ? <div className="flex"><StoryTile item={side[0]!} /></div> : side.length ? <ul className="flex flex-col gap-4">{side.map((x) => <li key={x.id} className="flex flex-1"><StoryRow item={x} /></li>)}</ul> : null}
              </div>
            ) : null}
            {grid.length ? (
              <>
                {lead ? <h2 className="mt-8 font-display text-[1.25rem] font-extrabold text-text">{[c.cat ? catName(c.cat) : 'More', place && `from ${place}`].filter(Boolean).join(' ')}{!c.cat && !place ? ' stories' : ''}</h2> : null}
                <Tiles items={grid} className={lead && 'mt-4'} />
              </>
            ) : null}
            {week.length ? (
              <section aria-labelledby="news-week" data-testid="news-week">
                <h2 id="news-week" className={cn('font-display text-[1.25rem] font-extrabold text-text', today.length && 'mt-8')}>Earlier this week</h2>
                {today.length ? null : <p className="text-label font-normal text-text-muted">Nothing new came out in the last 24 hours.</p>}
                <Tiles items={week} className="mt-4" />
              </section>
            ) : null}
            {more ? <div className="mt-8 flex justify-center"><Button variant="secondary" onClick={loadMore} disabled={loading} data-testid="news-more">{loading ? 'Loading…' : 'Show more'}</Button></div> : null}
          </div>
        ) : (
          <Empty place={place} cat={c.cat ? catName(c.cat) : ''} all={p.all} searched={!!(q || c.source || c.topic)} read={p.updatedAt !== null} onCat={() => put({ cat: '', source: '', topic: '', word: '' })} onReset={reset} />
        )}
        {p?.others ? <Others key={`${JSON.stringify(ask)} ${p.updatedAt}`} ask={ask} n={p.others} /> : null}
        <Credits s={s} failed={p?.feeds.failed ?? 0} />
      </div>
    </NewsPhotos>
  ); // prettier-ignore
}

const Tiles = ({ items, className }: { items: LearnNewsItem[]; className?: string }) => (
  <ul className={cn('grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4', className)}>
    {items.map((x, i) => <Reveal as="li" key={x.id} i={i % 4} className="flex min-w-0"><StoryTile item={x} text /></Reveal>)}
  </ul>
); // prettier-ignore

/** The same country, category and search in the languages somebody did not choose, as they were written. */
function Others({ ask, n }: { ask: Record<string, string>; n: number }) {
  const { page, items, more, loadMore, loading, oops } = useStories({ ...ask, other: '1' });
  return (
    <section aria-labelledby="news-others" className="border-t border-border pt-6" data-testid="news-others">
      <h2 id="news-others" className="font-display text-[1.25rem] font-extrabold text-text">In other languages <span className="text-label font-normal tabular-nums text-text-muted">{n}</span></h2>
      <p className="text-label font-normal text-text-muted">As their publishers wrote them, not translated.</p>
      {page.error || oops ? <p role="alert" className="mt-3 text-label text-danger">{page.error || oops}</p> : null}
      {page.data ? <Tiles items={items} className="mt-4" /> : page.error ? null : <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-4"><Waiting n={4} className="h-72 rounded-2xl" /></div>}
      {more ? <div className="mt-8 flex justify-center"><Button variant="secondary" onClick={loadMore} disabled={loading} data-testid="news-others-more">{loading ? 'Loading…' : 'Show more'}</Button></div> : null}
    </section>
  );
} // prettier-ignore

/** Says why there is nothing, and never fills the gap with other news. */
function Empty({ place, cat, all, searched, read, onCat, onReset }: { place: string; cat: string; all: number; searched: boolean; read: boolean; onCat: () => void; onReset: () => void }) {
  if (!read)
    return <StateView state="empty" title="The news is on its way" description="The feeds are being read right now. Look again in a minute." />;
  if (all && (cat || searched))
    return (
      <StateView
        state="empty"
        title={searched ? 'No story found' : `No ${cat} news${place ? ` from ${place}` : ''} right now`}
        description={`There ${all === 1 ? 'is 1 story' : `are ${all} stories`}${place ? ` from ${place}` : ''} in the other categories.`}
        action={<Button onClick={onCat}>Show {all === 1 ? 'it' : 'them'}</Button>}
      />
    );
  return (
    <StateView
      state="empty"
      title={place ? `No news from ${place} right now` : 'No news right now'}
      description={place ? `None of our free sources published anything about ${place} in the last 7 days. Only publishers that allow it are shown here, so not every country has news every day.` : 'None of the free sources published anything in the last 7 days.'}
      action={place ? <Button onClick={onReset}>All countries</Button> : undefined}
    />
  );
} // prettier-ignore

/** Every publisher by name, with its licence, whether or not it has a story now. */
const Credits = ({ s, failed }: { s: LearnNewsStart; failed: number }) => (
  <section aria-label="Sources and credits" className="border-t border-border pt-4 text-meta font-normal text-text-muted" data-testid="news-credits">
    <h2 className="text-label font-bold text-text">Sources and credits</h2>
    <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-2">
      {s.sources.map((x) => (
        <li key={x.id}>
          {x.home ? <a href={x.home} target="_blank" rel="noopener noreferrer" className="font-semibold text-text underline underline-offset-2">{x.name}</a> : <span className="font-semibold text-text">{x.name}</span>}{': '}
          {x.terms ? <a href={x.terms} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{x.licence}</a> : x.licence}
        </li>
      ))}
    </ul>
    <p className="mt-2 max-w-4xl">
      Every story names its publisher and links to the original. Photos carry their maker’s name; a “File photo” shows a place in the country, not the event. What publishers send is not stored here and leaves after 7 days.
      {failed ? ` ${failed} ${failed === 1 ? 'feed' : 'feeds'} did not answer the last time.` : ''}
    </p>
  </section>
); // prettier-ignore

export const Instead = ({ lang, langs: own }: { lang?: LearnLang | 'any'; langs?: LearnLang[] }) => {
  const { start } = useReading();
  const langs = own ?? (start.data ? learnNewsLangs(start.data) : []);
  return lang ? (
    <p role="status" className="lh-soft rounded-2xl px-4 py-3 text-label text-text" data-testid="news-instead">
      There is no news in {langs.slice(0, 3).map((l) => LEARN_LANGS[l][1]).join(' or ')} here right now. These are {lang === 'any' ? 'in other languages' : `in ${LEARN_LANGS[lang][1]}`}, as they were written.
    </p>
  ) : null;
}; // prettier-ignore

/** Languages and what somebody follows, one press away and always saying what is chosen. */
export function MineButton({ onSaved }: { onSaved?: () => void }) {
  const { start } = useReading();
  const [open, setOpen] = React.useState(false);
  const s = start.data;
  if (!s) return null;
  const langs = learnNewsLangs(s);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)} data-testid="news-langs" className="h-auto min-h-10 max-w-full whitespace-normal py-1.5 text-left">
        <UserRoundCog aria-hidden /> {langs.slice(0, 2).map(langName).join(', ')}{langs.length > 2 ? ` +${langs.length - 2}` : ''} · Personalise
      </Button>
      {open ? <Personalise start={s} onDone={(saved) => { setOpen(false); if (saved) { start.again(); onSaved?.(); } }} /> : null}
    </>
  ); // prettier-ignore
}
export function NewsSearch({ first = '', className }: { first?: string; className?: string }) {
  const { news } = useReading();
  const [word, setWord] = React.useState(first);
  return (
    <form role="search" className={cn('relative min-w-0', className)} onSubmit={(e) => { e.preventDefault(); if (word.trim()) news({ q: word.trim() }); }}>
      <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
      <input type="search" aria-label="Search the news" value={word} maxLength={80} onChange={(e) => setWord(e.target.value)} placeholder="Search the news" data-testid="news-search" className="h-10 w-full rounded-full border border-input-border bg-input pl-9 pr-4 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
    </form>
  ); // prettier-ignore
}
export const More = ({ onClick, children = 'See all' }: { onClick: () => void; children?: React.ReactNode }) => (
  <Button size="sm" variant="ghost" onClick={onClick}>{children} <ArrowRight aria-hidden /></Button>
); // prettier-ignore

/** One large story and the others beside it. */
export function CatBlock({ items: l }: { items: LearnNewsItem[] }) {
  if (l.length < 3)
    return <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{l.map((x) => <li key={x.id} className="flex"><StoryTile item={x} /></li>)}</ul>; // prettier-ignore
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="flex"><StoryTile item={l[0]!} tall text /></div>
      <ul className="flex flex-col gap-4">{l.slice(1, 5).map((x) => <li key={x.id} className="flex flex-1"><StoryRow item={x} /></li>)}</ul>
    </div>
  ); // prettier-ignore
}

export function Pick({
  label,
  value,
  onChange,
  all,
  list,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  all: string;
  list: readonly (readonly [string, string])[];
}) {
  return (
    <label className="min-w-0 text-label text-text">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(SELECT, 'mt-1 w-full')}>
        <option value="">{all}</option>
        {list.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
  ); // prettier-ignore
}
