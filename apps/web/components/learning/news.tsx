'use client';
import * as React from 'react';
import { ArrowRight, Check, Plus, Search, SlidersHorizontal, UserRoundCog } from 'lucide-react';
import {
  LEARN_LANGS,
  learnNewsLangs,
  type LearnLang,
  type LearnNewsCat,
  type LearnNewsHome,
  type LearnNewsItem,
  type LearnNewsPage,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { query, useAsk, useSettled } from './ask';
import { Scene } from './cover';
import { Personalise, countryName, langName, useFollow } from './follow';
import { Reveal, Section, Shelf, Waiting } from './kit';
import { useMine } from './me';
import { useReading } from './reading';
import { SELECT } from './shelves';
import { CatTile, StoryLead, StoryLine, StoryRow, StoryTile, catScene, newsTime } from './story';

/**
 * Daily Global News (docs/learning-hub.md → News): a front page, a page for every category, and a
 * search. Pictures are free ones from our own server, or our own drawings; see story.tsx.
 */
export { newsTime };
export const SignIn = ({ what }: { what: string }) => (
  <StateView state="empty" title={`Sign in to open ${what}`} />
);
export interface NewsFind {
  cat?: LearnNewsCat;
  q?: string;
  topic?: string;
  country?: string;
}
export function NewsPage({ find }: { find: NewsFind }) {
  const { call } = useMine();
  const { start } = useReading();
  const s = start.data;
  const front = !find.cat && find.q === undefined && !find.topic && !find.country;
  if (!call) return <SignIn what="the news" />;
  if (start.error)
    return <StateView state="error" title="The news could not be loaded" description={start.error} action={<Button onClick={start.again}>Try again</Button>} />; // prettier-ignore
  if (s && !s.on) return <StateView state="empty" title="News is switched off right now" />;
  return (
    <div className="lh-page mx-auto w-full max-w-7xl px-4 pb-14 pt-5 md:px-6" data-testid="learn-page-news">
      {front ? <Front /> : <Find key={JSON.stringify(find)} find={find} />}
    </div>
  ); // prettier-ignore
}

/** Languages and what somebody follows, one press away and always saying what is chosen. */
export function MineButton({ onSaved, dark }: { onSaved?: () => void; dark?: boolean }) {
  const { start } = useReading();
  const [open, setOpen] = React.useState(false);
  const s = start.data;
  if (!s) return null;
  const langs = learnNewsLangs(s);
  return (
    <>
      <Button size="sm" variant={dark ? 'ghost' : 'secondary'} onClick={() => setOpen(true)} data-testid="news-langs" className={cn('h-auto min-h-10 max-w-full whitespace-normal py-1.5 text-left', dark && 'border border-white/35 text-white hover:bg-white/15 hover:text-white')}>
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
export const Instead = ({ lang }: { lang?: string }) => {
  const { start } = useReading();
  const langs = start.data ? learnNewsLangs(start.data) : [];
  return lang ? (
    <p role="status" className="lh-soft rounded-2xl px-4 py-3 text-label text-text" data-testid="news-instead">
      There is no news in {langs.map(langName).join(' or ')} right now. These are in {LEARN_LANGS[lang as LearnLang][1]}, as they were written.
    </p>
  ) : null;
}; // prettier-ignore
const More = ({ onClick, children = 'See all' }: { onClick: () => void; children?: React.ReactNode }) => (
  <Button size="sm" variant="ghost" onClick={onClick}>{children} <ArrowRight aria-hidden /></Button>
); // prettier-ignore
export { More };

/** Follow a category or a topic. */
function FollowButton({ cat, topic }: { cat?: LearnNewsCat; topic?: string }) {
  const { follow, toggleCat, toggleTopic } = useFollow();
  if (!follow) return null;
  const on = cat ? follow.cats.includes(cat) : follow.topics.includes(topic!);
  return (
    <Button size="sm" aria-pressed={on} onClick={() => void (cat ? toggleCat(cat) : toggleTopic(topic!))} data-testid="news-follow" className="bg-white text-black hover:bg-white/90">
      {on ? <Check aria-hidden /> : <Plus aria-hidden />} {on ? 'Following' : 'Follow'}
    </Button>
  ); // prettier-ignore
}

/** The six stories on top: one large, the others beside and under it. */
export function TopStories({ list }: { list: LearnNewsItem[] }) {
  const [a, ...rest] = list;
  if (!a) return null;
  const side = rest.slice(0, 3);
  const under = rest.slice(3);
  return (
    <div data-testid="news-top">
      <div className="grid gap-x-8 gap-y-7 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <StoryLead item={a} />
        {side.length ? (
          <ul className="flex flex-col justify-between gap-6 lg:gap-0">
            {side.map((x) => <li key={x.id} className="flex lg:border-t lg:border-border lg:pt-4 lg:first:border-0 lg:first:pt-0"><StoryRow item={x} /></li>)}
          </ul>
        ) : null}
      </div>
      {under.length ? (
        <ul className={cn('mt-8 grid gap-x-8 gap-y-7', under.length > 1 && 'sm:grid-cols-2')}>
          {under.map((x) => <li key={x.id} className="flex"><StoryRow item={x} /></li>)}
        </ul>
      ) : null}
    </div>
  ); // prettier-ignore
}
const NEAR_TEXT = 'A hint from your connection. Choose your countries under Personalise.';

function Front() {
  const { news, cat, start } = useReading();
  const home = useAsk<LearnNewsHome>('news/home');
  const h = home.data;
  const s = start.data;
  const counts = new Map(s?.cats.map((c) => [c.id, c.n]));
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-border pb-4">
        <div>
          <p className="text-meta font-normal text-text-muted">
            {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            {s?.updatedAt ? ` · updated ${newsTime(s.updatedAt).toLowerCase()}` : ''}
          </p>
          <h1 className="font-display text-[2.1rem] font-extrabold leading-tight text-text md:text-[2.75rem]">Daily Global News</h1>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">
          <NewsSearch className="flex-1 basis-48 md:w-60 md:flex-none" />
          <MineButton onSaved={home.again} />
        </div>
      </header>
      {home.error ? (
        <StateView state="error" title="The news could not be loaded" description={home.error} action={<Button onClick={home.again}>Try again</Button>} />
      ) : !h ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]"><Waiting className="h-[25rem] lg:h-[31rem]" /><Waiting className="h-[25rem] lg:h-[31rem]" /></div>
      ) : !h.top.length ? (
        <StateView state="empty" title="No news yet" description="The first stories are on their way. Look again in a few minutes, or choose another language." />
      ) : (
        <div className="space-y-14 pt-6">
          <div className="space-y-4"><Instead lang={h.instead} /><h2 className="sr-only">Today’s top stories</h2><TopStories list={h.top} /></div>
          {h.breaking.length > 2 ? (
            <Section title="Just in" text="The newest of the last 24 hours" data-testid="news-breaking">
              <Shelf label="Just in">{h.breaking.map((x) => <li key={x.id} className="flex w-64 border-l-2 border-border pl-4"><StoryLine item={x} /></li>)}</Shelf>
            </Section>
          ) : null}
          {h.forYou.length ? (
            <Section title="Recommended for you" text={h.why === 'follow' ? 'From what you follow' : 'From the kinds of stories you open'} data-testid="news-for-you">
              <ul className="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">{h.forYou.slice(0, 4).map((x, i) => <Reveal as="li" key={x.id} i={i} className="flex"><StoryTile item={x} /></Reveal>)}</ul>
            </Section>
          ) : null}
          {h.trending.length ? (
            <Section title="Trending now" text="What people here really opened this week" data-testid="news-trending">
              <ol className="grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">{h.trending.slice(0, 6).map((x, i) => <li key={x.id} className="flex"><StoryLine item={x} n={i + 1} /></li>)}</ol>
            </Section>
          ) : null}
          <Section title="Find your subject">
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4" data-testid="news-cats">
              {(s?.cats ?? []).map((c, i) => <Reveal as="li" key={c.id} i={i % 4} className="flex"><CatTile id={c.id} note={`${c.n} ${c.n === 1 ? 'story' : 'stories'}`} onOpen={() => news({ cat: c.id })} /></Reveal>)}
            </ul>
          </Section>
          {h.near.map((n) => (
            <Section key={n.country} title={`From ${countryName(n.country)}`} text={n.guess ? NEAR_TEXT : undefined} action={<More onClick={() => news({ country: n.country })} />} data-testid="news-near">
              <ul className="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">{n.items.slice(0, 4).map((x, i) => <Reveal as="li" key={x.id} i={i} className="flex"><StoryTile item={x} /></Reveal>)}</ul>
            </Section>
          ))}
          {h.cats.map((c, i) => (
            <Section key={c.id} title={cat(c.id)} action={<More onClick={() => news({ cat: c.id })}>{(counts.get(c.id) ?? 0) > c.items.length ? `All ${counts.get(c.id)}` : 'Open'}</More>}>
              <CatBlock items={c.items} way={i % 3} />
            </Section>
          ))}
          <Credits />
        </div>
      )}
    </>
  ); // prettier-ignore
}
/** Three ways to set a category, so the page doesn't repeat itself. */
export function CatBlock({ items: l, way }: { items: LearnNewsItem[]; way: number }) {
  if (l.length < 3 || way === 1)
    return <ul className="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">{l.slice(0, 4).map((x) => <li key={x.id} className="flex"><StoryTile item={x} /></li>)}</ul>; // prettier-ignore
  return (
    <div className={cn('grid gap-x-8 gap-y-7', way ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]' : 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]')}>
      <div className={cn('flex', way && 'lg:order-2')}><StoryTile item={l[0]!} tall text /></div>
      <ul className="flex flex-col gap-6">{l.slice(1, 5).map((x) => <li key={x.id} className="flex border-t border-border pt-5 first:border-0 first:pt-0"><StoryRow item={x} /></li>)}</ul>
    </div>
  ); // prettier-ignore
}
const Credits = () => (
  <p className="border-t border-border pt-4 text-meta font-normal text-text-muted">
    Every story names its publisher and date. Whole articles are here only where their licence allows it; the others show their first lines and open at the publisher. Pictures without a free licence are replaced by our own artwork.
  </p>
); // prettier-ignore

