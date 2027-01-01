'use client';
import * as React from 'react';
import { useCopyProtected } from '@/lib/copy-protection';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CircleAlert,
  Clock,
  Copy,
  GripHorizontal,
  History,
  Lock,
  Maximize2,
  Minus,
  NotebookPen,
  Pause,
  Play,
  Plus,
  ScrollText,
  Search,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  CALL_NOTE_KIND_LABEL,
  CALL_NOTE_KINDS,
  formatTimestamp,
  noteTimestamp,
  type CallNote,
  type CallNoteHistory,
  type CallNoteKind,
  type LiveTranscriptLine,
} from '@sampledge/contracts';
import { Avatar, cn, PersonLink, LogoSpinner } from '@sampledge/ui';
import { useCallRecordChange, useCallRecordsApi } from '@/lib/call-records';
import type { CaptionLine } from '@/lib/captions';
import {
  PAD_MIN,
  clampGeometry,
  enqueue,
  flush,
  loadGeometry,
  noteIdFor,
  notepad,
  pendingCreates,
  saveGeometry,
  takeConflict,
  useNotepad,
  useNotepadFlusher,
  useNotepadQueue,
  type NotepadTab,
  type PadGeometry,
} from '@/lib/call-notepad';
import { useCallRecordingView } from './call-recording';

/**
 * The call notepad (docs/call-records.md → Call notepad): a floating, movable, resizable window
 * over voice and video calls, with three tabs:
 *
 * - Shared notes: everyone in the call sees them live and, by the workspace rule, may edit them;
 *   each note shows who wrote it, who edited it last and its history.
 * - My private notes: only ever on the author's devices (the server filters them; their live
 *   events go only to the author).
 * - Live transcript: what is said, with speaker names and times, while a session with a
 *   transcript runs; pause, resume and stop for everyone.
 *
 * Typing saves by itself (on this device first, then the server; offline-safe). Minimise turns
 * it into a small chip so it never covers the call.
 */

const KIND_TONE: Record<CallNoteKind, string> = {
  note: 'bg-white/10 text-white/80',
  point: 'bg-[#3b82f6]/20 text-[#93c5fd]',
  requirement: 'bg-[#a855f7]/20 text-[#d8b4fe]',
  commitment: 'bg-[#f59e0b]/20 text-[#fcd34d]',
  decision: 'bg-[#10b981]/20 text-[#6ee7b7]',
  action: 'bg-[#ef4444]/20 text-[#fca5a5]',
};

const SPEAKER_TONES = ['#7dd3fc', '#fca5a5', '#86efac', '#fcd34d', '#c4b5fd', '#f9a8d4', '#5eead4'];
const toneOf = (name: string) => {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SPEAKER_TONES[h % SPEAKER_TONES.length]!;
};

const SAVE_AFTER_MS = 900;

function useElapsedMs(startedAt: string) {
  return React.useCallback(() => Math.max(0, Date.now() - Date.parse(startedAt)), [startedAt]);
}

/** Notes of this call I can see, kept fresh by live events. */
function useCallNotes(callId: string) {
  const api = useCallRecordsApi();
  const [notes, setNotes] = React.useState<CallNote[] | null>(null);
  const load = React.useCallback(async () => {
    try {
      setNotes((await api.notes({ callId })).items);
    } catch {
      setNotes((x) => x ?? []);
    }
  }, [api, callId]);
  React.useEffect(() => void load(), [load]);
  useCallRecordChange((e) => {
    if (!e.callId || e.callId === callId) void load();
  });
  const upsert = React.useCallback((n: CallNote) => {
    setNotes((cur) => {
      const list = cur ?? [];
      const i = list.findIndex((x) => x.noteId === n.noteId);
      if (i < 0) return [...list, n];
      if ((list[i]!.revision ?? 0) > (n.revision ?? 0)) return list;
      const out = [...list];
      out[i] = n;
      return out;
    });
  }, []);
  return { notes, reload: load, upsert, setNotes };
}

