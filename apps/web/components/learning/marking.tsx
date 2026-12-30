'use client';
import * as React from 'react';
import { Check, Highlighter, NotebookPen, Plus, Trash2, X } from 'lucide-react';
import {
  LEARN_INKS,
  LEARN_NOTE_MOST,
  LEARN_QUOTE_MOST,
  LEARN_SCOPES,
  learnLetters,
  type LearnBlock,
  type LearnInk,
  type LearnList,
  type LearnNote,
  type LearnNoteEdit,
  type LearnNoteInput,
  type LearnNotePage,
  type LearnReadKind,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useAsk } from './ask';
import { useMine } from './me';
import { useReading } from './reading';
import './marking.css';

/**
 * Highlights and notes, the same in the reader and in an article (docs/learning-hub.md → Highlights
 * and notes). A mark is two places counted in letters of the chapter, kept on the server for its
 * owner alone; the page paints them into its own text.
 */
export const INK_LIST = Object.keys(LEARN_INKS) as LearnInk[];
/** Where each paragraph begins, in letters. */
export function starts(blocks: readonly LearnBlock[]) {
  let n = 0;
  const list = blocks.map((b) => (n += learnLetters(b)) - learnLetters(b));
  return { list, all: Math.max(1, n) };
}

export function useNotes(kind: LearnReadKind, item: string) {
  const { call } = useMine();
  const { data, set } = useAsk<LearnNotePage>(`notes?kind=${kind}&item=${encodeURIComponent(item)}`); // prettier-ignore
  const lists = useAsk<LearnList[]>('lists');
  const change = (then: (l: LearnNote[]) => LearnNote[]) =>
    set((d) => ({ ...d, items: then(d.items) }));
  return {
    list: data?.items ?? [],
    ready: !!data,
    notebooks: (lists.data ?? []).filter((l) => l.kind === 'notebook'),
    add: async (n: Omit<LearnNoteInput, 'kind' | 'item'>) => {
      const made = await call!<LearnNote>('POST', '/v1/learning/notes', { ...n, kind, item });
      change((l) => [...l.filter((x) => x.id !== made.id), made].sort((a, b) => a.part - b.part || a.from - b.from)); // prettier-ignore
      return made;
    },
    edit: async (id: string, p: LearnNoteEdit) => {
      const now = await call!<LearnNote>('PATCH', `/v1/learning/notes/${id}`, p);
      change((l) => l.map((x) => (x.id === id ? now : x)));
      return now;
    },
    remove: async (id: string) => {
      await call!('DELETE', `/v1/learning/notes/${id}`);
      change((l) => l.filter((x) => x.id !== id));
    },
    addNotebook: async (name: string) => {
      const made = await call!<LearnList>('POST', '/v1/learning/lists', { kind: 'notebook', name });
      lists.again();
      return made;
    },
  };
}
export type Notes = ReturnType<typeof useNotes>;

// ─── the text with its marks ────────────────────────────────────────────────

