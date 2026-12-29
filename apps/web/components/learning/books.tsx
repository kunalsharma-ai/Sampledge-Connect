'use client';
import * as React from 'react';
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CheckCheck,
  ExternalLink,
  Heart,
  History,
  LibraryBig,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  LEARN_AGES,
  LEARN_BOOK_PAGE,
  LEARN_GENRES,
  LEARN_HOME,
  LEARN_LANGS,
  LEARN_LICENCES,
  LEARN_READING,
  learnNumber,
  learnRtl,
  type LearnBook,
  type LearnBookList,
  type LearnBookPage as BookFull,
  type LearnBookStart,
  type LearnGenre,
  type LearnPaletteId,
  type LearnReadingRow,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { query, useAsk, useSettled } from './ask';
import { Backdrop, LearnPage, Press, Reveal, Section, Shelf, Tabs, Waiting, paletteVars, useKit } from './kit'; // prettier-ignore
import { Out, ReportButton } from './library';
import { useMine } from './me';
import { Pick, SignIn, newsTime } from './news';
import { SELECT } from './shelves';

/** Free E-Book Library (docs/learning-hub.md → Books): finding a book, its page and one's own shelves. */
const GENRE_LOOK: Record<LearnGenre, LearnPaletteId> = {
  classics: 'bronze', fiction: 'violet', mystery: 'midnight', adventure: 'saffron', fantasy: 'cosmos',
  poetry: 'rose', children: 'candy', biography: 'amber', history: 'bronze', geography: 'reef',
  culture: 'coral', philosophy: 'plum', psychology: 'violet', growth: 'sunset', business: 'midnight',
  marketing: 'coral', finance: 'mint', technology: 'electric', ai: 'electric', engineering: 'amber',
  science: 'ocean', maths: 'teal', health: 'rose', environment: 'forest', politics: 'bronze',
  education: 'teal', language: 'sky', reference: 'midnight', arts: 'plum', hobbies: 'saffron',
}; // prettier-ignore
const PATTERNS = ['rays', 'dots', 'grid', 'waves', 'arcs', 'leaves'] as const;
const sum = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
export const byline = (b: Pick<LearnBook, 'authors'>) =>
  b.authors.length > 2 ? `${b.authors[0]} and others` : b.authors.join(' and ');
/** 230 words a minute. */
const long = (words: number) => {
  const min = Math.max(1, Math.round(words / 230));
  return min < 60 ? `${min} min` : `${Math.round(min / 60)} h`;
};
const shortTitle = (t: string) => t.split(/[:;]/)[0]!.trim();

/** A drawn cover in the colours of its genre: no picture is taken from anywhere. */
export function Cover({ book: b, className }: { book: LearnBook; className?: string }) {
  const title = shortTitle(b.title);
  return (
    <span
      aria-hidden
      style={paletteVars(GENRE_LOOK[b.genres[0]!])}
      className={cn(
        'lh lh-hero lh-cover flex aspect-[2/3] w-full shrink-0 flex-col justify-between rounded-l-sm rounded-r-xl py-[9%] pl-[14%] pr-[8%] text-left',
        className,
      )}
    >
      <Backdrop kind={PATTERNS[sum(b.id) % PATTERNS.length]!} />
      <span
        lang={b.lang}
        dir={learnRtl(b.lang) ? 'rtl' : 'ltr'}
        className={cn(
          'line-clamp-5 break-words font-serif font-bold leading-tight text-white',
          title.length > 42 ? 'text-[length:9cqw]' : title.length > 18 ? 'text-[length:11cqw]' : 'text-[length:14cqw]', // prettier-ignore
        )}
      >
        {title}
      </span>
      <span className="space-y-[4cqw]">
        <span className="block h-px w-1/3 bg-[var(--lh-bright)]" />
        <span className="line-clamp-2 break-words text-[length:7.5cqw] leading-tight text-white">
          {byline(b)}
        </span>
      </span>
    </span>
  );
}