/** One category, topic, country or search. */
function Find({ find }: { find: NewsFind }) {
  const { call } = useMine();
  const { start, cat: nameOf } = useReading();
  const s = start.data;
  const [cat, setCat] = React.useState<LearnNewsCat | ''>(find.cat ?? '');
  const [sort, setSort] = React.useState<'new' | 'top'>('new');
  const [word, setWord] = React.useState(find.q ?? '');
  const [more, setMore] = React.useState(false);
  const [country, setCountry] = React.useState(find.country ?? '');
  const [source, setSource] = React.useState('');
  const [topic, setTopic] = React.useState(find.topic ?? '');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [oops, setOops] = React.useState('');
  const q = useSettled(word.trim());
  const langs = s ? learnNewsLangs(s) : [];
  const ask = { langs: langs.join(','), cat, country, source, topic, from, to, sort, q };
  const key = JSON.stringify(ask);
  const page = useAsk<LearnNewsPage>(s?.on ? `news${query(ask)}` : null);

  // Older ones are put under what is there; a new question starts over.
  const [older, setOlder] = React.useState<{ key: string; items: LearnNewsItem[]; page: number; more: boolean } | null>(null); // prettier-ignore
  const [loading, setLoading] = React.useState(false);
  const extra = older?.key === key ? older : null;
  const loadOlder = () => {
    if (!call) return;
    const at = (extra?.page ?? 0) + 1;
    const inLang = page.data?.instead ? { ...ask, langs: page.data.instead } : ask;
    setLoading(true);
    call<LearnNewsPage>('GET', `/v1/learning/news${query({ ...inLang, page: at })}`)
      .then(
        (p) => setOlder({ key, items: [...(extra?.items ?? []), ...p.items], page: at, more: p.more }), // prettier-ignore
        (e: Error) => setOops(e.message),
      )
      .finally(() => setLoading(false));
  };
  const known = new Set(page.data?.items.map((x) => x.id));
  const items = [
    ...(page.data?.items ?? []),
    ...(extra?.items ?? []).filter((x) => !known.has(x.id)),
  ];
  const hasMore = extra ? extra.more : !!page.data?.more;
  const clear = () => {
    setCat('');
    setCountry('');
    setSource('');
    setTopic('');
    setFrom('');
    setTo('');
    setWord('');
    setSort('new');
  };
  const title = topic ? topic : cat ? nameOf(cat) : country ? `From ${countryName(country)}` : q ? `“${q}”` : 'All news'; // prettier-ignore
  return (
    <>
      <header className="relative isolate flex min-h-44 flex-col justify-end overflow-hidden rounded-2xl p-5 text-white md:min-h-56 md:p-8">
        <Scene {...catScene(cat || 'world')} place="end" eager sizes="260px" className="!absolute inset-0 -z-20" />
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/45 to-transparent" />
        <h1 className="max-w-[65%] break-words font-display text-[1.8rem] font-extrabold leading-tight md:text-[2.75rem]">{title}</h1>
        {cat || topic ? <div className="mt-3"><FollowButton cat={topic ? undefined : cat || undefined} topic={topic || undefined} /></div> : null}
      </header>
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-56">
          <span className="sr-only">Search the news</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <input type="search" value={word} maxLength={80} onChange={(e) => setWord(e.target.value)} placeholder="Search the news" data-testid="news-search" className="h-10 w-full rounded-full border border-input-border bg-input pl-9 pr-4 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        </label>
        <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value as LearnNewsCat)} className={cn(SELECT, 'h-10')}>
          <option value="">All categories</option>
          {(s?.cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value as 'new')} className={cn(SELECT, 'h-10')}>
          <option value="new">Latest first</option>
          <option value="top">Most opened this week</option>
        </select>
        <Button variant="secondary" aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal aria-hidden /> Filters</Button>
        <MineButton />
      </div>
      {more ? (
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Pick label="Country" value={country} onChange={setCountry} all="All countries" list={(s?.countries ?? []).map((c) => [c, countryName(c)])} />
          <Pick label="Source" value={source} onChange={setSource} all="All sources" list={(s?.sources ?? []).map((x) => [x.id, x.name])} />
          <DayPick label="From" value={from} max={to} onChange={setFrom} />
          <DayPick label="To" value={to} min={from} onChange={setTo} />
        </div>
      ) : null}
      {oops ? <p role="alert" className="mt-3 text-label text-danger">{oops}</p> : null}
      <div className="mt-7 space-y-6">
        <Instead lang={page.data?.instead} />
        {page.error ? (
          <StateView state="error" title="The news could not be loaded" description={page.error} action={<Button onClick={page.again}>Try again</Button>} />
        ) : !page.data ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"><Waiting n={6} className="h-72" /></div>
        ) : items.length ? (
          <div aria-busy={page.stale} className={cn('transition-opacity', page.stale && 'opacity-60')}>
            <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3" data-testid="news-list">
              {items.map((x, i) => <Reveal as="li" key={x.id} i={i % 3} className="flex min-w-0"><StoryTile item={x} text /></Reveal>)}
            </ul>
            {hasMore ? <div className="mt-8 flex justify-center"><Button variant="secondary" onClick={loadOlder} disabled={loading}>{loading ? 'Loading…' : 'Show more'}</Button></div> : null}
          </div>
        ) : (
          <StateView
            state="empty"
            title={sort === 'top' ? 'Nothing was opened often enough yet' : 'No news found'}
            description={sort === 'top' ? 'This list fills from what people here really open.' : 'Try another word, category or language.'}
            action={<Button onClick={clear}>Show all news</Button>}
          />
        )}
        <Credits />
      </div>
    </>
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
function DayPick({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="min-w-0 text-label text-text">
      {label}
      <input type="date" value={value} min={min || undefined} max={max || new Date().toISOString().slice(0, 10)} onChange={(e) => onChange(e.target.value)} className={cn(SELECT, 'mt-1 w-full')} />
    </label>
  ); // prettier-ignore
}