/** One paragraph cut where a mark begins or ends; the newest mark lies on top. */
function pieces(b: LearnBlock, from: number, notes: readonly LearnNote[]) {
  const end = from + learnLetters(b) - 1;
  const here = notes.filter((n) => n.scope === 'words' && n.from < end && n.to > from);
  const out: { text: string; em: boolean; note?: LearnNote; first: boolean }[] = [];
  const met = new Set<string>();
  let at = from;
  b.s.forEach((s, i) => {
    const stop = at + s.length;
    const cuts = [...new Set([at, stop, ...here.flatMap((n) => [n.from, n.to])])].filter((c) => c >= at && c <= stop).sort((x, y) => x - y); // prettier-ignore
    for (let k = 0; k + 1 < cuts.length; k++) {
      const [x, y] = [cuts[k]!, cuts[k + 1]!];
      const note = here
        .filter((n) => n.from <= x && n.to >= y)
        .sort((m, n) => n.at.localeCompare(m.at))[0];
      out.push({
        text: s.slice(x - at, y - at),
        em: i % 2 === 1,
        note,
        first: !!note && !met.has(note.id) && note.from >= from,
      });
      if (note) met.add(note.id);
    }
    at = stop;
  });
  return out;
}
const Text = ({ b, from, notes, onNote }: BlockProps) =>
  pieces(b, from, notes).map((p, i) => {
    const text = p.em ? <em>{p.text}</em> : p.text;
    if (!p.note) return <React.Fragment key={i}>{text}</React.Fragment>;
    const open = p.note;
    return (
      <mark
        key={i}
        data-ink={open.ink ?? 'yellow'}
        data-note={open.id}
        data-written={open.text ? 'yes' : undefined}
        {...(p.first
          ? {
              role: 'button',
              tabIndex: 0,
              'aria-haspopup': 'dialog' as const,
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                onNote(open);
              },
            }
          : {})}
        onClick={() => {
          // The end of marking other words on top of it is not a press.
          if (!window.getSelection()?.toString()) onNote(open);
        }}
      >
        {text}
      </mark>
    );
  });
interface BlockProps {
  b: LearnBlock;
  from: number;
  notes: readonly LearnNote[];
  onNote: (n: LearnNote) => void;
}
export const Block = React.memo(function Block(p: BlockProps) {
  const { b } = p;
  if (b.t === 'r') return <hr className="lh-r mx-auto my-[2em] w-1/3 border-current opacity-30" />;
  if (b.t === 'h') return <h3 className="lh-h mb-[0.8em] mt-[1.8em] text-center font-bold"><Text {...p} /></h3>; // prettier-ignore
  if (b.t === 'v') return <p className="lh-v my-[1.2em] whitespace-pre-line pl-[1.5em] text-left"><Text {...p} /></p>; // prettier-ignore
  if (b.t === 'q') return <blockquote className="lh-q my-[1em] border-l-2 border-current/30 pl-[1.2em]"><Text {...p} /></blockquote>; // prettier-ignore
  return <p className="my-[0.9em]"><Text {...p} /></p>; // prettier-ignore
});

/** Letters from the start of the chapter to one end of a selection. */
function letterAt(root: HTMLElement, node: Node, offset: number): number | null {
  const el = node instanceof Element ? node : node.parentElement;
  const para = el?.closest<HTMLElement>('[data-from]');
  if (!para || !root.contains(para)) return null;
  const r = document.createRange();
  r.selectNodeContents(para);
  try {
    r.setEnd(node, offset);
  } catch {
    return null;
  }
  return Number(para.dataset.from) + r.toString().length;
}
export interface Picked {
  from: number;
  to: number;
  text: string;
  /** Where the tools go, in the window. */
  x: number;
  top: number;
  bottom: number;
}
/** The words somebody has marked inside `ref`, once the hand rests. */
export function usePicked(ref: React.RefObject<HTMLElement | null>, key: unknown) {
  const [picked, setPicked] = React.useState<Picked | null>(null);
  React.useEffect(() => {
    setPicked(null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      const s = window.getSelection();
      const root = ref.current;
      if (!root || !s || s.isCollapsed || !s.rangeCount) return setPicked(null);
      const r = s.getRangeAt(0);
      if (!r.intersectsNode(root)) return setPicked(null);
      const text = s.toString().trim();
      if (!text) return setPicked(null);
      const paras = [...root.querySelectorAll<HTMLElement>('[data-from]')].filter((p) => r.intersectsNode(p)); // prettier-ignore
      // A selection that ends outside the text (a picture, the margin) is cut to the text.
      const first = letterAt(root, r.startContainer, r.startOffset) ?? Number(paras[0]?.dataset.from ?? NaN); // prettier-ignore
      const tail = paras.at(-1);
      const last = letterAt(root, r.endContainer, r.endOffset) ?? (tail ? Number(tail.dataset.from) + (tail.textContent?.length ?? 0) : NaN); // prettier-ignore
      if (!(last > first)) return setPicked(null);
      const box = r.getBoundingClientRect();
      setPicked({ from: first, to: last, text, x: box.left + box.width / 2, top: box.top, bottom: box.bottom }); // prettier-ignore
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(read, 220);
    };
    document.addEventListener('selectionchange', soon);
    window.addEventListener('scroll', soon, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('selectionchange', soon);
      window.removeEventListener('scroll', soon, true);
    };
  }, [ref, key]);
  const drop = React.useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setPicked(null);
  }, []);
  return { picked, drop };
}