export function BookCard({
  book: b,
  note,
  percent,
  onOpen,
}: {
  book: LearnBook;
  note?: string;
  percent?: number;
  onOpen: (id: string) => void;
}) {
  // prettier-ignore
  return (
    <button
      type="button"
      onClick={() => onOpen(b.id)}
      style={paletteVars(GENRE_LOOK[b.genres[0]!])}
      className="lh lh-book flex w-full min-w-0 flex-col gap-2.5 rounded-xl p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="book-card"
    >
      <Cover book={b} />
      {percent === undefined ? null : (
        <span className="block h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
          <span className="lh-line block h-full rounded-full" style={{ width: `${percent}%` }} />
        </span>
      )}
      <span className="min-w-0">
        <span lang={b.lang} className="line-clamp-2 break-words text-label text-text">
          {b.title}
        </span>
        <span className="mt-0.5 line-clamp-1 break-words text-meta font-normal text-text-muted">
          {note ?? byline(b)}
        </span>
        <span className="lh-text mt-1 flex items-center gap-1 text-meta">
          {b.parts ? (
            <>
              <BookOpen aria-hidden className="size-3.5 shrink-0" /> Read here, {long(b.words)}
            </>
          ) : (
            <>
              <ExternalLink aria-hidden className="size-3.5 shrink-0" />{' '}
              <span className="truncate">On {b.source.name}</span>
            </>
          )}
        </span>
      </span>
    </button>
  );
}
const Row = ({
  label,
  list,
  onBook,
}: {
  label: string;
  list: LearnBook[];
  onBook: (id: string) => void;
}) =>
  // prettier-ignore
  <Shelf label={label}>
    {list.map((b) => (
      <li key={b.id} className="w-36 md:w-40">
        <BookCard book={b} onOpen={onBook} />
      </li>
    ))}
  </Shelf>;
const GRID = 'grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6';
const reading = (rows: LearnReadingRow[] | null) =>
  (rows ?? []).filter((r) => r.openedAt && !r.done && r.book.parts);

