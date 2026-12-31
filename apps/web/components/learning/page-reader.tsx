'use client';
import * as React from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  FileText,
  LayoutGrid,
  Maximize,
  Minimize,
  NotebookPen,
  Rows3,
  Search,
  Trash2,
  ZoomIn,
  ZoomOut,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { learnChapterArt } from '@sampledge/contracts';
import type {
  LearnBookPage as BookFull,
  LearnBookPart,
  LearnBookPic,
  LearnMark,
} from '@sampledge/contracts';
import { Button, cn } from '@sampledge/ui';
import { useAsk } from './ask';
import { byline } from './books';
import { bookPicture, Opening } from './cover';
import { Block, cardInk, useNotes } from './marking';
import { useKit } from './kit';
import { flyToNotes, middleOf, type Spot } from './fly';
import { useMine } from './me';
import { useReading } from './reading';
import { keepPad, keptPad, Notepad, PadPill, usePadRoom, useSheets, type PadScope, type PadSize } from './notepad'; // prettier-ignore
import { pageVars } from './page-look';
import { FeelChoices, SoundButton, useFeel } from './feel';
import { useLeaf } from './leaf';
import { Room } from './pages';
import { Find, Line, Side, type Place } from './reader';

/**
 * Comics, picture books and PDFs (docs/learning-hub.md → Digital library → Pages): one page at a
 * time or one long strip, with zoom and full screen. A page is a part of the book, so progress,
 * bookmarks, notes and "Continue reading" work as they do for text.
 */
const ZOOMS = [1, 1.35, 1.75, 2.3, 3, 4];
const KEY = 'sc.learn.pages';
type Mode = 'page' | 'strip';
type Panel = 'feel' | 'pages' | 'marks' | 'search' | 'text';
const keptMode = (): Mode => {
  try {
    return localStorage.getItem(KEY) === 'strip' ? 'strip' : 'page';
  } catch {
    return 'page';
  }
};

function Picture({
  pic,
  alt,
  width,
  eager,
  guard,
  leaf,
  onSize,
}: {
  pic: LearnBookPic & { known: boolean };
  alt: string;
  width: number;
  eager?: boolean;
  guard: boolean;
  /** Which page it is, for the one that turns. */
  leaf?: number;
  onSize: (id: string, w: number, h: number) => void;
}) {
  const [state, setState] = React.useState<'wait' | 'ok' | 'bad'>('wait');
  const [n, setN] = React.useState(0);
  const no = (e: React.SyntheticEvent) => guard && e.preventDefault();
  return (
    <span data-leaf={leaf} className="relative mx-auto block bg-white shadow-xl" style={{ width, height: (width * pic.h) / pic.w }}>
      {state === 'ok' ? null : (
        <span role={state === 'bad' ? 'alert' : 'status'} className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center text-label text-[#1c1917]">
          {state === 'bad' ? <>This page could not be loaded. <Button size="sm" onClick={() => { setState('wait'); setN(n + 1); }}>Try again</Button></> : 'Loading the page…'}
        </span>
      )}
      {state === 'bad' ? null : (
        <img key={n} src={`${bookPicture(pic.id)}${n ? `?again=${n}` : ''}`} width={pic.w} height={pic.h} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} onContextMenu={no} onLoad={(e) => { setState('ok'); if (!pic.known) onSize(pic.id, e.currentTarget.naturalWidth, e.currentTarget.naturalHeight); }} onError={() => setState('bad')} className="relative block h-full w-full select-none" data-testid="page-picture" />
      )}
    </span>
  ); // prettier-ignore
}

