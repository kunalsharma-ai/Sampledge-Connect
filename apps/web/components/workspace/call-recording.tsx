'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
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
  X,
} from 'lucide-react';
import {
  RECORDING_MODE_INFO,
  formatTimestamp,
  recordingOutcomeText,
  type CallRecord,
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
  /** My answer on its way to the server, and why the last one didn't arrive. */
  answering: 'allow' | 'refuse' | null;
  answerError: string | null;
};
let view: View = {
  callId: null,
  state: null,
  recorder: null,
  busy: false,
  error: null,
  answering: null,
  answerError: null,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<View>) => {
  view = { ...view, ...patch };
  for (const l of listeners) l();
};
let recorder: CallRecorder | null = null;
let recorderSession: string | null = null;
let stateAsked = 0;
let stateShown = 0;
/** A record an action just returned: newer than any state asked for before it. */
const setRecord = (record: CallRecord) => {
  stateShown = ++stateAsked;
  if (view.state) set({ state: { ...view.state, record } });
};
/** Speaker turns for the server recorder's current file (kept by whoever started it). */
let speakerLog: ServerSpeakerLog | null = null;
let actions: {
  start(o: {
    audio: boolean;
    video: boolean;
    transcript: boolean;
    mode: RecordingMode;
    reason?: string;
  }): Promise<boolean>;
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

/**
 * Mounted by each account's call screen: keeps the state fresh and runs the recorder when it's
 * mine. The work and personal accounts are loaded side by side (docs/unified-app.md), each with
 * its own call screen, but there is one recording store per page. Only the account the call
 * belongs to may touch it: the idle one used to replace the actions on its every render, so
 * Record, Allow and Don't allow went out as the wrong account (or not at all) and did nothing.
 */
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
      const asked = ++stateAsked;
      const state = await api.state(callId);
      // An older answer never replaces a newer one (events and polls overlap).
      if (view.callId !== callId || asked < stateShown) return;
      stateShown = asked;
      set({ state });
    } catch {
      /* keep what we have; the next event refreshes */
    }
  }, [api, callId]);

  // Finish recordings an earlier run of this page left half-sent (crash, reload, no network).
  React.useEffect(() => {
    void recoverSpooledRecordings(api).catch(() => 0);
  }, [api]);

  React.useEffect(() => {
    if (!callId) return;
    set({
      callId,
      state: null,
      error: null,
      answering: null,
      answerError: null,
      recorder: recorder ? view.recorder : null,
    });
    void refresh();
    return () => {
      if (view.callId !== callId) return;
      actions = null;
      set({ callId: null, state: null, error: null, answering: null, answerError: null });
    };
  }, [callId, refresh]);

  useCallRecordChange((e) => {
    if (callId && (!e.callId || e.callId === callId)) void refresh();
  });

  // Live updates carry every change; a light poll covers a missed one (faster while people
  // are being asked or the recorder is starting).
  const session = useCallRecordingView().state?.record?.session ?? null;
  const quick =
    !!session &&
    (session.state === 'consent' ||
      session.waitingForConsent ||
      (session.state === 'live' && !session.recordingAt));
  React.useEffect(() => {
    if (!session || !callId) return;
    const t = setInterval(() => void refresh(), quick ? 3000 : 10_000);
    return () => clearInterval(t);
  }, [session?.sessionId, quick, callId, refresh]);

  // Start or stop my recorder to match the session.
  React.useEffect(() => {
    if (!callId || view.callId !== callId) return;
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
          // Kept on the request, so everyone in the call sees why (never tried twice).
          if (recorder === r) recorder = null;
          void api
            .stop(rec.recordId, `This browser could not record: ${e.message}`.slice(0, 300))
            .then(setRecord)
            .catch(() => undefined);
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
  }, [view.state, callId, room, me, api, refresh]);

  // The server records, I started it: note who talks so its transcript names the speakers.
  React.useEffect(() => {
    if (!callId || view.callId !== callId) return;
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
  }, [view.state, callId, room, me, api]);

  // Leaving the call ends my recording (the recorder finishes its uploads on its own).
  React.useEffect(() => {
    if (!callId) return;
    return () => {
      if (recorder) {
        const r = recorder;
        recorder = null;
        recorderSession = null;
        void r.stop();
      }
      void speakerLog?.stop();
      speakerLog = null;
    };
  }, [callId]);

  if (!callId) return;
  actions = {
    refresh,
    async start(o) {
      if (!callId || view.busy) return false;
      set({ busy: true, error: null });
      try {
        // The server recorder when the workspace has one (it keeps recording if anyone reloads
        // or leaves); otherwise this browser, when it can. If the server recorder fails, this
        // browser takes over without asking everyone again.
        const here = appRecordingSupported();
        setRecord(
          await api.start(callId, {
            ...o,
            reason: o.reason?.trim() || undefined,
            source: here ? 'auto' : 'server',
            canRecordHere: here,
          }),
        );
        return true;
      } catch (e) {
        set({ error: (e as Error).message });
        return false;
      } finally {
        set({ busy: false });
      }
    },
    async stop() {
      const id = view.state?.record?.recordId;
      if (!id || view.busy) return;
      set({ busy: true, error: null });
      try {
        setRecord(await api.stop(id));
      } catch (e) {
        set({ error: (e as Error).message });
        void refresh();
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
      const rec = view.state?.record;
      const id = rec?.session?.sessionId;
      // One answer at a time: extra clicks while it is on its way do nothing.
      if (!rec || !id || view.answering) return;
      set({ answering: accept ? 'allow' : 'refuse', answerError: null });
      try {
        setRecord(await withTimeout(api.consent(rec.recordId, accept, id)));
      } catch (e) {
        await refresh();
        // Still waiting for me: say why, the buttons work again. Otherwise it ended meanwhile.
        const s = view.state?.record?.session;
        if (s?.sessionId === id && s.consent.some((c) => c.userId === me && c.state === 'pending'))
          set({ answerError: `Your answer didn’t reach the server (${(e as Error).message}).` });
      } finally {
        set({ answering: null });
      }
    },
  };
}