export function BooksPage({
  q: first = '',
  genre: startGenre,
  author: startAuthor,
  onBack,
  onBook,
  onRead,
  onLibrary,
}: {
  q?: string;
  genre?: LearnGenre;
  author?: string;
  onBack: () => void;
  onBook: (id: string) => void;
  onRead: (id: string) => void;
  onLibrary: () => void;
}) {
  // prettier-ignore
  const { call } = useMine();
  const start = useAsk<LearnBookStart>('books/start');
  const mine = useAsk<LearnReadingRow[]>('library');
  const [word, setWord] = React.useState(first);
  const [genre, setGenre] = React.useState<LearnGenre | ''>(startGenre ?? '');
  const [author, setAuthor] = React.useState(startAuthor ?? '');
  const [lang, setLang] = React.useState('');
  const [where, setWhere] = React.useState('');
  const [licence, setLicence] = React.useState('');
  const [age, setAge] = React.useState('');
  const [level, setLevel] = React.useState('');
  const [subject, setSubject] = React.useState('');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [sort, setSort] = React.useState('best');
  const [open, setOpen] = React.useState(false);
  const [page, setPage] = React.useState(0);
  const q = useSettled(word.trim());
  const about = useSettled(subject.trim());
  const year = (v: string) => (/^-?\d{1,4}$/.test(v) ? v : '');
  const ask = { q, genre, author, lang, read: where, licence, age, level, subject: about, from: year(useSettled(from)), to: year(useSettled(to)), sort }; // prettier-ignore
  const key = JSON.stringify(ask);
  React.useEffect(() => setPage(0), [key]);
  const s = start.data;
  const list = useAsk<LearnBookList>(s?.on ? `books${query({ ...ask, page })}` : null);
  const top = React.useRef<HTMLDivElement>(null);
  const plain = !Object.entries(ask).some(([k, v]) => k !== 'sort' && v);
  const pages = Math.ceil((list.data?.total ?? 0) / LEARN_BOOK_PAGE);
  const now = reading(mine.data);
  const clear = () => {
    setWord('');
    setGenre('');
    setAuthor('');
    setLang('');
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
    <LearnPage
      category="books"
      onBack={onBack}
      tools={
        s?.on ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <Button onClick={onLibrary} data-testid="my-library" className="bg-white text-[var(--lh-deep)] hover:bg-white/90">
              <LibraryBig aria-hidden /> My Library
            </Button>
            <p className="text-label font-normal text-white">
              {learnNumber(s.total)} free books: {learnNumber(s.here)} to read here, {learnNumber(s.total - s.here)} on their own sites
            </p>
          </div>
        ) : null
      }
    >
      {!call ? (
        <SignIn what="the library" />
      ) : start.error ? (
        <StateView state="error" title="The library could not be loaded" description={start.error} action={<Button onClick={start.again}>Try again</Button>} />
      ) : s && !s.on ? (
        <StateView state="empty" title="The library is closed right now" />
      ) : (
        <>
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
                <Pick label="Genre" value={genre} onChange={(v) => setGenre(v as LearnGenre)} all="All genres" list={(s?.genres ?? []).map((g) => [g.id, `${LEARN_GENRES[g.id]} (${g.n})`])} />
                <Pick label="Language" value={lang} onChange={setLang} all="All languages" list={(s?.langs ?? []).map((l) => [l.id, `${LEARN_LANGS[l.id][0]} (${l.n})`])} />
                <Pick label="Where to read" value={where} onChange={setWhere} all="Everywhere" list={[['here', 'In our reader'], ['there', 'On the source’s site']]} />
                <Pick label="Licence" value={licence} onChange={setLicence} all="All licences" list={Object.entries(LEARN_LICENCES).map(([id, l]) => [id, l.name])} />
                <Pick label="For whom" value={age} onChange={setAge} all="Everybody" list={Object.entries(LEARN_AGES)} />
                <Pick label="Reading level" value={level} onChange={setLevel} all="All levels" list={Object.entries(LEARN_READING)} />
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
            <div className="space-y-9">
              {now.length ? (
                <Section title="Continue reading"><Continue rows={now} onRead={onRead} /></Section>
              ) : null}
              {s?.featured.length ? (
                <Section title="Editor’s picks" text="Chosen by hand, a good place to begin"><Row label="Editor’s picks" list={s.featured} onBook={onBook} /></Section>
              ) : s ? null : <Waiting className="h-64" />}
              {s?.genres.length ? (
                <Section title="Find your genre">
                  <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5" data-testid="book-genres">
                    {s.genres.map((g, i) => (
                      <Reveal as="li" key={g.id} i={i % 5} className="flex">
                        <button type="button" onClick={() => { setGenre(g.id); top.current?.scrollIntoView({ block: 'start' }); }} style={paletteVars(GENRE_LOOK[g.id])} className="lh lh-hero lh-press flex min-h-20 w-full flex-col justify-end rounded-2xl p-3.5">
                          <Backdrop kind={PATTERNS[i % PATTERNS.length]!} />
                          <span className="break-words text-label leading-tight text-white">{LEARN_GENRES[g.id]}</span>
                          <span className="text-meta font-normal text-white/90">{learnNumber(g.n)} {g.n === 1 ? 'book' : 'books'}</span>
                        </button>
                      </Reveal>
                    ))}
                  </ul>
                </Section>
              ) : null}
              {s?.mostRead.length ? (
                <Section title="Most read here" text="By how many people opened them"><Row label="Most read here" list={s.mostRead} onBook={onBook} /></Section>
              ) : null}
              {s?.fresh.length ? (
                <Section title="Recently added"><Row label="Recently added" list={s.fresh} onBook={onBook} /></Section>
              ) : null}
            </div>
          ) : null}

          <div ref={top} className="scroll-mt-4">
            <Section
              title={genre ? LEARN_GENRES[genre] : plain ? 'All books' : 'Found for you'}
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
                    {list.data.items.map((b) => <li key={b.id} className="min-w-0"><BookCard book={b} onOpen={onBook} /></li>)}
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
    </LearnPage>
  ); // prettier-ignore
}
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

