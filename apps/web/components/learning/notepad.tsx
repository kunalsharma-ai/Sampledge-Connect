'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Check, CloudAlert, Lock, Maximize2, Minimize2, Minus, NotebookPen, Plus, Search, Trash2 } from 'lucide-react'; // prettier-ignore
import { LEARN_NOTE_MOST, type LearnNote, type LearnNoteInput } from '@sampledge/contracts';
import { NoteList, type Notes } from './marking';
import { useReading } from './reading';

/**
 * The notepad beside a book (docs/learning-hub.md → Books → Notepad): as many notes as somebody
 * likes, each on a page, a chapter or the whole book, kept while they write. They are the same notes
 * as in My Reading and belong to their owner alone.
 */
export type PadSize = 'min' | 'side' | 'wide';
const KEY = 'sc.learn.notepad';
/** Open beside the text where there is room, until somebody puts it away. */
export const keptPad = (room: number): PadSize => {
  try {
    const s = localStorage.getItem(KEY);
    if (room >= 1200) return s === 'min' || s === 'wide' ? s : 'side';
  } catch {
    if (room >= 1200) return 'side';
  }
  return 'min';
};
export const keepPad = (s: PadSize) => {
  try {
    localStorage.setItem(KEY, s);
  } catch {
    // Until the book is closed.
  }
};

export type PadScope = 'page' | 'part' | 'all';
type Spot = Pick<LearnNoteInput, 'part' | 'from' | 'to'>;
/** One sheet of the pad. It saves itself, also after another sheet lies on top. */
interface Sheet {
  id: string | null;
  scope: PadScope;
  spot: Spot;
  where: string;
  text: string;
  /** What the server has. */
  sent: string;
  gone: boolean;
}
type State = 'idle' | 'busy' | 'kept' | 'late';
const SETTLE = 900;
const AGAIN = 5000;

export function useSheets(notes: Notes) {
  const [sheet, setSheet] = React.useState<Sheet | null>(null);
  const [state, setState] = React.useState<State>('idle');
  const [why, setWhy] = React.useState('');
  const top = React.useRef<Sheet | null>(null);
  const store = React.useRef(notes);
  store.current = notes;
  const busy = React.useRef(new Map<Sheet, Promise<void>>());
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Sheets whose last words have not arrived yet. */
  const late = React.useRef(new Set<Sheet>());

  const push = React.useCallback((s: Sheet): Promise<void> => {
    const on = busy.current.get(s);
    if (on) return on.then(() => push(s));
    const text = s.text.trim();
    if (s.gone || !text || text === s.sent.trim()) {
      late.current.delete(s);
      return Promise.resolve();
    }
    const say = (x: State, w = '') => {
      if (top.current !== s) return;
      setState(x);
      setWhy(w);
    };
    say('busy');
    const work = (
      s.id
        ? store.current.edit(s.id, { text })
        : store.current.add({ scope: s.scope, ...s.spot, text })
    ).then(
      // prettier-ignore
      (n) => {
        s.id = n.id;
        s.sent = text;
        late.current.delete(s);
        say('kept');
      },
      (e: Error) => {
        late.current.add(s);
        say('late', e.message);
      },
    );
    const run = work.finally(() => busy.current.delete(s));
    busy.current.set(s, run);
    return run;
  }, []);

  // Words that did not arrive are sent again until they do.
  React.useEffect(() => {
    const again = () => late.current.forEach((s) => void push(s));
    const t = setInterval(again, AGAIN);
    window.addEventListener('online', again);
    return () => {
      clearInterval(t);
      window.removeEventListener('online', again);
    };
  }, [push]);
  React.useEffect(() => {
    const flush = () => top.current && void push(top.current);
    const hide = () => document.visibilityState === 'hidden' && flush();
    // The browser asks before it closes a page with words that nobody has yet.
    const stay = (e: BeforeUnloadEvent) => {
      const s = top.current;
      const open = !!s && !s.gone && !!s.text.trim() && s.text.trim() !== s.sent.trim();
      flush();
      if (open || late.current.size) e.preventDefault();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('beforeunload', stay);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('beforeunload', stay);
      clearTimeout(timer.current);
      flush();
    };
  }, [push]);

  const lay = React.useCallback(
    (s: Sheet | null) => {
      clearTimeout(timer.current);
      if (top.current) void push(top.current);
      top.current = s;
      setSheet(s && { ...s });
      setState(s?.id ? 'kept' : 'idle');
      setWhy('');
    },
    [push],
  );
  const type = (text: string) => {
    const s = top.current;
    if (!s) return;
    s.text = text;
    setSheet({ ...s });
    if (state !== 'late') setState(text.trim() && text.trim() !== s.sent.trim() ? 'busy' : s.id ? 'kept' : 'idle'); // prettier-ignore
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void push(s), SETTLE);
  };
  const drop = async () => {
    const s = top.current;
    if (!s) return;
    clearTimeout(timer.current);
    s.gone = true;
    await busy.current.get(s);
    late.current.delete(s);
    try {
      if (s.id) await store.current.remove(s.id);
      lay(null);
    } catch (e) {
      s.gone = false;
      setState('late');
      setWhy((e as Error).message);
    }
  };
  /** Another place for a sheet nobody has saved yet. */
  const move = (scope: PadScope, spot: Spot, where: string) => {
    const s = top.current;
    if (!s || s.id || busy.current.has(s)) return;
    Object.assign(s, { scope, spot, where });
    setSheet({ ...s });
  };
  return { sheet, state, why, lay, type, drop, move };
}
export type Sheets = ReturnType<typeof useSheets>;