/** An answer that gets no reply in time counts as failed, so the buttons never stay stuck. */
const withTimeout = <T,>(p: Promise<T>, ms = 15_000): Promise<T> =>
  Promise.race([
    p,
    new Promise<T>((_, no) =>
      setTimeout(() => no(new Error('no reply, check your connection')), ms),
    ),
  ]);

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
  me,
  video,
  close,
  sharing = false,
}: {
  me: string;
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
  const [reason, setReason] = React.useState('');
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
                ? s.waitingForConsent
                  ? 'Paused until everyone who joined has answered.'
                  : `Paused by ${s.pausedByName ?? 'someone'}. Nothing is recorded or transcribed until you resume.`
                : !s.recordingAt
                  ? 'Everyone allowed it. Starting the recorder…'
                  : `Recording ${what({ ...s.options, mode: s.mode })}.`}
        </p>
        <ul className="space-y-1 px-1 text-[11px] text-white/70" data-testid="record-answers">
          {s.consent.map((c) => (
            <li key={c.userId ?? c.guestId} className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate">{c.userId === me ? 'You' : c.name}</span>
              <span
                className={cn(
                  'shrink-0 font-semibold',
                  c.state === 'accepted' && 'text-success',
                  c.state === 'declined' && 'text-[#ffb4b4]',
                  c.state === 'pending' && 'text-warning',
                )}
              >
                {ANSWER[c.state]}
              </span>
            </li>
          ))}
        </ul>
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
        {(s.state === 'live' && s.recordingAt) || (s.state === 'paused' && !s.waitingForConsent) ? (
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
        {s.state !== 'consent' &&
        s.state !== 'stopping' &&
        s.consent.some((c) => c.userId === me && c.state === 'accepted') ? (
          <button
            className={box}
            disabled={busy}
            onClick={() => {
              void a?.consent(false);
              close();
            }}
            data-testid="record-withdraw"
          >
            <X className="size-5" />
            <span className="min-w-0">
              <span className="block text-label">I no longer allow this</span>
              <span className="block text-[11px] text-white/55">
                Recording stops for everyone. What was recorded until now is kept.
              </span>
            </span>
          </button>
        ) : null}
      </div>
    );
  if (!state.canRecord) return <p className="px-1 py-1 text-meta text-white/70">{state.reason}</p>;
  const here = appRecordingSupported();
  const server = state.serverRecorder && !(state.serverRecorderFailing && here);
  const browser = !server && here;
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
            ? `Recorded by this browser (${state.serverRecorder ? 'your workspace’s server recorder isn’t answering right now' : 'your workspace has no server recorder'}): keep this tab open. If it closes or reloads, what was recorded is kept and recording goes on in a new part when you come back.`
            : 'This device can’t record calls and your workspace has no server recorder. Ask an admin to set up the call recorder, or record from a computer.'}
      </p>
      <p className="flex items-start gap-2 px-1 text-[11px] text-white/60">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
        {state.consentMode === 'ask'
          ? 'Everyone in the call is asked first. Recording starts when they all allow it.'
          : 'Everyone in the call sees that it is being recorded.'}
      </p>
      {state.consentMode === 'ask' ? (
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={200}
          placeholder="Why? (optional, everyone who is asked sees it)"
          aria-label="Reason for recording (optional)"
          className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-meta text-white placeholder:text-white/45"
          data-testid="record-reason"
        />
      ) : null}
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
              reason,
            })
            .then((ok) => ok && close());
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

