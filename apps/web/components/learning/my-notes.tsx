'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Bookmark, Highlighter, Lock, NotebookPen, Pencil, Plus, Search, StickyNote, Trash2, X } from 'lucide-react'; // prettier-ignore
import {
  LEARN_INKS,
  LEARN_KEPT,
  LEARN_KEPT_PAGE,
  learnNumber,
  type LearnArt,
  type LearnInk,
  type LearnKept,
  type LearnKeptItem,
  type LearnKeptKind,
  type LearnList,
  type LearnNote,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { query, useAsk, useSettled } from './ask';
import { Art, Cover } from './cover';
import { Count, Reveal, Shelf, Tabs, Waiting } from './kit';
import { ListShelf } from './lists';
import { INK_LIST, NoteSheet, cardInk } from './marking';
import { useMine } from './me';
import { useDeskNotes } from './my-reading';
import { SignIn } from './news';
import { useFree } from './notepad';
import { OwnNoteSheet } from './own-note';
import { useReading } from './reading';
import { SELECT } from './shelves';
import { newsTime } from './story';
import './my-notes.css';

/**
 * My Notes (docs/learning-hub.md → My Notes): general notes, and every note, highlight and bookmark from
 * every book on one wall, for their owner alone. A press opens the note, or the book at that place.
 */
type Tab = 'all' | LearnKeptKind | 'notebooks';
const ICON = { own: StickyNote, notes: NotebookPen, marks: Highlighter, bookmarks: Bookmark };
const ONE = { marks: 'Highlight', bookmarks: 'Bookmark' };
const ABOUT = {
  words: 'Note',
  page: 'Note on a page',
  part: 'Note on a chapter',
  all: 'Note on the whole book',
  own: 'General note',
};

export function MyNotesPage({ booksOpen }: { booksOpen: boolean }) {
  const { call } = useMine();
  if (!call) return <SignIn what="your notes" />;
  return <Wall booksOpen={booksOpen} />;
}

function Wall({ booksOpen }: { booksOpen: boolean }) {
  const { call } = useMine();
  const { read, books } = useReading();
  const [tab, setTab] = React.useState<Tab>('all');
  const [word, setWord] = React.useState('');
  const [ink, setInk] = React.useState<LearnInk | ''>('');
  const [item, setItem] = React.useState('');
  const [sort, setSort] = React.useState<'new' | 'old'>('new');
  const [folder, setFolder] = React.useState<LearnList | null>(null);
  const [page, setPage] = React.useState(0);
  const [edit, setEdit] = React.useState<LearnNote | null>(null);
  /** A general note on the screen; 'new' before it has been kept. */
  const [own, setOwn] = React.useState<LearnNote | 'new' | null>(null);
  const [said, setSaid] = React.useState('');
  const top = React.useRef<HTMLDivElement>(null);
  const q = useSettled(word.trim());
  React.useEffect(() => setPage(0), [q, ink, item, sort, folder, tab]);
  const only = tab === 'all' || tab === 'notebooks' ? undefined : tab;
  const { data: d, error, stale, again } = useAsk<LearnKept>(`kept${query({ only, item, ink, book: folder?.id, q, sort, page })}`); // prettier-ignore
  const notes = useDeskNotes(again);
  if (error) return <StateView state="error" title="Your notes could not be loaded" description={error} action={<Button onClick={again}>Try again</Button>} />; // prettier-ignore
  const n = d?.counts ?? { own: 0, notes: 0, marks: 0, bookmarks: 0 };
  const all = n.own + n.notes + n.marks + n.bookmarks;
  const open = (x: LearnKeptItem) =>
    x.is === 'bookmarks'
      ? read(x.mark.item, x.mark.part, x.mark.at)
      : x.note.scope === 'all'
        ? read(x.note.item)
        : read(x.note.item, x.note.part, 0, x.note.from);
  const unmark = (book: string, id: string) =>
    void call!('DELETE', `/v1/learning/library/${encodeURIComponent(book)}/marks/${id}`).then(
      () => {
        setSaid('Bookmark removed');
        again();
      },
      (e: Error) => setSaid(e.message),
    );
  const chosen = d?.books.find((b) => b.book.id === item)?.book;
  const wall = tab !== 'notebooks' || folder;
  const pages = Math.ceil((d?.total ?? 0) / LEARN_KEPT_PAGE);
  const turn = (to: number) => {
    setPage(to);
    top.current?.scrollIntoView({ block: 'start' });
  };
  const tabs: [Tab, string][] = [['all', `Everything ${learnNumber(all)}`], ...(Object.keys(LEARN_KEPT) as LearnKeptKind[]).map((k): [Tab, string] => [k, `${LEARN_KEPT[k]} ${learnNumber(n[k])}`]), ['notebooks', 'Collections']]; // prettier-ignore
  return (
    <div className="lh-page mx-auto w-full max-w-7xl space-y-5 px-4 pb-14 pt-4 md:px-6 md:pt-5" data-testid="my-notes">
      <header className="mn-hero">
        <span aria-hidden className="mn-art"><Art art="chest" sizes="260px" eager /><Art art="quill" sizes="140px" eager /></span>
        <h1 className="font-display text-[2.4rem] font-extrabold leading-none md:text-[3.25rem]">My Notes</h1>
        <p className="mn-lead mt-2 max-w-md text-body text-white">Every line you loved in your books, and every thought of your own.</p>
        <button type="button" onClick={() => setOwn('new')} data-testid="kept-new" className="mn-new mt-5 text-label"><Plus aria-hidden className="size-5" /> New note</button>
        <dl className="mt-5 flex flex-wrap gap-2 md:gap-3">
          {([[n.own + n.notes, 'Notes'], [n.marks, 'Highlights'], [n.bookmarks, 'Bookmarks'], [d?.books.length ?? 0, 'Books']] as const).map(([v, l]) => (
            <div key={l} className="mn-stat"><dt>{l}</dt><dd className="font-display"><Count value={v} show={(x) => learnNumber(Math.round(x))} /></dd></div>
          ))}
        </dl>
      </header>
      {!d ? <Waiting className="h-72" /> : !all && !notes.notebooks.length ? <Start onBooks={booksOpen ? () => books() : undefined} /> : (
        <>
          {d.past || d.books.length ? (
            <div className={cn('grid gap-4', d.past && d.books.length && 'lg:grid-cols-2')}>
              {d.past ? <Past n={d.past} book={d.books.find((b) => b.book.id === d.past!.item)?.book} onOpen={booksOpen ? () => open({ is: 'marks', note: d.past! }) : undefined} /> : null}
              {d.books.length ? (
                <section aria-label="Your books" className="min-w-0 rounded-3xl border border-border bg-surface p-4">
                  <h2 className="font-display text-h3 font-extrabold text-text">Your books</h2>
                  <Shelf label="Your books">
                    {d.books.slice(0, 40).map(({ book: b, n: k }) => (
                      <li key={b.id} className="w-[6.25rem]">
                        <button type="button" aria-pressed={item === b.id} onClick={() => setItem(item === b.id ? '' : b.id)} data-testid="kept-book" className={cn('block w-full rounded-xl p-1.5 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring', item === b.id ? 'bg-surface-raised ring-2 ring-ring' : 'hover:bg-surface-raised')}>
                          <Cover book={b} sizes="90px" />
                          <span className="mt-1.5 block text-meta tabular-nums text-text"><span className="sr-only">{b.title}, </span>{k} kept</span>
                        </button>
                      </li>
                    ))}
                  </Shelf>
                </section>
              ) : null}
            </div>
          ) : null}
          <div ref={top} className="scroll-mt-4 space-y-3">
            <Tabs label="What you kept" value={tab} onChange={(t) => { setTab(t); setFolder(null); }} tabs={tabs.map(([id, label]) => ({ id, label }))} />
            {wall ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative min-w-0 flex-1 basis-60">
                  <span className="sr-only">Search all your notes</span>
                  <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-text-subtle" />
                  <input type="search" value={word} maxLength={80} onChange={(e) => setWord(e.target.value)} placeholder="Search all your notes" data-testid="kept-search" className="h-11 w-full rounded-full border border-input-border bg-input pl-10 pr-4 text-body text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
                </label>
                {tab === 'all' || tab === 'marks' ? <select aria-label="Colour" value={ink} onChange={(e) => setInk(e.target.value as LearnInk)} className={SELECT}><option value="">All colours</option>{INK_LIST.map((i) => <option key={i} value={i}>{LEARN_INKS[i]}</option>)}</select> : null}
                <select aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value as 'new' | 'old')} className={SELECT}><option value="new">Newest first</option><option value="old">Oldest first</option></select>
              </div>
            ) : null}
            {chosen && wall ? <Button size="sm" variant="secondary" onClick={() => setItem('')} data-testid="kept-anybook"><X aria-hidden /> <span className="max-w-64 truncate">Only {chosen.title}</span></Button> : null}
            {folder ? <div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={() => setFolder(null)}><ArrowLeft aria-hidden /> All collections</Button><h2 className="min-w-0 truncate text-h3 text-text">{folder.name}</h2></div> : null}
          </div>
          <p role="status" className={cn('text-label font-normal text-text-muted', !said && 'sr-only')}>{said}</p>
          {!wall ? <ListShelf kind="notebook" onNotebook={setFolder} /> : d.items.length ? (
            <ul aria-busy={stale} className={cn('mn-wall', stale && 'opacity-60')} data-testid="kept-list">
              {d.items.map((x, i) => (
                <Reveal as="li" key={x.is === 'bookmarks' ? x.mark.id : x.note.id} i={i % 6}>
                  <Card x={x} onOpen={x.is === 'own' ? () => setOwn(x.note) : booksOpen ? () => open(x) : undefined} onEdit={x.is === 'bookmarks' ? undefined : () => (x.is === 'own' ? setOwn : setEdit)(x.note)} onRemove={x.is === 'bookmarks' ? () => unmark(x.mark.item, x.mark.id) : undefined} />
                </Reveal>
              ))}
            </ul>
          ) : <p className="py-10 text-center text-body text-text-muted">{q || ink || item ? 'Nothing found. Try other words, or another book.' : folder ? 'Nothing in this collection yet. Open a note and choose it there.' : tab === 'bookmarks' ? 'No bookmarks yet. In a book, press the bookmark at the top.' : tab === 'marks' ? 'No highlights yet. In a book, choose words and pick a colour.' : tab === 'own' ? 'No general notes yet. Press New note and write anything.' : 'No notes yet. In a book, open the notepad and write.'}</p>}
          {wall && pages > 1 ? (
            <nav aria-label="Pages of your notes" className="flex items-center justify-center gap-3">
              <Button variant="secondary" disabled={!page} onClick={() => turn(page - 1)}>Previous</Button>
              <span className="text-label text-text">Page {page + 1} of {pages}</span>
              <Button variant="secondary" disabled={page + 1 >= pages} onClick={() => turn(page + 1)}>Next</Button>
            </nav>
          ) : null}
        </>
      )}
      <p className="flex items-center justify-center gap-1.5 text-center text-label font-normal text-text-muted"><Lock aria-hidden className="size-4 shrink-0" /> Only you can see this page. Administrators can’t.</p>
      {own ? <Over><OwnNoteSheet note={own === 'new' ? undefined : own} folder={folder?.id} notes={notes} onClose={() => { setOwn(null); again(); }} onSaid={setSaid} /></Over> : null}
      {edit ? <Over><NoteSheet draft={{ note: edit }} notes={notes} onClose={() => setEdit(null)} onSaid={setSaid} /></Over> : null}
    </div>
  ); // prettier-ignore
}

