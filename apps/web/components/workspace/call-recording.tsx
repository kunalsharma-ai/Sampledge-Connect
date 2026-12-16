'use client';
import * as React from 'react';
import {
  AudioLines,
  Check,
  CircleAlert,
  Clapperboard,
  FileText,
  Loader2,
  NotebookPen,
  ShieldCheck,
  Square,
  X,
} from 'lucide-react';
import {
  CALL_NOTE_KIND_LABEL,
  CALL_NOTE_KINDS,
  formatTimestamp,
  type CallNote,
  type CallNoteKind,
  type CallRecord,
  type CallRecordState,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { callRecordsApi, useCallRecordChange, useCallRecordsApi } from '@/lib/call-records';
import { CallRecorder, appRecordingSupported, type RecorderStatus } from '@/lib/call-recorder';
import type { CurrentCall } from '@/lib/calls';
import type { DirectoryEntry } from '@/lib/engine';
import { nameOf } from './helpers';

/**
 * Call Recordings & Transcripts inside a call (docs/call-records.md): the Record options
 * (audio, video, transcript), the consent banner everyone sees, the REC chip with upload state,
 * and the notes panel. One controller per call keeps the state and the recorder; everything else
 * reads it from a small store, so the voice and video screens and the minimized pill agree.
 */

type View = {
  callId: string | null;
  state: CallRecordState | null;
  recorder: RecorderStatus | null;
  busy: boolean;
  error: string | null;
};
let view: View = { callId: null, state: null, recorder: null, busy: false, error: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<View>) => {
  view = { ...view, ...patch };
  for (const l of listeners) l();
};
let recorder: CallRecorder | null = null;
let recorderSession: string | null = null;
let actions: {
  start(o: { audio: boolean; video: boolean; transcript: boolean }): Promise<void>;
  stop(): Promise<void>;
  consent(accept: boolean): Promise<void>;
  refresh(): Promise<void>;
} | null = null;

export function useCallRecordingView() {
  const v = React.useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => view,
    () => view,
  );
  return { ...v, actions };
}

/** Mounted once by the call screen: keeps the state fresh and runs the recorder when it's mine. */
export function useCallRecordingController(
  cur: CurrentCall | null,
  me: string,
  directory: Map<string, DirectoryEntry>,
) {
  const { getAccessToken } = useAuth();
  const api = React.useMemo(() => callRecordsApi(getAccessToken), [getAccessToken]);
  const callId = cur?.call.callId ?? null;
  const room = cur?.room ?? null;
  const dirRef = React.useRef(directory);
  dirRef.current = directory;

  const refresh = React.useCallback(async () => {
    if (!callId) return;
    try {
      const state = await api.state(callId);
      if (view.callId === callId) set({ state, error: null });
    } catch {
      /* keep what we have; the next event refreshes */
    }
  }, [api, callId]);

  React.useEffect(() => {
    set({ callId, state: null, error: null, recorder: recorder ? view.recorder : null });
    if (callId) void refresh();
  }, [callId, refresh]);

  useCallRecordChange((e) => {
    if (!e.callId || e.callId === callId) void refresh();
  });

  // Recording state changes every few seconds while consent is pending: poll lightly too.
  const session = view.state?.record?.session ?? null;
  React.useEffect(() => {
    if (!session) return;
    const t = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(t);
  }, [session?.sessionId, refresh]);

  // Start or stop my recorder to match the session.
  React.useEffect(() => {
    const rec = view.state?.record;
    const s = rec?.session;
    const mine = s && s.source === 'app' && s.recorderId === me;
    if (mine && s.state === 'live' && room && recorderSession !== s.sessionId && !recorder) {
      recorderSession = s.sessionId;
      const r = new CallRecorder(
        room,
        api,
        rec.recordId,
        s.sessionId,
        s.options,
        (identity) =>
          room.getParticipantByIdentity?.(identity)?.name ||
          (identity === me ? nameOf(me, dirRef.current) : nameOf(identity, dirRef.current)),
        (st) => set({ recorder: st }),
      );
      recorder = r;
      r.start().catch((e: Error) => {
        set({ error: `Recording could not start: ${e.message}` });
        recorder = null;
        void api.stop(rec.recordId).catch(() => undefined);
      });
      void room.localParticipant.setAttributes({ rec: 'call' }).catch(() => undefined);
    }
    if (recorder && (!s || s.state === 'stopping' || s.sessionId !== recorderSession)) {
      const r = recorder;
      recorder = null;
      void r.stop().finally(() => {
        recorderSession = null;
        void refresh();
      });
      void room?.localParticipant.setAttributes({ rec: '' }).catch(() => undefined);
    }
  }, [view.state, room, me, api, refresh]);

  // Leaving the call ends my recording (the recorder finishes its uploads on its own).
  React.useEffect(
    () => () => {
      if (recorder && !callId) void recorder.stop();
    },
    [callId],
  );

  actions = {
    refresh,
    async start(o) {
      if (!callId) return;
      set({ busy: true, error: null });
      try {
        const record = await api.start(callId, {
          ...o,
          source: appRecordingSupported() ? 'app' : 'server',
        });
        set({ state: view.state ? { ...view.state, record } : view.state });
        await refresh();
      } catch (e) {
        set({ error: (e as Error).message });
      } finally {
        set({ busy: false });
      }
    },
    async stop() {
      const id = view.state?.record?.recordId;
      if (!id) return;
      set({ busy: true });
      try {
        await api.stop(id);
        await refresh();
      } catch (e) {
        set({ error: (e as Error).message });
      } finally {
        set({ busy: false });
      }
    },
    async consent(accept) {
      const id = view.state?.record?.recordId;
      if (!id) return;
      try {
        await api.consent(id, accept);
        await refresh();
      } catch (e) {
        set({ error: (e as Error).message });
      }
    },
  };
}