export function CallNotepad({
  callId,
  startedAt,
  me,
  captions,
  captionsEnabled,
  canTranscribe,
}: {
  callId: string;
  startedAt: string;
  me: string;
  captions: { history: CaptionLine[]; error: string | null };
  /** The workspace has a speech-to-text server. */
  captionsEnabled: boolean;
  /** Live transcript works in this call (built-in engine). */
  canTranscribe: boolean;
}) {
  const pad = useNotepad();
  const reduce = useReducedMotion();
  const api = useCallRecordsApi();
  const data = useCallNotes(callId);
  useNotepadFlusher(api, data.upsert);
  const [geom, setGeom] = React.useState<PadGeometry | null>(null);
  const [narrow, setNarrow] = React.useState(false);
  React.useEffect(() => {
    const fit = () => {
      setNarrow(window.innerWidth < 640);
      setGeom((g) =>
        g
          ? clampGeometry(g, window.innerWidth, window.innerHeight)
          : loadGeometry(window.innerWidth, window.innerHeight),
      );
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  // A new call starts with the notepad closed.
  React.useEffect(() => () => notepad.close(), [callId]);

  const drag = React.useRef<{
    mode: 'move' | 'size';
    sx: number;
    sy: number;
    g: PadGeometry;
  } | null>(null);
  const onPointerDown = (mode: 'move' | 'size') => (e: React.PointerEvent) => {
    if (!geom || narrow) return;
    if ((e.target as HTMLElement).closest('button') && mode === 'move') return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, sx: e.clientX, sy: e.clientY, g: geom };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    const next =
      d.mode === 'move'
        ? { ...d.g, x: d.g.x + dx, y: d.g.y + dy }
        : { ...d.g, w: d.g.w + dx, h: d.g.h + dy };
    setGeom(clampGeometry(next, window.innerWidth, window.innerHeight));
  };
  const onPointerUp = () => {
    if (drag.current && geom) saveGeometry(geom);
    drag.current = null;
  };
  // Keyboard: move with arrows on the title bar (accessibility).
  const nudge = (e: React.KeyboardEvent) => {
    if (!geom || narrow) return;
    const step = e.shiftKey ? 40 : 12;
    const k = e.key;
    const d =
      k === 'ArrowLeft'
        ? [-step, 0]
        : k === 'ArrowRight'
          ? [step, 0]
          : k === 'ArrowUp'
            ? [0, -step]
            : k === 'ArrowDown'
              ? [0, step]
              : null;
    if (!d) return;
    e.preventDefault();
    const g = clampGeometry(
      { ...geom, x: geom.x + d[0]!, y: geom.y + d[1]! },
      window.innerWidth,
      window.innerHeight,
    );
    setGeom(g);
    saveGeometry(g);
  };

  if (!pad.open || !geom) return null;
  const counts = {
    shared: (data.notes ?? []).filter((n) => n.shared).length,
    private: (data.notes ?? []).filter((n) => !n.shared && n.authorId === me).length,
  };

  if (pad.minimized)
    return (
      <motion.button
        initial={reduce ? false : { opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        onClick={() => notepad.minimize(false)}
        className="pointer-events-auto fixed z-[70] flex items-center gap-2 rounded-full border border-white/15 bg-[#0b1220]/95 px-3.5 py-2 text-label text-white shadow-2xl backdrop-blur hover:bg-[#111a2e]"
        style={narrow ? { right: 12, bottom: 112 } : { left: geom.x, top: geom.y }}
        data-testid="notepad-chip"
        aria-label="Open the call notepad"
      >
        <NotebookPen className="size-4 text-accent" />
        Notes
        <span className="rounded-full bg-white/10 px-1.5 text-meta">
          {counts.shared + counts.private}
        </span>
        <Maximize2 className="size-3.5 text-white/60" />
      </motion.button>
    );

  const tabs: { id: NotepadTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'shared', label: 'Shared', icon: <Users className="size-3.5" />, count: counts.shared },
    { id: 'private', label: 'Private', icon: <Lock className="size-3.5" />, count: counts.private },
    { id: 'transcript', label: 'Transcript', icon: <ScrollText className="size-3.5" /> },
  ];

  return (
    <AnimatePresence>
      <motion.section
        key="pad"
        role="dialog"
        aria-label="Call notepad"
        aria-modal={false}
        initial={reduce ? false : { opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12 }}
        transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
        className={cn(
          'pointer-events-auto fixed z-[70] flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0b1220]/96 text-white shadow-[0_24px_64px_rgba(0,0,0,0.55)] backdrop-blur-xl',
          narrow && 'inset-x-2 bottom-24 h-[62vh]',
        )}
        style={narrow ? undefined : { left: geom.x, top: geom.y, width: geom.w, height: geom.h }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        data-testid="call-notepad"
      >
        <header
          className={cn(
            'flex select-none items-center gap-2 border-b border-white/10 bg-white/[0.03] px-3 py-2',
            !narrow && 'cursor-grab active:cursor-grabbing',
          )}
          onPointerDown={onPointerDown('move')}
          onKeyDown={nudge}
          tabIndex={narrow ? -1 : 0}
          aria-label="Call notepad. Drag, or use the arrow keys, to move it"
        >
          {!narrow ? <GripHorizontal className="size-4 text-white/35" aria-hidden /> : null}
          <NotebookPen className="size-4 text-accent" aria-hidden />
          <p className="flex-1 truncate text-label">Call notepad</p>
          <SaveState callId={callId} />
          <button
            onClick={() => notepad.minimize(true)}
            aria-label="Minimise notepad"
            className="rounded-md p-1.5 text-white/70 hover:bg-white/10"
            data-testid="notepad-minimise"
          >
            <Minus className="size-4" />
          </button>
          <button
            onClick={notepad.close}
            aria-label="Close notepad"
            className="rounded-md p-1.5 text-white/70 hover:bg-white/10"
          >
            <X className="size-4" />
          </button>
        </header>
        <div
          role="tablist"
          aria-label="Notepad"
          className="flex gap-1 border-b border-white/10 px-2 pt-1.5"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={pad.tab === t.id}
              onClick={() => notepad.tab(t.id)}
              className={cn(
                'relative flex min-h-8 items-center gap-1.5 rounded-t-lg px-3 pb-2 pt-1.5 text-meta font-semibold transition',
                pad.tab === t.id ? 'text-white' : 'text-white/55 hover:text-white/85',
              )}
              data-testid={`notepad-tab-${t.id}`}
            >
              {t.icon}
              {t.label}
              {t.count ? (
                <span className="rounded-full bg-white/10 px-1.5 text-[10px]">{t.count}</span>
              ) : null}
              {pad.tab === t.id ? (
                <motion.span
                  layoutId="pad-tab"
                  className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent"
                />
              ) : null}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1">
          {pad.tab === 'transcript' ? (
            <LiveTranscriptPanel
              callId={callId}
              startedAt={startedAt}
              captions={captions}
              captionsEnabled={captionsEnabled}
              canTranscribe={canTranscribe}
            />
          ) : (
            <NotesPanel
              key={pad.tab}
              shared={pad.tab === 'shared'}
              callId={callId}
              startedAt={startedAt}
              me={me}
              data={data}
            />
          )}
        </div>
        {!narrow ? (
          <span
            role="presentation"
            onPointerDown={onPointerDown('size')}
            className="absolute bottom-0 right-0 size-5 cursor-se-resize"
            style={{
              background:
                'linear-gradient(135deg, transparent 55%, rgba(255,255,255,0.35) 55%, rgba(255,255,255,0.35) 62%, transparent 62%, transparent 72%, rgba(255,255,255,0.35) 72%, rgba(255,255,255,0.35) 79%, transparent 79%)',
            }}
            data-testid="notepad-resize"
            title={`Drag to resize (at least ${PAD_MIN.w}×${PAD_MIN.h})`}
          />
        ) : null}
      </motion.section>
    </AnimatePresence>
  );
}

function SaveState({ callId }: { callId: string }) {
  const { waiting, error } = useNotepadQueue(callId);
  if (error === 'offline' && waiting.length)
    return (
      <span className="text-[11px] text-warning" role="status" data-testid="notepad-offline">
        Offline · {waiting.length} waiting
      </span>
    );
  if (waiting.length)
    return (
      <span className="flex items-center gap-1 text-[11px] text-white/55" role="status">
        <LogoSpinner className="size-3" /> Saving…
      </span>
    );
  return (
    <span className="text-[11px] text-white/45" role="status" data-testid="notepad-saved">
      Saved
    </span>
  );
}

function NotesPanel({
  shared,
  callId,
  startedAt,
  me,
  data,
}: {
  shared: boolean;
  callId: string;
  startedAt: string;
  me: string;
  data: ReturnType<typeof useCallNotes>;
}) {
  const api = useCallRecordsApi();
  const elapsed = useElapsedMs(startedAt);
  useNotepadQueue(callId); // re-render when the queue changes
  const [draftKey, setDraftKey] = React.useState(() => crypto.randomUUID());
  const [text, setText] = React.useState('');
  const [kind, setKind] = React.useState<CallNoteKind>('note');
  const [followUp, setFollowUp] = React.useState('');
  const [stamp, setStamp] = React.useState<number | null>(null);
  const box = React.useRef<HTMLTextAreaElement>(null);
  const list = React.useRef<HTMLOListElement>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftNote = noteIdFor(draftKey);

  const notes = (data.notes ?? []).filter(
    (n) => (shared ? n.shared : !n.shared && n.authorId === me) && n.noteId !== draftNote,
  );
  const waiting = pendingCreates(callId).filter((p) => p.shared === shared && p.key !== draftKey);

  // The box saves by itself: the first pause creates the note, later pauses update it.
  const save = (value: string, k = kind) => {
    const body = value.trim();
    if (!body) return;
    const noteId = noteIdFor(draftKey);
    const due = followUp ? new Date(`${followUp}T09:00:00`).toISOString() : null;
    if (noteId)
      enqueue({ op: 'update', key: draftKey, callId, noteId, body: { text: body, kind: k } });
    else
      enqueue({
        op: 'create',
        key: draftKey,
        callId,
        body: {
          callId,
          clientId: draftKey,
          kind: k,
          text: body,
          shared,
          callAtMs: stamp ?? elapsed(),
          followUpAt: due,
          remindAt: due,
        },
      });
    void flush(api, data.upsert);
  };
  const schedule = (value: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save(value), SAVE_AFTER_MS);
  };
  const finish = () => {
    if (timer.current) clearTimeout(timer.current);
    save(text);
    setText('');
    setFollowUp('');
    setStamp(null);
    setKind('note');
    setDraftKey(crypto.randomUUID());
    requestAnimationFrame(() => {
      list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
      box.current?.focus();
    });
  };
  const insertTime = () => {
    const ms = elapsed();
    const el = box.current;
    const at = el?.selectionStart ?? text.length;
    const next = text.slice(0, at) + noteTimestamp(ms) + text.slice(el?.selectionEnd ?? at);
    setText(next);
    if (stamp === null) setStamp(ms);
    schedule(next);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = at + noteTimestamp(ms).length;
      el?.setSelectionRange(pos, pos);
    });
  };

  return (
    <div className="flex h-full flex-col">
      <ol
        ref={list}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3"
        data-testid="notepad-list"
      >
        {data.notes === null ? (
          <li className="flex items-center gap-2 text-meta text-white/55">
            <LogoSpinner className="size-4" /> Loading notes…
          </li>
        ) : notes.length === 0 && waiting.length === 0 ? (
          <li className="rounded-xl border border-dashed border-white/15 p-3 text-meta text-white/60">
            {shared ? (
              <>
                <b className="text-white/85">Shared notes</b> are seen by everyone in this call,
                live, and stay with the call afterwards. Others in the call can edit them; every
                change keeps who made it.
              </>
            ) : (
              <>
                <b className="text-white/85">Private notes</b> are only for you. Nobody else in the
                call (or after it) can see them.
              </>
            )}
          </li>
        ) : null}
        {notes.map((n) => (
          <NoteBlock
            key={n.noteId}
            note={n}
            me={me}
            onSaved={data.upsert}
            onDeleted={() => void data.reload()}
          />
        ))}
        {waiting.map((p) => (
          <li
            key={p.key}
            className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 opacity-80"
          >
            <p className="mb-1 text-[11px] text-white/50">Waiting to save…</p>
            <p className="whitespace-pre-wrap text-meta">{p.text}</p>
          </li>
        ))}
      </ol>
      <div className="space-y-2 border-t border-white/10 bg-black/20 p-2.5">
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Kind of note">
          {CALL_NOTE_KINDS.map((k) => (
            <button
              key={k}
              role="radio"
              aria-checked={kind === k}
              onClick={() => {
                setKind(k);
                if (text.trim()) save(text, k);
              }}
              className={cn(
                'min-h-6 rounded-full px-2 py-0.5 text-[11px] transition',
                kind === k
                  ? KIND_TONE[k] + ' ring-1 ring-white/40'
                  : 'text-white/55 hover:bg-white/10',
              )}
            >
              {CALL_NOTE_KIND_LABEL[k]}
            </button>
          ))}
        </div>
        <textarea
          ref={box}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            schedule(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              finish();
            }
          }}
          rows={3}
          placeholder={
            shared
              ? 'Write a shared note… everyone in the call sees it. It saves as you type.'
              : 'Write a private note… only you see it. It saves as you type.'
          }
          className="w-full resize-none rounded-lg border border-white/15 bg-black/30 px-2.5 py-2 text-meta text-white placeholder:text-white/40 focus:border-accent focus:outline-none"
          data-testid="notepad-input"
          aria-label={shared ? 'New shared note' : 'New private note'}
        />
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/70">
          <button
            onClick={insertTime}
            className="flex min-h-7 items-center gap-1 rounded-md border border-white/15 px-2 hover:bg-white/10"
            data-testid="notepad-insert-time"
          >
            <Clock className="size-3.5" /> Insert time
          </button>
          <label className="flex items-center gap-1">
            Follow up
            <input
              type="date"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              className="rounded border border-white/15 bg-black/30 px-1 py-0.5 text-white [color-scheme:dark]"
            />
          </label>
          <button
            onClick={finish}
            disabled={!text.trim()}
            className="ml-auto flex min-h-7 items-center gap-1 rounded-lg bg-accent px-3 font-semibold text-accent-fg disabled:opacity-40"
            data-testid="notepad-add"
            title="Ctrl+Enter"
          >
            <Plus className="size-3.5" /> New note
          </button>
        </div>
      </div>
    </div>
  );
}