function Continue({ rows, onRead }: { rows: LearnReadingRow[]; onRead: (id: string) => void }) {
  return (
    <Shelf label="Continue reading">
      {rows.slice(0, 12).map((r) => (
        <li key={r.book.id} className="flex w-[min(21rem,82vw)]">
          <Press onClick={() => onRead(r.book.id)} className="flex flex-row items-center gap-4 p-3" style={paletteVars(GENRE_LOOK[r.book.genres[0]!])} data-testid="book-continue">
            <span className="lh-cover-box w-16 shrink-0"><Cover book={r.book} /></span>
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

export function BookPage({
  id,
  onBack,
  onRead,
  onAuthor,
  onGenre,
  onLibrary,
}: {
  id: string;
  onBack: () => void;
  onRead: (part?: number) => void;
  onAuthor: (name: string) => void;
  onGenre: (g: LearnGenre) => void;
  onLibrary: () => void;
}) {
  // prettier-ignore
  const { call } = useMine();
  const at = encodeURIComponent(id);
  const { data: b, error, again } = useAsk<BookFull>(`books/${at}`);
  const mine = useAsk<{ row: LearnReadingRow | null }>(`library/${at}`);
  const [oops, setOops] = React.useState('');
  const row = mine.data?.row;
  if (!b)
    return (
      <LearnPage category="books" title={error ? 'This book is not here' : ' '} text=" " onBack={onBack}>
        {!call ? <SignIn what="the library" /> : error ? <StateView state="error" title="This book could not be opened" description={error} action={<Button onClick={again}>Try again</Button>} /> : <Waiting className="h-80" />}
      </LearnPage>
    ); // prettier-ignore
  const shelve = (p: { saved?: boolean; favourite?: boolean; done?: boolean }) =>
    call?.('PATCH', `/v1/learning/library/${at}`, p).then(
      () => mine.again(),
      (e: Error) => setOops(e.message),
    );
  const here = b.rules.read === 'here';
  const licence = LEARN_LICENCES[b.licence];
  const facts: [string, React.ReactNode][] = [
    ['Licence', licence.url ? <Out href={licence.url}>{licence.name}</Out> : licence.name],
    ['Source', <Out key="s" href={b.source.url}>{b.source.name}</Out>],
    ...(b.publisher && b.publisher !== b.source.name ? [['Publisher', b.publisher] as [string, string]] : []),
    ...(b.year ? [[here ? 'This edition' : 'Published', String(b.year)] as [string, string]] : []),
    ['Language', LEARN_LANGS[b.lang][0]],
    ['For', LEARN_AGES[b.age]],
    ...(b.level ? [['Reading level', LEARN_READING[b.level]] as [string, string]] : []),
    ...(b.words ? [['Length', `${learnNumber(b.words)} words, about ${long(b.words)}`] as [string, string]] : []),
  ]; // prettier-ignore
  return (
    <LearnPage
      category="books"
      title={b.title.length > 90 ? shortTitle(b.title) : b.title}
      text={byline(b) || b.source.name}
      onBack={onBack}
      art={<div className="lh-cover-box mx-auto w-44 lg:w-56"><Cover book={b} className="shadow-2xl" /></div>}
      tools={
        <div className="flex flex-wrap gap-2">
          {here ? (
            <Button size="lg" onClick={() => onRead()} data-testid="book-read" className="bg-white text-[var(--lh-deep)] hover:bg-white/90">
              <BookOpen aria-hidden /> {row?.openedAt && !row.done ? `Continue, ${row.percent}%` : row?.done ? 'Read again' : 'Start reading'}
            </Button>
          ) : (
            <Button size="lg" asChild className="bg-white text-[var(--lh-deep)] hover:bg-white/90">
              <a href={b.source.url} target="_blank" rel="noopener noreferrer" data-testid="book-there" onClick={() => void call?.('POST', `/v1/learning/library/${at}/progress`, { part: 0, at: 0 }).then(mine.again, () => undefined)}>
                <ExternalLink aria-hidden /> Read on {b.source.name}
              </a>
            </Button>
          )}
          <Toggle on={!!row?.saved} onClick={() => shelve({ saved: !row?.saved })} icon={<BookMarked aria-hidden />} yes="Saved" no="Save" />
          <Toggle on={!!row?.favourite} onClick={() => shelve({ favourite: !row?.favourite })} icon={<Heart aria-hidden />} yes="Favourite" no="Favourite" />
          <Toggle on={!!row?.done} onClick={() => shelve({ done: !row?.done })} icon={<CheckCheck aria-hidden />} yes="Finished" no="Mark as finished" />
        </div>
      }
    >
      {oops ? <p role="alert" className="text-label text-danger">{oops}</p> : null}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          {b.text ? (
            <section className="lh-card p-5">
              <h2 className="text-h3 text-text">What it is about</h2>
              <p lang={here ? 'en' : b.lang} className="mt-2 break-words text-body text-text">{b.text.replace(/^About: /, '')}</p>
            </section>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {b.genres.map((g) => <button key={g} type="button" onClick={() => onGenre(g)} className="lh-soft lh-text min-h-9 rounded-full px-3.5 text-label">{LEARN_GENRES[g]}</button>)}
            {b.authors.slice(0, 4).map((a) => <button key={a} type="button" onClick={() => onAuthor(a)} className="min-h-9 rounded-full border border-border bg-surface px-3.5 text-label text-text hover:border-border-strong">More by {a}</button>)}
          </div>
          {b.contents.length > 1 ? (
            <section className="lh-card p-5">
              <h2 className="text-h3 text-text">Contents</h2>
              <ol className="mt-2 max-h-96 divide-y divide-border overflow-y-auto" data-testid="book-contents">
                {b.contents.map((c) => (
                  <li key={c.n}>
                    <button type="button" onClick={() => onRead(c.n)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-label font-normal text-text hover:text-[var(--lh-accent)]">
                      <span className="w-8 shrink-0 text-right tabular-nums text-text-muted">{c.n + 1}</span>
                      <span className="min-w-0 break-words">{c.title}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </div>
        <aside className="lh-card space-y-4 p-5">
          <dl className="space-y-2.5">
            {facts.map(([k, v]) => (
              <div key={k} className="flex flex-wrap justify-between gap-x-4 text-label">
                <dt className="font-normal text-text-muted">{k}</dt>
                <dd className="min-w-0 break-words text-right text-text">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-border pt-3 text-meta font-normal text-text-muted" data-testid="book-rules">
            {b.rules.why}{here ? ' Copying, printing and downloading are switched off in our reader.' : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={onLibrary}><LibraryBig aria-hidden /> My Library</Button>
            <ReportButton about={b.title.slice(0, 100)} item={`book:${b.id}`} label="Report this book" />
          </div>
        </aside>
      </div>
    </LearnPage>
  ); // prettier-ignore
}
const Toggle = ({ on, onClick, icon, yes, no }: { on: boolean; onClick: () => void; icon: React.ReactNode; yes: string; no: string }) => (
  <Button size="lg" variant="ghost" aria-pressed={on} onClick={onClick} className={cn('border border-white/35 text-white hover:bg-white/15 hover:text-white', on && 'bg-white/20 [&_svg]:fill-current')}>
    {icon} {on ? yes : no}
  </Button>
); // prettier-ignore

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
export function LibraryPage({
  onBack,
  onBook,
  onRead,
  onBooks,
}: {
  onBack: () => void;
  onBook: (id: string) => void;
  onRead: (id: string, part?: number, at?: number) => void;
  onBooks: () => void;
}) {
  // prettier-ignore
  const { call } = useMine();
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
    <LearnPage
      category="books"
      title="My Library"
      text="Your books, places and bookmarks. They follow you to every device, and only you can see them."
      onBack={onBack}
    >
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
                          <span className="block text-meta text-text-muted">Chapter {m.part + 1}, {newsTime(m.on)}</span>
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
    </LearnPage>
  ); // prettier-ignore
}

/** On the first page: go on reading, or start with a pick. */
export function BooksHome({
  onOpen,
  onBook,
  onRead,
}: {
  onOpen: () => void;
  onBook: (id: string) => void;
  onRead: (id: string) => void;
}) {
  // prettier-ignore
  const on = useKit().categories.some((c) => c.id === 'books' && c.on);
  const { call } = useMine();
  const start = useAsk<LearnBookStart>(on ? 'books/start' : null);
  const mine = useAsk<LearnReadingRow[]>(on ? 'library' : null);
  const s = start.data;
  if (!on || !call || start.error || (s && (!s.on || !s.total))) return null;
  const now = reading(mine.data);
  const list = s ? (s.featured.length ? s.featured : s.fresh) : [];
  return (
    <Section
      title={LEARN_HOME.books}
      text={s ? `${learnNumber(s.total)} books, free for everybody` : ' '}
      data-testid="learn-home-books"
      action={
        <Button size="sm" variant="secondary" onClick={onOpen}>
          All books <ArrowRight aria-hidden />
        </Button>
      }
    >
      <div className="space-y-4">
        {now.length ? <Continue rows={now} onRead={onRead} /> : null}
        {s ? (
          <Row label="Books to begin with" list={list} onBook={onBook} />
        ) : (
          <Waiting className="h-64" />
        )}
      </div>
    </Section>
  );
}