const what = (o: { audio: boolean; video: boolean; transcript: boolean }) =>
  [o.video ? 'video' : null, o.audio ? 'audio' : null, o.transcript ? 'transcript' : null]
    .filter(Boolean)
    .join(', ');

/** The "Record" options in the call's Record menu. */
export function RecordOptions({ video, close }: { video: boolean; close: () => void }) {
  const { state, busy, error, actions: a } = useCallRecordingView();
  const s = state?.record?.session ?? null;
  const [o, setO] = React.useState({ audio: true, video, transcript: true });
  const box =
    'flex w-full items-center gap-3 rounded-xl border border-white/10 px-3 py-2 text-left transition hover:bg-white/10';
  if (!state)
    return (
      <p className="flex items-center gap-2 px-1 py-2 text-meta text-white/60">
        <Loader2 className="size-4 animate-spin" /> Checking recording…
      </p>
    );
  if (s)
    return (
      <div className="space-y-2" data-testid="record-running">
        <p className="px-1 text-meta text-white/70">
          {s.state === 'consent'
            ? `Waiting for everyone to allow recording (${what(s.options)}).`
            : s.state === 'stopping'
              ? 'Saving the last seconds…'
              : `Recording ${what(s.options)}.`}
        </p>
        <button
          className={cn(box, 'border-[#ff6b6b]/40')}
          disabled={busy || s.state === 'stopping'}
          onClick={() => {
            void a?.stop();
            close();
          }}
          data-testid="record-stop"
        >
          <Square className="size-5 fill-[#ff6b6b] text-[#ff6b6b]" />
          <span className="text-label">
            {s.state === 'consent' ? 'Cancel request' : 'Stop recording'}
          </span>
        </button>
      </div>
    );
  if (!state.canRecord) return <p className="px-1 py-1 text-meta text-white/70">{state.reason}</p>;
  const toggle = (k: keyof typeof o) => setO((x) => ({ ...x, [k]: !x[k] }));
  const choices: { k: keyof typeof o; icon: React.ReactNode; title: string; hint: string }[] = [
    ...(video
      ? [
          {
            k: 'video' as const,
            icon: <Clapperboard className="size-5 text-accent" />,
            title: 'Video recording',
            hint: 'Everyone’s camera and shared screens with the sound, one MP4/WebM file.',
          },
        ]
      : []),
    {
      k: 'audio',
      icon: <AudioLines className="size-5 text-success" />,
      title: video ? 'Audio recording (separate file)' : 'Audio recording',
      hint: 'Every voice in the call, playable on its own.',
    },
    {
      k: 'transcript',
      icon: <FileText className="size-5 text-warning" />,
      title: 'Text transcript',
      hint: state.transcriptionConfigured
        ? 'Timestamped, with speaker names. Made after the call by your own speech-to-text server.'
        : 'No speech-to-text server is set up yet: the audio is kept and transcribed once an admin adds one.',
    },
  ];
  return (
    <div className="space-y-2" data-testid="record-options">
      {choices.map((c) => (
        <button key={c.k} className={box} onClick={() => toggle(c.k)} aria-pressed={o[c.k]}>
          <span
            className={cn(
              'flex size-5 shrink-0 items-center justify-center rounded border',
              o[c.k] ? 'border-accent bg-accent text-accent-fg' : 'border-white/40',
            )}
          >
            {o[c.k] ? <Check className="size-3.5" /> : null}
          </span>
          {c.icon}
          <span className="min-w-0">
            <span className="block text-label">{c.title}</span>
            <span className="block text-[11px] text-white/55">{c.hint}</span>
          </span>
        </button>
      ))}
      <p className="flex items-start gap-2 px-1 text-[11px] text-white/60">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        {state.consentMode === 'ask'
          ? 'Everyone in the call is asked first. Recording starts when they all allow it.'
          : 'Everyone in the call sees that it is being recorded.'}
      </p>
      {error ? <p className="px-1 text-[11px] text-[#ffb4b4]">{error}</p> : null}
      <button
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#e5484d] px-3 py-2.5 text-label text-white hover:opacity-90 disabled:opacity-40"
        disabled={busy || (!o.audio && !o.video && !o.transcript)}
        onClick={() => {
          void a?.start(o).then(() => close());
        }}
        data-testid="record-start"
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <span className="size-2.5 rounded-full bg-white" />
        )}
        {state.consentMode === 'ask' ? 'Ask to record' : 'Start recording'}
      </button>
    </div>
  );
}

