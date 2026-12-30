'use client';
import * as React from 'react';
import { Check, Trash2, X } from 'lucide-react';
import {
  LEARN_INKS,
  LEARN_NOTE_MOST,
  LEARN_NOTE_TITLE_MOST,
  type LearnInk,
  type LearnNote,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { Dot, INK_LIST, NotebookPicker, useSheet, type Notes } from './marking';
import { useMine } from './me';

/**
 * A general note, about no book (docs/learning-hub.md → My Notes). It saves itself: 0.9 seconds
 * after the last letter, when the sheet is closed, and again every 5 seconds while the connection
 * is away. One save at a time, so an older text never lands on a newer one.
 */
interface Words {
  title: string;
  text: string;
  ink: LearnInk;
  book: string | null;
}
const same = (a: Words, b: Words) =>
  a.title.trim() === b.title.trim() && a.text.trim() === b.text.trim() && a.ink === b.ink && a.book === b.book; // prettier-ignore
const empty = (w: Words) => !w.title.trim() && !w.text.trim();

export function OwnNoteSheet({
  note,
  folder,
  notes,
  onClose,
  onSaid,
}: {
  /** None: a new one. */
  note?: LearnNote;
  /** The collection that is open, for a new one. */
  folder?: string;
  notes: Notes;
  onClose: () => void;
  onSaid: (s: string) => void;
}) {
  const { call } = useMine();
  const [w, setW] = React.useState<Words>({ title: note?.title ?? '', text: note?.text ?? '', ink: note?.ink ?? 'yellow', book: note?.book ?? folder ?? null }); // prettier-ignore
  const [state, setState] = React.useState<'still' | 'saving' | 'saved' | 'away'>('still');
  const [oops, setOops] = React.useState('');
  const [sure, setSure] = React.useState(false);
  const now = React.useRef(w);
  now.current = w;
  const kept = React.useRef(w);
  const id = React.useRef(note?.id);
  const busy = React.useRef<Promise<boolean> | null>(null);
  /** True once what is written is on the server. */
  const save = React.useCallback((): Promise<boolean> => {
    if (busy.current) return busy.current.then((ok) => ok && save());
    const next = now.current;
    if (same(next, kept.current) || empty(next)) return Promise.resolve(true);
    setState('saving');
    const sent = id.current
      ? call!<LearnNote>('PATCH', `/v1/learning/notes/${id.current}`, next)
      : call!<LearnNote>('POST', '/v1/learning/notes/own', next);
    busy.current = sent.then(
      (n) => {
        id.current = n.id;
        kept.current = next;
        busy.current = null;
        setOops('');
        setState('saved');
        return true;
      },
      (e: Error) => {
        busy.current = null;
        setOops(e.message);
        setState('away');
        return false;
      },
    );
    return busy.current;
  }, [call]);
  React.useEffect(() => {
    if (same(w, kept.current)) return;
    const t = setTimeout(() => void save(), 900);
    return () => clearTimeout(t);
  }, [w, save]);
  React.useEffect(() => {
    if (state !== 'away') return;
    const t = setInterval(() => void save(), 5000);
    return () => clearInterval(t);
  }, [state, save]);
  const began = React.useRef(w);
  const close = () => {
    void save().then((ok) => {
      // What could not be saved stays on the screen.
      if (!ok) return;
      if (!same(began.current, kept.current)) onSaid('Note saved');
      onClose();
    });
  };
  const remove = async () => {
    await busy.current;
    if (id.current)
      try {
        await notes.remove(id.current);
      } catch (e) {
        return setOops((e as Error).message);
      }
    onSaid('Note deleted');
    onClose();
  };
  const field = React.useRef<HTMLTextAreaElement>(null);
  const box = useSheet(close, field);
  const put = (p: Partial<Words>) => setW((x) => ({ ...x, ...p }));
  return (
    <div className="absolute inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={note ? 'Your note' : 'New note'} data-testid="own-sheet" className="flex h-full max-h-full w-full max-w-2xl flex-col overflow-y-auto bg-surface text-text shadow-2xl sm:h-auto sm:rounded-3xl sm:border sm:border-border">
        <div data-ink={w.ink} className="lh-inkcard mn-paper flex flex-[1_0_auto] flex-col">
          <div className="flex items-center gap-2 px-5 pt-3">
            <p role="status" data-testid="own-state" className="flex min-w-0 flex-1 items-center gap-1.5 text-label font-normal text-text-muted">
              {state === 'saved' ? <Check aria-hidden className="size-4" /> : null}
              {state === 'saving' ? 'Saving' : state === 'saved' ? 'Saved' : state === 'away' ? 'Not saved yet, trying again' : 'Saves by itself'}
            </p>
            <button type="button" onClick={close} data-testid="own-done" className="h-11 rounded-full bg-button px-5 text-label text-button-fg">Done</button>
          </div>
          <label className="px-5 pt-2">
            <span className="sr-only">Title</span>
            <input value={w.title} maxLength={LEARN_NOTE_TITLE_MOST} onChange={(e) => put({ title: e.target.value })} placeholder="Title" data-testid="own-title" className="h-12 w-full bg-transparent font-display text-h2 font-extrabold text-text outline-none placeholder:text-text-muted focus-visible:underline focus-visible:decoration-2 focus-visible:underline-offset-8" />
          </label>
          <label className="flex min-h-0 flex-1 flex-col px-5 pb-3">
            <span className="sr-only">Note</span>
            <textarea ref={field} value={w.text} maxLength={LEARN_NOTE_MOST} onChange={(e) => put({ text: e.target.value })} placeholder="Write anything: an idea, a list, something to remember" data-testid="own-text" className="mn-lines min-h-28 w-full flex-1 resize-none bg-transparent text-body text-text outline-none placeholder:text-text-muted sm:min-h-72" />
          </label>
        </div>
        <div className="shrink-0 space-y-3 px-5 py-4">
          <div role="group" aria-label="Colour" className="-ml-1.5 flex">
            {INK_LIST.map((i) => <Dot key={i} ink={i} on={w.ink === i} label={LEARN_INKS[i]} onClick={() => put({ ink: i })} />)}
          </div>
          <NotebookPicker notes={notes} book={w.book} onBook={(book) => put({ book })} onOops={setOops} label="Collection" />
          {oops ? <p role="alert" className="text-label text-danger">{oops}</p> : null}
          <div className="flex min-h-11 items-center justify-between gap-2">
            <span className="text-meta font-normal text-text-muted">Only you can see this.</span>
            {sure ? (
              <span className="flex gap-1">
                <button type="button" onClick={() => setSure(false)} className="h-11 rounded-xl px-3 text-label hover:bg-surface-raised">Keep</button>
                <button type="button" onClick={() => void remove()} data-testid="own-sure" className="h-11 rounded-xl px-3 text-label text-danger hover:bg-surface-raised">Delete for good</button>
              </span>
            ) : (
              <button type="button" onClick={() => (id.current || !empty(w) ? setSure(true) : onClose())} data-testid="own-delete" className={cn('flex h-11 items-center gap-1.5 rounded-xl px-3 text-label hover:bg-surface-raised', (id.current || !empty(w)) && 'text-danger')}>
                {id.current || !empty(w) ? <><Trash2 aria-hidden className="size-4" /> Delete</> : <><X aria-hidden className="size-4" /> Cancel</>}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  ); // prettier-ignore
}