/** Over the whole app, its bars too, and never under a phone's keyboard. */
function Over({ children }: { children: React.ReactNode }) {
  const free = useFree(true);
  return createPortal(
    <div className="fixed inset-0 z-50" style={free ? { ...free, bottom: 'auto' } : undefined}>
      {children}
    </div>,
    document.body,
  );
}

function Card({
  x,
  onOpen,
  onEdit,
  onRemove,
}: {
  x: LearnKeptItem;
  onOpen?: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
}) {
  const Icon = ICON[x.is];
  const mark = x.is === 'bookmarks';
  const about = mark ? x.mark : x.note;
  const words = mark
    ? x.mark.text || x.mark.partTitle || 'Bookmark'
    : x.note.text || x.note.quote || x.note.title;
  const mine = x.is === 'own';
  const where = mine ? '' : [about.title, mark || x.note.scope !== 'all' ? about.page && `page ${about.page}` : ''].filter(Boolean).join(', '); // prettier-ignore
  return (
    <article data-ink={mark ? 'green' : cardInk(x.note)} data-testid={`kept-${x.is}`} className="lh-inkcard mn-card">
      <div className="flex items-center gap-1.5 px-4 pt-3 text-label text-text">
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{x.is === 'notes' || x.is === 'own' ? ABOUT[x.note.scope] : ONE[x.is]}</span>
        {onEdit ? <button type="button" onClick={onEdit} aria-label={`Edit: ${words.slice(0, 40)}`} title="Edit" className="mn-tool"><Pencil aria-hidden /></button> : null}
        {onRemove ? <button type="button" onClick={onRemove} aria-label={`Remove bookmark: ${words.slice(0, 40)}`} title="Remove bookmark" className="mn-tool"><Trash2 aria-hidden /></button> : null}
      </div>
      <button type="button" disabled={!onOpen} onClick={onOpen} data-testid="kept-open" className="mn-open">
        {mine && about.title ? <span className="mb-1.5 block break-words font-display text-h3 font-extrabold text-text">{about.title}</span> : null}
        {!mark && x.is === 'marks' ? <span className="mn-quote line-clamp-6">{x.note.quote}</span> : null}
        {mark ? <span className="line-clamp-4 block text-body text-text">{words}</span> : x.note.text ? <span className={cn('line-clamp-[8] block whitespace-pre-line break-words text-body text-text', x.is === 'marks' && 'mt-2.5')}>{x.note.text}</span> : null}
        {where ? <span className="mt-3 block text-label font-normal text-text-muted">{where}</span> : null}
        <span className={cn('block text-meta font-normal text-text-muted', mine && 'mt-3')}>{newsTime(mark ? x.mark.on : x.note.changedAt)}</span>
      </button>
    </article>
  ); // prettier-ignore
}

