'use client';
import * as React from 'react';
import { ArrowLeft, BookOpen, History, Search } from 'lucide-react';
import {
  LEARN_INKS,
  LEARN_NOTE_PAGE,
  LEARN_SCOPES,
  learnNumber,
  type LearnDesk,
  type LearnInk,
  type LearnList,
  type LearnNote,
  type LearnNotePage,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { query, useAsk, useSettled } from './ask';
import { BookRow, Continue, MyBooks } from './books';
import { countryName } from './follow';
import { Count, Section, Tabs, Waiting } from './kit';
import { ListShelf } from './lists';
import { INK_LIST, NoteSheet, type Notes } from './marking';
import { useMine } from './me';
import { MineButton, More, SignIn } from './news';
import { useReading } from './reading';
import { SELECT } from './shelves';
import { newsTime } from './story';

/** My Reading (docs/learning-hub.md → My Reading): everything of one's own, seen by nobody else. */
export const MINE_TABS = {
  all: 'Overview',
  books: 'My e-books',
  marks: 'Highlights',
  notes: 'Notes',
  notebooks: 'Notebooks',
  lists: 'Reading lists',
  history: 'History',
} as const;
export type MineTab = keyof typeof MINE_TABS;

export function MyReadingPage({ tab: first = 'all' }: { tab?: string }) {
  const { call } = useMine();
  const [tab, setTab] = React.useState<MineTab>(first in MINE_TABS ? (first as MineTab) : 'all');
  const [book, setBook] = React.useState<LearnList | null>(null);
  const { data: d, error, again } = useAsk<LearnDesk>('desk');
  if (!call) return <SignIn what="your reading" />;
  if (error) return <StateView state="error" title="Your reading could not be loaded" description={error} action={<Button onClick={again}>Try again</Button>} />; // prettier-ignore
  const go = (t: MineTab) => {
    setBook(null);
    setTab(t);
  };
  return (
    <div className="lh-page mx-auto w-full max-w-7xl space-y-8 px-4 pb-14 pt-6 md:px-6" data-testid="my-reading">
      <header>
        <h1 className="font-display text-[2.1rem] font-extrabold leading-tight text-text md:text-[2.75rem]">My Reading</h1>
        <p className="text-label font-normal text-text-muted">The same on all your devices. Nobody else can see it, administrators included.</p>
      </header>
      <Tabs label="My Reading" value={tab} onChange={go} tabs={(Object.keys(MINE_TABS) as MineTab[]).map((id) => ({ id, label: MINE_TABS[id] }))} />
      {tab === 'notes' || tab === 'marks' ? <NoteDesk key={tab} only={tab} />
        : tab === 'books' ? <MyBooks />
        : tab === 'lists' ? <ListShelf kind="list" onNotebook={() => undefined} />
        : tab === 'notebooks' ? (
          book ? (
            <div className="space-y-4">
              <div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={() => setBook(null)}><ArrowLeft aria-hidden /> All notebooks</Button><h2 className="text-h3 text-text">{book.name}</h2></div>
              <NoteDesk notebook={book.id} />
            </div>
          ) : <ListShelf kind="notebook" onNotebook={setBook} />
        )
        : !d ? <Waiting className="h-80" />
        : tab === 'history' ? <Past d={d} again={again} />
        : <Overview d={d} go={go} />}
    </div>
  ); // prettier-ignore
}
const Nothing = ({ text }: { text: string }) => <p className="py-6 text-body text-text-muted">{text}</p>; // prettier-ignore

function Overview({ d, go }: { d: LearnDesk; go: (t: MineTab) => void }) {
  const { read, news, books, cat, genre } = useReading();
  const t = d.tally;
  const numbers: [string, number, MineTab][] = [
    ['books finished', t.booksDone, 'books'],
    ['words read', t.words, 'history'],
    ['highlights', t.marks, 'marks'],
    ['notes', t.notes, 'notes'],
    ['saved', t.saved, 'books'],
  ];
  const f = d.follow;
  const follows = f.cats.length + f.countries.length + f.topics.length + f.genres.length;
  const chip = 'min-h-9 rounded-full border border-border px-3.5 text-label font-normal text-text hover:border-border-strong'; // prettier-ignore
  return (
    <div className="space-y-12">
      <dl className="grid grid-cols-3 gap-y-5 border-y border-border py-5 lg:grid-cols-5" data-testid="reading-tally">
        {numbers.map(([label, n, to]) => (
          <div key={label} className="flex flex-col-reverse px-2 text-center">
            <dt><button type="button" onClick={() => go(to)} className="min-h-8 text-meta font-normal text-text-muted underline-offset-4 hover:underline">{label}</button></dt>
            <dd className="font-display text-[1.8rem] font-extrabold leading-none tabular-nums text-text"><Count value={n} show={(x) => learnNumber(Math.round(x))} /></dd>
          </div>
        ))}
      </dl>
      {d.going.length ? (
        <Section title="Continue reading" data-testid="desk-continue">
          <Continue rows={d.going} onRead={(id) => read(id)} />
        </Section>
      ) : null}
      {d.savedBooks.length ? <Section title="My saved e-books" action={<More onClick={() => go('books')} />}><BookRow label="My saved e-books" list={d.savedBooks.map((r) => r.book)} /></Section> : null}
      <div className="grid gap-x-12 gap-y-12 lg:grid-cols-2">
        <Section title="My highlights" action={d.marks.length ? <More onClick={() => go('marks')} /> : undefined}>
          {d.marks.length ? <ul className="space-y-1">{d.marks.slice(0, 4).map((n) => <NoteLine key={n.id} n={n} />)}</ul> : <Nothing text="Mark words in a book, and pick a colour." />}
        </Section>
        <Section title="My notes" action={d.notes.length ? <More onClick={() => go('notes')} /> : undefined}>
          {d.notes.length ? <ul className="space-y-1">{d.notes.slice(0, 4).map((n) => <NoteLine key={n.id} n={n} />)}</ul> : <Nothing text="Write a note on words, a page, a chapter or a whole book." />}
        </Section>
      </div>
      <Section title="What I follow" text={follows ? 'Your front page and recommendations start from these' : 'Pick categories, countries, topics and kinds of books, and the front page becomes yours'} action={<MineButton />} data-testid="desk-follow">
        <div className="flex flex-wrap gap-2">
          {f.cats.map((c) => <button key={c} type="button" onClick={() => news({ cat: c })} className={chip}>{cat(c)}</button>)}
          {f.countries.map((c) => <button key={c} type="button" onClick={() => news({ country: c })} className={chip}>{countryName(c)}</button>)}
          {f.topics.map((x) => <button key={x} type="button" onClick={() => news({ q: x })} className={chip}>{x}</button>)}
          {f.genres.map((g) => <button key={g} type="button" onClick={() => books({ genre: g })} className={chip}>{genre(g)}</button>)}
        </div>
      </Section>
      {d.history.length ? <Section title="Recently viewed" action={<More onClick={() => go('history')} />}><Rows list={d.history.slice(0, 6)} /></Section> : null}
    </div>
  ); // prettier-ignore
}

function Rows({ list }: { list: LearnDesk['history'] }) {
  const { book } = useReading();
  return (
    <ul className="divide-y divide-border" data-testid="reading-history">
      {list.map((h) => (
        <li key={`${h.kind}${h.id}`}>
          <button type="button" onClick={() => book(h.id)} className="flex min-h-12 w-full items-center gap-4 rounded-lg py-2 text-left hover:bg-surface-raised">
            <BookOpen aria-hidden className="size-5 shrink-0 text-text-muted" />
            <span className="min-w-0 flex-1 truncate text-label font-normal text-text">{h.title}</span>
            <span className="shrink-0 text-meta font-normal tabular-nums text-text-muted">{h.percent}% · {newsTime(h.at)}</span>
          </button>
        </li>
      ))}
    </ul>
  ); // prettier-ignore
}
function Past({ d, again }: { d: LearnDesk; again: () => void }) {
  const { call } = useMine();
  const [sure, setSure] = React.useState(false);
  const [oops, setOops] = React.useState('');
  if (!d.history.length) return <Nothing text="Books you open stand here." />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {sure ? <span className="text-label font-normal text-text">Your places in books you did not save go too.</span> : null}
        <Button size="sm" variant={sure ? 'danger' : 'ghost'} onClick={() => (sure ? void call!('DELETE', '/v1/learning/library').then(() => { setSure(false); again(); }, (e: Error) => setOops(e.message)) : setSure(true))}><History aria-hidden /> {sure ? 'Yes, clear it' : 'Clear history'}</Button>
        {sure ? <Button size="sm" variant="ghost" onClick={() => setSure(false)}>Keep it</Button> : null}
      </div>
      {oops ? <p role="alert" className="text-label text-danger">{oops}</p> : null}
      <Rows list={d.history} />
    </div>
  ); // prettier-ignore
}

