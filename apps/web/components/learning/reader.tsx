'use client';
import * as React from 'react';
import {
  ArrowLeft,
  BookMarked,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  List,
  Maximize,
  Minimize,
  NotebookPen,
  Search,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import {
  LEARN_INKS,
  LEARN_LICENCES,
  learnBlockText,
  learnLetters,
  type LearnBookPage as BookFull,
  type LearnBookPart,
  type LearnFound,
  type LearnMark,
  type LearnNote,
  type LearnReadingRow,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { useAsk } from './ask';
import { byline } from './books';
import { Cover, Opening } from './cover';
import {
  Block,
  NoteList,
  NoteSheet,
  PickedTools,
  starts as startsOf,
  useNotes,
  usePicked,
  type Draft,
} from './marking';
import { useMine } from './me';
import { useKit } from './kit';
import { PageReader } from './page-reader';

/**
 * The reader (docs/learning-hub.md → Books → Reader). A place in a book is a chapter and how far
 * into its letters, so it is the same on every screen and with every size of letters.
 */
export const LOOKS = {
  light: ['Light', '#ffffff', '#1c1917', '#57534e', '#e7e5e4'],
  sepia: ['Sepia', '#f6ecd6', '#3b2a1a', '#6b543b', '#dccba6'],
  dark: ['Dark', '#14161b', '#e7e5e4', '#a8a29e', '#33363d'],
} as const;
export const SIZES = [15, 17, 19, 21, 24, 28, 32];
export const SPACES = [1.4, 1.65, 1.9, 2.2];
/** Name, widest line, room at the sides of a small screen. */
export const MARGINS = [
  ['Narrow', '54em', '0.75rem'],
  ['Normal', '40em', '1.25rem'],
  ['Wide', '31em', '2.25rem'],
] as const;
export interface Settings {
  look: keyof typeof LOOKS;
  size: number;
  space: number;
  serif: boolean;
  margin: number;
}
const KEY = 'sc.learn.reader';
const START: Settings = { look: 'light', size: 2, space: 1, serif: true, margin: 1 };
export const keptSettings = (): Settings => {
  try {
    const s = { ...START, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
    if (s.look in LOOKS && SIZES[s.size] && SPACES[s.space] && MARGINS[s.margin]) return s;
  } catch {
    // The standard look then.
  }
  return START;
};
export function keepSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Kept until the page is closed.
  }
}
export interface Place {
  part: number;
  at: number;
  /** A place in letters instead: where a highlight begins. */
  letter?: number;
}
type Panel = 'contents' | 'search' | 'marks' | 'notes' | 'look';
export function Reader({ id, start, onBack }: { id: string; start?: Place; onBack: () => void }) {
  const { call } = useMine();
  const at = encodeURIComponent(id);
  const book = useAsk<BookFull>(`books/${at}`);
  const mine = useAsk<{ row: LearnReadingRow | null }>(`library/${at}`);
  if (!call || book.error || mine.error)
    return (
      <StateView state="error" title="This book could not be opened" description={book.error || mine.error || 'Sign in to read.'} action={<Button onClick={onBack}>Back</Button>} />
    ); // prettier-ignore
  if (!book.data || !mine.data) return <StateView state="loading" title="Opening the book…" />;
  const row = mine.data.row;
  const last = row?.openedAt && !row.done ? { part: row.part, at: row.at } : { part: 0, at: 0 };
  const Page = book.data.form === 'pages' ? PageReader : Open;
  return <Page book={book.data} start={start ?? last} marks={row?.marks ?? []} onBack={onBack} />;
}

function Open({
  book: b,
  start,
  marks: had,
  onBack,
}: {
  book: BookFull;
  start: Place;
  marks: LearnMark[];
  onBack: () => void;
}) {
  // prettier-ignore
  const { call } = useMine();
  const path = `/v1/learning/library/${encodeURIComponent(b.id)}`;
  const [set, setSet] = React.useState(keptSettings);
  const [place, setPlace] = React.useState<Place & { hit?: string }>(() => ({
    part: Math.min(start.part, b.parts - 1),
    at: start.at,
    letter: start.letter,
  }));
  const { motion } = useKit();
  const [opening, setOpening] = React.useState(motion === 'full' && start.letter === undefined);
  const [part, setPart] = React.useState<LearnBookPart | null>(null);
  const [error, setError] = React.useState('');
  const [panel, setPanel] = React.useState<Panel | null>(null);
  const [marks, setMarks] = React.useState(had);
  const [said, setSaid] = React.useState('');
  const [now, setNow] = React.useState(start.at);
  const [full, setFull] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const page = React.useRef<HTMLDivElement>(null);
  const text = React.useRef<HTMLDivElement>(null);
  const got = React.useRef(new Map<number, Promise<LearnBookPart>>());
  const [name, paper, ink, soft, edge] = LOOKS[set.look];
  const change = (p: Partial<Settings>) => {
    const next = { ...set, ...p };
    setSet(next);
    keepSettings(next);
  };

  // ── chapters ──
  const load = React.useCallback(
    (n: number) => {
      const have = got.current.get(n);
      if (have) return have;
      const p = call!<LearnBookPart>('GET', `/v1/learning/books/${encodeURIComponent(b.id)}/parts/${n}`); // prettier-ignore
      got.current.set(n, p);
      p.catch(() => got.current.delete(n));
      return p;
    },
    [call, b.id],
  );
  const [again, setAgain] = React.useState(0);
  React.useEffect(() => {
    let live = true;
    setError('');
    load(place.part).then(
      (p) => live && setPart(p),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [place, load, again]);
  const shown = part?.n === place.part ? part : null;
  const starts = React.useMemo(() => startsOf(shown?.blocks ?? []), [shown]);

  // ── highlights and notes ──
  const notes = useNotes('book', b.id);
  const ofPart = React.useMemo(() => notes.list.filter((n) => n.part === place.part), [notes.list, place.part]); // prettier-ignore
  const { picked, drop } = usePicked(text, shown);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const openNote = React.useCallback((note: LearnNote) => setDraft({ note }), []);

  // ── where somebody is ──
  const here = React.useRef<Place>(place);
  /** The first line on the screen, as a share of the chapter's letters. */
  const look = React.useCallback((): number => {
    const box = page.current;
    const kids = text.current?.children;
    if (!box || !kids?.length || !shown) return here.current.at;
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) return 1;
    const top = box.getBoundingClientRect().top + 8;
    for (let i = 0; i < kids.length; i++) {
      const r = kids[i]!.getBoundingClientRect();
      if (r.bottom <= top) continue;
      const into = r.top < top ? (top - r.top) / Math.max(1, r.height) : 0;
      return Math.min(1, (starts.list[i]! + into * learnLetters(shown.blocks[i]!)) / starts.all);
    }
    return 1;
  }, [shown, starts]);
  const goTo = React.useCallback(
    (to: number) => {
      const box = page.current;
      const kids = text.current?.children;
      if (!box || !kids?.length || !shown) return;
      if (!to) return void (box.scrollTop = 0);
      if (to >= 1) return void (box.scrollTop = box.scrollHeight);
      const letter = to * starts.all;
      let i = starts.list.length - 1;
      while (i > 0 && starts.list[i]! > letter) i--;
      const r = kids[i]!.getBoundingClientRect();
      const into = (letter - starts.list[i]!) / learnLetters(shown.blocks[i]!);
      box.scrollTop += r.top + into * r.height - box.getBoundingClientRect().top - 7;
    },
    [shown, starts],
  );
  // The chapter is on the page: go to the place before anybody sees another one.
  React.useLayoutEffect(() => {
    if (!shown) return;
    const to = place.letter === undefined ? place.at : Math.min(1, place.letter / starts.all);
    goTo(to);
    here.current = { part: place.part, at: to };
    setNow(to);
    if (place.hit || place.letter !== undefined)
      page.current!.scrollTop -= page.current!.clientHeight / 3;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, place]);
  // Other letters or another width: the same words stay on top.
  React.useLayoutEffect(() => goTo(here.current.at), [set.size, set.space, set.serif, set.margin]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    const box = page.current;
    if (!box) return;
    let width = box.clientWidth;
    const o = new ResizeObserver(() => {
      if (box.clientWidth === width) return;
      width = box.clientWidth;
      goTo(here.current.at);
    });
    o.observe(box);
    return () => o.disconnect();
  }, [goTo]);

  // ── kept on the server, so another device goes on from here ──
  const sent = React.useRef('');
  const save = React.useCallback((): Promise<unknown> => {
    const p = here.current;
    const key = `${p.part} ${p.at.toFixed(3)}`;
    if (sent.current === key) return Promise.resolve();
    sent.current = key;
    return call!('POST', `${path}/progress`, p).catch(() => (sent.current = ''));
  }, [call, path]);
  React.useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => void save(), 1500);
    return () => clearTimeout(t);
  }, [now, shown, save]);
  React.useEffect(() => {
    const leave = () => document.visibilityState === 'hidden' && void save();
    document.addEventListener('visibilitychange', leave);
    return () => {
      document.removeEventListener('visibilitychange', leave);
      void save();
    };
  }, [save]);

  // ── moving ──
  const toPart = (n: number, x = 0, hit?: string, letter?: number) => {
    if (n < 0 || n >= b.parts) return;
    setPanel((p) => (window.innerWidth < 1024 ? null : p));
    setPlace({ part: n, at: x, hit, letter });
  };
  const turn = (d: 1 | -1) => {
    const box = page.current;
    if (!box || !shown) return;
    const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    if (d > 0 && end) return toPart(place.part + 1);
    if (d < 0 && box.scrollTop <= 4) return toPart(place.part - 1, 1);
    box.scrollBy({ top: d * (box.clientHeight - SIZES[set.size]! * 3) });
    if (d > 0) void (place.part + 1 < b.parts && look() > 0.6 && load(place.part + 1).catch(() => undefined)); // prettier-ignore
  };
  const turning = React.useRef(turn);
  turning.current = turn;
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input, select, textarea, [role=tablist], [role=dialog]'))
        return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') turning.current(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turning.current(-1);
      else if (e.key === 'Escape') setPanel(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  React.useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  React.useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(''), 2500);
    return () => clearTimeout(t);
  }, [said]);

  /** The place is kept first, so the page behind already shows it; a slow line doesn't hold it up. */
  const leave = () =>
    void Promise.race([save(), new Promise((ok) => setTimeout(ok, 800))]).then(onBack);
  /** The paragraph at the top of the page. */
  const topPara = (at: number) => {
    let i = starts.list.length - 1;
    while (i > 0 && starts.list[i]! > at * starts.all) i--;
    return i;
  };
  const mark = () => {
    const p = { part: place.part, at: look() };
    const letter = p.at * starts.all;
    const i = topPara(p.at);
    const words = (shown?.blocks[i]?.s.join('') ?? '').replace(/\s+/g, ' ');
    const from = Math.max(0, Math.round(letter - (starts.list[i] ?? 0)));
    const first = words
      .slice(from ? words.indexOf(' ', from) + 1 : 0)
      .slice(0, 110)
      .trim();
    call?.<LearnMark>('POST', `${path}/marks`, { ...p, at: Math.min(1, p.at), text: first }).then(
      (m) => {
        setMarks((l) => [...l, m]);
        setSaid('Bookmark kept');
      },
      (e: Error) => setSaid(e.message),
    );
  };
  const unmark = (m: LearnMark) =>
    call?.('DELETE', `${path}/marks/${m.id}`).then(
      () => setMarks((l) => l.filter((x) => x.id !== m.id)),
      (e: Error) => setSaid(e.message),
    );
  const highlight = (i: keyof typeof LEARN_INKS) => {
    if (!picked) return;
    const { from, to } = picked;
    drop();
    notes.add({ part: place.part, scope: 'words', from, to, ink: i }).then(
      () => setSaid('Highlight kept in My Reading'),
      (e: Error) => setSaid(e.message),
    );
  };
  const write = (scope: 'words' | 'page' | 'part' | 'all') => {
    const at = here.current.at;
    const i = topPara(at);
    const words = shown?.blocks[i] ? learnBlockText(shown.blocks[i]!) : '';
    const spot =
      scope === 'words' && picked
        ? { from: picked.from, to: picked.to }
        : scope === 'words'
          ? { from: starts.list[i]!, to: starts.list[i]! + Math.min(words.length, 2000) }
          : scope === 'page'
            ? { from: Math.round(at * starts.all), to: Math.round(at * starts.all) }
            : { from: 0, to: 0 };
    const quote = scope === 'words' ? (picked?.text ?? words) : '';
    drop();
    setDraft({ new: { part: scope === 'all' ? 0 : place.part, scope, ...spot }, quote });
  };
  // Creative Commons forbids locks: only books we may guard are guarded.
  const no = b.rules.copy ? undefined : (e: React.SyntheticEvent) => e.preventDefault();
  const rtl = b.rtl;
  const before = b.contents.slice(0, place.part).reduce((n, c) => n + c.words, 0);
  const percent = Math.round((100 * (before + now * (b.contents[place.part]?.words ?? 0))) / Math.max(1, b.words)); // prettier-ignore
  const tool = 'flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--rd-edge)] aria-expanded:bg-[var(--rd-edge)] focus-visible:outline-2 focus-visible:outline-current disabled:opacity-35 [&_svg]:size-5'; // prettier-ignore
  const Tool = (what: Panel, label: string, icon: React.ReactNode) => (
    <button type="button" className={tool} aria-label={label} title={label} aria-expanded={panel === what} data-testid={`reader-${what}`} onClick={() => setPanel(panel === what ? null : what)}>
      {icon}
    </button>
  ); // prettier-ignore

  return (
    <div
      ref={root}
      data-testid="reader"
      data-look={set.look}
      data-copy={b.rules.copy ? 'yes' : 'no'}
      className="lh-reader relative flex min-h-0 flex-1 flex-col"
      style={{ '--rd-paper': paper, '--rd-ink': ink, '--rd-soft': soft, '--rd-edge': edge, background: paper, color: ink } as React.CSSProperties} // prettier-ignore
    >
      <header className="flex items-center gap-1 border-b border-[var(--rd-edge)] px-2 py-1">
        <button type="button" className={tool} onClick={leave} aria-label="Close the book" title="Close the book">
          <ArrowLeft aria-hidden />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <h1 lang={b.lang} dir="auto" className="truncate text-label">{b.title}</h1>
          <p className="truncate text-meta font-normal text-[var(--rd-soft)]">{b.contents[place.part]?.title ?? byline(b)}</p>
        </div>
        {Tool('contents', 'Contents', <List aria-hidden />)}
        {Tool('search', 'Search in this book', <Search aria-hidden />)}
        <span className="max-sm:hidden">{Tool('marks', 'Bookmarks', <BookMarked aria-hidden />)}</span>
        {Tool('notes', 'Highlights and notes', <NotebookPen aria-hidden />)}
        {Tool('look', 'Letters and colours', <Type aria-hidden />)}
        <button type="button" className={tool} onClick={mark} disabled={!shown} aria-label="Bookmark this place" title="Bookmark this place" data-testid="reader-mark">
          <Bookmark aria-hidden />
        </button>
        {typeof document !== 'undefined' && document.fullscreenEnabled ? (
          <button type="button" className={cn(tool, 'max-sm:hidden')} aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'} onClick={() => void (full ? document.exitFullscreen() : root.current?.requestFullscreen())?.catch(() => undefined)}>
            {full ? <Minimize aria-hidden /> : <Maximize aria-hidden />}
          </button>
        ) : null}
      </header>

      <div className="relative flex min-h-0 flex-1">
        <div
          ref={page}
          tabIndex={0}
          role="region"
          aria-label={shown?.title ?? 'Text'}
          onScroll={() => {
            if (!shown) return;
            const x = look();
            here.current = { part: place.part, at: x };
            setNow(x);
          }}
          style={{ paddingInline: MARGINS[set.margin]![2] }}
          className="min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none"
        >
          {error ? (
            <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 py-20 text-center text-body">
              {error}
              <Button onClick={() => setAgain((n) => n + 1)}>Try again</Button>
            </div>
          ) : !shown ? (
            <p role="status" className="py-20 text-center text-body text-[var(--rd-soft)]">Turning the page…</p>
          ) : (
            <article
              lang={b.lang}
              dir={rtl ? 'rtl' : 'ltr'}
              onCopy={no}
              onCut={no}
              onContextMenu={no}
              onDragStart={no}
              className={cn('lh-book-text mx-auto py-8', set.serif ? 'font-serif' : 'font-sans')}
              style={{ fontSize: SIZES[set.size], lineHeight: SPACES[set.space], maxWidth: MARGINS[set.margin]![1] }}
            >
              {place.part === 0 ? (
                <div className="mb-[2.5em] flex flex-col items-center gap-4 border-b border-[var(--rd-edge)] pb-[2em] text-center font-sans">
                  <div className="w-40"><Cover book={b} live sizes="160px" /></div>
                  <p className="text-body font-semibold">{b.title}</p>
                  <p className="text-label font-normal text-[var(--rd-soft)]">{byline(b)}{b.year ? `, ${b.year}` : ''}</p>
                </div>
              ) : null}
              <h2 className="mb-[1em] break-words text-center text-[1.35em] font-bold leading-snug">{shown.title}</h2>
              <div ref={text} data-testid="reader-text" className="break-words">
                {shown.blocks.map((x, i) => {
                  const found = place.letter ?? (place.hit ? place.at * starts.all : -1);
                  const from = starts.list[i]!;
                  return <div key={i} data-from={from} className={cn('flow-root', from <= found && found < from + learnLetters(x) && 'lh-found')}><Block b={x} from={from} notes={ofPart} onNote={openNote} /></div>;
                })}
              </div>
              {place.part + 1 === b.parts ? (
                <p className="mt-[3em] border-t border-[var(--rd-edge)] pt-[1em] text-center text-[0.8em] text-[var(--rd-soft)]">
                  The end. {b.rules.copy ? `${LEARN_LICENCES[b.licence].name}. ${b.credit}` : 'Public domain text; our own edition for reading here.'}
                </p>
              ) : null}
            </article>
          )}
        </div>
        {panel ? (
          <Side title={{ contents: 'Contents', search: 'Search in this book', marks: 'Bookmarks', notes: 'Highlights and notes', look: 'Letters and colours' }[panel]} onClose={() => setPanel(null)}>
            {panel === 'contents' ? (
              <>
                <Button size="sm" variant="ghost" className="mb-2 text-inherit hover:bg-[var(--rd-edge)] hover:text-inherit sm:hidden" onClick={() => setPanel('marks')}><Bookmark aria-hidden /> Bookmarks ({marks.length})</Button>
                <ol>
                  {b.contents.map((c) => (
                    <li key={c.n}>
                      <Line on={c.n === place.part} onClick={() => toPart(c.n)}>{c.title}</Line>
                    </li>
                  ))}
                </ol>
              </>
            ) : panel === 'marks' ? (
              marks.length ? (
                <ul>
                  {[...marks].sort((x, y) => x.part - y.part || x.at - y.at).map((m) => (
                    <li key={m.id} className="flex items-center">
                      <Line onClick={() => toPart(m.part, m.at)}>
                        <span className="block text-meta text-[var(--rd-soft)]">{b.contents[m.part]?.title}</span>
                        <span className="line-clamp-2">{m.text || 'Bookmark'}</span>
                      </Line>
                      <button type="button" className={tool} aria-label="Remove this bookmark" onClick={() => void unmark(m)}><Trash2 aria-hidden /></button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-2 text-label font-normal">Press the bookmark at the top to keep the place you are at.</p>
              )
            ) : panel === 'notes' ? (
              <>
                <div className="mb-3 grid grid-cols-2 gap-2 p-1">
                  {([['words', 'Mark this paragraph'], ['page', 'Note on this page'], ['part', 'Note on this chapter'], ['all', 'Note on the book']] as const).map(([scope, label]) => (
                    <button key={scope} type="button" disabled={!shown} data-testid={`note-on-${scope}`} onClick={() => write(scope)} className="min-h-11 rounded-xl border border-[var(--rd-edge)] px-2 py-1.5 text-label font-normal hover:bg-[var(--rd-edge)]">{label}</button>
                  ))}
                </div>
                {notes.list.length ? (
                  <NoteList notes={notes.list} soft="text-[var(--rd-soft)]" onEdit={openNote} onOpen={(n) => toPart(n.part, 0, undefined, n.from)} />
                ) : (
                  <p className="p-2 text-label font-normal">Mark words in the text, then pick a colour or write a note. Only you can see them.</p>
                )}
              </>
            ) : panel === 'search' ? (
              <Find id={b.id} onOpen={(f) => toPart(f.part, f.at, f.hit)} />
            ) : (
              <div className="space-y-5 p-2 text-label">
                <Choice label="Colours">
                  {(Object.keys(LOOKS) as Settings['look'][]).map((l) => (
                    <button key={l} type="button" aria-pressed={set.look === l} onClick={() => change({ look: l })} style={{ background: LOOKS[l][1], color: LOOKS[l][2] }} className={cn('h-12 flex-1 rounded-xl border-2', set.look === l ? 'border-current' : 'border-[var(--rd-edge)]')}>
                      {LOOKS[l][0]}
                    </button>
                  ))}
                </Choice>
                <Step label="Size of the letters" value={`${SIZES[set.size]}`} down={set.size > 0 ? () => change({ size: set.size - 1 }) : null} up={set.size < SIZES.length - 1 ? () => change({ size: set.size + 1 }) : null} />
                <Step label="Space between lines" value={`${SPACES[set.space]}`} down={set.space > 0 ? () => change({ space: set.space - 1 }) : null} up={set.space < SPACES.length - 1 ? () => change({ space: set.space + 1 }) : null} />
                <Choice label="Margins">
                  {MARGINS.map(([l], i) => (
                    <button key={l} type="button" aria-pressed={set.margin === i} onClick={() => change({ margin: i })} className={cn('h-12 flex-1 rounded-xl border-2', set.margin === i ? 'border-current' : 'border-[var(--rd-edge)]')}>{l}</button>
                  ))}
                </Choice>
                <Choice label="Kind of letters">
                  {([[true, 'Book', 'font-serif'], [false, 'Plain', 'font-sans']] as const).map(([v, l, f]) => (
                    <button key={l} type="button" aria-pressed={set.serif === v} onClick={() => change({ serif: v })} className={cn('h-12 flex-1 rounded-xl border-2', f, set.serif === v ? 'border-current' : 'border-[var(--rd-edge)]')}>{l}</button>
                  ))}
                </Choice>
                <p className="text-meta font-normal text-[var(--rd-soft)]">Now: {name}. Arrow keys turn the page.{b.rules.copy ? '' : ' Copying, printing and downloading are switched off here.'}</p>
              </div>
            )}
          </Side>
        ) : null}
        {said ? <p role="status" className="absolute bottom-4 left-1/2 z-30 max-w-[90%] truncate -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--rd-ink)] px-5 py-2 text-label text-[var(--rd-paper)]">{said}</p> : null}
      </div>

      {picked && !draft ? <PickedTools picked={picked} onInk={highlight} onNote={() => write('words')} onClose={drop} /> : null}
      {draft ? <NoteSheet draft={draft} notes={notes} onClose={() => setDraft(null)} onSaid={setSaid} /> : null}
      {opening ? <Opening book={b} onDone={() => setOpening(false)} /> : null}

      <footer className="border-t border-[var(--rd-edge)]">
        <div role="progressbar" aria-label="How far you are in the book" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1 bg-[var(--rd-edge)]">
          <div className="h-full bg-[var(--rd-soft)]" style={{ width: `${percent}%` }} />
        </div>
        <div className="flex items-center justify-between gap-2 px-2 py-1">
          <button type="button" className={cn(tool, 'w-auto gap-1 px-3 text-label')} disabled={!place.part && !now} onClick={() => turn(-1)} data-testid="reader-prev">
            <ChevronLeft aria-hidden /> <span className="max-sm:sr-only">Previous page</span>
          </button>
          <p className="min-w-0 truncate text-center text-meta font-normal tabular-nums text-[var(--rd-soft)]" data-testid="reader-place">
            {b.parts > 1 ? `Chapter ${place.part + 1} of ${b.parts}, ` : ''}{percent}%
          </p>
          <button type="button" className={cn(tool, 'w-auto gap-1 px-3 text-label')} disabled={place.part + 1 === b.parts && now >= 1} onClick={() => turn(1)} data-testid="reader-next">
            <span className="max-sm:sr-only">Next page</span> <ChevronRight aria-hidden />
          </button>
        </div>
      </footer>
    </div>
  ); // prettier-ignore
}

/** Beside the text on a wide screen, over it on a small one. */
export function Side({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const shut = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => shut.current?.focus({ preventScroll: true }), [title]);
  return (
    <aside aria-label={title} className="absolute inset-y-0 right-0 z-20 flex w-full max-w-sm flex-col border-l border-[var(--rd-edge)] bg-[var(--rd-paper)] shadow-2xl lg:static lg:w-80 lg:shadow-none" data-testid="reader-side">
      <div className="flex items-center justify-between gap-2 py-1 pl-4 pr-2">
        <h2 className="text-label">{title}</h2>
        <button ref={shut} type="button" onClick={onClose} aria-label="Close" className="flex size-11 items-center justify-center rounded-full hover:bg-[var(--rd-edge)] focus-visible:outline-2 focus-visible:outline-current"><X aria-hidden className="size-5" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">{children}</div>
    </aside>
  ); // prettier-ignore
}
export const Line = ({ on, onClick, children }: { on?: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} aria-current={on ? 'true' : undefined} className={cn('min-h-11 w-full min-w-0 flex-1 break-words rounded-lg px-2 py-2 text-left text-label font-normal hover:bg-[var(--rd-edge)]', on && 'bg-[var(--rd-edge)] font-semibold')}>{children}</button>
); // prettier-ignore
const Choice = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div role="group" aria-label={label}>
    <p className="mb-1.5">{label}</p>
    <div className="flex gap-2">{children}</div>
  </div>
);
const Step = ({ label, value, down, up }: { label: string; value: string; down: (() => void) | null; up: (() => void) | null }) => (
  <Choice label={label}>
    <button type="button" aria-label={`${label}: less`} disabled={!down} onClick={() => down?.()} className="size-12 rounded-xl border-2 border-[var(--rd-edge)] text-h3 disabled:opacity-35">−</button>
    <span aria-live="polite" className="flex h-12 flex-1 items-center justify-center tabular-nums">{value}</span>
    <button type="button" aria-label={`${label}: more`} disabled={!up} onClick={() => up?.()} className="size-12 rounded-xl border-2 border-[var(--rd-edge)] text-h3 disabled:opacity-35">+</button>
  </Choice>
); // prettier-ignore

export function Find({ id, onOpen }: { id: string; onOpen: (f: LearnFound) => void }) {
  const { call } = useMine();
  const [q, setQ] = React.useState('');
  const [list, setList] = React.useState<LearnFound[] | null>(null);
  const [state, setState] = React.useState('');
  return (
    <>
      <form
        role="search"
        className="flex gap-2 p-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim().length < 2) return;
          setState('Looking…');
          call?.<LearnFound[]>('GET', `/v1/learning/books/${encodeURIComponent(id)}/find?q=${encodeURIComponent(q.trim())}`).then(
            (l) => {
              setList(l);
              setState(l.length ? `${l.length === 60 ? 'The first 60' : l.length} found` : 'Not found in this book');
            },
            (x: Error) => setState(x.message),
          );
        }}
      >
        <input type="search" aria-label="Words to find" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} placeholder="At least 2 letters" className="h-11 min-w-0 flex-1 rounded-xl border-2 border-[var(--rd-edge)] bg-transparent px-3 text-body placeholder:text-[var(--rd-soft)] focus-visible:outline-2 focus-visible:outline-current" />
        <button type="submit" aria-label="Find" className="flex size-11 items-center justify-center rounded-xl border-2 border-[var(--rd-edge)]"><Search aria-hidden className="size-5" /></button>
      </form>
      <p role="status" className="px-2 py-1 text-meta font-normal text-[var(--rd-soft)]">{state}</p>
      <ul data-testid="reader-found">
        {list?.map((f) => (
          <li key={`${f.part} ${f.at}`}>
            <Line onClick={() => onOpen(f)}>
              <span className="block text-meta text-[var(--rd-soft)]">{f.title}</span>
              {f.before ? `…${f.before}` : ''}<mark className="rounded bg-amber-300 px-0.5 text-stone-900">{f.hit}</mark>{f.after}…
            </Line>
          </li>
        ))}
      </ul>
    </>
  ); // prettier-ignore
}
