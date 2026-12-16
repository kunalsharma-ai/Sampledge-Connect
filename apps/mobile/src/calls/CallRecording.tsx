import { Ionicons } from '@expo/vector-icons';
import {
  CALL_NOTE_KIND_LABEL,
  CALL_NOTE_KINDS,
  type CallNote,
  type CallNoteKind,
  type CallNoteList,
  type CallRecord,
  type CallRecordState,
} from '@sampledge/contracts';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Text } from '../components/Text';
import { useWorkspace } from '../state/AppProvider';
import { radius, space } from '../theme/themes';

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
  // While a request or recording is going on, re-read every 10 s (consent can lapse).
  const busy = !!state?.record?.session;
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(t);
  }, [busy, refresh]);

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
    answer: (recordId: string, accept: boolean) =>
      act<CallRecord>('POST', `/v1/call-records/${recordId}/consent`, { accept }),
    stop: (recordId: string) => act<CallRecord>('POST', `/v1/call-records/${recordId}/stop`),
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
  const s = ctl.state?.record?.session;
  const [okSeen, setOkSeen] = useState<string | null>(null);
  if (!s || !ctl.state?.record) return null;
  const recordId = ctl.state.record.recordId;
  const mine = s.consent.find((c) => c.userId === selfId);
  const what = [
    s.options.video ? 'video' : s.options.audio ? 'audio' : null,
    s.options.transcript ? 'a transcript' : null,
  ]
    .filter(Boolean)
    .join(' and ');
  const by = s.startedBy === selfId ? 'You' : s.startedByName;

  if (s.state === 'consent') {
    const waiting = s.consent.filter((c) => c.state === 'pending').map((c) => c.name);
    if (mine?.state === 'pending')
      return (
        <View style={[styles.bar, { borderColor: 'rgba(248,113,113,0.6)' }]} testID="rec-consent">
          <View style={styles.row}>
            <Ionicons name="radio-button-on" size={18} color={RED} />
            <Text variant="label" style={{ color: WHITE, flex: 1 }}>
              {by} wants to record this call ({what}). Allow?
            </Text>
          </View>
          <Text variant="meta" style={{ color: MUTED }}>
            Nothing is recorded until everyone in the call allows it. Only people in the call can
            open the recording.
          </Text>
          <View style={styles.row}>
            <Btn label="Don't allow" onPress={() => void ctl.answer(recordId, false)} />
            <Btn label="Allow" primary onPress={() => void ctl.answer(recordId, true)} />
          </View>
        </View>
      );
    return (
      <View style={styles.bar} accessibilityLiveRegion="polite">
        <Text variant="meta" style={{ color: MUTED }}>
          Asking everyone to allow recording…
          {waiting.length ? ` Waiting for ${waiting.join(', ')}.` : ''}
        </Text>
      </View>
    );
  }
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
  return null;
}

/** The REC chip under the call title (everyone sees it). */
export function recordingChipLabel(rec: CallRecord | null | undefined, now: number): string | null {
  const s = rec?.session;
  if (!s) return null;
  if (s.state === 'consent') return 'Asking to record…';
  if (s.state === 'stopping') return 'Saving recording…';
  const since = s.liveAt ? Math.max(0, Math.round((now - new Date(s.liveAt).getTime()) / 1000)) : 0;
  const mm = Math.floor(since / 60);
  const ss = String(since % 60).padStart(2, '0');
  return `REC ${mm}:${ss}${s.options.transcript ? ' · transcript' : ''}`;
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
  const [video, setVideo] = useState(!voice);
  const [audio, setAudio] = useState(true);
  const [transcript, setTranscript] = useState(true);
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
                : `Recording now, started by ${session.startedBy === selfId ? 'you' : session.startedByName}.`}{' '}
            Find it later in Calls → Recordings & transcripts.
          </Text>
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
          {voice ? null : (
            <Toggle label="Video recording (with sound)" on={video} onChange={setVideo} />
          )}
          <Toggle label="Audio recording" on={audio} onChange={setAudio} />
          <Toggle
            label={
              st.transcriptionConfigured
                ? 'Transcript'
                : 'Transcript (made once speech-to-text is set up)'
            }
            on={transcript}
            onChange={setTranscript}
          />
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

/** Notes written during the call: kinds, follow-up date, shared or private. */
export function CallNotesPanel({
  callId,
  liveAt,
  onClose,
}: {
  callId: string;
  /** When the recording went live, to pin notes to a moment of it. */
  liveAt: string | null;
  onClose: () => void;
}) {
  const { engine } = useWorkspace();
  const [notes, setNotes] = useState<CallNote[]>([]);
  const [text, setText] = useState('');
  const [kind, setKind] = useState<CallNoteKind>('note');
  const [shared, setShared] = useState(false);
  const [followUpDays, setFollowUpDays] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const clientId = useRef(newClientId());

  const load = useCallback(async () => {
    try {
      const l = await engine.callRecords<CallNoteList>('GET', `/v1/call-notes?callId=${callId}`);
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

  const save = async () => {
    if (!text.trim() || saving) return;
    setSaving(true);
    try {
      const followUpAt =
        followUpDays === null
          ? null
          : new Date(Date.now() + followUpDays * 86_400_000).toISOString();
      await engine.callRecords('POST', '/v1/call-notes', {
        callId,
        kind,
        text: text.trim(),
        shared,
        followUpAt,
        atMs: liveAt ? Math.max(0, Date.now() - new Date(liveAt).getTime()) : null,
        clientId: clientId.current,
      });
      clientId.current = newClientId();
      setText('');
      setFollowUpDays(null);
      setError(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View
      style={[styles.panel, { maxHeight: 460 }]}
      accessibilityLabel="Call notes"
      testID="call-notes"
    >
      <View style={styles.row}>
        <Text variant="heading" style={{ color: WHITE, flex: 1 }}>
          Notes
        </Text>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close notes">
          <Ionicons name="close" size={22} color={MUTED} />
        </Pressable>
      </View>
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
        onChangeText={setText}
        placeholder="Write a note…"
        placeholderTextColor="rgba(255,255,255,0.45)"
        multiline
        style={styles.input}
        accessibilityLabel="Note"
      />
      <View style={[styles.row, { flexWrap: 'wrap' }]}>
        <Text variant="meta" style={{ color: MUTED }}>
          Follow up:
        </Text>
        {(
          [
            [null, 'None'],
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
      </View>
      <View style={styles.row}>
        <Switch value={shared} onValueChange={setShared} accessibilityLabel="Share with the call" />
        <Text variant="meta" style={{ color: MUTED, flex: 1 }}>
          {shared ? 'Shared with everyone who can open this call' : 'Only you see this note'}
        </Text>
        <Btn
          label={saving ? 'Saving…' : 'Add'}
          primary
          disabled={!text.trim() || saving}
          onPress={() => void save()}
        />
      </View>
      {error ? (
        <Text variant="meta" style={{ color: '#FCA5A5' }}>
          {error}
        </Text>
      ) : null}
      <ScrollView style={{ maxHeight: 160 }} contentContainerStyle={{ gap: 6 }}>
        {notes.map((n) => (
          <View key={n.noteId} style={styles.note}>
            <Text variant="meta" style={{ color: '#A7F3D0', fontWeight: '600' }}>
              {CALL_NOTE_KIND_LABEL[n.kind]}
              {n.shared ? ' · shared' : ''}
              {n.followUpAt ? ` · follow up ${new Date(n.followUpAt).toLocaleDateString()}` : ''}
            </Text>
            <Text variant="body" style={{ color: WHITE }}>
              {n.text}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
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