/** One highlight of an earlier day; tomorrow it is another one. */
function Past({
  n,
  book,
  onOpen,
}: {
  n: LearnNote;
  book?: LearnKept['books'][number]['book'];
  onOpen?: () => void;
}) {
  return (
    <button type="button" disabled={!onOpen} onClick={onOpen} data-testid="kept-past" className="mn-past">
      {book ? <span className="w-20 shrink-0 md:w-24"><Cover book={book} sizes="100px" /></span> : null}
      <span className="min-w-0 flex-1">
        <span className="block text-label text-[#7a3413]">A line from your past</span>
        <span className="mt-1.5 line-clamp-4 block font-display text-[1.25rem] font-extrabold leading-snug md:text-[1.4rem]">“{n.quote}”</span>
        <span className="mt-2 block text-label font-normal text-[#5e3a25]">{n.title}{n.page ? `, page ${n.page}` : ''}</span>
      </span>
    </button>
  ); // prettier-ignore
}

const STEPS: [string, string, LearnArt][] = [
  ['Catch it', 'Choose words and tap a colour, write a note, or bookmark the page.', 'quill'],
  ['Watch it land', 'It flies into My Notes, and the counter goes up.', 'envelope'],
  ['Find it', 'Search, or look by book, colour or kind.', 'magnifier'],
  ['Go back to it', 'One tap opens the book on that very page.', 'openbook'],
];
/** Before anything is kept: how it works. */
const Start = ({ onBooks }: { onBooks?: () => void }) => (
  <section aria-label="How it works" className="space-y-6 text-center" data-testid="kept-start">
    <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {STEPS.map(([title, text, art], i) => (
        <Reveal as="li" key={title} i={i} className="mn-step" data-step={i + 1}>
          <span className="mn-no font-display">{i + 1}</span>
          <h2 className="mt-3 font-display text-h2 font-extrabold text-white">{title}</h2>
          <p className="mt-1 text-body text-white">{text}</p>
          <Art art={art} sizes="140px" />
        </Reveal>
      ))}
    </ol>
    {onBooks ? <Button size="lg" onClick={onBooks} data-testid="kept-books">Pick a book and start</Button> : null}
  </section>
); // prettier-ignore