/** One highlight or note; a press opens the text at that place. */
function NoteLine({ n, onEdit }: { n: LearnNote; onEdit?: () => void }) {
  const { read } = useReading();
  const open = () => read(n.item, n.part, 0, n.from);
  return (
    <li className="flex items-start gap-1">
      <button type="button" onClick={open} data-testid="note-line" className="min-w-0 flex-1 rounded-xl p-3 text-left hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-ring">
        {n.quote && n.scope === 'words' ? <span className="line-clamp-3 text-body leading-relaxed text-text"><mark data-ink={n.ink ?? 'yellow'}>{n.quote}</mark></span> : null}
        {n.text ? <span className="mt-1.5 line-clamp-6 block whitespace-pre-line break-words text-body text-text">{n.text}</span> : null}
        <span className="mt-1.5 block text-meta font-normal text-text-muted">{n.title}{n.scope !== 'all' && n.partTitle ? `, ${n.partTitle}` : ''}{n.scope === 'words' ? '' : ` · ${LEARN_SCOPES[n.scope].toLowerCase()}`} · {newsTime(n.changedAt)}</span>
      </button>
      {onEdit ? <Button size="sm" variant="ghost" onClick={onEdit} aria-label={`Edit: ${(n.text || n.quote).slice(0, 40)}`}>Edit</Button> : null}
    </li>
  ); // prettier-ignore
}
/** The sheet of the reader needs notes to work on, also without a text around it. */
export function useDeskNotes(again: () => void): Notes {
  const { call } = useMine();
  const lists = useAsk<LearnList[]>('lists');
  return {
    list: [],
    ready: true,
    notebooks: (lists.data ?? []).filter((l) => l.kind === 'notebook'),
    add: () => Promise.reject(new Error('Open the text first')),
    edit: async (id, p) => {
      const n = await call!<LearnNote>('PATCH', `/v1/learning/notes/${id}`, p);
      again();
      return n;
    },
    remove: async (id) => {
      await call!('DELETE', `/v1/learning/notes/${id}`);
      again();
    },
    addNotebook: async (name) => {
      const l = await call!<LearnList>('POST', '/v1/learning/lists', { kind: 'notebook', name });
      lists.again();
      return l;
    },
  };
}
function NoteDesk({ only, notebook }: { only?: 'marks' | 'notes'; notebook?: string }) {
  const [word, setWord] = React.useState('');
  const [ink, setInk] = React.useState<LearnInk | ''>('');
  const [page, setPage] = React.useState(0);
  const [edit, setEdit] = React.useState<LearnNote | null>(null);
  const [said, setSaid] = React.useState('');
  const q = useSettled(word.trim());
  React.useEffect(() => setPage(0), [q, ink]);
  const { data, error, stale, again } = useAsk<LearnNotePage>(`notes${query({ only, book: notebook, q, ink, page })}`); // prettier-ignore
  const notes = useDeskNotes(again);
  const pages = Math.ceil((data?.total ?? 0) / LEARN_NOTE_PAGE);
  return (
    <div className="space-y-4" data-testid="note-desk">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-56">
          <span className="sr-only">Search your notes</span>
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
          <input type="search" value={word} maxLength={80} onChange={(e) => setWord(e.target.value)} placeholder="Search your words and theirs" data-testid="note-search" className="h-10 w-full rounded-full border border-input-border bg-input pl-9 pr-4 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        </label>
        <select aria-label="Colour" value={ink} onChange={(e) => setInk(e.target.value as LearnInk)} className={cn(SELECT, 'h-10')}><option value="">All colours</option>{INK_LIST.map((i) => <option key={i} value={i}>{LEARN_INKS[i]}</option>)}</select>
      </div>
      {error ? <p role="alert" className="text-label text-danger">{error}</p> : null}
      <p role="status" className="text-meta font-normal text-text-muted">{said}</p>
      {!data ? <Waiting className="h-60" /> : data.items.length ? (
        <ul aria-busy={stale} className={cn('grid gap-x-8 gap-y-2 lg:grid-cols-2', stale && 'opacity-60')}>{data.items.map((n) => <NoteLine key={n.id} n={n} onEdit={() => setEdit(n)} />)}</ul>
      ) : <Nothing text={q || ink ? 'Nothing found. Try other words.' : only === 'marks' ? 'Mark words in a book and pick a colour. They all come together here.' : 'No notes yet. In a book, press the notebook button.'} />}
      {pages > 1 ? (
        <nav aria-label="Pages of your notes" className="flex items-center justify-center gap-3">
          <Button variant="secondary" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-label text-text">Page {page + 1} of {pages}</span>
          <Button variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </nav>
      ) : null}
      {edit ? <div className="fixed inset-0 z-50"><NoteSheet draft={{ note: edit }} notes={notes} onClose={() => setEdit(null)} onSaid={setSaid} /></div> : null}
    </div>
  ); // prettier-ignore
}
