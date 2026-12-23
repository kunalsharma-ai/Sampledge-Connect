import { Ionicons } from '@expo/vector-icons';
import {
  CALL_NOTE_KIND_LABEL,
  CALL_NOTE_KINDS,
  noteTimestamp,
  recordingOutcomeText,
  type CallNote,
  type CallNoteHistory,
  type CallNoteKind,
  type CallNoteList,
  type LiveTranscript,
  type CallRecord,
  type CallRecordState,
} from '@sampledge/contracts';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Text } from '../components/Text';
import { useWorkspace } from '../state/AppProvider';
import { radius, space } from '../theme/themes';
import { useFeatureShown } from '../lib/features';

/**
 * Call recording on the phone (docs/call-records.md). The phone app can't record the call
 * itself, so it asks the workspace's server recorder (source 'server'); without one it says who
 * can record instead. Consent, the REC banner and notes work the same as on the web.
 */

const WHITE = '#FFFFFF';
const MUTED = 'rgba(255,255,255,0.7)';
const RED = '#F87171';

/** The call's recording state, kept fresh by `callrecord:changed`, reconnects and a slow poll. */
export function useCallRecord(callId: string | null) {
  const { engine } = useWorkspace();
  const [state, setState] = useState<CallRecordState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (!callId) return;
    try {
      setState(await engine.callRecords<CallRecordState>('GET', `/v1/calls/${callId}/record`));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [engine, callId]);
  useEffect(() => {
    void refresh();
    const off = engine.events.on('callRecord', (e) => {
      if (!e || e.callId === callId) void refresh();
    });
    return off;
  }, [engine, callId, refresh]);
  // While a request or recording is going on, re-read (consent can lapse): often while people
  // are answering or the recorder is starting, every 10 s otherwise.
  const session = state?.record?.session;
  const every = !session
    ? 0
    : session.state === 'consent' ||
        session.waitingForConsent ||
        (session.state === 'live' && !session.recordingAt)
      ? 3_000
      : 10_000;
  useEffect(() => {
    if (!every) return;
    const t = setInterval(() => void refresh(), every);
    return () => clearInterval(t);
  }, [every, refresh]);

  const act = async <T,>(method: 'POST', path: string, body?: unknown): Promise<T | null> => {
    try {
      const r = await engine.callRecords<T>(method, path, body);
      await refresh();
      return r;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  };
  return {
    state,
    error,
    clearError: () => setError(null),
    refresh,
    start: (o: { audio: boolean; video: boolean; transcript: boolean }) =>
      act<CallRecord>('POST', `/v1/calls/${callId}/record`, { ...o, source: 'server' }),
    answer: (recordId: string, accept: boolean, requestId?: string) =>
      act<CallRecord>('POST', `/v1/call-records/${recordId}/consent`, { accept, requestId }),
    stop: (recordId: string) => act<CallRecord>('POST', `/v1/call-records/${recordId}/stop`),
    pause: (recordId: string) => act<CallRecord>('POST', `/v1/call-records/${recordId}/pause`),
    resume: (recordId: string) => act<CallRecord>('POST', `/v1/call-records/${recordId}/resume`),
  };
}
export type CallRecordControls = ReturnType<typeof useCallRecord>;

/** "Recording" / "Asking to record" banner with Allow / Don't allow for this person. */
export function RecordingConsentBar({
  ctl,
  selfId,
  onLeave,
}: {
  ctl: CallRecordControls;
  selfId: string;
  onLeave: () => void;
}) {
  const record = ctl.state?.record ?? null;
  const s = record?.session ?? null;
  const [okSeen, setOkSeen] = useState<string | null>(null);
  const [answering, setAnswering] = useState<'allow' | 'decline' | null>(null);
  const [failed, setFailed] = useState(false);
  const [closed, setClosed] = useState<string | null>(null);
  // How the last request ended, for the people who were in the call when it did.
  const last = record?.requests?.filter((x) => x.endedAt).at(-1) ?? null;
  const loaded = !!ctl.state;
  const before = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!loaded || before.current !== undefined) return;
    before.current = last?.requestId ?? null;
  }, [loaded, last]);
  if (!record) return null;
  if (!s) {
    const outcome =
      last &&
      before.current !== undefined &&
      last.requestId !== before.current &&
      closed !== last.requestId
        ? recordingOutcomeText(last, selfId)
        : null;
    if (!outcome) return null;
    return (
      <View
        style={[
          styles.bar,
          outcome.tone === 'bad' ? { borderColor: 'rgba(248,113,113,0.6)' } : null,
        ]}
        accessibilityLiveRegion="polite"
        testID="rec-outcome"
      >
        <View style={styles.row}>
          <Text variant="meta" style={{ color: WHITE, flex: 1 }}>
            {outcome.text}
          </Text>
          <Pressable
            onPress={() => setClosed(last!.requestId)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
            hitSlop={10}
          >
            <Ionicons name="close" size={18} color={MUTED} />
          </Pressable>
        </View>
      </View>
    );
  }
  const recordId = record.recordId;
  const mine = s.consent.find((c) => c.userId === selfId);
  const what = [
    s.options.video ? 'video' : s.options.audio ? 'audio' : null,
    s.options.transcript ? 'a transcript' : null,
  ]
    .filter(Boolean)
    .join(' and ');
  const by = s.startedBy === selfId ? 'You' : s.startedByName;
  const answer = async (accept: boolean) => {
    if (answering) return;
    setAnswering(accept ? 'allow' : 'decline');
    setFailed(false);
    const ok = await ctl.answer(recordId, accept, s.sessionId);
    setFailed(!ok);
    setAnswering(null);
  };

  // Asked before it starts, or after joining a call that is being recorded (it waits, paused).
  if (mine?.state === 'pending' && s.state !== 'stopping')
    return (
      <View style={[styles.bar, { borderColor: 'rgba(248,113,113,0.6)' }]} testID="rec-consent">
        <View style={styles.row}>
          <Ionicons name="radio-button-on" size={18} color={RED} />
          <Text variant="label" style={{ color: WHITE, flex: 1 }}>
            {s.state === 'consent'
              ? `${by} wants to record this call (${what}). Allow?`
              : `This call is being recorded (${what}) by ${by}. Allow recording with you in it?`}
          </Text>
        </View>
        {s.reason ? (
          <Text variant="meta" style={{ color: WHITE }}>
            “{s.reason}”
          </Text>
        ) : null}
        <Text variant="meta" style={{ color: MUTED }}>
          Nothing is recorded until everyone in the call allows it. Only people in the call can open
          the recording.
        </Text>
        {failed ? (
          <Text variant="meta" style={{ color: '#FCA5A5' }} accessibilityLiveRegion="assertive">
            Your answer didn’t reach the server{ctl.error ? ` (${ctl.error})` : ''}. Try again.
          </Text>
        ) : null}
        <View style={styles.row}>
          <Btn
            label={answering === 'decline' ? 'Sending…' : 'Don’t allow'}
            disabled={!!answering}
            onPress={() => void answer(false)}
          />
          <Btn
            label={answering === 'allow' ? 'Sending…' : 'Allow'}
            primary
            disabled={!!answering}
            onPress={() => void answer(true)}
          />
        </View>
      </View>
    );
  if (s.state === 'consent' || s.waitingForConsent) {
    const waiting = s.consent.filter((c) => c.state === 'pending').map((c) => c.name);
    return (
      <View style={styles.bar} accessibilityLiveRegion="polite" testID="rec-waiting">
        <Text variant="meta" style={{ color: MUTED }}>
          {s.state === 'consent'
            ? 'Asking everyone to allow recording…'
            : 'Recording is paused while someone who joined is asked.'}
          {waiting.length ? ` Waiting for ${waiting.join(', ')}.` : ''}
        </Text>
      </View>
    );
  }
  if (s.state === 'live' && !s.recordingAt)
    return (
      <View style={styles.bar} accessibilityLiveRegion="polite" testID="rec-starting">
        <Text variant="meta" style={{ color: MUTED }}>
          Recording was approved. Starting the recorder…
        </Text>
      </View>
    );
  if (mine?.state === 'notified' && okSeen !== s.sessionId && s.startedBy !== selfId)
    return (
      <View style={[styles.bar, { borderColor: 'rgba(248,113,113,0.6)' }]} testID="rec-notified">
        <View style={styles.row}>
          <Ionicons name="radio-button-on" size={18} color={RED} />
          <Text variant="label" style={{ color: WHITE, flex: 1 }}>
            This call is being recorded ({what}) by {by}.
          </Text>
        </View>
        <Text variant="meta" style={{ color: MUTED }}>
          Staying in the call means you agree. You can leave at any time.
        </Text>
        <View style={styles.row}>
          <Btn label="Leave call" onPress={onLeave} />
          <Btn label="OK" primary onPress={() => setOkSeen(s.sessionId)} />
        </View>
      </View>
    );
  // Everyone is told when a recording is paused (and the chip shows PAUSED).
  if (s.state === 'paused')
    return (
      <View style={styles.bar} accessibilityLiveRegion="polite" testID="rec-paused">
        <Text variant="meta" style={{ color: '#FCD34D' }}>
          {s.pausedByName || 'Someone'} paused the recording. Nothing is recorded or transcribed
          until it resumes.
        </Text>
      </View>
    );
  return null;
}