function NoteBlock({
  note,
  me,
  onSaved,
  onDeleted,
}: {
  note: CallNote;
  me: string;
  onSaved: (n: CallNote) => void;
  onDeleted: () => void;
}) {
  const api = useCallRecordsApi();
  const [draft, setDraft] = React.useState(note.text);
  const [focused, setFocused] = React.useState(false);
  const [conflict, setConflict] = React.useState<CallNote | null>(null);
  const [history, setHistory] = React.useState<CallNoteHistory | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = `note:${note.noteId}`;
  useNotepadQueue(note.callId);

  // Someone else's change shows at once when I'm not typing in this note.
  React.useEffect(() => {
    if (!focused) setDraft(note.text);
  }, [note.text, note.revision, focused]);
  // A save of mine that crossed someone else's: show theirs and keep mine in the box.
  React.useEffect(() => {
    const c = takeConflict(note.noteId);
    if (c) {
      setConflict(c);
      onSaved(c);
    }
  });

  const save = (text: string, extra: { kind?: CallNoteKind } = {}) => {
    if (!text.trim()) return;
    enqueue({
      op: 'update',
      key,
      callId: note.callId,
      noteId: note.noteId,
      body: { text: text.trim(), revision: conflict?.revision ?? note.revision, ...extra },
    });
    setConflict(null);
    void flush(api, onSaved);
  };
  const mine = note.authorId === me;
  const author = mine ? 'You' : note.authorName || 'Someone';
  return (
    <li
      className="group rounded-xl border border-white/10 bg-white/[0.04] p-2.5 transition hover:border-white/20"
      data-testid="notepad-note"
    >
      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px]">
        <Avatar profileId={note.authorId} name={note.authorName || 'Someone'} size="xs" />
        <PersonLink
          userId={mine ? null : note.authorId}
          name={author}
          className="font-semibold text-white/85"
        />
        {note.callAtMs !== null ? (
          <span className="rounded bg-white/10 px-1 font-mono text-white/70">
            {formatTimestamp(note.callAtMs)}
          </span>
        ) : null}
        <span className={cn('rounded-full px-2 py-0.5 font-semibold', KIND_TONE[note.kind])}>
          {CALL_NOTE_KIND_LABEL[note.kind]}
        </span>
        {note.editedByName && note.editedBy !== note.authorId ? (
          <span className="text-white/50" data-testid="notepad-edited-by">
            · edited by {note.editedBy === me ? 'you' : note.editedByName}
          </span>
        ) : null}
        <span className="ml-auto flex items-center gap-0.5 opacity-70 transition group-hover:opacity-100">
          {note.versions ? (
            <button
              onClick={() =>
                history
                  ? setHistory(null)
                  : void api
                      .noteHistory(note.noteId)
                      .then(setHistory)
                      .catch(() => undefined)
              }
              className="rounded p-1 hover:bg-white/10"
              aria-label="Edit history"
              title="Edit history"
              data-testid="notepad-history"
            >
              <History className="size-3.5" />
            </button>
          ) : null}
          {note.canDelete ? (
            confirmDelete ? (
              <button
                onClick={() =>
                  void api
                    .removeNote(note.noteId)
                    .then(onDeleted)
                    .catch(() => setConfirmDelete(false))
                }
                className="rounded bg-danger px-1.5 py-0.5 text-[10px] font-semibold text-white"
              >
                Delete?
              </button>
            ) : (
              <button
                onClick={() => setConfirmDelete(true)}
                onBlur={() => setTimeout(() => setConfirmDelete(false), 150)}
                className="rounded p-1 hover:bg-white/10"
                aria-label="Delete note"
              >
                <Trash2 className="size-3.5" />
              </button>
            )
          ) : null}
        </span>
      </div>
      {conflict ? (
        <p
          className="mb-1.5 flex items-start gap-1.5 rounded-md bg-warning/15 px-2 py-1 text-[11px] text-[#FCD58A]"
          role="status"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
          <span className="flex-1">
            {conflict.editedByName ?? 'Someone'} changed this note while you typed. Their text: “
            {conflict.text.slice(0, 160)}”.
          </span>
          <button className="font-semibold underline" onClick={() => save(draft)}>
            Keep mine
          </button>
          <button
            className="underline"
            onClick={() => {
              setDraft(conflict.text);
              setConflict(null);
            }}
          >
            Use theirs
          </button>
        </p>
      ) : null}
      {note.canEdit ? (
        <textarea
          value={draft}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            if (timer.current) {
              clearTimeout(timer.current);
              if (draft !== note.text) save(draft);
            }
          }}
          onChange={(e) => {
            const v = e.target.value;
            setDraft(v);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => {
              timer.current = null;
              save(v);
            }, SAVE_AFTER_MS);
          }}
          rows={Math.min(8, Math.max(1, draft.split('\n').length))}
          className="w-full resize-none rounded-md border border-transparent bg-transparent px-1 py-0.5 text-meta text-white/90 hover:border-white/10 focus:border-accent/60 focus:bg-black/20 focus:outline-none"
          aria-label={`Note by ${author}`}
        />
      ) : (
        <p className="whitespace-pre-wrap px-1 text-meta text-white/90">{note.text}</p>
      )}
      {note.followUpAt ? (
        <p className="mt-1 px-1 text-[11px] text-[#fcd34d]">
          Follow up{' '}
          {new Date(note.followUpAt).toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'short',
          })}
        </p>
      ) : null}
      {history ? (
        <ol
          className="mt-2 space-y-1.5 border-t border-white/10 pt-2"
          data-testid="notepad-history-list"
        >
          {history.versions.map((v) => (
            <li key={v.revision} className="text-[11px] text-white/60">
              <span className="text-white/80">{v.byId === me ? 'You' : v.byName}</span>,{' '}
              {new Date(v.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
              : <span className="text-white/75">“{v.text}”</span>
            </li>
          ))}
        </ol>
      ) : null}
    </li>
  );
}

