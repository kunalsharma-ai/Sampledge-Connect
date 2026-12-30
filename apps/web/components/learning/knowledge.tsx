'use client';
import * as React from 'react';
import { ArrowRight, BookOpen, Newspaper } from 'lucide-react';
import {
  LEARN_ART,
  LEARN_LANDING,
  learnNumber,
  type LearnArt,
  type LearnGenre,
  type LearnHubBanner,
  type LearnLandingId,
  type LearnNewsCat,
  type LearnNewsHome,
  type LearnReadingRow,
  type LearnShelves,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useAsk } from './ask';
import { BookRow, CollectionCard, Continue, GenreTile, reading } from './books';
import { Cover, Scene } from './cover';
import { Reveal, Section, Shelf, Waiting, useKit } from './kit';
import { useMine } from './me';
import { CatBlock, Instead, MineButton, More, NewsSearch, SignIn } from './news';
import { useReading } from './reading';
import { CatTile, StoryLead, StoryLine, StoryTile, newsTime } from './story';

/**
 * Knowledge Hub's first page (docs/learning-hub.md → Knowledge Hub). The console orders its rows,
 * switches them off and puts banners above them; a row without content isn't there.
 */
export function KnowledgeHome() {
  const { call } = useMine();
  const { categories } = useKit();
  const { start, library, news, books, read, collection, book, story } = useReading();
  const on = (id: string) => categories.some((c) => c.id === id && c.on);
  const newsOn = on('news') && start.data?.on !== false;
  const booksOn = on('books') && library.data?.on !== false;
  const front = useAsk<LearnNewsHome>(newsOn ? 'news/home' : null);
  const shop = useAsk<LearnShelves>(on('books') || newsOn ? 'books/shelves' : null);
  const mine = useAsk<LearnReadingRow[]>(booksOn ? 'library' : null);
  if (!call) return <SignIn what="the Knowledge Hub" />;
  if (!newsOn && !booksOn) return <StateView state="empty" title="The Knowledge Hub is closed right now" />; // prettier-ignore
  const h = newsOn ? front.data : null;
  const w = shop.data;
  const lib = booksOn ? library.data : null;
  const now = reading(mine.data);
  const lead = h?.top[0];
  const picks = lib?.featured.length ? lib.featured : (lib?.fresh ?? []);
  const go = (b: LearnHubBanner) => {
    const t = b.target;
    if (b.to === 'news') news();
    else if (b.to === 'books') books();
    else if (b.to === 'cat') news({ cat: t as LearnNewsCat });
    else if (b.to === 'genre') books({ genre: t as LearnGenre });
    else if (b.to === 'collection') collection(t);
    else if (b.to === 'book') book(t);
    else if (b.to === 'article') story(t);
  };
  const rows: Record<LearnLandingId, () => React.ReactNode> = {
    going: () => (now.length ? <Section title={LEARN_LANDING.going}><Continue rows={now} onRead={(id) => read(id)} /></Section> : null),
    top: () => (h && h.top.length > 1 ? <Section title={LEARN_LANDING.top} action={<More onClick={() => news()}>All news</More>}><CatBlock items={h.top.slice(1)} way={0} /></Section> : null),
    picks: () => (picks.length ? <Section title={LEARN_LANDING.picks} text="E-books chosen by hand" action={<More onClick={() => books()}>All e-books</More>}><BookRow label={LEARN_LANDING.picks} list={picks} /></Section> : null),
    forYou: () => (h?.forYou.length || (booksOn && w?.forYou.length) ? (
      <Section title={LEARN_LANDING.forYou} text="From what you follow and what you open" action={<MineButton onSaved={() => { front.again(); shop.again(); }} />}>
        {h?.forYou.length ? <ul className="grid gap-x-6 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">{h.forYou.slice(0, 4).map((x) => <li key={x.id} className="flex"><StoryTile item={x} /></li>)}</ul> : null}
        {booksOn && w?.forYou.length ? <div className="mt-8"><BookRow label="E-books recommended for you" list={w.forYou} /></div> : null}
      </Section>
    ) : null),
    cats: () => (newsOn && start.data?.cats.length ? (
      <Section title={LEARN_LANDING.cats}>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4" data-testid="news-cats">{start.data.cats.slice(0, 12).map((c, i) => <Reveal as="li" key={c.id} i={i % 4} className="flex"><CatTile id={c.id} note={`${c.n} ${c.n === 1 ? 'story' : 'stories'}`} onOpen={() => news({ cat: c.id })} /></Reveal>)}</ul>
      </Section>
    ) : null),
    breaking: () => (h && h.breaking.length > 2 ? <Section title={LEARN_LANDING.breaking} text="The newest of the last 24 hours"><Shelf label={LEARN_LANDING.breaking}>{h.breaking.map((x) => <li key={x.id} className="flex w-64 border-l-2 border-border pl-4"><StoryLine item={x} /></li>)}</Shelf></Section> : null),
    trending: () => (h?.trending.length ? <Section title={LEARN_LANDING.trending} text="What people here really opened this week"><ol className="grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">{h.trending.slice(0, 6).map((x, i) => <li key={x.id} className="flex"><StoryLine item={x} n={i + 1} /></li>)}</ol></Section> : null),
    collections: () => (booksOn && w?.collections.length ? <Section title={LEARN_LANDING.collections}><ul className="grid gap-4 md:grid-cols-2">{w.collections.slice(0, 4).map((c, i) => <Reveal as="li" key={c.id} i={i % 2} className="flex"><CollectionCard c={c} /></Reveal>)}</ul></Section> : null),
    fresh: () => (lib?.fresh.length ? <Section title={LEARN_LANDING.fresh}><BookRow label={LEARN_LANDING.fresh} list={lib.fresh} /></Section> : null),
    read: () => (lib?.mostRead.length ? <Section title={LEARN_LANDING.read} text="By how many people opened them"><BookRow label={LEARN_LANDING.read} list={lib.mostRead} /></Section> : null),
    genres: () => (lib?.genres.length ? <Section title={LEARN_LANDING.genres}><ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">{lib.genres.filter((g) => !g.parent).slice(0, 15).map((g, i) => <Reveal as="li" key={g.id} i={i % 5} className="flex"><GenreTile id={g.id} look={g.look} n={g.n} onOpen={() => books({ genre: g.id })} /></Reveal>)}</ul></Section> : null),
  }; // prettier-ignore
  const order = w?.rows ?? (Object.keys(LEARN_LANDING) as LearnLandingId[]);
  return (
    <div className="lh-page mx-auto w-full max-w-7xl space-y-14 px-4 pb-14 pt-5 md:px-6" data-testid="knowledge-home">
      <div className="space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h1 className="font-display text-[2.1rem] font-extrabold leading-tight text-text md:text-[2.75rem]">Knowledge Hub</h1>
            <p className="text-label font-normal text-text-muted">
              {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
              {newsOn && start.data?.updatedAt ? ` · news updated ${newsTime(start.data.updatedAt).toLowerCase()}` : ''}
              {lib?.total ? ` · ${learnNumber(lib.total)} free e-books` : ''}
            </p>
          </div>
          <HubSearch news={newsOn} books={booksOn} />
        </header>
        {w?.banners.length ? <ul className="grid gap-4">{w.banners.map((b) => <li key={b.id}><Banner b={b} onOpen={() => go(b)} /></li>)}</ul> : null}
        <Instead lang={h?.instead} />
        <div className={cn('grid gap-5', newsOn && booksOn && 'lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]')}>
          {newsOn ? (lead ? <StoryLead item={lead} /> : front.error ? <StateView state="error" title="The news could not be loaded" description={front.error} action={<Button onClick={front.again}>Try again</Button>} /> : h ? <StateView state="empty" title="No news yet" description="The first stories are on their way." /> : <Waiting className="h-[25rem] lg:h-[31rem]" />) : null}
          {booksOn ? <BookDoor n={lib?.total} books={picks.slice(0, 3)} onOpen={() => books()} /> : null}
        </div>
      </div>
      {order.map((id) => <React.Fragment key={id}>{rows[id]()}</React.Fragment>)}
    </div>
  ); // prettier-ignore
}

/** One box for both; without news or books it looks only in the other. */
function HubSearch({ news, books }: { news: boolean; books: boolean }) {
  const go = useReading();
  const [q, setQ] = React.useState('');
  if (!books) return <NewsSearch className="w-full md:w-72" />;
  const find = (where: 'news' | 'books') => q.trim() && go[where]({ q: q.trim() });
  return (
    <form role="search" className="flex w-full flex-wrap gap-2 md:w-auto" onSubmit={(e) => { e.preventDefault(); find('books'); }}>
      <input type="search" aria-label="Search news and e-books" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} placeholder="Search news and e-books" data-testid="hub-search" className="h-10 min-w-0 flex-1 basis-52 rounded-full max-sm:basis-full border border-input-border bg-input px-4 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:w-64" />
      <Button type="submit" variant="secondary" disabled={!q.trim()} data-testid="hub-search-books"><BookOpen aria-hidden /> E-books</Button>
      {news ? <Button type="button" variant="secondary" disabled={!q.trim()} onClick={() => find('news')} data-testid="hub-search-news"><Newspaper aria-hidden /> News</Button> : null}
    </form>
  ); // prettier-ignore
}

function BookDoor({
  n,
  books,
  onOpen,
}: {
  n?: number;
  books: React.ComponentProps<typeof Cover>['book'][];
  onOpen: () => void;
}) {
  return (
    <button type="button" onClick={onOpen} data-testid="book-door" className="cv-tilt relative isolate flex min-h-[22rem] w-full flex-col justify-between overflow-hidden rounded-2xl bg-[#1b120c] text-left text-white outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <Scene hero="openbook" scene="shelves" tone="cocoa" className="!absolute inset-0 -z-20 opacity-70 [&_.cv-hero]:hidden" />
      <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-black/85 via-black/35 to-black/60" />
      <span className="p-5 md:p-7">
        <span className="block font-display text-[1.7rem] font-extrabold leading-tight">Free E-Book Library</span>
        <span className="mt-1 flex items-center gap-2 text-label font-normal text-white/90">{n ? `${learnNumber(n)} books, free for everybody` : ' '} <ArrowRight aria-hidden className="size-4" /></span>
      </span>
      <span aria-hidden className="flex items-end justify-center px-5 pb-5">
        {[1, 0, 2].map((i) => (books[i] ? <span key={i} className={cn('-mx-1.5', i ? 'w-[29%] max-w-36' : 'z-10 w-[39%] max-w-48')}><Cover book={books[i]} eager live={!i} sizes="180px" /></span> : null))}
      </span>
    </button>
  ); // prettier-ignore
}

/** What the console announces, with one of our own pictures. */
function Banner({ b, onOpen }: { b: LearnHubBanner; onOpen: () => void }) {
  const art = (LEARN_ART as readonly string[]).includes(b.art) ? (b.art as LearnArt) : 'books';
  return (
    <aside data-testid="hub-banner" className="relative isolate flex min-h-40 items-center overflow-hidden rounded-2xl bg-[#160b3d] p-5 text-white md:p-8">
      <Scene hero={art} scene="ribbons" tone="royal" place="end" eager sizes="240px" className="!absolute inset-0 -z-20" />
      <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/80 via-black/40 to-transparent" />
      <div className="max-w-[62%]">
        <p className="font-display text-[1.5rem] font-extrabold leading-tight md:text-[2.1rem]">{b.title}</p>
        {b.text ? <p className="mt-1.5 text-label font-normal text-white/95">{b.text}</p> : null}
        {b.to === 'none' ? null : <Button size="sm" onClick={onOpen} className="mt-3 bg-white text-black hover:bg-white/90">Open <ArrowRight aria-hidden /></Button>}
      </div>
    </aside>
  ); // prettier-ignore
}