// ─── the tools ──────────────────────────────────────────────────────────────

export const Dot = ({
  ink,
  on,
  label,
  onClick,
}: {
  ink: LearnInk;
  on?: boolean;
  label: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    aria-label={label}
    aria-pressed={on}
    title={label}
    data-ink={ink}
    data-testid={`ink-${ink}`}
    // The words stay marked while a colour is pressed.
    onPointerDown={(e) => e.preventDefault()}
    onClick={onClick}
    className="lh-ink flex size-10 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-current"
  >
    <span aria-hidden>{on ? <Check className="size-3.5" /> : null}</span>
  </button>
);
/** Colours beside the marked words: above them, or below where a phone puts its own menu. */
export function PickedTools({
  picked: p,
  onInk,
  onNote,
  onClose,
}: {
  picked: Picked;
  onInk: (i: LearnInk) => void;
  onNote: () => void;
  onClose: () => void;
}) {
  const wide = 316;
  const touch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;
  const below = touch || p.top < 130;
  const left = Math.max(8, Math.min(window.innerWidth - wide - 8, p.x - wide / 2));
  const spot = below ? p.bottom + (touch ? 26 : 10) : p.top - 62;
  const top = Math.max(76, Math.min(window.innerHeight - (touch ? 190 : 124), spot));
  const long = p.to - p.from > LEARN_QUOTE_MOST;
  return (
    <div
      role="toolbar"
      aria-label="Marked words"
      data-testid="picked-tools"
      className="lh-tools fixed z-50 flex h-[52px] items-center rounded-full px-1.5"
      style={{ left, top, width: wide }}
    >
      {long ? (
        <p role="status" className="flex-1 px-3 text-label">
          That is too much at once. Mark a shorter part.
        </p>
      ) : (
        <>
          {INK_LIST.map((i) => (
            <Dot
              key={i}
              ink={i}
              label={`Highlight in ${LEARN_INKS[i].toLowerCase()}`}
              onClick={() => onInk(i)}
            />
          ))}
          <button
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={onNote}
            data-testid="picked-note"
            className="ml-1 flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full text-label hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-current"
          >
            <NotebookPen aria-hidden className="size-4" /> Note
          </button>
        </>
      )}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="flex size-9 items-center justify-center rounded-full hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-current"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}

/** What is being written: a note that exists, or a new one about these words, this page or chapter. */
export type Draft =
  | { note: LearnNote }
  | { note?: undefined; new: Omit<LearnNoteInput, 'kind' | 'item' | 'text'>; quote: string };

/** Keys and focus of a sheet: it starts in `field`, stays inside, and Escape closes. */
export function useSheet(onClose: () => void, field: React.RefObject<HTMLElement | null>) {
  const box = React.useRef<HTMLDivElement>(null);
  const close = React.useRef(onClose);
  close.current = onClose;
  React.useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    field.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
      } else if (e.key === 'Tab' && box.current) {
        const all = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, select, input')]; // prettier-ignore
        const at = all.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey ? at <= 0 : at === all.length - 1) {
          e.preventDefault();
          all.at(e.shiftKey ? -1 : 0)?.focus();
        }
      }
    };
    const el = box.current;
    el?.addEventListener('keydown', key);
    return () => {
      el?.removeEventListener('keydown', key);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [field]);
  return box;
}

