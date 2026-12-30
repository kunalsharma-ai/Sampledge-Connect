'use client';
import * as React from 'react';
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  CheckCheck,
  Clock,
  ExternalLink,
  FolderPlus,
  Heart,
  History,
  LibraryBig,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  LEARN_FORMS,
  LEARN_BOOK_PAGE,
  LEARN_GENRE_ART,
  LEARN_LICENCES,
  LEARN_RATINGS,
  LEARN_READING,
  learnCover,
  learnLookScene,
  learnLookTone,
  learnNumber,
  type LearnBaseGenre,
  type LearnBook,
  type LearnBookList,
  type LearnBookPage as BookFull,
  type LearnBookStart,
  type LearnBookQuery,
  type LearnGenre,
  type LearnPaletteId,
  type LearnReadingRow,
  type LearnShelves,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { query, useAsk, useSettled } from './ask';
import { Cover, Scene, toneVars } from './cover';
import { Band, HomeRow, KidsChips, MyLangs } from './home-rows';
import { Press, Reveal, Section, Shelf, Tabs, Waiting, paletteVars } from './kit';
import { Out, ReportButton } from './library';
import { countryName } from './follow';
import { ListPicker } from './lists';
import { useMine } from './me';
import { useReading } from './reading';
import { Pick, SignIn, newsTime } from './news';
import { SELECT } from './shelves';

/** Free E-Book Library (docs/learning-hub.md → Books): finding a book, its page and one's own shelves. */
const GENRE_LOOK: Record<LearnBaseGenre, LearnPaletteId> = {
  classics: 'bronze', fiction: 'violet', mystery: 'midnight', adventure: 'saffron', fantasy: 'cosmos',
  poetry: 'rose', children: 'candy', biography: 'amber', history: 'bronze', geography: 'reef',
  culture: 'coral', philosophy: 'plum', psychology: 'violet', growth: 'sunset', business: 'midnight',
  marketing: 'coral', finance: 'mint', technology: 'electric', ai: 'electric', engineering: 'amber',
  science: 'ocean', maths: 'teal', health: 'rose', environment: 'forest', politics: 'bronze',
  education: 'teal', language: 'sky', reference: 'midnight', arts: 'plum', hobbies: 'saffron',
  folktales: 'saffron', mythology: 'amber', comics: 'carnival',
}; // prettier-ignore
const paletteOf = (b: Pick<LearnBook, 'look'>) => GENRE_LOOK[b.look];
export const byline = (b: Pick<LearnBook, 'authors'>) =>
  b.authors.length > 2 ? `${b.authors[0]} and others` : b.authors.join(' and ');
/** 230 words a minute. */
export const long = (words: number) => {
  const min = Math.max(1, Math.round(words / 230));
  return min < 60 ? `${min} min` : `${Math.round(min / 60)} h`;
};
export const shortTitle = (t: string) => t.split(/[:;]/)[0]!.trim();

export function BookCard({
  book: b,
  note,
  percent,
  onOpen,
}: {
  book: LearnBook;
  note?: string;
  percent?: number;
  onOpen?: (id: string) => void;
}) {
  const { book } = useReading();
  return (
    <button
      type="button"
      onClick={() => (onOpen ?? book)(b.id)}
      style={paletteVars(paletteOf(b))}
      className="lh cv-tilt flex w-full min-w-0 flex-col rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
      data-testid="book-card"
    >
      <Cover book={b} />
      {percent === undefined ? null : (
        <span className="mt-3 block h-1 w-full overflow-hidden rounded-full bg-border">
          <span className="lh-line block h-full rounded-full" style={{ width: `${percent}%` }} />
        </span>
      )}
      <span lang={b.lang} dir="auto" className="mt-3 line-clamp-2 break-words text-label leading-snug text-text">{shortTitle(b.title)}</span>
      {b.subtitle && b.lang !== 'en' ? <span className="line-clamp-1 break-words text-meta font-normal text-text-muted">{b.subtitle}</span> : null}
      <span className="mt-0.5 line-clamp-1 break-words text-meta font-normal text-text-muted">{note ?? byline(b)}</span>
      <span className="mt-1 flex items-center gap-1 text-meta font-normal text-text-muted">
        {b.form === 'pages' ? <>Read here · {b.parts} pages</> : b.parts ? <>Read here · {long(b.words)}</> : <><ExternalLink aria-hidden className="size-3 shrink-0" /> <span className="truncate">{b.source.name}</span></>}
      </span>
    </button>
  ); // prettier-ignore
}
/** Books stand on the shelf: covers of one size, one floor line. */
export const BookRow = ({ label, list }: { label: string; list: LearnBook[] }) => (
  <Shelf label={label}>
    {list.map((b) => (
      <li key={b.id} className="w-36 md:w-[10.5rem]">
        <BookCard book={b} />
      </li>
    ))}
  </Shelf>
);
export const GRID = 'grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6';
export const reading = (rows: LearnReadingRow[] | null) =>
  (rows ?? []).filter((r) => r.openedAt && !r.done && r.book.parts);

