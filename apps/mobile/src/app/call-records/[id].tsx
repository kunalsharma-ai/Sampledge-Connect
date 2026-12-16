import { Ionicons } from '@expo/vector-icons';
import {
  CALL_NOTE_KIND_LABEL,
  CALL_NOTE_KINDS,
  CALL_RECORD_STATUS_LABEL,
  formatCallDuration,
  formatTimestamp,
  segmentAt,
  TRANSCRIPT_STATUS_LABEL,
  type CallNote,
  type CallNoteKind,
  type CallNoteList,
  type CallRecord,
  type CallRecordExport,
  type CallRecordExportLink,
  type CallRecordFile,
  type CallTranscript,
} from '@sampledge/contracts';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { Button } from '../../components/Button';
import { Glass } from '../../components/Glass';
import { Screen } from '../../components/Screen';
import { Text } from '../../components/Text';
import { confirmThen } from '../../lib/confirm';
import { useWorkspace } from '../../state/AppProvider';
import { alpha, radius, space } from '../../theme/themes';
import { useTheme } from '../../theme/ThemeProvider';
import { withSection } from '../../ui/section';
import { statusColor } from '../../lib/callRecords';

type Pane = 'transcript' | 'notes';

/**
 * One call's recording, transcript and notes (docs/call-records.md): play the audio or video,
 * follow the transcript as it plays, tap a line to jump there, write and edit notes, download
 * the files and the transcript.
 */
function CallRecordDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [r, setR] = useState<CallRecord | null>(null);
  const [tr, setTr] = useState<CallTranscript | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [src, setSrc] = useState<{ url: string; file: CallRecordFile } | null>(null);
  const [posMs, setPosMs] = useState(0);
  const [pane, setPane] = useState<Pane>('transcript');
  const [busy, setBusy] = useState(false);
  const seekRef = useRef<((ms: number) => void) | null>(null);

  const load = useCallback(async () => {
    try {
      const [rec, t] = await Promise.all([
        engine.callRecords<CallRecord>('GET', `/v1/call-records/${id}`),
        engine.callRecords<CallTranscript>('GET', `/v1/call-records/${id}/transcript`),
      ]);
      setR(rec);
      setTr(t);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [engine, id]);
  useEffect(() => {
    void load();
    return engine.events.on('callRecord', (e) => {
      if (!e || e.recordId === id) void load();
    });
  }, [engine, id, load]);

  const files = useMemo(
    () =>
      (r?.files ?? []).filter(
        (f) => !f.hidden && (f.status === 'ready' || f.status === 'partial') && f.attachmentId,
      ),
    [r],
  );
  // Video first (it has the sound too), else audio.
  useEffect(() => {
    if (!fileId && files.length)
      setFileId((files.find((f) => f.kind === 'video') ?? files[0]!).fileId);
  }, [files, fileId]);
  useEffect(() => {
    const f = files.find((x) => x.fileId === fileId);
    if (!f) return;
    let alive = true;
    engine
      .callRecords<{ url: string }>('GET', `/v1/call-records/${id}/files/${f.fileId}/url`)
      .then((u) => alive && setSrc({ url: u.url, file: f }))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [engine, id, fileId, files]);

  const segs = tr?.segments ?? [];
  const offset = src?.file.offsetMs ?? 0;
  const timelineMs = posMs + offset;
  const currentIdx = segmentAt(segs, timelineMs);
  const current = currentIdx >= 0 ? segs[currentIdx] : undefined;

  const seekTimeline = (ms: number) => {
    // The line may be in another part: switch to it first.
    const part = files.find(
      (f) =>
        f.kind === (src?.file.kind ?? 'audio') &&
        ms >= f.offsetMs &&
        ms < f.offsetMs + (f.durationMs ?? Number.MAX_SAFE_INTEGER),
    );
    if (part && part.fileId !== fileId) setFileId(part.fileId);
    seekRef.current?.(Math.max(0, ms - (part?.offsetMs ?? offset)));
  };

  const download = async (what: CallRecordExport) => {
    try {
      const l = await engine.callRecords<CallRecordExportLink>(
        'POST',
        `/v1/call-records/${id}/export`,
        { what },
      );
      await Linking.openURL(l.url);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const downloadFile = async (f: CallRecordFile) => {
    try {
      const u = await engine.callRecords<{ url: string }>(
        'GET',
        `/v1/call-records/${id}/files/${f.fileId}/url?download=1`,
      );
      await Linking.openURL(u.url);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (!r)
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Recording' }} />
        <View style={styles.center}>
          {error ? <Text tone="danger">{error}</Text> : <ActivityIndicator color={c.accent} />}
        </View>
      </Screen>
    );

  const color = statusColor(r.status, c);
  return (
    <Screen>
      <Stack.Screen options={{ title: r.title }} />
      <ScrollView contentContainerStyle={styles.page} testID="record-detail">
        <View style={styles.row}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
          >
            <Ionicons name="chevron-back" size={24} color={c.text} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text variant="title" numberOfLines={2}>
              {r.title}
            </Text>
            <Text variant="meta" tone="muted">
              {r.media === 'video' ? 'Video call' : 'Voice call'} ·{' '}
              {new Date(r.callStartedAt).toLocaleString()} ·{' '}
              {formatCallDuration(Math.round(r.durationMs / 1000))}
            </Text>
          </View>
          <View style={[styles.status, { backgroundColor: alpha(color, 0.14) }]}>
            <Text variant="meta" style={{ color, fontWeight: '600' }}>
              {CALL_RECORD_STATUS_LABEL[r.status]}
            </Text>
          </View>
        </View>
        <Text variant="meta" tone="muted">
          <Ionicons name="people-outline" size={12} />{' '}
          {r.participants.map((p) => p.name).join(', ')}
        </Text>
        {r.expiresAt ? (
          <Text variant="meta" tone="subtle">
            Deleted automatically on {new Date(r.expiresAt).toLocaleDateString()}
          </Text>
        ) : null}
        {error ? (
          <Pressable onPress={() => setError(null)}>
            <Text variant="meta" tone="danger">
              {error}
            </Text>
          </Pressable>
        ) : null}

        {/* Player */}
        {files.length ? (
          <Glass style={styles.card}>
            {files.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {files.map((f) => (
                  <Pill
                    key={f.fileId}
                    on={f.fileId === fileId}
                    text={`${f.kind === 'video' ? 'Video' : 'Audio'}${files.filter((x) => x.kind === f.kind).length > 1 ? ` · part ${f.part}` : ''}`}
                    onPress={() => setFileId(f.fileId)}
                  />
                ))}
              </ScrollView>
            ) : null}
            {src ? (
              src.file.kind === 'video' ? (
                <VideoPlayer key={src.url} url={src.url} onTime={setPosMs} seekRef={seekRef} />
              ) : (
                <AudioPlayer key={src.url} url={src.url} onTime={setPosMs} seekRef={seekRef} />
              )
            ) : (
              <ActivityIndicator color={c.accent} />
            )}
            {current ? (
              <Text variant="body" style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
                <Text variant="bodyStrong">{current.speakerName}: </Text>
                {current.text}
              </Text>
            ) : null}
          </Glass>
        ) : (
          <Glass style={styles.card}>
            <Text variant="meta" tone="muted">
              {r.files.some((f) => f.status === 'recording' || f.status === 'processing')
                ? 'The recording is still being saved…'
                : r.files.some((f) => f.status === 'failed')
                  ? (r.files.find((f) => f.error)?.error ?? 'The recording failed.')
                  : r.files.some((f) => f.status === 'deleted')
                    ? 'The recording was deleted. Notes are kept.'
                    : 'Nothing was recorded on this call. Notes are below.'}
            </Text>
          </Glass>
        )}

        {/* Downloads */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {files.map((f) => (
            <Pill
              key={`dl-${f.fileId}`}
              icon="download-outline"
              text={`${f.kind === 'video' ? 'Video' : 'Audio'}${f.part > 1 ? ` ${f.part}` : ''}`}
              onPress={() => void downloadFile(f)}
            />
          ))}
          {segs.length ? (
            <>
              <Pill
                icon="download-outline"
                text="Transcript .txt"
                onPress={() => void download('transcript.txt')}
              />
              <Pill
                icon="download-outline"
                text="Subtitles .srt"
                onPress={() => void download('transcript.srt')}
              />
            </>
          ) : null}
          {r.notesCount ? (
            <Pill icon="download-outline" text="Notes" onPress={() => void download('notes.md')} />
          ) : null}
          <Pill
            icon="archive-outline"
            text="Everything .zip"
            onPress={() => void download('everything.zip')}
          />
        </ScrollView>

        <View style={[styles.row, { gap: 6 }]}>
          <Pill
            on={pane === 'transcript'}
            text="Transcript"
            icon="document-text-outline"
            onPress={() => setPane('transcript')}
          />
          <Pill
            on={pane === 'notes'}
            text={`Notes${r.notesCount ? ` · ${r.notesCount}` : ''}`}
            icon="create-outline"
            onPress={() => setPane('notes')}
          />
        </View>

        {pane === 'transcript' ? (
          <Glass style={styles.card}>
            {tr && tr.status !== 'ready' ? (
              <View style={{ gap: space.sm }}>
                <Text variant="meta" tone="muted">
                  {TRANSCRIPT_STATUS_LABEL[tr.status]}
                  {tr.error ? `: ${tr.error}` : ''}
                </Text>
                {tr.status === 'failed' || tr.status === 'off' || tr.status === 'not_configured' ? (
                  <Button
                    title={tr.status === 'failed' ? 'Try again' : 'Make transcript'}
                    kind="quiet"
                    busy={busy}
                    onPress={async () => {
                      setBusy(true);
                      try {
                        setTr(
                          await engine.callRecords<CallTranscript>(
                            'POST',
                            `/v1/call-records/${id}/transcript`,
                          ),
                        );
                      } catch (e) {
                        setError((e as Error).message);
                      }
                      setBusy(false);
                    }}
                  />
                ) : null}
              </View>
            ) : null}
            {segs.map((s) => {
              const on = current?.i === s.i;
              return (
                <Pressable
                  key={s.i}
                  onPress={() => seekTimeline(s.startMs)}
                  accessibilityRole="button"
                  accessibilityLabel={`Play from ${formatTimestamp(s.startMs)}, ${s.speakerName}: ${s.text}`}
                  style={[styles.seg, on && { backgroundColor: alpha(c.accent, 0.12) }]}
                >
                  <Text variant="meta" tone="accent" style={{ width: 52 }}>
                    {formatTimestamp(s.startMs)}
                  </Text>
                  <View style={{ flex: 1 }}>
                    <Text variant="label">{s.speakerName}</Text>
                    <Text variant="body">{s.text}</Text>
                  </View>
                </Pressable>
              );
            })}
          </Glass>
        ) : (
          <NotesPane record={r} atMs={files.length ? timelineMs : null} onSeek={seekTimeline} />
        )}

        {r.canDelete && files.length + (r.transcript.status === 'off' ? 0 : 1) > 0 ? (
          <Button
            title="Delete recording and transcript"
            kind="danger"
            icon="trash-outline"
            onPress={() =>
              confirmThen(
                'Delete this recording?',
                'The audio, video and transcript are deleted for everyone. Notes are kept. This is recorded in the access history.',
                'Delete',
                () =>
                  void engine
                    .callRecords('DELETE', `/v1/call-records/${id}`)
                    .then(load)
                    .catch((e: Error) => setError(e.message)),
              )
            }
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

type SeekRef = React.MutableRefObject<((ms: number) => void) | null>;

function AudioPlayer({
  url,
  onTime,
  seekRef,
}: {
  url: string;
  onTime: (ms: number) => void;
  seekRef: SeekRef;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const player = useAudioPlayer({ uri: url }, { updateInterval: 250 });
  const st = useAudioPlayerStatus(player);
  useEffect(() => {
    seekRef.current = (ms) => {
      void player.seekTo(ms / 1000);
      player.play();
    };
    return () => {
      seekRef.current = null;
    };
  }, [player, seekRef]);
  useEffect(() => onTime(Math.round(st.currentTime * 1000)), [st.currentTime, onTime]);
  const total = st.duration || 0;
  return (
    <View style={{ gap: space.sm }}>
      <View style={[styles.track, { backgroundColor: alpha(c.text, 0.1) }]}>
        <View
          style={{
            width: `${total ? Math.min(100, (st.currentTime / total) * 100) : 0}%`,
            height: '100%',
            backgroundColor: c.accent,
            borderRadius: 3,
          }}
        />
      </View>
      <View style={[styles.row, { justifyContent: 'center', gap: space.xl }]}>
        <Text variant="meta" tone="muted">
          {formatTimestamp(st.currentTime * 1000)}
        </Text>
        <Pressable
          onPress={() => void player.seekTo(Math.max(0, st.currentTime - 10))}
          accessibilityLabel="Back 10 seconds"
        >
          <Ionicons name="play-back" size={26} color={c.text} />
        </Pressable>
        <Pressable
          onPress={() => {
            if (st.playing) return player.pause();
            void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
            player.play();
          }}
          accessibilityLabel={st.playing ? 'Pause' : 'Play'}
          style={[styles.play, { backgroundColor: c.accent }]}
        >
          <Ionicons name={st.playing ? 'pause' : 'play'} size={26} color={c.onAccent} />
        </Pressable>
        <Pressable
          onPress={() => void player.seekTo(st.currentTime + 10)}
          accessibilityLabel="Forward 10 seconds"
        >
          <Ionicons name="play-forward" size={26} color={c.text} />
        </Pressable>
        <Text variant="meta" tone="muted">
          {formatTimestamp(total * 1000)}
        </Text>
      </View>
    </View>
  );
}

function VideoPlayer({
  url,
  onTime,
  seekRef,
}: {
  url: string;
  onTime: (ms: number) => void;
  seekRef: SeekRef;
}) {
  const player = useVideoPlayer({ uri: url }, (p) => {
    p.timeUpdateEventInterval = 0.25;
  });
  useEventListener(player, 'timeUpdate', ({ currentTime }) =>
    onTime(Math.round(currentTime * 1000)),
  );
  useEffect(() => {
    seekRef.current = (ms) => {
      player.currentTime = ms / 1000;
      player.play();
    };
    return () => {
      seekRef.current = null;
    };
  }, [player, seekRef]);
  return (
    <VideoView
      player={player}
      style={{
        width: '100%',
        aspectRatio: 16 / 9,
        borderRadius: radius.md,
        backgroundColor: '#000',
      }}
      contentFit="contain"
      nativeControls
      accessibilityLabel="Call video"
    />
  );
}

function NotesPane({
  record,
  atMs,
  onSeek,
}: {
  record: CallRecord;
  atMs: number | null;
  onSeek: (ms: number) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { engine } = useWorkspace();
  const [notes, setNotes] = useState<CallNote[]>([]);
  const [text, setText] = useState('');
  const [kind, setKind] = useState<CallNoteKind>('note');
  const [shared, setShared] = useState(false);
  const [pin, setPin] = useState(false);
  const [followDays, setFollowDays] = useState<number | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const l = await engine.callRecords<CallNoteList>(
        'GET',
        `/v1/call-notes?recordId=${record.recordId}`,
      );
      setNotes(l.items);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [engine, record.recordId]);
  useEffect(() => {
    void load();
  }, [load, record.updatedAt]);

  const reset = () => {
    setText('');
    setKind('note');
    setShared(false);
    setPin(false);
    setFollowDays(null);
    setEditing(null);
  };
  const save = async () => {
    if (!text.trim()) return;
    const followUpAt =
      followDays === null ? null : new Date(Date.now() + followDays * 86_400_000).toISOString();
    try {
      if (editing)
        await engine.callRecords('PATCH', `/v1/call-notes/${editing}`, {
          text: text.trim(),
          kind,
          shared,
          ...(followDays !== null ? { followUpAt } : {}),
        });
      else
        await engine.callRecords('POST', '/v1/call-notes', {
          callId: record.callId,
          text: text.trim(),
          kind,
          shared,
          followUpAt,
          remindAt: followUpAt,
          atMs: pin ? atMs : null,
        });
      reset();
      setError(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Glass style={styles.card}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {CALL_NOTE_KINDS.map((k) => (
          <Pill key={k} on={kind === k} text={CALL_NOTE_KIND_LABEL[k]} onPress={() => setKind(k)} />
        ))}
      </ScrollView>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder={editing ? 'Edit the note' : 'Key points, requirements, decisions, next steps…'}
        placeholderTextColor={c.textSubtle}
        multiline
        style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
        accessibilityLabel="Note"
      />
      <View style={[styles.row, { flexWrap: 'wrap', gap: 6 }]}>
        <Text variant="meta" tone="muted">
          Follow up + reminder:
        </Text>
        {(
          [
            [null, 'None'],
            [1, 'Tomorrow'],
            [3, 'In 3 days'],
            [7, 'In a week'],
          ] as const
        ).map(([d, l]) => (
          <Pill key={l} on={followDays === d} text={l} onPress={() => setFollowDays(d)} />
        ))}
      </View>
      <View style={styles.row}>
        <Switch value={shared} onValueChange={setShared} accessibilityLabel="Share note" />
        <Text variant="meta" tone="muted" style={{ flex: 1 }}>
          {shared ? 'Shared with everyone who can open this call' : 'Only you see it'}
        </Text>
      </View>
      {atMs !== null && !editing ? (
        <View style={styles.row}>
          <Switch value={pin} onValueChange={setPin} accessibilityLabel="Link to this moment" />
          <Text variant="meta" tone="muted" style={{ flex: 1 }}>
            Link to {formatTimestamp(atMs)} in the recording
          </Text>
        </View>
      ) : null}
      <View style={[styles.row, { gap: space.sm }]}>
        {editing ? <Button title="Cancel" kind="quiet" onPress={reset} /> : null}
        <Button
          title={editing ? 'Save note' : 'Add note'}
          onPress={() => void save()}
          disabled={!text.trim()}
        />
      </View>
      {error ? (
        <Text variant="meta" tone="danger">
          {error}
        </Text>
      ) : null}
      {notes.map((n) => (
        <View key={n.noteId} style={[styles.noteRow, { borderColor: c.border }]}>
          <View style={[styles.row, { gap: 6 }]}>
            <Text variant="meta" tone="accent" style={{ fontWeight: '600', flex: 1 }}>
              {CALL_NOTE_KIND_LABEL[n.kind]}
              {n.shared ? ' · shared' : ' · private'}
              {n.duringCall ? ' · during the call' : ''}
            </Text>
            {n.atMs !== null ? (
              <Pressable onPress={() => onSeek(n.atMs!)} accessibilityLabel="Play this moment">
                <Text variant="meta" tone="accent">
                  ▶ {formatTimestamp(n.atMs)}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Text
            variant="body"
            style={n.done ? { textDecorationLine: 'line-through', opacity: 0.6 } : undefined}
          >
            {n.text}
          </Text>
          {n.followUpAt || n.contact ? (
            <Text variant="meta" tone="muted">
              {n.followUpAt ? `Follow up ${new Date(n.followUpAt).toLocaleDateString()}` : ''}
              {n.contact ? ` · ${n.contact.name}` : ''}
            </Text>
          ) : null}
          {n.canEdit ? (
            <View style={[styles.row, { gap: space.md }]}>
              {n.followUpAt ? (
                <Pressable
                  onPress={() =>
                    void engine
                      .callRecords('PATCH', `/v1/call-notes/${n.noteId}`, { done: !n.done })
                      .then(load)
                  }
                >
                  <Text variant="meta" tone="accent">
                    {n.done ? 'Reopen' : 'Mark done'}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => {
                  setEditing(n.noteId);
                  setText(n.text);
                  setKind(n.kind);
                  setShared(n.shared);
                }}
              >
                <Text variant="meta" tone="accent">
                  Edit
                </Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  confirmThen(
                    'Delete this note?',
                    'It is deleted on all your devices.',
                    'Delete',
                    () =>
                      void engine.callRecords('DELETE', `/v1/call-notes/${n.noteId}`).then(load),
                  )
                }
              >
                <Text variant="meta" tone="danger">
                  Delete
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ))}
    </Glass>
  );
}

function Pill({
  text,
  on,
  icon,
  onPress,
}: {
  text: string;
  on?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      style={[
        styles.pill,
        { borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : 'transparent' },
      ]}
    >
      {icon ? <Ionicons name={icon} size={13} color={on ? c.onAccent : c.textMuted} /> : null}
      <Text variant="label" style={{ color: on ? c.onAccent : c.textMuted }}>
        {text}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { padding: space.lg, gap: space.md, paddingBottom: 100 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  status: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  card: { padding: space.md, gap: space.sm },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  play: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', gap: space.sm, padding: 8, borderRadius: radius.md },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: {
    minHeight: 80,
    padding: 10,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    textAlignVertical: 'top',
  },
  noteRow: { paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, gap: 4 },
});

export default withSection('calls', CallRecordDetail);