/** Which notebook a note is in, and a new one where it is missing. */
export function NotebookPicker({
  notes,
  book,
  onBook,
  onOops,
  label = 'Notebook',
}: {
  notes: Notes;
  book: string | null;
  onBook: (id: string | null) => void;
  onOops: (s: string) => void;
  label?: string;
}) {
  const [name, setName] = React.useState<string | null>(null);
  return name === null ? (
          <div className="mt-2 flex items-end gap-2">
            <label className="min-w-0 flex-1 text-label">
              {label}
              <select value={book ?? ''} onChange={(e) => onBook(e.target.value || null)} className="mt-1 h-11 w-full rounded-xl border border-input-border bg-input px-3 text-label font-normal text-text">
                <option value="">None</option>
                {notes.notebooks.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => setName('')} className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-label hover:bg-surface-raised"><Plus aria-hidden className="size-4" /> New</button>
          </div>
        ) : (
          <form
            className="mt-2 flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return setName(null);
              notes.addNotebook(name.trim()).then((n) => { onBook(n.id); setName(null); }, (x: Error) => onOops(x.message));
            }}
          >
            <label className="min-w-0 flex-1 text-label">
              Name of the new {label.toLowerCase()}
              <input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-input-border bg-input px-3 text-body font-normal text-text" />
            </label>
            <button type="submit" className="h-11 rounded-xl px-3 text-label hover:bg-surface-raised">Add</button>
          </form>
        ); // prettier-ignore
}

/** A sheet over the text, inside the page so that it is there in full screen too. */
export function NoteSheet({
  draft,
  notes,
  onClose,
  onSaid,
}: {
  draft: Draft;
  notes: Notes;
  onClose: () => void;
  onSaid: (s: string) => void;
}) {
  const { notes: toNotes } = useReading();
  const had = draft.note;
  const scope = had?.scope ?? (draft.note ? 'words' : draft.new.scope);
  const [text, setText] = React.useState(had?.text ?? '');
  const [ink, setInk] = React.useState<LearnInk | null>(had?.ink ?? (scope === 'words' ? 'yellow' : null)); // prettier-ignore
  const [book, setBook] = React.useState<string | null>(had?.book ?? null);
  const [busy, setBusy] = React.useState(false);
  const [oops, setOops] = React.useState('');
  const field = React.useRef<HTMLTextAreaElement>(null);
  const box = useSheet(onClose, field);
  const run = (work: () => Promise<unknown>, said: string) => {
    setBusy(true);
    setOops('');
    work().then(
      () => {
        onSaid(said);
        onClose();
      },
      (e: Error) => {
        setOops(e.message);
        setBusy(false);
      },
    );
  };
  const save = () =>
    run(
      () =>
        draft.note
          ? notes.edit(draft.note.id, { text: text.trim(), book, ...(scope === 'words' ? { ink: ink ?? 'yellow' } : {}) })
          : notes.add({ ...draft.new, ink: scope === 'words' ? ink : null, text: text.trim(), book }),
      toNotes ? 'Kept in My Notes' : 'Kept in My Reading',
    ); // prettier-ignore
  const quote = had?.quote ?? (draft.note ? '' : draft.quote);
  return (
    <div
      className="absolute inset-0 z-40 flex items-end justify-center bg-black/35 sm:items-center sm:p-6"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={had ? 'Your note' : 'New note'}
        data-testid="note-sheet"
        className="max-h-full w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border bg-surface p-5 text-text shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-h3">{scope === 'words' ? 'Your highlight' : LEARN_SCOPES[scope]}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 flex size-11 items-center justify-center rounded-full hover:bg-surface-raised"><X aria-hidden className="size-5" /></button>
        </div>
        {quote ? <p className="mt-1 line-clamp-3 border-l-2 border-border-strong pl-3 text-label font-normal italic text-text-muted">{quote}</p> : null}
        {scope === 'words' ? (
          <div role="group" aria-label="Colour" className="-ml-1.5 mt-3 flex">
            {INK_LIST.map((i) => <Dot key={i} ink={i} on={ink === i} label={LEARN_INKS[i]} onClick={() => setInk(i)} />)}
          </div>
        ) : null}
        <label className="mt-3 block text-label">
          Your note
          <textarea
            ref={field}
            value={text}
            maxLength={LEARN_NOTE_MOST}
            rows={5}
            onChange={(e) => setText(e.target.value)}
            data-testid="note-text"
            placeholder={scope === 'words' ? 'You can also keep the highlight without a note' : 'What do you want to remember?'}
            className="mt-1 w-full resize-y rounded-xl border border-input-border bg-input p-3 text-body font-normal text-text placeholder:text-text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
        <NotebookPicker notes={notes} book={book} onBook={setBook} onOops={setOops} />
        {oops ? <p role="alert" className="mt-3 text-label text-danger">{oops}</p> : null}
        <div className="mt-5 flex items-center justify-between gap-2">
          {had ? (
            <button type="button" disabled={busy} onClick={() => run(() => notes.remove(had.id), 'Removed')} data-testid="note-remove" className="flex h-11 items-center gap-1.5 rounded-xl px-3 text-label text-danger hover:bg-surface-raised"><Trash2 aria-hidden className="size-4" /> Remove</button>
          ) : <span className="text-meta font-normal text-text-muted">Only you can see this.</span>}
          <button type="button" disabled={busy || (scope !== 'words' && !text.trim())} onClick={save} data-testid="note-save" className="h-11 rounded-xl bg-button px-6 text-label text-button-fg disabled:opacity-50">Save</button>
        </div>
      </div>
    </div>
  ); // prettier-ignore
}