const ANSWER = {
  pending: 'Waiting',
  accepted: 'Allowed',
  declined: 'Didn’t allow',
  notified: 'Told',
  left: 'Left the call',
} as const;

const card =
  'pointer-events-auto w-full rounded-2xl border px-4 py-3 text-meta text-white shadow-2xl backdrop-blur-xl';
const yes =
  'inline-flex min-h-10 min-w-24 items-center justify-center gap-2 rounded-lg bg-white px-4 py-2 font-semibold text-[#111827] transition hover:bg-white/90 disabled:opacity-60';
const no =
  'inline-flex min-h-10 min-w-24 items-center justify-center gap-2 rounded-lg border border-white/30 px-4 py-2 transition hover:bg-white/10 disabled:opacity-60';

function useSecondsLeft(until: string | null | undefined) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!until) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until]);
  return until ? Math.max(0, Math.ceil((Date.parse(until) - now) / 1000)) : null;
}

/** Off-screen people still notice a request: a system notification while the tab is hidden. */
function notifyRequest(title: string, body: string, tag: string) {
  if (document.visibilityState === 'visible' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  void (async () => {
    const reg = await navigator.serviceWorker?.getRegistration();
    const o = { body, tag, icon: '/icon.svg', requireInteraction: true };
    if (reg) await reg.showNotification(title, o);
    else new Notification(title, o).onclick = () => window.focus();
  })().catch(() => undefined);
}

/**
 * Everything the recording says to people in the call: the request with Allow / Don't allow,
 * the asker's wait, "being recorded", and how a request ended. It sits above the call and above
 * notification pop-ups (which used to cover the buttons), and also shows while the call is
 * minimized, so a request can always be answered.
 */
export function RecordingConsentBanner({
  me,
  video,
  onLeave,
}: {
  me: string;
  video: boolean;
  onLeave: () => void;
}) {
  const view = useCallRecordingView();
  const { state, actions: a, recorder, answering, answerError } = view;
  const s = state?.record?.session ?? null;
  const [dismissed, setDismissed] = React.useState<string | null>(null);
  const mine = s?.consent.find((c) => c.userId === me);
  const asked = !!s && mine?.state === 'pending' && s.state !== 'stopping';
  const left = useSecondsLeft(
    s && (s.state === 'consent' || s.waitingForConsent) ? s.consentUntil : null,
  );
  const kind = video ? 'video call' : 'voice call';

  // A request that ended while I was in this call: say how, once.
  const last = state?.record?.requests.filter((r) => r.endedAt).at(-1) ?? null;
  const [outcome, setOutcome] = React.useState<{ id: string; tone: string; text: string } | null>(
    null,
  );
  const known = React.useRef<{ callId: string | null; ended: string | null } | null>(null);
  React.useEffect(() => {
    if (!state) return;
    const before = known.current;
    known.current = { callId: view.callId, ended: last?.requestId ?? null };
    if (!before || before.callId !== view.callId || !last || before.ended === last.requestId)
      return;
    const o = recordingOutcomeText(last, me);
    if (o) setOutcome({ id: last.requestId, ...o });
  }, [state, view.callId, last, me]);
  // Everyone said yes and the recorder really runs: both sides get a clear confirmation.
  const started = s?.state === 'live' && s.recordingAt ? s.sessionId : null;
  const startedKnown = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!started || startedKnown.current === started) return;
    startedKnown.current = started;
    if (!s || Date.now() - Date.parse(s.recordingAt!) > 15_000) return;
    const others = s.consent.filter((c) => c.state === 'accepted' && c.userId !== me);
    setOutcome({
      id: `${started}:on`,
      tone: 'good',
      text:
        s.startedBy === me
          ? others.length
            ? `${others.length === 1 ? others[0]!.name : 'Everyone'} allowed it. Recording has started.`
            : 'Recording has started.'
          : mine?.state === 'accepted'
            ? 'You allowed it. Recording has started.'
            : 'Recording has started.',
    });
  }, [started, s, me, mine?.state]);
  React.useEffect(() => {
    if (!outcome) return;
    const t = setTimeout(() => setOutcome(null), outcome.tone === 'good' ? 6000 : 12_000);
    return () => clearTimeout(t);
  }, [outcome]);
  const asking = asked ? s.sessionId : null;
  React.useEffect(() => {
    if (!asking) return;
    setOutcome(null);
    notifyRequest(
      `${s!.startedByName} wants to record this ${kind}`,
      'Open the call to allow it or not.',
      `rec-${asking}`,
    );
  }, [asking]); // eslint-disable-line react-hooks/exhaustive-deps

  let body: React.ReactNode = null;
  const pending = s?.consent.filter((c) => c.state === 'pending') ?? [];
  const red = 'border-[#ff6b6b]/60 bg-[#2a1215]/95';
  const plain = 'border-white/15 bg-[#0f172a]/95';
  if (s && asked)
    body = (
      <div
        role="alertdialog"
        aria-label="Recording request"
        aria-busy={!!answering}
        className={cn(card, red)}
        data-testid="consent-banner"
      >
        <div className="flex items-start gap-3">
          <span className="mt-1.5 size-2.5 shrink-0 animate-pulse rounded-full bg-[#ff6b6b]" />
          <div className="min-w-0 flex-1 space-y-1">
            <p>
              <b>{s.startedByName}</b> {s.state === 'consent' ? 'wants to record' : 'is recording'}{' '}
              this {kind} ({what({ ...s.options, mode: s.mode })}).
            </p>
            {s.reason ? (
              <p className="break-words text-white/85" data-testid="consent-reason">
                “{s.reason}”
              </p>
            ) : null}
            <p className="text-white/65">
              {s.state === 'consent'
                ? 'Nothing is recorded until everyone allows it.'
                : 'Recording is paused until you answer. If you don’t allow it, it stops.'}{' '}
              Kept in Recordings &amp; transcripts for the people in this call.
            </p>
          </div>
        </div>
        {answerError ? (
          <p className="mt-2 text-[#ffb4b4]" role="alert" data-testid="consent-error">
            {answerError} Try again.
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
          {left !== null ? (
            <span className="mr-auto text-[11px] text-white/60">{left} s left to answer</span>
          ) : null}
          <button
            type="button"
            className={no}
            disabled={!!answering}
            onClick={() => void a?.consent(false)}
            data-testid="consent-decline"
          >
            {answering === 'refuse' ? <Loader2 className="size-4 animate-spin" /> : null}
            Don’t allow
          </button>
          <button
            type="button"
            className={yes}
            disabled={!!answering}
            onClick={() => void a?.consent(true)}
            data-testid="consent-allow"
          >
            {answering === 'allow' ? <Loader2 className="size-4 animate-spin" /> : null}
            Allow
          </button>
        </div>
      </div>
    );
  else if (s && (s.state === 'consent' || (s.waitingForConsent && pending.length)))
    body = (
      <div
        role="status"
        className={cn(card, plain, 'flex flex-wrap items-center gap-3')}
        data-testid="consent-waiting"
      >
        <Loader2 className="size-4 animate-spin" />
        <span className="min-w-0 flex-1">
          {s.waitingForConsent
            ? 'Recording is paused. '
            : s.startedBy === me
              ? 'Recording request sent. '
              : `${s.startedByName} asked to record. `}
          Waiting for {pending.map((p) => p.name).join(', ') || 'an answer'}
          {left !== null ? ` (${left} s)` : ''}.
        </span>
        {s.startedBy === me ? (
          <button
            type="button"
            className="rounded-lg border border-white/25 px-3 py-1.5 hover:bg-white/10 disabled:opacity-60"
            disabled={view.busy}
            onClick={() => void a?.stop()}
            data-testid="consent-cancel"
          >
            {s.waitingForConsent ? 'Stop recording' : 'Cancel request'}
          </button>
        ) : null}
      </div>
    );
  else if (s?.state === 'live' && !s.recordingAt)
    body = (
      <div
        role="status"
        className={cn(card, plain, 'flex items-center gap-3')}
        data-testid="recording-starting"
      >
        <Loader2 className="size-4 animate-spin" />
        {s.tookOver
          ? `The server recorder didn’t answer, so ${s.startedBy === me ? 'this browser' : `${s.startedByName}’s browser`} is recording instead…`
          : 'Recording was approved. Starting the recorder…'}
      </div>
    );
  else if (s && mine?.state === 'notified' && !mine.at && dismissed !== s.sessionId)
    body = (
      <div role="alert" className={cn(card, red)} data-testid="recording-notice">
        <p>
          This call is being recorded by {s.startedBy === me ? 'you' : s.startedByName} (
          {what({ ...s.options, mode: s.mode })}). Staying in the call means you agree.
        </p>
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" className={no} onClick={onLeave}>
            Leave call
          </button>
          <button
            type="button"
            className={yes}
            onClick={() => {
              setDismissed(s.sessionId);
              void a?.consent(true);
            }}
          >
            OK
          </button>
        </div>
      </div>
    );
  else if (outcome)
    body = (
      <div
        role="status"
        className={cn(
          card,
          'flex items-center gap-3',
          outcome.tone === 'bad'
            ? red
            : outcome.tone === 'good'
              ? 'border-success/50 bg-[#0c2a22]/95'
              : plain,
        )}
        data-testid="recording-outcome"
      >
        {outcome.tone === 'good' ? (
          <Check className="size-4 shrink-0 text-success" />
        ) : (
          <CircleAlert className="size-4 shrink-0" />
        )}
        <span className="min-w-0 flex-1">{outcome.text}</span>
        <button
          type="button"
          aria-label="Dismiss"
          className="rounded-md p-1.5 text-white/70 hover:bg-white/10"
          onClick={() => setOutcome(null)}
        >
          <X className="size-4" />
        </button>
      </div>
    );
  else if (s?.state === 'paused')
    body = (
      <div
        role="status"
        className={cn(card, plain, 'flex items-center gap-3')}
        data-testid="recording-paused"
      >
        <Pause className="size-4 shrink-0" />
        {s.pausedByName ?? 'Someone'} paused the recording
        {s.options.transcript ? ' and the live transcript' : ''}. Nothing is being recorded now.
      </div>
    );
  else if (s && s.recorderId === me && recorder && (recorder.retrying || recorder.error))
    body = (
      <div
        role="status"
        className={cn(
          card,
          'flex items-center gap-3 border-warning/40 bg-[#2b210c]/95 text-[#FCD58A]',
        )}
      >
        <CircleAlert className="size-4 shrink-0" />
        {recorder.error ??
          `Connection trouble: ${recorder.waitingPieces} piece${recorder.waitingPieces === 1 ? '' : 's'} of the recording waiting to upload. Keep this window open; nothing is lost.`}
      </div>
    );
  if (!body || typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-0 top-[76px] z-[85] mx-auto flex w-[min(560px,calc(100vw-1.5rem))] justify-center"
      data-call-surface
      data-account-overlay=""
    >
      {body}
    </div>,
    document.body,
  );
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
  // From when the recorder really began, not from the last answer.
  const from = s.recordingAt ?? s.liveAt;
  const secs = from
    ? Math.max(0, Math.floor((until - Date.parse(from) - (s.pausedMs ?? 0)) / 1000))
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
        : !s.recordingAt && s.state === 'live'
          ? 'Starting…'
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
