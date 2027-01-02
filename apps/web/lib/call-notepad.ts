'use client';
import * as React from 'react';
import type { CallNote, CallNoteKind, CreateCallNote, UpdateCallNote } from '@sampledge/contracts';
import type { CallRecordsApi } from './call-records';

/**
 * The call notepad's save queue (docs/call-records.md → Call notepad). Every keystroke-pause
 * saves through here: the change is written to this device first (localStorage), then sent.
 * Offline or on a flaky network the queue keeps the change and sends it when the connection
 * is back, so a note typed in a call is never lost. New notes carry a client id (the server
 * saves them once however often they are retried); edits carry the revision they were based
 * on, so a note someone else changed meanwhile comes back as a conflict instead of being
 * overwritten.
 */
export type NotepadOp =
  | { op: 'create'; key: string; callId: string; body: CreateCallNote & { clientId: string } }
  | { op: 'update'; key: string; callId: string; noteId: string; body: UpdateCallNote };

const STORE = 'sc:call-notepad:queue';

export function readQueue(): NotepadOp[] {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as NotepadOp[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(q: NotepadOp[]) {
  try {
    localStorage.setItem(STORE, JSON.stringify(q));
  } catch {
    /* private mode: the in-memory copy still works */
  }
}

/** Notes still waiting on this device are gone too (lib/forget-device.ts). */
export const clearCallNotes = () => writeQueue([]);

/**
 * Adds a change, folding it into one already waiting for the same note: typing more into a
 * note that hasn't reached the server yet sends one request, not one per pause.
 */
export function mergeOp(q: NotepadOp[], next: NotepadOp): NotepadOp[] {
  const out = [...q];
  const i = out.findIndex((x) => x.key === next.key);
  if (i < 0) return [...out, next];
  const cur = out[i]!;
  if (cur.op === 'create')
    out[i] = {
      ...cur,
      body: { ...cur.body, ...(next.body as Partial<CreateCallNote>) },
    } as NotepadOp;
  else if (next.op === 'update')
    // Keep the revision the first waiting edit was based on.
    out[i] = { ...cur, body: { ...cur.body, ...next.body, revision: cur.body.revision } };
  else out[i] = next;
  return out;
}

type Listener = () => void;
const listeners = new Set<Listener>();
let queue: NotepadOp[] | null = null;
let flushing = false;
/** clientId → noteId once a new note is saved. */
const created = new Map<string, string>();
/** Notes that came back as conflicts: noteId → the server's note. */
const conflicts = new Map<string, CallNote>();
let lastError: string | null = null;

function q(): NotepadOp[] {
  if (!queue) queue = readQueue();
  return queue;
}
function changed() {
  for (const l of listeners) l();
}

export function noteIdFor(key: string): string | null {
  return created.get(key) ?? (key.startsWith('note:') ? key.slice(5) : null);
}

export function enqueue(op: NotepadOp) {
  queue = mergeOp(q(), op);
  writeQueue(queue);
  changed();
}

export function takeConflict(noteId: string): CallNote | null {
  const c = conflicts.get(noteId) ?? null;
  conflicts.delete(noteId);
  return c;
}

/** Sends what is waiting, in order. Stops at the first network failure (tries again later). */
export async function flush(api: CallRecordsApi, onSaved?: (n: CallNote) => void) {
  if (flushing) return;
  flushing = true;
  try {
    while (q().length) {
      const op = q()[0]!;
      try {
        let n: CallNote;
        if (op.op === 'create') {
          n = await api.createNote(op.body);
          created.set(op.key, n.noteId);
          // Edits typed while it was being created now go to the saved note.
          queue = q()
            .slice(1)
            .map((x) =>
              x.op === 'create' && x.key === op.key
                ? ({
                    op: 'update',
                    key: op.key,
                    callId: x.callId,
                    noteId: n.noteId,
                    body: { text: x.body.text },
                  } as NotepadOp)
                : x,
            );
        } else {
          const noteId = created.get(op.key) ?? op.noteId;
          n = await api.updateNote(noteId, op.body);
          queue = q().slice(1);
        }
        lastError = null;
        writeQueue(q());
        onSaved?.(n);
      } catch (e) {
        const status = (e as { status?: number }).status ?? 0;
        if (!status || status >= 500 || status === 429) {
          lastError = 'offline';
          break; // keep it; try again when back online
        }
        const details = (e as { error?: { details?: { note?: CallNote } } }).error?.details;
        if (status === 409 && details?.note) conflicts.set(details.note.noteId, details.note);
        else lastError = (e as Error).message;
        queue = q().slice(1);
        writeQueue(q());
      }
      changed();
    }
  } finally {
    flushing = false;
    changed();
  }
}

/** Waiting changes and the last problem, for the "Saving… / Saved / Offline" line. */
export function useNotepadQueue(callId: string | null) {
  const [, tick] = React.useState(0);
  React.useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  const waiting = q().filter((x) => x.callId === callId);
  return { waiting, error: lastError, conflicts };
}

/** Retries waiting changes when the network comes back, and every 15 seconds. */
export function useNotepadFlusher(api: CallRecordsApi, onSaved?: (n: CallNote) => void) {
  const saved = React.useRef(onSaved);
  saved.current = onSaved;
  React.useEffect(() => {
    const go = () => void flush(api, (n) => saved.current?.(n));
    go();
    window.addEventListener('online', go);
    const t = setInterval(go, 15_000);
    return () => {
      window.removeEventListener('online', go);
      clearInterval(t);
    };
  }, [api]);
}

/** A note waiting to be created, shown until the server has it. */
export function pendingCreates(
  callId: string,
): { key: string; kind: CallNoteKind; text: string; shared: boolean }[] {
  return q()
    .filter(
      (x): x is Extract<NotepadOp, { op: 'create' }> => x.op === 'create' && x.callId === callId,
    )
    .map((x) => ({
      key: x.key,
      kind: (x.body.kind ?? 'note') as CallNoteKind,
      text: x.body.text,
      shared: !!x.body.shared,
    }));
}

// ---------- the floating window ----------

export interface PadGeometry {
  x: number;
  y: number;
  w: number;
  h: number;
}
const GEOM = 'sc:call-notepad:geometry';
export const PAD_MIN = { w: 300, h: 260 };

/** Keeps the window on screen (and at least its minimum size). */
export function clampGeometry(g: PadGeometry, vw: number, vh: number): PadGeometry {
  const w = Math.min(Math.max(g.w, PAD_MIN.w), Math.max(PAD_MIN.w, vw - 16));
  const h = Math.min(Math.max(g.h, PAD_MIN.h), Math.max(PAD_MIN.h, vh - 16));
  return {
    w,
    h,
    x: Math.min(Math.max(8, g.x), Math.max(8, vw - w - 8)),
    y: Math.min(Math.max(8, g.y), Math.max(8, vh - h - 8)),
  };
}

export function loadGeometry(vw: number, vh: number): PadGeometry {
  let g: PadGeometry | null = null;
  try {
    const raw = localStorage.getItem(GEOM);
    if (raw) g = JSON.parse(raw) as PadGeometry;
  } catch {
    /* default */
  }
  return clampGeometry(
    g ?? { x: vw - 400 - 16, y: 72, w: 400, h: Math.min(600, vh - 200) },
    vw,
    vh,
  );
}

export function saveGeometry(g: PadGeometry) {
  try {
    localStorage.setItem(GEOM, JSON.stringify(g));
  } catch {
    /* ignore */
  }
}

// ---------- open / closed, shared by the call screens ----------

export type NotepadTab = 'shared' | 'private' | 'transcript';
type PadState = { open: boolean; minimized: boolean; tab: NotepadTab };
let pad: PadState = { open: false, minimized: false, tab: 'shared' };
const padListeners = new Set<Listener>();
function setPad(p: Partial<PadState>) {
  pad = { ...pad, ...p };
  for (const l of padListeners) l();
}
export const notepad = {
  open: (tab?: NotepadTab) => setPad({ open: true, minimized: false, ...(tab ? { tab } : {}) }),
  toggle: (tab: NotepadTab) =>
    pad.open && !pad.minimized && pad.tab === tab
      ? setPad({ open: false })
      : setPad({ open: true, minimized: false, tab }),
  close: () => setPad({ open: false }),
  minimize: (m: boolean) => setPad({ minimized: m }),
  tab: (tab: NotepadTab) => setPad({ tab }),
};
export function useNotepad(): PadState {
  return React.useSyncExternalStore(
    (l) => {
      padListeners.add(l);
      return () => padListeners.delete(l);
    },
    () => pad,
    () => pad,
  );
}