/** The colour of a card: its own ink, else one for what the note is about. */
export const cardInk = (n: Pick<LearnNote, 'ink' | 'scope'>): LearnInk =>
  n.ink ??
  ({ words: 'yellow', page: 'blue', part: 'violet', all: 'green', own: 'yellow' } as const)[
    n.scope
  ];

/** All marks and notes of one text; a press goes to the words. */
export function NoteList({
  notes,
  soft,
  where,
  onOpen,
  onEdit,
}: {
  notes: readonly LearnNote[];
  /** Page and chapter, said by the reader. */
  where?: (n: LearnNote) => string;
  /** Class of quiet text: the reader has colours of its own. */
  soft: string;
  onOpen: (n: LearnNote) => void;
  onEdit: (n: LearnNote) => void;
}) {
  return (
    <ul data-testid="note-list" className="space-y-2.5">
      {notes.map((n) => (
        <li key={n.id} data-ink={cardInk(n)} className="lh-inkcard flex items-start gap-1 p-1.5">
          <button type="button" onClick={() => onOpen(n)} className="min-h-11 min-w-0 flex-1 rounded-xl px-2.5 py-2 text-left text-label font-normal hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-current">
            {n.scope === 'words' ? (
              <span className="line-clamp-3"><mark data-ink={n.ink ?? 'yellow'}>{n.quote}</mark></span>
            ) : (
              <span className={cn('flex items-center gap-1.5 text-meta', soft)}><Highlighter aria-hidden className="size-3.5" /> {where?.(n) ?? `${LEARN_SCOPES[n.scope]}${n.partTitle && n.scope !== 'all' ? `, ${n.partTitle}` : ''}`}</span>
            )}
            {where && n.scope === 'words' ? <span className={cn('mt-0.5 block text-meta', soft)}>{where(n)}</span> : null}
            {n.text ? <span className="mt-1 line-clamp-4 block whitespace-pre-line break-words">{n.text}</span> : null}
          </button>
          <button type="button" aria-label={`Edit: ${(n.text || n.quote).slice(0, 40)}`} onClick={() => onEdit(n)} className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-current/10"><NotebookPen aria-hidden className="size-4" /></button>
        </li>
      ))}
    </ul>
  ); // prettier-ignore
}