export const noteWhere = (n: LearnNote) =>
  n.scope === 'all'
    ? 'The whole book'
    : [n.scope === 'part' ? 'Chapter' : n.page ? `Page ${n.page}` : '', n.partTitle].filter(Boolean).join(', '); // prettier-ignore
export const sheetOf = (n: LearnNote): Sheet => ({
  id: n.id,
  scope: n.scope as PadScope,
  spot: { part: n.part, from: n.from, to: n.to },
  where: noteWhere(n),
  text: n.text,
  sent: n.text,
  gone: false,
});

/** `full`: the notepad takes the whole screen. `beside`: page and notepad next to each other. */
export type PadRoom = 'full' | 'beside';
export function usePadRoom(root: React.RefObject<HTMLElement | null>): PadRoom {
  const [room, setRoom] = React.useState<PadRoom>('beside');
  React.useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => setRoom(el.clientWidth < 720 ? 'full' : 'beside');
    read();
    const o = new ResizeObserver(read);
    o.observe(el);
    return () => o.disconnect();
  }, [root]);
  return room;
}
/** The part of the screen a phone's keyboard leaves free. */
export function useFree(on: boolean) {
  const [free, setFree] = React.useState<{ top: number; height: number } | null>(null);
  React.useLayoutEffect(() => {
    const v = window.visualViewport;
    if (!on || !v) return setFree(null);
    const read = () => setFree({ top: v.offsetTop, height: v.height });
    read();
    v.addEventListener('resize', read);
    v.addEventListener('scroll', read);
    return () => {
      v.removeEventListener('resize', read);
      v.removeEventListener('scroll', read);
    };
  }, [on]);
  return free;
}