/** Banner over the call: consent request, "being recorded", or the requester's wait. */
export function RecordingConsentBanner({ me, onLeave }: { me: string; onLeave: () => void }) {
  const { state, actions: a, recorder } = useCallRecordingView();
  const s = state?.record?.session;
  const [dismissed, setDismissed] = React.useState<string | null>(null);
  if (!s) return null;
  const mine = s.consent.find((c) => c.userId === me);
  const pending = s.consent.filter((c) => c.state === 'pending');
  const by = s.startedBy === me ? 'You' : s.startedByName;
  const base =
    'mx-4 mb-2 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-2.5 text-meta sm:mx-6';
  if (s.state === 'consent' && mine?.state === 'pending')
    return (
      <div
        role="alertdialog"
        aria-label="Recording request"
        className={cn(base, 'border-[#ff6b6b]/50 bg-[#2a1215]/95 text-white')}
        data-testid="consent-banner"
      >
        <span className="size-2.5 animate-pulse rounded-full bg-[#ff6b6b]" />
        <span className="min-w-0 flex-1">
          <b>{s.startedByName}</b> wants to record this call ({what(s.options)}). The recording is
          kept in Recordings &amp; transcripts for the people in this call.
        </span>
        <button
          className="rounded-lg bg-white px-3 py-1.5 font-semibold text-[#111827]"
          onClick={() => void a?.consent(true)}
          data-testid="consent-allow"
        >
          Allow
        </button>
        <button
          className="rounded-lg border border-white/30 px-3 py-1.5"
          onClick={() => void a?.consent(false)}
          data-testid="consent-decline"
        >
          Don’t allow
        </button>
      </div>
    );
  if (s.state === 'consent')
    return (
      <div
        role="status"
        className={cn(base, 'border-white/15 bg-white/10 text-white/85')}
        data-testid="consent-waiting"
      >
        <Loader2 className="size-4 animate-spin" />
        {s.startedBy === me ? 'Asking' : `${s.startedByName} is asking`} everyone to allow
        recording…{' '}
        {pending.length
          ? `Waiting for ${pending.map((p) => p.name.split(' ')[0]).join(', ')}.`
          : ''}
      </div>
    );
  if (mine?.state === 'notified' && !mine.at && dismissed !== s.sessionId)
    return (
      <div
        role="alert"
        className={cn(base, 'border-[#ff6b6b]/50 bg-[#2a1215]/95 text-white')}
        data-testid="recording-notice"
      >
        <span className="size-2.5 animate-pulse rounded-full bg-[#ff6b6b]" />
        <span className="min-w-0 flex-1">
          This call is being recorded by {by} ({what(s.options)}). Staying in the call means you
          agree.
        </span>
        <button
          className="rounded-lg bg-white px-3 py-1.5 font-semibold text-[#111827]"
          onClick={() => {
            setDismissed(s.sessionId);
            void a?.consent(true);
          }}
        >
          OK
        </button>
        <button className="rounded-lg border border-white/30 px-3 py-1.5" onClick={onLeave}>
          Leave call
        </button>
      </div>
    );
  if (s.recorderId === me && recorder && (recorder.retrying || recorder.error))
    return (
      <div role="status" className={cn(base, 'border-warning/40 bg-warning/15 text-[#FCD58A]')}>
        <CircleAlert className="size-4" />
        {recorder.error ??
          `Connection trouble: ${recorder.waitingPieces} piece${recorder.waitingPieces === 1 ? '' : 's'} of the recording waiting to upload. Keep this window open; nothing is lost.`}
      </div>
    );
  return null;
}