export function PageReader({
  book: b,
  start,
  marks: had,
  onBack,
}: {
  book: BookFull;
  start: Place;
  marks: LearnMark[];
  read?: number[];
  onBack: () => void;
}) {
  const { call } = useMine();
  const path = `/v1/learning/library/${encodeURIComponent(b.id)}`;
  // A page that nobody has opened yet has no size; it is taken for an upright one until it is there.
  const [sizes, setSizes] = React.useState<Record<string, { w: number; h: number }>>({});
  const pages = React.useMemo(
    () => b.pages.map((p) => ({ ...p, ...(p.w && p.h ? {} : (sizes[p.id] ?? { w: 1000, h: 1414 })), known: !!(p.w && p.h) || !!sizes[p.id] })),
    [b.pages, sizes],
  ); // prettier-ignore
  const onSize = React.useCallback((id: string, w: number, h: number) => w && h && setSizes((s) => ({ ...s, [id]: { w, h } })), []); // prettier-ignore
  const last = b.pages.length - 1;
  const [n, setN] = React.useState(() => Math.min(Math.max(0, start.part), last));
  const [mode, setMode] = React.useState(keptMode);
  const [zoom, setZoom] = React.useState(0);
  const [panel, setPanel] = React.useState<Panel | null>(null);
  const [marks, setMarks] = React.useState(had);
  const [said, setSaid] = React.useState('');
  const [full, setFull] = React.useState(false);
  const [box, setBox] = React.useState({ w: 0, h: 0 });
  const root = React.useRef<HTMLDivElement>(null);
  /** Where on the screen the next thing that is kept comes from. */
  const from_ = React.useRef<Spot | null>(null);
  const { notes: toNotes } = useReading();
  const home = toNotes ? 'My Notes' : 'My Reading';
  const page = React.useRef<HTMLDivElement>(null);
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
  const guard = !b.rules.copy;
  const vars = React.useMemo(() => pageVars(b, 'book', 'dark'), [b]);
  const arts = React.useMemo(() => learnChapterArt(b, 0), [b]);
  const { motion } = useKit();
  const book_ = useFeel();
  const { sound, moves } = book_;
  const leaf = useLeaf(moves, page);
  const [cover, setCover] = React.useState<'open' | 'close' | null>(moves ? 'open' : null);
  React.useEffect(() => sound('open'), [sound]);
  const sheets = useSheets(notes);
  const room = usePadRoom(root);
  const [pad, setPadSize] = React.useState<PadSize>('min');
  React.useEffect(() => setPadSize(keptPad(root.current?.clientWidth ?? 0)), []);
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

  React.useLayoutEffect(() => {
    const el = page.current!;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  /** The whole page on a screen, the whole width on a phone held upright. */
  const widthOf = (p: LearnBookPic) => {
    const room = Math.max(120, box.w - 16);
    const fit = mode === 'strip' ? Math.min(room, 860) : Math.min(room, Math.max((box.h - 16) * (p.w / p.h), Math.min(room, 420))); // prettier-ignore
    return Math.round(fit * ZOOMS[zoom]!);
  };

  // ── kept on the server ──
  const at = React.useRef(n);
  at.current = n;
  const sent = React.useRef(-1);
  const save = React.useCallback((): Promise<unknown> => {
    const p = at.current;
    if (sent.current === p) return Promise.resolve();
    sent.current = p;
    return call!('POST', `${path}/progress`, { part: p, at: p === last ? 1 : 0 }).catch(() => (sent.current = -1)); // prettier-ignore
  }, [call, path, last]);
  React.useEffect(() => {
    const t = setTimeout(() => void save(), 1200);
    return () => clearTimeout(t);
  }, [n, save]);
  React.useEffect(() => {
    const leave = () => document.visibilityState === 'hidden' && void save();
    document.addEventListener('visibilitychange', leave);
    return () => {
      document.removeEventListener('visibilitychange', leave);
      void save();
    };
  }, [save]);
  const saved = React.useRef<Promise<unknown>>(Promise.resolve());
  const leave = () => {
    saved.current = Promise.race([save(), new Promise((ok) => setTimeout(ok, 800))]);
    sound('close');
    if (moves) setCover('close');
    else void saved.current.then(onBack);
  };

  // ── moving ──
  const strip = React.useRef<(HTMLLIElement | null)[]>([]);
  const go = (to: number) => {
    const x = Math.min(last, Math.max(0, to));
    if (window.innerWidth < 1024) setPanel(null);
    if (room === 'full') setPadSize('min');
    if (mode === 'strip') {
      setN(x);
      return strip.current[x]?.scrollIntoView({ block: 'start' });
    }
    const show = () => {
      setN(x);
      page.current?.scrollTo({ top: 0, left: 0 });
    };
    if (x === n) return show();
    sound('page');
    const there = () => !!page.current?.querySelector<HTMLImageElement>(`[data-leaf="${x}"] img`)?.complete; // prettier-ignore
    leaf.turn({ d: x > n ? 1 : -1, rtl: b.rtl }, show, there);
  };
  // Another width or another way of reading: the same page stays in front.
  React.useLayoutEffect(() => {
    if (mode === 'strip') strip.current[at.current]?.scrollIntoView({ block: 'start' });
  }, [mode, box.w, zoom]);
  const scrolled = () => {
    if (mode !== 'strip' || !page.current) return;
    const el = page.current;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 4) return setN(last);
    const line = el.getBoundingClientRect().top + el.clientHeight * 0.4;
    const i = strip.current.findIndex((x) => x && x.getBoundingClientRect().bottom > line);
    if (i >= 0) setN(i);
  };
  React.useEffect(() => {
    if (mode !== 'page' || !b.pages[n + 1]) return;
    const next = new Image();
    next.src = bookPicture(b.pages[n + 1]!.id);
  }, [n, mode, b.pages]);
  const zoomBy = (d: number) => setZoom((z) => Math.min(ZOOMS.length - 1, Math.max(0, z + d)));
  const changeMode = () => {
    const next = mode === 'page' ? 'strip' : 'page';
    setMode(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Until the page is closed.
    }
  };
  const fullScreen = () => void (full ? document.exitFullscreen() : root.current?.requestFullscreen())?.catch(() => undefined); // prettier-ignore
  const keys = React.useRef<(k: string) => boolean>(() => false);
  keys.current = (k) => {
    // A book that is read from right to left turns the other way.
    if (k === 'ArrowRight') go(n + (b.rtl ? -1 : 1));
    else if (k === 'ArrowLeft') go(n + (b.rtl ? 1 : -1));
    else if (k === 'PageDown' || k === ' ') go(n + 1);
    else if (k === 'PageUp') go(n - 1);
    else if (k === 'Home') go(0);
    else if (k === 'End') go(last);
    else if (k === '+' || k === '=') zoomBy(1);
    else if (k === '-') zoomBy(-1);
    else if (k === '0') setZoom(0);
    else if (k === 'f') fullScreen();
    else if (k === 'Escape' && panel) setPanel(null);
    else return false;
    return true;
  };
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as Element).closest?.('input, select, textarea, [role=dialog]')) return;
      if (e.key === ' ' && (e.target as Element).closest?.('button, a')) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (keys.current(e.key)) e.preventDefault();
    };
    const screen = () => setFull(!!document.fullscreenElement);
    window.addEventListener('keydown', on);
    document.addEventListener('fullscreenchange', screen);
    return () => {
      window.removeEventListener('keydown', on);
      document.removeEventListener('fullscreenchange', screen);
    };
  }, []);
  // Ctrl and the wheel, or two fingers on a trackpad: React's own listener could not stop the page's zoom.
  React.useEffect(() => {
    const el = page.current!;
    let sum = 0;
    const on = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      sum += e.deltaY;
      if (Math.abs(sum) < 40) return;
      zoomBy(sum < 0 ? 1 : -1);
      sum = 0;
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, []);
  // Fingers: a swipe turns the page, two fingers zoom. A mouse drags a page that is larger than the screen.
  const touch = React.useRef<{ x: number; y: number; two: number; left: number; top: number; moved: boolean } | null>(null); // prettier-ignore
  const spread = (t: React.TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY); // prettier-ignore
  const hands = {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches;
      touch.current = { x: t[0]!.clientX, y: t[0]!.clientY, two: t.length === 2 ? spread(t) : 0, left: 0, top: 0, moved: false }; // prettier-ignore
    },
    onTouchMove: (e: React.TouchEvent) => {
      const s = touch.current;
      if (!s?.two || e.touches.length !== 2) return;
      const now = spread(e.touches);
      if (now > s.two * 1.25 || now < s.two / 1.25) {
        zoomBy(now > s.two ? 1 : -1);
        s.two = now;
        s.moved = true;
      }
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = touch.current;
      touch.current = null;
      if (!s || s.two || s.moved || zoom || mode === 'strip') return;
      const t = e.changedTouches[0]!;
      const dx = t.clientX - s.x;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(t.clientY - s.y) * 1.6)
        go(n + (dx < 0 === !b.rtl ? 1 : -1));
    },
    onMouseDown: (e: React.MouseEvent) => {
      const el = page.current!;
      if (e.button || !zoom) return;
      e.preventDefault();
      touch.current = { x: e.clientX, y: e.clientY, two: 0, left: el.scrollLeft, top: el.scrollTop, moved: false }; // prettier-ignore
    },
    onMouseMove: (e: React.MouseEvent) => {
      const s = touch.current;
      if (!s || !e.buttons) return;
      page.current!.scrollTo(s.left - (e.clientX - s.x), s.top - (e.clientY - s.y));
    },
    onDoubleClick: () => setZoom((z) => (z ? 0 : 3)),
  };
  React.useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(''), 2500);
    return () => clearTimeout(t);
  }, [said]);

  const mark = () =>
    call?.<LearnMark>('POST', `${path}/marks`, { part: n, at: 0, text: `Page ${n + 1}` }).then(
      (m) => {
        setMarks((l) => [...l, m]);
        setSaid(`Bookmark kept in ${home}`);
        if (motion === 'full')
          flyToNotes(middleOf(root.current?.querySelector('[data-testid="pages-mark"]')), 'green');
      },
      (e: Error) => setSaid(e.message),
    );
  const unmark = (m: LearnMark) =>
    call?.('DELETE', `${path}/marks/${m.id}`).then(
      () => setMarks((l) => l.filter((x) => x.id !== m.id)),
      (e: Error) => setSaid(e.message),
    );
  const spotOf = React.useCallback(
    (scope: PadScope) => ({
      spot: { part: scope === 'all' ? 0 : n, from: 0, to: 0 },
      where: scope === 'all' ? 'The whole book' : `Page ${n + 1}`,
    }),
    [n],
  );
  const noteAt = (p: number) => {
    go(p);
    sheets.lay({ id: null, scope: 'page', spot: { part: p, from: 0, to: 0 }, where: `Page ${p + 1}`, text: '', sent: '', gone: false }); // prettier-ignore
    setPad(pad === 'min' ? 'side' : pad);
  };
  const alt = (i: number) => `Page ${i + 1} of ${b.pages.length} of ${b.title}`;
  const percent = Math.round((100 * (n + 1)) / b.pages.length);
  const tool = 'flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--rd-edge)] aria-expanded:bg-[var(--rd-edge)] aria-pressed:bg-[var(--rd-edge)] focus-visible:outline-2 focus-visible:outline-current disabled:opacity-35 [&_svg]:size-5'; // prettier-ignore
  const Tool = (what: Panel, label: string, icon: React.ReactNode) => (
    <button type="button" className={tool} aria-label={label} title={label} aria-expanded={panel === what} data-testid={`pages-${what}`} onClick={() => openPanel(panel === what ? null : what)}>{icon}</button>
  ); // prettier-ignore
  const Turn = ({ d }: { d: 1 | -1 }) => {
    const left = d < 0 === !b.rtl;
    const label = d < 0 ? 'Previous page' : 'Next page';
    return (
      <button type="button" aria-label={label} title={label} disabled={d < 0 ? !n : n === last} onClick={() => go(n + d)} data-testid={d < 0 ? 'pages-prev' : 'pages-next'} className={cn(tool, 'bg-black/40 sm:absolute sm:top-1/2 sm:z-10 sm:size-12 sm:-translate-y-1/2', left ? 'sm:left-3' : 'sm:right-3')}>
        {left ? <ChevronLeft aria-hidden /> : <ChevronRight aria-hidden />}
      </button>
    ); // prettier-ignore
  };
  return (
    <div
      ref={root}
      data-testid="page-reader"
      data-mode={mode}
      data-copy={b.rules.copy ? 'yes' : 'no'}
      className="lh-reader relative flex min-h-0 flex-1 flex-col"
      style={{ ...vars, background: 'var(--rd-paper)', color: 'var(--rd-ink)' } as React.CSSProperties} // prettier-ignore
    >
      <header className="flex items-center gap-1 border-b border-[var(--rd-edge)] px-2 py-1">
        <button type="button" className={tool} onClick={leave} disabled={cover === 'close'} aria-label="Close the book" title="Close the book"><ArrowLeft aria-hidden /></button>
        <div className="min-w-0 flex-1 px-1">
          <h1 lang={b.lang} dir="auto" className="truncate text-label">{b.title}</h1>
          <p className="truncate text-meta font-normal text-[var(--rd-soft)]">{byline(b)}</p>
        </div>
        {Tool('pages', 'All pages', <LayoutGrid aria-hidden />)}
        {b.words ? <span className="max-sm:hidden">{Tool('search', 'Search in this book', <Search aria-hidden />)}</span> : null}
        {b.words ? <span className="max-sm:hidden">{Tool('text', 'Words on this page', <FileText aria-hidden />)}</span> : null}
        <span className="max-sm:hidden">{Tool('marks', 'Bookmarks', <BookMarked aria-hidden />)}</span>
        <span className="max-sm:hidden">{Tool('feel', 'Sound and movement', book_.feel.sound ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />)}</span>
        <button type="button" className={tool} aria-label="My notepad" title="My notepad" aria-expanded={pad !== 'min'} data-testid="pages-notes" onClick={() => setPad(pad === 'min' ? 'side' : 'min')}><NotebookPen aria-hidden /></button>
        <button type="button" className={tool} onClick={() => void mark()} aria-label="Bookmark this page" title="Bookmark this page" data-testid="pages-mark"><Bookmark aria-hidden /></button>
        <button type="button" className={tool} aria-pressed={mode === 'strip'} aria-label="One long strip" title="One long strip" onClick={changeMode} data-testid="pages-strip"><Rows3 aria-hidden /></button>
        {typeof document !== 'undefined' && document.fullscreenEnabled ? (
          <button type="button" className={cn(tool, 'max-sm:hidden')} aria-label={full ? 'Leave full screen' : 'Full screen'} title={full ? 'Leave full screen' : 'Full screen'} onClick={fullScreen} data-testid="pages-full">{full ? <Minimize aria-hidden /> : <Maximize aria-hidden />}</button>
        ) : null}
      </header>

      <div className="rd-row" data-pad={pad === 'min' ? undefined : room}>
        <div className="rd-room min-w-0 flex-1">
          <Room arts={arts} />
          {mode === 'page' ? <span className="max-sm:hidden"><Turn d={-1} /><Turn d={1} /></span> : null}
          <div ref={page} tabIndex={0} role="region" aria-label="Pages" onScroll={scrolled} {...hands} className={cn('absolute inset-0 overflow-auto overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white', zoom && 'cursor-grab active:cursor-grabbing')} style={{ touchAction: zoom || mode === 'strip' ? 'pan-x pan-y' : 'pan-y' }}>
            {!box.w ? null : mode === 'page' ? (
              <div className="flex min-h-full w-max min-w-full items-center p-2">
                <Picture key={b.pages[n]!.id} leaf={n} onSize={onSize} pic={pages[n]!} alt={alt(n)} width={widthOf(pages[n]!)} eager guard={guard} />
              </div>
            ) : (
              <ol className="w-max min-w-full space-y-2 p-2">
                {pages.map((p, i) => <li key={p.id} ref={(el) => { strip.current[i] = el; }}><Picture onSize={onSize} pic={p} alt={alt(i)} width={widthOf(p)} eager={i === n} guard={guard} /></li>)}
              </ol>
            )}
          </div>
          <div ref={leaf.host} aria-hidden className="rd-turn" />
        </div>
        {panel ? (
          <Side title={{ pages: 'All pages', marks: 'Bookmarks', feel: 'Sound and movement', search: 'Search in this book', text: 'Words on this page' }[panel]} onClose={() => setPanel(null)}>
            {panel === 'pages' ? (
              <>
                <div className="mb-2 flex flex-wrap gap-1 sm:hidden">
                  <Button size="sm" variant="ghost" className="text-inherit hover:bg-[var(--rd-edge)] hover:text-inherit" onClick={() => setPanel('marks')}>Bookmarks ({marks.length})</Button>
                  <Button size="sm" variant="ghost" className="text-inherit hover:bg-[var(--rd-edge)] hover:text-inherit" onClick={() => setPanel('feel')}>Sound</Button>
                  {b.words ? <Button size="sm" variant="ghost" className="text-inherit hover:bg-[var(--rd-edge)] hover:text-inherit" onClick={() => setPanel('search')}>Search</Button> : null}
                  {b.words ? <Button size="sm" variant="ghost" className="text-inherit hover:bg-[var(--rd-edge)] hover:text-inherit" onClick={() => setPanel('text')}>Words on this page</Button> : null}
                </div>
                <ol className="grid grid-cols-3 gap-2 p-1">
                  {b.pages.map((p, i) => (
                    <li key={p.id}>
                      <button type="button" aria-current={i === n ? 'true' : undefined} onClick={() => go(i)} className={cn('block w-full overflow-hidden rounded-lg border-2 text-center text-meta', i === n ? 'border-current' : 'border-[var(--rd-edge)]')}>
                        <img src={bookPicture(p.id)} alt="" loading="lazy" decoding="async" draggable={false} width={p.w} height={p.h} className="aspect-[2/3] w-full bg-white object-cover object-top" />
                        <span className="block py-1">Page {i + 1}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </>
            ) : panel === 'marks' ? (
              marks.length ? (
                <ul>
                  {[...marks].sort((x, y) => x.part - y.part).map((m) => (
                    <li key={m.id} className="flex items-center">
                      <Line onClick={() => go(m.part)}>Page {m.part + 1}</Line>
                      <button type="button" className={tool} aria-label={`Write a note on page ${m.part + 1}`} title="Write a note here" onClick={() => noteAt(m.part)}><NotebookPen aria-hidden /></button>
                      <button type="button" className={tool} aria-label={`Remove the bookmark on page ${m.part + 1}`} onClick={() => void unmark(m)}><Trash2 aria-hidden /></button>
                    </li>
                  ))}
                </ul>
              ) : <p className="p-2 text-label font-normal">Press the bookmark at the top to keep the page you are on.</p>
            ) : panel === 'feel' ? (
              <div className="p-2 text-label"><FeelChoices book={book_} /></div>
            ) : panel === 'search' ? (
              <Find id={b.id} onOpen={(f) => go(f.part)} />
            ) : (
              <PageWords id={b.id} n={n} lang={b.lang} rtl={b.rtl} />
            )}
          </Side>
        ) : null}
        <Notepad vars={vars} room={room} title={b.title} notes={notes} sheets={sheets} size={pad} dark comic here={spotOf} onSize={setPad} onEdit={() => undefined} onOpen={(x) => go(x.part)} />
        {pad === 'min' && !panel ? <PadPill n={notes.list.filter((x) => x.text).length} onOpen={() => setPad('side')} /> : null}
        {said ? <p role="status" className="absolute bottom-4 left-1/2 z-30 max-w-[90%] -translate-x-1/2 truncate whitespace-nowrap rounded-full bg-[var(--rd-ink)] px-5 py-2 text-label text-[var(--rd-paper)]">{said}</p> : null}
      </div>

      {cover ? <Opening key={cover} book={b} way={cover} onDone={() => (cover === 'open' ? setCover(null) : void saved.current.then(onBack))} /> : null}

      <footer className="border-t border-[var(--rd-edge)]">
        <div role="progressbar" aria-label="How far you are in the book" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1 bg-[var(--rd-edge)]">
          <div className="h-full rounded-e-full bg-[var(--rd-strong)]" style={{ width: `${percent}%` }} />
        </div>
        <div className="flex items-center justify-between gap-1 px-2 py-1">
          <span className="sm:hidden"><Turn d={b.rtl ? 1 : -1} /></span>
          <SoundButton book={book_} className={cn(tool, 'sm:hidden')} testId="pages-sound-phone" />
          <button type="button" className={tool} aria-label="Smaller" title="Smaller" disabled={!zoom} onClick={() => zoomBy(-1)} data-testid="pages-out"><ZoomOut aria-hidden /></button>
          <p className="min-w-0 flex-1 truncate text-center text-meta font-normal tabular-nums text-[var(--rd-soft)]" data-testid="pages-place" aria-live="polite">
            Page {n + 1} of {b.pages.length}{zoom ? `, ${Math.round(ZOOMS[zoom]! * 100)}%` : ''}{n === last && b.credit ? ` · ${b.credit}` : ''}
          </p>
          <button type="button" className={tool} aria-label="Larger" title="Larger" disabled={zoom === ZOOMS.length - 1} onClick={() => zoomBy(1)} data-testid="pages-in"><ZoomIn aria-hidden /></button>
          <span className="sm:hidden"><Turn d={b.rtl ? -1 : 1} /></span>
        </div>
      </footer>
    </div>
  ); // prettier-ignore
}

/** For people who listen, or want larger letters than the drawing has. */
function PageWords({ id, n, lang, rtl }: { id: string; n: number; lang: string; rtl: boolean }) {
  const { data, error, stale } = useAsk<LearnBookPart>(`books/${encodeURIComponent(id)}/parts/${n}`); // prettier-ignore
  if (error) return <p role="alert" className="p-2 text-label font-normal">{error}</p>; // prettier-ignore
  if (!data || stale) return <p role="status" className="p-2 text-label font-normal">One moment…</p>; // prettier-ignore
  if (!data.blocks.length) return <p className="p-2 text-label font-normal">No words were given for this page.</p>; // prettier-ignore
  return (
    <div lang={lang} dir={rtl ? 'rtl' : 'ltr'} className="p-2 text-body leading-relaxed">
      {data.blocks.map((b, i) => <Block key={i} b={b} from={0} notes={[]} onNote={() => undefined} />)}
    </div>
  ); // prettier-ignore
}