type Tab = 'write' | 'all' | 'marks';
export function Notepad({
  title,
  notes,
  sheets,
  size,
  room,
  vars,
  dark,
  comic,
  here,
  onSize,
  onOpen,
  onEdit,
}: {
  title: string;
  notes: Notes;
  sheets: Sheets;
  size: PadSize;
  room: PadRoom;
  /** The book's colours: over the whole screen it stands outside the reader. */
  vars: React.CSSProperties;
  dark: boolean;
  /** A picture book has pages, but no chapters and no words to mark. */
  comic?: boolean;
  /** Where somebody is now, for a new note. */
  here: (scope: PadScope) => { spot: Spot; where: string };
  onSize: (s: PadSize) => void;
  onOpen: (n: LearnNote) => void;
  /** Highlights have a sheet of their own, with colours. */
  onEdit: (n: LearnNote) => void;
}) {
  const [tab, setTab] = React.useState<Tab>('write');
  const [q, setQ] = React.useState('');
  const [sure, setSure] = React.useState(false);
  const field = React.useRef<HTMLTextAreaElement>(null);
  const shut = React.useRef<HTMLButtonElement>(null);
  const { notes: everything } = useReading();
  const { sheet, state, why, lay, type, drop, move } = sheets;
  const marks = notes.list.filter((n) => n.scope === 'words');
  const own = notes.list.filter((n) => n.text);
  const full = room === 'full' && size !== 'min';
  const free = useFree(full);
  React.useEffect(() => {
    if (full) shut.current?.focus({ preventScroll: true });
  }, [full]);
  const fresh = React.useCallback(
    (scope: PadScope = 'page', text = '') => {
      const h = here(scope);
      lay({ id: null, scope, spot: h.spot, where: h.where, text, sent: text, gone: false });
    },
    [here, lay],
  );
  // What was written last lies on top when the book is opened again.
  const first = React.useRef(true);
  React.useEffect(() => {
    if (!notes.ready || !first.current) return;
    first.current = false;
    if (sheet) return;
    const last = notes.list.filter((n) => n.scope !== 'words').sort((a, b) => b.changedAt.localeCompare(a.changedAt))[0]; // prettier-ignore
    if (last) lay(sheetOf(last));
    else fresh();
  }, [notes.ready, notes.list, sheet, lay, fresh]);
  React.useEffect(() => setSure(false), [sheet?.id, tab]);
  React.useEffect(() => {
    // A sheet was laid on top from outside: a question, a bookmark.
    if (sheet) setTab('write');
  }, [sheet?.spot, sheet?.id === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const want = q.trim().toLocaleLowerCase();
  const shown = (tab === 'marks' ? marks : own).filter(
    (n) => !want || `${n.text} ${n.quote} ${n.partTitle}`.toLocaleLowerCase().includes(want),
  );
  const edit = (n: LearnNote) => {
    if (n.scope === 'words') {
      // The sheet of a highlight lies on the page.
      if (full) onSize('min');
      return onEdit(n);
    }
    lay(sheetOf(n));
    setTab('write');
  };
  const start = () => {
    fresh();
    setTab('write');
    requestAnimationFrame(() => field.current?.focus());
  };
  const leave = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    everything?.();
  };
  const colours = (dark
    ? { '--np-paper': '#1b1d23', '--np-ink': '#efeae0', '--np-soft': '#b5aea2', '--np-line': '#33363f', '--np-tint': '#262932', '--np-on': '#3a3f4b' }
    : { '--np-paper': '#fffdf6', '--np-ink': '#2b2620', '--np-soft': '#665d50', '--np-line': '#dbe2ea', '--np-tint': '#efeae0', '--np-on': '#ffffff' }) as React.CSSProperties; // prettier-ignore
  const place = free ? { top: free.top, height: free.height } : undefined;
  const icon = 'flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-current/15 focus-visible:outline-2 focus-visible:outline-current [&_svg]:size-5'; // prettier-ignore
  const tabs: [Tab, string, number?][] = [['write', 'Write'], ['all', 'My notes', own.length], ...(comic ? [] : ([['marks', 'Highlights', marks.length]] as [Tab, string, number][]))]; // prettier-ignore
  const pad = (
    <aside aria-label="My notepad" {...(full ? { role: 'dialog', 'aria-modal': true } : {})} data-testid="notepad" data-size={size} data-room={room} className="np" style={{ ...vars, ...colours, ...place }} onKeyDown={(e) => { if (full && e.key === 'Escape') onSize('min'); }}>
      <div className="np-head flex items-center gap-1 py-2 pl-4 pr-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-[1.0625rem] font-extrabold leading-snug">My notepad</h2>
          <p role="status" data-testid="notepad-state" data-state={state} title={why || undefined} className="flex items-center gap-1 text-meta font-normal">
            {state === 'kept' ? <><Check aria-hidden className="size-4 shrink-0" /> Saved</> : state === 'busy' ? 'Saving…' : state === 'late' ? <><CloudAlert aria-hidden className="size-4 shrink-0" /> Not saved yet, trying again</> : <><Lock aria-hidden className="size-3.5 shrink-0" /> Only you see it</>}
          </p>
        </div>
        <button type="button" className="np-new text-label" aria-label="New note" title="New note" onClick={start} data-testid="notepad-new"><Plus aria-hidden className="size-4" /> New</button>
        {room === 'full' ? (
          <button ref={shut} type="button" className="min-h-11 shrink-0 rounded-full px-3 text-label hover:bg-current/15 focus-visible:outline-2 focus-visible:outline-current" onClick={() => onSize('min')} data-testid="notepad-min">Done</button>
        ) : (
          <>
            <button type="button" className={icon} aria-label={size === 'wide' ? 'Smaller notepad' : 'Larger notepad'} title={size === 'wide' ? 'Smaller notepad' : 'Larger notepad'} onClick={() => onSize(size === 'wide' ? 'side' : 'wide')} data-testid="notepad-wide">{size === 'wide' ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}</button>
            <button type="button" className={icon} aria-label="Put the notepad away" title="Put the notepad away" onClick={() => onSize('min')} data-testid="notepad-min"><Minus aria-hidden /></button>
          </>
        )}
      </div>
      <div role="tablist" aria-label="Notepad" className="np-tabs">
        {tabs.map(([t, l, n]) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`notepad-${t}`} className="text-label">{l}{n === undefined ? '' : ` ${n}`}</button>
        ))}
      </div>
      {tab === 'write' ? (
        sheet ? (
          <>
            <textarea ref={field} aria-label="Your note" dir="auto" value={sheet.text} maxLength={LEARN_NOTE_MOST} onChange={(e) => type(e.target.value)} placeholder="Write anything you want to remember. It saves itself." className="np-lines" data-testid="notepad-text" />
            <div className="flex min-h-14 shrink-0 items-center gap-2 border-t border-[var(--np-line)] px-3 text-label font-normal">
              {sheet.id ? (
                <p dir="auto" className="min-w-0 flex-1 truncate text-[var(--np-soft)]" title={sheet.where} data-testid="notepad-where">{sheet.where}</p>
              ) : (
                <label className="flex min-w-0 flex-1 items-center gap-2 text-[var(--np-soft)]">
                  <span className="shrink-0">Note for</span>
                  <select value={sheet.scope} onChange={(e) => { const s = e.target.value as PadScope; const h = here(s); move(s, h.spot, h.where); }} data-testid="notepad-scope" className="h-10 min-w-0 flex-1 rounded-full border border-[var(--np-line)] bg-[var(--np-tint)] px-3 text-label text-[var(--np-ink)] focus-visible:outline-2 focus-visible:outline-current">
                    {([['page', 'this page'], ...(comic ? [] : [['part', 'this chapter']]), ['all', 'the whole book']] as [PadScope, string][]).map(([s, l]) => <option key={s} value={s} className="bg-[var(--np-paper)]">{l}</option>)}
                  </select>
                </label>
              )}
              {sheet.id ? sure ? (
                <button type="button" className="min-h-11 shrink-0 rounded-full px-3 text-label underline" onClick={() => void drop()} data-testid="notepad-sure">Delete it</button>
              ) : <button type="button" className={icon} aria-label="Delete this note" title="Delete this note" onClick={() => setSure(true)} data-testid="notepad-delete"><Trash2 aria-hidden /></button> : null}
            </div>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-body">
            <p>The note is deleted.</p>
            <button type="button" className="rd-go text-label" onClick={() => fresh()}><Plus aria-hidden className="size-4" /> New note</button>
          </div>
        )
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
            <label className="relative mb-3 block">
              <span className="sr-only">Search your notes</span>
              <Search aria-hidden className="absolute left-3.5 top-3.5 size-4" />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search in ${title}`} data-testid="notepad-search" className="h-11 w-full rounded-full border border-[var(--np-line)] bg-transparent pl-10 pr-3 text-body placeholder:text-[var(--np-soft)] focus-visible:outline-2 focus-visible:outline-current" />
            </label>
            {shown.length ? <NoteList notes={shown} soft="text-[var(--np-soft)]" where={noteWhere} onEdit={edit} onOpen={onOpen} /> : (
              <p role="status" className="p-3 text-label font-normal">{want ? 'Nothing found.' : tab === 'marks' ? 'Choose words in the text, then pick a colour.' : 'What you write is listed here.'}</p>
            )}
          </div>
          {everything ? <button type="button" onClick={leave} data-testid="notepad-everything" className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-t border-[var(--np-line)] px-4 text-label hover:bg-[var(--np-tint)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current">My Notes from all books <ArrowRight aria-hidden className="size-4" /></button> : null}
        </>
      )}
    </aside>
  ); // prettier-ignore
  // The app's own bars would lie on it.
  return full ? createPortal(pad, document.fullscreenElement ?? document.body) : pad;
}

/** What is left of the notepad while it is put away. */
export const PadPill = ({ n, onOpen }: { n: number; onOpen: () => void }) => (
  <button
    type="button"
    className="rd-go np-pill text-label"
    onClick={onOpen}
    data-testid="notepad-pill"
  >
    <NotebookPen aria-hidden className="size-4" /> My notepad{n ? ` (${n})` : ''}
  </button>
);