/** What is said, live, with speaker names and times; pause, resume and stop for everyone. */
function LiveTranscriptPanel({
  callId,
  startedAt,
  captions,
  captionsEnabled,
  canTranscribe,
}: {
  callId: string;
  startedAt: string;
  captions: { history: CaptionLine[]; error: string | null };
  captionsEnabled: boolean;
  canTranscribe: boolean;
}) {
  const api = useCallRecordsApi();
  const rec = useCallRecordingView();
  const s = rec.state?.record?.session ?? null;
  const [earlier, setEarlier] = React.useState<LiveTranscriptLine[]>([]);
  const [q, setQ] = React.useState('');
  const [follow, setFollow] = React.useState(true);
  const list = React.useRef<HTMLOListElement>(null);
  const start = Date.parse(startedAt);
  React.useEffect(() => {
    void api
      .liveTranscript(callId)
      .then((t) => setEarlier(t.lines))
      .catch(() => undefined);
  }, [api, callId, s?.sessionId]);
  const lastEarlier = earlier.length ? Date.parse(earlier.at(-1)!.at) : 0;
  const lines = [
    ...earlier.map((l) => ({ id: l.id, name: l.speakerName, text: l.text, atMs: l.atMs })),
    ...captions.history
      .filter((l) => l.at > lastEarlier + 500)
      .map((l) => ({ id: l.id, name: l.name, text: l.text, atMs: Math.max(0, l.at - start) })),
  ];
  const shown = q.trim()
    ? lines.filter((l) => `${l.name} ${l.text}`.toLowerCase().includes(q.trim().toLowerCase()))
    : lines;
  React.useEffect(() => {
    if (follow && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [shown.length, follow]);

  const live = s?.options.transcript && s.state === 'live';
  const paused = s?.options.transcript && s.state === 'paused';
  const state = live ? 'Live' : paused ? 'Paused' : s?.state === 'consent' ? 'Asking' : 'Off';
  const copyProtected = useCopyProtected();
  const copy = () =>
    void navigator.clipboard
      ?.writeText(lines.map((l) => `[${formatTimestamp(l.atMs)}] ${l.name}: ${l.text}`).join('\n'))
      .catch(() => undefined);

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2">
        <span
          className={cn(
            'flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold',
            live
              ? 'bg-[#ff6b6b]/15 text-[#ffb4b4]'
              : paused
                ? 'bg-warning/15 text-[#FCD58A]'
                : 'bg-white/10 text-white/60',
          )}
          data-testid="transcript-state"
        >
          {live ? <span className="size-1.5 animate-pulse rounded-full bg-[#ff6b6b]" /> : null}
          {state}
        </span>
        <div className="flex-1" />
        {!s ? (
          <button
            disabled={!canTranscribe || !rec.state?.canRecord || rec.busy}
            onClick={() =>
              void rec.actions?.start({
                audio: false,
                video: false,
                transcript: true,
                mode: 'audio',
              })
            }
            className="flex min-h-7 items-center gap-1.5 rounded-lg bg-accent px-2.5 text-[11px] font-semibold text-accent-fg disabled:opacity-40"
            data-testid="transcript-start"
          >
            <ScrollText className="size-3.5" /> Start live transcript
          </button>
        ) : s.options.transcript && (live || paused) ? (
          <>
            <button
              onClick={() => void (paused ? rec.actions?.resume() : rec.actions?.pause())}
              disabled={rec.busy}
              className="flex min-h-7 items-center gap-1 rounded-lg border border-white/15 px-2 text-[11px] hover:bg-white/10"
              data-testid={paused ? 'transcript-resume' : 'transcript-pause'}
            >
              {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button
              onClick={() => void rec.actions?.stop()}
              disabled={rec.busy}
              className="flex min-h-7 items-center gap-1 rounded-lg border border-[#ff6b6b]/40 px-2 text-[11px] text-[#ffb4b4] hover:bg-[#ff6b6b]/10"
              data-testid="transcript-stop"
            >
              <Square className="size-3 fill-current" /> Stop
            </button>
          </>
        ) : null}
        {copyProtected ? null : (
          <button
            onClick={copy}
            disabled={!lines.length}
            className="rounded-md p-1.5 text-white/70 hover:bg-white/10 disabled:opacity-30"
            aria-label="Copy transcript"
            title="Copy transcript"
          >
            <Copy className="size-3.5" />
          </button>
        )}
      </div>
      <div className="flex items-center gap-2 px-3 py-1.5">
        <Search className="size-3.5 text-white/40" aria-hidden />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find in transcript"
          className="w-full bg-transparent text-meta text-white placeholder:text-white/35 focus:outline-none"
          aria-label="Find in transcript"
        />
      </div>
      <ol
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
        }}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-3"
        aria-live="polite"
        data-testid="transcript-lines"
      >
        {shown.map((l) => (
          <li key={l.id} className="text-meta leading-relaxed">
            <span className="mr-1.5 font-mono text-[11px] text-white/40">
              {formatTimestamp(l.atMs)}
            </span>
            <span className="font-semibold" style={{ color: toneOf(l.name) }}>
              {l.name}
            </span>
            <span className="text-white/85">: {l.text}</span>
          </li>
        ))}
        {!lines.length ? (
          <li className="rounded-xl border border-dashed border-white/15 p-3 text-meta text-white/60">
            {!canTranscribe
              ? 'Live transcripts work in SampConnect calls. This call runs in another engine; notes still work.'
              : !captionsEnabled
                ? 'Live transcription needs your workspace’s speech-to-text server (Settings → Integrations → Speech-to-text). Recordings are still transcribed after the call once one is added.'
                : s?.options.transcript
                  ? live
                    ? 'Listening… lines appear here a few seconds after each person speaks.'
                    : 'Paused. Nothing is transcribed until someone resumes.'
                  : s
                    ? 'This recording has no transcript. Stop it and start again with a transcript to see one here.'
                    : 'Start a live transcript to see what everyone says, with names and times. Everyone in the call is asked first (or told, by your workspace rule).'}
          </li>
        ) : null}
        {captions.error && live ? (
          <li className="text-[11px] text-warning">{captions.error}</li>
        ) : null}
      </ol>
      {!follow ? (
        <button
          onClick={() => {
            setFollow(true);
            if (list.current) list.current.scrollTop = list.current.scrollHeight;
          }}
          className="mx-auto mb-2 rounded-full bg-accent px-3 py-1 text-[11px] font-semibold text-accent-fg shadow"
        >
          Jump to latest
        </button>
      ) : null}
      <p className="border-t border-white/10 px-3 py-1.5 text-[10px] text-white/45">
        Times are from the start of the call. Speech-to-text is never 100% accurate; the transcript
        from the recording (when there is one) replaces this after the call.
      </p>
    </div>
  );
}