/** The window of the shop: a few books standing, the middle one in front. */
export function BookWindow({
  books,
  title,
  text,
  action,
}: {
  books: LearnBook[];
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  const { book } = useReading();
  const list = books.slice(0, 5);
  const mid = list[0];
  // From the left: 4th, 2nd, 1st, 3rd, 5th.
  const order = [3, 1, 0, 2, 4].filter((i) => list[i]);
  return (
    <section style={{ ...toneVars('cocoa', 'shelves'), ...paletteVars('midnight') }} className="lh relative isolate overflow-hidden rounded-3xl bg-[var(--cv-d)] text-white" data-testid="book-window">
      <span aria-hidden className="cv-scene -z-20 opacity-60" />
      <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/45 to-black/10 max-lg:bg-gradient-to-b" />
      <div className="grid items-end gap-8 px-5 pt-7 md:px-9 md:pt-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <div className="min-w-0 pb-2 lg:pb-12">
          <h1 className="font-display text-[2.1rem] font-extrabold leading-tight md:text-[2.75rem]">{title}</h1>
          <p className="mt-2 max-w-md text-body text-white/90">{text}</p>
          {action ? <div className="mt-5">{action}</div> : null}
        </div>
        {mid ? (
          <ul aria-label="Books in the window" className="flex min-w-0 items-end justify-center [perspective:1200px]">
            {order.map((i) => {
              const b = list[i]!;
              const far = Math.abs(order.indexOf(i) - order.indexOf(0));
              return (
                <li key={b.id} className={cn('relative -mx-2 shrink-0 md:-mx-1', far === 0 ? 'z-20 w-[31%] max-w-52' : far === 1 ? 'z-10 w-[22%] max-w-40' : 'w-[15%] max-w-32 max-md:hidden')}>
                  <button type="button" onClick={() => book(b.id)} className="cv-tilt block w-full rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-white">
                    <Cover book={b} eager live={far === 0} sizes="200px" />
                    <span className="sr-only">{shortTitle(b.title)}, {byline(b)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : <Waiting className="h-64 opacity-30" />}
      </div>
      <span aria-hidden className="block h-4 bg-gradient-to-b from-white/30 to-white/5" />
    </section>
  ); // prettier-ignore
}
export function GenreTile({
  id,
  look,
  n,
  onOpen,
}: {
  id: LearnGenre;
  look: LearnBaseGenre;
  n: number;
  onOpen: () => void;
}) {
  const { genre } = useReading();
  return (
    <button type="button" onClick={onOpen} data-testid={`book-genre-${id}`} className="cv-tilt relative isolate flex h-32 w-full flex-col justify-end overflow-hidden rounded-2xl p-3.5 text-left text-white outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <Scene hero={LEARN_GENRE_ART[look]} scene={learnLookScene(look)} tone={learnLookTone(look)} place="end" sizes="140px" className="cv-slow !absolute inset-0 -z-20" />
      <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-tr from-black/85 via-black/40 to-transparent" />
      <span className="max-w-[58%] break-words text-label leading-tight max-[359px]:max-w-full">{genre(id)}</span>
      <span className="text-meta font-normal text-white/90">{learnNumber(n)} {n === 1 ? 'book' : 'books'}</span>
    </button>
  ); // prettier-ignore
}
export function CollectionCard({ c }: { c: LearnShelves['collections'][number] }) {
  const { collection } = useReading();
  const look = learnCover(c.books[0]!);
  return (
    <button type="button" onClick={() => collection(c.id)} data-testid={`book-collection-${c.id}`} style={toneVars(look.tone, look.scene)} className="relative isolate flex h-52 w-full items-end gap-4 overflow-hidden rounded-2xl bg-[var(--cv-d)] p-4 text-left text-white outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <span aria-hidden className="cv-scene -z-20" />
      <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/55 to-black/15" />
      <span className="min-w-0 flex-1 self-center">
        <span className="block font-display text-[1.3rem] font-extrabold leading-tight">{c.name}</span>
        <span className="mt-1 line-clamp-2 block text-label font-normal text-white/90">{c.text}</span>
        <span className="mt-2 block text-meta font-normal text-white/90">{learnNumber(c.n)} {c.n === 1 ? 'book' : 'books'}</span>
      </span>
      <span aria-hidden className="flex w-[46%] shrink-0 items-end justify-end">
        {c.books.slice(0, 3).map((b, i) => <span key={b.id} className={cn('w-[46%]', i && '-ml-[22%]')} style={{ zIndex: 3 - i, scale: String(1 - i * 0.09), transformOrigin: '50% 100%' }}><Cover book={b} sizes="90px" /></span>)}
      </span>
    </button>
  ); // prettier-ignore
}

export type BookFind = Partial<Pick<LearnBookQuery, 'q' | 'genre' | 'author' | 'lang' | 'region' | 'age' | 'form'>>; // prettier-ignore
export function BooksPage({ find }: { find: BookFind }) {
  const { call } = useMine();
  const {
    library: start,
    mine: openMine,
    genre: genreName,
    lang: langName,
    age: ageName,
    read,
  } = useReading();
  const shop = useAsk<LearnShelves>('books/shelves');
  const mine = useAsk<LearnReadingRow[]>('library');
  const { q: first = '', genre: startGenre, author: startAuthor } = find;
  const onRead = (id: string) => read(id);
  const [word, setWord] = React.useState(first);
  const [genre, setGenre] = React.useState<LearnGenre | ''>(startGenre ?? '');
  const [author, setAuthor] = React.useState(startAuthor ?? '');
  const [lang, setLang] = React.useState(find.lang ?? '');
  const [region, setRegion] = React.useState<string>(find.region ?? '');
  const [form, setForm] = React.useState<string>(find.form ?? '');
  const [publisher, setPublisher] = React.useState('');
  const [where, setWhere] = React.useState('');
  const [licence, setLicence] = React.useState('');
  const [age, setAge] = React.useState(find.age ?? '');
  const [level, setLevel] = React.useState('');
  const [subject, setSubject] = React.useState('');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [sort, setSort] = React.useState('best');
  const [open, setOpen] = React.useState(false);
  const [page, setPage] = React.useState(0);
  const q = useSettled(word.trim());
  const about = useSettled(subject.trim());
  const house = useSettled(publisher.trim());
  const year = (v: string) => (/^-?\d{1,4}$/.test(v) ? v : '');
  const ask = { q, genre, author, lang, region: lang ? '' : region, form, publisher: house, read: where, licence, age, level, subject: about, from: year(useSettled(from)), to: year(useSettled(to)), sort }; // prettier-ignore
  const key = JSON.stringify(ask);
  React.useEffect(() => setPage(0), [key]);
  const s = start.data;
  const w = shop.data;
  const list = useAsk<LearnBookList>(s?.on ? `books${query({ ...ask, page })}` : null);
  const top = React.useRef<HTMLDivElement>(null);
  const more = useAsk<LearnBookList>(s?.on && !s.mostRead.length ? 'books?read=here' : null);
  const plain = !Object.entries(ask).some(([k, v]) => k !== 'sort' && v);
  const pages = Math.ceil((list.data?.total ?? 0) / LEARN_BOOK_PAGE);
  const now = reading(mine.data);
  const clear = () => {
    setWord('');
    setGenre('');
    setAuthor('');
    setLang('');
    setRegion('');
    setForm('');
    setPublisher('');
    setWhere('');
    setLicence('');
    setAge('');
    setLevel('');
    setSubject('');
    setFrom('');
    setTo(''); // prettier-ignore
  };
  const turn = (n: number) => {
    setPage(n);
    top.current?.scrollIntoView({ block: 'start' });
  };
  return (
    <div className="lh-page mx-auto w-full max-w-7xl space-y-8 px-4 pb-14 pt-5 md:px-6" data-testid="learn-page-books">
      {!call ? (
        <SignIn what="the library" />
      ) : start.error ? (
        <StateView state="error" title="The library could not be loaded" description={start.error} action={<Button onClick={start.again}>Try again</Button>} />
      ) : s && !s.on ? (
        <StateView state="empty" title="The library is closed right now" />
      ) : (
        <>
          {plain ? (
            <BookWindow
              books={s?.featured.length ? s.featured : (s?.fresh ?? [])}
              title="Free E-Book Library"
              text={s ? `${learnNumber(s.total)} free books: ${learnNumber(s.here)} to read right here, ${learnNumber(s.total - s.here)} on their own sites.` : ' '}
              action={<Button onClick={() => openMine('books')} data-testid="my-library" className="bg-white text-black hover:bg-white/90"><LibraryBig aria-hidden /> My books</Button>}
            />
          ) : null}
          {plain && s && w ? <MyLangs mine={w.langs} onSaved={shop.again} /> : null}
          {plain ? null : <ShelfHead ask={ask} total={list.data?.total} />}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="relative min-w-0 flex-1 basis-56">
                <span className="sr-only">Search title, author or subject</span>
                <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
                <input type="search" value={word} maxLength={80} onChange={(e) => setWord(e.target.value)} placeholder="Title, author or subject" data-testid="book-search" className="h-11 w-full rounded-full border border-input-border bg-input pl-10 pr-4 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
              </label>
              <Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="book-filters">
                <SlidersHorizontal aria-hidden /> Filters
              </Button>
            </div>
            {open ? (
              <div className="lh-card grid grid-cols-2 gap-3 p-4 lg:grid-cols-4">
                <Pick label="Genre" value={genre} onChange={(v) => setGenre(v as LearnGenre)} all="All genres" list={byParent(s?.genres ?? [])} />
                <Pick label="Language" value={lang} onChange={setLang} all="All languages" list={(s?.langs ?? []).map((l) => [l.id, `${l.own}${l.own === l.name ? '' : ` · ${l.name}`} (${l.n})`])} />
                <Pick label="Kind" value={form} onChange={setForm} all="All kinds" list={Object.entries(LEARN_FORMS)} />
                <Pick label="Where to read" value={where} onChange={setWhere} all="Everywhere" list={[['here', 'In our reader'], ['there', 'On the source’s site']]} />
                <Pick label="Licence" value={licence} onChange={setLicence} all="All licences" list={Object.entries(LEARN_LICENCES).map(([id, l]) => [id, l.name])} />
                <Pick label="For whom" value={age} onChange={setAge} all="Everybody" list={(s?.ages ?? []).map((a) => [a.id, `${a.name} (${a.n})`])} />
                <Pick label="Reading level" value={level} onChange={setLevel} all="All levels" list={Object.entries(LEARN_READING)} />
                <Text label="Publisher" value={publisher} onChange={setPublisher} placeholder="For example: Pratham" />
                <Text label="Subject" value={subject} onChange={setSubject} placeholder="For example: sea" />
                <div className="grid grid-cols-2 gap-2">
                  <Text label="Year from" value={from} onChange={setFrom} placeholder="1800" number />
                  <Text label="to" value={to} onChange={setTo} placeholder="2026" number />
                </div>
              </div>
            ) : null}
            {author ? (
              <p className="flex flex-wrap items-center gap-2 text-label text-text">
                Books by {author}
                <Button size="sm" variant="ghost" onClick={() => setAuthor('')}>Show all authors</Button>
              </p>
            ) : null}
          </div>

          {plain ? (
            <div className="space-y-12">
              {now.length ? (
                <Section title="Continue reading"><Continue rows={now} onRead={onRead} /></Section>
              ) : null}
              {w ? w.home.map((r) => <HomeRow key={r.id} row={r} />) : <Waiting className="h-64" />}
              {s?.fresh.length ? (
                <Section title="Recently added"><BookRow label="Recently added" list={s.fresh} /></Section>
              ) : null}
              {s?.mostRead.length || more.data?.items.length ? (
                <Section title="Popular free books" text={s?.mostRead.length ? 'Opened by the most people here' : 'The best known of the books you can read right here'}><BookRow label="Popular free books" list={s?.mostRead.length ? s.mostRead : more.data!.items} /></Section>
              ) : null}
              {w?.forYou.length ? (
                <Section title="Recommended for you" text={w.why === 'follow' ? 'From the kinds of books you like' : 'From what you have opened'} data-testid="book-for-you"><BookRow label="Recommended for you" list={w.forYou} /></Section>
              ) : null}
              {s && s.featured.length > 5 ? (
                <Section title="Editor’s picks" text="Chosen by hand, a good place to begin"><BookRow label="Editor’s picks" list={s.featured.slice(5)} /></Section>
              ) : null}
              {w?.collections.length ? (
                <Section title="Popular collections">
                  <ul className="grid gap-4 md:grid-cols-2" data-testid="book-collections">{w.collections.map((c, i) => <Reveal as="li" key={c.id} i={i % 2} className="flex"><CollectionCard c={c} /></Reveal>)}</ul>
                </Section>
              ) : null}
              {s?.genres.length ? (
                <Section title="Find your genre">
                  <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5" data-testid="book-genres">
                    {s.genres.filter((g) => !g.parent).map((g, i) => (
                      <Reveal as="li" key={g.id} i={i % 5} className="flex">
                        <GenreTile id={g.id} look={g.look} n={g.n} onOpen={() => { setGenre(g.id); top.current?.scrollIntoView({ block: 'start' }); }} />
                      </Reveal>
                    ))}
                  </ul>
                </Section>
              ) : null}
            </div>
          ) : null}

          <div ref={top} className="scroll-mt-4">
            <Section
              title={plain ? 'All books' : lang && !q ? 'All of them' : genre ? genreName(genre) : lang ? langName(lang)[0] : age ? ageName(age) : 'Found for you'}
              text={list.data ? `${learnNumber(list.data.total)} ${list.data.total === 1 ? 'book' : 'books'}` : ' '}
              action={
                <span className="flex flex-wrap gap-2">
                  {plain ? null : <Button size="sm" variant="ghost" onClick={clear}>Clear filters</Button>}
                  <select aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value)} className={cn(SELECT, 'h-9')}>
                    <option value="best">Best known first</option>
                    <option value="new">Newest here first</option>
                    <option value="read">Most read first</option>
                    <option value="title">By title</option>
                  </select>
                </span>
              }
            >
              {list.error ? (
                <StateView state="error" title="The books could not be loaded" description={list.error} action={<Button onClick={list.again}>Try again</Button>} />
              ) : !list.data ? (
                <div className={GRID}><Waiting n={6} className="aspect-[2/3]" /></div>
              ) : list.data.items.length ? (
                <>
                  <ul className={cn(GRID, 'transition-opacity', list.stale && 'opacity-60')} data-testid="book-list" aria-busy={list.stale}>
                    {list.data.items.map((b) => <li key={b.id} className="min-w-0"><BookCard book={b} /></li>)}
                  </ul>
                  {pages > 1 ? (
                    <nav aria-label="Pages of the list" className="mt-6 flex flex-wrap items-center justify-center gap-3">
                      <Button variant="secondary" disabled={!page} onClick={() => turn(page - 1)}>Previous</Button>
                      <span className="text-label text-text">Page {page + 1} of {learnNumber(pages)}</span>
                      <Button variant="secondary" disabled={page + 1 >= pages} onClick={() => turn(page + 1)}>Next</Button>
                    </nav>
                  ) : null}
                </>
              ) : (
                <StateView state="empty" title={s?.total ? 'No book found' : 'The first books are on their way'} description={s?.total ? 'Try fewer words or another filter.' : 'The library is being filled. Come back in a little while.'} action={plain ? undefined : <Button onClick={clear}>Show all books</Button>} />
              )}
            </Section>
          </div>
        </>
      )}
    </div>
  ); // prettier-ignore
}
/** Genres with their subgenres under them. */
function byParent(all: LearnBookStart['genres']): [string, string][] {
  const kids = (id: string | null) => all.filter((g) => g.parent === id);
  const top = all.filter((g) => !g.parent || !all.some((x) => x.id === g.parent));
  return top.flatMap((g) => [
    [g.id, `${g.name} (${g.n})`] as [string, string],
    ...kids(g.id).map((k) => [k.id, `\u2003${k.name} (${k.n})`] as [string, string]),
  ]);
}
/** What a filtered page is about, in the look of its shelf on the home page. */
function ShelfHead({ ask: a, total }: { ask: { q: string; genre: string; lang: string; age: string; form: string }; total?: number }) {
  const { lang } = useReading();
  const n = total === undefined ? ' ' : `${learnNumber(total)} ${total === 1 ? 'book' : 'books'}, free for everybody`;
  if (a.age.startsWith('kids'))
    return <Band top id="kids-page" look="kids" title="Kids’ Story World" text={`${n}. Stories to read together, by age and theme. What opens on another site opens in a new tab.`} art="teddy" chips={<KidsChips age={a.age === 'kids' ? undefined : a.age} genre={a.genre || undefined} />} />;
  if (a.form === 'pages')
    return <Band top id="comics-page" look="comics" title="Comics & Graphic Stories" text={`${n}. Turn the pages, zoom in, read in full screen.`} art="bubbles" />;
  if (a.genre === 'mythology')
    return <Band top id="heritage-page" look="heritage" title="Mythology & Heritage" text={n} art="lotus" />;
  if (a.lang && !a.q) {
    const [own, name] = lang(a.lang);
    return (
      <header data-testid="book-lang-head">
        <h1 lang={a.lang} dir="auto" className="font-display text-[2.2rem] font-extrabold leading-tight text-text md:text-[3rem]">{own}</h1>
        <p className="text-label font-normal text-text-muted">{own === name ? '' : `${name} · `}{n}</p>
      </header>
    );
  }
  return null;
} // prettier-ignore
function Text({
  label,
  value,
  onChange,
  placeholder,
  number,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  number?: boolean;
}) {
  return (
    <label className="min-w-0 text-label text-text">
      {label}
      <input value={value} inputMode={number ? 'numeric' : undefined} maxLength={number ? 5 : 80} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={cn(SELECT, 'mt-1 w-full placeholder:font-normal placeholder:text-text-subtle')} />
    </label>
  ); // prettier-ignore
}

export function Continue({
  rows,
  onRead,
}: {
  rows: LearnReadingRow[];
  onRead: (id: string) => void;
}) {
  return (
    <Shelf label="Continue reading">
      {rows.slice(0, 12).map((r) => (
        <li key={r.book.id} className="flex w-[min(21rem,82vw)]">
          <Press onClick={() => onRead(r.book.id)} className="flex flex-row items-center gap-4 p-3" style={paletteVars(paletteOf(r.book))} data-testid="book-continue">
            <span className="w-16 shrink-0"><Cover book={r.book} sizes="70px" /></span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 break-words text-label text-text">{shortTitle(r.book.title)}</span>
              <span className="line-clamp-1 text-meta font-normal text-text-muted">{byline(r.book)}</span>
              <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-raised"><span className="lh-line block h-full rounded-full" style={{ width: `${Math.max(2, r.percent)}%` }} /></span>
              <span className="mt-1 block text-meta font-normal text-text-muted">{r.percent}% read</span>
            </span>
          </Press>
        </li>
      ))}
    </Shelf>
  ); // prettier-ignore
}

// ─── one book ───────────────────────────────────────────────────────────────

export function BookPage({ id, onBack }: { id: string; onBack: () => void }) {
  const { call } = useMine();
  const { read, books, genre, lang, age, mine: openMine } = useReading();
  const at = encodeURIComponent(id);
  const { data: b, error, again } = useAsk<BookFull>(`books/${at}`);
  const mine = useAsk<{ row: LearnReadingRow | null }>(`library/${at}`);
  const first = b?.genres[0];
  const more = useAsk<LearnBookList>(
    first ? `books${query({ genre: first, lang: b!.lang })}` : null,
  );
  const [oops, setOops] = React.useState('');
  const [listing, setListing] = React.useState(false);
  const row = mine.data?.row;
  const back = <Button size="sm" variant="ghost" onClick={onBack} className="-ml-2 text-inherit hover:bg-current/10 hover:text-inherit"><ArrowLeft aria-hidden /> Back</Button>; // prettier-ignore
  if (!b)
    return (
      <div className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6" data-testid="learn-page-books">
        {back}
        {!call ? <SignIn what="the library" /> : error ? <StateView state="error" title="This book could not be opened" description={error} action={<Button onClick={again}>Try again</Button>} /> : <Waiting className="h-96" />}
      </div>
    ); // prettier-ignore
  const shelve = (p: { saved?: boolean; favourite?: boolean; done?: boolean }) =>
    call?.('PATCH', `/v1/learning/library/${at}`, p).then(
      () => mine.again(),
      (e: Error) => setOops(e.message),
    );
  const here = b.rules.read === 'here';
  const licence = LEARN_LICENCES[b.licence];
  const look = learnCover(b);
  // Library catalogues list what a book is about; other books come with a description.
  const topics = b.text.startsWith('About: ') ? b.text.slice(7).replace(/\.$/, '').split('; ').slice(0, 8) : []; // prettier-ignore
  const facts: [string, React.ReactNode][] = [
    ['Licence', licence.url ? <Out href={licence.url}>{licence.name}</Out> : licence.name],
    ['Source', b.source.url ? <Out key="s" href={b.source.url}>{b.source.name}</Out> : b.source.name],
    ...(b.holder ? [['Rights holder', b.holder] as [string, string]] : []),
    ...(b.publisher && b.publisher !== b.source.name ? [['Publisher', b.publisher] as [string, string]] : []),
    ...(b.year ? [[here ? 'This edition' : 'Published', String(b.year)] as [string, string]] : []),
    ['Language', <button key="l" type="button" onClick={() => books({ lang: b.lang })} className="underline underline-offset-2"><span lang={b.lang}>{lang(b.lang)[0]}</span></button>],
    ...(b.country ? [['Country of origin', countryName(b.country)] as [string, string]] : []),
    ...(b.edition ? [['Edition', b.edition] as [string, string]] : []),
    ...(b.isbn ? [['ISBN', b.isbn] as [string, string]] : []),
    ['For', age(b.age)],
    ...(b.rating === 'all' ? [] : [['Rating', LEARN_RATINGS[b.rating]] as [string, string]]),
    ...(b.level ? [['Reading level', LEARN_READING[b.level]] as [string, string]] : []),
    ...(b.form === 'pages' ? [['Length', `${b.parts} pages`] as [string, string]] : b.words ? [['Length', `${learnNumber(b.words)} words, about ${long(b.words)}`] as [string, string]] : []),
    ['Availability', here ? 'Free to read here' : `Free on ${b.source.name}`],
  ]; // prettier-ignore
  const others = (more.data?.items ?? []).filter((x) => x.id !== b.id).slice(0, 14);
  return (
    <div className="lh-page pb-14" data-testid="learn-page-books" style={{ ...paletteVars(paletteOf(b)) }}>
      <header style={toneVars(look.tone, look.scene)} className="relative isolate overflow-hidden bg-[var(--cv-d)] text-white">
        <span aria-hidden className="cv-scene -z-20 scale-110 blur-[3px]" />
        <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/75 to-black/45 max-md:bg-black/75" />
        <div className="mx-auto max-w-7xl px-4 pb-9 pt-4 md:px-6 md:pb-12">
          {back}
          <div className="mt-4 grid items-center gap-8 md:grid-cols-[17rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-14">
            <div className="cv-tilt mx-auto w-52 md:w-full"><Cover book={b} live eager sizes="320px" /></div>
            <div className="min-w-0 max-md:text-center">
              <h1 lang={b.lang} className="break-words font-display text-[1.8rem] font-extrabold leading-[1.14] md:text-[2.6rem]">{b.title.length > 90 ? shortTitle(b.title) : b.title}</h1>
              {b.subtitle ? <p className="mt-1 text-body text-white/90">{b.subtitle}</p> : null}
              <p className="mt-2 text-h3 font-normal text-white/90">{byline(b) || b.source.name}</p>
              <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-label font-normal text-white/90 max-md:justify-center">
                <span>{genre(b.genres[0]!)}</span>
                {b.words && b.form === 'text' ? <span className="flex items-center gap-1.5"><Clock aria-hidden className="size-4" /> {long(b.words)} to read</span> : null}
                {b.form === 'pages' ? <span>{b.parts} pages</span> : null}
                {b.form === 'text' && b.contents.length > 1 ? <span>{b.contents.length} chapters</span> : null}
                <span lang={b.lang}>{lang(b.lang)[0]}</span>
              </p>
              {row?.openedAt && here ? (
                <div className="mt-5 max-w-sm max-md:mx-auto">
                  <span className="block h-1.5 overflow-hidden rounded-full bg-white/25"><span className="block h-full rounded-full bg-white" style={{ width: `${row.percent}%` }} /></span>
                  <p className="mt-1 text-meta font-normal text-white/90">{row.done ? 'You have finished it' : `${row.percent}% read`}</p>
                </div>
              ) : null}
              <div className="mt-6 flex flex-wrap gap-2 max-md:justify-center">
                {here ? (
                  <Button size="lg" onClick={() => read(b.id)} data-testid="book-read" className="bg-white text-black hover:bg-white/90">
                    <BookOpen aria-hidden /> {row?.openedAt && !row.done ? 'Continue reading' : row?.done ? 'Read again' : 'Read now'}
                  </Button>
                ) : (
                  <Button size="lg" asChild className="bg-white text-black hover:bg-white/90">
                    <a href={b.source.url} target="_blank" rel="noopener noreferrer" data-testid="book-there" onClick={() => void call?.('POST', `/v1/learning/library/${at}/progress`, { part: 0, at: 0 }).then(mine.again, () => undefined)}>
                      <ExternalLink aria-hidden /> Read on {b.source.name}
                    </a>
                  </Button>
                )}
                <Toggle on={!!row?.saved} onClick={() => shelve({ saved: !row?.saved })} icon={<BookMarked aria-hidden />} yes="In My Library" no="Save to My Library" />
                <Toggle on={!!row?.favourite} onClick={() => shelve({ favourite: !row?.favourite })} icon={<Heart aria-hidden />} yes="Favourite" no="Favourite" />
                <Toggle on={!!row?.done} onClick={() => shelve({ done: !row?.done })} icon={<CheckCheck aria-hidden />} yes="Finished" no="Mark as finished" />
                <Button size="lg" variant="ghost" aria-expanded={listing} onClick={() => setListing(!listing)} className="border border-white/35 text-white hover:bg-white/15 hover:text-white"><FolderPlus aria-hidden /> Lists</Button>
              </div>
            </div>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl space-y-12 px-4 pt-8 md:px-6">
        {oops ? <p role="alert" className="text-label text-danger">{oops}</p> : null}
        {listing ? <ListPicker kind="book" item={b.id} onSaid={(x) => setOops(x)} quiet /> : null}
        <div className="grid items-start gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-10">
            {topics.length ? (
              <section>
                <h2 className="text-h3 text-text">What you will find in it</h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {topics.map((t) => <li key={t}><button type="button" onClick={() => books({ q: t })} className="min-h-9 rounded-full border border-border px-3.5 text-left text-label font-normal text-text hover:border-border-strong">{t}</button></li>)}
                </ul>
              </section>
            ) : b.text ? (
              <section>
                <h2 className="text-h3 text-text">What it is about</h2>
                <p lang={b.lang} className="mt-2 max-w-prose break-words text-body leading-relaxed text-text">{b.text}</p>
              </section>
            ) : null}
            {b.form === 'text' && b.contents.length > 1 ? (
              <section>
                <h2 className="text-h3 text-text">Contents</h2>
                <ol className="mt-2 max-h-[27rem] divide-y divide-border overflow-y-auto pr-2" data-testid="book-contents">
                  {b.contents.map((c) => (
                    <li key={c.n}>
                      <button type="button" onClick={() => read(b.id, c.n)} className="flex min-h-11 w-full items-center gap-4 py-2 text-left text-label font-normal text-text hover:text-[var(--lh-accent)]">
                        <span className="w-7 shrink-0 text-right tabular-nums text-text-muted">{c.n + 1}</span>
                        <span className="min-w-0 flex-1 break-words">{c.title}</span>
                        <span className="shrink-0 text-meta font-normal text-text-muted">{long(c.words)}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </div>
          <aside className="space-y-5">
            <dl className="divide-y divide-border border-y border-border">
              {facts.map(([k, v]) => (
                <div key={k} className="flex flex-wrap justify-between gap-x-4 py-2.5 text-label">
                  <dt className="font-normal text-text-muted">{k}</dt>
                  <dd className="min-w-0 break-words text-right text-text">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="text-meta font-normal text-text-muted" data-testid="book-rules">
              {b.rules.why}{here && !b.rules.copy ? ' Copying, printing and downloading are switched off in our reader.' : ''}{b.cover ? '' : ' The cover is our own artwork, not the publisher’s.'}
            </p>
            {b.credit ? <p className="break-words text-meta font-normal text-text-muted" data-testid="book-credit">Credit: {b.credit}</p> : null}
            <div className="flex flex-wrap gap-2">
              {b.genres.map((g) => <button key={g} type="button" onClick={() => books({ genre: g })} className="lh-soft lh-text min-h-9 rounded-full px-3.5 text-label">{genre(g)}</button>)}
              {b.authors.slice(0, 4).map((a) => <button key={a} type="button" onClick={() => books({ author: a })} className="min-h-9 rounded-full border border-border px-3.5 text-left text-label text-text hover:border-border-strong">More by {a}</button>)}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => openMine('books')}><LibraryBig aria-hidden /> My books</Button>
              <ReportButton about={b.title.slice(0, 100)} item={`book:${b.id}`} label="Report this book" />
            </div>
          </aside>
        </div>
        {others.length > 3 ? <Section title={`More in ${genre(b.genres[0]!)}`}><BookRow label="More like this" list={others} /></Section> : null}
      </div>
    </div>
  ); // prettier-ignore
}
const Toggle = ({ on, onClick, icon, yes, no }: { on: boolean; onClick: () => void; icon: React.ReactNode; yes: string; no: string }) => (
  <Button size="lg" variant="ghost" aria-pressed={on} onClick={onClick} className={cn('border border-white/35 text-white hover:bg-white/15 hover:text-white', on && 'bg-white/20 [&_svg]:fill-current')}>
    {icon} {on ? yes : no}
  </Button>
); // prettier-ignore

/** Every book of one collection. */
export function CollectionPage({ id }: { id: string }) {
  const { data: c, error, again } = useAsk<LearnShelves['collections'][number]>(`books/collections/${id}`); // prettier-ignore
  if (error)
    return <StateView state="error" title="This collection is not here" description={error} action={<Button onClick={again}>Try again</Button>} />; // prettier-ignore
  return (
    <div className="lh-page mx-auto w-full max-w-7xl space-y-9 px-4 pb-14 pt-5 md:px-6" data-testid="learn-page-collection">
      {c ? <BookWindow books={c.books} title={c.name} text={`${c.text ? `${c.text}. ` : ''}${learnNumber(c.n)} ${c.n === 1 ? 'book' : 'books'}.`} /> : <Waiting className="h-80" />}
      <ul className={GRID}>{c ? c.books.map((b) => <li key={b.id} className="min-w-0"><BookCard book={b} /></li>) : <Waiting n={6} className="aspect-[2/3]" />}</ul>
    </div>
  ); // prettier-ignore
}

// ─── my library ─────────────────────────────────────────────────────────────

const SHELVES = {
  reading: 'Reading now',
  saved: 'Saved',
  favourite: 'Favourites',
  done: 'Finished',
  marks: 'Bookmarks',
  history: 'History',
} as const;
type ShelfId = keyof typeof SHELVES;
const EMPTY: Record<ShelfId, string> = {
  reading: 'You are not in the middle of a book.',
  saved: 'Press Save on a book to keep it for later.',
  favourite: 'Press the heart on a book you love.',
  done: 'Books you finish stand here.',
  marks: 'In the reader, press the bookmark to keep a place.',
  history: 'Books you open stand here. Only you can see this.',
};
/** Reading now, saved, favourites, finished, bookmarks: a tab of My Reading. */
export function MyBooks() {
  const { call } = useMine();
  const { read: onRead, book: onBook, books } = useReading();
  const onBooks = () => books();
  const { data: rows, error, again } = useAsk<LearnReadingRow[]>('library');
  const [shelf, setShelf] = React.useState<ShelfId>('reading');
  const [oops, setOops] = React.useState('');
  const all = rows ?? [];
  const on: Record<ShelfId, LearnReadingRow[]> = {
    reading: reading(rows),
    saved: all.filter((r) => r.saved),
    favourite: all.filter((r) => r.favourite),
    done: all.filter((r) => r.done),
    marks: all.filter((r) => r.marks.length),
    history: all.filter((r) => r.openedAt).sort((a, b) => b.openedAt!.localeCompare(a.openedAt!)),
  };
  const act = (method: string, path: string) =>
    void call?.(method, `/v1/learning/library${path}`).then(again, (e: Error) =>
      setOops(e.message),
    );
  const list = on[shelf];
  return (
    <div className="space-y-6">
      {!call ? (
        <SignIn what="your library" />
      ) : error ? (
        <StateView state="error" title="Your library could not be loaded" description={error} action={<Button onClick={again}>Try again</Button>} />
      ) : (
        <>
          <Tabs label="Shelves" value={shelf} onChange={setShelf} tabs={(Object.keys(SHELVES) as ShelfId[]).map((id) => ({ id, label: `${SHELVES[id]}${rows ? ` (${on[id].length})` : ''}` }))} />
          {oops ? <p role="alert" className="text-label text-danger">{oops}</p> : null}
          {!rows ? (
            <Waiting className="h-60" />
          ) : !list.length ? (
            <StateView state="empty" title="Nothing on this shelf yet" description={EMPTY[shelf]} action={<Button onClick={onBooks}>Find a book</Button>} />
          ) : shelf === 'marks' ? (
            <ul className="space-y-4" data-testid="library-marks">
              {list.map((r) => (
                <li key={r.book.id} className="lh-card p-4">
                  <h2 className="break-words text-label text-text">{r.book.title}</h2>
                  <ul className="mt-2 divide-y divide-border">
                    {r.marks.map((m) => (
                      <li key={m.id} className="flex items-center gap-2">
                        <button type="button" onClick={() => onRead(r.book.id, m.part, m.at)} className="min-h-11 min-w-0 flex-1 py-2 text-left text-label font-normal text-text hover:text-[var(--lh-accent)]">
                          <span className="block text-meta text-text-muted">{r.book.form === 'pages' ? 'Page' : 'Chapter'} {m.part + 1}, {newsTime(m.on)}</span>
                          <span className="line-clamp-2 break-words">{m.text ? `“${m.text}…”` : 'Bookmark'}</span>
                        </button>
                        <Button size="icon" variant="ghost" aria-label="Remove this bookmark" onClick={() => act('DELETE', `/${encodeURIComponent(r.book.id)}/marks/${m.id}`)}><Trash2 aria-hidden /></Button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : (
            <>
              {shelf === 'history' ? (
                <div className="flex justify-end">
                  <Button size="sm" variant="ghost" onClick={() => act('DELETE', '')}><History aria-hidden /> Clear history</Button>
                </div>
              ) : null}
              <ul className={GRID} data-testid="library-list">
                {list.map((r) => (
                  <li key={r.book.id} className="min-w-0">
                    <BookCard book={r.book} percent={r.openedAt && r.book.parts ? r.percent : undefined} note={shelf === 'history' ? `Opened ${newsTime(r.openedAt!).toLowerCase()}` : undefined} onOpen={shelf === 'reading' ? (id) => onRead(id) : onBook} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  ); // prettier-ignore
}