/** The REC chip in the call header. */
export function CallRecordingChip({ me }: { me: string }) {
  const { state, recorder } = useCallRecordingView();
  const s = state?.record?.session;
  const [, tick] = React.useState(0);
  React.useEffect(() => {
    if (!s?.liveAt) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [s?.liveAt]);
  if (!s || s.state === 'consent') return null;
  const secs = s.liveAt ? Math.max(0, Math.floor((Date.now() - Date.parse(s.liveAt)) / 1000)) : 0;
  return (
    <span
      data-testid="call-rec-chip"
      className="flex items-center gap-2 rounded-full border border-[#ff6b6b]/50 bg-[#ff6b6b]/15 px-3 py-1 text-meta font-semibold text-[#ffb4b4]"
      aria-live="polite"
    >
      <span className="relative flex size-2.5">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#ff6b6b] opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex size-2.5 rounded-full bg-[#ff6b6b]" />
      </span>
      {s.state === 'stopping' ? 'Saving…' : `REC ${formatTimestamp(secs * 1000)}`}
      <span className="hidden font-normal text-white/70 md:inline">
        {what(s.options)}
        {s.recorderId === me && recorder?.uploadedBytes
          ? ` · ${(recorder.uploadedBytes / 1_048_576).toFixed(1)} MB saved`
          : ''}
      </span>
    </span>
  );
}

const KIND_TONE: Record<CallNoteKind, string> = {
  note: 'bg-white/10 text-white/80',
  point: 'bg-[#3b82f6]/20 text-[#93c5fd]',
  requirement: 'bg-[#a855f7]/20 text-[#d8b4fe]',
  commitment: 'bg-[#f59e0b]/20 text-[#fcd34d]',
  decision: 'bg-[#10b981]/20 text-[#6ee7b7]',
  action: 'bg-[#ef4444]/20 text-[#fca5a5]',
};

/** Notes while the call is going on (saved against the call; private unless shared). */
export function CallNotesPanel({
  callId,
  me,
  directory,
  onClose,
}: {
  callId: string;
  me: string;
  directory: Map<string, DirectoryEntry>;
  onClose: () => void;
}) {
  const api = useCallRecordsApi();
  const { state } = useCallRecordingView();
  const [notes, setNotes] = React.useState<CallNote[]>([]);
  const [text, setText] = React.useState('');
  const [kind, setKind] = React.useState<CallNoteKind>('note');
  const [shared, setShared] = React.useState(false);
  const [followUp, setFollowUp] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const load = React.useCallback(async () => {
    try {
      setNotes((await api.notes({ callId })).items);
    } catch {
      /* offline */
    }
  }, [api, callId]);
  React.useEffect(() => void load(), [load]);
  useCallRecordChange((e) => {
    if (e.callId === callId) void load();
  });
  const rec: CallRecord | null = state?.record ?? null;
  const at = () => {
    const live = rec?.session?.liveAt;
    if (!live) return null;
    const first = rec.files[0];
    const partStart = rec.files.find((f) => f.part === rec.session!.part);
    return Math.max(
      0,
      (partStart?.offsetMs ?? (first ? first.offsetMs : 0)) + Date.now() - Date.parse(live),
    );
  };
  const save = async () => {
    if (!text.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const n = await api.createNote({
        callId,
        kind,
        text: text.trim(),
        atMs: at(),
        shared,
        followUpAt: followUp ? new Date(`${followUp}T09:00:00`).toISOString() : null,
        remindAt: followUp ? new Date(`${followUp}T09:00:00`).toISOString() : null,
        clientId: crypto.randomUUID(),
      });
      setNotes((x) => [...x.filter((y) => y.noteId !== n.noteId), n]);
      setText('');
      setFollowUp('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div
      className="flex h-full w-full flex-col rounded-xl border border-white/10 bg-[#0b1220]/95 sm:w-80"
      data-testid="call-notes-panel"
    >
      <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
        <NotebookPen className="size-4 text-accent" />
        <p className="flex-1 text-label">Call notes</p>
        <button
          onClick={onClose}
          aria-label="Close notes"
          className="rounded p-1 hover:bg-white/10"
        >
          <X className="size-4" />
        </button>
      </div>
      <ol className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {notes.length === 0 ? (
          <li className="text-meta text-white/55">
            Write key points, client requirements, decisions and follow-ups. They are saved with
            this call in Recordings &amp; transcripts.
          </li>
        ) : null}
        {notes.map((n) => (
          <li key={n.noteId} className="rounded-lg border border-white/10 bg-white/5 p-2.5">
            <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className={cn('rounded-full px-2 py-0.5 font-semibold', KIND_TONE[n.kind])}>
                {CALL_NOTE_KIND_LABEL[n.kind]}
              </span>
              {n.atMs !== null ? (
                <span className="text-white/50">at {formatTimestamp(n.atMs)}</span>
              ) : null}
              {n.authorId !== me ? (
                <span className="text-white/50">· {nameOf(n.authorId, directory)}</span>
              ) : null}
              {n.shared ? <span className="text-white/50">· shared</span> : null}
            </div>
            <p className="whitespace-pre-wrap text-meta text-white/90">{n.text}</p>
            {n.followUpAt ? (
              <p className="mt-1 text-[11px] text-[#fcd34d]">
                Follow up{' '}
                {new Date(n.followUpAt).toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                })}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
      <div className="space-y-2 border-t border-white/10 p-3">
        <div className="flex flex-wrap gap-1">
          {CALL_NOTE_KINDS.map((k) => (
            <button
              key={k}
              onClick={() => setKind(k)}
              className={cn(
                'rounded-full px-2 py-0.5 text-[11px]',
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
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save();
          }}
          rows={3}
          placeholder="Type a note…"
          className="w-full resize-none rounded-lg border border-white/15 bg-black/30 px-2.5 py-2 text-meta text-white placeholder:text-white/40 focus:border-accent focus:outline-none"
          data-testid="call-note-input"
        />
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/70">
          <label className="flex items-center gap-1">
            Follow up
            <input
              type="date"
              value={followUp}
              onChange={(e) => setFollowUp(e.target.value)}
              className="rounded border border-white/15 bg-black/30 px-1 py-0.5 text-white [color-scheme:dark]"
            />
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
            Share with the call
          </label>
          <button
            onClick={() => void save()}
            disabled={saving || !text.trim()}
            className="ml-auto rounded-lg bg-accent px-3 py-1.5 font-semibold text-accent-fg disabled:opacity-40"
            data-testid="call-note-save"
          >
            Save
          </button>
        </div>
        {error ? <p className="text-[11px] text-[#ffb4b4]">{error}</p> : null}
      </div>
    </div>
  );
}
