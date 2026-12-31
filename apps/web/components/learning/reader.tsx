'use client';
import * as React from 'react';
import {
  ArrowLeft,
  BookMarked,
  Bookmark,
  CircleCheck,
  ChevronLeft,
  ChevronRight,
  List,
  NotebookPen,
  Search,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import {
  LEARN_INKS,
  LEARN_LICENCES,
  learnChapterArt,
  learnLetters,
  learnMinutes,
  learnPageAt,
  learnPages,
  learnQuotes,
  learnWhoWhen,
  type LearnBookPage as BookFull,
  type LearnBookPart,
  type LearnFound,
  type LearnMark,
  type LearnNote,
  type LearnPicture,
  type LearnReadingRow,
} from '@sampledge/contracts';
import { Button, StateView, cn } from '@sampledge/ui';
import { FULL_SCREEN } from '@/lib/play-screen';
import { useAsk } from './ask';
import { byline } from './books';
import { Cover, Opening } from './cover';
import {
  Block,
  cardInk,
  NoteSheet,
  PickedTools,
  starts as startsOf,
  useNotes,
  usePicked,
  type Draft,
} from './marking';
import { FeelChoices, SoundButton, useFeel } from './feel';
import { ExitFullView, FullViewButton, useFullView } from './full-view';
import { useLeaf } from './leaf';
import { flyToNotes, middleOf, type Spot } from './fly';
import { useMine } from './me';
import { useReading } from './reading';
import { useKit } from './kit';
import { keepPad, keptPad, Notepad, PadPill, usePadRoom, useSheets, type PadScope, type PadSize } from './notepad'; // prettier-ignore
import { DESIGNS, dropsCap, LOOKS, mix, pageDesign, pageVars, pictureSpots, toneOf, type Design, type Look } from './page-look'; // prettier-ignore
import { PageReader } from './page-reader';
import { ChapterEnd, ChapterOpening, Room, SmallPicture } from './pages';
import { BookPicture, LookCloser, QuoteCard, WhoAndWhen } from './plates';

/**
 * The reader (docs/learning-hub.md → Books → Reader). A place in a book is a chapter and how far
 * into its letters, so it is the same on every screen and with every size of letters.
 */
export const SIZES = [15, 17, 19, 21, 24, 28, 32];
export const SPACES = [1.4, 1.65, 1.9, 2.2];
/** Name, widest line, room at the sides of the page. */
export const MARGINS = [
  ['Narrow', '54em', '2.5rem'],
  ['Normal', '40em', '4rem'],
  ['Wide', '31em', '6rem'],
] as const;
export interface Settings {
  look: Look;
  design: Design;
  size: number;
  space: number;
  serif: boolean;
  margin: number;
}
const LATIN = /^[\s\p{P}\d]*[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}]/u;
/** A design as a small swatch: always light, so its name can be read. */
const sample = (b: BookFull, d: Design): React.CSSProperties => {
  if (d === 'plain') return { background: '#ffffff', color: '#1c1917' };
  const { mid } = toneOf(pageDesign(b, d).tone);
  return { background: `linear-gradient(${mix(mid, '#ffffff', 0.85)}, ${mix(mid, '#ffffff', 0.12)} 55%)`, color: '#1c1917' };
}; // prettier-ignore
const KEY = 'sc.learn.reader';
const START: Settings = { look: 'warm', design: 'book', size: 2, space: 1, serif: true, margin: 1 };
export const keptSettings = (): Settings => {
  try {
    const s = { ...START, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
    if (
      s.look in LOOKS &&
      s.design in DESIGNS &&
      SIZES[s.size] &&
      SPACES[s.space] &&
      MARGINS[s.margin]
    )
      return s;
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
type Panel = 'contents' | 'search' | 'marks' | 'look';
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
  return <Page book={book.data} start={start ?? last} marks={row?.marks ?? []} read={row?.read ?? []} onBack={onBack} />; // prettier-ignore
}

function Open({
  book: b,
  start,
  marks: had,
  read: ended,
  onBack,
}: {
  book: BookFull;
  start: Place;
  marks: LearnMark[];
  read: number[];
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
  const book_ = useFeel();
  const { sound, moves } = book_;
  const [opening, setOpening] = React.useState<'open' | 'close' | null>(moves && start.letter === undefined ? 'open' : null); // prettier-ignore
  React.useEffect(() => {
    if (start.letter === undefined) sound('open');
  }, [sound, start.letter]);
  const [part, setPart] = React.useState<LearnBookPart | null>(null);
  const [error, setError] = React.useState('');
  const [panel, setPanel] = React.useState<Panel | null>(null);
  const [marks, setMarks] = React.useState(had);
  const [said, setSaid] = React.useState('');
  const [now, setNow] = React.useState(start.at);
  const root = React.useRef<HTMLDivElement>(null);
  /** Where on the screen the next thing that is kept comes from. */
  const from_ = React.useRef<Spot | null>(null);
  const { notes: toNotes } = useReading();
  const home = toNotes ? 'My Notes' : 'My Reading';
  const page = React.useRef<HTMLDivElement>(null);
  const text = React.useRef<HTMLDivElement>(null);
  const got = React.useRef(new Map<number, Promise<LearnBookPart>>());
  const plain = set.design === 'plain';
  const look_ = React.useMemo(() => pageVars(b, set.design, set.look), [b, set.design, set.look]);
  const arts = React.useMemo(() => learnChapterArt(b, place.part), [b, place.part]);
  const leaf = useLeaf(moves, page);
  const shownPart = React.useRef(-1);
  const [read, setRead] = React.useState(() => new Set(ended));
  /** Where somebody is, up to date before the page is drawn. */
  const here = React.useRef<Place>(place);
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
  shownPart.current = shown ? place.part : -1;
  const starts = React.useMemo(() => startsOf(shown?.blocks ?? []), [shown]);
  // What stands between the paragraphs. Its place is a paragraph's number, never a letter of the text.
  const between = React.useMemo(() => {
    const art = shown?.art ?? [];
    const at = new Map<number, LearnPicture[]>();
    for (const a of art) at.set(a.after, [...(at.get(a.after) ?? []), a]);
    const cards = !!shown && !plain && shown.cards !== false;
    const quotes = new Map(cards ? learnQuotes(shown.blocks, b.lang, new Set(at.keys())).map((q) => [q.after, q.text]) : []); // prettier-ignore
    // The book's own little things only where nothing that belongs to the text stands.
    const spots = new Set(plain || art.length || quotes.size ? [] : pictureSpots(shown?.blocks ?? [])); // prettier-ignore
    return { at, quotes, spots, facts: cards ? learnWhoWhen(shown.blocks, b.lang) : null };
  }, [shown, plain, b.lang]);
  const [closer, setCloser] = React.useState<LearnPicture | null>(null);
  const [wantedWords, setWantedWords] = React.useState('');
  React.useEffect(() => {
    // `now` is still the end of the last chapter while the next one comes; `here` is already in it.
    const h = here.current;
    if (shown && h.part === place.part && h.at >= 0.98)
      setRead((s) => (s.has(place.part) ? s : new Set(s).add(place.part)));
  }, [shown, now, place.part]);

  // ── highlights and notes ──
  const store = useNotes('book', b.id);
  // Everything that is kept is seen going to its place.
  const notes = {
    ...store,
    add: async (n: Parameters<typeof store.add>[0]) => {
      const from = from_.current ?? middleOf(root.current?.querySelector('.np-lines'));
      from_.current = null;
      const made = await store.add(n);
      if (motion === 'full') flyToNotes(from, cardInk(made));
      return made;
    },
  };
  const ofPart = React.useMemo(() => notes.list.filter((n) => n.part === place.part), [notes.list, place.part]); // prettier-ignore
  const { picked, drop } = usePicked(text, shown);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const openNote = React.useCallback((note: LearnNote) => setDraft({ note }), []);
  const sheets = useSheets(notes);
  const room = usePadRoom(root);
  const [pad, setPadSize] = React.useState<PadSize>('min');
  React.useEffect(() => setPadSize(keptPad(root.current?.clientWidth ?? 0)), []);
  /** Text, contents and notepad side by side need a wide screen; on others the last one opened stays. */
  const narrow = () => (root.current?.clientWidth ?? 0) < 1360;
  const setPad = (s: PadSize) => {
    setPadSize(s);
    keepPad(s);
    if (s !== 'min' && narrow()) setPanel(null);
  };
  const openPanel = (p: Panel | null) => {
    setPanel(p);
    if (p && narrow()) setPadSize('min');
  };

  // ── where somebody is ──
  /** The first line on the screen, as a share of the chapter's letters. */
  const look = React.useCallback((): number => {
    const box = page.current;
    const kids = paragraphs(text.current);
    if (!box || !kids.length || !shown) return here.current.at;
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
      const kids = paragraphs(text.current);
      if (!box || !kids.length || !shown) return;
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

  /** Where a new note belongs. */
  const spotOf = React.useCallback(
    (scope: PadScope) => {
      const { part: n, at } = here.current;
      const letter = scope === 'page' ? Math.round(at * starts.all) : 0;
      const title = b.contents[n]?.title ?? '';
      return {
        spot: { part: scope === 'all' ? 0 : n, from: letter, to: letter },
        where: scope === 'all' ? 'The whole book' : scope === 'part' ? title : `Page ${learnPageAt(b.contents, n, at)}, ${title}`,
      }; // prettier-ignore
    },
    [b.contents, starts],
  );
  /** A new note about this place, begun with a question or with nothing. */
  const begin = (scope: PadScope, text = '') => {
    const h = spotOf(scope);
    sheets.lay({ id: null, scope, spot: h.spot, where: h.where, text, sent: text, gone: false });
    setPad(pad === 'min' ? 'side' : pad);
  };
  // A note for a bookmark waits until its chapter is on the page.
  const wanted = React.useRef(false);
  React.useEffect(() => {
    if (!shown || !wanted.current) return;
    wanted.current = false;
    begin('page');
  }, [shown, place]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const rtl = b.rtl;
  // ── moving ──
  const toPart = (n: number, x = 0, hit?: string, letter?: number) => {
    if (n < 0 || n >= b.parts) return;
    // A chapter read to its end counts, however fast somebody goes on.
    if (here.current.at >= 0.98 && n !== place.part) void save();
    setPanel((p) => (window.innerWidth < 1024 ? null : p));
    if (room === 'full') setPadSize('min');
    setPlace({ part: n, at: x, hit, letter });
  };
  /** To another chapter over the edge of this one. */
  const flip = (d: 1 | -1, n: number, x: number) => {
    sound('page');
    leaf.turn({ d, rtl }, () => toPart(n, x), () => shownPart.current === n);
  }; // prettier-ignore
  const turn = (d: 1 | -1) => {
    const box = page.current;
    if (!box || !shown) return;
    const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    if (d > 0 && end && place.part + 1 === b.parts) return;
    if (d < 0 && box.scrollTop <= 4 && !place.part) return;
    if (d > 0 && end) return flip(1, place.part + 1, 0);
    if (d < 0 && box.scrollTop <= 4) return flip(-1, place.part - 1, 1);
    sound('page');
    leaf.turn({ d, rtl }, () =>
      box.scrollBy({ top: d * (box.clientHeight - SIZES[set.size]! * 3), behavior: 'instant' }),
    );
    if (d > 0) void (place.part + 1 < b.parts && look() > 0.6 && load(place.part + 1).catch(() => undefined)); // prettier-ignore
  };
  const view = useFullView({
    page,
    busy: !!panel || pad !== 'min',
    onEnter: (how) => {
      setPanel(null);
      setPadSize('min');
      setSaid(how);
    },
    onLeave: () => setPadSize(keptPad(root.current?.clientWidth ?? 0)),
  });
  const turning = React.useRef(turn);
  turning.current = turn;
  const viewKeys = React.useRef<(k: 'f' | 'esc') => void>(() => undefined);
  viewKeys.current = (k) => {
    if (k === 'f') view.toggle();
    else if (panel) setPanel(null);
    else if (view.full) view.leave();
  };
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input, select, textarea, [role=tablist], [role=dialog]'))
        return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') turning.current(1);
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') turning.current(-1);
      else if (e.key === 'f') viewKeys.current('f');
      else if (e.key === 'Escape') viewKeys.current('esc');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  React.useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(''), 2500);
    return () => clearTimeout(t);
  }, [said]);

  /** The place is kept first, so the page behind already shows it; a slow line doesn't hold it up. */
  const saved = React.useRef<Promise<unknown>>(Promise.resolve());
  const leave = () => {
    saved.current = Promise.race([save(), new Promise((ok) => setTimeout(ok, 800))]);
    sound('close');
    if (moves) setOpening('close');
    else void saved.current.then(onBack);
  };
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
        setSaid(`Bookmark kept in ${home}`);
        if (motion === 'full')
          flyToNotes(middleOf(root.current?.querySelector('[data-testid="reader-mark"]')), 'green');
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
    from_.current = { x: picked.x, y: picked.top };
    drop();
    notes.add({ part: place.part, scope: 'words', from, to, ink: i }).then(
      () => setSaid(`Highlight kept in ${home}`),
      (e: Error) => setSaid(e.message),
    );
  };
  const write = () => {
    if (!picked) return;
    const { from, to, text: quote } = picked;
    from_.current = { x: picked.x, y: picked.top };
    drop();
    setDraft({ new: { part: place.part, scope: 'words', from, to }, quote });
  };
  // Creative Commons forbids locks: only books we may guard are guarded.
  const no = b.rules.copy ? undefined : (e: React.SyntheticEvent) => e.preventDefault();
  const before = b.contents.slice(0, place.part).reduce((n, c) => n + c.words, 0);
  const percent = Math.round((100 * (before + now * (b.contents[place.part]?.words ?? 0))) / Math.max(1, b.words)); // prettier-ignore
  const tool = 'flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--rd-edge)] aria-expanded:bg-[var(--rd-edge)] focus-visible:outline-2 focus-visible:outline-current disabled:opacity-35 [&_svg]:size-5'; // prettier-ignore
  const Tool = (what: Panel, label: string, icon: React.ReactNode) => (
    <button type="button" className={tool} aria-label={label} title={label} aria-expanded={panel === what} data-testid={`reader-${what}`} onClick={() => openPanel(panel === what ? null : what)}>
      {icon}
    </button>
  ); // prettier-ignore

  return (
    <div
      ref={root}
      data-testid="reader"
      data-look={set.look}
      data-copy={b.rules.copy ? 'yes' : 'no'}
      className={cn('lh-reader flex min-h-0 flex-1 flex-col', view.full ? FULL_SCREEN : 'relative')}
      {...view.hold}
      data-design={set.design}
      style={{ ...look_, background: 'var(--rd-paper)', color: 'var(--rd-ink)' } as React.CSSProperties} // prettier-ignore
    >
      <header className="flex items-center gap-1 border-b border-[var(--rd-edge)] px-2 py-1">
        <button type="button" className={tool} onClick={leave} disabled={opening === 'close'} aria-label="Close the book" title="Close the book">
          <ArrowLeft aria-hidden />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <h1 lang={b.lang} dir="auto" className="truncate text-label">{b.title}</h1>
          <p className="truncate text-meta font-normal text-[var(--rd-soft)]">{b.contents[place.part]?.title ?? byline(b)}</p>
        </div>
        <FullViewButton full={view.full} onClick={view.toggle} className={tool} />
        {Tool('contents', 'Contents', <List aria-hidden />)}
        {Tool('search', 'Search in this book', <Search aria-hidden />)}
        <span className="max-sm:hidden">{Tool('marks', 'Bookmarks', <BookMarked aria-hidden />)}</span>
        <button type="button" className={tool} aria-label="My notepad" title="My notepad" aria-expanded={pad !== 'min'} data-testid="reader-notes" onClick={() => setPad(pad === 'min' ? 'side' : 'min')}><NotebookPen aria-hidden /></button>
        <SoundButton book={book_} className={cn(tool, 'max-sm:hidden')} />
        {Tool('look', 'Letters, colours and sound', <Type aria-hidden />)}
        <button type="button" className={tool} onClick={mark} disabled={!shown} aria-label="Bookmark this place" title="Bookmark this place" data-testid="reader-mark">
          <Bookmark aria-hidden />
        </button>
      </header>

      <div className="rd-row" data-pad={pad === 'min' ? undefined : room}>
        <div className="rd-room flex min-w-0 flex-1 flex-col">
        {plain ? null : <Room arts={arts.slice(1)} />}
        {view.full ? <ExitFullView onClick={view.leave} /> : null}
        <div
          ref={page}
          tabIndex={0}
          role="region"
          aria-label={shown?.title ?? 'Text'}
          onClick={view.onTap}
          onScroll={() => {
            if (!shown) return;
            const x = look();
            here.current = { part: place.part, at: x };
            setNow(x);
          }}
          className="relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none"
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
              data-leaf
              data-plain={plain ? 'yes' : 'no'}
              data-motif={plain ? undefined : pageDesign(b, set.design).motif}
              className={cn('rd-sheet lh-book-text', set.serif ? 'font-serif' : 'font-sans')}
              style={{ fontSize: SIZES[set.size], lineHeight: SPACES[set.space], maxWidth: `calc(${MARGINS[set.margin]![1]} + 8rem)`, '--rd-side': MARGINS[set.margin]![2] } as React.CSSProperties}
            >
              {place.part === 0 ? (
                <div className="flex flex-col items-center gap-4 border-b border-[var(--rd-edge)] px-5 py-8 text-center font-sans">
                  <div className="w-40"><Cover book={b} live sizes="160px" /></div>
                  <p className="text-body font-semibold">{b.title}</p>
                  <p className="text-label font-normal text-[var(--rd-soft)]">{byline(b)}{b.year ? `, ${b.year}` : ''}</p>
                </div>
              ) : null}
              {plain ? <h2 className="break-words px-5 pt-8 text-center text-[1.35em] font-bold leading-snug">{shown.title}</h2> : <ChapterOpening title={shown.title} lang={b.lang} n={place.part} of={b.parts} words={b.contents[place.part]?.words ?? 0} arts={arts} />}
              <div data-leaf-in className="rd-text">
              <div data-leaf-in ref={text} data-testid="reader-text" className="break-words">
                {between.at.get(-1)?.map((p) => <BookPicture key={p.id} p={p} onOpen={setCloser} />)}
                {shown.blocks.map((x, i) => {
                  const found = place.letter ?? (place.hit ? place.at * starts.all : -1);
                  const from = starts.list[i]!;
                  const card = x.t === 'q' || x.t === 'v';
                  const words = i || x.t !== 'p' ? '' : x.s.join('');
                  const drop = dropsCap(words);
                  return <React.Fragment key={i}><div data-from={from} data-card={card ? x.t : undefined} data-first={card && shown.blocks[i - 1]?.t !== x.t ? '' : undefined} data-last={card && shown.blocks[i + 1]?.t !== x.t ? '' : undefined} data-cap={drop ? 'yes' : undefined} data-lead={words.length > 80 && !drop && !LATIN.test(words) ? 'yes' : undefined} className={cn('flow-root', from <= found && found < from + learnLetters(x) && 'lh-found')}>{between.spots.has(i) ? <SmallPicture art={arts[(2 + i) % arts.length]!} /> : null}<Block b={x} from={from} notes={ofPart} onNote={openNote} /></div>{between.at.get(i)?.map((p) => <BookPicture key={p.id} p={p} onOpen={setCloser} />)}{between.quotes.has(i) ? <QuoteCard text={between.quotes.get(i)!} by={b.authors[0] ?? ''} /> : null}</React.Fragment>;
                })}
              </div>
              {between.facts ? <WhoAndWhen facts={between.facts} lang={b.lang} onFind={(w) => { setWantedWords(w); openPanel('search'); }} /> : null}
              <ChapterEnd aid={shown.aid ?? null} lang={b.lang} n={place.part} of={b.parts} next={b.contents[place.part + 1]?.title ?? null} plain={plain} arts={arts.slice(1)} onNext={() => flip(1, place.part + 1, 0)} onWrite={(q) => begin('part', `${q}\n`)} />
              {place.part + 1 === b.parts ? (
                <p className="mt-[3em] border-t border-[var(--rd-edge)] pt-[1em] text-center text-[0.8em] text-[var(--rd-soft)]">
                  The end. {b.rules.copy ? `${LEARN_LICENCES[b.licence].name}. ${b.credit}` : 'Public domain text; our own edition for reading here.'}
                </p>
              ) : null}
              </div>
            </article>
          )}
        </div>
        <div ref={leaf.host} aria-hidden className="rd-turn" />
        </div>
        {panel ? (
          <Side title={{ contents: 'Contents', search: 'Search in this book', marks: 'Bookmarks', look: 'Letters, colours and sound' }[panel]} onClose={() => setPanel(null)}>
            {panel === 'contents' ? (
              <>
                <Button size="sm" variant="ghost" className="mb-2 text-inherit hover:bg-[var(--rd-edge)] hover:text-inherit sm:hidden" onClick={() => setPanel('marks')}><Bookmark aria-hidden /> Bookmarks ({marks.length})</Button>
                <ol>
                  {b.contents.map((c) => (
                    <li key={c.n}>
                      <Line on={c.n === place.part} onClick={() => toPart(c.n)}>
                        <span className="flex items-start gap-2">
                          <span className="min-w-0 flex-1">{c.title}<span className="block text-meta font-normal text-[var(--rd-soft)]">Page {learnPageAt(b.contents, c.n, 0)}, {learnMinutes(c.words)} min</span></span>
                          {read.has(c.n) ? <CircleCheck role="img" aria-label="Read" className="mt-0.5 size-5 shrink-0 text-[var(--rd-strong)]" /> : null}
                        </span>
                      </Line>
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
                      <button type="button" className={tool} aria-label="Write a note here" title="Write a note here" data-testid="mark-note" onClick={() => { wanted.current = true; toPart(m.part, m.at); }}><NotebookPen aria-hidden /></button>
                      <button type="button" className={tool} aria-label="Remove this bookmark" onClick={() => void unmark(m)}><Trash2 aria-hidden /></button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-2 text-label font-normal">Press the bookmark at the top to keep the place you are at.</p>
              )
            ) : panel === 'search' ? (
              <Find key={wantedWords} id={b.id} first={wantedWords} onOpen={(f) => toPart(f.part, f.at, f.hit)} />
            ) : (
              <div className="space-y-5 p-2 text-label">
                <Choice label="Colours">
                  {(Object.keys(LOOKS) as Settings['look'][]).map((l) => (
                    <button key={l} type="button" aria-pressed={set.look === l} onClick={() => change({ look: l })} style={{ background: LOOKS[l][1], color: LOOKS[l][2] }} className={cn('h-12 min-w-16 flex-1 rounded-xl border-2', set.look === l ? 'border-current' : 'border-[var(--rd-edge)]')}>
                      {LOOKS[l][0]}
                    </button>
                  ))}
                </Choice>
                <div role="group" aria-label="Page design">
                  <p className="mb-1.5">Page design</p>
                  <div className="grid grid-cols-4 gap-2">
                    {(Object.keys(DESIGNS) as Design[]).map((d) => (
                      <button key={d} type="button" aria-pressed={set.design === d} onClick={() => change({ design: d })} data-testid={`design-${d}`} style={sample(b, d)} className={cn('flex h-16 items-end justify-center rounded-xl border-2 p-1 text-center text-meta font-medium leading-tight', set.design === d ? 'border-current outline-2 outline-offset-2 outline-[var(--rd-ink)]' : 'border-transparent')}>{DESIGNS[d].name}</button>
                    ))}
                  </div>
                </div>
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
                <FeelChoices book={book_} />
                <p className="text-meta font-normal text-[var(--rd-soft)]">Now: {LOOKS[set.look][0]}, {DESIGNS[set.design].name}. Arrow keys turn the page, F opens the full view.{b.rules.copy ? '' : ' Copying, printing and downloading are switched off here.'}</p>
              </div>
            )}
          </Side>
        ) : null}
        <Notepad vars={look_} room={room} title={b.title} notes={notes} sheets={sheets} size={pad} dark={set.look === 'dark'} here={spotOf} onSize={setPad} onEdit={openNote} onOpen={(n) => toPart(n.part, 0, undefined, n.from)} />
        {pad === 'min' && !panel ? <PadPill n={notes.list.filter((n) => n.text).length} onOpen={() => setPad('side')} /> : null}
        {said ? <p role="status" className="lh-said absolute bottom-4 left-1/2 z-30 max-w-[90%] truncate -translate-x-1/2 whitespace-nowrap rounded-full bg-[var(--rd-ink)] px-5 py-2 text-label text-[var(--rd-paper)]">{said}</p> : null}
      </div>

      {picked && !draft ? <PickedTools picked={picked} onInk={highlight} onNote={write} onClose={drop} /> : null}
      {draft ? <NoteSheet draft={draft} notes={notes} onClose={() => setDraft(null)} onSaid={setSaid} /> : null}
      {closer ? <LookCloser p={closer} onClose={() => setCloser(null)} /> : null}
      {opening ? <Opening key={opening} book={b} way={opening} onDone={() => (opening === 'open' ? setOpening(null) : void saved.current.then(onBack))} /> : null}

      <footer className="border-t border-[var(--rd-edge)]">
        <div role="progressbar" aria-label="How far you are in the book" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1 bg-[var(--rd-edge)]">
          <div className="h-full rounded-e-full bg-[var(--rd-strong)]" style={{ width: `${percent}%` }} />
        </div>
        <div className="flex items-center justify-between gap-2 px-2 py-1">
          <button type="button" className={cn(tool, 'w-auto gap-1 px-3 text-label')} disabled={!place.part && !now} onClick={() => turn(-1)} data-testid="reader-prev">
            <ChevronLeft aria-hidden /> <span className="max-sm:sr-only">Previous page</span>
          </button>
          <SoundButton book={book_} className={cn(tool, 'sm:hidden')} testId="reader-sound-phone" />
          <FullViewButton phone full={view.full} onClick={view.toggle} className={tool} />
          <p className="min-w-0 truncate text-center text-meta font-normal tabular-nums text-[var(--rd-soft)]" data-testid="reader-place">
            Page {learnPageAt(b.contents, place.part, now)} of {learnPages(b.contents)}, {percent}%
          </p>
          <button type="button" className={cn(tool, 'w-auto gap-1 px-3 text-label')} disabled={place.part + 1 === b.parts && now >= 1} onClick={() => turn(1)} data-testid="reader-next">
            <span className="max-sm:sr-only">Next page</span> <ChevronRight aria-hidden />
          </button>
        </div>
      </footer>
    </div>
  ); // prettier-ignore
}

/** The paragraphs alone; pictures and cards stand between them. */
const paragraphs = (box: HTMLElement | null) =>
  box?.querySelectorAll<HTMLElement>(':scope > [data-from]') ?? [];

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
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);
const Step = ({ label, value, down, up }: { label: string; value: string; down: (() => void) | null; up: (() => void) | null }) => (
  <Choice label={label}>
    <button type="button" aria-label={`${label}: less`} disabled={!down} onClick={() => down?.()} className="size-12 rounded-xl border-2 border-[var(--rd-edge)] text-h3 disabled:opacity-35">−</button>
    <span aria-live="polite" className="flex h-12 flex-1 items-center justify-center tabular-nums">{value}</span>
    <button type="button" aria-label={`${label}: more`} disabled={!up} onClick={() => up?.()} className="size-12 rounded-xl border-2 border-[var(--rd-edge)] text-h3 disabled:opacity-35">+</button>
  </Choice>
); // prettier-ignore

export function Find({
  id,
  first = '',
  onOpen,
}: {
  id: string;
  first?: string;
  onOpen: (f: LearnFound) => void;
}) {
  const { call } = useMine();
  const [q, setQ] = React.useState(first);
  const [list, setList] = React.useState<LearnFound[] | null>(null);
  const [state, setState] = React.useState('');
  const look = () => {
    if (q.trim().length < 2) return;
    setState('Looking…');
    call?.<LearnFound[]>('GET', `/v1/learning/books/${encodeURIComponent(id)}/find?q=${encodeURIComponent(q.trim())}`).then(
      (l) => {
        setList(l);
        setState(l.length ? `${l.length === 60 ? 'The first 60' : l.length} found` : 'Not found in this book');
      },
      (x: Error) => setState(x.message),
    ); // prettier-ignore
  };
  // A name somebody pressed at the end of a chapter is looked for at once.
  React.useEffect(() => void (first && look()), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <form
        role="search"
        className="flex gap-2 p-1"
        onSubmit={(e) => {
          e.preventDefault();
          look();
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