/** The REC chip under the call title (everyone sees it). */
export function recordingChipLabel(rec: CallRecord | null | undefined, now: number): string | null {
  const s = rec?.session;
  if (!s) return null;
  if (s.state === 'consent') return 'Asking to record…';
  if (s.state === 'stopping') return 'Saving recording…';
  if (s.state === 'live' && !s.recordingAt) return 'Starting recording…';
  // Paused time doesn't count.
  const pausedNow = s.state === 'paused' && s.pausedAt ? now - new Date(s.pausedAt).getTime() : 0;
  const since = s.liveAt
    ? Math.max(0, Math.round((now - new Date(s.liveAt).getTime() - s.pausedMs - pausedNow) / 1000))
    : 0;
  const mm = Math.floor(since / 60);
  const ss = String(since % 60).padStart(2, '0');
  return `${s.state === 'paused' ? 'PAUSED' : 'REC'} ${mm}:${ss}${s.options.transcript ? ' · transcript' : ''}`;
}

/** Record options: what to record, then start (server recorder) or stop. */
export function RecordPanel({
  ctl,
  voice,
  selfId,
  onClose,
}: {
  ctl: CallRecordControls;
  voice: boolean;
  selfId: string;
  onClose: () => void;
}) {
  const st = ctl.state;
  const canRecord = useFeatureShown('calls.recording');
  const canTranscribe = useFeatureShown('calls.transcription');
  const [videoOn, setVideo] = useState(!voice);
  const [audioOn, setAudio] = useState(true);
  const [transcriptOn, setTranscript] = useState(true);
  const video = videoOn && canRecord;
  const audio = audioOn && canRecord;
  const transcript = transcriptOn && canTranscribe;
  const [busy, setBusy] = useState(false);
  const session = st?.record?.session ?? null;
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    await f();
    setBusy(false);
  };

  return (
    <View style={styles.panel} accessibilityLabel="Record this call" testID="record-panel">
      <View style={styles.row}>
        <Text variant="heading" style={{ color: WHITE, flex: 1 }}>
          Record this call
        </Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={22} color={MUTED} />
        </Pressable>
      </View>
      {!st ? (
        <Text variant="meta" style={{ color: MUTED }}>
          {ctl.error ?? 'Loading…'}
        </Text>
      ) : session ? (
        <>
          <Text variant="meta" style={{ color: MUTED }}>
            {session.state === 'consent'
              ? 'Waiting for everyone to allow the recording.'
              : session.state === 'stopping'
                ? 'Saving the recording…'
                : session.waitingForConsent
                  ? 'Paused while someone who joined is asked to allow it.'
                  : session.state === 'paused'
                    ? `Paused by ${session.pausedByName || 'someone'}. Nothing is recorded or transcribed until it resumes.`
                    : `Recording now, started by ${session.startedBy === selfId ? 'you' : session.startedByName}.`}{' '}
            Find it later in Calls → Recordings & transcripts.
          </Text>
          {(session.state === 'live' && session.recordingAt) ||
          (session.state === 'paused' && !session.waitingForConsent) ? (
            <Btn
              label={session.state === 'paused' ? 'Resume recording' : 'Pause recording'}
              primary={session.state === 'paused'}
              disabled={busy}
              onPress={() =>
                void run(() =>
                  session.state === 'paused'
                    ? ctl.resume(st.record!.recordId)
                    : ctl.pause(st.record!.recordId),
                )
              }
            />
          ) : null}
          {session.state !== 'stopping' &&
          session.startedBy !== selfId &&
          session.consent.some((c) => c.userId === selfId && c.state === 'accepted') ? (
            <Btn
              label="I no longer allow this"
              disabled={busy}
              onPress={() =>
                void run(() => ctl.answer(st.record!.recordId, false, session.sessionId))
              }
            />
          ) : null}
          {session.state !== 'stopping' ? (
            <Btn
              label={session.state === 'consent' ? 'Cancel request' : 'Stop recording'}
              danger
              disabled={busy}
              onPress={() => void run(() => ctl.stop(st.record!.recordId))}
            />
          ) : null}
        </>
      ) : !st.canRecord ? (
        <Text variant="meta" style={{ color: MUTED }}>
          {st.reason ?? 'Recording isn’t available in this call.'}
        </Text>
      ) : !st.serverRecorder ? (
        <Text variant="meta" style={{ color: MUTED }} testID="record-needs-server">
          The phone app records calls through your workspace’s server recorder, which isn’t set up
          yet. Someone in this call on a computer (web app) can record it, and you can still write
          notes here.
        </Text>
      ) : (
        <>
          {voice || !canRecord ? null : (
            <Toggle label="Video recording (with sound)" on={video} onChange={setVideo} />
          )}
          {canRecord ? <Toggle label="Audio recording" on={audio} onChange={setAudio} /> : null}
          {canTranscribe ? (
            <Toggle
              label={
                st.transcriptionConfigured
                  ? 'Transcript'
                  : 'Transcript (made once speech-to-text is set up)'
              }
              on={transcript}
              onChange={setTranscript}
            />
          ) : null}
          <Text variant="meta" style={{ color: MUTED }}>
            {st.consentMode === 'ask'
              ? 'Everyone in the call is asked first. Recording starts once all allow it.'
              : 'Everyone in the call sees that it’s being recorded.'}{' '}
            {!voice && video && audio
              ? ' From a phone the server records one file: video with its sound. For a separate audio file, record from a computer.'
              : !audio && !video && transcript
                ? ' Only the transcript is kept: the audio used to make it is deleted afterwards.'
                : ''}
          </Text>
          <Btn
            label={st.consentMode === 'ask' ? 'Ask to record' : 'Start recording'}
            primary
            disabled={busy || (!audio && !video && !transcript)}
            onPress={() =>
              void run(async () => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                const r = await ctl.start({ audio, video: !voice && video, transcript });
                if (r) onClose();
              })
            }
          />
        </>
      )}
      {ctl.error ? (
        <Pressable onPress={ctl.clearError}>
          <Text variant="meta" style={{ color: '#FCA5A5' }}>
            {ctl.error}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

type NotesTab = 'shared' | 'private' | 'transcript';
type SaveState = 'idle' | 'saving' | 'saved' | 'retry' | 'conflict';

/**
 * The call notepad (docs/call-records.md → Call notepad), the phone's version of the web's
 * floating notepad: Shared notes (everyone in the call sees and, by the workspace rule, edits
 * them, with each change kept in the note's history), Private notes (only you, never shown to
 * anyone else) and the live transcript. Typing saves by itself after a short pause; a note
 * that could not be saved (offline) is retried until it is. Closing the sheet never touches
 * the call.
 */
export function CallNotesPanel({
  callId,
  callStartedAt,
  liveAt,
  ctl,
  selfId,
  captions,
  onClose,
}: {
  callId: string;
  /** When the call started: notes keep their time into the call ("[mm:ss]"). */
  callStartedAt: string | null;
  /** When the recording went live, to pin notes to a moment of it. */
  liveAt: string | null;
  /** Recording controls (pause/resume/stop the live transcript). Absent on Jitsi calls. */
  ctl?: CallRecordControls;
  selfId: string;
  /** This call's caption lines so far (shown when no live transcript is being kept). */
  captions?: { id: string; name: string; text: string }[];
  onClose: () => void;
}) {
  const { engine } = useWorkspace();
  const [tab, setTab] = useState<NotesTab>('shared');
  const [notes, setNotes] = useState<CallNote[]>([]);
  const [text, setText] = useState('');
  const [kind, setKind] = useState<CallNoteKind>('note');
  const [followUpDays, setFollowUpDays] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>('idle');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [historyOf, setHistoryOf] = useState<{ noteId: string; h: CallNoteHistory } | null>(null);
  // The note being written: a new one (clientId, no noteId yet) or one being edited.
  const draft = useRef<{ clientId: string; noteId: string | null; revision: number }>({
    clientId: newClientId(),
    noteId: null,
    revision: 0,
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);

  const load = useCallback(async () => {
    try {
      const l = await engine.callRecords<CallNoteList>(
        'GET',
        `/v1/call-notes?callId=${encodeURIComponent(callId)}`,
      );
      setNotes(l.items);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [engine, callId]);
  useEffect(() => {
    void load();
    return engine.events.on('callRecord', (e) => {
      if (!e || e.callId === callId) void load();
    });
  }, [engine, callId, load]);

  const shared = tab === 'shared';
  const sinceCall = () =>
    callStartedAt ? Math.max(0, Date.now() - new Date(callStartedAt).getTime()) : null;

  const flush = useCallback(async () => {
    const body = text.trim();
    if (!body || saving.current) return;
    saving.current = true;
    setSave('saving');
    const d = draft.current;
    const followUpAt =
      followUpDays === null ? null : new Date(Date.now() + followUpDays * 86_400_000).toISOString();
    try {
      const n = d.noteId
        ? await engine.callRecords<CallNote>('PATCH', `/v1/call-notes/${d.noteId}`, {
            text: body,
            kind,
            followUpAt,
            revision: d.revision,
          })
        : await engine.callRecords<CallNote>('POST', '/v1/call-notes', {
            callId,
            kind,
            text: body,
            shared,
            followUpAt,
            atMs: liveAt ? Math.max(0, Date.now() - new Date(liveAt).getTime()) : null,
            callAtMs: sinceCall(),
            clientId: d.clientId,
          });
      draft.current = { ...d, noteId: n.noteId, revision: n.revision };
      setNotes((cur) => [...cur.filter((x) => x.noteId !== n.noteId), n]);
      setSave('saved');
      setError(null);
    } catch (e) {
      const theirs = (e as { details?: { note?: CallNote } }).details?.note;
      if (theirs) {
        // Someone else changed it meanwhile: show theirs, keep my text to re-apply.
        draft.current = { ...d, revision: theirs.revision };
        setNotes((cur) => [...cur.filter((x) => x.noteId !== theirs.noteId), theirs]);
        setSave('conflict');
      } else {
        setSave('retry');
        setError((e as Error).message);
      }
    } finally {
      saving.current = false;
    }
  }, [engine, callId, text, kind, followUpDays, shared, liveAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Autosave after a short pause in typing; retry every 5 s while it can't be saved.
  useEffect(() => {
    if (!text.trim() || save === 'conflict') return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), save === 'retry' ? 5000 : 1200);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [text, kind, followUpDays, flush, save]);

  const newNote = () => {
    draft.current = { clientId: newClientId(), noteId: null, revision: 0 };
    setText('');
    setKind('note');
    setFollowUpDays(null);
    setSave('idle');
  };
  const edit = (n: CallNote) => {
    draft.current = { clientId: newClientId(), noteId: n.noteId, revision: n.revision };
    setText(n.text);
    setKind(n.kind);
    setFollowUpDays(null);
    setSave('idle');
    setTab(n.shared ? 'shared' : 'private');
  };
  const stamp = () => {
    const ms = sinceCall();
    if (ms !== null)
      setText((t) => `${t}${t && !t.endsWith('\n') ? '\n' : ''}${noteTimestamp(ms)}`);
  };

  const visible = notes
    .filter((n) => (tab === 'shared' ? n.shared : !n.shared && n.authorId === selfId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const saveLabel =
    save === 'saving'
      ? 'Saving…'
      : save === 'saved'
        ? 'Saved'
        : save === 'retry'
          ? 'Not saved yet · retrying'
          : save === 'conflict'
            ? 'Changed by someone else'
            : '';

  return (
    <View
      style={[styles.panel, { maxHeight: 520 }]}
      accessibilityLabel="Call notepad"
      testID="call-notes"
    >
      <View style={styles.row}>
        <Text variant="heading" style={{ color: WHITE, flex: 1 }}>
          Notepad
        </Text>
        {saveLabel ? (
          <Text
            variant="meta"
            style={{ color: save === 'retry' || save === 'conflict' ? '#FCD34D' : MUTED }}
            testID="notepad-save-state"
          >
            {saveLabel}
          </Text>
        ) : null}
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close notepad">
          <Ionicons name="close" size={22} color={MUTED} />
        </Pressable>
      </View>
      <View style={styles.row} accessibilityRole="tablist">
        {(
          [
            ['shared', 'Shared'],
            ['private', 'Private'],
            ...(ctl || captions ? ([['transcript', 'Transcript']] as const) : []),
          ] as const
        ).map(([t, label]) => (
          <Chip
            key={t}
            label={label}
            on={tab === t}
            onPress={() => {
              if (t !== 'transcript' && t !== tab && !draft.current.noteId) newNote();
              setTab(t);
            }}
          />
        ))}
      </View>

      {tab === 'transcript' ? (
        <LiveTranscriptView callId={callId} ctl={ctl} captions={captions ?? []} />
      ) : (
        <>
          <Text variant="meta" style={{ color: MUTED }}>
            {shared
              ? 'Everyone in the call sees shared notes, during and after the call.'
              : 'Only you see private notes. They are never shown to anyone else.'}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 6 }}
          >
            {CALL_NOTE_KINDS.map((k) => (
              <Chip
                key={k}
                label={CALL_NOTE_KIND_LABEL[k]}
                on={kind === k}
                onPress={() => setKind(k)}
              />
            ))}
          </ScrollView>
          <TextInput
            value={text}
            onChangeText={(t) => {
              setText(t);
              if (save === 'saved') setSave('idle');
            }}
            placeholder={shared ? 'Write a shared note…' : 'Write a private note…'}
            placeholderTextColor="rgba(255,255,255,0.45)"
            multiline
            style={styles.input}
            accessibilityLabel={shared ? 'Shared note' : 'Private note'}
            testID="notepad-input"
          />
          {save === 'conflict' ? (
            <View style={styles.row}>
              <Text variant="meta" style={{ color: '#FCD34D', flex: 1 }}>
                Someone changed this note while you typed.
              </Text>
              <Btn label="Keep mine" onPress={() => setSave('idle')} />
              <Btn
                label="Use theirs"
                onPress={() => {
                  const n = notes.find((x) => x.noteId === draft.current.noteId);
                  if (n) edit(n);
                }}
              />
            </View>
          ) : null}
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            <Btn label="Insert time" onPress={stamp} />
            {(
              [
                [null, 'No follow-up'],
                [1, 'Tomorrow'],
                [7, 'In a week'],
              ] as const
            ).map(([d, label]) => (
              <Chip
                key={label}
                label={label}
                on={followUpDays === d}
                onPress={() => setFollowUpDays(d)}
              />
            ))}
            <Btn label="New note" primary disabled={!text.trim()} onPress={newNote} />
          </View>
          {error && save === 'retry' ? (
            <Text variant="meta" style={{ color: '#FCA5A5' }}>
              {error}
            </Text>
          ) : null}
          <ScrollView style={{ maxHeight: 180 }} contentContainerStyle={{ gap: 6 }}>
            {visible.length === 0 ? (
              <Text variant="meta" style={{ color: MUTED }}>
                {shared ? 'No shared notes yet.' : 'No private notes yet.'}
              </Text>
            ) : null}
            {visible.map((n) => (
              <Pressable
                key={n.noteId}
                onPress={() => (n.canEdit ? edit(n) : undefined)}
                accessibilityRole={n.canEdit ? 'button' : undefined}
                accessibilityHint={n.canEdit ? 'Edit this note' : undefined}
                style={[
                  styles.note,
                  draft.current.noteId === n.noteId && { borderWidth: 1, borderColor: '#A7F3D0' },
                ]}
              >
                <Text variant="meta" style={{ color: '#A7F3D0', fontWeight: '600' }}>
                  {CALL_NOTE_KIND_LABEL[n.kind]}
                  {n.callAtMs !== null ? ` · ${noteTimestamp(n.callAtMs).trim()}` : ''}
                  {n.authorId !== selfId ? ` · ${n.authorName}` : ''}
                  {n.followUpAt
                    ? ` · follow up ${new Date(n.followUpAt).toLocaleDateString()}`
                    : ''}
                </Text>
                <Text variant="body" style={{ color: WHITE }}>
                  {n.text}
                </Text>
                <View style={styles.row}>
                  {n.editedBy && n.editedAt && (n.editedBy !== n.authorId || n.versions > 0) ? (
                    <Pressable
                      onPress={async () => {
                        if (historyOf?.noteId === n.noteId) return setHistoryOf(null);
                        try {
                          const h = await engine.callRecords<CallNoteHistory>(
                            'GET',
                            `/v1/call-notes/${n.noteId}/history`,
                          );
                          setHistoryOf({ noteId: n.noteId, h });
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                      accessibilityRole="button"
                      style={{ flex: 1 }}
                    >
                      <Text variant="meta" style={{ color: MUTED }}>
                        Edited by {n.editedBy === selfId ? 'you' : n.editedByName} ·{' '}
                        {new Date(n.editedAt).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                        {n.versions ? ` · ${n.versions} earlier` : ''}
                      </Text>
                    </Pressable>
                  ) : (
                    <View style={{ flex: 1 }} />
                  )}
                  {n.canDelete ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Delete note"
                      onPress={async () => {
                        if (confirmDelete !== n.noteId) return setConfirmDelete(n.noteId);
                        setConfirmDelete(null);
                        try {
                          await engine.callRecords('DELETE', `/v1/call-notes/${n.noteId}`);
                          if (draft.current.noteId === n.noteId) newNote();
                          await load();
                        } catch (e) {
                          setError((e as Error).message);
                        }
                      }}
                    >
                      <Text variant="meta" style={{ color: '#FCA5A5' }}>
                        {confirmDelete === n.noteId ? 'Tap again to delete' : 'Delete'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                {historyOf?.noteId === n.noteId
                  ? historyOf.h.versions.map((v) => (
                      <Text key={v.revision} variant="meta" style={{ color: MUTED }}>
                        {v.byId === selfId ? 'You' : v.byName},{' '}
                        {new Date(v.at).toLocaleTimeString([], {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                        : {v.text}
                      </Text>
                    ))
                  : null}
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}

/** The live transcript: lines kept by the server while a recording with a transcript runs. */
function LiveTranscriptView({
  callId,
  ctl,
  captions,
}: {
  callId: string;
  ctl?: CallRecordControls;
  captions: { id: string; name: string; text: string }[];
}) {
  const { engine } = useWorkspace();
  const [live, setLive] = useState<LiveTranscript | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    let gone = false;
    const read = () =>
      void engine
        .callRecords<LiveTranscript>(
          'GET',
          `/v1/calls/${encodeURIComponent(callId)}/live-transcript`,
        )
        .then((l) => !gone && setLive(l))
        .catch(() => undefined);
    read();
    const t = setInterval(read, 4000);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, [engine, callId]);
  const session = ctl?.state?.record?.session ?? null;
  const recordId = ctl?.state?.record?.recordId ?? null;
  const lines =
    live && live.lines.length
      ? live.lines.map((l) => ({
          id: l.id,
          name: l.speakerName,
          text: l.text,
          at: noteTimestamp(l.atMs).trim(),
        }))
      : captions.map((l) => ({ ...l, at: '' }));
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? lines.filter((l) => `${l.name} ${l.text}`.toLowerCase().includes(needle))
    : lines;
  return (
    <>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Text variant="meta" style={{ color: MUTED, flex: 1 }} testID="live-transcript-state">
          {live?.state === 'on'
            ? 'Live transcript is on. Everyone in the call can see it.'
            : live?.state === 'paused'
              ? 'Live transcript is paused.'
              : 'No live transcript is being kept. Start a recording with Transcript on to keep one.'}
        </Text>
        {ctl && recordId && session?.options.transcript ? (
          session.state === 'paused' ? (
            <Btn label="Resume" primary onPress={() => void ctl.resume(recordId)} />
          ) : session.state === 'live' ? (
            <Btn label="Pause" onPress={() => void ctl.pause(recordId)} />
          ) : null
        ) : null}
        {ctl && recordId && session && session.state !== 'stopping' ? (
          <Btn label="Stop" danger onPress={() => void ctl.stop(recordId)} />
        ) : null}
      </View>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search the transcript"
        placeholderTextColor="rgba(255,255,255,0.45)"
        style={[styles.input, { minHeight: 38 }]}
        accessibilityLabel="Search the transcript"
      />
      <ScrollView style={{ maxHeight: 240 }} contentContainerStyle={{ gap: 4 }}>
        {shown.length === 0 ? (
          <Text variant="meta" style={{ color: MUTED }}>
            {needle ? 'Nothing matches.' : 'Nothing said yet.'}
          </Text>
        ) : null}
        {shown.map((l) => (
          <Text key={l.id} variant="body" style={{ color: WHITE }}>
            <Text variant="meta" style={{ color: '#A7F3D0', fontWeight: '600' }}>
              {l.at ? `${l.at} ` : ''}
              {l.name}:{' '}
            </Text>
            {l.text}
          </Text>
        ))}
      </ScrollView>
      <Text variant="meta" style={{ color: MUTED }}>
        Speech to text is never perfect: check names and numbers before relying on them.
      </Text>
    </>
  );
}

function newClientId() {
  return `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function Btn({
  label,
  onPress,
  primary,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.btn,
        {
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
          backgroundColor: danger ? '#DC2626' : primary ? WHITE : 'rgba(255,255,255,0.14)',
        },
      ]}
    >
      <Text variant="label" style={{ color: primary ? '#05070D' : WHITE }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      style={[styles.chip, { backgroundColor: on ? WHITE : 'rgba(255,255,255,0.12)' }]}
    >
      <Text variant="meta" style={{ color: on ? '#05070D' : WHITE }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Toggle({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <Text variant="body" style={{ color: WHITE, flex: 1 }}>
        {label}
      </Text>
      <Switch value={on} onValueChange={onChange} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginHorizontal: space.md,
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(10,20,30,0.96)',
  },
  bar: {
    marginHorizontal: space.md,
    marginBottom: space.sm,
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    backgroundColor: 'rgba(17,24,39,0.96)',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  btn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill },
  input: {
    minHeight: 64,
    maxHeight: 120,
    padding: 10,
    borderRadius: radius.md,
    color: WHITE,
    backgroundColor: 'rgba(255,255,255,0.08)',
    textAlignVertical: 'top',
  },
  note: { padding: 8, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.06)', gap: 2 },
});
