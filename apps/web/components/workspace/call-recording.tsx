'use client';
import * as React from 'react';
import {
  AudioLines,
  Check,
  CircleAlert,
  Clapperboard,
  FileText,
  Laptop,
  LayoutDashboard,
  Loader2,
  MonitorUp,
  Pause,
  Play,
  Server,
  ShieldCheck,
  Square,
} from 'lucide-react';
import {
  RECORDING_MODE_INFO,
  formatTimestamp,
  type CallRecordState,
  type RecordingMode,
} from '@sampledge/contracts';
import { cn } from '@sampledge/ui';
import { useAuth } from '@/lib/auth';
import { callRecordsApi, useCallRecordChange } from '@/lib/call-records';
import {
  CallRecorder,
  ServerSpeakerLog,
  appRecordingSupported,
  recoverSpooledRecordings,
  type RecorderStatus,
} from '@/lib/call-recorder';
import type { CurrentCall } from '@/lib/calls';
import type { DirectoryEntry } from '@/lib/engine';
import { nameOf } from './helpers';
import { useFeatureShown } from '@/lib/features';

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
/** A server recording this tab asked for: if the server recorder fails to start it, this tab
 * records in the browser instead (asking again when consent is needed). */
let serverTry: {
  recordId: string;
  since: number;
  opts: { audio: boolean; video: boolean; transcript: boolean; mode: RecordingMode };
} | null = null;
let recorderSession: string | null = null;
/** Speaker turns for the server recorder's current file (kept by whoever started it). */
let speakerLog: ServerSpeakerLog | null = null;
let actions: {
  start(o: {
    audio: boolean;
    video: boolean;
    transcript: boolean;
    mode: RecordingMode;
  }): Promise<void>;
  stop(): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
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

  // Finish recordings an earlier run of this page left half-sent (crash, reload, no network).
  React.useEffect(() => {
    void recoverSpooledRecordings(api).catch(() => 0);
  }, [api]);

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

  // The server recorder failed on a recording I asked for: record in this browser instead.
  React.useEffect(() => {
    const rec = view.state?.record;
    const t = serverTry;
    if (!t || !rec || rec.recordId !== t.recordId || rec.session || !callId) return;
    serverTry = null;
    const failed = rec.files.some(
      (f) =>
        f.source === 'server' && f.status === 'failed' && Date.parse(f.startedAt) >= t.since - 5000,
    );
    if (!failed || !appRecordingSupported() || !view.state?.canRecord) return;
    set({
      error:
        'The server recorder could not record this call, so this browser is recording it instead. Keep this tab open.',
    });
    void api
      .start(callId, { ...t.opts, source: 'app' })
      .then(() => refresh())
      .catch((e: Error) => set({ error: e.message }));
  }, [view.state, api, callId, refresh]);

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
        s.mode,
      );
      recorder = r;
      // Pieces an earlier run of this page couldn't send go first (crash or reload).
      void recoverSpooledRecordings(api)
        .catch(() => 0)
        .then(() => (recorder === r ? r.start() : undefined))
        .catch((e: Error) => {
          set({ error: `Recording could not start: ${e.message}` });
          if (recorder === r) recorder = null;
          recorderSession = null;
          void api.stop(rec.recordId).catch(() => undefined);
        });
      void room.localParticipant.setAttributes({ rec: 'call' }).catch(() => undefined);
    }
    // Paused for everyone: my recorder pauses too (and resumes with the session).
    if (recorder && s && s.sessionId === recorderSession) {
      if (s.state === 'paused') recorder.pause();
      else if (s.state === 'live') recorder.resume();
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

  // The server records, I started it: note who talks so its transcript names the speakers.
  React.useEffect(() => {
    const rec = view.state?.record;
    const s = rec?.session;
    const file =
      s && s.source === 'server' && s.startedBy === me && s.state === 'live'
        ? rec.files.find((f) => f.source === 'server' && f.status === 'recording')
        : undefined;
    if (speakerLog && speakerLog.fileId !== file?.fileId) {
      void speakerLog.stop();
      speakerLog = null;
    }
    if (file && room && !speakerLog)
      speakerLog = new ServerSpeakerLog(
        room,
        api,
        rec!.recordId,
        file.fileId,
        Date.parse(file.startedAt),
        (identity) =>
          room.getParticipantByIdentity?.(identity)?.name || nameOf(identity, dirRef.current),
      );
  }, [view.state, room, me, api]);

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
        // The server recorder when the workspace has one (it keeps recording if anyone reloads
        // or leaves); otherwise this browser, when it can.
        const source = view.state?.serverRecorder
          ? 'server'
          : appRecordingSupported()
            ? 'app'
            : 'server';
        const since = Date.now();
        const record = await api.start(callId, { ...o, source });
        serverTry = source === 'server' ? { recordId: record.recordId, since, opts: o } : null;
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
    async pause() {
      const id = view.state?.record?.recordId;
      if (!id) return;
      set({ busy: true });
      try {
        await api.pause(id);
        await refresh();
      } catch (e) {
        set({ error: (e as Error).message });
      } finally {
        set({ busy: false });
      }
    },
    async resume() {
      const id = view.state?.record?.recordId;
      if (!id) return;
      set({ busy: true });
      try {
        await api.resume(id);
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

const what = (o: { audio: boolean; video: boolean; transcript: boolean; mode?: RecordingMode }) =>
  [
    o.video ? RECORDING_MODE_INFO[o.mode ?? 'full'].short : null,
    o.audio ? 'audio' : null,
    o.transcript ? 'transcript' : null,
  ]
    .filter(Boolean)
    .join(', ');

/** The "Record" options in the call's Record menu. */
export function RecordOptions({
  video,
  close,
  sharing = false,
}: {
  video: boolean;
  close: () => void;
  /** Someone is sharing a screen in the call now. */
  sharing?: boolean;
}) {
  const { state, busy, error, actions: a } = useCallRecordingView();
  const s = state?.record?.session ?? null;
  const canRecord = useFeatureShown('calls.recording');
  const canTranscribe = useFeatureShown('calls.transcription');
  const [o, setO] = React.useState<{ mode: RecordingMode; audio: boolean; transcript: boolean }>({
    mode: video ? 'full' : 'audio',
    audio: false,
    transcript: true,
  });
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
            ? `Waiting for everyone to allow recording (${what({ ...s.options, mode: s.mode })}).`
            : s.state === 'stopping'
              ? 'Saving the last seconds…'
              : s.state === 'paused'
                ? `Paused by ${s.pausedByName ?? 'someone'}. Nothing is recorded or transcribed until you resume.`
                : `Recording ${what({ ...s.options, mode: s.mode })}.`}
        </p>
        <p
          className="flex items-start gap-2 px-1 text-[11px] text-white/55"
          data-testid="record-where"
        >
          {s.source === 'server' ? (
            <Server className="mt-0.5 size-3.5 shrink-0 text-success" />
          ) : (
            <Laptop className="mt-0.5 size-3.5 shrink-0 text-warning" />
          )}
          {s.source === 'server'
            ? 'On the server: keeps going if anyone reloads or leaves.'
            : `By ${s.startedByName}’s browser: it stops if that tab closes (what was sent is kept).`}
        </p>
        {s.state === 'live' || s.state === 'paused' ? (
          <button
            className={box}
            disabled={busy}
            onClick={() => {
              void (s.state === 'paused' ? a?.resume() : a?.pause());
              close();
            }}
            data-testid={s.state === 'paused' ? 'record-resume' : 'record-pause'}
          >
            {s.state === 'paused' ? (
              <Play className="size-5 fill-white text-white" />
            ) : (
              <Pause className="size-5 fill-white text-white" />
            )}
            <span className="text-label">
              {s.state === 'paused' ? 'Resume recording' : 'Pause recording'}
            </span>
          </button>
        ) : null}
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
  const server = state.serverRecorder;
  const browser = !server && appRecordingSupported();
  const toggle = (k: 'audio' | 'transcript') => setO((x) => ({ ...x, [k]: !x[k] }));
  // Without recording (console), a transcript alone: the sound is deleted once it is made.
  const modes: RecordingMode[] = !canRecord
    ? []
    : video
      ? ['full', 'video', 'screen', 'audio']
      : ['audio'];
  const pictured = canRecord && o.mode !== 'audio';
  const extras: {
    k: 'audio' | 'transcript';
    icon: React.ReactNode;
    title: string;
    hint: string;
  }[] = [
    ...(pictured && browser
      ? [
          {
            k: 'audio' as const,
            icon: <AudioLines className="size-5 text-success" />,
            title: 'Also a separate audio file',
            hint: 'Every voice, playable on its own (the video has the sound too).',
          },
        ]
      : []),
    ...(canTranscribe
      ? [
          {
            k: 'transcript' as const,
            icon: <FileText className="size-5 text-warning" />,
            title: 'Text transcript',
            hint: state.transcriptionConfigured
              ? 'Timestamped, with speaker names, from your own speech-to-text server.'
              : 'No speech-to-text server is set up yet: the audio is kept and transcribed once an admin adds one.',
          },
        ]
      : []),
  ];
  const words = o.transcript && canTranscribe;
  const ready = !server && !browser ? false : canRecord ? pictured || o.audio || words : words;
  return (
    <div className="space-y-2" data-testid="record-options">
      <div role="radiogroup" aria-label="What to record" className="grid gap-1.5">
        {modes.map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={o.mode === m}
            className={cn(box, 'items-start', o.mode === m && 'border-accent bg-accent/15')}
            onClick={() => setO((x) => ({ ...x, mode: m, audio: m === 'audio' ? true : x.audio }))}
            data-testid={`record-mode-${m}`}
          >
            <span
              className={cn(
                'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border',
                o.mode === m ? 'border-accent bg-accent text-accent-fg' : 'border-white/40',
              )}
            >
              {o.mode === m ? <Check className="size-3.5" /> : null}
            </span>
            {m === 'audio' ? (
              <AudioLines className="mt-0.5 size-5 shrink-0 text-success" />
            ) : m === 'screen' ? (
              <MonitorUp className="mt-0.5 size-5 shrink-0 text-accent" />
            ) : m === 'video' ? (
              <Clapperboard className="mt-0.5 size-5 shrink-0 text-accent" />
            ) : (
              <LayoutDashboard className="mt-0.5 size-5 shrink-0 text-accent" />
            )}
            <span className="min-w-0">
              <span className="block text-label">{RECORDING_MODE_INFO[m].label}</span>
              <span className="block text-[11px] text-white/55">
                {server ? RECORDING_MODE_INFO[m].serverCaptures : RECORDING_MODE_INFO[m].captures}
              </span>
            </span>
          </button>
        ))}
      </div>
      {canRecord && o.mode === 'screen' && !sharing ? (
        <p className="px-1 text-[11px] text-warning" data-testid="record-no-share">
          Nobody is sharing a screen yet. Share yours (Share button) to include it; until then only
          the voices{server ? ' and the person talking' : ''} are recorded.
        </p>
      ) : null}
      {extras.map((c) => (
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
      <p
        className="flex items-start gap-2 rounded-lg bg-white/5 px-2 py-1.5 text-[11px] text-white/70"
        data-testid="record-where"
      >
        {server ? (
          <Server className="mt-0.5 size-3.5 shrink-0 text-success" />
        ) : (
          <Laptop className="mt-0.5 size-3.5 shrink-0 text-warning" />
        )}
        {server
          ? 'Recorded on your workspace’s server: it keeps going if anyone reloads, drops off or leaves, and is saved to this call’s history.'
          : browser
            ? 'Recorded by this browser (your workspace has no server recorder): keep this tab open. If it closes or reloads, what was recorded is kept and recording goes on in a new part when you come back.'
            : 'This device can’t record calls and your workspace has no server recorder. Ask an admin to set up the call recorder, or record from a computer.'}
      </p>
      <p className="flex items-start gap-2 px-1 text-[11px] text-white/60">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        {state.consentMode === 'ask'
          ? 'Everyone in the call is asked first. Recording starts when they all allow it.'
          : 'Everyone in the call sees that it is being recorded.'}
      </p>
      {error ? (
        <p className="px-1 text-[11px] text-[#ffb4b4]" role="alert">
          {error}
        </p>
      ) : null}
      <button
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#e5484d] px-3 py-2.5 text-label text-white hover:opacity-90 disabled:opacity-40"
        disabled={busy || !ready}
        onClick={() => {
          void a
            ?.start({
              mode: canRecord ? o.mode : 'audio',
              video: pictured,
              audio: canRecord && (o.mode === 'audio' ? true : o.audio && browser),
              transcript: words,
            })
            .then(() => close());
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
          <b>{s.startedByName}</b> wants to record this call ({what({ ...s.options, mode: s.mode })}
          ). The recording is kept in Recordings &amp; transcripts for the people in this call.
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
          This call is being recorded by {by} ({what({ ...s.options, mode: s.mode })}). Staying in
          the call means you agree.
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
  if (s.state === 'paused')
    return (
      <div
        role="status"
        className={cn(base, 'border-white/15 bg-white/10 text-white/85')}
        data-testid="recording-paused"
      >
        <Pause className="size-4" />
        {s.pausedByName ?? 'Someone'} paused the recording
        {s.options.transcript ? ' and the live transcript' : ''}. Nothing is being recorded now.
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
    if (!s?.liveAt || s.state === 'paused') return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [s?.liveAt, s?.state]);
  if (!s || s.state === 'consent') return null;
  const until = s.pausedAt ? Date.parse(s.pausedAt) : Date.now();
  const secs = s.liveAt
    ? Math.max(0, Math.floor((until - Date.parse(s.liveAt) - (s.pausedMs ?? 0)) / 1000))
    : 0;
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
      {s.state === 'stopping'
        ? 'Saving…'
        : s.state === 'paused'
          ? `PAUSED ${formatTimestamp(secs * 1000)}`
          : `REC ${formatTimestamp(secs * 1000)}`}
      <span className="hidden font-normal text-white/70 md:inline">
        {what({ ...s.options, mode: s.mode })}
        {s.recorderId === me && recorder?.uploadedBytes
          ? ` · ${(recorder.uploadedBytes / 1_048_576).toFixed(1)} MB saved`
          : ''}
      </span>
    </span>
  );
}
