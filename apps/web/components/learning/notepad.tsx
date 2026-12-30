'use client';
import * as React from 'react';
import { Check, CloudAlert, Lock, Maximize2, Minimize2, Minus, NotebookPen, Plus, Search, Trash2 } from 'lucide-react'; // prettier-ignore
import { LEARN_NOTE_MOST, type LearnNote, type LearnNoteInput } from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { NoteList, type Notes } from './marking';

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

type Tab = 'write' | 'marks' | 'all';
export function Notepad({
  title,
  notes,
  sheets,
  size,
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
  const { sheet, state, why, lay, type, drop, move } = sheets;
  const marks = notes.list.filter((n) => n.scope === 'words');
  const own = notes.list.filter((n) => n.text);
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
    if (n.scope === 'words') return onEdit(n);
    lay(sheetOf(n));
    setTab('write');
  };
  const colours = (dark
    ? { '--np-paper': '#1b1d23', '--np-ink': '#efeae0', '--np-soft': '#b5aea2', '--np-line': '#33363f', '--np-margin': '#6b3f45' }
    : { '--np-paper': '#fffdf3', '--np-ink': '#2b2620', '--np-soft': '#665d50', '--np-line': '#d6e0ec', '--np-margin': '#f0a5a5' }) as React.CSSProperties; // prettier-ignore
  const icon = 'flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-current/15 focus-visible:outline-2 focus-visible:outline-current [&_svg]:size-5'; // prettier-ignore
  const chip = 'min-h-11 rounded-full px-3 text-label hover:bg-current/10 aria-pressed:bg-current/15 aria-selected:bg-current/15 focus-visible:outline-2 focus-visible:outline-current'; // prettier-ignore
  return (
    <aside aria-label="My notepad" data-testid="notepad" data-size={size} className="np" style={colours}>
      <div className="np-head flex items-center gap-1 py-1 pl-4 pr-1.5">
        <NotebookPen aria-hidden className="mr-1.5 size-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="text-label">My notepad</h2>
          <p dir="auto" className="truncate text-meta font-normal">{title}</p>
        </div>
        <button type="button" className={icon} aria-label={size === 'wide' ? 'Smaller notepad' : 'Larger notepad'} title={size === 'wide' ? 'Smaller notepad' : 'Larger notepad'} onClick={() => onSize(size === 'wide' ? 'side' : 'wide')} data-testid="notepad-wide">{size === 'wide' ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}</button>
        <button type="button" className={icon} aria-label="Put the notepad away" title="Put the notepad away" onClick={() => onSize('min')} data-testid="notepad-min"><Minus aria-hidden /></button>
      </div>
      <div className="flex flex-wrap items-center gap-1 border-b border-[var(--np-line)] px-2 py-1">
        <div role="tablist" aria-label="Notepad" className="flex flex-1 gap-1">
          {([['write', 'Write'], ...(comic ? [] : [['marks', `Highlights ${marks.length}`]]), ['all', `All notes ${own.length}`]] as [Tab, string][]).map(([t, l]) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`notepad-${t}`} className={cn(chip, 'whitespace-nowrap')}>{l}</button>
          ))}
        </div>
        <button type="button" className={icon} aria-label="New note" title="New note" onClick={() => { fresh(); setTab('write'); requestAnimationFrame(() => field.current?.focus()); }} data-testid="notepad-new"><Plus aria-hidden /></button>
      </div>
      {tab === 'write' ? (
        sheet ? (
          <>
            {sheet.id ? (
              <p dir="auto" className="truncate px-4 py-2 text-meta font-normal text-[var(--np-soft)]" data-testid="notepad-where">{sheet.where}</p>
            ) : (
              <div role="group" aria-label="What this note is about" className="flex gap-1 px-2 py-1">
                {([['page', 'This page'], ...(comic ? [] : [['part', 'This chapter']]), ['all', 'Whole book']] as [PadScope, string][]).map(([s, l]) => (
                  <button key={s} type="button" aria-pressed={sheet.scope === s} className={cn(chip, 'font-normal')} onClick={() => { const h = here(s); move(s, h.spot, h.where); }}>{l}</button>
                ))}
              </div>
            )}
            <textarea ref={field} aria-label="Your note" dir="auto" value={sheet.text} maxLength={LEARN_NOTE_MOST} onChange={(e) => type(e.target.value)} placeholder="Write anything you want to remember. It is kept by itself." className="np-lines" data-testid="notepad-text" />
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-body">
            <p>The note is deleted.</p>
            <button type="button" className="rd-go text-label" onClick={() => fresh()}><Plus aria-hidden className="size-4" /> New note</button>
          </div>
        )
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          <label className="relative m-1 mt-2 block">
            <span className="sr-only">Search your notes</span>
            <Search aria-hidden className="absolute left-3 top-3.5 size-4" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your notes" data-testid="notepad-search" className="h-11 w-full rounded-xl border-2 border-[var(--np-line)] bg-transparent pl-9 pr-3 text-body placeholder:text-[var(--np-soft)] focus-visible:outline-2 focus-visible:outline-current" />
          </label>
          {shown.length ? <NoteList notes={shown} soft="text-[var(--np-soft)]" where={noteWhere} onEdit={edit} onOpen={onOpen} /> : (
            <p role="status" className="p-3 text-label font-normal">{want ? 'Nothing found.' : tab === 'marks' ? 'Choose words in the text, then pick a colour.' : 'What you write is listed here.'}</p>
          )}
        </div>
      )}
      <div className="flex min-h-12 items-center justify-between gap-2 border-t border-[var(--np-line)] px-4 text-meta font-normal text-[var(--np-soft)]">
        <span className="flex items-center gap-1.5"><Lock aria-hidden className="size-3.5 shrink-0" /> Only you can see this</span>
        {tab === 'write' && sheet ? (
          <span className="flex min-w-0 items-center gap-1">
            <span role="status" data-testid="notepad-state" data-state={state} title={why || undefined} className="flex items-center gap-1 truncate">
              {state === 'kept' ? <><Check aria-hidden className="size-4" /> Saved</> : state === 'busy' ? 'Saving…' : state === 'late' ? <><CloudAlert aria-hidden className="size-4 shrink-0" /> Not saved yet, trying again</> : ''}
            </span>
            {sheet.id ? sure ? (
              <button type="button" className="min-h-11 rounded-full px-3 text-label underline" onClick={() => void drop()} data-testid="notepad-sure">Delete it</button>
            ) : <button type="button" className={icon} aria-label="Delete this note" title="Delete this note" onClick={() => setSure(true)} data-testid="notepad-delete"><Trash2 aria-hidden /></button> : null}
          </span>
        ) : null}
      </div>
    </aside>
  ); // prettier-ignore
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
